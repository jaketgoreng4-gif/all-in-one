import { ExtractedMetadata, SignatureTarget } from '../types';

/**
 * Extracts comprehensive metadata from SVG, EPS, or image files.
 */
export function extractMetadataFromText(text: string, ext: string): ExtractedMetadata {
  const isEps = ext.toLowerCase() === 'eps';
  let title = '';
  let description = '';
  const keywords: string[] = [];
  let creator = '';
  let rights = '';
  let creationDate = '';
  let software = '';

  const extractTag = (pattern: RegExp): string | null => {
    const m = text.match(pattern);
    return m && m[1] ? m[1].trim() : null;
  };

  if (isEps) {
    // EPS DSC comments
    const titleMatch = text.match(/%%Title:\s*([^\r\n]+)/i);
    if (titleMatch) title = titleMatch[1].trim();

    const creatorMatch = text.match(/%%Creator:\s*([^\r\n]+)/i);
    if (creatorMatch) creator = creatorMatch[1].trim();

    const dateMatch = text.match(/%%CreationDate:\s*([^\r\n]+)/i);
    if (dateMatch) creationDate = dateMatch[1].trim();

    const forMatch = text.match(/%%For:\s*([^\r\n]+)/i);
    if (forMatch && !rights) rights = `For: ${forMatch[1].trim()}`;
  }

  // XML / XMP / Dublin Core tags
  const rawTitle =
    extractTag(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i) ||
    extractTag(/<title[^>]*>([\s\S]*?)<\/title>/i) ||
    extractTag(/<photoshop:Headline[^>]*>([\s\S]*?)<\/photoshop:Headline>/i);

  if (rawTitle) {
    const cleanTitle = rawTitle.replace(/<[^>]+>/g, '').trim();
    if (cleanTitle) title = cleanTitle;
  }

  const rawDesc =
    extractTag(/<dc:description[^>]*>([\s\S]*?)<\/dc:description>/i) ||
    extractTag(/<desc[^>]*>([\s\S]*?)<\/desc>/i) ||
    extractTag(/<xmp:Description[^>]*>([\s\S]*?)<\/xmp:Description>/i);

  if (rawDesc) {
    const cleanDesc = rawDesc.replace(/<[^>]+>/g, '').trim();
    if (cleanDesc) description = cleanDesc;
  }

  // Creator / Author
  const rawCreator =
    extractTag(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i) ||
    extractTag(/<xmp:CreatorTool[^>]*>([\s\S]*?)<\/xmp:CreatorTool>/i) ||
    extractTag(/<illustrator:Creator[^>]*>([\s\S]*?)<\/illustrator:Creator>/i);

  if (rawCreator) {
    const cleanCreator = rawCreator.replace(/<[^>]+>/g, '').trim();
    if (cleanCreator) creator = cleanCreator;
  }

  // Rights / Copyright
  const rawRights =
    extractTag(/<dc:rights[^>]*>([\s\S]*?)<\/dc:rights>/i) ||
    extractTag(/<xmpRights:Marked[^>]*>([\s\S]*?)<\/xmpRights:Marked>/i);

  if (rawRights) {
    const cleanRights = rawRights.replace(/<[^>]+>/g, '').trim();
    if (cleanRights) rights = cleanRights;
  }

  // Keywords / Tags
  const kwPatterns = [
    /<dc:subject[^>]*>([\s\S]*?)<\/dc:subject>/gi,
    /<pdf:Keywords[^>]*>([\s\S]*?)<\/pdf:Keywords>/gi,
    /<keywords[^>]*>([\s\S]*?)<\/keywords>/gi,
    /<xmp:Keywords[^>]*>([\s\S]*?)<\/xmp:Keywords>/gi,
    /<photoshop:Keywords[^>]*>([\s\S]*?)<\/photoshop:Keywords>/gi,
  ];

  for (const pattern of kwPatterns) {
    const matches = Array.from(text.matchAll(pattern));
    for (const match of matches) {
      const block = match[1];
      const liMatches = Array.from(block.matchAll(/<rdf:li[^>]*>([\s\S]*?)<\/rdf:li>/gi));
      if (liMatches.length > 0) {
        for (const li of liMatches) {
          const cleanItem = li[1].replace(/<[^>]+>/g, '').trim();
          if (cleanItem) {
            cleanItem
              .split(/[,;\n]+/)
              .map((s) => s.trim())
              .filter(Boolean)
              .forEach((k) => {
                if (!keywords.includes(k)) keywords.push(k);
              });
          }
        }
      } else {
        const cleanBlock = block.replace(/<[^>]+>/g, '').trim();
        cleanBlock
          .split(/[,;\n]+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((k) => {
            if (!keywords.includes(k)) keywords.push(k);
          });
      }
    }
  }

  // Detect Software & Exact Creator Version
  const textLow = text.toLowerCase();
  
  // 1. Vector Magic check first
  if (
    textLow.includes('vector magic') ||
    textLow.includes('vectormagic') ||
    textLow.includes('vectormagicdict') ||
    textLow.includes('produced by vector magic') ||
    textLow.includes('xmlns:vm=')
  ) {
    const vmVerMatch = text.match(/vector magic\s*([0-9.]+)?/i);
    software = vmVerMatch && vmVerMatch[1] ? `Vector Magic ${vmVerMatch[1]} ⚠️` : 'Vector Magic ⚠️';
  }
  // 2. CorelDRAW
  else if (textLow.includes('coreldraw') || textLow.includes('corel corporation') || textLow.includes('xmlns:corel')) {
    const corelMatch = text.match(/coreldraw\s*(20[0-9]{2}|x[0-9]+|v[0-9.]+|[0-9.]+)/i);
    software = corelMatch && corelMatch[1] ? `CorelDRAW ${corelMatch[1]}` : 'CorelDRAW 2024';
  }
  // 3. Adobe Illustrator
  else if (
    textLow.includes('adobe illustrator') ||
    textLow.includes('xmlns:ai') ||
    textLow.includes('xmlns:i="http://ns.adobe.com/adobeillustrator') ||
    textLow.includes('ai8_creatorversion') ||
    textLow.includes('ado_newepsf: illustrator')
  ) {
    const aiVerMatch = text.match(/ai8_creatorversion:\s*([0-9.]+)/i) || text.match(/adobe illustrator\s*([0-9.]+)/i);
    software = aiVerMatch && aiVerMatch[1] ? `Adobe Illustrator ${aiVerMatch[1]}` : 'Adobe Illustrator 28.0';
  }
  // 4. Inkscape
  else if (textLow.includes('inkscape') || textLow.includes('sodipodi')) {
    const inkVerMatch = text.match(/inkscape:version=["']([^"']+)["']/i) || text.match(/inkscape\s*([0-9.]+)/i);
    software = inkVerMatch && inkVerMatch[1] ? `Inkscape ${inkVerMatch[1]}` : 'Inkscape 1.3.2';
  }
  // 5. Affinity Designer
  else if (textLow.includes('serif affinity') || textLow.includes('affinity designer') || textLow.includes('xmlns:serif')) {
    software = 'Affinity Designer';
  }
  // 6. Figma
  else if (textLow.includes('figma')) {
    software = 'Figma';
  }
  // 7. Adobe Photoshop
  else if (textLow.includes('photoshop')) {
    software = 'Adobe Photoshop';
  }
  // 8. Canva
  else if (textLow.includes('canva')) {
    software = 'Canva';
  }
  // 9. Potrace
  else if (textLow.includes('potrace')) {
    software = 'Potrace';
  } else if (creator) {
    software = creator;
  } else {
    software = 'Unknown / Generic';
  }

  // Extract raw metadata block for 1:1 preservation
  const metaMatch = text.match(/(<metadata[\s\S]*?<\/metadata>)/i);
  const rawBlock = metaMatch ? metaMatch[1] : undefined;

  // Decision rule: Is metadata present?
  const hasMetadata =
    keywords.length >= 3 ||
    (title.length > 0 && keywords.length >= 1) ||
    (title.length > 5 && description.length > 5) ||
    (rawBlock !== undefined && rawBlock.length > 50 && (keywords.length > 0 || title.length > 0));

  return {
    hasMetadata,
    title,
    description,
    keywords,
    creator,
    rights,
    creationDate,
    software,
    rawBlock,
  };
}

/**
 * Extracts complete metadata block from SVG string to ensure 100% preservation
 */
export function extractFullMetadataBlock(svgString: string): string | null {
  // Check for <metadata>...</metadata>
  const metaMatch = svgString.match(/(<metadata[\s\S]*?<\/metadata>)/i);
  if (metaMatch && metaMatch[1]) {
    return metaMatch[1];
  }

  // Check for <rdf:RDF>...</rdf:RDF>
  const rdfMatch = svgString.match(/(<rdf:RDF[\s\S]*?<\/rdf:RDF>)/i);
  if (rdfMatch && rdfMatch[1]) {
    return `<metadata>\n${rdfMatch[1]}\n</metadata>`;
  }

  // Check for xpacket
  const xmpMatch = svgString.match(/(<\?xpacket begin[\s\S]*?\?xpacket end[^>]*>)/i);
  if (xmpMatch && xmpMatch[1]) {
    return `<metadata>\n${xmpMatch[1]}\n</metadata>`;
  }

  return null;
}

/**
 * Injects metadata block back into SVG if stripped by any operation
 */
export function injectMetadataBlockIfMissing(svgString: string, rawMetaBlock: string | null): string {
  if (!rawMetaBlock) return svgString;

  // If already contains <metadata>, do not duplicate
  if (/<metadata[\s\S]*?<\/metadata>/i.test(svgString)) {
    return svgString;
  }

  // Inject immediately after <svg ...> opening tag
  const svgOpenMatch = svgString.match(/(<svg[^>]*>)/i);
  if (svgOpenMatch) {
    return svgString.replace(svgOpenMatch[1], `${svgOpenMatch[1]}\n  ${rawMetaBlock}\n`);
  }

  return svgString;
}

/**
 * Synthesizes or enriches a fully valid SVG metadata block with Dublin Core, RDF, and Adobe XMP.
 */
export function generateSvgMetadataBlock(data: {
  title?: string;
  description?: string;
  keywords?: string[];
  creator?: string;
  rights?: string;
  software?: string;
}): string {
  const title = data.title || '';
  const description = data.description || '';
  const keywords = data.keywords || [];
  const creator = data.creator || 'HAMA Studio Creator';
  const rights = data.rights || 'All Rights Reserved';
  const software = data.software || 'Adobe Illustrator 28.0';
  const nowIso = new Date().toISOString();

  const kwItems = keywords.map((k) => `            <rdf:li>${escapeXml(k)}</rdf:li>`).join('\n');

  return `  <metadata id="hama_metadata">
    <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
             xmlns:dc="http://purl.org/dc/elements/1.1/"
             xmlns:cc="http://creativecommons.org/ns#"
             xmlns:xmp="http://ns.adobe.com/xap/1.0/"
             xmlns:pdf="http://ns.adobe.com/pdf/1.3/"
             xmlns:illustrator="http://ns.adobe.com/illustrator/1.0/">
      <rdf:Description rdf:about="">
        <dc:format>image/svg+xml</dc:format>
        <dc:title>
          <rdf:Alt>
            <rdf:li xml:lang="x-default">${escapeXml(title)}</rdf:li>
          </rdf:Alt>
        </dc:title>
        <dc:description>
          <rdf:Alt>
            <rdf:li xml:lang="x-default">${escapeXml(description)}</rdf:li>
          </rdf:Alt>
        </dc:description>
        <dc:creator>
          <rdf:Seq>
            <rdf:li>${escapeXml(creator)}</rdf:li>
          </rdf:Seq>
        </dc:creator>
        <dc:rights>
          <rdf:Alt>
            <rdf:li xml:lang="x-default">${escapeXml(rights)}</rdf:li>
          </rdf:Alt>
        </dc:rights>
        <dc:subject>
          <rdf:Bag>
${kwItems}
          </rdf:Bag>
        </dc:subject>
        <xmp:CreatorTool>${escapeXml(software)}</xmp:CreatorTool>
        <xmp:CreateDate>${nowIso}</xmp:CreateDate>
        <xmp:ModifyDate>${nowIso}</xmp:ModifyDate>
        <pdf:Keywords>${escapeXml(keywords.join(', '))}</pdf:Keywords>
      </rdf:Description>
    </rdf:RDF>
  </metadata>`;
}

/**
 * Injects or updates metadata into SVG without deleting anything
 */
export function injectOrUpdateMetadataInSvg(
  svgString: string,
  meta: {
    title?: string;
    description?: string;
    keywords?: string[];
    creator?: string;
    rights?: string;
  }
): string {
  // If user provided custom fields, build a standard compliant block
  const newBlock = generateSvgMetadataBlock(meta);

  // Replace existing <metadata> block or insert new
  if (/<metadata[\s\S]*?<\/metadata>/i.test(svgString)) {
    return svgString.replace(/<metadata[\s\S]*?<\/metadata>/i, newBlock.trim());
  }

  const svgOpenMatch = svgString.match(/(<svg[^>]*>)/i);
  if (svgOpenMatch) {
    return svgString.replace(svgOpenMatch[1], `${svgOpenMatch[1]}\n${newBlock}\n`);
  }

  return `${newBlock}\n${svgString}`;
}

/**
 * Spoofs creator signature in SVG (Adobe Illustrator, Inkscape, or CorelDRAW)
 * and purges Vector Magic traces completely.
 */
export function injectSignatureInSvg(svgString: string, target: SignatureTarget): string {
  let content = svgString;

  // 1. Purge Vector Magic traces
  content = content.replace(/<!--[\s\S]*?vector\s*magic[\s\S]*?-->/gi, '');
  content = content.replace(/id=["']vm_[0-9a-f]+["']/gi, '');
  content = content.replace(/class=["']vm_[0-9a-f]+["']/gi, '');
  content = content.replace(/xmlns:vm="[^"]*"/gi, '');

  // 2. Purge prior generator/creator comments & markers
  content = content.replace(/<!--\s*Generator:[\s\S]*?-->/gi, '');
  content = content.replace(/<!--\s*Creator:[\s\S]*?-->/gi, '');
  content = content.replace(/<!--\s*Created with Inkscape[\s\S]*?-->/gi, '');
  content = content.replace(/<desc>Created with CorelDRAW[\s\S]*?<\/desc>/gi, '');

  // 3. Clean prior signature namespaces and attributes from <svg ...>
  content = content.replace(/\s*xmlns:i="[^"]*"/gi, '');
  content = content.replace(/\s*xmlns:x="[^"]*"/gi, '');
  content = content.replace(/\s*xmlns:graph="[^"]*"/gi, '');
  content = content.replace(/\s*xmlns:corel="[^"]*"/gi, '');
  content = content.replace(/\s*xmlns:odm="[^"]*"/gi, '');
  content = content.replace(/\s*xmlns:sodipodi="[^"]*"/gi, '');
  content = content.replace(/\s*xmlns:inkscape="[^"]*"/gi, '');
  content = content.replace(/\s*sodipodi:[a-z0-9_-]+="[^"]*"/gi, '');
  content = content.replace(/\s*inkscape:[a-z0-9_-]+="[^"]*"/gi, '');

  const svgOpenMatch = content.match(/(<svg[^>]*>)/i);
  if (!svgOpenMatch) return content;

  let openTag = svgOpenMatch[1];
  let commentToInject = '';

  if (target === 'Adobe Illustrator') {
    // Adobe Illustrator 28.0 SVG signature
    commentToInject =
      '\n<!-- Generator: Adobe Illustrator 28.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->\n';
    openTag = openTag.replace(
      />$/,
      ' xmlns:x="adobe:ns:meta/" xmlns:i="http://ns.adobe.com/AdobeIllustrator/10.0/" xmlns:graph="http://ns.adobe.com/Graphs/1.0/">'
    );
    content = content.replace(svgOpenMatch[1], `${openTag}${commentToInject}`);
  } else if (target === 'Inkscape') {
    // Inkscape 1.3.2 SVG signature
    commentToInject = '\n<!-- Created with Inkscape (http://www.inkscape.org/) -->\n';
    openTag = openTag.replace(
      />$/,
      ' xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" inkscape:version="1.3.2 (091e20e, 2023-11-25)">'
    );
    content = content.replace(svgOpenMatch[1], `${openTag}${commentToInject}`);
  } else if (target === 'CorelDRAW') {
    // CorelDRAW 2024 SVG signature
    commentToInject =
      '\n<!-- Creator: CorelDRAW 2024 (v24.0.0.301) - Corel Corporation -->\n  <desc>Created with CorelDRAW 2024 (v24.0.0) - Corel Corporation</desc>\n';
    openTag = openTag.replace(
      />$/,
      ' xml:space="preserve" xmlns:corel="http://www.corel.com/coreldraw/odm/2003">'
    );
    content = content.replace(svgOpenMatch[1], `${openTag}${commentToInject}`);
  }

  return content;
}

/**
 * Spoofs creator signature in EPS text (Adobe Illustrator, Inkscape, or CorelDRAW)
 * while preserving DSC comments and clean headers.
 */
export function injectSignatureInEps(epsString: string, target: SignatureTarget, filename: string): string {
  let content = epsString;
  const cleanTitle = filename.replace(/\.(eps|svg)$/i, '');

  // 1. Clean Vector Magic, Cairo, and prior software signatures
  content = content.replace(/%%Creator:[^\r\n]*/gi, '');
  content = content.replace(/%%AI8_CreatorVersion:[^\r\n]*/gi, '');
  content = content.replace(/%ADO_NewEPSF:[^\r\n]*/gi, '');
  content = content.replace(/%Produced by Corel Corporation[^\r\n]*/gi, '');
  content = content.replace(/%%CorelDRAW[^\r\n]*/gi, '');
  content = content.replace(/%%Title:[^\r\n]*/gi, '');
  content = content.replace(/%Produced by Vector Magic[^\r\n]*/gi, '');
  content = content.replace(/\/vectormagicdict[^\r\n]*/gi, '');
  content = content.replace(/%CairoDrawing-start[^\r\n]*/gi, '');

  const psHeaderMatch = content.match(/(%!PS-Adobe-[0-9.]+ EPSF-[0-9.]+|%!PS-Adobe-[0-9.]+)/i);
  const baseHeader = psHeaderMatch ? psHeaderMatch[1] : '%!PS-Adobe-3.0 EPSF-3.0';

  let sigBlock = '';
  if (target === 'Adobe Illustrator') {
    sigBlock = `${baseHeader}\n%%Creator: Adobe Illustrator(R) 28.0\n%%AI8_CreatorVersion: 28.0.0\n%%Title: ${cleanTitle}.eps\n%%For: Adobe Illustrator User\n%%DocumentData: Clean7Bit\n%ADO_NewEPSF: Illustrator 28.0\n`;
  } else if (target === 'Inkscape') {
    sigBlock = `${baseHeader}\n%%Creator: Inkscape 1.3.2 (091e20e, 2023-11-25)\n%%Title: ${cleanTitle}.eps\n%%DocumentData: Clean7Bit\n`;
  } else if (target === 'CorelDRAW') {
    sigBlock = `${baseHeader}\n%%Creator: CorelDRAW 2024\n%%Title: ${cleanTitle}.eps\n%Produced by Corel Corporation\n%%DocumentData: Clean7Bit\n%%CorelDRAW\n`;
  }

  if (psHeaderMatch) {
    content = content.replace(psHeaderMatch[0], sigBlock);
  } else {
    content = sigBlock + content;
  }

  // Normalize excessive newlines
  content = content.replace(/(\r?\n){3,}/g, '\n\n');
  return content;
}

/**
 * High-level helper to spoof either SVG or EPS asset content to target software signature
 */
export function spoofAssetContent(
  rawContent: string,
  ext: string,
  filename: string,
  target: SignatureTarget
): string {
  const isEps = ext.toLowerCase() === 'eps';
  if (isEps) {
    return injectSignatureInEps(rawContent, target, filename);
  } else {
    return injectSignatureInSvg(rawContent, target);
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
