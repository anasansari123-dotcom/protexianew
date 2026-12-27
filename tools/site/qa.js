// usage: node tools/site/qa.js [screenshotDir]   (or: npm run qa)
// Opens every product page in headless Chrome over a local HTTP server at 360, 768, 1024, 1440 and 1920 px
// and checks: no horizontal scroll, one <h1>, hero image loaded, hero text not covering the product,
// no 404s or script errors, old product.html?id= URLs redirect, cards link to the new pages.
const http = require("http");
const fs = require("fs");
const path = require("path");
const puppeteer = require(path.join(__dirname, "../film/node_modules/puppeteer-core"));
const { ROOT, loadData } = require("./data");

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".mp4": "video/mp4" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let f = path.join(ROOT, p);
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) {
    if (!p.endsWith("/")) { res.writeHead(301, { Location: p + "/" }); return res.end(); }
    f = path.join(f, "index.html");
  }
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end("not found"); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});

const SIZES = [[360, 740], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]];
const shots = process.argv[2];
// QA_SHARD=1/4 checks every 4th product only, so parts can run side by side
const [part, parts] = (process.env.QA_SHARD || "1/1").split("/").map(Number);

(async () => {
  await new Promise((r) => server.listen(0, r));
  const BASE = `http://localhost:${server.address().port}/`;
  const { PX_PRODUCTS, PX_CATEGORIES } = loadData();
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: "new",
    args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
  const problems = [];
  const page = await b.newPage();
  let errs = [];
  page.on("pageerror", (e) => errs.push("script error: " + e.message));
  page.on("response", (r) => { if (r.status() >= 400) errs.push(`${r.status()} ${r.url().replace(BASE, "/")}`); });
  if (shots) fs.mkdirSync(shots, { recursive: true });

  for (const p of PX_PRODUCTS.filter((_, i) => i % parts === part - 1)) {
    for (const [w, h] of SIZES) {
      errs = [];
      await page.setViewport({ width: w, height: h });
      await page.goto(BASE + `products/${p.slug}/`, { waitUntil: "load" });
      await page.waitForSelector("body.ready", { timeout: 15000 });
      await new Promise((r) => setTimeout(r, 1300)); // hero fade-in
      const r = await page.evaluate(() => {
        const copy = document.querySelector(".phero-copy, .chero-copy").getBoundingClientRect();
        const img = document.querySelector(".phero img, .chero img");
        const hero = document.querySelector(".phero, .chero");
        const bg = document.querySelector(".phero-bg"), fig = document.querySelector(".phero-product");
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          h1: document.querySelectorAll("h1").length,
          imgOk: !!img && img.complete && img.naturalWidth > 0,
          imgSrc: img && img.currentSrc.split("/").pop(),
          kind: hero.classList.contains("chero") ? "scene" : hero.className.match(/phero--(\w+)/)[1],
          copyTop: copy.top, headBottom: document.querySelector("#header").getBoundingClientRect().bottom,
          copyBottom: copy.bottom, copyRight: copy.right,
          // the product sits in the lower ~62% of a mobile banner and in the right ~40% of a desktop one
          bgTop: bg && bg.getBoundingClientRect().top, bgH: bg && bg.getBoundingClientRect().height,
          figTop: fig && fig.getBoundingClientRect().top, figLeft: fig && fig.getBoundingClientRect().left,
          specsBtn: !!document.querySelector('.phero a[href$="#specifications"], .chero a[href$="#specifications"]'),
          specs: !!document.getElementById("specifications"),
          heroH: hero.getBoundingClientRect().height
        };
      });
      const id = `${p.slug} @${w}`;
      if (r.overflow > 0) problems.push(`${id}: horizontal scroll (${r.overflow}px)`);
      if (r.h1 !== 1) problems.push(`${id}: ${r.h1} h1`);
      if (!r.imgOk) problems.push(`${id}: hero image not loaded`);
      if (r.specsBtn !== r.specs) problems.push(`${id}: specifications button/section mismatch`);
      if (r.kind === "scene") {
        if (!r.imgSrc.endsWith(`${p.slug}-${w <= 860 ? "mobile" : "desktop"}.webp`)) problems.push(`${id}: wrong banner ${r.imgSrc}`);
        if (r.copyTop < r.headBottom) problems.push(`${id}: banner text under the header`);
      }
      if (r.kind === "banner") {
        const mobile = w <= 860;
        if (mobile && !/-mobile\.webp$/.test(r.imgSrc)) problems.push(`${id}: expected mobile banner, got ${r.imgSrc}`);
        if (!mobile && !/-desktop\.webp$/.test(r.imgSrc)) problems.push(`${id}: expected desktop banner, got ${r.imgSrc}`);
        if (mobile && r.copyBottom > r.bgTop + r.bgH * 0.28) problems.push(`${id}: text reaches into the product area`);
        if (!mobile && r.copyRight > w * 0.56) problems.push(`${id}: text column too wide (${Math.round(r.copyRight)}px)`);
      } else if (r.figTop != null) {
        if (w <= 860 ? r.copyBottom > r.figTop + 1 : r.copyRight > r.figLeft + 1) problems.push(`${id}: text overlaps product image`);
      }
      for (const e of new Set(errs)) problems.push(`${id}: ${e}`);
      if (shots && (w === 360 || w === 1440 || w === 1024 || w === 768)) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: path.join(shots, `${p.slug}-${w}.jpg`), type: "jpeg", quality: 70 });
      }
    }
    process.stdout.write(".");
  }
  console.log("");

  // View Specifications scrolls to the specs
  // category pages: banner loaded and visible, only this category's products, every product of it, text clear of the header
  for (const c of PX_CATEGORIES.filter((_, i) => i % parts === part - 1)) {
    const want = PX_PRODUCTS.filter((p) => p.category === c.id).map((p) => `products/${p.slug}/`).sort().join();
    for (const [w, h] of [...SIZES, [1280, 640]]) {
      errs = [];
      await page.setViewport({ width: w, height: h });
      await page.goto(BASE + `products/${c.id}/`, { waitUntil: "load" });
      await page.waitForSelector("body.ready", { timeout: 15000 });
      const r = await page.evaluate(() => {
        const img = document.querySelector(".chero-img"), b = img.getBoundingClientRect();
        return { overflow: document.documentElement.scrollWidth - innerWidth, h1: document.querySelectorAll("h1").length,
          img: img.complete && img.naturalWidth > 0 && b.width > 0 && b.height > 100, src: img.currentSrc,
          crumbs: document.querySelector(".chero .crumbs").getBoundingClientRect().top - document.querySelector("#header").getBoundingClientRect().bottom,
          cards: [...document.querySelectorAll("#grid a.card")].map((a) => a.getAttribute("href")).sort().join() };
      });
      const id = `products/${c.id}/ @${w}x${h}`;
      if (r.overflow > 0) problems.push(`${id}: horizontal scroll (${r.overflow}px)`);
      if (r.h1 !== 1) problems.push(`${id}: ${r.h1} h1`);
      if (!r.img || !r.src.endsWith(`category-${c.id}-${w <= 860 ? "mobile" : "desktop"}.webp`)) problems.push(`${id}: banner problem (${r.src})`);
      if (r.crumbs < 0) problems.push(`${id}: banner text under the header`);
      if (r.cards !== want) problems.push(`${id}: shows ${r.cards}, expected ${want}`);
      for (const e of new Set(errs)) problems.push(`${id}: ${e}`);
    }
  }

  // Products dropdown: opens on hover, stays open when clicked with a mouse, closes with Esc, link opens the category
  if (part === 1) {
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE + "index.html", { waitUntil: "load" });
    await page.waitForSelector("body.ready");
    await new Promise((r) => setTimeout(r, 1500)); // preloader fades out
    const open = () => page.evaluate(() => getComputedStyle(document.querySelector(".drop")).visibility === "visible");
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    if (await open()) problems.push("dropdown: open before use");
    await page.hover(".has-drop .nav-top"); await wait(400);
    if (!(await open())) problems.push("dropdown: does not open on hover");
    await page.click(".drop-btn"); await wait(400);
    if (!(await open())) problems.push("dropdown: closes when the arrow is clicked with a mouse");
    await page.keyboard.press("Escape"); await wait(500);
    if (await open()) problems.push("dropdown: Esc does not close it");
    await page.mouse.move(10, 700); await wait(400);
    await page.focus(".drop-btn"); await page.keyboard.press("Enter"); await wait(400);
    if (!(await open())) problems.push("dropdown: does not open from the keyboard");
    await page.hover(".has-drop .nav-top"); await wait(300);
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click('.drop a[href="products/helmets/"]')]);
    if (!page.url().endsWith("/products/helmets/")) problems.push("dropdown: helmets link went to " + page.url());
    await page.waitForSelector("body.ready"); await wait(500);
    await page.click(".chero-actions .btn-primary"); await wait(1500);
    const y = await page.evaluate(() => document.getElementById("range").getBoundingClientRect().top);
    if (Math.abs(y) > 120) problems.push(`helmets: "View all" stops ${Math.round(y)}px from the products`);
    // phone menu
    await page.setViewport({ width: 390, height: 844 });
    await page.goto(BASE + "index.html", { waitUntil: "load" });
    await page.waitForSelector("body.ready"); await wait(1500);
    await page.click(".burger"); await wait(900);
    await page.click(".m-btn"); await wait(300);
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click('.m-sub a[href="products/body-armour/"]')]);
    if (!page.url().endsWith("/products/body-armour/")) problems.push("phone menu: jackets link went to " + page.url());
  }

  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(BASE + "products/high-cut-tactical-helmet/", { waitUntil: "load" });
  await page.waitForSelector("body.ready");
  await new Promise((r) => setTimeout(r, 1300));
  await page.click('.phero a[href$="#specifications"]');
  await new Promise((r) => setTimeout(r, 2000));
  const top = await page.evaluate(() => document.getElementById("specifications").getBoundingClientRect().top);
  if (Math.abs(top) > 120) problems.push(`View Specifications: section top at ${Math.round(top)}px after click`);
  if (!page.url().endsWith("products/high-cut-tactical-helmet/#specifications")) problems.push(`View Specifications changed URL to ${page.url()}`);

  // Request a Quote preselects the product
  await page.goto(BASE + "products/tactical-plate-carrier/", { waitUntil: "load" });
  const quote = await page.$eval(".phero .btn-primary", (a) => a.href);
  if (!quote.endsWith("contact.html?product=px-c300")) problems.push(`Request a Quote goes to ${quote}`);

  // old URLs redirect
  for (const p of PX_PRODUCTS) {
    await page.goto(BASE + `product.html?id=${p.id}`, { waitUntil: "load" });
    await page.waitForFunction((s) => location.pathname.endsWith(`/products/${s}/`), { timeout: 5000 }, p.slug).catch(() => problems.push(`product.html?id=${p.id} did not redirect`));
  }
  await page.goto(BASE + "product.html?id=nope", { waitUntil: "load" });
  await page.waitForFunction(() => location.pathname.endsWith("/products.html"), { timeout: 5000 }).catch(() => problems.push("product.html with unknown id did not go to products.html"));

  // catalogue + home links point to existing product pages
  errs = [];
  for (const url of ["products.html", "index.html"]) {
    await page.goto(BASE + url, { waitUntil: "load" });
    const links = await page.$$eval('a[href*="products/"]', (as) => [...new Set(as.map((a) => a.href))]);
    for (const l of links) {
      const res = await fetch(l);
      if (!res.ok) problems.push(`${url}: link ${l} → ${res.status}`);
    }
    if (url === "products.html" && links.length !== PX_PRODUCTS.length + PX_CATEGORIES.length) problems.push(`products.html links to ${links.length} product and category pages, expected ${PX_PRODUCTS.length + PX_CATEGORIES.length}`);
  }
  for (const e of new Set(errs)) problems.push(`catalogue/home: ${e}`);

  await b.close();
  server.close();
  if (problems.length) { console.error(problems.join("\n") + `\n\n${problems.length} problem(s).`); process.exit(1); }
  console.log(`OK: ${PX_PRODUCTS.length} product pages × ${SIZES.length} widths, redirects and links.`);
})();
