import rawVfx from '../data/vfx.json';
import { Element, ELEMENT_SUFFIX, ELEMENTS, elementColors } from '../elements';
import { BLUE_FIRE } from '../palette';
import { OrbFlight } from '../orbFlight';
import { TideFlight, tideStages } from '../tideFlight';
import { UnlitFxPool } from './billboardPool';
import { collectEmberShape, EmberShape } from './emberShapes';
import { EMPOWERED_COLORS, EmberColors, FirePainter } from './emberStamps';
import { drawOrbs } from './orbRibbons';
import { drawTide } from './tideRender';
import { ThreeTextureCache } from './textures';
import { ShaderVfxPool } from './vfxPool';

export type VfxShaderKind =
  | 'vortex'
  | 'sigil'
  | 'spire'
  | 'beam'
  | 'bolt'
  | 'streak'
  | 'slashArc'
  | 'shockwaveRing'
  | 'groundScorch';

export type VfxEase = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';

export interface VfxShaderLayer {
  kind: 'shader';
  shader: VfxShaderKind;
  enabled?: boolean;
  delay?: number;
  duration: number;
  offsetForward?: number;
  offsetY?: number;
  radiusStart?: number;
  radiusEnd?: number;
  width?: number;
  height?: number;
  rotSpeed?: number;
  arcSpan?: number;
  colorOuter: string;
  colorCore?: string;
  alpha?: number;
  ease?: VfxEase;
}

export interface VfxParticleLayer {
  kind: 'particles';
  enabled?: boolean;
  count: number;
  delay?: number;
  duration: number;
  offsetForward?: number;
  liftY?: number;
  speedMin: number;
  speedMax: number;
  spreadAngle: number;
  sizeStart: number;
  sizeEnd: number;
  gravity?: number;
  colorStart: string;
  colorEnd?: string;
  additive?: boolean;
}

export interface VfxLightLayer {
  kind: 'light';
  enabled?: boolean;
  delay?: number;
  duration: number;
  color: string;
  intensity: number;
  distance: number;
  offsetY?: number;
}

export interface VfxShakeLayer {
  kind: 'shake';
  enabled?: boolean;
  delay?: number;
  intensity: number;
  duration: number;
}

export interface VfxSpriteSheetLayer {
  kind: 'spriteSheet';
  sheet: string;
  enabled?: boolean;
  delay?: number;
  duration: number;
  offsetForward?: number;
  offsetY?: number;
  size: number;
  orientation?: 'upright' | 'floor';
  alpha?: number;
  tint?: string;
}

/** Orbs that curve from the caster to a target. `impact` is the recipe played where each one lands. */
export interface VfxOrbLayer extends OrbFlight, EmberColors {
  kind: 'orbs';
  enabled?: boolean;
  delay?: number;
  impact?: string;
}

/** A wave that rolls to the target, then gathers and slams down. `impact` plays at the slam. */
export interface VfxTideLayer extends TideFlight, EmberColors {
  kind: 'tide';
  enabled?: boolean;
  delay?: number;
  impact?: string;
}

/** One of the painted shapes in `emberShapes.ts`. */
export interface VfxEmberLayer extends EmberShape {
  kind: 'ember';
  enabled?: boolean;
  delay?: number;
  offsetForward?: number;
  /** Keeps facing the camera instead of turning with the cast. */
  upright?: boolean;
}

export type VfxLayer =
  | VfxEmberLayer
  | VfxTideLayer
  | VfxOrbLayer
  | VfxShaderLayer
  | VfxParticleLayer
  | VfxLightLayer
  | VfxShakeLayer
  | VfxSpriteSheetLayer;

export interface VfxRecipe {
  duration: number;
  loop?: boolean;
  /** The looping effect that flies in before this one lands. The VFX Forge plays the two together. */
  arrives?: string;
  layers: VfxLayer[];
}

export interface VfxLibrary {
  version: number;
  recipes: Record<string, VfxRecipe>;
}

export interface VfxDynamicLight {
  x: number;
  y: number;
  z: number;
  color: string;
  intensity: number;
  distance: number;
}

