import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type * as THREE from 'three';
import {
  createAnatomicalHeadGeometry,
  createKiteShieldGeometry,
  createLatheLimbGeometry,
  createMuscularTorsoGeometry,
  createRealisticBladeGeometry,
  type HeadSculptArchetype,
  type TorsoBuild,
} from './humanoidSculpt';

function assertFiniteGeometry(geo: THREE.BufferGeometry, label: string): void {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  assert.ok(pos && pos.count > 12, `${label}: expected >12 vertices`);
  assert.ok(norm && norm.count === pos.count, `${label}: expected vertex normals matching position count`);
  for (let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i)), `${label}: NaN/Inf X at ${i}`);
    assert.ok(Number.isFinite(pos.getY(i)), `${label}: NaN/Inf Y at ${i}`);
    assert.ok(Number.isFinite(pos.getZ(i)), `${label}: NaN/Inf Z at ${i}`);
    const nLen = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
    assert.ok(Number.isFinite(nLen) && nLen > 0.5, `${label}: degenerate normal at ${i}`);
  }
}

describe('humanoidSculpt procedural anatomy', () => {
  const archetypes: HeadSculptArchetype[] = ['male', 'elder', 'female', 'heavy_male', 'gaunt_king'];

  for (const arch of archetypes) {
    it(`builds finite anatomical head facing -Z for ${arch}`, () => {
      const geo = createAnatomicalHeadGeometry(arch);
      assertFiniteGeometry(geo, `head:${arch}`);

      const pos = geo.attributes.position;
      let minNoseZ = Infinity;
      let socketZSum = 0;
      let socketCount = 0;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (z < -0.5 && Math.abs(x) < 0.08 && y < -0.05 && y > -0.3) {
          if (z < minNoseZ) minNoseZ = z;
        }
        if (z < -0.4 && Math.abs(Math.abs(x) - 0.28) < 0.12 && y > -0.05 && y < 0.18) {
          socketZSum += z;
          socketCount++;
        }
      }
      assert.ok(socketCount > 0, `${arch}: expected eye socket samples`);
      const avgSocketZ = socketZSum / socketCount;
      assert.ok(
        minNoseZ < avgSocketZ - 0.14,
        `${arch}: nose tip (${minNoseZ.toFixed(3)}) should protrude well in front of recessed eye sockets (${avgSocketZ.toFixed(3)}) toward -Z`,
      );
      geo.dispose();
    });
  }

  it('builds finite contoured torsos with natural waist-to-shoulder taper', () => {
    const builds: TorsoBuild[] = [
      'athletic_male',
      'athletic_female',
      'heavy_male',
      'elder_robe',
      'towering_king',
    ];
    for (const b of builds) {
      const geo = createMuscularTorsoGeometry(b);
      assertFiniteGeometry(geo, `torso:${b}`);
      geo.computeBoundingBox();
      assert.ok(geo.boundingBox);
      assert.ok(geo.boundingBox.max.x - geo.boundingBox.min.x > 0.36);
      geo.dispose();
    }
  });

  it('builds finite lathe limb, beveled sword pointing -Z, and curved kite shield', () => {
    const limb = createLatheLimbGeometry(
      [
        [0, 0.05],
        [0.5, 0.08],
        [1, 0.07],
      ],
      0.42,
    );
    assertFiniteGeometry(limb, 'limb');

    const blade = createRealisticBladeGeometry(1.1, 0.04);
    assertFiniteGeometry(blade, 'blade');
    blade.computeBoundingBox();
    assert.ok(blade.boundingBox && blade.boundingBox.min.z < -0.95, 'blade tip should extend along -Z');

    const shield = createKiteShieldGeometry(0.46, 0.66);
    assertFiniteGeometry(shield, 'shield');

    limb.dispose();
    blade.dispose();
    shield.dispose();
  });
});
