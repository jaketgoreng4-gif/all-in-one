import { MicrostockResolution, ProcessedResult, SvgOptimizeSettings } from '../types';
import {
  extractFullMetadataBlock,
  injectMetadataBlockIfMissing,
  injectOrUpdateMetadataInSvg,
  injectSignatureInSvg,
} from './metadataEngine';

/**
 * Color distance calculation in RGB space
 */
function parseSvgColor(colorStr: string): [number, number, number] | null {
  if (!colorStr) return null;
  const c = colorStr.trim().toLowerCase().replace(/\s+/g, '');
  if (c === 'none' || c === 'transparent' || c === '' || c.startsWith('url(')) {
    return null;
  }

  // Hex color #fff or #ffffff
  if (c.startsWith('#')) {
    let hex = c.slice(1);
    if (hex.length === 3) {
      hex = hex
        .split('')
        .map((ch) => ch + ch)
        .join('');
    }
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (!isNaN(r) && !isNaN(g) && !isNaN(b)) return [r, g, b];
    }
  }

  // rgb(r, g, b) or rgba(r, g, b, a)
  const rgbMatch = c.match(/^rgba?\(([^)]+)\)$/);
  if (rgbMatch) {
    const parts = rgbMatch[1].split(',');
    if (parts.length >= 3) {
      const r = Math.round(
        parts[0].endsWith('%') ? (parseFloat(parts[0]) * 255) / 100 : parseFloat(parts[0])
      );
      const g = Math.round(
        parts[1].endsWith('%') ? (parseFloat(parts[1]) * 255) / 100 : parseFloat(parts[1])
      );
      const b = Math.round(
        parts[2].endsWith('%') ? (parseFloat(parts[2]) * 255) / 100 : parseFloat(parts[2])
      );
      if (!isNaN(r) && !isNaN(g) && !isNaN(b)) return [r, g, b];
    }
  }

  const named: Record<string, [number, number, number]> = {
    white: [255, 255, 255],
    black: [0, 0, 0],
    red: [255, 0, 0],
    green: [0, 128, 0],
    blue: [0, 0, 255],
  };

  return named[c] || null;
}

function colorDistance(c1: [number, number, number], c2: [number, number, number]): number {
  return Math.sqrt(
    Math.pow(c1[0] - c2[0], 2) + Math.pow(c1[1] - c2[1], 2) + Math.pow(c1[2] - c2[2], 2)
  );
}

function colorToHex(c: [number, number, number]): string {
  const hR = c[0].toString(16).padStart(2, '0');
  const hG = c[1].toString(16).padStart(2, '0');
  const hB = c[2].toString(16).padStart(2, '0');
  return `#${hR}${hG}${hB}`.toUpperCase();
}

/**
 * Parses target megapixel from string
 */
function getTargetPixels(targetMp: MicrostockResolution): number | null {
  if (targetMp.includes('Original')) return null;
  const match = targetMp.match(/(\d+(?:\.\d+)?)\s*MP/i);
  if (match) {
    return parseFloat(match[1]) * 1_000_000;
  }
  return 4_000_000; // Default min 4 MP
}

/**
 * Optimizes an SVG string with absolute metadata preservation
 */
