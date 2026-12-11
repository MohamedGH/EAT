import { ArrowUpRight, Droplets, Flame, Plus, TrendingUp } from 'lucide-react';
import type { DaySummary, UserSettings } from '../types/nutrition';
import { formatFullFrenchDate } from '../utils/nutrition';

interface DashboardHeroProps {
  summary: DaySummary;
  settings: UserSettings;
  todayKey: string;
  onOpenAdd: (trigger?: HTMLElement) => void;
  onOpenTrends: () => void;
}

export function DashboardHero({ summary, settings, todayKey, onOpenAdd, onOpenTrends }: DashboardHeroProps) {
  const selectedDateLabel = formatFullFrenchDate(summary.dateKey, todayKey);
  const progress = Math.max(0, Math.min(100, summary.calorieProgressPct));
  const radius = 43;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (progress / 100) * circumference;
  const overGoal = summary.remainingCalories < 0;
  const liters = (summary.totalDrinkVolumeMl / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  const hydrationGoal = (settings.dailyHydrationGoalMl / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 });

  return (
    <section aria-label="Vue d'ensemble de votre journée" className="dashboard-hero relative isolate overflow-hidden rounded-[2rem] px-5 py-6 text-white shadow-[0_24px_60px_rgba(16,58,39,.2)] sm:px-7 sm:py-8 lg:px-9 lg:py-9">
      <div aria-hidden="true" className="dashboard-hero-orb dashboard-hero-orb-one" />
      <div aria-hidden="true" className="dashboard-hero-orb dashboard-hero-orb-two" />
      <div className="relative grid items-center gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(320px,.9fr)] lg:gap-10">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[.09] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.16em] text-emerald-50">
            <span className="h-1.5 w-1.5 rounded-full bg-lime-300 shadow-[0_0_0_4px_rgba(190,242,100,.12)]" />
            CarnetCal · votre espace personnel
          </span>
          <h1 className="mt-5 max-w-xl font-display text-[2rem] font-bold leading-[1.08] tracking-[-.045em] sm:text-[2.65rem] lg:text-[3.1rem]">
            Votre équilibre,<br className="hidden sm:block" /> au fil de la journée.
          </h1>
          <p className="mt-4 max-w-lg text-sm leading-6 text-emerald-50/80 sm:text-[15px] sm:leading-7">
            Retrouvez vos repas, vos boissons et vos repères dans un seul journal. Avancez à votre rythme, une prise après l’autre.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={(event) => onOpenAdd(event.currentTarget)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#e6f4ce] px-5 text-sm font-bold text-[#173d2b] shadow-[0_8px_24px_rgba(4,26,16,.16)] transition hover:-translate-y-0.5 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              <Plus className="h-4 w-4" strokeWidth={2.6} /> Ajouter une prise
            </button>
            <button type="button" onClick={onOpenTrends} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/[.07] px-5 text-sm font-semibold text-white transition hover:bg-white/[.14] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              Explorer mes tendances <ArrowUpRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="dashboard-hero-panel mx-auto w-full max-w-[470px] rounded-[1.65rem] border border-white/15 bg-white/[.09] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,.12)] backdrop-blur-md sm:p-5 lg:ml-auto">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.15em] text-emerald-100/70">Votre progression</p>
              <p className="mt-1 text-sm font-semibold text-white">Repère calorique · {selectedDateLabel}</p>
            </div>
            <span className="rounded-full border border-white/15 bg-white/[.08] px-2.5 py-1 text-[10px] font-semibold text-emerald-50">En direct</span>
          </div>
          <div className="flex items-center gap-5 py-5 sm:gap-7">
            <div className="relative h-[112px] w-[112px] shrink-0">
              <svg className="-rotate-90" viewBox="0 0 112 112" width="112" height="112" aria-hidden="true">
                <circle cx="56" cy="56" r={radius} fill="none" stroke="rgba(255,255,255,.13)" strokeWidth="8" />
                <circle cx="56" cy="56" r={radius} fill="none" stroke="#c6ed91" strokeWidth="8" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={dashOffset} />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-[25px] font-bold tracking-tight text-white">{Math.round(summary.calorieProgressPct)}%</span>
                <span className="text-[9px] font-semibold uppercase tracking-wide text-emerald-100/65">objectif</span>
              </div>
            </div>
            <div className="min-w-0">
              <p className="font-mono-num text-[27px] font-bold leading-none tracking-tight text-white sm:text-[31px]">{summary.totalCalories.toLocaleString('fr-FR')}</p>
              <p className="mt-1.5 text-xs text-emerald-50/70">kcal enregistrées sur {settings.dailyCalorieGoal.toLocaleString('fr-FR')}</p>
              <p className={`mt-3 inline-flex items-center gap-1.5 text-xs font-bold ${overGoal ? 'text-amber-200' : 'text-lime-200'}`}>
                <Flame className="h-3.5 w-3.5" />
                {overGoal ? `+${Math.abs(summary.remainingCalories).toLocaleString('fr-FR')} kcal au-dessus` : `${summary.remainingCalories.toLocaleString('fr-FR')} kcal restantes`}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-white/10 bg-[#092d20]/25 p-3">
              <div className="flex items-center gap-1.5 text-emerald-100/70"><Droplets className="h-3.5 w-3.5" /><span className="text-[9px] font-bold uppercase tracking-[.12em]">Hydratation</span></div>
              <p className="mt-2 font-mono-num text-lg font-bold text-white">{liters} <span className="text-[10px] font-semibold text-emerald-100/65">/ {hydrationGoal} L</span></p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#092d20]/25 p-3">
              <div className="flex items-center gap-1.5 text-emerald-100/70"><TrendingUp className="h-3.5 w-3.5" /><span className="text-[9px] font-bold uppercase tracking-[.12em]">Journal</span></div>
              <p className="mt-2 font-mono-num text-lg font-bold text-white">{summary.entryCount} <span className="text-[10px] font-semibold text-emerald-100/65">prise{summary.entryCount > 1 ? 's' : ''}</span></p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
