import { MicrostockResolution } from '../types';

/**
 * Calculates optimal width and height preserving aspect ratio to meet microstock megapixel requirements
 */
export function calculateDimensionsForMicrostock(
  origW: number,
  origH: number,
  targetMp: MicrostockResolution
): { width: number; height: number; megapixels: number } {
  const w = origW > 0 ? origW : 1000;
  const h = origH > 0 ? origH : 1000;
  const aspect = w / h;

  let targetTotalPixels = w * h;

  switch (targetMp) {
    case '4 MP (~2000x2000 px) - Min. Microstock':
      targetTotalPixels = 4_000_000;
      break;
    case '6 MP (~2450x2450 px)':
      targetTotalPixels = 6_000_000;
      break;
    case '8 MP (~2830x2830 px)':
      targetTotalPixels = 8_000_000;
      break;
    case '10 MP (~3162x3162 px)':
      targetTotalPixels = 10_000_000;
      break;
    case '15 MP (~3873x3873 px)':
      targetTotalPixels = 15_000_000;
      break;
    case '25 MP (~5000x5000 px)':
      targetTotalPixels = 25_000_000;
      break;
    case 'Original (Tanpa Resize)':
    default:
      return {
        width: Math.round(w),
        height: Math.round(h),
        megapixels: Number(((w * h) / 1_000_000).toFixed(2)),
      };
  }

  // Calculate new dimensions preserving aspect ratio
  const calcH = Math.ceil(Math.sqrt(targetTotalPixels / aspect));
  const calcW = Math.ceil(calcH * aspect);
  const mp = Number(((calcW * calcH) / 1_000_000).toFixed(2));

  return {
    width: calcW,
    height: calcH,
    megapixels: mp,
  };
}

/**
 * Parses viewBox or width/height from an SVG string
 */
export function getSvgNaturalDimensions(svgContent: string): { width: number; height: number } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgContent, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');

  if (!svgEl) {
    return { width: 1000, height: 1000 };
  }

  const viewBox = svgEl.getAttribute('viewBox');
  if (viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      return { width: parts[2], height: parts[3] };
    }
  }

  const wAttr = parseFloat(svgEl.getAttribute('width') || '');
  const hAttr = parseFloat(svgEl.getAttribute('height') || '');
  if (!isNaN(wAttr) && !isNaN(hAttr) && wAttr > 0 && hAttr > 0) {
    return { width: wAttr, height: hAttr };
  }

  return { width: 1000, height: 1000 };
}

/**
 * Converts an SVG string into a crisp raster Blob (PNG or JPEG) at specified dimensions
 */
export async function convertSvgToRasterBlob(
  svgContent: string,
  format: 'png' | 'jpg',
  targetWidth: number,
  targetHeight: number,
  bgColor = '#FFFFFF'
): Promise<{ blob: Blob; previewUrl: string; width: number; height: number; size: number }> {
  return new Promise((resolve, reject) => {
    // Ensure SVG has explicit width, height and viewBox for sharp rendering
    let preparedSvg = svgContent;
    const { width: natW, height: natH } = getSvgNaturalDimensions(svgContent);

    if (!preparedSvg.includes('viewBox')) {
      preparedSvg = preparedSvg.replace(
        /<svg\b([^>]*)>/i,
        `<svg$1 viewBox="0 0 ${natW} ${natH}">`
      );
    }

    preparedSvg = preparedSvg.replace(
      /<svg\b([^>]*)>/i,
      (match) => {
        let clean = match.replace(/\s(width|height)="[^"]*"/gi, '');
        return clean.replace(
          /<svg\b/i,
          `<svg width="${targetWidth}" height="${targetHeight}"`
        );
      }
    );

    const svgBlob = new Blob([preparedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas 2D context tidak tersedia'));
          return;
        }

        // For JPEG, fill background with solid color (standard microstock white)
        if (format === 'jpg') {
          ctx.fillStyle = bgColor;
          ctx.fillRect(0, 0, targetWidth, targetHeight);
        } else {
          // Transparent for PNG
          ctx.clearRect(0, 0, targetWidth, targetHeight);
        }

        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
        URL.revokeObjectURL(url);

        const mimeType = format === 'jpg' ? 'image/jpeg' : 'image/png';
        const quality = format === 'jpg' ? 0.95 : undefined;

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error(`Gagal membuat blob raster format ${format}`));
              return;
            }
            const previewUrl = URL.createObjectURL(blob);
            resolve({
              blob,
              previewUrl,
              width: targetWidth,
              height: targetHeight,
              size: blob.size,
            });
          },
          mimeType,
          quality
        );
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };

    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(new Error('Gagal memuat visual SVG ke dalam canvas'));
    };

    img.src = url;
  });
}
