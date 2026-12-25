import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Filter,
  LayoutGrid,
  Recycle,
  Search,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import type { Recipe, RecipeIndexEntry } from '../lib/recipe-schema';

function toClientIndexEntry(recipe: Recipe, source: 'community' | 'local'): RecipeIndexEntry {
  const allIngredients: string[] = [];
  const matchSet = new Set<string>();
  let wasteNothingCount = 0;
  const searchChunks: string[] = [
    recipe.title,
    recipe.summary,
    ...recipe.classification.course,
    ...recipe.classification.proteins,
    ...recipe.classification.key_ingredients,
    ...recipe.classification.equipment,
    ...recipe.classification.methods,
    ...recipe.classification.flavor_profile,
  ];
  for (const part of recipe.parts) {
    searchChunks.push(part.title);
    for (const ing of part.ingredients) {
      allIngredients.push(ing.raw);
      searchChunks.push(ing.raw, ing.item);
      if (!ing.from_part) matchSet.add(ing.item);
    }
    for (const step of part.instructions) searchChunks.push(step.text);
    if (part.waste_nothing) wasteNothingCount += part.waste_nothing.items.length;
  }
  return {
    slug: recipe.slug,
    title: recipe.title,
    summary: recipe.summary,
    date_added: recipe.date_added,
    updated_at: recipe.updated_at,
    source,
    classification: recipe.classification,
    ingredient_count: allIngredients.length,
    part_count: recipe.parts.length,
    waste_nothing_count: wasteNothingCount,
    all_ingredients: allIngredients,
    match_ingredients: Array.from(matchSet),
    search_text: searchChunks.join(' ').toLowerCase(),
  };
}

function getRecipeHref(recipe: RecipeIndexEntry): string {
  if (recipe.source === 'community' || recipe.source === 'local') {
    return `/community-recipe?slug=${encodeURIComponent(recipe.slug)}`;
  }
  return `/recipes/${recipe.slug}`;
}

interface FacetItem {
  value: string;
  count: number;
}

interface Facets {
  course: FacetItem[];
  proteins: FacetItem[];
  key_ingredients: FacetItem[];
  equipment: FacetItem[];
  methods: FacetItem[];
  flavor_profile: FacetItem[];
  dietary: FacetItem[];
  difficulty: FacetItem[];
}

interface Props {
  recipes: RecipeIndexEntry[];
  facets: Facets;
}

type SortKey =
  | 'relevance'
  | 'date_desc'
  | 'date_asc'
  | 'title_asc'
  | 'title_desc'
  | 'ingredients_asc'
  | 'ingredients_desc'
  | 'active_asc'
  | 'total_asc'
  | 'difficulty_asc'
  | 'difficulty_desc';

type ViewMode = 'grid' | 'table';
type FacetLogic = 'all' | 'any';

const DIFFICULTY_RANK: Record<string, number> = {
  Easy: 1,
  Intermediate: 2,
  Project: 3,
};

