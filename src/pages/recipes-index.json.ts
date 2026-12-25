import type { APIRoute } from 'astro';
import { buildRecipeIndexEntry, loadAllRecipes } from '../lib/recipes';

export const GET: APIRoute = () => {
  const index = loadAllRecipes().map(buildRecipeIndexEntry);
  return new Response(JSON.stringify(index, null, 2), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
