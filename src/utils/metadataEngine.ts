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

  // Detect Software
  const textLow = text.toLowerCase();
  if (textLow.includes('adobe illustrator') || textLow.includes('xmlns:ai') || textLow.includes('ai8_creatorversion')) {
    software = 'Adobe Illustrator';
  } else if (textLow.includes('inkscape') || textLow.includes('sodipodi')) {
    software = 'Inkscape';
  } else if (textLow.includes('vector magic') || textLow.includes('vectormagic')) {
    software = 'Vector Magic';
  } else if (textLow.includes('photoshop')) {
    software = 'Adobe Photoshop';
  } else if (textLow.includes('coreldraw')) {
    software = 'CorelDRAW';
  } else if (textLow.includes('canva')) {
    software = 'Canva';
  } else if (creator) {
    software = creator;
  } else {
    software = 'Unknown';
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
 * Spoofs creator signature in SVG (Adobe Illustrator or Inkscape)
 * and purges Vector Magic traces completely.
 */
export function injectSignatureInSvg(svgString: string, target: SignatureTarget): string {
  let content = svgString;

  // Purge Vector Magic traces
  content = content.replace(/<!--[\s\S]*?vector\s*magic[\s\S]*?-->/gi, '');
  content = content.replace(/id=["']vm_[0-9a-f]+["']/gi, '');
  content = content.replace(/class=["']vm_[0-9a-f]+["']/gi, '');
  content = content.replace(/xmlns:vm="[^"]*"/gi, '');

  if (target === 'Adobe Illustrator') {
    // Clean Inkscape specific namespaces
    content = content.replace(/<!--[\s\S]*?inkscape[\s\S]*?-->/gi, '');
    content = content.replace(/xmlns:sodipodi="[^"]*"/gi, '');
    content = content.replace(/xmlns:inkscape="[^"]*"/gi, '');
    content = content.replace(/sodipodi:[a-z0-9_-]+="[^"]*"/gi, '');
    content = content.replace(/inkscape:[a-z0-9_-]+="[^"]*"/gi, '');
    content = content.replace(/<!--\s*Generator:.*?-->/gi, '');

    const aiComment =
      '\n<!-- Generator: Adobe Illustrator 28.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->\n';

    // Insert comment right after opening <svg> tag
    const svgOpenMatch = content.match(/(<svg[^>]*>)/i);
    if (svgOpenMatch) {
      let openTag = svgOpenMatch[1];
      if (!openTag.includes('xmlns:x=')) {
        openTag = openTag.replace(
          />$/,
          ' xmlns:x="adobe:ns:meta/" xmlns:i="http://ns.adobe.com/AdobeIllustrator/10.0/">'
        );
      }
      content = content.replace(svgOpenMatch[1], `${openTag}${aiComment}`);
    }
  } else {
    // Inkscape signature
    content = content.replace(/<!--\s*Generator:\s*Adobe Illustrator.*?-->/gi, '');
    content = content.replace(/<!--\s*Generator:.*?-->/gi, '');

    const inkComment = '\n<!-- Created with Inkscape (http://www.inkscape.org/) -->\n';
    const svgOpenMatch = content.match(/(<svg[^>]*>)/i);
    if (svgOpenMatch) {
      let openTag = svgOpenMatch[1];
      if (!openTag.includes('xmlns:inkscape=')) {
        openTag = openTag.replace(
          />$/,
          ' xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" inkscape:version="1.3.2">'
        );
      }
      content = content.replace(svgOpenMatch[1], `${openTag}${inkComment}`);
    }
  }

  return content;
}

/**
 * Spoofs creator signature in EPS text while preserving DSC comments and clean headers.
 */
export function injectSignatureInEps(epsString: string, target: SignatureTarget, filename: string): string {
  let content = epsString;

  // Clean Vector Magic and Cairo traces
  content = content.replace(/%%Creator:[^\r\n]*/gi, '');
  content = content.replace(/%%Title:[^\r\n]*/gi, '');
  content = content.replace(/%Produced by Vector Magic[^\r\n]*/gi, '');
  content = content.replace(/\/vectormagicdict[^\r\n]*/gi, '');
  content = content.replace(/%CairoDrawing-start[^\r\n]*/gi, '');

  const psHeaderMatch = content.match(/(%!PS-Adobe-[0-9.]+ EPSF-[0-9.]+|%!PS-Adobe-[0-9.]+)/i);
  const baseHeader = psHeaderMatch ? psHeaderMatch[1] : '%!PS-Adobe-3.0 EPSF-3.0';

  let sigBlock = '';
  if (target === 'Adobe Illustrator') {
    sigBlock = `${baseHeader}\n%%Creator: Adobe Illustrator(R) 28.0\n%%AI8_CreatorVersion: 28.0.0\n%%Title: ${filename}\n%%For: Adobe Illustrator User\n%%DocumentData: Clean7Bit\n%ADO_NewEPSF: Illustrator 28.0\n`;
  } else {
    sigBlock = `${baseHeader}\n%%Creator: Inkscape 1.3.2\n%%Title: ${filename}\n`;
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
