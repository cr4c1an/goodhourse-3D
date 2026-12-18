/* 为建筑和陈设生成不重叠的光照坐标。输入为运行时世界坐标，单位米。 */
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./project');
const { house, meta } = require('../src/assets.json');
const out = name => path.join(ROOT, 'export', name);

// 同一朝向的相邻三角共用局部投影。跨投影面的圆角只复制接缝顶点，不展开整个模型。
function unwrap(mesh, charts) {
  const { index, pts, norms } = mesh;
  const vertices = Array.from({length:pts.length/3}, () => []);
  const ids = [], seams = [], coords = [];
  const parents = [];
  function root(i) {
    while (parents[i] !== i) i = parents[i] = parents[parents[i]];
    return i;
  }
  for (let j = 0; j < index.length; j += 3) {
    const a = index[j]*3, b = index[j+1]*3, c = index[j+2]*3;
    const x = pts[b]-pts[a], y = pts[b+1]-pts[a+1], z = pts[b+2]-pts[a+2];
    const u = pts[c]-pts[a], v = pts[c+1]-pts[a+1], w = pts[c+2]-pts[a+2];
    const n = [y*w-z*v, z*u-x*w, x*v-y*u];
    const axis = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
    const side = axis*2 + (n[axis] < 0);
    for (let k = j; k < j+3; k++) {
      const i = index[k], copies = vertices[i];
      if (copies[side] === undefined) {
        const id = copies.length ? vertices.length + seams.length : i;
        if (id !== i) seams.push([i]);
        copies[side] = id;
        parents[id] = id;
        coords[id] = { i, u:pts[3*i+(axis+1)%3], v:pts[3*i+(axis+2)%3] };
      }
      const id = copies[side];
      // 导出时翻过绕序的镜像构件，接缝下标须还原到运行时原网格。
      if (id !== i) seams[id-vertices.length].push(mesh.mirrored ? j+2-(k-j) : k);
      ids[k] = id;
      parents[root(id)] = root(ids[j]);
    }
  }
  const parts = new Map();
  for (let j = 0; j < coords.length; j++) {
    const c = coords[j];
    if (!c) continue;
    const key = root(j);
    if (!parts.has(key)) {
      const chart = { id:charts.length, verts:[], mesh };
      parts.set(key,chart);
      charts.push(chart);
    }
    const chart = parts.get(key);
    c.chart = chart.id;
    chart.verts.push(c);
  }
  for (const chart of parts.values()) {
    const u = chart.verts.map(c => c.u), v = chart.verts.map(c => c.v);
    const u0 = Math.min(...u), v0 = Math.min(...v);
    chart.w = Math.max(...u)-u0;
    chart.h = Math.max(...v)-v0;
    if (chart.h > chart.w) [chart.h,chart.w] = [chart.w,chart.h];
    const ny = norms[chart.verts[0].i*3+1];
    chart.scale = mesh.shell ? 1 : /^(fab_|RUG|wood_)/.test(mesh.material) ? 1.75 : 1.3;
    if (/^floor/.test(mesh.material)) chart.scale = ny > .9 ? 1.6 : .25;
    if (/^metal/.test(mesh.material)) chart.scale = .85;
    // 小物件的投影集中在家具顶面，优先把纹素分给桌板、托盘和台面。
    if (ny>.88 && /^(wood_(oak|walnut)|stone_(marble|quartz)|ceramic_|book_)/.test(mesh.material)) chart.scale = 3.5;
    // 地毯、坐垫与柜底的背面几乎不可见，保留间接光传输用的稀疏样本。
    if (ny<-.85 && /^(fab_|wood_|book_|ceramic_|stone_(marble|quartz))/.test(mesh.material)) chart.scale = .48;
    if (/^wood_WEB/.test(mesh.material)) chart.scale = .84;
    // 地基、板底和屋面不必和沙发、地板争用分辨率。
    if (/^(roof|concrete)/.test(mesh.material)) chart.scale = .52;
    if (/^slab/.test(mesh.material) && ny > .9) chart.scale = .4;
    if (chart.verts.every(c => pts[3*c.i+1] < -.02)) chart.scale = .22;
    const flip = Math.max(...v)-v0 > Math.max(...u)-u0;
    for (const p of chart.verts) {
      p.u -= u0; p.v -= v0;
      if (flip) [p.u,p.v] = [p.v,p.u];
    }
  }
  mesh.ids = ids;
  mesh.coords = coords;
  mesh.seams = seams.flatMap(a => [a.length,...a]);
}

