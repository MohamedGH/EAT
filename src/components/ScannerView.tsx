import { useEffect, useRef, useState } from 'react';
import { BookOpen, Camera, Check, ImagePlus, LoaderCircle, Search, ScanLine, X } from 'lucide-react';
import type { CatalogItem } from '../types/nutrition';
import { extractGtinFromText, isValidGtin, findFoodByBarcode, searchFoodProducts, type CatalogDiagnostic, type FoodCatalogProduct } from '../services/foodCatalog';
import { createOcrCanvas } from '../utils/ocrImage';

type Nutriments = Record<string, number | string | undefined>;
type FoodProduct = FoodCatalogProduct;
interface BarcodeDetectorLike {
  detect(source: ImageBitmap | HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}
interface TextDetectorLike {
  detect(source: ImageBitmap): Promise<Array<{ rawValue?: string }>>;
}
type TesseractWorker = { recognize: (image: HTMLCanvasElement) => Promise<{ data: { text?: string } }>; terminate: () => Promise<unknown> };
type TesseractApi = { createWorker: (languages: string, oem?: number, options?: Record<string, unknown>) => Promise<TesseractWorker> };
let tesseractLoad: Promise<TesseractApi> | null = null;
function loadTesseract(): Promise<TesseractApi> {
  const existing = (window as unknown as { Tesseract?: TesseractApi }).Tesseract;
  if (existing) return Promise.resolve(existing);
  if (!tesseractLoad) tesseractLoad = new Promise<TesseractApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@6/dist/tesseract.min.js';
    script.async = true; script.crossOrigin = 'anonymous';
    script.onload = () => { const api = (window as unknown as { Tesseract?: TesseractApi }).Tesseract; api ? resolve(api) : reject(new Error('Le moteur OCR est chargé mais indisponible.')); };
    script.onerror = () => reject(new Error('Impossible de télécharger le moteur OCR. Vérifiez votre connexion puis réessayez.'));
    document.head.appendChild(script);
  }).catch(error => { tesseractLoad = null; throw error; });
  return tesseractLoad;
}
interface ScannerViewProps {
  onAddToJournal: (item: CatalogItem) => void;
  onAddToCatalog: (item: CatalogItem) => Promise<string | null>;
}
const asNumber = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === '') return undefined;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : undefined;
};
const nutrient = (values: Nutriments | undefined, ...keys: string[]) => {
  for (const key of keys) {
    const value = asNumber(values?.[key]);
    if (value !== undefined) return value;
  }
  return undefined;
};
function mapProduct(product: FoodProduct): CatalogItem {
  const kcal = nutrient(product.nutriments, 'energy-kcal_100g', 'energy-kcal_value')
    ?? ((nutrient(product.nutriments, 'energy_100g') ?? 0) / 4.184);
  const mineralFields: Array<[keyof NonNullable<CatalogItem['micronutrientsPer100']>, string]> = [
    ['calcium', 'calcium_100g'], ['magnesium', 'magnesium_100g'],
    ['potassium', 'potassium_100g'], ['sodium', 'sodium_100g'],
    ['phosphorus', 'phosphorus_100g'], ['iron', 'iron_100g'],
    ['zinc', 'zinc_100g'], ['copper', 'copper_100g'],
    ['manganese', 'manganese_100g'], ['iodine', 'iodine_100g'],
    ['selenium', 'selenium_100g'],
  ];
  const micronutrientsPer100 = Object.fromEntries(mineralFields.flatMap(([key, field]) => {
    const value = nutrient(product.nutriments, field);
    return value === undefined ? [] : [[key, value]];
  })) as CatalogItem['micronutrientsPer100'];
  const macroFields: Array<[keyof NonNullable<CatalogItem['macronutrientsPer100']>, string]> = [
    ['proteins', 'proteins_100g'], ['carbohydrates', 'carbohydrates_100g'],
    ['fat', 'fat_100g'], ['saturatedFat', 'saturated-fat_100g'],
    ['sugars', 'sugars_100g'], ['fiber', 'fiber_100g'], ['salt', 'salt_100g'],
  ];
  const macronutrientsPer100 = Object.fromEntries(macroFields.flatMap(([key, field]) => {
    const value = nutrient(product.nutriments, field);
    return value === undefined ? [] : [[key, value]];
  })) as CatalogItem['macronutrientsPer100'];
  const additionalNutrientsPer100 = Object.fromEntries(Object.entries(product.nutriments || {}).flatMap(([key, value]) => {
    if (!key.startsWith('ciqual_')) return [];
    const parsed = asNumber(value);
    return parsed === undefined ? [] : [[key, parsed]];
  }));
  return {
    id: `${product.nutritionSource}_${(product.code || product.product_name || 'product').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100)}`,
    name: [product.product_name_fr || product.product_name, product.brands].filter(Boolean).join(' — ').slice(0, 120) || 'Produit alimentaire',
    category: product.categories_tags?.some((tag) => /beverages|drinks|boissons/i.test(tag)) ? 'drink' : 'food',
    unitLabel: product.categories_tags?.some((tag) => /beverages|drinks|boissons/i.test(tag)) ? 'verre' : 'portion',
    defaultWeightPerUnit: 100,
    kcalPer100: Math.max(0, Math.min(950, Math.round(kcal))),
    nutritionSource: product.nutritionSource,
    nutritionSourceReference: product.sourceReference,
    nutritionRetrievedAt: product.retrievedAt,
    ...(product.image_url ? { imageUrl: product.image_url } : {}),
    ...(product.code ? { sourceProductCode: product.code } : {}),
    ...(Object.keys(micronutrientsPer100 ?? {}).length ? { micronutrientsPer100 } : {}),
    ...(Object.keys(macronutrientsPer100 ?? {}).length ? { macronutrientsPer100 } : {}),
    ...(Object.keys(additionalNutrientsPer100).length ? { additionalNutrientsPer100 } : {}),
  };
}
function sourceLabel(source: FoodProduct['nutritionSource']): string {
  return source === 'openfoodfacts' ? 'Open Food Facts' : source === 'ciqual' ? 'CIQUAL · ANSES 2025' : source === 'manual_label' ? 'Étiquette · OCR local' : 'USDA FoodData Central';
}
function readNutriValue(values: Nutriments | undefined, key: string): string {
  const value = nutrient(values, key);
  return value === undefined ? 'Non renseigné' : `${value.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} g`;
}
async function lookupBarcode(code: string, onDiagnostic?: (event: CatalogDiagnostic) => void): Promise<FoodProduct> {
  return findFoodByBarcode(code, { onDiagnostic });
}
async function searchProducts(query: string, onDiagnostic?: (event: CatalogDiagnostic) => void): Promise<FoodProduct[]> {
  return searchFoodProducts(query, { onDiagnostic });
}
function extractBarcode(value: string): string {
  return value.replace(/\D/g, '');
}
export function parseLabelNutrition(text: string): Nutriments {
  const find = (pattern: RegExp): number | undefined => { const match = text.match(pattern); return match ? Number(match[1].replace(',', '.')) : undefined; };
  const result: Nutriments = {};
  const energy = find(/(?:énergie|energy)[^\d]{0,28}(\d+(?:[,.]\d+)?)[^\d]{0,8}kcal/i) ?? find(/(\d+(?:[,.]\d+)?)[^\d]{0,4}kcal/i);
  const fields: Array<[string, RegExp]> = [
    ['proteins_100g', /(?:protéines|proteines|protein)[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
    ['carbohydrates_100g', /(?:glucides|carbohydrates)[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
    ['fat_100g', /(?:matières grasses|matieres grasses|lipides|fat)[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
    ['saturated-fat_100g', /(?:acides gras saturés|acides gras satures|saturés|satures)[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
    ['sugars_100g', /(?:dont[^\n]{0,18})?sucres?[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
    ['fiber_100g', /(?:fibres|fiber)[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
    ['salt_100g', /(?:sel|salt)[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
    ['calcium_100g', /calcium[^\d]{0,24}(\d+(?:[,.]\d+)?)[^\n]{0,5}mg/i],
    ['magnesium_100g', /magn[eé]sium[^\d]{0,24}(\d+(?:[,.]\d+)?)[^\n]{0,5}mg/i],
    ['potassium_100g', /potassium[^\d]{0,24}(\d+(?:[,.]\d+)?)[^\n]{0,5}mg/i],
    ['sodium_100g', /sodium[^\d]{0,24}(\d+(?:[,.]\d+)?)[^\n]{0,5}mg/i],
    ['phosphorus_100g', /(?:phosphore|phosphorus)[^\d]{0,24}(\d+(?:[,.]\d+)?)[^\n]{0,5}mg/i],
    ['iron_100g', /(?:fer|iron)[^\d]{0,24}(\d+(?:[,.]\d+)?)[^\n]{0,5}mg/i],
    ['zinc_100g', /zinc[^\d]{0,24}(\d+(?:[,.]\d+)?)[^\n]{0,5}mg/i],
    ['copper_100g', /(?:cuivre|copper)[^\d]{0,24}(\d+(?:[,.]\d+)?)[^\n]{0,5}mg/i],
    ['manganese_100g', /(?:mangan[eè]se|manganese)[^\d]{0,24}(\d+(?:[,.]\d+)?)[^\n]{0,5}mg/i],
    ['iodine_100g', /(?:iode|iodine)[^\d]{0,24}(\d+(?:[,.]\d+)?)[^\n]{0,5}(?:µg|μg|mcg)/i],
    ['selenium_100g', /(?:s[eé]l[eé]nium|selenium)[^\d]{0,24}(\d+(?:[,.]\d+)?)[^\n]{0,5}(?:µg|μg|mcg)/i],
  ];
  if (energy !== undefined) result['energy-kcal_100g'] = energy;
  for (const [key, pattern] of fields) { const value = find(pattern); if (value !== undefined) result[key] = value; }
  return result;
}
export function updateLabelNutrient(values: Nutriments, key: string, rawValue: string): Nutriments {
  const next = { ...values };
  if (rawValue.trim() === '') { delete next[key]; return next; }
  const value = Number(rawValue.replace(',', '.'));
  if (!Number.isFinite(value) || value < 0 || value > 100000) return next;
  next[key] = value;
  return next;
}
export function ScannerView({ onAddToJournal, onAddToCatalog }: ScannerViewProps) {
  const [catalogSaving, setCatalogSaving] = useState(false);
  const [catalogSaved, setCatalogSaved] = useState(false);
  const [mode, setMode] = useState<'barcode' | 'package' | 'label'>('barcode');
  const [query, setQuery] = useState('');
  const [barcode, setBarcode] = useState('');
  const [products, setProducts] = useState<FoodProduct[]>([]);
  const [selected, setSelected] = useState<FoodProduct | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraUnavailable, setCameraUnavailable] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [recognizedText, setRecognizedText] = useState('');
  const [ocrAvailable, setOcrAvailable] = useState<boolean | null>(null);
  const [diagnostics, setDiagnostics] = useState<Array<CatalogDiagnostic & { id: number; time: string }>>([]);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const diagnosticId = useRef(0);
  const trace = (stage: string, message: string, level: CatalogDiagnostic['level']='info', details?: string) => {const event={stage,message,level,details,id:++diagnosticId.current,time:new Date().toLocaleTimeString('fr-FR')};setDiagnostics(previous=>[...previous,event].slice(-100));if(level==='error')console.error('[EAT scanner]',event);else console.info('[EAT scanner]',event);};
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraFileRef = useRef<HTMLInputElement>(null);
  const frameRef = useRef<number | null>(null);
  const barcodeDetectorRef = useRef<BarcodeDetectorLike | null>(null);

  const stopCamera = () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  };
  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);
  useEffect(() => () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);

  const findBarcode = async (value: string) => {
    const code = extractBarcode(value);
    if (![8, 12, 13, 14].includes(code.length)) {
      setError('Le code doit contenir 8, 12, 13 ou 14 chiffres (EAN/UPC/GTIN).');
      return;
    }
    trace('barcode',`Code saisi/extrait : ${code} (${code.length} chiffres)`,'info');if(!isValidGtin(code))trace('barcode','Clé de contrôle GTIN invalide : code potentiellement mal lu. Recherche tout de même lancée.','warning');
    setBusy(true); setError(null); setSelected(null); setProducts([]);
    try {
      const product = await lookupBarcode(code,event=>trace(event.stage,event.message,event.level,event.details));
      setSelected(product);
      setCatalogSaved(false);
      setBarcode(code);trace('barcode',`Produit identifié : ${product.product_name_fr||product.product_name||'sans nom'} (${product.nutritionSource})`,'success');
      await persistProductToCatalog(product);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Recherche impossible.');
    } finally { setBusy(false); }
  };

  const searchByName = async (value = query) => {
    if (!value.trim()) { setError('Saisissez un nom de produit ou une marque.'); return; }
    trace('search',`Recherche textuelle : « ${value.trim()} »`,'info');setBusy(true);setError(null);setSelected(null);setProducts([]);
    try {const matches=await searchProducts(value.trim(),event=>trace(event.stage,event.message,event.level,event.details));trace('search',`${matches.length} produit(s) retenu(s) après classement`,matches.length?'success':'warning');if(!matches.length)setError('Aucun produit correspondant. Consultez le diagnostic pour voir les réponses des catalogues.');setProducts(matches);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Recherche impossible.');
    } finally { setBusy(false); }
  };

  const startCamera = async () => {
    setError(null); setCameraUnavailable(false);trace('camera','Demande d’accès à la caméra');
    const Detector = (window as unknown as { BarcodeDetector?: new (options?: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setCameraUnavailable(true);
      setError('La lecture vidéo du code-barres n’est pas prise en charge par ce navigateur. Utilisez la saisie du code ou une photo.');
      return;
    }
    try {
      const detector = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf'] });
      barcodeDetectorRef.current = detector;
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCameraActive(true);
      }
      const scan = async () => {
        const video = videoRef.current;
        if (!video || !barcodeDetectorRef.current || !streamRef.current) return;
        try {
          if (video.readyState >= 2) {
            const codes = await barcodeDetectorRef.current.detect(video);
            const value = codes.find((item) => item.rawValue)?.rawValue;
            if (value) { stopCamera(); void findBarcode(value); return; }
          }
        } catch { /* Continue scanning; camera errors are shown if the stream ends. */ }
        frameRef.current = requestAnimationFrame(() => { void scan(); });
      };
      void scan();
    } catch (reason) {
      stopCamera();
      setError(reason instanceof Error ? reason.message : 'Impossible d’accéder à la caméra. Vérifiez son autorisation.');
    }
  };

  const processPhoto = async (file: File) => {
    setError(null); setSelected(null); setProducts([]); setRecognizedText('');trace('image',`Image reçue : ${file.name||'sans nom'} · ${Math.round(file.size/1024)} Ko · ${file.type||'type inconnu'}`);
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    const url = URL.createObjectURL(file);
    setPhotoUrl(url);
    try {
      const bitmap = await createImageBitmap(file);trace('image',`Image décodée : ${bitmap.width} × ${bitmap.height}`,'success');
      const BarcodeDetector = (window as unknown as { BarcodeDetector?: new (options?: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
      if(BarcodeDetector){try{const detector=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','itf']});const detected=await detector.detect(bitmap);const found=detected.find(item=>item.rawValue)?.rawValue;trace('barcode',found?`Code-barres détecté visuellement : ${found}`:`Aucun code-barres visuel détecté (${detected.length} résultat)`,found?'success':'warning');if(found){bitmap.close();await findBarcode(found);return;}}catch(error){trace('barcode','Détection visuelle indisponible ; bascule OCR.','warning',error instanceof Error?error.message:String(error));}}else trace('barcode','BarcodeDetector absent du navigateur ; bascule OCR.','warning');
      setOcrAvailable(true);trace('ocr','Démarrage OCR Tesseract (français + anglais)');setBusy(true);
      try {
        const api = await loadTesseract();
        const worker = await api.createWorker('fra+eng', 1, {
          workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@6/dist/worker.min.js',
          corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@6',
          langPath: 'https://tessdata.projectnaptha.com/4.0.0',
        });
        try {
          // Tesseract.js 6 ne sait pas lire ImageBitmap directement : fournir un canvas HTML.
          // Le redimensionnement limite aussi la mémoire sur les photos haute résolution.
          const ocrCanvas = createOcrCanvas(bitmap);
          trace('ocr', `Image préparée pour Tesseract : ${ocrCanvas.width} × ${ocrCanvas.height} (canvas)`);
          const result = await worker.recognize(ocrCanvas);
          const text=result.data.text?.trim()||'';trace('ocr',text?`OCR terminé : ${text.length} caractères reconnus`:'OCR terminé : aucun texte reconnu',text?'success':'warning',text.slice(0,500));setRecognizedText(text);const ocrBarcode=extractGtinFromText(text);if(ocrBarcode)trace('barcode',`Code GTIN extrait du texte OCR : ${ocrBarcode}`,'success');
          const firstUsefulLine = text.split(/\r?\n/).map(line => line.trim()).find(line => line.length >= 3);
          if(ocrBarcode&&mode!=='label'){bitmap.close();await findBarcode(ocrBarcode);return;}if(firstUsefulLine&&mode==='package'){const productQuery=firstUsefulLine.slice(0,100);setQuery(productQuery);trace('search',`Recherche automatique à partir de l’emballage : « ${productQuery} »`,'info');void searchByName(productQuery);}
          if (mode === 'label') {
            const values = parseLabelNutrition(text);
            if (typeof values['energy-kcal_100g'] === 'number' && /100\s?(?:g|ml)/i.test(text)) {
              setSelected({ product_name: firstUsefulLine || 'Produit photographié', nutriments: values, nutritionSource: 'manual_label', retrievedAt: new Date().toISOString(), sourceReference: 'Étiquette photographiée et lue localement par OCR (Tesseract.js)', confidence: 'label' });
              setError(null);
            } else setError('Texte lu, mais les calories ou la référence pour 100 g / 100 ml sont introuvables. Vérifiez les valeurs reconnues avant validation.');
          } else if (!text) setError('Aucun texte lisible détecté. Rapprochez la photo du texte et améliorez l’éclairage.');
        } finally { await worker.terminate(); }
      } catch (ocrError) {
        trace('ocr','Échec du moteur OCR','error',ocrError instanceof Error?ocrError.message:String(ocrError));setOcrAvailable(false);
        setError(ocrError instanceof Error ? ocrError.message : 'La reconnaissance du texte a échoué. Vous pouvez saisir les valeurs manuellement.');
      } finally { setBusy(false); }
      bitmap.close();
    } catch (reason) {
      trace('image','Échec du traitement de l’image','error',reason instanceof Error?reason.message:String(reason));setError(reason instanceof Error ? reason.message : 'Impossible de lire cette image.');
    }
  };

  const persistProductToCatalog = async (product: FoodProduct) => {
    const energy = nutrient(product.nutriments, 'energy-kcal_100g', 'energy-kcal_value')
      ?? ((nutrient(product.nutriments, 'energy_100g') ?? Number.NaN) / 4.184);
    if (!Number.isFinite(energy)) {
      trace('catalogue', 'Produit identifié mais non enregistré : énergie absente.', 'warning');
      return;
    }
    setCatalogSaving(true);
    try {
      const error = await onAddToCatalog(mapProduct(product));
      if (error) {
        trace('catalogue', 'Échec de l’ajout automatique au catalogue', 'error', error);
        setError(error);
        return;
      }
      setCatalogSaved(true);
      trace('catalogue', `Ajout automatique au catalogue : ${product.product_name_fr || product.product_name || 'produit'}`, 'success');
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Enregistrement automatique impossible.';
      trace('catalogue', 'Échec de l’ajout automatique au catalogue', 'error', message);
      setError(message);
    } finally { setCatalogSaving(false); }
  };
  const chooseProduct = (product: FoodProduct) => {
    setSelected(product);
    setCatalogSaved(false);
    void persistProductToCatalog(product);
  };
  const updateSelectedNutrient = (key: string, rawValue: string) => {
    setSelected(current => current ? { ...current, nutriments: updateLabelNutrient(current.nutriments ?? {}, key, rawValue) } : current);
  };
  const saveSelectedToCatalog = async () => {
    if (!selected || catalogSaving || catalogSaved) return;
    setError(null);
    await persistProductToCatalog(selected);
  };
  const addSelected = () => {
    if (!selected) return;
    const energy = nutrient(selected.nutriments, 'energy-kcal_100g', 'energy-kcal_value') ?? ((nutrient(selected.nutriments, 'energy_100g') ?? Number.NaN) / 4.184);
    if (!Number.isFinite(energy)) { setError('Valeur énergétique absente : vérifiez l’étiquette ou choisissez une fiche qui renseigne les calories. Aucune valeur n’a été remplacée par zéro.'); return; }
    trace('journal',`Ajout au journal : ${selected.product_name_fr||selected.product_name||'produit'} (${selected.nutritionSource})`,'success');onAddToJournal(mapProduct(selected));
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="page-header">
        <div className="page-header-copy flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[17px] bg-[#e4efdc] text-[#194c31]"><ScanLine className="h-5 w-5" /></span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#286444]">Identification nutritionnelle</p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-[-.04em] text-[#1d3325] sm:text-3xl">Scanner un produit</h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[#7b887d]">Photographiez le code-barres ou l’emballage, ou recherchez directement un produit commercial.</p>
          </div>
        </div>
      </header>

      <section className="surface-card overflow-hidden">
        <div className="grid grid-cols-3 gap-1 border-b border-[#edf0e8] bg-[#f7f8f3] p-2" role="tablist" aria-label="Méthode de scan">
          {([
            { id: 'barcode', label: 'Code-barres', icon: ScanLine },
            { id: 'package', label: 'Emballage', icon: Camera },
            { id: 'label', label: 'Étiquette', icon: ImagePlus },
          ] as const).map((item) => {
            const Icon = item.icon;
            return <button key={item.id} type="button" role="tab" aria-selected={mode === item.id} onClick={() => { stopCamera(); setMode(item.id); setError(null); }} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 text-xs font-bold transition ${mode === item.id ? 'bg-white text-[#1d5b3b] shadow-sm' : 'text-[#78847b] hover:bg-white/70'}`}><Icon className="h-4 w-4" /><span>{item.label}</span></button>;
          })}
        </div>

        <div className="space-y-4 p-4 sm:p-6">
          {mode === 'barcode' && <>
            <div className="rounded-2xl bg-[#f7f8f3] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="text-sm font-bold text-[#263b2d]">Lecture avec la caméra</h2><p className="mt-1 text-xs text-[#7b887d]">Pointez vers les barres, dans un environnement bien éclairé.</p></div>
                {!cameraActive ? <button type="button" onClick={() => void startCamera()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#1d5b3b] px-4 text-xs font-bold text-white"><Camera className="h-4 w-4" /> Activer la caméra</button> : <button type="button" onClick={stopCamera} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#e4eadf] bg-white px-4 text-xs font-bold text-[#536357]"><X className="h-4 w-4" /> Arrêter</button>}
              </div>
              <div className={`mt-4 overflow-hidden rounded-xl bg-slate-950 ${cameraActive ? 'block' : 'hidden'}`}><video ref={videoRef} muted playsInline className="max-h-72 w-full object-contain" /></div>
            </div>
            <form onSubmit={(event) => { event.preventDefault(); void findBarcode(barcode); }} className="flex flex-col gap-2 sm:flex-row">
              <input value={barcode} onChange={(event) => setBarcode(event.target.value)} inputMode="numeric" placeholder="Ou saisir le code EAN / UPC" aria-label="Code-barres" className="field-control min-w-0 flex-1" />
              <button disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1d5b3b] px-5 text-xs font-bold text-white disabled:opacity-50"><Search className="h-4 w-4" /> Rechercher</button>
            </form>
          </>}

          {(mode === 'package' || mode === 'label') && <>
            <div className="rounded-2xl border border-dashed border-[#cbd8c7] bg-[#f9faf6] p-5 text-center">
              <ImagePlus className="mx-auto h-8 w-8 text-[#4c7859]" />
              <h2 className="mt-2 text-sm font-bold text-[#263b2d]">{mode === 'package' ? 'Photographier le devant de l’emballage' : 'Photographier le tableau nutritionnel'}</h2>
              <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-[#7b887d]">{mode === 'package' ? 'Le code-barres est détecté en priorité. Sinon, le texte est lu avec un moteur OCR exécuté dans le navigateur.' : 'Prenez une photo nette du tableau. L’OCR lit le français et l’anglais ; vérifiez les valeurs avant validation.'}</p>
              <input ref={cameraFileRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) void processPhoto(file); event.currentTarget.value = ''; }} />
              <input ref={fileRef} type="file" accept="image/*,.jpg,.jpeg,.png,.webp,.heic,.heif" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) void processPhoto(file); event.currentTarget.value = ''; }} />
              <div className="mt-4 flex flex-wrap justify-center gap-2"><button type="button" onClick={() => cameraFileRef.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1d5b3b] px-4 text-xs font-bold text-white"><Camera className="h-4 w-4" /> Prendre une photo</button><button type="button" onClick={() => fileRef.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#dce6d8] bg-white px-4 text-xs font-bold text-[#1d5b3b]"><ImagePlus className="h-4 w-4" /> Importer un fichier image</button></div>
            </div>
            {photoUrl && <img src={photoUrl} alt="Photo du produit ou de son étiquette" className="mx-auto max-h-64 rounded-xl border border-[#e4eadf] object-contain" />}
            {recognizedText && <div className="rounded-xl border border-[#e4eadf] p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-[#718075]">Texte reconnu par le navigateur</p><pre className="mt-2 max-h-36 overflow-auto whitespace-pre-wrap text-xs text-[#536357]">{recognizedText}</pre></div>}
            {ocrAvailable === false && <p className="text-xs text-[#7b887d]">La photo reste disponible comme référence. Si le moteur OCR ne peut pas être téléchargé, vous pouvez saisir le nom ou les valeurs manuellement.</p>}
            <form onSubmit={(event) => { event.preventDefault(); void searchByName(); }} className="flex flex-col gap-2 sm:flex-row">
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom du produit ou marque (ex. yaourt Danone)" aria-label="Nom du produit" className="field-control min-w-0 flex-1" />
              <button disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1d5b3b] px-5 text-xs font-bold text-white disabled:opacity-50"><Search className="h-4 w-4" /> Rechercher</button>
            </form>
          </>}

          <section className="rounded-xl border border-[#dce5d8] bg-[#f7faf4] p-3" aria-label="Diagnostic du scanner">
            <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-bold text-[#263b2d]">Diagnostic de reconnaissance</p><p className="mt-1 text-[10px] text-[#718075]">{diagnostics.length} événement(s) · détails techniques sans clé API</p></div><button type="button" onClick={()=>setShowDiagnostics(value=>!value)} className="rounded-lg border border-[#dce5d8] bg-white px-3 py-2 text-xs font-bold text-[#286444]">{showDiagnostics?'Masquer':'Afficher'}</button></div>
            {showDiagnostics&&<div className="mt-3 space-y-2"><div className="flex flex-wrap gap-2"><button type="button" onClick={()=>{void navigator.clipboard?.writeText(diagnostics.map(item=>`[${item.time}] [${item.level||'info'}] ${item.stage} — ${item.message}${item.details?`\n${item.details}`:''}`).join('\n'));}} className="rounded-lg bg-[#1d5b3b] px-3 py-2 text-[10px] font-bold text-white">Copier le diagnostic</button><button type="button" onClick={()=>setDiagnostics([])} className="rounded-lg border border-[#dce5d8] bg-white px-3 py-2 text-[10px] font-bold text-[#536357]">Effacer</button></div><div className="max-h-72 space-y-2 overflow-auto rounded-lg bg-white p-2">{diagnostics.length===0?<p className="text-xs text-[#718075]">Aucun événement. Lancez une recherche ou importez une image.</p>:diagnostics.slice().reverse().map(item=><div key={item.id} className="border-b border-[#edf0e8] pb-2 text-[10px] last:border-0"><p className="font-semibold text-[#263b2d]">{item.time} · {item.stage} · {item.message}</p>{item.details&&<pre className="mt-1 whitespace-pre-wrap break-words text-[#718075]">{item.details}</pre>}</div>)}</div></div>}
          </section>
          {busy && <div role="status" className="flex items-center gap-2 text-xs text-[#536357]"><LoaderCircle className="h-4 w-4 animate-spin" /> Recherche du produit…</div>}
          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">{error}</p>}
          {products.length > 0 && <div className="space-y-2"><h2 className="text-sm font-bold text-[#263b2d]">Produits correspondants</h2>{products.map((product, index) => <button key={product.code || `${product.product_name}-${index}`} type="button" onClick={() => chooseProduct(product)} className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${selected === product ? 'border-[#4b8a5e] bg-[#edf4e8]' : 'border-[#e4eadf] bg-white hover:bg-[#f7f8f3]'}`}>{product.image_url ? <img src={product.image_url} alt="" className="h-14 w-14 rounded-lg object-contain" /> : <span className="h-14 w-14 rounded-lg bg-[#f0f3ec]" />}<span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-[#263b2d]">{product.product_name_fr || product.product_name}</span><span className="mt-1 block truncate text-[10px] text-[#7b887d]">{product.brands || 'Marque non renseignée'} · {product.quantity || 'Format non renseigné'} · {sourceLabel(product.nutritionSource)}</span><span className="mt-1 block text-[10px] text-[#536357]">{nutrient(product.nutriments, 'energy-kcal_100g') ?? '—'} kcal / 100 g</span></span>{selected === product && <Check className="h-4 w-4 text-[#286444]" />}</button>)}</div>}

          {selected && <div className="rounded-2xl border border-[#cbdcc7] bg-[#f7faf4] p-4 sm:p-5">
            <div className="flex items-start gap-3">{selected.image_url && <img src={selected.image_url} alt="" className="h-16 w-16 rounded-xl bg-white object-contain" />}<div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-wide text-[#286444]">Produit identifié · {sourceLabel(selected.nutritionSource)}</p><h2 className="mt-1 text-base font-bold text-[#1d3325]">{selected.product_name_fr || selected.product_name}</h2><p className="mt-1 text-xs text-[#7b887d]">{selected.brands} {selected.quantity && `· ${selected.quantity}`}</p></div></div>
            {selected.nutritionSource === 'manual_label' && <section className="mt-4 rounded-xl border border-[#d8e4d2] bg-white p-3 sm:p-4" aria-label="Correction des valeurs reconnues par OCR">
              <div className="mb-3"><h3 className="text-sm font-bold text-[#263b2d]">Vérifier et corriger les valeurs OCR</h3><p className="mt-1 text-xs leading-5 text-[#718075]">Modifiez chaque valeur avant l’enregistrement. Laissez un champ vide si la valeur est absente de l’étiquette. Toutes les valeurs sont rapportées à 100 g / 100 ml.</p></div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {([
                  ['Énergie', 'energy-kcal_100g', 'kcal'], ['Protéines', 'proteins_100g', 'g'],
                  ['Glucides', 'carbohydrates_100g', 'g'], ['Lipides', 'fat_100g', 'g'],
                  ['Acides gras saturés', 'saturated-fat_100g', 'g'], ['Sucres', 'sugars_100g', 'g'],
                  ['Fibres', 'fiber_100g', 'g'], ['Sel', 'salt_100g', 'g'],
                  ['Calcium', 'calcium_100g', 'mg'], ['Magnésium', 'magnesium_100g', 'mg'],
                  ['Potassium', 'potassium_100g', 'mg'], ['Sodium', 'sodium_100g', 'mg'],
                  ['Phosphore', 'phosphorus_100g', 'mg'], ['Fer', 'iron_100g', 'mg'],
                  ['Zinc', 'zinc_100g', 'mg'], ['Cuivre', 'copper_100g', 'mg'],
                  ['Manganèse', 'manganese_100g', 'mg'], ['Iode', 'iodine_100g', 'µg'],
                  ['Sélénium', 'selenium_100g', 'µg'],
                ] as const).map(([label, key, unit]) => <label key={key} className="block min-w-0 text-xs font-semibold text-[#536357]">{label}<span className="mt-1 flex items-center gap-2 rounded-lg border border-[#dfe7dc] bg-[#fbfcf9] px-2"><input type="number" min="0" max="100000" step="any" inputMode="decimal" value={nutrient(selected.nutriments, key) ?? ''} onChange={event => updateSelectedNutrient(key, event.target.value)} aria-label={label + ' pour 100 g'} className="min-w-0 w-full bg-transparent py-2 text-sm font-bold text-[#263b2d] outline-none" placeholder="Non renseigné" /><span className="shrink-0 text-[10px] text-[#8a968c]">{unit}</span></span></label>)}
              </div>
            </section>}
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[['Énergie', `${nutrient(selected.nutriments, 'energy-kcal_100g') ?? '—'} kcal`], ['Protéines', readNutriValue(selected.nutriments, 'proteins_100g')], ['Glucides', readNutriValue(selected.nutriments, 'carbohydrates_100g')], ['Lipides', readNutriValue(selected.nutriments, 'fat_100g')], ['Sucres', readNutriValue(selected.nutriments, 'sugars_100g')], ['Fibres', readNutriValue(selected.nutriments, 'fiber_100g')], ['Acides saturés', readNutriValue(selected.nutriments, 'saturated-fat_100g')], ['Sel', readNutriValue(selected.nutriments, 'salt_100g')]].map(([label, value]) => <div key={label} className="rounded-xl bg-white p-3"><span className="block text-[10px] text-[#7b887d]">{label}</span><strong className="mt-1 block text-sm text-[#263b2d]">{value}</strong><span className="text-[9px] text-[#9aa49a]">pour 100 g</span></div>)}
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-[#536357]"><span className="rounded-lg bg-white px-2.5 py-1.5">Nutri-Score : {selected.nutriscore_grade?.toUpperCase() || 'Non renseigné'}</span><span className="rounded-lg bg-white px-2.5 py-1.5">NOVA : {selected.nova_group || 'Non renseigné'}</span></div>
            {selected.ingredients_text && <p className="mt-3 text-xs leading-5 text-[#536357]"><strong>Ingrédients : </strong>{selected.ingredients_text}</p>}
            {(selected.allergens || selected.allergens_tags?.length) && <p className="mt-2 text-xs text-amber-800"><strong>Allergènes : </strong>{selected.allergens || selected.allergens_tags?.join(', ')}</p>}
            <p className="mt-3 text-[10px] text-[#7b887d]">Source : {sourceLabel(selected.nutritionSource)} · Récupéré le {new Date(selected.retrievedAt).toLocaleString('fr-FR')}. {selected.sourceReference} Les champs absents ne sont pas interprétés comme zéro. Vérifiez l’étiquette du produit.</p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2"><button type="button" onClick={() => void saveSelectedToCatalog()} disabled={catalogSaving || catalogSaved} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#1d5b3b] bg-white px-4 text-xs font-bold text-[#1d5b3b] disabled:opacity-60"><BookOpen className="h-4 w-4" /> {catalogSaving ? "Enregistrement…" : catalogSaved ? "Ajouté au catalogue" : "Ajouter au catalogue"}</button><button type="button" onClick={addSelected} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1d5b3b] px-4 text-xs font-bold text-white"><Check className="h-4 w-4" /> Ajouter au journal alimentaire</button></div>
          </div>}
        </div>
      </section>
      <p className="text-center text-[10px] text-[#8a968c]">Catalogues gratuits : Open Food Facts, CIQUAL 2025 (ANSES) et USDA FoodData Central. Provenance affichée pour chaque résultat.</p>
    </div>
  );
}
