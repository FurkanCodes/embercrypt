import { OrbPoint } from '../orbFlight';
import { ShaderVfxPool } from './vfxPool';

export interface EmberColors {
  colorEdge: string;
  colorOuter: string;
  colorCore: string;
  /** The hottest dabs. Near white if left out. */
  colorHot?: string;
}

export const EMPOWERED_COLORS: EmberColors = { colorEdge: '#1747c9', colorOuter: '#1fb4ff', colorCore: '#a8f6ff', colorHot: '#f2feff' };

/** One round dab of fire. */
export interface Stamp extends OrbPoint {
  r: number;
  /** 0 is a dying red fleck, 1 is white-hot. */
  heat: number;
  /** Keeps a cool stamp opaque; otherwise cool ones dither away. */
  solid?: boolean;
}

/** Flicker runs on the same low frame rate as the rest of the pixel effects. */
export const FLICKER_FPS = 15;
const INK = '#1a1226';
const HOT = '#fffbe6';
const OUTLINE = 0.9;

export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Paints stamps as one shape: a shared outline first, then each hotter colour on top. */
export function paintStamps(pool: ShaderVfxPool, colors: EmberColors, stamps: readonly Stamp[]): void {
  const fade = (s: Stamp) => s.solid ? 1 : Math.min(1, 0.25 + s.heat * 2.2);
  for (const s of stamps) pool.spawnBlob(s.x, s.y, s.z, s.r + OUTLINE, INK, fade(s));
  for (const s of stamps) pool.spawnBlob(s.x, s.y, s.z, s.r, colors.colorEdge, fade(s));
  for (const s of stamps) if (s.heat > 0.22) pool.spawnBlob(s.x, s.y, s.z, s.r * 0.78, colors.colorOuter);
  for (const s of stamps) if (s.heat > 0.5) pool.spawnBlob(s.x, s.y + s.r * 0.12, s.z, s.r * 0.52, colors.colorCore);
  for (const s of stamps) if (s.heat > 0.8) pool.spawnBlob(s.x, s.y + s.r * 0.2, s.z, s.r * 0.3, colors.colorHot ?? HOT);
}
