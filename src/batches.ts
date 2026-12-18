import { cameraCulling } from './visibility';

/* 在同一区域内按材质合并静态网格。保留原节点供拾取和空间检查。 */
(function () {
  const T = THREE, HV = window.HV;

  function merge(parent, parts) {
    const inverse = parent.matrixWorld.clone().invert();
    const transform = new T.Matrix4(), normal = new T.Matrix3();
    const p = new T.Vector3();
    const count = parts.reduce((n, o) => n + o.geometry.attributes.position.count, 0);
    const positions = new T.BufferAttribute(new Float32Array(count * 3), 3);
    const normals = new T.BufferAttribute(new Float32Array(count * 3), 3);
    const uv = new T.BufferAttribute(new Float32Array(count * 2), 2);
    const baked = !!parts[0].material.lightMap;
    const uv2 = baked && new T.BufferAttribute(new Float32Array(count * 2), 2);
    const rooms = baked && new T.BufferAttribute(new Float32Array(count), 1);
    const transfer = baked && new T.BufferAttribute(new Uint8Array(count * 4), 4, true);
    const cut = parts[0].geometry.attributes.cut && new T.BufferAttribute(new Float32Array(count*4),4);
    const indices = [], coarse = [];
    const canReduce = parts.some(o => o.geometry.userData.coarse);
    let start = 0, error = 0;
    function append(dst:number[], ids:ArrayLike<number>, flip:boolean) {
      for (let i=0;i<ids.length;i+=3) {
        dst.push(start+ids[i],start+ids[i+(flip ? 2 : 1)],start+ids[i+(flip ? 1 : 2)]);
      }
    }
    for (const mesh of parts) {
      const { attributes: a, index } = mesh.geometry;
      if (baked) transfer.array.set(a.sunTransfer.array, start*4);
      if (cut) cut.array.set(a.cut.array, start*4);
      transform.multiplyMatrices(inverse, mesh.matrixWorld);
      normal.getNormalMatrix(transform);
      for (let i = 0; i < a.position.count; i++) {
        p.fromBufferAttribute(a.position, i).applyMatrix4(transform);
        positions.setXYZ(start + i, p.x, p.y, p.z);
        p.fromBufferAttribute(a.normal, i).applyNormalMatrix(normal);
        normals.setXYZ(start + i, p.x, p.y, p.z);
        if (baked) {
          uv2.setXY(start + i, a.uv2.getX(i), a.uv2.getY(i));
          rooms.setX(start + i, a.roomLamp.getX(i));
        }
        if (a.uv) uv.setXY(start + i, a.uv.getX(i), a.uv.getY(i));
      }
      // 镜像构件合并后不再由 renderer 翻转正面，需要同步翻转绕序。
      const flip = transform.determinant() < 0;
      append(indices,index.array,flip);
      if (canReduce) {
        const level = mesh.geometry.userData.coarse;
        append(coarse,level?.indices || index.array,flip);
        if (level) error = Math.max(error,level.error*transform.getMaxScaleOnAxis());
      }
      start += a.position.count;
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', positions);
    geo.setAttribute('normal', normals);
    geo.setAttribute('uv', uv);
    if (cut) geo.setAttribute('cut',cut);
    if (baked) {
      geo.setAttribute('uv2', uv2);
      geo.setAttribute('roomLamp', rooms);
      geo.setAttribute('sunTransfer', transfer);
    }
    geo.setIndex(indices);
    if (canReduce) geo.userData.coarse = { indices:coarse, error };
    const batch = new T.Mesh(geo, parts[0].material);
    batch.name = 'BATCH_' + batch.material.name;
    batch.userData.staticBatch = true;
    batch.castShadow = batch.receiveShadow = true;
    parent.add(batch);
    return batch;
  }

  HV.batchHouse = function (house) {
    const fixedGroups = new Set<import('three').Group>(Object.values(house.groups));
    // 窗框只和同一扇窗的零件合并，保留开合枢轴。光伏发电仍由原始 20 块板采样。
    const windows = house.windows.map(w => w.hinge || w.panel);
    for (const group of [...windows, house.devices.pv]) fixedGroups.add(group);
    const dynamic = new Set([
      ...(HV.spatial?.dynamic || []), ...windows, ...house.doors.map(d => d.hinge),
      ...house.mounted, ...house.comps.map(c => c.obj), house.devices.pv
    ]);
    const batches = [], originals = [], small = [];
    house.root.updateMatrixWorld(true);
    for (const parent of fixedGroups) {
      const materials = new Map();
      function collect(o) {
        if (!o.visible || dynamic.has(o) || fixedGroups.has(o)) return;
        if (o.isMesh && /^lamp_(bulb|shade)_/.test(o.material.name)) o.castShadow = false;
        if (o.isMesh && o.castShadow && o.receiveShadow && !o.material.transparent &&
            o.geometry.index && o.geometry.attributes.normal && !o.isSkinnedMesh && !o.isInstancedMesh &&
            !Array.isArray(o.material) && !o.material.vertexColors) {
          if (!materials.has(o.material)) materials.set(o.material, []);
          materials.get(o.material).push(o);
        }
        o.children.forEach(collect);
      }
      parent.children.forEach(collect);
      const furniture = parent === house.groups.gF1 || parent === house.groups.gF2;
      for (const group of materials.values()) {
        if (group.length < 3) continue;
        // 高面数的家具按平面分区，不让一个房间的物品拖着整层参加绘制。
        const tiles = new Map<number, import('three').Mesh[]>();
        const split = furniture && group.reduce((sum, o) => sum + o.geometry.index.count, 0) >= 3600;
        for (const o of group) {
          const e = o.matrixWorld.elements;
          const id = split ? Number(e[12] > 0) + 2 * Number(e[14] > 0) : 0;
          if (!tiles.has(id)) tiles.set(id, []);
          tiles.get(id).push(o);
        }
        for (const parts of tiles.values()) {
          if (parts.length === 1) continue;
          const batch = merge(parent, parts);
          if (furniture &&
              /^(book_|leaf_|stem_|soil_|paper_|frame_|art_|metal_brass|lamp_bulb)/i.test(batch.material.name)) {
            small.push({ batch, parts });
            batch.castShadow = false;
            parts.forEach(o => { o.castShadow = false; });
          }
          batches.push(batch);
          originals.push(...parts);
        }
      }
    }
    // 三千多个节点中，只有铰链、设备、灯具等子树需要每帧更新局部矩阵。
    function freeze(o) {
      if (dynamic.has(o)) return;
      o.updateMatrix();
      o.matrixAutoUpdate = false;
      o.children.forEach(freeze);
    }
    freeze(house.root);
    let enabled, far = false;
    function fineDetail() {
      for (const { batch, parts } of small) {
        batch.visible = enabled && !far;
        parts.forEach(o => o.layers.set(enabled || far ? 1 : 0));
      }
    }
    function update(camera) {
      const limit = [15, 20, 27, 65][HV.quality.detail];
      const outside = !HV.layers.cut && HV.layers.roof && HV.layers.f2 &&
        camera.position.lengthSq() > (limit + (far ? -1 : 1)) ** 2;
      if (far === outside) return;
      far = outside;
      fineDetail();
    }
    // 相机只渲染第 0 层，射线同时看第 1 层，保留原始构件语义。
    function enable(on) {
      enabled = on;
      originals.forEach(o => o.layers.set(on ? 1 : 0));
      batches.forEach(o => { o.visible = on; });
      fineDetail();
    }
    enable(true);
    house.root.updateMatrixWorld(true);
    const culling = cameraCulling(house, dynamic);
    return { originals: originals.length, batches: batches.length, enable, update, culling, get far() { return far; } };
  };
})();
