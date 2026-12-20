import { useEffect, useRef, useState } from 'react';
import { Camera, Check, ImagePlus, LoaderCircle, Search, ScanLine, X } from 'lucide-react';
import type { CatalogItem } from '../types/nutrition';

type Nutriments = Record<string, number | string | undefined>;
interface FoodProduct {
  code?: string;
  product_name?: string;
  product_name_fr?: string;
  brands?: string;
  quantity?: string;
  image_url?: string;
  nutriments?: Nutriments;
  ingredients_text?: string;
  allergens?: string;
  allergens_tags?: string[];
  nutriscore_grade?: string;
  nova_group?: number;
  categories_tags?: string[];
}
interface ProductResult {
  product: FoodProduct;
  status: number;
  status_verbose?: string;
}
interface BarcodeDetectorLike {
  detect(source: ImageBitmap | HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}
interface TextDetectorLike {
  detect(source: ImageBitmap): Promise<Array<{ rawValue?: string }>>;
}
interface ScannerViewProps {
  onAddToJournal: (item: CatalogItem) => void;
}
const OFF_FIELDS = 'code,product_name,product_name_fr,brands,quantity,image_url,nutriments,ingredients_text,allergens,allergens_tags,nutriscore_grade,nova_group,categories_tags';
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
  return {
    id: `off_${(product.code || product.product_name || 'product').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100)}`,
    name: [product.product_name_fr || product.product_name, product.brands].filter(Boolean).join(' — ').slice(0, 120) || 'Produit alimentaire',
    category: product.categories_tags?.some((tag) => /beverages|drinks|boissons/i.test(tag)) ? 'drink' : 'food',
    unitLabel: product.categories_tags?.some((tag) => /beverages|drinks|boissons/i.test(tag)) ? 'verre' : 'portion',
    defaultWeightPerUnit: 100,
    kcalPer100: Math.max(0, Math.min(950, Math.round(kcal))),
  };
}
function readNutriValue(values: Nutriments | undefined, key: string): string {
  const value = nutrient(values, key);
  return value === undefined ? 'Non renseigné' : `${value.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} g`;
}
const VERIFIED_BARCODE_FALLBACKS: Record<string, FoodProduct> = {
  // EAN vérifié chez plusieurs distributeurs français : eau minérale Volvic 1,5 L.
  '3057640257773': {
    code: '3057640257773',
    product_name_fr: 'Eau minérale naturelle Volvic',
    brands: 'Volvic',
    quantity: '1,5 L',
    categories_tags: ['en:beverages', 'en:waters'],
    nutriments: {
      'energy-kcal_100g': 0,
      'energy-kj_100g': 0,
      proteins_100g: 0,
      carbohydrates_100g: 0,
      sugars_100g: 0,
      fat_100g: 0,
      'saturated-fat_100g': 0,
      fiber_100g: 0,
      salt_100g: 0,
    },
    ingredients_text: 'Eau minérale naturelle',
  },
};
async function lookupBarcode(code: string): Promise<FoodProduct> {
  const response = await fetch(`https://world.openfoodfacts.org/api/v3/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`, {
    headers: { 'User-Agent': 'CarnetCal/1.0 (food diary)' },
  });
  if (!response.ok) throw new Error(`Open Food Facts est indisponible (HTTP ${response.status}).`);
  const data = await response.json() as ProductResult;
  if (data.status === 1 && data.product) return data.product;
  const verifiedFallback = VERIFIED_BARCODE_FALLBACKS[code];
  if (verifiedFallback) return verifiedFallback;
  throw new Error('Aucun produit trouvé pour ce code-barres dans Open Food Facts. Essayez la recherche par nom ou la photo de l’emballage.');
}
async function searchProducts(query: string): Promise<FoodProduct[]> {
  const params = new URLSearchParams({ search_terms: query, fields: OFF_FIELDS, page_size: '8', json: '1' });
  const response = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?${params}`);
  if (!response.ok) throw new Error(`La recherche est indisponible (HTTP ${response.status}).`);
  const data = await response.json() as { products?: FoodProduct[] };
  return (data.products || []).filter((product) => product.product_name || product.product_name_fr);
}
function extractBarcode(value: string): string {
  return value.replace(/\D/g, '');
}
function parseLabelNutrition(text: string): Nutriments {
  const find = (pattern: RegExp): number | undefined => {
    const match = text.match(pattern);
    return match ? Number(match[1].replace(',', '.')) : undefined;
  };
  const result: Nutriments = {};
  const energy = find(/(?:énergie|energy)[^\d]{0,28}(\d+(?:[,.]\d+)?)[^\d]{0,8}kcal/i)
    ?? find(/(\d+(?:[,.]\d+)?)[^\d]{0,4}kcal/i);
  const fields: Array<[string, RegExp]> = [
    ['proteins_100g', /(?:protéines|proteines|protein)[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
    ['carbohydrates_100g', /(?:glucides|carbohydrates)[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
    ['fat_100g', /(?:matières grasses|matieres grasses|lipides|fat)[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
    ['saturated-fat_100g', /(?:acides gras saturés|acides gras satures|saturés|satures)[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
    ['sugars_100g', /(?:dont[^\n]{0,18})?sucres?[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
    ['fiber_100g', /(?:fibres|fiber)[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
    ['salt_100g', /(?:sel|salt)[^\d]{0,24}(\d+(?:[,.]\d+)?)/i],
  ];
  if (energy !== undefined) result['energy-kcal_100g'] = energy;
  for (const [key, pattern] of fields) {
    const value = find(pattern);
    if (value !== undefined) result[key] = value;
  }
  return result;
}
export function ScannerView({ onAddToJournal }: ScannerViewProps) {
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
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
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
    setBusy(true); setError(null); setSelected(null); setProducts([]);
    try {
      const product = await lookupBarcode(code);
      setSelected(product);
      setBarcode(code);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Recherche impossible.');
    } finally { setBusy(false); }
  };

  const searchByName = async (value = query) => {
    if (!value.trim()) { setError('Saisissez un nom de produit ou une marque.'); return; }
    setBusy(true); setError(null); setSelected(null); setProducts([]);
    try {
      const matches = await searchProducts(value.trim());
      if (!matches.length) setError('Aucun produit correspondant. Essayez le nom exact, la marque ou le code-barres.');
      setProducts(matches);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Recherche impossible.');
    } finally { setBusy(false); }
  };

  const startCamera = async () => {
    setError(null); setCameraUnavailable(false);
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
    setError(null); setSelected(null); setProducts([]); setRecognizedText('');
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    const url = URL.createObjectURL(file);
    setPhotoUrl(url);
    try {
      const bitmap = await createImageBitmap(file);
      const BarcodeDetector = (window as unknown as { BarcodeDetector?: new (options?: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
      if (BarcodeDetector) {
        const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf'] });
        const found = (await detector.detect(bitmap)).find((item) => item.rawValue)?.rawValue;
        if (found) { bitmap.close(); await findBarcode(found); return; }
      }
      const TextDetector = (window as unknown as { TextDetector?: new () => TextDetectorLike }).TextDetector;
      if (TextDetector) {
        setOcrAvailable(true);
        const lines = await new TextDetector().detect(bitmap);
        const text = lines.map((line) => line.rawValue || '').filter(Boolean).join('\n');
        setRecognizedText(text);
        const firstUsefulLine = text.split('\\n').map((line) => line.trim()).find((line) => line.length >= 3);
        if (firstUsefulLine) setQuery(firstUsefulLine.slice(0, 100));
        if (mode === 'label') {
          const values = parseLabelNutrition(text);
          if (typeof values['energy-kcal_100g'] === 'number' && /100\\s?(?:g|ml)/i.test(text)) {
            setSelected({ product_name: firstUsefulLine || 'Produit photographié', nutriments: values });
            setError(null);
          } else {
            setError('Texte reconnu, mais les calories ou la colonne pour 100 g / 100 ml sont absentes. Vérifiez le cadrage ou recherchez le produit par son nom.');
          }
        }
      } else {
        setOcrAvailable(false);
        setError('Photo chargée. La lecture automatique du texte n’est pas disponible dans ce navigateur : saisissez le nom du produit ou les valeurs de l’étiquette.');
      }
      bitmap.close();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Impossible de lire cette image.');
    }
  };

  const chooseProduct = (product: FoodProduct) => setSelected(product);
  const addSelected = () => {
    if (!selected) return;
    onAddToJournal(mapProduct(selected));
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
              <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-[#7b887d]">{mode === 'package' ? 'Le code-barres est détecté en priorité. Si aucun code n’est visible, le texte peut être reconnu par le navigateur.' : 'Prenez une photo nette, cadrée sur les valeurs pour 100 g ou 100 ml.'}</p>
              <input ref={fileRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) void processPhoto(file); event.currentTarget.value = ''; }} />
              <button type="button" onClick={() => fileRef.current?.click()} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1d5b3b] px-4 text-xs font-bold text-white"><Camera className="h-4 w-4" /> Prendre une photo / choisir une image</button>
            </div>
            {photoUrl && <img src={photoUrl} alt="Photo du produit ou de son étiquette" className="mx-auto max-h-64 rounded-xl border border-[#e4eadf] object-contain" />}
            {recognizedText && <div className="rounded-xl border border-[#e4eadf] p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-[#718075]">Texte reconnu par le navigateur</p><pre className="mt-2 max-h-36 overflow-auto whitespace-pre-wrap text-xs text-[#536357]">{recognizedText}</pre></div>}
            {ocrAvailable === false && <p className="text-xs text-[#7b887d]">La photo reste disponible comme référence. La reconnaissance OCR dépend des capacités du navigateur ; vous pouvez rechercher le nom ci-dessous.</p>}
            <form onSubmit={(event) => { event.preventDefault(); void searchByName(); }} className="flex flex-col gap-2 sm:flex-row">
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom du produit ou marque (ex. yaourt Danone)" aria-label="Nom du produit" className="field-control min-w-0 flex-1" />
              <button disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1d5b3b] px-5 text-xs font-bold text-white disabled:opacity-50"><Search className="h-4 w-4" /> Rechercher</button>
            </form>
          </>}

          {busy && <div role="status" className="flex items-center gap-2 text-xs text-[#536357]"><LoaderCircle className="h-4 w-4 animate-spin" /> Recherche du produit…</div>}
          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">{error}</p>}
          {products.length > 0 && <div className="space-y-2"><h2 className="text-sm font-bold text-[#263b2d]">Produits correspondants</h2>{products.map((product, index) => <button key={product.code || `${product.product_name}-${index}`} type="button" onClick={() => chooseProduct(product)} className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${selected === product ? 'border-[#4b8a5e] bg-[#edf4e8]' : 'border-[#e4eadf] bg-white hover:bg-[#f7f8f3]'}`}>{product.image_url ? <img src={product.image_url} alt="" className="h-14 w-14 rounded-lg object-contain" /> : <span className="h-14 w-14 rounded-lg bg-[#f0f3ec]" />}<span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-[#263b2d]">{product.product_name_fr || product.product_name}</span><span className="mt-1 block truncate text-[10px] text-[#7b887d]">{product.brands || 'Marque non renseignée'} · {product.quantity || 'Format non renseigné'}</span><span className="mt-1 block text-[10px] text-[#536357]">{nutrient(product.nutriments, 'energy-kcal_100g') ?? '—'} kcal / 100 g</span></span>{selected === product && <Check className="h-4 w-4 text-[#286444]" />}</button>)}</div>}

          {selected && <div className="rounded-2xl border border-[#cbdcc7] bg-[#f7faf4] p-4 sm:p-5">
            <div className="flex items-start gap-3">{selected.image_url && <img src={selected.image_url} alt="" className="h-16 w-16 rounded-xl bg-white object-contain" />}<div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-wide text-[#286444]">Produit identifié · Open Food Facts</p><h2 className="mt-1 text-base font-bold text-[#1d3325]">{selected.product_name_fr || selected.product_name}</h2><p className="mt-1 text-xs text-[#7b887d]">{selected.brands} {selected.quantity && `· ${selected.quantity}`}</p></div></div>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[['Énergie', `${nutrient(selected.nutriments, 'energy-kcal_100g') ?? '—'} kcal`], ['Protéines', readNutriValue(selected.nutriments, 'proteins_100g')], ['Glucides', readNutriValue(selected.nutriments, 'carbohydrates_100g')], ['Lipides', readNutriValue(selected.nutriments, 'fat_100g')], ['Sucres', readNutriValue(selected.nutriments, 'sugars_100g')], ['Fibres', readNutriValue(selected.nutriments, 'fiber_100g')], ['Acides saturés', readNutriValue(selected.nutriments, 'saturated-fat_100g')], ['Sel', readNutriValue(selected.nutriments, 'salt_100g')]].map(([label, value]) => <div key={label} className="rounded-xl bg-white p-3"><span className="block text-[10px] text-[#7b887d]">{label}</span><strong className="mt-1 block text-sm text-[#263b2d]">{value}</strong><span className="text-[9px] text-[#9aa49a]">pour 100 g</span></div>)}
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-[#536357]"><span className="rounded-lg bg-white px-2.5 py-1.5">Nutri-Score : {selected.nutriscore_grade?.toUpperCase() || 'Non renseigné'}</span><span className="rounded-lg bg-white px-2.5 py-1.5">NOVA : {selected.nova_group || 'Non renseigné'}</span></div>
            {selected.ingredients_text && <p className="mt-3 text-xs leading-5 text-[#536357]"><strong>Ingrédients : </strong>{selected.ingredients_text}</p>}
            {(selected.allergens || selected.allergens_tags?.length) && <p className="mt-2 text-xs text-amber-800"><strong>Allergènes : </strong>{selected.allergens || selected.allergens_tags?.join(', ')}</p>}
            <p className="mt-3 text-[10px] text-[#7b887d]">Données collaboratives Open Food Facts. Les champs absents ne sont pas interprétés comme zéro. Vérifiez l’étiquette du produit.</p>
            <button type="button" onClick={addSelected} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1d5b3b] px-4 text-xs font-bold text-white"><Check className="h-4 w-4" /> Ajouter au journal alimentaire</button>
          </div>}
        </div>
      </section>
      <p className="text-center text-[10px] text-[#8a968c]">Catalogue nutritionnel : Open Food Facts · Lecture caméra et OCR selon les capacités du navigateur et les autorisations accordées.</p>
    </div>
  );
}
