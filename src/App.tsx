import React, { useState } from 'react';
import { Header } from './components/Header';
import { EpsToSvgTab } from './components/EpsToSvgTab';
import { EpsOptimizerTab } from './components/EpsOptimizerTab';
import { ImageTracerTab } from './components/ImageTracerTab';
import { BgRemoverTab } from './components/BgRemoverTab';
import { PsdTransparentTab } from './components/PsdTransparentTab';
import { GeminiLinkTab } from './components/GeminiLinkTab';
import { SvgToEpsTab } from './components/SvgToEpsTab';
import { EpsResizeTab } from './components/EpsResizeTab';
import { SvgResizeTab } from './components/SvgResizeTab';
import { SvgOptimizerTab } from './components/SvgOptimizerTab';
import { InspectorTab } from './components/InspectorTab';
import { MetadataGuardianTab } from './components/MetadataGuardianTab';
import { PasswordGate } from './components/PasswordGate';
import { SignatureTarget } from './types';
import {
  Palette,
  Sparkles,
  Scissors,
  RefreshCw,
  Maximize2,
  Scaling,
  Zap,
  Search,
  ShieldCheck,
  CheckCircle,
  Layers,
  Wand2,
} from 'lucide-react';

type ActiveTab =
  | 'eps-optimizer'
  | 'eps-to-svg'
  | 'image-tracer'
  | 'bg-remover'
  | 'psd-transparent'
  | 'gemini-generate'
  | 'svg-to-eps'
  | 'eps-resize'
  | 'svg-resize'
  | 'svg-optimizer'
  | 'inspector'
  | 'guardian';

