import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { Cloud, Download, LogOut, RotateCcw, UploadCloud } from 'lucide-react';
import type { IntakeEntry, UserSettings } from '../types/nutrition';
import { exportEntriesToCsv } from '../utils/nutrition';

interface GoalsAccountViewProps {
  settings: UserSettings;
  entries: IntakeEntry[];
  user: User | null;
  onSaveSettings: (next: UserSettings) => Promise<string | null>;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onImportLocalToCloud: () => Promise<number>;
  onResetDemo: () => void;
}

export function GoalsAccountView({
  settings,
  entries,
  user,
  onSaveSettings,
  onSignIn,
  onSignOut,
  onImportLocalToCloud,
  onResetDemo,
}: GoalsAccountViewProps) {
  const [calorieGoal, setCalorieGoal] = useState(String(settings.dailyCalorieGoal));
  const [hydrationGoal, setHydrationGoal] = useState(String(settings.dailyHydrationGoalMl));
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    setSaving(true);
    try {
      const err = await onSaveSettings({
        dailyCalorieGoal: Number(calorieGoal) || 2000,
        dailyHydrationGoalMl: Number(hydrationGoal) || 2000,
      });
      if (err) setErrorMsg(err);
      else setStatusMsg('Objectifs mis à jour.');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Impossible d'enregistrer les objectifs.");
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadCsv = () => {
    const csv = exportEntriesToCsv(entries);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'carnetcal-historique.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    setImporting(true);
    try {
      const count = await onImportLocalToCloud();
      setStatusMsg(
        count > 0
          ? `${count} nouvelles prises importées. Les éléments déjà transférés ont été ignorés.`
          : 'Aucune nouvelle prise à importer. Les données de démonstration sont exclues.'
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "L'import n'a pas pu être terminé. Réessayez.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Objectifs &amp; Synchronisation
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Personnalisez vos repères quotidiens et synchronisez votre historique sur tous vos appareils.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Daily Goals */}
        <form
          onSubmit={handleSave}
          className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Objectifs quotidiens
          </h2>

          <div>
            <label htmlFor="goal-calories" className="block text-xs font-medium text-slate-700 mb-1">
              Objectif calorique (kcal / jour)
            </label>
            <input
              id="goal-calories"
              type="number"
              step="1"
              min="500"
              max="10000"
              value={calorieGoal}
              onChange={(e) => setCalorieGoal(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl font-mono-num text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div>
            <label htmlFor="goal-hydration" className="block text-xs font-medium text-slate-700 mb-1">
              Objectif d&apos;hydratation (ml / jour)
            </label>
            <input
              id="goal-hydration"
              type="number"
              step="1"
              min="250"
              max="10000"
              value={hydrationGoal}
              onChange={(e) => setHydrationGoal(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl font-mono-num text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
            />
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {errorMsg}
            </p>
          )}
          {statusMsg && (
            <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
              {statusMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium rounded-xl transition-colors"
          >
            {saving ? 'Enregistrement...' : 'Enregistrer les objectifs'}
          </button>
        </form>

        {/* Cloud Sync & Data */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Sauvegarde cloud &amp; Export
            </h2>
            <p className="text-sm text-slate-600">
              {user
                ? `Connecté en tant que ${user.displayName || user.email || 'utilisateur Google'}. Vos prises sont sauvegardées automatiquement.`
                : 'Mode local actif sur cet appareil. Connectez-vous avec Google pour synchroniser votre journal entre web et mobile.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleImport()}
                  disabled={importing}
                  className="min-h-[44px] disabled:cursor-wait disabled:opacity-60 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-medium rounded-xl inline-flex items-center gap-2 transition-colors"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{importing ? 'Import en cours...' : "Importer l'historique local"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="min-h-[44px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-xl inline-flex items-center gap-2 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Se déconnecter</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="min-h-[44px] px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-xl inline-flex items-center gap-2 transition-colors"
              >
                <Cloud className="w-4 h-4" />
                <span>Synchroniser avec Google</span>
              </button>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="min-h-[44px] px-4 py-2.5 bg-white border border-slate-200 hover:border-slate-300 text-slate-800 text-sm font-medium rounded-xl inline-flex items-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Télécharger CSV</span>
            </button>

            {!user && (
              <button
                type="button"
                onClick={onResetDemo}
                className="min-h-[44px] px-4 py-2.5 bg-white border border-slate-200 hover:border-slate-300 text-slate-600 text-sm font-medium rounded-xl inline-flex items-center gap-2 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Réinitialiser les exemples</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
