/* ============================================================
   person.js  —  真人比例人物模型（含行走 / 站立动画）
   ============================================================ */
(function () {
  const T = THREE;
  const HV = (window.HV = window.HV || {});

  const SKIN = [0xe3b598, 0xd9a887, 0xc9926f, 0xefc7ad];
  const HAIR = [0x241b16, 0x1a1512, 0x3a2a1e, 0x4a3626];
  const SHIRT = [0xdedad2, 0x8fa3b0, 0xc9c3b6, 0x5c6b78, 0xb8967a];
  const PANTS = [0x2f3742, 0x3d4249, 0x5b5347, 0x27303c];
  const SHOES = [0x1d1f22, 0x3b2f27, 0x2a2c2f];

  function cap(r, len, mat, scaleZ) {
    const g = new T.Mesh(new T.CapsuleGeometry(r, len, 5, 12), mat);
    g.castShadow = true; g.receiveShadow = true;
    if (scaleZ) g.scale.z = scaleZ;
    return g;
  }

  /**
   * opts: { h:身高, shirt, pants, skin, hair, female, style }
   */
  function createPerson(opts) {
    opts = opts || {};
    const H = opts.h || 1.72;
    const s = H / 1.72;
    const rnd = function (a) { return a[(Math.random() * a.length) | 0]; };

    const skinM = new T.MeshStandardMaterial({ color: opts.skin || rnd(SKIN), roughness: 0.72 });
    const shirtM = new T.MeshStandardMaterial({ color: opts.shirt || rnd(SHIRT), roughness: 0.9 });
    const pantsM = new T.MeshStandardMaterial({ color: opts.pants || rnd(PANTS), roughness: 0.92 });
    const hairM = new T.MeshStandardMaterial({ color: opts.hair || rnd(HAIR), roughness: 0.75 });
    const shoeM = new T.MeshStandardMaterial({ color: opts.shoes || rnd(SHOES), roughness: 0.6 });

    const root = new T.Group();
    const body = new T.Group();
    root.add(body);

    /* ---- 躯干 ---- */
    const torso = new T.Group();
    torso.position.y = 0.95 * s;
    body.add(torso);

    const chest = cap(0.155 * s, 0.22 * s, shirtM, 0.62);
    chest.position.y = 0.30 * s;
    torso.add(chest);
    // 肩
    const sh = new T.Mesh(new T.SphereGeometry(0.085 * s, 10, 8), shirtM);
    sh.position.set(0.155 * s, 0.44 * s, 0);
    sh.scale.set(1, 0.85, 0.9); sh.castShadow = true; torso.add(sh);
    const sh2 = sh.clone(); sh2.position.x = -0.155 * s; torso.add(sh2);
    // 腰带
    const belt = new T.Mesh(new T.CylinderGeometry(0.145 * s, 0.142 * s, 0.06 * s, 14), pantsM);
    belt.position.y = 0.02 * s; torso.add(belt);
    // 颈
    const neck = new T.Mesh(new T.CylinderGeometry(0.043 * s, 0.05 * s, 0.1 * s, 10), skinM);
    neck.position.y = 0.52 * s; neck.castShadow = true; torso.add(neck);

    /* ---- 头 ---- */
    const head = new T.Group();
    head.position.y = 0.65 * s;
    torso.add(head);
    const skull = new T.Mesh(new T.SphereGeometry(0.098 * s, 18, 16), skinM);
    skull.scale.set(0.92, 1.08, 0.98);
    skull.castShadow = true;
    head.add(skull);
    // 下巴/面部
    const jaw = new T.Mesh(new T.SphereGeometry(0.075 * s, 14, 12), skinM);
    jaw.position.set(0, -0.05 * s, 0.012 * s);
    jaw.scale.set(0.86, 0.8, 0.94);
    head.add(jaw);
    // 头发
    const hair = new T.Mesh(new T.SphereGeometry(0.103 * s, 18, 14), hairM);
    hair.scale.set(0.96, 1.02, 1.0);
    hair.position.y = 0.012 * s;
    hair.castShadow = true;
    head.add(hair);
    // 面部（用内凹球体遮出脸部）
    const face = new T.Mesh(new T.SphereGeometry(0.1015 * s, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), skinM);
    face.rotation.x = Math.PI * 0.52;
    face.position.set(0, -0.005 * s, 0.012 * s);
    face.scale.set(0.9, 1.02, 0.99);
    head.add(face);
    if (opts.female) {
      const bun = new T.Mesh(new T.SphereGeometry(0.062 * s, 12, 10), hairM);
      bun.position.set(0, -0.02 * s, -0.105 * s);
      bun.scale.set(1, 1.25, 0.8);
      head.add(bun);
      const strandL = new T.Mesh(new T.CapsuleGeometry(0.032 * s, 0.16 * s, 4, 8), hairM);
      strandL.position.set(-0.088 * s, -0.05 * s, -0.02 * s); head.add(strandL);
      const strandR = strandL.clone(); strandR.position.x = 0.088 * s; head.add(strandR);
    }
    // 眼睛
    const eyeM = new T.MeshStandardMaterial({ color: 0x201a17, roughness: 0.35 });
    [-1, 1].forEach(function (d) {
      const e = new T.Mesh(new T.SphereGeometry(0.0125 * s, 8, 8), eyeM);
      e.position.set(d * 0.036 * s, 0.008 * s, 0.093 * s);
      head.add(e);
      const brow = new T.Mesh(new T.BoxGeometry(0.032 * s, 0.006 * s, 0.008 * s), hairM);
      brow.position.set(d * 0.037 * s, 0.038 * s, 0.09 * s);
      head.add(brow);
    });
    // 鼻
    const nose = new T.Mesh(new T.SphereGeometry(0.015 * s, 8, 8), skinM);
    nose.position.set(0, -0.012 * s, 0.097 * s); nose.scale.set(0.8, 1.1, 1);
    head.add(nose);
    // 耳
    [-1, 1].forEach(function (d) {
      const ear = new T.Mesh(new T.SphereGeometry(0.022 * s, 8, 8), skinM);
      ear.position.set(d * 0.092 * s, 0, 0); ear.scale.set(0.5, 1, 0.8);
      head.add(ear);
    });

    /* ---- 手臂 ---- */
    function makeArm(side) {
      const shoulder = new T.Group();
      shoulder.position.set(side * 0.175 * s, 0.44 * s, 0);
      torso.add(shoulder);
      const upper = cap(0.046 * s, 0.20 * s, shirtM, 0.95);
      upper.position.y = -0.13 * s;
      shoulder.add(upper);
      const elbow = new T.Group();
      elbow.position.y = -0.27 * s;
      shoulder.add(elbow);
      const fore = cap(0.038 * s, 0.19 * s, skinM, 0.95);
      fore.position.y = -0.115 * s;
      elbow.add(fore);
      const hand = new T.Mesh(new T.SphereGeometry(0.042 * s, 10, 8), skinM);
      hand.position.y = -0.245 * s;
      hand.scale.set(0.8, 1.15, 0.6);
      hand.castShadow = true;
      elbow.add(hand);
      return { shoulder: shoulder, elbow: elbow };
    }
    const armL = makeArm(1), armR = makeArm(-1);

    /* ---- 腿 ---- */
    function makeLeg(side) {
      // 与躯干同属 body，髋高等于腿长之和，鞋底落在根节点的地面上。
      const hip = new T.Group();
      hip.position.set(side * 0.078 * s, 0.86 * s, 0);
      body.add(hip);
      const thigh = cap(0.076 * s, 0.30 * s, pantsM, 0.95);
      thigh.position.y = -0.21 * s;
      hip.add(thigh);
      const knee = new T.Group();
      knee.position.y = -0.42 * s;
      hip.add(knee);
      const calf = cap(0.054 * s, 0.31 * s, pantsM, 0.95);
      calf.position.y = -0.20 * s;
      knee.add(calf);
      // 鞋
      const shoe = new T.Group();
      shoe.position.y = -0.44 * s;
      knee.add(shoe);
      const sole = new T.Mesh(new T.BoxGeometry(0.098 * s, 0.05 * s, 0.235 * s), shoeM);
      sole.position.set(0, 0.025 * s, 0.035 * s);
      sole.castShadow = true;
      shoe.add(sole);
      const toe = new T.Mesh(new T.SphereGeometry(0.05 * s, 10, 8), shoeM);
      toe.position.set(0, 0.045 * s, 0.115 * s);
      toe.scale.set(0.95, 0.62, 0.9);
      shoe.add(toe);
      return { hip: hip, knee: knee, shoe: shoe };
    }
    const legL = makeLeg(1), legR = makeLeg(-1);

    // 用支撑腿的垂直投影控制骨盆高度，鞋底跟随地面。
    function reach(leg) {
      const a = leg.hip.rotation.x, b = a + leg.knee.rotation.x;
      leg.shoe.rotation.x = -b;
      return 0.42 * Math.cos(a) + 0.44 * Math.cos(b);
    }

    /* ---- 状态 ---- */
    const st = {
      t: Math.random() * 10,
      style: opts.style || 'idle',
      speed: 0,
      path: null,
      seg: 0,
      face: 0,
      targetFace: 0,
      bob: 0
    };

    const api = {
      root: root,
      height: H,
      state: st,
      setPose: function (style) { st.style = style; },
      walkTo: function (points, speed, onDone) {
        // 支持 [x,z] 或 [x,y,z]
        st.path = points.map(function (p) {
          return p.length === 2 ? new T.Vector3(p[0], 0, p[1]) : new T.Vector3(p[0], p[1], p[2]);
        });
        st.seg = 0;
        st.speed = speed || 1.1;
        st.onDone = onDone;
        st.style = 'walk';
        root.position.copy(st.path[0]);
      },
      stop: function () { st.path = null; st.style = 'idle'; st.speed = 0; },
      place: function (x, y, z, face) {
        root.position.set(x, y, z);
        if (face !== undefined) { st.face = st.targetFace = face; root.rotation.y = face; }
      },
      update: function (dt) {
        st.t += dt;
        let walking = false;

        if (st.path) {
          const b = st.path[st.seg + 1];
          if (!b) { st.path = null; st.style = 'idle'; if (st.onDone) { var cb = st.onDone; st.onDone = null; cb(); } }
          else {
            const d = new T.Vector3().subVectors(b, root.position);
            const len = d.length();
            const step = st.speed * dt;
            if (len <= step) {
              root.position.copy(b);
              st.seg++;
            } else {
              d.normalize();
              root.position.addScaledVector(d, step);
              st.targetFace = Math.atan2(d.x, d.z);
            }
            walking = true;
          }
        }

        if (walking) {
          st.style = 'walk';
        }

        // 朝向平滑
        let diff = st.targetFace - st.face;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        st.face += diff * Math.min(1, dt * 9);
        root.rotation.y = st.face;

        const t = st.t;
        if (st.style === 'walk') {
          const sp = 1.0;
          const ph = t * 6.4 * sp;
          const amp = 0.42;
          legL.hip.rotation.x = Math.sin(ph) * amp;
          legR.hip.rotation.x = -Math.sin(ph) * amp;
          legL.knee.rotation.x = Math.max(0, -Math.sin(ph - 0.7)) * 0.75;
          legR.knee.rotation.x = Math.max(0, Math.sin(ph - 0.7)) * 0.75;
          armL.shoulder.rotation.x = -Math.sin(ph) * 0.34;
          armR.shoulder.rotation.x = Math.sin(ph) * 0.34;
          armL.shoulder.rotation.z = 0.06;
          armR.shoulder.rotation.z = -0.06;
          armL.elbow.rotation.x = -0.25 - Math.max(0, Math.sin(ph)) * 0.25;
          armR.elbow.rotation.x = -0.25 - Math.max(0, -Math.sin(ph)) * 0.25;
          body.position.y = (Math.max(reach(legL), reach(legR)) - 0.86) * s;
          torso.rotation.y = Math.sin(ph) * 0.05;
          torso.rotation.z = Math.sin(ph) * 0.02;
        } else {
          // 站立：呼吸 + 微动
          const br = Math.sin(t * 1.6);
          legL.hip.rotation.x *= 0.9; legR.hip.rotation.x *= 0.9;
          legL.knee.rotation.x *= 0.9; legR.knee.rotation.x *= 0.9;
          legL.shoe.rotation.x *= 0.9; legR.shoe.rotation.x *= 0.9;
          armL.shoulder.rotation.x = 0.03 + br * 0.02;
          armR.shoulder.rotation.x = -0.03 - br * 0.02;
          armL.shoulder.rotation.z = 0.09;
          armR.shoulder.rotation.z = -0.09;
          armL.elbow.rotation.x = -0.18 + br * 0.03;
          armR.elbow.rotation.x = -0.18 - br * 0.03;
          body.position.y = 0;
          torso.position.y = (0.95 + br * 0.004) * s;
          torso.rotation.y = Math.sin(t * 0.5) * 0.03;
        }
      }
    };

    // 人物使用随位置更新的接触阴影，不写入静态日照缓存。
    root.traverse(function (o) { if (o.isMesh) o.castShadow = false; });
    return api;
  }

  HV.createPerson = createPerson;
})();
