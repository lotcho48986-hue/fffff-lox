import { Award, Coins, Sparkles } from 'lucide-react';
import type { ActiveCinematicHud } from '../game/rpgTypes';

interface CinematicOverlayProps {
  cinematic: ActiveCinematicHud;
  onDismiss: () => void;
  onNewCampaign?: () => void;
}

export function CinematicOverlay({
  cinematic,
  onDismiss,
  onNewCampaign,
}: CinematicOverlayProps) {
  return (
    <div
      className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center p-5 sm:p-10 bg-[#080b12]/90"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cinematic-title"
    >
      <div
        className="w-full max-w-2xl rounded-2xl border-2 bg-[#101521] p-7 sm:p-10 text-center shadow-[0_28px_72px_rgba(0,0,0,0.82)]"
        style={{ borderColor: cinematic.accentHex }}
      >
        <div
          className="text-xs font-bold tracking-[0.28em] uppercase"
          style={{ color: cinematic.accentHex }}
        >
          {cinematic.kicker}
        </div>

        <h2
          id="cinematic-title"
          className="mt-2 font-display font-bold text-3xl sm:text-4xl tracking-[0.12em] uppercase text-[#fbf5e8] text-balance"
        >
          {cinematic.title}
        </h2>

        <div className="mt-1.5 text-xs sm:text-sm font-semibold tracking-[0.18em] uppercase text-[#c4b9a3]">
          {cinematic.subtitle}
        </div>

        <div
          className="mx-auto my-5 h-px w-36"
          style={{ backgroundColor: cinematic.accentHex, opacity: 0.6 }}
        />

        {cinematic.quote && (
          <blockquote className="mb-4 text-sm sm:text-base italic text-[#eedbb1] leading-relaxed">
            “{cinematic.quote.replace(/^[“”"']+|[“”"']+$/g, '')}”
          </blockquote>
        )}

        <p className="text-sm sm:text-[15px] leading-relaxed text-[#e5ded0] max-w-xl mx-auto">
          {cinematic.body}
        </p>

        {cinematic.rewards && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#182032] border border-[#d4a353]/45 text-xs font-bold text-[#f7e5b7] hud-num">
              <Sparkles className="w-3.5 h-3.5 text-[#f2c96b]" />
              <span>+{cinematic.rewards.xp} XP</span>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#182032] border border-[#d4a353]/45 text-xs font-bold text-[#f7e5b7] hud-num">
              <Coins className="w-3.5 h-3.5 text-[#f2c96b]" />
              <span>+{cinematic.rewards.gold} Gold</span>
            </div>
            {cinematic.rewards.skillPoints ? (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#182032] border border-[#6ad4ff]/45 text-xs font-bold text-[#c7efff] hud-num">
                <Award className="w-3.5 h-3.5 text-[#6ad4ff]" />
                <span>+{cinematic.rewards.skillPoints} Skill Pt</span>
              </div>
            ) : null}
            {cinematic.rewards.itemName && (
              <div className="px-3 py-1.5 rounded-lg bg-[#231d33] border border-[#c084fc]/60 text-xs font-bold text-[#f0dcff]">
                Acquired: {cinematic.rewards.itemName}
              </div>
            )}
          </div>
        )}

        {cinematic.stats && (
          <div className="mt-6 grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
            {[
              { label: 'Level', value: cinematic.stats.level },
              { label: 'Slain', value: cinematic.stats.enemiesSlain },
              { label: 'Bosses', value: cinematic.stats.bossesSlain },
              { label: 'Relics', value: `${cinematic.stats.artifacts}/8` },
              { label: 'Parries', value: cinematic.stats.perfectParries },
              { label: 'Fallen', value: cinematic.stats.deaths },
            ].map((st) => (
              <div key={st.label} className="p-2 rounded-lg bg-[#161d2c] border border-white/10">
                <div className="text-[9px] font-bold tracking-wider uppercase text-[#a8a08f]">
                  {st.label}
                </div>
                <div className="font-display font-bold text-lg text-[#fbf5e8] hud-num">
                  {st.value}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onDismiss}
            className="px-7 py-3 rounded-lg font-display font-bold text-sm tracking-[0.14em] uppercase text-[#121620] border border-black/30 hover:brightness-110 transition cursor-pointer"
            style={{ backgroundColor: cinematic.accentHex }}
          >
            {cinematic.ctaLabel}
          </button>

          {cinematic.kind === 'ending' && onNewCampaign && (
            <button
              type="button"
              onClick={onNewCampaign}
              className="px-5 py-3 rounded-lg font-display font-bold text-xs tracking-[0.14em] uppercase border border-[#c49852]/50 bg-[#171f30] text-[#f4ecdc] hover:bg-[#222d44] cursor-pointer"
            >
              New Campaign
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
