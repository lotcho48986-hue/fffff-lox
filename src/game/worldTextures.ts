import * as THREE from 'three';

export interface WorldPbrSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

export interface WorldTextureSuite {
  ashlar: WorldPbrSet;          // Weathered medieval limestone masonry (Eldoria walls, bridge, palace)
  darkAshlar: WorldPbrSet;      // Aged dark slate-granite masonry (Shadow Lands, deep ruins)
  mossStone: WorldPbrSet;       // Moss-stained ancient carved rock masonry (Whisper Temple)
  sandstone: WorldPbrSet;       // Carved desert sandstone blocks (pyramids, colonnade, colossi)
  seaMarble: WorldPbrSet;       // Patinated pale veined marble (Floating Isles & Sunken Kingdom)
  volcanicBasalt: WorldPbrSet;  // Natural fractured volcanic basalt strata (NO brick grid lines)
  graniteRock: WorldPbrSet;     // Natural weathered alpine/meadow granite boulders & cliff crags
  forestMossRock: WorldPbrSet;  // Natural mossy damp forest boulders & lagoon outcrops
  erodedSandstone: WorldPbrSet; // Natural wind-stratified desert rock outcrops
  slateRoof: WorldPbrSet;       // Overlapping dark-blue medieval slate roof shingles
  clayRoof: WorldPbrSet;        // Weathered terracotta clay roof tiles
  halfTimber: WorldPbrSet;      // Aged medieval plaster framed with dark oak half-timber beams
  woodBark: WorldPbrSet;        // Deeply furrowed natural tree bark with lichen flecks
  timberPlank: WorldPbrSet;     // Rough-hewn weathered oak planks & beams
  obsidianRock: WorldPbrSet;    // Alias kept for volcanic basalt strata compatibility
  glacialIce: WorldPbrSet;      // Translucent-feel fractured alpine glacier ice
  foliageLeaf: WorldPbrSet;     // Organic dappled leaf-cluster micro-detail & bump
  mushroomCap: WorldPbrSet;     // Spotted bioluminescent fungal cap pores & radial striations
  terrainMicro: WorldPbrSet;    // Seamless multi-scale soil/grass/pebble ground detail
  cobbleRoad: WorldPbrSet;      // Rounded medieval weathered cobblestone road/bridge deck
  wheatField: WorldPbrSet;      // Furrowed swaying golden wheat field stalks
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}

function makeRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 48271) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function finishTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  aniso: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

