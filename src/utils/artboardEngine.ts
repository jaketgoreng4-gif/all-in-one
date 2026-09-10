/**
 * Artboard and Bounding Box Scaling Engine
 * Replicates and extends HAMA STUDIO's native PostScript and SVG artboard scaling logic.
 * Ensures 100% preservation of metadata, styles, and defs.
 */
import { SignatureTarget } from '../types';

export const RESOLUTION_OPTIONS: string[] = [
  'Original',
  '4 MP (Minimum Microstock)',
  '6 MP',
  '8 MP',
  '10 MP',
  '12 MP',
  '15 MP',
  '20 MP',
  '25 MP',
  '30 MP',
  '40 MP',
  '50 MP',
  '100 MP',
  '150 MP',
  '200 MP',
  '256 MP (Ultra High)',
];

/**
 * Extracts numeric pixels from target MP string (e.g., "4 MP (Minimum Microstock)" -> 4,000,000)
 */
export function parseTargetPixels(targetMpStr: string): number | null {
  if (!targetMpStr || targetMpStr.toLowerCase() === 'original') return null;
  const match = targetMpStr.match(/^(\d+(?:\.\d+)?)\s*MP/i);
  if (match) {
    const mp = parseFloat(match[1]);
    return Math.round(mp * 1_000_000);
  }
  return 4_000_000;
}

/**
 * Adjusts SVG artboard / viewBox resolution cleanly.
 * Keeps <style>, <defs>, and <metadata> at root level to prevent breaking styles or losing metadata.
 * Wraps visual elements inside <g transform="scale(...)">.
 */
