import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, levelFor } from './web/fog.js';
import { explainRoutes, googleMapsUrl, nextStepIndex, offRoute, rank, sample, spokenDistance, speechFor, stepIcon, stepText } from './web/route.js';
import { bestHour } from './web/weather.js';
import { nearest } from './web/nearby.js';
import { makeHandler } from './backend/handler.mjs';
import { memoryStore } from './backend/memory-store.mjs';
import { QA as backendQA } from './backend/qa.mjs';
import { QA as webQA } from './web/qa.js';

const W = 160, H = 120;
// Checkerboard "scene", optionally blended towards white haze.
function scene(fog, brightness = 1) {
  const px = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const base = (Math.floor(x / 10) + Math.floor(y / 10)) % 2 ? 190 : 30;
      const v = (base * (1 - fog) + 200 * fog) * brightness;
      px.set([v, v, v, 255], (y * W + x) * 4);
    }
  return px;
}

test('more fog gives a higher score', () => {
  const [clear, mid, thick] = [0, 0.5, 0.9].map((f) => analyze(scene(f), W, H).score);
  assert.ok(clear < mid && mid < thick, `${clear} ${mid} ${thick}`);
  assert.equal(levelFor(clear).id, 'clear', `clear=${clear}`);
  assert.equal(levelFor(thick).id, 'very-dense', `thick=${thick}`);
});

test('level cut-offs', () => {
  assert.deepEqual([28, 29, 58, 59].map((s) => levelFor(s).id), ['clear', 'dense', 'dense', 'very-dense']);
});

test('dark photos are refused', () => {
  assert.equal(analyze(scene(0, 0.1), W, H).ok, false);
});

const call = (h, method, body) => h({ requestContext: { http: { method } }, body });
function fresh(clock) {
  return makeHandler(memoryStore(), clock);
}

test('saves a rounded report and lists it', async () => {
  const h = fresh();
  const made = await call(h, 'POST', JSON.stringify({ lat: 27.492412, lng: 77.673673, score: 71.6 }));
  assert.equal(made.statusCode, 201);
  const [r] = JSON.parse((await call(h, 'GET')).body).reports;
  assert.deepEqual([r.lat, r.lng, r.score], [27.492, 77.674, 72]);
});

test('rejects bad input', async () => {
  const h = fresh();
  for (const body of ['nope', 'null', '{"lat":"27","lng":77,"score":1}', '{"lat":51,"lng":0,"score":1}', '{"lat":27,"lng":77,"score":101}']) {
    assert.equal((await call(h, 'POST', body)).statusCode, 400, body);
  }
});

test('reports expire after 3 hours', async () => {
  let time = 1_000_000_000_000;
  const h = fresh(() => time);
  await call(h, 'POST', '{"lat":27,"lng":77,"score":50}');
  time += 3 * 60 * 60 * 1000 + 1;
  assert.equal(JSON.parse((await call(h, 'GET')).body).reports.length, 0);
});

test('season changes which route is recommended', () => {
  const foggy = { id: 'green', aqi: 80, fog: 90, green: 90, minutes: 20 };
  const bare = { id: 'bare', aqi: 80, fog: null, green: 5, minutes: 20 };
  assert.equal(rank([bare, foggy], 'summer')[0].id, 'green');
  assert.equal(rank([foggy, bare], 'winter')[0].id, 'bare');
});

test('sample keeps both ends', () => {
  const line = Array.from({ length: 101 }, (_, i) => [i, 0]);
  assert.deepEqual(sample(line, 3).map((p) => p[0]), [0, 50, 100]);
});

test('picks the most comfortable hour', () => {
  const hours = [{ feels: 42, uv: 9 }, { feels: 28, rain: 90 }, { feels: 29, rain: 0 }];
  assert.equal(bestHour(hours), hours[2]);
});

test('road problems outlive fog reports and bad types are refused', async () => {
  let time = 1_000_000_000_000;
  const h = fresh(() => time);
  assert.equal((await call(h, 'POST', '{"lat":27,"lng":77,"type":"pothole"}')).statusCode, 201);
  assert.equal((await call(h, 'POST', '{"lat":27,"lng":77,"type":"toString"}')).statusCode, 400);
  time += 4 * 60 * 60 * 1000;
  assert.equal(JSON.parse((await call(h, 'GET')).body).reports.length, 1);
});

