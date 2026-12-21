export interface OcrImageDimensions { width: number; height: number; }

export function getOcrImageDimensions(width: number, height: number, maxDimension = 2200): OcrImageDimensions {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error('Dimensions d’image invalides pour l’OCR.');
  }
  if (!Number.isFinite(maxDimension) || maxDimension < 1) {
    throw new Error('La dimension maximale de l’image OCR doit être positive.');
  }
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function createOcrCanvas(
  bitmap: Pick<ImageBitmap, 'width' | 'height'> & CanvasImageSource,
  createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas'),
): HTMLCanvasElement {
  const dimensions = getOcrImageDimensions(bitmap.width, bitmap.height);
  const canvas = createCanvas();
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Impossible de préparer la photo pour la reconnaissance OCR.');
  context.drawImage(bitmap, 0, 0, dimensions.width, dimensions.height);
  return canvas;
}
