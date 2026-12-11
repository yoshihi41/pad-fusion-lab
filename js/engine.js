/*
 * パズドラフュージョンラボ - 合成エンジン v2
 *
 * 「現在の環境」= 直近に実装された実在キャラ(env.js のテンプレート)のスキル・LS・覚醒・
 * 超覚醒・ステータス・進化構成。2体の親キャラの属性/タイプ/特性を反映しながら、
 * テンプレートの属性・タイプ表記を置き換えて混成することで、現環境に沿ったキャラを生成する。
 * 同じ組み合わせ+バリアントなら常に同じ結果になる(シード付き乱数)。ブラウザ/Node両対応。
 */
(function (root) {
  'use strict';

  const ATTR = ['火', '水', '木', '光', '闇'];
  const ATTR_ADJ = ['紅蓮', '蒼海', '翠嵐', '聖輝', '常闇'];
  const ATTR_SKILL_PREFIX = [['烈火', '焔', '紅蓮'], ['蒼流', '氷刃', '潮'], ['翠風', '森羅', '碧'], ['極光', '聖', '輝'], ['冥', '黒', '常闇']];
  const TYPE_NAME = { 0: '進化用', 1: 'バランス', 2: '体力', 3: '回復', 4: 'ドラゴン', 5: '神', 6: '攻撃', 7: '悪魔', 8: 'マシン', 12: '能力覚醒用', 14: '強化合成用', 15: '売却用' };
  const TYPE_NOUN = { 1: '覇王', 2: '守護者', 3: '聖者', 4: '龍王', 5: '神帝', 6: '闘神', 7: '魔王', 8: '機神' };
  const MATERIAL_TYPES = new Set([0, 12, 14, 15]);
  const WEAPON_AWOKEN = new Set([83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 138]);
  // タイプID -> 潜在キラー(潜在覚醒ID) / 各タイプに対するキラー対象
  const TYPE_TO_LATENT = { 5: 20, 4: 21, 7: 22, 8: 23, 1: 24, 6: 25, 2: 26, 3: 27 };
  const KILL_TARGETS = { 5: [7], 4: [8, 3], 7: [5], 8: [5, 1], 1: [5, 4, 7, 8, 1, 6, 2, 3], 6: [7, 2], 2: [8, 3], 3: [4, 6] };
  const LIMIT120 = [10, 5, 5];
  const PLUS = [990, 495, 297];

  // ---- 覚醒スキル名 (index = 覚醒ID) ----
  const AWK_JA = ["？", "HP強化", "攻撃強化", "回復強化", "火ダメージ軽減", "水ダメージ軽減", "木ダメージ軽減", "光ダメージ軽減", "闇ダメージ軽減", "自動回復", "バインド耐性", "暗闇耐性", "お邪魔耐性", "毒耐性", "火ドロップ強化", "水ドロップ強化", "木ドロップ強化", "光ドロップ強化", "闇ドロップ強化", "操作時間延長", "バインド回復", "スキルブースト", "火属性強化", "水属性強化", "木属性強化", "光属性強化", "闇属性強化", "2体攻撃", "封印耐性", "回復ドロップ強化", "マルチブースト", "ドラゴンキラー", "神キラー", "悪魔キラー", "マシンキラー", "バランスキラー", "攻撃キラー", "体力キラー", "回復キラー", "進化用キラー", "能力覚醒用キラー", "強化合成用キラー", "売却用キラー", "コンボ強化", "ガードブレイク", "追加攻撃", "チームHP強化", "チーム回復強化", "ダメージ無効貫通", "覚醒アシスト", "超追加攻撃", "スキルチャージ", "バインド耐性+", "操作時間延長+", "雲耐性", "操作不可耐性", "スキルブースト+", "HP50%以上強化", "HP50%以下強化", "回復L字消し", "L字消し攻撃", "超コンボ強化", "コンボドロップ", "スキルボイス", "ダンジョンボーナス", "HP弱化", "攻撃弱化", "回復弱化", "暗闇耐性+", "お邪魔耐性+", "毒耐性+", "お邪魔ドロップの加護", "毒ドロップの加護", "火コンボ強化", "水コンボ強化", "木コンボ強化", "光コンボ強化", "闇コンボ強化", "十字消し攻撃", "3色攻撃強化", "4色攻撃強化", "5色攻撃強化", "超つなげ消し強化", "ドラゴンタイプ追加", "神タイプ追加", "悪魔タイプ追加", "マシンタイプ追加", "バランスタイプ追加", "攻撃タイプ追加", "体力タイプ追加", "回復タイプ追加", "副属性変更・火", "副属性変更・水", "副属性変更・木", "副属性変更・光", "副属性変更・闇", "2体攻撃+", "スキルチャージ+", "自動回復+", "火ドロップ強化+", "水ドロップ強化+", "木ドロップ強化+", "光ドロップ強化+", "闇ドロップ強化+", "回復ドロップ強化+", "スキルブーストマイナス", "浮遊", "コンボ強化+", "L字消し攻撃+", "ダメージ無効貫通+", "十字消し攻撃+", "超コンボ強化+", "3色攻撃強化+", "4色攻撃強化+", "5色攻撃強化+", "バインド回復+", "火列強化×3", "水列強化×3", "木列強化×3", "光列強化×3", "闇列強化×3", "火コンボ強化+", "水コンボ強化+", "木コンボ強化+", "光コンボ強化+", "闇コンボ強化+", "T字消し攻撃", "全パラメータ強化", "陽の加護", "陰の加護", "熟成", "部位破壊ボーナス", "アフタヌーンティー", "火水同時攻撃", "水木同時攻撃", "木火同時攻撃", "スキル遅延耐性", "5色ドロップ強化", "アシスト共鳴", "自力", "操作時間変更耐性", "達人多色強化", "全パラメータ強化+", "加速", "超絶コンボ強化", "希望のソウル", "勇気のソウル", "幸運のソウル", "アシスト無効耐性", "火縦消し攻撃", "水縦消し攻撃", "木縦消し攻撃", "光縦消し攻撃", "闇縦消し攻撃"];
  const SHORT = {
    1: 'HP', 2: '攻', 3: '回', 9: '自回', 10: 'バ耐', 11: '暗耐', 12: '邪耐', 13: '毒耐', 19: '時間', 20: 'バ回', 21: 'SB', 27: '2体', 28: '封耐', 29: '回ド', 30: 'マルチ',
    43: 'コン', 44: 'ガード', 45: '追撃', 46: 'T-HP', 47: 'T-回', 48: '貫通', 49: 'アシスト', 50: '超追', 51: 'SC', 52: 'バ耐+', 53: '時間+', 54: '雲耐', 55: '不可耐',
    56: 'SB+', 57: 'HP↑', 58: 'HP↓', 59: '回L', 60: 'L攻', 61: '超コン', 62: 'コンド', 63: 'ボイス', 64: 'ボーナス', 68: '暗耐+', 69: '邪耐+', 70: '毒耐+',
    78: '十字', 82: 'つなげ', 96: '2体+', 97: 'SC+', 98: '自回+', 104: '回ド+', 105: 'アンチSB', 106: '浮遊', 107: 'コン+', 108: 'L攻+', 109: '貫通+', 110: '十字+',
    111: '超コン+', 115: 'バ回+', 126: 'T攻', 127: '全能', 130: '熟成', 131: '部位', 132: '紅茶', 136: '遅延耐', 137: '5色', 138: '共鳴', 139: '自力', 140: '時変耐',
    141: '達人', 142: '全能+', 143: '加速', 144: '超絶', 145: '希望', 146: '勇気', 147: '幸運', 148: '無効耐',
  };
  const AWK = {};
  (function () {
    const cat = (id) => {
      if ([1, 46, 127, 142].includes(id)) return 'hp';
      if ([3, 9, 29, 47, 98, 104].includes(id)) return 'rcv';
      if ((id >= 4 && id <= 8) || id === 59) return 'def';
      if ([10, 11, 12, 13, 28, 52, 54, 55, 68, 69, 70, 136, 140, 148].includes(id)) return 'res';
      if ([21, 51, 56, 97, 105].includes(id)) return 'skill';
      if ([19, 53].includes(id)) return 'time';
      if ([43, 61, 107, 111, 144, 62, 141].includes(id) || (id >= 73 && id <= 77) || (id >= 121 && id <= 125)) return 'combo';
      if ((id >= 14 && id <= 18) || (id >= 99 && id <= 103)) return 'orb';
      if (id >= 31 && id <= 42) return 'kill';
      if ([30, 49, 63, 64, 130, 131, 132, 138, 139, 143, 145, 146, 147].includes(id)) return 'misc';
      return 'atk';
    };
    for (let i = 1; i < AWK_JA.length; i++) {
      const n = AWK_JA[i];
      AWK[i] = [n, SHORT[i] || (n.length > 3 ? n.slice(0, 3) : n), cat(i), true];
    }
  })();

  // 属性ファミリー (覚醒ID群)
  const FAMILIES = [[4, 5, 6, 7, 8], [14, 15, 16, 17, 18], [22, 23, 24, 25, 26], [73, 74, 75, 76, 77], [99, 100, 101, 102, 103], [116, 117, 118, 119, 120],
    [121, 122, 123, 124, 125], [149, 150, 151, 152, 153]];
  const AWK_ATTR = {};
  FAMILIES.forEach((fam, fi) => fam.forEach((id, ai) => { AWK_ATTR[id] = [fi, ai]; }));
  const PAIR_AWK = { 133: [0, 1], 134: [1, 2], 135: [2, 0] };

  // ---- 乱数 ----
  function hashSeed(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }
  function makeRng(seedStr) {
    let a = hashSeed(seedStr);
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
  function wpick(rng, items, wfn) {
    let total = 0;
    const ws = items.map((it) => { const w = Math.max(0, wfn(it)); total += w; return w; });
    if (total <= 0) return items[Math.floor(rng() * items.length)];
    let r = rng() * total;
    for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i]; }
    return items[items.length - 1];
  }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const pop = (n) => { let c = 0; while (n) { c += n & 1; n >>= 1; } return c; };

  function toMon(r) {
    return {
      id: r[0], name: r[1], alt: r[2], attrs: [r[3], r[4], r[5]], types: [r[6], r[7], r[8]],
      rarity: r[9], cost: r[10], hp: r[11], atk: r[12], rcv: r[13], root: r[14],
      ult: !!(r[15] & 1), collab: !!(r[15] & 2), assist: !!(r[15] & 4), weapon: !!(r[15] & 8), lb: !!(r[15] & 16),
      aMask: r[16], lMask: r[17], awk: r[18] || [], sa: r[19] || [],
    };
  }

  // 名前の「核」部分
  function coreName(name) {
    let s = String(name).replace(/[〈<＜【\[（(][^〉>＞】\]）)]*[〉>＞】\]）)]/g, '').trim();
    if (s.includes('＆')) s = s.split('＆').pop().trim();
    if (s.includes('・')) {
      const parts = s.split('・').filter(Boolean);
      const last = parts[parts.length - 1];
      s = last.length >= 2 ? last : parts.join('・');
    }
    s = s.replace(/[ 　]+/g, '');
    return s.length ? s : String(name);
  }
  function mixName(a, b, rng) {
    const A = Array.from(a), B = Array.from(b);
    if (A.length <= 1 && B.length <= 1) return a + b;
    const ka = Math.max(1, Math.round(A.length * (0.4 + rng() * 0.2)));
    const kb = Math.max(1, Math.round(B.length * (0.4 + rng() * 0.2)));
    let out = A.slice(0, ka).join('') + B.slice(B.length - kb).join('');
    out = out.replace(/ー{2,}/g, 'ー');
    if (Array.from(out).length > 9) out = Array.from(out).slice(0, 9).join('');
    return out;
  }

  // ---- 属性/タイプの置換 (テンプレート -> 合成キャラ) ----
  function buildMap(tList, fList, size, avoid) {
    // テンプレートの属性(タイプ) -> 合成キャラの属性(タイプ)。異なる要素が同じ先に潰れないようにする
    const map = {};
    const used = new Set();
    const spare = (avoid || []).filter((x, i, a) => a.indexOf(x) === i);
    const take = (want) => {
      if (want !== undefined && want >= 0 && !used.has(want)) { used.add(want); return want; }
      const c = spare.find((x) => !used.has(x));
      if (c !== undefined) { used.add(c); return c; }
      return want >= 0 ? want : fList[0];
    };
    tList.forEach((ta, i) => { if (map[ta] === undefined) map[ta] = take(fList[i]); });
    for (let s = 0; s < size; s++) { if (map[s] === undefined) map[s] = take(undefined); }
    return map;
  }
  const ATTR_RE = '[火水木光闇]';
  function remapText(text, am, tm, typeKeys) {
    if (!text) return text;
    const ai = (c) => ATTR[am[ATTR.indexOf(c)]];
    // [火コンボ強化] [水木同時攻撃] [火] など
    let out = text.replace(/\[([火水木光闇]+)(コンボ強化|列強化|縦消し攻撃|同時攻撃)?\]/g, (m, a, suf) => '[' + Array.from(a).map(ai).join('') + (suf || '') + ']');
    // 火属性 / 水を5個 / 闇の2コンボ / 火と水属性
    out = out.replace(new RegExp('(' + ATTR_RE + ')(?=(?:と' + ATTR_RE + ')*(?:属性|ドロップ|を\\d+個|の\\d+コンボ))', 'g'), (c) => ai(c));
    out = out.replace(/\[(ドラゴン|神|悪魔|マシン|バランス|攻撃|体力|回復)タイプ\]/g, (m, t) => {
      const id = typeKeys[t];
      return id !== undefined && tm[id] !== undefined ? '[' + TYPE_NAME[tm[id]] + 'タイプ]' : m;
    });
    return out;
  }
  const TYPE_KEYS = {};
  Object.keys(TYPE_NAME).forEach((k) => { TYPE_KEYS[TYPE_NAME[k]] = +k; });
  function remapAwk(id, am) {
    if (AWK_ATTR[id]) { const [fi, ai] = AWK_ATTR[id]; return FAMILIES[fi][am[ai]]; }
    if (PAIR_AWK[id]) {
      const [a, b] = PAIR_AWK[id]; const na = am[a], nb = am[b];
      for (const k of Object.keys(PAIR_AWK)) { const p = PAIR_AWK[k]; if ((p[0] === na && p[1] === nb) || (p[0] === nb && p[1] === na)) return +k; }
      return 79; // 3色攻撃強化で代替
    }
    return id;
  }

  // ---- 環境 ----
  const envCache = new WeakMap();
  function prep(env) {
    if (envCache.has(env)) return envCache.get(env);
    const T = env.templates;
    const freq = {}; const saFreq = {};
    T.forEach((t) => { new Set(t.awk).forEach((i) => { freq[i] = (freq[i] || 0) + 1; }); new Set(t.sa).forEach((i) => { saFreq[i] = (saFreq[i] || 0) + 1; }); });
    const scores = T.map(score).sort((a, b) => a - b);
    const p = { freq, saFreq, scores };
    envCache.set(env, p);
    return p;
  }
  function atkMult(d) { const m = /攻撃力が(\d+(?:\.\d+)?)倍/.exec(d || ''); return m ? parseFloat(m[1]) : 1; }
  function capOf(d) { const m = /上限値が(\d+)(億|兆)/.exec(d || ''); return m ? parseInt(m[1], 10) * (m[2] === '兆' ? 10000 : 1) : 0; }
  function score(t) { return Math.log(1 + atkMult(t.ls.d)) * 6 + Math.log(1 + capOf(t.as.d)) * 2 + (t.sa ? t.sa.length : 0) * 0.5 + t.atk / 1500; }
  function percentile(q, v) { let i = 0; while (i < 100 && q[i] < v) i++; return i; }

  function genSkillName(rng, base, main) {
    const noun = pick(rng, ['ブレイク', 'ストーム', 'インパクト', 'ブースト', 'クロス', 'フュージョン', 'レゾナンス', 'ノヴァ', 'ジェネシス', 'オーバードライブ', 'ゲート', 'リバース']);
    const pre = rng() < 0.5 ? pick(rng, ATTR_SKILL_PREFIX[main]) : Array.from(base).slice(0, 4).join('');
    return pre + '・' + noun;
  }
  const LS_NAME = ['双極の覇道', '融合の極み', '共鳴する双星', '交わる運命', '二重螺旋の継承', '混成の祝福', '超越のシンクロ', '無限連鎖の王道', '契約の継承者', '次元を超えし絆'];

  function latentPlan(types) {
    const ids = [];
    types.slice(0, 2).forEach((t) => { (KILL_TARGETS[t] || []).slice(0, 1).forEach((target) => { const l = TYPE_TO_LATENT[target]; if (l && !ids.includes(l)) ids.push(l); }); });
    if (ids.length < 2) { const alt = TYPE_TO_LATENT[(types[0] === 4 ? 8 : 7)]; if (alt && !ids.includes(alt)) ids.push(alt); }
    return ids.slice(0, 2).map((id) => ({ id, w: 2 })).concat([{ id: 11, w: 1 }, { id: 4, w: 1 }]);
  }

  // ---- 本体 ----
  function generate(rowA, rowB, variant, meta, env) {
    variant = variant || 0;
    const A = typeof rowA.id === 'number' ? rowA : toMon(rowA);
    const B = typeof rowB.id === 'number' ? rowB : toMon(rowB);
    const rng = makeRng(A.id + 'x' + B.id + '#' + variant);
    if (!env || !env.templates || !env.templates.length) throw new Error('env missing');
    const P = prep(env);
    const T = env.templates, N = T.length;

    // 属性・タイプ
    const main = A.attrs[0] >= 0 ? A.attrs[0] : 0;
    const sub = B.attrs[0] >= 0 ? B.attrs[0] : main;
    const thirdCand = [A.attrs[1], B.attrs[1]].filter((v) => v >= 0);
    const third = thirdCand.length && rng() < 0.5 ? pick(rng, thirdCand) : -1;
    const attrs = [main, sub, third];
    const tcand = [A.types[0], B.types[0], A.types[1], B.types[1], A.types[2], B.types[2]].filter((t) => t >= 0 && !MATERIAL_TYPES.has(t));
    const types = [];
    tcand.forEach((t) => { if (!types.includes(t) && types.length < 3) types.push(t); });
    if (!types.length) types.push(1);

    // テンプレート選択 (新しいほど選ばれやすい + 親の特性/タイプが近いほど)
    const wT = (t, i, fm) => {
      const rec = 0.25 + Math.pow(i / (N - 1), 2) * 2;
      const share = t.t.filter((x) => types.includes(x)).length;
      const sim = fm === 'l' ? pop(A.lMask & t.lm) + pop(B.lMask & t.lm) : pop(A.aMask & t.am) + pop(B.aMask & t.am);
      return rec * (1 + 0.5 * share) * (1 + 0.12 * sim) * (A.collab || B.collab ? 1 : (t.collab ? 0.7 : 1));
    };
    const idx1 = wpick(rng, T.map((_, i) => i), (i) => wT(T[i], i, 'l'));
    const T1 = T[idx1];
    const idx2 = wpick(rng, T.map((_, i) => i), (i) => (i === idx1 ? 0 : wT(T[i], i, 'a')));
    const T2 = T[idx2];

    const attrAvoid = [main, sub, third, A.attrs[1], B.attrs[1], 0, 1, 2, 3, 4].filter((x) => x >= 0);
    const fMapFor = (t) => buildMap(t.a, attrs, 5, attrAvoid);
    const typeAvoid = types.concat([1, 2, 3, 4, 5, 6, 7, 8]);
    const tMapFor = (t) => buildMap(t.t.length ? t.t : [1], types, 15, typeAvoid);
    const m1 = fMapFor(T1), m2 = fMapFor(T2), tm1 = tMapFor(T1), tm2 = tMapFor(T2);
    const r1 = (s) => remapText(s, m1, tm1, TYPE_KEYS), r2 = (s) => remapText(s, m2, tm2, TYPE_KEYS);

    // 名前
    const coreA = coreName(A.name), coreB = coreName(B.name);
    const baseName = mixName(coreA, coreB, rng);
    const noun = TYPE_NOUN[types[0]] || '覇者';
    const epithet = ATTR_ADJ[main] + 'の' + (rng() < 0.5 ? '融合' : '双極') + noun;

    // ステータス: テンプレートのLv99値を基準に、親の個性(全体に対する百分位)で±数%寄せる
    const q = env.q;
    const pc = (k) => (percentile(q[k], A[k]) + percentile(q[k], B[k])) / 200;
    const baseStat = (k) => T1[k] * 0.65 + T2[k] * 0.35;
    const amp = { hp: 0.14, atk: 0.14, rcv: 0.3 };
    const lv99 = {};
    ['hp', 'atk', 'rcv'].forEach((k) => { lv99[k] = Math.max(1, Math.round(baseStat(k) * (1 - amp[k] / 2 + amp[k] * pc(k)) * (0.985 + rng() * 0.03))); });
    // 進化キャラはLv110/120にならない(シンクロ覚醒で強化)。非進化キャラは必ずLv120まで
    const lb = T1.pre ? 0 : (T1.lb || 30);
    // 下限保証: 最大Lv(Lv120/Lv99)+297 でも HP12000 / 攻撃8000 / 回復1000 を下回らない
    const FLOOR = { hp: [12000, 4200], atk: [8000, 2800], rcv: [1000, 420] };
    ['hp', 'atk', 'rcv'].forEach((k, i) => {
      const f = lb ? 1 + (lb + LIMIT120[i]) / 100 : 1;
      const target = FLOOR[k][0] + FLOOR[k][1] * pc(k) * (0.6 + rng() * 0.8);
      const cur = lv99[k] * f + PLUS[i];
      if (cur < target) lv99[k] = Math.round(((target - PLUS[i]) / f));
    });
    const lv110 = {}, lv120 = {};
    ['hp', 'atk', 'rcv'].forEach((k, i) => {
      lv110[k] = lb ? Math.round(lv99[k] * (1 + lb / 100)) : null;
      lv120[k] = lb ? Math.round(lv99[k] * (1 + (lb + LIMIT120[i]) / 100)) : null;
    });
    const stats = { lv99, lv110: lb ? lv110 : null, lv120: lb ? lv120 : null, plus: { hp: PLUS[0], atk: PLUS[1], rcv: PLUS[2] }, limitBreak: lb };
    const rarity = T1.rar;
    const cost = T1.cost;

    // リーダースキル(テンプレート1)
    const leader = { name: pick(rng, LS_NAME), desc: r1(T1.ls.d) };

    // スキル(テンプレート2)。進化スキルがあれば段階ごとに
    const sName = genSkillName(rng, baseName, main);
    let active, evolving = null;
    if (T2.stages && T2.stages.length >= 2) {
      evolving = T2.stages.map((s, i) => ({ name: genSkillName(rng, baseName, main), desc: r2(s.d), cdMax: s.c[0], cdMin: s.c[1] }));
      active = evolving[evolving.length - 1];
    } else {
      active = { name: sName, desc: r2(T2.as.d), cdMax: T2.as.c[0], cdMin: T2.as.c[1] };
    }
    active.capVal = capOf(active.desc);

    // 覚醒: テンプレート1の並びを基本に、テンプレート2・親の覚醒を現環境で通用するものだけ混ぜる
    const usable = (id) => AWK[id] && !WEAPON_AWOKEN.has(id) && (P.freq[id] || 0) >= 3;
    let awakenings = T1.awk.map((id) => remapAwk(id, m1));
    const extra = [];
    T2.awk.forEach((id) => { const x = remapAwk(id, m2); if (usable(x)) extra.push([x, 2.2]); });
    [[A, 1.4], [B, 1.1]].forEach(([m, w]) => m.awk.forEach((id) => { if (usable(id)) extra.push([id, w]); }));
    const nRep = Math.min(extra.length, 2 + Math.floor(rng() * 3));
    const protect = new Set([0]);
    for (let r = 0; r < nRep; r++) {
      const cand = wpick(rng, extra, (e) => e[1] * (1 + (P.freq[e[0]] || 0) / 40));
      const slot = wpick(rng, awakenings.map((_, i) => i), (i) => (protect.has(i) ? 0 : (awakenings[i] === 56 || awakenings[i] === 52 ? 0.15 : 1)));
      const cnt = awakenings.filter((x) => x === cand[0]).length;
      if (cnt >= 3 || awakenings[slot] === cand[0]) continue;
      awakenings[slot] = cand[0];
    }
    if (!awakenings.includes(56) && !awakenings.includes(21)) awakenings[awakenings.length - 1 - Math.floor(rng() * 3)] = 56;
    let superAwakenings = T1.sa.map((id) => remapAwk(id, m1));
    if (superAwakenings.length && rng() < 0.5) {
      const ex = [];
      T2.sa.forEach((id) => ex.push(remapAwk(id, m2)));
      [A, B].forEach((m) => m.sa.forEach((id) => { if ((P.saFreq[id] || 0) >= 2) ex.push(id); }));
      const c = ex.filter((x) => AWK[x] && !superAwakenings.includes(x));
      if (c.length) superAwakenings[Math.floor(rng() * superAwakenings.length)] = pick(rng, c);
    }

    // 進化
    const evolves = !!T1.pre;
    const saAll = superAwakenings.slice();
    const sync = evolves ? Array.from(new Set([138, 142].concat(saAll))) : [138, 142];
    if (evolves) superAwakenings = [];
    let forms;
    const finalName = evolves ? epithet + '・' + baseName : baseName;
    const finalForm = { label: evolves ? '究極進化' : '非進化', name: finalName, rarity, awakenings, superAwakenings, sync, active, leader, evolving };
    if (evolves) {
      const p = T1.pre;
      const pAct = p.as ? { name: genSkillName(rng, baseName, sub), desc: r1(p.as.d), cdMax: p.as.c[0], cdMin: p.as.c[1] } : { name: '兆しの力', desc: '', cdMax: 0, cdMin: 0 };
      const pLs = p.ls ? { name: '兆しの力', desc: r1(p.ls.d) } : { name: '兆しの力', desc: '' };
      forms = [{ label: '進化前', name: baseName, rarity: p.rar, awakenings: (p.awk || []).map((id) => remapAwk(id, m1)), superAwakenings: [], active: pAct, leader: pLs, evolving: null }, finalForm];
    } else forms = [finalForm];

    const sc = score({ ls: { d: leader.desc }, as: { d: active.desc }, sa: superAwakenings, atk: lv99.atk });
    const pr = percentile2(P.scores, sc);
    const rank = pr >= 0.92 ? 'SS' : pr >= 0.7 ? 'S' : pr >= 0.35 ? 'A' : 'B';

    return {
      seed: A.id + 'x' + B.id + '#' + variant, variant, parents: [A, B], name: finalName, baseName, epithet, attrs, types, rarity, cost, stats,
      evolves, evolving, forms, awakenings, superAwakenings, sync, active, leader, rank, latent: 8, latentPlan: latentPlan(types),
      templates: [T1.id, T2.id],
    };
  }
  function percentile2(sorted, v) { let i = 0; while (i < sorted.length && sorted[i] < v) i++; return i / sorted.length; }

  // ---- Xポスト文 ----
  function weightedLen(s) { let n = 0; for (const ch of s) n += ch.charCodeAt(0) <= 0x10ff ? 1 : 2; return n; }
  function buildPostText(r, url) {
    const A = r.parents[0], B = r.parents[1];
    const aw = r.awakenings.map((id) => AWK[id][1]).join('/');
    const lines = [
      '【パズドラ合成】',
      coreName(A.name) + ' × ' + coreName(B.name),
      '＝ ' + r.name + ' (' + r.rank + ')',
      '属性: ' + r.attrs.filter((a) => a >= 0).map((a) => ATTR[a]).join('/') + '  タイプ: ' + r.types.map((t) => TYPE_NAME[t]).join('/'),
      '覚醒: ' + aw,
      (r.evolves ? '進化あり' : '非進化') + (r.evolving ? '・スキル進化' : ''),
      '#パズドラ #パズドラフュージョンラボ',
    ];
    const budget = 280 - 24;
    let text = lines.join('\n');
    for (const i of [4, 3, 5, 1]) { if (weightedLen(text) <= budget) break; lines[i] = null; text = lines.filter((l) => l !== null).join('\n'); }
    if (weightedLen(text) > budget) { let t = ''; for (const ch of text) { if (weightedLen(t + ch) > budget - 1) break; t += ch; } text = t + '…'; }
    return { text, url, weighted: weightedLen(text) + 24 };
  }

  const api = { ATTR, TYPE_NAME, AWK, AWK_JA, MATERIAL_TYPES, WEAPON_AWOKEN, TYPE_TO_LATENT, toMon, coreName, generate, buildPostText, weightedLen, makeRng, hashSeed, remapText, buildMap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PadEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