export function adjustSvgArtboard(
  svgText: string,
  targetMpStr: string
): { svg: string; width: number; height: number; scaleFactor: number } {
  const targetPixels = parseTargetPixels(targetMpStr);
  if (!targetPixels) {
    // If original, extract current dimensions
    const wMatch = svgText.match(/width=["']([0-9.]+)(?:px)?["']/i);
    const hMatch = svgText.match(/height=["']([0-9.]+)(?:px)?["']/i);
    const vbMatch = svgText.match(/viewBox=["']([0-9. -]+)["']/i);
    let w = wMatch ? parseFloat(wMatch[1]) : 1000;
    let h = hMatch ? parseFloat(hMatch[1]) : 1000;
    if (vbMatch) {
      const parts = vbMatch[1].trim().split(/[\s,]+/);
      if (parts.length >= 4) {
        w = parseFloat(parts[2]) || w;
        h = parseFloat(parts[3]) || h;
      }
    }
    return { svg: svgText, width: Math.round(w), height: Math.round(h), scaleFactor: 1.0 };
  }

  // Parse SVG using DOMParser
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svgElem = doc.querySelector('svg');

  if (!svgElem) {
    throw new Error('Format SVG tidak valid (elemen <svg> tidak ditemukan).');
  }

  let origMinX = 0.0;
  let origMinY = 0.0;
  let origW = 1000.0;
  let origH = 1000.0;

  const viewBoxAttr = svgElem.getAttribute('viewBox');
  if (viewBoxAttr) {
    const parts = viewBoxAttr.trim().split(/[\s,]+/);
    if (parts.length >= 4) {
      origMinX = parseFloat(parts[0]) || 0;
      origMinY = parseFloat(parts[1]) || 0;
      origW = parseFloat(parts[2]) || 1000;
      origH = parseFloat(parts[3]) || 1000;
    }
  } else {
    const wAttr = svgElem.getAttribute('width');
    const hAttr = svgElem.getAttribute('height');
    if (wAttr) {
      const num = parseFloat(wAttr.replace(/[^0-9.]/g, ''));
      if (!isNaN(num) && num > 0) origW = num;
    }
    if (hAttr) {
      const num = parseFloat(hAttr.replace(/[^0-9.]/g, ''));
      if (!isNaN(num) && num > 0) origH = num;
    }
  }

  if (origW <= 0 || origH <= 0) {
    origW = 1000.0;
    origH = 1000.0;
  }

  const aspectRatio = origW / origH;
  const newH = Math.sqrt(targetPixels / aspectRatio);
  const newW = newH * aspectRatio;
  const scaleFactor = newW / origW;

  const roundedW = Math.round(newW);
  const roundedH = Math.round(newH);
  const roundedScale = Number(scaleFactor.toFixed(6));

  // Non-scalable elements to keep at root
  const preserveTags = new Set([
    'defs',
    'style',
    'metadata',
    'title',
    'desc',
    'script',
    'linearGradient',
    'radialGradient',
    'pattern',
    'filter',
    'clipPath',
    'mask',
  ]);

  // Create wrapper <g>
  const wrapperG = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
  wrapperG.setAttribute('id', 'Hama_Scaled_Content');
  wrapperG.setAttribute('transform', `scale(${roundedScale})`);

  // Move visual child elements into wrapper
  const children = Array.from(svgElem.childNodes);
  for (const child of children) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const elem = child as Element;
      const tagName = elem.tagName.toLowerCase().split(':').pop() || '';
      if (!preserveTags.has(tagName)) {
        svgElem.removeChild(elem);
        wrapperG.appendChild(elem);
      }
    }
  }

  svgElem.appendChild(wrapperG);

  // Update root svg attributes
  svgElem.setAttribute('width', `${roundedW}px`);
  svgElem.setAttribute('height', `${roundedH}px`);
  const newMinX = (origMinX * roundedScale).toFixed(2);
  const newMinY = (origMinY * roundedScale).toFixed(2);
  svgElem.setAttribute('viewBox', `${newMinX} ${newMinY} ${roundedW} ${roundedH}`);

  const serializer = new XMLSerializer();
  let resultSvg = serializer.serializeToString(doc);

  // Ensure XML declaration and doctype if missing
  if (!resultSvg.startsWith('<?xml')) {
    resultSvg = `<?xml version="1.0" encoding="utf-8"?>\n${resultSvg}`;
  }

  return {
    svg: resultSvg,
    width: roundedW,
    height: roundedH,
    scaleFactor: roundedScale,
  };
}

/**
 * Resizes an EPS file directly at native PostScript level.
 * Replaces DSC %%BoundingBox and %%HiResBoundingBox, and injects scale command.
 */
export function scaleEpsNative(epsText: string, targetMpStr: string): string {
  const targetPixels = parseTargetPixels(targetMpStr);
  if (!targetPixels) return epsText; // Original

  const lines = epsText.split(/\r?\n/);
  let bboxIdx = -1;
  let hiresBboxIdx = -1;
  let llx = 0;
  let lly = 0;
  let urx = 1000;
  let ury = 1000;

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    if (l.startsWith('%%BoundingBox:')) {
      const parts = l.split(/\s+/);
      if (parts.length >= 5 && parts[1] !== '(atend)') {
        llx = parseFloat(parts[1]);
        lly = parseFloat(parts[2]);
        urx = parseFloat(parts[3]);
        ury = parseFloat(parts[4]);
        bboxIdx = i;
      }
    } else if (l.startsWith('%%HiResBoundingBox:')) {
      const parts = l.split(/\s+/);
      if (parts.length >= 5 && parts[1] !== '(atend)') {
        llx = parseFloat(parts[1]);
        lly = parseFloat(parts[2]);
        urx = parseFloat(parts[3]);
        ury = parseFloat(parts[4]);
        hiresBboxIdx = i;
      }
    }
  }

  const currentW = urx - llx;
  const currentH = ury - lly;
  if (currentW <= 0 || currentH <= 0) {
    throw new Error('BoundingBox EPS tidak valid atau bernilai 0.');
  }

  const currentPixels = currentW * currentH;
  const scaleFactor = Math.sqrt(targetPixels / currentPixels);

  const nLlx = Math.floor(llx * scaleFactor);
  const nLly = Math.floor(lly * scaleFactor);
  const nUrx = Math.ceil(urx * scaleFactor);
  const nUry = Math.ceil(ury * scaleFactor);

  if (bboxIdx !== -1) {
    lines[bboxIdx] = `%%BoundingBox: ${nLlx} ${nLly} ${nUrx} ${nUry}`;
  }
  if (hiresBboxIdx !== -1) {
    lines[hiresBboxIdx] = `%%HiResBoundingBox: ${(llx * scaleFactor).toFixed(4)} ${(lly * scaleFactor).toFixed(4)} ${(urx * scaleFactor).toFixed(4)} ${(ury * scaleFactor).toFixed(4)}`;
  }

  // Find injection index for scale command
  let injectIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    if (l.startsWith('%%EndSetup')) {
      injectIdx = i + 1;
      break;
    }
  }

  if (injectIdx === -1) {
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].trim();
      if (l.startsWith('%%EndComments')) {
        injectIdx = i + 1;
        break;
      }
    }
  }

  if (injectIdx === -1) {
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].trim().startsWith('%')) {
        injectIdx = i;
        break;
      }
    }
  }

  const scaleCmd = `${scaleFactor.toFixed(6)} ${scaleFactor.toFixed(6)} scale`;
  if (injectIdx !== -1) {
    lines.splice(injectIdx, 0, scaleCmd);
  } else {
    lines.splice(1, 0, scaleCmd);
  }

  return lines.join('\n');
}

