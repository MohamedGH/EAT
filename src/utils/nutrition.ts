import { MICRONUTRIENT_KEYS } from '../types/nutrition';
import type {
  CatalogItem,
  DaySummary,
  IntakeCategory,
  IntakeEntry,
  MealMoment,
  MicronutrientKey,
  PeriodDayStat,
  UserSettings,
  WeightMode,
} from '../types/nutrition';

export interface QuickAddSuggestion extends CatalogItem {
  usageCount: number;
  activeDays: number;
  recentDays: number;
  weekdayDays: number;
  isContextual: boolean;
  historyScope: 'meal' | 'general' | 'starter';
  predictionScore: number;
  predictionLevel: 'strong' | 'moderate' | 'low';
  predictionReason: string;
  basePredictionScore: number;
  feedbackCount: number;
  feedbackRelevantCount: number;
  feedbackRelevanceRate: number | null;
  feedbackAdjustment: number;
  feedbackCalibrationStatus: 'building' | 'positive' | 'mixed' | 'to-review';
  suggestedQuantity: number;
  weightMode: WeightMode;
  manualWeight: number;
  lastUsedDateKey: string;
  lastUsedTimeStr: string;
}

export type QuickAddMode = 'frequent' | 'recent';

export type SuggestionFeedbackVote = 'relevant' | 'irrelevant';

export interface SuggestionFeedback {
  id: string;
  itemKey: string;
  itemName: string;
  category: IntakeCategory;
  mealMoment: MealMoment;
  referenceDateKey: string;
  predictionScore: number;
  predictionLevel: 'strong' | 'moderate' | 'low';
  vote: SuggestionFeedbackVote;
}

export type SuggestionFeedbackCalibrationStatus = 'building' | 'positive' | 'mixed' | 'to-review';

export function getSuggestionFeedbackItemKey(category: IntakeCategory, name: string): string {
  return category + ':' + name.trim().toLocaleLowerCase('fr-FR');
}

export function applySuggestionFeedbackCalibration(
  suggestions: QuickAddSuggestion[],
  feedback: SuggestionFeedback[],
  mealMoment: MealMoment,
  referenceDateKey: string,
  mode: QuickAddMode = 'frequent'
): QuickAddSuggestion[] {
  const earliestDateKey = shiftDateKey(referenceDateKey, -179);
  const votesByItem = new Map<string, SuggestionFeedback[]>();

  for (const vote of feedback) {
    // Only completed days may teach the current prediction. This prevents a
    // vote on today's card (or a future vote while browsing history) leaking in.
    if (vote.mealMoment !== mealMoment
      || vote.referenceDateKey < earliestDateKey
      || vote.referenceDateKey >= referenceDateKey
      || (vote.vote !== 'relevant' && vote.vote !== 'irrelevant')) continue;
    const votes = votesByItem.get(vote.itemKey) ?? [];
    votes.push(vote);
    votesByItem.set(vote.itemKey, votes);
  }

  const calibrated = suggestions.map((suggestion) => {
    const itemKey = getSuggestionFeedbackItemKey(suggestion.category, suggestion.name);
    const votes = votesByItem.get(itemKey) ?? [];
    const feedbackCount = votes.length;
    const feedbackRelevantCount = votes.filter((vote) => vote.vote === 'relevant').length;
    const feedbackRelevanceRate = feedbackCount > 0
      ? Math.round((feedbackRelevantCount / feedbackCount) * 100)
      : null;

    let feedbackAdjustment = 0;
    let feedbackCalibrationStatus: SuggestionFeedbackCalibrationStatus = 'building';
    if (feedbackCount >= 3 && feedbackRelevanceRate !== null) {
      if (feedbackRelevanceRate >= 75) {
        feedbackCalibrationStatus = 'positive';
        feedbackAdjustment = feedbackRelevanceRate >= 90 ? 10 : 8;
      } else if (feedbackRelevanceRate <= 25) {
        feedbackCalibrationStatus = 'to-review';
        feedbackAdjustment = feedbackRelevanceRate <= 10 ? -12 : -10;
      } else {
        feedbackCalibrationStatus = 'mixed';
      }
    }

    const basePredictionScore = suggestion.basePredictionScore ?? suggestion.predictionScore;
    const predictionScore = Math.max(0, Math.min(100, basePredictionScore + feedbackAdjustment));
    const feedbackReason = feedbackCount >= 3
      ? feedbackCalibrationStatus === 'positive'
        ? `Retours positifs · ${feedbackRelevantCount}/${feedbackCount}`
        : feedbackCalibrationStatus === 'to-review'
          ? `À revoir selon vos retours · ${feedbackRelevantCount}/${feedbackCount}`
          : `Retours partagés · ${feedbackRelevantCount}/${feedbackCount}`
      : feedbackCount > 0
        ? `Calibrage en cours · ${feedbackCount}/3 avis`
        : '';

    return {
      ...suggestion,
      basePredictionScore,
      predictionScore,
      predictionLevel: getPredictionLevel(predictionScore),
      predictionReason: feedbackReason
        ? suggestion.predictionReason + ' · ' + feedbackReason
        : suggestion.predictionReason,
      feedbackCount,
      feedbackRelevantCount,
      feedbackRelevanceRate,
      feedbackAdjustment,
      feedbackCalibrationStatus,
    };
  });

  if (mode === 'recent') return calibrated;
  return calibrated
    .map((item, index) => ({ item, index }))
    .sort((left, right) => right.item.predictionScore - left.item.predictionScore || left.index - right.index)
    .map(({ item }) => item);
}

