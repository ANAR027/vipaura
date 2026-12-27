import React, { useEffect, useState } from 'react';
import { AudioLines, Headphones, Volume2, X } from 'lucide-react';
import {
  VOICE_EFFECTS,
  type VoiceEffectId,
  getVoiceEffectById,
} from '../lib/voiceEffects';

interface LiveVoiceEffectsPickerProps {
  selectedEffectId: VoiceEffectId;
  intensity: number;
  monitorEnabled: boolean;
  getLevel: () => number;
  onSelectEffect: (effectId: VoiceEffectId) => void;
  onIntensityChange: (intensity: number) => void;
  onToggleMonitor: (enabled: boolean) => void;
  onClose: () => void;
}

const BAR_WEIGHTS = [0.45, 0.72, 1, 0.84, 0.62, 0.92, 0.52, 0.78, 0.48];

export const LiveVoiceEffectsPicker: React.FC<LiveVoiceEffectsPickerProps> = ({
  selectedEffectId,
  intensity,
  monitorEnabled,
  getLevel,
  onSelectEffect,
  onIntensityChange,
  onToggleMonitor,
  onClose,
}) => {
  const [micLevel, setMicLevel] = useState(0);
  const activePreset = getVoiceEffectById(selectedEffectId);

  useEffect(() => {
    const id = window.setInterval(() => {
      setMicLevel(getLevel());
    }, 90);
    return () => window.clearInterval(id);
  }, [getLevel]);

  return (
    <div
      className="fixed inset-0 z-[130] flex flex-col justify-end bg-black/20"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mx-auto flex max-h-[54vh] sm:max-h-[58vh] w-full max-w-2xl flex-col rounded-t-3xl border-t border-white/15 bg-zinc-950/94 backdrop-blur-xl text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 via-blue-500 to-fuchsia-500 text-white shadow">
              <AudioLines className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black tracking-wide">Səs Effektləri</h3>
                <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-300 border border-cyan-400/30">
                  Real vaxt
                </span>
              </div>
              <p className="text-[11px] text-white/60 truncate">
                Aktiv: {activePreset.icon} {activePreset.name} · {activePreset.shortDesc}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {selectedEffectId !== 'normal' && (
              <button
                type="button"
                onClick={() => onSelectEffect('normal')}
                className="rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[10px] font-bold text-rose-300 cursor-pointer"
              >
                Sıfırla
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Bağla"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Live Voice Equalizer + Intensity + Monitor Toggle */}
        <div className="space-y-2.5 border-b border-white/10 px-4 py-3">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/5 px-3 py-2">
            <div className="flex items-center gap-2 min-w-0">
              <Volume2 className="h-4 w-4 text-cyan-400 shrink-0" />
              <div className="flex h-5 items-end gap-0.5">
                {BAR_WEIGHTS.map((weight, idx) => {
                  const activeBoost = selectedEffectId !== 'normal' ? Math.max(micLevel, 0.2) : micLevel;
                  const heightPct = Math.max(20, Math.min(100, Math.round(activeBoost * weight * 115)));
                  return (
                    <span
                      key={idx}
                      style={{
                        height: `${heightPct}%`,
                        animationDelay: `${idx * 0.08}s`,
                      }}
                      className={`w-1 rounded-full transition-all duration-100 ${
                        selectedEffectId !== 'normal'
                          ? `bg-gradient-to-t ${activePreset.accent} ${activeBoost > 0.22 ? 'animate-tiktok-voice-bar' : ''}`
                          : 'bg-white/45'
                      }`}
                    />
                  );
                })}
              </div>
              <span className="text-[11px] font-semibold text-white/75 whitespace-nowrap">
                {micLevel > 0.12 ? 'Səs ötürülür' : 'Danışın...'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onToggleMonitor(!monitorEnabled)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold transition cursor-pointer ${
                monitorEnabled
                  ? 'border-cyan-400/60 bg-cyan-500/25 text-cyan-200'
                  : 'border-white/15 bg-white/10 text-white/75 hover:bg-white/15'
              }`}
            >
              <Headphones className="h-3 w-3" />
              <span>Öz səsini eşit</span>
            </button>
          </div>

          {monitorEnabled && (
            <p className="text-[10px] text-amber-300/85 px-1">
              Əks-səda olmaması üçün qulaqlıq istifadə etməyiniz tövsiyə olunur.
            </p>
          )}

          {selectedEffectId !== 'normal' && (
            <div className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2">
              <span className="text-[11px] font-semibold text-white/75 whitespace-nowrap">
                Effekt gücü: {intensity}%
              </span>
              <input
                type="range"
                min={15}
                max={100}
                value={intensity}
                onChange={(e) => onIntensityChange(Number(e.target.value))}
                className="h-1.5 w-full accent-cyan-400 cursor-pointer"
              />
            </div>
          )}
        </div>

        {/* Presets Grid */}
        <div className="flex-1 overflow-y-auto p-3.5">
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {VOICE_EFFECTS.map((preset) => {
              const isSelected = preset.id === selectedEffectId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectEffect(preset.id)}
                  className={`relative flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 text-center transition active:scale-95 cursor-pointer ${
                    isSelected
                      ? 'border-cyan-400 bg-white/12 shadow-lg shadow-cyan-500/20'
                      : 'border-white/10 bg-white/5 hover:border-white/25 hover:bg-white/10'
                  }`}
                >
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${preset.accent} text-2xl shadow-md`}
                  >
                    {preset.icon}
                  </div>
                  <span className="text-[11px] font-bold leading-tight text-white">
                    {preset.name}
                  </span>
                  <span className="text-[9px] text-white/55 leading-tight line-clamp-1">
                    {preset.shortDesc}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
