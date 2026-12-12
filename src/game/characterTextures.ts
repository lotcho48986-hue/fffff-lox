import * as THREE from 'three';

export type FaceVariant =
  | 'awakened'
  | 'auren'
  | 'lyra'
  | 'shadow_lyra'
  | 'drakon'
  | 'malakor'
  | 'frost_jarl'
  | 'reaver'
  | 'soldier'
  | 'villager';

export type EyeTone =
  | 'hazel'
  | 'ice_blue'
  | 'steel_grey'
  | 'dark_fierce'
  | 'pale_violet'
  | 'corrupt_violet'
  | 'magma_slit'
  | 'void_slit';

export interface PbrMapSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

export interface CharacterTexturePack {
  faces: Record<FaceVariant, PbrMapSet>;
  eyes: Record<EyeTone, THREE.CanvasTexture>;
  plateArmor: PbrMapSet;
  engravedArmor: PbrMapSet;
  leather: PbrMapSet;
  chainmail: PbrMapSet;
  wovenCloth: PbrMapSet;
  embroideredRobe: PbrMapSet;
  hairStrands: PbrMapSet;
  dragonScale: PbrMapSet;
  wingMembrane: PbrMapSet;
  beastHide: PbrMapSet;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function toTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  clamp = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

interface FacePalette {
  seed: number;
  base: [number, number, number];
  warmFlush: string;
  jawCool: string;
  socketShadow: string;
  lipUpper: string;
  lipLower: string;
  browColor: string;
  browThick: number;
  stubbleAlpha: number;
  stubbleColor: string;
  beardAlpha: number;
  beardColor: string;
  wrinkleAlpha: number;
  freckleAlpha: number;
  hasScar?: boolean;
  hasVoidCracks?: boolean;
  hasCorruptTears?: boolean;
  dirtAlpha: number;
  baseRough: number;
}

const FACE_PALETTES: Record<FaceVariant, FacePalette> = {
  awakened: {
    seed: 101,
    base: [188, 146, 118],
    warmFlush: 'rgba(176, 86, 62, 0.24)',
    jawCool: 'rgba(42, 34, 30, 0.34)',
    socketShadow: 'rgba(54, 34, 24, 0.48)',
    lipUpper: 'rgba(116, 60, 52, 0.85)',
    lipLower: 'rgba(148, 86, 74, 0.78)',
    browColor: '#261b14',
    browThick: 6.2,
    stubbleAlpha: 0.38,
    stubbleColor: '#241a14',
    beardAlpha: 0.62,
    beardColor: '#201610',
    wrinkleAlpha: 0.24,
    freckleAlpha: 0.16,
    dirtAlpha: 0.18,
    baseRough: 162,
  },
  auren: {
    seed: 202,
    base: [194, 158, 134],
    warmFlush: 'rgba(178, 98, 76, 0.22)',
    jawCool: 'rgba(120, 116, 118, 0.26)',
    socketShadow: 'rgba(66, 44, 36, 0.54)',
    lipUpper: 'rgba(132, 82, 74, 0.72)',
    lipLower: 'rgba(154, 102, 92, 0.66)',
    browColor: '#c9c6be',
    browThick: 7.4,
    stubbleAlpha: 0.22,
    stubbleColor: '#d4d1c9',
    beardAlpha: 0.72,
    beardColor: '#cfccc4',
    wrinkleAlpha: 0.86,
    freckleAlpha: 0.3,
    dirtAlpha: 0.08,
    baseRough: 184,
  },
  lyra: {
    seed: 303,
    base: [204, 168, 146],
    warmFlush: 'rgba(186, 102, 86, 0.22)',
    jawCool: 'rgba(112, 92, 88, 0.12)',
    socketShadow: 'rgba(78, 56, 48, 0.34)',
    lipUpper: 'rgba(142, 78, 72, 0.82)',
    lipLower: 'rgba(172, 106, 98, 0.78)',
    browColor: '#584e48',
    browThick: 4.1,
    stubbleAlpha: 0,
    stubbleColor: '#000',
    beardAlpha: 0,
    beardColor: '#000',
    wrinkleAlpha: 0.12,
    freckleAlpha: 0.34,
    dirtAlpha: 0.06,
    baseRough: 148,
  },
  shadow_lyra: {
    seed: 309,
    base: [162, 152, 168],
    warmFlush: 'rgba(98, 66, 118, 0.28)',
    jawCool: 'rgba(42, 30, 56, 0.36)',
    socketShadow: 'rgba(34, 18, 48, 0.7)',
    lipUpper: 'rgba(72, 46, 78, 0.88)',
    lipLower: 'rgba(94, 62, 100, 0.82)',
    browColor: '#3a3242',
    browThick: 4.4,
    stubbleAlpha: 0,
    stubbleColor: '#000',
    beardAlpha: 0,
    beardColor: '#000',
    wrinkleAlpha: 0.28,
    freckleAlpha: 0.1,
    hasCorruptTears: true,
    dirtAlpha: 0.16,
    baseRough: 168,
  },
  drakon: {
    seed: 404,
    base: [176, 134, 108],
    warmFlush: 'rgba(162, 74, 54, 0.28)',
    jawCool: 'rgba(46, 38, 36, 0.4)',
    socketShadow: 'rgba(46, 26, 20, 0.6)',
    lipUpper: 'rgba(110, 58, 52, 0.84)',
    lipLower: 'rgba(136, 78, 68, 0.78)',
    browColor: '#3b332e',
    browThick: 7.2,
    stubbleAlpha: 0.44,
    stubbleColor: '#3a3430',
    beardAlpha: 0.68,
    beardColor: '#3f3b38',
    wrinkleAlpha: 0.56,
    freckleAlpha: 0.18,
    hasScar: true,
    dirtAlpha: 0.24,
    baseRough: 174,
  },
  malakor: {
    seed: 505,
    base: [162, 152, 142],
    warmFlush: 'rgba(104, 84, 96, 0.2)',
    jawCool: 'rgba(42, 38, 46, 0.48)',
    socketShadow: 'rgba(26, 18, 32, 0.78)',
    lipUpper: 'rgba(84, 64, 68, 0.86)',
    lipLower: 'rgba(102, 82, 86, 0.76)',
    browColor: '#4c4948',
    browThick: 5.5,
    stubbleAlpha: 0.16,
    stubbleColor: '#3d3a3a',
    beardAlpha: 0,
    beardColor: '#000',
    wrinkleAlpha: 0.9,
    freckleAlpha: 0.16,
    hasVoidCracks: true,
    dirtAlpha: 0.22,
    baseRough: 188,
  },
  frost_jarl: {
    seed: 555,
    base: [176, 152, 142],
    warmFlush: 'rgba(164, 94, 92, 0.28)',
    jawCool: 'rgba(86, 108, 128, 0.34)',
    socketShadow: 'rgba(44, 34, 42, 0.56)',
    lipUpper: 'rgba(118, 76, 82, 0.82)',
    lipLower: 'rgba(142, 96, 102, 0.76)',
    browColor: '#c4ccd4',
    browThick: 7.4,
    stubbleAlpha: 0.36,
    stubbleColor: '#9aa4b0',
    beardAlpha: 0.76,
    beardColor: '#b5bec9',
    wrinkleAlpha: 0.72,
    freckleAlpha: 0.24,
    hasScar: true,
    dirtAlpha: 0.14,
    baseRough: 182,
  },
  reaver: {
    seed: 588,
    base: [184, 150, 126],
    warmFlush: 'rgba(168, 88, 70, 0.22)',
    jawCool: 'rgba(54, 62, 74, 0.3)',
    socketShadow: 'rgba(40, 28, 34, 0.52)',
    lipUpper: 'rgba(114, 66, 62, 0.84)',
    lipLower: 'rgba(138, 86, 78, 0.76)',
    browColor: '#3a3430',
    browThick: 5.8,
    stubbleAlpha: 0.34,
    stubbleColor: '#332d29',
    beardAlpha: 0.12,
    beardColor: '#2e2925',
    wrinkleAlpha: 0.36,
    freckleAlpha: 0.14,
    hasScar: true,
    dirtAlpha: 0.16,
    baseRough: 164,
  },
  soldier: {
    seed: 606,
    base: [182, 144, 118],
    warmFlush: 'rgba(164, 88, 66, 0.2)',
    jawCool: 'rgba(54, 46, 42, 0.28)',
    socketShadow: 'rgba(54, 36, 28, 0.44)',
    lipUpper: 'rgba(118, 68, 60, 0.8)',
    lipLower: 'rgba(142, 88, 78, 0.72)',
    browColor: '#342820',
    browThick: 5.6,
    stubbleAlpha: 0.28,
    stubbleColor: '#32261e',
    beardAlpha: 0.16,
    beardColor: '#2c2018',
    wrinkleAlpha: 0.28,
    freckleAlpha: 0.12,
    dirtAlpha: 0.22,
    baseRough: 172,
  },
  villager: {
    seed: 707,
    base: [192, 156, 130],
    warmFlush: 'rgba(176, 98, 78, 0.22)',
    jawCool: 'rgba(86, 74, 68, 0.18)',
    socketShadow: 'rgba(68, 48, 38, 0.36)',
    lipUpper: 'rgba(128, 76, 68, 0.78)',
    lipLower: 'rgba(154, 98, 88, 0.74)',
    browColor: '#46372c',
    browThick: 5.0,
    stubbleAlpha: 0.14,
    stubbleColor: '#403228',
    beardAlpha: 0,
    beardColor: '#000',
    wrinkleAlpha: 0.32,
    freckleAlpha: 0.18,
    dirtAlpha: 0.1,
    baseRough: 168,
  },
};

function generateFaceMaps(pal: FacePalette): PbrMapSet {
  const S = 512;
  const rng = mulberry32(pal.seed);
  const [cMap, ctx] = makeCanvas(S, S);
  const [cBump, bCtx] = makeCanvas(S, S);
  const [cRough, rCtx] = makeCanvas(S, S);

  const [br, bg, bb] = pal.base;
  ctx.fillStyle = `rgb(${br},${bg},${bb})`;
  ctx.fillRect(0, 0, S, S);

  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, S, S);

