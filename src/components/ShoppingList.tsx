import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Printer, RotateCcw, ShoppingCart } from 'lucide-react';
import type { Recipe, RecipeIngredient } from '../lib/recipe-schema';

interface Props {
  recipes: Recipe[];
}

type AisleCategory =
  | 'Meat & Seafood'
  | 'Produce'
  | 'Dairy'
  | 'Spices & Seasonings'
  | 'Sauces, Oils & Vinegars'
  | 'Beverages & Alcohol'
  | 'Other';

const AISLE_ORDER: AisleCategory[] = [
  'Meat & Seafood',
  'Produce',
  'Dairy',
  'Spices & Seasonings',
  'Sauces, Oils & Vinegars',
  'Beverages & Alcohol',
  'Other',
];

function classifyAisle(item: string): AisleCategory {
  const s = item.toLowerCase();
  if (/(ribeye|steak|eye of round|beef|pork|chicken|turkey|salmon|shrimp|bacon)/.test(s)) {
    return 'Meat & Seafood';
  }
  if (/(mushroom|onion|garlic|pineapple|ginger|thyme|pepper(?!corn)|tomato|lemon|lime|potato)/.test(s)) {
    if (/(black pepper|red pepper|cayenne|chili)/.test(s)) return 'Spices & Seasonings';
    return 'Produce';
  }
  if (/(butter|cream|milk|cheese|yogurt)/.test(s)) {
    return 'Dairy';
  }
  if (/(salt|powder|mustard|pepper|paprika|cumin|oregano|spice|seasoning)/.test(s)) {
    return 'Spices & Seasonings';
  }
  if (/(teriyaki|soy|worcestershire|vinegar|oil|sauce|marinade)/.test(s)) {
    return 'Sauces, Oils & Vinegars';
  }
  if (/(whiskey|rum|cabernet|wine|beer|bourbon|broth|stock)/.test(s)) {
    return 'Beverages & Alcohol';
  }
  return 'Other';
}

function formatScaled(ing: RecipeIngredient, scale: number): string {
  if (scale === 1 || ing.quantity === undefined) return ing.raw;
  const val = Math.round(ing.quantity * scale * 100) / 100;
  const qty = Number.isInteger(val) ? String(val) : String(val).replace(/\.?0+$/, '');
  const unit = ing.unit ? ` ${ing.unit}` : '';
  const note = ing.note ? ` (${ing.note})` : '';
  return `${qty}${unit} ${ing.item}${note}`;
}