/** Paints seamless wrapped organic mottling specks/blotches on a 2D canvas. */
function paintWrappedSpecks(
  ctx: CanvasRenderingContext2D,
  size: number,
  rng: () => number,
  count: number,
  minR: number,
  maxR: number,
  colorFn: () => string,
): void {
  for (let i = 0; i < count; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = minR + rng() * (maxR - minR);
    const ry = rx * (0.45 + rng() * 0.85);
    const col = colorFn();
    ctx.fillStyle = col;
    for (let ox = -1; ox <= 1; ox++) {
      if (ox === -1 && x - rx > 0) continue;
      if (ox === 1 && x + rx < size) continue;
      for (let oy = -1; oy <= 1; oy++) {
        if (oy === -1 && y - ry > 0) continue;
        if (oy === 1 && y + ry < size) continue;
        ctx.beginPath();
        ctx.ellipse(x + ox * size, y + oy * size, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function buildStoneBlockSet(opts: {
  size: number;
  seed: number;
  rows: number;
  cols: number;
  mortarHex: string;
  baseRgb: [number, number, number];
  variance: number;
  warmShift: number;
  mossStrength: number;
  mossHex?: string;
  crackCount: number;
  repeat: [number, number];
  aniso: number;
  baseRough: number;
}): WorldPbrSet {
  const { size, seed, rows, cols, mortarHex, baseRgb, variance, warmShift, mossStrength, crackCount, repeat, aniso, baseRough } = opts;
  const rng = makeRng(seed);
  const [cMap, ctx] = makeCanvas(size);
  const [cBump, bCtx] = makeCanvas(size);
  const [cRough, rCtx] = makeCanvas(size);

  ctx.fillStyle = mortarHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#242424';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e8e8e8';
  rCtx.fillRect(0, 0, size, size);

  const rowH = size / rows;
  const colW = size / cols;
  const gap = Math.max(1.4, size / 240);

  for (let r = 0; r < rows; r++) {
    const rowShift = ((r * 37 + (r % 2) * 50) % 100) / 100 * colW;
    const y0 = r * rowH;
    const h = rowH - gap;
    for (let c = -1; c <= cols + 1; c++) {
      const wJitter = 1 + (rng() - 0.5) * 0.14;
      const bw = colW * wJitter - gap;
      const bx = c * colW + rowShift;
      const delta = (rng() - 0.5) * variance * 2;
      const warm = (rng() - 0.35) * warmShift;
      const rr = Math.max(16, Math.min(242, Math.round(baseRgb[0] + delta + warm)));
      const gg = Math.max(16, Math.min(242, Math.round(baseRgb[1] + delta + warm * 0.45)));
      const bb = Math.max(16, Math.min(242, Math.round(baseRgb[2] + delta - warm * 0.55)));

      const grad = ctx.createLinearGradient(bx, y0, bx, y0 + h);
      grad.addColorStop(0, `rgb(${Math.min(250, rr + 14)},${Math.min(250, gg + 12)},${Math.min(250, bb + 10)})`);
      grad.addColorStop(0.18, `rgb(${rr},${gg},${bb})`);
      grad.addColorStop(0.84, `rgb(${Math.max(10, rr - 10)},${Math.max(10, gg - 10)},${Math.max(10, bb - 11)})`);
      grad.addColorStop(1, `rgb(${Math.max(8, rr - 22)},${Math.max(8, gg - 22)},${Math.max(8, bb - 22)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(bx + gap * 0.5, y0 + gap * 0.5, bw, h);

      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,250,240,0.06)' : 'rgba(15,12,10,0.09)';
      ctx.fillRect(bx + gap * 0.5, y0 + h * (0.28 + rng() * 0.45), bw, 1.5 + rng() * 3.5);

      const bVal = Math.max(90, Math.min(235, Math.round(168 + delta * 1.15)));
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.fillRect(bx + gap * 0.7, y0 + gap * 0.7, bw - 0.5, h - 0.5);
      bCtx.strokeStyle = 'rgb(70,70,70)';
      bCtx.lineWidth = 1.4;
      bCtx.strokeRect(bx + gap, y0 + gap, bw - 1.2, h - 1.2);

      const rVal = Math.max(95, Math.min(242, Math.round(baseRough + (rng() - 0.5) * 48)));
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(bx + gap * 0.5, y0 + gap * 0.5, bw, h);
    }
  }

  paintWrappedSpecks(ctx, size, rng, 1500, 1.0, 5.5, () =>
    rng() > 0.48
      ? `rgba(24,20,16,${0.04 + rng() * 0.11})`
      : `rgba(242,236,224,${0.03 + rng() * 0.08})`,
  );
  paintWrappedSpecks(bCtx, size, rng, 1200, 0.8, 3.8, () => {
    const v = rng() > 0.5 ? 210 : 92;
    return `rgba(${v},${v},${v},0.22)`;
  });

  for (let i = 0; i < 42; i++) {
    const sx = rng() * size;
    const sy = rng() * size;
    const sw = 4 + rng() * 14;
    const sh = 38 + rng() * 110;
    const sg = ctx.createLinearGradient(sx, sy, sx, sy + sh);
    sg.addColorStop(0, 'rgba(26,24,20,0)');
    sg.addColorStop(0.28, `rgba(26,24,20,${0.06 + rng() * 0.09})`);
    sg.addColorStop(1, 'rgba(26,24,20,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(sx, sy, sw, sh);
  }

  if (mossStrength > 0) {
    const mossColor = opts.mossHex ?? '52,72,44';
    paintWrappedSpecks(ctx, size, rng, Math.round(280 * mossStrength), 3.5, 16, () =>
      `rgba(${mossColor},${(0.08 + rng() * 0.22) * mossStrength})`,
    );
    paintWrappedSpecks(rCtx, size, rng, Math.round(140 * mossStrength), 4, 15, () =>
      `rgba(242,242,242,${0.32 * mossStrength})`,
    );
  }

  for (let i = 0; i < crackCount; i++) {
    let cx = rng() * size;
    let cy = rng() * size;
    ctx.strokeStyle = 'rgba(18,15,12,0.42)';
    bCtx.strokeStyle = 'rgba(20,20,20,0.68)';
    ctx.lineWidth = 0.8 + rng() * 0.8;
    bCtx.lineWidth = 1.1 + rng() * 0.9;
    ctx.beginPath();
    bCtx.beginPath();
    ctx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    const segs = 3 + Math.floor(rng() * 5);
    for (let s = 0; s < segs; s++) {
      cx += (rng() - 0.5) * 26;
      cy += (rng() - 0.3) * 22;
      ctx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    ctx.stroke();
    bCtx.stroke();
  }

  return {
    map: finishTex(cMap, true, repeat[0], repeat[1], aniso),
    bumpMap: finishTex(cBump, false, repeat[0], repeat[1], aniso),
    roughnessMap: finishTex(cRough, false, repeat[0], repeat[1], aniso),
  };
}

/**
 * Pure natural geological rock strata (NO rectangular brick/mortar seams):
 * layered mineral bands, organic lichen/moss speckles, erosion crevices & fractures.
 */
function buildNaturalRockSet(opts: {
  size: number;
  seed: number;
  baseRgb: [number, number, number];
  accentRgb: [number, number, number];
  strataTilt: number;
  crackCount: number;
  mossStrength: number;
  mossHex?: string;
  lichenHex?: string;
  repeat: [number, number];
  aniso: number;
  baseRough: number;
}): WorldPbrSet {
  const { size, seed, baseRgb, accentRgb, strataTilt, crackCount, mossStrength, repeat, aniso, baseRough } = opts;
  const rng = makeRng(seed);
  const [cMap, ctx] = makeCanvas(size);
  const [cBump, bCtx] = makeCanvas(size);
  const [cRough, rCtx] = makeCanvas(size);

  ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#828282';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
  rCtx.fillRect(0, 0, size, size);

  // Broad mineral tone clouding (eliminates repeating pattern)
  paintWrappedSpecks(ctx, size, rng, 110, size * 0.08, size * 0.24, () => {
    const t = rng();
    const rr = Math.round(baseRgb[0] * (1 - t) + accentRgb[0] * t);
    const gg = Math.round(baseRgb[1] * (1 - t) + accentRgb[1] * t);
    const bb = Math.round(baseRgb[2] * (1 - t) + accentRgb[2] * t);
    return `rgba(${rr},${gg},${bb},${0.22 + rng() * 0.24})`;
  });

  // Irregular geological sedimentary / volcanic bedding strata lines
  for (let i = 0; i < 62; i++) {
    let y = rng() * size;
    const thick = 2.0 + rng() * 10.5;
    const bright = rng() > 0.48;
    const col = bright
      ? `rgba(${Math.min(245, accentRgb[0] + 18)},${Math.min(245, accentRgb[1] + 18)},${Math.min(245, accentRgb[2] + 16)},${0.12 + rng() * 0.16})`
      : `rgba(${Math.max(6, baseRgb[0] - 24)},${Math.max(6, baseRgb[1] - 24)},${Math.max(6, baseRgb[2] - 22)},${0.16 + rng() * 0.20})`;
    const bVal = bright ? 166 + Math.round(rng() * 44) : 52 + Math.round(rng() * 34);
    ctx.strokeStyle = col;
    bCtx.strokeStyle = `rgba(${bVal},${bVal},${bVal},0.48)`;
    ctx.lineWidth = thick;
    bCtx.lineWidth = thick * 0.85;
    ctx.beginPath();
    bCtx.beginPath();
    ctx.moveTo(-16, y);
    bCtx.moveTo(-16, y);
    const steps = 8;
    for (let s = 1; s <= steps; s++) {
      const px = (s / steps) * (size + 32) - 16;
      y += Math.sin(s * 0.9 + i) * 6 + strataTilt * 4;
      ctx.lineTo(px, y);
      bCtx.lineTo(px, y);
    }
    ctx.stroke();
    bCtx.stroke();
  }

  // Medium fractured stone pitting & mineral speckles
  paintWrappedSpecks(ctx, size, rng, 1900, 1.0, 5.8, () =>
    rng() > 0.45
      ? `rgba(12,11,13,${0.08 + rng() * 0.16})`
      : `rgba(${Math.min(245, accentRgb[0] + 32)},${Math.min(245, accentRgb[1] + 30)},${Math.min(245, accentRgb[2] + 28)},${0.06 + rng() * 0.12})`,
  );
  paintWrappedSpecks(bCtx, size, rng, 1600, 0.9, 4.6, () => {
    const v = rng() > 0.5 ? 220 : 42;
    return `rgba(${v},${v},${v},0.30)`;
  });
  paintWrappedSpecks(rCtx, size, rng, 460, 4, 18, () => {
    const v = Math.max(70, Math.min(245, Math.round(baseRough + (rng() - 0.5) * 84)));
    return `rgba(${v},${v},${v},0.38)`;
  });

  // Natural moss patches & crusty lichen speckles
  if (mossStrength > 0) {
    const mossRgb = opts.mossHex ?? '46,74,40';
    const lichRgb = opts.lichenHex ?? '156,162,130';
    paintWrappedSpecks(ctx, size, rng, Math.round(340 * mossStrength), 4.5, 22, () =>
      `rgba(${mossRgb},${(0.14 + rng() * 0.30) * mossStrength})`,
    );
    paintWrappedSpecks(ctx, size, rng, Math.round(140 * mossStrength), 1.6, 5.5, () =>
      `rgba(${lichRgb},${(0.16 + rng() * 0.24) * mossStrength})`,
    );
    paintWrappedSpecks(rCtx, size, rng, Math.round(200 * mossStrength), 4, 18, () =>
      `rgba(242,242,242,${0.42 * mossStrength})`,
    );
  }

  // Sharp angular fault fractures crisscrossing rock face
  for (let i = 0; i < crackCount; i++) {
    let cx = rng() * size;
    let cy = rng() * size;
    ctx.strokeStyle = `rgba(10,9,11,${0.35 + rng() * 0.28})`;
    bCtx.strokeStyle = 'rgba(18,18,18,0.82)';
    ctx.lineWidth = 0.9 + rng() * 1.4;
    bCtx.lineWidth = 1.2 + rng() * 1.6;
    ctx.beginPath();
    bCtx.beginPath();
    ctx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    const segs = 4 + Math.floor(rng() * 6);
    for (let s = 0; s < segs; s++) {
      cx += (rng() - 0.42) * 34;
      cy += (rng() - 0.32) * 32;
      ctx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    ctx.stroke();
    bCtx.stroke();
  }

  return {
    map: finishTex(cMap, true, repeat[0], repeat[1], aniso),
    bumpMap: finishTex(cBump, false, repeat[0], repeat[1], aniso),
    roughnessMap: finishTex(cRough, false, repeat[0], repeat[1], aniso),
  };
}

function buildRoofTileSet(
  seed: number,
  baseRgb: [number, number, number],
  variance: number,
  repeat: [number, number],
  aniso: number,
  rounded: boolean,
): WorldPbrSet {
  const size = 256;
  const rng = makeRng(seed);
  const [cMap, ctx] = makeCanvas(size);
  const [cBump, bCtx] = makeCanvas(size);
  ctx.fillStyle = `rgb(${Math.max(8, baseRgb[0] - 28)},${Math.max(8, baseRgb[1] - 28)},${Math.max(8, baseRgb[2] - 26)})`;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#303030';
  bCtx.fillRect(0, 0, size, size);

  const rows = 12;
  const cols = 10;
  const rh = size / rows;
  const cw = size / cols;
  for (let r = 0; r < rows; r++) {
    const shift = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + shift;
      const y = r * rh;
      const d = (rng() - 0.5) * variance * 2;
      const rr = Math.max(8, Math.min(235, Math.round(baseRgb[0] + d)));
      const gg = Math.max(8, Math.min(235, Math.round(baseRgb[1] + d)));
      const bb = Math.max(8, Math.min(235, Math.round(baseRgb[2] + d)));

      const g = ctx.createLinearGradient(x, y, x, y + rh);
      g.addColorStop(0, `rgb(${Math.max(5, rr - 18)},${Math.max(5, gg - 18)},${Math.max(5, bb - 16)})`);
      g.addColorStop(0.55, `rgb(${rr},${gg},${bb})`);
      g.addColorStop(1, `rgb(${Math.min(245, rr + 14)},${Math.min(245, gg + 14)},${Math.min(245, bb + 14)})`);
      ctx.fillStyle = g;
      bCtx.fillStyle = `rgb(${Math.round(150 + d * 1.1)},${Math.round(150 + d * 1.1)},${Math.round(150 + d * 1.1)})`;

      if (rounded) {
        ctx.beginPath();
        ctx.roundRect(x + 1, y, cw - 2, rh - 1.5, [0, 0, 5, 5]);
        ctx.fill();
        bCtx.beginPath();
        bCtx.roundRect(x + 1, y, cw - 2, rh - 1.5, [0, 0, 5, 5]);
        bCtx.fill();
      } else {
        ctx.fillRect(x + 1, y, cw - 2, rh - 1.5);
        bCtx.fillRect(x + 1, y, cw - 2, rh - 1.5);
      }
      ctx.fillStyle = 'rgba(8,10,16,0.34)';
      ctx.fillRect(x, y + rh - 2.2, cw, 2.2);
      bCtx.fillStyle = '#1e1e1e';
      bCtx.fillRect(x, y + rh - 2.2, cw, 2.2);
    }
  }
  paintWrappedSpecks(ctx, size, rng, 420, 1, 4.5, () =>
    rng() > 0.65 ? 'rgba(62,78,56,0.12)' : 'rgba(18,16,14,0.09)',
  );
  return {
    map: finishTex(cMap, true, repeat[0], repeat[1], aniso),
    bumpMap: finishTex(cBump, false, repeat[0], repeat[1], aniso),
  };
}

function buildHalfTimberSet(aniso: number): WorldPbrSet {
  const size = 256;
  const rng = makeRng(3141);
  const [cMap, ctx] = makeCanvas(size);
  const [cBump, bCtx] = makeCanvas(size);

  ctx.fillStyle = '#c9beaa';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, size, size);

  paintWrappedSpecks(ctx, size, rng, 950, 1.5, 9, () =>
    rng() > 0.5 ? 'rgba(128,114,94,0.09)' : 'rgba(232,224,208,0.10)',
  );
  const baseGrad = ctx.createLinearGradient(0, size * 0.72, 0, size);
  baseGrad.addColorStop(0, 'rgba(66,62,56,0)');
  baseGrad.addColorStop(0.28, 'rgba(72,68,62,0.86)');
  baseGrad.addColorStop(1, 'rgba(54,50,46,0.95)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, size * 0.72, size, size * 0.28);

  const drawBeam = (x1: number, y1: number, x2: number, y2: number, w: number) => {
    ctx.strokeStyle = '#3c2a1d';
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(98,74,52,0.28)';
    ctx.lineWidth = Math.max(1.5, w * 0.28);
    ctx.beginPath();
    ctx.moveTo(x1, y1 - 1);
    ctx.lineTo(x2, y2 - 1);
    ctx.stroke();

    bCtx.strokeStyle = '#d4d4d4';
    bCtx.lineWidth = w;
    bCtx.beginPath();
    bCtx.moveTo(x1, y1);
    bCtx.lineTo(x2, y2);
    bCtx.stroke();
  };

  drawBeam(0, 8, size, 8, 16);
  drawBeam(0, size * 0.42, size, size * 0.42, 13);
  drawBeam(0, size * 0.78, size, size * 0.78, 15);
  drawBeam(8, 0, 8, size, 16);
  drawBeam(size * 0.5, 0, size * 0.5, size * 0.78, 12);
  drawBeam(size - 8, 0, size - 8, size, 16);
  drawBeam(10, size * 0.42, size * 0.28, 10, 8);
  drawBeam(size - 10, size * 0.42, size * 0.72, 10, 8);

  return {
    map: finishTex(cMap, true, 1, 1, aniso),
    bumpMap: finishTex(cBump, false, 1, 1, aniso),
  };
}

function buildFurrowedBarkSet(seed: number, baseRgb: [number, number, number], repeat: [number, number], aniso: number): WorldPbrSet {
  const size = 256;
  const rng = makeRng(seed);
  const [cMap, ctx] = makeCanvas(size);
  const [cBump, bCtx] = makeCanvas(size);

  ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 480; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 1.6 + rng() * 5.2;
    const h = 22 + rng() * 92;
    const d = (rng() - 0.48) * 58;
    ctx.fillStyle = `rgba(${Math.max(16, Math.min(230, Math.round(baseRgb[0] + d)))},${Math.max(16, Math.min(220, Math.round(baseRgb[1] + d * 0.9)))},${Math.max(14, Math.min(200, Math.round(baseRgb[2] + d * 0.78)))},0.62)`;
    ctx.fillRect(x, y, w, h);
    if (y + h > size) ctx.fillRect(x, y - size, w, h);
    const bv = Math.max(16, Math.min(242, Math.round(128 + d * 2.1)));
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.66)`;
    bCtx.fillRect(x, y, w, h);
    if (y + h > size) bCtx.fillRect(x, y - size, w, h);
  }
  // Subtle mossy bark & pale lichen accents
  paintWrappedSpecks(ctx, size, rng, 110, 2.2, 8.5, () =>
    rng() > 0.35 ? 'rgba(64,96,60,0.22)' : 'rgba(156,162,136,0.16)',
  );

  return {
    map: finishTex(cMap, true, repeat[0], repeat[1], aniso),
    bumpMap: finishTex(cBump, false, repeat[0], repeat[1], aniso),
  };
}

function buildWoodPlankSet(aniso: number): WorldPbrSet {
  const size = 256;
  const rng = makeRng(5280);
  const [cMap, ctx] = makeCanvas(size);
  const [cBump, bCtx] = makeCanvas(size);
  ctx.fillStyle = '#3c291b';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#202020';
  bCtx.fillRect(0, 0, size, size);

  const planks = 8;
  const ph = size / planks;
  for (let p = 0; p < planks; p++) {
    const d = (rng() - 0.5) * 32;
    ctx.fillStyle = `rgb(${Math.round(124 + d)},${Math.round(92 + d * 0.8)},${Math.round(64 + d * 0.6)})`;
    ctx.fillRect(0, p * ph + 1, size, ph - 2);
    bCtx.fillStyle = `rgb(${Math.round(156 + d)},${Math.round(156 + d)},${Math.round(156 + d)})`;
    bCtx.fillRect(0, p * ph + 1, size, ph - 2);
    for (let g = 0; g < 18; g++) {
      const gy = p * ph + 2 + rng() * (ph - 4);
      ctx.fillStyle = rng() > 0.5 ? 'rgba(30,20,12,0.20)' : 'rgba(168,132,92,0.16)';
      ctx.fillRect(0, gy, size, 1 + rng() * 1.4);
      bCtx.fillStyle = rng() > 0.5 ? 'rgba(90,90,90,0.28)' : 'rgba(195,195,195,0.22)';
      bCtx.fillRect(0, gy, size, 1);
    }
  }
  return {
    map: finishTex(cMap, true, 2, 2, aniso),
    bumpMap: finishTex(cBump, false, 2, 2, aniso),
  };
}

function buildCobbleSet(aniso: number): WorldPbrSet {
  const size = 256;
  const rng = makeRng(6412);
  const [cMap, ctx] = makeCanvas(size);
  const [cBump, bCtx] = makeCanvas(size);
  const [cRough, rCtx] = makeCanvas(size);

  ctx.fillStyle = '#48433b';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1f1f1f';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#efefef';
  rCtx.fillRect(0, 0, size, size);

  const rows = 12;
  const cols = 10;
  const rh = size / rows;
  const cw = size / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * cw * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + off + 1.5 + (rng() - 0.5) * 1.6;
      const y = r * rh + 1.5 + (rng() - 0.5) * 1.4;
      const w = cw - 3.2;
      const h = rh - 3.2;
      const v = 136 + Math.round((rng() - 0.5) * 42);
      const warm = Math.round((rng() - 0.4) * 16);
      ctx.fillStyle = `rgb(${v + warm},${v + Math.round(warm * 0.5)},${v - Math.round(warm * 0.4)})`;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 4.5);
      ctx.fill();
      const bv = Math.round(150 + (rng() - 0.5) * 65);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.beginPath();
      bCtx.roundRect(x, y, w, h, 4.5);
      bCtx.fill();
      const rv = Math.round(135 + rng() * 68);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.beginPath();
      rCtx.roundRect(x, y, w, h, 4.5);
      rCtx.fill();
    }
  }
  return {
    map: finishTex(cMap, true, 3, 2, aniso),
    bumpMap: finishTex(cBump, false, 3, 2, aniso),
    roughnessMap: finishTex(cRough, false, 3, 2, aniso),
  };
}

function buildIceSet(aniso: number): WorldPbrSet {
  const size = 256;
  const rng = makeRng(7823);
  const [cMap, ctx] = makeCanvas(size);
  const [cBump, bCtx] = makeCanvas(size);
  const [cRough, rCtx] = makeCanvas(size);

  ctx.fillStyle = '#a4cde2';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#a8a8a8';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#3c3c3c';
  rCtx.fillRect(0, 0, size, size);

  paintWrappedSpecks(ctx, size, rng, 300, 4, 24, () =>
    rng() > 0.5 ? 'rgba(225,244,255,0.18)' : 'rgba(84,140,178,0.18)',
  );
  paintWrappedSpecks(rCtx, size, rng, 220, 4, 20, () =>
    rng() > 0.5 ? 'rgba(135,135,135,0.28)' : 'rgba(24,24,24,0.32)',
  );
  for (let i = 0; i < 40; i++) {
    let x = rng() * size;
    let y = rng() * size;
    ctx.strokeStyle = rng() > 0.35 ? 'rgba(232,248,255,0.54)' : 'rgba(54,104,138,0.44)';
    bCtx.strokeStyle = 'rgba(26,26,26,0.72)';
    ctx.lineWidth = 0.7 + rng() * 1.1;
    bCtx.lineWidth = 1.0 + rng() * 1.1;
    ctx.beginPath();
    bCtx.beginPath();
    ctx.moveTo(x, y);
    bCtx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rng() - 0.5) * 48;
      y += (rng() - 0.5) * 48;
      ctx.lineTo(x, y);
      bCtx.lineTo(x, y);
    }
    ctx.stroke();
    bCtx.stroke();
  }
  return {
    map: finishTex(cMap, true, 4, 4, aniso),
    bumpMap: finishTex(cBump, false, 4, 4, aniso),
    roughnessMap: finishTex(cRough, false, 4, 4, aniso),
  };
}

function buildMushroomCapSet(aniso: number): WorldPbrSet {
  const size = 256;
  const rng = makeRng(8421);
  const [cMap, ctx] = makeCanvas(size);
  const [cBump, bCtx] = makeCanvas(size);
  const [cRough, rCtx] = makeCanvas(size);

  ctx.fillStyle = '#328296';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#929292';
  rCtx.fillRect(0, 0, size, size);

  // Subtle fungal fibrous banding
  for (let y = 0; y < size; y += 3) {
    const shade = y < size * 0.35 ? 'rgba(18,44,58,0.16)' : 'rgba(92,218,232,0.14)';
    ctx.fillStyle = shade;
    ctx.fillRect(0, y, size, 2);
  }
  // Bioluminescent organic cap speckles & rim pores
  paintWrappedSpecks(ctx, size, rng, 160, 2.2, 8.5, () =>
    rng() > 0.25 ? 'rgba(198,252,255,0.52)' : 'rgba(18,54,72,0.34)',
  );
  paintWrappedSpecks(bCtx, size, rng, 160, 2.2, 8.5, () =>
    rng() > 0.35 ? 'rgba(220,220,220,0.42)' : 'rgba(50,50,50,0.36)',
  );
  paintWrappedSpecks(rCtx, size, rng, 140, 2.5, 9, () =>
    rng() > 0.5 ? 'rgba(56,56,56,0.35)' : 'rgba(180,180,180,0.35)',
  );

  return {
    map: finishTex(cMap, true, 2, 1, aniso),
    bumpMap: finishTex(cBump, false, 2, 1, aniso),
    roughnessMap: finishTex(cRough, false, 2, 1, aniso),
  };
}

function buildOrganicDetailSet(
  seed: number,
  size: number,
  baseVal: number,
  contrast: number,
  repeat: [number, number],
  aniso: number,
  isLeaf: boolean,
): WorldPbrSet {
  const rng = makeRng(seed);
  const [cMap, ctx] = makeCanvas(size);
  const [cBump, bCtx] = makeCanvas(size);
  const [cRough, rCtx] = makeCanvas(size);

  ctx.fillStyle = `rgb(${baseVal},${baseVal},${Math.max(0, baseVal - 3)})`;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = isLeaf ? '#c8c8c8' : '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  paintWrappedSpecks(ctx, size, rng, 200, size * 0.04, size * 0.14, () => {
    const v = Math.max(40, Math.min(254, Math.round(baseVal + (rng() - 0.5) * contrast * 0.95)));
    return `rgba(${v},${v},${v},0.18)`;
  });
  paintWrappedSpecks(ctx, size, rng, isLeaf ? 1150 : 1850, isLeaf ? 3.5 : 1.6, isLeaf ? 11 : 8.5, () => {
    const d = (rng() - 0.5) * contrast * 1.45;
    const v = Math.max(30, Math.min(255, Math.round(baseVal + d)));
    return isLeaf
      ? `rgba(${Math.max(20, v - 8)},${Math.min(255, v + 6)},${Math.max(20, v - 14)},0.34)`
      : `rgba(${v},${v},${Math.max(20, v - 4)},0.27)`;
  });
  paintWrappedSpecks(bCtx, size, rng, isLeaf ? 950 : 1850, 1.5, isLeaf ? 9 : 6.8, () => {
    const v = rng() > 0.5 ? 225 : 42;
    return `rgba(${v},${v},${v},0.36)`;
  });
  paintWrappedSpecks(rCtx, size, rng, 580, 3, 14, () => {
    const v = Math.round((isLeaf ? 168 : 196) + (rng() - 0.5) * 76);
    return `rgba(${v},${v},${v},0.34)`;
  });

  // Crisp soil pebbles & grass/grit flecks for high close-range ground richness
  for (let i = 0; i < (isLeaf ? 750 : 3200); i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = Math.max(32, Math.min(255, Math.round(baseVal + (rng() - 0.5) * contrast * 1.65)));
    ctx.fillStyle = `rgba(${v},${v},${v},0.32)`;
    ctx.fillRect(x, y, 1 + rng() * 2.4, 1.8 + rng() * 4.8);
  }

  return {
    map: finishTex(cMap, true, repeat[0], repeat[1], aniso),
    bumpMap: finishTex(cBump, false, repeat[0], repeat[1], aniso),
    roughnessMap: finishTex(cRough, false, repeat[0], repeat[1], aniso),
  };
}

