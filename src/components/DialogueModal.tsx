import { ChevronRight, FastForward } from 'lucide-react';
import type { ActiveDialogueHud, StoryCharacterId } from '../game/rpgTypes';
import { CharacterPortrait } from './CharacterPortrait';

interface DialogueModalProps {
  dialogue: ActiveDialogueHud;
  onAdvance: (choiceId?: string) => void;
  onSkip: () => void;
}

const SPEAKER_ACCENT: Record<StoryCharacterId, string> = {
  auren: '#8cc8ff',
  lyra: '#5eead4',
  drakon: '#f87171',
  malakor: '#c084fc',
  awakened: '#f2c96b',
  villager: '#d6c7a9',
};

export function DialogueModal({ dialogue, onAdvance, onSkip }: DialogueModalProps) {
  const { node } = dialogue;
  const accent = SPEAKER_ACCENT[node.speaker];
  const hasChoices = Boolean(node.choices && node.choices.length > 0);

  return (
    <div className="fixed inset-0 z-40 pointer-events-auto flex flex-col justify-between">
      {/* Upper subtle letterbox bar */}
      <div className="h-10 sm:h-14 bg-[#07090f]/92 border-b border-[#c49852]/25" />

      {/* Bottom dialogue card */}
      <div className="bg-[#090d16]/96 border-t-2 border-[#c49852]/55 px-4 py-5 sm:px-10 sm:py-6">
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Dialogue with ${node.speakerName}`}
          className="max-w-4xl mx-auto"
        >
          <div className="flex items-start gap-4 sm:gap-5">
            <CharacterPortrait
              id={node.speaker}
              accentHex={accent}
              className="w-20 h-20 sm:w-28 sm:h-28 rounded-lg border-2"
            />

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <span
                    className="font-display font-bold text-base sm:text-lg tracking-[0.12em] uppercase"
                    style={{ color: accent }}
                  >
                    {node.speakerName}
                  </span>
                  <span className="ml-2.5 text-[11px] font-semibold tracking-[0.16em] uppercase text-[#a8a08f]">
                    {node.speakerTitle}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onSkip}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/15 bg-[#151b2a] hover:bg-[#1e263a] text-[11px] font-semibold text-[#c7bfae] cursor-pointer"
                >
                  <FastForward className="w-3 h-3" />
                  <span>Skip</span>
                </button>
              </div>

              <p className="mt-2.5 text-sm sm:text-base leading-relaxed text-[#f5efe3]">
                {node.text}
              </p>

              {hasChoices ? (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {node.choices!.map((choice) => (
                    <button
                      key={choice.id}
                      type="button"
                      onClick={() => onAdvance(choice.id)}
                      className="text-left px-3.5 py-2.5 rounded-lg border border-[#c49852]/45 bg-[#141b2a] hover:bg-[#1f2940] hover:border-[#f0cb78] transition-colors cursor-pointer"
                    >
                      <div className="text-xs sm:text-sm font-semibold text-[#fbf5e8]">
                        {choice.label}
                      </div>
                      {choice.hint && (
                        <div className="mt-0.5 text-[10px] font-semibold tracking-wider uppercase text-[#d8b46a]">
                          {choice.hint}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={() => onAdvance()}
                    className="flex items-center gap-1.5 px-5 py-2 rounded-lg font-display font-bold text-xs tracking-[0.14em] uppercase bg-[#d4a353] text-[#121620] hover:brightness-110 cursor-pointer"
                  >
                    <span>Continue [Space]</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
