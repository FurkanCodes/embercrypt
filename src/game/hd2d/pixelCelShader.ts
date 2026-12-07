import * as THREE from 'three';
import { PALETTE } from '../palette';

export type PixelSurfaceKind = 'plate' | 'cloth' | 'bone' | 'leather' | 'slime' | 'demon' | 'wood';

export interface CelActorUniforms {
  uFlashColor: { value: THREE.Color };
  uFlashMix: { value: number };
  uOutlineOpacity: { value: number };
  /** The alpha its solid parts are drawn with: 1, or HERO_ALPHA. */
  uSolidAlpha: { value: number };
}

/** Marks a hero's pixels in the actors' picture, so PixelActorPass can draw them over the effects. */
export const HERO_ALPHA = 3;

/** Global pixel-grid size synced with PixelActorPass so Bayer dithering locks to actor texels. */
export const SHARED_CEL_PIXEL_SCALE = { value: 3.0 };

export function createCelActorUniforms(): CelActorUniforms {
  return {
    uFlashColor: { value: new THREE.Color(0xffffff) },
    uFlashMix: { value: 0 },
    uOutlineOpacity: { value: 1 },
    uSolidAlpha: { value: 1 },
  };
}

const SURFACE_TEX_CACHE = new Map<PixelSurfaceKind, THREE.CanvasTexture>();

function makeNoiseHash(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * Generates crisp 16x16 / 32x32 NearestFilter neutral grayscale pixel-art surface detail maps.
 * Multiplied directly against each mesh's `baseColor` so every armor plate, cloak fold, bone,
 * slime bubble, and leather coat shows hand-pixelated texture rather than flat plastic polygons.
 */
export function getPixelSurfaceTexture(kind: PixelSurfaceKind): THREE.CanvasTexture {
  const cached = SURFACE_TEX_CACHE.get(kind);
  if (cached) return cached;

  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h = makeNoiseHash(x, y, kind.length * 17);
      let v = 228; // neutral mid-bright base (~0.89) so colors stay rich and vivid

      if (kind === 'plate') {
        // Horizontal plate seam + top highlight bevel + corner rivets
        const seam = y === 7 || y === 15;
        const bevel = y === 0 || y === 8;
        const rivet = (x === 2 || x === 13) && (y === 2 || y === 5 || y === 10 || y === 13);
        if (seam) v = 135;
        else if (rivet) v = 255;
        else if (bevel) v = 250;
        else v = 212 + ((h > 0.72 ? 22 : h < 0.22 ? -18 : 0));
      } else if (kind === 'cloth') {
        // Vertical woven cloak folds + subtle diagonal pixel weave + darker hem border
        const fold = Math.sin((x / size) * Math.PI * 4) * 20;
        const weave = ((x + y) & 1) === 0 ? 8 : -8;
        const hem = y >= 14 ? -45 : 0;
        v = Math.round(224 + fold + weave + hem + (h - 0.5) * 14);
      } else if (kind === 'bone') {
        // Aged ivory grain + tiny marrow pores
        const grain = ((x % 4 === 0) ? -14 : 6);
        const pore = h > 0.9 ? -38 : 0;
        v = Math.round(234 + grain + pore);
      } else if (kind === 'leather') {
        // Warm weathered grain + stitched border edge
        const stitch = (x === 1 || x === 14) && (y % 3 === 0);
        v = stitch ? 248 : Math.round(216 + (h - 0.5) * 34);
      } else if (kind === 'slime') {
        // Translucent gel specular droplets & darker cellular ring patches
        const bubble =
          ((x - 4) ** 2 + (y - 4) ** 2 <= 3) || ((x - 11) ** 2 + (y - 10) ** 2 <= 2);
        const glint = (x === 3 && y === 3) || (x === 11 && y === 9);
        if (glint) v = 255;
        else if (bubble) v = 246;
        else v = Math.round(210 + (h > 0.75 ? 18 : h < 0.25 ? -22 : 0));
      } else if (kind === 'demon') {
        // Overlapping dark scales / rocky armor pattern
        const rowOffset = (y >> 2) & 1 ? 2 : 0;
        const scaleEdge = (y % 4 === 3) || ((x + rowOffset) % 4 === 0 && y % 4 >= 2);
        v = scaleEdge ? 148 : Math.round(224 + (h - 0.5) * 24);
      } else if (kind === 'wood') {
        // Vertical wood grain + iron collar band near ends
        const band = y === 1 || y === 14;
        const plank = x % 4 === 0 ? -24 : (x % 4 === 1 ? 14 : 0);
        v = band ? 150 : Math.round(224 + plank + (h - 0.5) * 16);
      }

      const clamped = Math.max(85, Math.min(255, v));
      const idx = (y * size + x) * 4;
      data[idx] = clamped;
      data[idx + 1] = clamped;
      data[idx + 2] = clamped;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  SURFACE_TEX_CACHE.set(kind, tex);
  return tex;
}

/**
 * Computes averaged vertex normals per unique spatial position (`aOutlineNormal`)
 * so BackSide inverted-hull ink outlines never crack open on sharp box/weapon corners
 * when fallback outlines are used outside the composer pass.
 */
export function prepareCelGeometry<T extends THREE.BufferGeometry>(geo: T): T {
  const pos = geo.getAttribute('position');
  if (!pos) return geo;
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const norm = geo.getAttribute('normal');

  const accum = new Map<string, THREE.Vector3>();
  const keys: string[] = new Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
    keys[i] = key;
    let sum = accum.get(key);
    if (!sum) {
      sum = new THREE.Vector3();
      accum.set(key, sum);
    }
    sum.x += norm.getX(i);
    sum.y += norm.getY(i);
    sum.z += norm.getZ(i);
  }

  const outArr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const sum = accum.get(keys[i])!;
    const len = Math.max(1e-5, sum.length());
    outArr[i * 3] = sum.x / len;
    outArr[i * 3 + 1] = sum.y / len;
    outArr[i * 3 + 2] = sum.z / len;
  }
  geo.setAttribute('aOutlineNormal', new THREE.BufferAttribute(outArr, 3));
  return geo;
}

