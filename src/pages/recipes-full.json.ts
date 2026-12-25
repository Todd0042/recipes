import type { APIRoute } from 'astro';
import { loadAllRecipes } from '../lib/recipes';

export const GET: APIRoute = () => {
  const recipes = loadAllRecipes();
  return new Response(JSON.stringify(recipes, null, 2), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
