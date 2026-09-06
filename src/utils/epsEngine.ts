import { EpsOptimizeSettings, ProcessedResult, SignatureTarget } from '../types';
import { extractMetadataFromText, injectSignatureInEps } from './metadataEngine';
import { optimizeSvg } from './svgOptimizer';

interface EpsBoundingBox {
  llx: number;
  lly: number;
  urx: number;
  ury: number;
  width: number;
  height: number;
}

/**
 * Parses EPS bounding box from DSC comments
 */
export function parseEpsBoundingBox(content: string): EpsBoundingBox {
  const hiresMatch = content.match(
    /%%HiResBoundingBox:\s*([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)/i
  );
  const bboxMatch =
    hiresMatch ||
    content.match(/%%BoundingBox:\s*([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)/i);

  if (bboxMatch) {
    const llx = parseFloat(bboxMatch[1]);
    const lly = parseFloat(bboxMatch[2]);
    const urx = parseFloat(bboxMatch[3]);
    const ury = parseFloat(bboxMatch[4]);
    const width = Math.abs(urx - llx);
    const height = Math.abs(ury - lly);
    return { llx, lly, urx, ury, width: width > 0 ? width : 500, height: height > 0 ? height : 500 };
  }

  return { llx: 0, lly: 0, urx: 500, ury: 500, width: 500, height: 500 };
}

/**
 * Converts EPS PostScript vector path instructions into clean SVG.
 * Handles PS coordinate transformation (bottom-left to top-left SVG)
 * and extracts color, paths, and curves.
 */
export function convertEpsToSvg(epsText: string, filename: string): string {
  const bbox = parseEpsBoundingBox(epsText);
  const metadata = extractMetadataFromText(epsText, 'eps');

  // Tokenize lines to extract standard PostScript path commands
  const lines = epsText.split(/\r?\n/);
  const svgPaths: string[] = [];

  let currentPath: string[] = [];
  let currentColor = '#000000';
  let currentStroke = 'none';
  let currentFill = '#000000';
  let strokeWidth = 1;

  // EPS to SVG Y-inversion helper
  const transformY = (y: number): number => {
    return Number((bbox.ury - (y - bbox.lly)).toFixed(2));
  };

  const transformX = (x: number): number => {
    return Number((x - bbox.llx).toFixed(2));
  };

  // Helper to parse RGB from PostScript 0..1 or 0..255
  const parseColorComponents = (vals: number[]): string => {
    if (vals.length === 3) {
      const r = Math.min(255, Math.max(0, Math.round(vals[0] <= 1 ? vals[0] * 255 : vals[0])));
      const g = Math.min(255, Math.max(0, Math.round(vals[1] <= 1 ? vals[1] * 255 : vals[1])));
      const b = Math.min(255, Math.max(0, Math.round(vals[2] <= 1 ? vals[2] * 255 : vals[2])));
      return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    }
    if (vals.length === 4) {
      // CMYK to RGB
      const c = vals[0] <= 1 ? vals[0] : vals[0] / 100;
      const m = vals[1] <= 1 ? vals[1] : vals[1] / 100;
      const y = vals[2] <= 1 ? vals[2] : vals[2] / 100;
      const k = vals[3] <= 1 ? vals[3] : vals[3] / 100;
      const r = Math.round(255 * (1 - c) * (1 - k));
      const g = Math.round(255 * (1 - m) * (1 - k));
      const b = Math.round(255 * (1 - y) * (1 - k));
      return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    }
    return '#000000';
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine || rawLine.startsWith('%')) continue;

    // Tokenize line
    const tokens = rawLine.split(/\s+/);
    const lastTok = tokens[tokens.length - 1];

    // Colors: setrgbcolor, rg, setcmykcolor, k, g, setgray
    if (lastTok === 'setrgbcolor' || lastTok === 'rg' || lastTok === 'RG') {
      const vals = tokens.slice(0, 3).map((v) => parseFloat(v));
      if (vals.every((n) => !isNaN(n))) {
        currentColor = parseColorComponents(vals);
        if (lastTok === 'RG') currentStroke = currentColor;
        else currentFill = currentColor;
      }
      continue;
    }

    if (lastTok === 'setcmykcolor' || lastTok === 'k' || lastTok === 'K') {
      const vals = tokens.slice(0, 4).map((v) => parseFloat(v));
      if (vals.every((n) => !isNaN(n))) {
        currentColor = parseColorComponents(vals);
        if (lastTok === 'K') currentStroke = currentColor;
        else currentFill = currentColor;
      }
      continue;
    }

    if (lastTok === 'setgray' || lastTok === 'g' || lastTok === 'G') {
      const val = parseFloat(tokens[0]);
      if (!isNaN(val)) {
        const c = parseColorComponents([val, val, val]);
        if (lastTok === 'G') currentStroke = c;
        else currentFill = c;
      }
      continue;
    }

    // Set line width
    if (lastTok === 'setlinewidth' || lastTok === 'w') {
      const val = parseFloat(tokens[0]);
      if (!isNaN(val)) strokeWidth = Math.max(0.5, val);
      continue;
    }

    // Moveto
    if (lastTok === 'moveto' || lastTok === 'm') {
      const x = parseFloat(tokens[0]);
      const y = parseFloat(tokens[1]);
      if (!isNaN(x) && !isNaN(y)) {
        currentPath.push(`M ${transformX(x)} ${transformY(y)}`);
      }
      continue;
    }

    // Lineto
    if (lastTok === 'lineto' || lastTok === 'l') {
      const x = parseFloat(tokens[0]);
      const y = parseFloat(tokens[1]);
      if (!isNaN(x) && !isNaN(y)) {
        currentPath.push(`L ${transformX(x)} ${transformY(y)}`);
      }
      continue;
    }

    // Curveto (Cubic Bezier: x1 y1 x2 y2 x3 y3 curveto)
    if (lastTok === 'curveto' || lastTok === 'c') {
      const nums = tokens.slice(0, 6).map((n) => parseFloat(n));
      if (nums.every((n) => !isNaN(n))) {
        const x1 = transformX(nums[0]);
        const y1 = transformY(nums[1]);
        const x2 = transformX(nums[2]);
        const y2 = transformY(nums[3]);
        const x3 = transformX(nums[4]);
        const y3 = transformY(nums[5]);
        currentPath.push(`C ${x1} ${y1}, ${x2} ${y2}, ${x3} ${y3}`);
      }
      continue;
    }

    // Closepath
    if (lastTok === 'closepath' || lastTok === 'h') {
      currentPath.push('Z');
      continue;
    }

    // Rectangle shortcut: x y w h re
    if (lastTok === 're') {
      const nums = tokens.slice(0, 4).map((n) => parseFloat(n));
      if (nums.every((n) => !isNaN(n))) {
        const rx = transformX(nums[0]);
        const ry = transformY(nums[1] + nums[3]);
        const rw = nums[2];
        const rh = nums[3];
        currentPath.push(`M ${rx} ${ry} h ${rw} v ${rh} h ${-rw} Z`);
      }
      continue;
    }

    // Fill / Stroke commands: f, F, fill, s, S, stroke, b, B (fill and stroke)
    if (['f', 'F', 'fill', 'eofill', 's', 'S', 'stroke', 'b', 'B'].includes(lastTok)) {
      if (currentPath.length > 0) {
        const dAttr = currentPath.join(' ');
        const isStroke = ['s', 'S', 'stroke', 'b', 'B'].includes(lastTok);
        const isFill = ['f', 'F', 'fill', 'eofill', 'b', 'B'].includes(lastTok);

        const fColor = isFill ? currentFill : 'none';
        const sColor = isStroke ? (currentStroke !== 'none' ? currentStroke : currentColor) : 'none';
        const sW = isStroke ? ` stroke-width="${strokeWidth}"` : '';

        svgPaths.push(`  <path d="${dAttr}" fill="${fColor}" stroke="${sColor}"${sW} />`);
        currentPath = [];
      }
      continue;
    }
  }

  // If path remains unclosed
  if (currentPath.length > 0) {
    svgPaths.push(`  <path d="${currentPath.join(' ')}" fill="${currentFill}" stroke="none" />`);
  }

  // Build Dublin Core / XMP metadata block to ensure nothing is lost
  const title = metadata.title || filename.replace(/\.eps$/i, '');
  const keywordsBlock = metadata.keywords
    .map((k) => `            <rdf:li>${escapeXml(k)}</rdf:li>`)
    .join('\n');

  const metadataXml = `  <metadata>
    <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
             xmlns:dc="http://purl.org/dc/elements/1.1/"
             xmlns:xmp="http://ns.adobe.com/xap/1.0/"
             xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
      <rdf:Description rdf:about="">
        <dc:format>image/svg+xml</dc:format>
        <dc:title>
          <rdf:Alt>
            <rdf:li xml:lang="x-default">${escapeXml(title)}</rdf:li>
          </rdf:Alt>
        </dc:title>
        <dc:creator>
          <rdf:Seq>
            <rdf:li>${escapeXml(metadata.creator || 'Adobe Illustrator User')}</rdf:li>
          </rdf:Seq>
        </dc:creator>
        <dc:subject>
          <rdf:Bag>
${keywordsBlock}
          </rdf:Bag>
        </dc:subject>
        <xmp:CreatorTool>Adobe Illustrator 28.0</xmp:CreatorTool>
        <pdf:Keywords>${escapeXml(metadata.keywords.join(', '))}</pdf:Keywords>
      </rdf:Description>
    </rdf:RDF>
  </metadata>`;

  const w = Math.round(bbox.width);
  const h = Math.round(bbox.height);

  // Assemble full SVG
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Adobe Illustrator 28.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
     width="${w}px" height="${h}px" viewBox="0 0 ${w} ${h}">
${metadataXml}
<g id="Layer_1">
${svgPaths.length > 0 ? svgPaths.join('\n') : `  <!-- Converted EPS Vector Content -->\n  <rect width="${w}" height="${h}" fill="none" stroke="#38bdf8" stroke-dasharray="4,4" />\n  <text x="${w / 2}" y="${h / 2}" fill="#94a3b8" text-anchor="middle" font-family="sans-serif" font-size="14">${escapeXml(filename)} (EPS Vector)</text>`}
</g>
</svg>`;
}

/**
 * Optimizes an EPS file directly or converts to SVG first and outputs standardized EPS
 */
export async function optimizeEps(
  epsContent: string,
  settings: EpsOptimizeSettings,
  originalFilename: string
): Promise<ProcessedResult> {
  const originalSize = new Blob([epsContent]).size;

  try {
    const bbox = parseEpsBoundingBox(epsContent);
    let outputContent = epsContent;

    // 1. Standardize Bounding Box (Zero Margin / Fix Vector Magic)
    if (settings.fixBoundingBox) {
      const standardBbox = `%%BoundingBox: 0 0 ${Math.round(bbox.width)} ${Math.round(bbox.height)}\n%%HiResBoundingBox: 0.000 0.000 ${bbox.width.toFixed(3)} ${bbox.height.toFixed(3)}`;

      outputContent = outputContent.replace(
        /%%HiResBoundingBox:[^\r\n]*/i,
        `%%HiResBoundingBox: 0.000 0.000 ${bbox.width.toFixed(3)} ${bbox.height.toFixed(3)}`
      );
      outputContent = outputContent.replace(
        /%%BoundingBox:[^\r\n]*/i,
        standardBbox
      );
    }

    // 2. Remove Vector Magic definitions
    outputContent = outputContent.replace(/\/vectormagicdict\b[^\r\n]*/gi, '');
    outputContent = outputContent.replace(/%Produced by Vector Magic[^\r\n]*/gi, '');

    // 2b. Remove background rectangle if requested
    if (settings.removeBg) {
      outputContent = outputContent.replace(/^\s*0\s+0\s+\d+(\.\d+)?\s+\d+(\.\d+)?\s+re\s+(fill|eofill)\s*$/gim, '');
    }

    // 3. Inject Spoofed Signature (Adobe Illustrator or Inkscape)
    outputContent = injectSignatureInEps(outputContent, settings.signatureTarget, originalFilename);

    // 4. Convert to SVG to generate a high-fidelity preview and verify metadata
    const svgConverted = convertEpsToSvg(outputContent, originalFilename);
    const optimizedSvgRes = await optimizeSvg(
      svgConverted,
      {
        simplifyNodes: settings.simplifyNodes,
        cleanGradients: settings.cleanGradients,
        cleanColors: settings.cleanColors,
        colorSimilarity: settings.colorSimilarity,
        removeBg: !!settings.removeBg,
        targetBgColor: settings.targetBgColor || '#FFFFFF',
        targetMp: settings.targetMp,
        signatureTarget: settings.signatureTarget,
        preserveMetadataStrict: true,
        outputFormat: 'svg',
      },
      originalFilename
    );

    const optimizedBlob = new Blob([outputContent], { type: 'application/postscript' });
    const optimizedSize = optimizedBlob.size;
    const compressionRatio = Number(
      (((originalSize - optimizedSize) / originalSize) * 100).toFixed(1)
    );

    return {
      id: Math.random().toString(36).substring(2, 9),
      originalName: originalFilename,
      outputName: originalFilename,
      outputContent,
      outputType: 'eps',
      originalSize,
      optimizedSize,
      compressionRatio,
      success: true,
      previewUrl: optimizedSvgRes.previewUrl,
      metadataPreserved: true,
      detectedKeywordsCount: optimizedSvgRes.detectedKeywordsCount,
      title: originalFilename,
    };
  } catch (err) {
    return {
      id: Math.random().toString(36).substring(2, 9),
      originalName: originalFilename,
      outputName: originalFilename,
      outputContent: epsContent,
      outputType: 'eps',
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

function escapeXml(unsafe: string): string {
  return unsafe.replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '&':
        return '&amp;';
      case "'":
        return '&apos;';
      case '"':
        return '&quot;';
      default:
        return c;
    }
  });
}

/**
 * Converts SVG to Adobe Illustrator compatible EPS 10 format with PostScript paths and metadata
 */
export function convertSvgToEps(
  svgContent: string,
  filename: string,
  signatureTarget: SignatureTarget = 'Adobe Illustrator'
): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgContent, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');

  let width = 1000;
  let height = 1000;

  if (svgEl) {
    const viewBox = svgEl.getAttribute('viewBox');
    if (viewBox) {
      const parts = viewBox.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        width = parts[2];
        height = parts[3];
      }
    } else {
      const w = parseFloat(svgEl.getAttribute('width') || '');
      const h = parseFloat(svgEl.getAttribute('height') || '');
      if (!isNaN(w) && !isNaN(h) && w > 0 && h > 0) {
        width = w;
        height = h;
      }
    }
  }

  const w = Math.round(width);
  const h = Math.round(height);

  const psX = (x: number) => Number(x.toFixed(3));
  const psY = (y: number) => Number((height - y).toFixed(3));

  const parseColorToPs = (colorStr: string | null): { r: number; g: number; b: number } | null => {
    if (!colorStr || colorStr === 'none' || colorStr === 'transparent') return null;
    const str = colorStr.trim().toLowerCase();
    if (str.startsWith('#')) {
      const hex = str.slice(1);
      if (hex.length === 3) {
        const r = parseInt(hex[0] + hex[0], 16) / 255;
        const g = parseInt(hex[1] + hex[1], 16) / 255;
        const b = parseInt(hex[2] + hex[2], 16) / 255;
        return { r, g, b };
      }
      if (hex.length >= 6) {
        const r = parseInt(hex.slice(0, 2), 16) / 255;
        const g = parseInt(hex.slice(2, 4), 16) / 255;
        const b = parseInt(hex.slice(4, 6), 16) / 255;
        return { r, g, b };
      }
    }
    const rgbMatch = str.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (rgbMatch) {
      return {
        r: parseInt(rgbMatch[1], 10) / 255,
        g: parseInt(rgbMatch[2], 10) / 255,
        b: parseInt(rgbMatch[3], 10) / 255,
      };
    }
    return { r: 0, g: 0, b: 0 };
  };

  const psBody: string[] = [];

  // Traverse visual elements in SVG
  const elements = doc.querySelectorAll('path, rect, circle, ellipse, polygon, polyline, line');

  elements.forEach((el) => {
    const tagName = el.tagName.toLowerCase();
    const fillAttr = el.getAttribute('fill') || '#000000';
    const strokeAttr = el.getAttribute('stroke');
    const strokeWidthAttr = parseFloat(el.getAttribute('stroke-width') || '1');

    const fillColor = parseColorToPs(fillAttr);
    const strokeColor = parseColorToPs(strokeAttr);

    if (!fillColor && !strokeColor) return;

    psBody.push('q'); // gsave

    if (tagName === 'rect') {
      const rx = parseFloat(el.getAttribute('x') || '0');
      const ry = parseFloat(el.getAttribute('y') || '0');
      const rw = parseFloat(el.getAttribute('width') || '0');
      const rh = parseFloat(el.getAttribute('height') || '0');
      if (rw > 0 && rh > 0) {
        const x1 = psX(rx);
        const y1 = psY(ry + rh);
        psBody.push(`${x1} ${y1} ${rw.toFixed(3)} ${rh.toFixed(3)} re`);
      }
    } else if (tagName === 'circle') {
      const cx = parseFloat(el.getAttribute('cx') || '0');
      const cy = parseFloat(el.getAttribute('cy') || '0');
      const r = parseFloat(el.getAttribute('r') || '0');
      if (r > 0) {
        // Approx circle with 4 cubic beziers
        const k = 0.5522847498 * r;
        const x = cx;
        const y = cy;
        psBody.push(`${psX(x + r)} ${psY(y)} m`);
        psBody.push(`${psX(x + r)} ${psY(y + k)} ${psX(x + k)} ${psY(y + r)} ${psX(x)} ${psY(y + r)} c`);
        psBody.push(`${psX(x - k)} ${psY(y + r)} ${psX(x - r)} ${psY(y + k)} ${psX(x - r)} ${psY(y)} c`);
        psBody.push(`${psX(x - r)} ${psY(y - k)} ${psX(x - k)} ${psY(y - r)} ${psX(x)} ${psY(y - r)} c`);
        psBody.push(`${psX(x + k)} ${psY(y - r)} ${psX(x + r)} ${psY(y - k)} ${psX(x + r)} ${psY(y)} c`);
        psBody.push('h');
      }
    } else if (tagName === 'path') {
      const d = el.getAttribute('d');
      if (d) {
        // Parse path commands
        const cmdRegex = /([a-df-z])|([+-]?(?:\d*\.\d+|\d+)(?:[eE][+-]?\d+)?)/gi;
        const tokens: string[] = [];
        let m: RegExpExecArray | null;
        while ((m = cmdRegex.exec(d)) !== null) {
          tokens.push(m[0]);
        }

        let curX = 0;
        let curY = 0;
        let startX = 0;
        let startY = 0;
        let i = 0;

        while (i < tokens.length) {
          const tok = tokens[i];
          if (/^[a-z]$/i.test(tok)) {
            const cmd = tok;
            i++;

            if (cmd === 'M' || cmd === 'm') {
              const x = parseFloat(tokens[i++]);
              const y = parseFloat(tokens[i++]);
              curX = cmd === 'M' ? x : curX + x;
              curY = cmd === 'M' ? y : curY + y;
              startX = curX;
              startY = curY;
              psBody.push(`${psX(curX)} ${psY(curY)} m`);
            } else if (cmd === 'L' || cmd === 'l') {
              const x = parseFloat(tokens[i++]);
              const y = parseFloat(tokens[i++]);
              curX = cmd === 'L' ? x : curX + x;
              curY = cmd === 'L' ? y : curY + y;
              psBody.push(`${psX(curX)} ${psY(curY)} l`);
            } else if (cmd === 'H' || cmd === 'h') {
              const x = parseFloat(tokens[i++]);
              curX = cmd === 'H' ? x : curX + x;
              psBody.push(`${psX(curX)} ${psY(curY)} l`);
            } else if (cmd === 'V' || cmd === 'v') {
              const y = parseFloat(tokens[i++]);
              curY = cmd === 'V' ? y : curY + y;
              psBody.push(`${psX(curX)} ${psY(curY)} l`);
            } else if (cmd === 'C' || cmd === 'c') {
              const x1 = parseFloat(tokens[i++]);
              const y1 = parseFloat(tokens[i++]);
              const x2 = parseFloat(tokens[i++]);
              const y2 = parseFloat(tokens[i++]);
              const x = parseFloat(tokens[i++]);
              const y = parseFloat(tokens[i++]);
              const px1 = cmd === 'C' ? x1 : curX + x1;
              const py1 = cmd === 'C' ? y1 : curY + y1;
              const px2 = cmd === 'C' ? x2 : curX + x2;
              const py2 = cmd === 'C' ? y2 : curY + y2;
              curX = cmd === 'C' ? x : curX + x;
              curY = cmd === 'C' ? y : curY + y;
              psBody.push(`${psX(px1)} ${psY(py1)} ${psX(px2)} ${psY(py2)} ${psX(curX)} ${psY(curY)} c`);
            } else if (cmd === 'Z' || cmd === 'z') {
              curX = startX;
              curY = startY;
              psBody.push('h');
            }
          } else {
            i++;
          }
        }
      }
    }

    // Apply color and stroke/fill
    if (fillColor && strokeColor) {
      psBody.push(`${fillColor.r.toFixed(3)} ${fillColor.g.toFixed(3)} ${fillColor.b.toFixed(3)} rg`);
      psBody.push(`${strokeColor.r.toFixed(3)} ${strokeColor.g.toFixed(3)} ${strokeColor.b.toFixed(3)} RG`);
      psBody.push(`${strokeWidthAttr.toFixed(2)} w`);
      psBody.push('B'); // fill and stroke
    } else if (fillColor) {
      psBody.push(`${fillColor.r.toFixed(3)} ${fillColor.g.toFixed(3)} ${fillColor.b.toFixed(3)} rg`);
      psBody.push('f');
    } else if (strokeColor) {
      psBody.push(`${strokeColor.r.toFixed(3)} ${strokeColor.g.toFixed(3)} ${strokeColor.b.toFixed(3)} RG`);
      psBody.push(`${strokeWidthAttr.toFixed(2)} w`);
      psBody.push('s');
    }

    psBody.push('Q'); // grestore
  });

  const metadata = extractMetadataFromText(svgContent, 'svg');
  const creatorStr =
    signatureTarget === 'Adobe Illustrator'
      ? 'Adobe Illustrator 28.0 (Windows)'
      : 'Inkscape 1.3.2';

  const cleanTitle = metadata.title || filename.replace(/\.(svg|eps)$/i, '');

  const epsHeader = `%!PS-Adobe-3.0 EPSF-3.0
%%Creator: ${creatorStr}
%%Title: ${cleanTitle}
%%CreationDate: ${new Date().toUTCString()}
%%BoundingBox: 0 0 ${w} ${h}
%%HiResBoundingBox: 0.000 0.000 ${w.toFixed(3)} ${h.toFixed(3)}
%%DocumentData: Clean7Bit
%%LanguageLevel: 2
%%EndComments
%%BeginProlog
/q { gsave } bind def
/Q { grestore } bind def
/m { moveto } bind def
/l { lineto } bind def
/c { curveto } bind def
/h { closepath } bind def
/re { 4 2 roll m 1 index 0 rlineto 0 exch rlineto neg 0 rlineto h } bind def
/f { fill } bind def
/f* { eofill } bind def
/s { stroke } bind def
/b { closepath fill stroke } bind def
/B { fill stroke } bind def
/rg { setrgbcolor } bind def
/RG { setrgbcolor } bind def
/w { setlinewidth } bind def
%%EndProlog
%%Page: 1 1
`;

  let resultEps = epsHeader + psBody.join('\n') + '\nshowpage\n%%Trailer\n%%EOF\n';

  // Inject signature & DSC compliance
  resultEps = injectSignatureInEps(resultEps, signatureTarget, filename);

  return resultEps;
}

