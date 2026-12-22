import test from 'node:test';
import assert from 'node:assert/strict';
import { findFoodByBarcode, searchFoodProducts, resetCiqualCacheForTests, isValidGtin, extractGtinFromText, type CiqualRow } from '../services/foodCatalog';
const response=(data:unknown)=>new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
const now=()=>new Date('2026-12-20T10:00:00.000Z');
test('barcode uses OFF first and attaches source and timestamp',async()=>{
 const fetcher=async(input:RequestInfo|URL)=>String(input).includes('openfoodfacts.org')?response({status:1,product:{code:'3057640257773',product_name:'Volvic',nutriments:{'energy-kcal_100g':0}}}):response({foods:[]});
 const p=await findFoodByBarcode('3057640257773',{fetcher,now});
 assert.equal(p.product_name,'Volvic');assert.equal(p.nutritionSource,'openfoodfacts');assert.equal(p.retrievedAt,'2026-12-20T10:00:00.000Z');assert.equal(p.nutriments?.['energy-kcal_100g'],0);
});
test('barcode falls back to exact USDA GTIN and converts sodium to salt',async()=>{
 const fetcher=async(input:RequestInfo|URL)=>String(input).includes('openfoodfacts.org')?response({status:0}):response({foods:[{gtinUpc:'3057640257773',description:'Mineral water',foodNutrients:[{nutrientNumber:'1008',value:0},{nutrientNumber:'1093',value:2}]}]});
 const p=await findFoodByBarcode('3057640257773',{fetcher,now});assert.equal(p.nutritionSource,'usda');assert.equal(p.nutriments?.salt_100g,0.005);
});
test('name search merges all three catalogues and labels CIQUAL provenance',async()=>{
 resetCiqualCacheForTests();const ciqualRows:CiqualRow[]=[{alim_code:'123',alim_nom_fr:'Pomme, crue',energie_kcal_100g:52}];
 const fetcher=async(input:RequestInfo|URL)=>String(input).includes('openfoodfacts.org')?response({products:[{code:'1',product_name:'Pomme emballée'}]}):response({foods:[{gtinUpc:'2',description:'Pomme branded',foodNutrients:[{nutrientNumber:'1008',value:51}]}]});
 const products=await searchFoodProducts('pomme',{fetcher,ciqualRows,now});
 assert.deepEqual(products.map(p=>p.nutritionSource),['openfoodfacts','usda','ciqual']);assert.equal(products[2].nutriments?.['energy-kcal_100g'],52);assert.equal(products[2].confidence,'official_reference');
});
test('USDA mineral nutrient identifiers are mapped with consistent mg and µg units',async()=>{
 const fetcher=async(input:RequestInfo|URL)=>String(input).includes('openfoodfacts.org')?response({status:0}):response({foods:[{description:'Mineral sample',foodNutrients:[
  {nutrientNumber:'1087',value:120},{nutrientNumber:'1090',value:30},{nutrientNumber:'1092',value:250},
  {nutrientNumber:'1093',value:80},{nutrientNumber:'1091',value:90},{nutrientNumber:'1089',value:1.2},
  {nutrientNumber:'1095',value:0.8},{nutrientNumber:'1098',value:0.1},{nutrientNumber:'1101',value:0.2},
  {nutrientNumber:'1100',value:15},{nutrientNumber:'1103',value:4},
 ]}]});
 const p=await searchFoodProducts('Mineral sample',{fetcher,ciqualRows:[],now});
 const n=p.find(item=>item.nutritionSource==='usda')?.nutriments;
 assert.equal(n?.calcium_100g,120);assert.equal(n?.magnesium_100g,30);
 assert.equal(n?.sodium_100g,80);assert.equal(n?.iron_100g,1.2);
 assert.equal(n?.iodine_100g,15);assert.equal(n?.selenium_100g,4);
});
test('CIQUAL mineral fields are normalized for daily calculation',async()=>{
 resetCiqualCacheForTests();
 const rows:CiqualRow[]=[{alim_code:'77',alim_nom_fr:'Aliment riche en minéraux',calcium_mg_100g:145,magnesium_mg_100g:22,potassium_mg_100g:310,sodium_mg_100g:12,phosphorus_mg_100g:95,fer_mg_100g:1.4,zinc_mg_100g:0.7,cuivre_mg_100g:0.12,manganese_mg_100g:0.3,iode_µg_100g:8,selenium_µg_100g:2}];
 const products=await searchFoodProducts('Aliment riche en minéraux',{fetcher:async()=>response({products:[]}),ciqualRows:rows,now});
 const n=products.find(item=>item.nutritionSource==='ciqual')?.nutriments;
 assert.equal(n?.calcium_100g,145);assert.equal(n?.magnesium_100g,22);
 assert.equal(n?.iodine_100g,8);assert.equal(n?.selenium_100g,2);
});
test('name search ranks exact product and brand matches ahead of loose token matches',async()=>{
 resetCiqualCacheForTests();
 const fetcher=async(input:RequestInfo|URL)=>String(input).includes('openfoodfacts.org')
  ?response({products:[
   {code:'1',product_name:'Yaourt nature sucré',brands:'Marque A'},
   {code:'2',product_name:'Yaourt nature',brands:'Danone',nutriments:{'energy-kcal_100g':60}},
   {code:'3',product_name:'Dessert lacté à la vanille',brands:'Yaourt'},
  ]})
  :response({foods:[]});
 const products=await searchFoodProducts('yaourt nature',{fetcher,ciqualRows:[],now});
 assert.equal(products[0].code,'2');
 assert.equal(products[1].code,'1');
 assert.equal(products.some(product=>product.code==='3'),false);
});
test('name search ignores unrelated results and supports reordered multiword queries',async()=>{
 resetCiqualCacheForTests();
 const fetcher=async(input:RequestInfo|URL)=>String(input).includes('openfoodfacts.org')
  ?response({products:[{code:'1',product_name:'Pomme rouge fraîche'},{code:'2',product_name:'Chocolat noir'}]})
  :response({foods:[]});
 const products=await searchFoodProducts('fraîche pomme',{fetcher,ciqualRows:[],now});
 assert.deepEqual(products.map(product=>product.code),['1']);
});
test('source outage is tolerated and missing nutrients remain undefined',async()=>{
 resetCiqualCacheForTests();const products=await searchFoodProducts('pomme',{fetcher:async()=>{throw new Error('offline');},ciqualRows:[{alim_code:'1',alim_nom_fr:'Pomme',energie_kcal_100g:52}],now});
 assert.equal(products.length,1);assert.equal(products[0].nutriments?.proteins_100g,undefined);
});
test('OCR extracts only checksum-valid GTIN codes despite common character confusions',()=>{assert.equal(isValidGtin('3057640257773'),true);assert.equal(extractGtinFromText('EAN 3057640257773'),'3057640257773');assert.equal(extractGtinFromText('EAN 3057640257774'),null);assert.equal(extractGtinFromText('Référence 12345'),null);});
test('invalid barcode is rejected before network calls',async()=>{
 let calls=0;await assert.rejects(()=>findFoodByBarcode('12',{fetcher:async()=>{calls++;return response({});}}),/invalide/i);assert.equal(calls,0);
});

test('CIQUAL full nutrient profiles are preserved for use by EAT',async()=>{
 resetCiqualCacheForTests();
 const rows:CiqualRow[]=[{
  alim_code:'fru_1',alim_nom_fr:'Kiwi cru',energie_kcal_100g:61,
  nutriments:{'energy-kcal_100g':61,'proteins_100g':1.1},
  nutritionPer100:{vitamine_c:{value:92.7,unit:'mg/100 g'},beta_carotene:{value:52,unit:'µg/100 g'}},
  foodCategory:'fruit',group:'Fruits et légumes',subgroup:'Fruits frais'
 }];
 const products=await searchFoodProducts('Kiwi cru',{fetcher:async()=>response({products:[]}),ciqualRows:rows,now});
 const kiwi=products.find(item=>item.nutritionSource==='ciqual');
 assert.equal(kiwi?.nutriments?.['ciqual_vitamine_c_100g'],92.7);
 assert.equal(kiwi?.nutriments?.['ciqual_beta_carotene_100g'],52);
 assert.equal(kiwi?.categories_tags?.includes('en:fruits'),true);
});
