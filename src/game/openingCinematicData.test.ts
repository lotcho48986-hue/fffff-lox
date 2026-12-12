import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeSceneFadeOpacity,
  getActiveSubtitleAtTime,
  getActiveVoiceCueAtTime,
  getScene2ElementAtLocalTime,
  getSceneAtTime,
  getTitleRevealProgress,
  interpolateSceneCamera,
  OPENING_SCENES,
  OPENING_VOICE_CUES,
  TOTAL_OPENING_DURATION,
} from './openingCinematicData';

test('opening cinematic spans 8 sequential scenes totaling ~2.5 minutes', () => {
  assert.equal(OPENING_SCENES.length, 8);
  assert.ok(TOTAL_OPENING_DURATION >= 120 && TOTAL_OPENING_DURATION <= 185);
  assert.equal(OPENING_SCENES[0].startTime, 0);
  for (let i = 1; i < OPENING_SCENES.length; i++) {
    assert.equal(OPENING_SCENES[i].sceneNumber, i + 1);
    assert.equal(OPENING_SCENES[i].startTime, OPENING_SCENES[i - 1].endTime);
  }
});

test('all voice cues have unique ids, bilingual copy, and non-overlapping timelines', () => {
  const ids = new Set<string>();
  for (let i = 0; i < OPENING_VOICE_CUES.length; i++) {
    const cue = OPENING_VOICE_CUES[i];
    assert.ok(!ids.has(cue.id), `duplicate cue id ${cue.id}`);
    ids.add(cue.id);
    assert.ok(cue.text.trim().length > 0);
    assert.ok(cue.textAr.trim().length > 0);
    assert.ok(cue.endTime > cue.startTime);
    if (i > 0) {
      assert.ok(
        cue.startTime >= OPENING_VOICE_CUES[i - 1].endTime,
        `cue ${cue.id} overlaps previous cue`,
      );
    }
  }
});

test('subtitles respect toggle and EN/AR language settings', () => {
  const malakorCue = OPENING_VOICE_CUES.find((c) => c.speaker === 'Malakor the Eternal')!;
  const mid = (malakorCue.startTime + malakorCue.endTime) * 0.5;
  assert.equal(getActiveSubtitleAtTime(mid, 'en', false), null);

  const subEn = getActiveSubtitleAtTime(mid, 'en', true);
  assert.ok(subEn);
  assert.equal(subEn.speaker, 'Malakor the Eternal');
  assert.equal(subEn.isMalakor, true);
  assert.equal(subEn.text, malakorCue.text);

  const subAr = getActiveSubtitleAtTime(mid, 'ar', true);
  assert.ok(subAr);
  assert.equal(subAr.speaker, malakorCue.speakerAr);
  assert.equal(subAr.text, malakorCue.textAr);
});

test('camera interpolation and scene fades stay bounded cleanly', () => {
  for (const scene of OPENING_SCENES) {
    const s = getSceneAtTime(scene.startTime + 0.5);
    assert.equal(s.sceneNumber, scene.sceneNumber);
    const camStart = interpolateSceneCamera(scene, scene.startTime);
    const camMid = interpolateSceneCamera(scene, (scene.startTime + scene.endTime) * 0.5);
    assert.ok(Number.isFinite(camStart.pos[0]) && Number.isFinite(camMid.fov));
    const fadeStart = computeSceneFadeOpacity(scene, scene.startTime);
    const fadeMid = computeSceneFadeOpacity(scene, (scene.startTime + scene.endTime) * 0.5);
    assert.ok(fadeStart >= 0 && fadeStart <= 1);
    assert.ok(fadeMid <= 0.1);
  }
  assert.equal(getScene2ElementAtLocalTime(1), 'fire');
  assert.equal(getScene2ElementAtLocalTime(7), 'air');
  assert.equal(getScene2ElementAtLocalTime(13), 'stone');
  assert.equal(getScene2ElementAtLocalTime(19), 'water');

  assert.equal(getTitleRevealProgress(20).visible, false);
  assert.equal(getTitleRevealProgress(150).visible, true);
  assert.equal(getActiveVoiceCueAtTime(73.2), null); // silent dramatic pause inside Scene 4
});
