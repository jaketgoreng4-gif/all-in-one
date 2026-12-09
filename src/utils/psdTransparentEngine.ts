/**
 * PSD Transparan Engine — port of the Photoshop ExtendScript
 * "SCRIPT_PSD_TRANSPARENT_PUTIH.js" to a pure browser workflow.
 *
 * Per input image:
 *   1. Remove the background (AI subject detection, or white-colour fallback).
 *   2. Defringe the alpha mask by 1 px.
 *   3. Resize to the Magnific standard: >= 2050 px per side and >= 4.2 MP
 *      (upscale only, high-quality canvas smoothing).
 *   4. Build a layered PSD: "Objek" (transparent subject, visible, on top)
 *      + "Background" (solid white, hidden, below) — RGB 8-bit, no PSB.
 *   5. Build a white-background JPG at quality 0.95.
 *
 * What this does NOT do (Photoshop-only features, no browser equivalent):
 *   - No Content-Aware Fill: the Background layer is solid white, not inpainted.
 *   - No Photoshop "Select Subject" AI: the AI here is @imgly/background-removal
 *     (ONNX/WASM, model downloaded on first use, ~30-45 MB, then cached).
 *     NOTE: @imgly 1.7.0 requires onnxruntime-web EXACTLY 1.21.0 — a newer
 *     1.x breaks session creation ("_OrtGetInputOutputMetadata is not a
 *     function") because the JS runtime no longer matches imgly's 1.21-era
 *     WASM from its CDN. Both are pinned exactly in package.json.
 *   - No TIFF / PSD input: browsers cannot decode those reliably.
 */

export type PsdRemovalMethod = 'ai' | 'warna-putih';

export interface PsdTransparentSettings {
  method: PsdRemovalMethod;
  defringe: boolean;
  /** JPEG quality 0..1, default 0.95 (Photoshop quality 12 ≈ max). */
  jpgQuality?: number;
}

export interface PsdJpgResult {
  psdBlob: Blob;
  jpgBlob: Blob;
  /** Object URL of the transparent subject (PNG) for the checkerboard preview. */
  previewUrl: string;
  width: number;
  height: number;
  megapixels: number;
  /** Which removal actually ran — 'warna-putih' when AI failed and fell back. */
  method: 'ai' | 'warna-putih';
  aiFallbackReason?: string;
}

export const MAGNIFIC_MIN_SIDE = 2050;
export const MAGNIFIC_MIN_AREA = 4_200_000;

/**
 * Magnific resize math (upscale only): the smallest scale that satisfies
 * both the per-side minimum and the total-area minimum.
 */
export function calculateMagnificDimensions(
  origW: number,
  origH: number
): { width: number; height: number; megapixels: number; scale: number } {
  const w = origW > 0 ? origW : 1;
  const h = origH > 0 ? origH : 1;
  const scale = Math.max(
    1,
    MAGNIFIC_MIN_SIDE / w,
    MAGNIFIC_MIN_SIDE / h,
    Math.sqrt(MAGNIFIC_MIN_AREA / (w * h))
  );
  const width = Math.ceil(w * scale);
  const height = Math.ceil(h * scale);
  return {
    width,
    height,
    megapixels: Number(((width * height) / 1_000_000).toFixed(2)),
    scale,
  };
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gagal memuat gambar ke canvas'));
    };
    img.src = url;
  });
}

