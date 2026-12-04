import * as THREE from 'three';

const NOISE_GLSL = /* glsl */ `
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
`;

const COMMON_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * High-contrast anime/Guildrun slash vortex shader:
 * Blazing outer crimson/ember/cyan swirling crescent ribbons,
 * pitch-black ink void inner contrast streaks, and a crisp 4-point center star.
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
      ${NOISE_GLSL}

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float ang = atan(p.y, p.x);
        float spin = ang + r * 3.4 - uTime * 7.5 - uProgress * 4.5;
        float n1 = fbm(vec2(spin * 2.2, r * 4.5 - uTime * 2.5));
        float n2 = fbm(vec2(spin * 4.0 + 3.1, r * 7.0 + uTime * 3.2));

        // Concentric crescent bands expanding outward
        float ringCenter = mix(0.28, 0.78, uProgress);
        float ringDist = abs(r - ringCenter);
        float ringMask = smoothstep(0.32, 0.04, ringDist + (n1 - 0.5) * 0.22);

        // Ink-black inner contrast slash ribbon inside the bright arc
        float inkBand = smoothstep(0.11, 0.01, abs(r - (ringCenter - 0.12)) + (n2 - 0.5) * 0.11);
        float rimArc = smoothstep(0.08, 0.0, abs(r - (ringCenter + 0.1)) + (n1 - 0.5) * 0.08);

        // 4-point impact star flare at the epicenter
        float sx = abs(p.x);
        float sy = abs(p.y);
        float starA = max(
          smoothstep(0.06, 0.0, sx) * smoothstep(0.55, 0.0, sy),
          smoothstep(0.06, 0.0, sy) * smoothstep(0.55, 0.0, sx)
        ) * smoothstep(0.7, 0.0, uProgress);

        float slashAlpha = clamp(ringMask * 0.95 + rimArc * 0.95 + inkBand * 0.92 + starA, 0.0, 1.0);
        float fadeOut = smoothstep(1.0, 0.62, uProgress) * uAlpha;
        float alpha = slashAlpha * fadeOut * smoothstep(1.0, 0.88, r);
        if (alpha < 0.03) discard;

        // Deep saturated Guildrun crimson/core without blooming into pale white
        vec3 col = mix(uColorOuter * 1.18, uColorCore * 1.15, rimArc * 0.55 + n2 * 0.2);
        // Carve crisp jet-black anime void slash streaks across inner wake
        col = mix(col, vec3(0.015, 0.01, 0.03), clamp(inkBand * (1.1 - rimArc * 0.55), 0.0, 1.0));
        col += vec3(1.0, 0.92, 0.85) * starA * 1.15;

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Rotating inscribed arcane floor sigil with concentric rings,
 * crisp hexagram spokes, and outer runic notches.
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

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float a = atan(p.y, p.x);
        float outerRing = smoothstep(0.032, 0.008, abs(r - 0.92));
        float midRing = smoothstep(0.028, 0.008, abs(r - 0.66));
        float innerRing = smoothstep(0.025, 0.006, abs(r - 0.34));

        // 6 rotating rune spokes
        float rotA = a + uTime * 1.2;
        float spokes = smoothstep(0.06, 0.0, abs(sin(rotA * 3.0))) * step(0.34, r) * step(r, 0.92);
        // 12 outer runic ticks
        float ticks = smoothstep(0.28, 0.0, abs(sin((a - uTime * 0.8) * 6.0))) * step(0.76, r) * step(r, 0.90);

        float centerGlow = exp(-r * 3.2) * 0.55;
        float mask = clamp(outerRing + midRing * 0.85 + innerRing + spokes * 0.5 + ticks * 0.7 + centerGlow, 0.0, 1.0);
        float alpha = mask * uAlpha;
        if (alpha < 0.02) discard;

        vec3 col = uColor * 1.4 + vec3(1.0, 0.95, 0.85) * (outerRing * 0.4 + centerGlow * 0.5);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Sweeping painterly plasma beam / flame spire shader:
 * Scrolling turbulent energy streaks, sharp jagged silhouette,
 * white-hot inner core, and saturated outer bloom rim.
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
      ${NOISE_GLSL}

      void main() {
        float x = vUv.x;
        float y = vUv.y * 2.0 - 1.0;

        float n = fbm(vec2(x * 5.0 - uTime * 9.0, y * 3.2));
        float warpY = abs(y) + (n - 0.5) * 0.42;

        float taper = smoothstep(0.0, 0.08, x) * smoothstep(1.0, 0.82, x);
        float outerMask = smoothstep(0.95, 0.35, warpY) * taper;
        float coreMask = smoothstep(0.42, 0.08, abs(y) + (n - 0.5) * 0.16) * taper;

        float alpha = clamp(outerMask, 0.0, 1.0) * uAlpha;
        if (alpha < 0.03) discard;

        vec3 col = mix(uColorOuter * 1.45, uColorCore * 1.65, coreMask);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Jagged electric lightning bolt ribbon for sky strikes & chain arcs.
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
      ${NOISE_GLSL}

      void main() {
        float x = vUv.x;
        float y = vUv.y * 2.0 - 1.0;

        float jag = (valueNoise(vec2(x * 9.0 + uSeed * 7.3, floor(uTime * 28.0))) - 0.5) * 0.95;
        float fork = (valueNoise(vec2(x * 18.0 - uSeed * 3.1, floor(uTime * 22.0))) - 0.5) * 0.38;
        float dist = abs(y - jag - fork);

        float endFade = smoothstep(0.0, 0.06, x) * smoothstep(1.0, 0.92, x);
        float glow = smoothstep(0.55, 0.08, dist) * endFade;
        float core = smoothstep(0.16, 0.02, dist) * endFade;

        float alpha = clamp(glow * 0.88 + core, 0.0, 1.0) * uAlpha;
        if (alpha < 0.03) discard;

        vec3 col = mix(uColor * 1.45, vec3(1.0, 0.98, 0.95) * 1.75, core);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Tapered glowing projectile streak aligned along velocity.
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

      void main() {
        float x = vUv.x;
        float y = abs(vUv.y * 2.0 - 1.0);
        // Narrow tail on left (x=0), bright bulbous tip near right (x=0.88)
        float widthCurve = mix(0.15, 1.0, pow(x, 0.7)) * smoothstep(1.0, 0.85, x);
        float body = smoothstep(widthCurve, widthCurve * 0.25, y);
        float core = smoothstep(widthCurve * 0.45, 0.0, y) * smoothstep(0.25, 0.85, x);

        float alpha = body * uAlpha;
        if (alpha < 0.03) discard;

        vec3 col = mix(uColor * 1.45, vec3(1.0, 0.98, 0.92) * 1.65, core);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