export async function optimizeSvg(
  svgString: string,
  settings: SvgOptimizeSettings,
  originalFilename: string
): Promise<ProcessedResult> {
  const originalSize = new Blob([svgString]).size;

  try {
    // 1. EXTRACT AND GUARD METADATA BLOCK FIRST
    const savedMetadataBlock = extractFullMetadataBlock(svgString);

    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, 'image/svg+xml');

    const parserError = doc.querySelector('parsererror');
    if (parserError) {
      throw new Error(`XML Parse Error: ${parserError.textContent?.slice(0, 80)}`);
    }

    const svgRoot = doc.documentElement;
    if (!svgRoot || svgRoot.tagName.toLowerCase() !== 'svg') {
      throw new Error('Invalid SVG: Root element is not <svg>');
    }

    // 2. REMOVE BACKGROUND IF REQUESTED
    if (settings.removeBg) {
      const targetRgb = parseSvgColor(settings.targetBgColor) || [255, 255, 255];

      // Remove background color from svg root style attribute if present
      if (svgRoot.hasAttribute('style')) {
        const rootStyle = svgRoot.getAttribute('style') || '';
        const cleanedRootStyle = rootStyle
          .replace(/background(-color)?\s*:\s*[^;]+;?/gi, '')
          .trim();
        if (cleanedRootStyle) {
          svgRoot.setAttribute('style', cleanedRootStyle);
        } else {
          svgRoot.removeAttribute('style');
        }
      }

      // Check viewBox / dimensions
      let vbW = 1000;
      let vbH = 1000;
      const vb = svgRoot.getAttribute('viewBox');
      if (vb) {
        const parts = vb.trim().split(/[\s,]+/).map((v) => parseFloat(v));
        if (parts.length >= 4 && parts[2] > 0 && parts[3] > 0) {
          vbW = parts[2];
          vbH = parts[3];
        }
      } else {
        const wAttr = parseFloat(svgRoot.getAttribute('width') || '');
        const hAttr = parseFloat(svgRoot.getAttribute('height') || '');
        if (!isNaN(wAttr) && wAttr > 0) vbW = wAttr;
        if (!isNaN(hAttr) && hAttr > 0) vbH = hAttr;
      }

      const allElements = doc.querySelectorAll('rect, path, polygon, g');

      allElements.forEach((el) => {
        // Skip elements inside defs or clipPath or metadata
        if (el.closest('defs, clipPath, mask, metadata')) return;

        const id = (el.getAttribute('id') || '').toLowerCase();
        const className = (el.getAttribute('class') || '').toLowerCase();
        const isNamedBg =
          id.includes('bg') ||
          id.includes('background') ||
          id.includes('canvas') ||
          id.includes('backdrop') ||
          className.includes('bg') ||
          className.includes('background');

        const fillAttr = el.getAttribute('fill');
        const styleAttr = el.getAttribute('style') || '';
        let colorStr = fillAttr || '';

        const styleFillMatch = styleAttr.match(/fill:\s*([^;]+)/i);
        if (styleFillMatch) {
          colorStr = styleFillMatch[1].trim();
        }

        const rgb = parseSvgColor(colorStr);
        const matchesTargetColor = rgb ? colorDistance(rgb, targetRgb) <= 35 : false;

        // 1. Tag Rect Background
        if (el.tagName.toLowerCase() === 'rect') {
          const w = el.getAttribute('width') || '';
          const h = el.getAttribute('height') || '';
          const wNum = parseFloat(w);
          const hNum = parseFloat(h);

          const isFullDimensions =
            w.includes('100%') ||
            h.includes('100%') ||
            (!isNaN(wNum) && !isNaN(hNum) && wNum >= vbW * 0.85 && hNum >= vbH * 0.85);

          if (isNamedBg || (matchesTargetColor && isFullDimensions)) {
            el.remove();
            return;
          }

          // If this is the very first visual rect in document and matches target color
          const firstVisual = doc.querySelector('svg > rect, svg > g > rect');
          if (firstVisual === el && matchesTargetColor && (!isNaN(wNum) ? wNum >= vbW * 0.5 : true)) {
            el.remove();
            return;
          }
        }

        // 2. Tag Path Background (e.g. from EPS re fill conversion: M 0 0 h W v H h -W Z)
        if (el.tagName.toLowerCase() === 'path') {
          const d = el.getAttribute('d') || '';
          const isBoxPath =
            /M\s*0(?:\.0*)?\s+0(?:\.0*)?\s+h\s*[\d.]+\s+v\s*[\d.]+/i.test(d) ||
            /M\s*0(?:\.0*)?\s+0(?:\.0*)?\s+L\s*[\d.]+\s+0(?:\.0*)?\s+L\s*[\d.]+\s+[\d.]+/i.test(d);

          if (isNamedBg || (matchesTargetColor && isBoxPath)) {
            el.remove();
            return;
          }

          // Also check if this path is first visual child and has flat target color spanning canvas
          const firstPath = doc.querySelector('svg > path, svg > g > path');
          if (firstPath === el && matchesTargetColor && isBoxPath) {
            el.remove();
            return;
          }
        }

        // 3. Tag Polygon Background
        if (el.tagName.toLowerCase() === 'polygon') {
          if (isNamedBg || matchesTargetColor) {
            const pts = el.getAttribute('points') || '';
            const coords = pts.trim().split(/[\s,]+/).map(Number);
            if (coords.length >= 8) {
              // 4 points polygon covering bounds
              el.remove();
              return;
            }
          }
        }
      });
    }

    // 3. DEDUPLICATE / CLEAN GRADIENTS
    if (settings.cleanGradients) {
      const defsList = doc.querySelectorAll('defs');
      const gradientMap = new Map<string, string>(); // signature -> firstId
      const aliasMap = new Map<string, string>(); // oldId -> newId

      defsList.forEach((defs) => {
        const grads = defs.querySelectorAll('linearGradient, radialGradient');
        grads.forEach((grad) => {
          const gradId = grad.getAttribute('id');
          if (!gradId) return;

          const stops = grad.querySelectorAll('stop');
          const sigParts: string[] = [];
          stops.forEach((s) => {
            const color = s.getAttribute('stop-color') || '';
            const offset = s.getAttribute('offset') || '';
            const opacity = s.getAttribute('stop-opacity') || '1';
            sigParts.push(`${offset}:${color}:${opacity}`);
          });

          const sig = `${grad.tagName}:${sigParts.join('|')}`;
          if (sigParts.length > 0) {
            if (gradientMap.has(sig)) {
              aliasMap.set(gradId, gradientMap.get(sig)!);
              grad.remove();
            } else {
              gradientMap.set(sig, gradId);
            }
          }
        });
      });

      if (aliasMap.size > 0) {
        // Remap all references in document
        const allNodes = doc.querySelectorAll('*');
        allNodes.forEach((node) => {
          for (const attr of ['fill', 'stroke']) {
            const val = node.getAttribute(attr);
            if (val && val.startsWith('url(#')) {
              const oldId = val.slice(5, -1);
              if (aliasMap.has(oldId)) {
                node.setAttribute(attr, `url(#${aliasMap.get(oldId)})`);
              }
            }
          }
          const style = node.getAttribute('style');
          if (style && style.includes('url(#')) {
            let newStyle = style;
            aliasMap.forEach((newId, oldId) => {
              newStyle = newStyle.replaceAll(`url(#${oldId})`, `url(#${newId})`);
            });
            node.setAttribute('style', newStyle);
          }
        });
      }
    }

    // 4. CLEAN & CONSOLIDATE SIMILAR COLORS
    if (settings.cleanColors) {
      const threshold = 4.5 + ((settings.colorSimilarity - 1) / 49.0) * 105.0;
      const colorMap = new Map<string, [number, number, number]>();

      const elements = doc.querySelectorAll('*');
      elements.forEach((el) => {
        for (const attr of ['fill', 'stroke']) {
          const val = el.getAttribute(attr);
          if (val) {
            const rgb = parseSvgColor(val);
            if (rgb) colorMap.set(val.trim().toLowerCase(), rgb);
          }
        }
      });

      const uniqueRgb = Array.from(colorMap.values());
      const representatives: [number, number, number][] = [];
      const mapping = new Map<string, string>(); // hex -> repHex

      uniqueRgb.forEach((rgb) => {
        let bestRep: [number, number, number] | null = null;
        let bestDist = Infinity;

        for (const rep of representatives) {
          const d = colorDistance(rgb, rep);
          if (d < bestDist) {
            bestDist = d;
            bestRep = rep;
          }
        }

        if (bestRep && bestDist <= threshold) {
          mapping.set(colorToHex(rgb), colorToHex(bestRep));
        } else {
          representatives.push(rgb);
          mapping.set(colorToHex(rgb), colorToHex(rgb));
        }
      });

      // Apply mapping if there are consolidations
      elements.forEach((el) => {
        for (const attr of ['fill', 'stroke']) {
          const val = el.getAttribute(attr);
          if (val) {
            const rgb = parseSvgColor(val);
            if (rgb) {
              const hex = colorToHex(rgb);
              const mapped = mapping.get(hex);
              if (mapped && mapped !== hex) {
                el.setAttribute(attr, mapped);
              }
            }
          }
        }
      });
    }

    // 5. RESCALE FOR MICROSTOCK RESOLUTION
    const targetPixels = getTargetPixels(settings.targetMp);
    if (targetPixels) {
      let origW = parseFloat(svgRoot.getAttribute('width') || '0');
      let origH = parseFloat(svgRoot.getAttribute('height') || '0');
      const vb = svgRoot.getAttribute('viewBox');

      if (vb) {
        const parts = vb.trim().split(/[\s,]+/).map((v) => parseFloat(v));
        if (parts.length >= 4) {
          if (!origW || origW <= 0) origW = parts[2];
          if (!origH || origH <= 0) origH = parts[3];
          if (!svgRoot.hasAttribute('viewBox')) {
            svgRoot.setAttribute('viewBox', `0 0 ${parts[2]} ${parts[3]}`);
          }
        }
      }

      if (origW > 0 && origH > 0) {
        const currentPixels = origW * origH;
        const scaleFactor = Math.sqrt(targetPixels / currentPixels);
        const newW = Math.round(origW * scaleFactor);
        const newH = Math.round(origH * scaleFactor);

        svgRoot.setAttribute('width', `${newW}px`);
        svgRoot.setAttribute('height', `${newH}px`);

        if (!svgRoot.getAttribute('viewBox')) {
          svgRoot.setAttribute('viewBox', `0 0 ${origW} ${origH}`);
        }
      }
    }

    // 6. SIMPLIFY PATH COORDINATE PRECISION
    if (settings.simplifyNodes) {
      const pathElements = doc.querySelectorAll('path');
      pathElements.forEach((path) => {
        const d = path.getAttribute('d');
        if (d) {
          // Round coordinate numbers to 2 decimal places to shave bytes
          const simplifiedD = d.replace(/(-?\d+\.\d{3,})/g, (m) => {
            const val = parseFloat(m);
            return isNaN(val) ? m : val.toFixed(2).replace(/\.?0+$/, '');
          });
          path.setAttribute('d', simplifiedD);
        }
      });
    }

    // Serialize document to XML string
    const serializer = new XMLSerializer();
    let serialized = serializer.serializeToString(doc);

    // 7. STRICT METADATA PRESERVATION GUARANTEE
    // Inject original metadata block if stripped
    serialized = injectMetadataBlockIfMissing(serialized, savedMetadataBlock);

    // If user provided custom metadata in settings, inject or enrich them
    if (settings.customMetadata) {
      serialized = injectOrUpdateMetadataInSvg(serialized, {
        title: settings.customMetadata.title,
        description: settings.customMetadata.description,
        keywords: settings.customMetadata.keywords,
        creator: settings.customMetadata.author,
        rights: settings.customMetadata.copyright,
      });
    }

    // 8. INJECT SPOOFED SIGNATURE
    serialized = injectSignatureInSvg(serialized, settings.signatureTarget);

    const optimizedBlob = new Blob([serialized], { type: 'image/svg+xml' });
    const optimizedSize = optimizedBlob.size;
    const compressionRatio = Number(
      (((originalSize - optimizedSize) / originalSize) * 100).toFixed(1)
    );

    const previewUrl = URL.createObjectURL(optimizedBlob);

    // Count keywords preserved
    const kwMatches = Array.from(serialized.matchAll(/<rdf:li[^>]*>([^<]+)<\/rdf:li>/gi));
    const detectedKeywordsCount = kwMatches.length;

    const titleMatch = serialized.match(/<dc:title[^>]*>[\s\S]*?<rdf:li[^>]*>([^<]+)<\/rdf:li>/i);
    const title = titleMatch ? titleMatch[1] : undefined;

    return {
      id: Math.random().toString(36).substring(2, 9),
      originalName: originalFilename,
      outputName: originalFilename,
      outputContent: serialized,
      outputType: 'svg',
      originalSize,
      optimizedSize,
      compressionRatio,
      success: true,
      previewUrl,
      metadataPreserved: true,
      detectedKeywordsCount,
      title,
    };
  } catch (err) {
    return {
      id: Math.random().toString(36).substring(2, 9),
      originalName: originalFilename,
      outputName: originalFilename,
      outputContent: svgString,
      outputType: 'svg',
      originalSize,
      optimizedSize: originalSize,
      compressionRatio: 0,
      success: false,
      error: err instanceof Error ? err.message : String(err),
      metadataPreserved: true,
      detectedKeywordsCount: 0,
    };
  }
}
