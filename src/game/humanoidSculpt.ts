import * as THREE from 'three';
import type { CharacterTexturePack, EyeTone, FaceVariant } from './characterTextures';

export type HeadSculptArchetype = 'male' | 'elder' | 'female' | 'heavy_male' | 'gaunt_king';
export type TorsoBuild =
  | 'athletic_male'
  | 'athletic_female'
  | 'heavy_male'
  | 'elder_robe'
  | 'towering_king';

export interface HairStyleSpec {
  style:
    | 'tousled_warrior'
    | 'elder_sage'
    | 'silver_guardian'
    | 'drakon_commander'
    | 'malakor_monarch'
    | 'jarl_braided'
    | 'reaver_windswept'
    | 'short_soldier'
    | 'hooded';
  hairHex: string;
  beardHex?: string;
}

export interface RealisticHeadResult {
  group: THREE.Group;
  leftLid: THREE.Mesh;
  rightLid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  mouthShadow: THREE.Mesh;
  blinkOffset: number;
  crownGroup?: THREE.Group;
}

export interface RealisticDragonResult {
  neckGroup: THREE.Group;
  jawGroup: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  leftWingOuter: THREE.Group;
  rightWingOuter: THREE.Group;
  tailSegments: THREE.Group[];
  bodyEmissiveMats: THREE.MeshStandardMaterial[];
}

function gauss(d: number, sigma: number): number {
  const n = d / sigma;
  return Math.exp(-0.5 * n * n);
}

/**
 * Pure procedural vertex-sculpted anatomical human cranium and face.
 * Frontal face maps directly to -Z (UV u = 0.5, v = 0.5); UV seam is tucked behind at +Z.
 */
export function createAnatomicalHeadGeometry(archetype: HeadSculptArchetype): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 28, 22, Math.PI / 2, Math.PI * 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  const isFemale = archetype === 'female';
  const isHeavy = archetype === 'heavy_male';
  const isGaunt = archetype === 'gaunt_king' || archetype === 'elder';

  const scaleX = isFemale ? 0.72 : isHeavy ? 0.81 : isGaunt ? 0.71 : 0.76;
  const scaleY = isFemale ? 1.01 : isGaunt ? 1.07 : 1.04;
  const scaleZ = isFemale ? 0.84 : isHeavy ? 0.91 : 0.88;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    let x = ux * scaleX;
    let y = uy * scaleY;
    let z = uz * scaleZ;

    // Slight cranial elongation toward the back occiput (+Z, upper half)
    if (uz > 0.05 && uy > -0.1) {
      z += uz * gauss(uy - 0.34, 0.42) * 0.14;
      x *= 1 + gauss(uy - 0.28, 0.38) * 0.05;
    }

    // Taper lower jaw & face width naturally from temple down to chin
    if (uy < 0.04) {
      const t = Math.min(1, (-uy + 0.04) / 1.04);
      const jawHold = isHeavy ? 0.34 : isFemale ? 0.5 : isGaunt ? 0.54 : 0.42;
      x *= 1 - t * t * jawHold;
      // Square off mandible angle slightly for adult male / commander
      const angleLobe = gauss(uy + 0.54, 0.18) * gauss(Math.abs(ux) - 0.56, 0.22);
      x += Math.sign(ux) * angleLobe * (isHeavy ? 0.11 : isFemale ? -0.02 : 0.055);
      // Sub-jaw tuck into the neck at the very bottom
      if (uy < -0.74 && uz > -0.35) {
        y += (-0.74 - uy) * 0.28;
      }
    }

    // Frontal facial anatomy relief (facing -Z)
    if (uz < 0.08) {
      const frontMask = Math.max(0, Math.min(1, (-uz + 0.08) / 0.5));
      // Subtle organic natural asymmetry (~1.6%)
      const asym = 1 + 0.016 * Math.sin(uy * 4.1 + ux * 2.3);
      const yaw = Math.atan2(-ux, -uz); // 0 dead center; ±0.38 rad at eyes
      const absYaw = Math.abs(yaw);

      // Gentle vertical flattening of the facial plane so it reads like a human skull, not a ball
      z += frontMask * gauss(absYaw, 0.58) * gauss(uy + 0.02, 0.58) * 0.068;

      // Forehead slope
      const forehead = frontMask * gauss(uy - 0.48, 0.24) * gauss(absYaw, 0.52);
      z -= forehead * (isFemale ? 0.045 : 0.025);

      // Supraorbital brow ridge
      const browHeight = isFemale ? 0.036 : isHeavy ? 0.082 : 0.062;
      const brow = frontMask * gauss(uy - 0.21, 0.09) * gauss(absYaw - 0.22, 0.28);
      z -= brow * browHeight * asym;

      // Recessed orbital eye sockets (centered around yaw = ±0.38, y ≈ 0.08)
      const eyeSocket = frontMask * gauss(absYaw - 0.36, 0.17) * gauss(uy - 0.06, 0.125);
      z += eyeSocket * (isGaunt ? 0.145 : 0.115);

      // Zygomatic cheekbones
      const cheek = frontMask * gauss(absYaw - 0.56, 0.21) * gauss(uy + 0.14, 0.15);
      z -= cheek * (isGaunt ? 0.092 : isFemale ? 0.068 : 0.062);
      x += Math.sign(ux) * cheek * (isGaunt ? 0.065 : 0.045);

      // Hollow buccal cheek planes under zygomatic arch (strong for Malakor & Auren)
      const hollow = frontMask * gauss(absYaw - 0.48, 0.19) * gauss(uy + 0.42, 0.16);
      z += hollow * (isGaunt ? 0.095 : isHeavy ? 0.035 : 0.048);
      x -= Math.sign(ux) * hollow * (isGaunt ? 0.052 : 0.022);

      // Projected nasal bridge + nasal tip + flared nostrils (strictly along -Z!)
      const bridge = frontMask * gauss(absYaw, 0.105) * gauss(uy + 0.04, 0.175);
      const noseTip = frontMask * gauss(absYaw, 0.12) * gauss(uy + 0.2, 0.082);
      const alae = frontMask * gauss(absYaw - 0.135, 0.065) * gauss(uy + 0.225, 0.058);
      const underNose = frontMask * gauss(absYaw, 0.14) * gauss(uy + 0.305, 0.042);
      const noseProj = isFemale ? 0.155 : isHeavy ? 0.195 : 0.185;
      z -= bridge * (noseProj * 0.62) + noseTip * noseProj + alae * (noseProj * 0.42);
      z += underNose * 0.055;
      y -= noseTip * 0.028;

      // Subtle philtrum dimple
      const philtrum = frontMask * gauss(absYaw, 0.05) * gauss(uy + 0.34, 0.045);
      z += philtrum * 0.022;

      // Contoured upper & lower lips with parting groove
      const mouthMask = gauss(absYaw, 0.22);
      const upperLip = frontMask * mouthMask * gauss(uy + 0.395, 0.038);
      const lipPart = frontMask * mouthMask * gauss(uy + 0.432, 0.02);
      const lowerLip = frontMask * mouthMask * gauss(uy + 0.47, 0.044);
      const lipFull = isFemale ? 1.18 : 0.96;
      z -= upperLip * 0.062 * lipFull + lowerLip * 0.058 * lipFull;
      z += lipPart * 0.046;

      // Labiomental sulcus indentation between lower lip and chin
      const sulcus = frontMask * gauss(absYaw, 0.2) * gauss(uy + 0.56, 0.055);
      z += sulcus * 0.052;

      // Defined protruding chin
      const chin = frontMask * gauss(absYaw, isFemale ? 0.18 : 0.24) * gauss(uy + 0.72, 0.14);
      z -= chin * (isFemale ? 0.095 : isHeavy ? 0.145 : 0.128);
      y -= chin * (isGaunt ? 0.07 : 0.048);
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < norm.count; i++) {
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    if (!Number.isFinite(nx + ny + nz) || Math.hypot(nx, ny, nz) < 0.01) {
      norm.setXYZ(i, 0, pos.getY(i) >= 0 ? 1 : -1, 0);
    }
  }
  norm.needsUpdate = true;
  return geo;
}

