import * as THREE from 'three';
import { ELEMENT_CONFIGS } from './combatMath';
import {
  createFireShaderMaterial,
  createRingPulseMaterial,
  createWaterShaderMaterial,
  createWindShaderMaterial,
} from './shaders';
import type { ProceduralTexturePack } from './textures';
import type { ElementType, ReactionType, VisualLook } from './types';

interface ParticleSlot {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  sizeStart: number;
  sizeEnd: number;
  rx: number;
  ry: number;
  vrx: number;
  vry: number;
  r: number;
  g: number;
  b: number;
}

interface RingEffect {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  maxOpacity: number;
}

interface FlashLightSlot {
  light: THREE.PointLight;
  age: number;
  life: number;
  peak: number;
}

interface GroundReactionZone {
  group: THREE.Group;
  age: number;
  life: number;
  maxScale: number;
  element: ElementType;
  mats: THREE.Material[];
}

interface AwakeningCrystalSlot {
  id: string;
  element: ElementType;
  group: THREE.Group;
  core: THREE.Mesh;
  halo: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  mats: THREE.Material[];
}

export interface HitQuery {
  element: ElementType;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  radius: number;
  damage: number;
  knockback: number;
  lift: number;
  pullStrength?: number;
  hitstop: number;
  trauma: number;
  heavy: boolean;
  comboStep: number;
  hitSet: Set<number>;
}

interface ActiveSpell {
  kind:
    | 'fireball'
    | 'fire_pillar'
    | 'meteor'
    | 'wind_blade'
    | 'tornado'
    | 'wind_dome'
    | 'rock_spire'
    | 'boulder'
    | 'water_lash'
    | 'tidal_wave'
    | 'maelstrom'
    | 'bot_orb';
  group: THREE.Group;
  age: number;
  life: number;
  delay: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  dirX: number;
  dirZ: number;
  targetX: number;
  targetZ: number;
  radius: number;
  height: number;
  damage: number;
  knockback: number;
  lift: number;
  hitstop: number;
  trauma: number;
  comboStep: number;
  pierce: boolean;
  triggered: boolean;
  tickAccum: number;
  hitSet: Set<number>;
  extraMats: THREE.Material[];
}

export interface VfxCallbacks {
  onHitArea: (query: HitQuery) => boolean;
  onImpactSound: (element: ElementType, heavy: boolean) => void;
  onAddTrauma: (amount: number) => void;
  onAddHitstop: (duration: number) => void;
  onBotOrbHitPlayer: (x: number, y: number, z: number, radius: number, damage: number) => boolean;
}

