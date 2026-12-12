import type { ElementType, RegionId, WeatherType } from './types';

export type CinematicLanguage = 'en' | 'ar';
export type CinematicSpeaker = 'Narrator' | 'Malakor the Eternal' | 'Mysterious Voice';

export type CinematicShotFocus =
  | 'continent'
  | 'element_fire'
  | 'element_air'
  | 'element_stone'
  | 'element_water'
  | 'malakor_throne'
  | 'cataclysm'
  | 'age_of_darkness'
  | 'ruin_chamber'
  | 'awakened_hand'
  | 'awakened_eyes'
  | 'awakened_rise'
  | 'title_reveal';

export interface CinematicVoiceCue {
  id: string;
  sceneNumber: number;
  speaker: CinematicSpeaker;
  speakerAr: string;
  voiceName: 'Charon' | 'Fenrir' | 'Zephyr' | 'Kore' | 'Orus';
  voiceStyle: string;
  startTime: number;
  endTime: number;
  text: string;
  textAr: string;
}

export interface CinematicCameraKeyframe {
  time: number; // local seconds inside the scene
  pos: [number, number, number];
  lookAt: [number, number, number];
  fov: number;
}

export interface OpeningSceneDef {
  sceneNumber: number;
  id: string;
  title: string;
  titleAr: string;
  startTime: number;
  endTime: number;
  regionId: RegionId;
  timeOfDay: number;
  weather: WeatherType;
  focus: CinematicShotFocus;
  elementFocus?: ElementType;
  fadeInDuration: number;
  fadeOutDuration: number;
  musicMood:
    | 'ethereal_dawn'
    | 'four_forces'
    | 'malakor_omen'
    | 'shattering'
    | 'dark_age'
    | 'ancient_hope'
    | 'awakening'
    | 'title_climax';
  keyframes: CinematicCameraKeyframe[];
}

export interface OpeningCinematicStateHud {
  active: boolean;
  replayingFromTitle: boolean;
  elapsed: number;
  totalDuration: number;
  sceneNumber: number;
  sceneTitle: string;
  fadeOpacity: number; // 0 = clear, 1 = full black veil
  showTitleReveal: boolean;
  titleRevealProgress: number; // 0..1
  subtitlesEnabled: boolean;
  language: CinematicLanguage;
  muted: boolean;
  activeSubtitle: {
    speaker: string;
    text: string;
    isWhisper: boolean;
    isMalakor: boolean;
  } | null;
}

