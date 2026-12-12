/* パズドラフュージョンラボ - UI */
(function () {
  'use strict';
  const E = window.PadEngine;
  const ROWS = window.PAD_MONS || [];
  const META = window.PAD_META || {};
  const ENV = window.PAD_ENV || { templates: [], newest: 0 };
  const { ATTR, TYPE_NAME, AWK } = E;
  const $ = (s, el) => (el || document).querySelector(s);
  const byId = new Map(ROWS.map((r) => [r[0], r]));

  // ---------- utils ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kata2hira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const norm = (s) => kata2hira(String(s).normalize('NFKC').toLowerCase());
  const NORM = new Array(ROWS.length);
  const normAt = (i) => NORM[i] || (NORM[i] = norm(ROWS[i][1] + ' ' + ROWS[i][2] + ' ' + ROWS[i][0]));
  const orb = (a, cls) => '<span class="orb o' + a + ' ' + (cls || '') + '">' + (a === 5 ? '回' : a >= 0 ? ATTR[a] : '') + '</span>';
  function skillHtml(desc) {
    return esc(desc).replace(/\[(火|水|木|光|闇|回復)\]/g, (m, a) => orb(a === '回復' ? 5 : ATTR.indexOf(a), 'sm'));
  }
  const plain = (desc) => desc.replace(/\[(火|水|木|光|闇|回復)\]/g, '$1');
  const fmt = (n) => Number(n).toLocaleString('ja-JP');
  let toastTimer;
  function toast(msg) {
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    const t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 2200);
  }
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
  };

  // ---------- icons (外部CDNのアイコンシート。読み込めなければ属性色のプレースホルダー) ----------
  // 新キャラのアイコンが古いCDNキャッシュで欠けることがあるので、GitHub本体を優先し、該当セルが空なら別のソースを試す
  const SHEET_URLS = [
    (n) => 'https://raw.githubusercontent.com/Mapaler/PADDashFormation/master/images/cards_ja/CARDS_' + n + '.PNG',
    (n) => 'https://cdn.jsdelivr.net/gh/Mapaler/PADDashFormation@master/images/cards_ja/CARDS_' + n + '.PNG',
  ];
  const sheetCache = {};
  function sheetImg(n, k) {
    const key = n + '|' + k;
    if (!sheetCache[key]) sheetCache[key] = new Promise((res) => {
      if (k >= SHEET_URLS.length) { res(null); return; }
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => res(img); img.onerror = () => res(null); img.src = SHEET_URLS[k](n);
    });
    return sheetCache[key];
  }
  function cellFilled(img, col, rowi) {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 16;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 2 + col * 102, 2 + rowi * 102, 96, 96, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data; let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++;
      return n > 20;
    } catch (e) { return true; }
  }
  const findCache = {};
  function findSheet(id) {
    if (!findCache[id]) findCache[id] = (async () => {
      const n = String(Math.ceil(id / 100)).padStart(3, '0'), idx = (id - 1) % 100, col = idx % 10, rowi = Math.floor(idx / 10);
      for (let k = 0; k < SHEET_URLS.length; k++) { const img = await sheetImg(n, k); if (img && cellFilled(img, col, rowi)) return img; }
      return null;
    })();
    return findCache[id];
  }
  function iconHtml(row, cls) {
    const id = row[0];
    const a = row[3] >= 0 ? row[3] : 0;
    const ch = Array.from(E.coreName(row[1]))[0] || '?';
    return '<div class="icon a' + a + ' ' + (cls || '') + '" data-icon="' + id + '"><div class="ph">' + esc(ch) + '</div><div class="img"></div></div>';
  }
  function hydrateIcons(root) {
    root.querySelectorAll('[data-icon]').forEach((el) => {
      const id = +el.dataset.icon;
      const idx = (id - 1) % 100, col = idx % 10, rowi = Math.floor(idx / 10);
      findSheet(id).then((sheet) => {
        const img = el.querySelector('.img');
        if (!img || !sheet) return;
        img.style.backgroundImage = 'url("' + sheet.src + '")';
        img.style.backgroundSize = '1066.667% 1066.667%';
        img.style.backgroundPosition = ((2 + col * 102) * 100 / 928) + '% ' + ((2 + rowi * 102) * 100 / 928) + '%';
        img.classList.add('ok');
      });
    });
  }

  // ---------- settings (AI画像) ----------
  const SKEY = 'padfusion.settings.v1';
  const settings = Object.assign({ mode: 'fusion', provider: 'pollinations', openaiKey: '', geminiKey: '', geminiModel: 'gemini-2.5-flash-image', dailyLimit: 10, artUrl: 'https://padmdb.rainbowsite.net/monsterImage4tc.cgi/{id}' }, store.get(SKEY, {}));
  const saveSettings = () => store.set(SKEY, settings);

  // ---------- pickers ----------
  const state = { A: null, B: null, result: null, variant: 0, tab: 0, aiNonce: 0, aiLoaded: false, aiCors: false, aiTried: false, mode: 'fusion', fusionCanvas: null, fusionToken: 0 };
  const pickers = {};
  const TYPE_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8];

  function buildPicker(side) {
    const el = $('#pick' + side);
    el.innerHTML =
      '<h2><span class="tag">' + (side === 'A' ? 'ベース' : '素材') + '</span>' + (side === 'A' ? '1体目のキャラ' : '2体目のキャラ') + '</h2>' +
      '<div class="ta"><input type="search" class="search ta-in" placeholder="名前・Noで検索して選ぶ" autocomplete="off"><div class="ta-list" hidden></div></div>' +
      '<div class="slot" data-slot role="button" tabindex="0" aria-label="図鑑を開く"></div>' +
      '<div class="subrow"><button type="button" class="btn btn-sub open-book">📖 図鑑から選ぶ</button><button type="button" class="btn btn-sub rnd-one">🎲 ランダム</button></div>';
    const inp = $('.ta-in', el), list = $('.ta-list', el);
    let tt;
    inp.addEventListener('input', () => {
      clearTimeout(tt); tt = setTimeout(() => {
        const q = norm(inp.value.trim());
        if (!q) { list.hidden = true; return; }
        const hit = [];
        for (let i = ROWS.length - 1; i >= 0 && hit.length < 8; i--) if (!isMaterial(ROWS[i]) && normAt(i).indexOf(q) >= 0) hit.push(ROWS[i]);
        list.innerHTML = hit.length ? hit.map((r) => '<button type="button" data-id="' + r[0] + '">' + iconHtml(r, 'sm') + '<span>' + esc(r[1]) + '<i> No.' + r[0] + '</i></span></button>').join('') : '<div class="ta-none">該当なし</div>';
        list.hidden = false; hydrateIcons(list);
      }, 120);
    });
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-id]'); if (!b) return;
      select(side, byId.get(+b.dataset.id)); inp.value = ''; list.hidden = true;
    });
    document.addEventListener('click', (e) => { if (!el.contains(e.target)) list.hidden = true; });
    $('.rnd-one', el).addEventListener('click', () => select(side, randomRow()));
    pickers[side] = { el };
    $('.open-book', el).addEventListener('click', () => openBook(side));
    const slot = $('[data-slot]', el);
    slot.addEventListener('click', (e) => { if (!e.target.closest('.clear')) openBook(side); });
    slot.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openBook(side); } });
    renderSlot(side);
  }

  function renderSlot(side) {
    const slot = $('[data-slot]', pickers[side].el);
    const r = state[side];
    if (!r) { slot.className = 'slot'; slot.innerHTML = '<span class="empty">タップして図鑑から選ぶ</span>'; return; }
    const attrs = [r[3], r[4], r[5]].filter((a) => a >= 0);
    const types = [r[6], r[7], r[8]].filter((t) => t >= 0).map((t) => TYPE_NAME[t]).join('/');
    slot.className = 'slot filled';
    slot.innerHTML = iconHtml(r) + '<div class="meta"><div class="nm">' + esc(r[1]) + '</div><div class="sub">' +
      attrs.map((a) => orb(a, 'sm')).join('') + ' ' + esc(types) + ' ・ ★' + r[9] + ' ・ No.' + r[0] + '</div></div><button class="clear" type="button" aria-label="選択を解除">×</button>';
    hydrateIcons(slot);
    $('.clear', slot).addEventListener('click', () => select(side, null));
  }

  function select(side, row) {
    state[side] = row;
    renderSlot(side); updateReady();
    // ポケモン合成サイトのように、2体そろったら自動で合成
    if (state.A && state.B && !autoOff) { state.variant = 0; fuse(!$('#stage').hidden ? false : true, 0); }
  }
  let autoOff = false;
  const randomRow = () => { const ok = ROWS.filter((r) => r[9] >= 5 && !(E.MATERIAL_TYPES.has(r[6]) && r[7] < 0)); return ok[Math.floor(Math.random() * ok.length)]; };
  function updateReady() {
    const ready = !!(state.A && state.B);
    const btn = $('#btnFuse');
    btn.disabled = !ready; btn.classList.toggle('ready', ready);
    $('#hint').textContent = ready ? '2体そろいました。どちらかを選び直すと自動で合成し直します(ベース=主属性、素材=副属性)' : 'キャラを2体選ぶと自動で合成します(検索・図鑑・ランダムどれでもOK)';
  }

  // ---------- 図鑑 (モンスターBOOK) ----------
  const SORTS = {
    id: ['No.', (r) => r[0]], rar: ['レア度', (r) => r[9]], hp: ['HP', (r) => r[11]], atk: ['攻撃力', (r) => r[12]],
    rcv: ['回復力', (r) => r[13]], cost: ['コスト', (r) => r[10]], name: ['名前(五十音)', null],
  };
  const collator = new Intl.Collator('ja');
  const NAMEKEY = new Array(ROWS.length);
  const nameKey = (i) => NAMEKEY[i] || (NAMEKEY[i] = kata2hira(E.coreName(ROWS[i][1]).normalize('NFKC').replace(/^[^\p{L}\p{N}]+/u, '')));
  const isMaterial = (r) => [r[6], r[7], r[8]].filter((t) => t >= 0).every((t) => E.MATERIAL_TYPES.has(t));
  const book = { el: null, side: 'A', q: '', attrs: new Set(), type: 0, rar: 0, ult: false, mat: false, assist: 'all', sort: 'id', dir: -1, list: [], shown: 0, tmp: null, tio: null, sio: null };
  const PAGE = 72;

  function buildBook() {
    const el = book.el = document.createElement('div');
    el.className = 'book'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'モンスターBOOK');
    el.innerHTML =
      '<div class="bk-head"><div class="bk-title">📖 モンスターBOOK<small class="bk-side"></small></div><button type="button" class="bk-close" aria-label="閉じる">✕</button></div>' +
      '<div class="bk-tools">' +
      '<input class="bk-search search" type="search" placeholder="名前・ID・ひらがなで検索" aria-label="キャラ検索" autocomplete="off">' +
      '<div class="radios" role="radiogroup" aria-label="アシスト絞り込み">' + [['all', 'すべて'], ['yes', 'アシスト可'], ['no', 'アシスト不可'], ['wpn', '武器のみ']].map((x, i) => '<label class="rad"><input type="radio" name="bkAssist" value="' + x[0] + '"' + (i ? '' : ' checked') + '><span>' + x[1] + '</span></label>').join('') + '</div>' +
      '<div class="filters">' +
      '<select class="chip bk-sort" aria-label="並び替え">' + Object.keys(SORTS).map((k) => '<option value="' + k + '">' + SORTS[k][0] + '</option>').join('') + '</select>' +
      '<button type="button" class="chip bk-dir" aria-label="昇順・降順の切り替え"></button>' +
      ATTR.map((a, i) => '<button type="button" class="chip" data-attr="' + i + '" aria-label="' + a + '属性">' + orb(i, 'sm') + '</button>').join('') +
      '<select class="chip bk-type" aria-label="タイプ"><option value="">タイプ</option>' + TYPE_OPTIONS.map((t) => '<option value="' + t + '">' + TYPE_NAME[t] + '</option>').join('') + '</select>' +
      '<select class="chip bk-rar" aria-label="レア度"><option value="0">★すべて</option><option value="5">★5以上</option><option value="6">★6以上</option><option value="7">★7以上</option><option value="8">★8以上</option><option value="9">★9以上</option></select>' +
      '<button type="button" class="chip bk-ult">究極進化のみ</button>' +
      '<button type="button" class="chip bk-mat">素材系も表示</button>' +
      '</div><div class="cnt bk-cnt"></div></div>' +
      '<div class="bk-scroll"><div class="bk-grid"></div><div class="bk-sentinel"></div></div>' +
      '<div class="bk-bar"><div class="bk-sel"></div><button type="button" class="btn btn-fuse bk-ok" disabled>決定</button></div>';
    document.body.appendChild(el);

    const grid = $('.bk-grid', el), scroll = $('.bk-scroll', el);
    book.tio = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { hydrateIcons(e.target); book.tio.unobserve(e.target); } }), { root: scroll, rootMargin: '300px' });
    book.sio = new IntersectionObserver((es) => { if (es[0].isIntersecting && book.shown < book.list.length) { appendTiles(); book.sio.unobserve(es[0].target); book.sio.observe(es[0].target); } }, { root: scroll, rootMargin: '400px' });
    book.sio.observe($('.bk-sentinel', el));

    let t;
    $('.bk-search', el).addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { book.q = norm(e.target.value.trim()); applyBook(); }, 140); });
    $('.bk-sort', el).addEventListener('change', (e) => {
      book.sort = e.target.value;
      if (book.sort === 'name') book.dir = 1; else if (book.sort !== 'id') book.dir = -1; else book.dir = -1;
      applyBook();
    });
    $('.bk-dir', el).addEventListener('click', () => { book.dir = -book.dir; applyBook(); });
    el.querySelectorAll('[data-attr]').forEach((b) => b.addEventListener('click', () => {
      const a = +b.dataset.attr; if (book.attrs.has(a)) book.attrs.delete(a); else book.attrs.add(a);
      b.classList.toggle('on', book.attrs.has(a)); applyBook();
    }));
    $('.bk-type', el).addEventListener('change', (e) => { book.type = +e.target.value || 0; applyBook(); });
    $('.bk-rar', el).addEventListener('change', (e) => { book.rar = +e.target.value || 0; applyBook(); });
    $('.bk-ult', el).addEventListener('click', (e) => { book.ult = !book.ult; e.currentTarget.classList.toggle('on', book.ult); applyBook(); });
    $('.bk-mat', el).addEventListener('click', (e) => { book.mat = !book.mat; e.currentTarget.classList.toggle('on', book.mat); applyBook(); });
    el.querySelectorAll('[name=bkAssist]').forEach((x) => x.addEventListener('change', () => { book.assist = x.value; applyBook(); }));
    $('.bk-close', el).addEventListener('click', closeBook);
    $('.bk-ok', el).addEventListener('click', confirmBook);
    grid.addEventListener('click', (e) => {
      const tile = e.target.closest('.tile'); if (!tile) return;
      book.tmp = byId.get(+tile.dataset.id);
      grid.querySelectorAll('.tile.sel').forEach((x) => x.classList.remove('sel'));
      tile.classList.add('sel'); updateBar();
    });
    grid.addEventListener('dblclick', (e) => { if (e.target.closest('.tile') && book.tmp) confirmBook(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !book.el.hidden) closeBook(); });
  }

  function openBook(side) {
    if (!book.el) buildBook();
    book.side = side; book.tmp = state[side];
    $('.bk-side', book.el).textContent = side === 'A' ? ' ベース選択' : ' 素材選択';
    book.el.hidden = false; document.body.classList.add('noscroll');
    applyBook(); updateBar();
    if (window.matchMedia && matchMedia('(hover: hover)').matches) $('.bk-search', book.el).focus({ preventScroll: true });
  }
  function closeBook() { book.el.hidden = true; document.body.classList.remove('noscroll'); }
  function confirmBook() { if (!book.tmp) return; select(book.side, book.tmp); closeBook(); }

  function updateBar() {
    const r = book.tmp, bar = $('.bk-sel', book.el);
    $('.bk-ok', book.el).disabled = !r;
    if (!r) { bar.innerHTML = '<span class="empty">キャラをタップして選んでください</span>'; return; }
    const attrs = [r[3], r[4], r[5]].filter((a) => a >= 0);
    bar.innerHTML = iconHtml(r, 'sm') + '<div class="meta"><div class="nm">' + esc(r[1]) + '</div><div class="sub">' + attrs.map((a) => orb(a, 'sm')).join('') + ' ' +
      esc([r[6], r[7], r[8]].filter((t) => t >= 0).map((t) => TYPE_NAME[t]).join('/')) + ' ★' + r[9] + ' No.' + r[0] + ' ・ HP ' + fmt(r[11]) + ' 攻撃 ' + fmt(r[12]) + ' 回復 ' + fmt(r[13]) + '</div></div>';
    hydrateIcons(bar);
  }

  function applyBook() {
    const idx = [];
    for (let i = 0; i < ROWS.length; i++) {
      const r = ROWS[i];
      if (book.attrs.size && !(book.attrs.has(r[3]) || book.attrs.has(r[4]))) continue;
      if (book.type && r[6] !== book.type && r[7] !== book.type && r[8] !== book.type) continue;
      if (book.rar && r[9] < book.rar) continue;
      if (book.ult && !(r[15] & 1)) continue;
      if (book.assist === 'yes' && !(r[15] & 4)) continue;
      if (book.assist === 'no' && (r[15] & 4)) continue;
      if (book.assist === 'wpn' && !(r[15] & 8)) continue;
      if (!book.mat && isMaterial(r)) continue;
      if (book.q && normAt(i).indexOf(book.q) < 0) continue;
      idx.push(i);
    }
    const dir = book.dir;
    if (book.sort === 'name') idx.sort((a, b) => dir * collator.compare(nameKey(a), nameKey(b)) || (a - b));
    else { const f = SORTS[book.sort][1]; idx.sort((a, b) => dir * (f(ROWS[a]) - f(ROWS[b])) || dir * (a - b)); }
    book.list = idx; book.shown = 0;
    $('.bk-sort', book.el).value = book.sort;
    $('.bk-dir', book.el).textContent = dir > 0 ? '▲ 昇順' : '▼ 降順';
    $('.bk-cnt', book.el).textContent = fmt(idx.length) + '体が該当';
    const grid = $('.bk-grid', book.el);
    grid.innerHTML = '';
    $('.bk-scroll', book.el).scrollTop = 0;
    if (!idx.length) { grid.innerHTML = '<div class="bk-empty">該当するキャラがいません</div>'; return; }
    appendTiles();
  }

  function tileLabel(r) {
    switch (book.sort) {
      case 'hp': return 'HP ' + fmt(r[11]);
      case 'atk': return '攻 ' + fmt(r[12]);
      case 'rcv': return '回 ' + fmt(r[13]);
      case 'cost': return 'コスト' + r[10];
      case 'rar': return '★' + r[9] + ' No.' + r[0];
      default: return 'No.' + r[0];
    }
  }
  function appendTiles() {
    const grid = $('.bk-grid', book.el);
    const end = Math.min(book.list.length, book.shown + PAGE);
    const tpl = document.createElement('template');
    let h = '';
    for (let i = book.shown; i < end; i++) {
      const r = ROWS[book.list[i]];
      h += '<button type="button" class="tile' + (book.tmp && book.tmp[0] === r[0] ? ' sel' : '') + '" data-id="' + r[0] + '" title="' + esc(r[1]) + '">' +
        iconHtml(r, 'bk') + '<span class="tn">' + esc(tileLabel(r)) + '</span></button>';
    }
    tpl.innerHTML = h;
    const tiles = Array.from(tpl.content.children);
    grid.appendChild(tpl.content);
    tiles.forEach((t) => book.tio.observe(t));
    book.shown = end;
  }

  // ---------- emblem (生成アバター: 属性色のオリジナル意匠) ----------
  const PALETTE = [
    ['#ff9a8c', '#ff4b3a', '#7a0d05'], ['#94ccff', '#2f9bff', '#07388a'], ['#a3f0b4', '#35c75a', '#0a5a1f'],
    ['#fff3a3', '#ffd83a', '#8a6200'], ['#d9a8ff', '#a24bff', '#40087a'],
  ];
  function emblemSvg(r, withText) {
    const rng = E.makeRng('emblem' + r.seed);
    const m = PALETTE[r.attrs[0]] || PALETTE[0];
    const s = PALETTE[r.attrs[1] >= 0 ? r.attrs[1] : r.attrs[0]] || PALETTE[0];
    const t3 = r.attrs[2] >= 0 ? PALETTE[r.attrs[2]] : null;
    let rays = '';
    const n = 10 + Math.floor(rng() * 6);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * 360 + rng() * 8;
      rays += '<polygon points="150,150 138,-20 162,-20" fill="' + s[0] + '" opacity="' + (0.1 + rng() * 0.18).toFixed(2) + '" transform="rotate(' + ang.toFixed(1) + ' 150 150)"/>';
    }
    let sparks = '';
    for (let i = 0; i < 14; i++) {
      const x = 10 + rng() * 280, y = 10 + rng() * 280, sz = 2 + rng() * 5;
      sparks += '<path d="M' + x + ' ' + (y - sz * 2) + 'L' + (x + sz * .6) + ' ' + (y - sz * .6) + 'L' + (x + sz * 2) + ' ' + y + 'L' + (x + sz * .6) + ' ' + (y + sz * .6) + 'L' + x + ' ' + (y + sz * 2) + 'L' + (x - sz * .6) + ' ' + (y + sz * .6) + 'L' + (x - sz * 2) + ' ' + y + 'L' + (x - sz * .6) + ' ' + (y - sz * .6) + 'Z" fill="#fff" opacity="' + (0.4 + rng() * 0.5).toFixed(2) + '"/>';
    }
    const wing = (dir) => {
      const sx = dir * 1;
      return '<path d="M' + (150 + sx * 40) + ' 150 C ' + (150 + sx * 120) + ' 60, ' + (150 + sx * 150) + ' 110, ' + (150 + sx * 140) + ' 190 C ' + (150 + sx * 100) + ' 160, ' + (150 + sx * 80) + ' 180, ' + (150 + sx * 40) + ' 175 Z" fill="url(#wg)" opacity=".85" stroke="' + s[2] + '" stroke-width="3"/>';
    };
    const satellite = (cx, cy, p) => '<circle cx="' + cx + '" cy="' + cy + '" r="22" fill="' + p[1] + '" stroke="#fff" stroke-width="4"/><circle cx="' + (cx - 7) + '" cy="' + (cy - 8) + '" r="7" fill="#fff" opacity=".6"/>';
    const ch = Array.from(r.baseName)[0] || '?';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" role="img" aria-label="合成キャラのイメージ">' +
      '<defs><radialGradient id="bg" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="' + m[1] + '"/><stop offset=".6" stop-color="' + m[2] + '"/><stop offset="1" stop-color="#050a24"/></radialGradient>' +
      '<radialGradient id="ob" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="' + m[0] + '"/><stop offset=".7" stop-color="' + m[1] + '"/><stop offset="1" stop-color="' + m[2] + '"/></radialGradient>' +
      '<linearGradient id="wg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + s[0] + '"/><stop offset="1" stop-color="' + s[1] + '"/></linearGradient></defs>' +
      '<rect width="300" height="300" fill="url(#bg)"/>' + rays + wing(-1) + wing(1) +
      '<circle cx="150" cy="150" r="98" fill="none" stroke="' + s[0] + '" stroke-width="8" stroke-dasharray="4 14" stroke-linecap="round" opacity=".9"/>' +
      '<circle cx="150" cy="150" r="82" fill="url(#ob)" stroke="#fff" stroke-width="5"/>' +
      '<ellipse cx="122" cy="112" rx="26" ry="14" fill="#fff" opacity=".55" transform="rotate(-30 122 112)"/>' +
      satellite(56, 236, s) + satellite(244, 236, t3 || m) + sparks +
      (withText ? '<text x="150" y="176" text-anchor="middle" font-size="84" font-weight="900" font-family="\'Noto Sans JP\', sans-serif" fill="#fff" stroke="' + m[2] + '" stroke-width="9" paint-order="stroke" style="paint-order:stroke">' + esc(ch) + '</text>' : '') +
      '</svg>';
  }

  // ---------- スプライト (覚醒/潜在/タイプのアイコン。外部CDN。読めなければ文字アイコンで代替) ----------
  const SPRITE_BASE = [
    'https://cdn.jsdelivr.net/gh/Mapaler/PADDashFormation@master/images/',
    'https://raw.githubusercontent.com/Mapaler/PADDashFormation/master/images/',
  ];
  const spritePromises = {};
  function loadSprite(name) {
    if (!spritePromises[name]) {
      spritePromises[name] = new Promise((res) => {
        let i = 0;
        const next = () => {
          if (i >= SPRITE_BASE.length) { res(null); return; }
          const url = SPRITE_BASE[i++] + name;
          const img = new Image(); img.crossOrigin = 'anonymous';
          img.onload = () => res({ url, img }); img.onerror = next; img.src = url;
        };
        next();
      });
    }
    return spritePromises[name];
  }
  function initSprites() {
    [['awoken.png', 'awoken'], ['icon-latent.png', 'latent'], ['type.png', 'type']].forEach(([f, k]) => loadSprite(f).then((s) => {
      if (!s) return;
      document.documentElement.style.setProperty('--sp-' + k, 'url("' + s.url + '")');
      document.documentElement.classList.add('sp-' + k);
    }));
  }
  const awIcon = (id, cls) => {
    const a = AWK[id];
    return '<span class="aw ' + (cls || '') + '" style="--i:' + id + '" title="' + esc(a ? a[0] : '覚醒' + id) + '"><i class="c-' + (a ? a[2] : 'misc') + '">' + esc(a ? a[1] : '?') + '</i></span>';
  };
  const typeIcon = (t) => '<span class="ty" style="--i:' + t + '" title="' + esc(TYPE_NAME[t] || '') + '"><i>' + esc((TYPE_NAME[t] || '').slice(0, 2)) + '</i></span>';
  const latIcon = (id, w) => '<span class="lt w' + (w || 1) + '"><b style="--i:' + id + '"></b></span>';

  // ---------- 合成① 図鑑フュージョン (図鑑のアイコン画像をブラウザ内で合成。無料・即時) ----------
  async function cardIcon(id) {
    const img = await findSheet(id);
    if (!img) return null;
    const idx = (id - 1) % 100;
    return { img, sx: (idx % 10) * 102 + 2, sy: Math.floor(idx / 10) * 102 + 2 };
  }
  // 全身(キャラ全体)画像: ①ユーザーが読み込んだ画像 ②設定のURLテンプレート の順に探し、無ければアイコンで代替
  if (/cloudfront\.net/.test(settings.artUrl || '')) settings.artUrl = 'https://padmdb.rainbowsite.net/monsterImage4tc.cgi/{id}';
  let bgP = null;
  const cardBg = () => (bgP || (bgP = loadImg('art/_bg.png', true)));
  const LOCAL_ART = new Set(window.PAD_ART_IDS || []);
  const userArt = {}, artCache = {}, artState = {};
  function loadImg(url, cors) { return new Promise((res) => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => res(null); i.src = url; }); }
  async function loadArt(id) {
    if (userArt[id]) return userArt[id];
    // リポジトリ内に保存した全身画像(art/{No}.webp)を最優先。同一サイトなのでCORSの問題がない
    if (LOCAL_ART.has(id)) {
      if (!('L' + id in artCache)) artCache['L' + id] = loadImg('art/' + id + '.webp', true).then((im) => { artState[id] = im ? 'ok' : 'none'; return im; });
      const im = await artCache['L' + id]; if (im) return im;
    }
    const t = (settings.artUrl || '').trim(); if (!t) return null;
    if (!(id in artCache)) {
      const url = t.replace('{id5}', String(id).padStart(5, '0')).replace('{id}', String(id));
      artCache[id] = loadImg(url, true).then(async (im) => {
        if (im && im.naturalWidth > 100) { artState[id] = 'ok'; return im; }
        // CORS不許可でも表示だけはできるか確認(合成には使えない)
        const raw = await loadImg(url, false);
        artState[id] = raw ? 'cors' : 'none'; return null;
      });
    }
    return artCache[id];
  }
  const cutCache = new Map();
  async function buildFusion(r) {
    const used = [];
    const mk = async (p) => {
      const ck = p.id;
      if (cutCache.has(ck)) { const c = cutCache.get(ck); used.push(c.tag); return c.v; }
      const out = await mk0(p); if (out) cutCache.set(ck, { v: out, tag: used[used.length - 1] }); return out;
    };
    const mk0 = async (p) => {
      const art = await loadArt(p.id), row = byId.get(p.id);
      let cut;
      if (art) { try { const bg = art.naturalWidth / art.naturalHeight > 1.7 && art.naturalWidth / art.naturalHeight < 2.1 ? await cardBg() : null; cut = bg ? PadFusion.segmentCard(art, bg) : PadFusion.segment(art, 0, 0, art.naturalWidth, art.naturalHeight); if (cut.ok) used.push('全身'); else { cut = null; artState[p.id] = 'bad'; } } catch (e) { cut = null; artState[p.id] = 'bad'; } }
      if (!cut) { const ic = await cardIcon(p.id); if (!ic) return null; cut = PadFusion.segment(ic.img, ic.sx, ic.sy); used.push('アイコン'); }
      return { cut, name: p.name + ' ' + (row[2] || ''), weapon: !!(row[15] & 8) };
    };
    let [A, B] = await Promise.all([mk(r.parents[0]), mk(r.parents[1])]);
    if (!A || !B) return null;
    if (state.flip) [A, B] = [B, A];   // 土台(ベース)を入れ替えた逆パターン
    const m = PALETTE[r.attrs[0]] || PALETTE[0], sc = PALETTE[r.attrs[1] >= 0 ? r.attrs[1] : r.attrs[0]] || PALETTE[0];
    const res = PadFusion.compose({ W: 512, pal: m, pal2: sc, types: r.types, rng: E.makeRng('fusion' + r.seed), A, B });
    res.canvas.dataset.label = res.label; res.canvas.dataset.src = used.join('/');
    return res.canvas;
  }
  function runFusion(r) {
    const token = ++state.fusionToken;
    return buildFusion(r).then((c) => {
      if (!c || token !== state.fusionToken || state.result !== r) return;
      state.fusionCanvas = c;
      const slot = $('.pd-art .fusion'); if (slot) { slot.innerHTML = ''; slot.appendChild(c); }
      const kb = $('.pd-kind'); if (kb) { kb.textContent = '合成: ' + c.dataset.label; kb.hidden = false; }
      const why = (p) => (userArt[p.id] ? '読込画像' : artState[p.id] === 'ok' ? '全身画像' : artState[p.id] === 'bad' ? '全身絵として切り抜けず(アイコン使用)' : artState[p.id] === 'cors' ? '取得先が読み込み不許可(アイコン使用)' : '取得できず(アイコン使用)');
      const nt0 = $('.pd-artnote'); if (nt0) nt0.dataset.detail = r.parents.map((p, i) => 'AB'[i] + ': ' + why(p)).join(' / ');
      const nt = $('.pd-artnote'); if (nt) { const [a, b] = c.dataset.src.split('/'); nt.textContent = '素材画像 ' + nt.dataset.detail; }
      showMode(state.mode);
    });
  }

  // ---------- 合成② AI創造 (画像生成API) ----------
  // 親キャラの名前・画像は使わず、属性・タイプ・レア度から「新規の」モンスター画像を生成する。
  const AI_ATTR = ['fire', 'water', 'nature and forest', 'holy light', 'dark shadow'];
  const AI_COLOR = ['crimson red and orange flames', 'deep blue and cyan water', 'emerald green foliage', 'golden radiant light', 'purple and black darkness'];
  const AI_TYPE = {
    1: 'a balanced hybrid creature wearing elegant ornate armor',
    2: 'a towering guardian beast with a massive sturdy body',
    3: 'a graceful healing spirit with soft wings and a gentle glowing aura',
    4: 'a majestic dragon with horns, shining scales and large wings',
    5: 'a divine deity with a halo, sacred ornaments and flowing robes',
    6: 'a fierce warrior beast with sharp claws and bladed armor',
    7: 'a menacing demon with curved horns, dark wings and sharp features',
    8: 'a mechanical being with metallic plates, gears and a glowing energy core',
  };
  function aiPrompt(r) {
    const attrs = r.attrs.filter((a) => a >= 0);
    const motifs = r.types.slice(0, 2).map((t) => AI_TYPE[t]).filter(Boolean);
    return 'original monster character illustration in the style of a Japanese puzzle and monster-collecting mobile game card art, ' + (r.rarity >= 8 ? 'ultimate evolved legendary form, ' : 'rare form, ') +
      (motifs.length ? motifs.join(' fused with ') : 'a mysterious creature') + ', elemental theme of ' + attrs.map((a) => AI_ATTR[a]).join(' and ') +
      ', color palette of ' + attrs.slice(0, 2).map((a) => AI_COLOR[a]).join(' and ') +
      ', fusion chimera, full body, dynamic pose, centered, detailed anime fantasy art, glowing aura, plain dark gradient background, high quality, no text, no watermark';
  }
  const aiSeed = (r) => (E.hashSeed(r.seed) + (state.aiNonce || 0) * 7919) % 1000000;
  const pollUrl = (r) => 'https://image.pollinations.ai/prompt/' + encodeURIComponent(aiPrompt(r)) + '?width=768&height=768&model=flux&nologo=true&private=true&seed=' + aiSeed(r);
  let aiToken = 0;

  const USAGE_KEY = 'padfusion.usage.v1';
  const todayStr = () => new Date().toLocaleDateString('sv-SE');
  const usage = () => { const u = store.get(USAGE_KEY, {}); return u.d === todayStr() ? u : { d: todayStr(), n: 0 }; };
  const bumpUsage = () => { const u = usage(); u.n++; store.set(USAGE_KEY, u); };
  const dailyLimit = () => (settings.dailyLimit > 0 ? settings.dailyLimit : Infinity);
  const PROV_NAME = { pollinations: '無料(Pollinations)', gemini: 'Gemini', openai: 'OpenAI' };

  function friendlyError(prov, status, msg) {
    const m = String(msg || '');
    if (prov === 'gemini') {
      if (status === 429 || /quota|RESOURCE_EXHAUSTED|limit: 0/i.test(m)) return 'Geminiの画像生成は無料枠では使えません(有料プランが必要)';
      if (/API key/i.test(m)) return 'GeminiのAPIキーが正しくありません';
      if (status === 403) return 'Geminiのキーに画像生成の権限がありません';
      if (status === 404) return 'Geminiのモデル名が見つかりません(⚙で変更)';
    }
    if (prov === 'openai') {
      if (/credit|billing|quota/i.test(m)) return 'OpenAIのクレジットが不足しています';
      if (status === 401) return 'OpenAIのAPIキーが正しくありません';
      if (status === 403 || /verif/i.test(m)) return 'OpenAIの組織認証が必要です(gpt-image-1)';
    }
    return (PROV_NAME[prov] || prov) + ': ' + (m || '生成に失敗しました').slice(0, 60);
  }
  function setAiStatus(kind, msg, prov) {
    const s = $('.ai-status'); if (!s) return;
    s.hidden = kind === 'ok' || kind === 'off';
    s.className = 'ai-status ' + kind;
    s.innerHTML = kind === 'loading' ? '<i class="spin"></i><span>' + esc(msg) + '</span>' :
      kind === 'err' ? '<span>' + esc(msg) + '</span>' + (prov && prov !== 'pollinations' ? '<button type="button" data-act="ai-free">無料で生成</button>' : '<button type="button" data-act="ai">再試行</button>') : '';
  }
  async function startAi(r, force) {
    const box = $('.pd-art'); if (!box) return;
    const img = $('.ai', box);
    const token = ++aiToken;
    img.classList.remove('ok'); box.classList.remove('has-ai'); state.aiLoaded = false;
    showMode(state.mode);
    const prov = force || settings.provider;
    if (usage().n >= dailyLimit()) { setAiStatus('err', '本日の生成上限(' + dailyLimit() + '枚)に達しました。⚙で変更できます', 'pollinations'); return; }
    if (prov === 'gemini' && !settings.geminiKey) { setAiStatus('err', 'GeminiのAPIキーが未設定です(右上の⚙で設定)', prov); return; }
    if (prov === 'openai' && !settings.openaiKey) { setAiStatus('err', 'OpenAIのAPIキーが未設定です(右上の⚙で設定)', prov); return; }
    setAiStatus('loading', 'AI画像を生成中…(' + PROV_NAME[prov] + ' / 10〜30秒ほど)');
    bumpUsage();
    let timer;
    const ok = (cors) => { if (token !== aiToken) return; clearTimeout(timer); state.aiLoaded = true; state.aiCors = cors; img.classList.add('ok'); box.classList.add('has-ai'); setAiStatus('ok'); showMode('ai'); };
    const fail = (msg) => { if (token !== aiToken) return; clearTimeout(timer); setAiStatus('err', msg || 'AI画像を生成できませんでした', prov); };
    timer = setTimeout(() => { if (!state.aiLoaded) fail('生成に時間がかかっています'); }, 120000);
    try {
      if (prov === 'gemini' || prov === 'openai') {
        let res, j;
        if (prov === 'gemini') {
          res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(settings.geminiModel || 'gemini-2.5-flash-image') + ':generateContent', {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.geminiKey },
            body: JSON.stringify({ contents: [{ parts: [{ text: aiPrompt(r) }] }], generationConfig: { responseModalities: ['IMAGE'] } }),
          });
          j = await res.json().catch(() => ({}));
          if (!res.ok) throw Object.assign(new Error((j.error && j.error.message) || ''), { status: res.status });
          const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
          const p = parts.find((x) => x.inlineData || x.inline_data);
          const d = p && (p.inlineData || p.inline_data);
          if (!d) throw new Error('画像が返されませんでした');
          img.onload = () => ok(true); img.onerror = () => fail();
          img.src = 'data:' + (d.mimeType || d.mime_type || 'image/png') + ';base64,' + d.data;
        } else {
          res = await fetch('https://api.openai.com/v1/images/generations', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + settings.openaiKey },
            body: JSON.stringify({ model: 'gpt-image-1', prompt: aiPrompt(r), size: '1024x1024', n: 1 }),
          });
          j = await res.json().catch(() => ({}));
          if (!res.ok || j.error) throw Object.assign(new Error((j.error && j.error.message) || ''), { status: res.status });
          const d = j.data && j.data[0]; if (!d) throw new Error('画像が返されませんでした');
          img.onload = () => ok(true); img.onerror = () => fail();
          img.src = d.b64_json ? 'data:image/png;base64,' + d.b64_json : d.url;
        }
        return;
      }
      // 無料: Pollinations (キー不要)。CORSで失敗したらcrossoriginなしで再試行(画像保存は図鑑合成にフォールバック)
      let n = 0;
      const attempt = () => {
        if (token !== aiToken) return;
        n++;
        const cors = n === 1;
        if (cors) img.setAttribute('crossorigin', 'anonymous'); else img.removeAttribute('crossorigin');
        img.onload = () => ok(cors);
        img.onerror = () => { if (token !== aiToken) return; if (n >= 3) fail(); else setTimeout(attempt, n === 1 ? 0 : 3000); };
        img.src = pollUrl(r) + (n > 1 ? '&retry=' + n : '');
      };
      attempt();
    } catch (e) { fail(friendlyError(prov, e.status, e.message)); }
  }

  // ---------- 設定ダイアログ ----------
  function buildSettings() {
    const d = document.createElement('dialog');
    d.className = 'settings';
    d.innerHTML =
      '<form method="dialog"><h3>⚙ AI画像生成の設定</h3>' +
      '<p class="note">「② AI創造」で使う画像生成サービスを選びます。①図鑑フュージョンは設定不要・無料です。</p>' +
      '<label class="opt"><input type="radio" name="stProv" value="pollinations"> 無料・キー不要(Pollinations)</label>' +
      '<label class="opt"><input type="radio" name="stProv" value="gemini"> Gemini(自分のAPIキー)</label>' +
      '<div class="subset" data-for="gemini"><input type="password" id="stGKey" class="search" placeholder="Gemini APIキー (AIza...)" autocomplete="off">' +
      '<input type="text" id="stGModel" class="search" placeholder="モデル名 (既定: gemini-2.5-flash-image)" autocomplete="off">' +
      '<p class="note">※ Geminiの画像生成モデルは、無料枠では使えない(limit: 0)ことがあります。その場合は有料プランの設定が必要です。</p></div>' +
      '<label class="opt"><input type="radio" name="stProv" value="openai"> OpenAI(自分のAPIキー / gpt-image-1)</label>' +
      '<div class="subset" data-for="openai"><input type="password" id="stOKey" class="search" placeholder="OpenAI APIキー (sk-...)" autocomplete="off">' +
      '<p class="note">※ クレジットが残っていないと生成できません。</p></div>' +
      '<hr><label class="opt">全身画像のURL(任意) <input type="text" id="stArt" class="search" placeholder="例: https://padmdb.rainbowsite.net/monsterImage4tc.cgi/{id}"></label><p class="note">{id} {id5}(5桁)を図鑑Noに置換します。CORS許可がある画像のみ使えます。読み込めない場合は図鑑アイコンで合成します。</p><hr>' +
      '<label class="opt">1日の生成上限 <input type="number" id="stLimit" min="0" max="200" class="search num"> 枚(0=無制限)</label>' +
      '<p class="note" id="stUsage"></p>' +
      '<p class="note">APIキーはこのブラウザの中にだけ保存され、開発者のサーバーには送られません(サーバー自体がありません)。共用PCでは入力しないでください。</p>' +
      '<p class="note">画像は属性・タイプ・レア度から作る新規イメージで、元キャラの名前や画像は使いません。外部の画像生成サービスにプロンプトが送信されます。</p>' +
      '<button class="btn btn-sub" value="close">閉じる</button></form>';
    document.body.appendChild(d);
    const sync = () => {
      d.querySelectorAll('.subset').forEach((x) => { x.hidden = x.dataset.for !== settings.provider; });
      $('#stUsage', d).textContent = '本日の生成回数: ' + usage().n + ' 回';
    };
    d.querySelectorAll('[name=stProv]').forEach((x) => { x.checked = x.value === settings.provider; x.addEventListener('change', () => { settings.provider = x.value; saveSettings(); sync(); }); });
    $('#stGKey', d).value = settings.geminiKey; $('#stGModel', d).value = settings.geminiModel; $('#stOKey', d).value = settings.openaiKey; $('#stLimit', d).value = settings.dailyLimit;
    $('#stGKey', d).addEventListener('input', (e) => { settings.geminiKey = e.target.value.trim(); saveSettings(); });
    $('#stGModel', d).addEventListener('input', (e) => { settings.geminiModel = e.target.value.trim(); saveSettings(); });
    $('#stOKey', d).addEventListener('input', (e) => { settings.openaiKey = e.target.value.trim(); saveSettings(); });
    $('#stArt', d).value = settings.artUrl || ''; $('#stArt', d).addEventListener('input', (e) => { settings.artUrl = e.target.value.trim(); saveSettings(); Object.keys(artCache).forEach((k) => delete artCache[k]); });
    $('#stLimit', d).addEventListener('input', (e) => { settings.dailyLimit = Math.max(0, parseInt(e.target.value, 10) || 0); saveSettings(); });
    const g = document.createElement('button');
    g.className = 'gear'; g.type = 'button'; g.setAttribute('aria-label', 'AI画像の設定'); g.textContent = '⚙';
    g.addEventListener('click', () => { sync(); if (d.showModal) d.showModal(); else d.setAttribute('open', ''); });
    document.body.appendChild(g);
    sync();
  }

  // ---------- result (パズドラ「モンスター詳細」風) ----------
  function skillPanel(title, s, evoTag, cls) {
    const turn = s.cdMax ? 'Lv.最大　ターン:' + (s.cdMax === s.cdMin ? s.cdMax : s.cdMax + '→' + s.cdMin) : '';
    return '<div class="pd-skill ' + (cls || '') + '"><div class="pd-bar"><span class="chip">' + esc(title || 'スキル') + '</span>' + (evoTag ? '<span class="stage-tag">' + esc(evoTag) + '</span>' : '') + '<span class="nm">' + esc(s.name) + '</span>' + (turn ? '<span class="cd">' + turn + '</span>' : '') + '</div><p>' + skillHtml(s.desc) + '</p></div>';
  }
  function formBody(f, r, isFinal) {
    let h = '<div class="pd-sec">';
    if (f.evolving) h += '<div class="pd-stack">' + f.evolving.map((s, i) => skillPanel('', s, '進化' + (i + 1))).join('') + '</div>';
    else if (f.active && f.active.desc) h += skillPanel('', f.active);
    else h += '<div class="note" style="margin:0">なし</div>';
    h += '</div>';
    h += '<div class="pd-sec">' + (f.leader && f.leader.desc ? skillPanel('リーダースキル', { name: f.leader.name, desc: f.leader.desc }, '', 'ls') : '<div class="note" style="margin:0">なし</div>') + '</div>';
    h += '<div class="pd-sec"><div class="pd-lab awk-lab">覚醒スキル<span class="cnt-badge">' + f.awakenings.length + '</span></div><div class="pd-awks">' + f.awakenings.map((id) => awIcon(id)).join('') + '</div></div>';
    const sync = f.sync || [];
    if (f.superAwakenings.length || sync.length) {
      const btn = (kind, id, i) => '<button type="button" class="sa-pick' + (isFinal && state.pick === kind + ':' + i ? ' on' : '') + '" data-pick="' + kind + ':' + i + '" title="' + esc((AWK[id] || [''])[0]) + '">' + awIcon(id, 'sa') + '</button>';
      h += '<div class="pd-sec"><div class="pd-lab sa-lab">超覚醒 / シンクロ覚醒<small>(どちらか1つ選択)</small></div><div class="pd-awks sa">';
      if (f.superAwakenings.length) h += '<span class="grp">超覚醒</span>' + f.superAwakenings.map((id, i) => btn('sa', id, i)).join('');
      if (sync.length) h += '<span class="grp">シンクロ覚醒</span>' + sync.map((id, i) => btn('sync', id, i)).join('');
      h += '<button type="button" class="sa-none' + (isFinal && !state.pick ? ' on' : '') + '" data-pick="">なし</button></div>';
      h += '<div class="note" style="margin:4px 0 0" id="pickNote"></div></div>';
      if (!f.superAwakenings.length) h += '<div class="note" style="margin:6px 0 0">進化キャラは超覚醒がなく、Lv120にもなりません。シンクロ覚醒でステータスが上がります。</div>';
    } else h += '<div class="pd-sec"><div class="pd-lab sa-lab">超覚醒 / シンクロ覚醒</div><div class="note" style="margin:0">この形態では解放されません</div></div>';
    return h;
  }
  const PLUS_TBL = { 0: [0, 0, 0], 297: [990, 495, 297], 891: [2970, 1485, 891] };
  // 覚醒の強化効果(目安): HP強化/攻撃強化/回復強化/全パラメータ強化
  const AWB = { 1: [500, 0, 0], 2: [0, 100, 0], 3: [0, 0, 200], 127: [300, 60, 120], 142: [600, 120, 240], 138: [1500, 300, 150] };
  const pickedId = (f) => { if (!state.pick) return null; const [k, i] = state.pick.split(':'); return k === 'sa' ? f.superAwakenings[+i] : (f.sync || [])[+i]; };
  function calcStats(r) {
    const s = r.stats, f = r.forms[r.forms.length - 1];
    const base = state.lv === '120' && s.lv120 ? s.lv120 : state.lv === '110' && s.lv110 ? s.lv110 : s.lv99;
    const pl = PLUS_TBL[state.pl] || PLUS_TBL[0], b = [0, 0, 0];
    if (state.bonus) {
      const ids = f.awakenings.slice(); const pid = pickedId(f); if (pid != null) ids.push(pid);
      ids.forEach((id) => { const v = AWB[id]; if (v) { b[0] += v[0]; b[1] += v[1]; b[2] += v[2]; } });
    }
    return { hp: base.hp + pl[0] + b[0], atk: base.atk + pl[1] + b[1], rcv: base.rcv + pl[2] + b[2], bonus: b };
  }
  const seg = (name, items, cur) => '<div class="seg" data-seg="' + name + '">' + items.map(([v, l, dis]) => '<button type="button" data-v="' + v + '"' + (dis ? ' disabled' : '') + (String(v) === String(cur) ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>';
  function statBox(r) {
    const s = r.stats;
    return '<div class="pd-stbox"><div class="pd-st-ctrl">' +
      seg('lv', [['99', 'Lv99'], ['110', 'Lv110', !s.lv110], ['120', 'Lv120', !s.lv120]], state.lv) +
      seg('pl', [['0', '+0'], ['297', '+297'], ['891', '+891']], state.pl) +
      '<label class="chk"><input type="checkbox" data-bonus' + (state.bonus ? ' checked' : '') + '><span>覚醒・超覚醒/シンクロの強化を反映</span></label></div>' +
      '<div class="pd-st-vals" id="stVals"></div>' + (s.lv120 ? '' : '<div class="note" style="margin:4px 0 0">進化キャラはLv110/120になりません</div>') + '</div>';
  }
  function renderStats() {
    const r = state.result, el = $('#stVals'); if (!r || !el) return;
    const v = calcStats(r), s = r.stats;
    const lvName = state.lv === '120' && s.lv120 ? 'Lv.120' : state.lv === '110' && s.lv110 ? 'Lv.110' : 'Lv.99';
    const b = v.bonus;
    el.innerHTML = [['HP', 'hp', 0], ['攻撃', 'atk', 1], ['回復', 'rcv', 2]].map(([l, k, i]) => '<div class="st ' + k + '"><span class="l">' + l + '</span><b>' + fmt(v[k]) + '</b>' + (b[i] ? '<em>(覚醒+' + fmt(b[i]) + ')</em>' : '') + '</div>').join('') +
      '<div class="st lvl"><span class="lvtag">' + lvName + '</span><span class="costtag">コスト ' + r.cost + '</span></div>';
  }

  function resultHtml(r) {
    const A = r.parents[0], B = r.parents[1];
    const attrs = r.attrs.filter((a) => a >= 0);
    const post = E.buildPostText(r, shareUrl(r));
    let h = '<div class="result pd">';
    h += '<div class="pd-head"><div class="pd-line1"><span class="pd-no">No.NEW</span><h2 class="pd-name">' + esc(r.name) + '</h2></div><div class="pd-starbar">' + '★'.repeat(Math.min(r.rarity, 10)) + '</div></div>';
    h += '<div class="pd-typebar">' + r.types.map((t) => '<span class="tb">' + typeIcon(t) + esc(TYPE_NAME[t] || '') + '</span>').join('') + '</div>';
    h += '<div class="pd-main"><div class="pd-left">';
    h += '<div class="pd-artrow"><div class="pd-art a' + attrs[0] + '">' +
      '<div class="layer emblem">' + emblemSvg(r, true) + '</div><div class="layer fusion"></div><img class="layer ai" alt="AI生成イメージ" decoding="async">' +
      '<div class="pd-attrs">' + attrs.map((a) => orb(a)).join('') + '</div><div class="pd-types">' + r.types.map(typeIcon).join('') + '</div>' +
      '<div class="pd-stars">' + '★'.repeat(Math.min(r.rarity, 10)) + '</div>' +
      '<div class="ai-status" hidden></div><div class="rank r-' + r.rank + '">' + r.rank + '</div></div>' +
      '<div class="pd-awcol">' + r.forms[r.forms.length - 1].awakenings.map((id) => awIcon(id)).join('') + '</div></div>';
    h += '<div class="pd-modes" role="tablist"><button type="button" class="mtab" data-mode="fusion">① 図鑑フュージョン</button><button type="button" class="mtab" data-mode="ai">② AI創造(β)</button></div>';
    h += '<div class="pd-artsrc"><div class="pd-artnote note">素材画像を読み込み中…</div><div class="pd-upl">' + [0, 1].map((i) => '<label class="btn btn-sub sm"><input type="file" accept="image/*" data-art="' + i + '" hidden>📁 ' + 'AB'[i] + 'の全身画像</label>').join('') + '<button type="button" class="btn btn-sub sm" data-act="artclear">解除</button></div>' +
      '<div class="pd-upl"><input type="url" class="search" data-arturl placeholder="全身画像のURLを貼り付け(wikiなど)" style="flex:1;min-width:0"><select data-arturl-who class="chip"><option value="0">A</option><option value="1">B</option></select><button type="button" class="btn btn-sub sm" data-act="arturl">読込</button></div></div>';
    h += '<div class="pd-aicta" hidden><p>AIがこの属性・タイプの<b>オリジナル</b>モンスターを描き下ろします。</p><button type="button" class="btn btn-pink" data-act="ai">🎨 AIで創造する</button><p class="note" style="margin:6px 0 0"></p></div>';
    h += '<div class="pd-badges"><span class="bdg gold">★' + r.rarity + '</span><span class="bdg">コスト ' + r.cost + '</span><span class="bdg pink pd-kind" hidden></span><span class="bdg ' + (r.evolves ? 'pink' : 'green') + '">' + (r.evolves ? '進化あり' : '非進化') + '</span>' + (r.evolving ? '<span class="bdg pink">スキル進化</span>' : '') + '</div>';
    h += '<div class="lineage">' + esc(E.coreName(A.name)) + '(No.' + A.id + ') × ' + esc(E.coreName(B.name)) + '(No.' + B.id + ')　パターン ' + (r.variant + 1) + '</div>';
    h += statBox(r);
    h += '</div><div class="pd-right">';
    if (r.forms.length > 1) h += '<div class="tabs" role="tablist">' + r.forms.map((f, i) => '<button type="button" role="tab" class="tab' + (i === state.tab ? ' on' : '') + '" data-tab="' + i + '">' + esc(f.label) + '</button>').join('') + '</div>';
    r.forms.forEach((f, i) => { h += '<div class="formbody" data-form="' + i + '"' + (r.forms.length > 1 && i !== state.tab ? ' hidden' : '') + '>' + formBody(f, r, i === r.forms.length - 1) + '</div>'; });
    h += '</div></div>';

    h += '<div class="pd-sec"><div class="pd-lab">進化ルート</div><div class="evo"><div class="evo-row">' + r.forms.map((f, i) => (i ? '<span class="arrow">▶</span>' : '') +
      '<div class="evo-node"><small>' + esc(f.label) + ' ・ ★' + f.rarity + '</small>' + esc(f.name) + '</div>').join('') + '</div>';
    if (r.evolves) h += '<div class="mats">究極進化素材: ' + iconHtml(byId.get(A.id), 'sm') + esc(E.coreName(A.name)) + ' ＋ ' + iconHtml(byId.get(B.id), 'sm') + esc(E.coreName(B.name)) + '</div>';
    else h += '<div class="note" style="margin:0">進化せずこの形態で完成するキャラです</div>';
    h += '</div></div>';

    h += '<p class="note">🔎 現環境メモ: 直近' + ENV.templates.length + '体の実在キャラ(最新No.' + ENV.newest + ')のスキル・LS・覚醒・ステータスの構成を元に、2体の属性・タイプ・特性を反映して作っています。実際のゲーム内容ではありません。</p>';
    h += '<div class="share">' +
      '<button class="btn btn-x" data-act="x" type="button">𝕏 でポスト</button>' +
      '<button class="btn btn-sub" data-act="again" type="button">🔁 別パターン</button>' +
      '<button class="btn btn-sub" data-act="flip" type="button">⇄ 逆合成(土台を入替)</button>' +
      '<button class="btn btn-pink" data-act="ai" type="button">🎨 AI画像を(再)生成</button>' +
      '<button class="btn btn-green" data-act="png" type="button">🖼 画像を保存</button>' +
      '<button class="btn btn-pink" data-act="copy" type="button">📋 テキストコピー</button>' +
      '<button class="btn btn-sub" data-act="link" type="button">🔗 リンクコピー</button></div>';
    h += '<div class="postprev" id="postPrev">' + esc(post.text) + '</div></div>';
    return h;
  }

  function shareUrl(r) {
    if (location.protocol === 'file:') return '';
    const u = new URL(location.href);
    u.search = '?a=' + r.parents[0].id + '&b=' + r.parents[1].id + '&v=' + r.variant;
    u.hash = '';
    return u.toString();
  }

  // 表示する画像レイヤーの切り替え
  function showMode(mode) {
    const art = $('.pd-art'); if (!art) return;
    state.mode = mode;
    const fusionReady = !!state.fusionCanvas;
    const aiShown = mode === 'ai' && state.aiLoaded;
    art.classList.toggle('show-ai', aiShown);
    art.classList.toggle('show-fusion', mode === 'fusion' && fusionReady);
    document.querySelectorAll('.mtab').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    const cta = $('.pd-aicta');
    const st = $('.ai-status');
    const busy = st && !st.hidden;
    if (cta) {
      cta.hidden = !(mode === 'ai' && !state.aiLoaded && !busy);
      const p = $('.note', cta); if (p) p.textContent = '生成方法: ' + PROV_NAME[settings.provider] + ' / 本日 ' + usage().n + (dailyLimit() === Infinity ? '' : '/' + dailyLimit()) + ' 回';
    }
  }

  function show(r, animate) {
    state.result = r; state.tab = r.forms.length - 1;
    state.lv = r.stats.lv120 ? '120' : '99'; state.pl = '297'; state.bonus = false;
    { const lf = r.forms[r.forms.length - 1]; state.pick = lf.superAwakenings.length ? 'sa:0' : (lf.sync || []).length ? 'sync:0' : ''; }
    state.aiLoaded = false; state.aiCors = false; state.fusionCanvas = null; aiToken++;
    const stage = $('#stage');
    stage.hidden = false;
    const render = () => {
      stage.innerHTML = resultHtml(r);
      hydrateIcons(stage);
      bindResult(r);
      renderStats();
      state.mode = settings.mode === 'ai' ? 'ai' : 'fusion';
      showMode(state.mode);
      runFusion(r);
      if (state.mode === 'ai') startAi(r);
    };
    state.fusionToken = (state.fusionToken || 0);
    if (animate) {
      stage.innerHTML = '<div class="flash" role="status">FUSION!</div>';
      stage.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => { render(); stage.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 950);
    } else render();
  }

  function bindResult(r) {
    const stage = $('#stage');
    stage.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
      state.tab = +b.dataset.tab;
      stage.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', +x.dataset.tab === state.tab));
      stage.querySelectorAll('[data-form]').forEach((x) => { x.hidden = +x.dataset.form !== state.tab; });
    }));
    stage.querySelectorAll('[data-art]').forEach((inp) => inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const u = URL.createObjectURL(f);
      loadImg(u, false).then((im) => { if (!im) { cutCache.clear(); toast('画像を読み込めませんでした'); return; } userArt[r.parents[+inp.dataset.art].id] = im; toast('全身画像を設定しました'); runFusion(r); });
    }));
    stage.querySelectorAll('[data-seg] button').forEach((b) => b.addEventListener('click', () => {
      const k = b.parentNode.dataset.seg; state[k] = b.dataset.v;
      b.parentNode.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); renderStats();
    }));
    const bo = $('[data-bonus]', stage); if (bo) bo.addEventListener('change', () => { state.bonus = bo.checked; renderStats(); });
    const upNote = () => { const n = $('#pickNote'); const f = r.forms[r.forms.length - 1]; const id = pickedId(f); if (n) n.textContent = id != null ? ((state.pick.indexOf('sync') === 0 ? 'シンクロ覚醒: ' : '超覚醒: ') + (AWK[id] || [''])[0]) : '未選択'; };
    upNote();
    stage.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
      state.pick = b.dataset.pick;
      stage.querySelectorAll('[data-pick]').forEach((x) => x.classList.toggle('on', x === b)); upNote(); renderStats();
    }));
    stage.querySelectorAll('.mtab').forEach((b) => b.addEventListener('click', () => { settings.mode = b.dataset.mode; saveSettings(); showMode(b.dataset.mode); if (b.dataset.mode === 'ai' && !state.aiLoaded && !state.aiTried) { state.aiTried = true; startAi(r); } }));
  }

  function postOf(r) { return E.buildPostText(r, shareUrl(r)); }
  function act(a, r) {
    if (a === 'x') {
      const p = postOf(r);
      const q = 'text=' + encodeURIComponent(p.text) + (p.url ? '&url=' + encodeURIComponent(p.url) : '');
      window.open('https://x.com/intent/post?' + q, '_blank', 'noopener');
    } else if (a === 'again') {
      state.variant = r.variant + 1; state.aiNonce = 0; fuse(true, state.variant);
    } else if (a === 'ai') {
      if (state.aiLoaded || (settings.provider && state.mode === 'ai' && state.aiTried)) state.aiNonce++;
      state.aiTried = true; showMode('ai'); startAi(r);
    } else if (a === 'ai-free') {
      state.aiTried = true; showMode('ai'); startAi(r, 'pollinations');
    } else if (a === 'flip') {
      state.flip = !state.flip; runFusion(r);
    } else if (a === 'copy') {
      const p = postOf(r);
      copy(p.text + (p.url ? '\n' + p.url : ''), 'コピーしました');
    } else if (a === 'link') {
      const u = shareUrl(r);
      if (!u) toast('公開URLで開いたときに使えます'); else copy(u, 'リンクをコピーしました');
    } else if (a === 'arturl') {
      const inp = $('[data-arturl]'), who = $('[data-arturl-who]'); const u = inp && inp.value.trim(); if (!u) return;
      loadImg(u, true).then((im) => {
        if (!im) { toast('読み込めませんでした(画像のURLか、他サイトからの読み込み許可が必要です)'); return; }
        userArt[r.parents[+who.value].id] = im; cutCache.clear(); toast('全身画像を設定しました'); runFusion(r);
      });
    } else if (a === 'artclear') { r.parents.forEach((p) => { delete userArt[p.id]; }); cutCache.clear(); runFusion(r); } else if (a === 'png') savePng(r);
  }
  function copy(text, msg) {
    const done = () => toast(msg);
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('コピーできませんでした'); }
    ta.remove();
  }

  // ---------- 画像保存 (パズドラ詳細画面風 1200x900) ----------
  function wrapText(ctx, text, x, y, maxW, lh, maxLines) {
    const chars = Array.from(text); let line = ''; let lines = 0;
    for (let i = 0; i < chars.length; i++) {
      const t = line + chars[i];
      if (ctx.measureText(t).width > maxW && line) {
        lines++;
        if (maxLines && lines >= maxLines) { ctx.fillText(line.slice(0, -1) + '…', x, y); return y + lh; }
        ctx.fillText(line, x, y); y += lh; line = chars[i];
      } else line = t;
    }
    ctx.fillText(line, x, y); return y + lh;
  }
  function rr(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
  async function savePng(r, noAi) {
    try { await document.fonts.load('900 24px "Noto Sans JP"'); } catch (e) { /* ignore */ }
    const [awSp, latSp] = await Promise.all([loadSprite('awoken.png'), loadSprite('icon-latent.png')]);
    const W = 1200, H = 900, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const F = (w, s) => w + ' ' + s + 'px "Noto Sans JP", "BIZ UDPGothic", sans-serif';
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#1a3490'); bg.addColorStop(1, '#070f2e');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#ffd54a'; g.lineWidth = 8; g.strokeRect(12, 12, W - 24, H - 24);
    // ヘッダー
    const hd = g.createLinearGradient(0, 24, 0, 96); hd.addColorStop(0, '#ffe27a'); hd.addColorStop(1, '#e0680a');
    g.fillStyle = hd; g.fillRect(24, 24, W - 48, 72);
    g.textAlign = 'left'; g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = '#6b3b00'; g.fillStyle = '#fff';
    g.font = F('900', 24); g.strokeText('No.NEW', 44, 70); g.fillText('No.NEW', 44, 70);
    let nf = 40; g.font = F('900', nf); while (g.measureText(r.name).width > 880 && nf > 24) { nf -= 2; g.font = F('900', nf); }
    g.strokeText(r.name, 170, 72); g.fillText(r.name, 170, 72);
    // アート
    const AX = 44, AY = 120, AS = 470;
    const useAi = !noAi && state.mode === 'ai' && state.aiLoaded && state.aiCors;
    const emblem = new Image();
    let artSrc = null;
    if (useAi) artSrc = $('.pd-art .ai');
    else if (state.fusionCanvas && state.mode !== 'ai') artSrc = state.fusionCanvas;
    else if (state.fusionCanvas && !state.aiLoaded) artSrc = state.fusionCanvas;
    if (!artSrc) {
      await new Promise((res) => { emblem.onload = res; emblem.onerror = res; emblem.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(emblemSvg(r, true)); });
      artSrc = emblem;
    }
    g.save(); rr(g, AX, AY, AS, AS, 18); g.clip(); g.drawImage(artSrc, AX, AY, AS, AS); g.restore();
    g.strokeStyle = '#ffd54a'; g.lineWidth = 6; rr(g, AX, AY, AS, AS, 18); g.stroke();
    const cols = ['#ff4b3a', '#2f9bff', '#35c75a', '#ffd83a', '#a24bff'];
    r.attrs.filter((a) => a >= 0).forEach((a, i) => { const ox = AX + 28 + i * 40; g.beginPath(); g.fillStyle = cols[a]; g.arc(ox, AY + 28, 17, 0, 7); g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = a === 3 ? '#6a4a00' : '#fff'; g.font = F('900', 17); g.textAlign = 'center'; g.fillText(ATTR[a], ox, AY + 34); });
    g.textAlign = 'left'; g.fillStyle = '#ffd54a'; g.font = F('900', 26); g.strokeStyle = '#3a1f00'; g.lineWidth = 6;
    const stars = '★'.repeat(Math.min(r.rarity, 10)); g.strokeText(stars, AX + 12, AY + AS - 14); g.fillText(stars, AX + 12, AY + AS - 14);
    g.font = F('900', 54); g.lineWidth = 10; g.strokeStyle = '#7a1a00'; g.fillStyle = '#ffe27a'; g.textAlign = 'right';
    g.strokeText(r.rank, AX + AS - 14, AY + 58); g.fillText(r.rank, AX + AS - 14, AY + 58); g.textAlign = 'left';
    // ステータス
    let y = AY + AS + 34;
    g.fillStyle = '#a9bbf2'; g.font = F('700', 19);
    g.fillText(r.types.map((t) => TYPE_NAME[t]).join(' / ') + '  ・  ' + (r.evolves ? '進化あり' : '非進化') + (r.evolving ? '・スキル進化' : '') + '  ・  コスト' + r.cost, AX, y); y += 12;
    const sv = calcStats(r);
    g.fillStyle = '#ffd54a'; g.font = F('700', 17);
    g.fillText('Lv' + state.lv + ' / +' + state.pl + (state.bonus ? ' / 覚醒強化込み' : ''), AX, y + 24); y += 8;
    [['HP', 'hp', '#ffffff'], ['攻撃', 'atk', '#ffb4a8'], ['回復', 'rcv', '#ffb4e0']].forEach(([l, k, col]) => {
      y += 38; g.fillStyle = '#ffd54a'; g.font = F('900', 24); g.fillText(l, AX, y);
      g.fillStyle = col; g.fillText(fmt(sv[k]), AX + 100, y);
    });
    // 右側
    const X = 560, RW = W - X - 44;
    g.fillStyle = '#ffd54a'; g.font = F('900', 20); g.fillText('覚醒スキル', X, 140);
    const sx = 32, sc = 54;
    const drawAw = (id, cx, cy, gold) => {
      if (awSp && awSp.img) { g.drawImage(awSp.img, 0, id * 32, 32, 32, cx, cy, sc, sc); }
      else { g.beginPath(); g.arc(cx + sc / 2, cy + sc / 2, sc / 2 - 2, 0, 7); g.fillStyle = '#3a55b8'; g.fill(); g.fillStyle = '#fff'; g.font = F('900', 13); g.textAlign = 'center'; g.fillText((AWK[id] || ['', '?'])[1], cx + sc / 2, cy + sc / 2 + 4); g.textAlign = 'left'; }
      if (gold) { g.strokeStyle = '#ffd54a'; g.lineWidth = 3; rr(g, cx - 1, cy - 1, sc + 2, sc + 2, 8); g.stroke(); }
    };
    g.imageSmoothingEnabled = false;
    const af = r.forms[r.forms.length - 1];
    af.awakenings.forEach((id, i) => drawAw(id, X + (i % 9) * (sc + 6), 152, false));
    if (af.superAwakenings.length) {
      g.fillStyle = '#ffd54a'; g.font = F('900', 18); g.fillText('超覚醒', X, 236);
      af.superAwakenings.forEach((id, i) => drawAw(id, X + 70 + i * (sc + 6), 244 - 14 + 14, true));
    }
    g.imageSmoothingEnabled = true;
    // スキル / LS
    const panel = (title, col, text, y0, h) => {
      g.fillStyle = 'rgba(0,0,0,.35)'; rr(g, X, y0, RW, h, 12); g.fill(); g.strokeStyle = col; g.lineWidth = 3; g.stroke();
      g.fillStyle = col; g.font = F('900', 20); g.fillText(title, X + 16, y0 + 30);
      g.fillStyle = '#fff'; g.font = F('500', 19); wrapText(g, text, X + 16, y0 + 60, RW - 32, 27, Math.floor((h - 50) / 27));
    };
    const act1 = af.evolving ? af.evolving[af.evolving.length - 1] : af.active;
    const cdTxt = act1.cdMax ? '  (' + (act1.cdMax === act1.cdMin ? act1.cdMax : act1.cdMax + '→' + act1.cdMin) + 'ターン)' : '';
    panel('スキル  ' + act1.name + cdTxt, '#ffb13a', plain(act1.desc), 350, 250);
    panel('リーダースキル  ' + af.leader.name, '#7fd0ff', plain(af.leader.desc), 620, 220);
    g.fillStyle = '#8ea3e8'; g.font = F('700', 16); g.fillText('パズドラフュージョンラボ  #パズドラフュージョンラボ   ' + E.coreName(r.parents[0].name) + ' × ' + E.coreName(r.parents[1].name), 44, H - 28);
    if (useAi) { try { g.getImageData(0, 0, 1, 1); } catch (e) { return savePng(r, true); } }
    c.toBlob((blob) => {
      if (!blob) { toast('画像を作成できませんでした'); return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'pad-fusion-' + r.seed.replace(/[^0-9a-z]/gi, '-') + '.png';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      toast('画像を保存しました');
    }, 'image/png');
  }

  // ---------- fuse / history ----------
  function fuse(animate, variant) {
    if (!(state.A && state.B)) return;
    const r = E.generate(state.A, state.B, variant || 0, META, ENV);
    state.variant = r.variant; state.flip = false;
    show(r, animate);
    pushHistory(r);
    try { history.replaceState(null, '', '?a=' + state.A[0] + '&b=' + state.B[0] + '&v=' + r.variant); } catch (e) { /* file:// など */ }
  }
  function pushHistory(r) {
    const key = 'padfusion.history.v1';
    let h = store.get(key, []).filter((x) => !(x.a === r.parents[0].id && x.b === r.parents[1].id && x.v === r.variant));
    h.unshift({ a: r.parents[0].id, b: r.parents[1].id, v: r.variant, n: r.name });
    h = h.slice(0, 10); store.set(key, h); renderHistory();
  }
  function renderHistory() {
    const h = store.get('padfusion.history.v1', []);
    const el = $('#history');
    if (!h.length) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = '<h3>最近の合成</h3><div class="hist-list">' + h.map((x, i) => '<button type="button" class="hist" data-i="' + i + '">' + esc(x.n) + '</button>').join('') + '</div>';
    el.querySelectorAll('.hist').forEach((b) => b.addEventListener('click', () => {
      const x = h[+b.dataset.i]; const A = byId.get(x.a), B = byId.get(x.b);
      if (!A || !B) return;
      autoOff = true; select('A', A); select('B', B); autoOff = false; state.variant = x.v; fuse(false, x.v);
      $('#stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
  }

  function randomPair() {
    const ok = ROWS.filter((r) => r[9] >= 5 && !(E.MATERIAL_TYPES.has(r[6]) && r[7] < 0));
    const pick = () => ok[Math.floor(Math.random() * ok.length)];
    autoOff = true; select('A', pick()); select('B', pick()); autoOff = false;
    state.variant = 0; fuse(true, 0);
  }

  // ---------- init ----------
  function init() {
    if (!ROWS.length) {
      $('#hint').innerHTML = 'キャラデータを読み込めませんでした。ページを再読み込み(Ctrl+F5 / 強制更新)してください。解決しない場合は <b>python tools/build_data.py</b> で data/ を生成してください。';
      $('#hint').style.color = '#ffb4a8';
      return;
    }
    initSprites(); buildPicker('A'); buildPicker('B'); updateReady(); renderHistory(); buildSettings();
    $('#stage').addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (b && state.result) act(b.dataset.act, state.result);
    });
    const swap = document.createElement('button');
    swap.type = 'button'; swap.className = 'btn btn-sub'; swap.textContent = '⇄ 入れ替え';
    swap.addEventListener('click', () => {
      const t = state.A; state.A = state.B; state.B = t;
      renderSlot('A'); renderSlot('B'); updateReady();
      if (state.A && state.B && !$('#stage').hidden) { state.variant = 0; fuse(false, 0); }
    });
    const rnd = $('#btnRandom'), subrow = document.createElement('div');
    subrow.className = 'subrow'; rnd.replaceWith(subrow); subrow.append(rnd, swap);
    $('#btnFuse').addEventListener('click', () => { state.variant = 0; fuse(true, 0); });
    $('#btnRandom').addEventListener('click', randomPair);
    const note = $('#metaNote');
    if (note && META.generatedAt) note.textContent = 'データ更新日: ' + META.generatedAt + ' / 収録 ' + fmt(META.total) + '体 / 最新No.' + META.latestId;
    const q = new URLSearchParams(location.search);
    const a = byId.get(+q.get('a')), b = byId.get(+q.get('b'));
    if (a && b) { autoOff = true; select('A', a); select('B', b); autoOff = false; state.variant = +q.get('v') || 0; fuse(false, state.variant); }
  }
  init();
})();
