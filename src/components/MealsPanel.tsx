import { useState, type FormEvent } from 'react';
import { CalendarDays, Coffee, Pencil, Plus, Trash2, Utensils } from 'lucide-react';
import type { IntakeEntry, MealMoment, MealRecord } from '../types/nutrition';
import { MEAL_MOMENT_LABELS } from '../utils/nutrition';

interface MealsPanelProps {
  meals: MealRecord[];
  entries: IntakeEntry[];
  selectedDate: string;
  onCreateMeal: (meal: Omit<MealRecord, 'id'>) => Promise<string | null>;
  onUpdateMeal: (id: string, meal: Omit<MealRecord, 'id'>) => Promise<string | null>;
  onDeleteMeal: (id: string) => Promise<string | null>;
  onAddFood: (meal: MealRecord, category: 'food' | 'drink') => void;
  onSaveTemplate: (meal: MealRecord, entries: IntakeEntry[]) => Promise<string | null>;
}

const MOMENTS: { value: MealMoment; label: string }[] = [
  { value: 'breakfast', label: 'Petit-déjeuner' },
  { value: 'lunch', label: 'Déjeuner' },
  { value: 'snack', label: 'Collation' },
  { value: 'dinner', label: 'Dîner' },
];

function currentTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function MealsPanel({ meals, entries, selectedDate, onCreateMeal, onUpdateMeal, onDeleteMeal, onAddFood, onSaveTemplate }: MealsPanelProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [moment, setMoment] = useState<MealMoment>('lunch');
  const [time, setTime] = useState(currentTime);
  const [dateKey, setDateKey] = useState(selectedDate);
  const [editingMeal, setEditingMeal] = useState<MealRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [templateBusy, setTemplateBusy] = useState<string | null>(null);
  const [deletingMeal, setDeletingMeal] = useState<string | null>(null);
  const dayMeals = meals.filter((meal) => meal.dateKey === selectedDate)
    .sort((a, b) => a.timeStr.localeCompare(b.timeStr));

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload = { name, mealMoment: moment, dateKey, timeStr: time };
      const result = editingMeal ? await onUpdateMeal(editingMeal.id, payload) : await onCreateMeal(payload);
      if (result) { setError(result); return; }
      setName('');
      setEditingMeal(null);
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const startCreate = () => {
    setEditingMeal(null); setName(''); setMoment('lunch'); setTime(currentTime());
    setDateKey(selectedDate); setError(null); setFormOpen(true);
  };
  const startEdit = (meal: MealRecord) => {
    setEditingMeal(meal); setName(meal.name); setMoment(meal.mealMoment);
    setTime(meal.timeStr); setDateKey(meal.dateKey); setError(null); setFormOpen(true);
  };
  const removeMeal = async (meal: MealRecord, itemCount: number) => {
    const details = itemCount > 0
      ? 'Ce repas contient ' + itemCount + ' aliment(s) ou boisson(s). Ils seront également supprimés du journal. Cette action est irréversible.\n\nSupprimer le repas et son contenu ?'
      : 'Supprimer ce repas ? Cette action est irréversible.';
    if (!window.confirm(details)) return;
    setDeletingMeal(meal.id); setError(null);
    try { const result = await onDeleteMeal(meal.id); if (result) setError(result); }
    finally { setDeletingMeal(null); }
  };
  return (
    <section className="surface-card space-y-4 p-4 sm:p-5" data-testid="meals-panel">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.13em] text-[#3d714b]">
            <Utensils className="h-3.5 w-3.5" /> Repas
          </div>
          <h2 className="mt-1 font-display text-base font-bold text-slate-900">{editingMeal ? 'Modifier le repas' : 'Composer un repas'}</h2>
          <p className="mt-1 text-xs text-slate-500">Créez le repas, puis ajoutez-y aliments et boissons.</p>
        </div>
        <button type="button" onClick={() => formOpen ? (setFormOpen(false), setEditingMeal(null), setError(null)) : startCreate()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#245d3d] px-3 py-2 text-xs font-semibold text-white hover:bg-[#194a30]">
          <Plus className="h-4 w-4" /> Créer un repas
        </button>
      </div>

      {formOpen && (
        <form onSubmit={create} className="grid gap-3 rounded-2xl border border-[#dce8d4] bg-[#f7f9f4] p-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
            Nom du repas
            <input autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required placeholder="Ex. Déjeuner à la maison" className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal outline-none focus:border-emerald-600" />
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Moment
            <select value={moment} onChange={(event) => setMoment(event.target.value as MealMoment)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal">
              {MOMENTS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Heure
            <input type="time" value={time} onChange={(event) => setTime(event.target.value)} required className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal" />
          </label>
          <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
            Date du repas
            <span className="mt-1 flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3">
              <CalendarDays className="h-4 w-4 text-slate-400" />
              <input type="date" value={dateKey} onChange={(event) => setDateKey(event.target.value)} required className="min-h-10 flex-1 bg-transparent text-sm font-normal outline-none" />
            </span>
          </label>
          {error && <p role="alert" className="text-xs text-rose-700 sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" onClick={() => { setFormOpen(false); setEditingMeal(null); setError(null); }} className="min-h-10 rounded-xl px-3 text-xs font-semibold text-slate-600">Annuler</button>
            <button disabled={saving || !name.trim()} className="min-h-10 rounded-xl bg-[#245d3d] px-4 text-xs font-semibold text-white disabled:opacity-50">{saving ? 'Enregistrement…' : editingMeal ? 'Enregistrer les modifications' : 'Créer le repas'}</button>
          </div>
        </form>
      )}

      {error && !formOpen && <p role="alert" className="text-xs text-rose-700">{error}</p>}

      {dayMeals.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">Aucun repas créé pour cette date.</p>
      ) : (
        <div className="space-y-3">
          {dayMeals.map((meal) => {
            const mealEntries = entries.filter((entry) => entry.mealId === meal.id);
            const calories = mealEntries.reduce((sum, entry) => sum + entry.totalCalories, 0);
            return (
              <article key={meal.id} className="rounded-2xl border border-slate-200 bg-white p-3" data-testid={`meal-${meal.id}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-slate-900">{meal.name}</h3>
                    <p className="mt-1 text-[11px] text-slate-500">{MEAL_MOMENT_LABELS[meal.mealMoment]} · {meal.timeStr} · {mealEntries.length} élément(s)</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">{Math.round(calories)} kcal</span>
                </div>
                {mealEntries.length > 0 && (
                  <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2">
                    {mealEntries.map((entry) => <li key={entry.id} className="flex justify-between gap-2 text-xs text-slate-600"><span className="truncate">{entry.name}</span><span className="shrink-0">{entry.quantity} {entry.unitLabel}</span></li>)}
                  </ul>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => startEdit(meal)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" /> Modifier</button>
                  <button type="button" disabled={deletingMeal === meal.id} onClick={() => void removeMeal(meal, mealEntries.length)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /> {deletingMeal === meal.id ? 'Suppression…' : 'Supprimer'}</button>
                  <button type="button" onClick={() => onAddFood(meal, 'food')} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"><Plus className="h-3.5 w-3.5" /> Aliment</button>
                  <button type="button" onClick={() => onAddFood(meal, 'drink')} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-sky-50 px-3 text-xs font-semibold text-sky-800 hover:bg-sky-100"><Coffee className="h-3.5 w-3.5" /> Boisson</button>
                  {mealEntries.length > 0 && (
                    <button type="button" disabled={templateBusy === meal.id} onClick={async () => { setTemplateBusy(meal.id); const result = await onSaveTemplate(meal, mealEntries); setError(result); setTemplateBusy(null); }} className="ml-auto min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 disabled:opacity-50">{templateBusy === meal.id ? 'Création…' : 'Créer un gabarit'}</button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
