import * as THREE from 'three';
import { CollisionLayer, type WorldCollisionSystem } from './worldCollision';
import {
  CALDERA_CENTER,
  eldoriaRiverCenterZ,
  FROZEN_LAKE_Y,
  getCalderaLavaY,
  getEldoriaBridgeY,
  sampleTerrainHeight,
  SEA_LEVEL,
  SKY_UPDRAFT_PAD,
  WALKABLE_PLATFORMS,
} from './worldData';
import type { WorldPbrSet, WorldTextureSuite } from './worldTextures';

export interface FloatingBobItem {
  obj: THREE.Object3D;
  baseY: number;
  amp: number;
  speed: number;
  spin: number;
  phase: number;
}

export interface WindSwayItem {
  obj: THREE.Object3D;
  baseRx: number;
  baseRz: number;
  amp: number;
  speed: number;
  phase: number;
}

export interface DragonActor {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  tail: THREE.Mesh;
  centerX: number;
  centerZ: number;
  radius: number;
  baseY: number;
  speed: number;
  phase: number;
}

export interface BirdActor {
  root: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  centerX: number;
  centerZ: number;
  radius: number;
  baseY: number;
  speed: number;
  phase: number;
}

export interface MantaActor {
  root: THREE.Group;
  leftFin: THREE.Mesh;
  rightFin: THREE.Mesh;
  centerX: number;
  centerZ: number;
  radius: number;
  baseY: number;
  speed: number;
  phase: number;
}

export interface WolfActor {
  root: THREE.Group;
  legs?: [THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D];
  centerX: number;
  centerZ: number;
  radius: number;
  speed: number;
  phase: number;
}

export interface LodRegionGroup {
  group: THREE.Group;
  x: number;
  z: number;
  maxDist: number;
}

export interface WorldBuildContext {
  root: THREE.Group;
  collision: WorldCollisionSystem;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  stoneBumpMap: THREE.CanvasTexture;
  masonryMap: THREE.CanvasTexture;
  wt: WorldTextureSuite;
  lavaMat: THREE.ShaderMaterial;
  waterfallMat: THREE.ShaderMaterial;
  celArenaMap: THREE.CanvasTexture;
  pbrArenaMap: THREE.CanvasTexture;
  arenaBumpMap: THREE.CanvasTexture;
  arenaRoughnessMap: THREE.CanvasTexture;
  nightGlowMats: Array<{ mat: THREE.MeshStandardMaterial; dayIntensity: number; nightIntensity: number }>;
  bobItems: FloatingBobItem[];
  windItems: WindSwayItem[];
  dragons: DragonActor[];
  birds: BirdActor[];
  mantas: MantaActor[];
  wolves: WolfActor[];
  lodGroups: LodRegionGroup[];
  shadowRift: THREE.Object3D | null;
  updraftRings: THREE.Mesh[];
  provingDiscMatSwap: { mesh: THREE.Mesh; cel: THREE.Material; pbr: THREE.Material } | null;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function makeRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 48271) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function trackGeo<T extends THREE.BufferGeometry>(ctx: WorldBuildContext, g: T): T {
  ctx.geometries.push(g);
  return g;
}

function trackMat<T extends THREE.Material>(ctx: WorldBuildContext, m: T): T {
  ctx.materials.push(m);
  return m;
}

function makeStandard(
  ctx: WorldBuildContext,
  params: THREE.MeshStandardMaterialParameters,
): THREE.MeshStandardMaterial {
  return trackMat(ctx, new THREE.MeshStandardMaterial(params));
}

function makePbrMat(
  ctx: WorldBuildContext,
  set: WorldPbrSet,
  overrides: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  return makeStandard(ctx, {
    color: 0xffffff,
    map: set.map,
    bumpMap: set.bumpMap,
    bumpScale: 0.16,
    ...(set.roughnessMap ? { roughnessMap: set.roughnessMap } : {}),
    roughness: 0.84,
    metalness: 0.04,
    ...overrides,
  });
}

function addNightGlowMat(
  ctx: WorldBuildContext,
  color: string,
  dayIntensity: number,
  nightIntensity: number,
): THREE.MeshStandardMaterial {
  const mat = makeStandard(ctx, {
    color,
    emissive: color,
    emissiveIntensity: dayIntensity,
    roughness: 0.25,
    metalness: 0.1,
  });
  ctx.nightGlowMats.push({ mat, dayIntensity, nightIntensity });
  return mat;
}

// ============================================================================
// ORGANIC PROCEDURAL GEOMETRY HELPERS (multi-faceted rocks, AO canopies,
// fluted buttressed trunks, scalloped conifer tiers, domed mushrooms, gables)
// ============================================================================
function createOrganicCanopyGeo(
  ctx: WorldBuildContext,
  radius: number,
  detail: number,
  seed: number,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    const n1 = Math.sin(nx * 3.7 + seed) * Math.cos(ny * 4.1 - seed * 0.7) * Math.sin(nz * 3.9 + seed * 1.3);
    const n2 = Math.cos((nx - nz) * 6.3 + seed * 2.1) * Math.sin((ny + nx) * 5.8);
    const squash = ny < 0 ? 0.78 : 1.04;
    const disp = 1 + n1 * 0.22 + n2 * 0.09;
    pos.setXYZ(i, x * disp, y * disp * squash, z * disp);

    // Subtle vertical ambient occlusion: darker shaded belly, crisp sunlit upper tips
    const h01 = THREE.MathUtils.clamp(ny * 0.5 + 0.5, 0, 1);
    const ao = 0.54 + h01 * 0.50 + n1 * 0.06;
    colors[i * 3] = ao * 0.96;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao * 0.94;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return trackGeo(ctx, geo);
}

function createBoulderGeo(ctx: WorldBuildContext, radius: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    const ridge = Math.abs(Math.sin(nx * 2.8 + seed) + Math.cos(nz * 3.1 - seed * 1.4));
    const shelf = 0.82 + ridge * 0.17 + Math.sin(ny * 4.6 + nx * 2.2) * 0.08;
    const flatBase = ny < -0.35 ? 0.58 : ny > 0.5 ? 0.82 : 1.0;
    pos.setXYZ(i, x * shelf, y * shelf * flatBase, z * shelf * (0.9 + Math.cos(seed + nx) * 0.14));
  }
  geo.computeVertexNormals();
  return trackGeo(ctx, geo);
}

function createFlutedTrunkGeo(
  ctx: WorldBuildContext,
  rTop: number,
  rBot: number,
  flare: number,
  radialSegs = 10,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBot, 1, radialSegs, 5);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const rootT = THREE.MathUtils.clamp((-y - 0.08) / 0.42, 0, 1);
    const flute = 1 + Math.pow(rootT, 1.8) * flare * (0.55 + 0.45 * Math.cos(ang * 5));
    const gnarl = 1 + Math.sin(y * 5.2 + ang * 2) * 0.05;
    pos.setXYZ(i, x * flute * gnarl, y, z * flute * gnarl);
  }
  geo.computeVertexNormals();
  return trackGeo(ctx, geo);
}

function createScallopedPineConeGeo(ctx: WorldBuildContext, rBot: number, h: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(rBot, h, 9, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const h01 = THREE.MathUtils.clamp(y / h + 0.5, 0, 1);
    const ang = Math.atan2(z, x);
    const bough = 1 + (1 - h01) * 0.22 * Math.sin(ang * 5 + seed);
    const droop = (1 - h01) * -0.14 * Math.max(0, Math.cos(ang * 4 - seed));
    pos.setXYZ(i, x * bough, y + droop, z * bough);
    const ao = 0.62 + h01 * 0.44;
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao * 1.02;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return trackGeo(ctx, geo);
}

function createMushroomCapGeo(ctx: WorldBuildContext, radius: number, height: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, height),
    new THREE.Vector2(radius * 0.34, height * 0.96),
    new THREE.Vector2(radius * 0.68, height * 0.78),
    new THREE.Vector2(radius * 0.95, height * 0.44),
    new THREE.Vector2(radius * 1.03, height * 0.14),
    new THREE.Vector2(radius * 0.86, 0),
    new THREE.Vector2(radius * 0.32, height * 0.18),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.computeVertexNormals();
  return trackGeo(ctx, geo);
}

function createGableRoofGeo(ctx: WorldBuildContext, width: number, height: number, length: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
  geo.translate(0, 0, -length * 0.5);
  geo.computeVertexNormals();
  return trackGeo(ctx, geo);
}

function createCurvedPalmFrondGeo(ctx: WorldBuildContext, length: number, width: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, length, 2, 7);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, length * 0.5);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(z / length, 0, 1);
    const taper = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const archY = Math.sin(t * Math.PI * 0.78) * 1.25 - t * t * 2.15;
    const vFold = -Math.abs(x / (width * 0.5)) * 0.22 * taper;
    pos.setXYZ(i, x * taper, archY + vFold, z);
  }
  geo.computeVertexNormals();
  return trackGeo(ctx, geo);
}

function tileCylinderUVs(geo: THREE.BufferGeometry, tilesU: number, tilesV: number): THREE.BufferGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute | undefined;
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * tilesU, uv.getY(i) * tilesV);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

function createCraggySpireGeo(
  ctx: WorldBuildContext,
  rBot: number,
  h: number,
  radialSegs: number,
  seed: number,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rBot * 0.08, rBot, h, radialSegs, 7);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const h01 = THREE.MathUtils.clamp(y / h + 0.5, 0, 1);
    const ang = Math.atan2(z, x);
    const step = Math.floor(h01 * 5) * 0.07;
    const crag = 0.84 + Math.sin(ang * 3 + seed + h01 * 4.2) * 0.22 + Math.cos(ang * 5 - seed * 1.7) * 0.14 - step;
    const leanX = Math.sin(seed * 1.3) * h01 * rBot * 0.28;
    const leanZ = Math.cos(seed * 0.9) * h01 * rBot * 0.28;
    pos.setXYZ(i, x * crag + leanX, y, z * crag + leanZ);
    const ao = 0.62 + h01 * 0.38;
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return trackGeo(ctx, geo);
}

function createGlacierSeracGeo(ctx: WorldBuildContext, rBot: number, h: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rBot * 0.06, rBot, h, 6, 5);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const h01 = THREE.MathUtils.clamp(y / h + 0.5, 0, 1);
    const ang = Math.atan2(z, x);
    const ledge = 1 - ((Math.round(h01 * 4) % 2) * 0.12) + Math.sin(ang * 4 + seed) * 0.24;
    pos.setXYZ(i, x * ledge + h01 * Math.sin(seed) * 0.18, y, z * ledge + h01 * Math.cos(seed) * 0.18);
    const shade = 0.78 + h01 * 0.28;
    colors[i * 3] = shade * 0.94;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade * 1.05;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return trackGeo(ctx, geo);
}

function createGrassTuftGeo(ctx: WorldBuildContext, bladeCount = 5, height = 0.78): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;
  for (let b = 0; b < bladeCount; b++) {
    const ang = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.38;
    const rad = 0.08 + (b % 3) * 0.07;
    const h = height * (0.72 + ((b * 37) % 10) * 0.055);
    const w = 0.085;
    const cx = Math.cos(ang);
    const cz = Math.sin(ang);
    const px = -cz * w;
    const pz = cx * w;
    const lean = 0.24 + (b % 2) * 0.14;
    const bx = cx * rad;
    const bz = cz * rad;

    positions.push(
      bx - px, 0, bz - pz,
      bx + px, 0, bz + pz,
      bx + cx * lean * 0.45 - px * 0.55, h * 0.54, bz + cz * lean * 0.45 - pz * 0.55,
      bx + cx * lean * 0.45 + px * 0.55, h * 0.54, bz + cz * lean * 0.45 + pz * 0.55,
      bx + cx * lean, h, bz + cz * lean,
    );
    for (let k = 0; k < 5; k++) normals.push(0, 1, 0);
    // Root-to-tip AO: rich darker root transitioning to sunlit blade tip
    colors.push(
      0.38, 0.42, 0.36,
      0.38, 0.42, 0.36,
      0.74, 0.78, 0.72,
      0.74, 0.78, 0.72,
      1.0, 1.0, 0.94,
    );
    indices.push(
      vertOffset + 0, vertOffset + 1, vertOffset + 2,
      vertOffset + 1, vertOffset + 3, vertOffset + 2,
      vertOffset + 2, vertOffset + 3, vertOffset + 4,
    );
    vertOffset += 5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return trackGeo(ctx, geo);
}

function createFernRosetteGeo(ctx: WorldBuildContext): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vo = 0;
  const fronds = 8;
  for (let f = 0; f < fronds; f++) {
    const ang = (f / fronds) * Math.PI * 2 + (f % 2) * 0.19;
    const cx = Math.cos(ang);
    const cz = Math.sin(ang);
    const sx = -cz;
    const sz = cx;
    const inner = f % 2 === 1;
    const len = inner ? 0.78 : 1.08;
    const midY = inner ? 0.56 : 0.42;
    const tipY = inner ? 0.48 : 0.14;
    const w = inner ? 0.115 : 0.135;
    const baseW = 0.035;
    positions.push(
      -sx * baseW, 0.02, -sz * baseW,
      sx * baseW, 0.02, sz * baseW,
      cx * len * 0.52 - sx * w, midY, cz * len * 0.52 - sz * w,
      cx * len * 0.52 + sx * w, midY, cz * len * 0.52 + sz * w,
      cx * len, tipY, cz * len,
    );
    colors.push(
      0.24, 0.34, 0.28,
      0.24, 0.34, 0.28,
      0.56, 0.72, 0.56,
      0.56, 0.72, 0.56,
      0.84, 0.94, 0.78,
    );
    indices.push(
      vo, vo + 2, vo + 1,
      vo + 1, vo + 2, vo + 3,
      vo + 2, vo + 4, vo + 3,
    );
    vo += 5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return trackGeo(ctx, geo);
}

function createReedClusterGeo(ctx: WorldBuildContext): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vo = 0;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const ox = Math.cos(a) * 0.18;
    const oz = Math.sin(a) * 0.18;
    const h = 1.45 + (i % 3) * 0.34;
    const w = 0.06;
    const leanX = Math.cos(a) * 0.22;
    const leanZ = Math.sin(a) * 0.22;
    positions.push(
      ox - w, 0, oz,
      ox + w, 0, oz,
      ox + leanX, h, oz + leanZ,
    );
    colors.push(0.36, 0.42, 0.28, 0.36, 0.42, 0.28, 0.84, 0.86, 0.62);
    indices.push(vo, vo + 1, vo + 2);
    vo += 3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return trackGeo(ctx, geo);
}

function createBrainCoralGeo(ctx: WorldBuildContext, radius: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const groove = 0.86 + Math.sin(x * 8 + z * 6) * 0.12 + Math.cos(y * 7 - x * 5) * 0.1;
    pos.setXYZ(i, x * groove, Math.max(-radius * 0.28, y * 0.72 * groove), z * groove);
  }
  geo.computeVertexNormals();
  return trackGeo(ctx, geo);
}

interface InstanceTransform {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rx?: number;
  ry?: number;
  rz?: number;
  tint?: number;
}

function createInstanced(
  ctx: WorldBuildContext,
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  items: InstanceTransform[],
  castShadow = false,
  receiveShadow = false,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  let hasTint = false;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    _dummy.position.set(it.x, it.y, it.z);
    _dummy.rotation.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0);
    _dummy.scale.set(it.sx, it.sy, it.sz);
    _dummy.updateMatrix();
    mesh.setMatrixAt(i, _dummy.matrix);
    if (it.tint !== undefined) {
      _color.setHex(it.tint);
      mesh.setColorAt(i, _color);
      hasTint = true;
    }
  }
  if (items.length === 0) {
    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();
    mesh.setMatrixAt(0, _dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (hasTint && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  parent.add(mesh);
  return mesh;
}

function buildLanternBatch(
  ctx: WorldBuildContext,
  detailGroup: THREE.Object3D,
  heroGroup: THREE.Object3D,
  spots: Array<{ x: number; baseY: number; z: number; rotY: number; scale?: number }>,
  stoneMat: THREE.Material,
  ironMat: THREE.Material,
  glowMat: THREE.Material,
): void {
  const plinths: InstanceTransform[] = [];
  const shafts: InstanceTransform[] = [];
  const arms: InstanceTransform[] = [];
  const caps: InstanceTransform[] = [];
  const globes: InstanceTransform[] = [];

  for (const s of spots) {
    const sc = s.scale ?? 1;
    const cos = Math.cos(s.rotY);
    const sin = Math.sin(s.rotY);
    const armOff = 0.62 * sc;
    const gx = s.x + sin * armOff;
    const gz = s.z + cos * armOff;
    plinths.push({ x: s.x, y: s.baseY + 0.35 * sc, z: s.z, sx: sc, sy: sc, sz: sc, ry: s.rotY });
    shafts.push({ x: s.x, y: s.baseY + 2.05 * sc, z: s.z, sx: sc, sy: sc, sz: sc, ry: s.rotY });
    arms.push({ x: s.x + sin * (0.34 * sc), y: s.baseY + 3.55 * sc, z: s.z + cos * (0.34 * sc), sx: sc, sy: sc, sz: sc, ry: s.rotY });
    caps.push({ x: gx, y: s.baseY + 3.4 * sc, z: gz, sx: sc, sy: sc, sz: sc, ry: s.rotY });
    globes.push({ x: gx, y: s.baseY + 3.04 * sc, z: gz, sx: sc, sy: sc, sz: sc, ry: s.rotY });
  }

  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.CylinderGeometry(0.24, 0.34, 0.9, 6)), stoneMat, plinths);
  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.CylinderGeometry(0.065, 0.11, 3.3, 6)), ironMat, shafts);
  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.BoxGeometry(0.08, 0.08, 0.78)), ironMat, arms);
  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.ConeGeometry(0.28, 0.28, 4)), ironMat, caps);
  createInstanced(ctx, heroGroup, trackGeo(ctx, new THREE.CylinderGeometry(0.17, 0.12, 0.46, 6)), glowMat, globes);
}

