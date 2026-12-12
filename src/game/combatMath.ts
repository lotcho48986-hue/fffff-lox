import type {
  AbilitySlot,
  AbilitySpec,
  BotArchetype,
  ElementConfig,
  ElementType,
  ReactionType,
} from './types';

export const ELEMENT_ORDER: ElementType[] = ['fire', 'air', 'stone', 'water'];

export const ARENA_PLAY_RADIUS = 38;
export const ARENA_RING_RADIUS = 28;
export const COMBO_TIMEOUT = 4.2;
export const INPUT_BUFFER_WINDOW = 0.14;
export const COYOTE_TIME_WINDOW = 0.11;
export const MAX_SIM_DT = 0.05;
export const MAX_BOT_ATTACK_TOKENS = 2;
export const PLAYER_MAX_HP = 100;

export const ELEMENT_CONFIGS: Record<ElementType, ElementConfig> = {
  fire: {
    id: 'fire',
    keyIndex: 1,
    label: 'Fire',
    title: 'Solar Flame',
    primaryHex: '#ff5d22',
    secondaryHex: '#ffbe3d',
    coreHex: '#fff4cf',
    celAccent: 0xff5a1f,
    pbrAccent: 0xff4d12,
    glowColor: 0xff7b29,
    abilities: {
      primary: {
        slot: 'primary',
        keyLabel: 'LMB',
        name: 'Blaze Volley',
        role: 'Igniting Fireball',
        cooldown: 0.34,
        damage: 24,
        windup: 0.08,
        active: 0.12,
        recovery: 0.18,
        hitstop: 0.025,
        trauma: 0.18,
        knockback: 7.5,
        lift: 2.2,
        range: 34,
        radius: 2.3,
      },
      burst: {
        slot: 'burst',
        keyLabel: 'E',
        name: 'Inferno Surge',
        role: 'Flame Wave & Pillars',
        cooldown: 3.4,
        damage: 46,
        windup: 0.17,
        active: 0.18,
        recovery: 0.28,
        hitstop: 0.045,
        trauma: 0.36,
        knockback: 13.5,
        lift: 5.5,
        range: 14,
        radius: 6.4,
      },
      ultimate: {
        slot: 'ultimate',
        keyLabel: 'Q',
        name: 'Solar Cataclysm',
        role: 'Meteor Impact',
        cooldown: 8.5,
        damage: 96,
        windup: 0.42,
        active: 0.25,
        recovery: 0.36,
        hitstop: 0.075,
        trauma: 0.68,
        knockback: 18.5,
        lift: 10.5,
        range: 24,
        radius: 9.2,
      },
      dash: {
        slot: 'dash',
        keyLabel: 'Shift',
        name: 'Cinder Jet',
        role: 'Blaze Dash',
        cooldown: 0.85,
        damage: 10,
        windup: 0,
        active: 0.22,
        recovery: 0.06,
        hitstop: 0,
        trauma: 0.12,
        knockback: 6,
        lift: 1.5,
        range: 9.5,
        radius: 2.2,
      },
    },
  },
  air: {
    id: 'air',
    keyIndex: 2,
    label: 'Air',
    title: 'Zephyr Gale',
    primaryHex: '#35d9cc',
    secondaryHex: '#b9fff8',
    coreHex: '#f5fffe',
    celAccent: 0x2cd4c4,
    pbrAccent: 0x5ef0e4,
    glowColor: 0x7ef7eb,
    abilities: {
      primary: {
        slot: 'primary',
        keyLabel: 'LMB',
        name: 'Gale Crescent',
        role: 'Piercing Wind Arc',
        cooldown: 0.28,
        damage: 20,
        windup: 0.06,
        active: 0.11,
        recovery: 0.15,
        hitstop: 0.02,
        trauma: 0.14,
        knockback: 10.5,
        lift: 3.6,
        range: 36,
        radius: 2.6,
      },
      burst: {
        slot: 'burst',
        keyLabel: 'E',
        name: 'Cyclone Lift',
        role: 'Pull & Launch Vortex',
        cooldown: 3.6,
        damage: 38,
        windup: 0.15,
        active: 0.2,
        recovery: 0.24,
        hitstop: 0.035,
        trauma: 0.28,
        knockback: 4.5,
        lift: 13.5,
        range: 20,
        radius: 6.2,
      },
      ultimate: {
        slot: 'ultimate',
        keyLabel: 'Q',
        name: 'Tempest Nova',
        role: '8-Blade Sky Burst',
        cooldown: 8.0,
        damage: 84,
        windup: 0.34,
        active: 0.24,
        recovery: 0.3,
        hitstop: 0.065,
        trauma: 0.56,
        knockback: 22.0,
        lift: 14.5,
        range: 26,
        radius: 12.0,
      },
      dash: {
        slot: 'dash',
        keyLabel: 'Shift',
        name: 'Slipstream',
        role: 'Gale Blink',
        cooldown: 0.68,
        damage: 6,
        windup: 0,
        active: 0.2,
        recovery: 0.05,
        hitstop: 0,
        trauma: 0.09,
        knockback: 8,
        lift: 2.8,
        range: 11.5,
        radius: 2.4,
      },
    },
  },
  stone: {
    id: 'stone',
    keyIndex: 3,
    label: 'Stone',
    title: 'Basalt Might',
    primaryHex: '#d4943a',
    secondaryHex: '#f2c879',
    coreHex: '#fff1d1',
    celAccent: 0xc9872e,
    pbrAccent: 0xd99b3d,
    glowColor: 0xe6a645,
    abilities: {
      primary: {
        slot: 'primary',
        keyLabel: 'LMB',
        name: 'Quake Spire',
        role: 'Rising Rock Line',
        cooldown: 0.44,
        damage: 31,
        windup: 0.11,
        active: 0.14,
        recovery: 0.22,
        hitstop: 0.04,
        trauma: 0.28,
        knockback: 6.8,
        lift: 8.4,
        range: 19,
        radius: 2.8,
      },
      burst: {
        slot: 'burst',
        keyLabel: 'E',
        name: 'Monolith Hurl',
        role: 'Shattering Boulder',
        cooldown: 3.8,
        damage: 56,
        windup: 0.24,
        active: 0.18,
        recovery: 0.28,
        hitstop: 0.06,
        trauma: 0.44,
        knockback: 16.5,
        lift: 6.2,
        range: 30,
        radius: 4.5,
      },
      ultimate: {
        slot: 'ultimate',
        keyLabel: 'Q',
        name: 'Tectonic Rupture',
        role: 'Twin Spire Ring',
        cooldown: 9.0,
        damage: 108,
        windup: 0.4,
        active: 0.28,
        recovery: 0.38,
        hitstop: 0.08,
        trauma: 0.74,
        knockback: 15.0,
        lift: 12.8,
        range: 15,
        radius: 13.0,
      },
      dash: {
        slot: 'dash',
        keyLabel: 'Shift',
        name: 'Earthen Slide',
        role: 'Seismic Surge',
        cooldown: 0.92,
        damage: 14,
        windup: 0,
        active: 0.24,
        recovery: 0.08,
        hitstop: 0.02,
        trauma: 0.18,
        knockback: 11,
        lift: 3.4,
        range: 8.8,
        radius: 2.5,
      },
    },
  },
  water: {
    id: 'water',
    keyIndex: 4,
    label: 'Water',
    title: 'Tidal Flow',
    primaryHex: '#18a8e8',
    secondaryHex: '#84e1ff',
    coreHex: '#ebfbff',
    celAccent: 0x169ce0,
    pbrAccent: 0x26b7f5,
    glowColor: 0x4ccbff,
    abilities: {
      primary: {
        slot: 'primary',
        keyLabel: 'LMB',
        name: 'Tidal Lash',
        role: 'Soaking Hydro Arc',
        cooldown: 0.31,
        damage: 22,
        windup: 0.07,
        active: 0.12,
        recovery: 0.16,
        hitstop: 0.024,
        trauma: 0.15,
        knockback: 8.2,
        lift: 2.8,
        range: 32,
        radius: 2.5,
      },
      burst: {
        slot: 'burst',
        keyLabel: 'E',
        name: 'Riptide Surge',
        role: 'Sweeping Tidal Wave',
        cooldown: 3.5,
        damage: 44,
        windup: 0.16,
        active: 0.2,
        recovery: 0.26,
        hitstop: 0.042,
        trauma: 0.32,
        knockback: 15.8,
        lift: 4.8,
        range: 24,
        radius: 5.6,
      },
      ultimate: {
        slot: 'ultimate',
        keyLabel: 'Q',
        name: 'Abyssal Maelstrom',
        role: 'Vortex Geyser',
        cooldown: 8.4,
        damage: 92,
        windup: 0.38,
        active: 0.26,
        recovery: 0.34,
        hitstop: 0.07,
        trauma: 0.62,
        knockback: 10.5,
        lift: 15.2,
        range: 22,
        radius: 9.6,
      },
      dash: {
        slot: 'dash',
        keyLabel: 'Shift',
        name: 'Hydro Glide',
        role: 'Wave Dash',
        cooldown: 0.78,
        damage: 8,
        windup: 0,
        active: 0.22,
        recovery: 0.05,
        hitstop: 0,
        trauma: 0.1,
        knockback: 7.5,
        lift: 2.0,
        range: 10.4,
        radius: 2.3,
      },
    },
  },
};

