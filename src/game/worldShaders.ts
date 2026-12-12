import * as THREE from 'three';

const SHARED_NOISE = /* glsl */ `
float wHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}

float wNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
    mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float wFbm(vec2 p) {
  float v = 0.0;
  float a = 0.54;
  for (int i = 0; i < 3; i++) {
    v += wNoise(p) * a;
    p = p * 2.06 + vec2(3.7, -2.4);
    a *= 0.46;
  }
  return v;
}
`;

export function createRealmSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uZenith: { value: new THREE.Color('#1a4c8a') },
      uMid: { value: new THREE.Color('#64a2d4') },
      uHorizon: { value: new THREE.Color('#ddd4c3') },
      uGround: { value: new THREE.Color('#7f93a3') },
      uSunDir: { value: new THREE.Vector3(0.45, 0.36, -0.82).normalize() },
      uSunColor: { value: new THREE.Color('#ffe9b8') },
      uMoonDir: { value: new THREE.Vector3(-0.45, -0.36, 0.82).normalize() },
      uCloudColor: { value: new THREE.Color('#fff9ee') },
      uCloudShadow: { value: new THREE.Color('#8ba0b8') },
      uCloudAlpha: { value: 0.62 },
      uStarAlpha: { value: 0.0 },
      uAuroraAlpha: { value: 0.0 },
      uLightning: { value: 0.0 },
      uStylized: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uMoonDir;
      uniform vec3 uCloudColor;
      uniform vec3 uCloudShadow;
      uniform float uCloudAlpha;
      uniform float uStarAlpha;
      uniform float uAuroraAlpha;
      uniform float uLightning;
      uniform float uStylized;
      varying vec3 vDir;
      ${SHARED_NOISE}

      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y;
        vec3 sunD = normalize(uSunDir);
        vec3 moonD = normalize(uMoonDir);
        float sunDot = max(dot(dir, sunD), 0.0);
        float moonDot = max(dot(dir, moonD), 0.0);

        float dayVis = smoothstep(-0.18, 0.14, sunD.y);
        float mie = (pow(sunDot, 3.2) * 0.32 + pow(sunDot, 16.0) * 0.22) * dayVis;
        float horizonBand = 1.0 - clamp(abs(h) * 2.8, 0.0, 1.0);
        vec3 horizonGlow = uHorizon + uSunColor * mie * horizonBand;

        vec3 col;
        if (h >= 0.0) {
          float tLow = pow(clamp(h * 2.4, 0.0, 1.0), 0.68);
          float tHigh = pow(clamp((h - 0.1) / 0.9, 0.0, 1.0), 0.84);
          col = mix(horizonGlow, uMid, tLow);
          col = mix(col, uZenith, tHigh);
          // Warm atmospheric forward-scattering near solar elevation
          col += uSunColor * pow(sunDot, 7.0) * 0.12 * dayVis * (1.0 - smoothstep(0.0, 0.65, h));

          // Subtle twinkling night starfield
          if (uStarAlpha > 0.01 && h > 0.05) {
            vec2 suv = floor((dir.xz / (h + 0.3)) * 135.0);
            float st = wHash(suv);
            if (st > 0.992) {
              float twinkle = 0.55 + 0.45 * sin(uTime * 2.6 + st * 900.0);
              vec3 starTint = mix(vec3(0.84, 0.91, 1.0), vec3(1.0, 0.93, 0.82), fract(st * 41.3));
              col += starTint * smoothstep(0.05, 0.28, h) * uStarAlpha * twinkle * 1.1;
            }
          }

          // Flowing celestial aurora ribbons over Frozen North & Floating Isles
          if (uAuroraAlpha > 0.01 && h > 0.10) {
            vec2 auv = dir.xz / (h + 0.36);
            float wave = sin(auv.x * 2.6 + uTime * 0.32 + wNoise(auv * 1.5 + uTime * 0.07) * 3.1);
            float curtain = smoothstep(0.52, 0.96, 1.0 - abs(wave)) * smoothstep(0.10, 0.28, h) * (1.0 - smoothstep(0.60, 0.92, h));
            float rays = 0.62 + 0.38 * sin(auv.x * 18.0 - uTime * 1.1 + auv.y * 5.5);
            vec3 aCol = mix(vec3(0.18, 0.92, 0.68), vec3(0.52, 0.38, 0.94), clamp(h * 1.65 - 0.16, 0.0, 1.0));
            col += aCol * curtain * rays * uAuroraAlpha * 0.68;
          }

          // Two-layer atmospheric cumulus + high wispy cirrus clouds
          if (h > 0.025 && uCloudAlpha > 0.01) {
            // High altitude cirrus veil (fast 2-octave stretched noise)
            vec2 cirrusUv = (dir.xz / (h + 0.42) * 2.1 + vec2(uTime * 0.004, uTime * 0.0015)) * vec2(1.6, 0.7);
            float cn = wNoise(cirrusUv) * 0.68 + wNoise(cirrusUv * 2.15 + vec2(2.3, -1.7)) * 0.32;
            float cirrus = smoothstep(0.56, 0.82, cn) * smoothstep(0.06, 0.28, h) * (1.0 - smoothstep(0.75, 0.98, h));
            col = mix(col, mix(uCloudColor, uHorizon, 0.25), cirrus * 0.24 * uCloudAlpha);

            // Lower sunlit volumetric-shaded cumulus bank (early-out shadow tap on clear sky)
            vec2 cuv = dir.xz / (h + 0.22) * 1.18 + vec2(uTime * 0.0065, -uTime * 0.0028);
            float n = wFbm(cuv);
            if (n > 0.36) {
              float nSun = wFbm(cuv + sunD.xz * 0.085);
              float mask = mix(
                smoothstep(0.45, 0.75, n),
                smoothstep(0.54, 0.60, n),
                uStylized * 0.85
              );
              float silverLining = pow(sunDot, 10.0) * smoothstep(0.38, 0.62, n) * (1.0 - smoothstep(0.62, 0.8, n)) * 0.48 * dayVis;
              float lit = clamp(0.56 + (n - nSun) * 2.8 + pow(sunDot, 4.0) * 0.28, 0.0, 1.0);
              vec3 cShade = mix(uCloudShadow, uCloudColor, lit) + uSunColor * silverLining;
              float fade = smoothstep(0.025, 0.20, h) * (1.0 - smoothstep(0.72, 0.98, h));
              col = mix(col, cShade, mask * fade * uCloudAlpha);
            }
          }
        } else {
          col = mix(uHorizon, uGround, clamp(-h * 4.5, 0.0, 1.0));
        }

        // Solar disc & realistic corona scattering
        float sunVis = smoothstep(-0.08, 0.05, sunD.y);
        float sHalo = (pow(sunDot, 14.0) * 0.22 + pow(sunDot, 130.0) * 0.56) * sunVis;
        float sDisc = smoothstep(0.9984, 0.99925, sunDot) * sunVis;
        col += uSunColor * (sHalo + sDisc * 1.55);

        // Lunar disc glow at night
        float moonVis = smoothstep(-0.05, 0.08, moonD.y);
        float mHalo = pow(moonDot, 46.0) * 0.2 * moonVis;
        float mDisc = smoothstep(0.9986, 0.9993, moonDot) * moonVis;
        col += vec3(0.84, 0.91, 1.0) * (mHalo + mDisc * 1.2);

        col += vec3(0.76, 0.84, 1.0) * uLightning * 0.62;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createOceanWaterMaterial(
  heightMap: THREE.DataTexture,
  terrainHalfSize: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.45, 0.36, -0.82).normalize() },
      uSunColor: { value: new THREE.Color('#ffe8b8') },
      uDeepColor: { value: new THREE.Color('#0c364d') },
      uShallowColor: { value: new THREE.Color('#23859c') },
      uSkyReflect: { value: new THREE.Color('#86b8d8') },
      uFogColor: { value: new THREE.Color('#d8d2c4') },
      uFogDensity: { value: 0.0012 },
      uStylized: { value: 0.0 },
      uOpacity: { value: 0.84 },
      uHeightMap: { value: heightMap },
      uTerrainHalfSize: { value: terrainHalfSize },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        // Calm gentle physical swell (±0.20m max so frozen lakes & low beaches never z-fight)
        float wave = sin(wp.x * 0.085 + wp.z * 0.035 + uTime * 1.4) * 0.11
                   + cos(wp.z * 0.115 - wp.x * 0.045 - uTime * 1.15) * 0.09;
        wp.y += wave;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyReflect;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uStylized;
      uniform float uOpacity;
      uniform sampler2D uHeightMap;
      uniform float uTerrainHalfSize;
      varying vec3 vWorldPos;
      ${SHARED_NOISE}

      float waveHeight(vec2 p, float t) {
        float w1 = wNoise(p * 0.09 + vec2(t * 0.32, t * 0.18));
        float w2 = wNoise(p * 0.21 - vec2(t * 0.26, -t * 0.38));
        float w3 = wNoise(p * 0.47 + vec2(-t * 0.44, t * 0.29));
        return w1 * 0.52 + w2 * 0.31 + w3 * 0.17;
      }

      float sampleGroundY(vec2 xz) {
        vec2 uv = xz / (uTerrainHalfSize * 2.0) + 0.5;
        if (uv.x <= 0.002 || uv.x >= 0.998 || uv.y <= 0.002 || uv.y >= 0.998) {
          return -24.0;
        }
        return texture2D(uHeightMap, uv).r * 64.0 - 32.0;
      }

      void main() {
        float terrainY = sampleGroundY(vWorldPos.xz);
        float waterDepth = vWorldPos.y - terrainY;
        // Softly feather edges against beaches & riverbanks; eliminate hard triangle intersection seams
        float shoreFade = smoothstep(-0.12, 0.24, waterDepth);
        if (shoreFade <= 0.004) discard;

        float eps = 0.65;
        float hC = waveHeight(vWorldPos.xz, uTime);
        float hX = waveHeight(vWorldPos.xz + vec2(eps, 0.0), uTime);
        float hZ = waveHeight(vWorldPos.xz + vec2(0.0, eps), uTime);
        vec3 N = normalize(vec3((hC - hX) * 0.72, 1.0, (hC - hZ) * 0.72));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        float NoV = max(dot(abs(N), abs(V)), 0.0);
        float fresnel = pow(1.0 - NoV, 3.6);

        // Depth-driven shallow water tint + lagoon/sunken clarity
        float dSunken = length(vWorldPos.xz - vec2(-192.0, 214.0));
        float sunkenGlow = 1.0 - smoothstep(42.0, 132.0, dSunken);
        float dOasis = length(vWorldPos.xz - vec2(118.0, 208.0));
        float oasisMask = 1.0 - smoothstep(12.0, 28.0, dOasis);
        float dLagoon = length(vWorldPos.xz - vec2(-178.0, -42.0));
        float lagoonMask = 1.0 - smoothstep(14.0, 30.0, dLagoon);
        float depthShallow = 1.0 - smoothstep(0.4, 5.2, max(waterDepth, 0.0));
        float shallowMask = clamp(hC * 0.45 + depthShallow * 0.72 + (oasisMask + lagoonMask) * 0.45 + sunkenGlow * 0.35, 0.0, 1.0);

        vec3 base = mix(uDeepColor, uShallowColor, shallowMask);
        base = mix(base, vec3(0.16, 0.62, 0.56), (oasisMask + lagoonMask) * 0.48);
        vec3 col = mix(base, uSkyReflect, clamp(fresnel * 0.74 + 0.05, 0.0, 0.86));

        // Dual-lobe sun glitter specular
        vec3 H = normalize(L + V);
        float NoH = max(dot(N, H), 0.0);
        float sunMask = smoothstep(-0.04, 0.14, L.y);
        float specTight = pow(NoH, mix(210.0, 36.0, uStylized)) * 1.45;
        float specBroad = pow(NoH, 26.0) * 0.16;
        col += uSunColor * (specTight + specBroad) * sunMask;

        // Delicate wave-crest foam + animated shoreline lapping surf
        float crestFoam = smoothstep(0.73, 0.88, hC);
        float lapWave = sin(waterDepth * 14.0 - uTime * 2.5 + hC * 4.5) * 0.5 + 0.5;
        float shoreBand = (1.0 - smoothstep(0.08, 1.15, waterDepth)) * smoothstep(-0.05, 0.14, waterDepth);
        float shoreFoam = shoreBand * (0.48 + 0.52 * smoothstep(0.32, 0.88, lapWave));
        col = mix(col, vec3(0.90, 0.95, 0.97), clamp(crestFoam * 0.24 + shoreFoam * 0.72, 0.0, 0.85));
        col += vec3(0.14, 0.82, 0.78) * (sunkenGlow * 0.2 + smoothstep(0.64, 0.86, hC) * sunkenGlow * 0.22);

        // Seamless exponential atmospheric fog matching Three.js FogExp2
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        float clarity = mix(uOpacity, 0.48, depthShallow * 0.42 + sunkenGlow * 0.50 + (oasisMask + lagoonMask) * 0.20);
        float alpha = mix(clarity, 0.96, fresnel * 0.52) * shoreFade;
        alpha = max(alpha, shoreFoam * 0.62 * shoreFade);
        if (cameraPosition.y < 0.0) alpha = 0.42 * shoreFade;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createLavaShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    polygonOffset: true,
    polygonOffsetFactor: -1,
    uniforms: {
      uTime: { value: 0 },
      uFogColor: { value: new THREE.Color('#6b3828') },
      uFogDensity: { value: 0.0012 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      ${SHARED_NOISE}
      void main() {
        vec2 flow = vec2(0.0, -uTime * 0.28);
        vec2 p = vWorldPos.xz * 0.095 + flow;
        float warp = wFbm(p * 0.85 - flow * 0.4);
        float crustNoise = wFbm(p + vec2(warp * 1.4, -warp * 1.1));
        float fissure = 1.0 - abs(wNoise(p * 2.1 + warp * 1.8) * 2.0 - 1.0);
        float heat = clamp(crustNoise * 0.55 + pow(fissure, 2.2) * 0.65, 0.0, 1.0);

        vec3 basaltCrust = vec3(0.09, 0.05, 0.045);
        vec3 deepEmber = vec3(0.62, 0.10, 0.02);
        vec3 molten = vec3(1.0, 0.34, 0.04);
        vec3 incand = vec3(1.0, 0.88, 0.42);

        vec3 col = mix(basaltCrust, deepEmber, smoothstep(0.38, 0.54, heat));
        col = mix(col, molten, smoothstep(0.54, 0.74, heat));
        col = mix(col, incand, smoothstep(0.76, 0.94, heat));
        col *= 1.12;

        // Exponential distance fog so magma blends naturally into the volcanic haze
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor * 0.86, 0.0, 0.92));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createWaterfallShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uTint: { value: new THREE.Color('#6ec8e0') },
      uFogColor: { value: new THREE.Color('#c8d8dc') },
      uFogDensity: { value: 0.0012 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTint;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      ${SHARED_NOISE}
      void main() {
        float streak1 = wFbm(vec2(vUv.x * 9.0, vUv.y * 4.5 + uTime * 2.2));
        float streak2 = wNoise(vec2(vUv.x * 20.0 + 3.1, vUv.y * 10.0 + uTime * 3.9));
        float foam = smoothstep(0.40, 0.78, streak1 * 0.62 + streak2 * 0.38);
        float edgeX = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
        float topMist = smoothstep(0.82, 1.0, vUv.y);
        float botSpray = 1.0 - smoothstep(0.0, 0.24, vUv.y);
        float botFade = smoothstep(0.0, 0.12, vUv.y);
        vec3 col = mix(uTint, vec3(0.94, 0.98, 1.0), clamp(foam * 0.72 + topMist * 0.58 + botSpray * 0.52, 0.0, 1.0));

        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        float alpha = pow(edgeX, 0.52) * botFade * (0.44 + foam * 0.42 + botSpray * 0.16);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}
