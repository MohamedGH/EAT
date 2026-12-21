import test from 'node:test';
import assert from 'node:assert/strict';
import { createOcrCanvas, getOcrImageDimensions } from './ocrImage';

test('OCR image preparation downsizes large photos without changing their aspect ratio', () => {
  assert.deepEqual(getOcrImageDimensions(3000, 4000), { width: 1650, height: 2200 });
  assert.deepEqual(getOcrImageDimensions(1200, 800), { width: 1200, height: 800 });
});

test('OCR image preparation rejects invalid dimensions', () => {
  assert.throws(() => getOcrImageDimensions(0, 4000), /Dimensions d’image invalides/);
});

test('Tesseract receives a drawable canvas instead of an ImageBitmap', () => {
  let drawArguments: unknown[] | undefined;
  const context = { drawImage: (...args: unknown[]) => { drawArguments = args; } };
  const canvas = { width: 0, height: 0, getContext: (kind: string) => kind === '2d' ? context : null } as unknown as HTMLCanvasElement;
  const bitmap = { width: 3000, height: 4000 } as ImageBitmap;
  const prepared = createOcrCanvas(bitmap, () => canvas);
  assert.equal(prepared, canvas);
  assert.equal(canvas.width, 1650);
  assert.equal(canvas.height, 2200);
  assert.deepEqual(drawArguments, [bitmap, 0, 0, 1650, 2200]);
});
