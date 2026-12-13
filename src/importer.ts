/* 文件选择器提供本次解析的完整资源集。加载器只接收本地 Blob 和模型内嵌数据。 */
import { Box3, Group, LoadingManager, Material, Mesh, Texture, Vector3 } from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';

const fileKey = (name: string) => name.split(/[\\/]/).pop().toLowerCase();
const white = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAEALAAAAAABAAEAAAICRAEAOw==';

export async function parseLocalModel(files: File[]) {
  const models = files.filter(f => /\.(obj|fbx|glb)$/i.test(f.name));
  if (models.length !== 1) throw Error('请一次选一个 OBJ、FBX 或 GLB 模型，可同时选材质和贴图。');
  const file = models[0], kind = file.name.split('.').pop().toLowerCase();
  const images = new Map<string, string>(), missing = new Set<string>();
  for (const f of files) {
    if (/\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name)) images.set(fileKey(f.name), URL.createObjectURL(f));
  }
  const manager = new LoadingManager(), embedded = new Set<string>();
  let allowBlob = false;
  manager.setURLModifier(url => {
    if (/^data:/i.test(url)) return url;
    if (url.startsWith('blob:') && allowBlob) {
      embedded.add(url);
      return url;
    }
    const key = fileKey(url);
    if (images.has(key)) return images.get(key);
    missing.add(key);
    return white;
  });
  manager.onError = url => missing.add(url);
  // OBJ 和 FBX 的 parse 在贴图解码之前返回。保留一个加载计数直到解析完成。
  const ready = new Promise<void>(resolve => { manager.onLoad = resolve; });
  manager.itemStart('model');
  let model: Group;
  try {
    if (kind === 'obj') {
      const obj = new OBJLoader(manager);
      const materials = files.filter(f => /\.mtl$/i.test(f.name));
      if (materials.length) {
        const text = await Promise.all(materials.map(m => m.text()));
        obj.setMaterials(new MTLLoader(manager).parse(text.join('\n'), ''));
      }
      model = obj.parse(await file.text());
    } else if (kind === 'fbx') {
      const data = await file.arrayBuffer();
      // FBXLoader 将内嵌二进制图片转成临时 Blob，禁止文件直接指定已有的 Blob。
      const bytes = new Uint8Array(data), tag = new TextEncoder().encode('blob:');
      allowBlob = true;
      for (let i = bytes.indexOf(tag[0]); i >= 0; i = bytes.indexOf(tag[0], i + 1)) {
        if (tag.every((b, j) => bytes[i + j] === b)) { allowBlob = false; break; }
      }
      model = new FBXLoader(manager).parse(data, '');
    } else {
      const loader = new GLTFLoader(manager);
      loader.register(parser => ({
        name: 'LocalResources',
        async beforeRoot() {
          const { buffers = [], images = [] } = parser.json;
          if ([...buffers, ...images].some(r => r.uri?.startsWith('blob:'))) throw Error('模型引用了外部 Blob。');
          allowBlob = true;
        }
      }));
      model = (await loader.parseAsync(await file.arrayBuffer(), '')).scene;
    }
    manager.itemEnd('model');
    await ready;
  } finally {
    for (const url of [...images.values(), ...embedded]) URL.revokeObjectURL(url);
  }
  const materials = new Set<Material>(), textures = new Set<Texture>();
  let meshes = 0, vertices = 0, normals = 0, uvs = 0, triangles = 0;
  model.traverse(o => {
    if (!(o instanceof Mesh)) return;
    const geo = o.geometry;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    meshes++;
    vertices += geo.attributes.position.count;
    normals += geo.attributes.normal.count;
    uvs += geo.attributes.uv?.count || 0;
    triangles += (geo.index || geo.attributes.position).count / 3;
    o.castShadow = o.receiveShadow = true;
    for (const mat of [o.material].flat()) {
      materials.add(mat);
      for (const t of Object.values(mat)) if (t instanceof Texture) textures.add(t);
    }
  });
  const bounds = new Box3().setFromObject(model), size = bounds.getSize(new Vector3());
  const extent = Math.max(size.x, size.y, size.z);
  if (!meshes || !extent) throw Error('该模型没有可显示的网格。');
  const center = bounds.getCenter(new Vector3());
  // 增设居中组，保留模型根节点自带的缩放、坐标系变换与骨骼层次。
  const offset = new Group(), root = new Group();
  offset.position.set(-center.x, -bounds.min.y, -center.z);
  offset.add(model);
  root.add(offset);
  root.name = 'Imported_' + file.name;
  root.position.set(1.9, -.422, 7.45);
  function dispose() {
    root.removeFromParent();
    model.traverse(o => { if (o instanceof Mesh) o.geometry.dispose(); });
    for (const m of materials) m.dispose();
    for (const t of textures) {
      t.dispose();
      t.image?.close?.();
    }
  }
  const stats = { meshes, vertices, normals, uvs, triangles, materials: materials.size, textures: textures.size };
  return { root, stats, name: file.name, extent, size, missing: missing.size, dispose };
}

