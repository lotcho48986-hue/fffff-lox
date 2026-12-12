import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BOSS_SPECS,
  CHAPTERS,
  CHARACTER_DOSSIERS,
  DIALOGUE_SCRIPTS,
  ENDINGS,
  ENEMY_ARCHETYPES,
  EQUIPMENT_BY_ID,
  SIDE_QUESTS,
} from './rpgData';
import {
  applyLethalDamage,
  computeDerivedStats,
  computeEnemyWeaknessMultiplier,
  computeIncomingPlayerDamage,
  createDefaultRpgSave,
  evaluateBossPhase,
  grantXp,
  PERFECT_PARRY_WINDOW,
  resolveEndingId,
  rollEnemyLoot,
  sanitizeRpgSave,
  scaleEnemyStat,
  upgradeSkillPoint,
  xpForLevel,
} from './rpgRules';

describe('RPG progression rules', () => {
  it('increases XP requirements monotonically with level', () => {
    let prev = 0;
    for (let lv = 1; lv <= 25; lv++) {
      const req = xpForLevel(lv);
      assert.ok(req > prev, `Expected level ${lv} req (${req}) > ${prev}`);
      prev = req;
    }
  });

  it('grants multi-level XP and awards 2 skill points per level gained', () => {
    const neededTwo = xpForLevel(1) + xpForLevel(2) + 25;
    const res = grantXp(1, 0, 1, neededTwo);
    assert.equal(res.level, 3);
    assert.equal(res.levelsGained, 2);
    assert.equal(res.skillPoints, 5);
    assert.equal(res.xp, 25);
  });

  it('scales derived stats from level, skills, equipment, and artifacts', () => {
    const baseSave = createDefaultRpgSave();
    const baseStats = computeDerivedStats(baseSave);

    const upgraded = upgradeSkillPoint(baseSave, 'vitality');
    assert.equal(upgraded.ok, true);
    const boostedStats = computeDerivedStats({
      ...upgraded.next,
      level: 5,
      artifactIds: ['a1', 'a2'],
    });
    assert.ok(boostedStats.maxHp > baseStats.maxHp + 80);
    assert.ok(boostedStats.powerMultiplier > baseStats.powerMultiplier);
    assert.ok(boostedStats.defenseReduction > baseStats.defenseReduction);
  });

  it('sanitizes corrupted saves gracefully', () => {
    const clean = sanitizeRpgSave({
      level: -5,
      chapterIndex: 999,
      skillPoints: Number.NaN,
      equipped: { weapon: 'nonexistent', armor: null, relic: 'fake' },
      inventoryIds: ['bad_id'],
      endingReached: 'invalid',
    });
    assert.equal(clean.level, 1);
    assert.equal(clean.chapterIndex, 12);
    assert.equal(clean.endingReached, null);
    assert.ok(clean.inventoryIds.length >= 2);
    assert.equal(clean.equipped.relic, null);
  });
});

