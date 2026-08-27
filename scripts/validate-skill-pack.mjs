import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const requiredFiles = [
  "README.md",
  "DESIGN.md",
  "LICENSE",
  "SECURITY.md",
  "SKILLS/README.md",
  "SKILLS/prototype-lab/SKILL.md",
  "SKILLS/prototype-lab/package-manifest.json",
  "SKILLS/prototype-lab/agents/openai.yaml",
  "SKILLS/prototype-lab/assets/prototype-shell/README.md",
  "SKILLS/prototype-lab/assets/prototype-shell/metadata.json",
  "SKILLS/prototype-lab/assets/prototype-shell/index.html",
  "SKILLS/prototype-lab/assets/prototype-shell/styles.css",
  "SKILLS/prototype-lab/assets/prototype-shell/app.js",
  "SKILLS/prototype-lab/assets/prototype-shell/artifact-data.js",
  "SKILLS/prototype-lab/assets/prototype-shell/icons/manifest.json",
  "SKILLS/prototype-lab/assets/prototype-shell/icons/tabler-icons.js",
  "SKILLS/prototype-lab/assets/prototype-blank/index.html",
  "SKILLS/prototype-lab/assets/prototype-blank/styles.css",
  "SKILLS/prototype-lab/assets/prototype-blank/app.js",
  "SKILLS/prototype-lab/assets/prototype-blank/artifact-data.js",
  "SKILLS/prototype-lab/assets/prototype-mobile/index.html",
  "SKILLS/prototype-lab/assets/prototype-mobile/styles.css",
  "SKILLS/prototype-lab/assets/prototype-mobile/app.js",
  "SKILLS/prototype-lab/assets/prototype-mobile/artifact-data.js",
  "SKILLS/prototype-lab/assets/prototype-canvas/index.html",
  "SKILLS/prototype-lab/assets/prototype-canvas/styles.css",
  "SKILLS/prototype-lab/assets/prototype-canvas/app.js",
  "SKILLS/prototype-lab/assets/prototype-canvas/artifact-data.js",
  "SKILLS/prototype-lab/references/picker.md",
  "SKILLS/prototype-lab/references/quality-bar.md",
  "SKILLS/prototype-lab/references/portable-run-pack.md",
  "SKILLS/prototype-lab/scripts/package-prototype-lab.mjs",
  "SKILLS/prototype-lab/scripts/manage-prototype-lab.mjs",
  "SKILLS/prototype-lab/scripts/verify-prototype-lab.mjs",
  "SKILLS/prototype-lab/scripts/build-prototype-index.mjs",
  "scripts/manage-prototype-lab.mjs",
  "scripts/verify-prototype-lab.mjs",
  "scripts/test-portable-tools.mjs",
  "scripts/test-lab-daily-workflow.mjs",
  "scripts/test-scaffold-ui.mjs",
  "scripts/vendor-tabler-icons.mjs",
  "scripts/verify-published-package.mjs",
  "assets/readme-banner.png"
];

const publicDocs = [
  "README.md",
  "SKILLS/README.md",
  "SECURITY.md"
];

const errors = [];

