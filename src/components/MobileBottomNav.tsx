import { BarChart3, BookOpen, CalendarDays, PlusCircle } from 'lucide-react';
import type { AppTab } from './TopBar';

interface MobileBottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenQuickAdd: () => void;
}

export function MobileBottomNav({
  activeTab,
  onSelectTab,
  onOpenQuickAdd,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Navigation mobile"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200"
    >
      <div className="grid grid-cols-4 h-16 items-center px-2">
        <button
          type="button"
          onClick={() => onSelectTab('journal')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
            activeTab === 'journal' ? 'text-emerald-700 font-semibold' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <CalendarDays className="w-5 h-5" />
          <span className="text-[11px] leading-none whitespace-nowrap">Journal</span>
        </button>

        <button
          type="button"
          onClick={onOpenQuickAdd}
          className="min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-xl text-emerald-700 font-semibold hover:bg-emerald-50/70 transition-colors"
        >
          <PlusCircle className="w-5 h-5" />
          <span className="text-[11px] leading-none whitespace-nowrap">Ajouter</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('catalog')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
            activeTab === 'catalog' ? 'text-emerald-700 font-semibold' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <BookOpen className="w-5 h-5" />
          <span className="text-[11px] leading-none whitespace-nowrap">Catalogue</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('trends')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
            activeTab === 'trends' ? 'text-emerald-700 font-semibold' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <BarChart3 className="w-5 h-5" />
          <span className="text-[11px] leading-none whitespace-nowrap">Tendances</span>
        </button>
      </div>
    </nav>
  );
}
