import * as THREE from 'three';
import type { ProceduralAudio } from './audio';
import { ELEMENT_CONFIGS } from './combatMath';
import type { HeroAnimInput } from './characterRig';
import type { ActiveAwakeningHud, BossSpec } from './rpgTypes';
import type { ElementType } from './types';
import type { ElementalVfxEngine, HitQuery } from './vfxEngine';
import type { WorldCollisionSystem } from './worldCollision';

export interface AwakeningHost {
  vfx: ElementalVfxEngine;
  audio: ProceduralAudio;
  getPlayerPos: () => { x: number; y: number; z: number; yaw: number };
  getVfxBaseY: () => number;
  getCollision: () => WorldCollisionSystem;
  onUnlockElement: (el: ElementType) => void;
  onAttuneElement: (el: ElementType) => void;
  onFinishTrial: () => void;
  onHudChanged: () => void;
  emitCallout: (
    wx: number,
    wy: number,
    wz: number,
    text: string,
    color: string,
    isReaction: boolean,
    isHeavy: boolean,
  ) => void;
}

export type AwakeningStage = 'inactive' | 'dissolve' | 'reveal' | 'trial';

const DISSOLVE_DURATION = 2.4;

const AWAKENING_POWER_DETAILS: Record<'water' | 'air' | 'stone', { title: string; subtitle: string; loreLine: string; trialHint: string }> = {
  water: {
    title: 'Tidal Flow',
    subtitle: 'Second Primordial Discipline · Water [4]',
    loreLine: 'Command crushing surf, whirlpool pull, and surging tidal waves that drench foes for Vaporize & Shatter.',
    trialHint: 'Strike all 3 Tidal Resonance Crystals with Water ([LMB] / [E] / [Q]) to seal your mastery.',
  },
  air: {
    title: 'Zephyr Gale',
    subtitle: 'Third Primordial Discipline · Air [2]',
    loreLine: 'Slice through armies with hurricane arcs, sweeping cyclones, and blinding storm-step speed.',
    trialHint: 'Strike all 3 Gale Resonance Crystals with Air ([LMB] / [E] / [Q]) to seal your mastery.',
  },
  stone: {
    title: 'Basalt Might',
    subtitle: 'Fourth Primordial Discipline · Stone [3]',
    loreLine: 'Erupt jagged monolith spires and seismic ruptures that shatter raised shields and stagger titans.',
    trialHint: 'Strike all 3 Basalt Resonance Crystals with Stone ([LMB] / [E] / [Q]) to seal your mastery.',
  },
};

export class AwakeningDirector {
  private stage: AwakeningStage = 'inactive';
  private stageElapsed = 0;
  private vfxPulseAccum = 0;
  private trialCompletePause = -1;

  private element: 'water' | 'air' | 'stone' = 'water';
  private boss: BossSpec | null = null;
  private bossX = 0;
  private bossY = 0;
  private bossZ = 0;
  private targetsTotal = 3;
  private targetsRemaining = 3;

  constructor(private readonly host: AwakeningHost) {}

  isActive(): boolean {
    return this.stage !== 'inactive';
  }

  isBlockingMovement(): boolean {
    return this.stage === 'dissolve' || this.stage === 'reveal';
  }

  getStage(): AwakeningStage {
    return this.stage;
  }

  getTargetElement(): 'water' | 'air' | 'stone' | null {
    return this.stage === 'inactive' ? null : this.element;
  }

  start(boss: BossSpec, bx: number, by: number, bz: number): void {
    const el = boss.unlocksElement;
    if (!el || el === 'fire') {
      this.host.onFinishTrial();
      return;
    }
    this.element = el;
    this.boss = boss;
    this.bossX = bx;
    this.bossY = by;
    this.bossZ = bz;
    this.stage = 'dissolve';
    this.stageElapsed = 0;
    this.vfxPulseAccum = 0;
    this.trialCompletePause = -1;
    this.targetsTotal = 3;
    this.targetsRemaining = 3;

    this.host.vfx.clearSpells();
    this.host.vfx.clearAwakeningCrystals();
    this.host.onHudChanged();
  }

  advanceFromReveal(): void {
    if (this.stage === 'dissolve') {
      this.enterRevealStage();
      return;
    }
    if (this.stage === 'reveal') {
      this.enterTrialStage();
    }
  }

