import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ProceduralAudio } from './audio';
import { type BotEntity, PracticeBotRig } from './botRig';
import { OpeningCinematicAudio } from './cinematicAudio';
import { ElementalHeroRig, type HeroAnimInput } from './characterRig';
import {
  type CinematicLanguage,
  computeSceneFadeOpacity,
  getActiveSubtitleAtTime,
  getSceneAtTime,
  getTitleRevealProgress,
  TOTAL_OPENING_DURATION,
} from './openingCinematicData';
import { OpeningCinematicDirector } from './openingCinematicDirector';
import {
  BOT_ARCHETYPES,
  clampSimDelta,
  clampToArena,
  COMBO_TIMEOUT,
  computeHitDamage,
  COYOTE_TIME_WINDOW,
  ELEMENT_CONFIGS,
  evaluateAttackPhase,
  INPUT_BUFFER_WINDOW,
  pickSoftLockTarget,
  PLAYER_MAX_HP,
  resolveElementalReaction,
  stepComboState,
  stepCooldowns,
  tryAcquireAttackToken,
} from './combatMath';
import { AwakeningDirector } from './awakeningDirector';
import {
  applyLethalDamage,
  BASE_MAX_STAMINA,
  BASE_STAMINA_REGEN,
  computeDerivedStats,
  computeIncomingPlayerDamage,
  DASH_STAMINA_COST,
  getElementUnlockHint,
} from './rpgRules';
import { RpgSystem } from './rpgSystem';
import type { BossSpec, GameMode, HeroCustomization, RpgHudState, SkillKey } from './rpgTypes';
import { createProceduralTexturePack, type ProceduralTexturePack } from './textures';
import type {
  AbilitySlot,
  BotArchetype,
  BotBarOverlay,
  BotMode,
  CompassPin,
  ElementType,
  EndRunSnapshot,
  FloatingCallout,
  GamePhase,
  HudSnapshot,
  RegionBanner,
  RegionId,
  TimePreset,
  TraversalMode,
  VisualLook,
  WeatherType,
} from './types';
import { ElementalVfxEngine, type HitQuery } from './vfxEngine';
import { ForgottenRealmsWorld } from './world';
import { PLAYER_COLLIDER_SPEC } from './worldCollision';
import {
  formatTimeOfDay,
  getCardinalBearing,
  getDominantRegion,
  LANDMARKS,
  REGION_ORDER,
  REGIONS,
  sampleTerrainHeight,
  SEA_LEVEL,
  SKY_UPDRAFT_PAD,
  TIME_PRESET_HOURS,
  WEATHER_LABELS,
  WEATHER_ORDER,
  WORLD_PLAY_RADIUS,
} from './worldData';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onBotBarsUpdate: (bars: BotBarOverlay[]) => void;
  onCallout: (callout: FloatingCallout) => void;
  onContextLost: (lost: boolean) => void;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function shortestAngleDiff(current: number, target: number): number {
  let diff = (target - current + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

const DISCOVERY_STORAGE_KEY = 'primordial_forgotten_realms_discovered_v1';
const CINEMATIC_PREFS_STORAGE_KEY = 'primordial_forgotten_realms_cinematic_prefs_v1';
const TIME_PRESET_ORDER: TimePreset[] = ['dawn', 'day', 'dusk', 'night'];

// Flanking slots around the Sunstone Proving Terrace (leaves northern bridge & citadel vista clear!)
const INITIAL_BOT_OFFSETS: Array<{ archetype: BotArchetype; dx: number; dz: number }> = [
  { archetype: 'striker', dx: -8.8, dz: -6.4 },
  { archetype: 'bulwark', dx: -12.6, dz: -1.6 },
  { archetype: 'skirmisher', dx: -10.8, dz: 4.8 },
  { archetype: 'striker', dx: 8.8, dz: -6.4 },
  { archetype: 'bulwark', dx: 12.6, dz: -1.6 },
  { archetype: 'skirmisher', dx: 10.8, dz: 4.8 },
];

export class ElementalGameEngine {
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly textures: ProceduralTexturePack;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly world: ForgottenRealmsWorld;
  private readonly vfxRoot = new THREE.Group();
  private readonly hero: ElementalHeroRig;
  private readonly vfx: ElementalVfxEngine;
  private readonly rpg: RpgSystem;
  private readonly audio = new ProceduralAudio();
  private readonly openingAudio = new OpeningCinematicAudio();
  private readonly openingDirector: OpeningCinematicDirector;
  private readonly awakeningDirector: AwakeningDirector;
  private readonly resizeObserver: ResizeObserver;

  private urlChapter: number | null = null;
  private urlRegion: RegionId | null = null;
  private urlBoss = false;
  private urlDialogue = false;
  private urlIntroTime: number | null = null;

  private openingElapsed = 0;
  private openingReplayFromTitle = false;
  private openingSubtitles = true;
  private openingLanguage: CinematicLanguage = 'en';
  private heroCinematicAnim: Partial<HeroAnimInput> | null = null;

  private phase: GamePhase = 'title';
  private look: VisualLook = 'pbr';
  private botMode: BotMode = 'calm';
  private element: ElementType = 'fire';
  private hudCollapsed = false;
  private mapOpen = false;

  // Open-world exploration, atmosphere & discovery state
  private regionId: RegionId = 'eldoria';
  private timeOfDay = 15.6; // luminous warm afternoon sun across Eldoria & alpine peaks
  private timeFlowing = true;
  private weather: WeatherType = 'clear';
  private weatherManualOverride = false;
  private readonly discoveredIds = new Set<string>(['eldoria_terrace']);
  private banner: RegionBanner | null = null;
  private bannerTimer = 0;
  private bannerSeq = 0;
  private vfxBaseY = REGIONS.eldoria.spawnY;

  // Player state
  private px = REGIONS.eldoria.spawnX;
  private py = REGIONS.eldoria.spawnY;
  private pz = REGIONS.eldoria.spawnZ;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private pyaw = 0; // 0 faces -Z (hero rig front faces -Z)
  private prevYaw = 0;
  private grounded = true;
  private soaring = false;
  private airborneTime = 0;
  private coyoteTimer = 0;
  private jumpBuffer = 0;
  private strideDistance = 0;
  private playerHp = PLAYER_MAX_HP;
  private playerMaxHp = PLAYER_MAX_HP;
  private playerGhostHp = PLAYER_MAX_HP;
  private playerStamina = BASE_MAX_STAMINA;
  private playerMaxStamina = BASE_MAX_STAMINA;
  private staminaRegen = BASE_STAMINA_REGEN;
  private staminaRegenDelay = 0;
  private isBlocking = false;
  private blockHeldTime = 0;
  private isDying = false;
  private deathTimer = 0;
  private hurtFlash = 0;
  private invulnTimer = 0;
  private switchFlourish = 0;

  // Dash & attack state
  private dashTimer = 0;
  private dashDuration = 0.22;
  private dashDirX = 0;
  private dashDirZ = -1;
  private dashTrailAccum = 0;

  private activeAttack: AbilitySlot | null = null;
  private attackElapsed = 0;
  private attackFired = false;
  private attackTargetX = 0;
  private attackTargetZ = -10;
  private comboStep = 0;
  private comboStepResetTimer = 0;
  private bufferedAttack: { slot: AbilitySlot; timer: number } | null = null;
  private cooldowns: Record<AbilitySlot, number> = {
    primary: 0,
    burst: 0,
    ultimate: 0,
    dash: 0,
  };

  // Combat telemetry (live gameplay stats)
  private combo = 0;
  private comboTimer = 0;
  private maxCombo = 0;
  private totalDamage = 0;
  private botKOs = 0;
  private reactionCount = 0;
  private reactionSeq = 0;
  private lastReaction: HudSnapshot['lastReaction'] = null;
  private endSnapshot: EndRunSnapshot | null = null;
  private calloutId = 1;
  private graceSparTimer = 0;

  // Camera rig state
  private camYaw = 0;
  private camPitch = 0.25;
  private camDist = 12.6;
  private camPos = new THREE.Vector3(-12.2, 24.4, 114.5);
  private camLook = new THREE.Vector3(1.5, 25.8, 22.0);
  private trauma = 0;
  private fovKick = 0;
  private hitstop = 0;
  private realTime = 0;
  private lastFrameMs = 0;
  private hudEmitAccum = 0;

  // Pointer & keyboard state
  private readonly keys = new Set<string>();
  private pointerX = 0.5;
  private pointerY = 0.45;
  private prevClientX = 0;
  private prevClientY = 0;
  private hasPointer = false;
  private aimWorldX = 0;
  private aimWorldZ = -10;
  private aimLocked = false;
  private isOrbitDragging = false;
  private rightDown = false;
  private isRightDragging = false;
  private rightDragDist = 0;
  private shiftHeld = false;
  private shiftDownTime = 0;
  private shiftDragDist = 0;
  private freeCamActive = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private pointerLocked = false;
  private canvasWidth = 1;
  private canvasHeight = 1;

  // Bots
  private readonly bots: BotEntity[] = [];
  private nextBotId = 1;

  // Cinematic subtle hero fill & rim lighting so skin pores, wet eyes, and brushed metals read in every biome
  private readonly heroKeyLight: THREE.PointLight;
  private readonly heroRimLight: THREE.PointLight;
  private urlCloseup: 'hero' | 'face' | null = null;
  private urlPhysicsDebug = false;

  // Loop management
  private frameId = 0;
  private disposed = false;

  constructor(
    private readonly mountEl: HTMLDivElement,
    private readonly callbacks: EngineCallbacks,
    autostart: boolean,
  ) {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const rect = mountEl.getBoundingClientRect();
    this.canvasWidth = Math.max(1, rect.width || window.innerWidth);
    this.canvasHeight = Math.max(1, rect.height || window.innerHeight);
    this.renderer.setSize(this.canvasWidth, this.canvasHeight);
    mountEl.innerHTML = '';
    mountEl.appendChild(this.renderer.domElement);

    this.loadDiscoveries();
    this.loadCinematicPrefs();
    this.applyInitialUrlParams();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, this.canvasWidth / this.canvasHeight, 0.25, 2400);

    // Zero-dependency procedural studio environment reflections (on every device)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.64;
    pmrem.dispose();

    this.heroKeyLight = new THREE.PointLight('#ffe8cc', 2.4, 22, 1.35);
    this.heroRimLight = new THREE.PointLight('#9bc4f2', 1.65, 18, 1.4);
    this.scene.add(this.heroKeyLight, this.heroRimLight);

    this.textures = createProceduralTexturePack(this.renderer.capabilities.getMaxAnisotropy());
    this.world = new ForgottenRealmsWorld(this.scene, this.textures, this.isSoftwareGl);
    this.world.applyLook(this.look, this.renderer);
    if (this.urlPhysicsDebug) {
      this.world.setPhysicsDebug(true);
    }

    this.vfxRoot.position.y = this.vfxBaseY;
    this.scene.add(this.vfxRoot);

    this.hero = new ElementalHeroRig(this.textures);
    this.hero.applyLook(this.look);
    this.hero.setElement(this.element);
    this.hero.root.position.set(this.px, this.py, this.pz);
    this.hero.onFootstep = () => {
      if (this.soaring || this.getTraversalMode() === 'swimming') return;
      this.audio.playFootstep();
      this.vfx.spawnFootDust(this.px, this.pz, this.element);
    };
    this.scene.add(this.hero.root);

    this.vfx = new ElementalVfxEngine(this.vfxRoot as unknown as THREE.Scene, this.textures, {
      onHitArea: (query) => this.resolveAreaHit(query),
      onImpactSound: (el, heavy) => this.audio.playImpact(el, heavy),
      onAddTrauma: (amount) => {
        this.trauma = Math.min(1, this.trauma + amount);
      },
      onAddHitstop: (duration) => {
        this.hitstop = Math.max(this.hitstop, duration);
      },
      onBotOrbHitPlayer: (x, y, z, rad, dmg) =>
        this.checkBotOrbHitPlayer(x, y + this.vfxBaseY, z, rad, dmg),
    });

    this.rpg = new RpgSystem({
      scene: this.scene,
      camera: this.camera,
      textures: this.textures,
      vfx: this.vfx,
      audio: this.audio,
      getLook: () => this.look,
      getVfxBaseY: () => this.vfxBaseY,
      getCollision: () => this.world.collision,
      getPlayer: () => ({
        x: this.px,
        y: this.py,
        z: this.pz,
        yaw: this.pyaw,
        hp: this.playerHp,
        maxHp: this.playerMaxHp,
        stamina: this.playerStamina,
        maxStamina: this.playerMaxStamina,
        element: this.element,
        isBlocking: this.isBlocking,
        isDead: this.isDying || this.phase === 'gameover',
        isCasting: this.activeAttack !== null,
        combo: this.combo,
        discoveredIds: this.discoveredIds,
        regionId: this.regionId,
      }),
      getCanvasSize: () => ({ width: this.canvasWidth, height: this.canvasHeight }),
      setPlayerStats: (maxHp, maxStamina, fullRestore) => {
        const hpRatio = this.playerMaxHp > 0 ? this.playerHp / this.playerMaxHp : 1;
        this.playerMaxHp = maxHp;
        this.playerMaxStamina = maxStamina;
        if (this.rpg?.save) {
          this.staminaRegen = computeDerivedStats(this.rpg.save).staminaRegen;
        }
        if (fullRestore) {
          this.playerHp = maxHp;
          this.playerGhostHp = maxHp;
          this.playerStamina = maxStamina;
        } else {
          this.playerHp = Math.min(maxHp, Math.max(1, Math.round(hpRatio * maxHp)));
          this.playerGhostHp = Math.max(this.playerHp, Math.min(maxHp, this.playerGhostHp));
          this.playerStamina = Math.min(maxStamina, this.playerStamina);
        }
      },
      healPlayer: (amount) => {
        if (this.isDying || this.phase !== 'playing') return;
        const before = this.playerHp;
        this.playerHp = Math.min(this.playerMaxHp, Math.round(this.playerHp + amount));
        const healed = Math.max(0, this.playerHp - before);
        this.vfx.spawnRing(this.px, this.py - this.vfxBaseY + 0.25, this.pz, '#4ef29e', 0.4, 2.9, 0.45, 0.22, 0.9);
        this.emitWorldCallout(this.px, this.py + 2.35, this.pz, `+${healed || Math.round(amount)}`, '#5ef7a8', false, true);
        this.emitHud();
      },
      applyHeroCustomization: (c) => {
        const { armor, cloth, trim } = RpgSystem.getColorPresets(c);
        this.hero.applyCustomization(
          armor.celHex,
          armor.pbrHex,
          cloth.celHex,
          cloth.pbrHex,
          trim.celHex,
          trim.pbrHex,
        );
      },
      damagePlayer: (rawDamage, knockX, knockZ, sourceName, unblockable = false) =>
        this.damagePlayer(rawDamage, knockX, knockZ, sourceName, unblockable),
      teleportPlayer: (x, y, z, yaw, region, timeOfDay, weather, bannerTitle, bannerSub) => {
        if (typeof timeOfDay === 'number') this.timeOfDay = timeOfDay;
        if (weather) {
          this.weather = weather;
          this.weatherManualOverride = false;
        }
        const reg = REGIONS[region];
        this.teleportTo(
          x,
          y,
          z,
          yaw,
          region,
          bannerTitle ?? reg.name,
          bannerSub ?? reg.tagline,
          reg.accentHex,
        );
      },
      emitCallout: (wx, wy, wz, text, color, isReaction, isHeavy) =>
        this.emitWorldCallout(wx, wy, wz, text, color, isReaction, isHeavy),
      onHitEnemy: (hitstop, trauma, damage, reaction) => {
        if (hitstop > 0) this.hitstop = Math.max(this.hitstop, hitstop);
        if (trauma > 0) this.trauma = Math.min(1, this.trauma + trauma * 0.55);
        this.totalDamage += damage;
        this.combo += 1;
        this.comboTimer = COMBO_TIMEOUT;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        if (reaction) {
          this.reactionCount += 1;
          this.reactionSeq += 1;
          this.lastReaction = { ...reaction, seq: this.reactionSeq };
        }
        this.emitHud();
      },
      onEnemyKilled: () => {
        this.botKOs += 1;
        this.emitHud();
      },
      showBanner: (title, subtitle, accentHex, kind, duration) =>
        this.showBanner(title, subtitle, accentHex, kind, duration),
      onOverlayChanged: (blocking) => {
        if (blocking) {
          this.clearPointerInteractions();
          if (document.pointerLockElement) document.exitPointerLock?.();
        }
      },
      onTriggerEndingPhase: () => {
        this.clearPointerInteractions();
        if (document.pointerLockElement) document.exitPointerLock?.();
        this.emitHud();
      },
      requestHudEmit: () => this.emitHud(),
      syncHeroUnlockedElements: (unlocked) => {
        this.hero.setUnlockedElements(unlocked);
        this.ensureActiveElementUnlocked();
      },
      onTriggerBossAwakening: (boss, bx, by, bz) => {
        this.beginBossAwakening(boss, bx, by, bz);
      },
      getAwakeningHud: () => this.awakeningDirector?.getHudState() ?? null,
      isAwakeningActive: () => this.awakeningDirector?.isActive() ?? false,
    });
    this.staminaRegen = computeDerivedStats(this.rpg.save).staminaRegen;

    this.awakeningDirector = new AwakeningDirector({
      vfx: this.vfx,
      audio: this.audio,
      getPlayerPos: () => ({ x: this.px, y: this.py, z: this.pz, yaw: this.pyaw }),
      getVfxBaseY: () => this.vfxBaseY,
      getCollision: () => this.world.collision,
      onUnlockElement: (el) => {
        this.rpg.unlockAwakenedElement(el);
      },
      onAttuneElement: (el) => {
        if (this.element !== el) {
          this.element = el;
          this.switchFlourish = 1.0;
          this.comboStep = 0;
          this.hero.setElement(el);
          this.world.setElementAccent(el);
        }
        this.cooldowns = { primary: 0, burst: 0, ultimate: 0, dash: 0 };
        this.emitHud();
      },
      onFinishTrial: () => {
        this.rpg.completeBossAwakeningTrial();
        this.emitHud();
      },
      onHudChanged: () => this.emitHud(),
      emitCallout: (wx, wy, wz, text, color, isReaction, isHeavy) =>
        this.emitWorldCallout(wx, wy, wz, text, color, isReaction, isHeavy),
    });
    this.hero.setUnlockedElements(this.rpg.getEffectiveUnlockedElements());
    this.ensureActiveElementUnlocked();

    this.openingDirector = new OpeningCinematicDirector({
      scene: this.scene,
      camera: this.camera,
      textures: this.textures,
      vfx: this.vfx,
      getLook: () => this.look,
      getVfxBaseY: () => this.vfxBaseY,
      getElement: () => this.element,
    });

    if (this.rpg.mode === 'practice') {
      this.spawnBotsAround(this.px, this.py, this.pz, this.camYaw);
    }

    if (this.urlIntroTime !== null && !autostart) {
      this.beginOpeningCinematic(true, this.urlIntroTime);
    } else if (autostart) {
      this.phase = 'playing';
      document.body.dataset.state = 'playing';
      if (this.urlChapter !== null) {
        this.rpg.jumpToChapterForScenario(this.urlChapter, this.urlBoss, this.urlDialogue);
      } else {
        this.rpg.startCampaign(false, true);
        if (this.urlRegion) {
          const reg = REGIONS[this.urlRegion];
          this.regionId = this.urlRegion;
          this.px = reg.spawnX;
          this.py = reg.spawnY;
          this.pz = reg.spawnZ;
          this.pyaw = reg.spawnYaw;
          this.camYaw = reg.spawnYaw;
          this.vfxBaseY = reg.spawnY;
          this.vfxRoot.position.y = reg.spawnY;
          this.soaring = false;
          this.grounded = this.urlRegion !== 'sunken';
          if (!this.weatherManualOverride) {
            this.weather = reg.defaultWeather;
          }
          this.emitHud();
        }
      }
      this.snapGameplayCamera();
    } else {
      document.body.dataset.state = 'title';
      this.pyaw = Math.PI - 0.36; // heroic angled pose framing Eldoria's bridge, citadel & alpine peaks
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    }

    // Prime sky dome, lighting, night glow lamps & LODs before initial compile/frame
    this.world.update(
      0,
      0,
      this.timeOfDay,
      this.weather,
      this.regionId,
      this.px,
      this.py,
      this.pz,
      this.camera.position,
    );

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.mountEl);

    this.emitHud();
    this.lastFrameMs = performance.now();
    this.tick();
  }

  private loadDiscoveries(): void {
    try {
      const raw = window.localStorage.getItem(DISCOVERY_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          if (typeof id === 'string') this.discoveredIds.add(id);
        }
      }
    } catch {
      // Ignore storage access errors in restricted iframes
    }
  }

  private saveDiscoveries(): void {
    try {
      window.localStorage.setItem(
        DISCOVERY_STORAGE_KEY,
        JSON.stringify(Array.from(this.discoveredIds)),
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  private applyInitialUrlParams(): void {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const lookParam = params.get('look');
    if (lookParam === 'cel' || lookParam === 'pbr') {
      this.look = lookParam;
    }
    const elParam = params.get('element');
    if (elParam === 'fire' || elParam === 'air' || elParam === 'stone' || elParam === 'water') {
      this.element = elParam;
    }
    const regionParam = params.get('region') as RegionId | null;
    if (regionParam && REGION_ORDER.includes(regionParam)) {
      const reg = REGIONS[regionParam];
      this.urlRegion = regionParam;
      this.regionId = regionParam;
      this.px = reg.spawnX;
      this.py = reg.spawnY;
      this.pz = reg.spawnZ;
      this.pyaw = reg.spawnYaw;
      this.camYaw = reg.spawnYaw;
      this.vfxBaseY = reg.spawnY;
      this.weather = reg.defaultWeather;
    }
    const timeParam = params.get('time');
    if (timeParam) {
      if (timeParam in TIME_PRESET_HOURS) {
        this.timeOfDay = TIME_PRESET_HOURS[timeParam as TimePreset];
      } else {
        const parsed = Number(timeParam);
        if (Number.isFinite(parsed)) this.timeOfDay = ((parsed % 24) + 24) % 24;
      }
    }
    const weatherParam = params.get('weather') as WeatherType | null;
    if (weatherParam && WEATHER_ORDER.includes(weatherParam)) {
      this.weather = weatherParam;
      this.weatherManualOverride = true;
    }
    const chParam = params.get('chapter');
    if (chParam) {
      const parsed = Number(chParam);
      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 12) {
        this.urlChapter = Math.floor(parsed);
      }
    }
    const closeParam = params.get('closeup');
    if (closeParam === 'face') {
      this.urlCloseup = 'face';
    } else if (closeParam === '1' || closeParam === 'hero') {
      this.urlCloseup = 'hero';
    }
    this.urlBoss = params.get('boss') === '1';
    this.urlDialogue = params.get('dialogue') === '1';
    this.urlPhysicsDebug = params.get('physicsDebug') === '1';
    const introTimeParam = params.get('introTime');
    if (introTimeParam !== null) {
      const parsed = Number(introTimeParam);
      if (Number.isFinite(parsed) && parsed >= 0) {
        this.urlIntroTime = Math.min(TOTAL_OPENING_DURATION - 0.5, parsed);
      }
    }
  }

  private loadCinematicPrefs(): void {
    try {
      const raw = window.localStorage.getItem(CINEMATIC_PREFS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { subtitles?: unknown; language?: unknown };
      if (typeof parsed.subtitles === 'boolean') this.openingSubtitles = parsed.subtitles;
      if (parsed.language === 'en' || parsed.language === 'ar') this.openingLanguage = parsed.language;
    } catch {
      // Ignore storage errors
    }
  }

  private saveCinematicPrefs(): void {
    try {
      window.localStorage.setItem(
        CINEMATIC_PREFS_STORAGE_KEY,
        JSON.stringify({
          subtitles: this.openingSubtitles,
          language: this.openingLanguage,
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  private clearPracticeBots(): void {
    for (const b of this.bots) {
      this.scene.remove(b.rig.root);
      b.rig.dispose();
    }
    this.bots.length = 0;
  }

  private getTraversalMode(): TraversalMode {
    if (this.soaring) return 'soaring';
    if (this.py < SEA_LEVEL - 1.1) return 'swimming';
    if (!this.grounded) return 'airborne';
    return 'ground';
  }

  private spawnInitialBots(): void {
    const reg = REGIONS.eldoria;
    this.spawnBotsAround(reg.spawnX, reg.spawnY, reg.spawnZ, reg.spawnYaw);
  }

  private spawnBotsAround(cx: number, cy: number, cz: number, facingYaw: number): void {
    for (const b of this.bots) {
      this.scene.remove(b.rig.root);
      b.rig.dispose();
    }
    this.bots.length = 0;

    const cos = Math.cos(facingYaw);
    const sin = Math.sin(facingYaw);
    for (let i = 0; i < INITIAL_BOT_OFFSETS.length; i++) {
      const slot = INITIAL_BOT_OFFSETS[i];
      const rx = cx + slot.dx * cos + slot.dz * sin;
      const rz = cz - slot.dx * sin + slot.dz * cos;
      const clamped = clampToArena(rx, rz, WORLD_PLAY_RADIUS - 8);
      this.createBot(slot.archetype, clamped.x, clamped.z, cy);
    }
  }

  private createBot(archetype: BotArchetype, x: number, z: number, refY = this.py): void {
    const spec = BOT_ARCHETYPES[archetype];
    const rig = new PracticeBotRig(archetype, this.textures, this.look);
    const id = this.nextBotId++;
    const clear = this.world.collision.findNearestClearPosition(
      x,
      refY + 2.5,
      z,
      spec.radius,
      spec.height,
    );
    const yaw = Math.atan2(this.px - clear.x, this.pz - clear.z);
    const bot: BotEntity = {
      id,
      archetype,
      name: spec.label,
      x: clear.x,
      y: clear.y,
      z: clear.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw,
      spawnX: clear.x,
      spawnZ: clear.z,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      ghostHp: spec.maxHp,
      alive: true,
      koTimer: 0,
      respawnTimer: 0,
      spawnAnim: 0,
      hitFlash: 0,
      hurtTiltX: 0,
      hurtTiltZ: 0,
      stridePhase: id * 1.3,
      tumbleX: 0,
      tumbleZ: 0,
      burning: 0,
      burnTick: 0,
      soaked: 0,
      stunned: 0,
      aiState: 'idle',
      aiTimer: 0.8 + (id % 3) * 0.45,
      attackCooldown: 1.4 + (id % 4) * 0.65,
      strafeDir: id % 2 === 0 ? 1 : -1,
      hasToken: false,
      hitDoneThisAttack: false,
      rig,
    };
    rig.sync(bot, this.realTime);
    this.scene.add(rig.root);
    this.bots.push(bot);
  }

  // Public actions callable from React HUD
  startNewCampaign(): void {
    this.beginOpeningCinematic(false, 0);
  }

  replayOpeningCinematic(): void {
    this.beginOpeningCinematic(true, 0);
  }

  toggleOpeningSubtitles(): void {
    this.openingSubtitles = !this.openingSubtitles;
    this.saveCinematicPrefs();
    this.emitHud();
  }

  setOpeningLanguage(lang: CinematicLanguage): void {
    this.openingLanguage = lang;
    this.openingAudio.setLanguage(lang);
    this.saveCinematicPrefs();
    this.emitHud();
  }

  skipOpeningCinematic(): void {
    if (this.phase !== 'opening_cinematic') return;
    this.completeOpeningCinematic();
  }

  private beginOpeningCinematic(replayFromTitle: boolean, startAtSec: number): void {
    this.audio.unlock();
    this.keys.clear();
    this.clearPointerInteractions();
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.bufferedAttack = null;
    this.endSnapshot = null;
    this.isDying = false;
    this.deathTimer = 0;
    this.isBlocking = false;
    this.blockHeldTime = 0;
    this.soaring = false;
    this.activeAttack = null;
    this.dashTimer = 0;
    this.mapOpen = false;
    this.vfx.clearSpells();
    this.clearPracticeBots();

    this.openingReplayFromTitle = replayFromTitle;
    this.openingElapsed = Math.max(0, Math.min(TOTAL_OPENING_DURATION - 0.5, startAtSec));
    this.heroCinematicAnim = null;
    this.phase = 'opening_cinematic';
    document.body.dataset.state = 'opening_cinematic';

    this.openingDirector.start();
    const initialDir = this.openingDirector.update(this.openingElapsed, 0, this.realTime);
    this.regionId = initialDir.scene.regionId;
    this.timeOfDay = initialDir.scene.timeOfDay;
    this.weather = initialDir.scene.weather;
    this.hero.root.visible = initialDir.heroPlacement.visible;
    this.openingAudio.start(this.openingLanguage, this.audio.isMuted());

    this.emitHud();
  }

  private completeOpeningCinematic(): void {
    const wasReplay = this.openingReplayFromTitle;
    this.openingAudio.stopAll();
    this.openingDirector.stop();
    this.heroCinematicAnim = null;
    this.hero.root.visible = true;
    this.vfx.clearSpells();
    this.weatherManualOverride = false;
    this.timeFlowing = true;

    if (wasReplay) {
      this.returnToTitle();
      return;
    }
    this.finishNewCampaignIntoChapter1();
  }

  private ensureActiveElementUnlocked(): void {
    if (!this.rpg || this.rpg.mode !== 'story') return;
    if (!this.rpg.isElementUnlocked(this.element)) {
      this.element = 'fire';
      this.comboStep = 0;
      this.hero.setElement('fire');
      this.world.setElementAccent('fire');
    }
  }

  private beginBossAwakening(boss: BossSpec, bx: number, by: number, bz: number): void {
    this.clearPointerInteractions();
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.activeAttack = null;
    this.bufferedAttack = null;
    this.dashTimer = 0;
    this.isBlocking = false;
    this.awakeningDirector.start(boss, bx, by, bz);
    this.emitHud();
  }

  advanceAwakening(): void {
    this.audio.unlock();
    this.awakeningDirector.advanceFromReveal();
    this.renderer.domElement.focus?.();
  }

  skipAwakening(): void {
    this.audio.unlock();
    this.awakeningDirector.skipAll();
    this.renderer.domElement.focus?.();
  }

  private finishNewCampaignIntoChapter1(): void {
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.totalDamage = 0;
    this.botKOs = 0;
    this.reactionCount = 0;
    this.lastReaction = null;
    this.cooldowns = { primary: 0, burst: 0, ultimate: 0, dash: 0 };
    this.awakeningDirector.reset();
    this.phase = 'playing';
    document.body.dataset.state = 'playing';
    this.rpg.startCampaign(true, true);
    this.ensureActiveElementUnlocked();
    this.snapGameplayCamera();
    this.renderer.domElement.focus?.();
    this.emitHud();
  }

  continueCampaign(): void {
    this.audio.unlock();
    this.keys.clear();
    this.bufferedAttack = null;
    this.endSnapshot = null;
    this.isDying = false;
    this.deathTimer = 0;
    this.isBlocking = false;
    this.blockHeldTime = 0;
    this.soaring = false;
    this.activeAttack = null;
    this.dashTimer = 0;
    this.awakeningDirector.reset();
    this.vfx.clearSpells();
    this.clearPracticeBots();
    this.mapOpen = false;
    this.phase = 'playing';
    document.body.dataset.state = 'playing';
    this.rpg.startCampaign(false, false);
    this.ensureActiveElementUnlocked();
    this.snapGameplayCamera();
    this.renderer.domElement.focus?.();
    this.emitHud();
  }

  respawnAtCheckpoint(): void {
    this.audio.unlock();
    this.keys.clear();
    this.bufferedAttack = null;
    this.endSnapshot = null;
    this.isDying = false;
    this.deathTimer = 0;
    this.isBlocking = false;
    this.blockHeldTime = 0;
    this.invulnTimer = 1.6;
    this.activeAttack = null;
    this.dashTimer = 0;
    this.soaring = false;
    this.cooldowns = { primary: 0, burst: 0, ultimate: 0, dash: 0 };
    this.awakeningDirector.reset();
    this.vfx.clearSpells();
    this.phase = 'playing';
    document.body.dataset.state = 'playing';
    this.rpg.respawnAtCheckpoint();
    this.snapGameplayCamera();
    this.renderer.domElement.focus?.();
    this.emitHud();
  }

  setGameMode(mode: GameMode): void {
    this.audio.unlock();
    this.awakeningDirector.reset();
    this.rpg.setMode(mode);
    if (mode === 'practice') {
      this.spawnBotsAround(this.px, this.py, this.pz, this.camYaw);
    } else {
      this.clearPracticeBots();
      this.ensureActiveElementUnlocked();
    }
    this.emitHud();
  }

  toggleGrimoire(force?: boolean, tab?: RpgHudState['grimoireTab']): void {
    if (this.phase !== 'playing') return;
    if (force !== false && this.mapOpen) this.mapOpen = false;
    this.rpg.toggleGrimoire(force, tab);
    this.emitHud();
  }

  setGrimoireTab(tab: RpgHudState['grimoireTab']): void {
    this.rpg.setGrimoireTab(tab);
  }

  upgradeSkill(key: SkillKey): void {
    this.rpg.upgradeSkill(key);
    this.staminaRegen = computeDerivedStats(this.rpg.save).staminaRegen;
  }

  equipItem(itemId: string): void {
    this.rpg.equipItem(itemId);
    this.staminaRegen = computeDerivedStats(this.rpg.save).staminaRegen;
  }

  updateCustomization(partial: Partial<HeroCustomization>): void {
    this.rpg.updateCustomization(partial);
  }

  toggleLyraCompanion(): void {
    this.rpg.toggleLyraCompanion();
  }

  useElixir(): void {
    if (this.phase !== 'playing' || this.isDying || this.rpg.isBlockingOverlayOpen()) return;
    this.audio.unlock();
    this.rpg.useElixir();
  }

  travelToObjective(): void {
    if (this.phase !== 'playing' || this.isDying) return;
    this.audio.unlock();
    this.mapOpen = false;
    this.rpg.grimoireOpen = false;
    this.rpg.travelToObjective();
    this.emitHud();
  }

  selectChapterReplay(chapterIndex: number): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.isDying = false;
    this.deathTimer = 0;
    this.rpg.selectChapterReplay(chapterIndex);
  }

  claimSideQuest(questId: string): void {
    this.rpg.claimSideQuest(questId);
    this.staminaRegen = computeDerivedStats(this.rpg.save).staminaRegen;
  }

  advanceDialogue(choiceId?: string): void {
    this.audio.unlock();
    this.rpg.advanceDialogue(choiceId);
  }

  skipDialogue(): void {
    this.rpg.skipDialogue();
  }

  dismissCinematic(): void {
    this.audio.unlock();
    this.rpg.dismissCinematic();
    this.renderer.domElement.focus?.();
  }

  interact(): void {
    if (this.phase !== 'playing' || this.isDying || this.rpg.isBlockingOverlayOpen()) return;
    this.audio.unlock();
    if (this.rpg.tryInteract()) return;
    const door = this.world.collision.getNearestDoor(this.px, this.py, this.pz);
    if (door) {
      this.world.collision.toggleDoor(door.id);
      this.audio.playLookToggle();
      this.emitHud();
    }
  }

  startGame(fromReset = false): void {
    if (this.rpg.mode === 'story' && (fromReset || this.phase === 'title')) {
      if (this.phase === 'gameover') {
        this.respawnAtCheckpoint();
      } else {
        this.continueCampaign();
      }
      return;
    }
    this.audio.unlock();
    this.keys.clear();
    this.bufferedAttack = null;
    this.endSnapshot = null;
    this.isDying = false;
    this.deathTimer = 0;
    if (fromReset || this.phase === 'gameover') {
      const reg = REGIONS.eldoria;
      this.regionId = 'eldoria';
      this.px = reg.spawnX;
      this.py = reg.spawnY;
      this.pz = reg.spawnZ;
      this.pvx = 0;
      this.pvy = 0;
      this.pvz = 0;
      this.pyaw = reg.spawnYaw;
      this.camYaw = reg.spawnYaw;
      this.camPitch = 0.25;
      this.soaring = false;
      this.grounded = true;
      this.vfxBaseY = reg.spawnY;
      this.vfxRoot.position.y = this.vfxBaseY;
      this.playerHp = this.playerMaxHp;
      this.playerGhostHp = this.playerMaxHp;
      this.playerStamina = this.playerMaxStamina;
      this.combo = 0;
      this.comboTimer = 0;
      this.maxCombo = 0;
      this.totalDamage = 0;
      this.botKOs = 0;
      this.reactionCount = 0;
      this.lastReaction = null;
      this.activeAttack = null;
      this.dashTimer = 0;
      this.cooldowns = { primary: 0, burst: 0, ultimate: 0, dash: 0 };
      this.vfx.clearSpells();
      if (this.rpg.mode === 'practice') this.spawnInitialBots();
    } else {
      const reg = REGIONS[this.regionId];
      this.pyaw = reg.spawnYaw;
      this.camYaw = reg.spawnYaw;
    }
    this.mapOpen = false;
    this.graceSparTimer = 2.4;
    this.phase = 'playing';
    document.body.dataset.state = 'playing';
    this.vfx.spawnElementSwitch(this.px, this.py - this.vfxBaseY, this.pz, this.element);
    this.audio.playElementSwitch(this.element);
    this.snapGameplayCamera();
    const reg = REGIONS[this.regionId];
    this.showBanner(reg.name, reg.tagline, reg.accentHex, 'region', 3.4);
    this.renderer.domElement.focus?.();
    this.emitHud();
  }

  pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.mapOpen = false;
    this.phase = 'paused';
    document.body.dataset.state = 'paused';
    this.clearPointerInteractions();
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.emitHud();
  }

  resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.keys.clear();
    this.phase = 'playing';
    document.body.dataset.state = 'playing';
    this.lastFrameMs = performance.now();
    this.emitHud();
  }

  returnToTitle(): void {
    this.mapOpen = false;
    this.soaring = false;
    this.phase = 'title';
    document.body.dataset.state = 'title';
    this.clearPointerInteractions();
    if (document.pointerLockElement) document.exitPointerLock?.();
    const reg = REGIONS.eldoria;
    this.regionId = 'eldoria';
    this.px = reg.spawnX;
    this.py = reg.spawnY;
    this.pz = reg.spawnZ;
    this.pyaw = Math.PI - 0.36;
    this.vfxBaseY = reg.spawnY;
    this.vfxRoot.position.y = this.vfxBaseY;
    this.activeAttack = null;
    this.dashTimer = 0;
    this.isDying = false;
    this.deathTimer = 0;
    this.isBlocking = false;
    this.vfx.clearSpells();
    if (this.rpg.mode === 'practice') this.spawnInitialBots();
    this.emitHud();
  }

  setVisualLook(look: VisualLook): void {
    if (this.look === look) return;
    this.audio.unlock();
    this.look = look;
    this.world.applyLook(look, this.renderer);
    this.hero.applyLook(look);
    this.vfx.applyLook(look);
    this.rpg.applyLook(look);
    this.openingDirector.applyLook(look);
    for (let i = 0; i < this.bots.length; i++) {
      this.bots[i].rig.applyLook(look);
    }
    this.audio.playLookToggle();
    this.emitHud();
  }

  toggleVisualLook(): void {
    this.setVisualLook(this.look === 'cel' ? 'pbr' : 'cel');
  }

  setBotMode(mode: BotMode): void {
    this.audio.unlock();
    this.botMode = mode;
    if (mode === 'calm') {
      this.playerHp = PLAYER_MAX_HP;
      this.playerGhostHp = PLAYER_MAX_HP;
      for (const b of this.bots) {
        b.aiState = 'idle';
        b.hasToken = false;
      }
    } else {
      this.graceSparTimer = 1.6;
    }
    this.emitHud();
  }

  toggleBotMode(): void {
    this.setBotMode(this.botMode === 'calm' ? 'sparring' : 'calm');
  }

  selectElement(el: ElementType): void {
    this.audio.unlock();
    if (this.rpg.mode === 'story' && !this.rpg.isElementUnlocked(el)) {
      this.emitWorldCallout(
        this.px,
        this.py + 2.45,
        this.pz,
        `LOCKED · ${getElementUnlockHint(el)}`,
        '#ff9e64',
        false,
        true,
      );
      return;
    }
    if (this.element === el) return;
    this.element = el;
    this.switchFlourish = 1.0;
    this.comboStep = 0;
    this.hero.setElement(el);
    this.world.setElementAccent(el);
    this.vfx.spawnElementSwitch(this.px, this.py - this.vfxBaseY, this.pz, el);
    this.audio.playElementSwitch(el);
    this.emitHud();
  }

  triggerAbility(slot: AbilitySlot): void {
    if (this.phase !== 'playing' || this.mapOpen || this.isDying || this.rpg.isBlockingOverlayOpen()) return;
    this.audio.unlock();
    if (slot === 'dash') {
      this.tryDash();
      return;
    }
    this.queueOrStartAttack(slot, false);
  }

  respawnAllBots(): void {
    this.audio.unlock();
    this.vfx.clearSpells();
    const groundY = this.world.collision.getSurfaceHeightAt(this.px, this.pz, this.py + 2).groundY;
    this.vfxBaseY = groundY;
    this.vfxRoot.position.y = groundY;
    this.spawnBotsAround(this.px, this.py, this.pz, this.camYaw);
    this.playerHp = PLAYER_MAX_HP;
    this.playerGhostHp = PLAYER_MAX_HP;
    for (const b of this.bots) {
      this.vfx.spawnRing(b.x, b.y - this.vfxBaseY + 0.14, b.z, '#e8dec9', 0.3, 2.2, 0.35, 0.2, 0.7);
    }
    this.audio.playElementSwitch(this.element);
    this.emitHud();
  }

  spawnExtraBot(): void {
    if (this.bots.length >= 12) return;
    this.audio.unlock();
    const types: BotArchetype[] = ['striker', 'bulwark', 'skirmisher'];
    const archetype = types[this.bots.length % types.length];
    const ang = this.camYaw + Math.PI + (Math.random() - 0.5) * 1.4;
    const dist = 9 + Math.random() * 8;
    const clamped = clampToArena(
      this.px + Math.sin(ang) * dist,
      this.pz + Math.cos(ang) * dist,
      WORLD_PLAY_RADIUS - 6,
    );
    this.createBot(archetype, clamped.x, clamped.z, this.py);
    const created = this.bots[this.bots.length - 1];
    this.vfx.spawnRing(
      clamped.x,
      created.y - this.vfxBaseY + 0.14,
      clamped.z,
      ELEMENT_CONFIGS[this.element].primaryHex,
      0.4,
      2.6,
      0.38,
      0.22,
      0.88,
    );
    this.emitHud();
  }

  toggleWorldMap(force?: boolean): void {
    if (this.phase !== 'playing' || this.isDying) return;
    const next = force ?? !this.mapOpen;
    if (next === this.mapOpen) return;
    if (next && this.rpg.grimoireOpen) this.rpg.grimoireOpen = false;
    this.mapOpen = next;
    if (this.mapOpen) {
      this.clearPointerInteractions();
      if (document.pointerLockElement) document.exitPointerLock?.();
    } else {
      this.renderer.domElement.focus?.();
    }
    this.emitHud();
  }

  fastTravelToRegion(regionId: RegionId): void {
    const reg = REGIONS[regionId];
    if (!reg) return;
    this.teleportTo(reg.spawnX, reg.spawnY, reg.spawnZ, reg.spawnYaw, regionId, reg.name, reg.tagline, reg.accentHex);
  }

  fastTravelToLandmark(landmarkId: string): void {
    const lm = LANDMARKS.find((item) => item.id === landmarkId);
    if (!lm) return;
    const reg = REGIONS[lm.region];
    const landY = this.world.collision.getSurfaceHeightAt(lm.x, lm.z, lm.y + 4).groundY;
    const targetY = lm.region === 'sunken' ? Math.max(landY + 0.8, -18.5) : Math.max(lm.y, landY);
    this.discoveredIds.add(lm.id);
    this.saveDiscoveries();
    this.teleportTo(
      lm.x,
      targetY,
      lm.z + (lm.region === 'floating' ? 12 : 0),
      lm.yaw ?? reg.spawnYaw,
      lm.region,
      lm.name,
      reg.name,
      reg.accentHex,
    );
  }

  private teleportTo(
    x: number,
    y: number,
    z: number,
    yaw: number,
    targetRegion: RegionId,
    title: string,
    subtitle: string,
    accentHex: string,
  ): void {
    this.audio.unlock();
    this.vfx.clearSpells();
    this.px = x;
    this.py = y;
    this.pz = z;
    this.pvx = 0;
    this.pvy = 0;
    this.pvz = 0;
    this.pyaw = yaw;
    this.camYaw = yaw;
    this.camPitch = targetRegion === 'sunken' ? 0.14 : 0.22;
    this.soaring = false;
    this.grounded = targetRegion !== 'sunken';
    this.activeAttack = null;
    this.dashTimer = 0;
    this.regionId = targetRegion;
    this.vfxBaseY = this.world.collision.getSurfaceHeightAt(x, z, y + 2).groundY;
    this.vfxRoot.position.y = this.vfxBaseY;
    if (!this.weatherManualOverride) {
      this.weather = REGIONS[targetRegion].defaultWeather;
    }
    this.mapOpen = false;
    if (this.rpg.mode === 'practice') {
      this.spawnBotsAround(this.px, this.py, this.pz, this.camYaw);
    }
    this.snapGameplayCamera();
    this.world.update(
      this.realTime,
      0,
      this.timeOfDay,
      this.weather,
      this.regionId,
      this.px,
      this.py,
      this.pz,
      this.camera.position,
    );
    this.vfx.spawnElementSwitch(this.px, this.py - this.vfxBaseY, this.pz, this.element);
    this.audio.playElementSwitch(this.element);
    this.showBanner(title, subtitle, accentHex, 'region', 3.4);
    this.renderer.domElement.focus?.();
    this.emitHud();
  }

  setTimeOfDay(hours: number): void {
    this.timeOfDay = ((hours % 24) + 24) % 24;
    this.emitHud();
  }

  setTimePreset(preset: TimePreset): void {
    this.audio.unlock();
    this.timeOfDay = TIME_PRESET_HOURS[preset];
    this.emitHud();
  }

  toggleTimeFlow(): void {
    this.timeFlowing = !this.timeFlowing;
    this.emitHud();
  }

  cycleTimePreset(): void {
    let closestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < TIME_PRESET_ORDER.length; i++) {
      const h = TIME_PRESET_HOURS[TIME_PRESET_ORDER[i]];
      const d = Math.min(Math.abs(this.timeOfDay - h), 24 - Math.abs(this.timeOfDay - h));
      if (d < bestDist) {
        bestDist = d;
        closestIdx = i;
      }
    }
    const next = TIME_PRESET_ORDER[(closestIdx + 1) % TIME_PRESET_ORDER.length];
    this.setTimePreset(next);
  }

  setWeather(weather: WeatherType): void {
    this.audio.unlock();
    this.weather = weather;
    this.weatherManualOverride = true;
    this.emitHud();
  }

  cycleWeather(): void {
    const idx = WEATHER_ORDER.indexOf(this.weather);
    const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
    this.setWeather(next);
  }

  toggleSoaring(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.soaring = !this.soaring;
    if (this.soaring) {
      this.grounded = false;
      this.pvy = Math.max(this.pvy, 10);
      if (this.py < SEA_LEVEL + 0.5) {
        this.py = SEA_LEVEL + 1.5;
      }
      this.vfx.spawnRing(this.px, this.py - this.vfxBaseY + 0.2, this.pz, '#7befff', 0.5, 3.6, 0.36, 0.2, 0.85);
      this.audio.playDash('air');
    }
    this.emitHud();
  }

  private showBanner(
    title: string,
    subtitle: string,
    accentHex: string,
    kind: RegionBanner['kind'],
    duration: number,
  ): void {
    this.bannerSeq += 1;
    this.banner = { title, subtitle, accentHex, kind, seq: this.bannerSeq };
    this.bannerTimer = duration;
  }

  toggleMute(): void {
    this.audio.unlock();
    const muted = this.audio.toggleMute();
    this.openingAudio.setMuted(muted);
    this.emitHud();
  }

  toggleHudCollapsed(): void {
    this.hudCollapsed = !this.hudCollapsed;
    this.emitHud();
  }

  toggleFreeCamera(): void {
    this.freeCamActive = !this.freeCamActive;
    this.hasPointer = false;
    if (this.freeCamActive) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // Gracefully remain in delta-tracked free-cam mode when iframe blocks pointer lock
      }
    } else if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.emitHud();
  }

  private isShiftLookEngaged(): boolean {
    return this.pointerLocked || this.freeCamActive || this.shiftHeld;
  }

  private clearPointerInteractions(): void {
    this.keys.clear();
    this.isOrbitDragging = false;
    this.rightDown = false;
    this.isRightDragging = false;
    this.shiftHeld = false;
    this.freeCamActive = false;
    this.isBlocking = false;
    this.blockHeldTime = 0;
  }

  private snapGameplayCamera(): void {
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const rawX = this.px + sinY * this.camDist;
    const rawY = this.py + 2.0 + Math.sin(this.camPitch) * this.camDist;
    const rawZ = this.pz + cosY * this.camDist;
    const clampedCam = this.world.collision.clampCameraPosition(
      this.px,
      this.py + 1.55,
      this.pz,
      rawX,
      rawY,
      rawZ,
    );
    this.camPos.set(clampedCam.x, clampedCam.y, clampedCam.z);
    this.camLook.set(this.px - sinY * 3.8, this.py + 1.55, this.pz - cosY * 3.8);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onWebglLost);
    dom.addEventListener('webglcontextrestored', this.onWebglRestored);
  }

  private readonly onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private readonly onWebglLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost(true);
  };

  private readonly onWebglRestored = () => {
    this.callbacks.onContextLost(false);
  };

  private readonly onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.hasPointer = false;
    if (this.pointerLocked) {
      this.freeCamActive = true;
    } else {
      this.freeCamActive = false;
    }
    this.emitHud();
  };

  private readonly onWindowBlur = () => {
    this.clearPointerInteractions();
  };

  private readonly onVisibilityChange = () => {
    if (document.hidden) {
      this.clearPointerInteractions();
    }
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    const isRepeat = e.repeat;

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Tab'
    ) {
      e.preventDefault();
    }

    if (this.phase === 'title') {
      if (!isRepeat && (code === 'Enter' || code === 'Space')) {
        (document.activeElement as HTMLElement | null)?.blur?.();
        if (this.rpg.save.hasStartedCampaign) this.continueCampaign();
        else this.startNewCampaign();
      } else if (!isRepeat && code === 'KeyV') {
        this.toggleVisualLook();
      }
      return;
    }

    if (this.phase === 'opening_cinematic') {
      if (!isRepeat && code === 'Escape') {
        this.skipOpeningCinematic();
      } else if (!isRepeat && (code === 'KeyN' || code === 'KeyM')) {
        this.toggleMute();
      }
      return;
    }

    if (!isRepeat && (code === 'Escape' || code === 'KeyP')) {
      if (code === 'Escape' && this.rpg.grimoireOpen) {
        this.toggleGrimoire(false);
        return;
      }
      if (this.mapOpen) {
        this.toggleWorldMap(false);
        return;
      }
      if (this.rpg.isBlockingOverlayOpen()) return;
      if (this.phase === 'playing') this.pauseGame();
      else if (this.phase === 'paused') this.resumeGame();
      return;
    }

    if (this.phase === 'gameover') {
      if (!isRepeat && (code === 'Enter' || code === 'Space')) {
        if (this.rpg.mode === 'story') this.respawnAtCheckpoint();
        else this.startGame(true);
      }
      return;
    }

    if (this.phase !== 'playing' || this.isDying) return;

    if (this.awakeningDirector.isBlockingMovement()) {
      if (!isRepeat && (code === 'Enter' || code === 'Space')) {
        this.advanceAwakening();
      } else if (!isRepeat && code === 'Escape') {
        this.skipAwakening();
      }
      return;
    }

    const rpgSnap = this.rpg.isBlockingOverlayOpen();
    if (rpgSnap && !this.rpg.grimoireOpen) {
      if (!isRepeat && (code === 'Enter' || code === 'Space')) {
        const hud = this.rpg.getHudSnapshot();
        if (hud.cinematic) {
          this.dismissCinematic();
        } else if (hud.dialogue && (!hud.dialogue.node.choices || hud.dialogue.node.choices.length === 0)) {
          this.advanceDialogue();
        }
      }
      return;
    }

    if (!isRepeat && code === 'KeyI') {
      this.toggleGrimoire();
      return;
    }

    if (!isRepeat && code === 'KeyM') {
      this.toggleWorldMap();
      return;
    }

    if (this.mapOpen || this.rpg.grimoireOpen) return;

    this.keys.add(code);
    if (isRepeat) return;
    this.audio.unlock();

    if (code === 'Digit1') this.selectElement('fire');
    else if (code === 'Digit2') this.selectElement('air');
    else if (code === 'Digit3') this.selectElement('stone');
    else if (code === 'Digit4') this.selectElement('water');
    else if (code === 'KeyV') this.toggleVisualLook();
    else if (code === 'KeyB' && this.rpg.mode === 'practice') this.toggleBotMode();
    else if (code === 'KeyR' && this.rpg.mode === 'practice') this.respawnAllBots();
    else if (code === 'KeyF') this.interact();
    else if (code === 'KeyX') this.useElixir();
    else if (code === 'KeyN') this.toggleMute();
    else if (code === 'KeyH') this.toggleHudCollapsed();
    else if (code === 'KeyG') this.toggleSoaring();
    else if (code === 'KeyT') this.cycleTimePreset();
    else if (code === 'KeyY') this.cycleWeather();
    else if (code === 'F9') this.world.setPhysicsDebug(!this.world.isPhysicsDebug());
    else if (code === 'KeyC' || code === 'ControlLeft') {
      if (!this.soaring && this.getTraversalMode() !== 'swimming') {
        if (!this.isBlocking) {
          this.isBlocking = true;
          this.blockHeldTime = 0;
          this.emitHud();
        }
      }
    } else if (code === 'Space') {
      if (!this.grounded && !this.soaring && this.getTraversalMode() === 'airborne' && this.airborneTime > 0.16) {
        this.toggleSoaring();
      } else {
        this.jumpBuffer = INPUT_BUFFER_WINDOW;
      }
    } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this.shiftHeld = true;
      this.shiftDownTime = this.realTime;
      this.shiftDragDist = 0;
      this.emitHud();
    }
    else if (code === 'KeyJ') this.queueOrStartAttack('primary', false);
    else if (code === 'KeyE' || code === 'KeyK') this.queueOrStartAttack('burst', false);
    else if (code === 'KeyQ' || code === 'KeyL') this.queueOrStartAttack('ultimate', false);
    else if (code === 'Tab') {
      this.toggleFreeCamera();
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'KeyC' || e.code === 'ControlLeft') {
      if (this.isBlocking && !this.keys.has('KeyC') && !this.keys.has('ControlLeft')) {
        this.isBlocking = false;
        this.blockHeldTime = 0;
        this.emitHud();
      }
    }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      const wasQuickTap =
        this.shiftHeld &&
        this.shiftDragDist < 10 &&
        this.realTime - this.shiftDownTime < 0.28;
      this.shiftHeld = false;
      if (wasQuickTap && this.phase === 'playing' && !this.isDying && !this.rpg.isBlockingOverlayOpen()) {
        this.tryDash();
      }
      this.emitHud();
    }
    if (e.code === 'Space' && this.pvy > 0 && !this.grounded) {
      this.pvy *= 0.48; // variable jump cut
    }
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const rawDx = !this.hasPointer
      ? 0
      : this.pointerLocked
        ? Math.abs(e.movementX) > 240 ? 0 : e.movementX
        : e.clientX - this.prevClientX;
    const rawDy = !this.hasPointer
      ? 0
      : this.pointerLocked
        ? Math.abs(e.movementY) > 240 ? 0 : e.movementY
        : e.clientY - this.prevClientY;

    this.prevClientX = e.clientX;
    this.prevClientY = e.clientY;
    if (rect.width > 0 && rect.height > 0) {
      this.pointerX = (e.clientX - rect.left) / rect.width;
      this.pointerY = (e.clientY - rect.top) / rect.height;
      this.hasPointer = true;
    }

    if (this.phase !== 'playing') return;

    if (this.rightDown) {
      this.rightDragDist += Math.hypot(rawDx, rawDy);
      if (this.rightDragDist >= 6) {
        this.isRightDragging = true;
      }
    }

    if (this.shiftHeld) {
      this.shiftDragDist += Math.hypot(rawDx, rawDy);
    }

    if (this.pointerLocked || this.freeCamActive || this.shiftHeld) {
      const yawSens = this.pointerLocked ? 0.0032 : 0.0068;
      const pitchSens = this.pointerLocked ? 0.0024 : 0.0048;
      this.camYaw -= rawDx * yawSens;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + rawDy * pitchSens, 0.08, 1.12);
      return;
    }

    if (this.isOrbitDragging || this.isRightDragging) {
      const dx = this.isOrbitDragging ? e.clientX - this.lastDragX : rawDx;
      const dy = this.isOrbitDragging ? e.clientY - this.lastDragY : rawDy;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.camYaw -= dx * 0.0066;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0048, 0.08, 1.12);
    }
  };

  private readonly onPointerDown = (e: PointerEvent) => {
    if (
      this.phase !== 'playing' ||
      this.mapOpen ||
      this.isDying ||
      this.rpg.isBlockingOverlayOpen() ||
      this.awakeningDirector.isBlockingMovement()
    ) {
      return;
    }
    this.audio.unlock();
    this.prevClientX = e.clientX;
    this.prevClientY = e.clientY;
    this.hasPointer = true;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.pointerX = (e.clientX - rect.left) / rect.width;
      this.pointerY = (e.clientY - rect.top) / rect.height;
    }

    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      this.isOrbitDragging = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      return;
    }

    if (e.button === 2) {
      this.rightDown = true;
      this.isRightDragging = false;
      this.rightDragDist = 0;
      return;
    }

    if (e.button === 0) {
      this.queueOrStartAttack('primary', !this.isShiftLookEngaged());
    }
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (e.button === 1 || e.button === 0) {
      this.isOrbitDragging = false;
    }
    if (e.button === 2) {
      const wasTap = this.rightDown && !this.isRightDragging;
      this.rightDown = false;
      this.isRightDragging = false;
      if (wasTap && this.phase === 'playing' && !this.isDying && !this.rpg.isBlockingOverlayOpen()) {
        this.queueOrStartAttack('burst', !this.isShiftLookEngaged());
      }
    }
  };

  private readonly onWheel = (e: WheelEvent) => {
    if (this.phase !== 'playing' || this.mapOpen) return;
    e.preventDefault();
    this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.01, 7.5, 28.0);
  };

  private handleResize(): void {
    const rect = this.mountEl.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    if (w === this.canvasWidth && h === this.canvasHeight) return;
    this.canvasWidth = w;
    this.canvasHeight = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private updateAimPoint(): void {
    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    this.aimLocked = false;

    const targets = this.rpg.mode === 'story' ? this.rpg.getSoftLockCandidates() : this.bots;
    if (!this.isShiftLookEngaged() && this.hasPointer) {
      _groundPlane.constant = -this.vfxBaseY;
      _ndc.set(this.pointerX * 2 - 1, -(this.pointerY * 2 - 1));
      _raycaster.setFromCamera(_ndc, this.camera);
      if (_raycaster.ray.intersectPlane(_groundPlane, _vecA)) {
        const clamped = clampToArena(_vecA.x, _vecA.z, WORLD_PLAY_RADIUS);
        this.aimWorldX = clamped.x;
        this.aimWorldZ = clamped.z;
        // Gentle magnetic reticle assist to nearest target under cursor
        let bestDist = 3.2;
        for (let i = 0; i < targets.length; i++) {
          const b = targets[i];
          if (!b.alive) continue;
          const d = Math.hypot(b.x - this.aimWorldX, b.z - this.aimWorldZ);
          if (d < bestDist) {
            bestDist = d;
            this.aimWorldX = b.x;
            this.aimWorldZ = b.z;
            this.aimLocked = true;
          }
        }
        return;
      }
    }

    const lock = pickSoftLockTarget(this.px, this.pz, fwdX, fwdZ, targets, 32, Math.PI * 0.28);
    if (lock) {
      this.aimWorldX = lock.x;
      this.aimWorldZ = lock.z;
      this.aimLocked = true;
    } else {
      this.aimWorldX = this.px + fwdX * 13;
      this.aimWorldZ = this.pz + fwdZ * 13;
    }
  }

  private queueOrStartAttack(slot: AbilitySlot, fromMouse: boolean): void {
    if (slot === 'dash') return;
    if (this.cooldowns[slot] > 0 || (this.activeAttack && this.attackElapsed < this.getCancelTime())) {
      this.bufferedAttack = { slot, timer: INPUT_BUFFER_WINDOW };
      return;
    }
    this.beginAttack(slot, fromMouse);
  }

  private getCancelTime(): number {
    if (!this.activeAttack) return 0;
    const spec = ELEMENT_CONFIGS[this.element].abilities[this.activeAttack];
    return spec.windup + spec.active * 0.85;
  }

  private beginAttack(slot: AbilitySlot, fromMouse: boolean): void {
    if (slot === 'dash') return;
    const spec = ELEMENT_CONFIGS[this.element].abilities[slot];
    this.cooldowns[slot] = spec.cooldown;
    this.activeAttack = slot;
    this.attackElapsed = 0;
    this.attackFired = false;
    this.bufferedAttack = null;

    let tx = this.aimWorldX;
    let tz = this.aimWorldZ;
    if (!fromMouse) {
      const fwdX = -Math.sin(this.camYaw);
      const fwdZ = -Math.cos(this.camYaw);
      const targets = this.rpg.mode === 'story' ? this.rpg.getSoftLockCandidates() : this.bots;
      const soft = pickSoftLockTarget(this.px, this.pz, fwdX, fwdZ, targets, 34, Math.PI * 0.42);
      if (soft) {
        tx = soft.x;
        tz = soft.z;
      } else {
        tx = this.px - Math.sin(this.pyaw) * 12;
        tz = this.pz - Math.cos(this.pyaw) * 12;
      }
    }
    this.attackTargetX = tx;
    this.attackTargetZ = tz;

    const dx = tx - this.px;
    const dz = tz - this.pz;
    if (Math.hypot(dx, dz) > 0.1) {
      // Hero local front faces -Z, so rotation.y = atan2(-dx, -dz)
      this.pyaw = Math.atan2(-dx, -dz);
    }

    if (slot === 'ultimate') {
      const ly = this.py - this.vfxBaseY;
      this.vfx.spawnRing(this.px, ly + 0.14, this.pz, ELEMENT_CONFIGS[this.element].primaryHex, 4.6, 0.7, spec.windup, 0.2, 0.92);
      this.vfx.spawnFlashLight(this.px, ly + 2.2, this.pz, ELEMENT_CONFIGS[this.element].primaryHex, 12, spec.windup);
      this.fovKick = Math.max(this.fovKick, 6.5);
    }
    this.emitHud();
  }

  private tryDash(): void {
    if (this.cooldowns.dash > 0 || this.dashTimer > 0) return;
    if (this.rpg.mode === 'story') {
      if (this.playerStamina < DASH_STAMINA_COST) return;
      this.playerStamina = Math.max(0, this.playerStamina - DASH_STAMINA_COST);
      this.staminaRegenDelay = 0.65;
    }
    this.isBlocking = false;
    this.blockHeldTime = 0;
    const spec = ELEMENT_CONFIGS[this.element].abilities.dash;
    this.cooldowns.dash = spec.cooldown;
    this.dashDuration = spec.active;
    this.dashTimer = spec.active;
    this.invulnTimer = Math.max(this.invulnTimer, spec.active + 0.08);

    const move = this.getMoveInputVector();
    if (move.len > 0.1) {
      this.dashDirX = move.x;
      this.dashDirZ = move.z;
    } else {
      this.dashDirX = -Math.sin(this.pyaw);
      this.dashDirZ = -Math.cos(this.pyaw);
    }
    this.pyaw = Math.atan2(-this.dashDirX, -this.dashDirZ);
    this.activeAttack = null;
    this.fovKick = Math.max(this.fovKick, 4.5);
    this.audio.playDash(this.element);
    const ly = this.py - this.vfxBaseY;
    this.vfx.spawnRing(this.px, ly + 0.9, this.pz, ELEMENT_CONFIGS[this.element].primaryHex, 0.4, 2.5, 0.26, 0.2, 0.85, Math.PI / 2, Math.atan2(this.dashDirX, this.dashDirZ));
    this.vfx.emitBurst(this.px, ly + 0.9, this.pz, 14, [ELEMENT_CONFIGS[this.element].primaryHex, '#ffffff'], {
      speedMin: 2,
      speedMax: 7,
      sizeStart: 0.78,
    });
    this.emitHud();
  }

  private getMoveInputVector(): { x: number; z: number; len: number } {
    let forward = 0;
    let right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;

    const len = Math.hypot(forward, right);
    if (len < 0.01) return { x: 0, z: 0, len: 0 };
    forward /= len;
    right /= len;

    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    return {
      x: fwdX * forward + rightX * right,
      z: fwdZ * forward + rightZ * right,
      len: 1,
    };
  }

  private resolveAreaHit(query: HitQuery): boolean {
    if (this.rpg.mode === 'story') {
      const hitCrystal = this.awakeningDirector.getStage() === 'trial' ? this.awakeningDirector.handleAreaHit(query) : false;
      const hitRpg = this.rpg.resolveAreaHit(query);
      return hitCrystal || hitRpg;
    }
    let hitAny = false;
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      if (!b.alive) continue;
      if (query.hitSet.has(b.id)) continue;

      const spec = BOT_ARCHETYPES[b.archetype];
      const dx = b.x - query.x;
      const dz = b.z - query.z;
      const dist = Math.hypot(dx, dz);
      if (dist > query.radius + spec.radius) continue;

      // Pure vortex pull ticks
      if (query.damage <= 0 && query.pullStrength) {
        if (dist > 0.6) {
          const nx = -dx / dist;
          const nz = -dz / dist;
          b.vx += nx * query.pullStrength * 0.04;
          b.vz += nz * query.pullStrength * 0.04;
        }
        continue;
      }

      query.hitSet.add(b.id);
      hitAny = true;

      const botGround = this.world.collision.getSurfaceHeightAt(b.x, b.z, b.y + 0.5).groundY;
      const reaction = resolveElementalReaction(query.element, {
        burning: b.burning,
        soaked: b.soaked,
        stunned: b.stunned,
        airborne: b.y > botGround + 0.45,
      });

      const dmg = computeHitDamage(query.damage, query.comboStep, this.combo, reaction);
      b.hp = Math.max(0, b.hp - dmg);
      b.hitFlash = 0.085;
      this.totalDamage += dmg;
      this.combo += 1;
      this.comboTimer = COMBO_TIMEOUT;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      // Apply knockback & vertical juggle physics scaled by archetype resist
      const resist = spec.knockbackResist;
      let kx = query.dirX;
      let kz = query.dirZ;
      if (Math.hypot(kx, kz) < 0.01 || query.radius >= 6.5) {
        const d = dist || 1;
        kx = dx / d;
        kz = dz / d;
      }
      const totalKb = (query.knockback + (reaction?.extraKnockback ?? 0)) * resist;
      if (query.pullStrength && dist > 0.8) {
        b.vx = (-dx / dist) * (query.pullStrength * 0.55) * resist;
        b.vz = (-dz / dist) * (query.pullStrength * 0.55) * resist;
      } else {
        b.vx += kx * totalKb;
        b.vz += kz * totalKb;
      }

      if (reaction?.slamDown) {
        b.vy = -19;
      } else {
        const lift = (query.lift + (reaction?.extraLift ?? 0)) * resist;
        if (lift > 0.2) {
          b.vy = Math.max(b.vy * 0.35 + lift, lift);
        }
      }

      // Directional hurt whiplash tilt
      const localX = kx * Math.cos(b.yaw) - kz * Math.sin(b.yaw);
      const localZ = kx * Math.sin(b.yaw) + kz * Math.cos(b.yaw);
      b.hurtTiltX = THREE.MathUtils.clamp(-localZ * 0.52, -0.65, 0.65);
      b.hurtTiltZ = THREE.MathUtils.clamp(localX * 0.52, -0.65, 0.65);

      // Interrupt non-bulwark or heavy hits
      if (b.archetype !== 'bulwark' || query.heavy || reaction) {
        if (b.aiState === 'windup') {
          b.aiState = 'idle';
          b.aiTimer = 0.6;
          b.hasToken = false;
        }
      }

      // Apply / consume elemental statuses
      if (reaction) {
        this.reactionCount += 1;
        this.reactionSeq += 1;
        this.lastReaction = {
          type: reaction.type,
          label: reaction.label,
          color: reaction.color,
          seq: this.reactionSeq,
        };
        if (reaction.consumeBurning) b.burning = 0;
        if (reaction.consumeSoaked) b.soaked = 0;
        if (reaction.extraStun > 0) b.stunned = Math.max(b.stunned, reaction.extraStun);
        this.vfx.spawnReactionBurst(b.x, b.y - this.vfxBaseY, b.z, reaction.type);
        this.audio.playReaction(reaction.type);
        this.emitWorldCallout(b.x, b.y + spec.height + 0.72, b.z, reaction.label, reaction.color, true, true);
      } else {
        if (query.element === 'fire') {
          b.burning = 4.0;
          b.burnTick = 0.65;
        } else if (query.element === 'water') {
          b.soaked = 4.6;
        } else if (query.element === 'stone' && query.heavy) {
          b.stunned = Math.max(b.stunned, 0.55);
        }
      }

      const dmgColor = reaction ? reaction.color : ELEMENT_CONFIGS[query.element].secondaryHex;
      this.emitWorldCallout(
        b.x + (Math.random() - 0.5) * 0.7,
        b.y + spec.height + 0.18,
        b.z,
        `${dmg}`,
        dmgColor,
        false,
        query.heavy || Boolean(reaction),
      );

      if (b.hp <= 0) {
        b.alive = false;
        b.koTimer = 0;
        b.respawnTimer = 2.6;
        b.hasToken = false;
        b.burning = 0;
        b.soaked = 0;
        b.stunned = 0;
        this.botKOs += 1;
        this.audio.playBotKo();
        this.vfx.emitBurst(b.x, b.y - this.vfxBaseY + 1.1, b.z, 22, [ELEMENT_CONFIGS[query.element].primaryHex, '#ffffff', '#c9c2b4'], {
          speedMin: 4,
          speedMax: 12,
          upMin: 3,
          upMax: 10,
          gravity: 16,
          sizeStart: 1.05,
        });
      }
    }

    if (hitAny) {
      if (query.hitstop > 0) this.hitstop = Math.max(this.hitstop, query.hitstop);
      if (query.trauma > 0) this.trauma = Math.min(1, this.trauma + query.trauma * 0.55);
      this.emitHud();
    }
    return hitAny;
  }

  private checkBotOrbHitPlayer(x: number, y: number, z: number, radius: number, damage: number): boolean {
    if (this.phase !== 'playing' || this.isDying) return false;
    const dist = Math.hypot(this.px - x, this.pz - z);
    if (dist > radius + 0.65 || Math.abs(this.py + 1.0 - y) > 1.75) return false;
    this.damagePlayer(damage, this.px - x, this.pz - z, this.rpg.mode === 'story' ? 'Dark Projectile' : 'Practice Bot');
    return true;
  }

  private damagePlayer(
    damage: number,
    knockX: number,
    knockZ: number,
    sourceName = 'Practice Bot',
    unblockable = false,
  ): { parried: boolean; blocked: boolean } {
    if (this.invulnTimer > 0 || this.phase !== 'playing' || this.isDying) {
      return { parried: false, blocked: false };
    }
    if (this.rpg.mode === 'practice' && this.botMode === 'calm') {
      return { parried: false, blocked: false };
    }

    if (this.rpg.mode === 'story') {
      const stats = computeDerivedStats(this.rpg.save);
      const outcome = computeIncomingPlayerDamage(
        damage,
        stats.defenseReduction,
        this.playerStamina,
        this.isBlocking,
        this.blockHeldTime,
        unblockable,
      );
      if (outcome.staminaLoss > 0) {
        this.playerStamina = Math.max(0, this.playerStamina - outcome.staminaLoss);
        this.staminaRegenDelay = outcome.guardBroken ? 1.45 : 0.75;
      }
      if (outcome.parried) {
        this.invulnTimer = 0.55;
        this.hitstop = Math.max(this.hitstop, 0.085);
        this.trauma = Math.min(1, this.trauma + 0.24);
        this.audio.playParry();
        this.vfx.spawnRing(this.px, this.py - this.vfxBaseY + 1.1, this.pz, '#ffe082', 0.4, 3.8, 0.34, 0.25, 0.96);
        this.emitWorldCallout(this.px, this.py + 2.45, this.pz, 'PERFECT PARRY!', '#ffe082', true, true);
        this.emitHud();
        return { parried: true, blocked: true };
      }
      if (outcome.guardBroken) {
        this.isBlocking = false;
        this.blockHeldTime = 0;
        this.emitWorldCallout(this.px, this.py + 2.45, this.pz, 'GUARD BROKEN', '#ff8c42', true, false);
      } else if (outcome.blocked) {
        this.audio.playBlock();
        this.invulnTimer = 0.36;
        this.trauma = Math.min(1, this.trauma + 0.16);
        const len = Math.hypot(knockX, knockZ) || 1;
        this.pvx += (knockX / len) * 4.5;
        this.pvz += (knockZ / len) * 4.5;
        const applied = applyLethalDamage(this.playerHp, outcome.damage);
        this.playerHp = applied.hp;
        this.emitWorldCallout(this.px, this.py + 2.25, this.pz, `BLOCKED -${outcome.damage}`, '#9be3ff', false, false);
        if (applied.dead) {
          this.beginHeroDeath(sourceName);
        }
        this.emitHud();
        return { parried: false, blocked: true };
      }

      const applied = applyLethalDamage(this.playerHp, outcome.damage);
      this.playerHp = applied.hp;
      this.hurtFlash = 1.0;
      this.invulnTimer = 0.48;
      this.trauma = Math.min(1, this.trauma + 0.4);
      const len = Math.hypot(knockX, knockZ) || 1;
      this.pvx += (knockX / len) * 8.5;
      this.pvz += (knockZ / len) * 8.5;
      this.audio.playPlayerHurt();
      this.emitWorldCallout(
        this.px,
        this.py + 2.2,
        this.pz,
        unblockable ? `CRUSH -${outcome.damage}` : `-${outcome.damage}`,
        '#ff5a4e',
        false,
        true,
      );
      if (applied.dead) {
        this.beginHeroDeath(sourceName);
      }
      this.emitHud();
      return { parried: false, blocked: false };
    }

    this.playerHp = Math.max(0, this.playerHp - damage);
    this.hurtFlash = 1.0;
    this.invulnTimer = 0.58;
    this.trauma = Math.min(1, this.trauma + 0.36);
    const len = Math.hypot(knockX, knockZ) || 1;
    this.pvx += (knockX / len) * 8.5;
    this.pvz += (knockZ / len) * 8.5;
    this.audio.playPlayerHurt();
    this.emitWorldCallout(this.px, this.py + 2.2, this.pz, `-${damage}`, '#ff6b5e', false, true);

    if (this.playerHp <= 0) {
      this.endSnapshot = {
        maxCombo: this.maxCombo,
        totalDamage: Math.round(this.totalDamage),
        botKOs: this.botKOs,
        reactions: this.reactionCount,
      };
      this.phase = 'gameover';
      document.body.dataset.state = 'gameover';
      this.keys.clear();
      if (document.pointerLockElement) document.exitPointerLock?.();
    }
    this.emitHud();
    return { parried: false, blocked: false };
  }

  private beginHeroDeath(sourceName: string): void {
    this.isDying = true;
    this.deathTimer = 0;
    this.isBlocking = false;
    this.activeAttack = null;
    this.bufferedAttack = null;
    this.dashTimer = 0;
    this.trauma = 0.85;
    this.keys.clear();
    this.audio.playPlayerDeath();
    this.rpg.onPlayerDeath(sourceName);
  }

  private emitWorldCallout(
    wx: number,
    wy: number,
    wz: number,
    text: string,
    color: string,
    isReaction: boolean,
    isHeavy: boolean,
  ): void {
    _proj.set(wx, wy, wz).project(this.camera);
    if (_proj.z < -1 || _proj.z > 1) return;
    const x = (_proj.x * 0.5 + 0.5) * this.canvasWidth;
    const y = (-_proj.y * 0.5 + 0.5) * this.canvasHeight;
    this.callbacks.onCallout({
      id: this.calloutId++,
      text,
      x,
      y,
      color,
      isReaction,
      isHeavy,
    });
  }

  private updatePlayer(simDt: number): { speedRatio: number; localX: number; localZ: number } {
    stepCooldowns(this.cooldowns, simDt);
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - simDt * 3.8);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - simDt);
    if (this.switchFlourish > 0) this.switchFlourish = Math.max(0, this.switchFlourish - simDt * 2.7);
    if (this.jumpBuffer > 0) this.jumpBuffer = Math.max(0, this.jumpBuffer - simDt);
    if (this.isBlocking) {
      this.blockHeldTime += simDt;
      if (this.soaring || this.getTraversalMode() === 'swimming') {
        this.isBlocking = false;
        this.blockHeldTime = 0;
      }
    }
    if (this.staminaRegenDelay > 0) {
      this.staminaRegenDelay = Math.max(0, this.staminaRegenDelay - simDt);
    } else {
      const rate = this.isBlocking ? this.staminaRegen * 0.25 : this.staminaRegen;
      this.playerStamina = Math.min(this.playerMaxStamina, this.playerStamina + rate * simDt);
    }
    if (this.comboStepResetTimer > 0) {
      this.comboStepResetTimer -= simDt;
      if (this.comboStepResetTimer <= 0) this.comboStep = 0;
    }

    // Optional keyboard camera orbit with [ and ]
    if (this.keys.has('BracketLeft')) this.camYaw += 2.1 * simDt;
    if (this.keys.has('BracketRight')) this.camYaw -= 2.1 * simDt;

    const nextCombo = stepComboState(this.combo, this.comboTimer, simDt);
    this.combo = nextCombo.combo;
    this.comboTimer = nextCombo.timer;

    this.playerGhostHp = THREE.MathUtils.damp(this.playerGhostHp, this.playerHp, 4.5, simDt);

    // Buffered attack activation
    if (this.bufferedAttack) {
      this.bufferedAttack.timer -= simDt;
      if (this.bufferedAttack.timer <= 0) {
        this.bufferedAttack = null;
      } else if (
        this.cooldowns[this.bufferedAttack.slot] <= 0 &&
        (!this.activeAttack || this.attackElapsed >= this.getCancelTime())
      ) {
        this.beginAttack(this.bufferedAttack.slot, false);
      }
    }

    // Active attack phase advance & synchronized VFX release at windup -> active boundary
    if (this.activeAttack) {
      const spec = ELEMENT_CONFIGS[this.element].abilities[this.activeAttack];
      this.attackElapsed += simDt;
      const sample = evaluateAttackPhase(this.attackElapsed, spec);
      if (!this.attackFired && (sample.phase === 'active' || sample.phase === 'recovery')) {
        this.attackFired = true;
        const dirX = -Math.sin(this.pyaw);
        const dirZ = -Math.cos(this.pyaw);
        const handSide = this.comboStep % 2 === 0 ? 'right' : 'left';
        this.hero.getHandWorldPosition(handSide, _vecB);
        const castGround = this.world.collision.getSurfaceHeightAt(this.px, this.pz, this.py + 1.5).groundY;
        if (Math.abs(castGround - this.vfxBaseY) > 0.35 && !this.soaring) {
          this.vfxBaseY = castGround;
          this.vfxRoot.position.y = castGround;
        }
        if (this.activeAttack !== 'primary') {
          _vecB.set(this.px, this.py - this.vfxBaseY + 1.25, this.pz);
        } else {
          _vecB.y -= this.vfxBaseY;
        }
        this.vfx.castPower(
          this.element,
          this.activeAttack as 'primary' | 'burst' | 'ultimate',
          _vecB,
          dirX,
          dirZ,
          this.attackTargetX,
          this.attackTargetZ,
          this.comboStep,
        );
        this.audio.playCast(this.element, this.activeAttack as 'primary' | 'burst' | 'ultimate');
        this.trauma = Math.min(1, this.trauma + (this.activeAttack === 'ultimate' ? 0.24 : this.activeAttack === 'burst' ? 0.14 : 0.05));
        if (this.activeAttack === 'primary') {
          // Crisp forward martial step-in momentum
          this.pvx += dirX * (this.comboStep === 2 ? 5.2 : 2.6);
          this.pvz += dirZ * (this.comboStep === 2 ? 5.2 : 2.6);
          this.comboStep = (this.comboStep + 1) % 3;
          this.comboStepResetTimer = 1.15;
        }
      }
      if (sample.phase === 'idle') {
        this.activeAttack = null;
      }
    }

    const move = this.getMoveInputVector();
    const isSwimming = !this.soaring && this.py < SEA_LEVEL - 1.1;
    const baseSpeed = this.soaring
      ? 48.0
      : isSwimming
        ? 19.0
        : this.element === 'air'
          ? 14.2
          : this.element === 'stone'
            ? 11.6
            : 13.0;
    const blockSlow = this.isBlocking ? 0.42 : 1.0;
    const attackSlow = (this.activeAttack ? (this.activeAttack === 'ultimate' ? 0.18 : 0.46) : 1.0) * blockSlow;

    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - simDt);
      const spec = ELEMENT_CONFIGS[this.element].abilities.dash;
      const dashSpeed = (spec.range * (this.soaring ? 2.1 : 1.15)) / Math.max(0.05, this.dashDuration);
      this.pvx = this.dashDirX * dashSpeed;
      this.pvz = this.dashDirZ * dashSpeed;
      this.dashTrailAccum += simDt;
      if (this.dashTrailAccum >= 0.028) {
        this.dashTrailAccum = 0;
        this.vfx.spawnDashTrail(this.px, this.py - this.vfxBaseY, this.pz, this.element);
      }
    } else {
      const accel = this.soaring ? 6.5 : isSwimming ? 7.8 : this.grounded ? 16 : 7.5;
      this.pvx = THREE.MathUtils.damp(this.pvx, move.x * baseSpeed * attackSlow, accel, simDt);
      this.pvz = THREE.MathUtils.damp(this.pvz, move.z * baseSpeed * attackSlow, accel, simDt);

      if (this.isShiftLookEngaged() && !this.activeAttack) {
        // True Shift-Lock character facing follows the rotated camera angle smoothly
        this.pyaw += shortestAngleDiff(this.pyaw, this.camYaw) * (1 - Math.exp(-18 * simDt));
      } else if (move.len > 0.1 && !this.activeAttack) {
        const targetYaw = Math.atan2(-move.x, -move.z);
        this.pyaw += shortestAngleDiff(this.pyaw, targetYaw) * (1 - Math.exp(-15 * simDt));
      }
    }

    // Zephyr Ascension Bluff wind updraft lifts travelers directly up to The Floating Islands
    const distUpdraft = Math.hypot(this.px - SKY_UPDRAFT_PAD.x, this.pz - SKY_UPDRAFT_PAD.z);
    if (distUpdraft <= SKY_UPDRAFT_PAD.radius && this.py < SKY_UPDRAFT_PAD.topY) {
      this.soaring = true;
      this.grounded = false;
      this.pvy = THREE.MathUtils.damp(this.pvy, 34, 8, simDt);
    }

    if (this.soaring) {
      const ascend = this.keys.has('Space') ? 1 : 0;
      const descend = this.keys.has('KeyC') || this.keys.has('ControlLeft') ? 1 : 0;
      const wantVy = (ascend - descend) * 28;
      this.pvy = THREE.MathUtils.damp(this.pvy, wantVy, 6.5, simDt);
      this.airborneTime += simDt;
      this.dashTrailAccum += simDt;
      if (this.dashTrailAccum >= 0.095 && Math.hypot(this.pvx, this.pvz) > 10) {
        this.dashTrailAccum = 0;
        this.vfx.spawnDashTrail(this.px, this.py - this.vfxBaseY, this.pz, this.element);
      }
    } else if (isSwimming) {
      const swimUp = this.keys.has('Space') ? 1 : 0;
      const swimDown = this.keys.has('KeyC') || this.keys.has('ControlLeft') ? 1 : 0;
      const wantVy = (swimUp - swimDown) * 14.5;
      this.pvy = THREE.MathUtils.damp(this.pvy, wantVy, 6.2, simDt);
      this.grounded = false;
      this.airborneTime = 0;
    } else {
      // Jump with coyote time & input buffer
      if (this.grounded) {
        this.coyoteTimer = COYOTE_TIME_WINDOW;
        this.airborneTime = 0;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - simDt);
        this.airborneTime += simDt;
      }

      if (this.jumpBuffer > 0 && this.coyoteTimer > 0 && this.dashTimer <= 0) {
        this.pvy = this.element === 'air' ? 14.0 : 12.2;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBuffer = 0;
        this.hero.triggerJumpSquash();
        this.audio.playJump(false);
        this.vfx.spawnRing(this.px, this.py - this.vfxBaseY + 0.08, this.pz, ELEMENT_CONFIGS[this.element].secondaryHex, 0.28, 1.85, 0.28, 0.16, 0.72);
      }

      this.pvy -= 28 * simDt;
    }

    const prevY = this.py;
    const prevVy = this.pvy;
    const moveRes = this.world.collision.resolveActorMove({
      x: this.px,
      y: this.py,
      z: this.pz,
      vx: this.pvx,
      vy: this.pvy,
      vz: this.pvz,
      dt: simDt,
      radius: PLAYER_COLLIDER_SPEC.radius,
      height: PLAYER_COLLIDER_SPEC.height,
      stepHeight: PLAYER_COLLIDER_SPEC.stepHeight,
      grounded: this.grounded,
      soaring: this.soaring,
      isSwimming,
      maxArenaRadius: WORLD_PLAY_RADIUS,
    });
    this.px = moveRes.x;
    this.py = moveRes.y;
    this.pz = moveRes.z;
    this.pvx = moveRes.vx;
    this.pvy = moveRes.vy;
    this.pvz = moveRes.vz;

    const groundY = moveRes.groundY;
    if (this.py <= groundY + 0.02) {
      if (!this.grounded && prevY > groundY + 0.35 && !isSwimming) {
        this.hero.triggerLandSquash(Math.abs(prevVy));
        this.audio.playJump(true);
        this.vfx.spawnFootDust(this.px, this.pz, this.element);
      }
      this.grounded = !isSwimming && this.py >= SEA_LEVEL - 1.1;
      if (this.soaring && (this.keys.has('KeyC') || this.keys.has('ControlLeft') || prevY > groundY + 0.2)) {
        this.soaring = false;
      }
    } else if (!isSwimming) {
      this.grounded = moveRes.grounded;
    }

    // Clamp max sky altitude above the highest floating citadel
    if (this.py > 185) {
      this.py = 185;
      if (this.pvy > 0) this.pvy = 0;
    }

    // Keep VFX elevation synchronized smoothly as the traveler explores hills & realms
    if ((this.grounded || isSwimming) && Math.abs(groundY - this.vfxBaseY) > 1.8) {
      this.vfxBaseY = THREE.MathUtils.damp(this.vfxBaseY, groundY, 3.2, simDt);
      this.vfxRoot.position.y = this.vfxBaseY;
    }

    const horizSpeed = Math.hypot(this.pvx, this.pvz);
    if (this.grounded && this.dashTimer <= 0 && !this.soaring) {
      this.strideDistance += horizSpeed * simDt;
    }
    const normSpeed = this.soaring ? 13.0 : baseSpeed;
    const localX = (this.pvx * Math.cos(this.pyaw) - this.pvz * Math.sin(this.pyaw)) / normSpeed;
    const localZ = (-this.pvx * Math.sin(this.pyaw) - this.pvz * Math.cos(this.pyaw)) / normSpeed;

    this.hero.root.position.set(this.px, this.py, this.pz);
    this.hero.root.rotation.y = this.pyaw;

    return {
      speedRatio: Math.min(1.25, horizSpeed / normSpeed),
      localX,
      localZ,
    };
  }

  private updateBots(simDt: number): void {
    if (this.graceSparTimer > 0) this.graceSparTimer = Math.max(0, this.graceSparTimer - simDt);

    let activeTokens = 0;
    for (let i = 0; i < this.bots.length; i++) {
      if (this.bots[i].alive && this.bots[i].hasToken) activeTokens++;
    }

    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      const spec = BOT_ARCHETYPES[b.archetype];

      if (!b.alive) {
        b.koTimer += simDt;
        b.respawnTimer -= simDt;
        b.x += b.vx * simDt;
        b.z += b.vz * simDt;
        b.vx *= Math.pow(0.86, simDt * 60);
        b.vz *= Math.pow(0.86, simDt * 60);
        b.rig.sync(b, this.realTime);
        if (b.respawnTimer <= 0) {
          b.alive = true;
          const clear = this.world.collision.findNearestClearPosition(
            b.spawnX,
            this.py + 3,
            b.spawnZ,
            spec.radius,
            spec.height,
          );
          b.x = clear.x;
          b.z = clear.z;
          b.y = clear.y;
          b.vx = 0;
          b.vy = 0;
          b.vz = 0;
          b.hp = b.maxHp;
          b.ghostHp = b.maxHp;
          b.spawnAnim = 0;
          b.aiState = 'idle';
          b.attackCooldown = 1.6;
          this.vfx.spawnRing(b.x, b.y - this.vfxBaseY + 0.12, b.z, '#e8dec9', 0.3, 2.4, 0.36, 0.2, 0.72);
        }
        continue;
      }

      if (b.spawnAnim < 1) b.spawnAnim = Math.min(1, b.spawnAnim + simDt * 2.8);
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - simDt);
      b.hurtTiltX = THREE.MathUtils.damp(b.hurtTiltX, 0, 12, simDt);
      b.hurtTiltZ = THREE.MathUtils.damp(b.hurtTiltZ, 0, 12, simDt);
      b.ghostHp = THREE.MathUtils.damp(b.ghostHp, b.hp, 4.8, simDt);

      // Elemental status durations & burn damage-over-time
      if (b.burning > 0) {
        b.burning = Math.max(0, b.burning - simDt);
        b.burnTick -= simDt;
        if (b.burnTick <= 0 && b.alive) {
          b.burnTick = 0.72;
          const burnDmg = 7;
          b.hp = Math.max(1, b.hp - burnDmg);
          this.totalDamage += burnDmg;
          this.vfx.emitBurst(b.x, b.y + 1.2, b.z, 4, ['#ff5a1f', '#ffbe3d'], {
            speedMin: 0.6,
            speedMax: 2.2,
            upMin: 2,
            upMax: 5,
            gravity: -2,
            sizeStart: 0.55,
          });
          this.emitWorldCallout(b.x, b.y + spec.height + 0.1, b.z, `${burnDmg}`, '#ff8a3d', false, false);
        }
      }
      if (b.soaked > 0) b.soaked = Math.max(0, b.soaked - simDt);
      if (b.stunned > 0) b.stunned = Math.max(0, b.stunned - simDt);

      const dxP = this.px - b.x;
      const dzP = this.pz - b.z;
      const distP = Math.hypot(dxP, dzP) || 0.01;
      const slowFactor = b.soaked > 0 ? 0.68 : 1.0;

      const botGround = this.world.collision.getSurfaceHeightAt(b.x, b.z, b.y + 1.5, spec.radius).groundY;
      // Distinct 3-archetype AI in playing state
      if (this.phase === 'playing' && b.y <= botGround + 0.12 && b.stunned <= 0) {
        const targetYaw = Math.atan2(-dxP, -dzP);
        b.yaw += shortestAngleDiff(b.yaw, targetYaw) * (1 - Math.exp(-7.5 * simDt));

        if (this.botMode === 'calm') {
          // Gentle alive drift near spawn tether so player has clean targets for combos
          const toSx = b.spawnX - b.x;
          const toSz = b.spawnZ - b.z;
          const distS = Math.hypot(toSx, toSz);
          if (distS > 1.2) {
            const returnSpd = 2.6 * slowFactor;
            b.vx = THREE.MathUtils.damp(b.vx, (toSx / distS) * returnSpd, 4.5, simDt);
            b.vz = THREE.MathUtils.damp(b.vz, (toSz / distS) * returnSpd, 4.5, simDt);
          } else {
            b.vx = THREE.MathUtils.damp(b.vx, 0, 7.5, simDt);
            b.vz = THREE.MathUtils.damp(b.vz, 0, 7.5, simDt);
          }
          b.aiState = distS > 1.5 ? 'move' : 'idle';
        } else {
          // Active Sparring Mode: 3 distinct policies (Flanker Striker, Front-Marching Bulwark, Kiting Skirmisher)
          b.attackCooldown = Math.max(0, b.attackCooldown - simDt);

          if (b.aiState === 'windup') {
            b.vx = THREE.MathUtils.damp(b.vx, 0, 10, simDt);
            b.vz = THREE.MathUtils.damp(b.vz, 0, 10, simDt);
            b.aiTimer -= simDt;
            if (b.aiTimer <= 0) {
              b.aiState = 'attack';
              b.aiTimer = 0.28;
              b.hitDoneThisAttack = false;
              if (b.archetype === 'striker') {
                b.vx = (dxP / distP) * 14.5;
                b.vz = (dzP / distP) * 14.5;
              } else if (b.archetype === 'skirmisher') {
                this.vfx.spawnBotOrb(b.x, b.y - this.vfxBaseY + 1.45, b.z, dxP / distP, dzP / distP, spec.attackDamage);
                b.hitDoneThisAttack = true;
              } else {
                this.vfx.spawnRing(b.x, b.y - this.vfxBaseY + 0.14, b.z, '#ff6b4a', 0.6, 4.6, 0.36, 0.24, 0.9);
              }
            }
          } else if (b.aiState === 'attack') {
            b.aiTimer -= simDt;
            if (!b.hitDoneThisAttack) {
              const reach = b.archetype === 'bulwark' ? 4.3 : 2.35;
              if (distP <= reach && Math.abs(this.py - b.y) < 1.8) {
                b.hitDoneThisAttack = true;
                this.damagePlayer(spec.attackDamage, dxP, dzP);
              }
            }
            if (b.aiTimer <= 0) {
              b.aiState = 'recover';
              b.aiTimer = 0.55;
              b.attackCooldown = spec.attackCooldown;
              if (b.hasToken) {
                b.hasToken = false;
                activeTokens = Math.max(0, activeTokens - 1);
              }
            }
          } else if (b.aiState === 'recover') {
            b.vx = THREE.MathUtils.damp(b.vx, 0, 8, simDt);
            b.vz = THREE.MathUtils.damp(b.vz, 0, 8, simDt);
            b.aiTimer -= simDt;
            if (b.aiTimer <= 0) b.aiState = 'move';
          } else {
            const nx = dxP / distP;
            const nz = dzP / distP;
            const tx = -nz * b.strafeDir;
            const tz = nx * b.strafeDir;
            const spd = spec.moveSpeed * slowFactor;

            let wantVx = 0;
            let wantVz = 0;
            if (b.archetype === 'skirmisher') {
              // Ranged kiter keeps ideal distance while orbiting sideways
              const radial = distP < spec.preferredRange - 3 ? -0.85 : distP > spec.preferredRange + 3 ? 0.85 : 0;
              wantVx = (nx * radial + tx * 0.82) * spd;
              wantVz = (nz * radial + tz * 0.82) * spd;
            } else if (b.archetype === 'bulwark') {
              // Heavy armored march directly forward
              if (distP > spec.preferredRange) {
                wantVx = nx * spd;
                wantVz = nz * spd;
              }
            } else {
              // Agile Striker weaves & flanks laterally while closing
              const approach = distP > spec.preferredRange ? 0.88 : 0.1;
              wantVx = (nx * approach + tx * 0.65) * spd;
              wantVz = (nz * approach + tz * 0.65) * spd;
            }
            b.vx = THREE.MathUtils.damp(b.vx, wantVx, 6.2, simDt);
            b.vz = THREE.MathUtils.damp(b.vz, wantVz, 6.2, simDt);
            b.aiState = Math.hypot(wantVx, wantVz) > 0.4 ? 'move' : 'idle';

            const inAttackRange =
              b.archetype === 'skirmisher' ? distP <= 20 && distP >= 5.5 : distP <= spec.preferredRange + 0.9;
            if (this.graceSparTimer <= 0 && inAttackRange && b.attackCooldown <= 0 && tryAcquireAttackToken(activeTokens)) {
              b.hasToken = true;
              activeTokens++;
              b.aiState = 'windup';
              b.aiTimer = spec.windupDuration;
              b.strafeDir = -b.strafeDir;
              this.audio.playBotTelegraph();
            }
          }
        }
      } else {
        const drag = b.y > botGround + 0.12 ? 0.985 : 0.86;
        const dStep = Math.pow(drag, simDt * 60);
        b.vx *= dStep;
        b.vz *= dStep;
      }

      const botGrounded = b.y <= botGround + 0.1 && b.vy <= 0.1;
      if (!botGrounded || b.vy > 0) {
        b.vy -= 26 * simDt;
      }
      const prevBotVy = b.vy;
      const botRes = this.world.collision.resolveActorMove({
        x: b.x,
        y: b.y,
        z: b.z,
        vx: b.vx,
        vy: b.vy,
        vz: b.vz,
        dt: simDt,
        radius: spec.radius,
        height: spec.height,
        stepHeight: 0.62,
        grounded: botGrounded,
        soaring: false,
        isSwimming: b.y < SEA_LEVEL - 1.2,
        maxArenaRadius: WORLD_PLAY_RADIUS - 6,
      });
      b.x = botRes.x;
      b.y = botRes.y;
      b.z = botRes.z;
      b.vx = botRes.vx;
      b.vy = botRes.vy;
      b.vz = botRes.vz;
      if (!botRes.grounded) {
        b.tumbleX += simDt * 5.8;
        b.tumbleZ += simDt * 4.2 * b.strafeDir;
      } else {
        if (!botGrounded && Math.abs(prevBotVy) > 12) {
          b.vy = Math.abs(prevBotVy) * 0.26;
          this.vfx.spawnRing(b.x, botRes.groundY - this.vfxBaseY + 0.12, b.z, '#e8dec9', 0.4, 2.4, 0.28, 0.18, 0.65);
        }
        b.tumbleX = 0;
        b.tumbleZ = 0;
      }
      if (botRes.hitWall && b.aiState === 'move') {
        b.vx += -botRes.hitNormalZ * b.strafeDir * 5.0 * simDt;
        b.vz += botRes.hitNormalX * b.strafeDir * 5.0 * simDt;
      }

      // Soft separation between bots so crowds stay crisp & readable
      for (let j = i + 1; j < this.bots.length; j++) {
        const other = this.bots[j];
        if (!other.alive) continue;
        const sx = b.x - other.x;
        const sz = b.z - other.z;
        const sd = Math.hypot(sx, sz) || 0.001;
        const minSep = spec.radius + BOT_ARCHETYPES[other.archetype].radius + 0.35;
        if (sd < minSep) {
          const push = (minSep - sd) * 0.5;
          b.x += (sx / sd) * push;
          b.z += (sz / sd) * push;
          other.x -= (sx / sd) * push;
          other.z -= (sz / sd) * push;
        }
      }

      const clamped = clampToArena(b.x, b.z, WORLD_PLAY_RADIUS - 4);
      b.x = clamped.x;
      b.z = clamped.z;
      b.stridePhase += Math.hypot(b.vx, b.vz) * simDt * 2.1;
      b.rig.sync(b, this.realTime);
    }
  }

  private updateExploration(realDt: number): void {
    if (this.timeFlowing) {
      this.timeOfDay = (this.timeOfDay + realDt * 0.12) % 24;
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= realDt;
      if (this.bannerTimer <= 0) {
        this.banner = null;
      }
    }
    if (this.phase !== 'playing') return;

    const nextRegion = getDominantRegion(this.px, this.pz, this.py);
    if (nextRegion !== this.regionId) {
      this.regionId = nextRegion;
      const reg = REGIONS[nextRegion];
      if (!this.weatherManualOverride) {
        this.weather = reg.defaultWeather;
      }
      this.showBanner(reg.name, reg.tagline, reg.accentHex, 'region', 3.4);
    }

    let discoveredNew = false;
    for (let i = 0; i < LANDMARKS.length; i++) {
      const lm = LANDMARKS[i];
      if (this.discoveredIds.has(lm.id)) continue;
      const d = Math.hypot(this.px - lm.x, (this.py - lm.y) * 0.65, this.pz - lm.z);
      if (d <= lm.discoverRadius) {
        this.discoveredIds.add(lm.id);
        discoveredNew = true;
        const reg = REGIONS[lm.region];
        this.showBanner(lm.name, `Discovered · ${reg.shortName}`, reg.accentHex, 'landmark', 3.2);
        this.vfx.spawnRing(this.px, this.py - this.vfxBaseY + 0.25, this.pz, reg.accentHex, 0.5, 4.8, 0.55, 0.22, 0.9);
        this.audio.playLookToggle();
        break;
      }
    }
    if (discoveredNew) {
      this.saveDiscoveries();
      this.emitHud();
    }
  }

  private computeCompass(): {
    pins: CompassPin[];
    nearest: { name: string; distance: number; region: RegionId } | null;
  } {
    const fovHalf = (66 * Math.PI) / 180;
    const pins: CompassPin[] = [];
    let nearest: { name: string; distance: number; region: RegionId } | null = null;
    let bestNearestDist = Infinity;

    for (let i = 0; i < LANDMARKS.length; i++) {
      const lm = LANDMARKS[i];
      const dx = lm.x - this.px;
      const dz = lm.z - this.pz;
      const dist = Math.hypot(dx, dz);
      if (dist < bestNearestDist) {
        bestNearestDist = dist;
        nearest = { name: lm.name, distance: Math.round(dist), region: lm.region };
      }
      if (dist < 10 || (dist > 260 && !lm.isFastTravel)) continue;
      const targetYaw = Math.atan2(-dx, -dz);
      const rel = -shortestAngleDiff(this.camYaw, targetYaw);
      if (Math.abs(rel) > fovHalf) continue;
      pins.push({
        id: lm.id,
        name: lm.name,
        category: lm.category,
        offsetNorm: rel / fovHalf,
        distance: Math.round(dist),
        color: REGIONS[lm.region].accentHex,
        discovered: this.discoveredIds.has(lm.id),
        isRegion: lm.isFastTravel,
      });
    }
    pins.sort((a, b) => a.distance - b.distance);
    const sliced = pins.slice(0, 6);
    if (this.rpg.mode === 'story') {
      const step = this.rpg.getCurrentStep();
      if (step) {
        const dx = step.x - this.px;
        const dz = step.z - this.pz;
        const dist = Math.hypot(dx, dz);
        const targetYaw = Math.atan2(-dx, -dz);
        const rel = -shortestAngleDiff(this.camYaw, targetYaw);
        sliced.unshift({
          id: 'rpg_objective',
          name: step.objective,
          category: 'quest',
          offsetNorm: THREE.MathUtils.clamp(rel / fovHalf, -1, 1),
          distance: Math.round(dist),
          color: '#ffd166',
          discovered: true,
          isRegion: true,
        });
      }
    }
    return { pins: sliced, nearest };
  }

  private updateCamera(realDt: number): void {
    this.trauma = Math.max(0, this.trauma - realDt * 1.45);
    this.fovKick = THREE.MathUtils.damp(this.fovKick, 0, 8.5, realDt);
    const targetFov = (this.phase === 'title' ? 54 : this.soaring ? 57 : 50) + this.fovKick;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.phase === 'title') {
      // Elevated royal panorama framing Eldoria's full blue spires, bridge, hero right-center & snow-capped northern peaks
      const parX = (this.pointerX - 0.5) * 1.4;
      const parY = (this.pointerY - 0.5) * 0.55;
      const orbit = Math.sin(this.realTime * 0.24) * 1.1;
      _vecA.set(-12.2 + orbit + parX, this.py + 9.4 - parY, this.pz + 18.5);
      _vecB.set(1.5, this.py + 10.8, this.pz - 74);
      const k = 1 - Math.exp(-3.8 * realDt);
      this.camPos.lerp(_vecA, k);
      this.camLook.lerp(_vecB, k);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    // Position soft 3-point key and cool rim fill lights around the player facing axis (-Z local)
    const fwdX = -Math.sin(this.pyaw);
    const fwdZ = -Math.cos(this.pyaw);
    const rightX = Math.cos(this.pyaw);
    const rightZ = -Math.sin(this.pyaw);
    this.heroKeyLight.position.set(
      this.px + fwdX * 2.8 + rightX * 1.9,
      this.py + 2.45,
      this.pz + fwdZ * 2.8 + rightZ * 1.9,
    );
    this.heroRimLight.position.set(
      this.px - fwdX * 2.4 - rightX * 2.1,
      this.py + 2.65,
      this.pz - fwdZ * 2.4 - rightZ * 2.1,
    );

    if (this.urlCloseup && this.phase === 'playing') {
      const isFace = this.urlCloseup === 'face';
      const dist = isFace ? 0.92 : 2.35;
      const side = isFace ? 0.24 : 0.72;
      const camY = this.py + (isFace ? 1.82 : 1.56);
      const lookY = this.py + (isFace ? 1.78 : 1.38);
      this.camera.fov = isFace ? 34 : 40;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(
        this.px + fwdX * dist + rightX * side,
        camY,
        this.pz + fwdZ * dist + rightZ * side,
      );
      this.camera.lookAt(this.px, lookY, this.pz);
      return;
    }

    const activeDist = this.camDist + (this.soaring ? 4.8 : 0);
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const horizDist = Math.cos(this.camPitch) * activeDist;
    const vertDist = Math.sin(this.camPitch) * activeDist;

    const desiredX = this.px + sinY * horizDist;
    const desiredZ = this.pz + cosY * horizDist;
    const rawY = this.py + 2.0 + vertDist;
    const clampedCam = this.world.collision.clampCameraPosition(
      this.px,
      this.py + 1.55,
      this.pz,
      desiredX,
      rawY,
      desiredZ,
    );
    _vecA.set(clampedCam.x, clampedCam.y, clampedCam.z);
    _vecB.set(this.px - sinY * 5.4, this.py + 1.85, this.pz - cosY * 5.4);

    const k = 1 - Math.exp(-10.5 * realDt);
    this.camPos.lerp(_vecA, k);
    this.camLook.lerp(_vecB, k);

    const shake = this.trauma * this.trauma;
    const sx = (Math.sin(this.realTime * 57) * 0.42 + Math.cos(this.realTime * 91) * 0.25) * shake;
    const sy = (Math.cos(this.realTime * 63) * 0.36) * shake;
    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook.x + sx * 0.35, this.camLook.y + sy * 0.35, this.camLook.z);
  }

  private emitHud(): void {
    if (typeof document !== 'undefined') {
      document.body.dataset.element = this.element;
      document.body.dataset.unlockedElements = this.rpg.getEffectiveUnlockedElements().join(',');
      document.body.dataset.awakening = this.awakeningDirector?.getStage() ?? 'inactive';
    }
    const cfg = ELEMENT_CONFIGS[this.element];
    const reg = REGIONS[this.regionId];
    const { headingDeg, cardinal } = getCardinalBearing(this.camYaw);
    const compass = this.computeCompass();
    let aliveCount = 0;
    for (let i = 0; i < this.bots.length; i++) {
      if (this.bots[i].alive) aliveCount++;
    }
    this.callbacks.onHudUpdate({
      phase: this.phase,
      look: this.look,
      botMode: this.botMode,
      element: this.element,
      muted: this.audio.isMuted(),
      pointerLocked: this.pointerLocked,
      shiftLockActive: this.isShiftLookEngaged(),
      camYawDeg: Math.round((this.camYaw * 180) / Math.PI),
      camPitchDeg: Math.round((this.camPitch * 180) / Math.PI),
      headingDeg,
      cardinal,
      playerX: Math.round(this.px),
      playerY: Math.round(this.py),
      playerZ: Math.round(this.pz),
      traversalMode: this.getTraversalMode(),
      regionId: this.regionId,
      regionName: reg.name,
      regionAccent: reg.accentHex,
      timeOfDay: this.timeOfDay,
      timeLabel: formatTimeOfDay(this.timeOfDay),
      timeFlowing: this.timeFlowing,
      weather: this.weather,
      weatherLabel: WEATHER_LABELS[this.weather],
      mapOpen: this.mapOpen,
      discoveredIds: Array.from(this.discoveredIds),
      totalLandmarks: LANDMARKS.length,
      nearestLandmark: compass.nearest,
      compassPins: compass.pins,
      banner: this.banner,
      playerHp: Math.round(this.playerHp),
      playerMaxHp: this.playerMaxHp,
      playerGhostHp: Math.round(this.playerGhostHp),
      combo: this.combo,
      comboTimerRatio: this.combo > 0 ? Math.max(0, this.comboTimer / COMBO_TIMEOUT) : 0,
      comboStep: this.comboStep,
      maxCombo: this.maxCombo,
      totalDamage: Math.round(this.totalDamage),
      botKOs: this.botKOs,
      activeBots: this.rpg.mode === 'story' ? this.rpg.enemies.filter((e) => e.alive).length : aliveCount,
      reactionCount: this.reactionCount,
      lastReaction: this.lastReaction,
      cooldowns: { ...this.cooldowns },
      maxCooldowns: {
        primary: cfg.abilities.primary.cooldown,
        burst: cfg.abilities.burst.cooldown,
        ultimate: cfg.abilities.ultimate.cooldown,
        dash: cfg.abilities.dash.cooldown,
      },
      hudCollapsed: this.hudCollapsed,
      endSnapshot: this.endSnapshot,
      targetReticle: {
        visible: this.phase === 'playing' && !this.mapOpen && !this.rpg.isBlockingOverlayOpen() && this.isShiftLookEngaged(),
        x: this.canvasWidth * 0.5,
        y: this.canvasHeight * 0.5,
        locked: this.aimLocked,
      },
      openingCinematic: (() => {
        const sc = getSceneAtTime(this.openingElapsed);
        const rev = getTitleRevealProgress(this.openingElapsed);
        return {
          active: this.phase === 'opening_cinematic',
          replayingFromTitle: this.openingReplayFromTitle,
          elapsed: this.openingElapsed,
          totalDuration: TOTAL_OPENING_DURATION,
          sceneNumber: sc.sceneNumber,
          sceneTitle: this.openingLanguage === 'ar' ? sc.titleAr : sc.title,
          fadeOpacity: this.phase === 'opening_cinematic' ? computeSceneFadeOpacity(sc, this.openingElapsed) : 0,
          showTitleReveal: this.phase === 'opening_cinematic' && rev.visible,
          titleRevealProgress: rev.progress,
          subtitlesEnabled: this.openingSubtitles,
          language: this.openingLanguage,
          muted: this.audio.isMuted(),
          activeSubtitle:
            this.phase === 'opening_cinematic'
              ? getActiveSubtitleAtTime(this.openingElapsed, this.openingLanguage, this.openingSubtitles)
              : null,
        };
      })(),
      rpg: (() => {
        const rpgSnap = this.rpg.getHudSnapshot();
        if (!rpgSnap.interactPrompt && this.phase === 'playing' && !this.mapOpen && !this.rpg.isBlockingOverlayOpen()) {
          const door = this.world.collision.getNearestDoor(this.px, this.py, this.pz);
          if (door) {
            return {
              ...rpgSnap,
              interactPrompt: {
                label: `${door.isOpen ? 'Close' : 'Open'} ${door.label}`,
                sublabel: door.sublabel,
                kind: 'door' as const,
                accentHex: door.accentHex,
              },
            };
          }
        }
        return rpgSnap;
      })(),
    });
  }

  private emitBotBars(): void {
    if (this.phase !== 'playing' || this.mapOpen || this.rpg.isBlockingOverlayOpen()) {
      this.callbacks.onBotBarsUpdate([]);
      return;
    }
    if (this.rpg.mode === 'story') {
      this.callbacks.onBotBarsUpdate(this.rpg.collectEnemyBars());
      return;
    }
    const bars: BotBarOverlay[] = [];
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      if (!b.alive) continue;
      // Show overhead diegetic bar cleanly when damaged, afflicted, stunned, or aimed near
      const isNearAim = Math.hypot(b.x - this.aimWorldX, b.z - this.aimWorldZ) < 3.6;
      if (b.hp >= b.maxHp && b.burning <= 0 && b.soaked <= 0 && b.stunned <= 0 && !isNearAim) {
        continue;
      }
      const spec = BOT_ARCHETYPES[b.archetype];
      const botGround = this.world.collision.getSurfaceHeightAt(b.x, b.z, b.y + 0.5).groundY;
      _proj.set(b.x, b.y + spec.height + 0.55, b.z).project(this.camera);
      if (_proj.z < -1 || _proj.z > 1) continue;
      bars.push({
        id: b.id,
        name: b.name,
        archetype: b.archetype,
        x: (_proj.x * 0.5 + 0.5) * this.canvasWidth,
        y: (-_proj.y * 0.5 + 0.5) * this.canvasHeight,
        hp: Math.round(b.hp),
        maxHp: b.maxHp,
        ghostHp: Math.round(b.ghostHp),
        burning: b.burning > 0,
        soaked: b.soaked > 0,
        stunned: b.stunned > 0,
        airborne: b.y > botGround + 0.35,
      });
    }
    this.callbacks.onBotBarsUpdate(bars);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private readonly tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastFrameMs) / 1000;
    this.lastFrameMs = now;
    const realDt = clampSimDelta(rawDt || 0.016);

    if (this.phase === 'opening_cinematic') {
      this.realTime += realDt;
      this.openingElapsed += realDt;
      if (this.openingElapsed >= TOTAL_OPENING_DURATION) {
        this.completeOpeningCinematic();
      } else {
        const dirOut = this.openingDirector.update(this.openingElapsed, realDt, this.realTime);
        this.regionId = dirOut.scene.regionId;
        this.timeOfDay = dirOut.scene.timeOfDay;
        this.weather = dirOut.scene.weather;
        this.openingAudio.update(realDt, this.openingElapsed, dirOut.scene);

        const hp = dirOut.heroPlacement;
        this.hero.root.visible = hp.visible;
        if (hp.visible) {
          this.hero.root.position.set(hp.x, hp.y, hp.z);
          this.hero.root.rotation.y = hp.yaw;
          this.heroCinematicAnim = hp.anim;
          this.heroKeyLight.position.set(hp.x + 1.4, hp.y + 2.3, hp.z + 2.1);
          this.heroRimLight.position.set(hp.x - 1.5, hp.y + 2.4, hp.z - 1.6);
          this.hero.update(
            {
              dt: realDt,
              time: this.realTime,
              element: this.element,
              speedRatio: 0,
              localMoveX: 0,
              localMoveZ: 0,
              strideDistance: 0,
              yawVelocity: 0,
              grounded: true,
              vy: 0,
              isDashing: false,
              dashProgress: 0,
              attackSlot: null,
              attackPhase: 'idle',
              attackT: 0,
              comboStep: 0,
              switchFlourish: 0,
              hurtFlash: 0,
              isTitleShowcase: false,
              ...hp.anim,
            },
            0,
          );
        } else {
          this.heroCinematicAnim = null;
        }

        this.vfx.update(realDt, realDt);
        this.world.update(
          this.realTime,
          realDt,
          this.timeOfDay,
          this.weather,
          this.regionId,
          this.camera.position.x,
          this.camera.position.y,
          this.camera.position.z,
          this.camera.position,
        );

        this.hudEmitAccum += realDt;
        if (this.hudEmitAccum >= 0.095) {
          this.hudEmitAccum = 0;
          this.emitHud();
        }
      }
    } else if (this.phase !== 'paused') {
      this.realTime += realDt;
      let simDt = realDt;
      if (this.hitstop > 0) {
        this.hitstop = Math.max(0, this.hitstop - realDt);
        simDt = realDt * 0.04;
      }

      const awakeningBlocking = this.awakeningDirector.isBlockingMovement();
      const overlayBlocked = this.mapOpen || this.rpg.isBlockingOverlayOpen() || awakeningBlocking;
      let moveMetrics = { speedRatio: 0, localX: 0, localZ: 0 };
      if (this.isDying && this.phase === 'playing') {
        this.deathTimer += realDt;
        this.pvx *= Math.pow(0.84, realDt * 60);
        this.pvz *= Math.pow(0.84, realDt * 60);
        this.hero.root.position.set(this.px, this.py, this.pz);
        if (this.deathTimer >= 1.05) {
          this.isDying = false;
          this.endSnapshot = {
            maxCombo: this.maxCombo,
            totalDamage: Math.round(this.totalDamage),
            botKOs: this.botKOs,
            reactions: this.reactionCount,
          };
          this.phase = 'gameover';
          document.body.dataset.state = 'gameover';
          this.clearPointerInteractions();
          if (document.pointerLockElement) document.exitPointerLock?.();
          this.emitHud();
        }
      } else if (this.phase === 'playing' && !overlayBlocked) {
        this.updateAimPoint();
        moveMetrics = this.updatePlayer(simDt);
      } else {
        if (this.switchFlourish > 0) this.switchFlourish = Math.max(0, this.switchFlourish - realDt * 2.5);
        this.hero.root.position.set(this.px, this.py, this.pz);
        this.hero.root.rotation.y = this.pyaw;
      }

      if (!overlayBlocked) {
        if (this.rpg.mode === 'practice') {
          this.updateBots(simDt);
        }
      }
      this.rpg.update(simDt, realDt, this.phase === 'playing' && !this.mapOpen && !this.isDying);
      this.updateExploration(realDt);
      const awOut = this.awakeningDirector.update(realDt, this.camera, this.camPos, this.camLook);
      if (awOut.heroFacingYaw !== undefined) {
        this.pyaw = awOut.heroFacingYaw;
        this.hero.root.rotation.y = this.pyaw;
      }
      if (awOut.heroHoverOffset !== 0) {
        this.hero.root.position.y = this.py + awOut.heroHoverOffset;
      }

      this.world.setAimReticle(
        this.phase === 'playing' && !overlayBlocked && !this.isDying && !this.isShiftLookEngaged(),
        this.aimWorldX,
        this.aimWorldZ,
        this.py,
        this.aimLocked,
        this.realTime,
      );

      const yawVel = realDt > 0.001 ? shortestAngleDiff(this.prevYaw, this.pyaw) / realDt : 0;
      this.prevYaw = this.pyaw;

      let attackPhase: 'windup' | 'active' | 'recovery' | 'idle' = 'idle';
      let attackT = 0;
      if (this.activeAttack) {
        const sample = evaluateAttackPhase(
          this.attackElapsed,
          ELEMENT_CONFIGS[this.element].abilities[this.activeAttack],
        );
        attackPhase = sample.phase;
        attackT = sample.t;
        if (attackPhase === 'windup') {
          this.hero.getHandWorldPosition(this.comboStep % 2 === 0 ? 'right' : 'left', _vecB);
          this.vfx.spawnChargeMotes(_vecB.x, _vecB.y - this.vfxBaseY, _vecB.z, this.element);
        }
      }

      const heroGroundY = this.world.collision.getSurfaceHeightAt(this.px, this.pz, this.py + 1.5, PLAYER_COLLIDER_SPEC.radius).groundY;
      this.hero.update(
        {
          dt: simDt,
          time: this.realTime,
          element: this.element,
          speedRatio: moveMetrics.speedRatio,
          localMoveX: moveMetrics.localX,
          localMoveZ: moveMetrics.localZ,
          strideDistance: this.strideDistance,
          yawVelocity: yawVel,
          grounded: this.grounded && !this.soaring,
          vy: this.pvy,
          isDashing: this.dashTimer > 0 || this.soaring,
          dashProgress: this.dashTimer > 0 ? 1 - this.dashTimer / this.dashDuration : 0.45,
          attackSlot: this.activeAttack,
          attackPhase,
          attackT,
          comboStep: this.comboStep,
          switchFlourish: this.switchFlourish,
          hurtFlash: this.hurtFlash,
          isTitleShowcase: this.phase === 'title',
          isBlocking: this.isBlocking,
          isSpeaking: this.rpg.isHeroSpeaking(),
          isDead: this.isDying || this.phase === 'gameover',
          deathProgress: this.isDying ? Math.min(1, this.deathTimer / 0.92) : this.phase === 'gameover' ? 1 : 0,
          ...(awOut.heroPose ?? {}),
        },
        Math.max(0, this.py + awOut.heroHoverOffset - heroGroundY),
      );

      this.vfx.update(simDt, realDt);
      if (awakeningBlocking) {
        const fwdX = -Math.sin(this.pyaw);
        const fwdZ = -Math.cos(this.pyaw);
        const rightX = Math.cos(this.pyaw);
        const rightZ = -Math.sin(this.pyaw);
        this.heroKeyLight.position.set(this.px + fwdX * 2.8 + rightX * 1.9, this.py + 2.6, this.pz + fwdZ * 2.8 + rightZ * 1.9);
        this.heroRimLight.position.set(this.px - fwdX * 2.4 - rightX * 2.1, this.py + 2.8, this.pz - fwdZ * 2.4 - rightZ * 2.1);
      } else {
        this.updateCamera(realDt);
      }
      this.world.update(
        this.realTime,
        realDt,
        this.timeOfDay,
        this.weather,
        this.regionId,
        this.px,
        this.py,
        this.pz,
        this.camera.position,
      );

      // Throttled React HUD reconciliation (~10 Hz max)
      this.hudEmitAccum += realDt;
      if (this.hudEmitAccum >= 0.095) {
        this.hudEmitAccum = 0;
        this.emitHud();
        this.emitBotBars();
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  };

  dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onWebglLost);
    dom.removeEventListener('webglcontextrestored', this.onWebglRestored);

    for (const b of this.bots) {
      this.scene.remove(b.rig.root);
      b.rig.dispose();
    }
    this.rpg.dispose();
    this.openingDirector.dispose();
    this.openingAudio.dispose();
    this.hero.dispose();
    this.vfx.dispose();
    this.scene.remove(this.vfxRoot);
    this.world.dispose();
    this.textures.dispose();
    this.envRT.dispose();
    this.audio.dispose();
    this.renderer.dispose();
  }
}