export const OPENING_VOICE_CUES: readonly CinematicVoiceCue[] = [
  {
    id: 's1_narrator',
    sceneNumber: 1,
    speaker: 'Narrator',
    speakerAr: 'الراوي',
    voiceName: 'Charon',
    voiceStyle:
      'Deep, weathered, commanding AAA fantasy film narrator. Measured cinematic pacing with resonant, reverent gravitas and quiet wonder.',
    startTime: 2.0,
    endTime: 16.3,
    text: 'Before kingdoms were born... before kings claimed the throne... before the world knew war... there was a balance that held all things together.',
    textAr:
      'قبل أن تولد الممالك... وقبل أن يعتلي الملوك العروش... وقبل أن يعرف العالم الحرب... كان هناك توازن يجمع كل شيء معاً.',
  },
  {
    id: 's2_narrator',
    sceneNumber: 2,
    speaker: 'Narrator',
    speakerAr: 'الراوي',
    voiceName: 'Charon',
    voiceStyle:
      'Deep, reverent fantasy storyteller with rising awe and dramatic clarity as each ancient elemental force is named.',
    startTime: 18.3,
    endTime: 38.6,
    text: 'Four ancient forces shaped the destiny of this world. Fire, Air, Stone, and Water... They were not merely sources of power. They were the foundation of life, and the guardians of its balance.',
    textAr:
      'أربع قوى قديمة شكّلت مصير هذا العالم. النار، والهواء، والحجر، والماء... لم تكن مجرد مصادر للقوة، بل كانت أساس الحياة وحماة توازنها.',
  },
  {
    id: 's3_narrator',
    sceneNumber: 3,
    speaker: 'Narrator',
    speakerAr: 'الراوي',
    voiceName: 'Charon',
    voiceStyle:
      'Foreboding, tragic cinematic narrator speaking of royal hubris and dark ambition.',
    startTime: 41.3,
    endTime: 55.1,
    text: 'But one king desired more than a kingdom. Malakor wanted eternity. He believed that the power of the four would make him greater than death itself.',
    textAr:
      'لكن ملكاً واحداً أراد ما هو أعظم من مملكة. أراد مالاكور الخلود. وظن أن امتلاك القوى الأربع سيجعله أعظم من الموت نفسه.',
  },
  {
    id: 's3_malakor',
    sceneNumber: 3,
    speaker: 'Malakor the Eternal',
    speakerAr: 'مالاكور الخالد',
    voiceName: 'Fenrir',
    voiceStyle:
      'Imperious, cold, darkly resonant immortal tyrant king. Commanding, echoing arrogance and ruthless conviction.',
    startTime: 55.6,
    endTime: 65.1,
    text: 'All four forces shall kneel before my crown. Even death itself will bow to eternity!',
    textAr: 'ستركع القوى الأربع أمام تاجي! حتى الموت نفسه سينحني للخلود!',
  },
  {
    id: 's4_narrator_a',
    sceneNumber: 4,
    speaker: 'Narrator',
    speakerAr: 'الراوي',
    voiceName: 'Charon',
    voiceStyle:
      'Urgent, dramatic crescendo breaking into catastrophic dread on the word shattered.',
    startTime: 66.6,
    endTime: 72.3,
    text: 'And when he reached for what no mortal could command... the balance shattered.',
    textAr: 'وحين مدّ يده إلى ما لا يجرؤ فاني على قيادته... تحطم التوازن.',
  },
  {
    id: 's4_narrator_b',
    sceneNumber: 4,
    speaker: 'Narrator',
    speakerAr: 'الراوي',
    voiceName: 'Charon',
    voiceStyle:
      'Shattered, heavy, mournful gravity after catastrophe, slower deliberate cadence.',
    startTime: 74.5,
    endTime: 88.4,
    text: 'Kingdoms fell. Civilizations disappeared. And the darkness found its way into every forgotten corner of the world.',
    textAr:
      'سقطت الممالك. واندثرت الحضارات. وتسلل الظلام إلى كل زاوية منسية في هذا العالم.',
  },
  {
    id: 's5_narrator',
    sceneNumber: 5,
    speaker: 'Narrator',
    speakerAr: 'الراوي',
    voiceName: 'Charon',
    voiceStyle:
      'Sombre, haunting chronicler reflecting across centuries of ruin and creeping dread.',
    startTime: 90.8,
    endTime: 109.1,
    text: 'Centuries passed. The old world became a memory. Its greatest cities became ruins. Its ancient secrets disappeared beneath the earth. Yet the darkness never stopped growing.',
    textAr:
      'مرت قرون طويلة. أصبح العالم القديم مجرد ذكرى. وتحولت أعظم مدنه إلى أطلال. واختفت أسراره القديمة تحت الأرض. ومع ذلك... لم يتوقف الظلام عن النمو.',
  },
  {
    id: 's6_narrator',
    sceneNumber: 6,
    speaker: 'Narrator',
    speakerAr: 'الراوي',
    voiceName: 'Charon',
    voiceStyle:
      'Quiet, hushed anticipation slowly warming with ancient mystery and faint hope.',
    startTime: 111.8,
    endTime: 125.6,
    text: 'But forgotten history is not always dead. Deep within the ruins, something was waiting... something connected to the very forces that shaped the world.',
    textAr:
      'لكن التاريخ المنسي لا يموت دائماً. في أعماق الأطلال، كان هناك شيء ينتظر... شيء مرتبط بالقوى ذاتها التي شكّلت العالم.',
  },
  {
    id: 's7_narrator_a',
    sceneNumber: 7,
    speaker: 'Narrator',
    speakerAr: 'الراوي',
    voiceName: 'Charon',
    voiceStyle:
      'Intimate, breathless cinematic reverence as light awakens in darkness.',
    startTime: 128.0,
    endTime: 134.2,
    text: 'And when all hope seemed lost... one soul awakened.',
    textAr: 'وعندما بدا أن كل أمل قد ضاع... استيقظت روح واحدة.',
  },
  {
    id: 's7_narrator_b',
    sceneNumber: 7,
    speaker: 'Narrator',
    speakerAr: 'الراوي',
    voiceName: 'Charon',
    voiceStyle:
      'Awestruck, solemn promise building with rising heroic conviction.',
    startTime: 135.0,
    endTime: 141.1,
    text: 'One soul carrying a power that should never have existed in mortal hands.',
    textAr: 'روح تحمل قوة لم يكن لها أن توجد يوماً في أيدي الفانين.',
  },
  {
    id: 's7_mysterious',
    sceneNumber: 7,
    speaker: 'Mysterious Voice',
    speakerAr: 'صوت غامض',
    voiceName: 'Zephyr',
    voiceStyle:
      'Soft, ethereal, hauntingly close whispered female spirit voice echoing gently through ancient stone.',
    startTime: 142.2,
    endTime: 145.4,
    text: 'Your journey begins...',
    textAr: 'رحلتك تبدأ الآن...',
  },
];

