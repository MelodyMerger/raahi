import { levelFor } from './fog.js';

// Year-round route check: air quality, fog reports and mapped greenery along each route.
// Data: OSRM (routes), Open-Meteo (air quality), OpenStreetMap via Overpass (greenery).

const toRad = (d) => (d * Math.PI) / 180;
export function metres(a, b) {
  const x = toRad(b[1] - a[1]) * Math.cos(toRad((a[0] + b[0]) / 2));
  const y = toRad(b[0] - a[0]);
  return Math.hypot(x, y) * 6371000;
}

/** n points spread evenly by index along a [lat, lng] line, ends included. */
export const sample = (line, n) => {
  const k = Math.min(n, line.length);
  return Array.from({ length: k }, (_, i) => line[Math.round((i * (line.length - 1)) / Math.max(1, k - 1))]);
};

const MODIFIER = { 'sharp left': 'sharp left', left: 'left', 'slight left': 'slightly left', straight: 'straight',
  'slight right': 'slightly right', right: 'right', 'sharp right': 'sharp right' };

/** One OSRM step as a plain sentence, e.g. "Turn left onto Ring Road". */
export function stepText({ maneuver: m = {}, name = '' }) {
  const on = name ? ` onto ${name}` : '';
  const side = MODIFIER[m.modifier] ?? '';
  if (m.modifier === 'uturn') return `Make a U-turn${on}`;
  switch (m.type) {
    case 'depart': return side && side !== 'straight' ? `Head ${side}${name ? ` on ${name}` : ''}` : `Start driving${name ? ` on ${name}` : ''}`;
    case 'arrive': return 'You have arrived at your destination';
    case 'roundabout': case 'rotary': case 'roundabout turn':
      return `At the roundabout take exit ${m.exit ?? ''}${on}`.replace('exit  ', 'exit ');
    case 'merge': return `Merge${side ? ` ${side}` : ''}${on}`;
    case 'on ramp': case 'off ramp': return `Take the ramp${on}`;
    case 'fork': return `Keep ${side || 'straight'} at the fork${on}`;
    case 'end of road': return `Turn ${side || 'around'} at the end of the road${on}`;
    case 'turn': return side && side !== 'straight' ? `Turn ${side}${on}` : `Continue straight${on}`;
    default: return `Continue${side && side !== 'straight' ? ` ${side}` : ''}${on}`;
  }
}

/** An arrow or symbol that goes with a step sentence. */
export function stepIcon(text) {
  if (/arrived/i.test(text)) return '🏁';
  if (/U-turn/i.test(text)) return '↩️';
  if (/roundabout/i.test(text)) return '🔄';
  if (/left/i.test(text)) return '⬅️';
  if (/right/i.test(text)) return '➡️';
  return '⬆️';
}

/** Live guidance: once the user is within `radius` metres of a step, the next one is up. Looks ahead, so rejoining the route further on still works. */
export function nextStepIndex(steps, idx, pos, radius = 35) {
  let reached = -1;
  for (let j = idx; j < steps.length; j++) if (metres(pos, steps[j].at) < radius) reached = j;
  return reached < 0 ? idx : Math.min(reached + 1, steps.length - 1);
}

/** Distance as people say it: "300 metres", "1.5 kilometres". */
export function spokenDistance(m) {
  if (m >= 950) return `${Math.round(m / 100) / 10} kilometres`.replace('.0 ', ' ');
  return `${Math.max(50, Math.round(m / 50) * 50)} metres`;
}

/** What the voice says for a step: with a distance ("In 300 metres, turn left") or on its own. */
export function speechFor(step, metresAway = null) {
  if (/arrived/i.test(step.text)) return 'You have arrived at your destination.';
  if (metresAway === null || metresAway < 80) return `${step.text}.`;
  return `In ${spokenDistance(metresAway)}, ${step.text.charAt(0).toLowerCase()}${step.text.slice(1)}.`;
}

