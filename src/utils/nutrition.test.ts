import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMealRoutines } from './mealRoutines';
import {
  buildPersonalRoutineEntryPayloads,
  createPersonalRoutineItem,
  validatePersonalMealRoutine,
} from './personalMealRoutines';
import {
  applySuggestionFeedbackCalibration,
  buildPeriodStats,
  computeAutoWeight,
  computeCalories,
  computeEntryMetrics,
  createDeterministicSeedEntries,
  exportEntriesToCsv,
  getDefaultMealMomentForHour,
  getQuickAddSuggestions,
  getSuggestionFeedbackId,
  getSuggestionFeedbackItemKey,
  summarizeDay,
  validateCustomItemInput,
  validateEntryInput,
} from './nutrition';

test('computes automatic weight from quantity and unit weight', () => {
  assert.equal(computeAutoWeight(2, 60), 120);
  assert.equal(computeAutoWeight(1.5, 250), 375);
  assert.equal(computeAutoWeight(0, 100), 0);
});

test('computes calories accurately from weight and kcalPer100', () => {
  assert.equal(computeCalories(120, 406), 487);
  assert.equal(computeCalories(250, 0), 0);
  assert.equal(computeCalories(300, 45), 135);
});

test('computeEntryMetrics handles both auto and manual weight modes', () => {
  const autoResult = computeEntryMetrics({
    quantity: 2,
    unitWeight: 60,
    weightMode: 'auto',
    kcalPer100: 406,
  });
  assert.deepEqual(autoResult, { totalWeight: 120, totalCalories: 487 });

  const manualResult = computeEntryMetrics({
    quantity: 1,
    unitWeight: 200,
    weightMode: 'manual',
    manualWeight: 300,
    kcalPer100: 45,
  });
  assert.deepEqual(manualResult, { totalWeight: 300, totalCalories: 135 });
});

test('summarizeDay aggregates food, drinks, weights, and remaining calories', () => {
  const entries = createDeterministicSeedEntries('2026-12-10');
  const summary = summarizeDay(entries, '2026-12-10', {
    dailyCalorieGoal: 2000,
    dailyHydrationGoalMl: 2000,
  });

  // Seed entries for 2026-12-10:
  // Cafe noir: 120ml -> 2 kcal
  // Pain complet: 2*35g = 70g -> 173 kcal
  // Yaourt: 125g -> 73 kcal
  // Eau plate: 2*250ml = 500ml -> 0 kcal
  // Poulet: 150g -> 248 kcal
  // Riz: 180g -> 234 kcal
  // Pomme: 150g -> 78 kcal
  assert.equal(summary.entryCount, 7);
  assert.equal(summary.drinkCalories, 2);
  assert.equal(summary.foodCalories, 173 + 73 + 248 + 234 + 78);
  assert.equal(summary.totalCalories, 808);
  assert.equal(summary.totalFoodWeightG, 70 + 125 + 150 + 180 + 150);
  assert.equal(summary.totalDrinkVolumeMl, 120 + 500);
  assert.equal(summary.remainingCalories, 2000 - 808);
});

test('summarizeDay scales minerals by consumed weight and reports missing-data coverage', () => {
  const summary = summarizeDay([
    {
      id: 'mineral-food', name: 'Aliment avec minéraux', category: 'food', mealMoment: 'lunch',
      dateKey: '2026-12-20', timeStr: '12:00', quantity: 1, unitLabel: 'portion',
      unitWeight: 150, weightMode: 'auto', totalWeight: 150, kcalPer100: 100, totalCalories: 150,
      micronutrientsPer100: { calcium: 200, iron: 2, iodine: 30, selenium: 10 },
    },
    {
      id: 'mineral-drink', name: 'Boisson enrichie', category: 'drink', mealMoment: 'lunch',
      dateKey: '2026-12-20', timeStr: '12:05', quantity: 1, unitLabel: 'verre',
      unitWeight: 250, weightMode: 'auto', totalWeight: 250, kcalPer100: 40, totalCalories: 100,
      micronutrientsPer100: { calcium: 80, iron: 0.4, iodine: 12, selenium: 4 },
    },
    {
      id: 'unknown', name: 'Donnée minérale absente', category: 'food', mealMoment: 'snack',
      dateKey: '2026-12-20', timeStr: '16:00', quantity: 1, unitLabel: 'portion',
      unitWeight: 100, weightMode: 'auto', totalWeight: 100, kcalPer100: 50, totalCalories: 50,
    },
  ], '2026-12-20');

  assert.equal(summary.micronutrients.calcium.amount, 500);
  assert.equal(summary.micronutrients.iron.amount, 4);
  assert.equal(summary.micronutrients.iodine.amount, 75);
  assert.equal(summary.micronutrients.selenium.amount, 25);
  assert.equal(summary.micronutrients.calcium.knownEntries, 2);
  assert.equal(summary.micronutrients.calcium.totalEntries, 3);
  assert.equal(summary.micronutrients.potassium.knownEntries, 0);
});

