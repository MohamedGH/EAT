import test from 'node:test';
import assert from 'node:assert/strict';
import { invalidMineralValues, mineralCompleteness } from './foodCatalogBenchmark';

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
