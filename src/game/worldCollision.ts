import * as THREE from 'three';
import {
  getWalkableSurfaceHeight,
  sampleTerrainHeight,
  SEA_LEVEL,
  WALKABLE_PLATFORMS,
  WORLD_PLAY_RADIUS,
} from './worldData';

export enum CollisionLayer {
  NONE = 0,
  WORLD_STATIC = 1 << 0,
  DOOR = 1 << 1,
  FLOOR_CEILING = 1 << 2,
  PLAYER = 1 << 3,
  ENEMY = 1 << 4,
  NPC = 1 << 5,
}

export const SOLID_ACTOR_MASK =
  CollisionLayer.WORLD_STATIC | CollisionLayer.DOOR | CollisionLayer.FLOOR_CEILING;

export const PLAYER_COLLIDER_SPEC = {
  radius: 0.44,
  height: 1.9,
  stepHeight: 0.62,
} as const;

export type ColliderKind =
  | 'wall'
  | 'building'
  | 'tower'
  | 'door'
  | 'tree'
  | 'rock'
  | 'pillar'
  | 'fence'
  | 'bridge'
  | 'stairs'
  | 'floor'
  | 'ceiling'
  | 'prop';

export interface BoxCollider {
  shape: 'box';
  id: number;
  tag?: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  minY: number;
  maxY: number;
  rotY: number;
  layer: CollisionLayer;
  kind: ColliderKind;
  walkableTop: boolean;
  /** Optional linear slope along local +Z axis for stairs/ramps: surfaceY = slopeBaseY + lz * slopeZ */
  slopeZ: number;
  slopeBaseY: number;
  blocksCamera: boolean;
  enabled: boolean;
  doorId?: string;
}

export interface CylinderCollider {
  shape: 'cylinder';
  id: number;
  tag?: string;
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
  layer: CollisionLayer;
  kind: ColliderKind;
  walkableTop: boolean;
  blocksCamera: boolean;
  enabled: boolean;
  doorId?: string;
}

export type WorldCollider = BoxCollider | CylinderCollider;

export interface AddBoxOptions {
  id?: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  minY: number;
  maxY: number;
  rotY?: number;
  layer?: CollisionLayer;
  kind?: ColliderKind;
  walkableTop?: boolean;
  slopeZ?: number;
  slopeBaseY?: number;
  blocksCamera?: boolean;
  enabled?: boolean;
  doorId?: string;
}

export interface AddCylinderOptions {
  id?: string;
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
  layer?: CollisionLayer;
  kind?: ColliderKind;
  walkableTop?: boolean;
  blocksCamera?: boolean;
  enabled?: boolean;
  doorId?: string;
}

export interface InteractiveDoorDef {
  id: string;
  label: string;
  sublabel: string;
  kind: 'hinged' | 'double_hinged' | 'portcullis';
  interactX: number;
  interactY: number;
  interactZ: number;
  interactRadius: number;
  accentHex: string;
  isOpen: boolean;
  openProgress: number; // 0 = closed, 1 = open
  speed: number;
  // Primary leaf / gate
  mesh: THREE.Object3D;
  pivotX: number;
  pivotY: number;
  pivotZ: number;
  baseRotY: number;
  closedAngle: number;
  openAngle: number;
  closedY: number;
  openY: number;
  leafWidth: number;
  leafHalfThick: number;
  leafSignX: number; // +1 if leaf extends +X from pivot in local space, -1 if -X
  colliderId: number;
  // Optional second leaf for double_hinged
  meshB?: THREE.Object3D;
  pivotBX?: number;
  pivotBZ?: number;
  closedAngleB?: number;
  openAngleB?: number;
  leafSignXB?: number;
  colliderIdB?: number;
}

export interface ResolveActorMoveInput {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  dt: number;
  radius: number;
  height: number;
  stepHeight: number;
  grounded: boolean;
  soaring: boolean;
  isSwimming: boolean;
  layerMask?: number;
  maxArenaRadius?: number;
  skipTerrainSteepBlock?: boolean;
}

export interface ResolveActorMoveResult {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
  groundY: number;
  hitWall: boolean;
  hitCeiling: boolean;
  hitNormalX: number;
  hitNormalZ: number;
  steepBlocked: boolean;
}

