import { FileAuditInfo, OriginCategory } from '../types';
import { extractMetadataFromText } from './metadataEngine';
import { generateClientSideEpsPreview } from './epsPreviewEngine';

/**
 * Checks vector dimensions from SVG or EPS text
 */
export function getVectorDimensions(
  text: string,
  ext: string
): { width: number; height: number; megapixels: number } {
  const isEps = ext.toLowerCase() === 'eps';

  if (isEps) {
    const hiresMatch = text.match(
      /%%HiResBoundingBox:\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)/i
    );
    const boxMatch =
      hiresMatch ||
      text.match(/%%BoundingBox:\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)/i);

    if (boxMatch) {
      const llx = parseFloat(boxMatch[1]);
      const lly = parseFloat(boxMatch[2]);
      const urx = parseFloat(boxMatch[3]);
      const ury = parseFloat(boxMatch[4]);
      const width = Math.round(Math.abs(urx - llx));
      const height = Math.round(Math.abs(ury - lly));
      const megapixels = Number(((width * height) / 1_000_000).toFixed(2));
      return { width, height, megapixels };
    }
    return { width: 0, height: 0, megapixels: 0 };
  }

  // SVG parsing
  let width = 0;
  let height = 0;

  const viewBoxMatch = text.match(/viewBox=["']([^"']+)["']/i);
  const widthMatch = text.match(/<svg[^>]+width=["']([^"']+)["']/i);
  const heightMatch = text.match(/<svg[^>]+height=["']([^"']+)["']/i);

  if (widthMatch) {
    const num = parseFloat(widthMatch[1].replace(/[^\d.]/g, ''));
    if (!isNaN(num)) width = num;
  }

  if (heightMatch) {
    const num = parseFloat(heightMatch[1].replace(/[^\d.]/g, ''));
    if (!isNaN(num)) height = num;
  }

  if (viewBoxMatch) {
    const parts = viewBoxMatch[1]
      .trim()
      .split(/[\s,]+/)
      .map((p) => parseFloat(p))
      .filter((n) => !isNaN(n));

    if (parts.length >= 4) {
      if (!width || width <= 0) width = parts[2];
      if (!height || height <= 0) height = parts[3];
    }
  }

  const roundW = Math.round(width);
  const roundH = Math.round(height);
  const megapixels = Number(((roundW * roundH) / 1_000_000).toFixed(2));
  return { width: roundW, height: roundH, megapixels };
}

/**
 * Comprehensive Creator, Origin & Provenance Analysis for SVG & EPS
 */
