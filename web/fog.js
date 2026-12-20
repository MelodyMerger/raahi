// Fog estimate from a single daytime photo, computed on the device.
// Fog lifts dark pixels, flattens contrast and softens edges; we measure all three.

export const LEVELS = [
  { max: 34, id: 'clear', label: 'Saaf / halka', color: '#2e9e5b', tip: 'Raasta theek dikh raha hai, phir bhi speed par dhyan rakho.' },
  { max: 64, id: 'dense', label: 'Ghana kohra', color: '#e8910c', tip: 'Low beam aur fog light chalao, gaadiyon se doori rakho.' },
  { max: 100, id: 'very-dense', label: 'Bahut ghana', color: '#d13b3b', tip: 'Ho sake to safar taalo. Nikalna pade to dheere chalo aur ghar par bata do.' },
];

export const levelFor = (score) => LEVELS.find((l) => score <= l.max) ?? LEVELS.at(-1);

const clamp = (v) => Math.min(1, Math.max(0, v));

/** rgba: pixel bytes as returned by canvas getImageData. */
export function analyze(rgba, width, height) {
  const top = Math.floor(height * 0.25); // skip the sky, which looks hazy even on clear days
  const h = height - top;
  const luma = new Float32Array(width * h);
  const minRgb = new Float32Array(width * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < width; x++) {
      const i = ((y + top) * width + x) * 4;
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      luma[y * width + x] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      minRgb[y * width + x] = Math.min(r, g, b) / 255;
    }
  }

  const mean = luma.reduce((s, v) => s + v, 0) / luma.length;
  if (mean < 0.22) return { ok: false, reason: 'Photo bahut andheri hai. Din ki roshni mein dobara lein.' };

  const contrast = Math.sqrt(luma.reduce((s, v) => s + (v - mean) ** 2, 0) / luma.length);

  // Dark channel: darkest value in each small patch, averaged.
  const P = 8;
  let dark = 0, patches = 0;
  for (let y = 0; y < h; y += P) {
    for (let x = 0; x < width; x += P) {
      let m = 1;
      for (let yy = y; yy < Math.min(y + P, h); yy++)
        for (let xx = x; xx < Math.min(x + P, width); xx++) m = Math.min(m, minRgb[yy * width + xx]);
      dark += m;
      patches++;
    }
  }
  dark /= patches;

  let edge = 0;
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const i = y * width + x;
      edge += Math.abs(luma[i] - luma[i + 1]) + Math.abs(luma[i] - luma[i + width]);
    }
  }
  edge /= (width - 1) * (h - 1);

  const parts = {
    haze: clamp((dark - 0.1) / 0.5),
    flatness: clamp(1 - contrast / 0.25),
    blur: clamp(1 - edge / 0.1),
  };
  const score = Math.round(100 * (0.5 * parts.haze + 0.3 * parts.flatness + 0.2 * parts.blur));
  return { ok: true, score, parts };
}
