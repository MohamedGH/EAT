import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Clock3, Droplets, Flame, Plus, Sparkles, ThumbsDown, ThumbsUp } from 'lucide-react';
import { DEFAULT_CATALOG } from './data/catalog';
import { useNutritionStore, type NewEntryPayload } from './hooks/useNutritionStore';
import type { CatalogItem, IntakeEntry, MealMoment, PersonalMealRoutine, MealRecord, IntakeCategory, WeightMode, UXDisplaySettings, UXProfile, UXJournalSidebarCard, UXTrendCard, UXTrendChart, UXTrendIndicator } from './types/nutrition';
import { applySuggestionFeedbackCalibration, formatLocalDateKey, getDefaultMealMomentForHour, getQuickAddSuggestions, getSuggestionFeedbackId, getSuggestionFeedbackItemKey, MEAL_MOMENT_LABELS, summarizeDay } from './utils/nutrition';
import { TopBar, type AppTab } from './components/TopBar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { DateStrip } from './components/DateStrip';
import { DashboardHero } from './components/DashboardHero';
import { DailySummaryBar } from './components/DailySummaryBar';
import { JournalTimeline } from './components/JournalTimeline';
import { MealRoutinePanel } from './components/MealRoutinePanel';
import { PersonalMealRoutineManager } from './components/PersonalMealRoutineManager';
import { MealsPanel } from './components/MealsPanel';
import { buildPersonalRoutineEntryPayloads } from './utils/personalMealRoutines';
import { buildMealRoutines } from './utils/mealRoutines';
const EntryComposer = lazy(() => import('./components/EntryComposer').then((module) => ({ default: module.EntryComposer })));
const CatalogView = lazy(() => import('./components/CatalogView').then((module) => ({ default: module.CatalogView })));
const TrendsView = lazy(() => import('./components/TrendsView').then((module) => ({ default: module.TrendsView })));
const EntriesDashboard = lazy(() => import('./components/EntriesDashboard').then((module) => ({ default: module.EntriesDashboard })));
const GoalsAccountView = lazy(() => import('./components/GoalsAccountView').then((module) => ({ default: module.GoalsAccountView })));
const ScannerView = lazy(() => import('./components/ScannerView').then((module) => ({ default: module.ScannerView })));

const UX_PROFILE_STORAGE_KEY = 'carnetcal_ux_profile_v1';
const UX_DISPLAY_SETTINGS_STORAGE_KEY = 'carnetcal_ux_display_settings_v1';

const QUICK_ADD_MOMENTS: { value: MealMoment; label: string }[] = [
  { value: 'breakfast', label: 'Petit-déjeuner' },
  { value: 'lunch', label: 'Déjeuner' },
  { value: 'snack', label: 'Collation' },
  { value: 'dinner', label: 'Dîner' },
];

const DEFAULT_UX_DISPLAY_SETTINGS: UXDisplaySettings = {
  journalCards: { guidance: true, dailySummary: true, quickAdd: true, dayOverview: true },
  journalCardOrder: ['guidance', 'quickAdd', 'dayOverview'],
  trendCards: { frequentItems: true, goalSummary: true },
  trendCardOrder: ['frequentItems', 'goalSummary'],
  trendCharts: { calories: true, hydration: true },
  trendChartOrder: ['calories', 'hydration'],
  trendIndicators: { avgCalories: true, avgHydration: true, trackedDays: true, recordedEntries: true },
  trendIndicatorOrder: ['avgCalories', 'avgHydration', 'trackedDays', 'recordedEntries'],
};

function formatWeekday(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Intl.DateTimeFormat('fr-FR', { weekday: 'long' }).format(new Date(year, month - 1, day));
}

function getInitialUxProfile(): UXProfile {
  try {
    const stored = localStorage.getItem(UX_PROFILE_STORAGE_KEY);
    if (stored === 'essential' || stored === 'guided' || stored === 'detailed' || stored === 'custom') return stored;
  } catch {
    // The preference remains usable for this session when storage is unavailable.
  }
  return 'guided';
}

function readBooleanGroup<T extends Record<string, boolean>>(stored: unknown, defaults: T): T {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return defaults;
  const source = stored as Record<string, unknown>;
  const result = { ...defaults };
  for (const key of Object.keys(defaults) as Array<keyof T>) {
    if (typeof source[String(key)] === 'boolean') result[key] = source[String(key)] as T[typeof key];
  }
  return result;
}

function readOrder<T extends string>(stored: unknown, defaults: readonly T[]): T[] {
  if (!Array.isArray(stored)) return [...defaults];
  const valid = stored.filter((value): value is T => typeof value === 'string' && defaults.includes(value as T));
  return [...new Set(valid), ...defaults.filter((value) => !valid.includes(value))];
}

