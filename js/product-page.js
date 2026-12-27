/* =========================================================
   PROTEXIA — product page (products/<slug>/index.html)
   The hero, overview text and specifications are static HTML written by
   tools/site/build-products.js. This adds the interactive parts:
   photo / film / 3D / on-body views, ballistic test and related products.
   ========================================================= */
(function () {
  const $ = PX_$;
  const p = PX_PRODUCTS.find((x) => x.id === document.body.dataset.product);
  if (!p) return;

  /* ---------- "View Specifications": smooth scroll, keep focus order ---------- */
  const specs = $("#specifications");
  document.querySelectorAll('a[href$="#specifications"]').forEach((a) => a.addEventListener("click", (e) => {
    if (!specs || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    const y = specs.getBoundingClientRect().top + scrollY - 90;
    if (PX_reduced) window.scrollTo(0, y);
    else if (document.documentElement.classList.contains("px-smooth")) PX_scrollTo(y);
    else window.scrollTo({ top: y, behavior: "smooth" });
    history.replaceState(null, "", a.getAttribute("href").replace(/^.*#/, location.pathname + location.search + "#"));
    specs.setAttribute("tabindex", "-1");
    specs.focus({ preventScroll: true });
  }, true));

  /* ---------- media stage: photos / films, then 3D and "On body" ---------- */
  const stage = $(".pd-stage");
  if (stage) {
    const views = (p.gallery || []).slice();
    if (p.model) views.push({ type: "3d", label: "3D view" });
    if (p.model && PX3D.canWear(p.model)) views.push({ type: "body", label: "On body" });
    const media = $("#pdMedia"), vEl = $("#pdViewer");
    let viewer = null, color = p.colors[0], onBody = false;
    const load = (instant) => {
      const spec = Object.assign({}, p.model, { color });
      viewer.setModel(onBody ? PX3D.buildOnBody(spec, p) : spec, { instant });
      $("#colorName").textContent = PX_COLORS[color].name;
      $("#swatches").querySelectorAll(".swatch").forEach((s) => {
        s.classList.toggle("on", s.dataset.c === color);
        s.setAttribute("aria-pressed", s.dataset.c === color);
      });
    };
    const ensureViewer = () => {
      if (viewer) return;
      viewer = new PXViewer.Viewer(vEl, { interactive: true, zoom: true, camZ: 5.4, camY: 0.35, rotateSpeed: 0.3, particles: true, particleCount: 400 });
      $("#swatches").innerHTML = p.colors.map((c) => `<button class="swatch" data-c="${c}" title="${PX_COLORS[c].name}" aria-label="Colour: ${PX_COLORS[c].name}" style="background:${PX_COLORS[c].hex}"></button>`).join("");
      $("#swatches").addEventListener("click", (e) => {
        const s = e.target.closest(".swatch");
        if (!s || s.dataset.c === color) return;
        color = s.dataset.c;
        load(false);
      });
      $("#btnSpin").addEventListener("click", (e) => {
        viewer.opts.autoRotate = !viewer.opts.autoRotate;
        e.currentTarget.classList.toggle("on", viewer.opts.autoRotate);
        e.currentTarget.setAttribute("aria-pressed", viewer.opts.autoRotate);
      });
      $("#btnReset").addEventListener("click", () => { viewer.rot.x = 0; viewer.rot.y = 0; viewer.rot.vy = 0; viewer.zoom = 1; });
    };
    const show = (i) => {
      const v = views[i], is3d = v.type === "3d" || v.type === "body";
      vEl.hidden = !is3d;
      media.hidden = is3d;
      ["#pdTools", "#pdHint", "#colorName"].forEach((s) => { $(s).hidden = !is3d; });
      if (is3d) {
        media.innerHTML = "";
        const first = !viewer;
        ensureViewer();
        if (first || onBody !== (v.type === "body")) { onBody = v.type === "body"; load(first); viewer.rot.y = onBody ? 0.35 : 0; }
      } else {
        media.className = "pd-media fit-" + (v.fit || "contain");
        media.innerHTML = v.type === "video"
          ? `<video src="${v.src}" ${v.poster ? `poster="${v.poster}"` : ""} ${PX_reduced ? "" : "autoplay"} muted loop playsinline controls preload="metadata" aria-label="${p.name}: ${v.label}"></video>`
          : `<img src="${v.src}" alt="${p.name}: ${v.label}" loading="lazy" decoding="async">`;
      }
      const tabs = $("#pdViews");
      if (tabs) tabs.querySelectorAll("button").forEach((b, k) => { b.classList.toggle("on", k === i); b.setAttribute("aria-selected", k === i); });
    };
    if (views.length > 1) {
      $("#pdViews").innerHTML = views.map((v, i) => `<button type="button" role="tab" data-i="${i}">${v.type === "video" ? "▶ " : ""}${v.label}</button>`).join("");
      $("#pdViews").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) show(+b.dataset.i); });
      $("#pdHint").classList.add("below-views");
    } else $("#pdViews").remove();
    // the 3D viewer and films are heavy: start them when the stage comes near the screen
    if (views.length) {
      const io = new IntersectionObserver((es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        show(0);
      }, { rootMargin: "300px 0px" });
      io.observe(stage);
    } else stage.remove();
  }

  /* ---------- ballistic test for this product only ---------- */
  if (!(p.model && p.level && PXLab.mount($("#pdLab"), p))) $("#pdLab").remove();

  /* ---------- related products ---------- */
  let rel = PX_PRODUCTS.filter((x) => x.category === p.category && x.id !== p.id);
  rel = rel.concat(PX_PRODUCTS.filter((x) => x.category !== p.category)).slice(0, 3);
  const relEl = $("#related");
  if (!rel.length) relEl.closest("section").remove();
  else {
    relEl.innerHTML = rel.map(PX_card).join("");
    relEl.querySelectorAll(".card").forEach((c, i) => { c.setAttribute("data-reveal", ""); c.style.setProperty("--d", i * 0.1 + "s"); });
    PX_tilt(relEl);
    document.addEventListener("px:ready", () => setTimeout(() => PX_fillSnaps(relEl), 300));
  }
})();