function layout(charts, size, density) {
  const shelves = [];
  let top = 0;
  for (const c of charts) {
    c.dx = Math.max(1, Math.round(c.w*density*c.scale));
    c.dy = Math.max(1, Math.round(c.h*density*c.scale));
  }
  const order = charts.slice().sort((a,b) => b.dy-a.dy || b.dx-a.dx);
  for (const c of order) {
    // 每块边缘留一个像素扩边，坐标落在内部像素中心，无缩小级串色。
    const w = c.dx+3, h = c.dy+3;
    let row = shelves.find(r => r.x+w <= size);
    if (!row) {
      if (top+h > size || w > size) return false;
      row = { x:0, y:top };
      shelves.push(row);
      top += h;
    }
    c.x = row.x+1;
    c.y = row.y+1;
    row.x += w;
  }
  return true;
}

function prepare(size) {
  const { fixed, lamps, powers, accents } = JSON.parse(fs.readFileSync(out('scene.json')));
  const charts = [];
  for (const m of fixed) unwrap(m, charts);
  let density = 1, hi = 160;
  while (hi-density > 1) {
    const d = (hi+density) >> 1;
    if (layout(charts,size,d)) density = d;
    else hi = d;
  }
  if (!layout(charts,size,density)) throw Error('图集尺寸太小');
  for (const c of charts) {
    for (const p of c.verts) {
      p.u = c.x + p.u*c.dx/(c.w || 1);
      p.v = c.y + p.v*c.dy/(c.h || 1);
    }
  }

  // 与运行时同一条灯控回路，台灯、吊灯等发光面有各自的位置和发光半径。
  const lights = lamps.map((p,i) => [...p,powers[i],.21,i,0]);
  for (const p of accents) {
    const d = lamps.map(v => Math.hypot(...v.map((x,k) => x-p[k])));
    const room = d.indexOf(Math.min(...d));
    const height = p[1] % 3.6;
    const pendant = room === 1 && height > 2;
    const power = pendant ? 1.7 : height < .75 ? .09 : height < 1.2 ? .34 : .64;
    lights.push([...p,power,pendant ? .16 : .095,room,pendant ? 2 : 1]);
  }
  // 玄关两侧的壁灯和门廊筒灯使用独立的暮光控制。
  for (const x of [-1.71,1.71]) lights.push([x,1.72,4.79,.68,.16,12,1]);
  for (const x of [-1.05,0,1.05]) lights.push([x,2.74,4.28,1.45,.1,12,2]);
  lights.push([-6.6,2.26,3.95,1.2,.28,12,2]);
  const count = fixed.reduce((t,m) => t+m.index.length/3,0);
  const samples = fixed.filter(m => m.grid).flatMap(m => m.coords.map(c => [c.u,c.v,c.chart]));
  const data = new Float32Array(4 + lights.length*7 + count*28 + samples.length*3);
  data.set([size,lights.length,charts.length,count,...lights.flat()]);
  let offset = 4 + lights.length*7;
  const mapping = {};
  for (const m of fixed) {
    const { ids, pts, norms, coords, color } = m;
    const verts = coords.map(p => {
      const j = p.i*3;
      return [pts[j],pts[j+1],pts[j+2],norms[j],norms[j+1],norms[j+2],p.u,p.v];
    });
    for (let i = 0; i < ids.length; i += 3) {
      data.set([...verts[ids[i]],...verts[ids[i+1]],...verts[ids[i+2]],...color,coords[ids[i]].chart], offset);
      offset += 28;
    }
    mapping[m.name] = { shell:m.shell, grid:m.grid, seams:m.seams, uv:coords.map(p => [p.u,p.v,p.chart]) };
  }
  data.set(samples.flat(),offset);
  fs.writeFileSync(out('atlas.json'), JSON.stringify({size,density,charts:charts.length,mapping}));
  fs.writeFileSync(out('scene.bin'), Buffer.from(data.buffer));
  console.log(size, '×', size, '基础密度', density, 'px/m', count, '三角形', charts.length, '块展开面',
    fixed.reduce((n,m) => n+m.coords.length-m.pts.length/3,0), '接缝顶点');
}

