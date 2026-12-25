import { analyze, levelFor } from './fog.js';
import { airAt, aqiLabel, explainRoutes, findRoutes, googleMapsUrl, metres, nextStepIndex, offRoute, rank, speechFor, stepIcon } from './route.js';
import { bestHour, forecast, hourCost } from './weather.js';
import { KINDS, findNearby } from './nearby.js';
import { QA } from './qa.js';

const $ = (id) => document.getElementById(id);
const api = window.KOHRA_API;
let score = null;
let spot = null;
let pin = null;
let reports = null;
let dest = null;
let destPin = null;
let picking = false;
const HAZARDS = { waterlogging: 'Waterlogging', pothole: 'Bad potholes', blocked: 'Road blocked' };
const isFog = (r) => !HAZARDS[r.type];

const map = L.map('map').setView([27.6, 77.6], 7);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; OpenStreetMap contributors',
}).addTo(map);
const layer = L.layerGroup().addTo(map);

const say = (text) => { $('status').textContent = text; };
const refreshSend = () => { $('send').disabled = score === null || !spot; };

// Summarise reports within 10 km of the chosen spot.
function showNear() {
  if (!spot || !reports) return;
  const all = reports.filter((r) => map.distance(spot, [r.lat, r.lng]) <= 10000);
  const near = all.filter(isFog);
  const problems = all.length - near.length;
  const extra = problems ? ` Road problems nearby: ${problems}.` : '';
  const box = $('near');
  if (!near.length) {
    box.textContent = `No recent fog reports within 10 km.${extra}`;
    box.style.borderLeftColor = '#9aa8bd';
    return;
  }
  const worst = levelFor(Math.max(...near.map((r) => r.score)));
  box.textContent = `${near.length} report(s) within 10 km. Worst: ${worst.label}. ${worst.tip}${extra}`;
  box.style.borderLeftColor = worst.color;
}

function setSpot(lat, lng) {
  spot = { lat, lng };
  if (pin) pin.setLatLng(spot);
  else pin = L.marker(spot).addTo(map);
  refreshSend();
  showNear();
  showAir();
  $('when').disabled = false;
  $('sendhazard').disabled = false;
  $('whenout').textContent = '';
  refreshCompare();
}

const refreshCompare = () => { $('compare').disabled = !spot || !dest; };
const routeLayer = L.layerGroup().addTo(map);

async function showAir() {
  const at = spot;
  const air = await airAt([[at.lat, at.lng]]);
  if (at !== spot) return;
  $('air').hidden = false;
  $('air').textContent = air
    ? `Air quality here: AQI ${air.aqi} (${aqiLabel(air.aqi)}), PM2.5 ${air.pm25} µg/m³. Model estimate from Open-Meteo.`
    : 'Air quality data is unavailable right now.';
}

// Buttons on the map itself: set the destination by tapping, or clear it.
const ctl = L.control({ position: 'topright' });
ctl.onAdd = () => {
  const box = L.DomUtil.create('div', 'mapctl');
  box.innerHTML = '<button type="button" id="mapdest">Set destination</button>'
    + '<button type="button" id="mapclear" hidden>Clear</button><span id="maphint"></span>';
  L.DomEvent.disableClickPropagation(box);
  return box;
};
ctl.addTo(map);

function setPicking(on) {
  picking = on;
  $('map').classList.toggle('picking', on);
  $('mapdest').textContent = on ? 'Cancel' : dest ? 'Change destination' : 'Set destination';
  $('maphint').textContent = on ? 'Now tap the place you want to go to.' : '';
  if (on) say('Tap the map to set your destination.');
}
function clearDest() {
  stopNav();
  dest = null;
  if (destPin) destPin.remove();
  destPin = null;
  found = [];
  routeLayer.clearLayers();
  $('routes').replaceChildren();
  $('mapclear').hidden = true;
  setPicking(false);
  refreshCompare();
}