// ============================================================================
// 1. THE KINGDOM OF ELDORIA — Weathered Limestone Citadel, Smoothly Arched
//    Bridge, Retained Proving Terrace, Half-Timbered Wards, Full Market Stalls,
//    Terrain-Conformed Wheat Farms & Multi-Lobe Meadow Groves
// ============================================================================
export function buildEldoria(ctx: WorldBuildContext): void {
  const heroGroup = new THREE.Group();
  const detailGroup = new THREE.Group();
  ctx.root.add(heroGroup);
  ctx.root.add(detailGroup);
  ctx.lodGroups.push({ group: detailGroup, x: 0, z: 22, maxDist: 440 });

  const castleStone = makePbrMat(ctx, ctx.wt.ashlar, {
    color: '#e8e2d5',
    bumpScale: 0.18,
    roughness: 0.86,
    metalness: 0.04,
  });
  const wallTrim = makePbrMat(ctx, ctx.wt.ashlar, {
    color: '#c8bfad',
    bumpScale: 0.12,
    roughness: 0.78,
    metalness: 0.06,
  });
  const plinthStone = makePbrMat(ctx, ctx.wt.darkAshlar, {
    color: '#9c9689',
    bumpScale: 0.22,
    roughness: 0.92,
    metalness: 0.04,
  });
  const cobbleMat = makePbrMat(ctx, ctx.wt.cobbleRoad, {
    color: '#dbd4c6',
    bumpScale: 0.16,
    roughness: 0.88,
    metalness: 0.03,
  });
  const royalRoof = makePbrMat(ctx, ctx.wt.slateRoof, {
    color: '#bfd2ea',
    bumpScale: 0.14,
    roughness: 0.56,
    metalness: 0.18,
  });
  const warmRoof = makePbrMat(ctx, ctx.wt.clayRoof, {
    color: '#e5cab8',
    bumpScale: 0.16,
    roughness: 0.78,
    metalness: 0.04,
  });
  const halfTimberMat = makePbrMat(ctx, ctx.wt.halfTimber, {
    color: '#f2ece0',
    bumpScale: 0.14,
    roughness: 0.88,
    metalness: 0.02,
  });
  const timberMat = makePbrMat(ctx, ctx.wt.timberPlank, {
    color: '#8f7256',
    bumpScale: 0.15,
    roughness: 0.89,
  });
  const barkMat = makePbrMat(ctx, ctx.wt.woodBark, {
    color: '#7a6450',
    bumpScale: 0.22,
    roughness: 0.94,
  });
  const ironMat = makeStandard(ctx, { color: '#262930', roughness: 0.44, metalness: 0.78 });
  const goldMat = makeStandard(ctx, { color: '#d8ad4e', roughness: 0.28, metalness: 0.86 });
  const windowFrameMat = makeStandard(ctx, { color: '#2b241d', roughness: 0.85, metalness: 0.12 });
  const windowGlow = addNightGlowMat(ctx, '#ffc866', 0.28, 2.7);
  const lampGlow = addNightGlowMat(ctx, '#ffd984', 0.52, 3.2);
  const bannerBlue = makeStandard(ctx, { color: '#22497a', roughness: 0.72, side: THREE.DoubleSide });
  const bannerGold = makeStandard(ctx, { color: '#c89638', roughness: 0.62, side: THREE.DoubleSide });
  const boulderMat = makePbrMat(ctx, ctx.wt.graniteRock, { color: '#d8d5cc', bumpScale: 0.26, roughness: 0.92 });
  const leafMat = makeStandard(ctx, {
    color: 0xffffff,
    vertexColors: true,
    map: ctx.wt.foliageLeaf.map,
    bumpMap: ctx.wt.foliageLeaf.bumpMap,
    bumpScale: 0.14,
    roughnessMap: ctx.wt.foliageLeaf.roughnessMap,
    roughness: 0.86,
    metalness: 0.0,
  });

  // Royal Proving Terrace inlaid elemental circle (player spawn vista facing Eldoria Citadel)
  const terraceDiscGeo = trackGeo(ctx, new THREE.CircleGeometry(15.5, 48));
  terraceDiscGeo.rotateX(-Math.PI / 2);
  const discPbr = makeStandard(ctx, {
    color: 0xffffff,
    map: ctx.pbrArenaMap,
    bumpMap: ctx.arenaBumpMap,
    bumpScale: 0.1,
    roughnessMap: ctx.arenaRoughnessMap,
    roughness: 0.64,
    metalness: 0.18,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const discCel = makeStandard(ctx, {
    color: 0xffffff,
    map: ctx.celArenaMap,
    roughness: 0.82,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const terraceDisc = new THREE.Mesh(terraceDiscGeo, discPbr);
  terraceDisc.position.set(0, 15.04, 96);
  terraceDisc.receiveShadow = true;
  heroGroup.add(terraceDisc);
  ctx.provingDiscMatSwap = { mesh: terraceDisc, cel: discCel, pbr: discPbr };

  // Massive masonry retaining wall drum & buttresses grounding the terrace rim above the river drop
  const retainingWall = new THREE.Mesh(
    tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(16.0, 18.2, 16, 32)), 3.2, 1),
    castleStone,
  );
  retainingWall.position.set(0, 7.0, 96);
  retainingWall.receiveShadow = true;
  heroGroup.add(retainingWall);
  ctx.collision.addCylinder({
    x: 0,
    z: 96,
    radius: 16.0,
    minY: -2.0,
    maxY: 14.55,
    kind: 'wall',
  });

  const retainingFoot = new THREE.Mesh(
    tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(18.0, 19.2, 4.2, 24)), 3.6, 0.5),
    plinthStone,
  );
  retainingFoot.position.set(0, -0.4, 96);
  heroGroup.add(retainingFoot);

  const buttressGeo = trackGeo(ctx, new THREE.BoxGeometry(1.7, 15.6, 2.8));
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const bx = Math.cos(ang) * 16.5;
    const bz = 96 + Math.sin(ang) * 16.5;
    if (Math.abs(bx) < 6.4 && bz < 86) continue; // clear north bridge abutment
    const rotY = -ang + Math.PI / 2;
    const bMesh = new THREE.Mesh(buttressGeo, wallTrim);
    bMesh.position.set(bx, 7.1, bz);
    bMesh.rotation.y = rotY;
    heroGroup.add(bMesh);
    ctx.collision.addBox({
      x: bx,
      z: bz,
      halfW: 0.85,
      halfD: 1.4,
      minY: -1.0,
      maxY: 14.6,
      rotY,
      kind: 'wall',
    });
  }

  const rimGeo = trackGeo(ctx, new THREE.TorusGeometry(15.85, 0.42, 8, 48));
  rimGeo.rotateX(Math.PI / 2);
  const rimMesh = new THREE.Mesh(rimGeo, wallTrim);
  rimMesh.position.set(0, 15.16, 96);
  heroGroup.add(rimMesh);

  // Ornate wrought-iron lamps framing terrace rim (keeping -Z bridge corridor & east Manor path unobstructed)
  const lampSpots: Array<{ x: number; baseY: number; z: number; rotY: number; scale?: number }> = [];
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const ang = -Math.PI / 2 + i * 0.44;
    const lx = Math.cos(ang) * 16.1;
    const lz = 96 + Math.sin(ang) * 16.1;
    if (lx > 13.5 && Math.abs(lz - 96) < 3.6) continue;
    lampSpots.push({ x: lx, baseY: 15.0, z: lz, rotY: Math.atan2(-lx, 96 - lz), scale: 1.05 });
    ctx.collision.addCylinder({
      x: lx,
      z: lz,
      radius: 0.34,
      minY: 14.5,
      maxY: 18.8,
      kind: 'prop',
    });
  }

  // Grand Sovereign Arched Stone River Bridge (14 smoothly tilted cobblestone deck spans z=87..45)
  const bridgeGroup = new THREE.Group();
  const deckSegs = 14;
  const zStart = 87.2;
  const zEnd = 44.8;
  const segDz = (zStart - zEnd) / deckSegs;
  const deckGeo = trackGeo(ctx, new THREE.BoxGeometry(13.2, 1.55, segDz + 0.45));
  const apronGeo = trackGeo(ctx, new THREE.BoxGeometry(13.6, 0.42, segDz + 0.48));
  const parapetGeo = trackGeo(ctx, new THREE.BoxGeometry(0.72, 1.18, segDz + 0.35));
  const copingGeo = trackGeo(ctx, new THREE.BoxGeometry(0.92, 0.24, segDz + 0.38));

  for (let i = 0; i < deckSegs; i++) {
    const z = zStart - (i + 0.5) * segDz;
    const yCenter = getEldoriaBridgeY(z);
    const yPrev = getEldoriaBridgeY(z + segDz * 0.5);
    const yNext = getEldoriaBridgeY(z - segDz * 0.5);
    const slopeZ = (yPrev - yNext) / segDz;
    const pitchX = -Math.atan(slopeZ);

    const span = new THREE.Group();
    span.position.set(0, yCenter, z);
    span.rotation.x = pitchX;

    const deck = new THREE.Mesh(deckGeo, cobbleMat);
    deck.position.y = -0.78;
    deck.receiveShadow = true;
    const apron = new THREE.Mesh(apronGeo, wallTrim);
    apron.position.y = -0.18;

    for (const side of [-6.25, 6.25]) {
      const parapet = new THREE.Mesh(parapetGeo, castleStone);
      parapet.position.set(side, 0.56, 0);
      const coping = new THREE.Mesh(copingGeo, wallTrim);
      coping.position.set(side, 1.24, 0);
      span.add(parapet, coping);
      ctx.collision.addBox({
        x: side,
        z,
        halfW: 0.46,
        halfD: segDz * 0.5 + 0.14,
        minY: yCenter - 0.5,
        maxY: yCenter + 1.48,
        kind: 'bridge',
      });
    }
    span.add(deck, apron);
    bridgeGroup.add(span);

    if (i === 2 || i === 6 || i === 10) {
      lampSpots.push({ x: -6.25, baseY: yCenter + 1.26, z, rotY: Math.PI / 2, scale: 0.92 });
      lampSpots.push({ x: 6.25, baseY: yCenter + 1.26, z, rotY: -Math.PI / 2, scale: 0.92 });
    }
  }

  // Deep masonry bridge piers with angled river cutwater prows & semicircular stone arch ribs
  const pierGeo = trackGeo(ctx, new THREE.BoxGeometry(12.6, 20, 3.2));
  const prowGeo = trackGeo(ctx, new THREE.CylinderGeometry(1.65, 2.0, 20, 3));
  const pierPositions = [55.5, 66.0, 76.5];
  for (const pz of pierPositions) {
    const topY = getEldoriaBridgeY(pz) - 1.1;
    const pier = new THREE.Mesh(pierGeo, castleStone);
    pier.position.set(0, topY - 10, pz);
    bridgeGroup.add(pier);
    ctx.collision.addBox({
      x: 0,
      z: pz,
      halfW: 6.5,
      halfD: 1.7,
      minY: -12,
      maxY: topY,
      kind: 'bridge',
    });
    for (const side of [-6.3, 6.3]) {
      const prow = new THREE.Mesh(prowGeo, plinthStone);
      prow.position.set(side, topY - 10, pz);
      prow.rotation.y = side > 0 ? Math.PI / 6 : -Math.PI / 6;
      bridgeGroup.add(prow);
    }
  }
  const archSpanCenters = [50.2, 60.75, 71.25, 81.8];
  const archGeo = trackGeo(ctx, new THREE.TorusGeometry(4.85, 0.82, 6, 16, Math.PI));
  archGeo.rotateY(Math.PI / 2);
  for (const az of archSpanCenters) {
    const crownY = getEldoriaBridgeY(az) - 5.95;
    for (const side of [-5.5, 0, 5.5]) {
      const arch = new THREE.Mesh(archGeo, side === 0 ? plinthStone : wallTrim);
      arch.position.set(side, crownY, az);
      bridgeGroup.add(arch);
    }
  }
  heroGroup.add(bridgeGroup);

  // Enterable Warden's Stone Manor beside Proving Terrace (center at x=24, z=96, doorway at x=18.2 facing -X spawn)
  {
    const manorY = 15.0;
    const floorTop = 15.25;
    const wallTop = 19.7;
    const manor = new THREE.Group();
    manor.position.set(24, manorY, 96);

    const mPlinth = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(12.4, 5.25, 10.4)), plinthStone);
    mPlinth.position.set(0, -2.375, 0);
    mPlinth.receiveShadow = true;
    manor.add(mPlinth);
    ctx.collision.addBox({
      x: 24,
      z: 96,
      halfW: 6.2,
      halfD: 5.2,
      minY: 10.0,
      maxY: floorTop,
      layer: CollisionLayer.FLOOR_CEILING,
      kind: 'floor',
      walkableTop: true,
    });

    // Two wide stone front threshold steps linking terrace rim (x=15.8..16.5) smoothly to Manor doorway (x=18.2)
    const step1 = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.6, 0.45, 3.8)), wallTrim);
    step1.position.set(-7.3, -0.10, 0);
    const step2 = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.2, 0.65, 3.5)), wallTrim);
    step2.position.set(-6.15, -0.075, 0);
    manor.add(step1, step2);
    ctx.collision.addBox({
      x: 16.7,
      z: 96,
      halfW: 0.82,
      halfD: 1.9,
      minY: 14.5,
      maxY: 15.13,
      layer: CollisionLayer.FLOOR_CEILING,
      kind: 'stairs',
      walkableTop: true,
    });
    ctx.collision.addBox({
      x: 17.85,
      z: 96,
      halfW: 0.6,
      halfD: 1.75,
      minY: 14.5,
      maxY: 15.25,
      layer: CollisionLayer.FLOOR_CEILING,
      kind: 'stairs',
      walkableTop: true,
    });

    // West front wall split around 2.6m-wide entrance doorway (z in [94.7, 97.3])
    const wNorth = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(0.7, 4.45, 3.7)), castleStone);
    wNorth.position.set(-5.8, 2.475, -3.15);
    const wSouth = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(0.7, 4.45, 3.7)), castleStone);
    wSouth.position.set(-5.8, 2.475, 3.15);
    const wLintel = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(0.84, 1.05, 3.1)), wallTrim);
    wLintel.position.set(-5.8, 4.175, 0);
    for (const pz of [-1.45, 1.45]) {
      const jamb = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(0.82, 3.45, 0.28)), wallTrim);
      jamb.position.set(-5.8, 1.975, pz);
      manor.add(jamb);
    }
    manor.add(wNorth, wSouth, wLintel);
    ctx.collision.addBox({ x: 18.2, z: 92.85, halfW: 0.35, halfD: 1.85, minY: 14.8, maxY: wallTop, kind: 'building' });
    ctx.collision.addBox({ x: 18.2, z: 99.15, halfW: 0.35, halfD: 1.85, minY: 14.8, maxY: wallTop, kind: 'building' });
    ctx.collision.addBox({
      x: 18.2,
      z: 96,
      halfW: 0.4,
      halfD: 1.35,
      minY: 18.65,
      maxY: wallTop,
      layer: CollisionLayer.FLOOR_CEILING,
      kind: 'wall',
    });

    // East back wall + stone hearth
    const eWall = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(0.7, 4.45, 10.0)), castleStone);
    eWall.position.set(5.8, 2.475, 0);
    const hearth = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.1, 4.2, 2.5)), plinthStone);
    hearth.position.set(5.05, 2.35, 0);
    const ember = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(0.42, 0.65, 1.25)), lampGlow);
    ember.position.set(4.52, 0.72, 0);
    manor.add(eWall, hearth, ember);
    ctx.collision.addBox({ x: 29.8, z: 96, halfW: 0.35, halfD: 5.0, minY: 14.8, maxY: wallTop, kind: 'building' });
    ctx.collision.addBox({ x: 29.05, z: 96, halfW: 0.55, halfD: 1.25, minY: floorTop, maxY: wallTop, kind: 'prop' });

    // North & South walls with framed non-traversable stained windows
    for (const side of [-1, 1] as const) {
      const wz = side * 4.7;
      const worldZ = 96 + wz;
      const wWest = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(4.4, 4.45, 0.65)), halfTimberMat);
      wWest.position.set(-3.4, 2.475, wz);
      const wEast = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(4.4, 4.45, 0.65)), halfTimberMat);
      wEast.position.set(3.4, 2.475, wz);
      const sill = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(2.5, 1.35, 0.76)), castleStone);
      sill.position.set(0, 0.925, wz);
      const topBar = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(2.5, 1.45, 0.72)), castleStone);
      topBar.position.set(0, 3.975, wz);
      const glass = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(2.2, 1.65, 0.16)), windowGlow);
      glass.position.set(0, 2.42, wz);
      const mullionV = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(0.14, 1.72, 0.24)), windowFrameMat);
      mullionV.position.set(0, 2.42, wz);
      const mullionH = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(2.25, 0.14, 0.24)), windowFrameMat);
      mullionH.position.set(0, 2.42, wz);
      manor.add(wWest, wEast, sill, topBar, glass, mullionV, mullionH);
      // Full-height wall collider blocks walking or jumping through the closed framed window
      ctx.collision.addBox({ x: 24, z: worldZ, halfW: 5.8, halfD: 0.36, minY: 14.8, maxY: wallTop, kind: 'building' });
    }

    // Ceiling slab + timber beams + pitched gable slate roof
    const ceiling = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(12.2, 0.5, 10.2)), timberMat);
    ceiling.position.set(0, 4.95, 0);
    const roof = new THREE.Mesh(createGableRoofGeo(ctx, 13.0, 4.2, 10.8), royalRoof);
    roof.position.set(0, 5.15, 0);
    roof.rotation.y = Math.PI / 2;
    const chimney = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.3, 4.6, 1.4)), castleStone);
    chimney.position.set(4.9, 6.8, 0);
    manor.add(ceiling, roof, chimney);
    ctx.collision.addBox({
      x: 24,
      z: 96,
      halfW: 6.2,
      halfD: 5.2,
      minY: wallTop,
      maxY: 24.0,
      layer: CollisionLayer.FLOOR_CEILING,
      kind: 'ceiling',
    });

    // Interior oak warden's table + lantern
    const tableTop = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(2.4, 0.16, 1.4)), timberMat);
    tableTop.position.set(0.2, 1.05, -2.2);
    const tableBase = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.8, 0.8, 0.9)), barkMat);
    tableBase.position.set(0.2, 0.62, -2.2);
    const lanternOrb = new THREE.Mesh(trackGeo(ctx, new THREE.SphereGeometry(0.26, 8, 8)), lampGlow);
    lanternOrb.position.set(0.2, 1.42, -2.2);
    manor.add(tableTop, tableBase, lanternOrb);
    ctx.collision.addBox({ x: 24.2, z: 93.8, halfW: 1.2, halfD: 0.72, minY: floorTop, maxY: floorTop + 1.15, kind: 'prop' });

    ctx.root.add(manor);

    // Closed interactive hinged Oak Door on West entrance (pivot at (18.2, 15.25, 94.7))
    const doorPivot = new THREE.Group();
    doorPivot.position.set(18.2, floorTop, 94.7);
    const doorLeaf = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(2.6, 3.38, 0.24)), timberMat);
    doorLeaf.position.set(1.3, 1.69, 0);
    const doorBrace = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(2.5, 0.18, 0.3)), ironMat);
    doorBrace.position.set(1.3, 2.35, 0);
    const doorHandle = new THREE.Mesh(trackGeo(ctx, new THREE.SphereGeometry(0.14, 8, 8)), goldMat);
    doorHandle.position.set(2.25, 1.55, -0.18);
    doorPivot.add(doorLeaf, doorBrace, doorHandle);
    ctx.root.add(doorPivot);

    const doorColId = ctx.collision.addBox({
      x: 18.2,
      z: 96,
      halfW: 1.3,
      halfD: 0.15,
      minY: floorTop - 0.2,
      maxY: 18.65,
      rotY: -Math.PI / 2,
      layer: CollisionLayer.DOOR,
      kind: 'door',
      doorId: 'eldoria_manor_door',
    });
    ctx.collision.registerDoor({
      id: 'eldoria_manor_door',
      label: "Warden's Oak Door",
      sublabel: "Warden's Stone Manor",
      kind: 'hinged',
      interactX: 18.2,
      interactY: floorTop,
      interactZ: 96,
      interactRadius: 4.4,
      accentHex: '#f0b85a',
      isOpen: false,
      openProgress: 0,
      speed: 2.6,
      mesh: doorPivot,
      pivotX: 18.2,
      pivotY: floorTop,
      pivotZ: 94.7,
      baseRotY: -Math.PI / 2,
      closedAngle: 0,
      openAngle: Math.PI * 0.56,
      closedY: floorTop,
      openY: floorTop,
      leafWidth: 2.6,
      leafHalfThick: 0.15,
      leafSignX: 1,
      colliderId: doorColId,
    });
  }

  // Monumental circular curtain walls (radius 54m around (0, 8)) with deep flared plinth skirts & stringcourses
  const wallR = 54;
  const wallCount = 14;
  const wallSegGeo = trackGeo(ctx, new THREE.BoxGeometry(24.8, 17, 4.4));
  const wallSkirtGeo = trackGeo(ctx, new THREE.BoxGeometry(25.2, 6.5, 5.6));
  const wallCourseGeo = trackGeo(ctx, new THREE.BoxGeometry(25.2, 0.72, 4.95));
  const towerCylGeo = trackGeo(ctx, new THREE.CylinderGeometry(4.2, 4.9, 25, 12));
  const towerSkirtGeo = trackGeo(ctx, new THREE.CylinderGeometry(5.0, 6.1, 7, 12));
  const towerRingGeo = trackGeo(ctx, new THREE.TorusGeometry(4.55, 0.36, 6, 16));
  towerRingGeo.rotateX(Math.PI / 2);
  const towerRoofGeo = trackGeo(ctx, new THREE.ConeGeometry(5.25, 10.8, 12));
  const finialGeo = trackGeo(ctx, new THREE.ConeGeometry(0.4, 3.5, 6));
  const merlonGeo = trackGeo(ctx, new THREE.BoxGeometry(1.7, 1.75, 1.35));
  const winFrameGeo = trackGeo(ctx, new THREE.BoxGeometry(1.28, 1.78, 0.22));
  const winBoxGeo = trackGeo(ctx, new THREE.BoxGeometry(0.92, 1.42, 0.28));
  const merlons: InstanceTransform[] = [];
  const winFrames: InstanceTransform[] = [];
  const windows: InstanceTransform[] = [];

  const pushWindow = (x: number, y: number, z: number, sx: number, sy: number, ry = 0) => {
    winFrames.push({ x, y, z, sx, sy, sz: 1, ry });
    windows.push({ x, y, z, sx, sy, sz: 1, ry });
  };

  for (let i = 0; i < wallCount; i++) {
    const a0 = (i / wallCount) * Math.PI * 2;
    const a1 = ((i + 1) / wallCount) * Math.PI * 2;
    const am = (a0 + a1) * 0.5;
    const mx = Math.cos(am) * wallR;
    const mz = 8 + Math.sin(am) * wallR;

    const isSouthGate = Math.abs(mx) < 13 && mz > 40;
    const isWestGate = Math.abs(mz - 8) < 12 && mx < -38;
    const isEastGate = Math.abs(mz - 8) < 12 && mx > 38;
    const isNorthGate = Math.abs(mx) < 13 && mz < -32;

    if (!isSouthGate && !isWestGate && !isEastGate && !isNorthGate) {
      const gy = sampleTerrainHeight(mx, mz);
      const wy = Math.max(gy, 13.5);
      const rotY = -am + Math.PI / 2;
      const seg = new THREE.Mesh(wallSegGeo, castleStone);
      seg.position.set(mx, wy + 5.5, mz);
      seg.rotation.y = rotY;
      seg.receiveShadow = true;
      const skirt = new THREE.Mesh(wallSkirtGeo, plinthStone);
      skirt.position.set(mx, wy - 2.6, mz);
      skirt.rotation.y = rotY;
      const course = new THREE.Mesh(wallCourseGeo, wallTrim);
      course.position.set(mx, wy + 13.6, mz);
      course.rotation.y = rotY;
      heroGroup.add(seg, skirt, course);
      ctx.collision.addBox({
        x: mx,
        z: mz,
        halfW: 12.4,
        halfD: 2.3,
        minY: wy - 5.5,
        maxY: wy + 14.2,
        rotY,
        kind: 'wall',
      });

      for (let m = -3; m <= 3; m++) {
        const tx = -Math.sin(am) * m * 3.2;
        const tz = Math.cos(am) * m * 3.2;
        merlons.push({
          x: mx + tx + Math.cos(am) * 1.6,
          y: wy + 14.7,
          z: mz + tz + Math.sin(am) * 1.6,
          sx: 1,
          sy: 1,
          sz: 1,
          ry: rotY,
        });
      }
    }

    const vx = Math.cos(a0) * wallR;
    const vz = 8 + Math.sin(a0) * wallR;
    if (Math.abs(vx) < 9 && vz > 42) continue;
    const tgy = Math.max(sampleTerrainHeight(vx, vz), 13.5);
    const tower = new THREE.Mesh(towerCylGeo, castleStone);
    tower.position.set(vx, tgy + 9.4, vz);
    tower.castShadow = true;
    tower.receiveShadow = true;
    const tSkirt = new THREE.Mesh(towerSkirtGeo, plinthStone);
    tSkirt.position.set(vx, tgy - 2.5, vz);
    const tRing = new THREE.Mesh(towerRingGeo, wallTrim);
    tRing.position.set(vx, tgy + 21.5, vz);
    const roof = new THREE.Mesh(towerRoofGeo, royalRoof);
    roof.position.set(vx, tgy + 26.8, vz);
    const fin = new THREE.Mesh(finialGeo, goldMat);
    fin.position.set(vx, tgy + 33.4, vz);
    heroGroup.add(tower, tSkirt, tRing, roof, fin);
    ctx.collision.addCylinder({
      x: vx,
      z: vz,
      radius: 4.9,
      minY: tgy - 6,
      maxY: tgy + 22,
      kind: 'tower',
    });

    for (const side of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      pushWindow(
        vx + Math.cos(side) * 4.35,
        tgy + 16.2,
        vz + Math.sin(side) * 4.35,
        0.88,
        1.48,
        -side + Math.PI / 2,
      );
    }
  }

  // Highgate Bastion — Monumental Southern Twin-Tower Arch facing player spawn with raised iron portcullis & wind banners
  const gateY = 14.0;
  const gateTowerGeo = trackGeo(ctx, new THREE.CylinderGeometry(5.1, 5.9, 34, 14));
  const gateSkirtGeo = trackGeo(ctx, new THREE.CylinderGeometry(6.0, 7.2, 8.5, 14));
  const gateRingGeo = trackGeo(ctx, new THREE.TorusGeometry(5.35, 0.42, 6, 18));
  gateRingGeo.rotateX(Math.PI / 2);
  const gateRoofGeo = trackGeo(ctx, new THREE.ConeGeometry(6.35, 14.6, 14));

  for (const sx of [-11.5, 11.5]) {
    const gt = new THREE.Mesh(gateTowerGeo, castleStone);
    gt.position.set(sx, gateY + 13.5, 48);
    gt.castShadow = true;
    gt.receiveShadow = true;
    const gs = new THREE.Mesh(gateSkirtGeo, plinthStone);
    gs.position.set(sx, gateY - 3.0, 48);
    const ringLo = new THREE.Mesh(gateRingGeo, wallTrim);
    ringLo.position.set(sx, gateY + 14.2, 48);
    const ringHi = new THREE.Mesh(gateRingGeo, wallTrim);
    ringHi.position.set(sx, gateY + 29.8, 48);
    const gr = new THREE.Mesh(gateRoofGeo, royalRoof);
    gr.position.set(sx, gateY + 37.2, 48);
    const gf = new THREE.Mesh(finialGeo, goldMat);
    gf.position.set(sx, gateY + 46.0, 48);
    gf.scale.setScalar(1.3);
    heroGroup.add(gt, gs, ringLo, ringHi, gr, gf);
    ctx.collision.addCylinder({
      x: sx,
      z: 48,
      radius: 5.85,
      minY: gateY - 6,
      maxY: gateY + 31,
      kind: 'tower',
    });

    // Top-pivoted heraldic banners gently rippling in the wind
    const bannerPivot = new THREE.Group();
    bannerPivot.position.set(sx, gateY + 22.3, 53.95);
    const rod = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(0.12, 0.12, 3.2, 6)), goldMat);
    rod.rotation.z = Math.PI / 2;
    const banner = new THREE.Mesh(trackGeo(ctx, new THREE.PlaneGeometry(2.6, 9.2)), bannerBlue);
    banner.position.y = -4.6;
    const bTrim = new THREE.Mesh(trackGeo(ctx, new THREE.PlaneGeometry(0.76, 8.8)), bannerGold);
    bTrim.position.set(0, -4.6, 0.06);
    bannerPivot.add(rod, banner, bTrim);
    heroGroup.add(bannerPivot);
    ctx.windItems.push({ obj: bannerPivot, baseRx: -0.03, baseRz: 0, amp: 0.055, speed: 1.9, phase: sx > 0 ? 0.9 : 0 });

    for (const wy of [gateY + 10.6, gateY + 24.4, gateY + 27.6]) {
      pushWindow(sx, wy, 53.55, 1.12, 1.65, 0);
      pushWindow(sx * 0.72, wy, 52.55, 0.85, 1.4, sx > 0 ? -0.45 : 0.45);
    }
    lampSpots.push({ x: sx * 0.64, baseY: gateY, z: 52.8, rotY: sx > 0 ? -Math.PI / 2 : Math.PI / 2, scale: 1.18 });
  }

  const lintel = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(19, 8.2, 6.2)), castleStone);
  lintel.position.set(0, gateY + 19.5, 48);
  const gateCrown = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(20.6, 1.35, 7.1)), wallTrim);
  gateCrown.position.set(0, gateY + 24.0, 48);
  const gateArchTrim = new THREE.Mesh(trackGeo(ctx, new THREE.TorusGeometry(6.8, 0.85, 8, 18, Math.PI)), wallTrim);
  gateArchTrim.position.set(0, gateY + 9.2, 50.85);
  heroGroup.add(lintel, gateCrown, gateArchTrim);
  ctx.collision.addBox({
    x: 0,
    z: 48,
    halfW: 9.5,
    halfD: 3.1,
    minY: gateY + 15.4,
    maxY: gateY + 24.7,
    layer: CollisionLayer.FLOOR_CEILING,
    kind: 'ceiling',
  });

  // Interactive wrought-iron portcullis lattice suspended cleanly overhead (open by default; [F] lowers/raises)
  const portcullis = new THREE.Group();
  portcullis.position.set(0, gateY + 13.0, 48.2);
  const vBarGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.11, 0.11, 5.6, 5));
  for (let bx = -5.6; bx <= 5.6; bx += 1.4) {
    const bar = new THREE.Mesh(vBarGeo, ironMat);
    bar.position.x = bx;
    portcullis.add(bar);
  }
  const hBarGeo = trackGeo(ctx, new THREE.BoxGeometry(12.2, 0.2, 0.22));
  for (const by of [-2.2, -0.4, 1.4]) {
    const bar = new THREE.Mesh(hBarGeo, ironMat);
    bar.position.y = by;
    portcullis.add(bar);
  }
  heroGroup.add(portcullis);
  const portcullisColId = ctx.collision.addBox({
    x: 0,
    z: 48.2,
    halfW: 6.2,
    halfD: 0.42,
    minY: gateY + 10.2,
    maxY: gateY + 15.8,
    layer: CollisionLayer.DOOR,
    kind: 'door',
    doorId: 'highgate_portcullis',
  });
  ctx.collision.registerDoor({
    id: 'highgate_portcullis',
    label: 'Highgate Portcullis',
    sublabel: 'Eldoria Gatehouse',
    kind: 'portcullis',
    interactX: 0,
    interactY: gateY,
    interactZ: 48.2,
    interactRadius: 7.5,
    accentHex: '#7aa7ff',
    isOpen: true,
    openProgress: 1,
    speed: 1.9,
    mesh: portcullis,
    pivotX: 0,
    pivotY: gateY + 13.0,
    pivotZ: 48.2,
    baseRotY: 0,
    closedAngle: 0,
    openAngle: 0,
    closedY: gateY + 3.0,
    openY: gateY + 13.0,
    leafWidth: 12.4,
    leafHalfThick: 0.42,
    leafSignX: 1,
    colliderId: portcullisColId,
  });

  for (let i = -3; i <= 3; i++) {
    merlons.push({ x: i * 2.8, y: gateY + 25.4, z: 50.8, sx: 1.1, sy: 1.2, sz: 1 });
  }

  // Soaring Royal Palace & Enterable Cathedral Citadel crowning the elevated acropolis (0, 22, -24)
  const palY = 22.0;
  const palace = new THREE.Group();
  palace.position.set(0, palY, -24);

  const plinth = new THREE.Mesh(
    tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(24.5, 29, 13, 14)), 4.2, 1),
    plinthStone,
  );
  plinth.position.y = -5.6;
  plinth.receiveShadow = true;
  const plinthTrim = new THREE.Mesh(
    tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(25.2, 25.4, 1.1, 14)), 4.4, 0.25),
    wallTrim,
  );
  plinthTrim.position.y = 0.8;
  palace.add(plinth, plinthTrim);

  // Cathedral stone steps leading onto the Citadel portal from the plaza (-1..-11)
  const citStepGeo = trackGeo(ctx, new THREE.BoxGeometry(8.6, 0.72, 1.4));
  for (let s = 0; s < 5; s++) {
    const stepZ = -10.8 - s * 0.9;
    const stepTop = 21.3 + s * 0.22;
    const st = new THREE.Mesh(citStepGeo, wallTrim);
    st.position.set(0, stepTop - palY - 0.36, stepZ + 24);
    palace.add(st);
  }
  ctx.collision.addBox({
    x: 0,
    z: -12.6,
    halfW: 4.3,
    halfD: 2.4,
    minY: 20.5,
    maxY: 22.15,
    layer: CollisionLayer.FLOOR_CEILING,
    kind: 'stairs',
    walkableTop: true,
    slopeZ: -0.25,
    slopeBaseY: 21.75,
  });

  // Hollow walkable Cathedral Hall replacing solid mainHall (x in [-13, 13], z in [-34, -14], floor y=22.15, ceiling y=33.5)
  const hallFloor = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(26, 1.2, 20)), cobbleMat);
  hallFloor.position.set(0, -0.45, 0);
  hallFloor.receiveShadow = true;
  const wallNorth = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(26, 22, 1.6)), castleStone);
  wallNorth.position.set(0, 11, -9.2);
  const wallWest = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.6, 22, 20)), castleStone);
  wallWest.position.set(-12.2, 11, 0);
  const wallEast = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.6, 22, 20)), castleStone);
  wallEast.position.set(12.2, 11, 0);
  const wallSouthW = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(9.8, 22, 1.6)), castleStone);
  wallSouthW.position.set(-8.1, 11, 9.2);
  const wallSouthE = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(9.8, 22, 1.6)), castleStone);
  wallSouthE.position.set(8.1, 11, 9.2);
  const southArch = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(6.8, 14.8, 1.8)), castleStone);
  southArch.position.set(0, 14.6, 9.2);
  const hallVault = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(26, 10.5, 20)), castleStone);
  hallVault.position.set(0, 16.75, 0);
  const hallCornice = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(27.4, 1.25, 21.4)), wallTrim);
  hallCornice.position.y = 22.1;
  palace.add(hallFloor, wallNorth, wallWest, wallEast, wallSouthW, wallSouthE, southArch, hallVault, hallCornice);

  ctx.collision.addBox({
    x: 0,
    z: -24,
    halfW: 13.2,
    halfD: 10.2,
    minY: 16.0,
    maxY: 22.15,
    layer: CollisionLayer.FLOOR_CEILING,
    kind: 'floor',
    walkableTop: true,
  });
  ctx.collision.addBox({ x: 0, z: -33.2, halfW: 13.0, halfD: 0.85, minY: 21.0, maxY: 44.0, kind: 'building' });
  ctx.collision.addBox({ x: -12.2, z: -24, halfW: 0.85, halfD: 10.0, minY: 21.0, maxY: 44.0, kind: 'building' });
  ctx.collision.addBox({ x: 12.2, z: -24, halfW: 0.85, halfD: 10.0, minY: 21.0, maxY: 44.0, kind: 'building' });
  ctx.collision.addBox({ x: -8.1, z: -14.8, halfW: 4.9, halfD: 0.85, minY: 21.0, maxY: 44.0, kind: 'building' });
  ctx.collision.addBox({ x: 8.1, z: -14.8, halfW: 4.9, halfD: 0.85, minY: 21.0, maxY: 44.0, kind: 'building' });
  ctx.collision.addBox({
    x: 0,
    z: -14.8,
    halfW: 3.3,
    halfD: 0.9,
    minY: 29.2,
    maxY: 44.0,
    layer: CollisionLayer.FLOOR_CEILING,
    kind: 'ceiling',
  });
  ctx.collision.addBox({
    x: 0,
    z: -24,
    halfW: 13.2,
    halfD: 10.2,
    minY: 33.5,
    maxY: 44.0,
    layer: CollisionLayer.FLOOR_CEILING,
    kind: 'ceiling',
  });

  // Interior Cathedral pillars framing the throne dais (keeps center arena clear for Auren & Vael)
  const intPillarGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.75, 0.92, 11.4, 10));
  for (const [px, pz] of [[-9.6, -29.5], [9.6, -29.5], [-9.6, -24.5], [9.6, -24.5]]) {
    const ip = new THREE.Mesh(intPillarGeo, wallTrim);
    ip.position.set(px, 5.7, pz + 24);
    palace.add(ip);
    ctx.collision.addCylinder({ x: px, z: pz, radius: 0.95, minY: palY, maxY: palY + 11.5, kind: 'pillar' });
  }

  // Interactive Twin Cathedral Doors at Citadel South Portal (open by default for Ch.3 quest & boss)
  const citDoorW = 3.2;
  const citPivotL = new THREE.Group();
  citPivotL.position.set(-3.2, palY + 0.15, -14.8);
  const citLeafL = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(citDoorW, 6.8, 0.36)), timberMat);
  citLeafL.position.set(citDoorW * 0.5, 3.4, 0);
  const citTrimL = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(citDoorW - 0.15, 0.3, 0.44)), goldMat);
  citTrimL.position.set(citDoorW * 0.5, 4.4, 0);
  citPivotL.add(citLeafL, citTrimL);
  ctx.root.add(citPivotL);

  const citPivotR = new THREE.Group();
  citPivotR.position.set(3.2, palY + 0.15, -14.8);
  const citLeafR = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(citDoorW, 6.8, 0.36)), timberMat);
  citLeafR.position.set(-citDoorW * 0.5, 3.4, 0);
  const citTrimR = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(citDoorW - 0.15, 0.3, 0.44)), goldMat);
  citTrimR.position.set(-citDoorW * 0.5, 4.4, 0);
  citPivotR.add(citLeafR, citTrimR);
  ctx.root.add(citPivotR);

  const citColL = ctx.collision.addBox({
    x: -1.6,
    z: -14.8,
    halfW: citDoorW * 0.5,
    halfD: 0.22,
    minY: palY,
    maxY: palY + 7.0,
    layer: CollisionLayer.DOOR,
    kind: 'door',
    doorId: 'citadel_door',
  });
  const citColR = ctx.collision.addBox({
    x: 1.6,
    z: -14.8,
    halfW: citDoorW * 0.5,
    halfD: 0.22,
    minY: palY,
    maxY: palY + 7.0,
    layer: CollisionLayer.DOOR,
    kind: 'door',
    doorId: 'citadel_door',
  });
  ctx.collision.registerDoor({
    id: 'citadel_door',
    label: 'Citadel Cathedral Gates',
    sublabel: 'Eldoria Royal Citadel',
    kind: 'double_hinged',
    interactX: 0,
    interactY: palY + 0.15,
    interactZ: -14.8,
    interactRadius: 5.5,
    accentHex: '#f2c96b',
    isOpen: true,
    openProgress: 1,
    speed: 2.2,
    mesh: citPivotL,
    pivotX: -3.2,
    pivotY: palY + 0.15,
    pivotZ: -14.8,
    baseRotY: 0,
    closedAngle: 0,
    openAngle: Math.PI * 0.52,
    closedY: palY + 0.15,
    openY: palY + 0.15,
    leafWidth: citDoorW,
    leafHalfThick: 0.22,
    leafSignX: 1,
    colliderId: citColL,
    meshB: citPivotR,
    pivotBX: 3.2,
    pivotBZ: -14.8,
    closedAngleB: 0,
    openAngleB: -Math.PI * 0.52,
    leafSignXB: -1,
    colliderIdB: citColR,
  });

  // Corner palace buttresses
  const palButtGeo = trackGeo(ctx, new THREE.BoxGeometry(1.8, 21.5, 2.2));
  for (const bx of [-12.6, 0, 12.6]) {
    const pb = new THREE.Mesh(palButtGeo, wallTrim);
    pb.position.set(bx, 10.8, 10.2);
    if (bx !== 0) palace.add(pb);
  }

  const sideWingGeo = trackGeo(ctx, new THREE.BoxGeometry(16, 16, 13));
  for (const sx of [-16, 16]) {
    const wing = new THREE.Mesh(sideWingGeo, castleStone);
    wing.position.set(sx, 8, 2);
    const wTrim = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(16.9, 0.9, 13.9)), wallTrim);
    wTrim.position.set(sx, 16.0, 2);
    const wRoof = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(9.8, 9.8, 4)), royalRoof);
    wRoof.position.set(sx, 21.1, 2);
    wRoof.rotation.y = Math.PI / 4;
    palace.add(wing, wTrim, wRoof);
    // Register exterior projection of side wings beyond Cathedral Hall walls
    ctx.collision.addBox({
      x: sx > 0 ? 18.5 : -18.5,
      z: -22,
      halfW: 5.5,
      halfD: 6.5,
      minY: palY - 2,
      maxY: palY + 17,
      kind: 'building',
    });
  }

  const centralKeep = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(7.2, 8.8, 38, 14)), castleStone);
  centralKeep.position.set(0, 29, -1);
  centralKeep.castShadow = true;
  const keepBand = new THREE.Mesh(trackGeo(ctx, new THREE.TorusGeometry(8.15, 0.45, 6, 18)), wallTrim);
  keepBand.rotation.x = Math.PI / 2;
  keepBand.position.set(0, 34, -1);
  const crownRing = new THREE.Mesh(trackGeo(ctx, new THREE.TorusGeometry(7.6, 0.7, 8, 20)), goldMat);
  crownRing.rotation.x = Math.PI / 2;
  crownRing.position.set(0, 47.4, -1);
  const grandSpire = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(8.6, 24.4, 14)), royalRoof);
  grandSpire.position.set(0, 60.0, -1);
  const grandFinial = new THREE.Mesh(finialGeo, goldMat);
  grandFinial.position.set(0, 74.4, -1);
  grandFinial.scale.set(1.7, 2.2, 1.7);
  palace.add(centralKeep, keepBand, crownRing, grandSpire, grandFinial);

  const beaconOrb = new THREE.Mesh(trackGeo(ctx, new THREE.OctahedronGeometry(2.05, 0)), lampGlow);
  beaconOrb.position.set(0, 79.6, -1);
  palace.add(beaconOrb);
  ctx.bobItems.push({ obj: beaconOrb, baseY: 79.6, amp: 0.9, speed: 1.4, spin: 0.7, phase: 0 });

  const turCyl = trackGeo(ctx, new THREE.CylinderGeometry(3.2, 3.8, 30, 10));
  const turRoof = trackGeo(ctx, new THREE.ConeGeometry(4.15, 15.2, 10));
  const turretOffsets: Array<[number, number]> = [
    [-11.5, -8.5],
    [11.5, -8.5],
    [-11.5, 8.5],
    [11.5, 8.5],
    [-21, 5.5],
    [21, 5.5],
  ];
  for (let i = 0; i < turretOffsets.length; i++) {
    const [tx, tz] = turretOffsets[i];
    const hScale = i >= 4 ? 0.74 : 1.0;
    const t = new THREE.Mesh(turCyl, castleStone);
    t.position.set(tx, 19 * hScale, tz);
    t.scale.y = hScale;
    const r = new THREE.Mesh(turRoof, royalRoof);
    r.position.set(tx, (34 + 7.5) * hScale, tz);
    r.scale.y = hScale;
    const f = new THREE.Mesh(finialGeo, goldMat);
    f.position.set(tx, (49 + 1.5) * hScale, tz);
    palace.add(t, r, f);
    ctx.collision.addCylinder({
      x: tx,
      z: -24 + tz,
      radius: 3.8,
      minY: palY - 2,
      maxY: palY + 34 * hScale,
      kind: 'tower',
    });
    for (let wy = 10; wy <= 28 * hScale; wy += 6.5) {
      pushWindow(tx, palY + wy, -24 + tz + 3.6, 1.08, 1.82);
      pushWindow(tx, palY + wy, -24 + tz - 3.6, 1.08, 1.82);
    }
  }
  for (let wx = -8.5; wx <= 8.5; wx += 4.25) {
    if (Math.abs(wx) < 2) continue;
    pushWindow(wx, palY + 10, -13.8, 1.32, 2.95);
    pushWindow(wx, palY + 16.5, -13.8, 1.15, 2.1);
  }
  heroGroup.add(palace);

  // Medieval Half-Timbered Houses with stone foundation skirts, Tudor timber framing, shingled roofs & chimneys
  const rng = makeRng(1042);
  const houseFoundations: InstanceTransform[] = [];
  const houseBodies: InstanceTransform[] = [];
  const houseRoofsWarm: InstanceTransform[] = [];
  const houseRoofsBlue: InstanceTransform[] = [];
  const houseTimber: InstanceTransform[] = [];
  const houseChimneys: InstanceTransform[] = [];
  const houseDoors: InstanceTransform[] = [];

  const placeHouse = (x: number, z: number, rotY: number, scale: number) => {
    const gy = sampleTerrainHeight(x, z);
    if (gy < 3.6) return;
    const w = 5.4 * scale;
    const h = (4.8 + rng() * 3.4) * scale;
    const d = 4.6 * scale;
    ctx.collision.addBox({
      x,
      z,
      halfW: w * 0.51,
      halfD: d * 0.51,
      minY: gy - 2.4,
      maxY: gy + h + 0.5,
      rotY,
      kind: 'building',
    });
    houseFoundations.push({ x, y: gy - 1.1, z, sx: w * 1.06, sy: 2.8, sz: d * 1.06, ry: rotY });
    houseBodies.push({
      x,
      y: gy + h * 0.5 - 0.15,
      z,
      sx: w,
      sy: h,
      sz: d,
      ry: rotY,
      tint: rng() > 0.5 ? 0xf5efe2 : 0xe3d8c4,
    });
    houseTimber.push({
      x,
      y: gy + h * 0.94 - 0.15,
      z,
      sx: w * 1.08,
      sy: 0.42,
      sz: d * 1.08,
      ry: rotY,
    });
    const roofItem: InstanceTransform = {
      x,
      y: gy + h + 1.95 * scale - 0.25,
      z,
      sx: w * 0.94,
      sy: 4.3 * scale,
      sz: d * 0.94,
      ry: rotY + Math.PI / 4,
    };
    if (rng() > 0.34) houseRoofsWarm.push(roofItem);
    else houseRoofsBlue.push(roofItem);

    const fwdX = Math.sin(rotY);
    const fwdZ = Math.cos(rotY);
    const rightX = Math.cos(rotY);
    const rightZ = -Math.sin(rotY);
    if (rng() > 0.3) {
      houseChimneys.push({
        x: x + rightX * (w * 0.26) - fwdX * (d * 0.18),
        y: gy + h + 2.5 * scale,
        z: z + rightZ * (w * 0.26) - fwdZ * (d * 0.18),
        sx: 0.65 * scale,
        sy: 3.1 * scale,
        sz: 0.65 * scale,
        ry: rotY,
      });
    }
    houseDoors.push({
      x: x + fwdX * (d * 0.505),
      y: gy + 1.05 * scale,
      z: z + fwdZ * (d * 0.505),
      sx: 1.05 * scale,
      sy: 2.05 * scale,
      sz: 0.18,
      ry: rotY,
    });
    pushWindow(x + fwdX * (d * 0.515), gy + h * 0.68, z + fwdZ * (d * 0.515), 0.9 * scale, 1.08 * scale, rotY);
    pushWindow(x - fwdX * (d * 0.515), gy + h * 0.64, z - fwdZ * (d * 0.515), 0.9 * scale, 1.08 * scale, rotY);
  };

  for (let i = 0; i < 42; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 16 + rng() * 31;
    const hx = Math.cos(ang) * rad;
    const hz = 12 + Math.sin(ang) * rad;
    if (Math.abs(hx) < 10.5 && hz > -14) continue;
    if (Math.hypot(hx, hz + 24) < 26) continue;
    if (Math.hypot(hx + 22, hz - 16) < 10.2) continue;
    placeHouse(hx, hz, -ang + Math.PI / 2, 0.85 + rng() * 0.44);
  }

  for (let i = 0; i < 24; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const hx = side * (26 + rng() * 54);
    const hz = 34 + rng() * 76;
    const rz = eldoriaRiverCenterZ(hx);
    if (Math.abs(hz - rz) < 17) continue;
    if (Math.hypot(hx, hz - 96) < 24) continue;
    if (Math.hypot(hx - 24, hz - 96) < 13) continue;
    placeHouse(hx, hz, rng() * Math.PI * 2, 0.78 + rng() * 0.34);
  }

  // Grounded 4-posted medieval market stalls at Lantern Market Square (-22, 16) with counters & stacked crates/barrels
  const awningRed = makeStandard(ctx, { color: '#9c362c', roughness: 0.82 });
  const awningTeal = makeStandard(ctx, { color: '#276670', roughness: 0.82 });
  const awningGeo = trackGeo(ctx, new THREE.BoxGeometry(4.3, 0.24, 3.0));
  const stallPoleGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.09, 0.11, 3.6, 6));
  const counterGeo = trackGeo(ctx, new THREE.BoxGeometry(3.8, 1.05, 0.95));
  const barrelGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.34, 0.3, 0.82, 8));
  const crateGeo = trackGeo(ctx, new THREE.BoxGeometry(0.68, 0.68, 0.68));
  const stallLampOrbs: InstanceTransform[] = [];

  for (let s = 0; s < 8; s++) {
    const col = s % 4;
    const row = Math.floor(s / 4);
    const sx = -29 + col * 4.9;
    const sz = 11.5 + row * 8.2;
    const sy = sampleTerrainHeight(sx, sz);
    const stall = new THREE.Group();
    stall.position.set(sx, sy, sz);

    for (const px of [-1.85, 1.85]) {
      for (const pz of [-1.2, 1.2]) {
        const pyOff = pz < 0 ? 0.16 : -0.14;
        const pole = new THREE.Mesh(stallPoleGeo, timberMat);
        pole.position.set(px, 1.2 + pyOff, pz);
        stall.add(pole);
        ctx.collision.addCylinder({
          x: sx + px,
          z: sz + pz,
          radius: 0.15,
          minY: sy - 0.5,
          maxY: sy + 3.0,
          kind: 'pillar',
        });
      }
    }
    const roof = new THREE.Mesh(awningGeo, s % 2 === 0 ? awningRed : awningTeal);
    roof.position.set(0, 2.86, 0);
    roof.rotation.x = 0.16;
    const counter = new THREE.Mesh(counterGeo, timberMat);
    counter.position.set(0, 0.52, 0.62);
    const barrel = new THREE.Mesh(barrelGeo, barkMat);
    barrel.position.set(-1.3, 0.41, -0.45);
    const crate = new THREE.Mesh(crateGeo, timberMat);
    crate.position.set(1.15, 0.34, -0.48);
    crate.rotation.y = 0.35;
    stall.add(roof, counter, barrel, crate);
    detailGroup.add(stall);
    ctx.collision.addBox({
      x: sx,
      z: sz + 0.62,
      halfW: 1.9,
      halfD: 0.48,
      minY: sy - 0.3,
      maxY: sy + 1.1,
      kind: 'prop',
    });
    ctx.collision.addCylinder({ x: sx - 1.3, z: sz - 0.45, radius: 0.36, minY: sy - 0.2, maxY: sy + 0.9, kind: 'prop' });
    ctx.collision.addBox({ x: sx + 1.15, z: sz - 0.48, halfW: 0.38, halfD: 0.38, minY: sy - 0.2, maxY: sy + 0.72, kind: 'prop' });
    stallLampOrbs.push({ x: sx, y: sy + 2.48, z: sz + 1.05, sx: 0.72, sy: 0.85, sz: 0.72 });
  }

  // Royal Avenue ornate wrought-iron streetlamps
  for (let z = 38; z >= -2; z -= 10) {
    for (const sx of [-8.2, 8.2]) {
      const sy = sampleTerrainHeight(sx, z);
      lampSpots.push({ x: sx, baseY: sy, z, rotY: sx < 0 ? Math.PI / 2 : -Math.PI / 2, scale: 1.02 });
    }
  }
  buildLanternBatch(ctx, detailGroup, heroGroup, lampSpots, wallTrim, ironMat, lampGlow);
  createInstanced(ctx, heroGroup, trackGeo(ctx, new THREE.CylinderGeometry(0.16, 0.12, 0.38, 6)), lampGlow, stallLampOrbs);

  // Terrain-conformed golden wheat farm plots safely positioned on solid dry meadow
  const wheatMat = makePbrMat(ctx, ctx.wt.wheatField, {
    color: '#e8d49b',
    bumpScale: 0.22,
    roughness: 0.94,
    metalness: 0.0,
  });
  const fenceRailGeo = trackGeo(ctx, new THREE.BoxGeometry(1, 0.14, 0.12));
  const farms: Array<[number, number, number]> = [
    [35, 108, 0.08],
    [51, 111, 0.1],
    [40, 120, -0.05],
    [-40, 102, -0.12],
    [-56, 106, -0.08],
    [-44, 115, 0.06],
  ];
  for (const [fx, fz, rot] of farms) {
    const fw = 12.8;
    const fd = 7.4;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const corners: Array<[number, number]> = [
      [-fw * 0.5, -fd * 0.5],
      [fw * 0.5, -fd * 0.5],
      [-fw * 0.5, fd * 0.5],
      [fw * 0.5, fd * 0.5],
    ];
    let minH = Infinity;
    let maxH = -Infinity;
    for (const [cx, cz] of corners) {
      const h = sampleTerrainHeight(fx + cx * cos - cz * sin, fz + cx * sin + cz * cos);
      minH = Math.min(minH, h);
      maxH = Math.max(maxH, h);
    }
    if (minH < 5.0 || maxH - minH > 4.2) continue;

    const patchGeo = trackGeo(ctx, new THREE.PlaneGeometry(fw, fd, 6, 4));
    patchGeo.rotateX(-Math.PI / 2);
    const sp = patchGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const px = sp.getX(i);
      const pz = sp.getZ(i);
      const wx = fx + px * cos - pz * sin;
      const wz = fz + px * sin + pz * cos;
      sp.setXYZ(i, wx, sampleTerrainHeight(wx, wz) + 0.24, wz);
    }
    patchGeo.computeVertexNormals();
    const patch = new THREE.Mesh(patchGeo, wheatMat);
    patch.receiveShadow = true;
    detailGroup.add(patch);

    // Subtle split-rail wooden farm border on long edges (solid waist-high fence rail)
    for (const sz of [-fd * 0.5, fd * 0.5]) {
      const wx = fx - sz * sin;
      const wz = fz + sz * cos;
      const wy = sampleTerrainHeight(wx, wz);
      const rail = new THREE.Mesh(fenceRailGeo, timberMat);
      rail.scale.x = fw;
      rail.position.set(wx, wy + 0.72, wz);
      rail.rotation.y = rot;
      detailGroup.add(rail);
      ctx.collision.addBox({
        x: wx,
        z: wz,
        halfW: fw * 0.5,
        halfD: 0.16,
        minY: wy - 0.5,
        maxY: wy + 1.05,
        rotY: rot,
        kind: 'fence',
      });
    }
  }

  // Multi-lobe organic oak trees (fluted bark trunk + 3–4 overlapping perturbed AO canopy clusters) + boulders
  const trunkGeo = createFlutedTrunkGeo(ctx, 0.28, 0.54, 0.45, 8);
  const crownGeo = createOrganicCanopyGeo(ctx, 2.25, 1, 1.7);
  const boulderGeo = createBoulderGeo(ctx, 1.0, 2.3);
  const oakTrunks: InstanceTransform[] = [];
  const oakCrowns: InstanceTransform[] = [];
  const boulders: InstanceTransform[] = [];
  const leafPalette = [0x4c713a, 0x5c8041, 0x3d6131, 0x6c8a47, 0x456b38];

  for (let i = 0; i < 68; i++) {
    const a = rng() * Math.PI * 2;
    const r = 64 + rng() * 58;
    const tx = Math.cos(a) * r;
    const tz = 18 + Math.sin(a) * r;
    if (Math.abs(tx) < 18 && tz > 30 && tz < 132) continue;
    if (Math.hypot(tx - 24, tz - 96) < 13) continue;
    const ty = sampleTerrainHeight(tx, tz);
    if (ty < 3.8 || ty > 28) continue;
    const s = 0.86 + rng() * 0.92;
    const th = 4.6 * s;
    oakTrunks.push({ x: tx, y: ty + th * 0.42, z: tz, sx: s, sy: th, sz: s, ry: rng() * Math.PI * 2 });
    ctx.collision.addCylinder({
      x: tx,
      z: tz,
      radius: 0.54 * s,
      minY: ty - 0.5,
      maxY: ty + th * 0.95,
      kind: 'tree',
    });
    const baseTint = leafPalette[Math.floor(rng() * leafPalette.length)];
    oakCrowns.push({
      x: tx,
      y: ty + th * 1.12,
      z: tz,
      sx: s * 1.18,
      sy: s * 0.92,
      sz: s * 1.14,
      ry: rng() * Math.PI * 2,
      tint: baseTint,
    });
    const lobes = 3;
    for (let l = 0; l < lobes; l++) {
      const la = (l / lobes) * Math.PI * 2 + rng() * 0.7;
      const lr = 1.45 * s;
      oakCrowns.push({
        x: tx + Math.cos(la) * lr,
        y: ty + th * (0.94 + rng() * 0.16),
        z: tz + Math.sin(la) * lr,
        sx: s * (0.76 + rng() * 0.22),
        sy: s * (0.64 + rng() * 0.18),
        sz: s * (0.76 + rng() * 0.22),
        ry: rng() * Math.PI * 2,
        tint: leafPalette[(Math.floor(rng() * leafPalette.length))],
      });
    }
  }

  // Grounded granite boulders along meadow slopes & Eldoria riverbanks
  for (let i = 0; i < 68; i++) {
    const a = rng() * Math.PI * 2;
    const r = 24 + rng() * 102;
    const bx = Math.cos(a) * r;
    const bz = 42 + Math.sin(a) * r * 0.85;
    if (Math.abs(bx) < 14 && bz > -20 && bz < 116) continue;
    if (Math.hypot(bx, bz - 10) < 56) continue;
    if (Math.hypot(bx - 24, bz - 96) < 13) continue;
    const by = sampleTerrainHeight(bx, bz);
    if (by < -0.6 || by > 34) continue;
    const sc = 0.65 + rng() * 2.1;
    boulders.push({ x: bx, y: by + sc * 0.22, z: bz, sx: sc * 1.28, sy: sc * 0.74, sz: sc, ry: rng() * Math.PI * 2 });
    ctx.collision.addCylinder({
      x: bx,
      z: bz,
      radius: sc * 0.98,
      minY: by - 0.5,
      maxY: by + sc * 0.95,
      kind: 'rock',
    });
  }

  // Dense meadow grass tufts, wildflowers, riverbank reeds & wet shoreline stones
  const grassTufts: InstanceTransform[] = [];
  const flowerTops: InstanceTransform[] = [];
  const riverReeds: InstanceTransform[] = [];
  const meadowPalette = [0x4c7838, 0x5d8940, 0x6b9144, 0x426b34];
  const flowerPalette = [0xe8d05a, 0xe8edf2, 0xd47e88, 0x7aa4e0];

  for (let i = 0; i < 340; i++) {
    const a = rng() * Math.PI * 2;
    const r = 20 + rng() * 108;
    const gx = Math.cos(a) * r;
    const gz = 24 + Math.sin(a) * r;
    if (Math.hypot(gx, gz - 96) < 18.5) continue; // keep proving disc clear
    if (Math.hypot(gx - 24, gz - 96) < 10.5) continue; // keep Warden's Manor interior clear
    if (Math.hypot(gx, gz - 8) < 56) continue;   // keep inner walled plaza stone clear
    if (Math.abs(gx) < 11 && gz > 36 && gz < 126) continue; // keep royal avenue cobble clear
    const gy = sampleTerrainHeight(gx, gz);
    if (gy < 1.8 || gy > 30) continue;
    const gScale = 0.75 + rng() * 0.85;
    grassTufts.push({
      x: gx,
      y: gy - 0.04,
      z: gz,
      sx: gScale * 1.15,
      sy: gScale * (0.85 + rng() * 0.45),
      sz: gScale * 1.15,
      ry: rng() * Math.PI * 2,
      tint: meadowPalette[i % meadowPalette.length],
    });
    if (i % 5 === 0) {
      flowerTops.push({
        x: gx + (rng() - 0.5) * 0.4,
        y: gy + 0.46 * gScale,
        z: gz + (rng() - 0.5) * 0.4,
        sx: 0.22 * gScale,
        sy: 0.16 * gScale,
        sz: 0.22 * gScale,
        tint: flowerPalette[i % flowerPalette.length],
      });
    }
  }

  // Tall riverbank reed clusters along both banks of Eldoria's winding river
  for (let i = 0; i < 64; i++) {
    const rx = (rng() - 0.5) * 180;
    if (Math.abs(rx) < 11) continue; // leave bridge arches clean
    const rCenterZ = eldoriaRiverCenterZ(rx);
    const side = i % 2 === 0 ? 1 : -1;
    const rz = rCenterZ + side * (7.5 + rng() * 4.5);
    const ry = sampleTerrainHeight(rx, rz);
    if (ry < -1.1 || ry > 1.8) continue;
    const sc = 0.85 + rng() * 0.65;
    riverReeds.push({ x: rx, y: ry - 0.05, z: rz, sx: sc, sy: sc, sz: sc, ry: rng() * Math.PI * 2 });
  }

  // Storytelling: Harvest hay bales, wooden farm wagon next to Goldenbrook fields & stone mileposts along roads
  const hayMat = makeStandard(ctx, { color: '#c9a34c', bumpMap: ctx.wt.wheatField.bumpMap, bumpScale: 0.18, roughness: 0.94 });
  const hayGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.62, 0.65, 1.15, 10));
  hayGeo.rotateZ(Math.PI / 2);
  for (const [hx, hz, rot] of [[31, 104, 0.4], [32.4, 104.8, 0.2], [31.7, 104.4, 0.35], [-34, 104, -0.5]] as const) {
    const hy = sampleTerrainHeight(hx, hz);
    const bale = new THREE.Mesh(hayGeo, hayMat);
    bale.position.set(hx, hy + (hx === 31.7 ? 1.45 : 0.55), hz);
    bale.rotation.y = rot;
    detailGroup.add(bale);
    if (hx !== 31.7) {
      ctx.collision.addCylinder({ x: hx, z: hz, radius: 0.68, minY: hy - 0.3, maxY: hy + 1.25, kind: 'prop' });
    }
  }
  const cartPos: Array<[number, number, number]> = [[28, 109, 0.72], [-18, 22, -0.45]];
  const wheelGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.55, 0.55, 0.16, 12));
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz, wry] of cartPos) {
    const wy = sampleTerrainHeight(wx, wz);
    const cart = new THREE.Group();
    cart.position.set(wx, wy, wz);
    cart.rotation.y = wry;
    const bed = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.5, 0.55, 2.4)), timberMat);
    bed.position.y = 0.72;
    const sack = new THREE.Mesh(trackGeo(ctx, new THREE.SphereGeometry(0.45, 7, 6)), hayMat);
    sack.position.set(0.1, 1.1, 0.2);
    sack.scale.set(1.2, 0.85, 1.5);
    for (const sx of [-0.85, 0.85]) {
      const wh = new THREE.Mesh(wheelGeo, barkMat);
      wh.position.set(sx, 0.55, 0);
      cart.add(wh);
    }
    cart.add(bed, sack);
    detailGroup.add(cart);
    ctx.collision.addBox({ x: wx, z: wz, halfW: 0.9, halfD: 1.25, minY: wy - 0.2, maxY: wy + 1.5, rotY: wry, kind: 'prop' });
  }

  // Carved limestone roadside mileposts guiding travelers along royal approaches
  const mileGeo = trackGeo(ctx, new THREE.BoxGeometry(0.48, 1.45, 0.42));
  for (const [mx, mz, ry] of [[-11, 104, 0.2], [11, 40, -0.15], [-46, 24, 1.5], [46, 22, 1.5], [38, 100, 0.8]] as const) {
    const my = sampleTerrainHeight(mx, mz);
    const post = new THREE.Mesh(mileGeo, wallTrim);
    post.position.set(mx, my + 0.58, mz);
    post.rotation.y = ry;
    detailGroup.add(post);
    ctx.collision.addCylinder({ x: mx, z: mz, radius: 0.32, minY: my - 0.3, maxY: my + 1.35, kind: 'prop' });
  }

  // Distant foothills evergreen pine belt linking Eldoria valley to the towering Alpine Spine
  const alpinePTrunks: InstanceTransform[] = [];
  const alpinePCrowns: InstanceTransform[] = [];
  for (let i = 0; i < 42; i++) {
    const px = -110 + rng() * 220;
    const pz = -68 - rng() * 44;
    if (Math.abs(px) < 15) continue; // keep northern pass highway clear
    const py = sampleTerrainHeight(px, pz);
    if (py < 18 || py > 54) continue;
    const s = 0.9 + rng() * 1.1;
    alpinePTrunks.push({ x: px, y: py + 1.8 * s, z: pz, sx: 0.4 * s, sy: 4.0 * s, sz: 0.4 * s });
    alpinePCrowns.push({ x: px, y: py + 5.4 * s, z: pz, sx: 2.8 * s, sy: 5.8 * s, sz: 2.8 * s, tint: 0x325742 });
    ctx.collision.addCylinder({ x: px, z: pz, radius: 0.48 * s, minY: py - 0.5, maxY: py + 4.5 * s, kind: 'tree' });
  }

  const grassMat = makeStandard(ctx, { color: 0xffffff, vertexColors: true, roughness: 0.88, side: THREE.DoubleSide });
  const flowerMat = makeStandard(ctx, { color: 0xffffff, roughness: 0.72 });
  const reedMat = makeStandard(ctx, { color: 0x708c46, vertexColors: true, roughness: 0.86, side: THREE.DoubleSide });
  const alpinePineMat = makeStandard(ctx, { color: 0xffffff, vertexColors: true, roughness: 0.86 });

  createInstanced(ctx, detailGroup, merlonGeo, wallTrim, merlons);
  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.BoxGeometry(1, 1, 1)), plinthStone, houseFoundations);
  createInstanced(ctx, heroGroup, trackGeo(ctx, new THREE.BoxGeometry(1, 1, 1)), halfTimberMat, houseBodies);
  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.BoxGeometry(1, 1, 1)), timberMat, houseTimber);
  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.BoxGeometry(1, 1, 1)), castleStone, houseChimneys);
  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.BoxGeometry(1, 1, 1)), windowFrameMat, houseDoors);
  createInstanced(ctx, heroGroup, trackGeo(ctx, new THREE.ConeGeometry(1, 1, 4)), warmRoof, houseRoofsWarm);
  createInstanced(ctx, heroGroup, trackGeo(ctx, new THREE.ConeGeometry(1, 1, 4)), royalRoof, houseRoofsBlue);
  createInstanced(ctx, detailGroup, winFrameGeo, windowFrameMat, winFrames);
  createInstanced(ctx, heroGroup, winBoxGeo, windowGlow, windows);
  createInstanced(ctx, detailGroup, trunkGeo, barkMat, oakTrunks);
  createInstanced(ctx, detailGroup, crownGeo, leafMat, oakCrowns);
  createInstanced(ctx, detailGroup, boulderGeo, boulderMat, boulders);
  createInstanced(ctx, detailGroup, createGrassTuftGeo(ctx, 5, 0.76), grassMat, grassTufts);
  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.DodecahedronGeometry(0.45, 0)), flowerMat, flowerTops);
  createInstanced(ctx, detailGroup, createReedClusterGeo(ctx), reedMat, riverReeds);
  createInstanced(ctx, detailGroup, createFlutedTrunkGeo(ctx, 0.4, 0.8, 0.3, 6), barkMat, alpinePTrunks);
  createInstanced(ctx, detailGroup, createScallopedPineConeGeo(ctx, 1, 1, 5.2), alpinePineMat, alpinePCrowns);
}