function getInitialUxDisplaySettings(): UXDisplaySettings {
  try {
    const stored = localStorage.getItem(UX_DISPLAY_SETTINGS_STORAGE_KEY);
    if (!stored) return DEFAULT_UX_DISPLAY_SETTINGS;
    const parsed: unknown = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return DEFAULT_UX_DISPLAY_SETTINGS;
    const groups = parsed as Partial<UXDisplaySettings>;
    return {
      journalCards: readBooleanGroup(groups.journalCards, DEFAULT_UX_DISPLAY_SETTINGS.journalCards),
      journalCardOrder: readOrder(groups.journalCardOrder, DEFAULT_UX_DISPLAY_SETTINGS.journalCardOrder),
      trendCards: readBooleanGroup(groups.trendCards, DEFAULT_UX_DISPLAY_SETTINGS.trendCards),
      trendCardOrder: readOrder(groups.trendCardOrder, DEFAULT_UX_DISPLAY_SETTINGS.trendCardOrder),
      trendCharts: readBooleanGroup(groups.trendCharts, DEFAULT_UX_DISPLAY_SETTINGS.trendCharts),
      trendChartOrder: readOrder(groups.trendChartOrder, DEFAULT_UX_DISPLAY_SETTINGS.trendChartOrder),
      trendIndicators: readBooleanGroup(groups.trendIndicators, DEFAULT_UX_DISPLAY_SETTINGS.trendIndicators),
      trendIndicatorOrder: readOrder(groups.trendIndicatorOrder, DEFAULT_UX_DISPLAY_SETTINGS.trendIndicatorOrder),
    };
  } catch {
    // Invalid or unavailable local storage falls back to the complete layout.
    return DEFAULT_UX_DISPLAY_SETTINGS;
  }
}

function ViewLoadingFallback() {
  return (
    <div className="surface-card flex min-h-56 items-center justify-center gap-3 p-8 text-sm text-slate-500" role="status">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-emerald-700/20 border-t-emerald-700" />
      Préparation de cet espace…
    </div>
  );
}