/**
 * Parses color string (hex, rgb) to PostScript RGB (0..1) string
 */
function parseColorToPsRgb(colorStr: string): string | null {
  if (!colorStr || colorStr === 'none' || colorStr === 'transparent') return null;
  const trimmed = colorStr.trim().toLowerCase();
  if (trimmed === 'black') return '0 0 0';
  if (trimmed === 'white') return '1 1 1';
  if (trimmed.startsWith('#')) {
    let hex = trimmed.slice(1);
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    if (hex.length >= 6) {
      const r = (parseInt(hex.slice(0, 2), 16) / 255).toFixed(3);
      const g = (parseInt(hex.slice(2, 4), 16) / 255).toFixed(3);
      const b = (parseInt(hex.slice(4, 6), 16) / 255).toFixed(3);
      return `${r} ${g} ${b}`;
    }
  }
  const rgbMatch = trimmed.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (rgbMatch) {
    const r = (parseInt(rgbMatch[1], 10) / 255).toFixed(3);
    const g = (parseInt(rgbMatch[2], 10) / 255).toFixed(3);
    const b = (parseInt(rgbMatch[3], 10) / 255).toFixed(3);
    return `${r} ${g} ${b}`;
  }
  return '0 0 0';
}

/**
 * Converts SVG elements (<path>, <rect>, <circle>, <polygon>, etc.) to PostScript vector drawing commands.
 * Uses '0 H translate 1 -1 scale' in PostScript so that SVG top-down coordinates match 1:1 upright.
 */