// ============================================================================
// 2. THE ANCIENT WHISPERING FOREST — Buttressed Colossal Great-Trees, Multi-Lobe
//    Organic Canopies, Domed Glowing Mushrooms, Cliff-Seated Silverveil Cascade,
//    Moss Stone Temple & 4-Stilt Hollowbough Cabins
// ============================================================================
export function buildWhisperingForest(ctx: WorldBuildContext): void {
  const heroGroup = new THREE.Group();
  const detailGroup = new THREE.Group();
  ctx.root.add(heroGroup);
  ctx.root.add(detailGroup);
  ctx.lodGroups.push({ group: detailGroup, x: -232, z: 14, maxDist: 420 });

  const rng = makeRng(2088);
  const barkMat = makePbrMat(ctx, ctx.wt.woodBark, {
    color: '#d4cabd',
    bumpScale: 0.3,
    roughness: 0.92,
  });
  const canopyMat = makeStandard(ctx, {
    color: 0xffffff,
    vertexColors: true,
    map: ctx.wt.foliageLeaf.map,
    bumpMap: ctx.wt.foliageLeaf.bumpMap,
    bumpScale: 0.16,
    roughnessMap: ctx.wt.foliageLeaf.roughnessMap,
    roughness: 0.84,
  });
  const glowBlueMat = makeStandard(ctx, {
    color: '#52effa',
    emissive: '#1bd0e8',
    emissiveIntensity: 1.55,
    roughness: 0.24,
  });
  const mushCapBlueMat = makePbrMat(ctx, ctx.wt.mushroomCap, {
    color: '#9cf2fa',
    emissive: '#1d9eb8',
    emissiveIntensity: 0.72,
    bumpScale: 0.16,
    roughness: 0.56,
  });
  const mushCapVioletMat = makePbrMat(ctx, ctx.wt.mushroomCap, {
    color: '#d2b4ff',
    emissive: '#6e34cc',
    emissiveIntensity: 0.72,
    bumpScale: 0.16,
    roughness: 0.58,
  });
  const mossStone = makePbrMat(ctx, ctx.wt.mossStone, {
    color: '#d8e2d8',
    bumpScale: 0.22,
    roughness: 0.9,
  });
  const forestRockMat = makePbrMat(ctx, ctx.wt.forestMossRock, {
    color: '#d6ded6',
    bumpScale: 0.28,
    roughness: 0.92,
  });
  const woodMat = makePbrMat(ctx, ctx.wt.timberPlank, {
    color: '#c4ab8e',
    bumpScale: 0.16,
    roughness: 0.9,
  });
  const cabinGlow = addNightGlowMat(ctx, '#ffbf66', 0.4, 2.2);

  const giantTrunks: InstanceTransform[] = [];
  const giantCanopies: InstanceTransform[] = [];
  const vineRings: InstanceTransform[] = [];
  const rootSpurs: InstanceTransform[] = [];
  const canopyPalette = [0x1f5648, 0x286954, 0x1a4a41, 0x31755a];

  const greatSpots: Array<[number, number, number]> = [
    [-266, -24, 1.38],
    [-276, 16, 1.15],
    [-248, 62, 1.12],
    [-212, -26, 1.05],
    [-196, 56, 0.98],
    [-298, -12, 1.18],
    [-252, -74, 1.08],
    [-168, 12, 0.94],
    [-288, 68, 1.02],
    [-226, 98, 0.92],
    [-176, 86, 0.88],
    [-316, 32, 1.12],
    [-294, -62, 1.0],
    [-214, -84, 0.94],
  ];
  for (const [gx, gz, sc] of greatSpots) {
    const gy = sampleTerrainHeight(gx, gz);
    const h = 52 * sc;
    giantTrunks.push({ x: gx, y: gy + h * 0.42, z: gz, sx: 4.1 * sc, sy: h, sz: 4.1 * sc, ry: rng() * Math.PI * 2 });
    ctx.collision.addCylinder({
      id: `forest_great_trunk_${Math.round(gx)}_${Math.round(gz)}`,
      x: gx,
      z: gz,
      radius: 3.7 * sc,
      minY: gy - 1.5,
      maxY: gy + h * 0.92,
      layer: CollisionLayer.WORLD_STATIC,
    });
    // Gnarled radiating surface roots gripping the forest floor
    for (let rIdx = 0; rIdx < 5; rIdx++) {
      const ra = (rIdx / 5) * Math.PI * 2 + rng() * 0.5;
      const dist = 5.4 * sc;
      const rx = gx + Math.cos(ra) * dist;
      const rz = gz + Math.sin(ra) * dist;
      const ryGround = sampleTerrainHeight(rx, rz);
      rootSpurs.push({
        x: rx,
        y: (gy + ryGround) * 0.5 + 0.45 * sc,
        z: rz,
        sx: 1.05 * sc,
        sy: 7.4 * sc,
        sz: 0.95 * sc,
        rx: Math.PI / 2 - 0.14,
        ry: -ra + Math.PI / 2,
      });
    }
    for (let tier = 0; tier < 4; tier++) {
      const ang = tier * 1.7 + rng() * 0.6;
      const off = tier === 3 ? 0 : (5.5 - tier) * sc;
      giantCanopies.push({
        x: gx + Math.cos(ang) * off,
        y: gy + h * (0.74 + tier * 0.1),
        z: gz + Math.sin(ang) * off,
        sx: (20.5 - tier * 3.4) * sc,
        sy: (7.8 - tier * 0.85) * sc,
        sz: (19.5 - tier * 3.1) * sc,
        ry: rng() * Math.PI * 2,
        tint: canopyPalette[(tier + Math.floor(rng() * 4)) % canopyPalette.length],
      });
    }
    vineRings.push({ x: gx, y: gy + h * 0.34, z: gz, sx: 4.35 * sc, sy: 1, sz: 4.35 * sc, rx: Math.PI / 2 + 0.14 });
    vineRings.push({ x: gx, y: gy + h * 0.56, z: gz, sx: 3.65 * sc, sy: 1, sz: 3.65 * sc, rx: Math.PI / 2 - 0.16 });
  }

  for (let i = 0; i < 92; i++) {
    const a = rng() * Math.PI * 2;
    const r = 24 + rng() * 112;
    const tx = -235 + Math.cos(a) * r;
    const tz = 14 + Math.sin(a) * r;
    if (Math.hypot(tx + 232, tz - 18) < 22) continue;
    if (Math.hypot(tx + 180, tz + 48) < 20) continue;
    const ty = sampleTerrainHeight(tx, tz);
    if (ty < 1.5) continue;
    const s = 0.9 + rng() * 1.45;
    giantTrunks.push({ x: tx, y: ty + 7.2 * s, z: tz, sx: 0.72 * s, sy: 16 * s, sz: 0.72 * s, ry: rng() * Math.PI });
    ctx.collision.addCylinder({
      id: `forest_tree_${i}`,
      x: tx,
      z: tz,
      radius: 0.72 * s,
      minY: ty - 1.0,
      maxY: ty + 14.5 * s,
      layer: CollisionLayer.WORLD_STATIC,
    });
    for (let l = 0; l < 2; l++) {
      const la = l * Math.PI + rng() * 1.2;
      giantCanopies.push({
        x: tx + Math.cos(la) * 1.7 * s * l,
        y: ty + (15.6 + l * 2.4) * s,
        z: tz + Math.sin(la) * 1.7 * s * l,
        sx: (5.2 - l * 1.1) * s,
        sy: (4.6 - l * 0.6) * s,
        sz: (5.0 - l * 1.0) * s,
        ry: rng() * Math.PI,
        tint: canopyPalette[Math.floor(rng() * canopyPalette.length)],
      });
    }
  }

  createInstanced(ctx, heroGroup, createFlutedTrunkGeo(ctx, 0.66, 1.42, 0.52, 9), barkMat, giantTrunks);
  createInstanced(ctx, detailGroup, createFlutedTrunkGeo(ctx, 0.42, 0.95, 0.35, 6), barkMat, rootSpurs);
  createInstanced(ctx, heroGroup, createOrganicCanopyGeo(ctx, 1.0, 1, 3.1), canopyMat, giantCanopies);
  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.TorusGeometry(1, 0.1, 5, 16)), glowBlueMat, vineRings);

  // Mossy natural forest boulders & fallen ancient nurse logs + dense emerald fern undergrowth
  const boulders: InstanceTransform[] = [];
  const logs: InstanceTransform[] = [];
  const ferns: InstanceTransform[] = [];
  const lagoonReeds: InstanceTransform[] = [];
  const fernPalette = [0x225234, 0x2d613c, 0x1c472d, 0x386c43];

  for (let i = 0; i < 62; i++) {
    const a = rng() * Math.PI * 2;
    const r = 18 + rng() * 102;
    const bx = -232 + Math.cos(a) * r;
    const bz = 14 + Math.sin(a) * r;
    const by = sampleTerrainHeight(bx, bz);
    if (by < 1.0) continue;
    const sc = 0.85 + rng() * 2.3;
    const bry = rng() * Math.PI * 2;
    boulders.push({ x: bx, y: by + sc * 0.2, z: bz, sx: sc * 1.25, sy: sc * 0.72, sz: sc, ry: bry });
    ctx.collision.addCylinder({
      id: `forest_boulder_${i}`,
      x: bx,
      z: bz,
      radius: sc * 0.96,
      minY: by - 0.8,
      maxY: by + sc * 0.92,
      layer: CollisionLayer.WORLD_STATIC,
    });
    if (i < 16 && Math.hypot(bx + 232, bz - 18) > 22) {
      const logLen = 7 + rng() * 5;
      const logRz = rng() * Math.PI;
      logs.push({
        x: bx,
        y: by + 0.55,
        z: bz,
        sx: 0.74,
        sy: logLen,
        sz: 0.74,
        rx: Math.PI / 2 + (rng() - 0.5) * 0.14,
        rz: logRz,
      });
      ctx.collision.addBox({
        id: `forest_log_${i}`,
        x: bx,
        z: bz,
        halfW: 0.72,
        halfD: logLen * 0.5,
        minY: by - 0.5,
        maxY: by + 1.25,
        rotY: -logRz,
        layer: CollisionLayer.WORLD_STATIC,
      });
    }
  }
  for (let i = 0; i < 280; i++) {
    const a = rng() * Math.PI * 2;
    const r = 12 + rng() * 108;
    const fx = -232 + Math.cos(a) * r;
    const fz = 14 + Math.sin(a) * r;
    if (Math.hypot(fx + 232, fz - 18) < 15.5) continue; // keep temple stone dais clear
    const fy = sampleTerrainHeight(fx, fz);
    if (fy < 0.8) continue;
    const sc = 0.8 + rng() * 1.1;
    ferns.push({
      x: fx,
      y: fy - 0.03,
      z: fz,
      sx: sc,
      sy: sc * (0.85 + rng() * 0.4),
      sz: sc,
      ry: rng() * Math.PI * 2,
      tint: fernPalette[i % fernPalette.length],
    });
  }
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 + rng() * 0.15;
    const r = 14 + rng() * 8;
    const rx = -178 + Math.cos(a) * r;
    const rz = -44 + Math.sin(a) * r;
    const ry = sampleTerrainHeight(rx, rz);
    if (ry < -1.2 || ry > 2.2) continue;
    const sc = 0.85 + rng() * 0.65;
    lagoonReeds.push({ x: rx, y: ry - 0.05, z: rz, sx: sc, sy: sc, sz: sc, ry: rng() * Math.PI });
  }

  createInstanced(ctx, detailGroup, createBoulderGeo(ctx, 1.0, 4.4), forestRockMat, boulders);
  createInstanced(ctx, detailGroup, createFlutedTrunkGeo(ctx, 0.75, 1.0, 0.2, 7), barkMat, logs);
  createInstanced(
    ctx,
    detailGroup,
    createFernRosetteGeo(ctx),
    makeStandard(ctx, { color: 0xffffff, vertexColors: true, roughness: 0.86, side: THREE.DoubleSide }),
    ferns,
  );
  createInstanced(
    ctx,
    detailGroup,
    createReedClusterGeo(ctx),
    makeStandard(ctx, { color: 0x4f7848, vertexColors: true, roughness: 0.88, side: THREE.DoubleSide }),
    lagoonReeds,
  );

  // Smooth Lathe-domed spotted bioluminescent mushrooms with natural organic stems & asymmetric tilts
  const mushStems: InstanceTransform[] = [];
  const mushBlue: InstanceTransform[] = [];
  const mushViolet: InstanceTransform[] = [];
  const stemGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.22, 0.44, 2.2, 8));
  const capGeo = createMushroomCapGeo(ctx, 1.8, 1.22);
  for (let i = 0; i < 72; i++) {
    const a = rng() * Math.PI * 2;
    const r = i < 24 ? 5 + rng() * 22 : 18 + rng() * 98;
    const cx = i < 24 ? -208 : -235;
    const cz = i < 24 ? 68 : 16;
    const mx = cx + Math.cos(a) * r;
    const mz = cz + Math.sin(a) * r;
    const my = sampleTerrainHeight(mx, mz);
    if (my < 1.5) continue;
    const s = 0.45 + rng() * (i < 24 ? 1.95 : 1.15);
    const tiltX = (rng() - 0.5) * 0.22;
    const tiltZ = (rng() - 0.5) * 0.22;
    mushStems.push({ x: mx, y: my + 0.92 * s, z: mz, sx: s, sy: s, sz: s, rx: tiltX, rz: tiltZ });
    const cap: InstanceTransform = {
      x: mx + Math.sin(tiltZ) * -0.95 * s,
      y: my + 1.92 * s,
      z: mz + Math.sin(tiltX) * 0.95 * s,
      sx: s * (0.92 + rng() * 0.18),
      sy: s * (0.88 + rng() * 0.18),
      sz: s * (0.92 + rng() * 0.18),
      rx: tiltX,
      ry: rng() * Math.PI * 2,
      rz: tiltZ,
    };
    if (rng() > 0.34) mushBlue.push(cap);
    else mushViolet.push(cap);
  }
  createInstanced(ctx, detailGroup, stemGeo, makeStandard(ctx, { color: '#a89f8e', bumpMap: ctx.wt.woodBark.bumpMap, bumpScale: 0.09, roughness: 0.91 }), mushStems);
  createInstanced(ctx, detailGroup, capGeo, mushCapBlueMat, mushBlue);
  createInstanced(ctx, detailGroup, capGeo, mushCapVioletMat, mushViolet);

  // Hidden Mossbound Whisper Temple at (-232, 18) with normalized cylinder UVs & deep plinth
  const temple = new THREE.Group();
  const templeY = sampleTerrainHeight(-232, 18);
  temple.position.set(-232, templeY, 18);
  const subPlinth = new THREE.Mesh(tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(15.6, 17.4, 4.2, 8)), 3, 0.6), mossStone);
  subPlinth.position.y = -2.0;
  const step1 = new THREE.Mesh(tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(14, 15.8, 1.6, 8)), 2.8, 0.3), mossStone);
  step1.position.y = 0.8;
  const step2 = new THREE.Mesh(tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(10.8, 12, 1.4, 8)), 2.2, 0.25), mossStone);
  step2.position.y = 2.2;
  temple.add(subPlinth, step1, step2);
  // Multi-tier walkable stone steps around Whisper Temple so actors walk smoothly onto the altar dais from every side
  for (const [rStep, topOff] of [
    [16.2, 0.12],
    [15.3, 0.56],
    [14.6, 1.1],
    [13.9, 1.6],
    [11.7, 2.22],
    [10.9, 2.9],
  ]) {
    ctx.collision.addCylinder({
      id: `whisper_temple_step_${rStep}`,
      x: -232,
      z: 18,
      radius: rStep,
      minY: templeY - 4.2,
      maxY: templeY + topOff,
      layer: CollisionLayer.WORLD_STATIC,
      walkableTop: true,
    });
  }
  const colGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.84, 1.06, 10.5, 10));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const hScale = i === 2 || i === 5 ? 0.62 : 1.0;
    const cx = Math.cos(a) * 9.2;
    const cz = Math.sin(a) * 9.2;
    const col = new THREE.Mesh(colGeo, mossStone);
    col.position.set(cx, 2.8 + 5.2 * hScale, cz);
    col.scale.y = hScale;
    temple.add(col);
    ctx.collision.addCylinder({
      id: `whisper_temple_col_${i}`,
      x: -232 + cx,
      z: 18 + cz,
      radius: 0.96,
      minY: templeY + 2.8,
      maxY: templeY + 2.8 + 10.5 * hScale,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  const archRing = new THREE.Mesh(trackGeo(ctx, new THREE.TorusGeometry(9.2, 0.85, 7, 20)), mossStone);
  archRing.rotation.x = Math.PI / 2;
  archRing.position.y = 13.4;
  temple.add(archRing);
  ctx.collision.addCylinder({
    id: 'whisper_temple_arch',
    x: -232,
    z: 18,
    radius: 10.0,
    minY: templeY + 12.6,
    maxY: templeY + 14.3,
    layer: CollisionLayer.FLOOR_CEILING,
  });
  const relic = new THREE.Mesh(trackGeo(ctx, new THREE.OctahedronGeometry(2.15, 0)), glowBlueMat);
  relic.position.y = 8.4;
  relic.scale.set(0.85, 1.7, 0.85);
  temple.add(relic);
  ctx.bobItems.push({ obj: relic, baseY: 8.4, amp: 0.75, speed: 1.6, spin: 0.8, phase: 1.2 });
  heroGroup.add(temple);

  // Silverveil Cascade — seated directly along the northern cliff face into the turquoise lagoon
  const fall = new THREE.Mesh(trackGeo(ctx, new THREE.PlaneGeometry(14.5, 48, 4, 10)), ctx.waterfallMat);
  fall.rotation.order = 'YXZ';
  fall.position.set(-186, 21.5, -66);
  fall.rotation.y = 0.22;
  fall.rotation.x = 0.28;
  heroGroup.add(fall);

  const cliffBoulderGeo = createBoulderGeo(ctx, 1.0, 7.1);
  for (const [bx, bz, sx, sy] of [
    [-195, -67, 7.8, 12.5],
    [-176, -64, 7.2, 11.0],
    [-187, -75, 12.0, 9.0],
    [-193, -55, 4.6, 3.8],
    [-177, -53, 4.2, 3.4],
  ]) {
    const by = sampleTerrainHeight(bx, bz);
    const crag = new THREE.Mesh(cliffBoulderGeo, forestRockMat);
    crag.position.set(bx, by + sy * 0.35, bz);
    crag.scale.set(sx, sy, sx * 0.85);
    heroGroup.add(crag);
    ctx.collision.addCylinder({
      id: `silverveil_crag_${Math.round(bx)}_${Math.round(bz)}`,
      x: bx,
      z: bz,
      radius: sx * 0.78,
      minY: by - 2.0,
      maxY: by + sy * 1.1,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  const mistMat = makeStandard(ctx, { color: '#ccf6fc', transparent: true, opacity: 0.42, roughness: 1, depthWrite: false });
  const mist = new THREE.Mesh(trackGeo(ctx, new THREE.CircleGeometry(13.5, 20)), mistMat);
  mist.rotation.x = -Math.PI / 2;
  mist.position.set(-184, 0.28, -56);
  const mistInner = new THREE.Mesh(trackGeo(ctx, new THREE.RingGeometry(4.5, 10.5, 18)), mistMat);
  mistInner.rotation.x = -Math.PI / 2;
  mistInner.position.set(-184, 0.34, -56);
  detailGroup.add(mist, mistInner);

  // Storytelling vignette: abandoned merchant supply wagon & spilled barrels off the Whispering Forest road (-146, 22)
  const wreckY = sampleTerrainHeight(-146, 22);
  const wreck = new THREE.Group();
  wreck.position.set(-146, wreckY, 22);
  wreck.rotation.set(0.08, 0.9, -0.24);
  const wCart = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(2.1, 0.9, 3.4)), woodMat);
  wCart.position.y = 0.72;
  const wWheel = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(0.75, 0.75, 0.2, 12)), barkMat);
  wWheel.position.set(1.2, 0.4, 0.8);
  wWheel.rotation.x = Math.PI / 2 - 0.35;
  const barrel1 = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(0.42, 0.38, 1.05, 8)), barkMat);
  barrel1.position.set(-1.5, 0.45, 1.4);
  barrel1.rotation.z = Math.PI / 2;
  wreck.add(wCart, wWheel, barrel1);
  detailGroup.add(wreck);
  ctx.collision.addBox({
    id: 'forest_wreck_wagon',
    x: -146,
    z: 22,
    halfW: 1.25,
    halfD: 1.85,
    minY: wreckY - 0.4,
    maxY: wreckY + 1.65,
    rotY: 0.9,
    layer: CollisionLayer.WORLD_STATIC,
  });

  // Hollowbough abandoned wooden stilt village cabins on 4 individually grounded corner timber stilts
  const cabinRoofGeo = createGableRoofGeo(ctx, 6.8, 3.4, 6.0);
  for (let i = 0; i < 6; i++) {
    const cx = -272 + (i % 3) * 14 - 14;
    const cz = 46 + Math.floor(i / 3) * 15 - 6;
    const rotY = i * 0.55;
    const cy = sampleTerrainHeight(cx, cz);
    const deckY = cy + 3.6;
    const cabin = new THREE.Group();
    cabin.position.set(cx, deckY, cz);
    cabin.rotation.y = rotY;
    const deck = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(6.6, 0.42, 5.8)), woodMat);
    const base = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(5.6, 3.8, 4.9)), woodMat);
    base.position.y = 2.1;
    const roof = new THREE.Mesh(cabinRoofGeo, mossStone);
    roof.position.y = 3.95;
    const win = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.1, 1.1, 0.16)), cabinGlow);
    win.position.set(0, 2.25, 2.48);
    cabin.add(deck, base, roof, win);

    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    for (const sx of [-2.6, 2.6]) {
      for (const sz of [-2.3, 2.3]) {
        const wx = cx + sx * cos + sz * sin;
        const wz = cz - sx * sin + sz * cos;
        const groundY = sampleTerrainHeight(wx, wz);
        const legH = Math.max(2.5, deckY - groundY + 1.8);
        const stilt = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(0.22, 0.3, legH, 6)), barkMat);
        stilt.position.set(sx, -legH * 0.5, sz);
        cabin.add(stilt);
        ctx.collision.addCylinder({
          id: `hollowbough_stilt_${i}_${sx}_${sz}`,
          x: wx,
          z: wz,
          radius: 0.3,
          minY: groundY - 0.6,
          maxY: deckY,
          layer: CollisionLayer.WORLD_STATIC,
        });
      }
    }
    ctx.collision.addBox({
      id: `hollowbough_cabin_${i}`,
      x: cx,
      z: cz,
      halfW: 3.35,
      halfD: 2.95,
      minY: deckY - 0.25,
      maxY: deckY + 7.4,
      rotY,
      layer: CollisionLayer.WORLD_STATIC,
      walkableTop: true,
    });
    detailGroup.add(cabin);
  }
}

