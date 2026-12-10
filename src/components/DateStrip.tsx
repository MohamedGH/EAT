import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatFullFrenchDate, formatShortFrenchDay, shiftDateKey } from '../utils/nutrition';

interface DateStripProps {
  selectedDate: string;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
}

export function DateStrip({ selectedDate, todayKey, onSelectDate }: DateStripProps) {
  const anchor = selectedDate;
  const days: string[] = [];
  for (let i = 6; i >= 0; i--) days.push(shiftDateKey(anchor, -i));

  const moveWeek = (delta: number) => {
    const nextDate = shiftDateKey(selectedDate, delta * 7);
    onSelectDate(delta > 0 && nextDate > todayKey ? todayKey : nextDate);
  };
  const isToday = selectedDate === todayKey;

  return (
    <section className="flex flex-col gap-4 rounded-[26px] border border-emerald-950/[.06] bg-white/80 p-4 shadow-[0_8px_28px_rgba(31,68,44,.045)] sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800">
          <CalendarDays className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-[25px]">
              {formatFullFrenchDate(selectedDate, todayKey)}
            </h1>
            {isToday && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[.08em] text-emerald-800">Aujourd'hui</span>}
          </div>
          <p className="mt-1 text-xs text-slate-500">Votre alimentation et votre hydratation, jour après jour.</p>
        </div>
      </div>

      <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-end">
        <button
          type="button"
          onClick={() => moveWeek(-1)}
          aria-label="Afficher les dates précédentes"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-800"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="flex min-w-0 flex-1 items-center justify-between gap-1 sm:flex-initial sm:gap-1.5" role="group" aria-label="Sélection rapide du jour">
          {days.map((dateKey) => {
            const { weekday, dayNum } = formatShortFrenchDay(dateKey);
            const isSelected = dateKey === selectedDate;
            return (
              <button
                key={dateKey}
                type="button"
                onClick={() => onSelectDate(dateKey)}
                aria-pressed={isSelected}
                aria-label={`${weekday} ${dayNum}`}
                className={`flex min-h-[48px] min-w-0 flex-1 flex-col items-center justify-center rounded-[13px] px-1.5 transition-all sm:min-w-[44px] sm:flex-initial sm:px-2.5 ${
                  isSelected
                    ? 'bg-emerald-800 text-white shadow-[0_5px_14px_rgba(29,99,61,.2)]'
                    : 'border border-slate-100 bg-slate-50/80 text-slate-500 hover:border-emerald-100 hover:bg-emerald-50 hover:text-emerald-900'
                }`}
              >
                <span className="text-[10px] font-semibold uppercase leading-tight opacity-80">{weekday}</span>
                <span className="mt-0.5 font-mono-num text-sm font-bold leading-tight">{dayNum}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => moveWeek(1)}
          disabled={selectedDate >= todayKey}
          aria-label="Afficher les dates suivantes"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-800 disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <label className="relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-800">
          <CalendarDays className="h-4 w-4 pointer-events-none" />
          <span className="sr-only">Choisir une date</span>
          <input
            type="date"
            max={todayKey}
            value={selectedDate}
            onChange={(e) => { if (e.target.value) onSelectDate(e.target.value); }}
            aria-label="Choisir une autre date"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>
    </section>
  );
}