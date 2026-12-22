/* =========================================================
   PROTEXIA — home page
   ========================================================= */
(function () {
  const $ = PX_$;
  const byId = (id) => PX_PRODUCTS.find((p) => p.id === id);

  /* ---------- film hero: chapter rail synced to the reel ---------- */
  const film = $("#heroFilm");
  const chaps = [...document.querySelectorAll("#heroChapters .chap")];
  const starts = chaps.map((c) => +c.dataset.t);
  const toggle = $("#heroToggle");
  if (film) {
    if (PX_reduced) { film.removeAttribute("autoplay"); film.pause(); toggle.classList.add("paused"); }
    let raf = 0;
    const tick = () => {
      const t = film.currentTime, dur = film.duration || 31;
      chaps.forEach((c, i) => {
        const a = starts[i], b = i + 1 < starts.length ? starts[i + 1] : dur;
        const p = Math.max(0, Math.min(1, (t - a) / (b - a)));
        c.style.setProperty("--p", p.toFixed(3));
        c.classList.toggle("on", t >= a && t < b);
      });
      raf = requestAnimationFrame(tick);
    };
    film.addEventListener("play", () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); toggle.classList.remove("paused"); });
    film.addEventListener("pause", () => { cancelAnimationFrame(raf); toggle.classList.add("paused"); });
    tick();
    $("#heroChapters").addEventListener("click", (e) => {
      const c = e.target.closest(".chap");
      if (c) { film.currentTime = +c.dataset.t + 0.05; if (film.paused) film.play().catch(() => {}); return; }
      if (e.target.closest("#heroToggle")) film.paused ? film.play().catch(() => {}) : film.pause();
    });
    // save battery: pause the reel when the hero is off screen
    new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) { film.dataset.wasPlaying = film.paused ? "" : "1"; film.pause(); }
      else if (film.dataset.wasPlaying === "1") film.play().catch(() => {});
    }), { threshold: 0.05 }).observe(film);
  }

  /* ---------- mission: words light up with scroll ---------- */
  const mt = $("#missionText");
  if (mt) {
    mt.innerHTML = mt.textContent.split(" ").map((w) => `<span class="mw">${w}</span>`).join(" ");
    const words = [...mt.querySelectorAll(".mw")];
    let q = false;
    const lite = () => {
      q = false;
      const r = mt.getBoundingClientRect();
      const k = Math.max(0, Math.min(1, (innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.45)));
      const n = Math.round(k * words.length);
      words.forEach((w, i) => w.classList.toggle("lit", i < n));
    };
    window.addEventListener("scroll", () => { if (!q) { q = true; requestAnimationFrame(lite); } }, { passive: true });
    lite();
  }

  /* ---------- lightweight: comparison bars ---------- */
  const kg = (n) => (n >= 10 ? n.toFixed(0) : n.toFixed(2).replace(/0$/, "")) + " kg";
  const pctLess = (p) => Math.round((1 - p.wkg / p.compare.kg) * 100);
  $("#wcmp").innerHTML = ["px-h200", "px-j200", "px-p100", "px-p200", "px-s100"].map(byId).map((p) => {
    const w = (p.wkg / p.compare.kg) * 100;
    return `<div>
      <div class="wrow-head"><b>${p.name}</b><span class="save">−${pctLess(p)}% WEIGHT</span></div>
      <div class="wbar ours"><div class="track"><i style="--w:${w.toFixed(1)}%"></i></div><span>${kg(p.wkg)}</span></div>
      <div class="wbar conv" title="${p.compare.name}"><div class="track"><i style="--w:100%"></i></div><span>${kg(p.compare.kg)}</span></div>
    </div>`;
  }).join("");

  /* ---------- lightweight: soldier load calculator ---------- */
  const tick = '<svg viewBox="0 0 24 24" fill="none" stroke-width="3"><path d="M5 12l5 5L20 7"/></svg>';
  const kit = PX_LIGHT.kit.map((k) => Object.assign({}, k, { p: byId(k.ref) }));
  $("#calcItems").innerHTML = kit.map((k, i) => `
    <label class="kit ${k.on ? "on" : ""}" data-i="${i}">
      <input type="checkbox" ${k.on ? "checked" : ""}>
      <span class="box">${tick}</span>
      <span><b>${k.name}</b><small>${k.p.code}${k.qty > 1 ? " × " + k.qty : ""} · vs ${k.p.compare.name[0].toLowerCase() + k.p.compare.name.slice(1)}</small></span>
      <span class="kg">${(k.p.wkg * k.qty).toFixed(2)} kg<br><span style="color:var(--dim)">${(k.p.compare.kg * k.qty).toFixed(2)} kg</span></span>
    </label>`).join("");
  const range = $("#unitRange");
  const shown = { ours: 0, conv: 0, save: 0, pct: 0, unit: 0 };
  let target = Object.assign({}, shown), animId = 0;
  function calc() {
    let ours = 0, conv = 0;
    kit.forEach((k) => { if (k.on) { ours += k.p.wkg * k.qty; conv += k.p.compare.kg * k.qty; } });
    const n = +range.value, save = conv - ours;
    range.style.setProperty("--p", ((n - range.min) / (range.max - range.min)) * 100 + "%");
    $("#unitN").textContent = n.toLocaleString("en-US");
    target = { ours, conv, save, pct: conv ? (save / conv) * 100 : 0, unit: save * n };
    const bottles = Math.round(save);
    $("#cNote").textContent = save > 0
      ? `Each soldier carries ${save.toFixed(1)} kg less, about the weight of ${bottles} one-litre water bottle${bottles === 1 ? "" : "s"}.`
      : "Select at least one item.";
    cancelAnimationFrame(animId);
    const from = Object.assign({}, shown), t0 = performance.now();
    const step = () => {
      const k0 = Math.min(1, (performance.now() - t0) / 600), e = 1 - Math.pow(1 - k0, 3);
      for (const k in target) shown[k] = from[k] + (target[k] - from[k]) * e;
      const done = k0 >= 1;
      $("#cOurs").textContent = shown.ours.toFixed(2);
      $("#cConv").textContent = shown.conv.toFixed(2);
      $("#cSave").textContent = shown.save.toFixed(2);
      $("#cPct").textContent = Math.round(shown.pct);
      const t = shown.unit >= 1000;
      $("#cUnit").textContent = t ? (shown.unit / 1000).toFixed(shown.unit >= 100000 ? 0 : 1) : Math.round(shown.unit).toLocaleString("en-US");
      $("#cUnitU").textContent = t ? "tonnes" : "kg";
      if (!done) animId = requestAnimationFrame(step);
    };
    step();
  }
  $("#calcItems").addEventListener("change", (e) => {
    const lab = e.target.closest(".kit");
    const k = kit[+lab.dataset.i];
    k.on = e.target.checked;
    lab.classList.toggle("on", k.on);
    calc();
  });
  range.addEventListener("input", calc);
  calc();

  /* ---------- featured ---------- */
  const feat = ["px-h200", "px-c300", "px-s400", "px-j100"].map(byId); // products with real photos
  $("#featured").innerHTML = feat.map(PX_card).join("");
  $("#featured").querySelectorAll(".card").forEach((c, i) => { c.setAttribute("data-reveal", ""); c.style.setProperty("--d", (i % 4) * 0.08 + "s"); });
  PX_tilt($("#featured"));
  document.addEventListener("px:ready", () => setTimeout(() => PX_fillSnaps($("#featured")), 200));

  /* ---------- foldable container: pinned film driven by scroll ---------- */
  const fcSec = $(".fc-scroll"), fcv = $("#fcVideo");
  if (fcSec && fcv) {
    if (PX_reduced) {
      // no scroll effect: a normal section with the film looping
      fcSec.classList.add("static", "s-intro", "s-1", "s-2");
      fcv.loop = true; fcv.autoplay = true;
      new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? fcv.play().catch(() => {}) : fcv.pause())), { threshold: 0.2 }).observe(fcv);
    } else {
      const bar = $("#fcTime");
      const clamp = (v) => Math.max(0, Math.min(1, v));
      const fmt = (t) => "00:" + String(Math.floor(t)).padStart(2, "0");
      let target = 0, shown = 0, running = false, active = false, lastStep = "";
      fcv.pause();
      // progress through the section: 0 when it reaches the top, 1 when it is about to leave
      const progress = () => {
        const r = fcSec.getBoundingClientRect();
        return clamp(-r.top / (r.height - innerHeight));
      };
      const step = () => {
        const p = progress();
        // frame opens to full screen over the first 12%
        fcSec.style.setProperty("--open", clamp((p + 0.02) / 0.14).toFixed(3));
        fcSec.style.setProperty("--p", p.toFixed(4));
        // text appears in three steps
        const s = p < 0.06 ? "s-none" : p < 0.42 ? "s-intro" : p < 0.72 ? "s-1" : "s-2";
        if (s !== lastStep) { fcSec.classList.remove("s-none", "s-intro", "s-1", "s-2"); fcSec.classList.add(s); lastStep = s; }
        // film scrubs with scroll (eased so it glides rather than jumps)
        const dur = fcv.duration || 10;
        target = clamp((p - 0.04) / 0.9) * (dur - 0.05);
        shown += (target - shown) * 0.18;
        if (Math.abs(target - shown) < 0.004) shown = target;
        if (!fcv.seeking && Math.abs(fcv.currentTime - shown) > 1 / 48) fcv.currentTime = shown;
        bar.textContent = `${fmt(shown)} / ${fmt(dur)}`;
        if (active || Math.abs(target - shown) > 0.004) requestAnimationFrame(step);
        else running = false;
      };
      const kick = () => { if (!running) { running = true; requestAnimationFrame(step); } };
      new IntersectionObserver((es) => es.forEach((e) => { active = e.isIntersecting; if (active) kick(); }), { rootMargin: "100px 0px" }).observe(fcSec);
      window.addEventListener("scroll", kick, { passive: true });
      fcv.addEventListener("loadedmetadata", kick);
      kick();
    }
  }
})();