// ============================================================================
// 3. THE FLOATING ISLANDS — 7 Textured Sky Islands, Sloped Suspension Bridges
//    Aligned Exactly to Walkable Collision, Marble Sky Temple & Sky Groves
// ============================================================================
export function buildFloatingIslands(ctx: WorldBuildContext): void {
  const heroGroup = new THREE.Group();
  ctx.root.add(heroGroup);

  const grassCrown = makePbrMat(ctx, ctx.wt.foliageLeaf, {
    color: '#5a9c68',
    bumpScale: 0.2,
    roughness: 0.88,
  });
  const rockUnder = makePbrMat(ctx, ctx.wt.graniteRock, {
    color: '#bfc4cc',
    bumpScale: 0.3,
    roughness: 0.9,
  });
  const marbleMat = makePbrMat(ctx, ctx.wt.seaMarble, {
    color: '#efeae0',
    bumpScale: 0.1,
    roughness: 0.52,
    metalness: 0.1,
  });
  const goldMat = makeStandard(ctx, { color: '#dfb458', roughness: 0.26, metalness: 0.86 });
  const crystalMat = makeStandard(ctx, {
    color: '#5ef0ff',
    emissive: '#28d0f2',
    emissiveIntensity: 1.95,
    roughness: 0.18,
    metalness: 0.25,
  });
  const bridgeWood = makePbrMat(ctx, ctx.wt.timberPlank, {
    color: '#c49d74',
    bumpScale: 0.18,
    roughness: 0.86,
  });
  const ropeMat = makeStandard(ctx, { color: '#b89f76', roughness: 0.88 });
  const barkMat = makePbrMat(ctx, ctx.wt.woodBark, { color: '#c4b5a4', roughness: 0.92 });
  const leafMat = makeStandard(ctx, {
    color: 0xffffff,
    vertexColors: true,
    map: ctx.wt.foliageLeaf.map,
    bumpMap: ctx.wt.foliageLeaf.bumpMap,
    roughness: 0.82,
  });
  const cloudMat = makeStandard(ctx, {
    color: '#f2f5fa',
    transparent: true,
    opacity: 0.52,
    roughness: 1.0,
    depthWrite: false,
  });

  const skyTrunks: InstanceTransform[] = [];
  const skyCrowns: InstanceTransform[] = [];
  const skyRocks: InstanceTransform[] = [];
  const skyGrass: InstanceTransform[] = [];
  const skyGrassPalette = [0x4c9456, 0x62ab60, 0x3d824c];
  const rng = makeRng(3099);

  const skyIsles = WALKABLE_PLATFORMS.filter((p) => p.isFloatingIsland && p.radius);
  for (let i = 0; i < skyIsles.length; i++) {
    const isle = skyIsles[i];
    const r = isle.radius!;
    const g = new THREE.Group();
    g.position.set(isle.x, isle.y, isle.z);

    const topDisc = new THREE.Mesh(
      tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(r, r * 0.93, 4.2, 16)), 4, 0.5),
      grassCrown,
    );
    topDisc.position.y = -2.1;
    topDisc.receiveShadow = true;
    g.add(topDisc);

    const rockRim = new THREE.Mesh(
      tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(r * 0.95, r * 0.86, 3.2, 14)), 4, 0.5),
      rockUnder,
    );
    rockRim.position.y = -4.8;
    g.add(rockRim);

    const underMain = new THREE.Mesh(createCraggySpireGeo(ctx, r * 0.88, r * 1.48, 9, i + 2.1), rockUnder);
    underMain.rotation.x = Math.PI;
    underMain.position.y = -5.6 - r * 0.74;
    g.add(underMain);
    ctx.collision.addCylinder({
      id: `sky_isle_under_${isle.id}`,
      x: isle.x,
      z: isle.z,
      radius: r * 0.94,
      minY: isle.y - r * 1.1,
      maxY: isle.y - 0.15,
      layer: CollisionLayer.FLOOR_CEILING,
      blocksCamera: false,
    });

    for (let s = 0; s < 5; s++) {
      const a = (s / 5) * Math.PI * 2 + i * 0.7;
      const sub = new THREE.Mesh(createCraggySpireGeo(ctx, r * 0.34, r * 0.96, 7, s + i * 3), rockUnder);
      sub.rotation.x = Math.PI;
      sub.position.set(Math.cos(a) * r * 0.46, -5.2 - r * 0.45, Math.sin(a) * r * 0.46);
      g.add(sub);
    }

    const cry = new THREE.Mesh(trackGeo(ctx, new THREE.OctahedronGeometry(i === 2 ? 4.4 : 2.1, 0)), crystalMat);
    cry.position.set(r * 0.56, i === 2 ? 12 : 6.5, -r * 0.25);
    cry.scale.set(0.68, 2.0, 0.68);
    g.add(cry);
    ctx.bobItems.push({ obj: cry, baseY: cry.position.y, amp: 1.4, speed: 1.2 + i * 0.15, spin: 0.55, phase: i });

    // Light accent wind-swept trees, boulders & wild cliff-top grass tufts
    const treeCount = i === 0 ? 5 : 3;
    for (let t = 0; t < treeCount; t++) {
      const ta = (t / treeCount) * Math.PI * 2 + i * 1.1;
      const tr = r * 0.72;
      const wx = isle.x + Math.cos(ta) * tr;
      const wz = isle.z + Math.sin(ta) * tr;
      if (i === 0 && Math.hypot(wx - 192, wz - 22) < 11) continue;
      const sc = 0.78 + rng() * 0.5;
      skyTrunks.push({ x: wx, y: isle.y + 2.0 * sc, z: wz, sx: sc * 0.85, sy: 4.4 * sc, sz: sc * 0.85 });
      ctx.collision.addCylinder({
        id: `sky_tree_${i}_${t}`,
        x: wx,
        z: wz,
        radius: 0.46 * sc,
        minY: isle.y - 0.4,
        maxY: isle.y + 4.4 * sc,
        layer: CollisionLayer.WORLD_STATIC,
      });
      skyCrowns.push({
        x: wx,
        y: isle.y + 4.9 * sc,
        z: wz,
        sx: sc * 1.4,
        sy: sc * 0.96,
        sz: sc * 1.35,
        tint: t % 2 === 0 ? 0x4f9155 : 0x62a460,
      });
      for (let l = 0; l < 2; l++) {
        const la = ta + l * 2.4 + 0.6;
        skyCrowns.push({
          x: wx + Math.cos(la) * 1.45 * sc,
          y: isle.y + (4.25 + l * 0.45) * sc,
          z: wz + Math.sin(la) * 1.45 * sc,
          sx: sc * (0.95 - l * 0.12),
          sy: sc * 0.72,
          sz: sc * (0.95 - l * 0.12),
          tint: l === 0 ? 0x3f7f48 : 0x68ab64,
        });
      }
      const rx = isle.x + Math.cos(ta + 0.4) * (r * 0.82);
      const rz = isle.z + Math.sin(ta + 0.4) * (r * 0.82);
      skyRocks.push({
        x: rx,
        y: isle.y + 0.45,
        z: rz,
        sx: 1.6,
        sy: 0.9,
        sz: 1.3,
        ry: ta,
      });
      ctx.collision.addCylinder({
        id: `sky_rock_${i}_${t}`,
        x: rx,
        z: rz,
        radius: 1.35,
        minY: isle.y - 0.3,
        maxY: isle.y + 1.35,
        layer: CollisionLayer.WORLD_STATIC,
      });
    }
    const tuftCount = i === 0 ? 34 : 18;
    for (let gIdx = 0; gIdx < tuftCount; gIdx++) {
      const ga = rng() * Math.PI * 2;
      const gr = (i === 0 ? 16 : 5) + rng() * (r * 0.82 - (i === 0 ? 16 : 5));
      if (gr <= 0) continue;
      const gx = isle.x + Math.cos(ga) * gr;
      const gz = isle.z + Math.sin(ga) * gr;
      if (i === 0 && Math.hypot(gx - 192, gz - 28) < 9) continue;
      const gs = 0.72 + rng() * 0.72;
      skyGrass.push({
        x: gx,
        y: isle.y - 0.03,
        z: gz,
        sx: gs,
        sy: gs,
        sz: gs,
        ry: rng() * Math.PI * 2,
        tint: skyGrassPalette[gIdx % skyGrassPalette.length],
      });
    }

    heroGroup.add(g);
  }
  createInstanced(ctx, heroGroup, createFlutedTrunkGeo(ctx, 0.26, 0.48, 0.4, 7), barkMat, skyTrunks);
  createInstanced(ctx, heroGroup, createOrganicCanopyGeo(ctx, 1.9, 1, 5.5), leafMat, skyCrowns);
  createInstanced(ctx, heroGroup, createBoulderGeo(ctx, 1.0, 6.2), rockUnder, skyRocks);
  createInstanced(
    ctx,
    heroGroup,
    createGrassTuftGeo(ctx, 5, 0.72),
    makeStandard(ctx, { color: 0xffffff, vertexColors: true, roughness: 0.86, side: THREE.DoubleSide }),
    skyGrass,
  );

  // Flagship Aethelgard Marble Sky Temple crowning main isle (192, 78, -4)
  const temple = new THREE.Group();
  temple.position.set(192, 78, -4);
  const stepLo = new THREE.Mesh(tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(15.6, 17.2, 1.1, 16)), 4, 0.25), marbleMat);
  stepLo.position.y = 0.55;
  const dais = new THREE.Mesh(tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(14.2, 15.2, 1.3, 16)), 3.6, 0.25), marbleMat);
  dais.position.y = 1.7;
  temple.add(stepLo, dais);
  for (const [rStep, topY] of [
    [16.6, 78.55],
    [15.6, 79.1],
    [14.8, 79.68],
    [14.1, 80.35],
  ]) {
    ctx.collision.addCylinder({
      id: `sky_temple_step_${rStep}`,
      x: 192,
      z: -4,
      radius: rStep,
      minY: 77.5,
      maxY: topY,
      layer: CollisionLayer.WORLD_STATIC,
      walkableTop: true,
    });
  }
  const colGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.82, 0.98, 14, 12));
  const capGeo = trackGeo(ctx, new THREE.CylinderGeometry(1.32, 0.86, 0.8, 10));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const cx = Math.cos(a) * 11.4;
    const cz = Math.sin(a) * 11.4;
    const c = new THREE.Mesh(colGeo, marbleMat);
    c.position.set(cx, 9.3, cz);
    const cap = new THREE.Mesh(capGeo, goldMat);
    cap.position.set(cx, 16.0, cz);
    temple.add(c, cap);
    ctx.collision.addCylinder({
      id: `sky_temple_col_${i}`,
      x: 192 + cx,
      z: -4 + cz,
      radius: 0.94,
      minY: 79.0,
      maxY: 94.5,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  const entab = new THREE.Mesh(trackGeo(ctx, new THREE.TorusGeometry(11.4, 1.05, 8, 28)), marbleMat);
  entab.rotation.x = Math.PI / 2;
  entab.position.y = 16.6;
  const dome = new THREE.Mesh(
    trackGeo(ctx, new THREE.SphereGeometry(10.8, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    marbleMat,
  );
  dome.position.y = 16.6;
  ctx.collision.addCylinder({
    id: 'sky_temple_dome',
    x: 192,
    z: -4,
    radius: 12.2,
    minY: 93.8,
    maxY: 105.5,
    layer: CollisionLayer.FLOOR_CEILING,
    walkableTop: true,
  });
  const halo = new THREE.Mesh(trackGeo(ctx, new THREE.TorusGeometry(13.2, 0.42, 6, 32)), goldMat);
  halo.position.y = 22.5;
  halo.rotation.x = Math.PI / 2.6;
  ctx.bobItems.push({ obj: halo, baseY: 22.5, amp: 0.6, speed: 0.9, spin: 0.45, phase: 0.4 });
  const coreCrystal = new THREE.Mesh(trackGeo(ctx, new THREE.OctahedronGeometry(3.0, 0)), crystalMat);
  coreCrystal.position.y = 10.5;
  coreCrystal.scale.set(0.75, 1.75, 0.75);
  ctx.bobItems.push({ obj: coreCrystal, baseY: 10.5, amp: 0.95, speed: 1.5, spin: 0.85, phase: 2.1 });
  temple.add(entab, dome, halo, coreCrystal);
  heroGroup.add(temple);

  // Continuously sloped suspended wooden sky-bridges matching WalkablePlatform collision pitch exactly
  const bridges = WALKABLE_PLATFORMS.filter((p) => p.id.startsWith('sky_bridge_'));
  const postGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.14, 0.16, 1.9, 6));
  const pylonGeo = trackGeo(ctx, new THREE.BoxGeometry(1.15, 4.4, 1.15));
  for (const b of bridges) {
    const hw = b.halfW ?? 3.5;
    const hd = b.halfD ?? 20;
    const slopeZ = b.slopeZ ?? 0;
    const rotY = b.rotY ?? 0;
    const spanLen = hd * 2 * Math.hypot(1, slopeZ);
    const bridgeGroup = new THREE.Group();
    bridgeGroup.rotation.order = 'YXZ';
    bridgeGroup.position.set(b.x, b.y, b.z);
    bridgeGroup.rotation.y = rotY;
    bridgeGroup.rotation.x = -Math.atan(slopeZ);

    const deck = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(hw * 2, 0.72, spanLen)), bridgeWood);
    deck.position.y = -0.36;
    deck.receiveShadow = true;
    bridgeGroup.add(deck);

    const railGeo = trackGeo(ctx, new THREE.BoxGeometry(0.2, 0.22, spanLen));
    const lowRailGeo = trackGeo(ctx, new THREE.BoxGeometry(0.14, 0.14, spanLen));
    const cosB = Math.cos(rotY);
    const sinB = Math.sin(rotY);
    const segCount = 6;
    const segHalfD = hd / segCount;
    for (const sx of [-hw + 0.24, hw - 0.24]) {
      const topRail = new THREE.Mesh(railGeo, ropeMat);
      topRail.position.set(sx, 1.48, 0);
      const midRail = new THREE.Mesh(lowRailGeo, ropeMat);
      midRail.position.set(sx, 0.82, 0);
      bridgeGroup.add(topRail, midRail);

      for (let seg = 0; seg < segCount; seg++) {
        const lz = -hd + (seg + 0.5) * (segHalfD * 2);
        const railY = b.y + lz * slopeZ;
        ctx.collision.addBox({
          id: `${b.id}_rail_${sx > 0 ? 'r' : 'l'}_${seg}`,
          x: b.x + sx * cosB + lz * sinB,
          z: b.z - sx * sinB + lz * cosB,
          halfW: 0.28,
          halfD: segHalfD + 0.1,
          minY: railY - 0.4,
          maxY: railY + 1.55,
          rotY,
          layer: CollisionLayer.WORLD_STATIC,
        });
      }

      const postCount = Math.max(4, Math.floor(spanLen / 5.5));
      for (let p = 0; p <= postCount; p++) {
        const pz = -spanLen * 0.5 + (p / postCount) * spanLen;
        const isEnd = p === 0 || p === postCount;
        const mesh = new THREE.Mesh(isEnd ? pylonGeo : postGeo, isEnd ? marbleMat : goldMat);
        mesh.position.set(sx, isEnd ? 1.85 : 0.85, pz);
        bridgeGroup.add(mesh);
      }
    }
    heroGroup.add(bridgeGroup);
  }

  // 3 Giant Sky Waterfalls aligned cleanly to exact island rim heights (main: 78, north: 94, east: 84)
  const skyFalls: Array<[number, number, number, number, number, number]> = [
    [164, 77.6, 20, 11.0, 78, -1.08],
    [194, 93.6, -45.5, 9.8, 94, 0.08],
    [244, 83.6, 0.5, 9.0, 84, -0.78],
  ];
  for (const [fx, topY, fz, w, h, rotY] of skyFalls) {
    const wf = new THREE.Mesh(trackGeo(ctx, new THREE.PlaneGeometry(w, h, 4, 10)), ctx.waterfallMat);
    wf.position.set(fx, topY - h * 0.5, fz);
    wf.rotation.y = rotY;
    heroGroup.add(wf);
  }

  const cloudPuffs: InstanceTransform[] = [];
  for (let i = 0; i < 36; i++) {
    const a = rng() * Math.PI * 2;
    const r = 18 + rng() * 112;
    cloudPuffs.push({
      x: 192 + Math.cos(a) * r,
      y: 36 + rng() * 22,
      z: -2 + Math.sin(a) * r,
      sx: 16 + rng() * 22,
      sy: 3.2 + rng() * 4.0,
      sz: 12 + rng() * 18,
      ry: rng() * Math.PI,
    });
  }
  createInstanced(ctx, heroGroup, createOrganicCanopyGeo(ctx, 1.0, 1, 8.9), cloudMat, cloudPuffs);

  const upBaseY = sampleTerrainHeight(SKY_UPDRAFT_PAD.x, SKY_UPDRAFT_PAD.z);
  const upBase = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(8.6, 10.6, 2.2, 16)), marbleMat);
  upBase.position.set(SKY_UPDRAFT_PAD.x, upBaseY + 0.6, SKY_UPDRAFT_PAD.z);
  heroGroup.add(upBase);
  ctx.collision.addCylinder({
    id: 'sky_updraft_pad_collar',
    x: SKY_UPDRAFT_PAD.x,
    z: SKY_UPDRAFT_PAD.z,
    radius: 10.2,
    minY: upBaseY - 1.0,
    maxY: upBaseY + 0.58,
    layer: CollisionLayer.WORLD_STATIC,
    walkableTop: true,
  });
  ctx.collision.addCylinder({
    id: 'sky_updraft_pad_top',
    x: SKY_UPDRAFT_PAD.x,
    z: SKY_UPDRAFT_PAD.z,
    radius: 8.8,
    minY: upBaseY - 1.0,
    maxY: upBaseY + 1.15,
    layer: CollisionLayer.WORLD_STATIC,
    walkableTop: true,
  });
  const upRingGeo = trackGeo(ctx, new THREE.TorusGeometry(6.8, 0.36, 8, 28));
  upRingGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const rMesh = new THREE.Mesh(upRingGeo, crystalMat);
    rMesh.position.set(SKY_UPDRAFT_PAD.x, 20 + i * 12, SKY_UPDRAFT_PAD.z);
    heroGroup.add(rMesh);
    ctx.updraftRings.push(rMesh);
  }
}

