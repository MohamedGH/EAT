import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Apple, Calculator, Check, ChevronDown, Clock, Coffee, Minus, Plus, Scale, Search, Sparkles, Utensils, X } from 'lucide-react';
import type {
  CatalogItem,
  IntakeCategory,
  IntakeEntry,
  MealMoment,
  WeightMode,
} from '../types/nutrition';
import type { NewEntryPayload } from '../hooks/useNutritionStore';
import {
  computeAutoWeight,
  computeEntryMetrics,
  formatWeightUnit,
  getDefaultMealMomentForHour,
  MEAL_MOMENT_LABELS,
} from '../utils/nutrition';

interface EntryComposerProps {
  mode: 'panel' | 'modal';
  isOpen: boolean;
  onClose?: () => void;
  catalog: CatalogItem[];
  defaultDateKey: string;
  editingEntry?: IntakeEntry | null;
  prefillItem?: CatalogItem | null;
  prefillQuantity?: number;
  prefillWeightMode?: WeightMode;
  prefillManualWeight?: number;
  prefillMealMoment?: MealMoment;
  prefillMealId?: string | null;
  prefillMealTime?: string | null;
  prefillCategory?: IntakeCategory;
  returnFocusTarget?: HTMLElement | null;
  onSubmit: (payload: NewEntryPayload, editingId?: string) => Promise<string | null>;
}

