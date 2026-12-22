// Remove the display mannequin from a garment cut-out ("ghost mannequin").
// usage: node ghost-mannequin.js <in.webp> <out.png> <carrier|jacket> [debug.jpg]
//  carrier: mannequin is white/grey (low saturation, bright) — garment is coyote tan
//  jacket:  mannequin is dark grey (low saturation, dark)   — garment is white
// Mannequin pixels outside the garment become transparent. Inside the neck opening they are
// replaced with a shaded "inside back" of the garment, as in ghost-mannequin product photos.
const puppeteer = require("puppeteer-core");
const fs = require("fs");
const [src, out, mode, dbg] = process.argv.slice(2);
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: "new" });
  const p = await b.newPage();
  const mime = src.endsWith(".png") ? "image/png" : "image/webp";
  const res = await p.evaluate(async (data, mode) => {
    const img = new Image(); img.src = data; await img.decode();
    const W = img.width, H = img.height;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d"); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, W, H), d = px.data;
    const N = W * H;
    const hsl = (i) => {
      const r = d[i * 4] / 255, gg = d[i * 4 + 1] / 255, bb = d[i * 4 + 2] / 255;
      const mx = Math.max(r, gg, bb), mn = Math.min(r, gg, bb), l = (mx + mn) / 2;
      const s = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
      return [s, l];
    };
    // 1. classify mannequin pixels
    const man = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (d[i * 4 + 3] < 200) continue;   // ignore the soft baked-in drop shadow
      const r = d[i * 4], gg = d[i * 4 + 1], bb = d[i * 4 + 2], y = (i / W) | 0;
      const mx = Math.max(r, gg, bb), chroma = mx - Math.min(r, gg, bb);
      if (mode === "carrier") man[i] = chroma < 46 && mx > 125 ? 1 : 0;
      else man[i] = chroma < 30 && mx < 135 && y < H * 0.45 ? 1 : 0;
    }
    // close small gaps in the mannequin mask (texture noise), 2 px dilate then erode
    const morph = (m, r, grow) => {
      const o = new Uint8Array(N);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let hit = grow ? 0 : 1;
        for (let dy = -r; dy <= r && (grow ? !hit : hit); dy++) for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const v = m[yy * W + xx]; if (grow && v) { hit = 1; break; } if (!grow && !v && d[(yy * W + xx) * 4 + 3] > 20) { hit = 0; break; }
        }
        o[y * W + x] = hit;
      }
      return o;
    };
    let mm = morph(morph(man, 2, true), 2, false);
    // drop tiny specks (light stitching on the carrier etc.): keep components > 1500 px
    const lab = new Int32Array(N).fill(-1), keep = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (!mm[i] || lab[i] >= 0) continue;
      const st = [i], comp = []; lab[i] = i;
      while (st.length) { const j = st.pop(); comp.push(j); const x = j % W, y = (j / W) | 0;
        for (const k of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, y > 0 ? j - W : -1, y < H - 1 ? j + W : -1])
          if (k >= 0 && mm[k] && lab[k] < 0) { lab[k] = i; st.push(k); } }
      if (comp.length > 1500) comp.forEach((j) => (keep[j] = 1));
    }
    mm = keep;
    // 2. garment = visible and not mannequin
    const garment = (i) => d[i * 4 + 3] > 200 && !mm[i];
    // jacket: nothing belongs above the shoulder line — clear neck remnants up there
    if (mode === "jacket") {
      let top = 0;
      for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) { const i = y * W + x; if (garment(i) && d[i * 4] > 170) n++; } if (n >= 30) { top = y; break; } }
      for (let i = 0; i < top * W; i++) { d[i * 4 + 3] = 0; mm[i] = 0; }
    }
    // 3. neck opening: mannequin pixels with garment on both sides in the same row, below a collar curve
    let topY = H, cx = W / 2;
    // find the highest row where garment sits on both sides of a mannequin run (top of shoulder straps)
    for (let y = 0; y < H && topY === H; y++) {
      let L = -1, R = -1;
      const c0 = (W * 0.4) | 0, c1 = (W * 0.6) | 0;
      for (let x = c0; x < c1; x++) if (mm[y * W + x]) { if (L < 0) L = x; R = x; }
      if (L < 0) continue;
      while (L > 0 && mm[y * W + L - 1]) L--;
      while (R < W - 1 && mm[y * W + R + 1]) R++;
      let gl = false, gr = false;
      for (let x = Math.max(0, L - 6); x < L; x++) if (garment(y * W + x)) { gl = true; break; }
      for (let x = R + 1; x < Math.min(W, R + 7); x++) if (garment(y * W + x)) { gr = true; break; }
      if (gl && gr) { topY = y; cx = (L + R) / 2; }
    }
    const inside = new Uint8Array(N);
    const neckDepth = mode === "carrier" ? H * 0.012 : H * 0.05;
    const midY = H * 0.55;
    for (let y = topY; y < midY; y++) {
      let gL = -1, gR = -1;
      for (let x = 0; x < W; x++) if (garment(y * W + x)) { if (gL < 0) gL = x; gR = x; }
      if (gL < 0) continue;
      const hw = Math.max(1, (gR - gL) / 2);
      for (let x = gL; x <= gR; x++) {
        const i = y * W + x; if (!mm[i]) continue;
        const t = (x - cx) / hw;
        const collar = topY + neckDepth * Math.max(0, 1 - t * t);   // back collar dips in the middle
        if (y >= collar) inside[i] = 1;
      }
    }
    // 4. write result
    const ref = mode === "carrier" ? [58, 50, 30] : [120, 120, 122];   // inside-back fabric colour
    for (let i = 0; i < N; i++) {
      if (!mm[i]) continue;
      if (inside[i]) {
        const y = (i / W) | 0, k = Math.min(1, (y - topY) / (H * 0.2));
        const shade = 0.45 + 0.4 * k;   // darker near the collar, lighter lower down
        d[i * 4] = ref[0] * shade; d[i * 4 + 1] = ref[1] * shade; d[i * 4 + 2] = ref[2] * shade; d[i * 4 + 3] = 255;
      } else d[i * 4 + 3] = 0;
    }
    // drop baked shadow that no longer hugs the garment (it outlined the removed mannequin)
    const R0 = 9, near = new Uint8Array(N), tmp = new Uint8Array(N);
    for (let y = 0; y < H; y++) { let last = -1e9; for (let x = 0; x < W; x++) { if (d[(y * W + x) * 4 + 3] > 200) last = x; tmp[y * W + x] = x - last <= R0 ? 1 : 0; }
      last = 1e9; for (let x = W - 1; x >= 0; x--) { if (d[(y * W + x) * 4 + 3] > 200) last = x; if (last - x <= R0) tmp[y * W + x] = 1; } }
    for (let x = 0; x < W; x++) { let last = -1e9; for (let y = 0; y < H; y++) { if (tmp[y * W + x]) last = y; near[y * W + x] = y - last <= R0 ? 1 : 0; }
      last = 1e9; for (let y = H - 1; y >= 0; y--) { if (tmp[y * W + x]) last = y; if (last - y <= R0) near[y * W + x] = 1; } }
    for (let i = 0; i < N; i++) if (d[i * 4 + 3] <= 200 && !near[i]) d[i * 4 + 3] = 0;
    // lower area: grey/white slivers of the mannequin base in shadow
    if (mode === "carrier") for (let i = (H * 0.6 | 0) * W; i < N; i++) {
      const r = d[i * 4], gg = d[i * 4 + 1], bb = d[i * 4 + 2], mx = Math.max(r, gg, bb);
      if (mx - Math.min(r, gg, bb) < 34 && mx > 95) d[i * 4 + 3] = 0;
    }
    // keep only the largest connected piece (the garment); drops leftover lines and specks
    { const seen = new Int32Array(N).fill(-1); let best = -1, bestN = 0; const sizes = {};
      for (let i = 0; i < N; i++) { if (d[i * 4 + 3] < 40 || seen[i] >= 0) continue;
        const st = [i]; seen[i] = i; let n = 0;
        while (st.length) { const j = st.pop(); n++; const x = j % W, y = (j / W) | 0;
          for (const k of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, y > 0 ? j - W : -1, y < H - 1 ? j + W : -1])
            if (k >= 0 && d[k * 4 + 3] >= 40 && seen[k] < 0) { seen[k] = i; st.push(k); } }
        sizes[i] = n; if (n > bestN) { bestN = n; best = i; } }
      for (let i = 0; i < N; i++) if (d[i * 4 + 3] >= 40 ? seen[i] !== best : false) d[i * 4 + 3] = 0;
    }
    // final pass: soft pixels must sit right against the solid garment
    { const R1 = 4, t2 = new Uint8Array(N), nr = new Uint8Array(N);
      for (let y = 0; y < H; y++) { let l = -1e9; for (let x = 0; x < W; x++) { if (d[(y * W + x) * 4 + 3] > 200) l = x; t2[y * W + x] = x - l <= R1 ? 1 : 0; }
        l = 1e9; for (let x = W - 1; x >= 0; x--) { if (d[(y * W + x) * 4 + 3] > 200) l = x; if (l - x <= R1) t2[y * W + x] = 1; } }
      for (let x = 0; x < W; x++) { let l = -1e9; for (let y = 0; y < H; y++) { if (t2[y * W + x]) l = y; nr[y * W + x] = y - l <= R1 ? 1 : 0; }
        l = 1e9; for (let y = H - 1; y >= 0; y--) { if (t2[y * W + x]) l = y; if (l - y <= R1) nr[y * W + x] = 1; } }
      for (let i = 0; i < N; i++) if (d[i * 4 + 3] <= 200 && !nr[i]) d[i * 4 + 3] = 0; }
    // morphological opening (radius 3): removes hair-thin lines left by the mannequin shadow
    { const r = 3, solid = new Uint8Array(N), er = new Uint8Array(N), op = new Uint8Array(N);
      for (let i = 0; i < N; i++) solid[i] = d[i * 4 + 3] > 100 ? 1 : 0;
      const box = (src, dst, test) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = test ? 1 : 0;
        for (let dy = -r; dy <= r; dy++) { const yy = y + dy; if (yy < 0 || yy >= H) { if (test) { v = 0; } continue; }
          for (let dx = -r; dx <= r; dx++) { const xx = x + dx; const s2 = xx < 0 || xx >= W ? 0 : src[yy * W + xx];
            if (test && !s2) { v = 0; break; } if (!test && s2) { v = 1; break; } } if (test ? !v : v) break; }
        dst[y * W + x] = v; } };
      box(solid, er, true); box(er, op, false);
      for (let i = 0; i < N; i++) if (solid[i] && !op[i]) d[i * 4 + 3] = 0; }
    g.putImageData(px, 0, 0);
    // soften the new edges slightly
    const o = document.createElement("canvas"); o.width = W; o.height = H;
    const og = o.getContext("2d"); og.drawImage(c, 0, 0);
    const outUrl = o.toDataURL("image/png");
    const dc = document.createElement("canvas"); dc.width = W; dc.height = H;
    const dg = dc.getContext("2d"); dg.fillStyle = "#c00"; dg.fillRect(0, 0, W, H); dg.drawImage(o, 0, 0);
    return [outUrl, dc.toDataURL("image/jpeg", 0.85), topY];
  }, `data:${mime};base64,` + fs.readFileSync(src).toString("base64"), mode);
  fs.writeFileSync(out, Buffer.from(res[0].split(",")[1], "base64"));
  if (dbg) fs.writeFileSync(dbg, Buffer.from(res[1].split(",")[1], "base64"));
  console.log(mode, "collar top row", res[2]);
  await b.close();
})();
