import * as THREE from 'three';
import { ARENA_RING_RADIUS, ELEMENT_CONFIGS, ELEMENT_ORDER } from './combatMath';
import { createSkyDomeMaterial } from './shaders';
import type { ProceduralTexturePack } from './textures';
import type { ElementType, VisualLook } from './types';

interface DualMeshEntry {
  mesh: THREE.Mesh;
  celMat: THREE.Material;
  pbrMat: THREE.Material;
  outline?: THREE.Mesh;
}

interface FloatingCrystal {
  mesh: THREE.Mesh;
  baseY: number;
  phase: number;
}

interface MoteSeed {
  angle: number;
  radius: number;
  y: number;
  speed: number;
  bobAmp: number;
  phase: number;
  scale: number;
}

const _dummy = new THREE.Object3D();

export class ElementalArena {
  readonly group = new THREE.Group();
  readonly skyDome: THREE.Mesh;
  readonly skyMat: THREE.ShaderMaterial;
  readonly hemiLight: THREE.HemisphereLight;
  readonly keyLight: THREE.DirectionalLight;
  readonly rimLight: THREE.DirectionalLight;

  private readonly dualEntries: DualMeshEntry[] = [];
  private readonly crystals: FloatingCrystal[] = [];
  private readonly motes: THREE.InstancedMesh;
  private readonly moteMat: THREE.MeshBasicMaterial;
  private readonly moteSeeds: MoteSeed[] = [];
  private readonly activeRingMat: THREE.MeshBasicMaterial;
  private readonly aimReticleGroup = new THREE.Group();
  private readonly aimOuterMat: THREE.MeshBasicMaterial;
  private readonly aimInnerMat: THREE.MeshBasicMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private fog: THREE.FogExp2;

