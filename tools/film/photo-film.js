// usage: node photo-film.js <shot> <seconds> <outDir> [fps] [w] [h] [stillsOnly 0|1] [ox]
// Renders one shot from shots.json (a real product cut-out) frame by frame to JPEGs.
const puppeteer = require("puppeteer-core");
const fs = require("fs");
const path = require("path");
const [name, secs, out, fpsA, wA, hA, stillsA, ox] = process.argv.slice(2);
const stills = stillsA === "1";
const fps = +(fpsA || 30), W = +(wA || 1920), H = +(hA || 1080), n = Math.round(+secs * fps);
const shot = JSON.parse(fs.readFileSync(path.join(__dirname, "shots.json"), "utf8"))[name];
if (!shot) throw new Error("unknown shot " + name);
const file = path.join(__dirname, "../..", shot.src);
const mime = file.endsWith(".png") ? "image/png" : "image/webp";
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: "new",
    args: ["--allow-file-access-from-files", "--use-angle=d3d11", "--ignore-gpu-blocklist"] });
  const p = await b.newPage();
  p.on("pageerror", (e) => console.log("PAGEERR:", e.message));
  await p.setViewport({ width: W, height: H });
  await p.goto("file:///" + path.resolve(__dirname, "photo-film.html").replace(/\\/g, "/") + `?w=${W}&h=${H}&ox=${ox || 0}&zoom=${shot.zoom || 1}`);
  await p.waitForFunction("window.ready === true");
  await p.evaluate((s, d) => window.setup(s, d), shot, `data:${mime};base64,` + fs.readFileSync(file).toString("base64"));
  const idx = stills ? [0, Math.floor(n / 2), n - 1] : [...Array(n).keys()];
  for (const i of idx) {
    const url = await p.evaluate((i, n, fps) => window.frame(i, n, fps), i, n, fps);
    fs.writeFileSync(path.join(out, `f${String(i).padStart(4, "0")}.jpg`), Buffer.from(url.split(",")[1], "base64"));
  }
  console.log(name, idx.length, "frames");
  await b.close();
})();
