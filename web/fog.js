// Fog estimate from a single daytime photo, computed on the device.
// Fog lifts dark pixels, flattens contrast and softens edges; we measure all three.

// Cut-offs: on 81 real photos (eval/README.md) a cut-off of 34 found only 48% of the foggy ones,
// 28 finds 73% and still calls 72% of the clear ones clear. 28 is provisional: more photos,
// Indian roads included, are needed to settle it. The gap of 30 to "very dense" is untested.
export const LEVELS = [
  { max: 28, id: 'clear', label: 'Clear / light', color: '#2e9e5b', tip: 'The road looks fine. Still, watch your speed.' },
  { max: 58, id: 'dense', label: 'Dense fog', color: '#e8910c', tip: 'Use low beam and fog lamps, and keep your distance.' },
  { max: 100, id: 'very-dense', label: 'Very dense', color: '#d13b3b', tip: 'Delay the trip if you can. If you must go, drive slowly and tell someone at home.' },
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
  if (mean < 0.22) return { ok: false, reason: 'This photo is too dark. Try again in daylight.' };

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

  // Sharpness of the strongest edges. An average would punish plain road or walls on a clear day.
  const grads = new Float32Array((width - 1) * (h - 1));
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const i = y * width + x;
      grads[y * (width - 1) + x] = Math.abs(luma[i] - luma[i + 1]) + Math.abs(luma[i] - luma[i + width]);
    }
  }
  grads.sort();
  const edge = grads[Math.floor(grads.length * 0.98)];

  const parts = {
    haze: clamp((dark - 0.1) / 0.5),
    flatness: clamp(1 - contrast / 0.25),
    blur: clamp(1 - edge / 0.25),
  };
  const score = Math.round(100 * (0.5 * parts.haze + 0.3 * parts.flatness + 0.2 * parts.blur));
  return { ok: true, score, parts };
}
