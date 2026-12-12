import { useEffect, useRef } from 'react';
import type { MinimapBlip } from '../game/rpgTypes';
import type { VisualLook } from '../game/types';
import { sampleTerrainHeight, SEA_LEVEL } from '../game/worldData';

interface MiniMapProps {
  playerX: number;
  playerZ: number;
  headingDeg: number;
  blips: MinimapBlip[];
  look: VisualLook;
  regionAccent: string;
}

const SIZE = 124;
const RADAR_RADIUS = 78;

export function MiniMap({
  playerX,
  playerZ,
  headingDeg,
  blips,
  look,
  regionAccent,
}: MiniMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastSampleRef = useRef<{ x: number; z: number; img: ImageData | null }>({
    x: Infinity,
    z: Infinity,
    img: null,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const half = SIZE / 2;
    const moved = Math.hypot(playerX - lastSampleRef.current.x, playerZ - lastSampleRef.current.z);
    if (!lastSampleRef.current.img || moved >= 3.5) {
      const img = ctx.createImageData(SIZE, SIZE);
      const data = img.data;
      const cellStep = 2;
      for (let py = 0; py < SIZE; py += cellStep) {
        const dy = (py - half) / half;
        for (let px = 0; px < SIZE; px += cellStep) {
          const dx = (px - half) / half;
          if (dx * dx + dy * dy > 1.02) continue;
          const wx = playerX + dx * RADAR_RADIUS;
          const wz = playerZ + dy * RADAR_RADIUS;
          const h = sampleTerrainHeight(wx, wz);

          let r: number;
          let g: number;
          let b: number;
          if (h < SEA_LEVEL) {
            r = 18;
            g = 52;
            b = 76;
          } else {
            const band = Math.floor(h / 4) * 4;
            const t = Math.max(0, Math.min(1, band / 48));
            r = Math.round(30 + t * 56);
            g = Math.round(44 + t * 44);
            b = Math.round(38 + t * 40);
            if (Math.abs(h % 6) < 0.55) {
              r += 14;
              g += 14;
              b += 12;
            }
          }
          for (let oy = 0; oy < cellStep; oy++) {
            for (let ox = 0; ox < cellStep; ox++) {
              const ix = ((py + oy) * SIZE + (px + ox)) * 4;
              data[ix] = r;
              data[ix + 1] = g;
              data[ix + 2] = b;
              data[ix + 3] = 238;
            }
          }
        }
      }
      lastSampleRef.current = { x: playerX, z: playerZ, img };
    }

    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    if (lastSampleRef.current.img) {
      ctx.putImageData(lastSampleRef.current.img, 0, 0);
    }

    // Subtle distance rings
    ctx.strokeStyle = 'rgba(232, 212, 168, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.48, 0, Math.PI * 2);
    ctx.stroke();

    // Camera heading wedge
    const rad = ((headingDeg - 90) * Math.PI) / 180;
    ctx.fillStyle = 'rgba(255, 240, 200, 0.14)';
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.arc(half, half, half * 0.58, rad - 0.44, rad + 0.44);
    ctx.closePath();
    ctx.fill();

    // Entity & quest blips
    for (let i = 0; i < blips.length; i++) {
      const blip = blips[i];
      const bx = half + blip.dx * (half - 9);
      const by = half + blip.dz * (half - 9);

      if (blip.kind === 'objective') {
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#ffd166';
        ctx.strokeStyle = '#121620';
        ctx.lineWidth = 1.5;
        ctx.fillRect(-4, -4, 8, 8);
        ctx.strokeRect(-4, -4, 8, 8);
        ctx.restore();
      } else if (blip.kind === 'boss') {
        ctx.beginPath();
        ctx.arc(bx, by, 5.2, 0, Math.PI * 2);
        ctx.fillStyle = '#ff3b4e';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#fff3d6';
        ctx.stroke();
      } else {
        const radius = blip.kind === 'companion' || blip.kind === 'npc' ? 3.4 : blip.kind === 'checkpoint' ? 3.2 : 2.6;
        ctx.beginPath();
        ctx.arc(bx, by, radius, 0, Math.PI * 2);
        ctx.fillStyle = blip.color;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#0e121a';
        ctx.stroke();
      }
    }

    // Center player chevron
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate((headingDeg * Math.PI) / 180);
    ctx.beginPath();
    ctx.moveTo(0, -5.5);
    ctx.lineTo(4, 4);
    ctx.lineTo(0, 2);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#121620';
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }, [playerX, playerZ, headingDeg, blips]);

  const isCel = look === 'cel';

  return (
    <div
      className={`relative w-[124px] h-[124px] rounded-full border-2 shadow-[0_8px_22px_rgba(0,0,0,0.55)] ${
        isCel ? 'bg-[#1a222c] border-[#8e6f3d]' : 'bg-[#0f141e] border-[#c49852]/75'
      }`}
      aria-label="Local radar minimap"
    >
      <canvas ref={canvasRef} width={SIZE} height={SIZE} className="w-full h-full block rounded-full" />
      <span
        className="absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 rounded bg-[#121722] border border-[#c49852]/60 text-[9px] font-display font-bold tracking-widest text-[#f5e7c4]"
      >
        N
      </span>
      <span
        className="absolute bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-px rounded bg-[#0e131d]/88 text-[9px] font-medium hud-num text-[#d7cfbe] whitespace-nowrap"
        style={{ borderBottom: `1.5px solid ${regionAccent}` }}
      >
        {playerX},{playerZ}
      </span>
    </div>
  );
}
