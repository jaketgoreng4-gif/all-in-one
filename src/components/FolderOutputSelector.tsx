import React, { useState } from 'react';
import {
  FolderOpen,
  FolderCheck,
  FolderSync,
  AlertCircle,
  CheckCircle2,
  X,
  HardDrive,
  Download,
} from 'lucide-react';
import { ProcessedResult } from '../types';
import {
  isFileSystemAccessSupported,
  pickOutputDirectory,
  saveResultsToFolder,
  FolderSaveReport,
} from '../utils/fileSystem';
import { downloadZipArchive } from '../utils/exporter';

interface FolderOutputSelectorProps {
  selectedDir: FileSystemDirectoryHandle | null;
  onSelectDir: (handle: FileSystemDirectoryHandle | null) => void;
  resultsToSave?: ProcessedResult[];
  accentColor?: 'emerald' | 'cyan' | 'indigo';
}

export const FolderOutputSelector: React.FC<FolderOutputSelectorProps> = ({
  selectedDir,
  onSelectDir,
  resultsToSave = [],
  accentColor = 'emerald',
}) => {
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const isSupported = isFileSystemAccessSupported();

  const handlePickFolder = async () => {
    setFeedback(null);
    try {
      const handle = await pickOutputDirectory();
      if (handle) {
        onSelectDir(handle);
        setFeedback({
          type: 'success',
          message: `Folder "${handle.name}" dipilih sebagai direktori output.`,
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'Gagal memilih folder.',
      });
    }
  };

  const handleSaveNow = async () => {
    if (!resultsToSave || resultsToSave.length === 0) {
      setFeedback({
        type: 'info',
        message: 'Belum ada berkas hasil optimasi untuk disimpan.',
      });
      return;
    }

    if (!selectedDir) {
      // Prompt pick first
      try {
        const handle = await pickOutputDirectory();
        if (handle) {
          onSelectDir(handle);
          await executeSave(handle);
        }
      } catch (err: any) {
        setFeedback({
          type: 'error',
          message: err.message || 'Gagal memilih folder.',
        });
      }
      return;
    }

    await executeSave(selectedDir);
  };

  const executeSave = async (dirHandle: FileSystemDirectoryHandle) => {
    setIsSaving(true);
    setFeedback(null);
    try {
      const report: FolderSaveReport = await saveResultsToFolder(dirHandle, resultsToSave);
      if (report.savedCount > 0) {
        setFeedback({
          type: 'success',
          message: `✅ Sukses! ${report.savedCount} berkas disimpan langsung ke folder "${report.folderName}".`,
        });
      } else {
        setFeedback({
          type: 'error',
          message:
            report.errors[0] || 'Tidak ada berkas yang berhasil disimpan ke folder tujuan.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: `Terjadi kendala saat menyimpan: ${err.message || String(err)}`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const colorClasses = {
    emerald: {
      border: 'border-[#10b981]/40',
      activeBorder: 'border-[#10b981]',
      badgeBg: 'bg-[#10b981]/15',
      badgeText: 'text-[#10b981]',
      btnBg: 'bg-[#10b981] hover:bg-[#059669]',
      focusText: 'text-[#6ee7b7]',
    },
    cyan: {
      border: 'border-[#0ea5e9]/40',
      activeBorder: 'border-[#0ea5e9]',
      badgeBg: 'bg-[#0ea5e9]/15',
      badgeText: 'text-[#0ea5e9]',
      btnBg: 'bg-[#0ea5e9] hover:bg-[#0284c7]',
      focusText: 'text-[#38bdf8]',
    },
    indigo: {
      border: 'border-[#818cf8]/40',
      activeBorder: 'border-[#818cf8]',
      badgeBg: 'bg-[#818cf8]/15',
      badgeText: 'text-[#818cf8]',
      btnBg: 'bg-[#6366f1] hover:bg-[#4f46e5]',
      focusText: 'text-[#a5b4fc]',
    },
  }[accentColor];

  return (
    <div
      className={`bg-[#0f172a] border rounded-xl p-4 flex flex-col gap-3 shadow-inner ${
        selectedDir ? colorClasses.activeBorder : colorClasses.border
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <HardDrive className={`w-4 h-4 ${colorClasses.badgeText}`} />
          <h4 className="text-xs font-bold text-[#f8fafc] uppercase tracking-wider">
            Folder Output (Langsung ke Komputer)
          </h4>
        </div>
        <span
          className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${colorClasses.badgeBg} ${colorClasses.badgeText}`}
        >
          {selectedDir ? 'Folder Terhubung' : 'Penyimpanan Lokal'}
        </span>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-[#1e293b]/80 p-3 rounded-lg border border-[#334155]">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              selectedDir ? 'bg-[#10b981]/20 text-[#10b981]' : 'bg-[#334155] text-[#94a3b8]'
            }`}
          >
            {selectedDir ? <FolderCheck className="w-5 h-5" /> : <FolderOpen className="w-5 h-5" />}
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-[11px] text-[#94a3b8] font-medium">Direktori Penyimpanan:</span>
            <p className="text-xs font-bold text-[#f8fafc] truncate font-mono">
              {selectedDir ? selectedDir.name : 'Belum memilih folder (Default: Unduhan Browser)'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePickFolder}
            className="px-3 py-1.5 bg-[#334155] hover:bg-[#475569] text-[#f8fafc] text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            {selectedDir ? 'Ganti Folder' : 'Pilih Folder Output'}
          </button>
          {selectedDir && (
            <button
              type="button"
              onClick={() => {
                onSelectDir(null);
                setFeedback(null);
              }}
              title="Lepas folder terpilih"
              className="p-1.5 text-[#94a3b8] hover:text-[#ef4444] rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Button to directly save results to this folder if results are available */}
      {resultsToSave.length > 0 && (
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#334155]/60">
          <span className="text-[11px] text-[#94a3b8]">
            Siap disimpan: <strong className="text-[#f8fafc]">{resultsToSave.length} berkas</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveNow}
              disabled={isSaving}
              className={`px-3 py-1.5 text-white text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 shadow ${
                colorClasses.btnBg
              } ${isSaving ? 'opacity-60 cursor-wait' : 'cursor-pointer active:scale-95'}`}
            >
              <FolderSync className={`w-3.5 h-3.5 ${isSaving ? 'animate-spin' : ''}`} />
              {isSaving
                ? 'Menyimpan...'
                : selectedDir
                ? `Simpan ke "${selectedDir.name}"`
                : 'Pilih Folder & Simpan'}
            </button>
          </div>
        </div>
      )}

      {/* Real-time Status / Feedback */}
      {feedback && (
        <div
          className={`flex items-start gap-2 p-2.5 rounded-lg text-xs font-medium border ${
            feedback.type === 'success'
              ? 'bg-[#10b981]/15 text-[#6ee7b7] border-[#10b981]/30'
              : feedback.type === 'error'
              ? 'bg-[#ef4444]/15 text-[#fca5a5] border-[#ef4444]/30'
              : 'bg-[#0ea5e9]/15 text-[#7dd3fc] border-[#0ea5e9]/30'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#10b981] shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-[#ef4444] shrink-0 mt-0.5" />
          )}
          <span className="leading-tight flex-1">{feedback.message}</span>
          <button
            onClick={() => setFeedback(null)}
            className="text-[#94a3b8] hover:text-white shrink-0 ml-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
