import type { OpeningCinematicStateHud } from './openingCinematicData';
import type { RpgHudState } from './rpgTypes';

export type ElementType = 'fire' | 'air' | 'stone' | 'water';

export type VisualLook = 'cel' | 'pbr';

export type BotMode = 'calm' | 'sparring';

export type GamePhase = 'title' | 'opening_cinematic' | 'playing' | 'paused' | 'gameover';

export type AbilitySlot = 'primary' | 'burst' | 'ultimate' | 'dash';

export type BotArchetype = 'striker' | 'bulwark' | 'skirmisher';

export type ReactionType = 'vaporize' | 'firestorm' | 'shatter' | 'meteor_slam';

export type StatusKey = 'burning' | 'soaked' | 'stunned';

export type RegionId =
  | 'eldoria'
  | 'forest'
  | 'floating'
  | 'dragon'
  | 'frozen'
  | 'desert'
  | 'sunken'
  | 'shadow';

export type WeatherType =
  | 'clear'
  | 'rain'
  | 'storm'
  | 'snow'
  | 'fog'
  | 'sandstorm'
  | 'aurora';

export type TimePreset = 'dawn' | 'day' | 'dusk' | 'night';

export type LandmarkCategory =
  | 'capital'
  | 'fortress'
  | 'temple'
  | 'ruin'
  | 'cave'
  | 'settlement'
  | 'wonder'
  | 'shrine';

export type TraversalMode = 'ground' | 'airborne' | 'soaring' | 'swimming';

export interface RegionDef {
  id: RegionId;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  centerX: number;
  centerZ: number;
  radius: number;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  spawnYaw: number;
  accentHex: string;
  mapColor: string;
  defaultWeather: WeatherType;
}

export interface LandmarkDef {
  id: string;
  region: RegionId;
  name: string;
  category: LandmarkCategory;
  x: number;
  y: number;
  z: number;
  yaw?: number;
  discoverRadius: number;
  lore: string;
  isFastTravel: boolean;
}

export interface CompassPin {
  id: string;
  name: string;
  category: LandmarkCategory | 'quest';
  offsetNorm: number; // -1..1 across visible compass FOV
  distance: number;
  color: string;
  discovered: boolean;
  isRegion: boolean;
}

export interface AbilitySpec {
  slot: AbilitySlot;
  keyLabel: string;
  name: string;
  role: string;
  cooldown: number;
  damage: number;
  windup: number;
  active: number;
  recovery: number;
  hitstop: number;
  trauma: number;
  knockback: number;
  lift: number;
  range: number;
  radius: number;
}

export interface ElementConfig {
  id: ElementType;
  keyIndex: number;
  label: string;
  title: string;
  primaryHex: string;
  secondaryHex: string;
  coreHex: string;
  celAccent: number;
  pbrAccent: number;
  glowColor: number;
  abilities: Record<AbilitySlot, AbilitySpec>;
}

export interface FloatingCallout {
  id: number;
  text: string;
  subtext?: string;
  x: number;
  y: number;
  color: string;
  isReaction: boolean;
  isHeavy: boolean;
}

export interface BotBarOverlay {
  id: number;
  name: string;
  archetype: BotArchetype;
  categoryLabel?: string;
  level?: number;
  isBlocking?: boolean;
  alertState?: 'patrol' | 'alert' | 'chase' | 'search';
  weakness?: ElementType;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  ghostHp: number;
  burning: boolean;
  soaked: boolean;
  stunned: boolean;
  airborne: boolean;
}

export interface EndRunSnapshot {
  maxCombo: number;
  totalDamage: number;
  botKOs: number;
  reactions: number;
}

export interface RegionBanner {
  title: string;
  subtitle: string;
  accentHex: string;
  kind: 'region' | 'landmark';
  seq: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  look: VisualLook;
  botMode: BotMode;
  element: ElementType;
  muted: boolean;
  pointerLocked: boolean;
  shiftLockActive: boolean;
  camYawDeg: number;
  camPitchDeg: number;
  headingDeg: number;
  cardinal: string;
  playerX: number;
  playerY: number;
  playerZ: number;
  traversalMode: TraversalMode;
  regionId: RegionId;
  regionName: string;
  regionAccent: string;
  timeOfDay: number; // 0..24
  timeLabel: string;
  timeFlowing: boolean;
  weather: WeatherType;
  weatherLabel: string;
  mapOpen: boolean;
  discoveredIds: string[];
  totalLandmarks: number;
  nearestLandmark: { name: string; distance: number; region: RegionId } | null;
  compassPins: CompassPin[];
  banner: RegionBanner | null;
  playerHp: number;
  playerMaxHp: number;
  playerGhostHp: number;
  combo: number;
  comboTimerRatio: number;
  comboStep: number;
  maxCombo: number;
  totalDamage: number;
  botKOs: number;
  activeBots: number;
  reactionCount: number;
  lastReaction: {
    type: ReactionType;
    label: string;
    color: string;
    seq: number;
  } | null;
  cooldowns: Record<AbilitySlot, number>;
  maxCooldowns: Record<AbilitySlot, number>;
  hudCollapsed: boolean;
  endSnapshot: EndRunSnapshot | null;
  targetReticle: {
    visible: boolean;
    x: number;
    y: number;
    locked: boolean;
  };
  openingCinematic: OpeningCinematicStateHud;
  rpg: RpgHudState;
}
