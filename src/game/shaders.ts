import { Filter, GlProgram, Texture, UniformGroup } from 'pixi.js';

export const MAX_SHADER_LIGHTS = 8;
export const MAX_SHADER_SHOCKWAVES = 4;

const EMBER_VERT = `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vViewUV;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

void main(void) {
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    gl_Position = vec4(position, 0.0, 1.0);
    vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
    vViewUV = aPosition;
}
`;

const EMBER_FRAG = `
precision highp float;

in vec2 vTextureCoord;
in vec2 vViewUV;

out vec4 finalColor;

uniform sampler2D uTexture;
uniform sampler2D uNormalTex;
uniform sampler2D uLightTex;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uInputClamp;

uniform vec4 uCamUV;
uniform float uTime;
uniform float uAspect;
uniform float uOverdrive;
uniform float uHurt;
uniform float uBurnout;
uniform vec4 uLightPosRad[8];
uniform vec4 uLightColor[8];
uniform vec4 uShockwaves[4];

vec2 viewToTex(vec2 viewUv) {
    vec2 uvScale = uOutputFrame.zw * uInputSize.zw;
    return clamp(viewUv * uvScale, uInputClamp.xy, uInputClamp.zw);
}

void main(void) {
    vec2 viewUV = clamp(vViewUV, 0.0, 1.0);
    vec2 distortUV = viewUV;
    float waveChroma = 0.0;

    // 1. Radial shockwave refraction ripples
    for (int i = 0; i < 4; i++) {
        vec4 sw = uShockwaves[i];
        if (sw.w > 0.001) {
            vec2 diff = viewUV - sw.xy;
            vec2 aspectDiff = vec2(diff.x * uAspect, diff.y);
            float dist = length(aspectDiff);
            float ringDist = dist - sw.z;
            float ringMask = exp(-(ringDist * ringDist) * 260.0);
            vec2 dir = dist > 0.0001 ? normalize(diff) : vec2(0.0);
            float offset = ringMask * sw.w;
            distortUV -= dir * offset;
            waveChroma += ringMask * sw.w * 0.45;
        }
    }

    // 2. Heat-haze shimmer during Overdrive / hot zones
    if (uOverdrive > 0.02) {
        float hazeMask = smoothstep(0.35, 1.0, viewUV.y) * 0.45 + 0.55;
        float shimmer = sin(viewUV.y * 55.0 - uTime * 11.0) * 0.0018 * uOverdrive * hazeMask;
        distortUV.x += shimmer;
    }

    vec2 texUV = viewToTex(distortUV);
    vec4 baseSample = texture(uTexture, texUV);

    // Subtle chromatic aberration on shockwave crest
    if (waveChroma > 0.0005) {
        float rCh = texture(uTexture, viewToTex(distortUV + vec2(waveChroma, 0.0))).r;
        float bCh = texture(uTexture, viewToTex(distortUV - vec2(waveChroma, 0.0))).b;
        baseSample.r = mix(baseSample.r, rCh, 0.75);
        baseSample.b = mix(baseSample.b, bCh, 0.75);
    }

    vec3 albedo = baseSample.a > 0.001 ? baseSample.rgb / baseSample.a : vec3(0.0);

    // 3. Per-pixel tangent normal-mapped torchlight + raycasted shadow map
    vec2 worldUV = clamp(distortUV * uCamUV.zw + uCamUV.xy, 0.0, 1.0);
    vec3 normSample = texture(uNormalTex, worldUV).rgb;
    vec3 N = normalize(normSample * 2.0 - 1.0);

    vec3 rayLight = texture(uLightTex, clamp(distortUV, 0.0, 1.0)).rgb;

    vec3 normalBoost = vec3(0.0);
    for (int i = 0; i < 8; i++) {
        vec4 lp = uLightPosRad[i];
        if (lp.z > 0.001 && lp.w > 0.001) {
            vec2 delta = (lp.xy - distortUV) * vec2(uAspect, 1.0);
            float dist = length(delta);
            if (dist < lp.z) {
                float atten = 1.0 - smoothstep(0.0, lp.z, dist);
                atten = atten * atten;
                vec3 L = normalize(vec3(delta.x, delta.y, 0.16));
                float ndotl = max(dot(N, L), 0.14);
                normalBoost += uLightColor[i].rgb * (atten * ndotl * lp.w * 0.58);
            }
        }
    }

    // Raycast map sets visibility behind pillars; normalBoost sculpts lit stone faces
    vec3 litColor = albedo * (rayLight + normalBoost * clamp(dot(rayLight, vec3(0.35)), 0.18, 1.15));

    // Preserve self-luminous flame & rune cores slightly through dusk shadows
    float albedoLum = dot(albedo, vec3(0.299, 0.587, 0.114));
    litColor = mix(litColor, albedo, smoothstep(0.68, 0.96, albedoLum) * 0.52);

    // 4. Lightweight 8-tap soft GPU bloom around glowing flames and explosions
    vec2 bloomStep = (uOutputFrame.zw * uInputSize.zw) * 0.0045;
    vec3 bloomSum = vec3(0.0);
    bloomSum += max(vec3(0.0), texture(uTexture, clamp(texUV + vec2(bloomStep.x, 0.0), uInputClamp.xy, uInputClamp.zw)).rgb - vec3(0.58));
    bloomSum += max(vec3(0.0), texture(uTexture, clamp(texUV - vec2(bloomStep.x, 0.0), uInputClamp.xy, uInputClamp.zw)).rgb - vec3(0.58));
    bloomSum += max(vec3(0.0), texture(uTexture, clamp(texUV + vec2(0.0, bloomStep.y), uInputClamp.xy, uInputClamp.zw)).rgb - vec3(0.58));
    bloomSum += max(vec3(0.0), texture(uTexture, clamp(texUV - vec2(0.0, bloomStep.y), uInputClamp.xy, uInputClamp.zw)).rgb - vec3(0.58));
    bloomSum += max(vec3(0.0), texture(uTexture, clamp(texUV + bloomStep * 0.75, uInputClamp.xy, uInputClamp.zw)).rgb - vec3(0.58));
    bloomSum += max(vec3(0.0), texture(uTexture, clamp(texUV - bloomStep * 0.75, uInputClamp.xy, uInputClamp.zw)).rgb - vec3(0.58));
    bloomSum += max(vec3(0.0), texture(uTexture, clamp(texUV + vec2(bloomStep.x, -bloomStep.y) * 0.75, uInputClamp.xy, uInputClamp.zw)).rgb - vec3(0.58));
    bloomSum += max(vec3(0.0), texture(uTexture, clamp(texUV + vec2(-bloomStep.x, bloomStep.y) * 0.75, uInputClamp.xy, uInputClamp.zw)).rgb - vec3(0.58));
    litColor += bloomSum * 0.18;

    // 5. Atmospheric vignette + Hero Overdrive / Hurt / Burnout edge tinting
    float edgeDist = distance(viewUV, vec2(0.5));
    float vig = 1.0 - smoothstep(0.42, 0.85, edgeDist) * 0.34;
    litColor *= vig;

    float edgeRim = smoothstep(0.32, 0.78, edgeDist);
    if (uOverdrive > 0.01) {
        litColor += vec3(0.95, 0.42, 0.08) * (edgeRim * uOverdrive * 0.24 * (0.8 + 0.2 * sin(uTime * 10.0)));
    }
    if (uHurt > 0.01) {
        litColor = mix(litColor, vec3(0.92, 0.14, 0.24), edgeRim * uHurt * 0.55);
    }
    if (uBurnout > 0.01) {
        litColor = mix(litColor, vec3(0.38, 0.52, 0.72), edgeRim * uBurnout * 0.35);
    }

    finalColor = vec4(litColor * baseSample.a, baseSample.a);
}
`;

