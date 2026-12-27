// usage: node tools/site/check.js   (or: npm run lint)
// Dependency-free checks for this static site:
//  - JavaScript syntax of js/*.js and tools/site/*.js
//  - every local href/src in every page points to a file that exists
//  - every product has a generated page, exactly one <h1>, and a unique <title> and meta description
//  - every media file named in js/data.js exists
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { ROOT, loadData } = require("./data");

const errors = [];
const rel = (f) => path.relative(ROOT, f).replace(/\\/g, "/");

// 1. JS syntax
for (const dir of ["js", "tools/site"]) {
  for (const f of fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith(".js"))) {
    try { execFileSync(process.execPath, ["--check", path.join(ROOT, dir, f)], { stdio: "pipe" }); }
    catch (e) { errors.push(`${dir}/${f}: syntax error\n${e.stderr}`); }
  }
}

// 2. pages and links
const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html")).map((f) => path.join(ROOT, f));
const prodDir = path.join(ROOT, "products");
if (fs.existsSync(prodDir)) for (const d of fs.readdirSync(prodDir)) {
  const f = path.join(prodDir, d, "index.html");
  if (fs.existsSync(f)) pages.push(f);
}
function target(fromDir, url) {
  const clean = url.split("#")[0].split("?")[0];
  if (!clean) return null;
  let t = path.resolve(fromDir, decodeURI(clean));
  if (clean.endsWith("/") || (fs.existsSync(t) && fs.statSync(t).isDirectory())) t = path.join(t, "index.html");
  return t;
}
const titles = new Map(), descs = new Map();
for (const page of pages) {
  const html = fs.readFileSync(page, "utf8");
  const base = (html.match(/<base href="([^"]+)"/) || [])[1];
  const dir = base ? path.resolve(path.dirname(page), base) : path.dirname(page);
  const noScripts = html.replace(/<script>[\s\S]*?<\/script>/g, "").replace(/<base [^>]*>/, "");
  // srcset holds several files ("a.webp 960w, b.webp 1672w"): check each one
  const refs = noScripts.replace(/\ssrcset="([^"]+)"/g, (_, v) => v.split(",").map((u) => ` src="${u.trim().split(/\s+/)[0]}"`).join(""));
  for (const m of refs.matchAll(/\s(?:href|src|poster)="([^"]+)"/g)) {
    const url = m[1];
    if (/^(https?:|mailto:|tel:|data:|#|javascript:)/.test(url) || url.includes("${")) continue;
    const t = target(dir, url);
    if (t && !fs.existsSync(t)) errors.push(`${rel(page)}: broken link ${url}`);
  }
  if (page.startsWith(prodDir + path.sep)) {
    const h1 = (html.match(/<h1[\s>]/g) || []).length;
    if (h1 !== 1) errors.push(`${rel(page)}: ${h1} <h1> elements (expected 1)`);
    const t = (html.match(/<title>([^<]*)<\/title>/) || [])[1], d = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1];
    if (!t || !d) errors.push(`${rel(page)}: missing title or meta description`);
    if (titles.has(t)) errors.push(`${rel(page)}: same <title> as ${titles.get(t)}`);
    if (descs.has(d)) errors.push(`${rel(page)}: same meta description as ${descs.get(d)}`);
    titles.set(t, rel(page)); descs.set(d, rel(page));
    if (!/<img[^>]+fetchpriority="high"/.test(html)) errors.push(`${rel(page)}: hero image not loaded with priority`);
  }
}

// 3. data: pages + media
const { PX_PRODUCTS, PX_CATEGORIES } = loadData();
for (const c of PX_CATEGORIES) if (!fs.existsSync(path.join(prodDir, c.id, "index.html"))) errors.push(`${c.id}: no page products/${c.id}/ (run npm run build)`);
for (const p of PX_PRODUCTS) {
  if (!fs.existsSync(path.join(prodDir, p.slug || "-", "index.html"))) errors.push(`${p.id}: no page products/${p.slug}/ (run npm run build)`);
  const files = [p.image].concat((p.gallery || []).flatMap((g) => [g.src, g.poster])).filter(Boolean);
  for (const f of files) if (!fs.existsSync(path.join(ROOT, f))) errors.push(`${p.id}: missing file ${f}`);
}

if (errors.length) { console.error(errors.join("\n") + `\n\n${errors.length} problem(s).`); process.exit(1); }
console.log(`OK: ${pages.length} pages, ${PX_PRODUCTS.length} products, no broken links.`);
