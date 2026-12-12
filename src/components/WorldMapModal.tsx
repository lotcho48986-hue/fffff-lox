import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  Compass,
  MapPin,
  Navigation,
  Pause,
  Play,
  Snowflake,
  Sparkles,
  Sun,
  Wind,
  X,
} from 'lucide-react';
import type { HudSnapshot, LandmarkDef, RegionId, TimePreset, WeatherType } from '../game/types';
import {
  computeTerrainVertexColor,
  LANDMARKS,
  REGION_ORDER,
  REGIONS,
  sampleTerrainHeight,
  SEA_LEVEL,
  WALKABLE_PLATFORMS,
  WEATHER_LABELS,
  WEATHER_ORDER,
} from '../game/worldData';

interface WorldMapModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onTravelRegion: (regionId: RegionId) => void;
  onTravelLandmark: (landmarkId: string) => void;
  onSetTime: (hours: number) => void;
  onSetTimePreset: (preset: TimePreset) => void;
  onToggleTimeFlow: () => void;
  onSetWeather: (weather: WeatherType) => void;
  onTravelObjective?: () => void;
}

const MAP_EXTENT = 490;
const MAP_RES = 260;

const TIME_PRESETS: Array<{ id: TimePreset; label: string }> = [
  { id: 'dawn', label: 'Dawn' },
  { id: 'day', label: 'Day' },
  { id: 'dusk', label: 'Dusk' },
  { id: 'night', label: 'Night' },
];

function worldToPct(v: number): number {
  return ((v + MAP_EXTENT) / (MAP_EXTENT * 2)) * 100;
}

function WeatherIcon({ weather, className }: { weather: WeatherType; className?: string }) {
  switch (weather) {
    case 'clear':
      return <Sun className={className} />;
    case 'rain':
      return <CloudRain className={className} />;
    case 'storm':
      return <CloudLightning className={className} />;
    case 'snow':
      return <Snowflake className={className} />;
    case 'fog':
      return <CloudFog className={className} />;
    case 'sandstorm':
      return <Wind className={className} />;
    case 'aurora':
      return <Sparkles className={className} />;
    default:
      return <Cloud className={className} />;
  }
}

