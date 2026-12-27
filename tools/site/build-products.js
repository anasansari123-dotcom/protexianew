// usage: node tools/site/build-products.js   (or: npm run build)
// Writes one page per category to products/<category id>/index.html (category-template.html) and
// one page per product to products/<slug>/index.html from js/data.js and
// tools/site/product-template.html. The hero, overview and specifications are written as
// real HTML; js/product-page.js adds the interactive parts (gallery / 3D view, ballistic test, related).
//
// Hero image, first match wins:
//   0. scene    assets/banners/scene-<slug>-desktop.webp + -mobile.webp (dark full-width photo, tools/site/category-banners.js)
//   1. banner   assets/banners/<slug>-desktop.webp + assets/banners/<slug>-mobile.webp (text-free, product on the right)
//   2. photo    the product's own `image:` from js/data.js, on a dark gradient
//   3. render   assets/products/renders/<slug>.webp, the product's own 3D model (tools/site/render-models.js)
const fs = require("fs");
const path = require("path");
const { ROOT, loadData } = require("./data");

const D = loadData();
const { PX_PRODUCTS, PX_CATEGORIES, PX_THREATS } = D;
const TEMPLATE = fs.readFileSync(path.join(__dirname, "product-template.html"), "utf8");
const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const DOWN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2" aria-hidden="true"><path d="M4 12l5 5L20 6"/></svg>';

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