/**
 * Smooth anatomically contoured torso geometry with elliptical non-uniform cross-sections
 * (broad shoulders/clavicles, pectoral sweep, narrow waist, natural hip flare, spine curve).
 */
export function createMuscularTorsoGeometry(
  build: TorsoBuild,
  height = 0.62,
  radialSegs = 18,
  heightSegs = 12,
): THREE.BufferGeometry {
  // Slice tuples: [t (0=bottom..1=top), halfWidthX, halfDepthZ, zCenterOffset]
  const profiles: Record<TorsoBuild, [number, number, number, number][]> = {
    athletic_male: [
      [0.0, 0.175, 0.125, 0.01],
      [0.16, 0.165, 0.118, 0.015],
      [0.34, 0.182, 0.128, 0.008],
      [0.54, 0.228, 0.156, -0.006],
      [0.72, 0.268, 0.168, -0.014],
      [0.88, 0.242, 0.142, 0.0],
      [1.0, 0.112, 0.098, 0.006],
    ],
    athletic_female: [
      [0.0, 0.178, 0.126, 0.016],
      [0.18, 0.138, 0.104, 0.02],
      [0.38, 0.152, 0.112, 0.006],
      [0.58, 0.194, 0.144, -0.016],
      [0.74, 0.214, 0.132, -0.008],
      [0.89, 0.192, 0.112, 0.002],
      [1.0, 0.094, 0.084, 0.005],
    ],
    heavy_male: [
      [0.0, 0.215, 0.158, 0.01],
      [0.18, 0.212, 0.156, 0.01],
      [0.38, 0.242, 0.176, 0.0],
      [0.6, 0.298, 0.205, -0.016],
      [0.78, 0.326, 0.208, -0.018],
      [0.91, 0.285, 0.174, -0.004],
      [1.0, 0.136, 0.118, 0.006],
    ],
    elder_robe: [
      [0.0, 0.245, 0.21, 0.01],
      [0.2, 0.215, 0.175, 0.012],
      [0.45, 0.205, 0.16, 0.005],
      [0.7, 0.232, 0.164, -0.008],
      [0.88, 0.215, 0.14, -0.01],
      [1.0, 0.108, 0.096, 0.0],
    ],
    towering_king: [
      [0.0, 0.205, 0.148, 0.012],
      [0.18, 0.188, 0.138, 0.014],
      [0.4, 0.228, 0.162, 0.0],
      [0.64, 0.305, 0.198, -0.018],
      [0.8, 0.338, 0.202, -0.02],
      [0.92, 0.295, 0.168, -0.004],
      [1.0, 0.128, 0.11, 0.004],
    ],
  };

  const keys = profiles[build];
  const sampleProfile = (t: number): [number, number, number] => {
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i];
      const b = keys[i + 1];
      if (t >= a[0] && t <= b[0]) {
        const u = (t - a[0]) / Math.max(1e-5, b[0] - a[0]);
        const s = u * u * (3 - 2 * u);
        return [
          a[1] + (b[1] - a[1]) * s,
          a[2] + (b[2] - a[2]) * s,
          a[3] + (b[3] - a[3]) * s,
        ];
      }
    }
    const last = keys[keys.length - 1];
    return [last[1], last[2], last[3]];
  };

  const geo = new THREE.CylinderGeometry(1, 1, height, radialSegs, heightSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const r = Math.hypot(px, pz);
    const t = Math.max(0, Math.min(1, py / height + 0.5));
    const [rx, rz, zOff] = sampleProfile(t);
    if (r < 1e-4) {
      pos.setXYZ(i, 0, py, zOff);
      continue;
    }
    const nx = px / r;
    const nz = pz / r;
    // Slight sculptural breastplate ridge in front (-Z) & spine indentation in back (+Z)
    let frontRidge = 0;
    if (nz < 0 && t > 0.38 && t < 0.86) {
      const ridgeStrength = build === 'elder_robe' ? 0.008 : 0.022;
      frontRidge = Math.pow(-nz, 3) * Math.sin(((t - 0.38) / 0.48) * Math.PI) * ridgeStrength;
    }
    const spineGroove = nz > 0.7 && t > 0.18 && t < 0.85 ? (nz - 0.7) * 0.028 : 0;
    pos.setXYZ(i, nx * rx * r, py, nz * rz * r + zOff - frontRidge - spineGroove);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Smooth tapered anatomical limb geometry centered on Y = 0 (spans -length/2 to +length/2). */
export function createLatheLimbGeometry(
  radii: [number, number][],
  length: number,
  radialSegs = 14,
): THREE.BufferGeometry {
  const pts = radii.map(([t, r]) => new THREE.Vector2(Math.max(0.003, r), (t - 0.5) * length));
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.computeVertexNormals();
  return geo;
}

/** Realistic beveled double-edged fullered medieval sword aligned pointing toward -Z from hilt origin. */
export function createRealisticBladeGeometry(length: number, baseHalfW: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-baseHalfW, 0);
  shape.lineTo(-baseHalfW * 0.72, length * 0.78);
  shape.lineTo(0, length);
  shape.lineTo(baseHalfW * 0.72, length * 0.78);
  shape.lineTo(baseHalfW, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: baseHalfW * 0.24,
    bevelSegments: 2,
    steps: 1,
  });
  geo.translate(0, 0, -0.006);
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Curved heraldic heater/kite shield facing outward along -Z from its inner strap handle. */
export function createKiteShieldGeometry(width: number, height: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw * 0.92, hh);
  shape.quadraticCurveTo(0, hh * 1.08, hw * 0.92, hh);
  shape.lineTo(hw, hh * 0.32);
  shape.quadraticCurveTo(hw * 0.84, -hh * 0.44, 0, -hh);
  shape.quadraticCurveTo(-hw * 0.84, -hh * 0.44, -hw, hh * 0.32);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  // Slight authentic cylindrical boss curvature wrapping the forearm
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setZ(i, z + (x * x) * 0.45);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Helper to create a curved tapered ribbon-like hair lock along a 3D CatmullRomCurve3. */
function createHairLockGeometry(
  points: [number, number, number][],
  baseRadius: number,
  tipRadius: number,
  flatZ = 0.52,
  tubularSegs = 8,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const radialSegs = 6;
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const p = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const radius = baseRadius * (1 - t) + tipRadius * t;
    const w = radius * (1 + Math.sin(t * Math.PI) * 0.25);
    const d = radius * flatZ;

    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a) * w;
      const sa = Math.sin(a) * d;
      positions.push(
        p.x + ca * B.x + sa * N.x,
        p.y + ca * B.y + sa * N.y,
        p.z + ca * B.z + sa * N.z,
      );
      uvs.push(j / radialSegs, t);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a complete photorealistic-proportion 3D human head assembly:
 * sculpted face mesh + skin subsurface sheen PBR maps + sculpted ears +
 * recessed glossy wet-cornea eyeball spheres + animated blinking upper eyelids +
 * layered strand-textured hair locks / beard / helm / gothic crown.
 */