export const OPENING_SCENES: readonly OpeningSceneDef[] = [
  {
    sceneNumber: 1,
    id: 'before_the_world',
    title: 'Before the World',
    titleAr: 'قبل العالم',
    startTime: 0,
    endTime: 17.5,
    regionId: 'eldoria',
    timeOfDay: 7.35,
    weather: 'clear',
    focus: 'continent',
    fadeInDuration: 2.0,
    fadeOutDuration: 0.7,
    musicMood: 'ethereal_dawn',
    keyframes: [
      { time: 0, pos: [-95, 118, 250], lookAt: [0, 32, -30], fov: 56 },
      { time: 8.5, pos: [-26, 76, 155], lookAt: [6, 36, -65], fov: 52 },
      { time: 17.5, pos: [42, 68, 72], lookAt: [-18, 38, -120], fov: 50 },
    ],
  },
  {
    sceneNumber: 2,
    id: 'four_ancient_forces',
    title: 'The Four Ancient Forces',
    titleAr: 'القوى الأربع القديمة',
    startTime: 17.5,
    endTime: 40.5,
    regionId: 'dragon',
    timeOfDay: 14.5,
    weather: 'clear',
    focus: 'element_fire',
    elementFocus: 'fire',
    fadeInDuration: 0.7,
    fadeOutDuration: 0.7,
    musicMood: 'four_forces',
    keyframes: [
      // 0..5.7: Fire over Dragonspine magma peaks
      { time: 0, pos: [-22, 62, -238], lookAt: [-16, 44, -276], fov: 52 },
      { time: 5.5, pos: [12, 54, -252], lookAt: [-16, 48, -280], fov: 49 },
      // 5.7..11.4: Air across Floating Islands
      { time: 5.8, pos: [215, 108, -110], lookAt: [248, 88, -155], fov: 54 },
      { time: 11.2, pos: [272, 104, -126], lookAt: [248, 90, -162], fov: 50 },
      // 11.4..17.2: Stone across Sunfall & Eldoria highlands
      { time: 11.5, pos: [228, 34, 210], lookAt: [255, 22, 170], fov: 50 },
      { time: 17.0, pos: [276, 38, 198], lookAt: [255, 24, 165], fov: 48 },
      // 17.2..23.0: Water across Sunken Ruins & whispering falls
      { time: 17.3, pos: [-242, 32, 192], lookAt: [-252, 8, 152], fov: 52 },
      { time: 23.0, pos: [-270, 26, 174], lookAt: [-250, 6, 146], fov: 48 },
    ],
  },
  {
    sceneNumber: 3,
    id: 'rise_of_malakor',
    title: 'The Rise of Malakor',
    titleAr: 'صعود مالاكور',
    startTime: 40.5,
    endTime: 66.0,
    regionId: 'shadow',
    timeOfDay: 19.8,
    weather: 'fog',
    focus: 'malakor_throne',
    fadeInDuration: 0.7,
    fadeOutDuration: 0.5,
    musicMood: 'malakor_omen',
    // Stage positioned around Malakor's Royal Sanctum Dais at (-16, 48, -180)
    keyframes: [
      { time: 0, pos: [-16, 56, -152], lookAt: [-16, 53.2, -180], fov: 50 },
      { time: 10.5, pos: [-9.5, 52.8, -165], lookAt: [-16, 52.6, -180], fov: 45 },
      { time: 15.5, pos: [-13.4, 51.8, -172.8], lookAt: [-16, 52.5, -180], fov: 39 },
      { time: 25.5, pos: [-14.2, 52.1, -174.4], lookAt: [-16, 52.7, -180], fov: 36 },
    ],
  },
  {
    sceneNumber: 4,
    id: 'fall_of_the_kingdom',
    title: 'The Fall of the Kingdom',
    titleAr: 'سقوط المملكة',
    startTime: 66.0,
    endTime: 89.5,
    regionId: 'shadow',
    timeOfDay: 22.4,
    weather: 'storm',
    focus: 'cataclysm',
    fadeInDuration: 0.35,
    fadeOutDuration: 0.85,
    musicMood: 'shattering',
    keyframes: [
      { time: 0, pos: [-15.2, 52.4, -173.5], lookAt: [-16, 52.8, -180], fov: 44 },
      { time: 5.5, pos: [-26, 62, -158], lookAt: [-16, 51.5, -180], fov: 56 },
      { time: 13.0, pos: [-44, 78, -138], lookAt: [-12, 46, -178], fov: 60 },
      { time: 23.5, pos: [-68, 92, -112], lookAt: [0, 38, -165], fov: 58 },
    ],
  },
  {
    sceneNumber: 5,
    id: 'age_of_darkness',
    title: 'The Age of Darkness',
    titleAr: 'عصر الظلام',
    startTime: 89.5,
    endTime: 110.5,
    regionId: 'shadow',
    timeOfDay: 23.2,
    weather: 'aurora',
    focus: 'age_of_darkness',
    fadeInDuration: 0.85,
    fadeOutDuration: 0.9,
    musicMood: 'dark_age',
    keyframes: [
      // Shadow Citadel cursed wastes
      { time: 0, pos: [-22, 74, -130], lookAt: [-14, 48, -185], fov: 54 },
      { time: 6.5, pos: [24, 68, -150], lookAt: [-10, 44, -185], fov: 52 },
      // Frozen Wastes blizzard
      { time: 7.0, pos: [-215, 62, -145], lookAt: [-250, 32, -185], fov: 52 },
      { time: 13.5, pos: [-262, 54, -125], lookAt: [-252, 26, -175], fov: 50 },
      // Ancient Whispering Forest mist
      { time: 14.0, pos: [-210, 38, 12], lookAt: [-248, 22, -26], fov: 50 },
      { time: 21.0, pos: [-255, 30, 32], lookAt: [-240, 18, -18], fov: 48 },
    ],
  },
  {
    sceneNumber: 6,
    id: 'the_last_hope',
    title: 'The Last Hope',
    titleAr: 'الأمل الأخير',
    startTime: 110.5,
    endTime: 127.0,
    regionId: 'eldoria',
    timeOfDay: 1.5,
    weather: 'fog',
    focus: 'ruin_chamber',
    fadeInDuration: 0.9,
    fadeOutDuration: 0.45,
    musicMood: 'ancient_hope',
    // Forgotten subterranean ruin chamber built near (112, 20, -48)
    keyframes: [
      { time: 0, pos: [112, 31.5, -24], lookAt: [112, 22.5, -48], fov: 50 },
      { time: 8.5, pos: [115.5, 25.8, -33], lookAt: [112, 22.0, -48], fov: 46 },
      { time: 16.5, pos: [113.8, 23.6, -40.5], lookAt: [112, 21.8, -48], fov: 42 },
    ],
  },
  {
    sceneNumber: 7,
    id: 'the_awakened',
    title: 'The Awakened',
    titleAr: 'المستيقظ',
    startTime: 127.0,
    endTime: 146.5,
    regionId: 'eldoria',
    timeOfDay: 4.8,
    weather: 'clear',
    focus: 'awakened_hand',
    fadeInDuration: 0.45,
    fadeOutDuration: 0.55,
    musicMood: 'awakening',
    // Hero positioned at (112, 20.42, -48) facing +Z (yaw = Math.PI) toward camera
    keyframes: [
      // 0..6.8s: Close-up on Hero's armored gauntlet/hand resting on stone altar with 4 glowing runes
      { time: 0, pos: [112.92, 21.55, -47.05], lookAt: [112.24, 21.38, -47.92], fov: 34 },
      { time: 6.4, pos: [112.68, 21.64, -46.85], lookAt: [112.2, 21.46, -47.88], fov: 35 },
      // 6.8..13.2s: Close-up on Hero's eyes opening softly in golden-blue chamber light
      { time: 7.0, pos: [112.22, 22.26, -46.92], lookAt: [112.0, 22.24, -47.96], fov: 33 },
      { time: 13.0, pos: [111.9, 22.3, -46.75], lookAt: [112.0, 22.26, -47.96], fov: 34 },
      // 13.4..19.5s: Pull-back to heroic medium-wide silhouette as 4 elemental rings crown the Awakened
      { time: 13.6, pos: [112.4, 22.4, -44.8], lookAt: [112, 22.1, -48], fov: 42 },
      { time: 19.5, pos: [113.6, 23.3, -42.0], lookAt: [112, 22.4, -48], fov: 46 },
    ],
  },
  {
    sceneNumber: 8,
    id: 'title_reveal',
    title: 'Rise of the Fallen King',
    titleAr: 'صعود الملك الساقط',
    startTime: 146.5,
    endTime: 158.5,
    regionId: 'eldoria',
    timeOfDay: 7.1,
    weather: 'clear',
    focus: 'title_reveal',
    fadeInDuration: 0.55,
    fadeOutDuration: 2.3,
    musicMood: 'title_climax',
    // Sweep up out of Eldoria valley overlooking golden citadel & dark horizon storm
    keyframes: [
      { time: 0, pos: [45, 36, 138], lookAt: [0, 32, 30], fov: 50 },
      { time: 6.0, pos: [-8, 66, 152], lookAt: [0, 42, -55], fov: 54 },
      { time: 12.0, pos: [-12.2, 24.4, 114.5], lookAt: [1.5, 25.8, 22.0], fov: 50 },
    ],
  },
];

