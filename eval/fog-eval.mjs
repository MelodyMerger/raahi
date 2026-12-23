// Scores real road photos with the same analyze() the app uses, then reports how well
// the score separates foggy from clear photos. Cut-offs and weights are fitted on one half
// of the photos (train) and judged on the other half (test).
//
// Usage: node eval/fog-eval.mjs <data folder> [results.csv]
// The data folder holds manifest.json (label, file, title, page, licence and author of each
// photo, labels checked by eye), the photos themselves, and node_modules/jpeg-js.
// Photos are not stored in this repo; see eval/README.md for where they come from.
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { analyze } from '../web/fog.js';

const [dir, out = 'eval/results.csv'] = process.argv.slice(2);
if (!dir) { console.error('Usage: node eval/fog-eval.mjs <data folder> [results.csv]'); process.exit(1); }
const jpeg = createRequire(`${dir}/`)('jpeg-js');
const manifest = JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8'));

// The app shrinks every photo to 320 px wide before scoring; do the same here (box average).
function shrink(img, W = 320) {
  const s = img.width / W, H = Math.round(img.height / s), data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.floor(x * s), x1 = Math.max(x0 + 1, Math.floor((x + 1) * s));
    const y0 = Math.floor(y * s), y1 = Math.max(y0 + 1, Math.floor((y + 1) * s));
    const sum = [0, 0, 0]; let n = 0;
    for (let yy = y0; yy < y1 && yy < img.height; yy++) for (let xx = x0; xx < x1 && xx < img.width; xx++) {
      const i = (yy * img.width + xx) * 4; sum[0] += img.data[i]; sum[1] += img.data[i + 1]; sum[2] += img.data[i + 2]; n++;
    }
    const o = (y * W + x) * 4; data[o] = sum[0] / n; data[o + 1] = sum[1] / n; data[o + 2] = sum[2] / n; data[o + 3] = 255;
  }
  return { data, width: W, height: H };
}

// Every second photo of each label goes to the test half.
const seen = { fog: 0, clear: 0 };
const rows = [];
for (const m of manifest) {
  const split = seen[m.label]++ % 2 ? 'test' : 'train';
  const file = `${dir}/${m.file}`;
  if (!existsSync(file)) continue;
  const small = shrink(jpeg.decode(readFileSync(file), { useTArray: true }));
  rows.push({ ...m, split, ...analyze(small.data, small.width, small.height) });
}
const ok = rows.filter((r) => r.ok);
const csv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
writeFileSync(out, ['label,set,split,score,haze,flatness,blur,title,licence,author,page',
  ...rows.map((r) => [r.label, r.set, r.split, r.ok ? r.score : 'refused', r.parts?.haze.toFixed(3), r.parts?.flatness.toFixed(3), r.parts?.blur.toFixed(3),
    csv(r.title.replace(/^File:/, '')), csv(r.lic), csv(r.author), csv(r.page)].join(','))].join('\n') + '\n');

const pick = (split) => ok.filter((r) => r.split === split);
const train = pick('train'), test = pick('test');
const count = (rs, l) => rs.filter((r) => r.label === l).length;
// AUC: chance that a random foggy photo scores higher than a random clear one.
const auc = (rs, key) => {
  const f = rs.filter((r) => r.label === 'fog').map(key), c = rs.filter((r) => r.label === 'clear').map(key);
  let w = 0; for (const a of f) for (const b of c) w += a > b ? 1 : a === b ? 0.5 : 0;
  return w / (f.length * c.length);
};
// Sensitivity (fog called fog) and specificity (clear called clear) at a cut-off.
const rates = (rs, t, key = (r) => r.score) => {
  const f = rs.filter((r) => r.label === 'fog'), c = rs.filter((r) => r.label === 'clear');
  const sens = f.filter((r) => key(r) > t).length / f.length, spec = c.filter((r) => key(r) <= t).length / c.length;
  return { sens, spec, bal: (sens + spec) / 2 };
};
const pct = (v) => `${(v * 100).toFixed(0)}%`;
const show = (t, rs) => { const r = rates(rs, t); return `fog found ${pct(r.sens)}, clear kept clear ${pct(r.spec)}, balanced ${pct(r.bal)}`; };

console.log(`photos scored ${ok.length} of ${rows.length} (refused as too dark: ${rows.length - ok.length}); train ${train.length} (fog ${count(train, 'fog')}, clear ${count(train, 'clear')}), test ${test.length} (fog ${count(test, 'fog')}, clear ${count(test, 'clear')})`);
console.log(`AUC with the app's weights: train ${auc(train, (r) => r.score).toFixed(3)}, test ${auc(test, (r) => r.score).toFixed(3)}`);
console.log(`  parts on test: haze ${auc(test, (r) => r.parts.haze).toFixed(3)}, flatness ${auc(test, (r) => r.parts.flatness).toFixed(3)}, blur ${auc(test, (r) => r.parts.blur).toFixed(3)}`);

let best = { t: 0, bal: -1 };
for (let t = 0; t <= 100; t++) { const b = rates(train, t).bal; if (b > best.bal + 1e-9) best = { t, bal: b }; }
console.log(`app's cut-off 34 on test: ${show(34, test)}`);
console.log(`cut-off fitted on train: ${best.t}; on test: ${show(best.t, test)}`);

// Try other weights for haze / flatness / blur, picked on train, judged on test.
const cur = [0.5, 0.3, 0.2];
let bw = { w: cur, a: auc(train, (r) => r.score) };
for (let a = 0; a <= 10; a++) for (let b = 0; a + b <= 10; b++) {
  const w = [a / 10, b / 10, (10 - a - b) / 10];
  const val = auc(train, (r) => w[0] * r.parts.haze + w[1] * r.parts.flatness + w[2] * r.parts.blur);
  if (val > bw.a + 1e-9) bw = { w, a: val };
}
const wscore = (r) => bw.w[0] * r.parts.haze + bw.w[1] * r.parts.flatness + bw.w[2] * r.parts.blur;
console.log(`best weights on train (haze, flatness, blur): ${bw.w.join(', ')}; AUC train ${bw.a.toFixed(3)}, test ${auc(test, wscore).toFixed(3)}`);

// Set 1 is UK photos only (fog and clear alike); set 2 mixes UK and Indian photos.
// If a part only works across sets, it may be telling the cameras or places apart, not fog.
const s1 = ok.filter((r) => r.set === '1');
console.log(`UK-only photos (${count(s1, 'fog')} fog, ${count(s1, 'clear')} clear): AUC score ${auc(s1, (r) => r.score).toFixed(3)}, haze ${auc(s1, (r) => r.parts.haze).toFixed(3)}, flatness ${auc(s1, (r) => r.parts.flatness).toFixed(3)}, blur ${auc(s1, (r) => r.parts.blur).toFixed(3)}`);
console.log('cut-off table, all scored photos:');
for (let t = 14; t <= 40; t += 2) console.log(`  above ${t}: ${show(t, ok)}`);