export function getSuggestionFeedbackId(
  itemKey: string,
  mealMoment: MealMoment,
  referenceDateKey: string
): string {
  const source = itemKey + '|' + mealMoment + '|' + referenceDateKey;
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return 'feedback_' + (hash >>> 0).toString(36);
}


/**
 * Builds explainable, personal intake predictions from the user's own journal.
 * Demo rows are ignored, and future entries never influence a historical date.
 */
function getWeekdayIndex(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day).getDay();
}

function getDaysBetweenDateKeys(laterDateKey: string, earlierDateKey: string): number {
  const [laterYear, laterMonth, laterDay] = laterDateKey.split('-').map(Number);
  const [earlierYear, earlierMonth, earlierDay] = earlierDateKey.split('-').map(Number);
  const later = Date.UTC(laterYear, laterMonth - 1, laterDay);
  const earlier = Date.UTC(earlierYear, earlierMonth - 1, earlierDay);
  return Math.max(0, Math.floor((later - earlier) / 86_400_000));
}

function getPredictionLevel(score: number): QuickAddSuggestion['predictionLevel'] {
  if (score >= 70) return 'strong';
  if (score >= 45) return 'moderate';
  return 'low';
}

export function getQuickAddSuggestions(
  entries: IntakeEntry[],
  catalog: CatalogItem[],
  mode: QuickAddMode = 'frequent',
  mealMoment?: MealMoment,
  referenceDateKey: string = formatLocalDateKey(new Date())
): QuickAddSuggestion[] {
  // A selected historical date must never be influenced by entries recorded after it.
  const historyEntries = entries.filter(
    (entry) => entry && !entry.id.startsWith('seed_') && entry.name.trim() && entry.dateKey <= referenceDateKey
  );
  const recentStart = shiftDateKey(referenceDateKey, -41);
  const weekdayStart = shiftDateKey(referenceDateKey, -83);
  const recentEntries = historyEntries.filter((entry) => entry.dateKey >= recentStart);
  const momentEntries = mealMoment
    ? recentEntries.filter((entry) => entry.mealMoment === mealMoment)
    : recentEntries;

  // Prefer habits for this meal in the last six weeks. If none exist, use
  // recent general habits, then older personal history before starter items.
  const isContextual = Boolean(mealMoment && momentEntries.length > 0);
  const historyScope: QuickAddSuggestion['historyScope'] = isContextual
    ? 'meal'
    : recentEntries.length > 0 || historyEntries.length > 0 ? 'general' : 'starter';
  const sourceEntries = momentEntries.length > 0
    ? momentEntries
    : recentEntries.length > 0 ? recentEntries : historyEntries;

  const referenceWeekday = getWeekdayIndex(referenceDateKey);
  const groups = new Map<string, {
    count: number;
    days: Set<string>;
    recentDays: Set<string>;
    weekdayDays: Set<string>;
    latest: IntakeEntry;
  }>();

  for (const entry of sourceEntries) {
    const normalizedName = entry.name.trim().toLocaleLowerCase('fr-FR');
    const key = entry.category + ': ' + normalizedName;
    const current = groups.get(key);
    const isRecent = entry.dateKey >= recentStart;
    const isMatchingWeekday = entry.dateKey >= weekdayStart
      && getWeekdayIndex(entry.dateKey) === referenceWeekday;

    if (!current) {
      groups.set(key, {
        count: 1,
        days: new Set([entry.dateKey]),
        recentDays: new Set(isRecent ? [entry.dateKey] : []),
        weekdayDays: new Set(isMatchingWeekday ? [entry.dateKey] : []),
        latest: entry,
      });
      continue;
    }

    current.count += 1;
    current.days.add(entry.dateKey);
    if (isRecent) current.recentDays.add(entry.dateKey);
    if (isMatchingWeekday) current.weekdayDays.add(entry.dateKey);
    if ((entry.dateKey + 'T' + entry.timeStr) > (current.latest.dateKey + 'T' + current.latest.timeStr)) {
      current.latest = entry;
    }
  }

  if (groups.size === 0) {
    const preferredIds = ['cat_eau_plate', 'cat_pomme', 'cat_cafe_noir', 'cat_banane'];
    const defaults = preferredIds
      .map((id) => catalog.find((item) => item.id === id))
      .filter((item): item is CatalogItem => Boolean(item));
    return (defaults.length ? defaults : catalog.slice(0, 4)).map((item) => ({
      ...item,
      usageCount: 0,
      activeDays: 0,
      recentDays: 0,
      weekdayDays: 0,
      isContextual: false,
      historyScope: 'starter',
      predictionScore: 0,
      predictionLevel: 'low',
      predictionReason: 'Historique insuffisant pour anticiper',
      basePredictionScore: 0,
      feedbackCount: 0,
      feedbackRelevantCount: 0,
      feedbackRelevanceRate: null,
      feedbackAdjustment: 0,
      feedbackCalibrationStatus: 'building',
      suggestedQuantity: 1,
      weightMode: 'auto',
      manualWeight: item.defaultWeightPerUnit,
      lastUsedDateKey: '',
      lastUsedTimeStr: '',
    }));
  }

  const ranked = [...groups.values()].map((group) => {
    const daysSinceLastUse = getDaysBetweenDateKeys(referenceDateKey, group.latest.dateKey);
    // The score is a transparent heuristic, not a statistical probability:
    // 40 points for recent recurrence, 30 for weekly rhythm, 20 for meal
    // context (or 8 for a general fallback), and up to 10 for recency.
    const predictionScore = Math.min(40, group.recentDays.size * 10)
      + Math.min(30, group.weekdayDays.size * 10)
      + (isContextual ? 20 : 8)
      + Math.max(0, Math.round(10 * (1 - daysSinceLastUse / 42)));
    const predictionReason = group.weekdayDays.size > 1
      ? 'Rythme hebdomadaire · ' + group.weekdayDays.size + ' occurrences'
      : group.recentDays.size > 1
        ? 'Récurrence récente · ' + group.recentDays.size + ' jours actifs'
        : isContextual
          ? 'Déjà associé à ce repas'
          : daysSinceLastUse <= 7
            ? 'Prise récente · il y a ' + daysSinceLastUse + ' j'
            : 'Habitude générale à confirmer';

    return {
      ...group,
      predictionScore: Math.min(100, predictionScore),
      predictionLevel: getPredictionLevel(predictionScore),
      predictionReason,
    };
  });

  ranked.sort((left, right) => {
    const leftLastUsed = left.latest.dateKey + 'T' + left.latest.timeStr;
    const rightLastUsed = right.latest.dateKey + 'T' + right.latest.timeStr;
    if (mode === 'recent') return rightLastUsed.localeCompare(leftLastUsed);
    return right.predictionScore - left.predictionScore
      || right.recentDays.size - left.recentDays.size
      || right.weekdayDays.size - left.weekdayDays.size
      || right.days.size - left.days.size
      || right.count - left.count
      || rightLastUsed.localeCompare(leftLastUsed);
  });

  return ranked.slice(0, 4).map(({ count, days, recentDays, weekdayDays, latest, predictionScore, predictionLevel, predictionReason }) => {
    // Reuse the exact settings from the latest recorded intake.
    const latestItem: CatalogItem = {
      id: 'history_' + latest.id,
      name: latest.name,
      category: latest.category,
      unitLabel: latest.unitLabel,
      defaultWeightPerUnit: latest.unitWeight,
      kcalPer100: latest.kcalPer100,
      ...(latest.micronutrientsPer100 ? { micronutrientsPer100: latest.micronutrientsPer100 } : {}),
      ...(latest.nutritionSource ? { nutritionSource: latest.nutritionSource } : {}),
      ...(latest.nutritionSourceReference ? { nutritionSourceReference: latest.nutritionSourceReference } : {}),
      ...(latest.nutritionRetrievedAt ? { nutritionRetrievedAt: latest.nutritionRetrievedAt } : {}),
    };
    return {
      ...latestItem,
      usageCount: count,
      activeDays: days.size,
      recentDays: recentDays.size,
      weekdayDays: weekdayDays.size,
      isContextual,
      historyScope,
      predictionScore,
      predictionLevel,
      predictionReason,
      basePredictionScore: predictionScore,
      feedbackCount: 0,
      feedbackRelevantCount: 0,
      feedbackRelevanceRate: null,
      feedbackAdjustment: 0,
      feedbackCalibrationStatus: 'building',
      suggestedQuantity: latest.quantity,
      weightMode: latest.weightMode,
      manualWeight: latest.totalWeight,
      lastUsedDateKey: latest.dateKey,
      lastUsedTimeStr: latest.timeStr,
    };
  });
}