export interface PixelCelMatOptions {
  color: string | number;
  surface?: PixelSurfaceKind;
  emissive?: string | number;
  emissiveIntensity?: number;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  transparent?: boolean;
  depthWrite?: boolean;
  doubleSided?: boolean;
}

/** Stepped 4-band Dead-Cells cel + ordered Bayer 4x4 pixel dithering + nearest-filtered pixel surface texture. */
export function createPixelCelMaterial(
  opts: PixelCelMatOptions,
  uniforms: CelActorUniforms
): THREE.MeshStandardMaterial {
  const isTransparent = opts.transparent ?? (opts.opacity !== undefined && opts.opacity < 0.99);
  const surfaceKind: PixelSurfaceKind =
    opts.surface ??
    (opts.transparent ? 'slime' : (opts.metalness ?? 0.14) >= 0.35 ? 'plate' : 'cloth');
  const map = getPixelSurfaceTexture(surfaceKind);

  const mat = new THREE.MeshStandardMaterial({
    color: opts.color,
    map,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? (opts.emissive !== undefined ? 1.15 : 0),
    roughness: opts.roughness ?? 0.72,
    metalness: opts.metalness ?? 0.14,
    opacity: opts.opacity ?? 1,
    transparent: isTransparent,
    depthWrite: opts.depthWrite ?? !isTransparent,
    side: opts.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    forceSinglePass: true,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFlashColor = uniforms.uFlashColor;
    shader.uniforms.uFlashMix = uniforms.uFlashMix;
    shader.uniforms.uSolidAlpha = uniforms.uSolidAlpha;
    addCelShading(shader, 'uniform vec3 uFlashColor;\nuniform float uFlashMix;\nuniform float uSolidAlpha;', 'uFlashColor * 1.25, uFlashMix');
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n#ifdef OPAQUE\ngl_FragColor.a = uSolidAlpha;\n#endif');
  };
  mat.customProgramCacheKey = () => 'embercrypt-pixel-cel-v3';
  return mat;
}

/** The same look for an InstancedMesh: colour and flash come from each instance. */
export function createCrowdMaterial(source: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const mat = source.clone();
  mat.color.setHex(0xffffff);
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFlash;\nvarying vec4 vFlash;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlash = aFlash;');
    addCelShading(shader, 'varying vec4 vFlash;', 'vFlash.rgb * 1.25, vFlash.a');
  };
  mat.customProgramCacheKey = () => 'embercrypt-pixel-cel-crowd';
  return mat;
}

