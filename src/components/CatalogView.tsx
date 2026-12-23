import React, { useMemo, useState } from 'react';
import { BookOpen, Droplets, Plus, Search, Sparkles, Trash2, Utensils, X } from 'lucide-react';
import type { CatalogItem, IntakeCategory } from '../types/nutrition';
import type { NewCustomItemPayload } from '../hooks/useNutritionStore';
import { computeCalories, formatWeightUnit } from '../utils/nutrition';

interface CatalogViewProps {
  catalog: CatalogItem[];
  onQuickAddFromCatalog: (item: CatalogItem, trigger?: HTMLElement) => void;
  onCreateCustomItem: (payload: NewCustomItemPayload) => Promise<{ error: string | null }>;
  onDeleteCustomItem: (id: string) => Promise<void>;
}

export function CatalogView({
  catalog,
  onQuickAddFromCatalog,
  onCreateCustomItem,
  onDeleteCustomItem,
}: CatalogViewProps) {
  const [filter, setFilter] = useState<'all' | IntakeCategory>('all');
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<IntakeCategory>('food');
  const [unitLabel, setUnitLabel] = useState('portion');
  const [weight, setWeight] = useState('100');
  const [kcalPer100, setKcalPer100] = useState('150');
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const queryText = search.trim().toLocaleLowerCase('fr');
    return catalog
      .filter((item) => filter === 'all' || item.category === filter)
      .filter((item) => !queryText || item.name.toLocaleLowerCase('fr').includes(queryText))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }, [catalog, filter, search]);

  const foodCount = catalog.filter((item) => item.category === 'food').length;
  const drinkCount = catalog.length - foodCount;
  const customCount = catalog.filter((item) => item.isCustom).length;
  const previewWeight = Number(weight.replace(',', '.')) || 0;
  const previewKcal = Number(kcalPer100.replace(',', '.')) || 0;
  const previewCalories = computeCalories(previewWeight, previewKcal);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setSuccessMessage(null);
    setSaving(true);
    try {
      const result = await onCreateCustomItem({
        name: name.trim(),
        category,
        unitLabel: unitLabel.trim() || (category === 'drink' ? 'verre' : 'portion'),
        defaultWeightPerUnit: previewWeight,
        kcalPer100: previewKcal,
      });
      if (result.error) {
        setFormError(result.error);
        return;
      }
      setSuccessMessage(`« ${name.trim()} » a été ajouté à votre catalogue.`);
      setName('');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Impossible d'ajouter ce repère.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await onDeleteCustomItem(id);
      setPendingDeleteId(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Impossible de supprimer ce repère.");
      setPendingDeleteId(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="page-header">
        <div className="page-header-copy flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[17px] bg-[#e4efdc] text-[#194c31]">
            <BookOpen className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#286444]">Vos repères nutritionnels</p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-[-.04em] text-[#1d3325] sm:text-3xl">Votre bibliothèque alimentaire</h1>
            <p data-ux-display="guided" className="mt-1 max-w-2xl text-sm leading-6 text-[#7b887d]">Retrouvez vos aliments et boissons, puis ajoutez-les au journal sans ressaisir leurs valeurs.</p>
          </div>
        </div>
        <div className="flex gap-2 sm:pb-1">
          <span className="rounded-xl border border-[#e4eadf] bg-white px-3 py-2 text-center shadow-sm">
            <strong className="block font-mono-num text-base text-[#1d3325]">{catalog.length}</strong>
            <span className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Repères</span>
          </span>
          <span className="rounded-xl border border-[#e4eadf] bg-white px-3 py-2 text-center shadow-sm">
            <strong className="block font-mono-num text-base text-[#286444]">{customCount}</strong>
            <span className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Personnels</span>
          </span>
        </div>
      </header>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_350px]">
        <section className="min-w-0">
          <div className="surface-card overflow-hidden">
            <div className="border-b border-[#edf0e8] p-4 sm:p-5">
              <div className="flex flex-col gap-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Rechercher un aliment, une boisson…"
                    aria-label="Rechercher dans le catalogue"
                    className="field-control pl-10 pr-10"
                  />
                  {search && <button type="button" onClick={() => setSearch('')} aria-label="Effacer la recherche" className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-[#f0f3ec]"><X className="h-4 w-4" /></button>}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrer le catalogue">
                    {([
                      { id: 'all', label: 'Tout', count: catalog.length },
                      { id: 'food', label: 'Aliments', count: foodCount },
                      { id: 'drink', label: 'Boissons', count: drinkCount },
                    ] as const).map((tab) => (
                      <button key={tab.id} type="button" onClick={() => setFilter(tab.id)} aria-pressed={filter === tab.id} className={`inline-flex min-h-9 items-center gap-2 rounded-xl px-3 text-xs font-bold transition ${filter === tab.id ? 'bg-[#1d5b3b] text-white shadow-sm' : 'border border-[#e4eadf] bg-white text-[#7b887d] hover:border-[#d2e2ca] hover:text-[#194c31]'}`}>
                        {tab.label}<span className={`rounded-md px-1.5 py-0.5 text-[9px] ${filter === tab.id ? 'bg-white/15 text-white' : 'bg-[#f0f3ec] text-slate-400'}`}>{tab.count}</span>
                      </button>
                    ))}
                  </div>
                  <span role="status" aria-live="polite" className="text-[10px] font-semibold text-slate-500">{filteredItems.length} résultat{filteredItems.length > 1 ? 's' : ''}</span>
                </div>
              </div>
            </div>

            {filteredItems.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f0f3ec] text-[#7b887d]"><Search className="h-5 w-5" /></span>
                <h3 className="mt-3 text-sm font-bold text-[#263b2d]">Aucun repère trouvé</h3>
                <p className="mt-1 text-xs text-[#7b887d]">Essayez un autre terme ou retirez le filtre.</p>
                <button type="button" onClick={() => { setSearch(''); setFilter('all'); }} className="mt-4 inline-flex min-h-10 items-center justify-center rounded-xl border border-[#dce8d4] bg-white px-4 text-xs font-bold text-[#286444] transition hover:bg-[#edf4e8] hover:text-[#173d2b]">Effacer les filtres</button>
              </div>
            ) : (
              <div className="grid gap-3 p-3 sm:grid-cols-2 sm:p-4 lg:gap-4">
                {filteredItems.map((item) => {
                  const isDrink = item.category === 'drink';
                  const unit = formatWeightUnit(item.category);
                  const calories = computeCalories(item.defaultWeightPerUnit, item.kcalPer100);
                  const deleting = pendingDeleteId === item.id;
                  return (
                    <article key={item.id} className="group flex min-w-0 flex-col rounded-[1.35rem] border border-[#edf0e8] bg-[#fffefa] p-4 transition duration-200 hover:-translate-y-0.5 hover:border-[#d3e2ca] hover:shadow-[0_12px_28px_rgba(27,65,43,.08)]">
                      <div className="flex items-start gap-3">
                        {item.imageUrl ? (
                          <img src={item.imageUrl} alt={item.name} loading="lazy" referrerPolicy="no-referrer" className="h-14 w-14 shrink-0 rounded-xl border border-[#edf0e8] bg-white object-contain p-1" />
                        ) : (
                          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] ${isDrink ? 'bg-sky-50 text-sky-700' : 'bg-[#edf4e8] text-[#286444]'}`}>
                            {isDrink ? <Droplets className="h-5 w-5" /> : <Utensils className="h-5 w-5" />}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-[13px] font-bold text-[#263b2d]">{item.name}</h3>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold ${isDrink ? 'bg-sky-50 text-sky-700' : 'bg-[#edf4e8] text-[#286444]'}`}>{isDrink ? 'Boisson' : 'Aliment'}</span>
                            {item.isCustom && <span className="rounded-md bg-[#edf4e8] px-1.5 py-0.5 text-[9px] font-bold text-[#4d7759]">Personnel</span>}
                          </div>
                        </div>
                        {item.isCustom && !deleting && (
                          <button type="button" onClick={() => setPendingDeleteId(item.id)} aria-label={`Supprimer ${item.name}`} title="Supprimer ce repère" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 transition hover:bg-rose-50 hover:text-rose-700">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <div data-ux-display="detailed" className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[#f7f8f3]/90 p-2.5">
                        <div>
                          <span className="block text-[9px] font-semibold uppercase tracking-wide text-slate-400">Portion type</span>
                          <span className="mt-1 block text-[11px] font-bold text-[#536357]">{item.defaultWeightPerUnit} {unit} / {item.unitLabel}</span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-semibold uppercase tracking-wide text-slate-400">Calories / portion</span>
                          <span className="mt-1 block font-mono-num text-[11px] font-bold text-[#263b2d]">{calories} kcal</span>
                        </div>
                      </div>
                      {deleting ? (
                        <div className="mt-3 flex items-center gap-2">
                          <span className="min-w-0 flex-1 text-[10px] font-semibold text-rose-700">Supprimer ce repère ?</span>
                          <button type="button" onClick={() => setPendingDeleteId(null)} className="min-h-8 rounded-lg px-2.5 text-[10px] font-bold text-[#7b887d] hover:bg-[#f0f3ec]">Annuler</button>
                          <button type="button" onClick={() => void handleDelete(item.id)} className="min-h-8 rounded-lg bg-rose-600 px-2.5 text-[10px] font-bold text-white hover:bg-rose-700">Confirmer</button>
                        </div>
                      ) : (
                        <button type="button" onClick={(event) => onQuickAddFromCatalog(item, event.currentTarget)} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1d5b3b] px-3 text-xs font-bold text-white shadow-sm transition hover:bg-[#16482f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
                          <Plus className="h-3.5 w-3.5" /> Ajouter au journal
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <aside className="xl:sticky xl:top-24">
          <form onSubmit={handleCreate} className="surface-card overflow-hidden">
            <div className="bg-gradient-to-br from-[#112f22] via-[#17472f] to-[#276647] p-5 text-white">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10"><Sparkles className="h-4 w-4" /></span>
              <h2 className="mt-3 font-display text-lg font-bold">Votre propre repère</h2>
              <p className="mt-1 text-xs leading-5 text-emerald-50/75">Ajoutez une recette maison ou un produit qui ne figure pas dans le catalogue.</p>
            </div>
            <div className="space-y-4 p-5">
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f1f3ed]/80 p-1">
                <button type="button" onClick={() => { setCategory('food'); if (unitLabel === 'verre') setUnitLabel('portion'); }} aria-pressed={category === 'food'} className={`min-h-9 rounded-lg text-xs font-bold transition ${category === 'food' ? 'bg-white text-[#194c31] shadow-sm' : 'text-[#7b887d]'}`}>Aliment</button>
                <button type="button" onClick={() => { setCategory('drink'); if (unitLabel === 'portion') setUnitLabel('verre'); }} aria-pressed={category === 'drink'} className={`min-h-9 rounded-lg text-xs font-bold transition ${category === 'drink' ? 'bg-white text-sky-800 shadow-sm' : 'text-[#7b887d]'}`}>Boisson</button>
              </div>

              <div>
                <label htmlFor="custom-item-name" className="field-label">Nom du repère</label>
                <input id="custom-item-name" type="text" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required placeholder={category === 'drink' ? 'Ex. : Smoothie maison' : 'Ex. : Granola maison'} className="field-control" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="custom-item-unit" className="field-label">Unité</label>
                  <input id="custom-item-unit" type="text" value={unitLabel} onChange={(event) => setUnitLabel(event.target.value)} maxLength={32} required placeholder="bol, tranche…" className="field-control" />
                </div>
                <div>
                  <label htmlFor="custom-item-weight" className="field-label">{category === 'drink' ? 'Volume / unité' : 'Poids / unité'} ({formatWeightUnit(category)})</label>
                  <input id="custom-item-weight" type="number" step="any" min="1" max="5000" value={weight} onChange={(event) => setWeight(event.target.value)} required className="field-control font-mono-num" />
                </div>
              </div>

              <div>
                <label htmlFor="custom-item-kcal" className="field-label">Calories pour 100 {formatWeightUnit(category)}</label>
                <input id="custom-item-kcal" type="number" step="any" min="0" max="950" value={kcalPer100} onChange={(event) => setKcalPer100(event.target.value)} required className="field-control font-mono-num" />
              </div>

              <div className="rounded-xl border border-[#dce9d5] bg-[#edf4e8]/70 px-3.5 py-3">
                <span className="text-[10px] font-bold uppercase tracking-wide text-[#3d714b]">Estimation pour 1 {unitLabel || 'unité'}</span>
                <p className="mt-1 font-mono-num text-xl font-bold text-[#173d2b]">{previewCalories.toLocaleString('fr-FR')} <span className="text-xs font-semibold text-[#286444]">kcal</span></p>
              </div>

              {formError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-800">{formError}</p>}
              {successMessage && <p role="status" className="rounded-xl border border-[#d2e2ca] bg-[#edf4e8] px-3 py-2.5 text-xs font-semibold text-[#286444]">{successMessage}</p>}

              <button type="submit" disabled={saving} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1d5b3b] px-4 text-xs font-bold text-white shadow-sm transition hover:bg-[#16482f] disabled:cursor-wait disabled:opacity-60">
                {saving ? 'Ajout en cours…' : <><Plus className="h-4 w-4" /> Créer le repère personnel</>}
              </button>
            </div>
          </form>
        </aside>
      </div>
    </div>
  );
}