test('buildPeriodStats returns requested number of chronological days', () => {
  const entries = createDeterministicSeedEntries('2026-12-10');
  const stats = buildPeriodStats(entries, '2026-12-10', 7);
  assert.equal(stats.length, 7);
  assert.equal(stats[6].dateKey, '2026-12-10');
  assert.equal(stats[5].dateKey, '2026-12-09');
  assert.equal(stats[0].dateKey, '2026-12-04');
  assert.ok(stats[6].totalCalories > 0);
});

test('exportEntriesToCsv neutralizes spreadsheet formulas and quotes separators', () => {
  const source = createDeterministicSeedEntries('2026-12-10')[0];
  const csv = exportEntriesToCsv([{
    ...source,
    name: '=1+1',
    unitLabel: 'verre, grand',
  }]);

  assert.ok(csv.includes(",'=1+1,"), 'Formula-like names must be neutralized before spreadsheet import.');
  assert.ok(csv.includes('"verre, grand"'), 'Values containing the CSV separator must be quoted.');
});

test('validateEntryInput enforces blueprint bounds and formats', () => {
  assert.equal(
    validateEntryInput({
      name: 'Pomme',
      category: 'food',
      mealMoment: 'snack',
      dateKey: '2026-12-10',
      timeStr: '10:30',
      quantity: 1,
      unitLabel: 'pièce',
      unitWeight: 150,
      weightMode: 'auto',
      totalWeight: 150,
      kcalPer100: 52,
      totalCalories: 78,
    }),
    null
  );

  assert.notEqual(
    validateEntryInput({
      name: '',
      category: 'food',
      mealMoment: 'snack',
      dateKey: '2026-12-10',
      timeStr: '10:30',
      quantity: 1,
      unitLabel: 'pièce',
      unitWeight: 150,
      weightMode: 'auto',
      totalWeight: 150,
      kcalPer100: 52,
      totalCalories: 78,
    }),
    null
  );

  assert.notEqual(
    validateEntryInput({
      name: 'Pomme',
      category: 'food',
      mealMoment: 'snack',
      dateKey: '2026/12/10',
      timeStr: '10:30',
      quantity: 1,
      unitLabel: 'pièce',
      unitWeight: 150,
      weightMode: 'auto',
      totalWeight: 150,
      kcalPer100: 52,
      totalCalories: 78,
    }),
    null
  );
});

test('validateCustomItemInput rejects out-of-range nutrition values', () => {
  assert.equal(
    validateCustomItemInput({
      name: 'Soupe maison',
      category: 'food',
      unitLabel: 'bol',
      defaultWeightPerUnit: 300,
      kcalPer100: 42,
    }),
    null
  );
  assert.notEqual(
    validateCustomItemInput({
      name: 'Soupe maison',
      category: 'food',
      unitLabel: 'bol',
      defaultWeightPerUnit: 0,
      kcalPer100: 42,
    }),
    null
  );
});

test('exportEntriesToCsv generates valid CSV header and rows', () => {
  const entries = createDeterministicSeedEntries('2026-12-10').slice(0, 2);
  const csv = exportEntriesToCsv(entries);
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].startsWith('Date,Heure,Moment,Type,Nom'));
});


