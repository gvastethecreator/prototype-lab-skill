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
const rendererFile = path.join(workspace, "prototypes", "index.html");
const inventoryFile = path.join(workspace, "prototypes", "index.json");
let preservedRenderer;

try {
  await run("init");
  const quick = await run("quick", "--title", "Daily board", "--question", "Can the operator recover?", "--profile", "tool");
  assert.equal(quick.profile, "tool");
  const generatedRenderer = await fs.readFile(rendererFile, "utf8");
  assert.match(generatedRenderer, /Daily board/);
  preservedRenderer = `${generatedRenderer}<!-- custom gallery edit -->\n`;
  await fs.writeFile(rendererFile, preservedRenderer, "utf8");
  const quickFolder = artifactFolder(quick.id);
  const metadata = await readJson(path.join(quickFolder, "metadata.json"));
  assert.equal(metadata.entrypoint, "index.html");
  assert.equal(metadata.question, "Can the operator recover?");
  assert.match(await fs.readFile(path.join(quickFolder, "artifact-data.js"), "utf8"), /Daily board/);
  await assert.rejects(run("quick", "--title", "Invalid date", "--question", "Date?", "--date", "../escape-10-01"), /YYYY-MM-DD/);
  assert.equal(await exists(path.join(workspace, "escape")), false);

  const verified = await run("verify", "--id", quick.id);
  assert.equal(verified.status, "passed", JSON.stringify(verified.errors || [], null, 2));

  const forked = await run("fork", "--from", quick.id, "--title", "Daily board compact");
  const forkMetadata = await readJson(path.join(artifactFolder(forked.id), "metadata.json"));
  assert.equal(forkMetadata.parentId, quick.id);
  assert.match(await fs.readFile(path.join(artifactFolder(forked.id), "artifact-data.js"), "utf8"), /Daily board compact/);

  const proofSource = path.join(workspace, "fork-note.txt");
  await fs.writeFile(proofSource, "manual evidence\n", "utf8");
  const attached = await run("attach-proof", "--id", forked.id, "--file", proofSource);
  assert.equal(attached.files.length, 1);
  await fs.writeFile(proofSource, "changed source\n");
  await assert.rejects(run("attach-proof", "--id", forked.id, "--file", proofSource), /already exists/);
  assert.equal(await fs.readFile(path.join(artifactFolder(forked.id), "proof", "fork-note.txt"), "utf8"), "manual evidence\n");

  const importedSource = path.join(workspace, "existing-static");
  await fs.mkdir(importedSource, { recursive: true });
  await fs.writeFile(path.join(importedSource, "index.html"), '<!doctype html><html><head><link rel="stylesheet" href="./style.css"></head><body><main>Imported</main></body></html>\n', "utf8");
  await fs.writeFile(path.join(importedSource, "style.css"), "body{margin:0}\n", "utf8");
  const importedData = 'window.PROTOTYPE_ARTIFACT_DATA = {items: ["preserve me"]};\n';
  await fs.writeFile(path.join(importedSource, "artifact-data.js"), importedData);
  const adopted = await run("adopt", "--path", importedSource, "--title", "Imported static", "--question", "Is the imported build portable?");
  assert.equal(adopted.profile, "imported");
  assert.equal(await fs.readFile(path.join(artifactFolder(adopted.id), "artifact-data.js"), "utf8"), importedData);
  const importedFork = await run("fork", "--from", adopted.id, "--title", "Imported copy");
  assert.equal(await fs.readFile(path.join(artifactFolder(importedFork.id), "artifact-data.js"), "utf8"), importedData);
  assert.equal((await run("verify", "--id", adopted.id)).status, "passed");
  const beforeInvalidImport = await fs.readFile(inventoryFile, "utf8");
  await assert.rejects(run("adopt", "--path", workspace, "--question", "Invalid?"), /index.html|contain/);
  assert.equal(await fs.readFile(inventoryFile, "utf8"), beforeInvalidImport);
  await fs.writeFile(path.join(artifactFolder(adopted.id), "style.css"), 'body{background:url("missing.png")}');
  await assert.rejects(run("verify", "--id", adopted.id, "--write"), (error) => error.code === 1 && JSON.parse(error.stdout).errors.some((issue) => issue.code === "missing-reference"));
  await fs.writeFile(path.join(artifactFolder(adopted.id), "style.css"), "body{margin:0}\n");
  const afterReport = await run("verify", "--id", adopted.id);
  assert.equal(afterReport.proofCount, 0);
  assert.equal(afterReport.warnings.some((issue) => issue.code === "missing-proof"), true);

  const canvas = await run("create", "--title", "Canvas recipe", "--question", "Does the stage resize correctly?", "--profile", "canvas");
  assert.match(await fs.readFile(path.join(artifactFolder(canvas.id), "index.html"), "utf8"), /prototype-canvas/);
  assert.equal((await run("verify", "--id", canvas.id)).status, "passed");
  const canvasMetaPath = path.join(artifactFolder(canvas.id), "metadata.json");
  const canvasMetadata = await fs.readFile(canvasMetaPath, "utf8");
  await fs.writeFile(canvasMetaPath, JSON.stringify({ ...JSON.parse(canvasMetadata), id: "../outside" }));
  await assert.rejects(run("status"), /does not match/);
  await fs.writeFile(canvasMetaPath, canvasMetadata);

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
  const inventory = await readJson(inventoryFile);
  assert.equal(inventory.prototypes.find((entry) => entry.id === quick.id).status, "complete");
  assert.equal(inventory.prototypes.some((entry) => "folder" in entry), false);
  const replaced = await run("sync", "--renderer", "replace");
  assert.equal(replaced.rendererWritten, true);
  preservedRenderer = undefined;
  const renamedMetadata = await readJson(path.join(quickFolder, "metadata.json"));
  renamedMetadata.title = "Updated gallery title";
  await fs.writeFile(path.join(quickFolder, "metadata.json"), JSON.stringify(renamedMetadata));
  assert.equal((await run("sync")).rendererWritten, true);
  assert.match(await fs.readFile(rendererFile, "utf8"), /Updated gallery title/);

  preservedRenderer = "<!doctype html><html><body>Existing custom gallery</body></html>\n";
  await fs.writeFile(rendererFile, preservedRenderer, "utf8");
  await run("init");
  assert.equal((await run("sync")).rendererWritten, false);
  assert.equal((await readJson(inventoryFile)).summary.artifacts, inventory.summary.artifacts);
  console.log("prototype-lab daily workflow ok");
} finally {
  await fs.rm(workspace, { recursive: true, force: true });
}

async function run(...args) {
  const { stdout } = await execFileAsync(process.execPath, [manager, ...args, "--workspace", workspace], { cwd: workspace, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  const result = JSON.parse(stdout);
  if (preservedRenderer !== undefined && !(args[0] === "sync" && args.includes("replace"))) {
    assert.equal(await fs.readFile(rendererFile, "utf8"), preservedRenderer, `${args[0]} overwrote the custom gallery`);
  }
  if (["quick", "create", "adopt", "fork", "compare"].includes(args[0])) {
    assert.equal((await readJson(inventoryFile)).prototypes.some((entry) => entry.id === result.id), true);
  }
  return result;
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
