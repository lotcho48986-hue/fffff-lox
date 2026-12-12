import type {
  LandmarkDef,
  RegionDef,
  RegionId,
  TimePreset,
  WeatherType,
} from './types';

export const WORLD_PLAY_RADIUS = 470;
export const WORLD_TERRAIN_SIZE = 1120;
export const WORLD_OCEAN_RADIUS = 1750;
export const SEA_LEVEL = 0;

export const REGION_ORDER: RegionId[] = [
  'eldoria',
  'forest',
  'floating',
  'dragon',
  'frozen',
  'desert',
  'sunken',
  'shadow',
];

export const WEATHER_ORDER: WeatherType[] = [
  'clear',
  'rain',
  'storm',
  'snow',
  'fog',
  'sandstorm',
  'aurora',
];

export const WEATHER_LABELS: Record<WeatherType, string> = {
  clear: 'Clear',
  rain: 'Rain',
  storm: 'Thunderstorm',
  snow: 'Snowfall',
  fog: 'Deep Mist',
  sandstorm: 'Sandstorm',
  aurora: 'Astral Aurora',
};

export const TIME_PRESET_HOURS: Record<TimePreset, number> = {
  dawn: 6.2,
  day: 13.5,
  dusk: 17.85,
  night: 22.6,
};

// Deterministic fast 2D value noise & fBM (zero external deps, identical in Node tests & browser)
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += noise2D(x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return value / norm;
}

export function ridged2D(x: number, z: number, octaves = 3): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise2D(x * freq, z * freq) * 2 - 1);
    value += n * n * amp;
    norm += amp;
    amp *= 0.48;
    freq *= 2.1;
  }
  return value / norm;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

export interface GroundBiomeWeights {
  eldoria: number;
  forest: number;
  dragon: number;
  frozen: number;
  desert: number;
  sunken: number;
  shadow: number;
}

const GROUND_SEEDS: Array<{ id: keyof GroundBiomeWeights; x: number; z: number; scale: number }> = [
  { id: 'eldoria', x: 0, z: 18, scale: 122 },
  { id: 'forest', x: -235, z: 12, scale: 138 },
  { id: 'dragon', x: 228, z: -205, scale: 142 },
  { id: 'frozen', x: -16, z: -268, scale: 146 },
  { id: 'desert', x: 182, z: 226, scale: 148 },
  { id: 'sunken', x: -190, z: 222, scale: 144 },
  { id: 'shadow', x: -236, z: -210, scale: 140 },
];

export function computeGroundBiomeWeights(x: number, z: number): GroundBiomeWeights {
  // Subtle domain warp so biome borders weave organically like a real continent
  const wx = x + (fbm2D(x * 0.0055 + 3.1, z * 0.0055 - 1.7, 2) - 0.5) * 46;
  const wz = z + (fbm2D(x * 0.0055 - 7.4, z * 0.0055 + 5.2, 2) - 0.5) * 46;

  const raw: GroundBiomeWeights = {
    eldoria: 0,
    forest: 0,
    dragon: 0,
    frozen: 0,
    desert: 0,
    sunken: 0,
    shadow: 0,
  };
  let sum = 0;

  for (let i = 0; i < GROUND_SEEDS.length; i++) {
    const s = GROUND_SEEDS[i];
    const d = Math.hypot(wx - s.x, wz - s.z) / s.scale;
    const w = Math.exp(-d * d * 2.35) + 0.0001;
    raw[s.id] = w;
    sum += w;
  }

  // Keep central Eldoria heartland strongly dominant near origin
  const coreEldoria = 1 - smoothstep(42, 108, Math.hypot(x, z - 14));
  if (coreEldoria > 0) {
    raw.eldoria += coreEldoria * sum * 4.5;
    sum =
      raw.eldoria +
      raw.forest +
      raw.dragon +
      raw.frozen +
      raw.desert +
      raw.sunken +
      raw.shadow;
  }

  raw.eldoria /= sum;
  raw.forest /= sum;
  raw.dragon /= sum;
  raw.frozen /= sum;
  raw.desert /= sum;
  raw.sunken /= sum;
  raw.shadow /= sum;
  return raw;
}

// Winding royal river separating Eldoria's southern approach terrace from the grand gatehouse
export function eldoriaRiverCenterZ(x: number): number {
  return 68 + Math.sin(x * 0.022) * 14 + (Math.cos(x * 0.009) - 1) * 8;
}

export function isOnMajorRoad(x: number, z: number): number {
  const roads: Array<[number, number, number, number, number]> = [
    // Royal Avenue through Eldoria terrace -> gatehouse -> citadel plaza
    [0, 128, 0, -28, 8.5],
    // West highway to Ancient Whispering Forest
    [-36, 18, -210, 18, 6.2],
    // North pass toward Frozen North
    [0, -48, -24, -225, 6.0],
    // East road toward Sky Ascension Bluff & Floating Isles bay
    [42, 16, 138, 12, 6.2],
    // South-East trade road into Lost Desert Empire
    [32, 95, 165, 205, 6.4],
    // North-East charred road to Dragon's Domain
    [68, -42, 195, -165, 5.8],
    // North-West cursed causeway to Shadow Lands
    [-68, -58, -212, -182, 5.6],
  ];
  let best = 0;
  for (let i = 0; i < roads.length; i++) {
    const [ax, az, bx, bz, halfW] = roads[i];
    const d = distToSegment(x, z, ax, az, bx, bz);
    const m = 1 - smoothstep(halfW * 0.52, halfW, d);
    if (m > best) best = m;
  }
  return best;
}

