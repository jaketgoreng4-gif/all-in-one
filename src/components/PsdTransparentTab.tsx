import React, { useState } from 'react';
import {
  Upload,
  Layers,
  Download,
  Trash2,
  FileCheck,
  CheckCircle2,
  FolderArchive,
  Sparkles,
  AlertTriangle,
  Type,
} from 'lucide-react';
import { ProcessedResult } from '../types';
import {
  processImageToPsdJpg,
  PsdRemovalMethod,
  PsdTextFont,
  PsdTextPosition,
  PsdTextAlignment,
  PsdMode,
  PsdBlankColor,
  MAGNIFIC_MIN_SIDE,
  MAGNIFIC_MIN_AREA,
} from '../utils/psdTransparentEngine';
import { downloadFile, downloadZipArchive } from '../utils/exporter';
import { FolderOutputSelector } from './FolderOutputSelector';
import { runSafeBatch, BatchItem, BatchSummary } from '../utils/batchProcessor';

interface PsdTransparentTabProps {
  outputDir?: FileSystemDirectoryHandle | null;
  onSelectOutputDir?: (dir: FileSystemDirectoryHandle | null) => void;
}

const VALID_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.bmp'];

export const PsdTransparentTab: React.FC<PsdTransparentTabProps> = ({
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
  const [failedItems, setFailedItems] = useState<BatchItem[]>([]);

  const [localOutputDir, setLocalOutputDir] = useState<FileSystemDirectoryHandle | null>(null);
  const activeOutputDir = outputDir !== undefined ? outputDir : localOutputDir;
  const setActiveOutputDir = onSelectOutputDir || setLocalOutputDir;

  const [method, setMethod] = useState<PsdRemovalMethod>('ai');
  const [defringe, setDefringe] = useState(true);
  // Remove-background result layer as an embedded Smart Object.
  const [smartObject, setSmartObject] = useState(true);
  // Output formats the user wants per image — all on by default.
  const [outputPsd, setOutputPsd] = useState(true);
  const [outputJpg, setOutputJpg] = useState(true);
  const [outputPng, setOutputPng] = useState(true);
  const selectedFormats = [
    ...(outputPsd ? ['PSD'] : []),
    ...(outputJpg ? ['JPG'] : []),
    ...(outputPng ? ['PNG'] : []),
  ];

  // Additional editable text layer for the PSD (a real Photoshop type
  // layer the buyer can double-click and retype).
  const [textEnabled, setTextEnabled] = useState(true);
  const [textValue, setTextValue] = useState('Your Text Here');
  const [textFont, setTextFont] = useState<PsdTextFont>('arial');
  const [textSizePercent, setTextSizePercent] = useState(6);
  const [textBold, setTextBold] = useState(true);
  const [textColor, setTextColor] = useState('#111111');
  const [textPosition, setTextPosition] = useState<PsdTextPosition>('bottom');
  const [textAlignment, setTextAlignment] = useState<PsdTextAlignment>('center');
  const [textInRaster, setTextInRaster] = useState(true);

  // PSD mode: remove background (original), editable text only with the
  // original background kept, or a blank canvas with only the text.
  const [psdMode, setPsdMode] = useState<PsdMode>('remove-background');
  // Extra blank strip above/below the image for the text.
  const [blankEnabled, setBlankEnabled] = useState(false);
  const [blankPosition, setBlankPosition] = useState<'top' | 'bottom'>('bottom');
  const [blankHeightPercent, setBlankHeightPercent] = useState(20);
  const [blankColor, setBlankColor] = useState<PsdBlankColor>('white');

  const handleFileUpload = (fileList: FileList | null) => {
    if (!fileList) return;
    const newItems: BatchItem[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      const ext = '.' + f.name.split('.').pop()?.toLowerCase();
      if (VALID_EXTS.includes(ext)) {
        newItems.push({
          id: Math.random().toString(36).substring(2, 9),
          file: f,
          previewUrl: URL.createObjectURL(f),
        });
      }
    }
    if (newItems.length === 0) {
      setStatusText('Tidak ada file gambar valid (JPG / PNG / WebP / BMP).');
      return;
    }
    setFiles((prev) => [...prev, ...newItems]);
    setStatusText(`${newItems.length} file ditambahkan.`);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files) handleFileUpload(e.dataTransfer.files);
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
    setFailedItems([]);
  };

  const runConversion = async (items: BatchItem[]) => {
    if (items.length === 0) return;
    if (selectedFormats.length === 0) {
      setStatusText('Pilih minimal satu format output (PSD / JPG / PNG).');
      return;
    }
    setIsProcessing(true);
    setProgress(0);
    setSummaryReport(null);
    setFailedItems([]);

    const summary = await runSafeBatch(
      items,
      async (item) => {
        const baseName = item.file.name.replace(/\.[^/.]+$/, '');
        try {
          const res = await processImageToPsdJpg(
            item.file,
            {
              method,
              defringe,
              smartObject,
              jpgQuality: 0.95,
              editableText: {
                enabled: textEnabled,
                text: textValue,
                font: textFont,
                fontSizePercent: textSizePercent,
                bold: textBold,
                color: textColor,
                position: textPosition,
                alignment: textAlignment,
                includeInRaster: textInRaster,
              },
              mode: psdMode,
              blankSpace: {
                enabled: blankEnabled,
                position: blankPosition,
                heightPercent: blankHeightPercent,
                color: blankColor,
              },
            },
            (key, current, total) => {
              if (total > 0) {
                setStatusText(
                  `Mengunduh model AI (${key}): ${Math.round((current / total) * 100)}% — ${item.file.name}`
                );
              }
            }
          );
          const methodNote =
            res.method === 'warna-putih' && method === 'ai'
              ? ` (AI gagal — fallback warna putih: ${res.aiFallbackReason || ''})`
              : '';
          const textNote = res.hasEditableText ? ' • Editable Text di PSD' : '';
          const smartNote = res.hasSmartObject ? ' • Objek Smart Object' : '';
          const modeNote =
            res.mode === 'editable-text-only'
              ? ' • Background tidak dihapus'
              : res.mode === 'blank-space'
                ? ' • Blank Space'
                : '';
          const psdResult: ProcessedResult = {
            id: `${item.id}-psd`,
            originalName: item.file.name,
            outputName: `${baseName}.psd`,
            outputContent: res.psdBlob,
            outputType: 'psd',
            originalSize: item.file.size,
            optimizedSize: res.psdBlob.size,
            compressionRatio: 0,
            success: true,
            previewUrl: res.previewUrl,
            metadataPreserved: false,
            detectedKeywordsCount: 0,
            dimensions: { width: res.width, height: res.height },
            title: `${res.width}×${res.height} px • ${res.megapixels} MP${textNote}${smartNote}${modeNote}${methodNote}`,
          };
          const jpgResult: ProcessedResult = {
            id: `${item.id}-jpg`,
            originalName: item.file.name,
            outputName: `${baseName}.jpg`,
            outputContent: res.jpgBlob,
            outputType: 'jpg',
            originalSize: item.file.size,
            optimizedSize: res.jpgBlob.size,
            compressionRatio: 0,
            success: true,
            previewUrl: res.previewUrl,
            metadataPreserved: false,
            detectedKeywordsCount: 0,
            dimensions: { width: res.width, height: res.height },
            title: `${res.width}×${res.height} px • ${res.megapixels} MP${textNote}${modeNote}${methodNote}`,
          };
          const pngResult: ProcessedResult = {
            id: `${item.id}-png`,
            originalName: item.file.name,
            outputName: `${baseName}.png`,
            outputContent: res.pngBlob,
            outputType: 'png',
            originalSize: item.file.size,
            optimizedSize: res.pngBlob.size,
            compressionRatio: 0,
            success: true,
            previewUrl: res.previewUrl,
            metadataPreserved: false,
            detectedKeywordsCount: 0,
            dimensions: { width: res.width, height: res.height },
            title: `${res.width}×${res.height} px • ${res.megapixels} MP${textNote}${modeNote}${methodNote}`,
          };
          // Only the formats the user ticked in Settings.
          return [
            ...(outputPsd ? [psdResult] : []),
            ...(outputJpg ? [jpgResult] : []),
            ...(outputPng ? [pngResult] : []),
          ];
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return {
            id: item.id,
            originalName: item.file.name,
            outputName: item.file.name,
            outputContent: '',
            outputType: 'psd',
            originalSize: item.file.size,
            optimizedSize: item.file.size,
            compressionRatio: 0,
            success: false,
            error: msg,
            metadataPreserved: false,
            detectedKeywordsCount: 0,
          };
        }
      },
      {
        // AI model is heavy — never run in parallel.
        concurrency: 1,
        outputDir: activeOutputDir,
        onProgress: (p) => {
          setProgress(p.percentage);
          setStatusText(p.statusText);
        },
        onStatusChange: (s) => setStatusText(s),
      }
    );

    setProcessedResults((prev) => {
      // Replace previous results for the same inputs on retry, keep the rest.
      const retriedNames = new Set(items.map((i) => i.file.name));
      const kept = prev.filter((r) => !retriedNames.has(r.originalName));
      return [...kept, ...summary.results];
    });
    const firstResult = summary.results.find((r) => r.success);
    if (firstResult) setActivePreview(firstResult);
    setSummaryReport(summary);

    const succeededNames = new Set(
      summary.results.filter((r) => r.success).map((r) => r.originalName)
    );
    setFailedItems(items.filter((i) => !succeededNames.has(i.file.name)));
    setIsProcessing(false);
  };

  const downloadAllZip = () => {
    if (processedResults.length === 0) return;
    downloadZipArchive(processedResults, 'psd_transparan_magnific.zip');
  };

  // Group PSD + JPG + PNG results per input file for display.
  const groupedResults: {
    originalName: string;
    psd?: ProcessedResult;
    jpg?: ProcessedResult;
    png?: ProcessedResult;
  }[] = [];
  for (const r of processedResults) {
    if (!r.success) continue;
    let group = groupedResults.find((g) => g.originalName === r.originalName);
    if (!group) {
      group = { originalName: r.originalName };
      groupedResults.push(group);
    }
    if (r.outputType === 'psd') group.psd = r;
    if (r.outputType === 'jpg') group.jpg = r;
    if (r.outputType === 'png') group.png = r;
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* LEFT COLUMN */}
      <div className="lg:col-span-4 flex flex-col gap-4">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="bg-[#1e293b] border-2 border-dashed border-[#0ea5e9]/50 hover:border-[#0ea5e9] rounded-xl p-5 text-center flex flex-col items-center justify-center gap-3 transition-colors shadow-lg"
        >
          <div className="w-12 h-12 rounded-full bg-[#0ea5e9]/20 flex items-center justify-center text-[#0ea5e9]">
            <Layers className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-[#f8fafc]">1. Masukkan Gambar (JPG / PNG / WebP)</h3>
            <p className="text-xs text-[#94a3b8] mt-1">
              Bisa Drag &amp; Drop banyak file sekaligus. Keluar PSD + JPG + PNG siap Magnific.
            </p>
          </div>
          <input
            type="file"
            id="psd-upload-input"
            multiple
            accept=".jpg,.jpeg,.png,.webp,.bmp"
            className="hidden"
            onChange={(e) => handleFileUpload(e.target.files)}
          />
          <label
            htmlFor="psd-upload-input"
            className="px-4 py-2 bg-[#0ea5e9] hover:bg-[#0284c7] text-white text-xs font-bold rounded-lg cursor-pointer transition-colors flex items-center gap-2"
          >
            <Upload className="w-3.5 h-3.5" /> + Tambah Gambar
          </label>
          <p className="text-[10px] text-[#64748b]">
            TIFF &amp; PSD sebagai input tidak didukung browser.
          </p>
        </div>

        {/* Settings */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex flex-col gap-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
            Pengaturan PSD Transparan
          </h4>

          <div className="flex flex-col gap-2">
            <span className="text-xs text-[#f8fafc] font-semibold">Mode PSD:</span>
            <label className="flex items-start gap-2 cursor-pointer text-xs text-[#f8fafc]">
              <input
                type="radio"
                name="psd-mode"
                checked={psdMode === 'remove-background'}
                onChange={() => setPsdMode('remove-background')}
                className="mt-0.5 accent-[#0ea5e9] w-4 h-4 cursor-pointer"
              />
              <span>
                <strong>Hapus Background</strong>
                <span className="block text-[11px] text-[#94a3b8]">
                  Objek transparan sebagai Smart Object dengan pinggiran bersih +
                  Background putih tersembunyi + Editable Text.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer text-xs text-[#f8fafc]">
              <input
                type="radio"
                name="psd-mode"
                checked={psdMode === 'editable-text-only'}
                onChange={() => setPsdMode('editable-text-only')}
                className="mt-0.5 accent-[#0ea5e9] w-4 h-4 cursor-pointer"
              />
              <span>
                <strong>Hanya Editable Text</strong>
                <span className="block text-[11px] text-[#94a3b8]">
                  Background TIDAK dihapus. Gambar asli utuh jadi layer Gambar, hanya
                  ditambah layer Editable Text di atasnya. Lebih cepat, tanpa model AI.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer text-xs text-[#f8fafc]">
              <input
                type="radio"
                name="psd-mode"
                checked={psdMode === 'blank-space'}
                onChange={() => setPsdMode('blank-space')}
                className="mt-0.5 accent-[#0ea5e9] w-4 h-4 cursor-pointer"
              />
              <span>
                <strong>Blank Space</strong>
                <span className="block text-[11px] text-[#94a3b8]">
                  Kanvas kosong + Editable Text saja, tanpa gambar. Gambar yang dimasukkan
                  hanya menentukan ukuran kanvasnya.
                </span>
              </span>
            </label>
          </div>

          {psdMode === 'remove-background' && (
          <div className="flex flex-col gap-2 border-t border-[#334155] pt-3">
            <span className="text-xs text-[#f8fafc] font-semibold">Hapus Background:</span>
            <label className="flex items-start gap-2 cursor-pointer text-xs text-[#f8fafc]">
              <input
                type="radio"
                name="psd-method"
                checked={method === 'ai'}
                onChange={() => setMethod('ai')}
                className="mt-0.5 accent-[#0ea5e9] w-4 h-4 cursor-pointer"
              />
              <span>
                <strong>AI Deteksi Subjek</strong>
                <span className="block text-[11px] text-[#94a3b8]">
                  Model diunduh sekali saat pertama dipakai (~80 MB), lalu tersimpan di cache
                  browser. Kalau gagal, otomatis fallback ke hapus warna putih.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer text-xs text-[#f8fafc]">
              <input
                type="radio"
                name="psd-method"
                checked={method === 'warna-putih'}
                onChange={() => setMethod('warna-putih')}
                className="mt-0.5 accent-[#0ea5e9] w-4 h-4 cursor-pointer"
              />
              <span>
                <strong>Warna Putih</strong>
                <span className="block text-[11px] text-[#94a3b8]">
                  Hapus piksel putih / mendekati putih. Cocok untuk foto produk berlatar putih.
                </span>
              </span>
            </label>
          </div>
          )}

          <div className="flex flex-col gap-2 border-t border-[#334155] pt-3">
            <span className="text-xs text-[#f8fafc] font-semibold">Blank Space:</span>
            {psdMode === 'blank-space' ? (
              <label className="flex flex-col gap-1 text-[11px] text-[#94a3b8]">
                Warna kanvas kosong
                <select
                  value={blankColor}
                  onChange={(e) => setBlankColor(e.target.value as PsdBlankColor)}
                  className="bg-[#0f172a] border border-[#334155] rounded-lg text-xs p-2 text-[#f8fafc] outline-none focus:border-[#0ea5e9] cursor-pointer"
                >
                  <option value="white">Putih</option>
                  <option value="transparent">Transparan</option>
                </select>
              </label>
            ) : (
              <>
                <label className="flex items-start gap-2 cursor-pointer text-xs text-[#f8fafc]">
                  <input
                    type="checkbox"
                    checked={blankEnabled}
                    onChange={(e) => setBlankEnabled(e.target.checked)}
                    className="mt-0.5 rounded accent-[#0ea5e9] w-4 h-4 cursor-pointer"
                  />
                  <span>
                    <strong>Tambah blank space untuk teks</strong>
                    <span className="block text-[11px] text-[#94a3b8]">
                      Kanvas diperpanjang dengan area kosong, teks ditaruh di area kosong
                      itu jadi tidak menutupi gambar.
                    </span>
                  </span>
                </label>
                {blankEnabled && (
                  <div className="flex flex-col gap-2 pl-6">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-1 text-[11px] text-[#94a3b8]">
                        Posisi blank space
                        <select
                          value={blankPosition}
                          onChange={(e) =>
                            setBlankPosition(e.target.value as 'top' | 'bottom')
                          }
                          className="bg-[#0f172a] border border-[#334155] rounded-lg text-xs p-2 text-[#f8fafc] outline-none focus:border-[#0ea5e9] cursor-pointer"
                        >
                          <option value="bottom">Di bawah gambar</option>
                          <option value="top">Di atas gambar</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] text-[#94a3b8]">
                        Warna blank space
                        <select
                          value={blankColor}
                          onChange={(e) => setBlankColor(e.target.value as PsdBlankColor)}
                          className="bg-[#0f172a] border border-[#334155] rounded-lg text-xs p-2 text-[#f8fafc] outline-none focus:border-[#0ea5e9] cursor-pointer"
                        >
                          <option value="white">Putih</option>
                          <option value="transparent">Transparan</option>
                        </select>
                      </label>
                    </div>
                    <label className="flex flex-col gap-1 text-[11px] text-[#94a3b8]">
                      Tinggi blank space: {blankHeightPercent}% tinggi gambar
                      <input
                        type="range"
                        min={10}
                        max={50}
                        step={5}
                        value={blankHeightPercent}
                        onChange={(e) => setBlankHeightPercent(Number(e.target.value))}
                        className="w-full accent-[#0ea5e9] cursor-pointer"
                      />
                    </label>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex flex-col gap-2 border-t border-[#334155] pt-3">
            <span className="text-xs text-[#f8fafc] font-semibold">Format Output:</span>
            <label className="flex items-start gap-2 cursor-pointer text-xs text-[#f8fafc]">
              <input
                type="checkbox"
                checked={outputPsd}
                onChange={(e) => setOutputPsd(e.target.checked)}
                className="mt-0.5 rounded accent-[#0ea5e9] w-4 h-4 cursor-pointer"
              />
              <span>
                <strong>PSD</strong>
                <span className="block text-[11px] text-[#94a3b8]">
                  Layer Editable Text (kalau diaktifkan) + layer sesuai Mode PSD.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer text-xs text-[#f8fafc]">
              <input
                type="checkbox"
                checked={outputJpg}
                onChange={(e) => setOutputJpg(e.target.checked)}
                className="mt-0.5 rounded accent-[#0ea5e9] w-4 h-4 cursor-pointer"
              />
              <span>
                <strong>JPG</strong>
                <span className="block text-[11px] text-[#94a3b8]">
                  Latar putih, kualitas 0,95. Untuk upload Magnific.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer text-xs text-[#f8fafc]">
              <input
                type="checkbox"
                checked={outputPng}
                onChange={(e) => setOutputPng(e.target.checked)}
                className="mt-0.5 rounded accent-[#0ea5e9] w-4 h-4 cursor-pointer"
              />
              <span>
                <strong>PNG</strong>
                <span className="block text-[11px] text-[#94a3b8]">
                  Ukuran penuh Magnific, transparan di area yang memang transparan. Untuk
                  dipakai di desain / marketplace lain.
                </span>
              </span>
            </label>
          </div>

          <div className="flex flex-col gap-2 border-t border-[#334155] pt-3">
            <label className="flex items-start gap-2 cursor-pointer text-xs text-[#f8fafc]">
              <input
                type="checkbox"
                checked={textEnabled}
                onChange={(e) => setTextEnabled(e.target.checked)}
                className="mt-0.5 rounded accent-[#0ea5e9] w-4 h-4 cursor-pointer"
              />
              <span>
                <strong className="flex items-center gap-1.5">
                  <Type className="w-3.5 h-3.5 text-[#0ea5e9]" /> Editable Text di PSD
                </strong>
                <span className="block text-[11px] text-[#94a3b8]">
                  Tambahan teks sebagai layer teks asli Photoshop — pembeli bisa klik dua
                  kali ikon T lalu mengganti tulisannya. Hilangkan centang kalau tidak mau
                  ada teks.
                </span>
              </span>
            </label>

            {textEnabled && (
              <div className="flex flex-col gap-2 pl-6">
                <textarea
                  value={textValue}
                  onChange={(e) => setTextValue(e.target.value)}
                  rows={2}
                  placeholder="Your Text Here"
                  className="w-full bg-[#0f172a] border border-[#334155] rounded-lg text-xs p-2.5 text-[#f8fafc] outline-none focus:border-[#0ea5e9] placeholder-[#475569] resize-y"
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-[11px] text-[#94a3b8]">
                    Font
                    <select
                      value={textFont}
                      onChange={(e) => setTextFont(e.target.value as PsdTextFont)}
                      className="bg-[#0f172a] border border-[#334155] rounded-lg text-xs p-2 text-[#f8fafc] outline-none focus:border-[#0ea5e9] cursor-pointer"
                    >
                      <option value="arial">Arial</option>
                      <option value="times">Times New Roman</option>
                      <option value="georgia">Georgia</option>
                      <option value="verdana">Verdana</option>
                      <option value="impact">Impact</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-[#94a3b8]">
                    Posisi
                    <select
                      value={textPosition}
                      onChange={(e) => setTextPosition(e.target.value as PsdTextPosition)}
                      className="bg-[#0f172a] border border-[#334155] rounded-lg text-xs p-2 text-[#f8fafc] outline-none focus:border-[#0ea5e9] cursor-pointer"
                    >
                      <option value="top">Atas</option>
                      <option value="center">Tengah</option>
                      <option value="bottom">Bawah</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-[#94a3b8]">
                    Rata
                    <select
                      value={textAlignment}
                      onChange={(e) => setTextAlignment(e.target.value as PsdTextAlignment)}
                      className="bg-[#0f172a] border border-[#334155] rounded-lg text-xs p-2 text-[#f8fafc] outline-none focus:border-[#0ea5e9] cursor-pointer"
                    >
                      <option value="left">Kiri</option>
                      <option value="center">Tengah</option>
                      <option value="right">Kanan</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-[#94a3b8]">
                    Warna
                    <span className="flex items-center gap-2 bg-[#0f172a] border border-[#334155] rounded-lg p-1.5">
                      <input
                        type="color"
                        value={textColor}
                        onChange={(e) => setTextColor(e.target.value)}
                        className="w-8 h-6 bg-transparent cursor-pointer"
                      />
                      <span className="font-mono text-[11px] text-[#f8fafc] uppercase">
                        {textColor}
                      </span>
                    </span>
                  </label>
                </div>
                <label className="flex flex-col gap-1 text-[11px] text-[#94a3b8]">
                  Ukuran teks: {textSizePercent}% lebar gambar
                  <input
                    type="range"
                    min={2}
                    max={15}
                    step={0.5}
                    value={textSizePercent}
                    onChange={(e) => setTextSizePercent(Number(e.target.value))}
                    className="w-full accent-[#0ea5e9] cursor-pointer"
                  />
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-xs text-[#f8fafc]">
                  <input
                    type="checkbox"
                    checked={textBold}
                    onChange={(e) => setTextBold(e.target.checked)}
                    className="rounded accent-[#0ea5e9] w-4 h-4 cursor-pointer"
                  />
                  <span>Tebal (Bold)</span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer text-xs text-[#f8fafc]">
                  <input
                    type="checkbox"
                    checked={textInRaster}
                    onChange={(e) => setTextInRaster(e.target.checked)}
                    className="mt-0.5 rounded accent-[#0ea5e9] w-4 h-4 cursor-pointer"
                  />
                  <span>
                    Tampilkan juga di JPG &amp; PNG
                    <span className="block text-[11px] text-[#94a3b8]">
                      Kalau tidak dicentang, teks hanya ada di PSD dan JPG/PNG bersih
                      tanpa teks.
                    </span>
                  </span>
                </label>
                {!outputPsd && (
                  <p className="text-[11px] text-[#f59e0b] flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      Format PSD tidak dicentang — editable text tidak akan keluar.
                      Centang PSD di Format Output.
                    </span>
                  </p>
                )}
              </div>
            )}
          </div>

          {psdMode === 'remove-background' && (
            <div className="flex flex-col gap-2 border-t border-[#334155] pt-3">
              <label className="flex items-start gap-2 cursor-pointer text-xs text-[#f8fafc]">
                <input
                  type="checkbox"
                  checked={smartObject}
                  onChange={(e) => setSmartObject(e.target.checked)}
                  className="mt-0.5 rounded accent-[#0ea5e9] w-4 h-4 cursor-pointer"
                />
                <span>
                  Hasil jadi Smart Object
                  <span className="block text-[11px] text-[#94a3b8]">
                    Layer Objek di PSD jadi Smart Object (ada ikonnya di Photoshop).
                    Klik dua kali ikonnya untuk membuka hasil remove background sebagai
                    dokumen sendiri.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer text-xs text-[#f8fafc]">
                <input
                  type="checkbox"
                  checked={defringe}
                  onChange={(e) => setDefringe(e.target.checked)}
                  className="mt-0.5 rounded accent-[#0ea5e9] w-4 h-4 cursor-pointer"
                />
                <span>
                  Pinggiran bersih
                  <span className="block text-[11px] text-[#94a3b8]">
                    Defringe 1 px + hapus halo sisa background di tepi objek, supaya
                    pinggirannya bersih di atas background apa pun.
                  </span>
                </span>
              </label>
            </div>
          )}

          <div className="text-[11px] text-[#94a3b8] leading-relaxed border-t border-[#334155] pt-3">
            <p>
              Output PSD mengikuti Mode PSD di atas, dengan{' '}
              <strong className="text-[#f8fafc]">Editable Text</strong> (layer teks asli, bisa
              diedit di Photoshop) di lapisan paling atas — plus JPG latar putih kualitas 0,95
              dan PNG ukuran penuh. Centang format yang diinginkan di atas.
            </p>
            <p className="mt-1">
              Ukuran Magnific: min {MAGNIFIC_MIN_SIDE} px per sisi &amp; min{' '}
              {(MAGNIFIC_MIN_AREA / 1_000_000).toFixed(1)} MP, hanya diperbesar kalau kurang.
            </p>
            <p className="mt-1 flex items-start gap-1.5 text-[#f59e0b]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                Layer Background berisi putih solid, bukan Content-Aware Fill seperti Photoshop.
              </span>
            </p>
          </div>
        </div>

        {/* File Queue */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#f8fafc]">DAFTAR GAMBAR ({files.length})</h3>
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
              <p className="text-xs text-[#64748b] text-center py-4">Belum ada gambar ditambahkan.</p>
            ) : (
              files.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between bg-[#0f172a] p-2 rounded-lg border border-[#334155] text-xs gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded bg-[#1e293b] border border-[#334155] overflow-hidden flex items-center justify-center shrink-0">
                      {f.previewUrl ? (
                        <img src={f.previewUrl} alt={f.file.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-[9px] font-bold text-[#0ea5e9]">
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

        <FolderOutputSelector
          selectedDir={activeOutputDir || null}
          onSelectDir={setActiveOutputDir}
          resultsToSave={processedResults}
          accentColor="cyan"
        />

        <button
          onClick={() => runConversion(files)}
          disabled={files.length === 0 || isProcessing}
          className={`w-full py-3.5 rounded-xl font-bold text-sm transition-all shadow-lg flex items-center justify-center gap-2 ${
            files.length === 0 || isProcessing
              ? 'bg-[#334155] text-[#64748b] cursor-not-allowed'
              : 'bg-[#0ea5e9] hover:bg-[#0284c7] text-white shadow-[#0ea5e9]/30 cursor-pointer'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          {isProcessing
            ? `Memproses (${progress}%)...`
            : `BUAT ${selectedFormats.join(' + ') || 'OUTPUT'} (${files.length} Gambar)`}
        </button>

        {failedItems.length > 0 && !isProcessing && (
          <button
            onClick={() => runConversion(failedItems)}
            className="w-full py-2.5 rounded-xl font-bold text-xs bg-[#f59e0b] hover:bg-[#d97706] text-[#0f172a] transition-colors cursor-pointer"
          >
            Ulangi yang Gagal ({failedItems.length})
          </button>
        )}

        <div className="space-y-1.5">
          <div className="w-full bg-[#1e293b] h-2.5 rounded-full overflow-hidden border border-[#334155]">
            <div
              className="bg-[#0ea5e9] h-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-[11px] text-[#94a3b8] truncate">{statusText}</p>
        </div>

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
              Selesai! Berhasil: {summaryReport.successCount}, Gagal: {summaryReport.failCount}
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

      {/* RIGHT COLUMN: Results */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#f8fafc] flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-[#0ea5e9]" />
              HASIL PSD + JPG + PNG ({groupedResults.length})
            </h3>
            <p className="text-xs text-[#94a3b8] mt-0.5">
              PSD transparan + Editable Text, JPG latar putih &amp; PNG transparan, standar
              Magnific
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

        {groupedResults.length === 0 ? (
          <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-12 text-center flex flex-col items-center justify-center gap-3 min-h-[360px]">
            <Layers className="w-10 h-10 text-[#475569]" />
            <h4 className="text-sm font-bold text-[#94a3b8]">Belum Ada Hasil</h4>
            <p className="text-xs text-[#64748b] max-w-sm">
              Tambahkan gambar di sebelah kiri, pilih format output (PSD / JPG / PNG), lalu klik
              tombol buat. Setiap gambar menghasilkan file sesuai format yang dicentang.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {groupedResults.map((group) => {
              const preview = group.psd || group.jpg || group.png;
              return (
                <div
                  key={group.originalName}
                  className={`bg-[#0f172a] border rounded-xl p-3.5 flex flex-col gap-3 shadow-md transition-all ${
                    activePreview?.originalName === group.originalName
                      ? 'border-[#0ea5e9]'
                      : 'border-[#334155]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[#f8fafc] truncate max-w-[200px]">
                      {group.originalName}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#1e293b] text-[#0ea5e9] font-mono text-[10px] font-bold border border-[#334155]">
                      {preview?.dimensions
                        ? `${preview.dimensions.width}×${preview.dimensions.height}`
                        : 'PSD + JPG'}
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
                    {preview?.previewUrl ? (
                      <img
                        src={preview.previewUrl}
                        alt={group.originalName}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-xs text-[#64748b]">Preview tidak tersedia</span>
                    )}
                  </div>

                  {preview?.title && (
                    <p className="text-[10px] text-[#94a3b8] font-mono break-words">{preview.title}</p>
                  )}

                  <div className="flex items-center gap-2 pt-1 flex-wrap">
                    {group.psd && (
                      <button
                        onClick={() =>
                          downloadFile(group.psd!.outputContent as Blob, group.psd!.outputName)
                        }
                        className="flex-1 py-1.5 bg-[#0ea5e9] hover:bg-[#0284c7] text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" /> Unduh .PSD
                      </button>
                    )}
                    {group.jpg && (
                      <button
                        onClick={() =>
                          downloadFile(group.jpg!.outputContent as Blob, group.jpg!.outputName)
                        }
                        className="flex-1 py-1.5 bg-[#334155] hover:bg-[#10b981] text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" /> Unduh .JPG
                      </button>
                    )}
                    {group.png && (
                      <button
                        onClick={() =>
                          downloadFile(group.png!.outputContent as Blob, group.png!.outputName)
                        }
                        className="flex-1 py-1.5 bg-[#334155] hover:bg-[#8b5cf6] text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" /> Unduh .PNG
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