// ============================================================================
// 4. THE DRAGON'S DOMAIN — Properly Seated Caldera Magma Lake, Lava Rivers,
//    Basalt Spires & Boulders, Grounded Dragon Skull & Ribs, Ashen Watch Bastion
// ============================================================================
export function buildDragonsDomain(ctx: WorldBuildContext): void {
  const heroGroup = new THREE.Group();
  const detailGroup = new THREE.Group();
  ctx.root.add(heroGroup);
  ctx.root.add(detailGroup);
  ctx.lodGroups.push({ group: detailGroup, x: 222, z: -200, maxDist: 440 });

  const rng = makeRng(4011);
  const obsidianMat = makePbrMat(ctx, ctx.wt.volcanicBasalt, {
    color: '#c8c0bc',
    bumpScale: 0.34,
    roughness: 0.78,
    metalness: 0.14,
  });
  const spireMat = makePbrMat(ctx, ctx.wt.volcanicBasalt, {
    color: '#cfc6c2',
    vertexColors: true,
    bumpScale: 0.34,
    roughness: 0.76,
    metalness: 0.16,
  });
  const ruinMat = makePbrMat(ctx, ctx.wt.darkAshlar, {
    color: '#bab0aa',
    bumpScale: 0.24,
    roughness: 0.88,
  });
  const boneMat = makeStandard(ctx, {
    color: '#c2b398',
    bumpMap: ctx.wt.erodedSandstone.bumpMap,
    bumpScale: 0.22,
    roughness: 0.88,
    metalness: 0.03,
  });
  const charredWoodMat = makePbrMat(ctx, ctx.wt.woodBark, {
    color: '#5a504b',
    bumpScale: 0.28,
    roughness: 0.95,
  });
  const eggGlow = makeStandard(ctx, {
    color: '#ff9633',
    emissive: '#ff5214',
    emissiveIntensity: 2.15,
    roughness: 0.24,
  });

  // Glowing molten magma lake seated accurately inside Mount Ignis crater basin
  const calderaLava = new THREE.Mesh(trackGeo(ctx, new THREE.CircleGeometry(26, 28)), ctx.lavaMat);
  calderaLava.rotation.x = -Math.PI / 2;
  calderaLava.position.set(CALDERA_CENTER.x, getCalderaLavaY(), CALDERA_CENTER.z);
  heroGroup.add(calderaLava);

  // Branching lava rivers conformed directly to the volcanic terrain
  const lavaStrips: Array<[number, number, number, number, number]> = [
    [205, -189, 10.5, 72, -0.78],
    [164, -142, 8.5, 52, -0.62],
    [272, -176, 9.5, 68, 0.36],
  ];
  for (const [lx, lz, w, len, ry] of lavaStrips) {
    const stripGeo = trackGeo(ctx, new THREE.PlaneGeometry(w, len, 6, 20));
    stripGeo.rotateX(-Math.PI / 2);
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const sp = stripGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const px = sp.getX(i);
      const pz = sp.getZ(i);
      const wx = lx + px * cos - pz * sin;
      const wz = lz + px * sin + pz * cos;
      const edgeFade = 1 - Math.pow(Math.abs(px) / (w * 0.5), 2);
      const wy = sampleTerrainHeight(wx, wz) + 0.34 * edgeFade - 0.18 * (1 - edgeFade);
      sp.setXYZ(i, wx, wy, wz);
    }
    stripGeo.computeVertexNormals();
    heroGroup.add(new THREE.Mesh(stripGeo, ctx.lavaMat));
  }

  // Jagged craggy basalt spires, volcanic scree boulders & charred border trees
  const spires: InstanceTransform[] = [];
  const rocks: InstanceTransform[] = [];
  const charredTrunks: InstanceTransform[] = [];
  for (let i = 0; i < 66; i++) {
    const a = rng() * Math.PI * 2;
    const r = 34 + rng() * 112;
    const sx = 232 + Math.cos(a) * r;
    const sz = -208 + Math.sin(a) * r;
    if (Math.hypot(sx - 188, sz + 148) < 20) continue;
    if (Math.hypot(sx - 142, sz + 206) < 14) continue;
    if (Math.hypot(sx - 198, sz + 162) < 34) continue;
    const sy = sampleTerrainHeight(sx, sz);
    if (sy < 2.0) continue;
    const h = 11 + rng() * 34;
    const spSx = 3.1 + rng() * 4.4;
    spires.push({
      x: sx,
      y: sy + h * 0.18,
      z: sz,
      sx: spSx,
      sy: h * 1.15,
      sz: spSx,
      rx: (rng() - 0.5) * 0.24,
      ry: rng() * Math.PI,
      rz: (rng() - 0.5) * 0.24,
    });
    ctx.collision.addCylinder({
      id: `dragon_spire_${i}`,
      x: sx,
      z: sz,
      radius: spSx * 0.72,
      minY: sy - 2.0,
      maxY: sy + h * 0.75,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  for (let i = 0; i < 95; i++) {
    const a = rng() * Math.PI * 2;
    const r = 18 + rng() * 116;
    const rx = 216 + Math.cos(a) * r;
    const rz = -194 + Math.sin(a) * r;
    if (Math.hypot(rx - 184, rz + 144) < 10) continue; // keep arrival view clear
    if (Math.hypot(rx - 198, rz + 162) < 28) continue; // keep Wyrmbone skeleton clear of scree clips
    const ry = sampleTerrainHeight(rx, rz);
    if (ry < 1.8) continue;
    const sc = 0.65 + rng() * 2.4;
    rocks.push({
      x: rx,
      y: ry + sc * 0.16,
      z: rz,
      sx: sc * (1.1 + rng() * 0.4),
      sy: sc * (0.56 + rng() * 0.25),
      sz: sc,
      ry: rng() * Math.PI * 2,
    });
    if (sc > 0.95) {
      ctx.collision.addCylinder({
        id: `dragon_rock_${i}`,
        x: rx,
        z: rz,
        radius: sc * 0.95,
        minY: ry - 0.8,
        maxY: ry + sc * 0.8,
        layer: CollisionLayer.WORLD_STATIC,
      });
    }
  }
  for (let i = 0; i < 24; i++) {
    const a = Math.PI * 0.55 + rng() * Math.PI * 0.9; // southern/western transitional frontier
    const r = 68 + rng() * 48;
    const tx = 215 + Math.cos(a) * r;
    const tz = -185 + Math.sin(a) * r;
    const ty = sampleTerrainHeight(tx, tz);
    if (ty < 3.0) continue;
    const h = 6.5 + rng() * 8.5;
    const tsx = 0.65 + rng() * 0.45;
    charredTrunks.push({
      x: tx,
      y: ty + h * 0.36,
      z: tz,
      sx: tsx,
      sy: h,
      sz: tsx,
      rx: (rng() - 0.5) * 0.24,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.24,
    });
    ctx.collision.addCylinder({
      id: `dragon_charred_${i}`,
      x: tx,
      z: tz,
      radius: tsx * 0.82,
      minY: ty - 0.8,
      maxY: ty + h * 0.9,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  createInstanced(ctx, heroGroup, createCraggySpireGeo(ctx, 1, 1, 7, 3.4), spireMat, spires);
  createInstanced(ctx, detailGroup, createBoulderGeo(ctx, 1.0, 9.3), obsidianMat, rocks);
  createInstanced(ctx, detailGroup, createFlutedTrunkGeo(ctx, 0.2, 0.95, 0.48, 6), charredWoodMat, charredTrunks);

  // Colossal Ancient Dragon Skeleton overarching Wyrmbone Causeway (194, -158) — deeply grounded ribs + articulated spine!
  const skel = new THREE.Group();
  const baseSy = sampleTerrainHeight(194, -158);
  const skelRot = 0.72;
  skel.position.set(194, baseSy, -158);
  skel.rotation.y = skelRot;
  const ribGeo = trackGeo(ctx, new THREE.TorusGeometry(10.2, 0.84, 8, 22, Math.PI * 1.32));
  const spineGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.92, 1.06, 4.2, 8));
  spineGeo.rotateX(Math.PI / 2);
  const dorsalRidgeGeo = trackGeo(ctx, new THREE.ConeGeometry(0.42, 2.35, 5));
  const rightX = Math.cos(skelRot);
  const rightZ = -Math.sin(skelRot);
  for (let i = 0; i < 8; i++) {
    const rib = new THREE.Mesh(ribGeo, boneMat);
    const scale = 1.0 - Math.abs(i - 3.5) * 0.085;
    const localZ = -13 + i * 4.0;
    const worldX = 194 + Math.sin(skelRot) * localZ;
    const worldZ = -158 + Math.cos(skelRot) * localZ;
    const spanX = 8.8 * scale;
    const gCenter = sampleTerrainHeight(worldX, worldZ);
    const gLeft = sampleTerrainHeight(worldX - rightX * spanX, worldZ - rightZ * spanX);
    const gRight = sampleTerrainHeight(worldX + rightX * spanX, worldZ + rightZ * spanX);
    const localGround = Math.min(gCenter, gLeft, gRight) - baseSy;
    rib.scale.set(scale, scale * 1.15, scale);
    rib.position.set(0, localGround - 2.45, localZ);
    rib.rotation.z = -Math.PI * 0.16 + (i % 2 === 0 ? 0.02 : -0.02);
    skel.add(rib);

    ctx.collision.addCylinder({
      id: `wyrm_rib_l_${i}`,
      x: worldX - rightX * spanX,
      z: worldZ - rightZ * spanX,
      radius: 0.95 * scale,
      minY: gLeft - 1.5,
      maxY: gLeft + 4.8 * scale,
      layer: CollisionLayer.WORLD_STATIC,
    });
    ctx.collision.addCylinder({
      id: `wyrm_rib_r_${i}`,
      x: worldX + rightX * spanX,
      z: worldZ + rightZ * spanX,
      radius: 0.95 * scale,
      minY: gRight - 1.5,
      maxY: gRight + 4.8 * scale,
      layer: CollisionLayer.WORLD_STATIC,
    });

    const vertY = localGround - 2.45 + 10.2 * scale * 1.15;
    const vert = new THREE.Mesh(spineGeo, boneMat);
    vert.scale.setScalar(scale * 0.92 + 0.12);
    vert.position.set(0, vertY, localZ);
    const crest = new THREE.Mesh(dorsalRidgeGeo, boneMat);
    crest.scale.setScalar(scale * 0.9 + 0.1);
    crest.position.set(0, vertY + 1.45 * scale, localZ - 0.35);
    crest.rotation.x = -0.34;
    skel.add(vert, crest);
  }
  const skullZ = 21;
  const skullWx = 194 + Math.sin(skelRot) * skullZ;
  const skullWz = -158 + Math.cos(skelRot) * skullZ;
  const skullWorldY = sampleTerrainHeight(skullWx, skullWz);
  const skullLocalY = skullWorldY - baseSy;
  const skull = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(4.4, 12.8, 6)), boneMat);
  skull.rotation.x = Math.PI / 2 - 0.16;
  skull.position.set(0, skullLocalY + 2.4, skullZ);
  const jaw = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(3.2, 10.0, 5)), boneMat);
  jaw.rotation.x = Math.PI / 2 + 0.14;
  jaw.position.set(0, skullLocalY + 0.7, skullZ - 0.6);
  skel.add(skull, jaw);
  ctx.collision.addCylinder({
    id: 'wyrm_skull',
    x: skullWx,
    z: skullWz,
    radius: 3.9,
    minY: skullWorldY - 1.5,
    maxY: skullWorldY + 6.5,
    layer: CollisionLayer.WORLD_STATIC,
  });
  const hornGeo = trackGeo(ctx, new THREE.ConeGeometry(0.95, 9.0, 6));
  for (const side of [-2.4, 2.4]) {
    const horn = new THREE.Mesh(hornGeo, boneMat);
    horn.position.set(side, skullLocalY + 5.8, skullZ - 5.4);
    horn.rotation.x = -0.78;
    horn.rotation.z = side > 0 ? -0.34 : 0.34;
    skel.add(horn);
  }
  heroGroup.add(skel);

  // Giant Obsidian Dragon Nests cradling glowing amber eggs
  const nestRingGeo = trackGeo(ctx, new THREE.TorusGeometry(6.8, 1.85, 8, 16));
  nestRingGeo.rotateX(Math.PI / 2);
  const eggGeo = trackGeo(ctx, new THREE.SphereGeometry(1.45, 10, 10));
  for (const [nx, nz] of [
    [206, -196],
    [224, -186],
  ]) {
    const ny = sampleTerrainHeight(nx, nz);
    const nest = new THREE.Mesh(nestRingGeo, obsidianMat);
    nest.position.set(nx, ny + 0.7, nz);
    detailGroup.add(nest);
    for (let s = 0; s < 8; s++) {
      const sa = (s / 8) * Math.PI * 2;
      ctx.collision.addCylinder({
        id: `dragon_nest_${nx}_${s}`,
        x: nx + Math.cos(sa) * 6.8,
        z: nz + Math.sin(sa) * 6.8,
        radius: 1.9,
        minY: ny - 0.8,
        maxY: ny + 2.4,
        layer: CollisionLayer.WORLD_STATIC,
      });
    }
    for (let e = 0; e < 3; e++) {
      const a = (e / 3) * Math.PI * 2;
      const ex = nx + Math.cos(a) * 2.1;
      const ez = nz + Math.sin(a) * 2.1;
      const egg = new THREE.Mesh(eggGeo, eggGlow);
      egg.scale.set(0.85, 1.35, 0.85);
      egg.position.set(ex, ny + 1.65, ez);
      detailGroup.add(egg);
      ctx.collision.addCylinder({
        id: `dragon_egg_${nx}_${e}`,
        x: ex,
        z: ez,
        radius: 1.25,
        minY: ny - 0.4,
        maxY: ny + 3.4,
        layer: CollisionLayer.WORLD_STATIC,
      });
    }
  }

  // Cindermaw Cavern giant dark arch with deep recessed interior backing
  const caveY = sampleTerrainHeight(274, -172);
  const caveGroup = new THREE.Group();
  caveGroup.position.set(274, caveY, -172);
  caveGroup.rotation.y = -0.8;
  const caveArch = new THREE.Mesh(trackGeo(ctx, new THREE.TorusGeometry(10.5, 3.6, 8, 16, Math.PI)), obsidianMat);
  const caveBack = new THREE.Mesh(
    trackGeo(ctx, new THREE.CircleGeometry(9.6, 14, 0, Math.PI)),
    makeStandard(ctx, { color: '#0c080a', roughness: 1.0, side: THREE.DoubleSide }),
  );
  caveBack.position.z = -1.8;
  caveGroup.add(caveArch, caveBack);
  detailGroup.add(caveGroup);
  const cCos = Math.cos(-0.8);
  const cSin = Math.sin(-0.8);
  for (const sx of [-9.5, 9.5]) {
    ctx.collision.addCylinder({
      id: `cindermaw_pier_${sx > 0 ? 'r' : 'l'}`,
      x: 274 + sx * cCos,
      z: -172 - sx * cSin,
      radius: 3.6,
      minY: caveY - 2.0,
      maxY: caveY + 11.5,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  ctx.collision.addBox({
    id: 'cindermaw_back_wall',
    x: 274 - 1.8 * cSin,
    z: -172 - 1.8 * cCos,
    halfW: 9.8,
    halfD: 1.2,
    minY: caveY - 2.0,
    maxY: caveY + 11.0,
    rotY: -0.8,
    layer: CollisionLayer.WORLD_STATIC,
  });

  // Ashen Watch Bastion — scorched ruined frontier fortress watchtower at (142, -206)
  const watchY = sampleTerrainHeight(142, -206);
  const watch = new THREE.Group();
  watch.position.set(142, watchY, -206);
  const wBase = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(7.2, 8.8, 7, 10)), obsidianMat);
  wBase.position.y = 0.2;
  const wTower = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(5.1, 6.2, 22, 10)), ruinMat);
  wTower.position.y = 12.2;
  wTower.rotation.z = 0.05;
  const wBrazier = new THREE.Mesh(trackGeo(ctx, new THREE.OctahedronGeometry(1.5, 0)), eggGlow);
  wBrazier.position.set(0, 24.8, 0);
  const wWall = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(16, 6.5, 2.8)), ruinMat);
  wWall.position.set(10.5, 2.5, 3);
  wWall.rotation.y = -0.35;
  watch.add(wBase, wTower, wBrazier, wWall);
  heroGroup.add(watch);
  ctx.collision.addCylinder({
    id: 'ashen_watch_tower',
    x: 142,
    z: -206,
    radius: 7.9,
    minY: watchY - 3.5,
    maxY: watchY + 23.5,
    layer: CollisionLayer.WORLD_STATIC,
  });
  ctx.collision.addBox({
    id: 'ashen_watch_wall',
    x: 152.5,
    z: -203,
    halfW: 8.0,
    halfD: 1.45,
    minY: watchY - 1.5,
    maxY: watchY + 5.8,
    rotY: -0.35,
    layer: CollisionLayer.WORLD_STATIC,
  });
}

