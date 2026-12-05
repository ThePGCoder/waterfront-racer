// src/routes/api/leaderboard/+server.js  [codebase: waterfront-racer]
// GET  ?layout=grandprix&laps=3  → { configured, rows: [{ initials, time_ms, car, year, created_at }] }
// POST { initials, time_ms, layout, laps, car, year } → { ok, rank }
import { json } from '@sveltejs/kit';
import { configured, rest, countOf } from '$lib/server/db.js';

const LAYOUTS = ['original', 'grandprix', 'revised'];
const LAPS = [1, 2, 3, 5, 10];
const CARS = ['m3', 'skyline', 'sierra'];

export async function GET({ url }) {
  if (!configured()) return json({ configured: false, rows: [] });
  const layout = url.searchParams.get('layout');
  const laps = Number(url.searchParams.get('laps'));
  if (!LAYOUTS.includes(layout) || !LAPS.includes(laps)) return json({ error: 'bad query' }, { status: 400 });
  const res = await rest(`leaderboard?select=initials,time_ms,car,year,created_at&layout=eq.${layout}&laps=eq.${laps}&order=time_ms.asc&limit=20`);
  return json({ configured: true, rows: await res.json() });
}

export async function POST({ request }) {
  if (!configured()) return json({ configured: false }, { status: 503 });
  const b = await request.json().catch(() => ({}));
  const initials = String(b.initials ?? '').toUpperCase();
  const time_ms = Math.round(Number(b.time_ms));
  const laps = Number(b.laps);
  const year = Number(b.year);
  // keep junk out: three letters, a plausible time for the distance, known circuit/car/year
  if (!/^[A-Z]{3}$/.test(initials)) return json({ error: 'initials: three letters' }, { status: 400 });
  if (!LAYOUTS.includes(b.layout) || !LAPS.includes(laps) || !CARS.includes(b.car) || !(year >= 1985 && year <= 1996))
    return json({ error: 'bad entry' }, { status: 400 });
  if (!(time_ms > laps * 30000 && time_ms < laps * 600000)) return json({ error: 'time out of range' }, { status: 400 });
  await rest('leaderboard', { method: 'POST', body: { initials, time_ms, layout: b.layout, laps, car: b.car, year } });
  const faster = await rest(`leaderboard?select=id&layout=eq.${b.layout}&laps=eq.${laps}&time_ms=lt.${time_ms}&limit=1`, { prefer: 'count=exact' });
  return json({ ok: true, rank: countOf(faster) + 1 });
}
