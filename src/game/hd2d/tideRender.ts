import { SLAM_SEC, SPLASH_SEC, TideFlight, tideStages, waveFront } from '../tideFlight';
import { EmberColors, FLICKER_FPS, hash, paintStamps, Stamp } from './emberStamps';
import { ShaderVfxPool } from './vfxPool';

/** The part of a tide's state that decides how it looks. */
export interface TideView {
  x: number;
  y: number;
  angle: number;
  dist: number;
  age: number;
}

const WAVE_COLUMNS = 57;
const WAVE_ROWS = 8;
const STREAKS = 11;
const CLAWS = 13;
const EMBER_ROWS = 14;
const EMBER_LIFE = 0.5;
/** Seconds the wave takes to rise, and to sink once it has arrived. */
const WAVE_RISE = 0.16;
const WAVE_SINK = 0.2;
const TENDRIL_STAMPS = 26;
const TENDRIL_LENGTH = 0.42;
const JETS = 11;
const JET_STAMPS = 14;

/** A breaking wave: up the back, over the crest, and down into a lip that leads. */
function collectWave(f: TideFlight, tide: TideView, waveEnd: number, stamps: Stamp[]): void {
  const { age } = tide;
  const frame = Math.floor(age * FLICKER_FPS);
  const cos = Math.cos(tide.angle);
  const sin = Math.sin(tide.angle);
  const add = (forward: number, across: number, y: number, r: number, heat: number, solid = false) =>
    stamps.push({
      x: tide.x + cos * forward - sin * across,
      y,
      z: tide.y + sin * forward + cos * across,
      r,
      heat,
      solid,
    });

  // Low fire left on the ground the wave has crossed.
  for (let row = 0; row < EMBER_ROWS; row++) {
    const forward = ((row + 0.5) / EMBER_ROWS) * tide.dist;
    const since = age - forward / f.waveSpeed - 0.08;
    if (since < 0 || since > EMBER_LIFE) continue;
    const left = 1 - since / EMBER_LIFE;
    for (let c = 0; c < 4; c++) {
      const seed = row * 13 + c * 5;
      const across = (hash(seed) - 0.5) * f.waveWidth * 0.85;
      const r = (1.1 + hash(seed + 1) * 1.8) * left;
      add(forward + (hash(seed + 2) - 0.5) * 14, across, r, r, left * 0.6);
      add(forward + (hash(seed + 2) - 0.5) * 14, across, r * 2.4 + hash(seed + frame) * 2, r * 0.6, left * 0.4);
    }
  }

  const size = Math.min(1, age / WAVE_RISE) * Math.max(0, 1 - Math.max(0, age - waveEnd) / WAVE_SINK);
  if (size <= 0) return;
  // A point on the wave's skin: t runs from the back foot (0) over the crest to the lip (1).
  const skin = (side: number, t: number, r: number, heat: number, drop = 0, reach = 0, solid = false) => {
    const body = Math.sqrt(Math.max(0, 1 - side * side * 0.94));
    const swell = 1 + 0.1 * Math.sin(side * 9 + frame * 0.9) + 0.06 * Math.sin(side * 23 - frame * 1.4);
    const height = f.waveHeight * body * swell * size;
    add(
      waveFront(f, tide.dist, age, side) - 16 + 24 * t * t + reach,
      side * (f.waveWidth / 2) * (0.5 + 0.5 * size),
      Math.max(0.8, 1.5 + Math.sin(t * 2.25) * height - drop),
      r * (0.4 + 0.6 * body) * (0.4 + 0.6 * size),
      heat,
      solid
    );
  };

  for (let c = 0; c < WAVE_COLUMNS; c++) {
    const side = (c / (WAVE_COLUMNS - 1)) * 2 - 1;
    // The hollow under the lip and a dark red body whose foot dissolves, then one unbroken bright crest.
    for (let k = 1; k <= 3; k++) skin(side, 0.85, 3.6, 0.2, k * 5.5 * size, 0, true);
    for (let row = 0; row < WAVE_ROWS; row++) skin(side, row / (WAVE_ROWS - 1), 4.4, Math.min(0.2, row * 0.1), 0, 0, row > 1);
    // Orange flames climb the body, with a ragged foot that never sits still.
    const ragged = hash(Math.floor(c / 3) * 17 + frame * 3) * 0.3 + hash(c * 5 + frame) * 0.12;
    for (let t = 0.34 + ragged; t < 0.95; t += 0.07) skin(side, t, 2.4, 0.4);
    skin(side, 0.94, 2.9, 1);
    // Tongues torn back off the crest.
    const lick = hash(c * 11 + frame * 5);
    if (lick > 0.6) skin(side, 0.62, 1 + lick * 1.2, 0.4, -3 - lick * 6, -4 - lick * 6);
  }

  // Streaks of hotter fire running up the back.
  for (let i = 0; i < STREAKS; i++) {
    const side = ((i + 0.5 + (hash(i) - 0.5) * 0.7) / STREAKS) * 2 - 1;
    const head = (age * 2.6 + hash(i + 40)) % 1.3;
    for (let k = 0; k < 14; k++) {
      const t = head - k * 0.028;
      if (t > 0.05 && t < 0.92) skin(side, t, 2.3 * (1 - k / 16), 0.7);
    }
  }

  // Claws of fire curling down off the lip.
  for (let i = 0; i < CLAWS; i++) {
    const side = ((i + 0.5 + (hash(i + 70) - 0.5) * 0.5) / CLAWS) * 1.84 - 0.92;
    const length = 0.6 + 0.5 * hash(i + 80) + 0.15 * Math.sin(frame * 0.8 + i * 2);
    for (let k = 0; k < 12; k++) {
      const t = k / 11;
      skin(side, 0.96, 2.7 - t * 1.9, 1 - t * 0.6, t * t * 11 * length * size, Math.sin(t * 2) * 8 * length * size);
    }
  }
}

