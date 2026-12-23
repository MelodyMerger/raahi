# Fog score check on real photos

`fog-eval.mjs` runs the same `analyze()` the app uses (`web/fog.js`) on road photos and reports how well the 0-100 score separates foggy from clear photos. Cut-offs and weights are fitted on one half of the photos (train) and judged on the other half (test).

## Data

82 road photos from Wikimedia Commons (mostly Geograph, UK; a few dozen Indian street photos; licences CC BY-SA 2.0 and similar), downloaded as 960 px thumbnails and shrunk to 320 px wide, as the app does. They are not stored in this repo. `results.csv` lists every photo with its score, title, author, licence and page link for credit.

Labels were first guessed from photo titles and then **checked by eye** on contact sheets. Photos that were not fog or not clear (sea, hill clouds, old scans, snow, night, hazy "clear" streets) were dropped. Final set: 53 foggy, 29 clear, of which 81 could be scored (1 refused as too dark).

## Results (2026-12-24)

| | |
|---|---|
| AUC, app's weights (can the score rank fog above clear?) | train 0.84, test 0.82 |
| AUC on the UK-only photos (fog and clear from the same kind of place) | **0.97** |
| Parts on the test half | haze 0.83, blur 0.79, flatness 0.37 |
| Old cut-off 34 (test half) | finds 48% of fog, keeps 93% of clear photos clear |
| Cut-off 26, fitted on the train half (test half) | finds 84% of fog, keeps 43% of clear photos clear |

Cut-offs on all scored photos (fog found / clear kept clear): 34 → 48% / 93%; 30 → 67% / 76%; **28 → 73% / 72%**; 26 → 81% / 62%; 22 → 88% / 48%.

## What it means

- Where fog and clear photos come from the same kind of place, the score separates them very well (AUC 0.97). Mixed with Indian street photos it drops to about 0.82: dusty, hazy Indian daytime streets score higher than clean UK ones.
- The old cut-off of 34 missed more than half of the real fog. The app now uses **28** (`web/fog.js`). It is a compromise: it catches about 3 in 4 foggy photos and calls about 3 in 4 clear photos clear. It is provisional; the numbers do not pick one cut-off clearly (the one fitted on the train half did worse on the test half than 34).
- **Flatness (contrast) does not help** on these photos (AUC below 0.5). Fitting weights gave haze 0.1, flatness 0, blur 0.9 (test AUC 0.92), but with 42 training photos, and blur possibly telling cameras apart rather than fog, the weights were **not** changed.
- No photo has a measured visibility, so the "dense" and "very dense" levels (cut-offs 28 to 58 to 100) are not tested at all.

## Limits

81 photos, mostly UK and mild fog, few Indian fog photos, no night scenes, labels judged by one person. This is a first signal, not a result to publish. Next: more Indian fog photos, labels from more than one person, a photo set with known visibility, and a proper check of the weights.

## Run it

```
npm i jpeg-js          # in the data folder, not in this repo
node eval/fog-eval.mjs <data folder>
```

The data folder holds `manifest.json` (label, file, title, page, licence, author per photo), the photos, and `node_modules/jpeg-js`.