  skipAll(): void {
    if (this.stage === 'inactive') return;
    this.host.onUnlockElement(this.element);
    this.host.onAttuneElement(this.element);
    this.reset();
    this.host.onFinishTrial();
  }

  private enterRevealStage(): void {
    if (this.stage === 'reveal') return;
    this.stage = 'reveal';
    this.stageElapsed = 0;
    this.vfxPulseAccum = 0;

    const p = this.host.getPlayerPos();
    const baseY = this.host.getVfxBaseY();
    this.host.onUnlockElement(this.element);
    this.host.onAttuneElement(this.element);
    this.host.audio.playAwakeningFanfare(this.element);
    this.host.vfx.spawnAwakeningSpectacle(
      this.element,
      p.x,
      p.y - baseY,
      p.z,
      this.bossX,
      this.bossY - baseY,
      this.bossZ,
      'reveal',
    );
    this.host.onHudChanged();
  }

  private enterTrialStage(): void {
    if (this.stage === 'trial') return;
    this.stage = 'trial';
    this.stageElapsed = 0;
    this.trialCompletePause = -1;
    this.targetsTotal = 3;
    this.targetsRemaining = 3;

    this.host.onAttuneElement(this.element);
    const p = this.host.getPlayerPos();
    const baseY = this.host.getVfxBaseY();
    const collision = this.host.getCollision();
    this.host.vfx.clearAwakeningCrystals();

    const offsets = [-0.72, 0, 0.72];
    const dists = [8.2, 10.2, 8.2];
    const baseFwdAngle = p.yaw;
    for (let i = 0; i < 3; i++) {
      const ang = baseFwdAngle + offsets[i];
      const rx = p.x - Math.sin(ang) * dists[i];
      const rz = p.z - Math.cos(ang) * dists[i];
      const clear = collision.findNearestClearPosition(rx, p.y + 3, rz, 0.9, 2.5);
      this.host.vfx.spawnAwakeningCrystal(
        `crystal_${i}`,
        this.element,
        clear.x,
        clear.y - baseY,
        clear.z,
      );
    }

    const cfg = ELEMENT_CONFIGS[this.element];
    this.host.emitCallout(p.x, p.y + 2.7, p.z, `${cfg.label.toUpperCase()} TRIAL`, cfg.secondaryHex, true, true);
    this.host.onHudChanged();
  }

  handleAreaHit(query: HitQuery): boolean {
    if (this.stage !== 'trial' || this.trialCompletePause >= 0) return false;
    const res = this.host.vfx.checkAwakeningCrystalHit(query.x, query.z, query.radius, query.element);
    if (res.wrongElement && res.crystalPos && !query.hitSet.has(-888)) {
      query.hitSet.add(-888);
      const cfg = ELEMENT_CONFIGS[this.element];
      this.host.emitCallout(
        res.crystalPos.x,
        res.crystalPos.y + this.host.getVfxBaseY() + 2.8,
        res.crystalPos.z,
        `Use ${cfg.label} [${cfg.keyIndex}]!`,
        cfg.primaryHex,
        false,
        true,
      );
      return false;
    }
    if (!res.hit) return false;

    this.targetsRemaining = res.remaining;
    this.host.audio.playCrystalShatter(this.element, res.remaining);
    if (res.crystalPos) {
      const cfg = ELEMENT_CONFIGS[this.element];
      this.host.emitCallout(
        res.crystalPos.x,
        res.crystalPos.y + this.host.getVfxBaseY() + 2.9,
        res.crystalPos.z,
        res.remaining === 0 ? `${cfg.label.toUpperCase()} MASTERED!` : `RESONANCE (${3 - res.remaining}/3)`,
        cfg.secondaryHex,
        true,
        true,
      );
    }
    if (this.targetsRemaining === 0) {
      this.trialCompletePause = 0.65;
    }
    this.host.onHudChanged();
    return true;
  }

