import { collectEmberShape, EmberShape } from './emberShapes';
import { FirePainter } from './emberStamps';
import { getVfxRecipe, VfxDynamicLight } from './vfxRecipes';
import { ShaderVfxPool } from './vfxPool';

interface Standing {
  angle?: number;
  scale?: number;
  /** 1 until it starts to burn out, 0 once it is gone. */
  left?: number;
  /** Changes every shape in it, for what depends on the game. */
  change?: Partial<EmberShape> | ((shape: EmberShape) => Partial<EmberShape>);
  /** Where its light goes, if it has one. */
  lights?: VfxDynamicLight[];
}

/**
 * Draws the painted fire of a recipe for as long as something in the game lasts,
 * such as an aura, a pillar or a shot in flight. The VFX Forge edits these too.
 */
export function drawStanding(pool: ShaderVfxPool, recipeId: string, x: number, z: number, time: number, { angle = 0, scale = 1, left = 1, change, lights }: Standing = {}): void {
  const painter = new FirePainter();
  for (const layer of getVfxRecipe(recipeId)?.layers ?? []) {
    if (layer.enabled === false) continue;
    if (layer.kind === 'light') {
      lights?.push({ x, y: layer.offsetY ?? 14, z, color: layer.color, intensity: layer.intensity * left, distance: layer.distance * scale });
    }
    if (layer.kind !== 'ember') continue;
    const shape = { ...layer, ...(typeof change === 'function' ? change(layer) : change) };
    // What is held burns out the way the shape itself ends; the rest shrinks.
    if (shape.hold !== undefined) shape.hold += (1 - shape.hold) * (1 - left);
    else shape.size *= left;
    collectEmberShape(painter.stampsFor(shape), shape, x, z, time - (layer.delay ?? 0), layer.upright ? 0 : angle, scale);
  }
  painter.paint(pool);
}

/** Draws a shot. In its shapes `radius` is the tail, never longer than `flown` so it doesn't start behind the hero, and `height` how high it flies. */
export function drawFlight(pool: ShaderVfxPool, recipeId: string, x: number, z: number, angle: number, scale: number, flown: number, time: number, lights?: VfxDynamicLight[]): void {
  const change = (s: EmberShape) => ({ radius: Math.min(s.radius, flown / scale), height: s.height / scale });
  drawStanding(pool, recipeId, x, z, time, { angle, scale, change, lights });
}
