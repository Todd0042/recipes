import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Printer,
  Recycle,
  RotateCcw,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { Recipe, RecipeIngredient } from '../lib/recipe-schema';

interface Props {
  recipe: Recipe;
}

function formatScaledQuantity(qty: number, scale: number): string {
  const val = qty * scale;
  const rounded = Math.round(val * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(/\.?0+$/, '');
}

function formatIngredientText(ing: RecipeIngredient, scale: number): string {
  if (scale === 1 || ing.quantity === undefined) {
    return ing.raw;
  }
  const scaled = formatScaledQuantity(ing.quantity, scale);
  const unit = ing.unit ? ` ${ing.unit}` : '';
  const note = ing.note ? ` (${ing.note})` : '';
  return `${scaled}${unit} ${ing.item}${note}`;
}

function extractTimerSeconds(text: string): { label: string; seconds: number } | null {
  const secMatch = text.match(/(\d+)(?:\s*[–-]\s*(\d+))?\s*seconds?\b/i);
  if (secMatch) {
    const val = Number(secMatch[2] ?? secMatch[1]);
    return { label: `${secMatch[0]}`, seconds: val };
  }
  const minMatch = text.match(/(\d+)(?:\s*[–-]\s*(\d+))?\s*minutes?\b/i);
  if (minMatch) {
    const val = Number(minMatch[2] ?? minMatch[1]);
    return { label: `${minMatch[0]}`, seconds: val * 60 };
  }
  return null;
}

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function RecipeView({ recipe }: Props) {
  const [scale, setScale] = useState(1);
  const [checkedIngredients, setCheckedIngredients] = useState<Record<string, boolean>>({});
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const part of recipe.parts) {
      init[`part-${part.part}`] = part.ui.default_expanded;
      if (part.waste_nothing) {
        init[`waste-${part.part}`] = part.waste_nothing.ui.default_expanded;
      }
    }
    if (recipe.plating) init['plating'] = recipe.plating.ui.default_expanded;
    if (recipe.things_to_try_next_time) {
      init['next-time'] = recipe.things_to_try_next_time.ui.default_expanded;
    }
    return init;
  });

  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockSentinel, setWakeLockSentinel] = useState<WakeLockSentinel | null>(null);
  const [copied, setCopied] = useState(false);
  const [activeTimer, setActiveTimer] = useState<{ label: string; remaining: number; running: boolean } | null>(null);

  const storagePrefix = `openkitchen:recipe:${recipe.slug}`;

  useEffect(() => {
    try {
      const savedIng = localStorage.getItem(`${storagePrefix}:ingredients`);
      if (savedIng) setCheckedIngredients(JSON.parse(savedIng));
      const savedSteps = localStorage.getItem(`${storagePrefix}:steps`);
      if (savedSteps) setCheckedSteps(JSON.parse(savedSteps));
      const savedSections = localStorage.getItem(`${storagePrefix}:sections`);
      if (savedSections) {
        setExpandedSections((prev) => ({ ...prev, ...JSON.parse(savedSections) }));
      }
    } catch {
      // ignore storage errors
    }
  }, [storagePrefix]);

  useEffect(() => {
    if (!activeTimer || !activeTimer.running) return;
    if (activeTimer.remaining <= 0) return;

    const id = window.setInterval(() => {
      setActiveTimer((prev) => {
        if (!prev || !prev.running) return prev;
        if (prev.remaining <= 1) {
          return { ...prev, remaining: 0, running: false };
        }
        return { ...prev, remaining: prev.remaining - 1 };
      });
    }, 1000);

    return () => window.clearInterval(id);
  }, [activeTimer?.running, activeTimer?.remaining]);

  useEffect(() => {
    return () => {
      wakeLockSentinel?.release().catch(() => {});
    };
  }, [wakeLockSentinel]);

  const toggleSection = (key: string) => {
    setExpandedSections((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(`${storagePrefix}:sections`, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const setAllSections = (open: boolean) => {
    const next: Record<string, boolean> = {};
    for (const key of Object.keys(expandedSections)) {
      next[key] = open;
    }
    setExpandedSections(next);
    try {
      localStorage.setItem(`${storagePrefix}:sections`, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const toggleIngredient = (key: string) => {
    setCheckedIngredients((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(`${storagePrefix}:ingredients`, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleStep = (key: string) => {
    setCheckedSteps((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(`${storagePrefix}:steps`, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const clearChecklist = () => {
    setCheckedIngredients({});
    setCheckedSteps({});
    try {
      localStorage.removeItem(`${storagePrefix}:ingredients`);
      localStorage.removeItem(`${storagePrefix}:steps`);
    } catch {
      // ignore
    }
  };

  const toggleWakeLock = async () => {
    if (!('wakeLock' in navigator)) return;
    try {
      if (wakeLockActive && wakeLockSentinel) {
        await wakeLockSentinel.release();
        setWakeLockSentinel(null);
        setWakeLockActive(false);
      } else {
        const sentinel = await navigator.wakeLock.request('screen');
        sentinel.addEventListener('release', () => setWakeLockActive(false));
        setWakeLockSentinel(sentinel);
        setWakeLockActive(true);
      }
    } catch {
      setWakeLockActive(false);
    }
  };

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(recipe, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${recipe.slug}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(recipe, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <header className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <a href="/" className="no-print font-medium text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100">
            ← All Recipes
          </a>
          <span className="no-print text-stone-300 dark:text-stone-700">/</span>
          <span className="rounded-full bg-stone-100 px-2.5 py-0.5 font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-300">
            {recipe.classification.difficulty}
          </span>
          {recipe.classification.course.map((c) => (
            <span
              key={c}
              className="rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300"
            >
              {c}
            </span>
          ))}
          {recipe.classification.proteins.map((p) => (
            <span
              key={p}
              className="rounded-full bg-rose-100 px-2.5 py-0.5 font-medium text-rose-800 dark:bg-rose-950 dark:text-rose-300"
            >
              {p}
            </span>
          ))}
        </div>

        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-stone-900 sm:text-3xl dark:text-stone-100">
          {recipe.title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-stone-600 dark:text-stone-300">
          {recipe.summary}
        </p>

        <div className="mt-4 flex flex-wrap gap-1.5 text-xs text-stone-600 dark:text-stone-400">
          {recipe.classification.equipment.map((eq) => (
            <span key={eq} className="rounded-md border border-stone-200 px-2 py-0.5 dark:border-stone-700">
              {eq}
            </span>
          ))}
          {recipe.classification.methods.map((m) => (
            <span key={m} className="rounded-md bg-stone-100 px-2 py-0.5 dark:bg-stone-800">
              {m}
            </span>
          ))}
        </div>

        {/* Kitchen Toolbar */}
        <div className="no-print mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4 dark:border-stone-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-stone-500 dark:text-stone-400">Scale:</span>
            {[0.5, 1, 1.5, 2].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScale(s)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  scale === s
                    ? 'bg-amber-600 text-white'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300'
                }`}
              >
                {s}x
              </button>
            ))}

            <button
              type="button"
              onClick={() => setAllSections(true)}
              className="ml-2 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              Expand All
            </button>
            <button
              type="button"
              onClick={() => setAllSections(false)}
              className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              Collapse All
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleWakeLock}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                wakeLockActive
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  : 'border-stone-200 text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              {wakeLockActive ? 'Screen Awake' : 'Keep Screen On'}
            </button>
            <button
              type="button"
              onClick={clearChecklist}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Checks
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={copyJson}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy JSON'}
            </button>
            <button
              type="button"
              onClick={downloadJson}
              className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900"
            >
              <Download className="h-3.5 w-3.5" />
              .json
            </button>
          </div>
        </div>
      </header>

      {/* Active Floating Timer */}
      {activeTimer && (
        <div className="no-print sticky top-16 z-30 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs shadow-sm dark:border-amber-800 dark:bg-amber-950/90">
          <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
            <Clock className="h-4 w-4" />
            <span>Timer ({activeTimer.label}):</span>
            <span className="font-mono text-sm">
              {activeTimer.remaining === 0 ? 'DONE!' : formatClock(activeTimer.remaining)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setActiveTimer((prev) => (prev ? { ...prev, running: !prev.running } : prev))
              }
              className="rounded-md bg-amber-600 px-2.5 py-1 font-semibold text-white"
            >
              {activeTimer.running ? 'Pause' : 'Resume'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTimer(null)}
              className="rounded-md border border-amber-300 px-2 py-1 font-medium text-amber-900 dark:border-amber-700 dark:text-amber-200"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Section Jump Bar */}
      <nav aria-label="Recipe sections" className="no-print flex flex-wrap gap-1.5">
        {recipe.parts.map((part) => (
          <a
            key={part.id}
            href={`#part-${part.part}`}
            className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:border-amber-500 hover:text-amber-700 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300"
          >
            Part {part.part}: {part.title}
          </a>
        ))}
        {recipe.plating && (
          <a
            href="#plating"
            className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:border-amber-500 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300"
          >
            Plating
          </a>
        )}
        {recipe.things_to_try_next_time && (
          <a
            href="#next-time"
            className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:border-sky-500 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300"
          >
            Things to Try Next Time
          </a>
        )}
      </nav>

      {/* Parts */}
      <div className="space-y-5">
        {recipe.parts.map((part) => {
          const sectionKey = `part-${part.part}`;
          const isOpen = expandedSections[sectionKey] ?? true;
          const wasteKey = `waste-${part.part}`;
          const isWasteOpen = expandedSections[wasteKey] ?? false;

          return (
            <section
              key={part.id}
              id={`part-${part.part}`}
              className="scroll-mt-20 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs dark:border-stone-800 dark:bg-stone-900"
            >
              <button
                type="button"
                onClick={() => toggleSection(sectionKey)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between gap-3 bg-stone-50/80 px-5 py-4 text-left transition hover:bg-stone-100/80 dark:bg-stone-950/60 dark:hover:bg-stone-800/60"
              >
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-amber-600 text-xs font-bold text-white">
                    {part.part}
                  </span>
                  <h2 className="text-base font-bold text-stone-900 sm:text-lg dark:text-stone-100">
                    {part.title}
                  </h2>
                </div>
                <span className="no-print text-stone-400">
                  {isOpen ? <ChevronDown className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
                </span>
              </button>

              <div className={`${isOpen ? 'block' : 'hidden'} print-expand p-5`}>
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.4fr]">
                  {/* Ingredients */}
                  <div className="print-break-inside-avoid">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Ingredients
                    </h3>
                    <ul className="mt-3 space-y-2">
                      {part.ingredients.map((ing, idx) => {
                        const ingKey = `${part.part}-${idx}`;
                        const checked = !!checkedIngredients[ingKey];
                        return (
                          <li key={ingKey}>
                            <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleIngredient(ingKey)}
                                className="no-print mt-1 rounded border-stone-300 accent-amber-600"
                              />
                              <span
                                className={
                                  checked
                                    ? 'text-stone-400 line-through dark:text-stone-500'
                                    : 'text-stone-800 dark:text-stone-200'
                                }
                              >
                                {formatIngredientText(ing, scale)}
                                {ing.from_part && (
                                  <a
                                    href={`#part-${ing.from_part}`}
                                    className="no-print ml-1.5 inline-block rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                  >
                                    from Part {ing.from_part}
                                  </a>
                                )}
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {/* Instructions */}
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Instructions
                    </h3>
                    <ol className="mt-3 space-y-3">
                      {part.instructions.map((inst) => {
                        const stepKey = `${part.part}-step-${inst.step}`;
                        const done = !!checkedSteps[stepKey];
                        const timer = extractTimerSeconds(inst.text);
                        return (
                          <li
                            key={stepKey}
                            className={`rounded-xl border p-3 transition ${
                              inst.important
                                ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30'
                                : 'border-stone-100 bg-stone-50/60 dark:border-stone-800 dark:bg-stone-950/40'
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <input
                                type="checkbox"
                                checked={done}
                                onChange={() => toggleStep(stepKey)}
                                aria-label={`Mark Part ${part.part} Step ${inst.step} complete`}
                                className="no-print mt-1 rounded border-stone-300 accent-amber-600"
                              />
                              <div className="flex-1 text-sm">
                                <span className="mr-1.5 font-bold text-stone-500 dark:text-stone-400">
                                  {inst.step}.
                                </span>
                                <span
                                  className={`${
                                    done
                                      ? 'text-stone-400 line-through dark:text-stone-500'
                                      : inst.important
                                        ? 'font-bold text-emerald-900 dark:text-emerald-200'
                                        : 'text-stone-800 dark:text-stone-200'
                                  }`}
                                >
                                  {inst.text}
                                </span>
                                {timer && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveTimer({
                                        label: timer.label,
                                        remaining: timer.seconds,
                                        running: true,
                                      })
                                    }
                                    className="no-print ml-2 inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-300"
                                  >
                                    <Clock className="h-3 w-3" />
                                    Start {timer.label}
                                  </button>
                                )}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                </div>

                {/* Collapsed WASTE NOTHING Header at the end of this part */}
                {part.waste_nothing && (
                  <div className="mt-6 overflow-hidden rounded-xl border-2 border-emerald-500/70 bg-emerald-50/70 dark:border-emerald-700 dark:bg-emerald-950/30">
                    <button
                      type="button"
                      onClick={() => toggleSection(wasteKey)}
                      aria-expanded={isWasteOpen}
                      className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-emerald-100/70 dark:hover:bg-emerald-950/60"
                    >
                      <div className="flex items-center gap-2">
                        <Recycle className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                        <span className="text-sm font-black uppercase tracking-wider text-emerald-900 dark:text-emerald-200">
                          {part.waste_nothing.header}
                        </span>
                        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          ({part.waste_nothing.items.length} leftover reuse)
                        </span>
                      </div>
                      <span className="no-print text-emerald-700 dark:text-emerald-400">
                        {isWasteOpen ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </span>
                    </button>

                    <div className={`${isWasteOpen ? 'block' : 'hidden'} print-expand border-t border-emerald-200 px-4 py-3 dark:border-emerald-900`}>
                      <div className="space-y-3">
                        {part.waste_nothing.items.map((item, idx) => (
                          <div key={idx} className="text-sm">
                            <p className="font-bold text-emerald-950 dark:text-emerald-100">
                              {item.leftover}
                              {item.target_title && (
                                <span className="font-normal text-emerald-800 dark:text-emerald-300">
                                  {' → '}
                                  {item.feeds_part ? `Part ${item.feeds_part}: ` : ''}
                                  {item.target_title}
                                </span>
                              )}
                            </p>
                            <p className="mt-1 text-emerald-900/90 dark:text-emerald-200/90">
                              {item.action}
                            </p>
                            {item.feeds_part && (
                              <a
                                href={`#part-${item.feeds_part}`}
                                className="no-print mt-1.5 inline-block text-xs font-semibold text-emerald-800 underline dark:text-emerald-300"
                              >
                                Jump to Part {item.feeds_part} →
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>
          );
        })}

        {/* Plating */}
        {recipe.plating && (
          <section
            id="plating"
            className="scroll-mt-20 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs dark:border-stone-800 dark:bg-stone-900"
          >
            <button
              type="button"
              onClick={() => toggleSection('plating')}
              aria-expanded={expandedSections['plating'] ?? true}
              className="flex w-full items-center justify-between bg-stone-50/80 px-5 py-4 text-left hover:bg-stone-100/80 dark:bg-stone-950/60 dark:hover:bg-stone-800/60"
            >
              <h2 className="text-base font-bold text-stone-900 sm:text-lg dark:text-stone-100">
                Plating
              </h2>
              <span className="no-print text-stone-400">
                {expandedSections['plating'] ? (
                  <ChevronDown className="h-5 w-5" />
                ) : (
                  <ChevronRight className="h-5 w-5" />
                )}
              </span>
            </button>
            <div className={`${expandedSections['plating'] ? 'block' : 'hidden'} print-expand p-5 text-sm`}>
              <ul className="space-y-2 text-stone-800 dark:text-stone-200">
                <li>
                  <strong>Center:</strong> {recipe.plating.center}
                </li>
                {recipe.plating.sides.map((side) => (
                  <li key={side.position}>
                    <strong>{side.position}:</strong> {side.item}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* Things to Try Next Time */}
        {recipe.things_to_try_next_time && (
          <section
            id="next-time"
            className="scroll-mt-20 overflow-hidden rounded-2xl border border-sky-200 bg-sky-50/50 shadow-xs dark:border-sky-900 dark:bg-sky-950/20"
          >
            <button
              type="button"
              onClick={() => toggleSection('next-time')}
              aria-expanded={expandedSections['next-time'] ?? false}
              className="flex w-full items-center justify-between px-5 py-4 text-left hover:bg-sky-100/60 dark:hover:bg-sky-950/40"
            >
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                <h2 className="text-base font-bold text-sky-950 sm:text-lg dark:text-sky-100">
                  Things to Try Next Time
                </h2>
                <span className="text-xs text-sky-700 dark:text-sky-400">
                  ({recipe.things_to_try_next_time.notes.length} notes)
                </span>
              </div>
              <span className="no-print text-sky-600 dark:text-sky-400">
                {expandedSections['next-time'] ? (
                  <ChevronDown className="h-5 w-5" />
                ) : (
                  <ChevronRight className="h-5 w-5" />
                )}
              </span>
            </button>
            <div className={`${expandedSections['next-time'] ? 'block' : 'hidden'} print-expand border-t border-sky-200 px-5 py-4 text-sm dark:border-sky-900`}>
              <ul className="space-y-2 text-stone-800 dark:text-stone-200">
                {recipe.things_to_try_next_time.notes.map((n, idx) => (
                  <li key={idx}>
                    <strong className="text-sky-900 dark:text-sky-300">{n.category}:</strong> {n.note}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