export function lavaChannelFactor(x: number, z: number): number {
  // Primary magma crater centered at volcano summit (248, -238)
  const dCrater = Math.hypot(x - 248, z + 238);
  const crater = 1 - smoothstep(14, 24, dCrater);
  const segs: Array<[number, number, number, number, number]> = [
    [232, -216, 178, -162, 7.5],
    [178, -162, 146, -118, 6.2],
    [258, -212, 286, -142, 7.0],
    [286, -142, 322, -94, 5.8],
    [220, -244, 152, -264, 6.2],
  ];
  let best = crater;
  for (let i = 0; i < segs.length; i++) {
    const [ax, az, bx, bz, w] = segs[i];
    const wobble = (noise2D(x * 0.045, z * 0.045) - 0.5) * 9;
    const d = Math.abs(distToSegment(x, z, ax, az, bx, bz) + wobble * 0.35);
    const f = 1 - smoothstep(w * 0.42, w, d);
    if (f > best) best = f;
  }
  return best;
}

interface FlatPad {
  x: number;
  z: number;
  innerR: number;
  outerR: number;
  height: number;
}

const FLAT_PADS: FlatPad[] = [
  // Eldoria royal proving terrace (south of bridge, elevated golden overview of the capital)
  { x: 0, z: 100, innerR: 22, outerR: 38, height: 15.0 },
  // Eldoria walled capital inner terrace
  { x: 0, z: 8, innerR: 52, outerR: 78, height: 14.0 },
  // Eldoria Royal Palace elevated upper acropolis
  { x: 0, z: -26, innerR: 20, outerR: 34, height: 22.0 },
  // Whispering Forest hidden temple clearing
  { x: -232, z: 18, innerR: 24, outerR: 46, height: 12.0 },
  // Whispering Forest turquoise waterfall lagoon basin
  { x: -178, z: -44, innerR: 16, outerR: 30, height: -1.8 },
  // Sky Ascension Bluff beneath the Floating Islands
  { x: 132, z: 14, innerR: 14, outerR: 30, height: 16.5 },
  // Dragon's Domain bone road arrival plateau
  { x: 188, z: -148, innerR: 20, outerR: 38, height: 18.0 },
  // Frozen North frozen mirror lake (safely above SEA_LEVEL ocean wave swell)
  { x: -18, z: -214, innerR: 35, outerR: 54, height: 0.56 },
  // Frozen North Ice Citadel cliff overlook
  { x: -24, z: -292, innerR: 22, outerR: 40, height: 28.0 },
  // Frozen North Viking timber village clearing
  { x: -82, z: -218, innerR: 18, outerR: 34, height: 13.5 },
  // Lost Desert Empire Great Pyramids plateau
  { x: 196, z: 228, innerR: 58, outerR: 90, height: 12.5 },
  // Lost Desert Empire hidden emerald oasis lagoon
  { x: 118, z: 208, innerR: 15, outerR: 30, height: -1.8 },
  // Sunken Kingdom Abyssal Palace seabed floor
  { x: -192, z: 214, innerR: 62, outerR: 104, height: -19.5 },
  // Shadow Lands Dread Citadel ruined yard
  { x: -238, z: -212, innerR: 34, outerR: 58, height: 19.0 },
];

export const CALDERA_CENTER = { x: 248, z: -238, radius: 24 };
export const FROZEN_LAKE_Y = 0.68;

export function sampleTerrainHeight(x: number, z: number): number {
  const w = computeGroundBiomeWeights(x, z);
  const broad = fbm2D(x * 0.0048 + 11, z * 0.0048 - 6, 4);
  const detail = fbm2D(x * 0.019 - 4, z * 0.019 + 9, 3);
  const ridge = ridged2D(x * 0.0068 + 2.4, z * 0.0068 + 7.1, 3);

  // Per-biome characteristic elevations
  const hEldoria = 10.5 + broad * 9.5 + (detail - 0.5) * 2.6;
  const hForest = 8.5 + broad * 15.0 + ridge * 10.5 + (detail - 0.5) * 4.2;
  const hDragon = 14.0 + broad * 18.0 + ridge * 38.0 + (detail - 0.5) * 5.2;
  const hFrozen = 15.0 + broad * 22.0 + ridge * 52.0 + (detail - 0.5) * 4.5;
  const duneWave = Math.sin(x * 0.042 + z * 0.028 + broad * 4.2) * 0.5 + 0.5;
  const hDesert = 7.0 + broad * 11.0 + duneWave * 9.8 + (detail - 0.5) * 1.4;
  const hSunken = -23.5 + broad * 9.0 + (detail - 0.5) * 2.8;
  const hShadow = 11.5 + broad * 16.0 + ridge * 30.0 + (detail - 0.5) * 5.0;

  let h =
    hEldoria * w.eldoria +
    hForest * w.forest +
    hDragon * w.dragon +
    hFrozen * w.frozen +
    hDesert * w.desert +
    hSunken * w.sunken +
    hShadow * w.shadow;

  // Dramatic jagged Alpine Spine rising behind Eldoria Capital (creating iconic distant mountains)
  const spineDist = Math.abs(z + 128 - Math.sin(x * 0.018) * 22);
  const spineSpan = 1 - smoothstep(72, 165, Math.abs(x + 8));
  const passGap = smoothstep(10, 32, Math.abs(x + 12)); // carved scenic northern mountain pass!
  const spineMask = (1 - smoothstep(12, 64, spineDist)) * spineSpan * passGap;
  h += spineMask * (44 + ridge * 46);

  // Towering Dragon's Domain super-volcano cone + recessed glowing caldera bowl at (248, -238)
  const dv = Math.hypot(x - 248, z + 238);
  if (dv < 118) {
    const cone = Math.pow(1 - dv / 118, 1.42) * 114;
    const rimRing = Math.exp(-Math.pow((dv - 25) / 7.5, 2)) * 12;
    const craterCarve = (1 - smoothstep(10, 26, dv)) * 44;
    h += cone + rimRing - craterCarve + ridge * (1 - dv / 118) * 16;
  }

  // Dramatic turquoise ocean bay directly beneath the Floating Islands (east bay around 195, 10)
  const dBay = Math.hypot(x - 208, z - 6);
  const bayCarve = 1 - smoothstep(38, 92, dBay);
  h = lerp(h, -9.5, bayCarve);

  // Forest waterfall cliff terrace overlooking the turquoise lagoon (-188, -76)
  const dCliff = Math.hypot(x + 188, z + 78);
  h += (1 - smoothstep(16, 46, dCliff)) * 32;

  // Carve glowing molten lava canyon slots inside Dragon's Domain
  if (w.dragon > 0.25 && dv >= 24) {
    const lf = lavaChannelFactor(x, z);
    h = lerp(h, Math.min(h, 6.2), lf * 0.62);
  }

  // Blend deterministic flat settlement/landmark pads cleanly so architecture sits flush
  for (let i = 0; i < FLAT_PADS.length; i++) {
    const pad = FLAT_PADS[i];
    const d = Math.hypot(x - pad.x, z - pad.z);
    if (d < pad.outerR) {
      const t = 1 - smoothstep(pad.innerR, pad.outerR, d);
      h = lerp(h, pad.height, t);
    }
  }

  // Winding Eldoria river channel carved after pads so water flows visibly beneath the grand bridge (z ~ 68)
  const riverSpan = 1 - smoothstep(82, 178, Math.abs(x - 6));
  const rz = eldoriaRiverCenterZ(x);
  const rd = Math.abs(z - rz);
  const riverMask = (1 - smoothstep(6.8, 17.5, rd)) * riverSpan;
  h = lerp(h, -4.4, riverMask);

  // Smooth continent coastal drop-off into the vast encircling ocean
  const edgeDist = Math.hypot(x, z);
  const oceanFade = smoothstep(WORLD_PLAY_RADIUS - 78, WORLD_PLAY_RADIUS + 46, edgeDist);
  h = lerp(h, -24, oceanFade);

  return h;
}

