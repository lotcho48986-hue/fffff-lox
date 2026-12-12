import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampSimDelta,
  clampToArena,
  computeHitDamage,
  ELEMENT_CONFIGS,
  ELEMENT_ORDER,
  evaluateAttackPhase,
  pickSoftLockTarget,
  resolveElementalReaction,
  stepComboState,
  stepCooldowns,
  tryAcquireAttackToken,
} from './combatMath';

test('all four elements expose complete primary, burst, ultimate, and dash specs', () => {
  assert.deepEqual(ELEMENT_ORDER, ['fire', 'air', 'stone', 'water']);
  for (const el of ELEMENT_ORDER) {
    const cfg = ELEMENT_CONFIGS[el];
    assert.ok(cfg.abilities.primary.damage > 0);
    assert.ok(cfg.abilities.burst.damage > cfg.abilities.primary.damage);
    assert.ok(cfg.abilities.ultimate.damage > cfg.abilities.burst.damage);
    assert.ok(cfg.abilities.dash.cooldown > 0);
  }
});

test('elemental reactions trigger accurately for synergistic pairs', () => {
  const vap = resolveElementalReaction('fire', {
    burning: 0,
    soaked: 3.0,
    stunned: 0,
    airborne: false,
  });
  assert.equal(vap?.type, 'vaporize');
  assert.equal(vap?.consumeSoaked, true);

  const storm = resolveElementalReaction('air', {
    burning: 2.5,
    soaked: 0,
    stunned: 0,
    airborne: false,
  });
  assert.equal(storm?.type, 'firestorm');
  assert.ok((storm?.extraLift ?? 0) > 0);

  const shatter = resolveElementalReaction('stone', {
    burning: 0,
    soaked: 2.0,
    stunned: 0,
    airborne: false,
  });
  assert.equal(shatter?.type, 'shatter');
  assert.ok((shatter?.extraStun ?? 0) >= 1.0);

  const slam = resolveElementalReaction('stone', {
    burning: 0,
    soaked: 0,
    stunned: 0,
    airborne: true,
  });
  assert.equal(slam?.type, 'meteor_slam');
  assert.equal(slam?.slamDown, true);

  const none = resolveElementalReaction('water', {
    burning: 0,
    soaked: 2.0,
    stunned: 0,
    airborne: false,
  });
  assert.equal(none, null);
});

test('hit damage scales with combo finisher, chain count, and elemental reactions', () => {
  const base = computeHitDamage(24, 0, 0, null);
  const finisher = computeHitDamage(24, 2, 0, null);
  const chained = computeHitDamage(24, 0, 10, null);
  const vap = resolveElementalReaction('fire', {
    burning: 0,
    soaked: 2,
    stunned: 0,
    airborne: false,
  });
  const reacted = computeHitDamage(24, 0, 0, vap);
  assert.ok(finisher > base);
  assert.ok(chained > base);
  assert.ok(reacted > finisher);
});

test('attack animation state machine transitions through windup, active, recovery, and idle', () => {
  const spec = { windup: 0.1, active: 0.2, recovery: 0.3 };
  assert.equal(evaluateAttackPhase(0.05, spec).phase, 'windup');
  assert.equal(evaluateAttackPhase(0.2, spec).phase, 'active');
  assert.equal(evaluateAttackPhase(0.45, spec).phase, 'recovery');
  assert.equal(evaluateAttackPhase(0.6, spec).phase, 'idle');
});

test('sim delta clamping, cooldown tick, combo decay, and attack token pool behave cleanly', () => {
  assert.equal(clampSimDelta(0.25), 0.05);
  assert.equal(clampSimDelta(-1), 0);
  assert.equal(clampSimDelta(0.016), 0.016);

  const cds = { primary: 0.2, burst: 3.0, ultimate: 0, dash: 0.5 };
  stepCooldowns(cds, 0.3);
  assert.equal(cds.primary, 0);
  assert.equal(cds.burst, 2.7);
  assert.equal(cds.dash, 0.2);

  assert.deepEqual(stepComboState(5, 0.1, 0.2), { combo: 0, timer: 0 });
  assert.equal(tryAcquireAttackToken(1, 2), true);
  assert.equal(tryAcquireAttackToken(2, 2), false);
});

test('soft-lock picks closest aligned living candidate and arena clamping keeps actors in bounds', () => {
  const bots = [
    { id: 1, x: 0, z: 10, alive: true }, // behind
    { id: 2, x: 1, z: -12, alive: true }, // aligned front
    { id: 3, x: 0.2, z: -6, alive: false }, // dead
    { id: 4, x: 8, z: -10, alive: true }, // wider angle
  ];
  const target = pickSoftLockTarget(0, 0, 0, -1, bots, 25, Math.PI / 3);
  assert.equal(target?.id, 2);

  const inside = clampToArena(10, 10, 38);
  assert.equal(inside.clamped, false);
  const outside = clampToArena(60, 0, 38);
  assert.equal(outside.clamped, true);
  assert.equal(outside.x, 38);
});
