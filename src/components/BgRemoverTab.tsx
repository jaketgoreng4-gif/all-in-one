import React, { useState } from 'react';
import {
  Upload,
  Scissors,
  Download,
  Trash2,
  FileCheck,
  CheckCircle2,
  FolderArchive,
  Layers,
  Sparkles,
} from 'lucide-react';
import { ProcessedResult } from '../types';
import { removeSvgBackground, removeImageBackground, BgRemoverSettings } from '../utils/bgRemoverEngine';
import { downloadFile, downloadZipArchive } from '../utils/exporter';
import { FolderOutputSelector } from './FolderOutputSelector';
import { runSafeBatch, BatchItem, BatchSummary } from '../utils/batchProcessor';

interface BgRemoverTabProps {
  outputDir?: FileSystemDirectoryHandle | null;
  onSelectOutputDir?: (dir: FileSystemDirectoryHandle | null) => void;
}

export const BgRemoverTab: React.FC<BgRemoverTabProps> = ({
  outputDir,
  onSelectOutputDir,
}) => {
  const [files, setFiles] = useState<BatchItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('Status: Siap.');
  const [processedResults, setProcessedResults] = useState<ProcessedResult[]>([]);
  const [activePreview, setActivePreview] = useState<ProcessedResult | null>(null);
  const [summaryReport, setSummaryReport] = useState<BatchSummary | null>(null);

  const [localOutputDir, setLocalOutputDir] = useState<FileSystemDirectoryHandle | null>(null);
  const activeOutputDir = outputDir !== undefined ? outputDir : localOutputDir;
  const setActiveOutputDir = onSelectOutputDir || setLocalOutputDir;

  // BG Remover Settings matching Python script
  const [settings, setSettings] = useState<BgRemoverSettings>({
    removeWhite: true,
    customColor: '',
  });

  const handleFileUpload = (fileList: FileList | null) => {
    if (!fileList) return;
    const newItems: BatchItem[] = [];
    const validExts = ['.svg', '.png', '.jpg', '.jpeg', '.bmp', '.webp', '.tiff'];

    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      const ext = '.' + f.name.split('.').pop()?.toLowerCase();
      if (validExts.includes(ext)) {
        let previewUrl = '';
        if (['.png', '.jpg', '.jpeg', '.bmp', '.webp'].includes(ext)) {
          previewUrl = URL.createObjectURL(f);
        }
        newItems.push({
          id: Math.random().toString(36).substring(2, 9),
          file: f,
          previewUrl,
        });
      }
    }

    setFiles((prev) => [...prev, ...newItems]);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files) {
      handleFileUpload(e.dataTransfer.files);
    }
  };

  const removeFile = (id: string) => {
    setFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const clearAll = () => {
    files.forEach((f) => {
      if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
    });
    setFiles([]);
    setProcessedResults([]);
    setProgress(0);
    setStatusText('Status: Siap.');
    setSummaryReport(null);
  };

  const runBgRemoval = async () => {
    if (files.length === 0) return;
    setIsProcessing(true);
    setProgress(0);
    setSummaryReport(null);

    const summary = await runSafeBatch(
      files,
      async (item) => {
        const ext = item.file.name.split('.').pop()?.toLowerCase() || '';
        const baseName = item.file.name.replace(/\.[^/.]+$/, '');

        if (ext === 'svg') {
          const text = await item.file.text();
          const { svg, removedCount } = removeSvgBackground(text, settings);
          const outputName = `${baseName}_nobg.svg`;
          const blob = new Blob([svg], { type: 'image/svg+xml' });
          const previewUrl = URL.createObjectURL(blob);

          return {
            id: item.id,
            originalName: item.file.name,
            outputName,
            outputContent: svg,
            outputType: 'svg',
            originalSize: item.file.size,
            optimizedSize: blob.size,
            compressionRatio: 0,
            success: true,
            previewUrl,
            metadataPreserved: true,
            detectedKeywordsCount: 0,
          };
        } else {
          // Raster Image Background Removal
          const { blob, previewUrl } = await removeImageBackground(item.file, settings);
          const outputName = `${baseName}_nobg.png`;

          return {
            id: item.id,
            originalName: item.file.name,
            outputName,
            outputContent: blob,
            outputType: 'png',
            originalSize: item.file.size,
            optimizedSize: blob.size,
            compressionRatio: 0,
            success: true,
            previewUrl,
            metadataPreserved: true,
            detectedKeywordsCount: 0,
          };
        }
      },
      {
        concurrency: 2,
        outputDir: activeOutputDir,
        onProgress: (p) => {
          setProgress(p.percentage);
          setStatusText(p.statusText);
        },
        onStatusChange: (s) => setStatusText(s),
      }
    );

    setProcessedResults(summary.results);
    setSummaryReport(summary);
    if (summary.results.length > 0) {
      setActivePreview(summary.results[0]);
    }
    setIsProcessing(false);
  };

  const downloadAllZip = () => {
    if (processedResults.length === 0) return;
    downloadZipArchive(processedResults, 'nobg_assets.zip');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* LEFT COLUMN: Controls & File Queue */}
      <div className="lg:col-span-4 flex flex-col gap-4">
        {/* Upload Card */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="bg-[#1e293b] border-2 border-dashed border-[#8338EC]/50 hover:border-[#8338EC] rounded-xl p-5 text-center flex flex-col items-center justify-center gap-3 transition-colors shadow-lg"
        >
          <div className="w-12 h-12 rounded-full bg-[#8338EC]/20 flex items-center justify-center text-[#8338EC]">
            <Scissors className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-[#f8fafc]">1. Masukkan File (SVG &amp; Gambar)</h3>
            <p className="text-xs text-[#94a3b8] mt-1">
              Bisa Drag &amp; Drop banyak file SVG, PNG, JPG tanpa batasan
            </p>
          </div>
          <input
            type="file"
            id="bg-upload-input"
            multiple
            accept=".svg,.png,.jpg,.jpeg,.bmp,.webp,.tiff"
            className="hidden"
            onChange={(e) => handleFileUpload(e.target.files)}
          />
          <div className="flex flex-wrap gap-2 justify-center w-full mt-1">
            <label
              htmlFor="bg-upload-input"
              className="px-4 py-2 bg-[#8338EC] hover:bg-[#722ed1] text-white text-xs font-bold rounded-lg cursor-pointer transition-colors flex items-center gap-2"
            >
              <Upload className="w-3.5 h-3.5" /> + Tambah File
            </label>
          </div>
        </div>

        {/* Removal Settings Card */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex flex-col gap-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
            Pengaturan Penghapusan Background
          </h4>

          <label className="flex items-center gap-2 cursor-pointer text-xs text-[#f8fafc]">
            <input
              type="checkbox"
              checked={settings.removeWhite}
              onChange={(e) => setSettings({ ...settings, removeWhite: e.target.checked })}
              className="rounded accent-[#8338EC] w-4 h-4 cursor-pointer"
            />
            <span>Hapus Warna Putih (White / #ffffff)</span>
          </label>

          <div className="flex items-center gap-2 pt-1 border-t border-[#334155]">
            <span className="text-xs text-[#94a3b8] whitespace-nowrap">Warna Custom (HEX):</span>
            <input
              type="text"
              placeholder="#000000"
              value={settings.customColor}
              onChange={(e) => setSettings({ ...settings, customColor: e.target.value })}
              className="bg-[#0f172a] border border-[#334155] rounded px-2.5 py-1 text-xs text-[#f8fafc] font-mono w-28"
            />
            {settings.customColor && (
              <div
                className="w-5 h-5 rounded border border-[#334155]"
                style={{ backgroundColor: settings.customColor }}
              />
            )}
          </div>
          <p className="text-[10px] text-[#64748b] italic">
            Deep Scan memeriksa class CSS, viewBox, fill, dan rect artboard secara rekursif.
          </p>
        </div>

        {/* File Queue List */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#8338EC]" />
              <h3 className="text-sm font-bold text-[#f8fafc]">
                DAFTAR FILE ({files.length})
              </h3>
            </div>
            {files.length > 0 && (
              <button
                onClick={clearAll}
                className="text-xs text-[#ef4444] hover:underline flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Bersihkan
              </button>
            )}
          </div>

          <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
            {files.length === 0 ? (
              <p className="text-xs text-[#64748b] text-center py-4">
                Belum ada file ditambahkan.
              </p>
            ) : (
              files.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between bg-[#0f172a] p-2 rounded-lg border border-[#334155] text-xs gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded bg-[#1e293b] border border-[#334155] overflow-hidden flex items-center justify-center shrink-0">
                      {f.previewUrl ? (
                        <img
                          src={f.previewUrl}
                          alt={f.file.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-[9px] font-bold text-[#8338EC]">
                          {f.file.name.split('.').pop()?.toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="font-mono text-[#f8fafc] font-medium truncate max-w-[200px]">
                        {f.file.name}
                      </span>
                      <span className="text-[10px] text-[#94a3b8]">
                        {(f.file.size / 1024).toFixed(1)} KB
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => removeFile(f.id)}
                    className="p-1 text-[#94a3b8] hover:text-[#ef4444] rounded hover:bg-[#1e293b] transition-colors shrink-0"
                    title="Hapus file"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Folder Output Selector */}
        <FolderOutputSelector
          selectedDir={activeOutputDir || null}
          onSelectDir={setActiveOutputDir}
          label="2. Pilih Folder Tujuan Output (SVG / PNG No BG):"
        />

        {/* Action Button */}
        <button
          onClick={runBgRemoval}
          disabled={files.length === 0 || isProcessing}
          className={`w-full py-3.5 rounded-xl font-bold text-sm transition-all shadow-lg flex items-center justify-center gap-2 ${
            files.length === 0 || isProcessing
              ? 'bg-[#334155] text-[#64748b] cursor-not-allowed'
              : 'bg-[#8338EC] hover:bg-[#722ed1] text-white shadow-[#8338EC]/30 cursor-pointer'
          }`}
        >
          <Scissors className="w-4 h-4" />
          {isProcessing
            ? `Memproses (${progress}%)...`
            : `HAPUS BACKGROUND (SVG/IMG) (${files.length} File)`}
        </button>

        {/* Progress Bar & Status */}
        <div className="space-y-1.5">
          <div className="w-full bg-[#1e293b] h-2.5 rounded-full overflow-hidden border border-[#334155]">
            <div
              className="bg-[#8338EC] h-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-[11px] text-[#94a3b8] truncate">{statusText}</p>
        </div>

        {/* Summary Modal / Alert */}
        {summaryReport && (
          <div
            className={`p-3 rounded-xl border text-xs flex flex-col gap-1.5 ${
              summaryReport.failCount > 0
                ? 'bg-[#ef4444]/10 border-[#ef4444]/40 text-[#ef4444]'
                : 'bg-[#10b981]/10 border-[#10b981]/40 text-[#10b981]'
            }`}
          >
            <span className="font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Hapus Background Selesai! Berhasil: {summaryReport.successCount}, Gagal: {summaryReport.failCount}
            </span>
            {summaryReport.errorLog.length > 0 && (
              <div className="max-h-20 overflow-y-auto text-[10px] space-y-0.5 mt-1 font-mono">
                {summaryReport.errorLog.map((err, i) => (
                  <p key={i}>{err}</p>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* RIGHT COLUMN: Results & Transparent Preview */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        {/* Results Header */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#f8fafc] flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-[#8338EC]" />
              HASIL TRANSPARAN ({processedResults.length})
            </h3>
            <p className="text-xs text-[#94a3b8] mt-0.5">
              Aset transparan bersih tanpa sisa background
            </p>
          </div>
          {processedResults.length > 0 && (
            <button
              onClick={downloadAllZip}
              className="px-4 py-2 bg-[#10b981] hover:bg-[#059669] text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-2 shadow-md cursor-pointer"
            >
              <FolderArchive className="w-4 h-4" /> Unduh Semua (.ZIP)
            </button>
          )}
        </div>

        {/* Results Grid / List */}
        {processedResults.length === 0 ? (
          <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-12 text-center flex flex-col items-center justify-center gap-3 min-h-[360px]">
            <Scissors className="w-10 h-10 text-[#475569]" />
            <h4 className="text-sm font-bold text-[#94a3b8]">Belum Ada Hasil Penghapusan Background</h4>
            <p className="text-xs text-[#64748b] max-w-sm">
              Tambahkan file SVG atau gambar di sebelah kiri, lalu klik &quot;Hapus Background&quot;.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {processedResults.map((res) => (
              <div
                key={res.id}
                className={`bg-[#0f172a] border rounded-xl p-3.5 flex flex-col gap-3 shadow-md transition-all ${
                  activePreview?.id === res.id ? 'border-[#8338EC]' : 'border-[#334155]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-[#f8fafc] truncate max-w-[200px]">
                    {res.outputName}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#1e293b] text-[#8338EC] font-mono text-[10px] font-bold border border-[#334155]">
                    {res.outputType.toUpperCase()} NO-BG
                  </span>
                </div>

                <div
                  className="h-44 w-full rounded border border-[#334155] overflow-hidden flex items-center justify-center relative p-2"
                  style={{
                    backgroundImage: `linear-gradient(45deg, #1e293b 25%, transparent 25%), 
                                      linear-gradient(-45deg, #1e293b 25%, transparent 25%), 
                                      linear-gradient(45deg, transparent 75%, #1e293b 75%), 
                                      linear-gradient(-45deg, transparent 75%, #1e293b 75%)`,
                    backgroundSize: '12px 12px',
                    backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px',
                  }}
                >
                  {res.previewUrl ? (
                    <img
                      src={res.previewUrl}
                      alt={res.outputName}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-[#64748b]">Preview tidak tersedia</span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-[#94a3b8]">
                    {(res.optimizedSize / 1024).toFixed(1)} KB
                  </span>
                  <button
                    onClick={() => {
                      if (res.outputType === 'svg') {
                        downloadFile(res.outputContent as string, res.outputName, 'image/svg+xml');
                      } else {
                        downloadFile(res.outputContent as Blob, res.outputName, 'image/png');
                      }
                    }}
                    className="px-3 py-1.5 bg-[#334155] hover:bg-[#8338EC] text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Unduh File
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