test('lists the nearest emergency places first and skips others', () => {
  const found = nearest([
    { lat: 27.02, lon: 77, tags: { amenity: 'hospital', name: 'Far' } },
    { center: { lat: 27.01, lon: 77 }, tags: { amenity: 'hospital', name: 'Near' } },
    { lat: 27, lon: 77, tags: { amenity: 'cafe' } },
  ], { lat: 27, lng: 77 }, 1);
  assert.deepEqual(found.map((p) => p.name), ['Near']);
});

test('turn-by-turn sentences and the Google Maps link', () => {
  assert.equal(stepText({ maneuver: { type: 'turn', modifier: 'left' }, name: 'Ring Road' }), 'Turn left onto Ring Road');
  assert.equal(stepText({ maneuver: { type: 'depart', modifier: 'straight' }, name: 'NH 19' }), 'Start driving on NH 19');
  assert.equal(stepText({ maneuver: { type: 'roundabout', exit: 2 }, name: 'Mall Road' }), 'At the roundabout take exit 2 onto Mall Road');
  assert.equal(stepText({ maneuver: { type: 'turn', modifier: 'uturn' } }), 'Make a U-turn');
  assert.equal(stepText({ maneuver: { type: 'arrive' } }), 'You have arrived at your destination');
  const line = Array.from({ length: 50 }, (_, i) => [27 + i / 100, 77 + i / 100]);
  const url = new URL(googleMapsUrl(line));
  assert.equal(url.searchParams.get('origin'), '27.00000,77.00000');
  assert.equal(url.searchParams.get('destination'), '27.49000,77.49000');
  assert.equal(url.searchParams.get('waypoints').split('|').length, 8);
});