  rCtx.fillStyle = `rgb(${pal.baseRough},${pal.baseRough},${pal.baseRough})`;
  rCtx.fillRect(0, 0, S, S);

  // Subsurface scattering tone zones across the face centered at (256, 256)
  // Slightly warmer forehead highlight
  const fGrad = ctx.createRadialGradient(256, 186, 8, 256, 186, 92);
  fGrad.addColorStop(0, `rgba(${Math.min(255, br + 18)},${Math.min(255, bg + 14)},${Math.min(255, bb + 6)},0.42)`);
  fGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fGrad;
  ctx.fillRect(120, 90, 272, 180);

  // Subtle vascular warmth across cheeks & nose bridge
  const drawRadial = (
    target: CanvasRenderingContext2D,
    x: number,
    y: number,
    rx: number,
    ry: number,
    color: string,
  ) => {
    target.save();
    target.translate(x, y);
    target.scale(rx, ry);
    const g = target.createRadialGradient(0, 0, 0.08, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    target.fillStyle = g;
    target.beginPath();
    target.arc(0, 0, 1, 0, Math.PI * 2);
    target.fill();
    target.restore();
  };

  drawRadial(ctx, 210, 272, 34, 24, pal.warmFlush);
  drawRadial(ctx, 302, 272, 34, 24, pal.warmFlush);
  drawRadial(ctx, 256, 268, 18, 22, pal.warmFlush);

  // Oilier T-zone (slightly lower roughness on nose bridge, forehead center, cheekbones)
  drawRadial(rCtx, 256, 260, 14, 34, 'rgba(92,92,92,0.58)');
  drawRadial(rCtx, 256, 194, 48, 22, 'rgba(104,104,104,0.42)');
  drawRadial(rCtx, 212, 264, 22, 14, 'rgba(106,106,106,0.38)');
  drawRadial(rCtx, 300, 264, 22, 14, 'rgba(106,106,106,0.38)');

  // Cooler shadowed jaw, temples & neck transition
  drawRadial(ctx, 256, 360, 82, 56, pal.jawCool);
  drawRadial(ctx, 168, 256, 32, 76, 'rgba(48,34,28,0.22)');
  drawRadial(ctx, 344, 256, 32, 76, 'rgba(48,34,28,0.22)');
  const backHead = ctx.createLinearGradient(0, 0, 0, S);
  backHead.addColorStop(0, 'rgba(42,30,24,0.38)');
  backHead.addColorStop(0.22, 'rgba(0,0,0,0)');
  backHead.addColorStop(0.82, 'rgba(0,0,0,0)');
  backHead.addColorStop(1, 'rgba(32,20,16,0.52)');
  ctx.fillStyle = backHead;
  ctx.fillRect(0, 0, S, S);

  // High-frequency organic skin pore texture + micro color mottling
  for (let i = 0; i < 6500; i++) {
    const x = rng() * S;
    const y = 70 + rng() * (S - 110);
    const radius = 0.6 + rng() * 1.6;
    const dark = rng() < 0.56;
    ctx.fillStyle = dark
      ? `rgba(${Math.max(0, br - 36)},${Math.max(0, bg - 34)},${Math.max(0, bb - 30)},${0.06 + rng() * 0.1})`
      : `rgba(${Math.min(255, br + 22)},${Math.min(255, bg + 18)},${Math.min(255, bb + 14)},${0.05 + rng() * 0.08})`;
    ctx.fillRect(x, y, radius, radius);

    const bv = dark ? 104 - Math.floor(rng() * 26) : 146 + Math.floor(rng() * 20);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.48)`;
    bCtx.fillRect(x, y, radius, radius);
  }

  // Natural freckles / sun weathering
  if (pal.freckleAlpha > 0) {
    const count = Math.floor(240 * pal.freckleAlpha);
    for (let i = 0; i < count; i++) {
      const fx = 186 + rng() * 140;
      const fy = 185 + rng() * 115;
      const fr = 0.7 + rng() * 1.9;
      ctx.fillStyle = `rgba(104, 62, 42, ${(0.14 + rng() * 0.28) * pal.freckleAlpha})`;
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle grime / battlefield dust streaks
  if (pal.dirtAlpha > 0) {
    for (let i = 0; i < 36; i++) {
      const dx = 175 + rng() * 162;
      const dy = 165 + rng() * 165;
      drawRadial(
        ctx,
        dx,
        dy,
        6 + rng() * 20,
        4 + rng() * 12,
        `rgba(44, 34, 26, ${(0.08 + rng() * 0.16) * pal.dirtAlpha})`,
      );
    }
  }

  // Eye socket ambient occlusion aligned to eye coords in humanoidSculpt.ts
  // On SphereGeometry(1, ..., phiStart=PI/2), eyes sit near yaw = ±0.35 rad -> u = 0.5 ± 0.056 -> px = 256 ± 29
  // Wait: let's match wider natural yaw (±0.38 rad -> u = 0.5 ± 0.061 -> px = 224.5 and 287.5)
  // and pitch ~ +0.08 rad above equator -> v = 0.5 - 0.08/PI = 0.474 -> py = 242
  const leftEyeX = 225;
  const rightEyeX = 287;
  const eyeY = 242;

  for (const ex of [leftEyeX, rightEyeX]) {
    drawRadial(ctx, ex, eyeY + 2, 23, 15, pal.socketShadow);
    // Upper eyelid fold crease
    ctx.strokeStyle = 'rgba(42, 24, 18, 0.52)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(ex - 16, eyeY - 6);
    ctx.quadraticCurveTo(ex, eyeY - 13, ex + 16, eyeY - 5);
    ctx.stroke();

    bCtx.strokeStyle = 'rgb(76,76,76)';
    bCtx.lineWidth = 2.4;
    bCtx.beginPath();
    bCtx.moveTo(ex - 16, eyeY - 6);
    bCtx.quadraticCurveTo(ex, eyeY - 13, ex + 16, eyeY - 5);
    bCtx.stroke();

    // Lash rim shadow
    ctx.strokeStyle = 'rgba(20, 14, 12, 0.72)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ex - 14, eyeY - 2);
    ctx.quadraticCurveTo(ex, eyeY - 8, ex + 14, eyeY - 1);
    ctx.stroke();
  }

  // Feathered individual-hair eyebrows (slight natural asymmetry!)
  for (const side of [-1, 1]) {
    const bx = side < 0 ? leftEyeX : rightEyeX;
    const asymY = side < 0 ? -1.4 : 0.8;
    ctx.strokeStyle = pal.browColor;
    bCtx.strokeStyle = 'rgb(186,186,186)';
    for (let i = 0; i < 42; i++) {
      const t = i / 41;
      const x0 = bx - side * 19 + side * t * 38;
      const arch = Math.sin(t * Math.PI) * 5.2 + (t > 0.65 ? -(t - 0.65) * 9 : 0);
      const y0 = eyeY - 17 - arch + asymY + (rng() - 0.5) * pal.browThick * 0.7;
      const len = 4.5 + rng() * 4.5;
      const ang = (side > 0 ? -0.28 : Math.PI + 0.28) + (t - 0.4) * side * 0.55;
      ctx.globalAlpha = 0.35 + Math.sin(t * Math.PI) * 0.55;
      ctx.lineWidth = 0.9 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len);
      ctx.stroke();

      bCtx.globalAlpha = 0.45;
      bCtx.lineWidth = 1.2;
      bCtx.beginPath();
      bCtx.moveTo(x0, y0);
      bCtx.lineTo(x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len);
      bCtx.stroke();
    }
    ctx.globalAlpha = 1;
    bCtx.globalAlpha = 1;
  }

  // Nose bridge highlight, lateral contour shadow & recessed nostrils
  drawRadial(ctx, 256, 260, 7, 26, `rgba(${Math.min(255, br + 24)},${Math.min(255, bg + 18)},${Math.min(255, bb + 14)},0.44)`);
  drawRadial(ctx, 241, 266, 9, 20, 'rgba(54,32,24,0.28)');
  drawRadial(ctx, 271, 266, 9, 20, 'rgba(54,32,24,0.28)');
  drawRadial(ctx, 256, 286, 15, 7, 'rgba(48,26,18,0.42)');
  ctx.fillStyle = 'rgba(26,14,12,0.78)';
  ctx.beginPath();
  ctx.ellipse(247, 285, 4.6, 2.7, 0.24, 0, Math.PI * 2);
  ctx.ellipse(265, 285, 4.6, 2.7, -0.24, 0, Math.PI * 2);
  ctx.fill();

  // Hollow cheek sculptural shading (especially dramatic on Malakor & Auren)
  const hollow = pal.wrinkleAlpha > 0.7 ? 0.42 : 0.2;
  drawRadial(ctx, 198, 298, 22, 28, `rgba(42,28,24,${hollow})`);
  drawRadial(ctx, 314, 298, 22, 28, `rgba(42,28,24,${hollow})`);

  // Realistic contoured lips around py = 313
  const mouthY = 313;
  // Philtrum shadow
  drawRadial(ctx, 256, 299, 5, 9, 'rgba(52,32,24,0.24)');
  // Upper lip
  ctx.fillStyle = pal.lipUpper;
  ctx.beginPath();
  ctx.moveTo(234, mouthY);
  ctx.quadraticCurveTo(246, mouthY - 8, 256, mouthY - 5);
  ctx.quadraticCurveTo(266, mouthY - 8, 278, mouthY);
  ctx.quadraticCurveTo(256, mouthY + 2, 234, mouthY);
  ctx.fill();
  // Lower lip
  ctx.fillStyle = pal.lipLower;
  ctx.beginPath();
  ctx.moveTo(235, mouthY + 1);
  ctx.quadraticCurveTo(256, mouthY + 12.5, 277, mouthY + 1);
  ctx.quadraticCurveTo(256, mouthY + 3, 235, mouthY + 1);
  ctx.fill();
  // Lip parting occlusion line
  ctx.strokeStyle = 'rgba(28, 14, 14, 0.78)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(232, mouthY + 0.5);
  ctx.quadraticCurveTo(256, mouthY + 2.8, 280, mouthY + 0.2);
  ctx.stroke();
  // Lip slight glossiness
  drawRadial(rCtx, 256, mouthY + 5, 16, 4.5, 'rgba(92,92,92,0.55)');
  // Chin labiomental shadow
  drawRadial(ctx, 256, 329, 17, 6, 'rgba(42,24,18,0.34)');

  // Age wrinkles: horizontal forehead creases, glabellar frown lines, crow's feet, nasolabial folds
  if (pal.wrinkleAlpha > 0) {
    const wa = pal.wrinkleAlpha;
    const drawCrease = (pts: [number, number][], width: number, alpha: number) => {
      ctx.strokeStyle = `rgba(48, 28, 22, ${alpha * wa})`;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();

      bCtx.strokeStyle = `rgba(60, 60, 60, ${Math.min(1, alpha * wa * 1.25)})`;
      bCtx.lineWidth = width + 0.8;
      bCtx.beginPath();
      pts.forEach(([x, y], idx) => (idx === 0 ? bCtx.moveTo(x, y) : bCtx.lineTo(x, y)));
      bCtx.stroke();
    };

    // Forehead horizontal lines
    for (let row = 0; row < 4; row++) {
      const y = 178 + row * 10.5;
      const pts: [number, number][] = [];
      for (let s = 0; s <= 10; s++) {
        const t = s / 10;
        const x = 198 + t * 116;
        const wave = Math.sin(t * Math.PI * 2 + row * 0.8) * 1.9 + (rng() - 0.5) * 1.6;
        pts.push([x, y + wave]);
      }
      drawCrease(pts, 1.3 + row * 0.15, 0.42);
    }

    // Glabellar frown lines ("11" lines between brows)
    drawCrease([[249, 214], [250, 232]], 1.8, 0.56);
    drawCrease([[263, 214], [262, 232]], 1.8, 0.56);

    // Nasolabial folds
    drawCrease([[238, 280], [228, 298], [224, 320]], 2.1, 0.52);
    drawCrease([[274, 280], [284, 298], [288, 320]], 2.1, 0.52);

    // Under-eye bags & crow's feet
    for (const side of [-1, 1]) {
      const ex = side < 0 ? leftEyeX : rightEyeX;
      drawCrease(
        [[ex - side * 12, eyeY + 10], [ex, eyeY + 14.5], [ex + side * 14, eyeY + 9]],
        1.5,
        0.48,
      );
      for (let f = -1; f <= 1; f++) {
        drawCrease(
          [[ex + side * 16, eyeY + f * 3], [ex + side * 28, eyeY + f * 7.5]],
          1.2,
          0.44,
        );
      }
    }
  }

  // Facial hair stubble, mustache & painted beard under-layer (blends seamlessly with 3D sculpted beard)
  if (pal.stubbleAlpha > 0 || pal.beardAlpha > 0) {
    if (pal.beardAlpha > 0.35) {
      // Soft gradient darkening the lower jaw & chin so the 3D jaw beard contour never shows a hard edge
      const jg = ctx.createLinearGradient(256, 326, 256, 392);
      const isSilver = pal.seed === 202;
      jg.addColorStop(0, isSilver ? 'rgba(182,178,170,0)' : 'rgba(34,24,18,0)');
      jg.addColorStop(0.55, isSilver ? `rgba(182,178,170,${pal.beardAlpha * 0.55})` : `rgba(34,24,18,${pal.beardAlpha * 0.62})`);
      jg.addColorStop(1, isSilver ? `rgba(176,172,164,${pal.beardAlpha * 0.88})` : `rgba(28,20,15,${pal.beardAlpha * 0.9})`);
      ctx.fillStyle = jg;
      ctx.beginPath();
      ctx.ellipse(256, 368, 92, 54, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const hairCount = Math.floor(2800 * Math.max(pal.stubbleAlpha, pal.beardAlpha));
    for (let i = 0; i < hairCount; i++) {
      const angle = (rng() - 0.5) * Math.PI * 1.08;
      const dist = 16 + rng() * 72;
      const hx = 256 + Math.sin(angle) * dist * 1.18;
      const hy = 304 + Math.cos(angle) * dist * 0.96;
      // Leave clean ellipse around exposed lips
      if (Math.hypot((hx - 256) / 22, (hy - 313) / 8.5) < 1) continue;
      // Leave cheeks higher up sparse
      if (hy < 296 && Math.abs(hx - 256) < 42) continue;

      const jawDensity = Math.max(0.45, Math.min(1.15, (hy - 306) / 48));
      const alpha = (pal.beardAlpha * 0.62 * jawDensity + pal.stubbleAlpha * 0.32) * (0.45 + rng() * 0.55);
      if (alpha <= 0.04) continue;
      const len = 3.2 + rng() * 5.2;
      ctx.strokeStyle = rng() < 0.18 && pal.seed === 404 ? '#a9a6a0' : pal.beardColor;
      ctx.globalAlpha = Math.min(0.88, alpha);
      ctx.lineWidth = 0.85 + rng() * 1.0;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + (hx - 256) * 0.05 + (rng() - 0.5) * 2.2, hy + len);
      ctx.stroke();

      bCtx.strokeStyle = 'rgb(176,176,176)';
      bCtx.globalAlpha = Math.min(0.55, alpha * 0.7);
      bCtx.beginPath();
      bCtx.moveTo(hx, hy);
      bCtx.lineTo(hx, hy + len);
      bCtx.stroke();
    }
    // Dedicated feathered mustache connecting upper lip smoothly to beard cheeks
    if (pal.beardAlpha > 0.25) {
      const mCount = Math.floor(420 * pal.beardAlpha);
      for (let i = 0; i < mCount; i++) {
        const t = rng() * 2 - 1;
        const mx = 256 + t * 34;
        const arch = Math.pow(Math.abs(t), 1.55) * 14;
        const my = 297 + arch + (rng() - 0.5) * 8.5;
        ctx.strokeStyle = rng() < 0.16 && pal.seed === 404 ? '#a9a6a0' : pal.beardColor;
        ctx.globalAlpha = Math.min(0.82, pal.beardAlpha * (1 - Math.abs(t) * 0.28) * (0.48 + rng() * 0.45));
        ctx.lineWidth = 0.8 + rng() * 0.9;
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + t * 4.2 + (rng() - 0.5) * 1.4, my + 3.6 + rng() * 3.0);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    bCtx.globalAlpha = 1;
  }

  // Drakon's jagged battle scars matching portrait
  if (pal.hasScar) {
    const scar = (pts: [number, number][]) => {
      ctx.strokeStyle = 'rgba(218, 174, 158, 0.58)';
      ctx.lineWidth = 4.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();

      ctx.strokeStyle = 'rgba(116, 40, 36, 0.84)';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();

      bCtx.strokeStyle = 'rgb(42,42,42)';
      bCtx.lineWidth = 3.2;
      bCtx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? bCtx.moveTo(x, y) : bCtx.lineTo(x, y)));
      bCtx.stroke();
    };
    scar([[312, 268], [298, 282], [290, 299], [286, 314]]);
    scar([[306, 224], [297, 236]]);
  }

  // Malakor's ancient hairline obsidian fissure cracks
  if (pal.hasVoidCracks) {
    ctx.strokeStyle = 'rgba(26, 18, 34, 0.78)';
    bCtx.strokeStyle = 'rgb(44,44,44)';
    const branches: [number, number][][] = [
      [[298, 204], [308, 222], [304, 240], [316, 258], [308, 282]],
      [[308, 222], [322, 229], [330, 242]],
      [[210, 214], [202, 234], [208, 252], [198, 274]],
      [[202, 234], [188, 244]],
      [[288, 266], [302, 276], [314, 272]],
    ];
    for (const brPts of branches) {
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      brPts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();
      bCtx.lineWidth = 2.0;
      bCtx.beginPath();
      brPts.forEach(([x, y], i) => (i === 0 ? bCtx.moveTo(x, y) : bCtx.lineTo(x, y)));
      bCtx.stroke();
    }
  }

  // Shadow-Bound Lyra dark corrupted tear traces
  if (pal.hasCorruptTears) {
    for (const ex of [leftEyeX, rightEyeX]) {
      const tg = ctx.createLinearGradient(ex, eyeY + 4, ex, eyeY + 48);
      tg.addColorStop(0, 'rgba(34, 14, 58, 0.76)');
      tg.addColorStop(1, 'rgba(34, 14, 58, 0)');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 24, 9, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return {
    map: toTex(cMap, true, 1, 1, true),
    bumpMap: toTex(cBump, false, 1, 1, true),
    roughnessMap: toTex(cRough, false, 1, 1, true),
  };
}

function generateEyeTexture(tone: EyeTone): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const cx = S / 2;
  const cy = S / 2;

  const isSlit = tone === 'magma_slit' || tone === 'void_slit';
  const scleraBase = isSlit ? (tone === 'magma_slit' ? '#3a1408' : '#1b1028') : '#e5dfd6';
  ctx.fillStyle = scleraBase;
  ctx.fillRect(0, 0, S, S);

  // Subtle ambient edge shading on sclera
  const sg = ctx.createRadialGradient(cx, cy, 24, cx, cy, 98);
  sg.addColorStop(0, 'rgba(0,0,0,0)');
  sg.addColorStop(1, 'rgba(42,26,24,0.48)');
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, S, S);

  // Faint natural sclera capillaries for human eyes
  if (!isSlit) {
    const rng = mulberry32(tone.length * 97);
    ctx.strokeStyle = 'rgba(176, 82, 74, 0.22)';
    ctx.lineWidth = 0.9;
    for (let i = 0; i < 18; i++) {
      const a = rng() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58);
      ctx.quadraticCurveTo(
        cx + Math.cos(a + 0.14) * 76,
        cy + Math.sin(a + 0.14) * 76,
        cx + Math.cos(a - 0.08) * 102,
        cy + Math.sin(a - 0.08) * 102,
      );
      ctx.stroke();
    }
  }

  const palette: Record<EyeTone, [string, string, string]> = {
    hazel: ['#3b2a14', '#9c7834', '#5c6638'],
    ice_blue: ['#2c4b62', '#82aec9', '#b8d7ea'],
    steel_grey: ['#36414a', '#7c8d99', '#a9bac4'],
    dark_fierce: ['#1e1510', '#4f3524', '#6d4b32'],
    pale_violet: ['#3a2e4c', '#8b78ab', '#bdb0d4'],
    corrupt_violet: ['#4c1882', '#b95cff', '#e6bdff'],
    magma_slit: ['#8f1e04', '#ff7b1c', '#ffe278'],
    void_slit: ['#3d0d6e', '#a93eff', '#ecc9ff'],
  };
  const [outer, mid, inner] = palette[tone];

  // Note: equirectangular sphere compresses slightly around equator, iris spans ~r=38px on 256px canvas
  const irisR = isSlit ? 56 : 42;
  const ig = ctx.createRadialGradient(cx, cy, irisR * 0.22, cx, cy, irisR);
  ig.addColorStop(0, inner);
  ig.addColorStop(0.55, mid);
  ig.addColorStop(0.88, outer);
  ig.addColorStop(1, '#100d0c');
  ctx.fillStyle = ig;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Radial iris crypt fibers
  const rng = mulberry32(8123);
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2 + (rng() - 0.5) * 0.04;
    ctx.strokeStyle = rng() > 0.45 ? inner : outer;
    ctx.globalAlpha = 0.28 + rng() * 0.34;
    ctx.lineWidth = 0.9 + rng() * 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (irisR * 0.34), cy + Math.sin(a) * (irisR * 0.34));
    ctx.lineTo(cx + Math.cos(a) * (irisR * 0.9), cy + Math.sin(a) * (irisR * 0.9));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Pupil
  ctx.fillStyle = '#070607';
  ctx.beginPath();
  if (isSlit) {
    ctx.ellipse(cx, cy, 8.5, irisR * 0.82, 0, 0, Math.PI * 2);
  } else {
    ctx.arc(cx, cy, irisR * 0.39, 0, Math.PI * 2);
  }
  ctx.fill();

  // Crisp realistic cinema catchlight glint (slightly offset upper-left)
  ctx.fillStyle = 'rgba(255, 252, 246, 0.92)';
  ctx.beginPath();
  ctx.ellipse(cx - 11, cy - 11, 6.2, 4.8, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(218, 232, 255, 0.45)';
  ctx.beginPath();
  ctx.arc(cx + 10, cy + 9, 2.8, 0, Math.PI * 2);
  ctx.fill();

  return toTex(c, true, 1, 1, true);
}

function generatePlateArmorMaps(engraved: boolean): PbrMapSet {
  const S = 512;
  const rng = mulberry32(engraved ? 992 : 441);
  const [cMap, ctx] = makeCanvas(S, S);
  const [cBump, bCtx] = makeCanvas(S, S);
  const [cRough, rCtx] = makeCanvas(S, S);
  const [cEmis, eCtx] = makeCanvas(S, S);

  ctx.fillStyle = engraved ? '#34333a' : '#8a8f96';
  ctx.fillRect(0, 0, S, S);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = engraved ? 'rgb(112,112,112)' : 'rgb(104,104,104)';
  rCtx.fillRect(0, 0, S, S);

  // Subtle hammered dimples
  for (let i = 0; i < 320; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 8 + rng() * 24;
    const bright = rng() > 0.5;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, bright ? 'rgba(255,255,255,0.065)' : 'rgba(0,0,0,0.09)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    const bg = bCtx.createRadialGradient(x, y, 1, x, y, r);
    bg.addColorStop(0, bright ? 'rgba(170,170,170,0.22)' : 'rgba(84,84,84,0.26)');
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    bCtx.fillStyle = bg;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();

    rCtx.fillStyle = bright ? 'rgba(82,82,82,0.14)' : 'rgba(168,168,168,0.18)';
    rCtx.beginPath();
    rCtx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Fine directional brushed metal streaks
  for (let i = 0; i < 950; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const len = 18 + rng() * 64;
    const a = (rng() - 0.5) * 0.24;
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }

  // Battle scratches & micro-gouges
  for (let i = 0; i < 110; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const len = 10 + rng() * 48;
    const a = rng() * Math.PI * 2;
    const x2 = x + Math.cos(a) * len;
    const y2 = y + Math.sin(a) * len;
    ctx.strokeStyle = 'rgba(235, 240, 248, 0.26)';
    ctx.lineWidth = 1.0 + rng() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(16, 18, 22, 0.34)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(x + 1, y + 1);
    ctx.lineTo(x2 + 1, y2 + 1);
    ctx.stroke();

    bCtx.strokeStyle = 'rgb(38,38,38)';
    bCtx.lineWidth = 1.6;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x2, y2);
    bCtx.stroke();

    rCtx.strokeStyle = 'rgb(52,52,52)';
    rCtx.lineWidth = 1.4;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x2, y2);
    rCtx.stroke();
  }

  // Panel seam line + subtle rivets
  ctx.strokeStyle = 'rgba(14,16,20,0.45)';
  ctx.lineWidth = 2.4;
  ctx.strokeRect(10, 10, S - 20, S - 20);
  bCtx.strokeStyle = 'rgb(42,42,42)';
  bCtx.lineWidth = 3;
  bCtx.strokeRect(10, 10, S - 20, S - 20);
  for (let p = 32; p <= S - 32; p += 48) {
    for (const [rx, ry] of [
      [p, 22],
      [p, S - 22],
      [22, p],
      [S - 22, p],
    ]) {
      ctx.fillStyle = engraved ? '#9b7d3b' : '#b7bec8';
      ctx.beginPath();
      ctx.arc(rx, ry, 3.6, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = 'rgb(228,228,228)';
      bCtx.beginPath();
      bCtx.arc(rx, ry, 3.8, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  if (engraved) {
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, S, S);
    // Tarnished antique gold gothic filigree scrollwork
    ctx.strokeStyle = '#a88743';
    ctx.lineWidth = 3.2;
    bCtx.strokeStyle = 'rgb(208,208,208)';
    bCtx.lineWidth = 3.6;
    rCtx.strokeStyle = 'rgb(74,74,74)';
    rCtx.lineWidth = 3.4;
    eCtx.strokeStyle = '#3c2559';
    eCtx.lineWidth = 1.8;

    for (let row = 64; row < S; row += 128) {
      for (let col = 64; col < S; col += 128) {
        const drawMotif = (t: CanvasRenderingContext2D) => {
          t.beginPath();
          t.moveTo(col - 42, row);
          t.bezierCurveTo(col - 24, row - 40, col + 24, row - 40, col + 42, row);
          t.bezierCurveTo(col + 24, row + 40, col - 24, row + 40, col - 42, row);
          t.stroke();
          t.beginPath();
          t.moveTo(col, row - 34);
          t.lineTo(col + 16, row);
          t.lineTo(col, row + 34);
          t.lineTo(col - 16, row);
          t.closePath();
          t.stroke();
        };
        drawMotif(ctx);
        drawMotif(bCtx);
        drawMotif(rCtx);
        drawMotif(eCtx);
      }
    }
  }

  return {
    map: toTex(cMap, true, 1, 1),
    bumpMap: toTex(cBump, false, 1, 1),
    roughnessMap: toTex(cRough, false, 1, 1),
    ...(engraved ? { emissiveMap: toTex(cEmis, true, 1, 1) } : {}),
  };
}

function generateLeatherMaps(): PbrMapSet {
  const S = 512;
  const rng = mulberry32(519);
  const [cMap, ctx] = makeCanvas(S, S);
  const [cBump, bCtx] = makeCanvas(S, S);
  const [cRough, rCtx] = makeCanvas(S, S);

  ctx.fillStyle = '#5a463a';
  ctx.fillRect(0, 0, S, S);
  bCtx.fillStyle = 'rgb(112,112,112)';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = 'rgb(196,196,196)';
  rCtx.fillRect(0, 0, S, S);

  // Pebbled hide grain cells
  for (let i = 0; i < 4200; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 1.6 + rng() * 3.4;
    const shade = Math.floor((rng() - 0.5) * 34);
    ctx.fillStyle = `rgb(${90 + shade},${70 + shade},${58 + shade})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.65 + rng() * 0.55), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();

