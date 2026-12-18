/* 每组图直接嵌入截图原件。浏览对照时不需要服务器、浏览器插件或显卡加速。 */
const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2), prior=args.includes('--v31');
const out = path.resolve(prior ? 'export/v32' : 'export/studio');
const dest = args.find(a=>!a.startsWith('--')) || path.join(out,'对照.html');
const [baseline,current] = JSON.parse(fs.readFileSync(path.join(out,'views.json'),'utf8'));
const old = prior ? 'v31 超精细' : baseline.samples===256 && baseline.passes===4 ? 'v30 极致' : '极致';
const latest = 'v32 超精细';
const notes = {
  west:'沿西窗看地板的窗影、椅脚和餐桌背光处的反射色。',
  quilt:'观察床尾搭毯和被面接缝。褶皱按当地采到的天光和灯光方向分别受光。',
  living:'沿落地窗向沙发看，比较窗侧墙面、扶手和踢脚线之间的明暗过渡。',
  table:'比较托盘边缘、软垫缝隙和桌面上的接触阴影。',
  master:'注意床单接缝、窗边的斜射光和胡桃木床架底部。',
  lamp:'比较灯罩下方、靠背和窗帘附近的暖色反射，以及窗外冷光。',
  carpet:'比较地毯纤维、沙发腿和人物投影，人物的姿态可能略有变化。',
  shelf:'观察书架隔板与书脊的窄缝，以及书房墙角的反射色。',
  dining:'从外向内看玻璃后的桌椅、灯具和地面受光。',
  mirror:'查看台盆、墙角和镜中的明暗过渡。',
  exterior:'观察入口顶棚、二层阳台底部与门廊的背光面。',
  night:'沿屋面向下比较窗内照明、外墙和门廊附近的光线衰减。'
};
const views = [
  ['living','客厅','14:00','对着落地窗拖动分界线，观察木地板上的窗框倒影、沙发底部和墙角。'],
  ['west','西晒','15:15','比较下午近窗区域地板、椅脚和餐桌的受光。'],
  ['table','茶几','14:00','靠近看软垫的弧度、滚边和陶器的轮廓，留意物体与桌面接触的位置。'],
  ['shelf','书房','13:00','留意书脊、纸张和细小装帧，以及书架内侧的明暗层次。'],
  ['master','主卧','14:00','对比顶棚底色、被面的绗线、布褶和床尾搭毯。'],
  ['quilt','床品近景','14:00','观察绗线、被面起伏与床尾搭毯。'],
  ['window','窗把手','14:00','把手改成握杆和两颗安装座，随窗扇移动。'],
  ['extinguisher','灭火器','14:00','查看瓶肩、软管、压力表和铭牌，留意旁边阀门的手柄。'],
  ['mirror','镜柜','13:00','比较镜内视野和洗手台，镜中景物按观察者与镜面的相对位置投影。'],
  ['dining','餐厅窗外','14:12','从庭院看室内，比较玻璃反光、边框和室内透光。'],
  ['exterior','全景','14:00','比较树叶受光、远处的林带和建筑立面，留意树荫边缘。'],
  ['entry','入户','15:00','观察坡道、铺装接缝以及深色门窗的边缘。'],
  ['garden','庭院','15:30','比较地面附近的草叶、灌木轮廓和树冠投下的阴影。'],
  ['hydrant','消火栓','14:00','看法兰螺栓、接口和挂链，比较近处的草地与石板。'],
  ['pool','泳池','15:00','沿池边看水面倒影、水线下的池壁，以及水底波光。'],
  ['roof','光伏屋顶','14:30','看电池片的分隔和导电栅线，比较掠射角下的板面反光。'],
  ['night','夜幕','19:36','看窗内的暖光过渡、室外暗部和灯具周围的亮度。'],
  ['lamp','客厅夜景','19:36','留意灯罩、地面反光与人物投影，查看不同受光面的颜色。'],
  ['carpet','地毯','19:36','检查沙发脚和住户周围的接触阴影、布面和地毯织纹。'],
  ['rain','雨夜','19:42','观察雨中的门廊和湿润铺装。雨滴和水波会随实际截屏时刻变化。']
];

function shot(key,id) {
  const file=path.join(out,key+'-'+id+(prior ? '.png' : '.jpg'));
  return 'data:image/'+(prior ? 'png' : 'jpeg')+';base64,'+fs.readFileSync(file).toString('base64');
}
const pairs = views.filter(([id])=>!prior || current.cameras[id]).map(([id,name,hour,note])=>({
  id,name,hour,note:prior ? notes[id] : note,
  before:shot(prior ? 'v31' : 'ultra',id),after:shot('studio',id)
}));
if (prior && (pairs.length!==Object.keys(notes).length || baseline.mode!=='studio' || current.mode!=='studio'))
  throw Error('请先在两版超精细档下完成 v31 对照拍摄');