let currentVfxLib: VfxLibrary = rawVfx as VfxLibrary;
const vfxListeners = new Set<() => void>();

export function getVfxLibrary(): VfxLibrary {
  return currentVfxLib;
}

export function setVfxLibrary(lib: VfxLibrary): void {
  currentVfxLib = lib;
  variants.clear();
  for (const fn of vfxListeners) fn();
}

export function subscribeVfx(fn: () => void): () => void {
  vfxListeners.add(fn);
  return () => vfxListeners.delete(fn);
}

const variants = new Map<string, VfxRecipe>();

/** The same effect in other colours. Smoke stays as it is. */
export function recolorRecipe(recipe: VfxRecipe, colors: EmberColors): VfxRecipe {
  const { colorEdge, colorOuter, colorCore, colorHot } = colors;
  return {
    ...recipe,
    layers: recipe.layers.map((layer): VfxLayer => {
      if (layer.kind === 'ember') return layer.shape === 'smoke' ? layer : { ...layer, colorEdge, colorOuter, colorCore, colorHot };
      if (layer.kind === 'orbs' || layer.kind === 'tide') return { ...layer, colorEdge, colorOuter, colorCore, colorHot };
      if (layer.kind === 'shader') return { ...layer, colorOuter, colorCore };
      if (layer.kind === 'light') return { ...layer, color: colorOuter };
      if (layer.kind === 'particles' && layer.additive !== false) return { ...layer, colorStart: colorCore, colorEnd: colorEdge };
      return layer;
    }),
  };
}

/** Effects in these shapes are long and thin, so crystals or arcs around a middle would look lost. */
const TRAVELLING = new Set(['fireball', 'stream', 'serpent', 'chain', 'rock', 'phoenix']);

/** Recolours an effect, and gives ice its crystals and lightning its jagged arcs. */
function inElement(recipe: VfxRecipe, element: Element, empowered: boolean): VfxRecipe {
  const colors = elementColors(element, empowered);
  const out = recolorRecipe(recipe, colors);
  const embers = recipe.layers.filter((l): l is VfxEmberLayer => l.kind === 'ember');
  if (element === 'fire' || embers.length === 0 || embers.some((l) => TRAVELLING.has(l.shape))) return out;
  const radius = Math.max(...embers.map((l) => l.radius));
  const held = recipe.loop || embers.every((l) => l.hold !== undefined);
  const duration = held ? 0.9 : Math.min(0.7, recipe.duration);
  const accent: VfxEmberLayer =
    element === 'ice'
      ? { kind: 'ember', shape: 'spikes', duration, radius: radius * 0.8, height: 6 + radius * 0.18, count: 3 + Math.round(radius / 12), size: 1.4 + radius / 60, ...colors }
      : { kind: 'ember', shape: 'arcs', duration, radius: radius * (empowered ? 1.1 : 0.9), height: 10, count: empowered ? 7 : 5, size: 1 + radius / 90, ...colors };
  // What stands for a while keeps its crystals and bolts coming.
  if (held) accent.repeat = true;
  // An aura is on all the time, so it gets only a little.
  if (embers.some((l) => l.shape === 'aura')) Object.assign(accent, { duration: 1.6, height: element === 'ice' ? 5 : 6, count: 3, size: 1.1 });
  return { ...out, layers: [...out.layers, accent] };
}

/** An effect by name, which may end in an element's mark and then Overdrive's. */
export function getVfxRecipe(id: string): VfxRecipe | undefined {
  const empowered = id.endsWith(BLUE_FIRE);
  const rest = empowered ? id.slice(0, -BLUE_FIRE.length) : id;
  const element = ELEMENTS.find((e) => rest.endsWith(ELEMENT_SUFFIX[e]));
  if (!empowered && !element) return currentVfxLib.recipes[id];
  const plain = currentVfxLib.recipes[element ? rest.slice(0, -1) : rest];
  if (plain && !variants.has(id)) variants.set(id, element ? inElement(plain, element, empowered) : recolorRecipe(plain, EMPOWERED_COLORS));
  return variants.get(id);
}