    const bv = 132 + Math.floor(rng() * 68);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.78, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Worn crease lines
  for (let i = 0; i < 48; i++) {
    const x = rng() * S;
    const y = rng() * S;
    ctx.strokeStyle = 'rgba(26,18,14,0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (rng() - 0.5) * 60, y + (rng() - 0.5) * 60, x + (rng() - 0.5) * 110, y + (rng() - 0.5) * 110);
    ctx.stroke();
  }

  // Double saddle-stitch border
  ctx.strokeStyle = '#9c8669';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([7, 6]);
  ctx.strokeRect(18, 18, S - 36, S - 36);
  ctx.setLineDash([]);

  rCtx.fillStyle = 'rgba(150,150,150,0.25)';
  for (let i = 0; i < 40; i++) {
    rCtx.beginPath();
    rCtx.arc(rng() * S, rng() * S, 18 + rng() * 36, 0, Math.PI * 2);
    rCtx.fill();
  }

  return {
    map: toTex(cMap, true, 1, 1),
    bumpMap: toTex(cBump, false, 1, 1),
    roughnessMap: toTex(cRough, false, 1, 1),
  };
}

function generateChainmailMaps(): PbrMapSet {
  const S = 256;
  const [cMap, ctx] = makeCanvas(S, S);
  const [cBump, bCtx] = makeCanvas(S, S);
  const [cRough, rCtx] = makeCanvas(S, S);

  ctx.fillStyle = '#1b1d22';
  ctx.fillRect(0, 0, S, S);
  bCtx.fillStyle = 'rgb(28,28,28)';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = 'rgb(218,218,218)';
  rCtx.fillRect(0, 0, S, S);

  const stepX = 16;
  const stepY = 12;
  for (let row = -1; row <= S / stepY + 1; row++) {
    const offset = (row & 1) * (stepX * 0.5);
    for (let col = -1; col <= S / stepX + 1; col++) {
      const x = col * stepX + offset;
      const y = row * stepY;
      ctx.strokeStyle = (row & 1) ? '#7c828c' : '#969da8';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(x, y, 7.2, 5.6, 0, 0, Math.PI * 2);
      ctx.stroke();

      bCtx.strokeStyle = (row & 1) ? 'rgb(196,196,196)' : 'rgb(232,232,232)';
      bCtx.lineWidth = 3.2;
      bCtx.beginPath();
      bCtx.ellipse(x, y, 7.2, 5.6, 0, 0, Math.PI * 2);
      bCtx.stroke();

      rCtx.strokeStyle = 'rgb(96,96,96)';
      rCtx.lineWidth = 3.2;
      rCtx.beginPath();
      rCtx.ellipse(x, y, 7.2, 5.6, 0, 0, Math.PI * 2);
      rCtx.stroke();
    }
  }

  return {
    map: toTex(cMap, true, 2, 2),
    bumpMap: toTex(cBump, false, 2, 2),
    roughnessMap: toTex(cRough, false, 2, 2),
  };
}

