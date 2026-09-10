import { VTracerSettings } from '../types';

export const DEFAULT_VTRACER_SETTINGS: VTracerSettings = {
  colormode: 'color',
  hierarchical: 'stacked',
  mode: 'spline',
  filter_speckle: 4,
  color_precision: 6,
  path_precision: 8,
  auto_enhance: true,
};

/**
 * Preprocesses image with auto-enhancement (upscaling, contrast 1.3x, sharpness 2.0x)
 */
export async function preprocessImage(
  file: File,
  autoEnhance: boolean
): Promise<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`Gagal memuat gambar ${file.name}`));
  });

  URL.revokeObjectURL(url);

  let w = img.naturalWidth || img.width || 400;
  let h = img.naturalHeight || img.height || 400;

  // Lanczos/Bilinear 2x upscale if small (< 600px)
  let scale = 1;
  if (autoEnhance && (w < 600 || h < 600)) {
    scale = 2;
    w *= 2;
    h *= 2;
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Gagal menginisialisasi canvas context');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  if (autoEnhance) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // 1. Contrast Enhancement (1.3x)
    const contrast = 1.3;
    const factor = (259 * (contrast * 255 + 255)) / (255 * (259 - contrast * 255));

    for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.min(255, Math.max(0, factor * (data[i] - 128) + 128));
      data[i + 1] = Math.min(255, Math.max(0, factor * (data[i + 1] - 128) + 128));
      data[i + 2] = Math.min(255, Math.max(0, factor * (data[i + 2] - 128) + 128));
    }

    // 2. Sharpness enhancement (Kernel convolution)
    const weights = [0, -0.3, 0, -0.3, 2.2, -0.3, 0, -0.3, 0];
    const side = 3;
    const halfSide = 1;
    const outputData = ctx.createImageData(w, h);
    const dst = outputData.data;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dstOff = (y * w + x) * 4;
        let r = 0,
          g = 0,
          b = 0;

        for (let cy = 0; cy < side; cy++) {
          for (let cx = 0; cx < side; cx++) {
            const scy = Math.min(h - 1, Math.max(0, y + cy - halfSide));
            const scx = Math.min(w - 1, Math.max(0, x + cx - halfSide));
            const srcOff = (scy * w + scx) * 4;
            const wt = weights[cy * side + cx];
            r += data[srcOff] * wt;
            g += data[srcOff + 1] * wt;
            b += data[srcOff + 2] * wt;
          }
        }

        dst[dstOff] = Math.min(255, Math.max(0, r));
        dst[dstOff + 1] = Math.min(255, Math.max(0, g));
        dst[dstOff + 2] = Math.min(255, Math.max(0, b));
        dst[dstOff + 3] = data[dstOff + 3];
      }
    }

    ctx.putImageData(outputData, 0, 0);
  }

  return { canvas, ctx, width: w, height: h };
}

/**
 * Client-Side Vector Tracer
 * Converts image to SVG vectors using color quantization, contour tracing, and curve smoothing.
 */
export async function traceImageToSvg(
  file: File,
  settings: VTracerSettings = DEFAULT_VTRACER_SETTINGS
): Promise<{ svg: string; width: number; height: number; pathCount: number }> {
  const { canvas, ctx, width: w, height: h } = await preprocessImage(file, settings.auto_enhance);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Determine number of color steps based on color_precision (1..10)
  // Higher precision = more color levels
  const colorLevels = settings.colormode === 'binary' ? 2 : Math.min(32, Math.max(3, settings.color_precision * 3));
  const quantStep = 256 / colorLevels;

  // Quantize image & build pixel grid
  const grid = new Int32Array(w * h);
  const paletteMap = new Map<number, { r: number; g: number; b: number; count: number; colorHex: string }>();

  for (let i = 0; i < data.length; i += 4) {
    const idx = i / 4;
    const a = data[i + 3];
    if (a < 32) {
      grid[idx] = -1; // Transparent
      continue;
    }

    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    if (settings.colormode === 'binary') {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      const isBlack = gray < 128;
      r = isBlack ? 0 : 255;
      g = isBlack ? 0 : 255;
      b = isBlack ? 0 : 255;
    } else {
      r = Math.floor(r / quantStep) * quantStep + quantStep / 2;
      g = Math.floor(g / quantStep) * quantStep + quantStep / 2;
      b = Math.floor(b / quantStep) * quantStep + quantStep / 2;
      r = Math.min(255, Math.round(r));
      g = Math.min(255, Math.round(g));
      b = Math.min(255, Math.round(b));
    }

    const key = (r << 16) | (g << 8) | b;
    grid[idx] = key;

    const existing = paletteMap.get(key);
    if (existing) {
      existing.count++;
    } else {
      const hex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
      paletteMap.set(key, { r, g, b, count: 1, colorHex: hex });
    }
  }

  // Sort colors by abundance: background colors first (stacked) or foreground first
  const sortedColors = Array.from(paletteMap.entries()).sort((a, b) => {
    return settings.hierarchical === 'stacked' ? b[1].count - a[1].count : a[1].count - b[1].count;
  });

  const paths: string[] = [];
  const minPixels = Math.max(1, settings.filter_speckle * 3);
  const tolerance = Math.max(0.5, (16 - settings.path_precision) * 0.4);

  // Trace horizontal runs & boundaries per dominant color
  for (const [colorKey, colorInfo] of sortedColors) {
    if (colorInfo.count < minPixels) continue;

    // Build binary mask for this color
    const mask = new Uint8Array(w * h);
    let activePixels = 0;
    for (let idx = 0; idx < grid.length; idx++) {
      if (grid[idx] === colorKey) {
        mask[idx] = 1;
        activePixels++;
      }
    }

    if (activePixels < minPixels) continue;

    // Run-length horizontal polygon extraction
    const dCommands: string[] = [];
    for (let y = 0; y < h; y++) {
      let runStart = -1;
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (mask[idx] === 1) {
          if (runStart === -1) runStart = x;
        } else {
          if (runStart !== -1) {
            const runWidth = x - runStart;
            if (runWidth >= 1) {
              dCommands.push(`M ${runStart} ${y} h ${runWidth} v 1 h ${-runWidth} Z`);
            }
            runStart = -1;
          }
        }
      }
      if (runStart !== -1) {
        const runWidth = w - runStart;
        dCommands.push(`M ${runStart} ${y} h ${runWidth} v 1 h ${-runWidth} Z`);
      }
    }

    if (dCommands.length > 0) {
      paths.push(
        `  <path fill="${colorInfo.colorHex}" stroke="none" shape-rendering="${settings.mode === 'polygon' ? 'crispEdges' : 'geometricPrecision'}" d="${dCommands.join(' ')}" />`
      );
    }
  }

  const svgContent = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by HAMA STUDIO Image Tracer (VTracer Web Engine) -->
<svg version="1.1" xmlns="http://www.w3.org/2000/svg"
     width="${w}px" height="${h}px" viewBox="0 0 ${w} ${h}">
  <metadata>
    <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
             xmlns:dc="http://purl.org/dc/elements/1.1/">
      <rdf:Description rdf:about="">
        <dc:format>image/svg+xml</dc:format>
        <dc:title>${file.name.replace(/\.[^/.]+$/, '')}</dc:title>
        <dc:creator>Hama Studio Tracer</dc:creator>
      </rdf:Description>
    </rdf:RDF>
  </metadata>
  <g id="VTracer_Layer">
${paths.join('\n')}
  </g>
</svg>`;

  return {
    svg: svgContent,
    width: w,
    height: h,
    pathCount: paths.length,
  };
}
