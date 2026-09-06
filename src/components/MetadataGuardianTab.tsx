import React, { useState } from 'react';
import {
  ShieldCheck,
  Sparkles,
  Download,
  Upload,
  Plus,
  Tag,
  CheckCircle2,
  FileCheck,
  FileText,
  Lock,
} from 'lucide-react';
import { SignatureTarget } from '../types';
import { extractMetadataFromText, injectOrUpdateMetadataInSvg, injectSignatureInSvg } from '../utils/metadataEngine';
import { downloadFile } from '../utils/exporter';
import { SAMPLE_SVG_WITH_METADATA } from '../utils/sampleData';

interface MetadataGuardianTabProps {
  signatureTarget: SignatureTarget;
}

export const MetadataGuardianTab: React.FC<MetadataGuardianTabProps> = ({ signatureTarget }) => {
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [svgContent, setSvgContent] = useState<string>('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [keywordsText, setKeywordsText] = useState('');
  const [creator, setCreator] = useState('HAMA Studio Creator');
  const [rights, setRights] = useState('All Rights Reserved - Commercial Stock License');
  const [injectedResult, setInjectedResult] = useState<string | null>(null);
  const [verificationPassed, setVerificationPassed] = useState(false);

  const handleFileLoad = async (file: File) => {
    setCurrentFile(file);
    const text = await file.text();
    setSvgContent(text);

    // Extract existing metadata if present
    const meta = extractMetadataFromText(text, 'svg');
    if (meta.title) setTitle(meta.title);
    if (meta.description) setDescription(meta.description);
    if (meta.keywords.length > 0) setKeywordsText(meta.keywords.join(', '));
    if (meta.creator) setCreator(meta.creator);
    if (meta.rights) setRights(meta.rights);

    setInjectedResult(null);
    setVerificationPassed(false);
  };

  const loadSample = () => {
    const f = new File([SAMPLE_SVG_WITH_METADATA], 'mandala_guardian_test.svg', {
      type: 'image/svg+xml',
    });
    handleFileLoad(f);
  };

  const handleSaveAndInject = () => {
    if (!svgContent) return;

    const keywords = keywordsText
      .split(/[,;\n]+/)
      .map((k) => k.trim())
      .filter(Boolean);

    // Inject metadata into SVG
    let updated = injectOrUpdateMetadataInSvg(svgContent, {
      title,
      description,
      keywords,
      creator,
      rights,
    });

    // Also inject signature
    updated = injectSignatureInSvg(updated, signatureTarget);

    // Verify metadata was injected and is intact
    const verifyMeta = extractMetadataFromText(updated, 'svg');
    const isValid = verifyMeta.hasMetadata && verifyMeta.keywords.length >= 1;

    setInjectedResult(updated);
    setVerificationPassed(isValid);
  };

  const handleDownload = () => {
    if (!injectedResult) return;
    const name = currentFile?.name || 'metadata_protected.svg';
    downloadFile(injectedResult, name, 'image/svg+xml');
  };

  return (
    <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Editor */}
      <div className="lg:col-span-7 flex flex-col gap-5">
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-6 shadow-md flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-[#334155] pb-3">
            <div>
              <h3 className="text-base font-bold text-[#10b981] flex items-center gap-2">
                <ShieldCheck className="w-5 h-5" /> GUARDIAN: JAMINAN METADATA ANTI-TERHAPUS
              </h3>
              <p className="text-xs text-[#94a3b8] mt-1">
                Kunci, pertahankan, atau suntikkan metadata Dublin Core & XMP permanen agar tidak
                hilang saat diunggah ke Microstock (Shutterstock, Adobe Stock, Freepik).
              </p>
            </div>
            <button
              onClick={loadSample}
              className="px-3 py-1.5 bg-[#334155] hover:bg-[#475569] text-xs font-bold text-[#38bdf8] rounded-lg transition-colors flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" /> Muat Sampel
            </button>
          </div>

          {/* Upload banner if no file */}
          {!currentFile ? (
            <div
              className="border-2 border-dashed border-[#334155] hover:border-[#10b981] bg-[#0f172a] rounded-xl p-8 text-center cursor-pointer flex flex-col items-center justify-center gap-2"
              onClick={() => {
                const el = document.getElementById('guardian-input') as HTMLInputElement;
                if (el) el.click();
              }}
            >
              <input
                id="guardian-input"
                type="file"
                accept=".svg"
                className="hidden"
                onChange={(e) => e.target.files && handleFileLoad(e.target.files[0])}
              />
              <Upload className="w-8 h-8 text-[#10b981]" />
              <p className="text-sm font-bold text-[#f8fafc]">
                Pilih File SVG untuk Diperiksa / Disuntik Metadata
              </p>
              <p className="text-xs text-[#94a3b8]">
                Bekerja langsung pada struktur XML SVG tanpa server pihak ketiga
              </p>
            </div>
          ) : (
            <div className="flex items-center justify-between bg-[#0f172a] p-3 rounded-lg border border-[#334155]">
              <div className="flex items-center gap-2 text-xs">
                <FileText className="w-4 h-4 text-[#0ea5e9]" />
                <span className="font-mono text-[#f8fafc] font-bold">{currentFile.name}</span>
                <span className="text-[#94a3b8]">
                  ({(currentFile.size / 1024).toFixed(1)} KB)
                </span>
              </div>
              <button
                onClick={() => {
                  const el = document.getElementById('guardian-input') as HTMLInputElement;
                  if (el) el.click();
                }}
                className="text-xs text-[#0ea5e9] hover:underline"
              >
                Ganti File
              </button>
            </div>
          )}

          {/* Form Fields */}
          <div className="flex flex-col gap-3.5 text-xs text-[#f8fafc]">
            <div>
              <label className="block text-[#94a3b8] font-bold uppercase tracking-wider mb-1">
                Judul Vektor (Title / dc:title):
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Golden Sunset Geometric Mandala Vector..."
                className="w-full bg-[#0f172a] border border-[#334155] rounded-lg px-3 py-2 text-xs text-[#f8fafc] outline-none focus:border-[#10b981]"
              />
            </div>

            <div>
              <label className="block text-[#94a3b8] font-bold uppercase tracking-wider mb-1">
                Deskripsi (Description / dc:description):
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Deskripsi singkat konten ilustrasi vektor..."
                className="w-full bg-[#0f172a] border border-[#334155] rounded-lg px-3 py-2 text-xs text-[#f8fafc] outline-none focus:border-[#10b981]"
              />
            </div>

            <div>
              <label className="block text-[#94a3b8] font-bold uppercase tracking-wider mb-1">
                Kata Kunci / Tags (Pisahkan dengan koma):
              </label>
              <textarea
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                rows={3}
                placeholder="mandala, vector, golden, sunset, icon, abstract, geometry, logo..."
                className="w-full bg-[#0f172a] border border-[#334155] rounded-lg px-3 py-2 text-xs text-[#f8fafc] outline-none focus:border-[#10b981]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[#94a3b8] font-bold uppercase tracking-wider mb-1">
                  Nama Pembuat (Creator):
                </label>
                <input
                  type="text"
                  value={creator}
                  onChange={(e) => setCreator(e.target.value)}
                  className="w-full bg-[#0f172a] border border-[#334155] rounded-lg px-3 py-2 text-xs text-[#f8fafc] outline-none focus:border-[#10b981]"
                />
              </div>

              <div>
                <label className="block text-[#94a3b8] font-bold uppercase tracking-wider mb-1">
                  Hak Cipta (Rights / License):
                </label>
                <input
                  type="text"
                  value={rights}
                  onChange={(e) => setRights(e.target.value)}
                  className="w-full bg-[#0f172a] border border-[#334155] rounded-lg px-3 py-2 text-xs text-[#f8fafc] outline-none focus:border-[#10b981]"
                />
              </div>
            </div>

            <button
              onClick={handleSaveAndInject}
              disabled={!svgContent}
              className={`w-full py-3.5 mt-2 rounded-lg text-sm font-bold flex items-center justify-center gap-2 shadow-lg transition-all ${
                !svgContent
                  ? 'bg-[#334155] text-[#94a3b8] cursor-not-allowed'
                  : 'bg-[#10b981] hover:bg-[#059669] text-white cursor-pointer active:scale-[0.99]'
              }`}
            >
              <Lock className="w-4 h-4" /> KUNCI & SUNTIK METADATA PERMANEN
            </button>
          </div>
        </div>
      </div>

      {/* Right Column: Verification & Output */}
      <div className="lg:col-span-5 flex flex-col gap-5">
        <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-6 shadow-md flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-[#334155] pb-3">
            <h3 className="text-sm font-bold text-[#0ea5e9]">STATUS VERIFIKASI METADATA</h3>
          </div>

          {injectedResult ? (
            <div className="flex flex-col gap-4">
              <div
                className={`p-4 rounded-xl flex items-center gap-3 border ${
                  verificationPassed
                    ? 'bg-[#10b981]/15 border-[#10b981]/50 text-[#10b981]'
                    : 'bg-[#ef4444]/15 border-[#ef4444]/50 text-[#ef4444]'
                }`}
              >
                {verificationPassed ? (
                  <CheckCircle2 className="w-6 h-6 flex-shrink-0" />
                ) : (
                  <ShieldCheck className="w-6 h-6 flex-shrink-0" />
                )}
                <div>
                  <p className="text-sm font-bold">
                    {verificationPassed ? 'SUDAH METADATA & TERVERIFIKASI ✅' : 'BELUM METADATA ❌'}
                  </p>
                  <p className="text-xs text-[#cbd5e1] mt-0.5">
                    Metadata Dublin Core, XMP, &amp; Creator Signature telah disematkan di dalam file.
                  </p>
                </div>
              </div>

              {/* Tag preview */}
              <div>
                <span className="text-xs text-[#94a3b8] font-bold block mb-1.5">
                  Kata Kunci Tersimpan:
                </span>
                <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2 bg-[#0f172a] rounded-lg border border-[#334155]">
                  {keywordsText
                    .split(/[,;\n]+/)
                    .map((k) => k.trim())
                    .filter(Boolean)
                    .map((kw, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 bg-[#1e293b] border border-[#334155] rounded text-[11px] font-medium text-[#38bdf8] flex items-center gap-1"
                      >
                        <Tag className="w-2.5 h-2.5" />
                        {kw}
                      </span>
                    ))}
                </div>
              </div>

              <button
                onClick={handleDownload}
                className="w-full py-3 bg-[#0ea5e9] hover:bg-[#0284c7] text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-2 shadow"
              >
                <Download className="w-4 h-4" /> Unduh SVG Ber-Metadata Utuh
              </button>
            </div>
          ) : (
            <div className="h-72 flex flex-col items-center justify-center text-center p-6 border border-dashed border-[#334155] rounded-lg">
              <FileCheck className="w-12 h-12 text-[#475569] mb-3" />
              <p className="text-sm font-bold text-[#f8fafc]">Belum Disuntik</p>
              <p className="text-xs text-[#94a3b8] max-w-xs mt-1">
                Isi judul, deskripsi, dan kata kunci di formulir sebelah kiri, lalu klik &quot;Kunci &amp;
                Suntik Metadata Permanen&quot;.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
