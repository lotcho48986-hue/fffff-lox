import * as THREE from 'three';

const NOISE_CHUNK = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
`;

export function createSkyDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uZenith: { value: new THREE.Color('#2c6fc2') },
      uMid: { value: new THREE.Color('#7dc6ee') },
      uHorizon: { value: new THREE.Color('#efe4cf') },
      uGround: { value: new THREE.Color('#cec3ad') },
      uSunDir: { value: new THREE.Vector3(0.45, 0.42, -0.78).normalize() },
      uSunColor: { value: new THREE.Color('#fff5d6') },
      uCloudColor: { value: new THREE.Color('#ffffff') },
      uCloudAlpha: { value: 0.42 },
      uStylized: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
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
      uniform vec3 uCloudColor;
      uniform float uCloudAlpha;
      uniform float uStylized;
      varying vec3 vWorldDir;
      ${NOISE_CHUNK}

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;

        // Subtle directional sunset blush near the sun azimuth without hard full-360 stripe
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        vec3 horizonTint = uHorizon + uSunColor * pow(sunDot, 4.0) * (1.0 - clamp(abs(h) * 3.2, 0.0, 1.0)) * 0.34;

        vec3 sky;
        if (h >= 0.0) {
          float tLow = pow(clamp(h * 2.1, 0.0, 1.0), 0.78);
          float tHigh = pow(clamp((h - 0.14) / 0.86, 0.0, 1.0), 0.85);
          sky = mix(horizonTint, uMid, tLow);
          sky = mix(sky, uZenith, tHigh);

          // Layered painterly / atmospheric cloud bands
          if (h > 0.05) {
            vec2 cuv = dir.xz / (h + 0.28) * 1.35 + vec2(uTime * 0.008, -uTime * 0.004);
            float n = vnoise(cuv) * 0.62 + vnoise(cuv * 2.4 + 4.1) * 0.38;
            float cloudMask = mix(
              smoothstep(0.52, 0.78, n),
              smoothstep(0.57, 0.62, n),
              uStylized * 0.84
            );
            float elevFade = smoothstep(0.05, 0.24, h) * (1.0 - smoothstep(0.64, 0.96, h));
            sky = mix(sky, uCloudColor, cloudMask * elevFade * uCloudAlpha);
          }
        } else {
          sky = mix(uHorizon, uGround, clamp(-h * 6.0, 0.0, 1.0));
        }

        // Refined crisp sun disc & natural atmospheric corona
        float halo = pow(sunDot, 18.0) * 0.28 + pow(sunDot, 160.0) * 0.55;
        float disc = smoothstep(0.9986, 0.99935, sunDot);
        sky += uSunColor * (halo + disc * 1.45);

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}

export function createFireShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uStylized: { value: 1.0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        float wobble = sin(position.y * 7.0 - uTime * 16.0 + position.x * 5.0) * 0.09
                     + cos(position.z * 8.0 + uTime * 13.0) * 0.06;
        vec3 displaced = position + normal * wobble;
        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uStylized;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      ${NOISE_CHUNK}

      void main() {
        float n = vnoise(vUv * vec2(4.5, 6.0) + vec2(0.0, -uTime * 3.8));
        float n2 = vnoise(vUv * 9.0 + vec2(uTime * 2.1, -uTime * 5.2));
        float heat = clamp(n * 0.65 + n2 * 0.35 + dot(vNormal, vViewDir) * 0.55, 0.0, 1.0);
        if (uStylized > 0.5) {
          heat = floor(heat * 4.5) / 4.0;
        }
        vec3 deepRed = vec3(0.95, 0.16, 0.03);
        vec3 midOrange = vec3(1.0, 0.52, 0.08);
        vec3 hotGold = vec3(1.0, 0.94, 0.68);
        vec3 col = mix(deepRed, midOrange, smoothstep(0.18, 0.55, heat));
        col = mix(col, hotGold, smoothstep(0.62, 0.95, heat));
        float fresnel = pow(1.0 - max(dot(vNormal, vViewDir), 0.0), 1.8);
        col += vec3(1.0, 0.42, 0.08) * fresnel * 0.65;
        gl_FragColor = vec4(col, uOpacity * (0.78 + fresnel * 0.22));
      }
    `,
  });
}

export function createWindShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.92 },
      uColorA: { value: new THREE.Color('#35e6d6') },
      uColorB: { value: new THREE.Color('#f4fffe') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      ${NOISE_CHUNK}

      void main() {
        vec2 uv = vec2(vUv.x * 2.8 - uTime * 4.6, vUv.y * 5.0);
        float streak = vnoise(uv) * 0.6 + vnoise(uv * 2.2 + 1.7) * 0.4;
        float band = smoothstep(0.28, 0.72, streak);
        float edgeY = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
        float edgeX = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
        float alpha = (0.38 + band * 0.62) * pow(edgeY, 0.55) * pow(edgeX, 0.35) * uOpacity;
        vec3 col = mix(uColorA, uColorB, smoothstep(0.45, 0.88, streak));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createWaterShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.88 },
      uStylized: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.y += sin(p.x * 4.5 + uTime * 9.0) * 0.08 + cos(p.z * 4.2 - uTime * 8.0) * 0.06;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uStylized;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      ${NOISE_CHUNK}

      void main() {
        float c1 = vnoise(vUv * 7.0 + vec2(uTime * 1.9, -uTime * 2.8));
        float c2 = vnoise(vUv * 11.0 + vec2(-uTime * 2.4, uTime * 1.5));
        float caustic = smoothstep(0.56, 0.84, c1 * 0.55 + c2 * 0.55);
        if (uStylized > 0.5) {
          caustic = step(0.45, caustic);
        }
        float fresnel = pow(1.0 - max(dot(abs(vNormal), vViewDir), 0.0), 2.0);
        vec3 deep = vec3(0.03, 0.38, 0.68);
        vec3 aqua = vec3(0.11, 0.74, 0.96);
        vec3 foam = vec3(0.90, 0.98, 1.0);
        vec3 col = mix(deep, aqua, clamp(0.35 + vUv.y * 0.65, 0.0, 1.0));
        col = mix(col, foam, clamp(caustic * 0.62 + fresnel * 0.52 + smoothstep(0.82, 0.99, vUv.y) * 0.85, 0.0, 1.0));
        gl_FragColor = vec4(col, uOpacity * (0.74 + fresnel * 0.24));
      }
    `,
  });
}

export function createRingPulseMaterial(hex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uColor: { value: new THREE.Color(hex) },
      uOpacity: { value: 0.9 },
      uThickness: { value: 0.16 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uThickness;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float outer = 1.0 - smoothstep(0.92, 1.0, r);
        float inner = smoothstep(0.92 - uThickness, 0.92 - uThickness * 0.35, r);
        float sheen = 0.8 + 0.2 * sin(ang * 8.0 + uTime * 6.0);
        float alpha = outer * inner * sheen * uOpacity;
        if (alpha < 0.01) discard;
        vec3 col = mix(uColor, vec3(1.0), smoothstep(0.86, 0.94, r) * 0.48);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}
