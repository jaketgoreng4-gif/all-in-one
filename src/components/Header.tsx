import React from 'react';
import { ShieldCheck, Sparkles, Maximize2, Minimize2 } from 'lucide-react';
import { SignatureTarget } from '../types';

interface HeaderProps {
  signatureTarget: SignatureTarget;
  onSignatureChange: (target: SignatureTarget) => void;
  isFullWidth: boolean;
  onToggleFullWidth: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  signatureTarget,
  onSignatureChange,
  isFullWidth,
  onToggleFullWidth,
}) => {
  return (
    <header className="w-full bg-[#0f172a] border-b border-[#334155] py-3.5 px-4 sm:px-6 select-none">
      <div
        className={`${
          isFullWidth ? 'w-full' : 'max-w-7xl mx-auto'
        } flex flex-col md:flex-row items-center justify-between gap-3 transition-all duration-200`}
      >
        {/* Brand Title */}
        <div className="flex flex-col items-center md:items-start text-center md:text-left">
          <div className="flex items-center gap-3">
            <h1 className="text-3xl md:text-4xl font-black tracking-widest text-[#0ea5e9] font-mono drop-shadow-[0_2px_10px_rgba(14,165,233,0.3)]">
              H A M A
            </h1>
            <span className="px-2.5 py-1 text-xs font-bold rounded bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/40 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" /> METADATA SAFE
            </span>
          </div>
          <p className="text-[11px] md:text-xs font-semibold tracking-wider text-[#94a3b8] mt-0.5">
            STUDIO VECTOR &amp; IMAGE ASSET INSPECTOR &amp; OPTIMIZER PRO
          </p>
        </div>

        {/* Spoof Signature & Metadata Protection Badge & Screen Controls */}
        <div className="flex flex-wrap items-center justify-center md:justify-end gap-2.5">
          {/* Sesuai Layar / Fullscreen Mode Toggle */}
          <button
            type="button"
            onClick={onToggleFullWidth}
            className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-2 transition-all cursor-pointer shadow-sm ${
              isFullWidth
                ? 'bg-[#0284c7] text-white border-[#38bdf8] shadow-[0_0_12px_rgba(14,165,233,0.4)]'
                : 'bg-[#1e293b] text-[#94a3b8] hover:text-[#f8fafc] border-[#334155] hover:border-[#0ea5e9]'
            }`}
            title={isFullWidth ? 'Beralih ke Tampilan Boxed Standar' : 'Beralih ke Tampilan Penuh / Sesuai Layar'}
          >
            {isFullWidth ? (
              <Minimize2 className="w-3.5 h-3.5 text-white" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 text-[#38bdf8]" />
            )}
            <span>{isFullWidth ? 'Layar Penuh (Aktif)' : 'Sesuai Layar'}</span>
          </button>

          <div className="bg-[#1e293b] border border-[#334155] rounded-lg px-3 py-1.5 flex items-center gap-2 shadow-sm">
            <Sparkles className="w-4 h-4 text-[#0ea5e9]" />
            <label htmlFor="signature-select" className="text-xs font-semibold text-[#f8fafc] whitespace-nowrap">
              Output Spoof:
            </label>
            <select
              id="signature-select"
              value={signatureTarget}
              onChange={(e) => onSignatureChange(e.target.value as SignatureTarget)}
              className="bg-[#0f172a] text-[#f8fafc] text-xs font-bold border border-[#334155] rounded px-2 py-0.5 outline-none focus:border-[#0ea5e9] cursor-pointer transition-colors"
            >
              <option value="Adobe Illustrator">Adobe Illustrator (28.0)</option>
              <option value="Inkscape">Inkscape (1.3.2)</option>
              <option value="CorelDRAW">CorelDRAW (2024)</option>
            </select>
          </div>

          <div className="bg-[#1e293b] border border-[#10b981]/30 rounded-lg px-3 py-1.5 flex items-center gap-2 text-xs font-medium text-[#10b981]">
            <span className="w-2 h-2 rounded-full bg-[#10b981] animate-pulse" />
            <span className="hidden sm:inline">Anti-Strip Metadata Engine Active</span>
            <span className="sm:hidden">Active</span>
          </div>
        </div>
      </div>
    </header>
  );
};
