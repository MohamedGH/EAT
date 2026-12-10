import { useMemo, useState } from 'react';
import type { IntakeEntry, UserSettings } from '../types/nutrition';
import { buildPeriodStats } from '../utils/nutrition';

interface TrendsViewProps {
  entries: IntakeEntry[];
  todayKey: string;
  settings: UserSettings;
  onSelectDateFromChart: (dateKey: string) => void;
}

export function TrendsView({
  entries,
  todayKey,
  settings,
  onSelectDateFromChart,
}: TrendsViewProps) {
  const [daysCount, setDaysCount] = useState<7 | 14>(7);

  const stats = useMemo(
    () => buildPeriodStats(entries, todayKey, daysCount),
    [entries, todayKey, daysCount]
  );

  const avgCalories = useMemo(() => {
    const activeDays = stats.filter((d) => d.entryCount > 0);
    if (activeDays.length === 0) return 0;
    const sum = activeDays.reduce((acc, d) => acc + d.totalCalories, 0);
    return Math.round(sum / activeDays.length);
  }, [stats]);

  const avgHydration = useMemo(() => {
    const activeDays = stats.filter((d) => d.entryCount > 0);
    if (activeDays.length === 0) return 0;
    const sum = activeDays.reduce((acc, d) => acc + d.totalDrinkVolumeMl, 0);
    return Math.round(sum / activeDays.length);
  }, [stats]);

  const topItems = useMemo(() => {
    const map = new Map<string, { name: string; count: number; totalCalories: number }>();
    for (const e of entries) {
      const key = e.name.toLowerCase();
      const existing = map.get(key) || { name: e.name, count: 0, totalCalories: 0 };
      existing.count += 1;
      existing.totalCalories += e.totalCalories;
      map.set(key, existing);
    }
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 6);
  }, [entries]);

  const maxCal = Math.max(
    settings.dailyCalorieGoal * 1.15,
    ...stats.map((s) => s.totalCalories),
    500
  );

  const maxHydration = Math.max(
    settings.dailyHydrationGoalMl * 1.15,
    ...stats.map((s) => s.totalDrinkVolumeMl),
    500
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Tendances &amp; Historique
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Évolution de vos apports caloriques et de votre hydratation sur les derniers jours.
          </p>
        </div>

        <div
          role="group"
          aria-label="Période affichée"
          className="inline-flex items-center p-1 bg-slate-200/70 rounded-xl self-start"
        >
          <button
            type="button"
            onClick={() => setDaysCount(7)}
            aria-pressed={daysCount === 7}
            className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              daysCount === 7 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            7 jours
          </button>
          <button
            type="button"
            onClick={() => setDaysCount(14)}
            aria-pressed={daysCount === 14}
            className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              daysCount === 14 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            14 jours
          </button>
        </div>
      </div>

      {/* Period KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Moyenne calorique (jours actifs)</p>
          <p className="mt-1 font-mono-num text-2xl font-semibold text-slate-900 tabular-nums">
            {avgCalories} kcal
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Objectif : {settings.dailyCalorieGoal} kcal/jour
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Hydratation moyenne</p>
          <p className="mt-1 font-mono-num text-2xl font-semibold text-sky-700 tabular-nums">
            {avgHydration} ml
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Objectif : {settings.dailyHydrationGoalMl} ml/jour
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Total des prises enregistrées</p>
          <p className="mt-1 font-mono-num text-2xl font-semibold text-slate-900 tabular-nums">
            {entries.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Aliments et boissons confondus</p>
        </div>
      </div>

      {/* Calories Bar Chart */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Apport calorique quotidien (kcal)
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            Ligne pointillée : {settings.dailyCalorieGoal} kcal
          </span>
        </div>

        <div className="relative pt-6">
          <div className="relative h-44">
            {/* Goal Line */}
            <div
              className="absolute left-0 right-0 border-t border-dashed border-amber-500/80 pointer-events-none z-10"
              style={{
                bottom: `${Math.min(96, (settings.dailyCalorieGoal / maxCal) * 100)}%`,
              }}
            />

            <div
              className="h-full grid gap-2 items-end"
              style={{ gridTemplateColumns: `repeat(${daysCount}, minmax(0, 1fr))` }}
            >
              {stats.map((day) => {
                const heightPct = Math.max(3, Math.round((day.totalCalories / maxCal) * 100));
                const isOver = day.totalCalories > settings.dailyCalorieGoal;
                return (
                  <button
                    key={day.dateKey}
                    type="button"
                    onClick={() => onSelectDateFromChart(day.dateKey)}
                    aria-label={`${day.shortLabel} : ${day.totalCalories} kcal`}
                    className="h-full flex flex-col justify-end items-center gap-1 group focus-visible:outline-2 focus-visible:outline-emerald-600 rounded"
                  >
                    <span className="font-mono-num text-[11px] text-slate-600 bg-white/90 px-1 rounded tabular-nums truncate max-w-full z-20">
                      {day.totalCalories > 0 ? day.totalCalories : '—'}
                    </span>
                    <div
                      className={`w-full max-w-[36px] rounded-t-lg transition-all duration-200 ${
                        day.totalCalories === 0
                          ? 'bg-slate-100'
                          : isOver
                            ? 'bg-amber-500 group-hover:bg-amber-600'
                            : 'bg-emerald-600 group-hover:bg-emerald-700'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="mt-2 grid gap-2"
            style={{ gridTemplateColumns: `repeat(${daysCount}, minmax(0, 1fr))` }}
          >
            {stats.map((day) => (
              <span
                key={`label_${day.dateKey}`}
                className="text-center text-[11px] text-slate-500 whitespace-nowrap"
              >
                {daysCount === 14 ? day.shortLabel.split(' ')[1] : day.shortLabel}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Hydration & Top Items */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Hydratation quotidienne (ml)
          </h2>

          <div className="h-44 pt-4 grid gap-2 items-end" style={{ gridTemplateColumns: `repeat(${daysCount}, minmax(0, 1fr))` }}>
            {stats.map((day) => {
              const heightPct = Math.max(2, Math.round((day.totalDrinkVolumeMl / maxHydration) * 100));
              return (
                <button
                  key={day.dateKey}
                  type="button"
                  onClick={() => onSelectDateFromChart(day.dateKey)}
                  aria-label={`${day.shortLabel} : ${day.totalDrinkVolumeMl} ml`}
                  className="h-full flex flex-col justify-end items-center gap-1.5 group rounded"
                >
                  <span className="font-mono-num text-[11px] text-slate-600 tabular-nums truncate max-w-full">
                    {day.totalDrinkVolumeMl > 0 ? day.totalDrinkVolumeMl : '—'}
                  </span>
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      className={`w-full max-w-[32px] rounded-t-lg transition-all duration-200 ${
                        day.totalDrinkVolumeMl === 0
                          ? 'bg-slate-100'
                          : 'bg-sky-600 group-hover:bg-sky-700'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="text-[11px] text-slate-500 whitespace-nowrap">
                    {daysCount === 14 ? day.shortLabel.split(' ')[1] : day.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Habitudes les plus fréquentes
          </h2>
          {topItems.length === 0 ? (
            <p className="text-sm text-slate-500">Aucune donnée disponible.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {topItems.map((item) => (
                <li key={item.name} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                    <p className="text-xs text-slate-500 tabular-nums">{item.count} fois</p>
                  </div>
                  <span className="font-mono-num text-xs font-semibold text-slate-700 tabular-nums shrink-0">
                    {item.totalCalories} kcal cumulées
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
