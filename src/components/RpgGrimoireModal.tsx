import {
  BookOpen,
  Check,
  Coins,
  Compass,
  Gem,
  Lock,
  Plus,
  ScrollText,
  Shield,
  Sparkles,
  Swords,
  User,
  Users,
  X,
} from 'lucide-react';
import { ELEMENT_CONFIGS } from '../game/combatMath';
import {
  ANCIENT_ARTIFACTS,
  ARMOR_COLOR_PRESETS,
  BOSS_SPECS,
  CHAPTERS,
  CHARACTER_DOSSIERS,
  CLOTH_COLOR_PRESETS,
  EQUIPMENT_BY_ID,
  HERO_TITLES,
  SIDE_QUESTS,
  TRIM_COLOR_PRESETS,
} from '../game/rpgData';
import { CharacterPortrait } from './CharacterPortrait';
import { getElementUnlockHint, MAX_SKILL_RANK, skillKeyElement } from '../game/rpgRules';
import type {
  GameMode,
  HeroCustomization,
  ItemRarity,
  ItemSlot,
  RpgHudState,
  SkillKey,
} from '../game/rpgTypes';
import { REGIONS } from '../game/worldData';

interface RpgGrimoireModalProps {
  rpg: RpgHudState;
  discoveredCount: number;
  reactionCount: number;
  onClose: () => void;
  onSelectTab: (tab: RpgHudState['grimoireTab']) => void;
  onUpgradeSkill: (key: SkillKey) => void;
  onEquipItem: (itemId: string) => void;
  onUpdateCustomization: (partial: Partial<HeroCustomization>) => void;
  onToggleLyra: () => void;
  onSetMode: (mode: GameMode) => void;
  onTravelObjective: () => void;
  onReplayChapter: (chapterIndex: number) => void;
  onClaimSideQuest: (questId: string) => void;
}

const TABS: Array<{ id: RpgHudState['grimoireTab']; label: string; icon: typeof ScrollText }> = [
  { id: 'quests', label: 'Quests', icon: ScrollText },
  { id: 'character', label: 'Character', icon: User },
  { id: 'inventory', label: 'Inventory', icon: Swords },
  { id: 'artifacts', label: 'Artifacts', icon: Gem },
  { id: 'characters', label: 'Characters', icon: Users },
];

const RARITY_STYLE: Record<ItemRarity, { border: string; label: string }> = {
  common: { border: '#7b8599', label: 'text-[#b7c0d1]' },
  rare: { border: '#4da8ff', label: 'text-[#7ac0ff]' },
  epic: { border: '#b77dff', label: 'text-[#d3adff]' },
  legendary: { border: '#f2b84b', label: 'text-[#ffd882]' },
};

const SKILL_META: Array<{ key: SkillKey; label: string; effect: string }> = [
  { key: 'vitality', label: 'Vitality', effect: '+24 Max HP' },
  { key: 'might', label: 'Might', effect: '+11% All Damage' },
  { key: 'stamina', label: 'Endurance', effect: '+15 Stamina · +4/s Regen' },
  { key: 'fireMastery', label: 'Fire Mastery', effect: '+12% Fire Damage' },
  { key: 'airMastery', label: 'Air Mastery', effect: '+12% Air Damage' },
  { key: 'stoneMastery', label: 'Stone Mastery', effect: '+12% Stone Damage' },
  { key: 'waterMastery', label: 'Water Mastery', effect: '+12% Water Damage' },
];

