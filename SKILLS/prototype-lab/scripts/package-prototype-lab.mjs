#!/usr/bin/env node

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import { assertNoLinks, collectPrototypeIndex, prototypeSources, resolvePrototypeId } from "./build-prototype-index.mjs";
import { verifyPrototype } from "./verify-prototype-lab.mjs";

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (0xedb88320 ^ (crc >>> 1)) : crc >>> 1;
  return crc >>> 0;
});

export async function packPrototype({ workspace = process.cwd(), id, output, includeProof = false, zip = true } = {}) {
  const workspaceRoot = path.resolve(workspace);
  const payload = await collectPrototypeIndex({ workspace: workspaceRoot });
  const primary = resolvePrototypeId(id, payload.prototypes);
  const sources = prototypeSources(primary, payload.prototypes);
  const sourceIds = sources.map((entry) => entry.id);
  const packName = safeName(primary.id.split("/").at(-1));
  const outputRoot = path.resolve(output || path.join(workspaceRoot, "dist", "prototype-lab"));
  const packRoot = path.join(outputRoot, packName);
  const zipPath = zip ? path.join(outputRoot, `${packName}.zip`) : null;
  const prototypesRoot = path.join(workspaceRoot, "prototypes");
  if (isWithin(prototypesRoot, packRoot) || isWithin(packRoot, prototypesRoot)) throw new Error("Pack output must not overlap prototypes/.");
  await assertNoLinks(packRoot);
  if (zipPath) await assertNoLinks(zipPath);
  for (const source of sources) {
    await assertNoLinks(source.folder);
    if (!(await fs.stat(path.join(source.folder, "index.html"))).isFile()) throw new Error(`Missing owner entrypoint: ${source.id}`);
  }
  const previous = await ownedPackSnapshot(packRoot, primary.id);
  const previousZip = zipPath ? await fs.readFile(zipPath).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  }) : null;
  if (previousZip && (!previous || !previousZip.equals(await zipBuffer(packRoot)))) throw new Error(`Refusing to overwrite an unowned or edited ZIP: ${zipPath}`);
  await fs.mkdir(outputRoot, { recursive: true });
  const staging = await fs.mkdtemp(path.join(outputRoot, `.${packName}-`));
  const backup = `${staging}-previous`;
  let movedPrevious = false;
  let published = false;
  let result;
  try {
    for (const source of sources) {
      const to = path.join(staging, "prototypes", ...source.id.split("/"));
      await copyTree(source.folder, to, { includeProof });
    }
    await fs.writeFile(path.join(staging, "index.html"), launcherHtml(primary, sourceIds));
    await sanitizeTextFiles(staging);
    const verification = await verifyPrototype({ workspace: staging, id: primary.id });
    if (verification.status !== "passed") throw new Error(`Pack is not portable after exclusions and path redaction: ${JSON.stringify(verification.errors)}`);
    const files = (await listFiles(staging)).filter((file) => path.relative(staging, file) !== "index.html");
    const manifest = {
      primaryId: primary.id, sourceIds, includesProof: includeProof,
      files: Object.fromEntries(await Promise.all(files.map(async (file) => [toPosix(path.relative(staging, file)), hash(await fs.readFile(file))])))
    };
    await fs.writeFile(path.join(staging, "pack.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    const archive = zipPath ? await zipBuffer(staging) : null;
    if (await ownedPackSnapshot(packRoot, primary.id) !== previous) throw new Error("Pack changed while preparing output; retry after reviewing it.");
    if (zipPath) {
      const currentZip = await fs.readFile(zipPath).catch((error) => { if (error.code === "ENOENT") return null; throw error; });
      if (Boolean(currentZip) !== Boolean(previousZip) || (currentZip && !currentZip.equals(previousZip))) throw new Error("ZIP changed while preparing output.");
    }
    if (previous) { await fs.rename(packRoot, backup); movedPrevious = true; }
    await fs.rename(staging, packRoot);
    published = true;
    if (archive) await fs.writeFile(zipPath, archive);
    result = { packRoot, zipPath, manifest };
  } catch (error) {
    if (published) await fs.rm(packRoot, { recursive: true });
    if (movedPrevious) await fs.rename(backup, packRoot);
    if (zipPath && published) {
      if (previousZip) await fs.writeFile(zipPath, previousZip);
      else await fs.rm(zipPath, { force: true });
    }
    throw error;
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
  if (movedPrevious) await fs.rm(backup, { recursive: true });
  return result;
}

async function ownedPackSnapshot(root, primaryId) {
  const stat = await fs.lstat(root).catch((error) => { if (error.code === "ENOENT") return null; throw error; });
  if (!stat) return null;
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Pack destination is not an owned folder: ${root}`);
  let manifest;
  try { manifest = JSON.parse(await fs.readFile(path.join(root, "pack.json"), "utf8")); }
  catch { throw new Error(`Pack destination has no valid ownership manifest: ${root}`); }
  if (manifest.primaryId !== primaryId || !Array.isArray(manifest.sourceIds) || !manifest.sourceIds.includes(primaryId) || !manifest.files || typeof manifest.files !== "object" || Array.isArray(manifest.files)) throw new Error(`Invalid pack manifest: ${root}`);
  const files = await listFiles(root);
  const expected = new Set([...Object.keys(manifest.files), "index.html", "pack.json"]);
  if (files.length !== expected.size) throw new Error(`Pack contains untracked files: ${root}`);
  const snapshot = [];
  for (const file of files) {
    const relative = toPosix(path.relative(root, file));
    const digest = hash(await fs.readFile(file));
    if (!expected.has(relative) || (relative in manifest.files && manifest.files[relative] !== digest)) throw new Error(`Pack file is untracked or edited: ${file}`);
    snapshot.push([relative, digest]);
  }
  const copiedMetadata = JSON.parse(await fs.readFile(path.join(root, "prototypes", ...primaryId.split("/"), "metadata.json"), "utf8"));
  const launcher = sanitizeText(launcherHtml(copiedMetadata, manifest.sourceIds));
  if (await fs.readFile(path.join(root, "index.html"), "utf8") !== launcher) throw new Error(`Pack launcher was edited: ${root}`);
  return JSON.stringify(snapshot);
}

function hash(bytes) { return createHash("sha256").update(bytes).digest("hex"); }

function isWithin(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

async function copyTree(from, to, { includeProof }) {
  const entries = await fs.readdir(from, { withFileTypes: true });
  await fs.mkdir(to, { recursive: true });
  for (const entry of entries) {
    if (isIgnoredName(entry.name) || isSensitiveName(entry.name) || isArchive(entry.name)) continue;
    if (!includeProof && entry.name === "proof") continue;
    const source = path.join(from, entry.name);
    const destination = path.join(to, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Cannot package linked path: ${source}`);
    if (entry.isDirectory()) await copyTree(source, destination, { includeProof });
    else if (entry.isFile()) await fs.copyFile(source, destination);
  }
}

