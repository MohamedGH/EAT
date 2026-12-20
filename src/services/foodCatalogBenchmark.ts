export type BenchmarkSource = 'openfoodfacts' | 'usda';
export type SourceStatus = 'found' | 'not_found' | 'error' | 'skipped_quota';
export interface NutrientSnapshot { energy?: number; proteins?: number; carbohydrates?: number; fat?: number; sugars?: number; fiber?: number; salt?: number; calcium?: number; magnesium?: number; potassium?: number; sodium?: number; phosphorus?: number; iron?: number; zinc?: number; copper?: number; manganese?: number; iodine?: number; selenium?: number; }
export interface SourceSnapshot { status: SourceStatus; name?: string; nutrients?: NutrientSnapshot; error?: string; }
export interface BenchmarkResult { ean: string; expectedName: string; category: string; openfoodfacts: SourceSnapshot; usda: SourceSnapshot; ciqualCandidate?: { name: string; score: number; code: string; nutrients?: NutrientSnapshot } | null; }
export function isValidGtin(value: string): boolean {
  if (!/^\d{8,14}$/.test(value)) return false;
  const digits = [...value].map(Number); const check = digits.pop()!;
  const sum = digits.reduce((total, digit, index) => total + digit * ((digits.length - index) % 2 === 0 ? 1 : 3), 0);
  return (10 - sum % 10) % 10 === check;
}
export function nutrientCompleteness(nutrients?: NutrientSnapshot): number {
  if (!nutrients) return 0;
  return [nutrients.energy, nutrients.proteins, nutrients.carbohydrates, nutrients.fat, nutrients.sugars, nutrients.fiber, nutrients.salt].filter(value => typeof value === 'number' && Number.isFinite(value)).length;
}
const STOP = new Set(['de','du','des','la','le','les','et','au','aux','a','en','pour','bio','g','kg','ml','cl','l','x1','x2','x4','x6','100','125','180','200','250','330','350','375','380','400','450','470','500','580','730','750','850']);
export function normalizedTokens(value: string): string[] {
  return [...new Set(value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').split(' ').filter(token => token.length > 1 && !STOP.has(token)))];
}
export function ciqualCandidateScore(productName: string, ciqualName: string): number {
  const product = normalizedTokens(productName); const candidate = normalizedTokens(ciqualName);
  if (!product.length || !candidate.length) return 0;
  const overlap = product.filter(token => candidate.includes(token)).length;
  return overlap / Math.max(product.length, candidate.length);
}
export function summarizeBenchmark(results: BenchmarkResult[]) {
  const count = results.length;
  const countStatus = (source: BenchmarkSource, status: SourceStatus) => results.filter(row => row[source].status === status).length;
  const exactUnion = results.filter(row => row.openfoodfacts.status === 'found' || row.usda.status === 'found').length;
  const withEnergy = results.filter(row => [row.openfoodfacts, row.usda].some(source => source.status === 'found' && typeof source.nutrients?.energy === 'number')).length;
  const nutrientFields = results.flatMap(row => [row.openfoodfacts, row.usda].filter(source => source.status === 'found').map(source => nutrientCompleteness(source.nutrients)));
  return {
    tested: count,
    openfoodfacts: { found: countStatus('openfoodfacts','found'), notFound: countStatus('openfoodfacts','not_found'), errors: countStatus('openfoodfacts','error') },
    usda: { found: countStatus('usda','found'), notFound: countStatus('usda','not_found'), errors: countStatus('usda','error'), skippedQuota: countStatus('usda','skipped_quota') },
    combinedExact: exactUnion,
    combinedExactRate: count ? exactUnion / count : 0,
    withEnergy,
    withEnergyRate: count ? withEnergy / count : 0,
    averageNutrientsPerFoundRecord: nutrientFields.length ? nutrientFields.reduce((a,b)=>a+b,0)/nutrientFields.length : 0,
    ciqualGenericCandidates: results.filter(row => (row.ciqualCandidate?.score ?? 0) >= 0.35).length,
  };
}

export const MINERAL_KEYS = [
  'calcium','magnesium','potassium','sodium','phosphorus','iron','zinc',
  'copper','manganese','iodine','selenium',
] as const;
export type MineralKey = typeof MINERAL_KEYS[number];
const MAX_REASONABLE_PER_100G: Record<MineralKey, number> = {
  calcium: 20000, magnesium: 5000, potassium: 20000, sodium: 40000,
  phosphorus: 10000, iron: 1000, zinc: 1000, copper: 100,
  manganese: 100, iodine: 100000, selenium: 10000,
};
export function mineralCompleteness(nutrients?: NutrientSnapshot): number {
  if (!nutrients) return 0;
  return MINERAL_KEYS.filter(key => typeof nutrients[key] === 'number' && Number.isFinite(nutrients[key])).length;
}
export function invalidMineralValues(nutrients?: NutrientSnapshot): MineralKey[] {
  if (!nutrients) return [];
  return MINERAL_KEYS.filter(key => {
    const value = nutrients[key];
    return typeof value === 'number' && (!Number.isFinite(value) || value < 0 || value > MAX_REASONABLE_PER_100G[key]);
  });
}