test('quick-add suggestions rank personal items by frequency or recency', async () => {
  const { getQuickAddSuggestions } = await import('./nutrition');
  const makeEntry = (id: string, name: string, dateKey: string, timeStr: string, category: 'food' | 'drink' = 'food', quantity = 1) => ({
    id,
    name,
    category,
    mealMoment: 'lunch' as const,
    dateKey,
    timeStr,
    quantity,
    unitLabel: category === 'drink' ? 'verre' : 'portion',
    unitWeight: 180,
    weightMode: 'auto' as const,
    totalWeight: 180,
    kcalPer100: 100,
    totalCalories: 180,
  });
  const entries = [
    makeEntry('seed_1', 'Eau plate', '2026-12-12', '09:00', 'drink'),
    makeEntry('entry_1', 'Pomme', '2026-12-10', '08:00'),
    makeEntry('entry_2', 'Soupe maison', '2026-12-12', '12:00'),
    { ...makeEntry('entry_3', 'pomme', '2026-12-11', '08:00', 'food', 2), weightMode: 'manual' as const, totalWeight: 275 },
  ];

  const frequent = getQuickAddSuggestions(entries, [], 'frequent', undefined, '2026-12-12');
  assert.equal(frequent[0].name, 'pomme');
  assert.equal(frequent[0].usageCount, 2);
  assert.ok(frequent[0].predictionScore > 0);
  assert.ok(['strong', 'moderate', 'low'].includes(frequent[0].predictionLevel));
  assert.equal(frequent[0].suggestedQuantity, 2);
  assert.equal(frequent[0].defaultWeightPerUnit, 180);
  assert.equal(frequent[0].weightMode, 'manual');
  assert.equal(frequent[0].manualWeight, 275,
    'The exact manually entered total weight should be preserved.');
  assert.equal(frequent[0].unitLabel, 'portion');
  assert.equal(frequent[0].id, 'history_entry_3');

  const recent = getQuickAddSuggestions(entries, [], 'recent', undefined, '2026-12-12');
  assert.equal(recent[0].name, 'Soupe maison');
  assert.equal(recent[0].lastUsedDateKey, '2026-12-12');
  assert.equal(recent[1].name, 'pomme');
});

test('quick-add falls back to starter choices when there is no personal history', async () => {
  const { getQuickAddSuggestions } = await import('./nutrition');
  const catalog = [
    { id: 'cat_eau_plate', name: 'Eau plate', category: 'drink' as const, unitLabel: 'verre', defaultWeightPerUnit: 250, kcalPer100: 0 },
    { id: 'cat_pomme', name: 'Pomme', category: 'food' as const, unitLabel: 'pièce', defaultWeightPerUnit: 150, kcalPer100: 52 },
  ];
  const suggestions = getQuickAddSuggestions([], catalog);
  assert.deepEqual(suggestions.map((item) => item.name), ['Eau plate', 'Pomme']);
  assert.ok(suggestions.every((item) => item.usageCount === 0));
});


test('contextual quick-add prioritizes habits repeated across distinct days for the selected meal', () => {
  const makeEntry = (id: string, name: string, dateKey: string, timeStr: string, mealMoment: 'breakfast' | 'lunch') => ({
    id, name, category: 'food' as const, mealMoment, dateKey, timeStr,
    quantity: 1, unitLabel: 'portion', unitWeight: 100, weightMode: 'auto' as const,
    totalWeight: 100, kcalPer100: 100, totalCalories: 100,
  });
  const entries = [
    makeEntry('oat-1', 'Flocons d’avoine', '2026-12-10', '08:00', 'breakfast'),
    makeEntry('oat-2', 'Flocons d’avoine', '2026-12-11', '08:05', 'breakfast'),
    makeEntry('oat-3', 'Flocons d’avoine', '2026-12-12', '08:10', 'breakfast'),
    makeEntry('bread-1', 'Pain complet', '2026-12-12', '08:20', 'breakfast'),
    makeEntry('bread-2', 'Pain complet', '2026-12-12', '08:21', 'breakfast'),
    makeEntry('bread-3', 'Pain complet', '2026-12-12', '08:22', 'breakfast'),
    makeEntry('bread-4', 'Pain complet', '2026-12-12', '08:23', 'breakfast'),
    makeEntry('soup-1', 'Soupe maison', '2026-12-12', '12:00', 'lunch'),
  ];

  const frequent = getQuickAddSuggestions(entries, [], 'frequent', 'breakfast', '2026-12-12');
  assert.equal(frequent[0].name, 'Flocons d’avoine');
  assert.equal(frequent[0].activeDays, 3,
    'Distinct consumption days should rank ahead of multiple entries on a single day.');
  assert.equal(frequent[0].usageCount, 3);
  assert.ok(frequent.every((item) => item.isContextual));
  assert.equal(frequent[0].predictionLevel, 'strong');
  assert.ok(frequent[0].predictionScore > frequent[1].predictionScore,
    'A repeated habit across days should receive a stronger predictive signal than a same-day cluster.');
  assert.match(frequent[0].predictionReason, /Récurrence récente|Rythme hebdomadaire/);
  assert.ok(frequent.every((item) => item.name !== 'Soupe maison'));

  const recent = getQuickAddSuggestions(entries, [], 'recent', 'breakfast', '2026-12-12');
  assert.equal(recent[0].name, 'Pain complet',
    'Recent mode should sort only the selected meal moment by last use.');
  assert.ok(recent.every((item) => item.isContextual));

  const fallback = getQuickAddSuggestions(entries, [], 'frequent', 'dinner', '2026-12-12');
  assert.equal(fallback[0].name, 'Flocons d’avoine');
  assert.ok(fallback.every((item) => !item.isContextual),
    'When no history exists for a moment, suggestions should fall back to broader personal habits.');
});

