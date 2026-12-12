import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  CollisionLayer,
  PLAYER_COLLIDER_SPEC,
  WorldCollisionSystem,
} from './worldCollision';
import { sampleTerrainHeight } from './worldData';

test('static box wall blocks direct penetration and preserves lateral wall slide velocity', () => {
  const sys = new WorldCollisionSystem();
  // Wall blocking X >= 5, spanning Z in [-10, 10], resting on terrain (~15m)
  const baseY = sampleTerrainHeight(0, 96);
  sys.addBox({
    x: 6,
    z: 96,
    halfW: 1,
    halfD: 10,
    minY: baseY - 2,
    maxY: baseY + 8,
    kind: 'wall',
  });

  // Walk diagonally (+X into wall, +Z along wall)
  let x = 4.2;
  let y = baseY;
  let z = 96;
  let vx = 10;
  let vy = 0;
  let vz = 6;

  for (let i = 0; i < 20; i++) {
    const res = sys.resolveActorMove({
      x,
      y,
      z,
      vx,
      vy,
      vz,
      dt: 0.016,
      ...PLAYER_COLLIDER_SPEC,
      grounded: true,
      soaring: false,
      isSwimming: false,
    });
    x = res.x;
    y = res.y;
    z = res.z;
    vx = res.vx;
    vy = res.vy;
    vz = res.vz;
    assert.ok(x <= 5 - PLAYER_COLLIDER_SPEC.radius + 0.02, `Player penetrated wall at x=${x}`);
  }

  assert.ok(z > 97.2, `Expected lateral slide along +Z, got z=${z}`);
  assert.ok(Math.abs(vx) < 0.1, `Expected normal X velocity cancelled, got vx=${vx}`);
});

test('rotated OBB wall blocks and slides smoothly around angled surfaces and corners', () => {
  const sys = new WorldCollisionSystem();
  const baseY = sampleTerrainHeight(0, 96);
  const rotY = Math.PI / 4;
  sys.addBox({
    x: 0,
    z: 90,
    halfW: 4,
    halfD: 0.6,
    minY: baseY - 1,
    maxY: baseY + 6,
    rotY,
    kind: 'wall',
  });

  let x = 0;
  let y = baseY;
  let z = 94;
  let vx = 0;
  let vy = 0;
  let vz = -12;
  let hitWall = false;

  for (let i = 0; i < 40; i++) {
    const res = sys.resolveActorMove({
      x,
      y,
      z,
      vx,
      vy,
      vz,
      dt: 0.016,
      ...PLAYER_COLLIDER_SPEC,
      grounded: true,
      soaring: false,
      isSwimming: false,
    });
    x = res.x;
    y = res.y;
    z = res.z;
    vx = res.vx;
    vy = res.vy;
    vz = res.vz;
    if (res.hitWall) hitWall = true;
    // Verify player center never sits inside the rotated box core
    const dx = x - 0;
    const dz = z - 90;
    const lx = dx * Math.cos(rotY) - dz * Math.sin(rotY);
    const lz = dx * Math.sin(rotY) + dz * Math.cos(rotY);
    const inside = Math.abs(lx) < 3.9 && Math.abs(lz) < 0.5;
    assert.equal(inside, false, `Player clipped inside rotated OBB at (${lx.toFixed(2)}, ${lz.toFixed(2)})`);
  }

  assert.equal(hitWall, true);
});

test('cylinder collider blocks tree trunks, pillars, and towers accurately', () => {
  const sys = new WorldCollisionSystem();
  const baseY = sampleTerrainHeight(0, 96);
  sys.addCylinder({
    x: 0,
    z: 92,
    radius: 0.7,
    minY: baseY - 1,
    maxY: baseY + 6,
    kind: 'tree',
  });

  let x = 0.05;
  let y = baseY;
  let z = 96;
  let vx = 0;
  let vy = 0;
  let vz = -10;
  for (let i = 0; i < 45; i++) {
    const res = sys.resolveActorMove({
      x,
      y,
      z,
      vx,
      vy,
      vz,
      dt: 0.016,
      ...PLAYER_COLLIDER_SPEC,
      grounded: true,
      soaring: false,
      isSwimming: false,
    });
    x = res.x;
    y = res.y;
    z = res.z;
    vx = res.vx;
    vz = res.vz;
    const dist = Math.hypot(x - 0, z - 92);
    assert.ok(dist >= 0.7 + PLAYER_COLLIDER_SPEC.radius - 0.02, `Clipped into trunk: dist=${dist}`);
  }
});

