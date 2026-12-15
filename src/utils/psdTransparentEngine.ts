/**
 * PSD Transparan Engine — port of the Photoshop ExtendScript
 * "SCRIPT_PSD_TRANSPARENT_PUTIH.js" to a pure browser workflow.
 *
 * Per input image, one of three modes:
 *   - 'remove-background': remove the background (AI subject detection, or
 *     white-colour fallback), clean edges (defringe + halo removal),
 *     "Objek" transparent layer as an embedded Smart Object (double-click
 *     in Photoshop opens the cut-out as its own document) + solid-white
 *     "Background" hidden below.
 *   - 'editable-text-only': keep the original image whole as the "Gambar"
 *     layer — the background is NOT removed — and only add the text.
 *   - 'blank-space': a blank canvas (white or transparent "Blank Space"
 *     layer) with only the text; the input image only sets the size.
 *   In the first two modes an extra blank strip can be added above or
 *   below the image ("blank space") so the text has empty room.
 *   Resize to the Magnific standard: >= 2050 px per side and >= 4.2 MP
 *   (upscale only, high-quality canvas smoothing).
 *   Build a layered PSD: optional "Editable Text" (a real Photoshop type
 *   layer, visible, on top) + the mode's layers — RGB 8-bit, no PSB. The
 *   text layer also carries a raster preview of the text so the file
 *   displays correctly before Photoshop re-renders it.
 *   Build a white-background JPG at quality 0.95 (and a PNG), optionally
 *   with the same text drawn in.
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

/** What the PSD is built from. */
export type PsdMode = 'remove-background' | 'editable-text-only' | 'blank-space';

export type PsdBlankColor = 'white' | 'transparent';

export interface PsdBlankSpaceSettings {
  /** Add an extra blank strip above/below the image for the text. */
  enabled: boolean;
  position: 'top' | 'bottom';
  /** Strip height as a percentage of the image height. */
  heightPercent: number;
  /** Fill of the blank strip / blank canvas. JPG is always white-filled. */
  color: PsdBlankColor;
}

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
  /** Default 'remove-background' (the original workflow). */
  mode?: PsdMode;
  /**
   * In 'remove-background' mode, make the "Objek" result layer an
   * embedded Smart Object. Default true.
   */
  smartObject?: boolean;
  /** Extra blank strip, or the blank canvas fill in 'blank-space' mode. */
  blankSpace?: PsdBlankSpaceSettings;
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
  /** Mode that actually ran. */
  mode: PsdMode;
  /** True when the PSD result layer is an embedded Smart Object. */
  hasSmartObject: boolean;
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
 * Clean subject edges ("pinggiran bersih") on raw RGBA pixels:
 *  - faint fringe alpha (< 24) is dropped completely;
 *  - semi-transparent edge alpha is contrast-stretched so the soft halo
 *    band left by the AI mask becomes a tighter edge;
 *  - the colour of semi-transparent edge pixels (often blended with the
 *    old background, e.g. a white halo) is replaced by the colour of the
 *    nearest solid interior pixels, keeping the alpha — the standard
 *    edge-colour decontamination trick, without eating thin detail the
 *    way extra erosion would.
 * Solid interior pixels are untouched.
 */
export function cleanEdgePixels(data: Uint8ClampedArray, w: number, h: number): void {
  const total = w * h;
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const a = data[p + 3];
    if (a < 24) {
      data[p + 3] = 0;
    } else if (a < 255) {
      data[p + 3] = Math.min(255, Math.round(((a - 24) * 255) / 207));
    }
  }
  // Two passes of colour extension from solid neighbours into the
  // semi-transparent band.
  for (let pass = 0; pass < 2; pass++) {
    const src = new Uint8ClampedArray(data);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const p = i * 4;
        const a = src[p + 3];
        if (a === 0 || a >= 250) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        const neighbours = [
          x > 0 ? i - 1 : -1,
          x < w - 1 ? i + 1 : -1,
          y > 0 ? i - w : -1,
          y < h - 1 ? i + w : -1,
        ];
        for (const j of neighbours) {
          if (j < 0) continue;
          const q = j * 4;
          if (src[q + 3] >= 250) {
            r += src[q];
            g += src[q + 1];
            b += src[q + 2];
            n++;
          }
        }
        if (n > 0) {
          data[p] = Math.round(r / n);
          data[p + 1] = Math.round(g / n);
          data[p + 2] = Math.round(b / n);
        }
      }
    }
  }
}