test('meal moment boundaries follow the day schedule', () => {
  assert.deepEqual(
    [7, 10, 11, 14, 15, 17, 18, 23].map(getDefaultMealMomentForHour),
    ['breakfast', 'breakfast', 'lunch', 'lunch', 'snack', 'snack', 'dinner', 'dinner'],
  );
});


test('quick-add ranks recent habits for the selected weekday and excludes future or stale entries', () => {
  const makeEntry = (id: string, name: string, dateKey: string, timeStr: string, mealMoment: 'breakfast' | 'lunch' = 'breakfast') => ({
    id, name, category: 'food' as const, mealMoment, dateKey, timeStr,
    quantity: 1, unitLabel: 'portion', unitWeight: 100, weightMode: 'auto' as const,
    totalWeight: 100, kcalPer100: 100, totalCalories: 100,
  });
  const entries = [
    makeEntry('oats-1', 'Flocons d’avoine', '2026-11-28', '08:00'),
    makeEntry('oats-2', 'Flocons d’avoine', '2026-12-05', '08:00'),
    makeEntry('oats-3', 'Flocons d’avoine', '2026-12-12', '08:00'),
    makeEntry('bread-1', 'Pain complet', '2026-12-10', '08:00'),
    makeEntry('bread-2', 'Pain complet', '2026-12-11', '08:00'),
    makeEntry('bread-3', 'Pain complet', '2026-12-12', '08:00'),
    makeEntry('bread-4', 'Pain complet', '2026-12-12', '08:05'),
    makeEntry('lunch-1', 'Soupe maison', '2026-12-12', '12:00', 'lunch'),
    makeEntry('future-1', 'Céréales futures', '2026-12-13', '08:00'),
    makeEntry('stale-1', 'Ancien biscuit', '2026-10-31', '08:00'),
  ];

  const suggestions = getQuickAddSuggestions(entries, [], 'frequent', 'breakfast', '2026-12-12');
  assert.equal(suggestions[0].name, 'Flocons d’avoine',
    'A repeated Saturday habit should rank above entries concentrated on one day.');
  assert.equal(suggestions[0].recentDays, 3);
  assert.equal(suggestions[0].weekdayDays, 3);
  assert.equal(suggestions[1].recentDays, 3);
  assert.ok(suggestions[0].predictionScore > suggestions[1].predictionScore,
    'Weekly recurrence should improve the prediction score.');
  assert.equal(suggestions[0].predictionLevel, 'strong');
  assert.match(suggestions[0].predictionReason, /Rythme hebdomadaire/);
  assert.ok(suggestions.every((item) => item.historyScope === 'meal'));
  assert.ok(suggestions.every((item) => item.name !== 'Céréales futures'));
  assert.ok(suggestions.every((item) => item.name !== 'Ancien biscuit'));

  const historical = getQuickAddSuggestions(entries, [], 'recent', 'breakfast', '2026-12-10');
  assert.ok(historical.every((item) => item.lastUsedDateKey <= '2026-12-10'),
    'A historical journal date must not include entries recorded later.');
  assert.ok(historical.every((item) => item.name !== 'Céréales futures'));
  assert.equal(historical[0].name, 'Pain complet');
});