async function main() {
  await checkRequiredFiles();
  await checkNoLinkedSkillFolders();
  await checkSkillFrontmatter();
  await checkMetadataJson();
  await checkTablerIconAssets();
  await checkPublicDocs();
  await checkLocalPathLeaks();

  if (errors.length) {
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log("prototype-lab-skill validation ok");
}

async function checkRequiredFiles() {
  for (const file of requiredFiles) {
    const absolute = path.join(root, file);
    const stat = await fs.stat(absolute).catch(() => null);
    if (!stat?.isFile()) errors.push(`missing required file: ${file}`);
  }
}

async function checkNoLinkedSkillFolders() {
  const skillRoot = path.join(root, "SKILLS", "prototype-lab");
  const entries = [skillRoot, ...(await walk(skillRoot))];
  for (const file of entries) {
    const stat = await fs.lstat(file).catch(() => null);
    if (stat?.isSymbolicLink()) errors.push(`linked path is not public-repo safe: ${relative(file)}`);
  }
}

async function checkSkillFrontmatter() {
  const file = path.join(root, "SKILLS", "prototype-lab", "SKILL.md");
  const content = await readText(file);
  const match = content.match(/^---\n([\s\S]*?)\n---/);
  if (!match) {
    errors.push("SKILL.md missing YAML frontmatter");
    return;
  }
  const frontmatter = match[1];
  if (!/^name:\s*prototype-lab\s*$/m.test(frontmatter)) errors.push("SKILL.md frontmatter missing name: prototype-lab");
  if (!/^description:\s*".+"/m.test(frontmatter)) errors.push("SKILL.md frontmatter needs a quoted description");
  if (!/prototypes\/<YYYY>\/<MM>\/<NNN>-<(?:prototype-)?slug>\//.test(content)) {
    errors.push("SKILL.md missing canonical chronological layout contract");
  }
  if (!content.includes("metadata.json")) errors.push("SKILL.md missing metadata contract");
  if (!content.includes("references/picker.md")) errors.push("SKILL.md missing picker reference");
  if (!content.includes("references/portable-run-pack.md")) errors.push("SKILL.md missing portable run pack reference");
  if (!content.includes("scripts/package-prototype-lab.mjs")) errors.push("SKILL.md missing portable package command");
  if (!content.includes("scripts/manage-prototype-lab.mjs")) errors.push("SKILL.md missing workspace manager");
  if (!/default\s+`?blank`?\s+scaffold/i.test(content) || !content.includes("assets/prototype-blank/")) {
    errors.push("SKILL.md missing neutral blank scaffold default");
  }
  for (const command of ["quick", "compare", "verify", "ship"]) {
    if (!new RegExp(`\\b${command}\\b`).test(content)) errors.push(`SKILL.md missing ${command} route`);
  }
  if (!content.includes("scripts/verify-prototype-lab.mjs") && !content.includes("verify --id")) {
    errors.push("SKILL.md missing reusable verification contract");
  }
  if (!/ChatGPT Sites/i.test(content)) errors.push("SKILL.md missing ChatGPT Sites publication handoff");
}

async function checkTablerIconAssets() {
  const iconRoot = path.join(root, "SKILLS", "prototype-lab", "assets", "prototype-shell", "icons");
  const manifest = JSON.parse(await readText(path.join(iconRoot, "manifest.json")));
  if (manifest.package !== "@tabler/icons" || manifest.style !== "outline" || !/^\d+\.\d+\.\d+$/.test(manifest.version || "")) {
    errors.push("Tabler icon manifest must pin an outline package version");
    return;
  }
  if (!Array.isArray(manifest.icons) || manifest.icons.length < 10) errors.push("Tabler icon manifest must list the shell icon set");
  const registry = await readText(path.join(iconRoot, "tabler-icons.js"));
  for (const name of manifest.icons || []) {
    const svg = await readText(path.join(iconRoot, `${name}.svg`));
    if (!svg.includes('viewBox="0 0 24 24"') || !svg.includes('stroke="currentColor"') || !svg.includes('stroke-width="2"')) {
      errors.push(`invalid Tabler outline SVG: ${name}`);
    }
    if (!registry.includes(`"${name}"`)) errors.push(`Tabler registry missing icon: ${name}`);
  }
}

async function checkMetadataJson() {
  const file = path.join(root, "SKILLS", "prototype-lab", "assets", "prototype-shell", "metadata.json");
  const raw = await readText(file);
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    errors.push(`metadata.json invalid JSON: ${error.message}`);
    return;
  }
  for (const key of ["schemaVersion", "artifactKind", "entrypoint", "id", "title", "status", "date", "question"]) {
    if (!(key in parsed)) errors.push(`metadata.json missing key: ${key}`);
  }
  if (parsed.entrypoint !== "index.html") errors.push("metadata.json entrypoint must be index.html");
  if (parsed.artifactKind !== "prototype") errors.push("prototype shell metadata must describe one standalone artifact");
}

async function checkPublicDocs() {
  for (const file of publicDocs) {
    const content = await readText(path.join(root, file));
    if (/shared shell/i.test(content)) errors.push(`${file} still says shared shell`);
    if (/prototypes\/categories\/<domain>\/<slug>/i.test(content)) errors.push(`${file} still advertises legacy category layout`);
  }
}

async function checkLocalPathLeaks() {
  const textFiles = (await walk(root)).filter((file) => /\.(md|json|ya?ml|mjs|js|css|html|txt|gitignore|gitattributes)$/i.test(file));
  const localPathPattern = new RegExp(`\\b(?:[A-Z]:\\\\|/${"Users"}/|/${"home"}/|agents-${"matrix"}\\b)`, "i");
  for (const file of textFiles) {
    if (file.includes(`${path.sep}.git${path.sep}`)) continue;
    const content = await readText(file);
    if (localPathPattern.test(content)) errors.push(`possible local path leak: ${relative(file)}`);
  }
}

async function walk(dir, output = []) {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if ([".git", ".local", ".scratch", ".vscode", "node_modules", "dist", "coverage", "prototypes"].includes(entry.name)) continue;
    const absolute = path.join(dir, entry.name);
    output.push(absolute);
    if (entry.isDirectory()) await walk(absolute, output);
  }
  return output;
}

async function readText(file) {
  return fs.readFile(file, "utf8").catch(() => "");
}

function relative(file) {
  return path.relative(root, file).replace(/\\/g, "/");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