/* width × height of a JPEG / PNG / WebP, so the hero image reserves its space (no layout shift) */
function imageSize(rel) {
  const b = fs.readFileSync(path.join(ROOT, rel));
  if (b.toString("ascii", 1, 4) === "PNG") return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.toString("ascii", 0, 4) === "RIFF") {
    const f = b.toString("ascii", 12, 16);
    if (f === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (f === "VP8L") { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
    if (f === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i < b.length;) {
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + len;
    }
  }
  throw new Error("cannot read size of " + rel);
}

/* which hero visual a product gets (never another product's image) */
function heroMedia(p) {
  const sd = `assets/banners/scene-${p.slug}-desktop.webp`, sm = `assets/banners/scene-${p.slug}-mobile.webp`;
  if (exists(sd) && exists(sm)) return { kind: "scene", desktop: sd, mobile: sm };
  const d = `assets/banners/${p.slug}-desktop.webp`, m = `assets/banners/${p.slug}-mobile.webp`;
  if (exists(d) && exists(m)) return { kind: "banner", desktop: d, mobile: m };
  if (p.image && exists(p.image)) return { kind: "photo", src: p.image, cover: p.fit === "cover" };
  const r = `assets/products/renders/${p.slug}.webp`;
  if (exists(r)) return { kind: "render", src: r };
  return { kind: "none" };
}

function metaDescription(p) {
  let s = p.tagline.replace(/\.?$/, ".");
  for (const sentence of p.description.split(/(?<=\.)\s+/)) {
    if ((s + " " + sentence).length > 158) {
      // nothing fitted yet: add the start of the sentence, cut at a word
      if (s.length < 90) s = (s + " " + sentence).slice(0, 155).replace(/[\s,;:]+\S*$/, "") + "…";
      break;
    }
    s += " " + sentence;
  }
  return s;
}

/* ---------- dark full-width photo hero: category pages and products with a scene photo ---------- */
function darkHero({ media, alt, crumbs, title, line, actions, features, right }) {
  const [dw, dh] = imageSize(media.desktop), [mw, mh] = imageSize(media.mobile);
  return `  <section class="chero${right ? " chero--right" : ""}" aria-labelledby="chero-title">
    <picture>
      <source media="(max-width: 860px)" srcset="${media.mobile}" width="${mw}" height="${mh}">
      <img class="chero-img" src="${media.desktop}" width="${dw}" height="${dh}" alt="${esc(alt)}" fetchpriority="high">
    </picture>
    <div class="container chero-inner">
      <div class="chero-copy">
        <nav class="crumbs" aria-label="Breadcrumb">${crumbs}</nav>
        <h1 class="chero-title" id="chero-title">${esc(title)}</h1>
        <p class="chero-line">${esc(line)}</p>
        <div class="chero-actions">${actions}
        </div>
      </div>
      <ul class="chero-feats">${features.map((f) => `<li>${CHECK}${esc(f)}</li>`).join("")}</ul>
    </div>
  </section>`;
}

/* ---------- reusable hero component ---------- */
function hero(p, cat, media) {
  const specs = p.specs && Object.keys(p.specs).length;
  if (media.kind === "scene") return darkHero({
    media, alt: `${p.name} (${p.code})`, title: p.name, line: p.tagline, features: p.features.slice(0, 5),
    crumbs: `<a href="index.html">Home</a> / <a href="products.html">Products</a> / <a href="products/${cat.id}/">${esc(cat.short)}</a>`,
    actions: `
          <a class="btn btn-primary" href="contact.html?product=${p.id}" data-magnetic>Request a Quote ${ARROW}</a>
          <a class="btn btn-ghost" href="products/${p.slug}/#${specs ? "specifications" : "overview"}" data-magnetic>${specs ? "View Specifications" : "View Details"} ${DOWN}</a>`
  });
  const copy = `
      <div class="phero-copy">
        <nav class="phero-crumbs phero-reveal" style="--i:0" aria-label="Breadcrumb">
          <a href="index.html">Home</a><span aria-hidden="true">/</span><a href="products.html">Products</a><span aria-hidden="true">/</span><a href="products/${cat.id}/">${esc(cat.name)}</a>
        </nav>
        <p class="phero-cat phero-reveal" style="--i:1"><span>${esc(cat.name)}</span><span class="phero-code">${esc(p.code)}</span></p>
        <h1 class="phero-title phero-reveal" style="--i:2" id="phero-title">${esc(p.name)}</h1>
        <p class="phero-line phero-reveal" style="--i:3">${esc(p.tagline)}</p>
        <div class="phero-actions phero-reveal" style="--i:4">
          <a class="btn btn-primary" href="contact.html?product=${p.id}" data-magnetic>Request a Quote ${ARROW}</a>${specs ? `
          <a class="btn btn-ghost" href="products/${p.slug}/#specifications" data-magnetic>View Specifications ${DOWN}</a>` : ""}
        </div>
      </div>`;
  if (media.kind === "banner") {
    const [dw, dh] = imageSize(media.desktop), [mw, mh] = imageSize(media.mobile);
    return `  <section class="phero phero--banner" aria-labelledby="phero-title">
    <div class="phero-bg">
      <picture>
        <source media="(max-width: 860px)" srcset="${media.mobile}" width="${mw}" height="${mh}">
        <img src="${media.desktop}" width="${dw}" height="${dh}" alt="${esc(p.name)} (${esc(p.code)}), studio shot" fetchpriority="high" decoding="async">
      </picture>
    </div>
    <div class="phero-shade" aria-hidden="true"></div>
    <div class="container phero-inner">${copy}
    </div>
  </section>`;
  }
  let figure = "";
  if (media.kind === "photo" || media.kind === "render") {
    const [w, h] = imageSize(media.src);
    const render = media.kind === "render";
    figure = `
      <figure class="phero-product${media.cover ? " phero-product--photo" : ""}">
        <img src="${media.src}" width="${w}" height="${h}" alt="${esc(p.name)} (${esc(p.code)})${render ? ", 3D render" : ""}" fetchpriority="high" decoding="async">${render ? `
        <figcaption class="phero-tag">3D render · photo coming soon</figcaption>` : ""}
      </figure>`;
  }
  return `  <section class="phero phero--${media.kind}" aria-labelledby="phero-title">
    <div class="phero-shade" aria-hidden="true"></div>
    <div class="container phero-inner">${copy}${figure}
    </div>
  </section>`;
}

/* ---------- overview: media stage + description, key data, weight, features ---------- */
function overview(p) {
  const hasViews = (p.gallery && p.gallery.length) || p.model;
  const kv = (p.kv || [["Level", p.level], ["Weight", p.weight && p.weight.split(" (")[0]], ["Material", p.material && p.material.split(" ")[0]]])
    .filter(([, v]) => v);
  let weight = "";
  if (p.compare && p.wkg) {
    const pct = Math.round((1 - p.wkg / p.compare.kg) * 100), u = p.id === "px-p400" ? " kg/m²" : " kg";
    const cn = p.compare.name[0].toLowerCase() + p.compare.name.slice(1), art = /^[aeiou]/i.test(cn) ? "an" : "a";
    weight = `
          <div data-reveal>
            <h3 class="block-title">Weight advantage</h3>
            <div class="panel" style="padding:24px">
              <div class="wrow-head"><b>PROTEXIA ${esc(p.code)} vs ${esc(cn)}</b><span class="save">−${pct}% WEIGHT</span></div>
              <div class="wbar ours"><div class="track"><i style="--w:${((p.wkg / p.compare.kg) * 100).toFixed(1)}%"></i></div><span>${p.wkg}${u}</span></div>
              <div class="wbar conv"><div class="track"><i style="--w:100%"></i></div><span>${p.compare.kg}${u}</span></div>
              <p class="muted" style="font-size:14px;margin-top:14px">At ${p.wkg}${u}, the ${esc(p.code)} is ${pct}% lighter than ${art} ${esc(cn)} (${p.compare.kg}${u}) at the same protection level. That is ${(p.compare.kg - p.wkg).toFixed(2)}${u} less for the user to carry. Comparison uses typical market values and is indicative.</p>
            </div>
          </div>`;
  }
  const features = p.features && p.features.length ? `
          <div data-reveal>
            <h3 class="block-title">Key features</h3>
            <ul class="feat-list">${p.features.map((f) => `
              <li>${CHECK}<span>${esc(f)}</span></li>`).join("")}
            </ul>
          </div>` : "";
  const info = (p.description ? `
          <p class="desc" data-reveal>${esc(p.description)}</p>` : "") +
    (kv.length ? `
          <div class="kv" data-reveal>${kv.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("")}</div>` : "") +
    weight + features;
  if (!info && !hasViews) return "";
  const stage = hasViews ? `
        <div class="pd-stage" data-reveal="scale">
          <div class="pd-views" id="pdViews" role="tablist" aria-label="Product views"></div>
          <div class="pd-hint" id="pdHint"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><circle cx="12" cy="12" r="3"/></svg>Drag to rotate · Scroll to zoom</div>
          <div class="pd-colorname" id="colorName"></div>
          <div class="viewer" id="pdViewer"></div>
          <div class="pd-media" id="pdMedia" hidden></div>
          <div class="pd-tools" id="pdTools">
            <div class="swatches" id="swatches"></div>
            <div class="icon-btns">
              <button class="icon-btn on" id="btnSpin" title="Auto-rotate" aria-label="Auto-rotate"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.6" aria-hidden="true"><path d="M20 12a8 8 0 11-3-6.2M20 4v5h-5"/></svg></button>
              <button class="icon-btn" id="btnReset" title="Reset view" aria-label="Reset view"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.6" aria-hidden="true"><path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6"/></svg></button>
            </div>
          </div>
        </div>` : "";
  const note = `
          <p class="note" data-reveal>Product images are illustrative. Colours and fittings are confirmed with each quotation.</p>`;
  return `  <section class="pd pd--after-hero" id="overview" aria-labelledby="overview-title">
    <div class="container">
      <div class="pd-grid${hasViews ? "" : " pd-grid--single"}">${stage}
        <div class="pd-info">
          <span class="eyebrow" data-reveal>Overview</span>
          <h2 class="pd-h2" id="overview-title" data-reveal>About the ${esc(p.code)}</h2>${info}${note}
        </div>
      </div>
    </div>
  </section>`;
}

/* ---------- specifications + threats ---------- */
function specs(p) {
  if (!p.specs || !Object.keys(p.specs).length) return "";
  let threats = "";
  if (p.level) {
    const lvl = p.level.includes("IV") ? "IV" : p.level.includes("III") && !p.level.startsWith("IIIA") ? "III" : "IIIA";
    const list = PX_THREATS[lvl] || [];
    if (list.length) threats = `
          <div data-reveal>
            <h3 class="block-title">Threats defeated</h3>
            <div class="threats">${list.map((t) => `<div class="threat">${esc(t)}</div>`).join("")}</div>
          </div>`;
  }
  return `  <section class="section-sm on-black pd-specs" id="specifications" aria-labelledby="specs-title">
    <div class="container">
      <div class="sec-head" data-reveal>
        <div><span class="eyebrow">Specifications</span><h2 class="h2" id="specs-title">Technical data</h2></div>
      </div>
      <div class="pd-specs-grid${threats ? "" : " pd-specs-grid--single"}">
        <div data-reveal>
          <table class="spec-table">
            <caption class="sr-only">${esc(p.name)} specifications</caption>
            <tbody>${Object.entries(p.specs).map(([k, v]) => `
              <tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}
            </tbody>
          </table>
          <p class="note">Specifications are indicative. Final ratings, test reports and certificates are provided with each tender or quotation.</p>
        </div>
        <div>${threats}
          <div class="pd-actions" data-reveal>
            <a href="contact.html?product=${p.id}" class="btn btn-primary" data-magnetic>Request a Quote ${ARROW}</a>
            <a href="contact.html?product=${p.id}" class="btn btn-ghost" data-magnetic>Request Datasheet</a>
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

function preload(media) {
  if (media.kind === "banner" || media.kind === "scene") return `  <link rel="preload" as="image" href="${media.desktop}" media="(min-width: 861px)" fetchpriority="high">
  <link rel="preload" as="image" href="${media.mobile}" media="(max-width: 860px)" fetchpriority="high">`;
  if (media.src) return `  <link rel="preload" as="image" href="${media.src}" fetchpriority="high">`;
  return "";
}

/* ---------- category pages: products/<category id>/ ---------- */
const CATEGORY_TEMPLATE = fs.readFileSync(path.join(__dirname, "category-template.html"), "utf8");
const banner = (c, k) => `assets/banners/category-${c.id}-${k}.webp`;
function categoryPage(c) {
  const n = PX_PRODUCTS.filter((p) => p.category === c.id).length;
  const media = { kind: "banner", desktop: banner(c, "desktop"), mobile: banner(c, "mobile") };
  const heroHtml = darkHero({
    media, alt: "PROTEXIA " + c.name.toLowerCase(), title: c.name, line: c.line, features: c.features, right: c.textSide === "right",
    crumbs: `<a href="index.html">Home</a> / <a href="products.html">Products</a> / ${esc(c.short)}`,
    actions: `
          <a class="btn btn-primary" href="products/${c.id}/#range" data-magnetic>${n > 1 ? `View all ${n} products` : "View product"} ${DOWN}</a>
          <a class="btn btn-ghost" href="contact.html" data-magnetic>Request a Quote</a>`
  });
  const others = PX_CATEGORIES.filter((o) => o !== c).map((o) => `
        <a class="range" href="products/${o.id}/"><img src="${banner(o, "mobile")}" alt="" loading="lazy"><span>${esc(o.name)}</span>${ARROW}</a>`).join("");
  return CATEGORY_TEMPLATE
    .replace(/{{TITLE}}/g, esc(`${c.name} | PROTEXIA`))
    .replace(/{{DESCRIPTION}}/g, esc(`${c.name} by PROTEXIA. ${c.line}`))
    .replace("{{PRELOAD}}", preload(media))
    .replace("{{ID}}", c.id)
    .replace("{{HERO}}", heroHtml)
    .replace("{{RANGE}}", n > 1 ? `${n} ${esc(c.short.toLowerCase())}` : esc(c.name))
    .replace("{{BLURB}}", esc(c.blurb))
    .replace("{{OTHERS}}", others);
}

/* ---------- build ---------- */
const slugs = new Set(), report = [];
const outDir = path.join(ROOT, "products");
for (const p of PX_PRODUCTS) {
  if (!p.slug || !/^[a-z0-9-]+$/.test(p.slug)) throw new Error(`${p.id}: missing or invalid slug`);
  if (slugs.has(p.slug)) throw new Error(`duplicate slug ${p.slug}`);
  slugs.add(p.slug);
  const cat = PX_CATEGORIES.find((c) => c.id === p.category);
  const media = heroMedia(p);
  const html = TEMPLATE
    .replace(/{{TITLE}}/g, esc(`${p.name} (${p.code}) | PROTEXIA`))
    .replace(/{{DESCRIPTION}}/g, esc(metaDescription(p)))
    .replace("{{PRELOAD}}", preload(media))
    .replace(/{{ID}}/g, p.id)
    .replace("{{BODY_CLASS}}", media.kind === "scene" ? "pd-page dark-top" : "pd-page")
    .replace("{{HERO}}", hero(p, cat, media))
    .replace("{{OVERVIEW}}", overview(p))
    .replace("{{SPECS}}", specs(p))
    .replace("{{CATEGORY_LINK}}", `<a href="products/${cat.id}/" class="btn btn-ghost" data-magnetic>All ${esc(cat.short.toLowerCase())}</a>`);
  fs.mkdirSync(path.join(outDir, p.slug), { recursive: true });
  fs.writeFileSync(path.join(outDir, p.slug, "index.html"), html);
  report.push(`${media.kind.padEnd(7)} products/${p.slug}/`);
}
for (const c of PX_CATEGORIES) {
  if (slugs.has(c.id)) throw new Error(`${c.id}: category id is also a product slug`);
  slugs.add(c.id);
  fs.mkdirSync(path.join(outDir, c.id), { recursive: true });
  fs.writeFileSync(path.join(outDir, c.id, "index.html"), categoryPage(c));
  report.push(`category products/${c.id}/`);
}
// remove generated pages of products that no longer exist (only pages this script wrote)
for (const d of fs.readdirSync(outDir)) {
  const f = path.join(outDir, d, "index.html");
  if (slugs.has(d) || !fs.existsSync(f) || !fs.readFileSync(f, "utf8").includes("Generated by tools/site/build-products.js")) continue;
  fs.unlinkSync(f);
  if (!fs.readdirSync(path.join(outDir, d)).length) fs.rmdirSync(path.join(outDir, d));
  console.log("removed products/" + d + "/");
}
console.log(report.join("\n"));
console.log(`\n${PX_PRODUCTS.length} product pages and ${PX_CATEGORIES.length} category pages written.`);
