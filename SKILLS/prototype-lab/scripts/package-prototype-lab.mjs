#!/usr/bin/env node

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import { collectPrototypeIndex, resolvePrototypeId } from "./build-prototype-index.mjs";

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (0xedb88320 ^ (crc >>> 1)) : crc >>> 1;
  return crc >>> 0;
});

export async function packPrototype({ workspace = process.cwd(), id, output, includeProof = false, zip = true } = {}) {
  const workspaceRoot = path.resolve(workspace);
  const payload = await collectPrototypeIndex({ workspace: workspaceRoot });
  const primary = resolvePrototypeId(id, payload.prototypes);
  const sourceIds = unique([primary.id, ...primary.variants.map((entry) => entry.id).filter(Boolean)]);
  const packName = safeName(primary.id.split("/").at(-1));
  const outputRoot = path.resolve(output || path.join(workspaceRoot, "dist", "prototype-lab"));
  const packRoot = path.join(outputRoot, packName);
  await fs.rm(packRoot, { recursive: true, force: true });
  await fs.mkdir(packRoot, { recursive: true });

  for (const sourceId of sourceIds) {
    const source = resolvePrototypeId(sourceId, payload.prototypes);
    const from = path.join(workspaceRoot, "prototypes", ...source.id.split("/"));
    const to = path.join(packRoot, "prototypes", ...source.id.split("/"));
    await copyTree(from, to, { includeProof });
    await sanitizeTextFiles(to);
  }

  const files = (await listFiles(packRoot)).map((file) => toPosix(path.relative(packRoot, file)));
  const manifest = {
    primaryId: primary.id,
    sourceIds,
    includesProof: includeProof,
    files: Object.fromEntries(await Promise.all(files.map(async (file) => [
      file,
      createHash("sha256").update(await fs.readFile(path.join(packRoot, file))).digest("hex")
    ])))
  };
  await fs.writeFile(path.join(packRoot, "pack.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  await fs.writeFile(path.join(packRoot, "index.html"), launcherHtml(primary, sourceIds));

  const zipPath = zip ? path.join(outputRoot, `${packName}.zip`) : null;
  if (zipPath) await writeZip(packRoot, zipPath);
  return { packRoot, zipPath, manifest };
}

async function copyTree(from, to, { includeProof }) {
  const entries = await fs.readdir(from, { withFileTypes: true });
  await fs.mkdir(to, { recursive: true });
  for (const entry of entries) {
    if (isIgnoredName(entry.name) || isSensitiveName(entry.name) || isArchive(entry.name)) continue;
    if (!includeProof && entry.name === "proof") continue;
    const source = path.join(from, entry.name);
    const destination = path.join(to, entry.name);
    if (entry.isDirectory()) await copyTree(source, destination, { includeProof });
    else if (entry.isFile()) await fs.copyFile(source, destination);
  }
}

async function sanitizeTextFiles(root) {
  for (const file of await listFiles(root)) {
    if (!/\.(?:html|css|js|mjs|json|md|txt)$/i.test(file)) continue;
    const original = await fs.readFile(file, "utf8");
    const rewritten = original
      .replace(/\b[A-Za-z]:[\\/][^\s"'<>]+/g, "<local-path>")
      .replace(/file:\/\/\/[A-Za-z]:[^\s"'<>]+/gi, "<local-path>");
    if (rewritten !== original) await fs.writeFile(file, rewritten);
  }
}

function launcherHtml(primary, sourceIds) {
  const links = sourceIds.map((id) => `<li><a href="./prototypes/${escapeHtml(id)}/index.html">${escapeHtml(id)}</a></li>`).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(primary.title)}</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; padding: 24px; background: #000; color: #ededed; font: 13px/1.45 ui-sans-serif, system-ui, sans-serif; }
    a { color: #c5f36d; }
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

async function writeZip(sourceRoot, destination) {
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
  await fs.writeFile(destination, Buffer.concat([...localParts, ...centralParts, end]));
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
  return lower === ".env" || lower.startsWith(".env.") || /\.(pem|key|p12|pfx)$/.test(lower);
}

function isArchive(name) {
  return /\.(zip|tar|tgz|gz|7z|rar)$/i.test(name);
}

function unique(values) {
  return [...new Set(values)];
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