export const MICRONUTRIENT_REFERENCES: Record<MicronutrientKey, { label: string; unit: 'mg' | 'µg'; reference: number; source: string }> = {
  calcium: { label: 'Calcium', unit: 'mg', reference: 800, source: 'VNR UE' },
  magnesium: { label: 'Magnésium', unit: 'mg', reference: 375, source: 'VNR UE' },
  potassium: { label: 'Potassium', unit: 'mg', reference: 2000, source: 'VNR UE' },
  sodium: { label: 'Sodium', unit: 'mg', reference: 2000, source: 'OMS' },
  phosphorus: { label: 'Phosphore', unit: 'mg', reference: 700, source: 'VNR UE' },
  iron: { label: 'Fer', unit: 'mg', reference: 14, source: 'VNR UE' },
  zinc: { label: 'Zinc', unit: 'mg', reference: 10, source: 'VNR UE' },
  copper: { label: 'Cuivre', unit: 'mg', reference: 1, source: 'VNR UE' },
  manganese: { label: 'Manganèse', unit: 'mg', reference: 2, source: 'VNR UE' },
  iodine: { label: 'Iode', unit: 'µg', reference: 150, source: 'VNR UE' },
  selenium: { label: 'Sélénium', unit: 'µg', reference: 55, source: 'VNR UE' },
};

