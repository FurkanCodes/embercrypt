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

/** Gathers stamps by colour, so fire of one colour is painted as one outlined shape. */
export class FirePainter {
  private readonly fires = new Map<string, { colors: EmberColors; stamps: Stamp[] }>();

  /** The stamps to add to for these colours. */
  public stampsFor(colors: EmberColors): Stamp[] {
    const key = colors.colorEdge + colors.colorOuter + colors.colorCore;
    let fire = this.fires.get(key);
    if (!fire) this.fires.set(key, (fire = { colors, stamps: [] }));
    return fire.stamps;
  }

  public paint(pool: ShaderVfxPool): void {
    for (const { colors, stamps } of this.fires.values()) paintStamps(pool, colors, stamps);
  }
}

/** Stamps at least this big are whole fireballs, and the last to go. */
const BIG = 5;

/** How many dabs a stamp is painted with. */
function dabs({ heat }: Stamp): number {
  return 2 + +(heat > 0.22) + +(heat > 0.5) + +(heat > 0.8);
}

function count(stamps: readonly Stamp[]): number {
  let n = 0;
  for (const s of stamps) n += dabs(s);
  return n;
}

/** Keeps an even part of the stamps, a little bigger to close the gaps. */
function thin(stamps: readonly Stamp[], keep: number, spareBig: boolean): Stamp[] {
  const grow = 1 + (1 - keep) * 0.4;
  const kept: Stamp[] = [];
  let due = 0.5;
  for (const s of stamps) {
    if (spareBig && s.r >= BIG) {
      kept.push(s);
      continue;
    }
    due += keep;
    if (due < 1) continue;
    due -= 1;
    kept.push({ ...s, r: s.r * grow });
  }
  return kept;
}

/** Fires get simpler when the screen is too full for all of them, so none is left as a bare outline. */
function fitted(pool: ShaderVfxPool, stamps: readonly Stamp[]): readonly Stamp[] {
  const need = count(stamps);
  const { share, room } = pool.askForBlobs(need);
  if (share >= 1 && need <= room) return stamps;
  const kept = share < 1 ? thin(stamps, share, true) : stamps;
  const still = count(kept);
  // A little under what fits, as the stamps kept may be the hotter ones.
  return still <= room ? kept : thin(kept, (room / still) * 0.8, false);
}

/** Paints stamps as one shape: a shared outline first, then each hotter colour on top. */
export function paintStamps(pool: ShaderVfxPool, colors: EmberColors, all: readonly Stamp[]): void {
  const stamps = fitted(pool, all);
  const fade = (s: Stamp) => s.solid ? 1 : Math.min(1, 0.25 + s.heat * 2.2);
  for (const s of stamps) pool.spawnBlob(s.x, s.y, s.z, s.r + OUTLINE, INK, fade(s));
  for (const s of stamps) pool.spawnBlob(s.x, s.y, s.z, s.r, colors.colorEdge, fade(s));
  for (const s of stamps) if (s.heat > 0.22) pool.spawnBlob(s.x, s.y, s.z, s.r * 0.78, colors.colorOuter);
  for (const s of stamps) if (s.heat > 0.5) pool.spawnBlob(s.x, s.y + s.r * 0.12, s.z, s.r * 0.52, colors.colorCore);
  for (const s of stamps) if (s.heat > 0.8) pool.spawnBlob(s.x, s.y + s.r * 0.2, s.z, s.r * 0.3, colors.colorHot ?? HOT);
}
