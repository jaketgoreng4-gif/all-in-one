/**
 * Sample test vector assets to test all features instantly
 */

export const SAMPLE_SVG_WITH_METADATA = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Adobe Illustrator 28.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
     x="0px" y="0px" width="800px" height="800px" viewBox="0 0 800 800">
  <metadata>
    <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
             xmlns:dc="http://purl.org/dc/elements/1.1/"
             xmlns:xmp="http://ns.adobe.com/xap/1.0/"
             xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
      <rdf:Description rdf:about="">
        <dc:format>image/svg+xml</dc:format>
        <dc:title>
          <rdf:Alt>
            <rdf:li xml:lang="x-default">Golden Sunset Mandala Vector</rdf:li>
          </rdf:Alt>
        </dc:title>
        <dc:description>
          <rdf:Alt>
            <rdf:li xml:lang="x-default">Handcrafted geometric mandala icon with solar radiance gradient.</rdf:li>
          </rdf:Alt>
        </dc:description>
        <dc:creator>
          <rdf:Seq>
            <rdf:li>HAMA Master Artist</rdf:li>
          </rdf:Seq>
        </dc:creator>
        <dc:rights>
          <rdf:Alt>
            <rdf:li xml:lang="x-default">Commercial License - All Rights Reserved</rdf:li>
          </rdf:Alt>
        </dc:rights>
        <dc:subject>
          <rdf:Bag>
            <rdf:li>mandala</rdf:li>
            <rdf:li>vector</rdf:li>
            <rdf:li>sunset</rdf:li>
            <rdf:li>golden</rdf:li>
            <rdf:li>geometric</rdf:li>
            <rdf:li>ornament</rdf:li>
            <rdf:li>zen</rdf:li>
            <rdf:li>meditation</rdf:li>
          </rdf:Bag>
        </dc:subject>
        <xmp:CreatorTool>Adobe Illustrator 28.0</xmp:CreatorTool>
        <pdf:Keywords>mandala, vector, sunset, golden, geometric, ornament</pdf:Keywords>
      </rdf:Description>
    </rdf:RDF>
  </metadata>
  <defs>
    <linearGradient id="grad1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f59e0b" stop-opacity="1" />
      <stop offset="100%" stop-color="#ef4444" stop-opacity="1" />
    </linearGradient>
    <linearGradient id="grad_duplicate" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f59e0b" stop-opacity="1" />
      <stop offset="100%" stop-color="#ef4444" stop-opacity="1" />
    </linearGradient>
  </defs>
  <!-- Background Solid White (Can be removed with Remove BG) -->
  <rect width="100%" height="100%" fill="#FFFFFF" />
  <g transform="translate(400, 400)">
    <circle r="260" fill="none" stroke="url(#grad1)" stroke-width="12" />
    <circle r="180" fill="url(#grad_duplicate)" opacity="0.9" />
    <polygon points="0,-220 50,-50 220,0 50,50 0,220 -50,50 -220,0 -50,-50" fill="#fbbf24" stroke="#d97706" stroke-width="6" />
    <circle r="60" fill="#ffffff" />
    <circle r="30" fill="#0ea5e9" />
  </g>
</svg>`;

export const SAMPLE_SVG_VM_UNOPTIMIZED = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Vector Magic 1.15, produced by vector magic -->
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:vm="http://vectormagic.com"
     width="600" height="600" viewBox="0 0 600 600" shape-rendering="geometricprecision">
  <rect id="vm_bg" width="600" height="600" fill="#ffffff" />
  <g id="vm_layer_0">
    <path class="vm_shape" d="M 150.12345 150.98765 C 200.55555 100.22222 400.11111 100.88888 450.44444 150.77777 C 500.99999 200.33333 500.12345 400.45678 450.78901 450.65432 C 400.11122 500.22233 200.33344 500.44455 150.12345 450.65432 Z" fill="#0ea5e9" />
    <circle cx="300" cy="300" r="80" fill="#10b981" />
    <path d="M 270 270 L 330 330 M 330 270 L 270 330" stroke="#ffffff" stroke-width="16" stroke-linecap="round" />
  </g>
</svg>`;

export const SAMPLE_EPS_POSTSCRIPT = `%!PS-Adobe-3.0 EPSF-3.0
%%BoundingBox: 0 0 500 500
%%HiResBoundingBox: 0.000 0.000 500.000 500.000
%%Creator: Vector Magic 1.15
%%Title: sample_badge_vector.eps
%%CreationDate: 2026-05-12
%%For: User
/vectormagicdict 100 dict def
vectormagicdict begin
0 0 500 500 re fill
0.05 0.65 0.91 setrgbcolor
50 50 400 400 re
4 setlinewidth
stroke
0.06 0.72 0.50 setrgbcolor
250 250 120 0 360 arc
fill
1 1 1 setrgbcolor
200 250 moveto
300 250 lineto
10 setlinewidth
stroke
showpage
%%EOF`;