test('continuous swept CCD prevents high-speed dash tunneling through thin closed doors', () => {
  const sys = new WorldCollisionSystem();
  const baseY = sampleTerrainHeight(0, 96);
  sys.addBox({
    x: 0,
    z: 90,
    halfW: 2.0,
    halfD: 0.11,
    minY: baseY - 0.5,
    maxY: baseY + 3.5,
    layer: CollisionLayer.DOOR,
    kind: 'door',
  });

  // Dash at 42 m/s over a heavy 0.05s frame (2.1m travel in a single step!)
  const res = sys.resolveActorMove({
    x: 0,
    y: baseY,
    z: 91.0,
    vx: 0,
    vy: 0,
    vz: -42,
    dt: 0.05,
    ...PLAYER_COLLIDER_SPEC,
    grounded: true,
    soaring: false,
    isSwimming: false,
  });

  assert.equal(res.hitWall, true);
  assert.ok(res.z >= 90 + 0.11 + PLAYER_COLLIDER_SPEC.radius - 0.02, `Tunneled through door to z=${res.z}`);
});

test('interactive hinged door blocks when closed and opens smoothly to allow passage', () => {
  const sys = new WorldCollisionSystem();
  const baseY = sampleTerrainHeight(22, 96);
  const doorPivot = new THREE.Group();
  doorPivot.position.set(18, baseY, 94.7);

  // Leaf extends along +Z when closed (baseRotY = -Math.PI/2, leafSignX = +1)
  const colliderId = sys.addBox({
    x: 18,
    z: 96,
    halfW: 1.3,
    halfD: 0.14,
    minY: baseY,
    maxY: baseY + 3.4,
    rotY: -Math.PI / 2,
    layer: CollisionLayer.DOOR,
    kind: 'door',
    doorId: 'test_door',
  });

  sys.registerDoor({
    id: 'test_door',
    label: 'Oak Door',
    sublabel: 'Warden Manor',
    kind: 'hinged',
    interactX: 18,
    interactY: baseY,
    interactZ: 96,
    interactRadius: 4.5,
    accentHex: '#f0b85a',
    isOpen: false,
    openProgress: 0,
    speed: 2.8,
    mesh: doorPivot,
    pivotX: 18,
    pivotY: baseY,
    pivotZ: 94.7,
    baseRotY: -Math.PI / 2,
    closedAngle: 0,
    openAngle: Math.PI * 0.56,
    closedY: baseY,
    openY: baseY,
    leafWidth: 2.6,
    leafHalfThick: 0.14,
    leafSignX: 1,
    colliderId,
  });

  // Closed door blocks walking +X through doorway
  let x = 16.5;
  for (let i = 0; i < 30; i++) {
    const res = sys.resolveActorMove({
      x,
      y: baseY,
      z: 96,
      vx: 10,
      vy: 0,
      vz: 0,
      dt: 0.016,
      ...PLAYER_COLLIDER_SPEC,
      grounded: true,
      soaring: false,
      isSwimming: false,
    });
    x = res.x;
  }
  assert.ok(x < 18 - PLAYER_COLLIDER_SPEC.radius, `Passed through closed door to x=${x}`);

  // Toggle open and advance animation
  const opened = sys.toggleDoor('test_door');
  assert.equal(opened, true);
  for (let i = 0; i < 40; i++) sys.updateDoors(0.02);

  // Now walking +X passes cleanly through doorway!
  x = 16.5;
  for (let i = 0; i < 35; i++) {
    const res = sys.resolveActorMove({
      x,
      y: baseY,
      z: 96,
      vx: 10,
      vy: 0,
      vz: 0,
      dt: 0.016,
      ...PLAYER_COLLIDER_SPEC,
      grounded: true,
      soaring: false,
      isSwimming: false,
    });
    x = res.x;
  }
  assert.ok(x > 19.5, `Blocked even after door opened: x=${x}`);
});

