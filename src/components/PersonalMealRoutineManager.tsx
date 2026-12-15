import { useMemo, useState } from 'react';
import { CalendarDays, Check, Clock3, Pencil, Plus, Save, Trash2, Utensils, X } from 'lucide-react';
import type { CatalogItem, MealMoment, PersonalMealRoutine, PersonalMealRoutineItem } from '../types/nutrition';
import type { PersonalMealRoutineDraft } from '../utils/personalMealRoutines';
import { formatFullFrenchDate, formatWeightUnit, MEAL_MOMENT_LABELS } from '../utils/nutrition';
import { createPersonalRoutineItem } from '../utils/personalMealRoutines';

interface PersonalMealRoutineManagerProps {
  catalog: CatalogItem[];
  routines: PersonalMealRoutine[];
  selectedDate: string;
  onSave: (routine: PersonalMealRoutineDraft) => Promise<string | null>;
  onDelete: (routineId: string) => Promise<string | null>;
  onAddToJournal: (routine: PersonalMealRoutine) => Promise<boolean>;
}

const MOMENTS: { value: MealMoment; label: string }[] = [
  { value: 'breakfast', label: 'Petit-déjeuner' },
  { value: 'lunch', label: 'Déjeuner' },
  { value: 'snack', label: 'Collation' },
  { value: 'dinner', label: 'Dîner' },
];
const WEEKDAYS = [
  { value: 1, label: 'Lun' },
  { value: 2, label: 'Mar' },
  { value: 3, label: 'Mer' },
  { value: 4, label: 'Jeu' },
  { value: 5, label: 'Ven' },
  { value: 6, label: 'Sam' },
  { value: 0, label: 'Dim' },
];

function getWeekday(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day).getDay();
}

function formatDays(days: number[]): string {
  return WEEKDAYS.filter((day) => days.includes(day.value)).map((day) => day.label).join(' · ');
}

