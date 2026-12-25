import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Sparkles } from 'lucide-react';
import { recipeSchema, type Recipe } from '../lib/recipe-schema';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'untitled-recipe';
}

function parsePlainTextRecipe(rawText: string, overrides: { title?: string; difficulty: 'Easy' | 'Intermediate' | 'Project' }): Recipe {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => !/^=+$/.test(l));

  const firstLine = lines.find((l) => l.length > 0 && !/^(part\s+\d+|ingredients|instructions)/i.test(l));
  const title = overrides.title?.trim() || firstLine || 'Untitled Recipe';
  const slug = slugify(title);

  const parts: Recipe['parts'] = [];
  let currentPart: Recipe['parts'][number] | null = null;
  let sectionMode: 'none' | 'ingredients' | 'instructions' | 'plating' | 'next' = 'none';
  let platingCenter = '';
  const platingSides: { position: string; item: string }[] = [];
  const nextNotes: { category: string; note: string }[] = [];

  const ensurePart = () => {
    if (!currentPart) {
      currentPart = {
        part: parts.length + 1,
        id: `part-${parts.length + 1}`,
        title: title,
        ui: { collapsible: true, default_expanded: true },
        ingredients: [],
        instructions: [],
      };
      parts.push(currentPart);
    }
    return currentPart;
  };

  for (const line of lines) {
    if (!line || line === title) continue;

    const partMatch = line.match(/^PART\s+(\d+)\s*:\s*(.+)$/i);
    if (partMatch) {
      const partNum = Number(partMatch[1]);
      const partTitle = partMatch[2].trim();
      currentPart = {
        part: partNum,
        id: slugify(partTitle),
        title: partTitle,
        ui: { collapsible: true, default_expanded: true },
        ingredients: [],
        instructions: [],
      };
      parts.push(currentPart);
      sectionMode = 'none';
      continue;
    }

    if (/^PLATING:?$/i.test(line)) {
      sectionMode = 'plating';
      continue;
    }
    if (/^THINGS TO TRY NEXT TIME:?$/i.test(line)) {
      sectionMode = 'next';
      continue;
    }
    if (/^Ingredients:?$/i.test(line)) {
      ensurePart();
      sectionMode = 'ingredients';
      continue;
    }
    if (/^Instructions:?$/i.test(line)) {
      ensurePart();
      sectionMode = 'instructions';
      continue;
    }

    if (sectionMode === 'plating') {
      const clean = line.replace(/^[-*]\s*/, '');
      const colonIdx = clean.indexOf(':');
      if (colonIdx !== -1) {
        const pos = clean.slice(0, colonIdx).trim();
        const val = clean.slice(colonIdx + 1).trim();
        if (/^center$/i.test(pos)) platingCenter = val;
        else platingSides.push({ position: pos, item: val });
      }
      continue;
    }

    if (sectionMode === 'next') {
      const clean = line.replace(/^[-*]\s*/, '');
      const colonIdx = clean.indexOf(':');
      if (colonIdx !== -1) {
        nextNotes.push({
          category: clean.slice(0, colonIdx).trim(),
          note: clean.slice(colonIdx + 1).trim(),
        });
      } else {
        nextNotes.push({ category: 'General', note: clean });
      }
      continue;
    }

    if (sectionMode === 'ingredients' || line.startsWith('- ')) {
      const part = ensurePart();
      const raw = line.replace(/^[-*]\s*/, '').trim();
      const itemName = raw.replace(/^\d+(?:\.\d+)?(?:\s+\d+\/\d+)?\s*(?:lbs?|oz|tbsp|tsp|cups?|pinch|cloves?)\s+/i, '').split(',')[0].trim();
      part.ingredients.push({
        raw,
        item: itemName || raw,
      });
      continue;
    }

    const stepMatch = line.match(/^(\d+)\.\s+(.+)$/);
    if (sectionMode === 'instructions' || stepMatch) {
      const part = ensurePart();
      const text = stepMatch ? stepMatch[2].trim() : line;
      part.instructions.push({
        step: stepMatch ? Number(stepMatch[1]) : part.instructions.length + 1,
        text,
      });
    }
  }

  const validParts = parts
    .filter((p) => p.ingredients.length > 0 || p.instructions.length > 0)
    .map((p) => ({
      ...p,
      ingredients: p.ingredients.length > 0 ? p.ingredients : [{ raw: 'See instructions', item: 'See instructions' }],
      instructions: p.instructions.length > 0 ? p.instructions : [{ step: 1, text: 'Prepare ingredients.' }],
    }));

  if (validParts.length === 0) {
    validParts.push({
      part: 1,
      id: 'part-1',
      title,
      ui: { collapsible: true, default_expanded: true },
      ingredients: [{ raw: 'Add ingredients', item: 'Add ingredients' }],
      instructions: [{ step: 1, text: 'Add instructions.' }],
    });
  }

  return {
    schema_version: '1.0',
    slug,
    title,
    summary: `${title} — imported into OpenKitchen.`,
    date_added: new Date().toISOString().slice(0, 10),
    classification: {
      course: ['Dinner'],
      proteins: [],
      key_ingredients: Array.from(
        new Set(validParts.flatMap((p) => p.ingredients.map((i) => i.item)).slice(0, 8)),
      ),
      equipment: [],
      methods: [],
      flavor_profile: [],
      dietary: [],
      difficulty: overrides.difficulty,
      multi_part: validParts.length > 1,
      has_experiment_notes: nextNotes.length > 0,
    },
    parts: validParts,
    ...(platingCenter ? { plating: { ui: { collapsible: true, default_expanded: true }, center: platingCenter, sides: platingSides } } : {}),
    ...(nextNotes.length > 0 ? { things_to_try_next_time: { ui: { collapsible: true, default_expanded: false }, notes: nextNotes } } : {}),
    alterations: [],
  };
}

