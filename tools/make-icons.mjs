// Draws the app icons (PNG, no libraries) into web/icons/. Run: node tools/make-icons.mjs
// Design: dark green tile, a white road running to a vanishing point, a soft fog band over it.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0;
});
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, 'ascii'); data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length); return out;
}
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) raw.set(pixel(x / size, y / size), y * (size * 4 + 1) + 1 + x * 4);
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// `pad` shrinks the picture so a maskable icon keeps its content inside the safe zone.
const icon = (pad) => (u, v) => {
  const x = (u - 0.5) / (1 - 2 * pad) + 0.5, y = (v - 0.5) / (1 - 2 * pad) + 0.5;
  let c = mix([18, 74, 48], [46, 158, 91], y); // background, dark to light green
  const half = 0.04 + 0.30 * Math.max(0, (y - 0.3) / 0.7); // road widens towards the viewer
  if (y > 0.3 && y < 0.95 && Math.abs(x - 0.5) < half) {
    c = [244, 246, 244];
    const dash = Math.floor((y - 0.3) * 14) % 2 === 0;
    if (dash && Math.abs(x - 0.5) < 0.012 + 0.02 * (y - 0.3)) c = [232, 145, 12];
  }
  const fog = Math.exp(-Math.pow((y - 0.48) / 0.12, 2)); // fog band across the middle
  c = mix(c, [235, 240, 238], 0.65 * fog);
  return [...c, 255];
};

mkdirSync('web/icons', { recursive: true });
writeFileSync('web/icons/icon-192.png', png(192, icon(0)));
writeFileSync('web/icons/icon-512.png', png(512, icon(0)));
writeFileSync('web/icons/icon-maskable-512.png', png(512, icon(0.12)));
console.log('icons written to web/icons/');