function pack() {
  const { size,density,charts,mapping } = JSON.parse(fs.readFileSync(out('atlas.json')));
  const run = JSON.parse(fs.readFileSync(out('bake.json')));
  if (run.size !== size) throw Error('请使用同一次展开和烘焙的文件');
  const lookup = fs.readFileSync(out('charts.bin'));
  const incoming = run.backend === 'OptiX + CUDA' && fs.readFileSync(out('directions.bin'));
  const directions = incoming ? {} : undefined;
  const png = fs.readFileSync(out('light.png'));
  const sun = fs.readFileSync(out('bounce.png'));
  const chroma = fs.readFileSync(out('chroma.png'));
  for (const img of [png,sun,chroma]) {
    if (img.readUInt32BE(16)!==size || img.readUInt32BE(20)!==size) throw Error('图集尺寸与坐标不匹配');
  }
  const data = {
    ...run,density, bytes:fs.statSync(path.join(ROOT,house)).size,
    lamps:require(path.join(ROOT,meta)).lamps.map(l => l.room), shell:[], grid:[], uv:{}, seams:{}
  };
  let sample = charts;
  for (const [name,m] of Object.entries(mapping)) {
    if (m.shell) data.shell.push(name);
    if (m.grid) data.grid.push(name);
    if (m.seams.length) data.seams[name] = Buffer.from(new Uint16Array(m.seams).buffer).toString('base64');
    const words = Buffer.alloc(m.uv.length*10);
    const dir = incoming && Buffer.alloc(m.uv.length*4);
    m.uv.forEach((p,i) => {
      if (!p) return;
      words.writeUInt16LE(Math.round((p[0]+.5)/size*65535),i*10);
      words.writeUInt16LE(Math.round((1-(p[1]+.5)/size)*65535),i*10+2);
      const id = m.grid ? sample++ : p[2];
      lookup.copy(words,i*10+4,id*6,id*6+6);
      if (dir) incoming.copy(dir,i*4,id*4,id*4+4);
    });
    data.uv[name] = words.toString('base64');
    if (dir) directions[name] = dir.toString('base64');
  }
  if (sample*6 !== lookup.length || (incoming && sample*4 !== incoming.length)) throw Error('光照数据与顶点数不匹配');
  data.image = 'data:image/png;base64,'+png.toString('base64');
  fs.writeFileSync(path.join(ROOT,'models/lightmap.js'),'window.HVLightmap = '+JSON.stringify(data)+';\n');
  const extra = {directions,sun:'data:image/png;base64,'+sun.toString('base64'),chroma:'data:image/png;base64,'+chroma.toString('base64')};
  fs.writeFileSync(path.join(ROOT,'models/bounce.js'),'window.HVBounce = '+JSON.stringify(extra)+';\n');
  console.log('models/lightmap.js',size,'px',run.backend,run.samples,'samples',run.passes,'次反弹',Object.keys(mapping).length,'个表面');
}

if (process.argv[2]==='pack') pack();
else prepare(Number(process.argv[2]) || 4096);
