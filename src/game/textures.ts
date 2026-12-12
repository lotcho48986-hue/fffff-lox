import * as THREE from 'three';

export interface ProceduralTexturePack {
  toonGradient: THREE.DataTexture;
  contactShadow: THREE.CanvasTexture;
  celArenaMap: THREE.CanvasTexture;
  pbrArenaMap: THREE.CanvasTexture;
  arenaBumpMap: THREE.CanvasTexture;
  arenaRoughnessMap: THREE.CanvasTexture;
  celExpanseMap: THREE.CanvasTexture;
  pbrExpanseMap: THREE.CanvasTexture;
  stoneBumpMap: THREE.CanvasTexture;
  terrainDetailMap: THREE.CanvasTexture;
  masonryMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function createToonGradient(): THREE.DataTexture {
  // Crisp 4-band stylized cel ramp with bright shadow lift so figures stay vibrant
  const data = new Uint8Array([92, 152, 214, 255]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadow(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(6, 10, 18, 0.72)');
  grad.addColorStop(0.45, 'rgba(8, 12, 22, 0.38)');
  grad.addColorStop(0.78, 'rgba(8, 12, 22, 0.10)');
  grad.addColorStop(1, 'rgba(8, 12, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawArenaBase(
  ctx: CanvasRenderingContext2D,
  size: number,
  mode: 'cel' | 'pbr' | 'bump' | 'rough',
): void {
  const c = size / 2;
  const maxR = size * 0.49;

  if (mode === 'cel') {
    const bg = ctx.createRadialGradient(c, c, size * 0.04, c, c, maxR);
    bg.addColorStop(0, '#ebe4d6');
    bg.addColorStop(0.55, '#ddd4c2');
    bg.addColorStop(0.88, '#cbc0ab');
    bg.addColorStop(1, '#bfb39c');
    ctx.fillStyle = bg;
  } else if (mode === 'pbr') {
    const bg = ctx.createRadialGradient(c, c, size * 0.04, c, c, maxR);
    bg.addColorStop(0, '#2c3240');
    bg.addColorStop(0.52, '#222733');
    bg.addColorStop(0.86, '#1a1e28');
    bg.addColorStop(1, '#151922');
    ctx.fillStyle = bg;
  } else if (mode === 'bump') {
    ctx.fillStyle = '#a8a8a8';
  } else {
    // Glossy-satin variation for wet-honed basalt feel
    ctx.fillStyle = '#808080';
  }
  ctx.fillRect(0, 0, size, size);

  // Subtle deterministic flagstone wedge shading
  const rings = [0.0, 0.16, 0.34, 0.56, 0.78, 0.94, 1.0];
  const segments = [1, 8, 16, 24, 32, 32];
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let rIdx = 1; rIdx < rings.length; rIdx++) {
    const r0 = rings[rIdx - 1] * maxR;
    const r1 = rings[rIdx] * maxR;
    const count = segments[rIdx - 1];
    const step = (Math.PI * 2) / count;
    const offset = rIdx % 2 === 0 ? step * 0.5 : 0;

    for (let s = 0; s < count; s++) {
      const a0 = s * step + offset;
      const a1 = a0 + step;
      const v = rand() - 0.5;

      ctx.beginPath();
      ctx.arc(c, c, r1, a0, a1);
      if (r0 > 0) ctx.arc(c, c, r0, a1, a0, true);
      ctx.closePath();

      if (mode === 'cel') {
        const delta = Math.round(v * 14);
        ctx.fillStyle = `rgb(${222 + delta}, ${213 + delta}, ${196 + delta})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(118, 106, 88, 0.34)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      } else if (mode === 'pbr') {
        const delta = Math.round(v * 14);
        ctx.fillStyle = `rgb(${37 + delta}, ${42 + delta}, ${54 + delta})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(8, 10, 16, 0.72)';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      } else if (mode === 'bump') {
        const g = Math.round(166 + v * 28);
        ctx.fillStyle = `rgb(${g},${g},${g})`;
        ctx.fill();
        ctx.strokeStyle = '#323232';
        ctx.lineWidth = 3.2;
        ctx.stroke();
      } else {
        // Roughness delta between slabs so elemental fire/water glow reflects dynamically
        const g = Math.round(112 + v * 64);
        ctx.fillStyle = `rgb(${g},${g},${g})`;
        ctx.fill();
        ctx.strokeStyle = '#ececec';
        ctx.lineWidth = 3.0;
        ctx.stroke();
      }
    }
  }

  // Fine mineral grain speckles
  const speckCount = mode === 'cel' ? 900 : 2200;
  for (let i = 0; i < speckCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 0.8 + rand() * 2.4;
    if (mode === 'cel') {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,252,244,0.18)' : 'rgba(130,118,96,0.12)';
    } else if (mode === 'pbr') {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(120,136,166,0.08)' : 'rgba(6,8,14,0.16)';
    } else if (mode === 'bump') {
      const g = rand() > 0.5 ? 205 : 120;
      ctx.fillStyle = `rgba(${g},${g},${g},0.22)`;
    } else {
      const g = rand() > 0.5 ? 70 : 195;
      ctx.fillStyle = `rgba(${g},${g},${g},0.24)`;
    }
    ctx.fillRect(x, y, rad, rad);
  }

  // Inlaid concentric range calibration bands & cardinal compass rays
  const inlayRings = [0.16, 0.34, 0.56, 0.78, 0.94];
  for (let i = 0; i < inlayRings.length; i++) {
    const r = inlayRings[i] * maxR;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    if (mode === 'cel') {
      ctx.strokeStyle = i === 0 || i === 4 ? '#c4984f' : '#85a6a6';
      ctx.lineWidth = i === 4 ? 7 : i === 0 ? 5 : 3;
    } else if (mode === 'pbr') {
      ctx.strokeStyle = i === 0 || i === 4 ? '#b88b4a' : '#586780';
      ctx.lineWidth = i === 4 ? 7 : i === 0 ? 5 : 3;
    } else if (mode === 'bump') {
      ctx.strokeStyle = '#606060';
      ctx.lineWidth = i === 4 ? 9 : 5;
    } else {
      ctx.strokeStyle = '#363636'; // gleaming inlaid metal
      ctx.lineWidth = i === 4 ? 8 : 4;
    }
    ctx.stroke();
  }

  // 8 subtle radial spokes & 4 cardinal elemental pips (N=Fire, E=Air, S=Stone, W=Water)
  const cardinalColors =
    mode === 'cel'
      ? ['#e06738', '#3eb8ad', '#c28d40', '#2b96cc']
      : ['#c95526', '#3ca69c', '#b58035', '#2786bd'];
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    const isCardinal = i % 2 === 0;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(ang) * maxR * 0.16, c + Math.sin(ang) * maxR * 0.16);
    ctx.lineTo(c + Math.cos(ang) * maxR * 0.94, c + Math.sin(ang) * maxR * 0.94);
    if (mode === 'cel') {
      ctx.strokeStyle = isCardinal ? 'rgba(182, 138, 70, 0.65)' : 'rgba(128, 120, 102, 0.28)';
      ctx.lineWidth = isCardinal ? 4 : 1.8;
    } else if (mode === 'pbr') {
      ctx.strokeStyle = isCardinal ? 'rgba(184, 139, 74, 0.62)' : 'rgba(92, 106, 132, 0.25)';
      ctx.lineWidth = isCardinal ? 4 : 1.8;
    } else if (mode === 'bump') {
      ctx.strokeStyle = '#5a5a5a';
      ctx.lineWidth = isCardinal ? 5 : 2.5;
    } else {
      ctx.strokeStyle = isCardinal ? '#383838' : '#707070';
      ctx.lineWidth = isCardinal ? 5 : 2.2;
    }
    ctx.stroke();

    if (isCardinal && (mode === 'cel' || mode === 'pbr')) {
      const idx = i / 2;
      const mx = c + Math.cos(ang - Math.PI / 2) * maxR * 0.86;
      const my = c + Math.sin(ang - Math.PI / 2) * maxR * 0.86;
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(ang);
      ctx.fillStyle = cardinalColors[idx];
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(13, 0);
      ctx.lineTo(0, 18);
      ctx.lineTo(-13, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = mode === 'cel' ? '#7a6340' : '#d1a862';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Outer engraved compass tick ring
  for (let i = 0; i < 64; i++) {
    const ang = (i * Math.PI * 2) / 64;
    const len = i % 4 === 0 ? 16 : 8;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(ang) * (maxR * 0.94 - len), c + Math.sin(ang) * (maxR * 0.94 - len));
    ctx.lineTo(c + Math.cos(ang) * (maxR * 0.94), c + Math.sin(ang) * (maxR * 0.94));
    ctx.strokeStyle =
      mode === 'cel'
        ? 'rgba(130, 114, 86, 0.45)'
        : mode === 'pbr'
          ? 'rgba(168, 134, 82, 0.42)'
          : mode === 'bump'
            ? '#4d4d4d'
            : '#484848';
    ctx.lineWidth = i % 4 === 0 ? 2.5 : 1.3;
    ctx.stroke();
  }
}

function createExpanseTexture(mode: 'cel' | 'pbr', anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512);
  ctx.fillStyle = mode === 'cel' ? '#cfc4ae' : '#1b202b';
  ctx.fillRect(0, 0, 512, 512);

  let seed = mode === 'cel' ? 409 : 911;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Large subtle open-world tile hints for clean motion readability while running
  ctx.strokeStyle =
    mode === 'cel' ? 'rgba(148, 136, 112, 0.22)' : 'rgba(66, 76, 98, 0.24)';
  ctx.lineWidth = 2;
  const step = 64;
  for (let x = 0; x <= 512; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 0; y <= 512; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  for (let i = 0; i < 650; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const w = 3 + rand() * 14;
    const h = 1.5 + rand() * 4;
    if (mode === 'cel') {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(238,230,214,0.22)' : 'rgba(156,143,120,0.16)';
    } else {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(72,84,108,0.14)' : 'rgba(10,12,18,0.22)';
    }
    ctx.fillRect(x, y, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.anisotropy = anisotropy;
  return tex;
}

function createStoneBumpTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 777;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 900; i++) {
    const g = Math.floor(60 + rand() * 145);
    ctx.fillStyle = `rgba(${g},${g},${g},0.28)`;
    ctx.fillRect(rand() * 256, rand() * 256, 2 + rand() * 12, 2 + rand() * 8);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

function createTerrainDetailTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256);
  ctx.fillStyle = '#ecebe7';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 2400; i++) {
    const v = Math.floor(206 + rand() * 48);
    ctx.fillStyle = `rgba(${v},${v},${v},0.22)`;
    const w = 1 + rand() * 7;
    const h = 1 + rand() * 5;
    ctx.fillRect(rand() * 256, rand() * 256, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(42, 42);
  tex.anisotropy = anisotropy;
  return tex;
}

function createMasonryTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256);
  ctx.fillStyle = '#8b8374';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 9187;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const rows = 8;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 4;
    const colW = 256 / cols;
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset;
      const by = r * rowH;
      const base = 186 + Math.floor((rand() - 0.5) * 30);
      const warm = Math.floor(rand() * 10);
      ctx.fillStyle = `rgb(${base + warm}, ${base + Math.floor(warm * 0.4)}, ${base - 12})`;
      ctx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);
      ctx.fillStyle = 'rgba(255,250,240,0.22)';
      ctx.fillRect(bx + 2, by + 2, colW - 4, 3);
      ctx.fillStyle = 'rgba(40,36,28,0.18)';
      ctx.fillRect(bx + 2, by + rowH - 5, colW - 4, 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = anisotropy;
  return tex;
}

export function createProceduralTexturePack(maxAnisotropy: number): ProceduralTexturePack {
  const aniso = Math.max(1, Math.min(maxAnisotropy, 8));

  const [celCanvas, celCtx] = makeCanvas(1024);
  drawArenaBase(celCtx, 1024, 'cel');
  const celArenaMap = new THREE.CanvasTexture(celCanvas);
  celArenaMap.colorSpace = THREE.SRGBColorSpace;
  celArenaMap.anisotropy = aniso;

  const [pbrCanvas, pbrCtx] = makeCanvas(1024);
  drawArenaBase(pbrCtx, 1024, 'pbr');
  const pbrArenaMap = new THREE.CanvasTexture(pbrCanvas);
  pbrArenaMap.colorSpace = THREE.SRGBColorSpace;
  pbrArenaMap.anisotropy = aniso;

  const [bumpCanvas, bumpCtx] = makeCanvas(1024);
  drawArenaBase(bumpCtx, 1024, 'bump');
  const arenaBumpMap = new THREE.CanvasTexture(bumpCanvas);
  arenaBumpMap.anisotropy = aniso;

  const [roughCanvas, roughCtx] = makeCanvas(1024);
  drawArenaBase(roughCtx, 1024, 'rough');
  const arenaRoughnessMap = new THREE.CanvasTexture(roughCanvas);
  arenaRoughnessMap.anisotropy = aniso;

  const toonGradient = createToonGradient();
  const contactShadow = createContactShadow();
  const celExpanseMap = createExpanseTexture('cel', aniso);
  const pbrExpanseMap = createExpanseTexture('pbr', aniso);
  const stoneBumpMap = createStoneBumpTexture(aniso);
  const terrainDetailMap = createTerrainDetailTexture(aniso);
  const masonryMap = createMasonryTexture(aniso);

  return {
    toonGradient,
    contactShadow,
    celArenaMap,
    pbrArenaMap,
    arenaBumpMap,
    arenaRoughnessMap,
    celExpanseMap,
    pbrExpanseMap,
    stoneBumpMap,
    terrainDetailMap,
    masonryMap,
    dispose() {
      toonGradient.dispose();
      contactShadow.dispose();
      celArenaMap.dispose();
      pbrArenaMap.dispose();
      arenaBumpMap.dispose();
      arenaRoughnessMap.dispose();
      celExpanseMap.dispose();
      pbrExpanseMap.dispose();
      stoneBumpMap.dispose();
      terrainDetailMap.dispose();
      masonryMap.dispose();
    },
  };
}
