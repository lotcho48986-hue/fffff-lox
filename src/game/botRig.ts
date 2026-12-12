import * as THREE from 'three';
import { BOT_ARCHETYPES } from './combatMath';
import { getCharacterTexturePack } from './characterTextures';
import type { ProceduralTexturePack } from './textures';
import type { BotArchetype, VisualLook } from './types';

export interface BotEntity {
  id: number;
  archetype: BotArchetype;
  name: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  spawnX: number;
  spawnZ: number;
  hp: number;
  maxHp: number;
  ghostHp: number;
  alive: boolean;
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
  aiState: 'idle' | 'move' | 'windup' | 'attack' | 'recover';
  aiTimer: number;
  attackCooldown: number;
  strafeDir: number;
  hasToken: boolean;
  hitDoneThisAttack: boolean;
  rig: PracticeBotRig;
}

interface DualEntry {
  mesh: THREE.Mesh;
  celMat: THREE.Material;
  pbrMat: THREE.Material;
  outline?: THREE.Mesh;
}

const ARCHETYPE_PALETTE: Record<
  BotArchetype,
  { celBody: string; celTrim: string; pbrBody: string; pbrTrim: string; visor: string }
> = {
  striker: {
    celBody: '#d9d3c7',
    celTrim: '#c85a32',
    pbrBody: '#4d5566',
    pbrTrim: '#b85a32',
    visor: '#ff9642',
  },
  bulwark: {
    celBody: '#8a919e',
    celTrim: '#b88c3e',
    pbrBody: '#323846',
    pbrTrim: '#b38b44',
    visor: '#ffd166',
  },
  skirmisher: {
    celBody: '#c4d8e2',
    celTrim: '#347fa8',
    pbrBody: '#394b5c',
    pbrTrim: '#3d99c7',
    visor: '#6ee7ff',
  },
};

export class PracticeBotRig {
  readonly root = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly contactShadow: THREE.Mesh;
  private readonly telegraphRing: THREE.Mesh;
  private readonly telegraphMat: THREE.MeshBasicMaterial;
  private readonly stunHalo: THREE.Mesh;
  private readonly statusAura: THREE.Mesh;
  private readonly statusAuraMat: THREE.MeshBasicMaterial;

