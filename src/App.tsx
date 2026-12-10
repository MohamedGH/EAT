import { useMemo, useState } from 'react';
import { DEFAULT_CATALOG } from './data/catalog';
import { useNutritionStore, type NewEntryPayload } from './hooks/useNutritionStore';
import type { CatalogItem, IntakeEntry } from './types/nutrition';
import { formatLocalDateKey, summarizeDay } from './utils/nutrition';
import { TopBar, type AppTab } from './components/TopBar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { DateStrip } from './components/DateStrip';
import { DailySummaryBar } from './components/DailySummaryBar';
import { JournalTimeline } from './components/JournalTimeline';
import { EntryComposer } from './components/EntryComposer';
import { CatalogView } from './components/CatalogView';
import { TrendsView } from './components/TrendsView';
import { GoalsAccountView } from './components/GoalsAccountView';

export default function App() {
  const todayKey = useMemo(() => formatLocalDateKey(new Date()), []);
  const [activeTab, setActiveTab] = useState<AppTab>('journal');
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<IntakeEntry | null>(null);
  const [prefillItem, setPrefillItem] = useState<CatalogItem | null>(null);

  const {
    user,
    loadingCloud,
    actionError,
    entries,
    customItems,
    settings,
    addEntry,
    updateEntry,
    deleteEntry,
    addCustomItem,
    deleteCustomItem,
    updateSettings,
    importLocalEntriesToCloud,
    resetLocalDemoData,
    handleSignIn,
    handleSignOut,
  } = useNutritionStore();

  const fullCatalog = useMemo(
    () => [...customItems, ...DEFAULT_CATALOG],
    [customItems]
  );

  const daySummary = useMemo(
    () => summarizeDay(entries, selectedDate, settings),
    [entries, selectedDate, settings]
  );

  const handleOpenQuickAdd = () => {
    setEditingEntry(null);
    setPrefillItem(null);
    setModalOpen(true);
  };

  const handleEditEntry = (entry: IntakeEntry) => {
    setPrefillItem(null);
    setEditingEntry(entry);
    setModalOpen(true);
  };

  const handleQuickAddFromCatalog = (item: CatalogItem) => {
    setEditingEntry(null);
    setPrefillItem(item);
    setActiveTab('journal');
    setModalOpen(true);
  };

  const handleDuplicateEntry = async (entry: IntakeEntry) => {
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    await addEntry({
      name: entry.name,
      category: entry.category,
      mealMoment: entry.mealMoment,
      dateKey: selectedDate,
      timeStr,
      quantity: entry.quantity,
      unitLabel: entry.unitLabel,
      unitWeight: entry.unitWeight,
      weightMode: entry.weightMode,
      totalWeight: entry.totalWeight,
      kcalPer100: entry.kcalPer100,
      totalCalories: entry.totalCalories,
    });
  };

  const handleSubmitEntry = async (
    payload: NewEntryPayload,
    editingId?: string
  ): Promise<string | null> => {
    if (editingId) {
      return updateEntry(editingId, payload);
    }
    return addEntry(payload);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24 md:pb-12">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenQuickAdd={handleOpenQuickAdd}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {actionError && (
          <div
            role="alert"
            className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700"
          >
            {actionError}
          </div>
        )}

        {loadingCloud && (
          <div className="px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-600">
            Synchronisation de votre journal...
          </div>
        )}

        {activeTab === 'journal' && (
          <div className="space-y-6">
            <DateStrip
              selectedDate={selectedDate}
              todayKey={todayKey}
              onSelectDate={setSelectedDate}
            />

            <DailySummaryBar summary={daySummary} settings={settings} />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 xl:col-span-8">
                <JournalTimeline
                  entries={entries}
                  dateKey={selectedDate}
                  onEdit={handleEditEntry}
                  onDuplicate={(entry) => void handleDuplicateEntry(entry)}
                  onDelete={(id) => void deleteEntry(id)}
                  onOpenQuickAdd={handleOpenQuickAdd}
                />
              </div>

              <div className="hidden lg:block lg:col-span-5 xl:col-span-4 lg:sticky lg:top-24">
                <EntryComposer
                  mode="panel"
                  isOpen={true}
                  catalog={fullCatalog}
                  defaultDateKey={selectedDate}
                  onSubmit={handleSubmitEntry}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'catalog' && (
          <CatalogView
            catalog={fullCatalog}
            onQuickAddFromCatalog={handleQuickAddFromCatalog}
            onCreateCustomItem={addCustomItem}
            onDeleteCustomItem={deleteCustomItem}
          />
        )}

        {activeTab === 'trends' && (
          <TrendsView
            entries={entries}
            todayKey={todayKey}
            settings={settings}
            onSelectDateFromChart={(dateKey) => {
              setSelectedDate(dateKey);
              setActiveTab('journal');
            }}
          />
        )}

        {activeTab === 'goals' && (
          <GoalsAccountView
            settings={settings}
            entries={entries}
            user={user}
            onSaveSettings={updateSettings}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onImportLocalToCloud={importLocalEntriesToCloud}
            onResetDemo={resetLocalDemoData}
          />
        )}
      </main>

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenQuickAdd={handleOpenQuickAdd}
      />

      <EntryComposer
        mode="modal"
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingEntry(null);
          setPrefillItem(null);
        }}
        catalog={fullCatalog}
        defaultDateKey={selectedDate}
        editingEntry={editingEntry}
        prefillItem={prefillItem}
        onSubmit={handleSubmitEntry}
      />
    </div>
  );
}
