import * as T from 'three';
import { mergeBufferGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function texture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const map = new T.CanvasTexture(c);
  map.encoding = T.sRGBEncoding;
  map.anisotropy = 4;
  return new T.MeshBasicMaterial({ map, toneMapped: false });
}

// 剖面静态贴图。深度方向依次是草根、表土、黏土和碎石垫层，四壁复用一张。
function soil(bed = false) {
  const rnd = HV.randomStream(2107);
  return texture(512, 256, ctx => {
    ctx.fillStyle = bed ? '#796d5f' : '#48502d';
    ctx.fillRect(0, 0, 512, 256);
    if (!bed) {
      for (const [y, color] of [[7, '#493629'], [27, '#70503c'], [59, '#97684a'],
        [113, '#a57857'], [125, '#8c6046'], [193, '#805b46'], [229, '#796d5f']] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, 256);
        for (let x = 0; x <= 512; x += 4) {
          ctx.lineTo(x, y + (3 * Math.sin(x * .06 + y) + 5 * Math.sin(x * .024) + rnd() * 3) * Math.min(1, y / 50));
        }
        ctx.lineTo(512, 256);
        ctx.fill();
      }
    }
    for (let i = 0; i < (bed ? 5200 : 1600); i++) {
      const x = rnd() * 512, y = rnd() * 256;
      const r = (.5 + rnd() ** 3 * 3) * (bed || y > 229 ? 1.5 : 1);
      ctx.fillStyle = rnd() < .5 ? '#251a174d' : '#fbe3c138';
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * .63, (rnd() - .5) * 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
    const pixels = ctx.getImageData(0, 0, 512, 256);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const d = (rnd() - .5) * 34;
      for (let k = 0; k < 3; k++) pixels.data[i + k] += d;
    }
    ctx.putImageData(pixels, 0, 0);
    // 墙角和罐底的接触阴影，不增加实时阴影投射物。
    for (const gradient of [ctx.createLinearGradient(0, 0, 512, 0), ctx.createLinearGradient(0, 0, 0, 256)]) {
      gradient.addColorStop(0, '#180d066e');
      gradient.addColorStop(.13, 'transparent');
      gradient.addColorStop(.78, 'transparent');
      gradient.addColorStop(1, '#180d069e');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 512, 256);
    }
    if (bed) {
      ctx.scale(1, .72);
      const shadow = ctx.createRadialGradient(164, 192, 110, 164, 192, 166);
      shadow.addColorStop(0, '#211710ee');
      shadow.addColorStop(1, 'transparent');
      ctx.fillStyle = shadow;
      ctx.fillRect(0, 0, 512, 356);
    }
  });
}

function gauge() {
  return texture(192, 1024, ctx => {
    ctx.fillStyle = '#132d35'; ctx.fillRect(0, 0, 192, 1024);
    ctx.strokeStyle = '#92a9a7'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, 186, 1018);
    ctx.font = 'bold 56px Arial'; ctx.textBaseline = 'middle';
    for (let i = 0; i <= 30; i++) {
      const y = 970 - i * 29;
      ctx.fillStyle = i === 30 || i <= 9 ? '#ffc56a' : '#eef8f8';
      ctx.fillRect(8, y - 3, i % 5 ? 23 : 57, 6);
      if (!(i % 5)) ctx.fillText((i / 10).toFixed(1), 82, y);
    }
    ctx.fillStyle = '#72e1d1';
    ctx.fillText('m³', 36, 44);
  });
}