function getCurrentTimeStr(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function EntryComposer({
  mode,
  isOpen,
  onClose,
  catalog,
  defaultDateKey,
  editingEntry,
  prefillItem,
  prefillQuantity = 1,
  prefillWeightMode = 'auto',
  prefillManualWeight = 100,
  prefillMealMoment = getDefaultMealMomentForHour(new Date().getHours()),
  prefillMealId = null,
  prefillMealTime = null,
  prefillCategory = 'food',
  returnFocusTarget,
  onSubmit,
}: EntryComposerProps) {
  const [category, setCategory] = useState<IntakeCategory>(prefillCategory);
  const [mealId, setMealId] = useState<string | undefined>(prefillMealId ?? undefined);
  const [name, setName] = useState('');
  const [mealMoment, setMealMoment] = useState<MealMoment>(() => getDefaultMealMomentForHour(new Date().getHours()));
  const [dateKey, setDateKey] = useState(defaultDateKey);
  const [timeStr, setTimeStr] = useState(getCurrentTimeStr);
  const [quantity, setQuantity] = useState('1');
  const [unitLabel, setUnitLabel] = useState('portion');
  const [unitWeight, setUnitWeight] = useState('100');
  const [weightMode, setWeightMode] = useState<WeightMode>('auto');
  const [manualWeight, setManualWeight] = useState('100');
  const [kcalPer100, setKcalPer100] = useState('150');
  const [nutritionSource, setNutritionSource] = useState<CatalogItem['nutritionSource']>();
  const [nutritionSourceReference, setNutritionSourceReference] = useState<string>();
  const [nutritionRetrievedAt, setNutritionRetrievedAt] = useState<string>();
  const [micronutrientsPer100, setMicronutrientsPer100] = useState<CatalogItem['micronutrientsPer100']>();
  const [macronutrientsPer100, setMacronutrientsPer100] = useState<CatalogItem['macronutrientsPer100']>();
  const [additionalNutrientsPer100, setAdditionalNutrientsPer100] = useState<CatalogItem['additionalNutrientsPer100']>();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (editingEntry) {
      setCategory(editingEntry.category);
      setMealId(editingEntry.mealId);
      setName(editingEntry.name);
      setMealMoment(editingEntry.mealMoment);
      setDateKey(editingEntry.dateKey);
      setTimeStr(editingEntry.timeStr);
      setQuantity(String(editingEntry.quantity));
      setUnitLabel(editingEntry.unitLabel);
      setUnitWeight(String(editingEntry.unitWeight));
      setWeightMode(editingEntry.weightMode);
      setManualWeight(String(editingEntry.totalWeight));
      setKcalPer100(String(editingEntry.kcalPer100));
      setNutritionSource(editingEntry.nutritionSource);
      setNutritionSourceReference(editingEntry.nutritionSourceReference);
      setNutritionRetrievedAt(editingEntry.nutritionRetrievedAt);
      setMicronutrientsPer100(editingEntry.micronutrientsPer100);
      setMacronutrientsPer100(editingEntry.macronutrientsPer100);
      setAdditionalNutrientsPer100(editingEntry.additionalNutrientsPer100);
      setErrorMsg(null);
      setShowSuggestions(false);
      return;
    }

    if (prefillItem) {
      applyCatalogItem(prefillItem, prefillQuantity);
      if (prefillWeightMode === 'manual') {
        setWeightMode('manual');
        setManualWeight(String(prefillManualWeight));
      }
      setMealMoment(prefillMealMoment);
      setMealId(prefillMealId ?? undefined);
      setCategory(prefillCategory);
      setDateKey(defaultDateKey);
      setTimeStr(prefillMealTime ?? getCurrentTimeStr());
      setErrorMsg(null);
      return;
    }

    setNutritionSource(undefined);
    setNutritionSourceReference(undefined);
    setNutritionRetrievedAt(undefined);
    setMicronutrientsPer100(undefined);
    setMacronutrientsPer100(undefined);
    setAdditionalNutrientsPer100(undefined);
    setMealId(prefillMealId ?? undefined);
    setCategory(prefillCategory);
    setDateKey(defaultDateKey);
    setTimeStr(prefillMealTime ?? getCurrentTimeStr());
    setQuantity('1');
    setMealMoment(getDefaultMealMomentForHour(new Date().getHours()));
  }, [editingEntry, prefillItem, prefillQuantity, prefillWeightMode, prefillManualWeight, prefillMealMoment, prefillMealId, prefillMealTime, prefillCategory, defaultDateKey]);

  useLayoutEffect(() => {
    if (mode !== 'modal' || !isOpen) return;

    previousFocusRef.current = returnFocusTarget?.isConnected
      ? returnFocusTarget
      : document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusableSelector = [
      'a[href]',
      'button:not([disabled])',
      'input:not([disabled]):not([type="hidden"])',
      'select:not([disabled])',
      'textarea:not([disabled])',
      'summary',
      '[tabindex]:not([tabindex="-1"])',
    ].join(',');
    dialogRef.current?.querySelector<HTMLElement>('#entry-name-modal')
      ?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }

      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector))
        .filter((element) => {
          const insideClosedDetails = element.closest('details:not([open])')
            && element.tagName !== 'SUMMARY';
          const style = window.getComputedStyle(element);
          return !insideClosedDetails
            && style.display !== 'none'
            && style.visibility !== 'hidden'
            && !element.closest('[hidden], [aria-hidden="true"]')
            && element.getClientRects().length > 0;
        });
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus({ preventScroll: true });
      }
    };
  }, [mode, isOpen, returnFocusTarget]);

  const filteredSuggestions = useMemo(() => {
    const queryText = name.trim().toLocaleLowerCase('fr');
    return catalog
      .filter((item) => item.category === category)
      .filter((item) => !queryText || item.name.toLocaleLowerCase('fr').includes(queryText))
      .slice(0, 7);
  }, [catalog, category, name]);

  const parsedQty = Number(quantity.replace(',', '.')) || 0;
  const parsedUnitWeight = Number(unitWeight.replace(',', '.')) || 0;
  const parsedManualWeight = Number(manualWeight.replace(',', '.')) || 0;
  const parsedKcalPer100 = Number(kcalPer100.replace(',', '.'));
  const safeKcalPer100 = Number.isFinite(parsedKcalPer100) ? parsedKcalPer100 : 0;
  const autoWeight = computeAutoWeight(parsedQty, parsedUnitWeight);
  const { totalWeight, totalCalories } = computeEntryMetrics({
    quantity: parsedQty,
    unitWeight: parsedUnitWeight,
    weightMode,
    manualWeight: parsedManualWeight,
    kcalPer100: safeKcalPer100,
  });
  const weightUnit = formatWeightUnit(category);
  const canSubmit = name.trim().length > 0
    && name.trim().length <= 120
    && Number.isFinite(parsedQty) && parsedQty > 0 && parsedQty <= 1000
    && Number.isFinite(parsedUnitWeight) && parsedUnitWeight >= 1 && parsedUnitWeight <= 5000
    && unitLabel.trim().length <= 32
    && Number.isFinite(totalWeight) && totalWeight >= 1 && totalWeight <= 50000
    && Number.isFinite(parsedKcalPer100) && safeKcalPer100 >= 0 && safeKcalPer100 <= 950
    && Number.isFinite(totalCalories) && totalCalories >= 0 && totalCalories <= 50000;

  function applyCatalogItem(item: CatalogItem, qty = parsedQty || 1) {
    setCategory(item.category);
    setQuantity(String(qty));
    setName(item.name);
    setUnitLabel(item.unitLabel);
    setUnitWeight(String(item.defaultWeightPerUnit));
    setKcalPer100(String(item.kcalPer100));
    setNutritionSource(item.nutritionSource);
    setNutritionSourceReference(item.nutritionSourceReference);
    setNutritionRetrievedAt(item.nutritionRetrievedAt);
    setMicronutrientsPer100(item.micronutrientsPer100);
    setMacronutrientsPer100(item.macronutrientsPer100);
    setAdditionalNutrientsPer100(item.additionalNutrientsPer100);
    setWeightMode('auto');
    setManualWeight(String(computeAutoWeight(qty, item.defaultWeightPerUnit)));
    setShowSuggestions(false);
    setErrorMsg(null);
  }

  const stepQuantity = (delta: number) => {
    const next = Math.min(1000, Math.max(0.5, Math.round((parsedQty + delta) * 2) / 2));
    setQuantity(String(next));
    if (weightMode === 'auto') setManualWeight(String(computeAutoWeight(next, parsedUnitWeight)));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('Choisissez un aliment ou saisissez son nom.');
      return;
    }
    if (!canSubmit) {
      setErrorMsg('Vérifiez la quantité, le poids et les valeurs nutritionnelles.');
      return;
    }

    setSubmitting(true);
    const payload: NewEntryPayload = {
      name: name.trim(),
      ...(mealId ? { mealId } : {}),
      category,
      mealMoment,
      dateKey,
      timeStr,
      quantity: parsedQty,
      unitLabel: unitLabel.trim() || (category === 'drink' ? 'verre' : 'portion'),
      unitWeight: parsedUnitWeight,
      weightMode,
      totalWeight,
      kcalPer100: safeKcalPer100,
      totalCalories,
      ...(micronutrientsPer100 ? { micronutrientsPer100 } : {}),
      ...(macronutrientsPer100 ? { macronutrientsPer100 } : {}),
      ...(additionalNutrientsPer100 ? { additionalNutrientsPer100 } : {}),
      ...(nutritionSource ? { nutritionSource } : {}),
      ...(nutritionSourceReference ? { nutritionSourceReference } : {}),
      ...(nutritionRetrievedAt ? { nutritionRetrievedAt } : {}),
    };

    try {
      const error = await onSubmit(payload, editingEntry?.id);
      if (error) {
        setErrorMsg(error);
        return;
      }

      if (!editingEntry) {
        setName('');
        setQuantity('1');
        setWeightMode('auto');
        setTimeStr(getCurrentTimeStr());
      }
      if (mode === 'modal') onClose?.();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Impossible d'enregistrer cette prise. Réessayez.");
    } finally {
      setSubmitting(false);
    }
  };

  if (mode === 'modal' && !isOpen) return null;

  const formContent = (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.13em] text-[#3d714b]">
            <Sparkles className="h-3.5 w-3.5" /> Saisie rapide
          </div>
          <h2 id={`entry-composer-title-${mode}`} className="mt-1 font-display text-xl font-bold tracking-tight text-[#1d3325]">
            {editingEntry ? 'Modifier cette prise' : 'Qu’avez-vous consommé ?'}
          </h2>
          <p id={`entry-composer-description-${mode}`} className="mt-1 text-xs leading-5 text-[#7b887d]">Choisissez un aliment, ajustez la quantité et laissez CarnetCal faire le calcul.</p>
        </div>
        {mode === 'modal' && onClose && (
          <button type="button" onClick={onClose} aria-label="Fermer le formulaire" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#e4eadf] bg-white text-[#7b887d] transition hover:bg-[#f7f8f3] hover:text-[#1d3325]">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[#f1f3ed]/80 p-1.5" role="group" aria-label="Type de prise">
        <button type="button" onClick={() => { setCategory('food'); if (unitLabel === 'verre' || unitLabel === 'tasse') setUnitLabel('portion'); }} aria-pressed={category === 'food'} className={`flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-bold transition-all ${category === 'food' ? 'bg-white text-[#194c31] shadow-sm' : 'text-[#7b887d] hover:text-[#263b2d]'}`}>
          <Utensils className="h-4 w-4" /> Aliment / plat
        </button>
        <button type="button" onClick={() => { setCategory('drink'); if (unitLabel === 'portion' || unitLabel === 'pièce') setUnitLabel('verre'); }} aria-pressed={category === 'drink'} className={`flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-bold transition-all ${category === 'drink' ? 'bg-white text-sky-800 shadow-sm' : 'text-[#7b887d] hover:text-[#263b2d]'}`}>
          <Coffee className="h-4 w-4" /> Boisson
        </button>
      </div>

      <div className="relative">
        <label htmlFor={`entry-name-${mode}`} className="field-label">{category === 'drink' ? 'Quelle boisson ?' : 'Quel aliment ou plat ?'}</label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id={`entry-name-${mode}`}
            type="text"
            autoFocus={mode === 'modal'}
            maxLength={120}
            aria-autocomplete="list"
            aria-expanded={showSuggestions && filteredSuggestions.length > 0}
            aria-controls={`entry-suggestions-${mode}`}
            value={name}
            onFocus={() => setShowSuggestions(true)}
            onChange={(event) => { setName(event.target.value); setShowSuggestions(true); }}
            placeholder={category === 'drink' ? 'Ex. : Eau, café, jus d’orange…' : 'Ex. : Pomme, pâtes, poulet…'}
            autoComplete="off"
            required
            className="field-control pl-10 pr-4"
          />
        </div>
        {showSuggestions && (
          <div id={`entry-suggestions-${mode}`} className="absolute left-0 right-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border border-[#e4eadf] bg-white shadow-[0_16px_38px_rgba(15,35,23,.14)]">
            <div className="flex items-center justify-between bg-[#f7f8f3]/80 px-3.5 py-2">
              <span className="text-[10px] font-bold uppercase tracking-wide text-[#7b887d]">{name.trim() ? 'Suggestions correspondantes' : 'Choix fréquents'}</span>
              <button type="button" onClick={() => setShowSuggestions(false)} className="text-[10px] font-bold text-[#286444] hover:text-[#173d2b]">Fermer</button>
            </div>
            {filteredSuggestions.length > 0 ? filteredSuggestions.map((item) => (
              <button key={item.id} type="button" onClick={() => applyCatalogItem(item)} className="flex w-full items-center gap-3 border-t border-[#edf0e8] px-3.5 py-2.5 text-left transition hover:bg-[#edf4e8]/60">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${item.category === 'drink' ? 'bg-sky-50 text-sky-700' : 'bg-[#edf4e8] text-[#286444]'}`}>
                  {item.category === 'drink' ? <Coffee className="h-4 w-4" /> : <Apple className="h-4 w-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-bold text-[#263b2d]">{item.name}</span>
                  <span className="mt-0.5 block text-[10px] text-[#7b887d]">{item.defaultWeightPerUnit} {formatWeightUnit(item.category)} / {item.unitLabel}</span>
                </span>
                <span className="shrink-0 font-mono-num text-[10px] font-bold text-[#68766b]">{item.kcalPer100} kcal/100</span>
              </button>
            )) : (
              <div className="px-4 py-4 text-xs text-[#7b887d]">Aucune correspondance. Vous pouvez saisir ce nom librement.</div>
            )}
          </div>
        )}
        {!showSuggestions && !editingEntry && !name && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {catalog.filter((item) => item.category === category).slice(0, 4).map((item) => (
              <button key={item.id} type="button" onClick={() => applyCatalogItem(item)} className="rounded-full border border-[#e4eadf] bg-white px-3 py-1.5 text-[10px] font-semibold text-[#68766b] transition hover:border-[#d2e2ca] hover:bg-[#edf4e8] hover:text-[#194c31]">{item.name}</button>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-[22px] border border-[#e4eadf] bg-gradient-to-br from-white to-slate-50/80 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <label htmlFor={`entry-qty-${mode}`} className="field-label">Quantité consommée</label>
            <div className="text-[10px] text-slate-400">Par {unitLabel || 'unité'}</div>
          </div>
          <div className="flex h-12 items-center overflow-hidden rounded-xl border border-[#e4eadf] bg-white shadow-sm">
            <button type="button" onClick={() => stepQuantity(-0.5)} aria-label="Diminuer la quantité" className="flex h-12 w-11 items-center justify-center text-[#7b887d] transition hover:bg-[#f7f8f3] hover:text-[#1d3325]"><Minus className="h-4 w-4" /></button>
            <input id={`entry-qty-${mode}`} type="number" step="0.01" min="0.01" max="1000" value={quantity} onChange={(event) => { setQuantity(event.target.value); if (weightMode === 'auto') setManualWeight(String(computeAutoWeight(Number(event.target.value.replace(',', '.')) || 0, parsedUnitWeight))); }} required className="h-12 w-[72px] border-x border-[#edf0e8] bg-transparent text-center font-mono-num text-lg font-bold text-[#1d3325] outline-none" />
            <button type="button" onClick={() => stepQuantity(0.5)} aria-label="Augmenter la quantité" className="flex h-12 w-11 items-center justify-center text-[#7b887d] transition hover:bg-[#f7f8f3] hover:text-[#1d3325]"><Plus className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-white px-3 py-2.5">
            <span className="block text-[10px] font-semibold text-slate-400">{category === 'drink' ? 'Volume estimé' : 'Poids estimé'}</span>
            <span className="mt-1 block font-mono-num text-base font-bold text-[#263b2d]">{totalWeight.toLocaleString('fr-FR')} <span className="text-[10px] font-semibold text-slate-400">{weightUnit}</span></span>
          </div>
          <div className="rounded-xl bg-[#edf4e8] px-3 py-2.5">
            <span className="block text-[10px] font-semibold text-[#3d714b]/70">Apport estimé</span>
            <span data-testid="computed-calories-readout" className="mt-1 block font-mono-num text-base font-bold text-[#194c31]">{totalCalories.toLocaleString('fr-FR')} <span className="text-[10px] font-semibold text-[#3d714b]/60">kcal</span></span>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-2 text-[10px] text-[#7b887d]">
          <Calculator className="h-3.5 w-3.5 text-[#3d714b]" />
          <span>Calcul automatique à partir de la quantité et de la valeur nutritionnelle.</span>
        </div>
      </div>

      <details className="group rounded-2xl border border-[#e4eadf] bg-white">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2 text-xs font-bold text-[#536357]"><Scale className="h-4 w-4 text-[#7b887d]" /> Ajuster les détails</span>
          <ChevronDown className="h-4 w-4 text-slate-400 transition group-open:rotate-180" />
        </summary>
        <div className="space-y-4 border-t border-[#edf0e8] px-4 pb-4 pt-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`entry-unit-${mode}`} className="field-label">Unité</label>
              <input id={`entry-unit-${mode}`} value={unitLabel} onChange={(event) => setUnitLabel(event.target.value)} maxLength={32} placeholder="portion, verre…" className="field-control" />
            </div>
            <div>
              <label htmlFor={`entry-unit-weight-${mode}`} className="field-label">{category === 'drink' ? 'Volume / unité (ml)' : 'Poids / unité (g)'}</label>
              <input id={`entry-unit-weight-${mode}`} type="number" step="any" min="1" max="5000" value={unitWeight} onChange={(event) => { setUnitWeight(event.target.value); if (weightMode === 'auto') setManualWeight(String(computeAutoWeight(parsedQty, Number(event.target.value.replace(',', '.')) || 0))); }} className="field-control font-mono-num" />
            </div>
          </div>

          <div>
            <span className="field-label">Calcul du poids / volume total</span>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f1f3ed]/80 p-1">
              <button type="button" onClick={() => setWeightMode('auto')} aria-pressed={weightMode === 'auto'} className={`min-h-9 rounded-lg text-xs font-bold transition ${weightMode === 'auto' ? 'bg-white text-[#194c31] shadow-sm' : 'text-[#7b887d]'}`}>Automatique</button>
              <button type="button" onClick={() => { setWeightMode('manual'); setManualWeight(String(autoWeight || 100)); }} aria-pressed={weightMode === 'manual'} className={`min-h-9 rounded-lg text-xs font-bold transition ${weightMode === 'manual' ? 'bg-white text-[#194c31] shadow-sm' : 'text-[#7b887d]'}`}>Saisie manuelle</button>
            </div>
            {weightMode === 'manual' && (
              <div className="mt-2">
                <label htmlFor={`entry-manual-weight-${mode}`} className="field-label">Poids ou volume réel ({weightUnit})</label>
                <input id={`entry-manual-weight-${mode}`} type="number" min="1" max="50000" step="any" value={manualWeight} onChange={(event) => setManualWeight(event.target.value)} className="field-control font-mono-num" />
              </div>
            )}
          </div>

          <div>
            <label htmlFor={`entry-kcal100-${mode}`} className="field-label">Valeur nutritionnelle (kcal / 100 {weightUnit})</label>
            <input id={`entry-kcal100-${mode}`} type="number" min="0" max="950" step="any" value={kcalPer100} onChange={(event) => setKcalPer100(event.target.value)} className="field-control font-mono-num" />
            <p className="mt-1.5 text-[10px] leading-4 text-slate-400">Vous pouvez corriger cette valeur si l’étiquette ou la recette indique une autre valeur.</p>
          </div>
        </div>
      </details>

      <details className="group rounded-2xl border border-[#e4eadf] bg-white">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2 text-xs font-bold text-[#536357]"><Clock className="h-4 w-4 text-[#7b887d]" /> Date et moment du repas</span>
          <ChevronDown className="h-4 w-4 text-slate-400 transition group-open:rotate-180" />
        </summary>
        <div className="grid grid-cols-2 gap-3 border-t border-[#edf0e8] px-4 pb-4 pt-3">
          <div>
            <label htmlFor={`entry-date-${mode}`} className="field-label">Date</label>
            <input id={`entry-date-${mode}`} type="date" value={dateKey} onChange={(event) => setDateKey(event.target.value)} required className="field-control" />
          </div>
          <div>
            <label htmlFor={`entry-time-${mode}`} className="field-label">Heure</label>
            <input id={`entry-time-${mode}`} type="time" value={timeStr} onChange={(event) => setTimeStr(event.target.value)} required className="field-control font-mono-num" />
          </div>
          <div className="col-span-2">
            <label htmlFor={`entry-moment-${mode}`} className="field-label">Moment</label>
            <select id={`entry-moment-${mode}`} value={mealMoment} onChange={(event) => setMealMoment(event.target.value as MealMoment)} className="field-control">
              {Object.entries(MEAL_MOMENT_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
        </div>
      </details>

      {errorMsg && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-semibold leading-5 text-rose-800">{errorMsg}</p>}

      <div className="sticky bottom-0 -mx-4 -mb-4 flex gap-2 border-t border-[#e6ece2] bg-[#fbfdfb]/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md sm:static sm:mx-0 sm:mb-0 sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-4">
        {editingEntry && onClose && <button type="button" onClick={onClose} className="min-h-12 rounded-xl border border-[#e4eadf] bg-white px-4 text-sm font-bold text-[#68766b] transition hover:bg-[#f7f8f3]">Annuler</button>}
        <button type="submit" disabled={submitting || !canSubmit} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1d5b3b] px-4 text-sm font-bold text-white shadow-[0_6px_16px_rgba(29,99,61,.17)] transition hover:bg-[#16482f] disabled:cursor-not-allowed disabled:opacity-45">
          <Check className="h-4 w-4" />
          {submitting ? 'Enregistrement…' : editingEntry ? 'Enregistrer les modifications' : 'Ajouter à mon journal'}
        </button>
      </div>
    </form>
  );

  if (mode === 'panel') return <div className="surface-card p-5">{formContent}</div>;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-composer-title-modal"
      aria-describedby="entry-composer-description-modal"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose?.(); }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-sm sm:items-center sm:p-5"
    >
      <div ref={dialogRef} className="max-h-[94dvh] w-full overflow-y-auto overscroll-contain rounded-t-[28px] border border-white/70 bg-[#fbfdfb] p-4 shadow-[0_24px_70px_rgba(5,25,14,.28)] sm:max-w-xl sm:rounded-[28px] sm:p-6">
        <div className="mx-auto mb-4 h-1.5 w-11 rounded-full bg-slate-200 sm:hidden" />
        {formContent}
      </div>
    </div>
  );
}
