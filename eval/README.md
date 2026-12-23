# Fog score check on real photos

`fog-eval.mjs` runs the same `analyze()` the app uses (`web/fog.js`) on road photos and reports how well the 0-100 score separates foggy from clear photos.

## Data

Photos come from Wikimedia Commons (mostly Geograph, licences CC BY-SA 2.0 and similar), downloaded as 960 px thumbnails and shrunk to 320 px wide, as the app does. They are not stored in this repo. `results.csv` lists every photo with its title, author, licence and page link for credit.

**Labels come from the photo titles** ("foggy morning", "sunny afternoon"), not from visibility measurements, and have not been checked one by one.

## Result (first run, 2026-12-24)

| | |
|---|---|
| Photos scored | 43 (34 fog, 9 clear); 2 refused as too dark |
| Mean score | fog 32.4, clear 17.0 |
| AUC (can the score rank fog above clear?) | 0.91 overall; haze 0.89, blur 0.74, flatness 0.55 |
| Accuracy at the app's cut-off (above 34 = fog) | 49% |
| Best cut-off on this data | 19, 86% (picked on the same data, so optimistic) |

## What it means

- The score **ranks** real fog above clear well (haze does most of the work; flatness adds almost nothing here).
- The app's **cut-offs are too high** for these photos: most of the foggy photos score below 34 and would be called "Clear / light". The cut-offs were set on drawn test scenes, not real photos.

## Limits

Only 9 clear photos, mostly mild fog in the UK in daylight, no Indian highway or night scenes, and labels from titles. Treat this as a first signal, not a result to publish. Next: more and better-labelled photos (including Indian roads), check labels by eye, and fit the cut-offs on one part and test on another.

## Run it

```
npm i jpeg-js          # in the data folder, not in this repo
node eval/fog-eval.mjs <data folder>
```
