import * as THREE from 'three';
import type { ProceduralTexturePack } from './textures';
import { getCharacterTexturePack } from './characterTextures';
import {
  buildArticulatedGauntlet,
  buildDragonClawedLeg,
  buildRealisticHeadGroup,
  createKiteShieldGeometry,
  createLatheLimbGeometry,
  createMuscularTorsoGeometry,
  createRealisticBladeGeometry,
  createRealisticDragonAssembly,
  updateFacialExpression,
  type RealisticDragonResult,
  type RealisticHeadResult,
} from './humanoidSculpt';
import { ELEMENT_CONFIGS } from './combatMath';
import type {
  BossRigKind,
  BossSpec,
  EnemyAiState,
  EnemyArchetypeSpec,
  EnemyCategory,
  StoryCharacterId,
} from './rpgTypes';
import type { ElementType, VisualLook } from './types';

interface DualEntry {
  mesh: THREE.Mesh;
  celMat: THREE.Material;
  pbrMat: THREE.Material;
  outline?: THREE.Mesh;
}

export interface RpgEnemyEntity {
  id: number;
  kind: 'enemy' | 'boss';
  isPracticeBot: boolean;
  category: EnemyCategory;
  bossSpec?: BossSpec;
  name: string;
  level: number;
  x: number;
  y: number;
  z: number;
  groundY: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  spawnX: number;
  spawnZ: number;
  patrolAngle: number;
  lastSeenX: number;
  lastSeenZ: number;
  searchTimer: number;
  hp: number;
  maxHp: number;
  ghostHp: number;
  stagger: number;
  maxStagger: number;
  phase: number;
  alive: boolean;
  respawns: boolean;
  koTimer: number;
  respawnTimer: number;
  spawnAnim: number;
  hitFlash: number;
  hurtTiltX: number;
  hurtTiltZ: number;
  stridePhase: number;
  tumbleX: number;
  tumbleZ: number;
  burning: number;
  burnTick: number;
  soaked: number;
  stunned: number;
  aiState: EnemyAiState;
  aiTimer: number;
  alertTimer: number;
  attackCooldown: number;
  specialCooldown: number;
  dodgeCooldown: number;
  blockCooldown: number;
  strafeDir: number;
  comboRemain: number;
  hasToken: boolean;
  hitDoneThisAttack: boolean;
  pendingSpecialKind: 'nova' | 'barrage' | 'charge' | 'slam' | null;
  castingLabel: string | null;
  campId?: string;
  missionTag?: string;
  rig: RpgEnemyRig;
}

function makeDualHelpers(
  textures: ProceduralTexturePack,
  materials: THREE.Material[],
  dualEntries: DualEntry[],
) {
  const outlineMat = new THREE.MeshBasicMaterial({
    color: '#181a22',
    side: THREE.BackSide,
  });
  materials.push(outlineMat);

  const pair = (celHex: string, pbrHex: string, roughness = 0.42, metalness = 0.55) => {
    const cel = new THREE.MeshToonMaterial({ color: celHex, gradientMap: textures.toonGradient });
    const pbr = new THREE.MeshStandardMaterial({ color: pbrHex, roughness, metalness });
    materials.push(cel, pbr);
    return { cel, pbr };
  };

  const glowPair = (hex: string, intensity = 2.2) => {
    const cel = new THREE.MeshBasicMaterial({ color: hex });
    const pbr = new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: intensity,
      roughness: 0.14,
      metalness: 0.1,
    });
    materials.push(cel, pbr);
    return { cel, pbr };
  };

  const addPart = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: { cel: THREE.Material; pbr: THREE.Material },
    pos: [number, number, number] = [0, 0, 0],
    rot: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] = [1, 1, 1],
    withOutline = true,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat.cel);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.scale.set(scale[0], scale[1], scale[2]);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    let outline: THREE.Mesh | undefined;
    if (withOutline) {
      outline = new THREE.Mesh(geo, outlineMat);
      outline.scale.setScalar(1.06);
      m.add(outline);
    }
    dualEntries.push({ mesh: m, celMat: mat.cel, pbrMat: mat.pbr, outline });
    return m;
  };

  return { pair, glowPair, addPart };
}

/**
 * Articulated dual-look rig for all 6 RPG enemy archetypes AND all 12 chapter bosses
 * (including Ignaroth the winged volcanic dragon, Drakon, Shadow-Bound Lyra, and Malakor).
 */
export class RpgEnemyRig {
  readonly root = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly leftWing?: THREE.Group;
  private readonly rightWing?: THREE.Group;
  private readonly dragonParts?: RealisticDragonResult;
  private readonly tailGroup?: THREE.Group;
  private readonly crownGroup?: THREE.Group;
  private readonly crownBaseY: number = 0.34;
  private readonly headResult?: RealisticHeadResult;
  private readonly blinkOffset: number = 0;
  private readonly blockWard?: THREE.Mesh;

  private readonly contactShadow: THREE.Mesh;
  private readonly telegraphRing: THREE.Mesh;
  private readonly telegraphMat: THREE.MeshBasicMaterial;
  private readonly specialRing: THREE.Mesh;
  private readonly specialMat: THREE.MeshBasicMaterial;
  private readonly stunHalo: THREE.Mesh;
  private readonly statusAura: THREE.Mesh;
  private readonly statusAuraMat: THREE.MeshBasicMaterial;

  private readonly bodyCel: THREE.MeshToonMaterial;
  private readonly bodyPbr: THREE.MeshStandardMaterial;
  private readonly glowCel: THREE.MeshBasicMaterial;
  private readonly glowPbr: THREE.MeshStandardMaterial;
  private readonly baseCelColor: THREE.Color;
  private readonly basePbrColor: THREE.Color;
  private readonly baseGlowColor: THREE.Color;

