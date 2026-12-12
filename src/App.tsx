import { useEffect, useRef, useState } from 'react';
import { AwakeningOverlay } from './components/AwakeningOverlay';
import { GameHud } from './components/GameHud';
import { OpeningCinematicOverlay } from './components/OpeningCinematicOverlay';
import { TitleOverlay } from './components/TitleOverlay';
import { ELEMENT_CONFIGS, PLAYER_MAX_HP } from './game/combatMath';
import { ElementalGameEngine } from './game/engine';
import { TOTAL_OPENING_DURATION } from './game/openingCinematicData';
import { BASE_MAX_STAMINA, computeDerivedStats, createDefaultRpgSave, xpForLevel } from './game/rpgRules';
import type { RpgHudState } from './game/rpgTypes';
import type { BotBarOverlay, FloatingCallout, HudSnapshot } from './game/types';
import { LANDMARKS, REGIONS } from './game/worldData';

function createInitialRpgHud(): RpgHudState {
  const save = createDefaultRpgSave();
  const stats = computeDerivedStats(save);
  return {
    mode: 'story',
    grimoireOpen: false,
    grimoireTab: 'quests',
    level: save.level,
    xp: save.xp,
    xpNeeded: xpForLevel(save.level),
    skillPoints: save.skillPoints,
    gold: save.gold,
    elixirs: save.elixirs,
    maxElixirs: save.maxElixirs,
    stamina: BASE_MAX_STAMINA,
    maxStamina: stats.maxStamina,
    isBlocking: false,
    hasSave: false,
    campaignComplete: false,
    chapterIndex: 0,
    chapterNumber: 1,
    chapterRoman: 'I',
    chapterTitle: 'The Awakening',
    stepIndex: 0,
    stepCount: 4,
    objectiveText: 'Ignite the Fire Sunstone Seal',
    objectiveHint: 'Strike the blazing brazier ahead with Fire.',
    objectiveRegion: 'eldoria',
    objectiveDistance: 12,
    objectiveX: 0,
    objectiveZ: 88,
    objectiveSubProgress: null,
    objectiveScreen: null,
    completedChapters: [],
    unlockedElements: save.unlockedElements,
    lastCheckpointName: 'Sunstone Terrace Waystone',
    activatedCheckpoints: save.activatedCheckpoints,
    skills: save.skills,
    stats,
    equipped: save.equipped,
    inventoryIds: save.inventoryIds,
    artifactIds: save.artifactIds,
    sideQuestProgress: save.sideQuestProgress,
    claimedSideQuests: save.claimedSideQuests,
    flags: save.flags,
    customization: save.customization,
    companion: null,
    boss: null,
    awakening: null,
    dialogue: null,
    cinematic: null,
    interactPrompt: null,
    defeat: null,
    minimapBlips: [],
    toast: null,
    endingReached: null,
    enemiesSlain: 0,
    bossesSlain: 0,
    deaths: 0,
    perfectParries: 0,
  };
}