function generateClothMaps(embroidered: boolean): PbrMapSet {
  const S = 512;
  const rng = mulberry32(embroidered ? 742 : 337);
  const [cMap, ctx] = makeCanvas(S, S);
  const [cBump, bCtx] = makeCanvas(S, S);
  const [cRough, rCtx] = makeCanvas(S, S);

  ctx.fillStyle = embroidered ? '#1d2738' : '#7c8087';
  ctx.fillRect(0, 0, S, S);
  bCtx.fillStyle = 'rgb(122,122,122)';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = 'rgb(226,226,226)';
  rCtx.fillRect(0, 0, S, S);

  // Heavy wool warp and weft fibers
  for (let i = 0; i < S; i += 4) {
    const shade = (rng() - 0.5) * 18;
    ctx.strokeStyle = `rgba(${140 + shade},${140 + shade},${145 + shade},0.16)`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, S);
    ctx.moveTo(0, i);
    ctx.lineTo(S, i);
    ctx.stroke();

    const bv = 110 + (i % 8 === 0 ? 34 : -18);
    bCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.48)`;
    bCtx.lineWidth = 1.6;
    bCtx.beginPath();
    bCtx.moveTo(i, 0);
    bCtx.lineTo(i, S);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, i);
    bCtx.lineTo(S, i);
    bCtx.stroke();
  }

  // Vertical soft fabric drape shadowing
  for (let x = 0; x < S; x += 32) {
    const g = ctx.createLinearGradient(x, 0, x + 32, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.12)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 32, S);
  }

  if (embroidered) {
    // Tarnished antique gold embroidered border bands matching Auren's portrait
    const drawBand = (y: number, h: number) => {
      ctx.fillStyle = 'rgba(14, 18, 28, 0.72)';
      ctx.fillRect(0, y, S, h);
      ctx.strokeStyle = '#b4944e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, y + 4);
      ctx.lineTo(S, y + 4);
      ctx.moveTo(0, y + h - 4);
      ctx.lineTo(S, y + h - 4);
      ctx.stroke();
      for (let x = 16; x < S; x += 32) {
        ctx.strokeStyle = '#c8aa66';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(x - 10, y + h / 2);
        ctx.lineTo(x, y + 9);
        ctx.lineTo(x + 10, y + h / 2);
        ctx.lineTo(x, y + h - 9);
        ctx.closePath();
        ctx.stroke();

        bCtx.strokeStyle = 'rgb(225,225,225)';
        bCtx.lineWidth = 2.4;
        bCtx.stroke();

        rCtx.strokeStyle = 'rgb(108,108,108)';
        rCtx.lineWidth = 2.4;
        rCtx.stroke();
      }
    };
    drawBand(18, 42);
    drawBand(S - 64, 46);
  }

  return {
    map: toTex(cMap, true, 1, 1),
    bumpMap: toTex(cBump, false, 1, 1),
    roughnessMap: toTex(cRough, false, 1, 1),
  };
}

function generateHairStrandMaps(): PbrMapSet {
  const S = 256;
  const rng = mulberry32(614);
  const [cMap, ctx] = makeCanvas(S, S);
  const [cBump, bCtx] = makeCanvas(S, S);
  const [cRough, rCtx] = makeCanvas(S, S);

  ctx.fillStyle = '#9a9690';
  ctx.fillRect(0, 0, S, S);
  bCtx.fillStyle = 'rgb(120,120,120)';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = 'rgb(165,165,165)';
  rCtx.fillRect(0, 0, S, S);

  for (let i = 0; i < 680; i++) {
    const x = rng() * S;
    const drift = (rng() - 0.5) * 14;
    const tone = 82 + Math.floor(rng() * 148);
    ctx.strokeStyle = `rgba(${tone},${tone},${tone},0.55)`;
    ctx.lineWidth = 0.8 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + drift, S * 0.33, x - drift, S * 0.66, x, S);
    ctx.stroke();

    const bv = 50 + Math.floor(rng() * 190);
    bCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.65)`;
    bCtx.lineWidth = 1.1;
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.bezierCurveTo(x + drift, S * 0.33, x - drift, S * 0.66, x, S);
    bCtx.stroke();
  }

  // Subtle horizontal anisotropic sheen highlight band
  const hg = rCtx.createLinearGradient(0, 0, 0, S);
  hg.addColorStop(0, 'rgb(198,198,198)');
  hg.addColorStop(0.42, 'rgb(112,112,112)');
  hg.addColorStop(0.58, 'rgb(118,118,118)');
  hg.addColorStop(1, 'rgb(206,206,206)');
  rCtx.fillStyle = hg;
  rCtx.fillRect(0, 0, S, S);

  return {
    map: toTex(cMap, true, 1, 1),
    bumpMap: toTex(cBump, false, 1, 1),
    roughnessMap: toTex(cRough, false, 1, 1),
  };
}