  private readonly visorCel: THREE.MeshBasicMaterial;
  private readonly visorPbr: THREE.MeshStandardMaterial;
  private readonly baseVisorColor: THREE.Color;
  private readonly bodyCel: THREE.MeshToonMaterial;
  private readonly bodyPbr: THREE.MeshStandardMaterial;
  private readonly baseCelColor: THREE.Color;
  private readonly basePbrColor: THREE.Color;
  private readonly dualEntries: DualEntry[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(
    readonly archetype: BotArchetype,
    textures: ProceduralTexturePack,
    initialLook: VisualLook,
  ) {
    const pal = ARCHETYPE_PALETTE[archetype];
    const spec = BOT_ARCHETYPES[archetype];
    const scale = archetype === 'bulwark' ? 1.24 : archetype === 'skirmisher' ? 0.96 : 1.02;

    const shGeo = new THREE.CircleGeometry(spec.radius * 1.25, 20);
    shGeo.rotateX(-Math.PI / 2);
    const shMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.geometries.push(shGeo);
    this.materials.push(shMat);
    this.contactShadow = new THREE.Mesh(shGeo, shMat);
    this.contactShadow.position.y = 0.03;
    this.root.add(this.contactShadow);

    // Clear attack telegraph ground ring (visible during windup in sparring mode)
    const teleGeo = new THREE.RingGeometry(spec.radius * 1.15, spec.radius * 1.55, 28);
    teleGeo.rotateX(-Math.PI / 2);
    this.telegraphMat = new THREE.MeshBasicMaterial({
      color: '#ff4838',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.geometries.push(teleGeo);
    this.materials.push(this.telegraphMat);
    this.telegraphRing = new THREE.Mesh(teleGeo, this.telegraphMat);
    this.telegraphRing.position.y = 0.045;
    this.telegraphRing.visible = false;
    this.root.add(this.telegraphRing);

    this.bodyPivot.position.y = 0.96 * scale;
    this.bodyPivot.scale.setScalar(scale);
    this.root.add(this.bodyPivot);

    this.baseCelColor = new THREE.Color(pal.celBody);
    this.basePbrColor = new THREE.Color(pal.pbrBody);
    this.baseVisorColor = new THREE.Color(pal.visor);

    const charTex = getCharacterTexturePack();
    this.bodyCel = new THREE.MeshToonMaterial({
      color: pal.celBody,
      gradientMap: textures.toonGradient,
    });
    this.bodyPbr = new THREE.MeshStandardMaterial({
      color: pal.pbrBody,
      map: charTex.plateArmor.map,
      bumpMap: charTex.plateArmor.bumpMap,
      bumpScale: 0.022,
      roughnessMap: charTex.plateArmor.roughnessMap,
      roughness: 0.36,
      metalness: 0.78,
    });
    const trimCel = new THREE.MeshToonMaterial({
      color: pal.celTrim,
      gradientMap: textures.toonGradient,
    });
    const trimPbr = new THREE.MeshStandardMaterial({
      color: pal.pbrTrim,
      map: charTex.plateArmor.map,
      bumpMap: charTex.plateArmor.bumpMap,
      bumpScale: 0.016,
      roughness: 0.3,
      metalness: 0.85,
    });
    const jointCel = new THREE.MeshToonMaterial({
      color: '#343a47',
      gradientMap: textures.toonGradient,
    });
    const jointPbr = new THREE.MeshStandardMaterial({
      color: '#525864',
      map: charTex.chainmail.map,
      bumpMap: charTex.chainmail.bumpMap,
      bumpScale: 0.024,
      roughness: 0.58,
      metalness: 0.66,
    });
    this.visorCel = new THREE.MeshBasicMaterial({ color: pal.visor });
    this.visorPbr = new THREE.MeshStandardMaterial({
      color: pal.visor,
      emissive: pal.visor,
      emissiveIntensity: 2.1,
      roughness: 0.14,
      metalness: 0.1,
    });
    const outlineMat = new THREE.MeshBasicMaterial({
      color: '#1f222a',
      side: THREE.BackSide,
    });
    this.materials.push(
      this.bodyCel,
      this.bodyPbr,
      trimCel,
      trimPbr,
      jointCel,
      jointPbr,
      this.visorCel,
      this.visorPbr,
      outlineMat,
    );

    const addPart = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      celMat: THREE.Material,
      pbrMat: THREE.Material,
      pos: [number, number, number] = [0, 0, 0],
      rot: [number, number, number] = [0, 0, 0],
      withOutline = true,
    ) => {
      const m = new THREE.Mesh(geo, celMat);
      m.position.set(pos[0], pos[1], pos[2]);
      m.rotation.set(rot[0], rot[1], rot[2]);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      let outline: THREE.Mesh | undefined;
      if (withOutline) {
        outline = new THREE.Mesh(geo, outlineMat);
        outline.scale.setScalar(1.06);
        m.add(outline);
      }
      this.dualEntries.push({ mesh: m, celMat, pbrMat, outline });
      return m;
    };

    const waistGeo = new THREE.CylinderGeometry(0.22, 0.18, 0.24, 8);
    const chestW = archetype === 'bulwark' ? 0.68 : archetype === 'skirmisher' ? 0.48 : 0.54;
    const chestGeo = new THREE.BoxGeometry(chestW, 0.52, archetype === 'bulwark' ? 0.44 : 0.34);
    const coreGeo = new THREE.OctahedronGeometry(0.125, 0);
    const headGeo =
      archetype === 'skirmisher'
        ? new THREE.OctahedronGeometry(0.22, 0)
        : new THREE.BoxGeometry(0.3, 0.25, 0.3);
    const visorGeo = new THREE.BoxGeometry(0.23, 0.072, 0.06);
    const armGeo = new THREE.CylinderGeometry(
      archetype === 'bulwark' ? 0.13 : 0.09,
      archetype === 'bulwark' ? 0.115 : 0.075,
      0.56,
      8,
    );
    const padGeo = new THREE.BoxGeometry(
      archetype === 'bulwark' ? 0.31 : 0.21,
      0.17,
      archetype === 'bulwark' ? 0.31 : 0.21,
    );
    const legGeo = new THREE.CylinderGeometry(
      archetype === 'bulwark' ? 0.13 : 0.105,
      archetype === 'bulwark' ? 0.105 : 0.085,
      0.76,
      8,
    );
    const footGeo = new THREE.BoxGeometry(0.19, 0.11, 0.28);
    this.geometries.push(waistGeo, chestGeo, coreGeo, headGeo, visorGeo, armGeo, padGeo, legGeo, footGeo);

    this.bodyPivot.add(this.torso);
    addPart(this.torso, waistGeo, jointCel, jointPbr, [0, 0.04, 0]);
    addPart(this.torso, chestGeo, this.bodyCel, this.bodyPbr, [0, 0.38, 0]);
    addPart(this.torso, coreGeo, this.visorCel, this.visorPbr, [0, 0.39, -(archetype === 'bulwark' ? 0.22 : 0.16)], [0, 0, 0], false);

    // Archetype silhouette signature pieces
    if (archetype === 'bulwark') {
      const shieldGeo = new THREE.BoxGeometry(0.56, 0.62, 0.09);
      this.geometries.push(shieldGeo);
      addPart(this.leftArm, shieldGeo, trimCel, trimPbr, [-0.14, -0.32, -0.18], [0, 0.22, 0]);
    } else if (archetype === 'skirmisher') {
      const finGeo = new THREE.BoxGeometry(0.08, 0.58, 0.22);
      this.geometries.push(finGeo);
      addPart(this.torso, finGeo, trimCel, trimPbr, [-0.32, 0.52, 0.18], [0.28, 0, 0.34]);
      addPart(this.torso, finGeo, trimCel, trimPbr, [0.32, 0.52, 0.18], [0.28, 0, -0.34]);
    } else {
      const crestGeo = new THREE.ConeGeometry(0.065, 0.24, 4);
      this.geometries.push(crestGeo);
      addPart(this.head, crestGeo, trimCel, trimPbr, [0, 0.22, 0.02], [-0.3, 0, 0], false);
    }

    this.head.position.set(0, 0.72, 0);
    this.torso.add(this.head);
    addPart(this.head, headGeo, this.bodyCel, this.bodyPbr);
    addPart(this.head, visorGeo, this.visorCel, this.visorPbr, [0, 0.01, -0.145], [0, 0, 0], false);

    const armX = chestW * 0.5 + 0.12;
    this.leftArm.position.set(-armX, 0.52, 0);
    this.torso.add(this.leftArm);
    addPart(this.leftArm, padGeo, trimCel, trimPbr, [0, 0.04, 0]);
    addPart(this.leftArm, armGeo, jointCel, jointPbr, [0, -0.28, 0]);

    this.rightArm.position.set(armX, 0.52, 0);
    this.torso.add(this.rightArm);
    addPart(this.rightArm, padGeo, trimCel, trimPbr, [0, 0.04, 0]);
    addPart(this.rightArm, armGeo, jointCel, jointPbr, [0, -0.28, 0]);

    this.leftLeg.position.set(-0.15, -0.06, 0);
    this.bodyPivot.add(this.leftLeg);
    addPart(this.leftLeg, legGeo, jointCel, jointPbr, [0, -0.4, 0]);
    addPart(this.leftLeg, footGeo, trimCel, trimPbr, [0, -0.82, -0.04]);

    this.rightLeg.position.set(0.15, -0.06, 0);
    this.bodyPivot.add(this.rightLeg);
    addPart(this.rightLeg, legGeo, jointCel, jointPbr, [0, -0.4, 0]);
    addPart(this.rightLeg, footGeo, trimCel, trimPbr, [0, -0.82, -0.04]);

    // Status visual halo for stun & translucent tint shell for burn/soak
    const stunGeo = new THREE.TorusGeometry(0.38, 0.036, 6, 18);
    stunGeo.rotateX(Math.PI / 2);
    const stunMat = new THREE.MeshBasicMaterial({ color: '#ffd966' });
    this.geometries.push(stunGeo);
    this.materials.push(stunMat);
    this.stunHalo = new THREE.Mesh(stunGeo, stunMat);
    this.stunHalo.position.y = 2.25 * scale;
    this.stunHalo.visible = false;
    this.root.add(this.stunHalo);

    const statusGeo = new THREE.CylinderGeometry(spec.radius * 0.9, spec.radius * 0.72, spec.height * 0.85, 10, 1, true);
    this.statusAuraMat = new THREE.MeshBasicMaterial({
      color: '#ff6622',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.geometries.push(statusGeo);
    this.materials.push(this.statusAuraMat);
    this.statusAura = new THREE.Mesh(statusGeo, this.statusAuraMat);
    this.statusAura.position.y = spec.height * 0.48;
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

  sync(bot: BotEntity, time: number): void {
    const scale = bot.archetype === 'bulwark' ? 1.24 : bot.archetype === 'skirmisher' ? 0.96 : 1.02;
    this.root.position.set(bot.x, bot.y, bot.z);
    this.root.rotation.y = bot.yaw;

    // Grounded contact shadow always projected to y = 0.03
    this.contactShadow.position.y = -bot.y + 0.03;
    const shScale = Math.max(0.35, 1 - bot.y * 0.09);
    this.contactShadow.scale.setScalar(bot.alive ? shScale : shScale * Math.max(0, 1 - bot.koTimer / 0.48));
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = bot.alive
      ? Math.max(0.12, 0.44 - bot.y * 0.06)
      : 0.18;

    // Spawn materialization & KO topple dissolve
    if (!bot.alive) {
      const p = Math.min(1, bot.koTimer / 0.48);
      this.bodyPivot.rotation.set(p * 1.48, p * 2.1, p * 0.55);
      this.bodyPivot.position.y = 0.96 * scale * (1 - p * 0.65);
      const shrink = Math.max(0.01, (1 - p) * scale);
      this.bodyPivot.scale.setScalar(shrink);
      this.telegraphRing.visible = false;
      this.stunHalo.visible = false;
      this.statusAura.visible = false;
      return;
    }

    const spawnEase = bot.spawnAnim < 1 ? 1 - Math.pow(1 - bot.spawnAnim, 3) : 1;
    this.bodyPivot.scale.set(
      scale * (0.65 + 0.35 * spawnEase),
      scale * spawnEase,
      scale * (0.65 + 0.35 * spawnEase),
    );

    const airborne = bot.y > 0.18;
    const hover = bot.archetype === 'skirmisher' ? 0.24 + Math.sin(time * 3.4 + bot.id) * 0.1 : 0;
    const speed = Math.hypot(bot.vx, bot.vz);
    const stride = Math.sin(bot.stridePhase);

    if (airborne) {
      // Expressive juggle flail & tumble spin
      this.bodyPivot.position.y = 0.96 * scale;
      this.bodyPivot.rotation.set(bot.tumbleX, 0, bot.tumbleZ);
      this.leftArm.rotation.set(2.3 + Math.sin(time * 18 + bot.id) * 0.6, 0, 0.9);
      this.rightArm.rotation.set(2.3 - Math.sin(time * 18 + bot.id) * 0.6, 0, -0.9);
      this.leftLeg.rotation.set(Math.sin(time * 16 + bot.id) * 0.85, 0, 0.16);
      this.rightLeg.rotation.set(-Math.sin(time * 16 + bot.id) * 0.85, 0, -0.16);
      this.torso.rotation.set(0, 0, 0);
    } else if (bot.stunned > 0) {
      const wobble = Math.sin(time * 9 + bot.id) * 0.18;
      this.bodyPivot.position.y = (0.88 + hover) * scale;
      this.bodyPivot.rotation.set(0.16 + bot.hurtTiltX, 0, wobble + bot.hurtTiltZ);
      this.leftArm.rotation.set(0.35, 0, 0.55);
      this.rightArm.rotation.set(0.35, 0, -0.55);
      this.leftLeg.rotation.set(0, 0, 0.1);
      this.rightLeg.rotation.set(0, 0, -0.1);
      this.torso.rotation.set(0, wobble * 0.9, 0);
    } else if (bot.aiState === 'windup') {
      const spec = BOT_ARCHETYPES[bot.archetype];
      const w = Math.min(1, 1 - bot.aiTimer / spec.windupDuration);
      this.bodyPivot.position.y = (0.96 - w * 0.2 + hover) * scale;
      this.bodyPivot.rotation.set(bot.hurtTiltX, 0, bot.hurtTiltZ);
      this.torso.rotation.set(-0.26 * w, 0, 0);
      this.leftArm.rotation.set(1.95 * w, 0, 0.55 * w);
      this.rightArm.rotation.set(1.95 * w, 0, -0.55 * w);
    } else if (bot.aiState === 'attack') {
      this.bodyPivot.position.y = (0.9 + hover) * scale;
      this.bodyPivot.rotation.set(-0.34 + bot.hurtTiltX, 0, bot.hurtTiltZ);
      this.torso.rotation.set(0.28, 0, 0);
      this.leftArm.rotation.set(1.45, 0, 0.1);
      this.rightArm.rotation.set(1.45, 0, -0.1);
    } else {
      const walkBlend = Math.min(1, speed / 4.2);
      const breath = Math.sin(time * 2.4 + bot.id * 1.1);
      this.bodyPivot.position.y = (0.96 * spawnEase + hover + Math.abs(stride) * 0.06 * walkBlend + breath * 0.02) * scale;
      this.bodyPivot.rotation.set(-0.08 * walkBlend + bot.hurtTiltX, 0, bot.hurtTiltZ);
      this.torso.rotation.set(0, stride * 0.18 * walkBlend, 0);
      this.leftArm.rotation.set(-stride * 0.62 * walkBlend + 0.15, 0, 0.16);
      this.rightArm.rotation.set(stride * 0.62 * walkBlend + 0.15, 0, -0.16);
      this.leftLeg.rotation.set(bot.archetype === 'skirmisher' ? 0.15 : stride * 0.56 * walkBlend, 0, 0.06);
      this.rightLeg.rotation.set(bot.archetype === 'skirmisher' ? -0.12 : -stride * 0.56 * walkBlend, 0, -0.06);
    }

    // Crisp white hit-flash & attack telegraph pulse
    if (bot.hitFlash > 0) {
      this.bodyCel.color.set('#ffffff');
      this.bodyPbr.color.set('#ffffff');
      this.bodyPbr.emissive.set('#ffffff');
      this.bodyPbr.emissiveIntensity = 1.4;
      this.visorCel.color.set('#ffffff');
      this.visorPbr.emissive.set('#ffffff');
    } else {
      this.bodyCel.color.copy(this.baseCelColor);
      this.bodyPbr.color.copy(this.basePbrColor);
      if (bot.burning > 0) {
        this.bodyPbr.emissive.set('#ff4d12');
        this.bodyPbr.emissiveIntensity = 0.45 + Math.sin(time * 18) * 0.2;
      } else if (bot.soaked > 0) {
        this.bodyPbr.emissive.set('#18a8e8');
        this.bodyPbr.emissiveIntensity = 0.35;
      } else {
        this.bodyPbr.emissive.set('#000000');
        this.bodyPbr.emissiveIntensity = 0;
      }
      const flashTele = bot.aiState === 'windup' && Math.sin(time * 28) > 0;
      this.visorCel.color.set(flashTele ? '#ff3333' : this.baseVisorColor);
      this.visorPbr.emissive.set(flashTele ? '#ff2a2a' : this.baseVisorColor);
    }

    // Telegraph ground warning ring
    if (bot.aiState === 'windup') {
      const spec = BOT_ARCHETYPES[bot.archetype];
      const w = Math.min(1, 1 - bot.aiTimer / spec.windupDuration);
      this.telegraphRing.visible = true;
      this.telegraphRing.position.y = -bot.y + 0.048;
      this.telegraphRing.scale.setScalar(1.35 - w * 0.38);
      this.telegraphMat.opacity = 0.38 + w * 0.56;
    } else {
      this.telegraphRing.visible = false;
    }

    // Stun spinning halo
    this.stunHalo.visible = bot.stunned > 0;
    if (bot.stunned > 0) {
      this.stunHalo.rotation.z = time * 6.5;
      this.stunHalo.scale.setScalar(0.92 + Math.sin(time * 10) * 0.1);
    }

    // Burning / soaked translucent shimmer ring
    if (bot.burning > 0 || bot.soaked > 0) {
      this.statusAura.visible = true;
      this.statusAura.rotation.y = time * 4.5;
      this.statusAuraMat.color.set(bot.burning > 0 ? '#ff6420' : '#2cc4ff');
      this.statusAuraMat.opacity = 0.22 + Math.sin(time * 12 + bot.id) * 0.08;
    } else {
      this.statusAura.visible = false;
    }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
