import type { APIRoute } from 'astro';
import { loadAllRecipes } from '../lib/recipes';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = () => {
  const recipes = loadAllRecipes();
  const baseUrl = 'https://openkitchen.todd0042.dev';

  const items = recipes
    .map(
      (r) => `    <item>
      <title>${escapeXml(r.title)}</title>
      <link>${baseUrl}/recipes/${escapeXml(r.slug)}</link>
      <guid>${baseUrl}/recipes/${escapeXml(r.slug)}</guid>
      <pubDate>${new Date(`${r.date_added}T00:00:00Z`).toUTCString()}</pubDate>
      <description>${escapeXml(r.summary)}</description>
    </item>`,
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
  <channel>
    <title>OpenKitchen Recipes</title>
    <link>${baseUrl}</link>
    <description>Public, zero-gatekeeping, waste-nothing recipes.</description>
${items}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
};
