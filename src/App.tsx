import React, { useState } from 'react';
import { Header } from './components/Header';
import { SvgOptimizerTab } from './components/SvgOptimizerTab';
import { EpsToSvgTab } from './components/EpsToSvgTab';
import { EpsOptimizerTab } from './components/EpsOptimizerTab';
import { InspectorTab } from './components/InspectorTab';
import { MetadataGuardianTab } from './components/MetadataGuardianTab';
import { SignatureTarget } from './types';
import {
  Zap,
  Palette,
  Scaling,
  Search,
  ShieldCheck,
  CheckCircle,
} from 'lucide-react';

type ActiveTab = 'svg-optimizer' | 'eps-to-svg' | 'eps-optimizer' | 'inspector' | 'guardian';

export default function App() {
  const [signatureTarget, setSignatureTarget] = useState<SignatureTarget>('Adobe Illustrator');
  const [activeTab, setActiveTab] = useState<ActiveTab>('svg-optimizer');
  const [outputDir, setOutputDir] = useState<FileSystemDirectoryHandle | null>(null);

  const tabs: { id: ActiveTab; label: string; icon: React.ReactNode; badge?: string }[] = [
    {
      id: 'svg-optimizer',
      label: 'SVG OPTIMIZER',
      icon: <Zap className="w-4 h-4" />,
    },
    {
      id: 'eps-to-svg',
      label: 'EPS TO SVG',
      icon: <Palette className="w-4 h-4" />,
    },
    {
      id: 'eps-optimizer',
      label: 'EPS OPTIMIZER',
      icon: <Scaling className="w-4 h-4" />,
    },
    {
      id: 'inspector',
      label: 'FILE INSPECTOR',
      icon: <Search className="w-4 h-4" />,
    },
    {
      id: 'guardian',
      label: 'METADATA GUARDIAN',
      icon: <ShieldCheck className="w-4 h-4" />,
      badge: 'Anti-Terhapus',
    },
  ];

  return (
    <div className="min-h-screen bg-[#0f172a] text-[#f8fafc] flex flex-col font-sans selection:bg-[#0ea5e9] selection:text-white">
      {/* App Header */}
      <Header
        signatureTarget={signatureTarget}
        onSignatureChange={(target) => setSignatureTarget(target)}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#334155] pb-2">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs md:text-sm font-bold transition-all relative cursor-pointer ${
                  isActive
                    ? 'bg-[#0ea5e9] text-white shadow-lg shadow-[#0ea5e9]/20'
                    : 'bg-[#1e293b] text-[#94a3b8] hover:text-[#f8fafc] hover:bg-[#334155]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${
                      isActive ? 'bg-white/20 text-white' : 'bg-[#10b981]/20 text-[#10b981]'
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
          {activeTab === 'svg-optimizer' && (
            <SvgOptimizerTab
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

          {activeTab === 'eps-optimizer' && (
            <EpsOptimizerTab
              signatureTarget={signatureTarget}
              outputDir={outputDir}
              onSelectOutputDir={setOutputDir}
            />
          )}

          {activeTab === 'inspector' && <InspectorTab />}

          {activeTab === 'guardian' && (
            <MetadataGuardianTab signatureTarget={signatureTarget} />
          )}
        </div>
      </main>

      {/* Footer / Standard Microstock compliance reminder */}
      <footer className="w-full bg-[#0b1120] border-t border-[#334155] py-4 px-6 text-center text-xs text-[#64748b]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#94a3b8]">
            <CheckCircle className="w-3.5 h-3.5 text-[#10b981]" />
            <span>
              Jaminan Metadata Dublin Core, XMP, &amp; EPS DSC tetap utuh 100% tanpa kompromi.
            </span>
          </div>
          <p className="text-[11px] text-[#475569]">
            HAMA STUDIO &bull; Standard Microstock 4 MP+ Ready &bull; AI &amp; Trace Detection Built-in
          </p>
        </div>
      </footer>
    </div>
  );
}
