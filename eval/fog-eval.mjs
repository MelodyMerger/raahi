// Scores real road photos with the same analyze() the app runs, then reports how well
// the score separates foggy from clear photos.
//
// Usage: node eval/fog-eval.mjs <data folder> [results.csv]
// The data folder holds data-fog/, data-clear/ (JPEGs named 0.jpg, 1.jpg ...), sel.json
// (title, page, licence and author of each photo) and node_modules/jpeg-js.
// Photos are not stored in this repo; see eval/README.md for where they come from.
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { analyze } from '../web/fog.js';

const [dir, out = 'eval/results.csv'] = process.argv.slice(2);
if (!dir) { console.error('Usage: node eval/fog-eval.mjs <data folder> [results.csv]'); process.exit(1); }
const jpeg = createRequire(`${dir}/`)('jpeg-js');
const meta = JSON.parse(readFileSync(`${dir}/sel.json`, 'utf8'));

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

const rows = [];
for (const [label, folder] of [['fog', 'data-fog'], ['clear', 'data-clear']]) {
  meta[label].forEach((m, i) => {
    const file = `${dir}/${folder}/${i}.jpg`;
    if (!existsSync(file)) return;
    const small = shrink(jpeg.decode(readFileSync(file), { useTArray: true }));
    const r = analyze(small.data, small.width, small.height);
    rows.push({ label, i, title: m.title.replace(/^File:/, ''), page: m.page, licence: m.lic, author: m.author, ...r });
  });
}

const ok = rows.filter((r) => r.ok);
const rejected = rows.length - ok.length;
const csv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
writeFileSync(out, ['label,score,haze,flatness,blur,title,licence,author,page',
  ...rows.map((r) => [r.label, r.ok ? r.score : 'rejected', r.parts?.haze.toFixed(3), r.parts?.flatness.toFixed(3), r.parts?.blur.toFixed(3),
    csv(r.title), csv(r.licence), csv(r.author), csv(r.page)].join(','))].join('\n') + '\n');

// AUC: chance that a random foggy photo scores higher than a random clear one.
const auc = (key) => {
  const f = ok.filter((r) => r.label === 'fog').map(key), c = ok.filter((r) => r.label === 'clear').map(key);
  let w = 0; for (const a of f) for (const b of c) w += a > b ? 1 : a === b ? 0.5 : 0;
  return w / (f.length * c.length);
};
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const sc = (l) => ok.filter((r) => r.label === l).map((r) => r.score);
const acc = (t) => ok.filter((r) => (r.score > t) === (r.label === 'fog')).length / ok.length;
let best = { t: 0, a: 0 }; for (let t = 0; t <= 100; t++) if (acc(t) > best.a) best = { t, a: acc(t) };

console.log(`photos scored ${ok.length} (fog ${sc('fog').length}, clear ${sc('clear').length}), refused as too dark ${rejected}`);
console.log(`mean score: fog ${mean(sc('fog')).toFixed(1)}, clear ${mean(sc('clear')).toFixed(1)}`);
console.log(`AUC overall ${auc((r) => r.score).toFixed(3)} | haze ${auc((r) => r.parts.haze).toFixed(3)} | flatness ${auc((r) => r.parts.flatness).toFixed(3)} | blur ${auc((r) => r.parts.blur).toFixed(3)}`);
console.log(`accuracy with the app's cut-off (score above 34 = fog): ${(acc(34) * 100).toFixed(0)}%`);
console.log(`best cut-off on this same data: ${best.t} -> ${(best.a * 100).toFixed(0)}% (tuned on the test set, so optimistic)`);
