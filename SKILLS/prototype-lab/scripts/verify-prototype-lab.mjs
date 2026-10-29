#!/usr/bin/env node

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoLinks, collectPrototypeIndex, prototypeSources, resolvePrototypeId } from "./build-prototype-index.mjs";

export async function verifyPrototype({ workspace = process.cwd(), id, write = false } = {}) {
  const workspaceRoot = path.resolve(workspace);
  const payload = await collectPrototypeIndex({ workspace: workspaceRoot });
  const resolved = resolvePrototypeId(id, payload.prototypes);
  const folder = resolved.folder;
  const metadata = await readJson(path.join(folder, "metadata.json"), null);
  const errors = [];
  const warnings = [];
  const checks = [];

  if (!metadata) errors.push(issue("missing-metadata", "metadata.json is missing or invalid."));
  else {
    check(Boolean(metadata.title), "metadata-title", "metadata title exists", errors, checks);
    check(Boolean(metadata.question && metadata.question !== "What should this prototype help decide?"), "metadata-question", "decision question is specific", errors, checks);
    check(metadata.entrypoint === "index.html", "metadata-entrypoint", "entrypoint is index.html", errors, checks);
  }

  try {
    const sources = prototypeSources(resolved, payload.prototypes);
    for (const source of sources) {
      const entrypoint = path.join(source.folder, "index.html");
      await assertNoLinks(entrypoint);
      const present = (await fs.stat(entrypoint).catch((error) => { if (error.code === "ENOENT") return null; throw error; }))?.isFile();
      check(present, "entrypoint-exists", `${source.id}: index.html file exists`, errors, checks);
      if (!present) continue;
      const runtime = await inspectRuntime(source.folder, { sources, kind: source.artifactKind });
      errors.push(...runtime.errors);
      warnings.push(...runtime.warnings);
      checks.push(...runtime.checks);
    }
  } catch (error) {
    errors.push(issue("unreadable-runtime", error.message));
  }

  let proofFiles = [];
  try { proofFiles = (await listFiles(path.join(folder, "proof"))).filter((file) => path.basename(file) !== "verification-report.json"); }
  catch (error) { errors.push(issue("unreadable-proof", error.message)); }
  if (!proofFiles.length) warnings.push(issue("missing-proof", "Add a browser screenshot under proof/ after you look at it."));
  else warnings.push(issue("unverified-proof", "Attached files need human or browser review; their presence does not prove behavior."));

  const report = {
    id: resolved.id,
    status: errors.length ? "blocked" : "passed",
    verifiedAt: new Date().toISOString(),
    proofCount: proofFiles.length,
    checks,
    warnings,
    errors
  };
  if (write) {
    const output = path.join(folder, "proof", "verification-report.json");
    await assertNoLinks(output);
    await fs.mkdir(path.dirname(output), { recursive: true });
    await fs.writeFile(output, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    report.report = toPosix(path.relative(workspaceRoot, output));
  }
  return report;
}

async function inspectRuntime(folder, { sources, kind } = {}) {
  const errors = [];
  const warnings = [];
  const checks = [];
  const allFiles = await listFiles(folder);
  const fileSet = new Set(allFiles.map((file) => toPosix(path.relative(folder, file))));
  const textFiles = allFiles.filter((file) => /\.(?:html|svg|css|js|mjs|json|md)$/i.test(file) && !toPosix(path.relative(folder, file)).startsWith("proof/"));
  const localPath = /(?:\b[A-Z]:[\\/]|file:\/\/\/|\/(?:Users|home)\/)/i;

  for (const file of textFiles) {
    const relative = toPosix(path.relative(folder, file));
    const content = await fs.readFile(file, "utf8");
    if (localPath.test(content)) errors.push(issue("local-path", `${relative} leaks a local filesystem path.`));
    for (const reference of runtimeReferences(content, path.extname(file))) {
      if (/^(?:https?:)?\/\//i.test(reference)) { errors.push(issue("external-runtime", `${relative} uses an external runtime dependency: ${reference}`)); continue; }
      if (/^[\\/]|^[a-z][a-z\d+.-]*:/i.test(reference) && !/^(?:data:|blob:)/i.test(reference)) { errors.push(issue("root-relative-runtime", `${relative} uses a non-portable runtime URL: ${reference}`)); continue; }
      if (skipReference(reference)) continue;
      const clean = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
      if (!clean) continue;
      const resolved = path.normalize(path.join(path.dirname(file), clean));
      const target = toPosix(path.relative(folder, resolved));
      const inCompare = kind === "compare" && sources.some((source) => isWithin(source.folder, resolved));
      if (!isWithin(folder, resolved) && !inCompare) { errors.push(issue("escaping-reference", `${relative} references ${reference} outside the artifact.`)); continue; }
      await assertNoLinks(resolved);
      const present = fileSet.has(target) || (await fs.stat(resolved).catch((error) => { if (error.code === "ENOENT") return null; throw error; }))?.isFile();
      if (!present) errors.push(issue("missing-reference", `${relative} references missing file ${reference}.`));
    }
  }
  if (!errors.some((entry) => ["external-runtime", "root-relative-runtime", "local-path", "escaping-reference", "missing-reference"].includes(entry.code))) {
    checks.push("known static runtime references are local and present");
  }
  if (!textFiles.some((file) => /\.html?$/i.test(file))) warnings.push(issue("no-html-runtime", "No HTML runtime file was found."));
  return { errors, warnings, checks };
}

function runtimeReferences(content, extension) {
  const values = [];
  if (/^\.(?:html?|svg)$/i.test(extension)) {
    const markup = content.replace(/<!--[\s\S]*?-->/g, "");
    for (const match of markup.matchAll(/<(?:script|img|iframe|audio|video|source|link|image|use)\b[^>]*\b(?:src|href)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)) values.push(match[1] || match[2] || match[3]);
  }
  if (/^\.(?:css|html?)$/i.test(extension)) {
    for (const match of content.matchAll(/url\(\s*(?:"([^"]+)"|'([^']+)'|([^\s)]+))\s*\)|@import\s+["']([^"']+)["']/gi)) values.push(match[1] || match[2] || match[3] || match[4]);
  }
  if (/^\.(?:m?js|html?)$/i.test(extension)) {
    for (const match of content.matchAll(/\b(?:import|export)\s+(?:[^;"'\n]*?\s+from\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\bnew\s+URL\s*\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url/gi)) values.push(match[1] || match[2] || match[3]);
  }
  return values;
}

function skipReference(value) {
  return /^(?:data:|blob:|#)/i.test(value) || value === "";
}

function isWithin(parent, candidate) {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function check(condition, code, message, errors, checks) {
  if (condition) checks.push(message);
  else errors.push(issue(code, message));
}

function issue(code, message) {
  return { code, message };
}

function toPosix(value) {
  return value.replaceAll("\\", "/");
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

async function listFiles(root, current = root, output = []) {
  await assertNoLinks(current);
  const entries = await fs.readdir(current, { withFileTypes: true }).catch((error) => {
    if (current === root && error.code === "ENOENT") return [];
    throw error;
  });
  for (const entry of entries) {
    const file = path.join(current, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Linked runtime file: ${file}`);
    if (entry.name === ".dropped") continue;
    if (entry.isDirectory()) await listFiles(root, file, output);
    else if (entry.isFile()) output.push(file);
  }
  return output;
}

function parseArgs(values) {
  const parsed = {};
  for (let index = 0; index < values.length; index += 1) {
    const token = values[index];
    if (!token.startsWith("--")) throw new Error(`Unexpected argument: ${token}`);
    const [name, inline] = token.slice(2).split("=", 2);
    if (inline !== undefined) parsed[name] = inline || true;
    else if (values[index + 1] && !values[index + 1].startsWith("--")) parsed[name] = values[++index];
    else parsed[name] = true;
  }
  return parsed;
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.id) {
    console.log("Verify one Prototype Lab artifact\n\nUsage:\n  verify-prototype-lab.mjs --id <id> [--workspace <path>] [--write]");
  } else {
    const result = await verifyPrototype({ workspace: args.workspace || process.cwd(), id: args.id, write: Boolean(args.write) });
    console.log(JSON.stringify(result, null, 2));
    if (result.status === "blocked") process.exitCode = 1;
  }
}
