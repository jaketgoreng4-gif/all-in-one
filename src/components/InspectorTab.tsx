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
} from 'lucide-react';
import { FileAuditInfo } from '../types';
import { auditFile } from '../utils/auditEngine';
import {
  SAMPLE_SVG_WITH_METADATA,
  SAMPLE_SVG_VM_UNOPTIMIZED,
  SAMPLE_EPS_POSTSCRIPT,
} from '../utils/sampleData';

export const InspectorTab: React.FC = () => {
  const [auditList, setAuditList] = useState<FileAuditInfo[]>([]);
  const [isAuditing, setIsAuditing] = useState(false);
  const [selectedAudit, setSelectedAudit] = useState<FileAuditInfo | null>(null);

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

  const loadSamples = async () => {
    setIsAuditing(true);
    const f1 = new File([SAMPLE_SVG_WITH_METADATA], 'mandala_full_metadata.svg', {
      type: 'image/svg+xml',
    });
    const f2 = new File([SAMPLE_SVG_VM_UNOPTIMIZED], 'icon_vector_magic_traced.svg', {
      type: 'image/svg+xml',
    });
    const f3 = new File([SAMPLE_EPS_POSTSCRIPT], 'sample_badge.eps', {
      type: 'application/postscript',
    });

    const [a1, a2, a3] = await Promise.all([auditFile(f1), auditFile(f2), auditFile(f3)]);
    setAuditList((prev) => [...prev, a1, a2, a3]);
    setIsAuditing(false);
  };

  const clearAll = () => {
    setAuditList([]);
    setSelectedAudit(null);
  };

  return (
    <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT COLUMN: Uploader & Summary */}
      <div className="lg:col-span-4 flex flex-col gap-5">
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-5 shadow-md flex flex-col gap-4">
          <div>
            <h3 className="text-base font-bold text-[#0ea5e9] flex items-center gap-2">
              <FileSearch className="w-5 h-5" /> INSPEKSI FILE ASSET & GAMBAR
            </h3>
            <p className="text-xs text-[#94a3b8] mt-2 leading-relaxed">
              Memeriksa rincian data murni dari file secara detail:
            </p>
            <ul className="text-xs text-[#cbd5e1] space-y-1.5 mt-2 ml-1">
              <li className="flex items-center gap-1.5">
                <span className="text-[#0ea5e9]">•</span> Dimensi piksel & megapixel riil
              </li>
              <li className="flex items-center gap-1.5">
                <span className="text-[#0ea5e9]">•</span> Deteksi metadata (EXIF / IPTC / XMP)
              </li>
              <li className="flex items-center gap-1.5">
                <span className="text-[#0ea5e9]">•</span> Transparansi kanvas latar belakang
              </li>
              <li className="flex items-center gap-1.5">
                <span className="text-[#0ea5e9]">•</span> Identitas software pembuat (Creator)
              </li>
              <li className="flex items-center gap-1.5">
                <span className="text-[#0ea5e9]">•</span> Deteksi trace Vector Magic & AI Generator
              </li>
            </ul>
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
              TARIK & LEPAS (DROP) FILE DI SINI
            </p>
            <p className="text-[11px] text-[#94a3b8]">
              SVG, EPS, JPG, PNG, WEBP, BMP
            </p>
          </div>

          <button
            type="button"
            onClick={loadSamples}
            disabled={isAuditing}
            className="w-full py-2 bg-[#334155] hover:bg-[#475569] text-xs font-bold text-[#38bdf8] rounded-lg transition-colors flex items-center justify-center gap-2"
          >
            <Sparkles className="w-3.5 h-3.5" /> Muat Contoh Berbagai Kasus Metadata
          </button>

          <div className="border-t border-[#334155] pt-3 flex items-center justify-between">
            <span className="text-xs font-bold text-[#f8fafc]">
              Total File: {auditList.length} Terdaftar
            </span>
            {auditList.length > 0 && (
              <button
                onClick={clearAll}
                className="text-xs text-[#ef4444] hover:underline flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Bersihkan
              </button>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: Review Cards Grid */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-5 shadow-md flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-[#334155] pb-3">
            <h3 className="text-sm font-bold text-[#0ea5e9]">
              REVIEW RINCIAN ASSET (VEKTOR & GAMBAR) - {auditList.length} File
            </h3>
          </div>

          {auditList.length === 0 ? (
            <div className="h-80 flex flex-col items-center justify-center text-center p-6 border border-dashed border-[#334155] rounded-lg">
              <FileSearch className="w-12 h-12 text-[#475569] mb-3" />
              <p className="text-sm font-bold text-[#f8fafc]">Belum Ada File Diinspeksi</p>
              <p className="text-xs text-[#94a3b8] max-w-sm mt-1">
                Tarik file SVG, EPS, atau gambar ke kotak sebelah kiri, atau klik &quot;Muat Contoh
                Berbagai Kasus Metadata&quot; untuk langsung melihat auditnya.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[640px] overflow-y-auto pr-1">
              {auditList.map((item, idx) => (
                <div
                  key={idx}
                  className="bg-[#0f172a] border border-[#334155] rounded-xl p-3.5 flex flex-col gap-3 shadow-md hover:border-[#0ea5e9] transition-all"
                >
                  {/* Card Header */}
                  <div className="flex items-center justify-between border-b border-[#334155]/60 pb-2">
                    <span className="font-bold text-xs text-[#f8fafc] truncate max-w-[200px]" title={item.filename}>
                      {item.filename}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#1e293b] text-[#0ea5e9] font-mono text-[11px] font-bold border border-[#334155]">
                      {item.extension.toUpperCase()}
                    </span>
                  </div>

                  {/* Body: Preview + Info */}
                  <div className="flex gap-3 items-center">
                    {/* Thumbnail with checkerboard */}
                    <div
                      className="w-24 h-24 rounded border border-[#334155] flex-shrink-0 flex items-center justify-center overflow-hidden p-1 relative"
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
                      <div className="flex items-center justify-between">
                        <span className="text-[#94a3b8]">Ukuran:</span>
                        <span className="font-mono text-[#f8fafc] font-semibold">
                          {item.width}x{item.height} ({item.megapixels} MP)
                        </span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-[#94a3b8]">Status:</span>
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

                      <div className="flex items-center justify-between">
                        <span className="text-[#94a3b8]">BG:</span>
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

                      <div className="flex items-center justify-between">
                        <span className="text-[#94a3b8]">Creator:</span>
                        <span
                          className={`font-semibold truncate max-w-[130px] ${
                            item.isVectorMagic ? 'text-[#ef4444] font-bold' : 'text-[#0ea5e9]'
                          }`}
                        >
                          {item.creator}
                        </span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-[#94a3b8]">Source:</span>
                        <span
                          className={`font-bold truncate max-w-[140px] ${
                            item.isFlaggedAiOrTrace ? 'text-[#ef4444]' : 'text-[#10b981]'
                          }`}
                          title={item.sourceAuditText}
                        >
                          {item.sourceAuditText}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Detail Metadata Button */}
                  <button
                    onClick={() => setSelectedAudit(item)}
                    className="w-full py-1.5 bg-[#1e293b] hover:bg-[#334155] border border-[#334155] text-xs font-semibold text-[#f8fafc] rounded-lg transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Info className="w-3.5 h-3.5 text-[#0ea5e9]" /> Lihat Detail Metadata & Tag
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal for detailed metadata inspection */}
      {selectedAudit && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#1e293b] border border-[#334155] rounded-xl max-w-xl w-full p-6 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-[#334155] pb-3">
              <div className="flex items-center gap-2">
                <Info className="w-5 h-5 text-[#0ea5e9]" />
                <h3 className="text-base font-bold text-[#f8fafc] truncate max-w-xs">
                  {selectedAudit.filename}
                </h3>
              </div>
              <button
                onClick={() => setSelectedAudit(null)}
                className="text-[#94a3b8] hover:text-white font-bold"
              >
                ✕ Tutup
              </button>
            </div>

            {/* Status Banner */}
            <div
              className={`p-3 rounded-lg flex items-center gap-2 text-xs font-bold ${
                selectedAudit.metadataStatus.includes('SUDAH')
                  ? 'bg-[#10b981]/20 border border-[#10b981]/40 text-[#10b981]'
                  : 'bg-[#ef4444]/20 border border-[#ef4444]/40 text-[#ef4444]'
              }`}
            >
              {selectedAudit.metadataStatus.includes('SUDAH') ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <ShieldAlert className="w-5 h-5" />
              )}
              <span>{selectedAudit.metadataStatus} - Rincian Data Lengkap</span>
            </div>

            {/* Asset Visual Preview (Client-Side Vector/Raster) */}
            {selectedAudit.previewUrl && (
              <div className="flex justify-center p-3 bg-[#0f172a] rounded-lg border border-[#334155]">
                <div
                  className="h-40 w-full flex items-center justify-center rounded p-2"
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
                    className="max-h-36 max-w-full object-contain rounded"
                  />
                </div>
              </div>
            )}

            {/* Metadata Fields */}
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
                  Hak Cipta / Rights:
                </span>
                <p className="font-semibold text-[#f8fafc] mt-0.5">
                  {selectedAudit.metadataDetails.rights || (
                    <span className="text-[#64748b] italic">Tidak ditemukan</span>
                  )}
                </p>
              </div>

              <div>
                <span className="text-[#94a3b8] block text-[10px] font-bold uppercase tracking-wider mb-1">
                  Kata Kunci / Keywords ({selectedAudit.metadataDetails.keywords.length}):
                </span>
                {selectedAudit.metadataDetails.keywords.length === 0 ? (
                  <p className="text-[#64748b] italic">Tidak ada kata kunci terdaftar</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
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

            <div className="flex justify-end pt-1">
              <button
                onClick={() => setSelectedAudit(null)}
                className="px-4 py-2 bg-[#0ea5e9] hover:bg-[#0284c7] text-white text-xs font-bold rounded-lg transition-colors"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
