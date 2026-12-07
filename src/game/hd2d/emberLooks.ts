import { collectEmberShape, EmberShape } from './emberShapes';
import { EmberColors, EMPOWERED_COLORS, FLICKER_FPS, hash, paintStamps, Stamp } from './emberStamps';
import { ShaderVfxPool } from './vfxPool';

/** Painted fire that stays for as long as something in the game does, such as an aura or a shot in flight. */

const FIRE: EmberColors = { colorEdge: '#b3202a', colorOuter: '#ff6a1f', colorCore: '#ffc04a' };
const ASH: EmberColors = { colorEdge: '#343a50', colorOuter: '#727c9a', colorCore: '#b4bccf', colorHot: '#ff8a3c' };
const TAU = Math.PI * 2;
const AURA_RIBBONS = 3;
const AURA_STAMPS = 30;
const AURA_SPARKS = 14;
const TAIL_STAMPS = 26;

export const fireColors = (empowered: boolean): EmberColors => (empowered ? EMPOWERED_COLORS : FIRE);

type Shape = Omit<EmberShape, keyof EmberColors | 'duration'>;

/** Adds a shape held `u` of the way through, while its flames go on moving. */
function hold(stamps: Stamp[], shape: Shape, x: number, z: number, u: number, time: number): void {
  collectEmberShape(stamps, { ...shape, ...FIRE, duration: 1 }, x, z, u, 0, 1, time);
}

/** Thin ribbons chasing each other round an aura's edge, with sparks rising off it. It is on all the time, so it stays light. */
export function drawAura(pool: ShaderVfxPool, colors: EmberColors, x: number, z: number, radius: number, time: number): void {
  const stamps: Stamp[] = [];
  const frame = Math.floor(time * FLICKER_FPS);
  for (let i = 0; i < AURA_RIBBONS; i++) {
    for (let k = 0; k < AURA_STAMPS; k++) {
      const heat = k / (AURA_STAMPS - 1);
      const turn = (i / AURA_RIBBONS) * TAU + time * 1.5 - (1 - heat) * (44 / radius);
      const lick = hash(k * 3 + frame * 7 + i);
      const out = radius * (0.97 + 0.03 * Math.sin(turn * 6 - time * 4));
      stamps.push({ x: x + Math.cos(turn) * out, y: 1.4 + lick * heat * 1.5, z: z + Math.sin(turn) * out, r: 0.35 + 1.15 * heat * (0.8 + 0.4 * lick), heat: heat * 0.85 });
    }
  }
  for (let i = 0; i < AURA_SPARKS; i++) {
    const age = time * 0.8 + i * 0.618;
    const t = age % 1;
    // A new place each time round, scattered but the same on every screen.
    const seed = i * 7.3 + Math.floor(age) * 2.4;
    const out = radius * (0.72 + 0.28 * Math.abs(Math.sin(seed * 5.1)));
    stamps.push({ x: x + Math.cos(seed * 2.4) * out, y: 1 + t * 13, z: z + Math.sin(seed * 2.4) * out, r: 1.3 * (1 - t * 0.6), heat: 0.85 * (1 - t) });
  }
  paintStamps(pool, colors, stamps);
}

/** A ball of fire in flight. Its tail is never longer than `flown`. */
export function drawFireball(pool: ShaderVfxPool, colors: EmberColors, x: number, z: number, angle: number, r: number, flown: number, time: number): void {
  const stamps: Stamp[] = [];
  const frame = Math.floor(time * FLICKER_FPS);
  const tail = Math.min(r * 7.5, flown);
  const add = (back: number, across: number, y: number, size: number, heat: number) =>
    stamps.push({ x: x - Math.cos(angle) * back - Math.sin(angle) * across, y, z: z - Math.sin(angle) * back + Math.cos(angle) * across, r: size, heat });
  for (let k = 0; k < TAIL_STAMPS; k++) {
    const heat = k / (TAIL_STAMPS - 1);
    const wave = Math.sin(heat * 9 + time * 30) * (1 - heat) * r * 0.45;
    add(tail * (1 - heat), wave, 9 + wave * 0.4, r * (0.15 + 0.8 * heat * heat) * (0.85 + 0.3 * hash(k * 3 + frame * 17)), heat);
  }
  // Two thin ribbons winding round the tail.
  for (const side of [0, Math.PI]) {
    for (let k = 0; k < TAIL_STAMPS; k++) {
      const heat = k / (TAIL_STAMPS - 1);
      const turn = side + time * 18 - (1 - heat) * 5;
      add(tail * 0.85 * (1 - heat), Math.cos(turn) * r * 1.35, 9 + Math.sin(turn) * r * 1.1, r * (0.07 + 0.2 * heat), heat * 0.9);
    }
  }
  add(0, 0, 9, r * (frame % 2 ? 1 : 1.12), 1);
  paintStamps(pool, colors, stamps);
}

/** Ash Skin's plates, three for each hit it can still take. */
export function drawAshShell(pool: ShaderVfxPool, x: number, z: number, hits: number, time: number): void {
  const stamps: Stamp[] = [];
  hold(stamps, { shape: 'shell', radius: 14, height: 18, count: hits * 3, size: 1.8 }, x, z, 0.5, time + 1);
  paintStamps(pool, ASH, stamps);
}

/** Fire being drawn in where a pillar is about to come up. `full` runs to 1. */
export function drawPillarFuse(pool: ShaderVfxPool, x: number, z: number, radius: number, full: number, empowered: boolean, time: number): void {
  const stamps: Stamp[] = [];
  hold(stamps, { shape: 'gather', radius, height: 4, count: 6, size: 2.4 }, x, z, full, time);
  paintStamps(pool, fireColors(empowered), stamps);
}

/** A standing pillar of fire. `left` is 1 until it starts to burn out. */
export function drawPillar(pool: ShaderVfxPool, x: number, z: number, left: number, empowered: boolean, time: number): void {
  const stamps: Stamp[] = [];
  hold(stamps, { shape: 'column', radius: 7.5, height: 42, count: 0, size: 4 }, x, z, 0.6 + 0.4 * (1 - left), time);
  for (const start of [0, 0.5]) {
    hold(stamps, { shape: 'orbit', radius: 11, height: 36, count: 2, size: 1.9 * left, spin: 8 }, x, z, (time * 0.8 + start) % 1, time);
  }
  hold(stamps, { shape: 'licks', radius: 13, height: 8 * left, count: 5, size: 2 }, x, z, 0.5, time);
  paintStamps(pool, fireColors(empowered), stamps);
}
