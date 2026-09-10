/**
 * Background Remover Engine (Deep Scan for SVG & Images)
 * Replicates and extends HAMA STUDIO's deep scan background removal.
 */

export interface BgRemoverSettings {
  removeWhite: boolean;
  customColor: string; // e.g. "#000000" or hex code
}

/**
 * Removes background from an SVG file using Deep Scan.
 * Scans CSS classes, style attributes, fill attributes, and full-bleed rects.
 * Recursively cleans empty groups.
 */
export function removeSvgBackground(
  svgText: string,
  settings: BgRemoverSettings
): { svg: string; removedCount: number } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svgElem = doc.querySelector('svg');

  if (!svgElem) {
    throw new Error('Format SVG tidak valid.');
  }

  const rawColors: string[] = [];
  if (settings.removeWhite) {
    rawColors.push(
      '#ffffff',
      '#fff',
      'white',
      'rgb(255,255,255)',
      'rgba(255,255,255,1)',
      '#fefefe',
      '#fdfdfd',
      '#fafafa',
      '#fcfcfc',
      '#fbfbfb'
    );
  }

  let customColorClean = settings.customColor.trim().toLowerCase();
  if (customColorClean) {
    if (!customColorClean.startsWith('#') && !customColorClean.startsWith('rgb')) {
      customColorClean = `#${customColorClean}`;
    }
    rawColors.push(customColorClean);
  }

  const colorsToRemove = new Set(rawColors.map((c) => c.replace(/\s+/g, '').toLowerCase()));

  // 1. Scan CSS <style> tags to find bad classes
  const badClasses = new Set<string>();
  const styleElements = Array.from(doc.querySelectorAll('style'));
  for (const styleEl of styleElements) {
    const css = (styleEl.textContent || '').replace(/\s+/g, '').toLowerCase();
    for (const color of colorsToRemove) {
      const escaped = color.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const classRegex = new RegExp(`\\.([a-z0-9_-]+)\\{[^}]*fill:${escaped}[^}]*\\}`, 'gi');
      let m: RegExpExecArray | null;
      while ((m = classRegex.exec(css)) !== null) {
        badClasses.add(m[1].toLowerCase());
      }
    }
  }

  let removedCount = 0;

  // Helper to test if element is a background element
  const checkIfBg = (elem: Element): boolean => {
    const fillAttr = (elem.getAttribute('fill') || '').replace(/\s+/g, '').toLowerCase();

    if (fillAttr === 'none' || fillAttr === 'transparent') {
      return false;
    }
    if (colorsToRemove.has(fillAttr)) {
      return true;
    }

    const styleAttr = (elem.getAttribute('style') || '').replace(/\s+/g, '').toLowerCase();
    if (styleAttr) {
      if (styleAttr.includes('fill:none') || styleAttr.includes('fill:transparent')) {
        return false;
      }
      for (const color of colorsToRemove) {
        if (styleAttr.includes(`fill:${color}`) || styleAttr.includes(`background-color:${color}`)) {
          return true;
        }
      }
    }

    const classAttr = elem.getAttribute('class') || '';
    if (classAttr) {
      const classes = classAttr.split(/\s+/);
      for (const cls of classes) {
        if (badClasses.has(cls.toLowerCase())) {
          return true;
        }
      }
    }

    const tagName = elem.tagName.toLowerCase().split(':').pop();
    if (tagName === 'rect') {
      const w = elem.getAttribute('width');
      const h = elem.getAttribute('height');
      if (
        (w === '100%' || w === '100vw' || w === svgElem.getAttribute('width')) &&
        (h === '100%' || h === '100vh' || h === svgElem.getAttribute('height'))
      ) {
        if (fillAttr && colorsToRemove.has(fillAttr)) return true;
        if (settings.removeWhite && (!fillAttr || fillAttr === '#fff' || fillAttr === '#ffffff')) {
          return true;
        }
      }
    }

    return false;
  };

  // Recursively remove elements
  const cleanElements = (parent: Node) => {
    const toRemove: Element[] = [];
    for (let i = 0; i < parent.childNodes.length; i++) {
      const child = parent.childNodes[i];
      if (child.nodeType === Node.ELEMENT_NODE) {
        const elem = child as Element;
        const tagName = elem.tagName.toLowerCase().split(':').pop();
        if (tagName !== 'svg' && tagName !== 'defs' && tagName !== 'style' && tagName !== 'metadata') {
          if (checkIfBg(elem)) {
            toRemove.push(elem);
          } else {
            cleanElements(child);
          }
        }
      }
    }

    for (const el of toRemove) {
      parent.removeChild(el);
      removedCount++;
    }
  };

  cleanElements(svgElem);

  // Remove empty <g> groups recursively
  const removeEmptyGroups = (parent: Node) => {
    const emptyGroups: Element[] = [];
    for (let i = 0; i < parent.childNodes.length; i++) {
      const child = parent.childNodes[i];
      if (child.nodeType === Node.ELEMENT_NODE) {
        const elem = child as Element;
        const tagName = elem.tagName.toLowerCase().split(':').pop();
        if (tagName === 'g') {
          removeEmptyGroups(child);
          if (elem.childElementCount === 0) {
            emptyGroups.push(elem);
          }
        }
      }
    }

    for (const g of emptyGroups) {
      try {
        parent.removeChild(g);
      } catch {}
    }
  };

  removeEmptyGroups(svgElem);

  const serializer = new XMLSerializer();
  let resultSvg = serializer.serializeToString(doc);
  if (!resultSvg.startsWith('<?xml')) {
    resultSvg = `<?xml version="1.0" encoding="utf-8"?>\n${resultSvg}`;
  }

  return { svg: resultSvg, removedCount };
}

/**
 * Removes background from raster images (PNG, JPG, BMP, WebP)
 * Sets alpha of matching pixels to 0 and returns clean PNG Blob.
 */
export async function removeImageBackground(
  file: File,
  settings: BgRemoverSettings
): Promise<{ blob: Blob; previewUrl: string }> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`Gagal memuat gambar ${file.name}`));
  });

  URL.revokeObjectURL(url);

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Gagal menginisialisasi canvas context');

  ctx.drawImage(img, 0, 0);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Parse custom color RGB
  let customRgb: [number, number, number] | null = null;
  if (settings.customColor.trim()) {
    let hex = settings.customColor.trim().replace(/^#/, '');
    if (hex.length === 3) {
      hex = hex
        .split('')
        .map((c) => c + c)
        .join('');
    }
    if (hex.length === 6) {
      customRgb = [
        parseInt(hex.substring(0, 2), 16),
        parseInt(hex.substring(2, 4), 16),
        parseInt(hex.substring(4, 6), 16),
      ];
    }
  }

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    let removePixel = false;

    // Check white / near-white
    if (settings.removeWhite) {
      if (r >= 235 && g >= 235 && b >= 235) {
        removePixel = true;
      }
    }

    // Check custom color with tolerance < 15
    if (customRgb && !removePixel) {
      if (
        Math.abs(r - customRgb[0]) < 18 &&
        Math.abs(g - customRgb[1]) < 18 &&
        Math.abs(b - customRgb[2]) < 18
      ) {
        removePixel = true;
      }
    }

    if (removePixel) {
      data[i + 3] = 0; // Transparent
    }
  }

  ctx.putImageData(imgData, 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Gagal mengekspor PNG tanpa background'));
    }, 'image/png');
  });

  const previewUrl = URL.createObjectURL(blob);
  return { blob, previewUrl };
}
