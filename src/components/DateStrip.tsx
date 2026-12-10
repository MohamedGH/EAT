import { Calendar } from 'lucide-react';
import { formatFullFrenchDate, formatShortFrenchDay, shiftDateKey } from '../utils/nutrition';

interface DateStripProps {
  selectedDate: string;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
}

export function DateStrip({ selectedDate, todayKey, onSelectDate }: DateStripProps) {
  // Show 7 days ending on max(todayKey, selectedDate) or centered cleanly on recent 7 days
  const days: string[] = [];
  const anchor = selectedDate > todayKey ? selectedDate : todayKey;
  for (let i = 6; i >= 0; i--) {
    days.push(shiftDateKey(anchor, -i));
  }

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          {formatFullFrenchDate(selectedDate, todayKey)}
        </h1>
        <p className="text-sm text-slate-500 mt-0.5 tabular-nums">{selectedDate}</p>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
        <div className="flex items-center gap-1.5" role="group" aria-label="Sélection rapide du jour">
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
                className={`min-h-[44px] min-w-[46px] px-2.5 py-1.5 rounded-xl flex flex-col items-center justify-center transition-colors shrink-0 ${
                  isSelected
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                <span className="text-[11px] leading-tight opacity-80">{weekday}</span>
                <span className="font-mono-num text-sm font-semibold leading-tight tabular-nums">
                  {dayNum}
                </span>
              </button>
            );
          })}
        </div>

        <label className="relative min-h-[44px] min-w-[44px] flex items-center justify-center bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-2.5 cursor-pointer shrink-0">
          <Calendar className="w-4 h-4 text-slate-600 pointer-events-none" />
          <span className="sr-only">Choisir une date</span>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) onSelectDate(e.target.value);
            }}
            aria-label="Choisir une autre date"
            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
          />
        </label>
      </div>
    </div>
  );
}
