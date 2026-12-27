// usage: node tools/site/render-models.js
// For products WITHOUT a real photo (no `image:` in js/data.js), renders the product's own 3D model
// to assets/products/renders/<slug>.webp (transparent). The product page hero shows it, labelled
// "3D render", until a real photo or banner is added. Needs Chrome, ffmpeg and puppeteer-core
// (installed in tools/film: cd tools/film && npm install).
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");
const puppeteer = require(path.join(__dirname, "../film/node_modules/puppeteer-core"));
const { loadData } = require("./data");

const ROOT = path.join(__dirname, "../..");
const OUT = path.join(ROOT, "assets/products/renders");
const W = 1200, H = 1000;

(async () => {
  const { PX_PRODUCTS } = loadData();
  const todo = PX_PRODUCTS.filter((p) => p.model && !(p.gallery || []).some((g) => g.fit === "cutout") && p.id !== "px-s400");
  fs.mkdirSync(OUT, { recursive: true });
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: "new",
    args: ["--allow-file-access-from-files", "--use-angle=d3d11", "--ignore-gpu-blocklist"] });
  const page = await b.newPage();
  page.on("pageerror", (e) => console.log("PAGEERR:", e.message));
  await page.goto("file:///" + path.resolve(__dirname, "render-models.html").replace(/\\/g, "/"));
  await page.waitForFunction("window.ready === true");
  for (const p of todo) {
    const url = await page.evaluate((id, w, h) => window.renderProduct(id, w, h), p.id, W, H);
    const png = path.join(OUT, p.slug + ".png"), out = path.join(OUT, p.slug + ".webp");
    fs.writeFileSync(png, Buffer.from(url.split(",")[1], "base64"));
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", png, "-c:v", "libwebp", "-quality", "82", "-compression_level", "6", "-pix_fmt", "yuva420p", out]);
    fs.unlinkSync(png);
    console.log(path.relative(ROOT, out), Math.round(fs.statSync(out).size / 1024) + " KB");
  }
  await b.close();
})();
