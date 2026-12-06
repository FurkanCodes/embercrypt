import { OrbFlight, OrbPoint, orbPointAt } from '../orbFlight';
import { ShaderVfxPool } from './vfxPool';

export interface OrbColors {
  colorEdge: string;
  colorOuter: string;
  colorCore: string;
}

/** The part of an orb's state that decides how it looks. */
export interface OrbView {
  index: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  age: number;
}

export const EMPOWERED_ORB_COLORS: OrbColors = { colorEdge: '#1747c9', colorOuter: '#1fb4ff', colorCore: '#a8f6ff' };

const INK = '#1a1226';
const HOT = '#fffbe6';
const OUTLINE = 0.9;
const RIBBON_STAMPS = 56;
const DROPS = 12;
const DROP_LIFE = 0.3;
const DROP_FALL = 75;
/** Flicker runs on the same low frame rate as the rest of the pixel effects. */
const FLICKER_FPS = 15;

interface Stamp extends OrbPoint {
  r: number;
  /** 0 at the tail, 1 at the orb. */
  heat: number;
}

const point: OrbPoint = { x: 0, y: 0, z: 0 };

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function collectStamps(f: OrbFlight, orb: OrbView, stamps: Stamp[]): void {
  const { age, index } = orb;
  if (age < 0) return;
  const at = (t: number) => orbPointAt(f, index, orb.fromX, orb.fromY, orb.toX, orb.toY, t, point);
  const frame = Math.floor(age * FLICKER_FPS);

  // Sparks drop off where the orb has been and fall from there.
  for (let d = 0; d < DROPS; d++) {
    const born = ((d + 0.5) / DROPS) * f.duration;
    const t = Math.floor((age - born) * FLICKER_FPS) / FLICKER_FPS;
    if (t < 0 || t > DROP_LIFE) continue;
    const seed = index * 31 + d * 7;
    at(born);
    stamps.push({
      x: point.x + (hash(seed) - 0.5) * 46 * t,
      y: Math.max(0.6, point.y + (hash(seed + 1) * 26 - 4) * t - DROP_FALL * t * t),
      z: point.z + (hash(seed + 2) - 0.5) * 46 * t,
      r: (0.7 + hash(seed + 3) * 0.9) * (1 - (t / DROP_LIFE) * 0.6),
      heat: 0.75 * (1 - t / DROP_LIFE),
    });
  }

  for (let i = 0; i < RIBBON_STAMPS; i++) {
    const heat = i / (RIBBON_STAMPS - 1);
    const t = age - f.trail * (1 - heat);
    if (t < 0 || t > f.duration) continue;
    at(t);
    // Waver grows towards the tail, so the ribbon licks like a flame rather than a hose.
    const waver = (1 - heat) * 1.5;
    const wave = Math.sin(t * 46 + index * 2 - frame * 0.9);
    stamps.push({
      x: point.x,
      y: point.y + wave * waver,
      z: point.z,
      r: f.orbRadius * (0.18 + 0.62 * heat * heat) * (0.85 + 0.3 * hash(i * 3 + frame * 17 + index)),
      heat,
    });
  }

  if (age < f.duration) {
    at(age);
    const grow = Math.min(1, 0.45 + age * 7);
    stamps.push({ ...point, r: f.orbRadius * grow * (frame % 2 ? 1 : 1.12), heat: 1 });
  }
}

/** Draws the orbs of one volley together, so ribbons that cross merge into one outlined shape. */
export function drawOrbs(pool: ShaderVfxPool, f: OrbFlight, colors: OrbColors, orbs: readonly OrbView[]): void {
  const stamps: Stamp[] = [];
  for (const orb of orbs) collectStamps(f, orb, stamps);
  const fade = (s: Stamp) => Math.min(1, 0.25 + s.heat * 2.2);

  for (const s of stamps) pool.spawnBlob(s.x, s.y, s.z, s.r + OUTLINE, INK, fade(s));
  for (const s of stamps) pool.spawnBlob(s.x, s.y, s.z, s.r, colors.colorEdge, fade(s));
  for (const s of stamps) if (s.heat > 0.22) pool.spawnBlob(s.x, s.y, s.z, s.r * 0.78, colors.colorOuter);
  for (const s of stamps) if (s.heat > 0.5) pool.spawnBlob(s.x, s.y + s.r * 0.12, s.z, s.r * 0.52, colors.colorCore);
  for (const s of stamps) if (s.heat > 0.8) pool.spawnBlob(s.x, s.y + s.r * 0.2, s.z, s.r * 0.3, HOT);
}

/** Dots along each orb's whole path, for editing it in the studio. */
export function drawOrbPaths(pool: ShaderVfxPool, f: OrbFlight, distance: number, x: number): void {
  for (let i = 0; i < f.count; i++) {
    for (let d = 0; d <= 40; d++) {
      orbPointAt(f, i, x, 0, x + distance, 0, (d / 40) * f.duration, point);
      pool.spawnBlob(point.x, point.y, point.z, 0.7, '#4deeea', 0.6);
    }
  }
}
