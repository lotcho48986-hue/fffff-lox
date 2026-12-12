import * as THREE from 'three';
import type { HeroAnimInput } from './characterRig';
import { ELEMENT_CONFIGS, ELEMENT_ORDER } from './combatMath';
import {
  computeSceneFadeOpacity,
  getScene2ElementAtLocalTime,
  getSceneAtTime,
  interpolateSceneCamera,
  type OpeningSceneDef,
} from './openingCinematicData';
import { BOSS_SPECS, ENEMY_ARCHETYPES } from './rpgData';
import { type RpgEnemyEntity, RpgEnemyRig } from './rpgRigs';
import type { EnemyCategory } from './rpgTypes';
import type { ProceduralTexturePack } from './textures';
import type { ElementType, VisualLook } from './types';
import type { ElementalVfxEngine } from './vfxEngine';
import { getWalkableSurfaceHeight } from './worldData';

interface PillarCollapseItem {
  mesh: THREE.Group;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  tiltDirX: number;
  tiltDirZ: number;
}

export interface CinematicDirectorContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  textures: ProceduralTexturePack;
  vfx: ElementalVfxEngine;
  getLook: () => VisualLook;
  getVfxBaseY: () => number;
  getElement: () => ElementType;
}

export class OpeningCinematicDirector {
  private readonly root = new THREE.Group();
  private readonly sanctumGroup = new THREE.Group();
  private readonly ruinGroup = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private malakorRig: RpgEnemyRig | null = null;
  private guardRigs: RpgEnemyRig[] = [];
  private sanctumBeams: THREE.Mesh[] = [];
  private sanctumOrbs: THREE.Mesh[] = [];
  private sanctumCrackMat!: THREE.MeshBasicMaterial;
  private sanctumLight!: THREE.PointLight;
  private collapsePillars: PillarCollapseItem[] = [];

  private ruinRuneMats: THREE.MeshStandardMaterial[] = [];
  private ruinBeamMesh!: THREE.Mesh;
  private ruinBeamMat!: THREE.MeshBasicMaterial;
  private ruinLight!: THREE.PointLight;
  private ruinRimLight!: THREE.PointLight;

  private readonly sanctumCenter = new THREE.Vector3(-16, 48, -180);
  private readonly ruinCenter = new THREE.Vector3(112, 20, -48);
  private built = false;
  private vfxSpawnAccum = 0;

  constructor(private readonly ctx: CinematicDirectorContext) {}

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private mat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  start(): void {
    if (!this.built) {
      this.buildStage();
      this.built = true;
    }
    this.root.visible = true;
    this.vfxSpawnAccum = 0;
    this.applyLook(this.ctx.getLook());
  }

  stop(): void {
    if (this.built) {
      this.root.visible = false;
    }
  }

  applyLook(look: VisualLook): void {
    if (!this.built) return;
    this.malakorRig?.applyLook(look);
    for (const g of this.guardRigs) g.applyLook(look);
  }

  getRuinHeroAnchor(): { x: number; y: number; z: number } {
    return {
      x: this.ruinCenter.x,
      y: this.ruinCenter.y + 0.35,
      z: this.ruinCenter.z,
    };
  }

  private buildStage(): void {
    this.ctx.scene.add(this.root);

    // Anchor both setpieces cleanly onto real terrain elevation
    const sy = Math.max(
      46,
      getWalkableSurfaceHeight(this.sanctumCenter.x, this.sanctumCenter.z, 54),
    );
    this.sanctumCenter.y = sy;

    const ry = Math.max(
      18,
      getWalkableSurfaceHeight(this.ruinCenter.x, this.ruinCenter.z, 26),
    );
    this.ruinCenter.y = ry;

    this.buildMalakorSanctum();
    this.buildForgottenRuinChamber();
  }

