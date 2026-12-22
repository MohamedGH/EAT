import React, { useEffect, useState } from 'react';
import { Activity, Check, ChevronDown, ChevronUp, Cloud, Download, Droplets, Flame, GripVertical, LogOut, RefreshCw, RotateCcw, ShieldCheck, Target, UploadCloud, UserRound } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { IntakeEntry, UserSettings, UXDisplaySettings, UXJournalSidebarCard, UXTrendCard, UXTrendChart, UXTrendIndicator, UXProfile } from '../types/nutrition';
import { exportEntriesToCsv } from '../utils/nutrition';

type UXOption<Key extends string> = {
  key: Key;
  label: string;
  description: string;
};

interface UXOptionGroupProps<Key extends string> {
  title: string;
  idPrefix: string;
  options: UXOption<Key>[];
  values: Record<Key, boolean>;
  order: Key[];
  onToggle: (key: Key, checked: boolean) => void;
  onReorder: (source: Key, target: Key) => void;
}

function moveOrderedKey<Key extends string>(order: Key[], source: Key, target: Key): Key[] {
  const next = [...order];
  const sourceIndex = next.indexOf(source);
  const targetIndex = next.indexOf(target);
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return next;
  next.splice(sourceIndex, 1);
  next.splice(next.indexOf(target), 0, source);
  return next;
}