// 仅剖面可见。水面波纹与进水口同心，侧面随深度衰减。无需反射贴图或第二个渲染通道。
function waterMaterial() {
  return new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, inflow: { value: 0 } },
    transparent: true,
    vertexShader: `
      varying vec3 p;
      varying float top;
      void main(){
        p = position;
        top = normal.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float time, inflow;
      varying vec3 p;
      varying float top;
      void main(){
        if(top > .5) {
          float d = length(p.xz - vec2(-.48,.2));
          float waves = sin(p.z * 21. + time) * sin(p.x * 18. - p.z * 5. + time * 1.4);
          float rim = smoothstep(.765,.8,length(p.xz));
          float rings = sin(d * 59. - time * 12. + waves * .45) * exp(-4.1 * d) * inflow;
          float sky = smoothstep(.18,.93, .44 + .27 * sin(6. * p.x - 3. * p.z + waves * .35 + rings));
          vec3 tint = mix(vec3(.055,.39,.48),vec3(.27,.74,.79),sky + p.x * .24 + waves * .04);
          tint += (.29 * rim + .23 * rings + .5 * inflow * exp(-d * 21.));
          gl_FragColor = vec4(tint,.96);
        } else {
          float h = p.y / 1.5 + .5;
          float reflection = pow(abs(sin(p.z * 4. - .4)), 18.);
          vec3 tint = mix(vec3(.025,.18,.26), vec3(.06,.57,.66),h);
          tint += .055 * reflection + smoothstep(.986,1.,h) * .29;
          gl_FragColor = vec4(tint,.85);
        }
        gl_FragColor.rgb = pow(max(gl_FragColor.rgb, vec3(0.)),vec3(2.2));
        #include <encodings_fragment>
      }`
  });
}

