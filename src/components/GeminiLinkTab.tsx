import React, { useEffect, useState } from 'react';
import { ExternalLink, Copy, Check, RotateCcw, Wand2 } from 'lucide-react';

/**
 * Gemini Generate tab — launchers for Jaket's shared Gemini apps.
 *
 * The shared Gemini pages run inside Google's own environment, where the
 * API key is provided automatically, so there is nothing to paste here.
 * Google sites refuse to be framed by other sites, so each address opens
 * in a new browser tab instead of an iframe (which would show blank).
 *
 * Each address can be changed in the UI; a custom address is remembered
 * in this browser only (localStorage), so updating a share link does
 * not need a redeploy.
 */

interface GeminiLink {
  id: string;
  label: string;
  defaultUrl: string;
  storageKey: string;
}

const GEMINI_LINKS: GeminiLink[] = [
  {
    id: 'gemini-1',
    label: 'Gemini Generate 1',
    defaultUrl: 'https://share.gemini.google/omfS2lzYxuvt',
    storageKey: 'hama-gemini-generate-url',
  },
  {
    id: 'gemini-2',
    label: 'Gemini Generate 2',
    defaultUrl: 'https://share.gemini.google/5We5fNAQsljj',
    storageKey: 'hama-gemini-generate-url-2',
  },
  {
    id: 'gemini-3',
    label: 'Gemini Generate 3',
    defaultUrl: 'https://share.gemini.google/aMybogxHiPtN',
    storageKey: 'hama-gemini-generate-url-3',
  },
];

const GeminiLinkCard: React.FC<{ link: GeminiLink }> = ({ link }) => {
  const [url, setUrl] = useState<string>(link.defaultUrl);
  const [draft, setDraft] = useState<string>(link.defaultUrl);
  const [copied, setCopied] = useState(false);
  const [savedNote, setSavedNote] = useState('');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(link.storageKey);
      if (saved && /^https?:\/\//i.test(saved)) {
        setUrl(saved);
        setDraft(saved);
      }
    } catch {
      // localStorage unavailable — keep the default address.
    }
  }, [link.storageKey]);

  const openAddress = () => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const saveAddress = () => {
    const trimmed = draft.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      setSavedNote('Alamat harus diawali https://');
      return;
    }
    setUrl(trimmed);
    try {
      window.localStorage.setItem(link.storageKey, trimmed);
      setSavedNote('Alamat disimpan di browser ini.');
    } catch {
      setSavedNote('Alamat dipakai untuk sesi ini saja (browser menolak menyimpan).');
    }
  };

  const resetAddress = () => {
    setUrl(link.defaultUrl);
    setDraft(link.defaultUrl);
    try {
      window.localStorage.removeItem(link.storageKey);
    } catch {
      // ignore
    }
    setSavedNote('Alamat dikembalikan ke bawaan.');
  };

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setSavedNote('Gagal menyalin alamat.');
    }
  };

  return (
    <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-5 shadow-md flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-[#10b981]/20 flex items-center justify-center text-[#10b981] shrink-0">
          <Wand2 className="w-5 h-5" />
        </div>
        <h3 className="font-bold text-sm text-[#f8fafc]">{link.label}</h3>
      </div>

      <button
        onClick={openAddress}
        className="w-full px-6 py-3.5 bg-[#10b981] hover:bg-[#059669] text-white font-bold text-sm rounded-xl shadow-lg shadow-[#10b981]/25 transition-colors flex items-center justify-center gap-2 cursor-pointer"
      >
        <ExternalLink className="w-4 h-4" /> Buka {link.label}
      </button>

      <div className="flex items-center gap-2 w-full bg-[#0f172a] border border-[#334155] rounded-lg px-3 py-2">
        <span className="flex-1 text-left text-[11px] font-mono text-[#94a3b8] truncate">
          {url}
        </span>
        <button
          onClick={copyAddress}
          className="shrink-0 flex items-center gap-1 text-[11px] font-bold text-[#38bdf8] hover:text-white transition-colors cursor-pointer"
          title="Salin alamat"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Tersalin' : 'Salin'}
        </button>
      </div>

      <div className="flex flex-col gap-2 border-t border-[#334155] pt-3">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#cbd5e1]">
          Ganti Alamat
        </span>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="https://share.gemini.google/..."
            className="flex-1 bg-[#0f172a] border border-[#334155] rounded-lg text-xs p-2.5 text-[#f8fafc] outline-none focus:border-[#10b981] font-mono placeholder-[#475569]"
          />
          <button
            onClick={saveAddress}
            className="px-4 py-2.5 bg-[#0ea5e9] hover:bg-[#0284c7] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
          >
            Simpan
          </button>
          <button
            onClick={resetAddress}
            className="px-4 py-2.5 bg-[#334155] hover:bg-[#475569] text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Bawaan
          </button>
        </div>
        {savedNote && <p className="text-[11px] text-[#10b981]">{savedNote}</p>}
      </div>
    </div>
  );
};

export const GeminiLinkTab: React.FC = () => {
  return (
    <div className="max-w-6xl mx-auto flex flex-col gap-4">
      <div className="text-center flex flex-col gap-1">
        <h3 className="font-bold text-base text-[#f8fafc]">Gemini Generate</h3>
        <p className="text-xs text-[#94a3b8] leading-relaxed max-w-2xl mx-auto">
          Buka app Gemini HAMA untuk generate gambar. Di sana API key-nya otomatis dari
          Google, jadi tidak perlu tempel apa-apa — pastikan Chrome-mu sudah login akun
          Google yang biasa kamu pakai. Alamat dibuka di tab browser baru, karena situs
          Google tidak bisa ditampilkan di dalam app ini (akan blank kalau dipaksa).
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {GEMINI_LINKS.map((link) => (
          <GeminiLinkCard key={link.id} link={link} />
        ))}
      </div>

      <p className="text-[11px] text-[#64748b] text-center leading-relaxed">
        Kalau link share Gemini-nya berubah, ganti alamatnya di kartu masing-masing.
        Alamat baru disimpan di browser ini saja, tidak perlu deploy ulang.
      </p>
    </div>
  );
};
