// Cut the black ballistic shield out of its warehouse photo.
// Mask = dark pixels connected to the shield, limited to a hand-traced outline (grown by a margin).
const puppeteer = require("puppeteer-core");
const fs = require("fs");
const [src, out, dbg] = process.argv.slice(2);
// outline of the shield in shield-panel.jpg (720 x 1100) pixel coordinates
const POLY = [
  [126, 44], [578, 38], [582, 296], [598, 340], [630, 345], [652, 320], [662, 290], [680, 292],
  [678, 825], [560, 990], [520, 1000], [240, 1016],
  [90, 840], [38, 322], [62, 316], [70, 345], [100, 380], [135, 362], [142, 330], [128, 60]
];
(async () => {
  const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: "new", args: ["--allow-file-access-from-files"] });
  const p = await b.newPage();
  await p.goto("about:blank");
  const data = "data:image/jpeg;base64," + fs.readFileSync(src).toString("base64");
  const res = await p.evaluate(async (data, POLY) => {
    const img = new Image(); img.src = data; await img.decode();
    const W = img.width, H = img.height;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d"); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, W, H), d = px.data;
    // polygon masks: grown (search area) and shrunk (always keep)
    const poly = (lw, fill) => {
      const m = document.createElement("canvas"); m.width = W; m.height = H;
      const x = m.getContext("2d"); x.beginPath(); POLY.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath();
      x.fillStyle = "#fff"; x.fill(); x.lineJoin = "round";
      if (lw) { x.lineWidth = lw; x.strokeStyle = fill; x.stroke(); }
      const id = x.getImageData(0, 0, W, H).data; const o = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) o[i] = id[i * 4] > 128 ? 1 : 0; return o;
    };
    const grown = poly(16, "#fff"), core = poly(18, "#000");
    const lum = (i) => 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    const mask = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) mask[i] = core[i] || (grown[i] && lum(i) < 78) ? 1 : 0;
    // keep the component connected to the centre
    const keep = new Uint8Array(W * H), st = [((H / 2) | 0) * W + ((W / 2) | 0)];
    while (st.length) { const i = st.pop(); if (keep[i] || !mask[i]) continue; keep[i] = 1; const x = i % W, y = (i / W) | 0;
      if (x > 0) st.push(i - 1); if (x < W - 1) st.push(i + 1); if (y > 0) st.push(i - W); if (y < H - 1) st.push(i + W); }
    // fill small holes (rivets) and feather the edge with a 3x3 box blur of the mask
    const a = new Float32Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += keep[(y + dy) * W + x + dx]; a[y * W + x] = s / 9;
    }
    for (let i = 0; i < W * H; i++) d[i * 4 + 3] = Math.round(a[i] * 255);
    g.putImageData(px, 0, 0);
    const outUrl = c.toDataURL("image/png");
    // debug: cut-out over red
    const dc = document.createElement("canvas"); dc.width = W; dc.height = H; const dg = dc.getContext("2d");
    dg.fillStyle = "#c00"; dg.fillRect(0, 0, W, H); dg.drawImage(c, 0, 0);
    return [outUrl, dc.toDataURL("image/jpeg", 0.8)];
  }, data, POLY);
  fs.writeFileSync(out, Buffer.from(res[0].split(",")[1], "base64"));
  if (dbg) fs.writeFileSync(dbg, Buffer.from(res[1].split(",")[1], "base64"));
  await b.close();
})();