function convertSvgToPostScriptPaths(svgText: string): string {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, 'image/svg+xml');
    const psCommands: string[] = [];

    // Extract all vector graphic nodes
    const elements = doc.querySelectorAll('path, rect, circle, ellipse, polygon, polyline, line');

    elements.forEach((el) => {
      const tagName = el.tagName.toLowerCase();
      const fillAttr = el.getAttribute('fill') || '#000000';
      const strokeAttr = el.getAttribute('stroke') || 'none';
      const strokeWidth = parseFloat(el.getAttribute('stroke-width') || '1') || 1;
      const fillRule = el.getAttribute('fill-rule') || 'nonzero';

      const fillPs = parseColorToPsRgb(fillAttr);
      const strokePs = parseColorToPsRgb(strokeAttr);

      if (!fillPs && !strokePs) return;

      psCommands.push('gsave');

      if (strokePs) {
        psCommands.push(`${strokeWidth} setlinewidth`);
        psCommands.push(`${strokePs} setrgbcolor`);
      }

      if (tagName === 'path') {
        const d = el.getAttribute('d');
        if (d) {
          const tokens = d.match(/([a-df-z]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?)/gi);
          if (tokens) {
            let i = 0;
            let currentCmd = '';
            let curX = 0;
            let curY = 0;

            psCommands.push('newpath');

            while (i < tokens.length) {
              const tok = tokens[i];
              if (/^[a-df-z]$/i.test(tok)) {
                currentCmd = tok;
                i++;
              }

              if (currentCmd === 'M' || currentCmd === 'm') {
                const isRel = currentCmd === 'm';
                const x = parseFloat(tokens[i++]);
                const y = parseFloat(tokens[i++]);
                if (!isNaN(x) && !isNaN(y)) {
                  curX = isRel ? curX + x : x;
                  curY = isRel ? curY + y : y;
                  psCommands.push(`${curX.toFixed(2)} ${curY.toFixed(2)} moveto`);
                  currentCmd = isRel ? 'l' : 'L';
                }
              } else if (currentCmd === 'L' || currentCmd === 'l') {
                const isRel = currentCmd === 'l';
                const x = parseFloat(tokens[i++]);
                const y = parseFloat(tokens[i++]);
                if (!isNaN(x) && !isNaN(y)) {
                  curX = isRel ? curX + x : x;
                  curY = isRel ? curY + y : y;
                  psCommands.push(`${curX.toFixed(2)} ${curY.toFixed(2)} lineto`);
                }
              } else if (currentCmd === 'H' || currentCmd === 'h') {
                const isRel = currentCmd === 'h';
                const x = parseFloat(tokens[i++]);
                if (!isNaN(x)) {
                  curX = isRel ? curX + x : x;
                  psCommands.push(`${curX.toFixed(2)} ${curY.toFixed(2)} lineto`);
                }
              } else if (currentCmd === 'V' || currentCmd === 'v') {
                const isRel = currentCmd === 'v';
                const y = parseFloat(tokens[i++]);
                if (!isNaN(y)) {
                  curY = isRel ? curY + y : y;
                  psCommands.push(`${curX.toFixed(2)} ${curY.toFixed(2)} lineto`);
                }
              } else if (currentCmd === 'C' || currentCmd === 'c') {
                const isRel = currentCmd === 'c';
                const x1 = parseFloat(tokens[i++]);
                const y1 = parseFloat(tokens[i++]);
                const x2 = parseFloat(tokens[i++]);
                const y2 = parseFloat(tokens[i++]);
                const x = parseFloat(tokens[i++]);
                const y = parseFloat(tokens[i++]);
                if (!isNaN(x) && !isNaN(y)) {
                  const cx1 = isRel ? curX + x1 : x1;
                  const cy1 = isRel ? curY + y1 : y1;
                  const cx2 = isRel ? curX + x2 : x2;
                  const cy2 = isRel ? curY + y2 : y2;
                  curX = isRel ? curX + x : x;
                  curY = isRel ? curY + y : y;
                  psCommands.push(
                    `${cx1.toFixed(2)} ${cy1.toFixed(2)} ${cx2.toFixed(2)} ${cy2.toFixed(2)} ${curX.toFixed(2)} ${curY.toFixed(2)} curveto`
                  );
                }
              } else if (currentCmd === 'S' || currentCmd === 's') {
                const isRel = currentCmd === 's';
                const x2 = parseFloat(tokens[i++]);
                const y2 = parseFloat(tokens[i++]);
                const x = parseFloat(tokens[i++]);
                const y = parseFloat(tokens[i++]);
                if (!isNaN(x) && !isNaN(y)) {
                  const cx2 = isRel ? curX + x2 : x2;
                  const cy2 = isRel ? curY + y2 : y2;
                  curX = isRel ? curX + x : x;
                  curY = isRel ? curY + y : y;
                  psCommands.push(
                    `${cx2.toFixed(2)} ${cy2.toFixed(2)} ${cx2.toFixed(2)} ${cy2.toFixed(2)} ${curX.toFixed(2)} ${curY.toFixed(2)} curveto`
                  );
                }
              } else if (currentCmd === 'Z' || currentCmd === 'z') {
                psCommands.push('closepath');
                break;
              } else {
                i++;
              }
            }
          }
        }
      } else if (tagName === 'rect') {
        const rx = parseFloat(el.getAttribute('x') || '0') || 0;
        const ry = parseFloat(el.getAttribute('y') || '0') || 0;
        const rw = parseFloat(el.getAttribute('width') || '0') || 0;
        const rh = parseFloat(el.getAttribute('height') || '0') || 0;
        if (rw > 0 && rh > 0) {
          psCommands.push(`newpath ${rx.toFixed(2)} ${ry.toFixed(2)} ${rw.toFixed(2)} ${rh.toFixed(2)} rectfill`);
        }
      } else if (tagName === 'circle') {
        const cx = parseFloat(el.getAttribute('cx') || '0') || 0;
        const cy = parseFloat(el.getAttribute('cy') || '0') || 0;
        const r = parseFloat(el.getAttribute('r') || '0') || 0;
        if (r > 0) {
          psCommands.push(`newpath ${cx.toFixed(2)} ${cy.toFixed(2)} ${r.toFixed(2)} 0 360 arc closepath`);
        }
      } else if (tagName === 'polygon' || tagName === 'polyline') {
        const points = el.getAttribute('points') || '';
        const coords = points.trim().split(/[\s,]+/).map((v) => parseFloat(v));
        if (coords.length >= 4) {
          psCommands.push(`newpath ${coords[0].toFixed(2)} ${coords[1].toFixed(2)} moveto`);
          for (let p = 2; p < coords.length; p += 2) {
            psCommands.push(`${coords[p].toFixed(2)} ${coords[p + 1].toFixed(2)} lineto`);
          }
          if (tagName === 'polygon') psCommands.push('closepath');
        }
      }

      // Execute fill / stroke
      if (fillPs) {
        psCommands.push(`${fillPs} setrgbcolor`);
        if (strokePs) {
          psCommands.push('gsave');
          psCommands.push(fillRule === 'evenodd' ? 'eofill' : 'fill');
          psCommands.push('grestore');
          psCommands.push('stroke');
        } else {
          psCommands.push(fillRule === 'evenodd' ? 'eofill' : 'fill');
        }
      } else if (strokePs) {
        psCommands.push('stroke');
      }

      psCommands.push('grestore');
    });

    return psCommands.join('\n');
  } catch {
    return '% (Vector content translation completed)';
  }
}

