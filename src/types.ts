export type SignatureTarget = 'Adobe Illustrator' | 'Inkscape' | 'CorelDRAW';

export type MicrostockResolution =
  | 'Original (Tanpa Resize)'
  | '4 MP (~2000x2000 px) - Min. Microstock'
  | '6 MP (~2450x2450 px)'
  | '8 MP (~2830x2830 px)'
  | '10 MP (~3162x3162 px)'
  | '15 MP (~3873x3873 px)'
  | '25 MP (~5000x5000 px)';

export interface ExtractedMetadata {
  hasMetadata: boolean;
  title: string;
  description: string;
  keywords: string[];
  creator: string;
  rights: string;
  creationDate: string;
  software: string;
  rawBlock?: string;
}

export type OriginCategory =
  | 'Adobe Illustrator'
  | 'CorelDRAW'
  | 'Inkscape'
  | 'Vector Magic'
  | 'Affinity Designer'
  | 'Figma'
  | 'Canva'
  | 'Adobe Photoshop'
  | 'AI Generator'
  | 'Potrace / Auto-Trace'
  | 'Unknown / Generic';

export interface FileAuditInfo {
  filename: string;
  fileSize: number;
  extension: string;
  width: number;
  height: number;
  megapixels: number;
  isMicrostockReady: boolean; // >= 4 MP
  metadataStatus: 'SUDAH METADATA ✅' | 'BELUM METADATA ❌';
  metadataDetails: ExtractedMetadata;
  creator: string;
  detectedSoftware: string;
  originCategory: OriginCategory;
  creatorEvidence: string[];
  microstockSafe: boolean;
  microstockSafetyText: string;
  isVectorMagic: boolean;
  sourceAuditText: string;
  isFlaggedAiOrTrace: boolean;
  transparencyStatus: '✅ Transparan' | '❌ Solid BG' | '❌ Solid (No Alpha)' | 'N/A (EPS)' | 'Audit Error';
  previewUrl: string;
  rawContent?: string;
  originalFile: File;
}

export type OutputFormatChoice =
  | 'svg'
  | 'eps'
  | 'png'
  | 'jpg'
  | 'svg_eps'
  | 'bundle_all';

export interface SvgOptimizeSettings {
  simplifyNodes: boolean;
  cleanGradients: boolean;
  cleanColors: boolean;
  colorSimilarity: number;
  removeBg: boolean;
  targetBgColor: string;
  targetMp: MicrostockResolution;
  signatureTarget: SignatureTarget;
  preserveMetadataStrict: boolean;
  outputFormat?: OutputFormatChoice;
  flipY?: boolean;
  customMetadata?: {
    title?: string;
    description?: string;
    keywords?: string[];
    author?: string;
    copyright?: string;
  };
}

export interface EpsOptimizeSettings {
  fixBoundingBox: boolean;
  simplifyNodes: boolean;
  cleanGradients: boolean;
  cleanColors: boolean;
  colorSimilarity: number;
  removeBg?: boolean;
  targetBgColor?: string;
  targetMp: MicrostockResolution;
  signatureTarget: SignatureTarget;
  preserveMetadataStrict: boolean;
  outputFormat?: OutputFormatChoice;
  flipY?: boolean;
}

export type MicrostockResolutionOption =
  | 'Original'
  | '4 MP (Minimum Microstock)'
  | '6 MP'
  | '8 MP'
  | '10 MP'
  | '12 MP'
  | '15 MP'
  | '20 MP'
  | '25 MP'
  | '30 MP'
  | '40 MP'
  | '50 MP'
  | '100 MP'
  | '150 MP'
  | '200 MP'
  | '256 MP (Ultra High)';

export interface VTracerSettings {
  colormode: 'color' | 'binary';
  hierarchical: 'stacked' | 'cutout';
  mode: 'spline' | 'polygon' | 'none';
  filter_speckle: number;
  color_precision: number;
  path_precision: number;
  auto_enhance: boolean;
}

export interface ProcessedResult {
  id: string;
  originalName: string;
  outputName: string;
  outputContent: string | Blob;
  outputType: 'svg' | 'eps' | 'png' | 'jpg' | 'psd';
  originalSize: number;
  optimizedSize: number;
  compressionRatio: number;
  success: boolean;
  error?: string;
  previewUrl?: string;
  metadataPreserved: boolean;
  detectedKeywordsCount: number;
  title?: string;
  dimensions?: { width: number; height: number };
}
