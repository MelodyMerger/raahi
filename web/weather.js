// "When should I leave?" from the Open-Meteo hourly forecast.

/** Discomfort of one hour: 0 is ideal, higher is worse. Returns the cost and the reasons. */
export function hourCost({ feels, rain, uv, visibility, aqi }) {
  const reasons = [];
  let cost = 0;
  const add = (amount, reason) => { if (amount > 0) { cost += amount; if (amount >= 0.3) reasons.push(reason); } };
  add((feels - 32) / 8, 'heat');
  add((10 - feels) / 8, 'cold');
  add((rain ?? 0) / 60, 'rain');
  add(((uv ?? 0) - 5) / 4, 'strong sun');
  add((2000 - (visibility ?? 10000)) / 1500, 'low visibility');
  add(((aqi ?? 0) - 100) / 150, 'poor air');
  return { cost, reasons };
}

export const bestHour = (hours) =>
  hours.reduce((best, h) => (hourCost(h).cost < hourCost(best).cost ? h : best), hours[0]);

export async function forecast(lat, lng) {
  const at = `latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}&forecast_hours=12&timezone=auto`;
  const get = async (url) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(res.status);
    return (await res.json()).hourly;
  };
  const [w, a] = await Promise.all([
    get(`https://api.open-meteo.com/v1/forecast?${at}&hourly=apparent_temperature,precipitation_probability,uv_index,visibility`),
    get(`https://air-quality-api.open-meteo.com/v1/air-quality?${at}&hourly=us_aqi`).catch(() => null),
  ]);
  return w.time.map((time, i) => ({
    time,
    feels: w.apparent_temperature[i],
    rain: w.precipitation_probability[i],
    uv: w.uv_index[i],
    visibility: w.visibility[i],
    aqi: a?.us_aqi[a.time.indexOf(time)] ?? null,
  }));
}
