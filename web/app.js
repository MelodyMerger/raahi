import { analyze, levelFor } from './fog.js';

const $ = (id) => document.getElementById(id);
const api = window.KOHRA_API;
let score = null;
let spot = null;
let pin = null;
let reports = null;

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
  const near = reports.filter((r) => map.distance(spot, [r.lat, r.lng]) <= 10000);
  const box = $('near');
  if (!near.length) {
    box.textContent = 'No recent reports within 10 km. Be the first to send one.';
    box.style.borderLeftColor = '#9aa8bd';
    return;
  }
  const worst = levelFor(Math.max(...near.map((r) => r.score)));
  box.textContent = `${near.length} report(s) within 10 km. Worst: ${worst.label}. ${worst.tip}`;
  box.style.borderLeftColor = worst.color;
}

function setSpot(lat, lng) {
  spot = { lat, lng };
  if (pin) pin.setLatLng(spot);
  else pin = L.marker(spot).addTo(map);
  refreshSend();
  showNear();
}

map.on('click', (e) => setSpot(e.latlng.lat, e.latlng.lng));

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
      const fade = Math.max(0.25, 1 - mins / 180);
      L.circleMarker([r.lat, r.lng], { radius: 14, color: level.color, fillOpacity: 0.7 * fade, opacity: fade })
        .bindPopup(`${level.label} (${r.score}/100), ${mins} min ago`)
        .addTo(layer);
    }
    $('count').textContent = `${reports.length} report(s) in the last 3 hours`;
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