function addCelShading(shader: THREE.WebGLProgramParametersWithUniforms, flashInput: string, flashMix: string): void {
  shader.uniforms.uCelPixelScale = SHARED_CEL_PIXEL_SCALE;
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
${flashInput}
uniform float uCelPixelScale;

float celBayer4(vec2 px) {
  int ix = int(mod(px.x, 4.0));
  int iy = int(mod(px.y, 4.0));
  int idx = iy * 4 + ix;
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
}`
    )
    .replace(
      '#include <opaque_fragment>',
      `// Pixel-locked Bayer 4x4 ordered dithering across stepped incident light bands
float albedoLum = max(0.02, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
float celLum = dot(totalDiffuse, vec3(0.299, 0.587, 0.114));
float lightRatio = clamp(celLum / albedoLum, 0.0, 1.8);
vec2 pxCoord = floor(gl_FragCoord.xy);
float dither = (celBayer4(pxCoord) - 0.5) * 0.24;
float ditheredLight = lightRatio + dither;
float steppedLight =
  ditheredLight > 1.06 ? 1.18 :
  ditheredLight > 0.68 ? 0.92 :
  ditheredLight > 0.36 ? 0.64 : 0.40;
vec3 tintShadow = ditheredLight < 0.44
  ? mix(vec3(1.0), vec3(0.68, 0.62, 1.16), 0.58)
  : vec3(1.0);
vec3 steppedDiffuse = diffuseColor.rgb * steppedLight * tintShadow;
float rimDot = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
float rimStep = step(0.72, rimDot + dither * 0.35) * 0.24;
float specStep = step(0.26, dot(totalSpecular, vec3(0.333)) + dither * 0.2) * 0.28;
outgoingLight = steppedDiffuse + diffuseColor.rgb * (rimStep + specStep) + totalEmissiveRadiance;
outgoingLight = mix(outgoingLight, ${flashMix});
#include <opaque_fragment>`
    );
}

/** Fallback inverted-hull `#090710` ink silhouette when EffectComposer PixelActorPass is unavailable. */
export function createInkOutlineMaterial(
  thickness: number,
  uniforms: CelActorUniforms,
  transparent = false
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInkColor: { value: new THREE.Color(PALETTE.OUTLINE) },
      uThickness: { value: thickness },
      uOpacity: uniforms.uOutlineOpacity,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOutlineNormal;
      uniform float uThickness;
      void main() {
        vec3 n = length(aOutlineNormal) > 0.01 ? normalize(aOutlineNormal) : normalize(normal);
        vec3 displaced = position + n * uThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      uniform float uOpacity;
      void main() {
        if (uOpacity < 0.04) discard;
        gl_FragColor = vec4(uInkColor, uOpacity);
      }
    `,
    side: THREE.BackSide,
    transparent,
    depthWrite: !transparent,
  });
}

export interface CelMeshBuildOpts extends PixelCelMatOptions {
  outlineThickness?: number;
  noOutline?: boolean;
  castShadow?: boolean;
  renderOrder?: number;
}

export interface CelMeshBundle {
  mesh: THREE.Mesh;
  outline: THREE.Mesh | null;
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseOpacity: number;
}

/** Builds a pixel-textured cel-shaded mesh with an optional fallback inverted-hull outline. */
export function buildCelMesh(
  geo: THREE.BufferGeometry,
  opts: CelMeshBuildOpts,
  uniforms: CelActorUniforms,
  outlineMat: THREE.ShaderMaterial,
  registry: CelMeshBundle[]
): THREE.Mesh {
  const mat = createPixelCelMaterial(opts, uniforms);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = opts.castShadow ?? !(opts.transparent ?? false);
  mesh.receiveShadow = true;
  if (opts.renderOrder !== undefined) mesh.renderOrder = opts.renderOrder;

  let outline: THREE.Mesh | null = null;
  if (!opts.noOutline && !opts.doubleSided) {
    outline = new THREE.Mesh(geo, outlineMat);
    outline.castShadow = false;
    outline.receiveShadow = false;
    if (opts.renderOrder !== undefined) outline.renderOrder = opts.renderOrder;
    mesh.add(outline);
  }

  registry.push({
    mesh,
    outline,
    mat,
    baseColor: new THREE.Color(opts.color),
    baseOpacity: opts.opacity ?? 1,
  });
  return mesh;
}
