import { collectEmberShape, EmberShape } from './emberShapes';
import { FirePainter } from './emberStamps';
import { getVfxRecipe } from './vfxRecipes';
import { ShaderVfxPool } from './vfxPool';

interface Standing {
  angle?: number;
  scale?: number;
  /** 1 until it starts to burn out, 0 once it is gone. */
  left?: number;
  /** Changes every shape in it, for what depends on the game. */
  change?: Partial<EmberShape>;
}

/**
 * Draws the painted fire of a recipe for as long as something in the game lasts,
 * such as an aura, a pillar or a shot in flight. The VFX Forge edits these too.
 */
export function drawStanding(pool: ShaderVfxPool, recipeId: string, x: number, z: number, time: number, { angle = 0, scale = 1, left = 1, change }: Standing = {}): void {
  const painter = new FirePainter();
  for (const layer of getVfxRecipe(recipeId)?.layers ?? []) {
    if (layer.kind !== 'ember' || layer.enabled === false) continue;
    const shape = { ...layer, ...change };
    // What is held burns out the way the shape itself ends; the rest shrinks.
    if (shape.hold !== undefined) shape.hold += (1 - shape.hold) * (1 - left);
    else shape.size *= left;
    collectEmberShape(painter.stampsFor(shape), shape, x, z, time - (layer.delay ?? 0), angle, scale);
  }
  painter.paint(pool);
}