export interface WalkablePlatform {
  id: string;
  shape: 'circle' | 'rect';
  x: number;
  y: number;
  z: number;
  radius?: number;
  halfW?: number;
  halfD?: number;
  rotY?: number;
  slopeZ?: number; // linear rise along local Z if sloped
  isFloatingIsland?: boolean;
}

export function getCalderaLavaY(): number {
  return sampleTerrainHeight(CALDERA_CENTER.x, CALDERA_CENTER.z) + 7.5;
}

const SKY_ISLE_DEFS: WalkablePlatform[] = [
  { id: 'sky_isle_main', shape: 'circle', x: 192, y: 78, z: 4, radius: 34, isFloatingIsland: true },
  { id: 'sky_isle_west', shape: 'circle', x: 126, y: 72, z: -18, radius: 20, isFloatingIsland: true },
  { id: 'sky_isle_east', shape: 'circle', x: 258, y: 84, z: -16, radius: 22, isFloatingIsland: true },
  { id: 'sky_isle_north', shape: 'circle', x: 194, y: 94, z: -64, radius: 19, isFloatingIsland: true },
  { id: 'sky_isle_south', shape: 'circle', x: 174, y: 69, z: 62, radius: 18, isFloatingIsland: true },
  { id: 'sky_isle_high', shape: 'circle', x: 244, y: 108, z: 46, radius: 15, isFloatingIsland: true },
  { id: 'sky_isle_spire', shape: 'circle', x: 112, y: 88, z: -68, radius: 14, isFloatingIsland: true },
];

function makeSkyBridge(id: string, from: WalkablePlatform, to: WalkablePlatform, halfW = 3.5): WalkablePlatform {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dist = Math.hypot(dx, dz) || 1;
  const ux = dx / dist;
  const uz = dz / dist;
  const startD = Math.max(0, (from.radius ?? 0) - 3.6);
  const endD = Math.min(dist, dist - (to.radius ?? 0) + 3.6);
  const ax = from.x + ux * startD;
  const az = from.z + uz * startD;
  const bx = from.x + ux * endD;
  const bz = from.z + uz * endD;
  const span = Math.max(2, endD - startD);
  return {
    id,
    shape: 'rect',
    x: (ax + bx) * 0.5,
    y: (from.y + to.y) * 0.5,
    z: (az + bz) * 0.5,
    halfW,
    halfD: span * 0.5,
    rotY: Math.atan2(ux, uz),
    slopeZ: (to.y - from.y) / span,
  };
}

// Elevated walkable decks: Floating Islands crowns, sloped sky-bridges, and Eldoria Grand River Bridge
export const WALKABLE_PLATFORMS: WalkablePlatform[] = [
  // Eldoria Grand Arched River Bridge connecting Royal Proving Terrace (z=86, y=15) to Main Gate (z=46, y=14)
  { id: 'eldoria_bridge', shape: 'rect', x: 0, y: 14.5, z: 66, halfW: 6.8, halfD: 21.5 },
  ...SKY_ISLE_DEFS,
  // Continuously sloped suspended sky-bridges linking the primary floating island to neighboring islands
  makeSkyBridge('sky_bridge_w', SKY_ISLE_DEFS[0], SKY_ISLE_DEFS[1], 3.5),
  makeSkyBridge('sky_bridge_e', SKY_ISLE_DEFS[0], SKY_ISLE_DEFS[2], 3.5),
  makeSkyBridge('sky_bridge_s', SKY_ISLE_DEFS[0], SKY_ISLE_DEFS[4], 3.5),
];

export const SKY_UPDRAFT_PAD = { x: 132, z: 14, radius: 8.5, topY: 81 };

export function getEldoriaBridgeY(z: number): number {
  // Smooth arch blending seamlessly from y=14.0 at north gate (z=45) to y=15.0 at south terrace (z=87)
  const u = Math.max(-1, Math.min(1, (z - 66) / 21));
  const linearY = 14.5 + u * 0.5;
  return linearY + (1 - u * u) * 1.45;
}

