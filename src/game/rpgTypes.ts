import type { ElementType, RegionId, WeatherType } from './types';

export type GameMode = 'story' | 'practice';

export type EnemyCategory =
  | 'soldier'
  | 'archer'
  | 'dark_knight'
  | 'assassin'
  | 'monster'
  | 'elite_guard';

export type BossRigKind =
  | 'warden'
  | 'stalker'
  | 'construct'
  | 'inquisitor'
  | 'reaver'
  | 'fortress_lord'
  | 'dragon'
  | 'frost_jarl'
  | 'shadow_lyra'
  | 'drakon'
  | 'eclipse_twin'
  | 'malakor';

export type EnemyAiState =
  | 'patrol'
  | 'alert'
  | 'chase'
  | 'search'
  | 'strafe'
  | 'block'
  | 'dodge'
  | 'windup'
  | 'attack'
  | 'special'
  | 'vulnerable'
  | 'recover';

export type StoryCharacterId =
  | 'awakened'
  | 'auren'
  | 'lyra'
  | 'drakon'
  | 'malakor'
  | 'villager';

export type ItemSlot = 'weapon' | 'armor' | 'relic';
export type ItemRarity = 'common' | 'rare' | 'epic' | 'legendary';

export type SkillKey =
  | 'vitality'
  | 'might'
  | 'stamina'
  | 'fireMastery'
  | 'airMastery'
  | 'stoneMastery'
  | 'waterMastery';

export type EndingId = 'balance' | 'throne' | 'ashes';

export interface StoryFlags {
  mercy: number;
  wrath: number;
  truth: number;
  trustLyra: boolean;
  forgaveAuren: boolean;
  secretBloodline: boolean;
  secretSoulSplit: boolean;
}

export interface HeroCustomization {
  armorPresetId: string;
  clothPresetId: string;
  trimPresetId: string;
  heroTitle: string;
}

export interface ColorPreset {
  id: string;
  label: string;
  celHex: string;
  pbrHex: string;
  swatch: string;
}

export interface EquipmentItem {
  id: string;
  name: string;
  slot: ItemSlot;
  rarity: ItemRarity;
  powerBonus: number;
  hpBonus: number;
  defenseBonus: number; // flat % points, e.g. 6 = 6% reduction
  staminaBonus: number;
  critBonus: number; // % points
  elementAffinity?: ElementType;
  elementBonus?: number; // % bonus for matching element
  description: string;
  source: string;
}

export interface AncientArtifactDef {
  id: string;
  name: string;
  region: RegionId;
  x: number;
  y: number;
  z: number;
  element: ElementType;
  bonusText: string;
  lore: string;
}