export default function App() {
  const todayKey = useMemo(() => formatLocalDateKey(new Date()), []);
  const [activeTab, setActiveTab] = useState<AppTab>('journal');
  const [uxProfile, setUxProfile] = useState<UXProfile>(getInitialUxProfile);
  const [uxDisplaySettings, setUxDisplaySettings] = useState<UXDisplaySettings>(getInitialUxDisplaySettings);
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [quickAddMode, setQuickAddMode] = useState<'frequent' | 'recent'>('frequent');
  const [quickAddMoment, setQuickAddMoment] = useState<MealMoment>(
    () => getDefaultMealMomentForHour(new Date().getHours())
  );
  const [quickAddMomentOverride, setQuickAddMomentOverride] = useState(false);

  const handleUxProfileChange = (profile: UXProfile) => {
    setUxProfile(profile);
    try {
      localStorage.setItem(UX_PROFILE_STORAGE_KEY, profile);
    } catch {
      // The selected profile still applies until the app is closed.
    }
  };

  const handleUxDisplaySettingsChange = (settings: UXDisplaySettings) => {
    setUxDisplaySettings(settings);
    try {
      localStorage.setItem(UX_DISPLAY_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // The selected layout still applies until the app is closed.
    }
  };

  const activeUxDisplaySettings = uxProfile === 'custom' ? uxDisplaySettings : DEFAULT_UX_DISPLAY_SETTINGS;

  const handleDashboardReorder = <T extends UXJournalSidebarCard | UXTrendCard | UXTrendChart | UXTrendIndicator>(
    group: 'journalCardOrder' | 'trendCardOrder' | 'trendChartOrder' | 'trendIndicatorOrder',
    source: T,
    target: T
  ) => {
    const current = activeUxDisplaySettings[group] as T[];
    const from = current.indexOf(source);
    const to = current.indexOf(target);
    if (from < 0 || to < 0 || from === to) return;
    const next = [...current];
    next.splice(from, 1);
    next.splice(to, 0, source);
    handleUxDisplaySettingsChange({ ...uxDisplaySettings, [group]: next } as UXDisplaySettings);
  };
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<IntakeEntry | null>(null);
  const [prefillItem, setPrefillItem] = useState<CatalogItem | null>(null);
  const [prefillQuantity, setPrefillQuantity] = useState(1);
  const [prefillWeightMode, setPrefillWeightMode] = useState<WeightMode>('auto');
  const [prefillManualWeight, setPrefillManualWeight] = useState(100);
  const [prefillMealMoment, setPrefillMealMoment] = useState<MealMoment>(() => getDefaultMealMomentForHour(new Date().getHours()));
  const [prefillMealId, setPrefillMealId] = useState<string | null>(null);
  const [prefillMealDateKey, setPrefillMealDateKey] = useState<string | null>(null);
  const [prefillMealTime, setPrefillMealTime] = useState<string | null>(null);
  const [prefillCategory, setPrefillCategory] = useState<IntakeCategory>('food');
  const modalReturnFocusRef = useRef<HTMLElement | null>(null);

  const {
    authReady,
    user,
    loadingCloud,
    syncingData,
    loadingMoreEntries,
    hasMoreEntries,
    loadMoreEntries,
    actionError,
    entries,
    customItems,
    settings,
    addEntry,
    addEntries,
    meals,
    createMeal,
    updateMeal,
    deleteMeal,
    personalMealRoutines,
    savePersonalMealRoutine,
    deletePersonalMealRoutine,
    suggestionFeedback,
    setSuggestionFeedback,
    updateEntry,
    deleteEntry,
    addCustomItem,
    deleteCustomItem,
    updateSettings,
    importLocalEntriesToCloud,
    exportAllEntries,
    clearLocalDemoData,
    handleSignIn,
    handleSignOut,
  } = useNutritionStore();

  useEffect(() => {
    if (quickAddMomentOverride) return;
    const syncCurrentMoment = () => {
      setQuickAddMoment(getDefaultMealMomentForHour(new Date().getHours()));
    };
    const intervalId = window.setInterval(syncCurrentMoment, 60_000);
    return () => window.clearInterval(intervalId);
  }, [quickAddMomentOverride]);

  const fullCatalog = useMemo(() => [...customItems, ...DEFAULT_CATALOG], [customItems]);
  const daySummary = useMemo(
    () => summarizeDay(entries, selectedDate, settings),
    [entries, selectedDate, settings]
  );
  const quickItems = useMemo(
    () => applySuggestionFeedbackCalibration(
      getQuickAddSuggestions(entries, fullCatalog, quickAddMode, quickAddMoment, selectedDate),
      suggestionFeedback,
      quickAddMoment,
      selectedDate,
      quickAddMode
    ),
    [entries, fullCatalog, quickAddMode, quickAddMoment, selectedDate, suggestionFeedback]
  );
  const mealRoutines = useMemo(
    () => buildMealRoutines(entries, selectedDate, 3),
    [entries, selectedDate]
  );
  const relevantFeedbackCount = suggestionFeedback.filter((item) => item.vote === 'relevant').length;
  const irrelevantFeedbackCount = suggestionFeedback.filter((item) => item.vote === 'irrelevant').length;
  const totalFeedbackCount = relevantFeedbackCount + irrelevantFeedbackCount;
  const relevanceRate = totalFeedbackCount > 0
    ? Math.round((relevantFeedbackCount / totalFeedbackCount) * 100)
    : null;

  const handleSuggestionFeedback = (item: (typeof quickItems)[number], vote: 'relevant' | 'irrelevant') => {
    void setSuggestionFeedback({
      id: getSuggestionFeedbackId(getSuggestionFeedbackItemKey(item.category, item.name), quickAddMoment, selectedDate),
      itemKey: getSuggestionFeedbackItemKey(item.category, item.name),
      itemName: item.name,
      category: item.category,
      mealMoment: quickAddMoment,
      referenceDateKey: selectedDate,
      predictionScore: item.predictionScore,
      predictionLevel: item.predictionLevel,
      vote,
    });
  };

  if (!authReady) {
    return (
      <main
        className="flex min-h-screen items-center justify-center bg-[#f7f8f3] px-4"
        role="status"
        aria-live="polite"
        aria-busy="true"
      >
        <div className="flex w-full max-w-sm items-center gap-4 rounded-3xl border border-[#e4eadf] bg-white/90 p-5 shadow-sm">
          <span className="h-6 w-6 shrink-0 animate-spin rounded-full border-[3px] border-[#dce8d4] border-t-[#286444]" />
          <div>
            <h1 className="font-display text-sm font-bold text-[#1d3325]">Préparation de CarnetCal</h1>
            <p className="mt-1 text-xs leading-5 text-[#7b887d]">Restauration de votre session et de vos données…</p>
          </div>
        </div>
      </main>
    );
  }

  const handleOpenQuickAdd = (trigger?: HTMLElement) => {
    modalReturnFocusRef.current = trigger ?? (
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    );
    setEditingEntry(null);
    setPrefillItem(null);
    setPrefillMealId(null);
    setPrefillMealDateKey(selectedDate);
    setPrefillMealTime(null);
    setPrefillCategory('food');
    setPrefillQuantity(1);
    setPrefillWeightMode('auto');
    setPrefillManualWeight(100);
    setPrefillMealMoment(getDefaultMealMomentForHour(new Date().getHours()));
    setModalOpen(true);
  };

  const handleEditEntry = (entry: IntakeEntry) => {
    modalReturnFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    setPrefillItem(null);
    setPrefillMealId(entry.mealId ?? null);
    setPrefillMealDateKey(entry.dateKey);
    setPrefillMealTime(entry.timeStr);
    setPrefillCategory(entry.category);
    setEditingEntry(entry);
    setModalOpen(true);
  };

  const handleQuickAddFromCatalog = (item: CatalogItem, trigger?: HTMLElement, initialQuantity = 1, initialWeightMode: WeightMode = 'auto', initialManualWeight = 100, initialMealMoment: MealMoment = quickAddMoment) => {
    modalReturnFocusRef.current = trigger ?? (
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    );
    setEditingEntry(null);
    setPrefillItem(item);
    setPrefillMealId(null);
    setPrefillMealDateKey(selectedDate);
    setPrefillMealTime(null);
    setPrefillCategory(item.category);
    setPrefillQuantity(initialQuantity);
    setPrefillWeightMode(initialWeightMode);
    setPrefillManualWeight(initialManualWeight);
    setPrefillMealMoment(initialMealMoment);
    setActiveTab('journal');
    setModalOpen(true);
  };

  const handleAddFoodToMeal = (meal: MealRecord, category: IntakeCategory) => {
    modalReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelectedDate(meal.dateKey);
    setEditingEntry(null);
    setPrefillItem(null);
    setPrefillMealId(meal.id);
    setPrefillMealDateKey(meal.dateKey);
    setPrefillMealTime(meal.timeStr);
    setPrefillCategory(category);
    setPrefillQuantity(1);
    setPrefillWeightMode('auto');
    setPrefillManualWeight(100);
    setPrefillMealMoment(meal.mealMoment);
    setModalOpen(true);
  };

  const handleSaveMealTemplate = async (meal: MealRecord, mealEntries: IntakeEntry[]): Promise<string | null> => {
    const [year, month, day] = meal.dateKey.split('-').map(Number);
    const weekday = new Date(year, month - 1, day).getDay();
    return savePersonalMealRoutine({
      name: meal.name,
      mealMoment: meal.mealMoment,
      daysOfWeek: [weekday],
      timeStr: meal.timeStr,
      enabled: false,
      items: mealEntries.map((entry) => ({
        id: `meal_item_${entry.id}`.slice(0, 128),
        catalogItemId: entry.id,
        name: entry.name,
        category: entry.category,
        quantity: entry.quantity,
        unitLabel: entry.unitLabel,
        unitWeight: entry.unitWeight,
        weightMode: entry.weightMode,
        manualWeight: entry.weightMode === 'manual' ? entry.totalWeight : null,
        kcalPer100: entry.kcalPer100,
        ...(entry.micronutrientsPer100 ? { micronutrientsPer100: entry.micronutrientsPer100 } : {}),
        ...(entry.macronutrientsPer100 ? { macronutrientsPer100: entry.macronutrientsPer100 } : {}),
        ...(entry.additionalNutrientsPer100 ? { additionalNutrientsPer100: entry.additionalNutrientsPer100 } : {}),
      })),
    });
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
      ...(entry.micronutrientsPer100 ? { micronutrientsPer100: entry.micronutrientsPer100 } : {}),
    });
  };

  const handleRepeatMeal = async (sourceEntries: IntakeEntry[]): Promise<boolean> => {
    if (sourceEntries.length === 0) return false;
    const payloads: NewEntryPayload[] = sourceEntries.map((entry) => ({
      name: entry.name,
      category: entry.category,
      mealMoment: entry.mealMoment,
      dateKey: selectedDate,
      timeStr: entry.timeStr,
      quantity: entry.quantity,
      unitLabel: entry.unitLabel,
      unitWeight: entry.unitWeight,
      weightMode: entry.weightMode,
      totalWeight: entry.totalWeight,
      kcalPer100: entry.kcalPer100,
      totalCalories: entry.totalCalories,
      ...(entry.micronutrientsPer100 ? { micronutrientsPer100: entry.micronutrientsPer100 } : {}),
    }));
    return (await addEntries(payloads)) === null;
  };

  const handleAddPersonalRoutine = async (routine: PersonalMealRoutine): Promise<boolean> => {
    const payloads: NewEntryPayload[] = buildPersonalRoutineEntryPayloads(routine, selectedDate);
    return (await addEntries(payloads)) === null;
  };

  const handleSubmitEntry = async (
    payload: NewEntryPayload,
    editingId?: string
  ): Promise<string | null> => {
    if (editingId) return updateEntry(editingId, payload);
    return addEntry(payload);
  };

  const workflowRunNumber = import.meta.env.VITE_GITHUB_RUN_NUMBER;
  const workflowRunUrl = import.meta.env.VITE_GITHUB_RUN_URL;

  return (
    <div data-ux-profile={uxProfile} className="min-h-screen bg-transparent pb-28 text-slate-900 lg:pb-12">
      <TopBar activeTab={activeTab} onSelectTab={setActiveTab} onOpenQuickAdd={handleOpenQuickAdd} />

      <main className="mx-auto max-w-[1440px] space-y-7 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {actionError && (
          <div role="alert" className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-800 shadow-sm">
            <span className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-rose-500" />
            <p>{actionError}</p>
          </div>
        )}

        {(loadingCloud || syncingData) && (
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-100 bg-white/80 px-4 py-3 text-sm text-slate-600 shadow-sm" role="status">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-700/20 border-t-emerald-700" />
            {syncingData ? 'Fusion des données locales avec votre compte Google…' : 'Récupération de votre journal cloud…'}
          </div>
        )}

        {activeTab === 'scanner' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            <ScannerView
              onAddToJournal={(item) => handleQuickAddFromCatalog(item)}
              onAddToCatalog={async (item) => {
                const result = await addCustomItem({
                  name: item.name,
                  category: item.category,
                  unitLabel: item.unitLabel,
                  defaultWeightPerUnit: item.defaultWeightPerUnit,
                  kcalPer100: item.kcalPer100,
                  ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
                  ...(item.sourceProductCode ? { sourceProductCode: item.sourceProductCode } : {}),
                  ...(item.nutritionSource ? { nutritionSource: item.nutritionSource } : {}),
                  ...(item.nutritionSourceReference ? { nutritionSourceReference: item.nutritionSourceReference } : {}),
                  ...(item.nutritionRetrievedAt ? { nutritionRetrievedAt: item.nutritionRetrievedAt } : {}),
                  ...(item.micronutrientsPer100 ? { micronutrientsPer100: item.micronutrientsPer100 } : {}),
                  ...(item.macronutrientsPer100 ? { macronutrientsPer100: item.macronutrientsPer100 } : {}),
                  ...(item.additionalNutrientsPer100 ? { additionalNutrientsPer100: item.additionalNutrientsPer100 } : {}),
                });
                return result.error;
              }}
            />
          </Suspense>
        )}

        {activeTab === 'journal' && (
          <div className="space-y-7">
            <DashboardHero
              summary={daySummary}
              settings={settings}
              todayKey={todayKey}
              onOpenAdd={handleOpenQuickAdd}
              onOpenTrends={() => setActiveTab('trends')}
            />
            <DateStrip selectedDate={selectedDate} todayKey={todayKey} onSelectDate={setSelectedDate} />
            {activeUxDisplaySettings.journalCards.dailySummary && (
              <DailySummaryBar summary={daySummary} settings={settings} todayKey={todayKey} />
            )}

            <div className="grid items-start gap-5 lg:grid-cols-12 lg:gap-6">
              <div className="min-w-0 space-y-4 lg:col-span-8">
                <MealsPanel meals={meals} entries={entries} selectedDate={selectedDate} onCreateMeal={createMeal} onUpdateMeal={updateMeal} onDeleteMeal={deleteMeal} onAddFood={handleAddFoodToMeal} onSaveTemplate={handleSaveMealTemplate} />

                <JournalTimeline
                  entries={entries}
                  dateKey={selectedDate}
                  onEdit={handleEditEntry}
                  onDuplicate={(entry) => void handleDuplicateEntry(entry)}
                  onDelete={(id) => void deleteEntry(id)}
                  onOpenQuickAdd={handleOpenQuickAdd}
                />

                {hasMoreEntries && (
                  <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-5">
                    <div className="flex items-start gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                        <Clock3 className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-slate-800">Votre historique continue</p>
                        <p className="mt-0.5 text-xs text-slate-500">Chargez les prises précédentes quand vous en avez besoin.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadMoreEntries()}
                      disabled={loadingMoreEntries}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-xs font-bold text-emerald-900 transition-colors hover:bg-emerald-100 disabled:cursor-wait disabled:opacity-60"
                    >
                      {loadingMoreEntries ? 'Chargement…' : 'Charger les anciennes prises'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <aside className="flex flex-col gap-4 lg:col-span-4">
                {activeUxDisplaySettings.journalCards.guidance && (
                <section draggable={uxProfile === 'custom'} onDragStart={(event) => { event.dataTransfer.setData('text/plain', 'guidance'); event.dataTransfer.effectAllowed = 'move'; }} onDragOver={(event) => { if (uxProfile === 'custom') event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); if (uxProfile === 'custom') handleDashboardReorder('journalCardOrder', event.dataTransfer.getData('text/plain') as UXJournalSidebarCard, 'guidance'); }} data-custom-order="journal-guidance" data-ux-display="guided" style={{ order: activeUxDisplaySettings.journalCardOrder.indexOf('guidance') }} className="relative overflow-hidden rounded-[26px] border border-[#dce8d4] bg-gradient-to-br from-[#eef5e8] via-[#fbfcf8] to-[#eaf3ed] p-5 shadow-[0_10px_28px_rgba(34,57,39,.045)] sm:p-6">
                  <div className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full border border-[#cbdcc3]/60" />
                  <div className="pointer-events-none absolute -right-2 -top-4 h-24 w-24 rounded-full border border-[#cbdcc3]/50" />
                  <div className="relative">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d7e5d0] bg-white/70 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.14em] text-[#49734e]">
                      <Sparkles className="h-3 w-3" /> Votre rituel de suivi
                    </span>
                    <h2 className="mt-4 max-w-xs font-display text-xl font-bold leading-tight tracking-[-.03em] text-[#1b3d29]">La régularité vaut mieux que la perfection.</h2>
                    <p className="mt-2 text-xs leading-5 text-[#657867]">Ajoutez vos repas et vos boissons au moment où vous y pensez. Votre journal devient plus facile à relire et vos estimations plus représentatives.</p>
                    <div className="mt-5 grid grid-cols-2 gap-2">
                      <div className="rounded-2xl border border-white/80 bg-white/75 p-3">
                        <span className="block font-mono-num text-lg font-bold text-[#2c6c47]">01</span>
                        <span className="mt-1 block text-[10px] font-semibold leading-4 text-[#718074]">Notez une prise</span>
                      </div>
                      <div className="rounded-2xl border border-white/80 bg-white/75 p-3">
                        <span className="block font-mono-num text-lg font-bold text-[#2c6c47]">02</span>
                        <span className="mt-1 block text-[10px] font-semibold leading-4 text-[#718074]">Observez vos repères</span>
                      </div>
                    </div>
                  </div>
                </section>
                )}

                {activeUxDisplaySettings.journalCards.quickAdd && (
                <section draggable={uxProfile === 'custom'} onDragStart={(event) => { event.dataTransfer.setData('text/plain', 'quickAdd'); event.dataTransfer.effectAllowed = 'move'; }} onDragOver={(event) => { if (uxProfile === 'custom') event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); if (uxProfile === 'custom') handleDashboardReorder('journalCardOrder', event.dataTransfer.getData('text/plain') as UXJournalSidebarCard, 'quickAdd'); }} data-custom-order="journal-quickAdd" style={{ order: activeUxDisplaySettings.journalCardOrder.indexOf('quickAdd') }} className="surface-card p-5 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="font-display text-sm font-bold text-slate-900">Ajout rapide</h2>
                      <p className="mt-1 text-xs text-slate-500">Vos habitudes, prêtes à être réutilisées</p>
                    </div>
                    <div className="flex items-center justify-between gap-2 sm:justify-end">
                      <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Trier les suggestions rapides">
                        <button type="button" aria-pressed={quickAddMode === 'frequent'} onClick={() => setQuickAddMode('frequent')} className={`min-h-8 rounded-lg px-3 text-[10px] font-bold transition ${quickAddMode === 'frequent' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>Fréquents</button>
                        <button type="button" aria-pressed={quickAddMode === 'recent'} onClick={() => setQuickAddMode('recent')} className={`min-h-8 rounded-lg px-3 text-[10px] font-bold transition ${quickAddMode === 'recent' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>Récents</button>
                      </div>
                      <button type="button" onClick={() => setActiveTab('catalog')} className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 hover:text-emerald-950">
                        Catalogue <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-bold uppercase tracking-[.1em] text-slate-500">Moment de consommation</p>
                      {quickAddMomentOverride && (
                        <button
                          type="button"
                          onClick={() => {
                            setQuickAddMoment(getDefaultMealMomentForHour(new Date().getHours()));
                            setQuickAddMomentOverride(false);
                          }}
                          className="min-h-8 rounded-lg px-2 text-[10px] font-bold text-emerald-800 transition hover:bg-emerald-50"
                        >
                          Moment actuel
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="group" aria-label="Moment des raccourcis">
                      {QUICK_ADD_MOMENTS.map((moment) => (
                        <button
                          key={moment.value}
                          type="button"
                          aria-pressed={quickAddMoment === moment.value}
                          onClick={() => {
                            setQuickAddMoment(moment.value);
                            setQuickAddMomentOverride(true);
                          }}
                          className={`min-h-9 rounded-xl border px-2 py-2 text-[10px] font-bold transition ${quickAddMoment === moment.value
                            ? 'border-emerald-800 bg-emerald-800 text-white shadow-sm'
                            : 'border-slate-100 bg-slate-50 text-slate-600 hover:border-emerald-200 hover:bg-emerald-50'}`}
                        >
                          {moment.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[10px] leading-4 text-slate-500" data-testid="quick-add-context">
                      {quickItems.some((item) => item.historyScope === 'meal')
                        ? `Habitudes de ${MEAL_MOMENT_LABELS[quickAddMoment].toLocaleLowerCase('fr-FR')} pour le ${formatWeekday(selectedDate)}.`
                        : quickItems.some((item) => item.historyScope === 'general')
                          ? `Pas d’habitude récente pour ce moment : vos habitudes générales sont proposées pour le ${formatWeekday(selectedDate)}.`
                          : 'Aucune prise personnelle avant cette date : les suggestions de départ vous aident à commencer.'}
                    </p>
                  </div>
                  {totalFeedbackCount > 0 && (
                    <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[10px] leading-4 text-slate-600" data-testid="suggestion-feedback-summary">
                      {totalFeedbackCount} avis enregistrés · {relevanceRate}% des suggestions jugées pertinentes ({relevantFeedbackCount} oui, {irrelevantFeedbackCount} non).
                    </p>
                  )}
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    {quickItems.map((item) => {
                      const feedbackId = getSuggestionFeedbackId(getSuggestionFeedbackItemKey(item.category, item.name), quickAddMoment, selectedDate);
                      const feedback = suggestionFeedback.find((vote) => vote.id === feedbackId);
                      return (
                        <div key={item.id} className="min-w-0 rounded-2xl border border-slate-100 bg-slate-50/80 p-3">
                          <button
                            type="button"
                            data-testid="quick-add-suggestion"
                            onClick={() => handleQuickAddFromCatalog(item, undefined, item.suggestedQuantity, item.weightMode, item.manualWeight, quickAddMoment)}
                            aria-label={`Ajouter ${item.name} au journal`}
                            className="group block w-full min-w-0 text-left"
                          >
                            <span className={`mb-2 flex h-8 w-8 items-center justify-center rounded-xl ${item.category === 'drink' ? 'bg-sky-100 text-sky-700' : 'bg-emerald-100 text-emerald-800'}`}>
                              {item.category === 'drink' ? <Droplets className="h-4 w-4" /> : <Flame className="h-4 w-4" />}
                            </span>
                            <span className="block truncate text-xs font-bold text-slate-800">{item.name}</span>
                            <span data-ux-display="detailed" className="mt-1 block text-[10px] text-slate-500">{item.defaultWeightPerUnit} {item.category === 'drink' ? 'ml' : 'g'} · {item.kcalPer100} kcal/100</span>
                            <span className="mt-1 block truncate text-[9px] font-semibold text-emerald-800/80">
                              {item.historyScope === 'starter'
                                ? 'Suggestion de départ'
                                : item.recentDays > 0
                                  ? `${item.recentDays} j / 42 · ${item.usageCount} prise(s)`
                                  : `${item.activeDays} j d’historique · ${item.usageCount} prise(s)`}
                              {item.historyScope === 'meal' && item.weekdayDays > 1
                                ? ` · ${item.weekdayDays} fois le ${formatWeekday(selectedDate)}`
                                : ''}
                            </span>
                            <span
                              data-testid="quick-add-prediction"
                              className={`mt-2 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[9px] font-bold ${item.predictionLevel === 'strong' ? 'bg-emerald-100 text-emerald-800' : item.predictionLevel === 'moderate' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'}`}
                            >
                              <Sparkles className="h-3 w-3" />
                              {item.predictionLevel === 'strong' ? 'Signal fort' : item.predictionLevel === 'moderate' ? 'Signal modéré' : 'À confirmer'} · {item.predictionScore}/100
                            </span>
                            <span className="mt-1 block text-[9px] leading-4 text-slate-500">{item.predictionReason}</span>
                            {item.feedbackCount > 0 && (
                              <span
                                data-testid="suggestion-calibration"
                                className={`mt-2 inline-flex rounded-full px-2 py-1 text-[9px] font-semibold ${
                                  item.feedbackCalibrationStatus === 'positive'
                                    ? 'bg-emerald-50 text-emerald-800'
                                    : item.feedbackCalibrationStatus === 'to-review'
                                      ? 'bg-rose-50 text-rose-800'
                                      : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {item.feedbackCalibrationStatus === 'building'
                                  ? `${item.feedbackCount}/3 avis · calibrage en cours`
                                  : item.feedbackCalibrationStatus === 'positive'
                                    ? `Validée par vos retours · +${item.feedbackAdjustment}`
                                    : item.feedbackCalibrationStatus === 'to-review'
                                      ? `À revoir · ${item.feedbackAdjustment} points`
                                      : `Avis partagés · ${item.feedbackRelevanceRate}% positifs`}
                              </span>
                            )}
                          </button>
                          {item.historyScope !== 'starter' && (
                            <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2">
                              <span className="text-[9px] text-slate-500">{feedback ? 'Votre avis :' : 'Cette suggestion vous convient ?'}</span>
                              <div className="flex items-center gap-1">
                                <button type="button" data-testid="suggestion-feedback-relevant" aria-label={`Suggestion ${item.name} pertinente`} aria-pressed={feedback?.vote === 'relevant'} onClick={() => handleSuggestionFeedback(item, 'relevant')} className={`flex min-h-8 min-w-8 items-center justify-center rounded-lg transition ${feedback?.vote === 'relevant' ? 'bg-emerald-100 text-emerald-800' : 'bg-white text-slate-500 hover:bg-emerald-50 hover:text-emerald-800'}`}><ThumbsUp className="h-3.5 w-3.5" /></button>
                                <button type="button" data-testid="suggestion-feedback-irrelevant" aria-label={`Suggestion ${item.name} non pertinente`} aria-pressed={feedback?.vote === 'irrelevant'} onClick={() => handleSuggestionFeedback(item, 'irrelevant')} className={`flex min-h-8 min-w-8 items-center justify-center rounded-lg transition ${feedback?.vote === 'irrelevant' ? 'bg-rose-100 text-rose-800' : 'bg-white text-slate-500 hover:bg-rose-50 hover:text-rose-800'}`}><ThumbsDown className="h-3.5 w-3.5" /></button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <MealRoutinePanel
                    routines={mealRoutines}
                    targetDateKey={selectedDate}
                    onRepeat={handleRepeatMeal}
                  />
                </section>
                )}

                <PersonalMealRoutineManager
                  catalog={fullCatalog}
                  routines={personalMealRoutines}
                  selectedDate={selectedDate}
                  onSave={savePersonalMealRoutine}
                  onDelete={deletePersonalMealRoutine}
                  onAddToJournal={handleAddPersonalRoutine}
                />

                {activeUxDisplaySettings.journalCards.dayOverview && (
                <section draggable={uxProfile === 'custom'} onDragStart={(event) => { event.dataTransfer.setData('text/plain', 'dayOverview'); event.dataTransfer.effectAllowed = 'move'; }} onDragOver={(event) => { if (uxProfile === 'custom') event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); if (uxProfile === 'custom') handleDashboardReorder('journalCardOrder', event.dataTransfer.getData('text/plain') as UXJournalSidebarCard, 'dayOverview'); }} data-custom-order="journal-dayOverview" style={{ order: activeUxDisplaySettings.journalCardOrder.indexOf('dayOverview') }} className="surface-card p-5">
                  <h2 className="font-display text-sm font-bold text-slate-900">Votre journée</h2>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div className="rounded-2xl bg-emerald-50/80 p-3">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">{daySummary.remainingCalories < 0 ? 'Au-dessus de l’objectif' : 'Calories restantes'}</span>
                      <p className="mt-1 font-mono-num text-xl font-bold text-emerald-950">{Math.abs(daySummary.remainingCalories).toLocaleString('fr-FR')}</p>
                      <span className="text-[10px] text-emerald-800/70">kcal sur votre objectif</span>
                    </div>
                    <div className="rounded-2xl bg-sky-50/80 p-3">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-sky-700">Eau & boissons</span>
                      <p className="mt-1 font-mono-num text-xl font-bold text-sky-950">{(daySummary.totalDrinkVolumeMl / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}</p>
                      <span className="text-[10px] text-sky-800/70">litre(s) enregistrés</span>
                    </div>
                  </div>
                </section>
                )}
              </aside>
            </div>
          </div>
        )}

        {activeTab === 'entries' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            <EntriesDashboard
              entries={entries}
              todayKey={todayKey}
              userLabel={user?.displayName ?? user?.email ?? ''}
              hasMore={hasMoreEntries}
              loadingMore={loadingMoreEntries}
              onLoadMore={() => void loadMoreEntries()}
              onOpenAdd={() => handleOpenQuickAdd()}
              onEdit={handleEditEntry}
              onDelete={(id) => void deleteEntry(id)}
            />
          </Suspense>
        )}

        {activeTab === 'catalog' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            <CatalogView
              catalog={fullCatalog}
              onQuickAddFromCatalog={handleQuickAddFromCatalog}
              onCreateCustomItem={addCustomItem}
              onDeleteCustomItem={deleteCustomItem}
            />
          </Suspense>
        )}

        {activeTab === 'trends' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            <TrendsView
              entries={entries}
              todayKey={todayKey}
              settings={settings}
              uxDisplaySettings={activeUxDisplaySettings}
              onReorder={handleDashboardReorder}
              onSelectDateFromChart={(dateKey) => {
                setSelectedDate(dateKey);
                setActiveTab('journal');
              }}
            />
          </Suspense>
        )}

        {activeTab === 'goals' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            <GoalsAccountView
              settings={settings}
              entries={entries}
              user={user}
              onSaveSettings={updateSettings}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onImportLocalToCloud={importLocalEntriesToCloud}
              onExportEntries={exportAllEntries}
              onClearDemoData={clearLocalDemoData}
              uxProfile={uxProfile}
              onChangeUxProfile={handleUxProfileChange}
              uxDisplaySettings={uxDisplaySettings}
              onChangeUxDisplaySettings={handleUxDisplaySettingsChange}
            />
          </Suspense>
        )}
      </main>

      <footer className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-4 text-[10px] text-slate-400 sm:px-6 lg:px-8" data-testid="build-workflow-info">
        <span>EAT</span>
        {workflowRunNumber ? (
          workflowRunUrl ? (
            <a href={workflowRunUrl} target="_blank" rel="noreferrer" className="font-semibold text-emerald-800 underline-offset-2 hover:underline" aria-label={`Workflow de déploiement numéro ${workflowRunNumber}`}>
              Workflow #{workflowRunNumber}
            </a>
          ) : <span>Workflow #{workflowRunNumber}</span>
        ) : <span>Workflow non renseigné pour cette compilation</span>}
      </footer>

      <MobileBottomNav activeTab={activeTab} onSelectTab={setActiveTab} onOpenQuickAdd={handleOpenQuickAdd} />

      {modalOpen && (
        <Suspense fallback={<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30"><ViewLoadingFallback /></div>}>
          <EntryComposer
            mode="modal"
            isOpen={modalOpen}
            onClose={() => {
              setModalOpen(false);
              setEditingEntry(null);
              setPrefillItem(null);
              setPrefillMealId(null);
              setPrefillMealDateKey(null);
              setPrefillMealTime(null);
              setPrefillCategory('food');
              setPrefillQuantity(1);
              setPrefillWeightMode('auto');
              setPrefillManualWeight(100);
              setPrefillMealMoment(getDefaultMealMomentForHour(new Date().getHours()));
            }}
            catalog={fullCatalog}
            defaultDateKey={prefillMealDateKey ?? selectedDate}
            editingEntry={editingEntry}
            prefillItem={prefillItem}
            prefillQuantity={prefillQuantity}
            prefillWeightMode={prefillWeightMode}
            prefillManualWeight={prefillManualWeight}
            prefillMealMoment={prefillMealMoment}
            prefillMealId={prefillMealId}
            prefillMealTime={prefillMealTime}
            prefillCategory={prefillCategory}
            returnFocusTarget={modalReturnFocusRef.current}
            onSubmit={handleSubmitEntry}
          />
        </Suspense>
      )}
    </div>
  );
}