export function getWalkableSurfaceHeight(x: number, z: number, actorY: number): number {
  let best = sampleTerrainHeight(x, z);
  const dFrozenLake = Math.hypot(x + 18, z + 214);
  if (dFrozenLake <= 39.5 && FROZEN_LAKE_Y > best) {
    best = FROZEN_LAKE_Y;
  }
  const stepTolerance = 4.6;

  for (let i = 0; i < WALKABLE_PLATFORMS.length; i++) {
    const p = WALKABLE_PLATFORMS[i];
    let inside = false;
    let deckY = p.y;
    if (p.shape === 'circle' && p.radius !== undefined) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d <= p.radius) inside = true;
    } else if (p.shape === 'rect' && p.halfW !== undefined && p.halfD !== undefined) {
      const dx = x - p.x;
      const dz = z - p.z;
      const rot = p.rotY ?? 0;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      // Exact inverse of Three.js Y rotation: local (lx, lz) -> world (lx*cos + lz*sin, -lx*sin + lz*cos)
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) <= p.halfW && Math.abs(lz) <= p.halfD) {
        inside = true;
        if (p.id === 'eldoria_bridge') {
          deckY = getEldoriaBridgeY(z);
        } else if (p.slopeZ) {
          deckY = p.y + lz * p.slopeZ;
        }
      }
    }
    if (inside && actorY + stepTolerance >= deckY && deckY > best) {
      best = deckY;
    }
  }
  return best;
}

export function getDominantRegion(x: number, z: number, y: number): RegionId {
  // High altitude over the Floating Islands archipelago registers as The Floating Islands
  if (y >= 46 && Math.hypot(x - 188, z + 6) < 128) {
    return 'floating';
  }
  const w = computeGroundBiomeWeights(x, z);
  let bestId: keyof GroundBiomeWeights = 'eldoria';
  let bestVal = w.eldoria;
  const keys: Array<keyof GroundBiomeWeights> = [
    'forest',
    'dragon',
    'frozen',
    'desert',
    'sunken',
    'shadow',
  ];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (w[k] > bestVal) {
      bestVal = w[k];
      bestId = k;
    }
  }
  return bestId;
}

export const REGIONS: Record<RegionId, RegionDef> = {
  eldoria: {
    id: 'eldoria',
    name: 'The Kingdom of Eldoria',
    shortName: 'Eldoria',
    tagline: 'Heartland Citadel of Golden Spires',
    description: 'Monumental medieval walls, royal bridge, sunlit market quarters, golden farms, and towering alpine peaks crowned in lantern light at night.',
    centerX: 0,
    centerZ: 12,
    radius: 125,
    spawnX: 0,
    spawnY: 15.0,
    spawnZ: 96,
    spawnYaw: 0,
    accentHex: '#e3b35c',
    mapColor: '#6d9451',
    defaultWeather: 'clear',
  },
  forest: {
    id: 'forest',
    name: 'The Ancient Whispering Forest',
    shortName: 'Whispering Forest',
    tagline: 'Cathedral of Luminescent Giants',
    description: 'Towering ancient great-trees bathed in dappled rays, glowing azure mushrooms, misty waterfalls, abandoned wooden hamlets, and a hidden moss temple.',
    centerX: -235,
    centerZ: 12,
    radius: 140,
    spawnX: -214,
    spawnY: 12.0,
    spawnZ: 34,
    spawnYaw: 0.65,
    accentHex: '#3de0c8',
    mapColor: '#2d6854',
    defaultWeather: 'fog',
  },
  floating: {
    id: 'floating',
    name: 'The Floating Islands',
    shortName: 'Floating Isles',
    tagline: 'Skybound Sanctuaries Above the Clouds',
    description: 'Colossal islands drifting in sunlit clouds, linked by suspended timber bridges, crowned with glowing aether crystals and waterfalls plunging into the sky.',
    centerX: 192,
    centerZ: 4,
    radius: 118,
    spawnX: 192,
    spawnY: 78.0,
    spawnZ: 28,
    spawnYaw: 0,
    accentHex: '#66dcff',
    mapColor: '#5db9d9',
    defaultWeather: 'clear',
  },
  dragon: {
    id: 'dragon',
    name: "The Dragon's Domain",
    shortName: "Dragon's Domain",
    tagline: 'Ashen Peaks of the Obsidian Caldera',
    description: 'Erupting volcanic ridges, glowing lava rivers, jagged basalt spires, ancient dragon skeletons, flaming egg nests, and wyverns circling a burning sky.',
    centerX: 228,
    centerZ: -205,
    radius: 145,
    spawnX: 184,
    spawnY: 18.0,
    spawnZ: -144,
    spawnYaw: -0.68,
    accentHex: '#ff6933',
    mapColor: '#7a3426',
    defaultWeather: 'clear',
  },
  frozen: {
    id: 'frozen',
    name: 'The Frozen North',
    shortName: 'Frozen North',
    tagline: 'Endless Glaciers & Frostbound Keeps',
    description: 'Towering alpine ice peaks, a broad frozen mirror lake, abandoned Viking timber longhouses, a crystalline glacier citadel, and shimmering auroras.',
    centerX: -16,
    centerZ: -268,
    radius: 150,
    spawnX: -22,
    spawnY: FROZEN_LAKE_Y,
    spawnZ: -196,
    spawnYaw: 0.04,
    accentHex: '#8dd8ff',
    mapColor: '#c9ddeb',
    defaultWeather: 'snow',
  },
  desert: {
    id: 'desert',
    name: 'The Lost Desert Empire',
    shortName: 'Lost Desert',
    tagline: 'Golden Dunes of the Sun Kings',
    description: 'Sweeping sunlit dunes cradling colossal gold-capped Great Pyramids, half-buried colonnaded cities, towering colossus statues, and a hidden palm oasis.',
    centerX: 182,
    centerZ: 226,
    radius: 150,
    spawnX: 138,
    spawnY: 12.5,
    spawnZ: 223,
    spawnYaw: -1.52,
    accentHex: '#f0be59',
    mapColor: '#c9a15a',
    defaultWeather: 'clear',
  },
  sunken: {
    id: 'sunken',
    name: 'The Sunken Kingdom',
    shortName: 'Sunken Kingdom',
    tagline: 'Abyssal Palaces Beneath the Tide',
    description: 'A luminous underwater civilization of pearl marble domes, glowing coral forests, shattered aqueducts, gilded treasures, and gliding deep-sea manta rays.',
    centerX: -190,
    centerZ: 222,
    radius: 145,
    spawnX: -192,
    spawnY: -18.5,
    spawnZ: 248,
    spawnYaw: 0,
    accentHex: '#2ee6d0',
    mapColor: '#1e6e85',
    defaultWeather: 'clear',
  },
  shadow: {
    id: 'shadow',
    name: 'The Shadow Lands',
    shortName: 'Shadow Lands',
    tagline: 'Blighted Wastes of the Shattered Crown',
    description: 'Dark volcanic hills veiled in eerie mist, enormous dead trees, a ruined Gothic citadel pulsing with arcane flame, cursed huts, and crumbled colossi.',
    centerX: -236,
    centerZ: -210,
    radius: 145,
    spawnX: -214,
    spawnY: 19.0,
    spawnZ: -186,
    spawnYaw: 0.72,
    accentHex: '#a97bff',
    mapColor: '#3f3552',
    defaultWeather: 'fog',
  },
};