export function buildRealisticHeadGroup(opts: {
  archetype: HeadSculptArchetype;
  faceVariant: FaceVariant;
  eyeTone: EyeTone;
  hair: HairStyleSpec;
  radius: number;
  textures: CharacterTexturePack;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  metalTrimMat?: THREE.Material;
  emissiveEyeHex?: string;
  blinkOffset?: number;
}): RealisticHeadResult {
  const {
    archetype,
    faceVariant,
    eyeTone,
    hair,
    radius,
    textures,
    geometries,
    materials,
    emissiveEyeHex,
  } = opts;
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const group = new THREE.Group();
  const faceMaps = textures.faces[faceVariant];

  // Skin material with subtle subsurface scattering sheen & high-res pore bump/roughness
  const skinMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: faceMaps.map,
      bumpMap: faceMaps.bumpMap,
      bumpScale: 0.0085,
      roughnessMap: faceMaps.roughnessMap,
      roughness: 0.82,
      metalness: 0.0,
      sheen: 0.34,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color(
        faceVariant === 'malakor' || faceVariant === 'shadow_lyra' ? '#8c7a96' : '#d98c72',
      ),
    }),
  );

  // Sculpted head mesh
  const headGeo = trackGeo(createAnatomicalHeadGeometry(archetype));
  headGeo.scale(radius, radius, radius);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  group.add(headMesh);

  // Dedicated pore-free base skin material for ears and neck so the frontal face texture never repeats on them
  const skinBaseHex: Record<FaceVariant, string> = {
    awakened: '#bc9276',
    auren: '#c29e86',
    lyra: '#cca892',
    shadow_lyra: '#a298a8',
    drakon: '#b0866c',
    malakor: '#a2988e',
    frost_jarl: '#b0988e',
    reaver: '#b8967e',
    soldier: '#b69076',
    villager: '#c09c82',
  };
  const plainSkinMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: skinBaseHex[faceVariant],
      roughness: 0.78,
      metalness: 0.0,
      sheen: 0.3,
      sheenRoughness: 0.7,
      sheenColor: new THREE.Color(
        faceVariant === 'malakor' || faceVariant === 'shadow_lyra' ? '#8c7a96' : '#d98c72',
      ),
    }),
  );

  // Subtle natural-proportion neck column merging organically into armor collar / gorget
  const neckGeo = trackGeo(
    createLatheLimbGeometry(
      [
        [0, radius * 0.62],
        [0.45, radius * 0.54],
        [1.0, radius * 0.58],
      ],
      radius * 0.88,
      14,
    ),
  );
  const neckMesh = new THREE.Mesh(neckGeo, plainSkinMat);
  neckMesh.position.set(0, -radius * 0.92, radius * 0.09);
  neckMesh.castShadow = true;
  group.add(neckMesh);

  // Sculpted ears tucked naturally along the lateral skull plane (using plainSkinMat — no repeated face texture)
  const earGeo = trackGeo(new THREE.SphereGeometry(radius * 0.2, 10, 8));
  earGeo.scale(0.32, 1.05, 0.58);
  const earX = radius * (archetype === 'female' ? 0.72 : archetype === 'heavy_male' ? 0.8 : 0.75);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, plainSkinMat);
    ear.position.set(side * earX, -radius * 0.03, radius * 0.05);
    ear.rotation.y = side * 0.28;
    ear.rotation.z = -side * 0.1;
    group.add(ear);
  }

  // Glossy wet-cornea recessed eyeballs facing -Z (phiStart = PI/2 centers iris at -Z)
  const eyeR = radius * (archetype === 'female' ? 0.108 : 0.10);
  const eyeGeo = trackGeo(new THREE.SphereGeometry(eyeR, 16, 12, Math.PI / 2, Math.PI * 2));
  const eyeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: textures.eyes[eyeTone],
      roughness: 0.18,
      metalness: 0.0,
      clearcoat: 0.52,
      clearcoatRoughness: 0.1,
      ...(emissiveEyeHex
        ? { emissive: new THREE.Color(emissiveEyeHex), emissiveIntensity: 0.72 }
        : {}),
    }),
  );

  const eyeOffX = radius * (archetype === 'female' ? 0.26 : 0.272);
  const eyeOffY = radius * 0.068;
  const eyeOffZ = -radius * (archetype === 'gaunt_king' || archetype === 'elder' ? 0.652 : 0.674);

  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-eyeOffX, eyeOffY, eyeOffZ);
  group.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(eyeOffX, eyeOffY, eyeOffZ);
  group.add(rightEye);

  // Animated upper eyelid shells and subtle sculpted lower eyelid rims for a natural almond gaze
  const lidGeo = trackGeo(
    new THREE.SphereGeometry(eyeR * 1.13, 14, 8, Math.PI / 2, Math.PI * 2, 0, Math.PI * 0.5),
  );
  const lidMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(skinBaseHex[faceVariant]).multiplyScalar(0.9),
      roughness: 0.84,
      metalness: 0.0,
    }),
  );

  const leftLid = new THREE.Mesh(lidGeo, lidMat);
  leftLid.position.set(-eyeOffX, eyeOffY + eyeR * 0.04, eyeOffZ - eyeR * 0.01);
  leftLid.rotation.x = 0.42;
  group.add(leftLid);

  const rightLid = new THREE.Mesh(lidGeo, lidMat);
  rightLid.position.set(eyeOffX, eyeOffY + eyeR * 0.04, eyeOffZ - eyeR * 0.01);
  rightLid.rotation.x = 0.42;
  group.add(rightLid);

  const lowerLidGeo = trackGeo(
    new THREE.SphereGeometry(eyeR * 1.11, 14, 8, Math.PI / 2, Math.PI * 2, Math.PI * 0.54, Math.PI * 0.46),
  );
  for (const side of [-1, 1]) {
    const lowerLid = new THREE.Mesh(lowerLidGeo, lidMat);
    lowerLid.position.set(side * eyeOffX, eyeOffY - eyeR * 0.02, eyeOffZ - eyeR * 0.005);
    lowerLid.rotation.x = -0.34;
    group.add(lowerLid);
  }

  // Subtle expressive mouth-opening shadow mesh tucked cleanly at lip parting
  const mouthGeo = trackGeo(new THREE.SphereGeometry(radius * 0.14, 10, 8));
  mouthGeo.scale(1.18, 0.38, 0.35);
  const mouthMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#211012',
      transparent: true,
      opacity: 0.0,
    }),
  );
  const mouthShadow = new THREE.Mesh(mouthGeo, mouthMat);
  mouthShadow.position.set(0, -radius * 0.425, -radius * 0.805);
  group.add(mouthShadow);

  // Layered realistic hair material mapped with fibrous strand textures
  const hairMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(hair.hairHex),
      map: textures.hairStrands.map,
      bumpMap: textures.hairStrands.bumpMap,
      bumpScale: 0.02,
      roughnessMap: textures.hairStrands.roughnessMap,
      roughness: 0.82,
      metalness: 0.02,
    }),
  );
  const beardMat = hair.beardHex
    ? trackMat(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(hair.beardHex),
          map: textures.hairStrands.map,
          bumpMap: textures.hairStrands.bumpMap,
          bumpScale: 0.024,
          roughness: 0.88,
        }),
      )
    : hairMat;

  // Sculpted 3D supraorbital brow hair tufts for expressive scowling, exertion & focus
  const browGeo = trackGeo(
    createHairLockGeometry(
      [
        [-0.12 * radius, 0, -0.02 * radius],
        [0, 0.028 * radius, -0.03 * radius],
        [0.12 * radius, -0.012 * radius, 0.015 * radius],
      ],
      0.026 * radius,
      0.012 * radius,
      0.48,
      4,
    ),
  );
  const browMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(hair.hairHex).multiplyScalar(0.88),
      roughness: 0.85,
    }),
  );
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.position.set(-eyeOffX * 0.96, eyeOffY + eyeR * 1.48, eyeOffZ - radius * 0.065);
  leftBrow.scale.x = -1;
  leftBrow.userData.baseY = leftBrow.position.y;
  group.add(leftBrow);

  const rightBrow = new THREE.Mesh(browGeo, browMat);
  rightBrow.position.set(eyeOffX * 0.96, eyeOffY + eyeR * 1.48, eyeOffZ - radius * 0.065);
  rightBrow.userData.baseY = rightBrow.position.y;
  group.add(rightBrow);

  const addLock = (
    pts: [number, number, number][],
    r0: number,
    r1: number,
    mat: THREE.Material = hairMat,
    flatZ = 0.52,
  ) => {
    const scaled = pts.map(([x, y, z]): [number, number, number] => [x * radius, y * radius, z * radius]);
    const m = new THREE.Mesh(trackGeo(createHairLockGeometry(scaled, r0 * radius, r1 * radius, flatZ)), mat);
    m.castShadow = true;
    group.add(m);
  };

  // Fitted high-resolution scalp cap pitched BACKWARD (+rotation.x) onto the crown & occiput
  const addScalpCap = (yOff = 0.24, zOff = 0.14, sx = 0.8, sy = 0.86, sz = 0.94, tiltBack = 0.42) => {
    const cap = trackGeo(new THREE.SphereGeometry(radius, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.56));
    cap.scale(sx, sy, sz);
    const m = new THREE.Mesh(cap, hairMat);
    m.position.set(0, yOff * radius, zOff * radius);
    m.rotation.x = tiltBack;
    m.castShadow = true;
    group.add(m);
  };

  // Smooth jaw-hugging contoured beard volume blending softly into the painted face stubble
  const addShortTrimmedBeard = () => {
    const chinGeo = trackGeo(createAnatomicalHeadGeometry(archetype));
    const p = chinGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const isBeardZone = vy < -0.5 && vz < 0.22 && !(vy > -0.58 && Math.abs(vx) < 0.26 && vz < -0.48);
      const depthFade = isBeardZone ? Math.min(1, (-0.5 - vy) / 0.26) : 0;
      const push = isBeardZone ? 0.996 + depthFade * 0.028 : 0.84;
      p.setXYZ(i, vx * push * radius, (vy * push - depthFade * 0.016) * radius, vz * push * radius);
    }
    chinGeo.computeVertexNormals();
    const bm = new THREE.Mesh(chinGeo, beardMat);
    group.add(bm);
  };

  let crownGroup: THREE.Group | undefined;

  if (hair.style === 'tousled_warrior') {
    addScalpCap(0.24, 0.15, 0.8, 0.86, 0.94, 0.46);
    // Natural tousled dark-brown waves rising from forehead hairline and sweeping cleanly backward
    const lockOffsets = [-0.52, -0.34, -0.15, 0.04, 0.24, 0.44, 0.56];
    for (let i = 0; i < lockOffsets.length; i++) {
      const lx = lockOffsets[i];
      const wave = (i % 2 === 0 ? 1 : -1) * 0.07;
      addLock(
        [
          [lx * 0.62, 0.8 - Math.abs(lx) * 0.14, -0.44 + Math.abs(lx) * 0.3],
          [lx * 0.9 + wave, 1.08 - Math.abs(lx) * 0.16, 0.05],
          [lx * 0.96 - wave * 0.5, 0.58, 0.72],
          [lx * 0.88, -0.22 - (i % 3) * 0.08, 0.86],
        ],
        0.22,
        0.08,
      );
    }
    // Organic side-swept hairline locks & soft tapered fringe concealing the front scalp cap edge
    addLock([[-0.42, 0.78, -0.42], [-0.72, 0.46, -0.22], [-0.77, 0.02, 0.06]], 0.15, 0.055);
    addLock([[0.42, 0.78, -0.42], [0.72, 0.46, -0.22], [0.77, 0.02, 0.06]], 0.15, 0.055);
    addLock([[-0.48, 0.64, -0.46], [-0.18, 0.71, -0.57], [0.16, 0.72, -0.57], [0.48, 0.64, -0.46]], 0.145, 0.075, hairMat, 0.42);
    addLock([[-0.32, 0.7, -0.54], [-0.46, 0.56, -0.54], [-0.58, 0.4, -0.44]], 0.105, 0.032, hairMat, 0.42);
    addLock([[-0.12, 0.72, -0.58], [0.08, 0.59, -0.62], [0.24, 0.48, -0.58]], 0.1, 0.028, hairMat, 0.4);
    addLock([[0.18, 0.71, -0.57], [0.38, 0.58, -0.54], [0.54, 0.42, -0.44]], 0.1, 0.03, hairMat, 0.42);
    // Soft jaw-hugging trimmed warrior beard blending with painted face stubble
    addShortTrimmedBeard();
  } else if (hair.style === 'elder_sage') {
    addScalpCap(0.28, 0.2, 0.78, 0.82, 0.92, 0.52);
    // Long flowing shoulder-length silver-white swept hair
    for (let i = 0; i < 9; i++) {
      const t = (i / 8) * 2 - 1;
      const side = Math.abs(t);
      addLock(
        [
          [t * 0.58, 0.8 - side * 0.18, -0.28 + side * 0.28],
          [t * 0.94, 0.56, 0.34],
          [t * 1.04, -0.42, 0.74 - side * 0.2],
          [t * 0.9, -1.48 + side * 0.28, 0.66 - side * 0.26],
        ],
        0.24,
        0.08,
      );
    }
    // Natural draping mustache & full overlapping layered silver sage beard
    addLock([[-0.02, -0.34, -0.82], [-0.26, -0.44, -0.76], [-0.44, -0.72, -0.6]], 0.12, 0.05, beardMat, 0.68);
    addLock([[0.02, -0.34, -0.82], [0.26, -0.44, -0.76], [0.44, -0.72, -0.6]], 0.12, 0.05, beardMat, 0.68);
    const beardXs = [-0.4, -0.24, -0.1, 0, 0.1, 0.24, 0.4];
    for (let i = 0; i < beardXs.length; i++) {
      const bx = beardXs[i];
      const len = 2.38 - Math.abs(bx) * 1.7;
      addLock(
        [
          [bx * 0.9, -0.48 + Math.abs(bx) * 0.16, -0.66 + Math.abs(bx) * 0.28],
          [bx * 0.72, -1.08, -0.76 + Math.abs(bx) * 0.22],
          [bx * 0.38, -len * 0.76, -0.68 + Math.abs(bx) * 0.18],
          [bx * 0.14, -len, -0.54 + Math.abs(bx) * 0.16],
        ],
        0.24,
        0.07,
        beardMat,
        0.72,
      );
    }
  } else if (hair.style === 'silver_guardian') {
    addScalpCap(0.24, 0.16, 0.77, 0.85, 0.92, 0.46);
    // Swept-back layered silver warrior hair cascading behind her shoulders
    for (let i = 0; i < 8; i++) {
      const t = (i / 7) * 2 - 1;
      const s = Math.abs(t);
      addLock(
        [
          [t * 0.5, 0.82 - s * 0.12, -0.42 + s * 0.3],
          [t * 0.84, 0.84 - s * 0.18, 0.2],
          [t * 0.86, 0.06, 0.84 - s * 0.16],
          [t * 0.62, -1.44 + s * 0.34, 0.78 - s * 0.14],
        ],
        0.22,
        0.068,
      );
    }
    // Delicate loose silver wisps framing the outer cheeks
    addLock([[-0.38, 0.76, -0.46], [-0.66, 0.3, -0.34], [-0.64, -0.36, -0.26], [-0.5, -0.92, -0.18]], 0.08, 0.024);
    addLock([[0.38, 0.76, -0.46], [0.66, 0.3, -0.34], [0.64, -0.36, -0.26], [0.5, -0.92, -0.18]], 0.08, 0.024);
  } else if (hair.style === 'drakon_commander') {
    addScalpCap(0.26, 0.16, 0.82, 0.84, 0.93, 0.48);
    // Short close-cropped warlord hair crown + contoured coarse beard matching portrait
    for (let i = -2; i <= 2; i++) {
      addLock(
        [
          [i * 0.24, 0.8, -0.38],
          [i * 0.3, 1.0, 0.12],
          [i * 0.28, 0.56, 0.78],
        ],
        0.19,
        0.1,
      );
    }
    addShortTrimmedBeard();
    // Open-faced intimidating blackened warlord half-helm leaving scarred face & fierce eyes exposed
    const helmMat =
      opts.metalTrimMat ??
      trackMat(
        new THREE.MeshStandardMaterial({
          color: '#46434a',
          map: textures.plateArmor.map,
          bumpMap: textures.plateArmor.bumpMap,
          bumpScale: 0.02,
          roughness: 0.48,
          metalness: 0.65,
        }),
      );
    const browBand = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(radius * 0.82, radius * 0.085, 8, 22)),
      helmMat,
    );
    browBand.rotation.x = Math.PI / 2 - 0.08;
    browBand.position.set(0, radius * 0.56, radius * 0.04);
    browBand.scale.set(1.0, 1.1, 1.0);
    group.add(browBand);
    // Swept warlord dark-iron horns rising from helmet temples
    for (const side of [-1, 1]) {
      const horn = createHairLockGeometry(
        [
          [side * 0.76 * radius, 0.56 * radius, -0.02 * radius],
          [side * 1.24 * radius, 0.86 * radius, -0.22 * radius],
          [side * 1.38 * radius, 1.54 * radius, -0.4 * radius],
        ],
        0.135 * radius,
        0.022 * radius,
        0.95,
        8,
      );
      const hm = new THREE.Mesh(trackGeo(horn), helmMat);
      hm.castShadow = true;
      group.add(hm);
    }
  } else if (hair.style === 'malakor_monarch') {
    addScalpCap(0.28, 0.2, 0.74, 0.82, 0.9, 0.54);
    // Thin swept-back aristocratic silver-grey hair beneath the battered iron-gold crown
    for (let i = -3; i <= 3; i++) {
      addLock(
        [
          [i * 0.18, 0.78, -0.36],
          [i * 0.24, 0.92, 0.22],
          [i * 0.24, 0.18, 0.82],
        ],
        0.13,
        0.045,
      );
    }
    // Battered antique blackened-gold jagged gothic royal crown matching Malakor's portrait
    const crownMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#b49048',
        map: textures.plateArmor.map,
        bumpMap: textures.plateArmor.bumpMap,
        bumpScale: 0.024,
        roughness: 0.34,
        metalness: 0.88,
      }),
    );
    const circlet = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius * 0.82, radius * 0.76, radius * 0.34, 20, 1, true)),
      crownMat,
    );
    circlet.position.set(0, radius * 0.62, radius * 0.02);
    circlet.scale.set(0.97, 1, 1.12);
    group.add(circlet);

    const spireAngles = [-Math.PI / 2, -2.18, -0.96, -2.84, -0.3, Math.PI / 2];
    const spireHeights = [0.76, 0.56, 0.56, 0.44, 0.44, 0.48];
    for (let i = 0; i < spireAngles.length; i++) {
      const a = spireAngles[i];
      const h = spireHeights[i] * radius;
      const spire = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(radius * 0.12, h, 4)),
        crownMat,
      );
      spire.position.set(
        Math.cos(a) * radius * 0.78,
        radius * 0.76 + h * 0.44,
        Math.sin(a) * radius * 0.88 + radius * 0.02,
      );
      spire.rotation.z = -Math.cos(a) * 0.14;
      spire.rotation.x = Math.sin(a) * 0.14;
      group.add(spire);
    }

    // Subtle floating fractured amethyst-gold sovereign halo ring
    crownGroup = new THREE.Group();
    crownGroup.position.set(0, radius * 1.48, 0);
    const haloMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#a864ff',
        emissive: '#8f44ff',
        emissiveIntensity: 1.4,
        roughness: 0.2,
        metalness: 0.6,
      }),
    );
    const halo = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(radius * 0.86, radius * 0.055, 6, 20)),
      haloMat,
    );
    halo.rotation.x = Math.PI / 2;
    crownGroup.add(halo);
    group.add(crownGroup);
  } else if (hair.style === 'jarl_braided') {
    addScalpCap(0.24, 0.14, 0.82, 0.84, 0.94, 0.48);
    // Flowing frosted Nordic locks & thick twin-braided frost beard
    for (let i = -3; i <= 3; i++) {
      addLock(
        [
          [i * 0.22, 0.78, -0.36],
          [i * 0.3, 0.56, 0.34],
          [i * 0.32, -0.38, 0.78],
        ],
        0.2,
        0.075,
      );
    }
    addShortTrimmedBeard();
    for (const side of [-1, 1]) {
      addLock(
        [
          [side * 0.2, -0.56, -0.68],
          [side * 0.24, -1.16, -0.74],
          [side * 0.16, -1.78, -0.64],
        ],
        0.16,
        0.06,
        beardMat,
        0.78,
      );
    }
    addLock([[0, -0.52, -0.74], [0, -1.24, -0.82], [0, -1.96, -0.68]], 0.21, 0.075, beardMat, 0.75);
  } else if (hair.style === 'reaver_windswept') {
    addScalpCap(0.24, 0.14, 0.78, 0.86, 0.92, 0.46);
    // Sharp windswept tempest locks flaring back from the temples
    for (let i = -3; i <= 3; i++) {
      addLock(
        [
          [i * 0.18, 0.78, -0.45],
          [i * 0.28, 1.14 - Math.abs(i) * 0.06, 0.1],
          [i * 0.36, 0.74, 0.74],
          [i * 0.42, 0.12, 0.96],
        ],
        0.19,
        0.055,
      );
    }
  } else if (hair.style === 'short_soldier') {
    addScalpCap(0.2, 0.08, 0.78, 0.86, 0.92);
  }

  return {
    group,
    leftLid,
    rightLid,
    leftBrow,
    rightBrow,
    mouthShadow,
    blinkOffset: opts.blinkOffset ?? Math.random() * 6,
    crownGroup,
  };
}

