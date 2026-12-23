import { analyze, levelFor } from './fog.js';
import { airAt, aqiLabel, findRoutes, googleMapsUrl, rank } from './route.js';
import { bestHour, forecast, hourCost } from './weather.js';
import { KINDS, findNearby } from './nearby.js';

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
function drawRoutes() {
  routeLayer.clearLayers();
  $('routes').replaceChildren();
  const ranked = rank(found, $('season').value);
  const lines = ranked.map((r, i) =>
    L.polyline(r.line, { color: i ? '#8a97ad' : '#2e9e5b', weight: i ? 4 : 7 }).addTo(routeLayer));
  ranked.forEach((r, i) => {
    const card = document.createElement('div');
    card.className = i ? 'route' : 'route best';
    const title = ranked.length === 1 ? 'Only route found' : i ? `Option ${i + 1}` : 'Recommended';
    const info = document.createElement('div');
    info.textContent = `${title}: ${r.km} km, ${r.minutes} min · AQI ${r.aqi ?? 'n/a'} · `
      + `Greenery ${r.green === null ? 'n/a' : `${r.green}%`} · Fog ${r.fog === null ? 'no reports' : levelFor(r.fog).label} · Road problems ${r.hazards}`;

    // "Start directions": turn-by-turn list for this route, plus a Google Maps link that follows it.
    const steps = document.createElement('ol');
    steps.className = 'steps';
    steps.hidden = true;
    for (const s of r.steps) {
      const li = document.createElement('li');
      li.textContent = s.metres >= 50 ? `${s.text} (${s.metres >= 1000 ? `${(s.metres / 1000).toFixed(1)} km` : `${Math.round(s.metres / 10) * 10} m`})` : s.text;
      steps.append(li);
    }
    const start = Object.assign(document.createElement('button'), { type: 'button', className: 'btn small', textContent: 'Start directions' });
    start.onclick = (ev) => {
      ev.stopPropagation();
      steps.hidden = !steps.hidden;
      start.textContent = steps.hidden ? 'Start directions' : 'Hide directions';
      lines.forEach((l, k) => l.setStyle(k === i ? { color: '#2e9e5b', weight: 7 } : { color: '#8a97ad', weight: 4 }));
      lines[i].bringToFront();
      map.fitBounds(lines[i].getBounds());
    };
    const gmaps = link('Open in Google Maps', googleMapsUrl(r.line));
    gmaps.className = 'btn small secondary';
    gmaps.onclick = (ev) => ev.stopPropagation();
    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(start, gmaps);

    card.append(info, actions, steps);
    card.onclick = () => map.fitBounds(lines[i].getBounds());
    $('routes').append(card);
  });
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

async function load() {
  try {
    const res = await fetch(`${api}/reports`);
    if (!res.ok) throw new Error(res.status);
    ({ reports } = await res.json());
    layer.clearLayers();
    for (const r of reports) {
      const level = levelFor(r.score);
      const mins = Math.max(0, Math.round((Date.now() - r.at) / 60000));
      // Older reports fade out; they disappear after 3 hours.
      if (!isFog(r)) {
        L.circleMarker([r.lat, r.lng], { radius: 9, color: '#6b3f1d', fillOpacity: 0.85 })
          .bindPopup(`${HAZARDS[r.type]}, ${mins} min ago`)
          .addTo(layer);
        continue;
      }
      const fade = Math.max(0.25, 1 - mins / 180);
      L.circleMarker([r.lat, r.lng], { radius: 14, color: level.color, fillOpacity: 0.7 * fade, opacity: fade })
        .bindPopup(`${level.label} (${r.score}/100), ${mins} min ago`)
        .addTo(layer);
    }
    $('count').textContent = `${reports.length} active report(s)`;
    showNear();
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
