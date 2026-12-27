// usage: node tools/site/category-banners.js [name...]   (or: npm run category-banners)
// Builds the dark page banners and the pictures cut from the supplied artwork:
//   assets/banners/category-<id>-desktop.webp / -mobile.webp   category pages (1672 × 941 and 900 × 780)
//   assets/banners/scene-<slug>-desktop.webp / -mobile.webp    product pages
//   PICTURES below                                             cards and gallery pictures
// Artwork is in tools/site/banner-src. Titles, icons and captions drawn into it are covered (`hide`: rectangles that are
// filled in from the surrounding background), because the pages show them as real text from js/data.js.
// To use your own finished banner, save it under the output name and do not run this script for it.
// Needs Chrome and puppeteer-core (cd tools/film && npm install).
const fs = require("fs"), path = require("path");
const puppeteer = require(path.join(__dirname, "../film/node_modules/puppeteer-core"));
const ROOT = path.join(__dirname, "../.."), OUT = path.join(ROOT, "assets/banners");
const uri = (rel) => `data:image/${/webp$/.test(rel) ? "webp" : "jpeg"};base64,` + fs.readFileSync(path.join(ROOT, rel)).toString("base64");

const SRC = "tools/site/banner-src/", PH = "assets/photos/", PR = "assets/products/", RE = "assets/products/renders/";
const RENDERED = ["high-cut-tactical-helmet", "ballistic-helmet-with-visor", "concealable-bullet-resistant-jacket", "tactical-plate-carrier",
  "hand-held-ballistic-shield", "rifle-rated-ballistic-shield", "mobile-ballistic-shield",
  "hard-armour-plate-level-iii", "ceramic-armour-plate-level-iv", "soft-armour-panel-level-iiia", "vehicle-structure-armour-panel"];