/** Updates natural brief eyelid blink animation on any RealisticHeadResult. */
export function updateEyelidBlink(
  leftLid: THREE.Mesh,
  rightLid: THREE.Mesh,
  time: number,
  offset: number,
): void {
  const period = 3.9 + (offset % 1.6);
  const phase = (time + offset) % period;
  let closed = 0;
  if (phase < 0.14) {
    closed = Math.sin((phase / 0.14) * Math.PI);
  }
  const pitch = 0.42 - closed * 0.88;
  leftLid.rotation.x = pitch;
  rightLid.rotation.x = pitch;
}

export interface FacialExpressionState {
  speaking?: number; // 0..1
  fierce?: number; // 0..1 brow furrow & determined gaze
  pain?: number; // 0..1 wince
  awaken?: number; // 0..1 lifted awe brow
}

/** Drives subtle realistic facial expressions (brows, eye squint, speech mouth articulation). */
export function updateFacialExpression(
  head: Pick<RealisticHeadResult, 'leftLid' | 'rightLid' | 'leftBrow' | 'rightBrow' | 'mouthShadow' | 'blinkOffset'>,
  time: number,
  expr: FacialExpressionState,
  skipBlink = false,
): void {
  const fierce = Math.max(0, Math.min(1, expr.fierce ?? 0));
  const pain = Math.max(0, Math.min(1, expr.pain ?? 0));
  const awaken = Math.max(0, Math.min(1, expr.awaken ?? 0));
  const speaking = Math.max(0, Math.min(1, expr.speaking ?? 0));

  if (!skipBlink) {
    updateEyelidBlink(head.leftLid, head.rightLid, time, head.blinkOffset);
    const squint = fierce * 0.16 + pain * 0.34 - awaken * 0.12;
    head.leftLid.rotation.x -= squint;
    head.rightLid.rotation.x -= squint;
  }

  const baseY = (head.leftBrow.userData.baseY as number | undefined) ?? head.leftBrow.position.y;
  const browLift = awaken * 0.012 - (fierce * 0.008 + pain * 0.01);
  const furrowAngle = fierce * 0.24 + pain * 0.32 - awaken * 0.16;
  head.leftBrow.position.y = baseY + browLift;
  head.rightBrow.position.y = baseY + browLift;
  head.leftBrow.rotation.z = -furrowAngle;
  head.rightBrow.rotation.z = furrowAngle;

  const mouthMat = head.mouthShadow.material as THREE.MeshBasicMaterial;
  if (speaking > 0.04 || pain > 0.25) {
    const cadence = speaking > 0.04 ? (0.45 + 0.55 * Math.abs(Math.sin(time * 13.5))) * speaking : pain * 0.65;
    mouthMat.opacity = Math.min(0.86, cadence * 0.78);
    head.mouthShadow.scale.set(1.0 + cadence * 0.18, 0.35 + cadence * 1.45, 0.4);
  } else {
    mouthMat.opacity = 0;
  }
}

