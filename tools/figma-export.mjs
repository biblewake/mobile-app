#!/usr/bin/env node
// Exports every top-level frame on every page of a Figma file as PNG (2x), using the Figma REST API.
//
// Usage (PowerShell, from the repo root):
//   $env:FIGMA_TOKEN = "<your personal access token>"
//   node tools/figma-export.mjs XWm4FNdJxwVt4VG5vo8oeV
//
// Output: docs/private/figma-export/<NN page name>/<frame name>.png, plus index.json
// (docs/private is never committed). The token is read from the environment only and
// is never written anywhere. Re-running skips files that already exist.

import fs from "node:fs";
import path from "node:path";

const fileKey = process.argv[2];
const token = process.env.FIGMA_TOKEN;
const scale = Number(process.env.FIGMA_SCALE ?? 2);
if (!fileKey || !token) {
  console.error("Usage: set FIGMA_TOKEN, then: node tools/figma-export.mjs <fileKey>");
  process.exit(1);
}

const outRoot = path.resolve("docs/private/figma-export");
const api = "https://api.figma.com/v1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, attempt = 1) {
  const res = await fetch(url, { headers: { "X-Figma-Token": token } });
  if (res.status === 429 && attempt <= 6) {
    const wait = Number(res.headers.get("retry-after") ?? 30) * 1000;
    console.log(`  rate limited; waiting ${Math.round(wait / 1000)} s`);
    await sleep(wait);
    return get(url, attempt + 1);
  }
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url.replace(token, "***")}`);
  return res.json();
}

const safe = (s) => s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").replace(/\s+/g, " ").trim().slice(0, 90);

console.log("Reading file structure...");
const file = await get(`${api}/files/${fileKey}?depth=2`);
const frames = [];
file.document.children.forEach((page, i) => {
  const dir = `${String(i).padStart(3, "0")} ${safe(page.name)}`;
  for (const node of page.children ?? []) {
    if (["FRAME", "COMPONENT", "COMPONENT_SET", "SECTION"].includes(node.type)) {
      frames.push({ id: node.id, name: node.name, page: page.name, dir });
    }
  }
});
console.log(`${file.document.children.length} pages, ${frames.length} frames.`);

fs.mkdirSync(outRoot, { recursive: true });
const index = [];
const used = new Set();
for (const f of frames) {
  let base = safe(f.name) || f.id.replace(":", "-");
  let file = path.join(outRoot, f.dir, `${base}.png`);
  if (used.has(file)) file = path.join(outRoot, f.dir, `${base} (${f.id.replace(":", "-")}).png`);
  used.add(file);
  f.file = file;
  index.push({ id: f.id, page: f.page, name: f.name, file: path.relative(outRoot, file) });
}

const todo = frames.filter((f) => !fs.existsSync(f.file));
console.log(`${todo.length} to export (${frames.length - todo.length} already done).`);

for (let i = 0; i < todo.length; i += 40) {
  const batch = todo.slice(i, i + 40);
  const ids = batch.map((f) => f.id).join(",");
  const { images } = await get(`${api}/images/${fileKey}?ids=${encodeURIComponent(ids)}&format=png&scale=${scale}`);
  for (const f of batch) {
    const url = images?.[f.id];
    if (!url) { console.log(`  no image for ${f.page} / ${f.name}`); continue; }
    const png = Buffer.from(await (await fetch(url)).arrayBuffer());
    fs.mkdirSync(path.dirname(f.file), { recursive: true });
    fs.writeFileSync(f.file, png);
  }
  console.log(`  ${Math.min(i + 40, todo.length)} / ${todo.length}`);
}

fs.writeFileSync(path.join(outRoot, "index.json"), JSON.stringify(index, null, 2));
console.log(`Done: ${outRoot}`);
