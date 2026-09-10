import React, { useState } from 'react';
import {
  Upload,
  Sparkles,
  Trash2,
  FileSearch,
  CheckCircle2,
  AlertTriangle,
  Info,
  Tag,
  ShieldCheck,
  ShieldAlert,
  Download,
  RefreshCw,
  Sliders,
  FileCode,
  Check,
} from 'lucide-react';
import { FileAuditInfo, SignatureTarget, OriginCategory } from '../types';
import { auditFile } from '../utils/auditEngine';
import { spoofAssetContent } from '../utils/metadataEngine';
import { downloadFile } from '../utils/exporter';
import {
  SAMPLE_SVG_WITH_METADATA,
  SAMPLE_SVG_VM_UNOPTIMIZED,
  SAMPLE_SVG_INKSCAPE,
  SAMPLE_SVG_CORELDRAW,
  SAMPLE_EPS_POSTSCRIPT,
  SAMPLE_EPS_CORELDRAW,
  SAMPLE_EPS_ILLUSTRATOR,
} from '../utils/sampleData';

interface InspectorTabProps {
  signatureTarget?: SignatureTarget;
  onSignatureChange?: (target: SignatureTarget) => void;
}

export const InspectorTab: React.FC<InspectorTabProps> = ({
  signatureTarget = 'Adobe Illustrator',
  onSignatureChange,
}) => {
  const [auditList, setAuditList] = useState<FileAuditInfo[]>([]);
  const [isAuditing, setIsAuditing] = useState(false);
  const [selectedAudit, setSelectedAudit] = useState<FileAuditInfo | null>(null);
  const [activeSpoofTarget, setActiveSpoofTarget] = useState<SignatureTarget>(signatureTarget);
  const [spoofSuccessMessage, setSpoofSuccessMessage] = useState<string | null>(null);

  // Sync if parent updates signatureTarget
  React.useEffect(() => {
    setActiveSpoofTarget(signatureTarget);
  }, [signatureTarget]);

  const handleTargetChange = (target: SignatureTarget) => {
    setActiveSpoofTarget(target);
    if (onSignatureChange) {
      onSignatureChange(target);
    }
  };

  const handleFileUpload = async (fileList: FileList | null) => {
    if (!fileList) return;
    setIsAuditing(true);

    const newAudits: FileAuditInfo[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      const audit = await auditFile(f);
      newAudits.push(audit);
    }

    setAuditList((prev) => [...prev, ...newAudits]);
    setIsAuditing(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files) {
      await handleFileUpload(e.dataTransfer.files);
    }
  };

  const loadAllSamples = async () => {
    setIsAuditing(true);
    const files = [
      new File([SAMPLE_SVG_WITH_METADATA], 'ai_illustrator_vector.svg', { type: 'image/svg+xml' }),
      new File([SAMPLE_SVG_CORELDRAW], 'coreldraw_2024_ribbon.svg', { type: 'image/svg+xml' }),
      new File([SAMPLE_SVG_INKSCAPE], 'inkscape_shield_badge.svg', { type: 'image/svg+xml' }),
      new File([SAMPLE_SVG_VM_UNOPTIMIZED], 'vector_magic_traced.svg', { type: 'image/svg+xml' }),
      new File([SAMPLE_EPS_CORELDRAW], 'coreldraw_badge.eps', { type: 'application/postscript' }),
      new File([SAMPLE_EPS_ILLUSTRATOR], 'illustrator_crest.eps', { type: 'application/postscript' }),
      new File([SAMPLE_EPS_POSTSCRIPT], 'vector_magic_postscript.eps', { type: 'application/postscript' }),
    ];

    const audits = await Promise.all(files.map((f) => auditFile(f)));
    setAuditList((prev) => [...prev, ...audits]);
    setIsAuditing(false);
  };

  const loadSingleSample = async (type: 'illustrator' | 'corel' | 'inkscape' | 'vm') => {
    setIsAuditing(true);
    let sampleFile: File;
    if (type === 'illustrator') {
      sampleFile = new File([SAMPLE_SVG_WITH_METADATA], 'illustrator_vector.svg', { type: 'image/svg+xml' });
    } else if (type === 'corel') {
      sampleFile = new File([SAMPLE_SVG_CORELDRAW], 'coreldraw_2024.svg', { type: 'image/svg+xml' });
    } else if (type === 'inkscape') {
      sampleFile = new File([SAMPLE_SVG_INKSCAPE], 'inkscape_vector.svg', { type: 'image/svg+xml' });
    } else {
      sampleFile = new File([SAMPLE_SVG_VM_UNOPTIMIZED], 'vector_magic_traced.svg', { type: 'image/svg+xml' });
    }

    const audit = await auditFile(sampleFile);
    setAuditList((prev) => [audit, ...prev]);
    setIsAuditing(false);
  };

  const clearAll = () => {
    setAuditList([]);
    setSelectedAudit(null);
    setSpoofSuccessMessage(null);
  };

  /**
   * Spoofs the selected or specified file directly inside Inspector
   */
  const handleApplySpoof = async (item: FileAuditInfo, target: SignatureTarget) => {
    if (!item.rawContent) return;

    const isEps = item.extension.toLowerCase() === 'eps';
    const spoofedContent = spoofAssetContent(
      item.rawContent,
      item.extension,
      item.filename,
      target
    );

    const mimeType = isEps ? 'application/postscript' : 'image/svg+xml';
    const newFile = new File([spoofedContent], item.filename, { type: mimeType });
    const updatedAudit = await auditFile(newFile);

    // Replace in audit list
    setAuditList((prev) =>
      prev.map((it) => (it.filename === item.filename ? updatedAudit : it))
    );

    if (selectedAudit && selectedAudit.filename === item.filename) {
      setSelectedAudit(updatedAudit);
    }

    setSpoofSuccessMessage(
      `File "${item.filename}" berhasil di-spoof ke ${target}! Bukti header baru telah diverifikasi.`
    );
    setTimeout(() => {
      setSpoofSuccessMessage(null);
    }, 5000);
  };

  /**
   * Batch spoof all files in audit list to active target
   */
  const handleBatchSpoofAll = async () => {
    if (auditList.length === 0) return;
    setIsAuditing(true);

    const updatedAudits: FileAuditInfo[] = [];
    for (const item of auditList) {
      if (item.rawContent && (item.extension === 'svg' || item.extension === 'eps')) {
        const isEps = item.extension.toLowerCase() === 'eps';
        const spoofedContent = spoofAssetContent(
          item.rawContent,
          item.extension,
          item.filename,
          activeSpoofTarget
        );
        const mimeType = isEps ? 'application/postscript' : 'image/svg+xml';
        const newFile = new File([spoofedContent], item.filename, { type: mimeType });
        const updated = await auditFile(newFile);
        updatedAudits.push(updated);
      } else {
        updatedAudits.push(item);
      }
    }

    setAuditList(updatedAudits);
    if (selectedAudit) {
      const found = updatedAudits.find((u) => u.filename === selectedAudit.filename);
      if (found) setSelectedAudit(found);
    }
    setIsAuditing(false);

    setSpoofSuccessMessage(
      `Semua (${updatedAudits.length}) file berhasil di-spoof ke ${activeSpoofTarget} & diverifikasi ulang!`
    );
    setTimeout(() => {
      setSpoofSuccessMessage(null);
    }, 5000);
  };

  const getOriginBadgeStyle = (category: OriginCategory) => {
    switch (category) {
      case 'Adobe Illustrator':
        return 'bg-[#0284c7]/20 text-[#38bdf8] border-[#0284c7]/50';
      case 'CorelDRAW':
        return 'bg-[#059669]/20 text-[#34d399] border-[#059669]/50';
      case 'Inkscape':
        return 'bg-[#7c3aed]/20 text-[#c084fc] border-[#7c3aed]/50';
      case 'Vector Magic':
        return 'bg-[#dc2626]/20 text-[#f87171] border-[#dc2626]/50';
      case 'AI Generator':
        return 'bg-[#d97706]/20 text-[#fbbf24] border-[#d97706]/50';
      case 'Potrace / Auto-Trace':
        return 'bg-[#e11d48]/20 text-[#fb7185] border-[#e11d48]/50';
      default:
        return 'bg-[#334155]/40 text-[#cbd5e1] border-[#475569]/50';
    }
  };

  return (
    <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT COLUMN: Uploader, Spoof Target Switcher, and Sample Cases */}
      <div className="lg:col-span-4 flex flex-col gap-5">
        {/* Main Audit Control Card */}
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-5 shadow-md flex flex-col gap-4">
          <div>
            <h3 className="text-base font-bold text-[#0ea5e9] flex items-center gap-2">
              <FileSearch className="w-5 h-5" /> INSPECTOR KONTROL CREATOR
            </h3>
            <p className="text-xs text-[#94a3b8] mt-1.5 leading-relaxed">
              Mendeteksi asal-usul software pembuat file SVG &amp; EPS secara murni dari header PostScript DSC, XML Namespace, komentar generator, dan XMP packet.
            </p>
          </div>

          {/* Quick Output Spoof Selector Box */}
          <div className="bg-[#0f172a] border border-[#334155] rounded-xl p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#f8fafc] flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[#0ea5e9]" /> Target Output Spoof:
              </label>
              <span className="text-[10px] text-[#38bdf8] font-mono font-semibold">
                3 Pilihan Software
              </span>
            </div>
            <select
              value={activeSpoofTarget}
              onChange={(e) => handleTargetChange(e.target.value as SignatureTarget)}
              className="bg-[#1e293b] text-[#f8fafc] text-xs font-bold border border-[#334155] focus:border-[#0ea5e9] rounded-lg px-3 py-2 outline-none cursor-pointer transition-colors"
            >
              <option value="Adobe Illustrator">Adobe Illustrator (28.0 - Standar Utama)</option>
              <option value="CorelDRAW">CorelDRAW (2024 - Suite Standar)</option>
              <option value="Inkscape">Inkscape (1.3.2 - W3C Open-Source)</option>
            </select>

            {auditList.length > 0 && (
              <button
                type="button"
                onClick={handleBatchSpoofAll}
                disabled={isAuditing}
                className="w-full py-2 bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Spoof Semua File ({auditList.length}) ke {activeSpoofTarget}
              </button>
            )}
          </div>

          {/* Drop Box */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="bg-[#0f172a] border-2 border-dashed border-[#334155] hover:border-[#10b981] rounded-xl p-6 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-2"
            onClick={() => {
              const el = document.getElementById('inspector-input') as HTMLInputElement;
              if (el) el.click();
            }}
          >
            <input
              id="inspector-input"
              type="file"
              multiple
              accept=".svg,.eps,.jpg,.jpeg,.png,.webp,.bmp"
              className="hidden"
              onChange={(e) => handleFileUpload(e.target.files)}
            />
            <div className="w-12 h-12 rounded-full bg-[#10b981]/10 text-[#10b981] flex items-center justify-center">
              <Upload className="w-6 h-6" />
            </div>
            <p className="text-xs font-bold text-[#10b981]">
              TARIK &amp; LEPAS (DROP) FILE DI SINI
            </p>
            <p className="text-[11px] text-[#94a3b8]">
              SVG, EPS, JPG, PNG, WEBP, BMP
            </p>
          </div>

          {/* Presets & Samples Testing */}
          <div className="flex flex-col gap-2 pt-1 border-t border-[#334155]">
            <span className="text-[11px] font-bold text-[#94a3b8] uppercase tracking-wider">
              Uji Cepat Software Creator Asli:
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => loadSingleSample('corel')}
                disabled={isAuditing}
                className="px-2.5 py-1.5 bg-[#064e3b]/40 hover:bg-[#064e3b] border border-[#059669]/50 text-xs font-semibold text-[#34d399] rounded-lg transition-colors flex items-center gap-1.5 justify-center"
              >
                <span>🟢 CorelDRAW</span>
              </button>
              <button
                type="button"
                onClick={() => loadSingleSample('illustrator')}
                disabled={isAuditing}
                className="px-2.5 py-1.5 bg-[#0c4a6e]/40 hover:bg-[#0c4a6e] border border-[#0284c7]/50 text-xs font-semibold text-[#38bdf8] rounded-lg transition-colors flex items-center gap-1.5 justify-center"
              >
                <span>🔵 Illustrator</span>
              </button>
              <button
                type="button"
                onClick={() => loadSingleSample('inkscape')}
                disabled={isAuditing}
                className="px-2.5 py-1.5 bg-[#4c1d95]/40 hover:bg-[#4c1d95] border border-[#7c3aed]/50 text-xs font-semibold text-[#c084fc] rounded-lg transition-colors flex items-center gap-1.5 justify-center"
              >
                <span>🟣 Inkscape</span>
              </button>
              <button
                type="button"
                onClick={() => loadSingleSample('vm')}
                disabled={isAuditing}
                className="px-2.5 py-1.5 bg-[#7f1d1d]/40 hover:bg-[#7f1d1d] border border-[#dc2626]/50 text-xs font-semibold text-[#f87171] rounded-lg transition-colors flex items-center gap-1.5 justify-center"
              >
                <span>⚠️ Vector Magic</span>
              </button>
            </div>

            <button
              type="button"
              onClick={loadAllSamples}
              disabled={isAuditing}
              className="w-full py-2 bg-[#334155] hover:bg-[#475569] text-xs font-bold text-[#38bdf8] rounded-lg transition-colors flex items-center justify-center gap-2 mt-1"
            >
              <Sparkles className="w-3.5 h-3.5" /> Muat Semua Contoh (SVG &amp; EPS) Sekaligus
            </button>
          </div>

          <div className="border-t border-[#334155] pt-3 flex items-center justify-between">
            <span className="text-xs font-bold text-[#f8fafc]">
              Total File: {auditList.length} Terdaftar
            </span>
            {auditList.length > 0 && (
              <button
                onClick={clearAll}
                className="text-xs text-[#ef4444] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Bersihkan
              </button>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: Review Cards Grid & Detail Evidence */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        {/* Notification Toast */}
        {spoofSuccessMessage && (
          <div className="bg-[#064e3b]/80 border border-[#10b981] p-3 rounded-xl flex items-center justify-between text-xs text-[#34d399] font-semibold shadow-lg">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-[#10b981]" />
              <span>{spoofSuccessMessage}</span>
            </div>
            <button
              onClick={() => setSpoofSuccessMessage(null)}
              className="text-[#94a3b8] hover:text-white"
            >
              ✕
            </button>
          </div>
        )}

        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-5 shadow-md flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-[#334155] pb-3 gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0ea5e9] flex items-center gap-2">
                <FileCode className="w-4 h-4" /> REVIEW RINCIAN ASSET &amp; PROVENANCE CREATOR ({auditList.length} File)
              </h3>
              <p className="text-[11px] text-[#94a3b8] mt-0.5">
                Membaca header riil PostScript &amp; SVG: Illustrator, Inkscape, CorelDRAW, atau Vector Magic.
              </p>
            </div>
          </div>

          {auditList.length === 0 ? (
            <div className="h-80 flex flex-col items-center justify-center text-center p-6 border border-dashed border-[#334155] rounded-lg">
              <FileSearch className="w-12 h-12 text-[#475569] mb-3" />
              <p className="text-sm font-bold text-[#f8fafc]">Belum Ada File Diinspeksi</p>
              <p className="text-xs text-[#94a3b8] max-w-sm mt-1">
                Tarik file SVG, EPS, atau gambar ke kotak sebelah kiri, atau klik salah satu tombol contoh (CorelDRAW, Illustrator, Inkscape, Vector Magic) untuk melihat bukti creator asli.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[700px] overflow-y-auto pr-1">
              {auditList.map((item, idx) => (
                <div
                  key={idx}
                  className={`bg-[#0f172a] border rounded-xl p-3.5 flex flex-col gap-3 shadow-md transition-all ${
                    item.isVectorMagic
                      ? 'border-[#ef4444]/60 hover:border-[#ef4444]'
                      : item.originCategory === 'CorelDRAW'
                      ? 'border-[#10b981]/50 hover:border-[#10b981]'
                      : item.originCategory === 'Adobe Illustrator'
                      ? 'border-[#0ea5e9]/50 hover:border-[#0ea5e9]'
                      : 'border-[#334155] hover:border-[#0ea5e9]'
                  }`}
                >
                  {/* Card Header: Filename & Extension & Origin Tag */}
                  <div className="flex items-center justify-between border-b border-[#334155]/60 pb-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1 mr-2">
                      <span className="font-bold text-xs text-[#f8fafc] truncate" title={item.filename}>
                        {item.filename}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${getOriginBadgeStyle(item.originCategory)}`}>
                        {item.originCategory}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#1e293b] text-[#94a3b8] font-mono text-[10px] font-bold border border-[#334155]">
                        {item.extension.toUpperCase()}
                      </span>
                    </div>
                  </div>

                  {/* Body: Preview + Info */}
                  <div className="flex gap-3 items-center">
                    {/* Thumbnail with checkerboard */}
                    <div
                      className="w-24 h-24 rounded border border-[#334155] flex-shrink-0 flex items-center justify-center overflow-hidden p-1 relative bg-[#1e293b]"
                      style={{
                        backgroundImage: `
                          linear-gradient(45deg, #0f172a 25%, transparent 25%), 
                          linear-gradient(-45deg, #0f172a 25%, transparent 25%), 
                          linear-gradient(45deg, transparent 75%, #0f172a 75%), 
                          linear-gradient(-45deg, transparent 75%, #0f172a 75%)`,
                        backgroundSize: '12px 12px',
                        backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px',
                      }}
                    >
                      {item.previewUrl ? (
                        <img
                          src={item.previewUrl}
                          alt={item.filename}
                          className="max-w-full max-h-full object-contain"
                        />
                      ) : (
                        <span className="text-[10px] text-[#94a3b8] text-center font-mono">
                          {item.extension.toUpperCase()} Vector
                        </span>
                      )}
                    </div>

                    {/* Metadata summary list */}
                    <div className="flex flex-col gap-1 text-[11px] flex-1 min-w-0">
                      {/* Creator Software line */}
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[#94a3b8] shrink-0">Creator Asli:</span>
                        <span
                          className={`font-bold truncate text-right ${
                            item.isVectorMagic
                              ? 'text-[#ef4444]'
                              : item.originCategory === 'CorelDRAW'
                              ? 'text-[#34d399]'
                              : item.originCategory === 'Adobe Illustrator'
                              ? 'text-[#38bdf8]'
                              : 'text-[#cbd5e1]'
                          }`}
                          title={item.detectedSoftware}
                        >
                          {item.detectedSoftware}
                        </span>
                      </div>

                      {/* Microstock Safety */}
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[#94a3b8] shrink-0">Microstock:</span>
                        <span
                          className={`font-semibold truncate text-[10px] text-right ${
                            item.microstockSafe ? 'text-[#10b981]' : 'text-[#ef4444]'
                          }`}
                          title={item.microstockSafetyText}
                        >
                          {item.microstockSafe ? 'Aman ✅' : 'Ditolak ❌'}
                        </span>
                      </div>

                      {/* Dimensions */}
                      <div className="flex items-center justify-between">
                        <span className="text-[#94a3b8]">Dimensi:</span>
                        <span className="font-mono text-[#f8fafc] font-semibold">
                          {item.width}x{item.height} ({item.megapixels} MP)
                        </span>
                      </div>

                      {/* Metadata status */}
                      <div className="flex items-center justify-between">
                        <span className="text-[#94a3b8]">Metadata:</span>
                        <span
                          className={`font-bold ${
                            item.metadataStatus.includes('SUDAH')
                              ? 'text-[#10b981]'
                              : 'text-[#ef4444]'
                          }`}
                        >
                          {item.metadataStatus}
                        </span>
                      </div>

                      {/* Transparency */}
                      <div className="flex items-center justify-between">
                        <span className="text-[#94a3b8]">Latar (BG):</span>
                        <span
                          className={`font-semibold ${
                            item.transparencyStatus.includes('Transparan')
                              ? 'text-[#10b981]'
                              : 'text-[#cbd5e1]'
                          }`}
                        >
                          {item.transparencyStatus}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Creator Evidence Preview Snippet */}
                  {item.creatorEvidence && item.creatorEvidence.length > 0 && (
                    <div className="bg-[#1e293b]/60 border border-[#334155]/60 rounded-lg p-2 flex flex-col gap-1">
                      <span className="text-[10px] text-[#94a3b8] font-bold uppercase tracking-wider flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-[#0ea5e9]" /> Bukti Header Terdeteksi ({item.creatorEvidence.length}):
                      </span>
                      <p className="text-[10px] font-mono text-[#cbd5e1] truncate" title={item.creatorEvidence[0]}>
                        {item.creatorEvidence[0]}
                      </p>
                    </div>
                  )}

                  {/* Actions Bar: Spoof Shortcut Buttons + Detail Inspection */}
                  <div className="flex flex-col gap-1.5 pt-1 border-t border-[#334155]/60">
                    {/* Live Spoofing Buttons on Card */}
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => handleApplySpoof(item, 'Adobe Illustrator')}
                        className={`py-1 rounded text-[10px] font-bold border transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                          item.originCategory === 'Adobe Illustrator' && !item.isVectorMagic
                            ? 'bg-[#0284c7]/20 border-[#0284c7] text-[#38bdf8]'
                            : 'bg-[#1e293b] hover:bg-[#334155] border-[#334155] text-[#94a3b8]'
                        }`}
                        title="Ubah identitas file menjadi Adobe Illustrator 28.0"
                      >
                        Spoof AI
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplySpoof(item, 'CorelDRAW')}
                        className={`py-1 rounded text-[10px] font-bold border transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                          item.originCategory === 'CorelDRAW' && !item.isVectorMagic
                            ? 'bg-[#059669]/20 border-[#059669] text-[#34d399]'
                            : 'bg-[#1e293b] hover:bg-[#334155] border-[#334155] text-[#94a3b8]'
                        }`}
                        title="Ubah identitas file menjadi CorelDRAW 2024"
                      >
                        Spoof Corel
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplySpoof(item, 'Inkscape')}
                        className={`py-1 rounded text-[10px] font-bold border transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                          item.originCategory === 'Inkscape' && !item.isVectorMagic
                            ? 'bg-[#7c3aed]/20 border-[#7c3aed] text-[#c084fc]'
                            : 'bg-[#1e293b] hover:bg-[#334155] border-[#334155] text-[#94a3b8]'
                        }`}
                        title="Ubah identitas file menjadi Inkscape 1.3.2"
                      >
                        Spoof Inkscape
                      </button>
                    </div>

                    {/* Open Full Modal */}
                    <button
                      type="button"
                      onClick={() => setSelectedAudit(item)}
                      className="w-full py-1.5 bg-[#1e293b] hover:bg-[#334155] border border-[#334155] text-xs font-semibold text-[#f8fafc] rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Info className="w-3.5 h-3.5 text-[#0ea5e9]" /> Lihat Bukti Lengkap &amp; Metadata
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal for detailed metadata & provenance evidence inspection */}
      {selectedAudit && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#1e293b] border border-[#334155] rounded-xl max-w-2xl w-full p-6 shadow-2xl flex flex-col gap-4 my-8">
            <div className="flex items-center justify-between border-b border-[#334155] pb-3">
              <div className="flex items-center gap-2">
                <Info className="w-5 h-5 text-[#0ea5e9]" />
                <h3 className="text-base font-bold text-[#f8fafc] truncate max-w-md">
                  {selectedAudit.filename}
                </h3>
              </div>
              <button
                onClick={() => setSelectedAudit(null)}
                className="text-[#94a3b8] hover:text-white font-bold cursor-pointer"
              >
                ✕ Tutup
              </button>
            </div>

            {/* Microstock Acceptance Status Banner */}
            <div
              className={`p-3 rounded-lg flex items-center gap-2 text-xs font-bold ${
                selectedAudit.microstockSafe
                  ? 'bg-[#10b981]/20 border border-[#10b981]/40 text-[#10b981]'
                  : 'bg-[#ef4444]/20 border border-[#ef4444]/40 text-[#ef4444]'
              }`}
            >
              {selectedAudit.microstockSafe ? (
                <ShieldCheck className="w-5 h-5 shrink-0" />
              ) : (
                <ShieldAlert className="w-5 h-5 shrink-0" />
              )}
              <span>{selectedAudit.microstockSafetyText}</span>
            </div>

            {/* Provenance & Creator Deep Analysis Section */}
            <div className="bg-[#0f172a] border border-[#334155] rounded-lg p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-[#334155] pb-2">
                <span className="text-xs font-bold text-[#38bdf8] flex items-center gap-1.5">
                  <FileSearch className="w-4 h-4 text-[#0ea5e9]" /> Hasil Audit Software &amp; Asal-Usul Riil:
                </span>
                <span className={`px-2 py-0.5 rounded border text-[11px] font-bold ${getOriginBadgeStyle(selectedAudit.originCategory)}`}>
                  {selectedAudit.detectedSoftware}
                </span>
              </div>

              {/* Evidence list */}
              <div>
                <span className="text-[10px] font-bold text-[#94a3b8] uppercase tracking-wider block mb-1.5">
                  Bukti Header / Artefak Kode yang Terverifikasi ({selectedAudit.creatorEvidence.length}):
                </span>
                <div className="bg-[#1e293b]/70 border border-[#334155] rounded-lg p-2.5 max-h-40 overflow-y-auto space-y-1.5 font-mono text-xs">
                  {selectedAudit.creatorEvidence.map((ev, i) => (
                    <div
                      key={i}
                      className={`px-2 py-1 rounded text-[11px] ${
                        ev.includes('Vector Magic') || ev.includes('vectormagic')
                          ? 'bg-[#ef4444]/15 text-[#f87171] border border-[#ef4444]/30'
                          : ev.includes('Corel') || ev.includes('CorelDRAW')
                          ? 'bg-[#10b981]/15 text-[#34d399] border border-[#10b981]/30'
                          : ev.includes('Illustrator')
                          ? 'bg-[#0ea5e9]/15 text-[#38bdf8] border border-[#0ea5e9]/30'
                          : 'bg-[#334155]/40 text-[#cbd5e1]'
                      }`}
                    >
                      {ev}
                    </div>
                  ))}
                </div>
              </div>

              {/* In-Modal Spoof Action Controls */}
              <div className="bg-[#1e293b] border border-[#334155] rounded-lg p-3 flex flex-col gap-2">
                <span className="text-xs font-bold text-[#f8fafc] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#0ea5e9]" /> Output Spoof Software untuk File Ini:
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleApplySpoof(selectedAudit, 'Adobe Illustrator')}
                    className={`py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      selectedAudit.originCategory === 'Adobe Illustrator' && !selectedAudit.isVectorMagic
                        ? 'bg-[#0284c7] text-white border-[#38bdf8]'
                        : 'bg-[#0f172a] text-[#94a3b8] hover:text-white border-[#334155]'
                    }`}
                  >
                    Adobe Illustrator
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplySpoof(selectedAudit, 'CorelDRAW')}
                    className={`py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      selectedAudit.originCategory === 'CorelDRAW' && !selectedAudit.isVectorMagic
                        ? 'bg-[#059669] text-white border-[#34d399]'
                        : 'bg-[#0f172a] text-[#94a3b8] hover:text-white border-[#334155]'
                    }`}
                  >
                    CorelDRAW 2024
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplySpoof(selectedAudit, 'Inkscape')}
                    className={`py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      selectedAudit.originCategory === 'Inkscape' && !selectedAudit.isVectorMagic
                        ? 'bg-[#7c3aed] text-white border-[#c084fc]'
                        : 'bg-[#0f172a] text-[#94a3b8] hover:text-white border-[#334155]'
                    }`}
                  >
                    Inkscape 1.3
                  </button>
                </div>
              </div>
            </div>

            {/* Asset Visual Preview (Client-Side Vector/Raster) */}
            {selectedAudit.previewUrl && (
              <div className="flex justify-center p-3 bg-[#0f172a] rounded-lg border border-[#334155]">
                <div
                  className="h-36 w-full flex items-center justify-center rounded p-2"
                  style={{
                    backgroundImage: `
                      linear-gradient(45deg, #1e293b 25%, transparent 25%), 
                      linear-gradient(-45deg, #1e293b 25%, transparent 25%), 
                      linear-gradient(45deg, transparent 75%, #1e293b 75%), 
                      linear-gradient(-45deg, transparent 75%, #1e293b 75%)`,
                    backgroundSize: '12px 12px',
                    backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px',
                  }}
                >
                  <img
                    src={selectedAudit.previewUrl}
                    alt={selectedAudit.filename}
                    className="max-h-32 max-w-full object-contain rounded"
                  />
                </div>
              </div>
            )}

            {/* Standard Dublin Core / XMP Metadata Fields */}
            <div className="bg-[#0f172a] border border-[#334155] rounded-lg p-4 space-y-2.5 text-xs text-[#cbd5e1]">
              <div>
                <span className="text-[#94a3b8] block text-[10px] font-bold uppercase tracking-wider">
                  Judul (Title / Headline):
                </span>
                <p className="font-semibold text-[#f8fafc] mt-0.5">
                  {selectedAudit.metadataDetails.title || (
                    <span className="text-[#64748b] italic">Tidak ditemukan</span>
                  )}
                </p>
              </div>

              <div>
                <span className="text-[#94a3b8] block text-[10px] font-bold uppercase tracking-wider">
                  Deskripsi / Keterangan:
                </span>
                <p className="font-normal text-[#f8fafc] mt-0.5 leading-relaxed">
                  {selectedAudit.metadataDetails.description || (
                    <span className="text-[#64748b] italic">Tidak ditemukan</span>
                  )}
                </p>
              </div>

              <div>
                <span className="text-[#94a3b8] block text-[10px] font-bold uppercase tracking-wider">
                  Penulis / Creator:
                </span>
                <p className="font-semibold text-[#f8fafc] mt-0.5">
                  {selectedAudit.metadataDetails.creator || (
                    <span className="text-[#64748b] italic">Tidak ditemukan</span>
                  )}
                </p>
              </div>

              <div>
                <span className="text-[#94a3b8] block text-[10px] font-bold uppercase tracking-wider">
                  Software Tool (XMP / DSC):
                </span>
                <p className="font-semibold text-[#38bdf8] mt-0.5">
                  {selectedAudit.metadataDetails.software || selectedAudit.detectedSoftware}
                </p>
              </div>

              <div>
                <span className="text-[#94a3b8] block text-[10px] font-bold uppercase tracking-wider mb-1">
                  Kata Kunci / Keywords ({selectedAudit.metadataDetails.keywords.length}):
                </span>
                {selectedAudit.metadataDetails.keywords.length === 0 ? (
                  <p className="text-[#64748b] italic">Tidak ada kata kunci terdaftar</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {selectedAudit.metadataDetails.keywords.map((kw, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 bg-[#1e293b] border border-[#334155] rounded text-[11px] font-medium text-[#38bdf8] flex items-center gap-1"
                      >
                        <Tag className="w-2.5 h-2.5" />
                        {kw}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Modal Actions */}
            <div className="flex items-center justify-between pt-1">
              {selectedAudit.rawContent && (
                <button
                  type="button"
                  onClick={() => {
                    const mime =
                      selectedAudit.extension === 'eps'
                        ? 'application/postscript'
                        : 'image/svg+xml';
                    downloadFile(
                      selectedAudit.rawContent!,
                      selectedAudit.filename,
                      mime
                    );
                  }}
                  className="px-4 py-2 bg-[#10b981] hover:bg-[#059669] text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Unduh File Ini
                </button>
              )}

              <button
                type="button"
                onClick={() => setSelectedAudit(null)}
                className="px-4 py-2 bg-[#334155] hover:bg-[#475569] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer ml-auto"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
