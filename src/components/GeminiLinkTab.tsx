import React, { useEffect, useState } from 'react';
import { ExternalLink, Copy, Check, RotateCcw, Wand2 } from 'lucide-react';

/**
 * Gemini Generate tab — a launcher for Jaket's shared Gemini app.
 *
 * The shared Gemini page runs inside Google's own environment, where the
 * API key is provided automatically, so there is nothing to paste here.
 * Google sites refuse to be framed by other sites, so the address opens
 * in a new browser tab instead of an iframe (which would show blank).
 *
 * The address can be changed in the UI; a custom address is remembered
 * in this browser only (localStorage), so updating the share link does
 * not need a redeploy.
 */

export const DEFAULT_GEMINI_URL = 'https://share.gemini.google/omfS2lzYxuvt';

const STORAGE_KEY = 'hama-gemini-generate-url';

export const GeminiLinkTab: React.FC = () => {
  const [url, setUrl] = useState<string>(DEFAULT_GEMINI_URL);
  const [draft, setDraft] = useState<string>(DEFAULT_GEMINI_URL);
  const [copied, setCopied] = useState(false);
  const [savedNote, setSavedNote] = useState('');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved && /^https?:\/\//i.test(saved)) {
        setUrl(saved);
        setDraft(saved);
      }
    } catch {
      // localStorage unavailable — keep the default address.
    }
  }, []);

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
      window.localStorage.setItem(STORAGE_KEY, trimmed);
      setSavedNote('Alamat disimpan di browser ini.');
    } catch {
      setSavedNote('Alamat dipakai untuk sesi ini saja (browser menolak menyimpan).');
    }
  };

  const resetAddress = () => {
    setUrl(DEFAULT_GEMINI_URL);
    setDraft(DEFAULT_GEMINI_URL);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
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
    <div className="max-w-2xl mx-auto flex flex-col gap-4">
      <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-6 shadow-md flex flex-col items-center text-center gap-4">
        <div className="w-14 h-14 rounded-full bg-[#10b981]/20 flex items-center justify-center text-[#10b981]">
          <Wand2 className="w-7 h-7" />
        </div>
        <div>
          <h3 className="font-bold text-base text-[#f8fafc]">Gemini Generate</h3>
          <p className="text-xs text-[#94a3b8] mt-1 leading-relaxed">
            Buka app Gemini HAMA untuk generate gambar. Di sana API key-nya otomatis dari
            Google, jadi tidak perlu tempel apa-apa — pastikan Chrome-mu sudah login akun
            Google yang biasa kamu pakai.
          </p>
        </div>

        <button
          onClick={openAddress}
          className="w-full sm:w-auto px-6 py-3.5 bg-[#10b981] hover:bg-[#059669] text-white font-bold text-sm rounded-xl shadow-lg shadow-[#10b981]/25 transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <ExternalLink className="w-4 h-4" /> Buka Gemini Generate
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

        <p className="text-[11px] text-[#64748b] leading-relaxed">
          Alamat dibuka di tab browser baru, karena situs Google tidak bisa ditampilkan di
          dalam app ini (akan blank kalau dipaksa).
        </p>
      </div>

      <div className="bg-[#1e293b] border border-[#334155] rounded-xl p-4 shadow-md flex flex-col gap-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
          Ganti Alamat
        </h4>
        <p className="text-[11px] text-[#94a3b8] leading-relaxed">
          Kalau link share Gemini-nya berubah, tempel alamat barunya di sini. Alamat baru
          disimpan di browser ini saja, tidak perlu deploy ulang.
        </p>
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
            Simpan Alamat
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
