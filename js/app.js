/* パズドラ キャラ合成ラボ - UI */
(function () {
  'use strict';
  const E = window.PadEngine;
  const ROWS = window.PAD_MONS || [];
  const META = window.PAD_META || {};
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
  const SHEET_URLS = [
    (n) => 'https://cdn.jsdelivr.net/gh/Mapaler/PADDashFormation@master/images/cards_ja/CARDS_' + n + '.PNG',
    (n) => 'https://raw.githubusercontent.com/Mapaler/PADDashFormation/master/images/cards_ja/CARDS_' + n + '.PNG',
  ];
  const sheetOk = {};
  function loadSheet(n, cb) {
    if (sheetOk[n] !== undefined) { if (sheetOk[n]) cb(sheetOk[n]); return; }
    let i = 0;
    const next = () => {
      if (i >= SHEET_URLS.length) { sheetOk[n] = false; return; }
      const url = SHEET_URLS[i++](n);
      const img = new Image();
      img.onload = () => { sheetOk[n] = url; cb(url); };
      img.onerror = next;
      img.src = url;
    };
    next();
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
      const sheet = String(Math.ceil(id / 100)).padStart(3, '0');
      const idx = (id - 1) % 100, col = idx % 10, rowi = Math.floor(idx / 10);
      loadSheet(sheet, (url) => {
        const img = el.querySelector('.img');
        if (!img) return;
        img.style.backgroundImage = 'url("' + url + '")';
        img.style.backgroundPosition = (col * 100 / 9) + '% ' + (rowi * 100 / 9) + '%';
        img.classList.add('ok');
      });
    });
  }

  // ---------- settings (AI画像) ----------
  const SKEY = 'padfusion.settings.v1';
  const settings = Object.assign({ ai: true, provider: 'pollinations', openaiKey: '' }, store.get(SKEY, {}));
  const saveSettings = () => store.set(SKEY, settings);

  // ---------- pickers ----------
  const state = { A: null, B: null, result: null, variant: 0, tab: 0, aiNonce: 0, aiLoaded: false, aiCors: false };
  const pickers = {};
  const TYPE_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8];

  function buildPicker(side) {
    const el = $('#pick' + side);
    el.innerHTML =
      '<h2><span class="tag">' + (side === 'A' ? 'ベース' : '素材') + '</span>' + (side === 'A' ? '1体目のキャラ' : '2体目のキャラ') + '</h2>' +
      '<div class="slot" data-slot role="button" tabindex="0" aria-label="図鑑を開く"></div>' +
      '<button type="button" class="btn btn-sub open-book">📖 図鑑から選ぶ</button>';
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
  }
  function updateReady() {
    const ready = !!(state.A && state.B);
    const btn = $('#btnFuse');
    btn.disabled = !ready; btn.classList.toggle('ready', ready);
    $('#hint').textContent = ready ? '準備OK！「合成！」を押してください(ベース=主属性、素材=副属性になります)' : 'キャラを2体選んでください(下のボタンか枠をタップで図鑑が開きます)';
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
  const book = { el: null, side: 'A', q: '', attrs: new Set(), type: 0, rar: 0, ult: false, mat: false, sort: 'id', dir: -1, list: [], shown: 0, tmp: null, tio: null, sio: null };
  const PAGE = 72;

  function buildBook() {
    const el = book.el = document.createElement('div');
    el.className = 'book'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'モンスターBOOK');
    el.innerHTML =
      '<div class="bk-head"><div class="bk-title">📖 モンスターBOOK<small class="bk-side"></small></div><button type="button" class="bk-close" aria-label="閉じる">✕</button></div>' +
      '<div class="bk-tools">' +
      '<input class="bk-search search" type="search" placeholder="名前・ID・ひらがなで検索" aria-label="キャラ検索" autocomplete="off">' +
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

  // ---------- AI画像生成 ----------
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
    return 'original monster character illustration for a Japanese puzzle RPG mobile game, ' + (r.rarity >= 8 ? 'ultimate evolved legendary form, ' : 'rare form, ') +
      (motifs.length ? motifs.join(' fused with ') : 'a mysterious creature') + ', elemental theme of ' + attrs.map((a) => AI_ATTR[a]).join(' and ') +
      ', color palette of ' + attrs.slice(0, 2).map((a) => AI_COLOR[a]).join(' and ') +
      ', fusion chimera, full body, dynamic pose, centered, detailed anime game card art, glowing aura, dark gradient background, high quality, no text, no watermark';
  }
  const aiSeed = (r) => (E.hashSeed(r.seed) + state.aiNonce * 7919) % 1000000;
  const pollUrl = (r) => 'https://image.pollinations.ai/prompt/' + encodeURIComponent(aiPrompt(r)) + '?width=768&height=768&model=flux&nologo=true&private=true&seed=' + aiSeed(r);
  let aiToken = 0;

  function setAiStatus(kind, msg) {
    const s = $('.ai-status'); if (!s) return;
    s.hidden = kind === 'ok' || kind === 'off';
    s.className = 'ai-status ' + kind;
    s.innerHTML = kind === 'loading' ? '<i class="spin"></i>' + esc(msg) : kind === 'err' ? esc(msg) + ' <button type="button" data-act="ai">再試行</button>' : '';
  }
  function startAi(r) {
    const box = $('.portrait'); if (!box) return;
    const img = $('.ai', box);
    const token = ++aiToken;
    img.classList.remove('ok'); box.classList.remove('has-ai'); state.aiLoaded = false;
    if (!settings.ai) { setAiStatus('off'); return; }
    const useOpenAI = settings.provider === 'openai';
    if (useOpenAI && !settings.openaiKey) { setAiStatus('err', 'OpenAIのAPIキーが未設定です(右上の⚙で設定)'); return; }
    setAiStatus('loading', 'AI画像を生成中…(10〜30秒ほどかかります)');
    let n = 0, timer;
    const ok = (cors) => { if (token !== aiToken) return; clearTimeout(timer); state.aiLoaded = true; state.aiCors = cors; img.classList.add('ok'); box.classList.add('has-ai'); setAiStatus('ok'); };
    const fail = (msg) => { if (token !== aiToken) return; clearTimeout(timer); setAiStatus('err', msg || 'AI画像を生成できませんでした'); };
    timer = setTimeout(() => { if (!state.aiLoaded) fail('生成に時間がかかっています'); }, 120000);
    if (useOpenAI) {
      fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + settings.openaiKey },
        body: JSON.stringify({ model: 'gpt-image-1', prompt: aiPrompt(r), size: '1024x1024', n: 1 }),
      }).then((res) => res.json()).then((j) => {
        if (j.error) throw new Error(j.error.message);
        const d = j.data && j.data[0]; if (!d) throw new Error('empty');
        img.onload = () => ok(true); img.onerror = () => fail();
        img.src = d.b64_json ? 'data:image/png;base64,' + d.b64_json : d.url;
      }).catch((e) => fail('OpenAI: ' + (e.message || '生成に失敗しました').slice(0, 60)));
      return;
    }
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
  }

  function buildSettings() {
    const d = document.createElement('dialog');
    d.className = 'settings';
    d.innerHTML =
      '<form method="dialog"><h3>⚙ AI画像生成の設定</h3>' +
      '<label class="opt"><input type="checkbox" id="stAi"> 合成したらAI画像を自動生成する</label>' +
      '<label class="opt"><input type="radio" name="stProv" value="pollinations"> 無料・キー不要(Pollinations)</label>' +
      '<label class="opt"><input type="radio" name="stProv" value="openai"> OpenAI(自分のAPIキーを使う / gpt-image-1)</label>' +
      '<input type="password" id="stKey" class="search" placeholder="OpenAI APIキー (sk-...)" autocomplete="off">' +
      '<p class="note">APIキーはこのブラウザの中にだけ保存され、開発者のサーバーには送られません(サーバー自体がありません)。共用PCでは入力しないでください。</p>' +
      '<p class="note">画像は属性・タイプ・レア度から作る新規イメージで、元キャラの名前や画像は使いません。外部の画像生成サービスにプロンプトが送信されます。</p>' +
      '<button class="btn btn-sub" value="close">閉じる</button></form>';
    document.body.appendChild(d);
    $('#stAi', d).checked = settings.ai;
    d.querySelectorAll('[name=stProv]').forEach((x) => { x.checked = x.value === settings.provider; });
    $('#stKey', d).value = settings.openaiKey;
    $('#stAi', d).addEventListener('change', (e) => { settings.ai = e.target.checked; saveSettings(); });
    d.querySelectorAll('[name=stProv]').forEach((x) => x.addEventListener('change', () => { settings.provider = x.value; saveSettings(); }));
    $('#stKey', d).addEventListener('input', (e) => { settings.openaiKey = e.target.value.trim(); saveSettings(); });
    const g = document.createElement('button');
    g.className = 'gear'; g.type = 'button'; g.setAttribute('aria-label', 'AI画像の設定'); g.textContent = '⚙';
    g.addEventListener('click', () => (d.showModal ? d.showModal() : d.setAttribute('open', '')));
    document.body.appendChild(g);
  }

  // ---------- result ----------
  const CAT_ORDER = ['skill', 'res', 'time', 'combo', 'atk', 'orb', 'hp', 'rcv', 'def', 'kill', 'misc'];
  function awkHtml(ids, cls) {
    return '<div class="awks ' + (cls || '') + '">' + ids.map((id) => {
      const a = AWK[id];
      const sz = a[1].length >= 5 ? 8 : a[1].length >= 4 ? 9.5 : 11;
      return '<div class="awk" title="' + esc(a[0]) + '"><div class="c ' + a[2] + '" style="font-size:' + sz + 'px">' + esc(a[1]) + '</div><small>' + esc(a[0]) + '</small></div>';
    }).join('') + '</div>';
  }
  function skillBox(s, label, evoTag) {
    return '<div class="box"><div class="nm">' + (evoTag ? '<span class="stage-tag">' + esc(evoTag) + '</span>' : '') + esc(s.name) +
      '<span class="cd">' + (label || '') + 'スキル遅延 ' + (s.cdMax === s.cdMin ? s.cdMax + 'ターン' : s.cdMax + '→' + s.cdMin + 'ターン') + '</span></div><p>' + skillHtml(s.desc) + '</p></div>';
  }
  function formBody(f, r, isFinal) {
    let h = '';
    h += '<div class="sec"><h3>スキル' + (isFinal && r.evolving ? '(進化スキル)' : '') + '</h3>';
    if (isFinal && r.evolving) {
      h += '<div style="display:grid;gap:8px">' + r.evolving.map((s, i) => skillBox(s, '', '進化スキル' + (i + 1))).join('') + '</div>';
    } else h += skillBox(f.active);
    h += '</div>';
    h += '<div class="sec"><h3>リーダースキル</h3><div class="box"><div class="nm">' + esc(f.leader.name) + '</div><p>' + skillHtml(f.leader.desc) + '</p></div></div>';
    h += '<div class="sec"><h3>覚醒スキル</h3>' + awkHtml(f.awakenings) + '</div>';
    if (f.superAwakenings.length) h += '<div class="sec sa"><h3>超覚醒(1つ選択)</h3>' + awkHtml(f.superAwakenings, 'sa') + '</div>';
    else h += '<div class="sec"><h3>超覚醒</h3><div class="note" style="margin:0">この形態では解放されません</div></div>';
    return h;
  }

  function resultHtml(r) {
    const A = r.parents[0], B = r.parents[1];
    const attrs = r.attrs.filter((a) => a >= 0);
    const finalForm = r.forms[r.forms.length - 1];
    const st = r.stats;
    const post = E.buildPostText(r, shareUrl(r));
    let h = '<div class="result panel card">';
    h += '<div class="cardhead"><div class="portrait">' + emblemSvg(r, true) + '<img class="ai" alt="AI生成イメージ" decoding="async"><div class="ai-status" hidden></div><div class="rank r-' + r.rank + '">' + r.rank + '</div></div><div class="info">';
    h += '<div class="badges"><span class="bdg gold">★' + r.rarity + '</span>' + attrs.map((a) => orb(a)).join('') +
      '<span class="bdg">' + r.types.map((t) => TYPE_NAME[t]).join(' / ') + '</span>' +
      '<span class="bdg ' + (r.evolves ? 'pink' : 'green') + '">' + (r.evolves ? '進化あり' : '非進化') + '</span>' +
      (r.evolving ? '<span class="bdg pink">スキル進化</span>' : '') + '<span class="bdg">コスト ' + r.cost + '</span></div>';
    h += '<h2 class="title">' + esc(r.name) + '</h2>';
    h += '<div class="lineage">' + esc(E.coreName(A.name)) + '(No.' + A.id + ') × ' + esc(E.coreName(B.name)) + '(No.' + B.id + ')　パターン ' + (r.variant + 1) + '</div>';
    h += '<div class="stats"><div class="stat hp"><small>HP</small><b>' + fmt(st.hp) + '</b><i>+990込 ' + fmt(st.hp + 990) + '</i></div>' +
      '<div class="stat atk"><small>攻撃</small><b>' + fmt(st.atk) + '</b><i>+495込 ' + fmt(st.atk + 495) + '</i></div>' +
      '<div class="stat rcv"><small>回復</small><b>' + fmt(st.rcv) + '</b><i>+297込 ' + fmt(st.rcv + 297) + '</i></div></div>';
    h += '<div class="sec" style="margin-top:6px"><h3>潜在キラー枠</h3><div class="latent">' + '<i></i>'.repeat(r.latent) + '</div></div>';
    h += '</div></div>';

    // 進化
    h += '<div class="sec"><h3>進化ルート</h3><div class="evo">';
    h += '<div class="evo-row">' + r.forms.map((f, i) => (i ? '<span class="arrow">▶</span>' : '') +
      '<div class="evo-node"><small>' + esc(f.label) + ' ・ ★' + f.rarity + '</small>' + esc(f.name) + '</div>').join('') + '</div>';
    if (r.evolves) {
      h += '<div class="mats">究極進化素材: ' + iconHtml(byId.get(A.id), 'sm') + esc(E.coreName(A.name)) + ' ＋ ' + iconHtml(byId.get(B.id), 'sm') + esc(E.coreName(B.name)) + '</div>';
    } else h += '<div class="note" style="margin:0">進化せずこの形態で完成するキャラです(現環境の傾向: 約' + Math.round((1 - (META.evoShare || .5)) * 100) + '%が非進化)</div>';
    h += '</div></div>';

    // 形態タブ
    if (r.forms.length > 1) {
      h += '<div class="tabs" role="tablist">' + r.forms.map((f, i) => '<button type="button" role="tab" class="tab' + (i === state.tab ? ' on' : '') + '" data-tab="' + i + '">' + esc(f.label) + '</button>').join('') + '</div>';
    }
    r.forms.forEach((f, i) => {
      h += '<div class="formbody" data-form="' + i + '"' + (r.forms.length > 1 && i !== state.tab ? ' hidden' : '') + '>' + formBody(f, r, i === r.forms.length - 1) + '</div>';
    });

    // 環境メモ
    const topCap = (META.caps && META.caps[0]) ? META.caps[0][0] : null;
    const topAtk = (META.atkMult && META.atkMult[0]) ? META.atkMult[0][0] : null;
    h += '<p class="note">🔎 現環境メモ: 直近' + (META.recentCount || '?') + '体の新キャラの傾向(覚醒9個が標準' +
      (topCap ? '、スキルのダメージ上限は' + topCap + '億が最頻' : '') + (topAtk ? '、LSの攻撃倍率は' + topAtk + '倍が最頻' : '') +
      ')と、2体の特性を掛け合わせて推測しています。</p>';

    h += '<div class="share">' +
      '<button class="btn btn-x" data-act="x" type="button">𝕏 でポスト</button>' +
      '<button class="btn btn-sub" data-act="again" type="button">🔁 別パターン</button>' +
      '<button class="btn btn-pink" data-act="ai" type="button">🎨 AI画像を再生成</button>' +
      '<button class="btn btn-green" data-act="png" type="button">🖼 画像を保存</button>' +
      '<button class="btn btn-pink" data-act="copy" type="button">📋 テキストコピー</button>' +
      '<button class="btn btn-sub" data-act="link" type="button">🔗 リンクコピー</button></div>';
    h += '<div class="postprev" id="postPrev">' + esc(post.text) + '</div>';
    h += '</div>';
    return h;
  }

  function shareUrl(r) {
    if (location.protocol === 'file:') return '';
    const u = new URL(location.href);
    u.search = '?a=' + r.parents[0].id + '&b=' + r.parents[1].id + '&v=' + r.variant;
    u.hash = '';
    return u.toString();
  }

  function show(r, animate) {
    state.result = r; state.tab = r.forms.length - 1;
    const stage = $('#stage');
    stage.hidden = false;
    const render = () => {
      stage.innerHTML = resultHtml(r);
      hydrateIcons(stage);
      bindResult(r);
      startAi(r);
    };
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
  }

  function postOf(r) { return E.buildPostText(r, shareUrl(r)); }
  function act(a, r) {
    if (a === 'x') {
      const p = postOf(r);
      const q = 'text=' + encodeURIComponent(p.text) + (p.url ? '&url=' + encodeURIComponent(p.url) : '');
      window.open('https://x.com/intent/post?' + q, '_blank', 'noopener');
    } else if (a === 'again') {
      state.variant = r.variant + 1; fuse(true, state.variant);
    } else if (a === 'ai') {
      state.aiNonce++; startAi(r);
    } else if (a === 'copy') {
      const p = postOf(r);
      copy(p.text + (p.url ? '\n' + p.url : ''), 'コピーしました');
    } else if (a === 'link') {
      const u = shareUrl(r);
      if (!u) toast('公開URLで開いたときに使えます'); else copy(u, 'リンクをコピーしました');
    } else if (a === 'png') savePng(r);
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

  // ---------- 画像保存 (Canvas 1200x630) ----------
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
  async function savePng(r, useAi) {
    if (useAi === undefined) useAi = !!(state.aiLoaded && state.aiCors);
    try { await document.fonts.load('900 24px "Noto Sans JP"'); } catch (e) { /* ignore */ }
    const W = 1200, H = 630, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#16308a'); bg.addColorStop(1, '#070f2e');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#ffd54a'; g.lineWidth = 8; g.strokeRect(14, 14, W - 28, H - 28);
    // emblem
    const svg = emblemSvg(r, false);
    const img = new Image();
    await new Promise((res) => { img.onload = res; img.onerror = res; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
    g.save(); g.beginPath(); g.roundRect ? g.roundRect(50, 50, 400, 400, 24) : g.rect(50, 50, 400, 400); g.clip(); g.drawImage(useAi ? $('.portrait .ai') : img, 50, 50, 400, 400); g.restore();
    g.strokeStyle = '#ffd54a'; g.lineWidth = 6; g.beginPath(); g.roundRect ? g.roundRect(50, 50, 400, 400, 24) : g.rect(50, 50, 400, 400); g.stroke();
    // main char
    g.font = '900 220px "Noto Sans JP", sans-serif'; g.textAlign = 'center'; g.lineJoin = 'round';
    const ch = Array.from(r.baseName)[0] || '?';
    if (!useAi) { g.lineWidth = 22; g.strokeStyle = PALETTE[r.attrs[0]][2]; g.strokeText(ch, 250, 300); g.fillStyle = '#fff'; g.fillText(ch, 250, 300); }
    // rank
    g.font = '900 64px "Noto Sans JP", sans-serif'; g.lineWidth = 12; g.strokeStyle = '#7a1a00'; g.strokeText(r.rank, 400, 120); g.fillStyle = '#ffe27a'; g.fillText(r.rank, 400, 120);
    g.textAlign = 'left';
    // text
    const X = 490;
    g.font = '700 22px "Noto Sans JP", sans-serif'; g.fillStyle = '#a9bbf2';
    g.fillText(E.coreName(r.parents[0].name) + ' × ' + E.coreName(r.parents[1].name), X, 80);
    g.font = '900 48px "Noto Sans JP", sans-serif'; g.lineWidth = 10; g.strokeStyle = '#070f2e'; g.fillStyle = '#fff';
    let nameFs = 48; while (g.measureText(r.name).width > 680 && nameFs > 28) { nameFs -= 2; g.font = '900 ' + nameFs + 'px "Noto Sans JP", sans-serif'; }
    g.strokeText(r.name, X, 138); g.fillText(r.name, X, 138);
    // attr orbs
    const cols = ['#ff4b3a', '#2f9bff', '#35c75a', '#ffd83a', '#a24bff'];
    let ox = X + 18;
    r.attrs.filter((a) => a >= 0).forEach((a) => { g.beginPath(); g.fillStyle = cols[a]; g.arc(ox, 175, 17, 0, 7); g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = a === 3 ? '#6a4a00' : '#fff'; g.font = '900 17px "Noto Sans JP"'; g.textAlign = 'center'; g.fillText(ATTR[a], ox, 181); g.textAlign = 'left'; ox += 42; });
    g.fillStyle = '#fff'; g.font = '700 22px "Noto Sans JP", sans-serif';
    g.fillText(r.types.map((t) => TYPE_NAME[t]).join(' / ') + '  ・  ' + (r.evolves ? '進化あり' : '非進化') + (r.evolving ? '・スキル進化' : ''), ox + 6, 182);
    g.fillStyle = '#ffd54a'; g.font = '900 20px "Noto Sans JP"'; g.fillText('HP ' + fmt(r.stats.hp) + '   攻撃 ' + fmt(r.stats.atk) + '   回復 ' + fmt(r.stats.rcv), X, 222);
    // awakenings
    const catCol = { hp: '#29a84a', atk: '#e0443a', rcv: '#e0589f', def: '#4a63cc', res: '#2f8bdc', skill: '#d79a0a', time: '#2fb5b0', combo: '#ee7d1a', orb: '#8a52e0', kill: '#7a4a2a', misc: '#667' };
    r.awakenings.forEach((id, i) => {
      const a = AWK[id], cx = X + 26 + i * 62, cy = 268;
      g.beginPath(); g.arc(cx, cy, 25, 0, 7); g.fillStyle = catCol[a[2]]; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '900 ' + (a[1].length >= 5 ? 11 : a[1].length >= 4 ? 13 : 15) + 'px "Noto Sans JP"'; g.fillText(a[1], cx, cy + 5); g.textAlign = 'left';
    });
    r.superAwakenings.forEach((id, i) => {
      const a = AWK[id], cx = X + 26 + i * 62, cy = 330;
      g.beginPath(); g.arc(cx, cy, 25, 0, 7); g.fillStyle = catCol[a[2]]; g.fill(); g.lineWidth = 4; g.strokeStyle = '#ffd54a'; g.stroke();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '900 ' + (a[1].length >= 5 ? 11 : a[1].length >= 4 ? 13 : 15) + 'px "Noto Sans JP"'; g.fillText(a[1], cx, cy + 5); g.textAlign = 'left';
    });
    // skills
    const act = r.active;
    g.fillStyle = '#ffd54a'; g.font = '900 20px "Noto Sans JP"'; g.fillText('LS ' + r.leader.name, X, 392);
    g.fillStyle = '#fff'; g.font = '500 18px "Noto Sans JP"'; wrapText(g, plain(r.leader.desc), X, 418, 670, 26, 3);
    g.fillStyle = '#ffd54a'; g.font = '900 20px "Noto Sans JP"'; g.fillText('SK ' + act.name + '  (' + (act.cdMax === act.cdMin ? act.cdMax : act.cdMax + '→' + act.cdMin) + 'T)', X, 508);
    g.fillStyle = '#fff'; g.font = '500 18px "Noto Sans JP"'; wrapText(g, plain(act.desc), X, 534, 670, 26, 2);
    g.fillStyle = '#8ea3e8'; g.font = '700 16px "Noto Sans JP"'; g.fillText('パズドラ キャラ合成ラボ  #パズドラ合成ラボ', 50, 590);
    if (useAi) { try { g.getImageData(0, 0, 1, 1); } catch (e) { return savePng(r, false); } }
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
    const r = E.generate(state.A, state.B, variant || 0, META);
    state.variant = r.variant;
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
      select('A', A); select('B', B); state.variant = x.v; fuse(false, x.v);
      $('#stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
  }

  function randomPair() {
    const ok = ROWS.filter((r) => r[9] >= 5 && !(E.MATERIAL_TYPES.has(r[6]) && r[7] < 0));
    const pick = () => ok[Math.floor(Math.random() * ok.length)];
    select('A', pick()); select('B', pick());
    state.variant = 0; fuse(true, 0);
  }

  // ---------- init ----------
  function init() {
    if (!ROWS.length) {
      $('#hint').innerHTML = 'キャラデータを読み込めませんでした。ページを再読み込み(Ctrl+F5 / 強制更新)してください。解決しない場合は <b>python tools/build_data.py</b> で data/ を生成してください。';
      $('#hint').style.color = '#ffb4a8';
      return;
    }
    buildPicker('A'); buildPicker('B'); updateReady(); renderHistory(); buildSettings();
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
    if (a && b) { select('A', a); select('B', b); state.variant = +q.get('v') || 0; fuse(false, state.variant); }
  }
  init();
})();