export interface BotArchetypeSpec {
  archetype: BotArchetype;
  label: string;
  maxHp: number;
  moveSpeed: number;
  knockbackResist: number;
  radius: number;
  height: number;
  preferredRange: number;
  attackDamage: number;
  windupDuration: number;
  attackCooldown: number;
}

export const BOT_ARCHETYPES: Record<BotArchetype, BotArchetypeSpec> = {
  striker: {
    archetype: 'striker',
    label: 'Striker',
    maxHp: 180,
    moveSpeed: 5.2,
    knockbackResist: 1.0,
    radius: 0.68,
    height: 2.05,
    preferredRange: 3.1,
    attackDamage: 12,
    windupDuration: 0.58,
    attackCooldown: 2.8,
  },
  bulwark: {
    archetype: 'bulwark',
    label: 'Bulwark',
    maxHp: 290,
    moveSpeed: 3.4,
    knockbackResist: 0.58,
    radius: 0.96,
    height: 2.55,
    preferredRange: 3.6,
    attackDamage: 18,
    windupDuration: 0.76,
    attackCooldown: 3.8,
  },
  skirmisher: {
    archetype: 'skirmisher',
    label: 'Skirmisher',
    maxHp: 145,
    moveSpeed: 5.8,
    knockbackResist: 1.2,
    radius: 0.62,
    height: 2.15,
    preferredRange: 13.5,
    attackDamage: 11,
    windupDuration: 0.66,
    attackCooldown: 3.3,
  },
};