const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>好房子 · 同机位画质对照</title>
<style>
:root{color-scheme:dark;--fg:#f2eee5;--dim:#adb7b8;--gold:#f5d59f;--rule:#344042}
*{box-sizing:border-box}html{background:#111718;color:var(--fg);font:15px/1.55 "Segoe UI","Microsoft YaHei",sans-serif}
body{margin:0;padding:19px clamp(14px,3vw,64px) 28px}main{max-width:1920px;margin:auto}
header,.row,.group,nav,footer{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header,.row,footer{justify-content:space-between}
header{border-bottom:1px solid var(--rule);padding-bottom:16px}
h1,h2,p,figure{margin:0}h1{font-size:21px;letter-spacing:.02em}h2{font-weight:600;font-size:19px}
header b,#time,#count{color:var(--gold);font-variant-numeric:tabular-nums}
header small,footer{color:var(--dim);font-size:13px}
nav{gap:6px;margin:14px 0}
button{color:var(--dim);font:inherit;font-size:14px;line-height:1;cursor:pointer;min-height:34px;padding:8px 12px;border:1px solid var(--rule);border-radius:6px;background:transparent}
button:hover,button:focus-visible{color:white;border-color:var(--gold)}
button[aria-pressed=true]{color:#2d2419;background:var(--gold);border-color:var(--gold)}
.stage{background:#080d0e;overflow:auto;border-radius:6px;max-height:max(360px,calc(100dvh - 266px))}
figure{--split:50%;margin:auto;position:relative;width:min(100%,max(640px,calc((100dvh - 266px)*16/9)));aspect-ratio:16/9;isolation:isolate;user-select:none}
figure.full{width:var(--actual)}
figure.side{width:100%;aspect-ratio:32/9}
figure.side #original{width:50%;clip-path:none}
figure.side #latest{left:50%;width:50%}
figure.side input,figure.side .line{display:none}
figure.side.full{height:min(var(--height),max(360px,calc(100dvh - 266px)));cursor:grab;touch-action:none}
figure.side.full:active{cursor:grabbing}
figure.side.full img{object-fit:none;object-position:var(--focus)}
img,input{position:absolute;inset:0;width:100%;height:100%;display:block}
img{object-fit:contain;pointer-events:none}#original{clip-path:inset(0 calc(100% - var(--split)) 0 0)}
.tag{position:absolute;top:14px;padding:5px 11px;font-size:13px;font-weight:600;background:#111819db;letter-spacing:.03em;border-radius:5px}
.old{left:14px}.new{right:14px;color:var(--gold)}
.line{position:absolute;top:0;bottom:0;left:var(--split);width:2px;background:#fff;box-shadow:0 0 4px #0009;transform:translateX(-50%)}
.line:before{content:"‹  ›";white-space:pre;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font:600 20px/37px Arial;text-align:center;width:37px;border-radius:100%;background:#fff;color:#111;box-shadow:0 2px 16px #0005}
input{margin:0;opacity:0;cursor:ew-resize;touch-action:pan-y}
figure:has(:focus-visible){outline:3px solid var(--gold);outline-offset:-3px}
.hide{display:none}.row{margin:15px 0 12px}.group{gap:7px}#time{margin-left:7px}#note{color:#d0d7d6;margin-top:3px;font-size:14px}
footer{padding-top:12px;border-top:1px solid var(--rule)}
@media(max-width:900px){body{padding-top:12px}header{gap:3px}h1{font-size:19px}nav{gap:4px}button{padding:7px 9px}#note{font-size:13px}.tag{top:7px;padding:4px 7px;font-size:11px}.old{left:7px}.new{right:7px}.line:before{line-height:29px;width:29px}}
@media(max-width:700px){
  figure.side{aspect-ratio:8/9}
  figure.side #original,figure.side #latest{left:0;width:100%;height:50%}
  figure.side #latest{top:50%}
  figure.side .new{left:7px;right:auto;top:calc(50% + 7px)}
}
</style>
</head>
<body>
<main>
<header><h1><b>好房子</b>　同机位画质对照</h1><small id="meta"></small></header>
<nav aria-label="选择机位"></nav>
<div class="stage">
<figure>
  <img id="latest" alt=""><img id="original" alt="">
  <span class="tag old">${old}　${baseline.atlas}²</span><span class="tag new">${latest}　${current.atlas}²</span>
  <span class="line"></span><input id="bar" type="range" min="0" max="100" value="50" aria-label="左侧原版画面比例">
</figure>
</div>
<div class="row">
  <div aria-live="polite"><div class="group"><h2 id="name"></h2><span id="time"></span></div><p id="note"></p></div>
  <div class="group">
    <button id="prev" aria-label="上一组">←</button><span id="count"></span><button id="next" aria-label="下一组">→</button>
    <button id="before">仅${prior ? ' v31' : '极致'}</button><button id="split">滑动对照</button><button id="after">仅 v32</button>
    <button id="both" aria-pressed="false">并排看</button>
    <button id="zoom" aria-pressed="false">原尺寸</button>
  </div>
</div>
<footer><span id="help">拖动分界线　·　A / D 换机位　·　1 / 2 切换版本</span><span>${prior ? '相同机位、时刻、曝光和回路。人物姿态、水面波纹可能略有不同。' : '固定画布和时刻。水波、雨滴和人物姿态可能略有不同。'}</span></footer>
</main>
<script>
const views = ${JSON.stringify(pairs)};
const $ = s=>document.querySelector(s), bar=$('#bar'), stage=$('.stage'), figure=$('figure');
const buttons = views.map((v,i)=>{
  const b = document.createElement('button');
  b.textContent = v.name;
  b.onclick = ()=>openView(i);
  $('nav').append(b);
  return b;
});
const centers = {living:[29,77],west:[69,68],table:[58,69],master:[61,60],quilt:[46,65],
  lamp:[30,52],shelf:[58,51],carpet:[49,65],night:[48,61],exterior:[46,50]};
let focus, drag;
function pan(x,y) {
  focus = [x,y].map(t=>Math.max(0,Math.min(100,t)));
  figure.style.setProperty('--focus',focus[0]+'% '+focus[1]+'%');
}
figure.onpointerdown = e=>{
  if (!figure.matches('.side.full')) return;
  figure.setPointerCapture(e.pointerId);
  drag = {left:e.clientX,top:e.clientY,focus};
};
figure.onpointermove = e=>{
  if (!drag || !figure.hasPointerCapture(e.pointerId)) return;
  const img = $('#original');
  pan(drag.focus[0]-(e.clientX-drag.left)*100/Math.max(1,img.naturalWidth-img.clientWidth),
      drag.focus[1]-(e.clientY-drag.top)*100/Math.max(1,img.naturalHeight-img.clientHeight));
};
figure.onlostpointercapture = ()=>drag=null;
let index = 0;
function openView(i) {
  index = (i+views.length)%views.length;
  const v = views[index];
  pan(...(centers[v.id]||[50,50]));
  buttons.forEach((b,n)=>b.setAttribute('aria-pressed',String(index===n)));
  $('#original').src = v.before;
  $('#latest').src = v.after;
  $('#original').alt = '${old} · '+v.name;
  $('#latest').alt = '${latest} · '+v.name;
  $('#name').textContent = v.name;
  $('#time').textContent = v.hour;
  $('#note').textContent = v.note;
  $('#count').textContent = String(index+1).padStart(2,'0')+' / '+views.length;
}
function locate() {
  const side = figure.matches('.side');
  $('#help').textContent = (side ? (figure.matches('.full') ? '拖动任一图片同步移动' : '选原尺寸同步看细节') : '拖动分界线')+
    '　·　A / D 换机位　·　1 / 2 切换版本';
  if (!side && figure.matches('.full'))
    stage.scrollTo((stage.scrollWidth-stage.clientWidth)*focus[0]/100,(stage.scrollHeight-stage.clientHeight)*focus[1]/100);
  else stage.scrollTo(0,0);
}
function split(x,side=false) {
  const switched = side!==figure.matches('.side');
  figure.classList.toggle('side',side);
  if (switched) locate();
  $('#both').setAttribute('aria-pressed',String(side));
  bar.value = x;
  figure.style.setProperty('--split',x+'%');
  $('.old').classList.toggle('hide',x<18);
  $('.new').classList.toggle('hide',x>82);
  $('.line').classList.toggle('hide',x===0||x===100);
  for (const [id,active] of [['#before',x===100],['#after',x===0],['#split',!side&&x>0&&x<100]])
    $(id).setAttribute('aria-pressed',String(active));
}
bar.oninput = ()=>split(+bar.value);
$('#prev').onclick = ()=>openView(index-1);
$('#next').onclick = ()=>openView(index+1);
$('#before').onclick = ()=>split(100);
$('#after').onclick = ()=>split(0);
$('#split').onclick = ()=>split(50);
$('#both').onclick = ()=>split(50,!figure.classList.contains('side'));
$('#zoom').onclick = ()=>{
  const full = figure.classList.toggle('full');
  $('#zoom').setAttribute('aria-pressed',String(full));
  $('#zoom').textContent = full ? '适应窗口' : '原尺寸';
  locate();
};
$('#latest').onload = function() {
  figure.style.setProperty('--actual',this.naturalWidth+'px');
  figure.style.setProperty('--height',this.naturalHeight+'px');
  locate();
  $('#meta').textContent = views.length+' 组实时渲染　/　'+this.naturalWidth+' × '+this.naturalHeight+'　/　${prior ? '无损 PNG　/　' : ''}关闭自适应';
};
document.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey) return;
  if(e.code==='Digit1') split(100);
  if(e.code==='Digit2') split(0);
  if(e.code==='KeyA') openView(index-1);
  if(e.code==='KeyD') openView(index+1);
  if(e.code==='Space' && e.target.tagName!=='BUTTON') {
    e.preventDefault();
    if(!e.repeat) split(+bar.value===0 ? 100 : 0);
  }
});
openView(0);
split(50);
</script>
</body>
</html>
`;
fs.writeFileSync(dest,html);
console.log(dest,pairs.length+' 组',(fs.statSync(dest).size/1048576).toFixed(2)+' MiB');