export function RpgGrimoireModal({
  rpg,
  discoveredCount,
  reactionCount,
  onClose,
  onSelectTab,
  onUpgradeSkill,
  onEquipItem,
  onUpdateCustomization,
  onToggleLyra,
  onSetMode,
  onTravelObjective,
  onReplayChapter,
  onClaimSideQuest,
}: RpgGrimoireModalProps) {
  const activeChapter = CHAPTERS[rpg.chapterIndex] ?? null;

  const getQuestCount = (q: (typeof SIDE_QUESTS)[number]) => {
    if (q.kind === 'discover') return discoveredCount;
    if (q.kind === 'artifacts') return rpg.artifactIds.length;
    if (q.kind === 'reactions') return Math.max(rpg.sideQuestProgress[q.id] ?? 0, reactionCount);
    return rpg.sideQuestProgress[q.id] ?? 0;
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-black/74 flex items-center justify-center p-3 sm:p-6 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="grimoire-title"
        className="w-full max-w-5xl h-[min(86vh,720px)] rounded-2xl border-2 border-[#c49852]/65 bg-[#101521] text-[#f4ede0] shadow-[0_24px_64px_rgba(0,0,0,0.78)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#c49852]/30 bg-[#0d111b]">
          <div className="flex items-center gap-3 min-w-0">
            <BookOpen className="w-5 h-5 text-[#e6b860] shrink-0" />
            <div className="min-w-0">
              <h2 id="grimoire-title" className="font-display font-bold text-lg tracking-[0.14em] uppercase truncate">
                {rpg.customization.heroTitle} · Lv.{rpg.level}
              </h2>
              <div className="flex items-center gap-3 text-[11px] text-[#b4ab99] hud-num">
                <span className="flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-[#f2c96b]" />
                  {rpg.xp}/{rpg.xpNeeded} XP
                </span>
                <span className="flex items-center gap-1">
                  <Coins className="w-3 h-3 text-[#f2c96b]" />
                  {rpg.gold} Gold
                </span>
                {rpg.skillPoints > 0 && (
                  <span className="font-bold text-[#ffd873]">
                    {rpg.skillPoints} Skill Pt Available
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close hero grimoire"
            className="w-9 h-9 rounded-lg border border-[#c49852]/40 bg-[#171f30] hover:bg-[#232e46] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center gap-1 px-4 py-2 border-b border-white/10 bg-[#121826] overflow-x-auto" role="tablist">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = rpg.grimoireTab === tab.id;
            const badge = tab.id === 'character' && rpg.skillPoints > 0;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectTab(tab.id)}
                className={`relative flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-display font-bold tracking-[0.1em] uppercase transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#d4a353] text-[#121620]'
                    : 'text-[#c9c1b1] hover:bg-[#1c2538] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {badge && (
                  <span className="w-2 h-2 rounded-full bg-[#ff5a4e] ml-0.5" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {rpg.grimoireTab === 'quests' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Active Chapter */}
              <div className="lg:col-span-7 space-y-4">
                <div className="rounded-xl border border-[#c49852]/45 bg-[#161d2d] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-bold tracking-[0.2em] uppercase text-[#e6b860]">
                        {activeChapter ? `Main Story · Chapter ${activeChapter.roman} of XII` : 'Main Story Complete'}
                      </div>
                      <h3 className="font-display font-bold text-xl tracking-[0.08em] text-[#fbf5e8] mt-0.5">
                        {activeChapter ? activeChapter.title : 'Keeper of the Four Forces'}
                      </h3>
                      <p className="text-xs text-[#b8af9e] mt-0.5">
                        {activeChapter ? activeChapter.subtitle : 'All twelve chapters cleared. Replay any chapter or continue exploring.'}
                      </p>
                    </div>
                    {activeChapter && rpg.mode === 'story' && (
                      <button
                        type="button"
                        onClick={onTravelObjective}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#d4a353] text-[#121620] text-[11px] font-bold tracking-wider uppercase hover:brightness-110 shrink-0 cursor-pointer"
                      >
                        <Compass className="w-3.5 h-3.5" />
                        <span>Fast Travel</span>
                      </button>
                    )}
                  </div>

                  {activeChapter && (
                    <div className="mt-4 space-y-2">
                      {activeChapter.steps.map((st, idx) => {
                        const done = idx < rpg.stepIndex;
                        const current = idx === rpg.stepIndex;
                        return (
                          <div
                            key={st.id}
                            className={`flex items-start gap-2.5 px-3 py-2 rounded-lg border text-xs ${
                              current
                                ? 'bg-[#202940] border-[#e6b860]/70 text-[#fffaf0]'
                                : done
                                  ? 'bg-[#121926] border-emerald-500/30 text-[#98b4a6] line-through'
                                  : 'bg-[#121723] border-white/8 text-[#7c8496]'
                            }`}
                          >
                            <span
                              className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                                done
                                  ? 'bg-emerald-500 text-[#0c1412]'
                                  : current
                                    ? 'bg-[#e6b860] text-[#121620]'
                                    : 'bg-white/10 text-[#8890a2]'
                              }`}
                            >
                              {done ? <Check className="w-2.5 h-2.5" /> : idx + 1}
                            </span>
                            <div>
                              <div className="font-semibold">{st.objective}</div>
                              {current && <div className="text-[11px] text-[#d5c6a3] mt-0.5">{st.hint}</div>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Side Quests */}
                <div>
                  <h4 className="text-[11px] font-bold tracking-[0.2em] uppercase text-[#c4b9a3] mb-2.5">
                    Side Quests
                  </h4>
                  <div className="space-y-2">
                    {SIDE_QUESTS.map((q) => {
                      const claimed = rpg.claimedSideQuests.includes(q.id);
                      const count = Math.min(q.targetCount, getQuestCount(q));
                      const ready = !claimed && count >= q.targetCount;
                      const pct = Math.round((count / q.targetCount) * 100);
                      return (
                        <div
                          key={q.id}
                          className={`rounded-xl border p-3 ${
                            ready
                              ? 'bg-[#1f273b] border-[#f2c96b]'
                              : 'bg-[#151c2b] border-white/10'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-xs font-bold text-[#fbf4e6]">{q.title}</div>
                              <div className="text-[10px] uppercase tracking-wider text-[#a9a08f]">
                                {q.giverName} · {REGIONS[q.region].shortName}
                              </div>
                            </div>
                            {claimed ? (
                              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase">
                                Claimed
                              </span>
                            ) : ready ? (
                              <button
                                type="button"
                                onClick={() => onClaimSideQuest(q.id)}
                                className="px-3 py-1 rounded-md bg-[#f2c96b] text-[#121620] text-[10px] font-bold uppercase tracking-wider cursor-pointer hover:brightness-110"
                              >
                                Claim Reward
                              </button>
                            ) : (
                              <span className="text-[11px] font-bold hud-num text-[#d8c8a2]">
                                {count}/{q.targetCount}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-[#bbb2a0]">{q.description}</p>
                          <div className="mt-2 h-1.5 rounded-full bg-[#0c1019] overflow-hidden">
                            <div
                              className="h-full"
                              style={{
                                width: `${claimed ? 100 : pct}%`,
                                backgroundColor: claimed ? '#34d399' : '#e6b860',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 12-Chapter Timeline */}
              <div className="lg:col-span-5">
                <h4 className="text-[11px] font-bold tracking-[0.2em] uppercase text-[#c4b9a3] mb-2.5">
                  XII-Chapter Chronicle
                </h4>
                <div className="space-y-1.5">
                  {CHAPTERS.map((ch) => {
                    const completed = rpg.completedChapters.includes(ch.index);
                    const current = ch.index === rpg.chapterIndex && !rpg.campaignComplete;
                    const maxUnlocked = Math.max(rpg.chapterIndex, ...rpg.completedChapters, 0);
                    const unlocked = ch.index <= maxUnlocked + (rpg.completedChapters.includes(maxUnlocked) ? 1 : 0);
                    return (
                      <div
                        key={ch.index}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                          current
                            ? 'bg-[#212b42] border-[#e6b860]'
                            : unlocked
                              ? 'bg-[#151c2b] border-white/12'
                              : 'bg-[#111622] border-white/6 opacity-55'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-display font-bold truncate">
                            {ch.roman}. {ch.title}
                          </div>
                          <div className="text-[10px] text-[#a79e8d]">
                            {REGIONS[ch.region].shortName} · Rec. Lv.{ch.recommendedLevel}
                          </div>
                        </div>
                        {completed ? (
                          <button
                            type="button"
                            onClick={() => onReplayChapter(ch.index)}
                            className="px-2.5 py-1 rounded border border-[#c49852]/45 bg-[#1b2438] hover:bg-[#27334e] text-[10px] font-bold uppercase text-[#f0dca8] shrink-0 cursor-pointer"
                          >
                            Replay
                          </button>
                        ) : current ? (
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#f2c96b] shrink-0">
                            Active
                          </span>
                        ) : unlocked ? (
                          <button
                            type="button"
                            onClick={() => onReplayChapter(ch.index)}
                            className="px-2.5 py-1 rounded bg-[#d4a353] text-[#121620] text-[10px] font-bold uppercase shrink-0 cursor-pointer"
                          >
                            Begin
                          </button>
                        ) : (
                          <Lock className="w-3.5 h-3.5 text-[#757d8f] shrink-0" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {rpg.grimoireTab === 'character' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Skills */}
              <div className="lg:col-span-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-[#e6b860]">
                    Attributes & Mastery
                  </h3>
                  <span className="text-xs font-bold hud-num text-[#ffd873]">
                    Skill Points: {rpg.skillPoints}
                  </span>
                </div>
                <div className="space-y-2">
                  {SKILL_META.map((sk) => {
                    const rank = rpg.skills[sk.key];
                    const reqEl = skillKeyElement(sk.key);
                    const elUnlocked =
                      !reqEl || rpg.mode === 'practice' || rpg.unlockedElements.includes(reqEl);
                    const canUp = elUnlocked && rpg.skillPoints > 0 && rank < MAX_SKILL_RANK;
                    return (
                      <div
                        key={sk.key}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border ${
                          elUnlocked
                            ? 'border-white/10 bg-[#151c2b]'
                            : 'border-white/6 bg-[#111622] opacity-75'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2 text-xs font-bold text-[#fbf5e8]">
                            <span>
                              {sk.label}{' '}
                              <span className="hud-num text-[#e6b860]">
                                {rank}/{MAX_SKILL_RANK}
                              </span>
                            </span>
                            {!elUnlocked && reqEl && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/40 border border-white/10 text-[9px] font-bold uppercase tracking-wider text-[#9ea6b8]">
                                <Lock className="w-2.5 h-2.5" />
                                Locked
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#aba290]">
                            {elUnlocked || !reqEl ? sk.effect : getElementUnlockHint(reqEl)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canUp}
                          onClick={() => onUpgradeSkill(sk.key)}
                          aria-label={elUnlocked ? `Upgrade ${sk.label}` : `${sk.label} locked`}
                          className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors ${
                            canUp
                              ? 'bg-[#d4a353] border-[#ffe099] text-[#121620] hover:brightness-110 cursor-pointer'
                              : 'bg-[#101520] border-white/10 text-[#5d6577] cursor-not-allowed'
                          }`}
                        >
                          {elUnlocked ? <Plus className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Derived Stats & Hero Customization */}
              <div className="lg:col-span-6 space-y-4">
                <div className="rounded-xl border border-[#c49852]/35 bg-[#151c2b] p-4">
                  <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-[#e6b860] mb-3">
                    Combat Totals
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    {[
                      { label: 'Max Vitality', val: `${rpg.stats.maxHp} HP` },
                      { label: 'Max Stamina', val: `${rpg.stats.maxStamina}` },
                      { label: 'Attack Power', val: `${Math.round(rpg.stats.powerMultiplier * 100)}%` },
                      { label: 'Defense', val: `${Math.round(rpg.stats.defenseReduction * 100)}% DR` },
                      { label: 'Crit Chance', val: `${Math.round(rpg.stats.critChance * 100)}%` },
                      { label: 'Perfect Parries', val: `${rpg.perfectParries}` },
                    ].map((row) => (
                      <div key={row.label} className="px-3 py-2 rounded-lg bg-[#0f1420] border border-white/8 flex items-center justify-between">
                        <span className="text-[#aba290]">{row.label}</span>
                        <span className="font-bold hud-num text-[#fbf5e8]">{row.val}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Hero Customization */}
                <div className="rounded-xl border border-[#c49852]/35 bg-[#151c2b] p-4 space-y-3">
                  <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-[#e6b860]">
                    Armor & Mantle Customization
                  </h3>
                  {[
                    { label: 'Armor Plate', list: ARMOR_COLOR_PRESETS, key: 'armorPresetId' as const },
                    { label: 'Tunic & Cloak', list: CLOTH_COLOR_PRESETS, key: 'clothPresetId' as const },
                    { label: 'Metal Trim', list: TRIM_COLOR_PRESETS, key: 'trimPresetId' as const },
                  ].map((group) => (
                    <div key={group.key}>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#b4ab99] mb-1.5">
                        {group.label}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {group.list.map((preset) => {
                          const selected = rpg.customization[group.key] === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => onUpdateCustomization({ [group.key]: preset.id })}
                              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                                selected
                                  ? 'border-[#ffe082] bg-[#242f48] text-white'
                                  : 'border-white/12 bg-[#101624] text-[#c7bfae] hover:bg-[#1b2438]'
                              }`}
                            >
                              <span
                                className="w-3 h-3 rounded-full border border-black/50"
                                style={{ backgroundColor: preset.swatch }}
                              />
                              <span>{preset.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#b4ab99] mb-1.5">
                      Hero Title
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {HERO_TITLES.map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => onUpdateCustomization({ heroTitle: t })}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                            rpg.customization.heroTitle === t
                              ? 'border-[#ffe082] bg-[#242f48] text-[#fff6df]'
                              : 'border-white/12 bg-[#101624] text-[#bfb7a6]'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Companion & Mode Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#151c2b] p-3.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSetMode('story')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase cursor-pointer ${
                        rpg.mode === 'story' ? 'bg-[#d4a353] text-[#121620]' : 'bg-[#0f1420] text-[#b4ab99]'
                      }`}
                    >
                      Story RPG
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetMode('practice')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase cursor-pointer ${
                        rpg.mode === 'practice' ? 'bg-[#d4a353] text-[#121620]' : 'bg-[#0f1420] text-[#b4ab99]'
                      }`}
                    >
                      Practice Arena
                    </button>
                  </div>

                  {rpg.chapterIndex >= 4 && rpg.mode === 'story' && (
                    <button
                      type="button"
                      onClick={onToggleLyra}
                      className="px-3 py-1.5 rounded-lg border border-[#5eead4]/55 bg-[#122629] text-[#a7f3e8] text-xs font-semibold cursor-pointer hover:bg-[#19353a]"
                    >
                      Lyra: {rpg.companion ? 'Assisting' : 'Summon'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {rpg.grimoireTab === 'inventory' && (
            <div className="space-y-5">
              {/* Equipped Slots */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(['weapon', 'armor', 'relic'] as ItemSlot[]).map((slot) => {
                  const id = rpg.equipped[slot];
                  const item = id ? EQUIPMENT_BY_ID[id] : null;
                  const rarity = item ? RARITY_STYLE[item.rarity] : null;
                  return (
                    <div
                      key={slot}
                      className="rounded-xl border-2 bg-[#161d2e] p-3.5"
                      style={{ borderColor: rarity ? rarity.border : 'rgba(255,255,255,0.12)' }}
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.18em] text-[#a9a08f]">
                        <span>Equipped {slot}</span>
                        {slot === 'armor' ? <Shield className="w-3.5 h-3.5" /> : <Swords className="w-3.5 h-3.5" />}
                      </div>
                      {item ? (
                        <>
                          <div className="mt-1 font-display font-bold text-sm text-[#fbf5e8]">{item.name}</div>
                          <div className={`text-[10px] font-bold uppercase ${rarity!.label}`}>{item.rarity}</div>
                          <div className="mt-1.5 text-[11px] text-[#c7bfae]">{item.description}</div>
                        </>
                      ) : (
                        <div className="mt-2 text-xs text-[#70788a] italic">Empty slot</div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Armory Grid */}
              <div>
                <h4 className="text-[11px] font-bold tracking-[0.2em] uppercase text-[#c4b9a3] mb-2.5">
                  Owned Gear ({rpg.inventoryIds.length})
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {rpg.inventoryIds.map((id) => {
                    const item = EQUIPMENT_BY_ID[id];
                    if (!item) return null;
                    const isEquipped = rpg.equipped[item.slot] === id;
                    const rarity = RARITY_STYLE[item.rarity];
                    const bonuses = [
                      item.powerBonus && `+${item.powerBonus}% PWR`,
                      item.hpBonus && `+${item.hpBonus} HP`,
                      item.defenseBonus && `+${item.defenseBonus}% DEF`,
                      item.staminaBonus && `+${item.staminaBonus} STM`,
                      item.critBonus && `+${item.critBonus}% CRIT`,
                    ].filter(Boolean);
                    return (
                      <div
                        key={id}
                        className="rounded-xl border bg-[#141b2a] p-3 flex flex-col justify-between gap-2"
                        style={{ borderColor: rarity.border }}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#fbf5e8]">{item.name}</span>
                            <span className={`text-[9px] font-bold uppercase ${rarity.label}`}>{item.rarity}</span>
                          </div>
                          <div className="text-[10px] uppercase tracking-wider text-[#979082]">{item.slot}</div>
                          <div className="mt-1 text-[11px] text-[#e7d4a5] font-semibold hud-num">
                            {bonuses.join(' · ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isEquipped}
                          onClick={() => onEquipItem(id)}
                          className={`w-full py-1.5 rounded-md text-[11px] font-bold uppercase tracking-wider ${
                            isEquipped
                              ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                              : 'bg-[#d4a353] text-[#121620] hover:brightness-110 cursor-pointer'
                          }`}
                        >
                          {isEquipped ? 'Equipped' : 'Equip'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {rpg.grimoireTab === 'artifacts' && (
            <div>
              <p className="text-xs text-[#bbb2a0] mb-4">
                Each Ancient Artifact permanently grants <span className="text-[#ffd873] font-semibold">+10 Max HP, +4% Attack Power, and +1.5% Defense</span>. Collected: <span className="hud-num font-bold text-white">{rpg.artifactIds.length}/8</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ANCIENT_ARTIFACTS.map((art) => {
                  const found = rpg.artifactIds.includes(art.id);
                  const reg = REGIONS[art.region];
                  return (
                    <div
                      key={art.id}
                      className={`rounded-xl border p-3.5 ${
                        found ? 'bg-[#172034] border-[#e6b860]/70' : 'bg-[#121722] border-white/10 opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-display font-bold text-sm text-[#fbf5e8]">
                          {found ? art.name : 'Unclaimed Relic'}
                        </h4>
                        <span
                          className="text-[10px] font-bold uppercase tracking-wider"
                          style={{ color: reg.accentHex }}
                        >
                          {reg.shortName}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[#beb5a3] leading-relaxed">
                        {found ? art.lore : `Explore ${reg.name} near (${art.x}, ${art.z}) and press F at the glowing pedestal.`}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {rpg.grimoireTab === 'characters' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {CHARACTER_DOSSIERS.map((c) => {
                  const secretUnlocked = c.secret ? rpg.flags[c.secret.flag] : false;
                  return (
                    <div
                      key={c.id}
                      className="rounded-xl border bg-[#151c2b] p-4"
                      style={{ borderColor: `${c.accentHex}70` }}
                    >
                      <div className="flex items-start gap-4">
                        <CharacterPortrait
                          id={c.id}
                          accentHex={c.accentHex}
                          className="w-20 h-24 sm:w-24 sm:h-28 rounded-lg border-2"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline justify-between gap-2 flex-wrap">
                            <h4 className="font-display font-bold text-base tracking-[0.08em]" style={{ color: c.accentHex }}>
                              {c.name}
                            </h4>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#a9a08f]">
                              {c.role}
                            </span>
                          </div>
                          <div className="text-[11px] font-semibold tracking-widest uppercase text-[#d8ceb9]">
                            {c.epithet}
                          </div>
                          <p className="mt-2 text-xs text-[#c7bfae] leading-relaxed">{c.summary}</p>
                        </div>
                      </div>
                      {c.secret && (
                        <div
                          className={`mt-3 px-3 py-2 rounded-lg border text-[11px] ${
                            secretUnlocked
                              ? 'bg-[#221a30] border-[#c084fc]/55 text-[#f0dcff]'
                              : 'bg-[#0f1420] border-white/10 text-[#7d8597] italic'
                          }`}
                        >
                          {secretUnlocked ? c.secret.text : 'Hidden Revelation — advance the campaign to uncover this truth.'}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div>
                <h4 className="text-[11px] font-bold tracking-[0.2em] uppercase text-[#e6b860] mb-3">
                  Major Bosses & Ancient Guardians
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {Object.values(BOSS_SPECS).map((boss, idx) => {
                    const defeated =
                      rpg.completedChapters.includes(idx) ||
                      (boss.unlocksElement ? rpg.unlockedElements.includes(boss.unlocksElement) : false);
                    const weakCfg = ELEMENT_CONFIGS[boss.weakness];
                    const unlockCfg = boss.unlocksElement ? ELEMENT_CONFIGS[boss.unlocksElement] : null;
                    return (
                      <div
                        key={boss.id}
                        className="rounded-xl border bg-[#151c2b] p-4 space-y-2"
                        style={{ borderColor: `${boss.accentHex}65` }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h5 className="font-display font-bold text-sm tracking-[0.08em] uppercase" style={{ color: boss.accentHex }}>
                              {boss.name}
                            </h5>
                            <div className="text-[10px] font-semibold tracking-wider uppercase text-[#c7bca7]">
                              {boss.title} · {boss.arenaName}
                            </div>
                          </div>
                          <span
                            className="px-2 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wider shrink-0"
                            style={{ borderColor: weakCfg.primaryHex, color: weakCfg.secondaryHex }}
                          >
                            Weak: {weakCfg.label}
                          </span>
                        </div>

                        <p className="text-[11px] italic text-[#efe3ca]">{boss.introQuote}</p>
                        <p className="text-xs text-[#c7bfae] leading-relaxed">{boss.backstory}</p>
                        <div className="text-[11px] text-[#aba290]">
                          <span className="font-semibold text-[#dfd5bf]">Personality:</span> {boss.personality}
                        </div>
                        <div className="text-[11px] text-[#aba290]">
                          <span className="font-semibold text-[#dfd5bf]">Ancient Link:</span> {boss.powerConnection}
                        </div>
                        {unlockCfg && (
                          <div className="text-[11px] font-semibold" style={{ color: unlockCfg.secondaryHex }}>
                            Awakens Power: {unlockCfg.label} ({unlockCfg.abilities.ultimate.name})
                          </div>
                        )}
                        <div
                          className={`px-3 py-2 rounded-lg border text-[11px] ${
                            defeated
                              ? 'bg-[#1c1f2e] border-[#e6b860]/50 text-[#f5e8c8]'
                              : 'bg-[#0f1420] border-white/10 text-[#7d8597] italic'
                          }`}
                        >
                          {defeated
                            ? `Post-Defeat Revelation: ${boss.revelationText}`
                            : `Defeat ${boss.name} in Chapter ${CHAPTERS[idx]?.roman ?? idx + 1} to uncover post-battle revelation.`}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
