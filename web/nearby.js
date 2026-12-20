// Emergency places and public toilets near a spot, from OpenStreetMap.
import { metres } from './route.js';

export const KINDS = {
  hospital: 'Hospital', police: 'Police station', pharmacy: 'Pharmacy',
  blood_bank: 'Blood bank', toilets: 'Public toilet',
};

/** Nearest `limit` places of each kind, closest first. */
export function nearest(elements, spot, limit) {
  const places = elements.map((e) => {
    const t = e.tags ?? {};
    const kind = t.healthcare === 'blood_bank' ? 'blood_bank' : t.amenity;
    const lat = e.lat ?? e.center?.lat;
    const lng = e.lon ?? e.center?.lon;
    return {
      kind, lat, lng,
      name: t['name:en'] ?? t.name ?? KINDS[kind],
      phone: t.phone ?? t['contact:phone'] ?? null,
      allHours: t.opening_hours === '24/7',
      wheelchair: t.wheelchair === 'yes',
      metres: Math.round(metres([spot.lat, spot.lng], [lat, lng])),
    };
  }).filter((p) => KINDS[p.kind] && Number.isFinite(p.metres))
    .sort((a, b) => a.metres - b.metres);
  return Object.keys(KINDS).flatMap((k) => places.filter((p) => p.kind === k).slice(0, limit));
}

export async function findNearby(spot, group) {
  const around = `(around:5000,${spot.lat.toFixed(5)},${spot.lng.toFixed(5)})`;
  const filters = group === 'toilets'
    ? [`nwr${around}[amenity=toilets];`]
    : [`nwr${around}[amenity~"^(hospital|police|pharmacy)$"];`, `nwr${around}[healthcare=blood_bank];`];
  const query = `[out:json][timeout:15];(${filters.join('')});out center 400;`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST', body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error(res.status);
      return nearest((await res.json()).elements, spot, group === 'toilets' ? 5 : 2);
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((done) => setTimeout(done, 2000 * attempt));
    }
  }
}
