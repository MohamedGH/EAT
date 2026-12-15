import { useMemo, useState } from 'react';
import { Activity, Apple, ArrowDownToLine, CalendarDays, Clock3, Coffee, Droplets, Flame, Pencil, Plus, Search, Trash2, Utensils, X } from 'lucide-react';
import type { IntakeEntry, MealMoment } from '../types/nutrition';
import { exportEntriesToCsv, MEAL_MOMENT_LABELS } from '../utils/nutrition';

type DateRange = 7 | 30 | 90 | 'all';
type CategoryFilter = 'all' | 'food' | 'drink';
type MealFilter = 'all' | MealMoment;

interface EntriesDashboardProps {
  entries: IntakeEntry[];
  todayKey: string;
  userLabel?: string;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onOpenAdd: () => void;
  onEdit: (entry: IntakeEntry) => void;
  onDelete: (id: string) => void;
}

const RANGE_OPTIONS: { value: DateRange; label: string }[] = [
  { value: 7, label: '7 jours' },
  { value: 30, label: '30 jours' },
  { value: 90, label: '90 jours' },
  { value: 'all', label: 'Tout' },
];

const MEALS: { value: MealFilter; label: string }[] = [
  { value: 'all', label: 'Tous les repas' },
  { value: 'breakfast', label: 'Petit-déjeuner' },
  { value: 'lunch', label: 'Déjeuner' },
  { value: 'snack', label: 'Collation' },
  { value: 'dinner', label: 'Dîner' },
];

function shiftDate(dateKey: string, days: number): string {
  const parts = dateKey.split('-').map(Number);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function daysBetween(start: string, end: string): number {
  const a = start.split('-').map(Number);
  const b = end.split('-').map(Number);
  return Math.max(0, Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000));
}

function shortDate(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' }).format(new Date(parts[0], parts[1] - 1, parts[2]));
}

function formatNumber(value: number, maximumFractionDigits = 0): string {
  return value.toLocaleString('fr-FR', { maximumFractionDigits });
}

function formatDelta(current: number, previous: number, unit: string): string {
  const difference = current - previous;
  if (difference === 0) return 'Stable vs période précédente';
  const sign = difference > 0 ? '+' : '−';
  return sign + formatNumber(Math.abs(difference)) + ' ' + unit + ' vs période précédente';
}

