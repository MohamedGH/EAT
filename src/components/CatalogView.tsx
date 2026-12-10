import React, { useMemo, useState } from 'react';
import { Coffee, Plus, Search, Trash2, Utensils } from 'lucide-react';
import type { CatalogItem, IntakeCategory } from '../types/nutrition';
import type { NewCustomItemPayload } from '../hooks/useNutritionStore';
import { computeCalories, formatWeightUnit } from '../utils/nutrition';

interface CatalogViewProps {
  catalog: CatalogItem[];
  onQuickAddFromCatalog: (item: CatalogItem) => void;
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
  const [saving, setSaving] = useState(false);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog
      .filter((item) => (filter === 'all' ? true : item.category === filter))
      .filter((item) => (q ? item.name.toLowerCase().includes(q) : true));
  }, [catalog, filter, search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const { error } = await onCreateCustomItem({
        name: name.trim(),
        category,
        unitLabel: unitLabel.trim() || 'portion',
        defaultWeightPerUnit: Number(weight.replace(',', '.')) || 0,
        kcalPer100: Number(kcalPer100.replace(',', '.')),
      });
      if (error) {
        setFormError(error);
        return;
      }
      setName('');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Impossible d'ajouter ce repère.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Catalogue alimentaire
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Sélectionnez un aliment ou une boisson pour pré-remplir le poids et les calories, ou créez vos propres repères.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Catalog List */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Filtrer le catalogue"
              className="inline-flex items-center p-1 bg-slate-100 rounded-xl self-start"
            >
              {(
                [
                  { id: 'all', label: 'Tout' },
                  { id: 'food', label: 'Aliments' },
                  { id: 'drink', label: 'Boissons' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  aria-pressed={filter === tab.id}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un aliment..."
                aria-label="Rechercher dans le catalogue"
                className="w-full min-h-[40px] pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Aucun élément trouvé dans le catalogue.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filteredItems.map((item) => {
                const unit = formatWeightUnit(item.category);
                const kcalPerUnit = computeCalories(item.defaultWeightPerUnit, item.kcalPer100);
                return (
                  <li
                    key={item.id}
                    className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          item.category === 'drink'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {item.category === 'drink' ? (
                          <Coffee className="w-4 h-4" />
                        ) : (
                          <Utensils className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {item.name}
                          {item.isCustom ? ' · Personnel' : ''}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          1 {item.unitLabel} = {item.defaultWeightPerUnit} {unit} ·{' '}
                          {item.kcalPer100} kcal/100 {unit} · {kcalPerUnit} kcal/{item.unitLabel}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.isCustom && (
                        <button
                          type="button"
                          onClick={() => void onDeleteCustomItem(item.id)}
                          aria-label={`Supprimer ${item.name} du catalogue`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onQuickAddFromCatalog(item)}
                        aria-label={`Ajouter ${item.name} au journal`}
                        className="min-h-[40px] px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Ajouter</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Create Custom Item Form */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
        >
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Créer un repère personnel
          </h2>

          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setCategory('food');
                if (unitLabel === 'verre') setUnitLabel('portion');
              }}
              className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors ${
                category === 'food' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Aliment
            </button>
            <button
              type="button"
              onClick={() => {
                setCategory('drink');
                if (unitLabel === 'portion') setUnitLabel('verre');
              }}
              className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors ${
                category === 'drink' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Boisson
            </button>
          </div>

          <div>
            <label htmlFor="custom-item-name" className="block text-xs font-medium text-slate-700 mb-1">
              Nom
            </label>
            <input
              id="custom-item-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex : Granola maison"
              className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="custom-item-unit" className="block text-xs font-medium text-slate-700 mb-1">
                Unité
              </label>
              <input
                id="custom-item-unit"
                type="text"
                value={unitLabel}
                onChange={(e) => setUnitLabel(e.target.value)}
                placeholder="bol, tranche..."
                className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="custom-item-weight" className="block text-xs font-medium text-slate-700 mb-1">
                Poids / unité ({formatWeightUnit(category)})
              </label>
              <input
                id="custom-item-weight"
                type="number"
                step="any"
                min="1"
                max="5000"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl font-mono-num text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="custom-item-kcal" className="block text-xs font-medium text-slate-700 mb-1">
              Calories pour 100 {formatWeightUnit(category)}
            </label>
            <input
              id="custom-item-kcal"
              type="number"
              step="any"
              min="0"
              max="950"
              value={kcalPer100}
              onChange={(e) => setKcalPer100(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl font-mono-num text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
            />
          </div>

          {formError && (
            <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[44px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium rounded-xl transition-colors"
          >
            {saving ? 'Enregistrement...' : 'Ajouter au catalogue'}
          </button>
        </form>
      </div>
    </div>
  );
}
