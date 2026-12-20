import type { IntakeEntry, MealMoment, PersonalMealRoutine, PersonalMealRoutineItem } from '../types/nutrition';
import { computeEntryMetrics } from './nutrition';

export type PersonalMealRoutineDraft = Omit<PersonalMealRoutine, 'id'> & { id?: string };

const VALID_MEAL_MOMENTS: MealMoment[] = ['breakfast', 'lunch', 'snack', 'dinner'];
const MAX_ROUTINE_ITEMS = 10;

export function validatePersonalMealRoutine(value: PersonalMealRoutine): string | null {
  if (!value || typeof value !== 'object') return 'La routine est invalide.';
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(value.id)) return 'Identifiant de routine invalide.';
  if (typeof value.name !== 'string' || value.name.trim().length < 1 || value.name.trim().length > 80) {
    return 'Le nom doit contenir entre 1 et 80 caractères.';
  }
  if (!VALID_MEAL_MOMENTS.includes(value.mealMoment)) return 'Choisissez un moment de repas valide.';
  if (!Array.isArray(value.daysOfWeek) || value.daysOfWeek.length < 1 || value.daysOfWeek.length > 7
    || value.daysOfWeek.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
    || new Set(value.daysOfWeek).size !== value.daysOfWeek.length) {
    return 'Choisissez au moins un jour de la semaine.';
  }
  if (typeof value.timeStr !== 'string' || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value.timeStr)) {
    return 'Choisissez une heure valide.';
  }
  if (typeof value.enabled !== 'boolean') return 'Le statut de la routine est invalide.';
  if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > MAX_ROUTINE_ITEMS) {
    return `Une routine doit contenir entre 1 et ${MAX_ROUTINE_ITEMS} éléments.`;
  }

  for (const item of value.items) {
    if (!item || typeof item !== 'object') return 'Un élément de la routine est invalide.';
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(item.id)
      || typeof item.catalogItemId !== 'string' || item.catalogItemId.length < 1 || item.catalogItemId.length > 128) {
      return 'Identifiant d’aliment invalide.';
    }
    if (typeof item.name !== 'string' || item.name.trim().length < 1 || item.name.trim().length > 120) {
      return 'Le nom d’un aliment est invalide.';
    }
    if (item.category !== 'food' && item.category !== 'drink') return 'Catégorie d’aliment invalide.';
    if (!Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > 1000) {
      return `Quantité invalide pour ${item.name}.`;
    }
    if (typeof item.unitLabel !== 'string' || item.unitLabel.trim().length < 1 || item.unitLabel.length > 32) {
      return `Unité invalide pour ${item.name}.`;
    }
    if (!Number.isFinite(item.unitWeight) || item.unitWeight < 1 || item.unitWeight > 5000) {
      return `Poids unitaire invalide pour ${item.name}.`;
    }
    if (item.weightMode !== 'auto' && item.weightMode !== 'manual') return `Mode de poids invalide pour ${item.name}.`;
    if (item.manualWeight !== null && (!Number.isFinite(item.manualWeight) || item.manualWeight < 1 || item.manualWeight > 50000)) {
      return `Poids personnalisé invalide pour ${item.name}.`;
    }
    if (item.weightMode === 'manual' && item.manualWeight === null) {
      return `Indiquez le poids personnalisé pour ${item.name}.`;
    }
    if (!Number.isFinite(item.kcalPer100) || item.kcalPer100 < 0 || item.kcalPer100 > 950) {
      return `Valeur nutritionnelle invalide pour ${item.name}.`;
    }
  }

  return null;
}

export function buildPersonalRoutineEntryPayloads(
  routine: PersonalMealRoutine,
  dateKey: string
): Omit<IntakeEntry, 'id' | 'userId' | 'createdAt' | 'updatedAt'>[] {
  return routine.items.map((item) => {
    const metrics = computeEntryMetrics({
      quantity: item.quantity,
      unitWeight: item.unitWeight,
      weightMode: item.weightMode,
      manualWeight: item.manualWeight ?? undefined,
      kcalPer100: item.kcalPer100,
    });
    return {
      name: item.name,
      category: item.category,
      mealMoment: routine.mealMoment,
      dateKey,
      timeStr: routine.timeStr,
      quantity: item.quantity,
      unitLabel: item.unitLabel,
      unitWeight: item.unitWeight,
      weightMode: item.weightMode,
      totalWeight: metrics.totalWeight,
      kcalPer100: item.kcalPer100,
      totalCalories: metrics.totalCalories,
      ...(item.micronutrientsPer100 ? { micronutrientsPer100: item.micronutrientsPer100 } : {}),
    };
  });
}

export function createPersonalRoutineItem(
  catalogItem: {
    id: string;
    name: string;
    category: 'food' | 'drink';
    unitLabel: string;
    defaultWeightPerUnit: number;
    kcalPer100: number;
    micronutrientsPer100?: PersonalMealRoutineItem['micronutrientsPer100'];
  }
): PersonalMealRoutineItem {
  return {
    id: `routine_item_${catalogItem.id}`.slice(0, 128),
    catalogItemId: catalogItem.id,
    name: catalogItem.name,
    category: catalogItem.category,
    quantity: 1,
    unitLabel: catalogItem.unitLabel,
    unitWeight: catalogItem.defaultWeightPerUnit,
    weightMode: 'auto',
    manualWeight: null,
    kcalPer100: catalogItem.kcalPer100,
    ...(catalogItem.micronutrientsPer100 ? { micronutrientsPer100: catalogItem.micronutrientsPer100 } : {}),
  };
}