let current: Awaited<ReturnType<typeof parseLocalModel>>;
let scale = 100, heading = 0;

export function setupImporter(container: HTMLElement) {
  const HV = window.HV;
  const section = document.createElement('section');
  section.innerHTML = `
    <div class="lab-row">
      <input hidden type="file" multiple accept=".obj,.fbx,.glb,.mtl,.jpg,.jpeg,.png,.webp,.gif,.bmp">
      <button class="btn" data-load>导入模型</button>
      <button class="btn" data-focus>定位</button>
      <button class="btn" data-remove>移除</button>
    </div>
    <div data-hint role="status"></div>
    <div data-adjust>
      <label>比例 <output data-ratio></output><input type="range" min="25" max="175" step="5" data-scale></label>
      <label>朝向 <output data-angle></output><input type="range" min="-180" max="180" step="5" data-rotate></label>
    </div>`;
  container.append(section);
  const field = (key: string) => section.querySelector<HTMLInputElement>('[data-' + key + ']');
  const picker = section.querySelector('input');
  function update(focus = false) {
    field('adjust').hidden = !current;
    field('focus').disabled = field('remove').disabled = !current;
    const hint = field('hint');
    if (!current) {
      hint.textContent = '支持 FBX、GLB 和 OBJ。请一并选中 MTL 与贴图，文件只在本机读取。';
      return;
    }
    const { root, size, extent, name, stats: s, missing } = current;
    const k = scale / 100 * 1.65 / extent;
    root.scale.setScalar(k);
    root.rotation.y = heading * Math.PI / 180;
    root.updateMatrixWorld(true);
    HV.spatial.setImported(new Box3().setFromObject(root));
    HV.perf.invalidate();
    hint.textContent = name + ' · ' + s.meshes + ' 个网格 · ' + s.triangles + ' 个三角形 · ' +
      s.vertices + ' 个顶点 · ' + s.normals + ' 个法线 · ' + s.uvs + ' 个 UV · ' +
      s.materials + ' 种材质 · ' + s.textures + ' 张纹理' + (missing ? ' · ' + missing + ' 张贴图缺失或无法读取' : '');
    field('scale').value = String(scale);
    field('rotate').value = String(heading);
    field('ratio').textContent = scale + '% · 最长边 ' + (k * extent).toFixed(2) + ' m';
    field('angle').textContent = heading + '°';
    if (focus) {
      HV.app.controls.autoRotate = false;
      const target = root.position.clone().add(new Vector3(0, size.y * k / 2, 0));
      const eye = new Vector3(.48, .32, 1).normalize().multiplyScalar(Math.max(3.2, extent * k * 2.15)).add(target);
      HV.flyTo(eye.toArray(), target.toArray(), .85, 37);
    }
  }
  field('load').onclick = () => picker.click();
  picker.onchange = async () => {
    if (!picker.files.length) return;
    const files = Array.from(picker.files);
    picker.value = '';
    field('load').disabled = true;
    field('hint').textContent = '正在解析模型和贴图…';
    try {
      const next = await parseLocalModel(files);
      current?.dispose();
      current = next;
      scale = 100;
      heading = 0;
      HV.app.scene.add(next.root);
      update(true);
    } catch (error) {
      field('hint').textContent = '导入失败 · ' + error.message;
    } finally {
      field('load').disabled = false;
    }
  };
  field('scale').oninput = () => { scale = +field('scale').value; update(); };
  field('rotate').oninput = () => { heading = +field('rotate').value; update(); };
  field('focus').onclick = () => update(true);
  field('remove').onclick = () => {
    current.dispose();
    current = null;
    HV.spatial.setImported();
    HV.perf.invalidate();
    update();
  };
  update();
}
