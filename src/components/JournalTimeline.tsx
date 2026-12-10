import { useMemo, useState } from 'react';
import { Coffee, Copy, Pencil, Plus, Search, Trash2, Utensils } from 'lucide-react';
import type { IntakeCategory, IntakeEntry, MealMoment } from '../types/nutrition';
import { formatWeightUnit, MEAL_MOMENT_LABELS } from '../utils/nutrition';

interface JournalTimelineProps {
  entries: IntakeEntry[];
  dateKey: string;
  onEdit: (entry: IntakeEntry) => void;
  onDuplicate: (entry: IntakeEntry) => void;
  onDelete: (id: string) => void;
  onOpenQuickAdd: () => void;
}

const MOMENT_ORDER: MealMoment[] = ['breakfast', 'lunch', 'snack', 'dinner'];

export function JournalTimeline({
  entries,
  dateKey,
  onEdit,
  onDuplicate,
  onDelete,
  onOpenQuickAdd,
}: JournalTimelineProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | IntakeCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const dayEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries
      .filter((e) => e.dateKey === dateKey)
      .filter((e) => (categoryFilter === 'all' ? true : e.category === categoryFilter))
      .filter((e) => (q ? e.name.toLowerCase().includes(q) : true))
      .sort((a, b) => a.timeStr.localeCompare(b.timeStr));
  }, [entries, dateKey, categoryFilter, searchQuery]);

  const groupedByMoment = useMemo(() => {
    const groups: Record<MealMoment, IntakeEntry[]> = {
      breakfast: [],
      lunch: [],
      snack: [],
      dinner: [],
    };
    for (const entry of dayEntries) {
      groups[entry.mealMoment].push(entry);
    }
    return groups;
  }, [dayEntries]);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filtrer par type"
          className="inline-flex items-center p-1 bg-slate-100 rounded-xl self-start"
        >
          {(
            [
              { id: 'all', label: 'Tout' },
              { id: 'food', label: 'Aliments' },
              { id: 'drink', label: 'Boissons' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              aria-pressed={categoryFilter === tab.id}
              className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                categoryFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 sm:max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher dans le journal..."
            aria-label="Rechercher dans le journal"
            className="w-full min-h-[40px] pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-600"
          />
        </div>
      </div>

      {/* Entries List */}
      {dayEntries.length === 0 ? (
        <div className="p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-700">
            {searchQuery || categoryFilter !== 'all'
              ? 'Aucune prise ne correspond à ce filtre pour cette journée.'
              : 'Aucune prise enregistrée pour cette journée.'}
          </p>
          <p className="text-xs text-slate-500">
            Ajoutez un aliment ou une boisson pour calculer automatiquement le poids et les calories.
          </p>
          <button
            type="button"
            onClick={onOpenQuickAdd}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Ajouter une prise</span>
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {MOMENT_ORDER.map((moment) => {
            const list = groupedByMoment[moment];
            if (list.length === 0) return null;
            const momentCalories = list.reduce((sum, e) => sum + e.totalCalories, 0);

            return (
              <section key={moment} aria-label={MEAL_MOMENT_LABELS[moment]} className="py-3">
                <div className="px-4 sm:px-5 py-2 flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-500 tracking-tight">
                    {MEAL_MOMENT_LABELS[moment]}
                  </h2>
                  <span className="font-mono-num text-xs font-medium text-slate-600 tabular-nums">
                    {momentCalories} kcal
                  </span>
                </div>

                <ul className="divide-y divide-slate-100">
                  {list.map((entry) => {
                    const unit = formatWeightUnit(entry.category);
                    return (
                      <li
                        key={entry.id}
                        data-testid="journal-entry-row"
                        className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              entry.category === 'drink'
                                ? 'bg-sky-50 text-sky-700'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {entry.category === 'drink' ? (
                              <Coffee className="w-4 h-4" />
                            ) : (
                              <Utensils className="w-4 h-4" />
                            )}
                          </div>

                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {entry.name}
                            </p>
                            <p className="text-xs text-slate-500 truncate tabular-nums">
                              <span>
                                {entry.quantity} {entry.unitLabel}
                              </span>
                              <span aria-hidden="true"> · </span>
                              <span>
                                {entry.totalWeight} {unit}
                                {entry.weightMode === 'manual' ? ' (pesé)' : ''}
                              </span>
                              <span aria-hidden="true"> · </span>
                              <span>{entry.timeStr}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                          <span className="font-mono-num text-sm font-semibold text-slate-900 tabular-nums mr-1">
                            {entry.totalCalories} kcal
                          </span>

                          <button
                            type="button"
                            onClick={() => onDuplicate(entry)}
                            aria-label={`Dupliquer ${entry.name}`}
                            title="Re-ajouter aujourd'hui"
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEdit(entry)}
                            aria-label={`Modifier ${entry.name}`}
                            title="Modifier"
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(entry.id)}
                            aria-label={`Supprimer ${entry.name}`}
                            title="Supprimer"
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