// ============================================================================
// 5. THE FROZEN NORTH — Mirrorfrost Glacier Lake, Ice Citadel, True Gable-Roof
//    Viking Longhouses, 3-Tier Snow-Dusted Spruces & Buried Pillar Circle
// ============================================================================
export function buildFrozenNorth(ctx: WorldBuildContext): void {
  const heroGroup = new THREE.Group();
  const detailGroup = new THREE.Group();
  ctx.root.add(heroGroup);
  ctx.root.add(detailGroup);
  ctx.lodGroups.push({ group: detailGroup, x: -24, z: -248, maxDist: 440 });

  const rng = makeRng(5077);
  const iceMat = makePbrMat(ctx, ctx.wt.glacialIce, {
    color: '#c2e8fa',
    bumpScale: 0.14,
    roughness: 0.26,
    metalness: 0.22,
  });
  const seracMat = makePbrMat(ctx, ctx.wt.glacialIce, {
    color: '#d4f0ff',
    vertexColors: true,
    bumpScale: 0.16,
    roughness: 0.24,
    metalness: 0.22,
  });
  const lakeIceMat = makePbrMat(ctx, ctx.wt.glacialIce, {
    color: '#b6e2f7',
    bumpScale: 0.09,
    roughness: 0.18,
    metalness: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const snowStone = makePbrMat(ctx, ctx.wt.ashlar, {
    color: '#dbe6f0',
    bumpScale: 0.18,
    roughness: 0.78,
    metalness: 0.06,
  });
  const frostRockMat = makePbrMat(ctx, ctx.wt.graniteRock, {
    color: '#cfd9e3',
    bumpScale: 0.26,
    roughness: 0.88,
  });
  const snowRoofMat = makeStandard(ctx, { color: '#dde8f2', bumpMap: ctx.stoneBumpMap, bumpScale: 0.1, roughness: 0.84 });
  const timberDark = makePbrMat(ctx, ctx.wt.timberPlank, {
    color: '#9c7c63',
    bumpScale: 0.18,
    roughness: 0.9,
  });
  const hearthGlow = addNightGlowMat(ctx, '#ffab4c', 0.85, 2.9);
  const iceGlow = makeStandard(ctx, {
    color: '#7ef0ff',
    emissive: '#38c8f0',
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  // Shimmering frozen glacier surface at Mirrorfrost Lake (-18, FROZEN_LAKE_Y, -214) safely above ocean swells
  const lake = new THREE.Mesh(trackGeo(ctx, new THREE.CircleGeometry(40, 36)), lakeIceMat);
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(-18, FROZEN_LAKE_Y, -214);
  lake.receiveShadow = true;
  heroGroup.add(lake);

  // Storytelling: Frostbound weathered Viking timber pier & ice-locked wooden rowboat on Mirrorfrost Lake west bank
  const pier = new THREE.Group();
  pier.position.set(-54, FROZEN_LAKE_Y, -214);
  const deckGeo = trackGeo(ctx, new THREE.BoxGeometry(8.5, 0.28, 2.4));
  const pierDeck = new THREE.Mesh(deckGeo, timberDark);
  pierDeck.position.set(2.4, 0.35, 0);
  pier.add(pierDeck);
  const pilingGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.16, 0.2, 2.2, 6));
  for (const px of [-1.2, 2.4, 6.0]) {
    for (const pz of [-1.0, 1.0]) {
      const pil = new THREE.Mesh(pilingGeo, timberDark);
      pil.position.set(px, -0.35, pz);
      pier.add(pil);
    }
  }
  const boat = new THREE.Group();
  boat.position.set(7.2, 0.12, 2.8);
  boat.rotation.set(0.08, 0.48, -0.14);
  const hull = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(0.75, 0.45, 3.6, 6)), timberDark);
  hull.rotation.z = Math.PI / 2;
  hull.scale.set(0.55, 1, 1.15);
  boat.add(hull);
  pier.add(boat);
  detailGroup.add(pier);
  ctx.collision.addBox({
    id: 'frozen_pier_deck',
    x: -51.6,
    z: -214,
    halfW: 4.3,
    halfD: 1.25,
    minY: FROZEN_LAKE_Y - 1.5,
    maxY: FROZEN_LAKE_Y + 0.5,
    layer: CollisionLayer.WORLD_STATIC,
    walkableTop: true,
  });
  ctx.collision.addBox({
    id: 'frozen_pier_boat',
    x: -46.8,
    z: -211.2,
    halfW: 1.8,
    halfD: 0.78,
    minY: FROZEN_LAKE_Y - 0.5,
    maxY: FROZEN_LAKE_Y + 0.95,
    rotY: 0.48,
    layer: CollisionLayer.WORLD_STATIC,
  });

  // Towering Glaciercrown Ice Citadel crowning the cliff (-24, -292)
  const fort = new THREE.Group();
  const fortY = Math.max(28, sampleTerrainHeight(-24, -292));
  fort.position.set(-24, fortY, -292);
  const basePlinth = new THREE.Mesh(tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(18.8, 22.5, 9, 8)), 3.8, 1), snowStone);
  basePlinth.position.y = -3.8;
  const baseKeep = new THREE.Mesh(tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(16, 19, 20, 8)), 3.2, 1.8), snowStone);
  baseKeep.position.y = 8.5;
  const mainIceSpire = new THREE.Mesh(createGlacierSeracGeo(ctx, 9.5, 42, 4.2), seracMat);
  mainIceSpire.position.y = 39;
  fort.add(basePlinth, baseKeep, mainIceSpire);
  ctx.collision.addCylinder({
    id: 'glaciercrown_keep',
    x: -24,
    z: -292,
    radius: 18.2,
    minY: fortY - 8.5,
    maxY: fortY + 22.0,
    layer: CollisionLayer.WORLD_STATIC,
  });
  const towerTipGeo = createGlacierSeracGeo(ctx, 4.2, 18, 2.1);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const tx = Math.cos(a) * 14.5;
    const tz = Math.sin(a) * 14.5;
    const t = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(3.2, 4.2, 26, 6)), snowStone);
    t.position.set(tx, 10.5, tz);
    const tip = new THREE.Mesh(towerTipGeo, seracMat);
    tip.position.set(tx, 32, tz);
    fort.add(t, tip);
    ctx.collision.addCylinder({
      id: `glaciercrown_tower_${i}`,
      x: -24 + tx,
      z: -292 + tz,
      radius: 4.1,
      minY: fortY - 4.0,
      maxY: fortY + 24.5,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  const crownCrystal = new THREE.Mesh(trackGeo(ctx, new THREE.OctahedronGeometry(3.0, 0)), iceGlow);
  crownCrystal.position.y = 63.5;
  fort.add(crownCrystal);
  ctx.bobItems.push({ obj: crownCrystal, baseY: 63.5, amp: 1.0, speed: 1.2, spin: 0.6, phase: 3.1 });
  heroGroup.add(fort);

  // Skaldhearth Viking longhouses with extruded triangular gable roofs, stone bases & crossed Norse ridge horns
  const roofShort = createGableRoofGeo(ctx, 6.8, 3.8, 11.2);
  const roofLong = createGableRoofGeo(ctx, 7.2, 4.1, 16.2);
  const hornGeo = trackGeo(ctx, new THREE.BoxGeometry(0.24, 1.8, 0.24));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const rad = i === 0 ? 0 : 16.5;
    const lx = -82 + Math.cos(a) * rad;
    const lz = -218 + Math.sin(a) * rad;
    const ly = sampleTerrainHeight(lx, lz);
    const lh = new THREE.Group();
    lh.position.set(lx, ly, lz);
    lh.rotation.y = a + Math.PI / 2;
    const len = i === 0 ? 15 : 10;
    const stoneBase = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(6.2, 2.8, len + 0.8)), snowStone);
    stoneBase.position.y = -0.8;
    const body = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(5.6, 3.3, len)), timberDark);
    body.position.y = 1.95;
    const roof = new THREE.Mesh(i === 0 ? roofLong : roofShort, snowRoofMat);
    roof.position.y = 3.55;
    const ridgeY = i === 0 ? 7.65 : 7.35;
    for (const endZ of [-len * 0.52, len * 0.52]) {
      for (const tilt of [-0.46, 0.46]) {
        const horn = new THREE.Mesh(hornGeo, timberDark);
        horn.position.set(0, ridgeY + 0.35, endZ);
        horn.rotation.z = tilt;
        lh.add(horn);
      }
    }
    const doorFrame = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.9, 2.55, 0.36)), snowStone);
    doorFrame.position.set(0, 1.5, len * 0.5 + 0.05);
    const doorGlow = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.3, 2.1, 0.42)), hearthGlow);
    doorGlow.position.set(0, 1.45, len * 0.5 + 0.08);
    lh.add(stoneBase, body, roof, doorFrame, doorGlow);
    detailGroup.add(lh);
    ctx.collision.addBox({
      id: `skaldhearth_longhouse_${i}`,
      x: lx,
      z: lz,
      halfW: 3.0,
      halfD: len * 0.52,
      minY: ly - 2.2,
      maxY: ly + 7.2,
      rotY: a + Math.PI / 2,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }

  // Frostvein luminous blue ice cave arch at (48, -242) with icicles & dark interior recess
  const caveY = sampleTerrainHeight(48, -242);
  const iceCave = new THREE.Group();
  iceCave.position.set(48, caveY, -242);
  iceCave.rotation.y = 0.52;
  const iceArch = new THREE.Mesh(trackGeo(ctx, new THREE.TorusGeometry(9.2, 3.1, 7, 14, Math.PI)), iceMat);
  const iceBack = new THREE.Mesh(
    trackGeo(ctx, new THREE.CircleGeometry(8.5, 14, 0, Math.PI)),
    makeStandard(ctx, { color: '#0d2236', roughness: 0.9, side: THREE.DoubleSide }),
  );
  iceBack.position.z = -1.6;
  const icicleGeo = trackGeo(ctx, new THREE.ConeGeometry(0.45, 2.6, 5));
  for (let c = -3; c <= 3; c++) {
    const ic = new THREE.Mesh(icicleGeo, iceMat);
    const ang = c * 0.24;
    ic.position.set(Math.sin(ang) * 7.8, Math.cos(ang) * 7.8 - 1.2, 1.8);
    ic.rotation.x = Math.PI;
    iceCave.add(ic);
  }
  iceCave.add(iceArch, iceBack);
  detailGroup.add(iceCave);
  const icCos = Math.cos(0.52);
  const icSin = Math.sin(0.52);
  for (const sx of [-8.4, 8.4]) {
    ctx.collision.addCylinder({
      id: `frostvein_pier_${sx > 0 ? 'r' : 'l'}`,
      x: 48 + sx * icCos,
      z: -242 - sx * icSin,
      radius: 3.1,
      minY: caveY - 2.0,
      maxY: caveY + 10.0,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  ctx.collision.addBox({
    id: 'frostvein_back',
    x: 48 - 1.6 * icSin,
    z: -242 - 1.6 * icCos,
    halfW: 8.6,
    halfD: 1.1,
    minY: caveY - 2.0,
    maxY: caveY + 9.5,
    rotY: 0.52,
    layer: CollisionLayer.WORLD_STATIC,
  });

  // Buried Pillar Circle — ancient half-sunken weathered granite megalith ring + fallen stone lintels
  const ringCy = sampleTerrainHeight(-112, -268);
  const stoneRingGroup = new THREE.Group();
  stoneRingGroup.position.set(-112, ringCy, -268);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const h = 4.5 + (i % 3) * 3.4;
    const px = Math.cos(a) * 12.5;
    const pz = Math.sin(a) * 12.5;
    const pillar = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(2.1, h, 1.5)), snowStone);
    pillar.position.set(px, h * 0.34, pz);
    pillar.rotation.set((i % 2 === 0 ? 1 : -1) * 0.14, -a + Math.PI / 2, (i % 3 - 1) * 0.18);
    stoneRingGroup.add(pillar);
    ctx.collision.addBox({
      id: `frozen_megalith_${i}`,
      x: -112 + px,
      z: -268 + pz,
      halfW: 1.1,
      halfD: 0.85,
      minY: ringCy - 1.5,
      maxY: ringCy + h * 0.85,
      rotY: -a + Math.PI / 2,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  const fallenLintel = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(6.8, 1.35, 1.8)), snowStone);
  fallenLintel.position.set(4.5, 0.35, 6.2);
  fallenLintel.rotation.set(0.18, 0.65, -0.08);
  const altarRune = new THREE.Mesh(trackGeo(ctx, new THREE.OctahedronGeometry(1.4, 0)), iceGlow);
  altarRune.position.y = 2.8;
  stoneRingGroup.add(fallenLintel, altarRune);
  detailGroup.add(stoneRingGroup);
  ctx.collision.addBox({
    id: 'frozen_fallen_lintel',
    x: -107.5,
    z: -261.8,
    halfW: 3.4,
    halfD: 0.95,
    minY: ringCy - 0.8,
    maxY: ringCy + 1.2,
    rotY: 0.65,
    layer: CollisionLayer.WORLD_STATIC,
  });

  // Faceted glacier serac peaks, frost granite boulders & tundra alpine scrub
  const shards: InstanceTransform[] = [];
  const frostRocks: InstanceTransform[] = [];
  const tundraTufts: InstanceTransform[] = [];
  for (let i = 0; i < 36; i++) {
    const a = rng() * Math.PI * 2;
    const r = 52 + rng() * 105;
    const gx = -18 + Math.cos(a) * r;
    const gz = -268 + Math.sin(a) * r;
    if (gz > -150) continue;
    const gy = sampleTerrainHeight(gx, gz);
    const h = 16 + rng() * 34;
    const ssx = 4.4 + rng() * 6.2;
    shards.push({
      x: gx,
      y: gy + h * 0.18,
      z: gz,
      sx: ssx,
      sy: h * 1.12,
      sz: ssx,
      rx: (rng() - 0.5) * 0.16,
      ry: rng() * Math.PI,
      rz: (rng() - 0.5) * 0.16,
    });
    ctx.collision.addCylinder({
      id: `frozen_serac_${i}`,
      x: gx,
      z: gz,
      radius: ssx * 0.68,
      minY: gy - 2.0,
      maxY: gy + h * 0.72,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  for (let i = 0; i < 64; i++) {
    const a = rng() * Math.PI * 2;
    const r = 38 + rng() * 104;
    const rx = -18 + Math.cos(a) * r;
    const rz = -222 + Math.sin(a) * r;
    const ry = sampleTerrainHeight(rx, rz);
    if (ry < 1.2) continue;
    const sc = 0.75 + rng() * 2.2;
    frostRocks.push({ x: rx, y: ry + sc * 0.18, z: rz, sx: sc * 1.25, sy: sc * 0.7, sz: sc, ry: rng() * Math.PI });
    if (sc > 0.92) {
      ctx.collision.addCylinder({
        id: `frozen_rock_${i}`,
        x: rx,
        z: rz,
        radius: sc * 0.94,
        minY: ry - 0.8,
        maxY: ry + sc * 0.85,
        layer: CollisionLayer.WORLD_STATIC,
      });
    }
  }
  for (let i = 0; i < 120; i++) {
    const a = rng() * Math.PI * 2;
    const r = 42 + rng() * 98;
    const tx = -24 + Math.cos(a) * r;
    const tz = -224 + Math.sin(a) * r;
    const ty = sampleTerrainHeight(tx, tz);
    if (ty < 2.0 || ty > 28) continue;
    const s = 0.68 + rng() * 0.72;
    tundraTufts.push({
      x: tx,
      y: ty - 0.04,
      z: tz,
      sx: s,
      sy: s * 0.8,
      sz: s,
      ry: rng() * Math.PI * 2,
      tint: i % 2 === 0 ? 0x627c72 : 0x7b9188,
    });
  }
  createInstanced(ctx, heroGroup, createGlacierSeracGeo(ctx, 1, 1, 6.3), seracMat, shards);
  createInstanced(ctx, detailGroup, createBoulderGeo(ctx, 1.0, 11.4), frostRockMat, frostRocks);
  createInstanced(
    ctx,
    detailGroup,
    createGrassTuftGeo(ctx, 4, 0.58),
    makeStandard(ctx, { color: 0xffffff, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
    tundraTufts,
  );

  // 3-tier scalloped northern conifers (deep evergreen underside + frosted snow-dusted upper tier)
  const pTrunks: InstanceTransform[] = [];
  const pLow: InstanceTransform[] = [];
  const pMid: InstanceTransform[] = [];
  const pTop: InstanceTransform[] = [];
  for (let i = 0; i < 92; i++) {
    const a = rng() * Math.PI * 2;
    const r = 42 + rng() * 116;
    const tx = -20 + Math.cos(a) * r;
    const tz = -224 + Math.sin(a) * r;
    const ty = sampleTerrainHeight(tx, tz);
    if (ty < 2.2 || ty > 46) continue;
    if (Math.hypot(tx + 82, tz + 218) < 23) continue;
    if (Math.hypot(tx + 112, tz + 268) < 16) continue;
    const s = 0.88 + rng() * 1.28;
    const ry = rng() * Math.PI * 2;
    pTrunks.push({ x: tx, y: ty + 2.0 * s, z: tz, sx: 0.42 * s, sy: 4.8 * s, sz: 0.42 * s, ry });
    ctx.collision.addCylinder({
      id: `frozen_pine_${i}`,
      x: tx,
      z: tz,
      radius: 0.46 * s,
      minY: ty - 0.8,
      maxY: ty + 12.0 * s,
      layer: CollisionLayer.WORLD_STATIC,
    });
    pLow.push({ x: tx, y: ty + 5.6 * s, z: tz, sx: 3.3 * s, sy: 4.9 * s, sz: 3.3 * s, ry, tint: 0x2d4d46 });
    pMid.push({ x: tx, y: ty + 8.6 * s, z: tz, sx: 2.55 * s, sy: 4.5 * s, sz: 2.55 * s, ry: ry + 0.6, tint: 0x3b6058 });
    pTop.push({ x: tx, y: ty + 11.4 * s, z: tz, sx: 1.75 * s, sy: 3.9 * s, sz: 1.75 * s, ry: ry + 1.2, tint: 0xc8dce8 });
  }
  const pineMat = makeStandard(ctx, { color: 0xffffff, vertexColors: true, roughness: 0.84 });
  createInstanced(ctx, detailGroup, createFlutedTrunkGeo(ctx, 0.45, 0.9, 0.3, 6), timberDark, pTrunks);
  createInstanced(ctx, detailGroup, createScallopedPineConeGeo(ctx, 1, 1, 1.3), pineMat, pLow);
  createInstanced(ctx, detailGroup, createScallopedPineConeGeo(ctx, 1, 1, 2.7), pineMat, pMid);
  createInstanced(ctx, detailGroup, createScallopedPineConeGeo(ctx, 1, 1, 4.1), pineMat, pTop);
}

// ============================================================================
// 6. THE LOST DESERT EMPIRE — Deep-Seated Stratified Pyramids, Sculpted Seated
//    Pharaoh Guardian Colossi, Multi-Frond Date Palms, Grounded Oasis Tents &
//    Meridian Sun Needle Obelisk
// ============================================================================
export function buildLostDesertEmpire(ctx: WorldBuildContext): void {
  const heroGroup = new THREE.Group();
  const detailGroup = new THREE.Group();
  ctx.root.add(heroGroup);
  ctx.root.add(detailGroup);
  ctx.lodGroups.push({ group: detailGroup, x: 186, z: 224, maxDist: 440 });

  const sandstone = makePbrMat(ctx, ctx.wt.sandstone, {
    color: '#ebd4aa',
    bumpScale: 0.2,
    roughness: 0.86,
    metalness: 0.03,
  });
  const sandstoneDark = makePbrMat(ctx, ctx.wt.sandstone, {
    color: '#c4a672',
    bumpScale: 0.22,
    roughness: 0.9,
  });
  const naturalSandRock = makePbrMat(ctx, ctx.wt.erodedSandstone, {
    color: '#dfbf8e',
    bumpScale: 0.28,
    roughness: 0.92,
  });
  const goldMat = makeStandard(ctx, { color: '#e6ba4c', roughness: 0.24, metalness: 0.88 });
  const palmTrunkMat = makePbrMat(ctx, ctx.wt.woodBark, { color: '#bd966f', bumpScale: 0.22, roughness: 0.92 });
  const palmLeafMat = makePbrMat(ctx, ctx.wt.foliageLeaf, {
    color: '#4e8c45',
    bumpScale: 0.12,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  const tentFabricA = makeStandard(ctx, { color: '#b04e30', roughness: 0.86, side: THREE.DoubleSide });
  const tentFabricB = makeStandard(ctx, { color: '#c99748', roughness: 0.86, side: THREE.DoubleSide });
  const oasisGlow = addNightGlowMat(ctx, '#ffd275', 0.5, 2.8);

  // Great Pyramid Sanctum (208, 228) rebuilt as a monumental enterable hollow temple around Sol-Khem Courtyard & Sunward Seal,
  // plus solid terraced pyramids at (186, 272) and (252, 246).
  const p0x = 208;
  const p0z = 228;
  const p0y = sampleTerrainHeight(p0x, p0z); // ~12.5 plateau
  const sanctumFloor = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(58, 4.8, 58)), sandstoneDark);
  sanctumFloor.position.set(p0x, p0y - 2.38, p0z);
  sanctumFloor.receiveShadow = true;
  heroGroup.add(sanctumFloor);
  ctx.collision.addBox({
    id: 'desert_pyramid0_floor',
    x: p0x,
    z: p0z,
    halfW: 29.0,
    halfD: 29.0,
    minY: p0y - 5.0,
    maxY: p0y + 0.04,
    layer: CollisionLayer.WORLD_STATIC,
    walkableTop: true,
  });

  // Hollow Pyramid exterior battered/stepped sandstone walls leaving a 18m West Portal (z in [219, 237]) open
  const pyrWallSpecs: Array<[string, number, number, number, number, number, number]> = [
    ['n', 208, 202.5, 29.5, 3.8, p0y - 3, p0y + 13.8],
    ['s', 208, 253.5, 29.5, 3.8, p0y - 3, p0y + 13.8],
    ['e', 233.5, 228, 3.8, 29.5, p0y - 3, p0y + 13.8],
    ['wnw', 182.5, 209.0, 3.8, 10.0, p0y - 3, p0y + 13.8],
    ['wsw', 182.5, 247.0, 3.8, 10.0, p0y - 3, p0y + 13.8],
    ['wlintel', 182.5, 228, 3.8, 10.0, p0y + 9.4, p0y + 13.8],
  ];
  for (const [tag, wx, wz, hw, hd, minY, maxY] of pyrWallSpecs) {
    const wallMesh = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(hw * 2, maxY - minY, hd * 2)), sandstone);
    wallMesh.position.set(wx, (minY + maxY) * 0.5, wz);
    wallMesh.receiveShadow = true;
    heroGroup.add(wallMesh);
    ctx.collision.addBox({
      id: `desert_pyramid0_wall_${tag}`,
      x: wx,
      z: wz,
      halfW: hw,
      halfD: hd,
      minY,
      maxY,
      layer: tag === 'wlintel' ? CollisionLayer.FLOOR_CEILING : CollisionLayer.WORLD_STATIC,
    });
  }
  // 4 corner interior sanctum columns
  for (const [cx, cz] of [
    [190, 211],
    [226, 211],
    [226, 245],
    [190, 245],
  ]) {
    const colM = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(1.15, 1.35, 13.4, 8)), sandstoneDark);
    colM.position.set(cx, p0y + 6.7, cz);
    heroGroup.add(colM);
    ctx.collision.addCylinder({
      id: `desert_pyramid0_col_${cx}_${cz}`,
      x: cx,
      z: cz,
      radius: 1.32,
      minY: p0y - 0.5,
      maxY: p0y + 13.5,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  // Stepped collar terrace + hollow crowning upper pyramid apex & gilded pyramidion
  const upperApex = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(34, 34, 4)), sandstone);
  upperApex.position.set(p0x, p0y + 13.5 + 17.0, p0z);
  upperApex.rotation.y = Math.PI / 4;
  const bandCollar = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(33.5, 36.5, 1.6, 4)), sandstoneDark);
  bandCollar.position.set(p0x, p0y + 13.6, p0z);
  bandCollar.rotation.y = Math.PI / 4;
  const goldCap0 = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(6.8, 7.6, 4)), goldMat);
  goldCap0.position.set(p0x, p0y + 44.2, p0z);
  goldCap0.rotation.y = Math.PI / 4;
  heroGroup.add(upperApex, bandCollar, goldCap0);
  ctx.collision.addBox({
    id: 'desert_pyramid0_ceiling',
    x: p0x,
    z: p0z,
    halfW: 28.0,
    halfD: 28.0,
    minY: p0y + 13.1,
    maxY: p0y + 47.0,
    layer: CollisionLayer.FLOOR_CEILING,
    walkableTop: false,
  });

  const pyrs: Array<[number, number, number, number]> = [
    [186, 272, 26, 30],
    [252, 246, 22, 25],
  ];
  for (let p = 0; p < pyrs.length; p++) {
    const [px, pz, rad, h] = pyrs[p];
    const py = sampleTerrainHeight(px, pz) - 4.5;
    const body = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(rad, h, 4)), sandstone);
    body.position.set(px, py + h * 0.5, pz);
    body.rotation.y = Math.PI / 4;
    body.receiveShadow = true;
    heroGroup.add(body);

    const capH = h * 0.18;
    const cap = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(rad * 0.186, capH, 4)), goldMat);
    cap.position.set(px, py + h - capH * 0.5 + 0.08, pz);
    cap.rotation.y = Math.PI / 4;
    heroGroup.add(cap);

    const halfBase = rad * Math.SQRT1_2;
    for (const [tierIdx, fracLo, fracHi] of [
      [0, 0.0, 0.34],
      [1, 0.34, 0.68],
      [2, 0.68, 1.0],
    ] as const) {
      const hs = halfBase * (1 - fracLo * 0.92);
      ctx.collision.addBox({
        id: `desert_pyramid_${p + 1}_tier_${tierIdx}`,
        x: px,
        z: pz,
        halfW: hs,
        halfD: hs,
        minY: py + h * fracLo,
        maxY: py + h * fracHi,
        layer: CollisionLayer.WORLD_STATIC,
      });
    }
  }

  // Twin Towering Seated Pharaoh Guardian Colossi flanking the sacred avenue (156, 210 & 236)
  for (const sz of [210, 236]) {
    const sy = sampleTerrainHeight(156, sz);
    const stat = new THREE.Group();
    stat.position.set(156, sy, sz);
    stat.rotation.y = -Math.PI / 2;

    const plinthLo = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(9.2, 4.6, 11.4)), sandstoneDark);
    plinthLo.position.y = -0.3;
    const plinthHi = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(7.8, 2.2, 9.8)), sandstone);
    plinthHi.position.y = 3.0;
    const throneSeat = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(6.8, 5.4, 5.4)), sandstoneDark);
    throneSeat.position.set(0, 6.7, -1.5);
    const throneBack = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(6.6, 15.6, 1.8)), sandstoneDark);
    throneBack.position.set(0, 12.2, -3.5);

    for (const lx of [-1.85, 1.85]) {
      const shin = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(2.1, 6.2, 2.2)), sandstone);
      shin.position.set(lx, 7.1, 2.2);
      const thigh = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(2.2, 2.1, 4.6)), sandstone);
      thigh.position.set(lx, 9.6, 0.4);
      stat.add(shin, thigh);
    }

    const torso = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(3.2, 2.4, 8.6, 8)), sandstone);
    torso.position.set(0, 14.3, -0.6);
    const collar = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(3.45, 3.0, 1.1, 8)), goldMat);
    collar.position.set(0, 18.2, -0.5);
    for (const ax of [-2.9, 2.9]) {
      const arm = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.5, 6.2, 1.8)), sandstone);
      arm.position.set(ax, 14.4, -0.1);
      const forearm = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.4, 1.4, 3.8)), sandstone);
      forearm.position.set(ax * 0.72, 11.4, 1.4);
      stat.add(arm, forearm);
    }
    const staff = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(0.18, 0.18, 12.5, 6)), goldMat);
    staff.position.set(2.1, 14.6, 3.1);

    const head = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(3.1, 4.2, 3.3)), sandstone);
    head.position.set(0, 20.8, 0.0);
    const nemes = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(4.1, 6.4, 4)), sandstoneDark);
    nemes.position.set(0, 20.4, -0.6);
    nemes.rotation.y = Math.PI / 4;
    nemes.scale.set(1.18, 1.0, 0.65);
    const crown = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(1.8, 4.6, 8)), goldMat);
    crown.position.set(0, 24.9, 0.0);
    const sunDisc = new THREE.Mesh(trackGeo(ctx, new THREE.SphereGeometry(0.95, 10, 10)), goldMat);
    sunDisc.position.set(0, 27.6, 0.0);

    stat.add(plinthLo, plinthHi, throneSeat, throneBack, torso, collar, staff, head, nemes, crown, sunDisc);
    heroGroup.add(stat);
    ctx.collision.addBox({
      id: `desert_colossus_plinth_${sz}`,
      x: 156,
      z: sz,
      halfW: 5.7,
      halfD: 4.6,
      minY: sy - 2.6,
      maxY: sy + 4.2,
      layer: CollisionLayer.WORLD_STATIC,
    });
    ctx.collision.addBox({
      id: `desert_colossus_body_${sz}`,
      x: 156,
      z: sz,
      halfW: 4.5,
      halfD: 3.6,
      minY: sy + 4.0,
      maxY: sy + 27.5,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }

  // Meridian Sun Needle — towering gilded sandstone obelisk at (96, 146)
  const obY = sampleTerrainHeight(96, 146);
  const obelisk = new THREE.Group();
  obelisk.position.set(96, obY, 146);
  const obPed = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(6.8, 5.2, 6.8)), sandstoneDark);
  obPed.position.y = 0.6;
  const obShaft = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(1.35, 2.35, 26, 4)), sandstone);
  obShaft.position.y = 16;
  obShaft.rotation.y = Math.PI / 4;
  const obTip = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(1.36, 4.6, 4)), goldMat);
  obTip.position.y = 31.3;
  obTip.rotation.y = Math.PI / 4;
  obelisk.add(obPed, obShaft, obTip);
  heroGroup.add(obelisk);
  ctx.collision.addBox({
    id: 'desert_meridian_pedestal',
    x: 96,
    z: 146,
    halfW: 3.45,
    halfD: 3.45,
    minY: obY - 2.2,
    maxY: obY + 3.25,
    layer: CollisionLayer.WORLD_STATIC,
  });
  ctx.collision.addCylinder({
    id: 'desert_meridian_shaft',
    x: 96,
    z: 146,
    radius: 2.1,
    minY: obY + 3.0,
    maxY: obY + 33.5,
    layer: CollisionLayer.WORLD_STATIC,
  });

  // Buried sandstone city colonnade pillars, fallen column drums, natural eroded desert crags & sparse desert scrub
  const rng = makeRng(6022);
  const pillars: InstanceTransform[] = [];
  const fallenDrums: InstanceTransform[] = [];
  const duneRocks: InstanceTransform[] = [];
  const desertScrub: InstanceTransform[] = [];
  const oasisReeds: InstanceTransform[] = [];

  for (let i = 0; i < 32; i++) {
    const px = 222 + (i % 8) * 7.8;
    const pz = 166 + Math.floor(i / 8) * 8.4;
    // Skip pillars colliding inside the hollow Pyramid 0 sanctum entrance/arena
    if (px > 180 && px < 236 && pz > 200 && pz < 256) continue;
    const py = sampleTerrainHeight(px, pz);
    const h = 4.5 + rng() * 9.5;
    pillars.push({ x: px, y: py + h * 0.36, z: pz, sx: 1.05, sy: h, sz: 1.05, rz: (rng() - 0.5) * 0.14 });
    ctx.collision.addCylinder({
      id: `desert_colonnade_${i}`,
      x: px,
      z: pz,
      radius: 1.08,
      minY: py - 1.0,
      maxY: py + h * 0.88,
      layer: CollisionLayer.WORLD_STATIC,
    });
    if (i % 4 === 0) {
      const fry = rng() * Math.PI;
      fallenDrums.push({
        x: px + 2.4,
        y: py + 0.72,
        z: pz + 1.8,
        sx: 0.95,
        sy: 2.8,
        sz: 0.95,
        rx: Math.PI / 2 + 0.12,
        ry: fry,
      });
      ctx.collision.addBox({
        id: `desert_drum_${i}`,
        x: px + 2.4,
        z: pz + 1.8,
        halfW: 1.0,
        halfD: 1.45,
        minY: py - 0.4,
        maxY: py + 1.65,
        rotY: fry,
        layer: CollisionLayer.WORLD_STATIC,
      });
    }
  }
  for (let i = 0; i < 58; i++) {
    const a = rng() * Math.PI * 2;
    const r = 24 + rng() * 108;
    const rx = 178 + Math.cos(a) * r;
    const rz = 222 + Math.sin(a) * r;
    if (Math.hypot(rx - 138, rz - 223) < 16) continue;
    if (rx > 179 && rx < 237 && rz > 199 && rz < 257) continue;
    const ry = sampleTerrainHeight(rx, rz);
    if (ry < 1.2) continue;
    const sc = 0.75 + rng() * 2.4;
    duneRocks.push({ x: rx, y: ry + sc * 0.15, z: rz, sx: sc * 1.45, sy: sc * 0.62, sz: sc * 1.1, ry: rng() * Math.PI });
    if (sc > 0.95) {
      ctx.collision.addCylinder({
        id: `desert_rock_${i}`,
        x: rx,
        z: rz,
        radius: sc * 1.02,
        minY: ry - 0.8,
        maxY: ry + sc * 0.85,
        layer: CollisionLayer.WORLD_STATIC,
      });
    }
  }
  for (let i = 0; i < 130; i++) {
    const a = rng() * Math.PI * 2;
    const r = 18 + rng() * 112;
    const sx = 174 + Math.cos(a) * r;
    const sz = 222 + Math.sin(a) * r;
    if (Math.hypot(sx - 138, sz - 223) < 10) continue;
    const sy = sampleTerrainHeight(sx, sz);
    if (sy < 1.0) continue;
    const s = 0.65 + rng() * 0.78;
    desertScrub.push({
      x: sx,
      y: sy - 0.04,
      z: sz,
      sx: s,
      sy: s * 0.75,
      sz: s,
      ry: rng() * Math.PI * 2,
      tint: i % 3 === 0 ? 0x8d8b58 : 0x767a4d,
    });
  }
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + rng() * 0.15;
    const r = 12.5 + rng() * 6.5;
    const rx = 118 + Math.cos(a) * r;
    const rz = 208 + Math.sin(a) * r;
    const ry = sampleTerrainHeight(rx, rz);
    if (ry < -1.2 || ry > 2.2) continue;
    const sc = 0.8 + rng() * 0.65;
    oasisReeds.push({ x: rx, y: ry - 0.04, z: rz, sx: sc, sy: sc, sz: sc, ry: rng() * Math.PI });
  }

  const drumGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.92, 1.08, 1, 10));
  createInstanced(ctx, detailGroup, drumGeo, sandstoneDark, pillars);
  createInstanced(ctx, detailGroup, drumGeo, sandstone, fallenDrums);
  createInstanced(ctx, detailGroup, createBoulderGeo(ctx, 1.0, 13.7), naturalSandRock, duneRocks);
  createInstanced(
    ctx,
    detailGroup,
    createGrassTuftGeo(ctx, 4, 0.62),
    makeStandard(ctx, { color: 0xffffff, vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }),
    desertScrub,
  );
  createInstanced(
    ctx,
    detailGroup,
    createReedClusterGeo(ctx),
    makeStandard(ctx, { color: 0x567f3d, vertexColors: true, roughness: 0.86, side: THREE.DoubleSide }),
    oasisReeds,
  );

  // Hidden Emerald Veil Oasis at (118, 208) with curved multi-segment date palms & 7 arching fronds each
  const frondGeo = createCurvedPalmFrondGeo(ctx, 5.2, 1.45);
  const segGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.28, 0.38, 1.05, 7));
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2 + rng() * 0.15;
    const r = 16 + rng() * 11;
    const tx = 118 + Math.cos(a) * r;
    const tz = 208 + Math.sin(a) * r;
    if (Math.hypot(tx - 138, tz - 223) < 19) continue; // keep desert spawn vista clear
    const ty = sampleTerrainHeight(tx, tz);
    if (ty < 0.25) continue;
    const h = 8.4 + rng() * 4.8;
    const palm = new THREE.Group();
    palm.position.set(tx, ty - 0.35, tz);
    palm.rotation.y = a + Math.PI;
    ctx.collision.addCylinder({
      id: `desert_palm_${i}`,
      x: tx,
      z: tz,
      radius: 0.45,
      minY: ty - 0.6,
      maxY: ty + h,
      layer: CollisionLayer.WORLD_STATIC,
    });
    const lean = 0.22 + rng() * 0.18;
    const segs = 4;
    let curY = 0;
    let curZ = 0;
    for (let s = 0; s < segs; s++) {
      const sh = h / segs;
      const t = s / (segs - 1);
      const tilt = lean * (0.4 + t * 0.9);
      const seg = new THREE.Mesh(segGeo, palmTrunkMat);
      seg.scale.set(1.18 - t * 0.45, sh, 1.18 - t * 0.45);
      seg.position.set(0, curY + Math.cos(tilt) * sh * 0.5, curZ + Math.sin(tilt) * sh * 0.5);
      seg.rotation.x = tilt;
      palm.add(seg);
      curY += Math.cos(tilt) * sh * 0.94;
      curZ += Math.sin(tilt) * sh * 0.94;
    }
    const crown = new THREE.Group();
    crown.position.set(0, curY, curZ);
    const frondCount = 7;
    for (let f = 0; f < frondCount; f++) {
      const frond = new THREE.Mesh(frondGeo, palmLeafMat);
      frond.rotation.y = (f / frondCount) * Math.PI * 2 + rng() * 0.25;
      frond.rotation.x = -0.18 + rng() * 0.24;
      const fs = 0.85 + rng() * 0.3;
      frond.scale.setScalar(fs);
      crown.add(frond);
    }
    palm.add(crown);
    ctx.windItems.push({ obj: crown, baseRx: 0, baseRz: 0, amp: 0.045, speed: 1.5, phase: i * 0.7 });
    detailGroup.add(palm);
  }

  // Grounded 4-post oasis merchant pavilion tents (cleared safely away from player spawn at 138, 223) with clay amphorae & crates
  const poleGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.11, 0.13, 3.6, 6));
  const tentRoofGeo = trackGeo(ctx, new THREE.ConeGeometry(4.1, 2.8, 4));
  const carpetGeo = trackGeo(ctx, new THREE.BoxGeometry(4.8, 0.12, 4.8));
  const jarGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.22, 0.18, 0.72, 8));
  for (let i = 0; i < 4; i++) {
    const a = i * 1.55 + 1.8;
    const tx = 118 + Math.cos(a) * 23;
    const tz = 208 + Math.sin(a) * 23;
    if (Math.hypot(tx - 138, tz - 223) < 20) continue;
    const ty = sampleTerrainHeight(tx, tz);
    const pav = new THREE.Group();
    pav.position.set(tx, ty, tz);
    pav.rotation.y = a;
    const pCos = Math.cos(a);
    const pSin = Math.sin(a);
    for (const px of [-2.2, 2.2]) {
      for (const pz of [-2.2, 2.2]) {
        const p = new THREE.Mesh(poleGeo, palmTrunkMat);
        p.position.set(px, 1.35, pz);
        pav.add(p);
        ctx.collision.addCylinder({
          id: `desert_pav_pole_${i}_${px}_${pz}`,
          x: tx + px * pCos + pz * pSin,
          z: tz - px * pSin + pz * pCos,
          radius: 0.24,
          minY: ty - 0.5,
          maxY: ty + 3.4,
          layer: CollisionLayer.WORLD_STATIC,
        });
      }
    }
    const roof = new THREE.Mesh(tentRoofGeo, i % 2 === 0 ? tentFabricA : tentFabricB);
    roof.position.y = 4.1;
    roof.rotation.y = Math.PI / 4;
    const backDrape = new THREE.Mesh(trackGeo(ctx, new THREE.PlaneGeometry(4.4, 2.8)), i % 2 === 0 ? tentFabricB : tentFabricA);
    backDrape.position.set(0, 1.45, -2.2);
    ctx.collision.addBox({
      id: `desert_pav_drape_${i}`,
      x: tx - 2.2 * pSin,
      z: tz - 2.2 * pCos,
      halfW: 2.2,
      halfD: 0.2,
      minY: ty - 0.2,
      maxY: ty + 2.9,
      rotY: a,
      layer: CollisionLayer.WORLD_STATIC,
    });
    const carpet = new THREE.Mesh(carpetGeo, i % 2 === 0 ? tentFabricB : tentFabricA);
    carpet.position.y = 0.08;
    const jar1 = new THREE.Mesh(jarGeo, sandstoneDark);
    jar1.position.set(-1.3, 0.38, 1.3);
    const jar2 = new THREE.Mesh(jarGeo, sandstone);
    jar2.position.set(-0.85, 0.34, 1.65);
    const lamp = new THREE.Mesh(trackGeo(ctx, new THREE.SphereGeometry(0.36, 8, 8)), oasisGlow);
    lamp.position.y = 2.65;
    pav.add(roof, backDrape, carpet, jar1, jar2, lamp);
    detailGroup.add(pav);
  }
}

