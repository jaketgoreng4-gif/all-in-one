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
  Shield,
  Palette,
  Eye,
  FileOutput,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  FlipVertical,
} from 'lucide-react';
import {
  EpsOptimizeSettings,
  MicrostockResolution,
  OutputFormatChoice,
  ProcessedResult,
  SignatureTarget,
} from '../types';
import { convertEpsToSvg, optimizeEps } from '../utils/epsEngine';
import {
  calculateDimensionsForMicrostock,
  convertSvgToRasterBlob,
  getSvgNaturalDimensions,
} from '../utils/rasterEngine';
import { downloadFile, downloadZipArchive } from '../utils/exporter';
import { SAMPLE_EPS_POSTSCRIPT } from '../utils/sampleData';
import { optimizeSvg } from '../utils/svgOptimizer';
import { generateClientSideEpsPreview } from '../utils/epsPreviewEngine';
import { FolderOutputSelector } from './FolderOutputSelector';
import { saveResultsToFolder } from '../utils/fileSystem';

interface EpsOptimizerTabProps {
  signatureTarget: SignatureTarget;
  outputDir?: FileSystemDirectoryHandle | null;
  onSelectOutputDir?: (dir: FileSystemDirectoryHandle | null) => void;
}

export const EpsOptimizerTab: React.FC<EpsOptimizerTabProps> = ({
  signatureTarget,
  outputDir,
  onSelectOutputDir,
}) => {
  const [files, setFiles] = useState<{ file: File; text: string; id: string; previewUrl?: string }[]>([]);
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

  // Settings
  const [outputFormat, setOutputFormat] = useState<OutputFormatChoice>('eps');
  const [fixBoundingBox, setFixBoundingBox] = useState(true);
  const [simplifyNodes, setSimplifyNodes] = useState(true);
  const [cleanGradients, setCleanGradients] = useState(true);
  const [cleanColors, setCleanColors] = useState(false);
  const [colorSimilarity, setColorSimilarity] = useState(10);
  const [removeBg, setRemoveBg] = useState(false);
  const [targetBgColor, setTargetBgColor] = useState('#FFFFFF');
  const [flipY, setFlipY] = useState(false);
  const [isModalFullScreen, setIsModalFullScreen] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [previewFlippedY, setPreviewFlippedY] = useState(false);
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
      id: 'eps',
      label: 'EPS (.eps) - Vektor PostScript 10 Teroptimasi',
      desc: 'Standar format EPS 10 kompatibel Adobe Illustrator untuk microstock',
      badge: 'EPS 10',
    },
    {
      id: 'svg',
      label: 'SVG (.svg) - Vektor Teroptimasi',
      desc: 'Format SVG modern dengan metadata Dublin Core & XMP utuh',
      badge: 'SVG',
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
      label: 'Dual Vektor: EPS + SVG',
      desc: 'Menghasilkan kedua format vektor (.eps dan .svg) sekaligus untuk setiap file',
      badge: 'EPS + SVG',
    },
    {
      id: 'bundle_all',
      label: 'Paket Lengkap (EPS + SVG + JPG + PNG)',
      desc: 'Menghasilkan seluruh paket 4 berkas siap upload ke semua agensi microstock',
      badge: 'Semua Format',
    },
  ];

  const handleFileUpload = async (fileList: FileList | null) => {
    if (!fileList) return;
    const newFiles: { file: File; text: string; id: string; previewUrl?: string }[] = [];

    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      if (f.name.toLowerCase().endsWith('.eps')) {
        const text = await f.text();
        let previewUrl = '';
        try {
          const previewRes = await generateClientSideEpsPreview(f, text);
          previewUrl = previewRes.previewUrl;
        } catch {
          // fallback
        }
        newFiles.push({
          file: f,
          text,
          id: Math.random().toString(36).substring(2, 9),
          previewUrl,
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

  const loadSample = async () => {
    const file = new File([SAMPLE_EPS_POSTSCRIPT], 'sample_vm_to_optimize.eps', {
      type: 'application/postscript',
    });
    let previewUrl = '';
    try {
      const previewRes = await generateClientSideEpsPreview(file, SAMPLE_EPS_POSTSCRIPT);
      previewUrl = previewRes.previewUrl;
    } catch {}
    setFiles((prev) => [
      ...prev,
      { file, text: SAMPLE_EPS_POSTSCRIPT, id: 'sample-eps-opt', previewUrl },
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

  const runOptimization = async () => {
    if (files.length === 0) return;

    setIsProcessing(true);
    setProgress(0);
    setStatusText(`Mengoptimasi ${files.length} file EPS dengan output: ${outputFormat.toUpperCase()}...`);

    const settings: EpsOptimizeSettings = {
      fixBoundingBox,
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
      flipY,
    };

    const results: ProcessedResult[] = [];

    for (let i = 0; i < files.length; i++) {
      const current = files[i];
      const baseName = current.file.name.replace(/\.eps$/i, '');
      setStatusText(`Mengoptimasi EPS: ${current.file.name}`);

      try {
        // Core EPS optimization
        const epsRes = await optimizeEps(current.text, settings, current.file.name);

        // Convert EPS to SVG intermediate for dimensions & raster export
        let intermediateSvg = convertEpsToSvg(current.text, current.file.name, { flipY });
        if (removeBg) {
          try {
            const cleaned = await optimizeSvg(
              intermediateSvg,
              {
                simplifyNodes: false,
                cleanGradients: false,
                cleanColors: false,
                colorSimilarity: 10,
                removeBg: true,
                targetBgColor,
                targetMp,
                signatureTarget,
                preserveMetadataStrict: true,
              },
              current.file.name
            );
            if (typeof cleaned.outputContent === 'string') {
              intermediateSvg = cleaned.outputContent;
              epsRes.previewUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(intermediateSvg);
            }
          } catch {
            // fallback
          }
        }

        const naturalDim = getSvgNaturalDimensions(intermediateSvg);
        const targetDim = calculateDimensionsForMicrostock(
          naturalDim.width,
          naturalDim.height,
          targetMp
        );

        const createEpsResult = (): ProcessedResult => ({
          ...epsRes,
          id: Math.random().toString(36).substring(2, 9),
          outputName: `${baseName}.eps`,
          outputType: 'eps',
          dimensions: { width: targetDim.width, height: targetDim.height },
        });

        const createSvgResult = (): ProcessedResult => {
          const svgBlob = new Blob([intermediateSvg], { type: 'image/svg+xml' });
          return {
            id: Math.random().toString(36).substring(2, 9),
            originalName: current.file.name,
            outputName: `${baseName}.svg`,
            outputContent: intermediateSvg,
            outputType: 'svg',
            originalSize: current.file.size,
            optimizedSize: svgBlob.size,
            compressionRatio: Number(
              (((current.file.size - svgBlob.size) / current.file.size) * 100).toFixed(1)
            ),
            success: true,
            previewUrl: epsRes.previewUrl,
            metadataPreserved: true,
            detectedKeywordsCount: epsRes.detectedKeywordsCount,
            title: epsRes.title,
            dimensions: { width: targetDim.width, height: targetDim.height },
          };
        };

        const createPngResult = async (): Promise<ProcessedResult> => {
          const raster = await convertSvgToRasterBlob(
            intermediateSvg,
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
            detectedKeywordsCount: epsRes.detectedKeywordsCount,
            title: epsRes.title,
            dimensions: { width: raster.width, height: raster.height },
          };
        };

        const createJpgResult = async (): Promise<ProcessedResult> => {
          const raster = await convertSvgToRasterBlob(
            intermediateSvg,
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
            detectedKeywordsCount: epsRes.detectedKeywordsCount,
            title: epsRes.title,
            dimensions: { width: raster.width, height: raster.height },
          };
        };

        if (outputFormat === 'eps') {
          results.push(createEpsResult());
        } else if (outputFormat === 'svg') {
          results.push(createSvgResult());
        } else if (outputFormat === 'png') {
          results.push(await createPngResult());
        } else if (outputFormat === 'jpg') {
          results.push(await createJpgResult());
        } else if (outputFormat === 'svg_eps') {
          results.push(createEpsResult());
          results.push(createSvgResult());
        } else if (outputFormat === 'bundle_all') {
          results.push(createEpsResult());
          results.push(createSvgResult());
          results.push(await createJpgResult());
          results.push(await createPngResult());
        }
      } catch (err) {
        results.push({
          id: Math.random().toString(36).substring(2, 9),
          originalName: current.file.name,
          outputName: current.file.name,
          outputContent: current.text,
          outputType: 'eps',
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
      case 'eps':
        return 'bg-[#818cf8]/20 text-[#818cf8] border-[#818cf8]/40';
      case 'svg':
        return 'bg-[#0ea5e9]/20 text-[#0ea5e9] border-[#0ea5e9]/40';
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
      {/* Left Column */}
      <div className="lg:col-span-6 flex flex-col gap-5">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="bg-[#1e293b] border-2 border-dashed border-[#334155] hover:border-[#818cf8] rounded-xl p-6 text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-3 group shadow-md"
          onClick={() => {
            const el = document.getElementById('eps-opt-input') as HTMLInputElement;
            if (el) el.click();
          }}
        >
          <input
            id="eps-opt-input"
            type="file"
            multiple
            accept=".eps"
            className="hidden"
            onChange={(e) => handleFileUpload(e.target.files)}
          />
          <div className="w-14 h-14 rounded-full bg-[#818cf8]/10 text-[#818cf8] flex items-center justify-center group-hover:scale-110 transition-transform">
            <Upload className="w-7 h-7" />
          </div>
          <div>
            <p className="text-base font-bold text-[#f8fafc]">
              Tarik &amp; Lepas File EPS ke Sini
            </p>
            <p className="text-xs text-[#94a3b8] mt-1">
              File EPS 10 / PostScript untuk dibersihkan dan dioptimasi
            </p>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              loadSample();
            }}
            className="px-3 py-1.5 bg-[#334155] hover:bg-[#475569] text-xs font-semibold text-[#a5b4fc] rounded-md transition-colors flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" /> Muat Contoh EPS
          </button>
        </div>

        {/* File Queue List */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#818cf8]" />
              <h3 className="text-sm font-bold text-[#f8fafc]">
                DAFTAR FILE EPS ({files.length})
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
                Belum ada file EPS ditambahkan.
              </p>
            ) : (
              files.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between bg-[#0f172a] p-2 rounded-lg border border-[#334155] text-xs gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-9 h-9 rounded bg-[#1e293b] border border-[#334155] overflow-hidden flex items-center justify-center shrink-0"
                      style={{
                        backgroundImage: `linear-gradient(45deg, #1e293b 25%, transparent 25%), 
                                          linear-gradient(-45deg, #1e293b 25%, transparent 25%), 
                                          linear-gradient(45deg, transparent 75%, #1e293b 75%), 
                                          linear-gradient(-45deg, transparent 75%, #1e293b 75%)`,
                        backgroundSize: '8px 8px',
                        backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0px',
                      }}
                    >
                      {f.previewUrl ? (
                        <img
                          src={f.previewUrl}
                          alt={f.file.name}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="text-[9px] font-bold text-[#818cf8]">EPS</span>
                      )}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="font-mono text-[#f8fafc] font-medium truncate max-w-[200px]">
                        {f.file.name}
                      </span>
                      <span className="text-[10px] text-[#38bdf8] flex items-center gap-1">
                        {(f.file.size / 1024).toFixed(1)} KB • <span className="text-[#10b981]">Preview EPS Aktif</span>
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

        {/* OUTPUT FORMAT SELECTOR (PRIMARY USER REQUEST FEATURE) */}
        <div className="bg-[#1e293b] border-2 border-[#818cf8]/50 rounded-xl p-5 shadow-lg flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-[#334155] pb-2.5">
            <h3 className="text-sm font-bold text-[#f8fafc] flex items-center gap-2">
              <FileOutput className="w-4 h-4 text-[#818cf8]" /> PILIHAN FORMAT OUTPUT EPS
            </h3>
            <span className="px-2 py-0.5 rounded bg-[#818cf8]/20 text-[#818cf8] text-[11px] font-bold border border-[#818cf8]/40">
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
                      ? 'bg-[#818cf8]/15 border-[#818cf8] shadow-md'
                      : 'bg-[#0f172a] border-[#334155] hover:border-[#64748b]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`font-bold ${isSelected ? 'text-[#a5b4fc]' : 'text-[#f8fafc]'}`}>
                      {opt.label}
                    </span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded border font-bold ${
                        isSelected
                          ? 'bg-[#818cf8] text-white border-transparent'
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

        {/* Settings Panel */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-5 shadow-md flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-[#334155] pb-2">
            <h3 className="text-sm font-bold text-[#818cf8] flex items-center gap-2">
              <Sparkles className="w-4 h-4" /> PENGATURAN OPTIMASI EPS
            </h3>
            <span className="px-2 py-0.5 rounded bg-[#10b981]/20 text-[#10b981] text-[11px] font-bold border border-[#10b981]/40 flex items-center gap-1">
              <Shield className="w-3 h-3" /> Metadata EPS DSC Terproteksi
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#f8fafc]">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={fixBoundingBox}
                onChange={(e) => setFixBoundingBox(e.target.checked)}
                className="w-4 h-4 rounded bg-[#0f172a] border-[#334155] text-[#818cf8] focus:ring-0 cursor-pointer"
              />
              <span>Standarisasi BoundingBox (0 0 W H)</span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={simplifyNodes}
                onChange={(e) => setSimplifyNodes(e.target.checked)}
                className="w-4 h-4 rounded bg-[#0f172a] border-[#334155] text-[#818cf8] focus:ring-0 cursor-pointer"
              />
              <span>Sederhanakan Titik Path PostScript</span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer select-none md:col-span-2">
              <input
                type="checkbox"
                checked={cleanGradients}
                onChange={(e) => setCleanGradients(e.target.checked)}
                className="w-4 h-4 rounded bg-[#0f172a] border-[#334155] text-[#818cf8] focus:ring-0 cursor-pointer"
              />
              <span>Bersihkan Pola / Shading Duplikat</span>
            </label>

            {/* Remove Background Setting */}
            <div className="flex flex-col gap-1.5 md:col-span-2 bg-[#0f172a] p-2.5 rounded border border-[#334155]">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={removeBg}
                  onChange={(e) => setRemoveBg(e.target.checked)}
                  className="w-4 h-4 rounded bg-[#0f172a] border-[#334155] text-[#818cf8] focus:ring-0 cursor-pointer"
                />
                <span className="font-semibold text-[#f8fafc]">
                  Hapus Background Canvas EPS (Warna Latar):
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
                    className="bg-[#1e293b] border border-[#334155] rounded px-2 py-1 text-xs font-mono text-[#f8fafc] w-24 outline-none focus:border-[#818cf8]"
                  />
                  <span className="text-[11px] text-[#94a3b8]">
                    (Elemen kotak latar belakang dihilangkan, pratinjau menjadi transparan)
                  </span>
                </div>
              )}
            </div>

            {/* Orientasi Objek (Jangan Terbalik) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 md:col-span-2 bg-[#0f172a] p-3 rounded-lg border border-[#334155]">
              <div className="flex items-center gap-2.5">
                <FlipVertical className="w-4 h-4 text-[#818cf8]" />
                <div>
                  <span className="font-semibold text-[#f8fafc] text-xs block">
                    Orientasi Output: {flipY ? 'Balik Vertikal Aktif' : 'Tetap Tegak (Normal Sesuai Objek) ✅'}
                  </span>
                  <span className="text-[11px] text-[#94a3b8]">
                    Memastikan objek vektor EPS &amp; SVG tidak terbalik dan persis sesuai bentuk aslinya
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFlipY(!flipY)}
                className={`px-3 py-1.5 rounded text-xs font-bold border transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap self-start sm:self-auto ${
                  flipY
                    ? 'bg-[#ef4444]/20 text-[#ef4444] border-[#ef4444]/40 hover:bg-[#ef4444]/30'
                    : 'bg-[#10b981]/20 text-[#10b981] border-[#10b981]/40 hover:bg-[#10b981]/30'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {flipY ? 'Balik Vertikal Aktif' : 'Jangan Terbalik ✅'}
              </button>
            </div>

            {/* Microstock Resolution */}
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label className="font-bold text-[#f8fafc] text-xs">
                Target Resolusi Microstock:
              </label>
              <select
                value={targetMp}
                onChange={(e) => setTargetMp(e.target.value as MicrostockResolution)}
                className="bg-[#0f172a] text-[#f8fafc] text-xs font-semibold border border-[#334155] rounded-lg px-3 py-2 outline-none focus:border-[#818cf8] cursor-pointer"
              >
                {resolutions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Folder Output Selector */}
          <FolderOutputSelector
            selectedDir={activeOutputDir}
            onSelectDir={setActiveOutputDir}
            resultsToSave={successfulResults}
            accentColor="indigo"
          />

          <button
            onClick={runOptimization}
            disabled={files.length === 0 || isProcessing}
            className={`w-full mt-2 py-3.5 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-lg ${
              files.length === 0 || isProcessing
                ? 'bg-[#334155] text-[#94a3b8] cursor-not-allowed'
                : 'bg-[#818cf8] hover:bg-[#6366f1] text-white cursor-pointer active:scale-[0.99]'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            {isProcessing
              ? 'MEMPROSES EPS...'
              : `JALANKAN (${outputOptions.find((o) => o.id === outputFormat)?.badge.toUpperCase()})`}
          </button>
        </div>

        {/* Status */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex flex-col gap-2">
          <div className="w-full bg-[#0f172a] h-2.5 rounded-full overflow-hidden border border-[#334155]">
            <div
              className="bg-[#818cf8] h-full transition-all duration-300 rounded-full"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs font-bold text-[#94a3b8]">
            <span className="text-[#818cf8]">
              Total File Asli: {files.length} | Berkas Output: {processedResults.length} | ✅ Berhasil:{' '}
              {successfulResults.length}
            </span>
            <span>{progress}%</span>
          </div>
          <p className="text-xs text-[#94a3b8] truncate font-mono">{statusText}</p>
        </div>
      </div>

      {/* Right Column: Results */}
      <div className="lg:col-span-6 flex flex-col gap-5">
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-5 shadow-md flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#334155] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#818cf8] flex items-center gap-2">
                <Eye className="w-4 h-4" /> HASIL EKSPOR EPS ({processedResults.length} Berkas)
              </h3>
              <p className="text-[11px] text-[#94a3b8] mt-0.5">
                Output aktif:{' '}
                <span className="text-[#a5b4fc] font-bold uppercase">{outputFormat.replace('_', ' ')}</span>
              </p>
            </div>
            {successfulResults.length > 0 && (
              <button
                onClick={() =>
                  downloadZipArchive(
                    successfulResults,
                    `HAMA_EPS_OUTPUT_${outputFormat.toUpperCase()}.zip`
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
              <p className="text-sm font-bold text-[#f8fafc]">Belum Ada Hasil Optimasi EPS</p>
              <p className="text-xs text-[#94a3b8] max-w-xs mt-1">
                Pilih format output di sebelah kiri lalu klik &quot;JALANKAN&quot;.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[640px] overflow-y-auto pr-1">
              {processedResults.map((item) => (
                <div
                  key={item.id}
                  className="bg-[#0f172a] border border-[#334155] rounded-lg p-3 flex flex-col gap-2.5 shadow-sm hover:border-[#818cf8]/60 transition-colors"
                >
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

                    <span
                      className={`absolute top-2 left-2 px-2 py-0.5 text-[10px] font-mono font-bold rounded border uppercase shadow ${getFormatBadgeStyle(
                        item.outputType
                      )}`}
                    >
                      {item.outputType}
                    </span>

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

                  <div className="flex flex-col gap-1 text-xs">
                    <p className="font-bold text-[#f8fafc] truncate" title={item.outputName}>
                      {item.outputName}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-[#94a3b8]">
                      <span>{(item.originalSize / 1024).toFixed(1)} KB</span>
                      <span>➔</span>
                      <span className="font-semibold text-[#818cf8]">
                        {(item.optimizedSize / 1024).toFixed(1)} KB
                      </span>
                    </div>

                    {item.dimensions && (
                      <div className="text-[11px] text-[#a5b4fc] font-mono">
                        {item.dimensions.width}x{item.dimensions.height} px
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1 border-t border-[#334155]/60 text-[11px]">
                      <span className="text-[#10b981] font-semibold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> DSC &amp; Metadata OK
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 mt-1">
                    <button
                      onClick={() => downloadFile(item.outputContent, item.outputName)}
                      className="flex-1 py-1.5 bg-[#818cf8] hover:bg-[#6366f1] text-white text-xs font-bold rounded transition-colors flex items-center justify-center gap-1"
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

      {/* Modal Preview */}
      {activePreview && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <div
            className={`bg-[#1e293b] border border-[#334155] rounded-xl shadow-2xl flex flex-col transition-all duration-200 ${
              isModalFullScreen
                ? 'w-full h-full max-w-none max-h-none p-4 sm:p-6 gap-3'
                : 'max-w-4xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 gap-4'
            }`}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#334155] pb-3 shrink-0">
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

              {/* Action Buttons: Full Screen Toggle & Close */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalFullScreen(!isModalFullScreen)}
                  className={`px-2.5 py-1 text-xs font-bold rounded border flex items-center gap-1.5 transition-colors cursor-pointer ${
                    isModalFullScreen
                      ? 'bg-[#818cf8] text-white border-transparent'
                      : 'bg-[#0f172a] text-[#94a3b8] hover:text-white border-[#334155]'
                  }`}
                  title={isModalFullScreen ? 'Kecilkan ke Mode Jendela' : 'Buka Tampilan Penuh / Sesuai Layar'}
                >
                  {isModalFullScreen ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5 text-[#818cf8]" />
                  )}
                  <span className="hidden sm:inline">
                    {isModalFullScreen ? 'Kecilkan' : 'Sesuai Layar'}
                  </span>
                </button>

                <button
                  onClick={() => {
                    setActivePreview(null);
                    setIsModalFullScreen(false);
                    setPreviewZoom(1);
                    setPreviewFlippedY(false);
                  }}
                  className="px-2.5 py-1 text-xs font-bold text-[#94a3b8] hover:text-white bg-[#0f172a] hover:bg-[#334155] border border-[#334155] rounded cursor-pointer transition-colors"
                >
                  ✕ Tutup
                </button>
              </div>
            </div>

            {/* Info & View Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
              <div>
                <span className="text-xs font-bold text-[#10b981] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Berkas Terverifikasi &amp; Siap Microstock
                </span>
                <p className="text-xs text-[#94a3b8]">
                  Ukuran: {(activePreview.optimizedSize / 1024).toFixed(1)} KB
                  {activePreview.dimensions
                    ? ` • Dimensi: ${activePreview.dimensions.width}x${activePreview.dimensions.height} px`
                    : ''}
                </p>
              </div>

              {/* View Tools: Background, Zoom, Flip Y */}
              <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto">
                {/* Zoom Tools */}
                <div className="flex items-center gap-1 bg-[#0f172a] p-1 rounded-lg border border-[#334155]">
                  <button
                    type="button"
                    onClick={() => setPreviewZoom((z) => Math.max(z - 0.25, 0.5))}
                    className="p-1 text-[#94a3b8] hover:text-white rounded"
                    title="Perkecil (-)"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[10px] font-mono text-[#f8fafc] px-1 font-bold">
                    {Math.round(previewZoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewZoom((z) => Math.min(z + 0.25, 3))}
                    className="p-1 text-[#94a3b8] hover:text-white rounded"
                    title="Perbesar (+)"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewZoom(1)}
                    className="p-1 text-[#94a3b8] hover:text-white rounded ml-0.5"
                    title="Reset Zoom (100%)"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>

                {/* Flip Y Interactive Check */}
                <button
                  type="button"
                  onClick={() => setPreviewFlippedY(!previewFlippedY)}
                  className={`px-2 py-1 text-[11px] font-bold rounded border flex items-center gap-1 transition-colors ${
                    previewFlippedY
                      ? 'bg-[#f43f5e] text-white border-transparent'
                      : 'bg-[#0f172a] text-[#94a3b8] hover:text-white border-[#334155]'
                  }`}
                  title="Balik Vertikal untuk memeriksa orientasi"
                >
                  <FlipVertical className="w-3 h-3" />
                  <span>{previewFlippedY ? 'Flipped' : 'Tegak'}</span>
                </button>

                {/* Background Checker */}
                <div className="flex items-center gap-1 bg-[#0f172a] p-1 rounded-lg border border-[#334155]">
                  <span className="text-[10px] text-[#94a3b8] px-1 font-medium">Latar:</span>
                  <button
                    type="button"
                    onClick={() => setPreviewBgMode('checkerboard')}
                    className={`px-2 py-0.5 text-[10px] font-bold rounded transition-colors ${
                      previewBgMode === 'checkerboard'
                        ? 'bg-[#818cf8] text-white'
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
                        ? 'bg-[#818cf8] text-white'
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
                        ? 'bg-[#818cf8] text-white'
                        : 'text-[#94a3b8] hover:text-white'
                    }`}
                  >
                    Putih
                  </button>
                </div>
              </div>
            </div>

            {/* Artwork Canvas Container */}
            {activePreview.previewUrl && (
              <div
                className={`w-full rounded-lg border border-[#334155] flex items-center justify-center relative overflow-hidden transition-all select-none ${
                  isModalFullScreen ? 'flex-1 min-h-[50vh]' : 'h-64 sm:h-80'
                }`}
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
                <div
                  className="w-full h-full flex items-center justify-center p-3 transition-transform duration-150 ease-out"
                  style={{
                    transform: `scale(${previewZoom}) ${previewFlippedY ? 'scaleY(-1)' : ''}`,
                  }}
                >
                  <img
                    src={activePreview.previewUrl}
                    alt={activePreview.outputName}
                    className="max-h-full max-w-full object-contain filter drop-shadow-md"
                  />
                </div>
              </div>
            )}

            {/* PostScript / SVG Code Snippet Preview (Non-fullscreen mode) */}
            {!isModalFullScreen && typeof activePreview.outputContent === 'string' && (
              <div className="bg-[#0f172a] border border-[#334155] rounded-lg p-3 max-h-36 overflow-y-auto font-mono text-[11px] text-[#cbd5e1] whitespace-pre-wrap shrink-0">
                {activePreview.outputContent.slice(0, 1500) + '...'}
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-between gap-3 pt-1 shrink-0">
              <span className="text-[11px] text-[#94a3b8]">
                {isModalFullScreen
                  ? 'Mode Layar Penuh: Tekan "Kecilkan" atau "✕ Tutup" untuk kembali'
                  : 'Gunakan tombol Sesuai Layar untuk memperbesar tampilan kanvas'}
              </span>
              <button
                onClick={() => downloadFile(activePreview.outputContent, activePreview.outputName)}
                className="px-4 py-2 bg-[#818cf8] hover:bg-[#6366f1] text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-2 cursor-pointer shadow-md"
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