export const DEFAULT_SETTINGS: UserSettings = {
  dailyCalorieGoal: 2000,
  dailyHydrationGoalMl: 2000,
};

export const MEAL_MOMENT_LABELS: Record<MealMoment, string> = {
  breakfast: 'Petit-déjeuner',
  lunch: 'Déjeuner',
  snack: 'Collation',
  dinner: 'Dîner',
};

export const CATEGORY_LABELS: Record<IntakeCategory, string> = {
  food: 'Aliment',
  drink: 'Boisson',
};

export const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const DATE_KEY_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
export const TIME_STR_REGEX = /^[0-9]{2}:[0-9]{2}$/;

/**
 * Computes automatic total weight (g or ml) from unit count and unit weight.
 */
export function computeAutoWeight(quantity: number, unitWeight: number): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(unitWeight) || quantity <= 0 || unitWeight <= 0) {
    return 0;
  }
  return Math.round(quantity * unitWeight);
}

/**
 * Computes total calories (kcal) from weight/volume and kcal per 100g/100ml.
 */
export function computeCalories(totalWeight: number, kcalPer100: number): number {
  if (!Number.isFinite(totalWeight) || !Number.isFinite(kcalPer100) || totalWeight <= 0 || kcalPer100 < 0) {
    return 0;
  }
  return Math.round((totalWeight / 100) * kcalPer100);
}

