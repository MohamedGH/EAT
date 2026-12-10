import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Coffee, Minus, Plus, Scale, Utensils, X } from 'lucide-react';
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
  onSubmit,
}: EntryComposerProps) {
  const [category, setCategory] = useState<IntakeCategory>('food');
  const [name, setName] = useState('');
  const [mealMoment, setMealMoment] = useState<MealMoment>(() =>
    getDefaultMealMomentForHour(new Date().getHours())
  );
  const [dateKey, setDateKey] = useState(defaultDateKey);
  const [timeStr, setTimeStr] = useState(getCurrentTimeStr);
  const [quantity, setQuantity] = useState<string>('1');
  const [unitLabel, setUnitLabel] = useState('portion');
  const [unitWeight, setUnitWeight] = useState<string>('100');
  const [weightMode, setWeightMode] = useState<WeightMode>('auto');
  const [manualWeight, setManualWeight] = useState<string>('100');
  const [kcalPer100, setKcalPer100] = useState<string>('150');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Sync form when editingEntry, prefillItem, or defaultDateKey changes
  useEffect(() => {
    if (editingEntry) {
      setCategory(editingEntry.category);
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
      setErrorMsg(null);
      setShowSuggestions(false);
      return;
    }

    if (prefillItem) {
      setCategory(prefillItem.category);
      setName(prefillItem.name);
      setDateKey(defaultDateKey);
      setTimeStr(getCurrentTimeStr());
      setQuantity('1');
      setUnitLabel(prefillItem.unitLabel);
      setUnitWeight(String(prefillItem.defaultWeightPerUnit));
      setWeightMode('auto');
      setManualWeight(String(prefillItem.defaultWeightPerUnit));
      setKcalPer100(String(prefillItem.kcalPer100));
      setErrorMsg(null);
      setShowSuggestions(false);
      return;
    }

    setDateKey(defaultDateKey);
  }, [editingEntry, prefillItem, defaultDateKey]);

  const filteredSuggestions = useMemo(() => {
    const q = name.trim().toLowerCase();
    const byCat = catalog.filter((c) => c.category === category);
    if (!q) return byCat.slice(0, 8);
    return byCat.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 8);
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

  const applyCatalogItem = (item: CatalogItem) => {
    setCategory(item.category);
    setName(item.name);
    setUnitLabel(item.unitLabel);
    setUnitWeight(String(item.defaultWeightPerUnit));
    setKcalPer100(String(item.kcalPer100));
    setWeightMode('auto');
    setManualWeight(String(computeAutoWeight(parsedQty || 1, item.defaultWeightPerUnit)));
    setShowSuggestions(false);
    setErrorMsg(null);
  };

  const stepQuantity = (delta: number) => {
    const next = Math.max(0.5, Math.round((parsedQty + delta) * 2) / 2);
    setQuantity(String(next));
    if (weightMode === 'auto') {
      setManualWeight(String(computeAutoWeight(next, parsedUnitWeight)));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    const payload: NewEntryPayload = {
      name: name.trim(),
      category,
      mealMoment,
      dateKey,
      timeStr,
      quantity: parsedQty,
      unitLabel: unitLabel.trim() || 'portion',
      unitWeight: parsedUnitWeight,
      weightMode,
      totalWeight,
      kcalPer100: safeKcalPer100,
      totalCalories,
    };

    try {
      const err = await onSubmit(payload, editingEntry?.id);
      if (err) {
        setErrorMsg(err);
        return;
      }

      if (!editingEntry) {
        setName('');
        setQuantity('1');
        setWeightMode('auto');
        setTimeStr(getCurrentTimeStr());
      }
      if (mode === 'modal' && onClose) onClose();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Impossible d'enregistrer cette prise. Réessayez.");
    } finally {
      setSubmitting(false);
    }
  };

  if (mode === 'modal' && !isOpen) return null;

  const formContent = (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          {editingEntry ? 'Modifier la prise' : 'Nouvelle prise'}
        </h2>
        {mode === 'modal' && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le formulaire"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Category Switch */}
      <div
        role="group"
        aria-label="Type de prise"
        className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl"
      >
        <button
          type="button"
          onClick={() => {
            setCategory('food');
            if (unitLabel === 'verre' || unitLabel === 'tasse') setUnitLabel('portion');
          }}
          aria-pressed={category === 'food'}
          className={`min-h-[38px] px-3 py-1.5 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            category === 'food'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Utensils className="w-4 h-4" />
          <span>Aliment</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setCategory('drink');
            if (unitLabel === 'portion' || unitLabel === 'pièce') setUnitLabel('verre');
          }}
          aria-pressed={category === 'drink'}
          className={`min-h-[38px] px-3 py-1.5 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            category === 'drink'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Coffee className="w-4 h-4" />
          <span>Boisson</span>
        </button>
      </div>

      {/* Name + Catalog Suggestions */}
      <div className="relative">
        <label htmlFor={`entry-name-${mode}`} className="block text-xs font-medium text-slate-700 mb-1">
          {category === 'drink' ? 'Boisson' : 'Aliment ou plat'}
        </label>
        <input
          id={`entry-name-${mode}`}
          type="text"
          value={name}
          onFocus={() => setShowSuggestions(true)}
          onChange={(e) => {
            setName(e.target.value);
            setShowSuggestions(true);
          }}
          placeholder={
            category === 'drink' ? 'Ex : Eau plate, Café, Jus d’orange...' : 'Ex : Croissant, Poulet grillé, Pomme...'
          }
          className="w-full min-h-[40px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
        />

        {showSuggestions && filteredSuggestions.length > 0 && (
          <div className="mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg max-h-44 overflow-y-auto divide-y divide-slate-100">
            {filteredSuggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => applyCatalogItem(item)}
                className="w-full px-3.5 py-2 text-left hover:bg-slate-50 flex items-center justify-between gap-2 transition-colors"
              >
                <span className="text-sm font-medium text-slate-800 truncate">{item.name}</span>
                <span className="text-xs text-slate-500 font-mono-num shrink-0">
                  {item.defaultWeightPerUnit} {formatWeightUnit(item.category)}/{item.unitLabel} · {item.kcalPer100} kcal/100
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Quick Picks */}
        {!showSuggestions && !editingEntry && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {catalog
              .filter((c) => c.category === category)
              .slice(0, 4)
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => applyCatalogItem(item)}
                  className="text-xs px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  {item.name}
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Quantity & Unit Weight */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`entry-qty-${mode}`} className="block text-xs font-medium text-slate-700 mb-1">
            Nombre ({unitLabel || 'unité'})
          </label>
          <div className="flex items-center border border-slate-200 rounded-xl bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => stepQuantity(-0.5)}
              aria-label="Diminuer le nombre"
              className="min-h-[40px] min-w-[38px] flex items-center justify-center text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <Minus className="w-4 h-4" />
            </button>
            <input
              id={`entry-qty-${mode}`}
              type="number"
              step="any"
              min="0.01"
              max="1000"
              value={quantity}
              onChange={(e) => {
                setQuantity(e.target.value);
                if (weightMode === 'auto') {
                  const q = Number(e.target.value.replace(',', '.')) || 0;
                  setManualWeight(String(computeAutoWeight(q, parsedUnitWeight)));
                }
              }}
              className="w-full text-center font-mono-num text-sm font-medium text-slate-900 focus:outline-none py-1.5"
            />
            <button
              type="button"
              onClick={() => stepQuantity(0.5)}
              aria-label="Augmenter le nombre"
              className="min-h-[40px] min-w-[38px] flex items-center justify-center text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div>
          <label htmlFor={`entry-unit-weight-${mode}`} className="block text-xs font-medium text-slate-700 mb-1">
            {category === 'drink' ? 'Volume / unité (ml)' : 'Poids / unité (g)'}
          </label>
          <input
            id={`entry-unit-weight-${mode}`}
            type="number"
            step="any"
            min="1"
            max="5000"
            value={unitWeight}
            onChange={(e) => {
              setUnitWeight(e.target.value);
              if (weightMode === 'auto') {
                const uw = Number(e.target.value.replace(',', '.')) || 0;
                setManualWeight(String(computeAutoWeight(parsedQty, uw)));
              }
            }}
            className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-mono-num text-sm text-slate-900 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
          />
        </div>
      </div>

      {/* Weight Mode: Auto vs Manual */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
            <Scale className="w-3.5 h-3.5 text-slate-500" />
            <span>{category === 'drink' ? 'Volume total' : 'Poids total'}</span>
          </span>
          <div className="flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => setWeightMode('auto')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                weightMode === 'auto' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Auto
            </button>
            <button
              type="button"
              onClick={() => {
                setWeightMode('manual');
                setManualWeight(String(autoWeight || 100));
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                weightMode === 'manual' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Manuel
            </button>
          </div>
        </div>

        {weightMode === 'auto' ? (
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500 text-xs tabular-nums">
              {parsedQty} × {parsedUnitWeight} {weightUnit}
            </span>
            <span
              data-testid="computed-weight-readout"
              className="font-mono-num font-semibold text-slate-900 tabular-nums"
            >
              {autoWeight} {weightUnit}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <label htmlFor={`entry-manual-weight-${mode}`} className="sr-only">
              Poids ou volume personnalisé
            </label>
            <input
              id={`entry-manual-weight-${mode}`}
              type="number"
              step="any"
              min="1"
              max="50000"
              value={manualWeight}
              onChange={(e) => setManualWeight(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-lg font-mono-num text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
            />
            <span className="text-xs font-medium text-slate-600 shrink-0">{weightUnit}</span>
          </div>
        )}
      </div>

      {/* Density & Moment */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`entry-kcal100-${mode}`} className="block text-xs font-medium text-slate-700 mb-1">
            kcal / 100 {weightUnit}
          </label>
          <input
            id={`entry-kcal100-${mode}`}
            type="number"
            step="any"
            min="0"
            max="950"
            value={kcalPer100}
            onChange={(e) => setKcalPer100(e.target.value)}
            className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-mono-num text-sm text-slate-900 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
          />
        </div>

        <div>
          <label htmlFor={`entry-moment-${mode}`} className="block text-xs font-medium text-slate-700 mb-1">
            Moment
          </label>
          <select
            id={`entry-moment-${mode}`}
            value={mealMoment}
            onChange={(e) => setMealMoment(e.target.value as MealMoment)}
            className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
          >
            {Object.entries(MEAL_MOMENT_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Date & Time */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`entry-date-${mode}`} className="block text-xs font-medium text-slate-700 mb-1">
            Date
          </label>
          <input
            id={`entry-date-${mode}`}
            type="date"
            value={dateKey}
            onChange={(e) => setDateKey(e.target.value)}
            className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
          />
        </div>
        <div>
          <label htmlFor={`entry-time-${mode}`} className="block text-xs font-medium text-slate-700 mb-1">
            Heure
          </label>
          <input
            id={`entry-time-${mode}`}
            type="time"
            value={timeStr}
            onChange={(e) => setTimeStr(e.target.value)}
            className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-mono-num text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
          />
        </div>
      </div>

      {/* Automatic Calorie Calculation Banner */}
      <div className="flex items-center justify-between px-3.5 py-2.5 bg-emerald-50/80 border border-emerald-200/80 rounded-xl">
        <div className="flex items-center gap-2 text-emerald-900">
          <Calculator className="w-4 h-4 text-emerald-700" />
          <span className="text-xs font-medium">Calories calculées</span>
        </div>
        <span
          data-testid="computed-calories-readout"
          className="font-mono-num text-base font-bold text-emerald-800 tabular-nums"
        >
          {totalCalories} kcal
        </span>
      </div>

      {errorMsg && (
        <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
          {errorMsg}
        </p>
      )}

      <div className="flex items-center gap-2 pt-0.5">
        {editingEntry && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-xl transition-colors"
          >
            Annuler
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="flex-1 min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 active:scale-[0.98] text-white text-sm font-medium rounded-xl transition-all"
        >
          {submitting
            ? 'Enregistrement...'
            : editingEntry
              ? 'Mettre à jour'
              : 'Enregistrer la prise'}
        </button>
      </div>
    </form>
  );

  if (mode === 'panel') {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-5">
        {formContent}
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={editingEntry ? 'Modifier la prise' : 'Nouvelle prise'}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[92vh] overflow-y-auto p-5 sm:p-6">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-4" />
        {formContent}
      </div>
    </div>
  );
}