function downloadCsv(entries: IntakeEntry[], todayKey: string): void {
  if (entries.length === 0) return;
  const csv = '\uFEFF' + exportEntriesToCsv(entries);
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'carnetcal-entrees-' + todayKey + '.csv';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function EntriesDashboard({
  entries,
  todayKey,
  userLabel,
  hasMore,
  loadingMore,
  onLoadMore,
  onOpenAdd,
  onEdit,
  onDelete,
}: EntriesDashboardProps) {
  const [dateRange, setDateRange] = useState<DateRange>(30);
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [meal, setMeal] = useState<MealFilter>('all');
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [visibleCount, setVisibleCount] = useState(30);

  const personalEntries = useMemo(
    () => entries.filter((entry) => entry && !entry.id.startsWith('seed_') && entry.dateKey <= todayKey),
    [entries, todayKey]
  );
  const rangeStart = dateRange === 'all'
    ? personalEntries.reduce((earliest, entry) => entry.dateKey < earliest ? entry.dateKey : earliest, todayKey)
    : shiftDate(todayKey, -(dateRange - 1));

  const queryText = search.trim().toLocaleLowerCase('fr-FR');
  const matchesFilters = (entry: IntakeEntry) => (
    (category === 'all' || entry.category === category)
    && (meal === 'all' || entry.mealMoment === meal)
    && (!queryText || entry.name.toLocaleLowerCase('fr-FR').includes(queryText))
  );

  const filteredEntries = useMemo(() => personalEntries.filter((entry) => (
    entry.dateKey >= rangeStart && matchesFilters(entry)
  )).sort((a, b) => {
    const comparison = (a.dateKey + 'T' + a.timeStr).localeCompare(b.dateKey + 'T' + b.timeStr);
    return sortOrder === 'newest' ? -comparison : comparison;
  }), [personalEntries, rangeStart, category, meal, queryText, sortOrder]);

  const comparison = useMemo(() => {
    if (dateRange === 'all') return null;
    const previousEnd = shiftDate(rangeStart, -1);
    const previousStart = shiftDate(rangeStart, -dateRange);
    const previousEntries = personalEntries.filter((entry) => (
      entry.dateKey >= previousStart && entry.dateKey <= previousEnd && matchesFilters(entry)
    ));
    const activeDays = new Set(previousEntries.map((entry) => entry.dateKey));
    return {
      start: previousStart,
      end: previousEnd,
      count: previousEntries.length,
      calories: previousEntries.reduce((sum, entry) => sum + entry.totalCalories, 0),
      averageCalories: activeDays.size
        ? Math.round(previousEntries.reduce((sum, entry) => sum + entry.totalCalories, 0) / activeDays.size)
        : 0,
    };
  }, [personalEntries, rangeStart, dateRange, category, meal, queryText]);

  const metrics = useMemo(() => {
    const activeDays = new Set(filteredEntries.map((entry) => entry.dateKey));
    const foodWeight = filteredEntries.filter((entry) => entry.category === 'food')
      .reduce((sum, entry) => sum + entry.totalWeight, 0);
    const drinkVolume = filteredEntries.filter((entry) => entry.category === 'drink')
      .reduce((sum, entry) => sum + entry.totalWeight, 0);
    const calories = filteredEntries.reduce((sum, entry) => sum + entry.totalCalories, 0);
    return {
      count: filteredEntries.length,
      calories,
      foodWeight,
      drinkVolume,
      activeDays: activeDays.size,
      averageCalories: activeDays.size ? Math.round(calories / activeDays.size) : 0,
    };
  }, [filteredEntries]);

  const mealCounts = useMemo(() => MEALS.filter((item) => item.value !== 'all').map((item) => {
    const count = filteredEntries.filter((entry) => entry.mealMoment === item.value).length;
    return { value: item.value as MealMoment, label: item.label, count };
  }), [filteredEntries]);
  const categoryCounts = useMemo(() => ({
    food: filteredEntries.filter((entry) => entry.category === 'food').length,
    drink: filteredEntries.filter((entry) => entry.category === 'drink').length,
  }), [filteredEntries]);
  const topItems = useMemo(() => {
    const grouped = new Map<string, { name: string; category: CategoryFilter; count: number; calories: number; weight: number }>();
    for (const entry of filteredEntries) {
      const key = entry.category + ':' + entry.name.trim().toLocaleLowerCase('fr-FR');
      const current = grouped.get(key) ?? { name: entry.name, category: entry.category, count: 0, calories: 0, weight: 0 };
      current.count += 1;
      current.calories += entry.totalCalories;
      current.weight += entry.totalWeight;
      grouped.set(key, current);
    }
    return [...grouped.values()].sort((a, b) => b.count - a.count || b.calories - a.calories).slice(0, 5);
  }, [filteredEntries]);

  const activityBuckets = useMemo(() => {
    if (filteredEntries.length === 0) return [];
    const firstDate = dateRange === 'all'
      ? personalEntries.reduce((earliest, entry) => entry.dateKey < earliest ? entry.dateKey : earliest, todayKey)
      : rangeStart;
    const span = Math.max(1, daysBetween(firstDate, todayKey) + 1);
    const bucketDays = Math.max(1, Math.ceil(span / 12));
    const bucketCount = Math.ceil(span / bucketDays);
    const buckets = Array.from({ length: bucketCount }, (_, index) => ({
      start: shiftDate(firstDate, index * bucketDays),
      count: 0,
      calories: 0,
    }));
    for (const entry of filteredEntries) {
      const index = Math.min(bucketCount - 1, Math.floor(daysBetween(firstDate, entry.dateKey) / bucketDays));
      if (index < 0 || !buckets[index]) continue;
      buckets[index].count += 1;
      buckets[index].calories += entry.totalCalories;
    }
    return buckets;
  }, [filteredEntries, personalEntries, dateRange, todayKey, rangeStart]);

  const maxActivity = Math.max(1, ...activityBuckets.map((bucket) => bucket.count));
  const visibleEntries = filteredEntries.slice(0, visibleCount);
  const hasMoreVisibleEntries = filteredEntries.length > visibleCount;
  const hasActiveFilters = category !== 'all' || meal !== 'all' || search.trim().length > 0;
  const entriesCaption = hasMore
    ? 'Les statistiques portent sur les entrées chargées. Chargez les plus anciennes pour compléter l’historique.'
    : 'Votre historique personnel, sans les données de démonstration.';

  return (
    <div className="space-y-6" data-testid="entries-dashboard">
      <section className="relative overflow-hidden rounded-[28px] border border-[#dce8d4] bg-gradient-to-br from-[#eef5e8] via-[#fbfcf8] to-[#e8f2ed] p-5 shadow-[0_12px_34px_rgba(34,57,39,.06)] sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-14 h-48 w-48 rounded-full border border-[#cbdcc3]/60" />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#d7e5d0] bg-white/70 px-3 py-1 text-[10px] font-bold uppercase tracking-[.13em] text-[#49734e]">
              <Activity className="h-3.5 w-3.5" /> Espace personnel
            </span>
            <h1 className="mt-3 font-display text-2xl font-bold tracking-[-.04em] text-[#1d3325] sm:text-3xl">Tableau de bord des entrées</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#657867]">
              {userLabel ? 'Historique de ' + userLabel + ' · ' : ''}Retrouvez vos prises, analysez vos habitudes et filtrez votre journal en un seul endroit.
            </p>
            <p className="mt-1 text-[11px] leading-5 text-[#718074]" data-testid="entries-dashboard-caption">{entriesCaption}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => downloadCsv(filteredEntries, todayKey)} disabled={filteredEntries.length === 0} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#d7e5d0] bg-white/85 px-4 text-xs font-bold text-[#315b3d] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40">
              <ArrowDownToLine className="h-4 w-4" /> Exporter CSV
            </button>
            <button type="button" onClick={onOpenAdd} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1d5b3b] px-4 text-xs font-bold text-white shadow-sm transition hover:bg-[#16482f]">
              <Plus className="h-4 w-4" /> Nouvelle entrée
            </button>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5 rounded-2xl bg-[#edf1e9] p-1" role="group" aria-label="Période du tableau de bord">
          {RANGE_OPTIONS.map((option) => (
            <button key={String(option.value)} type="button" aria-pressed={dateRange === option.value} onClick={() => { setDateRange(option.value); setVisibleCount(30); }} className={`min-h-9 rounded-xl px-3 text-[11px] font-bold transition ${dateRange === option.value ? 'bg-white text-[#1c603d] shadow-sm' : 'text-[#718075] hover:text-[#203b2a]'}`}>
              {option.label}
            </button>
          ))}
        </div>
        <span className="text-xs font-semibold text-slate-500">{formatNumber(metrics.count)} entrée(s) affichée(s)
          {comparison ? ` · comparaison du ${shortDate(comparison.start)} au ${shortDate(comparison.end)}` : ' · historique complet'}</span>
      </section>

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Indicateurs des entrées">
        <article className="surface-card p-4 sm:p-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#edf4e8] text-[#286444]"><CalendarDays className="h-4 w-4" /></span>
          <p className="mt-3 text-[10px] font-bold uppercase tracking-wide text-slate-500">Entrées</p>
          <p className="mt-1 font-mono-num text-2xl font-bold text-[#1d3325]" data-testid="entries-total">{formatNumber(metrics.count)}</p>
          <p className="mt-1 text-[10px] text-slate-400">{metrics.activeDays} jour(s) renseigné(s)</p>
          {comparison && <p className="mt-2 text-[10px] font-semibold text-slate-500" data-testid="entries-count-comparison">{formatDelta(metrics.count, comparison.count, 'entrées')}</p>}
        </article>
        <article className="surface-card p-4 sm:p-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-orange-700"><Flame className="h-4 w-4" /></span>
          <p className="mt-3 text-[10px] font-bold uppercase tracking-wide text-slate-500">Calories cumulées</p>
          <p className="mt-1 font-mono-num text-2xl font-bold text-[#1d3325]">{formatNumber(metrics.calories)} <span className="text-xs font-semibold text-slate-400">kcal</span></p>
          <p className="mt-1 text-[10px] text-slate-400">{formatNumber(metrics.averageCalories)} kcal / jour actif</p>
          {comparison && <p className="mt-2 text-[10px] font-semibold text-slate-500" data-testid="entries-calorie-comparison">{formatDelta(metrics.calories, comparison.calories, 'kcal')}</p>}
        </article>
        <article className="surface-card p-4 sm:p-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Apple className="h-4 w-4" /></span>
          <p className="mt-3 text-[10px] font-bold uppercase tracking-wide text-slate-500">Aliments</p>
          <p className="mt-1 font-mono-num text-2xl font-bold text-[#1d3325]">{formatNumber(metrics.foodWeight / 1000, 2)} <span className="text-xs font-semibold text-slate-400">kg</span></p>
          <p className="mt-1 text-[10px] text-slate-400">{categoryCounts.food} entrée(s) alimentaire(s)</p>
        </article>
        <article className="surface-card p-4 sm:p-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><Droplets className="h-4 w-4" /></span>
          <p className="mt-3 text-[10px] font-bold uppercase tracking-wide text-slate-500">Boissons</p>
          <p className="mt-1 font-mono-num text-2xl font-bold text-[#1d3325]">{formatNumber(metrics.drinkVolume)} <span className="text-xs font-semibold text-slate-400">ml</span></p>
          <p className="mt-1 text-[10px] text-slate-400">{categoryCounts.drink} entrée(s) boisson</p>
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <article className="surface-card min-w-0 p-4 sm:p-5" data-testid="entries-activity-chart">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[#1d3325]">Activité des prises</h2>
              <p className="mt-1 text-[10px] text-slate-500">Nombre d’entrées par période · sur la sélection courante</p>
            </div>
            <span className="rounded-full bg-[#edf4e8] px-2.5 py-1 text-[10px] font-bold text-[#286444]">{activityBuckets.length} période(s)</span>
          </div>
          {activityBuckets.length > 0 ? (
            <div className="mt-5 flex h-44 items-end gap-1.5 sm:gap-2">
              {activityBuckets.map((bucket) => (
                <div key={bucket.start} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-[9px] font-bold text-slate-500">{bucket.count || ''}</span>
                  <div className="flex h-[112px] w-full items-end overflow-hidden rounded-t-lg bg-[#f0f3ed]">
                    <div className="w-full rounded-t-lg bg-gradient-to-t from-[#286444] to-[#75a77b] transition-all" style={{ height: Math.max(bucket.count > 0 ? 8 : 0, (bucket.count / maxActivity) * 100) + '%' }} title={bucket.count + ' entrée(s) · ' + formatNumber(bucket.calories) + ' kcal'} />
                  </div>
                  <span className="max-w-full truncate text-[8px] text-slate-400 sm:text-[9px]">{shortDate(bucket.start)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-8 rounded-xl bg-slate-50 p-5 text-center text-xs text-slate-500">Aucune activité pour cette période.</p>
          )}
        </article>

        <article className="surface-card p-4 sm:p-5">
          <h2 className="font-display text-sm font-bold text-[#1d3325]">Répartition par repas</h2>
          <p className="mt-1 text-[10px] text-slate-500">Sélectionnez un repas pour filtrer l’historique</p>
          <div className="mt-5 space-y-4">
            {mealCounts.map((item) => {
              const percent = metrics.count ? Math.round((item.count / metrics.count) * 100) : 0;
              return (
                <button key={item.value} type="button" aria-pressed={meal === item.value} onClick={() => { setMeal((current) => current === item.value ? 'all' : item.value); setVisibleCount(30); }} className="group w-full rounded-xl p-1.5 text-left transition hover:bg-slate-50" data-testid={`entries-meal-${item.value}`}>
                  <span className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className={`font-semibold ${meal === item.value ? 'text-emerald-800' : 'text-slate-700'}`}>{item.label}</span>
                    <span className="font-mono-num text-slate-500">{item.count} · {percent}%</span>
                  </span>
                  <span className="block h-2 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full transition-all ${meal === item.value ? 'bg-[#1d5b3b]' : 'bg-[#4e865e]'}`} style={{ width: percent + '%' }} /></span>
                </button>
              );
            })}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4">
            <div className="rounded-xl bg-emerald-50/70 p-3">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold text-emerald-800"><Utensils className="h-3 w-3" /> Aliments</span>
              <strong className="mt-1 block font-mono-num text-lg text-emerald-900">{categoryCounts.food}</strong>
            </div>
            <div className="rounded-xl bg-sky-50/70 p-3">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold text-sky-800"><Coffee className="h-3 w-3" /> Boissons</span>
              <strong className="mt-1 block font-mono-num text-lg text-sky-900">{categoryCounts.drink}</strong>
            </div>
          </div>
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-[.8fr_1.2fr]">
        <article className="surface-card p-4 sm:p-5">
          <h2 className="font-display text-sm font-bold text-[#1d3325]">Entrées les plus fréquentes</h2>
          <p className="mt-1 text-[10px] text-slate-500">Classement dans la période et les filtres choisis</p>
          {topItems.length > 0 ? (
            <div className="mt-4 space-y-3">
              {topItems.map((item, index) => (
                <button key={item.category + ':' + item.name} type="button" onClick={() => { setSearch(item.name); setCategory(item.category); setVisibleCount(30); }} className="flex w-full items-center gap-3 rounded-xl p-1.5 text-left transition hover:bg-slate-50" aria-label={`Filtrer sur ${item.name}`}>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f1f4ee] text-xs font-bold text-[#55735c]">{index + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold text-slate-800">{item.name}</span>
                    <span className="block text-[10px] text-slate-400">{item.count} prise(s) · {formatNumber(item.calories)} kcal</span>
                  </span>
                  <span className="shrink-0 text-[10px] font-semibold text-slate-500">{formatNumber(item.weight)} {item.category === 'drink' ? 'ml' : 'g'}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-5 text-xs text-slate-500">Les aliments et boissons les plus fréquents apparaîtront ici.</p>
          )}
        </article>

        <article className="surface-card min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-bold text-[#1d3325]">Historique des entrées</h2>
              <p className="mt-1 text-[10px] text-slate-500">Recherche, filtres et actions sur chaque prise</p>
            </div>
            <button type="button" onClick={() => { setSortOrder((current) => current === 'newest' ? 'oldest' : 'newest'); setVisibleCount(30); }} className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-[10px] font-bold text-slate-600 hover:bg-slate-50">
              {sortOrder === 'newest' ? 'Plus récentes' : 'Plus anciennes'}
            </button>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <label className="relative block min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input aria-label="Rechercher une entrée" data-testid="entries-search" value={search} onChange={(event) => { setSearch(event.target.value); setVisibleCount(30); }} placeholder="Rechercher un aliment ou une boisson…" className="min-h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
            </label>
            <select aria-label="Filtrer par catégorie" data-testid="entries-category-filter" value={category} onChange={(event) => { setCategory(event.target.value as CategoryFilter); setVisibleCount(30); }} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-emerald-500">
              <option value="all">Toutes catégories</option>
              <option value="food">Aliments</option>
              <option value="drink">Boissons</option>
            </select>
            <select aria-label="Filtrer par repas" data-testid="entries-meal-filter" value={meal} onChange={(event) => { setMeal(event.target.value as MealFilter); setVisibleCount(30); }} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-emerald-500">
              {MEALS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </div>
          {hasActiveFilters && (
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-500">Filtres actifs · {filteredEntries.length} résultat(s)</span>
              <button type="button" onClick={() => { setSearch(''); setCategory('all'); setMeal('all'); setVisibleCount(30); }} className="inline-flex min-h-8 items-center gap-1 text-[10px] font-bold text-emerald-800 hover:text-emerald-950"><X className="h-3 w-3" /> Effacer</button>
            </div>
          )}
          <div className="mt-3 space-y-2" data-testid="entries-list">
            {visibleEntries.map((entry) => (
              <div key={entry.id} data-testid="entries-list-row" className="grid min-w-0 grid-cols-[1fr_auto] items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(95px,.7fr)_minmax(80px,.6fr)_auto]">
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${entry.category === 'drink' ? 'bg-sky-100 text-sky-700' : 'bg-emerald-100 text-emerald-800'}`}>
                      {entry.category === 'drink' ? <Droplets className="h-3.5 w-3.5" /> : <Apple className="h-3.5 w-3.5" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-bold text-slate-800">{entry.name}</span>
                      <span className="block text-[9px] text-slate-400">{shortDate(entry.dateKey)} · {entry.timeStr} · {MEAL_MOMENT_LABELS[entry.mealMoment]}</span>
                    </span>
                  </div>
                </div>
                <span className="text-right text-[10px] font-semibold text-slate-500">{formatNumber(entry.quantity, 2)} {entry.unitLabel} · {formatNumber(entry.totalWeight)} {entry.category === 'drink' ? 'ml' : 'g'}</span>
                <span className="text-right font-mono-num text-xs font-bold text-[#315b3d]">{formatNumber(entry.totalCalories)} kcal</span>
                <div className="col-span-2 flex justify-end gap-1 sm:col-span-1">
                  <button type="button" aria-label={'Modifier ' + entry.name} onClick={() => onEdit(entry)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-slate-500 hover:bg-emerald-50 hover:text-emerald-800"><Pencil className="h-3.5 w-3.5" /></button>
                  <button type="button" aria-label={'Supprimer ' + entry.name} onClick={() => { if (window.confirm('Supprimer cette entrée du journal ?')) onDelete(entry.id); }} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-slate-500 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            ))}
            {filteredEntries.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center">
                <CalendarDays className="mx-auto h-7 w-7 text-slate-300" />
                <p className="mt-3 text-xs font-semibold text-slate-700">{personalEntries.length === 0 ? 'Aucune entrée personnelle pour le moment' : 'Aucune entrée ne correspond à ces filtres'}</p>
                <p className="mt-1 text-[10px] text-slate-500">{personalEntries.length === 0 ? 'Ajoutez une première prise pour commencer votre tableau de bord.' : 'Modifiez la recherche ou effacez les filtres.'}</p>
                {personalEntries.length === 0 && <button type="button" onClick={onOpenAdd} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#1d5b3b] px-4 text-xs font-bold text-white"><Plus className="h-4 w-4" /> Ajouter une entrée</button>}
              </div>
            )}
          </div>
          {hasMoreVisibleEntries && (
            <button type="button" data-testid="entries-show-more" onClick={() => setVisibleCount((count) => count + 30)} className="mt-3 flex min-h-10 w-full items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 transition hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-800">
              Afficher {Math.min(30, filteredEntries.length - visibleCount)} entrées supplémentaires ({filteredEntries.length - visibleCount} restantes)
            </button>
          )}
          <p className="mt-2 text-center text-[10px] text-slate-400">Affichage de {visibleEntries.length} sur {filteredEntries.length} entrées correspondant aux filtres.</p>
          {hasMore && (
            <button type="button" onClick={onLoadMore} disabled={loadingMore} className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#dce8d4] bg-[#f7faf4] text-xs font-bold text-[#286444] transition hover:bg-[#edf4e8] disabled:opacity-50">
              {loadingMore ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-700/20 border-t-emerald-700" /> Chargement…</> : 'Charger les entrées plus anciennes'}
            </button>
          )}
        </article>
      </section>
      <p className="flex items-center gap-2 text-[10px] leading-5 text-slate-400"><Clock3 className="h-3.5 w-3.5 shrink-0" /> Les statistiques suivent les filtres actifs. Les entrées de démonstration sont exclues de ce tableau.</p>
    </div>
  );
}