function buildWheatSet(aniso: number): WorldPbrSet {
  const size = 256;
  const rng = makeRng(8841);
  const [cMap, ctx] = makeCanvas(size);
  const [cBump, bCtx] = makeCanvas(size);
  ctx.fillStyle = '#9a742b';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#555555';
  bCtx.fillRect(0, 0, size, size);

  for (let r = 0; r < 16; r++) {
    ctx.fillStyle = r % 2 === 0 ? 'rgba(66,46,16,0.28)' : 'rgba(224,186,88,0.24)';
    ctx.fillRect(0, r * 16, size, 8);
    bCtx.fillStyle = r % 2 === 0 ? '#303030' : '#c0c0c0';
    bCtx.fillRect(0, r * 16, size, 8);
  }
  for (let i = 0; i < 1600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = Math.round(176 + rng() * 58);
    const g = Math.round(138 + rng() * 48);
    const b = Math.round(46 + rng() * 28);
    ctx.fillStyle = `rgba(${r},${g},${b},0.65)`;
    ctx.fillRect(x, y, 1.5 + rng() * 2, 4 + rng() * 6);
  }
  return {
    map: finishTex(cMap, true, 3, 2, aniso),
    bumpMap: finishTex(cBump, false, 3, 2, aniso),
  };
}

