import { ProcessedResult } from '../types';

export interface FolderSaveReport {
  success: boolean;
  folderName: string;
  savedCount: number;
  totalCount: number;
  errors: string[];
}

/**
 * Checks if File System Access API is supported in the current environment
 */
export function isFileSystemAccessSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

/**
 * Requests the user to pick an output directory on their local machine
 */
export async function pickOutputDirectory(): Promise<FileSystemDirectoryHandle | null> {
  if (!isFileSystemAccessSupported()) {
    throw new Error(
      'Browser Anda belum mendukung File System Access API secara langsung. Silakan gunakan tombol "Unduh Semua (.ZIP)".'
    );
  }

  try {
    const handle = await (window as any).showDirectoryPicker({
      id: 'hama_studio_export_dir',
      mode: 'readwrite',
      startIn: 'downloads',
    });
    return handle as FileSystemDirectoryHandle;
  } catch (err: any) {
    if (err.name === 'AbortError') {
      return null; // User cancelled the picker dialog
    }
    if (err.name === 'SecurityError') {
      throw new Error(
        'Akses pemilihan folder lokal dibatasi oleh kebijakan keamanan iframe browser. Silakan unduh menggunakan tombol "Unduh Semua (.ZIP)" atau buka di jendela baru.'
      );
    }
    throw err;
  }
}

/**
 * Saves processed results directly into the chosen directory handle
 */
export async function saveResultsToFolder(
  dirHandle: FileSystemDirectoryHandle,
  results: ProcessedResult[]
): Promise<FolderSaveReport> {
  const errors: string[] = [];
  let savedCount = 0;

  const validItems = results.filter((r) => r.success && r.outputContent);

  for (const item of validItems) {
    try {
      const fileHandle = await dirHandle.getFileHandle(item.outputName, { create: true });
      const writable = await (fileHandle as any).createWritable();

      if (typeof item.outputContent === 'string') {
        await writable.write(item.outputContent);
      } else if (item.outputContent instanceof Blob) {
        await writable.write(item.outputContent);
      }

      await writable.close();
      savedCount++;
    } catch (err: any) {
      errors.push(`Gagal menyimpan ${item.outputName}: ${err.message || String(err)}`);
    }
  }

  return {
    success: errors.length === 0 && savedCount > 0,
    folderName: dirHandle.name,
    savedCount,
    totalCount: validItems.length,
    errors,
  };
}
