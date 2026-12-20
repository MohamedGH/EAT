export type FoodSource = 'openfoodfacts' | 'ciqual' | 'usda' | 'manual_label';
export type FoodNutriments = Record<string, number | string | undefined>;
export interface FoodCatalogProduct {
  code?: string; product_name?: string; product_name_fr?: string; brands?: string; quantity?: string;
  image_url?: string; nutriments?: FoodNutriments; ingredients_text?: string; allergens?: string;
  allergens_tags?: string[]; nutriscore_grade?: string; nova_group?: number; categories_tags?: string[];
  nutritionSource: FoodSource; retrievedAt: string; sourceReference: string;
  confidence: 'label' | 'official_reference' | 'community';
}
export interface CiqualRow {
  alim_code: string; alim_nom_fr: string; energie_kcal_100g?: number | null;
  proteines_g_100g?: number | null; glucides_g_100g?: number | null; lipides_g_100g?: number | null;
  sucres_g_100g?: number | null; fibres_g_100g?: number | null; sel_g_100g?: number | null;
  calcium_mg_100g?: number | null; magnesium_mg_100g?: number | null;
  potassium_mg_100g?: number | null; sodium_mg_100g?: number | null;
  phosphorus_mg_100g?: number | null; fer_mg_100g?: number | null;
  zinc_mg_100g?: number | null; cuivre_mg_100g?: number | null;
  manganese_mg_100g?: number | null; iode_µg_100g?: number | null;
  selenium_µg_100g?: number | null;
}
type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
interface Options { fetcher?: Fetcher; ciqualRows?: CiqualRow[]; now?: () => Date; }
const OFF_FIELDS = 'code,product_name,product_name_fr,brands,quantity,image_url,nutriments,ingredients_text,allergens,allergens_tags,nutriscore_grade,nova_group,categories_tags';
const USDA_KEY = 'DEMO_KEY';
const CIQUAL_REFERENCE = 'Anses. 2025. Table de composition nutritionnelle des aliments Ciqual 2025. https://doi.org/10.57745/RDMHWY';
const USDA_REFERENCE = 'USDA FoodData Central (CC0 1.0). https://fdc.nal.usda.gov/';
const defaultFetch: Fetcher = (input, init) => fetch(input, init);
let ciqualCache: CiqualRow[] | null = null;
const number = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === '') return undefined;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : undefined;
};
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr-FR').replace(/[^a-z0-9]+/g, ' ').trim();
async function json<T>(url: string, fetcher: Fetcher): Promise<T | null> {
  try { const response = await fetcher(url, { headers: { Accept: 'application/json' } }); return response.ok ? await response.json() as T : null; }
  catch { return null; }
}
function stamp(now: () => Date) { return now().toISOString(); }
function provenance<T extends object>(data: T, source: FoodSource, now: () => Date): T & Pick<FoodCatalogProduct, 'nutritionSource'|'retrievedAt'|'sourceReference'|'confidence'> {
  return { ...data, nutritionSource: source, retrievedAt: stamp(now),
    sourceReference: source === 'ciqual' ? CIQUAL_REFERENCE : source === 'usda' ? USDA_REFERENCE : 'https://world.openfoodfacts.org/',
    confidence: source === 'ciqual' ? 'official_reference' : source === 'usda' ? 'label' : 'community' };
}
function fromOff(raw: Record<string, unknown>, now: () => Date): FoodCatalogProduct | null {
  const name = String(raw.product_name_fr || raw.product_name || '').trim(); if (!name) return null;
  return provenance({
    code: typeof raw.code === 'string' ? raw.code : undefined,
    product_name: typeof raw.product_name === 'string' ? raw.product_name : name,
    product_name_fr: typeof raw.product_name_fr === 'string' ? raw.product_name_fr : undefined,
    brands: typeof raw.brands === 'string' ? raw.brands : undefined,
    quantity: typeof raw.quantity === 'string' ? raw.quantity : undefined,
    image_url: typeof raw.image_url === 'string' ? raw.image_url : undefined,
    nutriments: raw.nutriments && typeof raw.nutriments === 'object' ? raw.nutriments as FoodNutriments : undefined,
    ingredients_text: typeof raw.ingredients_text === 'string' ? raw.ingredients_text : undefined,
    allergens: typeof raw.allergens === 'string' ? raw.allergens : undefined,
    allergens_tags: Array.isArray(raw.allergens_tags) ? raw.allergens_tags as string[] : undefined,
    nutriscore_grade: typeof raw.nutriscore_grade === 'string' ? raw.nutriscore_grade : undefined,
    nova_group: number(raw.nova_group), categories_tags: Array.isArray(raw.categories_tags) ? raw.categories_tags as string[] : undefined,
  }, 'openfoodfacts', now);
}
function fromUsda(raw: Record<string, unknown>, now: () => Date): FoodCatalogProduct | null {
  const name = String(raw.description || '').trim(); if (!name) return null;
  const nutrients = Array.isArray(raw.foodNutrients) ? raw.foodNutrients as Array<Record<string, unknown>> : [];
  const find = (id: string) => number(nutrients.find(n => String(n.nutrientId || n.nutrientNumber || n.number || '') === id)?.value);
  const mapped: FoodNutriments = {};
  const fields: Array<[string, string]> = [
    ['1008','energy-kcal_100g'],['1003','proteins_100g'],['1005','carbohydrates_100g'],
    ['1004','fat_100g'],['2000','sugars_100g'],['1079','fiber_100g'],
    ['1087','calcium_100g'],['1090','magnesium_100g'],['1092','potassium_100g'],
    ['1093','sodium_100g'],['1091','phosphorus_100g'],['1089','iron_100g'],
    ['1095','zinc_100g'],['1098','copper_100g'],['1101','manganese_100g'],
    ['1100','iodine_100g'],['1103','selenium_100g'],
  ];
  for (const [id,key] of fields) { const value=find(id); if(value!==undefined) mapped[key]=value; }
  const sodium=find('1093'); if(sodium!==undefined) mapped.salt_100g=sodium*2.5/1000;
  const gtin=String(raw.gtinUpc||'').replace(/\D/g,'');
  return provenance({ code:gtin||undefined, product_name:name, product_name_fr:name,
    brands:typeof raw.brandOwner==='string'?raw.brandOwner:undefined, nutriments:mapped, categories_tags:[] }, 'usda', now);
}
function fromCiqual(row: CiqualRow, now: () => Date): FoodCatalogProduct {
  const nutriments: FoodNutriments = {};
  const fields: Array<[keyof CiqualRow,string]> = [
    ['energie_kcal_100g','energy-kcal_100g'],['proteines_g_100g','proteins_100g'],
    ['glucides_g_100g','carbohydrates_100g'],['lipides_g_100g','fat_100g'],
    ['sucres_g_100g','sugars_100g'],['fibres_g_100g','fiber_100g'],['sel_g_100g','salt_100g'],
    ['calcium_mg_100g','calcium_100g'],['magnesium_mg_100g','magnesium_100g'],
    ['potassium_mg_100g','potassium_100g'],['sodium_mg_100g','sodium_100g'],
    ['phosphorus_mg_100g','phosphorus_100g'],['fer_mg_100g','iron_100g'],
    ['zinc_mg_100g','zinc_100g'],['cuivre_mg_100g','copper_100g'],
    ['manganese_mg_100g','manganese_100g'],['iode_µg_100g','iodine_100g'],
    ['selenium_µg_100g','selenium_100g']];
  for(const [from,to] of fields){const value=number(row[from]);if(value!==undefined)nutriments[to]=value;}
  return provenance({code:row.alim_code,product_name:row.alim_nom_fr,product_name_fr:row.alim_nom_fr,nutriments,categories_tags:[]},'ciqual',now);
}
async function loadCiqual(fetcher: Fetcher, supplied?: CiqualRow[]): Promise<CiqualRow[]> {
  if(supplied)return supplied; if(ciqualCache)return ciqualCache;
  const data=await json<{products?:CiqualRow[]}|CiqualRow[]>('/data/ciqual-2025.json',fetcher);
  ciqualCache=Array.isArray(data)?data:(data?.products||[]); return ciqualCache;
}
export async function findFoodByBarcode(code: string, options: Options = {}): Promise<FoodCatalogProduct> {
  const clean=code.replace(/\D/g,''); if(![8,12,13,14].includes(clean.length))throw new Error('Code-barres invalide.');
  const fetcher=options.fetcher||defaultFetch, now=options.now||(()=>new Date());
  const offUrl=`https://world.openfoodfacts.org/api/v3/product/${encodeURIComponent(clean)}.json?fields=${OFF_FIELDS}`;
  const usdaUrl=`https://api.nal.usda.gov/fdc/v1/foods/search?query=${encodeURIComponent(clean)}&dataType=Branded&pageSize=10&api_key=${USDA_KEY}`;
  const [off,usda]=await Promise.all([
    json<{status?:number|string;product?:Record<string,unknown>}>(offUrl,fetcher),
    json<{foods?:Array<Record<string,unknown>>}>(usdaUrl,fetcher)]);
  if(off?.product&&(off.status===1||off.status==='success'||off.status==='success_with_errors')){const found=fromOff(off.product,now);if(found)return found;}
  const exact=(usda?.foods||[]).find(food=>String(food.gtinUpc||'').replace(/\D/g,'')===clean);
  const found=exact?fromUsda(exact,now):null;if(found)return found;
  throw new Error('Produit introuvable dans Open Food Facts et USDA. Essayez la recherche par nom ou la photo de l’emballage.');
}
export async function searchFoodProducts(query: string, options: Options = {}): Promise<FoodCatalogProduct[]> {
  const term=query.trim();if(term.length<2)return [];
  const fetcher=options.fetcher||defaultFetch,now=options.now||(()=>new Date());
  const offParams=new URLSearchParams({search_terms:term,fields:OFF_FIELDS,page_size:'8',json:'1'});
  const usdaParams=new URLSearchParams({query:term,dataType:'Branded,Foundation,SR Legacy',pageSize:'8',api_key:USDA_KEY});
  const [off,usda,ciqual]=await Promise.all([
    json<{products?:Array<Record<string,unknown>>}>(`https://world.openfoodfacts.org/cgi/search.pl?${offParams}`,fetcher),
    json<{foods?:Array<Record<string,unknown>>}>(`https://api.nal.usda.gov/fdc/v1/foods/search?${usdaParams}`,fetcher),
    loadCiqual(fetcher,options.ciqualRows)]);
  const results:FoodCatalogProduct[]=[];
  for(const raw of off?.products||[]){const item=fromOff(raw,now);if(item)results.push(item);}
  for(const raw of usda?.foods||[]){const item=fromUsda(raw,now);if(item)results.push(item);}
  const needle=normalize(term);
  const tokens=needle.split(/\\s+/).filter(token=>token.length>1);
  const score=(item:FoodCatalogProduct):number=>{
    const name=normalize(item.product_name_fr||item.product_name||'');
    const brand=normalize(item.brands||'');
    const full=normalize(`${name} ${brand}`);
    if(!name)return 0;
    let points=0;
    if(name===needle)points+=120;
    else if(name.startsWith(needle))points+=90;
    else if(name.includes(needle))points+=70;
    if(brand===needle)points+=65;
    else if(brand.includes(needle))points+=35;
    const matched=tokens.filter(token=>full.split(' ').some(word=>word===token||word.startsWith(token))).length;
    points+=tokens.length?matched/tokens.length*55:0;
    if(tokens.length>1&&matched===tokens.length)points+=20;
    if(item.nutritionSource==='openfoodfacts'&&item.image_url)points+=3;
    if(item.nutriments&&Object.keys(item.nutriments).length>=5)points+=2;
    return points;
  };
  const ciqualMatches=ciqual.map(row=>({row,points:(()=>{
    const name=normalize(row.alim_nom_fr);
    if(name===needle)return 120;
    if(name.startsWith(needle))return 90;
    if(name.includes(needle))return 70;
    const words=name.split(' ');
    const matched=tokens.filter(token=>words.some(word=>word===token||word.startsWith(token))).length;
    return tokens.length?matched/tokens.length*55:0;
  })()})).filter(match=>match.points>=35).sort((a,b)=>b.points-a.points).slice(0,8);
  results.push(...ciqualMatches.map(({row})=>fromCiqual(row,now)));
  const seen=new Set<string>();
  return results
    .map((item,index)=>({item,index,points:score(item)}))
    .filter(result=>result.points>=35)
    .sort((a,b)=>b.points-a.points||a.index-b.index)
    .filter(({item})=>{const key=item.code?`ean:${item.code.replace(/^0+(?=\\d)/,'')}`:`${normalize(item.product_name||'')}|${item.nutritionSource}`;if(seen.has(key))return false;seen.add(key);return true;})
    .slice(0,20)
    .map(({item})=>item);
}
export function resetCiqualCacheForTests(){ciqualCache=null;}
