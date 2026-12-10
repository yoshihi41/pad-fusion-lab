/*
 * パズドラ キャラ合成ラボ - 合成エンジン
 * 2体のキャラ + 「現環境メタ情報」から、新キャラ(名前・属性・タイプ・ステータス・
 * スキル・リーダースキル・覚醒・超覚醒・進化・進化スキル)を決定的に生成する。
 * 同じ組み合わせ+バリアントなら常に同じ結果になる(シード付き乱数)。
 * ブラウザ/Node 両対応。
 */
(function (root) {
  'use strict';

  const ATTR = ['火', '水', '木', '光', '闇'];
  const ATTR_ADJ = ['紅蓮', '蒼海', '翠嵐', '聖輝', '常闇'];
  const ATTR_SKILL_PREFIX = [
    ['烈火', '焔', '紅蓮'], ['蒼流', '氷刃', '潮'], ['翠風', '森羅', '碧'],
    ['極光', '聖', '輝'], ['冥', '黒', '常闇'],
  ];
  const TYPE_NAME = {
    0: '進化用', 1: 'バランス', 2: '体力', 3: '回復', 4: 'ドラゴン', 5: '神',
    6: '攻撃', 7: '悪魔', 8: 'マシン', 12: '能力覚醒用', 14: '強化合成用', 15: '売却用',
  };
  const TYPE_NOUN = {
    1: '覇王', 2: '守護者', 3: '聖者', 4: '龍王', 5: '神帝', 6: '闘神', 7: '魔王', 8: '機神',
  };
  const MATERIAL_TYPES = new Set([0, 12, 14, 15]);

  // 覚醒スキル: id -> [名前, 短縮, カテゴリ, 重複可]
  const AWK = {};
  function defAwk(id, name, short, cat, dup) { AWK[id] = [name, short, cat, !!dup]; }
  defAwk(1, 'HP強化', 'HP', 'hp', 1); defAwk(2, '攻撃強化', '攻', 'atk', 1); defAwk(3, '回復強化', '回', 'rcv', 1);
  ATTR.forEach((a, i) => {
    defAwk(4 + i, a + 'ダメージ軽減', a + '軽', 'def', 1);
    defAwk(14 + i, a + 'ドロップ強化', a + 'ド', 'orb', 1);
    defAwk(22 + i, a + '列強化', a + '列', 'atk', 1);
    defAwk(99 + i, a + 'ドロップ強化+', a + 'ド+', 'orb', 1);
  });
  defAwk(9, '自動回復', '自回', 'rcv', 1);
  defAwk(10, 'バインド耐性', 'バ耐', 'res', 1); defAwk(11, '暗闇耐性', '暗耐', 'res', 1);
  defAwk(12, 'お邪魔耐性', '邪耐', 'res', 1); defAwk(13, '毒耐性', '毒耐', 'res', 1);
  defAwk(19, '操作時間延長', '時間', 'time', 1); defAwk(20, 'バインド回復', 'バ回', 'res', 1);
  defAwk(21, 'スキルブースト', 'SB', 'skill', 1); defAwk(27, '2体攻撃', '2体', 'atk', 1);
  defAwk(28, '封印耐性', '封耐', 'res', 1); defAwk(29, '回復ドロップ強化', '回ド', 'orb', 1);
  defAwk(30, 'マルチブースト', 'マルチ', 'misc', 0);
  ['ドラゴン', '神', '悪魔', 'マシン', 'バランス', '攻撃', '体力', '回復', '進化用', '能力覚醒用', '強化合成用', '売却用']
    .forEach((n, i) => defAwk(31 + i, n + 'キラー', n.slice(0, 2) + 'K', 'kill', 1));
  defAwk(43, 'コンボ強化', 'コン', 'combo', 1); defAwk(44, 'ガードブレイク', 'ガード', 'atk', 0);
  defAwk(45, '追加攻撃', '追撃', 'atk', 1); defAwk(46, 'チームHP強化', 'T-HP', 'hp', 1);
  defAwk(47, 'チーム回復強化', 'T-回', 'rcv', 1); defAwk(48, 'ダメージ無効貫通', '貫通', 'atk', 1);
  defAwk(50, '超追加攻撃', '超追', 'atk', 1); defAwk(51, 'スキルチャージ', 'SC', 'skill', 1);
  defAwk(52, 'バインド耐性+', 'バ耐+', 'res', 1); defAwk(53, '操作時間延長+', '時間+', 'time', 1);
  defAwk(54, '雲耐性', '雲耐', 'res', 1); defAwk(55, '操作不可耐性', '不可耐', 'res', 1);
  defAwk(56, 'スキルブースト+', 'SB+', 'skill', 1); defAwk(57, 'HP80%以上強化', 'HP↑', 'atk', 0);
  defAwk(58, 'HP50%以下強化', 'HP↓', 'atk', 0); defAwk(59, 'L字消し軽減', 'L軽', 'def', 0);
  defAwk(60, 'L字消し攻撃', 'L攻', 'atk', 1); defAwk(61, '超コンボ強化', '超コン', 'combo', 1);
  defAwk(62, 'コンボドロップ生成', 'コンド', 'orb', 1); defAwk(63, 'スキルボイス', 'ボイス', 'misc', 0);
  defAwk(64, 'ダンジョンボーナス', 'ボーナス', 'misc', 0); defAwk(68, '暗闇耐性+', '暗耐+', 'res', 1);
  defAwk(69, 'お邪魔耐性+', '邪耐+', 'res', 1); defAwk(70, '毒耐性+', '毒耐+', 'res', 1);
  defAwk(82, '超つなげ消し強化', 'つなげ', 'atk', 1); defAwk(111, '超コンボ強化+', '超コン+', 'combo', 1);
  defAwk(126, 'T字消し攻撃', 'T攻', 'atk', 1); defAwk(130, '熟成', '熟成', 'misc', 1);

  // ---- 乱数 ----
  function hashSeed(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }
  function makeRng(seedStr) {
    let a = hashSeed(seedStr);
    const f = function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return f;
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
  const bit = (m, b) => (m >> b) & 1;

  // ---- モンスター行 -> オブジェクト ----
  function toMon(r) {
    return {
      id: r[0], name: r[1], alt: r[2],
      attrs: [r[3], r[4], r[5]], types: [r[6], r[7], r[8]],
      rarity: r[9], cost: r[10], hp: r[11], atk: r[12], rcv: r[13],
      root: r[14], ult: !!(r[15] & 1), collab: !!(r[15] & 2),
      aMask: r[16], lMask: r[17], awk: r[18] || [], sa: r[19] || [],
    };
  }

  // 名前の「核」部分 (〈〉【】や二つ名を除く)
  function coreName(name) {
    let s = name.replace(/[〈<＜【\[（(][^〉>＞】\]）)]*[〉>＞】\]）)]/g, '').trim();
    if (s.includes('＆')) s = s.split('＆').pop().trim();
    if (s.includes('・')) {
      const parts = s.split('・').filter(Boolean);
      const last = parts[parts.length - 1];
      s = last.length >= 2 ? last : parts.join('・');
    }
    s = s.replace(/[ 　]+/g, '');
    return s.length ? s : name;
  }
  function mixName(a, b, rng) {
    const A = Array.from(a), B = Array.from(b);
    if (A.length <= 1 && B.length <= 1) return a + b;
    const ka = Math.max(1, Math.round(A.length * (0.4 + rng() * 0.2)));
    const kb = Math.max(1, Math.round(B.length * (0.4 + rng() * 0.2)));
    let out = A.slice(0, ka).join('') + B.slice(B.length - kb).join('');
    // 長音・小書きで始まる/連続する不自然さを軽減
    out = out.replace(/ー{2,}/g, 'ー');
    if (out.length > 9) out = out.slice(0, 9);
    return out;
  }

  // ---- メタ情報ヘルパー ----
  function wlist(list, fallback) {
    return list && list.length ? list : fallback;
  }
  function sampleList(rng, list, fallback) {
    const l = wlist(list, fallback);
    return wpick(rng, l, (e) => e[1])[0];
  }
  function attrTag(a) { return '[' + ATTR[a] + ']'; }

  // ---- アクティブスキル ----
  const SKILL_NOUN = ['フュージョン・バースト', 'ジェミニ・ドライブ', 'クロスオーバー', 'レゾナンス', 'ユニゾン・ブレイク',
    'ゲネシス', 'インフィニティ・ゲート', 'コンバージェンス', 'アルカナ・ユニオン', 'カオス・ブレンド'];

  function genActive(rng, ctx, opts) {
    opts = opts || {};
    const { attrs, meta, A, B } = ctx;
    const inh = (b) => 1 + 1.3 * bit(A.aMask, b) + 1.3 * bit(B.aMask, b);
    const comps = [
      { id: 'cap', kind: 'dur', bit: 0, w: 3.0 }, { id: 'reduce', kind: 'dur', bit: 1, w: 2.2 },
      { id: 'board', kind: 'dur', bit: 4, w: 1.0 }, { id: 'atk', kind: 'dur', bit: 5, w: 1.2 },
      { id: 'time', kind: 'dur', bit: 12, w: 0.9 }, { id: 'nofall', kind: 'dur', bit: 11, w: 0.9 },
      { id: 'pierce', kind: 'dur', bit: 14, w: 1.6 },
      { id: 'convert', kind: 'inst', bit: 2, w: 3.0 }, { id: 'charge', kind: 'inst', bit: 3, w: 2.0 },
      { id: 'cleanse', kind: 'inst', bit: 6, w: 1.8 }, { id: 'heal', kind: 'inst', bit: 8, w: 0.8 },
      { id: 'hpcut', kind: 'inst', bit: 9, w: 0.5 }, { id: 'enhance', kind: 'inst', bit: 10, w: 0.8 },
      { id: 'shuffle', kind: 'inst', bit: 15, w: 0.3 }, { id: 'attack', kind: 'inst', bit: 7, w: 0.6 },
    ].map((c) => ({ ...c, w: c.w * inh(c.bit) }));

    const maxN = opts.maxComponents || 4;
    const minN = opts.minComponents || 2;
    let n = clamp(wpick(rng, [2, 3, 4], (k) => (k === 3 ? 0.5 : 0.25)), minN, maxN);
    const chosen = [];
    const pool = comps.filter((c) => !(opts.exclude || []).includes(c.id));
    while (chosen.length < n && pool.length) {
      const c = wpick(rng, pool, (x) => x.w);
      pool.splice(pool.indexOf(c), 1);
      chosen.push(c.id);
    }
    if (chosen.includes('heal') && chosen.includes('hpcut')) chosen.splice(chosen.indexOf('heal'), 1);
    if (!chosen.some((c) => ['convert', 'charge', 'cleanse', 'attack', 'heal', 'enhance', 'shuffle', 'hpcut'].includes(c)) && !chosen.includes('cap')) {
      chosen.push('convert');
    }
    const has = (id) => chosen.includes(id);

    const t = clamp(has('cap') ? wpick(rng, [2, 3, 4, 5, 6], (k) => (k === 3 || k === 4 ? 3 : 1.5)) : wpick(rng, [1, 2, 3, 4, 5], (k) => (k <= 3 ? 2 : 1)), 1, 8);
    const [main, sub, third] = attrs;
    const colorsPool = [main, sub].filter((v, i, a) => v >= 0 && a.indexOf(v) === i);
    if (third >= 0 && !colorsPool.includes(third) && rng() < 0.4) colorsPool.push(third);

    const durParts = [];
    let capVal = 0;
    if (has('board')) durParts.push(rng() < 0.65 ? '盤面が7×6マス' : '盤面が6×5マス');
    if (has('time')) durParts.push('操作時間が' + pick(rng, [1.5, 2, 3]) + '倍');
    if (has('nofall')) durParts.push('落ちコンなし');
    if (has('atk')) durParts.push(rng() < 0.5 ? ATTR[main] + '属性の攻撃力が' + pick(rng, [1.5, 2, 2.5, 3]) + '倍' : '全員の攻撃力が' + pick(rng, [1.5, 2]) + '倍');
    if (has('reduce')) durParts.push('受けるダメージを軽減(' + pick(rng, [25, 35, 50, 75]) + '％)');
    if (has('pierce')) durParts.push('ダメージ無効を貫通');
    if (has('cap')) {
      capVal = sampleList(rng, meta.caps, [[300, 1], [500, 1], [250, 1], [200, 1], [99, 1]]);
      const fmt = capVal >= 10000 ? capVal / 10000 + '兆' : capVal + '億';
      durParts.push('自分のダメージ上限値が' + fmt);
    }
    const inst = [];
    if (has('hpcut')) inst.push(capVal >= 500 && rng() < 0.4 ? 'HPが1になる。' : 'HPが' + pick(rng, [20, 30, 50]) + '％減少。');
    const cols = colorsPool.map(attrTag).concat(rng() < 0.4 ? ['[回復]'] : []);
    if (has('convert')) {
      if (rng() < 0.3) {
        inst.push(pick(rng, ['上段横2列', '下段横2列', '左端縦2列', '右端縦2列']) + 'を' + attrTag(main) + 'ドロップに変化。');
      } else {
        const colorTxt = cols.slice(0, 3).join('');
        inst.push('ロックを解除し、' + (rng() < 0.5 ? '全ドロップを' : '盤面を') + colorTxt + 'に変化。');
      }
    }
    if (has('enhance')) inst.push('全ドロップを強化。');
    if (has('shuffle')) inst.push('全ドロップを入れ替える。');
    if (has('attack')) inst.push('敵全体に攻撃力×' + pick(rng, [10, 20, 50, 100]) + '倍の' + ATTR[main] + '属性攻撃。');
    if (has('charge')) inst.push('自分以外のスキルが' + wpick(rng, [1, 2, 3, 4, 5], (k) => (k <= 3 ? 3 : 1)) + 'ターン溜まる。');
    if (has('cleanse')) inst.push(rng() < 0.6 ? '消せないドロップ、バインド、覚醒無効を全回復。' : 'バインド、覚醒無効を全回復。');
    if (has('heal')) inst.push(rng() < 0.5 ? 'HPを全回復。' : 'HPを' + pick(rng, [50, 100, 150]) + '％回復。');

    const pre = inst.filter((s) => s.startsWith('HP'));
    const post = inst.filter((s) => !s.startsWith('HP'));
    const sentences = [];
    sentences.push(...pre);
    if (durParts.length) sentences.push(t + 'ターンの間、' + durParts.join('、') + '。');
    sentences.push(...post);
    let desc = sentences.join('');
    if (opts.evolveSuffix) desc += 'スキルが進化。';

    // クールタイム (現環境の分布を参照し、効果量に応じて調整)
    const power = chosen.length * 1.6 + (capVal >= 300 ? 1.5 : 0) + (has('charge') ? 0.5 : 0) + (has('convert') ? 0.8 : 0);
    let target = clamp(Math.round(2 + power + rng() * 3), 2, 22);
    if (opts.cdScale) target = Math.max(2, Math.round(target * opts.cdScale));
    const cdList = wlist(meta.cooldowns, [[[4, 4], 1], [[6, 6], 1], [[10, 6], 1], [[15, 15], 1]]);
    const cd = wpick(rng, cdList, (e) => e[1] * Math.exp(-Math.abs(e[0][1] - target) / 2.2))[0];
    let cdMax = cd[0], cdMin = cd[1];
    if (rng() < 0.15 && cdMin > 3 && cdMax === cdMin) { cdMax = cdMin + pick(rng, [3, 4, 6]); }

    const prefix = pick(rng, ATTR_SKILL_PREFIX[main]);
    const name = prefix + '・' + pick(rng, SKILL_NOUN);
    return { name, desc, cdMax, cdMin, components: chosen, capVal };
  }

  // ---- リーダースキル ----
  const LS_NAME = ['双極の覇道', '融合の極み', '共鳴する双星', '交わる運命', '二重螺旋の継承', '混成の祝福', '超越のシンクロ', '無限連鎖の王道'];

  function genLeader(rng, ctx) {
    const { attrs, meta, A, B } = ctx;
    const inh = (b) => 1 + 1.3 * bit(A.lMask, b) + 1.3 * bit(B.lMask, b);
    const [main, sub] = attrs;
    const sameAttr = main === sub;
    const conds = [
      { id: 'drop', w: 3.0 * inh(3) }, { id: 'multi', w: sameAttr ? 0 : 2.2 * inh(4) },
      { id: 'shape', w: 1.6 * inh(9) }, { id: 'combo', w: 1.2 * inh(10) }, { id: 'always', w: 0.4 },
    ];
    const cond = wpick(rng, conds, (c) => c.w).id;
    const board = rng() < 0.18 * inh(5);
    const a = rng() < 0.7 ? main : sub;
    let condTxt = '';
    if (cond === 'drop') condTxt = attrTag(a) + 'を' + pick(rng, [4, 5, 5, 6]) + '個つなげて消すと';
    else if (cond === 'multi') condTxt = attrTag(main) + '、' + attrTag(sub) + 'の同時攻撃で';
    else if (cond === 'shape') {
      condTxt = pick(rng, ['[' + ATTR[a] + '縦消し攻撃]発動で', '[2体攻撃]発動で', '[L字消し攻撃]発動で', '[' + ATTR[a] + '横消し攻撃]発動で']);
    } else if (cond === 'combo') condTxt = attrTag(a) + 'の' + pick(rng, [2, 3, 4]) + 'コンボ以上で';
    else condTxt = '';

    const x = sampleList(rng, meta.atkMult, [[35, 1], [55, 1], [100, 1], [150, 1]]);
    const pieces = [];
    if (rng() < Math.min(0.95, 0.85 * inh(0) / 1.6)) {
      const p = sampleList(rng, meta.reduce, [[50, 1], [82, 1]]);
      pieces.push(p === 50 ? 'ダメージを半減' : 'ダメージを' + p + '％軽減');
    }
    pieces.push('攻撃力が' + x + '倍');
    if (rng() < 0.3 * inh(7)) pieces.push('回復力が' + pick(rng, [2, 3, 4, 5]) + '倍');
    if (rng() < 0.5 * inh(2)) pieces.push(sampleList(rng, meta.comboAdd, [[3, 1], [4, 1]]) + 'コンボ加算');
    if (rng() < 0.5 * inh(1)) pieces.push('固定' + sampleList(rng, meta.fixedDmg, [[1500, 1], [2000, 1]]) + '万ダメージ');

    let desc = (board ? '【7×6マス】' : '') + (cond === 'always' ? '毒ダメージを無効化。' : '') + condTxt + pieces.join('、') + '。';
    if (rng() < 0.85 * Math.min(1.6, inh(6))) {
      const h = sampleList(rng, meta.hpMult, [[2.8, 1], [1.4, 1]]);
      const target = sameAttr ? attrTag(main) : (rng() < 0.5 ? attrTag(main) : attrTag(main) + attrTag(sub));
      desc += target + '属性のHPが' + h + '倍。';
    }
    return { name: pick(rng, LS_NAME), desc, atkMult: x };
  }

  // ---- 覚醒 ----
  function genAwakenings(rng, ctx) {
    const { A, B, meta } = ctx;
    const freq = meta.awakeningFreq || {};
    const weight = {};
    Object.keys(AWK).forEach((id) => { weight[id] = 0.15 + (freq[id] || 0) * 3; });
    [A, B].forEach((m, idx) => m.awk.forEach((id) => { if (AWK[id]) weight[id] = (weight[id] || 0) + (idx === 0 ? 3.2 : 2.6); }));
    const ids = Object.keys(weight).map(Number);
    const res = [];
    const count = {};
    let guard = 0;
    while (res.length < 9 && guard++ < 500) {
      const id = wpick(rng, ids, (k) => {
        const c = count[k] || 0;
        if (c >= (AWK[k][3] ? 3 : 1)) return 0;
        return weight[k] * (c ? 0.55 : 1);
      });
      res.push(id);
      count[id] = (count[id] || 0) + 1;
    }
    // 現環境ではスキブ系が標準: 無ければ1つ入れ替える
    if (!res.includes(56) && !res.includes(21)) res[Math.floor(rng() * res.length)] = 56;
    // 並びは重要度順(スキブ/耐性を前方、ボイスを末尾)
    const rank = (id) => ({ skill: 0, res: 1, time: 2, combo: 3, atk: 4, orb: 5, hp: 6, rcv: 6, def: 7, kill: 8, misc: 9 }[AWK[id][2]] || 5);
    res.sort((p, q) => rank(p) - rank(q) || p - q);
    if (res.includes(63)) { res.splice(res.indexOf(63), 1); res.push(63); }
    return res;
  }

  function genSuper(rng, ctx) {
    const { A, B, meta } = ctx;
    const freq = meta.superFreq || {};
    const weight = {};
    Object.keys(freq).forEach((id) => { if (AWK[id]) weight[id] = 0.2 + freq[id] * 3; });
    [A, B].forEach((m, idx) => m.sa.forEach((id) => { if (AWK[id]) weight[id] = (weight[id] || 0) + (idx === 0 ? 3 : 2.4); }));
    if (!weight[56]) weight[56] = 1;
    const ids = Object.keys(weight).map(Number);
    const countDist = (meta.superCount || []).filter((e) => e[0] > 0);
    const n = clamp(sampleList(rng, countDist, [[4, 1]]), 3, 6);
    const out = [];
    while (out.length < n && out.length < ids.length) {
      const id = wpick(rng, ids.filter((k) => !out.includes(k)), (k) => weight[k]);
      out.push(id);
    }
    return out;
  }

  // ---- 本体 ----
  function generate(rowA, rowB, variant, meta) {
    meta = meta || {};
    variant = variant || 0;
    const A = typeof rowA.id === 'number' ? rowA : toMon(rowA);
    const B = typeof rowB.id === 'number' ? rowB : toMon(rowB);
    const rng = makeRng(A.id + 'x' + B.id + '#' + variant);

    // 属性
    const main = A.attrs[0];
    const sub = B.attrs[0];
    const thirdCand = [A.attrs[1], B.attrs[1]].filter((v) => v >= 0);
    const third = thirdCand.length && rng() < 0.5 ? pick(rng, thirdCand) : -1;
    const attrs = [main, sub, third];

    // タイプ
    const tcand = [A.types[0], B.types[0], A.types[1], B.types[1], A.types[2], B.types[2]]
      .filter((t) => t >= 0 && !MATERIAL_TYPES.has(t));
    const types = [];
    tcand.forEach((t) => { if (!types.includes(t) && types.length < 3) types.push(t); });
    if (!types.length) types.push(1);

    // ステータス (両親のブレンド + 現環境の中央値へ少し寄せる)
    const med = meta.median || {};
    const blend = (k) => {
      const base = A[k] * 0.55 + B[k] * 0.45;
      const m = med[k] || base;
      return Math.round((base * 0.8 + m * 0.2) * (0.97 + rng() * 0.07));
    };
    const stats = { hp: blend('hp'), atk: blend('atk'), rcv: blend('rcv') };
    const rarity = clamp(Math.max(A.rarity, B.rarity), 7, 10);
    const cost = clamp(Math.round(((A.cost + B.cost) / 2) * 1.05 / 5) * 5, 30, 99);

    // 名前
    const coreA = coreName(A.name), coreB = coreName(B.name);
    const baseName = mixName(coreA, coreB, rng);
    const noun = TYPE_NOUN[types[0]] || '覇者';
    const epithet = ATTR_ADJ[main] + 'の' + (rng() < 0.5 ? '融合' : '双極') + noun;
    const ctx = { A, B, attrs, types, meta };

    // 進化 / 非進化
    const pEvo = clamp((meta.evoShare != null ? meta.evoShare : 0.5) + (A.ult ? 0.08 : 0) + (B.ult ? 0.08 : 0) - (A.collab || B.collab ? 0.15 : 0), 0.15, 0.85);
    const evolves = rng() < pEvo;

    const awakenings = genAwakenings(rng, ctx);
    const superAwakenings = genSuper(rng, ctx);
    const leader = genLeader(rng, ctx);

    let active, evolving = null, forms;
    const evolvingP = clamp(0.35 + (meta.evolvingSkillShare || 0), 0.25, 0.6);
    if (evolves && rng() < evolvingP) {
      const stageCount = rng() < 0.8 ? 2 : 3;
      const stages = [];
      for (let i = 0; i < stageCount; i++) {
        const last = i === stageCount - 1;
        const s = genActive(rng, ctx, last
          ? { minComponents: 3, evolveSuffix: false }
          : { maxComponents: 2, minComponents: 2, evolveSuffix: true, exclude: ['cap', 'attack'], cdScale: 0.8 });
        stages.push(s);
      }
      // 後半ほど強い名前に
      stages.forEach((s, i) => { s.name = s.name + (i === stages.length - 1 ? '・真' : (stageCount === 3 ? ['・壱', '・弐'][i] : '・序')); });
      evolving = stages;
      active = stages[stages.length - 1];
    } else {
      active = genActive(rng, ctx, {});
    }

    const finalName = evolves ? epithet + '・' + baseName : baseName;
    if (evolves) {
      const baseSkill = genActive(rng, ctx, { maxComponents: 2, minComponents: 2, exclude: ['cap', 'pierce', 'attack'], cdScale: 1.4 });
      const x0 = pick(rng, [2, 2.5, 3, 4]);
      forms = [
        {
          label: '進化前', name: baseName, rarity: clamp(rarity - 2, 5, 8),
          awakenings: awakenings.slice(0, 4), superAwakenings: [],
          active: baseSkill, leader: { name: '兆しの力', desc: attrTag(main) + '属性の攻撃力が' + x0 + '倍。' },
        },
        { label: '究極進化', name: finalName, rarity, awakenings, superAwakenings, active, leader },
      ];
    } else {
      forms = [{ label: '非進化', name: finalName, rarity, awakenings, superAwakenings, active, leader }];
    }

    // 合成ランク
    const score = leader.atkMult * 0.35 + (stats.atk / 4000) * 20 + (stats.hp / 7000) * 15 + (active.capVal || 0) * 0.06 + superAwakenings.length * 2;
    const rank = score >= 95 ? 'SS' : score >= 75 ? 'S' : score >= 55 ? 'A' : 'B';

    return {
      seed: A.id + 'x' + B.id + '#' + variant, variant,
      parents: [A, B], name: finalName, baseName, epithet, attrs, types, rarity, cost, stats,
      evolves, evolving, forms, awakenings, superAwakenings, active, leader, rank,
      latent: 8,
    };
  }

  // ---- Xポスト文 ----
  function weightedLen(s) {
    let n = 0;
    for (const ch of s) n += ch.charCodeAt(0) <= 0x10ff ? 1 : 2;
    return n;
  }
  function buildPostText(r, url) {
    const A = r.parents[0], B = r.parents[1];
    const aw = r.awakenings.map((id) => AWK[id][1]).slice(0, 9).join('/');
    const lines = [
      '【パズドラ合成】',
      coreName(A.name) + ' × ' + coreName(B.name),
      '＝ ' + r.name + ' (' + r.rank + ')',
      '属性: ' + r.attrs.filter((a) => a >= 0).map((a) => ATTR[a]).join('/') + '  タイプ: ' + r.types.map((t) => TYPE_NAME[t]).join('/'),
      '覚醒: ' + aw,
      (r.evolves ? '進化あり' : '非進化') + (r.evolving ? '・スキル進化' : ''),
      '#パズドラ #パズドラ合成ラボ',
    ];
    const budget = 280 - 24; // URLは23+改行
    let text = lines.join('\n');
    // 長い場合は優先度の低い行から削る
    const dropOrder = [4, 3, 5, 1];
    for (const i of dropOrder) {
      if (weightedLen(text) <= budget) break;
      lines[i] = null;
      text = lines.filter((l) => l !== null).join('\n');
    }
    if (weightedLen(text) > budget) {
      let t = '';
      for (const ch of text) { if (weightedLen(t + ch) > budget - 1) break; t += ch; }
      text = t + '…';
    }
    return { text, url, weighted: weightedLen(text) + 24 };
  }

  const api = {
    ATTR, TYPE_NAME, AWK, MATERIAL_TYPES, toMon, coreName, generate, buildPostText, weightedLen, makeRng, hashSeed,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PadEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