// ============================================================================
// 7. THE SUNKEN KINGDOM — Veined Sea-Marble Palace, Aqueduct with Grounded
//    Support Piers, Branching Coral Reef, Swaying Kelp & Sanctum of the Trident
// ============================================================================
export function buildSunkenKingdom(ctx: WorldBuildContext): void {
  const heroGroup = new THREE.Group();
  const detailGroup = new THREE.Group();
  ctx.root.add(heroGroup);
  ctx.root.add(detailGroup);
  ctx.lodGroups.push({ group: detailGroup, x: -192, z: 214, maxDist: 420 });

  const seaMarble = makePbrMat(ctx, ctx.wt.seaMarble, {
    color: '#a8dedb',
    bumpScale: 0.14,
    roughness: 0.44,
    metalness: 0.16,
  });
  const domeMat = makeStandard(ctx, { color: '#2b8a99', roughness: 0.28, metalness: 0.42 });
  const ironBandMat = makeStandard(ctx, { color: '#2a3338', roughness: 0.46, metalness: 0.78 });
  const pearlGlow = makeStandard(ctx, {
    color: '#6efff4',
    emissive: '#22ebd9',
    emissiveIntensity: 2.25,
    roughness: 0.16,
  });
  const kelpMat = makeStandard(ctx, {
    color: '#1e8a7d',
    emissive: '#0c403c',
    emissiveIntensity: 0.45,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  const goldMat = makeStandard(ctx, {
    color: '#ffd15c',
    emissive: '#a66e14',
    emissiveIntensity: 0.58,
    roughness: 0.26,
    metalness: 0.88,
  });

  // Grand Submerged Palace of Thalassor (-192, -19.5, 214) with open-South domed rotunda for Ch.9
  const palace = new THREE.Group();
  palace.position.set(-192, -19.5, 214);
  const subDeck = new THREE.Mesh(tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(27.5, 31, 4.0, 14)), 6, 0.5), seaMarble);
  subDeck.position.y = -1.8;
  const deck = new THREE.Mesh(tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(24, 28, 3.2, 14)), 5.5, 0.45), seaMarble);
  deck.position.y = 1.6;
  ctx.collision.addCylinder({
    id: 'sunken_palace_subdeck',
    x: -192,
    z: 214,
    radius: 28.5,
    minY: -23.5,
    maxY: -19.3,
    layer: CollisionLayer.WORLD_STATIC,
    walkableTop: true,
  });
  for (let st = 0; st < 5; st++) {
    const stepTop = -19.3 + (st + 1) * 0.6;
    const stepZ = 240.8 - st * 1.1;
    const stMesh = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(13.5, 0.6, 1.2)), seaMarble);
    stMesh.position.set(0, stepTop + 19.5 - 0.3, stepZ - 214);
    palace.add(stMesh);
    ctx.collision.addBox({
      id: `sunken_palace_step_${st}`,
      x: -192,
      z: stepZ,
      halfW: 6.75,
      halfD: 0.7,
      minY: -19.5,
      maxY: stepTop,
      layer: CollisionLayer.WORLD_STATIC,
      walkableTop: true,
    });
  }
  ctx.collision.addCylinder({
    id: 'sunken_palace_deck',
    x: -192,
    z: 214,
    radius: 24.4,
    minY: -19.5,
    maxY: -16.3,
    layer: CollisionLayer.WORLD_STATIC,
    walkableTop: true,
  });

  // Curved rotunda colonnade + masonry walls leaving the South entrance (angle ~ PI/2) open
  const rotWallGeo = trackGeo(ctx, new THREE.BoxGeometry(6.8, 13.5, 2.2));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const dSouth = Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2));
    if (Math.abs(dSouth) < 0.56) continue;
    const rx = Math.cos(a) * 14.8;
    const rz = Math.sin(a) * 14.8;
    const wall = new THREE.Mesh(rotWallGeo, seaMarble);
    wall.position.set(rx, 9.5, rz);
    wall.rotation.y = -a + Math.PI / 2;
    palace.add(wall);
    ctx.collision.addBox({
      id: `sunken_palace_wall_${i}`,
      x: -192 + rx,
      z: 214 + rz,
      halfW: 3.45,
      halfD: 1.15,
      minY: -16.5,
      maxY: -3.2,
      rotY: -a + Math.PI / 2,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  const cornice = new THREE.Mesh(trackGeo(ctx, new THREE.TorusGeometry(14.3, 0.75, 8, 24)), seaMarble);
  cornice.rotation.x = Math.PI / 2;
  cornice.position.y = 16.1;
  const mainDome = new THREE.Mesh(
    trackGeo(ctx, new THREE.SphereGeometry(13.8, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    domeMat,
  );
  mainDome.position.y = 16.2;
  ctx.collision.addCylinder({
    id: 'sunken_palace_dome',
    x: -192,
    z: 214,
    radius: 14.8,
    minY: -3.6,
    maxY: 7.5,
    layer: CollisionLayer.FLOOR_CEILING,
    walkableTop: true,
  });
  const beacon = new THREE.Mesh(trackGeo(ctx, new THREE.SphereGeometry(3.1, 12, 12)), pearlGlow);
  beacon.position.y = 26.0;
  ctx.bobItems.push({ obj: beacon, baseY: 26.0, amp: 1.0, speed: 1.3, spin: 0.3, phase: 0.9 });
  palace.add(subDeck, deck, cornice, mainDome, beacon);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const tx = Math.cos(a) * 19.5;
    const tz = Math.sin(a) * 19.5;
    const t = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(3.1, 3.8, 18, 10)), seaMarble);
    t.position.set(tx, 9, tz);
    const td = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(4.2, 8.5, 10)), domeMat);
    td.position.set(tx, 22, tz);
    palace.add(t, td);
    ctx.collision.addCylinder({
      id: `sunken_palace_tower_${i}`,
      x: -192 + tx,
      z: 214 + tz,
      radius: 3.7,
      minY: -19.5,
      maxY: 3.5,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  heroGroup.add(palace);

  // Sanctum of the Trident — sunken column circle & abyssal pearl relic at (-244, 192)
  const sancY = sampleTerrainHeight(-244, 192);
  const sanctum = new THREE.Group();
  sanctum.position.set(-244, sancY, 192);
  const sDais = new THREE.Mesh(tileCylinderUVs(trackGeo(ctx, new THREE.CylinderGeometry(11.5, 13.4, 2.4, 10)), 2.5, 0.4), seaMarble);
  sDais.position.y = 0.4;
  sanctum.add(sDais);
  ctx.collision.addCylinder({
    id: 'sunken_sanctum_dais',
    x: -244,
    z: 192,
    radius: 12.2,
    minY: sancY - 1.2,
    maxY: sancY + 1.6,
    layer: CollisionLayer.WORLD_STATIC,
    walkableTop: true,
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const h = i % 2 === 0 ? 11.5 : 7.8;
    const cx = Math.cos(a) * 8.6;
    const cz = Math.sin(a) * 8.6;
    const col = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(0.75, 0.96, h, 8)), seaMarble);
    col.position.set(cx, 1.2 + h * 0.5, cz);
    sanctum.add(col);
    ctx.collision.addCylinder({
      id: `sunken_sanctum_col_${i}`,
      x: -244 + cx,
      z: 192 + cz,
      radius: 0.96,
      minY: sancY + 1.0,
      maxY: sancY + 1.2 + h,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
  const tridentOrb = new THREE.Mesh(trackGeo(ctx, new THREE.OctahedronGeometry(2.0, 0)), pearlGlow);
  tridentOrb.position.y = 7.2;
  sanctum.add(tridentOrb);
  ctx.bobItems.push({ obj: tridentOrb, baseY: 7.2, amp: 0.7, speed: 1.5, spin: 0.6, phase: 2.4 });
  detailGroup.add(sanctum);

  // Broken Drowned Aqueduct arches WITH full grounded sea-marble support piers down into seabed
  const archGeo = trackGeo(ctx, new THREE.TorusGeometry(7.5, 1.32, 7, 16, Math.PI));
  const aqPierGeo = trackGeo(ctx, new THREE.CylinderGeometry(1.42, 1.72, 10.5, 10));
  for (let i = 0; i < 5; i++) {
    const ax = -164 - i * 15;
    const arch = new THREE.Mesh(archGeo, seaMarble);
    arch.position.set(ax, -13.2, 260);
    detailGroup.add(arch);
    ctx.collision.addBox({
      id: `sunken_aqueduct_arch_${i}`,
      x: ax,
      z: 260,
      halfW: 7.2,
      halfD: 1.4,
      minY: -7.5,
      maxY: -4.4,
      layer: CollisionLayer.FLOOR_CEILING,
    });
  }
  for (let i = 0; i <= 5; i++) {
    const px = -156.5 - i * 15;
    const pier = new THREE.Mesh(aqPierGeo, seaMarble);
    pier.position.set(px, -18.2, 260);
    detailGroup.add(pier);
    ctx.collision.addCylinder({
      id: `sunken_aqueduct_pier_${i}`,
      x: px,
      z: 260,
      radius: 1.7,
      minY: -24.5,
      maxY: -12.8,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }

  // Diverse bioluminescent coral reefs (multi-fork staghorn + grooved brain corals) & dense seabed seagrass
  const rng = makeRng(7033);
  const coralColors = [0xd94e76, 0x26cfc0, 0xd98038, 0x6470d6, 0xd4b94e];
  const corals: InstanceTransform[] = [];
  const brainCorals: InstanceTransform[] = [];
  const seagrass: InstanceTransform[] = [];
  const sunkenDrums: InstanceTransform[] = [];
  for (let i = 0; i < 72; i++) {
    const a = rng() * Math.PI * 2;
    const r = 32 + rng() * 64;
    const cx = -192 + Math.cos(a) * r;
    const cz = 214 + Math.sin(a) * r;
    if (Math.hypot(cx + 192, cz - 248) < 16) continue;
    const cy = sampleTerrainHeight(cx, cz);
    if (cy > SEA_LEVEL - 5) continue;
    const h = 2.6 + rng() * 6.8;
    const tint = coralColors[i % coralColors.length];
    if (i % 3 === 0) {
      const brSc = 1.0 + rng() * 1.4;
      brainCorals.push({ x: cx, y: cy + brSc * 0.28, z: cz, sx: brSc, sy: brSc * 0.72, sz: brSc, ry: rng() * Math.PI * 2, tint });
    } else {
      corals.push({
        x: cx,
        y: cy + h * 0.36,
        z: cz,
        sx: 0.42 + rng() * 0.56,
        sy: h,
        sz: 0.42 + rng() * 0.56,
        rx: (rng() - 0.5) * 0.28,
        ry: rng() * Math.PI,
        rz: (rng() - 0.5) * 0.28,
        tint,
      });
      for (let f = 0; f < 3; f++) {
        corals.push({
          x: cx + (rng() - 0.5) * 1.5,
          y: cy + h * (0.34 + f * 0.14),
          z: cz + (rng() - 0.5) * 1.5,
          sx: 0.26 + rng() * 0.32,
          sy: h * (0.58 - f * 0.08),
          sz: 0.26 + rng() * 0.32,
          rx: (rng() - 0.5) * 0.75,
          ry: rng() * Math.PI,
          rz: (f % 2 === 0 ? 1 : -1) * (0.5 + rng() * 0.38),
          tint,
        });
      }
    }
  }
  for (let i = 0; i < 200; i++) {
    const a = rng() * Math.PI * 2;
    const r = 29 + rng() * 68;
    const sx = -192 + Math.cos(a) * r;
    const sz = 214 + Math.sin(a) * r;
    if (Math.hypot(sx + 192, sz - 248) < 12) continue;
    const sy = sampleTerrainHeight(sx, sz);
    if (sy > SEA_LEVEL - 4) continue;
    const gs = 0.95 + rng() * 1.3;
    seagrass.push({ x: sx, y: sy - 0.05, z: sz, sx: gs, sy: gs * 1.35, sz: gs, ry: rng() * Math.PI * 2, tint: i % 2 === 0 ? 0x1e8a74 : 0x2da68a });
  }
  for (let i = 0; i < 14; i++) {
    const sx = -168 - rng() * 64;
    const sz = 248 + rng() * 24;
    const sy = sampleTerrainHeight(sx, sz);
    sunkenDrums.push({ x: sx, y: sy + 0.55, z: sz, sx: 0.9, sy: 2.2, sz: 0.9, rx: Math.PI / 2, ry: rng() * Math.PI });
  }

  const coralMat = makeStandard(ctx, { color: 0xffffff, bumpMap: ctx.stoneBumpMap, bumpScale: 0.16, emissive: '#14444d', emissiveIntensity: 0.48, roughness: 0.64 });
  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.CylinderGeometry(0.14, 0.48, 1, 7)), coralMat, corals);
  createInstanced(ctx, detailGroup, createBrainCoralGeo(ctx, 1.0), coralMat, brainCorals);
  createInstanced(
    ctx,
    detailGroup,
    createGrassTuftGeo(ctx, 5, 1.05),
    makeStandard(ctx, { color: 0xffffff, vertexColors: true, roughness: 0.72, side: THREE.DoubleSide }),
    seagrass,
  );
  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.CylinderGeometry(0.8, 0.9, 1, 8)), seaMarble, sunkenDrums);

  const kelpGeo = trackGeo(ctx, new THREE.PlaneGeometry(1.15, 11.5, 1, 5));
  kelpGeo.translate(0, 5.75, 0);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + rng() * 0.2;
    const r = 30 + rng() * 42;
    const kx = -192 + Math.cos(a) * r;
    const kz = 214 + Math.sin(a) * r;
    const ky = sampleTerrainHeight(kx, kz);
    if (ky > SEA_LEVEL - 10) continue;
    const blade = new THREE.Mesh(kelpGeo, kelpMat);
    blade.position.set(kx, ky - 0.3, kz);
    blade.rotation.y = rng() * Math.PI;
    blade.scale.y = 0.7 + rng() * 0.65;
    detailGroup.add(blade);
    ctx.windItems.push({ obj: blade, baseRx: 0, baseRz: 0, amp: 0.14, speed: 1.15, phase: i * 0.8 });
  }

  // Barrel-lidded gilded treasure chests with dark iron trim bands grounded to seabed
  const chestBaseGeo = trackGeo(ctx, new THREE.BoxGeometry(2.5, 1.25, 1.7));
  const chestLidGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.85, 0.85, 2.5, 8, 1, false, 0, Math.PI));
  chestLidGeo.rotateZ(Math.PI / 2);
  const chestBandGeo = trackGeo(ctx, new THREE.BoxGeometry(0.24, 1.32, 1.78));
  for (let i = 0; i < 6; i++) {
    const cx = -226 + i * 3.6;
    const cz = 254 + (i % 2) * 3.4;
    const cy = sampleTerrainHeight(cx, cz);
    const ch = new THREE.Group();
    ch.position.set(cx, cy, cz);
    ch.rotation.y = i * 0.6;
    const body = new THREE.Mesh(chestBaseGeo, goldMat);
    body.position.y = 0.62;
    const lid = new THREE.Mesh(chestLidGeo, goldMat);
    lid.position.y = 1.24;
    const bL = new THREE.Mesh(chestBandGeo, ironBandMat);
    bL.position.set(-0.78, 0.64, 0);
    const bR = new THREE.Mesh(chestBandGeo, ironBandMat);
    bR.position.set(0.78, 0.64, 0);
    ch.add(body, lid, bL, bR);
    detailGroup.add(ch);
    ctx.collision.addBox({
      id: `sunken_chest_${i}`,
      x: cx,
      z: cz,
      halfW: 1.28,
      halfD: 0.88,
      minY: cy - 0.3,
      maxY: cy + 2.1,
      rotY: i * 0.6,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
}

// ============================================================================
// 8. THE SHADOW LANDS — Dark Ashlar Dreadspire Keep, Forked Twisted Deadwood,
//    Crooked Grounded Hollowwick Cottages, Gravestones & Fallen Warden Statue
// ============================================================================
export function buildShadowLands(ctx: WorldBuildContext): void {
  const heroGroup = new THREE.Group();
  const detailGroup = new THREE.Group();
  ctx.root.add(heroGroup);
  ctx.root.add(detailGroup);
  ctx.lodGroups.push({ group: detailGroup, x: -236, z: -208, maxDist: 440 });

  const darkStone = makePbrMat(ctx, ctx.wt.darkAshlar, {
    color: '#c2bccf',
    bumpScale: 0.28,
    roughness: 0.88,
    metalness: 0.14,
  });
  const slateRock = makePbrMat(ctx, ctx.wt.graniteRock, {
    color: '#6e6a7c',
    bumpScale: 0.28,
    roughness: 0.92,
  });
  const slateRoof = makePbrMat(ctx, ctx.wt.slateRoof, { color: '#7b8096', roughness: 0.8 });
  const deadBark = makePbrMat(ctx, ctx.wt.woodBark, { color: '#9c92a4', bumpScale: 0.28, roughness: 0.94 });
  const arcaneViolet = makeStandard(ctx, {
    color: '#b87cff',
    emissive: '#7f38ff',
    emissiveIntensity: 2.3,
    roughness: 0.2,
  });
  const ghostLantern = addNightGlowMat(ctx, '#6dffb8', 1.35, 2.8);

  // Ruined Gothic Dreadspire Keep at (-238, -212) with sunk plinth skirts & shattered wall stubs
  const keep = new THREE.Group();
  const keepY = sampleTerrainHeight(-238, -212);
  keep.position.set(-238, keepY, -212);
  const brokenTowerGeo = trackGeo(ctx, new THREE.CylinderGeometry(3.8, 5.2, 34, 8));
  const towerSkirtGeo = trackGeo(ctx, new THREE.CylinderGeometry(5.3, 6.7, 7.5, 8));
  const ledgeGeo = trackGeo(ctx, new THREE.TorusGeometry(4.1, 0.45, 5, 8));
  ledgeGeo.rotateX(Math.PI / 2);
  const spireTipGeo = trackGeo(ctx, new THREE.ConeGeometry(4.65, 17, 8));
  const wallStubGeo = trackGeo(ctx, new THREE.BoxGeometry(11.5, 9.2, 2.8));
  const heights = [1.25, 0.92, 1.08, 0.72, 1.15, 0.84];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const hs = heights[i];
    const tx = Math.cos(a) * 18.5;
    const tz = Math.sin(a) * 18.5;
    const skirt = new THREE.Mesh(towerSkirtGeo, darkStone);
    skirt.position.set(tx, -2.6, tz);
    const t = new THREE.Mesh(brokenTowerGeo, darkStone);
    t.position.set(tx, 16 * hs, tz);
    t.scale.y = hs;
    t.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.04;
    const ledge = new THREE.Mesh(ledgeGeo, darkStone);
    ledge.position.set(tx, 32.5 * hs, tz);
    keep.add(skirt, t, ledge);
    ctx.collision.addCylinder({
      id: `dreadspire_tower_${i}`,
      x: -238 + tx,
      z: -212 + tz,
      radius: 5.5,
      minY: keepY - 6.0,
      maxY: keepY + 33.0 * hs,
      layer: CollisionLayer.WORLD_STATIC,
    });
    if (i % 2 === 0) {
      const tip = new THREE.Mesh(spireTipGeo, slateRoof);
      tip.position.set(tx, 33 * hs + 8, tz);
      keep.add(tip);
    }
    if (i !== 0 && i !== 5) {
      const am = a + Math.PI / 6;
      const sx = Math.cos(am) * 17.8;
      const sz = Math.sin(am) * 17.8;
      const stub = new THREE.Mesh(wallStubGeo, darkStone);
      stub.position.set(sx, 3.6, sz);
      stub.rotation.y = -am + Math.PI / 2;
      keep.add(stub);
      ctx.collision.addBox({
        id: `dreadspire_wall_${i}`,
        x: -238 + sx,
        z: -212 + sz,
        halfW: 5.8,
        halfD: 1.45,
        minY: keepY - 2.0,
        maxY: keepY + 8.5,
        rotY: -am + Math.PI / 2,
        layer: CollisionLayer.WORLD_STATIC,
      });
    }
  }
  const riftGroup = new THREE.Group();
  riftGroup.position.y = 14.5;
  const rOuter = new THREE.Mesh(trackGeo(ctx, new THREE.TorusGeometry(6.8, 0.62, 8, 28)), arcaneViolet);
  const rInner = new THREE.Mesh(trackGeo(ctx, new THREE.TorusGeometry(4.2, 0.4, 8, 24)), ghostLantern);
  rInner.rotation.x = Math.PI / 3;
  riftGroup.add(rOuter, rInner);
  keep.add(riftGroup);
  ctx.shadowRift = riftGroup;
  heroGroup.add(keep);

  // Fallen Warden Statue — dramatic half-buried weathered monarch & shattered greatsword at (-208, -264)
  const statY = sampleTerrainHeight(-208, -264);
  const fallen = new THREE.Group();
  fallen.position.set(-208, statY, -264);
  fallen.rotation.set(0.28, 0.55, -0.34);
  const fShoulders = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(11.5, 7.2, 5.4)), darkStone);
  fShoulders.position.y = 2.6;
  const fHead = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(4.2, 5.4, 4.4)), darkStone);
  fHead.position.y = 8.4;
  const fCrown = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(2.8, 2.3, 2.1, 6, 1, true)), darkStone);
  fCrown.position.y = 11.4;
  const blade = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(1.4, 15.5, 0.42)), slateRoof);
  blade.position.set(8.2, 6.2, 3.2);
  blade.rotation.z = 0.22;
  const guard = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(5.2, 0.85, 0.9)), darkStone);
  guard.position.set(9.1, 11.8, 3.2);
  guard.rotation.z = 0.22;
  fallen.add(fShoulders, fHead, fCrown, blade, guard);
  heroGroup.add(fallen);
  ctx.collision.addBox({
    id: 'shadow_fallen_statue',
    x: -208,
    z: -264,
    halfW: 5.9,
    halfD: 2.9,
    minY: statY - 2.0,
    maxY: statY + 11.5,
    rotY: 0.55,
    layer: CollisionLayer.WORLD_STATIC,
  });

  // Enormous twisted deadwood trees, exposed root claws, crooked gravestones, withered grass & slate boulders
  const rng = makeRng(8044);
  const trunks: InstanceTransform[] = [];
  const limbs: InstanceTransform[] = [];
  const deadRoots: InstanceTransform[] = [];
  const rocks: InstanceTransform[] = [];
  const shadowWeeds: InstanceTransform[] = [];
  const gravestones: InstanceTransform[] = [];

  for (let i = 0; i < 64; i++) {
    const a = rng() * Math.PI * 2;
    const r = 28 + rng() * 108;
    const tx = -236 + Math.cos(a) * r;
    const tz = -208 + Math.sin(a) * r;
    if (Math.hypot(tx + 214, tz + 186) < 18) continue;
    const ty = sampleTerrainHeight(tx, tz);
    if (ty < 2.0) continue;
    const h = 12 + rng() * 24;
    const tsx = 0.9 + rng() * 1.1;
    trunks.push({
      x: tx,
      y: ty + h * 0.4,
      z: tz,
      sx: tsx,
      sy: h,
      sz: tsx,
      rx: (rng() - 0.5) * 0.22,
      ry: rng() * Math.PI,
      rz: (rng() - 0.5) * 0.22,
    });
    ctx.collision.addCylinder({
      id: `shadow_deadtree_${i}`,
      x: tx,
      z: tz,
      radius: tsx * 0.72,
      minY: ty - 1.0,
      maxY: ty + h * 0.85,
      layer: CollisionLayer.WORLD_STATIC,
    });
    for (let b = 0; b < 4; b++) {
      limbs.push({
        x: tx,
        y: ty + h * (0.56 + b * 0.1),
        z: tz,
        sx: 0.38 - b * 0.04,
        sy: h * (0.44 - b * 0.04),
        sz: 0.38 - b * 0.04,
        ry: (b / 4) * Math.PI * 2 + rng() * 0.6,
        rz: (b % 2 === 0 ? 1 : -1) * (0.68 + rng() * 0.32),
      });
    }
    if (i < 24) {
      const ra = rng() * Math.PI * 2;
      deadRoots.push({
        x: tx + Math.cos(ra) * 2.2,
        y: ty + 0.3,
        z: tz + Math.sin(ra) * 2.2,
        sx: 0.45,
        sy: 3.4,
        sz: 0.45,
        rx: Math.PI / 2 - 0.16,
        ry: -ra + Math.PI / 2,
      });
    }
    if (i < 54) {
      const sc = 0.8 + rng() * 2.4;
      const rkx = tx + (rng() - 0.5) * 6;
      const rkz = tz + (rng() - 0.5) * 6;
      const rky = sampleTerrainHeight(rkx, rkz);
      rocks.push({ x: rkx, y: rky + sc * 0.16, z: rkz, sx: sc * 1.3, sy: sc * 0.7, sz: sc, ry: rng() * Math.PI });
      if (sc > 0.95) {
        ctx.collision.addCylinder({
          id: `shadow_rock_${i}`,
          x: rkx,
          z: rkz,
          radius: sc * 0.94,
          minY: rky - 0.8,
          maxY: rky + sc * 0.85,
          layer: CollisionLayer.WORLD_STATIC,
        });
      }
    }
  }
  for (let i = 0; i < 210; i++) {
    const a = rng() * Math.PI * 2;
    const r = 12 + rng() * 108;
    const gx = -230 + Math.cos(a) * r;
    const gz = -205 + Math.sin(a) * r;
    const gy = sampleTerrainHeight(gx, gz);
    if (gy < 1.6) continue;
    const s = 0.72 + rng() * 0.88;
    shadowWeeds.push({
      x: gx,
      y: gy - 0.04,
      z: gz,
      sx: s,
      sy: s * 0.9,
      sz: s,
      ry: rng() * Math.PI * 2,
      tint: i % 3 === 0 ? 0x423b4f : 0x565446,
    });
  }
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2;
    const r = 14 + rng() * 44;
    const gx = -182 + Math.cos(a) * r;
    const gz = -166 + Math.sin(a) * r;
    if (Math.hypot(gx + 214, gz + 186) < 12) continue;
    const gy = sampleTerrainHeight(gx, gz);
    if (gy < 2.0) continue;
    const gsx = 0.75 + rng() * 0.3;
    const gsy = 1.15 + rng() * 0.5;
    const gry = rng() * Math.PI;
    gravestones.push({
      x: gx,
      y: gy + 0.52,
      z: gz,
      sx: gsx,
      sy: gsy,
      sz: 0.28,
      rx: (rng() - 0.5) * 0.25,
      ry: gry,
      rz: (rng() - 0.5) * 0.28,
    });
    ctx.collision.addBox({
      id: `shadow_grave_${i}`,
      x: gx,
      z: gz,
      halfW: gsx * 0.52,
      halfD: 0.22,
      minY: gy - 0.3,
      maxY: gy + gsy * 1.18,
      rotY: gry,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }

  createInstanced(ctx, heroGroup, createFlutedTrunkGeo(ctx, 0.26, 1.18, 0.52, 7), deadBark, trunks);
  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.CylinderGeometry(0.11, 0.52, 1, 5)), deadBark, limbs);
  createInstanced(ctx, detailGroup, createFlutedTrunkGeo(ctx, 0.35, 0.8, 0.2, 6), deadBark, deadRoots);
  createInstanced(ctx, detailGroup, createBoulderGeo(ctx, 1.0, 15.2), slateRock, rocks);
  createInstanced(ctx, detailGroup, trackGeo(ctx, new THREE.BoxGeometry(1, 1.3, 1)), darkStone, gravestones);
  createInstanced(
    ctx,
    detailGroup,
    createGrassTuftGeo(ctx, 5, 0.72),
    makeStandard(ctx, { color: 0xffffff, vertexColors: true, roughness: 0.94, side: THREE.DoubleSide }),
    shadowWeeds,
  );

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const ox = -276 + Math.cos(a) * 14;
    const oz = -254 + Math.sin(a) * 14;
    const oy = sampleTerrainHeight(ox, oz) + 8.5;
    const ob = new THREE.Mesh(trackGeo(ctx, new THREE.OctahedronGeometry(2.2, 0)), darkStone);
    ob.scale.set(0.8, 3.6, 0.8);
    ob.position.set(ox, oy, oz);
    detailGroup.add(ob);
    ctx.bobItems.push({ obj: ob, baseY: oy, amp: 1.5, speed: 0.95 + i * 0.12, spin: 0.35, phase: i });
  }

  // Hollowwick crooked abandoned cottages with deep stone foundation skirts & ghostly hearth windows
  const hutRoofGeo = createGableRoofGeo(ctx, 6.2, 4.4, 5.4);
  for (let i = 0; i < 6; i++) {
    const cx = -182 + (i % 3) * 13 - 13;
    const cz = -166 + Math.floor(i / 3) * 13 - 6;
    const cy = sampleTerrainHeight(cx, cz);
    const rotY = i * 0.7;
    const hut = new THREE.Group();
    hut.position.set(cx, cy, cz);
    hut.rotation.set((rng() - 0.5) * 0.06, rotY, (rng() - 0.5) * 0.08);
    const base = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(5.6, 2.8, 5.0)), darkStone);
    base.position.y = -0.9;
    const body = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(5.2, 3.9, 4.6)), darkStone);
    body.position.y = 2.0;
    const roof = new THREE.Mesh(hutRoofGeo, slateRoof);
    roof.position.y = 3.9;
    const win = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(0.95, 1.15, 0.2)), ghostLantern);
    win.position.set(0, 2.3, 2.32);
    const post = new THREE.Mesh(trackGeo(ctx, new THREE.CylinderGeometry(0.08, 0.1, 3.1, 5)), deadBark);
    post.position.set(2.5, 1.5, 2.2);
    const lamp = new THREE.Mesh(trackGeo(ctx, new THREE.SphereGeometry(0.32, 8, 8)), ghostLantern);
    lamp.position.set(2.5, 3.05, 2.2);
    hut.add(base, body, roof, win, post, lamp);
    detailGroup.add(hut);
    ctx.collision.addBox({
      id: `hollowwick_hut_${i}`,
      x: cx,
      z: cz,
      halfW: 2.8,
      halfD: 2.5,
      minY: cy - 2.2,
      maxY: cy + 6.4,
      rotY,
      layer: CollisionLayer.WORLD_STATIC,
    });
  }
}