/** True when the position is further than `limit` metres from every point of the route. */
export const offRoute = (line, pos, limit = 250) => !line.some((p) => metres(p, pos) <= limit);

/** Google Maps link that follows this route: its own points are passed as stops along the way. */
export function googleMapsUrl(line) {
  const pt = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
  const via = sample(line, 10).slice(1, -1).map(pt).join('|');
  return `https://www.google.com/maps/dir/?api=1&origin=${pt(line[0])}&destination=${pt(line[line.length - 1])}`
    + `&travelmode=driving${via ? `&waypoints=${via}` : ''}`;
}

export const aqiLabel =(aqi) =>
  aqi <= 50 ? 'Good' : aqi <= 100 ? 'Moderate' : aqi <= 150 ? 'Unhealthy for sensitive people'
    : aqi <= 200 ? 'Unhealthy' : aqi <= 300 ? 'Very unhealthy' : 'Hazardous';

/** Lower is better. Missing data counts as neutral so it never favours a route. */
export function rank(routes, season) {
  const w = season === 'summer' ? { air: 1, fog: 0.2, green: 2, time: 1 } : { air: 1.5, fog: 2, green: 0.3, time: 1 };
  const fastest = Math.min(...routes.map((r) => r.minutes));
  const cost = (r) =>
    w.air * ((r.aqi ?? 100) / 100) + w.fog * ((r.fog ?? 0) / 100)
    + 0.5 * (r.hazards ?? 0) + w.green * (1 - (r.green ?? 0) / 100) + w.time * (r.minutes / fastest - 1);
  return [...routes].sort((a, b) => cost(a) - cost(b));
}

async function getJson(url, options, timeout = 20000) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(res.status);
  return res.json();
}

