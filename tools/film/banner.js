// usage: node banner.js [shot ...]
// Renders hero banners (no text) for product pages from the REAL product cut-outs in shots.json:
// the same light studio as the films, framed with the product on the right (desktop)
// or in the lower part of the frame (mobile). Output: assets/banners/<slug>-desktop.webp / -mobile.webp
const puppeteer = require("puppeteer-core");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

// shot → page slug, plus framing per format. k = moment of the camera move (0..1).
const BANNERS = {
  helmet:  { slug: "high-cut-tactical-helmet",            k: 0.7, desktop: { ox: 0.32, oy: 0.0,  zoom: 1.8 },  mobile: { ox: 0, oy: 0.1,  zoom: 1.9 } },
  jacket:  { slug: "concealable-bullet-resistant-jacket", k: 0.7, desktop: { ox: 0.32, oy: 0.0,  zoom: 1.9 },  mobile: { ox: 0, oy: 0.1,  zoom: 1.8 } },
  carrier: { slug: "tactical-plate-carrier",              k: 0.7, desktop: { ox: 0.32, oy: 0.0,  zoom: 1.7 },  mobile: { ox: 0, oy: 0.1,  zoom: 1.75 } },
  smart:   { slug: "smart-ballistic-shield",              k: 0.7, desktop: { ox: 0.32, oy: 0.0,  zoom: 1.25 }, mobile: { ox: 0, oy: 0.1,  zoom: 1.35 } }
};
const SIZES = { desktop: [2000, 940], mobile: [900, 1100] };
const GRADE = "eq=contrast=1.03";
const OUT = path.join(__dirname, "../../assets/banners");
const TMP = path.join(__dirname, "frames/banners");

(async () => {
  const shots = JSON.parse(fs.readFileSync(path.join(__dirname, "shots.json"), "utf8"));
  const pick = process.argv.slice(2);
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(TMP, { recursive: true });
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: "new",
    args: ["--allow-file-access-from-files", "--use-angle=d3d11", "--ignore-gpu-blocklist"] });
  for (const [name, cfg] of Object.entries(BANNERS)) {
    if (pick.length && !pick.includes(name)) continue;
    const shot = shots[name], file = path.join(__dirname, "../..", shot.src);
    const mime = file.endsWith(".png") ? "image/png" : "image/webp";
    for (const [fmt, [W, H]] of Object.entries(SIZES)) {
      const f = cfg[fmt], p = await b.newPage();
      p.on("pageerror", (e) => console.log("PAGEERR:", e.message));
      await p.setViewport({ width: W, height: H });
      await p.goto("file:///" + path.resolve(__dirname, "photo-film.html").replace(/\\/g, "/") + `?w=${W}&h=${H}&ox=${f.ox}&oy=${f.oy}&zoom=${f.zoom}`);
      await p.waitForFunction("window.ready === true");
      await p.evaluate((s, d) => window.setup(s, d), shot, `data:${mime};base64,` + fs.readFileSync(file).toString("base64"));
      const n = 211, i = Math.round(cfg.k * (n - 1));
      const url = await p.evaluate((i, n) => window.frame(i, n, 30), i, n);
      const jpg = path.join(TMP, `${cfg.slug}-${fmt}.jpg`);
      fs.writeFileSync(jpg, Buffer.from(url.split(",")[1], "base64"));
      await p.close();
      const out = path.join(OUT, `${cfg.slug}-${fmt}.webp`);
      execFileSync("ffmpeg", ["-v", "error", "-y", "-i", jpg, "-vf", GRADE, "-c:v", "libwebp", "-quality", "86", "-compression_level", "6", out]);
      console.log(path.relative(process.cwd(), out), Math.round(fs.statSync(out).size / 1024) + " KB");
    }
  }
  await b.close();
})();
