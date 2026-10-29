#!/usr/bin/env node

import { execFile } from "node:child_process";
import { constants, promises as fs } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { assertNoLinks, buildPrototypeIndex, collectPrototypeIndex, resolvePrototypeId } from "./build-prototype-index.mjs";
import { packPrototype } from "./package-prototype-lab.mjs";
import { verifyPrototype } from "./verify-prototype-lab.mjs";

const execFileAsync = promisify(execFile);
const scriptRoot = path.dirname(fileURLToPath(import.meta.url));
const skillRoot = path.resolve(scriptRoot, "..");
const command = process.argv[2] || "help";
const args = parseArgs(process.argv.slice(3));
const workspace = path.resolve(args.workspace || process.env.PROTOTYPE_LAB_WORKSPACE || process.cwd());
const prototypesRoot = path.join(workspace, "prototypes");
const profiles = new Set(["blank", "tool", "mobile", "canvas"]);

const commandMap = {
  help: printHelp,
  init,
  quick: createPrototype,
  create: createPrototype,
  adopt: adoptPrototype,
  fork: forkPrototype,
  compare: comparePrototypes,
  sync,
  status,
  open: openPrototype,
  preview: previewPrototype,
  verify: runVerify,
  "attach-proof": attachProof,
  pack: runPack,
  ship: shipPrototype
};

try {
  const result = await (args.help ? printHelp : commandMap[command] || unknownCommand)();
  if (result) print(result);
  if (result?.status === "blocked") process.exitCode = 1;
} catch (error) {
  console.error(error.message || error);
  process.exitCode = 1;
}

async function init() {
  await assertNoLinks(prototypesRoot);
  await fs.mkdir(prototypesRoot, { recursive: true });
  const index = await buildPrototypeIndex({ workspace });
  return { command: "init", workspace: toPosix(workspace), index: toPosix(path.relative(workspace, index.outputFile)), count: index.payload.summary.artifacts };
}

async function createPrototype() {
  const title = required(args.title, "create requires --title");
  const question = required(args.question, "create requires --question");
  const profile = args.profile || "blank";
  if (!profiles.has(profile)) throw new Error(`Unknown profile: ${profile}. Use blank, tool, mobile, or canvas.`);
  const owner = await allocateOwner(args.slug || slugify(title));
  await copyScaffold(profile, owner.folder);
  await writeOwnerFiles(owner, { title, question, profile, status: "draft", artifactKind: "prototype" }, { initializeData: true });
  await buildPrototypeIndex({ workspace });
  return { command: "create", id: owner.id, path: toPosix(path.relative(workspace, owner.folder)), profile };
}

async function adoptPrototype() {
  const source = path.resolve(required(args.path, "adopt requires --path"));
  await assertNoLinks(source);
  if (!(await fs.stat(source)).isDirectory() || !(await fs.stat(path.join(source, "index.html")).catch(() => null))?.isFile()) throw new Error("adopt needs a source folder with an index.html file.");
  if (isWithin(source, prototypesRoot)) throw new Error("adopt source cannot contain the prototypes output folder.");
  const title = args.title || path.basename(source);
  const question = required(args.question, "adopt requires --question");
  const owner = await allocateOwner(args.slug || slugify(title));
  await copyTree(source, owner.folder, { exclude: ["proof"] });
  await writeOwnerFiles(owner, { title, question, profile: "imported", status: "draft", artifactKind: "prototype" });
  await buildPrototypeIndex({ workspace });
  return { command: "adopt", id: owner.id, path: toPosix(path.relative(workspace, owner.folder)), profile: "imported" };
}

