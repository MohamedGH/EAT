import { useState } from 'react';
import { CalendarDays, Check, ChevronDown, Copy, Sparkles, Utensils } from 'lucide-react';
import type { IntakeEntry } from '../types/nutrition';
import { formatWeightUnit, formatFullFrenchDate, MEAL_MOMENT_LABELS } from '../utils/nutrition';
import type { MealRoutine } from '../utils/mealRoutines';

interface MealRoutinePanelProps {
  routines: MealRoutine[];
  targetDateKey: string;
  onRepeat: (entries: IntakeEntry[]) => Promise<boolean>;
}

export function MealRoutinePanel({ routines, targetDateKey, onRepeat }: MealRoutinePanelProps) {
  const [expandedRoutineId, setExpandedRoutineId] = useState<string | null>(null);
  const [selectedEntryIds, setSelectedEntryIds] = useState<string[]>([]);
  const [savingRoutineId, setSavingRoutineId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);

  const handleToggleRoutine = (routine: MealRoutine) => {
    if (expandedRoutineId === routine.id) {
      setExpandedRoutineId(null);
      setSelectedEntryIds([]);
      setSaveError(false);
      return;
    }
    setExpandedRoutineId(routine.id);
    setSelectedEntryIds(routine.entries.map((entry) => entry.id));
    setSaveError(false);
  };

  const handleToggleEntry = (entryId: string, checked: boolean) => {
    setSelectedEntryIds((current) =>
      checked ? [...current, entryId] : current.filter((id) => id !== entryId)
    );
  };

  const handleRepeat = async (routine: MealRoutine) => {
    const selected = routine.entries.filter((entry) => selectedEntryIds.includes(entry.id));
    if (selected.length === 0 || savingRoutineId) return;

    setSavingRoutineId(routine.id);
    setSaveError(false);
    try {
      const success = await onRepeat(selected);
      if (success) {
        setExpandedRoutineId(null);
        setSelectedEntryIds([]);
      } else {
        setSaveError(true);
      }
    } catch {
      setSaveError(true);
    } finally {
      setSavingRoutineId(null);
    }
  };

  return (
    <section className="mt-5 border-t border-slate-100 pt-4" aria-labelledby="meal-routines-title" data-testid="meal-routine-panel">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
          <Utensils className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="meal-routines-title" className="text-sm font-bold text-slate-900">Repas à reprendre</h3>
          <p className="mt-0.5 text-[10px] leading-4 text-slate-500">Rejouez un repas composé à partir de votre historique, sans ressaisir chaque élément.</p>
        </div>
        <span className="rounded-full bg-violet-50 px-2 py-1 text-[9px] font-bold text-violet-700">90 jours</span>
      </div>

      {routines.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-3">
          <p className="text-[11px] leading-5 text-slate-600">Après avoir noté au moins deux éléments dans un même repas, vous pourrez le reprendre ici.</p>
          <p className="mt-1 text-[9px] leading-4 text-slate-400">Seuls vos repas réels antérieurs à la date consultée sont utilisés.</p>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {routines.map((routine) => {
            const expanded = expandedRoutineId === routine.id;
            const selectedCount = routine.entries.filter((entry) => selectedEntryIds.includes(entry.id)).length;
            const allSelected = selectedCount === routine.entries.length;
            const busy = savingRoutineId === routine.id;
            const routineDate = formatFullFrenchDate(routine.sourceDateKey, targetDateKey);
            return (
              <div key={routine.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`meal-routine-details-${routine.id}`}
                  data-testid="meal-routine-toggle"
                  onClick={() => handleToggleRoutine(routine)}
                  className="flex min-h-14 w-full items-center gap-2.5 px-3 py-2.5 text-left transition hover:bg-violet-50/50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
                    <Copy className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] font-bold text-slate-800">{MEAL_MOMENT_LABELS[routine.mealMoment]}</span>
                    <span className="mt-0.5 block truncate text-[9px] text-slate-500">{routineDate} · {routine.entries.length} éléments · {routine.totalCalories.toLocaleString('fr-FR')} kcal</span>
                    {routine.occurrenceCount > 1 && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[9px] font-semibold text-violet-700">
                        <Sparkles className="h-3 w-3" /> Même composition sur {routine.occurrenceCount} jours
                      </span>
                    )}
                  </span>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                </button>

                {expanded && (
                  <div id={`meal-routine-details-${routine.id}`} className="border-t border-slate-100 bg-slate-50/70 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-[10px] font-bold text-slate-600">Éléments à reprendre</p>
                      <button
                        type="button"
                        onClick={() => setSelectedEntryIds(allSelected ? [] : routine.entries.map((entry) => entry.id))}
                        className="min-h-8 rounded-lg px-2 text-[10px] font-bold text-violet-800 transition hover:bg-violet-100"
                      >
                        {allSelected ? 'Tout retirer' : 'Tout sélectionner'}
                      </button>
                    </div>
                    <ul className="space-y-1.5" aria-label="Éléments du repas à reprendre">
                      {routine.entries.map((entry) => {
                        const checked = selectedEntryIds.includes(entry.id);
                        const unit = formatWeightUnit(entry.category);
                        const checkboxId = `routine-${routine.id}-${entry.id}`;
                        return (
                          <li key={entry.id}>
                            <label htmlFor={checkboxId} className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-100 bg-white px-2.5 py-2">
                              <input
                                id={checkboxId}
                                type="checkbox"
                                checked={checked}
                                onChange={(event) => handleToggleEntry(entry.id, event.target.checked)}
                                className="h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[11px] font-semibold text-slate-800">{entry.name}</span>
                                <span className="block text-[9px] text-slate-500">{entry.quantity} {entry.unitLabel} · {entry.totalWeight} {unit}</span>
                              </span>
                              <span className="shrink-0 font-mono-num text-[10px] font-bold text-slate-700">{entry.totalCalories.toLocaleString('fr-FR')} kcal</span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>

                    <p className="mt-2 flex items-center gap-1.5 text-[9px] leading-4 text-slate-500" aria-live="polite">
                      <CalendarDays className="h-3 w-3 shrink-0" />
                      {selectedCount} élément{selectedCount > 1 ? 's' : ''} seront ajoutés au {formatFullFrenchDate(targetDateKey)}.
                    </p>
                    {saveError && (
                      <p role="alert" className="mt-2 text-[10px] font-semibold text-rose-700">L’ajout groupé a échoué. Vérifiez le message en haut du journal, puis réessayez.</p>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleRepeat(routine)}
                      disabled={selectedCount === 0 || busy || savingRoutineId !== null}
                      className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-3 text-[11px] font-bold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {busy ? 'Ajout du repas…' : `Ajouter ${selectedCount} élément${selectedCount > 1 ? 's' : ''} au journal`}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