/** The flight the mage's orbs use in play. */
export function getOrbLayer(): VfxOrbLayer | undefined {
  return getVfxRecipe('ember_orbs')?.layers.find((l): l is VfxOrbLayer => l.kind === 'orbs');
}

/** The shape and timing the mage's Cinder Tide uses in play. */
export function getTideLayer(): VfxTideLayer | undefined {
  return getVfxRecipe('cinder_tide')?.layers.find((l): l is VfxTideLayer => l.kind === 'tide');
}

function easeVal(ease: VfxEase | undefined, x: number): number {
  const t = Math.max(0, Math.min(1, x));
  if (ease === 'easeIn') return t * t;
  if (ease === 'easeOut') return 1 - (1 - t) * (1 - t);
  if (ease === 'easeInOut') return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  return t;
}

function detHash(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

const HEX_INT_CACHE = new Map<string, number>();

function hexToInt(hex: string): number {
  let cached = HEX_INT_CACHE.get(hex);
  if (cached !== undefined) return cached;
  cached = parseInt(hex.replace('#', ''), 16) || 0xffffff;
  HEX_INT_CACHE.set(hex, cached);
  return cached;
}

function lerpHex(hexA: string, hexB: string, t: number): number {
  const a = hexToInt(hexA);
  const b = hexToInt(hexB);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

export function renderRecipeAtTime(
  recipe: VfxRecipe,
  elapsed: number,
  x: number,
  z: number,
  angle: number,
  scale: number,
  vfxPool: ShaderVfxPool,
  fxPool: UnlitFxPool,
  texCache: ThreeTextureCache,
  onLight?: (light: VfxDynamicLight) => void,
  targetDist = 120
): void {
  const tRecipe = recipe.loop
    ? ((elapsed % Math.max(0.05, recipe.duration)) + recipe.duration) % recipe.duration
    : elapsed;
  if (tRecipe < 0 || tRecipe > recipe.duration) return;

  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const painter = new FirePainter();

  for (let li = 0; li < recipe.layers.length; li++) {
    const layer = recipe.layers[li];
    if (layer.enabled === false) continue;

    const delay = layer.delay ?? 0;
    const localT = tRecipe - delay;
    if (localT < 0) continue;

    if (layer.kind === 'shader') {
      if (localT > layer.duration) continue;
      const p = Math.max(0, Math.min(1, localT / Math.max(0.01, layer.duration)));
      const ep = easeVal(layer.ease, p);
      const fwd = (layer.offsetForward ?? 0) * scale;
      const px = x + cos * fwd;
      const pz = z + sin * fwd;
      const py = layer.offsetY ?? 1.2;
      const r0 = layer.radiusStart ?? 14;
      const r1 = layer.radiusEnd ?? r0;
      const rad = (r0 + (r1 - r0) * ep) * scale;
      const baseAlpha = (layer.alpha ?? 1) * (1 - p * 0.25);
      const fadeAlpha = p > 0.7 ? baseAlpha * ((1 - p) / 0.3) : baseAlpha;
      const core = layer.colorCore ?? '#ffffff';

      switch (layer.shader) {
        case 'vortex':
          vfxPool.spawnVortex(px, py, pz, rad, p, layer.colorOuter, core, layer.alpha ?? 0.95, tRecipe);
          break;
        case 'sigil':
          vfxPool.spawnSigil(px, pz, rad, layer.colorOuter, fadeAlpha, tRecipe * (1 + (layer.rotSpeed ?? 0)));
          break;
        case 'spire':
          vfxPool.spawnVerticalSpire(
            px,
            pz,
            (layer.height ?? 50) * scale * (0.7 + 0.3 * Math.sin(p * Math.PI)),
            (layer.width ?? 20) * scale,
            layer.colorOuter,
            core,
            fadeAlpha,
            tRecipe
          );
          break;
        case 'beam':
          vfxPool.spawnFloorBeam(
            px,
            pz,
            angle,
            (layer.radiusEnd ?? 160) * scale,
            (layer.width ?? 22) * scale,
            layer.colorOuter,
            core,
            fadeAlpha,
            tRecipe
          );
          break;
        case 'bolt':
          vfxPool.spawnSkyBolt(px, pz, (layer.height ?? 120) * scale, layer.colorOuter, fadeAlpha, tRecipe, li + 1);
          break;
        case 'streak':
          vfxPool.spawnStreak(
            px,
            py,
            pz,
            (layer.radiusEnd ?? 24) * scale,
            (layer.width ?? 8) * scale,
            angle,
            layer.colorOuter,
            fadeAlpha
          );
          break;
        case 'slashArc':
          vfxPool.spawnSlashArc(
            px,
            py,
            pz,
            rad,
            angle,
            p,
            layer.colorOuter,
            core,
            layer.alpha ?? 0.95,
            layer.arcSpan ?? 1.8
          );
          break;
        case 'shockwaveRing':
          vfxPool.spawnShockwaveRing(
            px,
            py,
            pz,
            rad,
            p,
            layer.colorOuter,
            core,
            layer.alpha ?? 0.9,
            tRecipe
          );
          break;
        case 'groundScorch':
          vfxPool.spawnGroundScorch(px, pz, rad, p, layer.colorOuter, core, layer.alpha ?? 0.9, tRecipe);
          break;
      }
    } else if (layer.kind === 'particles') {
      if (localT > layer.duration) continue;
      // 15fps stepped motion & cel-shaded alpha for authentic pixel-art cadence
      const qLocalT = Math.floor(localT * 15) / 15;
      const p = Math.min(1, qLocalT / Math.max(0.01, layer.duration));
      const fwd = (layer.offsetForward ?? 0) * scale;
      const ox = x + cos * fwd;
      const oz = z + sin * fwd;
      const count = Math.max(1, Math.min(64, Math.round(layer.count)));
      const isSpark = layer.additive !== false;
      const tex = isSpark ? texCache.pixelSparkTexture : texCache.pixelSmokeTexture;

      for (let pi = 0; pi < count; pi++) {
        const s0 = detHash((li + 1) * 97 + pi * 13);
        const s1 = detHash((li + 1) * 53 + pi * 29);
        const s2 = detHash((li + 1) * 19 + pi * 41);
        const ang = angle + (s0 - 0.5) * layer.spreadAngle;
        const speed = (layer.speedMin + (layer.speedMax - layer.speedMin) * s1) * scale;
        const dragDist = speed * qLocalT * Math.pow(0.75, qLocalT * 3.5);
        const px = ox + Math.cos(ang) * dragDist;
        const pz = oz + Math.sin(ang) * dragDist;
        const grav = layer.gravity ?? 0;
        const py = Math.max(
          0.3,
          (layer.liftY ?? 6) + (s2 - 0.25) * 8 * qLocalT - 0.5 * grav * qLocalT * qLocalT
        );
        const size = (layer.sizeStart + (layer.sizeEnd - layer.sizeStart) * p) * scale;
        const color = lerpHex(layer.colorStart, layer.colorEnd ?? layer.colorStart, p);
        const alpha = p < 0.72 ? (isSpark ? 0.96 : 0.92) : isSpark ? 0.55 : 0.5;
        if (alpha <= 0.02 || size <= 0.1) continue;

        const quadSize = size * (isSpark ? 1.8 : 2.8);
        fxPool.acquire({
          tex,
          x: px,
          y: py,
          z: pz,
          w: quadSize,
          h: quadSize,
          color,
          alpha,
          additive: isSpark,
          rotX: -0.45,
        });
      }
    } else if (layer.kind === 'spriteSheet') {
      if (localT > layer.duration) continue;
      const p = Math.max(0, Math.min(0.999, localT / Math.max(0.01, layer.duration)));
      const fwd = (layer.offsetForward ?? 0) * scale;
      const sx = x + cos * fwd;
      const sz = z + sin * fwd;
      const sy = (layer.offsetY ?? 14) * scale;
      vfxPool.spawnSpriteSheet(
        layer.sheet,
        sx,
        sy,
        sz,
        layer.size * scale,
        angle,
        p,
        layer.orientation ?? 'upright',
        layer.alpha ?? 1,
        layer.tint ?? '#ffffff'
      );
    } else if (layer.kind === 'ember') {
      const fwd = (layer.offsetForward ?? 0) * scale;
      // What stands or repeats runs on past the end of a looping recipe.
      const age = layer.hold !== undefined || layer.repeat ? elapsed - delay : localT;
      collectEmberShape(painter.stampsFor(layer), layer, x + cos * fwd, z + sin * fwd, age, layer.upright ? 0 : angle, scale);
    } else if (layer.kind === 'orbs') {
      const toX = x + cos * targetDist;
      const toZ = z + sin * targetDist;
      const impact = layer.impact ? getVfxRecipe(layer.impact) : undefined;
      const orbs = Array.from({ length: layer.count }, (_, index) => ({
        index,
        fromX: x,
        fromY: z,
        toX,
        toY: toZ,
        age: localT - index * layer.stagger,
      }));
      drawOrbs(vfxPool, layer, layer, orbs);
      if (!impact || impact === recipe) continue;
      for (const orb of orbs) {
        renderRecipeAtTime(impact, orb.age - layer.duration, toX, toZ, 0, scale, vfxPool, fxPool, texCache, onLight);
      }
    } else if (layer.kind === 'tide') {
      drawTide(vfxPool, layer, layer, { x, y: z, angle, dist: targetDist, age: localT });
      const impact = layer.impact ? getVfxRecipe(layer.impact) : undefined;
      if (!impact || impact === recipe) continue;
      const since = localT - tideStages(layer, targetDist).blast;
      const hitX = x + cos * targetDist;
      const hitZ = z + sin * targetDist;
      renderRecipeAtTime(impact, since, hitX, hitZ, 0, layer.blast / 62, vfxPool, fxPool, texCache, onLight);
    } else if (layer.kind === 'light' && onLight) {
      if (localT > layer.duration) continue;
      const p = localT / Math.max(0.01, layer.duration);
      const env = recipe.loop ? 1 : p < 0.2 ? p / 0.2 : Math.max(0, 1 - (p - 0.2) / 0.8);
      if (env > 0.02) {
        onLight({
          x,
          y: layer.offsetY ?? 14,
          z,
          color: layer.color,
          intensity: layer.intensity * env,
          distance: layer.distance * scale,
        });
      }
    }
  }
  painter.paint(vfxPool);
}

export interface ActiveVfxInstance {
  recipeId: string;
  x: number;
  z: number;
  angle: number;
  scale: number;
  age: number;
}

const LONG_SEC = 3;

export class VfxRecipePlayer {
  private readonly active: ActiveVfxInstance[] = [];

  public spawn(
    recipeId: string,
    x: number,
    z: number,
    opts?: { angle?: number; scale?: number }
  ): void {
    if (!getVfxRecipe(recipeId)) return;
    if (this.active.length > 96) {
      // The oldest short one goes: a long one, like a ring of spires, still stands for something in the game.
      const brief = this.active.findIndex((inst) => (getVfxRecipe(inst.recipeId)?.duration ?? 0) < LONG_SEC);
      this.active.splice(Math.max(0, brief), 1);
    }
    this.active.push({
      recipeId,
      x,
      z,
      angle: opts?.angle ?? 0,
      scale: opts?.scale ?? 1,
      age: 0,
    });
  }

  public update(dt: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const inst = this.active[i];
      inst.age += dt;
      const recipe = getVfxRecipe(inst.recipeId);
      if (!recipe || (!recipe.loop && inst.age > recipe.duration)) {
        this.active.splice(i, 1);
      }
    }
  }

  public render(
    vfxPool: ShaderVfxPool,
    fxPool: UnlitFxPool,
    texCache: ThreeTextureCache,
    onLight?: (light: VfxDynamicLight) => void,
    inView: (x: number, z: number) => boolean = () => true
  ): void {
    for (const inst of this.active) {
      const recipe = getVfxRecipe(inst.recipeId);
      if (!recipe || !inView(inst.x, inst.z)) continue;
      renderRecipeAtTime(
        recipe,
        inst.age,
        inst.x,
        inst.z,
        inst.angle,
        inst.scale,
        vfxPool,
        fxPool,
        texCache,
        onLight
      );
    }
  }

  public clear(): void {
    this.active.length = 0;
  }
}
