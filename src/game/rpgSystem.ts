import * as THREE from 'three';
import {
  clampToArena,
  computeHitDamage,
  ELEMENT_CONFIGS,
  resolveElementalReaction,
  tryAcquireAttackToken,
} from './combatMath';
import {
  ANCIENT_ARTIFACTS,
  ARMOR_COLOR_PRESETS,
  BOSS_SPECS,
  CHAPTERS,
  CHECKPOINTS,
  CLOTH_COLOR_PRESETS,
  DIALOGUE_SCRIPTS,
  ENDINGS,
  ENEMY_ARCHETYPES,
  EQUIPMENT_BY_ID,
  SIDE_QUESTS,
  TRIM_COLOR_PRESETS,
  WORLD_PATROL_CAMPS,
} from './rpgData';
import {
  createArtifactPedestalMesh,
  createCheckpointShrineMesh,
  createElementalSealMesh,
  createObjectiveBeaconMesh,
  type RpgEnemyEntity,
  RpgEnemyRig,
  StoryNpcRig,
  type WorldPropHandle,
} from './rpgRigs';
import {
  computeDerivedStats,
  computeEnemyWeaknessMultiplier,
  createDefaultRpgSave,
  ELIXIR_HEAL_RATIO,
  evaluateBossPhase,
  getElementDisplayName,
  grantXp,
  isElementUnlocked as checkElementUnlocked,
  resolveEndingId,
  rollEnemyLoot,
  RPG_SAVE_STORAGE_KEY,
  sanitizeRpgSave,
  scaleEnemyStat,
  unlockElementInSave,
  unlockedElementsForChapter,
  upgradeSkillPoint,
  xpForLevel,
} from './rpgRules';
import type {
  ActiveAwakeningHud,
  ActiveBossHud,
  ActiveCinematicHud,
  ActiveDialogueHud,
  BossSpec,
  ChapterDef,
  ChapterStepDef,
  CompanionHud,
  DefeatSnapshot,
  EndingId,
  EnemyCategory,
  GameMode,
  HeroCustomization,
  InteractPromptHud,
  MinimapBlip,
  RpgHudState,
  RpgSaveData,
  SkillKey,
  StoryCharacterId,
} from './rpgTypes';
import type { ProceduralAudio } from './audio';
import type { ProceduralTexturePack } from './textures';
import type { BotBarOverlay, ElementType, ReactionType, RegionId, VisualLook, WeatherType } from './types';
import type { ElementalVfxEngine, HitQuery } from './vfxEngine';
import { getWalkableSurfaceHeight, LANDMARKS, REGIONS, SEA_LEVEL, WORLD_PLAY_RADIUS } from './worldData';
import { PLAYER_COLLIDER_SPEC, type WorldCollisionSystem } from './worldCollision';

export interface RpgHost {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  textures: ProceduralTexturePack;
  vfx: ElementalVfxEngine;
  audio: ProceduralAudio;
  getLook: () => VisualLook;
  getVfxBaseY: () => number;
  getCollision?: () => WorldCollisionSystem;
  getPlayer: () => {
    x: number;
    y: number;
    z: number;
    yaw: number;
    hp: number;
    maxHp: number;
    stamina: number;
    maxStamina: number;
    element: ElementType;
    isBlocking: boolean;
    isDead: boolean;
    isCasting: boolean;
    combo: number;
    discoveredIds: Set<string>;
    regionId: RegionId;
  };
  getCanvasSize: () => { width: number; height: number };
  setPlayerStats: (maxHp: number, maxStamina: number, fullRestore?: boolean) => void;
  healPlayer: (amount: number) => void;
  applyHeroCustomization: (c: HeroCustomization) => void;
  damagePlayer: (
    rawDamage: number,
    knockX: number,
    knockZ: number,
    sourceName: string,
    unblockable?: boolean,
  ) => { parried: boolean; blocked: boolean };
  teleportPlayer: (
    x: number,
    y: number,
    z: number,
    yaw: number,
    region: RegionId,
    timeOfDay?: number,
    weather?: WeatherType,
    bannerTitle?: string,
    bannerSub?: string,
  ) => void;
  emitCallout: (
    wx: number,
    wy: number,
    wz: number,
    text: string,
    color: string,
    isReaction: boolean,
    isHeavy: boolean,
  ) => void;
  onHitEnemy: (
    hitstop: number,
    trauma: number,
    damage: number,
    reaction: { type: ReactionType; label: string; color: string } | null,
  ) => void;
  onEnemyKilled: () => void;
  showBanner: (title: string, subtitle: string, accentHex: string, kind: 'region' | 'landmark', duration: number) => void;
  onOverlayChanged: (blocking: boolean) => void;
  onTriggerEndingPhase: () => void;
  requestHudEmit: () => void;
  syncHeroUnlockedElements?: (unlocked: ElementType[]) => void;
  onTriggerBossAwakening?: (boss: BossSpec, bx: number, by: number, bz: number) => void;
  getAwakeningHud?: () => ActiveAwakeningHud | null;
  isAwakeningActive?: () => boolean;
}

interface ActiveNpcInstance {
  id: string;
  characterId: StoryCharacterId;
  label: string;
  x: number;
  y: number;
  z: number;
  dialogueId?: string;
  rescueId?: string;
  rescued?: boolean;
  rig: StoryNpcRig;
}

interface ActiveSealInstance {
  id: string;
  label: string;
  element: ElementType;
  x: number;
  y: number;
  z: number;
  ignited: boolean;
  prop: WorldPropHandle;
}

const _proj = new THREE.Vector3();
const MAX_RPG_ATTACK_TOKENS = 3;
const RADAR_WORLD_RADIUS = 78;