export function WorldMapModal({
  hud,
  onClose,
  onTravelRegion,
  onTravelLandmark,
  onSetTime,
  onSetTimePreset,
  onToggleTimeFlow,
  onSetWeather,
  onTravelObjective,
}: WorldMapModalProps) {
  const isCel = hud.look === 'cel';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<RegionId>(hud.regionId);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);

  const discoveredSet = useMemo(() => new Set(hud.discoveredIds), [hud.discoveredIds]);
  const regionLandmarks = useMemo(
    () => LANDMARKS.filter((lm) => lm.region === selectedRegion),
    [selectedRegion],
  );
  const selectedLandmark: LandmarkDef | null = useMemo(
    () => LANDMARKS.find((lm) => lm.id === selectedLandmarkId) ?? null,
    [selectedLandmarkId],
  );
  const activeRegionDef = REGIONS[selectedRegion];

  // Render true-to-terrain relief cartography directly from sampleTerrainHeight
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(MAP_RES, MAP_RES);
    const data = img.data;
    const step = (MAP_EXTENT * 2) / MAP_RES;

    for (let py = 0; py < MAP_RES; py++) {
      const wz = -MAP_EXTENT + py * step;
      for (let px = 0; px < MAP_RES; px++) {
        const wx = -MAP_EXTENT + px * step;
        const h = sampleTerrainHeight(wx, wz);
        const hx = sampleTerrainHeight(wx + step * 1.4, wz);
        const hz = sampleTerrainHeight(wx, wz + step * 1.4);
        const nx = (h - hx) / (step * 1.8);
        const nz = (h - hz) / (step * 1.8);
        const inv = 1 / Math.hypot(nx, 1, nz);
        const ny = inv;
        const hillshade = Math.max(0.56, Math.min(1.26, 0.88 + (nx * -0.62 + nz * -0.58) * inv * 0.95));

        let r = 0;
        let g = 0;
        let b = 0;

        if (h < SEA_LEVEL) {
          const depth = Math.min(1, Math.abs(h) / 26);
          const isSunken = Math.hypot(wx + 190, wz - 222) < 110;
          r = (isSunken ? 28 : 19) * (1 - depth * 0.35) + (h > -1.4 ? 42 : 0);
          g = (isSunken ? 108 : 66) * (1 - depth * 0.32) + (h > -1.4 ? 52 : 0);
          b = (isSunken ? 132 : 98) * (1 - depth * 0.25) + (h > -1.4 ? 44 : 0);
          // Subtle bathymetric shimmer rings in the Sunken Kingdom
          if (isSunken && Math.abs(h % 4) < 0.35) {
            r += 16;
            g += 34;
            b += 36;
          }
        } else {
          const [cr, cg, cb] = computeTerrainVertexColor(wx, wz, h, ny);
          r = cr * 255 * hillshade;
          g = cg * 255 * hillshade;
          b = cb * 255 * hillshade;
          // Crisp coastline contour outline
          if (h < 1.15) {
            r *= 0.72;
            g *= 0.72;
            b *= 0.72;
          }
        }

        // Gentle parchment edge vignette
        const ex = (px / MAP_RES - 0.5) * 2;
        const ey = (py / MAP_RES - 0.5) * 2;
        const vig = 1 - Math.max(0, ex * ex + ey * ey - 0.72) * 0.42;

        const idx = (py * MAP_RES + px) * 4;
        data[idx] = Math.max(0, Math.min(255, r * vig));
        data[idx + 1] = Math.max(0, Math.min(255, g * vig));
        data[idx + 2] = Math.max(0, Math.min(255, b * vig));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw the elevated Floating Islands silhouettes over the eastern azure bay
    for (const p of WALKABLE_PLATFORMS) {
      if (!p.isFloatingIsland || !p.radius) continue;
      const cx = ((p.x + MAP_EXTENT) / (MAP_EXTENT * 2)) * MAP_RES;
      const cy = ((p.z + MAP_EXTENT) / (MAP_EXTENT * 2)) * MAP_RES;
      const rad = (p.radius / (MAP_EXTENT * 2)) * MAP_RES;

      ctx.beginPath();
      ctx.arc(cx + 2, cy + 3, rad * 1.05, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(10, 22, 36, 0.38)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fillStyle = '#9fdcc2';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = '#d9f7ff';
      ctx.stroke();
    }

    // Subtle cartographic lat/long grid lines
    ctx.strokeStyle = 'rgba(244, 232, 200, 0.14)';
    ctx.lineWidth = 0.75;
    for (let i = 1; i < 4; i++) {
      const pos = (MAP_RES / 4) * i;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, MAP_RES);
      ctx.moveTo(0, pos);
      ctx.lineTo(MAP_RES, pos);
      ctx.stroke();
    }
  }, []);

  const panelCls = isCel
    ? 'bg-[#f5efe2] border-[#8e6f3d]/70 text-[#1c222e]'
    : 'bg-[#121722] border-[#c49852]/55 text-[#f4ede0]';

  const cardCls = isCel
    ? 'bg-[#eae1cf] border-[#8e6f3d]/38'
    : 'bg-[#1a2130] border-[#c49852]/30';

  const mutedCls = isCel ? 'text-[#5a5143]' : 'text-[#aba292]';

  return (
    <div
      className="fixed inset-0 z-40 bg-black/72 flex items-center justify-center p-3 sm:p-6 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="atlas-title"
        className={`w-full max-w-5xl max-h-[90vh] rounded-2xl border-2 shadow-[0_24px_60px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col lg:flex-row ${panelCls}`}
      >
        {/* Left: True-to-terrain interactive continent map */}
        <div className="relative lg:w-[57%] bg-[#0c2233] flex items-center justify-center p-3 sm:p-4 shrink-0">
          <div className="relative w-full max-w-[560px] aspect-square rounded-xl overflow-hidden border border-[#d6b26e]/45 shadow-inner">
            <canvas
              ref={canvasRef}
              width={MAP_RES}
              height={MAP_RES}
              className="w-full h-full block"
              aria-label="Map of The Forgotten Realms continent"
            />

            {/* Floating Islands subtle dashed sky boundary */}
            <div
              className="absolute rounded-full border border-dashed border-[#a6f0ff]/65 pointer-events-none"
              style={{
                left: `${worldToPct(192 - 96)}%`,
                top: `${worldToPct(4 - 96)}%`,
                width: `${(192 / (MAP_EXTENT * 2)) * 100}%`,
                height: `${(192 / (MAP_EXTENT * 2)) * 100}%`,
              }}
            />

            {/* Region cartographic labels */}
            {REGION_ORDER.map((id) => {
              const r = REGIONS[id];
              const isSelected = selectedRegion === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setSelectedRegion(id);
                    setSelectedLandmarkId(null);
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded text-[10px] sm:text-[11px] font-display font-bold tracking-[0.1em] uppercase whitespace-nowrap transition-transform cursor-pointer ${
                    isSelected ? 'scale-110 z-20' : 'z-10 hover:scale-105'
                  }`}
                  style={{
                    left: `${worldToPct(r.centerX)}%`,
                    top: `${worldToPct(r.centerZ - 58)}%`,
                    color: '#fffaf0',
                    backgroundColor: isSelected ? 'rgba(14, 19, 30, 0.88)' : 'rgba(14, 19, 30, 0.54)',
                    border: isSelected ? `1px solid ${r.accentHex}` : '1px solid rgba(255,255,255,0.14)',
                    textShadow: '0 1px 3px rgba(0,0,0,0.95)',
                  }}
                >
                  {r.shortName}
                </button>
              );
            })}

            {/* All 48 interactive landmark pins */}
            {LANDMARKS.map((lm) => {
              const discovered = discoveredSet.has(lm.id);
              const selected = selectedLandmarkId === lm.id;
              const reg = REGIONS[lm.region];
              const size = lm.isFastTravel ? (selected ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5') : selected ? 'w-3 h-3' : 'w-2 h-2';
              return (
                <button
                  key={lm.id}
                  type="button"
                  aria-label={`Select landmark ${lm.name}`}
                  title={lm.name}
                  onClick={() => {
                    setSelectedRegion(lm.region);
                    setSelectedLandmarkId(lm.id);
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 transition-transform cursor-pointer ${size} ${
                    lm.isFastTravel ? 'rotate-45' : 'rounded-full'
                  } ${selected ? 'z-30 scale-125 ring-2 ring-white' : 'z-20 hover:scale-125'}`}
                  style={{
                    left: `${worldToPct(lm.x)}%`,
                    top: `${worldToPct(lm.z)}%`,
                    backgroundColor: discovered || lm.isFastTravel ? reg.accentHex : '#141926',
                    border: `1.5px solid ${discovered || lm.isFastTravel ? '#121620' : reg.accentHex}`,
                  }}
                />
              );
            })}

            {/* Active Story Quest Objective diamond */}
            {hud.rpg.mode === 'story' && !hud.rpg.campaignComplete && (
              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none"
                style={{
                  left: `${worldToPct(hud.rpg.objectiveX)}%`,
                  top: `${worldToPct(hud.rpg.objectiveZ)}%`,
                }}
                title={`Objective: ${hud.rpg.objectiveText}`}
              >
                <div className="w-4 h-4 rotate-45 bg-[#ffd166] border-2 border-[#121620] shadow-[0_0_12px_rgba(255,209,102,0.95)]" />
              </div>
            )}

            {/* Live player position & facing arrow */}
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none"
              style={{
                left: `${worldToPct(hud.playerX)}%`,
                top: `${worldToPct(hud.playerZ)}%`,
              }}
              aria-hidden="true"
            >
              <div
                className="w-5 h-5 rounded-full bg-white text-[#121722] border-2 border-[#121722] shadow-[0_0_8px_rgba(255,255,255,0.9)] flex items-center justify-center"
                style={{ transform: `rotate(${hud.headingDeg}deg)` }}
              >
                <Navigation className="w-3 h-3 fill-current" />
              </div>
            </div>

            {/* Subtle compass rose */}
            <div className="absolute top-2.5 left-2.5 flex items-center gap-1 px-2 py-1 rounded-md bg-[#0f1522]/80 border border-[#d6b26e]/35 text-[10px] font-display font-bold tracking-[0.14em] text-[#f4ead6] pointer-events-none">
              <Compass className="w-3.5 h-3.5 text-[#e3b35c]" />
              <span>N ↑</span>
            </div>

            {/* Coordinates badge */}
            <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-[#0f1522]/82 border border-white/15 text-[10px] font-medium hud-num text-[#d8cfbf] pointer-events-none">
              {hud.playerX}, {hud.playerZ} · Alt {hud.playerY}m
            </div>
          </div>
        </div>

        {/* Right: Region selector, landmark lore, fast travel, time & weather */}
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className={`flex items-center justify-between px-5 py-3.5 border-b ${isCel ? 'border-[#8e6f3d]/30' : 'border-[#c49852]/25'}`}>
            <div>
              <h2 id="atlas-title" className="font-display font-bold text-lg tracking-[0.12em] uppercase">
                The Forgotten Realms
              </h2>
              <p className={`text-xs hud-num ${mutedCls}`}>
                {hud.discoveredIds.length} / {hud.totalLandmarks} Landmarks Discovered
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close world atlas"
              className={`w-9 h-9 rounded-lg border flex items-center justify-center cursor-pointer ${
                isCel
                  ? 'bg-[#eae1cf] border-[#8e6f3d]/40 hover:bg-white'
                  : 'bg-[#1a2130] border-[#c49852]/35 hover:bg-[#242e42]'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-3.5 space-y-4">
            {hud.rpg.mode === 'story' && !hud.rpg.campaignComplete && onTravelObjective && (
              <div className="rounded-xl border border-[#e6b860]/60 bg-[#231e14] text-[#fbf3e1] px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold tracking-[0.18em] uppercase text-[#ffd166]">
                    Chapter {hud.rpg.chapterRoman} Objective · {hud.rpg.objectiveDistance}m
                  </div>
                  <div className="text-xs font-semibold truncate">{hud.rpg.objectiveText}</div>
                </div>
                <button
                  type="button"
                  onClick={onTravelObjective}
                  className="px-3 py-1.5 rounded-lg bg-[#ffd166] text-[#121620] text-[10px] font-bold uppercase tracking-wider shrink-0 cursor-pointer hover:brightness-110"
                >
                  Go Now
                </button>
              </div>
            )}

            {/* Active Region or Landmark detail + Fast Travel CTA */}
            <div className={`rounded-xl border p-3.5 ${cardCls}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div
                    className="text-[10px] font-bold tracking-[0.16em] uppercase"
                    style={{ color: activeRegionDef.accentHex }}
                  >
                    {selectedLandmark ? `${activeRegionDef.shortName} · ${selectedLandmark.category}` : activeRegionDef.tagline}
                  </div>
                  <h3 className="font-display font-bold text-base leading-snug mt-0.5">
                    {selectedLandmark ? selectedLandmark.name : activeRegionDef.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    selectedLandmark
                      ? onTravelLandmark(selectedLandmark.id)
                      : onTravelRegion(activeRegionDef.id)
                  }
                  className="px-3.5 py-2 rounded-lg text-xs font-bold tracking-wider uppercase whitespace-nowrap shrink-0 cursor-pointer border border-black/30 shadow-sm hover:brightness-110 transition"
                  style={{
                    backgroundColor: activeRegionDef.accentHex,
                    color: '#121620',
                  }}
                >
                  Fast Travel
                </button>
              </div>
              <p className={`mt-2 text-xs leading-relaxed ${mutedCls}`}>
                {selectedLandmark ? selectedLandmark.lore : activeRegionDef.description}
              </p>
            </div>

            {/* 8 Interconnected Regions Quick-Select */}
            <div>
              <div className={`text-[10px] font-bold tracking-[0.16em] uppercase mb-2 ${mutedCls}`}>
                8 Realms
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {REGION_ORDER.map((id) => {
                  const r = REGIONS[id];
                  const active = selectedRegion === id;
                  const here = hud.regionId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-label={`Inspect ${r.name}`}
                      onClick={() => {
                        setSelectedRegion(id);
                        setSelectedLandmarkId(null);
                      }}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? isCel
                            ? 'bg-[#202634] text-[#faf5ea]'
                            : 'bg-[#252f44] text-white'
                          : isCel
                            ? 'bg-[#efe8da] border-[#8e6f3d]/30 hover:bg-white'
                            : 'bg-[#171d2b] border-white/10 hover:bg-[#20293d]'
                      }`}
                      style={{ borderColor: active ? r.accentHex : undefined }}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: r.accentHex }}
                        />
                        <span className="truncate">{r.shortName}</span>
                      </span>
                      {here && (
                        <span className="text-[9px] uppercase tracking-wider opacity-80 shrink-0">
                          Here
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Landmarks inside the selected realm */}
            <div>
              <div className={`text-[10px] font-bold tracking-[0.16em] uppercase mb-1.5 ${mutedCls}`}>
                {activeRegionDef.shortName} Locations
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                {regionLandmarks.map((lm) => {
                  const selected = selectedLandmarkId === lm.id;
                  const discovered = discoveredSet.has(lm.id);
                  return (
                    <button
                      key={lm.id}
                      type="button"
                      onClick={() => setSelectedLandmarkId(lm.id)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-left text-[11px] transition-colors cursor-pointer ${
                        selected
                          ? isCel
                            ? 'bg-[#202634] text-white border-[#8e6f3d]'
                            : 'bg-[#273147] text-white border-[#d6b26e]/70'
                          : isCel
                            ? 'bg-[#efe8da]/70 border-transparent hover:bg-white'
                            : 'bg-[#171d2b]/70 border-transparent hover:bg-[#1f283b]'
                      }`}
                    >
                      <MapPin
                        className="w-3 h-3 shrink-0"
                        style={{ color: discovered || lm.isFastTravel ? activeRegionDef.accentHex : '#777e8d' }}
                      />
                      <span className="truncate flex-1 font-medium">{lm.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dynamic Day / Night Cycle */}
            <div className={`rounded-xl border p-3 space-y-2.5 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-bold tracking-[0.16em] uppercase ${mutedCls}`}>
                  Time of Day · <span className="hud-num">{hud.timeLabel}</span>
                </span>
                <button
                  type="button"
                  onClick={onToggleTimeFlow}
                  aria-label={hud.timeFlowing ? 'Pause day-night cycle' : 'Resume day-night cycle'}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                    isCel
                      ? 'bg-[#f6f0e4] border-[#8e6f3d]/40'
                      : 'bg-[#121722] border-[#c49852]/35'
                  }`}
                >
                  {hud.timeFlowing ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                  <span>{hud.timeFlowing ? 'Cycle On' : 'Paused'}</span>
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={23.9}
                step={0.1}
                value={hud.timeOfDay}
                aria-label="Set hour of day"
                onChange={(e) => onSetTime(Number(e.target.value))}
                className="w-full accent-[#e3b35c] cursor-pointer"
              />
              <div className="grid grid-cols-4 gap-1.5">
                {TIME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSetTimePreset(preset.id)}
                    className={`py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                      isCel
                        ? 'bg-[#f6f0e4] border-[#8e6f3d]/35 hover:bg-white'
                        : 'bg-[#121722] border-white/12 hover:bg-[#222b3e]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Dynamic Weather Selector */}
            <div className={`rounded-xl border p-3 ${cardCls}`}>
              <div className={`text-[10px] font-bold tracking-[0.16em] uppercase mb-2 ${mutedCls}`}>
                Weather · {hud.weatherLabel}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {WEATHER_ORDER.map((w) => {
                  const active = hud.weather === w;
                  return (
                    <button
                      key={w}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSetWeather(w)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#e3b35c] text-[#131720] border-[#e3b35c]'
                          : isCel
                            ? 'bg-[#f6f0e4] border-[#8e6f3d]/35 hover:bg-white'
                            : 'bg-[#121722] border-white/12 hover:bg-[#222b3e]'
                      }`}
                    >
                      <WeatherIcon weather={w} className="w-3 h-3" />
                      <span>{WEATHER_LABELS[w]}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
