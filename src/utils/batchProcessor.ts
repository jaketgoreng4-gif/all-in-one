import { ProcessedResult } from '../types';
import { saveResultsToFolder } from './fileSystem';
import { downloadZipArchive } from './exporter';

export interface BatchItem<T = unknown> {
  id: string;
  file: File;
  data?: T;
  previewUrl?: string;
}

export interface BatchProgress {
  current: number;
  total: number;
  percentage: number;
  currentFilename: string;
  statusText: string;
}

export interface BatchSummary {
  total: number;
  successCount: number;
  failCount: number;
  errorLog: string[];
  results: ProcessedResult[];
}

/**
 * Runs batch processing on multiple files safely without crashing the browser or freezing the UI.
 * Uses concurrency throttling and micro-task yielding (setTimeout) to preserve memory and 60fps UI.
 */
export async function runSafeBatch<T>(
  items: BatchItem<T>[],
  processFn: (
    item: BatchItem<T>,
    index: number
  ) => Promise<ProcessedResult | ProcessedResult[]>,
  options: {
    concurrency?: number;
    outputDir?: FileSystemDirectoryHandle | null;
    onProgress?: (progress: BatchProgress) => void;
    onStatusChange?: (status: string) => void;
  } = {}
): Promise<BatchSummary> {
  const { concurrency = 2, outputDir, onProgress, onStatusChange } = options;
  const total = items.length;
  const results: ProcessedResult[] = [];
  const errorLog: string[] = [];
  let successCount = 0;
  let failCount = 0;
  let processedCount = 0;

  if (total === 0) {
    return { total: 0, successCount: 0, failCount: 0, errorLog: [], results: [] };
  }

  onStatusChange?.(`Memulai pemrosesan batch ${total} file...`);

  // Process items in chunks of `concurrency`
  for (let i = 0; i < total; i += concurrency) {
    const chunk = items.slice(i, i + concurrency);

    const chunkPromises = chunk.map(async (item, chunkIndex) => {
      const actualIndex = i + chunkIndex;
      onProgress?.({
        current: actualIndex + 1,
        total,
        percentage: Math.round(((actualIndex + 1) / total) * 100),
        currentFilename: item.file.name,
        statusText: `Memproses: ${item.file.name} (${actualIndex + 1}/${total})...`,
      });

      try {
        const res = await processFn(item, actualIndex);
        // A processor may return several results for one input (e.g. PSD + JPG).
        const resList = Array.isArray(res) ? res : [res];
        if (resList.length > 0 && resList.every((r) => r.success)) {
          successCount++;
        } else {
          failCount++;
          const firstErr = resList.find((r) => !r.success);
          errorLog.push(`- ${item.file.name}: ${firstErr?.error || 'Gagal diproses'}`);
        }
        results.push(...resList);
      } catch (err: unknown) {
        failCount++;
        const msg = err instanceof Error ? err.message : String(err);
        errorLog.push(`- ${item.file.name}: ${msg}`);
        results.push({
          id: item.id,
          originalName: item.file.name,
          outputName: item.file.name,
          outputContent: '',
          outputType: 'svg',
          originalSize: item.file.size,
          optimizedSize: item.file.size,
          compressionRatio: 0,
          success: false,
          error: msg,
          metadataPreserved: false,
          detectedKeywordsCount: 0,
        });
      } finally {
        processedCount++;
      }
    });

    await Promise.all(chunkPromises);

    // Yield control back to browser to prevent memory spikes & UI freeze
    await new Promise((r) => setTimeout(r, 16));
  }

  // Auto-save to output directory if folder handle is set
  if (outputDir && results.length > 0) {
    try {
      onStatusChange?.(`Menyimpan ${results.filter((r) => r.success).length} file ke folder tujuan...`);
      await saveResultsToFolder(outputDir, results);
    } catch (saveErr) {
      errorLog.push(`Penyimpanan folder gagal: ${saveErr instanceof Error ? saveErr.message : String(saveErr)}`);
    }
  }

  onStatusChange?.(`Selesai! Berhasil: ${successCount}, Gagal: ${failCount}`);

  return {
    total,
    successCount,
    failCount,
    errorLog,
    results,
  };
}