// 东侧草坪下的雨水池。草皮与远景地面各有一层，剖开时仅替换这两块平面的几何，
// 不修改渲染器的裁剪状态，也不影响建筑剖切和日照采样。
export function rainTank() {
  const { scene, addLabel } = HV.app;
  const floor = -2.52, ground = -.5;
  const x = 9.05, z = 3.2, west = 7.82, east = 11.65, north = 1.76, south = 4.43;
  const site = HV.site || scene.getObjectByName('SITE_BLENDER');
  const turf = ['SITE_lawn_right', 'CTX_FARGROUND'].map(name => {
    const mesh = site.getObjectByName(name);
    const original = mesh.geometry;
    original.computeBoundingBox();
    const { min, max } = original.boundingBox;
    const surface = new T.Shape([
      new T.Vector2(min.x, -min.z), new T.Vector2(max.x, -min.z),
      new T.Vector2(max.x, -max.z), new T.Vector2(min.x, -max.z)
    ]);
    surface.holes.push(new T.Path([
      new T.Vector2(west, -north), new T.Vector2(west, -south),
      new T.Vector2(east, -south), new T.Vector2(east, -north)
    ]));
    const section = new T.ShapeGeometry(surface).rotateX(-Math.PI / 2).translate(0, min.y, 0);
    return { mesh, original, section };
  });
  const pit = new T.Group(), tank = new T.Group();
  pit.name = 'RainwaterExcavation';
  tank.name = 'UndergroundRainTank';
  tank.position.set(x, floor, z);
  scene.add(pit, tank);
  const width = east - west, depth = south - north;
  const cx = (east + west) / 2, cz = (south + north) / 2;
  const height = ground - floor, cy = floor + height / 2;
  const walls = [
    new T.PlaneGeometry(width, height).translate(cx, cy, north),
    new T.PlaneGeometry(width, height).rotateY(Math.PI).translate(cx, cy, south),
    new T.PlaneGeometry(depth, height).rotateY(Math.PI / 2).translate(west, cy, cz),
    new T.PlaneGeometry(depth, height).rotateY(-Math.PI / 2).translate(east, cy, cz)
  ];
  const bottom = new T.PlaneGeometry(width, depth).rotateX(-Math.PI / 2).translate(cx, floor, cz);
  pit.add(new T.Mesh(mergeBufferGeometries(walls), soil()), new T.Mesh(bottom, soil(true)));

  const cap = new T.Group();
  cap.position.copy(tank.position);
  scene.add(cap);
  const metal = (color: number, metalness = .38) => new T.MeshStandardMaterial({
    color, metalness, roughness: .51, emissive: color, emissiveIntensity: .13
  });
  const zinc = metal(0x9faeae), enamel = metal(0x254d54), brass = metal(0xc08842);
  const cylinder = (r: number, h: number, y: number) => new T.CylinderGeometry(r, r, h, 48).translate(0, y, 0);
  const ring = (r: number, y: number, t: number) =>
    new T.TorusGeometry(r, t, 6, 48).rotateX(-Math.PI / 2).translate(0, y, 0);
  const batch = (parent: T.Group, material: T.Material, parts: T.BufferGeometry[]) =>
    parent.add(new T.Mesh(mergeBufferGeometries(parts), material));

  // 检修口与防滑槽在常规视图保留，池壁靠相机的一半随剖面移除。
  const lid = [cylinder(.44, .12, height), cylinder(.30, .40, height - .25), cylinder(.91, .1, 1.68)];
  for (let i = -2; i <= 2; i++) lid.push(new T.BoxGeometry(.024, .01, .52 - .03 * i * i).translate(.095 * i, height + .08, 0));
  batch(cap, zinc, lid);
  batch(cap, enamel, [cylinder(.37, .02, height + .067), ring(.4, height + .063, .009)]);

  // 按真实容积保留内径 1.6m、有效水深 1.5m 的圆筒。剖开的唇缘和侧壁有实际厚度。
  function jacket(r: number, outer: number, y: number, h: number) {
    return new T.LatheGeometry([[outer, y], [outer, y + h], [r, y + h], [r, y], [outer, y]]
      .map(([a,b]) => new T.Vector2(a,b)), 48, Math.PI, Math.PI);
  }
  const steel = [cylinder(.92, .12, .06), jacket(.8, .87, .12, 1.55), jacket(.79, .92, 1.67, .07)];
  const ribs = [cylinder(.94, .055, .028), ring(.864, .123, .017)];
  for (const y of [.21, .91, 1.55]) ribs.push(jacket(.868, .895, y, .045));
  for (const side of [-1, 1]) {
    steel.push(new T.BoxGeometry(.022, 1.62, .073).translate(0, .93, side * .835));
    ribs.push(new T.BoxGeometry(.018, 1.61, .018).translate(.012, .93, side * .832));
  }
  for (let i = 0; i < 12; i++) {
    const angle = (i + .5) * Math.PI / 12;
    ribs.push(new T.CylinderGeometry(.019, .019, .015, 6).translate(-.855 * Math.sin(angle), 1.745, .855 * Math.cos(angle)));
  }
  steel.push(new T.BoxGeometry(.03, 1.79, .30).translate(.23, .91, -.902));
  for (const y of [.15, 1.56]) ribs.push(new T.BoxGeometry(.25, .04, .045).translate(.12, y, -.838));
  batch(tank, zinc, steel);
  batch(tank, enamel, ribs);

  // 进水在最高水面以上，取水在池底上方。水管中心线同时供实体管道和流向标使用。
  const inlet = [[5, 8.2, -3.6], [6.3, 8.2, -3.6], [6.3, 8.2, 3.4], [6.3, -.7, 3.4],
    [x - .48, -.75, 3.4], [x - .48, -.84, 3.4]];
  const outlet = [[x, floor + .3, z + .28], [x, floor + .3, 4.18], [7.9, floor + .3, 4.18],
    [7.9, -.1, 4.18], [7.9, -.1, 5.6], [7.2, -.1, 5.6]];
  const pipe = (r: number, length: number, px: number, py: number, pz: number, axis = 'y') => {
    const g = new T.CylinderGeometry(r, r, length, 18);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    return g.translate(px, py, pz);
  };
  const elbows = outlet.slice(3).map(([px, py, pz]) =>
    new T.SphereGeometry(.079, 14, 8).translate(px, py, pz));
  scene.add(new T.Mesh(mergeBufferGeometries([...elbows,
    pipe(.074, .062, 7.9, -.21, 4.18), pipe(.074, .077, 7.9, -.1, 5.49, 'z'),
    pipe(.074, .077, 7.79, -.1, 5.6, 'x'), pipe(.074, .077, 7.31, -.1, 5.6, 'x'),
    pipe(.086, .075, 7.2, -.1, 5.6)
  ]), enamel));
  batch(pit, enamel, [
    new T.SphereGeometry(.074, 14, 8).translate(8.57, -.75, 3.4),
    new T.SphereGeometry(.074, 14, 8).translate(x, floor + .3, 4.18),
    new T.SphereGeometry(.074, 14, 8).translate(7.9, floor + .3, 4.18),
    pipe(.09, .12, 8.12, -.74, 3.4, 'x'), pipe(.08, .057, 8.57, -.83, 3.4),
    pipe(.10, .19, x, floor + .3, z + .34, 'z'),
    pipe(.093, .1, x, floor + .3, 4.06, 'z'), pipe(.08, .12, 7.9, -2.07, 4.18),
    pipe(.08, .12, 7.9, -.74, 4.18), pipe(.068, 1.02, x, -.90, 2.24, 'z')
  ]);
  batch(pit, brass, [
    pipe(.10, .035, 8.19, -.742, 3.4, 'x'), pipe(.083, .07, 8.45, -.748, 3.4, 'x'),
    pipe(.09, .06, 7.9, -1.09, 4.18), pipe(.099, .028, x, floor + .3, 4.12, 'z'),
    pipe(.09, .045, x, -.90, 2.735, 'z'),
    pipe(.097, .045, x, -.90, 2.54, 'z'), pipe(.085, .05, x, -.90, 2.08, 'z')
  ]);
  // 溢流口在 3 m³ 标高，只有达到上限且继续收水时显示排出。
  const discharge = texture(128, 256, ctx => {
    ctx.fillStyle = '#298f9d';
    ctx.fillRect(0, 0, 128, 256);
    ctx.strokeStyle = '#93f4f8'; ctx.lineWidth = 7;
    for (let y = 0; y < 256; y += 64) {
      ctx.beginPath();
      for (let x = 0; x <= 128; x += 16) ctx.lineTo(x, y + (x % 32 ? 25 : 11));
      ctx.stroke();
    }
  });
  discharge.map.wrapT = T.RepeatWrapping;
  const overflow = new T.Mesh(pipe(.072, .9, x, -.90, 2.24, 'z'), discharge);
  overflow.onBeforeRender = () => { discharge.map.offset.y = performance.now() * .00045 % 1; };
  pit.add(overflow);
  const water = new T.Mesh(new T.CylinderGeometry(.798, .798, 1.5, 64), waterMaterial());
  water.onBeforeRender = () => { water.material.uniforms.time.value = performance.now() * .001; };
  const stream = new T.Mesh(pipe(.02, 1, 0, 0, 0),
    new T.MeshBasicMaterial({ color: 0x9de9ee, transparent: true, opacity: .75, toneMapped: false }));
  tank.add(water, stream);
  // 水尺每 0.1 m³ 一格，贴图保留上下留白，刻度不随纹理边距偏移。
  const ruler = new T.Mesh(new T.PlaneGeometry(.29, 1024 / 580).rotateY(Math.PI / 2), gauge());
  ruler.position.set(.25, .12 + (970 - 512) / 580, -.902);
  const pointer = new T.Mesh(new T.BoxGeometry(.03, .031, .164),
    new T.MeshBasicMaterial({ color: 0xffbb52, toneMapped: false }));
  pointer.position.set(.273, 0, -.78);
  tank.add(ruler, pointer);

  const label = addLabel('', [x - .33, -.55, z - .67], 'room');
  const text = label.el.querySelector('span');
  label.check = () => pit.visible && HV.layers.labels;
  let previous = false;
  const originalGround = HV.house.ground.visible;
  pit.visible = tank.visible = false;
  function update(cut: boolean, volume: number) {
    if (cut !== previous) {
      for (const { mesh, original, section } of turf) mesh.geometry = cut ? section : original;
      HV.house.ground.visible = originalGround && !cut;
      pit.visible = tank.visible = cut;
      cap.visible = !cut;
      previous = cut;
      HV.perf.invalidate();
    }
    const rate = HV.sim.state.energy.rainNow;
    water.visible = volume > 0;
    water.scale.y = volume / 3;
    water.position.y = .12 + volume / 4;
    water.material.uniforms.inflow.value = Math.min(1, rate);
    pointer.position.y = .12 + volume / 2;
    stream.visible = rate > 0;
    stream.scale.set(Math.sqrt(rate), 1.68 - pointer.position.y, Math.sqrt(rate));
    stream.position.set(-.48, pointer.position.y + stream.scale.y / 2, .2);
    overflow.visible = volume >= 3 && rate > 0;
    const value = '地下雨水池 · ' + volume.toFixed(2) + ' / 3 m³' + (overflow.visible ? ' · 溢流' : '');
    if (text.textContent !== value) text.textContent = value;
  }
  return { tank, shell: cap, water, pit, inlet, outlet, update };
}
