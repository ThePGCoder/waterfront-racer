// src/routes/api/visits/+server.js  [codebase: waterfront-racer]
// POST { vid }  → logs one visit (vid = random id kept on the visitor's device; no IPs stored)
// GET           → { configured, total, unique, today }
import { json } from '@sveltejs/kit';
import { configured, rest, countOf } from '$lib/server/db.js';

export async function GET() {
  if (!configured()) return json({ configured: false });
  const day = new Date().toISOString().slice(0, 10);
  const [all, today, uniq] = await Promise.all([
    rest('visits?select=id&limit=1', { prefer: 'count=exact' }),
    rest(`visits?select=id&day=eq.${day}&limit=1`, { prefer: 'count=exact' }),
    rest('visits?select=id&first=eq.true&limit=1', { prefer: 'count=exact' })
  ]);
  return json({ configured: true, total: countOf(all), today: countOf(today), unique: countOf(uniq) });
}

export async function POST({ request }) {
  if (!configured()) return json({ configured: false }, { status: 503 });
  const b = await request.json().catch(() => ({}));
  const vid = String(b.vid ?? '').slice(0, 40);
  if (!/^[a-z0-9-]{8,40}$/i.test(vid)) return json({ error: 'bad id' }, { status: 400 });
  await rest('visits', { method: 'POST', body: { vid, first: !!b.first, day: new Date().toISOString().slice(0, 10) } });
  return json({ ok: true });
}
