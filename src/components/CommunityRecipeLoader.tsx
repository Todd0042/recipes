import { useEffect, useState } from 'react';
import type { Recipe } from '../lib/recipe-schema';
import RecipeView from './RecipeView';

export default function CommunityRecipeLoader() {
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const slug = params.get('slug')?.trim();

    if (!slug) {
      setError('No recipe slug specified.');
      setLoading(false);
      return;
    }

    const load = async () => {
      try {
        const res = await fetch(`/api/recipes?slug=${encodeURIComponent(slug)}`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.slug) {
            setRecipe(data);
            setLoading(false);
            return;
          }
        }
      } catch {
        // fallback to localStorage
      }

      try {
        const localRaw = localStorage.getItem('openkitchen:submitted-recipes');
        if (localRaw) {
          const list: Recipe[] = JSON.parse(localRaw);
          const found = list.find((r) => r.slug === slug);
          if (found) {
            setRecipe(found);
            setLoading(false);
            return;
          }
        }
      } catch {
        // ignore
      }

      setError('Community recipe not found.');
      setLoading(false);
    };

    load();
  }, []);

  if (loading) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500 dark:border-stone-800 dark:bg-stone-900">
        Loading community recipe...
      </div>
    );
  }

  if (error || !recipe) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center dark:border-stone-800 dark:bg-stone-900">
        <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
          {error ?? 'Recipe not found.'}
        </p>
        <a
          href="/"
          className="mt-3 inline-block text-xs font-semibold text-amber-500 hover:underline"
        >
          ← Back to Open Recipe Index
        </a>
      </div>
    );
  }

  return <RecipeView recipe={recipe} />;
}
