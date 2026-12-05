// src/routes/sitemap.xml/+server.js  [codebase: waterfront-racer]
// One-page site: the sitemap lists the home page (the game) only
export const prerender = false;

export function GET({ url }) {
  const base = (process.env.PUBLIC_SITE_URL || url.origin).replace(/\/$/, '');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${base}/</loc>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' } });
}
