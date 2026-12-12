import * as THREE from 'three';
import { ELEMENT_CONFIGS } from './combatMath';
import type { ProceduralTexturePack } from './textures';
import type { ElementType, RegionId, VisualLook, WeatherType } from './types';
import {
  computeGroundBiomeWeights,
  computeTerrainVertexColor,
  sampleTerrainHeight,
  SEA_LEVEL,
  WORLD_OCEAN_RADIUS,
  WORLD_TERRAIN_SIZE,
} from './worldData';
import {
  CollisionLayer,
  PLAYER_COLLIDER_SPEC,
  WorldCollisionSystem,
} from './worldCollision';
import {
  createLavaShaderMaterial,
  createOceanWaterMaterial,
  createRealmSkyMaterial,
  createWaterfallShaderMaterial,
} from './worldShaders';
import {
  buildDragonsDomain,
  buildEldoria,
  buildFloatingIslands,
  buildFrozenNorth,
  buildLostDesertEmpire,
  buildShadowLands,
  buildSunkenKingdom,
  buildWhisperingForest,
  buildWildlife,
  type WorldBuildContext,
} from './worldStructures';

import { createWorldTextureSuite, type WorldTextureSuite } from './worldTextures';

const _colA = new THREE.Color();
const _colB = new THREE.Color();
const _colC = new THREE.Color();
const _tmp1 = new THREE.Color();
const _tmp2 = new THREE.Color();
const _dummy = new THREE.Object3D();

interface WeatherSeed {
  ox: number;
  oy: number;
  oz: number;
  speed: number;
  phase: number;
  scale: number;
}

export class ForgottenRealmsWorld {
  readonly group = new THREE.Group();
  readonly skyDome: THREE.Mesh;
  readonly skyMat: THREE.ShaderMaterial;
  readonly oceanMat: THREE.ShaderMaterial;
  readonly lavaMat: THREE.ShaderMaterial;
  readonly waterfallMat: THREE.ShaderMaterial;
  readonly hemiLight: THREE.HemisphereLight;
  readonly keyLight: THREE.DirectionalLight;
  readonly rimLight: THREE.DirectionalLight;

  private readonly ctx: WorldBuildContext;
  private readonly worldTextures: WorldTextureSuite;
  private readonly terrainHeightTex: THREE.DataTexture;
  private readonly terrainMat: THREE.MeshStandardMaterial;
  private readonly fog: THREE.FogExp2;
  private readonly aimReticleGroup = new THREE.Group();
  private readonly aimOuterMat: THREE.MeshBasicMaterial;
  private readonly weatherMesh: THREE.InstancedMesh;
  private readonly weatherMat: THREE.MeshBasicMaterial;
  private readonly weatherSeeds: WeatherSeed[] = [];
  readonly collision = new WorldCollisionSystem();
  private debugGroup: THREE.Group | null = null;
  private debugStaticGroup: THREE.Group | null = null;
  private debugPlayerLine: THREE.LineSegments | null = null;
  private debugLastX = Infinity;
  private debugLastZ = Infinity;
  private debugLastDoorSig = '';
  private debugEnabled = false;
  private look: VisualLook = 'pbr';
  private lightningTimer = 5.5;
  private lightningFlash = 0;

