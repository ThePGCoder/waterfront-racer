// src/routes/robots.txt/+server.js  [codebase: waterfront-racer]
// robots.txt with the sitemap at whatever address the site is served from
export const prerender = false;

export function GET({ url }) {
  const base = (process.env.PUBLIC_SITE_URL || url.origin).replace(/\/$/, '');
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' }
  });
}