test('suggestion feedback IDs are deterministic and scoped to item, meal and date', () => {
  assert.equal(getSuggestionFeedbackItemKey('food', '  Pain COMPLET  '), getSuggestionFeedbackItemKey('food', 'pain complet'));
  const first = getSuggestionFeedbackId('entry_123', 'breakfast', '2026-12-12');
  assert.equal(first, getSuggestionFeedbackId('entry_123', 'breakfast', '2026-12-12'));
  assert.notEqual(first, getSuggestionFeedbackId('entry_123', 'lunch', '2026-12-12'));
  assert.notEqual(first, getSuggestionFeedbackId('entry_123', 'breakfast', '2026-12-13'));
  assert.match(first, /^feedback_[a-z0-9]+$/);
});

test('feedback calibration adjusts frequent suggestions only after three matching historical votes', () => {
  const itemKey = getSuggestionFeedbackItemKey('food', 'Pain complet');
  const suggestions = [{
    id: 'history_1', name: 'Pain complet', category: 'food' as const, unitLabel: 'tranche',
    defaultWeightPerUnit: 35, kcalPer100: 247, usageCount: 4, activeDays: 4, recentDays: 4,
    weekdayDays: 2, isContextual: true, historyScope: 'meal' as const, predictionScore: 60,
    predictionLevel: 'moderate' as const, predictionReason: 'Récurrence récente',
    basePredictionScore: 60, feedbackCount: 0, feedbackRelevantCount: 0, feedbackRelevanceRate: null,
    feedbackAdjustment: 0, feedbackCalibrationStatus: 'building' as const,
    suggestedQuantity: 2, weightMode: 'auto' as const, manualWeight: 70,
    lastUsedDateKey: '2026-12-10', lastUsedTimeStr: '08:00',
  }];
  const makeVote = (id: string, date: string, vote: 'relevant' | 'irrelevant', mealMoment: 'breakfast' | 'lunch' = 'breakfast') => ({
    id, itemKey, itemName: 'Pain complet', category: 'food' as const, mealMoment,
    referenceDateKey: date, predictionScore: 60, predictionLevel: 'moderate' as const, vote,
  });

  const early = applySuggestionFeedbackCalibration(
    suggestions,
    [makeVote('v1', '2026-12-09', 'relevant'), makeVote('v2', '2026-12-08', 'relevant')],
    'breakfast',
    '2026-12-12'
  );
  assert.equal(early[0].predictionScore, 60, 'Two votes must not calibrate the score.');
  assert.equal(early[0].feedbackCalibrationStatus, 'building');

  const positive = applySuggestionFeedbackCalibration(suggestions, [
    makeVote('v1', '2026-12-09', 'relevant'),
    makeVote('v2', '2026-12-08', 'relevant'),
    makeVote('v3', '2026-12-07', 'relevant'),
  ], 'breakfast', '2026-12-12');
  assert.equal(positive[0].predictionScore, 70);
  assert.equal(positive[0].feedbackAdjustment, 10);
  assert.equal(positive[0].feedbackRelevanceRate, 100);
  assert.equal(positive[0].feedbackCalibrationStatus, 'positive');

  const negative = applySuggestionFeedbackCalibration(suggestions, [
    makeVote('v1', '2026-12-09', 'irrelevant'),
    makeVote('v2', '2026-12-08', 'irrelevant'),
    makeVote('v3', '2026-12-07', 'irrelevant'),
  ], 'breakfast', '2026-12-12');
  assert.equal(negative[0].predictionScore, 48);
  assert.equal(negative[0].feedbackAdjustment, -12);
  assert.equal(negative[0].feedbackCalibrationStatus, 'to-review');
});

