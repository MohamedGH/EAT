import { useMemo, useState } from 'react';
import { Apple, Coffee, Copy, Pencil, Search, SlidersHorizontal, Sunrise, Sun, Moon, Cookie, Trash2, Utensils, X } from 'lucide-react';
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
const MOMENT_META = {
  breakfast: { icon: Sunrise, note: 'Commencez la journée', tone: 'bg-amber-50 text-amber-700' },
  lunch: { icon: Sun, note: 'Le repas principal', tone: 'bg-orange-50 text-orange-700' },
  snack: { icon: Cookie, note: 'Une pause dans la journée', tone: 'bg-violet-50 text-violet-700' },
  dinner: { icon: Moon, note: 'Terminez la journée', tone: 'bg-indigo-50 text-indigo-700' },
} satisfies Record<MealMoment, { icon: typeof Sunrise; note: string; tone: string }>;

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
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const dayEntries = useMemo(() => entries.filter((entry) => entry.dateKey === dateKey), [entries, dateKey]);
  const filteredEntries = useMemo(() => {
    const queryText = searchQuery.trim().toLocaleLowerCase('fr');
    return dayEntries
      .filter((entry) => categoryFilter === 'all' || entry.category === categoryFilter)
      .filter((entry) => !queryText || entry.name.toLocaleLowerCase('fr').includes(queryText))
      .sort((a, b) => a.timeStr.localeCompare(b.timeStr));
  }, [dayEntries, categoryFilter, searchQuery]);

  const groupedByMoment = useMemo(() => {
    const groups: Record<MealMoment, IntakeEntry[]> = {
      breakfast: [], lunch: [], snack: [], dinner: [],
    };
    for (const entry of filteredEntries) groups[entry.mealMoment].push(entry);
    return groups;
  }, [filteredEntries]);

  const foodCount = dayEntries.filter((entry) => entry.category === 'food').length;
  const drinkCount = dayEntries.length - foodCount;
  const totalCalories = dayEntries.reduce((sum, entry) => sum + entry.totalCalories, 0);
  const macroTotals = (['proteins', 'carbohydrates', 'fat', 'saturatedFat', 'sugars', 'fiber', 'salt'] as const).map((key) => ({ key, amount: dayEntries.reduce((sum, entry) => sum + (typeof entry.macronutrientsPer100?.[key] === 'number' ? entry.macronutrientsPer100[key]! * entry.totalWeight / 100 : 0), 0), known: dayEntries.filter((entry) => typeof entry.macronutrientsPer100?.[key] === 'number').length }));

  const clearFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
  };

  return (
    <section className="surface-card overflow-hidden">
      <div className="border-b border-[#edf0e8] bg-gradient-to-r from-[#fffefa] to-[#f8faf5] px-4 py-4 sm:px-5 sm:py-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#eaf2e4] text-[#3d714b]">
              <Utensils className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold tracking-tight text-slate-900">Journal de la journée</h2>
              <p className="mt-0.5 text-xs text-slate-500">Retrouvez chaque prise, classée par moment.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#f0f3ec] px-2.5 py-1 text-[10px] font-bold text-[#627064]">{dayEntries.length} prise{dayEntries.length > 1 ? 's' : ''}</span>
            <span className="rounded-full bg-[#edf4e8] px-2.5 py-1 text-[10px] font-bold text-[#3d714b]">{totalCalories.toLocaleString('fr-FR')} kcal</span>
          </div>
        </div>

        {macroTotals.some((item) => item.known > 0) && <div className="mt-3 flex flex-wrap gap-2" aria-label="Totaux des macronutriments">
          {macroTotals.filter((item) => item.known > 0).map((item) => <span key={item.key} className="rounded-full border border-[#e5eadf] bg-white px-2.5 py-1 text-[10px] text-[#536357]">{({ proteins: 'Protéines', carbohydrates: 'Glucides', fat: 'Lipides', saturatedFat: 'Saturés', sugars: 'Sucres', fiber: 'Fibres', salt: 'Sel' } as const)[item.key]} <strong>{item.amount.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} g</strong></span>)}
        </div>}
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Rechercher un aliment ou une boisson…"
              aria-label="Rechercher dans le journal"
              className="field-control pl-10 pr-10"
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery('')} aria-label="Effacer la recherche" className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1 rounded-xl bg-[#f1f3ed] p-1" role="group" aria-label="Filtrer par type">
            {([
              { id: 'all', label: 'Tout', count: dayEntries.length },
              { id: 'food', label: 'Aliments', count: foodCount },
              { id: 'drink', label: 'Boissons', count: drinkCount },
            ] as const).map((filter) => (
              <button
                key={filter.id}
                type="button"
                onClick={() => setCategoryFilter(filter.id)}
                aria-pressed={categoryFilter === filter.id}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-[11px] font-bold transition-all ${categoryFilter === filter.id ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
              >
                {filter.label}
                <span className={`rounded-md px-1.5 py-0.5 text-[9px] ${categoryFilter === filter.id ? 'bg-[#eaf2e4] text-[#3d714b]' : 'bg-white/70 text-slate-400'}`}>{filter.count}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="px-6 py-12 text-center sm:px-10">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-[20px] bg-[#eaf2e4] text-[#3d714b]">
            {dayEntries.length === 0 ? <Apple className="h-6 w-6" /> : <SlidersHorizontal className="h-6 w-6" />}
          </span>
          <h3 className="mt-4 font-display text-base font-bold text-slate-900">
            {dayEntries.length === 0 ? 'Votre journal attend sa première prise' : 'Aucun résultat'}
          </h3>
          <p className="mx-auto mt-1.5 max-w-sm text-sm leading-6 text-slate-500">
            {dayEntries.length === 0
              ? 'Ajoutez un aliment ou une boisson. Le poids et les calories seront calculés automatiquement.'
              : 'Aucune entrée ne correspond à ces filtres. Modifiez la recherche ou réinitialisez les filtres.'}
          </p>
          {dayEntries.length === 0 ? (
            <button type="button" onClick={onOpenQuickAdd} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900">
              <PlusIcon /> Ajouter ma première prise
            </button>
          ) : (
            <button type="button" onClick={clearFilters} className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-50">
              <X className="h-3.5 w-3.5" /> Réinitialiser les filtres
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-[#edf0e8]">
          {MOMENT_ORDER.map((moment) => {
            const list = groupedByMoment[moment];
            if (!list.length) return null;
            const meta = MOMENT_META[moment];
            const Icon = meta.icon;
            const momentCalories = list.reduce((sum, entry) => sum + entry.totalCalories, 0);
            return (
              <section key={moment} aria-label={MEAL_MOMENT_LABELS[moment]} className="px-4 py-4 sm:px-5 sm:py-5">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${meta.tone}`}>
                      <Icon className="h-[17px] w-[17px]" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-800">{MEAL_MOMENT_LABELS[moment]}</h3>
                      <p className="text-[10px] text-slate-400">{meta.note} · {list.length} élément{list.length > 1 ? 's' : ''}</p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-slate-50 px-2.5 py-1 font-mono-num text-[11px] font-bold text-slate-600">{momentCalories.toLocaleString('fr-FR')} kcal</span>
                </div>

                <ul className="space-y-2">
                  {list.map((entry) => {
                    const isDrink = entry.category === 'drink';
                    const ItemIcon = isDrink ? Coffee : Apple;
                    const unit = formatWeightUnit(entry.category);
                    return (
                      <li key={entry.id} data-testid="journal-entry-row" className="group flex items-center gap-3 rounded-2xl border border-[#edf0e9] bg-[#fbfcf8] px-3 py-3 transition duration-200 hover:border-[#d8e5d1] hover:bg-[#f5f8f1] sm:px-3.5">
                        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] ${isDrink ? 'bg-[#e7f2f7] text-[#477f9b]' : 'bg-[#eaf2e4] text-[#3d714b]'}`}>
                          <ItemIcon className="h-[18px] w-[18px]" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-bold text-[#263b2d]">{entry.name}</p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-slate-500">
                            <span className="font-mono-num">{entry.timeStr}</span>
                            <span className="text-slate-300">·</span>
                            <span>{entry.quantity} {entry.unitLabel}</span>
                            <span className="text-slate-300">·</span>
                            <span>{entry.totalWeight} {unit}{entry.weightMode === 'manual' ? ' · saisi manuellement' : ''}</span>
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span className="font-mono-num text-[12px] font-bold text-slate-900">{entry.totalCalories.toLocaleString('fr-FR')} <span className="text-[9px] font-semibold text-slate-400">kcal</span></span>
                          {pendingDeleteId === entry.id ? (
                            <div className="mt-1 flex items-center gap-1.5">
                              <span className="text-[9px] font-bold text-rose-700">Supprimer ?</span>
                              <button type="button" onClick={() => setPendingDeleteId(null)} className="min-h-8 rounded-lg px-2 text-[9px] font-bold text-slate-500 hover:bg-slate-100">Annuler</button>
                              <button type="button" onClick={() => { onDelete(entry.id); setPendingDeleteId(null); }} className="min-h-8 rounded-lg bg-rose-600 px-2.5 text-[9px] font-bold text-white transition hover:bg-rose-700">Confirmer</button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-0.5 opacity-100 transition sm:opacity-60 sm:group-hover:opacity-100">
                              <button type="button" onClick={() => onDuplicate(entry)} title="Réajouter" aria-label={`Dupliquer ${entry.name}`} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-800">
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                              <button type="button" onClick={() => onEdit(entry)} title="Modifier" aria-label={`Modifier ${entry.name}`} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-800">
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button type="button" onClick={() => setPendingDeleteId(entry.id)} title="Supprimer" aria-label={`Supprimer ${entry.name}`} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-700">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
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
    </section>
  );
}

function PlusIcon() {
  return <span aria-hidden="true" className="text-lg leading-none">+</span>;
}
