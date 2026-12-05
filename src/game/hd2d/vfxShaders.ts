import * as THREE from 'three';

const PIXEL_VFX_GLSL = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 3; i++) {
      v += a * valueNoise(p);
      p = p * 2.07 + vec2(13.1, 7.7);
      a *= 0.5;
    }
    return v;
  }

  vec2 snapUv(vec2 uv, float px) {
    return (floor(uv * px) + 0.5) / px;
  }

  float stepTime(float t, float fps) {
    return floor(t * fps) / fps;
  }

  vec3 celRamp3(float v, vec3 cDark, vec3 cMid, vec3 cHot) {
    if (v >= 0.78) return cHot;
    if (v >= 0.42) return cMid;
    return cDark;
  }
`;

const COMMON_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const INK_RGB = 'vec3(0.043, 0.027, 0.078)';

/**
 * Pixel-snapped 14fps cel-shaded slash vortex:
 * Stepped crimson/amber/white-hot ribbons with carved dark ink void gaps
 * and a crisp 1-texel #0b0714 outline.
 */
export function createSlashVortexMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uAlpha: { value: 1 },
      uColorOuter: { value: new THREE.Color('#e83b4a') },
      uColorCore: { value: new THREE.Color('#ffd166') },
    },
    vertexShader: COMMON_VERT,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uProgress;
      uniform float uAlpha;
      uniform vec3 uColorOuter;
      uniform vec3 uColorCore;
      ${PIXEL_VFX_GLSL}

      float sampleVortex(vec2 uv, float tStep, float prog) {
        vec2 p = uv * 2.0 - 1.0;
        float r = length(p);
        if (r > 0.94 || r < 0.05) return 0.0;
        float ang = atan(p.y, p.x);
        float spin = ang + r * 3.1 - tStep * 7.2 - prog * 4.4;
        float n1 = fbm(vec2(spin * 2.0, r * 4.2 - tStep * 2.4));
        float ringCenter = mix(0.28, 0.76, prog);
        float band = step(abs(r - ringCenter) + (n1 - 0.5) * 0.2, 0.2);
        float cutout = step(0.05, abs(r - (ringCenter - 0.09)) + (n1 - 0.5) * 0.1);
        float star = max(step(abs(p.x), 0.05) * step(abs(p.y), 0.42), step(abs(p.y), 0.05) * step(abs(p.x), 0.42)) * step(prog, 0.65);
        return clamp(band * cutout + star, 0.0, 1.0);
      }

      void main() {
        float px = 52.0;
        vec2 suv = snapUv(vUv, px);
        float tStep = stepTime(uTime, 14.0);
        float prog = floor(clamp(uProgress, 0.0, 1.0) * 10.0) / 10.0;

        float body = sampleVortex(suv, tStep, prog);
        float d = 1.0 / px;
        float nMax = max(
          max(sampleVortex(suv + vec2(d, 0.0), tStep, prog), sampleVortex(suv - vec2(d, 0.0), tStep, prog)),
          max(sampleVortex(suv + vec2(0.0, d), tStep, prog), sampleVortex(suv - vec2(0.0, d), tStep, prog))
        );
        if (body < 0.5 && nMax < 0.5) discard;

        float fade = uAlpha * (prog < 0.75 ? 1.0 : 0.65);
        if (body < 0.5) {
          gl_FragColor = vec4(${INK_RGB}, fade * 0.96);
          return;
        }

        vec2 p = suv * 2.0 - 1.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float detail = valueNoise(vec2((ang + r * 3.0) * 3.0 - tStep * 5.0, r * 6.0));
        vec3 col = celRamp3(detail + 0.15 * (1.0 - r), uColorOuter * 0.88, uColorCore, vec3(1.0, 0.97, 0.88));
        gl_FragColor = vec4(col, fade * 0.98);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Crisp 12fps pixel-snapped arcane runic floor sigil (hard pixel ticks & rings).
 */
export function createArcaneSigilMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 1 },
      uColor: { value: new THREE.Color('#ff7b29') },
    },
    vertexShader: COMMON_VERT,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uColor;
      ${PIXEL_VFX_GLSL}

      float sampleSigil(vec2 uv, float tStep) {
        vec2 p = uv * 2.0 - 1.0;
        float r = length(p);
        if (r > 0.96) return 0.0;
        float a = atan(p.y, p.x);
        float outer = step(abs(r - 0.88), 0.036);
        float mid = step(abs(r - 0.62), 0.028);
        float inner = step(abs(r - 0.30), 0.028);
        float spokes = step(abs(sin((a + tStep * 1.1) * 3.0)), 0.075) * step(0.30, r) * step(r, 0.88);
        float ticks = step(abs(sin((a - tStep * 0.8) * 6.0)), 0.24) * step(0.74, r) * step(r, 0.88);
        float coreDia = step(abs(p.x) + abs(p.y), 0.16);
        return clamp(outer + mid + inner + spokes + ticks + coreDia, 0.0, 1.0);
      }

      void main() {
        float px = 52.0;
        vec2 suv = snapUv(vUv, px);
        float tStep = stepTime(uTime, 12.0);
        float body = sampleSigil(suv, tStep);
        float d = 1.0 / px;
        float nMax = max(
          max(sampleSigil(suv + vec2(d, 0.0), tStep), sampleSigil(suv - vec2(d, 0.0), tStep)),
          max(sampleSigil(suv + vec2(0.0, d), tStep), sampleSigil(suv - vec2(0.0, d), tStep))
        );
        if (body < 0.5 && nMax < 0.5) discard;
        if (body < 0.5) {
          gl_FragColor = vec4(${INK_RGB}, uAlpha * 0.85);
          return;
        }
        vec2 p = suv * 2.0 - 1.0;
        float r = length(p);
        vec3 col = r < 0.32 || abs(r - 0.88) < 0.03 ? mix(uColor, vec3(1.0, 0.97, 0.9), 0.45) : uColor * 1.15;
        gl_FragColor = vec4(col, uAlpha * 0.95);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Pixel-snapped 15fps cel-shaded flame spire & plasma beam with 3 hard color bands + 1px dark ink outline.
 */
export function createEnergyBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 1 },
      uColorOuter: { value: new THREE.Color('#4deeea') },
      uColorCore: { value: new THREE.Color('#fff8e7') },
    },
    vertexShader: COMMON_VERT,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uColorOuter;
      uniform vec3 uColorCore;
      ${PIXEL_VFX_GLSL}

      float sampleBeam(vec2 uv, float tStep) {
        if (uv.x < 0.04 || uv.x > 0.96 || uv.y < 0.04 || uv.y > 0.96) return 0.0;
        float x = uv.x;
        float y = abs(uv.y * 2.0 - 1.0);
        float n = fbm(vec2(x * 5.0 - tStep * 9.0, y * 3.0));
        float edge = mix(0.32, 0.82, smoothstep(0.04, 0.2, x) * smoothstep(0.96, 0.72, x));
        return step(y + (n - 0.5) * 0.36, edge);
      }

      void main() {
        float px = 48.0;
        vec2 suv = snapUv(vUv, px);
        float tStep = stepTime(uTime, 15.0);
        float body = sampleBeam(suv, tStep);
        float d = 1.0 / px;
        float nMax = max(
          max(sampleBeam(suv + vec2(d, 0.0), tStep), sampleBeam(suv - vec2(d, 0.0), tStep)),
          max(sampleBeam(suv + vec2(0.0, d), tStep), sampleBeam(suv - vec2(0.0, d), tStep))
        );
        if (body < 0.5 && nMax < 0.5) discard;
        if (body < 0.5) {
          gl_FragColor = vec4(${INK_RGB}, uAlpha * 0.94);
          return;
        }
        float y = abs(suv.y * 2.0 - 1.0);
        float heat = clamp(1.0 - y * 1.35 + (valueNoise(vec2(suv.x * 8.0 - tStep * 10.0, y * 4.0)) - 0.5) * 0.32, 0.0, 1.0);
        vec3 col = celRamp3(heat, uColorOuter * 0.95, mix(uColorOuter, uColorCore, 0.55), uColorCore);
        gl_FragColor = vec4(col, uAlpha * 0.98);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Jagged pixel-stepped 16fps electric lightning ribbon with crisp 1-texel dark ink border.
 */
export function createLightningBoltMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 1 },
      uSeed: { value: 1 },
      uColor: { value: new THREE.Color('#4deeea') },
    },
    vertexShader: COMMON_VERT,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uAlpha;
      uniform float uSeed;
      uniform vec3 uColor;
      ${PIXEL_VFX_GLSL}

      float boltDist(vec2 uv, float tFrame) {
        float x = uv.x;
        float y = uv.y * 2.0 - 1.0;
        float jag = (valueNoise(vec2(floor(x * 12.0) + uSeed * 7.3, tFrame)) - 0.5) * 0.9;
        float fork = (valueNoise(vec2(floor(x * 24.0) - uSeed * 3.1, tFrame * 1.3)) - 0.5) * 0.3;
        return abs(y - jag - fork);
      }

      void main() {
        float px = 44.0;
        vec2 suv = snapUv(vUv, px);
        if (suv.x < 0.03 || suv.x > 0.97) discard;
        float tFrame = floor(uTime * 16.0);
        float dist = boltDist(suv, tFrame);
        float core = step(dist, 0.11);
        float body = step(dist, 0.24);
        float outline = step(dist, 0.33);
        if (outline < 0.5) discard;

        vec3 col = core > 0.5 ? vec3(1.0, 0.98, 0.94) : body > 0.5 ? uColor * 1.2 : ${INK_RGB};
        gl_FragColor = vec4(col, uAlpha * 0.96);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Crisp pixel diamond projectile bolt with stepped pixel wake & 1-texel dark outline.
 */
export function createProjectileStreakMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAlpha: { value: 1 },
      uColor: { value: new THREE.Color('#ff7b29') },
    },
    vertexShader: COMMON_VERT,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uAlpha;
      uniform vec3 uColor;
      ${PIXEL_VFX_GLSL}

      float sampleStreak(vec2 uv) {
        if (uv.x < 0.06 || uv.x > 0.96) return 0.0;
        float x = uv.x;
        float y = abs(uv.y * 2.0 - 1.0);
        float widthCurve = mix(0.14, 0.85, pow(x, 0.7)) * step(x, 0.94);
        if (x > 0.82) widthCurve *= max(0.0, (0.95 - x) / 0.13);
        return step(y, widthCurve);
      }

      void main() {
        float px = 28.0;
        vec2 suv = snapUv(vUv, px);
        float body = sampleStreak(suv);
        float d = 1.0 / px;
        float nMax = max(
          max(sampleStreak(suv + vec2(d, 0.0)), sampleStreak(suv - vec2(d, 0.0))),
          max(sampleStreak(suv + vec2(0.0, d)), sampleStreak(suv - vec2(0.0, d)))
        );
        if (body < 0.5 && nMax < 0.5) discard;
        if (body < 0.5) {
          gl_FragColor = vec4(${INK_RGB}, uAlpha * 0.95);
          return;
        }
        float y = abs(suv.y * 2.0 - 1.0);
        float core = step(y, 0.32) * step(0.42, suv.x);
        vec3 col = core > 0.5 ? vec3(1.0, 0.98, 0.9) : uColor * 1.15;
        gl_FragColor = vec4(col, uAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Crisp 12-frame pixel-art directional melee / thrust crescent smear with 3-tone cel ramp
 * and 1-texel #0b0714 dark ink border (Zero blurry gradients).
 */
export function createSlashArcMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uAlpha: { value: 1 },
      uArcSpan: { value: 1.8 },
      uColorOuter: { value: new THREE.Color('#ff7b29') },
      uColorCore: { value: new THREE.Color('#fff4d2') },
    },
    vertexShader: COMMON_VERT,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uProgress;
      uniform float uAlpha;
      uniform float uArcSpan;
      uniform vec3 uColorOuter;
      uniform vec3 uColorCore;
      ${PIXEL_VFX_GLSL}

      float sampleArc(vec2 uv, float prog) {
        vec2 p = uv * 2.0 - 1.0;
        float r = length(p);
        if (r > 0.94) return 0.0;
        float ang = abs(atan(p.y, p.x));
        float halfSpan = max(0.32, uArcSpan * 0.5);
        if (ang > halfSpan) return 0.0;
        float taper = 1.0 - (ang / halfSpan);
        float bandR = mix(0.46, 0.80, prog);
        float thick = mix(0.18, 0.09, prog) * mix(0.35, 1.0, taper);
        return step(abs(r - bandR), thick);
      }

      void main() {
        float px = 44.0;
        vec2 suv = snapUv(vUv, px);
        float prog = floor(clamp(uProgress, 0.0, 1.0) * 12.0) / 12.0;

        float body = sampleArc(suv, prog);
        float d = 1.0 / px;
        float nMax = max(
          max(sampleArc(suv + vec2(d, 0.0), prog), sampleArc(suv - vec2(d, 0.0), prog)),
          max(sampleArc(suv + vec2(0.0, d), prog), sampleArc(suv - vec2(0.0, d), prog))
        );
        if (body < 0.5 && nMax < 0.5) discard;

        float fade = uAlpha * (prog < 0.72 ? 1.0 : 0.6);
        if (body < 0.5) {
          gl_FragColor = vec4(${INK_RGB}, fade * 0.96);
          return;
        }
        vec2 p = suv * 2.0 - 1.0;
        float ang = abs(atan(p.y, p.x));
        float r = length(p);
        float bandR = mix(0.46, 0.80, prog);
        float edgeScore = 1.0 - (ang / max(0.32, uArcSpan * 0.5)) * 0.45 + (r > bandR ? 0.32 : -0.1);
        vec3 col = celRamp3(edgeScore, uColorOuter * 0.92, mix(uColorOuter, uColorCore, 0.6), uColorCore);
        gl_FragColor = vec4(col, fade * 0.98);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Crisp pixel-stepped expanding shockwave ring + inner echo ring with dark ink outline.
 */
export function createShockwaveRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uAlpha: { value: 1 },
      uColorOuter: { value: new THREE.Color('#ff7b29') },
      uColorCore: { value: new THREE.Color('#fff5d6') },
    },
    vertexShader: COMMON_VERT,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uProgress;
      uniform float uAlpha;
      uniform vec3 uColorOuter;
      uniform vec3 uColorCore;
      ${PIXEL_VFX_GLSL}

      float sampleShock(vec2 uv, float prog) {
        vec2 p = uv * 2.0 - 1.0;
        float r = length(p);
        if (r > 0.95) return 0.0;
        float targetR = mix(0.20, 0.86, pow(prog, 0.72));
        float w = mix(0.11, 0.055, prog);
        float notch = (valueNoise(vec2(atan(p.y, p.x) * 4.0, prog * 5.0)) - 0.5) * 0.04;
        float mainRing = step(abs(r - (targetR + notch)), w);
        float echoRing = step(abs(r - targetR * 0.68), w * 0.55) * step(prog, 0.65);
        return clamp(mainRing + echoRing, 0.0, 1.0);
      }

      void main() {
        float px = 48.0;
        vec2 suv = snapUv(vUv, px);
        float prog = floor(clamp(uProgress, 0.0, 1.0) * 12.0) / 12.0;

        float body = sampleShock(suv, prog);
        float d = 1.0 / px;
        float nMax = max(
          max(sampleShock(suv + vec2(d, 0.0), prog), sampleShock(suv - vec2(d, 0.0), prog)),
          max(sampleShock(suv + vec2(0.0, d), prog), sampleShock(suv - vec2(0.0, d), prog))
        );
        if (body < 0.5 && nMax < 0.5) discard;
        float fade = uAlpha * (prog < 0.72 ? 1.0 : 0.6);
        if (body < 0.5) {
          gl_FragColor = vec4(${INK_RGB}, fade * 0.94);
          return;
        }
        vec2 p = suv * 2.0 - 1.0;
        float targetR = mix(0.20, 0.86, pow(prog, 0.72));
        float coreScore = 1.0 - abs(length(p) - targetR) * 8.0;
        vec3 col = celRamp3(coreScore, uColorOuter * 0.9, uColorOuter * 1.15, uColorCore);
        gl_FragColor = vec4(col, fade * 0.96);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Pixel-snapped molten/arcane floor crater & glowing pixel fissures.
 */
export function createGroundScorchMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uAlpha: { value: 1 },
      uColorOuter: { value: new THREE.Color('#ff551a') },
      uColorCore: { value: new THREE.Color('#ffd166') },
    },
    vertexShader: COMMON_VERT,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uProgress;
      uniform float uAlpha;
      uniform vec3 uColorOuter;
      uniform vec3 uColorCore;
      ${PIXEL_VFX_GLSL}

      void main() {
        float px = 48.0;
        vec2 suv = snapUv(vUv, px);
        vec2 p = suv * 2.0 - 1.0;
        float r = length(p);
        float n = fbm(p * 4.0);
        float crater = step(r + (n - 0.5) * 0.34, 0.86);
        if (crater < 0.5) discard;

        float crack = step(abs(n - 0.52), 0.085) * step(r, 0.82);
        float hot = step(abs(n - 0.52), 0.032) * step(r, 0.62);
        float lifeFade = (uProgress < 0.78 ? 1.0 : 0.55) * uAlpha;
        vec3 col = hot > 0.5 ? uColorCore : crack > 0.5 ? uColorOuter : vec3(0.055, 0.035, 0.075);
        float a = crack > 0.5 ? lifeFade * 0.95 : lifeFade * 0.72;
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
