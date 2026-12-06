/** The Cinder Tide: a wave rolls out, gathers into a fireball, and the fireball slams down. Edited in the studio. */
export interface TideFlight {
  waveSpeed: number;
  waveWidth: number;
  waveHeight: number;
  /** Seconds the tendrils take to wind up into the fireball. */
  gather: number;
  tendrils: number;
  /** Radians each tendril winds round the centre. */
  spin: number;
  /** Height the fireball falls from. */
  lift: number;
  ballRadius: number;
  /** Radius of the final blast, for both looks and damage. */
  blast: number;
}

export const SLAM_SEC = 0.13;
/** Seconds the splash lasts after the blast. */
export const SPLASH_SEC = 0.5;
/** How far the middle of the wave runs ahead of its ends. */
const WAVE_BOW = 18;

/** When each stage ends, in seconds since the cast. */
export function tideStages(f: TideFlight, dist: number): { wave: number; gather: number; blast: number; end: number } {
  const wave = dist / f.waveSpeed;
  const gather = wave + f.gather;
  const blast = gather + SLAM_SEC;
  return { wave, gather, blast, end: blast + SPLASH_SEC };
}

/** How far forward the wave is at `side` (-1 to 1 across its width). */
export function waveFront(f: TideFlight, dist: number, age: number, side: number): number {
  return Math.min(dist, age * f.waveSpeed) - WAVE_BOW * side * side;
}