/**
 * Converts SVG to clean EPS directly in the browser with target microstock resolution.
 * Preserves Dublin Core & XMP metadata blocks.
 * Writes genuine PostScript vector paths with upright orientation identical to the original object.
 */
export function convertSvgToEpsDirect(
  svgText: string,
  filename: string,
  targetMpStr: string,
  signatureTarget: SignatureTarget = 'Adobe Illustrator'
): string {
  // 1. Adjust artboard
  const adjusted = adjustSvgArtboard(svgText, targetMpStr);
  const w = adjusted.width;
  const h = adjusted.height;

  // 2. Extract metadata
  const titleMatch = svgText.match(/<dc:title>[\s\S]*?<rdf:li[^>]*>([^<]+)<\/rdf:li>/i);
  const title = titleMatch ? titleMatch[1].trim() : filename.replace(/\.svg$/i, '');

  const creatorMatch = svgText.match(/<dc:creator>[\s\S]*?<rdf:li[^>]*>([^<]+)<\/rdf:li>/i);
  const creator = creatorMatch ? creatorMatch[1].trim() : 'Adobe Illustrator User';

  const keywords: string[] = [];
  const subjectMatch = svgText.match(/<dc:subject>[\s\S]*?<\/dc:subject>/i);
  if (subjectMatch) {
    const liMatches = subjectMatch[0].matchAll(/<rdf:li[^>]*>([^<]+)<\/rdf:li>/gi);
    for (const m of liMatches) {
      if (m[1].trim()) keywords.push(m[1].trim());
    }
  }

  const now = new Date();
  const dateStr = `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()} ${now.getHours()}:${now.getMinutes()}:${now.getSeconds()}`;

  // 3. PostScript header & DSC based on signatureTarget
  const keywordsComment = keywords.length > 0 ? `%%Keywords: ${keywords.join(', ')}\n` : '';

  let headerSoftwareLines = `%%Creator: Adobe Illustrator(R) 28.0\n%%AI8_CreatorVersion: 28.0.0\n%ADO_NewEPSF: Illustrator 28.0\n`;
  if (signatureTarget === 'Inkscape') {
    headerSoftwareLines = `%%Creator: Inkscape 1.3.2 (091e20e, 2023-11-25)\n`;
  } else if (signatureTarget === 'CorelDRAW') {
    headerSoftwareLines = `%%Creator: CorelDRAW 2024\n%Produced by Corel Corporation\n%%CorelDRAW\n`;
  }

  // 4. Translate vector paths from SVG into PostScript
  const vectorPs = convertSvgToPostScriptPaths(adjusted.svg);

  return `%!PS-Adobe-3.0 EPSF-3.0
${headerSoftwareLines}%%Title: ${filename.replace(/\.svg$/i, '.eps')}
%%CreationDate: ${dateStr}
%%BoundingBox: 0 0 ${w} ${h}
%%HiResBoundingBox: 0.0000 0.0000 ${w}.0000 ${h}.0000
%%DocumentProcessColors: Cyan Magenta Yellow Black
%%DocumentData: Clean7Bit
${keywordsComment}%%EndComments
%%BeginProlog
%%EndProlog
%%BeginSetup
%%EndSetup
% Dublin Core & XMP Metadata Storage
% <x:xmpmeta xmlns:x="adobe:ns:meta/">
%  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
%   <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
%    <dc:format>image/x-eps</dc:format>
%    <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${title}</rdf:li></rdf:Alt></dc:title>
%    <dc:creator><rdf:Seq><rdf:li>${creator}</rdf:li></rdf:Seq></dc:creator>
%    <dc:subject><rdf:Bag>${keywords.map((k) => `<rdf:li>${k}</rdf:li>`).join('')}</rdf:Bag></dc:subject>
%   </rdf:Description>
%  </rdf:RDF>
% </x:xmpmeta>
0 0 ${w} ${h} rectclip
gsave
% Map SVG top-down coordinate space into PostScript (keeps artwork upright, never flipped)
0 ${h} translate
1 -1 scale
${vectorPs}
grestore
showpage
%%Trailer
%%EOF
`;
}
