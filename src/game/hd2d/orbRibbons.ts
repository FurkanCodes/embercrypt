import { flightFor, OrbFlight, OrbPoint, orbPointAt } from '../orbFlight';
import { EmberColors, FLICKER_FPS, hash, paintStamps, Stamp } from './emberStamps';
import { ShaderVfxPool } from './vfxPool';

/** The part of an orb's state that decides how it looks. */
export interface OrbView {
  index: number;
  volley?: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  age: number;
}

const RIBBON_STAMPS = 56;
const DROPS = 12;
const DROP_LIFE = 0.3;
const DROP_FALL = 75;

const point: OrbPoint = { x: 0, y: 0, z: 0 };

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
export function drawOrbs(pool: ShaderVfxPool, f: OrbFlight, colors: EmberColors, orbs: readonly OrbView[]): void {
  const stamps: Stamp[] = [];
  for (const orb of orbs) collectStamps(flightFor(f, orb.volley), orb, stamps);
  paintStamps(pool, colors, stamps);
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