/**
 * Computes both totalWeight and totalCalories for a given entry configuration.
 */
export function computeEntryMetrics(params: {
  quantity: number;
  unitWeight: number;
  weightMode: WeightMode;
  manualWeight?: number;
  kcalPer100: number;
}): { totalWeight: number; totalCalories: number } {
  const totalWeight =
    params.weightMode === 'manual' && typeof params.manualWeight === 'number' && Number.isFinite(params.manualWeight)
      ? Math.round(params.manualWeight)
      : computeAutoWeight(params.quantity, params.unitWeight);

  const totalCalories = computeCalories(totalWeight, params.kcalPer100);
  return { totalWeight, totalCalories };
}

export function formatWeightUnit(category: IntakeCategory): 'g' | 'ml' {
  return category === 'drink' ? 'ml' : 'g';
}

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalDateKey(dt);
}

export function formatShortFrenchDay(dateKey: string): { weekday: string; dayNum: string } {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekdays = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
  return {
    weekday: weekdays[dt.getDay()],
    dayNum: String(d).padStart(2, '0'),
  };
}

export function formatFullFrenchDate(dateKey: string, todayKey?: string): string {
  if (todayKey && dateKey === todayKey) {
    return "Aujourd'hui";
  }
  if (todayKey && dateKey === shiftDateKey(todayKey, -1)) {
    return 'Hier';
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const months = [
    'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
    'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
  ];
  return `${d} ${months[dt.getMonth()]} ${y}`;
}

export function getDefaultMealMomentForHour(hour: number): MealMoment {
  if (hour < 11) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 18) return 'snack';
  return 'dinner';
}

export function summarizeDay(
  entries: IntakeEntry[],
  dateKey: string,
  settings: UserSettings = DEFAULT_SETTINGS
): DaySummary {
  const dayEntries = entries.filter((e) => e.dateKey === dateKey);
  let foodCalories = 0;
  let drinkCalories = 0;
  let totalFoodWeightG = 0;
  let totalDrinkVolumeMl = 0;
  const micronutrients = Object.fromEntries(MICRONUTRIENT_KEYS.map((key) => [key, {
    amount: 0, knownEntries: 0, totalEntries: dayEntries.length,
  }])) as DaySummary['micronutrients'];

  const macroKeys = ['proteins', 'carbohydrates', 'fat', 'saturatedFat', 'sugars', 'fiber', 'salt'] as const;
  const macronutrients = Object.fromEntries(macroKeys.map((key) => [key, { amount: 0, knownEntries: 0, totalEntries: dayEntries.length }])) as DaySummary['macronutrients'];

  const byMoment: Record<MealMoment, { calories: number; count: number }> = {
    breakfast: { calories: 0, count: 0 },
    lunch: { calories: 0, count: 0 },
    snack: { calories: 0, count: 0 },
    dinner: { calories: 0, count: 0 },
  };

  for (const entry of dayEntries) {
    if (entry.category === 'drink') {
      drinkCalories += entry.totalCalories;
      totalDrinkVolumeMl += entry.totalWeight;
    } else {
      foodCalories += entry.totalCalories;
      totalFoodWeightG += entry.totalWeight;
    }
    byMoment[entry.mealMoment].calories += entry.totalCalories;
    byMoment[entry.mealMoment].count += 1;
    for (const key of macroKeys) {
      const value = entry.macronutrientsPer100?.[key];
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
      macronutrients[key].amount += value * entry.totalWeight / 100;
      macronutrients[key].knownEntries += 1;
    }
    for (const key of MICRONUTRIENT_KEYS) {
      const value = entry.micronutrientsPer100?.[key];
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
      micronutrients[key].amount += value * entry.totalWeight / 100;
      micronutrients[key].knownEntries += 1;
    }
  }

  const totalCalories = foodCalories + drinkCalories;
  const calorieGoal = settings.dailyCalorieGoal > 0 ? settings.dailyCalorieGoal : 2000;
  const hydrationGoal = settings.dailyHydrationGoalMl > 0 ? settings.dailyHydrationGoalMl : 2000;

  return {
    dateKey,
    totalCalories,
    foodCalories,
    drinkCalories,
    totalFoodWeightG,
    totalDrinkVolumeMl,
    entryCount: dayEntries.length,
    calorieProgressPct: Math.min(100, Math.round((totalCalories / calorieGoal) * 100)),
    hydrationProgressPct: Math.min(100, Math.round((totalDrinkVolumeMl / hydrationGoal) * 100)),
    remainingCalories: calorieGoal - totalCalories,
    byMoment,
    micronutrients,
    macronutrients,
  };
}

