import type {
  DerivedHeroStats,
  EndingId,
  EnemyCategory,
  GameMode,
  ItemSlot,
  RpgSaveData,
  SkillKey,
  StoryFlags,
} from './rpgTypes';
import { ELEMENT_CONFIGS, ELEMENT_ORDER, PLAYER_MAX_HP } from './combatMath';
import { EQUIPMENT_BY_ID, LOOT_POOLS } from './rpgData';
import type { ElementType } from './types';

export const RPG_SAVE_STORAGE_KEY = 'primordial_forgotten_realms_rpg_v1';
export const BASE_MAX_STAMINA = 100;
export const BASE_STAMINA_REGEN = 28;
export const PERFECT_PARRY_WINDOW = 0.28;
export const BLOCK_DAMAGE_MULTIPLIER = 0.28;
export const BLOCK_STAMINA_RATIO = 0.62;
export const DASH_STAMINA_COST = 20;
export const ELIXIR_HEAL_RATIO = 0.58;
export const MAX_SKILL_RANK = 8;

export function xpForLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  return Math.round(120 + (lv - 1) * 95 + Math.pow(lv - 1, 1.48) * 32);
}

export function grantXp(
  level: number,
  xp: number,
  skillPoints: number,
  amount: number,
): { level: number; xp: number; skillPoints: number; levelsGained: number } {
  const safeGain = Math.max(0, Math.round(amount));
  let nextLevel = Math.max(1, Math.floor(level));
  let nextXp = Math.max(0, Math.round(xp)) + safeGain;
  let nextSp = Math.max(0, Math.floor(skillPoints));
  let levelsGained = 0;

  while (nextLevel < 40) {
    const req = xpForLevel(nextLevel);
    if (nextXp < req) break;
    nextXp -= req;
    nextLevel += 1;
    nextSp += 2;
    levelsGained += 1;
  }

  return { level: nextLevel, xp: nextXp, skillPoints: nextSp, levelsGained };
}

export function computeDerivedStats(
  save: Pick<RpgSaveData, 'level' | 'skills' | 'equipped' | 'artifactIds'>,
): DerivedHeroStats {
  const lvOffset = Math.max(0, save.level - 1);
  let hpBonus = lvOffset * 16 + save.skills.vitality * 24;
  let staminaBonus = lvOffset * 4 + save.skills.stamina * 15;
  let powerBonusPct = lvOffset * 7 + save.skills.might * 11;
  let defensePct = lvOffset * 1.1;
  let critPct = 6 + lvOffset * 0.4;

  const elementPct: Record<ElementType, number> = {
    fire: save.skills.fireMastery * 12,
    air: save.skills.airMastery * 12,
    stone: save.skills.stoneMastery * 12,
    water: save.skills.waterMastery * 12,
  };

  const slots: ItemSlot[] = ['weapon', 'armor', 'relic'];
  for (const slot of slots) {
    const id = save.equipped[slot];
    if (!id) continue;
    const item = EQUIPMENT_BY_ID[id];
    if (!item) continue;
    hpBonus += item.hpBonus;
    staminaBonus += item.staminaBonus;
    powerBonusPct += item.powerBonus;
    defensePct += item.defenseBonus;
    critPct += item.critBonus;
    if (item.elementAffinity && item.elementBonus) {
      elementPct[item.elementAffinity] += item.elementBonus;
    }
  }

  // Every collected ancient artifact permanently empowers The Awakened
  const artCount = save.artifactIds.length;
  hpBonus += artCount * 10;
  powerBonusPct += artCount * 4;
  defensePct += artCount * 1.5;

  return {
    maxHp: Math.round(PLAYER_MAX_HP + hpBonus),
    maxStamina: Math.round(BASE_MAX_STAMINA + staminaBonus),
    staminaRegen: BASE_STAMINA_REGEN + save.skills.stamina * 4,
    powerMultiplier: 1 + powerBonusPct / 100,
    defenseReduction: Math.min(0.68, Math.max(0, defensePct / 100)),
    critChance: Math.min(0.55, Math.max(0, critPct / 100)),
    elementMultipliers: {
      fire: 1 + elementPct.fire / 100,
      air: 1 + elementPct.air / 100,
      stone: 1 + elementPct.stone / 100,
      water: 1 + elementPct.water / 100,
    },
  };
}

