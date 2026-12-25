import { useEffect, useMemo, useState } from 'react';
import { Camera, CheckCircle2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import type { RecipeIndexEntry } from '../lib/recipe-schema';

interface Props {
  recipes: RecipeIndexEntry[];
  allKnownIngredients: string[];
}

const BASIC_STAPLES = ['kosher salt', 'fine sea salt', 'black pepper', 'water', 'butter'];

const SYNONYM_GROUPS: string[][] = [
  ['heavy whipping cream', 'heavy cream', 'whipping cream'],
  ['cabernet sauvignon', 'red wine', 'cabernet'],
  ['eye of round', 'beef roast', 'lean beef'],
  ['ribeye steaks', 'ribeye', 'steak'],
  ['kosher salt', 'sea salt', 'fine sea salt', 'salt'],
  ['fresh minced garlic', 'garlic', 'minced garlic'],
  ['sliced onions', 'onion', 'onions'],
  ['sliced mushrooms', 'mushrooms', 'cremini', 'button mushrooms'],
  ['kikkoman original teriyaki marinade & sauce', 'teriyaki sauce', 'teriyaki'],
  ['less sodium soy sauce', 'soy sauce', 'tamari'],
  ['lea & perrins worcestershire sauce', 'worcestershire sauce', 'worcestershire'],
  ['mizkan natural rice vinegar', 'rice vinegar', 'vinegar'],
];

const SWAP_HINTS: Record<string, string> = {
  'cabernet sauvignon': 'Sub any dry red wine or beef broth + splash of vinegar',
  'heavy whipping cream': 'Sub half-and-half + extra butter, or sour cream off-heat',
  'mizkan natural rice vinegar': 'Sub apple cider vinegar or white wine vinegar',
  'spiced rum': 'Sub dark rum + pinch of cinnamon/nutmeg',
  'whiskey': 'Sub bourbon, brandy, or extra beef stock',
  'ground mustard': 'Sub 1 tsp Dijon mustard per 1/3 tsp ground',
};

function normalize(str: string): string {
  return str
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9\s/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getSwapHint(ingredient: string): string | null {
  const norm = normalize(ingredient);
  for (const [key, hint] of Object.entries(SWAP_HINTS)) {
    if (norm.includes(key) || key.includes(norm)) return hint;
  }
  return null;
}

function ingredientMatches(pantryItems: string[], recipeIngredient: string): boolean {
  const target = normalize(recipeIngredient);
  if (!target) return false;

  const targetSynonyms = new Set<string>([target]);
  for (const group of SYNONYM_GROUPS) {
    if (group.some((g) => target.includes(g) || g.includes(target))) {
      for (const g of group) targetSynonyms.add(g);
    }
  }

  return pantryItems.some((item) => {
    const token = normalize(item);
    if (!token) return false;
    for (const syn of targetSynonyms) {
      if (syn.includes(token) || token.includes(syn)) return true;
    }
    return false;
  });
}

async function resizeImageToDataUrl(file: File, maxDim = 1024): Promise<string> {
  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = imgUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.round(img.width * scale);
    const height = Math.round(img.height * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

export default function PantryMatcher({ recipes, allKnownIngredients }: Props) {
  const [inputValue, setInputValue] = useState('');
  const [onHand, setOnHand] = useState<string[]>([]);
  const [assumeStaples, setAssumeStaples] = useState(true);

  // Local Vision LLM state
  const [showVision, setShowVision] = useState(false);
  const [endpoint, setEndpoint] = useState('http://127.0.0.1:11434/v1/chat/completions');
  const [modelName, setModelName] = useState('qwen2.5vl:7b');
  const [fridgeFile, setFridgeFile] = useState<File | null>(null);
  const [spiceFile, setSpiceFile] = useState<File | null>(null);
  const [sauceFile, setSauceFile] = useState<File | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanStatus, setScanStatus] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('openkitchen:onhand');
      if (saved) setOnHand(JSON.parse(saved));
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('openkitchen:onhand', JSON.stringify(onHand));
    } catch {
      // ignore storage errors
    }
  }, [onHand]);

  const addItems = (rawText: string) => {
    const items = rawText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (items.length === 0) return;

    setOnHand((prev) => {
      const existingLower = new Set(prev.map((x) => x.toLowerCase()));
      const next = [...prev];
      for (const item of items) {
        if (!existingLower.has(item.toLowerCase())) {
          existingLower.add(item.toLowerCase());
          next.push(item);
        }
      }
      return next;
    });
    setInputValue('');
  };

  const removeItem = (item: string) => {
    setOnHand((prev) => prev.filter((x) => x !== item));
  };

  const effectivePantry = useMemo(() => {
    if (!assumeStaples) return onHand;
    return [...onHand, ...BASIC_STAPLES];
  }, [onHand, assumeStaples]);

  const ranked = useMemo(() => {
    return recipes
      .map((recipe) => {
        const required = recipe.match_ingredients;
        const matched: string[] = [];
        const missing: string[] = [];

        for (const ing of required) {
          if (ingredientMatches(effectivePantry, ing)) {
            matched.push(ing);
          } else {
            missing.push(ing);
          }
        }

        const total = required.length || 1;
        const percent = Math.round((matched.length / total) * 100);
        return {
          recipe,
          matched,
          missing,
          total,
          percent,
        };
      })
      .sort((a, b) => b.percent - a.percent || a.missing.length - b.missing.length);
  }, [recipes, effectivePantry]);

  const readyToCook = ranked.filter((r) => r.missing.length === 0 && onHand.length > 0);
  const almostThere = ranked.filter(
    (r) => r.missing.length > 0 && r.missing.length <= 3 && r.matched.length > 0,
  );
  const partialMatches = ranked.filter(
    (r) => (r.missing.length > 3 || r.matched.length === 0) && !(r.missing.length === 0 && onHand.length > 0),
  );

  const runLocalVisionScan = async () => {
    const files: { label: string; file: File }[] = [];
    if (fridgeFile) files.push({ label: 'Fridge', file: fridgeFile });
    if (spiceFile) files.push({ label: 'Spice Pantry', file: spiceFile });
    if (sauceFile) files.push({ label: 'Sauce Pantry', file: sauceFile });

    if (files.length === 0) {
      setScanError('Select at least one photo (Fridge, Spice Pantry, or Sauce Pantry).');
      return;
    }

    setScanning(true);
    setScanError(null);
    setScanStatus('Resizing photos locally and querying your local Vision LLM...');

    try {
      const contentParts: Array<
        { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
      > = [
        {
          type: 'text',
          text:
            'Identify every visible food ingredient, cut of meat, produce item, spice, herb, condiment, bottle, or cooking sauce in these kitchen photos (' +
            files.map((f) => f.label).join(', ') +
            '). Reply ONLY with a JSON object in the form {"ingredients": ["item 1", "item 2"]}. Use short, clear ingredient names.',
        },
      ];

      for (const entry of files) {
        const dataUrl = await resizeImageToDataUrl(entry.file);
        contentParts.push({ type: 'image_url', image_url: { url: dataUrl } });
      }

      const response = await fetch(endpoint.trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: modelName.trim(),
          messages: [{ role: 'user', content: contentParts }],
          temperature: 0.1,
        }),
      });

      if (!response.ok) {
        throw new Error(`Local endpoint returned HTTP ${response.status}`);
      }

      const data = await response.json();
      const rawReply: string = data?.choices?.[0]?.message?.content ?? '';
      const jsonMatch = rawReply.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('Could not parse JSON ingredient list from model output.');
      }

      const parsed = JSON.parse(jsonMatch[0]);
      const detected: string[] = Array.isArray(parsed?.ingredients)
        ? parsed.ingredients.map((s: unknown) => String(s).trim()).filter(Boolean)
        : [];

      if (detected.length === 0) {
        setScanStatus('No ingredients detected. Try a clearer photo or add items manually.');
      } else {
        addItems(detected.join(', '));
        setScanStatus(`Added ${detected.length} detected item(s) to your on-hand list.`);
      }
    } catch (err) {
      setScanError(
        err instanceof Error
          ? `${err.message}. Ensure your local Vision LLM (e.g., Ollama) is running with CORS enabled for this origin.`
          : 'Vision scan failed.',
      );
      setScanStatus(null);
    } finally {
      setScanning(false);
    }
  };

  const renderMatchCard = (entry: (typeof ranked)[number]) => (
    <article
      key={entry.recipe.slug}
      className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
            <a href={`/recipes/${entry.recipe.slug}`} className="hover:text-amber-700 hover:underline dark:hover:text-amber-400">
              {entry.recipe.title}
            </a>
          </h3>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{entry.recipe.summary}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
            entry.missing.length === 0
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
          }`}
        >
          {entry.percent}% match ({entry.matched.length}/{entry.total})
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
        <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/30">
          <p className="font-semibold text-emerald-900 dark:text-emerald-300">
            Have ({entry.matched.length})
          </p>
          <p className="mt-1 text-emerald-800 dark:text-emerald-200">
            {entry.matched.length > 0 ? entry.matched.join(', ') : 'None matched yet'}
          </p>
        </div>
        <div className="rounded-xl bg-stone-100 p-3 dark:bg-stone-800/70">
          <p className="font-semibold text-stone-800 dark:text-stone-200">
            Missing ({entry.missing.length})
          </p>
          {entry.missing.length > 0 ? (
            <ul className="mt-1 space-y-1 text-stone-600 dark:text-stone-300">
              {entry.missing.map((m) => {
                const swap = getSwapHint(m);
                return (
                  <li key={m}>
                    <span>{m}</span>
                    {swap && (
                      <span className="ml-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                        ({swap})
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-1 text-stone-600 dark:text-stone-300">
              Nothing missing — ready to cook!
            </p>
          )}
        </div>
      </div>
    </article>
  );

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
          What's On Hand
        </h1>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          List what's in your fridge or pantry (or optionally scan photos with a local Vision LLM) to find recipes that fit.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            addItems(inputValue);
          }}
          className="mt-4 flex flex-col gap-2 sm:flex-row"
        >
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Add ingredients (comma-separated, e.g. ribeye, mushrooms, whiskey, garlic)..."
            className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700"
          >
            <Plus className="h-4 w-4" />
            Add
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-600 dark:text-stone-300">
            <input
              type="checkbox"
              checked={assumeStaples}
              onChange={(e) => setAssumeStaples(e.target.checked)}
              className="rounded border-stone-300 accent-amber-600"
            />
            Assume basic staples on hand (salt, black pepper, butter, water)
          </label>
          {onHand.length > 0 && (
            <button
              type="button"
              onClick={() => setOnHand([])}
              className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear all ({onHand.length})
            </button>
          )}
        </div>

        {/* Active On-Hand Chips */}
        {onHand.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {onHand.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-3 py-1 text-xs font-medium text-white dark:bg-stone-100 dark:text-stone-900"
              >
                {item}
                <button
                  type="button"
                  onClick={() => removeItem(item)}
                  aria-label={`Remove ${item}`}
                  className="opacity-70 hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Quick-Add Known Ingredients */}
        <div className="mt-4 border-t border-stone-100 pt-4 dark:border-stone-800">
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Quick-add from recipe catalog
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {allKnownIngredients.map((ing) => {
              const added = onHand.some((x) => x.toLowerCase() === ing.toLowerCase());
              return (
                <button
                  key={ing}
                  type="button"
                  onClick={() => (added ? removeItem(ing) : addItems(ing))}
                  className={`rounded-full border px-2.5 py-1 text-xs transition ${
                    added
                      ? 'border-amber-600 bg-amber-50 text-amber-800 dark:border-amber-500 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-950 dark:text-stone-300 dark:hover:bg-stone-800'
                  }`}
                >
                  {added ? '✓ ' : '+ '}
                  {ing}
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Local Vision LLM Scanner */}
        <div className="mt-5 rounded-xl border border-stone-200 bg-stone-50 dark:border-stone-800 dark:bg-stone-950">
          <button
            type="button"
            onClick={() => setShowVision((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-stone-800 dark:text-stone-200"
          >
            <span className="inline-flex items-center gap-2">
              <Camera className="h-4 w-4 text-amber-600" />
              Optional: Scan Fridge, Spice Pantry &amp; Sauce Pantry via Local Vision LLM
            </span>
            <span className="text-stone-400">{showVision ? 'Hide' : 'Expand'}</span>
          </button>

          {showVision && (
            <div className="space-y-4 border-t border-stone-200 p-4 text-xs dark:border-stone-800">
              <p className="text-stone-600 dark:text-stone-400">
                Photos are resized in your browser and sent directly to your own local OpenAI-compatible or Ollama Vision endpoint. Nothing is uploaded to Cloudflare or any external server.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-stone-700 dark:text-stone-300">
                    Local Vision Endpoint
                  </label>
                  <input
                    type="url"
                    value={endpoint}
                    onChange={(e) => setEndpoint(e.target.value)}
                    className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-stone-700 dark:text-stone-300">
                    Vision Model
                  </label>
                  <input
                    type="text"
                    value={modelName}
                    onChange={(e) => setModelName(e.target.value)}
                    className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  { label: 'Fridge Photo', file: fridgeFile, setFile: setFridgeFile },
                  { label: 'Spice Pantry Photo', file: spiceFile, setFile: setSpiceFile },
                  { label: 'Sauce Pantry Photo', file: sauceFile, setFile: setSauceFile },
                ].map((slot) => (
                  <label
                    key={slot.label}
                    className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 bg-white p-3 text-center hover:border-amber-500 dark:border-stone-700 dark:bg-stone-900"
                  >
                    <span className="font-semibold text-stone-800 dark:text-stone-200">{slot.label}</span>
                    <span className="mt-1 truncate max-w-full text-[11px] text-stone-500">
                      {slot.file ? slot.file.name : 'Choose image (optional)'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="sr-only"
                      onChange={(e) => slot.setFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={scanning}
                  onClick={runLocalVisionScan}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 py-2 font-semibold text-white hover:bg-stone-800 disabled:opacity-50 dark:bg-stone-100 dark:text-stone-900"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {scanning ? 'Scanning locally...' : 'Detect Ingredients'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setScanError(null);
                    setScanStatus('Testing local Vision LLM connection...');
                    try {
                      const modelsUrl = endpoint.replace(/\/chat\/completions\/?$/, '/models');
                      const r = await fetch(modelsUrl);
                      if (!r.ok) throw new Error(`HTTP ${r.status}`);
                      setScanStatus('Connected to local endpoint!');
                    } catch (err) {
                      setScanStatus(null);
                      setScanError(
                        `Connection failed (${err instanceof Error ? err.message : 'CORS/offline'}). Start Ollama with: OLLAMA_ORIGINS="https://openkitchen.todd0042.dev" ollama serve`,
                      );
                    }
                  }}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-2 font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                >
                  Test Connection
                </button>
                {scanStatus && <span className="text-emerald-700 dark:text-emerald-400">{scanStatus}</span>}
                {scanError && <span className="text-rose-600 dark:text-rose-400">{scanError}</span>}
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Tip for Ollama from <code>openkitchen.todd0042.dev</code>: run{' '}
                <code>OLLAMA_ORIGINS=&quot;https://openkitchen.todd0042.dev&quot; ollama serve</code> so your browser can reach <code>127.0.0.1:11434</code>.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Matched Results */}
      {readyToCook.length > 0 && (
        <section className="space-y-3">
          <h2 className="inline-flex items-center gap-2 text-lg font-bold text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5" />
            Ready to Cook ({readyToCook.length})
          </h2>
          <div className="space-y-3">{readyToCook.map(renderMatchCard)}</div>
        </section>
      )}

      {almostThere.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-amber-800 dark:text-amber-300">
            Almost There — Missing 1–3 Items ({almostThere.length})
          </h2>
          <div className="space-y-3">{almostThere.map(renderMatchCard)}</div>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-stone-800 dark:text-stone-200">
          {onHand.length === 0 ? `All Recipes (${partialMatches.length})` : `Other Matches (${partialMatches.length})`}
        </h2>
        <div className="space-y-3">{partialMatches.map(renderMatchCard)}</div>
      </section>
    </div>
  );
}