test('installable app files are in place', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const m = JSON.parse(readFileSync('web/manifest.webmanifest', 'utf8'));
  assert.equal(m.display, 'standalone');
  assert.ok(m.icons.some((i) => i.sizes === '192x192') && m.icons.some((i) => i.sizes === '512x512'));
  for (const i of m.icons) assert.ok(existsSync(`web/${i.src}`), i.src);
  const shell = /const SHELL = (\[.*\]);/.exec(readFileSync('web/sw.js', 'utf8'));
  for (const f of JSON.parse(shell[1].replace(/'/g, '"'))) assert.ok(f === './' || existsSync(`web/${f}`), f);
});

test('live guidance moves on, notices a wrong turn, and picks an icon', () => {
  const steps = [{ at: [27, 77] }, { at: [27.01, 77] }, { at: [27.02, 77] }];
  assert.equal(nextStepIndex(steps, 0, [27, 77]), 1, 'standing on step 0 means step 1 is next');
  assert.equal(nextStepIndex(steps, 1, [27.005, 77]), 1, 'halfway to step 1 stays on step 1');
  assert.equal(nextStepIndex(steps, 1, [27.01, 77]), 2, 'at step 1 moves to step 2');
  assert.equal(nextStepIndex(steps, 2, [27.02, 77]), 2, 'never goes past the last step');
  assert.equal(nextStepIndex(steps, 0, [27.02, 77]), 2, 'rejoining further along skips ahead');
  const line = [[27, 77], [27.01, 77], [27.02, 77]];
  assert.equal(offRoute(line, [27.01, 77.0005]), false);
  assert.equal(offRoute(line, [27.01, 77.05]), true);
  assert.deepEqual(['Turn left onto X', 'Turn right', 'Make a U-turn', 'Continue', 'You have arrived at your destination'].map(stepIcon),
    ['⬅️', '➡️', '↩️', '⬆️', '🏁']);
});

test('the voice says distances and turns plainly', () => {
  assert.equal(spokenDistance(310), '300 metres');
  assert.equal(spokenDistance(120), '100 metres');
  assert.equal(spokenDistance(20), '50 metres');
  assert.equal(spokenDistance(1500), '1.5 kilometres');
  assert.equal(spokenDistance(2000), '2 kilometres');
  assert.equal(speechFor({ text: 'Turn left onto Ring Road' }, 310), 'In 300 metres, turn left onto Ring Road.');
  assert.equal(speechFor({ text: 'Turn left onto Ring Road' }, 40), 'Turn left onto Ring Road.');
  assert.equal(speechFor({ text: 'Turn left' }), 'Turn left.');
  assert.equal(speechFor({ text: 'You have arrived at your destination' }, 500), 'You have arrived at your destination.');
});

test('the safest-route answer uses only the data and names the trade-off', () => {
  const a = { km: 160, minutes: 150, aqi: 120, fog: null, hazards: 0, green: 40 };
  const b = { km: 150, minutes: 130, aqi: 310, fog: 70, hazards: 2, green: 10 };
  const out = explainRoutes([a, b], 'winter');
  assert.match(out.headline, /Option A looks safest/);
  assert.match(out.headline, /winter/);
  assert.equal(out.points.length, 1);
  for (const bit of ['cleaner air (AQI 120 vs 310)', 'no fog reports, while Option B has very dense fog reported', 'fewer road problems (0 vs 2)', 'more greenery (40% vs 10%)', 'takes 20 min longer'])
    assert.ok(out.points[0].includes(bit), bit);
  assert.ok(out.caveats.some((c) => /not a guarantee/.test(c)));
  const close = explainRoutes([{ ...a }, { ...a, minutes: 152 }], 'summer');
  assert.match(close.points[0], /very close/);
  assert.match(explainRoutes([{ ...a }, { ...a, minutes: 170 }], 'winter').points[0], /also 20 min quicker/);
  const alone = explainRoutes([{ ...a, aqi: null }], 'winter');
  assert.equal(alone.headline, 'Only one route was found.');
  assert.ok(alone.caveats.some((c) => /Air quality was not available/.test(c)));
});

// ---- Ask the reporter ----
const post = (h, body) => call(h, 'POST', JSON.stringify(body));
const json = (res) => JSON.parse(res.body);
async function reported(h, extra = {}) {
  const made = json(await post(h, { lat: 27.5, lng: 77.6, score: 0, type: 'waterlogging', ...extra }));
  return { made, ref: { reportId: made.id, reportAt: made.at } };
}

test('the app and the backend share the same questions', () => {
  assert.deepEqual(webQA, backendQA);
});

test('a new report gives the reporter a secret that is never listed', async () => {
  const h = fresh();
  const { made } = await reported(h);
  assert.equal(typeof made.token, 'string');
  assert.equal(made.owner, undefined);
  const listed = json(await call(h, 'GET'));
  assert.equal(JSON.stringify(listed).includes(made.token), false);
  assert.equal(JSON.stringify(listed).includes('owner'), false);
});

test('anyone can ask, only the reporter can answer, once', async () => {
  const h = fresh();
  const { made, ref } = await reported(h);
  assert.equal((await post(h, { ask: { ...ref, q: 'pass' } })).statusCode, 201);
  assert.equal((await post(h, { ask: { ...ref, q: 'visibility' } })).statusCode, 400, 'fog question on a water report');
  assert.equal((await post(h, { ask: { ...ref, q: 'nonsense' } })).statusCode, 400);
  assert.equal((await post(h, { ask: { reportId: 'x', reportAt: 1, q: 'pass' } })).statusCode, 404);

  assert.equal((await post(h, { answer: { ...ref, q: 'pass', a: 'no', token: 'wrong' } })).statusCode, 403);
  assert.equal((await post(h, { answer: { ...ref, q: 'pass', a: 'knee', token: made.token } })).statusCode, 400, 'answer from another question');
  assert.equal((await post(h, { answer: { ...ref, q: 'depth', a: 'knee', token: made.token } })).statusCode, 404, 'nobody asked depth');
  assert.equal((await post(h, { answer: { ...ref, q: 'pass', a: 'no', token: made.token } })).statusCode, 201);
  assert.equal((await post(h, { answer: { ...ref, q: 'pass', a: 'yes', token: made.token } })).statusCode, 409);

  const { notes } = json(await call(h, 'GET'));
  assert.deepEqual(notes.map((n) => [n.kind, n.q, n.a]).sort(), [['a', 'pass', 'no'], ['q', 'pass', undefined]]);
});

test('questions and answers disappear with the report', async () => {
  let time = 1_000_000_000_000;
  const h = fresh(() => time);
  const { ref } = await reported(h, { type: 'fog', score: 60 });
  await post(h, { ask: { ...ref, q: 'visibility' } });
  assert.equal(json(await call(h, 'GET')).notes.length, 1);
  time += 3 * 60 * 60 * 1000 + 1;
  assert.equal(json(await call(h, 'GET')).notes.length, 0);
  assert.equal((await post(h, { ask: { ...ref, q: 'visibility' } })).statusCode, 404);
});