export const TOTAL_OPENING_DURATION = OPENING_SCENES[OPENING_SCENES.length - 1].endTime;
export const TITLE_REVEAL_START = 147.8;
export const TITLE_REVEAL_END = 156.8;

export function getSceneAtTime(elapsed: number): OpeningSceneDef {
  const t = Math.max(0, Math.min(TOTAL_OPENING_DURATION - 0.001, elapsed));
  for (let i = 0; i < OPENING_SCENES.length; i++) {
    const s = OPENING_SCENES[i];
    if (t >= s.startTime && t < s.endTime) return s;
  }
  return OPENING_SCENES[OPENING_SCENES.length - 1];
}

export function getActiveVoiceCueAtTime(elapsed: number): CinematicVoiceCue | null {
  for (let i = 0; i < OPENING_VOICE_CUES.length; i++) {
    const cue = OPENING_VOICE_CUES[i];
    if (elapsed >= cue.startTime && elapsed <= cue.endTime) {
      return cue;
    }
  }
  return null;
}

export function getActiveSubtitleAtTime(
  elapsed: number,
  language: CinematicLanguage,
  subtitlesEnabled: boolean,
): OpeningCinematicStateHud['activeSubtitle'] {
  if (!subtitlesEnabled) return null;
  const cue = getActiveVoiceCueAtTime(elapsed);
  if (!cue) return null;
  return {
    speaker: language === 'ar' ? cue.speakerAr : cue.speaker,
    text: language === 'ar' ? cue.textAr : cue.text,
    isWhisper: cue.speaker === 'Mysterious Voice',
    isMalakor: cue.speaker === 'Malakor the Eternal',
  };
}

