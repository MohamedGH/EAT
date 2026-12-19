import { BarChart3, BookOpen, CalendarDays, ListChecks, Plus, ScanLine, Sprout, Target } from 'lucide-react';

export type AppTab = 'journal' | 'scanner' | 'entries' | 'catalog' | 'trends' | 'goals';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenQuickAdd: (trigger?: HTMLElement) => void;
}

const NAV_ITEMS: { id: AppTab; label: string; icon: typeof CalendarDays }[] = [
  { id: 'journal', label: 'Journal', icon: CalendarDays },
  { id: 'scanner', label: 'Scanner', icon: ScanLine },
  { id: 'entries', label: 'Entrées', icon: ListChecks },
  { id: 'catalog', label: 'Catalogue', icon: BookOpen },
  { id: 'trends', label: 'Tendances', icon: BarChart3 },
  { id: 'goals', label: 'Objectifs', icon: Target },
];

export function TopBar({ activeTab, onSelectTab, onOpenQuickAdd }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#e5eade]/80 bg-[#fbfcf8]/90 shadow-[0_5px_28px_rgba(27,65,43,.045)] backdrop-blur-2xl">
      <div className="mx-auto flex h-[72px] max-w-[1460px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => onSelectTab('journal')}
          aria-label="CarnetCal, ouvrir le journal"
          className="group flex min-w-0 items-center gap-3 rounded-xl text-left"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] bg-gradient-to-br from-[#2c7951] to-[#153d2a] text-white shadow-[0_7px_18px_rgba(29,91,59,.22)] transition-transform duration-200 group-hover:-rotate-3 group-hover:scale-105">
            <Sprout className="h-[21px] w-[21px]" strokeWidth={2.2} />
          </span>
          <span className="min-w-0">
            <span className="block font-display text-[18px] font-bold leading-tight tracking-[-.04em] text-[#1a3022]">CarnetCal</span>
            <span className="hidden text-[9px] font-bold tracking-[.17em] text-[#7b897d] sm:block">VOTRE JOURNAL BIEN-ÊTRE</span>
          </span>
        </button>

        <nav aria-label="Navigation principale" className="hidden items-center gap-1 rounded-[17px] border border-[#e8ede3] bg-[#f2f5ee] p-1 lg:flex">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex min-h-10 items-center gap-2 rounded-[13px] px-3.5 text-[12px] font-bold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ${
                  isActive
                    ? 'bg-white text-[#1c603d] shadow-[0_3px_10px_rgba(31,66,42,.09)]'
                    : 'text-[#718075] hover:bg-white/75 hover:text-[#203b2a]'
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={isActive ? 2.4 : 1.9} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={(event) => onOpenQuickAdd(event.currentTarget)}
          className="hidden min-h-11 items-center gap-2 rounded-[14px] bg-[#1d5b3b] px-4 text-[12px] font-bold text-white shadow-[0_6px_16px_rgba(29,91,59,.19)] transition-all hover:-translate-y-0.5 hover:bg-[#16482f] hover:shadow-[0_9px_20px_rgba(29,91,59,.24)] active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 lg:inline-flex"
        >
          <Plus className="h-4 w-4" strokeWidth={2.6} />
          Nouvelle prise
        </button>
      </div>
    </header>
  );
}
