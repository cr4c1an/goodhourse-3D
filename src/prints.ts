import * as T from 'three';
import { seeded } from './landscape';

function paper(c:CanvasRenderingContext2D, grain:number) {
  const size = c.canvas.width;
  const frame = c.getImageData(0,0,size,size), pixels = frame.data, rnd = seeded(53);
  for (let i=0;i<pixels.length;i+=4) {
    const f = (rnd()-.5)*grain;
    for (let j=0;j<3;j++) pixels[i+j]+=f;
  }
  c.putImageData(frame,0,0);
  const map = new T.CanvasTexture(c.canvas);
  map.encoding = T.sRGBEncoding;
  map.anisotropy = 8;
  return map;
}

function square(size:number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas.getContext('2d');
}

// 封面、书脊和纸页在同一张图，书柜竖放与茶几平放共用。光照仍用独立的 UV2。
function jacket(name:string) {
  const [base,ink,accent,title] = {
    a:['#b18560','#fff0d8','#753c30','建 筑'],
    b:['#34494b','#efe3c1','#a6764a','林 园'],
    c:['#d8cdb4','#2c4544','#ac573a','木 作'],
    d:['#803e30','#fae8c3','#c38451','陶 艺'],
    e:['#f2e9d9','#405456','#96a7a1','光 影']
  }[name[5]];
  const c = square(512);
  c.fillStyle = base;
  c.fillRect(0,0,512,512);
  c.fillStyle = accent;
  c.beginPath();
  if (name[5]==='d' || name[5]==='c') {
    c.arc(185,194,76,0,Math.PI*2);
  } else {
    c.arc(149,207,68,Math.PI,Math.PI*2);
    c.lineTo(217,294); c.lineTo(81,294);
  }
  c.fill();
  c.strokeStyle = ink;
  c.lineWidth = 1.6;
  for (let i=0;i<7;i++) {
    c.beginPath();
    if (name[5]==='e') c.rect(130+i*8,130+i*8,160-8*i,160-8*i);
    else {
      c.arc(203,210,32+i*9,Math.PI,Math.PI*2);
      c.lineTo(235+i*9,294);
    }
    c.stroke();
  }
  c.fillStyle = ink;
  c.fillRect(38,94,280,2); c.fillRect(38,308,280,2);
  c.font = 'bold 36px "Microsoft YaHei",sans-serif';
  c.fillText(title,39,78);
  c.font = '16px Georgia,serif';
  c.fillText('S T U D I E S     /     0'+(name.charCodeAt(5)-96),40,342);
  c.fillRect(8,376,496,2); c.fillRect(8,435,496,2);
  for (const x of [34,42,442,452]) c.fillRect(x,382,2,49);
  c.font = '23px "Microsoft YaHei",sans-serif';
  c.fillText(title,128,414);
  c.fillRect(390,400,14,14);
  c.fillStyle = '#f1e8d6';
  c.fillRect(7,454,498,43);
  for (let y=456;y<495;y+=4) {
    c.fillStyle = y%3 ? '#dad1b9' : '#bcb295';
    c.fillRect(8,y,496,1);
  }
  return paper(c,11);
}

export function bookUV(o:T.Mesh) {
  const g = o.geometry, {position,normal,uv} = g.attributes;
  g.computeBoundingBox();
  const size = g.boundingBox.getSize(new T.Vector3());
  const upright = size.x<size.y;
  const p = new T.Vector3(), n = new T.Vector3();
  const front = upright || /[37]$/.test(o.name) ? 1 : -1;
  for (let i=0;i<position.count;i++) {
    p.fromBufferAttribute(position,i).sub(g.boundingBox.min).divide(size);
    n.fromBufferAttribute(normal,i);
    const t = upright ? p.x:p.y, h = upright ? p.y:p.x;
    const edge = upright ? n.x:n.y;
    const s = (upright ? -1 : 1)*edge>0 ? p.z:1-p.z;
    const spine = (upright ? 1 : -1)*front>0 ? t:1-t;
    if (Math.abs(edge)>.5) uv.setXY(i,(12+332*s)/512,1-(12+352*(1-h))/512);
    else if (n.z*front>.5) uv.setXY(i,(12+488*h)/512,1-(380+52*spine)/512);
    else uv.setXY(i,(12+488*(n.z===0 ? p.z:h))/512,1-(449+53*t)/512);
  }
}

