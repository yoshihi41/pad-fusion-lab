/* 図鑑フュージョン: アイコン画像を切り抜いて、創造的に合成する (サーバー不要 / ブラウザ内処理) */
(function (root) {
  'use strict';
  const S = 100;          // 図鑑アイコンの元サイズ
  const U = 420;          // 切り抜き後の作業サイズ

  // ---- 背景除去 (縁から色の連続する領域を塗りつぶして背景とみなす) ----
  // img: 画像 / sx,sy,sw,sh: 切り出し範囲。透過PNGならアルファをそのまま使い、そうでなければ背景を推定して除去する
  function segment(img, sx, sy, sw, sh) {
    sw = sw || 96; sh = sh || 96;
    const sc0 = Math.min(1, 200 / Math.max(sw, sh)) * (Math.max(sw, sh) < 200 ? 100 / Math.max(sw, sh) : 1);
    const w = Math.max(8, Math.round(sw * sc0)), h = Math.max(8, Math.round(sh * sc0));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    const N = w * h;
    // 透過PNGか?(四隅がほぼ透明)
    const cornerA = [0, w - 1, (h - 1) * w, N - 1].map((p) => d[p * 4 + 3]);
    const hasAlpha = cornerA.every((a) => a < 20);
    let alpha = new Float32Array(N), ok = true;
    if (hasAlpha) {
      for (let i = 0; i < N; i++) alpha[i] = d[i * 4 + 3] / 255;
    } else {
      const bg = new Uint8Array(N), seedC = new Int16Array(N * 3), q = [];
      const diff = (i, j) => Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]);
      const push = (p, sp) => { bg[p] = 1; seedC[p * 3] = d[sp * 4]; seedC[p * 3 + 1] = d[sp * 4 + 1]; seedC[p * 3 + 2] = d[sp * 4 + 2]; q.push(p); };
      for (let x = 0; x < w; x++) { if (!bg[x]) push(x, x); const p = (h - 1) * w + x; if (!bg[p]) push(p, p); }
      for (let y = 0; y < h; y++) { const p = y * w; if (!bg[p]) push(p, p); const p2 = p + w - 1; if (!bg[p2]) push(p2, p2); }
      const T_STEP = 30, T_SEED = 120;
      while (q.length) {
        const p = q.pop(), x = p % w, y = (p / w) | 0;
        for (let k = 0; k < 4; k++) {
          const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const n = ny * w + nx; if (bg[n]) continue;
          const i = n * 4, j = p * 4;
          const sd = Math.abs(d[i] - seedC[p * 3]) + Math.abs(d[i + 1] - seedC[p * 3 + 1]) + Math.abs(d[i + 2] - seedC[p * 3 + 2]);
          if (diff(i, j) < T_STEP && sd < T_SEED) { bg[n] = 1; seedC[n * 3] = seedC[p * 3]; seedC[n * 3 + 1] = seedC[p * 3 + 1]; seedC[n * 3 + 2] = seedC[p * 3 + 2]; q.push(n); }
        }
      }
      const fg = new Uint8Array(N); for (let i = 0; i < N; i++) fg[i] = bg[i] ? 0 : 1;
      const lab = new Int32Array(N); const sizes = [0]; let L = 0;
      for (let s0 = 0; s0 < N; s0++) {
        if (!fg[s0] || lab[s0]) continue;
        L++; let n = 0; const st = [s0]; lab[s0] = L;
        while (st.length) {
          const p = st.pop(); n++; const x = p % w, y = (p / w) | 0;
          [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
            const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
            const m = ny * w + nx; if (fg[m] && !lab[m]) { lab[m] = L; st.push(m); }
          });
        }
        sizes.push(n);
      }
      let big = 1; for (let i = 1; i <= L; i++) if (sizes[i] > sizes[big]) big = i;
      let total = 0; const keep = new Uint8Array(N);
      for (let i = 0; i < N; i++) if (lab[i] && sizes[lab[i]] >= Math.max(40, sizes[big] * 0.12)) { keep[i] = 1; total++; }
      const frac = total / N;
      let bfg = 0; for (let x = 0; x < w; x++) bfg += keep[x] + keep[(h - 1) * w + x]; for (let y = 0; y < h; y++) bfg += keep[y * w] + keep[y * w + w - 1];
      ok = frac > 0.1 && frac < 0.9 && bfg / (2 * (w + h)) < 0.3;
      if (ok) {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const p = y * w + x; if (!keep[p]) continue;
          const edge = (x > 0 && !keep[p - 1]) || (x < w - 1 && !keep[p + 1]) || (y > 0 && !keep[p - w]) || (y < h - 1 && !keep[p + w]);
          alpha[p] = edge ? 0.6 : 1;
        }
      } else {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const dx = (x - w / 2) / (w * 0.44), dy = (y - h * 0.52) / (h * 0.48), r = Math.sqrt(dx * dx + dy * dy);
          alpha[y * w + x] = r < 0.8 ? 1 : r > 1 ? 0 : (1 - r) / 0.2;
        }
      }
    }
    // アルファを付けた状態で U×U に収める(縦横比維持)
    const mk2 = document.createElement('canvas'); mk2.width = w; mk2.height = h;
    const mg = mk2.getContext('2d'); const md = mg.createImageData(w, h);
    for (let i = 0; i < N; i++) { md.data[i * 4] = md.data[i * 4 + 1] = md.data[i * 4 + 2] = 255; md.data[i * 4 + 3] = Math.round(alpha[i] * 255); }
    mg.putImageData(md, 0, 0);
    const out = document.createElement('canvas'); out.width = out.height = U;
    const og = out.getContext('2d'); og.imageSmoothingEnabled = true; og.imageSmoothingQuality = 'high';
    const fit = U / Math.max(w, h), dw = w * fit, dh = h * fit, ox = (U - dw) / 2, oy = (U - dh) / 2;
    og.drawImage(c, 0, 0, w, h, ox, oy, dw, dh);
    og.globalCompositeOperation = 'destination-in';
    try { og.filter = 'blur(' + (hasAlpha ? 0.6 : 1.6) + 'px)'; } catch (e) { /* ignore */ }
    og.drawImage(mk2, 0, 0, w, h, ox, oy, dw, dh);
    og.filter = 'none'; og.globalCompositeOperation = 'source-over';
    const od = og.getImageData(0, 0, U, U).data; let x0 = U, y0 = U, x1 = 0, y1 = 0;
    for (let y = 0; y < U; y++) for (let x = 0; x < U; x++) if (od[(y * U + x) * 4 + 3] > 100) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 <= x0 || y1 <= y0) { x0 = 0; y0 = 0; x1 = U - 1; y1 = U - 1; }
    return { c: out, bx: x0, by: y0, bw: x1 - x0 + 1, bh: y1 - y0 + 1, ok, full: sw > 150 || hasAlpha };
  }


  // ---- ゲーム画面風カード(800x420)用: 共通の背景(art/_bg.png)との差分でキャラを切り抜く ----
  const CARD_ROI = { x: 118, w: 572, h: 420 };   // 左のタイプ/アイコン列と右の覚醒列を除いた、キャラ絵の領域(800x420基準)
  function segmentCard(img, bg) {
    const sc = img.naturalWidth / 800;
    const sx = Math.round(CARD_ROI.x * sc), sw = Math.round(CARD_ROI.w * sc), sh = Math.round(CARD_ROI.h * sc);
    const get = (im) => { const c = document.createElement('canvas'); c.width = sw; c.height = sh; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, sx, 0, sw, sh, 0, 0, sw, sh); return [c, g.getImageData(0, 0, sw, sh).data]; };
    const [cv, d] = get(img);
    const bc = document.createElement('canvas'); bc.width = sw; bc.height = sh; const bg2 = bc.getContext('2d', { willReadFrequently: true });
    bg2.drawImage(bg, CARD_ROI.x * bg.naturalWidth / 800, 0, CARD_ROI.w * bg.naturalWidth / 800, CARD_ROI.h * bg.naturalHeight / 420, 0, 0, sw, sh);
    const b = bg2.getImageData(0, 0, sw, sh).data;
    const w = sw, h = sh, N = w * h;
    const soft = new Float32Array(N), bin = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const k = i * 4, df = Math.abs(d[k] - b[k]) + Math.abs(d[k + 1] - b[k + 1]) + Math.abs(d[k + 2] - b[k + 2]);
      const t = Math.max(0, Math.min(1, (df - 40) / 90)); soft[i] = t * t * (3 - 2 * t); bin[i] = df > 60 ? 1 : 0;
    }
    // 連結成分: 小さなノイズを除去
    const lab = new Int32Array(N), sizes = [0]; let L = 0;
    for (let s0 = 0; s0 < N; s0++) {
      if (!bin[s0] || lab[s0]) continue;
      L++; let n = 0; const st = [s0]; lab[s0] = L;
      while (st.length) { const p = st.pop(); n++; const x = p % w, y = (p / w) | 0;
        if (x > 0 && bin[p - 1] && !lab[p - 1]) { lab[p - 1] = L; st.push(p - 1); } if (x < w - 1 && bin[p + 1] && !lab[p + 1]) { lab[p + 1] = L; st.push(p + 1); }
        if (y > 0 && bin[p - w] && !lab[p - w]) { lab[p - w] = L; st.push(p - w); } if (y < h - 1 && bin[p + w] && !lab[p + w]) { lab[p + w] = L; st.push(p + w); } }
      sizes.push(n);
    }
    let big = 0; for (let i = 1; i <= L; i++) if (sizes[i] > big) big = sizes[i];
    const keep = new Uint8Array(N); let total = 0;
    for (let i = 0; i < N; i++) if (lab[i] && sizes[lab[i]] >= Math.max(30, big * 0.01)) { keep[i] = 1; total++; }
    // 閉処理(膨張→収縮): 暗い服など背景に近い部分の穴をふさぐ
    const R = 5, tmp = new Uint8Array(N), dil = new Uint8Array(N), clo = new Uint8Array(N);
    const sweep = (src, dst, isDil) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = isDil ? 0 : 1; for (let dx = -R; dx <= R; dx++) { const xx = x + dx; const a = xx < 0 || xx >= w ? (isDil ? 0 : 1) : src[y * w + xx]; if (isDil ? a : !a) { v = isDil ? 1 : 0; break; } } tmp[y * w + x] = v; }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = isDil ? 0 : 1; for (let dy = -R; dy <= R; dy++) { const yy = y + dy; const a = yy < 0 || yy >= h ? (isDil ? 0 : 1) : tmp[yy * w + x]; if (isDil ? a : !a) { v = isDil ? 1 : 0; break; } } dst[y * w + x] = v; }
    };
    sweep(keep, dil, true); sweep(dil, clo, false);
    const frac = total / N, ok = frac > 0.02 && frac < 0.75;
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const og = out.getContext('2d'); const im = og.createImageData(w, h);
    for (let i = 0; i < N; i++) {
      const k = i * 4; im.data[k] = d[k]; im.data[k + 1] = d[k + 1]; im.data[k + 2] = d[k + 2];
      const a = keep[i] ? Math.max(soft[i], 0.85) : clo[i] ? 0.9 : soft[i] * (dil[i] ? 1 : 0);
      im.data[k + 3] = Math.round(Math.min(1, a) * 255);
    }
    og.putImageData(im, 0, 0);
    const sm = document.createElement('canvas'); sm.width = w; sm.height = h; const sg = sm.getContext('2d');
    try { sg.filter = 'blur(0.8px)'; } catch (e) { /* ignore */ }
    sg.drawImage(out, 0, 0); sg.filter = 'none';
    const od = sg.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (od[(y * w + x) * 4 + 3] > 110) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 <= x0 || y1 <= y0) { x0 = 0; y0 = 0; x1 = w - 1; y1 = h - 1; }
    return { c: sm, bx: x0, by: y0, bw: x1 - x0 + 1, bh: y1 - y0 + 1, ok, full: true, card: true };
  }

  // ---- 描画ヘルパー ----
  // cut を「長辺 = size」に正規化して中心(cx,cy)に、rot(rad)・反転つきで描く
  function place(g, cut, cx, cy, size, rot, flip, byHeight) {
    const sc = size / (byHeight ? cut.bh : Math.max(cut.bw, cut.bh));
    const w = cut.bw * sc, h = cut.bh * sc;
    g.save(); g.translate(cx, cy); g.rotate(rot || 0); if (flip) g.scale(-1, 1);
    g.drawImage(cut.c, cut.bx, cut.by, cut.bw, cut.bh, -w / 2, -h / 2, w, h);
    g.restore();
    return { w, h };
  }
  function silhouette(srcCanvas, color, blur) {
    const c = document.createElement('canvas'); c.width = srcCanvas.width; c.height = srcCanvas.height;
    const g = c.getContext('2d');
    g.drawImage(srcCanvas, 0, 0);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    const o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
    const og = o.getContext('2d');
    try { og.filter = 'blur(' + blur + 'px)'; } catch (e) { /* ignore */ }
    og.drawImage(c, 0, 0); og.filter = 'none';
    return o;
  }

  const KW = {
    gun: /銃|砲|ガン|ライフル|キャノン|ピストル|マスケット/,
    blade: /剣|刀|刃|ソード|ブレード|斬|太刀|サーベル|ナイフ|カタナ|大剣/,
    spear: /槍|ランス|スピア|ハルバード|矛/,
    bow: /弓|ボウ|アロー/,
    staff: /杖|ロッド|スタッフ|ワンド|錫杖/,
    hammer: /槌|ハンマー|斧|アックス|鎚/,
    head: /仮面|マスク|兜|冠|ヘルム|ティアラ|帽|ハット|王冠|クラウン|角|ヘッド|リボン|イヤリング|ピアス|ゴーグル|メガネ/,
    body: /鎧|アーマー|盾|シールド|甲冑|ローブ|マント|翼|ブローチ|ペンダント|ネックレス|首飾り|紋章|エンブレム|メダル|リング|指輪/,
  };
  const wClass = (name) => { for (const k of ['gun', 'blade', 'spear', 'bow', 'staff', 'hammer']) if (KW[k].test(name)) return k; return 'other'; };
  const DUAL_NAME = { blade: '双剣', gun: '二丁拳銃', spear: '双槍', bow: '双弓', staff: '双杖', hammer: '双斧', other: '双武装' };
  function classify(A, B) {
    // A, B: { name, weapon }
    const gear = (x) => (KW.head.test(x.name) ? 'head' : KW.body.test(x.name) ? 'body' : null);
    if (A.weapon && B.weapon) {
      const a = wClass(A.name), b = wClass(B.name);
      const label = a === b ? DUAL_NAME[a] : (a === 'gun' && b === 'blade') || (a === 'blade' && b === 'gun') ? '銃剣' : '双武装';
      return { kind: 'dual', label, base: A, item: B };
    }
    if (A.weapon || B.weapon) {
      const w = A.weapon ? A : B, ch = A.weapon ? B : A;
      const gw = gear(w);
      if (gw) return { kind: 'wear', slot: gw, label: gw === 'head' ? '頭装備' : '防具装備', base: ch, item: w };
      return { kind: 'hold', label: '武器装備', base: ch, item: w };
    }
    const gb = gear(B), ga = gear(A);
    if (gb) return { kind: 'wear', slot: gb, label: gb === 'head' ? '頭装備' : '防具装備', base: A, item: B };
    if (ga) return { kind: 'wear', slot: ga, label: ga === 'head' ? '頭装備' : '防具装備', base: B, item: A };
    return { kind: 'chimera', label: '融合キメラ', base: A, item: B };
  }

  const mk = (W) => { const c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; return [c, g]; };
  // 色味を合わせる(平均/分散を参照側へ寄せる)。k=0..1
  function colorMatch(c, ref, k) {
    const stat = (cv) => {
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; const m = [0, 0, 0], q = [0, 0, 0]; let n = 0;
      for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 128) { n++; for (let j = 0; j < 3; j++) { m[j] += d[i + j]; q[j] += d[i + j] * d[i + j]; } }
      if (!n) return null;
      return { m: m.map((x) => x / n), sd: q.map((x, j) => Math.sqrt(Math.max(1, x / n - (m[j] / n) * (m[j] / n)))) };
    };
    const a = stat(c), b = stat(ref); if (!a || !b) return;
    const g = c.getContext('2d'), im = g.getImageData(0, 0, c.width, c.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      for (let j = 0; j < 3; j++) {
        const v = (d[i + j] - a.m[j]) / a.sd[j] * Math.min(1.6, Math.max(0.6, b.sd[j])) + b.m[j];
        d[i + j] = Math.max(0, Math.min(255, d[i + j] * (1 - k) + v * k));
      }
    }
    g.putImageData(im, 0, 0);
  }
  // 楕円(ぼかし縁)でくり抜く / 消す
  function ellipseMask(c, cx, cy, rx, ry, mode, strength) {
    const g = c.getContext('2d'); g.save();
    g.globalCompositeOperation = mode; g.globalAlpha = strength == null ? 1 : strength;
    g.translate(cx, cy); g.scale(1, ry / rx);
    const gr = g.createRadialGradient(0, 0, rx * 0.45, 0, 0, rx);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(-rx * 2, -rx * 2, rx * 4, rx * 4); g.restore();
  }
  function sideMask(c, W, x0, x1, mode, vertical) {
    const g = c.getContext('2d'); g.save(); g.globalCompositeOperation = mode;
    const gr = vertical ? g.createLinearGradient(0, x0, 0, x1) : g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)'); g.fillStyle = gr; g.fillRect(0, 0, W, W); g.restore();
  }
  // ---- ラプラシアンピラミッド・ブレンド(周波数帯ごとに境界の幅を変えて、継ぎ目なく溶かし合わせる) ----
  let NB = 384;
  function toF(c) {
    const d = c.getContext('2d').getImageData(0, 0, NB, NB).data, f = new Float32Array(NB * NB * 4);
    for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; f[i] = d[i] / 255 * a; f[i + 1] = d[i + 1] / 255 * a; f[i + 2] = d[i + 2] / 255 * a; f[i + 3] = a; }
    return f;
  }
  function dn(a, w, h, ch) {
    const w2 = w >> 1, h2 = h >> 1, o = new Float32Array(w2 * h2 * ch);
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) for (let k = 0; k < ch; k++) {
      const i = ((2 * y) * w + 2 * x) * ch + k;
      o[(y * w2 + x) * ch + k] = (a[i] + a[i + ch] + a[i + w * ch] + a[i + w * ch + ch]) / 4;
    }
    return o;
  }
  function upf(a, w, h, ch, tw, th) {
    const o = new Float32Array(tw * th * ch);
    for (let y = 0; y < th; y++) {
      const sy = Math.max(0, Math.min(h - 1.001, (y + 0.5) * h / th - 0.5)), y0 = sy | 0, fy = sy - y0;
      for (let x = 0; x < tw; x++) {
        const sx = Math.max(0, Math.min(w - 1.001, (x + 0.5) * w / tw - 0.5)), x0 = sx | 0, fx = sx - x0;
        for (let k = 0; k < ch; k++) {
          const i = (y0 * w + x0) * ch + k;
          o[(y * tw + x) * ch + k] = (a[i] * (1 - fx) + a[i + ch] * fx) * (1 - fy) + (a[i + w * ch] * (1 - fx) + a[i + w * ch + ch] * fx) * fy;
        }
      }
    }
    return o;
  }
  function pyr(a, ch, L) { const P = [a]; let w = NB; for (let k = 1; k < L; k++) { P.push(dn(P[k - 1], w, w, ch)); w >>= 1; } return P; }
  // cA/cB: 任意サイズのキャンバス, maskC: 不透明部分=Bを採用する領域(NBサイズ)
  function lapBlend(cA, cB, maskC, L) {
    L = L || 5;
    const sc = (c) => { const [t, g] = mk(NB); g.drawImage(c, 0, 0, NB, NB); return t; };
    const A = sc(cA), B = sc(cB);
    const wide = (inv) => {
      const [t, g] = mk(NB); try { g.filter = 'blur(' + (NB * (maskC.__sharp ? 0.028 : 0.04)) + 'px)'; } catch (e) { /* ignore */ } g.drawImage(maskC, 0, 0); g.filter = 'none';
      if (inv) { const [u, ug] = mk(NB); ug.fillStyle = '#000'; ug.fillRect(0, 0, NB, NB); ug.globalCompositeOperation = 'destination-out'; ug.drawImage(t, 0, 0); return u; }
      return t;
    };
    // 相手側にはみ出す部分は、混ぜる領域の周辺だけ見せる(輪郭は和集合に近づく)
    const fill = (base, other, m) => { const [t, g] = mk(NB); const [o, og] = mk(NB); og.drawImage(other, 0, 0); og.globalCompositeOperation = 'destination-in'; og.drawImage(m, 0, 0); g.drawImage(o, 0, 0); g.drawImage(base, 0, 0); return t; };
    const A2 = fill(A, B, wide(false)), B2 = fill(B, A, wide(true));
    const fa = toF(A2), fb = toF(B2);
    const md = maskC.getContext('2d').getImageData(0, 0, NB, NB).data, fm = new Float32Array(NB * NB);
    for (let i = 0; i < NB * NB; i++) fm[i] = md[i * 4 + 3] / 255;
    const GA = pyr(fa, 4, L), GB = pyr(fb, 4, L), GM = pyr(fm, 1, L);
    const sz = (k) => NB >> k;
    let R = null;
    for (let k = L - 1; k >= 0; k--) {
      const n = sz(k), len = n * n;
      let LA, LB;
      if (k === L - 1) { LA = GA[k]; LB = GB[k]; } else {
        const ua = upf(GA[k + 1], sz(k + 1), sz(k + 1), 4, n, n), ub = upf(GB[k + 1], sz(k + 1), sz(k + 1), 4, n, n);
        LA = new Float32Array(len * 4); LB = new Float32Array(len * 4);
        for (let i = 0; i < len * 4; i++) { LA[i] = GA[k][i] - ua[i]; LB[i] = GB[k][i] - ub[i]; }
      }
      const bl = new Float32Array(len * 4);
      for (let i = 0; i < len; i++) { const m = GM[k][i]; for (let c = 0; c < 4; c++) bl[i * 4 + c] = LB[i * 4 + c] * m + LA[i * 4 + c] * (1 - m); }
      if (k === L - 1) R = bl;
      else { const u = upf(R, sz(k + 1), sz(k + 1), 4, n, n); for (let i = 0; i < len * 4; i++) u[i] += bl[i]; R = u; }
    }
    const [out, og] = mk(NB); const im = og.createImageData(NB, NB);
    for (let i = 0; i < NB * NB; i++) {
      const a = Math.max(0, Math.min(1, R[i * 4 + 3]));
      for (let c = 0; c < 3; c++) im.data[i * 4 + c] = a > 0.004 ? Math.max(0, Math.min(255, R[i * 4 + c] / a * 255)) : 0;
      im.data[i * 4 + 3] = a * 255;
    }
    og.putImageData(im, 0, 0);
    return out;
  }
  // 混ぜる領域(B採用)のマスク。k = NBスケール
  function maskShape(kind, rng, cx, cy, hh) {
    const [m, g] = mk(NB); g.fillStyle = '#000';
    const e = (x, y, rx, ry, rot) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, 7); g.fill(); };
    if (kind === 'face') e(cx, cy - hh * 0.04, hh * 0.27, hh * 0.31);
    else if (kind === 'head') e(cx, cy - hh * 0.5 + hh * 0.17, hh * 0.2, hh * 0.2);
    else if (kind === 'hair') { e(cx, cy - hh * 0.3, hh * 0.34, hh * 0.2); }
    else if (kind === 'half') g.fillRect(cx, 0, NB, NB);
    else if (kind === 'top' || kind === 'legs') {
      const base = kind === 'top' ? cy - hh * 0.02 : cy + hh * 0.14, ph = rng() * 6, amp = hh * 0.03, tilt = (rng() - 0.5) * hh * 0.18;
      g.beginPath(); g.moveTo(0, kind === 'top' ? 0 : NB); g.lineTo(0, base + tilt * -0.5);
      for (let x = 0; x <= NB; x += 8) g.lineTo(x, base + tilt * (x / NB - 0.5) + Math.sin(x / NB * 9 + ph) * amp);
      g.lineTo(NB, kind === 'top' ? 0 : NB); g.closePath(); g.fill();
    }
    else if (kind === 'diag') { g.beginPath(); g.moveTo(cx - hh * 0.1, 0); g.lineTo(NB, 0); g.lineTo(NB, NB); g.lineTo(cx + hh * 0.3, NB); g.closePath(); g.fill(); }
    else { // patch: 有機的なまだら
      for (let i = 0; i < 4; i++) e(cx + (rng() - 0.5) * hh * 0.6, cy + (rng() - 0.5) * hh * 0.7, hh * (0.12 + rng() * 0.14), hh * (0.12 + rng() * 0.16), rng() * 3);
    }
    m.__sharp = kind === 'head' || kind === 'top' || kind === 'legs';
    return m;
  }

  // 指定した縦範囲(y0..y1)の不透明部分の重心x
  function centroidX(c, y0, y1) {
    const W = c.width, d = c.getContext('2d').getImageData(0, Math.max(0, y0 | 0), W, Math.max(1, (y1 - y0) | 0)).data;
    let sx = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { sx += ((i / 4) % W); n++; }
    return n ? sx / n : W / 2;
  }
  // ---- 手続き的な装飾(タイプから: 翼/光輪/角/歯車/斬撃) ----
  function feather(g, len, w, c1, c2) {
    const gr = g.createLinearGradient(0, 0, len, 0); gr.addColorStop(0, c1); gr.addColorStop(1, c2);
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, -w, len, 0); g.quadraticCurveTo(len * 0.5, w * 0.7, 0, 0); g.fill();
  }
  function wings(g, cx, cy, size, pal, bat) {
    [-1, 1].forEach((dir) => {
      for (let i = 0; i < 8; i++) {
        g.save(); g.translate(cx + dir * size * 0.08, cy); g.scale(dir, 1);
        g.rotate(-1.15 + i * 0.22); const len = size * (1.05 - i * 0.06);
        if (bat) { g.strokeStyle = pal[2]; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.lineTo(len, 0); g.stroke(); } else feather(g, len, size * 0.1, pal[0], pal[1]);
        g.restore();
      }
      if (bat) { g.save(); g.translate(cx, cy); g.scale(dir, 1); g.fillStyle = pal[1]; g.strokeStyle = pal[0]; g.lineWidth = 3; g.globalAlpha = 0.5; g.beginPath(); g.moveTo(size * 0.08, 0); for (let i = 0; i < 8; i++) { const a = -1.15 + i * 0.22; g.lineTo(Math.cos(a) * size * (1.05 - i * 0.06) * 0.98 + size * 0.08, Math.sin(a) * size * (1.05 - i * 0.06) * 0.98); } g.closePath(); g.fill(); g.stroke(); g.restore(); }
    });
  }
  function embellish(g, W, types, pal, rng, top, cy0, H) {
    const has = (t) => types.indexOf(t) >= 0, cx = W / 2;
    g.save(); g.globalAlpha = 0.7;
    if (has(5) || has(3)) { wings(g, cx, cy0 - H * 0.08, H * 0.5, ['#ffffff', pal[0]], false); }
    else if (has(7)) { wings(g, cx, cy0 - H * 0.05, H * 0.46, pal, true); }
    else if (has(4)) { wings(g, cx, cy0 - H * 0.02, H * 0.46, [pal[0], pal[1]], false); }
    if (has(8)) { for (let i = 0; i < 2; i++) { const r = H * (0.34 - i * 0.1), x = cx + (i ? 1 : -1) * H * 0.26; g.strokeStyle = pal[0]; g.globalAlpha = 0.55; g.lineWidth = 7; g.beginPath(); g.arc(x, cy0 - H * 0.1, r, 0, 7); g.stroke(); g.setLineDash([12, 10]); g.lineWidth = 14; g.beginPath(); g.arc(x, cy0 - H * 0.1, r + 10, 0, 7); g.stroke(); g.setLineDash([]); } }
    g.restore();
    g.save(); g.globalCompositeOperation = 'lighter';
    if (has(6)) { for (let i = 0; i < 3; i++) { const y = cy0 - H * 0.3 + i * H * 0.22; const gr = g.createLinearGradient(cx - H * 0.5, y, cx + H * 0.5, y - H * 0.25); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.strokeStyle = gr; g.lineWidth = 3 + i * 2; g.beginPath(); g.moveTo(cx - H * 0.55, y + H * 0.05); g.lineTo(cx + H * 0.55, y - H * 0.28); g.stroke(); } }
    if (has(2)) { g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 6; g.beginPath(); g.ellipse(cx, cy0 - H * 0.05, H * 0.46, H * 0.5, 0, 0, 7); g.stroke(); }
    g.restore();
    return { halo: has(5) || has(3), horns: has(7) || has(4) };
  }
  function frontDeco(g, W, info, pal, top, cy0, H) {
    g.save();
    if (info.halo) { g.strokeStyle = 'rgba(255,236,150,.95)'; g.lineWidth = 7; g.shadowColor = '#ffe27a'; g.shadowBlur = 18; g.beginPath(); g.ellipse(W / 2, top + H * 0.02, H * 0.2, H * 0.055, 0, 0, 7); g.stroke(); }
    if (info.horns) { [-1, 1].forEach((d) => { const x = W / 2; g.fillStyle = pal[1]; g.strokeStyle = pal[0]; g.lineWidth = 3; g.beginPath(); g.moveTo(x + d * H * 0.08, top + H * 0.14); g.quadraticCurveTo(x + d * H * 0.16, top + H * 0.06, x + d * H * 0.22, top - H * 0.02); g.quadraticCurveTo(x + d * H * 0.26, top + H * 0.08, x + d * H * 0.2, top + H * 0.18); g.closePath(); g.fill(); g.stroke(); }); }
    g.restore();
  }

  function backdrop(g, W, pal) {
    const bg = g.createRadialGradient(W / 2, W * 0.55, 20, W / 2, W * 0.55, W * 0.8);
    bg.addColorStop(0, pal[1]); bg.addColorStop(0.35, pal[2]); bg.addColorStop(1, '#0a0705');
    g.fillStyle = bg; g.fillRect(0, 0, W, W);
    g.globalAlpha = 0.18; g.fillStyle = pal[0];
    for (let i = 0; i < 9; i++) { g.save(); g.translate(W / 2, W * 0.62); g.rotate(i * Math.PI / 4.5); g.beginPath(); g.moveTo(-10, 0); g.lineTo(10, 0); g.lineTo(34, -W); g.lineTo(-34, -W); g.fill(); g.restore(); }
    g.globalAlpha = 1;
    // 足元の魔法陣(PADの詳細画面の台座風)
    const cy = W * 0.86;
    [[0.42, 0.11, 'rgba(255,224,130,.9)', 5], [0.34, 0.085, 'rgba(255,224,130,.55)', 3]].forEach(([rx, ry, col, lw]) => {
      g.beginPath(); g.ellipse(W / 2, cy, W * rx, W * ry, 0, 0, 7); g.strokeStyle = col; g.lineWidth = lw; g.stroke();
    });
    const fl = g.createRadialGradient(W / 2, cy, 5, W / 2, cy, W * 0.42);
    fl.addColorStop(0, 'rgba(255,240,180,.55)'); fl.addColorStop(1, 'rgba(255,240,180,0)');
    g.save(); g.translate(0, cy); g.scale(1, 0.26); g.translate(0, -cy); g.fillStyle = fl; g.beginPath(); g.arc(W / 2, cy, W * 0.42, 0, 7); g.fill(); g.restore();
  }

  /**
   * opts: { W, pal: [light,main,dark], pal2, rng, A:{cut,name,weapon}, B:{...} }
   * returns { canvas, kind, label }
   */
  function compose(opts) {
    const W = opts.W || 512; NB = W; const rng = opts.rng, pal = opts.pal, pal2 = opts.pal2 || pal;
    const info = classify(opts.A, opts.B);
    const baseC = info.base.cut, itemC = info.item.cut;
    const out = document.createElement('canvas'); out.width = out.height = W;
    const g = out.getContext('2d'); g.imageSmoothingQuality = 'high';
    backdrop(g, W, pal);
    const layer = document.createElement('canvas'); layer.width = layer.height = W;
    const lg = layer.getContext('2d'); lg.imageSmoothingQuality = 'high';
    const H = W * 0.78, cy0 = W * 0.52;
    const isCard = !!(baseC.card || itemC.card);
    const deco = isCard ? {} : embellish(g, W, opts.types || [], pal, rng, W * 0.14, cy0, H);
    const topY = cy0 - H / 2;
    if (info.kind === 'chimera') {
      const flip = rng() < 0.5 && !(baseC.card && itemC.card), k = NB / W;
      const fullBody = !!(baseC.card && itemC.card);
      const [nA] = mk(W); place(nA.getContext('2d'), baseC, W / 2, cy0, H, 0, false, true);
      const recipes = fullBody ? ['head', 'head', 'top', 'legs', 'half'] : ['face', 'half', 'diag', 'patch', 'top'];
      const recipe = recipes[Math.floor(rng() * recipes.length)];
      // 全身絵: 換装する部位の重心を揃えてから混ぜる(輪郭のズレによる二重写りを防ぐ)
      let dx = 0, headX = W / 2;
      const [t0] = mk(W); place(t0.getContext('2d'), itemC, W / 2, cy0, H, 0, false, true);
      if (fullBody) {
        const top = cy0 - H / 2;
        const rng0 = recipe === 'head' ? [top, top + H * 0.3] : recipe === 'legs' ? [cy0 + H * 0.1, cy0 + H / 2] : [top, cy0];
        const ca = centroidX(nA, rng0[0], rng0[1]), cb = centroidX(t0, rng0[0], rng0[1]);
        dx = ca - cb; headX = ca;
      }
      const [nB] = mk(W); place(nB.getContext('2d'), itemC, W / 2 + dx, cy0, H, 0, flip, true);
      colorMatch(nB, nA, fullBody ? 0.3 : 0.6);
      const maskC = maskShape(recipe, rng, (fullBody ? headX : W / 2) * k, cy0 * k, H * k);
      const bl = lapBlend(nA, nB, maskC, fullBody ? 3 : 5);
      lg.drawImage(bl, 0, 0, W, W);
      lg.globalCompositeOperation = 'source-atop';
      const cg = lg.createLinearGradient(0, 0, W, W); cg.addColorStop(0, pal[1]); cg.addColorStop(1, pal2[1]);
      lg.globalAlpha = 0.16; lg.fillStyle = cg; lg.fillRect(0, 0, W, W); lg.globalAlpha = 1; lg.globalCompositeOperation = 'source-over';
      info.label = info.label + '(' + { face: '顔融合', head: '頭部換装', legs: '下半身換装', half: '左右融合', diag: '斜め融合', patch: '部位まだら', top: '上半身換装' }[recipe] + ')';
    } else if (info.kind === 'hold') {
      const left = rng() < 0.5;
      const sg = left ? -1 : 1;
      place(lg, baseC, W / 2 - sg * W * 0.07, cy0 + 8, H * 0.96, 0, false, true);
      // 武器を手元あたりに斜めに構えさせる(影つき)
      const wc = document.createElement('canvas'); wc.width = wc.height = W; const wg = wc.getContext('2d'); wg.imageSmoothingQuality = 'high';
      place(wg, itemC, W / 2 + sg * W * 0.24, cy0 + H * 0.2, H * 0.56, sg * 0.5, left, false);
      lg.save(); lg.shadowColor = 'rgba(0,0,0,.6)'; lg.shadowBlur = 14; lg.shadowOffsetX = -sg * 5; lg.shadowOffsetY = 6; lg.drawImage(wc, 0, 0); lg.restore();
    } else if (info.kind === 'wear') {
      place(lg, baseC, W / 2, cy0, H, 0, false, true);
      const wc = document.createElement('canvas'); wc.width = wc.height = W; const wg = wc.getContext('2d'); wg.imageSmoothingQuality = 'high';
      const bw = baseC.bw * (H / baseC.bh);
      if (info.slot === 'head') place(wg, itemC, W / 2, cy0 - H / 2 + H * 0.17, Math.min(bw * 0.7, H * 0.36), 0, false, false);
      else place(wg, itemC, W / 2 - bw * 0.12, cy0 + H * 0.1, H * 0.5, -0.12, false, false);
      lg.save(); lg.shadowColor = 'rgba(0,0,0,.55)'; lg.shadowBlur = 10; lg.shadowOffsetY = 4; lg.drawImage(wc, 0, 0); lg.restore();
    } else { // dual: 2つの武器を融合した「オリジナル武器」に作り変える
      const [nA] = mk(W); place(nA.getContext('2d'), baseC, W / 2, cy0, H * 0.92, 0, false, false);
      const [nB] = mk(W); place(nB.getContext('2d'), itemC, W / 2, cy0, H * 0.92, 0, false, false);
      colorMatch(nB, nA, 0.45);
      const hybrid = (x, y, flipIt) => {
        const k = NB / W, mskC = maskShape(flipIt ? 'half' : 'diag', rng, W / 2 * k, cy0 * k, H * k);
        const o = lapBlend(x, y, mskC, 5);
        const [f, fg] = mk(W); if (flipIt) { fg.translate(W, 0); fg.scale(-1, 1); } fg.drawImage(o, 0, 0, W, W); return f;
      };
      const h1 = hybrid(nA, nB, false), h2 = hybrid(nB, nA, true);
      const twin = info.label !== '双武装';
      lg.save(); lg.shadowColor = 'rgba(0,0,0,.55)'; lg.shadowBlur = 12; lg.shadowOffsetY = 5;
      if (twin) {
        lg.translate(W / 2, cy0); lg.rotate(-0.38); lg.translate(-W / 2 - W * 0.05, -cy0); lg.drawImage(h1, 0, 0);
        lg.setTransform(1, 0, 0, 1, 0, 0); lg.translate(W / 2, cy0); lg.rotate(0.38); lg.translate(-W / 2 + W * 0.05, -cy0); lg.drawImage(h2, 0, 0);
      } else { lg.drawImage(h1, 0, 0); }
      lg.restore();
      // 融合の閃光(新しい武器が生まれた演出)
      const fl = lg.createRadialGradient(W / 2, cy0, 4, W / 2, cy0, W * 0.34);
      fl.addColorStop(0, 'rgba(255,255,255,.3)'); fl.addColorStop(1, 'rgba(255,255,255,0)');
      lg.globalCompositeOperation = 'lighter'; lg.fillStyle = fl; lg.fillRect(0, 0, W, W); lg.globalCompositeOperation = 'source-over';
      info.label = info.label + '(融合武器)';
    }
    // 輪郭の発光(属性色) + 足元の影
    const glow = silhouette(layer, pal[0], 10);
    g.save(); g.globalAlpha = isCard ? 0.25 : 0.85; g.globalCompositeOperation = 'lighter'; g.drawImage(glow, 0, 0); g.restore();
    const sh = g.createRadialGradient(W / 2, W * 0.86, 5, W / 2, W * 0.86, W * 0.3);
    sh.addColorStop(0, 'rgba(0,0,0,.55)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    g.save(); g.translate(0, W * 0.86); g.scale(1, 0.22); g.translate(0, -W * 0.86); g.fillStyle = sh; g.beginPath(); g.arc(W / 2, W * 0.86, W * 0.3, 0, 7); g.fill(); g.restore();
    g.drawImage(layer, 0, 0);
    if (info.kind !== 'dual') frontDeco(g, W, deco, pal, topY, cy0, H);
    // キラキラ
    for (let i = 0; i < 14; i++) {
      const x = 16 + rng() * (W - 32), y = 16 + rng() * (W * 0.8), z = 1.5 + rng() * 4;
      g.fillStyle = 'rgba(255,255,255,' + (0.35 + rng() * 0.5).toFixed(2) + ')';
      g.beginPath(); g.moveTo(x, y - z * 2); g.lineTo(x + z * .6, y - z * .6); g.lineTo(x + z * 2, y); g.lineTo(x + z * .6, y + z * .6); g.lineTo(x, y + z * 2); g.lineTo(x - z * .6, y + z * .6); g.lineTo(x - z * 2, y); g.lineTo(x - z * .6, y - z * .6); g.fill();
    }
    return { canvas: out, kind: info.kind, label: info.label };
  }

  root.PadFusion = { segment, segmentCard, compose, classify };
})(typeof window !== 'undefined' ? window : globalThis);
