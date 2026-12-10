// 合成エンジンのセルフテスト: node tools/selftest.js
const fs = require('fs');
const path = require('path');
global.window = {};
const root = path.join(__dirname, '..');
eval(fs.readFileSync(path.join(root, 'data/monsters.js'), 'utf8'));
eval(fs.readFileSync(path.join(root, 'data/meta.js'), 'utf8'));
const E = require(path.join(root, 'js/engine.js'));
const rows = window.PAD_MONS, meta = window.PAD_META;
let bad = 0;
for (let i = 0; i < 3000; i++) {
  const a = rows[(i * 7919) % rows.length], b = rows[(i * 104729 + 13) % rows.length];
  const r = E.generate(a, b, i % 5, meta);
  const j = JSON.stringify(r);
  const p = E.buildPostText(r, 'https://example.com/?a=1&b=2&v=0');
  if (r.awakenings.length !== 9 || !r.active.desc || !r.leader.desc || /undefined|NaN/.test(j) || p.weighted > 280) { bad++; console.log('NG', a[1], b[1]); }
}
const x = E.generate(rows[1], rows[2], 3, meta), y = E.generate(rows[1], rows[2], 3, meta);
if (JSON.stringify(x) !== JSON.stringify(y)) { bad++; console.log('NG: not deterministic'); }
console.log(bad ? 'FAILED ' + bad : 'OK: ' + rows.length + ' monsters, 3000 fusions');
process.exit(bad ? 1 : 0);
