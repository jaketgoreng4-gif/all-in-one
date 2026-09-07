import { FileAuditInfo } from '../types';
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
 * Detects creator software
 */
export function detectCreator(text: string): { creator: string; isVectorMagic: boolean } {
  const tLow = text.toLowerCase();
  if (
    tLow.includes('vector magic') ||
    tLow.includes('vectormagic') ||
    tLow.includes('vectormagicdict') ||
    tLow.includes('produced by vector magic') ||
    tLow.includes('xmlns:vm=')
  ) {
    return { creator: 'Vector Magic ⚠️', isVectorMagic: true };
  }

  if (tLow.includes('photoshop')) {
    return { creator: 'Adobe Photoshop', isVectorMagic: false };
  }
  if (tLow.includes('adobe illustrator') || tLow.includes('xmlns:ai') || tLow.includes('ai8_creatorversion')) {
    return { creator: 'Adobe Illustrator', isVectorMagic: false };
  }
  if (tLow.includes('inkscape') || tLow.includes('sodipodi')) {
    return { creator: 'Inkscape', isVectorMagic: false };
  }
  if (tLow.includes('coreldraw')) {
    return { creator: 'CorelDRAW', isVectorMagic: false };
  }
  if (tLow.includes('gimp')) {
    return { creator: 'GIMP', isVectorMagic: false };
  }
  if (tLow.includes('canva')) {
    return { creator: 'Canva', isVectorMagic: false };
  }

  return { creator: 'Unknown / Generic', isVectorMagic: false };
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

  // Creator & Vector Magic Check
  const { creator, isVectorMagic } = detectCreator(rawContent);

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
    isVectorMagic,
    sourceAuditText,
    isFlaggedAiOrTrace,
    transparencyStatus,
    previewUrl,
    rawContent,
    originalFile: file,
  };
}
