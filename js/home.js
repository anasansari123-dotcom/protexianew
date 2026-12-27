/* =========================================================
   PROTEXIA — home page
   ========================================================= */
(function () {
  const $ = PX_$;
  const byId = (id) => PX_PRODUCTS.find((p) => p.id === id);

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

  /* ---------- featured ---------- */
  const feat = ["px-h200", "px-c300", "px-s400", "px-j100"].map(byId); // products with real photos
  $("#featured").innerHTML = feat.map(PX_card).join("");
  $("#featured").querySelectorAll(".card").forEach((c, i) => { c.setAttribute("data-reveal", ""); c.style.setProperty("--d", (i % 4) * 0.08 + "s"); });
  PX_tilt($("#featured"));
  document.addEventListener("px:ready", () => setTimeout(() => PX_fillSnaps($("#featured")), 200));
})();
