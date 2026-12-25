import fs from 'node:fs';
import path from 'node:path';
import {
  recipeSchema,
  type Recipe,
  type RecipeIndexEntry,
  type WasteNothingBridgeEntry,
} from './recipe-schema';

const RECIPES_DIR = path.resolve(process.cwd(), 'recipes');

const PANTRY_IGNORE_FROM_PART = /leftover/i;

export function normalizeToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9\s/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function loadAllRecipes(): Recipe[] {
  if (!fs.existsSync(RECIPES_DIR)) {
    return [];
  }

  const files = fs
    .readdirSync(RECIPES_DIR)
    .filter((file) => file.endsWith('.json'))
    .sort();

  const seenSlugs = new Set<string>();
  const recipes: Recipe[] = [];

  for (const file of files) {
    const fullPath = path.join(RECIPES_DIR, file);
    const raw = fs.readFileSync(fullPath, 'utf-8');
    const parsedJson = JSON.parse(raw);
    const parsed = recipeSchema.parse(parsedJson);

    if (seenSlugs.has(parsed.slug)) {
      throw new Error(`Duplicate recipe slug "${parsed.slug}" in ${file}`);
    }
    seenSlugs.add(parsed.slug);
    recipes.push(parsed);
  }

  return recipes.sort((a, b) => b.date_added.localeCompare(a.date_added));
}

export function buildRecipeIndexEntry(recipe: Recipe): RecipeIndexEntry {
  const allIngredients: string[] = [];
  const matchSet = new Set<string>();
  const searchChunks: string[] = [
    recipe.title,
    recipe.summary,
    ...recipe.classification.course,
    ...recipe.classification.proteins,
    ...recipe.classification.key_ingredients,
    ...recipe.classification.equipment,
    ...recipe.classification.methods,
    ...recipe.classification.flavor_profile,
    ...recipe.classification.dietary,
  ];

  let ingredientCount = 0;
  let wasteNothingCount = 0;

  for (const part of recipe.parts) {
    searchChunks.push(part.title);
    for (const ing of part.ingredients) {
      ingredientCount += 1;
      allIngredients.push(ing.raw);
      searchChunks.push(ing.raw, ing.item, ing.note ?? '');

      if (!ing.from_part && !PANTRY_IGNORE_FROM_PART.test(ing.item)) {
        matchSet.add(ing.item);
      }
    }
    for (const step of part.instructions) {
      searchChunks.push(step.text);
    }
    if (part.waste_nothing) {
      wasteNothingCount += part.waste_nothing.items.length;
      searchChunks.push(part.waste_nothing.header);
      for (const item of part.waste_nothing.items) {
        searchChunks.push(item.leftover, item.target_title ?? '', item.action);
      }
    }
  }

  if (recipe.plating) {
    searchChunks.push(recipe.plating.center);
    for (const side of recipe.plating.sides) {
      searchChunks.push(side.position, side.item);
    }
  }

  if (recipe.things_to_try_next_time) {
    for (const note of recipe.things_to_try_next_time.notes) {
      searchChunks.push(note.category, note.note);
    }
  }

  if (recipe.footnotes) {
    searchChunks.push(recipe.footnotes.title);
    for (const fn of recipe.footnotes.notes) {
      searchChunks.push(fn.label, fn.text);
    }
  }

  return {
    slug: recipe.slug,
    title: recipe.title,
    summary: recipe.summary,
    date_added: recipe.date_added,
    updated_at: recipe.updated_at,
    classification: recipe.classification,
    ingredient_count: ingredientCount,
    part_count: recipe.parts.length,
    waste_nothing_count: wasteNothingCount,
    all_ingredients: allIngredients,
    match_ingredients: Array.from(matchSet),
    search_text: searchChunks.join(' ').replace(/\s+/g, ' ').trim().toLowerCase(),
  };
}

export function buildWasteNothingBridges(recipes: Recipe[]): WasteNothingBridgeEntry[] {
  const bridges: WasteNothingBridgeEntry[] = [];

  for (const recipe of recipes) {
    for (const part of recipe.parts) {
      if (!part.waste_nothing) continue;
      for (const item of part.waste_nothing.items) {
        bridges.push({
          recipe_slug: recipe.slug,
          recipe_title: recipe.title,
          source_part: part.part,
          source_part_title: part.title,
          header: part.waste_nothing.header,
          leftover: item.leftover,
          feeds_part: item.feeds_part,
          target_title: item.target_title,
          action: item.action,
          reusable_in_recipes: item.reusable_in_recipes ?? [],
        });
      }
    }
  }

  return bridges;
}

export function collectFacetCounts(entries: RecipeIndexEntry[]) {
  const countMap = (extractor: (e: RecipeIndexEntry) => string[]) => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      for (const val of new Set(extractor(entry))) {
        counts.set(val, (counts.get(val) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  };

  return {
    course: countMap((e) => e.classification.course),
    proteins: countMap((e) => e.classification.proteins),
    key_ingredients: countMap((e) => e.classification.key_ingredients),
    equipment: countMap((e) => e.classification.equipment),
    methods: countMap((e) => e.classification.methods),
    flavor_profile: countMap((e) => e.classification.flavor_profile),
    dietary: countMap((e) => e.classification.dietary),
    difficulty: countMap((e) => [e.classification.difficulty]),
  };
}
