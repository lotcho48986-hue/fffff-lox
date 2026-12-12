import * as THREE from 'three';
import {
  easeInCubic,
  easeOutBack,
  easeOutCubic,
  ELEMENT_CONFIGS,
  ELEMENT_ORDER,
} from './combatMath';
import { getCharacterTexturePack } from './characterTextures';
import {
  buildArticulatedGauntlet,
  buildRealisticHeadGroup,
  createLatheLimbGeometry,
  createMuscularTorsoGeometry,
  updateFacialExpression,
  type RealisticHeadResult,
} from './humanoidSculpt';
import type { ProceduralTexturePack } from './textures';
import type { AbilitySlot, ElementType, VisualLook } from './types';

export interface HeroAnimInput {
  dt: number;
  time: number;
  element: ElementType;
  speedRatio: number;
  localMoveX: number;
  localMoveZ: number;
  strideDistance: number;
  yawVelocity: number;
  grounded: boolean;
  vy: number;
  isDashing: boolean;
  dashProgress: number;
  attackSlot: AbilitySlot | null;
  attackPhase: 'windup' | 'active' | 'recovery' | 'idle';
  attackT: number;
  comboStep: number;
  switchFlourish: number;
  hurtFlash: number;
  isTitleShowcase: boolean;
  isBlocking?: boolean;
  isDead?: boolean;
  deathProgress?: number;
  isSpeaking?: boolean;
  cinematicPose?: 'awakened_rest' | 'awakened_rise' | 'awakening_channel' | 'awakening_ascend';
  cinematicEyelidClosed?: number;
}

interface DualEntry {
  mesh: THREE.Mesh;
  celMat: THREE.Material;
  pbrMat: THREE.Material;
  outline?: THREE.Mesh;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.damp(current, target, lambda, dt);
}

export class ElementalHeroRig {
  readonly root = new THREE.Group();
  private readonly squashGroup = new THREE.Group();
  private readonly hips = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly headGroup = new THREE.Group();

  private readonly leftShoulder = new THREE.Group();
  private readonly leftElbow = new THREE.Group();
  private readonly leftHand = new THREE.Group();
  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();
  private readonly rightHand = new THREE.Group();

  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();

  private readonly frontTasset = new THREE.Group();
  private readonly leftTasset = new THREE.Group();
  private readonly rightTasset = new THREE.Group();
  private readonly scarfSegmentsA: THREE.Group[] = [];
  private readonly scarfSegmentsB: THREE.Group[] = [];

  private readonly sigilRing = new THREE.Group();
  private readonly sigils: Array<{ element: ElementType; mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];