function generateDragonScaleMaps(): PbrMapSet {
  const S = 512;
  const rng = mulberry32(888);
  const [cMap, ctx] = makeCanvas(S, S);
  const [cBump, bCtx] = makeCanvas(S, S);
  const [cRough, rCtx] = makeCanvas(S, S);
  const [cEmis, eCtx] = makeCanvas(S, S);

  ctx.fillStyle = '#191312';
  ctx.fillRect(0, 0, S, S);
  bCtx.fillStyle = 'rgb(26,26,26)';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = 'rgb(224,224,224)';
  rCtx.fillRect(0, 0, S, S);
  eCtx.fillStyle = '#360c02';
  eCtx.fillRect(0, 0, S, S);

  const stepX = 36;
  const stepY = 28;
  for (let row = -1; row <= S / stepY + 2; row++) {
    const ox = (row & 1) * (stepX * 0.5);
    for (let col = -1; col <= S / stepX + 1; col++) {
      const cx = col * stepX + ox + (rng() - 0.5) * 3;
      const cy = row * stepY + (rng() - 0.5) * 2;
      const w = 17 + rng() * 3;
      const h = 19 + rng() * 3;

      const path = (t: CanvasRenderingContext2D) => {
        t.beginPath();
        t.moveTo(cx, cy - h);
        t.quadraticCurveTo(cx + w, cy - h * 0.25, cx + w * 0.72, cy + h * 0.6);
        t.lineTo(cx, cy + h);
        t.lineTo(cx - w * 0.72, cy + h * 0.6);
        t.quadraticCurveTo(cx - w, cy - h * 0.25, cx, cy - h);
        t.closePath();
      };

      const v = 38 + Math.floor(rng() * 28);
      const sg = ctx.createLinearGradient(cx, cy - h, cx, cy + h);
      sg.addColorStop(0, `rgb(${v + 24},${v + 16},${v + 14})`);
      sg.addColorStop(0.55, `rgb(${v + 8},${v + 4},${v + 4})`);
      sg.addColorStop(1, `rgb(${Math.max(12, v - 14)},${Math.max(10, v - 14)},${Math.max(10, v - 12)})`);
      path(ctx);
      ctx.fillStyle = sg;
      ctx.fill();
      ctx.strokeStyle = '#120a08';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Central osteoderm ridge keel
      ctx.strokeStyle = `rgba(${v + 46},${v + 36},${v + 32},0.55)`;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(cx, cy - h * 0.78);
      ctx.lineTo(cx, cy + h * 0.78);
      ctx.stroke();

      // Bump height
      const bg = bCtx.createRadialGradient(cx, cy - 2, 2, cx, cy, h);
      bg.addColorStop(0, 'rgb(236,236,236)');
      bg.addColorStop(0.75, 'rgb(142,142,142)');
      bg.addColorStop(1, 'rgb(30,30,30)');
      path(bCtx);
      bCtx.fillStyle = bg;
      bCtx.fill();

      // Glossy ridge tops, matte crevices
      path(rCtx);
      rCtx.fillStyle = `rgb(${112 + Math.floor(rng() * 44)},${112 + Math.floor(rng() * 44)},${112 + Math.floor(rng() * 44)})`;
      rCtx.fill();

      // Occlude emissive glow inside the thick scale plates so ember veins peek only between crevices
      path(eCtx);
      eCtx.fillStyle = rng() < 0.08 ? '#5c1804' : '#000000';
      eCtx.fill();
    }
  }

  return {
    map: toTex(cMap, true, 2, 2),
    bumpMap: toTex(cBump, false, 2, 2),
    roughnessMap: toTex(cRough, false, 2, 2),
    emissiveMap: toTex(cEmis, true, 2, 2),
  };
}