// art: supplied picture; hide: [x, y, w, h] areas to fill in; bottom: [from, to] fades the lower part (small pictures) to black.
// bg: field photo with product pictures (items, back to front; cx/cy = centre, h = height as shares of the banner).
// shift: moves the picture right; from + strip: left of `from` the picture is replaced by its own edge ([x, w]), stretched and blurred, as room for text.
// place: [x, y, w, h] draws a small picture there, on its own stretched edge.
// mobile: crop of the desktop banner in px, so the product stays large on a phone
const BANNERS = {
  "category-helmets": { art: SRC + "helmets.webp", captionRow: true, mobile: [772, 0, 900, 780] },
  "category-body-armour": { art: SRC + "body-armour.webp", hide: [[1468, 262, 170, 545]], mobile: [690, 110, 900, 780] },
  "category-shields": { art: SRC + "smart-shield.webp", hide: [[1450, 84, 146, 575]], bottom: [630, 722], mobile: [780, 10, 800, 693] },
  "category-panels": { bg: PH + "field-vehicle.webp", flip: true, zoom: 1, x: 0.5, y: 0.5, mobile: [745, 80, 927, 803],
    items: [{ p: RE + "vehicle-structure-armour-panel.webp", cx: 0.62, cy: 0.5, h: 0.98 }, { p: RE + "ceramic-armour-plate-level-iv.webp", cx: 0.84, cy: 0.5, h: 0.95 }] },
  "category-logistics": { art: SRC + "mobile-lab-2.webp", hide: [[28, 40, 628, 204], [1504, 290, 168, 598]], mobile: [560, 92, 980, 849] },
  "category-oxygen": { art: SRC + "phods-2.webp", hide: [[1205, 166, 467, 736]], mobile: [330, 10, 800, 693] },
  "scene-ballistic-container": { art: SRC + "ballistic-container.webp", hide: [[1104, 28, 542, 178], [1486, 206, 140, 490]], bottom: [600, 694], mobile: [840, 110, 670, 581] },
  "scene-mobile-lab-container": { art: SRC + "mobile-lab-1.webp", hide: [[1240, 48, 412, 560]], bottom: [545, 636], mobile: [560, 0, 734, 636] },
  "scene-phods-oxygen-cylinder": { art: SRC + "phods-1.webp", hide: [[76, 122, 428, 222], [82, 368, 512, 180]], mobile: [690, 140, 900, 780] },
  "scene-mrap-door": { art: SRC + "mrap-door.webp", hide: [[36, 28, 575, 155], [36, 180, 380, 104], [44, 336, 300, 466], [1186, 534, 462, 354]], bottomRight: true, mobile: [470, 20, 780, 676] },
  "scene-full-cut-ballistic-helmet": { art: SRC + "helmets.webp", captionRow: true, hide: [[600, 0, 760, 130], [600, 120, 580, 80], [600, 190, 490, 70], [600, 250, 435, 90], [780, 330, 200, 250]], from: 960, strip: [962, 24], mobile: [772, 0, 900, 780] },
  "scene-tactical-bullet-resistant-jacket": { art: SRC + "body-armour.webp", hide: [[1468, 262, 170, 545], [600, 90, 370, 86], [600, 150, 300, 115]], shift: 170, from: 856, fade: 12, strip: [853, 10], mobile: [860, 110, 812, 704] },
  "scene-smart-ballistic-shield": { art: SRC + "smart-shield.webp", hide: [[1450, 84, 146, 575]], bottom: [630, 722], shift: 130, from: 908, strip: [908, 16], mobile: [875, 10, 797, 691] },
  "scene-20ft-foldable-shipping-container": { art: PR + "foldable-container.jpg", place: [500, 0, 1172, 698], bottom: [616, 650], mobile: [590, 0, 1082, 938] },
  // pictures made with tools/site/render/products.py
  ...Object.fromEntries(RENDERED.map((slug) => ["scene-" + slug, { art: SRC + "render-" + slug + ".webp", mobile: [587, 0, 1085, 941] }]))
};
// file under assets: [banner it is cut from ("raw:" = the untouched artwork), x, y, w, h]
const PICTURES = {
  ...Object.fromEntries(RENDERED.map((slug) => ["products/" + slug + "-scene", ["scene-" + slug, 648, 40, 1024, 881]])),
  "products/full-cut-ballistic-helmet-scene": ["scene-full-cut-ballistic-helmet", 932, 130, 740, 636],
  "products/tactical-bullet-resistant-jacket-scene": ["scene-tactical-bullet-resistant-jacket", 780, 100, 892, 767],
  "products/smart-ballistic-shield-scene": ["scene-smart-ballistic-shield", 772, 0, 900, 774],
  "products/ballistic-container-card": ["scene-ballistic-container", 858, 186, 596, 512],
  "products/ballistic-container-open": ["raw:ballistic-container", 100, 236, 762, 460],
  "products/ballistic-container-rain": ["raw:ballistic-container", 5, 706, 470, 166],
  "products/ballistic-container-carry": ["raw:ballistic-container", 690, 706, 336, 214],
  "products/ballistic-container-impact": ["raw:ballistic-container", 1200, 706, 470, 166],
  "products/mobile-lab-card": ["category-logistics", 385, 0, 1094, 941],
  "products/mobile-lab-bench": ["raw:mobile-lab-1", 5, 650, 550, 212],
  "products/mobile-lab-research": ["raw:mobile-lab-1", 670, 650, 436, 212],
  "products/mobile-lab-interior": ["raw:mobile-lab-1", 1212, 650, 458, 212],
  "products/phods-card": ["raw:phods-1", 736, 506, 480, 413],
  "products/phods-crew": ["raw:phods-2", 400, 10, 600, 620],
  "products/mrap-door-card": ["raw:mrap-door", 672, 24, 660, 512],
  "products/mrap-door-hinge": ["raw:mrap-door", 1326, 552, 300, 278],
  "products/smart-shield-action": ["raw:smart-shield", 0, 0, 850, 722],
  "products/smart-shield-touch": ["raw:smart-shield", 36, 740, 484, 200],
  "photos/card-oxygen": ["raw:phods-2", 390, 10, 690, 920],
  "photos/card-vehicle": ["raw:mrap-door", 640, 20, 545, 727]
};

