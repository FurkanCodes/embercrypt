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

/** Where a shot has been, newest first. Remembered by the renderer, so guests have it too. */
export type Wake = { x: number; z: number }[];

/** Further than any body is long. */
const WAKE_KEPT = 160;

/** Adds where a shot is now to its wake, and forgets what no body reaches. */
export function followWake(wake: Wake, x: number, z: number): void {
  if (wake.length > 1 && Math.hypot(wake[1].x - x, wake[1].z - z) < 3) wake[0] = { x, z };
  else wake.unshift({ x, z });
  let long = 0;
  for (let i = 1; i < wake.length; i++) {
    long += Math.hypot(wake[i].x - wake[i - 1].x, wake[i].z - wake[i - 1].z);
    if (long > WAKE_KEPT) wake.length = i + 1;
  }
}

/** The spot `back` along a wake, in a shape's own measure: from the head, turned and scaled. */
function along(wake: Wake, angle: number, scale: number): (back: number) => [number, number] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const spots: [number, number][] = wake.map((p) => {
    const dx = (p.x - wake[0].x) / scale;
    const dz = (p.z - wake[0].z) / scale;
    return [dx * cos + dz * sin, dz * cos - dx * sin];
  });
  return (back) => {
    let left = back;
    for (let i = 1; i < spots.length; i++) {
      const [f0, a0] = spots[i - 1];
      const [f1, a1] = spots[i];
      const long = Math.hypot(f1 - f0, a1 - a0);
      if (left <= long && long > 0) return [f0 + ((f1 - f0) * left) / long, a0 + ((a1 - a0) * left) / long];
      left -= long;
    }
    // Past the end of what is remembered, straight on back.
    const [f, a] = spots[spots.length - 1];
    return [f - left, a];
  };
}

/** Draws a shot. In its shapes `radius` is the tail, never longer than `flown` so it doesn't start behind the hero, and `height` how high it flies. */
export function drawFlight(pool: ShaderVfxPool, recipeId: string, x: number, z: number, angle: number, scale: number, flown: number, time: number, lights?: VfxDynamicLight[], wake?: Wake): void {
  const path = wake && wake.length > 1 ? along(wake, angle, scale) : undefined;
  const change = (s: EmberShape) => ({ radius: Math.min(s.radius, flown / scale), height: s.height / scale, path });
  drawStanding(pool, recipeId, x, z, time, { angle, scale, change, lights });
}
