/**
 * Client-Side EPS Preview Engine
 * 
 * Provides 100% client-side rendering for EPS files in modern web browsers,
 * specifically designed for static deployments (like Vercel).
 * 
 * Extraction Hierarchy:
 * 1. Embedded XMP raster thumbnail (Adobe Illustrator CS through CC 2024 JPEG/PNG)
 * 2. PostScript / Illustrator ASCII hex preview (%AI7_Thumbnail / %%BeginPreview)
 * 3. DOS EPS binary header embedded TIFF extraction
 * 4. High-fidelity PostScript vector interpreter converting PS paths to SVG
 */

export interface EpsPreviewResult {
  previewUrl: string;
  svgContent: string;
  width: number;
  height: number;
  method: 'xmp_thumbnail' | 'ai_hex_thumbnail' | 'tiff_header' | 'vector_svg' | 'fallback';
}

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
export function parseBoundingBox(content: string): EpsBoundingBox {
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
    const width = Math.max(1, Math.round(Math.abs(urx - llx)));
    const height = Math.max(1, Math.round(Math.abs(ury - lly)));
    return { llx, lly, urx, ury, width: width > 0 ? width : 500, height: height > 0 ? height : 500 };
  }

  return { llx: 0, lly: 0, urx: 500, ury: 500, width: 500, height: 500 };
}

/**
 * Checks if the array buffer starts with DOS EPS binary header (0xC5D0D3C6)
 */
export function isDosBinaryEps(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 30) return false;
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  return magic === 0xc6d3d0c5 || magic === 0xc5d0d3c6;
}

/**
 * Extracts PostScript text and embedded TIFF from a DOS binary EPS
 */
export function extractFromBinaryEps(buffer: ArrayBuffer): {
  psText: string;
  tiffBlob: Blob | null;
} {
  if (!isDosBinaryEps(buffer)) {
    const text = new TextDecoder('latin1').decode(buffer);
    return { psText: text, tiffBlob: null };
  }

  const view = new DataView(buffer);
  const psOffset = view.getUint32(4, true);
  const psLength = view.getUint32(8, true);
  const tiffOffset = view.getUint32(20, true);
  const tiffLength = view.getUint32(24, true);

  let psText = '';
  if (psOffset > 0 && psLength > 0 && psOffset + psLength <= buffer.byteLength) {
    const psSlice = buffer.slice(psOffset, psOffset + psLength);
    psText = new TextDecoder('latin1').decode(psSlice);
  } else {
    psText = new TextDecoder('latin1').decode(buffer);
  }

  let tiffBlob: Blob | null = null;
  if (tiffOffset > 0 && tiffLength > 0 && tiffOffset + tiffLength <= buffer.byteLength) {
    const tiffSlice = buffer.slice(tiffOffset, tiffOffset + tiffLength);
    tiffBlob = new Blob([tiffSlice], { type: 'image/tiff' });
  }

  return { psText, tiffBlob };
}

/**
 * Strategy 1: Extract embedded XMP base64 thumbnail (Adobe Illustrator CS-CC)
 */
