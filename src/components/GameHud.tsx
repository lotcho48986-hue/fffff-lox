import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  Feather,
  FlaskConical,
  Lock,
  Map as MapIcon,
  Pause,
  Plus,
  RotateCcw,
  Shield,
  Skull,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ELEMENT_CONFIGS, ELEMENT_ORDER } from '../game/combatMath';
import { getElementUnlockHint } from '../game/rpgRules';
import type { GameMode, HeroCustomization, RpgHudState, SkillKey } from '../game/rpgTypes';
import type {
  AbilitySlot,
  BotBarOverlay,
  ElementType,
  FloatingCallout,
  HudSnapshot,
  RegionId,
  TimePreset,
  WeatherType,
} from '../game/types';
import { BossHealthBar } from './BossHealthBar';
import { CinematicOverlay } from './CinematicOverlay';
import { DialogueModal } from './DialogueModal';
import { AbilityGlyph, ElementIcon } from './Icons';
import { MiniMap } from './MiniMap';
import { RpgGrimoireModal } from './RpgGrimoireModal';
import { WorldMapModal } from './WorldMapModal';

interface GameHudProps {
  hud: HudSnapshot;
  botBars: BotBarOverlay[];
  callouts: FloatingCallout[];
  onSelectElement: (el: ElementType) => void;
  onTriggerAbility: (slot: AbilitySlot) => void;
  onToggleLook: () => void;
  onToggleBotMode: () => void;
  onToggleCameraLock: () => void;
  onToggleMap: () => void;
  onToggleSoar: () => void;
  onTravelRegion: (regionId: RegionId) => void;
  onTravelLandmark: (landmarkId: string) => void;
  onSetTime: (hours: number) => void;
  onSetTimePreset: (preset: TimePreset) => void;
  onToggleTimeFlow: () => void;
  onSetWeather: (weather: WeatherType) => void;
  onRespawnBots: () => void;
  onAddBot: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onToggleCollapse: () => void;
  // RPG controls
  onToggleGrimoire: (tab?: RpgHudState['grimoireTab']) => void;
  onSelectGrimoireTab: (tab: RpgHudState['grimoireTab']) => void;
  onUpgradeSkill: (key: SkillKey) => void;
  onEquipItem: (itemId: string) => void;
  onUpdateCustomization: (partial: Partial<HeroCustomization>) => void;
  onToggleLyra: () => void;
  onSetGameMode: (mode: GameMode) => void;
  onUseElixir: () => void;
  onInteract: () => void;
  onTravelObjective: () => void;
  onReplayChapter: (chapterIndex: number) => void;
  onClaimSideQuest: (questId: string) => void;
  onAdvanceDialogue: (choiceId?: string) => void;
  onSkipDialogue: () => void;
  onDismissCinematic: () => void;
  onRespawnCheckpoint: () => void;
  onNewCampaign: () => void;
}

const ABILITY_SLOTS: AbilitySlot[] = ['primary', 'burst', 'ultimate', 'dash'];