(async () => {
  const only = process.argv.slice(2);
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: "new" });
  const page = await b.newPage();
  for (const [id, c] of Object.entries(BANNERS)) {
    if (only.length && !only.includes(id)) continue;
    const srcs = [c.art || c.bg].concat((c.items || []).map((i) => i.p)).map(uri);
    const out = await page.evaluate(async (c, srcs) => {
      const W = 1672, H = 941;
      const imgs = await Promise.all(srcs.map(async (u) => { const i = new Image(); i.src = u; await i.decode(); return i; }));
      const canvas = (w, h) => { const cv = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = cv.getContext("2d"); g.imageSmoothingQuality = "high"; return [cv, g]; };
      const [cv, g] = canvas(W, H), main = imgs[0];
      g.fillStyle = "#0a0a0a"; g.fillRect(0, 0, W, H);
      if (c.art) {
        if (c.place) {
          const [x, y, w, h] = c.place, [t, tg] = canvas(W, H);
          g.filter = "blur(14px)"; g.drawImage(main, 0, 0, 30, main.height, -40, y, x + 200, h); g.filter = "none";
          g.drawImage(main, 0, main.height - 40, main.width, 6, 0, y + h - 2, W, H - y - h + 2);
          tg.drawImage(main, x, y, w, h); tg.globalCompositeOperation = "destination-in";
          const m = tg.createLinearGradient(x, 0, x + 90, 0); m.addColorStop(0, "transparent"); m.addColorStop(1, "#000"); tg.fillStyle = m; tg.fillRect(0, 0, W, H);
          g.drawImage(t, 0, 0);
        } else g.drawImage(main, 0, 0, W, H);
        // fill the hidden rectangles from their edges (smooth interpolation, solved at quarter size)
        if (c.hide) {
          const w = W / 4, h = Math.ceil(H / 4), [q, qg] = canvas(w, h);
          qg.filter = "blur(1px)"; qg.drawImage(cv, 0, 0, w, h); qg.filter = "none";
          const im = qg.getImageData(0, 0, w, h), d = Float32Array.from(im.data), hid = new Uint8Array(w * h);
          for (const [x, y, rw, rh] of c.hide) for (let j = Math.floor(y / 4); j < Math.min(h, (y + rh) / 4); j++) for (let i = Math.floor(x / 4); i < Math.min(w, (x + rw) / 4); i++) hid[j * w + i] = 1;
          for (let k = 0; k < 900; k++) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const n = j * w + i; if (!hid[n]) continue;
            const l = (i ? n - 1 : n + 1) * 4, r = (i < w - 1 ? n + 1 : n - 1) * 4, u = (j ? n - w : n + w) * 4, b = (j < h - 1 ? n + w : n - w) * 4;
            for (let ch = 0; ch < 3; ch++) d[n * 4 + ch] += 1.9 * ((d[l + ch] + d[r + ch] + d[u + ch] + d[b + ch]) / 4 - d[n * 4 + ch]);
          }
          for (let n = 0; n < d.length; n++) im.data[n] = Math.max(0, Math.min(255, d[n]));
          qg.putImageData(im, 0, 0);
          const [m, mg] = canvas(W, H); mg.filter = "blur(4px)"; for (const x of c.hide) mg.fillRect(...x);
          mg.filter = "none"; mg.globalCompositeOperation = "source-in"; mg.drawImage(q, 0, 0, W, h * 4);
          g.drawImage(m, 0, 0);
        }
        if (c.from) {
          const dx = c.shift || 0, X = c.from + dx, [t, tg] = canvas(W, H), [e, eg] = canvas(W, H);
          const [st, sg] = canvas(X + 160, H + 240); // above and below the picture the edge rows are repeated, so the blur stays even
          sg.drawImage(cv, c.strip[0], 0, c.strip[1], 2, 0, 0, X + 160, 121); sg.drawImage(cv, c.strip[0], H - 2, c.strip[1], 2, 0, H + 119, X + 160, 121);
          sg.drawImage(cv, c.strip[0], 0, c.strip[1], H, 0, 120, X + 160, H);
          eg.filter = "blur(38px)"; eg.drawImage(st, -80, -120, X + 280, H + 240); eg.filter = "none";
          const sh = eg.createLinearGradient(0, 0, X, 0); sh.addColorStop(0, "rgba(10,10,10,0.8)"); sh.addColorStop(0.6, "rgba(10,10,10,0.45)"); sh.addColorStop(1, "transparent"); eg.fillStyle = sh; eg.fillRect(0, 0, X, H);
          tg.drawImage(cv, dx, 0); tg.globalCompositeOperation = "destination-in";
          const m = tg.createLinearGradient(X, 0, X + (c.fade || 60), 0); m.addColorStop(0, "transparent"); m.addColorStop(1, "#000"); tg.fillStyle = m; tg.fillRect(0, 0, W, H);
          g.drawImage(e, 0, 0); g.drawImage(t, 0, 0);
        }
        if (c.bottom) {
          const m = g.createLinearGradient(0, c.bottom[0], 0, c.bottom[1]); m.addColorStop(0, "rgba(10,10,10,0)"); m.addColorStop(1, "#0a0a0a");
          g.fillStyle = m; g.fillRect(0, c.bottom[0], W, H);
        }
        if (c.bottomRight) {
          // shadow over the filled inset area, soft on both sides
          const [t, tg] = canvas(W, H);
          let m = tg.createLinearGradient(1040, 0, 1230, 0); m.addColorStop(0, "transparent"); m.addColorStop(1, "#0a0a0a"); tg.fillStyle = m; tg.fillRect(0, 0, W, H);
          tg.globalCompositeOperation = "destination-in";
          m = tg.createLinearGradient(0, 400, 0, 600); m.addColorStop(0, "transparent"); m.addColorStop(1, "rgba(0,0,0,0.97)"); tg.fillStyle = m; tg.fillRect(0, 0, W, H);
          g.drawImage(t, 0, 0);
        }
        if (c.captionRow) {
          // helmets: the caption row sits on the dark lower edge, so fade that part to black and keep the rock under the helmet
          const [t, tg] = canvas(W, H);
          let m = tg.createLinearGradient(0, 560, 0, 726); m.addColorStop(0, "transparent"); m.addColorStop(1, "#0a0a0a"); tg.fillStyle = m; tg.fillRect(0, 0, W, H);
          tg.globalCompositeOperation = "destination-in";
          m = tg.createLinearGradient(1195, 0, 1420, 0); m.addColorStop(0, "#000"); m.addColorStop(1, "transparent"); tg.fillStyle = m; tg.fillRect(0, 0, W, H);
          g.drawImage(t, 0, 0);
        }
      } else if (c.bg) {
        const s = Math.max(W / main.width, H / main.height) * c.zoom, w = main.width * s, h = main.height * s;
        g.save(); if (c.flip) { g.translate(W, 0); g.scale(-1, 1); }
        g.filter = "blur(2.5px) brightness(0.92)"; g.drawImage(main, (W - w) * c.x, (H - h) * c.y, w, h); g.restore();
        c.items.forEach((it, i) => {
          const p = imgs[i + 1], ph = H * it.h, pw = ph * p.width / p.height, x = W * it.cx - pw / 2, y = H * it.cy - ph / 2;
          g.filter = "drop-shadow(0 24px 30px rgba(0,0,0,0.6))"; g.drawImage(p, x, y, pw, ph); g.filter = "none";
        });
      }
      const [mc, mg] = canvas(900, 780), [mx, my, mw, mh] = c.mobile;
      const s = Math.max(900 / mw, 780 / mh); mg.drawImage(cv, mx, my, 900 / s, 780 / s, 0, 0, 900, 780);
      return [cv.toDataURL("image/webp", 0.86), mc.toDataURL("image/webp", 0.84)];
    }, c, srcs);
    ["desktop", "mobile"].forEach((k, i) => {
      const f = path.join(OUT, `${id}-${k}.webp`);
      fs.writeFileSync(f, Buffer.from(out[i].split(",")[1], "base64"));
      console.log(path.basename(f), Math.round(fs.statSync(f).size / 1024) + " KB");
    });
  }
  // home hero: the hangar photo with 1100 px of dark hangar added on the left for the text
  if (!only.length || only.includes("hero-hangar-wide")) {
    const out = await page.evaluate(async (u) => {
      const i = new Image(); i.src = u; await i.decode();
      const X = 1100, H = 941, mk = () => { const cv = Object.assign(document.createElement("canvas"), { width: X + 1672, height: H }), g = cv.getContext("2d"); g.imageSmoothingQuality = "high"; return [cv, g]; };
      const [cv, g] = mk(), [a, ag] = mk();
      g.fillStyle = "#07090c"; g.fillRect(0, 0, cv.width, H);
      g.filter = "blur(26px)"; g.drawImage(i, 0, 0, 90, H, -60, -30, X + 320, H + 60); g.filter = "none"; // photo edge, stretched and blurred
      ag.drawImage(i, X, 0); ag.globalCompositeOperation = "destination-in";
      let m = ag.createLinearGradient(X, 0, X + 260, 0); m.addColorStop(0, "transparent"); m.addColorStop(1, "#000"); ag.fillStyle = m; ag.fillRect(0, 0, cv.width, H);
      g.drawImage(a, 0, 0);
      m = g.createLinearGradient(0, 0, X + 420, 0); m.addColorStop(0, "#07090c"); m.addColorStop(0.35, "rgba(7,9,12,0.92)"); m.addColorStop(0.75, "rgba(7,9,12,0.6)"); m.addColorStop(1, "rgba(7,9,12,0)"); g.fillStyle = m; g.fillRect(0, 0, cv.width, H);
      m = g.createLinearGradient(0, 0, 0, H); m.addColorStop(0, "#07090c"); m.addColorStop(0.14, "rgba(7,9,12,0)"); m.addColorStop(0.84, "rgba(7,9,12,0)"); m.addColorStop(1, "#07090c"); g.fillStyle = m; g.fillRect(0, 0, cv.width, H);
      return cv.toDataURL("image/webp", 0.86);
    }, uri(PH + "hero-hangar.webp"));
    fs.writeFileSync(path.join(ROOT, PH, "hero-hangar-wide.webp"), Buffer.from(out.split(",")[1], "base64"));
    console.log("hero-hangar-wide.webp");
  }
  for (const [name, [from, x, y, w, h]] of Object.entries(PICTURES)) {
    if (only.length && !only.includes(name)) continue;
    const src = from.startsWith("raw:") ? SRC + from.slice(4) + ".webp" : `assets/banners/${from}-desktop.webp`;
    const out = await page.evaluate(async (u, x, y, w, h) => {
      const i = new Image(); i.src = u; await i.decode();
      const k = Math.min(2, 1200 / w), cv = Object.assign(document.createElement("canvas"), { width: Math.round(w * k), height: Math.round(h * k) }), g = cv.getContext("2d");
      g.imageSmoothingQuality = "high"; g.drawImage(i, x, y, w, h, 0, 0, cv.width, cv.height);
      return cv.toDataURL("image/webp", 0.86);
    }, uri(src), x, y, w, h);
    fs.writeFileSync(path.join(ROOT, "assets", name + ".webp"), Buffer.from(out.split(",")[1], "base64"));
  }
  console.log(Object.keys(PICTURES).length + " pictures");
  await b.close();
})();
