/**
 * PSD Transparan Engine — port of the Photoshop ExtendScript
 * "SCRIPT_PSD_TRANSPARENT_PUTIH.js" to a pure browser workflow.
 *
 * Per input image:
 *   1. Remove the background (AI subject detection, or white-colour fallback).
 *   2. Defringe the alpha mask by 1 px.
 *   3. Resize to the Magnific standard: >= 2050 px per side and >= 4.2 MP
 *      (upscale only, high-quality canvas smoothing).
 *   4. Build a layered PSD: optional "Editable Text" (a real Photoshop
 *      type layer, visible, on top) + "Objek" (transparent subject,
 *      visible) + "Background" (solid white, hidden, below) — RGB 8-bit,
 *      no PSB. The text layer also carries a raster preview of the text
 *      so the file displays correctly before Photoshop re-renders it.
 *   5. Build a white-background JPG at quality 0.95 (and a transparent
 *      PNG), optionally with the same text drawn in.
 *
 * What this does NOT do (Photoshop-only features, no browser equivalent):
 *   - No Content-Aware Fill: the Background layer is solid white, not inpainted.
 *   - No Photoshop "Select Subject" AI: the AI here is @imgly/background-removal
 *     (ONNX/WASM, model downloaded on first use, ~80 MB, then cached).
 *     After AI removal, isolated mask speckles are cleaned up (see
 *     cleanIsolatedAlpha) before the 1 px defringe.
 *     NOTE: @imgly 1.7.0 requires onnxruntime-web EXACTLY 1.21.0 — a newer
 *     1.x breaks session creation ("_OrtGetInputOutputMetadata is not a
 *     function") because the JS runtime no longer matches imgly's 1.21-era
 *     WASM from its CDN. Both are pinned exactly in package.json.
 *   - No TIFF / PSD input: browsers cannot decode those reliably.
 */

export type PsdRemovalMethod = 'ai' | 'warna-putih';

export type PsdTextFont = 'arial' | 'times' | 'georgia' | 'verdana' | 'impact';
export type PsdTextPosition = 'top' | 'center' | 'bottom';
export type PsdTextAlignment = 'left' | 'center' | 'right';

export interface PsdEditableTextSettings {
  enabled: boolean;
  /** The additional text. May contain line breaks. */
  text: string;
  font: PsdTextFont;
  /** Font size as a percentage of the output width (scales per image). */
  fontSizePercent: number;
  bold: boolean;
  /** Hex colour, e.g. '#111111'. */
  color: string;
  position: PsdTextPosition;
  alignment: PsdTextAlignment;
  /** Also draw the text into the JPG, PNG and preview (PSD always has it). */
  includeInRaster: boolean;
}

export interface PsdTransparentSettings {
  method: PsdRemovalMethod;
  defringe: boolean;
  /** JPEG quality 0..1, default 0.95 (Photoshop quality 12 ≈ max). */
  jpgQuality?: number;
  /** Optional editable text layer for the PSD. */
  editableText?: PsdEditableTextSettings;
}

