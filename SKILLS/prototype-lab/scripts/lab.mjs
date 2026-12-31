#!/usr/bin/env node
// node lab.mjs new <folder> --title "…" [--task "…"] [--kind screen|play|data] [--versions 3] [--lang en|es]
// node lab.mjs open <folder>    serve it, wait for the choice, print it, write choice.md, end
// node lab.mjs file <folder> [out.html]    one file with everything inside, to share
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [, , command, folderArg, ...rest] = process.argv;
const die = (text) => { console.error(text); process.exit(1); };
if (!["new", "open", "file"].includes(command) || !folderArg) die(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 4).map((l) => l.slice(3)).join("\n"));
const folder = path.resolve(folderArg);
const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), "../assets");
const option = (name, fallback) => { const i = rest.indexOf("--" + name); return i < 0 ? fallback : rest[i + 1]; };
const TYPES = { html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif", ico: "image/x-icon", woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", wav: "audio/wav", glb: "model/gltf-binary" };
const typeOf = (file) => TYPES[path.extname(file).slice(1).toLowerCase()] || "application/octet-stream";

if (command === "new") {
  const title = option("title"), kind = option("kind", "screen"), count = Number(option("versions", 3)), lang = option("lang", "en");
  if (!title) die('Give it a title: --title "Change a folder icon"');
  if (!["screen", "play", "data"].includes(kind)) die("--kind is screen, play or data");
  if (!(count >= 1 && count <= 6)) die("--versions is 1 to 6");
  if (fs.existsSync(path.join(folder, "brief.js"))) die(`${folder} already holds a lab. Add a version by copying one of its folders and listing it in brief.js.`);
  const ids = [..."abcdef"].slice(0, count);
  fs.mkdirSync(path.join(folder, "shared"), { recursive: true });
  fs.cpSync(path.join(assets, "_lab"), path.join(folder, "_lab"), { recursive: true });
  fs.copyFileSync(path.join(assets, "index.html"), path.join(folder, "index.html"));
  const starter = fs.readFileSync(path.join(assets, "starters", kind + ".html"), "utf8").replace('lang="en"', `lang="${lang}"`);
  for (const id of ids) { fs.mkdirSync(path.join(folder, id), { recursive: true }); fs.writeFileSync(path.join(folder, id, "index.html"), starter.replaceAll("NAME", `Version ${id.toUpperCase()}`)); }
  const content = { screen: "{}", play: "{ view: { w: 960, h: 540 } }", data: '{ sets: { Usual: [], Empty: [], "One huge value": [], "Too many": [] } }' }[kind];
  fs.writeFileSync(path.join(folder, "shared/content.js"), `// Real names, numbers and pictures. Every version reads this, so only the idea changes.\nconst CONTENT = ${content};\n`);
  fs.writeFileSync(path.join(folder, "brief.js"), `LAB({\n  title: ${JSON.stringify(title)},\n  task: ${JSON.stringify(option("task", ""))},\n  lang: ${JSON.stringify(lang)},\n  sizes: { ${kind === "play" ? '"16:9": [960, 540]' : "Desktop: [1280, 800]"} },\n  versions: [\n${ids.map((id) => `    { id: "${id}", name: "", bet: "" },`).join("\n")}\n  ],\n});\n`);
  console.log(`${folder}\nEdit brief.js, shared/content.js and ${ids.map((id) => id + "/index.html").join(", ")}.`);
}

if (command === "open") {
  if (!fs.existsSync(path.join(folder, "brief.js"))) die(`No brief.js in ${folder}`);
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "POST" && url.pathname === "/choice" && req.headers["sec-fetch-site"] !== "cross-site") {
      let text = ""; req.on("data", (d) => { text += d; if (text.length > 2e5) req.destroy(); });
      req.on("end", () => { fs.writeFileSync(path.join(folder, "choice.md"), text + "\n"); res.end("ok"); console.log("\n" + text); setTimeout(() => process.exit(0), 200); });
      return;
    }
    const file = path.join(folder, decodeURIComponent(url.pathname.endsWith("/") ? url.pathname + "index.html" : url.pathname));
    if (!file.startsWith(folder + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.statusCode = 404; return res.end("not found"); }
    res.setHeader("content-type", typeOf(file) + (/text|javascript|json/.test(typeOf(file)) ? "; charset=utf-8" : "")); res.setHeader("cache-control", "no-store");
    if (file === path.join(folder, "index.html")) return res.end(fs.readFileSync(file, "utf8").replace("<body>", "<body><script>window.LAB_SEND = true</script>"));
    fs.createReadStream(file).pipe(res);
  });
  server.listen(Number(option("port", 0)), "127.0.0.1", () => console.log(`http://127.0.0.1:${server.address().port}/\nWaiting for the choice.`));
}

if (command === "file") {
  const missing = new Set();
  const data = (from, ref) => { const file = path.resolve(path.dirname(from), decodeURIComponent(ref.split(/[?#]/)[0])); if (!fs.existsSync(file)) { missing.add(ref); return ref; } return `data:${typeOf(file)};base64,${fs.readFileSync(file).toString("base64")}`; };
  const local = (ref) => !/^(data:|https?:|\/\/|#|blob:)/.test(ref);
  const css = (text, from) => text.replace(/url\((['"]?)([^'")]+)\1\)/g, (all, q, ref) => (local(ref) ? `url("${data(from, ref)}")` : all));
  const read = (from, ref) => { const file = path.resolve(path.dirname(from), ref); if (!fs.existsSync(file)) { missing.add(ref); return ["", file]; } return [fs.readFileSync(file, "utf8"), file]; };
  const safe = (js) => js.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
  const inline = (file) => {
    const keep = [], hold = (text) => `\u0000${keep.push(text) - 1}\u0000`;
    let html = fs.readFileSync(file, "utf8");
    html = html.replace(/<script\b([^>]*?)\ssrc=(["'])([^"']+)\2([^>]*)><\/script>/g, (all, a, q, ref, b) => (local(ref) ? hold(`<script${a}${b}>${safe(read(file, ref)[0])}</script>`) : all));
    html = html.replace(/<link\b[^>]*rel=(["']?)stylesheet\1[^>]*>/g, (all) => { const ref = all.match(/href=(["'])([^"']+)\1/)?.[2]; if (!ref || !local(ref)) return all; const [text, from] = read(file, ref); return hold(`<style>${css(text, from)}</style>`); });
    html = css(html, file).replace(/(<(?:img|source|video|audio)\b[^>]*?\s(?:src|poster)=)(["'])([^"']+)\2/g, (all, a, q, ref) => (local(ref) && !ref.includes("${") ? `${a}"${data(file, ref)}"` : all));
    return html.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i]);
  };
  const files = {};
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) { const page = path.join(folder, entry.name, "index.html"); if (entry.isDirectory() && entry.name !== "_lab" && fs.existsSync(page)) files[entry.name] = inline(page); }
  const out = path.resolve(rest.find((x) => x.endsWith(".html")) || path.join(folder, path.basename(folder) + ".html"));
  const html = inline(path.join(folder, "index.html")).replace("<body>", () => `<body>\n<script>window.LAB_FILES = ${JSON.stringify(files).replace(/</g, "\\u003c")}</script>`);
  fs.writeFileSync(out, html);
  console.log(`${out} (${Math.round(html.length / 1024)} KB)`);
  if (missing.size) die(`Not found: ${[...missing].join(", ")}`);
  if (Object.values(files).some((h) => /type=["']module["']|\bfetch\(/.test(h))) console.error("A version uses modules or fetch(). Open the file and check that it still works.");
}