function makeLandmark(
  id: string,
  region: RegionId,
  name: string,
  category: LandmarkDef['category'],
  x: number,
  z: number,
  lore: string,
  opts?: { y?: number; yaw?: number; isFastTravel?: boolean; discoverRadius?: number },
): LandmarkDef {
  return {
    id,
    region,
    name,
    category,
    x,
    y: opts?.y ?? Number(sampleTerrainHeight(x, z).toFixed(1)),
    z,
    yaw: opts?.yaw,
    discoverRadius: opts?.discoverRadius ?? 28,
    lore,
    isFastTravel: opts?.isFastTravel ?? false,
  };
}

export const LANDMARKS: LandmarkDef[] = [
  // 1. Kingdom of Eldoria (6)
  makeLandmark('eldoria_terrace', 'eldoria', 'Sunstone Proving Terrace', 'shrine', 0, 98, 'Ancient elemental circle gazing north across the sovereign river toward Eldoria.', { y: 15, yaw: 0, isFastTravel: true, discoverRadius: 34 }),
  makeLandmark('eldoria_bridge', 'eldoria', 'Sovereign Grand Bridge', 'wonder', 0, 67, 'Triple-arched limestone span linking the outer farms to the royal gatehouse.', { y: 16 }),
  makeLandmark('eldoria_gate', 'eldoria', 'Highgate Bastion', 'fortress', 0, 46, 'Twin bell-towers and iron portcullis guarding the southern road for eight centuries.', { y: 14 }),
  makeLandmark('eldoria_market', 'eldoria', 'Lantern Market Square', 'settlement', -22, 16, 'Colorful awnings where travelers trade northern amber, desert silk, and sky glass.', { y: 14 }),
  makeLandmark('eldoria_citadel', 'eldoria', 'Citadel of Eldoria', 'capital', 0, -24, 'The gleaming royal palace and cathedral spire rising beneath the frozen peaks.', { y: 22, yaw: Math.PI, isFastTravel: true }),
  makeLandmark('eldoria_farms', 'eldoria', 'Goldenbrook Wheatfields', 'settlement', 48, 88, 'Irrigated sunlit terraces feeding the capital walls.', {}),

  // 2. Ancient Whispering Forest (6)
  makeLandmark('forest_temple', 'forest', 'Mossbound Whisper Temple', 'temple', -232, 18, 'Overgrown sanctuary pulsing with azure ley-vines beneath the tallest boughs.', { y: 12, yaw: 0.65, isFastTravel: true, discoverRadius: 34 }),
  makeLandmark('forest_waterfall', 'forest', 'Silverveil Cascade', 'wonder', -182, -46, 'Crystal spring pouring from a mossy forest bluff into a glowing turquoise pool.', {}),
  makeLandmark('forest_hamlet', 'forest', 'Hollowbough Hamlet', 'settlement', -272, 46, 'Abandoned timber stilt-dwellings lashed around ancient buttress roots.', {}),
  makeLandmark('forest_mushrooms', 'forest', 'Lumen Cap Glade', 'wonder', -208, 68, 'Towering bioluminescent azure and violet fungi illuminating the forest fog.', {}),
  makeLandmark('forest_elder_tree', 'forest', 'Heartwood World-Tree', 'shrine', -266, -24, 'A colossal trunk rising nearly ninety meters above the whispering mist.', {}),
  makeLandmark('forest_cave', 'forest', 'Rootvault Grotto', 'cave', -164, 48, 'Hidden limestone hollow veiled behind hanging emerald vines.', {}),

  // 3. The Floating Islands (6)
  makeLandmark('floating_sanctum', 'floating', 'Aethelgard Sky Temple', 'temple', 192, 4, 'Marble sanctuary suspended above the clouds where ancient sky-mages studied the winds.', { y: 78, yaw: 0, isFastTravel: true, discoverRadius: 36 }),
  makeLandmark('floating_updraft', 'floating', 'Zephyr Ascension Bluff', 'shrine', 132, 14, 'Roaring vertical wind altar lifting travelers directly up to the Floating Islands.', { y: 16.5, yaw: -1.4, isFastTravel: true }),
  makeLandmark('floating_west_isle', 'floating', 'Westwind Lantern Isle', 'settlement', 126, -18, 'Outpost terrace anchored by a swaying timber sky-bridge.', { y: 72 }),
  makeLandmark('floating_east_isle', 'floating', 'Crystalspire Crown', 'wonder', 258, -16, 'Cluster of colossal levitating aether shards humming with stored lightning.', { y: 84 }),
  makeLandmark('floating_north_falls', 'floating', 'Cloudpour Cataract', 'wonder', 194, -64, 'An eternal spring spilling straight into the endless sky below.', { y: 94 }),
  makeLandmark('floating_high_citadel', 'floating', 'Eyrie of the Sky Rocs', 'ruin', 244, 46, 'Highest shattered plinth watched over by giant winged predators.', { y: 108 }),

  // 4. The Dragon's Domain (6)
  makeLandmark('dragon_approach', 'dragon', 'Wyrmbone Causeway', 'ruin', 188, -148, 'Charred obsidian road spanned by the bleached ribs of an ancient elder dragon.', { y: 18, yaw: -0.68, isFastTravel: true, discoverRadius: 34 }),
  makeLandmark('dragon_volcano', 'dragon', 'Mount Ignis Caldera', 'wonder', 248, -238, 'Blistering magma heart crowning the volcanic peaks of the northeast.', { y: Number((getCalderaLavaY() + 14).toFixed(1)), isFastTravel: true, discoverRadius: 42 }),
  makeLandmark('dragon_nests', 'dragon', 'Emberclutch Roost', 'wonder', 206, -196, 'Volcanic stone nests cradling incandescent amber dragon eggs.', {}),
  makeLandmark('dragon_cave', 'dragon', 'Cindermaw Cavern', 'cave', 274, -172, 'Scorched basalt arch descending beneath the magma shelf.', {}),
  makeLandmark('dragon_lava_fork', 'dragon', 'Molten River Crossing', 'wonder', 162, -138, 'Fissured gorge where dual streams of liquid fire carve through black stone.', {}),
  makeLandmark('dragon_fort', 'dragon', 'Ashen Watch Bastion', 'fortress', 142, -206, 'Ruined iron-banded tower built to track wyvern flights.', {}),

  // 5. The Frozen North (6)
  makeLandmark('frozen_lake', 'frozen', 'Mirrorfrost Lake', 'wonder', -18, -214, 'Sheet of pale glacial mirror ice framed by snow-laden northern pines.', { y: 0.3, yaw: 0.04, isFastTravel: true, discoverRadius: 38 }),
  makeLandmark('frozen_citadel', 'frozen', 'Glaciercrown Fortress', 'fortress', -24, -292, 'Jagged spires of pale ice and granite surveying the whole northern expanse.', { y: 28, yaw: 0, isFastTravel: true }),
  makeLandmark('frozen_village', 'frozen', 'Skaldhearth Settlement', 'settlement', -82, -218, 'Weathered Viking-style timber longhouses with curved gables and dying braziers.', { y: 13.5 }),
  makeLandmark('frozen_cave', 'frozen', 'Frostvein Ice Cave', 'cave', 48, -242, 'Translucent blue glacial vault glittering with frozen pillars.', {}),
  makeLandmark('frozen_ruins', 'frozen', 'Buried Pillar Circle', 'ruin', -112, -268, 'Pre-imperial granite arches half-swallowed by centuries of snowfall.', {}),
  makeLandmark('frozen_pass', 'frozen', 'Northwatch High Pass', 'shrine', -12, -130, 'Wind-scoured canyon dividing sunlit Eldoria from the eternal snows.', {}),

  // 6. The Lost Desert Empire (6)
  makeLandmark('desert_pyramids', 'desert', 'Pyramids of Sol-Khem', 'capital', 196, 228, 'Three colossal terraced limestone monuments crowned in gleaming solar gold.', { y: 12.5, yaw: -1.35, isFastTravel: true, discoverRadius: 42 }),
  makeLandmark('desert_oasis', 'desert', 'Emerald Veil Oasis', 'settlement', 118, 208, 'Hidden turquoise lagoon ringed by swaying date palms and merchant pavilions.', { y: 1.5, yaw: -1.4, isFastTravel: true }),
  makeLandmark('desert_colossi', 'desert', 'Twin Gates of the Sun Kings', 'wonder', 156, 224, 'Monumental sandstone guardian statues flanking the royal dune avenue.', {}),
  makeLandmark('desert_buried_city', 'desert', 'Sandswept Colonnade', 'ruin', 246, 178, 'Rooftops and fluted pillars of a swallowed empire piercing the dunes.', {}),
  makeLandmark('desert_tomb', 'desert', 'Crypt of the Gilded Star', 'cave', 228, 286, 'Shadowed underground tomb portal framed in carved sandstone relief.', {}),
  makeLandmark('desert_obelisk', 'desert', 'Meridian Sun Needle', 'shrine', 96, 146, 'Weathered golden obelisk marking the start of the southern caravan road.', {}),

  // 7. The Sunken Kingdom (6)
  makeLandmark('sunken_palace', 'sunken', 'Palace of Thalassor', 'capital', -192, 214, 'Luminous submerged pearl citadel resting twenty meters beneath the turquoise sea.', { y: -18, yaw: 0, isFastTravel: true, discoverRadius: 40 }),
  makeLandmark('sunken_coral', 'sunken', 'Prism Coral Forest', 'wonder', -144, 198, 'Towering bioluminescent reefs swarming with gliding underwater rays.', { y: -18 }),
  makeLandmark('sunken_temple', 'sunken', 'Sanctum of the Trident', 'temple', -244, 192, 'Ring of unbroken sea-marble columns sheltering a radiant abyssal pearl.', { y: -18 }),
  makeLandmark('sunken_aqueduct', 'sunken', 'Drowned Aqueduct', 'ruin', -172, 266, 'Shattered stone arches draped in glowing kelp along the trench floor.', { y: -18 }),
  makeLandmark('sunken_vault', 'sunken', 'Sovereign Treasure Vault', 'shrine', -222, 258, 'Overflowing gilded chests scattered across sunken mosaic flagstones.', { y: -18 }),
  makeLandmark('sunken_shore', 'sunken', 'Tidebreak Overlook', 'wonder', -112, 134, 'Coastal shelf sloping smoothly down toward the shimmering drowned domes.', {}),

  // 8. The Shadow Lands (6)
  makeLandmark('shadow_citadel', 'shadow', 'Dreadspire Ruined Keep', 'fortress', -238, -212, 'Shattered Gothic fortress surrounding a swirling violet-emerald arcane rift.', { y: 19, yaw: 0.72, isFastTravel: true, discoverRadius: 38 }),
  makeLandmark('shadow_village', 'shadow', 'Hollowwick Cursed Village', 'settlement', -182, -166, 'Crooked blackened timber cottages lit only by pale spectral lanterns.', {}),
  makeLandmark('shadow_deadwood', 'shadow', 'Grove of Petrified Giants', 'wonder', -286, -182, 'Enormous gnarled dead trees clawing toward the bruised twilight sky.', {}),
  makeLandmark('shadow_colossus', 'shadow', 'Fallen Warden Statue', 'ruin', -208, -264, 'Shattered stone monarch kneeling half-buried inside ash-choked strata.', {}),
  makeLandmark('shadow_obelisk', 'shadow', 'Ring of Bound Obelisks', 'shrine', -276, -254, 'Cracked dark monoliths suspended in slow rotation above a cursed fissure.', {}),
  makeLandmark('shadow_crypt', 'shadow', 'Umbral Barrow Gate', 'cave', -148, -206, 'Iron-rimmed crypt doorway exhaling dense black mist into the valley.', {}),
];