export function PersonalMealRoutineManager({
  catalog,
  routines,
  selectedDate,
  onSave,
  onDelete,
  onAddToJournal,
}: PersonalMealRoutineManagerProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>();
  const [name, setName] = useState('');
  const [mealMoment, setMealMoment] = useState<MealMoment>('breakfast');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5]);
  const [timeStr, setTimeStr] = useState('08:00');
  const [enabled, setEnabled] = useState(true);
  const [items, setItems] = useState<PersonalMealRoutineItem[]>([]);
  const [selectedCatalogId, setSelectedCatalogId] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  const availableCatalog = useMemo(
    () => catalog.filter((item) => !items.some((routineItem) => routineItem.catalogItemId === item.id)),
    [catalog, items]
  );

  const resetForm = () => {
    setFormOpen(false);
    setEditingId(undefined);
    setName('');
    setMealMoment('breakfast');
    setDaysOfWeek([1, 2, 3, 4, 5]);
    setTimeStr('08:00');
    setEnabled(true);
    setItems([]);
    setSelectedCatalogId('');
    setErrorMessage(null);
  };

  const startCreate = () => {
    resetForm();
    setSuccessMessage(null);
    setFormOpen(true);
  };

  const startEdit = (routine: PersonalMealRoutine) => {
    setEditingId(routine.id);
    setName(routine.name);
    setMealMoment(routine.mealMoment);
    setDaysOfWeek([...routine.daysOfWeek]);
    setTimeStr(routine.timeStr);
    setEnabled(routine.enabled);
    setItems(routine.items.map((item) => ({ ...item })));
    setSelectedCatalogId('');
    setErrorMessage(null);
    setSuccessMessage(null);
    setFormOpen(true);
  };

  const toggleDay = (day: number) => {
    setDaysOfWeek((current) => current.includes(day)
      ? current.filter((value) => value !== day)
      : [...current, day]);
  };

  const addCatalogItem = () => {
    const selected = catalog.find((item) => item.id === selectedCatalogId);
    if (!selected || items.length >= 10 || items.some((item) => item.catalogItemId === selected.id)) return;
    setItems((current) => [...current, createPersonalRoutineItem(selected)]);
    setSelectedCatalogId('');
  };

  const updateQuantity = (itemId: string, value: string) => {
    const parsed = Number(value);
    setItems((current) => current.map((item) => item.id === itemId
      ? { ...item, quantity: Number.isFinite(parsed) ? parsed : 0 }
      : item));
  };

  const removeItem = (itemId: string) => {
    setItems((current) => current.filter((item) => item.id !== itemId));
  };

  const saveRoutine = async () => {
    setSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    const draft: PersonalMealRoutineDraft = {
      ...(editingId ? { id: editingId } : {}),
      name,
      mealMoment,
      daysOfWeek,
      timeStr,
      enabled,
      items,
    };
    try {
      const error = await onSave(draft);
      if (error) {
        setErrorMessage(error);
        return;
      }
      setSuccessMessage(editingId ? 'Routine modifiée.' : 'Routine enregistrée.');
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  const deleteRoutine = async (routineId: string) => {
    const error = await onDelete(routineId);
    if (error) {
      setErrorMessage(error);
      return;
    }
    setDeletingId(null);
    if (editingId === routineId) resetForm();
    setSuccessMessage('Routine supprimée.');
  };

  const addRoutine = async (routine: PersonalMealRoutine) => {
    setAddingId(routine.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const success = await onAddToJournal(routine);
      if (success) setSuccessMessage(`${routine.name} ajoutée à votre journal du ${formatFullFrenchDate(selectedDate)}.`);
      else setErrorMessage('La routine n’a pas pu être ajoutée. Vérifiez le message en haut du journal, puis réessayez.');
    } finally {
      setAddingId(null);
    }
  };

  const selectedWeekday = getWeekday(selectedDate);

  return (
    <section className="surface-card p-5 sm:p-5" data-testid="personal-meal-routine-manager" aria-labelledby="personal-routines-title">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-violet-50 text-violet-700">
          <CalendarDays className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="personal-routines-title" className="font-display text-sm font-bold text-slate-900">Mes routines personnelles</h2>
          <p className="mt-1 text-[10px] leading-4 text-slate-500">Enregistrez vos repas, choisissez les jours et l’heure, puis réutilisez-les sans ressaisie.</p>
        </div>
      </div>

      {routines.length === 0 && !formOpen && (
        <div className="mt-4 rounded-2xl border border-dashed border-violet-200 bg-violet-50/40 p-4">
          <p className="text-[11px] leading-5 text-slate-600">Créez un petit-déjeuner, un déjeuner ou une collation récurrente. Vos routines restent séparées des repas détectés automatiquement.</p>
        </div>
      )}

      {successMessage && <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-[10px] font-semibold text-emerald-800" role="status">{successMessage}</p>}
      {errorMessage && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-[10px] font-semibold text-rose-800" role="alert">{errorMessage}</p>}

      <div className="mt-4 space-y-2.5">
        {routines.map((routine) => {
          const scheduledToday = routine.enabled && routine.daysOfWeek.includes(selectedWeekday);
          const isAdding = addingId === routine.id;
          return (
            <article key={routine.id} className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <div className="flex items-start gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
                  <Utensils className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-xs font-bold text-slate-900">{routine.name}</h3>
                    {!routine.enabled && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-semibold text-slate-500">En pause</span>}
                    {scheduledToday && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-800">Prévue ce jour</span>}
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-500">
                    <span>{MEAL_MOMENT_LABELS[routine.mealMoment]}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" />{routine.timeStr}</span>
                  </p>
                  <p className="mt-1 text-[9px] leading-4 text-slate-500">{formatDays(routine.daysOfWeek)} · {routine.items.length} élément{routine.items.length > 1 ? 's' : ''}</p>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {routine.items.map((item) => (
                      <li key={item.id} className="rounded-lg bg-slate-50 px-2 py-1 text-[9px] text-slate-600">
                        {item.name} · {item.quantity} {item.unitLabel}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" onClick={() => startEdit(routine)} aria-label={`Modifier ${routine.name}`} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-violet-50 hover:text-violet-800">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" onClick={() => setDeletingId(deletingId === routine.id ? null : routine.id)} aria-label={`Supprimer ${routine.name}`} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-700">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {deletingId === routine.id && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-rose-50 px-3 py-2">
                  <span className="text-[10px] font-semibold text-rose-800">Supprimer cette routine ?</span>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => setDeletingId(null)} className="min-h-8 rounded-lg px-2 text-[10px] font-bold text-slate-500">Annuler</button>
                    <button type="button" onClick={() => void deleteRoutine(routine.id)} className="min-h-8 rounded-lg bg-rose-600 px-2.5 text-[10px] font-bold text-white">Confirmer</button>
                  </div>
                </div>
              )}

              <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
                <p className={`text-[9px] font-semibold ${scheduledToday ? 'text-emerald-800' : 'text-slate-500'}`}>
                  {scheduledToday ? `Au programme le ${formatFullFrenchDate(selectedDate)}.` : `Ajouter manuellement au ${formatFullFrenchDate(selectedDate)}.`}
                </p>
                <button type="button" onClick={() => void addRoutine(routine)} disabled={isAdding} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-3 text-[10px] font-bold text-white transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60">
                  <Check className="h-3.5 w-3.5" />{isAdding ? 'Ajout…' : 'Ajouter au journal'}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {!formOpen ? (
        <button type="button" onClick={startCreate} className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50/70 px-3 text-[11px] font-bold text-violet-900 transition hover:bg-violet-100">
          <Plus className="h-4 w-4" /> Créer une routine
        </button>
      ) : (
        <div className="mt-4 rounded-2xl border border-violet-200 bg-violet-50/35 p-4" data-testid="personal-routine-editor">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-900">{editingId ? 'Modifier la routine' : 'Nouvelle routine'}</h3>
            <button type="button" onClick={resetForm} aria-label="Fermer l’éditeur de routine" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white"><X className="h-4 w-4" /></button>
          </div>

          <label className="field-label mt-3" htmlFor="personal-routine-name">Nom de la routine</label>
          <input id="personal-routine-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Ex. Petit-déjeuner habituel" className="field-control" />

          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <div>
              <label className="field-label" htmlFor="personal-routine-moment">Moment du repas</label>
              <select id="personal-routine-moment" value={mealMoment} onChange={(event) => setMealMoment(event.target.value as MealMoment)} className="field-control">
                {MOMENTS.map((moment) => <option key={moment.value} value={moment.value}>{moment.label}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="personal-routine-time">Heure prévue</label>
              <input id="personal-routine-time" type="time" value={timeStr} onChange={(event) => setTimeStr(event.target.value)} className="field-control" />
            </div>
          </div>

          <fieldset className="mt-3">
            <legend className="field-label">Jours planifiés</legend>
            <div className="grid grid-cols-7 gap-1" role="group" aria-label="Jours planifiés">
              {WEEKDAYS.map((day) => (
                <button key={day.value} type="button" aria-pressed={daysOfWeek.includes(day.value)} onClick={() => toggleDay(day.value)} className={`min-h-9 rounded-lg border text-[9px] font-bold transition ${daysOfWeek.includes(day.value) ? 'border-violet-700 bg-violet-700 text-white' : 'border-slate-200 bg-white text-slate-500 hover:border-violet-300'}`}>
                  {day.label}
                </button>
              ))}
            </div>
          </fieldset>

          <label className="mt-3 flex min-h-9 items-center gap-2 text-[10px] font-semibold text-slate-700">
            <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} className="h-4 w-4 accent-violet-700" />
            Routine active selon le planning
          </label>

          <div className="mt-3 border-t border-violet-100 pt-3">
            <p className="field-label">Composition du repas</p>
            <div className="flex gap-2">
              <select aria-label="Choisir un aliment ou une boisson" value={selectedCatalogId} onChange={(event) => setSelectedCatalogId(event.target.value)} className="field-control min-w-0 flex-1">
                <option value="">Choisir dans le catalogue…</option>
                {availableCatalog.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.category === 'drink' ? 'Boisson' : 'Aliment'}</option>)}
              </select>
              <button type="button" onClick={addCatalogItem} disabled={!selectedCatalogId || items.length >= 10} aria-label="Ajouter l’aliment à la routine" className="flex min-h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-700 text-white transition hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-40">
                <Plus className="h-4 w-4" />
              </button>
            </div>
            {items.length === 0 ? (
              <p className="mt-2 text-[10px] leading-4 text-slate-500">Ajoutez au moins un aliment ou une boisson depuis votre catalogue.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {items.map((item) => (
                  <li key={item.id} className="flex items-center gap-2 rounded-xl border border-violet-100 bg-white p-2.5">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${item.category === 'drink' ? 'bg-sky-50 text-sky-700' : 'bg-emerald-50 text-emerald-800'}`}>
                      <Utensils className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px] font-bold text-slate-800">{item.name}</span>
                      <span className="block text-[9px] text-slate-500">{item.unitWeight} {formatWeightUnit(item.category)} / {item.unitLabel}</span>
                    </span>
                    <label className="flex shrink-0 items-center gap-1 text-[9px] text-slate-500">
                      Qté
                      <input type="number" min="0.01" max="1000" step="0.25" value={item.quantity} aria-label={`Quantité ${item.name}`} onChange={(event) => updateQuantity(item.id, event.target.value)} className="field-control h-9 min-h-9 w-[4.5rem] px-2 py-1 text-center" />
                    </label>
                    <button type="button" onClick={() => removeItem(item.id)} aria-label={`Retirer ${item.name} de la routine`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-4 flex gap-2">
            <button type="button" onClick={resetForm} disabled={saving} className="min-h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-bold text-slate-600 hover:bg-slate-50">Annuler</button>
            <button type="button" onClick={() => void saveRoutine()} disabled={saving || !name.trim() || items.length === 0 || daysOfWeek.length === 0} className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-violet-800 px-3 text-[10px] font-bold text-white transition hover:bg-violet-900 disabled:cursor-not-allowed disabled:opacity-50">
              <Save className="h-3.5 w-3.5" />{saving ? 'Enregistrement…' : 'Enregistrer la routine'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
