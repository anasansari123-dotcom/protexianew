/* =========================================================
   PROTEXIA — per-product ballistic test (3D, slow motion)
   PXLab.mount(sectionEl, product): fills the section and runs the test loop.
   Helmets are shot on a headform; vests and plates on a torso; shields held by an operator.
   ========================================================= */
(function () {
  const T = THREE, V = (x, y, z) => new T.Vector3(x, y, z);

  // highest rated level of the product ("III / IV" -> IV), and its reference threat
  function threatFor(p) {
    const lv = String(p.level || "");
    const key = /\bIV\b/.test(lv) ? "IV" : /\bIII\b/.test(lv.replace("IIIA", "")) ? "III" : "IIIA";
    const first = (PX_THREATS[key] || [])[0] || "";
    const m = first.match(/^(.*?)\s*·.*?@\s*(\d+)\s*m\/s/);
    return { level: key, round: m ? m[1] : "Test round", v: m ? +m[2] : 436 };
  }

  function kindOf(p) {
    const s = p.model, o = s.opts || {};
    if (s.type === "helmet") return "helmet";
    if (s.type === "shield") return "shield";
    if (s.type === "panel" && o.kind === "vehicle") return "vehicle";
    if (s.type === "panel") return o.kind === "soft" ? "soft" : "plate";
    return o.concealable ? "soft" : "plate"; // carriers and tactical vests are rated with their plates
  }

  const LAYERS = {
    helmet: [["#4b5528", "Anti-IR matte coating", "Protects the shell and lowers visibility"], ["#e3e1da", "Composite shell", "Catches and flattens the bullet"], ["#4a5a33", "Impact liner", "Absorbs the blunt force of the hit"], ["#30343b", "Comfort pads", "Keep a safe gap between shell and head"]],
    soft: [["#3a3d36", "Carrier fabric", "Holds the ballistic pack in place"], ["#c9a641", "Aramid layers", "Catch the round and spread its energy"], ["#e3e1da", "UD-PE layers", "Absorb what is left of the energy"], ["#4a5a33", "Trauma liner", "Reduces blunt force on the body"]],
    plate: [["#30343b", "Ceramic strike face", "Breaks up and blunts the projectile"], ["#c9a641", "Aramid spall layer", "Catches ceramic fragments"], ["#e3e1da", "UHMWPE backer", "Absorbs the remaining energy"], ["#4a5a33", "Trauma pad", "Reduces blunt-force injury"]],
    shield: [["#2a2c2e", "Strike-face coating", "Seals the face and limits spall"], ["#30343b", "Ballistic core", "Stops the round across the whole face"], ["#e3e1da", "UHMWPE backer", "Absorbs the remaining energy"], ["#4a5a33", "Handle and arm brace", "Spread the recoil into the operator's arm"]],
    vehicle: [["#30343b", "Ceramic tiles", "Break up armour-piercing cores"], ["#e3e1da", "PE / composite backer", "Absorbs the remaining energy"], ["#6c6f73", "Steel mounting frame", "Bolts to the vehicle structure"], ["#4a5a33", "Spall liner", "Keeps fragments out of the cabin"]]
  };
  const COPY = {
    helmet: (t) => `Helmets are tested on a headform, the same way an approved test lab does it. A ${t.round} round hits the shell at ${t.v} m/s. The composite layers stretch, spread the energy across the shell and catch the bullet, so it never reaches the head.`,
    soft: (t) => `Soft armour is tested worn on the torso. A ${t.round} round hits at ${t.v} m/s. The fibre layers catch it, flatten it and spread the force over a wide area, so it never reaches the body.`,
    plate: (t) => `Hard armour is tested on the torso at its highest rating. A ${t.round} round reaches the plate at ${t.v} m/s. The strike face breaks up the core and the backer absorbs what is left, so nothing reaches the wearer.`,
    shield: (t) => `The shield is tested in the operator's hands. A ${t.round} round hits the face at ${t.v} m/s. The core stops it and the arm brace spreads the recoil, so the operator stays covered and on their feet.`,
    vehicle: (t) => `Vehicle panels are tested on their mounting frame. A ${t.round} round hits the tile face at ${t.v} m/s. The ceramic breaks up the core and the backer catches the fragments before they reach the cabin.`
  };
  const SAFE = { helmet: "head safe", soft: "wearer safe", plate: "wearer safe", shield: "operator safe", vehicle: "cabin safe" };
  const RIG = { helmet: "Headform test", soft: "Torso test", plate: "Torso test", shield: "Operator test", vehicle: "Panel test" };

  function mount(sec, p) {
    if (!p.model) return false;
    const kind = kindOf(p), th = threatFor(p);
    const bfdSpec = Object.entries(p.specs || {}).find(([k]) => /back-face/i.test(k));
    const bfd = bfdSpec ? bfdSpec[1] : kind === "shield" || kind === "vehicle" ? null : "< 44 mm";
    const layers = LAYERS[kind];

    sec.innerHTML = `
    <div class="container impact">
      <div>
        <span class="eyebrow">Ballistic test · ${p.code}</span>
        <h2 class="h2">Watch it stop a round.</h2>
        <p class="lead" style="margin-top:22px">${COPY[kind](th)}</p>
        <div class="layers-list">
          ${layers.map(([c, h, d], i) => `<div class="layer-row"><i class="sw" style="background:${c}"></i><div><h4>${h}</h4><p>${d}</p></div><span>0${i + 1}</span></div>`).join("")}
        </div>
      </div>
      <div class="lab">
        <div class="lab-bar">
          <span class="mono lab-title">[ ${RIG[kind]} · NIJ Level ${th.level} ]</span>
          <span class="chip"><span class="dot" style="background:#ff4d5e;box-shadow:0 0 10px #ff4d5e"></span>Slow motion</span>
        </div>
        <div class="impact-canvas">
          <div class="lab-pane">
            <div class="viewer"></div>
            <div class="lab-hud"><span>${th.round} · ${th.v} m/s</span><span class="ph">Target acquired</span></div>
            <div class="impact-readout">
              <div>Velocity<b class="r-v">${th.v} m/s</b></div>
              <div>Penetration<b class="r-p">—</b></div>
              <div>${bfd ? "Back-face def." : "Rated"}<b class="r-b">${bfd ? "—" : "Level " + th.level}</b></div>
              <div class="ok">Status<b class="r-s">ARMED</b></div>
            </div>
          </div>
        </div>
        <p class="lab-note">Simulation for illustration. Certified test reports are supplied with each tender.</p>
      </div>
    </div>`;
    const q = (s) => sec.querySelector(s);
    const rows = sec.querySelectorAll(".layer-row");

    const v = new PXViewer.Viewer(q(".viewer"), { autoRotate: false, camZ: 7.6, camY: 0.9, fov: 32 });
    v.target.set(0, 0.2, 0);
    const spec = Object.assign({}, p.model, { color: p.colors[0] });

    // rig: the product on its test form, fitted so it stands on the floor
    let holder, prod;
    if (kind === "helmet") {
      holder = PX3D.build(spec);
      const g = holder.userData.inner.children[0];
      const harness = g.getObjectByName("harness");
      if (harness) harness.visible = false;
      g.add(PX3D.buildHeadform());
      prod = g.children[0];
    } else if (PX3D.canWear(spec)) {
      holder = PX3D.buildOnBody(spec, p);
      prod = holder.userData.product;
    } else {
      holder = PX3D.build(spec);
      prod = holder;
    }
    const rig = new T.Group();
    rig.add(holder);
    let box = new T.Box3().setFromObject(rig);
    holder.scale.multiplyScalar((kind === "shield" ? 3.3 : 2.9) / box.getSize(V()).y);
    box = new T.Box3().setFromObject(rig);
    const c0 = box.getCenter(V());
    holder.position.x -= c0.x;
    holder.position.z -= c0.z;
    holder.position.y += -1.2 - box.min.y;
    // helmets are shot on the side; everything else on the front, turned toward the shooter
    rig.rotation.y = kind === "helmet" ? 0.75 : -0.45;
    v.pivot.add(rig);
    v.current = rig;

    // find the exact impact point with a ray
    v.scene.updateMatrixWorld(true);
    const pb = new T.Box3().setFromObject(prod);
    const ps = pb.getSize(V());
    const lift = { helmet: 0.18, soft: 0.1, plate: 0.12, shield: 0.06, vehicle: 0.05 }[kind];
    const target = pb.getCenter(V()).add(V(0, ps.y * lift, 0));
    const startW = target.clone().add(kind === "helmet" ? V(-7, 0.35, 1.1) : V(-6.2, 0.3, 3.4));
    const dirW = target.clone().sub(startW).normalize();
    const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
    const hit = new T.Raycaster(startW, dirW).intersectObject(prod, true).find((h) => h.face && shown(h.object));
    if (!hit) return false;
    const P = v.pivot.worldToLocal(hit.point.clone());
    const N = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
    if (N.dot(dirW) > 0) N.negate();
    const S0 = v.pivot.worldToLocal(startW.clone());
    const dir = P.clone().sub(S0).normalize();
    const dist = P.distanceTo(S0);
    const qN = new T.Quaternion().setFromUnitVectors(V(0, 0, 1), N);
    const fx = new T.Group();
    v.pivot.add(fx);

    // textures
    function tex(draw, w = 128, h = 128) {
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      draw(c.getContext("2d"), w, h);
      const t = new T.CanvasTexture(c);
      t.encoding = T.sRGBEncoding;
      return t;
    }
    const radial = (stops) => tex((x) => {
      const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      stops.forEach(([o, col]) => gr.addColorStop(o, col));
      x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    });
    const glowTex = radial([[0, "rgba(255,255,255,1)"], [0.2, "rgba(255,225,160,0.9)"], [0.5, "rgba(255,140,50,0.35)"], [1, "rgba(255,100,30,0)"]]);
    const energyTex = radial([[0, "rgba(170,225,120,0.9)"], [0.45, "rgba(130,190,80,0.35)"], [1, "rgba(90,150,50,0)"]]);
    const dentTex = tex((x) => {
      const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, "rgba(12,12,10,0.95)"); gr.addColorStop(0.22, "rgba(30,30,26,0.75)");
      gr.addColorStop(0.55, "rgba(40,40,34,0.25)"); gr.addColorStop(1, "rgba(40,40,34,0)");
      x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
      x.strokeStyle = "rgba(15,15,12,0.55)"; x.lineWidth = 1.2;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3, r = 22 + Math.random() * 30;
        x.beginPath(); x.moveTo(64 + Math.cos(a) * 10, 64 + Math.sin(a) * 10);
        x.lineTo(64 + Math.cos(a + 0.15) * r, 64 + Math.sin(a + 0.15) * r); x.stroke();
      }
    });
    const trailTex = tex((x, w, h) => {
      const gr = x.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "rgb(205,225,160)"); gr.addColorStop(1, "rgb(0,0,0)");
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
    }, 4, 128);
    const stripeTex = tex((x, w, h) => {
      x.fillStyle = "#000"; x.fillRect(0, 0, w, h);
      x.fillStyle = "#ff3344"; x.fillRect(0, 0, w, h * 0.55);
    }, 4, 32);
    stripeTex.wrapS = stripeTex.wrapT = T.RepeatWrapping;
    stripeTex.repeat.set(1, dist * 5);
    const add = (o) => Object.assign(o, { transparent: true, depthWrite: false, blending: T.AdditiveBlending });

    // laser sight + reticle
    const laser = new T.Mesh(new T.CylinderGeometry(0.007, 0.007, dist, 6, 1, true), new T.MeshBasicMaterial(add({ map: stripeTex, color: 0xff3344 })));
    laser.position.copy(S0).add(P).multiplyScalar(0.5);
    laser.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
    fx.add(laser);
    const reticle = new T.Group();
    const redMat = new T.MeshBasicMaterial(add({ color: 0xff3344, side: T.DoubleSide }));
    reticle.add(new T.Mesh(new T.RingGeometry(0.1, 0.115, 48), redMat));
    reticle.add(new T.Mesh(new T.RingGeometry(0.03, 0.038, 24), redMat));
    [0, Math.PI / 2].forEach((r) => {
      const l = new T.Mesh(new T.PlaneGeometry(0.34, 0.006), redMat);
      l.rotation.z = r;
      reticle.add(l);
    });
    reticle.position.copy(P).addScaledVector(N, 0.03);
    reticle.quaternion.copy(qN);
    fx.add(reticle);

    // bullet (enlarged for legibility; rifle rounds are longer) + motion trail
    const rifle = th.level !== "IIIA";
    const L = rifle ? 0.3 : 0.205;
    const prof = (rifle
      ? [[0, 0], [0.04, 0], [0.042, 0.01], [0.042, 0.15], [0.034, 0.22], [0.018, 0.27], [0.006, 0.295], [0, 0.3]]
      : [[0, 0], [0.042, 0], [0.046, 0.01], [0.046, 0.1], [0.042, 0.14], [0.028, 0.18], [0.01, 0.2], [0, 0.205]]).map(([a, b]) => new T.Vector2(a, b));
    const bGeo = new T.LatheGeometry(prof, 32);
    bGeo.translate(0, -L, 0);
    const bullet = new T.Mesh(bGeo, new T.MeshStandardMaterial({ color: 0xc98b4e, metalness: 0.9, roughness: 0.28, transparent: true }));
    const trail = new T.Mesh(new T.CylinderGeometry(0.03, 0.004, 1.8, 16, 1, true), new T.MeshBasicMaterial(add({ map: trailTex })));
    trail.position.y = -L - 0.9;
    trail.rotation.x = Math.PI;
    bullet.add(trail);
    fx.add(bullet);

    // impact effects
    const flash = new T.Sprite(new T.SpriteMaterial(add({ map: glowTex })));
    flash.position.copy(P).addScaledVector(N, 0.06);
    fx.add(flash);
    const energy = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial(add({ map: energyTex })));
    energy.position.copy(P).addScaledVector(N, 0.02);
    energy.quaternion.copy(qN);
    fx.add(energy);
    const rings = [0, 1, 2].map(() => {
      const r = new T.Mesh(new T.RingGeometry(0.93, 1, 64), new T.MeshBasicMaterial(add({ color: 0xb7e08a, side: T.DoubleSide })));
      r.position.copy(P).addScaledVector(N, 0.02);
      r.quaternion.copy(qN);
      fx.add(r);
      return r;
    });
    const dent = new T.Mesh(new T.CircleGeometry(rifle ? 0.15 : 0.12, 32), new T.MeshBasicMaterial({ map: dentTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
    dent.position.copy(P).addScaledVector(N, 0.006);
    dent.quaternion.copy(qN);
    fx.add(dent);
    const NS = rifle ? 130 : 90, sPos = new Float32Array(NS * 3), sVel = [];
    const refl = dir.clone().sub(N.clone().multiplyScalar(2 * dir.dot(N)));
    for (let i = 0; i < NS; i++) {
      const rnd = V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.6);
      const d = refl.clone().multiplyScalar(0.5).add(N.clone().multiplyScalar(0.7)).add(rnd).normalize();
      if (d.dot(N) < 0.05) d.addScaledVector(N, 0.4).normalize();
      sVel.push(d.multiplyScalar(1.2 + Math.random() * 3.4));
    }
    const sGeo = new T.BufferGeometry();
    sGeo.setAttribute("position", new T.BufferAttribute(sPos, 3));
    const sparks = new T.Points(sGeo, new T.PointsMaterial(add({ map: glowTex, size: 0.07, color: 0xffd08a })));
    fx.add(sparks);
    const fallV = N.clone().multiplyScalar(0.9).add(V(0, 0.9, 0)).addScaledVector(dir, -0.3);
    const spinAxis = V(0, 0, 1).cross(dir).normalize();

    // HUD
    const phase = q(".ph");
    let lastKey = "";
    function hud(ph, ok, vel, pen, b, st) {
      const k = [ph, vel, pen, b, st].join("|");
      if (k === lastKey) return;
      lastKey = k;
      phase.textContent = ph;
      phase.classList.toggle("ok", ok);
      q(".r-v").textContent = vel;
      q(".r-p").textContent = pen;
      if (bfd) q(".r-b").textContent = b;
      q(".r-s").textContent = st;
      q(".r-s").parentElement.className = st === "STOPPED" ? "ok" : "bad";
    }

    // stronger kick for rifle rounds and for the hand-held shield
    const kick = (rifle ? 1.4 : 1) * (kind === "shield" ? 1.5 : kind === "helmet" ? 1 : 0.7);
    const CYCLE = 6.6, T_FIRE = 1.15, T_HIT = 1.8;
    const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
    let visible = true;
    new IntersectionObserver((e) => { visible = e[0].isIntersecting; }).observe(q(".impact-canvas"));
    v.onTick = (time) => {
      if (!visible) return;
      const t = time % CYCLE;
      const ti = t - T_HIT;
      // laser + reticle
      const aim = t < T_FIRE + 0.15;
      laser.visible = reticle.visible = aim;
      if (aim) {
        stripeTex.offset.y = -time * 2;
        const a = Math.min(1, t / 0.4) * (t > T_FIRE ? 1 - (t - T_FIRE) / 0.15 : 1);
        laser.material.opacity = a * (0.55 + 0.25 * Math.sin(time * 30));
        redMat.opacity = a;
        reticle.scale.setScalar(1.6 - ease(t / 0.8) * 0.6);
        reticle.quaternion.copy(qN).multiply(new T.Quaternion().setFromAxisAngle(V(0, 0, 1), time * 0.8));
      }
      // bullet
      bullet.visible = t >= T_FIRE && ti < 3.4;
      if (bullet.visible) {
        if (ti < 0) {
          const u = (t - T_FIRE) / (T_HIT - T_FIRE);
          bullet.position.copy(S0).addScaledVector(dir, dist * u);
          bullet.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
          bullet.scale.set(1, 1, 1);
          trail.visible = true;
          bullet.material.opacity = 1;
        } else {
          trail.visible = false;
          const sq = ease(ti / 0.12);
          bullet.scale.set(1 + sq * 0.9, 1 - sq * 0.62, 1 + sq * 0.9);
          if (ti < 0.35) {
            bullet.position.copy(P).addScaledVector(dir, -0.02);
            bullet.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
          } else {
            const tt = ti - 0.35;
            bullet.position.copy(P).addScaledVector(N, 0.05).addScaledVector(fallV, tt).add(V(0, -2.6 * tt * tt, 0));
            bullet.quaternion.setFromUnitVectors(V(0, 1, 0), dir).premultiply(new T.Quaternion().setFromAxisAngle(spinAxis, tt * 9));
          }
          bullet.material.opacity = ti > 2.6 ? Math.max(0, 1 - (ti - 2.6) / 0.6) : 1;
        }
      }
      // flash, energy, rings, sparks
      flash.visible = ti >= 0 && ti < 0.3;
      if (flash.visible) { const k = Math.sin((ti / 0.3) * Math.PI); flash.scale.setScalar((0.2 + k * 1.1) * (rifle ? 1.3 : 1)); flash.material.opacity = k; }
      energy.visible = ti >= 0 && ti < 1.2;
      if (energy.visible) { energy.scale.setScalar(0.1 + ease(ti / 0.9) * 1.1); energy.material.opacity = 1 - ti / 1.2; }
      rings.forEach((r, i) => {
        const k = ti - i * 0.14;
        r.visible = k > 0 && k < 0.9;
        if (r.visible) { r.scale.setScalar(0.05 + ease(k / 0.9) * 0.55); r.material.opacity = (1 - k / 0.9) * 0.9; }
      });
      sparks.visible = ti >= 0 && ti < 1.3;
      if (sparks.visible) {
        for (let i = 0; i < NS; i++) {
          const s = sVel[i];
          sPos[i * 3] = P.x + s.x * ti;
          sPos[i * 3 + 1] = P.y + s.y * ti - 4.5 * ti * ti;
          sPos[i * 3 + 2] = P.z + s.z * ti;
        }
        sGeo.attributes.position.needsUpdate = true;
        sparks.material.opacity = 1 - ti / 1.3;
      }
      // scuff mark (no penetration)
      dent.visible = ti >= 0;
      if (dent.visible) {
        dent.scale.setScalar(ease(ti / 0.15));
        dent.material.opacity = t > CYCLE - 0.6 ? (CYCLE - t) / 0.6 : 1;
      }
      // rig jolt (damped spring) and camera punch
      const j = ti > 0 ? Math.exp(-ti * 5) * Math.sin(ti * 26) * kick : 0;
      rig.position.set(dir.x * j * 0.05, 0, dir.z * j * 0.05);
      rig.rotation.z = -dir.x * j * 0.035;
      v.zoom = 1 - (ti > 0 ? Math.exp(-ti * 2.5) * 0.06 : 0);

      // readouts
      if (t < T_FIRE) hud("Target acquired", false, th.v + " m/s", "—", "—", "ARMED");
      else if (ti < 0) hud("Round inbound", false, th.v + " m/s", "—", "—", "INBOUND");
      else {
        const vel = Math.round(th.v * (1 - ease(ti / 0.12)));
        hud(ti < 0.3 ? "Impact" : "Round stopped · " + SAFE[kind], ti >= 0.3, vel + " m/s", ti > 0.4 ? "NONE" : "—", ti > 0.9 ? bfd : "—", ti < 0.3 ? "IMPACT" : "STOPPED");
      }
      const active = ti >= 0 && ti < 1.6 ? Math.min(3, Math.floor(ti / 0.3)) : -1;
      rows.forEach((r, i) => r.classList.toggle("on", i === active));
    };
    return true;
  }

  window.PXLab = { mount, threatFor };
})();