export function computeSceneFadeOpacity(scene: OpeningSceneDef, elapsed: number): number {
  const localT = elapsed - scene.startTime;
  const remaining = scene.endTime - elapsed;
  let alpha = 0;
  if (scene.fadeInDuration > 0 && localT < scene.fadeInDuration) {
    alpha = Math.max(alpha, 1 - Math.max(0, localT) / scene.fadeInDuration);
  }
  if (scene.fadeOutDuration > 0 && remaining < scene.fadeOutDuration) {
    alpha = Math.max(alpha, 1 - Math.max(0, remaining) / scene.fadeOutDuration);
  }
  return Math.max(0, Math.min(1, alpha));
}

export function interpolateSceneCamera(
  scene: OpeningSceneDef,
  elapsed: number,
): { pos: [number, number, number]; lookAt: [number, number, number]; fov: number } {
  const localT = Math.max(0, elapsed - scene.startTime);
  const kfs = scene.keyframes;
  if (kfs.length === 0) {
    return { pos: [0, 50, 120], lookAt: [0, 30, 0], fov: 50 };
  }
  if (localT <= kfs[0].time || kfs.length === 1) {
    return { pos: [...kfs[0].pos], lookAt: [...kfs[0].lookAt], fov: kfs[0].fov };
  }
  const last = kfs[kfs.length - 1];
  if (localT >= last.time) {
    return { pos: [...last.pos], lookAt: [...last.lookAt], fov: last.fov };
  }
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (localT >= a.time && localT <= b.time) {
      const span = Math.max(0.001, b.time - a.time);
      const u = (localT - a.time) / span;
      // Smoothstep easing for cinematic camera dollies
      const s = u * u * (3 - 2 * u);
      return {
        pos: [
          a.pos[0] + (b.pos[0] - a.pos[0]) * s,
          a.pos[1] + (b.pos[1] - a.pos[1]) * s,
          a.pos[2] + (b.pos[2] - a.pos[2]) * s,
        ],
        lookAt: [
          a.lookAt[0] + (b.lookAt[0] - a.lookAt[0]) * s,
          a.lookAt[1] + (b.lookAt[1] - a.lookAt[1]) * s,
          a.lookAt[2] + (b.lookAt[2] - a.lookAt[2]) * s,
        ],
        fov: a.fov + (b.fov - a.fov) * s,
      };
    }
  }
  return { pos: [...last.pos], lookAt: [...last.lookAt], fov: last.fov };
}

export function getScene2ElementAtLocalTime(localT: number): ElementType {
  if (localT < 5.5) return 'fire';
  if (localT < 11.0) return 'air';
  if (localT < 16.5) return 'stone';
  return 'water';
}

export function getTitleRevealProgress(elapsed: number): { visible: boolean; progress: number } {
  if (elapsed < TITLE_REVEAL_START || elapsed > TITLE_REVEAL_END) {
    return { visible: false, progress: 0 };
  }
  const p = (elapsed - TITLE_REVEAL_START) / (TITLE_REVEAL_END - TITLE_REVEAL_START);
  return { visible: true, progress: Math.max(0, Math.min(1, p)) };
}
