import { Flame, ShieldAlert, Skull } from 'lucide-react';
import { ELEMENT_CONFIGS } from '../game/combatMath';
import type { ActiveBossHud } from '../game/rpgTypes';

interface BossHealthBarProps {
  boss: ActiveBossHud;
}

const PHASE_ROMANS = ['I', 'II', 'III'];

export function BossHealthBar({ boss }: BossHealthBarProps) {
  const hpPct = Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (boss.ghostHp / Math.max(1, boss.maxHp)) * 100));
  const staggerPct = Math.max(0, Math.min(100, boss.staggerRatio * 100));
  const weakCfg = ELEMENT_CONFIGS[boss.weakness];

  return (
    <div
      className="w-[min(640px,92vw)] px-4 py-2.5 rounded-xl border-2 bg-[#111520]/94 shadow-[0_12px_30px_rgba(0,0,0,0.68)] pointer-events-none"
      style={{ borderColor: boss.vulnerable ? '#ffd166' : boss.accentHex }}
      role="region"
      aria-label={`Boss health: ${boss.name}`}
    >
      <div className="flex items-end justify-between gap-3 mb-1.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Skull className="w-4 h-4 shrink-0" style={{ color: boss.accentHex }} />
            <h3 className="font-display font-bold text-sm sm:text-[15px] tracking-[0.08em] uppercase text-[#fbf4e6] whitespace-nowrap">
              {boss.name}
            </h3>
          </div>
          <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-[#c7bca7] truncate">
            {boss.title} · {boss.arenaName}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Weakness tag */}
          <span
            className="flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-bold tracking-wider uppercase bg-[#191f2e]"
            style={{ borderColor: weakCfg.primaryHex, color: weakCfg.secondaryHex }}
          >
            <Flame className="w-2.5 h-2.5" />
            Weak: {weakCfg.label}
          </span>

          {/* Phase pips */}
          <div className="flex items-center gap-1" aria-label={`Phase ${boss.phase} of ${boss.phaseCount}`}>
            {Array.from({ length: boss.phaseCount }, (_, idx) => {
              const pNum = idx + 1;
              const active = pNum <= boss.phase;
              return (
                <span
                  key={pNum}
                  className={`w-5 h-5 rounded border flex items-center justify-center font-display font-bold text-[10px] ${
                    active ? 'text-[#121620]' : 'bg-[#1a2030] border-white/15 text-[#757d8f]'
                  }`}
                  style={
                    active
                      ? { backgroundColor: boss.accentHex, borderColor: '#fff2d2' }
                      : undefined
                  }
                >
                  {PHASE_ROMANS[idx]}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Vitality Track */}
      <div className="relative h-3.5 w-full rounded-sm overflow-hidden bg-[#0a0d14] border border-white/20">
        <div
          className="absolute inset-y-0 left-0 bg-[#f6e2b3]/80"
          style={{ width: `${ghostPct}%` }}
        />
        <div
          className="absolute inset-y-0 left-0"
          style={{
            width: `${hpPct}%`,
            background: `linear-gradient(90deg, #991b2b 0%, ${boss.accentHex} 100%)`,
          }}
        />
        <div className="absolute inset-0 flex items-center justify-end pr-2 text-[10px] font-bold hud-num text-[#fffaf0] [text-shadow:0_1px_2px_rgba(0,0,0,0.95)]">
          {boss.hp.toLocaleString()} / {boss.maxHp.toLocaleString()}
        </div>
      </div>

      {/* Stagger / Guard Meter */}
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <div className="relative flex-1 h-1.5 rounded-full overflow-hidden bg-[#1a2030]">
          <div
            className="absolute inset-y-0 left-0"
            style={{
              width: `${boss.vulnerable ? 100 : staggerPct}%`,
              backgroundColor: boss.vulnerable ? '#ffe082' : '#d4a353',
            }}
          />
        </div>
        {(boss.burning || boss.soaked || boss.stunned) && (
          <span className="text-[9px] font-bold tracking-widest uppercase text-[#ffe8b3]">
            {[boss.burning && 'BURN', boss.soaked && 'SOAK', boss.stunned && 'STUN'].filter(Boolean).join(' · ')}
          </span>
        )}
      </div>

      {boss.vulnerable && (
        <div className="mt-1.5 text-center text-[11px] font-display font-bold tracking-[0.22em] uppercase text-[#ffe082]">
          STAGGERED — STRIKE NOW
        </div>
      )}

      {!boss.vulnerable && boss.castingLabel && (
        <div className="mt-1.5 flex items-center justify-center gap-1.5 text-[11px] font-bold tracking-[0.16em] uppercase text-[#ff7b72]">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>{boss.castingLabel}</span>
        </div>
      )}
    </div>
  );
}
