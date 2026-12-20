import { Droplets, Flame, Scale, Utensils } from 'lucide-react';
import type { DaySummary, UserSettings } from '../types/nutrition';
import { formatFullFrenchDate } from '../utils/nutrition';
import { MicronutrientTable } from './MicronutrientTable';

interface DailySummaryBarProps {
  summary: DaySummary;
  settings: UserSettings;
  todayKey: string;
}

export function DailySummaryBar({ summary, settings, todayKey }: DailySummaryBarProps) {
  const selectedDateLabel = formatFullFrenchDate(summary.dateKey, todayKey);
  const calorieProgress = Math.max(0, Math.min(100, summary.calorieProgressPct));
  const hydrationProgress = Math.max(0, Math.min(100, summary.hydrationProgressPct));
  const overGoal = summary.remainingCalories < 0;
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (calorieProgress / 100) * circumference;
  const drinkLiters = (summary.totalDrinkVolumeMl / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  const hydrationGoalLiters = (settings.dailyHydrationGoalMl / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  const foodShare = summary.totalCalories ? Math.min(100, (summary.foodCalories / summary.totalCalories) * 100) : 0;
  const drinkShare = summary.totalCalories ? Math.min(100, (summary.drinkCalories / summary.totalCalories) * 100) : 0;

  return (
    <section aria-label="Résumé nutritionnel de la journée" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[.17em] text-[#718675]">Votre tableau de bord</p>
          <h2 className="mt-1 font-display text-lg font-bold tracking-[-.03em] text-[#1d3325] sm:text-xl">Les indicateurs de la journée</h2>
          <p className="mt-0.5 text-xs text-[#7d897e]">Une lecture simple de vos apports et de votre activité.</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-[#dce9d5] bg-[#f0f6eb] px-3 py-1.5 text-[10px] font-bold text-[#3d714b]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#63a56b]" /> {selectedDateLabel}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <article className="surface-card flex min-h-[168px] flex-col justify-between p-4 sm:min-h-[182px] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[11px] font-bold text-[#66766a]">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#fff0df] text-[#c16d2a]"><Flame className="h-4 w-4" /></span>
              Calories
            </div>
            <span className="text-[9px] font-bold uppercase tracking-wide text-[#9aa49a]">KCAL</span>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p data-testid="daily-total-calories" className="font-mono-num text-[25px] font-bold tracking-[-.05em] text-[#1b2e21] sm:text-[30px]">{summary.totalCalories.toLocaleString('fr-FR')}</p>
              <p className="mt-1 text-[10px] text-[#8a968b]">sur {settings.dailyCalorieGoal.toLocaleString('fr-FR')} kcal</p>
            </div>
            <div className="relative h-[70px] w-[70px] shrink-0">
              <svg className="-rotate-90" width="70" height="70" viewBox="0 0 70 70" aria-hidden="true">
                <circle cx="35" cy="35" r={radius} fill="none" stroke="#edf1e9" strokeWidth="6" />
                <circle cx="35" cy="35" r={radius} fill="none" stroke={overGoal ? '#d18b3b' : '#43855a'} strokeWidth="6" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={dashOffset} />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center font-mono-num text-[11px] font-bold text-[#314638]">{Math.round(summary.calorieProgressPct)}%</span>
            </div>
          </div>
          <p className={`mt-2 text-[10px] font-bold ${overGoal ? 'text-amber-700' : 'text-[#43815a]'}`}>
            {overGoal ? `+${Math.abs(summary.remainingCalories).toLocaleString('fr-FR')} kcal au-dessus` : `${summary.remainingCalories.toLocaleString('fr-FR')} kcal restantes`}
          </p>
        </article>

        <article className="surface-card flex min-h-[168px] flex-col justify-between p-4 sm:min-h-[182px] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[11px] font-bold text-[#66766a]">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#e6f3fb] text-[#347ca4]"><Droplets className="h-4 w-4" /></span>
              Hydratation
            </div>
            <span className="hidden text-[9px] font-bold uppercase tracking-wide text-[#9aa49a] sm:inline">EAU & BOISSONS</span>
          </div>
          <div className="mt-3">
            <p data-testid="daily-total-hydration" className="font-mono-num text-[25px] font-bold tracking-[-.05em] text-[#1b2e21] sm:text-[30px]">{summary.totalDrinkVolumeMl.toLocaleString('fr-FR')} <span className="text-xs font-semibold tracking-normal text-[#8a968b]">ml</span></p>
            <p className="mt-1 text-[10px] text-[#8a968b]">{drinkLiters} L enregistrés · objectif {hydrationGoalLiters} L</p>
          </div>
          <div className="mt-4">
            <div className="h-2 overflow-hidden rounded-full bg-[#eaf2f6]">
              <div className="h-full rounded-full bg-gradient-to-r from-[#4c9ac1] to-[#7bc4d8] transition-all duration-500" style={{ width: `${hydrationProgress}%` }} />
            </div>
            <p className="mt-2 text-[10px] font-bold text-[#477e9a]">{summary.hydrationProgressPct}% de votre repère hydrique</p>
          </div>
        </article>

        <article className="surface-card flex min-h-[168px] flex-col justify-between p-4 sm:min-h-[182px] sm:p-5">
          <div className="flex items-center gap-2 text-[11px] font-bold text-[#66766a]">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#fff1e8] text-[#c36f3c]"><Utensils className="h-4 w-4" /></span>
            Répartition des apports
          </div>
          <div className="mt-4 space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px]">
                <span className="font-semibold text-[#879187]">Aliments</span>
                <span className="font-mono-num font-bold text-[#33483a]">{summary.foodCalories.toLocaleString('fr-FR')} kcal</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[#f5ede4]"><div className="h-full rounded-full bg-[#d99554]" style={{ width: `${foodShare}%` }} /></div>
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px]">
                <span className="font-semibold text-[#879187]">Boissons</span>
                <span className="font-mono-num font-bold text-[#33483a]">{summary.drinkCalories.toLocaleString('fr-FR')} kcal</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[#e8f1f5]"><div className="h-full rounded-full bg-[#6ca9c4]" style={{ width: `${drinkShare}%` }} /></div>
            </div>
          </div>
          <p className="mt-3 text-[10px] text-[#9aa49a]">Calories calculées à partir des entrées.</p>
        </article>

        <article className="surface-card flex min-h-[168px] flex-col justify-between p-4 sm:min-h-[182px] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[11px] font-bold text-[#66766a]">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#edf0e7] text-[#637b50]"><Scale className="h-4 w-4" /></span>
              Activité du journal
            </div>
            <span className="rounded-full bg-[#f1f5ed] px-2 py-1 text-[9px] font-bold text-[#69816b]">JOURNÉE SUIVIE</span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <p className="font-mono-num text-[25px] font-bold tracking-[-.05em] text-[#1b2e21] sm:text-[29px]">{summary.entryCount}</p>
              <p className="mt-1 text-[10px] text-[#8a968b]">prise{summary.entryCount > 1 ? 's' : ''}</p>
            </div>
            <div>
              <p className="font-mono-num text-[25px] font-bold tracking-[-.05em] text-[#1b2e21] sm:text-[29px]">{summary.totalFoodWeightG.toLocaleString('fr-FR')}</p>
              <p className="mt-1 text-[10px] text-[#8a968b]">grammes d'aliments</p>
            </div>
          </div>
          <p className="mt-3 text-[10px] text-[#9aa49a]">Les quantités enregistrées sur la journée.</p>
        </article>
      </div>
      <MicronutrientTable values={summary.micronutrients} />
    </section>
  );
}
