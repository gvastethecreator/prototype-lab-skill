#!/usr/bin/env node

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export async function collectPrototypeIndex({ workspace = process.cwd() } = {}) {
  const workspaceRoot = path.resolve(workspace);
  const prototypesRoot = path.join(workspaceRoot, "prototypes");
  await assertNoLinks(prototypesRoot);
  const packageJson = await readJson(path.join(workspaceRoot, "package.json"), {});
  const commandPrefix = packageJson.scripts?.lab ? "pnpm run lab --" : "node <skill-root>/scripts/manage-prototype-lab.mjs";
  const files = await findMetadata(prototypesRoot);
  const prototypes = [];

  for (const file of files) {
    const folder = path.dirname(file);
    const metadata = JSON.parse(await fs.readFile(file, "utf8"));
    const id = toPosix(path.relative(prototypesRoot, folder));
    if (!metadata || Array.isArray(metadata) || typeof metadata !== "object") throw new Error(`Invalid metadata: ${file}`);
    if (metadata.id !== undefined && metadata.id !== id) throw new Error(`Metadata id does not match its owner folder: ${file}`);
    if (metadata.title !== undefined && typeof metadata.title !== "string") throw new Error(`Invalid title: ${file}`);
    prototypes.push({
      id,
      title: metadata.title || path.basename(id),
      path: `./${id}/index.html`,
      question: metadata.question || "",
      status: metadata.status || "draft",
      date: metadata.date || "",
      profile: metadata.profile || "blank",
      artifactKind: metadata.artifactKind || "prototype",
      sequence: Number(metadata.number) || sequenceFromId(id),
      variants: Array.isArray(metadata.variants) ? metadata.variants : [],
      folder
    });
  }

  prototypes.sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.sequence - a.sequence || a.id.localeCompare(b.id));
  return {
    generatedAt: new Date().toISOString(),
    commandPrefix,
    prototypes,
    summary: {
      artifacts: prototypes.length,
      prototypes: prototypes.filter((entry) => entry.artifactKind !== "compare").length,
      compares: prototypes.filter((entry) => entry.artifactKind === "compare").length
    }
  };
}

export function resolvePrototypeId(id, prototypes) {
  if (!id) throw new Error("Prototype id is required");
  const normalized = String(id).replace(/^prototypes[\\/]/, "").replace(/[\\/]+index\.html$/i, "").replaceAll("\\", "/");
  const matches = prototypes.filter((entry) => (
    entry.id === normalized
    || entry.id.split("/").at(-1) === normalized
    || String(entry.sequence).padStart(3, "0") === normalized
    || entry.title.toLowerCase() === normalized.toLowerCase()
  ));
  if (matches.length !== 1) throw new Error(matches.length ? `Ambiguous prototype reference: ${id}` : `Prototype not found: ${id}`);
  return matches[0];
}

export function prototypeSources(primary, prototypes) {
  const selected = new Map();
  function visit(entry) {
    if (selected.has(entry.id)) return;
    selected.set(entry.id, entry);
    for (const variant of entry.variants) {
      const child = prototypes.find((candidate) => candidate.id === variant?.id);
      if (!child) throw new Error(`Missing comparison owner: ${variant?.id}`);
      visit(child);
    }
  }
  visit(primary);
  return [...selected.values()];
}

export async function assertNoLinks(file) {
  const absolute = path.resolve(file);
  let current = path.parse(absolute).root;
  for (const part of absolute.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    const stat = await fs.lstat(current).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (!stat) break;
    if (stat.isSymbolicLink()) throw new Error(`Linked path is outside the portable owner contract: ${current}`);
  }
}