  private buildMalakorSanctum(): void {
    this.sanctumGroup.position.copy(this.sanctumCenter);
    this.root.add(this.sanctumGroup);

    const obsidianMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: '#20222d',
        roughness: 0.72,
        metalness: 0.25,
        map: this.ctx.textures.masonryMap,
        bumpMap: this.ctx.textures.stoneBumpMap,
        bumpScale: 0.04,
      }),
    );
    const goldMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: '#cfa34e',
        roughness: 0.32,
        metalness: 0.85,
      }),
    );
    const carpetMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: '#4f1624',
        roughness: 0.9,
        metalness: 0.04,
      }),
    );

    // Massive grounded circular dais & step plinth extending down into mountainside
    const foundation = new THREE.Mesh(
      this.geo(new THREE.CylinderGeometry(14.5, 16.5, 8.0, 24)),
      obsidianMat,
    );
    foundation.position.y = -3.8;
    foundation.receiveShadow = true;
    this.sanctumGroup.add(foundation);

    const upperDais = new THREE.Mesh(
      this.geo(new THREE.CylinderGeometry(6.4, 7.2, 1.3, 18)),
      obsidianMat,
    );
    upperDais.position.set(0, 0.65, -2.5);
    upperDais.receiveShadow = true;
    this.sanctumGroup.add(upperDais);

    const carpet = new THREE.Mesh(
      this.geo(new THREE.BoxGeometry(3.4, 0.08, 17.5)),
      carpetMat,
    );
    carpet.position.set(0, 0.22, 4.8);
    this.sanctumGroup.add(carpet);

    // Jagged Obsidian Royal Throne behind Malakor
    const throneGroup = new THREE.Group();
    throneGroup.position.set(0, 1.3, -4.4);
    const seat = new THREE.Mesh(this.geo(new THREE.BoxGeometry(2.4, 1.1, 1.8)), obsidianMat);
    seat.position.y = 0.55;
    const back = new THREE.Mesh(this.geo(new THREE.BoxGeometry(2.6, 4.8, 0.65)), obsidianMat);
    back.position.set(0, 2.7, -0.65);
    const crownCrest = new THREE.Mesh(this.geo(new THREE.OctahedronGeometry(0.75, 0)), goldMat);
    crownCrest.position.set(0, 5.4, -0.65);
    throneGroup.add(seat, back, crownCrest);
    this.sanctumGroup.add(throneGroup);

    // 6 Tall Colonnade Pillars (able to fracture/tilt in Scene 4)
    const pillarPos: Array<[number, number, number, number]> = [
      [-8.5, 5.5, 1, 0.4],
      [8.5, 5.5, -1, 0.4],
      [-9.2, -1.2, 1, -0.3],
      [9.2, -1.2, -1, -0.3],
      [-7.2, -7.2, 0.8, -0.8],
      [7.2, -7.2, -0.8, -0.8],
    ];
    for (const [px, pz, tx, tz] of pillarPos) {
      const pGrp = new THREE.Group();
      pGrp.position.set(px, 0.2, pz);
      const col = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.68, 0.82, 11.5, 10)), obsidianMat);
      col.position.y = 5.75;
      col.castShadow = true;
      const cap = new THREE.Mesh(this.geo(new THREE.BoxGeometry(1.9, 0.65, 1.9)), goldMat);
      cap.position.y = 11.5;
      const brazier = new THREE.Mesh(
        this.geo(new THREE.SphereGeometry(0.45, 10, 8)),
        this.mat(new THREE.MeshBasicMaterial({ color: '#c06bff' })),
      );
      brazier.position.y = 3.2;
      pGrp.add(col, cap, brazier);
      this.sanctumGroup.add(pGrp);
      this.collapsePillars.push({
        mesh: pGrp,
        basePos: pGrp.position.clone(),
        baseRot: pGrp.rotation.clone(),
        tiltDirX: tx,
        tiltDirZ: tz,
      });
    }

    // Fissure shatter ring beneath dais (glows bright in Scene 4)
    this.sanctumCrackMat = this.mat(
      new THREE.MeshBasicMaterial({
        color: '#ff4e2a',
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const crackRing = new THREE.Mesh(this.geo(new THREE.RingGeometry(2.6, 11.5, 36)), this.sanctumCrackMat);
    crackRing.rotation.x = -Math.PI / 2;
    crackRing.position.set(0, 1.38, -2.0);
    this.sanctumGroup.add(crackRing);

    // 4 Elemental Conduit Plinths & Energy Beams channeling into Malakor
    const conduitOffsets: Array<[number, number]> = [
      [-5.2, 2.2],
      [-3.8, -4.8],
      [3.8, -4.8],
      [5.2, 2.2],
    ];
    for (let i = 0; i < 4; i++) {
      const el = ELEMENT_ORDER[i];
      const cfg = ELEMENT_CONFIGS[el];
      const [ox, oz] = conduitOffsets[i];
      const ped = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.55, 0.72, 2.4, 8)), obsidianMat);
      ped.position.set(ox, 1.2, oz);
      this.sanctumGroup.add(ped);

      const orb = new THREE.Mesh(
        this.geo(new THREE.IcosahedronGeometry(0.56, 1)),
        this.mat(
          new THREE.MeshBasicMaterial({
            color: cfg.primaryHex,
          }),
        ),
      );
      orb.position.set(ox, 3.35, oz);
      this.sanctumGroup.add(orb);
      this.sanctumOrbs.push(orb);

      const beam = new THREE.Mesh(
        this.geo(new THREE.CylinderGeometry(0.11, 0.22, 1, 8, 1, true)),
        this.mat(
          new THREE.MeshBasicMaterial({
            color: cfg.secondaryHex,
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        ),
      );
      this.sanctumGroup.add(beam);
      this.sanctumBeams.push(beam);
    }

    // Sanctum dramatic point light
    this.sanctumLight = new THREE.PointLight('#b46cff', 6.5, 42, 1.2);
    this.sanctumLight.position.set(0, 5.2, 0.5);
    this.sanctumGroup.add(this.sanctumLight);

    // Malakor the Eternal (existing AAA boss rig)
    const look = this.ctx.getLook();
    const malakorSpec = BOSS_SPECS.malakor_king;
    const guardSpec = ENEMY_ARCHETYPES.elite_guard;
    this.malakorRig = new RpgEnemyRig(guardSpec, this.ctx.textures, look, malakorSpec);
    this.sanctumGroup.add(this.malakorRig.root);

    // 4 Elite Royal Citadel Guards flanking the throne aisle
    const guardSpots: Array<[number, number, number]> = [
      [-4.6, 5.8, -Math.PI * 0.42],
      [4.6, 5.8, Math.PI * 0.42],
      [-4.6, 9.6, -Math.PI * 0.42],
      [4.6, 9.6, Math.PI * 0.42],
    ];
    for (let i = 0; i < guardSpots.length; i++) {
      const [gx, gz, gyaw] = guardSpots[i];
      const gRig = new RpgEnemyRig(guardSpec, this.ctx.textures, look);
      gRig.sync(
        this.makeDummyEntity(900 + i, gx, 0.2, gz, gyaw, 'elite_guard', gRig),
        0,
        0.7,
      );
      this.sanctumGroup.add(gRig.root);
      this.guardRigs.push(gRig);
    }
  }

  private buildForgottenRuinChamber(): void {
    this.ruinGroup.position.copy(this.ruinCenter);
    this.root.add(this.ruinGroup);

    const stoneMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: '#4c525f',
        roughness: 0.88,
        metalness: 0.08,
        map: this.ctx.textures.masonryMap,
        bumpMap: this.ctx.textures.stoneBumpMap,
        bumpScale: 0.05,
      }),
    );
    const mossStoneMat = this.mat(
      new THREE.MeshStandardMaterial({
        color: '#3c4a46',
        roughness: 0.92,
        metalness: 0.04,
        map: this.ctx.textures.masonryMap,
        bumpMap: this.ctx.textures.stoneBumpMap,
        bumpScale: 0.05,
      }),
    );

    // Subterranean carved floor & descending outer plinth
    const floor = new THREE.Mesh(
      this.geo(new THREE.CylinderGeometry(11.5, 13.0, 5.2, 24)),
      stoneMat,
    );
    floor.position.y = -2.4;
    floor.receiveShadow = true;
    this.ruinGroup.add(floor);

    // Central Awakened Rune Altar
    const altar = new THREE.Mesh(
      this.geo(new THREE.CylinderGeometry(2.3, 2.7, 0.42, 16)),
      mossStoneMat,
    );
    altar.position.y = 0.21;
    altar.receiveShadow = true;
    this.ruinGroup.add(altar);

    // Enclosing subterranean cliff/vault dome opening to a skylight oculus overhead
    const archPositions = [0, 1, 2, 3, 4, 5];
    for (const idx of archPositions) {
      const ang = (idx / 6) * Math.PI * 2 + 0.3;
      // Leave +Z viewing corridor open for the camera!
      if (Math.sin(ang) > 0.72) continue;
      const arch = new THREE.Mesh(this.geo(new THREE.BoxGeometry(2.4, 9.6, 1.8)), mossStoneMat);
      arch.position.set(Math.cos(ang) * 9.8, 4.2, Math.sin(ang) * 9.8);
      arch.rotation.y = -ang;
      arch.rotation.z = 0.14;
      this.ruinGroup.add(arch);
    }

    // 4 Carved Elemental Rune Seal Pillars encircling the Awakened Altar
    const pillarAngles = [Math.PI * 0.78, Math.PI * 1.18, Math.PI * 1.82, Math.PI * 2.22];
    for (let i = 0; i < 4; i++) {
      const el = ELEMENT_ORDER[i];
      const cfg = ELEMENT_CONFIGS[el];
      const ang = pillarAngles[i];
      const px = Math.cos(ang) * 5.2;
      const pz = Math.sin(ang) * 5.2;

      const pillar = new THREE.Mesh(this.geo(new THREE.BoxGeometry(1.1, 4.4, 1.1)), stoneMat);
      pillar.position.set(px, 2.2, pz);
      pillar.rotation.y = -ang;
      this.ruinGroup.add(pillar);

      const runeMat = this.mat(
        new THREE.MeshStandardMaterial({
          color: cfg.primaryHex,
          emissive: cfg.primaryHex,
          emissiveIntensity: 0.12,
          roughness: 0.35,
          metalness: 0.25,
        }),
      );
      this.ruinRuneMats.push(runeMat);

      const runeBand = new THREE.Mesh(this.geo(new THREE.BoxGeometry(1.16, 1.5, 1.16)), runeMat);
      runeBand.position.set(px, 2.6, pz);
      runeBand.rotation.y = -ang;
      this.ruinGroup.add(runeBand);
    }

    // Skylight volumetric shaft of ancient dawn light
    this.ruinBeamMat = this.mat(
      new THREE.MeshBasicMaterial({
        color: '#a8d8ff',
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.ruinBeamMesh = new THREE.Mesh(
      this.geo(new THREE.CylinderGeometry(1.4, 3.9, 14.0, 20, 1, true)),
      this.ruinBeamMat,
    );
    this.ruinBeamMesh.position.set(0, 7.0, 0);
    this.ruinGroup.add(this.ruinBeamMesh);

    this.ruinLight = new THREE.PointLight('#9bd6ff', 3.4, 24, 1.4);
    this.ruinLight.position.set(0.6, 3.2, 2.4);
    this.ruinGroup.add(this.ruinLight);

    this.ruinRimLight = new THREE.PointLight('#ffbf6b', 2.4, 18, 1.4);
    this.ruinRimLight.position.set(-2.2, 2.8, -2.5);
    this.ruinGroup.add(this.ruinRimLight);
  }

  private makeDummyEntity(
    id: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    category: EnemyCategory,
    rig: RpgEnemyRig,
    isBoss = false,
  ): RpgEnemyEntity {
    return {
      id,
      kind: isBoss ? 'boss' : 'enemy',
      isPracticeBot: false,
      category,
      bossSpec: isBoss ? BOSS_SPECS.malakor_king : undefined,
      name: isBoss ? 'Malakor the Eternal' : 'Citadel Guard',
      level: 50,
      x,
      y,
      z,
      groundY: y,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw,
      spawnX: x,
      spawnZ: z,
      patrolAngle: yaw,
      lastSeenX: x,
      lastSeenZ: z,
      searchTimer: 0,
      hp: 1000,
      maxHp: 1000,
      ghostHp: 1000,
      stagger: 0,
      maxStagger: 100,
      phase: 1,
      alive: true,
      respawns: false,
      koTimer: 0,
      respawnTimer: 0,
      spawnAnim: 1,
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
      aiState: 'patrol',
      aiTimer: 0,
      alertTimer: 0,
      attackCooldown: 0,
      specialCooldown: 0,
      dodgeCooldown: 0,
      blockCooldown: 0,
      strafeDir: 1,
      comboRemain: 0,
      hasToken: false,
      hitDoneThisAttack: false,
      pendingSpecialKind: null,
      castingLabel: null,
      rig,
    };
  }

  update(
    elapsed: number,
    dt: number,
    realTime: number,
  ): {
    scene: OpeningSceneDef;
    fadeOpacity: number;
    showSanctum: boolean;
    heroPlacement: { x: number; y: number; z: number; yaw: number; visible: boolean; anim: Partial<HeroAnimInput> };
  } {
    const scene = getSceneAtTime(elapsed);
    const localT = elapsed - scene.startTime;
    const camPose = interpolateSceneCamera(scene, elapsed);

    // Smooth camera trauma shake during Scene 4 Cataclysm
    let shakeX = 0;
    let shakeY = 0;
    if (scene.sceneNumber === 4) {
      const intensity = Math.max(0.08, 1 - localT / 14) * 0.42;
      shakeX = Math.sin(realTime * 42) * intensity;
      shakeY = Math.cos(realTime * 53) * intensity * 0.75;
    }

    // Offset camera around Sanctum/Ruin actual terrain ground if elevation shifted
    let yOffset = 0;
    if (scene.sceneNumber === 3 || scene.sceneNumber === 4) {
      yOffset = this.sanctumCenter.y - 48;
    } else if (scene.sceneNumber === 6 || scene.sceneNumber === 7) {
      yOffset = this.ruinCenter.y - 20;
    }

    this.ctx.camera.position.set(camPose.pos[0] + shakeX, camPose.pos[1] + yOffset + shakeY, camPose.pos[2]);
    this.ctx.camera.lookAt(camPose.lookAt[0], camPose.lookAt[1] + yOffset, camPose.lookAt[2]);
    if (Math.abs(this.ctx.camera.fov - camPose.fov) > 0.05) {
      this.ctx.camera.fov = camPose.fov;
      this.ctx.camera.updateProjectionMatrix();
    }

    // Stage visibility toggles so distant assets aren't wasted
    const showSanctum = scene.sceneNumber === 3 || scene.sceneNumber === 4;
    const showRuin = scene.sceneNumber === 6 || scene.sceneNumber === 7;
    this.sanctumGroup.visible = showSanctum;
    this.ruinGroup.visible = showRuin;

    // Scene 2: Dynamic 4-element VFX showcase bursts across Dragonspine, Floating Isles, Sunfall & Sunken Abyss
    this.vfxSpawnAccum += dt;
    if (scene.sceneNumber === 2 && this.vfxSpawnAccum >= 0.48) {
      this.vfxSpawnAccum = 0;
      const el = getScene2ElementAtLocalTime(localT);
      const baseY = this.ctx.getVfxBaseY();
      const target =
        el === 'fire'
          ? { x: -16, y: 46, z: -276 }
          : el === 'air'
            ? { x: 248, y: 90, z: -156 }
            : el === 'stone'
              ? { x: 255, y: 24, z: 168 }
              : { x: -250, y: 6, z: 148 };
      const cfg = ELEMENT_CONFIGS[el];
      this.ctx.vfx.spawnRing(
        target.x,
        target.y - baseY,
        target.z,
        cfg.primaryHex,
        1.2,
        14.0,
        0.95,
        0.55,
        0.95,
      );
      this.ctx.vfx.emitBurst(target.x, target.y - baseY + 2.5, target.z, 18, [cfg.primaryHex, cfg.secondaryHex, cfg.coreHex], {
        speedMin: 4,
        speedMax: 16,
        upMin: 4,
        upMax: 18,
        gravity: el === 'air' ? 2 : -4,
        sizeStart: 1.4,
      });
    }

    // Scene 3 & 4: Malakor Throne & Cataclysm Choreography
    if (showSanctum && this.malakorRig) {
      const malakorPose =
        scene.sceneNumber === 3
          ? localT < 13.0
            ? 'throne_command'
            : 'absorb_four'
          : localT < 5.5
            ? 'absorb_four'
            : 'recoil';

      const malakorEnt = this.makeDummyEntity(
        999,
        0,
        1.32,
        -2.2,
        Math.PI,
        'elite_guard',
        this.malakorRig,
        true,
      );
      this.malakorRig.sync(malakorEnt, realTime, 1.0, malakorPose);

      for (let i = 0; i < this.guardRigs.length; i++) {
        const gx = i % 2 === 0 ? -4.6 : 4.6;
        const gz = i < 2 ? 5.8 : 9.6;
        const gyaw = i % 2 === 0 ? -Math.PI * 0.42 : Math.PI * 0.42;
        const ent = this.makeDummyEntity(900 + i, gx, 0.2, gz, gyaw, 'elite_guard', this.guardRigs[i]);
        this.guardRigs[i].sync(ent, realTime, 0.7);
      }

      // Elemental conduit beams surging into Malakor's raised gauntlets
      const targetHand = new THREE.Vector3(0, 4.1, -2.0);
      for (let i = 0; i < 4; i++) {
        const orb = this.sanctumOrbs[i];
        const beam = this.sanctumBeams[i];
        const start = orb.position;
        const shatterFactor = scene.sceneNumber === 4 ? Math.min(1, localT / 4.0) : 0;
        orb.rotation.y = realTime * 2.5 + i;
        orb.scale.setScalar(1 + Math.sin(realTime * 8 + i) * 0.14 + (scene.sceneNumber === 3 ? 0.2 : 0));

        const visible = scene.sceneNumber === 3 ? localT > 3.0 : localT < 6.0;
        beam.visible = visible;
        if (visible) {
          const mid = start.clone().lerp(targetHand, 0.5);
          const dist = start.distanceTo(targetHand);
          beam.position.copy(mid);
          beam.scale.set(
            (scene.sceneNumber === 3 ? 1.15 : 2.1) * (1 - shatterFactor * 0.35),
            dist,
            (scene.sceneNumber === 3 ? 1.15 : 2.1) * (1 - shatterFactor * 0.35),
          );
          beam.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            targetHand.clone().sub(start).normalize(),
          );
        }
      }

      // Scene 4 Collapse & Explosion VFX
      if (scene.sceneNumber === 4) {
        const colProgress = Math.min(1, Math.max(0, (localT - 3.5) / 10));
        this.sanctumCrackMat.opacity = Math.min(0.9, localT * 0.25) * (0.7 + Math.sin(realTime * 12) * 0.3);
        this.sanctumLight.intensity = 6.5 + Math.sin(realTime * 24) * 5.0;
        this.sanctumLight.color.set(localT < 5.5 ? '#ff7a3c' : '#a84cff');
        for (const p of this.collapsePillars) {
          p.mesh.rotation.x = p.baseRot.x + p.tiltDirZ * colProgress * 0.58;
          p.mesh.rotation.z = p.baseRot.z - p.tiltDirX * colProgress * 0.58;
        }
        if (this.vfxSpawnAccum >= 0.34) {
          this.vfxSpawnAccum = 0;
          const baseY = this.ctx.getVfxBaseY();
          const rx = this.sanctumCenter.x + (Math.random() - 0.5) * 14;
          const rz = this.sanctumCenter.z + (Math.random() - 0.5) * 14;
          this.ctx.vfx.spawnRing(rx, this.sanctumCenter.y + 1.5 - baseY, rz, '#ff5b2a', 0.8, 12.5, 0.72, 0.4, 0.95);
          this.ctx.vfx.emitBurst(rx, this.sanctumCenter.y + 2.5 - baseY, rz, 14, ['#ff4824', '#c070ff', '#ffbe55'], {
            speedMin: 4,
            speedMax: 15,
            upMin: 6,
            upMax: 16,
            gravity: -6,
            sizeStart: 1.25,
          });
        }
      } else {
        this.sanctumCrackMat.opacity = 0;
        this.sanctumLight.intensity = 6.0 + Math.sin(realTime * 4) * 1.1;
        this.sanctumLight.color.set('#b46cff');
        for (const p of this.collapsePillars) {
          p.mesh.rotation.copy(p.baseRot);
        }
      }
    }

    // Scene 6 & 7: Subterranean Ruin Chamber lighting & sequential 4-element rune ignition
    if (showRuin) {
      for (let i = 0; i < this.ruinRuneMats.length; i++) {
        let glow = 0.08;
        if (scene.sceneNumber === 6) {
          const threshold = 2.0 + i * 2.6;
          glow = localT >= threshold ? Math.min(1.6, (localT - threshold) * 0.7) : 0.08;
        } else {
          glow = 1.65 + Math.sin(realTime * 3.2 + i) * 0.25;
        }
        this.ruinRuneMats[i].emissiveIntensity = glow;
      }

      const chamberWarmth = scene.sceneNumber === 7 ? Math.min(1, localT / 8) : Math.min(0.6, localT / 14);
      this.ruinBeamMat.opacity = 0.1 + chamberWarmth * 0.16;
      this.ruinLight.intensity = 2.4 + chamberWarmth * 4.2;
      this.ruinRimLight.intensity = 1.6 + chamberWarmth * 3.4;

      // Swirling elemental awakening motes around the Hero's gauntlet & shoulders in Scene 7
      if (scene.sceneNumber === 7 && this.vfxSpawnAccum >= 0.22) {
        this.vfxSpawnAccum = 0;
        const baseY = this.ctx.getVfxBaseY();
        const el = ELEMENT_ORDER[Math.floor(localT * 1.4) % 4];
        const cfg = ELEMENT_CONFIGS[el];
        this.ctx.vfx.emitBurst(
          this.ruinCenter.x + (Math.random() - 0.5) * 1.1,
          this.ruinCenter.y + 1.15 - baseY,
          this.ruinCenter.z + 0.35,
          5,
          [cfg.primaryHex, cfg.secondaryHex],
          {
            speedMin: 0.4,
            speedMax: 1.8,
            upMin: 0.8,
            upMax: 2.6,
            gravity: 0.4,
            sizeStart: 0.32,
          },
        );
      }
    }

    // Hero positioning & awakening pose during Scene 7
    const heroVisible = scene.sceneNumber === 7;
    let heroPose: 'awakened_rest' | 'awakened_rise' | undefined;
    let eyelidClosed: number | undefined;
    if (heroVisible) {
      if (localT < 12.2) {
        heroPose = 'awakened_rest';
        // Slowly open eyes across 6.5s -> 10.2s inside Scene 7
        if (localT < 6.5) {
          eyelidClosed = 1.0;
        } else if (localT < 10.2) {
          const u = (localT - 6.5) / 3.7;
          eyelidClosed = 1 - u * u * (3 - 2 * u);
        } else {
          eyelidClosed = 0.0;
        }
      } else {
        heroPose = 'awakened_rise';
        eyelidClosed = 0.0;
      }
    }

    return {
      scene,
      fadeOpacity: computeSceneFadeOpacity(scene, elapsed),
      showSanctum,
      heroPlacement: {
        x: this.ruinCenter.x,
        y: this.ruinCenter.y + 0.42,
        z: this.ruinCenter.z,
        yaw: Math.PI, // face +Z toward camera
        visible: heroVisible,
        anim: {
          cinematicPose: heroPose,
          cinematicEyelidClosed: eyelidClosed,
          isTitleShowcase: false,
        },
      },
    };
  }

  dispose(): void {
    this.malakorRig?.dispose();
    for (const g of this.guardRigs) g.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.ctx.scene.remove(this.root);
  }
}
