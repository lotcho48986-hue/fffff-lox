import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyLethalDamage,
  computeIncomingPlayerDamage,
  createDefaultRpgSave,
  getElementUnlockHint,
  isElementUnlocked,
  sanitizeRpgSave,
  skillKeyElement,
  unlockedElementsForChapter,
  unlockElementInSave,
  upgradeSkillPoint,
} from './rpgRules';
import { BOSS_SPECS, CHAPTERS } from './rpgData';
import type { ElementType } from './types';

test('new campaign save starts with ONLY fire unlocked', () => {
  const save = createDefaultRpgSave();
  assert.deepEqual(save.unlockedElements, ['fire']);
  assert.equal(isElementUnlocked(save, 'fire', 'story'), true);
  assert.equal(isElementUnlocked(save, 'water', 'story'), false);
  assert.equal(isElementUnlocked(save, 'air', 'story'), false);
  assert.equal(isElementUnlocked(save, 'stone', 'story'), false);
});

test('element unlocks persist in order and survive save sanitization', () => {
  let save = createDefaultRpgSave();

  const u1 = unlockElementInSave(save, 'water');
  assert.equal(u1.unlocked, true);
  save = u1.next;
  assert.deepEqual(save.unlockedElements, ['fire', 'water']);

  // Duplicate unlock returns unlocked=false
  const dup = unlockElementInSave(save, 'water');
  assert.equal(dup.unlocked, false);

  const u2 = unlockElementInSave(save, 'air');
  save = u2.next;
  const u3 = unlockElementInSave(save, 'stone');
  save = u3.next;
  assert.deepEqual(save.unlockedElements, ['fire', 'air', 'stone', 'water']);

  // Round-trip through sanitizeRpgSave (as localStorage load does)
  const raw = JSON.parse(JSON.stringify(save));
  const reloaded = sanitizeRpgSave(raw);
  assert.deepEqual(reloaded.unlockedElements, ['fire', 'air', 'stone', 'water']);
});

test('sanitizeRpgSave handles missing or invalid unlockedElements cleanly', () => {
  const freshBroken = sanitizeRpgSave({ chapterIndex: 0, unlockedElements: ['invalid'] });
  assert.deepEqual(freshBroken.unlockedElements, ['fire']);

  // Legacy Chapter 5 save without unlockedElements auto-grants Ch2 water
  const legacyCh5 = sanitizeRpgSave({ chapterIndex: 4, completedChapters: [0, 1, 2, 3] });
  assert.deepEqual(legacyCh5.unlockedElements, ['fire', 'water']);

  // Legacy Chapter 8 save auto-grants all 4
  const legacyCh8 = sanitizeRpgSave({ chapterIndex: 7, completedChapters: [0, 1, 2, 3, 4, 5, 6] });
  assert.deepEqual(legacyCh8.unlockedElements, ['fire', 'air', 'stone', 'water']);
});

test('elemental mastery skills cannot be upgraded while power is locked', () => {
  let save = createDefaultRpgSave();
  save.skillPoints = 4;

  const failWater = upgradeSkillPoint(save, 'waterMastery');
  assert.equal(failWater.ok, false);
  const failAir = upgradeSkillPoint(save, 'airMastery');
  assert.equal(failAir.ok, false);
  const failStone = upgradeSkillPoint(save, 'stoneMastery');
  assert.equal(failStone.ok, false);

  const okFire = upgradeSkillPoint(save, 'fireMastery');
  assert.equal(okFire.ok, true);
  assert.equal(okFire.next.skills.fireMastery, 1);

  assert.equal(skillKeyElement('vitality'), null);
  assert.equal(skillKeyElement('airMastery'), 'air');
  assert.ok(getElementUnlockHint('water').includes('Thornmaw'));
});

test('all 12 bosses have unique lore, motivations, quotes, and zero chapter seal deadlocks', () => {
  const bossList = Object.values(BOSS_SPECS);
  assert.equal(bossList.length, 12);

  const unlocks: ElementType[] = [];
  for (const boss of bossList) {
    assert.ok(boss.arenaName.trim().length > 4, `${boss.id} missing arenaName`);
    assert.ok(boss.backstory.trim().length > 40, `${boss.id} missing backstory`);
    assert.ok(boss.personality.trim().length > 12, `${boss.id} missing personality`);
    assert.ok(boss.powerConnection.trim().length > 15, `${boss.id} missing powerConnection`);
    assert.ok(boss.introQuote.trim().length > 10, `${boss.id} missing introQuote`);
    assert.ok(boss.revelationText.trim().length > 15, `${boss.id} missing revelationText`);
    if (boss.unlocksElement) unlocks.push(boss.unlocksElement);
  }
  assert.deepEqual(unlocks.sort(), ['air', 'stone', 'water']);

  // Verify every seal_element step in CHAPTERS uses only elements already unlocked by that chapter!
  for (const ch of CHAPTERS) {
    const available = new Set(unlockedElementsForChapter(ch.index));
    for (const step of ch.steps) {
      if (step.kind === 'seal_element' && step.seals) {
        for (const seal of step.seals) {
          assert.equal(
            available.has(seal.element),
            true,
            `Chapter ${ch.number} seal ${seal.id} requires ${seal.element} before it is unlocked`,
          );
        }
      }
    }
  }
});

test('combat incoming damage and lethal health clamping can kill the player', () => {
  const unblocked = computeIncomingPlayerDamage(48, 0.1, 100, false, 0);
  assert.equal(unblocked.damage, 43);
  assert.equal(unblocked.parried, false);

  const lethal = applyLethalDamage(30, unblocked.damage);
  assert.equal(lethal.hp, 0);
  assert.equal(lethal.dead, true);

  const parried = computeIncomingPlayerDamage(48, 0.1, 100, true, 0.12);
  assert.equal(parried.parried, true);
  assert.equal(parried.damage, 0);
});