function createInitialHud(autostart: boolean): HudSnapshot {
  const cfg = ELEMENT_CONFIGS.fire;
  const startReg = REGIONS.eldoria;
  const rpg = createInitialRpgHud();
  return {
    phase: autostart ? 'playing' : 'title',
    look: 'pbr',
    botMode: 'calm',
    element: 'fire',
    muted: false,
    pointerLocked: false,
    shiftLockActive: false,
    camYawDeg: 0,
    camPitchDeg: 14,
    headingDeg: 0,
    cardinal: 'N',
    playerX: startReg.spawnX,
    playerY: startReg.spawnY,
    playerZ: startReg.spawnZ,
    traversalMode: 'ground',
    regionId: 'eldoria',
    regionName: startReg.name,
    regionAccent: startReg.accentHex,
    timeOfDay: 15.6,
    timeLabel: '15:36',
    timeFlowing: true,
    weather: 'clear',
    weatherLabel: 'Clear',
    mapOpen: false,
    discoveredIds: ['eldoria_terrace'],
    totalLandmarks: LANDMARKS.length,
    nearestLandmark: null,
    compassPins: [],
    banner: null,
    playerHp: PLAYER_MAX_HP,
    playerMaxHp: rpg.stats.maxHp,
    playerGhostHp: PLAYER_MAX_HP,
    combo: 0,
    comboTimerRatio: 0,
    comboStep: 0,
    maxCombo: 0,
    totalDamage: 0,
    botKOs: 0,
    activeBots: 0,
    reactionCount: 0,
    lastReaction: null,
    cooldowns: { primary: 0, burst: 0, ultimate: 0, dash: 0 },
    maxCooldowns: {
      primary: cfg.abilities.primary.cooldown,
      burst: cfg.abilities.burst.cooldown,
      ultimate: cfg.abilities.ultimate.cooldown,
      dash: cfg.abilities.dash.cooldown,
    },
    hudCollapsed: false,
    endSnapshot: null,
    targetReticle: { visible: false, x: 0, y: 0, locked: false },
    openingCinematic: {
      active: false,
      replayingFromTitle: false,
      elapsed: 0,
      totalDuration: TOTAL_OPENING_DURATION,
      sceneNumber: 1,
      sceneTitle: 'Before the World',
      fadeOpacity: 0,
      showTitleReveal: false,
      titleRevealProgress: 0,
      subtitlesEnabled: true,
      language: 'en',
      muted: false,
      activeSubtitle: null,
    },
    rpg,
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ElementalGameEngine | null>(null);
  const autostartRef = useRef(
    typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1',
  );

  const [hud, setHud] = useState<HudSnapshot>(() => createInitialHud(autostartRef.current));
  const [botBars, setBotBars] = useState<BotBarOverlay[]>([]);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;

    const timeouts = new Set<number>();
    const engine = new ElementalGameEngine(
      mountEl,
      {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onBotBarsUpdate: (bars) => setBotBars(bars),
        onCallout: (callout) => {
          setCallouts((prev) => [...prev.slice(-14), callout]);
          const tid = window.setTimeout(() => {
            timeouts.delete(tid);
            setCallouts((prev) => prev.filter((item) => item.id !== callout.id));
          }, callout.isReaction ? 1050 : 850);
          timeouts.add(tid);
        },
        onContextLost: (lost) => setContextLost(lost),
      },
      autostartRef.current,
    );
    engineRef.current = engine;

    return () => {
      for (const tid of timeouts) window.clearTimeout(tid);
      timeouts.clear();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <main
      className="relative w-screen h-screen overflow-hidden bg-[#181d28]"
      data-look={hud.look}
      data-element={hud.element}
      data-unlocked-elements={hud.rpg.unlockedElements.join(',')}
      data-awakening={hud.rpg.awakening?.stage ?? 'inactive'}
      data-bot-mode={hud.botMode}
      data-mode={hud.rpg.mode}
      data-chapter={hud.rpg.chapterNumber}
      data-level={hud.rpg.level}
      data-hp={hud.playerHp}
      data-boss={hud.rpg.boss?.id ?? ''}
      data-region={hud.regionId}
      data-weather={hud.weather}
      data-time={hud.timeLabel}
      data-traversal={hud.traversalMode}
      data-px={hud.playerX}
      data-py={hud.playerY}
      data-pz={hud.playerZ}
      data-cam-yaw={hud.camYawDeg}
      data-cam-pitch={hud.camPitchDeg}
      data-state={hud.phase}
    >
      {/* Isolated WebGL canvas mount — never re-rendered by React HUD state */}
      <div
        ref={mountRef}
        data-testid="arena-canvas"
        className="w-full h-full"
        tabIndex={0}
        aria-label="The Forgotten Realms: Rise of the Fallen King 3D open-world RPG"
      />

      {hud.phase === 'title' && (
        <TitleOverlay
          look={hud.look}
          element={hud.element}
          unlockedElements={hud.rpg.unlockedElements}
          hasSave={hud.rpg.hasSave}
          chapterRoman={hud.rpg.chapterRoman}
          chapterTitle={hud.rpg.chapterTitle}
          level={hud.rpg.level}
          onSelectLook={(look) => engineRef.current?.setVisualLook(look)}
          onSelectElement={(el) => engineRef.current?.selectElement(el)}
          onContinue={() => engineRef.current?.continueCampaign()}
          onNewCampaign={() => engineRef.current?.startNewCampaign()}
          onReplayOpening={() => engineRef.current?.replayOpeningCinematic()}
        />
      )}

      {hud.phase === 'opening_cinematic' && (
        <OpeningCinematicOverlay
          cinematic={hud.openingCinematic}
          onSkip={() => engineRef.current?.skipOpeningCinematic()}
          onToggleSubtitles={() => engineRef.current?.toggleOpeningSubtitles()}
          onSelectLanguage={(lang) => engineRef.current?.setOpeningLanguage(lang)}
          onToggleMute={() => engineRef.current?.toggleMute()}
        />
      )}

      {hud.phase !== 'title' && hud.phase !== 'opening_cinematic' && (
        <GameHud
          hud={hud}
          botBars={botBars}
          callouts={callouts}
          onSelectElement={(el) => engineRef.current?.selectElement(el)}
          onTriggerAbility={(slot) => engineRef.current?.triggerAbility(slot)}
          onToggleLook={() => engineRef.current?.toggleVisualLook()}
          onToggleBotMode={() => engineRef.current?.toggleBotMode()}
          onToggleCameraLock={() => engineRef.current?.toggleFreeCamera()}
          onToggleMap={() => engineRef.current?.toggleWorldMap()}
          onToggleSoar={() => engineRef.current?.toggleSoaring()}
          onTravelRegion={(regionId) => engineRef.current?.fastTravelToRegion(regionId)}
          onTravelLandmark={(landmarkId) => engineRef.current?.fastTravelToLandmark(landmarkId)}
          onSetTime={(hours) => engineRef.current?.setTimeOfDay(hours)}
          onSetTimePreset={(preset) => engineRef.current?.setTimePreset(preset)}
          onToggleTimeFlow={() => engineRef.current?.toggleTimeFlow()}
          onSetWeather={(weather) => engineRef.current?.setWeather(weather)}
          onRespawnBots={() => engineRef.current?.respawnAllBots()}
          onAddBot={() => engineRef.current?.spawnExtraBot()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onPause={() => engineRef.current?.pauseGame()}
          onResume={() => engineRef.current?.resumeGame()}
          onRestart={() => engineRef.current?.startGame(true)}
          onReturnTitle={() => engineRef.current?.returnToTitle()}
          onToggleCollapse={() => engineRef.current?.toggleHudCollapsed()}
          onToggleGrimoire={(tab) => engineRef.current?.toggleGrimoire(undefined, tab)}
          onSelectGrimoireTab={(tab) => engineRef.current?.setGrimoireTab(tab)}
          onUpgradeSkill={(key) => engineRef.current?.upgradeSkill(key)}
          onEquipItem={(id) => engineRef.current?.equipItem(id)}
          onUpdateCustomization={(partial) => engineRef.current?.updateCustomization(partial)}
          onToggleLyra={() => engineRef.current?.toggleLyraCompanion()}
          onSetGameMode={(mode) => engineRef.current?.setGameMode(mode)}
          onUseElixir={() => engineRef.current?.useElixir()}
          onInteract={() => engineRef.current?.interact()}
          onTravelObjective={() => engineRef.current?.travelToObjective()}
          onReplayChapter={(idx) => engineRef.current?.selectChapterReplay(idx)}
          onClaimSideQuest={(id) => engineRef.current?.claimSideQuest(id)}
          onAdvanceDialogue={(choiceId) => engineRef.current?.advanceDialogue(choiceId)}
          onSkipDialogue={() => engineRef.current?.skipDialogue()}
          onDismissCinematic={() => engineRef.current?.dismissCinematic()}
          onRespawnCheckpoint={() => engineRef.current?.respawnAtCheckpoint()}
          onNewCampaign={() => engineRef.current?.startNewCampaign()}
        />
      )}

      {hud.phase === 'playing' && hud.rpg.awakening && (
        <AwakeningOverlay
          awakening={hud.rpg.awakening}
          onAdvance={() => engineRef.current?.advanceAwakening()}
          onSkip={() => engineRef.current?.skipAwakening()}
        />
      )}

      {contextLost && (
        <div className="fixed inset-0 z-50 bg-[#141925] text-[#f5efe2] flex flex-col items-center justify-center p-6 text-center">
          <h2 className="font-display font-bold text-2xl tracking-[0.12em] uppercase">
            Graphics Context Interrupted
          </h2>
          <p className="mt-2 text-sm text-[#bfb7a6] max-w-sm">
            WebGL rendering was temporarily paused by the browser. Reload the view to resume.
          </p>
        </div>
      )}
    </main>
  );
}
