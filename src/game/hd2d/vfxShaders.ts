import * as THREE from 'three';

export const PIXEL_VFX_GLSL = /* glsl */ `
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

  float bayer4(vec2 pxCoord) {
    int x = int(mod(pxCoord.x, 4.0));
    int y = int(mod(pxCoord.y, 4.0));
    int idx = y * 4 + x;
    if (idx == 0) return 0.0 / 16.0;
    if (idx == 1) return 8.0 / 16.0;
    if (idx == 2) return 2.0 / 16.0;
    if (idx == 3) return 10.0 / 16.0;
    if (idx == 4) return 12.0 / 16.0;
    if (idx == 5) return 4.0 / 16.0;
    if (idx == 6) return 14.0 / 16.0;
    if (idx == 7) return 6.0 / 16.0;
    if (idx == 8) return 3.0 / 16.0;
    if (idx == 9) return 11.0 / 16.0;
    if (idx == 10) return 1.0 / 16.0;
    if (idx == 11) return 9.0 / 16.0;
    if (idx == 12) return 15.0 / 16.0;
    if (idx == 13) return 7.0 / 16.0;
    if (idx == 14) return 13.0 / 16.0;
    return 5.0 / 16.0;
  }

  vec3 hueShiftRamp5(float v, vec3 cOuter, vec3 cCore) {
    if (v >= 0.86) return vec3(1.0, 0.985, 0.91);
    if (v >= 0.66) return cCore;
    if (v >= 0.44) return mix(cOuter, cCore, 0.48);
    if (v >= 0.24) return cOuter * 0.88;
    // Cool plum/crimson shadow shift
    return mix(cOuter * 0.46, vec3(0.24, 0.07, 0.22), 0.45);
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

/** For circles lying on the ground: where each point is in the world, not just on the mesh. */
const GROUND_VERT = /* glsl */ `
  varying vec2 vGround;
  varying vec2 vCentre;
  varying float vRadius;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vGround = world.xz;
    vCentre = modelMatrix[3].xz;
    vRadius = length(modelMatrix[0].xyz) * 0.5;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const GROUND_GLSL = /* glsl */ `
  varying vec2 vGround;
  varying vec2 vCentre;
  varying float vRadius;
  // As big as the fire's pixels at any size, and longer away from the camera so they look square.
  const vec2 PX = vec2(0.8, 1.1);

  // A pixel counted from the circle's own middle, so a circle keeps its shape as it moves.
  vec2 ownPixel() {
    return (floor((vGround - vCentre) / PX) + 0.5) * PX;
  }

  // How far outside a line one pixel thick a point is, given its distance and the way the line faces.
  float outside(float dist, vec2 facing) {
    return abs(dist) - 0.5 * max(abs(facing.x) * PX.x, abs(facing.y) * PX.y);
  }
`;