function shortestAngleDiff(current: number, target: number): number {
  let diff = (target - current + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

const LYRA_BARKS = [
  'Stay sharp—flanking left!',
  'Staggered! Pour everything in!',
  'Watch the crimson ring!',
  'For Aethelgard!',
  'Nice elemental burst!',
];

export class RpgSystem {
  save: RpgSaveData;
  private hasExistingSave = false;
  mode: GameMode = 'story';
  grimoireOpen = false;
  grimoireTab: RpgHudState['grimoireTab'] = 'quests';

  readonly enemies: RpgEnemyEntity[] = [];
  private nextEnemyId = 1000;
  private readonly stepNpcs: ActiveNpcInstance[] = [];
  private readonly stepSeals: ActiveSealInstance[] = [];
  private readonly checkpointProps: Array<{ id: string; x: number; y: number; z: number; prop: WorldPropHandle }> = [];
  private readonly artifactProps: Array<{ id: string; x: number; y: number; z: number; prop: WorldPropHandle }> = [];
  private readonly objectiveBeacon: WorldPropHandle;

  // Lyra active AI companion state
  private lyraRig: StoryNpcRig | null = null;
  private lyraX = 0;
  private lyraY = 15;
  private lyraZ = 106;
  private lyraYaw = 0;
  private lyraHp = 320;
  private lyraMaxHp = 320;
  private lyraAttackCd = 0;
  private lyraSwingTimer = 0;
  private lyraBark: string | null = null;
  private lyraBarkTimer = 0;

  // Active narrative overlays
  private activeDialogue: { scriptId: string; nodeId: string } | null = null;
  private activeCinematic: ActiveCinematicHud | null = null;
  private pendingEndingChoice: EndingId | undefined = undefined;
  private defeatSnapshot: DefeatSnapshot | null = null;
  private toast: RpgHudState['toast'] = null;
  private toastTimer = 0;
  private toastSeq = 0;
  private stepInitializedKey = '';
  private time = 0;
  private lootSeed = 17;

  constructor(private readonly host: RpgHost) {
    this.save = this.loadSave();
    this.objectiveBeacon = createObjectiveBeaconMesh();
    this.host.scene.add(this.objectiveBeacon.group);
    this.buildStaticWorldProps();
    this.spawnWorldPatrols();
    this.syncStats(true);
    this.host.applyHeroCustomization(this.save.customization);
    this.host.syncHeroUnlockedElements?.(this.getEffectiveUnlockedElements());
  }

  getEffectiveUnlockedElements(): ElementType[] {
    if (this.mode === 'practice') return ['fire', 'air', 'stone', 'water'];
    return [...this.save.unlockedElements];
  }

  isElementUnlocked(el: ElementType): boolean {
    return checkElementUnlocked(this.save, el, this.mode);
  }

  unlockAwakenedElement(el: ElementType): boolean {
    const res = unlockElementInSave(this.save, el);
    this.save = res.next;
    this.host.syncHeroUnlockedElements?.(this.getEffectiveUnlockedElements());
    if (res.unlocked) {
      this.saveNow();
    }
    this.host.requestHudEmit();
    return res.unlocked;
  }

  completeBossAwakeningTrial(): void {
    const step = this.getCurrentStep();
    if (step && step.kind === 'defeat_boss') {
      this.completeCurrentStep();
    }
  }

  isHeroSpeaking(): boolean {
    if (!this.activeDialogue) return false;
    return DIALOGUE_SCRIPTS[this.activeDialogue.scriptId]?.nodes[this.activeDialogue.nodeId]?.speaker === 'awakened';
  }

  private loadSave(): RpgSaveData {
    try {
      const raw = window.localStorage.getItem(RPG_SAVE_STORAGE_KEY);
      if (!raw) return createDefaultRpgSave();
      const parsed = JSON.parse(raw);
      const clean = sanitizeRpgSave(parsed);
      this.hasExistingSave = clean.hasStartedCampaign;
      return clean;
    } catch {
      return createDefaultRpgSave();
    }
  }

  saveNow(): void {
    try {
      window.localStorage.setItem(RPG_SAVE_STORAGE_KEY, JSON.stringify(this.save));
      this.hasExistingSave = this.save.hasStartedCampaign;
    } catch {
      // Ignore storage access errors
    }
  }

  private buildStaticWorldProps(): void {
    for (const cp of CHECKPOINTS) {
      const sy = getWalkableSurfaceHeight(cp.x, cp.z, cp.y + 3);
      const prop = createCheckpointShrineMesh();
      prop.group.position.set(cp.x, sy, cp.z);
      this.host.scene.add(prop.group);
      this.checkpointProps.push({ id: cp.id, x: cp.x, y: sy, z: cp.z, prop });
    }
    for (const art of ANCIENT_ARTIFACTS) {
      const sy = getWalkableSurfaceHeight(art.x, art.z, art.y + 3);
      const prop = createArtifactPedestalMesh(art.element);
      prop.group.position.set(art.x, sy, art.z);
      this.host.scene.add(prop.group);
      this.artifactProps.push({ id: art.id, x: art.x, y: sy, z: art.z, prop });
    }
  }

  private spawnWorldPatrols(): void {
    for (const camp of WORLD_PATROL_CAMPS) {
      for (const m of camp.members) {
        const wx = camp.x + m.dx;
        const wz = camp.z + m.dz;
        this.spawnEnemy(m.category, wx, wz, camp.level, {
          respawns: true,
          campId: camp.id,
        });
      }
    }
  }

  private ensureLyraRig(visible: boolean, nearPlayer = false): void {
    if (!visible) {
      if (this.lyraRig) this.lyraRig.root.visible = false;
      return;
    }
    if (!this.lyraRig) {
      this.lyraRig = new StoryNpcRig('lyra', this.host.textures, this.host.getLook());
      this.host.scene.add(this.lyraRig.root);
      nearPlayer = true;
    }
    this.lyraRig.root.visible = true;
    if (nearPlayer) {
      const p = this.host.getPlayer();
      const collision = this.host.getCollision?.();
      const desiredX = p.x - 3.6;
      const desiredZ = p.z + 2.8;
      if (collision) {
        const clear = collision.findNearestClearPosition(
          desiredX,
          p.y + 1.5,
          desiredZ,
          PLAYER_COLLIDER_SPEC.radius,
          PLAYER_COLLIDER_SPEC.height,
        );
        this.lyraX = clear.x;
        this.lyraY = clear.y;
        this.lyraZ = clear.z;
      } else {
        this.lyraX = desiredX;
        this.lyraZ = desiredZ;
        this.lyraY = getWalkableSurfaceHeight(this.lyraX, this.lyraZ, p.y + 3);
      }
      this.lyraYaw = p.yaw;
      this.lyraMaxHp = 260 + this.save.level * 28;
      this.lyraHp = this.lyraMaxHp;
      this.lyraRig.root.position.set(this.lyraX, this.lyraY, this.lyraZ);
    }
  }

  private isLyraCombatActive(): boolean {
    if (this.mode !== 'story') return false;
    const ch = this.getCurrentChapter();
    if (!ch) return this.save.lyraFollowing;
    if (ch.index === 8) return false; // Chapter IX betrayal — Lyra is the boss!
    if (ch.index === 4 && this.save.stepIndex === 0) return false; // Meeting Lyra first
    return ch.lyraActive || this.save.lyraFollowing;
  }

  isBlockingOverlayOpen(): boolean {
    return Boolean(this.grimoireOpen || this.activeDialogue || this.activeCinematic);
  }

  applyLook(look: VisualLook): void {
    for (const e of this.enemies) e.rig.applyLook(look);
    for (const n of this.stepNpcs) n.rig.applyLook(look);
    this.lyraRig?.applyLook(look);
  }

  getCurrentChapter(): ChapterDef | null {
    if (this.save.chapterIndex >= CHAPTERS.length) return null;
    return CHAPTERS[this.save.chapterIndex] ?? null;
  }

  getCurrentStep(): ChapterStepDef | null {
    const ch = this.getCurrentChapter();
    if (!ch) return null;
    return ch.steps[this.save.stepIndex] ?? null;
  }

  getActiveBoss(): RpgEnemyEntity | null {
    for (const e of this.enemies) {
      if (e.kind === 'boss' && e.alive) return e;
    }
    return null;
  }

  startCampaign(newGame: boolean, skipIntro = false): void {
    if (newGame) {
      const prevCustom = this.save.customization;
      this.save = createDefaultRpgSave();
      this.save.customization = prevCustom;
      this.pendingEndingChoice = undefined;
    }
    this.mode = 'story';
    this.save.hasStartedCampaign = true;
    this.defeatSnapshot = null;
    this.activeDialogue = null;
    this.activeCinematic = null;
    this.grimoireOpen = false;
    this.syncStats(true);
    this.host.applyHeroCustomization(this.save.customization);
    this.host.syncHeroUnlockedElements?.(this.getEffectiveUnlockedElements());

    const ch = this.getCurrentChapter();
    if (ch) {
      const step = this.getCurrentStep();
      if (newGame || !skipIntro) {
        this.host.teleportPlayer(
          ch.startX,
          ch.startY,
          ch.startZ,
          ch.startYaw,
          ch.region,
          ch.timeOfDay,
          ch.weather,
        );
      } else if (step) {
        const sy = getWalkableSurfaceHeight(step.x, step.z + 10, (step.y ?? ch.startY) + 3);
        this.host.teleportPlayer(
          step.x,
          step.region === 'sunken' ? -18 : sy,
          step.z + 10,
          0,
          step.region,
          ch.timeOfDay,
          ch.weather,
        );
      }
      this.activateChapterStep(true);
      if (!skipIntro && this.save.stepIndex === 0) {
        this.showChapterIntro(ch);
      }
    } else {
      this.ensureLyraRig(this.save.lyraFollowing, true);
    }
    this.saveNow();
    this.host.onOverlayChanged(this.isBlockingOverlayOpen());
    this.host.requestHudEmit();
  }

  jumpToChapterForScenario(chapterNumber: number, toBoss: boolean, toDialogue: boolean): void {
    const idx = Math.max(0, Math.min(CHAPTERS.length - 1, chapterNumber - 1));
    const ch = CHAPTERS[idx];
    this.save.hasStartedCampaign = true;
    this.save.chapterIndex = idx;
    this.save.level = Math.max(this.save.level, ch.recommendedLevel);
    this.save.unlockedElements = unlockedElementsForChapter(idx);
    this.save.lyraFollowing = idx >= 4;
    if (idx >= 8) {
      this.save.flags.secretBloodline = true;
      this.save.flags.secretSoulSplit = true;
    }
    if (toBoss) {
      const bIdx = ch.steps.findIndex((s) => s.kind === 'defeat_boss');
      this.save.stepIndex = bIdx >= 0 ? bIdx : 0;
    } else if (toDialogue) {
      const dIdx = ch.steps.findIndex((s) => s.kind === 'talk');
      this.save.stepIndex = dIdx >= 0 ? dIdx : 0;
    } else {
      this.save.stepIndex = 0;
    }
    this.syncStats(true);
    this.host.syncHeroUnlockedElements?.(this.getEffectiveUnlockedElements());
    const step = ch.steps[this.save.stepIndex];
    const spawnZOffset = step.kind === 'defeat_boss' ? 14 : 6;
    const sy = getWalkableSurfaceHeight(step.x, step.z + spawnZOffset, (step.y ?? ch.startY) + 3);
    this.host.teleportPlayer(
      step.x,
      step.region === 'sunken' ? -18 : sy,
      step.z + spawnZOffset,
      0,
      step.region,
      ch.timeOfDay,
      ch.weather,
    );
    this.activeCinematic = null;
    this.activeDialogue = null;
    this.grimoireOpen = false;
    this.activateChapterStep(true);
    if (toDialogue && step.dialogueId) {
      this.openDialogue(step.dialogueId);
    }
    this.saveNow();
    this.host.onOverlayChanged(this.isBlockingOverlayOpen());
    this.host.requestHudEmit();
  }

  setMode(mode: GameMode): void {
    this.mode = mode;
    if (mode === 'practice') {
      this.clearMissionEntities();
      this.ensureLyraRig(false);
    } else {
      this.activateChapterStep(true);
    }
    this.host.syncHeroUnlockedElements?.(this.getEffectiveUnlockedElements());
    this.host.requestHudEmit();
  }

  private showChapterIntro(ch: ChapterDef): void {
    this.activeCinematic = {
      kind: 'chapter_intro',
      kicker: `Chapter ${ch.roman} of XII`,
      title: ch.title,
      subtitle: ch.subtitle,
      quote: ch.introQuote,
      body: ch.introBody,
      accentHex: REGIONS[ch.region].accentHex,
      ctaLabel: 'Begin Chapter',
    };
    this.host.onOverlayChanged(true);
    this.host.requestHudEmit();
  }

  dismissCinematic(): void {
    const cur = this.activeCinematic;
    if (!cur) return;
    this.activeCinematic = null;
    this.host.audio.unlock();
    this.host.audio.playLookToggle();

    if (cur.kind === 'chapter_outro') {
      const nextCh = this.getCurrentChapter();
      if (nextCh) {
        this.host.teleportPlayer(
          nextCh.startX,
          nextCh.startY,
          nextCh.startZ,
          nextCh.startYaw,
          nextCh.region,
          nextCh.timeOfDay,
          nextCh.weather,
        );
        this.activateChapterStep(true);
        this.showChapterIntro(nextCh);
        return;
      }
    }
    this.host.onOverlayChanged(this.isBlockingOverlayOpen());
    this.host.requestHudEmit();
  }

  openDialogue(scriptId: string): void {
    const script = DIALOGUE_SCRIPTS[scriptId];
    if (!script) return;
    this.activeDialogue = { scriptId, nodeId: script.startNodeId };
    this.host.audio.playDialogueBlip();
    this.host.onOverlayChanged(true);
    this.host.requestHudEmit();
  }

  advanceDialogue(choiceId?: string): void {
    if (!this.activeDialogue) return;
    const script = DIALOGUE_SCRIPTS[this.activeDialogue.scriptId];
    if (!script) {
      this.activeDialogue = null;
      this.host.onOverlayChanged(this.isBlockingOverlayOpen());
      return;
    }
    const node = script.nodes[this.activeDialogue.nodeId];
    if (!node) {
      this.activeDialogue = null;
      this.host.onOverlayChanged(this.isBlockingOverlayOpen());
      return;
    }

    let nextId: string | null = node.nextNodeId ?? null;
    if (node.choices && node.choices.length > 0) {
      const chosen = node.choices.find((c) => c.id === choiceId) ?? node.choices[0];
      nextId = chosen.nextNodeId;
      if (chosen.flagEffect) {
        if (chosen.flagEffect.mercyDelta) this.save.flags.mercy += chosen.flagEffect.mercyDelta;
        if (chosen.flagEffect.wrathDelta) this.save.flags.wrath += chosen.flagEffect.wrathDelta;
        if (chosen.flagEffect.truthDelta) this.save.flags.truth += chosen.flagEffect.truthDelta;
        if (typeof chosen.flagEffect.trustLyra === 'boolean') this.save.flags.trustLyra = chosen.flagEffect.trustLyra;
        if (typeof chosen.flagEffect.forgaveAuren === 'boolean') this.save.flags.forgaveAuren = chosen.flagEffect.forgaveAuren;
        if (chosen.flagEffect.secretBloodline) {
          this.save.flags.secretBloodline = true;
          this.pushToast('Secret Uncovered', 'Your gauntlet sigil matches Malakor’s royal crest.', '#c084fc');
        }
        if (chosen.flagEffect.secretSoulSplit) {
          this.save.flags.secretSoulSplit = true;
          this.pushToast('Truth Revealed', 'Character dossiers updated inside the Grimoire [I].', '#c084fc');
        }
      }
      if (chosen.finalEndingChoice) {
        this.pendingEndingChoice = chosen.finalEndingChoice;
      }
      if (chosen.rewardXp) this.awardXpAndGold(chosen.rewardXp, chosen.rewardGold ?? 0);
    }

    this.host.audio.playDialogueBlip();
    if (nextId && script.nodes[nextId]) {
      this.activeDialogue = { scriptId: script.id, nodeId: nextId };
    } else {
      const finishedId = script.id;
      this.activeDialogue = null;
      const step = this.getCurrentStep();
      if (step && step.kind === 'talk' && step.dialogueId === finishedId) {
        this.completeCurrentStep();
      }
      this.saveNow();
    }
    this.host.onOverlayChanged(this.isBlockingOverlayOpen());
    this.host.requestHudEmit();
  }

  skipDialogue(): void {
    if (!this.activeDialogue) return;
    const finishedId = this.activeDialogue.scriptId;
    this.activeDialogue = null;
    const step = this.getCurrentStep();
    if (step && step.kind === 'talk' && step.dialogueId === finishedId) {
      if (finishedId === 'ch4_survivor_secret') this.save.flags.secretBloodline = true;
      if (finishedId === 'ch9_betrayal') this.save.flags.secretSoulSplit = true;
      this.completeCurrentStep();
    }
    this.saveNow();
    this.host.onOverlayChanged(this.isBlockingOverlayOpen());
    this.host.requestHudEmit();
  }

  toggleGrimoire(force?: boolean, tab?: RpgHudState['grimoireTab']): void {
    const next = force ?? !this.grimoireOpen;
    this.grimoireOpen = next;
    if (tab) this.grimoireTab = tab;
    this.host.onOverlayChanged(this.isBlockingOverlayOpen());
    this.host.requestHudEmit();
  }

  setGrimoireTab(tab: RpgHudState['grimoireTab']): void {
    this.grimoireTab = tab;
    this.host.requestHudEmit();
  }

  upgradeSkill(key: SkillKey): void {
    const res = upgradeSkillPoint(this.save, key);
    if (!res.ok) return;
    this.save = res.next;
    this.syncStats(false);
    if (key === 'vitality') this.host.healPlayer(24);
    this.host.audio.playLookToggle();
    this.saveNow();
    this.host.requestHudEmit();
  }

  equipItem(itemId: string): void {
    const item = EQUIPMENT_BY_ID[itemId];
    if (!item || !this.save.inventoryIds.includes(itemId)) return;
    this.save.equipped[item.slot] = itemId;
    this.syncStats(false);
    this.host.audio.playLookToggle();
    this.pushToast('Equipped', item.name, '#e6be6a');
    this.saveNow();
    this.host.requestHudEmit();
  }

  updateCustomization(partial: Partial<HeroCustomization>): void {
    this.save.customization = { ...this.save.customization, ...partial };
    this.host.applyHeroCustomization(this.save.customization);
    this.saveNow();
    this.host.requestHudEmit();
  }

  toggleLyraCompanion(): void {
    if (this.save.chapterIndex < 4) return;
    this.save.lyraFollowing = !this.save.lyraFollowing;
    this.ensureLyraRig(this.isLyraCombatActive(), true);
    this.saveNow();
    this.host.requestHudEmit();
  }

  useElixir(): boolean {
    const p = this.host.getPlayer();
    if (p.isDead || this.save.elixirs <= 0 || p.hp >= p.maxHp) return false;
    this.save.elixirs -= 1;
    const heal = Math.round(p.maxHp * ELIXIR_HEAL_RATIO);
    this.host.healPlayer(heal);
    this.host.audio.playElixir();
    this.host.vfx.spawnRing(p.x, p.y - this.host.getVfxBaseY() + 0.3, p.z, '#5ef2a0', 0.4, 3.2, 0.48, 0.22, 0.9);
    this.host.emitCallout(p.x, p.y + 2.35, p.z, `+${heal} HP`, '#5ef2a0', false, true);
    this.saveNow();
    this.host.requestHudEmit();
    return true;
  }

  travelToObjective(): void {
    const ch = this.getCurrentChapter();
    const step = this.getCurrentStep();
    if (!ch || !step) return;
    const offsetZ = step.kind === 'defeat_boss' ? 14 : step.kind === 'seal_element' ? 9 : 7;
    const tx = step.x;
    const tz = step.z + offsetZ;
    const sy = getWalkableSurfaceHeight(tx, tz, (step.y ?? ch.startY) + 4);
    const ty = step.region === 'sunken' ? -18 : step.region === 'floating' ? Math.max(78, sy) : sy;
    this.grimoireOpen = false;
    this.host.teleportPlayer(
      tx,
      ty,
      tz,
      0,
      step.region,
      undefined,
      undefined,
      `Chapter ${ch.roman} · ${ch.title}`,
      step.objective,
    );
    this.ensureLyraRig(this.isLyraCombatActive(), true);
    this.host.onOverlayChanged(this.isBlockingOverlayOpen());
    this.host.requestHudEmit();
  }

  selectChapterReplay(chapterIndex: number): void {
    const ch = CHAPTERS[chapterIndex];
    if (!ch) return;
    const maxUnlocked = Math.max(this.save.chapterIndex, ...this.save.completedChapters.map((c) => c + 1), 0);
    if (chapterIndex > maxUnlocked) return;
    this.save.chapterIndex = chapterIndex;
    this.save.stepIndex = 0;
    this.grimoireOpen = false;
    this.host.teleportPlayer(ch.startX, ch.startY, ch.startZ, ch.startYaw, ch.region, ch.timeOfDay, ch.weather);
    this.activateChapterStep(true);
    this.showChapterIntro(ch);
    this.saveNow();
  }

  claimSideQuest(questId: string): void {
    const q = SIDE_QUESTS.find((item) => item.id === questId);
    if (!q || this.save.claimedSideQuests.includes(questId)) return;
    const progress = this.getSideQuestProgress(q.id);
    if (progress < q.targetCount) return;
    this.save.claimedSideQuests.push(questId);
    this.awardXpAndGold(q.rewardXp, q.rewardGold);
    if (q.rewardItemId) this.grantItem(q.rewardItemId);
    this.host.audio.playQuestComplete();
    this.pushToast(`Quest Complete: ${q.title}`, `+${q.rewardXp} XP · +${q.rewardGold} Gold`, '#5ef2a0');
    this.saveNow();
    this.host.requestHudEmit();
  }

  getSideQuestProgress(questId: string): number {
    const q = SIDE_QUESTS.find((item) => item.id === questId);
    if (!q) return 0;
    if (q.kind === 'discover') {
      const discovered = this.host.getPlayer().discoveredIds;
      if (q.targetRegion) {
        return LANDMARKS.filter((lm) => lm.region === q.targetRegion && discovered.has(lm.id)).length;
      }
      return discovered.size;
    }
    if (q.kind === 'artifacts') return this.save.artifactIds.length;
    return this.save.sideQuestProgress[questId] ?? 0;
  }

  private bumpSideQuest(kind: 'slay' | 'reactions' | 'elites', amount = 1): void {
    for (const q of SIDE_QUESTS) {
      if (q.kind !== kind || this.save.claimedSideQuests.includes(q.id)) continue;
      const prev = this.save.sideQuestProgress[q.id] ?? 0;
      const next = Math.min(q.targetCount, prev + amount);
      this.save.sideQuestProgress[q.id] = next;
      if (prev < q.targetCount && next >= q.targetCount) {
        this.pushToast('Side Quest Ready', `${q.title} — Claim in Grimoire [I]`, '#5eead4');
        this.host.audio.playQuestComplete();
      }
    }
  }

  onPlayerDeath(slainBy: string): void {
    this.save.deaths += 1;
    const ch = this.getCurrentChapter();
    const boss = this.getActiveBoss();
    const cp = this.getLastCheckpoint();
    this.defeatSnapshot = {
      slainBy,
      chapterTitle: ch ? `Chapter ${ch.roman} · ${ch.title}` : 'Free Exploration',
      checkpointName: cp.name,
      bossName: boss ? boss.name : null,
      bossHpPct: boss ? Math.max(1, Math.round((boss.hp / boss.maxHp) * 100)) : null,
      level: this.save.level,
      deaths: this.save.deaths,
    };
    this.saveNow();
  }

  respawnAtCheckpoint(): void {
    const cp = this.getLastCheckpoint();
    this.defeatSnapshot = null;
    this.save.elixirs = Math.max(this.save.elixirs, this.save.maxElixirs);
    this.syncStats(true);
    const sy = getWalkableSurfaceHeight(cp.x, cp.z, cp.y + 3);
    this.host.teleportPlayer(
      cp.x,
      cp.region === 'sunken' ? -18 : cp.region === 'floating' ? Math.max(78, sy) : sy,
      cp.z,
      cp.yaw,
      cp.region,
      undefined,
      undefined,
      cp.name,
      'Restored at Waystone Checkpoint',
    );
    // Cleanly reset active boss or mission wave while preserving all earned XP/level/gear/chapters
    this.activateChapterStep(true);
    this.ensureLyraRig(this.isLyraCombatActive(), true);
    this.host.audio.playCheckpoint();
    this.saveNow();
    this.host.requestHudEmit();
  }

  onPerfectParry(attackerX: number, attackerZ: number): void {
    this.save.perfectParries += 1;
    this.host.audio.playParry();
    const p = this.host.getPlayer();
    this.host.vfx.spawnRing(p.x, p.y - this.host.getVfxBaseY() + 1.1, p.z, '#ffe484', 0.4, 4.4, 0.34, 0.28, 0.95);
    this.host.emitCallout(p.x, p.y + 2.5, p.z, 'PERFECT PARRY!', '#ffe484', true, true);
    // Stagger nearby attacking enemy or boss!
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - attackerX, e.z - attackerZ) < 6.5) {
        if (e.kind === 'boss') {
          e.stagger = Math.min(e.maxStagger, e.stagger + 36);
          if (e.stagger >= e.maxStagger) {
            this.enterBossVulnerable(e);
          }
        } else {
          e.stunned = Math.max(e.stunned, 1.75);
          e.aiState = 'recover';
          e.aiTimer = 1.2;
          e.hasToken = false;
        }
      }
    }
  }

  private getLastCheckpoint() {
    return CHECKPOINTS.find((c) => c.id === this.save.lastCheckpointId) ?? CHECKPOINTS[0];
  }

  private activateNearestRegionCheckpoint(region: RegionId): void {
    const match = CHECKPOINTS.find((c) => c.region === region);
    if (!match) return;
    if (!this.save.activatedCheckpoints.includes(match.id)) {
      this.save.activatedCheckpoints.push(match.id);
    }
    this.save.lastCheckpointId = match.id;
  }

  private clearMissionEntities(): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].missionTag) {
        this.host.scene.remove(this.enemies[i].rig.root);
        this.enemies[i].rig.dispose();
        this.enemies.splice(i, 1);
      }
    }
    for (const n of this.stepNpcs) {
      this.host.scene.remove(n.rig.root);
      n.rig.dispose();
    }
    this.stepNpcs.length = 0;
    for (const s of this.stepSeals) {
      this.host.scene.remove(s.prop.group);
      s.prop.dispose();
    }
    this.stepSeals.length = 0;
  }

  private activateChapterStep(force = false): void {
    if (this.mode !== 'story') return;
    const ch = this.getCurrentChapter();
    const step = this.getCurrentStep();
    if (!ch || !step) {
      this.clearMissionEntities();
      this.stepInitializedKey = 'complete';
      this.ensureLyraRig(this.save.lyraFollowing, false);
      return;
    }

    const key = `${ch.index}:${this.save.stepIndex}`;
    if (!force && this.stepInitializedKey === key) return;
    this.stepInitializedKey = key;
    this.clearMissionEntities();

    const refY = step.y ?? ch.startY;
    const look = this.host.getLook();

    if (step.kind === 'talk' && step.npcId) {
      const sy = getWalkableSurfaceHeight(step.x, step.z, refY + 4);
      const rig = new StoryNpcRig(step.npcId, this.host.textures, look);
      rig.root.position.set(step.x, step.region === 'sunken' ? -18 : sy, step.z);
      this.host.scene.add(rig.root);
      const labelMap: Record<StoryCharacterId, string> = {
        auren: 'Auren, the Last Sage',
        lyra: 'Lyra, the Lost Guardian',
        drakon: 'Drakon, the Fallen Commander',
        malakor: 'Malakor, the Eternal King',
        villager: 'Elder Bren',
        awakened: 'The Awakened',
      };
      this.stepNpcs.push({
        id: `npc_${step.id}`,
        characterId: step.npcId,
        label: labelMap[step.npcId],
        x: step.x,
        y: step.region === 'sunken' ? -18 : sy,
        z: step.z,
        dialogueId: step.dialogueId,
        rig,
      });

      // Stage supporting characters visibly for dramatic ensemble story scenes (Ch 9 & Ch 11)
      if (step.id === 'ch9_talk') {
        for (const extra of [
          { cid: 'auren' as StoryCharacterId, dx: -4.2, dz: 2.4 },
          { cid: 'lyra' as StoryCharacterId, dx: 4.2, dz: 2.0 },
        ]) {
          const er = new StoryNpcRig(extra.cid, this.host.textures, look);
          er.root.position.set(step.x + extra.dx, -18, step.z + extra.dz);
          this.host.scene.add(er.root);
          this.stepNpcs.push({
            id: `extra_${extra.cid}`,
            characterId: extra.cid,
            label: labelMap[extra.cid],
            x: step.x + extra.dx,
            y: -18,
            z: step.z + extra.dz,
            rig: er,
          });
        }
      }
    } else if (step.kind === 'seal_element' && step.seals) {
      for (const s of step.seals) {
        const sy = getWalkableSurfaceHeight(s.x, s.z, (s.y ?? refY) + 4);
        const prop = createElementalSealMesh(s.element);
        prop.group.position.set(s.x, sy, s.z);
        this.host.scene.add(prop.group);
        this.stepSeals.push({ id: s.id, label: s.label, element: s.element, x: s.x, y: sy, z: s.z, ignited: false, prop });
      }
    } else if (step.kind === 'rescue' && step.rescues) {
      for (const r of step.rescues) {
        const sy = getWalkableSurfaceHeight(r.x, r.z, (r.y ?? refY) + 4);
        const rig = new StoryNpcRig('villager', this.host.textures, look);
        rig.root.position.set(r.x, sy, r.z);
        this.host.scene.add(rig.root);
        this.stepNpcs.push({
          id: r.id,
          characterId: 'villager',
          label: r.name,
          x: r.x,
          y: sy,
          z: r.z,
          rescueId: r.id,
          rescued: false,
          rig,
        });
      }
    } else if (step.kind === 'defeat_wave' && step.waves) {
      let totalIdx = 0;
      const total = step.waves.reduce((acc, w) => acc + w.count, 0);
      for (const w of step.waves) {
        for (let i = 0; i < w.count; i++) {
          const ang = (totalIdx / Math.max(1, total)) * Math.PI * 2 + 0.4;
          const dist = 6.5 + (totalIdx % 2) * 3.5;
          const sx = step.x + Math.sin(ang) * dist;
          const sz = step.z + Math.cos(ang) * dist;
          this.spawnEnemy(w.category, sx, sz, ch.recommendedLevel + (w.levelOffset ?? 0), {
            respawns: false,
            missionTag: key,
            refY: refY + 4,
          });
          totalIdx++;
        }
      }
    } else if (step.kind === 'defeat_boss' && step.bossId) {
      // Automatically bind regional checkpoint & top off 1 elixir floor before a boss battle
      this.activateNearestRegionCheckpoint(ch.region);
      this.save.elixirs = Math.max(this.save.elixirs, this.save.maxElixirs);
      const bx = step.bossArenaX ?? step.x;
      const bz = step.bossArenaZ ?? step.z;
      const by = step.bossArenaY ?? refY;
      this.spawnBoss(step.bossId, bx, bz, ch.recommendedLevel, key, by + 4);
      const spec = BOSS_SPECS[step.bossId];
      if (spec) {
        this.host.audio.playBossRoar();
        this.host.showBanner(spec.name, `${spec.title} · ${spec.arenaName}`, spec.accentHex, 'region', 3.6);
        this.pushToast(spec.name, spec.introQuote, spec.accentHex);
      }
    }

    this.ensureLyraRig(this.isLyraCombatActive(), force);
  }

  private completeCurrentStep(): void {
    const ch = this.getCurrentChapter();
    if (!ch) return;
    this.save.stepIndex += 1;
    if (this.save.stepIndex >= ch.steps.length) {
      if (!this.save.completedChapters.includes(ch.index)) {
        this.save.completedChapters.push(ch.index);
      }
      this.awardXpAndGold(ch.rewardXp, ch.rewardGold);
      this.save.skillPoints += ch.rewardSkillPoints;
      if (ch.rewardItemId) this.grantItem(ch.rewardItemId);
      if (ch.index === 4) {
        this.save.lyraFollowing = true;
      }
      this.save.chapterIndex = ch.index + 1;
      this.save.stepIndex = 0;
      this.save.elixirs = this.save.maxElixirs;
      this.syncStats(true);
      this.clearMissionEntities();
      this.host.audio.playQuestComplete();

      if (ch.index === CHAPTERS.length - 1) {
        // Trigger tailored cinematic ending!
        const endingId = resolveEndingId(this.save.flags, this.pendingEndingChoice);
        this.save.endingReached = endingId;
        const endDef = ENDINGS[endingId];
        this.activeCinematic = {
          kind: 'ending',
          kicker: 'The Forgotten Realms · Finale',
          title: endDef.title,
          subtitle: endDef.subtitle,
          quote: endDef.quote,
          body: endDef.body,
          accentHex: endDef.accentHex,
          endingId,
          stats: {
            level: this.save.level,
            enemiesSlain: this.save.enemiesSlain,
            bossesSlain: this.save.bossesSlain,
            artifacts: this.save.artifactIds.length,
            perfectParries: this.save.perfectParries,
            deaths: this.save.deaths,
          },
          ctaLabel: 'Continue Exploring Realms',
        };
        this.host.onTriggerEndingPhase();
      } else {
        this.activeCinematic = {
          kind: 'chapter_outro',
          kicker: `Chapter ${ch.roman} Complete`,
          title: ch.outroTitle,
          subtitle: `${ch.title} — Cleared`,
          body: ch.outroBody,
          accentHex: REGIONS[ch.region].accentHex,
          rewards: {
            xp: ch.rewardXp,
            gold: ch.rewardGold,
            skillPoints: ch.rewardSkillPoints,
            itemName: ch.rewardItemId ? EQUIPMENT_BY_ID[ch.rewardItemId]?.name : undefined,
          },
          ctaLabel: `Continue to Chapter ${CHAPTERS[ch.index + 1].roman}`,
        };
      }
      this.saveNow();
      this.host.onOverlayChanged(true);
      this.host.requestHudEmit();
      return;
    }

    this.host.audio.playLookToggle();
    this.activateChapterStep(true);
    this.saveNow();
    this.host.requestHudEmit();
  }

  private spawnEnemy(
    category: EnemyCategory,
    x: number,
    z: number,
    level: number,
    opts: { respawns: boolean; campId?: string; missionTag?: string; refY?: number },
  ): RpgEnemyEntity {
    const spec = ENEMY_ARCHETYPES[category];
    const rig = new RpgEnemyRig(spec, this.host.textures, this.host.getLook());
    const id = this.nextEnemyId++;
    const collision = this.host.getCollision?.();
    const clear = collision
      ? collision.findNearestClearPosition(x, opts.refY ?? 90, z, spec.radius, spec.height)
      : { x, z, y: getWalkableSurfaceHeight(x, z, opts.refY ?? 90) };
    const sx = clear.x;
    const sz = clear.z;
    const sy = clear.y;
    const maxHp = scaleEnemyStat(spec.baseHp, level, 0.24);
    const entity: RpgEnemyEntity = {
      id,
      kind: 'enemy',
      isPracticeBot: false,
      category,
      name: spec.label,
      level,
      x: sx,
      y: sy,
      z: sz,
      groundY: sy,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: Math.random() * Math.PI * 2,
      spawnX: sx,
      spawnZ: sz,
      patrolAngle: id * 1.4,
      lastSeenX: sx,
      lastSeenZ: sz,
      searchTimer: 0,
      hp: maxHp,
      maxHp,
      ghostHp: maxHp,
      stagger: 0,
      maxStagger: 100,
      phase: 1,
      alive: true,
      respawns: opts.respawns,
      koTimer: 0,
      respawnTimer: 0,
      spawnAnim: 0,
      hitFlash: 0,
      hurtTiltX: 0,
      hurtTiltZ: 0,
      stridePhase: id * 1.1,
      tumbleX: 0,
      tumbleZ: 0,
      burning: 0,
      burnTick: 0,
      soaked: 0,
      stunned: 0,
      aiState: opts.missionTag ? 'chase' : 'patrol',
      aiTimer: 0.6 + (id % 3) * 0.4,
      alertTimer: 0,
      attackCooldown: 1.0 + (id % 3) * 0.45,
      specialCooldown: 5.5,
      dodgeCooldown: 2.4,
      blockCooldown: 2.8,
      strafeDir: id % 2 === 0 ? 1 : -1,
      comboRemain: 0,
      hasToken: false,
      hitDoneThisAttack: false,
      pendingSpecialKind: null,
      castingLabel: null,
      campId: opts.campId,
      missionTag: opts.missionTag,
      rig,
    };
    rig.sync(entity, this.time, spec.windupDuration);
    this.host.scene.add(rig.root);
    this.enemies.push(entity);
    return entity;
  }

  private spawnBoss(
    bossId: string,
    x: number,
    z: number,
    level: number,
    missionTag: string,
    refY: number,
  ): void {
    const bossSpec = BOSS_SPECS[bossId];
    if (!bossSpec) return;
    const baseSpec = ENEMY_ARCHETYPES[bossSpec.rigKind === 'dragon' || bossSpec.rigKind === 'stalker' ? 'monster' : 'dark_knight'];
    const rig = new RpgEnemyRig(baseSpec, this.host.textures, this.host.getLook(), bossSpec);
    const id = this.nextEnemyId++;
    const collision = this.host.getCollision?.();
    const clear = collision
      ? collision.findNearestClearPosition(x, refY + 2, z, Math.min(1.5, bossSpec.radius), bossSpec.height)
      : { x, z, y: getWalkableSurfaceHeight(x, z, refY) };
    const sx = clear.x;
    const sz = clear.z;
    const sy = clear.y;
    const entity: RpgEnemyEntity = {
      id,
      kind: 'boss',
      isPracticeBot: false,
      category: 'elite_guard',
      bossSpec,
      name: bossSpec.name,
      level,
      x: sx,
      y: sy,
      z: sz,
      groundY: sy,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      spawnX: sx,
      spawnZ: sz,
      patrolAngle: 0,
      lastSeenX: sx,
      lastSeenZ: sz,
      searchTimer: 0,
      hp: bossSpec.baseHp,
      maxHp: bossSpec.baseHp,
      ghostHp: bossSpec.baseHp,
      stagger: 0,
      maxStagger: 100,
      phase: 1,
      alive: true,
      respawns: false,
      koTimer: 0,
      respawnTimer: 0,
      spawnAnim: 0,
      hitFlash: 0,
      hurtTiltX: 0,
      hurtTiltZ: 0,
      stridePhase: 0,
      tumbleX: 0,
      tumbleZ: 0,
      burning: 0,
      burnTick: 0,
      soaked: 0,
      stunned: 0,
      aiState: 'chase',
      aiTimer: 1.0,
      alertTimer: 0,
      attackCooldown: 1.65,
      specialCooldown: 4.8,
      dodgeCooldown: 4.0,
      blockCooldown: 5.0,
      strafeDir: 1,
      comboRemain: 0,
      hasToken: false,
      hitDoneThisAttack: false,
      pendingSpecialKind: null,
      castingLabel: null,
      missionTag,
      rig,
    };
    rig.sync(entity, this.time, 0.72);
    this.host.scene.add(rig.root);
    this.enemies.push(entity);
  }

  private awardXpAndGold(xp: number, gold: number): void {
    const res = grantXp(this.save.level, this.save.xp, this.save.skillPoints, xp);
    this.save.level = res.level;
    this.save.xp = res.xp;
    this.save.skillPoints = res.skillPoints;
    this.save.gold += Math.max(0, Math.round(gold));
    if (res.levelsGained > 0) {
      this.syncStats(true);
      this.host.audio.playLevelUp();
      const p = this.host.getPlayer();
      this.host.vfx.spawnRing(p.x, p.y - this.host.getVfxBaseY() + 0.3, p.z, '#ffe484', 0.5, 5.8, 0.65, 0.25, 0.96);
      this.host.showBanner(
        `Level ${this.save.level} Reached`,
        `+${res.levelsGained * 2} Skill Points · Open Grimoire [I]`,
        '#f2c96b',
        'landmark',
        3.4,
      );
    }
  }

  private grantItem(itemId: string): void {
    const item = EQUIPMENT_BY_ID[itemId];
    if (!item || this.save.inventoryIds.includes(itemId)) return;
    this.save.inventoryIds.push(itemId);
    // Auto-equip if the slot is currently empty
    if (!this.save.equipped[item.slot]) {
      this.save.equipped[item.slot] = itemId;
      this.syncStats(false);
    }
    this.pushToast(`${item.rarity.toUpperCase()} Acquired`, `${item.name} (${item.slot})`, item.rarity === 'legendary' ? '#f5b942' : item.rarity === 'epic' ? '#c084fc' : '#6be5ff');
  }

  private syncStats(fullRestore: boolean): void {
    const stats = computeDerivedStats(this.save);
    this.host.setPlayerStats(stats.maxHp, stats.maxStamina, fullRestore);
  }

  private pushToast(title: string, detail: string, accentHex: string): void {
    this.toastSeq += 1;
    this.toast = { title, detail, accentHex, seq: this.toastSeq };
    this.toastTimer = 3.8;
  }

  tryInteract(): boolean {
    if (this.mode !== 'story' || this.isBlockingOverlayOpen()) return false;
    const p = this.host.getPlayer();

    // 1. Story NPCs & Survivors
    for (const n of this.stepNpcs) {
      if (n.rescued) continue;
      if (Math.hypot(p.x - n.x, p.z - n.z) <= 5.4 && Math.abs(p.y - n.y) < 4.5) {
        if (n.dialogueId) {
          this.openDialogue(n.dialogueId);
          return true;
        }
        if (n.rescueId) {
          n.rescued = true;
          n.rig.root.visible = false;
          this.host.audio.playCheckpoint();
          this.host.vfx.spawnRing(n.x, n.y - this.host.getVfxBaseY() + 0.25, n.z, '#5ef2a0', 0.4, 3.6, 0.48, 0.2, 0.9);
          this.pushToast('Survivor Rescued', `${n.label} safely reached the road!`, '#5ef2a0');
          const remaining = this.stepNpcs.filter((x) => x.rescueId && !x.rescued).length;
          if (remaining === 0) {
            this.completeCurrentStep();
          }
          this.host.requestHudEmit();
          return true;
        }
      }
    }

    // 2. Ancient Artifacts
    for (const a of this.artifactProps) {
      if (this.save.artifactIds.includes(a.id)) continue;
      if (Math.hypot(p.x - a.x, p.z - a.z) <= 4.4 && Math.abs(p.y - a.y) < 4.2) {
        const def = ANCIENT_ARTIFACTS.find((x) => x.id === a.id);
        this.save.artifactIds.push(a.id);
        this.syncStats(false);
        this.awardXpAndGold(180, 120);
        this.host.audio.playLevelUp();
        this.host.vfx.spawnRing(a.x, a.y - this.host.getVfxBaseY() + 0.5, a.z, '#ffe484', 0.4, 4.8, 0.58, 0.24, 0.95);
        if (def) {
          this.host.showBanner(def.name, `Ancient Artifact (${this.save.artifactIds.length}/8)`, '#f2c96b', 'landmark', 3.4);
        }
        this.saveNow();
        this.host.requestHudEmit();
        return true;
      }
    }

    // 3. Checkpoint Waystones
    for (const cp of this.checkpointProps) {
      if (Math.hypot(p.x - cp.x, p.z - cp.z) <= 5.2 && Math.abs(p.y - cp.y) < 4.2) {
        const def = CHECKPOINTS.find((x) => x.id === cp.id);
        if (!this.save.activatedCheckpoints.includes(cp.id)) {
          this.save.activatedCheckpoints.push(cp.id);
        }
        this.save.lastCheckpointId = cp.id;
        this.save.elixirs = this.save.maxElixirs;
        this.syncStats(true);
        this.host.audio.playCheckpoint();
        this.host.vfx.spawnRing(cp.x, cp.y - this.host.getVfxBaseY() + 0.2, cp.z, '#f2c96b', 0.5, 5.2, 0.62, 0.25, 0.95);
        if (def) {
          this.host.showBanner(def.name, 'Waystone Activated · Vitality & Elixirs Restored', '#f2c96b', 'landmark', 3.0);
        }
        this.saveNow();
        this.host.requestHudEmit();
        return true;
      }
    }

    return false;
  }

  private getNearestInteractPrompt(): InteractPromptHud | null {
    if (this.mode !== 'story' || this.isBlockingOverlayOpen()) return null;
    const p = this.host.getPlayer();

    for (const n of this.stepNpcs) {
      if (n.rescued) continue;
      if (Math.hypot(p.x - n.x, p.z - n.z) <= 5.4 && Math.abs(p.y - n.y) < 4.5) {
        if (n.dialogueId) {
          return { label: `Speak with ${n.label}`, sublabel: 'Story Dialogue', kind: 'npc', accentHex: '#7aa7ff' };
        }
        if (n.rescueId) {
          return { label: `Rescue ${n.label}`, sublabel: 'Escort to Safety', kind: 'survivor', accentHex: '#5ef2a0' };
        }
      }
    }
    for (const a of this.artifactProps) {
      if (this.save.artifactIds.includes(a.id)) continue;
      if (Math.hypot(p.x - a.x, p.z - a.z) <= 4.4 && Math.abs(p.y - a.y) < 4.2) {
        const def = ANCIENT_ARTIFACTS.find((x) => x.id === a.id);
        return { label: `Claim ${def?.name ?? 'Artifact'}`, sublabel: def?.bonusText ?? 'Ancient Relic', kind: 'artifact', accentHex: '#f2c96b' };
      }
    }
    for (const cp of this.checkpointProps) {
      if (Math.hypot(p.x - cp.x, p.z - cp.z) <= 5.2 && Math.abs(p.y - cp.y) < 4.2) {
        const def = CHECKPOINTS.find((x) => x.id === cp.id);
        return {
          label: `Rest at ${def?.name ?? 'Waystone'}`,
          sublabel: 'Set Checkpoint · Restore HP & Elixirs',
          kind: 'checkpoint',
          accentHex: '#f2c96b',
        };
      }
    }
    for (const s of this.stepSeals) {
      if (s.ignited) continue;
      if (Math.hypot(p.x - s.x, p.z - s.z) <= 7.5) {
        const cfg = ELEMENT_CONFIGS[s.element];
        return {
          label: `Strike ${s.label}`,
          sublabel: `Use ${cfg.label} [${cfg.keyIndex}] Power + Attack`,
          kind: 'seal',
          accentHex: cfg.primaryHex,
        };
      }
    }
    return null;
  }

  resolveAreaHit(query: HitQuery): boolean {
    if (this.mode !== 'story') return false;
    let hitAny = false;
    const p = this.host.getPlayer();
    const stats = computeDerivedStats(this.save);
    const vfxBaseY = this.host.getVfxBaseY();

    // Check elemental puzzle / campaign seal obelisks!
    for (const s of this.stepSeals) {
      if (s.ignited) continue;
      const d = Math.hypot(s.x - query.x, s.z - query.z);
      if (d <= query.radius + 2.1) {
        if (query.element === s.element) {
          s.ignited = true;
          hitAny = true;
          this.host.audio.playCheckpoint();
          const cfg = ELEMENT_CONFIGS[s.element];
          this.host.vfx.spawnRing(s.x, s.y - vfxBaseY + 0.3, s.z, cfg.primaryHex, 0.5, 6.2, 0.6, 0.28, 0.98);
          this.host.emitCallout(s.x, s.y + 3.4, s.z, 'SEAL ATTUNED!', cfg.secondaryHex, true, true);
          if (this.stepSeals.every((item) => item.ignited)) {
            this.completeCurrentStep();
          }
          this.host.requestHudEmit();
        } else if (!query.hitSet.has(-99)) {
          query.hitSet.add(-99);
          const need = ELEMENT_CONFIGS[s.element];
          this.host.emitCallout(s.x, s.y + 3.1, s.z, `Requires ${need.label} [${need.keyIndex}]`, need.primaryHex, false, true);
        }
      }
    }

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive || query.hitSet.has(e.id)) continue;
      const spec = ENEMY_ARCHETYPES[e.category];
      const rad = e.bossSpec ? e.bossSpec.radius : spec.radius;
      const height = e.bossSpec ? e.bossSpec.height : spec.height;
      const dx = e.x - query.x;
      const dz = e.z - query.z;
      const dist = Math.hypot(dx, dz);
      if (dist > query.radius + rad) continue;

      if (query.damage <= 0 && query.pullStrength) {
        if (e.kind !== 'boss' && dist > 0.7) {
          e.vx += (-dx / dist) * query.pullStrength * 0.04;
          e.vz += (-dz / dist) * query.pullStrength * 0.04;
        }
        continue;
      }

      // Agile Assassins can reactively side-dodge light attacks if cooldown is ready
      if (
        e.kind === 'enemy' &&
        spec.canDodge &&
        !query.heavy &&
        e.dodgeCooldown <= 0 &&
        e.stunned <= 0 &&
        e.aiState !== 'attack'
      ) {
        e.dodgeCooldown = 4.2;
        e.aiState = 'dodge';
        e.aiTimer = 0.28;
        const nx = -dz / (dist || 1);
        const nz = dx / (dist || 1);
        e.vx = nx * 16.5 * e.strafeDir;
        e.vz = nz * 16.5 * e.strafeDir;
        e.strafeDir = -e.strafeDir;
        query.hitSet.add(e.id);
        this.host.emitCallout(e.x, e.y + height + 0.3, e.z, 'EVADED', '#c8a2ff', false, false);
        continue;
      }

      query.hitSet.add(e.id);
      hitAny = true;

      const reaction = resolveElementalReaction(query.element, {
        burning: e.burning,
        soaked: e.soaked,
        stunned: e.stunned,
        airborne: e.y > e.groundY + 0.45,
      });

      const weak = computeEnemyWeaknessMultiplier(query.element, {
        weakness: e.bossSpec ? e.bossSpec.weakness : spec.weakness,
        resistance: e.bossSpec ? e.bossSpec.resistance : spec.resistance,
        isVulnerable: e.aiState === 'vulnerable',
        isBlocking: e.aiState === 'block',
        isHeavy: query.heavy,
        hasReaction: Boolean(reaction),
      });

      const rawBase = query.damage * stats.powerMultiplier * stats.elementMultipliers[query.element];
      const baseCalc = computeHitDamage(rawBase, query.comboStep, p.combo, reaction);
      const isCrit = ((e.id * 19 + Math.round(this.time * 100)) % 100) / 100 < stats.critChance;
      const finalDmg = Math.max(1, Math.round(baseCalc * weak.multiplier * (isCrit ? 1.45 : 1.0)));

      if (weak.guardBroken) {
        e.aiState = 'recover';
        e.aiTimer = 1.05;
        e.stunned = Math.max(e.stunned, 1.4);
        this.host.emitCallout(e.x, e.y + height + 0.65, e.z, 'GUARD BROKEN!', '#ffe27a', true, true);
      } else if (e.aiState === 'block') {
        this.host.audio.playBlock();
        this.host.emitCallout(e.x, e.y + height + 0.45, e.z, `BLOCKED ${finalDmg}`, '#8fd8ff', false, false);
      }

      e.hp = Math.max(0, e.hp - finalDmg);
      e.hitFlash = 0.085;
      e.lastSeenX = p.x;
      e.lastSeenZ = p.z;
      if (e.aiState === 'patrol' || e.aiState === 'search') {
        e.aiState = 'chase';
      }

      // Boss stagger bar & vulnerability window
      if (e.kind === 'boss' && e.bossSpec && e.aiState !== 'vulnerable') {
        const stagGain = (query.heavy ? 18 : 7) + (reaction ? 16 : 0) + (weak.affinity === 'weak' ? 8 : 0);
        e.stagger = Math.min(e.maxStagger, e.stagger + stagGain);
        if (e.stagger >= e.maxStagger) {
          this.enterBossVulnerable(e);
        }
        // Check multi-phase transition
        const nextPhase = evaluateBossPhase(e.hp, e.maxHp, e.bossSpec.phaseCount);
        if (nextPhase > e.phase && e.hp > 0) {
          e.phase = nextPhase;
          e.aiState = 'recover';
          e.aiTimer = 0.75;
          e.specialCooldown = 1.2;
          e.stagger = 0;
          this.host.audio.playBossRoar();
          this.host.vfx.spawnRing(e.x, e.y - vfxBaseY + 0.25, e.z, e.bossSpec.accentHex, 0.8, 12, 0.68, 0.35, 0.96);
          const line = e.bossSpec.phaseLines[nextPhase - 2] ?? `${e.name} enters Phase ${nextPhase}!`;
          this.pushToast(`${e.name} · Phase ${nextPhase}`, line, e.bossSpec.accentHex);
          // Malakor summons 2 shadow guards upon entering Phase II
          if (e.bossSpec.rigKind === 'malakor' && nextPhase === 2) {
            this.spawnEnemy('assassin', e.x - 7, e.z + 5, 11, { respawns: false, missionTag: e.missionTag, refY: e.y + 3 });
            this.spawnEnemy('elite_guard', e.x + 7, e.z + 5, 11, { respawns: false, missionTag: e.missionTag, refY: e.y + 3 });
          }
        }
      }

      // Knockback physics (bosses resist hard displacement)
      const resist = e.kind === 'boss' ? 0.14 : spec.knockbackResist;
      const d = dist || 1;
      const kx = Math.hypot(query.dirX, query.dirZ) < 0.01 || query.radius >= 6.5 ? dx / d : query.dirX;
      const kz = Math.hypot(query.dirX, query.dirZ) < 0.01 || query.radius >= 6.5 ? dz / d : query.dirZ;
      e.vx += kx * (query.knockback + (reaction?.extraKnockback ?? 0)) * resist;
      e.vz += kz * (query.knockback + (reaction?.extraKnockback ?? 0)) * resist;
      if (e.kind !== 'boss') {
        if (reaction?.slamDown) {
          e.vy = -19;
        } else {
          const lift = (query.lift + (reaction?.extraLift ?? 0)) * resist;
          if (lift > 0.2) e.vy = Math.max(e.vy * 0.35 + lift, lift);
        }
      }

      e.hurtTiltX = THREE.MathUtils.clamp(-kz * 0.45, -0.55, 0.55);
      e.hurtTiltZ = THREE.MathUtils.clamp(kx * 0.45, -0.55, 0.55);

      if (e.kind !== 'boss' && (spec.poise === 0 || query.heavy || reaction)) {
        if (e.aiState === 'windup') {
          e.aiState = 'recover';
          e.aiTimer = 0.55;
          e.hasToken = false;
        }
      }

      if (reaction) {
        this.bumpSideQuest('reactions', 1);
        if (reaction.consumeBurning) e.burning = 0;
        if (reaction.consumeSoaked) e.soaked = 0;
        if (reaction.extraStun > 0 && e.kind !== 'boss') e.stunned = Math.max(e.stunned, reaction.extraStun);
        this.host.vfx.spawnReactionBurst(e.x, e.y - vfxBaseY, e.z, reaction.type);
        this.host.audio.playReaction(reaction.type);
        this.host.emitCallout(e.x, e.y + height + 0.82, e.z, reaction.label, reaction.color, true, true);
      } else {
        if (query.element === 'fire') {
          e.burning = 4.2;
          e.burnTick = 0.7;
        } else if (query.element === 'water') {
          e.soaked = 4.6;
        } else if (query.element === 'stone' && query.heavy && e.kind !== 'boss') {
          e.stunned = Math.max(e.stunned, 0.7);
        }
      }

      if (e.aiState !== 'block' || weak.guardBroken) {
        const label =
          weak.affinity === 'weak'
            ? `${finalDmg}!`
            : isCrit
              ? `${finalDmg}★`
              : `${finalDmg}`;
        const color = reaction
          ? reaction.color
          : weak.affinity === 'weak'
            ? '#ffe27a'
            : weak.affinity === 'resist'
              ? '#9ba4b5'
              : ELEMENT_CONFIGS[query.element].secondaryHex;
        this.host.emitCallout(e.x + (Math.random() - 0.5) * 0.8, e.y + height + 0.2, e.z, label, color, false, query.heavy || isCrit || Boolean(reaction));
      }

      this.host.onHitEnemy(query.hitstop, query.trauma, finalDmg, reaction ? { type: reaction.type, label: reaction.label, color: reaction.color } : null);

      if (e.hp <= 0) {
        this.handleEnemyKilled(e, query.element);
      }
    }

    return hitAny;
  }

  private enterBossVulnerable(e: RpgEnemyEntity): void {
    e.stagger = 0;
    e.aiState = 'vulnerable';
    e.aiTimer = 3.2;
    e.castingLabel = null;
    e.pendingSpecialKind = null;
    this.host.audio.playParry();
    this.host.vfx.spawnRing(e.x, e.y - this.host.getVfxBaseY() + 0.4, e.z, '#ffe484', 0.6, 7.2, 0.5, 0.25, 0.95);
    this.host.emitCallout(e.x, e.y + (e.bossSpec?.height ?? 3.4) + 0.8, e.z, 'STAGGERED!', '#ffe484', true, true);
    if (this.isLyraCombatActive()) {
      this.lyraBark = 'Staggered! Strike with everything you have!';
      this.lyraBarkTimer = 2.8;
    }
  }

  private handleEnemyKilled(e: RpgEnemyEntity, element: ElementType): void {
    e.alive = false;
    e.koTimer = 0;
    e.respawnTimer = e.respawns ? 34 : 9999;
    e.hasToken = false;
    e.burning = 0;
    e.soaked = 0;
    e.stunned = 0;
    e.castingLabel = null;
    this.host.onEnemyKilled();
    this.host.audio.playBotKo();
    this.host.vfx.emitBurst(e.x, e.y - this.host.getVfxBaseY() + 1.4, e.z, e.kind === 'boss' ? 38 : 20, [ELEMENT_CONFIGS[element].primaryHex, '#ffe7a0', '#ffffff'], {
      speedMin: 4,
      speedMax: e.kind === 'boss' ? 16 : 11,
      upMin: 4,
      upMax: 12,
      gravity: 16,
      sizeStart: e.kind === 'boss' ? 1.4 : 1.0,
    });

    if (e.kind === 'boss' && e.bossSpec) {
      this.save.bossesSlain += 1;
      this.awardXpAndGold(e.bossSpec.xpReward, e.bossSpec.goldReward);
      this.grantItem(e.bossSpec.dropItemId);
      this.save.elixirs = Math.min(this.save.maxElixirs, this.save.elixirs + 2);
      this.pushToast(`${e.bossSpec.name} Defeated`, e.bossSpec.defeatLine, e.bossSpec.accentHex);
      this.saveNow();
      const step = this.getCurrentStep();
      if (step && step.kind === 'defeat_boss' && step.bossId === e.bossSpec.id) {
        // Clear any summoned minions
        for (const m of this.enemies) {
          if (m.alive && m.missionTag === e.missionTag && m.id !== e.id) {
            m.alive = false;
            m.koTimer = 0;
          }
        }
        const unlocks = e.bossSpec.unlocksElement;
        if (unlocks && !this.save.unlockedElements.includes(unlocks) && this.host.onTriggerBossAwakening) {
          this.host.onTriggerBossAwakening(e.bossSpec, e.x, e.y, e.z);
          return;
        }
        this.completeCurrentStep();
      }
      return;
    }

    const spec = ENEMY_ARCHETYPES[e.category];
    this.save.enemiesSlain += 1;
    this.bumpSideQuest('slay', 1);
    if (e.category === 'dark_knight' || e.category === 'monster' || e.category === 'elite_guard') {
      this.bumpSideQuest('elites', 1);
    }
    const xp = scaleEnemyStat(spec.xpReward, e.level, 0.22);
    const gold = scaleEnemyStat(spec.goldReward, e.level, 0.18);
    this.awardXpAndGold(xp, gold);

    this.lootSeed = (this.lootSeed * 1664525 + 1013904223) >>> 0;
    const loot = rollEnemyLoot(e.category, this.save.inventoryIds, (this.lootSeed % 10000) / 10000);
    if (loot.itemId) this.grantItem(loot.itemId);
    if (loot.elixirDrop && this.save.elixirs < this.save.maxElixirs) {
      this.save.elixirs += 1;
      this.host.emitCallout(e.x, e.y + 1.8, e.z, '+1 ELIXIR', '#5ef2a0', false, false);
    }

    const step = this.getCurrentStep();
    if (step && step.kind === 'defeat_wave' && e.missionTag === this.stepInitializedKey) {
      const aliveWave = this.enemies.filter((x) => x.alive && x.missionTag === this.stepInitializedKey).length;
      if (aliveWave === 0) {
        this.completeCurrentStep();
      }
    }
    this.saveNow();
  }

  update(simDt: number, realDt: number, isPlaying: boolean): void {
    this.time += realDt;
    if (this.toastTimer > 0) {
      this.toastTimer -= realDt;
      if (this.toastTimer <= 0) this.toast = null;
    }
    if (this.lyraBarkTimer > 0) {
      this.lyraBarkTimer -= realDt;
      if (this.lyraBarkTimer <= 0) this.lyraBark = null;
    }

    // Update static shrines & artifact crystals
    for (const cp of this.checkpointProps) {
      cp.prop.update(this.time, this.save.activatedCheckpoints.includes(cp.id));
    }
    for (const art of this.artifactProps) {
      art.prop.update(this.time, this.save.artifactIds.includes(art.id));
    }
    for (const s of this.stepSeals) {
      s.prop.update(this.time, s.ignited);
    }

    const p = this.host.getPlayer();
    const activeSpeakerId = this.activeDialogue
      ? DIALOGUE_SCRIPTS[this.activeDialogue.scriptId]?.nodes[this.activeDialogue.nodeId]?.speaker ?? null
      : null;
    for (const n of this.stepNpcs) {
      if (n.rescued) continue;
      const yaw = Math.atan2(n.x - p.x, n.z - p.z);
      n.rig.root.rotation.y = yaw;
      n.rig.update(this.time, 0, false, n.characterId === activeSpeakerId);
    }

    const awakeningActive = Boolean(this.host.isAwakeningActive?.());
    const step = this.getCurrentStep();
    const showBeacon =
      isPlaying &&
      !awakeningActive &&
      this.mode === 'story' &&
      !this.isBlockingOverlayOpen() &&
      Boolean(step) &&
      step!.kind !== 'defeat_boss' &&
      !this.getActiveBoss();
    if (showBeacon && step) {
      const sy = getWalkableSurfaceHeight(step.x, step.z, (step.y ?? 18) + 4);
      this.objectiveBeacon.group.position.set(step.x, step.region === 'sunken' ? -18 : sy, step.z);
      this.objectiveBeacon.update(this.time, true);
    } else {
      this.objectiveBeacon.update(this.time, false);
    }

    if (!isPlaying || awakeningActive || this.mode !== 'story' || this.isBlockingOverlayOpen()) return;

    // Check 'reach' campaign objective
    if (step && step.kind === 'reach') {
      const dist = Math.hypot(p.x - step.x, p.z - step.z);
      if (dist <= (step.radius ?? 22)) {
        this.completeCurrentStep();
      }
    }

    // Active companion Lyra AI
    this.updateLyra(simDt);
    // Active 6-category enemies & multi-phase bosses AI
    this.updateEnemies(simDt);
  }

  private updateLyra(simDt: number): void {
    const active = this.isLyraCombatActive();
    this.ensureLyraRig(active, false);
    if (!active || !this.lyraRig) return;

    const p = this.host.getPlayer();
    const collision = this.host.getCollision?.();
    const distToPlayer = Math.hypot(p.x - this.lyraX, p.z - this.lyraZ);
    // Warp beside player after long fast-travel or soaring flight
    if (distToPlayer > 52) {
      if (collision) {
        const clear = collision.findNearestClearPosition(
          p.x - 3.8,
          p.y + 1.5,
          p.z + 2.8,
          PLAYER_COLLIDER_SPEC.radius,
          PLAYER_COLLIDER_SPEC.height,
        );
        this.lyraX = clear.x;
        this.lyraY = clear.y;
        this.lyraZ = clear.z;
      } else {
        this.lyraX = p.x - 3.8;
        this.lyraZ = p.z + 2.8;
        this.lyraY = getWalkableSurfaceHeight(this.lyraX, this.lyraZ, p.y + 4);
      }
    }

    this.lyraAttackCd = Math.max(0, this.lyraAttackCd - simDt);
    this.lyraSwingTimer = Math.max(0, this.lyraSwingTimer - simDt);
    this.lyraHp = Math.min(this.lyraMaxHp, this.lyraHp + simDt * 8);

    // Find closest active hostile enemy within 26m of player
    let target: RpgEnemyEntity | null = null;
    let bestD = 26;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.aiState === 'patrol' && !e.missionTag) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < bestD) {
        bestD = d;
        target = e;
      }
    }

    let moveSpd = 0;
    let wantVx = 0;
    let wantVz = 0;
    if (target) {
      const dx = target.x - this.lyraX;
      const dz = target.z - this.lyraZ;
      const d = Math.hypot(dx, dz) || 0.01;
      const desiredYaw = Math.atan2(-dx, -dz);
      this.lyraYaw += shortestAngleDiff(this.lyraYaw, desiredYaw) * (1 - Math.exp(-10 * simDt));
      const reach = (target.bossSpec?.radius ?? 0.8) + 2.3;
      if (d > reach) {
        const spd = 9.2;
        wantVx = (dx / d) * spd;
        wantVz = (dz / d) * spd;
        moveSpd = spd;
      } else if (this.lyraAttackCd <= 0) {
        this.lyraAttackCd = 1.45;
        this.lyraSwingTimer = 0.34;
        const dmg = Math.round(18 + this.save.level * 5.2);
        target.hp = Math.max(0, target.hp - dmg);
        target.hitFlash = 0.06;
        if (target.kind === 'boss') {
          target.stagger = Math.min(target.maxStagger, target.stagger + 4);
        }
        this.host.vfx.spawnRing(target.x, target.y - this.host.getVfxBaseY() + 1.1, target.z, '#7ef7eb', 0.25, 2.2, 0.26, 0.16, 0.78);
        this.host.emitCallout(target.x, target.y + 2.1, target.z, `${dmg}`, '#7ef7eb', false, false);
        if (this.lyraBarkTimer <= 0 && Math.random() < 0.2) {
          this.lyraBark = LYRA_BARKS[Math.floor(Math.random() * LYRA_BARKS.length)];
          this.lyraBarkTimer = 2.6;
        }
        if (target.hp <= 0) {
          this.handleEnemyKilled(target, 'air');
        }
      }
    } else {
      const followX = p.x - Math.cos(p.yaw) * 3.4 + Math.sin(p.yaw) * 2.8;
      const followZ = p.z + Math.sin(p.yaw) * 3.4 + Math.cos(p.yaw) * 2.8;
      const dx = followX - this.lyraX;
      const dz = followZ - this.lyraZ;
      const d = Math.hypot(dx, dz);
      if (d > 1.2) {
        const spd = Math.min(12.5, d * 2.8);
        wantVx = (dx / d) * spd;
        wantVz = (dz / d) * spd;
        this.lyraYaw += shortestAngleDiff(this.lyraYaw, Math.atan2(-dx, -dz)) * (1 - Math.exp(-9 * simDt));
        moveSpd = spd;
      }
    }

    if (collision) {
      const res = collision.resolveActorMove({
        x: this.lyraX,
        y: this.lyraY,
        z: this.lyraZ,
        vx: wantVx,
        vy: 0,
        vz: wantVz,
        dt: simDt,
        radius: PLAYER_COLLIDER_SPEC.radius,
        height: PLAYER_COLLIDER_SPEC.height,
        stepHeight: PLAYER_COLLIDER_SPEC.stepHeight,
        grounded: true,
        soaring: false,
        isSwimming: p.y < SEA_LEVEL - 1.1,
      });
      this.lyraX = res.x;
      this.lyraY = res.y;
      this.lyraZ = res.z;
    } else {
      this.lyraX += wantVx * simDt;
      this.lyraZ += wantVz * simDt;
      this.lyraY = getWalkableSurfaceHeight(this.lyraX, this.lyraZ, Math.max(this.lyraY, p.y) + 3.5);
    }
    this.lyraRig.root.position.set(this.lyraX, this.lyraY, this.lyraZ);
    this.lyraRig.root.rotation.y = this.lyraYaw;
    this.lyraRig.update(this.time, moveSpd, this.lyraSwingTimer > 0);
  }

  private updateEnemies(simDt: number): void {
    const p = this.host.getPlayer();
    const vfxBaseY = this.host.getVfxBaseY();
    let activeTokens = 0;
    for (const e of this.enemies) {
      if (e.alive && e.kind === 'enemy' && e.hasToken) activeTokens++;
    }

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const spec = ENEMY_ARCHETYPES[e.category];
      const boss = e.bossSpec;

      if (!e.alive) {
        e.koTimer += simDt;
        e.respawnTimer -= simDt;
        e.rig.sync(e, this.time, spec.windupDuration);
        if (e.respawns && e.respawnTimer <= 0 && Math.hypot(p.x - e.spawnX, p.z - e.spawnZ) > 36) {
          e.alive = true;
          e.x = e.spawnX;
          e.z = e.spawnZ;
          e.groundY = getWalkableSurfaceHeight(e.x, e.z, 90);
          e.y = e.groundY;
          e.hp = e.maxHp;
          e.ghostHp = e.maxHp;
          e.aiState = 'patrol';
          e.spawnAnim = 0;
        }
        continue;
      }

      const dxP = p.x - e.x;
      const dzP = p.z - e.z;
      const distP = Math.hypot(dxP, dzP) || 0.01;
      const vertDist = Math.abs(p.y - e.y);

      // Cull distant idle patrols outside 125m to keep CPU light
      if (!e.missionTag && distP > 125) {
        e.rig.root.visible = false;
        continue;
      }
      e.rig.root.visible = true;

      if (e.spawnAnim < 1) e.spawnAnim = Math.min(1, e.spawnAnim + simDt * 2.6);
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - simDt);
      e.hurtTiltX = THREE.MathUtils.damp(e.hurtTiltX, 0, 12, simDt);
      e.hurtTiltZ = THREE.MathUtils.damp(e.hurtTiltZ, 0, 12, simDt);
      e.ghostHp = THREE.MathUtils.damp(e.ghostHp, e.hp, 4.6, simDt);
      e.attackCooldown = Math.max(0, e.attackCooldown - simDt);
      e.specialCooldown = Math.max(0, e.specialCooldown - simDt);
      e.dodgeCooldown = Math.max(0, e.dodgeCooldown - simDt);
      e.blockCooldown = Math.max(0, e.blockCooldown - simDt);

      // Real elemental status ticks (burning CAN finish off enemies)
      if (e.burning > 0) {
        e.burning = Math.max(0, e.burning - simDt);
        e.burnTick -= simDt;
        if (e.burnTick <= 0 && e.alive) {
          e.burnTick = 0.72;
          const burnDmg = Math.round(7 + this.save.level * 1.8);
          e.hp = Math.max(0, e.hp - burnDmg);
          this.host.emitCallout(e.x, e.y + (boss?.height ?? spec.height) + 0.12, e.z, `${burnDmg}`, '#ff8a3d', false, false);
          if (e.hp <= 0) {
            this.handleEnemyKilled(e, 'fire');
            continue;
          }
        }
      }
      if (e.soaked > 0) e.soaked = Math.max(0, e.soaked - simDt);
      if (e.stunned > 0) e.stunned = Math.max(0, e.stunned - simDt);

      const slowFactor = e.soaked > 0 ? 0.68 : 1.0;
      const nx = dxP / distP;
      const nz = dzP / distP;
      const tx = -nz * e.strafeDir;
      const tz = nx * e.strafeDir;

      const phaseSpeedBoost = boss ? 1 + (e.phase - 1) * 0.16 : 1.0;
      const windupDur = boss ? Math.max(0.46, 0.72 - (e.phase - 1) * 0.09) : spec.windupDuration;

      if (!p.isDead && e.y <= e.groundY + 0.16 && e.stunned <= 0) {
        if (e.kind === 'boss' && boss) {
          const targetYaw = Math.atan2(-dxP, -dzP);
          e.yaw += shortestAngleDiff(e.yaw, targetYaw) * (1 - Math.exp(-7.2 * simDt));

          if (e.aiState === 'vulnerable') {
            e.vx = THREE.MathUtils.damp(e.vx, 0, 10, simDt);
            e.vz = THREE.MathUtils.damp(e.vz, 0, 10, simDt);
            e.aiTimer -= simDt;
            if (e.aiTimer <= 0) {
              e.aiState = 'chase';
            }
          } else if (e.aiState === 'special') {
            e.vx = THREE.MathUtils.damp(e.vx, 0, 8, simDt);
            e.vz = THREE.MathUtils.damp(e.vz, 0, 8, simDt);
            e.aiTimer -= simDt;
            if (e.aiTimer <= 0) {
              const kind = e.pendingSpecialKind ?? 'nova';
              const spDmg = Math.round(boss.specialDamage * (1 + (e.phase - 1) * 0.12));
              if (kind === 'nova') {
                const rad = boss.rigKind === 'malakor' || boss.rigKind === 'dragon' ? 11.8 : 9.4;
                this.host.vfx.spawnRing(e.x, e.y - vfxBaseY + 0.24, e.z, boss.accentHex, 1.0, rad, 0.52, 0.36, 0.96);
                this.host.audio.playImpact(boss.rigKind === 'dragon' ? 'fire' : 'stone', true);
                if (distP <= rad && vertDist < 3.4) {
                  const res = this.host.damagePlayer(spDmg, dxP, dzP, boss.name, e.phase === 3);
                  if (res.parried) this.onPerfectParry(e.x, e.z);
                }
              } else if (kind === 'barrage') {
                const count = e.phase === 3 ? 7 : 5;
                const spread = 1.25;
                const baseAng = Math.atan2(dxP, dzP);
                for (let k = 0; k < count; k++) {
                  const a = baseAng + ((k / (count - 1)) - 0.5) * spread;
                  this.host.vfx.spawnBotOrb(e.x, e.y - vfxBaseY + 2.0, e.z, Math.sin(a), Math.cos(a), Math.round(boss.baseDamage * 0.82));
                }
                this.host.audio.playCast(boss.rigKind === 'dragon' ? 'fire' : 'air', 'burst');
              } else {
                // High-speed warlord lunge slam
                e.vx = nx * 24;
                e.vz = nz * 24;
                this.host.vfx.spawnRing(e.x, e.y - vfxBaseY + 0.2, e.z, boss.accentHex, 0.6, 5.8, 0.38, 0.25, 0.9);
                if (distP <= 6.2 && vertDist < 2.8) {
                  const res = this.host.damagePlayer(spDmg, dxP, dzP, boss.name, false);
                  if (res.parried) this.onPerfectParry(e.x, e.z);
                }
              }
              e.castingLabel = null;
              e.pendingSpecialKind = null;
              e.specialCooldown = Math.max(3.8, 6.8 - e.phase * 1.1);
              // Give skilled players a brief punishment recovery window after big specials
              e.aiState = 'recover';
              e.aiTimer = 1.15;
            }
          } else if (e.aiState === 'windup') {
            e.vx = THREE.MathUtils.damp(e.vx, 0, 10, simDt);
            e.vz = THREE.MathUtils.damp(e.vz, 0, 10, simDt);
            e.aiTimer -= simDt;
            if (e.aiTimer <= 0) {
              e.aiState = 'attack';
              e.aiTimer = 0.3;
              e.hitDoneThisAttack = false;
              e.vx = nx * 16.5;
              e.vz = nz * 16.5;
              this.host.vfx.spawnRing(e.x, e.y - vfxBaseY + 0.16, e.z, '#ff5c42', 0.6, boss.radius + 3.2, 0.34, 0.22, 0.88);
            }
          } else if (e.aiState === 'attack') {
            e.aiTimer -= simDt;
            if (!e.hitDoneThisAttack && distP <= boss.radius + 3.2 && vertDist < 2.8) {
              e.hitDoneThisAttack = true;
              const dmg = Math.round(boss.baseDamage * (1 + (e.phase - 1) * 0.12));
              const res = this.host.damagePlayer(dmg, dxP, dzP, boss.name, false);
              if (res.parried) this.onPerfectParry(e.x, e.z);
            }
            if (e.aiTimer <= 0) {
              e.aiState = 'recover';
              e.aiTimer = Math.max(0.42, 0.78 - e.phase * 0.12);
              e.attackCooldown = Math.max(1.25, 2.2 - e.phase * 0.28);
            }
          } else if (e.aiState === 'recover') {
            e.vx = THREE.MathUtils.damp(e.vx, 0, 8, simDt);
            e.vz = THREE.MathUtils.damp(e.vz, 0, 8, simDt);
            e.aiTimer -= simDt;
            if (e.aiTimer <= 0) e.aiState = 'chase';
          } else {
            const spd = boss.moveSpeed * phaseSpeedBoost * slowFactor;
            const approach = distP > boss.radius + 2.8 ? 0.94 : 0.15;
            e.vx = THREE.MathUtils.damp(e.vx, (nx * approach + tx * 0.42) * spd, 5.8, simDt);
            e.vz = THREE.MathUtils.damp(e.vz, (nz * approach + tz * 0.42) * spd, 5.8, simDt);

            if (distP < 24 && vertDist < 9 && e.specialCooldown <= 0) {
              e.aiState = 'special';
              e.aiTimer = 1.05;
              const cycle = Math.floor(this.time) % 3;
              e.pendingSpecialKind =
                distP > 11 ? 'barrage' : cycle === 0 ? 'nova' : cycle === 1 ? 'barrage' : 'charge';
              e.castingLabel =
                e.pendingSpecialKind === 'nova'
                  ? boss.rigKind === 'dragon'
                    ? 'CALDERA NOVA'
                    : boss.rigKind === 'malakor'
                      ? 'ECLIPSE RUPTURE'
                      : 'SHOCKWAVE NOVA'
                  : e.pendingSpecialKind === 'barrage'
                    ? boss.rigKind === 'dragon'
                      ? 'MAGMA VOLLEY'
                      : 'SHADOW BARRAGE'
                    : 'SOVEREIGN CHARGE';
              this.host.audio.playBotTelegraph();
            } else if (
              (boss.rigKind === 'inquisitor' || boss.rigKind === 'reaver' || boss.rigKind === 'shadow_lyra') &&
              p.isCasting &&
              distP < 9 &&
              e.dodgeCooldown <= 0
            ) {
              e.dodgeCooldown = 6.2;
              e.aiState = 'recover';
              e.aiTimer = 0.34;
              e.vx = tx * 20;
              e.vz = tz * 20;
              e.strafeDir = -e.strafeDir;
              this.host.emitCallout(e.x, e.y + boss.height + 0.3, e.z, 'SHADOW STEP', boss.accentHex, false, false);
            } else if (distP <= boss.radius + 3.8 && vertDist < 3.5 && e.attackCooldown <= 0) {
              e.aiState = 'windup';
              e.aiTimer = windupDur;
              e.strafeDir = -e.strafeDir;
              this.host.audio.playBotTelegraph();
            }
          }
        } else {
          // Standard 6-category intelligent enemy FSM:
          // patrol -> alert -> chase/strafe -> block/dodge -> windup -> attack -> recover -> search -> patrol
          if (e.aiState === 'patrol') {
            e.patrolAngle += simDt * 0.42;
            const goalX = e.spawnX + Math.cos(e.patrolAngle) * 6.5;
            const goalZ = e.spawnZ + Math.sin(e.patrolAngle) * 6.5;
            const gx = goalX - e.x;
            const gz = goalZ - e.z;
            const gd = Math.hypot(gx, gz) || 1;
            const pSpd = spec.moveSpeed * 0.36;
            e.vx = THREE.MathUtils.damp(e.vx, (gx / gd) * pSpd, 4.5, simDt);
            e.vz = THREE.MathUtils.damp(e.vz, (gz / gd) * pSpd, 4.5, simDt);
            e.yaw += shortestAngleDiff(e.yaw, Math.atan2(-gx, -gz)) * (1 - Math.exp(-5 * simDt));

            if (distP <= spec.detectRange && vertDist < 12) {
              e.aiState = 'alert';
              e.aiTimer = 0.36;
              e.lastSeenX = p.x;
              e.lastSeenZ = p.z;
              this.host.emitCallout(e.x, e.y + spec.height + 0.55, e.z, '!', '#ffcf5c', false, true);
              // Alert nearby squadmates in the same patrol camp
              if (e.campId) {
                for (const ally of this.enemies) {
                  if (ally.alive && ally.campId === e.campId && ally.aiState === 'patrol') {
                    ally.aiState = 'chase';
                    ally.lastSeenX = p.x;
                    ally.lastSeenZ = p.z;
                  }
                }
              }
            }
          } else if (e.aiState === 'alert') {
            e.vx = THREE.MathUtils.damp(e.vx, 0, 10, simDt);
            e.vz = THREE.MathUtils.damp(e.vz, 0, 10, simDt);
            e.yaw += shortestAngleDiff(e.yaw, Math.atan2(-dxP, -dzP)) * (1 - Math.exp(-10 * simDt));
            e.aiTimer -= simDt;
            if (e.aiTimer <= 0) e.aiState = 'chase';
          } else if (e.aiState === 'search') {
            const sx = e.lastSeenX - e.x;
            const sz = e.lastSeenZ - e.z;
            const sd = Math.hypot(sx, sz);
            e.searchTimer -= simDt;
            if (sd > 1.8) {
              const sSpd = spec.moveSpeed * 0.58;
              e.vx = THREE.MathUtils.damp(e.vx, (sx / sd) * sSpd, 5, simDt);
              e.vz = THREE.MathUtils.damp(e.vz, (sz / sd) * sSpd, 5, simDt);
              e.yaw += shortestAngleDiff(e.yaw, Math.atan2(-sx, -sz)) * (1 - Math.exp(-6 * simDt));
            } else {
              e.vx = THREE.MathUtils.damp(e.vx, 0, 8, simDt);
              e.vz = THREE.MathUtils.damp(e.vz, 0, 8, simDt);
              e.yaw += Math.sin(this.time * 3 + e.id) * 1.4 * simDt;
            }
            if (distP <= spec.detectRange * 0.9 && vertDist < 12) {
              e.aiState = 'chase';
            } else if (e.searchTimer <= 0) {
              e.aiState = 'patrol';
            }
          } else if (e.aiState === 'block') {
            e.vx = THREE.MathUtils.damp(e.vx, tx * 1.6, 8, simDt);
            e.vz = THREE.MathUtils.damp(e.vz, tz * 1.6, 8, simDt);
            e.yaw += shortestAngleDiff(e.yaw, Math.atan2(-dxP, -dzP)) * (1 - Math.exp(-10 * simDt));
            e.aiTimer -= simDt;
            if (e.aiTimer <= 0) {
              if (distP <= spec.attackRange + 0.8 && tryAcquireAttackToken(activeTokens, MAX_RPG_ATTACK_TOKENS)) {
                e.hasToken = true;
                activeTokens++;
                e.aiState = 'windup';
                e.aiTimer = windupDur * 0.9;
                this.host.audio.playBotTelegraph();
              } else {
                e.aiState = 'chase';
              }
            }
          } else if (e.aiState === 'dodge') {
            e.aiTimer -= simDt;
            if (e.aiTimer <= 0) e.aiState = 'chase';
          } else if (e.aiState === 'windup') {
            e.vx = THREE.MathUtils.damp(e.vx, 0, 10, simDt);
            e.vz = THREE.MathUtils.damp(e.vz, 0, 10, simDt);
            e.yaw += shortestAngleDiff(e.yaw, Math.atan2(-dxP, -dzP)) * (1 - Math.exp(-9 * simDt));
            e.aiTimer -= simDt;
            if (e.aiTimer <= 0) {
              e.aiState = 'attack';
              e.aiTimer = 0.28;
              e.hitDoneThisAttack = false;
              const dmg = scaleEnemyStat(spec.baseDamage, e.level, 0.14);
              if (spec.isRanged) {
                this.host.vfx.spawnBotOrb(e.x, e.y - vfxBaseY + 1.5, e.z, nx, nz, dmg);
                e.hitDoneThisAttack = true;
              } else if (e.category === 'assassin' || e.category === 'elite_guard') {
                e.vx = nx * 16.5;
                e.vz = nz * 16.5;
              } else if (e.category === 'monster') {
                this.host.vfx.spawnRing(e.x, e.y - vfxBaseY + 0.16, e.z, '#ff7338', 0.5, 4.9, 0.36, 0.24, 0.9);
              }
            }
          } else if (e.aiState === 'attack') {
            e.aiTimer -= simDt;
            if (!e.hitDoneThisAttack && distP <= spec.attackRange && vertDist < 2.2) {
              e.hitDoneThisAttack = true;
              const dmg = scaleEnemyStat(spec.baseDamage, e.level, 0.14);
              const res = this.host.damagePlayer(dmg, dxP, dzP, spec.label, false);
              if (res.parried) this.onPerfectParry(e.x, e.z);
            }
            if (e.aiTimer <= 0) {
              e.aiState = 'recover';
              e.aiTimer = 0.5;
              e.attackCooldown = spec.attackCooldown;
              if (e.hasToken) {
                e.hasToken = false;
                activeTokens = Math.max(0, activeTokens - 1);
              }
            }
          } else if (e.aiState === 'recover') {
            e.vx = THREE.MathUtils.damp(e.vx, 0, 8, simDt);
            e.vz = THREE.MathUtils.damp(e.vz, 0, 8, simDt);
            e.aiTimer -= simDt;
            if (e.aiTimer <= 0) e.aiState = 'chase';
          } else {
            // Chase / Strafe / Tactical Positioning
            if (!e.missionTag && (distP > spec.chaseMaxRange || vertDist > 20)) {
              e.aiState = 'search';
              e.searchTimer = 5.5;
              continue;
            }
            e.lastSeenX = p.x;
            e.lastSeenZ = p.z;
            e.yaw += shortestAngleDiff(e.yaw, Math.atan2(-dxP, -dzP)) * (1 - Math.exp(-8.5 * simDt));

            // Soldiers, Dark Knights, & Elite Guards defensively raise shields against player attacks
            if (spec.canBlock && p.isCasting && distP < 12 && e.blockCooldown <= 0) {
              e.blockCooldown = 4.6;
              e.aiState = 'block';
              e.aiTimer = 1.25;
              continue;
            }

            const spd = spec.moveSpeed * slowFactor;
            let wantVx = 0;
            let wantVz = 0;
            if (spec.isRanged) {
              const radial = distP < spec.preferredRange - 4.5 ? -0.92 : distP > spec.preferredRange + 3.5 ? 0.85 : 0;
              wantVx = (nx * radial + tx * 0.78) * spd;
              wantVz = (nz * radial + tz * 0.78) * spd;
            } else if (e.category === 'assassin') {
              const approach = distP > spec.preferredRange ? 0.9 : 0.08;
              wantVx = (nx * approach + tx * 0.88) * spd;
              wantVz = (nz * approach + tz * 0.88) * spd;
            } else if (e.category === 'elite_guard') {
              // Coordinate wider pincer circle around the player
              const approach = distP > spec.preferredRange + 0.6 ? 0.82 : -0.15;
              wantVx = (nx * approach + tx * 0.92) * spd;
              wantVz = (nz * approach + tz * 0.92) * spd;
            } else {
              const approach = distP > spec.preferredRange ? 0.95 : 0.1;
              wantVx = (nx * approach + tx * 0.35) * spd;
              wantVz = (nz * approach + tz * 0.35) * spd;
            }
            e.vx = THREE.MathUtils.damp(e.vx, wantVx, 6.2, simDt);
            e.vz = THREE.MathUtils.damp(e.vz, wantVz, 6.2, simDt);

            const inRange = spec.isRanged ? distP <= spec.attackRange && distP >= 5.5 : distP <= spec.attackRange + 0.6;
            if (inRange && vertDist < 5 && e.attackCooldown <= 0 && tryAcquireAttackToken(activeTokens, MAX_RPG_ATTACK_TOKENS)) {
              e.hasToken = true;
              activeTokens++;
              e.aiState = 'windup';
              e.aiTimer = windupDur;
              e.strafeDir = -e.strafeDir;
              this.host.audio.playBotTelegraph();
            }
          }
        }
      } else {
        const drag = e.y > e.groundY + 0.16 ? 0.985 : 0.86;
        const dStep = Math.pow(drag, simDt * 60);
        e.vx *= dStep;
        e.vz *= dStep;
      }

      const actorRadius = boss ? Math.min(1.5, boss.radius) : spec.radius;
      const actorHeight = boss ? boss.height : spec.height;
      const collision = this.host.getCollision?.();
      if (collision) {
        const wasGrounded = e.y <= e.groundY + 0.08 && e.vy <= 0.1;
        if (!wasGrounded || e.vy > 0) {
          e.vy -= 26 * simDt;
        }
        const moveRes = collision.resolveActorMove({
          x: e.x,
          y: e.y,
          z: e.z,
          vx: e.vx,
          vy: e.vy,
          vz: e.vz,
          dt: simDt,
          radius: actorRadius,
          height: actorHeight,
          stepHeight: 0.62,
          grounded: wasGrounded,
          soaring: false,
          isSwimming: e.y < SEA_LEVEL - 1.2,
        });
        e.x = moveRes.x;
        e.y = moveRes.y;
        e.z = moveRes.z;
        e.vx = moveRes.vx;
        e.vy = moveRes.vy;
        e.vz = moveRes.vz;
        e.groundY = moveRes.groundY;
        if (!moveRes.grounded) {
          e.tumbleX += simDt * 5.6;
          e.tumbleZ += simDt * 4.0 * e.strafeDir;
        } else {
          e.tumbleX = 0;
          e.tumbleZ = 0;
        }
        // Smart wall-corner steering so chasing AI smoothly goes around pillars and building walls
        if (moveRes.hitWall && (e.aiState === 'chase' || e.aiState === 'patrol' || e.aiState === 'search')) {
          const tangentX = -moveRes.hitNormalZ * e.strafeDir;
          const tangentZ = moveRes.hitNormalX * e.strafeDir;
          e.vx += tangentX * 6.2 * simDt;
          e.vz += tangentZ * 6.2 * simDt;
        }
      } else {
        e.x += e.vx * simDt;
        e.z += e.vz * simDt;
        const clamped = clampToArena(e.x, e.z, WORLD_PLAY_RADIUS - 6);
        e.x = clamped.x;
        e.z = clamped.z;

        const nextGround = getWalkableSurfaceHeight(e.x, e.z, e.y + 2.2);
        e.groundY = nextGround;
        if (e.y > nextGround + 0.02 || e.vy > 0) {
          e.vy -= 26 * simDt;
          e.y += e.vy * simDt;
          e.tumbleX += simDt * 5.6;
          e.tumbleZ += simDt * 4.0 * e.strafeDir;
          if (e.y <= nextGround) {
            e.y = nextGround;
            e.vy = 0;
            e.tumbleX = 0;
            e.tumbleZ = 0;
          }
        } else {
          e.y = nextGround;
        }
      }

      // Soft unit separation
      const rA = boss ? boss.radius : spec.radius;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const o = this.enemies[j];
        if (!o.alive) continue;
        const sx = e.x - o.x;
        const sz = e.z - o.z;
        const sd = Math.hypot(sx, sz) || 0.001;
        const minSep = rA + (o.bossSpec ? o.bossSpec.radius : ENEMY_ARCHETYPES[o.category].radius) + 0.35;
        if (sd < minSep) {
          const push = (minSep - sd) * 0.5;
          e.x += (sx / sd) * push;
          e.z += (sz / sd) * push;
          o.x -= (sx / sd) * push;
          o.z -= (sz / sd) * push;
        }
      }

      e.stridePhase += Math.hypot(e.vx, e.vz) * simDt * 2.0;
      e.rig.sync(e, this.time, windupDur);
    }
  }

  collectEnemyBars(): BotBarOverlay[] {
    if (this.mode !== 'story' || this.isBlockingOverlayOpen()) return [];
    const { width, height } = this.host.getCanvasSize();
    const p = this.host.getPlayer();
    const bars: BotBarOverlay[] = [];
    for (const e of this.enemies) {
      if (!e.alive || e.kind === 'boss') continue; // Boss uses dedicated dramatic top BossHealthBar!
      const dist = Math.hypot(e.x - p.x, e.z - p.z);
      if (dist > 34) continue;
      if (e.hp >= e.maxHp && e.aiState === 'patrol' && dist > 18) continue;
      const spec = ENEMY_ARCHETYPES[e.category];
      _proj.set(e.x, e.y + spec.height + 0.55, e.z).project(this.host.camera);
      if (_proj.z < -1 || _proj.z > 1) continue;
      bars.push({
        id: e.id,
        name: e.name,
        archetype: 'striker',
        categoryLabel: spec.label,
        level: e.level,
        isBlocking: e.aiState === 'block',
        alertState:
          e.aiState === 'patrol'
            ? 'patrol'
            : e.aiState === 'alert'
              ? 'alert'
              : e.aiState === 'search'
                ? 'search'
                : 'chase',
        weakness: spec.weakness,
        x: (_proj.x * 0.5 + 0.5) * width,
        y: (-_proj.y * 0.5 + 0.5) * height,
        hp: Math.round(e.hp),
        maxHp: e.maxHp,
        ghostHp: Math.round(e.ghostHp),
        burning: e.burning > 0,
        soaked: e.soaked > 0,
        stunned: e.stunned > 0,
        airborne: e.y > e.groundY + 0.35,
      });
    }
    return bars;
  }

  getSoftLockCandidates(): Array<{ id: number; x: number; z: number; alive: boolean }> {
    return this.enemies;
  }

  getHudSnapshot(): RpgHudState {
    const p = this.host.getPlayer();
    const { width, height } = this.host.getCanvasSize();
    const stats = computeDerivedStats(this.save);
    const ch = this.getCurrentChapter();
    const step = this.getCurrentStep();
    const boss = this.getActiveBoss();

    let objectiveSubProgress: string | null = null;
    if (step?.kind === 'defeat_wave') {
      const rem = this.enemies.filter((e) => e.alive && e.missionTag === this.stepInitializedKey).length;
      objectiveSubProgress = `${rem} remaining`;
    } else if (step?.kind === 'seal_element') {
      const done = this.stepSeals.filter((s) => s.ignited).length;
      objectiveSubProgress = `${done}/${this.stepSeals.length} attuned`;
    } else if (step?.kind === 'rescue') {
      const done = this.stepNpcs.filter((n) => n.rescueId && n.rescued).length;
      const total = this.stepNpcs.filter((n) => n.rescueId).length;
      objectiveSubProgress = `${done}/${total} rescued`;
    } else if (step?.kind === 'defeat_boss' && boss) {
      objectiveSubProgress = `${Math.round((boss.hp / boss.maxHp) * 100)}% HP`;
    }

    const objX = step?.x ?? 0;
    const objZ = step?.z ?? 0;
    const objY = step ? getWalkableSurfaceHeight(objX, objZ, (step.y ?? 18) + 4) : 15;
    const objDist = Math.round(Math.hypot(objX - p.x, objZ - p.z));

    let objectiveScreen: RpgHudState['objectiveScreen'] = null;
    if (this.mode === 'story' && step && step.kind !== 'defeat_boss' && objDist > 8 && objDist < 420 && !this.isBlockingOverlayOpen()) {
      _proj.set(objX, (step.region === 'sunken' ? -15 : objY + 3.6), objZ).project(this.host.camera);
      if (_proj.z >= -1 && _proj.z <= 1) {
        const sx = (_proj.x * 0.5 + 0.5) * width;
        const sy = (-_proj.y * 0.5 + 0.5) * height;
        if (sx > 48 && sx < width - 48 && sy > 92 && sy < height - 120) {
          objectiveScreen = { visible: true, x: Math.round(sx), y: Math.round(sy), distance: objDist };
        }
      }
    }

    const bossHud: ActiveBossHud | null =
      boss && boss.bossSpec
        ? {
            id: boss.bossSpec.id,
            name: boss.bossSpec.name,
            title: boss.bossSpec.title,
            arenaName: boss.bossSpec.arenaName,
            hp: Math.round(boss.hp),
            maxHp: boss.maxHp,
            ghostHp: Math.round(boss.ghostHp),
            phase: boss.phase,
            phaseCount: boss.bossSpec.phaseCount,
            weakness: boss.bossSpec.weakness,
            accentHex: boss.bossSpec.accentHex,
            staggerRatio: Math.max(0, Math.min(1, boss.stagger / boss.maxStagger)),
            vulnerable: boss.aiState === 'vulnerable',
            castingLabel: boss.castingLabel,
            burning: boss.burning > 0,
            soaked: boss.soaked > 0,
            stunned: boss.stunned > 0,
          }
        : null;

    let dialogueHud: ActiveDialogueHud | null = null;
    if (this.activeDialogue) {
      const script = DIALOGUE_SCRIPTS[this.activeDialogue.scriptId];
      const node = script?.nodes[this.activeDialogue.nodeId];
      if (node) dialogueHud = { scriptId: script.id, node };
    }

    // Minimap blips normalized to -1..1 within RADAR_WORLD_RADIUS
    const blips: MinimapBlip[] = [];
    const addBlip = (id: string, kind: MinimapBlip['kind'], wx: number, wz: number, color: string, clampEdge = false) => {
      let dx = (wx - p.x) / RADAR_WORLD_RADIUS;
      let dz = (wz - p.z) / RADAR_WORLD_RADIUS;
      const len = Math.hypot(dx, dz);
      if (len > 0.92) {
        if (!clampEdge) return;
        dx = (dx / len) * 0.9;
        dz = (dz / len) * 0.9;
      }
      blips.push({ id, kind, dx, dz, color });
    };

    for (const cp of this.checkpointProps) {
      addBlip(cp.id, 'checkpoint', cp.x, cp.z, this.save.activatedCheckpoints.includes(cp.id) ? '#f2c96b' : '#7f8ea8');
    }
    for (const a of this.artifactProps) {
      if (!this.save.artifactIds.includes(a.id)) addBlip(a.id, 'artifact', a.x, a.z, '#ffe794');
    }
    for (const s of this.stepSeals) {
      if (!s.ignited) addBlip(s.id, 'seal', s.x, s.z, ELEMENT_CONFIGS[s.element].primaryHex);
    }
    for (const n of this.stepNpcs) {
      if (!n.rescued) addBlip(n.id, n.rescueId ? 'survivor' : 'npc', n.x, n.z, n.rescueId ? '#5ef2a0' : '#7aa7ff');
    }
    for (const e of this.enemies) {
      if (!e.alive) continue;
      addBlip(`e_${e.id}`, e.kind === 'boss' ? 'boss' : 'enemy', e.x, e.z, e.kind === 'boss' ? '#ff3b4e' : '#f0624d', e.kind === 'boss');
    }
    if (this.isLyraCombatActive()) {
      addBlip('lyra', 'companion', this.lyraX, this.lyraZ, '#5eead4');
    }
    if (this.mode === 'story' && step) {
      addBlip('objective', 'objective', step.x, step.z, '#ffd166', true);
    }

    const companionHud: CompanionHud | null = this.isLyraCombatActive()
      ? {
          name: 'Lyra',
          active: true,
          hp: Math.round(this.lyraHp),
          maxHp: this.lyraMaxHp,
          status: this.lyraSwingTimer > 0 ? 'Engaging' : 'Guarding',
          bark: this.lyraBark,
        }
      : null;

    const sideQuestProgress: Record<string, number> = {};
    for (const q of SIDE_QUESTS) {
      sideQuestProgress[q.id] = this.getSideQuestProgress(q.id);
    }

    return {
      mode: this.mode,
      grimoireOpen: this.grimoireOpen,
      grimoireTab: this.grimoireTab,
      level: this.save.level,
      xp: this.save.xp,
      xpNeeded: xpForLevel(this.save.level),
      skillPoints: this.save.skillPoints,
      gold: this.save.gold,
      elixirs: this.save.elixirs,
      maxElixirs: this.save.maxElixirs,
      stamina: Math.round(p.stamina),
      maxStamina: Math.round(p.maxStamina),
      isBlocking: p.isBlocking,
      hasSave: this.hasExistingSave,
      campaignComplete: this.save.chapterIndex >= CHAPTERS.length,
      chapterIndex: this.save.chapterIndex,
      chapterNumber: ch ? ch.number : 12,
      chapterRoman: ch ? ch.roman : 'XII',
      chapterTitle: ch ? ch.title : 'Realms Restored',
      stepIndex: this.save.stepIndex,
      stepCount: ch ? ch.steps.length : 0,
      objectiveText: step ? step.objective : 'Explore freely, claim all 8 Ancient Artifacts, and finish side quests.',
      objectiveHint: step ? step.hint : `Ending Reached: ${this.save.endingReached ? ENDINGS[this.save.endingReached].title : 'Victory'}`,
      objectiveRegion: step ? step.region : p.regionId,
      objectiveDistance: objDist,
      objectiveX: Math.round(objX),
      objectiveZ: Math.round(objZ),
      objectiveSubProgress,
      objectiveScreen,
      completedChapters: [...this.save.completedChapters],
      lastCheckpointName: this.getLastCheckpoint().name,
      activatedCheckpoints: [...this.save.activatedCheckpoints],
      skills: { ...this.save.skills },
      stats,
      equipped: { ...this.save.equipped },
      inventoryIds: [...this.save.inventoryIds],
      artifactIds: [...this.save.artifactIds],
      sideQuestProgress,
      claimedSideQuests: [...this.save.claimedSideQuests],
      flags: { ...this.save.flags },
      customization: { ...this.save.customization },
      companion: companionHud,
      boss: bossHud,
      unlockedElements: this.getEffectiveUnlockedElements(),
      awakening: this.host.getAwakeningHud?.() ?? null,
      dialogue: dialogueHud,
      cinematic: this.activeCinematic,
      interactPrompt: this.getNearestInteractPrompt(),
      defeat: this.defeatSnapshot,
      minimapBlips: blips,
      toast: this.toast,
      endingReached: this.save.endingReached,
      enemiesSlain: this.save.enemiesSlain,
      bossesSlain: this.save.bossesSlain,
      deaths: this.save.deaths,
      perfectParries: this.save.perfectParries,
    };
  }

  static getColorPresets(c: HeroCustomization) {
    const armor = ARMOR_COLOR_PRESETS.find((x) => x.id === c.armorPresetId) ?? ARMOR_COLOR_PRESETS[0];
    const cloth = CLOTH_COLOR_PRESETS.find((x) => x.id === c.clothPresetId) ?? CLOTH_COLOR_PRESETS[0];
    const trim = TRIM_COLOR_PRESETS.find((x) => x.id === c.trimPresetId) ?? TRIM_COLOR_PRESETS[0];
    return { armor, cloth, trim };
  }

  static getWeaknessLabel(el: ElementType): string {
    return getElementDisplayName(el);
  }

  dispose(): void {
    for (const e of this.enemies) {
      this.host.scene.remove(e.rig.root);
      e.rig.dispose();
    }
    this.enemies.length = 0;
    this.clearMissionEntities();
    for (const cp of this.checkpointProps) {
      this.host.scene.remove(cp.prop.group);
      cp.prop.dispose();
    }
    for (const art of this.artifactProps) {
      this.host.scene.remove(art.prop.group);
      art.prop.dispose();
    }
    if (this.lyraRig) {
      this.host.scene.remove(this.lyraRig.root);
      this.lyraRig.dispose();
      this.lyraRig = null;
    }
    this.host.scene.remove(this.objectiveBeacon.group);
    this.objectiveBeacon.dispose();
  }
}