export interface IncomingDamageResult {
  damage: number;
  staminaLoss: number;
  blocked: boolean;
  parried: boolean;
  guardBroken: boolean;
}

/**
 * Computes real incoming damage to the player. Never clamps player HP to 1 —
 * enemies and bosses can always defeat the player if attacks are not dodged or parried.
 */
export function computeIncomingPlayerDamage(
  rawDamage: number,
  defenseReduction: number,
  currentStamina: number,
  isBlocking: boolean,
  blockHeldSeconds: number,
  unblockable = false,
): IncomingDamageResult {
  const afterDefense = Math.max(1, Math.round(rawDamage * (1 - Math.min(0.68, defenseReduction))));

  if (!isBlocking || unblockable) {
    return {
      damage: afterDefense,
      staminaLoss: 0,
      blocked: false,
      parried: false,
      guardBroken: false,
    };
  }

  if (blockHeldSeconds <= PERFECT_PARRY_WINDOW && currentStamina >= 5) {
    return {
      damage: 0,
      staminaLoss: 0,
      blocked: true,
      parried: true,
      guardBroken: false,
    };
  }

  const staminaNeeded = Math.max(8, Math.round(afterDefense * BLOCK_STAMINA_RATIO));
  if (currentStamina >= staminaNeeded) {
    return {
      damage: Math.max(1, Math.round(afterDefense * BLOCK_DAMAGE_MULTIPLIER)),
      staminaLoss: staminaNeeded,
      blocked: true,
      parried: false,
      guardBroken: false,
    };
  }

  // Guard break: partial reduction, drains stamina completely
  return {
    damage: Math.max(1, Math.round(afterDefense * 0.72)),
    staminaLoss: Math.max(0, Math.round(currentStamina)),
    blocked: true,
    parried: false,
    guardBroken: true,
  };
}

export function applyLethalDamage(currentHp: number, damage: number): { hp: number; dead: boolean } {
  const next = Math.max(0, Math.round(currentHp - Math.max(0, damage)));
  return { hp: next, dead: next <= 0 };
}

export function computeEnemyWeaknessMultiplier(
  incoming: ElementType,
  opts: {
    weakness?: ElementType;
    resistance?: ElementType;
    isVulnerable?: boolean;
    isBlocking?: boolean;
    isHeavy?: boolean;
    hasReaction?: boolean;
  },
): { multiplier: number; guardBroken: boolean; affinity: 'weak' | 'resist' | 'neutral' } {
  let multiplier = 1.0;
  let affinity: 'weak' | 'resist' | 'neutral' = 'neutral';
  let guardBroken = false;

  if (opts.weakness === incoming) {
    multiplier *= 1.42;
    affinity = 'weak';
  } else if (opts.resistance === incoming) {
    multiplier *= 0.72;
    affinity = 'resist';
  }

  if (opts.isBlocking) {
    // Stone abilities, heavy bursts/ultimates, or elemental reactions shatter shields
    if (incoming === 'stone' || opts.isHeavy || opts.hasReaction) {
      guardBroken = true;
      multiplier *= 1.1;
    } else {
      multiplier *= 0.34;
    }
  }

  if (opts.isVulnerable) {
    multiplier *= 1.62;
  }

  return { multiplier, guardBroken, affinity };
}

export function evaluateBossPhase(
  hp: number,
  maxHp: number,
  phaseCount: 2 | 3,
): number {
  const ratio = maxHp > 0 ? hp / maxHp : 0;
  if (phaseCount === 2) {
    return ratio <= 0.5 ? 2 : 1;
  }
  if (ratio <= 0.35) return 3;
  if (ratio <= 0.68) return 2;
  return 1;
}