function toggleInList(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function matchesFacet(
  recipeValues: string[],
  selected: string[],
  logic: FacetLogic,
): boolean {
  if (selected.length === 0) return true;
  if (logic === 'all') {
    return selected.every((val) => recipeValues.includes(val));
  }
  return selected.some((val) => recipeValues.includes(val));
}

export default function RecipeExplorer({ recipes, facets }: Props) {
  const [extraRecipes, setExtraRecipes] = useState<RecipeIndexEntry[]>([]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('date_desc');
  const [view, setView] = useState<ViewMode>('grid');
  const [logic, setLogic] = useState<FacetLogic>('all');
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  const [course, setCourse] = useState<string[]>([]);
  const [proteins, setProteins] = useState<string[]>([]);
  const [includeIngredients, setIncludeIngredients] = useState<string[]>([]);
  const [excludeIngredients, setExcludeIngredients] = useState<string[]>([]);
  const [equipment, setEquipment] = useState<string[]>([]);
  const [methods, setMethods] = useState<string[]>([]);
  const [flavor, setFlavor] = useState<string[]>([]);
  const [dietary, setDietary] = useState<string[]>([]);
  const [difficulty, setDifficulty] = useState<string[]>([]);
  const [onlyMultiPart, setOnlyMultiPart] = useState(false);
  const [onlyWasteNothing, setOnlyWasteNothing] = useState(false);
  const [onlyExperimentNotes, setOnlyExperimentNotes] = useState(false);
  const [timeBucket, setTimeBucket] = useState<string>('any');

  // Load community-submitted recipes from D1 API + localStorage
  useEffect(() => {
    const loadExtra = async () => {
      const merged = new Map<string, RecipeIndexEntry>();
      const staticSlugs = new Set(recipes.map((r) => r.slug));

      try {
        const res = await fetch('/api/recipes');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            for (const r of data as Recipe[]) {
              if (!staticSlugs.has(r.slug)) {
                merged.set(r.slug, toClientIndexEntry(r, 'community'));
              }
            }
          }
        }
      } catch {
        // Static-only mode
      }

      try {
        const localRaw = localStorage.getItem('openkitchen:submitted-recipes');
        if (localRaw) {
          const list = JSON.parse(localRaw) as Recipe[];
          for (const r of list) {
            if (!staticSlugs.has(r.slug) && !merged.has(r.slug)) {
              merged.set(r.slug, toClientIndexEntry(r, 'local'));
            }
          }
        }
      } catch {
        // ignore
      }

      setExtraRecipes(Array.from(merged.values()));
    };

    loadExtra();
  }, [recipes]);

  const allRecipes = useMemo(() => [...recipes, ...extraRecipes], [recipes, extraRecipes]);

  // Hydrate initial state from URL query params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const parseList = (key: string) => {
      const val = params.get(key);
      return val ? val.split(',').filter(Boolean) : [];
    };

    const q = params.get('q') ?? '';
    setQuery(q);
    if (params.get('sort')) setSort(params.get('sort') as SortKey);
    else if (q) setSort('relevance');
    if (params.get('view') === 'table') setView('table');
    if (params.get('logic') === 'any') setLogic('any');

    setCourse(parseList('course'));
    setProteins(parseList('protein'));
    setIncludeIngredients(parseList('include'));
    setExcludeIngredients(parseList('exclude'));
    setEquipment(parseList('equipment'));
    setMethods(parseList('method'));
    setFlavor(parseList('flavor'));
    setDietary(parseList('dietary'));
    setDifficulty(parseList('difficulty'));
    setOnlyMultiPart(params.get('multipart') === '1');
    setOnlyWasteNothing(params.get('wastenothing') === '1');
    setOnlyExperimentNotes(params.get('notes') === '1');
    if (params.get('time')) setTimeBucket(params.get('time') ?? 'any');
  }, []);

  // Sync state back to URL cleanly
  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (sort !== 'date_desc') params.set('sort', sort);
    if (view !== 'grid') params.set('view', view);
    if (logic !== 'all') params.set('logic', logic);

    if (course.length) params.set('course', course.join(','));
    if (proteins.length) params.set('protein', proteins.join(','));
    if (includeIngredients.length) params.set('include', includeIngredients.join(','));
    if (excludeIngredients.length) params.set('exclude', excludeIngredients.join(','));
    if (equipment.length) params.set('equipment', equipment.join(','));
    if (methods.length) params.set('method', methods.join(','));
    if (flavor.length) params.set('flavor', flavor.join(','));
    if (dietary.length) params.set('dietary', dietary.join(','));
    if (difficulty.length) params.set('difficulty', difficulty.join(','));
    if (onlyMultiPart) params.set('multipart', '1');
    if (onlyWasteNothing) params.set('wastenothing', '1');
    if (onlyExperimentNotes) params.set('notes', '1');
    if (timeBucket !== 'any') params.set('time', timeBucket);

    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [
    query,
    sort,
    view,
    logic,
    course,
    proteins,
    includeIngredients,
    excludeIngredients,
    equipment,
    methods,
    flavor,
    dietary,
    difficulty,
    onlyMultiPart,
    onlyWasteNothing,
    onlyExperimentNotes,
    timeBucket,
  ]);

  const activeFilterCount =
    course.length +
    proteins.length +
    includeIngredients.length +
    excludeIngredients.length +
    equipment.length +
    methods.length +
    flavor.length +
    dietary.length +
    difficulty.length +
    (onlyMultiPart ? 1 : 0) +
    (onlyWasteNothing ? 1 : 0) +
    (onlyExperimentNotes ? 1 : 0) +
    (timeBucket !== 'any' ? 1 : 0);

  const resetAll = () => {
    setQuery('');
    setCourse([]);
    setProteins([]);
    setIncludeIngredients([]);
    setExcludeIngredients([]);
    setEquipment([]);
    setMethods([]);
    setFlavor([]);
    setDietary([]);
    setDifficulty([]);
    setOnlyMultiPart(false);
    setOnlyWasteNothing(false);
    setOnlyExperimentNotes(false);
    setTimeBucket('any');
    setSort('date_desc');
  };

  const filteredAndSorted = useMemo(() => {
    const terms = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const scored = allRecipes
      .filter((r) => {
        if (terms.length > 0 && !terms.every((t) => r.search_text.includes(t))) {
          return false;
        }
        if (!matchesFacet(r.classification.course, course, logic)) return false;
        if (!matchesFacet(r.classification.proteins, proteins, logic)) return false;
        if (!matchesFacet(r.classification.key_ingredients, includeIngredients, logic)) return false;
        if (
          excludeIngredients.length > 0 &&
          excludeIngredients.some(
            (ex) =>
              r.classification.key_ingredients.includes(ex) ||
              r.search_text.includes(ex.toLowerCase()),
          )
        ) {
          return false;
        }
        if (!matchesFacet(r.classification.equipment, equipment, logic)) return false;
        if (!matchesFacet(r.classification.methods, methods, logic)) return false;
        if (!matchesFacet(r.classification.flavor_profile, flavor, logic)) return false;
        if (!matchesFacet(r.classification.dietary, dietary, logic)) return false;
        if (difficulty.length > 0 && !difficulty.includes(r.classification.difficulty)) {
          return false;
        }
        if (onlyMultiPart && !r.classification.multi_part) return false;
        if (onlyWasteNothing && r.waste_nothing_count === 0) return false;
        if (onlyExperimentNotes && !r.classification.has_experiment_notes) return false;

        if (timeBucket !== 'any') {
          const mins = r.classification.total_minutes ?? r.classification.active_minutes;
          if (mins === undefined) return false;
          if (timeBucket === 'under30' && mins > 30) return false;
          if (timeBucket === '30to60' && (mins < 30 || mins > 60)) return false;
          if (timeBucket === '60to120' && (mins <= 60 || mins > 120)) return false;
          if (timeBucket === 'over120' && mins <= 120) return false;
        }
        return true;
      })
      .map((r) => {
        let relevance = 0;
        if (terms.length > 0) {
          const titleLower = r.title.toLowerCase();
          for (const term of terms) {
            if (titleLower.includes(term)) relevance += 5;
            if (r.classification.key_ingredients.some((i) => i.toLowerCase().includes(term))) {
              relevance += 3;
            }
            relevance += 1;
          }
        }
        return { recipe: r, relevance };
      });

    scored.sort((a, b) => {
      const ra = a.recipe;
      const rb = b.recipe;
      switch (sort) {
        case 'relevance':
          if (b.relevance !== a.relevance) return b.relevance - a.relevance;
          return rb.date_added.localeCompare(ra.date_added);
        case 'date_desc':
          return rb.date_added.localeCompare(ra.date_added);
        case 'date_asc':
          return ra.date_added.localeCompare(rb.date_added);
        case 'title_asc':
          return ra.title.localeCompare(rb.title);
        case 'title_desc':
          return rb.title.localeCompare(ra.title);
        case 'ingredients_asc':
          return ra.ingredient_count - rb.ingredient_count;
        case 'ingredients_desc':
          return rb.ingredient_count - ra.ingredient_count;
        case 'active_asc':
          return (
            (ra.classification.active_minutes ?? Number.MAX_SAFE_INTEGER) -
            (rb.classification.active_minutes ?? Number.MAX_SAFE_INTEGER)
          );
        case 'total_asc':
          return (
            (ra.classification.total_minutes ?? Number.MAX_SAFE_INTEGER) -
            (rb.classification.total_minutes ?? Number.MAX_SAFE_INTEGER)
          );
        case 'difficulty_asc':
          return (
            (DIFFICULTY_RANK[ra.classification.difficulty] ?? 99) -
            (DIFFICULTY_RANK[rb.classification.difficulty] ?? 99)
          );
        case 'difficulty_desc':
          return (
            (DIFFICULTY_RANK[rb.classification.difficulty] ?? 0) -
            (DIFFICULTY_RANK[ra.classification.difficulty] ?? 0)
          );
      }
    });

    return scored.map((s) => s.recipe);
  }, [
    allRecipes,
    query,
    sort,
    logic,
    course,
    proteins,
    includeIngredients,
    excludeIngredients,
    equipment,
    methods,
    flavor,
    dietary,
    difficulty,
    onlyMultiPart,
    onlyWasteNothing,
    onlyExperimentNotes,
    timeBucket,
  ]);

  const toggleColumnSort = (ascKey: SortKey, descKey: SortKey) => {
    setSort((prev) => (prev === ascKey ? descKey : ascKey));
  };

  const renderSortIcon = (ascKey: SortKey, descKey: SortKey) => {
    if (sort === ascKey) return <ArrowUp className="h-3.5 w-3.5" />;
    if (sort === descKey) return <ArrowDown className="h-3.5 w-3.5" />;
    return <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />;
  };

  const FacetSection = ({
    label,
    items,
    selected,
    onToggle,
  }: {
    label: string;
    items: FacetItem[];
    selected: string[];
    onToggle: (val: string) => void;
  }) => {
    if (items.length === 0) return null;
    return (
      <details open className="group border-b border-stone-200 pb-3 dark:border-stone-800">
        <summary className="flex cursor-pointer list-none items-center justify-between py-1.5 text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300">
          <span>{label}</span>
          <span className="text-[11px] font-normal text-stone-400">
            {selected.length > 0 ? `${selected.length} active` : items.length}
          </span>
        </summary>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {items.map((item) => {
            const active = selected.includes(item.value);
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => onToggle(item.value)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition ${
                  active
                    ? 'border-amber-600 bg-amber-600 text-white dark:border-amber-500 dark:bg-amber-500 dark:text-stone-950'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800'
                }`}
              >
                <span>{item.value}</span>
                <span className={`text-[10px] ${active ? 'opacity-85' : 'text-stone-400'}`}>
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      </details>
    );
  };

  const sidebarContent = (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">Filters</h2>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={resetAll}
            className="text-xs font-medium text-amber-700 hover:underline dark:text-amber-400"
          >
            Reset ({activeFilterCount})
          </button>
        )}
      </div>

      <div className="flex items-center justify-between rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs dark:border-stone-800 dark:bg-stone-900">
        <span className="text-stone-600 dark:text-stone-300">Multi-select match</span>
        <div className="inline-flex rounded-md border border-stone-200 p-0.5 dark:border-stone-700">
          <button
            type="button"
            onClick={() => setLogic('all')}
            className={`rounded px-2 py-0.5 font-medium ${
              logic === 'all'
                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                : 'text-stone-500'
            }`}
          >
            ALL
          </button>
          <button
            type="button"
            onClick={() => setLogic('any')}
            className={`rounded px-2 py-0.5 font-medium ${
              logic === 'any'
                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                : 'text-stone-500'
            }`}
          >
            ANY
          </button>
        </div>
      </div>

      <div className="space-y-2 border-b border-stone-200 pb-3 dark:border-stone-800">
        <p className="text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300">
          Highlights
        </p>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-700 dark:text-stone-300">
          <input
            type="checkbox"
            checked={onlyMultiPart}
            onChange={(e) => setOnlyMultiPart(e.target.checked)}
            className="rounded border-stone-300 accent-amber-600"
          />
          Multi-part meals
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-700 dark:text-stone-300">
          <input
            type="checkbox"
            checked={onlyWasteNothing}
            onChange={(e) => setOnlyWasteNothing(e.target.checked)}
            className="rounded border-stone-300 accent-emerald-600"
          />
          Has "Waste Nothing" bridge
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-700 dark:text-stone-300">
          <input
            type="checkbox"
            checked={onlyExperimentNotes}
            onChange={(e) => setOnlyExperimentNotes(e.target.checked)}
            className="rounded border-stone-300 accent-amber-600"
          />
          Has "Next Time" notes
        </label>
      </div>

      <FacetSection
        label="Course"
        items={facets.course}
        selected={course}
        onToggle={(v) => setCourse((p) => toggleInList(p, v))}
      />
      <FacetSection
        label="Proteins"
        items={facets.proteins}
        selected={proteins}
        onToggle={(v) => setProteins((p) => toggleInList(p, v))}
      />
      <FacetSection
        label="Include Ingredients"
        items={facets.key_ingredients}
        selected={includeIngredients}
        onToggle={(v) => setIncludeIngredients((p) => toggleInList(p, v))}
      />
      <FacetSection
        label="Exclude Ingredients"
        items={facets.key_ingredients}
        selected={excludeIngredients}
        onToggle={(v) => setExcludeIngredients((p) => toggleInList(p, v))}
      />
      <FacetSection
        label="Equipment"
        items={facets.equipment}
        selected={equipment}
        onToggle={(v) => setEquipment((p) => toggleInList(p, v))}
      />
      <FacetSection
        label="Methods"
        items={facets.methods}
        selected={methods}
        onToggle={(v) => setMethods((p) => toggleInList(p, v))}
      />
      <FacetSection
        label="Flavor Profile"
        items={facets.flavor_profile}
        selected={flavor}
        onToggle={(v) => setFlavor((p) => toggleInList(p, v))}
      />
      <FacetSection
        label="Dietary"
        items={facets.dietary}
        selected={dietary}
        onToggle={(v) => setDietary((p) => toggleInList(p, v))}
      />
      <FacetSection
        label="Difficulty"
        items={facets.difficulty}
        selected={difficulty}
        onToggle={(v) => setDifficulty((p) => toggleInList(p, v))}
      />

      <div className="space-y-1.5">
        <label
          htmlFor="time-bucket"
          className="block text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300"
        >
          Total Time
        </label>
        <select
          id="time-bucket"
          value={timeBucket}
          onChange={(e) => setTimeBucket(e.target.value)}
          className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-800 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200"
        >
          <option value="any">Any duration</option>
          <option value="under30">30 min or less</option>
          <option value="30to60">30 – 60 min</option>
          <option value="60to120">1 – 2 hours</option>
          <option value="over120">Over 2 hours / Project</option>
        </select>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              Open Recipe Index
            </h1>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Public, zero-gatekeeping recipes. Search, filter by ingredients or equipment,{' '}
              <a href="/pantry" className="font-medium text-amber-700 underline dark:text-amber-400">
                match what's on hand
              </a>
              , or{' '}
              <a href="/submit" className="font-medium text-amber-700 underline dark:text-amber-400">
                submit an open recipe
              </a>
              .
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
            <span className="rounded-full bg-stone-100 px-3 py-1 font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-200">
              {filteredAndSorted.length} of {allRecipes.length} shown
            </span>
          </div>
        </div>

        {/* Search + Sort + View Controls */}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                const next = e.target.value;
                setQuery(next);
                if (next.trim() && sort === 'date_desc') setSort('relevance');
                if (!next.trim() && sort === 'relevance') setSort('date_desc');
              }}
              placeholder="Search titles, ingredients, cast iron, marinade, notes..."
              className="w-full rounded-xl border border-stone-200 bg-stone-50 py-2.5 pl-9 pr-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100 dark:focus:border-amber-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMobileFilters((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 lg:hidden dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
            >
              <Filter className="h-3.5 w-3.5" />
              Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
            </button>

            <label className="sr-only" htmlFor="sort-select">
              Sort recipes
            </label>
            <select
              id="sort-select"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-800 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
            >
              <option value="relevance">Sort: Relevance</option>
              <option value="date_desc">Sort: Newest first</option>
              <option value="date_asc">Sort: Oldest first</option>
              <option value="title_asc">Sort: Title (A–Z)</option>
              <option value="title_desc">Sort: Title (Z–A)</option>
              <option value="ingredients_asc">Sort: Fewest ingredients</option>
              <option value="ingredients_desc">Sort: Most ingredients</option>
              <option value="active_asc">Sort: Active time (shortest)</option>
              <option value="total_asc">Sort: Total time (shortest)</option>
              <option value="difficulty_asc">Sort: Difficulty (Easy → Project)</option>
              <option value="difficulty_desc">Sort: Difficulty (Project → Easy)</option>
            </select>

            <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-0.5 dark:border-stone-700 dark:bg-stone-950">
              <button
                type="button"
                onClick={() => setView('grid')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  view === 'grid'
                    ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-800 dark:text-stone-100'
                    : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
                aria-pressed={view === 'grid'}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Cards
              </button>
              <button
                type="button"
                onClick={() => setView('table')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  view === 'table'
                    ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-800 dark:text-stone-100'
                    : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
                aria-pressed={view === 'table'}
              >
                <Table2 className="h-3.5 w-3.5" />
                Table
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[270px_1fr]">
        {/* Desktop Sidebar */}
        <aside className="hidden rounded-2xl border border-stone-200 bg-white p-4 shadow-xs lg:block lg:self-start dark:border-stone-800 dark:bg-stone-900">
          {sidebarContent}
        </aside>

        {/* Mobile Filter Drawer */}
        {showMobileFilters && (
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm lg:hidden dark:border-stone-800 dark:bg-stone-900">
            <div className="mb-3 flex justify-end">
              <button
                type="button"
                onClick={() => setShowMobileFilters(false)}
                className="inline-flex items-center gap-1 text-xs text-stone-500"
              >
                <X className="h-4 w-4" /> Close
              </button>
            </div>
            {sidebarContent}
          </div>
        )}

        {/* Results */}
        <div className="min-w-0 space-y-4">
          {filteredAndSorted.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center dark:border-stone-700 dark:bg-stone-900">
              <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
                No recipes match those filters.
              </p>
              <button
                type="button"
                onClick={resetAll}
                className="mt-3 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
              >
                Reset all filters
              </button>
            </div>
          ) : view === 'grid' ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredAndSorted.map((recipe) => (
                <article
                  key={recipe.slug}
                  className="group flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 transition hover:border-stone-400 dark:border-stone-800 dark:bg-stone-900/70 dark:hover:border-stone-600"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-stone-600 dark:text-stone-400">
                      <span className="rounded-md border border-stone-200 px-2 py-0.5 dark:border-stone-800">
                        {recipe.classification.difficulty}
                      </span>
                      {recipe.classification.multi_part && (
                        <span className="rounded-md border border-stone-200 px-2 py-0.5 dark:border-stone-800">
                          {recipe.part_count} Parts
                        </span>
                      )}
                      {recipe.waste_nothing_count > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300/60 px-2 py-0.5 text-emerald-700 dark:border-emerald-800/70 dark:text-emerald-400">
                          <Recycle className="h-3 w-3" />
                          Waste Nothing
                        </span>
                      )}
                      {recipe.classification.has_experiment_notes && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-stone-200 px-2 py-0.5 dark:border-stone-800">
                          <Sparkles className="h-3 w-3" />
                          Next-Time Notes
                        </span>
                      )}
                    </div>

                    <h2 className="mt-3 text-lg font-bold leading-snug text-stone-900 group-hover:text-amber-700 dark:text-stone-100 dark:group-hover:text-amber-400">
                      <a href={getRecipeHref(recipe)} className="focus:outline-none">
                        {recipe.title}
                      </a>
                    </h2>

                    <p className="mt-2 line-clamp-3 text-sm text-stone-600 dark:text-stone-400">
                      {recipe.summary}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {recipe.classification.proteins.map((p) => (
                        <span
                          key={p}
                          className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-300"
                        >
                          {p}
                        </span>
                      ))}
                      {recipe.classification.equipment.slice(0, 3).map((eq) => (
                        <span
                          key={eq}
                          className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] text-stone-600 dark:bg-stone-800/80 dark:text-stone-400"
                        >
                          {eq}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3 text-xs text-stone-500 dark:border-stone-800 dark:text-stone-400">
                    <span>
                      {recipe.ingredient_count} ingredients · Added {recipe.date_added}
                    </span>
                    <a
                      href={getRecipeHref(recipe)}
                      className="font-semibold text-amber-700 hover:underline dark:text-amber-400"
                    >
                      Open recipe →
                    </a>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-xs dark:border-stone-800 dark:bg-stone-900">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50 text-stone-600 dark:border-stone-800 dark:bg-stone-950 dark:text-stone-300">
                    <th className="px-4 py-3 font-semibold" aria-sort={sort === 'title_asc' ? 'ascending' : sort === 'title_desc' ? 'descending' : 'none'}>
                      <button
                        type="button"
                        onClick={() => toggleColumnSort('title_asc', 'title_desc')}
                        className="inline-flex items-center gap-1 hover:text-stone-900 dark:hover:text-white"
                      >
                        Title {renderSortIcon('title_asc', 'title_desc')}
                      </button>
                    </th>
                    <th className="px-3 py-3 font-semibold">Course / Protein</th>
                    <th className="px-3 py-3 font-semibold">Equipment</th>
                    <th className="px-3 py-3 font-semibold" aria-sort={sort === 'ingredients_asc' ? 'ascending' : sort === 'ingredients_desc' ? 'descending' : 'none'}>
                      <button
                        type="button"
                        onClick={() => toggleColumnSort('ingredients_asc', 'ingredients_desc')}
                        className="inline-flex items-center gap-1 hover:text-stone-900 dark:hover:text-white"
                      >
                        Ingredients {renderSortIcon('ingredients_asc', 'ingredients_desc')}
                      </button>
                    </th>
                    <th className="px-3 py-3 font-semibold" aria-sort={sort === 'difficulty_asc' ? 'ascending' : sort === 'difficulty_desc' ? 'descending' : 'none'}>
                      <button
                        type="button"
                        onClick={() => toggleColumnSort('difficulty_asc', 'difficulty_desc')}
                        className="inline-flex items-center gap-1 hover:text-stone-900 dark:hover:text-white"
                      >
                        Difficulty {renderSortIcon('difficulty_asc', 'difficulty_desc')}
                      </button>
                    </th>
                    <th className="px-3 py-3 font-semibold" aria-sort={sort === 'date_asc' ? 'ascending' : sort === 'date_desc' ? 'descending' : 'none'}>
                      <button
                        type="button"
                        onClick={() => toggleColumnSort('date_desc', 'date_asc')}
                        className="inline-flex items-center gap-1 hover:text-stone-900 dark:hover:text-white"
                      >
                        Added {renderSortIcon('date_asc', 'date_desc')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {filteredAndSorted.map((recipe) => (
                    <tr key={recipe.slug} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                      <td className="px-4 py-3 font-semibold text-stone-900 dark:text-stone-100">
                        <a href={getRecipeHref(recipe)} className="hover:text-amber-700 hover:underline dark:hover:text-amber-400">
                          {recipe.title}
                        </a>
                      </td>
                      <td className="px-3 py-3 text-stone-600 dark:text-stone-300">
                        {[...recipe.classification.course, ...recipe.classification.proteins].join(', ')}
                      </td>
                      <td className="px-3 py-3 text-stone-600 dark:text-stone-300">
                        {recipe.classification.equipment.join(', ')}
                      </td>
                      <td className="px-3 py-3 text-stone-600 dark:text-stone-300">
                        {recipe.ingredient_count}
                      </td>
                      <td className="px-3 py-3 text-stone-600 dark:text-stone-300">
                        {recipe.classification.difficulty}
                      </td>
                      <td className="px-3 py-3 text-stone-500 dark:text-stone-400">
                        {recipe.date_added}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