  constructor(
    private readonly scene: THREE.Scene,
    textures: ProceduralTexturePack,
    isSoftwareGl: boolean,
  ) {
    this.fog = new THREE.FogExp2('#e4d9c4', 0.0056);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color('#e4d9c4');

    // Atmospheric procedural sky dome
    const skyGeo = new THREE.SphereGeometry(290, 28, 18);
    this.geometries.push(skyGeo);
    this.skyMat = createSkyDomeMaterial();
    this.materials.push(this.skyMat);
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    // Balanced warm/cool 3-point + hemisphere outdoor rig (identical intensity across GPU/software GL)
    this.hemiLight = new THREE.HemisphereLight('#b9dcff', '#b89f7d', 0.95);
    this.hemiLight.position.set(0, 60, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff2d6', 1.85);
    this.keyLight.position.set(24, 34, -22);
    this.keyLight.castShadow = !isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    const d = 34;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.near = 4;
    this.keyLight.shadow.camera.far = 110;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight('#7cc7f7', 0.72);
    this.rimLight.position.set(-22, 16, 26);
    this.scene.add(this.rimLight);

    // Wide open-world infinite-feel horizon plain (zero boxy indoor walls)
    const expanseGeo = new THREE.CircleGeometry(280, 64);
    expanseGeo.rotateX(-Math.PI / 2);
    this.geometries.push(expanseGeo);

    const celExpanseMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      map: textures.celExpanseMap,
      gradientMap: textures.toonGradient,
    });
    const pbrExpanseMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.pbrExpanseMap,
      bumpMap: textures.stoneBumpMap,
      bumpScale: 0.08,
      roughness: 0.86,
      metalness: 0.08,
    });
    this.materials.push(celExpanseMat, pbrExpanseMat);

    const expanse = new THREE.Mesh(expanseGeo, celExpanseMat);
    expanse.receiveShadow = true;
    this.group.add(expanse);
    this.dualEntries.push({ mesh: expanse, celMat: celExpanseMat, pbrMat: pbrExpanseMat });

    // Central flush carved Elemental Proving Circle
    const discGeo = new THREE.CircleGeometry(ARENA_RING_RADIUS, 72);
    discGeo.rotateX(-Math.PI / 2);
    this.geometries.push(discGeo);

    const celDiscMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      map: textures.celArenaMap,
      gradientMap: textures.toonGradient,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const pbrDiscMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.pbrArenaMap,
      bumpMap: textures.arenaBumpMap,
      bumpScale: 0.12,
      roughnessMap: textures.arenaRoughnessMap,
      roughness: 0.48,
      metalness: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.materials.push(celDiscMat, pbrDiscMat);

    const disc = new THREE.Mesh(discGeo, celDiscMat);
    disc.position.y = 0.025;
    disc.receiveShadow = true;
    this.group.add(disc);
    this.dualEntries.push({ mesh: disc, celMat: celDiscMat, pbrMat: pbrDiscMat });

    // Low chamfered outer ring rim separating proving medallion from open horizon steppe
    const rimGeo = new THREE.TorusGeometry(ARENA_RING_RADIUS, 0.22, 8, 72);
    rimGeo.rotateX(Math.PI / 2);
    this.geometries.push(rimGeo);

    const celTrimMat = new THREE.MeshToonMaterial({
      color: '#c7a265',
      gradientMap: textures.toonGradient,
    });
    const pbrTrimMat = new THREE.MeshStandardMaterial({
      color: '#b08646',
      roughness: 0.28,
      metalness: 0.86,
    });
    this.materials.push(celTrimMat, pbrTrimMat);

    const rim = new THREE.Mesh(rimGeo, celTrimMat);
    rim.position.y = 0.05;
    rim.receiveShadow = true;
    this.group.add(rim);
    this.dualEntries.push({ mesh: rim, celMat: celTrimMat, pbrMat: pbrTrimMat });

    // Subtle inner inlaid energy ring echoing the player's currently attuned element
    const activeRingGeo = new THREE.RingGeometry(4.25, 4.46, 64);
    activeRingGeo.rotateX(-Math.PI / 2);
    this.geometries.push(activeRingGeo);
    this.activeRingMat = new THREE.MeshBasicMaterial({
      color: ELEMENT_CONFIGS.fire.celAccent,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.materials.push(this.activeRingMat);
    const activeRing = new THREE.Mesh(activeRingGeo, this.activeRingMat);
    activeRing.position.y = 0.04;
    this.group.add(activeRing);

    // Shared monolith & distant standing stone materials
    const celStoneMat = new THREE.MeshToonMaterial({
      color: '#bfb49f',
      gradientMap: textures.toonGradient,
    });
    const pbrStoneMat = new THREE.MeshStandardMaterial({
      color: '#2c3240',
      bumpMap: textures.stoneBumpMap,
      bumpScale: 0.16,
      roughness: 0.72,
      metalness: 0.14,
    });
    const celDarkStoneMat = new THREE.MeshToonMaterial({
      color: '#8f8574',
      gradientMap: textures.toonGradient,
    });
    const pbrDarkStoneMat = new THREE.MeshStandardMaterial({
      color: '#1d222d',
      roughness: 0.56,
      metalness: 0.34,
    });
    const outlineMat = new THREE.MeshBasicMaterial({
      color: '#2b2620',
      side: THREE.BackSide,
    });
    this.materials.push(celStoneMat, pbrStoneMat, celDarkStoneMat, pbrDarkStoneMat, outlineMat);

    // 4 distant cardinal elemental horizon obelisks (far beyond playable combat area for tall vista landmarks)
    const baseGeo = new THREE.CylinderGeometry(2.6, 3.6, 1.1, 6);
    const plinthGeo = new THREE.CylinderGeometry(1.9, 2.5, 1.0, 6);
    const shaftGeo = new THREE.CylinderGeometry(0.88, 1.65, 10.2, 6);
    const finGeo = new THREE.BoxGeometry(0.58, 6.2, 1.9);
    const crystalGeo = new THREE.OctahedronGeometry(1.28, 0);
    this.geometries.push(baseGeo, plinthGeo, shaftGeo, finGeo, crystalGeo);

    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const shadowGeo = new THREE.CircleGeometry(5.8, 24);
    shadowGeo.rotateX(-Math.PI / 2);
    this.materials.push(shadowMat);
    this.geometries.push(shadowGeo);

    const cardinals: Array<{ el: ElementType; angle: number }> = [
      { el: 'fire', angle: -Math.PI / 2 },  // directly ahead (-Z) in spawn vista!
      { el: 'air', angle: 0 },
      { el: 'stone', angle: Math.PI / 2 },
      { el: 'water', angle: Math.PI },
    ];

    for (const c of cardinals) {
      const cfg = ELEMENT_CONFIGS[c.el];
      const obelisk = new THREE.Group();
      const dist = 66;
      obelisk.position.set(Math.cos(c.angle) * dist, 0, Math.sin(c.angle) * dist);
      obelisk.rotation.y = -c.angle + Math.PI / 2;

      const addPart = (
        geo: THREE.BufferGeometry,
        celMat: THREE.Material,
        pbrMat: THREE.Material,
        x: number,
        y: number,
        z: number,
        ry = 0,
        rx = 0,
        withOutline = true,
      ) => {
        const m = new THREE.Mesh(geo, celMat);
        m.position.set(x, y, z);
        m.rotation.set(rx, ry, 0);
        m.receiveShadow = true;
        obelisk.add(m);
        let outline: THREE.Mesh | undefined;
        if (withOutline) {
          outline = new THREE.Mesh(geo, outlineMat);
          outline.scale.set(1.035, 1.015, 1.035);
          m.add(outline);
        }
        this.dualEntries.push({ mesh: m, celMat, pbrMat, outline });
      };

      const sh = new THREE.Mesh(shadowGeo, shadowMat);
      sh.position.y = 0.02;
      obelisk.add(sh);

      addPart(baseGeo, celDarkStoneMat, pbrDarkStoneMat, 0, 0.55, 0);
      addPart(plinthGeo, celStoneMat, pbrStoneMat, 0, 1.55, 0);
      addPart(shaftGeo, celStoneMat, pbrStoneMat, 0, 7.1, 0);
      addPart(finGeo, celDarkStoneMat, pbrDarkStoneMat, -1.55, 5.1, 0, 0, 0.08);
      addPart(finGeo, celDarkStoneMat, pbrDarkStoneMat, 1.55, 5.1, 0, 0, -0.08);

      const bandGeo = new THREE.TorusGeometry(1.36, 0.13, 6, 6);
      bandGeo.rotateX(Math.PI / 2);
      this.geometries.push(bandGeo);
      addPart(bandGeo, celTrimMat, pbrTrimMat, 0, 9.6, 0, 0, 0, false);

      // Levitating elemental beacon diamond
      const cryCel = new THREE.MeshBasicMaterial({ color: cfg.primaryHex });
      const cryPbr = new THREE.MeshStandardMaterial({
        color: cfg.primaryHex,
        emissive: cfg.primaryHex,
        emissiveIntensity: 2.0,
        roughness: 0.18,
        metalness: 0.2,
      });
      this.materials.push(cryCel, cryPbr);
      const crystal = new THREE.Mesh(crystalGeo, cryCel);
      crystal.position.y = 14.3;
      crystal.scale.set(0.84, 1.48, 0.84);
      obelisk.add(crystal);
      this.dualEntries.push({ mesh: crystal, celMat: cryCel, pbrMat: cryPbr });
      this.crystals.push({
        mesh: crystal,
        baseY: 14.3,
        phase: ELEMENT_ORDER.indexOf(c.el) * 1.4,
      });

      this.group.add(obelisk);
    }

    // Sparse distant perimeter weathered rock spires (open-world horizon framing at r = 74..128m)
    const spireGeo = new THREE.DodecahedronGeometry(3.2, 0);
    this.geometries.push(spireGeo);
    const rockAngles = [0.38, 0.86, 1.24, 1.96, 2.45, 2.84, 3.55, 4.12, 4.98, 5.48, 5.92];
    for (let i = 0; i < rockAngles.length; i++) {
      const a = rockAngles[i];
      const r = 76 + (i % 3) * 20;
      const cluster = new THREE.Group();
      cluster.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      cluster.rotation.y = i * 1.1;

      const h = 4.2 + (i % 4) * 2.9;
      const main = new THREE.Mesh(spireGeo, celStoneMat);
      main.scale.set(1.1 + (i % 2) * 0.45, h / 3.2, 0.95);
      main.position.y = h * 0.42;
      cluster.add(main);
      this.dualEntries.push({ mesh: main, celMat: celStoneMat, pbrMat: pbrStoneMat });

      const sub = new THREE.Mesh(spireGeo, celDarkStoneMat);
      sub.scale.set(0.75, (h * 0.56) / 3.2, 0.7);
      sub.position.set(3.0, h * 0.24, 1.2);
      sub.rotation.z = -0.22;
      cluster.add(sub);
      this.dualEntries.push({ mesh: sub, celMat: celDarkStoneMat, pbrMat: pbrDarkStoneMat });

      this.group.add(cluster);
    }

    // Subtle floating ambient horizon motes (InstancedMesh)
    const moteGeo = new THREE.OctahedronGeometry(0.09, 0);
    this.geometries.push(moteGeo);
    this.moteMat = new THREE.MeshBasicMaterial({
      color: '#fff9e6',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.materials.push(this.moteMat);
    const moteCount = 64;
    this.motes = new THREE.InstancedMesh(moteGeo, this.moteMat, moteCount);
    this.motes.frustumCulled = false;
    for (let i = 0; i < moteCount; i++) {
      this.moteSeeds.push({
        angle: (i / moteCount) * Math.PI * 2 + (i % 5) * 0.3,
        radius: 6 + (i * 7.3) % 44,
        y: 0.8 + (i * 1.9) % 10.5,
        speed: 0.04 + (i % 6) * 0.015,
        bobAmp: 0.25 + (i % 4) * 0.14,
        phase: i * 0.9,
        scale: 0.65 + (i % 5) * 0.22,
      });
    }
    this.group.add(this.motes);

    // Clean ground-projected elemental aim reticle
    const aimOuterGeo = new THREE.RingGeometry(0.68, 0.82, 32);
    aimOuterGeo.rotateX(-Math.PI / 2);
    const aimInnerGeo = new THREE.RingGeometry(0.16, 0.26, 20);
    aimInnerGeo.rotateX(-Math.PI / 2);
    this.geometries.push(aimOuterGeo, aimInnerGeo);

    this.aimOuterMat = new THREE.MeshBasicMaterial({
      color: ELEMENT_CONFIGS.fire.primaryHex,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.aimInnerMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.materials.push(this.aimOuterMat, this.aimInnerMat);

    this.aimReticleGroup.add(new THREE.Mesh(aimOuterGeo, this.aimOuterMat));
    this.aimReticleGroup.add(new THREE.Mesh(aimInnerGeo, this.aimInnerMat));
    this.aimReticleGroup.position.y = 0.055;
    this.aimReticleGroup.visible = false;
    this.group.add(this.aimReticleGroup);

    this.scene.add(this.group);
    this.applyLook('cel');
  }

  applyLook(look: VisualLook, renderer?: THREE.WebGLRenderer): void {
    const isCel = look === 'cel';

    if (isCel) {
      // Sunlit painted sky-sanctum (anime cel-shaded action palette)
      this.skyMat.uniforms.uZenith.value.set('#2268c7');
      this.skyMat.uniforms.uMid.value.set('#73c2f0');
      this.skyMat.uniforms.uHorizon.value.set('#e5dfd2');
      this.skyMat.uniforms.uGround.value.set('#cfc5b0');
      this.skyMat.uniforms.uSunDir.value.set(0.34, 0.28, -0.89).normalize();
      this.skyMat.uniforms.uSunColor.value.set('#fff5d4');
      this.skyMat.uniforms.uCloudColor.value.set('#fffef9');
      this.skyMat.uniforms.uCloudAlpha.value = 0.58;
      this.skyMat.uniforms.uStylized.value = 1.0;

      this.fog.color.set('#e5dfd2');
      this.fog.density = 0.0044;
      (this.scene.background as THREE.Color).set('#e5dfd2');

      this.hemiLight.color.set('#d2ebff');
      this.hemiLight.groundColor.set('#b89f7d');
      this.hemiLight.intensity = 1.12;

      this.keyLight.color.set('#fff2d4');
      this.keyLight.intensity = 1.82;
      this.keyLight.position.set(22, 34, 20);

      this.rimLight.color.set('#74ceff');
      this.rimLight.intensity = 0.82;
      this.rimLight.position.set(-22, 16, -24);

      this.moteMat.color.set('#fffdf2');
      this.moteMat.opacity = 0.6;
      if (renderer) renderer.toneMappingExposure = 1.02;
    } else {
      // Cinematic honed-obsidian twilight dusk — seamless horizon-to-fog blending
      this.skyMat.uniforms.uZenith.value.set('#080d1a');
      this.skyMat.uniforms.uMid.value.set('#182642');
      this.skyMat.uniforms.uHorizon.value.set('#2c2e3e');
      this.skyMat.uniforms.uGround.value.set('#181c26');
      this.skyMat.uniforms.uSunDir.value.set(0.32, 0.16, -0.93).normalize();
      this.skyMat.uniforms.uSunColor.value.set('#ffae63');
      this.skyMat.uniforms.uCloudColor.value.set('#5c556e');
      this.skyMat.uniforms.uCloudAlpha.value = 0.36;
      this.skyMat.uniforms.uStylized.value = 0.0;

      this.fog.color.set('#2c2e3e');
      this.fog.density = 0.0052;
      (this.scene.background as THREE.Color).set('#2c2e3e');

      this.hemiLight.color.set('#7fa5dc');
      this.hemiLight.groundColor.set('#2e2524');
      this.hemiLight.intensity = 0.82;

      this.keyLight.color.set('#ffc994');
      this.keyLight.intensity = 2.15;
      this.keyLight.position.set(20, 22, 18);

      this.rimLight.color.set('#5fa4e6');
      this.rimLight.intensity = 1.22;
      this.rimLight.position.set(-24, 14, -26);

      this.moteMat.color.set('#ffbe78');
      this.moteMat.opacity = 0.56;
      if (renderer) renderer.toneMappingExposure = 1.08;
    }

    for (let i = 0; i < this.dualEntries.length; i++) {
      const e = this.dualEntries[i];
      e.mesh.material = isCel ? e.celMat : e.pbrMat;
      if (e.outline) e.outline.visible = isCel;
    }
  }

  setElementAccent(element: ElementType): void {
    const cfg = ELEMENT_CONFIGS[element];
    this.activeRingMat.color.set(cfg.primaryHex);
    this.aimOuterMat.color.set(cfg.primaryHex);
  }

  setAimReticle(visible: boolean, x: number, z: number, locked: boolean, time: number): void {
    this.aimReticleGroup.visible = visible;
    if (!visible) return;
    this.aimReticleGroup.position.set(x, 0.055, z);
    this.aimReticleGroup.rotation.y = time * (locked ? 3.2 : 1.4);
    const s = locked ? 1.18 + Math.sin(time * 10) * 0.07 : 0.95;
    this.aimReticleGroup.scale.setScalar(s);
    this.aimOuterMat.opacity = locked ? 0.95 : 0.72;
  }

  update(time: number): void {
    this.skyMat.uniforms.uTime.value = time;

    for (let i = 0; i < this.crystals.length; i++) {
      const c = this.crystals[i];
      c.mesh.position.y = c.baseY + Math.sin(time * 1.45 + c.phase) * 0.58;
      c.mesh.rotation.y = time * 0.65 + c.phase;
    }

    for (let i = 0; i < this.moteSeeds.length; i++) {
      const m = this.moteSeeds[i];
      const ang = m.angle + time * m.speed;
      _dummy.position.set(
        Math.cos(ang) * m.radius,
        m.y + Math.sin(time * 1.3 + m.phase) * m.bobAmp,
        Math.sin(ang) * m.radius,
      );
      _dummy.rotation.set(time * 0.8 + m.phase, time * 1.1, 0);
      _dummy.scale.setScalar(m.scale);
      _dummy.updateMatrix();
      this.motes.setMatrixAt(i, _dummy.matrix);
    }
    this.motes.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.scene.remove(this.skyDome);
    this.scene.remove(this.hemiLight);
    this.scene.remove(this.keyLight);
    this.scene.remove(this.rimLight);
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
