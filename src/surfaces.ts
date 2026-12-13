/* GLB 共面修正。在光照图绑定和静态合批之前执行一次，保留网格、UV 和拾取节点。 */
(function () {
  const T = THREE, HV = window.HV;
  const layers = ['concrete', 'slab', 'roofDeck', 'stucco', 'stuccoWarm', 'wallIn',
    'pave', 'floorWood', 'floorTile', 'floorBath', 'stone', 'wood', 'woodDark', 'metal'];

  HV.correctSurfaces = function (house) {
    // 与 furniture.js 中的 wallArt 一致。画框正面在局部 z = 15 mm。
    house.root.traverse(o => {
      if (!o.isMesh || !/^DEC_.*_(ART|GALLERY)_/.test(o.parent.name)) return;
      if (o.material.name === 'paper_WEB') o.position.z = .015;
      if (o.material.name.startsWith('art_')) o.position.z = .019;
    });
    house.root.updateMatrixWorld(true);

    const panels = [];
    const moving = new Set([...house.windows.map(w => w.hinge || w.panel), ...house.doors.map(d => d.hinge)]);
    function collect(o) {
      if (moving.has(o)) return;
      o.children.forEach(collect);
      if (!o.isMesh || o.geometry.attributes.position.count !== 24 || o.geometry.index?.count !== 36) return;
      const layer = layers.indexOf(o.material.name.replace('_WEB', ''));
      if (layer < 0) return;
      // 仅处理与世界坐标轴平行的矩形板，跳过斜撑和坡屋面。
      const m = o.matrixWorld.elements;
      for (const i of [0, 4, 8]) {
        if (m.slice(i, i + 3).filter(x => Math.abs(x) > 1e-5).length !== 1) return;
      }
      const box = new T.Box3().setFromObject(o);
      panels.push({ o, layer, box, next: box.clone() });
    }
    for (const key of ['g1', 'g2', 'gRoof', 'gFacade', 'gStair', 'gExt']) collect(house.groups[key]);

    house.solidPanels = panels
      .filter(({ o }) => /^(wallIn|stucco|slab|concrete|roofDeck)_WEB$/.test(o.material.name) && !o.material.transparent)
      .map(({ o }) => o);

    // 分桶只比较同向、同平面的面。先铺基层和大面，再把确实重叠的饰面分层外移，每层 0.8 mm。
    for (const [a, u, v] of ['xyz', 'yzx', 'zxy']) {
      for (const side of ['min', 'max']) {
        const planes = new Map();
        for (const panel of panels) {
          const { min, max } = panel.box;
          panel.area = (max[u] - min[u]) * (max[v] - min[v]);
          const depth = Math.round(panel.box[side][a] * 10000);
          // 楼板内部的接缝不可见，保持楼面标高。
          if (a === 'y' && side === 'min' && (depth === 0 || depth === 36000)) continue;
          if (!planes.has(depth)) planes.set(depth, []);
          planes.get(depth).push(panel);
        }
        for (const faces of planes.values()) {
          faces.sort((p, q) => p.layer - q.layer || q.area - p.area);
          for (let i = 0; i < faces.length; i++) {
            const p = faces[i], b = p.box;
            // 只避开有交集的层，连续拼接的板件可以复用同一高度。
            const used = new Set();
            for (let j = 0; j < i; j++) {
              const q = faces[j], c = q.box;
              if (p.layer === q.layer && p.o.material.name === 'metal_WEB') continue;
              if (Math.min(b.max[u], c.max[u]) - Math.max(b.min[u], c.min[u]) < .0001 ||
                  Math.min(b.max[v], c.max[v]) - Math.max(b.min[v], c.min[v]) < .0001) continue;
              used.add(q.step);
            }
            p.step = 0;
            while (used.has(p.step)) p.step++;
            p.next[side][a] += p.step * (side === 'max' ? .0008 : -.0008);
          }
        }
      }
    }

    // 从旧包围盒映射到新包围盒。背面没有冲突时保持原位，不修改实例共享的顶点。
    for (const { o, box, next } of panels) {
      if (box.equals(next)) continue;
      const scale = next.getSize(new T.Vector3()).divide(box.getSize(new T.Vector3()));
      const delta = new T.Matrix4().makeScale(scale.x, scale.y, scale.z);
      delta.setPosition(next.min.clone().sub(box.min.clone().multiply(scale)));
      const parent = o.parent.matrixWorld;
      o.applyMatrix4(parent.clone().invert().multiply(delta).multiply(parent));
    }
    house.root.updateMatrixWorld(true);
  };
})();