const CELL_SIZE = 16;
const MAX_WALKABLE_TERRAIN_SLOPE = 1.12; // ~48 deg; allows all hills/dunes/roads, blocks vertical mountain cliffs

function hashCell(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export class WorldCollisionSystem {
  private readonly colliders: WorldCollider[] = [];
  private readonly grid = new Map<string, number[]>();
  private readonly cellBounds = new Map<number, { minCx: number; maxCx: number; minCz: number; maxCz: number }>();
  private readonly doors = new Map<string, InteractiveDoorDef>();
  private readonly queryStamp: number[] = [];
  private currentStamp = 1;
  private readonly candidateBuffer: WorldCollider[] = [];

  clear(): void {
    this.colliders.length = 0;
    this.grid.clear();
    this.cellBounds.clear();
    this.doors.clear();
    this.queryStamp.length = 0;
    this.currentStamp = 1;
  }

  getAllColliders(): readonly WorldCollider[] {
    return this.colliders;
  }

  getDoors(): IterableIterator<InteractiveDoorDef> {
    return this.doors.values();
  }

  getDoor(id: string): InteractiveDoorDef | undefined {
    return this.doors.get(id);
  }

  addBox(opts: AddBoxOptions): number {
    const id = this.colliders.length;
    const minY = Math.min(opts.minY, opts.maxY);
    const maxY = Math.max(opts.minY, opts.maxY);
    const col: BoxCollider = {
      shape: 'box',
      id,
      tag: opts.id,
      x: opts.x,
      z: opts.z,
      halfW: Math.max(0.04, opts.halfW),
      halfD: Math.max(0.04, opts.halfD),
      minY,
      maxY,
      rotY: opts.rotY ?? 0,
      layer: opts.layer ?? CollisionLayer.WORLD_STATIC,
      kind: opts.kind ?? 'wall',
      walkableTop: opts.walkableTop ?? false,
      slopeZ: opts.slopeZ ?? 0,
      slopeBaseY: opts.slopeBaseY ?? maxY,
      blocksCamera: opts.blocksCamera ?? true,
      enabled: opts.enabled ?? true,
      doorId: opts.doorId,
    };
    this.colliders.push(col);
    this.queryStamp.push(0);
    this.insertIntoGrid(col);
    return id;
  }

  addCylinder(opts: AddCylinderOptions): number {
    const id = this.colliders.length;
    const minY = Math.min(opts.minY, opts.maxY);
    const maxY = Math.max(opts.minY, opts.maxY);
    const col: CylinderCollider = {
      shape: 'cylinder',
      id,
      tag: opts.id,
      x: opts.x,
      z: opts.z,
      radius: Math.max(0.05, opts.radius),
      minY,
      maxY,
      layer: opts.layer ?? CollisionLayer.WORLD_STATIC,
      kind: opts.kind ?? 'pillar',
      walkableTop: opts.walkableTop ?? false,
      blocksCamera: opts.blocksCamera ?? true,
      enabled: opts.enabled ?? true,
      doorId: opts.doorId,
    };
    this.colliders.push(col);
    this.queryStamp.push(0);
    this.insertIntoGrid(col);
    return id;
  }

  getNearbyDebugColliders(x: number, z: number, radius = 46): WorldCollider[] {
    return this.queryNearby(x - radius, x + radius, z - radius, z + radius, SOLID_ACTOR_MASK).slice();
  }

  private getColliderAabbXZ(c: WorldCollider): { minX: number; maxX: number; minZ: number; maxZ: number } {
    if (c.shape === 'cylinder') {
      return {
        minX: c.x - c.radius,
        maxX: c.x + c.radius,
        minZ: c.z - c.radius,
        maxZ: c.z + c.radius,
      };
    }
    const cos = Math.abs(Math.cos(c.rotY));
    const sin = Math.abs(Math.sin(c.rotY));
    const ex = c.halfW * cos + c.halfD * sin;
    const ez = c.halfW * sin + c.halfD * cos;
    return {
      minX: c.x - ex,
      maxX: c.x + ex,
      minZ: c.z - ez,
      maxZ: c.z + ez,
    };
  }

  private insertIntoGrid(c: WorldCollider): void {
    const { minX, maxX, minZ, maxZ } = this.getColliderAabbXZ(c);
    const minCx = Math.floor(minX / CELL_SIZE);
    const maxCx = Math.floor(maxX / CELL_SIZE);
    const minCz = Math.floor(minZ / CELL_SIZE);
    const maxCz = Math.floor(maxZ / CELL_SIZE);
    this.cellBounds.set(c.id, { minCx, maxCx, minCz, maxCz });

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = hashCell(cx, cz);
        let bucket = this.grid.get(key);
        if (!bucket) {
          bucket = [];
          this.grid.set(key, bucket);
        }
        bucket.push(c.id);
      }
    }
  }

  private updateColliderGridPosition(c: WorldCollider): void {
    const oldBounds = this.cellBounds.get(c.id);
    if (oldBounds) {
      for (let cx = oldBounds.minCx; cx <= oldBounds.maxCx; cx++) {
        for (let cz = oldBounds.minCz; cz <= oldBounds.maxCz; cz++) {
          const bucket = this.grid.get(hashCell(cx, cz));
          if (bucket) {
            const idx = bucket.indexOf(c.id);
            if (idx !== -1) bucket.splice(idx, 1);
          }
        }
      }
    }
    this.insertIntoGrid(c);
  }

  registerDoor(def: InteractiveDoorDef): void {
    this.doors.set(def.id, def);
    this.syncDoorTransform(def);
  }

  toggleDoor(id: string): boolean {
    const door = this.doors.get(id);
    if (!door) return false;
    door.isOpen = !door.isOpen;
    return door.isOpen;
  }

  setDoorOpen(id: string, open: boolean, immediate = false): boolean {
    const door = this.doors.get(id);
    if (!door) return false;
    door.isOpen = open;
    if (immediate) {
      door.openProgress = open ? 1 : 0;
      this.syncDoorTransform(door);
    }
    return true;
  }

  updateDoors(dt: number): void {
    for (const door of this.doors.values()) {
      const target = door.isOpen ? 1 : 0;
      if (Math.abs(door.openProgress - target) < 0.0005) {
        if (door.openProgress !== target) {
          door.openProgress = target;
          this.syncDoorTransform(door);
        }
        continue;
      }
      const step = Math.min(1, dt * door.speed);
      door.openProgress =
        door.openProgress < target
          ? Math.min(target, door.openProgress + step)
          : Math.max(target, door.openProgress - step);
      this.syncDoorTransform(door);
    }
  }

  private syncDoorTransform(door: InteractiveDoorDef): void {
    const t = door.openProgress;
    const smoothT = t * t * (3 - 2 * t);

    if (door.kind === 'portcullis') {
      const y = door.closedY + (door.openY - door.closedY) * smoothT;
      door.mesh.position.y = y;
      const c = this.colliders[door.colliderId];
      if (c && c.shape === 'box') {
        const halfH = (c.maxY - c.minY) * 0.5;
        c.minY = y - halfH;
        c.maxY = y + halfH;
      }
      return;
    }

    const angle = door.closedAngle + (door.openAngle - door.closedAngle) * smoothT;
    const worldRot = door.baseRotY + angle;
    door.mesh.rotation.y = worldRot;
    const cA = this.colliders[door.colliderId];
    if (cA && cA.shape === 'box') {
      const halfSpan = door.leafWidth * 0.5 * door.leafSignX;
      cA.x = door.pivotX + Math.cos(worldRot) * halfSpan;
      cA.z = door.pivotZ - Math.sin(worldRot) * halfSpan;
      cA.rotY = worldRot;
      this.updateColliderGridPosition(cA);
    }

    if (
      door.kind === 'double_hinged' &&
      door.meshB &&
      door.colliderIdB !== undefined &&
      door.pivotBX !== undefined &&
      door.pivotBZ !== undefined &&
      door.closedAngleB !== undefined &&
      door.openAngleB !== undefined
    ) {
      const angleB = door.closedAngleB + (door.openAngleB - door.closedAngleB) * smoothT;
      const worldRotB = door.baseRotY + angleB;
      door.meshB.rotation.y = worldRotB;
      const cB = this.colliders[door.colliderIdB];
      if (cB && cB.shape === 'box') {
        const signB = door.leafSignXB ?? -1;
        const halfSpanB = door.leafWidth * 0.5 * signB;
        cB.x = door.pivotBX + Math.cos(worldRotB) * halfSpanB;
        cB.z = door.pivotBZ - Math.sin(worldRotB) * halfSpanB;
        cB.rotY = worldRotB;
        this.updateColliderGridPosition(cB);
      }
    }
  }

  getNearestDoor(x: number, y: number, z: number): InteractiveDoorDef | null {
    let best: InteractiveDoorDef | null = null;
    let bestDist = Infinity;
    for (const door of this.doors.values()) {
      const d = Math.hypot(x - door.interactX, z - door.interactZ);
      if (d <= door.interactRadius && Math.abs(y - door.interactY) < 4.5 && d < bestDist) {
        best = door;
        bestDist = d;
      }
    }
    return best;
  }

  private queryNearby(minX: number, maxX: number, minZ: number, maxZ: number, layerMask: number): WorldCollider[] {
    const stamp = ++this.currentStamp;
    const out = this.candidateBuffer;
    out.length = 0;

    const minCx = Math.floor(minX / CELL_SIZE);
    const maxCx = Math.floor(maxX / CELL_SIZE);
    const minCz = Math.floor(minZ / CELL_SIZE);
    const maxCz = Math.floor(maxZ / CELL_SIZE);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.grid.get(hashCell(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const id = bucket[i];
          if (this.queryStamp[id] === stamp) continue;
          this.queryStamp[id] = stamp;
          const col = this.colliders[id];
          if (col && col.enabled && (col.layer & layerMask) !== 0) {
            out.push(col);
          }
        }
      }
    }
    return out;
  }

  private getBoxTopAt(c: BoxCollider, lx: number, lz: number): number {
    if (c.slopeZ !== 0) {
      const y = c.slopeBaseY + lz * c.slopeZ;
      return Math.max(c.minY, Math.min(c.maxY, y));
    }
    return c.maxY;
  }

  private isOnElevatedWorldPlatform(x: number, z: number, actorY: number): boolean {
    for (let i = 0; i < WALKABLE_PLATFORMS.length; i++) {
      const p = WALKABLE_PLATFORMS[i];
      if (p.shape === 'circle' && p.radius !== undefined) {
        if (Math.hypot(x - p.x, z - p.z) <= p.radius + 0.5 && Math.abs(actorY - p.y) < 3.5) {
          return true;
        }
      } else if (p.shape === 'rect' && p.halfW !== undefined && p.halfD !== undefined) {
        const dx = x - p.x;
        const dz = z - p.z;
        const rot = p.rotY ?? 0;
        const cos = Math.cos(rot);
        const sin = Math.sin(rot);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) <= p.halfW + 0.5 && Math.abs(lz) <= p.halfD + 0.5 && actorY >= p.y - 3.5) {
          return true;
        }
      }
    }
    return false;
  }

  getSurfaceHeightAt(
    x: number,
    z: number,
    refY: number,
    radius: number = PLAYER_COLLIDER_SPEC.radius,
    stepHeight: number = PLAYER_COLLIDER_SPEC.stepHeight,
    layerMask: number = SOLID_ACTOR_MASK,
  ): { groundY: number; onColliderSurface: boolean } {
    let best = getWalkableSurfaceHeight(x, z, refY);
    let onColliderSurface = this.isOnElevatedWorldPlatform(x, z, refY);

    const footprintR = radius * 0.72;
    const nearby = this.queryNearby(x - radius - 1, x + radius + 1, z - radius - 1, z + radius + 1, layerMask);
    for (let i = 0; i < nearby.length; i++) {
      const c = nearby[i];
      if (!c.walkableTop) continue;
      if (c.shape === 'cylinder') {
        const d = Math.hypot(x - c.x, z - c.z);
        if (d <= c.radius + footprintR && refY + stepHeight >= c.maxY && c.maxY > best) {
          best = c.maxY;
          onColliderSurface = true;
        }
      } else {
        const dx = x - c.x;
        const dz = z - c.z;
        const cos = Math.cos(c.rotY);
        const sin = Math.sin(c.rotY);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) <= c.halfW + footprintR && Math.abs(lz) <= c.halfD + footprintR) {
          const topY = this.getBoxTopAt(c, lx, lz);
          if (refY + stepHeight >= topY && topY > best) {
            best = topY;
            onColliderSurface = true;
          }
        }
      }
    }
    return { groundY: best, onColliderSurface };
  }

  getCeilingHeightAt(
    x: number,
    z: number,
    footY: number,
    height: number,
    radius: number = PLAYER_COLLIDER_SPEC.radius,
    layerMask: number = SOLID_ACTOR_MASK,
  ): number {
    let lowestCeiling = Infinity;
    const checkR = radius * 0.85;
    const nearby = this.queryNearby(x - checkR - 1, x + checkR + 1, z - checkR - 1, z + checkR + 1, layerMask);
    for (let i = 0; i < nearby.length; i++) {
      const c = nearby[i];
      // Must start above current foot level (otherwise it's a wall/floor)
      if (c.minY < footY + 0.55) continue;
      if (c.minY > footY + height + 2.5) continue;

      if (c.shape === 'cylinder') {
        if (Math.hypot(x - c.x, z - c.z) < c.radius + checkR) {
          if (c.minY < lowestCeiling) lowestCeiling = c.minY;
        }
      } else {
        const dx = x - c.x;
        const dz = z - c.z;
        const cos = Math.cos(c.rotY);
        const sin = Math.sin(c.rotY);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        const cx = Math.max(-c.halfW, Math.min(c.halfW, lx));
        const cz = Math.max(-c.halfD, Math.min(c.halfD, lz));
        if (Math.hypot(lx - cx, lz - cz) < checkR) {
          if (c.minY < lowestCeiling) lowestCeiling = c.minY;
        }
      }
    }
    return lowestCeiling;
  }

  private resolveHorizontalPushOut(
    x: number,
    y: number,
    z: number,
    radius: number,
    height: number,
    stepHeight: number,
    nearby: WorldCollider[],
  ): { x: number; z: number; hitWall: boolean; nx: number; nz: number } {
    let curX = x;
    let curZ = z;
    let hitWall = false;
    let lastNx = 0;
    let lastNz = 0;

    for (let pass = 0; pass < 3; pass++) {
      let movedInPass = false;

      for (let i = 0; i < nearby.length; i++) {
        const c = nearby[i];
        // Ignore colliders completely above head or below feet
        if (c.minY >= y + height - 0.08) continue;
        if (c.maxY <= y + 0.04) continue;

        if (c.shape === 'cylinder') {
          if (c.walkableTop && c.maxY <= y + stepHeight) {
            continue;
          }
          const dx = curX - c.x;
          const dz = curZ - c.z;
          const dist = Math.hypot(dx, dz);
          const minSep = radius + c.radius;
          if (dist < minSep) {
            const nx = dist > 1e-5 ? dx / dist : 1;
            const nz = dist > 1e-5 ? dz / dist : 0;
            const push = minSep - dist + 0.001;
            curX += nx * push;
            curZ += nz * push;
            hitWall = true;
            lastNx = nx;
            lastNz = nz;
            movedInPass = true;
          }
          continue;
        }

        // Oriented Bounding Box (OBB)
        const dx = curX - c.x;
        const dz = curZ - c.z;
        const cos = Math.cos(c.rotY);
        const sin = Math.sin(c.rotY);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;

        if (c.walkableTop) {
          const localTop = this.getBoxTopAt(c, lx, lz);
          if (localTop <= y + stepHeight) {
            continue;
          }
        }

        const cx = Math.max(-c.halfW, Math.min(c.halfW, lx));
        const cz = Math.max(-c.halfD, Math.min(c.halfD, lz));
        const dlx = lx - cx;
        const dlz = lz - cz;
        const dist = Math.hypot(dlx, dlz);

        if (dist >= radius) continue;

        let lnx = 0;
        let lnz = 0;
        let push = 0;
        if (dist > 1e-5) {
          lnx = dlx / dist;
          lnz = dlz / dist;
          push = radius - dist + 0.001;
        } else {
          // Center is inside box: push out toward nearest perimeter face
          const penX = c.halfW - Math.abs(lx);
          const penZ = c.halfD - Math.abs(lz);
          if (penX < penZ) {
            lnx = lx >= 0 ? 1 : -1;
            push = penX + radius + 0.001;
          } else {
            lnz = lz >= 0 ? 1 : -1;
            push = penZ + radius + 0.001;
          }
        }

        // Local normal -> world normal
        const wnx = lnx * cos + lnz * sin;
        const wnz = -lnx * sin + lnz * cos;
        curX += wnx * push;
        curZ += wnz * push;
        hitWall = true;
        lastNx = wnx;
        lastNz = wnz;
        movedInPass = true;
      }

      if (!movedInPass) break;
    }

    return { x: curX, z: curZ, hitWall, nx: lastNx, nz: lastNz };
  }

  resolveActorMove(opts: ResolveActorMoveInput): ResolveActorMoveResult {
    const mask = opts.layerMask ?? SOLID_ACTOR_MASK;
    const radius = opts.radius;
    const height = opts.height;
    const stepHeight = opts.stepHeight;
    const maxArena = opts.maxArenaRadius ?? WORLD_PLAY_RADIUS;

    let curX = opts.x;
    let curY = opts.y;
    let curZ = opts.z;
    let vx = opts.vx;
    let vy = opts.vy;
    let vz = opts.vz;

    const totalDx = vx * opts.dt;
    const totalDy = vy * opts.dt;
    const totalDz = vz * opts.dt;
    const horizDist = Math.hypot(totalDx, totalDz);

    // Continuous swept sub-stepping prevents tunneling during dashes/lunges
    const steps = Math.max(
      1,
      Math.min(16, Math.ceil(Math.max(horizDist / Math.max(0.16, radius * 0.44), Math.abs(totalDy) / 0.5))),
    );
    const stepDx = totalDx / steps;
    const stepDy = totalDy / steps;
    const stepDz = totalDz / steps;

    // Query generous bounding region covering the entire swept path
    const minQx = Math.min(curX, curX + totalDx) - radius - 1.5;
    const maxQx = Math.max(curX, curX + totalDx) + radius + 1.5;
    const minQz = Math.min(curZ, curZ + totalDz) - radius - 1.5;
    const maxQz = Math.max(curZ, curZ + totalDz) + radius + 1.5;
    const nearby = this.queryNearby(minQx, maxQx, minQz, maxQz, mask);

    let hitWall = false;
    let hitCeiling = false;
    let steepBlocked = false;
    let hitNormalX = 0;
    let hitNormalZ = 0;

    for (let s = 0; s < steps; s++) {
      const prevStepX = curX;
      const prevStepY = curY;
      const prevStepZ = curZ;

      curX += stepDx;
      curZ += stepDz;

      // 1. Horizontal push-out against solid buildings, walls, doors, rocks, tree trunks, bridge parapets
      const pushRes = this.resolveHorizontalPushOut(curX, curY, curZ, radius, height, stepHeight, nearby);
      curX = pushRes.x;
      curZ = pushRes.z;
      if (pushRes.hitWall) {
        hitWall = true;
        hitNormalX = pushRes.nx;
        hitNormalZ = pushRes.nz;
        // Slide horizontal velocity along wall tangent
        const vDotN = vx * pushRes.nx + vz * pushRes.nz;
        if (vDotN < 0) {
          vx -= vDotN * pushRes.nx;
          vz -= vDotN * pushRes.nz;
        }
      }

      // 2. Steep cliff/mountain slope blocking (grounded/walking on natural terrain, not soaring/swimming/bridges)
      if (!opts.skipTerrainSteepBlock && !opts.soaring && !opts.isSwimming) {
        const prevSurf = this.getSurfaceHeightAt(prevStepX, prevStepZ, prevStepY, radius, stepHeight, mask);
        if (!prevSurf.onColliderSurface) {
          const prevTerrH = sampleTerrainHeight(prevStepX, prevStepZ);
          const nextTerrH = sampleTerrainHeight(curX, curZ);
          const stepMoveLen = Math.hypot(curX - prevStepX, curZ - prevStepZ);
          if (
            stepMoveLen > 0.002 &&
            prevStepY <= prevTerrH + 0.55 &&
            nextTerrH - prevTerrH > stepMoveLen * MAX_WALKABLE_TERRAIN_SLOPE + 0.06
          ) {
            const eps = 0.65;
            const gx = (sampleTerrainHeight(curX + eps, curZ) - sampleTerrainHeight(curX - eps, curZ)) / (2 * eps);
            const gz = (sampleTerrainHeight(curX, curZ + eps) - sampleTerrainHeight(curX, curZ - eps)) / (2 * eps);
            const gLen = Math.hypot(gx, gz);
            if (gLen > MAX_WALKABLE_TERRAIN_SLOPE) {
              // Slope normal points downhill (-gx, -gz)
              const snx = -gx / gLen;
              const snz = -gz / gLen;
              // Allow only downhill/contour tangent displacement from prevStep
              const moveX = curX - prevStepX;
              const moveZ = curZ - prevStepZ;
              const mDot = moveX * snx + moveZ * snz;
              if (mDot < 0) {
                curX = prevStepX + (moveX - mDot * snx);
                curZ = prevStepZ + (moveZ - mDot * snz);
                // Re-verify push-out in case contour slide touches a wall
                const rePush = this.resolveHorizontalPushOut(curX, curY, curZ, radius, height, stepHeight, nearby);
                curX = rePush.x;
                curZ = rePush.z;
                const vDot = vx * snx + vz * snz;
                if (vDot < 0) {
                  vx -= vDot * snx;
                  vz -= vDot * snz;
                }
                steepBlocked = true;
                hitWall = true;
                hitNormalX = snx;
                hitNormalZ = snz;
              }
            }
          }
        }
      }

      // 3. Arena boundary clamp
      const rDist = Math.hypot(curX, curZ);
      if (rDist > maxArena) {
        const bnx = -curX / rDist;
        const bnz = -curZ / rDist;
        curX = (curX / rDist) * maxArena;
        curZ = (curZ / rDist) * maxArena;
        const vDot = vx * bnx + vz * bnz;
        if (vDot < 0) {
          vx -= vDot * bnx;
          vz -= vDot * bnz;
        }
        hitWall = true;
        hitNormalX = bnx;
        hitNormalZ = bnz;
      }

      // 4. Vertical integration & ceiling collision check
      curY += stepDy;
      const ceilingY = this.getCeilingHeightAt(curX, curZ, prevStepY, height, radius, mask);
      if (curY + height > ceilingY) {
        curY = ceilingY - height;
        if (vy > 0) vy = 0;
        hitCeiling = true;
      }

      // 5. Ground / walkable platform / staircase step-up
      const { groundY } = this.getSurfaceHeightAt(curX, curZ, Math.max(prevStepY, curY), radius, stepHeight, mask);
      if (curY <= groundY) {
        curY = Math.min(groundY, ceilingY - height);
        if (vy < 0) vy = 0;
      } else if (opts.grounded && curY - groundY <= 0.85 && vy <= 0 && !opts.soaring && !opts.isSwimming) {
        // Hug downward steps/slopes cleanly without bouncing
        curY = groundY;
        vy = 0;
      }
    }

    const finalSurface = this.getSurfaceHeightAt(curX, curZ, curY, radius, stepHeight, mask);
    const groundY = finalSurface.groundY;
    const grounded = !opts.soaring && !opts.isSwimming && curY <= groundY + 0.05 && curY >= SEA_LEVEL - 1.1;

    return {
      x: curX,
      y: curY,
      z: curZ,
      vx,
      vy,
      vz,
      grounded,
      groundY,
      hitWall,
      hitCeiling,
      hitNormalX,
      hitNormalZ,
      steepBlocked,
    };
  }

  isPositionClear(
    x: number,
    y: number,
    z: number,
    radius: number = PLAYER_COLLIDER_SPEC.radius,
    height: number = PLAYER_COLLIDER_SPEC.height,
    stepHeight: number = PLAYER_COLLIDER_SPEC.stepHeight,
    layerMask: number = SOLID_ACTOR_MASK,
  ): boolean {
    const nearby = this.queryNearby(x - radius - 1, x + radius + 1, z - radius - 1, z + radius + 1, layerMask);
    const res = this.resolveHorizontalPushOut(x, y, z, radius, height, stepHeight, nearby);
    return !res.hitWall;
  }

  findNearestClearPosition(
    x: number,
    y: number,
    z: number,
    radius: number = PLAYER_COLLIDER_SPEC.radius,
    height: number = PLAYER_COLLIDER_SPEC.height,
    stepHeight: number = PLAYER_COLLIDER_SPEC.stepHeight,
  ): { x: number; y: number; z: number } {
    const surf0 = this.getSurfaceHeightAt(x, z, y + 2, radius, stepHeight);
    const baseY = Math.max(y, surf0.groundY);
    if (this.isPositionClear(x, baseY, z, radius, height, stepHeight)) {
      return { x, y: baseY, z };
    }
    for (let ring = 1; ring <= 10; ring++) {
      const dist = ring * 1.1;
      const samples = 12;
      for (let k = 0; k < samples; k++) {
        const ang = (k / samples) * Math.PI * 2;
        const tx = x + Math.cos(ang) * dist;
        const tz = z + Math.sin(ang) * dist;
        if (Math.hypot(tx, tz) > WORLD_PLAY_RADIUS - 4) continue;
        const surf = this.getSurfaceHeightAt(tx, tz, baseY + 2.5, radius, stepHeight);
        const ty = Math.abs(surf.groundY - baseY) < 4.5 ? surf.groundY : baseY;
        if (this.isPositionClear(tx, ty, tz, radius, height, stepHeight)) {
          return { x: tx, y: ty, z: tz };
        }
      }
    }
    return { x, y: baseY, z };
  }

  /**
   * Sweeps from target (player head) toward desired camera position and pulls camera forward
   * if it intersects a solid wall, ceiling, or cliff.
   */
  clampCameraPosition(
    originX: number,
    originY: number,
    originZ: number,
    desiredX: number,
    desiredY: number,
    desiredZ: number,
    margin = 0.42,
  ): { x: number; y: number; z: number } {
    const dx = desiredX - originX;
    const dy = desiredY - originY;
    const dz = desiredZ - originZ;
    const totalDist = Math.hypot(dx, dy, dz);
    if (totalDist < 0.25) return { x: desiredX, y: desiredY, z: desiredZ };

    const steps = Math.max(4, Math.min(24, Math.ceil(totalDist / 0.65)));
    const minQx = Math.min(originX, desiredX) - 1;
    const maxQx = Math.max(originX, desiredX) + 1;
    const minQz = Math.min(originZ, desiredZ) - 1;
    const maxQz = Math.max(originZ, desiredZ) + 1;
    const nearby = this.queryNearby(minQx, maxQx, minQz, maxQz, SOLID_ACTOR_MASK);

    let safeT = 1.0;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const px = originX + dx * t;
      const py = originY + dy * t;
      const pz = originZ + dz * t;

      // Check terrain floor
      const terrY = sampleTerrainHeight(px, pz);
      if (py < terrY + 0.55) {
        safeT = Math.max(0.18, (s - 1) / steps);
        break;
      }

      let blocked = false;
      for (let i = 0; i < nearby.length; i++) {
        const c = nearby[i];
        if (!c.blocksCamera) continue;
        if (py < c.minY - margin || py > c.maxY + margin) continue;
        if (c.shape === 'cylinder') {
          if (Math.hypot(px - c.x, pz - c.z) < c.radius + margin) {
            blocked = true;
            break;
          }
        } else {
          const rdx = px - c.x;
          const rdz = pz - c.z;
          const cos = Math.cos(c.rotY);
          const sin = Math.sin(c.rotY);
          const lx = rdx * cos - rdz * sin;
          const lz = rdx * sin + rdz * cos;
          if (Math.abs(lx) < c.halfW + margin && Math.abs(lz) < c.halfD + margin) {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) {
        safeT = Math.max(0.22, (s - 1) / steps);
        break;
      }
    }

    const outX = originX + dx * safeT;
    const outZ = originZ + dz * safeT;
    const outY = Math.max(sampleTerrainHeight(outX, outZ) + 0.65, originY + dy * safeT);
    return { x: outX, y: outY, z: outZ };
  }
}