export function rugUV(o:T.Mesh<T.BufferGeometry,T.Material>) {
  if (!o.material.name.startsWith('fab_rug') || !/_(RUG|MAT)_/.test(o.parent.name)) return false;
  const g = o.geometry, {position,uv} = g.attributes;
  g.computeBoundingBox();
  const size = g.boundingBox.getSize(new T.Vector3());
  if (Math.min(size.x,size.z)<.4) return false;
  for (let i=0;i<position.count;i++) {
    uv.setXY(i,(position.getX(i)-g.boundingBox.min.x)/size.x,(position.getZ(i)-g.boundingBox.min.z)/size.z);
  }
  return true;
}

function wool(dark:boolean) {
  const c = square(1024);
  c.fillStyle = dark ? '#8d847a' : '#b6a68e';
  c.fillRect(0,0,1024,1024);
  // 人字织纹、窄条包边和四角回纹。
  for (let y=0;y<1024;y+=32) for (let x=0;x<1024;x+=64) {
    c.strokeStyle = 'rgba(57,42,24,.12)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x,y+10); c.lineTo(x+32,y+22); c.lineTo(x+64,y+10); c.stroke();
  }
  for (const [gap,width,tone] of [[26,14,'#69594b'],[40,4,'#e3d8bb'],[54,8,'#917459'],
    [72,2,'#705d4c'],[77,2,'#705d4c']] as const) {
    c.strokeStyle=tone;
    c.lineWidth=width;
    c.strokeRect(gap,gap,1024-2*gap,1024-2*gap);
  }
  c.translate(512,512);
  for (let i=0;i<4;i++) {
    c.strokeStyle='#77634e'; c.lineWidth=3;
    c.strokeRect(411,411,49,49);
    c.rotate(Math.PI/2);
  }
  return paper(c,40);
}

let linen:T.Texture;
export function shadeCloth() {
  if (linen) return linen;
  const c = square(256);
  const g = c.createLinearGradient(0,0,0,256);
  g.addColorStop(0,'#bda98f');
  g.addColorStop(.47,'#fffdf3');
  g.addColorStop(1,'#c5b399');
  c.fillStyle = g;
  c.fillRect(0,0,256,256);
  c.fillStyle = 'rgba(102,79,49,.16)';
  for (let i=0;i<256;i+=3) c.fillRect(i,0,1,256);
  c.fillStyle = '#877563';
  for (const y of [3,250]) c.fillRect(0,y,256,3);
  return linen=paper(c,16);
}

// 每个重复单元与被面绗线对齐。搭毯另用人字纹和双边饰带。
export function quilt(m:T.MeshStandardMaterial) {
  const c = square(512);
  const wool = m.name.startsWith('fab_rug');
  const stripe = m.name==='fab_rug_dark_WEB';
  c.fillStyle = stripe ? '#695644' : wool ? '#637470' : '#f1e8d4';
  c.fillRect(0,0,512,512);
  if (wool) {
    if (!stripe) for (const y of [42,58,454,470]) {
      c.fillStyle = '#ded2ac';
      c.fillRect(0,y-3,512,6);
    }
    c.strokeStyle = 'rgba(245,235,212,.27)';
    c.lineWidth = 2;
    for (let y=-20;y<532;y+=5) {
      c.beginPath();
      c.moveTo(0,y);
      for (let x=16;x<=512;x+=16) c.lineTo(x,y+x%32);
      c.stroke();
    }
  } else {
    const dye = c.createRadialGradient(256,256,65,256,256,342);
    dye.addColorStop(0,'rgba(253,244,230,.74)');
    dye.addColorStop(1,'rgba(110,88,59,.16)');
    c.fillStyle = dye;
    c.fillRect(0,0,512,512);
    for (let i=0;i<2;i++) {
      const g = c.createLinearGradient(0,0,0,512);
      for (const [y,val] of [[0,.22],[.016,.1],[.12,0],[.88,0],[.984,.08],[1,.2]])
        g.addColorStop(y,'rgba(99,76,60,'+val+')');
      c.fillStyle = g;
      c.fillRect(0,0,512,512);
      c.fillStyle = '#ebdfca';
      for (let x=0;x<512;x+=8) c.fillRect(x,2,5,1.5);
      c.translate(512,0);
      c.rotate(Math.PI/2);
    }
  }
  m.map = paper(c,wool ? 44 : 14);
  m.map.wrapS = m.map.wrapT = T.RepeatWrapping;
  m.color.setScalar(1);
  m.roughness = .83;
  m.userData.drape = true;
  m.userData.detailRepeat = .84;
}

export function printFinish(m:T.MeshStandardMaterial, rug:boolean) {
  if (rug) {
    m.map = wool(m.name.includes('dark'));
    m.userData.detailRepeat = 8;
  } else if (m.name.startsWith('book_')) m.map = jacket(m.name);
  else return;
  m.color.setScalar(1);
}
