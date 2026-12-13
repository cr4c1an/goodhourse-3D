/* ============================================================
   建筑摄影实景图集 —— 内嵌视图（无独立页面/模块）
   ============================================================ */
(function () {
  var DATA = [
    { t:'住宅与前庭', cat:'live', env:'上午', e:'sun', img:'renders/live/overview.jpg' },
    { t:'无障碍通行', cat:'live', env:'清晨', e:'sun', img:'renders/live/access.jpg' },
    { t:'客厅采光', cat:'live', env:'上午', e:'sun', img:'renders/live/living.jpg' },
    { t:'蓄水池剖面', cat:'live', env:'雨天', e:'cloud', img:'renders/live/water.jpg' },
    { t:'西侧庭院', cat:'live', env:'黄昏', e:'dusk', img:'renders/live/garden.jpg' },
    { t:'门廊照明', cat:'live', env:'傍晚', e:'dusk', img:'renders/live/entry.jpg' },
    { t:'客厅观影', cat:'live', env:'夜间', e:'dusk', img:'renders/live/lights.jpg' },
    { t:'正立面 45°', cat:'ext', env:'晴天', e:'sun', img:'renders/exterior/E01_front34_day.jpg' },
    { t:'正立面', cat:'ext', env:'晴天', e:'sun', img:'renders/exterior/E02_front_elev.jpg' },
    { t:'入口近景', cat:'ext', env:'晴天', e:'sun', img:'renders/exterior/E03_entry_day.jpg' },
    { t:'背立面 45°', cat:'ext', env:'晴天', e:'sun', img:'renders/exterior/E04_rear34_day.jpg' },
    { t:'庭院', cat:'land', env:'晴天', e:'sun', img:'renders/exterior/E05_courtyard_day.jpg' },
    { t:'鸟瞰', cat:'ext', env:'晴天', e:'sun', img:'renders/exterior/E06_aerial_day.jpg' },
    { t:'正立面 45°', cat:'ext', env:'黄昏', e:'dusk', img:'renders/exterior/E07_front34_sunset.jpg' },
    { t:'正立面 45°', cat:'ext', env:'阴天', e:'cloud', img:'renders/exterior/E08_front34_cloudy.jpg' },
    { t:'客厅', cat:'int', env:'晴天', e:'sun', img:'renders/interior/I01_living.jpg' },
    { t:'餐厅', cat:'int', env:'晴天', e:'sun', img:'renders/interior/I02_dining.jpg' },
    { t:'厨房', cat:'int', env:'晴天', e:'sun', img:'renders/interior/I03_kitchen.jpg' },
    { t:'一层卧室', cat:'int', env:'晴天', e:'sun', img:'renders/interior/I04_bedroom.jpg' },
    { t:'卫生间', cat:'int', env:'晴天', e:'sun', img:'renders/interior/I05_bathroom.jpg' }
  ];

  var gallery = document.getElementById('gallery');
  var grid    = document.getElementById('gGrid');
  var viewer  = document.getElementById('gViewer');
  var gImage  = document.getElementById('gImage') as HTMLImageElement;
  var gCap    = document.getElementById('gCap');
  var gMeta   = document.getElementById('gMeta');
  var btnOpen = document.getElementById('btnGallery');
  var btnTop  = document.getElementById('btnGalleryTop');
  var shown   = DATA.slice();
  var idx     = 0;
  var cat     = 'all';

  btnTop.querySelector('b').textContent = String(DATA.length);
  document.querySelectorAll<HTMLElement>('#gTabs [data-cat]').forEach(tab => {
    const key = tab.dataset.cat;
    tab.querySelector('b').textContent = String(key === 'all' ? DATA.length : DATA.filter(d => d.cat === key).length);
  });

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderGrid() {
    shown = cat === 'all' ? DATA.slice() : DATA.filter(function (d) { return d.cat === cat; });
    grid.innerHTML = shown.map(function (d, i) {
      return '<button class="g-card" data-i="' + i + '" style="animation-delay:' + Math.min(i * 26, 260) + 'ms">' +
        '<img loading="lazy" src="' + d.img + '" alt="' + esc(d.t + ' · ' + d.env) + '">' +
        '<span class="g-meta"><span>' + esc(d.t) + '</span>' +
        '<span class="g-tag ' + d.e + '">' + (d.cat === 'live' ? '实时' : '设计') + ' · ' + esc(d.env) + '</span></span></button>';
    }).join('');
  }

  function openViewer(i) {
    idx = (i + shown.length) % shown.length;
    var d = shown[idx];
    const meta = (d.cat === 'live' ? '实时场景' : '早期设计 · Cycles') + ' · ' + d.env + ' · ' + (idx + 1) + ' / ' + shown.length;
    gMeta.textContent = meta;
    gImage.onload = () => { gMeta.textContent = meta + ' · ' + gImage.naturalWidth + ' × ' + gImage.naturalHeight; };
    gImage.src = d.img;
    gImage.alt = d.t + ' · ' + d.env;
    gCap.textContent = d.t;
    viewer.classList.add('open');
    viewer.setAttribute('aria-hidden', 'false');
    [idx - 1, idx + 1].forEach(function (n) {
      var nd = shown[(n + shown.length) % shown.length];
      if (nd) { var im = new Image(); im.src = nd.img; }
    });
  }

  function closeViewer() {
    viewer.classList.remove('open');
    viewer.setAttribute('aria-hidden', 'true');
  }

  function setEntry(on) {
    btnOpen.classList.toggle('active', on);
    if (btnTop) btnTop.classList.toggle('on', on);
  }

  function openGallery() {
    gallery.classList.add('open');
    gallery.setAttribute('aria-hidden', 'false');
    setEntry(true);
    renderGrid();
    try { history.replaceState(null, '', '#gallery'); } catch (e) {}
  }

  function closeGallery() {
    closeViewer();
    gallery.classList.remove('open');
    gallery.setAttribute('aria-hidden', 'true');
    setEntry(false);
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }

  function toggleGallery() {
    if (gallery.classList.contains('open')) { closeGallery(); } else { openGallery(); }
  }

  btnOpen.addEventListener('click', toggleGallery);
  if (btnTop) btnTop.addEventListener('click', toggleGallery);
  document.getElementById('gClose').addEventListener('click', closeGallery);
  document.getElementById('gVClose').addEventListener('click', closeViewer);
  document.getElementById('gPrev').addEventListener('click', function () { openViewer(idx - 1); });
  document.getElementById('gNext').addEventListener('click', function () { openViewer(idx + 1); });

  document.getElementById('gTabs').addEventListener('click', function (e) {
    var b = (e.target as HTMLElement).closest<HTMLElement>('.g-tab');
    if (!b) return;
    cat = b.dataset.cat;
    Array.prototype.forEach.call(this.children, function (x) { x.classList.toggle('active', x === b); });
    closeViewer();
    renderGrid();
    grid.scrollTop = 0;
  });

  grid.addEventListener('click', function (e) {
    var card = (e.target as HTMLElement).closest<HTMLElement>('.g-card');
    if (card) openViewer(parseInt(card.dataset.i, 10));
  });

  viewer.addEventListener('click', function (e) {
    if (e.target === viewer) closeViewer();
  });

  document.addEventListener('keydown', function (e) {
    if (!gallery.classList.contains('open')) return;
    if (e.key === 'Escape') {
      if (viewer.classList.contains('open')) closeViewer(); else closeGallery();
    } else if (viewer.classList.contains('open')) {
      if (e.key === 'ArrowLeft')  openViewer(idx - 1);
      if (e.key === 'ArrowRight') openViewer(idx + 1);
    }
  });

  var m = location.hash.match(/^#gallery(?:\/(\d+))?$/);
  if (m) {
    openGallery();
    if (m[1]) openViewer(parseInt(m[1], 10) - 1);
  }
})();