/** Builds an articulated armored gauntlet hand (palm, thumb, finger armor block, knuckle plate). */
export function buildArticulatedGauntlet(
  parent: THREE.Object3D,
  side: -1 | 1,
  scale: number,
  addPart: (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    pos?: [number, number, number],
    rot?: [number, number, number],
    scale?: [number, number, number],
    isMetal?: boolean,
  ) => void,
  geometries: THREE.BufferGeometry[],
): void {
  const palmGeo = new THREE.BoxGeometry(0.078 * scale, 0.088 * scale, 0.046 * scale, 1, 1, 1);
  const knuckleGeo = new THREE.BoxGeometry(0.084 * scale, 0.026 * scale, 0.056 * scale);
  const fingersGeo = new THREE.BoxGeometry(0.072 * scale, 0.072 * scale, 0.036 * scale);
  const thumbGeo = new THREE.BoxGeometry(0.026 * scale, 0.056 * scale, 0.028 * scale);
  geometries.push(palmGeo, knuckleGeo, fingersGeo, thumbGeo);

  addPart(parent, palmGeo, [0, -0.024 * scale, 0], [0, 0, 0], [1, 1, 1], false);
  addPart(parent, knuckleGeo, [0, -0.046 * scale, -0.008 * scale], [0, 0, 0], [1, 1, 1], true);
  addPart(parent, fingersGeo, [0, -0.078 * scale, -0.016 * scale], [-0.42, 0, 0], [1, 1, 1], false);
  addPart(parent, thumbGeo, [-side * 0.044 * scale, -0.046 * scale, -0.022 * scale], [-0.35, 0, side * 0.35], [1, 1, 1], false);
}