test('feedback calibration excludes same-day, future, stale and other-meal votes', () => {
  const itemKey = getSuggestionFeedbackItemKey('food', 'Pain complet');
  const suggestion = {
    id: 'history_1', name: 'Pain complet', category: 'food' as const, unitLabel: 'tranche',
    defaultWeightPerUnit: 35, kcalPer100: 247, usageCount: 4, activeDays: 4, recentDays: 4,
    weekdayDays: 2, isContextual: true, historyScope: 'meal' as const, predictionScore: 60,
    predictionLevel: 'moderate' as const, predictionReason: 'Récurrence récente',
    basePredictionScore: 60, feedbackCount: 0, feedbackRelevantCount: 0, feedbackRelevanceRate: null,
    feedbackAdjustment: 0, feedbackCalibrationStatus: 'building' as const,
    suggestedQuantity: 2, weightMode: 'auto' as const, manualWeight: 70,
    lastUsedDateKey: '2026-12-10', lastUsedTimeStr: '08:00',
  };
  const makeVote = (id: string, date: string, vote: 'relevant' | 'irrelevant', mealMoment: 'breakfast' | 'lunch' = 'breakfast') => ({
    id, itemKey, itemName: 'Pain complet', category: 'food' as const, mealMoment,
    referenceDateKey: date, predictionScore: 60, predictionLevel: 'moderate' as const, vote,
  });
  const result = applySuggestionFeedbackCalibration([suggestion], [
    makeVote('today', '2026-12-12', 'irrelevant'),
    makeVote('future', '2026-12-13', 'irrelevant'),
    makeVote('old', '2026-01-01', 'irrelevant'),
    makeVote('other-meal', '2026-12-11', 'irrelevant', 'lunch'),
  ], 'breakfast', '2026-12-12');
  assert.equal(result[0].feedbackCount, 0);
  assert.equal(result[0].predictionScore, 60);
});

test('recent suggestions preserve recency order after feedback calibration', () => {
  const makeSuggestion = (id: string, name: string, score: number) => ({
    id, name, category: 'food' as const, unitLabel: 'portion', defaultWeightPerUnit: 100,
    kcalPer100: 100, usageCount: 1, activeDays: 1, recentDays: 1, weekdayDays: 0,
    isContextual: true, historyScope: 'meal' as const, predictionScore: score,
    predictionLevel: 'moderate' as const, predictionReason: 'Récente',
    basePredictionScore: score, feedbackCount: 0, feedbackRelevantCount: 0, feedbackRelevanceRate: null,
    feedbackAdjustment: 0, feedbackCalibrationStatus: 'building' as const,
    suggestedQuantity: 1, weightMode: 'auto' as const, manualWeight: 100,
    lastUsedDateKey: id === 'newer' ? '2026-12-11' : '2026-12-10', lastUsedTimeStr: '08:00',
  });
  const items = [makeSuggestion('newer', 'Pomme', 50), makeSuggestion('older', 'Pain', 70)];
  const votes = Array.from({ length: 3 }, (_, index) => ({
    id: 'vote_' + index, itemKey: getSuggestionFeedbackItemKey('food', 'Pain'),
    itemName: 'Pain', category: 'food' as const, mealMoment: 'breakfast' as const,
    referenceDateKey: ['2026-12-09', '2026-12-08', '2026-12-07'][index], predictionScore: 70,
    predictionLevel: 'moderate' as const, vote: 'relevant' as const,
  }));
  const result = applySuggestionFeedbackCalibration(items, votes, 'breakfast', '2026-12-12', 'recent');
  assert.deepEqual(result.map((item) => item.id), ['newer', 'older']);
});

test('frequent suggestions are re-ranked when a well-sampled prediction receives negative feedback', () => {
  const makeSuggestion = (id: string, name: string, score: number) => ({
    id, name, category: 'food' as const, unitLabel: 'portion', defaultWeightPerUnit: 100,
    kcalPer100: 100, usageCount: 2, activeDays: 2, recentDays: 2, weekdayDays: 0,
    isContextual: true, historyScope: 'meal' as const, predictionScore: score,
    predictionLevel: 'moderate' as const, predictionReason: 'Habitude récente',
    basePredictionScore: score, feedbackCount: 0, feedbackRelevantCount: 0, feedbackRelevanceRate: null,
    feedbackAdjustment: 0, feedbackCalibrationStatus: 'building' as const,
    suggestedQuantity: 1, weightMode: 'auto' as const, manualWeight: 100,
    lastUsedDateKey: '2026-12-10', lastUsedTimeStr: '08:00',
  });
  const breadKey = getSuggestionFeedbackItemKey('food', 'Pain complet');
  const votes = ['2026-12-09', '2026-12-08', '2026-12-07'].map((date, index) => ({
    id: 'bread_vote_' + index, itemKey: breadKey, itemName: 'Pain complet',
    category: 'food' as const, mealMoment: 'breakfast' as const, referenceDateKey: date,
    predictionScore: 80, predictionLevel: 'strong' as const, vote: 'irrelevant' as const,
  }));

  const ranked = applySuggestionFeedbackCalibration([
    makeSuggestion('bread', 'Pain complet', 80),
    makeSuggestion('apple', 'Pomme', 75),
  ], votes, 'breakfast', '2026-12-12', 'frequent');

  assert.deepEqual(ranked.map((item) => item.name), ['Pomme', 'Pain complet']);
  assert.equal(ranked[1].predictionScore, 68);
  assert.equal(ranked[0].feedbackCount, 0);
});