export function buildPeriodStats(
  entries: IntakeEntry[],
  endDateKey: string,
  daysCount: number = 7
): PeriodDayStat[] {
  const stats: PeriodDayStat[] = [];
  for (let i = daysCount - 1; i >= 0; i--) {
    const dateKey = shiftDateKey(endDateKey, -i);
    const { weekday, dayNum } = formatShortFrenchDay(dateKey);
    const dayEntries = entries.filter((e) => e.dateKey === dateKey);
    let foodCalories = 0;
    let drinkCalories = 0;
    let totalDrinkVolumeMl = 0;

    for (const e of dayEntries) {
      if (e.category === 'drink') {
        drinkCalories += e.totalCalories;
        totalDrinkVolumeMl += e.totalWeight;
      } else {
        foodCalories += e.totalCalories;
      }
    }

    stats.push({
      dateKey,
      shortLabel: `${weekday} ${dayNum}`,
      totalCalories: foodCalories + drinkCalories,
      foodCalories,
      drinkCalories,
      totalDrinkVolumeMl,
      entryCount: dayEntries.length,
    });
  }
  return stats;
}

export function validateEntryInput(input: {
  id?: string;
  name: string;
  category: IntakeCategory;
  mealMoment: MealMoment;
  dateKey: string;
  timeStr: string;
  quantity: number;
  unitLabel: string;
  unitWeight: number;
  weightMode: WeightMode;
  totalWeight: number;
  kcalPer100: number;
  totalCalories: number;
}): string | null {
  if (input.id && (!VALID_ID_REGEX.test(input.id) || input.id.length > 128)) {
    return 'Identifiant invalide.';
  }
  const trimmedName = input.name.trim();
  if (trimmedName.length < 1 || trimmedName.length > 120) {
    return "Le nom de l'aliment ou de la boisson doit contenir entre 1 et 120 caractères.";
  }
  if (input.category !== 'food' && input.category !== 'drink') {
    return 'Catégorie invalide.';
  }
  if (!['breakfast', 'lunch', 'snack', 'dinner'].includes(input.mealMoment)) {
    return 'Moment de la journée invalide.';
  }
  if (!DATE_KEY_REGEX.test(input.dateKey)) {
    return 'Date invalide (format YYYY-MM-DD attendu).';
  }
  if (!TIME_STR_REGEX.test(input.timeStr)) {
    return 'Heure invalide (format HH:mm attendu).';
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0 || input.quantity > 1000) {
    return 'La quantité doit être supérieure à 0 et inférieure ou égale à 1000.';
  }
  const trimmedUnit = input.unitLabel.trim();
  if (trimmedUnit.length < 1 || trimmedUnit.length > 32) {
    return "L'unité doit contenir entre 1 et 32 caractères.";
  }
  if (!Number.isFinite(input.unitWeight) || input.unitWeight < 1 || input.unitWeight > 5000) {
    return 'Le poids unitaire doit être compris entre 1 et 5000.';
  }
  if (!Number.isFinite(input.totalWeight) || input.totalWeight <= 0 || input.totalWeight > 50000) {
    return 'Le poids total doit être compris entre 1 et 50 000.';
  }
  if (!Number.isFinite(input.kcalPer100) || input.kcalPer100 < 0 || input.kcalPer100 > 950) {
    return 'Les calories pour 100 g/ml doivent être comprises entre 0 et 950.';
  }
  if (!Number.isFinite(input.totalCalories) || input.totalCalories < 0 || input.totalCalories > 50000) {
    return 'Les calories totales doivent être comprises entre 0 et 50 000.';
  }
  return null;
}