describe('RPG combat, guard, parry, and lethal death rules', () => {
  it('never clamps lethal HP above 0', () => {
    const hit1 = applyLethalDamage(40, 25);
    assert.equal(hit1.hp, 15);
    assert.equal(hit1.dead, false);

    const hit2 = applyLethalDamage(15, 25);
    assert.equal(hit2.hp, 0);
    assert.equal(hit2.dead, true);
  });

  it('computes unblocked, standard block, guard break, perfect parry, and unblockable impacts', () => {
    const unblocked = computeIncomingPlayerDamage(40, 0, 100, false, 0, false);
    assert.equal(unblocked.damage, 40);
    assert.equal(unblocked.blocked, false);
    assert.equal(unblocked.parried, false);

    const parried = computeIncomingPlayerDamage(40, 0, 100, true, PERFECT_PARRY_WINDOW * 0.5, false);
    assert.equal(parried.damage, 0);
    assert.equal(parried.parried, true);
    assert.equal(parried.staminaLoss, 0);

    const blocked = computeIncomingPlayerDamage(40, 0, 100, true, 0.8, false);
    assert.equal(blocked.blocked, true);
    assert.equal(blocked.parried, false);
    assert.equal(blocked.guardBroken, false);
    assert.ok(blocked.damage < unblocked.damage * 0.4);
    assert.ok(blocked.staminaLoss > 0);

    const guardBroken = computeIncomingPlayerDamage(50, 0, 6, true, 0.8, false);
    assert.equal(guardBroken.guardBroken, true);
    assert.equal(guardBroken.staminaLoss, 6);

    const unblockable = computeIncomingPlayerDamage(45, 0, 100, true, 0.05, true);
    assert.equal(unblockable.blocked, false);
    assert.equal(unblockable.parried, false);
    assert.equal(unblockable.damage, 45);
  });

  it('applies elemental weakness, resistance, shield break with stone, and vulnerability bonuses', () => {
    const weak = computeEnemyWeaknessMultiplier('fire', { weakness: 'fire' });
    assert.equal(weak.affinity, 'weak');
    assert.ok(weak.multiplier > 1.3);

    const resist = computeEnemyWeaknessMultiplier('fire', { resistance: 'fire' });
    assert.equal(resist.affinity, 'resist');
    assert.ok(resist.multiplier < 0.8);

    const shielded = computeEnemyWeaknessMultiplier('air', { isBlocking: true });
    assert.equal(shielded.guardBroken, false);
    assert.ok(shielded.multiplier < 0.5);

    const shattered = computeEnemyWeaknessMultiplier('stone', { isBlocking: true });
    assert.equal(shattered.guardBroken, true);
    assert.ok(shattered.multiplier >= 1.0);

    const vuln = computeEnemyWeaknessMultiplier('water', { isVulnerable: true });
    assert.ok(vuln.multiplier > 1.5);
  });

  it('transitions 2-phase and 3-phase bosses accurately and scales enemy stats', () => {
    assert.equal(evaluateBossPhase(800, 1000, 2), 1);
    assert.equal(evaluateBossPhase(480, 1000, 2), 2);
    assert.equal(evaluateBossPhase(900, 1000, 3), 1);
    assert.equal(evaluateBossPhase(600, 1000, 3), 2);
    assert.equal(evaluateBossPhase(300, 1000, 3), 3);
    assert.ok(scaleEnemyStat(100, 6, 0.14) > scaleEnemyStat(100, 1, 0.14));
  });

  it('resolves branching endings and deterministic loot drops', () => {
    const flags = createDefaultRpgSave().flags;
    assert.equal(resolveEndingId(flags), 'balance');
    assert.equal(resolveEndingId({ ...flags, wrath: 4, mercy: 0 }), 'ashes');
    assert.equal(resolveEndingId({ ...flags, trustLyra: false }), 'throne');
    assert.equal(resolveEndingId(flags, 'ashes'), 'ashes');

    const drop = rollEnemyLoot('elite_guard', [], 0.02);
    assert.ok(drop.itemId !== null && Boolean(EQUIPMENT_BY_ID[drop.itemId]));
  });
});

describe('Campaign content integrity', () => {
  it('defines all 6 enemy categories, 12 valid chapters, 12 bosses, 5 characters, 6 side quests, and 3 endings', () => {
    assert.equal(Object.keys(ENEMY_ARCHETYPES).length, 6);
    assert.equal(CHAPTERS.length, 12);
    assert.equal(Object.keys(BOSS_SPECS).length, 12);
    assert.equal(CHARACTER_DOSSIERS.length, 5);
    assert.equal(SIDE_QUESTS.length, 6);
    assert.equal(Object.keys(ENDINGS).length, 3);

    for (let i = 0; i < CHAPTERS.length; i++) {
      const ch = CHAPTERS[i];
      assert.equal(ch.index, i);
      assert.equal(ch.number, i + 1);
      assert.ok(ch.steps.length > 0, `Chapter ${ch.number} missing steps`);
      if (ch.rewardItemId) {
        assert.ok(EQUIPMENT_BY_ID[ch.rewardItemId], `Chapter ${ch.number} invalid reward item ${ch.rewardItemId}`);
      }
      for (const st of ch.steps) {
        if (st.bossId) {
          assert.ok(BOSS_SPECS[st.bossId], `Chapter ${ch.number} invalid boss ${st.bossId}`);
        }
        if (st.dialogueId) {
          assert.ok(DIALOGUE_SCRIPTS[st.dialogueId], `Chapter ${ch.number} invalid dialogue ${st.dialogueId}`);
        }
      }
    }

    for (const script of Object.values(DIALOGUE_SCRIPTS)) {
      assert.ok(script.nodes[script.startNodeId], `Script ${script.id} missing start node`);
      for (const node of Object.values(script.nodes)) {
        if (node.nextNodeId) {
          assert.ok(script.nodes[node.nextNodeId], `Script ${script.id} node ${node.id} invalid nextNodeId ${node.nextNodeId}`);
        }
        if (node.choices) {
          for (const choice of node.choices) {
            if (choice.nextNodeId) {
              assert.ok(
                script.nodes[choice.nextNodeId],
                `Script ${script.id} choice ${choice.id} invalid nextNodeId ${choice.nextNodeId}`,
              );
            }
          }
        }
      }
    }
  });
});
