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

const WANTED = {
  sos: { hospital: 'hospital', police: 'police', pharmacy: 'pharmacy', blood_bank: 'blood bank' },
  toilets: { toilets: 'toilets' },
};

/** Searches OpenStreetMap's Nominatim, one request per second as its usage policy asks. */
export async function findNearby(spot, group) {
  const box = [spot.lng - 0.05, spot.lat + 0.045, spot.lng + 0.05, spot.lat - 0.045].map((v) => v.toFixed(5));
  const elements = [];
  let failed = 0;
  const wanted = Object.entries(WANTED[group]);
  for (const [i, [kind, term]] of wanted.entries()) {
    if (i) await new Promise((done) => setTimeout(done, 1100));
    try {
      const res = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&bounded=1&limit=20'
        + `&extratags=1&namedetails=1&q=${encodeURIComponent(term)}&viewbox=${box}`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(res.status);
      for (const r of await res.json()) {
        elements.push({
          lat: Number(r.lat), lon: Number(r.lon),
          tags: {
            ...r.extratags,
            ...(kind === 'blood_bank' ? { healthcare: 'blood_bank' } : { amenity: kind }),
            name: r.name || undefined,
            'name:en': r.namedetails?.['name:en'],
          },
        });
      }
    } catch {
      failed += 1;
    }
  }
  if (failed === wanted.length) throw new Error('place search unavailable');
  return nearest(elements, spot, group === 'toilets' ? 5 : 2);
}
