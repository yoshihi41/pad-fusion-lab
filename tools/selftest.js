// 合成エンジンのセルフテスト: node tools/selftest.js
const fs = require('fs');
const path = require('path');
global.window = {};
const root = path.join(__dirname, '..');
['monsters', 'env', 'meta'].forEach((f) => eval(fs.readFileSync(path.join(root, 'data/' + f + '.js'), 'utf8')));
const E = require(path.join(root, 'js/engine.js'));
const rows = window.PAD_MONS, meta = window.PAD_META, env = window.PAD_ENV;
let bad = 0;
const fail = (m) => { bad++; if (bad < 15) console.log('NG', m); };
for (let i = 0; i < 4000; i++) {
  const a = rows[(i * 7919) % rows.length], b = rows[(i * 104729 + 13) % rows.length];
  let r;
  try { r = E.generate(a, b, i % 5, meta, env); } catch (e) { fail(a[1] + ' x ' + b[1] + ': ' + e.message); continue; }
  const j = JSON.stringify(r);
  if (r.awakenings.length < 8 || r.awakenings.some((x) => !E.AWK[x])) fail('awakenings ' + a[1] + ' ' + b[1] + ' ' + r.awakenings);
  if (r.superAwakenings.some((x) => !E.AWK[x])) fail('super awakenings ' + r.superAwakenings);
  if (!r.active.desc || !r.leader.desc) fail('empty skill ' + a[1]);
  if (/undefined|NaN/.test(j)) fail('undefined/NaN ' + j.slice(0, 120));
  if (r.stats.lv99.hp < 1000 || r.stats.lv99.atk < 500) fail('stat too low ' + JSON.stringify(r.stats.lv99));
  const p = E.buildPostText(r, 'https://example.com/?a=1&b=2&v=0');
  if (p.weighted > 280) fail('post too long ' + p.weighted);
}
const x = E.generate(rows[1], rows[2], 3, meta, env), y = E.generate(rows[1], rows[2], 3, meta, env);
if (JSON.stringify(x) !== JSON.stringify(y)) fail('not deterministic');
console.log(bad ? 'FAILED ' + bad : 'OK: ' + rows.length + ' monsters, ' + env.templates.length + ' templates, 4000 fusions');
process.exit(bad ? 1 : 0);
