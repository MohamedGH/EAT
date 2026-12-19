import { BarChart3, BookOpen, CalendarDays, ListChecks, Plus, ScanLine, Target } from 'lucide-react';
import type { AppTab } from './TopBar';

interface MobileBottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenQuickAdd: (trigger?: HTMLElement) => void;
}

export function MobileBottomNav({ activeTab, onSelectTab, onOpenQuickAdd }: MobileBottomNavProps) {
  const navItems = [
    { id: 'journal' as const, label: 'Journal', icon: CalendarDays },
    { id: 'scanner' as const, label: 'Scanner', icon: ScanLine },
    { id: 'entries' as const, label: 'Entrées', icon: ListChecks },
    { id: 'catalog' as const, label: 'Catalogue', icon: BookOpen },
    { id: 'trends' as const, label: 'Tendances', icon: BarChart3 },
    { id: 'goals' as const, label: 'Objectifs', icon: Target },
  ];

  const renderItem = (item: typeof navItems[number]) => {
    const Icon = item.icon;
    const active = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectTab(item.id)}
        aria-current={active ? 'page' : undefined}
        className={`mx-0.5 flex min-h-[50px] min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1 transition-colors ${
          active ? 'bg-[#eaf2e4] text-[#1b603d]' : 'text-[#78847b] hover:bg-[#f4f6f1]'
        }`}
      >
        <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.4 : 1.9} />
        <span className="truncate text-[9px] font-bold sm:text-[10px]">{item.label}</span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Navigation mobile"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#e4eadd] bg-[#fbfcf8]/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_28px_rgba(27,65,43,.08)] backdrop-blur-2xl lg:hidden"
    >
      <div className="mx-auto grid h-[70px] max-w-3xl grid-cols-7 items-center px-1 sm:px-2">
        {navItems.slice(0, 2).map(renderItem)}
        <button
          type="button"
          onClick={(event) => {
            event.currentTarget.focus();
            onOpenQuickAdd(event.currentTarget);
          }}
          aria-label="Ajouter une prise"
          className="mx-1 flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-[18px] bg-gradient-to-br from-[#2b7950] to-[#17452f] text-white shadow-[0_7px_17px_rgba(29,91,59,.25)] transition-transform active:scale-95"
        >
          <Plus className="h-5 w-5" strokeWidth={2.8} />
          <span className="text-[9px] font-bold">Ajouter</span>
        </button>
        {navItems.slice(2).map(renderItem)}
      </div>
    </nav>
  );
}