/**
 * Builds a single custom contoured scalloped leathery bat-wing membrane panel
 * stretched cleanly across fanning wing phalangeal bones.
 */
function createWingMembranePanel(
  root: [number, number, number],
  sparA: [number, number, number],
  sparB: [number, number, number],
  sag: number,
): THREE.BufferGeometry {
  const segU = 6;
  const segV = 5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rV = new THREE.Vector3(...root);
  const aV = new THREE.Vector3(...sparA);
  const bV = new THREE.Vector3(...sparB);
  const p = new THREE.Vector3();

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const edgeA = rV.clone().lerp(aV, v);
    const edgeB = rV.clone().lerp(bV, v);
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      p.copy(edgeA).lerp(edgeB, u);
      const arch = Math.sin(u * Math.PI);
      // Scalloped concave trailing edge typical of realistic dragons / pterosaurs
      const scallop = arch * Math.pow(v, 1.8) * sag;
      p.lerp(rV, scallop * 0.24);
      // Slight aerodynamic camber billow
      p.y += arch * Math.sin(v * Math.PI) * 0.18;
      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an anatomically sculpted, physically textured flying volcanic dragon
 * (Ignaroth, the Ashen Wyrm) with sinuous S-neck, horned reptilian skull, hinged toothed jaw,
 * glossy magma slit-pupil eyes, plated belly scutes, multi-fingered scalloped wings,
 * 4 muscular clawed limbs, dorsal osteoderm spines, and articulated spiked whip tail.
 */
export function createRealisticDragonAssembly(
  torso: THREE.Group,
  textures: CharacterTexturePack,
  accentHex: string,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
): RealisticDragonResult {
  const geo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const mat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const scaleMat = mat(
    new THREE.MeshStandardMaterial({
      color: '#463834',
      map: textures.dragonScale.map,
      bumpMap: textures.dragonScale.bumpMap,
      bumpScale: 0.055,
      roughnessMap: textures.dragonScale.roughnessMap,
      roughness: 0.58,
      metalness: 0.22,
      emissive: new THREE.Color(accentHex),
      emissiveMap: textures.dragonScale.emissiveMap,
      emissiveIntensity: 0.85,
    }),
  );

  const hornMat = mat(
    new THREE.MeshStandardMaterial({
      color: '#2a2422',
      bumpMap: textures.hairStrands.bumpMap,
      bumpScale: 0.03,
      roughness: 0.42,
      metalness: 0.25,
    }),
  );

  const bellyMat = mat(
    new THREE.MeshStandardMaterial({
      color: '#5c4034',
      map: textures.leather.map,
      bumpMap: textures.leather.bumpMap,
      bumpScale: 0.03,
      roughness: 0.66,
      metalness: 0.12,
      emissive: new THREE.Color('#8f2908'),
      emissiveIntensity: 0.48,
    }),
  );

  const membraneMat = mat(
    new THREE.MeshPhysicalMaterial({
      color: '#5a3228',
      map: textures.wingMembrane.map,
      bumpMap: textures.wingMembrane.bumpMap,
      bumpScale: 0.03,
      roughnessMap: textures.wingMembrane.roughnessMap,
      roughness: 0.68,
      metalness: 0.04,
      emissive: new THREE.Color(accentHex),
      emissiveMap: textures.wingMembrane.emissiveMap,
      emissiveIntensity: 0.72,
      side: THREE.DoubleSide,
      sheen: 0.3,
      sheenColor: new THREE.Color('#ff8a4c'),
    }),
  );

  const toothMat = mat(
    new THREE.MeshStandardMaterial({
      color: '#d8ccb4',
      roughness: 0.34,
      metalness: 0.05,
    }),
  );

  const eyeMat = mat(
    new THREE.MeshPhysicalMaterial({
      map: textures.eyes.magma_slit,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      emissive: new THREE.Color('#ff7a1f'),
      emissiveIntensity: 1.25,
    }),
  );

  // Sculpted muscular ribbed barrel chest + tapered lumbar waist (aligned along Z, head at -Z)
  const bodyGeo = geo(
    createLatheLimbGeometry(
      [
        [0.0, 0.34],
        [0.18, 0.66],
        [0.38, 0.88],
        [0.56, 0.72],
        [0.76, 0.56],
        [0.92, 0.46],
        [1.0, 0.28],
      ],
      2.65,
      18,
    ),
  );
  bodyGeo.rotateX(Math.PI / 2);
  bodyGeo.scale(1.06, 0.88, 1.0);
  const bodyMesh = new THREE.Mesh(bodyGeo, scaleMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  torso.add(bodyMesh);

  // Broad muscular pectoral shoulder haunches
  const haunchGeo = geo(new THREE.SphereGeometry(0.48, 12, 10));
  haunchGeo.scale(0.82, 0.92, 1.25);
  for (const s of [-1, 1]) {
    const sh = new THREE.Mesh(haunchGeo, scaleMat);
    sh.position.set(s * 0.62, 0.08, -0.68);
    sh.castShadow = true;
    torso.add(sh);
    const hip = new THREE.Mesh(haunchGeo, scaleMat);
    hip.position.set(s * 0.48, -0.02, 0.72);
    hip.scale.set(0.76, 0.86, 1.12);
    hip.castShadow = true;
    torso.add(hip);
  }

  // Overlapping armored ventral belly scutes
  const scuteGeo = geo(new THREE.CylinderGeometry(0.46, 0.54, 0.14, 10));
  scuteGeo.scale(1.12, 1, 0.58);
  for (let i = 0; i < 8; i++) {
    const z = -0.96 + i * 0.28;
    const swell = Math.sin(((i + 0.8) / 9) * Math.PI);
    const sc = new THREE.Mesh(scuteGeo, bellyMat);
    sc.position.set(0, -0.34 - swell * 0.26, z);
    sc.rotation.x = 0.22;
    sc.scale.setScalar(0.56 + swell * 0.48);
    torso.add(sc);
  }

  // Serrated curved dorsal ridge spines running down the back
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const h = 0.62 * (1 - t * 0.42);
    const spineGeo = geo(
      createHairLockGeometry(
        [
          [0, 0, 0],
          [0, h * 0.58, h * 0.22],
          [0, h, h * 0.58],
        ],
        0.1,
        0.015,
        0.42,
        5,
      ),
    );
    const sp = new THREE.Mesh(spineGeo, hornMat);
    sp.position.set(0, 0.58 - t * 0.22, -0.88 + t * 1.88);
    torso.add(sp);
  }

  // Sinuous S-curved muscular neck + sculpted reptilian horned skull
  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 0.26, -1.16);
  torso.add(neckGroup);

  const neckGeo = geo(
    createHairLockGeometry(
      [
        [0, -0.08, 0.12],
        [0, 0.28, -0.46],
        [0, 0.92, -0.84],
        [0, 1.24, -1.18],
      ],
      0.46,
      0.26,
      0.88,
      12,
    ),
  );
  const neckMesh = new THREE.Mesh(neckGeo, scaleMat);
  neckMesh.castShadow = true;
  neckGroup.add(neckMesh);

  // Neck dorsal frill spines
  const neckSpinePts: [number, number, number][] = [
    [0, 0.36, -0.22],
    [0, 0.68, -0.48],
    [0, 0.98, -0.68],
    [0, 1.26, -0.88],
  ];
  for (const [sx, sy, sz] of neckSpinePts) {
    const sp = new THREE.Mesh(
      geo(createHairLockGeometry([[0, 0, 0], [0, 0.26, 0.14], [0, 0.42, 0.36]], 0.065, 0.012, 0.4, 4)),
      hornMat,
    );
    sp.position.set(sx, sy, sz);
    neckGroup.add(sp);
  }

  // Reptilian skull root at the apex of the neck
  const skull = new THREE.Group();
  skull.position.set(0, 1.28, -1.24);
  skull.rotation.x = 0.12;
  neckGroup.add(skull);

  // Cranium dome
  const craniumGeo = geo(new THREE.SphereGeometry(0.38, 14, 10));
  craniumGeo.scale(0.95, 0.74, 1.28);
  const cranium = new THREE.Mesh(craniumGeo, scaleMat);
  cranium.castShadow = true;
  skull.add(cranium);

  // Tapered crocodilian upper snout
  const snoutGeo = geo(
    createLatheLimbGeometry(
      [
        [0, 0.12],
        [0.25, 0.21],
        [0.62, 0.28],
        [1.0, 0.34],
      ],
      0.92,
      10,
    ),
  );
  snoutGeo.rotateX(Math.PI / 2);
  snoutGeo.scale(1.02, 0.62, 1.0);
  const snout = new THREE.Mesh(snoutGeo, scaleMat);
  snout.position.set(0, -0.02, -0.68);
  snout.castShadow = true;
  skull.add(snout);

  // Flared nostril ridges + nasal horn
  const nasalHorn = new THREE.Mesh(geo(new THREE.ConeGeometry(0.055, 0.22, 5)), hornMat);
  nasalHorn.position.set(0, 0.16, -0.96);
  nasalHorn.rotation.x = -0.52;
  skull.add(nasalHorn);

  // Glossy slit-pupil amber magma eyes tucked under sharp brow horn crests
  const eyeGeo = geo(new THREE.SphereGeometry(0.082, 12, 8, Math.PI / 2, Math.PI * 2));
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(s * 0.265, 0.08, -0.34);
    eye.rotation.y = s * 0.56;
    skull.add(eye);

    // Swept supraorbital brow crest
    const brow = new THREE.Mesh(
      geo(
        createHairLockGeometry(
          [
            [s * 0.18, 0.14, -0.52],
            [s * 0.32, 0.22, -0.24],
            [s * 0.42, 0.28, 0.12],
          ],
          0.075,
          0.02,
          0.7,
          5,
        ),
      ),
      hornMat,
    );
    skull.add(brow);

    // Monumental curving primary dragon horns
    const mainHorn = new THREE.Mesh(
      geo(
        createHairLockGeometry(
          [
            [s * 0.22, 0.22, 0.04],
            [s * 0.48, 0.46, 0.58],
            [s * 0.62, 0.68, 1.24],
            [s * 0.52, 0.88, 1.66],
          ],
          0.115,
          0.016,
          0.92,
          9,
        ),
      ),
      hornMat,
    );
    mainHorn.castShadow = true;
    skull.add(mainHorn);

    // Secondary jagged cheekbone spike
    const jugal = new THREE.Mesh(
      geo(
        createHairLockGeometry(
          [
            [s * 0.3, -0.06, -0.02],
            [s * 0.52, -0.04, 0.44],
          ],
          0.068,
          0.014,
          0.85,
          4,
        ),
      ),
      hornMat,
    );
    skull.add(jugal);
  }

  // Upper fang rows
  const fangGeo = geo(new THREE.ConeGeometry(0.024, 0.13, 5));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const f = new THREE.Mesh(fangGeo, toothMat);
      f.position.set(s * (0.14 + i * 0.022), -0.17, -0.96 + i * 0.14);
      f.rotation.x = Math.PI;
      skull.add(f);
    }
  }

  // Hinged lower toothed jaw
  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.14, -0.1);
  jawGroup.rotation.x = 0.22;
  skull.add(jawGroup);

  const jawGeo = geo(
    createLatheLimbGeometry(
      [
        [0, 0.09],
        [0.32, 0.16],
        [0.75, 0.23],
        [1.0, 0.28],
      ],
      0.92,
      10,
    ),
  );
  jawGeo.rotateX(Math.PI / 2);
  jawGeo.scale(0.95, 0.45, 1.0);
  const jawMesh = new THREE.Mesh(jawGeo, scaleMat);
  jawMesh.position.set(0, -0.06, -0.46);
  jawGroup.add(jawMesh);

  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(fangGeo, toothMat);
      f.scale.setScalar(0.8);
      f.position.set(s * (0.11 + i * 0.024), 0.04, -0.78 + i * 0.14);
      jawGroup.add(f);
    }
  }

  // Broad articulated multi-fingered leathery bat-like wings
  const buildWing = (side: -1 | 1): { inner: THREE.Group; outer: THREE.Group } => {
    const inner = new THREE.Group();
    inner.position.set(side * 0.56, 0.42, -0.44);
    torso.add(inner);

    const elbowPos: [number, number, number] = [side * 1.38, 0.54, -0.12];
    const humerus = new THREE.Mesh(
      geo(createHairLockGeometry([[0, 0, 0], [side * 0.72, 0.34, -0.08], elbowPos], 0.16, 0.105, 0.85, 6)),
      scaleMat,
    );
    humerus.castShadow = true;
    inner.add(humerus);

    // Inner wing membrane connecting humerus back to dragon flank
    const innerMem = new THREE.Mesh(
      geo(createWingMembranePanel([0, -0.18, 1.24], [0, 0, 0], elbowPos, 0.42)),
      membraneMat,
    );
    inner.add(innerMem);

    const outer = new THREE.Group();
    outer.position.set(...elbowPos);
    inner.add(outer);

    const wrist: [number, number, number] = [side * 0.92, 0.38, -0.34];
    const forearm = new THREE.Mesh(
      geo(createHairLockGeometry([[0, 0, 0], wrist], 0.105, 0.085, 0.85, 4)),
      scaleMat,
    );
    forearm.castShadow = true;
    outer.add(forearm);

    // Thumb wing claw spur
    const claw = new THREE.Mesh(geo(new THREE.ConeGeometry(0.055, 0.34, 5)), hornMat);
    claw.position.set(wrist[0] + side * 0.08, wrist[1] + 0.14, wrist[2] - 0.14);
    claw.rotation.x = -0.68;
    claw.rotation.z = -side * 0.42;
    outer.add(claw);

    // 4 elongated fanning phalangeal wing spars
    const fingerTips: [number, number, number][] = [
      [side * 3.15, 0.32, -0.12],
      [side * 2.68, -0.12, 1.18],
      [side * 1.56, -0.34, 2.02],
      [side * 0.18, -0.44, 1.88],
    ];
    for (const tip of fingerTips) {
      const spar = new THREE.Mesh(
        geo(
          createHairLockGeometry(
            [
              wrist,
              [(wrist[0] + tip[0]) * 0.52, (wrist[1] + tip[1]) * 0.56 + 0.14, (wrist[2] + tip[2]) * 0.5],
              tip,
            ],
            0.055,
            0.014,
            0.85,
            6,
          ),
        ),
        hornMat,
      );
      spar.castShadow = true;
      outer.add(spar);
    }

    // Scalloped veined wing membrane webs stretched between each pair of wing fingers
    for (let i = 0; i < fingerTips.length - 1; i++) {
      const web = new THREE.Mesh(
        geo(createWingMembranePanel(wrist, fingerTips[i], fingerTips[i + 1], 0.48)),
        membraneMat,
      );
      outer.add(web);
    }
    const flankWeb = new THREE.Mesh(
      geo(createWingMembranePanel([0, 0, 0], wrist, fingerTips[fingerTips.length - 1], 0.42)),
      membraneMat,
    );
    outer.add(flankWeb);

    return { inner, outer };
  };

  const leftW = buildWing(-1);
  const rightW = buildWing(1);

  // Articulated 3-segment sinuous tapering spiked tail
  const tailSegments: THREE.Group[] = [];
  let tailParent: THREE.Object3D = torso;
  const segLens = [1.18, 1.12, 1.04];
  const segR = [0.36, 0.23, 0.13, 0.032];
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? -0.02 : -0.06, i === 0 ? 1.18 : segLens[i - 1] * 0.92);
    tailParent.add(seg);
    const tGeo = geo(
      createLatheLimbGeometry(
        [
          [0, segR[i]],
          [0.5, (segR[i] + segR[i + 1]) * 0.52],
          [1, segR[i + 1]],
        ],
        segLens[i],
        10,
      ),
    );
    tGeo.rotateX(Math.PI / 2);
    const tm = new THREE.Mesh(tGeo, scaleMat);
    tm.position.z = segLens[i] * 0.48;
    tm.castShadow = true;
    seg.add(tm);

    // Tail ridge fin
    const fin = new THREE.Mesh(
      geo(createHairLockGeometry([[0, 0, 0], [0, 0.24 - i * 0.05, 0.28]], 0.055, 0.01, 0.35, 3)),
      hornMat,
    );
    fin.position.set(0, segR[i] * 0.72, segLens[i] * 0.5);
    seg.add(fin);

    if (i === 2) {
      // Bladed volcanic tail spade tip
      const spade = new THREE.Mesh(geo(createRealisticBladeGeometry(0.72, 0.24)), hornMat);
      spade.position.set(0, 0, segLens[i] * 0.88);
      spade.rotation.y = Math.PI;
      seg.add(spade);
    }

    tailSegments.push(seg);
    tailParent = seg;
  }

  return {
    neckGroup,
    jawGroup,
    leftWing: leftW.inner,
    rightWing: rightW.inner,
    leftWingOuter: leftW.outer,
    rightWingOuter: rightW.outer,
    tailSegments,
    bodyEmissiveMats: [scaleMat, bellyMat, membraneMat],
  };
}

