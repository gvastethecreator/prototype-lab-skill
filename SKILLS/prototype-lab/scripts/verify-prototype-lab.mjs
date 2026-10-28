#!/usr/bin/env node

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { collectPrototypeIndex, resolvePrototypeId } from "./build-prototype-index.mjs";

export async function verifyPrototype({ workspace = process.cwd(), id, write = false } = {}) {
  const workspaceRoot = path.resolve(workspace);
  const payload = await collectPrototypeIndex({ workspace: workspaceRoot });
  const resolved = resolvePrototypeId(id, payload.prototypes);
  const folder = path.join(workspaceRoot, "prototypes", ...resolved.id.split("/"));
  const metadata = await readJson(path.join(folder, "metadata.json"), null);
  const errors = [];
  const warnings = [];
  const checks = [];
  const prototypesRoot = path.join(workspaceRoot, "prototypes");

  if (!metadata) errors.push(issue("missing-metadata", "metadata.json is missing or invalid."));
  else {
    check(Boolean(metadata.title), "metadata-title", "metadata title exists", errors, checks);
    check(Boolean(metadata.question && metadata.question !== "What should this prototype help decide?"), "metadata-question", "decision question is specific", errors, checks);
    check(metadata.entrypoint === "index.html", "metadata-entrypoint", "entrypoint is index.html", errors, checks);
  }

  const entrypoint = path.join(folder, metadata?.entrypoint || "index.html");
  check(await exists(entrypoint), "entrypoint-exists", "entrypoint exists", errors, checks);
  if (await exists(entrypoint)) {
    const runtime = await inspectRuntime(folder, { prototypesRoot, kind: metadata?.artifactKind || "prototype" });
    errors.push(...runtime.errors);
    warnings.push(...runtime.warnings);
    checks.push(...runtime.checks);
  }

  const proofFiles = await listFiles(path.join(folder, "proof"));
  if (!proofFiles.length) warnings.push(issue("missing-proof", "Add a browser screenshot under proof/ after you look at it."));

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
    await fs.mkdir(path.dirname(output), { recursive: true });
    await fs.writeFile(output, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    report.report = toPosix(path.relative(workspaceRoot, output));
  }
  return report;
}

async function inspectRuntime(folder, { prototypesRoot, kind } = {}) {
  const errors = [];
  const warnings = [];
  const checks = [];
  const allFiles = await listFiles(folder);
  const fileSet = new Set(allFiles.map((file) => toPosix(path.relative(folder, file))));
  const textFiles = allFiles.filter((file) => /\.(?:html|css|js|mjs|json|md)$/i.test(file) && !toPosix(path.relative(folder, file)).startsWith("proof/"));
  const externalRuntime = /<(?:script|img|iframe|audio|video|source)\b[^>]*\bsrc=["']https?:\/\/|<link\b[^>]*\bhref=["']https?:\/\/|url\(\s*["']?https?:\/\//i;
  const rootRelative = /<(?:script|img|iframe|audio|video|source)\b[^>]*\bsrc=["']\/|<link\b[^>]*\bhref=["']\/|url\(\s*["']?\//i;
  const localPath = /(?:\b[A-Z]:\\|file:\/\/\/|\/(?:Users|home)\/)/i;

  for (const file of textFiles) {
    const relative = toPosix(path.relative(folder, file));
    const content = await fs.readFile(file, "utf8");
    if (externalRuntime.test(content)) errors.push(issue("external-runtime", `${relative} uses an external runtime dependency.`));
    if (rootRelative.test(content)) errors.push(issue("root-relative-runtime", `${relative} uses a root-relative runtime URL.`));
    if (localPath.test(content)) errors.push(issue("local-path", `${relative} leaks a local filesystem path.`));
    if (/\.html?$/i.test(file)) {
      for (const reference of htmlReferences(content)) {
        if (skipReference(reference)) continue;
        const clean = reference.split(/[?#]/, 1)[0];
        const resolved = path.normalize(path.join(path.dirname(file), clean));
        const target = toPosix(path.relative(folder, resolved));
        if (kind === "compare" && prototypesRoot && isWithin(prototypesRoot, resolved)) continue;
        if (target.startsWith("../") || path.isAbsolute(clean)) errors.push(issue("escaping-reference", `${relative} references ${reference} outside the artifact.`));
        else if (!fileSet.has(target) && !target.endsWith("/")) errors.push(issue("missing-reference", `${relative} references missing file ${reference}.`));
      }
    }
  }
  if (!errors.some((entry) => ["external-runtime", "root-relative-runtime", "local-path", "escaping-reference", "missing-reference"].includes(entry.code))) {
    checks.push("runtime is self-contained");
  }
  if (!textFiles.some((file) => /\.html?$/i.test(file))) warnings.push(issue("no-html-runtime", "No HTML runtime file was found."));
  return { errors, warnings, checks };
}

function htmlReferences(content) {
  const values = [];
  for (const match of content.matchAll(/<(?:script|img|iframe|audio|video|source|link)\b[^>]*\b(?:src|href)=["']([^"']+)["']/gi)) values.push(match[1]);
  return values;
}

function skipReference(value) {
  return /^(?:https?:|mailto:|tel:|data:|blob:|javascript:|#)/i.test(value) || value === "";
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

async function exists(file) {
  return Boolean(await fs.stat(file).catch(() => null));
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

async function listFiles(root, current = root, output = []) {
  const entries = await fs.readdir(current, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const file = path.join(current, entry.name);
    if (entry.isSymbolicLink() || entry.name === ".dropped") continue;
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
    console.log(JSON.stringify(await verifyPrototype({ workspace: args.workspace || process.cwd(), id: args.id, write: Boolean(args.write) }), null, 2));
  }
}
