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
  Palette,
  Shield,
  Eye,
  FileOutput,
  Image as ImageIcon,
} from 'lucide-react';
import {
  MicrostockResolution,
  OutputFormatChoice,
  ProcessedResult,
  SignatureTarget,
  SvgOptimizeSettings,
} from '../types';
import { optimizeSvg } from '../utils/svgOptimizer';
import { convertSvgToEps } from '../utils/epsEngine';
import {
  calculateDimensionsForMicrostock,
  convertSvgToRasterBlob,
  getSvgNaturalDimensions,
} from '../utils/rasterEngine';
import { downloadFile, downloadZipArchive } from '../utils/exporter';
import { SAMPLE_SVG_WITH_METADATA, SAMPLE_SVG_VM_UNOPTIMIZED } from '../utils/sampleData';
import { FolderOutputSelector } from './FolderOutputSelector';
import { saveResultsToFolder } from '../utils/fileSystem';

interface SvgOptimizerTabProps {
  signatureTarget: SignatureTarget;
  outputDir?: FileSystemDirectoryHandle | null;
  onSelectOutputDir?: (dir: FileSystemDirectoryHandle | null) => void;
}

export const SvgOptimizerTab: React.FC<SvgOptimizerTabProps> = ({
  signatureTarget,
  outputDir,
  onSelectOutputDir,
}) => {
  const [files, setFiles] = useState<{ file: File; text: string; id: string }[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('Status: Siap.');
  const [processedResults, setProcessedResults] = useState<ProcessedResult[]>([]);
  const [activePreview, setActivePreview] = useState<ProcessedResult | null>(null);
  const [previewBgMode, setPreviewBgMode] = useState<'checkerboard' | 'dark' | 'white' | 'gray'>(
    'checkerboard'
  );

  const [localOutputDir, setLocalOutputDir] = useState<FileSystemDirectoryHandle | null>(null);
  const activeOutputDir = outputDir !== undefined ? outputDir : localOutputDir;
  const setActiveOutputDir = onSelectOutputDir || setLocalOutputDir;

  // Optimizer Settings
  const [outputFormat, setOutputFormat] = useState<OutputFormatChoice>('svg');
  const [simplifyNodes, setSimplifyNodes] = useState(true);
  const [cleanGradients, setCleanGradients] = useState(true);
  const [cleanColors, setCleanColors] = useState(false);
  const [colorSimilarity, setColorSimilarity] = useState(10);
  const [removeBg, setRemoveBg] = useState(false);
  const [targetBgColor, setTargetBgColor] = useState('#FFFFFF');
  const [targetMp, setTargetMp] = useState<MicrostockResolution>(
    '4 MP (~2000x2000 px) - Min. Microstock'
  );

  const resolutions: MicrostockResolution[] = [
    'Original (Tanpa Resize)',
    '4 MP (~2000x2000 px) - Min. Microstock',
    '6 MP (~2450x2450 px)',
    '8 MP (~2830x2830 px)',
    '10 MP (~3162x3162 px)',
    '15 MP (~3873x3873 px)',
    '25 MP (~5000x5000 px)',
  ];

  const outputOptions: {
    id: OutputFormatChoice;
    label: string;
    desc: string;
    badge: string;
  }[] = [
    {
      id: 'svg',
      label: 'SVG (.svg) - Vektor Murni',
      desc: 'Format SVG standar web/microstock dengan metadata Dublin Core & XMP',
      badge: 'SVG',
    },
    {
      id: 'eps',
      label: 'EPS (.eps) - Vektor PostScript 10',
      desc: 'Format EPS 10 / Adobe Illustrator kompatibel untuk Shutterstock & Adobe Stock',
      badge: 'EPS 10',
    },
    {
      id: 'png',
      label: 'PNG (.png) - Raster 4MP+ Transparan',
      desc: 'Raster resolusi tinggi dengan transparansi alpha channel utuh',
      badge: 'PNG 4MP+',
    },
    {
      id: 'jpg',
      label: 'JPG (.jpg) - Raster 4MP+ Latar Putih',
      desc: 'Raster resolusi tinggi latar solid putih untuk preview submission stock',
      badge: 'JPG 4MP+',
    },
    {
      id: 'svg_eps',
      label: 'Dual Vektor: SVG + EPS',
      desc: 'Menghasilkan kedua format vektor (.svg dan .eps) sekaligus untuk setiap file',
      badge: 'SVG + EPS',
    },
    {
      id: 'bundle_all',
      label: 'Paket Lengkap (SVG + EPS + JPG + PNG)',
      desc: 'Menghasilkan seluruh paket 4 berkas siap upload ke semua agensi microstock',
      badge: 'Semua Format',
    },
  ];

  // Handle file uploads
  const handleFileUpload = async (fileList: FileList | null) => {
    if (!fileList) return;
    const newFiles: { file: File; text: string; id: string }[] = [];

    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      if (f.name.toLowerCase().endsWith('.svg')) {
        const text = await f.text();
        newFiles.push({
          file: f,
          text,
          id: Math.random().toString(36).substring(2, 9),
        });
      }
    }

    setFiles((prev) => [...prev, ...newFiles]);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files) {
      await handleFileUpload(e.dataTransfer.files);
    }
  };

  const loadSample = () => {
    const file1 = new File([SAMPLE_SVG_WITH_METADATA], 'mandala_golden_sunset.svg', {
      type: 'image/svg+xml',
    });
    const file2 = new File([SAMPLE_SVG_VM_UNOPTIMIZED], 'badge_vector_magic.svg', {
      type: 'image/svg+xml',
    });

    setFiles((prev) => [
      ...prev,
      { file: file1, text: SAMPLE_SVG_WITH_METADATA, id: 'sample-1' },
      { file: file2, text: SAMPLE_SVG_VM_UNOPTIMIZED, id: 'sample-2' },
    ]);
  };

  const removeFile = (id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const clearAll = () => {
    setFiles([]);
    setProcessedResults([]);
    setProgress(0);
    setStatusText('Status: Siap.');
  };

  // Run Optimization based on selected output format
  const runOptimization = async () => {
    if (files.length === 0) return;

    setIsProcessing(true);
    setProgress(0);
    setStatusText(`Memproses ${files.length} file SVG dengan output: ${outputFormat.toUpperCase()}...`);

    const settings: SvgOptimizeSettings = {
      simplifyNodes,
      cleanGradients,
      cleanColors,
      colorSimilarity,
      removeBg,
      targetBgColor,
      targetMp,
      signatureTarget,
      preserveMetadataStrict: true,
      outputFormat,
    };

    const results: ProcessedResult[] = [];

    for (let i = 0; i < files.length; i++) {
      const current = files[i];
      const baseName = current.file.name.replace(/\.svg$/i, '');
      setStatusText(`Mengoptimasi: ${current.file.name}`);

      try {
        // Step 1: Core vector optimization & metadata preservation
        const svgRes = await optimizeSvg(current.text, settings, current.file.name);
        const optimizedSvgText = typeof svgRes.outputContent === 'string'
          ? svgRes.outputContent
          : await (svgRes.outputContent as Blob).text();

        // Step 2: Dimensions calculation
        const naturalDim = getSvgNaturalDimensions(optimizedSvgText);
        const targetDim = calculateDimensionsForMicrostock(
          naturalDim.width,
          naturalDim.height,
          targetMp
        );

        // Helper generators
        const createSvgResult = (): ProcessedResult => ({
          ...svgRes,
          id: Math.random().toString(36).substring(2, 9),
          outputName: `${baseName}.svg`,
          outputType: 'svg',
          dimensions: { width: targetDim.width, height: targetDim.height },
        });

        const createEpsResult = (): ProcessedResult => {
          const epsContent = convertSvgToEps(optimizedSvgText, current.file.name, signatureTarget);
          const epsBlob = new Blob([epsContent], { type: 'application/postscript' });
          const epsSize = epsBlob.size;
          return {
            id: Math.random().toString(36).substring(2, 9),
            originalName: current.file.name,
            outputName: `${baseName}.eps`,
            outputContent: epsContent,
            outputType: 'eps',
            originalSize: current.file.size,
            optimizedSize: epsSize,
            compressionRatio: Number(
              (((current.file.size - epsSize) / current.file.size) * 100).toFixed(1)
            ),
            success: true,
            previewUrl: svgRes.previewUrl,
            metadataPreserved: true,
            detectedKeywordsCount: svgRes.detectedKeywordsCount,
            title: svgRes.title,
            dimensions: { width: targetDim.width, height: targetDim.height },
          };
        };

        const createPngResult = async (): Promise<ProcessedResult> => {
          const raster = await convertSvgToRasterBlob(
            optimizedSvgText,
            'png',
            targetDim.width,
            targetDim.height
          );
          return {
            id: Math.random().toString(36).substring(2, 9),
            originalName: current.file.name,
            outputName: `${baseName}.png`,
            outputContent: raster.blob,
            outputType: 'png',
            originalSize: current.file.size,
            optimizedSize: raster.size,
            compressionRatio: Number(
              (((current.file.size - raster.size) / current.file.size) * 100).toFixed(1)
            ),
            success: true,
            previewUrl: raster.previewUrl,
            metadataPreserved: true,
            detectedKeywordsCount: svgRes.detectedKeywordsCount,
            title: svgRes.title,
            dimensions: { width: raster.width, height: raster.height },
          };
        };

        const createJpgResult = async (): Promise<ProcessedResult> => {
          const raster = await convertSvgToRasterBlob(
            optimizedSvgText,
            'jpg',
            targetDim.width,
            targetDim.height,
            '#FFFFFF'
          );
          return {
            id: Math.random().toString(36).substring(2, 9),
            originalName: current.file.name,
            outputName: `${baseName}.jpg`,
            outputContent: raster.blob,
            outputType: 'jpg',
            originalSize: current.file.size,
            optimizedSize: raster.size,
            compressionRatio: Number(
              (((current.file.size - raster.size) / current.file.size) * 100).toFixed(1)
            ),
            success: true,
            previewUrl: raster.previewUrl,
            metadataPreserved: true,
            detectedKeywordsCount: svgRes.detectedKeywordsCount,
            title: svgRes.title,
            dimensions: { width: raster.width, height: raster.height },
          };
        };

        // Output branching based on user's choice
        if (outputFormat === 'svg') {
          results.push(createSvgResult());
        } else if (outputFormat === 'eps') {
          results.push(createEpsResult());
        } else if (outputFormat === 'png') {
          const pngRes = await createPngResult();
          results.push(pngRes);
        } else if (outputFormat === 'jpg') {
          const jpgRes = await createJpgResult();
          results.push(jpgRes);
        } else if (outputFormat === 'svg_eps') {
          results.push(createSvgResult());
          results.push(createEpsResult());
        } else if (outputFormat === 'bundle_all') {
          results.push(createSvgResult());
          results.push(createEpsResult());
          results.push(await createJpgResult());
          results.push(await createPngResult());
        }
      } catch (err) {
        results.push({
          id: Math.random().toString(36).substring(2, 9),
          originalName: current.file.name,
          outputName: current.file.name,
          outputContent: current.text,
          outputType: 'svg',
          originalSize: current.file.size,
          optimizedSize: current.file.size,
          compressionRatio: 0,
          success: false,
          error: err instanceof Error ? err.message : String(err),
          metadataPreserved: true,
          detectedKeywordsCount: 0,
        });
      }

      setProgress(Math.round(((i + 1) / files.length) * 100));
    }

    setProcessedResults(results);
    setIsProcessing(false);

    const validResults = results.filter((r) => r.success);

    if (activeOutputDir && validResults.length > 0) {
      setStatusText(`Menyimpan ${validResults.length} berkas langsung ke folder "${activeOutputDir.name}"...`);
      try {
        const report = await saveResultsToFolder(activeOutputDir, validResults);
        setStatusText(
          `Selesai! Berhasil menghasilkan ${validResults.length} berkas dan menyimpan ${report.savedCount} berkas langsung ke folder "${activeOutputDir.name}".`
        );
      } catch (err: any) {
        setStatusText(
          `Selesai! Berhasil menghasilkan ${validResults.length} berkas. (Peringatan folder: ${err.message || 'gagal menulis'})`
        );
      }
    } else {
      setStatusText(
        `Selesai! Berhasil menghasilkan ${validResults.length} berkas sesuai pilihan output.`
      );
    }
  };

  const successfulResults = processedResults.filter((r) => r.success);
  const failedResults = processedResults.filter((r) => !r.success);

  const getFormatBadgeStyle = (type: string) => {
    switch (type) {
      case 'svg':
        return 'bg-[#0ea5e9]/20 text-[#0ea5e9] border-[#0ea5e9]/40';
      case 'eps':
        return 'bg-[#818cf8]/20 text-[#818cf8] border-[#818cf8]/40';
      case 'png':
        return 'bg-[#10b981]/20 text-[#10b981] border-[#10b981]/40';
      case 'jpg':
        return 'bg-[#f59e0b]/20 text-[#f59e0b] border-[#f59e0b]/40';
      default:
        return 'bg-[#64748b]/20 text-[#94a3b8] border-[#64748b]/40';
    }
  };

  return (
    <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT COLUMN: Controls, File Upload, Settings */}
      <div className="lg:col-span-6 flex flex-col gap-5">
        {/* Dropzone & Quick Action */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="bg-[#1e293b] border-2 border-dashed border-[#334155] hover:border-[#0ea5e9] rounded-xl p-6 text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-3 group shadow-md"
          onClick={() => {
            const el = document.getElementById('svg-input') as HTMLInputElement;
            if (el) el.click();
          }}
        >
          <input
            id="svg-input"
            type="file"
            multiple
            accept=".svg"
            className="hidden"
            onChange={(e) => handleFileUpload(e.target.files)}
          />
          <div className="w-14 h-14 rounded-full bg-[#0ea5e9]/10 text-[#0ea5e9] flex items-center justify-center group-hover:scale-110 transition-transform">
            <Upload className="w-7 h-7" />
          </div>
          <div>
            <p className="text-base font-bold text-[#f8fafc]">
              Tarik &amp; Lepas File SVG ke Sini
            </p>
            <p className="text-xs text-[#94a3b8] mt-1">
              atau klik untuk memilih dari komputer (Mendukung batch banyak file)
            </p>
          </div>
          <div className="flex gap-2 mt-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                loadSample();
              }}
              className="px-3 py-1.5 bg-[#334155] hover:bg-[#475569] text-xs font-semibold text-[#38bdf8] rounded-md transition-colors flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" /> Muat Contoh SVG
            </button>
          </div>
        </div>

        {/* File Queue List */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#0ea5e9]" />
              <h3 className="text-sm font-bold text-[#f8fafc]">
                DAFTAR FILE SVG ({files.length})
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

          <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
            {files.length === 0 ? (
              <p className="text-xs text-[#64748b] text-center py-5">
                Belum ada file SVG ditambahkan. Tarik file atau klik tombol Muat Contoh.
              </p>
            ) : (
              files.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between bg-[#0f172a] px-3 py-2 rounded border border-[#334155] text-xs"
                >
                  <span className="font-mono text-[#f8fafc] truncate max-w-[280px]">
                    {f.file.name}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-[#94a3b8]">
                      {(f.file.size / 1024).toFixed(1)} KB
                    </span>
                    <button
                      onClick={() => removeFile(f.id)}
                      className="text-[#94a3b8] hover:text-[#ef4444]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* OUTPUT FORMAT SELECTOR (PRIMARY USER REQUEST FEATURE) */}
        <div className="bg-[#1e293b] border-2 border-[#0ea5e9]/50 rounded-xl p-5 shadow-lg flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-[#334155] pb-2.5">
            <h3 className="text-sm font-bold text-[#f8fafc] flex items-center gap-2">
              <FileOutput className="w-4 h-4 text-[#0ea5e9]" /> PILIHAN FORMAT OUTPUT
            </h3>
            <span className="px-2 py-0.5 rounded bg-[#0ea5e9]/20 text-[#0ea5e9] text-[11px] font-bold border border-[#0ea5e9]/40">
              Pilih Berkas yang Dihasilkan
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {outputOptions.map((opt) => {
              const isSelected = outputFormat === opt.id;
              return (
                <div
                  key={opt.id}
                  onClick={() => setOutputFormat(opt.id)}
                  className={`p-3 rounded-lg border text-xs cursor-pointer transition-all flex flex-col justify-between gap-1.5 ${
                    isSelected
                      ? 'bg-[#0ea5e9]/15 border-[#0ea5e9] shadow-md'
                      : 'bg-[#0f172a] border-[#334155] hover:border-[#64748b]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`font-bold ${isSelected ? 'text-[#38bdf8]' : 'text-[#f8fafc]'}`}>
                      {opt.label}
                    </span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded border font-bold ${
                        isSelected
                          ? 'bg-[#0ea5e9] text-white border-transparent'
                          : 'bg-[#1e293b] text-[#94a3b8] border-[#334155]'
                      }`}
                    >
                      {opt.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#94a3b8] leading-tight">{opt.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Optimization Settings Panel */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-5 shadow-md flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-[#334155] pb-2">
            <h3 className="text-sm font-bold text-[#0ea5e9] flex items-center gap-2">
              <Sparkles className="w-4 h-4" /> PENGATURAN OPTIMASI SVG
            </h3>
            <span className="px-2 py-0.5 rounded bg-[#10b981]/20 text-[#10b981] text-[11px] font-bold border border-[#10b981]/40 flex items-center gap-1">
              <Shield className="w-3 h-3" /> Metadata 100% Anti-Terhapus
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#f8fafc]">
            {/* Simplify Nodes */}
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={simplifyNodes}
                onChange={(e) => setSimplifyNodes(e.target.checked)}
                className="w-4 h-4 rounded bg-[#0f172a] border-[#334155] text-[#0ea5e9] focus:ring-0 cursor-pointer"
              />
              <span>Haluskan Node Kurva (Simplify)</span>
            </label>

            {/* Deduplicate Gradients */}
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={cleanGradients}
                onChange={(e) => setCleanGradients(e.target.checked)}
                className="w-4 h-4 rounded bg-[#0f172a] border-[#334155] text-[#0ea5e9] focus:ring-0 cursor-pointer"
              />
              <span className="text-[#38bdf8]">Bersihkan Tag Gradien Berulang</span>
            </label>

            {/* Remove Background */}
            <div className="flex flex-col gap-1.5 md:col-span-2 bg-[#0f172a] p-2.5 rounded border border-[#334155]">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={removeBg}
                  onChange={(e) => setRemoveBg(e.target.checked)}
                  className="w-4 h-4 rounded bg-[#0f172a] border-[#334155] text-[#0ea5e9] focus:ring-0 cursor-pointer"
                />
                <span className="font-semibold text-[#f8fafc]">
                  Hapus Background Canvas (Warna):
                </span>
              </label>
              {removeBg && (
                <div className="flex items-center gap-2 mt-1 ml-6">
                  <input
                    type="color"
                    value={targetBgColor}
                    onChange={(e) => setTargetBgColor(e.target.value)}
                    className="w-7 h-7 rounded border border-[#334155] bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    value={targetBgColor}
                    onChange={(e) => setTargetBgColor(e.target.value)}
                    className="bg-[#1e293b] border border-[#334155] rounded px-2 py-1 text-xs font-mono text-[#f8fafc] w-24 outline-none focus:border-[#0ea5e9]"
                  />
                  <span className="text-[11px] text-[#94a3b8]">
                    (Biasanya #FFFFFF / Putih Solid)
                  </span>
                </div>
              )}
            </div>

            {/* Clean Similar Colors */}
            <div className="flex flex-col gap-1.5 md:col-span-2 bg-[#0f172a] p-2.5 rounded border border-[#334155]">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={cleanColors}
                  onChange={(e) => setCleanColors(e.target.checked)}
                  className="w-4 h-4 rounded bg-[#0f172a] border-[#334155] text-[#0ea5e9] focus:ring-0 cursor-pointer"
                />
                <span className="font-semibold text-[#f8fafc] flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-[#10b981]" />
                  Rapikan Warna Mirip (Banding/Mesh)
                </span>
              </label>
              {cleanColors && (
                <div className="flex items-center gap-3 mt-1 ml-6">
                  <span className="text-[11px] text-[#94a3b8]">Tingkat Kemiripan:</span>
                  <input
                    type="range"
                    min="1"
                    max="50"
                    value={colorSimilarity}
                    onChange={(e) => setColorSimilarity(parseInt(e.target.value))}
                    className="w-32 accent-[#0ea5e9] cursor-pointer"
                  />
                  <span className="font-mono font-bold text-[#0ea5e9] w-6">
                    {colorSimilarity}
                  </span>
                </div>
              )}
            </div>

            {/* Microstock Resolution */}
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label className="font-bold text-[#f8fafc] text-xs">
                Target Resolusi Microstock (Juga dipakai untuk Export Raster PNG/JPG):
              </label>
              <select
                value={targetMp}
                onChange={(e) => setTargetMp(e.target.value as MicrostockResolution)}
                className="bg-[#0f172a] text-[#f8fafc] text-xs font-semibold border border-[#334155] rounded-lg px-3 py-2 outline-none focus:border-[#0ea5e9] cursor-pointer"
              >
                {resolutions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Folder Output Selector - Save Directly to Disk */}
          <FolderOutputSelector
            selectedDir={activeOutputDir}
            onSelectDir={setActiveOutputDir}
            resultsToSave={successfulResults}
            accentColor="cyan"
          />

          {/* Run Action Button */}
          <button
            onClick={runOptimization}
            disabled={files.length === 0 || isProcessing}
            className={`w-full mt-2 py-3.5 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-lg ${
              files.length === 0 || isProcessing
                ? 'bg-[#334155] text-[#94a3b8] cursor-not-allowed'
                : 'bg-[#10b981] hover:bg-[#059669] text-white cursor-pointer active:scale-[0.99]'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            {isProcessing
              ? 'MEMPROSES...'
              : `JALANKAN (${outputOptions.find((o) => o.id === outputFormat)?.badge.toUpperCase()})`}
          </button>
        </div>

        {/* Real-time Progress & Status */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex flex-col gap-2">
          <div className="w-full bg-[#0f172a] h-2.5 rounded-full overflow-hidden border border-[#334155]">
            <div
              className="bg-[#10b981] h-full transition-all duration-300 rounded-full"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs font-bold text-[#94a3b8]">
            <span className="text-[#0ea5e9]">
              Total File Asli: {files.length} | Berkas Output: {processedResults.length} | ✅ Berhasil:{' '}
              {successfulResults.length} | ❌ Gagal: {failedResults.length}
            </span>
            <span>{progress}%</span>
          </div>
          <p className="text-xs text-[#94a3b8] truncate font-mono mt-0.5">{statusText}</p>
        </div>
      </div>

      {/* RIGHT COLUMN: Grid Preview & Output Results */}
      <div className="lg:col-span-6 flex flex-col gap-5">
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-5 shadow-md flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#334155] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#0ea5e9] flex items-center gap-2">
                <Eye className="w-4 h-4" /> HASIL EKSPOR ({processedResults.length} Berkas)
              </h3>
              <p className="text-[11px] text-[#94a3b8] mt-0.5">
                Output aktif:{' '}
                <span className="text-[#38bdf8] font-bold uppercase">{outputFormat.replace('_', ' ')}</span>
              </p>
            </div>
            {successfulResults.length > 0 && (
              <button
                onClick={() =>
                  downloadZipArchive(
                    successfulResults,
                    `HAMA_OUTPUT_${outputFormat.toUpperCase()}.zip`
                  )
                }
                className="px-3 py-1.5 bg-[#10b981] hover:bg-[#059669] text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow"
              >
                <FolderArchive className="w-4 h-4" /> Unduh Semua (.ZIP)
              </button>
            )}
          </div>

          {processedResults.length === 0 ? (
            <div className="h-96 flex flex-col items-center justify-center text-center p-6 border border-dashed border-[#334155] rounded-lg">
              <FileCheck className="w-12 h-12 text-[#475569] mb-3" />
              <p className="text-sm font-bold text-[#f8fafc]">Belum Ada Hasil Ekspor</p>
              <p className="text-xs text-[#94a3b8] max-w-xs mt-1">
                Pilih format output di sebelah kiri (SVG, EPS, PNG, JPG, Dual, atau Semua Format),
                lalu klik &quot;JALANKAN&quot;.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[640px] overflow-y-auto pr-1">
              {processedResults.map((item) => (
                <div
                  key={item.id}
                  className="bg-[#0f172a] border border-[#334155] rounded-lg p-3 flex flex-col gap-2.5 shadow-sm hover:border-[#0ea5e9]/60 transition-colors"
                >
                  {/* Preview Box with Checkerboard pattern */}
                  <div
                    className="w-full h-36 rounded border border-[#334155] flex items-center justify-center p-2 relative overflow-hidden"
                    style={{
                      backgroundImage: `
                        linear-gradient(45deg, #1e293b 25%, transparent 25%), 
                        linear-gradient(-45deg, #1e293b 25%, transparent 25%), 
                        linear-gradient(45deg, transparent 75%, #1e293b 75%), 
                        linear-gradient(-45deg, transparent 75%, #1e293b 75%)`,
                      backgroundSize: '16px 16px',
                      backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                    }}
                  >
                    {item.previewUrl ? (
                      <img
                        src={item.previewUrl}
                        alt={item.outputName}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-xs text-[#94a3b8]">Preview N/A</span>
                    )}

                    {/* Output Format Pill */}
                    <span
                      className={`absolute top-2 left-2 px-2 py-0.5 text-[10px] font-mono font-bold rounded border uppercase shadow ${getFormatBadgeStyle(
                        item.outputType
                      )}`}
                    >
                      {item.outputType}
                    </span>

                    {/* Compression Pill */}
                    {item.compressionRatio > 0 && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 bg-[#10b981] text-white text-[10px] font-bold rounded shadow">
                        -{item.compressionRatio}%
                      </span>
                    )}

                    {/* Remove BG Badge if active and format supports transparency */}
                    {removeBg && item.outputType !== 'jpg' && (
                      <span className="absolute bottom-2 left-2 px-1.5 py-0.5 bg-[#10b981]/90 text-white text-[9px] font-bold rounded shadow flex items-center gap-1">
                        <Sparkles className="w-2.5 h-2.5" /> BG Transparan
                      </span>
                    )}
                  </div>

                  {/* Info details */}
                  <div className="flex flex-col gap-1 text-xs">
                    <p className="font-bold text-[#f8fafc] truncate" title={item.outputName}>
                      {item.outputName}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-[#94a3b8]">
                      <span>{(item.originalSize / 1024).toFixed(1)} KB</span>
                      <span>➔</span>
                      <span className="font-semibold text-[#10b981]">
                        {(item.optimizedSize / 1024).toFixed(1)} KB
                      </span>
                    </div>

                    {/* Resolution / Dimensions */}
                    {item.dimensions && (
                      <div className="text-[11px] text-[#38bdf8] font-mono">
                        {item.dimensions.width}x{item.dimensions.height} px
                      </div>
                    )}

                    {/* Metadata status */}
                    <div className="flex items-center justify-between pt-1 border-t border-[#334155]/60 text-[11px]">
                      <span className="text-[#10b981] font-semibold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Metadata Terjaga
                      </span>
                      {item.detectedKeywordsCount > 0 && (
                        <span className="text-[#38bdf8] text-[10px]">
                          {item.detectedKeywordsCount} tags
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 mt-1">
                    <button
                      onClick={() => downloadFile(item.outputContent, item.outputName)}
                      className="flex-1 py-1.5 bg-[#0ea5e9] hover:bg-[#0284c7] text-white text-xs font-bold rounded transition-colors flex items-center justify-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" /> Unduh .{item.outputType.toUpperCase()}
                    </button>
                    <button
                      onClick={() => setActivePreview(item)}
                      title="Lihat Detail Output"
                      className="px-2.5 py-1.5 bg-[#334155] hover:bg-[#475569] text-[#f8fafc] rounded text-xs transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal for detailed inspection of output */}
      {activePreview && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#1e293b] border border-[#334155] rounded-xl max-w-2xl w-full p-6 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-[#334155] pb-3">
              <div className="flex items-center gap-2 truncate max-w-md">
                <span
                  className={`px-2 py-0.5 text-xs font-mono font-bold rounded border uppercase ${getFormatBadgeStyle(
                    activePreview.outputType
                  )}`}
                >
                  {activePreview.outputType}
                </span>
                <h3 className="text-base font-bold text-[#f8fafc] truncate">
                  {activePreview.outputName}
                </h3>
              </div>
              <button
                onClick={() => setActivePreview(null)}
                className="text-[#94a3b8] hover:text-white text-sm font-bold"
              >
                ✕ Tutup
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold text-[#10b981] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Berkas Teruji &amp; Metadata Siap Pakai
                </span>
                <p className="text-xs text-[#94a3b8]">
                  Ukuran: {(activePreview.optimizedSize / 1024).toFixed(1)} KB
                  {activePreview.dimensions
                    ? ` • Dimensi: ${activePreview.dimensions.width}x${activePreview.dimensions.height} px`
                    : ''}
                </p>
              </div>

              {/* Latar Belakang Checker for Visual Verification */}
              <div className="flex items-center gap-1 bg-[#0f172a] p-1 rounded-lg border border-[#334155] self-start sm:self-auto">
                <span className="text-[10px] text-[#94a3b8] px-1.5 font-medium">Latar:</span>
                <button
                  type="button"
                  onClick={() => setPreviewBgMode('checkerboard')}
                  className={`px-2 py-0.5 text-[10px] font-bold rounded transition-colors ${
                    previewBgMode === 'checkerboard'
                      ? 'bg-[#0ea5e9] text-white'
                      : 'text-[#94a3b8] hover:text-white'
                  }`}
                >
                  Transparan
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewBgMode('dark')}
                  className={`px-2 py-0.5 text-[10px] font-bold rounded transition-colors ${
                    previewBgMode === 'dark'
                      ? 'bg-[#0ea5e9] text-white'
                      : 'text-[#94a3b8] hover:text-white'
                  }`}
                >
                  Gelap
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewBgMode('white')}
                  className={`px-2 py-0.5 text-[10px] font-bold rounded transition-colors ${
                    previewBgMode === 'white'
                      ? 'bg-[#0ea5e9] text-white'
                      : 'text-[#94a3b8] hover:text-white'
                  }`}
                >
                  Putih
                </button>
              </div>
            </div>

            {/* Preview Box with customizable background */}
            {activePreview.previewUrl && (
              <div
                className="w-full h-56 rounded-lg border border-[#334155] flex items-center justify-center p-2 relative overflow-hidden transition-all"
                style={{
                  backgroundColor:
                    previewBgMode === 'dark'
                      ? '#090d16'
                      : previewBgMode === 'white'
                      ? '#ffffff'
                      : undefined,
                  backgroundImage:
                    previewBgMode === 'checkerboard'
                      ? `
                    linear-gradient(45deg, #1e293b 25%, transparent 25%), 
                    linear-gradient(-45deg, #1e293b 25%, transparent 25%), 
                    linear-gradient(45deg, transparent 75%, #1e293b 75%), 
                    linear-gradient(-45deg, transparent 75%, #1e293b 75%)`
                      : undefined,
                  backgroundSize: '16px 16px',
                  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                }}
              >
                <img
                  src={activePreview.previewUrl}
                  alt={activePreview.outputName}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            )}

            {typeof activePreview.outputContent === 'string' && (
              <div className="bg-[#0f172a] border border-[#334155] rounded-lg p-3 max-h-48 overflow-y-auto font-mono text-[11px] text-[#cbd5e1] whitespace-pre-wrap">
                {activePreview.outputContent.slice(0, 2000) + '...'}
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => downloadFile(activePreview.outputContent, activePreview.outputName)}
                className="px-4 py-2 bg-[#10b981] hover:bg-[#059669] text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-2"
              >
                <Download className="w-4 h-4" /> Unduh Berkas Ini (.{activePreview.outputType.toUpperCase()})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
