import test from 'node:test';
import assert from 'node:assert/strict';
import { findFoodByBarcode, searchFoodProducts, resetCiqualCacheForTests, type CiqualRow } from '../services/foodCatalog';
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
 const fetcher=async(input:RequestInfo|URL)=>String(input).includes('openfoodfacts.org')?response({products:[{code:'1',product_name:'Pomme emballée'}]}):response({foods:[{gtinUpc:'2',description:'Apple branded',foodNutrients:[{nutrientNumber:'1008',value:51}]}]});
 const products=await searchFoodProducts('pomme',{fetcher,ciqualRows,now});
 assert.deepEqual(products.map(p=>p.nutritionSource),['openfoodfacts','usda','ciqual']);assert.equal(products[2].nutriments?.['energy-kcal_100g'],52);assert.equal(products[2].confidence,'official_reference');
});
test('source outage is tolerated and missing nutrients remain undefined',async()=>{
 resetCiqualCacheForTests();const products=await searchFoodProducts('pomme',{fetcher:async()=>{throw new Error('offline');},ciqualRows:[{alim_code:'1',alim_nom_fr:'Pomme',energie_kcal_100g:52}],now});
 assert.equal(products.length,1);assert.equal(products[0].nutriments?.proteins_100g,undefined);
});
test('invalid barcode is rejected before network calls',async()=>{
 let calls=0;await assert.rejects(()=>findFoodByBarcode('12',{fetcher:async()=>{calls++;return response({});}}),/invalide/i);assert.equal(calls,0);
});