test('meal routines reuse recent real multi-item meals and count repeated day patterns', () => {
  const makeEntry = (
    id: string,
    name: string,
    dateKey: string,
    timeStr: string,
    mealMoment: 'breakfast' | 'lunch' = 'breakfast',
    category: 'food' | 'drink' = 'food',
    totalCalories = 100
  ) => ({
    id, name, category, mealMoment, dateKey, timeStr,
    quantity: 1, unitLabel: category === 'drink' ? 'tasse' : 'portion',
    unitWeight: 100, weightMode: 'auto' as const, totalWeight: 100,
    kcalPer100: 100, totalCalories,
  });

  const entries = [
    makeEntry('old-bread', 'Pain complet', '2026-12-05', '08:10'),
    makeEntry('old-coffee', 'Café', '2026-12-05', '08:00', 'breakfast', 'drink', 2),
    makeEntry('new-bread', 'Pain complet', '2026-12-10', '08:15', 'breakfast', 'food', 110),
    makeEntry('new-coffee', 'Café', '2026-12-10', '08:00', 'breakfast', 'drink', 3),
    makeEntry('single-snack', 'Pomme', '2026-12-11', '16:00', 'lunch'),
    makeEntry('seed_bread', 'Pain complet', '2026-12-12', '08:00'),
    makeEntry('seed_coffee', 'Café', '2026-12-12', '08:05', 'breakfast', 'drink'),
    makeEntry('selected-bread', 'Pain complet', '2026-12-13', '08:00'),
    makeEntry('selected-coffee', 'Café', '2026-12-13', '08:05', 'breakfast', 'drink'),
    makeEntry('future-bread', 'Pain complet', '2026-12-14', '08:00'),
    makeEntry('future-coffee', 'Café', '2026-12-14', '08:05', 'breakfast', 'drink'),
    makeEntry('stale-bread', 'Pain complet', '2026-09-14', '08:00'),
    makeEntry('stale-coffee', 'Café', '2026-09-14', '08:05', 'breakfast', 'drink'),
  ];

  const routines = buildMealRoutines(entries, '2026-12-13');
  assert.equal(routines.length, 1, 'Only the recent, real multi-item breakfast pattern should be offered.');
  assert.equal(routines[0].sourceDateKey, '2026-12-10', 'The most recent matching meal should provide the reusable quantities.');
  assert.equal(routines[0].occurrenceCount, 2, 'Repeated compositions should count distinct days, not individual rows.');
  assert.deepEqual(routines[0].entries.map((entry) => entry.name), ['Café', 'Pain complet'],
    'Items should retain chronological order from the latest matching meal.');
  assert.deepEqual(routines[0].entries.map((entry) => entry.timeStr), ['08:00', '08:15'],
    'Reusable meal items should keep their original relative times.');
  assert.equal(routines[0].totalCalories, 113);
});

test('meal routines keep the same composition separate for different meal moments', () => {
  const create = (id: string, moment: 'breakfast' | 'dinner') => ({
    id, name: id.endsWith('1') ? 'Soupe' : 'Pain', category: 'food' as const,
    mealMoment: moment, dateKey: '2026-12-10', timeStr: id.endsWith('1') ? '19:00' : '19:10',
    quantity: 1, unitLabel: 'portion', unitWeight: 100, weightMode: 'auto' as const,
    totalWeight: 100, kcalPer100: 100, totalCalories: 100,
  });
  const routines = buildMealRoutines([
    create('breakfast1', 'breakfast'),
    create('breakfast2', 'breakfast'),
    create('dinner1', 'dinner'),
    create('dinner2', 'dinner'),
  ], '2026-12-13');
  assert.equal(routines.length, 2);
  assert.deepEqual(new Set(routines.map((routine) => routine.mealMoment)), new Set(['breakfast', 'dinner']));
});