const MAX_PARTICLES = 560;
const MAX_GROUND_ZONES = 14;
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export class ElementalVfxEngine {
  readonly group = new THREE.Group();
  private look: VisualLook = 'cel';
  private time = 0;

  private readonly particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly rings: RingEffect[] = [];
  private readonly groundZones: GroundReactionZone[] = [];
  private readonly awakeningCrystals: AwakeningCrystalSlot[] = [];
  private readonly spells: ActiveSpell[] = [];
  private readonly lights: FlashLightSlot[] = [];

  // Shared reusable geometries & shader materials
  private readonly sphereGeo = new THREE.SphereGeometry(1, 14, 10);
  private readonly coreGeo = new THREE.IcosahedronGeometry(0.58, 1);
  private readonly crescentGeo = new THREE.TorusGeometry(1.5, 0.24, 6, 18, Math.PI * 0.92);
  private readonly funnelGeo = new THREE.CylinderGeometry(1.85, 0.35, 1, 16, 1, true);
  private readonly ringPlaneGeo = new THREE.PlaneGeometry(2, 2);
  private readonly pillarGeo = new THREE.ConeGeometry(0.92, 1, 6);
  private readonly rockSpireGeo = new THREE.ConeGeometry(0.76, 1, 5);
  private readonly boulderGeo = new THREE.DodecahedronGeometry(1.25, 0);
  private readonly bandGeo = new THREE.TorusGeometry(1.18, 0.09, 6, 14);
  private readonly waveGeo: THREE.BufferGeometry;
  private readonly waterDropGeo = new THREE.ConeGeometry(0.55, 2.2, 8);
  private readonly botOrbGeo = new THREE.OctahedronGeometry(0.42, 1);

  private readonly fireMat: THREE.ShaderMaterial;
  private readonly windMat: THREE.ShaderMaterial;
  private readonly waterMat: THREE.ShaderMaterial;
  private readonly fireCoreMat = new THREE.MeshBasicMaterial({
    color: '#fff6d1',
    transparent: true,
    opacity: 0.96,
  });
  private readonly rockCelMat: THREE.MeshToonMaterial;
  private readonly rockPbrMat: THREE.MeshStandardMaterial;
  private readonly fissureGlowMat = new THREE.MeshBasicMaterial({
    color: '#ffbe55',
    transparent: true,
    opacity: 0.92,
  });
  private readonly waterFoamMat = new THREE.MeshBasicMaterial({
    color: '#e8fbff',
    transparent: true,
    opacity: 0.85,
  });
  private readonly botOrbMat = new THREE.MeshBasicMaterial({
    color: '#ff5247',
  });
  private readonly botOrbHaloMat = new THREE.MeshBasicMaterial({
    color: '#ffb07c',
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  constructor(
    private readonly scene: THREE.Scene,
    textures: ProceduralTexturePack,
    private readonly callbacks: VfxCallbacks,
  ) {
    this.ringPlaneGeo.rotateX(-Math.PI / 2);
    this.crescentGeo.rotateX(Math.PI / 2);
    this.crescentGeo.rotateY(-Math.PI * 0.46);
    this.rockSpireGeo.translate(0, 0.5, 0);
    this.pillarGeo.translate(0, 0.5, 0);
    this.waterDropGeo.rotateX(-Math.PI / 2);
    this.waveGeo = this.buildBreakingWaveGeometry();

    this.fireMat = createFireShaderMaterial();
    this.windMat = createWindShaderMaterial();
    this.waterMat = createWaterShaderMaterial();

    this.rockCelMat = new THREE.MeshToonMaterial({
      color: '#6e604f',
      gradientMap: textures.toonGradient,
    });
    this.rockPbrMat = new THREE.MeshStandardMaterial({
      color: '#3c3936',
      bumpMap: textures.stoneBumpMap,
      bumpScale: 0.24,
      roughness: 0.82,
      metalness: 0.16,
      flatShading: true,
    });

    // Zero-GC pooled InstancedMesh particle buffer
    const pGeo = new THREE.OctahedronGeometry(0.24, 0);
    const pMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.92,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    _dummy.scale.setScalar(0);
    _dummy.updateMatrix();
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        age: 0,
        life: 0.5,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
        drag: 0.96,
        sizeStart: 1,
        sizeEnd: 0,
        rx: 0,
        ry: 0,
        vrx: 0,
        vry: 0,
        r: 1,
        g: 1,
        b: 1,
      });
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _color.setRGB(1, 1, 1));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.particleMesh);

    // Reusable pool of 4 dynamic unshadowed combat PointLights
    for (let i = 0; i < 4; i++) {
      const light = new THREE.PointLight('#ff8833', 0, 22, 1.7);
      light.position.set(0, -40, 0);
      this.group.add(light);
      this.lights.push({ light, age: 1, life: 1, peak: 0 });
    }

    this.scene.add(this.group);
  }

  private buildBreakingWaveGeometry(): THREE.BufferGeometry {
    // Sculpted curling ocean wave arc across width X = -3.4..3.4
    const segW = 14;
    const segH = 10;
    const width = 6.8;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let j = 0; j <= segH; j++) {
      const v = j / segH;
      const curlAngle = v * Math.PI * 0.95;
      const y = Math.sin(curlAngle) * 2.55 + v * 0.65;
      const z = Math.cos(curlAngle) * 1.15 - v * 1.25;
      for (let i = 0; i <= segW; i++) {
        const u = i / segW;
        const x = (u - 0.5) * width;
        const arcZ = (Math.pow((u - 0.5) * 2, 2)) * 1.15;
        const edgeH = 1 - Math.pow((u - 0.5) * 2, 2) * 0.42;
        positions.push(x, y * edgeH, z + arcZ);
        uvs.push(u, v);
      }
    }

    for (let j = 0; j < segH; j++) {
      for (let i = 0; i < segW; i++) {
        const a = j * (segW + 1) + i;
        const b = a + 1;
        const c = a + segW + 1;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  applyLook(look: VisualLook): void {
    this.look = look;
    const s = look === 'cel' ? 1.0 : 0.0;
    this.fireMat.uniforms.uStylized.value = s;
    this.waterMat.uniforms.uStylized.value = s;
  }

  spawnFlashLight(x: number, y: number, z: number, colorHex: string, peak: number, life: number): void {
    let slot = this.lights[0];
    let bestScore = -1;
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i];
      const rem = 1 - l.age / Math.max(0.01, l.life);
      if (rem <= 0) {
        slot = l;
        break;
      }
      const score = 1 - rem;
      if (score > bestScore) {
        bestScore = score;
        slot = l;
      }
    }
    slot.light.position.set(x, y, z);
    slot.light.color.set(colorHex);
    slot.peak = this.look === 'pbr' ? peak * 1.55 : peak * 0.9;
    slot.life = life;
    slot.age = 0;
  }

  spawnRing(
    x: number,
    y: number,
    z: number,
    colorHex: string,
    startScale: number,
    endScale: number,
    life: number,
    thickness = 0.18,
    maxOpacity = 0.92,
    tiltX = 0,
    tiltZ = 0,
  ): void {
    const mat = createRingPulseMaterial(colorHex);
    mat.uniforms.uThickness.value = thickness;
    mat.uniforms.uOpacity.value = maxOpacity;
    const mesh = new THREE.Mesh(this.ringPlaneGeo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(tiltX, Math.random() * Math.PI * 2, tiltZ);
    mesh.scale.setScalar(startScale);
    this.group.add(mesh);
    this.rings.push({ mesh, mat, age: 0, life, startScale, endScale, maxOpacity });
  }

  emitBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    colors: string[],
    opts: {
      speedMin?: number;
      speedMax?: number;
      upMin?: number;
      upMax?: number;
      gravity?: number;
      drag?: number;
      lifeMin?: number;
      lifeMax?: number;
      sizeStart?: number;
      sizeEnd?: number;
      spread?: number;
    } = {},
  ): void {
    const {
      speedMin = 2.5,
      speedMax = 8.5,
      upMin = 1.0,
      upMax = 6.0,
      gravity = 11,
      drag = 0.95,
      lifeMin = 0.25,
      lifeMax = 0.58,
      sizeStart = 0.9,
      sizeEnd = 0.05,
      spread = 0.35,
    } = opts;

    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const ang = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const hex = colors[i % colors.length];
      _color.set(hex);

      p.active = true;
      p.age = 0;
      p.life = lifeMin + Math.random() * (lifeMax - lifeMin);
      p.x = x + (Math.random() - 0.5) * spread;
      p.y = Math.max(0.08, y + (Math.random() - 0.5) * spread);
      p.z = z + (Math.random() - 0.5) * spread;
      p.vx = Math.cos(ang) * spd;
      p.vy = upMin + Math.random() * (upMax - upMin);
      p.vz = Math.sin(ang) * spd;
      p.gravity = gravity;
      p.drag = drag;
      p.sizeStart = sizeStart * (0.72 + Math.random() * 0.56);
      p.sizeEnd = sizeEnd;
      p.rx = Math.random() * Math.PI;
      p.ry = Math.random() * Math.PI;
      p.vrx = (Math.random() - 0.5) * 12;
      p.vry = (Math.random() - 0.5) * 12;
      p.r = _color.r;
      p.g = _color.g;
      p.b = _color.b;
    }
  }

  private paletteFor(el: ElementType): string[] {
    if (el === 'fire') return ['#ff4d12', '#ff8b24', '#ffd85e', '#fff6d1'];
    if (el === 'air') return ['#2be0cf', '#8bfaf0', '#e8fffe'];
    if (el === 'stone') return ['#877865', '#c98a36', '#f2cb7e', '#595047'];
    return ['#0e8ce0', '#2cc4ff', '#a8eeff', '#f0fcff'];
  }

  spawnElementSwitch(x: number, y: number, z: number, element: ElementType): void {
    const cfg = ELEMENT_CONFIGS[element];
    this.spawnRing(x, y + 0.08, z, cfg.primaryHex, 0.55, 3.6, 0.42, 0.24, 0.95);
    this.spawnRing(x, y + 1.05, z, cfg.secondaryHex, 0.35, 2.3, 0.36, 0.16, 0.78);
    this.emitBurst(x, y + 1.0, z, 18, this.paletteFor(element), {
      speedMin: 2.8,
      speedMax: 7.4,
      upMin: 1.8,
      upMax: 5.5,
      gravity: element === 'stone' ? 14 : -1.8,
      sizeStart: 0.75,
    });
    this.spawnFlashLight(x, y + 1.4, z, cfg.primaryHex, 7.5, 0.38);
  }

  spawnDashTrail(x: number, y: number, z: number, element: ElementType): void {
    this.emitBurst(x, y + 0.85, z, 4, this.paletteFor(element), {
      speedMin: 0.8,
      speedMax: 2.6,
      upMin: 0.4,
      upMax: 2.4,
      gravity: element === 'stone' ? 12 : -0.8,
      lifeMin: 0.18,
      lifeMax: 0.34,
      sizeStart: 0.82,
      spread: 0.55,
    });
  }

  spawnFootDust(x: number, z: number, element: ElementType): void {
    this.emitBurst(x, 0.12, z, 3, this.paletteFor(element), {
      speedMin: 0.8,
      speedMax: 2.2,
      upMin: 0.6,
      upMax: 1.8,
      gravity: 5,
      lifeMin: 0.16,
      lifeMax: 0.28,
      sizeStart: 0.42,
      spread: 0.3,
    });
  }

  spawnChargeMotes(x: number, y: number, z: number, element: ElementType): void {
    const colors = this.paletteFor(element);
    this.emitBurst(x, y, z, 3, colors, {
      speedMin: 0.35,
      speedMax: 1.4,
      upMin: element === 'stone' ? -0.4 : 0.8,
      upMax: 2.8,
      gravity: element === 'stone' ? 3.5 : -1.5,
      lifeMin: 0.14,
      lifeMax: 0.28,
      sizeStart: 0.48,
      sizeEnd: 0.04,
      spread: 0.28,
    });
  }

  spawnGroundReactionZone(
    x: number,
    y: number,
    z: number,
    element: ElementType,
    radius = 2.6,
    life = 4.2,
  ): void {
    if (this.groundZones.length >= MAX_GROUND_ZONES) {
      const oldest = this.groundZones.shift()!;
      this.group.remove(oldest.group);
      for (const m of oldest.mats) m.dispose();
    }

    const g = new THREE.Group();
    const mats: THREE.Material[] = [];
    const gy = Math.max(0.05, y);
    g.position.set(x, gy, z);
    g.rotation.y = Math.random() * Math.PI * 2;

    if (element === 'fire') {
      const charMat = new THREE.MeshBasicMaterial({
        color: '#1b0d08',
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
      });
      const charDisk = new THREE.Mesh(this.ringPlaneGeo, charMat);
      charDisk.scale.setScalar(radius * 0.96);
      const emberMat = new THREE.MeshBasicMaterial({
        color: '#ff6a1f',
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const emberRing = new THREE.Mesh(new THREE.RingGeometry(radius * 0.46, radius * 0.88, 20), emberMat);
      emberRing.rotation.x = -Math.PI / 2;
      emberRing.position.y = 0.02;
      g.add(charDisk, emberRing);
      mats.push(charMat, emberMat);
    } else if (element === 'air') {
      const windSwirlMat = new THREE.MeshBasicMaterial({
        color: '#6ff7eb',
        transparent: true,
        opacity: 0.44,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const outer = new THREE.Mesh(new THREE.RingGeometry(radius * 0.56, radius * 0.96, 22), windSwirlMat);
      outer.rotation.x = -Math.PI / 2;
      const inner = new THREE.Mesh(new THREE.RingGeometry(radius * 0.18, radius * 0.36, 16), windSwirlMat);
      inner.rotation.x = -Math.PI / 2;
      inner.position.y = 0.03;
      g.add(outer, inner);
      mats.push(windSwirlMat);
    } else if (element === 'stone') {
      const craterMat = new THREE.MeshBasicMaterial({
        color: '#2e2721',
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const fissureMat = new THREE.MeshBasicMaterial({
        color: '#f2b84b',
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const base = new THREE.Mesh(this.ringPlaneGeo, craterMat);
      base.scale.setScalar(radius * 0.92);
      const crack = new THREE.Mesh(new THREE.RingGeometry(radius * 0.34, radius * 0.52, 7), fissureMat);
      crack.rotation.x = -Math.PI / 2;
      crack.position.y = 0.02;
      g.add(base, crack);
      mats.push(craterMat, fissureMat);
    } else {
      const puddleMat = new THREE.MeshBasicMaterial({
        color: '#1b8ce0',
        transparent: true,
        opacity: 0.54,
        depthWrite: false,
      });
      const foamMat = new THREE.MeshBasicMaterial({
        color: '#b8f3ff',
        transparent: true,
        opacity: 0.58,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const disk = new THREE.Mesh(this.ringPlaneGeo, puddleMat);
      disk.scale.setScalar(radius);
      const foam = new THREE.Mesh(new THREE.RingGeometry(radius * 0.82, radius * 1.0, 22), foamMat);
      foam.rotation.x = -Math.PI / 2;
      foam.position.y = 0.02;
      g.add(disk, foam);
      mats.push(puddleMat, foamMat);
    }

    this.group.add(g);
    this.groundZones.push({ group: g, age: 0, life, maxScale: 1, element, mats });
  }

  spawnAwakeningSpectacle(
    element: ElementType,
    heroX: number,
    heroY: number,
    heroZ: number,
    bossX: number,
    bossY: number,
    bossZ: number,
    stage: 'dissolve' | 'reveal',
  ): void {
    const cfg = ELEMENT_CONFIGS[element];
    const colors = this.paletteFor(element);
    if (stage === 'dissolve') {
      // Converging stream particles flowing from defeated boss toward the hero
      for (let i = 0; i < 4; i++) {
        const frac = Math.random();
        const sx = bossX + (heroX - bossX) * frac + (Math.random() - 0.5) * 1.4;
        const sy = bossY + (heroY + 1.2 - bossY) * frac + Math.sin(frac * Math.PI) * 1.8;
        const sz = bossZ + (heroZ - bossZ) * frac + (Math.random() - 0.5) * 1.4;
        this.emitBurst(sx, sy, sz, 2, colors, {
          speedMin: 0.8,
          speedMax: 2.6,
          upMin: 0.4,
          upMax: 2.2,
          gravity: -1.6,
          lifeMin: 0.25,
          lifeMax: 0.52,
          sizeStart: 0.95,
          spread: 0.45,
        });
      }
      if (Math.random() < 0.26) {
        this.spawnRing(heroX, Math.max(0.15, heroY + 0.15), heroZ, cfg.primaryHex, 3.8, 0.5, 0.55, 0.18, 0.78);
        this.spawnFlashLight(heroX, heroY + 1.8, heroZ, cfg.primaryHex, 10, 0.35);
      }
    } else {
      // Ascending nova burst around awakened hero
      this.spawnRing(heroX, Math.max(0.18, heroY + 0.18), heroZ, cfg.primaryHex, 0.6, 11.5, 0.75, 0.26, 1.0);
      this.spawnRing(heroX, heroY + 1.5, heroZ, cfg.secondaryHex, 0.4, 8.2, 0.62, 0.2, 0.92);
      this.emitBurst(heroX, heroY + 1.4, heroZ, 38, colors, {
        speedMin: 4.5,
        speedMax: 15.5,
        upMin: 3.5,
        upMax: 14.0,
        gravity: element === 'stone' ? 10 : -1.5,
        lifeMin: 0.45,
        lifeMax: 0.95,
        sizeStart: 1.45,
        spread: 1.1,
      });
      this.spawnFlashLight(heroX, heroY + 2.6, heroZ, cfg.primaryHex, 20, 0.85);
    }
  }

  spawnAwakeningCrystal(id: string, element: ElementType, x: number, y: number, z: number): void {
    const cfg = ELEMENT_CONFIGS[element];
    const g = new THREE.Group();
    const coreMat = new THREE.MeshStandardMaterial({
      color: cfg.primaryHex,
      emissive: cfg.primaryHex,
      emissiveIntensity: 1.4,
      roughness: 0.18,
      metalness: 0.45,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: cfg.secondaryHex,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), coreMat);
    core.position.y = 1.9;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.08, 8, 24), haloMat);
    halo.position.y = 1.9;
    halo.rotation.x = Math.PI * 0.35;
    const baseRing = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.65, 24), haloMat);
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.08;
    g.add(core, halo, baseRing);
    g.position.set(x, y, z);
    this.group.add(g);
    this.awakeningCrystals.push({
      id,
      element,
      group: g,
      core,
      halo,
      x,
      y,
      z,
      mats: [coreMat, haloMat],
    });
    this.spawnRing(x, y + 0.14, z, cfg.primaryHex, 0.4, 3.8, 0.55, 0.24, 0.95);
  }

  checkAwakeningCrystalHit(
    x: number,
    z: number,
    radius: number,
    element: ElementType,
  ): { hit: boolean; wrongElement: boolean; remaining: number; crystalPos?: { x: number; y: number; z: number } } {
    for (let i = 0; i < this.awakeningCrystals.length; i++) {
      const c = this.awakeningCrystals[i];
      if (Math.hypot(c.x - x, c.z - z) <= radius + 1.45) {
        if (c.element !== element) {
          return {
            hit: false,
            wrongElement: true,
            remaining: this.awakeningCrystals.length,
            crystalPos: { x: c.x, y: c.y, z: c.z },
          };
        }
        const cfg = ELEMENT_CONFIGS[c.element];
        this.spawnRing(c.x, c.y + 1.4, c.z, cfg.primaryHex, 0.6, 6.2, 0.52, 0.26, 1.0);
        this.emitBurst(c.x, c.y + 1.8, c.z, 26, this.paletteFor(c.element), {
          speedMin: 4,
          speedMax: 13,
          upMin: 3,
          upMax: 11,
          gravity: 8,
          sizeStart: 1.25,
        });
        this.spawnGroundReactionZone(c.x, c.y + 0.06, c.z, c.element, 2.8, 4.5);
        this.spawnFlashLight(c.x, c.y + 2.0, c.z, cfg.primaryHex, 14, 0.45);
        this.group.remove(c.group);
        for (const m of c.mats) m.dispose();
        this.awakeningCrystals.splice(i, 1);
        return {
          hit: true,
          wrongElement: false,
          remaining: this.awakeningCrystals.length,
          crystalPos: { x: c.x, y: c.y, z: c.z },
        };
      }
    }
    return { hit: false, wrongElement: false, remaining: this.awakeningCrystals.length };
  }

  getAwakeningCrystalPositions(): Array<{ x: number; y: number; z: number; element: ElementType }> {
    return this.awakeningCrystals.map((c) => ({ x: c.x, y: c.y, z: c.z, element: c.element }));
  }

  clearAwakeningCrystals(): void {
    for (const c of this.awakeningCrystals) {
      this.group.remove(c.group);
      for (const m of c.mats) m.dispose();
    }
    this.awakeningCrystals.length = 0;
  }

  spawnReactionBurst(x: number, y: number, z: number, type: ReactionType): void {
    if (type === 'vaporize') {
      this.spawnRing(x, y + 0.3, z, '#fff2df', 0.8, 5.8, 0.46, 0.28, 1);
      this.emitBurst(x, y + 1.0, z, 28, ['#ffffff', '#ffe4c4', '#c9f2ff'], {
        speedMin: 3.5,
        speedMax: 11,
        upMin: 3,
        upMax: 9,
        gravity: -2.2,
        sizeStart: 1.45,
        lifeMax: 0.68,
      });
      this.spawnGroundReactionZone(x, 0.06, z, 'water', 3.0, 4.0);
      this.spawnFlashLight(x, y + 1.5, z, '#ffe6c7', 14, 0.45);
    } else if (type === 'firestorm') {
      this.spawnRing(x, 0.14, z, '#ff6d1f', 0.9, 7.2, 0.5, 0.24, 1);
      this.spawnRing(x, y + 1.2, z, '#7af5e8', 0.7, 5.6, 0.44, 0.18, 0.9);
      this.emitBurst(x, y + 1.0, z, 32, ['#ff5212', '#ffbe3d', '#8cf7ec'], {
        speedMin: 5,
        speedMax: 13.5,
        upMin: 4.5,
        upMax: 11.5,
        gravity: 2,
        sizeStart: 1.3,
      });
      this.spawnGroundReactionZone(x, 0.06, z, 'fire', 3.4, 4.4);
      this.spawnFlashLight(x, y + 2, z, '#ff8636', 16, 0.5);
    } else if (type === 'shatter') {
      this.spawnRing(x, y + 0.2, z, '#9beeff', 0.6, 5.4, 0.4, 0.22, 1);
      this.emitBurst(x, y + 1.1, z, 30, ['#9beeff', '#ffffff', '#e8b65d'], {
        speedMin: 6,
        speedMax: 14,
        upMin: 3,
        upMax: 10,
        gravity: 19,
        sizeStart: 1.18,
      });
      this.spawnGroundReactionZone(x, 0.06, z, 'stone', 3.0, 4.2);
      this.spawnFlashLight(x, y + 1.6, z, '#9beeff', 14, 0.4);
    } else {
      // Meteor Slam
      this.spawnRing(x, 0.12, z, '#f2b84b', 0.8, 6.8, 0.48, 0.3, 1);
      this.emitBurst(x, 0.4, z, 32, ['#f2b84b', '#877865', '#fff2cf'], {
        speedMin: 5,
        speedMax: 14.5,
        upMin: 3.5,
        upMax: 10,
        gravity: 22,
        sizeStart: 1.32,
      });
      this.spawnGroundReactionZone(x, 0.06, z, 'stone', 3.6, 4.8);
      this.spawnFlashLight(x, 1.2, z, '#f2b84b', 16, 0.45);
    }
  }

  castPower(
    element: ElementType,
    slot: 'primary' | 'burst' | 'ultimate',
    origin: THREE.Vector3,
    dirX: number,
    dirZ: number,
    targetX: number,
    targetZ: number,
    comboStep: number,
  ): void {
    const spec = ELEMENT_CONFIGS[element].abilities[slot];
    const yaw = Math.atan2(dirX, dirZ);
    const scaleBoost = comboStep === 2 && slot === 'primary' ? 1.38 : 1.0;

    if (element === 'fire') {
      if (slot === 'primary') {
        const g = new THREE.Group();
        const ball = new THREE.Mesh(this.sphereGeo, this.fireMat);
        ball.scale.setScalar(0.56 * scaleBoost);
        const core = new THREE.Mesh(this.coreGeo, this.fireCoreMat);
        core.scale.setScalar(0.55 * scaleBoost);
        const halo = new THREE.Mesh(this.crescentGeo, this.fireMat);
        halo.scale.setScalar(0.58 * scaleBoost);
        g.add(ball, core, halo);
        g.position.copy(origin);
        this.group.add(g);

        const speed = comboStep === 2 ? 30 : 27;
        this.spells.push({
          kind: 'fireball',
          group: g,
          age: 0,
          life: 1.25,
          delay: 0,
          x: origin.x,
          y: Math.max(1.15, origin.y),
          z: origin.z,
          vx: dirX * speed,
          vy: 0,
          vz: dirZ * speed,
          dirX,
          dirZ,
          targetX,
          targetZ,
          radius: spec.radius * scaleBoost,
          height: 2,
          damage: spec.damage,
          knockback: spec.knockback * scaleBoost,
          lift: spec.lift * scaleBoost,
          hitstop: spec.hitstop,
          trauma: spec.trauma,
          comboStep,
          pierce: false,
          triggered: false,
          tickAccum: 0,
          hitSet: new Set(),
          extraMats: [],
        });
        this.spawnRing(origin.x, origin.y, origin.z, '#ff7b29', 0.25, 1.5 * scaleBoost, 0.2, 0.22, 0.85, Math.PI / 2, yaw);
        this.spawnFlashLight(origin.x, origin.y, origin.z, '#ff6820', 8, 0.22);
      } else if (slot === 'burst') {
        // Radial flame wave + 7 erupting blazing pillars sweeping around player
        this.spawnRing(origin.x, 0.16, origin.z, '#ff5a1f', 0.9, 8.6, 0.5, 0.26, 1.0);
        this.spawnRing(origin.x, 1.1, origin.z, '#ffbe3d', 0.8, 7.4, 0.42, 0.18, 0.9);
        this.spawnFlashLight(origin.x, 2.2, origin.z, '#ff5d22', 16, 0.55);
        this.emitBurst(origin.x, 0.9, origin.z, 30, this.paletteFor('fire'), {
          speedMin: 6,
          speedMax: 14,
          upMin: 2,
          upMax: 8,
          gravity: -1.5,
          sizeStart: 1.25,
        });
        const sharedHits = new Set<number>();
        const count = 7;
        for (let i = 0; i < count; i++) {
          const ang = yaw + ((i - 3) / 3) * (Math.PI * 0.62);
          const dist = 4.6 + (i % 2) * 1.45;
          const px = origin.x + Math.sin(ang) * dist;
          const pz = origin.z + Math.cos(ang) * dist;
          const g = new THREE.Group();
          const cone = new THREE.Mesh(this.pillarGeo, this.fireMat);
          cone.scale.set(1.25, 5.4, 1.25);
          const inner = new THREE.Mesh(this.pillarGeo, this.fireCoreMat);
          inner.scale.set(0.55, 4.1, 0.55);
          g.add(cone, inner);
          g.position.set(px, 0, pz);
          g.scale.set(1, 0.01, 1);
          this.group.add(g);
          this.spells.push({
            kind: 'fire_pillar',
            group: g,
            age: 0,
            life: 0.62,
            delay: Math.abs(i - 3) * 0.045,
            x: px,
            y: 0,
            z: pz,
            vx: 0,
            vy: 0,
            vz: 0,
            dirX: Math.sin(ang),
            dirZ: Math.cos(ang),
            targetX: px,
            targetZ: pz,
            radius: 2.75,
            height: 5.4,
            damage: spec.damage,
            knockback: spec.knockback,
            lift: spec.lift,
            hitstop: spec.hitstop,
            trauma: spec.trauma,
            comboStep: 2,
            pierce: true,
            triggered: false,
            tickAccum: 0,
            hitSet: sharedHits,
            extraMats: [],
          });
        }
      } else {
        // Solar Cataclysm Meteor plummeting from high sky onto target
        const startX = targetX - dirX * 9;
        const startY = 20;
        const startZ = targetZ - dirZ * 9;
        const g = new THREE.Group();
        const meteor = new THREE.Mesh(this.boulderGeo, this.fireMat);
        meteor.scale.setScalar(2.2);
        const core = new THREE.Mesh(this.sphereGeo, this.fireCoreMat);
        core.scale.setScalar(1.45);
        const aura = new THREE.Mesh(this.crescentGeo, this.fireMat);
        aura.scale.setScalar(2.4);
        g.add(meteor, core, aura);
        g.position.set(startX, startY, startZ);
        this.group.add(g);

        this.spawnRing(targetX, 0.1, targetZ, '#ff5d22', spec.radius, 0.9, 0.56, 0.12, 0.95);
        this.spawnRing(targetX, 0.12, targetZ, '#ffbe3d', 0.6, spec.radius, 0.56, 0.09, 0.72);
        this.spells.push({
          kind: 'meteor',
          group: g,
          age: 0,
          life: 0.56,
          delay: 0,
          x: startX,
          y: startY,
          z: startZ,
          vx: (targetX - startX) / 0.56,
          vy: (0.8 - startY) / 0.56,
          vz: (targetZ - startZ) / 0.56,
          dirX,
          dirZ,
          targetX,
          targetZ,
          radius: spec.radius,
          height: 6,
          damage: spec.damage,
          knockback: spec.knockback,
          lift: spec.lift,
          hitstop: spec.hitstop,
          trauma: spec.trauma,
          comboStep: 2,
          pierce: true,
          triggered: false,
          tickAccum: 0,
          hitSet: new Set(),
          extraMats: [],
        });
      }
      return;
    }

    if (element === 'air') {
      if (slot === 'primary') {
        this.spawnWindBlade(origin, dirX, dirZ, spec.damage, spec.knockback, spec.lift, spec.radius, comboStep, scaleBoost);
      } else if (slot === 'burst') {
        // Towering marching Cyclone vortex that pulls & launches bots high
        const g = new THREE.Group();
        const outer = new THREE.Mesh(this.funnelGeo, this.windMat);
        outer.scale.set(1.25, 7.6, 1.25);
        outer.position.y = 3.8;
        const inner = new THREE.Mesh(this.funnelGeo, this.windMat);
        inner.scale.set(0.68, 8.2, 0.68);
        inner.position.y = 4.1;
        g.add(outer, inner);
        for (let i = 0; i < 4; i++) {
          const arc = new THREE.Mesh(this.crescentGeo, this.windMat);
          arc.position.y = 1.1 + i * 1.75;
          arc.scale.setScalar(0.85 + i * 0.36);
          arc.rotation.y = i * 1.4;
          g.add(arc);
        }
        g.position.set(origin.x + dirX * 2.2, 0, origin.z + dirZ * 2.2);
        this.group.add(g);

        const speed = 10.2;
        this.spells.push({
          kind: 'tornado',
          group: g,
          age: 0,
          life: 1.95,
          delay: 0,
          x: g.position.x,
          y: 0,
          z: g.position.z,
          vx: dirX * speed,
          vy: 0,
          vz: dirZ * speed,
          dirX,
          dirZ,
          targetX,
          targetZ,
          radius: spec.radius,
          height: 8.2,
          damage: Math.round(spec.damage * 0.48),
          knockback: spec.knockback,
          lift: spec.lift,
          hitstop: spec.hitstop,
          trauma: spec.trauma,
          comboStep: 2,
          pierce: true,
          triggered: false,
          tickAccum: 0,
          hitSet: new Set(),
          extraMats: [],
        });
        this.spawnRing(g.position.x, 0.12, g.position.z, '#5ff5e7', 0.6, 5.2, 0.45, 0.2, 0.9);
      } else {
        // Tempest Nova: 8 razor crescent arcs in 360° + giant sky vortex shell
        const domeG = new THREE.Group();
        const dome = new THREE.Mesh(this.sphereGeo, this.windMat);
        domeG.add(dome);
        domeG.position.set(origin.x, 1.0, origin.z);
        this.group.add(domeG);
        this.spells.push({
          kind: 'wind_dome',
          group: domeG,
          age: 0,
          life: 0.65,
          delay: 0,
          x: origin.x,
          y: 1.0,
          z: origin.z,
          vx: 0,
          vy: 0,
          vz: 0,
          dirX,
          dirZ,
          targetX: origin.x,
          targetZ: origin.z,
          radius: spec.radius,
          height: 8,
          damage: spec.damage,
          knockback: spec.knockback,
          lift: spec.lift,
          hitstop: spec.hitstop,
          trauma: spec.trauma,
          comboStep: 2,
          pierce: true,
          triggered: false,
          tickAccum: 0,
          hitSet: new Set(),
          extraMats: [],
        });
        for (let i = 0; i < 8; i++) {
          const a = yaw + (i * Math.PI * 2) / 8;
          this.spawnWindBlade(
            new THREE.Vector3(origin.x, 1.35, origin.z),
            Math.sin(a),
            Math.cos(a),
            Math.round(spec.damage * 0.42),
            16,
            9.5,
            3.0,
            2,
            1.42,
          );
        }
        this.spawnRing(origin.x, 0.14, origin.z, '#7ef7eb', 0.8, 14, 0.56, 0.22, 1.0);
        this.spawnRing(origin.x, 1.6, origin.z, '#ffffff', 0.8, 12.2, 0.48, 0.14, 0.88);
        this.emitBurst(origin.x, 1.4, origin.z, 42, this.paletteFor('air'), {
          speedMin: 8,
          speedMax: 20,
          upMin: 3,
          upMax: 11,
          gravity: 1,
          sizeStart: 1.15,
        });
        this.spawnFlashLight(origin.x, 2.5, origin.z, '#7ef7eb', 16, 0.5);
      }
      return;
    }

    if (element === 'stone') {
      if (slot === 'primary') {
        const count = comboStep === 2 ? 5 : 3;
        const sharedHits = new Set<number>();
        for (let i = 0; i < count; i++) {
          const dist = 3.2 + i * 3.1;
          const sx = origin.x + dirX * dist;
          const sz = origin.z + dirZ * dist;
          const h = (2.8 + i * 0.82) * scaleBoost;
          this.spawnRockSpire(
            sx,
            sz,
            dirX,
            dirZ,
            0.22,
            h,
            i * 0.068,
            spec.radius,
            spec.damage,
            spec.knockback,
            spec.lift,
            spec.hitstop,
            spec.trauma,
            comboStep,
            sharedHits,
          );
        }
      } else if (slot === 'burst') {
        // Giant fractured spinning boulder laced with glowing amber veins
        const g = new THREE.Group();
        const rockMat = this.look === 'cel' ? this.rockCelMat : this.rockPbrMat;
        const rock = new THREE.Mesh(this.boulderGeo, rockMat);
        rock.scale.setScalar(1.25);
        const band1 = new THREE.Mesh(this.bandGeo, this.fissureGlowMat);
        const band2 = new THREE.Mesh(this.bandGeo, this.fissureGlowMat);
        band2.rotation.x = Math.PI / 2;
        g.add(rock, band1, band2);
        const sx = origin.x + dirX * 1.8;
        const sz = origin.z + dirZ * 1.8;
        g.position.set(sx, 1.8, sz);
        this.group.add(g);

        const speed = 22.5;
        this.spells.push({
          kind: 'boulder',
          group: g,
          age: 0,
          life: 1.4,
          delay: 0,
          x: sx,
          y: 1.8,
          z: sz,
          vx: dirX * speed,
          vy: 1.8,
          vz: dirZ * speed,
          dirX,
          dirZ,
          targetX,
          targetZ,
          radius: spec.radius,
          height: 3.0,
          damage: spec.damage,
          knockback: spec.knockback,
          lift: spec.lift,
          hitstop: spec.hitstop,
          trauma: spec.trauma,
          comboStep: 2,
          pierce: false,
          triggered: false,
          tickAccum: 0,
          hitSet: new Set(),
          extraMats: [],
        });
        this.spawnRing(sx, 0.1, sz, '#e6a645', 0.5, 3.8, 0.34, 0.24, 0.9);
        this.emitBurst(sx, 0.5, sz, 18, this.paletteFor('stone'), {
          speedMin: 3,
          speedMax: 9,
          upMin: 4,
          upMax: 10,
          gravity: 22,
          sizeStart: 1.1,
        });
        this.spawnFlashLight(sx, 2.0, sz, '#f0b24d', 10, 0.32);
      } else {
        // Tectonic Rupture: Twin concentric rings of towering angled monolith spikes
        const sharedHits = new Set<number>();
        this.spawnRing(origin.x, 0.12, origin.z, '#e6a645', 0.9, 13.8, 0.65, 0.26, 1.0);
        this.spawnRing(origin.x, 0.16, origin.z, '#fff0c7', 0.5, 8.2, 0.48, 0.18, 0.9);
        this.spawnFlashLight(origin.x, 2.4, origin.z, '#f0b048', 18, 0.6);
        const ringsCfg = [
          { count: 8, rad: 5.1, height: 3.9, delay: 0.02 },
          { count: 10, rad: 9.6, height: 5.4, delay: 0.18 },
        ];
        for (const rc of ringsCfg) {
          for (let i = 0; i < rc.count; i++) {
            const ang = (i * Math.PI * 2) / rc.count + rc.delay * 2;
            const dx = Math.sin(ang);
            const dz = Math.cos(ang);
            // Keep camera foreground spire shorter so the hero & arena impacts stay clearly framed
            const sightScale = dz > 0.72 && Math.abs(dx) < 0.45 ? 0.56 : 1.0;
            this.spawnRockSpire(
              origin.x + dx * rc.rad,
              origin.z + dz * rc.rad,
              dx,
              dz,
              0.38,
              rc.height * sightScale,
              rc.delay + (i % 2) * 0.03,
              3.4,
              spec.damage,
              spec.knockback,
              spec.lift,
              spec.hitstop,
              spec.trauma,
              2,
              sharedHits,
            );
          }
        }
      }
      return;
    }

    // Water abilities
    if (slot === 'primary') {
      const g = new THREE.Group();
      const drop = new THREE.Mesh(this.waterDropGeo, this.waterMat);
      drop.scale.setScalar(0.82 * scaleBoost);
      const ribbon = new THREE.Mesh(this.crescentGeo, this.waterMat);
      ribbon.scale.set(0.88 * scaleBoost, 0.42, 0.88 * scaleBoost);
      ribbon.rotation.z = comboStep % 2 === 0 ? 0.55 : -0.55;
      g.add(drop, ribbon);
      g.position.copy(origin);
      g.rotation.y = yaw;
      this.group.add(g);

      const speed = 28;
      this.spells.push({
        kind: 'water_lash',
        group: g,
        age: 0,
        life: 1.15,
        delay: 0,
        x: origin.x,
        y: Math.max(1.1, origin.y),
        z: origin.z,
        vx: dirX * speed,
        vy: 0,
        vz: dirZ * speed,
        dirX,
        dirZ,
        targetX,
        targetZ,
        radius: spec.radius * scaleBoost,
        height: 2.2,
        damage: spec.damage,
        knockback: spec.knockback * scaleBoost,
        lift: spec.lift * scaleBoost,
        hitstop: spec.hitstop,
        trauma: spec.trauma,
        comboStep,
        pierce: comboStep === 2,
        triggered: false,
        tickAccum: 0,
        hitSet: new Set(),
        extraMats: [],
      });
      this.spawnFlashLight(origin.x, origin.y, origin.z, '#26b7f5', 7, 0.22);
    } else if (slot === 'burst') {
      // Wide cresting breaking 3D tidal wave
      const g = new THREE.Group();
      const wave = new THREE.Mesh(this.waveGeo, this.waterMat);
      const foamBar = new THREE.Mesh(this.crescentGeo, this.waterFoamMat);
      foamBar.position.set(0, 2.3, -0.9);
      foamBar.scale.set(2.15, 0.65, 0.62);
      g.add(wave, foamBar);
      g.position.set(origin.x + dirX * 1.8, 0.04, origin.z + dirZ * 1.8);
      g.rotation.y = yaw + Math.PI;
      this.group.add(g);

      const speed = 15.8;
      this.spells.push({
        kind: 'tidal_wave',
        group: g,
        age: 0,
        life: 1.5,
        delay: 0,
        x: g.position.x,
        y: 0.04,
        z: g.position.z,
        vx: dirX * speed,
        vy: 0,
        vz: dirZ * speed,
        dirX,
        dirZ,
        targetX,
        targetZ,
        radius: spec.radius,
        height: 3.4,
        damage: spec.damage,
        knockback: spec.knockback,
        lift: spec.lift,
        hitstop: spec.hitstop,
        trauma: spec.trauma,
        comboStep: 2,
        pierce: true,
        triggered: false,
        tickAccum: 0,
        hitSet: new Set(),
        extraMats: [],
      });
      this.spawnRing(g.position.x, 0.1, g.position.z, '#2cc4ff', 0.8, 6.2, 0.45, 0.18, 0.9);
      this.spawnFlashLight(g.position.x, 1.8, g.position.z, '#2cc4ff', 13, 0.45);
    } else {
      // Abyssal Maelstrom: coiling vortex spout dragging bots inward before colossal geyser eruption
      const g = new THREE.Group();
      const spout = new THREE.Mesh(this.funnelGeo, this.waterMat);
      spout.scale.set(2.1, 10.5, 2.1);
      spout.position.y = 5.2;
      const coreSpout = new THREE.Mesh(this.funnelGeo, this.waterFoamMat);
      coreSpout.scale.set(0.85, 11.2, 0.85);
      coreSpout.position.y = 5.6;
      g.add(spout, coreSpout);
      for (let i = 0; i < 4; i++) {
        const ring = new THREE.Mesh(this.crescentGeo, this.waterFoamMat);
        ring.position.y = 1.2 + i * 2.2;
        ring.scale.setScalar(1.35 + i * 0.48);
        ring.rotation.y = i * 1.6;
        g.add(ring);
      }
      g.position.set(targetX, 0, targetZ);
      g.scale.set(1, 0.05, 1);
      this.group.add(g);

      this.spawnRing(targetX, 0.12, targetZ, '#2cc4ff', spec.radius, 1.0, 0.65, 0.18, 0.95);
      this.spawnFlashLight(targetX, 3.0, targetZ, '#2cc4ff', 16, 0.95);
      this.spells.push({
        kind: 'maelstrom',
        group: g,
        age: 0,
        life: 1.45,
        delay: 0,
        x: targetX,
        y: 0,
        z: targetZ,
        vx: 0,
        vy: 0,
        vz: 0,
        dirX,
        dirZ,
        targetX,
        targetZ,
        radius: spec.radius,
        height: 11,
        damage: spec.damage,
        knockback: spec.knockback,
        lift: spec.lift,
        hitstop: spec.hitstop,
        trauma: spec.trauma,
        comboStep: 2,
        pierce: true,
        triggered: false,
        tickAccum: 0,
        hitSet: new Set(),
        extraMats: [],
      });
    }
  }

  private spawnWindBlade(
    origin: THREE.Vector3,
    dirX: number,
    dirZ: number,
    damage: number,
    knockback: number,
    lift: number,
    radius: number,
    comboStep: number,
    scaleBoost: number,
  ): void {
    const yaw = Math.atan2(dirX, dirZ);
    const g = new THREE.Group();
    const arc = new THREE.Mesh(this.crescentGeo, this.windMat);
    arc.scale.set(1.28 * scaleBoost, 0.36, 1.1 * scaleBoost);
    arc.rotation.z = comboStep === 2 ? 0 : comboStep % 2 === 0 ? 0.42 : -0.42;
    const innerArc = new THREE.Mesh(this.crescentGeo, this.fireCoreMat);
    innerArc.scale.set(1.02 * scaleBoost, 0.12, 0.78 * scaleBoost);
    innerArc.rotation.z = arc.rotation.z;
    g.add(arc, innerArc);
    g.position.set(origin.x, Math.max(1.2, origin.y), origin.z);
    g.rotation.y = yaw;
    this.group.add(g);

    const speed = 34;
    this.spells.push({
      kind: 'wind_blade',
      group: g,
      age: 0,
      life: 0.92,
      delay: 0,
      x: g.position.x,
      y: g.position.y,
      z: g.position.z,
      vx: dirX * speed,
      vy: 0,
      vz: dirZ * speed,
      dirX,
      dirZ,
      targetX: 0,
      targetZ: 0,
      radius: radius * scaleBoost,
      height: 2.0,
      damage,
      knockback,
      lift,
      hitstop: 0.02,
      trauma: 0.14,
      comboStep,
      pierce: true,
      triggered: false,
      tickAccum: 0,
      hitSet: new Set(),
      extraMats: [],
    });
    this.spawnFlashLight(g.position.x, g.position.y, g.position.z, '#6ef7ea', 6.5, 0.18);
  }

  private spawnRockSpire(
    x: number,
    z: number,
    dirX: number,
    dirZ: number,
    tilt: number,
    height: number,
    delay: number,
    radius: number,
    damage: number,
    knockback: number,
    lift: number,
    hitstop: number,
    trauma: number,
    comboStep: number,
    sharedHits: Set<number>,
  ): void {
    const g = new THREE.Group();
    const rockMat = this.look === 'cel' ? this.rockCelMat : this.rockPbrMat;
    const main = new THREE.Mesh(this.rockSpireGeo, rockMat);
    main.scale.set(0.84 + height * 0.06, height, 0.78 + height * 0.06);
    main.rotation.x = tilt;
    const sideL = new THREE.Mesh(this.rockSpireGeo, rockMat);
    sideL.scale.set(0.48, height * 0.56, 0.44);
    sideL.position.set(-0.46, 0, -0.14);
    sideL.rotation.set(tilt + 0.18, -0.5, 0.36);
    const sideR = new THREE.Mesh(this.rockSpireGeo, rockMat);
    sideR.scale.set(0.42, height * 0.44, 0.42);
    sideR.position.set(0.48, 0, 0.1);
    sideR.rotation.set(tilt + 0.12, 0.7, -0.4);
    const crystal = new THREE.Mesh(this.rockSpireGeo, this.fissureGlowMat);
    crystal.scale.set(0.24, height * 0.42, 0.24);
    crystal.position.set(0, 0, 0.32);
    crystal.rotation.set(tilt - 0.16, 0.3, 0.12);
    g.add(main, sideL, sideR, crystal);
    g.position.set(x, -height, z);
    g.rotation.y = Math.atan2(dirX, dirZ);
    g.visible = false;
    this.group.add(g);

    this.spells.push({
      kind: 'rock_spire',
      group: g,
      age: 0,
      life: 1.05,
      delay,
      x,
      y: 0,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      dirX,
      dirZ,
      targetX: x,
      targetZ: z,
      radius,
      height,
      damage,
      knockback,
      lift,
      hitstop,
      trauma,
      comboStep,
      pierce: true,
      triggered: false,
      tickAccum: 0,
      hitSet: sharedHits,
      extraMats: [],
    });
  }

  spawnBotOrb(x: number, y: number, z: number, dirX: number, dirZ: number, damage: number): void {
    const g = new THREE.Group();
    const core = new THREE.Mesh(this.botOrbGeo, this.botOrbMat);
    const halo = new THREE.Mesh(this.sphereGeo, this.botOrbHaloMat);
    halo.scale.setScalar(0.62);
    g.add(core, halo);
    g.position.set(x, y, z);
    this.group.add(g);
    this.spells.push({
      kind: 'bot_orb',
      group: g,
      age: 0,
      life: 2.6,
      delay: 0,
      x,
      y,
      z,
      vx: dirX * 14,
      vy: 0,
      vz: dirZ * 14,
      dirX,
      dirZ,
      targetX: 0,
      targetZ: 0,
      radius: 0.78,
      height: 1.2,
      damage,
      knockback: 6,
      lift: 0,
      hitstop: 0,
      trauma: 0.24,
      comboStep: 0,
      pierce: false,
      triggered: false,
      tickAccum: 0,
      hitSet: new Set(),
      extraMats: [],
    });
  }

  clearSpells(): void {
    for (const s of this.spells) {
      this.group.remove(s.group);
      for (const m of s.extraMats) m.dispose();
    }
    this.spells.length = 0;
  }

  update(simDt: number, realDt: number): void {
    this.time += realDt;
    this.fireMat.uniforms.uTime.value = this.time;
    this.windMat.uniforms.uTime.value = this.time;
    this.waterMat.uniforms.uTime.value = this.time;

    // Update active spells in simDt so hitstop freezes impact frames dramatically
    for (let i = this.spells.length - 1; i >= 0; i--) {
      const s = this.spells[i];
      if (s.delay > 0) {
        s.delay -= simDt;
        continue;
      }
      s.group.visible = true;
      s.age += simDt;
      const p = Math.min(1, s.age / s.life);
      let remove = s.age >= s.life;

      if (s.kind === 'fireball') {
        s.x += s.vx * simDt;
        s.z += s.vz * simDt;
        s.group.position.set(s.x, s.y, s.z);
        s.group.rotation.x += simDt * 9;
        s.group.rotation.y += simDt * 12;
        s.tickAccum += simDt;
        if (s.tickAccum >= 0.025) {
          s.tickAccum = 0;
          this.emitBurst(s.x, s.y, s.z, 2, this.paletteFor('fire'), {
            speedMin: 0.6,
            speedMax: 2.6,
            upMin: 0.8,
            upMax: 3.2,
            gravity: -2,
            lifeMin: 0.16,
            lifeMax: 0.34,
            sizeStart: 0.8,
          });
        }
        const hit = this.callbacks.onHitArea({
          element: 'fire',
          x: s.x,
          y: s.y,
          z: s.z,
          dirX: s.dirX,
          dirZ: s.dirZ,
          radius: s.radius,
          damage: s.damage,
          knockback: s.knockback,
          lift: s.lift,
          hitstop: s.hitstop,
          trauma: s.trauma,
          heavy: s.comboStep === 2,
          comboStep: s.comboStep,
          hitSet: s.hitSet,
        });
        if (hit || remove) {
          this.spawnRing(s.x, 0.16, s.z, '#ff5d22', 0.45, 3.8, 0.32, 0.24, 0.95);
          this.emitBurst(s.x, s.y, s.z, 22, this.paletteFor('fire'), {
            speedMin: 3.5,
            speedMax: 11.5,
            upMin: 1.5,
            upMax: 7.5,
            gravity: 3,
            sizeStart: 1.15,
          });
          if (hit || s.comboStep === 2) {
            this.spawnGroundReactionZone(s.x, 0.06, s.z, 'fire', s.comboStep === 2 ? 2.4 : 1.7, 3.2);
          }
          this.spawnFlashLight(s.x, s.y + 0.6, s.z, '#ff6a1f', 12, 0.32);
          if (hit) this.callbacks.onImpactSound('fire', s.comboStep === 2);
          remove = true;
        }
      } else if (s.kind === 'fire_pillar') {
        const rise = p < 0.24 ? 1 - Math.pow(1 - p / 0.24, 3) : 1;
        const fade = p > 0.55 ? 1 - (p - 0.55) / 0.45 : 1;
        s.group.scale.set(0.7 + fade * 0.45, Math.max(0.02, rise * fade), 0.7 + fade * 0.45);
        s.group.rotation.y += simDt * 8;
        if (!s.triggered) {
          s.triggered = true;
          this.spawnRing(s.x, 0.14, s.z, '#ff8b24', 0.3, 3.1, 0.34, 0.22, 0.85);
          this.spawnGroundReactionZone(s.x, 0.06, s.z, 'fire', 2.2, 3.6);
          this.emitBurst(s.x, 0.6, s.z, 10, this.paletteFor('fire'), {
            speedMin: 2,
            speedMax: 6,
            upMin: 5,
            upMax: 12,
            gravity: 2,
            sizeStart: 1.05,
          });
          const hit = this.callbacks.onHitArea({
            element: 'fire',
            x: s.x,
            y: 1.5,
            z: s.z,
            dirX: s.dirX,
            dirZ: s.dirZ,
            radius: s.radius,
            damage: s.damage,
            knockback: s.knockback,
            lift: s.lift,
            hitstop: s.hitstop,
            trauma: s.trauma,
            heavy: true,
            comboStep: 2,
            hitSet: s.hitSet,
          });
          if (hit) this.callbacks.onImpactSound('fire', true);
        }
      } else if (s.kind === 'meteor') {
        s.x += s.vx * simDt;
        s.y += s.vy * simDt;
        s.z += s.vz * simDt;
        s.group.position.set(s.x, s.y, s.z);
        s.group.rotation.x += simDt * 6;
        s.group.rotation.z += simDt * 5;
        this.emitBurst(s.x, s.y, s.z, 3, this.paletteFor('fire'), {
          speedMin: 1.5,
          speedMax: 6,
          upMin: 2,
          upMax: 8,
          gravity: -1,
          sizeStart: 1.6,
          spread: 1.6,
        });
        if (remove) {
          this.spawnRing(s.targetX, 0.16, s.targetZ, '#ff4d12', 1.2, s.radius * 1.45, 0.64, 0.28, 1.0);
          this.spawnRing(s.targetX, 0.24, s.targetZ, '#ffdf73', 0.8, s.radius * 1.1, 0.48, 0.22, 1.0);
          this.spawnGroundReactionZone(s.targetX, 0.06, s.targetZ, 'fire', s.radius * 0.72, 5.2);
          this.emitBurst(s.targetX, 1.2, s.targetZ, 56, this.paletteFor('fire'), {
            speedMin: 6,
            speedMax: 21,
            upMin: 4,
            upMax: 16,
            gravity: 7,
            sizeStart: 1.85,
            lifeMin: 0.4,
            lifeMax: 0.9,
            spread: 1.8,
          });
          this.spawnFlashLight(s.targetX, 3.6, s.targetZ, '#ff7626', 24, 0.72);
          this.callbacks.onImpactSound('fire', true);
          this.callbacks.onAddTrauma(s.trauma);
          this.callbacks.onAddHitstop(s.hitstop);
          this.callbacks.onHitArea({
            element: 'fire',
            x: s.targetX,
            y: 1.2,
            z: s.targetZ,
            dirX: s.dirX,
            dirZ: s.dirZ,
            radius: s.radius,
            damage: s.damage,
            knockback: s.knockback,
            lift: s.lift,
            hitstop: s.hitstop,
            trauma: s.trauma,
            heavy: true,
            comboStep: 2,
            hitSet: s.hitSet,
          });
        }
      } else if (s.kind === 'wind_blade') {
        s.x += s.vx * simDt;
        s.z += s.vz * simDt;
        s.group.position.set(s.x, s.y, s.z);
        const fade = p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1;
        s.group.scale.set(1 + p * 0.42, fade, 1 + p * 0.25);
        s.tickAccum += simDt;
        if (s.tickAccum >= 0.03) {
          s.tickAccum = 0;
          this.emitBurst(s.x, s.y, s.z, 2, this.paletteFor('air'), {
            speedMin: 1,
            speedMax: 3.5,
            upMin: -0.5,
            upMax: 1.8,
            gravity: 0,
            lifeMin: 0.14,
            lifeMax: 0.26,
            sizeStart: 0.65,
            spread: 1.1,
          });
        }
        const hit = this.callbacks.onHitArea({
          element: 'air',
          x: s.x,
          y: s.y,
          z: s.z,
          dirX: s.dirX,
          dirZ: s.dirZ,
          radius: s.radius,
          damage: s.damage,
          knockback: s.knockback,
          lift: s.lift,
          hitstop: s.hitstop,
          trauma: s.trauma,
          heavy: s.comboStep === 2,
          comboStep: s.comboStep,
          hitSet: s.hitSet,
        });
        if (hit) {
          this.emitBurst(s.x, s.y, s.z, 12, this.paletteFor('air'), {
            speedMin: 4,
            speedMax: 11,
            upMin: 1,
            upMax: 6,
            gravity: 0,
            sizeStart: 0.85,
          });
          this.callbacks.onImpactSound('air', false);
        }
      } else if (s.kind === 'tornado') {
        s.x += s.vx * simDt;
        s.z += s.vz * simDt;
        s.group.position.set(s.x, 0, s.z);
        s.group.rotation.y += simDt * 12;
        const env = p < 0.12 ? p / 0.12 : p > 0.78 ? (1 - p) / 0.22 : 1;
        s.group.scale.set(env * 1.12, Math.max(0.04, env), env * 1.12);
        s.tickAccum += simDt;
        if (s.tickAccum >= 0.24) {
          s.tickAccum = 0;
          s.hitSet.clear();
          this.spawnRing(s.x, 0.14, s.z, '#7ef7eb', 0.9, 4.4, 0.3, 0.14, 0.65);
          this.emitBurst(s.x, 1.0, s.z, 8, this.paletteFor('air'), {
            speedMin: 3,
            speedMax: 7.5,
            upMin: 6,
            upMax: 13,
            gravity: -1.5,
            sizeStart: 0.85,
            spread: 1.8,
          });
          const hit = this.callbacks.onHitArea({
            element: 'air',
            x: s.x,
            y: 2.2,
            z: s.z,
            dirX: s.dirX,
            dirZ: s.dirZ,
            radius: s.radius,
            damage: s.damage,
            knockback: 2.2,
            lift: s.lift,
            pullStrength: 18,
            hitstop: 0.015,
            trauma: 0.12,
            heavy: false,
            comboStep: 1,
            hitSet: s.hitSet,
          });
          if (hit) this.callbacks.onImpactSound('air', true);
        }
      } else if (s.kind === 'wind_dome') {
        const ease = 1 - Math.pow(1 - p, 3);
        const rad = 1.2 + ease * s.radius;
        s.group.scale.setScalar(rad);
        s.group.rotation.y += simDt * 9;
        if (!s.triggered) {
          s.triggered = true;
          this.spawnGroundReactionZone(s.x, 0.06, s.z, 'air', s.radius * 0.56, 4.4);
          this.callbacks.onHitArea({
            element: 'air',
            x: s.x,
            y: 1.6,
            z: s.z,
            dirX: s.dirX,
            dirZ: s.dirZ,
            radius: s.radius,
            damage: s.damage,
            knockback: s.knockback,
            lift: s.lift,
            hitstop: s.hitstop,
            trauma: s.trauma,
            heavy: true,
            comboStep: 2,
            hitSet: s.hitSet,
          });
        }
      } else if (s.kind === 'rock_spire') {
        const rise = p < 0.16 ? 1 - Math.pow(1 - p / 0.16, 4) : 1;
        const sink = p > 0.68 ? (p - 0.68) / 0.32 : 0;
        s.group.position.y = -s.height * (1 - rise) - s.height * (sink * sink);
        if (!s.triggered) {
          s.triggered = true;
          this.spawnRing(s.x, 0.1, s.z, '#e6a645', 0.4, 3.2, 0.36, 0.24, 0.92);
          this.spawnGroundReactionZone(s.x, 0.06, s.z, 'stone', 2.0, 4.2);
          this.emitBurst(s.x, 0.35, s.z, 14, this.paletteFor('stone'), {
            speedMin: 2.8,
            speedMax: 8.8,
            upMin: 4.5,
            upMax: 11.5,
            gravity: 24,
            sizeStart: 1.05,
            spread: 0.9,
          });
          this.callbacks.onAddTrauma(0.16);
          const hit = this.callbacks.onHitArea({
            element: 'stone',
            x: s.x,
            y: 1.5,
            z: s.z,
            dirX: s.dirX,
            dirZ: s.dirZ,
            radius: s.radius,
            damage: s.damage,
            knockback: s.knockback,
            lift: s.lift,
            hitstop: s.hitstop,
            trauma: s.trauma,
            heavy: true,
            comboStep: s.comboStep,
            hitSet: s.hitSet,
          });
          if (hit) this.callbacks.onImpactSound('stone', true);
        }
      } else if (s.kind === 'boulder') {
        s.x += s.vx * simDt;
        s.z += s.vz * simDt;
        s.vy -= 4.2 * simDt;
        s.y = Math.max(1.25, s.y + s.vy * simDt);
        s.group.position.set(s.x, s.y, s.z);
        s.group.rotation.x += simDt * 8.5;
        s.group.rotation.y += simDt * 5.2;
        s.tickAccum += simDt;
        if (s.tickAccum >= 0.04) {
          s.tickAccum = 0;
          this.emitBurst(s.x, s.y - 0.5, s.z, 3, this.paletteFor('stone'), {
            speedMin: 1.2,
            speedMax: 4.5,
            upMin: 1,
            upMax: 4,
            gravity: 20,
            sizeStart: 0.72,
          });
        }
        const hit = this.callbacks.onHitArea({
          element: 'stone',
          x: s.x,
          y: s.y,
          z: s.z,
          dirX: s.dirX,
          dirZ: s.dirZ,
          radius: s.radius,
          damage: s.damage,
          knockback: s.knockback,
          lift: s.lift,
          hitstop: s.hitstop,
          trauma: s.trauma,
          heavy: true,
          comboStep: 2,
          hitSet: s.hitSet,
        });
        if (hit || remove) {
          this.spawnRing(s.x, 0.14, s.z, '#e6a645', 0.8, 5.8, 0.42, 0.28, 0.96);
          this.emitBurst(s.x, s.y, s.z, 36, this.paletteFor('stone'), {
            speedMin: 5,
            speedMax: 15,
            upMin: 3.5,
            upMax: 12,
            gravity: 26,
            sizeStart: 1.38,
            lifeMax: 0.72,
          });
          this.spawnFlashLight(s.x, s.y + 0.8, s.z, '#f0b24d', 14, 0.36);
          this.callbacks.onImpactSound('stone', true);
          this.callbacks.onAddTrauma(0.34);
          remove = true;
        }
      } else if (s.kind === 'water_lash') {
        s.x += s.vx * simDt;
        s.z += s.vz * simDt;
        s.group.position.set(s.x, s.y + Math.sin(s.age * 16) * 0.18, s.z);
        s.group.children[1].rotation.y += simDt * 11;
        s.tickAccum += simDt;
        if (s.tickAccum >= 0.025) {
          s.tickAccum = 0;
          this.emitBurst(s.x, s.y, s.z, 2, this.paletteFor('water'), {
            speedMin: 1,
            speedMax: 3.6,
            upMin: 1,
            upMax: 3.8,
            gravity: 9,
            sizeStart: 0.75,
          });
        }
        const hit = this.callbacks.onHitArea({
          element: 'water',
          x: s.x,
          y: s.y,
          z: s.z,
          dirX: s.dirX,
          dirZ: s.dirZ,
          radius: s.radius,
          damage: s.damage,
          knockback: s.knockback,
          lift: s.lift,
          hitstop: s.hitstop,
          trauma: s.trauma,
          heavy: s.comboStep === 2,
          comboStep: s.comboStep,
          hitSet: s.hitSet,
        });
        if (hit && !s.pierce) {
          this.spawnRing(s.x, 0.14, s.z, '#2cc4ff', 0.5, 4.0, 0.36, 0.18, 0.92);
          this.spawnGroundReactionZone(s.x, 0.06, s.z, 'water', 1.85, 3.4);
          this.emitBurst(s.x, s.y, s.z, 18, this.paletteFor('water'), {
            speedMin: 3.5,
            speedMax: 10.5,
            upMin: 2.5,
            upMax: 8.5,
            gravity: 14,
            sizeStart: 0.95,
          });
          this.callbacks.onImpactSound('water', false);
          remove = true;
        } else if (hit) {
          this.spawnRing(s.x, 0.14, s.z, '#84e1ff', 0.4, 3.6, 0.32, 0.16, 0.85);
          this.spawnGroundReactionZone(s.x, 0.06, s.z, 'water', 2.0, 3.6);
          this.callbacks.onImpactSound('water', true);
        }
      } else if (s.kind === 'tidal_wave') {
        s.x += s.vx * simDt;
        s.z += s.vz * simDt;
        const env = p < 0.15 ? p / 0.15 : p > 0.72 ? (1 - p) / 0.28 : 1;
        s.group.position.set(s.x, 0.04, s.z);
        s.group.scale.set(0.85 + p * 0.45, Math.max(0.05, env * 1.15), 1.0 + p * 0.22);
        s.tickAccum += simDt;
        if (s.tickAccum >= 0.055) {
          s.tickAccum = 0;
          this.emitBurst(s.x, 1.4, s.z, 4, this.paletteFor('water'), {
            speedMin: 2,
            speedMax: 7,
            upMin: 2.5,
            upMax: 7.5,
            gravity: 14,
            sizeStart: 0.95,
            spread: 4.4,
          });
        }
        const hit = this.callbacks.onHitArea({
          element: 'water',
          x: s.x,
          y: 1.4,
          z: s.z,
          dirX: s.dirX,
          dirZ: s.dirZ,
          radius: s.radius,
          damage: s.damage,
          knockback: s.knockback,
          lift: s.lift,
          hitstop: s.hitstop,
          trauma: s.trauma,
          heavy: true,
          comboStep: 2,
          hitSet: s.hitSet,
        });
        if (hit) {
          this.spawnRing(s.x, 0.14, s.z, '#84e1ff', 0.8, 5.2, 0.36, 0.2, 0.9);
          this.spawnGroundReactionZone(s.x, 0.06, s.z, 'water', 2.6, 4.0);
          this.callbacks.onImpactSound('water', true);
        }
      } else if (s.kind === 'maelstrom') {
        const rise = p < 0.22 ? 1 - Math.pow(1 - p / 0.22, 3) : p > 0.76 ? (1 - p) / 0.24 : 1;
        const burstScale = p > 0.48 && p < 0.68 ? 1.42 : 1.0;
        s.group.scale.set(burstScale * (0.8 + rise * 0.35), Math.max(0.05, rise * burstScale), burstScale * (0.8 + rise * 0.35));
        s.group.rotation.y += simDt * 10;
        s.tickAccum += simDt;
        if (s.tickAccum >= 0.08) {
          s.tickAccum = 0;
          this.emitBurst(s.x, 1.8, s.z, 6, this.paletteFor('water'), {
            speedMin: 3,
            speedMax: 10,
            upMin: 6,
            upMax: 15,
            gravity: 12,
            sizeStart: 1.15,
            spread: 4.5,
          });
        }
        if (p < 0.48) {
          this.callbacks.onHitArea({
            element: 'water',
            x: s.x,
            y: 1.5,
            z: s.z,
            dirX: 0,
            dirZ: 0,
            radius: s.radius,
            damage: 0,
            knockback: 0,
            lift: 0,
            pullStrength: 20,
            hitstop: 0,
            trauma: 0,
            heavy: false,
            comboStep: 0,
            hitSet: new Set(),
          });
        } else if (!s.triggered) {
          s.triggered = true;
          this.spawnRing(s.x, 0.16, s.z, '#2cc4ff', 1.0, s.radius * 1.4, 0.62, 0.28, 1.0);
          this.spawnRing(s.x, 0.24, s.z, '#e8fbff', 0.8, s.radius * 1.05, 0.48, 0.2, 0.95);
          this.spawnGroundReactionZone(s.x, 0.06, s.z, 'water', s.radius * 0.68, 5.2);
          this.emitBurst(s.x, 2.2, s.z, 54, this.paletteFor('water'), {
            speedMin: 5,
            speedMax: 17,
            upMin: 8,
            upMax: 20,
            gravity: 16,
            sizeStart: 1.65,
            lifeMax: 0.9,
            spread: 2.5,
          });
          this.callbacks.onImpactSound('water', true);
          this.callbacks.onAddTrauma(s.trauma);
          this.callbacks.onAddHitstop(s.hitstop);
          this.callbacks.onHitArea({
            element: 'water',
            x: s.x,
            y: 2.5,
            z: s.z,
            dirX: s.dirX,
            dirZ: s.dirZ,
            radius: s.radius,
            damage: s.damage,
            knockback: s.knockback,
            lift: s.lift,
            hitstop: s.hitstop,
            trauma: s.trauma,
            heavy: true,
            comboStep: 2,
            hitSet: s.hitSet,
          });
        }
      } else if (s.kind === 'bot_orb') {
        s.x += s.vx * simDt;
        s.z += s.vz * simDt;
        s.group.position.set(s.x, s.y, s.z);
        s.group.rotation.y += simDt * 7;
        if (this.callbacks.onBotOrbHitPlayer(s.x, s.y, s.z, s.radius, s.damage)) {
          this.emitBurst(s.x, s.y, s.z, 12, ['#ff4838', '#ffb07c', '#ffffff'], {
            speedMin: 3,
            speedMax: 8,
            sizeStart: 0.8,
          });
          remove = true;
        }
      }

      if (remove) {
        this.group.remove(s.group);
        for (const m of s.extraMats) m.dispose();
        this.spells.splice(i, 1);
      }
    }

    // Update lingering ground reaction decals
    for (let i = this.groundZones.length - 1; i >= 0; i--) {
      const z = this.groundZones[i];
      z.age += realDt;
      if (z.age >= z.life) {
        this.group.remove(z.group);
        for (const m of z.mats) m.dispose();
        this.groundZones.splice(i, 1);
        continue;
      }
      const p = z.age / z.life;
      const fade = p > 0.68 ? 1 - (p - 0.68) / 0.32 : Math.min(1, p * 5);
      if (z.element === 'air') {
        z.group.rotation.y += realDt * 4.2;
      } else if (z.element === 'water') {
        const wave = 1 + Math.sin(this.time * 4 + i) * 0.04;
        z.group.scale.setScalar(wave);
      }
      for (const m of z.mats) {
        if ('opacity' in m) {
          m.opacity = fade * (z.element === 'stone' || z.element === 'fire' ? 0.68 : 0.54);
        }
      }
    }

    // Animate Awakening Trial Resonance Crystals
    for (let i = 0; i < this.awakeningCrystals.length; i++) {
      const c = this.awakeningCrystals[i];
      const bob = Math.sin(this.time * 3.1 + i * 1.4) * 0.24;
      c.core.position.y = 1.9 + bob;
      c.core.rotation.y += realDt * 2.2;
      c.halo.position.y = 1.9 + bob;
      c.halo.rotation.z += realDt * 2.6;
      c.halo.rotation.y += realDt * 1.4;
    }

    // Update shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += realDt;
      if (r.age >= r.life) {
        this.group.remove(r.mesh);
        r.mat.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const p = r.age / r.life;
      const ease = 1 - Math.pow(1 - p, 3);
      r.mesh.scale.setScalar(r.startScale + (r.endScale - r.startScale) * ease);
      r.mat.uniforms.uOpacity.value = r.maxOpacity * (1 - p);
      r.mat.uniforms.uTime.value = this.time;
    }

    // Update dynamic flash point lights
    for (let i = 0; i < this.lights.length; i++) {
      const slot = this.lights[i];
      if (slot.age < slot.life) {
        slot.age += realDt;
        const t = Math.max(0, 1 - slot.age / slot.life);
        slot.light.intensity = slot.peak * t * t;
      } else {
        slot.light.intensity = 0;
      }
    }

    // Update pooled InstancedMesh particles in-place (zero allocations)
    const dragStep = Math.pow(0.95, realDt * 60);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += realDt;
      if (p.age >= p.life) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const t = p.age / p.life;
      const d = p.drag === 0.95 ? dragStep : Math.pow(p.drag, realDt * 60);
      p.vx *= d;
      p.vz *= d;
      p.vy -= p.gravity * realDt;
      p.x += p.vx * realDt;
      p.y += p.vy * realDt;
      p.z += p.vz * realDt;
      if (p.y < 0.08 && p.gravity > 0) {
        p.y = 0.08;
        p.vy = -p.vy * 0.36;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }
      p.rx += p.vrx * realDt;
      p.ry += p.vry * realDt;
      const sc = p.sizeStart + (p.sizeEnd - p.sizeStart) * t;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, 0);
      _dummy.scale.setScalar(Math.max(0.001, sc));
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      _color.setRGB(p.r, p.g, p.b);
      this.particleMesh.setColorAt(i, _color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    this.clearSpells();
    this.clearAwakeningCrystals();
    for (const z of this.groundZones) {
      this.group.remove(z.group);
      for (const m of z.mats) m.dispose();
    }
    this.groundZones.length = 0;
    for (const r of this.rings) {
      this.group.remove(r.mesh);
      r.mat.dispose();
    }
    this.rings.length = 0;
    this.scene.remove(this.group);
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.sphereGeo.dispose();
    this.coreGeo.dispose();
    this.crescentGeo.dispose();
    this.funnelGeo.dispose();
    this.ringPlaneGeo.dispose();
    this.pillarGeo.dispose();
    this.rockSpireGeo.dispose();
    this.boulderGeo.dispose();
    this.bandGeo.dispose();
    this.waveGeo.dispose();
    this.waterDropGeo.dispose();
    this.botOrbGeo.dispose();
    this.fireMat.dispose();
    this.windMat.dispose();
    this.waterMat.dispose();
    this.fireCoreMat.dispose();
    this.rockCelMat.dispose();
    this.rockPbrMat.dispose();
    this.fissureGlowMat.dispose();
    this.waterFoamMat.dispose();
    this.botOrbMat.dispose();
    this.botOrbHaloMat.dispose();
  }
}