export function scaleEnemyStat(base: number, level: number, growthPerLevel: number): number {
  const lv = Math.max(1, Math.floor(level));
  return Math.round(base * (1 + (lv - 1) * growthPerLevel));
}

export function resolveEndingId(flags: StoryFlags, finalChoice?: EndingId): EndingId {
  if (finalChoice) return finalChoice;
  if (flags.wrath >= flags.mercy + 2) return 'ashes';
  if (flags.trustLyra && flags.forgaveAuren) return 'balance';
  return 'throne';
}

export function rollEnemyLoot(
  category: EnemyCategory,
  ownedIds: readonly string[],
  roll01: number,
): { itemId: string | null; elixirDrop: boolean } {
  const r = Math.max(0, Math.min(0.9999, roll01));
  const eliteLike = category === 'dark_knight' || category === 'elite_guard' || category === 'monster';
  const elixirChance = eliteLike ? 0.42 : 0.2;
  const itemChance = eliteLike ? 0.34 : 0.14;

  const ownedSet = new Set(ownedIds);
  let itemId: string | null = null;
  if (r < itemChance) {
    const pool = eliteLike ? [...LOOT_POOLS.epic, ...LOOT_POOLS.rare] : [...LOOT_POOLS.common, ...LOOT_POOLS.rare];
    const unowned = pool.filter((id) => !ownedSet.has(id));
    if (unowned.length > 0) {
      const idx = Math.floor((r / itemChance) * unowned.length) % unowned.length;
      itemId = unowned[idx];
    }
  }
  const elixirDrop = (r * 7.31) % 1 < elixirChance;
  return { itemId, elixirDrop };
}

export function getElementDisplayName(el: ElementType): string {
  return ELEMENT_CONFIGS[el]?.label ?? el;
}

export function getElementUnlockHint(el: ElementType): string {
  switch (el) {
    case 'fire':
      return 'Awakened at Sunstone Terrace (Chapter I)';
    case 'water':
      return 'Defeat Thornmaw Stalker (Chapter II)';
    case 'air':
      return 'Defeat Tempest Reaver Kael (Chapter V)';
    case 'stone':
      return 'Defeat Warden-Captain Vorgrimm (Chapter VI)';
  }
}

export function skillKeyElement(key: SkillKey): ElementType | null {
  switch (key) {
    case 'fireMastery':
      return 'fire';
    case 'airMastery':
      return 'air';
    case 'stoneMastery':
      return 'stone';
    case 'waterMastery':
      return 'water';
    default:
      return null;
  }
}

export function normalizeUnlockedElements(raw: unknown): ElementType[] {
  const valid = new Set<ElementType>(['fire']);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item === 'fire' || item === 'air' || item === 'stone' || item === 'water') {
        valid.add(item);
      }
    }
  }
  return ELEMENT_ORDER.filter((el) => valid.has(el));
}

export function unlockedElementsForChapter(
  chapterIndex: number,
  completedChapters: readonly number[] = [],
): ElementType[] {
  const set = new Set<ElementType>(['fire']);
  const done = new Set(completedChapters);
  if (done.has(1) || chapterIndex >= 2) set.add('water');
  if (done.has(4) || chapterIndex >= 5) set.add('air');
  if (done.has(5) || chapterIndex >= 6) set.add('stone');
  return ELEMENT_ORDER.filter((el) => set.has(el));
}

export function isElementUnlocked(
  save: Pick<RpgSaveData, 'unlockedElements'>,
  el: ElementType,
  mode: GameMode = 'story',
): boolean {
  if (mode === 'practice') return true;
  if (el === 'fire') return true;
  return save.unlockedElements.includes(el);
}