  private readonly isDragon: boolean;
  private readonly rigScale: number;
  private readonly baseRadius: number;
  private readonly dualEntries: DualEntry[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(
    spec: EnemyArchetypeSpec,
    textures: ProceduralTexturePack,
    initialLook: VisualLook,
    bossSpec?: BossSpec,
  ) {
    const bossKind: BossRigKind | undefined = bossSpec?.rigKind;
    this.isDragon = bossKind === 'dragon';
    this.rigScale = bossSpec ? bossSpec.scale : spec.scale;
    this.baseRadius = bossSpec ? bossSpec.radius : spec.radius;
    const height = bossSpec ? bossSpec.height : spec.height;

    const { pair, glowPair, addPart } = makeDualHelpers(textures, this.materials, this.dualEntries);
    const geo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };

    // Palette overrides for iconic named bosses
    let pal = { ...spec.palette };
    if (bossKind === 'malakor') {
      pal = { celBody: '#322a48', celTrim: '#e8bd62', pbrBody: '#27213b', pbrTrim: '#deb256', glow: '#d19cff' };
    } else if (bossKind === 'drakon') {
      pal = { celBody: '#342833', celTrim: '#d13b42', pbrBody: '#281f29', pbrTrim: '#bf3037', glow: '#ff4e4e' };
    } else if (bossKind === 'shadow_lyra') {
      pal = { celBody: '#333b52', celTrim: '#c9d6ea', pbrBody: '#252c40', pbrTrim: '#b9c8df', glow: '#a86bff' };
    } else if (bossKind === 'dragon') {
      pal = { celBody: '#6e2a1f', celTrim: '#b85a2c', pbrBody: '#5c2219', pbrTrim: '#a64d24', glow: '#ff6c26' };
    } else if (bossKind === 'frost_jarl') {
      pal = { celBody: '#4d657a', celTrim: '#9ad8f5', pbrBody: '#34485a', pbrTrim: '#7ec8eb', glow: '#8de4ff' };
    } else if (bossKind === 'construct') {
      pal = { celBody: '#c9c1ae', celTrim: '#cfa24a', pbrBody: '#8a8272', pbrTrim: '#c4963f', glow: '#6be5ff' };
    } else if (bossKind === 'fortress_lord') {
      pal = { celBody: '#2d2926', celTrim: '#d19b3e', pbrBody: '#1e1b18', pbrTrim: '#bd8a31', glow: '#ffad3b' };
    } else if (bossKind === 'stalker') {
      pal = { celBody: '#22332c', celTrim: '#4de8b8', pbrBody: '#182420', pbrTrim: '#39cfa2', glow: '#5effd0' };
    } else if (bossKind === 'warden') {
      pal = { celBody: '#383d46', celTrim: '#e09a48', pbrBody: '#282c34', pbrTrim: '#cc883b', glow: '#ff9638' };
    } else if (bossKind === 'inquisitor') {
      pal = { celBody: '#2a2232', celTrim: '#6de5ff', pbrBody: '#1e1826', pbrTrim: '#57cde8', glow: '#7ceeff' };
    } else if (bossKind === 'reaver') {
      pal = { celBody: '#364659', celTrim: '#9be7ff', pbrBody: '#273545', pbrTrim: '#7cd4f0', glow: '#75f5ea' };
    } else if (bossKind === 'eclipse_twin') {
      pal = { celBody: '#28233c', celTrim: '#f2c86b', pbrBody: '#1d192e', pbrTrim: '#dfb458', glow: '#d48cff' };
    }

    const charTex = getCharacterTexturePack();
    const isMalakorBoss = bossKind === 'malakor';
    const isBeastBoss = spec.category === 'monster' || bossKind === 'stalker';

    const bodyMat = pair(pal.celBody, pal.pbrBody, this.isDragon ? 0.6 : isBeastBoss ? 0.84 : 0.38, this.isDragon ? 0.2 : isBeastBoss ? 0.06 : 0.78);
    if (isMalakorBoss) {
      bodyMat.pbr.map = charTex.engravedArmor.map;
      bodyMat.pbr.bumpMap = charTex.engravedArmor.bumpMap;
      bodyMat.pbr.bumpScale = 0.03;
      bodyMat.pbr.roughnessMap = charTex.engravedArmor.roughnessMap;
      bodyMat.pbr.color.set('#7d768f');
      bodyMat.pbr.roughness = 0.48;
      bodyMat.pbr.metalness = 0.58;
      bodyMat.pbr.side = THREE.DoubleSide;
    } else if (isBeastBoss) {
      bodyMat.pbr.map = charTex.beastHide.map;
      bodyMat.pbr.bumpMap = charTex.beastHide.bumpMap;
      bodyMat.pbr.bumpScale = 0.036;
      bodyMat.pbr.roughnessMap = charTex.beastHide.roughnessMap;
    } else if (!this.isDragon) {
      bodyMat.pbr.map = charTex.plateArmor.map;
      bodyMat.pbr.bumpMap = charTex.plateArmor.bumpMap;
      bodyMat.pbr.bumpScale = 0.022;
      bodyMat.pbr.roughnessMap = charTex.plateArmor.roughnessMap;
      bodyMat.pbr.roughness = 0.5;
      bodyMat.pbr.metalness = 0.58;
      bodyMat.pbr.side = THREE.DoubleSide;
    }

    const trimMat = pair(pal.celTrim, pal.pbrTrim, 0.32, 0.82);
    trimMat.pbr.map = charTex.plateArmor.map;
    trimMat.pbr.bumpMap = charTex.plateArmor.bumpMap;
    trimMat.pbr.bumpScale = 0.016;

    const jointMat = pair('#2c303c', '#585f6b', 0.56, 0.66);
    jointMat.pbr.map = charTex.chainmail.map;
    jointMat.pbr.bumpMap = charTex.chainmail.bumpMap;
    jointMat.pbr.bumpScale = 0.024;

    const leatherMat = pair('#3d2e24', '#4d3a2e', 0.78, 0.08);
    leatherMat.pbr.map = charTex.leather.map;
    leatherMat.pbr.bumpMap = charTex.leather.bumpMap;
    leatherMat.pbr.bumpScale = 0.022;

    const clothMat = pair(pal.celTrim, pal.pbrTrim, 0.88, 0.04);
    clothMat.pbr.map = charTex.wovenCloth.map;
    clothMat.pbr.bumpMap = charTex.wovenCloth.bumpMap;
    clothMat.pbr.bumpScale = 0.018;

    const steelMat = pair('#cfd6e0', '#b8c2d0', 0.24, 0.9);
    steelMat.pbr.map = charTex.plateArmor.map;
    steelMat.pbr.bumpMap = charTex.plateArmor.bumpMap;
    steelMat.pbr.bumpScale = 0.014;

    const glowMat = glowPair(pal.glow, bossSpec ? 2.1 : 1.7);

    this.bodyCel = bodyMat.cel;
    this.bodyPbr = bodyMat.pbr;
    this.glowCel = glowMat.cel;
    this.glowPbr = glowMat.pbr;
    this.baseCelColor = bodyMat.cel.color.clone();
    this.basePbrColor = bodyMat.pbr.color.clone();
    this.baseGlowColor = new THREE.Color(pal.glow);

    // Contact shadow anchored to terrain height in sync()
    const shMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: bossSpec ? 0.56 : 0.44,
      depthWrite: false,
    });
    this.materials.push(shMat);
    const shGeo = geo(new THREE.CircleGeometry(this.baseRadius * 1.32, 22));
    shGeo.rotateX(-Math.PI / 2);
    this.contactShadow = new THREE.Mesh(shGeo, shMat);
    this.root.add(this.contactShadow);

    // Standard attack telegraph ring
    const teleGeo = geo(new THREE.RingGeometry(this.baseRadius * 1.05, this.baseRadius * 1.52, 28));
    teleGeo.rotateX(-Math.PI / 2);
    this.telegraphMat = new THREE.MeshBasicMaterial({
      color: '#ff4232',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.materials.push(this.telegraphMat);
    this.telegraphRing = new THREE.Mesh(teleGeo, this.telegraphMat);
    this.telegraphRing.visible = false;
    this.root.add(this.telegraphRing);

    // Large expanding AoE special telegraph ring for bosses/monsters
    const spGeo = geo(new THREE.RingGeometry(0.76, 1.0, 36));
    spGeo.rotateX(-Math.PI / 2);
    this.specialMat = new THREE.MeshBasicMaterial({
      color: bossSpec?.accentHex ?? '#ff4e2a',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.materials.push(this.specialMat);
    this.specialRing = new THREE.Mesh(spGeo, this.specialMat);
    this.specialRing.visible = false;
    this.root.add(this.specialRing);

    this.root.add(this.bodyPivot);

    if (this.isDragon) {
      // Sculpted colossal winged volcanic wyrm: Ignaroth, the Ashen Wyrm
      this.bodyPivot.position.y = 1.65 * this.rigScale;
      this.bodyPivot.scale.setScalar(this.rigScale);
      this.bodyPivot.add(this.torso);

      const dragon = createRealisticDragonAssembly(
        this.torso,
        charTex,
        bossSpec?.accentHex ?? '#ff5b1c',
        this.geometries,
        this.materials,
      );
      this.dragonParts = dragon;
      this.leftWing = dragon.leftWing;
      this.rightWing = dragon.rightWing;
      this.tailGroup = dragon.tailSegments[0];

      // 4 muscular clawed reptilian limbs
      this.leftLeg.position.set(-0.56, -0.18, 0.64);
      this.rightLeg.position.set(0.56, -0.18, 0.64);
      this.leftArm.position.set(-0.62, -0.16, -0.64);
      this.rightArm.position.set(0.62, -0.16, -0.64);
      this.bodyPivot.add(this.leftLeg, this.rightLeg, this.leftArm, this.rightArm);
      buildDragonClawedLeg(this.leftLeg, charTex, false, this.geometries, this.materials);
      buildDragonClawedLeg(this.rightLeg, charTex, false, this.geometries, this.materials);
      buildDragonClawedLeg(this.leftArm, charTex, true, this.geometries, this.materials);
      buildDragonClawedLeg(this.rightArm, charTex, true, this.geometries, this.materials);
    } else if (isBeastBoss) {
      // Sculpted hunched muscular dark-fantasy dire-beast with fanged reptilian/lupine jaw, claws, dorsal ridge & tail
      this.bodyPivot.position.y = 0.96 * this.rigScale;
      this.bodyPivot.scale.setScalar(this.rigScale);
      this.bodyPivot.add(this.torso);

      const beastTorsoGeo = geo(createMuscularTorsoGeometry('heavy_male', 0.78, 16, 10));
      beastTorsoGeo.scale(1.18, 1.0, 1.12);
      addPart(this.torso, beastTorsoGeo, bodyMat, [0, 0.34, -0.04], [0.36, 0, 0]);

      // Dorsal bone ridge spikes + bioluminescent briar spore-spines for Thornmaw Stalker
      const spGeo = geo(new THREE.ConeGeometry(0.065, 0.28, 5));
      for (let i = 0; i < 4; i++) {
        addPart(this.torso, spGeo, bossKind === 'stalker' && i % 2 === 1 ? glowMat : trimMat, [0, 0.64 - i * 0.12, -0.02 + i * 0.14], [-0.52, 0, 0], [1, 1, 1], false);
      }
      if (bossKind === 'stalker') {
        const briarGeo = geo(new THREE.ConeGeometry(0.055, 0.42, 5));
        for (const s of [-1, 1]) {
          addPart(this.torso, briarGeo, trimMat, [s * 0.42, 0.62, 0.04], [-0.36, 0, -s * 0.56]);
          addPart(this.torso, geo(new THREE.OctahedronGeometry(0.095, 0)), glowMat, [s * 0.36, 0.54, 0.16], [0, 0, 0], [1, 1, 1], false);
        }
      }

      // Snouted fanged predator head
      this.head.position.set(0, 0.72, -0.34);
      this.torso.add(this.head);
      const skullGeo = geo(new THREE.SphereGeometry(0.24, 14, 10));
      skullGeo.scale(0.96, 0.84, 1.24);
      addPart(this.head, skullGeo, bodyMat);
      const snoutGeo = geo(createLatheLimbGeometry([[0, 0.08], [0.5, 0.14], [1, 0.19]], 0.38, 10));
      snoutGeo.rotateX(Math.PI / 2);
      snoutGeo.scale(1.05, 0.68, 1.0);
      addPart(this.head, snoutGeo, bodyMat, [0, -0.04, -0.32]);

      const beastEyeMat = new THREE.MeshPhysicalMaterial({
        map: charTex.eyes[bossKind === 'stalker' ? 'void_slit' : 'magma_slit'],
        roughness: 0.06,
        clearcoat: 1,
        emissive: new THREE.Color(pal.glow),
        emissiveIntensity: 1.2,
      });
      this.materials.push(beastEyeMat);
      const bEyeGeo = geo(new THREE.SphereGeometry(0.046, 10, 8, Math.PI / 2, Math.PI * 2));
      for (const s of [-1, 1]) {
        const em = new THREE.Mesh(bEyeGeo, beastEyeMat);
        em.position.set(s * 0.13, 0.06, -0.22);
        em.rotation.y = s * 0.35;
        this.head.add(em);
        addPart(this.head, geo(new THREE.ConeGeometry(0.052, 0.34, 5)), trimMat, [s * 0.16, 0.18, 0.06], [-0.62, 0, -s * 0.48]);
      }

      const toothGeo = geo(new THREE.ConeGeometry(0.018, 0.09, 4));
      const toothMat = new THREE.MeshStandardMaterial({ color: '#ddd2be', roughness: 0.36 });
      this.materials.push(toothMat);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const t = new THREE.Mesh(toothGeo, toothMat);
          t.position.set(s * (0.08 + i * 0.014), -0.14, -0.44 + i * 0.09);
          t.rotation.x = Math.PI;
          this.head.add(t);
        }
      }

      // Whip tail
      this.tailGroup = new THREE.Group();
      this.tailGroup.position.set(0, 0.08, 0.24);
      this.torso.add(this.tailGroup);
      const tGeo = geo(createLatheLimbGeometry([[0, 0.025], [0.5, 0.08], [1, 0.13]], 0.95, 8));
      tGeo.rotateX(Math.PI * 0.56);
      addPart(this.tailGroup, tGeo, bodyMat, [0, -0.08, 0.44]);

      // Heavy muscular clawed arms
      const bArmGeo = geo(createLatheLimbGeometry([[0, 0.085], [0.45, 0.12], [0.85, 0.155], [1, 0.13]], 0.78, 12));
      const clawGeo = geo(new THREE.ConeGeometry(0.028, 0.32, 5));
      for (const s of [-1, 1]) {
        const arm = s < 0 ? this.leftArm : this.rightArm;
        arm.position.set(s * 0.46, 0.56, -0.06);
        this.torso.add(arm);
        addPart(arm, bArmGeo, bodyMat, [0, -0.34, 0]);
        for (const c of [-0.055, 0, 0.055]) {
          addPart(arm, clawGeo, trimMat, [c, -0.78, -0.08], [-0.9, 0, 0], [1, 1, 1], false);
        }
      }

      // Digitigrade haunch legs
      const bLegGeo = geo(createLatheLimbGeometry([[0, 0.078], [0.5, 0.125], [1, 0.155]], 0.82, 12));
      for (const s of [-1, 1]) {
        const leg = s < 0 ? this.leftLeg : this.rightLeg;
        leg.position.set(s * 0.22, -0.04, 0.04);
        this.bodyPivot.add(leg);
        addPart(leg, bLegGeo, bodyMat, [0, -0.4, 0]);
      }
    } else {
      const cat = spec.category;
      const isHeavy =
        cat === 'dark_knight' ||
        cat === 'elite_guard' ||
        bossKind === 'malakor' ||
        bossKind === 'drakon' ||
        bossKind === 'fortress_lord' ||
        bossKind === 'frost_jarl' ||
        bossKind === 'warden';
      const isShadowLyra = bossKind === 'shadow_lyra';
      const isSlim = isShadowLyra || cat === 'assassin' || cat === 'archer';

      this.bodyPivot.position.y = 0.96 * this.rigScale;
      this.bodyPivot.scale.setScalar(this.rigScale);
      this.bodyPivot.add(this.torso);

      // Anatomically sculpted cuirass torso
      const pelvisGeo = geo(createLatheLimbGeometry([[0, 0.155], [0.5, 0.188], [1, 0.172]], 0.22, 14));
      pelvisGeo.scale(isHeavy ? 1.18 : 1.0, 1, 0.8);
      addPart(this.torso, pelvisGeo, leatherMat, [0, -0.01, 0]);
      const beltGeo = geo(new THREE.TorusGeometry(isHeavy ? 0.225 : 0.186, 0.032, 8, 18));
      beltGeo.rotateX(Math.PI / 2);
      beltGeo.scale(1.04, 1, 0.78);
      addPart(this.torso, beltGeo, leatherMat, [0, 0.075, 0]);

      const buildType =
        bossKind === 'malakor'
          ? 'towering_king'
          : isShadowLyra
            ? 'athletic_female'
            : isHeavy
              ? 'heavy_male'
              : 'athletic_male';
      const torsoGeo = geo(createMuscularTorsoGeometry(buildType, isHeavy ? 0.62 : 0.56, 18, 12));
      if (isSlim && !isShadowLyra) torsoGeo.scale(0.9, 1, 0.92);
      addPart(this.torso, torsoGeo, bodyMat, [0, 0.34, 0]);

      // Sculpted steel gorget collar (higher imperial collar for Malakor matching portrait!)
      const gorgetGeo = geo(
        createLatheLimbGeometry(
          bossKind === 'malakor'
            ? [[0, 0.19], [0.5, 0.16], [1, 0.175]]
            : [[0, 0.175], [0.5, 0.135], [1, 0.12]],
          bossKind === 'malakor' ? 0.2 : 0.12,
          18,
        ),
      );
      gorgetGeo.scale(1.12, 1, 0.94);
      addPart(this.torso, gorgetGeo, bossKind === 'malakor' ? bodyMat : trimMat, [0, isHeavy ? 0.64 : 0.59, 0.01], [0.06, 0, 0]);

      // Draped woven cloth war-cloak
      if (
        cat === 'archer' ||
        cat === 'elite_guard' ||
        cat === 'assassin' ||
        bossKind === 'drakon' ||
        bossKind === 'malakor' ||
        bossKind === 'shadow_lyra' ||
        bossKind === 'inquisitor' ||
        bossKind === 'frost_jarl'
      ) {
        const cloakW = isHeavy ? 0.64 : 0.48;
        const cloakGeo = geo(createLatheLimbGeometry([[0, cloakW * 0.7], [0.5, cloakW * 0.56], [1, cloakW * 0.44]], 1.24, 12));
        cloakGeo.scale(1.0, 1.0, 0.14);
        addPart(this.torso, cloakGeo, clothMat, [0, 0.04, isHeavy ? 0.22 : 0.18], [0.14, 0, 0]);
      }

      // Sculpted head / exposed photorealistic character face or realistic forged war helm
      this.head.position.set(0, isHeavy ? 0.85 : 0.78, -0.01);
      this.torso.add(this.head);

      if (bossKind === 'malakor') {
        const rh = buildRealisticHeadGroup({
          archetype: 'gaunt_king',
          faceVariant: 'malakor',
          eyeTone: 'pale_violet',
          hair: { style: 'malakor_monarch', hairHex: '#6e6c70' },
          radius: 0.185,
          textures: charTex,
          geometries: this.geometries,
          materials: this.materials,
          emissiveEyeHex: '#a36cff',
          blinkOffset: 1.4,
        });
        this.head.add(rh.group);
        this.headResult = rh;
        this.blinkOffset = rh.blinkOffset;
        this.crownGroup = rh.crownGroup;
        this.crownBaseY = 0.185 * 1.48;
      } else if (bossKind === 'drakon') {
        const rh = buildRealisticHeadGroup({
          archetype: 'heavy_male',
          faceVariant: 'drakon',
          eyeTone: 'dark_fierce',
          hair: { style: 'drakon_commander', hairHex: '#46413e', beardHex: '#504b46' },
          radius: 0.182,
          textures: charTex,
          geometries: this.geometries,
          materials: this.materials,
          metalTrimMat: bodyMat.pbr,
          blinkOffset: 2.2,
        });
        this.head.add(rh.group);
        this.headResult = rh;
        this.blinkOffset = rh.blinkOffset;
      } else if (bossKind === 'shadow_lyra') {
        const rh = buildRealisticHeadGroup({
          archetype: 'female',
          faceVariant: 'shadow_lyra',
          eyeTone: 'corrupt_violet',
          hair: { style: 'silver_guardian', hairHex: '#b8c0cf' },
          radius: 0.165,
          textures: charTex,
          geometries: this.geometries,
          materials: this.materials,
          emissiveEyeHex: '#a65cff',
          blinkOffset: 3.1,
        });
        this.head.add(rh.group);
        this.headResult = rh;
        this.blinkOffset = rh.blinkOffset;
        // Corrupted shadow hex arc behind shoulders
        const hexArc = geo(new THREE.TorusGeometry(0.46, 0.025, 6, 18, Math.PI * 1.35));
        addPart(this.torso, hexArc, glowMat, [0, 0.62, 0.24], [0.15, 0, Math.PI * 0.82], [1, 1, 1], false);
      } else if (bossKind === 'frost_jarl') {
        const rh = buildRealisticHeadGroup({
          archetype: 'heavy_male',
          faceVariant: 'frost_jarl',
          eyeTone: 'ice_blue',
          hair: { style: 'jarl_braided', hairHex: '#b8c5d6', beardHex: '#c8d6e8' },
          radius: 0.178,
          textures: charTex,
          geometries: this.geometries,
          materials: this.materials,
          emissiveEyeHex: '#7be4ff',
          blinkOffset: 1.9,
        });
        this.head.add(rh.group);
        this.headResult = rh;
        this.blinkOffset = rh.blinkOffset;
        // Open horned iron helm leaving his frosted braided beard & fierce brow visible
        const domeGeo = geo(new THREE.SphereGeometry(0.184, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5));
        domeGeo.scale(0.9, 1.0, 1.04);
        addPart(this.head, domeGeo, bodyMat, [0, 0.06, 0.015], [-0.18, 0, 0]);
        const hornG = geo(new THREE.ConeGeometry(0.042, 0.34, 6));
        addPart(this.head, hornG, trimMat, [-0.15, 0.21, -0.02], [-0.28, 0, 0.68]);
        addPart(this.head, hornG, trimMat, [0.15, 0.21, -0.02], [-0.28, 0, -0.68]);
        // Thick frost-wolf fur shoulder mantle
        const furGeo = geo(new THREE.TorusGeometry(0.32, 0.105, 8, 18));
        furGeo.rotateX(Math.PI / 2);
        furGeo.scale(1.16, 1.0, 0.78);
        addPart(this.torso, furGeo, clothMat, [0, 0.62, 0.02]);
      } else if (bossKind === 'reaver') {
        const rh = buildRealisticHeadGroup({
          archetype: 'male',
          faceVariant: 'reaver',
          eyeTone: 'ice_blue',
          hair: { style: 'reaver_windswept', hairHex: '#7e90a8' },
          radius: 0.168,
          textures: charTex,
          geometries: this.geometries,
          materials: this.materials,
          emissiveEyeHex: '#63f0ff',
          blinkOffset: 2.7,
        });
        this.head.add(rh.group);
        this.headResult = rh;
        this.blinkOffset = rh.blinkOffset;
        // Winged platinum Aethelgard crest on temples & swept shoulder fins
        const wingFinGeo = geo(new THREE.BoxGeometry(0.026, 0.24, 0.12));
        for (const s of [-1, 1]) {
          addPart(this.head, wingFinGeo, trimMat, [s * 0.145, 0.12, 0.02], [-0.45, s * 0.28, -s * 0.22], [1, 1, 1], false);
          addPart(this.torso, geo(new THREE.ConeGeometry(0.06, 0.42, 4)), trimMat, [s * 0.36, 0.72, 0.18], [-0.48, 0, -s * 0.52]);
        }
      } else if (bossKind === 'inquisitor') {
        const rh = buildRealisticHeadGroup({
          archetype: 'gaunt_king',
          faceVariant: 'malakor',
          eyeTone: 'pale_violet',
          hair: { style: 'short_soldier', hairHex: '#2c2533' },
          radius: 0.162,
          textures: charTex,
          geometries: this.geometries,
          materials: this.materials,
          emissiveEyeHex: '#6be5ff',
          blinkOffset: 0.9,
        });
        this.head.add(rh.group);
        this.headResult = rh;
        this.blinkOffset = rh.blinkOffset;
        // High shadow cowl hood framing exposed gaunt inquisitor face
        const hoodGeo = geo(new THREE.SphereGeometry(0.19, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.64));
        hoodGeo.scale(0.94, 1.15, 1.16);
        addPart(this.head, hoodGeo, clothMat, [0, 0.055, 0.035], [-0.46, 0, 0]);
      } else {
        // Exposed rugged face beneath realistic sculpted steel bascinet / horned helm / archer cowl
        const rh = buildRealisticHeadGroup({
          archetype: isHeavy ? 'heavy_male' : 'male',
          faceVariant: 'soldier',
          eyeTone: 'dark_fierce',
          hair: { style: 'short_soldier', hairHex: '#2f2720' },
          radius: 0.158,
          textures: charTex,
          geometries: this.geometries,
          materials: this.materials,
          blinkOffset: Math.random() * 5,
        });
        this.head.add(rh.group);
        this.headResult = rh;
        this.blinkOffset = rh.blinkOffset;

        if (cat === 'archer' || cat === 'assassin') {
          // Draped sculpted cloth cowl hood framing eyes
          const hoodGeo = geo(new THREE.SphereGeometry(0.185, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.68));
          hoodGeo.scale(0.92, 1.12, 1.12);
          addPart(this.head, hoodGeo, clothMat, [0, 0.04, 0.025], [-0.42, 0, 0]);
          const maskGeo = geo(new THREE.CylinderGeometry(0.125, 0.115, 0.1, 12, 1, false, Math.PI * 0.6, Math.PI * 0.8));
          addPart(this.head, maskGeo, leatherMat, [0, -0.06, -0.02]);
        } else {
          // Forged medieval dome helmet with brow guard & cheekplates
          const domeGeo = geo(new THREE.SphereGeometry(0.172, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56));
          domeGeo.scale(0.88, 1.06, 1.02);
          addPart(this.head, domeGeo, bodyMat, [0, 0.045, 0.008], [-0.14, 0, 0]);
          const nasalGeo = geo(new THREE.BoxGeometry(0.028, 0.12, 0.032));
          addPart(this.head, nasalGeo, trimMat, [0, 0.015, -0.155], [0, 0, 0], [1, 1, 1], false);
          if (cat === 'dark_knight') {
            const hornG = geo(new THREE.ConeGeometry(0.038, 0.3, 6));
            addPart(this.head, hornG, trimMat, [-0.14, 0.19, -0.02], [-0.32, 0, 0.62]);
            addPart(this.head, hornG, trimMat, [0.14, 0.19, -0.02], [-0.32, 0, -0.62]);
          } else if (bossKind === 'warden') {
            // Jagged cracked iron crown spires + tattered ash surcoat
            for (let ci = 0; ci < 5; ci++) {
              const ca = (ci / 5) * Math.PI * 2;
              addPart(this.head, geo(new THREE.ConeGeometry(0.026, 0.16, 4)), trimMat, [Math.cos(ca) * 0.12, 0.19, Math.sin(ca) * 0.12], [0, 0, 0], [1, 1, 1], false);
            }
          } else if (cat === 'elite_guard' || bossKind === 'fortress_lord') {
            const crestGeo = geo(new THREE.BoxGeometry(0.042, 0.18, 0.32));
            addPart(this.head, crestGeo, clothMat, [0, 0.22, 0.04]);
          }
          if (cat === 'dark_knight' || bossKind === 'fortress_lord' || bossKind === 'warden' || bossKind === 'construct' || bossKind === 'eclipse_twin') {
            // Slitted dark faceplate with intense subtle ember glint
            const plateGeo = geo(new THREE.CylinderGeometry(0.145, 0.118, 0.16, 10));
            plateGeo.scale(0.86, 1, 0.92);
            addPart(this.head, plateGeo, bodyMat, [0, -0.03, -0.018]);
            addPart(this.head, geo(new THREE.BoxGeometry(0.16, 0.026, 0.04)), glowMat, [0, 0.018, -0.14], [0, 0, 0], [1, 1, 1], false);
          }
          if (bossKind === 'construct') {
            // Golden floating runic halo behind shoulders
            this.crownGroup = new THREE.Group();
            this.crownGroup.position.set(0, 0.54, 0.26);
            this.torso.add(this.crownGroup);
            this.crownBaseY = 0.54;
            addPart(this.crownGroup, geo(new THREE.TorusGeometry(0.42, 0.032, 6, 20)), trimMat, [0, 0, 0], [0, 0, 0], [1, 1, 1], false);
            addPart(this.crownGroup, geo(new THREE.TorusGeometry(0.28, 0.018, 6, 16)), glowMat, [0, 0, 0], [0, 0, 0], [1, 1, 1], false);
          } else if (bossKind === 'eclipse_twin') {
            // Floating obsidian astral shard halo
            this.crownGroup = new THREE.Group();
            this.crownGroup.position.set(0, 0.56, 0.24);
            this.torso.add(this.crownGroup);
            this.crownBaseY = 0.56;
            for (let si = 0; si < 6; si++) {
              const sa = (si / 6) * Math.PI * 2;
              addPart(this.crownGroup, geo(new THREE.OctahedronGeometry(0.065, 0)), glowMat, [Math.cos(sa) * 0.44, Math.sin(sa) * 0.44, 0], [0, 0, sa], [0.6, 1.6, 0.6], false);
            }
          }
        }
      }

      // Articulated anatomically tapered arms, sculpted curved pauldrons & realistic beveled weapons
      const armX = isHeavy ? 0.36 : isShadowLyra ? 0.24 : 0.285;
      const armGeo = geo(
        createLatheLimbGeometry(
          isHeavy
            ? [[0, 0.068], [0.35, 0.092], [0.75, 0.11], [1, 0.095]]
            : [[0, 0.052], [0.38, 0.068], [0.78, 0.082], [1, 0.068]],
          0.6,
          12,
        ),
      );
      const padGeo = geo(
        new THREE.SphereGeometry(isHeavy ? 0.175 : 0.125, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      );
      padGeo.scale(1.08, 0.86, 1.18);
      const gauntletPivotScale = isHeavy ? 1.18 : 0.96;

      for (const s of [-1, 1]) {
        const arm = s < 0 ? this.leftArm : this.rightArm;
        arm.position.set(s * armX, isHeavy ? 0.56 : 0.51, 0);
        this.torso.add(arm);
        addPart(arm, padGeo, isHeavy ? trimMat : bodyMat, [s * 0.02, 0.04, 0], [0, 0, -s * 0.36]);
        addPart(arm, armGeo, jointMat, [0, -0.29, 0]);
        const handWrap = new THREE.Group();
        handWrap.position.set(0, -0.57, 0);
        arm.add(handWrap);
        buildArticulatedGauntlet(
          handWrap,
          s as -1 | 1,
          gauntletPivotScale,
          (p, gPart, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], isMetal = false) => {
            addPart(p, gPart, isMetal ? trimMat : leatherMat, pos, rot, scale, false);
          },
          this.geometries,
        );
      }

      // Helper to attach beveled realistic medieval sword with crossguard & pommel
      const attachSword = (parent: THREE.Group, len: number, halfW: number, matPair: typeof steelMat, y = -0.58) => {
        const grip = geo(new THREE.CylinderGeometry(0.024, 0.026, 0.24, 8));
        grip.rotateX(Math.PI / 2);
        addPart(parent, grip, leatherMat, [0, y, 0.02], [0, 0, 0], [1, 1, 1], false);
        const guard = geo(new THREE.BoxGeometry(halfW * 6.8, 0.04, 0.06));
        addPart(parent, guard, trimMat, [0, y, -0.1], [0, 0, 0], [1, 1, 1], false);
        const pommel = geo(new THREE.OctahedronGeometry(0.042, 0));
        addPart(parent, pommel, trimMat, [0, y, 0.14], [0, 0, 0], [1, 1, 1], false);
        addPart(parent, geo(createRealisticBladeGeometry(len, halfW)), matPair, [0, y, -0.12], [0, 0, 0], [1, 1, 1], false);
      };

      if (cat === 'soldier' && !bossKind) {
        addPart(this.leftArm, geo(createKiteShieldGeometry(0.46, 0.66)), bodyMat, [-0.14, -0.38, -0.18], [0, 0.26, 0]);
        attachSword(this.rightArm, 0.94, 0.042, steelMat);
      } else if (cat === 'archer' && !bossKind) {
        addPart(this.leftArm, geo(new THREE.TorusGeometry(0.56, 0.032, 8, 18, Math.PI)), leatherMat, [0, -0.34, -0.28], [Math.PI / 2, Math.PI / 2, 0]);
        // Arrow quiver slung neatly across back
        addPart(this.torso, geo(new THREE.CylinderGeometry(0.072, 0.058, 0.62, 10)), leatherMat, [0.14, 0.36, 0.21], [0.1, 0, -0.44], [1, 1, 1], false);
      } else if (bossKind === 'inquisitor') {
        // Twin curved spectral executioner sickles
        for (const arm of [this.leftArm, this.rightArm]) {
          addPart(arm, geo(new THREE.TorusGeometry(0.28, 0.024, 6, 14, Math.PI * 1.15)), steelMat, [0, -0.58, -0.34], [Math.PI / 2, 0, 0.4]);
          addPart(arm, geo(new THREE.BoxGeometry(0.022, 0.022, 0.38)), glowMat, [0, -0.58, -0.24], [0, 0, 0], [1, 1, 1], false);
        }
      } else if (bossKind === 'reaver') {
        // Dual glowing storm glaives
        attachSword(this.leftArm, 1.15, 0.052, steelMat);
        attachSword(this.rightArm, 1.15, 0.052, steelMat);
        addPart(this.leftArm, geo(new THREE.BoxGeometry(0.022, 0.022, 0.92)), glowMat, [0, -0.58, -0.62], [0, 0, 0], [1, 1, 1], false);
        addPart(this.rightArm, geo(new THREE.BoxGeometry(0.022, 0.022, 0.92)), glowMat, [0, -0.58, -0.62], [0, 0, 0], [1, 1, 1], false);
      } else if (bossKind === 'construct') {
        // Twin-bladed sun-bronze halberd
        addPart(this.rightArm, geo(new THREE.CylinderGeometry(0.032, 0.034, 2.35, 8)), trimMat, [0, -0.42, -0.58], [Math.PI * 0.46, 0, 0]);
        addPart(this.rightArm, geo(createRealisticBladeGeometry(0.68, 0.11)), steelMat, [0, -0.18, -1.45], [0, 0, 0], [1, 1, 1], false);
        addPart(this.rightArm, geo(createRealisticBladeGeometry(0.54, 0.09)), glowMat, [0, -0.22, -1.32], [0, Math.PI / 2, 0], [1, 1, 1], false);
      } else if (bossKind === 'fortress_lord') {
        // Massive spiked obsidian-gold tower shield + double-headed basalt siege warhammer
        addPart(this.leftArm, geo(createKiteShieldGeometry(0.68, 0.98)), bodyMat, [-0.16, -0.4, -0.22], [0, 0.24, 0]);
        addPart(this.leftArm, geo(new THREE.ConeGeometry(0.06, 0.22, 4)), trimMat, [-0.18, -0.42, -0.28], [-Math.PI / 2, 0, 0], [1, 1, 1], false);
        addPart(this.rightArm, geo(new THREE.CylinderGeometry(0.034, 0.036, 1.65, 8)), leatherMat, [0, -0.52, -0.38], [Math.PI * 0.48, 0, 0]);
        addPart(this.rightArm, geo(new THREE.BoxGeometry(0.42, 0.24, 0.26)), bodyMat, [0, -0.42, -1.16]);
        addPart(this.rightArm, geo(new THREE.BoxGeometry(0.45, 0.06, 0.08)), glowMat, [0, -0.42, -1.16], [0, 0, 0], [1, 1, 1], false);
      } else if (bossKind === 'frost_jarl') {
        // Serrated glacier greatsword
        attachSword(this.rightArm, 1.68, 0.082, steelMat);
        addPart(this.rightArm, geo(new THREE.BoxGeometry(0.028, 0.028, 1.18)), glowMat, [0, -0.58, -0.78], [0, 0, 0], [1, 1, 1], false);
      } else if (bossKind === 'warden') {
        // Ash-forged greatsword & broken kite shield
        attachSword(this.rightArm, 1.72, 0.078, steelMat);
        addPart(this.leftArm, geo(createKiteShieldGeometry(0.48, 0.72)), bodyMat, [-0.14, -0.38, -0.2], [0, 0.24, 0]);
      } else if (bossKind === 'eclipse_twin') {
        // Twin prismatic eclipse blades
        attachSword(this.leftArm, 1.24, 0.048, steelMat);
        attachSword(this.rightArm, 1.38, 0.056, steelMat);
        addPart(this.leftArm, geo(new THREE.BoxGeometry(0.022, 0.022, 0.96)), glowMat, [0, -0.58, -0.66], [0, 0, 0], [1, 1, 1], false);
        addPart(this.rightArm, geo(new THREE.BoxGeometry(0.024, 0.024, 1.06)), glowMat, [0, -0.58, -0.72], [0, 0, 0], [1, 1, 1], false);
      } else if (cat === 'assassin') {
        attachSword(this.leftArm, 0.64, 0.032, steelMat);
        attachSword(this.rightArm, 0.64, 0.032, steelMat);
      } else if (cat === 'elite_guard' && !bossKind) {
        addPart(this.rightArm, geo(new THREE.CylinderGeometry(0.03, 0.032, 2.05, 8)), leatherMat, [0, -0.38, -0.58], [Math.PI * 0.44, 0, 0]);
        addPart(this.rightArm, geo(createRealisticBladeGeometry(0.56, 0.09)), steelMat, [0, -0.18, -1.32], [0, 0, 0], [1, 1, 1], false);
      } else if (bossKind === 'drakon') {
        attachSword(this.rightArm, 1.72, 0.076, steelMat);
        addPart(this.rightArm, geo(new THREE.BoxGeometry(0.025, 0.025, 1.25)), glowMat, [0, -0.58, -0.82], [0, 0, 0], [1, 1, 1], false);
      } else if (bossKind === 'malakor') {
        attachSword(this.rightArm, 1.98, 0.088, steelMat);
        addPart(this.rightArm, geo(new THREE.BoxGeometry(0.034, 0.034, 1.52)), glowMat, [0, -0.58, -0.92], [0, 0, 0], [1, 1, 1], false);
      } else {
        attachSword(this.rightArm, 1.38, 0.058, steelMat);
        if (bossKind === 'shadow_lyra') {
          addPart(this.leftArm, geo(createKiteShieldGeometry(0.46, 0.68)), bodyMat, [-0.14, -0.38, -0.2], [0, 0.24, 0]);
          addPart(this.rightArm, geo(new THREE.BoxGeometry(0.022, 0.022, 1.02)), glowMat, [0, -0.58, -0.68], [0, 0, 0], [1, 1, 1], false);
        }
      }

      // Tapered muscular armored legs & realistic boots
      const legGeo = geo(
        createLatheLimbGeometry(
          isHeavy
            ? [[0, 0.068], [0.34, 0.088], [0.68, 0.118], [1, 0.128]]
            : [[0, 0.054], [0.36, 0.074], [0.72, 0.096], [1, 0.106]],
          0.8,
          12,
        ),
      );
      const bootGeo = geo(new THREE.SphereGeometry(isHeavy ? 0.095 : 0.078, 10, 8));
      bootGeo.scale(0.88, 0.66, 1.65);
      for (const s of [-1, 1]) {
        const leg = s < 0 ? this.leftLeg : this.rightLeg;
        leg.position.set(s * (isHeavy ? 0.155 : 0.122), -0.06, 0);
        this.bodyPivot.add(leg);
        addPart(leg, legGeo, bodyMat, [0, -0.4, 0]);
        addPart(leg, bootGeo, leatherMat, [0, -0.84, -0.048]);
      }

      // Translucent shield-block barrier disc
      if (spec.canBlock || bossSpec) {
        const bwMat = new THREE.MeshBasicMaterial({
          color: '#7cd8ff',
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        this.materials.push(bwMat);
        this.blockWard = new THREE.Mesh(geo(new THREE.CircleGeometry(0.68, 6)), bwMat);
        this.blockWard.position.set(0, 0.4, -0.68);
        this.blockWard.visible = false;
        this.torso.add(this.blockWard);
      }
    }

    // Stagger / stun halo
    const stunGeo = geo(new THREE.TorusGeometry(this.baseRadius * 0.62, 0.045, 6, 18));
    stunGeo.rotateX(Math.PI / 2);
    const stunMat = new THREE.MeshBasicMaterial({ color: '#ffd966' });
    this.materials.push(stunMat);
    this.stunHalo = new THREE.Mesh(stunGeo, stunMat);
    this.stunHalo.position.y = height + 0.25;
    this.stunHalo.visible = false;
    this.root.add(this.stunHalo);

    // Status aura shimmer
    const statusGeo = geo(new THREE.CylinderGeometry(this.baseRadius * 0.9, this.baseRadius * 0.72, height * 0.78, 10, 1, true));
    this.statusAuraMat = new THREE.MeshBasicMaterial({
      color: '#ff6622',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.materials.push(this.statusAuraMat);
    this.statusAura = new THREE.Mesh(statusGeo, this.statusAuraMat);
    this.statusAura.position.y = height * 0.46;
    this.statusAura.visible = false;
    this.root.add(this.statusAura);

    this.applyLook(initialLook);
  }

  applyLook(look: VisualLook): void {
    const isCel = look === 'cel';
    for (let i = 0; i < this.dualEntries.length; i++) {
      const e = this.dualEntries[i];
      e.mesh.material = isCel ? e.celMat : e.pbrMat;
      if (e.outline) e.outline.visible = isCel;
    }
  }

  sync(
    e: RpgEnemyEntity,
    time: number,
    windupDuration: number,
    cinematicPose?: 'throne_command' | 'absorb_four' | 'recoil',
  ): void {
    const scale = this.rigScale;
    const altitude = Math.max(0, e.y - e.groundY);
    this.root.position.set(e.x, e.y, e.z);
    this.root.rotation.y = e.yaw;

    // Grounded contact shadow always pinned to real local terrain surface
    this.contactShadow.position.y = -altitude + 0.04;
    const shScale = Math.max(0.35, 1 - altitude * 0.08);
    this.contactShadow.scale.setScalar(e.alive ? shScale : shScale * Math.max(0, 1 - e.koTimer / 0.65));
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = e.alive
      ? Math.max(0.14, 0.48 - altitude * 0.05)
      : 0.16;

    if (!e.alive) {
      const dur = e.kind === 'boss' ? 1.15 : 0.55;
      const p = Math.min(1, e.koTimer / dur);
      this.bodyPivot.rotation.set(p * 1.5, p * 0.85, p * 0.35);
      this.bodyPivot.position.y = (this.isDragon ? 1.65 : 0.96) * scale * (1 - p * 0.66);
      this.bodyPivot.scale.setScalar(Math.max(0.01, (1 - p * 0.88) * scale));
      this.telegraphRing.visible = false;
      this.specialRing.visible = false;
      this.stunHalo.visible = false;
      this.statusAura.visible = false;
      if (this.blockWard) this.blockWard.visible = false;
      return;
    }

    const spawnEase = e.spawnAnim < 1 ? 1 - Math.pow(1 - e.spawnAnim, 3) : 1;
    this.bodyPivot.scale.set(
      scale * (0.72 + 0.28 * spawnEase),
      scale * spawnEase,
      scale * (0.72 + 0.28 * spawnEase),
    );

    if (this.crownGroup) {
      this.crownGroup.rotation.y = time * 0.95;
      this.crownGroup.position.y = this.crownBaseY + Math.sin(time * 2.4) * 0.025;
    }
    if (this.headResult) {
      const inAttack = e.aiState === 'windup' || e.aiState === 'special' || e.aiState === 'attack';
      const inPain = e.hitFlash > 0 || e.stunned > 0 || e.aiState === 'vulnerable';
      updateFacialExpression(this.headResult, time, {
        fierce: inAttack ? 0.95 : 0.38,
        pain: inPain ? 0.85 : 0,
      });
    }

    const speed = Math.hypot(e.vx, e.vz);
    const stride = Math.sin(e.stridePhase);
    const walkBlend = Math.min(1, speed / 4.2);

    if (this.isDragon) {
      const hover = e.aiState === 'special' ? 1.15 : 0.25 + Math.sin(time * 2.1) * 0.22;
      this.bodyPivot.position.y = (1.58 + (e.aiState === 'vulnerable' ? -0.45 : hover)) * scale;
      this.bodyPivot.rotation.set(e.aiState === 'windup' ? -0.22 : e.aiState === 'vulnerable' ? 0.28 : e.hurtTiltX * 0.35, 0, e.hurtTiltZ * 0.35);
      const flapSpeed = e.aiState === 'special' ? 7.8 : e.aiState === 'windup' ? 5.8 : 2.9;
      const amp = e.aiState === 'vulnerable' ? 0.14 : 0.46;
      const flap = Math.sin(time * flapSpeed) * amp;
      const lagFlap = Math.sin(time * flapSpeed - 0.85) * (amp * 0.72);
      if (this.leftWing) this.leftWing.rotation.z = flap + 0.16;
      if (this.rightWing) this.rightWing.rotation.z = -(flap + 0.16);
      if (this.dragonParts) {
        this.dragonParts.leftWingOuter.rotation.z = lagFlap - 0.12;
        this.dragonParts.rightWingOuter.rotation.z = -(lagFlap - 0.12);
        this.dragonParts.neckGroup.rotation.x =
          e.aiState === 'windup' ? -0.32 : e.aiState === 'attack' ? 0.34 : Math.sin(time * 1.9) * 0.08;
        this.dragonParts.neckGroup.rotation.y = Math.sin(time * 1.25) * 0.12;
        this.dragonParts.jawGroup.rotation.x =
          e.aiState === 'windup' || e.aiState === 'special'
            ? 0.62 + Math.sin(time * 12) * 0.08
            : e.aiState === 'attack'
              ? 0.75
              : 0.18 + Math.sin(time * 2.4) * 0.06;
        const glowTarget =
          e.aiState === 'windup' || e.aiState === 'special'
            ? 2.4 + Math.sin(time * 18) * 0.85
            : e.aiState === 'attack'
              ? 2.9
              : 0.62 + Math.sin(time * 2.2) * 0.14;
        for (const dm of this.dragonParts.bodyEmissiveMats) {
          dm.emissiveIntensity = glowTarget;
        }
        for (let i = 0; i < this.dragonParts.tailSegments.length; i++) {
          this.dragonParts.tailSegments[i].rotation.y = Math.sin(time * 2.6 - i * 0.85) * (0.24 + i * 0.08);
        }
        const breath = 1 + Math.sin(time * 2.2) * 0.022;
        this.torso.scale.set(breath, breath, 1);
      }
    } else if (altitude > 0.35 && e.kind !== 'boss') {
      this.bodyPivot.position.y = 0.96 * scale;
      this.bodyPivot.rotation.set(e.tumbleX, 0, e.tumbleZ);
      this.leftArm.rotation.set(2.2, 0, 0.9);
      this.rightArm.rotation.set(2.2, 0, -0.9);
    } else if (e.stunned > 0 || e.aiState === 'vulnerable') {
      const wobble = Math.sin(time * 8 + e.id) * 0.15;
      this.bodyPivot.position.y = 0.72 * scale; // kneeling vulnerable crouch!
      this.bodyPivot.rotation.set(0.32 + e.hurtTiltX, 0, wobble + e.hurtTiltZ);
      this.leftArm.rotation.set(0.4, 0, 0.65);
      this.rightArm.rotation.set(0.4, 0, -0.65);
      this.torso.rotation.set(0.18, wobble * 0.6, 0);
    } else if (e.aiState === 'block') {
      this.bodyPivot.position.y = 0.88 * scale;
      this.bodyPivot.rotation.set(0.06, 0.24, 0);
      this.torso.rotation.set(0, -0.25, 0);
      this.leftArm.rotation.set(1.38, 0.55, 0.25);
      this.rightArm.rotation.set(0.75, 0, -0.35);
    } else if (e.aiState === 'windup' || e.aiState === 'special') {
      const dur = Math.max(0.15, e.aiState === 'special' ? 1.05 : windupDuration);
      const w = Math.min(1, 1 - e.aiTimer / dur);
      this.bodyPivot.position.y = (0.96 - w * 0.2) * scale;
      this.bodyPivot.rotation.set(e.hurtTiltX * 0.5, 0, e.hurtTiltZ * 0.5);
      this.torso.rotation.set(-0.28 * w, 0, 0);
      this.leftArm.rotation.set(2.1 * w, 0, 0.65 * w);
      this.rightArm.rotation.set(2.25 * w, 0, -0.65 * w);
    } else if (e.aiState === 'attack') {
      this.bodyPivot.position.y = 0.9 * scale;
      this.bodyPivot.rotation.set(-0.34, 0, 0);
      this.torso.rotation.set(0.34, 0.42, 0);
      this.leftArm.rotation.set(1.2, 0, 0.2);
      this.rightArm.rotation.set(1.65, -0.3, -0.1);
    } else if (cinematicPose === 'throne_command') {
      const breath = Math.sin(time * 2.1);
      this.bodyPivot.position.y = (0.98 + breath * 0.025) * scale;
      this.bodyPivot.rotation.set(-0.04, 0, 0);
      this.torso.rotation.set(-0.06, Math.sin(time * 0.85) * 0.08, 0);
      this.leftArm.rotation.set(0.42, 0, 0.28);
      this.rightArm.rotation.set(1.58 + breath * 0.08, -0.18, -0.24);
      this.leftLeg.rotation.set(0.08, 0, 0.06);
      this.rightLeg.rotation.set(-0.08, 0, -0.06);
    } else if (cinematicPose === 'absorb_four') {
      const pulse = Math.sin(time * 5.2);
      this.bodyPivot.position.y = (1.14 + pulse * 0.05) * scale;
      this.bodyPivot.rotation.set(-0.18, 0, 0);
      this.torso.rotation.set(-0.24, 0, 0);
      this.head.rotation.x = -0.22;
      this.leftArm.rotation.set(2.38, -0.28, 0.72 + pulse * 0.08);
      this.rightArm.rotation.set(2.38, 0.28, -0.72 - pulse * 0.08);
      this.leftLeg.rotation.set(0.18, 0, 0.12);
      this.rightLeg.rotation.set(-0.14, 0, -0.12);
    } else if (cinematicPose === 'recoil') {
      const shake = Math.sin(time * 18) * 0.08;
      this.bodyPivot.position.y = 0.88 * scale;
      this.bodyPivot.rotation.set(-0.34, 0, shake);
      this.torso.rotation.set(-0.26, shake * 0.6, 0);
      this.leftArm.rotation.set(1.85, 0.25, 0.92);
      this.rightArm.rotation.set(1.85, -0.25, -0.92);
    } else {
      const breath = Math.sin(time * 2.5 + e.id * 1.1);
      this.bodyPivot.position.y = (0.96 + Math.abs(stride) * 0.065 * walkBlend + breath * 0.02) * scale;
      this.bodyPivot.rotation.set(-0.08 * walkBlend + e.hurtTiltX, 0, e.hurtTiltZ);
      this.torso.rotation.set(0, stride * 0.2 * walkBlend, 0);
      this.leftArm.rotation.set(-stride * 0.68 * walkBlend + 0.2, 0, 0.18);
      this.rightArm.rotation.set(stride * 0.68 * walkBlend + 0.2, 0, -0.18);
      this.leftLeg.rotation.set(stride * 0.58 * walkBlend, 0, 0.06);
      this.rightLeg.rotation.set(-stride * 0.58 * walkBlend, 0, -0.06);
    }

    if (this.blockWard) {
      this.blockWard.visible = e.aiState === 'block';
      if (this.blockWard.visible) {
        this.blockWard.rotation.z = time * 2.4;
      }
    }

    if (e.hitFlash > 0) {
      this.bodyCel.color.set('#ffffff');
      this.bodyPbr.color.set('#ffffff');
      this.bodyPbr.emissive.set('#ffffff');
      this.bodyPbr.emissiveIntensity = 1.4;
      this.glowCel.color.set('#ffffff');
      this.glowPbr.emissive.set('#ffffff');
    } else {
      this.bodyCel.color.copy(this.baseCelColor);
      this.bodyPbr.color.copy(this.basePbrColor);
      if (e.aiState === 'vulnerable') {
        this.bodyPbr.emissive.set('#f5c956');
        this.bodyPbr.emissiveIntensity = 0.35 + Math.sin(time * 14) * 0.15;
      } else if (e.burning > 0) {
        this.bodyPbr.emissive.set('#ff4d12');
        this.bodyPbr.emissiveIntensity = 0.45 + Math.sin(time * 16) * 0.2;
      } else if (e.soaked > 0) {
        this.bodyPbr.emissive.set('#18a8e8');
        this.bodyPbr.emissiveIntensity = 0.35;
      } else {
        this.bodyPbr.emissive.set('#000000');
        this.bodyPbr.emissiveIntensity = 0;
      }
      const flashTele = (e.aiState === 'windup' || e.aiState === 'special') && Math.sin(time * 26) > 0;
      this.glowCel.color.set(flashTele ? '#ff2c2c' : this.baseGlowColor);
      this.glowPbr.emissive.set(flashTele ? '#ff2424' : this.baseGlowColor);
    }

    if (e.aiState === 'windup') {
      const w = Math.min(1, 1 - e.aiTimer / Math.max(0.15, windupDuration));
      this.telegraphRing.visible = true;
      this.telegraphRing.position.y = -altitude + 0.06;
      this.telegraphRing.scale.setScalar(1.42 - w * 0.4);
      this.telegraphMat.opacity = 0.4 + w * 0.55;
    } else {
      this.telegraphRing.visible = false;
    }

    if (e.aiState === 'special') {
      const w = Math.min(1, 1 - e.aiTimer / 1.05);
      const maxRad = e.pendingSpecialKind === 'nova' ? (e.kind === 'boss' ? 11.5 : 6.2) : 6.8;
      this.specialRing.visible = true;
      this.specialRing.position.y = -altitude + 0.08;
      this.specialRing.scale.setScalar(1.5 + w * maxRad);
      this.specialMat.opacity = 0.32 + w * 0.62;
    } else {
      this.specialRing.visible = false;
    }

    this.stunHalo.visible = e.stunned > 0 || e.aiState === 'vulnerable';
    if (this.stunHalo.visible) {
      this.stunHalo.rotation.z = time * 6.5;
      this.stunHalo.scale.setScalar(0.95 + Math.sin(time * 10) * 0.12);
    }

    if (e.burning > 0 || e.soaked > 0) {
      this.statusAura.visible = true;
      this.statusAura.rotation.y = time * 4.2;
      this.statusAuraMat.color.set(e.burning > 0 ? '#ff6420' : '#2cc4ff');
      this.statusAuraMat.opacity = 0.22 + Math.sin(time * 12 + e.id) * 0.08;
    } else {
      this.statusAura.visible = false;
    }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}

/**
 * Recognizable procedural dual-look rigs for main story characters:
 * Auren (silver-haired sage with robes & radiant orb staff),
 * Lyra (silver-haired knight with ivory/cobalt armor, crimson cloak, rune-blade & shield),
 * Drakon, Malakor, and Hollowbough survivors.
 */
export class StoryNpcRig {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly headResult?: RealisticHeadResult;
  private readonly blinkOffset: number;
  private readonly floatOrb?: THREE.Object3D;
  private readonly markerRing: THREE.Mesh;
  private readonly dualEntries: DualEntry[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(
    readonly characterId: StoryCharacterId,
    textures: ProceduralTexturePack,
    initialLook: VisualLook,
  ) {
    const { pair, glowPair, addPart } = makeDualHelpers(textures, this.materials, this.dualEntries);
    const charTex = getCharacterTexturePack();
    const geo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };

    const isMalakor = characterId === 'malakor';
    const isDrakon = characterId === 'drakon';
    const isAuren = characterId === 'auren';
    const isLyra = characterId === 'lyra';
    const scale = isMalakor ? 1.55 : isDrakon ? 1.32 : isAuren ? 1.06 : isLyra ? 1.02 : 0.96;
    this.blinkOffset = isAuren ? 0.4 : isLyra ? 1.9 : isDrakon ? 3.2 : isMalakor ? 4.5 : 2.6;

    // Ground presence ring
    const ringColor = isAuren
      ? '#7aa7ff'
      : isLyra
        ? '#5eead4'
        : isDrakon
          ? '#ef4444'
          : isMalakor
            ? '#c084fc'
            : '#f5cb6c';
    const ringMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.materials.push(ringMat);
    const ringGeo = geo(new THREE.RingGeometry(0.62 * scale, 0.78 * scale, 28));
    ringGeo.rotateX(-Math.PI / 2);
    this.markerRing = new THREE.Mesh(ringGeo, ringMat);
    this.markerRing.position.y = 0.05;
    this.root.add(this.markerRing);

    this.body.scale.setScalar(scale);
    this.root.add(this.body);

    const leatherMat = pair('#3e2f26', '#4a382e', 0.78, 0.08);
    leatherMat.pbr.map = charTex.leather.map;
    leatherMat.pbr.bumpMap = charTex.leather.bumpMap;
    leatherMat.pbr.bumpScale = 0.022;

    if (isAuren) {
      const robe = pair('#22304d', '#243048', 0.88, 0.04);
      robe.pbr.map = charTex.embroideredRobe.map;
      robe.pbr.bumpMap = charTex.embroideredRobe.bumpMap;
      robe.pbr.bumpScale = 0.024;
      const trim = pair('#cfa454', '#b89248', 0.34, 0.86);
      const wood = pair('#5a402a', '#463120', 0.88, 0.04);
      wood.pbr.map = charTex.leather.map;
      wood.pbr.bumpMap = charTex.leather.bumpMap;
      wood.pbr.bumpScale = 0.032;
      const orb = glowPair('#9be3ff', 2.0);

      // Draped layered velvet-wool embroidered archmage robe
      const skirtGeo = geo(
        createLatheLimbGeometry(
          [
            [0, 0.44],
            [0.25, 0.36],
            [0.62, 0.25],
            [1.0, 0.22],
          ],
          0.98,
          20,
        ),
      );
      addPart(this.body, skirtGeo, robe, [0, 0.49, 0]);
      addPart(this.body, geo(createMuscularTorsoGeometry('elder_robe', 0.62, 18, 12)), robe, [0, 1.24, 0]);
      const mantleGeo = geo(new THREE.SphereGeometry(0.32, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.46));
      mantleGeo.scale(1.08, 0.72, 0.96);
      addPart(this.body, mantleGeo, robe, [0, 1.48, 0.01]);
      // Standing embroidered archmage collar matching Auren's portrait
      const collarGeo = geo(new THREE.CylinderGeometry(0.165, 0.145, 0.13, 18, 1, true, Math.PI * 0.25, Math.PI * 1.5));
      addPart(this.body, collarGeo, robe, [0, 1.56, 0.02]);
      const sashGeo = geo(new THREE.TorusGeometry(0.218, 0.028, 8, 20));
      sashGeo.rotateX(Math.PI / 2);
      addPart(this.body, sashGeo, trim, [0, 0.98, 0]);

      // Sculpted elderly actor head with deep wrinkles, silver-white hair & long flowing beard
      this.headGroup.position.set(0, 1.72, -0.01);
      this.body.add(this.headGroup);
      const rh = buildRealisticHeadGroup({
        archetype: 'elder',
        faceVariant: 'auren',
        eyeTone: 'ice_blue',
        hair: { style: 'elder_sage', hairHex: '#d5d2ca', beardHex: '#d9d6ce' },
        radius: 0.162,
        textures: charTex,
        geometries: this.geometries,
        materials: this.materials,
        blinkOffset: this.blinkOffset,
      });
      this.headGroup.add(rh.group);
      this.headResult = rh;

      // Draped bell-sleeves & twisting gnarled wooden archmage staff
      const sleeveGeo = geo(createLatheLimbGeometry([[0, 0.115], [0.45, 0.088], [1, 0.072]], 0.56, 12));
      this.rightArm.position.set(0.28, 1.42, 0);
      this.body.add(this.rightArm);
      addPart(this.rightArm, sleeveGeo, robe, [0, -0.26, 0]);

      const staffCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.06, -1.34, -0.18),
        new THREE.Vector3(0.08, -0.58, -0.15),
        new THREE.Vector3(0.04, 0.2, -0.21),
        new THREE.Vector3(0.09, 0.74, -0.14),
        new THREE.Vector3(0.06, 0.98, -0.18),
      ]);
      addPart(this.rightArm, geo(new THREE.TubeGeometry(staffCurve, 14, 0.028, 8, false)), wood);
      this.floatOrb = addPart(this.rightArm, geo(new THREE.OctahedronGeometry(0.11, 1)), orb, [0.06, 1.09, -0.18], [0, 0, 0], [1, 1, 1], false);

      this.leftArm.position.set(-0.28, 1.42, 0);
      this.body.add(this.leftArm);
      addPart(this.leftArm, sleeveGeo, robe, [0, -0.26, 0]);
    } else if (isLyra) {
      const armor = pair('#ced5df', '#adb8c7', 0.32, 0.84);
      armor.pbr.map = charTex.plateArmor.map;
      armor.pbr.bumpMap = charTex.plateArmor.bumpMap;
      armor.pbr.bumpScale = 0.018;
      const navyLeather = pair('#25364f', '#273952', 0.72, 0.12);
      navyLeather.pbr.map = charTex.leather.map;
      navyLeather.pbr.bumpMap = charTex.leather.bumpMap;
      navyLeather.pbr.bumpScale = 0.022;
      const gold = pair('#cfa452', '#b89248', 0.3, 0.88);
      const crimsonCape = pair('#7c2428', '#681c20', 0.88, 0.04);
      crimsonCape.pbr.map = charTex.wovenCloth.map;
      crimsonCape.pbr.bumpMap = charTex.wovenCloth.bumpMap;
      crimsonCape.pbr.bumpScale = 0.018;
      const steel = pair('#d8e0eb', '#c6d0de', 0.2, 0.92);
      steel.pbr.map = charTex.plateArmor.map;

      // Athletic female functional stitched navy leather brigandine + brushed silver-steel gorget & crimson wool cape matching portrait
      addPart(this.body, geo(createMuscularTorsoGeometry('athletic_female', 0.54, 18, 12)), navyLeather, [0, 1.18, 0]);
      const gorgetGeo = geo(createLatheLimbGeometry([[0, 0.18], [0.48, 0.125], [1, 0.1]], 0.14, 20));
      gorgetGeo.scale(1.16, 1, 0.92);
      addPart(this.body, gorgetGeo, armor, [0, 1.44, -0.005], [0.08, 0, 0]);
      // Wolf clasp brooch on shoulder holding the deep crimson wool cloak
      addPart(this.body, geo(new THREE.OctahedronGeometry(0.042, 1)), gold, [0.15, 1.44, -0.115], [0, 0, 0], [1, 1, 0.55], false);
      const tassetSkirtGeo = geo(createLatheLimbGeometry([[0, 0.29], [0.55, 0.22], [1, 0.175]], 0.36, 16));
      addPart(this.body, tassetSkirtGeo, navyLeather, [0, 0.8, 0]);
      const beltGeo = geo(new THREE.TorusGeometry(0.168, 0.026, 8, 18));
      beltGeo.rotateX(Math.PI / 2);
      addPart(this.body, beltGeo, leatherMat, [0, 0.95, 0]);
      const capeGeo = geo(createLatheLimbGeometry([[0, 0.36], [0.5, 0.29], [1, 0.22]], 1.06, 12));
      capeGeo.scale(1.0, 1.0, 0.14);
      addPart(this.body, capeGeo, crimsonCape, [0, 0.95, 0.18], [0.14, 0, 0]);

      // Sculpted photorealistic adult female knight head with swept silver-ash hair strands
      this.headGroup.position.set(0, 1.66, -0.01);
      this.body.add(this.headGroup);
      const rh = buildRealisticHeadGroup({
        archetype: 'female',
        faceVariant: 'lyra',
        eyeTone: 'steel_grey',
        hair: { style: 'silver_guardian', hairHex: '#c8cacd' },
        radius: 0.154,
        textures: charTex,
        geometries: this.geometries,
        materials: this.materials,
        blinkOffset: this.blinkOffset,
      });
      this.headGroup.add(rh.group);
      this.headResult = rh;

      // Sculpted armored arms, kite shield & tapered beveled fullered longsword
      const armGeo = geo(createLatheLimbGeometry([[0, 0.046], [0.4, 0.06], [0.8, 0.072], [1, 0.06]], 0.54, 12));
      const padGeo = geo(new THREE.SphereGeometry(0.11, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55));
      this.leftArm.position.set(-0.245, 1.38, 0);
      this.body.add(this.leftArm);
      addPart(this.leftArm, padGeo, armor, [-0.015, 0.02, 0], [0, 0, 0.38]);
      addPart(this.leftArm, armGeo, armor, [0, -0.26, 0]);
      addPart(this.leftArm, geo(createKiteShieldGeometry(0.42, 0.6)), navyLeather, [-0.12, -0.34, -0.18], [0, 0.28, 0]);

      this.rightArm.position.set(0.245, 1.38, 0);
      this.body.add(this.rightArm);
      addPart(this.rightArm, padGeo, armor, [0.015, 0.02, 0], [0, 0, -0.38]);
      addPart(this.rightArm, armGeo, armor, [0, -0.26, 0]);
      addPart(this.rightArm, geo(new THREE.BoxGeometry(0.24, 0.032, 0.045)), gold, [0, -0.5, -0.12], [0, 0, 0], [1, 1, 1], false);
      addPart(this.rightArm, geo(createRealisticBladeGeometry(1.06, 0.038)), steel, [0, -0.5, -0.14], [0, 0, 0], [1, 1, 1], false);

      const legGeo = geo(createLatheLimbGeometry([[0, 0.048], [0.38, 0.068], [0.74, 0.088], [1, 0.095]], 0.78, 12));
      const bootGeo = geo(new THREE.SphereGeometry(0.068, 10, 8));
      bootGeo.scale(0.86, 0.65, 1.65);
      this.leftLeg.position.set(-0.105, 0.79, 0);
      this.rightLeg.position.set(0.105, 0.79, 0);
      this.body.add(this.leftLeg, this.rightLeg);
      addPart(this.leftLeg, legGeo, armor, [0, -0.39, 0]);
      addPart(this.leftLeg, bootGeo, leatherMat, [0, -0.78, -0.042]);
      addPart(this.rightLeg, legGeo, armor, [0, -0.39, 0]);
      addPart(this.rightLeg, bootGeo, leatherMat, [0, -0.78, -0.042]);
    } else if (isDrakon || isMalakor) {
      const darkPlate = pair('#383446', isMalakor ? '#7e7691' : '#6c6668', 0.48, 0.58);
      darkPlate.pbr.side = THREE.DoubleSide;
      const texSet = isMalakor ? charTex.engravedArmor : charTex.plateArmor;
      darkPlate.pbr.map = texSet.map;
      darkPlate.pbr.bumpMap = texSet.bumpMap;
      darkPlate.pbr.bumpScale = 0.026;
      darkPlate.pbr.roughnessMap = texSet.roughnessMap;

      const cape = pair(isMalakor ? '#332445' : '#6e1f24', isMalakor ? '#281c36' : '#59191d', 0.88, 0.04);
      cape.pbr.map = charTex.wovenCloth.map;
      const trim = pair(isMalakor ? '#cfa44c' : '#857d7b', isMalakor ? '#b89042' : '#6e6866', 0.34, 0.86);
      const steel = pair('#b8c2d0', '#9ea8b8', 0.26, 0.9);
      steel.pbr.map = charTex.plateArmor.map;

      addPart(
        this.body,
        geo(createMuscularTorsoGeometry(isMalakor ? 'towering_king' : 'heavy_male', 0.62, 18, 12)),
        darkPlate,
        [0, 1.24, 0],
      );
      const gorgetGeo = geo(createLatheLimbGeometry([[0, 0.19], [0.5, 0.155], [1, 0.17]], isMalakor ? 0.2 : 0.12, 18));
      addPart(this.body, gorgetGeo, darkPlate, [0, 1.54, 0.01], [0.06, 0, 0]);
      const capeGeo = geo(createLatheLimbGeometry([[0, 0.48], [0.5, 0.38], [1, 0.3]], 1.24, 12));
      capeGeo.scale(1.0, 1.0, 0.14);
      addPart(this.body, capeGeo, cape, [0, 0.94, 0.22], [0.14, 0, 0]);

      this.headGroup.position.set(0, 1.76, -0.01);
      this.body.add(this.headGroup);
      const rh = buildRealisticHeadGroup({
        archetype: isMalakor ? 'gaunt_king' : 'heavy_male',
        faceVariant: isMalakor ? 'malakor' : 'drakon',
        eyeTone: isMalakor ? 'pale_violet' : 'dark_fierce',
        hair: isMalakor
          ? { style: 'malakor_monarch', hairHex: '#6e6c70' }
          : { style: 'drakon_commander', hairHex: '#46413e', beardHex: '#504b46' },
        radius: 0.175,
        textures: charTex,
        geometries: this.geometries,
        materials: this.materials,
        metalTrimMat: darkPlate.pbr,
        emissiveEyeHex: isMalakor ? '#9d68ff' : undefined,
        blinkOffset: this.blinkOffset,
      });
      this.headGroup.add(rh.group);
      this.headResult = rh;
      this.floatOrb = rh.crownGroup;

      const armGeo = geo(createLatheLimbGeometry([[0, 0.068], [0.4, 0.092], [0.8, 0.11], [1, 0.095]], 0.62, 12));
      const padGeo = geo(new THREE.SphereGeometry(0.165, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56));
      this.leftArm.position.set(-0.35, 1.46, 0);
      this.rightArm.position.set(0.35, 1.46, 0);
      this.body.add(this.leftArm, this.rightArm);
      addPart(this.leftArm, padGeo, darkPlate, [-0.02, 0.04, 0], [0, 0, 0.34]);
      addPart(this.leftArm, armGeo, darkPlate, [0, -0.28, 0]);
      addPart(this.rightArm, padGeo, darkPlate, [0.02, 0.04, 0], [0, 0, -0.34]);
      addPart(this.rightArm, armGeo, darkPlate, [0, -0.28, 0]);
      addPart(this.rightArm, geo(new THREE.BoxGeometry(0.42, 0.045, 0.06)), trim, [0, -0.58, -0.14], [0, 0, 0], [1, 1, 1], false);
      addPart(this.rightArm, geo(createRealisticBladeGeometry(isMalakor ? 1.68 : 1.45, 0.072)), steel, [0, -0.58, -0.16], [0.32, 0, 0], [1, 1, 1], false);

      const legGeo = geo(createLatheLimbGeometry([[0, 0.068], [0.4, 0.092], [0.8, 0.12], [1, 0.13]], 0.86, 12));
      const bootGeo = geo(new THREE.SphereGeometry(0.092, 10, 8));
      bootGeo.scale(0.88, 0.66, 1.65);
      this.leftLeg.position.set(-0.155, 0.88, 0);
      this.rightLeg.position.set(0.155, 0.88, 0);
      this.body.add(this.leftLeg, this.rightLeg);
      addPart(this.leftLeg, legGeo, darkPlate, [0, -0.42, 0]);
      addPart(this.leftLeg, bootGeo, leatherMat, [0, -0.84, -0.045]);
      addPart(this.rightLeg, legGeo, darkPlate, [0, -0.42, 0]);
      addPart(this.rightLeg, bootGeo, leatherMat, [0, -0.84, -0.045]);
    } else {
      // Weathered medieval villager survivor holding warm amber lantern
      const tunic = pair('#6e5e4b', '#5d4f3f', 0.9, 0.02);
      tunic.pbr.map = charTex.wovenCloth.map;
      tunic.pbr.bumpMap = charTex.wovenCloth.bumpMap;
      const scarf = pair('#9c7338', '#86622e', 0.88, 0.03);
      scarf.pbr.map = charTex.wovenCloth.map;
      const lantern = glowPair('#ffd166', 2.0);
      addPart(this.body, geo(createLatheLimbGeometry([[0, 0.28], [0.5, 0.22], [1, 0.19]], 0.72, 14)), tunic, [0, 0.42, 0]);
      addPart(this.body, geo(createMuscularTorsoGeometry('elder_robe', 0.52, 14, 10)), tunic, [0, 1.02, 0]);
      addPart(this.body, geo(new THREE.TorusGeometry(0.175, 0.046, 8, 16)), scarf, [0, 1.28, 0], [Math.PI / 2, 0, 0]);
      this.headGroup.position.set(0, 1.48, 0);
      this.body.add(this.headGroup);
      const rh = buildRealisticHeadGroup({
        archetype: 'male',
        faceVariant: 'villager',
        eyeTone: 'hazel',
        hair: { style: 'short_soldier', hairHex: '#46372a' },
        radius: 0.15,
        textures: charTex,
        geometries: this.geometries,
        materials: this.materials,
        blinkOffset: this.blinkOffset,
      });
      this.headGroup.add(rh.group);
      this.headResult = rh;
      this.floatOrb = addPart(this.body, geo(new THREE.OctahedronGeometry(0.1, 0)), lantern, [0.3, 1.06, -0.18], [0, 0, 0], [1, 1, 1], false);
    }

    this.applyLook(initialLook);
  }

  applyLook(look: VisualLook): void {
    const isCel = look === 'cel';
    for (let i = 0; i < this.dualEntries.length; i++) {
      const e = this.dualEntries[i];
      e.mesh.material = isCel ? e.celMat : e.pbrMat;
      if (e.outline) e.outline.visible = isCel;
    }
  }

  update(time: number, moveSpeed = 0, swinging = false, speaking = false): void {
    this.markerRing.rotation.z = time * 0.65;
    const pulse = 1 + Math.sin(time * 2.6) * 0.05;
    this.markerRing.scale.setScalar(pulse);
    if (this.floatOrb) {
      this.floatOrb.rotation.y = time * 1.4;
    }
    if (this.headResult) {
      updateFacialExpression(this.headResult, time, {
        speaking: speaking ? 0.92 : 0,
        fierce: swinging ? 0.72 : 0.1,
      });
    }
    // Natural calm head observation and gentle breathing
    this.headGroup.rotation.y = Math.sin(time * 0.65 + this.blinkOffset) * 0.16;
    this.headGroup.rotation.x = Math.sin(time * 0.42 + this.blinkOffset) * 0.04;
    const breath = 1 + Math.sin(time * 1.9 + this.blinkOffset) * 0.008;
    this.body.position.y = (breath - 1) * 0.5;

    const stride = Math.sin(time * 10) * Math.min(1, moveSpeed / 6);
    this.leftLeg.rotation.x = stride * 0.65;
    this.rightLeg.rotation.x = -stride * 0.65;
    const talkGest = speaking ? Math.sin(time * 4.2) * 0.25 + 0.35 : 0;
    this.leftArm.rotation.x = -stride * 0.55 + (swinging ? 0.6 : 0.12 + talkGest * 0.5);
    this.rightArm.rotation.x = swinging ? 1.85 + Math.sin(time * 28) * 0.7 : stride * 0.55 + 0.12 + talkGest;
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}

export interface WorldPropHandle {
  group: THREE.Group;
  update: (time: number, active: boolean) => void;
  dispose: () => void;
}

export function createCheckpointShrineMesh(): WorldPropHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const subBaseGeo = new THREE.CylinderGeometry(1.75, 2.0, 0.24, 8);
  const baseGeo = new THREE.CylinderGeometry(1.38, 1.62, 0.34, 8);
  const collarGeo = new THREE.CylinderGeometry(0.54, 0.62, 0.18, 8);
  const pillarGeo = new THREE.CylinderGeometry(0.29, 0.44, 2.65, 8);
  const capGeo = new THREE.CylinderGeometry(0.42, 0.31, 0.22, 8);
  const runeStripGeo = new THREE.BoxGeometry(0.09, 1.6, 0.72);
  const cornerStoneGeo = new THREE.BoxGeometry(0.24, 0.42, 0.24);
  const crystalGeo = new THREE.OctahedronGeometry(0.42, 0);
  const ringGeo = new THREE.RingGeometry(1.58, 1.96, 24);
  ringGeo.rotateX(-Math.PI / 2);
  geos.push(subBaseGeo, baseGeo, collarGeo, pillarGeo, capGeo, runeStripGeo, cornerStoneGeo, crystalGeo, ringGeo);

  const plinthMat = new THREE.MeshStandardMaterial({ color: '#454a54', roughness: 0.88, metalness: 0.12 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#7a808a', roughness: 0.78, metalness: 0.16 });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: '#7a623c', roughness: 0.42, metalness: 0.68 });
  const runeMat = new THREE.MeshStandardMaterial({
    color: '#5f6f85',
    emissive: '#354866',
    emissiveIntensity: 0.45,
    roughness: 0.35,
    metalness: 0.2,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: '#738299',
    emissive: '#3b4e6b',
    emissiveIntensity: 0.55,
    roughness: 0.2,
    metalness: 0.3,
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#6e809e',
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  mats.push(plinthMat, stoneMat, bronzeMat, runeMat, crystalMat, ringMat);

  const subBase = new THREE.Mesh(subBaseGeo, plinthMat);
  subBase.position.y = 0.08;
  const base = new THREE.Mesh(baseGeo, stoneMat);
  base.position.y = 0.35;
  const collar = new THREE.Mesh(collarGeo, bronzeMat);
  collar.position.y = 0.58;
  const pillar = new THREE.Mesh(pillarGeo, stoneMat);
  pillar.position.y = 1.85;
  const cap = new THREE.Mesh(capGeo, bronzeMat);
  cap.position.y = 3.16;
  const runeA = new THREE.Mesh(runeStripGeo, runeMat);
  runeA.position.y = 1.85;
  const runeB = new THREE.Mesh(runeStripGeo, runeMat);
  runeB.position.y = 1.85;
  runeB.rotation.y = Math.PI / 2;

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const cs = new THREE.Mesh(cornerStoneGeo, plinthMat);
    cs.position.set(Math.cos(a) * 1.28, 0.46, Math.sin(a) * 1.28);
    cs.rotation.y = a;
    group.add(cs);
  }

  const crystal = new THREE.Mesh(crystalGeo, crystalMat);
  crystal.position.y = 3.68;
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.08;
  group.add(subBase, base, collar, pillar, cap, runeA, runeB, crystal, ring);

  return {
    group,
    update: (time, active) => {
      crystal.rotation.y = time * (active ? 2.1 : 0.45);
      crystal.position.y = 3.68 + Math.sin(time * (active ? 3.2 : 1.3)) * 0.18;
      crystalMat.color.set(active ? '#ffe394' : '#738299');
      crystalMat.emissive.set(active ? '#f0a830' : '#3b4e6b');
      crystalMat.emissiveIntensity = active ? 2.4 + Math.sin(time * 4.5) * 0.4 : 0.45;
      runeMat.color.set(active ? '#f5cd70' : '#5f6f85');
      runeMat.emissive.set(active ? '#e69b28' : '#354866');
      runeMat.emissiveIntensity = active ? 1.8 : 0.35;
      ringMat.color.set(active ? '#f2c14e' : '#6e809e');
      ringMat.opacity = active ? 0.65 : 0.25;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export function createElementalSealMesh(element: ElementType): WorldPropHandle {
  const cfg = ELEMENT_CONFIGS[element];
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const plinthGeo = new THREE.CylinderGeometry(1.15, 1.4, 0.45, 6);
  const obeliskGeo = new THREE.ConeGeometry(0.56, 3.2, 4);
  const ringGeo = new THREE.TorusGeometry(1.35, 0.06, 6, 20);
  const floorGeo = new THREE.RingGeometry(1.6, 2.05, 24);
  floorGeo.rotateX(-Math.PI / 2);
  geos.push(plinthGeo, obeliskGeo, ringGeo, floorGeo);

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#3b414f', roughness: 0.68, metalness: 0.35 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: cfg.primaryHex,
    emissive: cfg.primaryHex,
    emissiveIntensity: 1.5,
    roughness: 0.16,
    metalness: 0.2,
  });
  const floorMat = new THREE.MeshBasicMaterial({
    color: cfg.primaryHex,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  mats.push(stoneMat, glowMat, floorMat);

  const plinth = new THREE.Mesh(plinthGeo, stoneMat);
  plinth.position.y = 0.22;
  const obelisk = new THREE.Mesh(obeliskGeo, glowMat);
  obelisk.position.y = 2.05;
  const ring = new THREE.Mesh(ringGeo, glowMat);
  ring.position.y = 2.4;
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = 0.09;
  group.add(plinth, obelisk, ring, floor);

  return {
    group,
    update: (time, ignited) => {
      obelisk.rotation.y = time * (ignited ? 2.6 : 0.7);
      ring.rotation.x = time * (ignited ? 3.2 : 1.1);
      ring.rotation.y = time * 1.4;
      glowMat.emissiveIntensity = ignited ? 3.6 : 1.25 + Math.sin(time * 4) * 0.4;
      floor.scale.setScalar(ignited ? 1.35 : 1 + Math.sin(time * 3.5) * 0.1);
      floorMat.opacity = ignited ? 0.95 : 0.58;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export function createArtifactPedestalMesh(element: ElementType): WorldPropHandle {
  const cfg = ELEMENT_CONFIGS[element];
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const slabGeo = new THREE.CylinderGeometry(0.95, 1.12, 0.24, 8);
  const pedGeo = new THREE.CylinderGeometry(0.55, 0.72, 1.0, 8);
  const collarGeo = new THREE.CylinderGeometry(0.62, 0.58, 0.14, 8);
  const relicGeo = new THREE.IcosahedronGeometry(0.36, 0);
  const beamGeo = new THREE.CylinderGeometry(0.14, 0.42, 14, 10, 1, true);
  geos.push(slabGeo, pedGeo, collarGeo, relicGeo, beamGeo);

  const slabMat = new THREE.MeshStandardMaterial({ color: '#4c525e', roughness: 0.84, metalness: 0.16 });
  const pedMat = new THREE.MeshStandardMaterial({ color: '#d4ab58', roughness: 0.35, metalness: 0.75 });
  const relicMat = new THREE.MeshStandardMaterial({
    color: '#fff6d6',
    emissive: cfg.primaryHex,
    emissiveIntensity: 2.6,
    roughness: 0.12,
    metalness: 0.25,
  });
  const beamMat = new THREE.MeshBasicMaterial({
    color: cfg.secondaryHex,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  mats.push(slabMat, pedMat, relicMat, beamMat);

  const slab = new THREE.Mesh(slabGeo, slabMat);
  slab.position.y = 0.12;
  const ped = new THREE.Mesh(pedGeo, pedMat);
  ped.position.y = 0.62;
  const collar = new THREE.Mesh(collarGeo, pedMat);
  collar.position.y = 1.14;
  const relic = new THREE.Mesh(relicGeo, relicMat);
  relic.position.y = 1.72;
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = 7.4;
  group.add(slab, ped, collar, relic, beam);

  return {
    group,
    update: (time, collected) => {
      relic.visible = !collected;
      beam.visible = !collected;
      if (!collected) {
        relic.rotation.y = time * 2.4;
        relic.rotation.x = Math.sin(time * 1.8) * 0.35;
        relic.position.y = 1.72 + Math.sin(time * 3.1) * 0.16;
      }
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export function createObjectiveBeaconMesh(): WorldPropHandle {
  const group = new THREE.Group();
  const beamGeo = new THREE.CylinderGeometry(0.18, 0.55, 58, 10, 1, true);
  const ringGeo = new THREE.RingGeometry(1.1, 1.55, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#f5cb66',
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#ffe28a',
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = 29;
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.12;
  group.add(beam, ring);

  return {
    group,
    update: (time, visible) => {
      group.visible = visible;
      if (!visible) return;
      ring.scale.setScalar(1 + Math.sin(time * 3.8) * 0.18);
      beamMat.opacity = 0.18 + Math.sin(time * 3.0) * 0.08;
    },
    dispose: () => {
      beamGeo.dispose();
      ringGeo.dispose();
      beamMat.dispose();
      ringMat.dispose();
    },
  };
}
