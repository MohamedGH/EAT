export type IntakeCategory = 'food' | 'drink';

export type MealMoment = 'breakfast' | 'lunch' | 'snack' | 'dinner';

export type WeightMode = 'auto' | 'manual';

export const MICRONUTRIENT_KEYS = [
  'calcium', 'magnesium', 'potassium', 'sodium', 'phosphorus',
  'iron', 'zinc', 'copper', 'manganese', 'iodine', 'selenium',
] as const;
export type MicronutrientKey = typeof MICRONUTRIENT_KEYS[number];
export interface MacronutrientsPer100 {
  proteins?: number;
  carbohydrates?: number;
  fat?: number;
  saturatedFat?: number;
  sugars?: number;
  fiber?: number;
  salt?: number;
}
/** Quantities per 100 g / 100 ml. Iodine and selenium are stored in µg; others in mg. */
export type MicronutrientsPer100 = Partial<Record<MicronutrientKey, number>>;
export interface MicronutrientDailyValue {
  amount: number;
  knownEntries: number;
  totalEntries: number;
}

export type UXProfile = 'essential' | 'guided' | 'detailed' | 'custom';

export type UXJournalSidebarCard = 'guidance' | 'quickAdd' | 'dayOverview';
export type UXTrendCard = 'frequentItems' | 'goalSummary';
export type UXTrendChart = 'calories' | 'hydration';
export type UXTrendIndicator = 'avgCalories' | 'avgHydration' | 'trackedDays' | 'recordedEntries';

export interface UXDisplaySettings {
  journalCards: {
    guidance: boolean;
    dailySummary: boolean;
    quickAdd: boolean;
    dayOverview: boolean;
  };
  journalCardOrder: UXJournalSidebarCard[];
  trendCards: {
    frequentItems: boolean;
    goalSummary: boolean;
  };
  trendCardOrder: UXTrendCard[];
  trendCharts: {
    calories: boolean;
    hydration: boolean;
  };
  trendChartOrder: UXTrendChart[];
  trendIndicators: {
    avgCalories: boolean;
    avgHydration: boolean;
    trackedDays: boolean;
    recordedEntries: boolean;
  };
  trendIndicatorOrder: UXTrendIndicator[];
}

export interface CatalogItem {
  id: string;
  name: string;
  category: IntakeCategory;
  unitLabel: string;
  defaultWeightPerUnit: number;
  kcalPer100: number;
  imageUrl?: string;
  sourceProductCode?: string;
  nutritionSource?: 'openfoodfacts' | 'ciqual' | 'usda' | 'manual_label';
  nutritionSourceReference?: string;
  nutritionRetrievedAt?: string;
  micronutrientsPer100?: MicronutrientsPer100;
  macronutrientsPer100?: MacronutrientsPer100;
  additionalNutrientsPer100?: Record<string, number>;
  isCustom?: boolean;
}

export interface IntakeEntry {
  id: string;
  mealId?: string;
  userId?: string;
  name: string;
  category: IntakeCategory;
  mealMoment: MealMoment;
  dateKey: string; // YYYY-MM-DD
  timeStr: string; // HH:mm
  quantity: number;
  unitLabel: string;
  unitWeight: number; // g or ml per unit
  weightMode: WeightMode;
  totalWeight: number; // g or ml
  kcalPer100: number;
  totalCalories: number;
  nutritionSource?: 'openfoodfacts' | 'ciqual' | 'usda' | 'manual_label';
  nutritionSourceReference?: string;
  nutritionRetrievedAt?: string;
  micronutrientsPer100?: MicronutrientsPer100;
  macronutrientsPer100?: MacronutrientsPer100;
  additionalNutrientsPer100?: Record<string, number>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MealRecord {
  id: string;
  name: string;
  mealMoment: MealMoment;
  dateKey: string;
  timeStr: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PersonalMealRoutineItem {
  id: string;
  catalogItemId: string;
  name: string;
  category: IntakeCategory;
  quantity: number;
  unitLabel: string;
  unitWeight: number;
  weightMode: WeightMode;
  manualWeight: number | null;
  kcalPer100: number;
  micronutrientsPer100?: MicronutrientsPer100;
}

export interface PersonalMealRoutine {
  id: string;
  name: string;
  mealMoment: MealMoment;
  daysOfWeek: number[]; // Sunday = 0, Monday = 1, ... Saturday = 6.
  timeStr: string;
  enabled: boolean;
  items: PersonalMealRoutineItem[];
}

export interface UserSettings {
  dailyCalorieGoal: number;
  dailyHydrationGoalMl: number;
}

export interface DaySummary {
  dateKey: string;
  totalCalories: number;
  foodCalories: number;
  drinkCalories: number;
  totalFoodWeightG: number;
  totalDrinkVolumeMl: number;
  entryCount: number;
  calorieProgressPct: number;
  hydrationProgressPct: number;
  remainingCalories: number;
  byMoment: Record<MealMoment, { calories: number; count: number }>;
  micronutrients: Record<MicronutrientKey, MicronutrientDailyValue>;
  macronutrients: Record<keyof MacronutrientsPer100, MicronutrientDailyValue>;
}

export interface PeriodDayStat {
  dateKey: string;
  shortLabel: string;
  totalCalories: number;
  foodCalories: number;
  drinkCalories: number;
  totalDrinkVolumeMl: number;
  entryCount: number;
}