export default function RecipeImporter() {
  const [rawText, setRawText] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [difficulty, setDifficulty] = useState<'Easy' | 'Intermediate' | 'Project'>('Intermediate');
  const [copied, setCopied] = useState(false);

  const generated = useMemo(() => {
    if (!rawText.trim()) return null;
    const recipe = parsePlainTextRecipe(rawText, { title: customTitle, difficulty });
    const validation = recipeSchema.safeParse(recipe);
    return { recipe, valid: validation.success };
  }, [rawText, customTitle, difficulty]);

  const jsonOutput = generated ? JSON.stringify(generated.recipe, null, 2) : '';

  const copyOutput = async () => {
    if (!jsonOutput) return;
    try {
      await navigator.clipboard.writeText(jsonOutput);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const downloadOutput = () => {
    if (!generated) return;
    const blob = new Blob([jsonOutput], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${generated.recipe.slug}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <h1 className="inline-flex items-center gap-2 text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
          <FileCode2 className="h-6 w-6 text-amber-600" />
          Plain-Text to Recipe JSON Importer
        </h1>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          Paste raw recipe text (with optional <code>PART 1:</code>, <code>Ingredients:</code>, <code>Instructions:</code>, <code>PLATING</code>, and <code>THINGS TO TRY NEXT TIME</code>) to generate a schema-valid OpenKitchen JSON file ready for <code>recipes/</code>.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Recipe Title Override (optional)
            </label>
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Auto-detected from first line if blank"
              className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Difficulty
            </label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as 'Easy' | 'Intermediate' | 'Project')}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
            >
              <option value="Easy">Easy</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Project">Project</option>
            </select>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Raw Recipe Text
            </label>
            <textarea
              rows={16}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={'MY RECIPE TITLE\n\nPART 1: MAIN\nIngredients:\n- 1 lb ribeye\n\nInstructions:\n1. Season and sear.'}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3 font-mono text-xs text-stone-900 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 dark:text-stone-300">
                <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                Generated JSON {generated?.valid ? '(Schema Valid ✓)' : ''}
              </span>
              {generated && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={copyOutput}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium dark:border-stone-700"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={downloadOutput}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download .json
                  </button>
                </div>
              )}
            </div>
            <pre className="h-[346px] overflow-auto rounded-xl border border-stone-200 bg-stone-950 p-3 font-mono text-xs text-emerald-300 dark:border-stone-800">
              {jsonOutput || '// Paste a recipe on the left to generate structured collapsible JSON...'}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