/**
 * Pixel-snapped 14fps cel-shaded slash vortex with 1-frame white impact pop,
 * 5-band hue-shifted ramp, circular cutout erosion, Bayer dither dissolve, and 1px ink border.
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
        float star = max(step(abs(p.x), 0.05) * step(abs(p.y), 0.42), step(abs(p.y), 0.05) * step(abs(p.x), 0.42)) * step(prog, 0.6);
        float ringCenter = mix(0.26, 0.78, prog);
        // Noise moves the band edge by at most 0.1, so skip it where the band cannot reach.
        if (star > 0.5 || abs(r - ringCenter) > 0.32) return star;
        float ang = atan(p.y, p.x);
        float spin = ang + r * 3.1 - tStep * 7.2 - prog * 4.4;
        float n1 = fbm(vec2(spin * 2.0, r * 4.2 - tStep * 2.4));
        float band = step(abs(r - ringCenter) + (n1 - 0.5) * 0.2, 0.21);
        float cutout = step(0.055, abs(r - (ringCenter - 0.09)) + (n1 - 0.5) * 0.1);
        // Circular bite-out erosion during final 35% of life
        float erodeAmt = clamp((prog - 0.65) / 0.35, 0.0, 1.0);
        float hole = step(erodeAmt * 0.62, valueNoise(p * 7.5 + tStep));
        return band * cutout * hole;
      }

      void main() {
        float px = 52.0;
        vec2 pxCoord = floor(vUv * px);
        vec2 suv = snapUv(vUv, px);
        float tStep = stepTime(uTime, 14.0);
        float prog = floor(clamp(uProgress, 0.0, 1.0) * 10.0) / 10.0;

        float fade = clamp(uAlpha * (1.0 - smoothstep(0.68, 1.05, prog)), 0.0, 1.0);
        if (fade < bayer4(pxCoord)) discard;
        float body = sampleVortex(suv, tStep, prog);
        // Neighbours only decide the outline, so filled texels skip them.
        if (body < 0.5) {
          float d = 1.0 / px;
          float nMax = max(
            max(sampleVortex(suv + vec2(d, 0.0), tStep, prog), sampleVortex(suv - vec2(d, 0.0), tStep, prog)),
            max(sampleVortex(suv + vec2(0.0, d), tStep, prog), sampleVortex(suv - vec2(0.0, d), tStep, prog))
          );
          if (nMax < 0.5) discard;
        }

        if (body < 0.5) {
          gl_FragColor = vec4(${INK_RGB}, 1.0);
          return;
        }
        if (prog < 0.10) {
          gl_FragColor = vec4(1.0, 0.985, 0.91, 1.0);
          return;
        }

        vec2 p = suv * 2.0 - 1.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float detail = valueNoise(vec2((ang + r * 3.0) * 3.0 - tStep * 5.0, r * 6.0));
        vec3 col = hueShiftRamp5(detail + 0.18 * (1.0 - r), uColorOuter, uColorCore);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * A magic circle in lines one fire pixel thick: two rings with runes between
 * them, and a seven-pointed star turning inside. Small ones have only the rings.
 */