export function formatTimeOfDay(hours: number): string {
  const wrapped = ((hours % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getCardinalBearing(yawRad: number): { headingDeg: number; cardinal: string } {
  // Engine convention: camYaw = 0 faces -Z (North = 0°), turning right (-camYaw) increases heading toward East (90°)
  const rawDeg = ((-yawRad * 180) / Math.PI) % 360;
  const headingDeg = Math.round((rawDeg + 360) % 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(headingDeg / 45) % 8;
  return { headingDeg, cardinal: dirs[idx] };
}

export function computeTerrainVertexColor(
  x: number,
  z: number,
  height: number,
  slopeY: number, // normal.y (1 = flat, 0 = vertical cliff)
): [number, number, number] {
  const w = computeGroundBiomeWeights(x, z);
  const n = fbm2D(x * 0.032 + 5, z * 0.032 - 3, 3);
  const fine = noise2D(x * 0.12 - 3.4, z * 0.12 + 7.1);
  const macro = fbm2D(x * 0.009 - 12, z * 0.009 + 8, 2);
  const shade = 0.78 + n * 0.24 + (macro - 0.5) * 0.16 + (fine - 0.5) * 0.08;

  // Grounded naturalistic AAA fantasy biome albedos (sRGB 0..1, free of neon/plastic saturation)
  let r =
    (0.30 * w.eldoria +
      0.13 * w.forest +
      0.19 * w.dragon +
      0.79 * w.frozen +
      0.76 * w.desert +
      0.17 * w.sunken +
      0.20 * w.shadow) *
    shade;
  let g =
    (0.41 * w.eldoria +
      0.25 * w.forest +
      0.15 * w.dragon +
      0.85 * w.frozen +
      0.61 * w.desert +
      0.39 * w.sunken +
      0.18 * w.shadow) *
    shade;
  let b =
    (0.20 * w.eldoria +
      0.19 * w.forest +
      0.14 * w.dragon +
      0.90 * w.frozen +
      0.38 * w.desert +
      0.44 * w.sunken +
      0.23 * w.shadow) *
    shade;

  // Natural Eldoria meadow wildflowers & clover mottling
  if (w.eldoria > 0.4 && slopeY > 0.88 && height > 4) {
    const patch = smoothstep(0.56, 0.76, n);
    r = lerp(r, 0.36 * shade, patch * 0.35 * w.eldoria);
    g = lerp(g, 0.45 * shade, patch * 0.35 * w.eldoria);
    b = lerp(b, 0.18 * shade, patch * 0.35 * w.eldoria);
  }

  // Damp forest humus & subtle bioluminescent mycelium veins (natural, not flat cyan splodges)
  if (w.forest > 0.32) {
    const humus = smoothstep(0.32, 0.54, n) * w.forest;
    r = lerp(r, 0.14 * shade, humus * 0.38);
    g = lerp(g, 0.21 * shade, humus * 0.38);
    b = lerp(b, 0.13 * shade, humus * 0.38);
    if (n > 0.66) {
      const glow = (n - 0.66) * 2.1 * w.forest;
      r = lerp(r, 0.13, glow * 0.42);
      g = lerp(g, 0.54, glow * 0.42);
      b = lerp(b, 0.52, glow * 0.46);
    }
  }

  // Wind-rippled desert sand striations & darker compacted dune troughs
  if (w.desert > 0.3 && height > 1.5) {
    const ripple = Math.sin(x * 0.28 + z * 0.19 + n * 5.2) * 0.5 + 0.5;
    const band = (ripple - 0.5) * 0.08 * w.desert;
    r += band;
    g += band * 0.84;
    b += band * 0.52;
  }

  // Sun-kissed golden limestone beaches / riverbanks + wet darker shoreline moisture apron
  if (height > -3.5 && height < 2.9 && w.sunken < 0.65 && w.frozen < 0.55 && w.dragon < 0.45) {
    const beach = 1 - Math.abs(height - 0.4) / 3.3;
    r = lerp(r, 0.76 * (0.9 + fine * 0.14), beach * 0.68);
    g = lerp(g, 0.68 * (0.9 + fine * 0.14), beach * 0.68);
    b = lerp(b, 0.49 * (0.9 + fine * 0.14), beach * 0.68);
  }
  if (height > -1.8 && height < 1.55 && w.sunken < 0.6 && w.frozen < 0.55) {
    const wet = (1 - smoothstep(0.15, 1.55, height)) * smoothstep(-1.8, -0.1, height);
    r *= 1 - wet * 0.28;
    g *= 1 - wet * 0.26;
    b *= 1 - wet * 0.24;
  }

  // Emerald grass rim cradling the hidden Desert Oasis
  const dOasis = Math.hypot(x - 118, z - 208);
  if (dOasis < 36) {
    const om = (1 - smoothstep(14, 36, dOasis)) * smoothstep(-0.6, 1.8, height);
    r = lerp(r, 0.24 * shade, om * 0.85);
    g = lerp(g, 0.49 * shade, om * 0.85);
    b = lerp(b, 0.23 * shade, om * 0.85);
  }

  // Pale crystal-blue frozen lake floor
  const dLake = Math.hypot(x + 18, z + 214);
  if (dLake < 46) {
    const lm = 1 - smoothstep(28, 46, dLake);
    r = lerp(r, 0.62, lm);
    g = lerp(g, 0.84, lm);
    b = lerp(b, 0.94, lm);
  }

  // Warm paved/compacted roads with worn earth center & dusty shoulders
  const road = isOnMajorRoad(x, z);
  if (road > 0.01 && height > 1.2) {
    const rut = smoothstep(0.35, 0.95, road) * (0.92 + fine * 0.16);
    const rr = (w.dragon > 0.45 || w.shadow > 0.45 ? 0.28 : w.desert > 0.45 ? 0.72 : 0.64) * rut;
    const rg = (w.dragon > 0.45 || w.shadow > 0.45 ? 0.25 : w.desert > 0.45 ? 0.61 : 0.58) * rut;
    const rb = (w.dragon > 0.45 || w.shadow > 0.45 ? 0.26 : w.desert > 0.45 ? 0.44 : 0.48) * rut;
    r = lerp(r, rr, road * 0.78);
    g = lerp(g, rg, road * 0.78);
    b = lerp(b, rb, road * 0.78);
  }

  // Warm Eldoria inner plaza stone tint
  const dPlaza = Math.hypot(x, z - 8);
  if (dPlaza < 54 && height > 8) {
    const pm = (1 - smoothstep(42, 54, dPlaza)) * 0.74;
    r = lerp(r, 0.69 * (0.94 + fine * 0.1), pm);
    g = lerp(g, 0.64 * (0.94 + fine * 0.1), pm);
    b = lerp(b, 0.55 * (0.94 + fine * 0.1), pm);
  }

  // Steep mountain cliff rock strata exposure (subtle elevation banding)
  const cliff = smoothstep(0.84, 0.55, slopeY);
  if (cliff > 0.01) {
    const strata = 0.86 + Math.sin(height * 0.85 + n * 4.0) * 0.14;
    const cr = (w.dragon > 0.4 ? 0.15 : w.desert > 0.5 ? 0.60 : w.shadow > 0.45 ? 0.18 : 0.41) * strata;
    const cg = (w.dragon > 0.4 ? 0.13 : w.desert > 0.5 ? 0.46 : w.shadow > 0.45 ? 0.17 : 0.42) * strata;
    const cb = (w.dragon > 0.4 ? 0.14 : w.desert > 0.5 ? 0.33 : w.shadow > 0.45 ? 0.21 : 0.46) * strata;
    r = lerp(r, cr * shade, cliff * 0.88);
    g = lerp(g, cg * shade, cliff * 0.88);
    b = lerp(b, cb * shade, cliff * 0.88);
  }

  // High-altitude snowcaps on Eldoria's northern mountain backdrop & Frozen North peaks
  if (height > 44 && w.dragon < 0.38 && w.desert < 0.4) {
    const snow = smoothstep(44, 66, height) * smoothstep(0.45, 0.74, slopeY);
    r = lerp(r, 0.90, snow);
    g = lerp(g, 0.94, snow);
    b = lerp(b, 0.98, snow);
  }

  // Volcanic soot rim & glowing ember edges along Dragon's Domain lava fissures & caldera
  if (w.dragon > 0.25) {
    const lf = lavaChannelFactor(x, z);
    if (lf > 0.02 && lf <= 0.12) {
      const soot = smoothstep(0.02, 0.12, lf);
      r = lerp(r, 0.08, soot * 0.65);
      g = lerp(g, 0.06, soot * 0.65);
      b = lerp(b, 0.06, soot * 0.65);
    } else if (lf > 0.12) {
      const heat = smoothstep(0.12, 0.75, lf);
      r = lerp(r, 0.98, heat);
      g = lerp(g, 0.34, heat * 0.92);
      b = lerp(b, 0.06, heat * 0.92);
    }
  }

  // Deep ocean & Sunken Kingdom turquoise seabed tint
  if (height < -4) {
    const depth = smoothstep(-4, -22, height);
    r = lerp(r, 0.14 + w.sunken * 0.08, depth * 0.65);
    g = lerp(g, 0.36 + w.sunken * 0.14, depth * 0.65);
    b = lerp(b, 0.46 + w.sunken * 0.14, depth * 0.65);
  }

  return [
    Math.max(0.03, Math.min(1, r)),
    Math.max(0.03, Math.min(1, g)),
    Math.max(0.03, Math.min(1, b)),
  ];
}
