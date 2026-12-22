/* =========================================================
   PROTEXIA — human figure for "On body" views and ballistic tests
   PX3D.buildHuman({ legs })      -> THREE.Group (units: 1 ≈ 0.31 m, same frame as the vest model)
   PX3D.buildOnBody(spec, product) -> normalised holder like PX3D.build, product fitted on the figure
   PX3D.canWear(spec)             -> false for products that are not worn or carried (vehicle panels)
   ========================================================= */
(function () {
  const T = THREE, V = (x, y, z) => new T.Vector3(x, y, z);
  const U = 0.31; // metres per model unit

  const skin = () => new T.MeshPhysicalMaterial({ color: 0x9a7560, roughness: 0.55, metalness: 0, clearcoat: 0.15, clearcoatRoughness: 0.6 });
  const cloth = (c) => new T.MeshStandardMaterial({ color: c, roughness: 0.92, metalness: 0 });
  const mesh = (g, m) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };

  // a limb segment between two points with rounded ends
  function limb(a, b, r0, r1, mat) {
    const g = new T.Group();
    const len = a.distanceTo(b);
    const c = mesh(new T.CylinderGeometry(r1, r0, len, 24, 1, true), mat);
    c.position.copy(a).add(b).multiplyScalar(0.5);
    c.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    g.add(c);
    const s0 = mesh(new T.SphereGeometry(r0, 20, 14), mat); s0.position.copy(a); g.add(s0);
    const s1 = mesh(new T.SphereGeometry(r1, 20, 14), mat); s1.position.copy(b); g.add(s1);
    return g;
  }

  PX3D.buildHuman = function (opts = {}) {
    const g = new T.Group();
    const sk = skin(), shirt = cloth(0x2b2e2b), trousers = cloth(0x2f3129), boots = cloth(0x161616);

    // torso: lathe profile (y, radius), flattened front-to-back
    const prof = [[0, -1.62], [0.5, -1.62], [0.6, -1.45], [0.57, -1.1], [0.55, -0.8], [0.58, -0.4], [0.63, 0.05], [0.66, 0.45], [0.68, 0.78], [0.6, 1.0], [0.42, 1.1], [0.2, 1.14], [0, 1.15]]
      .map(([r, y]) => new T.Vector2(r, y));
    if (opts.short) { // head and shoulders only
      const cut = 0.3;
      prof.splice(0, prof.length, new T.Vector2(0, cut), new T.Vector2(0.65, cut), ...prof.filter((p) => p.y > cut));
    }
    const torso = mesh(new T.LatheGeometry(prof, 48), shirt);
    torso.scale.z = 0.3;
    g.add(torso);
    if (!opts.legs && !opts.short) {
      // flat bust base, like a display bust
      const cap = mesh(new T.CircleGeometry(0.5, 48), shirt);
      cap.rotation.x = Math.PI / 2; cap.scale.y = 0.3; cap.position.y = -1.62;
      g.add(cap);
    }

    // shoulders and arms (relaxed, slightly away from the body)
    [-1, 1].forEach((s) => {
      if (opts.short) return;
      const sh = mesh(new T.SphereGeometry(0.2, 24, 16), shirt);
      sh.position.set(s * 0.7, 0.86, 0); sh.scale.set(1, 1, 0.9);
      g.add(sh);
      const shoulder = V(s * 0.76, 0.84, 0);
      // relaxed arms, or both forearms forward gripping a shield handle
      const elbow = opts.hold ? V(s * 0.84, -0.12, 0.12) : V(s * 0.9, -0.12, 0.02);
      const wrist = opts.hold ? V(s * 0.3, 0.02, 0.5) : V(s * 0.93, -0.98, 0.18);
      g.add(limb(shoulder, elbow, 0.175, 0.135, shirt));
      g.add(limb(elbow, wrist, 0.13, 0.095, sk));
      const hand = mesh(new T.SphereGeometry(0.11, 20, 14), sk);
      hand.scale.set(0.7, 1.15, 0.95);
      hand.position.copy(wrist).add(opts.hold ? V(0, 0, 0.12) : V(0, -0.14, 0.01));
      if (opts.hold) hand.rotation.x = Math.PI / 2;
      g.add(hand);
    });

    // neck + head (the test headform's sculpted face, in skin)
    g.add(limb(V(0, 1.0, -0.02), V(0, 1.36, -0.01), 0.17, 0.15, sk));
    const hf = PX3D.buildHeadform();
    hf.children.slice(3).forEach((c) => hf.remove(c)); // drop its neck, collar and stand
    hf.traverse((o) => { if (o.isMesh) o.material = sk; });
    hf.position.set(0, 0, 0);
    const head = new T.Group();
    head.add(hf);
    head.scale.setScalar(0.3);
    head.position.set(0, 1.54, 0.02);
    g.add(head);
    g.userData.headCenter = head.position.clone();
    g.userData.headScale = 0.3;

    if (opts.legs) {
      [-1, 1].forEach((s) => {
        const hip = V(s * 0.27, -1.5, 0), knee = V(s * 0.29, -2.68, 0.04), ankle = V(s * 0.29, -3.72, 0);
        g.add(limb(hip, knee, 0.22, 0.16, trousers));
        g.add(limb(knee, ankle, 0.155, 0.11, trousers));
        const boot = mesh(new T.BoxGeometry(0.24, 0.16, 0.48), boots);
        boot.position.set(s * 0.29, -3.8, 0.1);
        g.add(boot);
      });
    }
    return g;
  };

  PX3D.canWear = (spec) => !!spec && !(spec.type === "panel" && spec.opts && spec.opts.kind === "vehicle");

  // height of the product in metres, read from "500 × 900 mm"-style specs
  function sizeMM(product, fallback) {
    const s = product && product.specs ? Object.entries(product.specs).find(([k]) => /size|dimension/i.test(k)) : null;
    const m = s && String(s[1]).match(/(\d{2,4})\s*[×x]\s*(\d{2,4})/);
    return m ? [+m[1], +m[2]] : fallback;
  }

  // fit a normalised product holder to a target height (model units) and return it
  function fitHeight(holder, h) {
    const box = new T.Box3().setFromObject(holder);
    holder.scale.multiplyScalar(h / box.getSize(V()).y);
    return holder;
  }

  PX3D.buildOnBody = function (spec, product) {
    const scene = new T.Group();
    let prod, human;
    if (spec.type === "helmet") {
      // helmet frame: head sphere radius 1 at (0, -0.15, 0); scale the figure to match
      const holder = PX3D.build(spec);
      const g = holder.userData.inner.children[0];
      human = PX3D.buildHuman({ short: true });
      const k = 1 / human.userData.headScale;
      human.scale.setScalar(k);
      human.position.copy(V(0, -0.15, 0)).sub(human.userData.headCenter.clone().multiplyScalar(k));
      g.add(human);
      prod = g;
      scene.add(holder);
      // show head and shoulders only
      human.userData.bust = true;
    } else if (spec.type === "vest") {
      const holder = PX3D.build(spec);
      const g = holder.userData.inner;
      human = PX3D.buildHuman();
      g.add(human);
      prod = g;
      scene.add(holder);
    } else if (spec.type === "shield") {
      human = PX3D.buildHuman({ legs: true, hold: true });
      scene.add(human);
      const mobile = spec.opts && spec.opts.mobile;
      const [, hmm] = sizeMM(product, [500, mobile ? 1300 : 950]);
      prod = fitHeight(PX3D.build(spec), (hmm / 1000) / U);
      const b = new T.Box3().setFromObject(prod);
      if (mobile) prod.position.set(0, -3.88 - b.min.y, 1.1);
      else prod.position.set(-0.08, 1.55 - b.max.y, 1.0 - b.min.z + 0.02 - 0.2); // top of the shield at eye level, held at chest
      scene.add(prod);
    } else {
      // armour plate worn on the chest
      human = PX3D.buildHuman();
      scene.add(human);
      const [, hmm] = sizeMM(product, [250, 300]);
      prod = fitHeight(PX3D.build(spec), (hmm / 1000) / U);
      prod.position.set(0, 0.32, 0.3);
      scene.add(prod);
    }

    // normalise like PX3D.build so the viewers frame it the same way
    const holder = new T.Group();
    holder.add(scene);
    const box = new T.Box3().setFromObject(scene);
    const size = box.getSize(V()), center = box.getCenter(V());
    scene.position.sub(center);
    holder.scale.setScalar(2.2 / Math.max(size.x, size.y, size.z));
    holder.userData.spec = spec;
    holder.userData.inner = scene;
    holder.userData.product = prod;
    holder.userData.human = human;
    holder.userData.onBody = true;
    return holder;
  };
})();