async function sanitizeTextFiles(root) {
  for (const file of await listFiles(root)) {
    if (!/\.(?:html|css|js|mjs|json|md|txt)$/i.test(file)) continue;
    const original = await fs.readFile(file, "utf8");
    const rewritten = sanitizeText(original);
    if (rewritten !== original) await fs.writeFile(file, rewritten);
  }
}

function sanitizeText(text) {
  return text.replace(/file:\/\/\/[A-Za-z]:[^\s"'<>]+/gi, "<local-path>").replace(/\b[A-Za-z]:[\\/][^\s"'<>]+/g, "<local-path>");
}

function launcherHtml(primary, sourceIds) {
  const links = sourceIds.map((id) => `<li><a href="./prototypes/${escapeHtml(id.split("/").map(encodeURIComponent).join("/"))}/index.html">${escapeHtml(id)}</a></li>`).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(primary.title)}</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; padding: 24px; background: #111; color: #ededed; font: 13px/1.45 ui-sans-serif, system-ui, sans-serif; }
    a { color: #e8ba74; }
  </style>
</head>
<body>
  <h1>${escapeHtml(primary.title)}</h1>
  <ul>
${links}
  </ul>
</body>
</html>
`;
}

async function zipBuffer(sourceRoot) {
  const files = await listFiles(sourceRoot);
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(toPosix(path.relative(sourceRoot, file)), "utf8");
    const raw = await fs.readFile(file);
    const deflated = deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const payload = useDeflate ? deflated : raw;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, payload);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);
    offset += local.length + name.length + payload.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function listFiles(root, current = root, output = []) {
  const entries = await fs.readdir(current, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(current, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Linked pack file: ${file}`);
    if (entry.isDirectory()) await listFiles(root, file, output);
    else if (entry.isFile()) output.push(file);
  }
  return output;
}

function isIgnoredName(name) {
  return [".git", ".scratch", "node_modules", "dist", "coverage", ".DS_Store", "Thumbs.db"].includes(name);
}

function isSensitiveName(name) {
  const lower = name.toLowerCase();
  return lower === ".env" || lower.startsWith(".env.") || /\.(pem|key|p12|pfx)$/.test(lower) || /^(?:credentials|service[-_]?account)\.json$|^id_(?:rsa|ed25519|ecdsa)(?:\.pub)?$/.test(lower);
}

function isArchive(name) {
  return /\.(zip|tar|tgz|gz|7z|rar)$/i.test(name);
}

function safeName(value) {
  return String(value || "prototype").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "prototype";
}

function toPosix(value) {
  return value.replaceAll("\\", "/");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[character]));
}

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "-h") {
      parsed.help = true;
      continue;
    }
    if (!token.startsWith("--")) throw new Error(`Unexpected argument: ${token}`);
    const [name, inline] = token.slice(2).split("=", 2);
    if (["include-proof", "no-zip", "help"].includes(name)) parsed[name] = true;
    else parsed[name] = inline ?? argv[++index];
  }
  return parsed;
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.id) {
    console.log(`Package a Prototype Lab artifact as a static folder and ZIP.

Usage:
  node package-prototype-lab.mjs --workspace <repo> --id <YYYY/MM/NNN-slug>

Options:
  --output <dir>   Output root (default: dist/prototype-lab)
  --include-proof  Include proof/ folders
  --no-zip         Create only the unpacked folder`);
  } else {
    const result = await packPrototype({
      workspace: args.workspace || process.cwd(),
      id: args.id,
      output: args.output,
      includeProof: Boolean(args["include-proof"]),
      zip: !args["no-zip"]
    });
    console.log(JSON.stringify({
      packRoot: result.packRoot.replaceAll("\\", "/"),
      zipPath: result.zipPath?.replaceAll("\\", "/") || null,
      primaryId: result.manifest.primaryId,
      sourceIds: result.manifest.sourceIds
    }, null, 2));
  }
}
