import JSZip from 'jszip';
import { ProcessedResult } from '../types';

/**
 * Trigger immediate browser download of a string or blob
 */
export function downloadFile(content: string | Blob, filename: string, mimeType?: string) {
  let resolvedMime = mimeType;
  if (!resolvedMime) {
    if (content instanceof Blob && content.type) {
      resolvedMime = content.type;
    } else {
      const lower = filename.toLowerCase();
      if (lower.endsWith('.svg')) resolvedMime = 'image/svg+xml';
      else if (lower.endsWith('.eps')) resolvedMime = 'application/postscript';
      else if (lower.endsWith('.png')) resolvedMime = 'image/png';
      else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) resolvedMime = 'image/jpeg';
      else if (lower.endsWith('.psd')) resolvedMime = 'image/vnd.adobe.photoshop';
      else if (lower.endsWith('.zip')) resolvedMime = 'application/zip';
      else resolvedMime = 'application/octet-stream';
    }
  }

  const blob = typeof content === 'string' ? new Blob([content], { type: resolvedMime }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Downloads multiple processed files as a clean ZIP archive
 */
export async function downloadZipArchive(
  results: ProcessedResult[],
  archiveName = 'HAMA_STUDIO_OPTIMIZED.zip'
): Promise<void> {
  const zip = new JSZip();

  for (const item of results) {
    if (item.success && item.outputContent) {
      zip.file(item.outputName, item.outputContent);
    }
  }

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });

  downloadFile(zipBlob, archiveName, 'application/zip');
}
