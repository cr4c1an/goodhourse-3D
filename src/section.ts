import * as T from 'three';

export type Axis = 'x' | 'y' | 'z';
export type Surface = 'pbr' | 'normal' | 'wire' | 'uv' | 'ao' | 'sky' | 'lamp';

// 每个板件只存一次世界坐标。切面封口与日照查询共享同一套三角形。
export function shell() {
  const walls = new Set(window.HVLightmap.shell);
  const points: number[] = [], p = new T.Vector3();
  HV.house.root.updateMatrixWorld(true);
  HV.house.root.traverse((mesh: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>) => {
    if (!mesh.isMesh || !walls.has(mesh.userData.name) || mesh.userData.staticBatch) return;
    const { attributes: { position }, index } = mesh.geometry;
    for (let i = 0; i < (index || position).count; i++) {
      p.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      points.push(p.x, p.y, p.z);
    }
  });
  return new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(points, 3));
}

export function sectionGeometry(geometry: T.BufferGeometry) {
  const { scene, renderer } = HV.app;
  const plane = new T.Plane();
  const cap = new T.Group();
  const clipMaterials = new Set<T.Material>();
  const meshes = new Map<T.Mesh, T.Material>();
  const shaders = new Map<string, T.Material>();
  let active = false;
  // 对裁剪平面两侧的封闭网格计数，非零区域为实体剖面。
  for (const back of [true, false]) {
    const op = back ? T.IncrementWrapStencilOp : T.DecrementWrapStencilOp;
    const mat = new T.MeshBasicMaterial({
      colorWrite: false, depthWrite: false, depthTest: false,
      side: back ? T.BackSide : T.FrontSide, clippingPlanes: [plane],
      stencilWrite: true, stencilFunc: T.AlwaysStencilFunc,
      stencilFail: op, stencilZFail: op, stencilZPass: op
    });
    const side = new T.Mesh(geometry, mat);
    side.renderOrder = back ? -4 : -3;
    cap.add(side);
  }
  const cut = new T.Mesh(new T.PlaneGeometry(36, 36), new T.MeshBasicMaterial({
    color: 0xedb769, toneMapped: false, side: T.DoubleSide, stencilWrite: true,
    stencilRef: 0, stencilFunc: T.NotEqualStencilFunc, stencilZPass: T.ReplaceStencilOp
  }));
  cut.renderOrder = -2;
  cut.onAfterRender = r => r.clearStencil();
  cap.add(cut);
  cap.visible = false;
  scene.add(cap);

  function collect(root: T.Object3D, building: boolean) {
    root.traverse((o: T.Mesh) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (Array.isArray(m)) m.forEach(material => clipMaterials.add(material));
      else {
        clipMaterials.add(m);
        if (building && (!o.userData.comp || ['part','furniture'].includes(o.userData.comp.type)) && !m.transparent && !o.userData.ground) meshes.set(o, m);
      }
    });
  }
  collect(HV.house.root, true);
  for (const shadow of HV.contactShadows) collect(shadow, false);
  HV.app.people.forEach(p => collect(p.root, false));
  for (const { g } of HV.themes.comfort.blinds) collect(g, false);

  let shading: Surface = 'pbr';
  function surface(mode: Surface) {
    shading = mode;
    const view = { uv:'vec3(coord,.4)', ao:'vec3(ls.r)', sky:'vec3(ls.g)',
      lamp:'vec3(length(vec2(ls.b,(1.-ls.a)/.64)))' }[mode];
    for (const [mesh, original] of meshes) {
      if (mode === 'pbr') { mesh.material = original; continue; }
      const light = (original as T.MeshStandardMaterial).lightMap;
      const key = mode === 'normal' || mode === 'wire' || light ? mode : 'plain';
      if (!shaders.has(key)) {
        let m: T.Material;
        if (key === 'normal') m = new T.MeshNormalMaterial();
        else if (key === 'wire' || key === 'plain') m = new T.MeshBasicMaterial({
          color: key === 'wire' ? 0xefcc84 : 0x323c46, wireframe: key === 'wire'
        });
        else m = new T.ShaderMaterial({
          uniforms: { atlas: { value: light } },
          vertexShader: `
            #include <clipping_planes_pars_vertex>
            attribute vec2 uv2;
            varying vec2 coord;
            void main(){
              coord = uv2;
              vec4 mvPosition = modelViewMatrix * vec4(position,1.);
              gl_Position = projectionMatrix * mvPosition;
              #include <clipping_planes_vertex>
            }`,
          fragmentShader: `
            #include <clipping_planes_pars_fragment>
            varying vec2 coord;
            uniform sampler2D atlas;
            void main(){
              #include <clipping_planes_fragment>
              vec4 ls = texture2D(atlas,coord);
              gl_FragColor = vec4(${view},1.);
              #include <encodings_fragment>
            }`,
          clipping: true
        });
        m.clippingPlanes = active ? [plane] : null;
        shaders.set(key, m);
        clipMaterials.add(m);
      }
      mesh.material = shaders.get(key);
    }
  }

  const clipped = (point: T.Vector3) => active && plane.distanceToPoint(point) < 0;

  function slice(axis: Axis | null, offset = 0, sign = 1) {
    if (axis) {
      plane.normal.set(0, 0, 0)[axis] = -sign;
      plane.constant = offset * sign;
      plane.coplanarPoint(cut.position);
      cut.lookAt(cut.position.clone().sub(plane.normal));
    }
    if (active !== !!axis) {
      active = cap.visible = renderer.localClippingEnabled = !!axis;
      for (const m of clipMaterials) {
        m.clippingPlanes = active ? [plane] : null;
        m.clipShadows = active;
        m.needsUpdate = true;
      }
    }
    HV.house.updateMounts(clipped);
    HV.select(null);
    HV.perf.invalidate();
  }
  return { slice, surface, isPBR: () => shading === 'pbr', clipped, clipMaterials };
}
