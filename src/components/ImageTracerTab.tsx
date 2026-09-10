import React, { useState } from 'react';
import {
  Upload,
  Sparkles,
  Download,
  Trash2,
  FileCheck,
  CheckCircle2,
  FolderArchive,
  Layers,
  Settings,
  Eye,
  Sliders,
  Image as ImageIcon,
} from 'lucide-react';
import { ProcessedResult, VTracerSettings } from '../types';
import { traceImageToSvg, DEFAULT_VTRACER_SETTINGS } from '../utils/imageTracerEngine';
import { downloadFile, downloadZipArchive } from '../utils/exporter';
import { FolderOutputSelector } from './FolderOutputSelector';
import { runSafeBatch, BatchItem, BatchSummary } from '../utils/batchProcessor';

interface ImageTracerTabProps {
  outputDir?: FileSystemDirectoryHandle | null;
  onSelectOutputDir?: (dir: FileSystemDirectoryHandle | null) => void;
}

export const ImageTracerTab: React.FC<ImageTracerTabProps> = ({
  outputDir,
  onSelectOutputDir,
}) => {
  const [files, setFiles] = useState<BatchItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('Status: Siap.');
  const [processedResults, setProcessedResults] = useState<ProcessedResult[]>([]);
  const [activePreview, setActivePreview] = useState<ProcessedResult | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [summaryReport, setSummaryReport] = useState<BatchSummary | null>(null);

  const [localOutputDir, setLocalOutputDir] = useState<FileSystemDirectoryHandle | null>(null);
  const activeOutputDir = outputDir !== undefined ? outputDir : localOutputDir;
  const setActiveOutputDir = onSelectOutputDir || setLocalOutputDir;

  // VTracer Settings
  const [settings, setSettings] = useState<VTracerSettings>(DEFAULT_VTRACER_SETTINGS);

  const handleFileUpload = (fileList: FileList | null) => {
    if (!fileList) return;
    const newItems: BatchItem[] = [];
    const validExts = ['.png', '.jpg', '.jpeg', '.bmp', '.webp', '.tiff', '.gif'];

    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      const ext = '.' + f.name.split('.').pop()?.toLowerCase();
      if (validExts.includes(ext)) {
        const previewUrl = URL.createObjectURL(f);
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

  const runTracing = async () => {
    if (files.length === 0) return;
    setIsProcessing(true);
    setProgress(0);
    setSummaryReport(null);

    const summary = await runSafeBatch(
      files,
      async (item) => {
        const result = await traceImageToSvg(item.file, settings);
        const outputName = item.file.name.replace(/\.[^/.]+$/, '') + '.svg';
        const blob = new Blob([result.svg], { type: 'image/svg+xml' });
        const previewUrl = URL.createObjectURL(blob);

        return {
          id: item.id,
          originalName: item.file.name,
          outputName,
          outputContent: result.svg,
          outputType: 'svg',
          originalSize: item.file.size,
          optimizedSize: blob.size,
          compressionRatio: 0,
          success: true,
          previewUrl,
          metadataPreserved: true,
          detectedKeywordsCount: 0,
          dimensions: { width: result.width, height: result.height },
        };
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
    downloadZipArchive(processedResults, 'traced_vectors.zip');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* LEFT COLUMN: Controls & File Queue */}
      <div className="lg:col-span-4 flex flex-col gap-4">
        {/* Upload Card */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="bg-[#1e293b] border-2 border-dashed border-[#3A86FF]/50 hover:border-[#3A86FF] rounded-xl p-5 text-center flex flex-col items-center justify-center gap-3 transition-colors shadow-lg"
        >
          <div className="w-12 h-12 rounded-full bg-[#3A86FF]/20 flex items-center justify-center text-[#3A86FF]">
            <ImageIcon className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-[#f8fafc]">1. Masukkan Gambar (PNG, JPG, WebP)</h3>
            <p className="text-xs text-[#94a3b8] mt-1">
              Bisa Drag &amp; Drop banyak file sekaligus tanpa batas
            </p>
          </div>
          <input
            type="file"
            id="tracer-upload-input"
            multiple
            accept=".png,.jpg,.jpeg,.bmp,.webp,.tiff,.gif"
            className="hidden"
            onChange={(e) => handleFileUpload(e.target.files)}
          />
          <div className="flex flex-wrap gap-2 justify-center w-full mt-1">
            <label
              htmlFor="tracer-upload-input"
              className="px-4 py-2 bg-[#3A86FF] hover:bg-[#2563eb] text-white text-xs font-bold rounded-lg cursor-pointer transition-colors flex items-center gap-2"
            >
              <Upload className="w-3.5 h-3.5" /> + Tambah Gambar
            </label>
            <button
              onClick={() => setShowSettingsModal(true)}
              className="px-3 py-2 bg-[#334155] hover:bg-[#475569] text-xs font-bold text-[#f8fafc] rounded-lg transition-colors flex items-center gap-1.5"
            >
              <Sliders className="w-3.5 h-3.5 text-[#38bdf8]" /> ⚙️ Pengaturan Tracer
            </button>
          </div>
        </div>

        {/* Auto-Enhance Checkbox */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-3 flex items-center justify-between shadow-sm">
          <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#FFC300]">
            <input
              type="checkbox"
              checked={settings.auto_enhance}
              onChange={(e) => setSettings({ ...settings, auto_enhance: e.target.checked })}
              className="rounded accent-[#FFC300] w-4 h-4 cursor-pointer"
            />
            <span>✨ Auto-Perjelas Gambar (Kontras + Ketajaman + Upscaling)</span>
          </label>
        </div>

        {/* File Queue List */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#3A86FF]" />
              <h3 className="text-sm font-bold text-[#f8fafc]">
                DAFTAR FILE GAMBAR ({files.length})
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

          <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
            {files.length === 0 ? (
              <p className="text-xs text-[#64748b] text-center py-4">
                Belum ada gambar ditambahkan.
              </p>
            ) : (
              files.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between bg-[#0f172a] p-2 rounded-lg border border-[#334155] text-xs gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded bg-[#1e293b] border border-[#334155] overflow-hidden flex items-center justify-center shrink-0">
                      {f.previewUrl ? (
                        <img
                          src={f.previewUrl}
                          alt={f.file.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-[9px] font-bold text-[#3A86FF]">IMG</span>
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
          label="2. Pilih Folder Tujuan Vektor SVG:"
        />

        {/* Action Button */}
        <button
          onClick={runTracing}
          disabled={files.length === 0 || isProcessing}
          className={`w-full py-3.5 rounded-xl font-bold text-sm transition-all shadow-lg flex items-center justify-center gap-2 ${
            files.length === 0 || isProcessing
              ? 'bg-[#334155] text-[#64748b] cursor-not-allowed'
              : 'bg-[#3A86FF] hover:bg-[#2563eb] text-white shadow-[#3A86FF]/30 cursor-pointer'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          {isProcessing
            ? `Mentransir (${progress}%)...`
            : `TRACE GAMBAR KE VEKTOR (${files.length} File)`}
        </button>

        {/* Progress Bar & Status */}
        <div className="space-y-1.5">
          <div className="w-full bg-[#1e293b] h-2.5 rounded-full overflow-hidden border border-[#334155]">
            <div
              className="bg-[#3A86FF] h-full transition-all duration-300"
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
              Tracing Selesai! Berhasil: {summaryReport.successCount}, Gagal: {summaryReport.failCount}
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

      {/* RIGHT COLUMN: Results & Vector Preview */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        {/* Results Header */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#f8fafc] flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-[#3A86FF]" />
              HASIL VEKTOR SVG ({processedResults.length})
            </h3>
            <p className="text-xs text-[#94a3b8] mt-0.5">
              Vektor bersih dengan metadata Dublin Core siap pakai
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
            <Sparkles className="w-10 h-10 text-[#475569]" />
            <h4 className="text-sm font-bold text-[#94a3b8]">Belum Ada Hasil Tracing</h4>
            <p className="text-xs text-[#64748b] max-w-sm">
              Tambahkan gambar di sebelah kiri, atur preferensi VTracer, lalu klik &quot;Trace
              Gambar ke Vektor&quot;.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {processedResults.map((res) => (
              <div
                key={res.id}
                className={`bg-[#0f172a] border rounded-xl p-3.5 flex flex-col gap-3 shadow-md transition-all ${
                  activePreview?.id === res.id ? 'border-[#3A86FF]' : 'border-[#334155]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-[#f8fafc] truncate max-w-[200px]">
                    {res.outputName}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#1e293b] text-[#3A86FF] font-mono text-[10px] font-bold border border-[#334155]">
                    SVG VEKTOR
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
                    onClick={() =>
                      downloadFile(res.outputContent as string, res.outputName, 'image/svg+xml')
                    }
                    className="px-3 py-1.5 bg-[#334155] hover:bg-[#3A86FF] text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Unduh SVG
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* VTracer Settings Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#1e293b] border border-[#334155] rounded-xl max-w-md w-full p-6 shadow-2xl flex flex-col gap-5">
            <div className="flex items-center justify-between border-b border-[#334155] pb-3">
              <h3 className="text-base font-bold text-[#f8fafc] flex items-center gap-2">
                <Sliders className="w-5 h-5 text-[#3A86FF]" /> ⚙️ Pengaturan Lanjutan VTracer
              </h3>
              <button
                onClick={() => setShowSettingsModal(false)}
                className="text-[#94a3b8] hover:text-white font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Color Mode */}
              <div className="flex items-center justify-between">
                <span className="text-[#cbd5e1] font-semibold">Mode Warna:</span>
                <select
                  value={settings.colormode}
                  onChange={(e) =>
                    setSettings({ ...settings, colormode: e.target.value as 'color' | 'binary' })
                  }
                  className="bg-[#0f172a] border border-[#334155] rounded px-3 py-1.5 text-[#f8fafc]"
                >
                  <option value="color">Color (Warna-warni)</option>
                  <option value="binary">Binary (Hitam Putih)</option>
                </select>
              </div>

              {/* Hierarchical */}
              <div className="flex items-center justify-between">
                <span className="text-[#cbd5e1] font-semibold">Hierarki Layer (Warna):</span>
                <select
                  value={settings.hierarchical}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      hierarchical: e.target.value as 'stacked' | 'cutout',
                    })
                  }
                  className="bg-[#0f172a] border border-[#334155] rounded px-3 py-1.5 text-[#f8fafc]"
                >
                  <option value="stacked">Stacked (Bertingkat)</option>
                  <option value="cutout">Cutout (Berlubang)</option>
                </select>
              </div>

              {/* Mode */}
              <div className="flex items-center justify-between">
                <span className="text-[#cbd5e1] font-semibold">Bentuk Kurva (Garis):</span>
                <select
                  value={settings.mode}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      mode: e.target.value as 'spline' | 'polygon' | 'none',
                    })
                  }
                  className="bg-[#0f172a] border border-[#334155] rounded px-3 py-1.5 text-[#f8fafc]"
                >
                  <option value="spline">Spline (Lengkung Halus)</option>
                  <option value="polygon">Polygon (Poligonal)</option>
                  <option value="none">None (Pixel Asli)</option>
                </select>
              </div>

              {/* Filter Speckle */}
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#cbd5e1] font-semibold">Filter Bintik (Speckle):</span>
                  <span className="font-mono text-[#38bdf8]">{settings.filter_speckle}</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="15"
                  value={settings.filter_speckle}
                  onChange={(e) =>
                    setSettings({ ...settings, filter_speckle: parseInt(e.target.value) })
                  }
                  className="w-full accent-[#3A86FF]"
                />
              </div>

              {/* Color Precision */}
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#cbd5e1] font-semibold">Detail Warna (Precision):</span>
                  <span className="font-mono text-[#38bdf8]">{settings.color_precision}</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={settings.color_precision}
                  onChange={(e) =>
                    setSettings({ ...settings, color_precision: parseInt(e.target.value) })
                  }
                  className="w-full accent-[#3A86FF]"
                />
              </div>

              {/* Path Precision */}
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#cbd5e1] font-semibold">Kehalusan Garis (Path):</span>
                  <span className="font-mono text-[#38bdf8]">{settings.path_precision}</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="15"
                  value={settings.path_precision}
                  onChange={(e) =>
                    setSettings({ ...settings, path_precision: parseInt(e.target.value) })
                  }
                  className="w-full accent-[#3A86FF]"
                />
              </div>
            </div>

            <button
              onClick={() => setShowSettingsModal(false)}
              className="w-full py-2.5 bg-[#5BC0BE] hover:bg-[#48a9a7] text-[#0B132B] font-bold rounded-lg transition-colors cursor-pointer"
            >
              SIMPAN PENGATURAN
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