function canvasFromImage(img: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context tidak tersedia');
  ctx.drawImage(img, 0, 0);
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Gagal membuat blob ${type}`));
      },
      type,
      quality
    );
  });
}

/**
 * Defringe 1 px: erode the alpha mask by one pixel. A pixel that is opaque
 * but touches a fully transparent neighbour (4-connected) becomes fully
 * transparent, removing the thin white fringe at the subject edge.
 * Fully opaque interior pixels are untouched.
 */
export function defringeAlpha(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) alpha[i] = data[i * 4 + 3];

  const idx = (x: number, y: number) => y * w + x;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (alpha[idx(x, y)] === 0) continue;
      const touchesTransparent =
        x === 0 ||
        y === 0 ||
        x === w - 1 ||
        y === h - 1 ||
        alpha[idx(x - 1, y)] === 0 ||
        alpha[idx(x + 1, y)] === 0 ||
        alpha[idx(x, y - 1)] === 0 ||
        alpha[idx(x, y + 1)] === 0;
      if (touchesTransparent) {
        data[idx(x, y) * 4 + 3] = 0;
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

function resizeCanvas(
  src: HTMLCanvasElement,
  targetW: number,
  targetH: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context tidak tersedia');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, targetW, targetH);
  return canvas;
}

async function removeBackgroundAi(
  file: File,
  onProgress?: (key: string, current: number, total: number) => void
): Promise<HTMLCanvasElement> {
  // Dynamic import only: the ONNX/WASM stack (~30-45 MB model on first use)
  // must not land in the main bundle.
  const { removeBackground } = await import('@imgly/background-removal');
  const blob = await removeBackground(file, {
    // isnet_quint8 (~40 MB) instead of the default isnet_fp16 (~80 MB):
    // half the first-run download, so it is far less likely to stall on a
    // slow connection. Quality is slightly lower than fp16, still fine
    // for product shots; the white-colour fallback remains available.
    model: 'isnet_quint8',
    output: { format: 'image/png', quality: 1 },
    progress: onProgress
      ? (key, current, total) => onProgress(key, current, total)
      : undefined,
  });
  const img = await loadImageFromBlob(blob);
  return canvasFromImage(img);
}

async function removeBackgroundColour(file: File): Promise<HTMLCanvasElement> {
  const { removeImageBackground } = await import('./bgRemoverEngine');
  const { blob } = await removeImageBackground(file, {
    removeWhite: true,
    customColor: '',
  });
  const img = await loadImageFromBlob(blob);
  return canvasFromImage(img);
}

async function buildPsdBlob(
  subjectCanvas: HTMLCanvasElement,
  width: number,
  height: number
): Promise<Blob> {
  // Dynamic import only: ag-psd is only needed when this tab runs.
  const { writePsd } = await import('ag-psd');

  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = width;
  bgCanvas.height = height;
  const bgCtx = bgCanvas.getContext('2d');
  if (!bgCtx) throw new Error('Canvas 2D context tidak tersedia');
  bgCtx.fillStyle = '#ffffff';
  bgCtx.fillRect(0, 0, width, height);

  // Composite = the visible layers only (Background is hidden), i.e. the
  // transparent subject. ag-psd does not re-render the composite for us.
  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = width;
  compositeCanvas.height = height;
  const compCtx = compositeCanvas.getContext('2d');
  if (!compCtx) throw new Error('Canvas 2D context tidak tersedia');
  compCtx.drawImage(subjectCanvas, 0, 0);

  const buffer = writePsd(
    {
      width,
      height,
      colorMode: 3, // RGB
      bitsPerChannel: 8,
      canvas: compositeCanvas,
      // ag-psd lists children top-to-bottom: Objek on top, Background below.
      children: [
        {
          name: 'Objek',
          canvas: subjectCanvas,
          top: 0,
          left: 0,
          bottom: height,
          right: width,
          opacity: 1,
          blendMode: 'normal',
        },
        {
          name: 'Background',
          canvas: bgCanvas,
          hidden: true,
          top: 0,
          left: 0,
          bottom: height,
          right: width,
          opacity: 1,
          blendMode: 'normal',
        },
      ],
    },
    { generateThumbnail: true }
  );
  return new Blob([buffer], { type: 'image/vnd.adobe.photoshop' });
}

/**
 * Full pipeline for one image file. Throws on failure; the caller decides
 * whether to retry. AI failure falls back to the white-colour remover and
 * reports it via `method` / `aiFallbackReason` — never silently as AI.
 */
export async function processImageToPsdJpg(
  file: File,
  settings: PsdTransparentSettings,
  onProgress?: (key: string, current: number, total: number) => void
): Promise<PsdJpgResult> {
  const jpgQuality = settings.jpgQuality ?? 0.95;

  // 1. Load the original to learn its natural size.
  const originalImg = await loadImageFromBlob(file);
  const origW = originalImg.naturalWidth || originalImg.width;
  const origH = originalImg.naturalHeight || originalImg.height;
  if (!origW || !origH) throw new Error('Ukuran gambar tidak terbaca');

  // 2. Remove the background.
  let subjectCanvas: HTMLCanvasElement;
  let method: 'ai' | 'warna-putih' = settings.method;
  let aiFallbackReason: string | undefined;
  if (settings.method === 'ai') {
    try {
      subjectCanvas = await removeBackgroundAi(file, onProgress);
    } catch (err) {
      aiFallbackReason =
        err instanceof Error ? err.message : 'Model AI gagal dimuat';
      method = 'warna-putih';
      subjectCanvas = await removeBackgroundColour(file);
    }
  } else {
    subjectCanvas = await removeBackgroundColour(file);
  }

  // 3. Defringe 1 px.
  if (settings.defringe) defringeAlpha(subjectCanvas);

  // 4. Resize to Magnific (upscale only).
  const { width, height, megapixels } = calculateMagnificDimensions(origW, origH);
  const resizedSubject =
    width === subjectCanvas.width && height === subjectCanvas.height
      ? subjectCanvas
      : resizeCanvas(subjectCanvas, width, height);

  // 5. Layered PSD (Objek transparan + Background putih tersembunyi).
  const psdBlob = await buildPsdBlob(resizedSubject, width, height);

  // 6. JPG on solid white, max quality.
  const jpgCanvas = document.createElement('canvas');
  jpgCanvas.width = width;
  jpgCanvas.height = height;
  const jpgCtx = jpgCanvas.getContext('2d');
  if (!jpgCtx) throw new Error('Canvas 2D context tidak tersedia');
  jpgCtx.fillStyle = '#ffffff';
  jpgCtx.fillRect(0, 0, width, height);
  jpgCtx.drawImage(resizedSubject, 0, 0);
  const jpgBlob = await canvasToBlob(jpgCanvas, 'image/jpeg', jpgQuality);

  // Preview: transparent subject as PNG.
  const previewBlob = await canvasToBlob(resizedSubject, 'image/png');
  const previewUrl = URL.createObjectURL(previewBlob);

  return {
    psdBlob,
    jpgBlob,
    previewUrl,
    width,
    height,
    megapixels,
    method,
    aiFallbackReason,
  };
}