function UXOptionGroup<Key extends string>({
  title,
  idPrefix,
  options,
  values,
  order,
  onToggle,
  onReorder,
}: UXOptionGroupProps<Key>) {
  const orderedOptions = [...options].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));

  return (
    <fieldset data-order-group={idPrefix} className="min-w-0 rounded-2xl border border-[#e5ebdf] bg-white p-3.5">
      <legend className="px-1 text-xs font-bold text-[#264b32]">{title}</legend>
      <p className="mt-1 px-1 text-[10px] leading-4 text-[#89958b]">Glissez une carte ou utilisez les flèches pour modifier l’ordre.</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {orderedOptions.map((option, index) => (
          <div
            key={option.key}
            draggable
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', option.key);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
            }}
            onDrop={(event) => {
              event.preventDefault();
              const source = event.dataTransfer.getData('text/plain') as Key;
              if (source && source !== option.key) onReorder(source, option.key);
            }}
            data-order-option={option.key}
            className="flex min-w-0 items-center gap-2 rounded-xl border border-[#edf0e8] bg-[#fffefa] p-3 transition hover:border-[#cbdcc3] active:cursor-grabbing"
          >
            <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-[#a2aea3]" aria-hidden="true" />
            <label htmlFor={`${idPrefix}-${option.key}`} className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
              <input
                id={`${idPrefix}-${option.key}`}
                type="checkbox"
                checked={values[option.key]}
                onChange={(event) => onToggle(option.key, event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#28714b]"
              />
              <span className="min-w-0">
                <span className="block text-[11px] font-bold text-[#263b2d]">{option.label}</span>
                <span className="mt-0.5 block text-[10px] leading-4 text-[#7b887d]">{option.description}</span>
              </span>
            </label>
            <span className="flex shrink-0 flex-col gap-0.5">
              <button type="button" disabled={index === 0} onClick={() => onReorder(option.key, orderedOptions[index - 1].key)} aria-label={`Monter ${option.label}`} className="flex h-6 w-6 items-center justify-center rounded-md text-[#718075] hover:bg-[#edf4e8] disabled:cursor-not-allowed disabled:opacity-25">
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
              <button type="button" disabled={index === orderedOptions.length - 1} onClick={() => onReorder(option.key, orderedOptions[index + 1].key)} aria-label={`Descendre ${option.label}`} className="flex h-6 w-6 items-center justify-center rounded-md text-[#718075] hover:bg-[#edf4e8] disabled:cursor-not-allowed disabled:opacity-25">
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </span>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

const JOURNAL_CARD_OPTIONS: UXOption<UXJournalSidebarCard>[] = [
  { key: 'guidance', label: 'Conseil de suivi', description: 'Le bloc d’accompagnement sur le journal.' },
  { key: 'quickAdd', label: 'Ajout rapide', description: 'Les aliments et boissons favoris.' },
  { key: 'dayOverview', label: 'Votre journée', description: 'Les calories restantes et les volumes enregistrés.' },
];

const TREND_CARD_OPTIONS: UXOption<UXTrendCard>[] = [
  { key: 'frequentItems', label: 'Habitudes fréquentes', description: 'Les aliments et boissons les plus enregistrés.' },
  { key: 'goalSummary', label: 'Repères de suivi', description: 'La synthèse des objectifs sur la période.' },
];

const TREND_CHART_OPTIONS: UXOption<UXTrendChart>[] = [
  { key: 'calories', label: 'Graphique calorique', description: 'Les apports caloriques jour par jour.' },
  { key: 'hydration', label: 'Graphique hydrique', description: 'Les volumes de boissons jour par jour.' },
];

const TREND_INDICATOR_OPTIONS: UXOption<UXTrendIndicator>[] = [
  { key: 'avgCalories', label: 'Moyenne calorique', description: 'Les calories moyennes par jour renseigné.' },
  { key: 'avgHydration', label: 'Hydratation moyenne', description: 'Le volume moyen par jour renseigné.' },
  { key: 'trackedDays', label: 'Jours renseignés', description: 'Le nombre de jours avec au moins une prise.' },
  { key: 'recordedEntries', label: 'Prises enregistrées', description: 'Le nombre de prises et leur évolution.' },
];

interface GoalsAccountViewProps {
  settings: UserSettings;
  entries: IntakeEntry[];
  user: User | null;
  onSaveSettings: (next: UserSettings) => Promise<string | null>;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onImportLocalToCloud: () => Promise<number>;
  onExportEntries: () => Promise<IntakeEntry[]>;
  onClearDemoData: () => number;
  uxProfile: UXProfile;
  onChangeUxProfile: (profile: UXProfile) => void;
  uxDisplaySettings: UXDisplaySettings;
  onChangeUxDisplaySettings: (settings: UXDisplaySettings) => void;
}

export function GoalsAccountView({
  settings,
  entries,
  user,
  onSaveSettings,
  onSignIn,
  onSignOut,
  onImportLocalToCloud,
  onExportEntries,
  onClearDemoData,
  uxProfile,
  onChangeUxProfile,
  uxDisplaySettings,
  onChangeUxDisplaySettings,
}: GoalsAccountViewProps) {
  const [calorieGoal, setCalorieGoal] = useState(String(settings.dailyCalorieGoal));
  const [hydrationGoal, setHydrationGoal] = useState(String(settings.dailyHydrationGoalMl));
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setCalorieGoal(String(settings.dailyCalorieGoal));
    setHydrationGoal(String(settings.dailyHydrationGoalMl));
  }, [settings.dailyCalorieGoal, settings.dailyHydrationGoalMl]);

  const updateJournalCard = (key: keyof UXDisplaySettings['journalCards'], checked: boolean) => {
    onChangeUxDisplaySettings({
      ...uxDisplaySettings,
      journalCards: { ...uxDisplaySettings.journalCards, [key]: checked },
    });
  };

  const reorderJournalCard = (source: UXJournalSidebarCard, target: UXJournalSidebarCard) => {
    onChangeUxDisplaySettings({
      ...uxDisplaySettings,
      journalCardOrder: moveOrderedKey(uxDisplaySettings.journalCardOrder, source, target),
    });
  };

  const updateTrendCard = (key: keyof UXDisplaySettings['trendCards'], checked: boolean) => {
    onChangeUxDisplaySettings({
      ...uxDisplaySettings,
      trendCards: { ...uxDisplaySettings.trendCards, [key]: checked },
    });
  };

  const reorderTrendCard = (source: UXTrendCard, target: UXTrendCard) => {
    onChangeUxDisplaySettings({
      ...uxDisplaySettings,
      trendCardOrder: moveOrderedKey(uxDisplaySettings.trendCardOrder, source, target),
    });
  };

  const updateTrendChart = (key: keyof UXDisplaySettings['trendCharts'], checked: boolean) => {
    onChangeUxDisplaySettings({
      ...uxDisplaySettings,
      trendCharts: { ...uxDisplaySettings.trendCharts, [key]: checked },
    });
  };

  const reorderTrendChart = (source: UXTrendChart, target: UXTrendChart) => {
    onChangeUxDisplaySettings({
      ...uxDisplaySettings,
      trendChartOrder: moveOrderedKey(uxDisplaySettings.trendChartOrder, source, target),
    });
  };

  const updateTrendIndicator = (key: keyof UXDisplaySettings['trendIndicators'], checked: boolean) => {
    onChangeUxDisplaySettings({
      ...uxDisplaySettings,
      trendIndicators: { ...uxDisplaySettings.trendIndicators, [key]: checked },
    });
  };

  const reorderTrendIndicator = (source: UXTrendIndicator, target: UXTrendIndicator) => {
    onChangeUxDisplaySettings({
      ...uxDisplaySettings,
      trendIndicatorOrder: moveOrderedKey(uxDisplaySettings.trendIndicatorOrder, source, target),
    });
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    setSaving(true);
    try {
      const error = await onSaveSettings({
        dailyCalorieGoal: Number(calorieGoal),
        dailyHydrationGoalMl: Number(hydrationGoal),
      });
      if (error) setErrorMsg(error);
      else setStatusMsg('Vos objectifs ont bien été enregistrés.');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Impossible d'enregistrer les objectifs.");
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadCsv = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    setExporting(true);
    let downloadUrl: string | null = null;

    try {
      const exportEntries = await onExportEntries();
      if (exportEntries.length === 0) {
        setStatusMsg('Aucune prise à exporter.');
        return;
      }

      const csv = exportEntriesToCsv(exportEntries);
      const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
      downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = 'carnetcal-historique.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();

      const source = user ? 'depuis votre compte cloud' : 'depuis cet appareil';
      const countLabel = exportEntries.length === 1 ? 'prise exportée' : 'prises exportées';
      setStatusMsg(`${exportEntries.length} ${countLabel} ${source}.`);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Impossible de préparer l'export.");
    } finally {
      if (downloadUrl) {
        const objectUrl = downloadUrl;
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      }
      setExporting(false);
    }
  };

  const handleImport = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    setImporting(true);
    try {
      const count = await onImportLocalToCloud();
      setStatusMsg(count > 0
        ? `${count} élément(s) local(aux) ajouté(s) au compte. Les éléments déjà synchronisés ont été ignorés.`
        : 'Les données du compte sont à jour. Les données de démonstration sont exclues.');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "L'import n'a pas pu être terminé. Réessayez.");
    } finally {
      setImporting(false);
    }
  };

  const handleAuth = async (action: 'in' | 'out') => {
    setErrorMsg(null);
    setStatusMsg(null);
    setAuthBusy(true);
    try {
      if (action === 'in') await onSignIn();
      else await onSignOut();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "L'opération sur le compte a échoué.");
    } finally {
      setAuthBusy(false);
    }
  };

  const validGoals = Number(calorieGoal) >= 500 && Number(calorieGoal) <= 10000
    && Number(hydrationGoal) >= 250 && Number(hydrationGoal) <= 10000;
  const goalsChanged = Number(calorieGoal) !== settings.dailyCalorieGoal
    || Number(hydrationGoal) !== settings.dailyHydrationGoalMl;

  return (
    <div className="space-y-6">
      <header className="page-header">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[17px] bg-amber-100 text-amber-800"><Target className="h-5 w-5" /></span>
        <div className="page-header-copy">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-amber-800">Personnalisez votre suivi</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#1d3325] sm:text-3xl">Objectifs & compte</h1>
          <p data-ux-display="guided" className="mt-1 text-sm leading-6 text-[#7b887d]">Gérez vos repères quotidiens, votre sauvegarde et vos données.</p>
        </div>
      </header>

      <section className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#102f22] via-[#174a33] to-[#276647] p-5 text-white shadow-[0_18px_42px_rgba(20,83,55,.17)] sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-14 h-48 w-48 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-1 -top-5 h-28 w-28 rounded-full border border-white/10" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-emerald-100"><UserRound className="h-5 w-5" /></span>
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.12em] text-emerald-50">
                <span className={`h-1.5 w-1.5 rounded-full ${user ? 'bg-emerald-300' : 'bg-amber-300'}`} />
                {user ? 'Synchronisation activée' : 'Mode local'}
              </span>
              <h2 className="mt-2 font-display text-lg font-bold">{user ? (user.displayName || 'Votre compte CarnetCal') : 'Vos données restent sur cet appareil'}</h2>
              <p className="mt-1 max-w-lg text-xs leading-5 text-emerald-50/75">
                {user
                  ? user.email || 'Compte Google connecté. Votre journal est sauvegardé dans Firestore.'
                  : 'Connectez-vous avec Google pour retrouver votre journal sur vos autres appareils.'}
              </p>
            </div>
          </div>
          {user ? (
            <button type="button" onClick={() => void handleAuth('out')} disabled={authBusy} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-xs font-bold text-white transition hover:bg-white/15 disabled:opacity-50">
              <LogOut className="h-4 w-4" /> {authBusy ? 'Déconnexion…' : 'Se déconnecter'}
            </button>
          ) : (
            <button type="button" onClick={() => void handleAuth('in')} disabled={authBusy} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 text-xs font-bold text-[#173d2b] shadow-sm transition hover:bg-[#edf4e8] disabled:opacity-50">
              <Cloud className="h-4 w-4" /> {authBusy ? 'Connexion…' : 'Synchroniser avec Google'}
            </button>
          )}
        </div>
      </section>

      {(errorMsg || statusMsg) && (
        <div role={errorMsg ? 'alert' : 'status'} className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold leading-5 ${errorMsg ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-[#d2e2ca] bg-[#edf4e8] text-[#286444]'}`}>
          {errorMsg ? <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-rose-500" /> : <Check className="mt-0.5 h-4 w-4 shrink-0" />}
          {errorMsg || statusMsg}
        </div>
      )}

      <section className="surface-card p-5 sm:p-6" aria-labelledby="ux-profile-heading">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#edf4e8] text-[#286444]"><Target className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 id="ux-profile-heading" className="font-display text-base font-bold text-[#1d3325]">Profil d’interface</h2>
            <p data-ux-display="guided" className="mt-1 text-xs leading-5 text-[#7b887d]">Choisissez la présentation qui vous convient. Ce réglage ne modifie ni vos prises, ni vos objectifs nutritionnels.</p>
          </div>
        </div>
        <div role="radiogroup" aria-labelledby="ux-profile-heading" className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          <label className={`flex min-h-[104px] cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${uxProfile === 'essential' ? 'border-[#43855a] bg-[#edf4e8] shadow-[0_0_0_2px_rgba(67,133,90,.10)]' : 'border-[#e7ece2] bg-white hover:border-[#cbdcc3]'}`}>
            <input id="ux-profile-essential" type="radio" name="ux-profile" value="essential" checked={uxProfile === 'essential'} onChange={() => onChangeUxProfile('essential')} className="mt-1 h-4 w-4 shrink-0 accent-[#28714b]" />
            <span className="min-w-0">
              <span className="block text-xs font-bold text-[#1d3325]">Essentiel</span>
              <span className="mt-1 block text-[11px] leading-5 text-[#718075]">Une vue épurée, centrée sur les repères clés et les actions.</span>
            </span>
          </label>
          <label className={`flex min-h-[104px] cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${uxProfile === 'guided' ? 'border-[#43855a] bg-[#edf4e8] shadow-[0_0_0_2px_rgba(67,133,90,.10)]' : 'border-[#e7ece2] bg-white hover:border-[#cbdcc3]'}`}>
            <input id="ux-profile-guided" type="radio" name="ux-profile" value="guided" checked={uxProfile === 'guided'} onChange={() => onChangeUxProfile('guided')} className="mt-1 h-4 w-4 shrink-0 accent-[#28714b]" />
            <span className="min-w-0">
              <span className="block text-xs font-bold text-[#1d3325]">Accompagné</span>
              <span className="mt-1 block text-[11px] leading-5 text-[#718075]">Des explications et conseils de lecture pour garder le fil.</span>
              <span className="mt-2 inline-flex rounded-full bg-white/80 px-2 py-0.5 text-[9px] font-bold text-[#3d714b]">Par défaut</span>
            </span>
          </label>
          <label className={`flex min-h-[104px] cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${uxProfile === 'detailed' ? 'border-[#43855a] bg-[#edf4e8] shadow-[0_0_0_2px_rgba(67,133,90,.10)]' : 'border-[#e7ece2] bg-white hover:border-[#cbdcc3]'}`}>
            <input id="ux-profile-detailed" type="radio" name="ux-profile" value="detailed" checked={uxProfile === 'detailed'} onChange={() => onChangeUxProfile('detailed')} className="mt-1 h-4 w-4 shrink-0 accent-[#28714b]" />
            <span className="min-w-0">
              <span className="block text-xs font-bold text-[#1d3325]">Détaillé</span>
              <span className="mt-1 block text-[11px] leading-5 text-[#718075]">Les valeurs par portion et les informations plus précises.</span>
            </span>
          </label>
          <label className={`flex min-h-[104px] cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${uxProfile === 'custom' ? 'border-[#43855a] bg-[#edf4e8] shadow-[0_0_0_2px_rgba(67,133,90,.10)]' : 'border-[#e7ece2] bg-white hover:border-[#cbdcc3]'}`}>
            <input id="ux-profile-custom" type="radio" name="ux-profile" value="custom" checked={uxProfile === 'custom'} onChange={() => onChangeUxProfile('custom')} className="mt-1 h-4 w-4 shrink-0 accent-[#28714b]" />
            <span className="min-w-0">
              <span className="block text-xs font-bold text-[#1d3325]">Personnalisé</span>
              <span className="mt-1 block text-[11px] leading-5 text-[#718075]">Choisissez précisément les cartes, graphiques et indicateurs visibles.</span>
              <span className="mt-2 inline-flex rounded-full bg-white/80 px-2 py-0.5 text-[9px] font-bold text-[#3d714b]">Réglages indépendants</span>
            </span>
          </label>
        </div>
        {uxProfile === 'custom' && (
          <div id="ux-custom-settings" className="mt-5 space-y-4 rounded-2xl border border-[#dce8d4] bg-[#f7f9f4] p-4 sm:p-5">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#1d3325]">Composez votre écran</h3>
                <p className="mt-1 text-[11px] leading-5 text-[#7b887d]">Chaque option agit séparément. Les modifications sont appliquées et enregistrées immédiatement.</p>
              </div>
              <span className="text-[10px] font-semibold text-[#4d7759]">12 éléments réglables</span>
            </div>
            <div className="grid gap-3 xl:grid-cols-2">
              <div className="space-y-3">
                <UXOptionGroup title="Cartes latérales du journal" idPrefix="ux-custom-journal" options={JOURNAL_CARD_OPTIONS} values={uxDisplaySettings.journalCards} order={uxDisplaySettings.journalCardOrder} onToggle={updateJournalCard} onReorder={reorderJournalCard} />
                <label htmlFor="ux-custom-journal-dailySummary" className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#e5ebdf] bg-white p-3.5">
                  <input id="ux-custom-journal-dailySummary" type="checkbox" checked={uxDisplaySettings.journalCards.dailySummary} onChange={(event) => updateJournalCard('dailySummary', event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#28714b]" />
                  <span><span className="block text-[11px] font-bold text-[#263b2d]">Résumé nutritionnel</span><span className="mt-0.5 block text-[10px] leading-4 text-[#7b887d]">Bandeau situé sous la date du journal (position fixe).</span></span>
                </label>
              </div>
              <UXOptionGroup title="Cartes des tendances" idPrefix="ux-custom-cards" options={TREND_CARD_OPTIONS} values={uxDisplaySettings.trendCards} order={uxDisplaySettings.trendCardOrder} onToggle={updateTrendCard} onReorder={reorderTrendCard} />
              <UXOptionGroup title="Graphiques" idPrefix="ux-custom-charts" options={TREND_CHART_OPTIONS} values={uxDisplaySettings.trendCharts} order={uxDisplaySettings.trendChartOrder} onToggle={updateTrendChart} onReorder={reorderTrendChart} />
              <UXOptionGroup title="Indicateurs" idPrefix="ux-custom-indicators" options={TREND_INDICATOR_OPTIONS} values={uxDisplaySettings.trendIndicators} order={uxDisplaySettings.trendIndicatorOrder} onToggle={updateTrendIndicator} onReorder={reorderTrendIndicator} />
            </div>
          </div>
        )}
        <p className="mt-3 text-[10px] leading-4 text-slate-400">Préférence enregistrée sur cet appareil, indépendamment de votre compte Google. Les sélections personnalisées sont conservées même lorsque vous utilisez un autre profil.</p>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-12">
        <form onSubmit={handleSave} className="surface-card space-y-5 p-5 sm:p-6 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-orange-700"><Flame className="h-5 w-5" /></span>
              <div>
                <h2 className="font-display text-base font-bold text-[#1d3325]">Objectifs quotidiens</h2>
                <p className="mt-0.5 text-xs text-[#7b887d]">Définissez les repères affichés sur votre tableau de bord.</p>
              </div>
            </div>
            <span role="status" aria-live="polite" className={`rounded-full px-3 py-1.5 text-[10px] font-bold ${goalsChanged ? 'bg-amber-50 text-amber-800' : 'bg-[#edf4e8] text-[#3d714b]'}`}>
              {goalsChanged ? 'Modifications non enregistrées' : 'Objectifs à jour'}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-[#edf0e8] bg-[#f7f8f3]/70 p-4">
              <label htmlFor="goal-calories" className="field-label">Objectif calorique</label>
              <div className="relative">
                <input id="goal-calories" type="number" step="1" min="500" max="10000" required value={calorieGoal} onChange={(event) => setCalorieGoal(event.target.value)} aria-invalid={calorieGoal === "" || Number(calorieGoal) < 500 || Number(calorieGoal) > 10000} aria-describedby="goal-calories-help" className="field-control pr-14 font-mono-num text-lg font-bold" />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">kcal/j</span>
              </div>
              <p id="goal-calories-help" data-ux-display="detailed" className="mt-2 text-[10px] leading-4 text-slate-400">Valeur autorisée : 500 à 10 000 kcal.</p>
            </div>
            <div className="rounded-2xl border border-[#edf0e8] bg-[#f7f8f3]/70 p-4">
              <label htmlFor="goal-hydration" className="field-label">Objectif d’hydratation</label>
              <div className="relative">
                <input id="goal-hydration" type="number" step="1" min="250" max="10000" required value={hydrationGoal} onChange={(event) => setHydrationGoal(event.target.value)} aria-invalid={hydrationGoal === "" || Number(hydrationGoal) < 250 || Number(hydrationGoal) > 10000} aria-describedby="goal-hydration-help" className="field-control pr-14 font-mono-num text-lg font-bold" />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">ml/j</span>
              </div>
              <p id="goal-hydration-help" data-ux-display="detailed" className="mt-2 text-[10px] leading-4 text-slate-400">Valeur autorisée : 250 à 10 000 ml.</p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#edf4e8]/70 p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#173d2b]"><ShieldCheck className="h-4 w-4 text-[#3d714b]" /> Vos repères sont personnels</div>
            <p data-ux-display="guided" className="mt-1.5 text-[11px] leading-5 text-[#194c31]/70">Ils servent à afficher votre progression dans CarnetCal. Ils ne constituent pas une recommandation nutritionnelle ou médicale.</p>
          </div>

          <button type="submit" disabled={saving || !validGoals || !goalsChanged} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1d5b3b] px-5 text-xs font-bold text-white shadow-sm transition hover:bg-[#16482f] disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto">
            {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {saving ? 'Enregistrement…' : goalsChanged ? 'Enregistrer les modifications' : 'Objectifs à jour'}
          </button>
        </form>

        <div className="space-y-5 xl:col-span-5">
          <section className="surface-card overflow-hidden">
            <div className="border-b border-[#edf0e8] px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><Cloud className="h-4 w-4" /></span>
                <div>
                  <h2 className="font-display text-sm font-bold text-[#1d3325]">Sauvegarde & synchronisation</h2>
                  <p className="mt-0.5 text-[10px] text-[#7b887d]">{user ? 'Votre compte est connecté.' : 'Vous utilisez le stockage local.'}</p>
                </div>
              </div>
            </div>
            <div className="space-y-3 p-5">
              {user ? (
                <>
                  <div className="rounded-xl bg-[#f7f8f3] p-3 text-[11px] leading-5 text-[#68766b]">La connexion Google synchronise automatiquement vos prises, repas, aliments personnalisés, routines, retours sur les suggestions et objectifs nutritionnels. Cette action relance la fusion locale sans remplacer les données du compte.</div>
                  <button type="button" onClick={() => void handleImport()} disabled={importing} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white transition hover:bg-slate-800 disabled:cursor-wait disabled:opacity-50">
                    {importing ? <RefreshCw className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
                    {importing ? 'Import en cours…' : "Synchroniser les données de cet appareil"}
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => void handleAuth('in')} disabled={authBusy} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#1d5b3b] px-4 text-xs font-bold text-white transition hover:bg-[#16482f] disabled:opacity-50">
                  <Cloud className="h-4 w-4" /> {authBusy ? 'Connexion…' : 'Activer la synchronisation'}
                </button>
              )}
              <div className="flex items-center justify-between border-t border-[#edf0e8] pt-3 text-[10px] text-slate-400">
                <span className="inline-flex items-center gap-1.5"><Activity className="h-3.5 w-3.5" /> {entries.length} prises chargées</span>
                <span>{user ? 'Cloud' : 'Sur cet appareil'}</span>
              </div>
            </div>
          </section>

          <section className="surface-card overflow-hidden">
            <div className="border-b border-[#edf0e8] px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#edf4e8] text-[#4d7759]"><Download className="h-4 w-4" /></span>
                <div>
                  <h2 className="font-display text-sm font-bold text-[#1d3325]">Exporter vos données</h2>
                  <p className="mt-0.5 text-[10px] text-[#7b887d]">{user
                    ? "Téléchargez l’intégralité de votre journal cloud, y compris les pages non affichées."
                    : 'Téléchargez toutes les prises conservées sur cet appareil.'} Format CSV.</p>
                </div>
              </div>
            </div>
            <div className="p-5">
              <button type="button" onClick={handleDownloadCsv} disabled={exporting || entries.length === 0} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#e4eadf] bg-white px-4 text-xs font-bold text-[#536357] transition hover:border-violet-200 hover:bg-[#edf4e8]/50 disabled:cursor-not-allowed disabled:opacity-45">
                {exporting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {exporting ? 'Préparation du fichier…' : 'Télécharger l’historique CSV'}
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-[#e4eadf] bg-white/75 p-4">
              <div className="flex items-start gap-2.5">
                <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <h2 className="text-xs font-bold text-[#263b2d]">Données fictives</h2>
                  <p className="mt-1 text-[10px] leading-5 text-[#7b887d]">Supprimez uniquement les exemples du journal enregistré sur cet appareil. Vos prises personnelles, les données du compte Google, repas, aliments personnalisés, routines et objectifs sont conservés.</p>
                  {confirmReset ? (
                    <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3">
                      <p className="text-[11px] font-bold text-rose-800">Effacer uniquement les données fictives du journal local ?</p>
                      <p className="mt-1 text-[10px] leading-4 text-rose-700/80">Cette action ne peut pas être annulée.</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" onClick={() => setConfirmReset(false)} className="min-h-9 rounded-lg border border-rose-200 bg-white px-3 text-[10px] font-bold text-rose-800 transition hover:bg-rose-100">Annuler</button>
                        <button type="button" onClick={() => {
                          const removedCount = onClearDemoData();
                          setConfirmReset(false);
                          setStatusMsg(removedCount > 0
                            ? `${removedCount} donnée(s) fictive(s) supprimée(s). Vos données personnelles ont été conservées.`
                            : 'Aucune donnée fictive restante. Vos données personnelles ont été conservées.');
                          setErrorMsg(null);
                        }} className="min-h-9 rounded-lg bg-rose-700 px-3 text-[10px] font-bold text-white transition hover:bg-rose-800">Effacer les données fictives</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setConfirmReset(true)} className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#e4eadf] bg-white px-3 text-[10px] font-bold text-[#68766b] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700">
                      <RotateCcw className="h-3.5 w-3.5" /> Effacer les données fictives
                    </button>
                  )}
                </div>
              </div>
            </section>
        </div>
      </div>
    </div>
  );
}
