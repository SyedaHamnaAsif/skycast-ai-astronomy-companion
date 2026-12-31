import { useEffect, useState } from 'react';
import { Orbit, Sparkles } from 'lucide-react';
import type { UserPreferences } from '../types/skycast';
import { Sky3DView } from './Sky3DView';
import { SolarSystemView } from './SolarSystemView';

export type Space3DMode = 'sky' | 'solar-system';

interface Space3DViewProps {
  prefs: UserPreferences;
  initialMode?: Space3DMode;
  initialFocusId?: string | null;
  onConsumeInitialFocus?: () => void;
  onAskAssistant: (prompt: string) => void;
}

export function Space3DView({
  prefs,
  initialMode = 'sky',
  initialFocusId = null,
  onConsumeInitialFocus,
  onAskAssistant,
}: Space3DViewProps) {
  const [mode, setMode] = useState<Space3DMode>(initialMode);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  return (
    <div className="w-full min-h-[calc(100vh-64px)] bg-[#04060B] flex flex-col">
      {/* Shared editorial header + sleek mode toggle */}
      <div className="max-w-[1400px] w-full mx-auto px-5 md:px-10 pt-6 pb-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-[#D4AF6A]">
            {mode === 'sky' ? 'Interactive 3D Planetarium' : 'Interactive 3D Orrery'}
          </p>
          <h1 className="font-serif text-4xl md:text-5xl text-white mt-1 leading-tight">
            {mode === 'sky' ? '3D Night Sky' : '3D Solar System'}
          </h1>
        </div>

        {/* Mode switcher: 3D Sky Dome vs Solar System */}
        <div
          role="tablist"
          aria-label="Choose 3D view"
          className="inline-flex items-center p-1 rounded-full bg-[#0A0F1A] border border-white/[0.14]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'sky'}
            onClick={() => setMode('sky')}
            className={`inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-full text-xs sm:text-sm font-medium transition-colors ${
              mode === 'sky'
                ? 'bg-[#D4AF6A] text-[#05070B]'
                : 'text-[#C7D0E4] hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>3D Sky</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'solar-system'}
            onClick={() => setMode('solar-system')}
            className={`inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-full text-xs sm:text-sm font-medium transition-colors ${
              mode === 'solar-system'
                ? 'bg-[#D4AF6A] text-[#05070B]'
                : 'text-[#C7D0E4] hover:text-white'
            }`}
          >
            <Orbit className="w-3.5 h-3.5" />
            <span>Solar System</span>
          </button>
        </div>
      </div>

      {mode === 'sky' ? (
        <Sky3DView
          prefs={prefs}
          initialFocusId={initialFocusId}
          onConsumeInitialFocus={onConsumeInitialFocus}
          onAskAssistant={onAskAssistant}
        />
      ) : (
        <SolarSystemView onAskAssistant={onAskAssistant} embedded />
      )}
    </div>
  );
}
