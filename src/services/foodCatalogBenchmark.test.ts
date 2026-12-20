import test from 'node:test';
import assert from 'node:assert/strict';
import { invalidMineralValues, mineralCompleteness } from './foodCatalogBenchmark';
import { summarizeDay } from '../utils/nutrition';

test('mineral completeness counts only explicitly supplied numeric values', () => {
  assert.equal(mineralCompleteness({ calcium: 120, iron: 2, iodine: 18 }), 3);
  assert.equal(mineralCompleteness({ calcium: 0, iron: undefined }), 1);
  assert.equal(mineralCompleteness(undefined), 0);
});

test('mineral plausibility validation rejects negative and implausibly high values', () => {
  assert.deepEqual(invalidMineralValues({
    calcium: 120, iron: 2, iodine: 18, sodium: -1, selenium: 20000,
  }), ['sodium', 'selenium']);
  assert.deepEqual(invalidMineralValues({
    calcium: 20000, magnesium: 5000, potassium: 20000, sodium: 40000,
    phosphorus: 10000, iron: 1000, zinc: 1000, copper: 100,
    manganese: 100, iodine: 100000, selenium: 10000,
  }), []);
});

test('100 food profiles preserve independent mineral values without treating missing data as zero', () => {
  const profiles = Array.from({ length: 100 }, (_, index) => ({
    calcium: index * 2,
    iron: index / 10,
    iodine: index % 4 === 0 ? undefined : index * 3,
  }));
  assert.equal(profiles.length, 100);
  assert.equal(profiles.filter(profile => mineralCompleteness(profile) > 0).length, 100);
  assert.equal(profiles.reduce((sum, profile) => sum + (profile.calcium ?? 0), 0), 9900);
  assert.equal(profiles.filter(profile => profile.iodine !== undefined).length, 75);
});

test('daily mineral aggregation matches an independent weighted calculation for 100 foods', () => {
  const keys = ['calcium','magnesium','potassium','sodium','phosphorus','iron','zinc','copper','manganese','iodine','selenium'] as const;
  const entries = Array.from({ length: 100 }, (_, index) => {
    const weight = 50 + (index % 5) * 25;
    const profile = Object.fromEntries(keys.map((key, nutrientIndex) => [key, (index + 1) * (nutrientIndex + 1) / 10]));
    return {
      id: 'food-' + index, name: 'Aliment courant ' + index, category: 'food' as const,
      mealMoment: 'lunch' as const, dateKey: '2026-12-20', timeStr: '12:00',
      quantity: 1, unitLabel: 'portion', unitWeight: weight, weightMode: 'manual' as const,
      totalWeight: weight, kcalPer100: 100, totalCalories: weight,
      micronutrientsPer100: profile,
    };
  });
  const result = summarizeDay(entries, '2026-12-20');
  for (const [nutrientIndex, key] of keys.entries()) {
    const expected = entries.reduce((sum, entry, index) =>
      sum + ((index + 1) * (nutrientIndex + 1) / 10) * entry.totalWeight / 100, 0);
    assert.ok(Math.abs(result.micronutrients[key].amount - expected) < 1e-8, key + ' weighted total');
    assert.equal(result.micronutrients[key].knownEntries, 100, key + ' coverage');
  }
});
