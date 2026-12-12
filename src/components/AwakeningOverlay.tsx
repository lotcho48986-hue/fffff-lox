import { LockOpen, Sparkles, Target } from 'lucide-react';
import type { ActiveAwakeningHud } from '../game/rpgTypes';
import { ElementIcon } from './Icons';

interface AwakeningOverlayProps {
  awakening: ActiveAwakeningHud;
  onAdvance: () => void;
  onSkip: () => void;
}

export function AwakeningOverlay({
  awakening,
  onAdvance,
  onSkip,
}: AwakeningOverlayProps) {
  if (awakening.stage === 'dissolve') {
    return (
      <div
        className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between"
        data-testid="awakening-dissolve"
      >
        <div className="w-full h-16 bg-[#070a12]/94 border-b border-white/10 px-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4" style={{ color: awakening.accentHex }} />
            <span
              className="text-xs font-display font-bold tracking-[0.22em] uppercase"
              style={{ color: awakening.accentHex }}
            >
              Ancient Resonance Absorbed · {awakening.bossName}
            </span>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="pointer-events-auto px-3.5 py-1.5 rounded-lg border border-white/20 bg-[#141a28] hover:bg-[#1f293d] text-xs font-semibold tracking-wider uppercase text-[#e6dfd1] cursor-pointer"
          >
            Skip
          </button>
        </div>

        <div className="w-full h-16 bg-[#070a12]/94 border-t border-white/10 px-6 flex items-center justify-center">
          <p className="text-xs sm:text-sm font-medium tracking-[0.14em] uppercase text-[#e7dfcf]">
            {awakening.arenaName} · Ancient Power Converging
          </p>
        </div>
      </div>
    );
  }

  if (awakening.stage === 'reveal') {
    return (
      <div
        className="fixed inset-0 z-30 bg-[#070a12]/72 flex items-center justify-center p-4 pointer-events-auto"
        data-testid="awakening-reveal"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="awakening-power-title"
          className="w-full max-w-xl rounded-2xl border-2 bg-[#0d121d]/96 p-7 sm:p-8 text-center text-[#f7f2e7] shadow-[0_28px_72px_rgba(0,0,0,0.85)]"
          style={{ borderColor: awakening.accentHex }}
        >
          <div className="flex flex-col items-center">
            <div
              className="w-16 h-16 rounded-2xl border-2 bg-[#141b2c] flex items-center justify-center shadow-[0_0_28px_rgba(0,0,0,0.65)]"
              style={{ borderColor: awakening.accentHex }}
            >
              <ElementIcon element={awakening.element} className="w-9 h-9" />
            </div>

            <div
              className="mt-4 flex items-center gap-1.5 text-[11px] font-bold tracking-[0.26em] uppercase"
              style={{ color: awakening.accentHex }}
            >
              <LockOpen className="w-3.5 h-3.5" />
              <span>Primordial Power Awakened</span>
            </div>

            <h2
              id="awakening-power-title"
              className="mt-2 font-display font-bold text-3xl sm:text-4xl tracking-[0.14em] uppercase text-[#fffaf0]"
            >
              {awakening.powerTitle}
            </h2>

            <div className="mt-2 inline-flex items-center gap-2 px-3 py-1 rounded-md border border-white/15 bg-[#161e30] text-xs font-bold tracking-[0.14em] uppercase text-[#ebe2d1]">
              <span style={{ color: awakening.accentHex }}>{awakening.powerLabel}</span>
              <span className="opacity-50">·</span>
              <span className="hud-num">Attune Key [{awakening.keyIndex}]</span>
            </div>
          </div>

          <p className="mt-5 text-sm text-[#e3dac8] leading-relaxed">
            {awakening.abilityHint}
          </p>

          <div className="mt-5 px-4 py-3.5 rounded-xl border border-white/12 bg-[#121827] text-left">
            <div className="text-[10px] font-bold tracking-[0.2em] uppercase text-[#bfb5a2]">
              Revelation · {awakening.bossName} ({awakening.arenaName})
            </div>
            <p className="mt-1.5 text-xs sm:text-[13px] italic text-[#f2ead9] leading-relaxed">
              “{awakening.revelationText}”
            </p>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              data-testid="awakening-begin-trial"
              onClick={onAdvance}
              className="w-full sm:w-auto px-7 py-3 rounded-lg font-display font-bold text-sm tracking-[0.14em] uppercase border border-black/40 hover:brightness-110 cursor-pointer"
              style={{
                backgroundColor: awakening.accentHex,
                color: awakening.element === 'air' || awakening.element === 'stone' ? '#121620' : '#fffaf2',
              }}
            >
              Begin Awakening Trial [Enter]
            </button>
            <button
              type="button"
              data-testid="awakening-skip"
              onClick={onSkip}
              className="w-full sm:w-auto px-5 py-3 rounded-lg border border-white/18 bg-[#171f31] hover:bg-[#232e46] text-xs font-bold tracking-[0.14em] uppercase text-[#ded5c3] cursor-pointer"
            >
              Skip
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed top-20 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-4 w-full max-w-lg"
      data-testid="awakening-trial"
    >
      <div
        className="px-4 py-3 rounded-xl border-2 bg-[#0e1422]/94 text-[#f8f2e6] shadow-[0_12px_32px_rgba(0,0,0,0.72)] flex items-center justify-between gap-4"
        style={{ borderColor: awakening.accentHex }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg border border-white/15 bg-[#171f31] flex items-center justify-center shrink-0">
            <Target className="w-5 h-5" style={{ color: awakening.accentHex }} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="text-xs font-display font-bold tracking-[0.14em] uppercase truncate"
                style={{ color: awakening.accentHex }}
              >
                Awakening Trial · {awakening.powerTitle}
              </span>
              <span className="text-xs font-bold hud-num text-[#fff5df] shrink-0">
                {awakening.targetsHit}/{awakening.targetsTotal}
              </span>
            </div>
            <div className="text-[11px] text-[#d5ccb8] leading-snug mt-0.5">
              {awakening.abilityHint}
            </div>
          </div>
        </div>

        <button
          type="button"
          data-testid="awakening-skip-trial"
          onClick={onSkip}
          className="pointer-events-auto px-3 py-1.5 rounded-lg border border-white/18 bg-[#171f31] hover:bg-[#242e47] text-[10px] font-bold tracking-wider uppercase text-[#dfd7c7] shrink-0 cursor-pointer"
        >
          Skip Trial
        </button>
      </div>
    </div>
  );
}
