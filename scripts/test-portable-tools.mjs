import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manager = path.join(repositoryRoot, "SKILLS", "prototype-lab", "scripts", "manage-prototype-lab.mjs");
const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "prototype-lab-portable-"));

try {
  await run("init");
  const first = await run("quick", "--title", "Child", "--question", "Is the child portable?", "--profile", "blank");
  const second = await run("quick", "--title", "Sibling", "--question", "Is the sibling portable?", "--profile", "blank");
  await fs.mkdir(path.join(artifactFolder(first.id), "proof"), { recursive: true });
  await fs.writeFile(path.join(artifactFolder(first.id), "proof", "note.txt"), "omit me\n", "utf8");
  const compared = await run("compare", "--ids", `${first.id},${second.id}`, "--title", "Pair");
  const packed = await run("pack", "--id", compared.id);
  const packRoot = path.join(workspace, packed.packRoot);
  const manifest = JSON.parse(await fs.readFile(path.join(packRoot, "pack.json"), "utf8"));
  assert.equal(manifest.primaryId, compared.id);
  assert.deepEqual(manifest.sourceIds.slice().sort(), [compared.id, first.id, second.id].sort());
  assert.equal(manifest.includesProof, false);
  assert.equal(await exists(path.join(packRoot, "prototypes", ...first.id.split("/"), "index.html")), true);
  assert.equal(await exists(path.join(packRoot, "prototypes", ...first.id.split("/"), "proof")), false);
  const repeated = await run("pack", "--id", compared.id);
  assert.equal(repeated.packRoot, packed.packRoot);
  await fs.writeFile(path.join(packRoot, "operator-note.txt"), "keep this\n");
  await assert.rejects(run("pack", "--id", compared.id), /untracked/);
  assert.equal(await fs.readFile(path.join(packRoot, "operator-note.txt"), "utf8"), "keep this\n");
  await assert.rejects(run("pack", "--id", first.id, "--output", path.dirname(artifactFolder(first.id))), /overlap/);
  assert.equal(await exists(path.join(artifactFolder(first.id), "metadata.json")), true);
  const nested = await run("compare", "--ids", `${compared.id},${first.id}`, "--title", "Nested pair");
  const nestedPack = await run("pack", "--id", nested.id);
  assert.deepEqual(nestedPack.sourceIds.slice().sort(), [nested.id, compared.id, first.id, second.id].sort());

  const leakFile = path.join(artifactFolder(second.id), "app.js");
  const leakedPath = ["C:", "work", "secret"].join("\\");
  await fs.appendFile(leakFile, `\nconst leaked = ${JSON.stringify(leakedPath)};\n`, "utf8");
  const leakedPack = await run("pack", "--id", second.id);
  const packedApp = await fs.readFile(path.join(workspace, leakedPack.packRoot, "prototypes", ...second.id.split("/"), "app.js"), "utf8");
  assert.equal(packedApp.includes(leakedPath), false);
  assert.match(packedApp, /<local-path>/);
  const leakedPackRoot = path.join(workspace, leakedPack.packRoot);
  const archivePath = path.join(workspace, leakedPack.zipPath);
  await fs.writeFile(archivePath, "operator archive");
  await assert.rejects(run("pack", "--id", second.id), /unowned or edited ZIP/);
  assert.equal(await fs.readFile(archivePath, "utf8"), "operator archive");
  assert.equal(await exists(path.join(leakedPackRoot, "pack.json")), true);

  console.log("prototype-lab portable tools ok");
} finally {
  await fs.rm(workspace, { recursive: true, force: true });
}

async function run(...args) {
  const { stdout } = await execFileAsync(process.execPath, [manager, ...args, "--workspace", workspace], { cwd: workspace, encoding: "utf8" });
  return JSON.parse(stdout);
}

function artifactFolder(id) {
  return path.join(workspace, "prototypes", ...id.split("/"));
}

async function exists(file) {
  return Boolean(await fs.stat(file).catch(() => null));
}
