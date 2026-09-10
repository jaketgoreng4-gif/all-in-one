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
  RefreshCw,
} from 'lucide-react';
import { ProcessedResult, SignatureTarget } from '../types';
import { convertSvgToEpsDirect, RESOLUTION_OPTIONS } from '../utils/artboardEngine';
import { generateClientSideEpsPreview } from '../utils/epsPreviewEngine';
import { downloadFile, downloadZipArchive } from '../utils/exporter';
import { FolderOutputSelector } from './FolderOutputSelector';
import { runSafeBatch, BatchItem, BatchSummary } from '../utils/batchProcessor';

interface SvgToEpsTabProps {
  signatureTarget?: SignatureTarget;
  outputDir?: FileSystemDirectoryHandle | null;
  onSelectOutputDir?: (dir: FileSystemDirectoryHandle | null) => void;
}

export const SvgToEpsTab: React.FC<SvgToEpsTabProps> = ({
  signatureTarget = 'Adobe Illustrator',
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

  const [targetMp, setTargetMp] = useState('4 MP (Minimum Microstock)');

  const [localOutputDir, setLocalOutputDir] = useState<FileSystemDirectoryHandle | null>(null);
  const activeOutputDir = outputDir !== undefined ? outputDir : localOutputDir;
  const setActiveOutputDir = onSelectOutputDir || setLocalOutputDir;

  const handleFileUpload = (fileList: FileList | null) => {
    if (!fileList) return;
    const newItems: BatchItem[] = [];

    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      if (f.name.toLowerCase().endsWith('.svg')) {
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

  const runConversion = async () => {
    if (files.length === 0) return;
    setIsProcessing(true);
    setProgress(0);
    setSummaryReport(null);

    const summary = await runSafeBatch(
      files,
      async (item) => {
        const text = await item.file.text();
        const epsContent = convertSvgToEpsDirect(
          text,
          item.file.name,
          targetMp,
          signatureTarget as SignatureTarget
        );
        const outputName = item.file.name.replace(/\.svg$/i, '.eps');

        // Generate client-side preview of the generated EPS
        let previewUrl = item.previewUrl || '';
        try {
          const previewRes = await generateClientSideEpsPreview(
            new File([epsContent], outputName, { type: 'application/postscript' }),
            epsContent
          );
          if (previewRes.previewUrl) previewUrl = previewRes.previewUrl;
        } catch {}

        return {
          id: item.id,
          originalName: item.file.name,
          outputName,
          outputContent: epsContent,
          outputType: 'eps',
          originalSize: item.file.size,
          optimizedSize: new Blob([epsContent]).size,
          compressionRatio: 0,
          success: true,
          previewUrl,
          metadataPreserved: true,
          detectedKeywordsCount: 0,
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
    downloadZipArchive(processedResults, 'svg_to_eps.zip');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* LEFT COLUMN: Controls & File Queue */}
      <div className="lg:col-span-4 flex flex-col gap-4">
        {/* Upload Card */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="bg-[#1e293b] border-2 border-dashed border-[#FF006E]/50 hover:border-[#FF006E] rounded-xl p-5 text-center flex flex-col items-center justify-center gap-3 transition-colors shadow-lg"
        >
          <div className="w-12 h-12 rounded-full bg-[#FF006E]/20 flex items-center justify-center text-[#FF006E]">
            <RefreshCw className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-[#f8fafc]">1. Masukkan File SVG</h3>
            <p className="text-xs text-[#94a3b8] mt-1">
              Bisa Drag &amp; Drop banyak file SVG sekaligus tanpa batas
            </p>
          </div>
          <input
            type="file"
            id="svg2eps-upload-input"
            multiple
            accept=".svg"
            className="hidden"
            onChange={(e) => handleFileUpload(e.target.files)}
          />
          <div className="flex flex-wrap gap-2 justify-center w-full mt-1">
            <label
              htmlFor="svg2eps-upload-input"
              className="px-4 py-2 bg-[#FF006E] hover:bg-[#d90429] text-white text-xs font-bold rounded-lg cursor-pointer transition-colors flex items-center gap-2"
            >
              <Upload className="w-3.5 h-3.5" /> + Tambah SVG
            </label>
          </div>
        </div>

        {/* Resolution Options Card */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex flex-col gap-2.5">
          <label className="text-xs font-bold text-[#f8fafc] flex items-center justify-between">
            <span>Target Resolusi Bounding Box:</span>
            <span className="text-[10px] text-[#FF006E] font-mono font-bold">Standard Microstock</span>
          </label>
          <select
            value={targetMp}
            onChange={(e) => setTargetMp(e.target.value)}
            className="bg-[#0f172a] border border-[#334155] rounded-lg px-3 py-2 text-xs text-[#f8fafc] font-medium"
          >
            {RESOLUTION_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          <p className="text-[10px] text-[#64748b] leading-relaxed">
            Menjaga metadata Dublin Core, XMP, &amp; definisi CSS tetap utuh pada artboard baru.
          </p>
        </div>

        {/* File Queue List */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#FF006E]" />
              <h3 className="text-sm font-bold text-[#f8fafc]">
                DAFTAR SVG ({files.length})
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
                Belum ada file SVG ditambahkan.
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
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="text-[9px] font-bold text-[#FF006E]">SVG</span>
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
          label="2. Pilih Folder Tujuan Output EPS:"
        />

        {/* Action Button */}
        <button
          onClick={runConversion}
          disabled={files.length === 0 || isProcessing}
          className={`w-full py-3.5 rounded-xl font-bold text-sm transition-all shadow-lg flex items-center justify-center gap-2 ${
            files.length === 0 || isProcessing
              ? 'bg-[#334155] text-[#64748b] cursor-not-allowed'
              : 'bg-[#FF006E] hover:bg-[#d90429] text-white shadow-[#FF006E]/30 cursor-pointer'
          }`}
        >
          <RefreshCw className="w-4 h-4" />
          {isProcessing
            ? `Mengonversi (${progress}%)...`
            : `UBAH SVG KE EPS (${files.length} File)`}
        </button>

        {/* Progress Bar & Status */}
        <div className="space-y-1.5">
          <div className="w-full bg-[#1e293b] h-2.5 rounded-full overflow-hidden border border-[#334155]">
            <div
              className="bg-[#FF006E] h-full transition-all duration-300"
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
              Konversi Selesai! Berhasil: {summaryReport.successCount}, Gagal: {summaryReport.failCount}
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

      {/* RIGHT COLUMN: Results & EPS Preview */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        {/* Results Header */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#f8fafc] flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-[#FF006E]" />
              HASIL OUTPUT EPS ({processedResults.length})
            </h3>
            <p className="text-xs text-[#94a3b8] mt-0.5">
              File EPS dengan Bounding Box terkalibrasi &amp; metadata utuh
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
            <RefreshCw className="w-10 h-10 text-[#475569]" />
            <h4 className="text-sm font-bold text-[#94a3b8]">Belum Ada Hasil Konversi EPS</h4>
            <p className="text-xs text-[#64748b] max-w-sm">
              Pilih file SVG di sebelah kiri, tentukan target resolusi artboard, lalu klik &quot;Ubah
              SVG ke EPS&quot;.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {processedResults.map((res) => (
              <div
                key={res.id}
                className={`bg-[#0f172a] border rounded-xl p-3.5 flex flex-col gap-3 shadow-md transition-all ${
                  activePreview?.id === res.id ? 'border-[#FF006E]' : 'border-[#334155]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-[#f8fafc] truncate max-w-[200px]">
                    {res.outputName}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#1e293b] text-[#FF006E] font-mono text-[10px] font-bold border border-[#334155]">
                    EPS 3.0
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
                    <span className="text-xs text-[#64748b]">EPS Vector Ready</span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-[#94a3b8]">
                    {(res.optimizedSize / 1024).toFixed(1)} KB
                  </span>
                  <button
                    onClick={() =>
                      downloadFile(res.outputContent as string, res.outputName, 'application/postscript')
                    }
                    className="px-3 py-1.5 bg-[#334155] hover:bg-[#FF006E] text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Unduh EPS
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