map.on('click', (e) => {
  if (!picking) return setSpot(e.latlng.lat, e.latlng.lng);
  dest = e.latlng;
  if (destPin) destPin.setLatLng(dest);
  else destPin = L.circleMarker(dest, { radius: 9, color: '#6a2fc4', fillOpacity: 0.9 }).addTo(map);
  destPin.bindTooltip('Destination').openTooltip();
  $('mapclear').hidden = false;
  setPicking(false);
  say(spot ? 'Destination set. Press "Compare routes".' : 'Destination set. Now set your start: "Use my location" or tap the map.');
  refreshCompare();
});

$('pickdest').onclick = () => setPicking(!picking);
$('mapdest').onclick = () => setPicking(!picking);
$('mapclear').onclick = clearDest;

let found = [];
let ranked = [];
let lines = [];
let chosen = 0;
let nav = null; // live guidance: { route, idx, pos, follow, watch }
let you = null;
const LETTER = 'ABCDEFGH';
const fmt = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`);

function paintRoutes() {
  lines.forEach((l, k) => l.setStyle(k === chosen
    ? { color: '#2e9e5b', weight: 7, opacity: 1 } : { color: '#8a97ad', weight: 4, opacity: nav ? 0.35 : 1 }));
  lines[chosen]?.bringToFront();
  [...$('routes').querySelectorAll('.route')].forEach((c, k) => c.classList.toggle('selected', k === chosen));
}
function choose(i, fit = true) {
  chosen = i;
  paintRoutes();
  if (fit) map.fitBounds(lines[i].getBounds());
}

// Voice: the phone reads the next turn aloud (needs a speech voice on the device).
const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
let voiceOn = true;
try { voiceOn = localStorage.getItem('raahi-voice') !== 'off'; } catch { /* private mode */ }
function speak(text) {
  if (!canSpeak || !voiceOn) return;
  speechSynthesis.cancel();
  const say = new SpeechSynthesisUtterance(text);
  say.lang = 'en-IN';
  say.rate = 0.95;
  speechSynthesis.speak(say);
}
function paintVoice() {
  $('navvoice').textContent = voiceOn ? '🔊 Voice on' : '🔇 Voice off';
  $('navvoice').setAttribute('aria-pressed', String(voiceOn));
}
$('navvoice').hidden = !canSpeak;
$('navvoice').onclick = () => {
  voiceOn = !voiceOn;
  try { localStorage.setItem('raahi-voice', voiceOn ? 'on' : 'off'); } catch { /* private mode */ }
  paintVoice();
  if (voiceOn) speak('Voice guidance is on.');
  else if (canSpeak) speechSynthesis.cancel();
};
paintVoice();

// Says each step once when it becomes the next one, and again when it is close.
function announce() {
  const steps = nav.route.steps;
  const s = steps[nav.idx];
  const away = nav.pos ? metres(nav.pos, s.at) : null;
  if (nav.spoken !== nav.idx) {
    nav.spoken = nav.idx;
    nav.near = false;
    speak(speechFor(s, nav.idx === 0 ? null : away));
  } else if (away !== null && away < 80 && !nav.near && nav.idx < steps.length - 1) {
    nav.near = true;
    speak(speechFor(s, null));
  }
}

// Live guidance on this same map: next turn in a bar over the map, your position as a blue dot.
function showStep() {
  const steps = nav.route.steps;
  const s = steps[nav.idx];
  const last = nav.idx === steps.length - 1;
  $('navicon').textContent = stepIcon(s.text);
  $('navtext').textContent = s.text;
  $('navdist').textContent = nav.pos
    ? `${last ? 'To go' : 'In'} ${fmt(metres(nav.pos, s.at))} · step ${nav.idx + 1} of ${steps.length}`
    : `Step ${nav.idx + 1} of ${steps.length}`;
  $('navprev').disabled = nav.idx === 0;
  $('navnext').disabled = last;
}
function stopNav() {
  if (!nav) return;
  if (nav.watch !== null) navigator.geolocation.clearWatch(nav.watch);
  if (you) you.remove();
  you = null;
  nav = null;
  if (canSpeak) speechSynthesis.cancel();
  $('nav').hidden = true;
  paintRoutes();
}
function onPosition({ coords }) {
  if (!nav) return;
  nav.pos = [coords.latitude, coords.longitude];
  if (you) you.setLatLng(nav.pos);
  else you = L.circleMarker(nav.pos, { radius: 9, color: '#fff', weight: 3, fillColor: '#1f6feb', fillOpacity: 1 }).addTo(map);
  nav.idx = nextStepIndex(nav.route.steps, nav.idx, nav.pos);
  const last = nav.route.steps.length - 1;
  const arrived = nav.idx === last && metres(nav.pos, nav.route.steps[last].at) < 35;
  const off = !arrived && offRoute(nav.route.line, nav.pos);
  $('navnote').textContent = arrived ? 'You have arrived. Safe travels!' : off ? 'You are off this route. Get back on it, or press Stop and compare again.' : '';
  showStep();
  if (arrived) { if (!nav.done) speak('You have arrived at your destination.'); nav.done = true; }
  else if (off) { if (!nav.warned) speak('You are off the route.'); nav.warned = true; }
  else { nav.warned = false; announce(); }
  if (nav.follow) map.setView(nav.pos, Math.max(map.getZoom(), 16));
  if (arrived && nav.watch !== null) { navigator.geolocation.clearWatch(nav.watch); nav.watch = null; }
}
function startNav(i) {
  stopNav();
  choose(i, false);
  nav = { route: ranked[i], idx: 0, pos: null, follow: true, watch: null, spoken: -1, near: false, warned: false, done: false };
  $('navtitle').textContent = `Option ${LETTER[i]}${ranked.length === 1 ? '' : ''} · ${ranked[i].km} km, ${ranked[i].minutes} min`;
  $('navnote').textContent = '';
  $('nav').hidden = false;
  paintRoutes();
  showStep();
  announce();
  map.fitBounds(lines[i].getBounds());
  $('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (!navigator.geolocation) { $('navnote').textContent = 'No location on this device. Use ◀ ▶ to go through the steps.'; return; }
  nav.watch = navigator.geolocation.watchPosition(onPosition,
    () => { if (nav) $('navnote').textContent = 'Location is off, so use ◀ ▶ to go through the steps.'; },
    { enableHighAccuracy: true, maximumAge: 2000 });
}
function stepTo(delta) {
  const steps = nav.route.steps;
  nav.idx = Math.min(steps.length - 1, Math.max(0, nav.idx + delta));
  showStep();
  announce();
  if (!nav.pos) map.setView(steps[nav.idx].at, 16);
}
$('navprev').onclick = () => stepTo(-1);
$('navnext').onclick = () => stepTo(1);
$('navstop').onclick = stopNav;
$('navfollow').onclick = () => {
  if (!nav) return;
  nav.follow = true;
  map.setView(nav.pos ?? nav.route.steps[nav.idx].at, 16);
};
map.on('dragstart', () => { if (nav) nav.follow = false; });

function drawRoutes() {
  stopNav();
  routeLayer.clearLayers();
  $('routes').replaceChildren();
  ranked = rank(found, $('season').value);
  lines = ranked.map((r) => L.polyline(r.line, { color: '#8a97ad', weight: 4 }).addTo(routeLayer));
  chosen = 0;

  // "Which route is safest?": the answer is built from the numbers on the cards below.
  const ask = Object.assign(document.createElement('button'), { type: 'button', className: 'btn secondary', textContent: '🛡️ Which route is the safest?' });
  const answer = document.createElement('div');
  answer.id = 'safe';
  answer.hidden = true;
  ask.onclick = () => {
    if (!answer.hidden) { answer.hidden = true; return; }
    const out = explainRoutes(ranked, $('season').value, LETTER);
    const h = Object.assign(document.createElement('strong'), { textContent: out.headline });
    const list = document.createElement('ul');
    for (const t of out.points) list.append(Object.assign(document.createElement('li'), { textContent: t }));
    const note = Object.assign(document.createElement('small'), { textContent: out.caveats.join(' ') });
    answer.replaceChildren(h, list, note);
    answer.hidden = false;
    choose(0);
  };
  $('routes').append(ask, answer);

  ranked.forEach((r, i) => {
    const card = document.createElement('div');
    card.className = i ? 'route' : 'route best';
    const title = ranked.length === 1 ? 'Only route found' : `Option ${LETTER[i]}${i ? '' : ' · Recommended'}`;
    const info = document.createElement('div');
    info.textContent = `${title}: ${r.km} km, ${r.minutes} min · AQI ${r.aqi ?? 'n/a'} · `
      + `Greenery ${r.green === null ? 'n/a' : `${r.green}%`} · Fog ${r.fog === null ? 'no reports' : levelFor(r.fog).label} · Road problems ${r.hazards}`;

    // The steps list, for reading ahead.
    const steps = document.createElement('ol');
    steps.className = 'steps';
    steps.hidden = true;
    for (const s of r.steps) {
      const li = document.createElement('li');
      li.textContent = s.metres >= 50 ? `${s.text} (${fmt(s.metres)})` : s.text;
      steps.append(li);
    }
    const mk = (text, cls, onclick) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: `btn small ${cls}`, textContent: text });
      b.onclick = (ev) => { ev.stopPropagation(); onclick(b); };
      return b;
    };
    const start = mk('▶ Start directions', '', () => startNav(i));
    const list = mk('Steps', 'secondary', (b) => { steps.hidden = !steps.hidden; b.textContent = steps.hidden ? 'Steps' : 'Hide steps'; });
    const gmaps = link('Google Maps', googleMapsUrl(r.line));
    gmaps.className = 'btn small secondary';
    gmaps.onclick = (ev) => ev.stopPropagation();
    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(start, list, gmaps);

    card.append(info, actions, steps);
    card.onclick = () => choose(i);
    $('routes').append(card);
  });
  paintRoutes();
  if (lines.length) map.fitBounds(lines[0].getBounds());
}
// Season: changes the look of the whole page and what the route check favours.
const VIBE = { winter: 'Stay warm. Drive slow. 🧣', summer: 'Stay cool. Stay safe. 😎' };
function setSeason(season, remember = true) {
  document.documentElement.dataset.season = season;
  $('season').value = season;
  $('vibe').textContent = VIBE[season];
  for (const b of document.querySelectorAll('.seasons button')) b.setAttribute('aria-pressed', String(b.dataset.season === season));
  document.querySelector('meta[name=theme-color]').content = season === 'winter' ? '#2a1c30' : '#ff8a2a';
  if (remember) try { localStorage.setItem('raahi-season', season); } catch { /* private mode */ }
  if (found.length) drawRoutes();
}
for (const b of document.querySelectorAll('.seasons button')) b.onclick = () => setSeason(b.dataset.season);
$('season').onchange = () => setSeason($('season').value);
let saved = null;
try { saved = localStorage.getItem('raahi-season'); } catch { /* private mode */ }
setSeason(VIBE[saved] ? saved : [10, 11, 0, 1].includes(new Date().getMonth()) ? 'winter' : 'summer', false);

$('compare').onclick = async () => {
  $('compare').disabled = true;
  $('routes').textContent = 'Checking routes...';
  try {
    found = await findRoutes(spot, dest, (reports ?? []).filter(isFog));
    const hazards = (reports ?? []).filter((r) => !isFog(r));
    for (const r of found) {
      r.hazards = hazards.filter((h) => r.line.some((p) => map.distance(p, [h.lat, h.lng]) <= 300)).length;
    }
    drawRoutes();
  } catch {
    $('routes').textContent = 'Could not get routes. Please try again.';
  }
  refreshCompare();
};

$('locate').onclick = () => {
  say('Finding your location...');
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      setSpot(coords.latitude, coords.longitude);
      map.setView(spot, 13);
      say('Location found.');
    },
    () => say('Could not get your location. Tap on the map instead.'),
    { timeout: 10000 },
  );
};

$('photo').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  score = null;
  refreshSend();
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    say('Could not open this photo. Choose a JPG or PNG.');
    return;
  }
  const width = 320;
  const height = Math.max(1, Math.round((bitmap.height / bitmap.width) * width));
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, width, height);
  $('preview').src = canvas.toDataURL('image/jpeg');
  $('preview').hidden = false;

  const result = analyze(ctx.getImageData(0, 0, width, height).data, width, height);
  $('result').hidden = false;
  if (!result.ok) {
    $('level').textContent = result.reason;
    $('bar').style.width = '0';
    $('details').textContent = '';
    $('tip').textContent = '';
    return;
  }
  score = result.score;
  const level = levelFor(score);
  $('level').textContent = `${level.label} (${score}/100)`;
  $('level').style.color = level.color;
  $('bar').style.width = `${score}%`;
  $('bar').style.background = level.color;
  const pct = (v) => Math.round(v * 100);
  const { haze, flatness, blur } = result.parts;
  $('details').textContent = `Haze ${pct(haze)} · Flatness ${pct(flatness)} · Blur ${pct(blur)}`;
  $('tip').textContent = level.tip;
  say('');
  refreshSend();
};

// ---- Ask the reporter: ready-made questions on a report, answered only by whoever made it ----
let notes = [];
let lastSig = '';
let popupOpen = false;
let openId = null;
const markers = new Map();
let shownPopup = null;
map.on('popupopen', (e) => { shownPopup = e.popup; popupOpen = true; openId = e.popup._source?.reportId ?? null; });
// An old popup closing after a new one opened must not count (it would let the next refresh close the new one).
map.on('popupclose', (e) => { if (e.popup === shownPopup) { popupOpen = false; shownPopup = null; } });

// The secret token we got when we made a report; it proves to the server that we are the reporter.
const owned = () => { try { return JSON.parse(localStorage.getItem('raahi-owned') ?? '{}'); } catch { return {}; } };
function saveOwned(map2) { try { localStorage.setItem('raahi-owned', JSON.stringify(map2)); } catch { /* private mode */ } }
function remember(report) {
  if (!report?.token) return;
  saveOwned({ ...owned(), [report.id]: { t: report.token, at: report.at } });
}
async function postJson(body) {
  const res = await fetch(`${api}/reports`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(res.status);
  return res;
}

function popupFor(r, headline) {
  const box = document.createElement('div');
  box.className = 'qa';
  box.append(Object.assign(document.createElement('div'), { textContent: headline, className: 'qahead' }));
  const mine = owned()[r.id]?.t;
  const mine2 = notes.filter((n) => n.reportId === r.id);
  const asked = new Set(mine2.filter((n) => n.kind === 'q').map((n) => n.q));
  const answers = new Map(mine2.filter((n) => n.kind === 'a').map((n) => [n.q, n.a]));
  const act = async (body, failText) => {
    try { await postJson(body); await load(true); } catch { say(failText); }
  };
  const btn = (text, onclick) => Object.assign(document.createElement('button'), { type: 'button', className: 'qabtn', textContent: text, onclick });

  for (const q of asked) {
    const row = document.createElement('div');
    row.className = 'qarow';
    row.append(Object.assign(document.createElement('b'), { textContent: QA[q].text }));
    if (answers.has(q)) row.append(` ${QA[q].answers[answers.get(q)]}`);
    else if (mine) {
      row.append(' Someone asked. Your answer:');
      const opts = document.createElement('div');
      for (const [a, label] of Object.entries(QA[q].answers)) {
        opts.append(btn(label, () => act({ answer: { reportId: r.id, reportAt: r.at, q, a, token: mine } }, 'Answer not sent. Please try again.')));
      }
      row.append(opts);
    } else row.append(' Waiting for the reporter.');
    box.append(row);
  }
  if (!mine) {
    const askable = Object.keys(QA).filter((q) => !asked.has(q) && (!QA[q].only || QA[q].only === (r.type ?? 'fog')));
    if (askable.length) {
      box.append(Object.assign(document.createElement('div'), { textContent: 'Ask the reporter (they stay anonymous):', className: 'qalabel' }));
      const opts = document.createElement('div');
      for (const q of askable) opts.append(btn(QA[q].text, () => act({ ask: { reportId: r.id, reportAt: r.at, q } }, 'Question not sent. Please try again.')));
      box.append(opts);
    }
  } else if (!asked.size) {
    box.append(Object.assign(document.createElement('small'), { textContent: 'This is your report. If someone asks about it, you can answer here.' }));
  }
  return box;
}

// A line above the map when someone has asked about a report of yours.
function showInbox() {
  const mine = owned();
  const waiting = notes.filter((n) => n.kind === 'q' && mine[n.reportId]
    && !notes.some((m) => m.kind === 'a' && m.reportId === n.reportId && m.q === n.q));
  const box = $('inbox');
  box.hidden = !waiting.length;
  box.textContent = waiting.length ? `💬 ${waiting.length} question${waiting.length === 1 ? '' : 's'} about your report${waiting.length === 1 ? '' : 's'}. Tap here to answer.` : '';
  box.onclick = () => {
    const m = markers.get(waiting[0]?.reportId);
    if (m) { map.setView(m.getLatLng(), Math.max(map.getZoom(), 14)); m.openPopup(); }
  };
}

async function load(force = false) {
  try {
    const res = await fetch(`${api}/reports`);
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    const sig = JSON.stringify(data);
    reports = data.reports;
    notes = data.notes ?? [];
    // Do not rebuild the map under someone who is reading a popup.
    if (!force && popupOpen && sig === lastSig) return;
    lastSig = sig;
    // Forget secrets of reports that are long gone (judged by age, not by this one list, which can be stale).
    const mine = owned();
    const live = Object.fromEntries(Object.entries(mine).filter(([, o]) => Date.now() - o.at < 25 * 60 * 60 * 1000));
    if (Object.keys(live).length !== Object.keys(mine).length) saveOwned(live);
    // Clearing the layer closes any open popup, so remember which one to bring back.
    const reopen = popupOpen ? openId : null;
    layer.clearLayers();
    markers.clear();
    for (const r of reports) {
      const level = levelFor(r.score);
      const mins = Math.max(0, Math.round((Date.now() - r.at) / 60000));
      // Older reports fade out; they disappear after 3 hours.
      let marker;
      if (!isFog(r)) {
        marker = L.circleMarker([r.lat, r.lng], { radius: 9, color: '#6b3f1d', fillOpacity: 0.85 })
          .bindPopup(popupFor(r, `${HAZARDS[r.type]}, ${mins} min ago`));
      } else {
        const fade = Math.max(0.25, 1 - mins / 180);
        marker = L.circleMarker([r.lat, r.lng], { radius: 14, color: level.color, fillOpacity: 0.7 * fade, opacity: fade })
          .bindPopup(popupFor(r, `${level.label} (${r.score}/100), ${mins} min ago`));
      }
      marker.reportId = r.id;
      marker.addTo(layer);
      markers.set(r.id, marker);
    }
    if (reopen && markers.has(reopen)) markers.get(reopen).openPopup();
    $('count').textContent = `${reports.length} active report(s)`;
    showNear();
    showInbox();
  } catch {
    $('count').textContent = 'Could not load reports';
  }
}

$('send').onclick = async () => {
  $('send').disabled = true;
  say('Sending...');
  try {
    const res = await fetch(`${api}/reports`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...spot, score }),
    });
    if (!res.ok) throw new Error(res.status);
    remember(await res.json());
    say('Your report is on the map. Thank you!');
    score = null; // one report per photo
    await load();
  } catch {
    say('Report not sent. Please try again.');
    refreshSend();
  }
};

load();
setInterval(load, 15000);

$('when').onclick = async () => {
  const at = spot;
  $('whenout').textContent = 'Checking the forecast...';
  try {
    const hours = await forecast(at.lat, at.lng);
    if (at !== spot) return;
    const best = bestHour(hours);
    const clock = (h) => h.time.slice(11, 16);
    const why = hourCost(hours[0]).reasons;
    const left = hourCost(best).reasons;
    $('whenout').textContent = `Right now: feels like ${Math.round(hours[0].feels)}°C${why.length ? `, watch out for ${why.join(', ')}` : ', conditions look fine'}. `
      + `Best time: around ${clock(best)} (feels like ${Math.round(best.feels)}°C${left.length ? `, still ${left.join(', ')}` : ''}).`;
  } catch {
    $('whenout').textContent = 'Forecast is unavailable right now.';
  }
};

$('sendhazard').onclick = async () => {
  $('sendhazard').disabled = true;
  try {
    const res = await fetch(`${api}/reports`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...spot, type: $('hazard').value }),
    });
    if (!res.ok) throw new Error(res.status);
    remember(await res.json());
    say('Road problem added to the map.');
    await load();
  } catch {
    say('Report not sent. Please try again.');
  }
  $('sendhazard').disabled = false;
};

const placeLayer = L.layerGroup().addTo(map);

function link(text, href) {
  const a = Object.assign(document.createElement('a'), { textContent: text, href, rel: 'noopener' });
  if (!href.startsWith('tel:')) a.target = '_blank';
  return a;
}

async function showPlaces(group) {
  const box = $('places');
  const head = group === 'sos' ? [link('Call 112 (national emergency number)', 'tel:112')] : [];
  const show = (...items) => box.replaceChildren(...[...head, ...items].map((item) => {
    const row = document.createElement('div');
    row.className = 'route';
    row.append(...[item].flat());
    return row;
  }));
  if (!spot) {
    show('Finding your location...');
    try {
      const { coords } = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 10000 }));
      setSpot(coords.latitude, coords.longitude);
      map.setView(spot, 14);
    } catch {
      show('Could not get your location. Tap on the map, then press the button again.');
      return;
    }
  }
  const at = spot;
  const search = group === 'sos' ? 'hospital' : 'public toilet';
  const fallback = link(`Search "${search}" on Google Maps`, `https://www.google.com/maps/search/${encodeURIComponent(search)}/@${at.lat},${at.lng},15z`);
  show('Searching within 5 km...');
  placeLayer.clearLayers();
  try {
    const places = await findNearby(at, group);
    show(...places.map((p) => {
      L.circleMarker([p.lat, p.lng], { radius: 7, color: '#c62828' }).bindTooltip(KINDS[p.kind]).addTo(placeLayer);
      const info = `${KINDS[p.kind]}: ${p.name}, ${(p.metres / 1000).toFixed(1)} km${p.allHours ? ', open 24/7' : ''}${p.wheelchair ? ', wheelchair accessible' : ''}. `;
      const go = link('Directions', `https://www.google.com/maps/dir/?api=1&origin=${at.lat},${at.lng}&destination=${p.lat},${p.lng}`);
      return p.phone ? [info, go, ' · ', link('Call', `tel:${p.phone.split(';')[0]}`)] : [info, go];
    }), places.length ? 'From OpenStreetMap, so some places may be missing.' : 'Nothing is mapped within 5 km.', fallback);
  } catch {
    show('The map data server is busy.', fallback);
  }
}

$('sos').onclick = () => showPlaces('sos');
$('toilets').onclick = () => showPlaces('toilets');
