import { Droplets, Scale, Utensils, Wallet } from 'lucide-react';
import type { DaySummary, UserSettings } from '../types/nutrition';

interface DailySummaryBarProps {
  summary: DaySummary;
  settings: UserSettings;
}

export function DailySummaryBar({ summary, settings }: DailySummaryBarProps) {
  const isOverCalorieGoal = summary.remainingCalories < 0;
  const radius = 27;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (summary.calorieProgressPct / 100) * circumference;
  const drinkLiters = (summary.totalDrinkVolumeMl / 1000).toFixed(2).replace('.', ',');
  const hydrationGoalLiters = (settings.dailyHydrationGoalMl / 1000).toFixed(1).replace('.', ',');

  return (
    <section aria-label="Résumé nutritionnel du jour" className="space-y-3">
      <div className="flex items-center justify-between gap-3 px-1">
        <div>
          <h2 className="font-display text-sm font-bold text-slate-800">En un coup d'œil</h2>
          <p className="mt-0.5 text-xs text-slate-500">Vos repères de la journée</p>
        </div>
        <span className="rounded-full border border-emerald-100 bg-emerald-50/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.08em] text-emerald-800">
          Aujourd'hui · suivi
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <article className="surface-card flex min-h-[138px] items-center justify-between gap-2 p-3.5 sm:min-h-[154px] sm:p-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800"><Wallet className="h-3.5 w-3.5" /></span>
              Calories
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-1">
              <span data-testid="daily-total-calories" className="font-mono-num text-[23px] font-bold tracking-tight text-slate-900 sm:text-[27px]">{summary.totalCalories}</span>
              <span className="text-[10px] text-slate-400">/ {settings.dailyCalorieGoal}</span>
            </div>
            <p className={`mt-1 text-[11px] font-semibold tabular-nums ${isOverCalorieGoal ? 'text-amber-700' : 'text-emerald-700'}`}>
              {isOverCalorieGoal ? `+${Math.abs(summary.remainingCalories)} kcal` : `${summary.remainingCalories} kcal restantes`}
            </p>
          </div>
          <div className="relative flex h-[58px] w-[58px] shrink-0 items-center justify-center sm:h-[66px] sm:w-[66px]">
            <svg className="-rotate-90" width="100%" height="100%" viewBox="0 0 66 66" aria-hidden="true">
              <circle cx="33" cy="33" r={radius} fill="none" stroke="#edf2ee" strokeWidth="6" />
              <circle cx="33" cy="33" r={radius} fill="none" stroke={isOverCalorieGoal ? '#d97706' : '#24784b'} strokeWidth="6" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={dashOffset} />
            </svg>
            <span className="absolute font-mono-num text-[11px] font-bold text-slate-800">{summary.calorieProgressPct}%</span>
          </div>
        </article>

        <article className="surface-card flex min-h-[138px] flex-col justify-between p-3.5 sm:min-h-[154px] sm:p-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-700"><Droplets className="h-3.5 w-3.5" /></span>
              Hydratation
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-1">
              <span data-testid="daily-total-hydration" className="font-mono-num text-[23px] font-bold tracking-tight text-slate-900 sm:text-[27px]">{summary.totalDrinkVolumeMl}</span>
              <span className="text-[10px] text-slate-400">ml · {drinkLiters} L</span>
            </div>
          </div>
          <div className="mt-3">
            <div className="h-2 overflow-hidden rounded-full bg-sky-50">
              <div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-300" style={{ width: `${summary.hydrationProgressPct}%` }} />
            </div>
            <p className="mt-1.5 text-[10px] font-medium text-slate-500">Objectif {hydrationGoalLiters} L · {summary.hydrationProgressPct}%</p>
          </div>
        </article>

        <article className="surface-card flex min-h-[138px] flex-col justify-between p-3.5 sm:min-h-[154px] sm:p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-orange-700"><Utensils className="h-3.5 w-3.5" /></span>
            Répartition
          </div>
          <div className="mt-2 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">Aliments</span>
              <span className="font-mono-num font-bold text-slate-800">{summary.foodCalories} kcal</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-orange-50">
              <div className="h-full rounded-full bg-orange-400" style={{ width: `${summary.totalCalories ? (summary.foodCalories / summary.totalCalories) * 100 : 0}%` }} />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">Boissons</span>
              <span className="font-mono-num font-bold text-slate-800">{summary.drinkCalories} kcal</span>
            </div>
          </div>
        </article>

        <article className="surface-card flex min-h-[138px] flex-col justify-between p-3.5 sm:min-h-[154px] sm:p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-violet-700"><Scale className="h-3.5 w-3.5" /></span>
            Quantités
          </div>
          <div className="mt-2 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">Aliments</span>
              <span className="font-mono-num font-bold text-slate-800">{summary.totalFoodWeightG} g</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">Prises</span>
              <span className="font-mono-num font-bold text-slate-800">{summary.entryCount}</span>
            </div>
            <p className="text-[10px] text-slate-400">Enregistrées sur cette journée</p>
          </div>
        </article>
      </div>
    </section>
  );
}