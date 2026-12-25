import { useState } from 'react';
import { CheckCircle2, Download, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { FORBIDDEN_IP_REGEX, recipeSchema, type Recipe } from '../lib/recipe-schema';

interface PartDraft {
  title: string;
  ingredientsText: string;
  instructionsText: string;
  wasteLeftover: string;
  wasteAction: string;
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'open-recipe'
  );
}

function parseCsvTags(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function RecipeSubmitter() {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [author, setAuthor] = useState('');
  const [difficulty, setDifficulty] = useState<'Easy' | 'Intermediate' | 'Project'>('Intermediate');
  const [courseCsv, setCourseCsv] = useState('Dinner');
  const [proteinsCsv, setProteinsCsv] = useState('');
  const [equipmentCsv, setEquipmentCsv] = useState('');
  const [methodsCsv, setMethodsCsv] = useState('');
  const [flavorCsv, setFlavorCsv] = useState('');
  const [platingCenter, setPlatingCenter] = useState('');
  const [nextTimeNotes, setNextTimeNotes] = useState('');

  const [parts, setParts] = useState<PartDraft[]>([
    {
      title: 'Main',
      ingredientsText: '',
      instructionsText: '',
      wasteLeftover: '',
      wasteAction: '',
    },
  ]);

  const [agreedOpenFree, setAgreedOpenFree] = useState(false);
  const [noCopyrightTrademark, setNoCopyrightTrademark] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRecipe, setSubmittedRecipe] = useState<Recipe | null>(null);
  const [submitModeMsg, setSubmitModeMsg] = useState<string | null>(null);

  const updatePart = (idx: number, patch: Partial<PartDraft>) => {
    setParts((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
  };

  const addPart = () => {
    setParts((prev) => [
      ...prev,
      {
        title: `Part ${prev.length + 1}`,
        ingredientsText: '',
        instructionsText: '',
        wasteLeftover: '',
        wasteAction: '',
      },
    ]);
  };

  const removePart = (idx: number) => {
    if (parts.length <= 1) return;
    setParts((prev) => prev.filter((_, i) => i !== idx));
  };

  const buildRecipeObject = (): Recipe => {
    const cleanTitle = title.trim();
    const builtParts: Recipe['parts'] = parts.map((p, idx) => {
      const partNum = idx + 1;
      const ingLines = p.ingredientsText
        .split(/\r?\n/)
        .map((l) => l.replace(/^[-*]\s*/, '').trim())
        .filter(Boolean);
      const stepLines = p.instructionsText
        .split(/\r?\n/)
        .map((l) => l.replace(/^\d+[.)]\s*/, '').trim())
        .filter(Boolean);

      const hasWaste = p.wasteLeftover.trim() && p.wasteAction.trim();

      return {
        part: partNum,
        id: slugify(p.title || `part-${partNum}`),
        title: p.title.trim() || `Part ${partNum}`,
        ui: { collapsible: true, default_expanded: true },
        ingredients: ingLines.map((raw) => ({
          raw,
          item: raw
            .replace(/^\d+(?:\.\d+)?(?:\s+\d+\/\d+)?\s*(?:lbs?|oz|tbsp|tsp|cups?|pinch|cloves?|g|ml)\s+/i, '')
            .split(',')[0]
            .trim() || raw,
        })),
        instructions: stepLines.map((text, sIdx) => ({
          step: sIdx + 1,
          text,
        })),
        ...(hasWaste
          ? {
              waste_nothing: {
                ui: { collapsible: true, default_expanded: false },
                header: 'WASTE NOTHING',
                items: [
                  {
                    leftover: p.wasteLeftover.trim(),
                    action: p.wasteAction.trim(),
                  },
                ],
              },
            }
          : {}),
      };
    });

    const notesList = nextTimeNotes
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-*]\s*/, '').trim())
      .filter(Boolean)
      .map((line) => {
        const colon = line.indexOf(':');
        if (colon > 0 && colon < 28) {
          return { category: line.slice(0, colon).trim(), note: line.slice(colon + 1).trim() };
        }
        return { category: 'General', note: line };
      });

    return {
      schema_version: '1.0',
      slug: slugify(cleanTitle),
      title: cleanTitle,
      summary: summary.trim(),
      date_added: new Date().toISOString().slice(0, 10),
      submission: {
        author: author.trim() || 'Anonymous',
        agreed_open_free: true,
        no_copyright_trademark: true,
        license: 'CC0-1.0',
      },
      classification: {
        course: parseCsvTags(courseCsv),
        proteins: parseCsvTags(proteinsCsv),
        key_ingredients: Array.from(
          new Set(builtParts.flatMap((p) => p.ingredients.map((i) => i.item)).slice(0, 10)),
        ),
        equipment: parseCsvTags(equipmentCsv),
        methods: parseCsvTags(methodsCsv),
        flavor_profile: parseCsvTags(flavorCsv),
        dietary: [],
        difficulty,
        multi_part: builtParts.length > 1,
        has_experiment_notes: notesList.length > 0,
      },
      parts: builtParts,
      ...(platingCenter.trim()
        ? {
            plating: {
              ui: { collapsible: true, default_expanded: true },
              center: platingCenter.trim(),
              sides: [],
            },
          }
        : {}),
      ...(notesList.length > 0
        ? {
            things_to_try_next_time: {
              ui: { collapsible: true, default_expanded: false },
              notes: notesList,
            },
          }
        : {}),
      alterations: [],
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitModeMsg(null);

    if (!agreedOpenFree || !noCopyrightTrademark) {
      setErrorMsg('You must accept both open-domain and no-copyright/no-trademark agreements.');
      return;
    }

    const candidate = buildRecipeObject();
    const serialized = JSON.stringify(candidate);
    if (FORBIDDEN_IP_REGEX.test(serialized)) {
      setErrorMsg(
        'Copyright or trademark claims/symbols (©, ®, ™, or "All Rights Reserved") are not allowed. Remove them to submit an open recipe.',
      );
      return;
    }

    const parsed = recipeSchema.safeParse(candidate);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setErrorMsg(`Validation error (${issue.path.join('.')}): ${issue.message}`);
      return;
    }

    setSubmitting(true);
    let finalRecipe = parsed.data;
    let publishedPublicly = false;

    try {
      const res = await fetch('/api/recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(finalRecipe),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.recipe) finalRecipe = data.recipe;
        publishedPublicly = true;
      } else if (res.status === 400) {
        const errData = await res.json();
        setErrorMsg(errData?.error ?? 'Submission rejected by server validation.');
        setSubmitting(false);
        return;
      }
    } catch {
      // Pure static / local preview mode
    }

    try {
      const existingRaw = localStorage.getItem('openkitchen:submitted-recipes');
      const existing: Recipe[] = existingRaw ? JSON.parse(existingRaw) : [];
      const updated = [finalRecipe, ...existing.filter((r) => r.slug !== finalRecipe.slug)];
      localStorage.setItem('openkitchen:submitted-recipes', JSON.stringify(updated));
    } catch {
      // ignore storage errors
    }

    setSubmittedRecipe(finalRecipe);
    setSubmitModeMsg(
      publishedPublicly
        ? 'Published publicly to OpenKitchen under CC0-1.0!'
        : 'Saved in your browser and visible in Browse. Download the .json to open a Git PR or deploy Cloudflare D1 for live global submissions.',
    );
    setSubmitting(false);
  };

  const downloadSubmittedJson = () => {
    if (!submittedRecipe) return;
    const blob = new Blob([JSON.stringify(submittedRecipe, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${submittedRecipe.slug}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900/70">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              Submit an Open Recipe
            </h1>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Zero accounts, zero paywalls. Every submitted recipe must be dedicated 100% open and free (CC0-1.0) with no copyright or trademark claims.
            </p>
          </div>
          <a
            href="/import"
            className="rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            Prefer Raw Text Importer? →
          </a>
        </div>

        {submittedRecipe && (
          <div className="mt-5 rounded-xl border border-emerald-500/50 bg-emerald-950/20 p-4 text-sm">
            <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
              <span>{submittedRecipe.title}</span>
            </div>
            <p className="mt-1 text-xs text-stone-700 dark:text-stone-300">{submitModeMsg}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a
                href={`/community-recipe?slug=${encodeURIComponent(submittedRecipe.slug)}`}
                className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-stone-100 dark:text-stone-950"
              >
                Open Recipe →
              </a>
              <button
                type="button"
                onClick={downloadSubmittedJson}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-800 dark:border-stone-700 dark:text-stone-200"
              >
                <Download className="h-3.5 w-3.5" />
                Download {submittedRecipe.slug}.json
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-6 text-sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Recipe Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Cast Iron Garlic Herb Pork Chops"
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-stone-900 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Contributor Name / Handle (optional)
              </label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Anonymous"
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-stone-900 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Short Summary (1–2 sentences, no SEO filler) *
            </label>
            <textarea
              required
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Direct description of the dish, method, and key flavors."
              className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-stone-900 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Course (comma-separated)
              </label>
              <input
                type="text"
                value={courseCsv}
                onChange={(e) => setCourseCsv(e.target.value)}
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Proteins (comma-separated)
              </label>
              <input
                type="text"
                value={proteinsCsv}
                onChange={(e) => setProteinsCsv(e.target.value)}
                placeholder="Beef, Chicken, Pork"
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Difficulty
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as 'Easy' | 'Intermediate' | 'Project')}
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              >
                <option value="Easy">Easy</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Project">Project</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Equipment (comma-separated)
              </label>
              <input
                type="text"
                value={equipmentCsv}
                onChange={(e) => setEquipmentCsv(e.target.value)}
                placeholder="Cast-Iron Skillet, Sheet Pan"
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Methods (comma-separated)
              </label>
              <input
                type="text"
                value={methodsCsv}
                onChange={(e) => setMethodsCsv(e.target.value)}
                placeholder="Searing, Roasting"
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Flavor Profile (comma-separated)
              </label>
              <input
                type="text"
                value={flavorCsv}
                onChange={(e) => setFlavorCsv(e.target.value)}
                placeholder="Savory, Garlicky, Smoky"
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
          </div>

          {/* Parts */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Recipe Parts ({parts.length})
              </h2>
              <button
                type="button"
                onClick={addPart}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Part
              </button>
            </div>

            {parts.map((part, idx) => (
              <div
                key={idx}
                className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4 dark:border-stone-800 dark:bg-stone-950/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    required
                    value={part.title}
                    onChange={(e) => updatePart(idx, { title: e.target.value })}
                    placeholder={`Part ${idx + 1} Title`}
                    className="flex-1 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-sm font-semibold dark:border-stone-700 dark:bg-stone-900"
                  />
                  {parts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removePart(idx)}
                      className="text-rose-500 hover:text-rose-400"
                      aria-label="Remove part"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-600 dark:text-stone-400">
                      Ingredients (one per line) *
                    </label>
                    <textarea
                      required
                      rows={5}
                      value={part.ingredientsText}
                      onChange={(e) => updatePart(idx, { ingredientsText: e.target.value })}
                      placeholder={'1 lb ribeye\n1 tbsp kosher salt\n1 tsp black pepper'}
                      className="w-full rounded-lg border border-stone-200 bg-white p-2.5 text-xs dark:border-stone-700 dark:bg-stone-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-600 dark:text-stone-400">
                      Instructions (one step per line) *
                    </label>
                    <textarea
                      required
                      rows={5}
                      value={part.instructionsText}
                      onChange={(e) => updatePart(idx, { instructionsText: e.target.value })}
                      placeholder={'Pat dry and season generously.\nSear 3 minutes per side in cast iron.'}
                      className="w-full rounded-lg border border-stone-200 bg-white p-2.5 text-xs dark:border-stone-700 dark:bg-stone-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={part.wasteLeftover}
                    onChange={(e) => updatePart(idx, { wasteLeftover: e.target.value })}
                    placeholder="Optional WASTE NOTHING leftover (e.g., Leftover marinade)"
                    className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-900"
                  />
                  <input
                    type="text"
                    value={part.wasteAction}
                    onChange={(e) => updatePart(idx, { wasteAction: e.target.value })}
                    placeholder="Optional WASTE NOTHING reuse instructions"
                    className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-900"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Plating (optional)
              </label>
              <input
                type="text"
                value={platingCenter}
                onChange={(e) => setPlatingCenter(e.target.value)}
                placeholder="Center item and sides"
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Things to Try Next Time (optional, one per line)
              </label>
              <textarea
                rows={2}
                value={nextTimeNotes}
                onChange={(e) => setNextTimeNotes(e.target.value)}
                placeholder="Marinade: Try adding 1/2 tsp fresh ginger"
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
          </div>

          {/* Mandatory Open-Domain & No Copyright/Trademark Agreements */}
          <div className="space-y-3 rounded-xl border border-stone-300 bg-stone-100/70 p-4 text-xs dark:border-stone-700 dark:bg-stone-950">
            <div className="flex items-center gap-2 font-bold text-stone-900 dark:text-stone-100">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              Mandatory Open &amp; Free Dedication (No Copyright / No Trademark)
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-stone-700 dark:text-stone-300">
              <input
                type="checkbox"
                required
                checked={agreedOpenFree}
                onChange={(e) => setAgreedOpenFree(e.target.checked)}
                className="mt-0.5 rounded border-stone-400 accent-emerald-600"
              />
              <span>
                <strong>1. Fully Open &amp; Free:</strong> I dedicate this recipe to the public domain (<strong>CC0-1.0</strong>). Anyone may view, cook, alter, remix, and share it publicly at zero cost with no paywalls or gatekeeping.
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-stone-700 dark:text-stone-300">
              <input
                type="checkbox"
                required
                checked={noCopyrightTrademark}
                onChange={(e) => setNoCopyrightTrademark(e.target.checked)}
                className="mt-0.5 rounded border-stone-400 accent-emerald-600"
              />
              <span>
                <strong>2. No Copyright or Trademark Allowed:</strong> I confirm this recipe contains no copied copyrighted material and I assert <strong>zero copyright, trademark, or proprietary restrictions</strong> over its title, ingredients, or instructions (no ©, ®, ™, or &ldquo;All Rights Reserved&rdquo;).
              </span>
            </label>
          </div>

          {errorMsg && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs font-medium text-rose-400">
              {errorMsg}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || !agreedOpenFree || !noCopyrightTrademark}
              className="rounded-lg bg-stone-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-stone-100 dark:text-stone-950 dark:hover:bg-stone-200"
            >
              {submitting ? 'Submitting...' : 'Publish Open Recipe'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