export interface StatusSnapshot {
  burning: number;
  soaked: number;
  stunned: number;
  airborne: boolean;
}

export interface ReactionResult {
  type: ReactionType;
  label: string;
  color: string;
  damageMultiplier: number;
  bonusDamage: number;
  extraStun: number;
  extraLift: number;
  extraKnockback: number;
  slamDown: boolean;
  consumeBurning: boolean;
  consumeSoaked: boolean;
}

export const REACTION_META: Record<ReactionType, { label: string; color: string }> = {
  vaporize: { label: 'VAPORIZE', color: '#ffd8a8' },
  firestorm: { label: 'FIRESTORM', color: '#ff8a3d' },
  shatter: { label: 'SHATTER', color: '#a5ecff' },
  meteor_slam: { label: 'METEOR SLAM', color: '#f5be5b' },
};

export function resolveElementalReaction(
  incoming: ElementType,
  status: StatusSnapshot,
): ReactionResult | null {
  if (incoming === 'fire' && status.soaked > 0) {
    return {
      type: 'vaporize',
      ...REACTION_META.vaporize,
      damageMultiplier: 1.65,
      bonusDamage: 18,
      extraStun: 0.25,
      extraLift: 2.5,
      extraKnockback: 4.0,
      slamDown: false,
      consumeBurning: false,
      consumeSoaked: true,
    };
  }
  if (incoming === 'water' && status.burning > 0) {
    return {
      type: 'vaporize',
      ...REACTION_META.vaporize,
      damageMultiplier: 1.55,
      bonusDamage: 16,
      extraStun: 0.25,
      extraLift: 2.2,
      extraKnockback: 3.5,
      slamDown: false,
      consumeBurning: true,
      consumeSoaked: false,
    };
  }
  if (incoming === 'air' && status.burning > 0) {
    return {
      type: 'firestorm',
      ...REACTION_META.firestorm,
      damageMultiplier: 1.4,
      bonusDamage: 22,
      extraStun: 0.35,
      extraLift: 5.5,
      extraKnockback: 7.5,
      slamDown: false,
      consumeBurning: false,
      consumeSoaked: false,
    };
  }
  if (incoming === 'stone' && status.soaked > 0) {
    return {
      type: 'shatter',
      ...REACTION_META.shatter,
      damageMultiplier: 1.5,
      bonusDamage: 24,
      extraStun: 1.15,
      extraLift: 1.8,
      extraKnockback: 5.5,
      slamDown: false,
      consumeBurning: false,
      consumeSoaked: true,
    };
  }
  if (incoming === 'stone' && status.airborne) {
    return {
      type: 'meteor_slam',
      ...REACTION_META.meteor_slam,
      damageMultiplier: 1.6,
      bonusDamage: 26,
      extraStun: 0.95,
      extraLift: 0,
      extraKnockback: 4.0,
      slamDown: true,
      consumeBurning: false,
      consumeSoaked: false,
    };
  }
  return null;
}