function generateWingMembraneMaps(): PbrMapSet {
  const S = 512;
  const rng = mulberry32(911);
  const [cMap, ctx] = makeCanvas(S, S);
  const [cBump, bCtx] = makeCanvas(S, S);
  const [cRough, rCtx] = makeCanvas(S, S);
  const [cEmis, eCtx] = makeCanvas(S, S);

  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, '#2a1d1a');
  g.addColorStop(0.62, '#3d2219');
  g.addColorStop(1, '#221412');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

  bCtx.fillStyle = 'rgb(126,126,126)';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = 'rgb(184,184,184)';
  rCtx.fillRect(0, 0, S, S);

  const eg = eCtx.createRadialGradient(S * 0.5, S * 0.45, 24, S * 0.5, S * 0.5, S * 0.55);
  eg.addColorStop(0, '#5a1e08');
  eg.addColorStop(0.7, '#220a03');
  eg.addColorStop(1, '#050201');
  eCtx.fillStyle = eg;
  eCtx.fillRect(0, 0, S, S);

  // Subtle stretch striations
  for (let i = 0; i < 420; i++) {
    const x = rng() * S;
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(98,48,32,0.12)' : 'rgba(12,8,6,0.18)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.quadraticCurveTo(x + (rng() - 0.5) * 44, S * 0.5, x + (rng() - 0.5) * 28, S);
    ctx.stroke();
  }

  // Organic branching capillary veins
  for (let v = 0; v < 26; v++) {
    let x = rng() * S;
    let y = 0;
    const width = 1.4 + rng() * 2.2;
    for (let seg = 0; seg < 10; seg++) {
      const nx = x + (rng() - 0.5) * 58;
      const ny = y + S / 9.5;
      ctx.strokeStyle = 'rgba(126, 44, 22, 0.42)';
      ctx.lineWidth = width * (1 - seg * 0.07);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();

      bCtx.strokeStyle = 'rgb(192,192,192)';
      bCtx.lineWidth = width;
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.lineTo(nx, ny);
      bCtx.stroke();

      eCtx.strokeStyle = 'rgba(218, 76, 18, 0.55)';
      eCtx.lineWidth = width * 0.7;
      eCtx.beginPath();
      eCtx.moveTo(x, y);
      eCtx.lineTo(nx, ny);
      eCtx.stroke();

      x = nx;
      y = ny;
    }
  }

  return {
    map: toTex(cMap, true, 1, 1, true),
    bumpMap: toTex(cBump, false, 1, 1, true),
    roughnessMap: toTex(cRough, false, 1, 1, true),
    emissiveMap: toTex(cEmis, true, 1, 1, true),
  };
}

