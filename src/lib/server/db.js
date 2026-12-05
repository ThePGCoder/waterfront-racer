// src/lib/server/db.js  [codebase: waterfront-racer]
// Tiny Supabase REST client for the leaderboard and visitor log (server side only).
// Needs SUPABASE_URL and SUPABASE_SERVICE_KEY in .env (see .env.example and supabase/schema.sql).
// Without them every call reports `configured: false` and the page keeps scores on the device.
import { env } from '$env/dynamic/private';

export const configured = () => !!(env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY);

export async function rest(path, { method = 'GET', body, prefer } = {}) {
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: env.SUPABASE_SERVICE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) throw new Error(`supabase ${method} ${path.split('?')[0]}: ${res.status} ${await res.text()}`);
  return res;
}

/** row count from a `Prefer: count=exact` response */
export const countOf = (res) => Number(res.headers.get('content-range')?.split('/')[1] ?? 0);