export default function ShoppingList({ recipes }: Props) {
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>(() =>
    recipes.length > 0 ? [recipes[0].slug] : [],
  );
  const [scale, setScale] = useState(1);
  const [altId, setAltId] = useState<string | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rParam = params.get('recipes');
    if (rParam) {
      const valid = rParam
        .split(',')
        .map((s) => s.trim())
        .filter((slug) => recipes.some((r) => r.slug === slug));
      if (valid.length > 0) setSelectedSlugs(valid);
    }
    const sParam = Number(params.get('scale'));
    if (sParam > 0 && Number.isFinite(sParam)) setScale(sParam);
    const aParam = params.get('alt');
    if (aParam) setAltId(aParam);

    try {
      const saved = localStorage.getItem('openkitchen:shopping-checks');
      if (saved) setChecked(JSON.parse(saved));
    } catch {
      // ignore
    }
  }, [recipes]);

  const toggleSlug = (slug: string) => {
    setSelectedSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug],
    );
  };

  const toggleCheck = (key: string) => {
    setChecked((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem('openkitchen:shopping-checks', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const clearChecks = () => {
    setChecked({});
    try {
      localStorage.removeItem('openkitchen:shopping-checks');
    } catch {
      // ignore
    }
  };

  const groupedItems = useMemo(() => {
    const map = new Map<
      AisleCategory,
      { key: string; text: string; recipeTitle: string; partTitle: string }[]
    >();
    for (const cat of AISLE_ORDER) map.set(cat, []);

    const activeRecipes = recipes.filter((r) => selectedSlugs.includes(r.slug));
    for (const recipe of activeRecipes) {
      // Check built-in + localStorage alterations if altId is passed
      let activeAlt = recipe.alterations?.find((a) => a.id === altId);
      if (!activeAlt && altId && typeof window !== 'undefined') {
        try {
          const localRaw = localStorage.getItem(`openkitchen:alterations:${recipe.slug}`);
          if (localRaw) {
            const parsed = JSON.parse(localRaw);
            if (Array.isArray(parsed)) {
              activeAlt = parsed.find((a) => a.id === altId);
            }
          }
        } catch {
          // ignore
        }
      }

      for (const part of recipe.parts) {
        part.ingredients.forEach((ing, idx) => {
          if (ing.from_part || /leftover/i.test(ing.item)) return;

          const change = activeAlt?.changes.find(
            (c) => c.part === part.part && c.target_type === 'ingredient' && c.index === idx,
          );
          const display = change ? change.replacement : formatScaled(ing, scale);
          const category = classifyAisle(ing.item);
          map.get(category)!.push({
            key: `${recipe.slug}:${part.part}:${idx}:${display}`,
            text: display,
            recipeTitle: recipe.title,
            partTitle: part.title,
          });
        });
      }
    }

    return AISLE_ORDER.map((cat) => ({
      category: cat,
      items: map.get(cat) ?? [],
    })).filter((g) => g.items.length > 0);
  }, [recipes, selectedSlugs, scale, altId]);

  const copyPlainList = async () => {
    const lines = groupedItems.flatMap((g) => [
      `## ${g.category}`,
      ...g.items.map((item) => `- [ ] ${item.text}`),
      '',
    ]);
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="inline-flex items-center gap-2 text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              <ShoppingCart className="h-6 w-6 text-amber-600" />
              Shopping List
            </h1>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Grouped by store section with leftover/reused parts automatically excluded.
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            {[0.5, 1, 1.5, 2].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScale(s)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  scale === s
                    ? 'bg-amber-600 text-white'
                    : 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300'
                }`}
              >
                {s}x
              </button>
            ))}
            <button
              type="button"
              onClick={clearChecks}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 dark:border-stone-700 dark:text-stone-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={copyPlainList}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 dark:border-stone-700 dark:text-stone-300"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-2.5 py-1 text-xs font-semibold text-white dark:bg-stone-100 dark:text-stone-900"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </div>

        {/* Recipe selector */}
        <div className="no-print mt-4 border-t border-stone-100 pt-4 dark:border-stone-800">
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Include Recipes
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {recipes.map((r) => {
              const active = selectedSlugs.includes(r.slug);
              return (
                <button
                  key={r.slug}
                  type="button"
                  onClick={() => toggleSlug(r.slug)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    active
                      ? 'border-amber-600 bg-amber-600 text-white'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-300'
                  }`}
                >
                  {active ? '✓ ' : '+ '}
                  {r.title}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {groupedItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500 dark:border-stone-700 dark:bg-stone-900">
          Select at least one recipe above to generate a shopping list.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {groupedItems.map((group) => (
            <section
              key={group.category}
              className="print-break-inside-avoid rounded-2xl border border-stone-200 bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900"
            >
              <h2 className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                {group.category} ({group.items.length})
              </h2>
              <ul className="mt-3 space-y-2">
                {group.items.map((item) => {
                  const isChecked = !!checked[item.key];
                  return (
                    <li key={item.key}>
                      <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleCheck(item.key)}
                          className="no-print mt-1 rounded border-stone-300 accent-amber-600"
                        />
                        <span
                          className={
                            isChecked
                              ? 'text-stone-400 line-through dark:text-stone-500'
                              : 'text-stone-800 dark:text-stone-200'
                          }
                        >
                          {item.text}
                          <span className="ml-1.5 text-[11px] text-stone-400">
                            ({item.partTitle})
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