  private readonly leftAura: THREE.Mesh;
  private readonly rightAura: THREE.Mesh;
  private readonly auraMat: THREE.MeshBasicMaterial;
  private readonly coreGlowCel: THREE.MeshBasicMaterial;
  private readonly coreGlowPbr: THREE.MeshStandardMaterial;
  private readonly accentCel: THREE.MeshToonMaterial;
  private readonly accentPbr: THREE.MeshStandardMaterial;
  private readonly celCloth: THREE.MeshToonMaterial;
  private readonly pbrCloth: THREE.MeshStandardMaterial;
  private readonly celArmor: THREE.MeshToonMaterial;
  private readonly pbrArmor: THREE.MeshStandardMaterial;
  private readonly celGold: THREE.MeshToonMaterial;
  private readonly pbrGold: THREE.MeshStandardMaterial;
  private readonly leftLid: THREE.Mesh;
  private readonly rightLid: THREE.Mesh;
  private readonly headResult: RealisticHeadResult;
  private readonly unlockedElements = new Set<ElementType>(['fire']);
  private readonly guardShield: THREE.Mesh;
  private readonly guardShieldMat: THREE.MeshBasicMaterial;
  private readonly contactShadow: THREE.Mesh;
  private readonly dualEntries: DualEntry[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private squashX = 1;
  private squashY = 1;
  private squashZ = 1;
  private lastStepIndex = 0;
  private currentAccent = new THREE.Color(ELEMENT_CONFIGS.fire.primaryHex);
  private targetAccent = new THREE.Color(ELEMENT_CONFIGS.fire.primaryHex);

  onFootstep: (() => void) | null = null;

  constructor(textures: ProceduralTexturePack) {
    // Soft grounded radial shadow disc
    const shGeo = new THREE.CircleGeometry(0.95, 24);
    shGeo.rotateX(-Math.PI / 2);
    const shMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.geometries.push(shGeo);
    this.materials.push(shMat);
    this.contactShadow = new THREE.Mesh(shGeo, shMat);
    this.contactShadow.position.y = 0.032;
    this.root.add(this.contactShadow);

    this.root.add(this.squashGroup);
    this.hips.position.y = 0.98;
    this.squashGroup.add(this.hips);

    const charTex = getCharacterTexturePack();

    // Physically based realistic material library (scratched steel, pebbled leather, chainmail, wool weave)
    const celCloth = new THREE.MeshToonMaterial({
      color: '#465063',
      gradientMap: textures.toonGradient,
    });
    const pbrCloth = new THREE.MeshPhysicalMaterial({
      color: '#343c4a',
      map: charTex.wovenCloth.map,
      bumpMap: charTex.wovenCloth.bumpMap,
      bumpScale: 0.018,
      roughnessMap: charTex.wovenCloth.roughnessMap,
      roughness: 0.88,
      metalness: 0.02,
      sheen: 0.35,
      sheenRoughness: 0.82,
      sheenColor: new THREE.Color('#6b778c'),
    });
    this.celCloth = celCloth;
    this.pbrCloth = pbrCloth;

    const celUndersuit = new THREE.MeshToonMaterial({
      color: '#2d333d',
      gradientMap: textures.toonGradient,
    });
    const pbrUndersuit = new THREE.MeshStandardMaterial({
      color: '#5a606c',
      map: charTex.chainmail.map,
      bumpMap: charTex.chainmail.bumpMap,
      bumpScale: 0.026,
      roughnessMap: charTex.chainmail.roughnessMap,
      roughness: 0.56,
      metalness: 0.68,
    });

    const celLeather = new THREE.MeshToonMaterial({
      color: '#3c2e26',
      gradientMap: textures.toonGradient,
    });
    const pbrLeather = new THREE.MeshStandardMaterial({
      color: '#4a382e',
      map: charTex.leather.map,
      bumpMap: charTex.leather.bumpMap,
      bumpScale: 0.024,
      roughnessMap: charTex.leather.roughnessMap,
      roughness: 0.78,
      metalness: 0.06,
    });

    const celArmor = new THREE.MeshToonMaterial({
      color: '#5a6474',
      gradientMap: textures.toonGradient,
    });
    const pbrArmor = new THREE.MeshStandardMaterial({
      color: '#a2acb8',
      map: charTex.plateArmor.map,
      bumpMap: charTex.plateArmor.bumpMap,
      bumpScale: 0.024,
      roughnessMap: charTex.plateArmor.roughnessMap,
      roughness: 0.52,
      metalness: 0.58,
      side: THREE.DoubleSide,
    });
    this.celArmor = celArmor;
    this.pbrArmor = pbrArmor;

    const celGold = new THREE.MeshToonMaterial({
      color: '#c9a054',
      gradientMap: textures.toonGradient,
    });
    const pbrGold = new THREE.MeshStandardMaterial({
      color: '#b8924c',
      map: charTex.plateArmor.map,
      bumpMap: charTex.plateArmor.bumpMap,
      bumpScale: 0.015,
      roughness: 0.3,
      metalness: 0.88,
    });
    this.celGold = celGold;
    this.pbrGold = pbrGold;

    this.accentCel = new THREE.MeshToonMaterial({
      color: ELEMENT_CONFIGS.fire.primaryHex,
      gradientMap: textures.toonGradient,
    });
    this.accentPbr = new THREE.MeshStandardMaterial({
      color: ELEMENT_CONFIGS.fire.primaryHex,
      map: charTex.wovenCloth.map,
      bumpMap: charTex.wovenCloth.bumpMap,
      bumpScale: 0.015,
      roughness: 0.74,
      metalness: 0.14,
      emissive: ELEMENT_CONFIGS.fire.primaryHex,
      emissiveIntensity: 0.14,
    });

    this.coreGlowCel = new THREE.MeshBasicMaterial({
      color: ELEMENT_CONFIGS.fire.secondaryHex,
    });
    this.coreGlowPbr = new THREE.MeshStandardMaterial({
      color: ELEMENT_CONFIGS.fire.coreHex,
      emissive: ELEMENT_CONFIGS.fire.primaryHex,
      emissiveIntensity: 1.55,
      roughness: 0.18,
      metalness: 0.16,
    });

    const outlineMat = new THREE.MeshBasicMaterial({
      color: '#1b1d24',
      side: THREE.BackSide,
    });

    this.auraMat = new THREE.MeshBasicMaterial({
      color: ELEMENT_CONFIGS.fire.primaryHex,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.materials.push(
      celCloth,
      pbrCloth,
      celUndersuit,
      pbrUndersuit,
      celLeather,
      pbrLeather,
      celArmor,
      pbrArmor,
      celGold,
      pbrGold,
      this.accentCel,
      this.accentPbr,
      this.coreGlowCel,
      this.coreGlowPbr,
      outlineMat,
      this.auraMat,
    );

    const addPart = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      celMat: THREE.Material,
      pbrMat: THREE.Material,
      pos: [number, number, number] = [0, 0, 0],
      rot: [number, number, number] = [0, 0, 0],
      scale: [number, number, number] = [1, 1, 1],
      withOutline = true,
      outlineScale = 1.045,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, pbrMat);
      m.position.set(pos[0], pos[1], pos[2]);
      m.rotation.set(rot[0], rot[1], rot[2]);
      m.scale.set(scale[0], scale[1], scale[2]);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      let outline: THREE.Mesh | undefined;
      if (withOutline) {
        outline = new THREE.Mesh(geo, outlineMat);
        outline.scale.setScalar(outlineScale);
        outline.visible = false;
        m.add(outline);
      }
      this.dualEntries.push({ mesh: m, celMat, pbrMat, outline });
      return m;
    };

    // Sculpted anatomical warrior armor & clothing geometries
    const pelvisGeo = createLatheLimbGeometry(
      [
        [0, 0.165],
        [0.45, 0.195],
        [1, 0.178],
      ],
      0.24,
      16,
    );
    pelvisGeo.scale(1.06, 1, 0.78);
    const beltGeo = new THREE.TorusGeometry(0.19, 0.022, 10, 24);
    beltGeo.rotateX(Math.PI / 2);
    beltGeo.scale(1.06, 1.45, 0.81);
    const buckleGeo = new THREE.BoxGeometry(0.092, 0.072, 0.032);
    const torsoCuirassGeo = createMuscularTorsoGeometry('athletic_male', 0.56, 20, 14);
    const gorgetGeo = createLatheLimbGeometry(
      [
        [0, 0.175],
        [0.45, 0.135],
        [1, 0.118],
      ],
      0.13,
      20,
    );
    gorgetGeo.scale(1.12, 1, 0.94);
    const leatherCollarGeo = new THREE.TorusGeometry(0.118, 0.017, 8, 22);
    leatherCollarGeo.rotateX(Math.PI / 2);
    leatherCollarGeo.scale(1.02, 1.15, 0.98);
    const baldricGeo = new THREE.TorusGeometry(0.255, 0.018, 6, 24);
    baldricGeo.scale(0.84, 0.92, 0.54);
    const inlayGeo = new THREE.OctahedronGeometry(0.044, 0);

    // Double-lame curved battle pauldrons
    const pauldronMainGeo = new THREE.SphereGeometry(0.138, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
    pauldronMainGeo.scale(1.08, 0.88, 1.18);
    const pauldronLowerGeo = new THREE.SphereGeometry(0.122, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.45);
    pauldronLowerGeo.scale(1.04, 0.72, 1.1);

    // Tapered muscular arms (deltoid/bicep -> elbow couter -> vambrace bracer)
    const upperArmGeo = createLatheLimbGeometry(
      [
        [0, 0.056],
        [0.35, 0.068],
        [0.72, 0.078],
        [1, 0.064],
      ],
      0.3,
      14,
    );
    const elbowCouterGeo = new THREE.SphereGeometry(0.064, 12, 10);
    const forearmGeo = createLatheLimbGeometry(
      [
        [0, 0.046],
        [0.32, 0.056],
        [0.78, 0.072],
        [1, 0.06],
      ],
      0.27,
      14,
    );
    const handGeo = new THREE.SphereGeometry(0.054, 12, 10);
    handGeo.scale(0.82, 1.16, 0.62);
    const auraGeo = new THREE.IcosahedronGeometry(0.105, 1);

    // Sculpted anatomical legs (quadriceps thigh -> armored poleyn knee -> greave shin -> realistic boot)
    const thighGeo = createLatheLimbGeometry(
      [
        [0, 0.074],
        [0.38, 0.094],
        [0.78, 0.112],
        [1, 0.104],
      ],
      0.43,
      14,
    );
    const kneeCapGeo = new THREE.SphereGeometry(0.078, 12, 10);
    kneeCapGeo.scale(0.95, 1.12, 0.92);
    const shinGeo = createLatheLimbGeometry(
      [
        [0, 0.054],
        [0.34, 0.066],
        [0.72, 0.084],
        [1, 0.076],
      ],
      0.42,
      14,
    );
    const bootUpperGeo = createLatheLimbGeometry(
      [
        [0, 0.06],
        [0.5, 0.064],
        [1, 0.078],
      ],
      0.16,
      12,
    );
    const bootFootGeo = new THREE.SphereGeometry(0.078, 12, 10);
    bootFootGeo.scale(0.88, 0.66, 1.66);

    // Beveled draped armor tassets & heavy layered woven mantle cloak tails
    const tassetGeo = new THREE.BoxGeometry(0.155, 0.34, 0.024, 2, 3, 1);
    const cloakSegGeo = new THREE.BoxGeometry(0.24, 0.22, 0.018, 2, 2, 1);

    this.geometries.push(
      pelvisGeo,
      beltGeo,
      buckleGeo,
      torsoCuirassGeo,
      gorgetGeo,
      leatherCollarGeo,
      baldricGeo,
      inlayGeo,
      pauldronMainGeo,
      pauldronLowerGeo,
      upperArmGeo,
      elbowCouterGeo,
      forearmGeo,
      handGeo,
      auraGeo,
      thighGeo,
      kneeCapGeo,
      shinGeo,
      bootUpperGeo,
      bootFootGeo,
      tassetGeo,
      cloakSegGeo,
    );

    // Hips, riveted leather utility belt & layered armored hip tassets
    addPart(this.hips, pelvisGeo, celLeather, pbrLeather);
    addPart(this.hips, beltGeo, celLeather, pbrLeather, [0, 0.085, 0]);
    addPart(this.hips, buckleGeo, celGold, pbrGold, [0, 0.085, -0.162], [0, 0, 0], [1, 1, 1], false);

    this.frontTasset.position.set(0, 0.04, -0.162);
    this.hips.add(this.frontTasset);
    addPart(this.frontTasset, tassetGeo, celCloth, pbrCloth, [0, -0.18, 0], [0.06, 0, 0]);

    this.leftTasset.position.set(-0.195, 0.035, 0);
    this.hips.add(this.leftTasset);
    addPart(this.leftTasset, tassetGeo, celLeather, pbrLeather, [0, -0.165, 0], [0, Math.PI / 2, -0.12], [1.18, 0.96, 1]);

    this.rightTasset.position.set(0.195, 0.035, 0);
    this.hips.add(this.rightTasset);
    addPart(this.rightTasset, tassetGeo, celLeather, pbrLeather, [0, -0.165, 0], [0, Math.PI / 2, 0.12], [1.18, 0.96, 1]);

    // Sculpted dark-fantasy hammered steel cuirass, diagonal leather baldric & high gorget matching Awakened portrait
    this.torso.position.y = 0.08;
    this.hips.add(this.torso);
    addPart(this.torso, torsoCuirassGeo, celArmor, pbrArmor, [0, 0.28, 0]);
    addPart(this.torso, baldricGeo, celLeather, pbrLeather, [0, 0.31, 0], [0.16, 0.12, 0.62], [1, 1, 1], false);
    addPart(this.torso, gorgetGeo, celArmor, pbrArmor, [0, 0.54, 0.01], [0.08, 0, 0]);
    addPart(this.torso, leatherCollarGeo, celLeather, pbrLeather, [0, 0.59, 0.015], [0.1, 0, 0], [1, 1, 1], false);
    // Subtle recessed elemental hearth rune inlaid in the sternum
    addPart(this.torso, inlayGeo, this.coreGlowCel, this.coreGlowPbr, [0, 0.4, -0.186], [0, 0, 0], [0.85, 1.35, 0.42], false);

    // Photorealistic sculpted adult male head (exposed weathered face, tousled dark hair, trimmed beard, glossy hazel eyes)
    this.headGroup.position.set(0, 0.61, -0.01);
    this.torso.add(this.headGroup);
    const sculptedHead = buildRealisticHeadGroup({
      archetype: 'male',
      faceVariant: 'awakened',
      eyeTone: 'hazel',
      hair: { style: 'tousled_warrior', hairHex: '#2c211a', beardHex: '#251c16' },
      radius: 0.168,
      textures: charTex,
      geometries: this.geometries,
      materials: this.materials,
      blinkOffset: 0.8,
    });
    sculptedHead.group.position.set(0, 0.135, 0);
    this.headGroup.add(sculptedHead.group);
    this.headResult = sculptedHead;
    this.leftLid = sculptedHead.leftLid;
    this.rightLid = sculptedHead.rightLid;

    // Dual layered flowing dark wool travel cloak tails drifting behind the shoulders
    const buildScarfChain = (offsetX: number, lengthSegs: number, targetArr: THREE.Group[]) => {
      let parent: THREE.Object3D = this.torso;
      for (let i = 0; i < lengthSegs; i++) {
        const seg = new THREE.Group();
        seg.position.set(i === 0 ? offsetX : 0, i === 0 ? 0.5 : -0.195, i === 0 ? 0.175 : 0.014);
        const wScale = 1.0 + i * 0.09;
        addPart(
          seg,
          cloakSegGeo,
          i === lengthSegs - 1 ? this.accentCel : celCloth,
          i === lengthSegs - 1 ? this.accentPbr : pbrCloth,
          [0, -0.1, 0],
          [0, 0, 0],
          [wScale, 1.04, 1.0],
          false,
        );
        parent.add(seg);
        parent = seg;
        targetArr.push(seg);
      }
    };
    buildScarfChain(-0.115, 6, this.scarfSegmentsA);
    buildScarfChain(0.115, 5, this.scarfSegmentsB);

    // Anatomically tapered armored arms with layered pauldrons, chainmail sleeves, steel vambraces & leather gauntlets
    const buildArm = (
      side: -1 | 1,
      shoulder: THREE.Group,
      elbow: THREE.Group,
      hand: THREE.Group,
    ): THREE.Mesh => {
      shoulder.position.set(side * 0.285, 0.455, 0);
      this.torso.add(shoulder);
      addPart(shoulder, pauldronMainGeo, celArmor, pbrArmor, [side * 0.018, 0.04, 0], [0, 0, -side * 0.36]);
      addPart(shoulder, pauldronLowerGeo, celLeather, pbrLeather, [side * 0.032, -0.025, 0], [0, 0, -side * 0.46], [1, 1, 1], false);
      addPart(shoulder, upperArmGeo, celUndersuit, pbrUndersuit, [0, -0.15, 0]);
      elbow.position.set(0, -0.295, 0);
      shoulder.add(elbow);
      addPart(elbow, elbowCouterGeo, celArmor, pbrArmor, [0, 0, 0.01], [0, 0, 0], [1, 1, 1], false);
      addPart(elbow, forearmGeo, celArmor, pbrArmor, [0, -0.14, 0]);
      hand.position.set(0, -0.28, 0);
      elbow.add(hand);
      buildArticulatedGauntlet(
        hand,
        side,
        1.0,
        (p, geo, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], isMetal = false) => {
          addPart(p, geo, isMetal ? celArmor : celLeather, isMetal ? pbrArmor : pbrLeather, pos, rot, scale, false);
        },
        this.geometries,
      );
      const aura = new THREE.Mesh(auraGeo, this.auraMat);
      hand.add(aura);
      return aura;
    };
    this.leftAura = buildArm(-1, this.leftShoulder, this.leftElbow, this.leftHand);
    this.rightAura = buildArm(1, this.rightShoulder, this.rightElbow, this.rightHand);

    // Anatomically sculpted legs with mail/leather trousers, steel poleyns, fluted greaves & strapped war boots
    const buildLeg = (side: -1 | 1, hip: THREE.Group, knee: THREE.Group) => {
      hip.position.set(side * 0.118, -0.06, 0);
      this.hips.add(hip);
      addPart(hip, thighGeo, celUndersuit, pbrUndersuit, [0, -0.215, 0]);
      knee.position.set(0, -0.43, 0);
      hip.add(knee);
      addPart(knee, kneeCapGeo, celArmor, pbrArmor, [0, 0.005, -0.028], [0, 0, 0], [1, 1, 1], false);
      addPart(knee, shinGeo, celArmor, pbrArmor, [0, -0.215, 0]);
      addPart(knee, bootUpperGeo, celLeather, pbrLeather, [0, -0.34, 0], [0, 0, 0], [1, 1, 1], false);
      addPart(knee, bootFootGeo, celLeather, pbrLeather, [0, -0.435, -0.048]);
    };
    buildLeg(-1, this.leftHip, this.leftKnee);
    buildLeg(1, this.rightHip, this.rightKnee);

    // 4 floating elemental attunement sigils orbiting smoothly behind the hero's back
    const sigilGeo = new THREE.OctahedronGeometry(0.1, 0);
    this.geometries.push(sigilGeo);
    this.sigilRing.position.set(0, 1.45, 0.34);
    this.root.add(this.sigilRing);

    for (const el of ELEMENT_ORDER) {
      const cfg = ELEMENT_CONFIGS[el];
      const mat = new THREE.MeshBasicMaterial({
        color: cfg.primaryHex,
        transparent: true,
        opacity: 0.9,
      });
      this.materials.push(mat);
      const mesh = new THREE.Mesh(sigilGeo, mat);
      this.sigilRing.add(mesh);
      this.sigils.push({ element: el, mesh, mat });
    }

    // Hexagonal Aegis guard shield projected ahead of gauntlets while blocking [C]
    const guardGeo = new THREE.CircleGeometry(0.92, 6);
    this.geometries.push(guardGeo);
    this.guardShieldMat = new THREE.MeshBasicMaterial({
      color: '#f2c96b',
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.materials.push(this.guardShieldMat);
    this.guardShield = new THREE.Mesh(guardGeo, this.guardShieldMat);
    this.guardShield.position.set(0, 1.24, -0.78);
    this.guardShield.visible = false;
    this.root.add(this.guardShield);
  }

  applyCustomization(
    armorCelHex: string,
    armorPbrHex: string,
    clothCelHex: string,
    clothPbrHex: string,
    trimCelHex: string,
    trimPbrHex: string,
  ): void {
    this.celArmor.color.set(armorCelHex);
    this.pbrArmor.color.set(armorPbrHex);
    this.celCloth.color.set(clothCelHex);
    this.pbrCloth.color.set(clothPbrHex);
    this.celGold.color.set(trimCelHex);
    this.pbrGold.color.set(trimPbrHex);
  }

  applyLook(look: VisualLook): void {
    const isCel = look === 'cel';
    for (let i = 0; i < this.dualEntries.length; i++) {
      const e = this.dualEntries[i];
      e.mesh.material = isCel ? e.celMat : e.pbrMat;
      if (e.outline) e.outline.visible = isCel;
    }
  }

  setElement(element: ElementType): void {
    this.targetAccent.set(ELEMENT_CONFIGS[element].primaryHex);
  }

  setUnlockedElements(elements: readonly ElementType[]): void {
    this.unlockedElements.clear();
    this.unlockedElements.add('fire');
    for (const el of elements) {
      this.unlockedElements.add(el);
    }
  }

  triggerJumpSquash(): void {
    this.squashX = 0.84;
    this.squashY = 1.2;
    this.squashZ = 0.84;
  }

  triggerLandSquash(impactSpeed: number): void {
    const k = Math.min(1, impactSpeed / 14);
    this.squashX = 1 + 0.24 * k;
    this.squashY = 1 - 0.24 * k;
    this.squashZ = 1 + 0.24 * k;
  }

  getHandWorldPosition(side: 'left' | 'right', out: THREE.Vector3): THREE.Vector3 {
    const hand = side === 'left' ? this.leftHand : this.rightHand;
    this.root.updateMatrixWorld(true);
    return hand.getWorldPosition(out);
  }

  update(input: HeroAnimInput, altitudeAboveGround: number): void {
    const {
      dt,
      time,
      element,
      speedRatio,
      localMoveX,
      localMoveZ,
      strideDistance,
      yawVelocity,
      grounded,
      vy,
      isDashing,
      attackSlot,
      attackPhase,
      attackT,
      comboStep,
      switchFlourish,
      hurtFlash,
      isTitleShowcase,
    } = input;

    // Smooth accent color transition on element swap
    const colorBlend = 1 - Math.exp(-12 * dt);
    this.currentAccent.lerp(this.targetAccent, colorBlend);
    const cfg = ELEMENT_CONFIGS[element];
    this.accentCel.color.copy(this.currentAccent);
    this.accentPbr.color.copy(this.currentAccent);
    this.accentPbr.emissive.copy(this.currentAccent);
    this.coreGlowCel.color.set(hurtFlash > 0 ? '#ffffff' : cfg.secondaryHex);
    this.coreGlowPbr.emissive.copy(hurtFlash > 0 ? new THREE.Color('#ffffff') : this.currentAccent);
    this.coreGlowPbr.emissiveIntensity = hurtFlash > 0 ? 4.2 : 2.3;
    this.auraMat.color.copy(this.currentAccent);

    // Squash & stretch recovery
    this.squashX = damp(this.squashX, 1, 14, dt);
    this.squashY = damp(this.squashY, 1, 14, dt);
    this.squashZ = damp(this.squashZ, 1, 14, dt);
    this.squashGroup.scale.set(this.squashX, this.squashY, this.squashZ);

    // Grounded contact shadow shrinks & fades with jump height
    this.contactShadow.position.y = -altitudeAboveGround + 0.032;
    const shScale = Math.max(0.45, 1 - altitudeAboveGround * 0.09);
    this.contactShadow.scale.setScalar(shScale);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(
      0.14,
      0.48 - altitudeAboveGround * 0.065,
    );

    // Target joint coordinates
    let hipY = 0.96;
    let hipRx = 0;
    let hipRy = 0;
    let hipRz = 0;
    let torsoRx = 0;
    let torsoRy = 0;
    let torsoRz = 0;
    let headRx = 0;
    let headRy = 0;

    let lShX = 0;
    let lShY = 0;
    let lShZ = 0.24;
    let lElX = 0.4;
    let rShX = 0;
    let rShY = 0;
    let rShZ = -0.24;
    let rElX = 0.4;

    let lHipX = 0;
    let lHipZ = 0.08;
    let lKneeX = -0.14;
    let rHipX = 0;
    let rHipZ = -0.08;
    let rKneeX = -0.14;

    const breath = Math.sin(time * (element === 'fire' ? 3.2 : element === 'air' ? 2.5 : element === 'stone' ? 1.8 : 2.1));

    // 1. Per-element bespoke martial-arts breathing idle stance
    if (element === 'fire') {
      // Aggressive Shaolin flame boxer stance
      hipY = 0.92 + breath * 0.025;
      hipRy = 0.32;
      torsoRx = -0.12;
      torsoRy = -0.22;
      headRy = -0.1;
      lShX = 0.98 + breath * 0.07;
      lShZ = 0.34;
      lElX = 1.28;
      rShX = 0.78 - breath * 0.07;
      rShZ = -0.44;
      rElX = 1.48;
      lHipX = 0.3;
      lKneeX = -0.42;
      rHipX = -0.26;
      rKneeX = -0.34;
    } else if (element === 'air') {
      // Nimble poised zephyr stance with gentle floating sway
      const floatWave = Math.sin(time * 2.8);
      hipY = 1.03 + floatWave * 0.055;
      torsoRx = -0.05;
      torsoRy = Math.sin(time * 1.4) * 0.24;
      torsoRz = Math.cos(time * 1.4) * 0.06;
      lShX = 0.42 + Math.sin(time * 2.2) * 0.24;
      lShZ = 0.72 + Math.cos(time * 2.2) * 0.14;
      lElX = 0.65;
      rShX = 0.62 - Math.sin(time * 2.2) * 0.24;
      rShZ = -0.68 - Math.cos(time * 2.2) * 0.14;
      rElX = 0.58;
      lHipX = 0.14;
      lKneeX = -0.24;
      rHipX = -0.14;
      rKneeX = -0.2;
    } else if (element === 'stone') {
      // Heavy grounded horse-stance locked to the earth
      hipY = 0.85 + breath * 0.016;
      torsoRx = -0.1;
      torsoRy = 0.14;
      lShX = 0.55;
      lShZ = 0.56;
      lElX = 1.05;
      rShX = 0.46;
      rShZ = -0.58;
      rElX = 1.16;
      lHipX = 0.26;
      lHipZ = 0.34;
      lKneeX = -0.58;
      rHipX = 0.2;
      rHipZ = -0.34;
      rKneeX = -0.54;
    } else {
      // Flowing tai-chi water infinity-palm cadence
      const flow = Math.sin(time * 1.9);
      const flow2 = Math.cos(time * 1.9);
      hipY = 0.94 + flow2 * 0.028;
      hipRz = flow * 0.05;
      torsoRy = flow * 0.28;
      headRy = -flow * 0.16;
      lShX = 0.72 + flow * 0.32;
      lShZ = 0.48 + flow2 * 0.24;
      lElX = 0.82 - flow * 0.22;
      rShX = 0.72 - flow * 0.32;
      rShZ = -0.48 + flow2 * 0.24;
      rElX = 0.82 + flow * 0.22;
      lHipX = 0.2;
      lHipZ = 0.18;
      lKneeX = -0.36;
      rHipX = -0.16;
      rHipZ = -0.18;
      rKneeX = -0.3;
    }

    if (isTitleShowcase && !attackSlot) {
      // Subtle heroic showcase stance turn toward viewer
      torsoRy += Math.sin(time * 0.9) * 0.1;
      headRy -= 0.12;
      headRx = 0.04;
    }

    // 2. Distance-synced athletic sprint cycle
    const moveBlend = Math.min(1, speedRatio);
    if (moveBlend > 0.03 && grounded && !isDashing) {
      const cycle = strideDistance * 2.15;
      const s = Math.sin(cycle);
      const c = Math.cos(cycle);

      const stepIdx = Math.floor(cycle / Math.PI);
      if (stepIdx !== this.lastStepIndex) {
        this.lastStepIndex = stepIdx;
        if (speedRatio > 0.25 && this.onFootstep) {
          this.onFootstep();
        }
      }

      const bounce = Math.abs(s) * 0.095 * moveBlend;
      hipY = THREE.MathUtils.lerp(hipY, 0.9 + bounce, moveBlend);
      hipRx = THREE.MathUtils.lerp(hipRx, -0.22 * localMoveZ, moveBlend);
      hipRy = THREE.MathUtils.lerp(hipRy, s * 0.24, moveBlend);
      hipRz = THREE.MathUtils.lerp(hipRz, THREE.MathUtils.clamp(-localMoveX * 0.14 - yawVelocity * 0.04, -0.26, 0.26), moveBlend);

      torsoRx = THREE.MathUtils.lerp(torsoRx, -0.26, moveBlend);
      torsoRy = THREE.MathUtils.lerp(torsoRy, -s * 0.34, moveBlend);
      headRx = THREE.MathUtils.lerp(headRx, 0.22, moveBlend);

      lHipX = THREE.MathUtils.lerp(lHipX, s * 0.86, moveBlend);
      lHipZ = THREE.MathUtils.lerp(lHipZ, 0.08, moveBlend);
      lKneeX = THREE.MathUtils.lerp(lKneeX, Math.min(-0.1, -Math.max(0, -c) * 1.15 - 0.15), moveBlend);

      rHipX = THREE.MathUtils.lerp(rHipX, -s * 0.86, moveBlend);
      rHipZ = THREE.MathUtils.lerp(rHipZ, -0.08, moveBlend);
      rKneeX = THREE.MathUtils.lerp(rKneeX, Math.min(-0.1, -Math.max(0, c) * 1.15 - 0.15), moveBlend);

      lShX = THREE.MathUtils.lerp(lShX, -s * 0.92 + 0.12, moveBlend);
      lShZ = THREE.MathUtils.lerp(lShZ, 0.28, moveBlend);
      lElX = THREE.MathUtils.lerp(lElX, 0.98 + Math.max(0, -s) * 0.42, moveBlend);

      rShX = THREE.MathUtils.lerp(rShX, s * 0.92 + 0.12, moveBlend);
      rShZ = THREE.MathUtils.lerp(rShZ, -0.28, moveBlend);
      rElX = THREE.MathUtils.lerp(rElX, 0.98 + Math.max(0, s) * 0.42, moveBlend);
    }

    // 3. Airborne jump / fall pose
    if (!grounded && !isDashing) {
      const rising = vy > 0;
      hipRx = rising ? -0.12 : 0.1;
      torsoRx = rising ? -0.18 : 0.08;
      lHipX = rising ? 0.65 : 0.25;
      lKneeX = rising ? -1.05 : -0.55;
      rHipX = rising ? -0.35 : -0.1;
      rKneeX = rising ? -0.45 : -0.35;
      lShX = rising ? 1.45 : 0.85;
      lShZ = rising ? 0.62 : 1.02;
      lElX = 0.45;
      rShX = rising ? 1.45 : 0.85;
      rShZ = rising ? -0.62 : -1.02;
      rElX = 0.45;
    }

    // 4. Elemental dash lunge silhouette
    if (isDashing) {
      hipY = 0.84;
      torsoRx = -0.68;
      headRx = 0.48;
      if (element === 'air') {
        hipRy = input.dashProgress * Math.PI * 2;
        lShZ = 1.25;
        rShZ = -1.25;
      } else {
        torsoRy = 0.36;
        lShX = -0.85;
        lShZ = 0.52;
        rShX = -0.95;
        rShZ = -0.52;
      }
      lElX = 0.25;
      rElX = 0.25;
      lHipX = 0.68;
      lKneeX = -0.82;
      rHipX = -0.78;
      rKneeX = -0.35;
    }

    // 5. Element switch martial snap flourish
    let auraBoost = 0;
    if (switchFlourish > 0.01) {
      const f = Math.sin(switchFlourish * Math.PI);
      hipY -= f * 0.1;
      lShZ += f * 0.95;
      rShZ -= f * 0.95;
      lShX = THREE.MathUtils.lerp(lShX, 0.9, f * 0.7);
      rShX = THREE.MathUtils.lerp(rShX, 0.9, f * 0.7);
      lElX = THREE.MathUtils.lerp(lElX, 0.35, f);
      rElX = THREE.MathUtils.lerp(rElX, 0.35, f);
      auraBoost += f * 1.25;
    }

    // 6. Expressive Combat Choreography (Windup -> Active -> Recovery per Element & Slot)
    let jointLambda = 16;
    if (attackSlot && attackPhase !== 'idle') {
      jointLambda = attackPhase === 'active' ? 32 : attackPhase === 'windup' ? 24 : 11;
      const w = attackPhase === 'windup' ? easeInCubic(attackT) : 0;
      const a = attackPhase === 'active' ? easeOutBack(attackT) : 0;
      const r = attackPhase === 'recovery' ? 1 - easeOutCubic(attackT) : 0;
      const strike = attackPhase === 'active' ? a : attackPhase === 'recovery' ? r : 0;
      auraBoost += attackPhase === 'windup' ? w * 1.4 : strike * 1.85;

      if (attackSlot === 'primary') {
        const rightLead = comboStep % 2 === 0;
        const isFinisher = comboStep === 2;
        const side = rightLead ? 1 : -1;

        if (isFinisher) {
          // Dramatic double-palm elemental thrust finisher!
          hipY -= w * 0.18 + strike * 0.08;
          torsoRx = w * 0.28 - strike * 0.42;
          lShX = 0.2 * w + strike * 1.72;
          rShX = 0.2 * w + strike * 1.72;
          lShZ = 0.75 * w + 0.14 * strike;
          rShZ = -0.75 * w - 0.14 * strike;
          lElX = 1.65 * w + 0.08 * strike;
          rElX = 1.65 * w + 0.08 * strike;
          lHipX = 0.42;
          rHipX = -0.46;
          lKneeX = -0.58;
        } else if (element === 'stone') {
          // Grounded stomp & rising earth uppercut thrust
          hipY -= strike * 0.16;
          torsoRy = side * (-0.75 * w + 0.82 * strike);
          torsoRx = w * 0.18 - strike * 0.26;
          if (rightLead) {
            rShX = -0.55 * w + 2.05 * strike;
            rElX = 1.35 * w + 0.25 * strike;
            lShX = 0.2;
            lElX = 1.25;
            rHipX = 0.92 * w + 0.2 * strike;
            rKneeX = -1.1 * w - 0.35 * strike;
          } else {
            lShX = -0.55 * w + 2.05 * strike;
            lElX = 1.35 * w + 0.25 * strike;
            rShX = 0.2;
            rElX = 1.25;
            lHipX = 0.92 * w + 0.2 * strike;
            lKneeX = -1.1 * w - 0.35 * strike;
          }
        } else if (element === 'air' || element === 'water') {
          // Wide sweeping crescent / whip arc across the chest
          torsoRy = side * (-1.05 * w + 1.15 * strike);
          torsoRx = -0.18 * strike;
          if (rightLead) {
            rShX = 1.25;
            rShY = -0.95 * w + 1.05 * strike;
            rShZ = -1.15 * w + 0.18 * strike;
            rElX = 0.22;
            lShX = 0.3;
            lShZ = 0.85;
          } else {
            lShX = 1.25;
            lShY = 0.95 * w - 1.05 * strike;
            lShZ = 1.15 * w - 0.18 * strike;
            lElX = 0.22;
            rShX = 0.3;
            rShZ = -0.85;
          }
        } else {
          // Snappy Fire jab / cross palm volley punch
          torsoRy = side * (-0.88 * w + 0.98 * strike);
          torsoRx = -0.24 * strike;
          headRy = -torsoRy * 0.72;
          if (rightLead) {
            rShX = -0.45 * w + 1.72 * strike;
            rElX = 1.65 * w + 0.06 * strike;
            lShX = 0.65;
            lElX = 1.48;
          } else {
            lShX = -0.45 * w + 1.72 * strike;
            lElX = 1.65 * w + 0.06 * strike;
            rShX = 0.65;
            rElX = 1.48;
          }
        }
      } else if (attackSlot === 'burst') {
        if (element === 'fire' || element === 'air') {
          // Dramatic martial 360° whirlwind spin sweep!
          const spin =
            attackPhase === 'windup'
              ? -w * 0.9
              : attackPhase === 'active'
                ? -0.9 + attackT * (Math.PI * 2 + 0.9)
                : 0;
          hipRy = spin;
          hipY = 0.92 + (attackPhase === 'active' ? Math.sin(attackT * Math.PI) * 0.28 : -w * 0.14);
          torsoRx = -0.28 * strike;
          lShX = 1.25;
          lShZ = 1.28;
          rShX = 1.25;
          rShZ = -1.28;
          lElX = 0.16;
          rElX = 0.16;
          if (element === 'fire' && attackPhase === 'active') {
            rHipX = 1.38 * Math.sin(attackT * Math.PI);
            rKneeX = -0.12;
          }
        } else if (element === 'stone') {
          // Deep earth-rip boulder lift followed by explosive two-hand hurl
          hipY = 0.72 * w + 1.02 * (1 - w) - strike * 0.08;
          torsoRx = -0.48 * w - 0.18 * strike;
          lShX = 2.65 * w + 1.55 * strike;
          rShX = 2.65 * w + 1.55 * strike;
          lShZ = 0.42 * w + 0.18 * strike;
          rShZ = -0.42 * w - 0.18 * strike;
          lElX = 0.35;
          rElX = 0.35;
          lHipX = 0.55 * w;
          rHipX = 0.55 * w;
          lKneeX = -0.95 * w;
          rKneeX = -0.95 * w;
        } else {
          // Wide hydro-parting double-arm push releasing tidal wave
          hipY -= w * 0.16 + strike * 0.08;
          torsoRx = 0.24 * w - 0.36 * strike;
          lShX = 1.15 * w + 1.58 * strike;
          rShX = 1.15 * w + 1.58 * strike;
          lShZ = 1.38 * w + 0.28 * strike;
          rShZ = -1.38 * w - 0.28 * strike;
          lElX = 0.85 * w + 0.08 * strike;
          rElX = 0.85 * w + 0.08 * strike;
        }
      } else if (attackSlot === 'ultimate') {
        // Grand levitating windup charge -> explosive earth-shattering strike!
        const lift = attackPhase === 'windup' ? easeOutCubic(attackT) * 1.18 : 0;
        const slam = attackPhase === 'active' ? (1 - easeInCubic(attackT)) * 0.45 : 0;
        hipY = 0.96 + lift + slam - (attackPhase === 'recovery' ? r * 0.26 : 0);
        torsoRx = w * 0.42 - strike * 0.62;
        headRx = -w * 0.32 + strike * 0.36;
        lShX = 2.75 * w + 0.95 * strike;
        rShX = 2.75 * w + 0.95 * strike;
        lShZ = 0.75 * w + 0.85 * strike;
        rShZ = -0.75 * w - 0.85 * strike;
        lElX = 0.25;
        rElX = 0.25;
        if (attackPhase === 'windup') {
          lHipX = 0.5;
          rHipX = -0.25;
          lKneeX = -0.85;
          rKneeX = -0.45;
          hipRy = attackT * Math.PI * 1.5;
        } else {
          lHipX = 0.62 * strike;
          rHipX = -0.52 * strike;
          lKneeX = -0.98 * strike;
          rKneeX = -0.62 * strike;
        }
      }
    }

    if (input.isBlocking && !input.isDead) {
      hipY = 0.84;
      torsoRx = -0.14;
      torsoRy = -0.18;
      lShX = 1.48;
      lShY = 0.48;
      lShZ = 0.14;
      lElX = 1.45;
      rShX = 1.42;
      rShY = -0.48;
      rShZ = -0.14;
      rElX = 1.45;
      lHipX = 0.28;
      rHipX = -0.32;
      lKneeX = -0.52;
      rKneeX = -0.44;
    }

    if (input.isDead) {
      const dp = easeOutCubic(Math.min(1, input.deathProgress ?? 1));
      hipY = THREE.MathUtils.lerp(0.92, 0.22, dp);
      hipRx = dp * 1.48;
      hipRz = dp * 0.28;
      torsoRx = dp * 0.24;
      lShX = 0.5 * (1 - dp);
      rShX = 0.4 * (1 - dp);
      lShZ = 0.95 * dp;
      rShZ = -0.95 * dp;
      lKneeX = -0.9 * dp;
      rKneeX = -0.6 * dp;
    }

    this.guardShield.visible = Boolean(input.isBlocking && !input.isDead);
    if (this.guardShield.visible) {
      this.guardShield.rotation.z = time * 1.8;
      const gs = 0.96 + Math.sin(time * 12) * 0.06;
      this.guardShield.scale.setScalar(gs);
      this.guardShieldMat.color.copy(this.currentAccent).lerp(new THREE.Color('#fff2c6'), 0.48);
    }

    if (hurtFlash > 0) {
      torsoRx += hurtFlash * 0.48;
      headRx -= hurtFlash * 0.26;
    }

    if (input.cinematicPose === 'awakened_rest') {
      const awakeProgress = 1 - Math.max(0, Math.min(1, input.cinematicEyelidClosed ?? 1));
      hipY = 0.62;
      hipRx = 0.08;
      torsoRx = -0.14 + awakeProgress * 0.1;
      torsoRy = -0.12;
      headRx = 0.24 - awakeProgress * 0.28;
      headRy = 0.06;
      lShX = 0.34;
      lShZ = 0.32;
      lElX = 1.05;
      rShX = 1.18 + Math.sin(time * 2.1) * 0.03;
      rShY = -0.1;
      rShZ = -0.14;
      rElX = 0.35;
      lHipX = 0.96;
      lHipZ = 0.14;
      lKneeX = -1.62;
      rHipX = -0.52;
      rHipZ = -0.12;
      rKneeX = -1.32;
      auraBoost += 0.9 + awakeProgress * 0.6;
    } else if (input.cinematicPose === 'awakened_rise') {
      hipY = 0.98 + breath * 0.015;
      hipRx = 0;
      torsoRx = 0.06;
      torsoRy = Math.sin(time * 0.8) * 0.06;
      headRx = -0.08;
      headRy = 0;
      lShX = 0.55;
      lShZ = 0.52;
      lElX = 0.48;
      rShX = 0.55;
      rShY = 0;
      rShZ = -0.52;
      rElX = 0.48;
      lHipX = 0.12;
      lKneeX = -0.18;
      rHipX = -0.1;
      rKneeX = -0.14;
      auraBoost += 1.5;
    } else if (input.cinematicPose === 'awakening_channel') {
      const pulse = Math.sin(time * 5.2);
      hipY = 0.82;
      hipRx = 0.06;
      torsoRx = 0.22;
      torsoRy = Math.sin(time * 2.4) * 0.05;
      headRx = 0.18;
      lShX = 0.92;
      lShZ = 0.48 + pulse * 0.05;
      lElX = 1.38;
      rShX = 0.92;
      rShZ = -0.48 - pulse * 0.05;
      rElX = 1.38;
      lHipX = 0.44;
      lKneeX = -0.82;
      rHipX = -0.34;
      rKneeX = -0.52;
      auraBoost += 2.2;
    } else if (input.cinematicPose === 'awakening_ascend') {
      const lev = Math.sin(time * 3.1) * 0.06;
      hipY = 1.24 + lev;
      hipRx = -0.08;
      torsoRx = -0.24;
      torsoRy = Math.sin(time * 1.4) * 0.07;
      headRx = -0.32;
      headRy = 0;
      lShX = 1.65;
      lShZ = 1.08 + Math.sin(time * 6) * 0.06;
      lElX = 0.18;
      rShX = 1.65;
      rShZ = -1.08 - Math.sin(time * 6) * 0.06;
      rElX = 0.18;
      lHipX = 0.22;
      lKneeX = -0.38;
      rHipX = -0.18;
      rKneeX = -0.24;
      auraBoost += 3.0;
    }

    // Apply silky frame-rate independent damping to every joint
    this.hips.position.y = damp(this.hips.position.y, hipY, jointLambda, dt);
    this.hips.rotation.x = damp(this.hips.rotation.x, hipRx, jointLambda, dt);
    this.hips.rotation.y =
      isDashing && element === 'air'
        ? hipRy
        : attackSlot === 'burst' && (element === 'fire' || element === 'air') && attackPhase === 'active'
          ? hipRy
          : damp(this.hips.rotation.y, hipRy, jointLambda, dt);
    this.hips.rotation.z = damp(this.hips.rotation.z, hipRz, jointLambda, dt);

    this.torso.rotation.x = damp(this.torso.rotation.x, torsoRx, jointLambda, dt);
    this.torso.rotation.y = damp(this.torso.rotation.y, torsoRy, jointLambda, dt);
    this.torso.rotation.z = damp(this.torso.rotation.z, torsoRz, jointLambda, dt);
    // Subtle lifelike chest breathing expansion
    this.torso.scale.set(1 + breath * 0.012, 1 + breath * 0.008, 1 + breath * 0.018);

    const idleLookY =
      input.cinematicPose || speedRatio >= 0.08 || attackSlot !== null ? 0 : Math.sin(time * 0.72) * 0.14;
    this.headGroup.rotation.x = damp(this.headGroup.rotation.x, headRx, jointLambda, dt);
    this.headGroup.rotation.y = damp(this.headGroup.rotation.y, headRy + idleLookY, jointLambda, dt);
    const hasManualLids = typeof input.cinematicEyelidClosed === 'number';
    if (hasManualLids) {
      const closed = Math.max(0, Math.min(1, input.cinematicEyelidClosed!));
      const pitch = 0.42 - closed * 0.88;
      this.leftLid.rotation.x = pitch;
      this.rightLid.rotation.x = pitch;
    }
    updateFacialExpression(
      this.headResult,
      time,
      {
        speaking: input.isSpeaking ? 0.9 : 0,
        fierce: attackSlot || input.isBlocking ? 0.85 : 0.25,
        pain: input.isDead ? 0.95 : hurtFlash > 0.1 ? hurtFlash : 0,
        awaken:
          input.cinematicPose === 'awakening_ascend' || input.cinematicPose === 'awakening_channel'
            ? 0.9
            : 0,
      },
      hasManualLids,
    );

    this.leftShoulder.rotation.x = damp(this.leftShoulder.rotation.x, lShX, jointLambda, dt);
    this.leftShoulder.rotation.y = damp(this.leftShoulder.rotation.y, lShY, jointLambda, dt);
    this.leftShoulder.rotation.z = damp(this.leftShoulder.rotation.z, lShZ, jointLambda, dt);
    this.leftElbow.rotation.x = damp(this.leftElbow.rotation.x, lElX, jointLambda, dt);

    this.rightShoulder.rotation.x = damp(this.rightShoulder.rotation.x, rShX, jointLambda, dt);
    this.rightShoulder.rotation.y = damp(this.rightShoulder.rotation.y, rShY, jointLambda, dt);
    this.rightShoulder.rotation.z = damp(this.rightShoulder.rotation.z, rShZ, jointLambda, dt);
    this.rightElbow.rotation.x = damp(this.rightElbow.rotation.x, rElX, jointLambda, dt);

    this.leftHip.rotation.x = damp(this.leftHip.rotation.x, lHipX, jointLambda, dt);
    this.leftHip.rotation.z = damp(this.leftHip.rotation.z, lHipZ, jointLambda, dt);
    this.leftKnee.rotation.x = damp(this.leftKnee.rotation.x, lKneeX, jointLambda, dt);

    this.rightHip.rotation.x = damp(this.rightHip.rotation.x, rHipX, jointLambda, dt);
    this.rightHip.rotation.z = damp(this.rightHip.rotation.z, rHipZ, jointLambda, dt);
    this.rightKnee.rotation.x = damp(this.rightKnee.rotation.x, rKneeX, jointLambda, dt);

    // Waist tassets flow reactively with leg lift & dash air drag
    const maxLegFwd = Math.max(0, this.leftHip.rotation.x, this.rightHip.rotation.x);
    this.frontTasset.rotation.x = damp(this.frontTasset.rotation.x, maxLegFwd * 0.72 + (isDashing ? 0.5 : 0), 16, dt);
    this.leftTasset.rotation.z = damp(this.leftTasset.rotation.z, -0.14 - moveBlend * 0.24 - Math.sin(time * 5) * 0.04, 14, dt);
    this.rightTasset.rotation.z = damp(this.rightTasset.rotation.z, 0.14 + moveBlend * 0.24 + Math.cos(time * 5) * 0.04, 14, dt);

    // Flowing dual spring-wave scarf tail reacting to movement, dash, altitude & yaw torque
    const windStrength = 0.28 + moveBlend * 0.88 + (isDashing ? 0.65 : 0) + auraBoost * 0.22;
    const flutterSpeed = 4.6 + moveBlend * 9.2 + (isDashing ? 8.0 : 0);
    const animateScarf = (segs: THREE.Group[], phaseOffset: number) => {
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const frac = (i + 1) / segs.length;
        const targetX = -(
          (i === 0 ? 0.42 + windStrength * 0.68 : 0.08 + windStrength * 0.14) +
          Math.sin(time * flutterSpeed - i * 0.85 + phaseOffset) * (0.1 + frac * 0.18) +
          (!grounded ? THREE.MathUtils.clamp(-vy * 0.035, -0.25, 0.42) : 0)
        );
        const targetZ =
          (isTitleShowcase ? 0.12 : 0) +
          THREE.MathUtils.clamp(-yawVelocity * 0.09, -0.42, 0.42) * frac +
          Math.cos(time * (flutterSpeed * 0.72) - i * 0.9 + phaseOffset) * (0.05 + frac * 0.1);
        s.rotation.x = damp(s.rotation.x, targetX, 14 - i * 1.1, dt);
        s.rotation.z = damp(s.rotation.z, targetZ, 12 - i * 0.9, dt);
      }
    };
    animateScarf(this.scarfSegmentsA, 0);
    animateScarf(this.scarfSegmentsB, 1.35);

    // Glowing gauntlet elemental pulse
    const auraScale = 0.92 + Math.sin(time * 8.5) * 0.14 + auraBoost * 0.78;
    this.leftAura.scale.setScalar(auraScale);
    this.rightAura.scale.setScalar(auraScale);
    this.leftAura.rotation.y = time * 3.8;
    this.rightAura.rotation.y = -time * 3.8;
    this.auraMat.opacity = Math.min(0.95, 0.34 + auraBoost * 0.42);

    // Floating unlocked-element attunement halo orbiting behind shoulders
    this.sigilRing.position.y = damp(this.sigilRing.position.y, this.hips.position.y + 0.56, 12, dt);
    const orbitRadius = 0.62 + switchFlourish * 0.58 + (attackSlot === 'ultimate' ? 0.48 : 0);
    const orbitSpeed = 1.45 + switchFlourish * 6.5 + auraBoost * 1.8;
    const unlockedCount = Math.max(1, this.unlockedElements.size);
    let visibleIdx = 0;
    for (let i = 0; i < this.sigils.length; i++) {
      const sig = this.sigils[i];
      const unlocked = this.unlockedElements.has(sig.element);
      sig.mesh.visible = unlocked;
      if (!unlocked) continue;
      const active = sig.element === element;
      const angle = time * orbitSpeed + (visibleIdx * Math.PI * 2) / unlockedCount;
      visibleIdx += 1;
      const rad = active ? orbitRadius + 0.12 : orbitRadius * 0.86;
      sig.mesh.position.set(
        Math.cos(angle) * rad,
        Math.sin(angle) * (rad * 0.48) + (active ? 0.22 : 0),
        Math.sin(angle * 0.5) * 0.16,
      );
      sig.mesh.rotation.set(time * 2.2 + i, time * 2.9, 0);
      const targetS = active ? 1.32 + Math.sin(time * 6) * 0.14 : 0.68;
      sig.mesh.scale.setScalar(damp(sig.mesh.scale.x, targetS, 14, dt));
      sig.mat.opacity = active ? 1.0 : 0.48;
    }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