export function extractXmpThumbnail(content: string): string | null {
  // Check for <xmpGImg:image> or <xapGImg:image>
  const match =
    content.match(/<xmpGImg:image>([\s\S]*?)<\/xmpGImg:image>/i) ||
    content.match(/<xapGImg:image>([\s\S]*?)<\/xapGImg:image>/i) ||
    content.match(/xmpGImg:image=["']([A-Za-z0-9+/=\s\r\n]+)["']/i) ||
    content.match(/<photoshop:Thumbnail>([\s\S]*?)<\/photoshop:Thumbnail>/i);

  if (match && match[1]) {
    const cleanBase64 = match[1].replace(/\s+/g, '');
    if (cleanBase64.length > 50) {
      if (cleanBase64.startsWith('/9j/')) {
        return `data:image/jpeg;base64,${cleanBase64}`;
      } else if (cleanBase64.startsWith('iVBOR')) {
        return `data:image/png;base64,${cleanBase64}`;
      }
      return `data:image/jpeg;base64,${cleanBase64}`;
    }
  }

  return null;
}

/**
 * Strategy 2: Extract PostScript / Illustrator ASCII hex preview
 */
export function extractAiHexPreview(content: string): string | null {
  // Check for %AI7_Thumbnail or %%BeginPreview
  const ai7Match = content.match(/%AI7_Thumbnail:\s*(\d+)\s+(\d+)\s+(\d+)/i);
  const previewMatch = content.match(/%%BeginPreview:\s*(\d+)\s+(\d+)\s+(\d+)/i);

  const header = ai7Match || previewMatch;
  if (!header) return null;

  const width = parseInt(header[1], 10);
  const height = parseInt(header[2], 10);
  const depth = parseInt(header[3], 10);

  if (isNaN(width) || isNaN(height) || width <= 0 || height <= 0) return null;

  let hexBlock = '';
  if (ai7Match) {
    const startIdx = content.indexOf(ai7Match[0]);
    if (startIdx !== -1) {
      const section = content.slice(startIdx, startIdx + 500000);
      const dataMatch = section.match(/%%BeginData:[\s\S]*?\n([\s\S]*?)%%EndData/i);
      if (dataMatch) {
        hexBlock = dataMatch[1];
      }
    }
  }

  if (!hexBlock && previewMatch) {
    const startIdx = content.indexOf(previewMatch[0]);
    if (startIdx !== -1) {
      const section = content.slice(startIdx, startIdx + 500000);
      const dataMatch = section.match(/%%BeginPreview:[\s\S]*?\n([\s\S]*?)%%EndPreview/i);
      if (dataMatch) {
        hexBlock = dataMatch[1];
      }
    }
  }

  if (!hexBlock) return null;

  // Clean lines: strip leading '%' and whitespace
  const cleanHex = hexBlock
    .replace(/^%[^\n]*/gm, (line) => line.replace(/^%\s*/, ''))
    .replace(/[^0-9A-Fa-f]/g, '');

  if (cleanHex.length < width * height) return null;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const imgData = ctx.createImageData(width, height);
    const data = imgData.data;

    let hexIdx = 0;
    const isRgb = depth === 24 || depth === 32 || cleanHex.length >= width * height * 6;

    for (let i = 0; i < width * height; i++) {
      const pIdx = i * 4;
      if (isRgb && hexIdx + 6 <= cleanHex.length) {
        const r = parseInt(cleanHex.slice(hexIdx, hexIdx + 2), 16) || 0;
        const g = parseInt(cleanHex.slice(hexIdx + 2, hexIdx + 4), 16) || 0;
        const b = parseInt(cleanHex.slice(hexIdx + 4, hexIdx + 6), 16) || 0;
        data[pIdx] = r;
        data[pIdx + 1] = g;
        data[pIdx + 2] = b;
        data[pIdx + 3] = 255;
        hexIdx += depth === 32 ? 8 : 6;
      } else if (hexIdx + 2 <= cleanHex.length) {
        // 8-bit grayscale
        const v = parseInt(cleanHex.slice(hexIdx, hexIdx + 2), 16) || 0;
        data[pIdx] = v;
        data[pIdx + 1] = v;
        data[pIdx + 2] = v;
        data[pIdx + 3] = 255;
        hexIdx += 2;
      } else {
        break;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

/**
 * Helper to convert CMYK to RGB
 */
function cmykToRgb(c: number, m: number, y: number, k: number): string {
  const normC = c <= 1 ? c : c / 100;
  const normM = m <= 1 ? m : m / 100;
  const normY = y <= 1 ? y : y / 100;
  const normK = k <= 1 ? k : k / 100;

  const r = Math.round(255 * (1 - normC) * (1 - normK));
  const g = Math.round(255 * (1 - normM) * (1 - normK));
  const b = Math.round(255 * (1 - normY) * (1 - normK));

  const hexR = Math.min(255, Math.max(0, r)).toString(16).padStart(2, '0');
  const hexG = Math.min(255, Math.max(0, g)).toString(16).padStart(2, '0');
  const hexB = Math.min(255, Math.max(0, b)).toString(16).padStart(2, '0');
  return `#${hexR}${hexG}${hexB}`;
}

/**
 * Helper to convert RGB numbers to hex string
 */
function rgbToHex(r: number, g: number, b: number): string {
  const valR = Math.min(255, Math.max(0, Math.round(r <= 1 ? r * 255 : r)));
  const valG = Math.min(255, Math.max(0, Math.round(g <= 1 ? g * 255 : g)));
  const valB = Math.min(255, Math.max(0, Math.round(b <= 1 ? b * 255 : b)));
  return `#${valR.toString(16).padStart(2, '0')}${valG.toString(16).padStart(2, '0')}${valB.toString(16).padStart(2, '0')}`;
}

export interface InterpretOptions {
  flipY?: boolean;
}

/**
 * 2D Affine Matrix Helpers: [a, b, c, d, tx, ty]
 */
type Matrix2D = [number, number, number, number, number, number];

function createIdentityMatrix(): Matrix2D {
  return [1, 0, 0, 1, 0, 0];
}

function multiplyMatrix(m1: Matrix2D, m2: Matrix2D): Matrix2D {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

/**
 * Strategy 4: High-Fidelity Client-Side PostScript Vector Interpreter to SVG
 * Supports 2D affine matrix (scale, translate, rotate, concat) so standard Illustrator/Inkscape
 * EPS files with '1 -1 scale' or top-down coordinates render upright and identical to the original object.
 */
export function interpretPostScriptToSvg(
  epsContent: string,
  filename: string = 'vector.eps',
  options?: InterpretOptions
): { svg: string; width: number; height: number; pathCount: number } {
  const bbox = parseBoundingBox(epsContent);
  const w = bbox.width;
  const h = bbox.height;

  let currentMatrix: Matrix2D = createIdentityMatrix();

  const transformPoint = (px: number, py: number): { x: number; y: number } => {
    // 1. Apply active PostScript affine matrix
    const mx = currentMatrix[0] * px + currentMatrix[2] * py + currentMatrix[4];
    const my = currentMatrix[1] * px + currentMatrix[3] * py + currentMatrix[5];

    // Standard PostScript bottom-up to SVG top-down coordinate transformation.
    // In PostScript, device space coordinates ALWAYS have the origin at the bottom-left,
    // with Y increasing upwards towards bbox.ury regardless of whether CTM uses '1 -1 scale'.
    // Mapping PostScript device space to SVG top-down space is strictly: svgY = bbox.ury - my.
    const svgX = mx - bbox.llx;
    let svgY = bbox.ury - my;

    // Optional manual flip override if requested
    if (options?.flipY) {
      svgY = h - svgY;
    }

    return {
      x: Number(svgX.toFixed(2)),
      y: Number(svgY.toFixed(2)),
    };
  };

  const transformX = (x: number, y: number = 0): number => {
    return transformPoint(x, y).x;
  };

  const transformY = (y: number, x: number = 0): number => {
    return transformPoint(x, y).y;
  };

  // Stack-based PostScript interpreter
  const svgElements: string[] = [];
  const currentPathOps: string[] = [];

  let currentFill = '#000000';
  let currentStroke = 'none';
  let strokeWidth = 1;
  let strokeLineCap = 'butt';
  let strokeLineJoin = 'miter';

  // Graphics state stack
  interface GState {
    fill: string;
    stroke: string;
    strokeWidth: number;
    lineCap: string;
    lineJoin: string;
    matrix: Matrix2D;
  }
  const gstateStack: GState[] = [];

  // Split lines, strip PostScript comments (unless DSC)
  const lines = epsContent.split(/\r?\n/);
  const operandStack: (number | string)[] = [];

  const commitPath = (isFill: boolean, isStroke: boolean, isEvenOdd: boolean = false) => {
    if (currentPathOps.length === 0) return;
    const d = currentPathOps.join(' ');
    const f = isFill ? currentFill : 'none';
    const s = isStroke ? (currentStroke !== 'none' ? currentStroke : currentFill) : 'none';
    const sw = isStroke ? ` stroke-width="${strokeWidth}"` : '';
    const cap = isStroke && strokeLineCap !== 'butt' ? ` stroke-linecap="${strokeLineCap}"` : '';
    const join = isStroke && strokeLineJoin !== 'miter' ? ` stroke-linejoin="${strokeLineJoin}"` : '';
    const rule = isFill && isEvenOdd ? ' fill-rule="evenodd"' : '';

    svgElements.push(`  <path d="${d}" fill="${f}" stroke="${s}"${sw}${cap}${join}${rule} />`);
    currentPathOps.length = 0;
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine || (rawLine.startsWith('%') && !rawLine.startsWith('%%'))) continue;

    // Tokenize line by whitespace
    const tokens = rawLine.split(/\s+/);

    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      if (!tok) continue;
      if (tok.startsWith('%')) break; // inline comment

      const num = parseFloat(tok);
      if (!isNaN(num) && !tok.startsWith('/') && !tok.startsWith('(')) {
        operandStack.push(num);
        continue;
      }

      // Operators
      switch (tok) {
        // --- Colors ---
        case 'setrgbcolor':
        case 'rg':
        case 'RG': {
          if (operandStack.length >= 3) {
            const b = operandStack.pop() as number;
            const g = operandStack.pop() as number;
            const r = operandStack.pop() as number;
            const hex = rgbToHex(r, g, b);
            if (tok === 'RG') currentStroke = hex;
            else currentFill = hex;
          }
          break;
        }

        case 'setcmykcolor':
        case 'k':
        case 'K': {
          if (operandStack.length >= 4) {
            const k = operandStack.pop() as number;
            const y = operandStack.pop() as number;
            const m = operandStack.pop() as number;
            const c = operandStack.pop() as number;
            const hex = cmykToRgb(c, m, y, k);
            if (tok === 'K') currentStroke = hex;
            else currentFill = hex;
          }
          break;
        }

        case 'setgray':
        case 'g':
        case 'G': {
          if (operandStack.length >= 1) {
            const val = operandStack.pop() as number;
            const hex = rgbToHex(val, val, val);
            if (tok === 'G') currentStroke = hex;
            else currentFill = hex;
          }
          break;
        }

        case 'x':
        case 'X': {
          // Spot color / tint operator in Illustrator: tint x
          if (operandStack.length >= 1) {
            const tint = operandStack.pop() as number;
            if (operandStack.length >= 4) {
              const k = (operandStack.pop() as number) * tint;
              const y = (operandStack.pop() as number) * tint;
              const m = (operandStack.pop() as number) * tint;
              const c = (operandStack.pop() as number) * tint;
              const hex = cmykToRgb(c, m, y, k);
              if (tok === 'X') currentStroke = hex;
              else currentFill = hex;
            }
          }
          break;
        }

        // --- Line properties ---
        case 'setlinewidth':
        case 'w': {
          if (operandStack.length >= 1) {
            strokeWidth = Math.max(0.5, operandStack.pop() as number);
          }
          break;
        }

        case 'setlinecap':
        case 'J': {
          if (operandStack.length >= 1) {
            const c = operandStack.pop() as number;
            strokeLineCap = c === 1 ? 'round' : c === 2 ? 'square' : 'butt';
          }
          break;
        }

        case 'setlinejoin':
        case 'j': {
          if (operandStack.length >= 1) {
            const j = operandStack.pop() as number;
            strokeLineJoin = j === 1 ? 'round' : j === 2 ? 'bevel' : 'miter';
          }
          break;
        }

        // --- Path construction ---
        case 'moveto':
        case 'm': {
          if (operandStack.length >= 2) {
            const py = operandStack.pop() as number;
            const px = operandStack.pop() as number;
            const pt = transformPoint(px, py);
            currentPathOps.push(`M ${pt.x} ${pt.y}`);
          }
          break;
        }

        case 'lineto':
        case 'l': {
          if (operandStack.length >= 2) {
            const py = operandStack.pop() as number;
            const px = operandStack.pop() as number;
            const pt = transformPoint(px, py);
            currentPathOps.push(`L ${pt.x} ${pt.y}`);
          }
          break;
        }

        case 'curveto':
        case 'c': {
          if (operandStack.length >= 6) {
            const y3 = operandStack.pop() as number;
            const x3 = operandStack.pop() as number;
            const y2 = operandStack.pop() as number;
            const x2 = operandStack.pop() as number;
            const y1 = operandStack.pop() as number;
            const x1 = operandStack.pop() as number;
            const p1 = transformPoint(x1, y1);
            const p2 = transformPoint(x2, y2);
            const p3 = transformPoint(x3, y3);
            currentPathOps.push(
              `C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`
            );
          }
          break;
        }

        case 'v': {
          // Illustrator v operator: curveto with current point as first control point
          if (operandStack.length >= 4) {
            const y3 = operandStack.pop() as number;
            const x3 = operandStack.pop() as number;
            const y2 = operandStack.pop() as number;
            const x2 = operandStack.pop() as number;
            const p2 = transformPoint(x2, y2);
            const p3 = transformPoint(x3, y3);
            currentPathOps.push(`S ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`);
          }
          break;
        }

        case 'y': {
          // Illustrator y operator: curveto with end point as second control point
          if (operandStack.length >= 4) {
            const y3 = operandStack.pop() as number;
            const x3 = operandStack.pop() as number;
            const y1 = operandStack.pop() as number;
            const x1 = operandStack.pop() as number;
            const p1 = transformPoint(x1, y1);
            const p3 = transformPoint(x3, y3);
            currentPathOps.push(`C ${p1.x} ${p1.y}, ${p3.x} ${p3.y}, ${p3.x} ${p3.y}`);
          }
          break;
        }

        case 'arc':
        case 'arcn': {
          // cx cy r ang1 ang2 arc
          if (operandStack.length >= 5) {
            const a2 = operandStack.pop() as number;
            const a1 = operandStack.pop() as number;
            const r = operandStack.pop() as number;
            const cy = operandStack.pop() as number;
            const cx = operandStack.pop() as number;

            if (r > 0) {
              const ptCenter = transformPoint(cx, cy);
              if (Math.abs(a2 - a1) >= 350) {
                // Full circle
                currentPathOps.push(`M ${ptCenter.x - r} ${ptCenter.y} A ${r} ${r} 0 1 0 ${ptCenter.x + r} ${ptCenter.y} A ${r} ${r} 0 1 0 ${ptCenter.x - r} ${ptCenter.y}`);
              } else {
                // Approximate arc
                const rad1 = (a1 * Math.PI) / 180;
                const rad2 = (a2 * Math.PI) / 180;
                const startX = ptCenter.x + r * Math.cos(rad1);
                const startY = ptCenter.y - r * Math.sin(rad1);
                const endX = ptCenter.x + r * Math.cos(rad2);
                const endY = ptCenter.y - r * Math.sin(rad2);
                const largeArc = Math.abs(a2 - a1) > 180 ? 1 : 0;
                const sweep = tok === 'arc' ? 0 : 1;
                currentPathOps.push(`M ${startX.toFixed(2)} ${startY.toFixed(2)} A ${r} ${r} 0 ${largeArc} ${sweep} ${endX.toFixed(2)} ${endY.toFixed(2)}`);
              }
            }
          }
          break;
        }

        case 're': {
          // x y w h re (supports both positive and negative width/height)
          if (operandStack.length >= 4) {
            const rh = operandStack.pop() as number;
            const rw = operandStack.pop() as number;
            const ry = operandStack.pop() as number;
            const rx = operandStack.pop() as number;
            if (rw !== 0 && rh !== 0) {
              const x1 = Math.min(rx, rx + rw);
              const x2 = Math.max(rx, rx + rw);
              const y1 = Math.min(ry, ry + rh);
              const y2 = Math.max(ry, ry + rh);
              const pTL = transformPoint(x1, y2);
              const pTR = transformPoint(x2, y2);
              const pBR = transformPoint(x2, y1);
              const pBL = transformPoint(x1, y1);
              currentPathOps.push(`M ${pTL.x} ${pTL.y} L ${pTR.x} ${pTR.y} L ${pBR.x} ${pBR.y} L ${pBL.x} ${pBL.y} Z`);
            }
          }
          break;
        }

        // --- Transformations ---
        case 'translate': {
          if (operandStack.length >= 2) {
            const ty = operandStack.pop() as number;
            const tx = operandStack.pop() as number;
            currentMatrix = multiplyMatrix(currentMatrix, [1, 0, 0, 1, tx, ty]);
          }
          break;
        }

        case 'scale': {
          if (operandStack.length >= 2) {
            const sy = operandStack.pop() as number;
            const sx = operandStack.pop() as number;
            currentMatrix = multiplyMatrix(currentMatrix, [sx, 0, 0, sy, 0, 0]);
          }
          break;
        }

        case 'rotate': {
          if (operandStack.length >= 1) {
            const deg = operandStack.pop() as number;
            const rad = (deg * Math.PI) / 180;
            const cos = Math.cos(rad);
            const sin = Math.sin(rad);
            currentMatrix = multiplyMatrix(currentMatrix, [cos, sin, -sin, cos, 0, 0]);
          }
          break;
        }

        case 'concat':
        case 'cm': {
          if (operandStack.length >= 6) {
            const ty = operandStack.pop() as number;
            const tx = operandStack.pop() as number;
            const d = operandStack.pop() as number;
            const c = operandStack.pop() as number;
            const b = operandStack.pop() as number;
            const a = operandStack.pop() as number;
            currentMatrix = multiplyMatrix(currentMatrix, [a, b, c, d, tx, ty]);
          }
          break;
        }

        case 'closepath':
        case 'h': {
          currentPathOps.push('Z');
          break;
        }

        case 'newpath':
        case 'n': {
          currentPathOps.length = 0;
          break;
        }

        // --- Paint operators ---
        case 'fill':
        case 'f':
        case 'F': {
          commitPath(true, false, false);
          break;
        }

        case 'eofill':
        case 'f*': {
          commitPath(true, false, true);
          break;
        }

        case 'stroke':
        case 's':
        case 'S': {
          commitPath(false, true, false);
          break;
        }

        case 'b':
        case 'B': {
          commitPath(true, true, false);
          break;
        }

        case 'b*':
        case 'B*': {
          commitPath(true, true, true);
          break;
        }

        // --- Graphics state ---
        case 'gsave':
        case 'q': {
          gstateStack.push({
            fill: currentFill,
            stroke: currentStroke,
            strokeWidth,
            lineCap: strokeLineCap,
            lineJoin: strokeLineJoin,
            matrix: [...currentMatrix],
          });
          break;
        }

        case 'grestore':
        case 'Q': {
          const prev = gstateStack.pop();
          if (prev) {
            currentFill = prev.fill;
            currentStroke = prev.stroke;
            strokeWidth = prev.strokeWidth;
            strokeLineCap = prev.lineCap;
            strokeLineJoin = prev.lineJoin;
            if (prev.matrix) {
              currentMatrix = [...prev.matrix];
            }
          }
          break;
        }

        default:
          break;
      }
    }
  }

  // Flush any trailing path
  if (currentPathOps.length > 0) {
    commitPath(true, false, false);
  }

  const cleanName = filename.replace(/\.eps$/i, '');
  const contentBody =
    svgElements.length > 0
      ? svgElements.join('\n')
      : `  <!-- Fallback Vector Geometry for ${cleanName} -->\n  <rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="#6366f1" stroke-width="2" stroke-dasharray="6,6" />\n  <circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) * 0.25}" fill="#6366f1" opacity="0.15" />\n  <text x="${w / 2}" y="${h / 2}" fill="#818cf8" font-family="sans-serif" font-size="${Math.max(14, Math.round(w / 30))}" font-weight="bold" text-anchor="middle" dominant-baseline="middle">${cleanName} (EPS)</text>`;

  const svg = `<?xml version="1.0" encoding="utf-8"?>
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="${w}px" height="${h}px" viewBox="0 0 ${w} ${h}">
<g id="EPS_Vector_Layer">
${contentBody}
</g>
</svg>`;

  return { svg, width: w, height: h, pathCount: svgElements.length };
}

/**
 * Universal Client-Side EPS Preview Generator
 * 
 * Works 100% on the client-side (no backend required), ideal for Vercel.
 * Automatically tries all 4 strategies in order of fidelity.
 */
export async function generateClientSideEpsPreview(
  file: File | Blob,
  preloadedText?: string,
  options?: InterpretOptions
): Promise<EpsPreviewResult> {
  const filename = (file as File).name || 'vector.eps';
  let epsText = preloadedText || '';

  // 1. Read binary header if needed
  let tiffBlob: Blob | null = null;
  try {
    const arrayBuffer = await file.arrayBuffer();
    if (isDosBinaryEps(arrayBuffer)) {
      const extracted = extractFromBinaryEps(arrayBuffer);
      if (!epsText) epsText = extracted.psText;
      tiffBlob = extracted.tiffBlob;
    } else if (!epsText) {
      epsText = new TextDecoder('latin1').decode(arrayBuffer);
    }
  } catch {
    if (!epsText) {
      epsText = await file.text();
    }
  }

  const bbox = parseBoundingBox(epsText);

  // Strategy 1: Check embedded XMP thumbnail (Highest fidelity for Illustrator EPS)
  const xmpThumb = extractXmpThumbnail(epsText);
  if (xmpThumb) {
    // Generate minimal SVG wrapper for consistency
    const svgWrap = `<svg xmlns="http://www.w3.org/2000/svg" width="${bbox.width}" height="${bbox.height}" viewBox="0 0 ${bbox.width} ${bbox.height}">
      <image href="${xmpThumb}" width="${bbox.width}" height="${bbox.height}" preserveAspectRatio="xMidYMid meet"/>
    </svg>`;
    return {
      previewUrl: xmpThumb,
      svgContent: svgWrap,
      width: bbox.width,
      height: bbox.height,
      method: 'xmp_thumbnail',
    };
  }

  // Strategy 2: Check PostScript / Illustrator ASCII hex preview
  const hexThumb = extractAiHexPreview(epsText);
  if (hexThumb) {
    const svgWrap = `<svg xmlns="http://www.w3.org/2000/svg" width="${bbox.width}" height="${bbox.height}" viewBox="0 0 ${bbox.width} ${bbox.height}">
      <image href="${hexThumb}" width="${bbox.width}" height="${bbox.height}" preserveAspectRatio="xMidYMid meet"/>
    </svg>`;
    return {
      previewUrl: hexThumb,
      svgContent: svgWrap,
      width: bbox.width,
      height: bbox.height,
      method: 'ai_hex_thumbnail',
    };
  }

  // Strategy 3: Check DOS EPS embedded TIFF blob
  if (tiffBlob) {
    const tiffUrl = URL.createObjectURL(tiffBlob);
    const svgWrap = `<svg xmlns="http://www.w3.org/2000/svg" width="${bbox.width}" height="${bbox.height}" viewBox="0 0 ${bbox.width} ${bbox.height}">
      <image href="${tiffUrl}" width="${bbox.width}" height="${bbox.height}" preserveAspectRatio="xMidYMid meet"/>
    </svg>`;
    return {
      previewUrl: tiffUrl,
      svgContent: svgWrap,
      width: bbox.width,
      height: bbox.height,
      method: 'tiff_header',
    };
  }

  // Strategy 4: Full Client-Side PostScript Vector Interpreter
  const interpreted = interpretPostScriptToSvg(epsText, filename, options);
  const svgBlob = new Blob([interpreted.svg], { type: 'image/svg+xml' });
  const previewUrl = URL.createObjectURL(svgBlob);

  return {
    previewUrl,
    svgContent: interpreted.svg,
    width: interpreted.width,
    height: interpreted.height,
    method: interpreted.pathCount > 0 ? 'vector_svg' : 'fallback',
  };
}