test('staircase sloped walkable top lets player ascend smoothly without jumping', () => {
  const sys = new WorldCollisionSystem();
  const baseY = sampleTerrainHeight(0, 96);
  // 5m-long ramp rising from baseY at z=80 to baseY+4 at z=75 (slopeZ = -0.8)
  sys.addBox({
    x: 0,
    z: 77.5,
    halfW: 2.5,
    halfD: 2.5,
    minY: baseY - 0.5,
    maxY: baseY + 4.0,
    rotY: 0,
    layer: CollisionLayer.FLOOR_CEILING,
    kind: 'stairs',
    walkableTop: true,
    slopeZ: -0.8,
    slopeBaseY: baseY + 2.0,
  });

  let y = baseY;
  let z = 81;
  for (let i = 0; i < 45; i++) {
    const res = sys.resolveActorMove({
      x: 0,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: -8,
      dt: 0.016,
      ...PLAYER_COLLIDER_SPEC,
      grounded: true,
      soaring: false,
      isSwimming: false,
    });
    y = res.y;
    z = res.z;
  }

  assert.ok(z < 76.5, `Stuck on staircase at z=${z}`);
  assert.ok(y > baseY + 2.6, `Expected ascent up stairs, got y=${y}`);
});

test('overhead ceiling collider blocks upward jump penetration cleanly', () => {
  const sys = new WorldCollisionSystem();
  const baseY = sampleTerrainHeight(0, 96);
  const ceilingBottom = baseY + 3.4;
  sys.addBox({
    x: 0,
    z: 96,
    halfW: 5,
    halfD: 5,
    minY: ceilingBottom,
    maxY: ceilingBottom + 0.6,
    layer: CollisionLayer.FLOOR_CEILING,
    kind: 'ceiling',
  });

  let y = baseY;
  let vy = 16; // strong jump that would reach ~baseY + 4.5m without ceiling
  let hitCeil = false;
  for (let i = 0; i < 40; i++) {
    const res = sys.resolveActorMove({
      x: 0,
      y,
      z: 96,
      vx: 0,
      vy,
      vz: 0,
      dt: 0.016,
      ...PLAYER_COLLIDER_SPEC,
      grounded: false,
      soaring: false,
      isSwimming: false,
    });
    y = res.y;
    vy = res.vy;
    if (res.hitCeiling) hitCeil = true;
    assert.ok(
      y + PLAYER_COLLIDER_SPEC.height <= ceilingBottom + 0.01,
      `Head clipped through ceiling: headY=${y + PLAYER_COLLIDER_SPEC.height} > ${ceilingBottom}`,
    );
  }
  assert.equal(hitCeil, true);
});

test('steep mountain slope blocks ground climbing while sliding along contour', () => {
  const sys = new WorldCollisionSystem();
  // Approach the steep Silverveil waterfall cliff face rising +32m toward (-188, -78)
  const startZ = -48;
  const startX = -188;
  const startY = sampleTerrainHeight(startX, startZ);
  let blocked = false;
  let x = startX;
  let y = startY;
  let z = startZ;
  let vx = 4;
  let vz = -12;

  for (let i = 0; i < 80; i++) {
    const res = sys.resolveActorMove({
      x,
      y,
      z,
      vx,
      vy: 0,
      vz,
      dt: 0.02,
      ...PLAYER_COLLIDER_SPEC,
      grounded: true,
      soaring: false,
      isSwimming: false,
    });
    x = res.x;
    y = res.y;
    z = res.z;
    vx = res.vx;
    vz = res.vz;
    if (res.steepBlocked) {
      blocked = true;
      break;
    }
  }
  assert.equal(blocked, true, `Expected steep waterfall cliff to block upward walk (ended at x=${x.toFixed(1)}, z=${z.toFixed(1)}, y=${y.toFixed(1)})`);
});

test('findNearestClearPosition relocates spawn points out of solid walls', () => {
  const sys = new WorldCollisionSystem();
  const baseY = sampleTerrainHeight(0, 96);
  sys.addBox({
    x: 10,
    z: 96,
    halfW: 1.5,
    halfD: 1.5,
    minY: baseY - 1,
    maxY: baseY + 5,
    kind: 'building',
  });

  const clear = sys.findNearestClearPosition(10, baseY, 96);
  assert.equal(sys.isPositionClear(clear.x, clear.y, clear.z), true);
  assert.ok(Math.hypot(clear.x - 10, clear.z - 96) >= 1.5);
});

test('clampCameraPosition pulls camera forward when solid wall lies between player and camera', () => {
  const sys = new WorldCollisionSystem();
  const baseY = sampleTerrainHeight(0, 96);
  sys.addBox({
    x: 0,
    z: 100,
    halfW: 6,
    halfD: 0.5,
    minY: baseY - 1,
    maxY: baseY + 7,
    kind: 'wall',
  });

  const clamped = sys.clampCameraPosition(0, baseY + 1.6, 96, 0, baseY + 3.0, 108);
  assert.ok(clamped.z < 100, `Camera should stop in front of wall at z=100, got z=${clamped.z}`);
});