export function GameHud({
  hud,
  botBars,
  callouts,
  onSelectElement,
  onTriggerAbility,
  onToggleLook,
  onToggleBotMode,
  onToggleCameraLock,
  onToggleMap,
  onToggleSoar,
  onTravelRegion,
  onTravelLandmark,
  onSetTime,
  onSetTimePreset,
  onToggleTimeFlow,
  onSetWeather,
  onRespawnBots,
  onAddBot,
  onToggleMute,
  onPause,
  onResume,
  onRestart,
  onReturnTitle,
  onToggleCollapse,
  onToggleGrimoire,
  onSelectGrimoireTab,
  onUpgradeSkill,
  onEquipItem,
  onUpdateCustomization,
  onToggleLyra,
  onSetGameMode,
  onUseElixir,
  onInteract,
  onTravelObjective,
  onReplayChapter,
  onClaimSideQuest,
  onAdvanceDialogue,
  onSkipDialogue,
  onDismissCinematic,
  onRespawnCheckpoint,
  onNewCampaign,
}: GameHudProps) {
  const { rpg } = hud;
  const isStory = rpg.mode === 'story';
  const isCel = hud.look === 'cel';
  const elCfg = ELEMENT_CONFIGS[hud.element];
  const hpPct = Math.max(0, Math.min(100, (hud.playerHp / Math.max(1, hud.playerMaxHp)) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (hud.playerGhostHp / Math.max(1, hud.playerMaxHp)) * 100));
  const stmPct = Math.max(0, Math.min(100, (rpg.stamina / Math.max(1, rpg.maxStamina)) * 100));
  const xpPct = Math.max(0, Math.min(100, (rpg.xp / Math.max(1, rpg.xpNeeded)) * 100));
  const lowHp = hpPct <= 30 && (isStory || hud.botMode === 'sparring');
  const awakeningCutscene =
    rpg.awakening?.stage === 'dissolve' || rpg.awakening?.stage === 'reveal';
  const overlayBlocking =
    hud.mapOpen ||
    rpg.grimoireOpen ||
    Boolean(rpg.dialogue) ||
    Boolean(rpg.cinematic) ||
    awakeningCutscene;

  const surfaceCls = isCel
    ? 'bg-[#f6f0e4]/94 border-[#8e6f3d]/60 text-[#1c222e] shadow-[0_4px_14px_rgba(24,28,36,0.18)]'
    : 'bg-[#121722]/94 border-[#c49852]/52 text-[#f4ede0] shadow-[0_6px_18px_rgba(0,0,0,0.48)]';

  const utilBtnCls = isCel
    ? 'bg-[#f6f0e4]/94 border-[#8e6f3d]/55 text-[#1e2430] hover:bg-white'
    : 'bg-[#121722]/94 border-[#c49852]/48 text-[#f0e8da] hover:bg-[#1e2638]';

  const mutedTextCls = isCel ? 'text-[#5b5345]' : 'text-[#afa796]';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden">
      {/* Low HP peripheral vignette */}
      {lowHp && hud.phase === 'playing' && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 115px rgba(208, 34, 28, 0.62)',
          }}
        />
      )}

      {/* World-projected golden objective diamond */}
      {hud.phase === 'playing' &&
        isStory &&
        !overlayBlocking &&
        !rpg.boss &&
        rpg.objectiveScreen?.visible &&
        rpg.objectiveDistance > 12 && (
          <div
            className="absolute -translate-x-1/2 -translate-y-full pointer-events-none flex flex-col items-center"
            style={{ left: `${rpg.objectiveScreen.x}px`, top: `${rpg.objectiveScreen.y}px` }}
          >
            <div className="w-3.5 h-3.5 rotate-45 bg-[#ffd166] border-2 border-[#121620] shadow-[0_0_10px_rgba(255,209,102,0.9)]" />
            <span className="mt-1 px-1.5 py-px rounded bg-[#0f1420]/86 text-[10px] font-bold hud-num text-[#ffe699]">
              {rpg.objectiveScreen.distance}m
            </span>
          </div>
        )}

      {/* World-projected diegetic enemy & practice bot health bars */}
      {hud.phase === 'playing' &&
        !overlayBlocking &&
        botBars.map((bar) => {
          const pct = Math.max(0, Math.min(100, (bar.hp / Math.max(1, bar.maxHp)) * 100));
          const gPct = Math.max(pct, Math.min(100, (bar.ghostHp / Math.max(1, bar.maxHp)) * 100));
          return (
            <div
              key={bar.id}
              className="absolute -translate-x-1/2 -translate-y-full pointer-events-none"
              style={{ left: `${bar.x}px`, top: `${bar.y}px` }}
            >
              <div className="flex items-center justify-between gap-2 mb-0.5 text-[10px] font-semibold tracking-wider uppercase text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] whitespace-nowrap">
                <span>
                  {bar.level ? `Lv.${bar.level} ` : ''}
                  {bar.name}
                </span>
                <span className="hud-num">{bar.hp}</span>
              </div>
              <div className="relative w-26 h-2 bg-[#11151f]/92 border border-black/80 overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0 bg-[#f5e7c8]/80"
                  style={{ width: `${gPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: bar.isBlocking
                      ? '#7dd3fc'
                      : bar.burning
                        ? '#ff6b2b'
                        : bar.soaked
                          ? '#2cc4ff'
                          : bar.stunned
                            ? '#f2c14e'
                            : '#e04f3d',
                  }}
                />
              </div>
              {(bar.isBlocking || bar.burning || bar.soaked || bar.stunned || bar.airborne) && (
                <div className="mt-0.5 text-center text-[9px] font-bold tracking-widest uppercase text-[#fff7e6] [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]">
                  {[
                    bar.isBlocking && 'GUARD',
                    bar.burning && 'BURN',
                    bar.soaked && 'SOAK',
                    bar.stunned && 'STUN',
                    bar.airborne && 'AIR',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
            </div>
          );
        })}

      {/* Floating damage & elemental reaction callouts */}
      {callouts.map((c) => (
        <div
          key={c.id}
          className={`absolute pointer-events-none font-display font-bold hud-num whitespace-nowrap ${
            c.isReaction
              ? 'animate-reaction-pop text-sm sm:text-base tracking-[0.14em]'
              : c.isHeavy
                ? 'animate-float-damage text-xl sm:text-2xl'
                : 'animate-float-damage text-sm sm:text-base'
          }`}
          style={{
            left: `${c.x}px`,
            top: `${c.y}px`,
            color: c.color,
            WebkitTextStroke: c.isReaction ? '2.5px #12151e' : '2.2px #12151e',
          }}
        >
          {c.text}
        </div>
      ))}

      {/* Optional pointer-lock center crosshair */}
      {hud.targetReticle.visible && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        >
          <div
            className="w-5 h-5 rounded-full border-2"
            style={{
              borderColor: hud.targetReticle.locked ? elCfg.primaryHex : '#ffffff',
              boxShadow: '0 0 0 1px rgba(0,0,0,0.55)',
            }}
          />
        </div>
      )}

      {/* Top-Left Cluster: Vitality, Stamina, Elixir + Active Quest Tracker */}
      {hud.phase === 'playing' && !overlayBlocking && (
        <div className="fixed top-4 left-4 sm:top-4 sm:left-5 flex flex-col gap-2 pointer-events-none max-w-[264px]">
          <div className={`px-3.5 py-2.5 rounded-xl border min-w-[228px] ${surfaceCls}`}>
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-1.5">
                {isStory && (
                  <span className="px-1.5 py-0.5 rounded bg-[#d4a353] text-[#121620] font-display font-bold text-[10px] leading-none hud-num">
                    LV {rpg.level}
                  </span>
                )}
                <span className={`text-[10px] font-bold tracking-[0.15em] uppercase ${mutedTextCls}`}>
                  {rpg.isBlocking ? 'Aegis Guard' : isStory ? 'Vitality' : hud.botMode === 'calm' ? 'Calm' : 'Spar'}
                </span>
              </div>
              <span className="font-display font-bold text-sm hud-num">
                {hud.playerHp}
                <span className={`text-[11px] font-sans font-medium ${mutedTextCls}`}>
                  /{hud.playerMaxHp}
                </span>
              </span>
            </div>

            {/* HP Track */}
            <div className="relative h-2.5 w-full bg-[#191e29]/90 rounded-sm overflow-hidden border border-black/45">
              <div
                className="absolute inset-y-0 left-0 bg-[#f6e4bc]"
                style={{ width: `${ghostPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 transition-colors duration-200"
                style={{
                  width: `${hpPct}%`,
                  backgroundColor: lowHp ? '#e04235' : elCfg.primaryHex,
                }}
              />
            </div>

            {/* Stamina Track (Story mode) */}
            {isStory && (
              <div className="mt-1.5 relative h-1.5 w-full bg-[#171d29]/90 rounded-sm overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0"
                  style={{
                    width: `${stmPct}%`,
                    backgroundColor: rpg.isBlocking ? '#7dd3fc' : '#52d694',
                  }}
                />
              </div>
            )}

            {/* Footer row: Elixir button + status / stats */}
            <div className="mt-2 flex items-center justify-between gap-2">
              {isStory ? (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onUseElixir();
                  }}
                  disabled={rpg.elixirs <= 0 || hud.playerHp >= hud.playerMaxHp}
                  title="Drink Vitality Elixir [X]"
                  className={`pointer-events-auto flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold hud-num transition-colors ${
                    rpg.elixirs > 0
                      ? isCel
                        ? 'bg-[#e7dfd0] border-[#8e6f3d]/50 text-[#1d2330] hover:bg-white cursor-pointer'
                        : 'bg-[#1a2436] border-[#52d694]/50 text-[#b6f7d6] hover:bg-[#223047] cursor-pointer'
                      : 'opacity-45 cursor-not-allowed border-white/10'
                  }`}
                >
                  <FlaskConical className="w-3 h-3 text-[#52d694]" />
                  <span>{rpg.elixirs}</span>
                  <span className="opacity-70">[X]</span>
                </button>
              ) : (
                <div className={`text-[11px] font-medium hud-num ${mutedTextCls}`}>
                  DMG {hud.totalDamage} · KO {hud.botKOs}
                </div>
              )}

              <div className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                {rpg.isBlocking && (
                  <span className="flex items-center gap-0.5 text-[#7dd3fc]">
                    <Shield className="w-3 h-3" />
                    Guard
                  </span>
                )}
                {(hud.traversalMode === 'soaring' || hud.traversalMode === 'swimming') && (
                  <span style={{ color: hud.regionAccent }}>
                    {hud.traversalMode === 'soaring' ? 'Soaring' : 'Swimming'}
                  </span>
                )}
                {isStory && !rpg.isBlocking && hud.traversalMode === 'ground' && (
                  <span className="hud-num text-[#e6c57a]">{rpg.gold}g</span>
                )}
              </div>
            </div>

            {/* Subtle XP hairline */}
            {isStory && (
              <div className="mt-1.5 h-[2px] w-full bg-black/35 overflow-hidden rounded-full">
                <div className="h-full bg-[#e6b860]" style={{ width: `${xpPct}%` }} />
              </div>
            )}
          </div>

          {/* Compact Active Quest Objective Card */}
          {isStory && !rpg.campaignComplete && (
            <div className={`px-3 py-2 rounded-xl border ${surfaceCls}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[9px] font-bold tracking-[0.18em] uppercase text-[#e6b860] truncate">
                  Ch.{rpg.chapterRoman} · {rpg.chapterTitle}
                </span>
                <span className={`text-[10px] font-bold hud-num shrink-0 ${mutedTextCls}`}>
                  {rpg.objectiveDistance}m
                </span>
              </div>
              <div className="mt-0.5 text-xs font-semibold leading-snug">
                {rpg.objectiveText}
              </div>
              {rpg.objectiveSubProgress && (
                <div className="mt-0.5 text-[10px] font-semibold text-[#e6c57a]">
                  {rpg.objectiveSubProgress}
                </div>
              )}
              {rpg.objectiveDistance > 68 && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTravelObjective();
                  }}
                  className="pointer-events-auto mt-1.5 flex items-center gap-1 px-2 py-1 rounded bg-[#d4a353] text-[#121620] text-[10px] font-bold uppercase tracking-wider hover:brightness-110 cursor-pointer"
                >
                  <Compass className="w-3 h-3" />
                  <span>Travel to Objective</span>
                </button>
              )}
            </div>
          )}

          {/* Live Hit Combo Readout */}
          {hud.combo > 0 && (
            <div className="pl-1">
              <div className="flex items-baseline gap-2">
                <span
                  className="font-display font-bold text-4xl leading-none hud-num"
                  style={{
                    color: elCfg.primaryHex,
                    WebkitTextStroke: '3px #141821',
                  }}
                >
                  {hud.combo}
                </span>
                <span
                  className="text-xs font-bold tracking-[0.18em] uppercase text-white"
                  style={{ textShadow: '0 1px 4px rgba(0,0,0,0.85)' }}
                >
                  Hit Combo
                </span>
              </div>
              <div className="mt-1 w-32 h-1 bg-black/50 overflow-hidden rounded-full">
                <div
                  className="h-full"
                  style={{
                    width: `${hud.comboTimerRatio * 100}%`,
                    backgroundColor: elCfg.secondaryHex,
                  }}
                />
              </div>
              {hud.lastReaction && (
                <div
                  key={hud.lastReaction.seq}
                  className="mt-1 font-display font-bold text-xs tracking-[0.16em]"
                  style={{
                    color: hud.lastReaction.color,
                    textShadow: '0 1px 4px rgba(0,0,0,0.9)',
                  }}
                >
                  {hud.lastReaction.label}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Top-Center: Compact Explorer Compass + Active Boss Bar */}
      {hud.phase === 'playing' && !overlayBlocking && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-none">
          <div className="hidden lg:flex flex-col items-center">
            <div className={`relative w-[216px] xl:w-[232px] h-8 rounded-lg border flex items-center justify-center overflow-hidden ${surfaceCls}`}>
              <div
                className="absolute inset-x-3 top-1/2 h-px opacity-25"
                style={{ backgroundColor: isCel ? '#2b251c' : '#e8dec9' }}
              />
              {hud.compassPins.map((pin) => (
                <div
                  key={pin.id}
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${50 + pin.offsetNorm * 42}%` }}
                  title={`${pin.name} (${pin.distance}m)`}
                >
                  <div
                    className={
                      pin.id === 'rpg_objective'
                        ? 'w-2.5 h-2.5 rotate-45 border border-black'
                        : pin.isRegion
                          ? 'w-2 h-2 rotate-45 border border-black/60'
                          : 'w-1.5 h-1.5 rounded-full border border-black/50'
                    }
                    style={{ backgroundColor: pin.discovered || pin.isRegion ? pin.color : '#8b92a1' }}
                  />
                </div>
              ))}
              <div
                className={`relative z-10 px-2 py-0.5 rounded font-display font-bold text-xs tracking-[0.12em] hud-num ${
                  isCel ? 'bg-[#f6f0e4] text-[#1c222e]' : 'bg-[#121722] text-[#f5efe2]'
                }`}
              >
                {hud.cardinal}{' '}
                <span className={`font-sans text-[10px] font-medium ${mutedTextCls}`}>{hud.headingDeg}°</span>
              </div>
            </div>
            <div className="mt-1 px-2.5 py-0.5 rounded-md bg-[#101520]/88 border border-white/12 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[#f5efe2] whitespace-nowrap">
              <span style={{ color: hud.regionAccent }}>{hud.regionName}</span>
              <span className="opacity-55">·</span>
              <span className="hud-num opacity-95">{hud.timeLabel}</span>
              <span className="opacity-55">·</span>
              <span className="opacity-95">{hud.weatherLabel}</span>
            </div>
          </div>

          {rpg.boss && <BossHealthBar boss={rpg.boss} />}
        </div>
      )}

      {/* Transient Upper-Center Region / Landmark Discovery Banner */}
      {hud.phase === 'playing' && !overlayBlocking && !rpg.boss && hud.banner && (
        <div
          key={hud.banner.seq}
          className="fixed top-[84px] left-1/2 -translate-x-1/2 text-center pointer-events-none px-4"
        >
          <div
            className="inline-block px-2.5 py-0.5 rounded bg-[#0c101a]/70 text-[10px] font-bold tracking-[0.26em] uppercase"
            style={{ color: hud.banner.accentHex }}
          >
            {hud.banner.subtitle}
          </div>
          <div
            className="font-display font-bold text-xl sm:text-2xl tracking-[0.14em] uppercase text-[#fffaf0] mt-1 whitespace-nowrap"
            style={{ textShadow: '0 3px 14px rgba(0,0,0,0.98), 0 1px 3px rgba(0,0,0,0.98)' }}
          >
            {hud.banner.title}
          </div>
        </div>
      )}

      {/* Top-Right Cluster: Grimoire, Atlas, Soar, Cam, Look, (Practice tools), Mute, Pause */}
      {hud.phase === 'playing' && !overlayBlocking && (
        <div className="fixed top-4 right-4 sm:right-5 flex items-center gap-1 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleGrimoire();
            }}
            aria-label="Open hero grimoire"
            title="Hero Grimoire — Quests, Skills & Gear [I]"
            className={`relative px-2.5 h-9 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${utilBtnCls}`}
          >
            <BookOpen className="w-3.5 h-3.5 text-[#e6b860]" />
            <span>Grimoire [I]</span>
            {rpg.skillPoints > 0 && (
              <span className="w-2 h-2 rounded-full bg-[#ff5a4e]" aria-label="Unspent skill points" />
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMap();
            }}
            aria-label="Open world atlas"
            className={`px-2.5 h-9 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${utilBtnCls}`}
          >
            <MapIcon className="w-3.5 h-3.5" style={{ color: hud.regionAccent }} />
            <span className="hidden sm:inline">Atlas [M]</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleSoar();
            }}
            aria-label="Toggle sky soaring"
            aria-pressed={hud.traversalMode === 'soaring'}
            title="Toggle Sky Soaring [G] or Double-Space"
            className={`px-2 h-9 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hud.traversalMode === 'soaring'
                ? 'bg-[#213347] text-[#e9fbff] border-[#66dcff]'
                : utilBtnCls
            }`}
          >
            <Feather className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{hud.traversalMode === 'soaring' ? 'Fly' : 'Soar'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCameraLock();
            }}
            aria-label="Toggle free mouse camera"
            aria-pressed={hud.shiftLockActive}
            title="Hold Shift + Mouse, Right-Drag, or press Tab"
            className={`px-2 h-9 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hud.shiftLockActive ? 'bg-[#252d40] text-white' : utilBtnCls
            }`}
            style={{ borderColor: hud.shiftLockActive ? elCfg.primaryHex : undefined }}
          >
            {hud.shiftLockActive ? 'Free' : 'Cam'}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleLook();
            }}
            aria-label="Switch visual look"
            title="Switch Visual Style [V]"
            className={`px-2 h-9 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${utilBtnCls}`}
          >
            {isCel ? 'Cel' : 'PBR'}
          </button>

          {!isStory && (
            <>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleBotMode();
                }}
                aria-label="Toggle bot behavior mode"
                className={`px-2 h-9 rounded-lg border text-[11px] font-semibold cursor-pointer ${utilBtnCls}`}
              >
                {hud.botMode === 'calm' ? 'Calm' : 'Spar'}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onAddBot();
                }}
                aria-label="Add practice bot"
                className={`w-9 h-9 rounded-lg border flex items-center justify-center cursor-pointer ${utilBtnCls}`}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRespawnBots();
                }}
                aria-label="Respawn bots"
                className={`w-9 h-9 rounded-lg border flex items-center justify-center cursor-pointer ${utilBtnCls}`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            title={hud.muted ? 'Unmute [N]' : 'Mute [N]'}
            className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${utilBtnCls}`}
          >
            {hud.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause game"
            title="Pause [P]"
            className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${utilBtnCls}`}
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Bottom-Left Transient RPG Notification Toast */}
      {hud.phase === 'playing' && !overlayBlocking && rpg.toast && (
        <div
          key={rpg.toast.seq}
          className="fixed bottom-5 left-5 max-w-[270px] px-3.5 py-2.5 rounded-xl border-l-4 bg-[#111623]/95 border border-white/12 text-[#f7f1e3] shadow-[0_8px_22px_rgba(0,0,0,0.55)] pointer-events-none"
          style={{ borderLeftColor: rpg.toast.accentHex }}
        >
          <div className="text-[11px] font-display font-bold tracking-[0.12em] uppercase" style={{ color: rpg.toast.accentHex }}>
            {rpg.toast.title}
          </div>
          <div className="text-xs text-[#dfd7c7] mt-0.5">{rpg.toast.detail}</div>
        </div>
      )}

      {/* Floating [F] Interact Prompt */}
      {hud.phase === 'playing' && !overlayBlocking && rpg.interactPrompt && (
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onInteract();
          }}
          className="pointer-events-auto fixed bottom-[114px] left-1/2 -translate-x-1/2 flex items-center gap-2.5 px-4 py-2 rounded-xl border-2 bg-[#111623]/96 text-[#fbf5e8] shadow-[0_10px_26px_rgba(0,0,0,0.65)] cursor-pointer hover:bg-[#1a2236]"
          style={{ borderColor: rpg.interactPrompt.accentHex }}
        >
          <span
            className="w-6 h-6 rounded-md font-display font-bold text-xs text-[#121620] flex items-center justify-center shrink-0"
            style={{ backgroundColor: rpg.interactPrompt.accentHex }}
          >
            F
          </span>
          <div className="text-left">
            <div className="text-xs font-bold leading-tight">{rpg.interactPrompt.label}</div>
            <div className="text-[10px] text-[#c2b9a7] leading-tight">{rpg.interactPrompt.sublabel}</div>
          </div>
        </button>
      )}

      {/* Bottom-Center Collapsible Unified Elemental & Ability Dock */}
      {hud.phase === 'playing' && !overlayBlocking && (
        <div
          className="fixed bottom-4 left-1/2 flex flex-col items-center pointer-events-none max-w-[96vw] transition-transform duration-200"
          style={{
            transform: hud.hudCollapsed
              ? 'translate(-50%, calc(100% - 26px))'
              : 'translate(-50%, 0)',
          }}
        >
          <div className="flex items-center gap-1.5 mb-1">
            {isStory && (
              <span
                className={`px-2.5 py-0.5 rounded-t-md border border-b-0 text-[10px] font-semibold tracking-wider uppercase flex items-center gap-1 ${
                  rpg.isBlocking
                    ? 'bg-[#1c334a] border-[#7dd3fc] text-[#e0f4ff]'
                    : utilBtnCls
                }`}
              >
                <Shield className="w-3 h-3 text-[#7dd3fc]" />
                <span>[C] Guard</span>
              </span>
            )}
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleCollapse();
              }}
              aria-label={hud.hudCollapsed ? 'Show controls' : 'Hide controls'}
              className={`pointer-events-auto px-3 py-0.5 rounded-t-md border border-b-0 text-[10px] font-semibold tracking-wider uppercase flex items-center gap-1 cursor-pointer ${utilBtnCls}`}
            >
              {hud.hudCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              <span>{hud.hudCollapsed ? 'Show [H]' : 'Hide [H]'}</span>
            </button>
          </div>

          <div
            className={`pointer-events-auto flex items-center gap-2.5 sm:gap-3.5 px-3 py-2.5 rounded-xl border overflow-x-auto max-w-full ${surfaceCls}`}
          >
            {/* 4 Element Medallions */}
            <div className="flex items-center gap-1.5" role="group" aria-label="Element selection">
              {ELEMENT_ORDER.map((el) => {
                const cfg = ELEMENT_CONFIGS[el];
                const unlocked = !isStory || rpg.unlockedElements.includes(el);
                const active = hud.element === el && unlocked;
                const lockHint = getElementUnlockHint(el);
                return (
                  <button
                    key={el}
                    type="button"
                    tabIndex={-1}
                    disabled={!unlocked}
                    title={unlocked ? `${cfg.label} [${cfg.keyIndex}]` : `Locked — ${lockHint}`}
                    aria-label={unlocked ? `Attune ${cfg.label}` : `${cfg.label} locked (${lockHint})`}
                    aria-pressed={active}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectElement(el);
                    }}
                    className={`relative flex flex-col items-center justify-center w-12 h-14 sm:w-14 sm:h-15 rounded-lg border-2 transition-transform duration-150 shrink-0 ${
                      !unlocked
                        ? 'bg-[#121622]/85 border-white/10 text-[#6d7588] opacity-65 cursor-not-allowed'
                        : active
                          ? isCel
                            ? 'bg-[#1e2432] text-[#faf5ea] -translate-y-0.5 cursor-pointer'
                            : 'bg-[#252d40] text-white -translate-y-0.5 cursor-pointer'
                          : isCel
                            ? 'bg-[#ebe3d3] border-[#a8926d]/45 text-[#303642] hover:bg-white cursor-pointer'
                            : 'bg-[#1b2131] border-[#665b46]/45 text-[#cdc5b5] hover:bg-[#242c40] cursor-pointer'
                    }`}
                    style={{ borderColor: active ? cfg.primaryHex : undefined }}
                  >
                    <span className="absolute top-0.5 left-1 text-[9px] font-bold opacity-75 hud-num">
                      {cfg.keyIndex}
                    </span>
                    {!unlocked && (
                      <Lock
                        className="absolute top-1 right-1 w-3 h-3 text-[#9ea7ba]"
                        aria-hidden="true"
                      />
                    )}
                    <ElementIcon
                      element={el}
                      className={`w-5 h-5 sm:w-6 sm:h-6 ${unlocked ? '' : 'grayscale opacity-50'}`}
                    />
                    <span className="mt-0.5 text-[10px] font-semibold leading-none whitespace-nowrap">
                      {cfg.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              className={`w-px h-11 shrink-0 ${isCel ? 'bg-[#8e6f3d]/35' : 'bg-[#c49852]/30'}`}
              aria-hidden="true"
            />

            {/* 4 Live Ability Slots */}
            <div className="flex items-center gap-1.5" role="group" aria-label="Elemental powers">
              {ABILITY_SLOTS.map((slot) => {
                const spec = elCfg.abilities[slot];
                const cd = hud.cooldowns[slot];
                const maxCd = Math.max(0.01, hud.maxCooldowns[slot]);
                const ratio = Math.max(0, Math.min(1, cd / maxCd));
                const ready = cd <= 0.02;

                return (
                  <button
                    key={slot}
                    type="button"
                    tabIndex={-1}
                    aria-label={`Cast ${spec.name}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onTriggerAbility(slot);
                    }}
                    className={`relative overflow-hidden flex flex-col justify-between px-2.5 py-1.5 rounded-lg border text-left h-14 sm:h-15 min-w-[78px] sm:min-w-[106px] transition-colors cursor-pointer shrink-0 ${
                      isCel
                        ? 'bg-[#ebe3d3] border-[#8e6f3d]/50 hover:bg-white'
                        : 'bg-[#1b2232] border-[#c49852]/40 hover:bg-[#242c42]'
                    }`}
                  >
                    {!ready && (
                      <div
                        className="absolute inset-x-0 bottom-0 bg-black/50 pointer-events-none"
                        style={{ height: `${ratio * 100}%` }}
                      />
                    )}
                    <div className="relative z-10 flex items-center justify-between gap-1.5 w-full">
                      <AbilityGlyph slot={slot} color={ready ? elCfg.primaryHex : '#8b909c'} className="w-4 h-4 shrink-0" />
                      <span className={`text-[9px] font-bold tracking-wider uppercase hud-num ${mutedTextCls}`}>
                        {ready ? spec.keyLabel : `${cd.toFixed(1)}s`}
                      </span>
                    </div>
                    <div className="relative z-10">
                      <div className="text-[11px] font-bold leading-tight truncate max-w-[94px]">
                        {spec.name}
                      </div>
                      <div className={`hidden sm:block text-[9px] leading-tight truncate max-w-[94px] ${mutedTextCls}`}>
                        {spec.role}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Right: Lyra Companion Card + Circular Minimap */}
      {hud.phase === 'playing' && !overlayBlocking && (
        <div className="fixed bottom-4 right-4 sm:right-5 hidden md:flex flex-col items-end gap-2 pointer-events-none">
          {rpg.companion && rpg.companion.active && (
            <div className="w-[172px] px-3 py-2 rounded-xl border border-[#5eead4]/55 bg-[#101921]/94 text-[#e8fbf8] shadow-[0_6px_18px_rgba(0,0,0,0.48)]">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                <span className="text-[#5eead4]">{rpg.companion.name}</span>
                <span className="text-[#a5c9c3]">{rpg.companion.status}</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-[#091016] overflow-hidden">
                <div
                  className="h-full bg-[#5eead4]"
                  style={{ width: `${Math.round((rpg.companion.hp / Math.max(1, rpg.companion.maxHp)) * 100)}%` }}
                />
              </div>
              {rpg.companion.bark && (
                <div className="mt-1 text-[10px] italic text-[#cdeee8] leading-snug">
                  “{rpg.companion.bark}”
                </div>
              )}
            </div>
          )}

          <MiniMap
            playerX={hud.playerX}
            playerZ={hud.playerZ}
            headingDeg={hud.headingDeg}
            blips={rpg.minimapBlips}
            look={hud.look}
            regionAccent={hud.regionAccent}
          />
        </div>
      )}

      {/* Pause Modal */}
      {hud.phase === 'paused' && (
        <div className="fixed inset-0 z-30 bg-black/62 flex items-center justify-center p-4 pointer-events-auto">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pause-title"
            className={`w-full max-w-sm rounded-xl border p-6 ${surfaceCls}`}
          >
            <h2 id="pause-title" className="font-display font-bold text-2xl tracking-[0.12em] uppercase">
              Paused
            </h2>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className={`p-2.5 rounded-lg border ${isCel ? 'bg-[#ebe3d3] border-[#8e6f3d]/35' : 'bg-[#1c2333] border-[#c49852]/25'}`}>
                <div className={`text-[10px] uppercase tracking-wider font-semibold ${mutedTextCls}`}>Level</div>
                <div className="font-display font-bold text-xl hud-num">{rpg.level}</div>
              </div>
              <div className={`p-2.5 rounded-lg border ${isCel ? 'bg-[#ebe3d3] border-[#8e6f3d]/35' : 'bg-[#1c2333] border-[#c49852]/25'}`}>
                <div className={`text-[10px] uppercase tracking-wider font-semibold ${mutedTextCls}`}>Slain</div>
                <div className="font-display font-bold text-xl hud-num">{rpg.enemiesSlain}</div>
              </div>
              <div className={`p-2.5 rounded-lg border ${isCel ? 'bg-[#ebe3d3] border-[#8e6f3d]/35' : 'bg-[#1c2333] border-[#c49852]/25'}`}>
                <div className={`text-[10px] uppercase tracking-wider font-semibold ${mutedTextCls}`}>Parries</div>
                <div className="font-display font-bold text-xl hud-num">{rpg.perfectParries}</div>
              </div>
            </div>
            <p className={`mt-4 text-xs leading-relaxed ${mutedTextCls}`}>
              Hold C to raise Aegis Guard (time right before impact to Perfect Parry). Press F to talk, rescue, or activate checkpoints. Press X for a Vitality Elixir, I for the Grimoire, M for the World Atlas, and G to soar.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={onResume}
                className="w-full py-2.5 rounded-lg font-semibold text-sm cursor-pointer"
                style={{ backgroundColor: elCfg.primaryHex, color: hud.element === 'air' || hud.element === 'stone' ? '#131820' : '#fffaf2' }}
              >
                Resume
              </button>
              <button
                type="button"
                onClick={() => onSetGameMode(isStory ? 'practice' : 'story')}
                className={`w-full py-2 rounded-lg border text-sm font-medium cursor-pointer ${utilBtnCls}`}
              >
                Switch to {isStory ? 'Practice Bot Arena' : 'Story Campaign'}
              </button>
              <button
                type="button"
                onClick={onToggleLook}
                className={`w-full py-2 rounded-lg border text-sm font-medium cursor-pointer ${utilBtnCls}`}
              >
                Switch to {isCel ? 'Realistic PBR' : 'Stylized Cel'}
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className={`w-full py-2 rounded-lg border text-sm font-medium cursor-pointer ${utilBtnCls}`}
              >
                Title Screen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RPG Defeat Modal */}
      {hud.phase === 'gameover' && isStory && rpg.defeat && (
        <div className="fixed inset-0 z-50 bg-[#0b0608]/86 flex items-center justify-center p-5 pointer-events-auto">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="defeat-title"
            className="w-full max-w-md rounded-2xl border-2 border-[#b83232] bg-[#140d11] p-7 text-center text-[#f7eee8] shadow-[0_24px_64px_rgba(0,0,0,0.85)]"
          >
            <Skull className="w-10 h-10 text-[#e64c4c] mx-auto mb-2" />
            <h2
              id="defeat-title"
              className="font-display font-bold text-3xl tracking-[0.18em] uppercase text-[#ff665c]"
            >
              You Have Fallen
            </h2>
            <p className="mt-2 text-sm text-[#e3d3cb]">
              Struck down by <span className="font-bold text-white">{rpg.defeat.slainBy}</span>
            </p>
            {rpg.defeat.bossName && rpg.defeat.bossHpPct !== null && (
              <p className="mt-1 text-xs font-semibold tracking-wider uppercase text-[#f0b48a] hud-num">
                {rpg.defeat.bossName} Remaining: {rpg.defeat.bossHpPct}% HP
              </p>
            )}
            <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-[#1d1318] border border-white/10 text-xs text-[#cbbab2] space-y-1">
              <div>{rpg.defeat.chapterTitle}</div>
              <div>
                Checkpoint: <span className="font-semibold text-[#f5d796]">{rpg.defeat.checkpointName}</span>
              </div>
              <div className="text-[11px] opacity-80">
                All earned XP, level, gear, and quests are preserved.
              </div>
            </div>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={onRespawnCheckpoint}
                className="w-full py-3 rounded-lg font-display font-bold text-sm tracking-[0.14em] uppercase bg-[#d4a353] text-[#121620] hover:brightness-110 cursor-pointer"
              >
                Respawn at Checkpoint
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="w-full py-2.5 rounded-lg border border-white/18 bg-[#1f161b] hover:bg-[#2a1d24] text-xs font-semibold uppercase tracking-wider text-[#e5d8d2] cursor-pointer"
              >
                Title Screen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Practice Mode Defeat Modal */}
      {hud.phase === 'gameover' && (!isStory || !rpg.defeat) && hud.endSnapshot && (
        <div className="fixed inset-0 z-30 bg-black/62 flex items-center justify-center p-4 pointer-events-auto">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="defeat-title"
            className={`w-full max-w-sm rounded-xl border p-6 ${surfaceCls}`}
          >
            <h2 id="defeat-title" className="font-display font-bold text-2xl tracking-[0.12em] uppercase text-[#e05242]">
              Trial Ended
            </h2>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className={`p-2.5 rounded-lg border ${isCel ? 'bg-[#ebe3d3] border-[#8e6f3d]/35' : 'bg-[#1c2333] border-[#c49852]/25'}`}>
                <div className={`text-[10px] uppercase tracking-wider font-semibold ${mutedTextCls}`}>Max Combo</div>
                <div className="font-display font-bold text-xl hud-num">{hud.endSnapshot.maxCombo}</div>
              </div>
              <div className={`p-2.5 rounded-lg border ${isCel ? 'bg-[#ebe3d3] border-[#8e6f3d]/35' : 'bg-[#1c2333] border-[#c49852]/25'}`}>
                <div className={`text-[10px] uppercase tracking-wider font-semibold ${mutedTextCls}`}>Damage</div>
                <div className="font-display font-bold text-xl hud-num">{hud.endSnapshot.totalDamage}</div>
              </div>
              <div className={`p-2.5 rounded-lg border ${isCel ? 'bg-[#ebe3d3] border-[#8e6f3d]/35' : 'bg-[#1c2333] border-[#c49852]/25'}`}>
                <div className={`text-[10px] uppercase tracking-wider font-semibold ${mutedTextCls}`}>Bot KOs</div>
                <div className="font-display font-bold text-xl hud-num">{hud.endSnapshot.botKOs}</div>
              </div>
            </div>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                data-start="true"
                onClick={onRestart}
                className="w-full py-2.5 rounded-lg font-semibold text-sm cursor-pointer"
                style={{ backgroundColor: elCfg.primaryHex, color: hud.element === 'air' || hud.element === 'stone' ? '#131820' : '#fffaf2' }}
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleBotMode();
                  onRestart();
                }}
                className={`w-full py-2 rounded-lg border text-sm font-medium cursor-pointer ${utilBtnCls}`}
              >
                Switch to Calm Practice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* World Atlas Overlay */}
      {hud.phase === 'playing' && hud.mapOpen && (
        <WorldMapModal
          hud={hud}
          onClose={onToggleMap}
          onTravelRegion={onTravelRegion}
          onTravelLandmark={onTravelLandmark}
          onSetTime={onSetTime}
          onSetTimePreset={onSetTimePreset}
          onToggleTimeFlow={onToggleTimeFlow}
          onSetWeather={onSetWeather}
          onTravelObjective={onTravelObjective}
        />
      )}

      {/* Hero Grimoire Overlay */}
      {hud.phase === 'playing' && rpg.grimoireOpen && (
        <RpgGrimoireModal
          rpg={rpg}
          discoveredCount={hud.discoveredIds.length}
          reactionCount={hud.reactionCount}
          onClose={() => onToggleGrimoire()}
          onSelectTab={onSelectGrimoireTab}
          onUpgradeSkill={onUpgradeSkill}
          onEquipItem={onEquipItem}
          onUpdateCustomization={onUpdateCustomization}
          onToggleLyra={onToggleLyra}
          onSetMode={onSetGameMode}
          onTravelObjective={onTravelObjective}
          onReplayChapter={onReplayChapter}
          onClaimSideQuest={onClaimSideQuest}
        />
      )}

      {/* Narrative Dialogue Overlay */}
      {hud.phase === 'playing' && rpg.dialogue && (
        <DialogueModal
          dialogue={rpg.dialogue}
          onAdvance={onAdvanceDialogue}
          onSkip={onSkipDialogue}
        />
      )}

      {/* Chapter Intro / Outro / Ending Cinematic */}
      {hud.phase === 'playing' && rpg.cinematic && (
        <CinematicOverlay
          cinematic={rpg.cinematic}
          onDismiss={onDismissCinematic}
          onNewCampaign={onNewCampaign}
        />
      )}
    </div>
  );
}