async function forkPrototype() {
  const source = await artifactRecord(required(args.from || args.id, "fork requires --from"));
  const title = args.title || `${source.metadata.title} copy`;
  await assertNoLinks(path.join(source.folder, "artifact-data.js"));
  const generatedData = await fs.readFile(path.join(source.folder, "artifact-data.js"), "utf8").catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  const owner = await allocateOwner(args.slug || slugify(title));
  await copyTree(source.folder, owner.folder, { exclude: ["proof"] });
  await writeOwnerFiles(owner, {
    ...source.metadata,
    title,
    question: args.question || source.metadata.question,
    status: "draft",
    parentId: source.id
  }, { initializeData: generatedData === artifactDataScript(source.metadata) });
  await buildPrototypeIndex({ workspace });
  return { command: "fork", id: owner.id, from: source.id, path: toPosix(path.relative(workspace, owner.folder)) };
}

async function comparePrototypes() {
  const ids = (args.ids || args.id || "").split(",").map((value) => value.trim()).filter(Boolean);
  if (ids.length < 2) throw new Error("compare requires --ids <id>,<id>[,<id>]");
  const payload = await collectPrototypeIndex({ workspace });
  const variants = ids.map((id) => resolvePrototypeId(id, payload.prototypes)).map((entry) => ({ id: entry.id, title: entry.title }));
  const title = args.title || `Compare ${variants.map((entry) => entry.title).join(" / ")}`;
  const question = args.question || "Which option should we keep?";
  const owner = await allocateOwner(args.slug || slugify(title));
  const iframeSrc = variants.map((entry) => ({ ...entry, src: relativeFrom(owner.id, entry.id) }));
  await fs.mkdir(owner.folder, { recursive: true });
  await fs.writeFile(path.join(owner.folder, "index.html"), compareHtml(title, iframeSrc));
  await writeOwnerFiles(owner, { title, question, profile: "compare", status: "draft", artifactKind: "compare", variants: iframeSrc.map(({ id, title: variantTitle }) => ({ id, title: variantTitle })) });
  await buildPrototypeIndex({ workspace });
  return { command: "compare", id: owner.id, variants: iframeSrc.map((entry) => entry.id), path: toPosix(path.relative(workspace, owner.folder)) };
}

function relativeFrom(compareId, variantId) {
  const fromParts = compareId.split("/");
  const toParts = variantId.split("/");
  let index = 0;
  while (index < fromParts.length && fromParts[index] === toParts[index]) index += 1;
  return `${"../".repeat(fromParts.length - index)}${toParts.slice(index).map(encodeURIComponent).join("/")}/index.html`;
}

async function sync() {
  const index = await buildPrototypeIndex({ workspace, renderer: args.renderer || "auto" });
  return { command: "sync", index: toPosix(path.relative(workspace, index.outputFile)), inventory: toPosix(path.relative(workspace, index.inventoryFile)), rendererWritten: index.rendererWritten, count: index.payload.summary.artifacts };
}

async function status() {
  const payload = await collectPrototypeIndex({ workspace });
  if (args.id) {
    const record = await artifactRecord(args.id);
    return { command: "status", id: record.id, title: record.metadata.title, status: record.metadata.status, path: toPosix(path.relative(workspace, record.folder)) };
  }
  return {
    command: "status",
    count: payload.summary.artifacts,
    artifacts: payload.prototypes.map((entry) => ({ id: entry.id, title: entry.title, status: entry.status, kind: entry.artifactKind }))
  };
}

async function openPrototype() {
  const record = await artifactRecord(required(args.id, "open requires --id"));
  const target = path.join(record.folder, "index.html");
  const url = pathToFileURL(target).href;
  if (args.open) await launchUrl(url);
  return { command: "open", id: record.id, url, opened: Boolean(args.open) };
}