export function validateCustomItemInput(input: {
  name: string;
  category: IntakeCategory;
  unitLabel: string;
  defaultWeightPerUnit: number;
  kcalPer100: number;
}): string | null {
  const trimmedName = input.name.trim();
  if (trimmedName.length < 1 || trimmedName.length > 120) {
    return 'Le nom doit contenir entre 1 et 120 caractères.';
  }
  if (input.category !== 'food' && input.category !== 'drink') {
    return 'Catégorie invalide.';
  }
  const trimmedUnit = input.unitLabel.trim();
  if (trimmedUnit.length < 1 || trimmedUnit.length > 32) {
    return "L'unité doit contenir entre 1 et 32 caractères.";
  }
  if (
    !Number.isFinite(input.defaultWeightPerUnit) ||
    input.defaultWeightPerUnit < 1 ||
    input.defaultWeightPerUnit > 5000
  ) {
    return 'Le poids ou volume unitaire doit être compris entre 1 et 5000.';
  }
  if (!Number.isFinite(input.kcalPer100) || input.kcalPer100 < 0 || input.kcalPer100 > 950) {
    return 'Les calories pour 100 g/ml doivent être comprises entre 0 et 950.';
  }
  return null;
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function exportEntriesToCsv(entries: IntakeEntry[]): string {
  const headers = [
    'Date',
    'Heure',
    'Moment',
    'Type',
    'Nom',
    'Quantite',
    'Unite',
    'PoidsUnitaire',
    'ModePoids',
    'PoidsTotal',
    'KcalPour100',
    'CaloriesTotales',
  ];

  const escapeCsv = (val: string | number) => {
    let str = String(val);
    // Spreadsheet applications may interpret cells beginning with formula
    // characters as executable formulas. Prefix user-controlled text safely.
    if (typeof val === 'string' && /^[\s]*[=+\-@]/.test(str)) {
      str = `'${str}`;
    }
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = [...entries]
    .sort((a, b) => `${b.dateKey}T${b.timeStr}`.localeCompare(`${a.dateKey}T${a.timeStr}`))
    .map((e) => [
      e.dateKey,
      e.timeStr,
      MEAL_MOMENT_LABELS[e.mealMoment],
      CATEGORY_LABELS[e.category],
      e.name,
      e.quantity,
      e.unitLabel,
      e.unitWeight,
      e.weightMode === 'auto' ? 'Auto' : 'Manuel',
      e.totalWeight,
      e.kcalPer100,
      e.totalCalories,
    ]);

  return [headers.join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\n');
}

export function createDeterministicSeedEntries(todayKey: string): IntakeEntry[] {
  const y1 = shiftDateKey(todayKey, -1);
  const y2 = shiftDateKey(todayKey, -2);

  const makeEntry = (
    id: string,
    dateKey: string,
    timeStr: string,
    mealMoment: MealMoment,
    item: Pick<CatalogItem, 'name' | 'category' | 'unitLabel' | 'defaultWeightPerUnit' | 'kcalPer100'>,
    quantity: number
  ): IntakeEntry => {
    const { totalWeight, totalCalories } = computeEntryMetrics({
      quantity,
      unitWeight: item.defaultWeightPerUnit,
      weightMode: 'auto',
      kcalPer100: item.kcalPer100,
    });
    return {
      id,
      name: item.name,
      category: item.category,
      mealMoment,
      dateKey,
      timeStr,
      quantity,
      unitLabel: item.unitLabel,
      unitWeight: item.defaultWeightPerUnit,
      weightMode: 'auto',
      totalWeight,
      kcalPer100: item.kcalPer100,
      totalCalories,
    };
  };

  return [
    makeEntry('seed_1', todayKey, '08:05', 'breakfast', { name: 'Café noir', category: 'drink', unitLabel: 'tasse', defaultWeightPerUnit: 120, kcalPer100: 2 }, 1),
    makeEntry('seed_2', todayKey, '08:10', 'breakfast', { name: 'Pain complet', category: 'food', unitLabel: 'tranche', defaultWeightPerUnit: 35, kcalPer100: 247 }, 2),
    makeEntry('seed_3', todayKey, '08:12', 'breakfast', { name: 'Yaourt nature', category: 'food', unitLabel: 'pot', defaultWeightPerUnit: 125, kcalPer100: 58 }, 1),
    makeEntry('seed_4', todayKey, '10:30', 'snack', { name: 'Eau plate', category: 'drink', unitLabel: 'verre', defaultWeightPerUnit: 250, kcalPer100: 0 }, 2),
    makeEntry('seed_5', todayKey, '12:40', 'lunch', { name: 'Blanc de poulet grillé', category: 'food', unitLabel: 'filet', defaultWeightPerUnit: 150, kcalPer100: 165 }, 1),
    makeEntry('seed_6', todayKey, '12:42', 'lunch', { name: 'Riz basmati cuit', category: 'food', unitLabel: 'portion', defaultWeightPerUnit: 180, kcalPer100: 130 }, 1),
    makeEntry('seed_7', todayKey, '16:15', 'snack', { name: 'Pomme', category: 'food', unitLabel: 'pièce', defaultWeightPerUnit: 150, kcalPer100: 52 }, 1),

    makeEntry('seed_8', y1, '08:15', 'breakfast', { name: 'Café au lait', category: 'drink', unitLabel: 'tasse', defaultWeightPerUnit: 200, kcalPer100: 36 }, 1),
    makeEntry('seed_9', y1, '08:20', 'breakfast', { name: 'Croissant au beurre', category: 'food', unitLabel: 'pièce', defaultWeightPerUnit: 60, kcalPer100: 406 }, 1),
    makeEntry('seed_10', y1, '12:50', 'lunch', { name: 'Pavé de saumon', category: 'food', unitLabel: 'pavé', defaultWeightPerUnit: 140, kcalPer100: 208 }, 1),
    makeEntry('seed_11', y1, '12:52', 'lunch', { name: 'Quinoa cuit', category: 'food', unitLabel: 'portion', defaultWeightPerUnit: 160, kcalPer100: 120 }, 1),
    makeEntry('seed_12', y1, '15:00', 'snack', { name: 'Eau plate', category: 'drink', unitLabel: 'verre', defaultWeightPerUnit: 250, kcalPer100: 0 }, 4),
    makeEntry('seed_13', y1, '20:10', 'dinner', { name: 'Salade verte assaisonnée', category: 'food', unitLabel: 'bol', defaultWeightPerUnit: 120, kcalPer100: 72 }, 1),
    makeEntry('seed_14', y1, '20:15', 'dinner', { name: 'Œuf entier', category: 'food', unitLabel: 'pièce', defaultWeightPerUnit: 60, kcalPer100: 143 }, 2),

    makeEntry('seed_15', y2, '08:00', 'breakfast', { name: "Flocons d'avoine", category: 'food', unitLabel: 'portion', defaultWeightPerUnit: 50, kcalPer100: 368 }, 1),
    makeEntry('seed_16', y2, '08:05', 'breakfast', { name: "Jus d'orange pur jus", category: 'drink', unitLabel: 'verre', defaultWeightPerUnit: 200, kcalPer100: 45 }, 1),
    makeEntry('seed_17', y2, '13:00', 'lunch', { name: 'Pâtes cuites', category: 'food', unitLabel: 'assiette', defaultWeightPerUnit: 200, kcalPer100: 131 }, 1),
    makeEntry('seed_18', y2, '13:05', 'lunch', { name: 'Steak haché 5% MG', category: 'food', unitLabel: 'pièce', defaultWeightPerUnit: 125, kcalPer100: 137 }, 1),
    makeEntry('seed_19', y2, '19:45', 'dinner', { name: 'Eau plate', category: 'drink', unitLabel: 'verre', defaultWeightPerUnit: 250, kcalPer100: 0 }, 5),
    makeEntry('seed_20', y2, '19:50', 'dinner', { name: 'Fromage blanc 0%', category: 'food', unitLabel: 'bol', defaultWeightPerUnit: 150, kcalPer100: 49 }, 1),
  ];
}
