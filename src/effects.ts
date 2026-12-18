/* ============================================================
   effects.ts  —  粒子与流线特效
   ============================================================ */
(function () {
  const T = THREE;
  const HV = (window.HV = window.HV || {});

  function softTex(inner, outer) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, inner);
    g.addColorStop(0.45, outer);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    const t = new T.CanvasTexture(c);
    t.encoding = T.sRGBEncoding;
    return t;
  }
  const TEX_SOFT = softTex('rgba(255,255,255,1)', 'rgba(255,255,255,0.55)');
  const TEX_SMOKE = softTex('rgba(255,255,255,0.9)', 'rgba(255,255,255,0.28)');

  const VS = [
    'attribute float aSize;',
    'attribute float aAlpha;',
    'attribute vec3 aColor;',
    'varying float vAlpha;',
    'varying vec3 vColor;',
    'void main(){',
    '  vAlpha = aAlpha; vColor = aColor;',
    '  vec4 mv = modelViewMatrix * vec4(position,1.0);',
    '  gl_PointSize = aSize * (330.0 / max(1.0, -mv.z));',
    '  gl_Position = projectionMatrix * mv;',
    '}'
  ].join('\n');

  const FS = [
    'uniform sampler2D uMap;',
    'varying float vAlpha;',
    'varying vec3 vColor;',
    'void main(){',
    '  vec4 t = texture2D(uMap, gl_PointCoord);',
    '  if (t.a * vAlpha < 0.01) discard;',
    '  gl_FragColor = vec4(vColor, t.a * vAlpha);',
    '}'
  ].join('\n');

  function pointsMat(map, additive) {
    return new T.ShaderMaterial({
      uniforms: { uMap: { value: map } },
      vertexShader: VS,
      fragmentShader: FS,
      transparent: true,
      depthWrite: false,
      blending: additive ? T.AdditiveBlending : T.NormalBlending
    });
  }

  /* ===========================================================
     粒子系统基类
     =========================================================== */
  function ParticleSystem(n, opts) {
    opts = opts || {};
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n);
    this.data = new Array(n);

    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(this.pos, 3));
    g.setAttribute('aColor', new T.BufferAttribute(this.col, 3));
    g.setAttribute('aSize', new T.BufferAttribute(this.size, 1));
    g.setAttribute('aAlpha', new T.BufferAttribute(this.alpha, 1));
    this.geo = g;
    this.mat = pointsMat(opts.smoke ? TEX_SMOKE : TEX_SOFT, !!opts.additive);
    this.points = new T.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.group = new T.Group();
    this.group.add(this.points);
    this.active = false;
  }
  ParticleSystem.prototype.update = function (dt) {
    const p = this.pos, a = this.alpha, sz = this.size;
    let any = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] > 0) {
        any = true;
        this.life[i] -= dt;
        const i3 = i * 3;
        p[i3] += this.vel[i3] * dt;
        p[i3 + 1] += this.vel[i3 + 1] * dt;
        p[i3 + 2] += this.vel[i3 + 2] * dt;
        this.vel[i3 + 1] += (this.data[i].g || 0) * dt;
        const k = Math.max(0, this.life[i] / this.max[i]);
        a[i] = Math.pow(k, 0.7) * (this.data[i].a0 || 1);
        if (this.data[i].grow) sz[i] += this.data[i].grow * dt;
      } else if (a[i] !== 0) {
        a[i] = 0;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    return any;
  };

  /* ===========================================================
     火灾：火焰 + 烟
     =========================================================== */
  function Fire(scene) {
    const root = new T.Group();
    scene.add(root);

    const flame = new ParticleSystem(220, { additive: true });
    root.add(flame.group);
    const smoke = new ParticleSystem(160, { smoke: true });
    root.add(smoke.group);

    const light = new T.PointLight(0xff7a1e, 0, 9, 2);
    root.add(light);

    // 火源标识环
    const ring = new T.Mesh(
      new T.RingGeometry(0.25, 0.42, 32),
      new T.MeshBasicMaterial({ color: 0xff3b2e, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    root.add(ring);

    let on = false, t = 0, origin = new T.Vector3(), vent = null, acc = 0, acc2 = 0;
    let useVent = false;
    let level = 1;

    // 火警信标
    const beacon = new T.Group();
    const beam = new T.Mesh(
      new T.CylinderGeometry(0.05, 0.05, 2.2, 8, 1, true),
      new T.MeshBasicMaterial({ color: 0xff5a52, transparent: true, opacity: 0, depthWrite: false })
    );
    beam.position.y = -0.9;
    beacon.add(beam);
    const bRing = new T.Mesh(
      new T.RingGeometry(0.18, 0.3, 24),
      new T.MeshBasicMaterial({ color: 0xff5a52, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false })
    );
    bRing.rotation.x = -Math.PI / 2;
    bRing.position.y = 0.02;
    beacon.add(bRing);
    beacon.visible = false;
    root.add(beacon);

    function spawnFlame() {
      for (let i = 0; i < flame.n; i++) {
        if (flame.life[i] <= 0) {
          const i3 = i * 3;
          const r = Math.random() * 0.16;
          const a = Math.random() * Math.PI * 2;
          flame.pos[i3] = origin.x + Math.cos(a) * r;
          flame.pos[i3 + 1] = origin.y + Math.random() * 0.12;
          flame.pos[i3 + 2] = origin.z + Math.sin(a) * r;
          flame.vel[i3] = (Math.random() - 0.5) * 0.35;
          flame.vel[i3 + 1] = 0.9 + Math.random() * 1.1;
          flame.vel[i3 + 2] = (Math.random() - 0.5) * 0.35;
          const c = Math.random();
          flame.col[i3] = 1.0;
          flame.col[i3 + 1] = 0.32 + c * 0.45;
          flame.col[i3 + 2] = 0.05 + c * 0.12;
          flame.size[i] = 0.34 + Math.random() * 0.34;
          flame.max[i] = 0.55 + Math.random() * 0.5;
          flame.life[i] = flame.max[i];
          flame.alpha[i] = 1;
          flame.data[i] = { a0: 0.95, g: 0.6 };
          return;
        }
      }
    }
    function spawnSmoke() {
      for (let i = 0; i < smoke.n; i++) {
        if (smoke.life[i] <= 0) {
          const i3 = i * 3;
          const r = Math.random() * 0.2;
          const a = Math.random() * Math.PI * 2;
          const fromVent = vent && useVent;
          useVent = !useVent;
          if (fromVent) {
            smoke.pos[i3] = vent.x + (Math.random() - 0.3) * 0.3;
            smoke.pos[i3 + 1] = vent.y + Math.random() * 0.3;
            smoke.pos[i3 + 2] = vent.z + (Math.random() - 0.5) * 0.5;
            smoke.vel[i3] = 1.15 + Math.random() * 0.7;
            smoke.vel[i3 + 1] = 0.95 + Math.random() * 0.7;
            smoke.vel[i3 + 2] = (Math.random() - 0.5) * 0.4;
          } else {
            smoke.pos[i3] = origin.x + Math.cos(a) * r;
            smoke.pos[i3 + 1] = origin.y + 0.7 + Math.random() * 0.5;
            smoke.pos[i3 + 2] = origin.z + Math.sin(a) * r;
            smoke.vel[i3] = (Math.random() - 0.5) * 0.25;
            smoke.vel[i3 + 1] = 0.55 + Math.random() * 0.55;
            smoke.vel[i3 + 2] = (Math.random() - 0.5) * 0.25;
          }
          const g2 = (fromVent ? 0.16 : 0.24) + Math.random() * 0.16;
          smoke.col[i3] = g2; smoke.col[i3 + 1] = g2; smoke.col[i3 + 2] = g2 * 1.02;
          smoke.size[i] = fromVent ? 0.9 + Math.random() * 0.8 : 0.5 + Math.random() * 0.4;
          smoke.max[i] = fromVent ? 4.2 + Math.random() * 1.8 : 2.6 + Math.random() * 1.6;
          smoke.life[i] = smoke.max[i];
          smoke.alpha[i] = 0;
          smoke.data[i] = { a0: fromVent ? 0.62 : 0.5, g: fromVent ? 0.05 : 0.12, grow: 0.9 };
          return;
        }
      }
    }

    return {
      group: root,
      light: light,
      start: function (x, y, z, ventPos) {
        origin.set(x, y, z);
        vent = ventPos ? new T.Vector3(ventPos[0], ventPos[1], ventPos[2]) : null;
        ring.position.set(x, 0.02, z);
        on = true; t = 0; level = 1;
        light.position.set(x, y + 0.6, z);
        beacon.position.set(x, 0, z);
        beacon.visible = true;
        beacon.userData.top = y;
      },
      stop: function () {
        on = false;
        beacon.visible = false;
        ring.material.opacity = 0;
        light.intensity = 0;
        for (let i = 0; i < flame.n; i++) { flame.life[i] = 0; flame.alpha[i] = 0; }
        for (let i = 0; i < smoke.n; i++) { smoke.life[i] = 0; smoke.alpha[i] = 0; }
        flame.geo.attributes.aAlpha.needsUpdate = true;
        smoke.geo.attributes.aAlpha.needsUpdate = true;
      },
      origin: origin,
      setLevel: function (k) { level = Math.max(0, Math.min(1, k)); },
      getLevel: function () { return on ? level : 0; },
      update: function (dt) {
        t += dt;
        if (on) {
          acc += dt; acc2 += dt;
          const fStep = level > 0.02 ? 0.02 / level : Infinity;
          const sStep = 0.05 / Math.max(0.25, level);
          while (acc > fStep) { spawnFlame(); acc -= fStep; }
          if (fStep === Infinity) acc = 0;
          while (acc2 > sStep) { spawnSmoke(); acc2 -= sStep; }
          light.intensity = (3.2 + Math.sin(t * 22) * 0.9 + Math.random() * 0.8) * level;
          ring.material.opacity = 0.35 + Math.sin(t * 5) * 0.18;
          ring.scale.setScalar(1 + Math.sin(t * 3) * 0.06);
          beam.material.opacity = 0.10 + Math.sin(t * 4) * 0.05;
          bRing.material.opacity = 0.75 + Math.sin(t * 5) * 0.2;
          bRing.scale.setScalar(1 + (t * 1.6 % 1) * 1.2);
          beacon.position.y = 7.3;
        }
        const a = flame.update(dt);
        const b = smoke.update(dt);
        return on || a || b;
      }
    };
  }

  /* ===========================================================
     雨（雨水回收）
     =========================================================== */
  function Rain(scene, opts) {
    opts = opts || {};
    const n = opts.count || 700;
    const w = (opts.w || 16) + 4, d = opts.d || 14, h = opts.h || 9;
    const pos = new Float32Array(n * 6);
    const vel = new Float32Array(n);
    const colors = new Float32Array(n * 8);
    const cx = opts.x || 0, cz = opts.z || 0, base = opts.y || 0;
    function randXZ() {
      let x = 0, z = 0, guard = 0;
      do {
        x = cx + (Math.random() - 0.5) * w;
        z = cz + (Math.random() - 0.5) * d;
        guard++;
      } while (Math.abs(x) < 6.6 && Math.abs(z) < 5.4 && guard < 12);
      return [x, z];
    }
    for (let i = 0; i < n; i++) {
      const xz = randXZ();
      const x = xz[0], z = xz[1];
      const y = base + Math.random() * h;
      pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = z;
      pos[i * 6 + 3] = x + 0.02; pos[i * 6 + 4] = y - 0.28 - Math.random() * 0.2; pos[i * 6 + 5] = z;
      vel[i] = 7 + Math.random() * 5;
      colors.set([.45, .72, .88, .03, .65, .84, 1, .24 + Math.random() * .34], 8 * i);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.BufferAttribute(colors, 4));
    const mat = new T.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
    if (HV.perf.studio) mat.onBeforeCompile = shader=>{
      shader.uniforms.rainDay = HV.app.skyUniforms.daylight;
      shader.vertexShader = 'uniform float rainDay;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        float depth = -mvPosition.z;
        vColor.a *= (.27+.73*rainDay)*smoothstep(.55,2.9,depth)*(1.-smoothstep(14.,32.,depth));
      `);
    };
    const lines = new T.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.visible = false;   // 默认关闭：off 状态下静态雨丝会变成悬空竖线
    scene.add(lines);
    let on = false;
    const elapsed = {value:0}, amount = {value:0};
    return {
      lines, elapsed, amount,
      set: function (v, rate = 15) {
        on = v;
        lines.visible = v;
        amount.value = v ? rate/30 : 0;
        geo.setDrawRange(0, Math.round(n * Math.min(1, rate / 30)) * 2);
      },
      update: function (dt) {
        if (!on) return;
        elapsed.value += dt;
        const p = geo.attributes.position.array;
        for (let i = 0; i < geo.drawRange.count / 2; i++) {
          const o = i * 6;
          const dy = vel[i] * dt;
          p[o + 1] -= dy; p[o + 4] -= dy;
          if (p[o + 1] < base) {
            const xz = randXZ();
            const x = xz[0], z = xz[1];
            p[o] = x; p[o + 1] = base + h; p[o + 2] = z;
            p[o + 3] = x + 0.02; p[o + 4] = base + h - 0.3; p[o + 5] = z;
          }
        }
        geo.attributes.position.needsUpdate = true;
      }
    };
  }

  /* ===========================================================
     气流（通风）
     =========================================================== */
  function Airflow(scene) {
    const root = new T.Group();
    scene.add(root);
    root.visible = false;
    // 网格和材质常驻，随其他演示对象一同预编译。各支路合成一次线段绘制。
    const lines = new T.LineSegments(new T.BufferGeometry(),
      new T.LineBasicMaterial({ color: 0x63d6f7, transparent: true, opacity: .12, depthWrite: false }));
    const points = new T.Points(new T.BufferGeometry(), pointsMat(TEX_SOFT, true));
    points.frustumCulled = false;
    root.add(lines, points);
    const COUNT = 46;
    let curves = [], data = [], activeRoutes = [], strength = 1;

    function build(list) {
      curves = list.map(function (c) {
        return new T.CatmullRomCurve3(c.map(function (p) { return new T.Vector3(p[0], p[1], p[2]); }));
      });
      const segments = [];
      for (const curve of curves) {
        const path = curve.getPoints(60);
        for (let j = 1; j < path.length; j++) segments.push(path[j-1], path[j]);
      }
      lines.geometry.dispose();
      lines.geometry = new T.BufferGeometry().setFromPoints(segments);

      const n = COUNT * curves.length;
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const sz = new Float32Array(n);
      const al = new Float32Array(n);
      data = [];
      for (let i = 0; i < n; i++) {
        const ci = Math.floor(i / COUNT);
        data.push({ c: ci, t: Math.random(), s: 0.8 + Math.random() * 0.9 });
        sz[i] = 0.16 + Math.random() * 0.1;
        al[i] = 0.8;
        col[i * 3] = 0.55; col[i * 3 + 1] = 0.9; col[i * 3 + 2] = 1.0;
      }
      points.geometry.dispose();
      const geo = points.geometry = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      geo.setAttribute('aColor', new T.BufferAttribute(col, 3));
      geo.setAttribute('aSize', new T.BufferAttribute(sz, 1));
      geo.setAttribute('aAlpha', new T.BufferAttribute(al, 1));
    }

    const v = new T.Vector3();
    return {
      root: root,
      set: function (list, opening = 1) {
        if (!list) { root.visible = false; return; }
        if (activeRoutes.length !== list.length || list.some((route,i) => route !== activeRoutes[i])) build(list);
        activeRoutes = list;
        strength = opening;
        root.visible = true;
      },
      hide: function () { root.visible = false; },
      update: function (dt) {
        if (!root.visible) return;
        const geo = points.geometry;
        const p = geo.attributes.position.array;
        for (let i = 0; i < data.length; i++) {
          const d = data[i];
          d.t += dt * .16 * d.s * strength;
          if (d.t > 1) d.t -= 1;
          curves[d.c].getPointAt(d.t, v);
          p[i * 3] = v.x; p[i * 3 + 1] = v.y; p[i * 3 + 2] = v.z;
        }
        geo.attributes.position.needsUpdate = true;
      }
    };
  }

  /* ===========================================================
     能量流（管线流光）
     =========================================================== */
  // 管线与疏散带按实际分段插值。平滑样条会越过直角管件、墙角和楼梯平台。
  function polyline(pts) {
    const path = new T.CurvePath();
    const points = pts.map(p => new T.Vector3(...p));
    for (let i = 1; i < points.length; i++) {
      if (!points[i - 1].equals(points[i])) path.add(new T.LineCurve3(points[i - 1], points[i]));
    }
    return path;
  }
  function clear(root) {
    for (const obj of root.children) {
      obj.geometry.dispose();
      obj.material.dispose();
    }
    root.clear();
  }
  // 在屏幕空间画方向标。转角仍取自同一条折线，缩放镜头时箭头不会膨胀成光斑。
  function flowArrows() {
    return new T.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      vertexShader: `
        attribute vec3 aColor;
        attribute vec3 aHeading;
        varying vec3 tint;
        varying vec2 direction;
        void main(){
          vec4 p = modelViewMatrix * vec4(position, 1.);
          vec3 d = mat3(modelViewMatrix) * aHeading;
          vec2 v = d.xy * (-p.z) + d.z * p.xy;
          direction = v / max(.0001, length(v));
          tint = aColor;
          gl_PointSize = clamp(110. / max(1., -p.z), 11., 21.);
          gl_Position = length(v) > .0001 ? projectionMatrix * p : vec4(2.,2.,2.,1.);
        }`,
      fragmentShader: `
        varying vec3 tint;
        varying vec2 direction;
        void main(){
          vec2 p = (gl_PointCoord - .5) * vec2(2., -2.);
          float forward = dot(p, direction);
          float side = abs(dot(p, vec2(-direction.y, direction.x)));
          float d = max(abs(forward + side * .89 - .2) - .175, side - .55);
          float alpha = 1. - smoothstep(.1,.25,d);
          if(alpha < .01) discard;
          vec3 color = mix(tint, vec3(.006,.039,.067),smoothstep(-.06,.1,d));
          gl_FragColor = vec4(color, alpha * .98);
          #include <encodings_fragment>
        }`
    });
  }

  function FlowLines(scene) {
    const root = new T.Group();
    scene.add(root);
    root.visible = false;
    let items = [], paths = [], geo;
    const v = new T.Vector3();

    function build(list) {
      clear(root);
      items = list;
      const colors = [];
      paths = list.map(it => {
        const curve = polyline(it.points);
        const length = curve.getLength();
        const count = Math.max(2, Math.round(length / 1.4));
        const start = colors.length;
        const stroke = new T.LineBasicMaterial({
          color: it.color, transparent: true, opacity: .58, depthWrite: false, depthTest: false, toneMapped: false
        });
        const line = new T.Line(new T.BufferGeometry().setFromPoints(curve.getPoints()), stroke);
        line.renderOrder = 10;
        root.add(line);
        for (let k = 0; k < count; k++) colors.push(...stroke.color.toArray());
        return { curve, length, count, start, speed: 0, phase: 0 };
      });
      geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(new Float32Array(colors.length), 3));
      geo.setAttribute('aHeading', new T.BufferAttribute(new Float32Array(colors.length), 3));
      geo.setAttribute('aColor', new T.Float32BufferAttribute(colors, 3));
      const markers = new T.Points(geo, flowArrows());
      markers.renderOrder = 12;
      markers.frustumCulled = false;
      root.add(markers);
    }

    return {
      root: root,
      set: function (list, readings) {
        if (list !== items) build(list);
        root.visible = false;
        items.forEach(({ key }, i) => {
          const value = readings[key];
          const active = Math.abs(value) > .001;
          root.visible ||= active;
          root.children[i].visible = active;
          // 同一流量在不同长度管线上的移动速度一致。符号决定充放电、购售电方向。
          const path = paths[i];
          path.speed = active ? Math.sign(value) * (.39 + Math.min(1.9, Math.sqrt(Math.abs(value)))) : 0;
          if (!active) {
            geo.attributes.aHeading.array.fill(0, path.start, path.start + path.count * 3);
            geo.attributes.aHeading.needsUpdate = true;
          }
        });
      },
      hide: function () { root.visible = false; },
      update: function (dt) {
        if (!root.visible) return;
        const pos = geo.attributes.position, tan = geo.attributes.aHeading;
        for (const path of paths) {
          const { speed, count, curve, length, start } = path;
          if (!speed) continue;
          path.phase = (path.phase + dt * speed / length + 1) % 1;
          const sign = Math.sign(speed);
          for (let k = 0; k < count; k++) {
            const i = start + 3 * k;
            const t = (k / count + path.phase) % 1;
            curve.getPoint(t, v);
            v.toArray(pos.array, i);
            curve.getPoint(Math.min(1, t + .001), v);
            for (let j = i; j < i + 3; j++) tan.array[j] = sign * (v.getComponent(j - i) - pos.array[j]);
          }
        }
        pos.needsUpdate = tan.needsUpdate = true;
      }
    };
  }

  /* ===========================================================
     疏散路径
     =========================================================== */
  function EvacRoute(scene) {
    const root = new T.Group();
    scene.add(root);
    root.visible = false;
    let ribbon = null, chevrons = [], t = 0, curve = null;

    function build(pts) {
      clear(root);
      curve = polyline(pts);
      const N = 220, HALF = 0.13;
      const posArr = new Float32Array((N + 1) * 2 * 3);
      const up = new T.Vector3(0, 1, 0);
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const p = curve.getPointAt(u);
        const tan = curve.getTangentAt(Math.min(0.999, u));
        const side = new T.Vector3().crossVectors(tan, up).normalize().multiplyScalar(HALF);
        const a = p.clone().add(side); a.y += 0.05;
        const b = p.clone().sub(side); b.y += 0.05;
        posArr[i * 6] = a.x; posArr[i * 6 + 1] = a.y; posArr[i * 6 + 2] = a.z;
        posArr[i * 6 + 3] = b.x; posArr[i * 6 + 4] = b.y; posArr[i * 6 + 5] = b.z;
      }
      const idx = [];
      for (let i = 0; i < N; i++) {
        const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1;
        idx.push(a, b, c, b, d, c);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(posArr, 3));
      g.setIndex(idx);
      ribbon = new T.Mesh(g, new T.MeshBasicMaterial({
        color: 0x2fe08c, transparent: true, opacity: 0.8, side: T.DoubleSide,
        depthWrite: false, depthTest: false
      }));
      ribbon.renderOrder = 15;
      root.add(ribbon);

      // 流动光点
      const n = 26;
      const pp = new Float32Array(n * 3);
      const cc = new Float32Array(n * 3);
      const sz = new Float32Array(n);
      const al = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const u = i / n;
        const p = curve.getPointAt(u);
        pp[i * 3] = p.x; pp[i * 3 + 1] = p.y + 0.06; pp[i * 3 + 2] = p.z;
        cc[i * 3] = 0.45; cc[i * 3 + 1] = 1.0; cc[i * 3 + 2] = 0.7;
        sz[i] = 0.28; al[i] = 0.95;
      }
      const pg = new T.BufferGeometry();
      pg.setAttribute('position', new T.BufferAttribute(pp, 3));
      pg.setAttribute('aColor', new T.BufferAttribute(cc, 3));
      pg.setAttribute('aSize', new T.BufferAttribute(sz, 1));
      pg.setAttribute('aAlpha', new T.BufferAttribute(al, 1));
      const pm = pointsMat(TEX_SOFT, true);
      pm.depthTest = false;
      const dots = new T.Points(pg, pm);
      dots.renderOrder = 16;
      dots.frustumCulled = false;
      dots.userData.n = n;
      dots.userData.geo = pg;
      root.add(dots);
      root.userData.dots = dots;

      // 出口标记
      const endP = curve.getPointAt(1);
      const ring2 = new T.Mesh(new T.RingGeometry(0.35, 0.5, 28),
        new T.MeshBasicMaterial({ color: 0x46f0a0, transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false, depthTest: false }));
      ring2.rotation.x = -Math.PI / 2;
      ring2.position.copy(endP).add(new T.Vector3(0, 0.06, 0));
      ring2.renderOrder = 16;
      root.add(ring2);
      root.userData.ring = ring2;

      root.visible = true;
      t = 0;
    }

    return {
      root: root,
      show: build,
      hide: function () { root.visible = false; },
      update: function (dt) {
        if (!root.visible || !curve) return;
        t += dt;
        ribbon.material.opacity = 0.62 + Math.sin(t * 2.5) * 0.16;
        const dots = root.userData.dots;
        if (dots) {
          const arr = dots.userData.geo.attributes.position.array;
          const n = dots.userData.n;
          for (let i = 0; i < n; i++) {
            const u = ((i / n) + t * 0.12) % 1;
            const p = curve.getPointAt(u);
            arr[i * 3] = p.x; arr[i * 3 + 1] = p.y + 0.06; arr[i * 3 + 2] = p.z;
          }
          dots.userData.geo.attributes.position.needsUpdate = true;
        }
        const r = root.userData.ring;
        if (r) {
          r.scale.setScalar(1 + Math.sin(t * 3) * 0.12);
          r.material.opacity = 0.6 + Math.sin(t * 3) * 0.25;
        }
      }
    };
  }

  HV.fxSys = {
    Fire: Fire,
    Rain: Rain,
    Airflow: Airflow,
    FlowLines: FlowLines,
    EvacRoute: EvacRoute,
    TEX_SOFT: TEX_SOFT
  };
})();