export function analyzeCreatorAndProvenance(
  text: string,
  ext: string
): {
  creator: string;
  detectedSoftware: string;
  originCategory: OriginCategory;
  creatorEvidence: string[];
  microstockSafe: boolean;
  microstockSafetyText: string;
  isVectorMagic: boolean;
} {
  const evidence: string[] = [];
  const tLow = text.toLowerCase();

  // 1. Scan for Vector Magic traces (HIGHEST PRIORITY: Rejection risk)
  let isVm = false;
  const vmMatchEps = text.match(/%%Creator:\s*(?:Vector Magic[^\r\n]*)/i);
  if (vmMatchEps) {
    evidence.push(`[PostScript DSC] ${vmMatchEps[0].trim()}`);
    isVm = true;
  }
  if (tLow.includes('%produced by vector magic')) {
    evidence.push('[PostScript Header] %Produced by Vector Magic');
    isVm = true;
  }
  if (tLow.includes('/vectormagicdict')) {
    evidence.push('[PostScript Dictionary] /vectormagicdict def');
    isVm = true;
  }
  if (tLow.includes('/vmd dict')) {
    evidence.push('[PostScript Dict Alias] /vmd dict');
    isVm = true;
  }
  const vmCommentMatch = text.match(/<!--\s*Generator:\s*Vector Magic[^\-]*-->/i);
  if (vmCommentMatch) {
    evidence.push(`[SVG Comment] ${vmCommentMatch[0].trim()}`);
    isVm = true;
  }
  if (tLow.includes('xmlns:vm=')) {
    evidence.push('[SVG Namespace] xmlns:vm="http://vectormagic.com"');
    isVm = true;
  }
  if (/id=["']vm_[0-9a-f]+["']/i.test(text) || /class=["']vm_[0-9a-f]+["']/i.test(text)) {
    evidence.push('[SVG Nodes] Vector Magic node IDs/classes (id="vm_...")');
    isVm = true;
  }

  // 2. Scan for CorelDRAW traces
  let isCorel = false;
  let corelVersionStr = 'CorelDRAW 2024';
  const corelEpsMatch = text.match(/%%Creator:\s*(CorelDRAW[^\r\n]*)/i);
  if (corelEpsMatch) {
    evidence.push(`[PostScript DSC] %%Creator: ${corelEpsMatch[1].trim()}`);
    isCorel = true;
    corelVersionStr = corelEpsMatch[1].trim();
  }
  if (tLow.includes('%produced by corel corporation') || tLow.includes('%%coreldraw')) {
    evidence.push('[PostScript DSC] %Produced by Corel Corporation');
    isCorel = true;
  }
  if (tLow.includes('wcorel') || tLow.includes('procset wcorel')) {
    evidence.push('[PostScript Resource] CorelDRAW ProcSet Resource');
    isCorel = true;
  }
  const corelSvgComment = text.match(/<!--\s*(?:Creator|Generator):\s*(CorelDRAW[^\-]+)-->/i);
  if (corelSvgComment) {
    evidence.push(`[SVG Comment] ${corelSvgComment[0].trim()}`);
    isCorel = true;
    corelVersionStr = corelSvgComment[1].trim();
  }
  const corelDesc = text.match(/<desc>(Created with CorelDRAW[^<]*)<\/desc>/i);
  if (corelDesc) {
    evidence.push(`[SVG Description] ${corelDesc[1].trim()}`);
    isCorel = true;
  }
  if (tLow.includes('xmlns:corel=') || tLow.includes('xmlns:odm=')) {
    evidence.push('[SVG Namespace] xmlns:corel="http://www.corel.com/coreldraw/odm/2003"');
    isCorel = true;
  }
  const corelXmp = text.match(/<xmp:CreatorTool>\s*(CorelDRAW[^<]+)<\/xmp:CreatorTool>/i);
  if (corelXmp) {
    evidence.push(`[XMP Metadata] CreatorTool: ${corelXmp[1].trim()}`);
    isCorel = true;
    corelVersionStr = corelXmp[1].trim();
  }
  if (text.includes('<dc:publisher>Corel Corporation</dc:publisher>')) {
    evidence.push('[Dublin Core] dc:publisher: Corel Corporation');
    isCorel = true;
  }

  // 3. Scan for Adobe Illustrator traces
  let isIllustrator = false;
  let aiVersionStr = 'Adobe Illustrator 28.0';
  const aiEpsMatch = text.match(/%%Creator:\s*(Adobe Illustrator[^\r\n]*|Illustrator[^\r\n]*)/i);
  if (aiEpsMatch) {
    evidence.push(`[PostScript DSC] %%Creator: ${aiEpsMatch[1].trim()}`);
    isIllustrator = true;
    aiVersionStr = aiEpsMatch[1].trim();
  }
  const aiVerMatch = text.match(/%%AI8_CreatorVersion:\s*([^\r\n]+)/i);
  if (aiVerMatch) {
    evidence.push(`[PostScript DSC] %%AI8_CreatorVersion: ${aiVerMatch[1].trim()}`);
    isIllustrator = true;
    aiVersionStr = `Adobe Illustrator ${aiVerMatch[1].trim()}`;
  }
  if (tLow.includes('%ado_newepsf: illustrator')) {
    evidence.push('[PostScript Adobe Tag] %ADO_NewEPSF: Illustrator');
    isIllustrator = true;
  }
  const aiSvgComment = text.match(/<!--\s*Generator:\s*(Adobe Illustrator[^\-]+)-->/i);
  if (aiSvgComment) {
    evidence.push(`[SVG Comment] ${aiSvgComment[0].trim()}`);
    isIllustrator = true;
  }
  if (tLow.includes('xmlns:i="http://ns.adobe.com/adobeillustrator')) {
    evidence.push('[SVG Namespace] xmlns:i="http://ns.adobe.com/AdobeIllustrator/..."');
    isIllustrator = true;
  }
  if (tLow.includes('xmlns:graph="http://ns.adobe.com/graphs')) {
    evidence.push('[SVG Namespace] xmlns:graph (Adobe Illustrator Graphs)');
    isIllustrator = true;
  }
  const aiXmp = text.match(/<xmp:CreatorTool>\s*(Adobe Illustrator[^<]+)<\/xmp:CreatorTool>/i);
  if (aiXmp) {
    evidence.push(`[XMP Metadata] CreatorTool: ${aiXmp[1].trim()}`);
    isIllustrator = true;
    aiVersionStr = aiXmp[1].trim();
  }

  // 4. Scan for Inkscape traces
  let isInkscape = false;
  let inkVersionStr = 'Inkscape 1.3.2';
  const inkEpsMatch = text.match(/%%Creator:\s*(Inkscape[^\r\n]*)/i);
  if (inkEpsMatch) {
    evidence.push(`[PostScript DSC] %%Creator: ${inkEpsMatch[1].trim()}`);
    isInkscape = true;
    inkVersionStr = inkEpsMatch[1].trim();
  }
  const inkSvgComment = text.match(/<!--\s*Created with Inkscape[^\-]*-->/i);
  if (inkSvgComment) {
    evidence.push(`[SVG Comment] ${inkSvgComment[0].trim()}`);
    isInkscape = true;
  }
  const inkVerAttr = text.match(/inkscape:version=["']([^"']+)["']/i);
  if (inkVerAttr) {
    evidence.push(`[SVG Attribute] inkscape:version="${inkVerAttr[1]}"`);
    isInkscape = true;
    inkVersionStr = `Inkscape ${inkVerAttr[1]}`;
  }
  if (tLow.includes('xmlns:inkscape=') || tLow.includes('xmlns:sodipodi=')) {
    evidence.push('[SVG Namespace] xmlns:inkscape / xmlns:sodipodi');
    isInkscape = true;
  }
  const inkXmp = text.match(/<xmp:CreatorTool>\s*(Inkscape[^<]+)<\/xmp:CreatorTool>/i);
  if (inkXmp) {
    evidence.push(`[XMP Metadata] CreatorTool: ${inkXmp[1].trim()}`);
    isInkscape = true;
    inkVersionStr = inkXmp[1].trim();
  }

  // 5. Scan for Affinity Designer
  let isAffinity = false;
  if (tLow.includes('xmlns:serif=') || tLow.includes('affinity designer')) {
    evidence.push('[SVG Signature] Serif Affinity Designer');
    isAffinity = true;
  }

  // 6. Scan for Figma
  let isFigma = false;
  if (tLow.includes('figma') && (tLow.includes('xmlns="http://www.w3.org/2000/svg"') || tLow.includes('id="figma"'))) {
    evidence.push('[SVG Signature] Figma Vector Export');
    isFigma = true;
  }

  // 7. Scan for Adobe Photoshop
  let isPhotoshop = false;
  if (tLow.includes('adobe photoshop') || tLow.includes('photoshop')) {
    evidence.push('[Signature] Adobe Photoshop Vector Path / Layer');
    isPhotoshop = true;
  }

  // 8. Scan for Potrace / Auto-Trace
  let isPotrace = false;
  if (tLow.includes('potrace') || tLow.includes('vtracer')) {
    evidence.push('[Trace Marker] Potrace / vtracer Auto-Trace Generator');
    isPotrace = true;
  }

  // 9. Scan for Generic Cairo / Ghostscript
  if (tLow.includes('cairodrawing') || text.match(/%%Creator:\s*cairo/i)) {
    evidence.push('[PostScript Backend] Cairo Vector Drawing Engine');
  }
  if (text.match(/%%Creator:\s*GPL Ghostscript/i)) {
    evidence.push('[PostScript Engine] GPL Ghostscript PostScript Engine');
  }

  // Final Decision Matrix
  if (isVm) {
    return {
      creator: 'Vector Magic ⚠️',
      detectedSoftware: 'Vector Magic (Auto-Trace Tool)',
      originCategory: 'Vector Magic',
      creatorEvidence: evidence,
      microstockSafe: false,
      microstockSafetyText: 'Ditolak Microstock ❌ (Jejak Auto-Trace Vector Magic Terdeteksi, Risiko Banned Akun)',
      isVectorMagic: true,
    };
  }

  if (isCorel) {
    return {
      creator: corelVersionStr,
      detectedSoftware: corelVersionStr,
      originCategory: 'CorelDRAW',
      creatorEvidence: evidence,
      microstockSafe: true,
      microstockSafetyText: 'Aman Microstock ✅ (Format Standar Industri CorelDRAW EPS/SVG Diterima Luas)',
      isVectorMagic: false,
    };
  }

  if (isIllustrator) {
    return {
      creator: aiVersionStr,
      detectedSoftware: aiVersionStr,
      originCategory: 'Adobe Illustrator',
      creatorEvidence: evidence,
      microstockSafe: true,
      microstockSafetyText: 'Aman Microstock ✅ (Format Utama Standar Microstock Adobe Stock & Shutterstock)',
      isVectorMagic: false,
    };
  }

  if (isInkscape) {
    return {
      creator: inkVersionStr,
      detectedSoftware: inkVersionStr,
      originCategory: 'Inkscape',
      creatorEvidence: evidence,
      microstockSafe: true,
      microstockSafetyText: 'Kompatibel Microstock ✅ (Format Open-Source Standar W3C SVG/EPS)',
      isVectorMagic: false,
    };
  }

  if (isAffinity) {
    return {
      creator: 'Affinity Designer',
      detectedSoftware: 'Affinity Designer (Serif)',
      originCategory: 'Affinity Designer',
      creatorEvidence: evidence,
      microstockSafe: true,
      microstockSafetyText: 'Kompatibel Microstock ✅',
      isVectorMagic: false,
    };
  }

  if (isFigma) {
    return {
      creator: 'Figma',
      detectedSoftware: 'Figma Vector Export',
      originCategory: 'Figma',
      creatorEvidence: evidence,
      microstockSafe: true,
      microstockSafetyText: 'Kompatibel Microstock ✅',
      isVectorMagic: false,
    };
  }

  if (isPhotoshop) {
    return {
      creator: 'Adobe Photoshop',
      detectedSoftware: 'Adobe Photoshop',
      originCategory: 'Adobe Photoshop',
      creatorEvidence: evidence,
      microstockSafe: true,
      microstockSafetyText: 'Kompatibel Microstock ✅',
      isVectorMagic: false,
    };
  }

  if (isPotrace) {
    return {
      creator: 'Potrace / Auto-Trace',
      detectedSoftware: 'Potrace Vectorizer',
      originCategory: 'Potrace / Auto-Trace',
      creatorEvidence: evidence,
      microstockSafe: false,
      microstockSafetyText: 'Berisiko Microstock ⚠️ (Jejak Auto-Trace Bitmap Terdeteksi)',
      isVectorMagic: false,
    };
  }

  // Fallback: check Dublin Core metadata creator if present
  const dcCreatorMatch = text.match(/<dc:creator>[\s\S]*?<rdf:li[^>]*>([^<]+)<\/rdf:li>/i);
  if (dcCreatorMatch && dcCreatorMatch[1].trim()) {
    evidence.push(`[Dublin Core] dc:creator: ${dcCreatorMatch[1].trim()}`);
    return {
      creator: dcCreatorMatch[1].trim(),
      detectedSoftware: `${dcCreatorMatch[1].trim()} (dari DC Metadata)`,
      originCategory: 'Unknown / Generic',
      creatorEvidence: evidence,
      microstockSafe: true,
      microstockSafetyText: 'Cukup Aman ⚠️ (Metadata Ada, Tapi Header Software Tidak Teridentifikasi Spesifik)',
      isVectorMagic: false,
    };
  }

  if (evidence.length === 0) {
    evidence.push('[Tidak Ada Header Spesifik] Tidak ditemukan DSC Creator, Generator comment, atau namespace software.');
  }

  return {
    creator: 'Unknown / Generic',
    detectedSoftware: 'Unknown / Generic Vector',
    originCategory: 'Unknown / Generic',
    creatorEvidence: evidence,
    microstockSafe: false,
    microstockSafetyText: 'Perlu Spoofing ⚠️ (Header Software Tidak Dikenal Microstock, Disarankan Spoof ke AI/Corel)',
    isVectorMagic: false,
  };
}

/**
 * Detects creator software (legacy helper preserved for backward compatibility)
 */
export function detectCreator(text: string): { creator: string; isVectorMagic: boolean } {
  const analysis = analyzeCreatorAndProvenance(text, '');
  return {
    creator: analysis.creator,
    isVectorMagic: analysis.isVectorMagic,
  };
}

/**
 * Detects AI generation and Vector Tracing artifacts
 */
export function detectAiAndTracing(text: string, ext: string): { sourceText: string; isFlagged: boolean } {
  const tLow = text.toLowerCase();
  const detections: string[] = [];

  // Vector Magic detection
  let isVm = false;
  const vmTokens = [
    'vector magic',
    'vectormagic',
    'vectormagicdict',
    'www.vectormagic.com',
    'vectormagic.com',
    'produced by vector magic',
    'vm_eps',
    'vm:version',
    'xmlns:vm',
  ];

  if (vmTokens.some((tok) => tLow.includes(tok))) {
    isVm = true;
  }

  if (ext.toLowerCase() === 'eps' && !isVm) {
    const vmEpsPatterns = [
      /\/vectormagicdict\b/,
      /\/vm_[a-z0-9_]+/,
      /\/vmd\s+dict\b/,
      /%%creator:\s*vector magic/,
      /\/m\s*\{\s*moveto\s*\}\s*bind\s*def\s+\/l\s*\{\s*lineto\s*\}/,
      /\/c\s*\{\s*curveto\s*\}\s*bind\s*def/,
    ];
    for (const pat of vmEpsPatterns) {
      if (pat.test(tLow)) {
        isVm = true;
        break;
      }
    }
  }

  if (ext.toLowerCase() === 'svg' && !isVm) {
    if (
      /id=["']vm_[0-9a-f]+["']/.test(tLow) ||
      /class=["']vm_[0-9a-f]+["']/.test(tLow) ||
      /<!--\s*generator:\s*vector magic/.test(tLow) ||
      (/id=["']vm_/.test(tLow) && tLow.includes('shape-rendering="geometricprecision"'))
    ) {
      isVm = true;
    }
  }

  if (isVm) {
    detections.push('Vector Magic');
  }

  if (tLow.includes('vtracer')) detections.push('vtracer');
  if (tLow.includes('potrace')) detections.push('Potrace');

  // AI Generators
  const aiTokens: Record<string, string[]> = {
    'Gemini AI': ['gemini', 'google-gemini', 'gemini-pro', 'google gemini'],
    'Gemini Nano': ['gemini nano', 'gemini-nano', 'nano banana', 'nanobanana'],
    'Banana AI': ['banana.ai', 'banana dev', 'bananadev'],
    Midjourney: ['midjourney'],
    'Stable Diffusion': [
      'stable diffusion',
      'stablediffusion',
      'comfyui',
      'civitai',
      'novelai',
      'automatic1111',
      'flux.1',
    ],
    'ChatGPT / DALL-E': ['dall-e', 'dalle', 'bing image creator', 'chatgpt', 'openai'],
    'Adobe Firefly': ['firefly', 'adobe firefly'],
    'Leonardo AI': ['leonardo.ai', 'leonardo ai'],
    'Recraft AI': ['recraft.ai', 'recraft'],
    'Claude AI': ['anthropic', 'claude.ai', 'claude-3'],
    'C2PA / SynthID': ['c2pa', 'synthid', 'contentcredentials', 'digitalart/generative'],
  };

  for (const [engine, kws] of Object.entries(aiTokens)) {
    if (kws.some((k) => tLow.includes(k))) {
      detections.push(`AI (${engine})`);
    }
  }

  // Prompt metadata tags
  if (
    (tLow.includes('cfg scale:') && tLow.includes('steps:')) ||
    tLow.includes('negative prompt:') ||
    (tLow.includes('prompt:') && tLow.includes('sampler:'))
  ) {
    if (!detections.some((d) => d.startsWith('AI ('))) {
      detections.push('AI (Prompt Metatag)');
    }
  }

  if (detections.length > 0) {
    const unique = Array.from(new Set(detections));
    return {
      sourceText: `Terdeteksi: ${unique.join(', ')} ⚠️`,
      isFlagged: true,
    };
  }

  return {
    sourceText: 'Bukan AI/VM ✅',
    isFlagged: false,
  };
}

/**
 * Checks transparency in an Image bitmap or SVG elements
 */
export async function checkTransparency(
  file: File,
  ext: string,
  svgText?: string
): Promise<'✅ Transparan' | '❌ Solid BG' | '❌ Solid (No Alpha)' | 'Audit Error'> {
  const e = ext.toLowerCase();
  if (e === 'jpg' || e === 'jpeg' || e === 'bmp') return '❌ Solid (No Alpha)';

  if (e === 'eps' && svgText) {
    const hasBgRect = /^\s*0\s+0\s+\d+(\.\d+)?\s+\d+(\.\d+)?\s+re\s+(fill|eofill)\s*$/gim.test(svgText);
    return hasBgRect ? '❌ Solid BG' : '✅ Transparan';
  }

  try {
    // For SVG: inspect background rects and alpha
    if (e === 'svg' && svgText) {
      // Check if root rect fills 100% with opaque color
      const hasFullOpaqueRect = /<rect[^>]+(width=["'](100%|100vw|\d+)["'][^>]+height=["'](100%|100vh|\d+)["'])[^>]*fill=["'](#[0-9a-fA-F]{3,6}|rgb|rgba\([^)]+,\s*1\))["']/i.test(
        svgText
      );
      if (hasFullOpaqueRect) {
        // Double check if there's no opacity:0
        if (!svgText.includes('fill-opacity="0"') && !svgText.includes('opacity="0"')) {
          return '❌ Solid BG';
        }
      }
    }

    // Render to small offscreen canvas to sample 4 corner pixels
    const img = new Image();
    const url = URL.createObjectURL(file);
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      URL.revokeObjectURL(url);
      return 'Audit Error';
    }

    ctx.clearRect(0, 0, 64, 64);
    ctx.drawImage(img, 0, 0, 64, 64);
    URL.revokeObjectURL(url);

    const imgData = ctx.getImageData(0, 0, 64, 64).data;
    // Corners: top-left (0,0), top-right (63,0), bottom-left (0,63), bottom-right (63,63)
    const corners = [
      0, // (0,0)
      (63) * 4, // (63,0)
      (63 * 64) * 4, // (0,63)
      (63 * 64 + 63) * 4, // (63,63)
    ];

    let allOpaque = true;
    for (const idx of corners) {
      const alpha = imgData[idx + 3];
      if (alpha < 240) {
        allOpaque = false;
        break;
      }
    }

    return allOpaque ? '❌ Solid BG' : '✅ Transparan';
  } catch {
    return 'Audit Error';
  }
}

/**
 * Complete file audit
 */
export async function auditFile(file: File): Promise<FileAuditInfo> {
  const filename = file.name;
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  const isVector = ext === 'svg' || ext === 'eps';

  let rawContent = '';
  if (isVector) {
    rawContent = await file.text();
  }

  let width = 0;
  let height = 0;
  let megapixels = 0;

  if (isVector) {
    const dim = getVectorDimensions(rawContent, ext);
    width = dim.width;
    height = dim.height;
    megapixels = dim.megapixels;
  } else {
    // Raster image: load into Image element
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image failed'));
        img.src = url;
      });
      width = img.naturalWidth;
      height = img.naturalHeight;
      megapixels = Number(((width * height) / 1_000_000).toFixed(2));
      URL.revokeObjectURL(url);
    } catch {
      width = 0;
      height = 0;
      megapixels = 0;
    }
  }

  // Metadata Extraction & Audit
  const metadataDetails = extractMetadataFromText(rawContent, ext);
  const metadataStatus = metadataDetails.hasMetadata ? 'SUDAH METADATA ✅' : 'BELUM METADATA ❌';

  // Creator, Provenance & Vector Magic Deep Check
  const {
    creator,
    detectedSoftware,
    originCategory,
    creatorEvidence,
    microstockSafe,
    microstockSafetyText,
    isVectorMagic,
  } = analyzeCreatorAndProvenance(rawContent, ext);

  // AI & Tracing Check
  const { sourceText: sourceAuditText, isFlagged: isFlaggedAiOrTrace } = detectAiAndTracing(
    rawContent,
    ext
  );

  // Transparency Check
  const transparencyStatus = await checkTransparency(file, ext, rawContent);

  // Preview URL
  let previewUrl = '';
  if (ext === 'svg') {
    previewUrl = URL.createObjectURL(new Blob([rawContent], { type: 'image/svg+xml' }));
  } else if (['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(ext)) {
    previewUrl = URL.createObjectURL(file);
  } else if (ext === 'eps') {
    // 100% Client-Side EPS Preview Generation (ideal for Vercel deployment)
    try {
      const epsPreview = await generateClientSideEpsPreview(file, rawContent);
      previewUrl = epsPreview.previewUrl;
    } catch {
      previewUrl = '';
    }
  }

  return {
    filename,
    fileSize: file.size,
    extension: ext,
    width,
    height,
    megapixels,
    isMicrostockReady: megapixels >= 4,
    metadataStatus,
    metadataDetails,
    creator,
    detectedSoftware,
    originCategory,
    creatorEvidence,
    microstockSafe,
    microstockSafetyText,
    isVectorMagic,
    sourceAuditText,
    isFlaggedAiOrTrace,
    transparencyStatus,
    previewUrl,
    rawContent,
    originalFile: file,
  };
}