export function computeHitDamage(
  baseDamage: number,
  comboStep: number,
  comboCount: number,
  reaction: ReactionResult | null,
): number {
  const finisherScale = comboStep === 2 ? 1.28 : comboStep === 1 ? 1.1 : 1.0;
  const chainBonus = 1 + Math.min(comboCount, 25) * 0.015;
  const reacted = reaction
    ? baseDamage * reaction.damageMultiplier + reaction.bonusDamage
    : baseDamage;
  return Math.max(1, Math.round(reacted * finisherScale * chainBonus));
}

export type AttackAnimPhase = 'windup' | 'active' | 'recovery' | 'idle';

export interface AttackPhaseSample {
  phase: AttackAnimPhase;
  t: number;
  totalProgress: number;
}

export function evaluateAttackPhase(
  elapsed: number,
  spec: Pick<AbilitySpec, 'windup' | 'active' | 'recovery'>,
): AttackPhaseSample {
  const total = Math.max(0.001, spec.windup + spec.active + spec.recovery);
  if (elapsed < 0 || elapsed >= total - 1e-9) {
    return { phase: 'idle', t: 1, totalProgress: 1 };
  }
  if (spec.windup > 0 && elapsed < spec.windup) {
    return { phase: 'windup', t: elapsed / spec.windup, totalProgress: elapsed / total };
  }
  const activeStart = spec.windup;
  if (spec.active > 0 && elapsed < activeStart + spec.active) {
    return {
      phase: 'active',
      t: (elapsed - activeStart) / spec.active,
      totalProgress: elapsed / total,
    };
  }
  const recStart = activeStart + spec.active;
  const recDur = Math.max(0.001, spec.recovery);
  return {
    phase: 'recovery',
    t: Math.min(1, (elapsed - recStart) / recDur),
    totalProgress: elapsed / total,
  };
}

export function easeOutCubic(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - u, 3);
}

export function easeInCubic(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u * u * u;
}

export function easeOutBack(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

export function clampSimDelta(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt <= 0) return 0;
  return Math.min(rawDt, MAX_SIM_DT);
}

export function stepCooldowns(
  cooldowns: Record<AbilitySlot, number>,
  dt: number,
): void {
  const keys: AbilitySlot[] = ['primary', 'burst', 'ultimate', 'dash'];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (cooldowns[k] > 0) {
      cooldowns[k] = Math.max(0, cooldowns[k] - dt);
    }
  }
}

export function stepComboState(
  combo: number,
  timer: number,
  dt: number,
): { combo: number; timer: number } {
  if (combo <= 0) return { combo: 0, timer: 0 };
  const nextTimer = timer - dt;
  if (nextTimer <= 0) {
    return { combo: 0, timer: 0 };
  }
  return { combo, timer: nextTimer };
}

export function tryAcquireAttackToken(
  activeAttackers: number,
  maxTokens: number = MAX_BOT_ATTACK_TOKENS,
): boolean {
  return activeAttackers < maxTokens;
}

export function pickSoftLockTarget<T extends { id: number; x: number; z: number; alive: boolean }>(
  originX: number,
  originZ: number,
  dirX: number,
  dirZ: number,
  candidates: readonly T[],
  maxRange: number,
  maxAngleRad: number,
): T | null {
  const len = Math.hypot(dirX, dirZ) || 1;
  const ndx = dirX / len;
  const ndz = dirZ / len;
  const minDot = Math.cos(maxAngleRad);

  let best: T | null = null;
  let bestScore = Infinity;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!c.alive) continue;
    const dx = c.x - originX;
    const dz = c.z - originZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01 || dist > maxRange) continue;
    const dot = (dx / dist) * ndx + (dz / dist) * ndz;
    if (dot < minDot) continue;
    const score = dist * (1.45 - dot * 0.65);
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

export function clampToArena(
  x: number,
  z: number,
  maxRadius: number = ARENA_PLAY_RADIUS,
): { x: number; z: number; clamped: boolean } {
  const dist = Math.hypot(x, z);
  if (dist <= maxRadius || dist === 0) {
    return { x, z, clamped: false };
  }
  const s = maxRadius / dist;
  return { x: x * s, z: z * s, clamped: true };
}