function collectTendrils(f: TideFlight, x: number, z: number, t: number, stamps: Stamp[]): void {
  const frame = Math.floor(t * f.gather * FLICKER_FPS);
  for (let i = 0; i < f.tendrils; i++) {
    for (let k = 0; k < TENDRIL_STAMPS; k++) {
      const heat = k / (TENDRIL_STAMPS - 1);
      const at = t - (1 - heat) * TENDRIL_LENGTH;
      if (at < 0 || at > 1) continue;
      const turn = (i / f.tendrils) * Math.PI * 2 + at * at * f.spin;
      const out = f.blast * 0.95 * Math.pow(1 - at, 0.8);
      stamps.push({
        x: x + Math.cos(turn) * out,
        y: 2 + f.lift * Math.pow(at, 1.7),
        z: z + Math.sin(turn) * out,
        r: (0.7 + 2.9 * heat) * (0.85 + 0.3 * hash(k * 3 + frame * 7 + i)),
        heat: heat * 0.95,
      });
    }
  }
}

function collectSplash(f: TideFlight, x: number, z: number, age: number, stamps: Stamp[]): void {
  for (let i = 0; i < JETS; i++) {
    const turn = ((i + hash(i) * 0.6) / JETS) * Math.PI * 2;
    const reach = f.blast * (0.8 + hash(i + 9) * 0.4);
    const peak = 20 + hash(i + 20) * 20;
    for (let k = 0; k < JET_STAMPS; k++) {
      const heat = k / (JET_STAMPS - 1);
      const at = age / SPLASH_SEC - (1 - heat) * 0.3;
      if (at < 0 || at > 1) continue;
      const out = reach * (1 - 0.7 * (1 - at) * (1 - at));
      stamps.push({
        x: x + Math.cos(turn) * out,
        y: 1 + peak * 4 * at * (1 - at),
        z: z + Math.sin(turn) * out,
        r: (0.6 + 2 * heat) * (1 - at * 0.6),
        heat: heat * (1 - at * 0.6),
      });
    }
  }
}

/** Draws whichever stages of the spell are showing. Worked out from `age` alone, so it can be scrubbed. */
export function drawTide(pool: ShaderVfxPool, f: TideFlight, colors: EmberColors, tide: TideView): void {
  const { age } = tide;
  const ends = tideStages(f, tide.dist);
  if (age < 0 || age > ends.end) return;
  const x = tide.x + Math.cos(tide.angle) * tide.dist;
  const z = tide.y + Math.sin(tide.angle) * tide.dist;
  const stamps: Stamp[] = [];

  // Shows where the blast will land, at its true size.
  if (age < ends.blast) pool.spawnSigil(x, z, f.blast, colors.colorOuter, Math.min(0.32, age * 2), age * 2);

  collectWave(f, tide, ends.wave, stamps);
  if (age > ends.wave) {
    // Past the gather stage this only lets the tails catch up with the fireball.
    collectTendrils(f, x, z, (age - ends.wave) / f.gather, stamps);
  }
  if (age > ends.wave && age < ends.blast) {
    const full = Math.min(1, (age - ends.wave) / f.gather);
    const fall = Math.max(0, (age - ends.gather) / SLAM_SEC);
    const pulse = Math.floor(age * FLICKER_FPS) % 2 ? 1 : 1.1;
    const r = f.ballRadius * Math.max(0, (full - 0.45) / 0.55) * pulse;
    for (let k = 4; k >= 0 && r > 0; k--) {
      const at = Math.max(0, fall - k * 0.14);
      stamps.push({ x, y: 4 + f.lift * (1 - at * at), z, r: r * (1 - k * 0.15), heat: 1 - k * 0.12 });
    }
  }
  if (age >= ends.blast) collectSplash(f, x, z, age - ends.blast, stamps);
  paintStamps(pool, colors, stamps);
}