export default function App() {
  const [signatureTarget, setSignatureTarget] = useState<SignatureTarget>('Adobe Illustrator');
  const [activeTab, setActiveTab] = useState<ActiveTab>('eps-optimizer');
  const [outputDir, setOutputDir] = useState<FileSystemDirectoryHandle | null>(null);
  const [isFullWidth, setIsFullWidth] = useState<boolean>(false);

  const tabs: {
    id: ActiveTab;
    label: string;
    icon: React.ReactNode;
    color: string;
    activeBg: string;
    badge?: string;
  }[] = [
    {
      id: 'eps-optimizer',
      label: 'EPS Optimizer',
      icon: <Sparkles className="w-4 h-4" />,
      color: 'text-[#818cf8]',
      activeBg: 'bg-[#6366f1]',
      badge: 'EPS 10',
    },
    {
      id: 'eps-to-svg',
      label: 'EPS to SVG',
      icon: <Palette className="w-4 h-4" />,
      color: 'text-[#38bdf8]',
      activeBg: 'bg-[#0284c7]',
    },
    {
      id: 'image-tracer',
      label: 'Image Tracer',
      icon: <Sparkles className="w-4 h-4" />,
      color: 'text-[#3A86FF]',
      activeBg: 'bg-[#3A86FF]',
      badge: 'VTracer',
    },
    {
      id: 'bg-remover',
      label: 'BG Remover',
      icon: <Scissors className="w-4 h-4" />,
      color: 'text-[#a855f7]',
      activeBg: 'bg-[#8338EC]',
      badge: 'Deep Scan',
    },
    {
      id: 'psd-transparent',
      label: 'PSD Transparan',
      icon: <Layers className="w-4 h-4" />,
      color: 'text-[#38bdf8]',
      activeBg: 'bg-[#0ea5e9]',
      badge: 'Magnific',
    },
    {
      id: 'gemini-generate',
      label: 'Gemini Generate',
      icon: <Wand2 className="w-4 h-4" />,
      color: 'text-[#10b981]',
      activeBg: 'bg-[#059669]',
      badge: 'Gemini',
    },
    {
      id: 'svg-to-eps',
      label: 'SVG to EPS',
      icon: <RefreshCw className="w-4 h-4" />,
      color: 'text-[#FF006E]',
      activeBg: 'bg-[#FF006E]',
    },
    {
      id: 'eps-resize',
      label: 'EPS Resize',
      icon: <Maximize2 className="w-4 h-4" />,
      color: 'text-[#06D6A0]',
      activeBg: 'bg-[#06D6A0] text-[#0B132B]',
    },
    {
      id: 'svg-resize',
      label: 'SVG Resize',
      icon: <Scaling className="w-4 h-4" />,
      color: 'text-[#F72585]',
      activeBg: 'bg-[#F72585]',
    },
    {
      id: 'svg-optimizer',
      label: 'SVG Optimizer',
      icon: <Zap className="w-4 h-4" />,
      color: 'text-[#fbbf24]',
      activeBg: 'bg-[#d97706]',
    },
    {
      id: 'inspector',
      label: 'Inspector',
      icon: <Search className="w-4 h-4" />,
      color: 'text-[#2dd4bf]',
      activeBg: 'bg-[#0d9488]',
    },
    {
      id: 'guardian',
      label: 'Metadata Guardian',
      icon: <ShieldCheck className="w-4 h-4" />,
      color: 'text-[#4ade80]',
      activeBg: 'bg-[#16a34a]',
      badge: 'Kunci',
    },
  ];

  return (
    <PasswordGate>
    <div className="min-h-screen bg-[#0B132B] text-[#EAF2F8] flex flex-col font-sans selection:bg-[#5BC0BE] selection:text-[#0B132B]">
      {/* App Header */}
      <Header
        signatureTarget={signatureTarget}
        onSignatureChange={(target) => setSignatureTarget(target)}
        isFullWidth={isFullWidth}
        onToggleFullWidth={() => setIsFullWidth(!isFullWidth)}
      />

      {/* Main Content Area */}
      <main
        className={`flex-1 w-full mx-auto px-4 sm:px-6 py-5 flex flex-col gap-5 transition-all duration-200 ${
          isFullWidth ? 'max-w-none px-4 sm:px-8' : 'max-w-7xl'
        }`}
      >
        {/* Navigation Tabs Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-thin border-b border-[#3A506B]/50">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                  isActive
                    ? `${tab.activeBg} text-white shadow-md`
                    : 'bg-[#1C2541] text-[#94a3b8] hover:text-[#EAF2F8] hover:bg-[#3A506B]/50 border border-[#3A506B]/30'
                }`}
              >
                <span className={isActive ? 'text-white' : tab.color}>{tab.icon}</span>
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`text-[9px] px-1.5 py-0.2 rounded font-mono ${
                      isActive ? 'bg-black/20 text-white' : 'bg-[#5BC0BE]/20 text-[#5BC0BE]'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Views */}
        <div className="flex-1">
          {activeTab === 'eps-optimizer' && (
            <EpsOptimizerTab
              signatureTarget={signatureTarget}
              outputDir={outputDir}
              onSelectOutputDir={setOutputDir}
            />
          )}

          {activeTab === 'eps-to-svg' && (
            <EpsToSvgTab
              signatureTarget={signatureTarget}
              outputDir={outputDir}
              onSelectOutputDir={setOutputDir}
            />
          )}

          {activeTab === 'image-tracer' && (
            <ImageTracerTab
              outputDir={outputDir}
              onSelectOutputDir={setOutputDir}
            />
          )}

          {activeTab === 'bg-remover' && (
            <BgRemoverTab
              outputDir={outputDir}
              onSelectOutputDir={setOutputDir}
            />
          )}

          {activeTab === 'psd-transparent' && (
            <PsdTransparentTab
              outputDir={outputDir}
              onSelectOutputDir={setOutputDir}
            />
          )}

          {activeTab === 'gemini-generate' && <GeminiLinkTab />}

          {activeTab === 'svg-to-eps' && (
            <SvgToEpsTab
              signatureTarget={signatureTarget}
              outputDir={outputDir}
              onSelectOutputDir={setOutputDir}
            />
          )}

          {activeTab === 'eps-resize' && (
            <EpsResizeTab
              outputDir={outputDir}
              onSelectOutputDir={setOutputDir}
            />
          )}

          {activeTab === 'svg-resize' && (
            <SvgResizeTab
              outputDir={outputDir}
              onSelectOutputDir={setOutputDir}
            />
          )}

          {activeTab === 'svg-optimizer' && (
            <SvgOptimizerTab
              signatureTarget={signatureTarget}
              outputDir={outputDir}
              onSelectOutputDir={setOutputDir}
            />
          )}

          {activeTab === 'inspector' && (
            <InspectorTab
              signatureTarget={signatureTarget}
              onSignatureChange={setSignatureTarget}
            />
          )}

          {activeTab === 'guardian' && (
            <MetadataGuardianTab signatureTarget={signatureTarget} />
          )}
        </div>
      </main>

      {/* Footer / Standard Microstock compliance reminder */}
      <footer className="w-full bg-[#070D1E] border-t border-[#1C2541] py-3.5 px-4 sm:px-6 text-center text-xs text-[#64748b]">
        <div
          className={`${
            isFullWidth ? 'w-full' : 'max-w-7xl mx-auto'
          } flex flex-col sm:flex-row items-center justify-between gap-2 transition-all duration-200`}
        >
          <div className="flex items-center gap-2 text-[#94a3b8]">
            <CheckCircle className="w-3.5 h-3.5 text-[#5BC0BE]" />
            <span>
              Jaminan Metadata Dublin Core, XMP, &amp; EPS DSC tetap utuh 100% tanpa kompromi.
            </span>
          </div>
          <p className="text-[11px] text-[#475569]">
            HAMA STUDIO &bull; Standard Microstock 4 MP - 256 MP Ready &bull; Client-Side Vercel Ready
          </p>
        </div>
      </footer>
    </div>
    </PasswordGate>
  );
}
