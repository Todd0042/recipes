import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  CalendarClock,
  Check,
  ChefHat,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  GitBranch,
  Plus,
  Printer,
  Recycle,
  RotateCcw,
  ShoppingCart,
  Sparkles,
  Sun,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AlterationChange,
  Recipe,
  RecipeAlteration,
  RecipeIngredient,
} from '../lib/recipe-schema';

interface Props {
  recipe: Recipe;
}

function formatScaledQuantity(qty: number, scale: number): string {
  const val = qty * scale;
  const rounded = Math.round(val * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(/\.?0+$/, '');
}

function formatIngredientText(
  ing: RecipeIngredient,
  scale: number,
  unitSystem: 'us' | 'metric' = 'us',
): string {
  if (unitSystem === 'metric' && ing.quantity !== undefined && ing.unit) {
    const qty = ing.quantity * scale;
    const u = ing.unit.toLowerCase();
    let metricQty: number | null = null;
    let metricUnit = '';
    if (u === 'lbs' || u === 'lb') {
      metricQty = Math.round(qty * 453.592);
      metricUnit = 'g';
    } else if (u === 'oz') {
      metricQty = Math.round(qty * 28.3495);
      metricUnit = 'g';
    } else if (u === 'tbsp') {
      metricQty = Math.round(qty * 14.7868);
      metricUnit = 'ml';
    } else if (u === 'tsp') {
      metricQty = Math.round(qty * 4.9289 * 10) / 10;
      metricUnit = 'ml';
    } else if (u === 'cup' || u === 'cups') {
      metricQty = Math.round(qty * 236.588);
      metricUnit = 'ml';
    }
    if (metricQty !== null) {
      const note = ing.note ? ` (${ing.note})` : '';
      return `${metricQty} ${metricUnit} ${ing.item}${note}`;
    }
  }

  if (scale === 1 || ing.quantity === undefined) {
    return ing.raw;
  }
  const scaled = formatScaledQuantity(ing.quantity, scale);
  const unit = ing.unit ? ` ${ing.unit}` : '';
  const note = ing.note ? ` (${ing.note})` : '';
  return `${scaled}${unit} ${ing.item}${note}`;
}

function formatStepTextUnits(text: string, unitSystem: 'us' | 'metric'): string {
  if (unitSystem === 'us') return text;
  return text.replace(/(\d+)\s*°?\s*F\b/g, (_, fStr) => {
    const c = Math.round(((Number(fStr) - 32) * 5) / 9);
    return `${c}°C`;
  });
}

function estimatePartMinutes(part: Recipe['parts'][number]): { activeMin: number; passiveMin: number; label: string } {
  let passiveMin = 0;
  let activeMin = 0;
  const combined = part.instructions.map((i) => i.text).join(' ');

  const hrMatches = combined.matchAll(/(\d+)(?:\s*[–-]\s*(\d+))?\s*hours?\b/gi);
  for (const m of hrMatches) {
    const hrs = Number(m[2] ?? m[1]);
    passiveMin += hrs * 60;
  }

  const minMatches = combined.matchAll(/(\d+)(?:\s*[–-]\s*(\d+))?\s*minutes?\b/gi);
  for (const m of minMatches) {
    const mins = Number(m[2] ?? m[1]);
    activeMin += mins;
  }

  const secMatches = combined.matchAll(/(\d+)(?:\s*[–-]\s*(\d+))?\s*seconds?\b/gi);
  for (const m of secMatches) {
    const secs = Number(m[2] ?? m[1]);
    activeMin += Math.max(1, Math.round(secs / 60));
  }

  if (/dehydrate/i.test(combined) && passiveMin === 0) {
    passiveMin += 240;
  }

  if (activeMin === 0 && passiveMin === 0) {
    activeMin = Math.max(5, part.instructions.length * 4);
  }

  const total = activeMin + passiveMin;
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  const label = hours > 0 ? `~${hours}h ${mins}m` : `~${total}m`;
  return { activeMin, passiveMin, label };
}

function subtractMinutesFromTime(hhmm: string, minutesToSubtract: number): string {
  const [hStr, mStr] = hhmm.split(':');
  const baseMins = Number(hStr) * 60 + Number(mStr);
  let target = (baseMins - minutesToSubtract) % 1440;
  if (target < 0) target += 1440;
  const dayOffset = baseMins - minutesToSubtract < 0 ? ' (earlier / day prior)' : '';
  const hh = Math.floor(target / 60);
  const mm = target % 60;
  const period = hh >= 12 ? 'PM' : 'AM';
  const hh12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${hh12}:${String(mm).padStart(2, '0')} ${period}${dayOffset}`;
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

interface AlterationPalette {
  name: string;
  label: string;
  dot: string;
  ins: string;
  note: string;
  pill: string;
}

const ALTERATION_PALETTES: AlterationPalette[] = [
  {
    name: 'fuchsia',
    label: 'Fuchsia',
    dot: 'bg-fuchsia-600',
    ins: 'bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-950/60 dark:text-fuchsia-300',
    note: 'text-fuchsia-700/80 dark:text-fuchsia-300/80',
    pill: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-900/60 dark:text-fuchsia-200',
  },
  {
    name: 'sky',
    label: 'Sky',
    dot: 'bg-sky-600',
    ins: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
    note: 'text-sky-700/80 dark:text-sky-300/80',
    pill: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200',
  },
  {
    name: 'orange',
    label: 'Orange',
    dot: 'bg-orange-600',
    ins: 'bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300',
    note: 'text-orange-700/80 dark:text-orange-300/80',
    pill: 'bg-orange-100 text-orange-800 dark:bg-orange-900/60 dark:text-orange-200',
  },
  {
    name: 'violet',
    label: 'Violet',
    dot: 'bg-violet-600',
    ins: 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
    note: 'text-violet-700/80 dark:text-violet-300/80',
    pill: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-200',
  },
  {
    name: 'rose',
    label: 'Rose',
    dot: 'bg-rose-600',
    ins: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
    note: 'text-rose-700/80 dark:text-rose-300/80',
    pill: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200',
  },
  {
    name: 'teal',
    label: 'Teal',
    dot: 'bg-teal-600',
    ins: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300',
    note: 'text-teal-700/80 dark:text-teal-300/80',
    pill: 'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-200',
  },
];

function getPaletteForAlteration(alt: RecipeAlteration, index: number): AlterationPalette {
  if (alt.color) {
    const found = ALTERATION_PALETTES.find((p) => p.name === alt.color);
    if (found) return found;
  }
  return ALTERATION_PALETTES[index % ALTERATION_PALETTES.length];
}

interface MatchedAlteration {
  change: AlterationChange;
  palette: AlterationPalette;
  author: string;
  title: string;
}

function renderAlteredText(baseText: string, matches: MatchedAlteration[], showAuthorTag: boolean) {
  if (matches.length === 0) return baseText;

  if (matches.length === 1) {
    const { change, palette } = matches[0];
    const find = change.find?.trim();
    if (find) {
      const idx = baseText.toLowerCase().indexOf(find.toLowerCase());
      if (idx !== -1) {
        const before = baseText.slice(0, idx);
        const matched = baseText.slice(idx, idx + find.length);
        const after = baseText.slice(idx + find.length);
        return (
          <>
            {before}
            <del className="line-through decoration-2 text-stone-400 dark:text-stone-500">
              {matched}
            </del>
            <ins className={`ml-1.5 rounded px-1.5 py-0.5 font-semibold no-underline ${palette.ins}`}>
              {change.replacement}
            </ins>
            {after}
            {change.note && (
              <span className={`ml-2 text-xs italic ${palette.note}`}>({change.note})</span>
            )}
          </>
        );
      }
    }

    return (
      <>
        <del className="line-through decoration-2 text-stone-400 dark:text-stone-500">
          {baseText}
        </del>
        <ins className={`ml-1.5 rounded px-1.5 py-0.5 font-semibold no-underline ${palette.ins}`}>
          {change.replacement}
        </ins>
        {change.note && (
          <span className={`ml-2 text-xs italic ${palette.note}`}>({change.note})</span>
        )}
      </>
    );
  }

  // Multiple alterations overlaid on the same line: cross out original once, show each alteration in its own color
  return (
    <>
      <del className="line-through decoration-2 text-stone-400 dark:text-stone-500">
        {baseText}
      </del>
      {matches.map((m, i) => (
        <span key={i} className="ml-1.5 inline-flex flex-wrap items-center gap-1">
          <ins className={`rounded px-1.5 py-0.5 font-semibold no-underline ${m.palette.ins}`}>
            {showAuthorTag ? `${m.author}: ` : ''}
            {m.change.replacement}
          </ins>
          {m.change.note && (
            <span className={`text-xs italic ${m.palette.note}`}>({m.change.note})</span>
          )}
        </span>
      ))}
    </>
  );
}

export default function RecipeView({ recipe }: Props) {
  const [scale, setScale] = useState(1);
  const [unitSystem, setUnitSystem] = useState<'us' | 'metric'>('us');
  const [checkedIngredients, setCheckedIngredients] = useState<Record<string, boolean>>({});
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [showTimeline, setShowTimeline] = useState(false);
  const [eatAtTime, setEatAtTime] = useState('19:00');
  const [cookMode, setCookMode] = useState(false);
  const [cookFlatIndex, setCookFlatIndex] = useState(0);
  const [recipeQrDataUrl, setRecipeQrDataUrl] = useState<string>('');
  const [shoppingQrDataUrl, setShoppingQrDataUrl] = useState<string>('');
  const [triedCounts, setTriedCounts] = useState<Record<string, number>>({});
  const [triedVoted, setTriedVoted] = useState<Record<string, boolean>>({});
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
    if (recipe.footnotes) {
      init['footnotes'] = recipe.footnotes.ui.default_expanded;
    }
    return init;
  });

  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockSentinel, setWakeLockSentinel] = useState<WakeLockSentinel | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedAlt, setCopiedAlt] = useState(false);
  const [activeTimer, setActiveTimer] = useState<{ label: string; remaining: number; running: boolean } | null>(null);

  // Alterations state
  const [localAlterations, setLocalAlterations] = useState<RecipeAlteration[]>([]);
  const [remoteAlterations, setRemoteAlterations] = useState<RecipeAlteration[]>([]);
  const [selectedAlterationId, setSelectedAlterationId] = useState<string>('base');
  const [showAlterModal, setShowAlterModal] = useState(false);

  // Add alteration form state
  const firstPart = recipe.parts[0];
  const [altTitle, setAltTitle] = useState('');
  const [altAuthor, setAltAuthor] = useState('');
  const [agreedPublicFree, setAgreedPublicFree] = useState(false);
  const [draftChanges, setDraftChanges] = useState<AlterationChange[]>([]);
  const [targetPart, setTargetPart] = useState<number>(firstPart?.part ?? 1);
  const [targetType, setTargetType] = useState<'ingredient' | 'instruction'>('ingredient');
  const [targetIndex, setTargetIndex] = useState<number>(0);
  const [findPhrase, setFindPhrase] = useState<string>(firstPart?.ingredients[0]?.raw ?? '');
  const [replacementText, setReplacementText] = useState('');
  const [changeNote, setChangeNote] = useState('');
  const [submitStatus, setSubmitStatus] = useState<string | null>(null);

  const storagePrefix = `openkitchen:recipe:${recipe.slug}`;
  const localAltKey = `openkitchen:alterations:${recipe.slug}`;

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
      const savedAlts = localStorage.getItem(localAltKey);
      if (savedAlts) setLocalAlterations(JSON.parse(savedAlts));

      const params = new URLSearchParams(window.location.search);
      const altParam = params.get('alt');
      if (altParam) setSelectedAlterationId(altParam);
    } catch {
      // ignore storage errors
    }

    // Optional live community alterations endpoint (Cloudflare Pages Function / D1 if deployed)
    fetch(`/api/alterations?slug=${encodeURIComponent(recipe.slug)}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setRemoteAlterations(data);
      })
      .catch(() => {
        // Static-only mode: no API endpoint configured
      });
  }, [storagePrefix, localAltKey, recipe.slug]);

  const allAlterations = useMemo(() => {
    const byId = new Map<
      string,
      RecipeAlteration & { source: 'public' | 'local'; palette: AlterationPalette }
    >();
    const combined = [...(recipe.alterations ?? []), ...remoteAlterations];
    combined.forEach((alt) => {
      if (!byId.has(alt.id)) {
        const idx = byId.size;
        byId.set(alt.id, { ...alt, source: 'public', palette: getPaletteForAlteration(alt, idx) });
      }
    });
    localAlterations.forEach((alt) => {
      if (!byId.has(alt.id)) {
        const idx = byId.size;
        byId.set(alt.id, { ...alt, source: 'local', palette: getPaletteForAlteration(alt, idx) });
      }
    });
    return Array.from(byId.values());
  }, [recipe.alterations, remoteAlterations, localAlterations]);

  const activeAlterations = useMemo(() => {
    if (selectedAlterationId === 'base') return [];
    if (selectedAlterationId === 'all') return allAlterations;
    const single = allAlterations.find((a) => a.id === selectedAlterationId);
    return single ? [single] : [];
  }, [allAlterations, selectedAlterationId]);

  const activeAlteration = activeAlterations.length === 1 ? activeAlterations[0] : null;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (selectedAlterationId === 'base') {
      params.delete('alt');
    } else {
      params.set('alt', selectedAlterationId);
    }
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [selectedAlterationId]);

  const selectedTargetPartObj = useMemo(
    () => recipe.parts.find((p) => p.part === targetPart) ?? recipe.parts[0],
    [recipe.parts, targetPart],
  );

  const availableTargets = useMemo(() => {
    if (!selectedTargetPartObj) return [];
    if (targetType === 'ingredient') {
      return selectedTargetPartObj.ingredients.map((ing, idx) => ({
        index: idx,
        label: ing.raw,
      }));
    }
    return selectedTargetPartObj.instructions.map((inst, idx) => ({
      index: idx,
      label: `${inst.step}. ${inst.text}`,
      rawText: inst.text,
    }));
  }, [selectedTargetPartObj, targetType]);

  const syncDefaultFind = (partNum: number, kind: 'ingredient' | 'instruction', idx: number) => {
    const partObj = recipe.parts.find((p) => p.part === partNum);
    if (!partObj) return;
    if (kind === 'ingredient') {
      setFindPhrase(partObj.ingredients[idx]?.raw ?? '');
    } else {
      setFindPhrase(partObj.instructions[idx]?.text ?? '');
    }
  };

  const addDraftChange = () => {
    if (!replacementText.trim()) return;
    const change: AlterationChange = {
      part: targetPart,
      target_type: targetType,
      index: targetIndex,
      ...(findPhrase.trim() ? { find: findPhrase.trim() } : {}),
      replacement: replacementText.trim(),
      ...(changeNote.trim() ? { note: changeNote.trim() } : {}),
    };
    setDraftChanges((prev) => [...prev, change]);
    setReplacementText('');
    setChangeNote('');
  };

  const submitAlteration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreedPublicFree) return;

    const pendingChange: AlterationChange | null = replacementText.trim()
      ? {
          part: targetPart,
          target_type: targetType,
          index: targetIndex,
          ...(findPhrase.trim() ? { find: findPhrase.trim() } : {}),
          replacement: replacementText.trim(),
          ...(changeNote.trim() ? { note: changeNote.trim() } : {}),
        }
      : null;

    const finalChanges = pendingChange ? [...draftChanges, pendingChange] : draftChanges;
    if (finalChanges.length === 0) return;

    const nextIdx = allAlterations.length;
    const assignedColor = ALTERATION_PALETTES[nextIdx % ALTERATION_PALETTES.length].name as RecipeAlteration['color'];

    const newAlt: RecipeAlteration = {
      id: `alt-${Date.now().toString(36)}`,
      title: altTitle.trim() || `Alteration (${finalChanges.length} change${finalChanges.length > 1 ? 's' : ''})`,
      author: altAuthor.trim() || 'Anonymous',
      created_at: new Date().toISOString().slice(0, 10),
      color: assignedColor,
      tried_count: 0,
      agreed_public_free: true,
      license: 'CC0-1.0',
      changes: finalChanges,
    };

    const nextLocal = [newAlt, ...localAlterations];
    setLocalAlterations(nextLocal);
    try {
      localStorage.setItem(localAltKey, JSON.stringify(nextLocal));
    } catch {
      // ignore
    }

    // Try optional live submission endpoint if deployed
    try {
      const res = await fetch('/api/alterations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: recipe.slug, alteration: newAlt }),
      });
      if (res.ok) {
        setRemoteAlterations((prev) => [newAlt, ...prev]);
        setSubmitStatus('Published publicly and selected!');
      } else {
        setSubmitStatus('Saved and applied locally. Use "Copy Alteration JSON" to share into the public repo.');
      }
    } catch {
      setSubmitStatus('Saved and applied locally. Use "Copy Alteration JSON" to share into the public repo.');
    }

    setSelectedAlterationId(newAlt.id);
    setDraftChanges([]);
    setReplacementText('');
    setChangeNote('');
    setAltTitle('');
    setShowAlterModal(false);
  };

  const copyActiveAlterationJson = async () => {
    if (!activeAlteration) return;
    try {
      const { source: _source, palette: _palette, ...clean } = activeAlteration;
      await navigator.clipboard.writeText(JSON.stringify(clean, null, 2));
      setCopiedAlt(true);
      window.setTimeout(() => setCopiedAlt(false), 1800);
    } catch {
      // ignore
    }
  };

  const shoppingListHref = useMemo(() => {
    const params = new URLSearchParams();
    params.set('recipes', recipe.slug);
    if (scale !== 1) params.set('scale', String(scale));
    if (selectedAlterationId !== 'base' && selectedAlterationId !== 'all') {
      params.set('alt', selectedAlterationId);
    }
    return `/shopping-list?${params.toString()}`;
  }, [recipe.slug, scale, selectedAlterationId]);

  useEffect(() => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://openkitchen.todd0042.dev';
    const altParam =
      selectedAlterationId !== 'base' ? `?alt=${encodeURIComponent(selectedAlterationId)}` : '';
    const recipeFullUrl = `${origin}/recipes/${recipe.slug}${altParam}`;
    const shoppingFullUrl = `${origin}${shoppingListHref}`;

    QRCode.toDataURL(recipeFullUrl, { width: 132, margin: 1 })
      .then(setRecipeQrDataUrl)
      .catch(() => {});
    QRCode.toDataURL(shoppingFullUrl, { width: 132, margin: 1 })
      .then(setShoppingQrDataUrl)
      .catch(() => {});
  }, [recipe.slug, selectedAlterationId, shoppingListHref]);

  const flatCookSteps = useMemo(() => {
    return recipe.parts.flatMap((part) =>
      part.instructions.map((inst, idx) => ({
        part,
        inst,
        idx,
      })),
    );
  }, [recipe.parts]);

  const reverseTimeline = useMemo(() => {
    const items: { part: number; title: string; startLabel: string; durationLabel: string }[] = [];
    let cumulativeBack = 0;
    for (let i = recipe.parts.length - 1; i >= 0; i--) {
      const part = recipe.parts[i];
      const est = estimatePartMinutes(part);
      // Part 1 jerky dehydrating/marinating happens ahead; sequential dinner parts stack before dinner
      cumulativeBack += est.activeMin + est.passiveMin;
      items.unshift({
        part: part.part,
        title: part.title,
        startLabel: subtractMinutesFromTime(eatAtTime, cumulativeBack),
        durationLabel: est.label,
      });
    }
    return items;
  }, [recipe.parts, eatAtTime]);

  const markAlterationTried = async (altId: string) => {
    if (triedVoted[altId]) return;
    setTriedVoted((prev) => ({ ...prev, [altId]: true }));
    setTriedCounts((prev) => ({
      ...prev,
      [altId]: (prev[altId] ?? activeAlteration?.tried_count ?? 0) + 1,
    }));
    try {
      await fetch('/api/alterations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'tried', id: altId, slug: recipe.slug }),
      });
    } catch {
      // static fallback ignores network failure
    }
  };

  useEffect(() => {
    if (!cookMode) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCookMode(false);
      if (e.key === 'ArrowRight') {
        setCookFlatIndex((i) => Math.min(flatCookSteps.length - 1, i + 1));
      }
      if (e.key === 'ArrowLeft') {
        setCookFlatIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [cookMode, flatCookSteps.length]);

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
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <a href="/" className="no-print font-medium text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100">
                ← All Recipes
              </a>
              <span className="no-print text-stone-300 dark:text-stone-700">/</span>
              <span className="rounded-md border border-stone-200 px-2 py-0.5 font-medium text-stone-700 dark:border-stone-800 dark:text-stone-300">
                {recipe.classification.difficulty}
              </span>
              {recipe.classification.course.map((c) => (
                <span
                  key={c}
                  className="rounded-md bg-stone-100 px-2 py-0.5 font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-300"
                >
                  {c}
                </span>
              ))}
              {recipe.classification.proteins.map((p) => (
                <span
                  key={p}
                  className="rounded-md bg-stone-100 px-2 py-0.5 font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-300"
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
          </div>

          {/* Dual Top-of-Recipe QR Codes (Recipe + Shopping List) */}
          <div className="flex shrink-0 items-center gap-3 self-start">
            <div className="flex flex-col items-center rounded-xl border border-stone-200 bg-stone-50 p-2 text-center dark:border-stone-700 dark:bg-stone-950">
              {recipeQrDataUrl ? (
                <img
                  src={recipeQrDataUrl}
                  alt={`QR code for ${recipe.title} recipe`}
                  className="h-20 w-20 rounded bg-white p-0.5"
                />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded bg-white text-[10px] text-stone-400">
                  QR
                </div>
              )}
              <span className="mt-1 text-[10px] font-bold uppercase tracking-wider text-stone-700 dark:text-stone-300">
                Recipe QR
              </span>
            </div>

            <a
              href={shoppingListHref}
              className="flex flex-col items-center rounded-xl border border-stone-200 bg-stone-50 p-2 text-center transition hover:border-stone-400 dark:border-stone-700 dark:bg-stone-950 dark:hover:border-stone-500"
              title="Open Shopping List for this recipe"
            >
              {shoppingQrDataUrl ? (
                <img
                  src={shoppingQrDataUrl}
                  alt={`QR code for ${recipe.title} shopping list`}
                  className="h-20 w-20 rounded bg-white p-0.5"
                />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded bg-white text-[10px] text-stone-400">
                  QR
                </div>
              )}
              <span className="mt-1 text-[10px] font-bold uppercase tracking-wider text-stone-700 dark:text-stone-300">
                Shopping List QR
              </span>
            </a>
          </div>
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
              onClick={() => setUnitSystem((u) => (u === 'us' ? 'metric' : 'us'))}
              className="ml-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              Units: {unitSystem === 'us' ? 'US' : 'Metric'}
            </button>

            <button
              type="button"
              onClick={() => setAllSections(true)}
              className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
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
              onClick={() => {
                setCookFlatIndex(0);
                setCookMode(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700"
            >
              <ChefHat className="h-3.5 w-3.5" />
              Cook Mode
            </button>
            <button
              type="button"
              onClick={() => setShowTimeline((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                showTimeline
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  : 'border-stone-200 text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              Timeline
            </button>
            <a
              href={shoppingListHref}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              Shopping List
            </a>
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

        {/* Reverse Cook Timeline Panel */}
        {showTimeline && (
          <div className="no-print mt-4 rounded-xl border border-amber-200 bg-amber-50/50 p-4 text-xs dark:border-amber-900 dark:bg-amber-950/20">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-200">
                <CalendarClock className="h-4 w-4" />
                Reverse Cook Timeline
              </div>
              <label className="flex items-center gap-2 font-medium text-stone-700 dark:text-stone-300">
                Target Eat Time:
                <input
                  type="time"
                  value={eatAtTime}
                  onChange={(e) => setEatAtTime(e.target.value)}
                  className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs dark:border-amber-700 dark:bg-stone-900"
                />
              </label>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {reverseTimeline.map((item) => (
                <div
                  key={item.part}
                  className="rounded-lg border border-amber-200/80 bg-white p-2.5 dark:border-amber-900/60 dark:bg-stone-900"
                >
                  <p className="font-bold text-amber-800 dark:text-amber-300">
                    Start ~{item.startLabel}
                  </p>
                  <p className="mt-0.5 font-medium text-stone-800 dark:text-stone-200">
                    Part {item.part}: {item.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-stone-500">Est. {item.durationLabel}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Public Alterations Bar */}
        <div className="no-print mt-4 flex flex-col gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 dark:border-stone-800 dark:bg-stone-950/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="alterations-select"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-stone-200"
              >
                <GitBranch className="h-3.5 w-3.5" />
                Personal Alterations:
              </label>
              <select
                id="alterations-select"
                value={selectedAlterationId}
                onChange={(e) => setSelectedAlterationId(e.target.value)}
                className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
              >
                <option value="base">Original Recipe (No Alterations)</option>
                {allAlterations.length > 1 && (
                  <option value="all">
                    Overlay All Alterations ({allAlterations.length} color-coded)
                  </option>
                )}
                {allAlterations.map((alt) => (
                  <option key={alt.id} value={alt.id}>
                    [{alt.palette.label}] {alt.title} — {alt.author} ({alt.changes.length} change{alt.changes.length > 1 ? 's' : ''}) [{alt.source === 'public' ? 'Public' : 'Local'}]
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeAlteration && (
                <button
                  type="button"
                  onClick={copyActiveAlterationJson}
                  className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-300 bg-white px-2.5 py-1 text-xs font-medium text-fuchsia-800 hover:bg-fuchsia-50 dark:border-fuchsia-800 dark:bg-stone-900 dark:text-fuchsia-300"
                >
                  {copiedAlt ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedAlt ? 'Copied Alteration' : 'Copy Alteration JSON'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSubmitStatus(null);
                  setShowAlterModal((v) => !v);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-950 dark:hover:bg-stone-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Alteration
              </button>
            </div>
          </div>

          {activeAlterations.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-800 dark:text-stone-200">
              <div className="flex flex-wrap items-center gap-2">
                {activeAlterations.map((alt) => (
                  <span
                    key={alt.id}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${alt.palette.pill}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${alt.palette.dot}`} />
                    {alt.title} ({alt.author})
                  </span>
                ))}
                <span className="text-stone-600 dark:text-stone-400">
                  All ingredient &amp; step changes from an alteration share its color.
                </span>
              </div>
              {activeAlteration && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!!triedVoted[activeAlteration.id]}
                    onClick={() => markAlterationTried(activeAlteration.id)}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                      triedVoted[activeAlteration.id]
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200'
                    }`}
                  >
                    <ThumbsUp className="h-3 w-3" />
                    Tried &amp; Worked ({triedCounts[activeAlteration.id] ?? activeAlteration.tried_count ?? 0})
                  </button>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${activeAlteration.palette.pill}`}>
                    Public &amp; Free ({activeAlteration.license})
                  </span>
                </div>
              )}
            </div>
          )}

          {submitStatus && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{submitStatus}</p>
          )}
        </div>
      </header>

      {/* Add Personal Alteration Drawer */}
      {showAlterModal && (
        <section className="no-print rounded-2xl border-2 border-fuchsia-300 bg-white p-5 shadow-md dark:border-fuchsia-800 dark:bg-stone-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Add a Public Personal Alteration
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                Changes appear inline with crossed-out original text followed by your alteration in highlight color.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAlterModal(false)}
              className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
              aria-label="Close alteration form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={submitAlteration} className="mt-4 space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-stone-700 dark:text-stone-300">
                  Alteration Name
                </label>
                <input
                  type="text"
                  value={altTitle}
                  onChange={(e) => setAltTitle(e.target.value)}
                  placeholder="e.g., Extra Ginger + 24h Dry Brine"
                  className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-stone-900 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-stone-700 dark:text-stone-300">
                  Your Name / Handle (optional)
                </label>
                <input
                  type="text"
                  value={altAuthor}
                  onChange={(e) => setAltAuthor(e.target.value)}
                  placeholder="Anonymous"
                  className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-stone-900 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
                />
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-3.5 dark:border-stone-800 dark:bg-stone-950">
              <p className="font-semibold text-stone-800 dark:text-stone-200">
                1. Pick an ingredient or step to alter
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  value={targetPart}
                  onChange={(e) => {
                    const nextPart = Number(e.target.value);
                    setTargetPart(nextPart);
                    setTargetIndex(0);
                    syncDefaultFind(nextPart, targetType, 0);
                  }}
                  className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 dark:border-stone-700 dark:bg-stone-900"
                >
                  {recipe.parts.map((p) => (
                    <option key={p.part} value={p.part}>
                      Part {p.part}: {p.title}
                    </option>
                  ))}
                </select>

                <select
                  value={targetType}
                  onChange={(e) => {
                    const nextType = e.target.value as 'ingredient' | 'instruction';
                    setTargetType(nextType);
                    setTargetIndex(0);
                    syncDefaultFind(targetPart, nextType, 0);
                  }}
                  className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 dark:border-stone-700 dark:bg-stone-900"
                >
                  <option value="ingredient">Ingredient</option>
                  <option value="instruction">Instruction Step</option>
                </select>

                <select
                  value={targetIndex}
                  onChange={(e) => {
                    const nextIdx = Number(e.target.value);
                    setTargetIndex(nextIdx);
                    syncDefaultFind(targetPart, targetType, nextIdx);
                  }}
                  className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 dark:border-stone-700 dark:bg-stone-900"
                >
                  {availableTargets.map((t) => (
                    <option key={t.index} value={t.index}>
                      {t.label.slice(0, 65)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-stone-600 dark:text-stone-400">
                    Words to cross out (leave full line or narrow to a phrase)
                  </label>
                  <input
                    type="text"
                    value={findPhrase}
                    onChange={(e) => setFindPhrase(e.target.value)}
                    className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 dark:border-stone-700 dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-stone-600 dark:text-stone-400">
                    Your alteration (shown in color after crossout)
                  </label>
                  <input
                    type="text"
                    value={replacementText}
                    onChange={(e) => setReplacementText(e.target.value)}
                    placeholder="e.g., 2 tsp Mizkan Rice Vinegar + 1/2 tsp fresh grated ginger"
                    className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 dark:border-stone-700 dark:bg-stone-900"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  placeholder="Optional reason/note (e.g., brightens the teriyaki)"
                  className="flex-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 dark:border-stone-700 dark:bg-stone-900"
                />
                <button
                  type="button"
                  onClick={addDraftChange}
                  disabled={!replacementText.trim()}
                  className="rounded-lg border border-fuchsia-300 bg-fuchsia-50 px-3 py-1.5 font-semibold text-fuchsia-800 hover:bg-fuchsia-100 disabled:opacity-40 dark:border-fuchsia-800 dark:bg-fuchsia-950/60 dark:text-fuchsia-300"
                >
                  + Queue Another Change
                </button>
              </div>
            </div>

            {draftChanges.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-semibold text-stone-700 dark:text-stone-300">
                  Queued changes ({draftChanges.length}):
                </p>
                {draftChanges.map((ch, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 dark:border-stone-800 dark:bg-stone-950"
                  >
                    <span>
                      Part {ch.part} ({ch.target_type} #{ch.index + 1}):{' '}
                      <del className="text-stone-400">{ch.find || 'Full line'}</del>{' '}
                      <span className="font-semibold text-fuchsia-700 dark:text-fuchsia-300">
                        {ch.replacement}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftChanges((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-rose-600 hover:text-rose-700"
                      aria-label="Remove queued change"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Mandatory Public & Free License Agreement */}
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-stone-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-stone-200">
              <input
                type="checkbox"
                required
                checked={agreedPublicFree}
                onChange={(e) => setAgreedPublicFree(e.target.checked)}
                className="mt-0.5 rounded border-stone-400 accent-fuchsia-700"
              />
              <span>
                <strong>Required Open License Agreement:</strong> I agree that my personal alteration is contributed to OpenKitchen to be{' '}
                <strong>100% publicly available and completely free of charge</strong> (CC0 / Public Domain) for anyone to view, use, and share with no paywalls or gatekeeping.
              </span>
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAlterModal(false)}
                className="rounded-lg border border-stone-200 px-3.5 py-2 font-medium text-stone-700 dark:border-stone-700 dark:text-stone-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!agreedPublicFree || (draftChanges.length === 0 && !replacementText.trim())}
                className="rounded-lg bg-fuchsia-700 px-4 py-2 font-semibold text-white hover:bg-fuchsia-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Save &amp; Apply Alteration
              </button>
            </div>
          </form>
        </section>
      )}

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
                        const ingMatches: MatchedAlteration[] = [];
                        for (const alt of activeAlterations) {
                          for (const c of alt.changes) {
                            if (c.part === part.part && c.target_type === 'ingredient' && c.index === idx) {
                              ingMatches.push({
                                change: c,
                                palette: alt.palette,
                                author: alt.author,
                                title: alt.title,
                              });
                            }
                          }
                        }
                        const baseIngText = formatIngredientText(ing, scale, unitSystem);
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
                                {renderAlteredText(baseIngText, ingMatches, activeAlterations.length > 1)}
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
                      {part.instructions.map((inst, idx) => {
                        const stepKey = `${part.part}-step-${inst.step}`;
                        const done = !!checkedSteps[stepKey];
                        const timer = extractTimerSeconds(inst.text);
                        const stepMatches: MatchedAlteration[] = [];
                        for (const alt of activeAlterations) {
                          for (const c of alt.changes) {
                            if (c.part === part.part && c.target_type === 'instruction' && c.index === idx) {
                              stepMatches.push({
                                change: c,
                                palette: alt.palette,
                                author: alt.author,
                                title: alt.title,
                              });
                            }
                          }
                        }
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
                                  {renderAlteredText(formatStepTextUnits(inst.text, unitSystem), stepMatches, activeAlterations.length > 1)}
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

        {/* Footnotes */}
        {recipe.footnotes && (
          <section
            id="footnotes"
            className="scroll-mt-20 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs dark:border-stone-800 dark:bg-stone-900"
          >
            <button
              type="button"
              onClick={() => toggleSection('footnotes')}
              aria-expanded={expandedSections['footnotes'] ?? true}
              className="flex w-full items-center justify-between bg-stone-50/80 px-5 py-4 text-left hover:bg-stone-100/80 dark:bg-stone-950/60 dark:hover:bg-stone-800/60"
            >
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-stone-900 sm:text-lg dark:text-stone-100">
                  {recipe.footnotes.title}
                </h2>
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  ({recipe.footnotes.notes.length} footnotes)
                </span>
              </div>
              <span className="no-print text-stone-400">
                {expandedSections['footnotes'] ? (
                  <ChevronDown className="h-5 w-5" />
                ) : (
                  <ChevronRight className="h-5 w-5" />
                )}
              </span>
            </button>
            <div className={`${expandedSections['footnotes'] ? 'block' : 'hidden'} print-expand border-t border-stone-200 px-5 py-4 text-sm dark:border-stone-800`}>
              <ol className="space-y-2.5 text-stone-700 dark:text-stone-300">
                {recipe.footnotes.notes.map((fn, idx) => (
                  <li key={idx}>
                    <span className="mr-1.5 font-mono text-xs font-bold text-stone-500 dark:text-stone-400">
                      [{idx + 1}]
                    </span>
                    <strong className="text-stone-900 dark:text-stone-100">{fn.label}:</strong>{' '}
                    {fn.text}
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )}
      </div>

      {/* Full-Screen Step-by-Step Cook Mode */}
      {cookMode && flatCookSteps[cookFlatIndex] && (() => {
        const current = flatCookSteps[cookFlatIndex];
        const timer = extractTimerSeconds(current.inst.text);
        const stepMatches: MatchedAlteration[] = [];
        for (const alt of activeAlterations) {
          for (const c of alt.changes) {
            if (
              c.part === current.part.part &&
              c.target_type === 'instruction' &&
              c.index === current.idx
            ) {
              stepMatches.push({
                change: c,
                palette: alt.palette,
                author: alt.author,
                title: alt.title,
              });
            }
          }
        }

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Step-by-step Cook Mode"
            className="no-print fixed inset-0 z-50 flex flex-col bg-stone-950 text-stone-100"
          >
            <div className="flex items-center justify-between border-b border-stone-800 px-5 py-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Part {current.part.part}: {current.part.title}
                </p>
                <p className="text-xs text-stone-400">
                  Step {cookFlatIndex + 1} of {flatCookSteps.length} · {recipe.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCookMode(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-700 px-3 py-1.5 text-xs font-semibold text-stone-200 hover:bg-stone-800"
              >
                <X className="h-4 w-4" />
                Exit Cook Mode
              </button>
            </div>

            <div className="mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 gap-6 overflow-y-auto p-6 lg:grid-cols-[1.5fr_1fr] lg:items-center">
              <div className="space-y-5">
                <span className="inline-block rounded-full bg-amber-600/20 px-3 py-1 text-xs font-bold text-amber-300">
                  Step {current.inst.step}
                </span>
                <p className="text-2xl font-bold leading-snug text-white sm:text-3xl">
                  {renderAlteredText(
                    formatStepTextUnits(current.inst.text, unitSystem),
                    stepMatches,
                    activeAlterations.length > 1,
                  )}
                </p>

                <div className="flex flex-wrap items-center gap-3">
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
                      className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-500"
                    >
                      <Clock className="h-4 w-4" />
                      Start {timer.label} Timer
                    </button>
                  )}
                  {activeTimer && (
                    <span className="rounded-xl border border-amber-700 bg-amber-950/60 px-4 py-2.5 font-mono text-sm font-bold text-amber-200">
                      {activeTimer.remaining === 0 ? 'DONE!' : formatClock(activeTimer.remaining)}
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-stone-800 bg-stone-900 p-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400">
                  Part {current.part.part} Ingredients ({scale}x)
                </h3>
                <ul className="mt-3 space-y-2 text-sm text-stone-200">
                  {current.part.ingredients.map((ing, i) => (
                    <li key={i} className="border-b border-stone-800/80 pb-1.5 last:border-none">
                      {formatIngredientText(ing, scale, unitSystem)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-stone-800 px-5 py-4">
              <button
                type="button"
                disabled={cookFlatIndex === 0}
                onClick={() => setCookFlatIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-2 rounded-xl border border-stone-700 px-5 py-3 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </button>
              <button
                type="button"
                onClick={() =>
                  cookFlatIndex < flatCookSteps.length - 1
                    ? setCookFlatIndex((i) => i + 1)
                    : setCookMode(false)
                }
                className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-6 py-3 text-sm font-bold text-white hover:bg-amber-500"
              >
                {cookFlatIndex < flatCookSteps.length - 1 ? 'Next Step' : 'Finish Cooking'}
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
