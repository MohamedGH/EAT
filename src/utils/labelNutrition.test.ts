import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLabelNutrition, updateLabelNutrient } from '../components/ScannerView';

test('OCR label parser reads French nutrition values and minerals per 100 g', () => {
  const parsed = parseLabelNutrition([
    'Valeurs nutritionnelles pour 100 g',
    'Énergie 840 kJ / 201 kcal',
    'Matières grasses 8,5 g',
    'Glucides 12 g',
    'Protéines 9,2 g',
    'Sel 0,7 g',
    'Calcium 120 mg',
    'Magnésium 35 mg',
    'Potassium 240 mg',
    'Phosphore 180 mg',
    'Fer 2,1 mg',
    'Zinc 1,4 mg',
    'Cuivre 0,2 mg',
    'Manganèse 0,3 mg',
    'Iode 45 µg',
    'Sélénium 18 µg',
  ].join('\n'));
  assert.equal(parsed['energy-kcal_100g'], 201);
  assert.equal(parsed.fat_100g, 8.5);
  assert.equal(parsed['calcium_100g'], 120);
  assert.equal(parsed['magnesium_100g'], 35);
  assert.equal(parsed['potassium_100g'], 240);
  assert.equal(parsed['phosphorus_100g'], 180);
  assert.equal(parsed['iron_100g'], 2.1);
  assert.equal(parsed['zinc_100g'], 1.4);
  assert.equal(parsed['copper_100g'], 0.2);
  assert.equal(parsed['manganese_100g'], 0.3);
  assert.equal(parsed['iodine_100g'], 45);
  assert.equal(parsed['selenium_100g'], 18);
  assert.equal(parsed['salt_100g'], 0.7);
});

test('OCR parser does not mistake selenium for salt and preserves unknown minerals', () => {
  const parsed = parseLabelNutrition('Valeurs pour 100 g\nSélénium 18 µg');
  assert.equal(parsed['selenium_100g'], 18);
  assert.equal(parsed['salt_100g'], undefined);
  assert.equal(parsed['calcium_100g'], undefined);
});


test('OCR nutrition corrections accept decimal commas and remove cleared fields', () => {
  const initial = { 'energy-kcal_100g': 201, proteins_100g: 9.2 };
  const corrected = updateLabelNutrient(initial, 'energy-kcal_100g', '198,5');
  assert.equal(corrected['energy-kcal_100g'], 198.5);
  assert.equal(initial['energy-kcal_100g'], 201);
  const cleared = updateLabelNutrient(corrected, 'proteins_100g', '');
  assert.equal(cleared.proteins_100g, undefined);
});

test('OCR nutrition corrections reject negative, non-numeric and implausibly large values', () => {
  const initial = { 'energy-kcal_100g': 201 };
  assert.equal(updateLabelNutrient(initial, 'energy-kcal_100g', '-1')['energy-kcal_100g'], 201);
  assert.equal(updateLabelNutrient(initial, 'energy-kcal_100g', 'abc')['energy-kcal_100g'], 201);
  assert.equal(updateLabelNutrient(initial, 'energy-kcal_100g', '100001')['energy-kcal_100g'], 201);
});