async function previewPrototype() {
  const host = "127.0.0.1";
  const requestedPort = args.port === undefined ? 8787 : Number(args.port);
  if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) throw new Error("preview --port must be between 0 and 65535");
  let relative = "index.html";
  let id = null;
  if (args.id) {
    const record = await artifactRecord(args.id);
    id = record.id;
    relative = `${record.id.split("/").map(encodeURIComponent).join("/")}/index.html`;
  }
  await assertNoLinks(prototypesRoot);
  await fs.mkdir(prototypesRoot, { recursive: true });
  if (!(await exists(path.join(prototypesRoot, "index.html")))) await buildPrototypeIndex({ workspace });
  const server = http.createServer((request, response) => {
    serveStaticRequest(request, response, prototypesRoot).catch(() => response.writeHead(500).end("Preview failed"));
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(requestedPort, host, resolve));
  const url = `http://${host}:${server.address().port}/${relative}`;
  const info = { command: "preview", id, status: "serving", url, stop: "Ctrl+C" };
  if (args.check) {
    const response = await fetch(url);
    const body = await response.text();
    await new Promise((resolve) => server.close(resolve));
    return { ...info, status: response.ok && /<!doctype html|<html/i.test(body) ? "passed" : "blocked", httpStatus: response.status, stopped: true };
  }
  if (args.open) await launchUrl(url);
  print({ ...info, opened: Boolean(args.open) });
  await new Promise((resolve) => {
    const stop = () => server.close(resolve);
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
  return null;
}

async function runVerify() {
  return {
    command: "verify",
    ...await verifyPrototype({ workspace, id: required(args.id, "verify requires --id"), write: Boolean(args.write) })
  };
}

async function attachProof() {
  const record = await artifactRecord(required(args.id, "attach-proof requires --id"));
  const files = [].concat(args.file || args.files || []).flatMap((value) => String(value).split(",")).map((value) => value.trim()).filter(Boolean);
  if (!files.length) throw new Error("attach-proof requires --file <path>");
  const proofRoot = path.join(record.folder, "proof");
  await assertNoLinks(proofRoot);
  const destinations = new Set();
  for (const file of files) {
    const source = path.resolve(file);
    const destination = path.join(proofRoot, path.basename(source));
    if (!(await fs.stat(source)).isFile()) throw new Error(`Proof source is not a file: ${source}`);
    if (destinations.has(destination) || await exists(destination) || path.basename(destination) === "verification-report.json") throw new Error(`Proof destination already exists or is reserved: ${destination}`);
    destinations.add(destination);
  }
  await fs.mkdir(proofRoot, { recursive: true });
  const copied = [];
  for (const file of files) {
    const source = path.resolve(file);
    const destination = path.join(proofRoot, path.basename(source));
    await fs.copyFile(source, destination, constants.COPYFILE_EXCL);
    copied.push(toPosix(path.relative(record.folder, destination)));
  }
  return { command: "attach-proof", id: record.id, files: copied };
}

async function runPack() {
  const packed = await packPrototype({
    workspace,
    id: required(args.id, "pack requires --id"),
    output: args.output,
    includeProof: Boolean(args["include-proof"]),
    zip: !args["no-zip"]
  });
  return { command: "pack", id: packed.manifest.primaryId, packRoot: toPosix(path.relative(workspace, packed.packRoot)), zipPath: packed.zipPath ? toPosix(path.relative(workspace, packed.zipPath)) : null, sourceIds: packed.manifest.sourceIds };
}

async function shipPrototype() {
  const id = required(args.id, "ship requires --id");
  const verification = await verifyPrototype({ workspace, id, write: true });
  if (verification.status !== "passed") return { command: "ship", id, status: "blocked", verification };
  const packed = await packPrototype({ workspace, id, includeProof: Boolean(args["include-proof"]) });
  const record = await artifactRecord(id);
  await writeJson(path.join(record.folder, "metadata.json"), { ...record.metadata, status: "complete" });
  await buildPrototypeIndex({ workspace });
  return { command: "ship", id: record.id, status: "packed", packRoot: toPosix(path.relative(workspace, packed.packRoot)), zipPath: packed.zipPath ? toPosix(path.relative(workspace, packed.zipPath)) : null };
}

async function allocateOwner(slug) {
  const date = args.date || new Date().toISOString().slice(0, 10);
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw new Error("--date must be a valid YYYY-MM-DD date.");
  const [year, month] = date.split("-");
  await collectPrototypeIndex({ workspace });
  const monthRoot = path.join(prototypesRoot, year, month);
  await assertNoLinks(monthRoot);
  await fs.mkdir(monthRoot, { recursive: true });
  const next = await nextSequence(monthRoot);
  const folderName = `${String(next).padStart(3, "0")}-${slugify(slug)}`;
  const folder = path.join(monthRoot, folderName);
  await fs.mkdir(folder);
  return { id: `${year}/${month}/${folderName}`, folder, date, number: next };
}

async function nextSequence(monthRoot) {
  const names = await fs.readdir(monthRoot);
  const highest = names.map((name) => Number(name.match(/^(\d+)-/)?.[1])).filter(Number.isFinite);
  return (highest.length ? Math.max(...highest) : 0) + 1;
}

async function copyScaffold(profile, folder) {
  const assets = {
    blank: "prototype-blank",
    tool: "prototype-shell",
    mobile: "prototype-mobile",
    canvas: "prototype-canvas"
  };
  await copyTree(path.join(skillRoot, "assets", assets[profile]), folder);
}

async function writeOwnerFiles(owner, fields, { initializeData = false } = {}) {
  const metadata = {
    ...fields,
    schemaVersion: 1,
    artifactKind: fields.artifactKind || "prototype",
    entrypoint: "index.html",
    id: owner.id,
    title: fields.title,
    question: fields.question,
    status: fields.status || "draft",
    date: owner.date || fields.date,
    number: owner.number,
    profile: fields.profile || "blank",
    tags: fields.tags || ["browser-ui"],
    parentId: fields.parentId || null,
    variants: fields.variants || []
  };
  await writeJson(path.join(owner.folder, "metadata.json"), metadata);
  const artifactData = path.join(owner.folder, "artifact-data.js");
  if (metadata.artifactKind === "prototype" && initializeData) {
    await fs.writeFile(artifactData, artifactDataScript(metadata));
  }
  const readme = path.join(owner.folder, "README.md");
  if (!(await exists(readme))) {
    await fs.writeFile(readme, `# ${metadata.title}\n\nQuestion: ${metadata.question}\n\nRun: open \`index.html\` or use the installed skill's portable preview command with \`--id ${metadata.id}\` and your workspace path.\n`);
  }
}

function artifactDataScript(metadata) {
  return `window.PROTOTYPE_ARTIFACT_DATA = ${JSON.stringify({ id: metadata.id, title: metadata.title, question: metadata.question, status: metadata.status }, null, 2)};\n`;
}

async function artifactRecord(id) {
  const payload = await collectPrototypeIndex({ workspace });
  const entry = resolvePrototypeId(id, payload.prototypes);
  const folder = entry.folder;
  const metadata = JSON.parse(await fs.readFile(path.join(folder, "metadata.json"), "utf8"));
  if (metadata.entrypoint !== "index.html") throw new Error(`Owner entrypoint must be index.html: ${entry.id}`);
  return { id: entry.id, folder, metadata };
}

async function copyTree(from, to, { exclude = [] } = {}) {
  const stat = await fs.lstat(from);
  if (stat.isSymbolicLink()) throw new Error(`Cannot copy linked path: ${from}`);
  if (stat.isFile()) {
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(from, to);
    return;
  }
  await fs.mkdir(to, { recursive: true });
  for (const entry of await fs.readdir(from, { withFileTypes: true })) {
    if (exclude.includes(entry.name) || entry.name === ".git" || entry.name === "node_modules") continue;
    const source = path.join(from, entry.name);
    const destination = path.join(to, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Cannot copy linked path: ${source}`);
    if (entry.isDirectory()) await copyTree(source, destination, { exclude });
    else if (entry.isFile()) await fs.copyFile(source, destination);
  }
}

async function serveStaticRequest(request, response, root) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname).replace(/^\/+/, ""); }
  catch { response.writeHead(400).end("Invalid URL"); return; }
  let candidate = path.resolve(root, pathname || "index.html");
  if (!isWithin(root, candidate)) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  const stat = await fs.stat(candidate).catch(() => null);
  if (stat?.isDirectory()) candidate = path.join(candidate, "index.html");
  try { await assertNoLinks(candidate); }
  catch { response.writeHead(403).end("Forbidden"); return; }
  const content = await fs.readFile(candidate).catch(() => null);
  if (!content) {
    response.writeHead(404).end("Not found");
    return;
  }
  const type = {
    ".html": "text/html",
    ".css": "text/css",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".woff2": "font/woff2"
  }[path.extname(candidate).toLowerCase()] || "application/octet-stream";
  response.writeHead(200, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" });
  response.end(content);
}

async function launchUrl(url) {
  if (process.platform === "win32") await execFileAsync("rundll32", ["url.dll,FileProtocolHandler", url]);
  else if (process.platform === "darwin") await execFileAsync("open", [url]);
  else await execFileAsync("xdg-open", [url]);
}

function compareHtml(title, variants) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; background: #111; color: #ededed; font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
    nav { display: flex; gap: 8px; padding: 8px 12px; border-bottom: 1px solid #222; }
    button { background: #111; color: inherit; border: 1px solid #333; border-radius: 6px; padding: 6px 10px; }
    button[aria-current="true"] { background: #e8ba74; color: #000; }
    iframe { width: 100%; height: calc(100dvh - 41px); border: 0; background: #111; }
  </style>
</head>
<body>
  <nav id="nav"></nav>
  <iframe id="frame" title="variant"></iframe>
  <script>
    const variants = ${JSON.stringify(variants).replaceAll("<", "\\u003c")};
    const nav = document.getElementById("nav");
    const frame = document.getElementById("frame");
    function show(index) {
      variants.forEach((variant, current) => {
        const button = nav.children[current];
        button.setAttribute("aria-current", String(current === index));
      });
      frame.src = variants[index].src;
    }
    variants.forEach((variant, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = variant.title;
      button.addEventListener("click", () => show(index));
      nav.append(button);
    });
    show(0);
  </script>
</body>
</html>
`;
}

function printHelp() {
  console.log(`Prototype Lab

Commands:
  init
  quick|create --title <name> --question <text> [--profile blank|tool|mobile|canvas]
  adopt --path <folder> --question <text> [--title <name>]
  fork --from <id> [--title <name>]
  compare --ids <id>,<id>[,<id>] [--title <name>] [--question <text>]
  sync [--renderer auto|replace]
  status [--id <id>]
  open --id <id>
  preview [--id <id>] [--port <n>] [--check] [--open]
  verify --id <id> [--write]
  attach-proof --id <id> --file <path>
  pack --id <id> [--include-proof] [--no-zip]
  ship --id <id> [--include-proof]

Inventory: prototypes/index.json is refreshed. Custom index.html is preserved.
Use sync --renderer replace to replace it with the generic gallery.

Live in-product variants: keep them in the prototype. See references/picker.md.
Throwaway logic checks: use the repository's normal tools.`);
  return null;
}

function unknownCommand() {
  throw new Error(`Unknown command: ${command}. Run without a command for help.`);
}

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "-h" || token === "--help") {
      parsed.help = true;
      continue;
    }
    if (!token.startsWith("--")) throw new Error(`Unexpected argument: ${token}`);
    const [name, inline] = token.slice(2).split("=", 2);
    const value = inline ?? (argv[index + 1] && !argv[index + 1].startsWith("--") ? argv[++index] : true);
    parsed[name] = parsed[name] ? [].concat(parsed[name], value) : value;
  }
  return parsed;
}

function required(value, message) {
  if (!value || value === true) throw new Error(message);
  return value;
}

function slugify(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "prototype";
}

function isWithin(parent, candidate) {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function toPosix(value) {
  return value.replaceAll("\\", "/");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[character]));
}

function print(value) {
  console.log(JSON.stringify(value, null, 2));
}

async function exists(file) {
  return Boolean(await fs.stat(file).catch(() => null));
}

async function writeJson(file, value) {
  await fs.writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
}