/** Canvas wrapper for cleanEdgePixels. */
export function cleanEdges(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  cleanEdgePixels(imgData.data, canvas.width, canvas.height);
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
  height: number,
  /** Vertical strip the text is placed in (the blank space, if any). */
  area?: { top: number; height: number }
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
  const areaTop = area ? area.top : 0;
  const areaHeight = area ? area.height : height;
  const marginY = areaHeight * 0.05;
  const blockTop =
    settings.position === 'top'
      ? areaTop + marginY
      : settings.position === 'center'
        ? areaTop + Math.max(0, (areaHeight - blockHeight) / 2)
        : areaTop + Math.max(0, areaHeight - marginY - blockHeight);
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

interface PsdBaseLayer {
  name: string;
  canvas: HTMLCanvasElement;
  top: number;
  left: number;
  bottom: number;
  right: number;
  hidden?: boolean;
  /** Embed this layer as a Photoshop Smart Object (placed layer). */
  smartObject?: boolean;
}

function newGuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  // Fallback GUID (ag-psd requires the GUID format for placed layers).
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function solidCanvas(width: number, height: number, color: string | null): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  if (color) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context tidak tersedia');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

async function buildPsdBlob(
  width: number,
  height: number,
  /** Layers below the text, top-to-bottom (ag-psd order). */
  baseLayers: PsdBaseLayer[],
  /** Visible-layers composite; ag-psd does not re-render it for us. */
  compositeCanvas: HTMLCanvasElement,
  editableText?: { settings: PsdEditableTextSettings; rendered: RenderedEditableText } | null
): Promise<Blob> {
  // Dynamic import only: ag-psd is only needed when this tab runs.
  const { writePsd } = await import('ag-psd');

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

  // Smart Object layers: the layer's own canvas is also written as an
  // embedded PSD document (linked file), and the layer becomes a placed
  // layer pointing at it — in Photoshop it shows the Smart Object icon
  // and double-clicking opens the cut-out as its own document.
  const linkedFiles: {
    id: string;
    name: string;
    type: string;
    creator: string;
    data: Uint8Array;
  }[] = [];
  const placedLayers = baseLayers.map((layer) => {
    const base = {
      name: layer.name,
      canvas: layer.canvas,
      hidden: layer.hidden,
      top: layer.top,
      left: layer.left,
      bottom: layer.bottom,
      right: layer.right,
      opacity: 1,
      blendMode: 'normal' as const,
    };
    if (!layer.smartObject) return base;
    const layerWidth = Math.max(1, layer.right - layer.left);
    const layerHeight = Math.max(1, layer.bottom - layer.top);
    const innerBuffer = writePsd(
      {
        width: layerWidth,
        height: layerHeight,
        colorMode: 3, // RGB
        bitsPerChannel: 8,
        canvas: layer.canvas,
        children: [
          {
            name: layer.name,
            canvas: layer.canvas,
            top: 0,
            left: 0,
            bottom: layerHeight,
            right: layerWidth,
            opacity: 1,
            blendMode: 'normal' as const,
          },
        ],
      },
      { generateThumbnail: true }
    );
    const id = newGuid();
    linkedFiles.push({
      id,
      name: `${layer.name}.psd`,
      type: '8BPB',
      creator: '8BIM',
      data: new Uint8Array(innerBuffer),
    });
    return {
      ...base,
      placedLayer: {
        id,
        placed: id,
        type: 'raster' as const,
        // Transform corners: top-left, top-right, bottom-right, bottom-left.
        transform: [
          layer.left,
          layer.top,
          layer.right,
          layer.top,
          layer.right,
          layer.bottom,
          layer.left,
          layer.bottom,
        ],
        width: layerWidth,
        height: layerHeight,
        resolution: { units: 'Density' as const, value: 72 },
      },
    };
  });

  const buffer = writePsd(
    {
      width,
      height,
      colorMode: 3, // RGB
      bitsPerChannel: 8,
      canvas: compositeCanvas,
      ...(linkedFiles.length > 0 ? { linkedFiles } : {}),
      // ag-psd lists children top-to-bottom: Editable Text on top, then
      // the mode's layers below it.
      children: [...(textLayer ? [textLayer] : []), ...placedLayers],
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

  const mode: PsdMode = settings.mode ?? 'remove-background';
  const blank = settings.blankSpace;
  const blankColor: PsdBlankColor = blank?.color ?? 'white';

  // 2. Base image at Magnific size, depending on the mode. Only
  // 'remove-background' runs background removal; 'editable-text-only'
  // keeps the original image whole (background NOT removed) and
  // 'blank-space' discards the image content, keeping only its size.
  const magnific = calculateMagnificDimensions(origW, origH);
  const baseWidth = magnific.width;
  const baseHeight = magnific.height;

  let method: 'ai' | 'warna-putih' = settings.method;
  let aiFallbackReason: string | undefined;
  let baseCanvas: HTMLCanvasElement | null = null;

  if (mode === 'remove-background') {
    let subjectCanvas: HTMLCanvasElement;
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
    // Clean up AI-mask noise, then clean edges: defringe 1 px plus halo
    // removal (faint alpha dropped, edge colour decontaminated). Only
    // the isolated-speckle cleanup is AI-only; the colour fallback has
    // no such speckles but still benefits from clean edges.
    if (method === 'ai') cleanIsolatedAlpha(subjectCanvas);
    if (settings.defringe) {
      defringeAlpha(subjectCanvas);
      cleanEdges(subjectCanvas);
    }
    baseCanvas =
      baseWidth === subjectCanvas.width && baseHeight === subjectCanvas.height
        ? subjectCanvas
        : resizeCanvas(subjectCanvas, baseWidth, baseHeight);
    // Upscaling softens the edge again and spreads a faint halo; run the
    // (non-eroding) edge cleanup once more at output size.
    if (settings.defringe && baseCanvas !== subjectCanvas) cleanEdges(baseCanvas);
  } else if (mode === 'editable-text-only') {
    const originalCanvas = canvasFromImage(originalImg);
    baseCanvas =
      baseWidth === originalCanvas.width && baseHeight === originalCanvas.height
        ? originalCanvas
        : resizeCanvas(originalCanvas, baseWidth, baseHeight);
  }

  // 3. Optional extra blank strip above/below the image, so the text has
  // empty room instead of covering the picture. In 'blank-space' mode the
  // whole canvas is already blank, so no strip is added.
  const addBlankStrip = mode !== 'blank-space' && !!blank?.enabled;
  const blankStripHeight = addBlankStrip
    ? Math.max(1, Math.round((baseHeight * Math.min(80, Math.max(5, blank?.heightPercent ?? 20))) / 100))
    : 0;
  const width = baseWidth;
  const height = baseHeight + blankStripHeight;
  const megapixels = Number(((width * height) / 1_000_000).toFixed(2));
  const imageTop = addBlankStrip && blank?.position === 'top' ? blankStripHeight : 0;
  const blankStripTop = addBlankStrip && blank?.position === 'bottom' ? baseHeight : 0;

  // 4. Optional additional text, as an editable type layer in the PSD.
  // With a blank strip, the text is placed inside that strip.
  const textSettings = settings.editableText;
  const renderedText = textSettings
    ? renderEditableText(
        textSettings,
        width,
        height,
        addBlankStrip ? { top: blankStripTop, height: blankStripHeight } : undefined
      )
    : null;
  const editableText =
    textSettings && renderedText
      ? { settings: textSettings, rendered: renderedText }
      : null;
  const drawTextInRaster = !!(editableText && textSettings?.includeInRaster);

  // 5. Layers below the text (top-to-bottom) + visible composite.
  const baseLayers: PsdBaseLayer[] = [];
  const compositeCanvas = solidCanvas(width, height, null);
  const compCtx = compositeCanvas.getContext('2d');
  if (!compCtx) throw new Error('Canvas 2D context tidak tersedia');

  if (mode === 'blank-space') {
    const blankCanvas = solidCanvas(
      width,
      height,
      blankColor === 'white' ? '#ffffff' : null
    );
    baseLayers.push({
      name: 'Blank Space',
      canvas: blankCanvas,
      top: 0,
      left: 0,
      bottom: height,
      right: width,
    });
    compCtx.drawImage(blankCanvas, 0, 0);
  } else if (baseCanvas) {
    baseLayers.push({
      name: mode === 'remove-background' ? 'Objek' : 'Gambar',
      canvas: baseCanvas,
      top: imageTop,
      left: 0,
      bottom: imageTop + baseHeight,
      right: width,
      // The remove-background result is an embedded Smart Object by
      // default, like the BG smart-object layer in Jaket's Photoshop
      // workflow; double-clicking it opens the cut-out document.
      smartObject: mode === 'remove-background' && settings.smartObject !== false,
    });
    if (addBlankStrip && blankColor === 'white') {
      baseLayers.push({
        name: 'Blank Space',
        canvas: solidCanvas(width, blankStripHeight, '#ffffff'),
        top: blankStripTop,
        left: 0,
        bottom: blankStripTop + blankStripHeight,
        right: width,
      });
      compCtx.fillStyle = '#ffffff';
      compCtx.fillRect(0, blankStripTop, width, blankStripHeight);
    }
    compCtx.drawImage(baseCanvas, 0, imageTop);
    if (mode === 'remove-background') {
      baseLayers.push({
        name: 'Background',
        canvas: solidCanvas(width, height, '#ffffff'),
        hidden: true,
        top: 0,
        left: 0,
        bottom: height,
        right: width,
      });
    }
  }
  if (renderedText) compCtx.drawImage(renderedText.canvas, 0, 0);

  // 6. Layered PSD (Editable Text on top of the mode's layers).
  const psdBlob = await buildPsdBlob(width, height, baseLayers, compositeCanvas, editableText);

  // 7. JPG on solid white, max quality.
  const jpgCanvas = solidCanvas(width, height, '#ffffff');
  const jpgCtx = jpgCanvas.getContext('2d');
  if (!jpgCtx) throw new Error('Canvas 2D context tidak tersedia');
  if (mode !== 'blank-space' && baseCanvas) jpgCtx.drawImage(baseCanvas, 0, imageTop);
  if (drawTextInRaster && renderedText) jpgCtx.drawImage(renderedText.canvas, 0, 0);
  const jpgBlob = await canvasToBlob(jpgCanvas, 'image/jpeg', jpgQuality);

  // PNG at full output size — also used for the preview. Transparent
  // wherever the PSD composite is transparent (white blank stays white).
  const pngCanvas = solidCanvas(width, height, null);
  const pngCtx = pngCanvas.getContext('2d');
  if (!pngCtx) throw new Error('Canvas 2D context tidak tersedia');
  if (mode === 'blank-space' && blankColor === 'white') {
    pngCtx.fillStyle = '#ffffff';
    pngCtx.fillRect(0, 0, width, height);
  }
  if (addBlankStrip && blankColor === 'white') {
    pngCtx.fillStyle = '#ffffff';
    pngCtx.fillRect(0, blankStripTop, width, blankStripHeight);
  }
  if (mode !== 'blank-space' && baseCanvas) pngCtx.drawImage(baseCanvas, 0, imageTop);
  if (drawTextInRaster && renderedText) pngCtx.drawImage(renderedText.canvas, 0, 0);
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
    mode,
    hasSmartObject: mode === 'remove-background' && settings.smartObject !== false,
  };
}