export function unlockElementInSave(
  save: RpgSaveData,
  el: ElementType,
): { unlocked: boolean; next: RpgSaveData } {
  if (save.unlockedElements.includes(el)) {
    return { unlocked: false, next: save };
  }
  const nextList = normalizeUnlockedElements([...save.unlockedElements, el]);
  return {
    unlocked: true,
    next: {
      ...save,
      unlockedElements: nextList,
    },
  };
}

export function createDefaultRpgSave(): RpgSaveData {
  return {
    version: 1,
    hasStartedCampaign: false,
    chapterIndex: 0,
    stepIndex: 0,
    completedChapters: [],
    unlockedElements: ['fire'],
    level: 1,
    xp: 0,
    skillPoints: 1,
    gold: 60,
    elixirs: 3,
    maxElixirs: 4,
    skills: {
      vitality: 0,
      might: 0,
      stamina: 0,
      fireMastery: 0,
      airMastery: 0,
      stoneMastery: 0,
      waterMastery: 0,
    },
    equipped: {
      weapon: 'wpn_weathered_gauntlets',
      armor: 'arm_traveler_mail',
      relic: null,
    },
    inventoryIds: ['wpn_weathered_gauntlets', 'arm_traveler_mail'],
    artifactIds: [],
    activatedCheckpoints: ['cp_eldoria'],
    lastCheckpointId: 'cp_eldoria',
    sideQuestProgress: {},
    claimedSideQuests: [],
    flags: {
      mercy: 0,
      wrath: 0,
      truth: 0,
      trustLyra: true,
      forgaveAuren: true,
      secretBloodline: false,
      secretSoulSplit: false,
    },
    customization: {
      armorPresetId: 'steel',
      clothPresetId: 'obsidian',
      trimPresetId: 'gold',
      heroTitle: 'The Awakened',
    },
    lyraFollowing: false,
    endingReached: null,
    enemiesSlain: 0,
    bossesSlain: 0,
    deaths: 0,
    perfectParries: 0,
  };
}

export function upgradeSkillPoint(
  save: RpgSaveData,
  key: SkillKey,
): { ok: boolean; next: RpgSaveData } {
  const elem = skillKeyElement(key);
  if (elem && !save.unlockedElements.includes(elem)) {
    return { ok: false, next: save };
  }
  if (save.skillPoints <= 0 || save.skills[key] >= MAX_SKILL_RANK) {
    return { ok: false, next: save };
  }
  return {
    ok: true,
    next: {
      ...save,
      skillPoints: save.skillPoints - 1,
      skills: {
        ...save.skills,
        [key]: save.skills[key] + 1,
      },
    },
  };
}

