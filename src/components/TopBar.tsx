import { BarChart3, BookOpen, CalendarDays, Plus, SlidersHorizontal, Sprout, Target } from 'lucide-react';

export type AppTab = 'journal' | 'catalog' | 'trends' | 'goals';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenQuickAdd: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string; icon: typeof CalendarDays }[] = [
  { id: 'journal', label: 'Journal', icon: CalendarDays },
  { id: 'catalog', label: 'Catalogue', icon: BookOpen },
  { id: 'trends', label: 'Tendances', icon: BarChart3 },
  { id: 'goals', label: 'Objectifs', icon: Target },
];

export function TopBar({ activeTab, onSelectTab, onOpenQuickAdd }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-emerald-950/5 bg-white/85 shadow-[0_4px_24px_rgba(27,65,43,0.035)] backdrop-blur-xl">
      <div className="mx-auto flex h-[66px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => onSelectTab('journal')}
          aria-label="CarnetCal, ouvrir le journal"
          className="group flex min-w-0 items-center gap-2.5 rounded-xl text-left"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br from-emerald-700 to-emerald-900 text-white shadow-[0_5px_13px_rgba(29,99,61,.2)] transition-transform group-hover:-rotate-3">
            <Sprout className="h-5 w-5" strokeWidth={2.2} />
          </span>
          <span className="min-w-0">
            <span className="block font-display text-[17px] font-bold leading-tight tracking-tight text-slate-900">CarnetCal</span>
            <span className="hidden text-[10px] font-medium tracking-[.11em] text-slate-500 sm:block">VOTRE JOURNAL QUOTIDIEN</span>
          </span>
        </button>

        <nav aria-label="Navigation principale" className="hidden items-center gap-1 rounded-2xl border border-slate-100 bg-slate-50/85 p-1 md:flex">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 text-[13px] font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${
                  isActive
                    ? 'bg-white text-emerald-800 shadow-[0_2px_8px_rgba(24,60,39,.09)]'
                    : 'text-slate-500 hover:bg-white/70 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={isActive ? 2.3 : 1.9} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectTab('goals')}
            aria-label="Objectifs et compte"
            aria-pressed={activeTab === 'goals'}
            className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors md:hidden ${
              activeTab === 'goals'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={onOpenQuickAdd}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-800 px-3.5 text-[13px] font-semibold text-white shadow-[0_5px_14px_rgba(29,99,61,.16)] transition-all hover:-translate-y-0.5 hover:bg-emerald-900 hover:shadow-[0_8px_18px_rgba(29,99,61,.22)] active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 sm:px-4"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} />
            <span className="hidden sm:inline">Nouvelle prise</span>
            <span className="sm:hidden">Ajouter</span>
          </button>
        </div>
      </div>
    </header>
  );
}