export function createArcaneSigilMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 1 },
      uColor: { value: new THREE.Color('#ff7b29') },
    },
    vertexShader: GROUND_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uColor;
      ${PIXEL_VFX_GLSL}
      ${GROUND_GLSL}
      const float POINT = 6.2832 / 7.0;

      float stroke(vec2 p, vec2 a, vec2 b) {
        vec2 ab = b - a;
        return length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0));
      }

      // A stem with two twigs, like a letter cut in stone.
      float rune(vec2 p, float id) {
        float side = hash21(vec2(id, 1.0)) > 0.5 ? 1.0 : -1.0;
        float other = hash21(vec2(id, 2.0)) > 0.4 ? side : -side;
        float from = hash21(vec2(id, 3.0)) > 0.5 ? 0.9 : 0.2;
        float tip = hash21(vec2(id, 4.0)) > 0.5 ? 0.35 : -0.35;
        float d = stroke(p, vec2(0.0, -1.0), vec2(0.0, 1.0));
        d = min(d, stroke(p, vec2(0.0, from), vec2(side * 0.7, from - 0.6)));
        return min(d, stroke(p, vec2(0.0, -0.3), vec2(other * 0.7, -0.3 + tip)));
      }

      void main() {
        vec2 at = ownPixel();
        float dist = length(at);
        float rim = vRadius - 1.6;
        if (dist > rim + 1.6) discard;
        float tStep = stepTime(uTime, 12.0);
        vec2 dir = at / max(dist, 0.001);
        float turn = atan(at.y, at.x);

        float band = clamp(vRadius * 0.2, 3.0, 10.0);
        float inner = rim - band;
        float line = outside(dist - rim, dir);
        float bright = 1.0;
        float second = outside(dist - inner, dir);
        if (second < line) { line = second; bright = 0.45; }

        // The runes stand still, and light runs round them.
        if (band > 7.0 && dist > inner && dist < rim) {
          float count = floor(6.2832 * (inner + band * 0.5) / (band * 1.15));
          float cell = (turn / 6.2832 + 0.5) * count;
          float id = mod(floor(cell), count);
          vec2 p = vec2((fract(cell) - 0.5) * 1.15 * band, dist - inner - band * 0.5);
          float tall = band * 0.5 - 1.6;
          float mark = rune(p / tall, id) * tall - 0.5;
          // No ink round them: it would fill in letters this small.
          if (mark <= 0.0) {
            line = mark;
            float behind = fract(tStep * 0.16 - id / count);
            bright = behind < 0.22 ? 1.0 : behind < 0.4 ? 0.6 : 0.3;
          }
        }

        if (vRadius > 30.0 && dist < inner + 1.0) {
          float spin = tStep * 0.22;
          float nearest = floor((turn - spin) / POINT + 0.5);
          float toward = (turn - spin) / POINT > nearest ? 1.0 : -1.0;
          for (int k = 0; k < 2; k++) {
            float facing = (nearest + toward * float(k)) * POINT + spin;
            vec2 n = vec2(cos(facing), sin(facing));
            float edge = outside(dot(at, n) - inner * 0.6235, n);
            if (edge < line) { line = edge; bright = 0.5; }
            // A stud where each point of the star meets the ring.
            vec2 off = abs(at - n * inner);
            float stud = off.x + off.y - 1.7;
            if (stud < line) { line = stud; bright = 1.0; }
          }
          float eye = outside(dist - inner * 0.3, dir);
          if (eye < line) { line = eye; bright = 0.7; }
        }

        // Faint circles fade as a whole, so their lines never break into dots.
        float shown = min(1.0, uAlpha * 1.7);
        if (line <= 0.0) {
          vec3 col = bright > 0.8 ? mix(uColor, vec3(1.0, 0.97, 0.9), 0.5) : uColor * (0.55 + bright * 0.75);
          gl_FragColor = vec4(col, shown);
        } else if (line < 0.75) {
          gl_FragColor = vec4(${INK_RGB}, shown * 0.6);
        } else {
          gl_FragColor = vec4(uColor, shown * (dist > inner ? 0.12 : 0.02));
        }
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Pixel-snapped 15fps cel-shaded flame spire & plasma beam with 5-tone hue shift, Bayer dither, and 1px outline.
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
        vec2 pxCoord = floor(vUv * px);
        vec2 suv = snapUv(vUv, px);
        float tStep = stepTime(uTime, 15.0);
        if (uAlpha < bayer4(pxCoord)) discard;
        float body = sampleBeam(suv, tStep);
        // Neighbours only decide the outline, so filled texels skip them.
        if (body < 0.5) {
          float d = 1.0 / px;
          float nMax = max(
            max(sampleBeam(suv + vec2(d, 0.0), tStep), sampleBeam(suv - vec2(d, 0.0), tStep)),
            max(sampleBeam(suv + vec2(0.0, d), tStep), sampleBeam(suv - vec2(0.0, d), tStep))
          );
          if (nMax < 0.5) discard;
        }
        if (body < 0.5) {
          gl_FragColor = vec4(${INK_RGB}, 1.0);
          return;
        }
        float y = abs(suv.y * 2.0 - 1.0);
        float heat = clamp(1.0 - y * 1.28 + (valueNoise(vec2(suv.x * 8.0 - tStep * 10.0, y * 4.0)) - 0.5) * 0.34, 0.0, 1.0);
        vec3 col = hueShiftRamp5(heat, uColorOuter, uColorCore);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Jagged pixel-stepped 16fps electric lightning ribbon with Bayer dissolve and crisp 1-texel dark ink border.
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
        vec2 pxCoord = floor(vUv * px);
        vec2 suv = snapUv(vUv, px);
        if (suv.x < 0.03 || suv.x > 0.97) discard;
        float tFrame = floor(uTime * 16.0);
        float dist = boltDist(suv, tFrame);
        float core = step(dist, 0.11);
        float body = step(dist, 0.24);
        float outline = step(dist, 0.33);
        if (outline < 0.5 || uAlpha < bayer4(pxCoord)) discard;

        vec3 col = core > 0.5 ? vec3(1.0, 0.985, 0.92) : body > 0.5 ? uColor * 1.2 : ${INK_RGB};
        gl_FragColor = vec4(col, 1.0);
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
        vec2 pxCoord = floor(vUv * px);
        vec2 suv = snapUv(vUv, px);
        if (uAlpha < bayer4(pxCoord)) discard;
        float body = sampleStreak(suv);
        // Neighbours only decide the outline, so filled texels skip them.
        if (body < 0.5) {
          float d = 1.0 / px;
          float nMax = max(
            max(sampleStreak(suv + vec2(d, 0.0)), sampleStreak(suv - vec2(d, 0.0))),
            max(sampleStreak(suv + vec2(0.0, d)), sampleStreak(suv - vec2(0.0, d)))
          );
          if (nMax < 0.5) discard;
        }
        if (body < 0.5) {
          gl_FragColor = vec4(${INK_RGB}, 1.0);
          return;
        }
        float y = abs(suv.y * 2.0 - 1.0);
        float core = step(y, 0.32) * step(0.42, suv.x);
        vec3 col = core > 0.5 ? vec3(1.0, 0.98, 0.9) : uColor * 1.15;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Crisp 12-frame pixel directional melee/thrust smear with 1-frame impact flash,
 * 5-band hue shift, cutout erosion, Bayer dither dissolve, and 1px dark ink outline.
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
        float arc = step(abs(r - bandR), thick);
        float erode = clamp((prog - 0.65) / 0.35, 0.0, 1.0);
        float hole = step(erode * 0.65, valueNoise(p * 8.0 + prog * 3.0));
        return arc * hole;
      }

      void main() {
        float px = 44.0;
        vec2 pxCoord = floor(vUv * px);
        vec2 suv = snapUv(vUv, px);
        float prog = floor(clamp(uProgress, 0.0, 1.0) * 12.0) / 12.0;

        float fade = clamp(uAlpha * (1.0 - smoothstep(0.66, 1.05, prog)), 0.0, 1.0);
        if (fade < bayer4(pxCoord)) discard;
        float body = sampleArc(suv, prog);
        // Neighbours only decide the outline, so filled texels skip them.
        if (body < 0.5) {
          float d = 1.0 / px;
          float nMax = max(
            max(sampleArc(suv + vec2(d, 0.0), prog), sampleArc(suv - vec2(d, 0.0), prog)),
            max(sampleArc(suv + vec2(0.0, d), prog), sampleArc(suv - vec2(0.0, d), prog))
          );
          if (nMax < 0.5) discard;
        }

        if (body < 0.5) {
          gl_FragColor = vec4(${INK_RGB}, 1.0);
          return;
        }
        if (prog < 0.09) {
          gl_FragColor = vec4(1.0, 0.985, 0.91, 1.0);
          return;
        }
        vec2 p = suv * 2.0 - 1.0;
        float ang = abs(atan(p.y, p.x));
        float r = length(p);
        float bandR = mix(0.46, 0.80, prog);
        float score = 1.0 - (ang / max(0.32, uArcSpan * 0.5)) * 0.45 + (r > bandR ? 0.32 : -0.1);
        vec3 col = hueShiftRamp5(score, uColorOuter, uColorCore);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * A ring of force racing outwards in the fire's pixels: a white-hot front,
 * colour streaming off behind it, then gaps that eat it away.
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
    vertexShader: GROUND_VERT,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform float uAlpha;
      uniform vec3 uColorOuter;
      uniform vec3 uColorCore;
      ${PIXEL_VFX_GLSL}
      ${GROUND_GLSL}

      void main() {
        vec2 at = ownPixel();
        float dist = length(at);
        float prog = floor(clamp(uProgress, 0.0, 1.0) * 20.0) / 20.0;
        vec2 dir = at / max(dist, 0.001);
        // Noise picked by direction, so streaks run straight out with no seam.
        float wide = valueNoise(dir * 4.0 + 11.0);
        float fine = valueNoise(dir * vRadius * 0.45 + 40.0);
        float front = vRadius * mix(0.2, 0.9, pow(prog, 0.72)) + (wide - 0.5) * vRadius * 0.05;
        float behind = front - dist;
        if (behind < -0.9) discard;

        float left = 1.0 - smoothstep(0.45, 1.0, prog);
        float tail = clamp(vRadius * 0.2, 2.5, 13.0) * (0.25 + 0.75 * left) * (0.35 + fine * 0.9);
        if (behind > tail + 0.9) discard;
        // Whole stretches of the ring give out, one after another.
        if (wide * 0.6 + fine * 0.4 < (1.0 - left) * 0.85) discard;

        float shown = min(1.0, uAlpha * 1.5);
        if (behind < 0.0 || behind > tail) {
          gl_FragColor = vec4(${INK_RGB}, shown * 0.7);
          return;
        }
        float heat = (1.0 - behind / tail) * (0.45 + 0.55 * left);
        vec3 col = heat > 0.8 ? mix(uColorCore, vec3(1.0), 0.5)
          : heat > 0.55 ? uColorCore
          : heat > 0.25 ? uColorOuter
          : uColorOuter * vec3(0.5, 0.35, 0.5);
        gl_FragColor = vec4(col, shown);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Pixel-snapped molten/arcane floor crater & glowing pixel fissures with Bayer dither dissipation.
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
    vertexShader: GROUND_VERT,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform float uAlpha;
      uniform vec3 uColorOuter;
      uniform vec3 uColorCore;
      ${PIXEL_VFX_GLSL}
      ${GROUND_GLSL}

      // How far a point is from the nearest edge between stones.
      float splitAt(vec2 p) {
        vec2 cell = floor(p);
        float near = 9.0;
        float next = 9.0;
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            vec2 c = cell + vec2(float(x), float(y));
            float d = distance(p, c + 0.15 + 0.7 * vec2(hash21(c), hash21(c + 37.0)));
            if (d < near) { next = near; near = d; } else next = min(next, d);
          }
        }
        return next - near;
      }

      void main() {
        vec2 at = (floor(vGround / PX) + 0.5) * PX - vCentre;
        float dist = length(at);
        float r = dist / vRadius;
        if (r > 1.0) discard;
        // Every burn is torn differently, but doesn't change as it spreads.
        vec2 seed = floor(vCentre * 0.37);
        float rough = fbm(at * 0.07 + seed);
        float fine = valueNoise(at * 0.35 + seed);
        float rim = 0.95 - (rough - 0.3) * 0.5 - fine * 0.1 - r;
        // It wears away in patches, from the rim inwards.
        float worn = smoothstep(0.6, 1.0, uProgress);
        rim = min(rim, 1.25 - worn * 1.5 - rough * 0.55 * step(0.001, worn) - r * 0.45);
        if (rim < 0.0) discard;

        // Long cracks run out from the middle, with short ones between the stones beside them.
        float turn = atan(at.y, at.x) + (valueNoise(vec2(dist * 0.11, 3.0) + seed) - 0.5) * 0.9;
        float ray = turn * 7.0 / 6.2832;
        float id = mod(floor(ray + 0.5), 7.0) + seed.x;
        float reach = 0.55 + 0.4 * hash21(vec2(id, 5.0));
        float off = abs(ray - floor(ray + 0.5) + (hash21(vec2(id, 9.0)) - 0.5) * 0.35) * 6.2832 / 7.0 * dist;
        float crack = max(0.0, 1.0 - r / reach) * 1.5 + 0.45 - off;
        if (r > reach) crack = -1.0;
        float small = 0.15 - r * 0.17 - splitAt(at * 0.11 + seed + (fine - 0.5) * 0.25);
        bool split = crack > 0.0 || small > 0.0;

        // The rim cools first, the middle last.
        float heat = 1.2 - uProgress * 1.3 - r * 0.5 + (fine - 0.5) * 0.25;
        if (crack < 0.0) heat -= 0.25;
        vec3 soot = rim < 0.09 ? vec3(0.03, 0.018, 0.036) : r > 0.5 + rough * 0.3 ? vec3(0.026, 0.016, 0.032) : vec3(0.012, 0.008, 0.017);
        float cover = rim < 0.09 ? 0.6 : 0.88;
        vec3 col = soot;
        if (split) {
          cover = 1.0;
          col = heat > 0.8 && crack > 0.5 ? mix(uColorCore, vec3(1.0), 0.45)
            : heat > 0.6 && crack > 0.0 ? uColorCore
            : heat > 0.32 ? uColorOuter
            : heat > 0.08 ? uColorOuter * vec3(0.4, 0.28, 0.4)
            : vec3(0.008, 0.005, 0.012);
        } else if (rim < 0.035 && heat > 0.12 && fine > 0.45) {
          // Embers still eating at the edge.
          cover = 1.0;
          col = uColorOuter * (heat > 0.35 ? 1.0 : 0.45);
        }
        gl_FragColor = vec4(col, cover * min(1.0, uAlpha + 0.2));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Pooled crisp NearestFilter horizontal sprite-sheet VFX shader with sub-frame clamping
 * and Bayer 4x4 dither fade.
 */
export function createSpriteSheetVfxMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: null },
      uFrame: { value: 0 },
      uFrames: { value: 1 },
      uPxW: { value: 64 },
      uPxH: { value: 64 },
      uAlpha: { value: 1 },
      uTint: { value: new THREE.Color('#ffffff') },
    },
    vertexShader: COMMON_VERT,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D uMap;
      uniform float uFrame;
      uniform float uFrames;
      uniform float uPxW;
      uniform float uPxH;
      uniform float uAlpha;
      uniform vec3 uTint;
      ${PIXEL_VFX_GLSL}

      void main() {
        vec2 frameCoord = vec2((uFrame + clamp(vUv.x, 0.002, 0.998)) / max(1.0, uFrames), vUv.y);
        vec4 texel = texture2D(uMap, frameCoord);
        if (texel.a < 0.5) discard;
        if (uAlpha < 0.99 && uAlpha < bayer4(floor(vUv * vec2(uPxW, uPxH)))) discard;
        gl_FragColor = vec4(texel.rgb * uTint, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * 1-draw-call InstancedMesh atlas sprite-sheet VFX shader with per-instance UV rect,
 * RGB tint + Bayer 4x4 alpha fade. (Note: Three.js injects instanceMatrix automatically.)
 */
export function createInstancedSpriteSheetMaterial(atlasTex: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: atlasTex },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aUvRect;
      attribute vec4 aTintAlpha;
      attribute vec2 aPixelDim;
      varying vec2 vLocalUv;
      varying vec2 vAtlasUv;
      varying vec4 vTintAlpha;
      varying vec2 vPixelDim;

      void main() {
        vLocalUv = uv;
        vAtlasUv = aUvRect.xy + uv * aUvRect.zw;
        vTintAlpha = aTintAlpha;
        vPixelDim = aPixelDim;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vLocalUv;
      varying vec2 vAtlasUv;
      varying vec4 vTintAlpha;
      varying vec2 vPixelDim;
      ${PIXEL_VFX_GLSL}

      void main() {
        vec4 texel = texture2D(uMap, vAtlasUv);
        if (texel.a < 0.5) discard;
        if (vTintAlpha.a < 0.99 && vTintAlpha.a < bayer4(floor(vLocalUv * vPixelDim))) discard;
        gl_FragColor = vec4(texel.rgb * vTintAlpha.rgb, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * 1-draw-call InstancedMesh crisp pixel-art projectile streak shader with per-instance
 * silhouette variants:
 *   0 = Wand arcane bolt comet (diamond head + fiery wake)
 *   1 = Scattergun buckshot pellet (stout jagged slug)
 *   2 = Solarian Lance piercing spear (needle lance with crisp white rim)
 *   3 = Enemy hex bolt / orb
 */
export function createInstancedStreakMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec4 aColorAlpha;
      attribute float aStyle;
      varying vec2 vUv;
      varying vec4 vColorAlpha;
      varying float vStyle;

      void main() {
        vUv = uv;
        vColorAlpha = aColorAlpha;
        vStyle = aStyle;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec4 vColorAlpha;
      varying float vStyle;
      ${PIXEL_VFX_GLSL}

      void main() {
        vec2 suv = vec2((floor(vUv.x * 24.0) + 0.5) / 24.0, (floor(vUv.y * 10.0) + 0.5) / 10.0);
        float headX = suv.x;
        float distY = abs(suv.y - 0.5) * 2.0;

        float halfH = 0.0;
        if (vStyle < 0.5) {
          // Wand fireball comet
          halfH = smoothstep(0.05, 0.95, headX) * 0.85;
        } else if (vStyle < 1.5) {
          // Scattergun chunky slug
          halfH = step(0.18, headX) * (0.9 - headX * 0.25);
        } else if (vStyle < 2.5) {
          // Solarian Lance long needle spear
          halfH = headX < 0.7 ? 0.25 + headX * 0.72 : max(0.0, (1.0 - headX) * 3.1);
        } else {
          // Enemy hex orb / talon dart
          halfH = max(0.0, sin(clamp(headX, 0.0, 1.0) * 3.14159) * 0.92);
        }

        if (distY > halfH || vColorAlpha.a < 0.04) discard;
        float core = step(distY, halfH * 0.42) * step(0.45, headX);
        float rim = step(distY, halfH * 0.76);
        vec3 baseCol = vColorAlpha.rgb;
        vec3 finalCol = core > 0.5 ? vec3(1.0, 0.99, 0.92) : rim > 0.5 ? baseCol : baseCol * 0.45;
        gl_FragColor = vec4(finalCol, vColorAlpha.a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Screen-facing discs that share one pixel grid fixed to the world, so overlapping
 * stamps join cleanly and the pixels don't crawl when the camera moves.
 */
export function createPixelBlobMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec4 aDisc;
      attribute vec4 aTint;
      varying vec2 vGrid;
      varying vec2 vCentre;
      varying float vRadius;
      varying vec4 vTint;
      const float PX = 0.8;

      void main() {
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 corner = aDisc.xyz + (right * position.x + up * position.y) * 2.0 * (aDisc.w + PX);
        vGrid = vec2(dot(corner, right), dot(corner, up)) / PX;
        vCentre = vec2(dot(aDisc.xyz, right), dot(aDisc.xyz, up)) / PX;
        vRadius = aDisc.w / PX;
        vTint = aTint;
        gl_Position = projectionMatrix * viewMatrix * vec4(corner, 1.0);
        // A dab is round, so its front is nearer than its middle. This decides whether a character hides it.
        vec3 back = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
        vec4 front = projectionMatrix * viewMatrix * vec4(corner + back * min(aDisc.w, 4.0), 1.0);
        gl_Position.z = front.z / front.w * gl_Position.w;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vGrid;
      varying vec2 vCentre;
      varying float vRadius;
      varying vec4 vTint;
      ${PIXEL_VFX_GLSL}

      void main() {
        vec2 cell = floor(vGrid);
        if (distance(cell + 0.5, vCentre) > vRadius) discard;
        if (vTint.a < 0.99 && vTint.a < bayer4(cell)) discard;
        gl_FragColor = vec4(vTint.rgb, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}