test('personal meal routines validate weekly schedules and nutrition values', () => {
  const valid = {
    id: 'routine_breakfast',
    name: 'Petit-déjeuner de semaine',
    mealMoment: 'breakfast' as const,
    daysOfWeek: [1, 2, 3, 4, 5],
    timeStr: '07:45',
    enabled: true,
    items: [{
      id: 'routine_item_pomme',
      catalogItemId: 'cat_pomme',
      name: 'Pomme',
      category: 'food' as const,
      quantity: 2,
      unitLabel: 'pièce',
      unitWeight: 150,
      weightMode: 'auto' as const,
      manualWeight: null,
      kcalPer100: 52,
    }],
  };
  assert.equal(validatePersonalMealRoutine(valid), null);
  assert.notEqual(validatePersonalMealRoutine({ ...valid, daysOfWeek: [] }), null);
  assert.notEqual(validatePersonalMealRoutine({ ...valid, daysOfWeek: [1, 1] }), null);
  assert.notEqual(validatePersonalMealRoutine({ ...valid, timeStr: '25:80' }), null);
  assert.notEqual(validatePersonalMealRoutine({ ...valid, name: ' '.repeat(2) }), null);
  assert.notEqual(validatePersonalMealRoutine({ ...valid, items: [{ ...valid.items[0], quantity: -2 }] }), null);
  assert.notEqual(validatePersonalMealRoutine({
    ...valid,
    items: [{ ...valid.items[0], weightMode: 'manual' as const, manualWeight: null }],
  }), null);
});

test('personal meal routine conversion preserves planned moment, date, time and computed nutrition', () => {
  const apple = createPersonalRoutineItem({
    id: 'cat_pomme',
    name: 'Pomme',
    category: 'food',
    unitLabel: 'pièce',
    defaultWeightPerUnit: 150,
    kcalPer100: 52,
  });
  const coffee = {
    id: 'routine_item_cafe',
    catalogItemId: 'cat_cafe',
    name: 'Café',
    category: 'drink' as const,
    quantity: 1,
    unitLabel: 'tasse',
    unitWeight: 200,
    weightMode: 'manual' as const,
    manualWeight: 250,
    kcalPer100: 1,
  };
  const routine = {
    id: 'routine_breakfast',
    name: 'Petit-déjeuner',
    mealMoment: 'breakfast' as const,
    daysOfWeek: [1, 3, 5],
    timeStr: '07:30',
    enabled: true,
    items: [{ ...apple, quantity: 2 }, coffee],
  };
  const payloads = buildPersonalRoutineEntryPayloads(routine, '2026-12-16');
  assert.equal(payloads.length, 2);
  assert.equal(payloads[0].dateKey, '2026-12-16');
  assert.equal(payloads[0].timeStr, '07:30');
  assert.equal(payloads[0].mealMoment, 'breakfast');
  assert.equal(payloads[0].totalWeight, 300);
  assert.equal(payloads[0].totalCalories, 156);
  assert.equal(payloads[1].totalWeight, 250);
  assert.equal(payloads[1].totalCalories, 3);
});


test('daily journal aggregates macro nutrients by consumed weight and keeps unknown values unknown', () => {
  const summary = summarizeDay([
    {
      id: 'macro-known', name: 'Produit OCR', category: 'food', mealMoment: 'lunch',
      dateKey: '2026-12-20', timeStr: '12:00', quantity: 1, unitLabel: 'portion',
      unitWeight: 150, weightMode: 'manual', totalWeight: 150, kcalPer100: 200,
      totalCalories: 300, macronutrientsPer100: {
        proteins: 10, carbohydrates: 20, fat: 5, saturatedFat: 2, sugars: 4, fiber: 3, salt: 0.5,
      },
    },
    {
      id: 'macro-unknown', name: 'Produit sans données', category: 'food', mealMoment: 'lunch',
      dateKey: '2026-12-20', timeStr: '12:05', quantity: 1, unitLabel: 'portion',
      unitWeight: 100, weightMode: 'manual', totalWeight: 100, kcalPer100: 100,
      totalCalories: 100,
    },
  ], '2026-12-20');
  assert.equal(summary.macronutrients.proteins.amount, 15);
  assert.equal(summary.macronutrients.carbohydrates.amount, 30);
  assert.equal(summary.macronutrients.fat.amount, 7.5);
  assert.equal(summary.macronutrients.salt.amount, 0.75);
  assert.equal(summary.macronutrients.proteins.knownEntries, 1);
  assert.equal(summary.macronutrients.proteins.totalEntries, 2);
});