export interface EmberPostFilterBundle {
  filter: Filter;
  uniforms: UniformGroup;
  lightPosRad: Float32Array;
  lightColor: Float32Array;
  shockwaves: Float32Array;
  setNormalTexture: (tex: Texture) => void;
  setLightTexture: (tex: Texture) => void;
}

export function createEmberPostFilter(
  initialNormalTex: Texture,
  initialLightTex: Texture
): EmberPostFilterBundle {
  const lightPosRad = new Float32Array(MAX_SHADER_LIGHTS * 4);
  const lightColor = new Float32Array(MAX_SHADER_LIGHTS * 4);
  const shockwaves = new Float32Array(MAX_SHADER_SHOCKWAVES * 4);

  const emberUniforms = new UniformGroup({
    uCamUV: { value: new Float32Array([0, 0, 1, 1]), type: 'vec4<f32>' },
    uTime: { value: 0, type: 'f32' },
    uAspect: { value: 480 / 272, type: 'f32' },
    uOverdrive: { value: 0, type: 'f32' },
    uHurt: { value: 0, type: 'f32' },
    uBurnout: { value: 0, type: 'f32' },
    uLightPosRad: { value: lightPosRad, type: 'vec4<f32>', size: MAX_SHADER_LIGHTS },
    uLightColor: { value: lightColor, type: 'vec4<f32>', size: MAX_SHADER_LIGHTS },
    uShockwaves: { value: shockwaves, type: 'vec4<f32>', size: MAX_SHADER_SHOCKWAVES },
  });

  const glProgram = GlProgram.from({
    vertex: EMBER_VERT,
    fragment: EMBER_FRAG,
    name: 'ember-hd2d-post-filter',
  });

  const filter = new Filter({
    glProgram,
    resources: {
      emberUniforms,
      uNormalTex: initialNormalTex.source,
      uNormalSampler: initialNormalTex.source.style,
      uLightTex: initialLightTex.source,
      uLightSampler: initialLightTex.source.style,
    },
  });

  return {
    filter,
    uniforms: emberUniforms,
    lightPosRad,
    lightColor,
    shockwaves,
    setNormalTexture: (tex: Texture) => {
      filter.resources.uNormalTex = tex.source;
      filter.resources.uNormalSampler = tex.source.style;
    },
    setLightTexture: (tex: Texture) => {
      filter.resources.uLightTex = tex.source;
      filter.resources.uLightSampler = tex.source.style;
    },
  };
}
