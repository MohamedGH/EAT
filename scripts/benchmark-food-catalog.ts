import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isValidGtin, ciqualCandidateScore, summarizeBenchmark, mineralCompleteness, invalidMineralValues, type BenchmarkResult, type SourceSnapshot, type NutrientSnapshot } from '../src/services/foodCatalogBenchmark';
const root = process.cwd();
const fixture = JSON.parse(await readFile(resolve(root,'tests/fixtures/france-barcode-benchmark-100.json'),'utf8'));
const products = fixture.products as Array<{ean:string;name:string;category:string}>;
if(products.length!==100 || new Set(products.map(p=>p.ean)).size!==100 || products.some(p=>!isValidGtin(p.ean))) throw new Error('Fixture invalide: 100 EAN uniques et clés de contrôle valides requis.');
const ciqualFile = resolve(root,'public/data/ciqual-2025.json');
let ciqualRows: Array<{alim_code:string;alim_nom_fr:string}> = [];
try { const data=JSON.parse(await readFile(ciqualFile,'utf8')); ciqualRows=Array.isArray(data)?data:(data.products||[]); }
catch { throw new Error('CIQUAL local introuvable. Exécuter d’abord: python scripts/import-ciqual.py'); }
const apiKey=process.env.USDA_API_KEY||'DEMO_KEY';
const usdaLimit=process.env.USDA_API_KEY?100:Number(process.env.USDA_DEMO_MAX_REQUESTS||25);
const pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function getJson(url:string, headers:Record<string,string>={}):Promise<{data:any|null;status:number;error?:string}> {
  for(let attempt=0;attempt<3;attempt++){
    try {
      const response=await fetch(url,{headers});
      if(response.status===429 || response.status>=500){if(attempt<2){await pause(1500*(attempt+1));continue;}}
      if(!response.ok)return {data:null,status:response.status,error:`HTTP ${response.status}`};
      return {data:await response.json(),status:response.status};
    } catch(error) { if(attempt===2)return {data:null,status:0,error:error instanceof Error?error.message:'Network error'}; await pause(1000*(attempt+1)); }
  }
  return {data:null,status:0,error:'Request failed'};
}
function numeric(value:unknown):number|undefined { const n=typeof value==='number'?value:Number(value);return Number.isFinite(n)?n:undefined; }
function offNutrients(raw:any):NutrientSnapshot {
 const n=raw?.nutriments||{};
 return {energy:numeric(n['energy-kcal_100g']??n['energy-kcal_value']),proteins:numeric(n.proteins_100g),carbohydrates:numeric(n.carbohydrates_100g),fat:numeric(n.fat_100g),sugars:numeric(n.sugars_100g),fiber:numeric(n.fiber_100g),salt:numeric(n.salt_100g),calcium:numeric(n.calcium_100g),magnesium:numeric(n.magnesium_100g),potassium:numeric(n.potassium_100g),sodium:numeric(n.sodium_100g),phosphorus:numeric(n.phosphorus_100g),iron:numeric(n.iron_100g),zinc:numeric(n.zinc_100g),copper:numeric(n.copper_100g),manganese:numeric(n.manganese_100g),iodine:numeric(n.iodine_100g),selenium:numeric(n.selenium_100g)};
}
function usdaNutrients(raw:any):NutrientSnapshot {
 const list=Array.isArray(raw?.foodNutrients)?raw.foodNutrients:[];const value=(id:string)=>numeric(list.find((n:any)=>String(n.nutrientNumber??n.number??'')===id)?.value);
 const sodium=value('1093');return {energy:value('1008'),proteins:value('1003'),carbohydrates:value('1005'),fat:value('1004'),sugars:value('2000'),fiber:value('1079'),salt:sodium===undefined?undefined:sodium*2.5/1000,calcium:value('1087'),magnesium:value('1090'),potassium:value('1092'),sodium,phosphorus:value('1091'),iron:value('1089'),zinc:value('1095'),copper:value('1098'),manganese:value('1101'),iodine:value('1100'),selenium:value('1103')};
}
async function lookupOff(ean:string):Promise<SourceSnapshot>{
 const fields='code,product_name,product_name_fr,brands,nutriments';
 const result=await getJson(`https://world.openfoodfacts.org/api/v3/product/${ean}.json?fields=${fields}`,{'User-Agent':'EAT-catalog-benchmark/1.0 (https://github.com/MohamedGH/EAT)','Accept':'application/json'});
 if(!result.data)return {status:'error',error:result.error};
 const raw=result.data.product;const exact=String(raw?.code||'').replace(/\D/g,'')===ean;
 if(result.data.status!==1||!raw||!exact)return {status:'not_found'};
 return {status:'found',name:String(raw.product_name_fr||raw.product_name||''),nutrients:offNutrients(raw)};
}
async function lookupUsda(ean:string):Promise<SourceSnapshot>{
 const url=`https://api.nal.usda.gov/fdc/v1/foods/search?query=${ean}&dataType=Branded&pageSize=10&api_key=${encodeURIComponent(apiKey)}`;
 const result=await getJson(url,{'Accept':'application/json'});
 if(!result.data)return {status:'error',error:result.error};
 const exact=(result.data.foods||[]).find((food:any)=>String(food.gtinUpc||'').replace(/\D/g,'')===ean);
 return exact?{status:'found',name:String(exact.description||''),nutrients:usdaNutrients(exact)}:{status:'not_found'};
}
function findCiqual(name:string) {
 let best:{name:string;score:number;code:string}|null=null;
 for(const row of ciqualRows){const score=ciqualCandidateScore(name,row.alim_nom_fr);if(!best||score>best.score)best={name:row.alim_nom_fr,score,code:row.alim_code};}
 if(!best||best.score<0.25)return null;
 const row=ciqualRows.find(item=>item.alim_code===best!.code)!;
 const value=(key:string)=>numeric((row as any)[key]);
 return {...best,nutrients:{calcium:value('calcium_mg_100g'),magnesium:value('magnesium_mg_100g'),potassium:value('potassium_mg_100g'),sodium:value('sodium_mg_100g'),phosphorus:value('phosphorus_mg_100g'),iron:value('fer_mg_100g'),zinc:value('zinc_mg_100g'),copper:value('cuivre_mg_100g'),manganese:value('manganese_mg_100g'),iodine:value('iode_µg_100g'),selenium:value('selenium_µg_100g')}};
}
const results:BenchmarkResult[]=[];
for(let i=0;i<products.length;i++){
 const p=products[i];const offPromise=lookupOff(p.ean);
 const usdaPromise=i<usdaLimit?lookupUsda(p.ean):Promise.resolve<SourceSnapshot>({status:'skipped_quota',error:'Clé USDA gratuite absente: quota DEMO_KEY limité pour ce benchmark. Ajouter le secret USDA_API_KEY pour couvrir les 100 EAN.'});
 const [openfoodfacts,usda]=await Promise.all([offPromise,usdaPromise]);
 results.push({ean:p.ean,expectedName:p.name,category:p.category,openfoodfacts,usda,ciqualCandidate:findCiqual(p.name)});
 if((i+1)%10===0)console.log(`Progression: ${i+1}/100`);
 await pause(1100);
}
const summary=summarizeBenchmark(results);
const exactFound=results.flatMap(r=>[r.openfoodfacts,r.usda]).filter(source=>source.status==='found');
const ciqualMatched=results.filter(r=>(r.ciqualCandidate?.score??0)>=0.35&&r.ciqualCandidate?.nutrients);
const mineralRecords=[...exactFound.map(source=>source.nutrients),...ciqualMatched.map(r=>r.ciqualCandidate?.nutrients)];
const recordsWithMinerals=mineralRecords.filter(n=>mineralCompleteness(n)>0).length;
const averageMinerals=mineralRecords.length?mineralRecords.reduce((sum,n)=>sum+mineralCompleteness(n),0)/mineralRecords.length:0;
const invalidValues=mineralRecords.flatMap(n=>invalidMineralValues(n));
const invalidValueCount=invalidValues.length;
const now=new Date();const stamp=now.toISOString().replace(/[:.]/g,'-');const outDir=resolve(root,'artifacts');await mkdir(outDir,{recursive:true});
const jsonPath=resolve(outDir,`catalog-benchmark-${stamp}.json`);const mdPath=resolve(outDir,`catalog-benchmark-${stamp}.md`);
const pct=(n:number)=>`${(n*100).toFixed(1)}%`;
const markdown=[
'# Benchmark des catalogues alimentaires — France',
'',
`Date du test : ${now.toISOString()}`,
`Échantillon : ${products.length} EAN publiés par Carrefour (mars 2026).`,
`Source du jeu de test : ${fixture.metadata.sourceUrl}`,
'',
'## Résultats',
'',
'| Indicateur | Résultat |',
'|---|---:|',
`| Open Food Facts — EAN exacts trouvés | ${summary.openfoodfacts.found}/100 (${pct(summary.openfoodfacts.found/100)}) |`,
`| USDA — EAN exacts trouvés | ${summary.usda.found}/100 (${pct(summary.usda.found/100)}) |`,
`| USDA — EAN non testés (quota) | ${summary.usda.skippedQuota} |`,
`| Au moins une source exacte (OFF ou USDA) | ${summary.combinedExact}/100 (${pct(summary.combinedExactRate)}) |`,
`| Produit avec énergie renseignée dans au moins une source | ${summary.withEnergy}/100 (${pct(summary.withEnergyRate)}) |`,
`| Candidats CIQUAL génériques à vérifier manuellement | ${summary.ciqualGenericCandidates} |`,
`| Moyenne de nutriments renseignés par fiche trouvée (sur 7) | ${summary.averageNutrientsPerFoundRecord.toFixed(2)} |`,
`| Fiches avec au moins un minéral | ${recordsWithMinerals}/${mineralRecords.length} |`,
`| Moyenne de minéraux renseignés par fiche (sur 11) | ${averageMinerals.toFixed(2)} |`,
`| Valeurs minérales hors bornes de plausibilité | ${invalidValueCount} |`,
'',
'## Couverture minérale par catalogue',
'',
'Les 11 minéraux sont contrôlés séparément. Une valeur absente reste inconnue et ne vaut jamais zéro.',
'',
'| Minéral | OFF /100 fiches exactes | USDA /100 fiches exactes | Candidat CIQUAL /100 |',
'|---|---:|---:|---:|',
...([['calcium','Calcium'],['magnesium','Magnésium'],['potassium','Potassium'],['sodium','Sodium'],['phosphorus','Phosphore'],['iron','Fer'],['zinc','Zinc'],['copper','Cuivre'],['manganese','Manganèse'],['iodine','Iode'],['selenium','Sélénium']] as const).map(([key,label]) => { const count=(source:'openfoodfacts'|'usda')=>results.filter(r=>r[source].status==='found'&&typeof (r[source].nutrients as any)?.[key]==='number').length; const ciqual=results.filter(r=>r.ciqualCandidate&&(r.ciqualCandidate.score??0)>=0.35&&typeof (r.ciqualCandidate.nutrients as any)?.[key]==='number').length; return `| ${label} | ${count('openfoodfacts')} | ${count('usda')} | ${ciqual} |`; }),
'',
'## Interprétation',
'',
'- Une reconnaissance OFF/USDA est comptée uniquement si le GTIN retourné correspond exactement à celui testé.',
'- CIQUAL ne contient pas de GTIN : ses résultats sont des candidats génériques par nom, jamais des reconnaissances exactes de produits emballés.',
'- Un produit trouvé sans valeur énergétique est compté comme reconnu, mais pas comme nutritionnellement exploitable pour le calcul des calories.',
'- L’échantillon est issu d’une liste officielle Carrefour datée de mars 2026; il ne représente pas statistiquement toutes les enseignes françaises.',
'- Si la clé USDA_API_KEY n’est pas configurée, seule la limite DEMO_KEY est testée et les autres codes sont explicitement marqués non testés.',
'',
'## Détail des codes non reconnus par les sources exactes',
'',
'| EAN | Produit de référence | Open Food Facts | USDA |',
'|---|---|---|---|',
...results.filter(r=>r.openfoodfacts.status!=='found'||r.usda.status!=='found').map(r=>`| ${r.ean} | ${r.expectedName.replace(/\|/g,'/')} | ${r.openfoodfacts.status} | ${r.usda.status} |`),
'',
'## Fichier de données',
'',
'Le fichier JSON associé contient les réponses brutes normalisées, les erreurs, les valeurs nutritionnelles disponibles et les candidats CIQUAL.'
].join('\n');
const payload={metadata:fixture.metadata,generatedAt:now.toISOString(),usdaKeyMode:process.env.USDA_API_KEY?'free-api-key':'DEMO_KEY-limited',summary,results};
await writeFile(jsonPath,JSON.stringify(payload,null,2));await writeFile(mdPath,markdown);
console.log(JSON.stringify({summary,jsonPath,mdPath},null,2));
