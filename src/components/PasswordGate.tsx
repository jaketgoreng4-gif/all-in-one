import React, { useEffect, useState } from 'react';
import { Lock, Eye, EyeOff, ShieldCheck } from 'lucide-react';

const STORAGE_KEY = 'hama-studio-unlocked';

// Password diambil dari environment variable saat build di Vercel:
// VITE_APP_PASSWORD
// Jangan pakai password yang sama dengan akun penting lainnya —
// ini kunci kasual di sisi client, passwordnya ikut terbungkus
// di file hasil build dan bisa dilihat orang yang memeriksa bundle.
const CONFIGURED_PASSWORD = (import.meta.env.VITE_APP_PASSWORD as string | undefined)?.trim();

export const PasswordGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);

  useEffect(() => {
    if (!unlocked) {
      document.title = 'HAMA STUDIO — Terkunci';
    }
  }, [unlocked]);

  if (unlocked) {
    return <>{children}</>;
  }

  // Kalau password belum diatur di Vercel, jangan biarkan app terbuka diam-diam.
  if (!CONFIGURED_PASSWORD) {
    return (
      <div className="min-h-screen bg-[#0B132B] text-[#EAF2F8] flex items-center justify-center px-4 font-sans">
        <div className="w-full max-w-md bg-[#1C2541] border border-[#3A506B]/50 rounded-2xl p-8 text-center shadow-2xl">
          <div className="mx-auto w-14 h-14 rounded-full bg-[#0ea5e9]/15 border border-[#0ea5e9]/40 flex items-center justify-center">
            <Lock className="w-6 h-6 text-[#0ea5e9]" />
          </div>
          <h1 className="mt-5 text-xl font-black tracking-widest text-[#0ea5e9] font-mono">HAMA STUDIO</h1>
          <p className="mt-3 text-sm text-[#94a3b8] leading-relaxed">
            Akses terkunci, tapi password belum diatur.
          </p>
          <p className="mt-2 text-xs text-[#64748b] leading-relaxed">
            Atur environment variable <code className="px-1.5 py-0.5 rounded bg-black/30 text-[#5BC0BE] font-mono">VITE_APP_PASSWORD</code> di
            Vercel (Settings → Environment Variables, Production), lalu redeploy.
          </p>
        </div>
      </div>
    );
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password === CONFIGURED_PASSWORD) {
      try {
        sessionStorage.setItem(STORAGE_KEY, '1');
      } catch {
        // sessionStorage tidak tersedia (mode privat, dsb) — tetap lanjut di sesi ini
      }
      setError('');
      setUnlocked(true);
    } else {
      setError('Password salah. Coba lagi.');
      setShake(true);
      window.setTimeout(() => setShake(false), 400);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B132B] text-[#EAF2F8] flex items-center justify-center px-4 font-sans">
      <div
        className={`w-full max-w-md bg-[#1C2541] border border-[#3A506B]/50 rounded-2xl p-8 shadow-2xl ${
          shake ? 'animate-[shake_0.4s_ease-in-out]' : ''
        }`}
      >
        <style>{`@keyframes shake { 0%,100% { transform: translateX(0); } 25% { transform: translateX(-6px); } 75% { transform: translateX(6px); } }`}</style>
        <div className="mx-auto w-14 h-14 rounded-full bg-[#0ea5e9]/15 border border-[#0ea5e9]/40 flex items-center justify-center">
          <Lock className="w-6 h-6 text-[#0ea5e9]" />
        </div>
        <h1 className="mt-5 text-center text-2xl font-black tracking-widest text-[#0ea5e9] font-mono">
          HAMA STUDIO
        </h1>
        <p className="mt-1 text-center text-[11px] md:text-xs font-semibold tracking-wider text-[#94a3b8]">
          VECTOR &amp; IMAGE ASSET INSPECTOR &amp; OPTIMIZER PRO
        </p>
        <p className="mt-4 text-center text-sm text-[#94a3b8]">
          Area ini terkunci. Masukkan password untuk melanjutkan.
        </p>

        <form onSubmit={submit} className="mt-6 flex flex-col gap-3">
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError('');
              }}
              placeholder="Password"
              autoFocus
              autoComplete="current-password"
              className="w-full bg-[#0f172a] border border-[#334155] rounded-lg px-4 py-3 pr-11 text-sm text-[#f8fafc] placeholder:text-[#64748b] outline-none focus:border-[#0ea5e9] transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94a3b8] hover:text-[#f8fafc] cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {error && (
            <p className="text-xs font-semibold text-[#f87171] text-center">{error}</p>
          )}

          <button
            type="submit"
            className="w-full bg-[#0284c7] hover:bg-[#0ea5e9] text-white text-sm font-bold py-3 rounded-lg transition-colors cursor-pointer shadow-md"
          >
            Buka HAMA STUDIO
          </button>
        </form>

        <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-[#475569]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#5BC0BE]" />
          Sesi ini saja — tutup tab, dan password diminta lagi.
        </p>
      </div>
    </div>
  );
};