export function createWorldTextureSuite(maxAnisotropy = 4): WorldTextureSuite {
  const aniso = Math.max(1, Math.min(maxAnisotropy, 8));

  const ashlar = buildStoneBlockSet({
    size: 512,
    seed: 1009,
    rows: 16,
    cols: 9,
    mortarHex: '#595348',
    baseRgb: [168, 158, 142],
    variance: 22,
    warmShift: 14,
    mossStrength: 0.45,
    crackCount: 28,
    repeat: [2.5, 2.5],
    aniso,
    baseRough: 196,
  });

  const darkAshlar = buildStoneBlockSet({
    size: 256,
    seed: 2017,
    rows: 12,
    cols: 7,
    mortarHex: '#1c1926',
    baseRgb: [96, 90, 110],
    variance: 20,
    warmShift: 6,
    mossStrength: 0.35,
    mossHex: '44,64,58',
    crackCount: 26,
    repeat: [2, 3],
    aniso,
    baseRough: 204,
  });

  const mossStone = buildStoneBlockSet({
    size: 256,
    seed: 3023,
    rows: 10,
    cols: 6,
    mortarHex: '#2c3d32',
    baseRgb: [110, 120, 108],
    variance: 20,
    warmShift: 8,
    mossStrength: 1.0,
    mossHex: '38,88,62',
    crackCount: 22,
    repeat: [2, 2],
    aniso,
    baseRough: 212,
  });

  const sandstone = buildStoneBlockSet({
    size: 256,
    seed: 4049,
    rows: 14,
    cols: 7,
    mortarHex: '#8a6838',
    baseRgb: [204, 166, 108],
    variance: 20,
    warmShift: 18,
    mossStrength: 0,
    crackCount: 20,
    repeat: [4, 4],
    aniso,
    baseRough: 210,
  });

  const seaMarble = buildStoneBlockSet({
    size: 256,
    seed: 5059,
    rows: 10,
    cols: 6,
    mortarHex: '#7d8a88',
    baseRgb: [208, 206, 198],
    variance: 12,
    warmShift: 8,
    mossStrength: 0.18,
    mossHex: '62,126,120',
    crackCount: 16,
    repeat: [2, 2],
    aniso,
    baseRough: 128,
  });

  // Pure natural geological rocks — zero masonry mortar lines
  const volcanicBasalt = buildNaturalRockSet({
    size: 256,
    seed: 6067,
    baseRgb: [62, 56, 62],
    accentRgb: [96, 78, 72],
    strataTilt: 0.65,
    crackCount: 34,
    mossStrength: 0,
    repeat: [2, 2],
    aniso,
    baseRough: 168,
  });

  const graniteRock = buildNaturalRockSet({
    size: 256,
    seed: 6193,
    baseRgb: [134, 136, 138],
    accentRgb: [172, 168, 158],
    strataTilt: 0.28,
    crackCount: 28,
    mossStrength: 0.42,
    mossHex: '74,94,64',
    lichenHex: '176,182,146',
    repeat: [2, 2],
    aniso,
    baseRough: 206,
  });

  const forestMossRock = buildNaturalRockSet({
    size: 256,
    seed: 6329,
    baseRgb: [86, 94, 88],
    accentRgb: [118, 126, 114],
    strataTilt: 0.22,
    crackCount: 24,
    mossStrength: 1.0,
    mossHex: '44,98,64',
    lichenHex: '132,168,128',
    repeat: [2, 2],
    aniso,
    baseRough: 214,
  });

  const erodedSandstone = buildNaturalRockSet({
    size: 256,
    seed: 6481,
    baseRgb: [188, 146, 92],
    accentRgb: [222, 186, 126],
    strataTilt: 0.08,
    crackCount: 18,
    mossStrength: 0,
    repeat: [2.5, 2.5],
    aniso,
    baseRough: 218,
  });

  const slateRoof = buildRoofTileSet(7013, [44, 66, 98], 16, [3, 3], aniso, false);
  const clayRoof = buildRoofTileSet(7027, [136, 68, 48], 18, [2, 2], aniso, true);
  const halfTimber = buildHalfTimberSet(aniso);
  const woodBark = buildFurrowedBarkSet(8011, [108, 84, 64], [2, 4], aniso);
  const timberPlank = buildWoodPlankSet(aniso);
  const glacialIce = buildIceSet(aniso);
  const foliageLeaf = buildOrganicDetailSet(9001, 256, 212, 74, [2, 2], aniso, true);
  const mushroomCap = buildMushroomCapSet(aniso);
  const terrainMicro = buildOrganicDetailSet(9049, 512, 226, 68, [96, 96], aniso, false);
  const cobbleRoad = buildCobbleSet(aniso);
  const wheatField = buildWheatSet(aniso);

  const allSets: WorldPbrSet[] = [
    ashlar,
    darkAshlar,
    mossStone,
    sandstone,
    seaMarble,
    volcanicBasalt,
    graniteRock,
    forestMossRock,
    erodedSandstone,
    slateRoof,
    clayRoof,
    halfTimber,
    woodBark,
    timberPlank,
    glacialIce,
    foliageLeaf,
    mushroomCap,
    terrainMicro,
    cobbleRoad,
    wheatField,
  ];

  return {
    ashlar,
    darkAshlar,
    mossStone,
    sandstone,
    seaMarble,
    volcanicBasalt,
    graniteRock,
    forestMossRock,
    erodedSandstone,
    slateRoof,
    clayRoof,
    halfTimber,
    woodBark,
    timberPlank,
    obsidianRock: volcanicBasalt,
    glacialIce,
    foliageLeaf,
    mushroomCap,
    terrainMicro,
    cobbleRoad,
    wheatField,
    dispose() {
      for (const s of allSets) {
        s.map.dispose();
        s.bumpMap.dispose();
        s.roughnessMap?.dispose();
      }
    },
  };
}
