/* 每组图直接嵌入截图原件。浏览对照时不需要服务器、浏览器插件或显卡加速。 */
const fs = require('node:fs');
const path = require('node:path');

const out = path.resolve('export/studio');
const dest = process.argv[2] || path.join(out,'对照.html');
const baseline = JSON.parse(fs.readFileSync(path.join(out,'views.json'),'utf8'))[0];
const version = baseline.samples===256 && baseline.passes===4 ? 'v30' : '同包';
const views = [
  ['living','客厅','14:00','对着落地窗拖动分界线，观察木地板上的窗框倒影、沙发底部和墙角。'],
  ['table','茶几','14:00','靠近看软垫的弧度、滚边和陶器的轮廓，留意物体与桌面接触的位置。'],
  ['shelf','书房','13:00','留意书脊、纸张和细小装帧，以及书架内侧的明暗层次。'],
  ['master','主卧','14:00','对比顶棚底色、被面的绗线、布褶和床尾搭毯。'],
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

function jpeg(quality,id) {
  return 'data:image/jpeg;base64,'+fs.readFileSync(path.join(out,quality+'-'+id+'.jpg')).toString('base64');
}
const pairs = views.map(([id,name,hour,note])=>({id,name,hour,note,before:jpeg('ultra',id),after:jpeg('studio',id)}));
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
.stage{background:#080d0e;overflow:auto;border-radius:6px;max-height:max(360px,calc(100dvh - 243px))}
figure{--split:50%;margin:auto;position:relative;width:min(100%,max(640px,calc((100dvh - 243px)*16/9)));aspect-ratio:16/9;isolation:isolate;user-select:none}
figure.full{width:var(--actual)}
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
</style>
</head>
<body>
<main>
<header><h1><b>好房子</b>　同机位画质对照</h1><small id="meta"></small></header>
<nav aria-label="选择机位"></nav>
<div class="stage">
<figure>
  <img id="latest" alt=""><img id="original" alt="">
  <span class="tag old">${version}　极致</span><span class="tag new">v31　超精细</span>
  <span class="line"></span><input id="bar" type="range" min="0" max="100" value="50" aria-label="左侧极致档画面比例">
</figure>
</div>
<div class="row">
  <div aria-live="polite"><div class="group"><h2 id="name"></h2><span id="time"></span></div><p id="note"></p></div>
  <div class="group">
    <button id="prev" aria-label="上一组">←</button><span id="count"></span><button id="next" aria-label="下一组">→</button>
    <button id="v30">仅极致</button><button id="split">对照</button><button id="v31">仅超精细</button>
    <button id="zoom" aria-pressed="false">原尺寸</button>
  </div>
</div>
<footer><span>拖动画面比较两版　·　按 A、D 换机位　·　按空格切换版本</span><span>固定画布和时刻。水波、雨滴和人物姿态会随播放时间略有差异。</span></footer>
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
let index = 0;
function openView(i) {
  index = (i+views.length)%views.length;
  const v = views[index];
  buttons.forEach((b,n)=>b.setAttribute('aria-pressed',String(index===n)));
  $('#original').src = v.before;
  $('#latest').src = v.after;
  $('#original').alt = '${version} 极致 · '+v.name;
  $('#latest').alt = 'v31 超精细 · '+v.name;
  $('#name').textContent = v.name;
  $('#time').textContent = v.hour;
  $('#note').textContent = v.note;
  $('#count').textContent = String(index+1).padStart(2,'0')+' / '+views.length;
}
function split(x) {
  bar.value = x;
  figure.style.setProperty('--split',x+'%');
  $('.old').classList.toggle('hide',x<18);
  $('.new').classList.toggle('hide',x>82);
  $('.line').classList.toggle('hide',x===0||x===100);
  for (const [id,active] of [['#v30',x===100],['#v31',x===0],['#split',x>0&&x<100]])
    $(id).setAttribute('aria-pressed',String(active));
}
bar.oninput = ()=>split(+bar.value);
$('#prev').onclick = ()=>openView(index-1);
$('#next').onclick = ()=>openView(index+1);
$('#v30').onclick = ()=>split(100);
$('#v31').onclick = ()=>split(0);
$('#split').onclick = ()=>split(50);
$('#zoom').onclick = ()=>{
  const full = figure.classList.toggle('full');
  $('#zoom').setAttribute('aria-pressed',String(full));
  $('#zoom').textContent = full ? '适应窗口' : '原尺寸';
  stage.scrollTo((stage.scrollWidth-stage.clientWidth)*+bar.value/100,(stage.scrollHeight-stage.clientHeight)/2);
};
$('#latest').onload = function() {
  figure.style.setProperty('--actual',this.naturalWidth+'px');
  $('#meta').textContent = views.length+' 组实时渲染　/　'+this.naturalWidth+' × '+this.naturalHeight+'　/　关闭自适应';
};
document.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey) return;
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
console.log(dest,views.length+' 组',(fs.statSync(dest).size/1048576).toFixed(2)+' MiB');