export async function writePrototypeInventory({ workspace = process.cwd() } = {}) {
  const workspaceRoot = path.resolve(workspace);
  const prototypesRoot = path.join(workspaceRoot, "prototypes");
  await assertNoLinks(prototypesRoot);
  await fs.mkdir(prototypesRoot, { recursive: true });
  const payload = await collectPrototypeIndex({ workspace: workspaceRoot });
  const inventoryFile = path.join(prototypesRoot, "index.json");
  const inventory = { ...payload, prototypes: payload.prototypes.map(({ folder, ...entry }) => entry) };
  await fs.writeFile(inventoryFile, `${JSON.stringify(inventory, null, 2)}\n`, "utf8");
  return { inventoryFile, payload };
}

export async function buildPrototypeIndex({ workspace = process.cwd(), renderer = "auto" } = {}) {
  if (!["auto", "replace"].includes(renderer)) throw new Error("renderer must be auto or replace");
  const { inventoryFile, payload } = await writePrototypeInventory({ workspace });
  const outputFile = path.join(path.resolve(workspace), "prototypes", "index.html");
  const existing = await fs.readFile(outputFile, "utf8").catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  const rendererWritten = renderer === "replace" || existing === null || isManagedRenderer(existing);
  if (rendererWritten) {
    const html = renderPrototypeIndex(payload);
    await fs.writeFile(outputFile, `<!-- prototype-lab-renderer-sha256:${sha256(html)} -->\n${html}`, "utf8");
  }
  return { outputFile, inventoryFile, payload, rendererWritten };
}

function isManagedRenderer(html) {
  const marker = html.match(/^<!-- prototype-lab-renderer-sha256:([a-f0-9]{64}) -->\n/);
  return Boolean(marker && sha256(html.slice(marker[0].length)) === marker[1]);
}

function sha256(content) {
  return createHash("sha256").update(content).digest("hex");
}

export function renderPrototypeIndex(payload) {
  const rows = payload.prototypes.map((entry) => (
    `<li><a href="./${escapeHtml(entry.id.split("/").map(encodeURIComponent).join("/"))}/index.html">${escapeHtml(entry.title)}</a> <span>${escapeHtml(entry.status)}</span> <code>${escapeHtml(entry.id)}</code></li>`
  )).join("\n") || "<li>No prototypes yet. Run <code>lab quick --title \"Name\" --question \"What should this decide?\"</code>.</li>";
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Prototype Lab</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; padding: 24px; background: #111; color: #ededed; font: 13px/1.45 ui-sans-serif, system-ui, sans-serif; }
    h1 { font-size: 20px; font-weight: 600; }
    ul { list-style: none; padding: 0; margin: 16px 0 0; display: grid; gap: 8px; }
    li { display: flex; gap: 12px; align-items: baseline; }
    a { color: #e8ba74; }
    span { color: #a1a1a1; }
    code { color: #737373; font-size: 11px; }
  </style>
</head>
<body>
  <h1>Prototype Lab</h1>
  <p>${payload.summary.artifacts} artifact${payload.summary.artifacts === 1 ? "" : "s"}</p>
  <ul>
${rows}
  </ul>
</body>
</html>
`;
  return html;
}

async function findMetadata(root, current = root, output = []) {
  const entries = await fs.readdir(current, { withFileTypes: true }).catch((error) => {
    if (current === root && error.code === "ENOENT") return [];
    throw error;
  });
  if (entries.some((entry) => entry.name === "metadata.json" && entry.isFile())) {
    output.push(path.join(current, "metadata.json"));
    return output;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const file = path.join(current, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Linked owner path: ${file}`);
    if (entry.isDirectory()) await findMetadata(root, file, output);
  }
  return output;
}

function sequenceFromId(id) {
  return Number(String(id).match(/\/(\d+)-/)?.[1]) || 0;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[character]));
}

function toPosix(value) {
  return value.replaceAll("\\", "/");
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  const { outputFile, inventoryFile, payload, rendererWritten } = await buildPrototypeIndex({ workspace: process.cwd() });
  console.log(`Wrote ${inventoryFile.replaceAll("\\", "/")}`);
  console.log(`${rendererWritten ? "Wrote" : "Preserved"} ${outputFile.replaceAll("\\", "/")}`);
  console.log(`Indexed ${payload.summary.artifacts} artifacts.`);
}
