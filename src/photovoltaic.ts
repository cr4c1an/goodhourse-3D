import * as T from 'three';
import { MeshBVH } from 'three-mesh-bvh';

// 真实组件倾角、朝向以及阵列与屋面互遮挡。每块组件取中心及四个象限各一点。
export function photovoltaic(shell: T.BufferGeometry) {
  const vertices = Array.from(shell.attributes.position.array);
  const panels: { normal: T.Vector3, samples: T.Vector3[] }[] = [];
  HV.house.devices.pv.traverse((m: T.Mesh<T.BufferGeometry, T.Material>) => {
    if (!m.isMesh || !/^pv(_WEB)?$/.test(m.material.name)) return;
    const { geometry, matrixWorld } = m;
    const normal = new T.Vector3(0,1,0).transformDirection(matrixWorld);
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    const samples = [[.5,.5],[.25,.25],[.75,.25],[.25,.75],[.75,.75]].map(([x,z]) =>
      new T.Vector3(T.MathUtils.lerp(bounds.min.x,bounds.max.x,x), bounds.max.y, T.MathUtils.lerp(bounds.min.z,bounds.max.z,z))
        .applyMatrix4(matrixWorld).addScaledVector(normal, .008)
    );
    panels.push({ normal, samples });
    const { index, attributes: { position } } = geometry;
    const p = new T.Vector3();
    for (let i = 0; i < (index || position).count; i++) {
      p.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrixWorld);
      vertices.push(p.x,p.y,p.z);
    }
  });
  const bvh = new MeshBVH(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(vertices,3)));
  const cache = new Map<string, { projection: number, clear: number }>();
  const ray = new T.Ray();
  function incidence(hour: number, season: keyof Simulation['seasons']) {
    const minute = Math.round(hour * 12);
    const key = season + '/' + minute;
    if (cache.has(key)) return cache.get(key);
    const { alt, az } = HV.sim.solar(minute / 12, season);
    ray.direction.set(-Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt));
    let sum = 0, clear = 0;
    for (const panel of panels) {
      const cosine = panel.normal.dot(ray.direction);
      if (cosine <= 0) continue;
      for (const origin of panel.samples) {
        ray.origin.copy(origin);
        if (!bvh.raycastFirst(ray,T.DoubleSide)) { sum += cosine; clear++; }
      }
    }
    const n = 5 * panels.length;
    const result = { projection: sum / n, clear: clear / n };
    cache.set(key, result);
    return result;
  }
  return { count: panels.length, incidence };
}