/** Builds a bent muscular clawed reptilian leg for dragons & heavy quadrupedal beasts. */
export function buildDragonClawedLeg(
  parent: THREE.Group,
  textures: CharacterTexturePack,
  isFront: boolean,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
): void {
  const scaleMat = new THREE.MeshStandardMaterial({
    color: '#413330',
    map: textures.dragonScale.map,
    bumpMap: textures.dragonScale.bumpMap,
    bumpScale: 0.04,
    roughness: 0.6,
    metalness: 0.18,
  });
  const clawMat = new THREE.MeshStandardMaterial({ color: '#241e1c', roughness: 0.35, metalness: 0.22 });
  materials.push(scaleMat, clawMat);

  const upperGeo = createLatheLimbGeometry(
    [
      [0, 0.17],
      [0.42, 0.26],
      [1, 0.32],
    ],
    0.82,
    10,
  );
  const lowerGeo = createLatheLimbGeometry(
    [
      [0, 0.13],
      [0.55, 0.17],
      [1, 0.2],
    ],
    0.82,
    10,
  );
  const footGeo = new THREE.SphereGeometry(0.22, 10, 8);
  footGeo.scale(1.18, 0.42, 1.38);
  const talonGeo = new THREE.ConeGeometry(0.042, 0.28, 5);
  geometries.push(upperGeo, lowerGeo, footGeo, talonGeo);

  const upper = new THREE.Mesh(upperGeo, scaleMat);
  upper.position.set(0, -0.34, isFront ? 0.08 : -0.06);
  upper.rotation.x = isFront ? 0.32 : -0.36;
  upper.castShadow = true;
  parent.add(upper);

  const lower = new THREE.Mesh(lowerGeo, scaleMat);
  lower.position.set(0, -0.94, isFront ? 0.02 : 0.06);
  lower.rotation.x = isFront ? -0.26 : 0.24;
  lower.castShadow = true;
  parent.add(lower);

  const foot = new THREE.Mesh(footGeo, scaleMat);
  foot.position.set(0, -1.28, -0.14);
  foot.castShadow = true;
  parent.add(foot);

  for (const angle of [-0.46, 0, 0.46]) {
    const talon = new THREE.Mesh(talonGeo, clawMat);
    talon.position.set(Math.sin(angle) * 0.2, -1.32, -0.36 + Math.abs(angle) * 0.08);
    talon.rotation.x = -Math.PI * 0.44;
    talon.rotation.z = -angle;
    parent.add(talon);
  }
}