export function sanitizeRpgSave(raw: unknown): RpgSaveData {
  const base = createDefaultRpgSave();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<RpgSaveData>;

  const clampNum = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.floor(v))) : fb;

  const strArr = (v: unknown, fb: string[]) =>
    Array.isArray(v) ? Array.from(new Set(v.filter((x): x is string => typeof x === 'string'))) : fb;

  const skills: Record<SkillKey, number> = { ...base.skills };
  if (obj.skills && typeof obj.skills === 'object') {
    for (const k of Object.keys(base.skills) as SkillKey[]) {
      skills[k] = clampNum(obj.skills[k], 0, MAX_SKILL_RANK, 0);
    }
  }

  const inventoryIds = strArr(obj.inventoryIds, base.inventoryIds).filter((id) => Boolean(EQUIPMENT_BY_ID[id]));
  if (inventoryIds.length === 0) inventoryIds.push('wpn_weathered_gauntlets', 'arm_traveler_mail');

  const validEquip = (id: unknown, slot: ItemSlot, fb: string | null) =>
    typeof id === 'string' && EQUIPMENT_BY_ID[id]?.slot === slot && inventoryIds.includes(id) ? id : fb;

  const sideQuestProgress: Record<string, number> = {};
  if (obj.sideQuestProgress && typeof obj.sideQuestProgress === 'object') {
    for (const [k, v] of Object.entries(obj.sideQuestProgress)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        sideQuestProgress[k] = Math.floor(v);
      }
    }
  }

  const flags: StoryFlags = {
    mercy: clampNum(obj.flags?.mercy, 0, 50, 0),
    wrath: clampNum(obj.flags?.wrath, 0, 50, 0),
    truth: clampNum(obj.flags?.truth, 0, 50, 0),
    trustLyra: typeof obj.flags?.trustLyra === 'boolean' ? obj.flags.trustLyra : true,
    forgaveAuren: typeof obj.flags?.forgaveAuren === 'boolean' ? obj.flags.forgaveAuren : true,
    secretBloodline: Boolean(obj.flags?.secretBloodline),
    secretSoulSplit: Boolean(obj.flags?.secretSoulSplit),
  };

  const endingReached: EndingId | null =
    obj.endingReached === 'balance' || obj.endingReached === 'throne' || obj.endingReached === 'ashes'
      ? obj.endingReached
      : null;

  const chapterIndex = clampNum(obj.chapterIndex, 0, 12, 0);
  const completedChapters = Array.isArray(obj.completedChapters)
    ? Array.from(new Set(obj.completedChapters.filter((n): n is number => typeof n === 'number' && n >= 0 && n < 12)))
    : [];
  const unlockedElements = Array.isArray(obj.unlockedElements)
    ? normalizeUnlockedElements(obj.unlockedElements)
    : unlockedElementsForChapter(chapterIndex, completedChapters);

  return {
    version: 1,
    hasStartedCampaign: Boolean(obj.hasStartedCampaign),
    chapterIndex,
    stepIndex: clampNum(obj.stepIndex, 0, 10, 0),
    completedChapters,
    unlockedElements,
    level: clampNum(obj.level, 1, 40, 1),
    xp: clampNum(obj.xp, 0, 100000, 0),
    skillPoints: clampNum(obj.skillPoints, 0, 99, base.skillPoints),
    gold: clampNum(obj.gold, 0, 9999999, base.gold),
    elixirs: clampNum(obj.elixirs, 0, 10, base.elixirs),
    maxElixirs: clampNum(obj.maxElixirs, 3, 10, base.maxElixirs),
    skills,
    equipped: {
      weapon: validEquip(obj.equipped?.weapon, 'weapon', inventoryIds.includes('wpn_weathered_gauntlets') ? 'wpn_weathered_gauntlets' : null),
      armor: validEquip(obj.equipped?.armor, 'armor', inventoryIds.includes('arm_traveler_mail') ? 'arm_traveler_mail' : null),
      relic: validEquip(obj.equipped?.relic, 'relic', null),
    },
    inventoryIds,
    artifactIds: strArr(obj.artifactIds, []),
    activatedCheckpoints: strArr(obj.activatedCheckpoints, ['cp_eldoria']),
    lastCheckpointId: typeof obj.lastCheckpointId === 'string' ? obj.lastCheckpointId : 'cp_eldoria',
    sideQuestProgress,
    claimedSideQuests: strArr(obj.claimedSideQuests, []),
    flags,
    customization: {
      armorPresetId: typeof obj.customization?.armorPresetId === 'string' ? obj.customization.armorPresetId : 'steel',
      clothPresetId: typeof obj.customization?.clothPresetId === 'string' ? obj.customization.clothPresetId : 'obsidian',
      trimPresetId: typeof obj.customization?.trimPresetId === 'string' ? obj.customization.trimPresetId : 'gold',
      heroTitle: typeof obj.customization?.heroTitle === 'string' ? obj.customization.heroTitle.slice(0, 28) : 'The Awakened',
    },
    lyraFollowing: Boolean(obj.lyraFollowing),
    endingReached,
    enemiesSlain: clampNum(obj.enemiesSlain, 0, 999999, 0),
    bossesSlain: clampNum(obj.bossesSlain, 0, 999999, 0),
    deaths: clampNum(obj.deaths, 0, 999999, 0),
    perfectParries: clampNum(obj.perfectParries, 0, 999999, 0),
  };
}
