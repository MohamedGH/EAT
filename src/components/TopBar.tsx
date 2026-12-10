import { Plus, SlidersHorizontal } from 'lucide-react';

export type AppTab = 'journal' | 'catalog' | 'trends' | 'goals';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenQuickAdd: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'journal', label: 'Journal' },
  { id: 'catalog', label: 'Catalogue' },
  { id: 'trends', label: 'Tendances' },
  { id: 'goals', label: 'Objectifs' },
];

export function TopBar({ activeTab, onSelectTab, onOpenQuickAdd }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-[52px] md:h-16 flex items-center justify-between gap-8">
        <a
          href="#journal"
          onClick={(e) => {
            e.preventDefault();
            onSelectTab('journal');
          }}
          className="font-display text-lg md:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600 rounded"
        >
          CarnetCal
        </a>

        <nav aria-label="Navigation principale" className="hidden md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600 rounded ${
                  isActive ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-600 rounded-full"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('goals')}
            aria-label="Objectifs et compte"
            className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <SlidersHorizontal className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onOpenQuickAdd}
            className="hidden md:inline-flex items-center gap-2 px-4 py-2 min-h-[40px] bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-sm font-medium rounded-xl transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
          >
            <Plus className="w-4 h-4" />
            <span>Ajouter une prise</span>
          </button>
        </div>
      </div>
    </header>
  );
}
