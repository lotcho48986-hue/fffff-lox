import { Film, Lock } from 'lucide-react';
import { ELEMENT_CONFIGS, ELEMENT_ORDER } from '../game/combatMath';
import { getElementUnlockHint } from '../game/rpgRules';
import type { ElementType, VisualLook } from '../game/types';
import { ElementIcon, TitleEmblem } from './Icons';

interface TitleOverlayProps {
  look: VisualLook;
  element: ElementType;
  unlockedElements: ElementType[];
  hasSave: boolean;
  chapterRoman: string;
  chapterTitle: string;
  level: number;
  onSelectLook: (look: VisualLook) => void;
  onSelectElement: (element: ElementType) => void;
  onContinue: () => void;
  onNewCampaign: () => void;
  onReplayOpening: () => void;
}

export function TitleOverlay({
  look,
  element,
  unlockedElements,
  hasSave,
  chapterRoman,
  chapterTitle,
  level,
  onSelectLook,
  onSelectElement,
  onContinue,
  onNewCampaign,
  onReplayOpening,
}: TitleOverlayProps) {
  const isCel = look === 'cel';
  const activeCfg = ELEMENT_CONFIGS[element];

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 sm:p-12">
      {/* Subtle directional readability scrim on left third only — leaves hero showcase untouched */}
      <div
        className="absolute inset-y-0 left-0 w-full max-w-2xl pointer-events-none"
        style={{
          background: isCel
            ? 'linear-gradient(90deg, rgba(239,231,215,0.86) 0%, rgba(239,231,215,0.5) 64%, rgba(239,231,215,0) 100%)'
            : 'linear-gradient(90deg, rgba(10,14,23,0.88) 0%, rgba(10,14,23,0.52) 66%, rgba(10,14,23,0) 100%)',
        }}
      />

      <div className="relative z-10 flex items-center gap-3 pointer-events-auto self-start">
        <div
          className={`flex items-center p-1 rounded-lg border ${
            isCel
              ? 'bg-[#f6f0e4]/95 border-[#9f7d45]/45 text-[#222834]'
              : 'bg-[#151a26]/95 border-[#c49852]/40 text-[#ece5d8]'
          }`}
          role="group"
          aria-label="Visual style"
        >
          <button
            type="button"
            onClick={() => onSelectLook('cel')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isCel
                ? 'bg-[#222936] text-[#f7f2e8]'
                : 'text-[#bfb7a8] hover:text-white'
            }`}
          >
            Stylized Cel
          </button>
          <button
            type="button"
            onClick={() => onSelectLook('pbr')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              !isCel
                ? 'bg-[#d4a353] text-[#141821]'
                : 'text-[#504b41] hover:text-[#1c222e]'
            }`}
          >
            Realistic PBR
          </button>
        </div>
      </div>

      {/* Asymmetric left-third dark-fantasy title lockup */}
      <div className="relative z-10 max-w-xl my-auto pointer-events-auto">
        <div className="flex items-start gap-4 mb-3">
          <div className="mt-1 shrink-0">
            <TitleEmblem isCel={isCel} />
          </div>
          <div>
            <h1
              className={`font-display font-bold tracking-[0.11em] leading-[1.03] uppercase text-balance ${
                isCel ? 'text-[#1c222e]' : 'text-[#f8f2e6]'
              }`}
              style={{
                fontSize: 'clamp(2.1rem, 4.1vw, 3.35rem)',
                textShadow: isCel
                  ? '0 2px 0 rgba(255,252,244,0.8)'
                  : '0 4px 20px rgba(0,0,0,0.72)',
              }}
            >
              The Forgotten Realms
            </h1>
            <p
              className={`mt-2 font-display text-sm sm:text-base font-bold tracking-[0.24em] uppercase ${
                isCel ? 'text-[#7c5b28]' : 'text-[#e8c374]'
              }`}
              style={{
                textShadow: isCel ? 'none' : '0 2px 10px rgba(0,0,0,0.85)',
              }}
            >
              Rise of the Fallen King
            </p>
          </div>
        </div>

        {/* Starting stance preview switcher */}
        <div className="flex items-center flex-wrap gap-2 mt-6 mb-6" role="group" aria-label="Starting element">
          {ELEMENT_ORDER.map((el) => {
            const cfg = ELEMENT_CONFIGS[el];
            const unlocked = unlockedElements.includes(el);
            const selected = el === element && unlocked;
            const lockHint = getElementUnlockHint(el);
            return (
              <button
                key={el}
                type="button"
                disabled={!unlocked}
                title={unlocked ? `${cfg.label} — Awakened` : `Locked — ${lockHint}`}
                onClick={() => onSelectElement(el)}
                aria-label={unlocked ? `Select ${cfg.label}` : `${cfg.label} locked (${lockHint})`}
                aria-pressed={selected}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold transition-transform duration-150 whitespace-nowrap shrink-0 ${
                  !unlocked
                    ? isCel
                      ? 'bg-[#e7dfd0]/70 border-[#9f7d45]/25 text-[#6a6357] opacity-70 cursor-not-allowed'
                      : 'bg-[#121622]/75 border-white/10 text-[#868e9e] opacity-75 cursor-not-allowed'
                    : selected
                      ? isCel
                        ? 'bg-[#202634] text-[#f8f3e9] scale-[1.03] cursor-pointer'
                        : 'bg-[#262d3f] text-white scale-[1.03] cursor-pointer'
                      : isCel
                        ? 'bg-[#f6f0e4]/92 border-[#9f7d45]/35 text-[#2d3340] hover:bg-[#fbf7ef] cursor-pointer'
                        : 'bg-[#161b27]/92 border-[#c49852]/25 text-[#d4cbb9] hover:bg-[#1f2636] cursor-pointer'
                }`}
                style={{
                  borderColor: selected ? cfg.primaryHex : undefined,
                }}
              >
                <ElementIcon element={el} className={`w-4 h-4 ${unlocked ? '' : 'grayscale opacity-55'}`} />
                <span>{cfg.label}</span>
                {!unlocked && <Lock className="w-3 h-3 opacity-80" />}
              </button>
            );
          })}
        </div>

        <div className="flex items-center flex-wrap gap-3">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              if (hasSave) onContinue();
              else onNewCampaign();
            }}
            className="px-8 py-3.5 rounded-lg font-display font-bold text-sm sm:text-base tracking-[0.14em] uppercase border-2 border-[#161a24] shadow-[0_6px_0_rgba(20,24,33,0.48)] hover:translate-y-[-1px] active:translate-y-[2px] transition-transform duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            style={{
              backgroundColor: activeCfg.primaryHex,
              color: element === 'air' || element === 'stone' ? '#131820' : '#fffaf2',
            }}
          >
            {hasSave ? 'Continue Journey' : 'Begin Journey'}
          </button>

          {hasSave && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onNewCampaign();
              }}
              className={`px-5 py-3.5 rounded-lg font-display font-bold text-xs sm:text-sm tracking-[0.12em] uppercase border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isCel
                  ? 'bg-[#f6f0e4]/95 border-[#8e6f3d]/60 text-[#1f2633] hover:bg-white'
                  : 'bg-[#151b29]/95 border-[#c49852]/50 text-[#f2eadb] hover:bg-[#212b40]'
              }`}
            >
              New Campaign
            </button>
          )}

          <button
            type="button"
            data-testid="replay-opening-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onReplayOpening();
            }}
            className={`flex items-center gap-2 px-4 py-3.5 rounded-lg font-display font-bold text-xs sm:text-sm tracking-[0.12em] uppercase border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isCel
                ? 'bg-[#f6f0e4]/95 border-[#8e6f3d]/55 text-[#1f2633] hover:bg-white'
                : 'bg-[#151b29]/95 border-[#c49852]/45 text-[#efe6d6] hover:bg-[#212b40]'
            }`}
          >
            <Film className="w-4 h-4 text-[#d4a353]" />
            <span>Replay Intro</span>
          </button>
        </div>

        {hasSave && (
          <p
            className={`mt-2.5 text-xs font-semibold tracking-wider uppercase ${
              isCel ? 'text-[#4c4437]' : 'text-[#d8cfb9]'
            }`}
            style={{ textShadow: isCel ? 'none' : '0 1px 4px rgba(0,0,0,0.85)' }}
          >
            Lv.{level} · Ch.{chapterRoman}: {chapterTitle}
          </p>
        )}
      </div>

      {/* Clean single-line borderless control hint along bottom margin */}
      <div
        className={`relative z-10 text-xs font-medium tracking-wide truncate ${
          isCel ? 'text-[#2b2822]' : 'text-[#ded7c9]'
        }`}
        style={{ textShadow: isCel ? '0 1px 2px rgba(255,255,255,0.65)' : '0 1px 4px rgba(0,0,0,0.85)' }}
      >
        WASD Move · LMB/E/Q Powers · Hold C Guard/Parry · F Interact · X Elixir · I Grimoire · M Atlas · 1–4 Element · Shift+Mouse Camera · V Look
      </div>
    </div>
  );
}
