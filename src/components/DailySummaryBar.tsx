import type { DaySummary, UserSettings } from '../types/nutrition';

interface DailySummaryBarProps {
  summary: DaySummary;
  settings: UserSettings;
}

export function DailySummaryBar({ summary, settings }: DailySummaryBarProps) {
  const isOverCalorieGoal = summary.remainingCalories < 0;
  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (summary.calorieProgressPct / 100) * circumference;

  const drinkLiters = (summary.totalDrinkVolumeMl / 1000).toFixed(2).replace('.', ',');
  const hydrationGoalLiters = (settings.dailyHydrationGoalMl / 1000).toFixed(1).replace('.', ',');

  return (
    <section
      aria-label="Résumé nutritionnel du jour"
      className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
    >
      {/* Calories Totales */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 flex items-center justify-between gap-2 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">Calories</p>
          <div className="mt-1 flex items-baseline gap-1 flex-wrap">
            <span
              data-testid="daily-total-calories"
              className="font-mono-num text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums"
            >
              {summary.totalCalories}
            </span>
            <span className="text-[11px] sm:text-xs text-slate-500">/ {settings.dailyCalorieGoal}</span>
          </div>
          <p
            className={`mt-1 text-[11px] sm:text-xs font-medium tabular-nums truncate ${
              isOverCalorieGoal ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {isOverCalorieGoal
              ? `+${Math.abs(summary.remainingCalories)} kcal`
              : `${summary.remainingCalories} restantes`}
          </p>
        </div>

        <div className="relative w-12 h-12 sm:w-16 sm:h-16 shrink-0 flex items-center justify-center">
          <svg className="w-12 h-12 sm:w-16 sm:h-16 -rotate-90" viewBox="0 0 68 68" aria-hidden="true">
            <circle
              cx="34"
              cy="34"
              r={radius}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="6"
            />
            <circle
              cx="34"
              cy="34"
              r={radius}
              fill="none"
              stroke={isOverCalorieGoal ? '#d97706' : '#059669'}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <span className="absolute font-mono-num text-[11px] sm:text-xs font-semibold text-slate-800 tabular-nums">
            {summary.calorieProgressPct}%
          </span>
        </div>
      </div>

      {/* Hydratation */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">Hydratation</p>
          <div className="mt-1 flex items-baseline gap-1 flex-wrap">
            <span
              data-testid="daily-total-hydration"
              className="font-mono-num text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums"
            >
              {summary.totalDrinkVolumeMl}
            </span>
            <span className="text-[11px] sm:text-xs text-slate-500">ml ({drinkLiters} L)</span>
          </div>
        </div>

        <div className="mt-2.5 sm:mt-3">
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-sky-600 rounded-full transition-all duration-200"
              style={{ width: `${summary.hydrationProgressPct}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] sm:text-xs text-slate-500 tabular-nums truncate">
            Objectif {hydrationGoalLiters} L · {summary.hydrationProgressPct}%
          </p>
        </div>
      </div>

      {/* Répartition Aliments / Boissons */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between">
        <p className="text-xs font-medium text-slate-500">Répartition</p>
        <div className="mt-2 space-y-1">
          <div className="flex items-center justify-between text-xs sm:text-sm">
            <span className="text-slate-600">Aliments</span>
            <span className="font-mono-num font-medium text-slate-900 tabular-nums">
              {summary.foodCalories} kcal
            </span>
          </div>
          <div className="flex items-center justify-between text-xs sm:text-sm">
            <span className="text-slate-600">Boissons</span>
            <span className="font-mono-num font-medium text-sky-700 tabular-nums">
              {summary.drinkCalories} kcal
            </span>
          </div>
        </div>
      </div>

      {/* Poids total consommé */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between">
        <p className="text-xs font-medium text-slate-500">Poids &amp; Prises</p>
        <div className="mt-2 space-y-1">
          <div className="flex items-center justify-between text-xs sm:text-sm">
            <span className="text-slate-600">Solides</span>
            <span className="font-mono-num font-medium text-slate-900 tabular-nums">
              {summary.totalFoodWeightG} g
            </span>
          </div>
          <div className="flex items-center justify-between text-xs sm:text-sm">
            <span className="text-slate-600">Prises</span>
            <span className="font-mono-num font-medium text-slate-900 tabular-nums">
              {summary.entryCount}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
