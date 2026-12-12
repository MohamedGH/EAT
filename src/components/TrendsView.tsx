import { useMemo, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, BarChart3, CalendarCheck, Droplets, Flame, Target, TrendingUp } from 'lucide-react';
import type { IntakeEntry, UserSettings, UXDisplaySettings, UXTrendCard, UXTrendChart, UXTrendIndicator } from '../types/nutrition';
import { buildPeriodStats } from '../utils/nutrition';

interface TrendsViewProps {
  entries: IntakeEntry[];
  todayKey: string;
  settings: UserSettings;
  uxDisplaySettings: UXDisplaySettings;
  onSelectDateFromChart: (dateKey: string) => void;
  onReorder: <T extends UXTrendCard | UXTrendChart | UXTrendIndicator>(group: 'trendCardOrder' | 'trendChartOrder' | 'trendIndicatorOrder', source: T, target: T) => void;
}

export function TrendsView({ entries, todayKey, settings, uxDisplaySettings, onSelectDateFromChart, onReorder }: TrendsViewProps) {
  const [daysCount, setDaysCount] = useState<7 | 14>(7);
  const stats = useMemo(() => buildPeriodStats(entries, todayKey, daysCount), [entries, todayKey, daysCount]);
  const activeDays = stats.filter((day) => day.entryCount > 0);
  const avgCalories = activeDays.length
    ? Math.round(activeDays.reduce((sum, day) => sum + day.totalCalories, 0) / activeDays.length)
    : 0;
  const avgHydration = activeDays.length
    ? Math.round(activeDays.reduce((sum, day) => sum + day.totalDrinkVolumeMl, 0) / activeDays.length)
    : 0;
  const calorieGoalDays = activeDays.filter((day) => day.totalCalories <= settings.dailyCalorieGoal).length;
  const hydrationGoalDays = activeDays.filter((day) => day.totalDrinkVolumeMl >= settings.dailyHydrationGoalMl).length;

  const topItems = useMemo(() => {
    const startDate = stats[0]?.dateKey ?? todayKey;
    const map = new Map<string, { name: string; count: number; totalCalories: number }>();
    for (const entry of entries) {
      if (entry.dateKey < startDate || entry.dateKey > todayKey) continue;
      const key = entry.name.trim().toLocaleLowerCase('fr');
      const current = map.get(key) || { name: entry.name, count: 0, totalCalories: 0 };
      current.count += 1;
      current.totalCalories += entry.totalCalories;
      map.set(key, current);
    }
    return [...map.values()].sort((a, b) => b.count - a.count || b.totalCalories - a.totalCalories).slice(0, 5);
  }, [entries, stats, todayKey]);

  const maxCal = Math.max(settings.dailyCalorieGoal * 1.15, ...stats.map((day) => day.totalCalories), 500);
  const maxHydration = Math.max(settings.dailyHydrationGoalMl * 1.15, ...stats.map((day) => day.totalDrinkVolumeMl), 500);
  const firstActiveDay = activeDays[0];
  const lastActiveDay = activeDays[activeDays.length - 1];
  const caloriesTrend = firstActiveDay && lastActiveDay && firstActiveDay.dateKey !== lastActiveDay.dateKey
    ? lastActiveDay.totalCalories - firstActiveDay.totalCalories
    : 0;

  const trendChartCards = {
    calories: (
      <section className="surface-card overflow-hidden" data-trend-card="calories">
        <div className="flex flex-col gap-2 border-b border-[#edf0e8] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="font-display text-sm font-bold text-[#1d3325]">Apports caloriques par jour</h2>
            <p data-ux-display="guided" className="mt-1 text-xs text-[#7b887d]">Sélectionnez une colonne pour ouvrir cette journée dans le journal.</p>
          </div>
          <span className="inline-flex items-center gap-2 text-[10px] font-semibold text-[#7b887d]"><span className="h-2 w-2 rounded-full bg-amber-400" /> Objectif : {settings.dailyCalorieGoal.toLocaleString('fr-FR')} kcal</span>
        </div>
        {activeDays.length === 0 ? (
          <div className="flex min-h-56 flex-col items-center justify-center px-5 py-8 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f0f3ec] text-[#7b887d]"><BarChart3 className="h-5 w-5" /></span>
            <p className="mt-3 text-sm font-bold text-[#536357]">Pas encore de données à comparer</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-[#7b887d]">Ajoutez vos prises dans le journal. Les colonnes quotidiennes apparaîtront ici.</p>
          </div>
        ) : (
          <div className="p-4 sm:p-6">
            <div className="relative">
              <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-amber-300" style={{ bottom: `${Math.min(95, (settings.dailyCalorieGoal / maxCal) * 100)}%` }} />
              <div className="grid h-52 items-end gap-1.5 sm:gap-3" style={{ gridTemplateColumns: `repeat(${daysCount}, minmax(0, 1fr))` }}>
                {stats.map((day) => {
                  const percent = day.totalCalories ? Math.max(4, (day.totalCalories / maxCal) * 100) : 2;
                  const over = day.totalCalories > settings.dailyCalorieGoal;
                  return (
                    <button key={day.dateKey} type="button" onClick={() => onSelectDateFromChart(day.dateKey)} aria-label={`${day.shortLabel} : ${day.totalCalories} kcal, ouvrir le journal`} title={`${day.shortLabel} : ${day.totalCalories.toLocaleString('fr-FR')} kcal`} className="group flex h-full min-w-0 flex-col items-center justify-end gap-2 rounded-lg px-0.5 focus-visible:outline-2 focus-visible:outline-emerald-600">
                      <span className="font-mono-num text-[9px] font-semibold text-[#7b887d] sm:text-[10px]">{day.totalCalories ? day.totalCalories.toLocaleString('fr-FR') : '—'}</span>
                      <span className={`relative flex w-full max-w-10 items-end overflow-hidden rounded-t-lg transition-all group-hover:brightness-95 ${over ? 'bg-amber-100' : 'bg-[#edf4e8]'}`} style={{ height: `${percent}%` }}>
                        <span className={`w-full rounded-t-lg transition-all ${over ? 'bg-amber-400' : 'bg-[#43855a]'}`} style={{ height: '100%' }} />
                      </span>
                      <span className="text-[9px] font-semibold text-slate-400 sm:text-[10px]">{daysCount === 14 ? day.shortLabel.split(' ')[1] : day.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>
    ),
    hydration: (
        <section className="surface-card overflow-hidden" data-trend-card="hydration">
          <div className="border-b border-[#edf0e8] px-4 py-4 sm:px-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><Droplets className="h-4 w-4" /></span>
              <div>
                <h2 className="font-display text-sm font-bold text-[#1d3325]">Hydratation quotidienne</h2>
                <p className="mt-0.5 text-[10px] text-[#7b887d]">Volume de boissons enregistré, en millilitres.</p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 p-4 sm:p-5">
            <div className="rounded-2xl bg-sky-50/80 p-3.5">
              <span className="text-[10px] font-semibold text-sky-700">Jours avec objectif atteint</span>
              <p className="mt-1 font-mono-num text-2xl font-bold text-sky-950">{hydrationGoalDays}<span className="ml-1 text-xs text-sky-700/60">/ {activeDays.length}</span></p>
            </div>
            <div className="rounded-2xl bg-[#f7f8f3] p-3.5">
              <span className="text-[10px] font-semibold text-[#7b887d]">Moyenne par jour actif</span>
              <p className="mt-1 font-mono-num text-2xl font-bold text-[#1d3325]">{avgHydration.toLocaleString('fr-FR')}<span className="ml-1 text-xs text-slate-400">ml</span></p>
            </div>
          </div>
          {activeDays.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs leading-5 text-[#7b887d]">Les volumes hydriques apparaîtront dès que vous aurez enregistré vos premières boissons.</div>
          ) : (
            <div className="flex h-36 items-end gap-1.5 px-4 pb-4 sm:gap-3 sm:px-5">
              {stats.map((day) => {
                const percent = day.totalDrinkVolumeMl ? Math.max(4, (day.totalDrinkVolumeMl / maxHydration) * 100) : 2;
                return (
                  <button key={day.dateKey} type="button" onClick={() => onSelectDateFromChart(day.dateKey)} aria-label={`${day.shortLabel} : ${day.totalDrinkVolumeMl} ml, ouvrir le journal`} title={`${day.shortLabel} : ${day.totalDrinkVolumeMl.toLocaleString('fr-FR')} ml`} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5 rounded-lg focus-visible:outline-2 focus-visible:outline-emerald-600">
                    <span className="font-mono-num text-[9px] font-semibold text-slate-400">{day.totalDrinkVolumeMl ? day.totalDrinkVolumeMl : '—'}</span>
                    <span className="flex w-full max-w-9 items-end overflow-hidden rounded-t-md bg-[#e7f2f7] transition group-hover:bg-[#dcecf4]" style={{ height: `${percent}%` }}><span className="w-full rounded-t-md bg-[#5c9fbe]" style={{ height: '100%' }} /></span>
                    <span className="text-[9px] font-semibold text-slate-400">{daysCount === 14 ? day.shortLabel.split(' ')[1] : day.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
    ),
  };

  const trendCards = {
    frequentItems: (
        <section className="surface-card overflow-hidden" data-trend-card="frequent-items">
          <div className="border-b border-[#edf0e8] px-4 py-4 sm:px-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#edf4e8] text-[#4d7759]"><TrendingUp className="h-4 w-4" /></span>
              <div>
                <h2 className="font-display text-sm font-bold text-[#1d3325]">Vos habitudes fréquentes</h2>
                <p className="mt-0.5 text-[10px] text-[#7b887d]">Les aliments et boissons les plus présents sur cette période.</p>
              </div>
            </div>
          </div>
          {topItems.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-[#7b887d]">Les habitudes apparaîtront lorsque vous aurez ajouté des prises.</div>
          ) : (
            <ol className="divide-y divide-slate-100 px-4 sm:px-5">
              {topItems.map((item, index) => (
                <li key={item.name} className="flex items-center gap-3 py-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f0f3ec] font-mono-num text-xs font-bold text-[#7b887d]">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-[#263b2d]">{item.name}</p>
                    <p className="mt-0.5 text-[10px] text-slate-400">{item.count} occurrence{item.count > 1 ? 's' : ''}</p>
                  </div>
                  <span className="shrink-0 font-mono-num text-[10px] font-bold text-[#68766b]">{item.totalCalories.toLocaleString('fr-FR')} kcal</span>
                </li>
              ))}
            </ol>
          )}
        </section>
    ),
    goalSummary: (
      <section className="h-full rounded-[22px] border border-[#dce9d5] bg-[#edf4e8]/60 px-4 py-4 sm:px-5" data-trend-card="goal-summary">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#286444] shadow-sm"><Target className="h-4 w-4" /></span>
          <div>
            <h2 className="text-xs font-bold text-[#173d2b]">Repères de suivi</h2>
            <p className="mt-1 text-xs leading-5 text-[#194c31]/75">
              {activeDays.length === 0
                ? 'Aucune journée n’est encore renseignée sur cette période. Ajoutez vos prises pour commencer à visualiser vos tendances.'
                : `${calorieGoalDays} jour(s) renseigné(s) sous ou au niveau de votre objectif calorique et ${hydrationGoalDays} jour(s) avec votre objectif hydrique atteint. Ces indicateurs décrivent les données enregistrées, pas une évaluation médicale.`}
            </p>
          </div>
        </div>
      </section>
    ),
  };

  return (
    <div className="space-y-6">
      <header className="page-header">
        <div className="flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[17px] bg-[#eaf1e5] text-[#426e50]"><BarChart3 className="h-5 w-5" /></span>
          <div className="page-header-copy">
            <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#426e50]">Votre évolution</p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-[-.04em] text-[#1d3325] sm:text-3xl">Votre évolution</h1>
            <p data-ux-display="guided" className="mt-1 text-sm leading-6 text-[#7b887d]">Prenez du recul sur vos apports et votre hydratation.</p>
          </div>
        </div>
        <div role="group" aria-label="Période affichée" className="inline-flex w-full max-w-[220px] shrink-0 self-start rounded-xl bg-[#f0f3ec] p-1 sm:w-auto sm:self-auto">
          {([7, 14] as const).map((range) => (
            <button key={range} type="button" onClick={() => setDaysCount(range)} aria-pressed={daysCount === range} className={`min-h-9 rounded-lg px-4 text-xs font-bold transition ${daysCount === range ? 'bg-white text-[#194c31] shadow-sm' : 'text-[#7b887d] hover:text-[#263b2d]'}`}>{range} jours</button>
          ))}
        </div>
      </header>

      {Object.values(uxDisplaySettings.trendIndicators).some(Boolean) && (
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {uxDisplaySettings.trendIndicators.avgCalories && (
        <article draggable
          onDragStart={(event) => { event.dataTransfer.setData('text/plain', 'avgCalories'); event.dataTransfer.effectAllowed = 'move'; }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => { event.preventDefault(); onReorder('trendIndicatorOrder', event.dataTransfer.getData('text/plain') as UXTrendIndicator, 'avgCalories'); }}
          data-custom-order="indicator-avgCalories" style={{ order: uxDisplaySettings.trendIndicatorOrder.indexOf('avgCalories') }} className="surface-card p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#7b887d]">Moyenne calorique</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-orange-700"><Flame className="h-4 w-4" /></span>
          </div>
          <p className="mt-3 font-mono-num text-2xl font-bold tracking-tight text-[#1d3325] sm:text-3xl">{avgCalories.toLocaleString('fr-FR')}</p>
          <p data-ux-display="detailed" className="mt-1 text-[10px] text-[#7b887d]">kcal par jour actif</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-orange-50"><div className="h-full rounded-full bg-orange-400" style={{ width: `${Math.min(100, settings.dailyCalorieGoal ? (avgCalories / settings.dailyCalorieGoal) * 100 : 0)}%` }} /></div>
          <p className="mt-1.5 text-[10px] font-semibold text-[#7b887d]">Objectif : {settings.dailyCalorieGoal.toLocaleString('fr-FR')} kcal</p>
        </article>
        )}

        {uxDisplaySettings.trendIndicators.avgHydration && (
        <article draggable
          onDragStart={(event) => { event.dataTransfer.setData('text/plain', 'avgHydration'); event.dataTransfer.effectAllowed = 'move'; }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => { event.preventDefault(); onReorder('trendIndicatorOrder', event.dataTransfer.getData('text/plain') as UXTrendIndicator, 'avgHydration'); }}
          data-custom-order="indicator-avgHydration" style={{ order: uxDisplaySettings.trendIndicatorOrder.indexOf('avgHydration') }} className="surface-card p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#7b887d]">Hydratation moyenne</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><Droplets className="h-4 w-4" /></span>
          </div>
          <p className="mt-3 font-mono-num text-2xl font-bold tracking-tight text-[#1d3325] sm:text-3xl">{avgHydration.toLocaleString('fr-FR')}</p>
          <p data-ux-display="detailed" className="mt-1 text-[10px] text-[#7b887d]">ml par jour actif</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-sky-50"><div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.min(100, settings.dailyHydrationGoalMl ? (avgHydration / settings.dailyHydrationGoalMl) * 100 : 0)}%` }} /></div>
          <p className="mt-1.5 text-[10px] font-semibold text-[#7b887d]">Objectif : {settings.dailyHydrationGoalMl.toLocaleString('fr-FR')} ml</p>
        </article>
        )}

        {uxDisplaySettings.trendIndicators.trackedDays && (
        <article draggable
          onDragStart={(event) => { event.dataTransfer.setData('text/plain', 'trackedDays'); event.dataTransfer.effectAllowed = 'move'; }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => { event.preventDefault(); onReorder('trendIndicatorOrder', event.dataTransfer.getData('text/plain') as UXTrendIndicator, 'trackedDays'); }}
          data-custom-order="indicator-trackedDays" style={{ order: uxDisplaySettings.trendIndicatorOrder.indexOf('trackedDays') }} className="surface-card p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#7b887d]">Jours renseignés</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#edf4e8] text-[#286444]"><CalendarCheck className="h-4 w-4" /></span>
          </div>
          <p className="mt-3 font-mono-num text-2xl font-bold tracking-tight text-[#1d3325] sm:text-3xl">{activeDays.length}<span className="ml-1 text-sm font-semibold text-slate-400">/ {daysCount}</span></p>
          <p data-ux-display="detailed" className="mt-1 text-[10px] text-[#7b887d]">jours avec au moins une prise</p>
          <p className="mt-3 text-[10px] font-semibold text-[#286444]">{Math.round((activeDays.length / daysCount) * 100)} % de la période suivie</p>
          <p className="mt-1.5 text-[10px] text-[#7b887d]">Objectif calorique atteint : <span className="font-bold text-[#286444]">{calorieGoalDays} / {activeDays.length}</span> jour(s) renseigné(s)</p>
        </article>
        )}

        {uxDisplaySettings.trendIndicators.recordedEntries && (
        <article draggable
          onDragStart={(event) => { event.dataTransfer.setData('text/plain', 'recordedEntries'); event.dataTransfer.effectAllowed = 'move'; }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => { event.preventDefault(); onReorder('trendIndicatorOrder', event.dataTransfer.getData('text/plain') as UXTrendIndicator, 'recordedEntries'); }}
          data-custom-order="indicator-recordedEntries" style={{ order: uxDisplaySettings.trendIndicatorOrder.indexOf('recordedEntries') }} className="surface-card p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#7b887d]">Prises enregistrées</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#edf4e8] text-[#4d7759]"><Activity className="h-4 w-4" /></span>
          </div>
          <p className="mt-3 font-mono-num text-2xl font-bold tracking-tight text-[#1d3325] sm:text-3xl">{stats.reduce((sum, day) => sum + day.entryCount, 0)}</p>
          <p className="mt-1 text-[10px] text-[#7b887d]">sur les {daysCount} derniers jours</p>
          <div className="mt-3 flex items-center gap-1.5 text-[10px] font-semibold text-[#7b887d]">
            {caloriesTrend > 0 ? <ArrowUpRight className="h-3.5 w-3.5 text-orange-600" /> : caloriesTrend < 0 ? <ArrowDownRight className="h-3.5 w-3.5 text-[#3d714b]" /> : <Activity className="h-3.5 w-3.5 text-slate-400" />}
            {firstActiveDay && lastActiveDay && firstActiveDay.dateKey !== lastActiveDay.dateKey
              ? `Écart entre journées renseignées : ${caloriesTrend > 0 ? '+' : ''}${caloriesTrend.toLocaleString('fr-FR')} kcal`
              : 'Ajoutez une autre journée pour comparer vos apports'}
          </div>
        </article>
        )}
      </section>
      )}

      {(uxDisplaySettings.trendCharts.calories
        || uxDisplaySettings.trendCharts.hydration
        || uxDisplaySettings.trendCards.frequentItems
        || uxDisplaySettings.trendCards.goalSummary) && (
        <div className="grid gap-5 xl:grid-cols-12" data-testid="trend-content-layout">
          {uxDisplaySettings.trendChartOrder
            .filter((key) => uxDisplaySettings.trendCharts[key])
            .map((key, index) => (
              <div
                key={key}
                draggable
                onDragStart={(event) => { event.dataTransfer.setData('text/plain', 'calories'); event.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => { event.preventDefault(); onReorder('trendChartOrder', event.dataTransfer.getData('text/plain') as UXTrendChart, 'calories'); }}
                draggable
                onDragStart={(event) => { event.dataTransfer.setData('text/plain', 'hydration'); event.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => { event.preventDefault(); onReorder('trendChartOrder', event.dataTransfer.getData('text/plain') as UXTrendChart, 'hydration'); }}
                data-custom-order={`trend-chart-${key}`}
                style={{ order: index }}
                className={`min-w-0 ${uxDisplaySettings.trendCharts.calories && uxDisplaySettings.trendCharts.hydration
                  ? key === 'calories' ? 'xl:col-span-7' : 'xl:col-span-5'
                  : 'xl:col-span-12'}`}
              >
                {trendChartCards[key]}
              </div>
            ))}
          {uxDisplaySettings.trendCardOrder
            .filter((key) => uxDisplaySettings.trendCards[key])
            .map((key, index) => (
              <div
                key={key}
                draggable
                onDragStart={(event) => { event.dataTransfer.setData('text/plain', 'frequentItems'); event.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => { event.preventDefault(); onReorder('trendCardOrder', event.dataTransfer.getData('text/plain') as UXTrendCard, 'frequentItems'); }}
                draggable
                onDragStart={(event) => { event.dataTransfer.setData('text/plain', 'goalSummary'); event.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => { event.preventDefault(); onReorder('trendCardOrder', event.dataTransfer.getData('text/plain') as UXTrendCard, 'goalSummary'); }}
                data-custom-order={`trend-card-${key}`}
                style={{ order: uxDisplaySettings.trendChartOrder.length + index }}
                className={`min-w-0 ${uxDisplaySettings.trendCards.frequentItems && uxDisplaySettings.trendCards.goalSummary
                  ? key === 'frequentItems' ? 'xl:col-span-7' : 'xl:col-span-5'
                  : 'xl:col-span-12'}`}
              >
                {trendCards[key]}
              </div>
            ))}
        </div>
      )}

    </div>
  );
}