export interface PsdJpgResult {
  psdBlob: Blob;
  jpgBlob: Blob;
  /** Transparent subject as a full-size PNG (same Magnific dimensions). */
  pngBlob: Blob;
  /** Object URL of the transparent subject (PNG) for the checkerboard preview. */
  previewUrl: string;
  width: number;
  height: number;
  megapixels: number;
  /** Which removal actually ran — 'warna-putih' when AI failed and fell back. */
  method: 'ai' | 'warna-putih';
  aiFallbackReason?: string;
  /** True when the PSD contains the editable text layer. */
  hasEditableText: boolean;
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

/**
 * Remove isolated AI-mask noise: speckles / splash-like blobs that are not
 * connected to the main subject. The AI mask (especially on large photos)
 * often leaves small disconnected alpha clusters floating around the
 * subject; defringe alone cannot remove them because they are not on the
 * subject's edge.
 *
 * Works on a downscaled copy (max 640 px side) so labelling is fast even
 * for 17 MP images, then applies the result at full resolution: a pixel is
 * kept only if it belongs to a connected component at least 5% as large as
 * the largest component. Faint pixels (alpha < 30) are dropped too.
 */
export function cleanIsolatedAlpha(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const maxDim = 640;
  const scale = Math.max(1, Math.max(w, h) / maxDim);
  const dw = Math.max(1, Math.floor(w / scale));
  const dh = Math.max(1, Math.floor(h / scale));

  // Downscaled foreground mask (alpha >= 64), sampled at cell centres.
  const fg = new Uint8Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(w - 1, Math.floor(x * scale + scale / 2));
      const sy = Math.min(h - 1, Math.floor(y * scale + scale / 2));
      if (data[(sy * w + sx) * 4 + 3] >= 64) fg[y * dw + x] = 1;
    }
  }

  // Label 4-connected components with an iterative flood fill.
  const labels = new Int32Array(dw * dh).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < dw * dh; i++) {
    if (!fg[i] || labels[i] !== -1) continue;
    const id = sizes.length;
    let size = 0;
    stack.push(i);
    labels[i] = id;
    while (stack.length > 0) {
      const cur = stack.pop() as number;
      size++;
      const cx = cur % dw;
      const cy = Math.floor(cur / dw);
      if (cx > 0 && fg[cur - 1] && labels[cur - 1] === -1) {
        labels[cur - 1] = id;
        stack.push(cur - 1);
      }
      if (cx < dw - 1 && fg[cur + 1] && labels[cur + 1] === -1) {
        labels[cur + 1] = id;
        stack.push(cur + 1);
      }
      if (cy > 0 && fg[cur - dw] && labels[cur - dw] === -1) {
        labels[cur - dw] = id;
        stack.push(cur - dw);
      }
      if (cy < dh - 1 && fg[cur + dw] && labels[cur + dw] === -1) {
        labels[cur + dw] = id;
        stack.push(cur + dw);
      }
    }
    sizes.push(size);
  }
  if (sizes.length === 0) return;
  const largest = Math.max(...sizes);
  const keepMin = Math.max(1, largest * 0.05);
  const keep = new Uint8Array(sizes.length);
  for (let i = 0; i < sizes.length; i++) {
    if (sizes[i] >= keepMin) keep[i] = 1;
  }

  // Apply at full resolution.
  for (let y = 0; y < h; y++) {
    const cy = Math.min(dh - 1, Math.floor(y / scale));
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      if (data[p + 3] < 30) {
        data[p + 3] = 0;
        continue;
      }
      const cx = Math.min(dw - 1, Math.floor(x / scale));
      const id = labels[cy * dw + cx];
      if (id === -1 || !keep[id]) data[p + 3] = 0;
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
    // isnet_fp16 (~80 MB, the library default): the cleaner mask. The
    // smaller isnet_quint8 (~40 MB) was tried first because it downloads
    // faster, but on real product photos its mask left noisy speckles /
    // splash-like blobs around the subject. The larger download is worth
    // it for a clean cutout; it is cached after the first use.
    model: 'isnet_fp16',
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

/**
 * Font choices offered for the editable text. `css` is used to rasterise
 * the preview in the browser; `psd` / `psdBold` are the PostScript names
 * Photoshop looks up for the type layer. Only widely available fonts are
 * offered so the layer does not open with a missing-font substitution on
 * most machines.
 */
const PSD_TEXT_FONTS: Record<
  PsdTextFont,
  { css: string; psd: string; psdBold: string }
> = {
  arial: { css: 'Arial, Helvetica, sans-serif', psd: 'ArialMT', psdBold: 'Arial-BoldMT' },
  times: {
    css: '"Times New Roman", Times, serif',
    psd: 'TimesNewRomanPSMT',
    psdBold: 'TimesNewRomanPS-BoldMT',
  },
  georgia: { css: 'Georgia, serif', psd: 'Georgia', psdBold: 'Georgia-Bold' },
  verdana: { css: 'Verdana, Geneva, sans-serif', psd: 'Verdana', psdBold: 'Verdana-Bold' },
  impact: { css: 'Impact, "Arial Black", sans-serif', psd: 'Impact', psdBold: 'Impact' },
};

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return { r: 17, g: 17, b: 17 };
  const value = parseInt(match[1], 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

interface RenderedEditableText {
  /** Full-size transparent canvas with the text drawn (for JPG/PNG/composite). */
  canvas: HTMLCanvasElement;
  /** Text as stored in the PSD type layer (wrapped lines). */
  text: string;
  /** Anchor point of the first line's baseline (Photoshop point text). */
  anchorX: number;
  baselineY: number;
  /** Cropped raster of the text block + its placement, for the PSD layer. */
  layerCanvas: HTMLCanvasElement;
  layerLeft: number;
  layerTop: number;
  layerRight: number;
  layerBottom: number;
  fontSize: number;
  lineHeight: number;
}

/**
 * Rasterise the additional text at output size. Long lines are wrapped to
 * 90% of the width; the wrapped text is what gets stored in the PSD type
 * layer so Photoshop shows the same layout when the layer is edited.
 * Returns null when there is no text to draw.
 */
function renderEditableText(
  settings: PsdEditableTextSettings,
  width: number,
  height: number
): RenderedEditableText | null {
  const rawText = settings.text.replace(/\r\n/g, '\n').trim();
  if (!settings.enabled || !rawText) return null;

  const font = PSD_TEXT_FONTS[settings.font] || PSD_TEXT_FONTS.arial;
  const percent = Math.min(30, Math.max(1, settings.fontSizePercent || 6));
  let fontSize = Math.max(12, Math.round((width * percent) / 100));
  const maxTextWidth = width * 0.9;
  const marginX = width * 0.05;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context tidak tersedia');

  const applyFont = () => {
    ctx.font = `${settings.bold ? '700 ' : ''}${fontSize}px ${font.css}`;
  };
  applyFont();

  // Wrap each user line to the available width.
  const lines: string[] = [];
  for (const paragraph of rawText.split('\n')) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (const word of words.slice(1)) {
      const candidate = `${current} ${word}`;
      if (ctx.measureText(candidate).width <= maxTextWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    lines.push(current);
  }

  // A single very long word can still overflow — shrink to fit.
  let maxLineWidth = Math.max(...lines.map((line) => ctx.measureText(line).width), 1);
  if (maxLineWidth > maxTextWidth) {
    fontSize = Math.max(12, Math.floor((fontSize * maxTextWidth) / maxLineWidth));
    applyFont();
    maxLineWidth = Math.max(...lines.map((line) => ctx.measureText(line).width), 1);
  }

  const lineHeight = Math.round(fontSize * 1.2);
  const blockHeight = lineHeight * lines.length;
  const marginY = height * 0.05;
  const blockTop =
    settings.position === 'top'
      ? marginY
      : settings.position === 'center'
        ? Math.max(0, (height - blockHeight) / 2)
        : Math.max(0, height - marginY - blockHeight);
  const anchorX =
    settings.alignment === 'left'
      ? marginX
      : settings.alignment === 'right'
        ? width - marginX
        : width / 2;
  const baselineY = blockTop + fontSize * 0.85;

  ctx.fillStyle = settings.color || '#111111';
  ctx.textAlign = settings.alignment;
  ctx.textBaseline = 'alphabetic';
  lines.forEach((line, i) => {
    if (line) ctx.fillText(line, anchorX, baselineY + i * lineHeight);
  });

  // Crop the text block (with padding) for the PSD layer raster.
  const blockLeft =
    settings.alignment === 'left'
      ? marginX
      : settings.alignment === 'right'
        ? width - marginX - maxLineWidth
        : (width - maxLineWidth) / 2;
  const pad = Math.ceil(fontSize * 0.3);
  const layerLeft = Math.max(0, Math.floor(blockLeft - pad));
  const layerTop = Math.max(0, Math.floor(blockTop - pad));
  const layerRight = Math.min(width, Math.ceil(blockLeft + maxLineWidth + pad));
  const layerBottom = Math.min(height, Math.ceil(blockTop + blockHeight + pad));
  const layerCanvas = document.createElement('canvas');
  layerCanvas.width = Math.max(1, layerRight - layerLeft);
  layerCanvas.height = Math.max(1, layerBottom - layerTop);
  const layerCtx = layerCanvas.getContext('2d');
  if (!layerCtx) throw new Error('Canvas 2D context tidak tersedia');
  layerCtx.drawImage(canvas, -layerLeft, -layerTop);

  return {
    canvas,
    text: lines.join('\n'),
    anchorX,
    baselineY,
    layerCanvas,
    layerLeft,
    layerTop,
    layerRight,
    layerBottom,
    fontSize,
    lineHeight,
  };
}

async function buildPsdBlob(
  subjectCanvas: HTMLCanvasElement,
  width: number,
  height: number,
  editableText?: { settings: PsdEditableTextSettings; rendered: RenderedEditableText } | null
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
  // transparent subject plus the editable text when present. ag-psd does
  // not re-render the composite for us.
  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = width;
  compositeCanvas.height = height;
  const compCtx = compositeCanvas.getContext('2d');
  if (!compCtx) throw new Error('Canvas 2D context tidak tersedia');
  compCtx.drawImage(subjectCanvas, 0, 0);
  if (editableText) compCtx.drawImage(editableText.rendered.canvas, 0, 0);

  // Editable text = a real Photoshop type layer (double-click the T icon
  // to edit the words), with a raster preview attached so the file shows
  // the text correctly even before Photoshop re-renders the layer.
  const textLayer = editableText
    ? (() => {
        const { settings: textSettings, rendered } = editableText;
        const font = PSD_TEXT_FONTS[textSettings.font] || PSD_TEXT_FONTS.arial;
        return {
          name: 'Editable Text',
          canvas: rendered.layerCanvas,
          top: rendered.layerTop,
          left: rendered.layerLeft,
          bottom: rendered.layerBottom,
          right: rendered.layerRight,
          opacity: 1,
          blendMode: 'normal' as const,
          text: {
            text: rendered.text,
            transform: [1, 0, 0, 1, rendered.anchorX, rendered.baselineY],
            shapeType: 'point' as const,
            pointBase: [0, 0],
            antiAlias: 'sharp' as const,
            style: {
              font: { name: textSettings.bold ? font.psdBold : font.psd },
              fontSize: rendered.fontSize,
              leading: rendered.lineHeight,
              fauxBold: textSettings.bold && font.psdBold === font.psd,
              fillColor: hexToRgb(textSettings.color),
            },
            paragraphStyle: {
              justification: textSettings.alignment,
            },
          },
        };
      })()
    : null;

  const buffer = writePsd(
    {
      width,
      height,
      colorMode: 3, // RGB
      bitsPerChannel: 8,
      canvas: compositeCanvas,
      // ag-psd lists children top-to-bottom: Editable Text on top, then
      // Objek, Background below.
      children: [
        ...(textLayer ? [textLayer] : []),
        {
          name: 'Objek',
          canvas: subjectCanvas,
          top: 0,
          left: 0,
          bottom: height,
          right: width,
          opacity: 1,
          blendMode: 'normal' as const,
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
          blendMode: 'normal' as const,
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

  // 3. Clean up AI-mask noise, then defringe 1 px.
  // Only for the AI path: the colour fallback has no such speckles.
  if (method === 'ai') cleanIsolatedAlpha(subjectCanvas);
  if (settings.defringe) defringeAlpha(subjectCanvas);

  // 4. Resize to Magnific (upscale only).
  const { width, height, megapixels } = calculateMagnificDimensions(origW, origH);
  const resizedSubject =
    width === subjectCanvas.width && height === subjectCanvas.height
      ? subjectCanvas
      : resizeCanvas(subjectCanvas, width, height);

  // 5. Optional additional text, as an editable type layer in the PSD.
  const textSettings = settings.editableText;
  const renderedText = textSettings
    ? renderEditableText(textSettings, width, height)
    : null;
  const editableText =
    textSettings && renderedText
      ? { settings: textSettings, rendered: renderedText }
      : null;
  const drawTextInRaster = !!(editableText && textSettings?.includeInRaster);

  // 6. Layered PSD (Editable Text + Objek transparan + Background putih
  // tersembunyi).
  const psdBlob = await buildPsdBlob(resizedSubject, width, height, editableText);

  // 7. JPG on solid white, max quality.
  const jpgCanvas = document.createElement('canvas');
  jpgCanvas.width = width;
  jpgCanvas.height = height;
  const jpgCtx = jpgCanvas.getContext('2d');
  if (!jpgCtx) throw new Error('Canvas 2D context tidak tersedia');
  jpgCtx.fillStyle = '#ffffff';
  jpgCtx.fillRect(0, 0, width, height);
  jpgCtx.drawImage(resizedSubject, 0, 0);
  if (drawTextInRaster && renderedText) jpgCtx.drawImage(renderedText.canvas, 0, 0);
  const jpgBlob = await canvasToBlob(jpgCanvas, 'image/jpeg', jpgQuality);

  // Transparent PNG (full Magnific size) — also used for the preview.
  let pngCanvas = resizedSubject;
  if (drawTextInRaster && renderedText) {
    pngCanvas = document.createElement('canvas');
    pngCanvas.width = width;
    pngCanvas.height = height;
    const pngCtx = pngCanvas.getContext('2d');
    if (!pngCtx) throw new Error('Canvas 2D context tidak tersedia');
    pngCtx.drawImage(resizedSubject, 0, 0);
    pngCtx.drawImage(renderedText.canvas, 0, 0);
  }
  const previewBlob = await canvasToBlob(pngCanvas, 'image/png');
  const previewUrl = URL.createObjectURL(previewBlob);

  return {
    psdBlob,
    jpgBlob,
    pngBlob: previewBlob,
    previewUrl,
    width,
    height,
    megapixels,
    method,
    aiFallbackReason,
    hasEditableText: !!editableText,
  };
}
