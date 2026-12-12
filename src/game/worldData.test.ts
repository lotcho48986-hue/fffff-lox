import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CALDERA_CENTER,
  computeGroundBiomeWeights,
  formatTimeOfDay,
  FROZEN_LAKE_Y,
  getCalderaLavaY,
  getCardinalBearing,
  getDominantRegion,
  getEldoriaBridgeY,
  getWalkableSurfaceHeight,
  LANDMARKS,
  REGION_ORDER,
  REGIONS,
  sampleTerrainHeight,
  SEA_LEVEL,
  WALKABLE_PLATFORMS,
} from './worldData';

test('all 8 regions exist with finite grounded spawns mapping to their own dominant region', () => {
  assert.equal(REGION_ORDER.length, 8);
  for (const id of REGION_ORDER) {
    const reg = REGIONS[id];
    assert.ok(reg, `missing region ${id}`);
    assert.ok(Number.isFinite(reg.spawnX) && Number.isFinite(reg.spawnY) && Number.isFinite(reg.spawnZ));
    const dom = getDominantRegion(reg.spawnX, reg.spawnZ, reg.spawnY);
    assert.equal(dom, id, `spawn of ${id} resolved to ${dom}`);
    const surface = getWalkableSurfaceHeight(reg.spawnX, reg.spawnZ, reg.spawnY + 2);
    assert.ok(
      Math.abs(reg.spawnY - surface) <= 4.0,
      `spawn of ${id} (${reg.spawnY.toFixed(2)}) drifted from walkable surface (${surface.toFixed(2)})`,
    );
  }
});

test('biome weights normalize cleanly to 1.0 across the continent', () => {
  const pts: Array<[number, number]> = [
    [0, 0],
    [0, 96],
    [-220, 20],
    [230, -200],
    [-20, -260],
    [185, 225],
    [-190, 215],
    [-235, -205],
    [340, 120],
  ];
  for (const [x, z] of pts) {
    const w = computeGroundBiomeWeights(x, z);
    const sum = w.eldoria + w.forest + w.dragon + w.frozen + w.desert + w.sunken + w.shadow;
    assert.ok(Math.abs(sum - 1) < 1e-6, `sum at (${x},${z}) was ${sum}`);
    const h = sampleTerrainHeight(x, z);
    assert.ok(Number.isFinite(h), `height non-finite at (${x},${z})`);
  }
});

test('Floating Islands sit high above ground while Sunken Kingdom lies underwater', () => {
  const sky = REGIONS.floating;
  const skyDeck = getWalkableSurfaceHeight(sky.spawnX, sky.spawnZ, sky.spawnY);
  assert.ok(skyDeck >= 70, `expected floating island deck >= 70, got ${skyDeck}`);
  const belowSky = getWalkableSurfaceHeight(sky.spawnX, sky.spawnZ, 5);
  assert.ok(belowSky < 20, `expected sea/ground beneath floating island < 20, got ${belowSky}`);

  const sunken = REGIONS.sunken;
  const seabed = sampleTerrainHeight(sunken.spawnX, sunken.spawnZ);
  assert.ok(seabed < SEA_LEVEL - 10, `expected sunken seabed deeply below sea level, got ${seabed}`);
});

test('angled Floating Island sky-bridges resolve collision along their true rotated deck and sloped ends', () => {
  const bridges = WALKABLE_PLATFORMS.filter((p) => p.id.startsWith('sky_bridge_'));
  assert.equal(bridges.length, 3);
  for (const b of bridges) {
    const rot = b.rotY ?? 0;
    const hd = b.halfD ?? 10;
    const slopeZ = b.slopeZ ?? 0;
    for (const frac of [-0.92, 0, 0.92]) {
      const lz = frac * hd;
      // Forward Three.js Y rotation for local (0, lz)
      const wx = b.x + lz * Math.sin(rot);
      const wz = b.z + lz * Math.cos(rot);
      const expectedY = b.y + lz * slopeZ;
      const gotY = getWalkableSurfaceHeight(wx, wz, expectedY + 1.5);
      assert.ok(
        Math.abs(gotY - expectedY) <= 0.75,
        `${b.id} at frac=${frac}: expected ${expectedY.toFixed(2)}, got ${gotY.toFixed(2)}`,
      );
    }
  }
});

test('Eldoria spawn terrace and grand river bridge blend smoothly at both abutments above water', () => {
  const terraceH = getWalkableSurfaceHeight(0, 96, 15);
  assert.ok(terraceH > 13, `expected terrace elevation > 13, got ${terraceH}`);
  assert.ok(Math.abs(getEldoriaBridgeY(87) - 15.0) < 0.05);
  assert.ok(Math.abs(getEldoriaBridgeY(45) - 14.0) < 0.05);
  const bridgeH = getWalkableSurfaceHeight(0, 66, 16.5);
  assert.ok(Math.abs(bridgeH - getEldoriaBridgeY(66)) < 0.05);
  const riverBed = sampleTerrainHeight(0, 66);
  assert.ok(riverBed < SEA_LEVEL, `expected river carved beneath bridge, got ${riverBed}`);
});

test('Mount Ignis caldera lava sits inside its carved crater below the rim, and Mirrorfrost Lake clears ocean swells', () => {
  const centerFloor = sampleTerrainHeight(CALDERA_CENTER.x, CALDERA_CENTER.z);
  const lavaY = getCalderaLavaY();
  assert.ok(lavaY > centerFloor + 4, `lava (${lavaY.toFixed(1)}) should sit above crater floor (${centerFloor.toFixed(1)})`);
  const rimEast = sampleTerrainHeight(CALDERA_CENTER.x + CALDERA_CENTER.radius, CALDERA_CENTER.z);
  const rimNorth = sampleTerrainHeight(CALDERA_CENTER.x, CALDERA_CENTER.z - CALDERA_CENTER.radius);
  assert.ok(Math.min(rimEast, rimNorth) > lavaY, `caldera lava (${lavaY.toFixed(1)}) should stay nested below rim`);

  // Max ocean vertical swell is <= 0.22m around SEA_LEVEL = 0
  assert.ok(FROZEN_LAKE_Y > SEA_LEVEL + 0.4, `frozen lake (${FROZEN_LAKE_Y}) must clear wave peaks`);
  assert.equal(getWalkableSurfaceHeight(-18, -214, 1.5), FROZEN_LAKE_Y);
});

test('continent includes rich landmarks covering every region with unique IDs', () => {
  assert.ok(LANDMARKS.length >= 40);
  const seen = new Set<string>();
  const byRegion = new Map<string, number>();
  for (const lm of LANDMARKS) {
    assert.ok(!seen.has(lm.id), `duplicate landmark id ${lm.id}`);
    seen.add(lm.id);
    byRegion.set(lm.region, (byRegion.get(lm.region) ?? 0) + 1);
  }
  for (const id of REGION_ORDER) {
    assert.ok((byRegion.get(id) ?? 0) >= 5, `region ${id} should have >= 5 landmarks`);
  }
});

test('time-of-day formatting and compass cardinal bearings wrap accurately', () => {
  assert.equal(formatTimeOfDay(6.5), '06:30');
  assert.equal(formatTimeOfDay(24.25), '00:15');
  assert.equal(formatTimeOfDay(-1), '23:00');
  assert.equal(getCardinalBearing(0).cardinal, 'N');
  assert.equal(getCardinalBearing(-Math.PI / 2).cardinal, 'E');
  assert.equal(getCardinalBearing(Math.PI).cardinal, 'S');
  assert.equal(getCardinalBearing(Math.PI / 2).cardinal, 'W');
});