/** Average US AQI and PM2.5 over the given points, or null if unavailable. */
export async function airAt(points) {
  try {
    const q = `latitude=${points.map((p) => p[0].toFixed(3))}&longitude=${points.map((p) => p[1].toFixed(3))}`;
    const data = await getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}&current=us_aqi,pm2_5`);
    const rows = [data].flat().map((d) => d.current).filter((c) => c?.us_aqi != null);
    if (!rows.length) return null;
    const avg = (k) => Math.round(rows.reduce((s, c) => s + c[k], 0) / rows.length);
    return { aqi: avg('us_aqi'), pm25: avg('pm2_5') };
  } catch {
    return null;
  }
}

/** Percentage of route points with mapped trees, woods or parks within 200 m. */
async function greenery(line, server) {
  if (server.busy) return null;
  try {
    const pts = sample(line, 25);
    const around = `(around:200,${pts.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(',')})`;
    const query = `[out:json][timeout:15];(way${around}[natural=wood];way${around}[landuse=forest];`
      + `way${around}[leisure=park];way${around}[natural=tree_row];node${around}[natural=tree];);out geom 600;`;
    // The public server is often busy, so retry a couple of times.
    let data;
    for (let attempt = 1; !data; attempt++) {
      try {
        data = await getJson('https://overpass-api.de/api/interpreter', {
          method: 'POST', body: new URLSearchParams({ data: query }),
        }, 8000);
      } catch (error) {
        if (attempt === 2) throw error;
        await new Promise((done) => setTimeout(done, 2000 * attempt));
      }
    }
    const { elements } = data;
    const greens = elements.flatMap((e) => (e.geometry ?? [e]).map((g) => [g.lat, g.lon]));
    const hit = pts.filter((p) => greens.some((g) => metres(p, g) <= 250)).length;
    return Math.round((100 * hit) / pts.length);
  } catch {
    server.busy = true; // do not keep the user waiting on every other route
    return null;
  }
}

export async function findRoutes(from, to, reports) {
  const data = await getJson('https://router.project-osrm.org/route/v1/driving/'
    + `${from.lng},${from.lat};${to.lng},${to.lat}?alternatives=3&overview=full&geometries=geojson&steps=true`);
  const routes = [];
  const server = { busy: false };
  // One at a time: the public Overpass server rejects parallel requests.
  for (const r of data.routes) {
    const line = r.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    const near = reports.filter((f) => line.some((p) => metres(p, [f.lat, f.lng]) <= 1000));
    const [air, green] = await Promise.all([airAt(sample(line, 5)), greenery(line, server)]);
    routes.push({
      line, green,
      steps: (r.legs ?? []).flatMap((leg) => leg.steps ?? []).map((s) => ({
        text: stepText(s), metres: Math.round(s.distance), at: [s.maneuver.location[1], s.maneuver.location[0]],
      })),
      aqi: air?.aqi ?? null,
      fog: near.length ? Math.max(...near.map((f) => f.score)) : null,
      km: Math.round(r.distance / 100) / 10,
      minutes: Math.max(1, Math.round(r.duration / 60)),
    });
  }
  return routes;
}

/**
 * Plain-words answer to "which route is the safest?", built only from the data we have
 * (air quality, fog reports, road problems, greenery, time). `routes` must already be ranked, best first.
 */
export function explainRoutes(routes, season, letters = 'ABCDEFGH') {
  const name = (i) => (routes.length === 1 ? 'This route' : `Option ${letters[i]}`);
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const fogName = (score) => { const l = levelFor(score); return l.id === 'clear' ? 'light fog' : /fog/i.test(l.label) ? l.label.toLowerCase() : `${l.label.toLowerCase()} fog`; };
  const best = routes[0];
  const points = [];
  const caveats = [];

  if (routes.length === 1) {
    const facts = [
      best.aqi == null ? null : `${aqiLabel(best.aqi).toLowerCase()} air (AQI ${best.aqi})`,
      best.fog == null ? 'no fog reports' : `${fogName(best.fog)} reported`,
      best.hazards ? `${plural(best.hazards, 'road problem')} reported` : 'no road problems reported',
      best.green == null ? null : `${best.green}% greenery`,
    ].filter(Boolean);
    points.push(`${best.km} km, ${best.minutes} min: ${facts.join(', ')}.`);
  } else {
    routes.slice(1).forEach((other, k) => {
      const j = k + 1;
      const better = [];
      if (best.aqi != null && other.aqi != null && best.aqi <= other.aqi - 15) better.push(`cleaner air (AQI ${best.aqi} vs ${other.aqi})`);
      if ((best.fog ?? 0) + 10 <= (other.fog ?? 0)) {
        better.push(best.fog == null ? `no fog reports, while ${name(j)} has ${fogName(other.fog)} reported` : 'less fog reported');
      }
      if ((best.hazards ?? 0) < (other.hazards ?? 0)) better.push(`fewer road problems (${best.hazards ?? 0} vs ${other.hazards})`);
      if (best.green != null && other.green != null && best.green >= other.green + 10) better.push(`more greenery (${best.green}% vs ${other.green}%)`);
      const slower = best.minutes - other.minutes;
      const trade = slower >= 5 ? ` It takes ${slower} min longer.` : slower <= -5 ? ` It is also ${-slower} min quicker.` : '';
      points.push(`${name(0)} vs ${name(j)}: ${better.length ? better.join('; ') : 'the routes are very close on safety, so time and the mix of factors decide'}.${trade}`);
    });
  }

  const weight = season === 'summer' ? 'air quality and greenery count most in summer' : 'fog and air quality count most in winter';
  const headline = routes.length === 1 ? 'Only one route was found.' : `${name(0)} looks safest (${weight}).`;
  if (routes.every((r) => r.fog == null)) caveats.push('No fog reports on these routes does not mean it is clear. Reports exist only where people sent them.');
  if (routes.some((r) => r.aqi == null)) caveats.push('Air quality was not available for every route.');
  caveats.push('This is a suggestion from the data we have, not a guarantee. Drive by what you see on the road.');
  return { headline, points, caveats };
}