export interface CheckpointDef {
  id: string;
  name: string;
  region: RegionId;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface EnemyArchetypeSpec {
  category: EnemyCategory;
  label: string;
  baseHp: number;
  moveSpeed: number;
  detectRange: number;
  chaseMaxRange: number;
  preferredRange: number;
  attackRange: number;
  radius: number;
  height: number;
  scale: number;
  knockbackResist: number;
  baseDamage: number;
  windupDuration: number;
  attackCooldown: number;
  xpReward: number;
  goldReward: number;
  canBlock: boolean;
  canDodge: boolean;
  isRanged: boolean;
  poise: number;
  weakness?: ElementType;
  resistance?: ElementType;
  palette: {
    celBody: string;
    celTrim: string;
    pbrBody: string;
    pbrTrim: string;
    glow: string;
  };
}

export interface BossSpec {
  id: string;
  rigKind: BossRigKind;
  name: string;
  title: string;
  arenaName: string;
  backstory: string;
  personality: string;
  powerConnection: string;
  introQuote: string;
  revelationText: string;
  unlocksElement?: ElementType;
  baseHp: number;
  scale: number;
  radius: number;
  height: number;
  moveSpeed: number;
  baseDamage: number;
  specialDamage: number;
  phaseCount: 2 | 3;
  weakness: ElementType;
  resistance?: ElementType;
  xpReward: number;
  goldReward: number;
  dropItemId: string;
  accentHex: string;
  defeatLine: string;
  phaseLines: string[];
}

export interface DialogueChoice {
  id: string;
  label: string;
  hint?: string;
  nextNodeId: string | null;
  flagEffect?: Partial<StoryFlags> & {
    mercyDelta?: number;
    wrathDelta?: number;
    truthDelta?: number;
  };
  finalEndingChoice?: EndingId;
  rewardXp?: number;
  rewardGold?: number;
}

export interface DialogueNode {
  id: string;
  speaker: StoryCharacterId;
  speakerName: string;
  speakerTitle: string;
  mood: 'calm' | 'urgent' | 'mysterious' | 'solemn' | 'fierce' | 'triumphant';
  text: string;
  nextNodeId?: string | null;
  choices?: DialogueChoice[];
}

export interface DialogueScript {
  id: string;
  startNodeId: string;
  nodes: Record<string, DialogueNode>;
}

export type ChapterStepKind =
  | 'reach'
  | 'talk'
  | 'seal_element'
  | 'defeat_wave'
  | 'rescue'
  | 'defeat_boss';

export interface WaveSpawnDef {
  category: EnemyCategory;
  count: number;
  levelOffset?: number;
  title?: string;
}

export interface SealPointDef {
  id: string;
  label: string;
  element: ElementType;
  x: number;
  z: number;
  y?: number;
}

export interface RescuePointDef {
  id: string;
  name: string;
  x: number;
  z: number;
  y?: number;
}

export interface ChapterStepDef {
  id: string;
  kind: ChapterStepKind;
  objective: string;
  hint: string;
  region: RegionId;
  x: number;
  z: number;
  y?: number;
  radius?: number;
  npcId?: StoryCharacterId;
  dialogueId?: string;
  seals?: SealPointDef[];
  waves?: WaveSpawnDef[];
  rescues?: RescuePointDef[];
  bossId?: string;
  bossArenaX?: number;
  bossArenaZ?: number;
  bossArenaY?: number;
  checkpointName?: string;
}

export interface ChapterDef {
  index: number;
  number: number;
  roman: string;
  title: string;
  subtitle: string;
  region: RegionId;
  recommendedLevel: number;
  timeOfDay: number;
  weather: WeatherType;
  lyraActive: boolean;
  startX: number;
  startY: number;
  startZ: number;
  startYaw: number;
  introQuote: string;
  introBody: string;
  outroTitle: string;
  outroBody: string;
  rewardXp: number;
  rewardGold: number;
  rewardSkillPoints: number;
  rewardItemId?: string;
  steps: ChapterStepDef[];
}

export type SideQuestKind = 'slay' | 'discover' | 'artifacts' | 'reactions' | 'elites';

export interface SideQuestDef {
  id: string;
  title: string;
  giver: StoryCharacterId;
  giverName: string;
  category: 'character' | 'exploration' | 'hidden' | 'bounty';
  region: RegionId;
  description: string;
  kind: SideQuestKind;
  targetCount: number;
  targetCategory?: EnemyCategory;
  targetRegion?: RegionId;
  rewardXp: number;
  rewardGold: number;
  rewardItemId?: string;
  unlockChapter: number;
}

export interface CharacterDossierDef {
  id: StoryCharacterId;
  name: string;
  epithet: string;
  role: string;
  accentHex: string;
  summary: string;
  secret?: {
    flag: 'secretBloodline' | 'secretSoulSplit';
    text: string;
  };
  unlockChapter: number;
}

export interface RpgSaveData {
  version: 1;
  hasStartedCampaign: boolean;
  chapterIndex: number; // 0..11, 12 = campaign complete (free roam)
  stepIndex: number;
  completedChapters: number[];
  unlockedElements: ElementType[];
  level: number;
  xp: number;
  skillPoints: number;
  gold: number;
  elixirs: number;
  maxElixirs: number;
  skills: Record<SkillKey, number>;
  equipped: Record<ItemSlot, string | null>;
  inventoryIds: string[];
  artifactIds: string[];
  activatedCheckpoints: string[];
  lastCheckpointId: string;
  sideQuestProgress: Record<string, number>;
  claimedSideQuests: string[];
  flags: StoryFlags;
  customization: HeroCustomization;
  lyraFollowing: boolean;
  endingReached: EndingId | null;
  enemiesSlain: number;
  bossesSlain: number;
  deaths: number;
  perfectParries: number;
}

export interface DerivedHeroStats {
  maxHp: number;
  maxStamina: number;
  staminaRegen: number;
  powerMultiplier: number;
  defenseReduction: number; // 0..0.68
  critChance: number; // 0..0.55
  elementMultipliers: Record<ElementType, number>;
}

export interface ActiveBossHud {
  id: string;
  name: string;
  title: string;
  arenaName: string;
  hp: number;
  maxHp: number;
  ghostHp: number;
  phase: number;
  phaseCount: 2 | 3;
  weakness: ElementType;
  accentHex: string;
  staggerRatio: number; // 0..1
  vulnerable: boolean;
  castingLabel: string | null;
  burning: boolean;
  soaked: boolean;
  stunned: boolean;
}

export interface ActiveAwakeningHud {
  stage: 'dissolve' | 'reveal' | 'trial';
  element: ElementType;
  powerTitle: string;
  powerLabel: string;
  keyIndex: number;
  abilityHint: string;
  bossName: string;
  arenaName: string;
  revelationText: string;
  targetsHit: number;
  targetsTotal: number;
  accentHex: string;
}

export interface ActiveDialogueHud {
  scriptId: string;
  node: DialogueNode;
  stepProgress?: string;
}

export interface ActiveCinematicHud {
  kind: 'chapter_intro' | 'chapter_outro' | 'ending';
  kicker: string;
  title: string;
  subtitle: string;
  quote?: string;
  body: string;
  accentHex: string;
  rewards?: {
    xp: number;
    gold: number;
    skillPoints?: number;
    itemName?: string;
  };
  endingId?: EndingId;
  stats?: {
    level: number;
    enemiesSlain: number;
    bossesSlain: number;
    artifacts: number;
    perfectParries: number;
    deaths: number;
  };
  ctaLabel: string;
}

export interface InteractPromptHud {
  label: string;
  sublabel: string;
  kind: 'npc' | 'checkpoint' | 'artifact' | 'survivor' | 'seal' | 'door';
  accentHex: string;
}

export interface MinimapBlip {
  id: string;
  kind: 'enemy' | 'boss' | 'npc' | 'companion' | 'checkpoint' | 'artifact' | 'objective' | 'seal' | 'survivor';
  dx: number; // normalized -1..1 relative to radar radius
  dz: number;
  color: string;
  label?: string;
}

export interface CompanionHud {
  name: string;
  active: boolean;
  hp: number;
  maxHp: number;
  status: string;
  bark: string | null;
}

export interface DefeatSnapshot {
  slainBy: string;
  chapterTitle: string;
  checkpointName: string;
  bossName: string | null;
  bossHpPct: number | null;
  level: number;
  deaths: number;
}

export interface RpgHudState {
  mode: GameMode;
  grimoireOpen: boolean;
  grimoireTab: 'quests' | 'character' | 'inventory' | 'artifacts' | 'characters';
  level: number;
  xp: number;
  xpNeeded: number;
  skillPoints: number;
  gold: number;
  elixirs: number;
  maxElixirs: number;
  stamina: number;
  maxStamina: number;
  isBlocking: boolean;
  hasSave: boolean;
  campaignComplete: boolean;
  chapterIndex: number;
  chapterNumber: number;
  chapterRoman: string;
  chapterTitle: string;
  stepIndex: number;
  stepCount: number;
  objectiveText: string;
  objectiveHint: string;
  objectiveRegion: RegionId;
  objectiveDistance: number;
  objectiveX: number;
  objectiveZ: number;
  objectiveSubProgress: string | null;
  objectiveScreen: { visible: boolean; x: number; y: number; distance: number } | null;
  completedChapters: number[];
  unlockedElements: ElementType[];
  lastCheckpointName: string;
  activatedCheckpoints: string[];
  skills: Record<SkillKey, number>;
  stats: DerivedHeroStats;
  equipped: Record<ItemSlot, string | null>;
  inventoryIds: string[];
  artifactIds: string[];
  sideQuestProgress: Record<string, number>;
  claimedSideQuests: string[];
  flags: StoryFlags;
  customization: HeroCustomization;
  companion: CompanionHud | null;
  boss: ActiveBossHud | null;
  awakening: ActiveAwakeningHud | null;
  dialogue: ActiveDialogueHud | null;
  cinematic: ActiveCinematicHud | null;
  interactPrompt: InteractPromptHud | null;
  defeat: DefeatSnapshot | null;
  minimapBlips: MinimapBlip[];
  toast: { title: string; detail: string; accentHex: string; seq: number } | null;
  endingReached: EndingId | null;
  enemiesSlain: number;
  bossesSlain: number;
  deaths: number;
  perfectParries: number;
}