function generateBeastHideMaps(): PbrMapSet {
  const S = 256;
  const rng = mulberry32(773);
  const [cMap, ctx] = makeCanvas(S, S);
  const [cBump, bCtx] = makeCanvas(S, S);
  const [cRough, rCtx] = makeCanvas(S, S);

  ctx.fillStyle = '#332d2b';
  ctx.fillRect(0, 0, S, S);
  bCtx.fillStyle = 'rgb(96,96,96)';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = 'rgb(228,228,228)';
  rCtx.fillRect(0, 0, S, S);

  for (let i = 0; i < 1800; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const len = 7 + rng() * 14;
    const v = 34 + Math.floor(rng() * 58);
    ctx.strokeStyle = `rgba(${v + 4},${v},${v - 2},0.62)`;
    ctx.lineWidth = 1.0 + rng() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 5, y + len);
    ctx.stroke();

    const bv = 72 + Math.floor(rng() * 160);
    bCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.65)`;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + (rng() - 0.5) * 4, y + len);
    bCtx.stroke();
  }

  return {
    map: toTex(cMap, true, 2, 2),
    bumpMap: toTex(cBump, false, 2, 2),
    roughnessMap: toTex(cRough, false, 2, 2),
  };
}

let cachedPack: CharacterTexturePack | null = null;

export function getCharacterTexturePack(): CharacterTexturePack {
  if (cachedPack) return cachedPack;

  const faces: Record<FaceVariant, PbrMapSet> = {
    awakened: generateFaceMaps(FACE_PALETTES.awakened),
    auren: generateFaceMaps(FACE_PALETTES.auren),
    lyra: generateFaceMaps(FACE_PALETTES.lyra),
    shadow_lyra: generateFaceMaps(FACE_PALETTES.shadow_lyra),
    drakon: generateFaceMaps(FACE_PALETTES.drakon),
    malakor: generateFaceMaps(FACE_PALETTES.malakor),
    frost_jarl: generateFaceMaps(FACE_PALETTES.frost_jarl),
    reaver: generateFaceMaps(FACE_PALETTES.reaver),
    soldier: generateFaceMaps(FACE_PALETTES.soldier),
    villager: generateFaceMaps(FACE_PALETTES.villager),
  };

  const eyes: Record<EyeTone, THREE.CanvasTexture> = {
    hazel: generateEyeTexture('hazel'),
    ice_blue: generateEyeTexture('ice_blue'),
    steel_grey: generateEyeTexture('steel_grey'),
    dark_fierce: generateEyeTexture('dark_fierce'),
    pale_violet: generateEyeTexture('pale_violet'),
    corrupt_violet: generateEyeTexture('corrupt_violet'),
    magma_slit: generateEyeTexture('magma_slit'),
    void_slit: generateEyeTexture('void_slit'),
  };

  const plateArmor = generatePlateArmorMaps(false);
  const engravedArmor = generatePlateArmorMaps(true);
  const leather = generateLeatherMaps();
  const chainmail = generateChainmailMaps();
  const wovenCloth = generateClothMaps(false);
  const embroideredRobe = generateClothMaps(true);
  const hairStrands = generateHairStrandMaps();
  const dragonScale = generateDragonScaleMaps();
  const wingMembrane = generateWingMembraneMaps();
  const beastHide = generateBeastHideMaps();

  const allSets: PbrMapSet[] = [
    ...Object.values(faces),
    plateArmor,
    engravedArmor,
    leather,
    chainmail,
    wovenCloth,
    embroideredRobe,
    hairStrands,
    dragonScale,
    wingMembrane,
    beastHide,
  ];

  cachedPack = {
    faces,
    eyes,
    plateArmor,
    engravedArmor,
    leather,
    chainmail,
    wovenCloth,
    embroideredRobe,
    hairStrands,
    dragonScale,
    wingMembrane,
    beastHide,
    dispose() {
      for (const s of allSets) {
        s.map.dispose();
        s.bumpMap.dispose();
        s.roughnessMap.dispose();
        s.emissiveMap?.dispose();
      }
      for (const t of Object.values(eyes)) t.dispose();
      cachedPack = null;
    },
  };

  return cachedPack;
}