  update(
    realDt: number,
    camera: THREE.PerspectiveCamera,
    camPosOut: THREE.Vector3,
    camLookOut: THREE.Vector3,
  ): { heroPose?: Partial<HeroAnimInput>; heroHoverOffset: number; heroFacingYaw?: number } {
    if (this.stage === 'inactive') return { heroHoverOffset: 0 };
    this.stageElapsed += realDt;
    this.vfxPulseAccum += realDt;

    const p = this.host.getPlayerPos();
    const baseY = this.host.getVfxBaseY();

    if (this.stage === 'dissolve') {
      if (this.vfxPulseAccum >= 0.08) {
        this.vfxPulseAccum = 0;
        this.host.vfx.spawnAwakeningSpectacle(
          this.element,
          p.x,
          p.y - baseY,
          p.z,
          this.bossX,
          this.bossY - baseY,
          this.bossZ,
          'dissolve',
        );
      }

      const t = Math.min(1, this.stageElapsed / DISSOLVE_DURATION);
      const faceYaw = Math.atan2(-(this.bossX - p.x), -(this.bossZ - p.z));
      const orbitAng = faceYaw + (t - 0.5) * 0.95;
      const dist = 7.8 - t * 2.1;
      camPosOut.set(
        p.x + Math.sin(orbitAng) * dist + 1.4,
        p.y + 2.4 + Math.sin(t * Math.PI) * 0.8,
        p.z + Math.cos(orbitAng) * dist,
      );
      camLookOut.set(
        THREE.MathUtils.lerp(this.bossX, p.x, 0.35 + t * 0.55),
        p.y + 1.55,
        THREE.MathUtils.lerp(this.bossZ, p.z, 0.35 + t * 0.55),
      );
      camera.position.copy(camPosOut);
      camera.lookAt(camLookOut);

      if (this.stageElapsed >= DISSOLVE_DURATION) {
        this.enterRevealStage();
      }
      return {
        heroPose: { cinematicPose: 'awakening_channel' },
        heroHoverOffset: 0,
        heroFacingYaw: faceYaw,
      };
    }

    if (this.stage === 'reveal') {
      if (this.vfxPulseAccum >= 0.65) {
        this.vfxPulseAccum = 0;
        const cfg = ELEMENT_CONFIGS[this.element];
        this.host.vfx.spawnRing(p.x, p.y - baseY + 0.16, p.z, cfg.primaryHex, 0.7, 7.6, 0.62, 0.2, 0.78);
      }
      const hover = 0.45 + Math.sin(this.stageElapsed * 3.2) * 0.12;
      const orbit = p.yaw + Math.sin(this.stageElapsed * 0.55) * 0.35;
      const fwdX = -Math.sin(orbit);
      const fwdZ = -Math.cos(orbit);
      const rightX = Math.cos(orbit);
      const rightZ = -Math.sin(orbit);
      camPosOut.set(p.x + fwdX * 4.6 + rightX * 1.35, p.y + 1.55 + hover * 0.4, p.z + fwdZ * 4.6 + rightZ * 1.35);
      camLookOut.set(p.x, p.y + 1.55 + hover, p.z);
      camera.position.copy(camPosOut);
      camera.lookAt(camLookOut);

      return {
        heroPose: { cinematicPose: 'awakening_ascend' },
        heroHoverOffset: hover,
      };
    }

    // 'trial' stage
    if (this.trialCompletePause >= 0) {
      this.trialCompletePause -= realDt;
      if (this.trialCompletePause <= 0) {
        this.reset();
        this.host.onFinishTrial();
      }
    }
    return { heroHoverOffset: 0 };
  }

  getHudState(): ActiveAwakeningHud | null {
    if (this.stage === 'inactive' || !this.boss) return null;
    const cfg = ELEMENT_CONFIGS[this.element];
    const details = AWAKENING_POWER_DETAILS[this.element];
    return {
      stage: this.stage,
      element: this.element,
      powerTitle: details.title,
      powerLabel: cfg.label,
      keyIndex: cfg.keyIndex,
      abilityHint: this.stage === 'trial' ? details.trialHint : details.loreLine,
      bossName: this.boss.name,
      arenaName: this.boss.arenaName,
      revelationText: this.boss.revelationText,
      targetsHit: this.targetsTotal - this.targetsRemaining,
      targetsTotal: this.targetsTotal,
      accentHex: cfg.primaryHex,
    };
  }

  reset(): void {
    this.stage = 'inactive';
    this.stageElapsed = 0;
    this.trialCompletePause = -1;
    this.boss = null;
    this.host.vfx.clearAwakeningCrystals();
  }
}
