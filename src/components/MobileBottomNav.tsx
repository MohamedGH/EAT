import { BarChart3, BookOpen, CalendarDays, Plus } from 'lucide-react';
import type { AppTab } from './TopBar';

interface MobileBottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenQuickAdd: () => void;
}

export function MobileBottomNav({ activeTab, onSelectTab, onOpenQuickAdd }: MobileBottomNavProps) {
  const navItems = [
    { id: 'journal' as const, label: 'Journal', icon: CalendarDays },
    { id: 'catalog' as const, label: 'Catalogue', icon: BookOpen },
    { id: 'trends' as const, label: 'Tendances', icon: BarChart3 },
  ];

  return (
    <nav
      aria-label="Navigation mobile"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-emerald-950/[.07] bg-white/90 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_28px_rgba(27,65,43,.07)] backdrop-blur-xl md:hidden"
    >
      <div className="mx-auto grid h-[68px] max-w-lg grid-cols-4 items-center px-2">
        {navItems.slice(0, 1).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button key={item.id} type="button" onClick={() => onSelectTab(item.id)} aria-current={active ? 'page' : undefined}
              className={`mx-1 flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-2xl transition-colors ${active ? 'bg-emerald-50 text-emerald-800' : 'text-slate-500 hover:bg-slate-50'}`}>
              <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.4 : 1.9} />
              <span className="text-[10px] font-semibold">{item.label}</span>
            </button>
          );
        })}
        <button type="button" onClick={onOpenQuickAdd} aria-label="Ajouter une prise"
          className="mx-1 flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl bg-emerald-800 text-white shadow-[0_5px_14px_rgba(29,99,61,.2)] transition-transform active:scale-95">
          <Plus className="h-5 w-5" strokeWidth={2.5} />
          <span className="text-[10px] font-semibold">Ajouter</span>
        </button>
        {navItems.slice(1).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button key={item.id} type="button" onClick={() => onSelectTab(item.id)} aria-current={active ? 'page' : undefined}
              className={`mx-1 flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-2xl transition-colors ${active ? 'bg-emerald-50 text-emerald-800' : 'text-slate-500 hover:bg-slate-50'}`}>
              <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.4 : 1.9} />
              <span className="text-[10px] font-semibold">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}