  constructor(
    private readonly scene: THREE.Scene,
    textures: ProceduralTexturePack,
    isSoftwareGl: boolean,
  ) {
    this.worldTextures = createWorldTextureSuite(isSoftwareGl ? 1 : 8);
    this.fog = new THREE.FogExp2('#d7d0c0', 0.0012);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color('#d7d0c0');

    // Bake 160x160 terrain heightfield texture covering [-32m, +32m] elevation band for smooth shoreline foam & shallow water shading
    const hRes = 160;
    const hData = new Uint8Array(hRes * hRes * 4);
    const halfSpan = WORLD_TERRAIN_SIZE * 0.5;
    for (let iz = 0; iz < hRes; iz++) {
      const wz = (iz / (hRes - 1) - 0.5) * WORLD_TERRAIN_SIZE;
      for (let ix = 0; ix < hRes; ix++) {
        const wx = (ix / (hRes - 1) - 0.5) * WORLD_TERRAIN_SIZE;
        const h = sampleTerrainHeight(wx, wz);
        const norm = Math.max(0, Math.min(255, Math.round(((h + 32) / 64) * 255)));
        const idx = (iz * hRes + ix) * 4;
        hData[idx] = norm;
        hData[idx + 1] = norm;
        hData[idx + 2] = norm;
        hData[idx + 3] = 255;
      }
    }
    this.terrainHeightTex = new THREE.DataTexture(hData, hRes, hRes, THREE.RGBAFormat);
    this.terrainHeightTex.wrapS = THREE.ClampToEdgeWrapping;
    this.terrainHeightTex.wrapT = THREE.ClampToEdgeWrapping;
    this.terrainHeightTex.magFilter = THREE.LinearFilter;
    this.terrainHeightTex.minFilter = THREE.LinearFilter;
    this.terrainHeightTex.needsUpdate = true;

    // Expansive procedural sky dome (follows camera so horizon never clips)
    const skyGeo = new THREE.SphereGeometry(1480, 28, 18);
    this.skyMat = createRealmSkyMaterial();
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    this.oceanMat = createOceanWaterMaterial(this.terrainHeightTex, halfSpan);
    this.lavaMat = createLavaShaderMaterial();
    this.waterfallMat = createWaterfallShaderMaterial();

    // Warm/cool 3-point outdoor daylight/moonlight rig (identical intensity across GPU & software WebGL)
    this.hemiLight = new THREE.HemisphereLight('#b5d8fa', '#5c523f', 0.62);
    this.hemiLight.position.set(0, 140, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#ffebd0', 1.65);
    this.keyLight.position.set(120, 140, 80);
    this.keyLight.castShadow = !isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    const d = 82;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 380;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.04;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight('#6cb5eb', 0.36);
    this.rimLight.position.set(-100, 65, -110);
    this.scene.add(this.rimLight);

    this.ctx = {
      root: this.group,
      geometries: [skyGeo],
      materials: [this.skyMat, this.oceanMat, this.lavaMat, this.waterfallMat],
      stoneBumpMap: textures.stoneBumpMap,
      masonryMap: textures.masonryMap,
      wt: this.worldTextures,
      lavaMat: this.lavaMat,
      waterfallMat: this.waterfallMat,
      celArenaMap: textures.celArenaMap,
      pbrArenaMap: textures.pbrArenaMap,
      arenaBumpMap: textures.arenaBumpMap,
      arenaRoughnessMap: textures.arenaRoughnessMap,
      nightGlowMats: [],
      bobItems: [],
      windItems: [],
      dragons: [],
      birds: [],
      mantas: [],
      wolves: [],
      lodGroups: [],
      shadowRift: null,
      updraftRings: [],
      provingDiscMatSwap: null,
      collision: this.collision,
    };

    // Seamless biome-blended continuous continent heightfield (184x184 single draw call for crisp ridges & riverbanks)
    const segs = 184;
    const terrainGeo = new THREE.PlaneGeometry(WORLD_TERRAIN_SIZE, WORLD_TERRAIN_SIZE, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      pos.setY(i, sampleTerrainHeight(vx, vz));
    }
    terrainGeo.computeVertexNormals();
    const norm = terrainGeo.attributes.normal as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const [r, g, b] = computeTerrainVertexColor(
        pos.getX(i),
        pos.getZ(i),
        pos.getY(i),
        norm.getY(i),
      );
      colors[i * 3] = Math.pow(r, 2.2);
      colors[i * 3 + 1] = Math.pow(g, 2.2);
      colors[i * 3 + 2] = Math.pow(b, 2.2);
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.ctx.geometries.push(terrainGeo);

    this.terrainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.worldTextures.terrainMicro.map,
      bumpMap: this.worldTextures.terrainMicro.bumpMap,
      bumpScale: 0.34,
      roughnessMap: this.worldTextures.terrainMicro.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.ctx.materials.push(this.terrainMat);
    const terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMat);
    terrainMesh.receiveShadow = true;
    this.group.add(terrainMesh);

    // Deep seabed safety floor extending beneath surrounding ocean horizon
    const seabedGeo = new THREE.CircleGeometry(WORLD_OCEAN_RADIUS, 40);
    seabedGeo.rotateX(-Math.PI / 2);
    const seabedMat = new THREE.MeshStandardMaterial({ color: '#0b2b3d', roughness: 0.96 });
    this.ctx.geometries.push(seabedGeo);
    this.ctx.materials.push(seabedMat);
    const seabed = new THREE.Mesh(seabedGeo, seabedMat);
    seabed.position.y = -25.5;
    this.group.add(seabed);

    // Expansive reflective animated ocean, river & lagoon plane at SEA_LEVEL = 0
    const oceanGeo = new THREE.PlaneGeometry(WORLD_OCEAN_RADIUS * 2, WORLD_OCEAN_RADIUS * 2, 48, 48);
    oceanGeo.rotateX(-Math.PI / 2);
    this.ctx.geometries.push(oceanGeo);
    const ocean = new THREE.Mesh(oceanGeo, this.oceanMat);
    ocean.position.y = SEA_LEVEL;
    ocean.renderOrder = 2;
    this.group.add(ocean);

    // Build all 8 interconnected fantasy realms & ambient living wildlife
    buildEldoria(this.ctx);
    buildWhisperingForest(this.ctx);
    buildFloatingIslands(this.ctx);
    buildDragonsDomain(this.ctx);
    buildFrozenNorth(this.ctx);
    buildLostDesertEmpire(this.ctx);
    buildSunkenKingdom(this.ctx);
    buildShadowLands(this.ctx);
    buildWildlife(this.ctx);

    // Zero-GC recycled 3D dynamic weather / biome mote volume centered around player
    const weatherGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    this.weatherMat = new THREE.MeshBasicMaterial({
      color: '#fff9e6',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.ctx.geometries.push(weatherGeo);
    this.ctx.materials.push(this.weatherMat);
    const count = 210;
    this.weatherMesh = new THREE.InstancedMesh(weatherGeo, this.weatherMat, count);
    this.weatherMesh.frustumCulled = false;
    for (let i = 0; i < count; i++) {
      this.weatherSeeds.push({
        ox: ((i * 37.7) % 86) - 43,
        oy: (i * 19.3) % 44,
        oz: ((i * 61.1) % 86) - 43,
        speed: 0.75 + (i % 7) * 0.12,
        phase: i * 1.13,
        scale: 0.65 + (i % 5) * 0.24,
      });
    }
    this.group.add(this.weatherMesh);

    // Clean ground-projected elemental aim reticle
    const aimOuterGeo = new THREE.RingGeometry(0.75, 0.92, 32);
    aimOuterGeo.rotateX(-Math.PI / 2);
    const aimInnerGeo = new THREE.RingGeometry(0.18, 0.28, 18);
    aimInnerGeo.rotateX(-Math.PI / 2);
    this.ctx.geometries.push(aimOuterGeo, aimInnerGeo);
    this.aimOuterMat = new THREE.MeshBasicMaterial({
      color: ELEMENT_CONFIGS.fire.primaryHex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    const aimInnerMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.ctx.materials.push(this.aimOuterMat, aimInnerMat);
    this.aimReticleGroup.add(new THREE.Mesh(aimOuterGeo, this.aimOuterMat));
    this.aimReticleGroup.add(new THREE.Mesh(aimInnerGeo, aimInnerMat));
    this.aimReticleGroup.visible = false;
    this.group.add(this.aimReticleGroup);

    this.scene.add(this.group);
    this.applyLook('pbr');
  }

  applyLook(look: VisualLook, renderer?: THREE.WebGLRenderer): void {
    this.look = look;
    const isCel = look === 'cel';
    this.skyMat.uniforms.uStylized.value = isCel ? 1.0 : 0.0;
    this.oceanMat.uniforms.uStylized.value = isCel ? 1.0 : 0.0;
    this.terrainMat.roughness = isCel ? 0.96 : 0.87;
    this.terrainMat.bumpScale = isCel ? 0.06 : 0.42;
    if (this.ctx.provingDiscMatSwap) {
      this.ctx.provingDiscMatSwap.mesh.material = isCel
        ? this.ctx.provingDiscMatSwap.cel
        : this.ctx.provingDiscMatSwap.pbr;
    }
    if (renderer) {
      renderer.toneMappingExposure = isCel ? 0.98 : 0.92;
    }
  }

  setElementAccent(element: ElementType): void {
    this.aimOuterMat.color.set(ELEMENT_CONFIGS[element].primaryHex);
  }

  setAimReticle(
    visible: boolean,
    x: number,
    z: number,
    refY: number,
    locked: boolean,
    time: number,
  ): void {
    this.aimReticleGroup.visible = visible;
    if (!visible) return;
    const gy = this.collision.getSurfaceHeightAt(x, z, refY).groundY;
    this.aimReticleGroup.position.set(x, gy + 0.14, z);
    this.aimReticleGroup.rotation.y = time * (locked ? 3.2 : 1.4);
    const s = locked ? 1.2 + Math.sin(time * 10) * 0.08 : 0.98;
    this.aimReticleGroup.scale.setScalar(s);
  }

  setPhysicsDebug(enabled: boolean): void {
    this.debugEnabled = enabled;
    if (!enabled && this.debugGroup) {
      this.debugGroup.visible = false;
    }
  }

  isPhysicsDebug(): boolean {
    return this.debugEnabled;
  }

  private clearPhysicsDebugChildren(): void {
    if (!this.debugStaticGroup) return;
    while (this.debugStaticGroup.children.length > 0) {
      const ch = this.debugStaticGroup.children.pop()!;
      if (ch instanceof THREE.LineSegments || ch instanceof THREE.Mesh) {
        ch.geometry.dispose();
        const m = ch.material;
        if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
        else if (m) m.dispose();
      }
    }
  }

  private updatePhysicsDebug(px: number, py: number, pz: number): void {
    if (!this.debugGroup) {
      this.debugGroup = new THREE.Group();
      this.debugGroup.renderOrder = 10;
      this.debugStaticGroup = new THREE.Group();
      this.debugGroup.add(this.debugStaticGroup);

      const capGeo = new THREE.CylinderGeometry(
        PLAYER_COLLIDER_SPEC.radius,
        PLAYER_COLLIDER_SPEC.radius,
        PLAYER_COLLIDER_SPEC.height - PLAYER_COLLIDER_SPEC.radius * 2,
        12,
        1,
        false,
      );
      const capEdges = new THREE.EdgesGeometry(capGeo);
      capGeo.dispose();
      this.debugPlayerLine = new THREE.LineSegments(
        capEdges,
        new THREE.LineBasicMaterial({ color: '#00f6ff', depthTest: true }),
      );
      this.debugGroup.add(this.debugPlayerLine);
      this.scene.add(this.debugGroup);
    }
    this.debugGroup.visible = true;
    if (this.debugPlayerLine) {
      this.debugPlayerLine.position.set(px, py + PLAYER_COLLIDER_SPEC.height * 0.5, pz);
    }

    let doorSig = '';
    for (const d of this.collision.getDoors()) {
      doorSig += `${d.id}:${d.openProgress.toFixed(2)};`;
    }
    if (Math.hypot(px - this.debugLastX, pz - this.debugLastZ) < 1.8 && doorSig === this.debugLastDoorSig) {
      return;
    }
    this.debugLastX = px;
    this.debugLastZ = pz;
    this.debugLastDoorSig = doorSig;

    this.clearPhysicsDebugChildren();
    const nearby = this.collision.getNearbyDebugColliders(px, pz, 46);
    for (const c of nearby) {
      let color = '#ff384c';
      if (c.layer & CollisionLayer.FLOOR_CEILING) color = '#ff9824';
      else if (c.layer & CollisionLayer.DOOR) color = c.enabled ? '#ffe638' : '#24ff8a';
      else if (c.walkableTop) color = '#4cff7a';

      const h = Math.max(0.2, Math.min(28, c.maxY - c.minY));
      const midY = (c.minY + c.maxY) * 0.5;
      let baseGeo: THREE.BufferGeometry;
      if (c.shape === 'box') {
        baseGeo = new THREE.BoxGeometry(c.halfW * 2, h, c.halfD * 2);
      } else {
        baseGeo = new THREE.CylinderGeometry(c.radius, c.radius, h, 14);
      }
      const edges = new THREE.EdgesGeometry(baseGeo);
      baseGeo.dispose();
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.78 }),
      );
      line.position.set(c.x, midY, c.z);
      if (c.shape === 'box') line.rotation.y = c.rotY;
      this.debugStaticGroup!.add(line);
    }
  }

  update(
    time: number,
    dt: number,
    timeOfDay: number,
    weather: WeatherType,
    region: RegionId,
    playerX: number,
    playerY: number,
    playerZ: number,
    cameraPos: THREE.Vector3,
  ): void {
    this.collision.updateDoors(dt);
    if (this.debugEnabled) {
      this.updatePhysicsDebug(playerX, playerY, playerZ);
    }
    this.skyMat.uniforms.uTime.value = time;
    this.oceanMat.uniforms.uTime.value = time;
    this.lavaMat.uniforms.uTime.value = time;
    this.waterfallMat.uniforms.uTime.value = time;
    this.skyDome.position.copy(cameraPos);

    // 1. Dynamic solar & lunar arc from timeOfDay (0..24)
    const sunAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle) * 0.72;
    const sunZ = -0.68;
    const sunDir = this.skyMat.uniforms.uSunDir.value as THREE.Vector3;
    sunDir.set(sunX, sunY, sunZ).normalize();
    (this.skyMat.uniforms.uMoonDir.value as THREE.Vector3).copy(sunDir).negate();
    (this.oceanMat.uniforms.uSunDir.value as THREE.Vector3).copy(sunDir);

    const dayFactor = THREE.MathUtils.smoothstep(sunY, -0.14, 0.28);
    const goldenFactor = Math.exp(-Math.pow((sunY - 0.12) / 0.24, 2));
    const nightFactor = 1 - dayFactor;

    // 2. Base day/golden-hour/night sky & fog colors (zero per-frame heap allocations)
    const zenith = _colA.set('#070d1c').lerp(_tmp1.set(this.look === 'cel' ? '#1e68cc' : '#184987'), dayFactor);
    const mid = _colB.set('#14203b').lerp(_tmp1.set(this.look === 'cel' ? '#6cc1f2' : '#5c97c9'), dayFactor);
    mid.lerp(_tmp1.set('#c47452'), goldenFactor * 0.42);
    const horizon = _colC.set('#1b2538').lerp(_tmp1.set(this.look === 'cel' ? '#e7dfc9' : '#d6cfc0'), dayFactor);
    horizon.lerp(_tmp1.set('#eca166'), goldenFactor * 0.62);

    // 3. Subtle organic biome atmospheric tinting
    const w = computeGroundBiomeWeights(playerX, playerZ);
    if (w.dragon > 0.15) {
      horizon.lerp(_tmp1.set('#732d1c'), w.dragon * 0.56);
      mid.lerp(_tmp1.set('#421c18'), w.dragon * 0.48);
    }
    if (w.shadow > 0.15) {
      horizon.lerp(_tmp1.set('#261f36'), w.shadow * 0.68);
      mid.lerp(_tmp1.set('#181326'), w.shadow * 0.62);
      zenith.lerp(_tmp1.set('#0b0816'), w.shadow * 0.6);
    }
    if (w.forest > 0.2) {
      horizon.lerp(_tmp1.set('#639a93'), w.forest * 0.36 * (0.3 + dayFactor * 0.7));
    }
    if (w.frozen > 0.25) {
      horizon.lerp(_tmp1.set('#c3d8e6'), w.frozen * 0.38 * (0.35 + dayFactor * 0.65));
    }
    if (w.desert > 0.25) {
      horizon.lerp(_tmp1.set('#dfc088'), w.desert * 0.36 * (0.35 + dayFactor * 0.65));
    }

    // 4. Weather mood modulation + thunderstorm lightning pulse
    let fogDensity = 0.00088 + w.forest * 0.00052 + w.shadow * 0.00095 + w.dragon * 0.00042;
    let cloudAlpha = this.look === 'cel' ? 0.62 : 0.58;
    if (weather === 'rain') {
      horizon.lerp(_tmp1.set('#5a6778'), 0.52);
      mid.lerp(_tmp1.set('#3f4b5c'), 0.55);
      cloudAlpha = 0.88;
      fogDensity += 0.00095;
    } else if (weather === 'storm') {
      horizon.lerp(_tmp1.set('#2d3544'), 0.74);
      mid.lerp(_tmp1.set('#1c222e'), 0.76);
      cloudAlpha = 0.96;
      fogDensity += 0.0014;
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.lightningTimer = 3.6 + Math.random() * 5.2;
      }
    } else if (weather === 'snow') {
      horizon.lerp(_tmp1.set('#c6d5e3'), 0.45 * (0.35 + dayFactor * 0.65));
      cloudAlpha = 0.82;
      fogDensity += 0.0009;
    } else if (weather === 'fog') {
      fogDensity += 0.00155;
      cloudAlpha = 0.75;
    } else if (weather === 'sandstorm') {
      horizon.lerp(_tmp1.set('#cca05e'), 0.76);
      mid.lerp(_tmp1.set('#a3783c'), 0.62);
      fogDensity += 0.0021;
      cloudAlpha = 0.72;
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 5.5);
    }

    // 5. Immersive luminous turquoise atmosphere when swimming inside The Sunken Kingdom
    const isUnderwater = cameraPos.y < SEA_LEVEL - 0.15;
    if (isUnderwater) {
      horizon.set('#0e5266');
      mid.set('#093b4f');
      zenith.set('#062738');
      fogDensity = 0.0068;
    }

    this.skyMat.uniforms.uZenith.value.copy(zenith);
    this.skyMat.uniforms.uMid.value.copy(mid);
    this.skyMat.uniforms.uHorizon.value.copy(horizon);
    this.skyMat.uniforms.uGround.value.copy(horizon).multiplyScalar(0.68);
    this.skyMat.uniforms.uSunColor.value
      .set('#fff1d0')
      .lerp(_tmp1.set('#ff994a'), goldenFactor * 0.78);
    this.skyMat.uniforms.uCloudColor.value
      .set('#2c3a54')
      .lerp(_tmp1.set('#fcf7ed'), dayFactor)
      .lerp(_tmp2.set('#ffc796'), goldenFactor * 0.55);
    this.skyMat.uniforms.uCloudShadow.value
      .set('#141c2e')
      .lerp(_tmp1.set('#899fb8'), dayFactor);
    this.skyMat.uniforms.uCloudAlpha.value = cloudAlpha;
    this.skyMat.uniforms.uStarAlpha.value = Math.max(0, nightFactor * (weather === 'storm' ? 0.15 : 1.0));
    const wantAurora = weather === 'aurora' ? 1.0 : (w.frozen * 0.65 + (region === 'floating' ? 0.45 : 0)) * (0.25 + nightFactor * 0.75);
    this.skyMat.uniforms.uAuroraAlpha.value = wantAurora;
    this.skyMat.uniforms.uLightning.value = this.lightningFlash;

    this.fog.color.copy(horizon);
    this.fog.density = fogDensity;
    (this.scene.background as THREE.Color).copy(horizon);

    this.oceanMat.uniforms.uFogColor.value.copy(horizon);
    this.oceanMat.uniforms.uFogDensity.value = fogDensity;
    this.oceanMat.uniforms.uSkyReflect.value.copy(mid).lerp(horizon, 0.45);
    this.oceanMat.uniforms.uSunColor.value.copy(this.skyMat.uniforms.uSunColor.value);
    this.lavaMat.uniforms.uFogColor.value.copy(horizon);
    this.lavaMat.uniforms.uFogDensity.value = fogDensity;
    this.waterfallMat.uniforms.uFogColor.value.copy(horizon);
    this.waterfallMat.uniforms.uFogDensity.value = fogDensity;

    // 6. Directional Sun / Moon light anchored smoothly near player for crisp shadow frustum
    const activeDir = sunY >= 0 ? sunDir : (this.skyMat.uniforms.uMoonDir.value as THREE.Vector3);
    const snapX = Math.round(playerX * 0.5) * 2;
    const snapZ = Math.round(playerZ * 0.5) * 2;
    this.keyLight.position.set(
      snapX + activeDir.x * 165,
      playerY + Math.max(38, activeDir.y * 175),
      snapZ + activeDir.z * 165,
    );
    this.keyLight.target.position.set(snapX, playerY, snapZ);
    const stormDim = weather === 'storm' ? 0.52 : weather === 'rain' ? 0.72 : 1.0;
    this.keyLight.color
      .set('#8db8f0')
      .lerp(_tmp1.set('#ffeed0'), dayFactor)
      .lerp(_tmp2.set('#ffbb78'), goldenFactor * 0.55);
    this.keyLight.intensity = (0.56 + dayFactor * 1.12) * stormDim + this.lightningFlash * 2.1;

    this.hemiLight.color.copy(isUnderwater ? _tmp1.set('#4ad8e0') : mid).lerp(_tmp2.set('#ffffff'), 0.14);
    this.hemiLight.groundColor.set(isUnderwater ? '#0b394a' : nightFactor > 0.5 ? '#181e2c' : '#504738');
    this.hemiLight.intensity = isUnderwater ? 1.02 : 0.44 + dayFactor * 0.34;

    // 7. Automatically illuminate Eldoria's hundreds of windows, streetlamps & village hearths at dusk/night!
    const lampFactor = THREE.MathUtils.clamp(nightFactor * 1.15 + goldenFactor * 0.55, 0, 1);
    for (let i = 0; i < this.ctx.nightGlowMats.length; i++) {
      const entry = this.ctx.nightGlowMats[i];
      entry.mat.emissiveIntensity = THREE.MathUtils.lerp(
        entry.dayIntensity,
        entry.nightIntensity,
        lampFactor,
      );
    }

    // 8. Region detail LOD culling (monumental hero landmarks ALWAYS stay visible across the continent!)
    for (let i = 0; i < this.ctx.lodGroups.length; i++) {
      const lod = this.ctx.lodGroups[i];
      const d = Math.hypot(cameraPos.x - lod.x, cameraPos.z - lod.z);
      lod.group.visible = d <= lod.maxDist;
    }

    // 9. Animate bobbing relics, void rift, sky updraft rings & ambient wildlife
    for (let i = 0; i < this.ctx.bobItems.length; i++) {
      const b = this.ctx.bobItems[i];
      b.obj.position.y = b.baseY + Math.sin(time * b.speed + b.phase) * b.amp;
      b.obj.rotation.y = time * b.spin + b.phase;
    }
    const windBoost = weather === 'storm' || weather === 'sandstorm' ? 2.2 : weather === 'rain' ? 1.45 : 1.0;
    for (let i = 0; i < this.ctx.windItems.length; i++) {
      const wi = this.ctx.windItems[i];
      wi.obj.rotation.x = wi.baseRx + Math.sin(time * wi.speed * windBoost + wi.phase) * wi.amp * windBoost;
      wi.obj.rotation.z = wi.baseRz + Math.cos(time * wi.speed * 0.77 * windBoost + wi.phase) * wi.amp * 0.65 * windBoost;
    }
    if (this.ctx.shadowRift) {
      this.ctx.shadowRift.rotation.y = time * 0.7;
      this.ctx.shadowRift.rotation.z = Math.sin(time * 0.9) * 0.24;
    }
    for (let i = 0; i < this.ctx.updraftRings.length; i++) {
      const ring = this.ctx.updraftRings[i];
      const cycle = ((time * 0.55 + i / this.ctx.updraftRings.length) % 1);
      ring.position.y = 18 + cycle * 60;
      const sc = 0.75 + Math.sin(cycle * Math.PI) * 0.45;
      ring.scale.set(sc, sc, 1);
    }

    for (let i = 0; i < this.ctx.dragons.length; i++) {
      const dr = this.ctx.dragons[i];
      const a = time * dr.speed + dr.phase;
      const nx = dr.centerX + Math.cos(a) * dr.radius;
      const nz = dr.centerZ + Math.sin(a) * dr.radius;
      dr.root.position.set(nx, dr.baseY + Math.sin(a * 2.0) * 5.2, nz);
      dr.root.rotation.y = -a;
      const flap = Math.sin(time * 3.8 + dr.phase) * 0.52;
      dr.leftWing.rotation.z = -flap;
      dr.rightWing.rotation.z = flap;
      dr.tail.rotation.y = Math.sin(time * 3.2 + dr.phase) * 0.25;
    }

    for (let i = 0; i < this.ctx.birds.length; i++) {
      const br = this.ctx.birds[i];
      const a = time * br.speed + br.phase;
      br.root.position.set(
        br.centerX + Math.cos(a) * br.radius,
        br.baseY + Math.sin(a * 3.0) * 2.4,
        br.centerZ + Math.sin(a) * br.radius,
      );
      br.root.rotation.y = -a;
      const flap = Math.sin(time * 5.5 + br.phase) * 0.44;
      br.leftWing.rotation.z = -flap;
      br.rightWing.rotation.z = flap;
    }

    for (let i = 0; i < this.ctx.mantas.length; i++) {
      const mn = this.ctx.mantas[i];
      const a = time * mn.speed + mn.phase;
      mn.root.position.set(
        mn.centerX + Math.cos(a) * mn.radius,
        mn.baseY + Math.sin(time * 1.4 + mn.phase) * 1.6,
        mn.centerZ + Math.sin(a) * mn.radius,
      );
      mn.root.rotation.y = -a;
      const wave = Math.sin(time * 2.6 + mn.phase) * 0.34;
      mn.leftFin.rotation.z = -wave;
      mn.rightFin.rotation.z = wave;
    }

    for (let i = 0; i < this.ctx.wolves.length; i++) {
      const wf = this.ctx.wolves[i];
      const a = time * wf.speed + wf.phase;
      const wx = wf.centerX + Math.cos(a) * wf.radius;
      const wz = wf.centerZ + Math.sin(a) * wf.radius;
      const wy = Math.max(sampleTerrainHeight(wx, wz), 0.68);
      wf.root.position.set(wx, wy, wz);
      wf.root.rotation.y = -a;
      if (wf.legs) {
        const stride = Math.sin(time * 7.2 + wf.phase) * 0.42;
        wf.legs[0].rotation.x = stride;
        wf.legs[1].rotation.x = -stride;
        wf.legs[2].rotation.x = -stride;
        wf.legs[3].rotation.x = stride;
      }
    }

    // 10. Zero-GC weather particle cloud wrapped smoothly around the active camera
    const isRain = !isUnderwater && (weather === 'rain' || weather === 'storm');
    const isSnow = !isUnderwater && (weather === 'snow' || (weather === 'clear' && region === 'frozen'));
    const isSand = !isUnderwater && weather === 'sandstorm';
    const isAurora = !isUnderwater && weather === 'aurora';

    if (isUnderwater) this.weatherMat.color.set('#a8fff7');
    else if (isRain) this.weatherMat.color.set('#c9e1f5');
    else if (isSnow) this.weatherMat.color.set('#f4f9ff');
    else if (isSand) this.weatherMat.color.set('#e8bc72');
    else if (isAurora) this.weatherMat.color.set('#6bffd6');
    else if (region === 'dragon') this.weatherMat.color.set('#ff8038');
    else if (region === 'forest') this.weatherMat.color.set('#5ef7ff');
    else if (region === 'shadow') this.weatherMat.color.set('#a682ff');
    else this.weatherMat.color.set('#fff7dc');

    this.weatherMat.opacity = isRain ? 0.62 : isSand ? 0.56 : 0.72;
    const activeCount = weather === 'clear' && !isUnderwater ? 95 : this.weatherSeeds.length;
    for (let i = 0; i < this.weatherSeeds.length; i++) {
      if (i >= activeCount) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.weatherMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const s = this.weatherSeeds[i];
      let dx = s.ox;
      let dy = s.oy;
      let dz = s.oz;
      if (isRain) {
        dy = 44 - ((s.oy + time * (weather === 'storm' ? 42 : 30) * s.speed) % 44);
        dx = ((s.ox + time * (weather === 'storm' ? 14 : 5) + 43) % 86) - 43;
        _dummy.scale.set(0.32, weather === 'storm' ? 12.5 : 9.5, 0.32);
        _dummy.rotation.set(0, 0, weather === 'storm' ? 0.28 : 0.12);
      } else if (isSand) {
        dx = ((s.ox + time * 32 * s.speed + 43) % 86) - 43;
        dy = (s.oy + Math.sin(time * 2 + s.phase) * 2.5) % 36;
        _dummy.scale.set(4.5 * s.scale, 0.48, 0.48);
        _dummy.rotation.set(0, 0.2, 0);
      } else if (isSnow) {
        dy = 44 - ((s.oy + time * 5.2 * s.speed) % 44);
        dx = s.ox + Math.sin(time * 1.4 + s.phase) * 2.6;
        _dummy.scale.setScalar(1.35 * s.scale);
        _dummy.rotation.set(time, s.phase, 0);
      } else {
        // Gentle rising bubbles underwater, embers in Dragon's Domain, spores in Forest, or sun pollen
        const rise = isUnderwater || region === 'dragon' || isAurora ? 3.4 : 0.9;
        dy = (s.oy + time * rise * s.speed) % 38;
        dx = s.ox + Math.sin(time * 0.9 + s.phase) * 2.2;
        dz = s.oz + Math.cos(time * 0.8 + s.phase) * 2.2;
        _dummy.scale.setScalar((isAurora ? 1.8 : 1.15) * s.scale);
        _dummy.rotation.set(time * 0.8, time * 0.6, 0);
      }
      _dummy.position.set(playerX + dx, Math.max(SEA_LEVEL - 21, playerY - 6 + dy), playerZ + dz);
      _dummy.updateMatrix();
      this.weatherMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.weatherMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.clearPhysicsDebugChildren();
    if (this.debugPlayerLine) {
      this.debugPlayerLine.geometry.dispose();
      const m = this.debugPlayerLine.material;
      if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
      else if (m) m.dispose();
      this.debugPlayerLine = null;
    }
    this.debugStaticGroup = null;
    if (this.debugGroup) {
      this.scene.remove(this.debugGroup);
      this.debugGroup = null;
    }
    this.scene.remove(this.group);
    this.scene.remove(this.skyDome);
    this.scene.remove(this.hemiLight);
    this.scene.remove(this.keyLight);
    this.scene.remove(this.keyLight.target);
    this.scene.remove(this.rimLight);
    for (const g of this.ctx.geometries) g.dispose();
    for (const m of this.ctx.materials) m.dispose();
    this.terrainHeightTex.dispose();
    this.worldTextures.dispose();
  }
}
