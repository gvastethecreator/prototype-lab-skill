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
const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "prototype-lab-daily-"));

try {
  await run("init");
  const quick = await run("quick", "--title", "Daily board", "--question", "Can the operator recover?", "--profile", "tool");
  assert.equal(quick.profile, "tool");
  const quickFolder = artifactFolder(quick.id);
  const metadata = await readJson(path.join(quickFolder, "metadata.json"));
  assert.equal(metadata.entrypoint, "index.html");
  assert.equal(metadata.question, "Can the operator recover?");
  assert.match(await fs.readFile(path.join(quickFolder, "artifact-data.js"), "utf8"), /Daily board/);

  const verified = await run("verify", "--id", quick.id);
  assert.equal(verified.status, "passed", JSON.stringify(verified.errors || [], null, 2));

  const forked = await run("fork", "--from", quick.id, "--title", "Daily board compact");
  const forkMetadata = await readJson(path.join(artifactFolder(forked.id), "metadata.json"));
  assert.equal(forkMetadata.parentId, quick.id);

  const proofSource = path.join(workspace, "fork-note.txt");
  await fs.writeFile(proofSource, "manual evidence\n", "utf8");
  const attached = await run("attach-proof", "--id", forked.id, "--file", proofSource);
  assert.equal(attached.files.length, 1);

  const importedSource = path.join(workspace, "existing-static");
  await fs.mkdir(importedSource, { recursive: true });
  await fs.writeFile(path.join(importedSource, "index.html"), '<!doctype html><html><head><link rel="stylesheet" href="./style.css"></head><body><main>Imported</main></body></html>\n', "utf8");
  await fs.writeFile(path.join(importedSource, "style.css"), "body{margin:0}\n", "utf8");
  const adopted = await run("adopt", "--path", importedSource, "--title", "Imported static", "--question", "Is the imported build portable?");
  assert.equal(adopted.profile, "imported");
  assert.equal((await run("verify", "--id", adopted.id)).status, "passed");

  const canvas = await run("quick", "--title", "Canvas recipe", "--question", "Does the stage resize correctly?", "--profile", "canvas");
  assert.match(await fs.readFile(path.join(artifactFolder(canvas.id), "index.html"), "utf8"), /prototype-canvas/);
  assert.equal((await run("verify", "--id", canvas.id)).status, "passed");

  const compared = await run("compare", "--ids", `${quick.id},${forked.id}`, "--title", "Daily board comparison");
  assert.equal(compared.variants.length, 2);
  const compareHtml = await fs.readFile(path.join(artifactFolder(compared.id), "index.html"), "utf8");
  assert.match(compareHtml, /iframe/);
  assert.equal((await run("verify", "--id", compared.id)).status, "passed");

  const opened = await run("open", "--id", quick.id);
  assert.equal(opened.opened, false);
  assert.match(opened.url, /^file:/);
  const previewed = await run("preview", "--id", quick.id, "--port", "0", "--check");
  assert.equal(previewed.status, "passed");
  assert.equal(previewed.stopped, true);

  const packed = await run("pack", "--id", compared.id);
  assert.equal(packed.sourceIds.includes(quick.id), true);
  assert.equal(packed.sourceIds.includes(forked.id), true);
  assert.equal(await exists(path.join(workspace, packed.packRoot, "index.html")), true);

  const shipped = await run("ship", "--id", quick.id, "--include-proof");
  assert.equal(shipped.status, "packed");
  assert.equal(await exists(path.join(workspace, shipped.packRoot)), true);
  assert.equal(await exists(path.join(workspace, shipped.zipPath)), true);
  assert.equal((await readJson(path.join(quickFolder, "metadata.json"))).status, "complete");
  console.log("prototype-lab daily workflow ok");
} finally {
  await fs.rm(workspace, { recursive: true, force: true });
}

async function run(...args) {
  const { stdout } = await execFileAsync(process.execPath, [manager, ...args, "--workspace", workspace], { cwd: workspace, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  return JSON.parse(stdout);
}

function artifactFolder(id) {
  return path.join(workspace, "prototypes", ...id.split("/"));
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, "utf8"));
}

async function exists(file) {
  return Boolean(await fs.stat(file).catch(() => null));
}
