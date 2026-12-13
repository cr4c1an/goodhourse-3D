import * as T from 'three';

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
  function block(w, h, d, px, py, pz, color) {
    const o = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color }));
    o.position.set(px, py, pz);
    pit.add(o);
  }
  block(width, .12, depth, cx, floor - .06, cz, 0x433735);
  // 切口保留土层和池底垫层，避免从斜角看到地表背面。
  let y = ground;
  for (const [height, color] of [[.12, 0x675341], [.54, 0x90684a], [.13, 0x70513c], [1.23, 0x735c4e]]) {
    for (const sx of [west, east]) block(.025, height, depth, sx, y - height / 2, cz, color);
    for (const sz of [north, south]) block(width, height, .025, cx, y - height / 2, sz, color);
    y -= height;
  }
  const cap = new T.Group();
  scene.add(cap);
  function cylinder(parent, radius, h, at, color, arc = Math.PI * 2) {
    const geometry = new T.CylinderGeometry(radius, radius, h, 48, 1, arc < Math.PI * 2, Math.PI, arc);
    const m = new T.MeshStandardMaterial({ color, metalness: .14, roughness: .54,
      side: T.DoubleSide, emissive: color, emissiveIntensity: .18 });
    const mesh = new T.Mesh(geometry, m);
    mesh.position.set(parent === cap ? x : 0, at, parent === cap ? z : 0);
    parent.add(mesh);
    return mesh;
  }
  // 检修口在地面可见；地下内径 1.6 m，有效水深 1.5 m。
  cylinder(cap, .44, .13, ground, 0x646962);
  cylinder(cap, .37, .02, ground + .07, 0x363e3e);
  cylinder(cap, .3, .42, ground - .25, 0x596866);
  cylinder(cap, .92, .1, floor + 1.68, 0x889797);
  cylinder(tank, .93, .12, .06, 0x789196);
  cylinder(tank, .86, 1.54, .89, 0x9facae, Math.PI);
  for (const h of [.18, .88, 1.61]) cylinder(tank, .88, .05, h, 0x47606b, Math.PI);
  const water = cylinder(tank, .8, 1.5, .87, 0x159dd1);
  water.material.transparent = true;
  water.material.opacity = .82;
  water.material.emissiveIntensity = .45;
  // 水尺每 0.5m³ 一格。
  block(.055, 1.54, .055, x + .83, floor + .87, z + .52, 0xe8d7b2);
  for (let i = 0; i <= 6; i++) {
    block(.07, .032, i % 2 ? .12 : .19, x + .86, floor + .12 + i * .25, z + .52, 0xffc253);
  }
  const label = addLabel('', [x + .12, -.73, z], 'room');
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
    water.scale.y = volume / 3;
    water.position.y = .12 + volume / 4;
    const value = '地下雨水池 · ' + volume.toFixed(2) + ' / 3 m³';
    if (text.textContent !== value) text.textContent = value;
  }
  const inlet = [[5, 8.2, -3.6], [6.3, 8.2, -3.6], [6.3, 8.2, 3.4], [6.3, -.96, 3.4], [x - .48, -.96, 3.4], [x - .48, -1.22, 3.4]];
  const outlet = [[x, floor + .3, z + .28], [x, floor + .3, 4.18], [7.9, floor + .3, 4.18],
    [7.9, -.1, 4.18], [7.9, -.1, 5.6], [7.2, -.1, 5.6]];
  return { tank, shell: cap, water, pit, inlet, outlet, update };
}
