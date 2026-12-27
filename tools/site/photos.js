// usage: node tools/site/photos.js   (or: npm run photos)
// Builds the website images in assets/photos from the real product photos and the field photos (field-*.webp):
//   card-*.webp    product cut-out in front of a blurred field photo (portrait)
//   detail-*.webp  close-up crops of the product photos
// Needs Chrome and puppeteer-core (cd tools/film && npm install). Photo sources: assets/photos/CREDITS.md
const fs = require("fs"), path = require("path");
const puppeteer = require(path.join(__dirname, "../film/node_modules/puppeteer-core"));
const ROOT = path.join(__dirname, "../.."), OUT = path.join(ROOT, "assets/photos");

// bg position: centre of the backdrop crop (0..1). w: product width as a share of the card. y: product centre.
const CARDS = {
  helmets:  { bg: "photos/field-dusk.webp",    bx: 0.72, by: 0.36, zoom: 1.35, p: "products/helmet-nvg.webp",          w: 0.86, y: 0.45 },
  armour:   { bg: "photos/field-patrol.webp",  bx: 0.45, by: 0.40, zoom: 1.1,  p: "products/plate-carrier-cutout.webp", w: 0.76, y: 0.44 },
  shields:  { bg: "photos/field-vehicle.webp", bx: 0.75, by: 0.45, zoom: 1.2,  p: "products/hero-smart-shield.webp",   w: 1.25, y: 0.44 },
  police:   { bg: "photos/field-vehicle.webp", bx: 0.30, by: 0.42, zoom: 1.5,  p: "products/shield-body.webp",         w: 0.62, y: 0.44 }
};
// crop: x, y, width, height as shares of the source photo
const DETAILS = {
  rail:    ["WhatsApp Image 2026-12-19 at 9.08.09 AM.jpeg", 0.20, 0.08, 0.50, 0.41],
  nvg:     ["WhatsApp Image 2026-12-19 at 9.08.10 AM.jpeg", 0.03, 0.42, 0.50, 0.375],
  buckle:  ["WhatsApp Image 2026-12-19 at 9.08.09 AM.jpeg", 0.44, 0.58, 0.46, 0.38],
  webbing: ["hhii.jpeg", 0.26, 0.32, 0.46, 0.26],
  pouch:   ["hhii.jpeg", 0.24, 0.52, 0.50, 0.28],
  screen:  ["hh.jpeg", 0.07, 0.03, 0.86, 0.43],
  jacket:  ["products/vest-concealable.jpg", 0.12, 0.50, 0.68, 0.33]
};
const uri = (f) => `data:image/${/webp$/.test(f) ? "webp" : "jpeg"};base64,` + fs.readFileSync(path.join(ROOT, "assets", f)).toString("base64");
const save = (name, url) => { const f = path.join(OUT, name + ".webp"); fs.writeFileSync(f, Buffer.from(url.split(",")[1], "base64")); console.log(name, Math.round(fs.statSync(f).size / 1024) + " KB"); };

(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: "new" });
  const page = await b.newPage();
  await page.evaluate(() => { window.load = async (u) => { const i = new Image(); i.src = u; await i.decode(); return i; }; });
  for (const [k, c] of Object.entries(CARDS)) {
    save("card-" + k, await page.evaluate(async (c, bgU, pU) => {
      const W = 900, H = 1200, cv = Object.assign(document.createElement("canvas"), { width: W, height: H }), g = cv.getContext("2d");
      const bg = await load(bgU), p = await load(pU);
      const s = Math.max(W / bg.width, H / bg.height) * c.zoom, bw = bg.width * s, bh = bg.height * s;
      const x = Math.min(0, Math.max(W - bw, W / 2 - bw * c.bx)), y = Math.min(0, Math.max(H - bh, H / 2 - bh * c.by));
      g.filter = "grayscale(1) blur(7px) brightness(1.08)"; g.drawImage(bg, x - 10, y - 10, bw + 20, bh + 20);
      g.filter = "none";
      // light behind the product so dark kit separates from a dark backdrop
      const gl = g.createRadialGradient(W / 2, H * c.y, 0, W / 2, H * c.y, W * 0.75);
      gl.addColorStop(0, "rgba(255,255,255,0.62)"); gl.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gl; g.fillRect(0, 0, W, H);
      const pw = W * c.w, ph = pw * p.height / p.width;
      g.filter = "drop-shadow(0 26px 26px rgba(0,0,0,0.55))"; g.drawImage(p, (W - pw) / 2, H * c.y - ph / 2, pw, ph);
      return cv.toDataURL("image/webp", 0.84);
    }, c, uri(c.bg), uri(c.p)));
  }
  for (const [k, [f, x, y, w, h]] of Object.entries(DETAILS)) {
    save("detail-" + k, await page.evaluate(async (u, x, y, w, h) => {
      const i = await load(u), sw = i.width * w, sh = i.height * h, W = 900, H = Math.round(W * sh / sw);
      const cv = Object.assign(document.createElement("canvas"), { width: W, height: H }), g = cv.getContext("2d");
      g.imageSmoothingQuality = "high"; g.drawImage(i, i.width * x, i.height * y, sw, sh, 0, 0, W, H);
      return cv.toDataURL("image/webp", 0.86);
    }, uri(f), x, y, w, h));
  }
  await b.close();
})();