// ============================================================================
// LIVING WILDLIFE — Swept-Wing Dragons, Soaring Sky Rocs, Sculpted Manta Rays
//                   & Grounded 4-Legged Animated Northern Frost Wolves
// ============================================================================
export function buildWildlife(ctx: WorldBuildContext): void {
  const dragonScale = makeStandard(ctx, { color: '#2b161a', roughness: 0.45, metalness: 0.25 });
  const dragonMembrane = makeStandard(ctx, {
    color: '#8f2516',
    emissive: '#4d0e06',
    emissiveIntensity: 0.5,
    roughness: 0.56,
    side: THREE.DoubleSide,
  });
  const dragonGlow = makeStandard(ctx, { color: '#ffae3b', emissive: '#ff6a1a', emissiveIntensity: 2.2 });

  // Swept scalloped bat-wing polygon for circling Mount Ignis dragons
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 2.4);
  wingShape.lineTo(6.2, 4.6);
  wingShape.lineTo(14.2, 2.2);
  wingShape.quadraticCurveTo(10.5, -0.4, 9.2, -3.2);
  wingShape.quadraticCurveTo(6.4, -1.2, 4.4, -3.6);
  wingShape.quadraticCurveTo(2.2, -1.5, 0, -2.8);
  wingShape.closePath();
  const dragonWingGeo = trackGeo(ctx, new THREE.ShapeGeometry(wingShape));
  dragonWingGeo.rotateX(-Math.PI / 2);

  for (let i = 0; i < 2; i++) {
    const root = new THREE.Group();
    const body = new THREE.Mesh(trackGeo(ctx, new THREE.CapsuleGeometry(1.5, 7.2, 6, 10)), dragonScale);
    body.rotation.x = Math.PI / 2;
    const neck = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(1.15, 5.4, 7)), dragonScale);
    neck.rotation.x = Math.PI / 2 - 0.22;
    neck.position.set(0, 0.9, 6.2);
    const snout = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(0.85, 3.0, 6)), dragonScale);
    snout.rotation.x = Math.PI / 2 + 0.08;
    snout.position.set(0, 1.4, 9.5);
    const chest = new THREE.Mesh(trackGeo(ctx, new THREE.SphereGeometry(1.3, 8, 8)), dragonGlow);
    chest.position.set(0, -0.35, 2.6);
    const tail = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(0.92, 11.4, 7)), dragonScale);
    tail.rotation.x = -Math.PI / 2;
    tail.position.set(0, 0.2, -9.4);

    const leftWing = new THREE.Group();
    const lwMesh = new THREE.Mesh(dragonWingGeo, dragonMembrane);
    lwMesh.scale.x = -1;
    leftWing.add(lwMesh);
    const rightWing = new THREE.Group();
    const rwMesh = new THREE.Mesh(dragonWingGeo, dragonMembrane);
    rightWing.add(rwMesh);

    root.add(body, neck, snout, chest, tail, leftWing, rightWing);
    root.scale.setScalar(i === 0 ? 1.35 : 1.05);
    ctx.root.add(root);
    ctx.dragons.push({
      root,
      leftWing,
      rightWing,
      tail,
      centerX: 238,
      centerZ: -216,
      radius: 54 + i * 28,
      baseY: 112 + i * 18,
      speed: 0.34 - i * 0.08,
      phase: i * Math.PI,
    });
  }

  // Tapered soaring sky rocs
  const birdMat = makeStandard(ctx, { color: '#eae3d6', roughness: 0.68, side: THREE.DoubleSide });
  const bWingShape = new THREE.Shape();
  bWingShape.moveTo(0, 0.65);
  bWingShape.lineTo(2.4, 1.05);
  bWingShape.lineTo(4.9, 0.15);
  bWingShape.lineTo(3.2, -0.65);
  bWingShape.lineTo(0, -0.55);
  bWingShape.closePath();
  const bWingGeo = trackGeo(ctx, new THREE.ShapeGeometry(bWingShape));
  bWingGeo.rotateX(-Math.PI / 2);
  const birdBodyGeo = trackGeo(ctx, new THREE.ConeGeometry(0.38, 2.8, 6));
  birdBodyGeo.rotateX(Math.PI / 2);

  for (let i = 0; i < 10; i++) {
    const root = new THREE.Group();
    const body = new THREE.Mesh(birdBodyGeo, birdMat);
    const leftWing = new THREE.Mesh(bWingGeo, birdMat);
    leftWing.scale.x = -1;
    const rightWing = new THREE.Mesh(bWingGeo, birdMat);
    root.add(body, leftWing, rightWing);
    ctx.root.add(root);
    const overEldoria = i < 4;
    ctx.birds.push({
      root,
      leftWing,
      rightWing,
      centerX: overEldoria ? 8 : 192,
      centerZ: overEldoria ? -10 : -4,
      radius: overEldoria ? 44 + i * 14 : 42 + i * 11,
      baseY: overEldoria ? 66 + i * 7 : 96 + (i % 4) * 11,
      speed: 0.28 + (i % 3) * 0.09,
      phase: i * 1.15,
    });
  }

  // Curved diamond-wing underwater manta rays with whip tails
  const mantaMat = makeStandard(ctx, {
    color: '#2dd9e8',
    emissive: '#148ea6',
    emissiveIntensity: 0.95,
    roughness: 0.32,
    side: THREE.DoubleSide,
  });
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 1.35);
  finShape.quadraticCurveTo(1.8, 1.05, 3.6, -0.1);
  finShape.quadraticCurveTo(1.7, -0.85, 0, -1.4);
  finShape.closePath();
  const finGeo = trackGeo(ctx, new THREE.ShapeGeometry(finShape));
  finGeo.rotateX(-Math.PI / 2);
  const whipGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.03, 0.09, 3.6, 5));
  whipGeo.rotateX(Math.PI / 2);

  for (let i = 0; i < 8; i++) {
    const root = new THREE.Group();
    const leftFin = new THREE.Mesh(finGeo, mantaMat);
    leftFin.scale.x = -1;
    const rightFin = new THREE.Mesh(finGeo, mantaMat);
    const whip = new THREE.Mesh(whipGeo, mantaMat);
    whip.position.z = -2.9;
    root.add(leftFin, rightFin, whip);
    ctx.root.add(root);
    ctx.mantas.push({
      root,
      leftFin,
      rightFin,
      centerX: -192,
      centerZ: 214,
      radius: 26 + (i % 4) * 14,
      baseY: -12 + (i % 3) * 3.4,
      speed: 0.32 + (i % 3) * 0.08,
      phase: i * 0.9,
    });
  }

  // Grounded 4-legged animated Giant Frost Wolves patrolling Mirrorfrost Lake
  const furMat = makeStandard(ctx, { color: '#d6e1eb', roughness: 0.88 });
  const ruffMat = makeStandard(ctx, { color: '#eef4fa', roughness: 0.9 });
  const legGeo = trackGeo(ctx, new THREE.CylinderGeometry(0.14, 0.1, 1.08, 6));
  legGeo.translate(0, -0.54, 0);
  const earGeo = trackGeo(ctx, new THREE.ConeGeometry(0.14, 0.36, 4));
  for (let i = 0; i < 5; i++) {
    const root = new THREE.Group();
    const torso = new THREE.Mesh(trackGeo(ctx, new THREE.CapsuleGeometry(0.48, 1.45, 5, 8)), furMat);
    torso.rotation.x = Math.PI / 2;
    torso.position.y = 1.18;
    const ruff = new THREE.Mesh(trackGeo(ctx, new THREE.SphereGeometry(0.58, 8, 8)), ruffMat);
    ruff.position.set(0, 1.32, 0.72);
    const skull = new THREE.Mesh(trackGeo(ctx, new THREE.BoxGeometry(0.56, 0.5, 0.68)), furMat);
    skull.position.set(0, 1.56, 1.32);
    const snout = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(0.24, 0.68, 5)), ruffMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 1.48, 1.9);
    const earL = new THREE.Mesh(earGeo, furMat);
    earL.position.set(-0.2, 1.95, 1.18);
    const earR = new THREE.Mesh(earGeo, furMat);
    earR.position.set(0.2, 1.95, 1.18);
    const tail = new THREE.Mesh(trackGeo(ctx, new THREE.ConeGeometry(0.22, 1.35, 6)), ruffMat);
    tail.rotation.x = -Math.PI * 0.68;
    tail.position.set(0, 1.08, -1.42);

    const legFL = new THREE.Mesh(legGeo, furMat);
    legFL.position.set(-0.34, 1.02, 0.68);
    const legFR = new THREE.Mesh(legGeo, furMat);
    legFR.position.set(0.34, 1.02, 0.68);
    const legBL = new THREE.Mesh(legGeo, furMat);
    legBL.position.set(-0.34, 1.02, -0.68);
    const legBR = new THREE.Mesh(legGeo, furMat);
    legBR.position.set(0.34, 1.02, -0.68);

    root.add(torso, ruff, skull, snout, earL, earR, tail, legFL, legFR, legBL, legBR);
    ctx.root.add(root);
    ctx.wolves.push({
      root,
      legs: [legFL, legFR, legBL, legBR],
      centerX: -48 + (i % 2) * 36,
      centerZ: -214,
      radius: 14 + i * 4.5,
      speed: 0.42 + i * 0.05,
      phase: i * 1.4,
    });
  }
}
