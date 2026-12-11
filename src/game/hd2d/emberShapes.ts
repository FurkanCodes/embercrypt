import { EmberColors, FLICKER_FPS, hash, Stamp } from './emberStamps';

/**
 * Shapes painted from the same dabs of fire as the mage's orbs and wave. An
 * effect is a few of these on top of each other, in any colours. Each is worked
 * out from its age alone, so it needs no history and can be scrubbed.
 */
export interface EmberShape extends EmberColors {
  shape: EmberShapeKind;
  duration: number;
  /** How far it reaches. */
  radius: number;
  height: number;
  /** How many of whatever it is made of. */
  count: number;
  /** How thick its dabs are. */
  size: number;
  /** Turns, in radians, for shapes that spin. */
  spin?: number;
  /** Stays this far through (0 to 1) while its flames go on moving, for effects that stand. */
  hold?: number;
  /** Starts again each time it ends, without a break. */
  repeat?: boolean;
  /** Where something long has been: the spot `back` along its way, as [forward, across]. Set by the game. */
  path?: (back: number) => [number, number];
  /** Painted twice, this far to each side across the way it faces, mirrored so they turn against each other. They close in as u cubed and meet as it ends. */
  apart?: number;
}

/** Puts down one dab, measured forwards, sideways and up from the middle. */
type Dab = (forward: number, across: number, y: number, r: number, heat: number, solid?: boolean) => void;
/** Where a shape is drawn, measured along the way it faces and across it, in its own units. */
type Place = { along: number; across: number };
type Collect = (s: EmberShape, u: number, age: number, dab: Dab, at: Place) => void;

const TAU = Math.PI * 2;
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const easeOut = (n: number) => 1 - (1 - clamp01(n)) ** 3;
const flicker = (age: number) => Math.floor(age * FLICKER_FPS);

/** A fireball that swells, then curls up into flames as it cools and tears apart. */
const blast: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const out = easeOut(u * 1.5);
  const lumps = s.count * 3;
  for (let i = 0; i < lumps; i++) {
    const up = (i + 0.5) / lumps;
    const turn = i * 2.4;
    const far = Math.sqrt(1 - up * up) * s.radius * (0.3 + 0.7 * hash(i)) * out;
    // Each lump burns out in its own time, so the ball breaks into holes instead of shrinking.
    const left = clamp01((1 - u) * (1.5 + hash(i + 70)) - 0.15);
    const r = s.size * (0.3 + 0.4 * hash(i + 50) ** 2) * Math.min(1.35, 0.9 + u * 3) * Math.sqrt(left) * (0.9 + 0.2 * hash(i + frame * 7));
    const y = r * 0.5 + s.height * up * (0.25 + 0.75 * out) + u * u * s.height * (0.3 + hash(i + 12) * 0.5);
    const heat = clamp01(1.25 - u * (1.4 + hash(i + 90) * 2) - hash(i * 3 + frame) * u * 0.4);
    const x = Math.cos(turn) * far;
    const z = Math.sin(turn) * far;
    dab(x, z, y, r, heat, u < 0.4);
    // A tongue licking up off every other lump.
    if (i % 2 || u < 0.1) continue;
    for (let k = 1; k < 5; k++) dab(x + Math.sin(age * 14 + i + k * 0.9) * k * r * 0.13, z, y + k * r * 0.5, r * (0.85 - k * 0.14), heat * (1.05 - k * 0.13));
  }
};

/** Slow billows that thin out to nothing. */
const smoke: Collect = (s, u, _age, dab) => {
  const puffs = s.count * 3;
  for (let i = 0; i < puffs; i++) {
    const up = (i + 0.5) / puffs;
    const turn = i * 2.4;
    const far = Math.sqrt(1 - up * up * 0.7) * s.radius * (0.25 + 0.7 * hash(i)) * easeOut(0.35 + u * 0.8);
    const swell = s.size * (0.4 + 0.45 * hash(i + 50)) * (0.55 + 0.45 * easeOut(u * 2));
    const left = clamp01((1 - u) * (1.3 + hash(i + 70) * 0.7) - 0.2);
    const y = 2 + s.height * up * 0.7 + s.height * u * (0.4 + hash(i + 12) * 0.6);
    dab(Math.cos(turn) * far, Math.sin(turn) * far, y, swell * (0.4 + 0.6 * left), left * 0.16);
    // The lit top of each billow.
    if (left > 0.5) dab(Math.cos(turn) * far - swell * 0.25, Math.sin(turn) * far, y + swell * 0.35, swell * 0.5, 0.3);
  }
};

/** Cinder Tide's breaking wave bent into a ring. It rolls outwards and breaks up into patches as it goes. */
const crown: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const front = s.radius * (1 - (1 - u) ** 2.2);
  const tall = s.height * Math.min(1, 0.4 + u * 4) * (1 - u * u * 0.6);
  const thick = s.size * (1 - u * 0.25);
  const columns = Math.max(16, Math.ceil((TAU * front) / (thick * 0.55)));
  for (let c = 0; c < columns; c++) {
    const turn = (c / columns) * TAU;
    // How much still burns here. Neighbours go out together, which leaves ragged arcs.
    const left = clamp01(2.3 - u * 2.4 + 0.45 * Math.sin(turn * 5 + 1) + 0.35 * Math.sin(turn * 11 + s.radius));
    if (left < 0.08) continue;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    // Peaks of different heights that run round the ring.
    const peaks = 0.62 + 0.24 * Math.sin(turn * 9 + frame * 0.5) + 0.2 * Math.sin(turn * 16 - frame * 0.8) + 0.14 * Math.sin(turn * 31 + frame * 1.7);
    const high = tall * peaks * (0.25 + 0.75 * left);
    // t runs from the back foot over the crest to the lip, which leads.
    const skin = (t: number, r: number, heat: number, back = 0, lift = 0) => {
      const at = Math.max(0, front - high * 0.55 * (1 - t * t) - back);
      dab(cos * at, sin * at, 1 + Math.sin(t * 2) * high + lift, r * (0.35 + 0.65 * left), heat, t > 0.3 && left > 0.7);
    };
    // The body needs fewer dabs than the crest, which has to look unbroken.
    if (c % 3 === 0) {
      for (let row = 0; row < 4; row++) skin(row / 3, thick * 1.25, 0.18);
      // The hollow under the lip.
      skin(0.95, thick, 0.2, 0, -high * 0.45);
      for (let t = 0.35 + hash(Math.floor(c / 6) * 17 + frame * 3) * 0.4; t < 0.9; t += 0.2) skin(t, thick * 0.95, 0.42);
    }
    skin(0.85, thick * 0.85, 0.25 + 0.75 * left);
    const lick = hash(c * 11 + frame * 5);
    if (lick > 0.88) for (let k = 1; k < 5; k++) skin(0.85, thick * (0.8 - k * 0.15), 0.62 - k * 0.07, k * thick * 0.45, k * thick * 0.6);
  }
};

/** Streams of fire thrown up and out, that fall back down. */
const jets: Collect = (s, u, _age, dab) => {
  for (let i = 0; i < s.count; i++) {
    const turn = ((i + hash(i) * 0.6) / s.count) * TAU;
    const reach = s.radius * (0.7 + hash(i + 9) * 0.45);
    const peak = s.height * (0.5 + hash(i + 20) * 0.6);
    for (let k = 0; k < 14; k++) {
      const heat = k / 13;
      const at = u * 1.25 - (1 - heat) * 0.28;
      if (at < 0 || at > 1) continue;
      const out = reach * (0.22 + 0.78 * (1 - (1 - at) ** 2));
      dab(Math.cos(turn) * out, Math.sin(turn) * out, 1 + peak * 4 * at * (1 - at), s.size * (0.25 + 0.75 * heat) * (1 - at * 0.55), heat * (1 - at * 0.5));
    }
  }
};

/** Ribbons that spiral in from the edge and climb as they meet. */
const gather: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  for (let i = 0; i < s.count; i++) {
    for (let k = 0; k < 40; k++) {
      const heat = k / 39;
      const at = u * 1.35 - (1 - heat) * 0.4;
      if (at < 0 || at > 1) continue;
      const turn = (i / s.count) * TAU + at * at * (s.spin ?? 5);
      const out = s.radius * (1 - at) ** 0.8;
      dab(Math.cos(turn) * out, Math.sin(turn) * out, 2 + s.height * at ** 1.7, s.size * (0.2 + 0.8 * heat) * (0.85 + 0.3 * hash(k * 3 + frame * 7 + i)), heat * 0.95);
    }
  }
};

/** A standing pillar of fire with ribbons winding up it. It burns out from the foot. */
const column: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const up = easeOut(u / 0.3);
  const gone = clamp01((u - 0.6) / 0.4);
  const rows = Math.ceil(s.height / (s.size * 0.8));
  for (let row = 0; row < rows; row++) {
    const t = row / (rows - 1);
    if (t < gone * 1.1 - 0.1) continue;
    const wide = s.radius * (1 - t * 0.75) * (0.8 + 0.2 * Math.sin(t * 11 - age * 26)) * (1 - gone * 0.6);
    const sway = Math.sin(t * 5 - age * 17) * s.size * 0.7 * t;
    const y = 1 + s.height * t * up;
    const r = s.size * (1.1 - t * 0.6) * (1 - gone * 0.45);
    for (let side = -2; side <= 2; side++) {
      const edge = Math.abs(side) / 2;
      const torn = hash(row * 7 + side + frame * 5);
      dab(sway + (wide * side) / 2, (1 - edge) * 2, y + torn * s.size * 0.8, r * (1 - edge * 0.3), clamp01(1.05 - edge * 0.75 - t * 0.35 - gone * 0.5 - torn * 0.15), t < 0.75 && gone === 0);
    }
  }
  for (let i = 0; i < s.count; i++) {
    for (let k = 0; k < 22; k++) {
      const heat = k / 21;
      const t = u * 1.5 - (1 - heat) * 0.4 - (i / s.count) * 0.12;
      if (t < 0 || t > 1.1) continue;
      const turn = (i / s.count) * TAU + t * (s.spin ?? 7);
      const out = s.radius * (1.9 - t * 0.9);
      dab(Math.cos(turn) * out, Math.sin(turn) * out, 2 + s.height * t, s.size * (0.15 + 0.5 * heat), heat);
    }
  }
};

/** A ball of fire that falls on the spot, landing as the effect ends. `radius` is how wide its ribbons wind. */
const comet: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const path = (t: number): [number, number] => [-s.height * 0.35 * (1 - t ** 1.8), s.size * 0.7 + s.height * (1 - t ** 1.8)];
  const grow = Math.min(1, 0.3 + u * 1.4);
  for (let k = 0; k < 34; k++) {
    const heat = k / 33;
    const [x, y] = path(Math.max(0, u - (1 - heat) * 0.34));
    const loose = (1 - heat) * s.size;
    dab(x + (hash(k * 3 + frame) - 0.5) * loose, 0, y + (1 - heat) * s.size * 1.6 + (hash(k * 5 + frame * 3) - 0.5) * loose, s.size * grow * (0.15 + 0.8 * heat), heat * 0.75);
  }
  for (let i = 0; i < s.count; i++) {
    for (let k = 0; k < 20; k++) {
      const heat = k / 19;
      const t = u - (1 - heat) * 0.22;
      if (t < 0) continue;
      const [x, y] = path(t);
      const turn = (i / s.count) * TAU + t * (s.spin ?? 14);
      dab(x + Math.cos(turn) * s.radius * grow, Math.sin(turn) * s.radius * grow, y + Math.sin(turn) * s.radius * 0.35, s.size * (0.06 + 0.2 * heat), heat);
    }
  }
  const [x, y] = path(u);
  dab(x, 0, y, s.size * grow * (frame % 2 ? 1 : 1.08), 1, true);
};

/** Ribbons that twist round each other as they fly forwards. `height` is how far they swing. */
const stream: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const stamps = Math.ceil(s.radius / (s.size * 0.55));
  for (let i = 0; i < s.count; i++) {
    for (let k = 0; k < stamps; k++) {
      const heat = k / (stamps - 1);
      const t = u * 1.6 - (1 - heat) * 0.6;
      if (t < 0 || t > 1) continue;
      const turn = (i / s.count) * TAU + t * (s.spin ?? 9) - age * 8;
      const swing = s.height * Math.sin(t * Math.PI) ** 0.6;
      dab(s.radius * t, Math.sin(turn) * swing, 8 + Math.cos(turn) * swing * 0.6, s.size * (0.2 + 0.8 * heat) * (0.85 + 0.3 * hash(k * 3 + frame * 5 + i)), heat);
    }
  }
};

/** Clusters of crystal that burst out of the ground from the middle outwards. */
const spikes: Collect = (s, u, _age, dab) => {
  for (let i = 0; i < s.count; i++) {
    const far = Math.sqrt((i + 0.6) / s.count);
    const turn = i * 2.4 + hash(i) * 0.5;
    const grow = easeOut((u - far * 0.2) / 0.16) * (1 - clamp01((u - 0.68 - hash(i + 5) * 0.12) / 0.2));
    if (grow <= 0) continue;
    const x = Math.cos(turn) * far * s.radius * 0.92;
    const z = Math.sin(turn) * far * s.radius * 0.92;
    // One tall crystal between two short ones.
    for (const side of [-1, 1, 0]) {
      const tall = s.height * (side ? 0.45 + hash(i * 2 + side) * 0.2 : 0.8 + hash(i + 30) * 0.5) * grow;
      const lean = side * 0.5 + Math.cos(turn) * far * 0.3;
      const wide = s.size * (side ? 0.7 : 1) * (0.4 + 0.6 * grow);
      for (let k = 0; k < 14; k++) {
        const t = k / 13;
        // Straight sides, then a point. The left face catches the light.
        const r = wide * (t < 0.55 ? 0.85 + t * 0.25 : (1 - t) * 2.2 + 0.1);
        const at = x + side * wide * 1.1 + tall * t * lean;
        dab(at, z, 0.5 + tall * t, r, 0.3, true);
        if (t > 0.1 && t < 0.92) dab(at - r * 0.3, z, 0.8 + tall * t, r * 0.6, t > 0.45 ? 0.95 : 0.6, true);
      }
    }
  }
};

/** Spears that drop out of the air in a ring and stand there. */
const spears: Collect = (s, u, age, dab) => {
  for (let i = 0; i < s.count; i++) {
    const fall = (u - (i / s.count) * 0.16) / 0.14;
    if (fall < 0) continue;
    const turn = (i / s.count) * TAU + 0.3;
    const drop = (1 - Math.min(1, fall) ** 2) * s.height * 2.2;
    const gone = clamp01((u - 0.7) / 0.3);
    const rows = Math.ceil(s.height / (s.size * 0.8));
    for (let k = 0; k < rows; k++) {
      const t = k / (rows - 1);
      if (t < gone) continue;
      // A long blade that widens from its point, then the shaft.
      const wide = t < 0.55 ? 0.3 + Math.sin((t / 0.55) * 2.2) * 0.65 : 0.45;
      const shine = (age * 1.8 + i * 0.17) % 1;
      dab(Math.cos(turn) * s.radius, Math.sin(turn) * s.radius, drop + 1 + s.height * t + gone * 8, s.size * wide * (1 - gone * 0.6), Math.abs(t - shine) < 0.12 ? 1 : 0.6 - gone * 0.4, gone === 0);
    }
    // The guard above the blade.
    for (let k = -3; k <= 3 && gone < 0.55; k++) {
      dab(Math.cos(turn) * s.radius + k * s.size * 0.5, Math.sin(turn) * s.radius, drop + 1 + s.height * 0.58 + Math.abs(k) * s.size * 0.25 + gone * 8, s.size * 0.5, 0.75, true);
    }
    // Streaks behind it on the way down.
    if (fall < 1.6) for (let k = 0; k < 8; k++) dab(Math.cos(turn) * s.radius, Math.sin(turn) * s.radius, drop + s.height * (1 + k * 0.12), s.size * 0.7 * (1 - k / 8), 0.7 - k * 0.08);
  }
};

/** A chain with a hook that shoots out and is hauled back in. */
const chain: Collect = (s, u, _age, dab) => {
  const reach = s.radius * (u < 0.3 ? easeOut(u / 0.3) : 1 - clamp01((u - 0.4) / 0.6) ** 1.5 * 0.9);
  const slack = Math.max(0, 0.3 - u) * 22;
  const link = s.size * 2.9;
  const sag = (at: number) => Math.sin((at / s.radius) * 14 - u * 20) * slack * (1 - at / Math.max(1, reach));
  for (let n = 0; reach - n * link > 8; n++) {
    const at = reach - n * link;
    // Every other link is seen edge-on, as a bar through the open ones.
    for (let k = 0; k < 16; k++) {
      const turn = (k / 16) * TAU;
      if (n % 2) dab(at + (k / 15 - 0.5) * link * 1.15, sag(at), 9, s.size * 0.42, 0.95, true);
      else dab(at + Math.cos(turn) * link * 0.62, sag(at), 9 + Math.sin(turn) * s.size * 1.15, s.size * 0.36, Math.sin(turn) > 0 ? 0.9 : 0.3, true);
    }
  }
  for (const side of [-1, 1]) {
    for (let k = 0; k < 16; k++) {
      const t = k / 15;
      const turn = t * 2.7;
      dab(reach + s.height * 0.55 * Math.sin(turn), side * s.height * 0.5 * (1 - Math.cos(turn)), 9, s.size * (1.25 - t * 0.85), t > 0.6 ? 1 : 0.6, true);
    }
  }
};

/** A banner's pole, dropped in at the start. Same `height` and `duration` as its cloth. */
const pole: Collect = (s, u, age, dab) => {
  const drop = (1 - clamp01(age / 0.16) ** 2) * 60;
  const gone = clamp01((u - 0.95) / 0.05);
  for (let k = 0; k < 34; k++) {
    const t = k / 33;
    if (t < gone) continue;
    dab(0, 0, drop + 1 + s.height * t, s.size * (t > 0.96 ? 1.9 : 0.75), t > 0.96 ? 1 : 0.55 + 0.3 * (k % 4 === 0 ? 1 : 0), true);
  }
  for (let k = -6; k <= 6; k++) if (gone < 0.8) dab(k * s.size * 0.75, 0, drop + s.height * 0.9, s.size * 0.6, 0.6, true);
};

/** The cloth hanging from a banner's crossbar, rippling. `radius` is half its width. */
const cloth: Collect = (s, u, age, dab) => {
  const drop = (1 - clamp01(age / 0.16) ** 2) * 60;
  const fall = easeOut((age - 0.1) / 0.3);
  const gone = clamp01((u - 0.95) / 0.05);
  const columns = Math.ceil((s.radius * 2) / (s.size * 0.8));
  for (let row = 0; row < s.count; row++) {
    const t = row / (s.count - 1);
    for (let c = 0; c <= columns; c++) {
      const side = (c / columns) * 2 - 1;
      // Cut to a swallowtail.
      if (t > 0.72 + Math.abs(side) * 0.28 || hash(row * 13 + c) < gone) continue;
      const wave = Math.sin(t * 5 - age * 6 + side * 1.3);
      const star = Math.abs(side) * s.radius + Math.abs(t - 0.36) * s.height * 0.42;
      dab(side * s.radius + wave * t * 2.6, 1 + wave * t, drop + s.height * (0.9 - t * 0.62 * fall), s.size, star < s.radius * 0.5 ? 1 : wave < -0.5 ? 0.15 : t < 0.06 || Math.abs(side) > 0.9 ? 0.75 : 0.35, true);
    }
  }
};

/** Cracked plates circling a hero. They fly in over the first moments. */
const shell: Collect = (s, _u, age, dab) => {
  const shut = easeOut(age / 0.35);
  for (let i = 0; i < s.count; i++) {
    const turn = (i / s.count) * TAU + age * (s.spin ?? 1.6);
    const out = s.radius * (1 + (1 - shut) * 2.4);
    const y = s.height * (0.5 + 0.12 * Math.sin(age * 3 + i * 2)) * shut + 2;
    for (let k = 0; k < 9; k++) {
      const across = ((k % 3) - 1) * 0.16;
      const row = Math.floor(k / 3) - 1;
      const at = turn + across * (row === 1 ? 0.5 : 1);
      const crack = k === 4 || (k === 7 && i % 2 === 0);
      dab(Math.cos(at) * out, Math.sin(at) * out, y - row * s.size * 1.2, s.size * (k % 2 ? 0.85 : 1), crack ? 1 : row < 0 ? 0.6 : 0.3, true);
    }
  }
};

/** Small fires scattered over the ground that flicker until the effect ends. */
const licks: Collect = (s, u, age, dab) => {
  for (let i = 0; i < s.count; i++) {
    const turn = i * 2.4;
    const out = s.radius * 0.95 * Math.sqrt((i + 0.5) / s.count);
    const life = clamp01(u * 12 - hash(i)) * clamp01((1 - u) * 4 - hash(i + 3)) * (0.5 + 0.7 * hash(i + 17));
    if (life < 0.12) continue;
    const beat = age * (5 + hash(i + 7) * 3) + i * 1.7;
    // Three tongues to a fire, the middle one tallest.
    for (let side = -1; side <= 1; side++) {
      const tall = s.height * life * (side ? 0.5 : 1) * (0.7 + 0.3 * Math.sin(beat * 1.6 + side * 2));
      for (let k = 0; k < 8; k++) {
        const t = k / 7;
        dab(Math.cos(turn) * out + side * s.size * life * 1.15 + Math.sin(beat - t * 3) * t * s.size * 0.6, Math.sin(turn) * out, s.size * 0.4 + tall * t, s.size * life * (side ? 0.7 : 1) * (1 - t) ** 0.7, 0.95 - t * 0.7, t < 0.7);
      }
    }
  }
};

/** Ribbons chasing each other round a circle, climbing to `height`. */
const orbit: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const fade = clamp01(u * 6) * clamp01((1 - u) * 4);
  for (let i = 0; i < s.count; i++) {
    for (let k = 0; k < 24; k++) {
      const heat = k / 23;
      const t = u - (1 - heat) * 0.2;
      if (t < 0) continue;
      const turn = (i / s.count) * TAU + t * (s.spin ?? 6);
      dab(Math.cos(turn) * s.radius, Math.sin(turn) * s.radius, 2 + s.height * t, s.size * fade * (0.2 + 0.8 * heat) * (0.85 + 0.3 * hash(k + frame * 7 + i)), heat * (0.4 + 0.6 * fade));
    }
  }
};

/** Sparks thrown out that drift and die. They rise if `height` is above 0 and fall if it is below. */
const sparks: Collect = (s, u, _age, dab) => {
  for (let i = 0; i < s.count; i++) {
    const t = Math.floor(clamp01(u * (1 + hash(i + 4) * 0.6)) * 16) / 16;
    if (t >= 1) continue;
    const turn = i * 2.4 + hash(i);
    const out = s.radius * (0.35 + 0.75 * hash(i + 60)) * easeOut(t);
    const y = s.height > 0 ? 4 + s.height * t * (0.5 + hash(i + 8)) : Math.max(0.6, 6 - s.height * 4 * t * (0.75 - t) * (0.5 + hash(i + 8)));
    dab(Math.cos(turn) * out, Math.sin(turn) * out, y, s.size * (0.6 + 0.6 * hash(i + 2)) * (1 - t * 0.7), 1 - t);
  }
};

/** A ball of fire in flight. `radius` is the length of its tail and `height` how high it flies. */
const fireball: Collect = (s, _u, age, dab) => {
  const frame = flicker(age);
  const r = s.size;
  for (let k = 0; k < 26; k++) {
    const heat = k / 25;
    const wave = Math.sin(heat * 9 + age * 30) * (1 - heat) * r * 0.45;
    dab(-s.radius * (1 - heat), wave, s.height + wave * 0.4, r * (0.15 + 0.8 * heat * heat) * (0.85 + 0.3 * hash(k * 3 + frame * 17)), heat);
  }
  // Thin ribbons winding round the tail.
  for (let i = 0; i < s.count; i++) {
    for (let k = 0; k < 26; k++) {
      const heat = k / 25;
      const turn = (i / s.count) * TAU + age * (s.spin ?? 18) - (1 - heat) * 5;
      dab(-s.radius * 0.85 * (1 - heat), Math.cos(turn) * r * 1.35, s.height + Math.sin(turn) * r * 1.1, r * (0.07 + 0.2 * heat), heat * 0.9);
    }
  }
  dab(0, 0, s.height, r * (frame % 2 ? 1 : 1.12), 1);
};

/** Thin ribbons chasing each other round an aura's edge, with sparks rising off it to `height`. It is on all the time, so keep it light. */
const aura: Collect = (s, _u, age, dab) => {
  const frame = flicker(age);
  for (let i = 0; i < s.count; i++) {
    for (let k = 0; k < 30; k++) {
      const heat = k / 29;
      const turn = (i / s.count) * TAU + age * (s.spin ?? 1.5) - (1 - heat) * (44 / s.radius);
      const lick = hash(k * 3 + frame * 7 + i);
      const out = s.radius * (0.97 + 0.03 * Math.sin(turn * 6 - age * 4));
      dab(Math.cos(turn) * out, Math.sin(turn) * out, 1.4 + lick * heat * 1.5, s.size * (0.23 + 0.77 * heat * (0.8 + 0.4 * lick)), heat * 0.85);
    }
  }
  for (let i = 0; i < 14; i++) {
    const beat = age * 0.8 + i * 0.618;
    const t = beat % 1;
    // A new place each time round, scattered but the same on every screen.
    const seed = i * 7.3 + Math.floor(beat) * 2.4;
    const out = s.radius * (0.72 + 0.28 * Math.abs(Math.sin(seed * 5.1)));
    dab(Math.cos(seed * 2.4) * out, Math.sin(seed * 2.4) * out, 1 + t * s.height, s.size * 0.87 * (1 - t * 0.6), 0.85 * (1 - t));
  }
};

/** A tumbling lump of rock with glowing cracks. `height` is how high it flies. */
const rock: Collect = (s, _u, age, dab) => {
  const roll = -age * (s.spin ?? 9);
  dab(0, 0, s.height, s.size, 0.3, true);
  for (let i = 0; i < 16; i++) {
    const side = ((i + 0.5) / 16) * 2 - 1;
    const turn = i * 2.4 + roll;
    const out = Math.sqrt(1 - side * side) * s.size * 0.8;
    const y = Math.sin(turn) * out;
    // The underside is hidden, and would shine through.
    if (y < -s.size * 0.3) continue;
    dab(Math.cos(turn) * out, side * s.size * 0.8, s.height + y, s.size * (0.3 + 0.25 * hash(i)), i % 3 === 0 ? 1 : 0.35, true);
  }
};

/** A snake of fire swimming through the air. `radius` is its length and `height` how high it flies. */
/** The thickness the snake's own measures were drawn at; others scale from it. */
const SNAKE_SIZE = 5.2;
/** How long its body is for that thickness. */
const SNAKE_LONG = 84;

/** A spot on a snake's way: forward, across and up. */
type Spot = [number, number, number];

/**
 * One snake of fire, the same one wherever it is drawn: in flight, or striking
 * as the shot ends. `at` says where its body is, `back` behind its nose;
 * `shows` leaves out what is under the ground.
 */
function snake(
  age: number,
  dab: Dab,
  { size, long, at, gape, shows = () => true }: { size: number; long: number; at: (back: number) => Spot; gape: number; shows?: (back: number) => boolean }
): void {
  const frame = flicker(age);
  const unit = size / SNAKE_SIZE;
  const lifted = (back: number): Spot => {
    const [f, a, y] = at(back);
    return [f, a, y + Math.sin((back / unit) * 0.1 - age * 8) * size * 0.3 * Math.min(1, back / unit / 20)];
  };
  const thick = (t: number) => size * (0.86 - 0.72 * t ** 1.25);

  // The body, packed close so its outline is one smooth line, with beads of heat running down it.
  const joints = Math.max(2, Math.ceil(long / (size * 0.24)));
  for (let k = joints; k >= 0; k--) {
    const t = k / joints;
    const back = t * long;
    if (!shows(back)) continue;
    const [f, a, y] = lifted(back);
    const r = thick(t);
    const bead = Math.max(0, Math.sin((back / unit) * 0.32 - age * 16));
    dab(f, a, y, r, clamp01(0.62 - t * 0.42 + bead * 0.16), t < 0.82);
    if (t < 0.7) dab(f, a, y + r * 0.35, r * 0.5 * (1 - t * 0.5), 0.9 - t * 0.35);
  }
  // A crest of small flames along its back, each leaning the way it came.
  for (let back = size * 1.7, i = 0; back < long * 0.86; back += size * 1.35, i++) {
    if (!shows(back)) continue;
    const r = thick(back / long);
    for (let n = 1; n <= 5; n++) {
      const [f, a] = lifted(back + n * r * 0.55);
      const waver = Math.sin(age * 18 + i * 2.1 + n) * r * 0.1 * n;
      dab(f, a + waver, lifted(back)[2] + r * 0.45 + n * r * 0.42, r * (0.52 - n * 0.08) * (0.85 + 0.3 * hash(i * 7 + n + frame * 3)), 0.8 - n * 0.12);
    }
  }
  // Embers it sheds, drifting up and dying.
  for (let i = 0; i < 14; i++) {
    const life = (age * 1.6 + hash(i + 3)) % 1;
    const back = long * (0.15 + 0.85 * hash(i + 40));
    if (!shows(back)) continue;
    const [f, a, y] = lifted(back);
    dab(f, a + (hash(i + 8) - 0.5) * size * 4 * life, y + life * size * 3, size * 0.22 * (1 - life) + 0.2 * unit, 0.75 - life * 0.6);
  }
  if (!shows(0)) return;

  // The head, built along the way it is going.
  const nose = at(0);
  const neck = at(6 * unit);
  const reach = Math.hypot(nose[0] - neck[0], nose[1] - neck[1], nose[2] - neck[2]);
  const ahead = reach > 0.001 ? [(nose[0] - neck[0]) / reach, (nose[1] - neck[1]) / reach, (nose[2] - neck[2]) / reach] : [1, 0, 0];
  const flat = Math.hypot(ahead[0], ahead[1]);
  const across = flat > 0.01 ? [-ahead[1] / flat, ahead[0] / flat, 0] : [0, 1, 0];
  const top = flat > 0.01 ? [(-ahead[0] * ahead[2]) / flat, (-ahead[1] * ahead[2]) / flat, flat] : [1, 0, 0];
  // Bigger than the neck, so it reads as a head.
  const u = size * 1.25;
  const head = (fwd: number, side: number, up: number, r: number, heat: number, solid = true) => {
    const spot = (n: number) => nose[n] + (ahead[n] * fwd + across[n] * side + top[n] * up) * u;
    dab(spot(0), spot(1), Math.max(1, spot(2)), r * u, heat, solid);
  };
  // Lower jaw, throat, then skull and snout over them.
  for (let n = 0; n < 5; n++) head(0.5 + n * 0.3, 0, -0.45 - gape * 0.1 * n, 0.5 - n * 0.065, 0.55);
  head(0.9, 0, -0.15, 0.42, 1);
  head(0, 0, 0.1, 1.08, 0.7);
  head(-0.5, 0, 0.1, 0.9, 0.6);
  for (let n = 0; n < 6; n++) head(0.6 + n * 0.26, 0, 0.3 + gape * 0.07 * n, 0.74 - n * 0.075, 0.85 - n * 0.03);
  for (const side of [-1, 1]) {
    // Brow, eye, and a horn sweeping back and up.
    head(0.55, side * 0.62, 0.7, 0.42, 0.45);
    head(0.78, side * 0.62, 0.82, 0.24, 1);
    for (let n = 0; n < 9; n++) head(0.1 - n * 0.3, side * (0.62 + n * 0.1), 0.8 + n * 0.2 - n * n * 0.008, 0.34 - n * 0.03, 0.95 - n * 0.06);
    // A long whisker that trails and waves.
    for (let n = 1; n < 12; n++) head(1.5 - n * 0.32, side * (0.4 + n * 0.14 + Math.sin(age * 10 - n * 0.6 + side) * n * 0.035), 0.1 + Math.sin(age * 8 - n * 0.5) * 0.12, 0.2 - n * 0.012, 0.85 - n * 0.05, false);
  }
  // A forked tongue of white fire.
  if ((age * 3) % 1 < 0.55) for (let n = 0; n < 4; n++) for (const side of [-1, 1]) head(1.7 + n * 0.28, side * Math.max(0, n - 1) * 0.16, -0.15, 0.15, 1);
}

/**
 * The snake in flight. Its body lies along where its head has been (`path`), so
 * it slithers instead of swinging about. Without one, as in the Forge, a wave runs down it.
 */
const serpent: Collect = (s, _u, age, dab) => {
  const path = s.path ?? ((back: number): [number, number] => [-back, Math.sin(back * 0.085 - age * 9) * s.size * 1.9 * Math.min(1, back / 24)]);
  snake(age, dab, { size: s.size, long: s.radius, at: (back) => [...path(back), s.height], gape: 0.5 + 0.5 * Math.sin(age * 7) });
};

const SKULL = ['..xxxxs..', '.xxxxxxs.', 'xxxxxxxss', 'xooxxxoos', 'xooxxxoos', 'xxxxoxxss', '.sxoxoss.', '..xxxxs..'];
const JAW = ['.xoxoxos.', '.xxxxxss.', '..ssssss.'];

/**
 * A skull that faces the camera, its jaw chattering. `height` is how high it is and `size` how big.
 * Without `hold` it swells up out of a blast, climbs by `radius`, and crumbles.
 */
const skull: Collect = (s, u, age, dab) => {
  const still = s.hold !== undefined;
  const grow = still ? 1 : 0.35 + 0.65 * easeOut(u * 4);
  const gone = still ? 0 : clamp01((u - 0.55) / 0.42);
  const open = still ? 0.7 + 0.5 * Math.sin(age * 22) : 3 * easeOut((u - 0.12) * 4);
  const cell = s.size * grow;
  const base = s.height + (still ? 0 : s.radius * easeOut(u));
  const draw = (rows: string[], top: number) =>
    rows.forEach((row, i) => {
      for (let c = 0; c < row.length; c++) {
        // It breaks up from the top down.
        const left = 1 - clamp01(gone * 2 - (top + i) * 0.06 - hash(c * 7 + i * 13) * 0.3);
        if (row[c] === '.' || left < 0.1) continue;
        const y = base + (3.5 - top - i) * cell;
        dab((c - 4) * cell, 0, y + (1 - left) * cell * 5, cell * 0.88 * left, row[c] === 'o' ? 0.05 : row[c] === 's' ? 0.4 : 0.62, true);
      }
    });
  draw(SKULL, 0);
  draw(JAW, SKULL.length - 0.4 + open * 0.5);
};

/**
 * A firebird beating its wings. `radius` is the length of its tail, `height` how high it flies and `count` its feathers.
 * Without `hold` it takes off straight up out of a blast, climbing to `height`.
 */
const phoenix: Collect = (s, u, age, dab) => {
  const still = s.hold !== undefined;
  const frame = flicker(age);
  const gone = still ? 0 : clamp01((u - 0.6) / 0.4);
  const grow = still ? 1 : 0.3 + 0.7 * easeOut(u * 3.5);
  const size = s.size * grow;
  const climb = s.height * easeOut(u * 1.1);
  // Ahead, sideways and away from its belly. Taking off, ahead is up.
  const at = (ahead: number, across: number, up: number, r: number, heat: number, solid = false) => {
    const left = 1 - clamp01(gone * 1.5 - hash(Math.round(across) + Math.round(ahead) * 3) * 0.5);
    if (still) dab(ahead, across, s.height + up, r, heat, solid);
    else dab(across, up * 0.4, climb + ahead, r * left, heat * (1 - gone * 0.6), solid && gone === 0);
  };
  for (let tail = -1; tail <= 1; tail++) {
    for (let k = 0; k < 24; k++) {
      const t = k / 23;
      at(-t * s.radius * grow, tail * t * size * 2 + Math.sin(t * 6 - age * 13 + tail) * t * size * 0.7, 0, size * (0.6 - 0.35 * t) * (k > 21 ? 1.6 : 1), 0.85 - t * 0.5);
    }
  }
  const beat = Math.sin(age * (s.spin ?? 16));
  for (const side of [-1, 1]) {
    for (let i = 1; i <= s.count; i++) {
      const t = i / s.count;
      const across = side * t * size * 5.5;
      const ahead = Math.sin(t * 2.6) * size * 1.5 + (still ? 0 : beat * t * size * 1.8);
      const up = beat * t * t * size * 1.1;
      at(ahead, across, up, size * (0.65 - 0.3 * t), 0.95 - t * 0.2, true);
      // Feathers hang back off the wing, longest in the middle.
      const long = size * (1 + 2.2 * Math.sin(t * 2.4)) * (0.85 + 0.3 * hash(i + frame * 3));
      for (let n = 1; n < 6; n++) at(ahead - (n / 5) * long, across + side * n * size * 0.12, up, size * (0.48 - n * 0.06), 0.72 - n * 0.11);
    }
  }
  for (let k = 0; k < 5; k++) at(k * size * 0.55, 0, size * 0.2, size * (0.95 - k * 0.1), 0.9, true);
  for (let k = 0; k < 4; k++) at(size * (2.5 + k * 0.28), 0, size * 0.3, size * (0.6 - k * 0.14), 1, true);
};

/** A star that snaps open in one frame, then tears away from the middle. `count` is its points and `height` how high its middle is. */
const star: Collect = (s, u, _age, dab) => {
  const reach = u < 0.08 ? 0.75 : 1 + 0.12 * easeOut(u);
  const hollow = clamp01((u - 0.2) / 0.75);
  for (let i = 0; i < s.count; i++) {
    const turn = (i / s.count) * TAU + 0.26;
    const long = s.radius * (i % 2 ? 0.45 + hash(i) * 0.15 : 0.85 + hash(i + 3) * 0.15) * reach;
    const steps = Math.ceil(long / (s.size * 0.4));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      if (t < hollow) continue;
      const out = t * long;
      // It leans back to face the camera.
      dab(Math.cos(turn) * out, -Math.sin(turn) * out * 0.7, Math.max(0.5, s.height + Math.sin(turn) * out * 0.7), s.size * (1 - t) ** 0.8 * (1 - hollow * 0.7) + 0.4, 1.05 - t * 0.5 - hollow * 0.45, true);
    }
  }
  if (u < 0.25) dab(0, 0, s.height, s.size * 2.6 * (1 - u * 3), 1, true);
};

/** Jagged bolts that leap out from the middle along the ground, redrawn every few frames. */
const arcs: Collect = (s, u, age, dab) => {
  const beat = Math.floor(age * 14);
  const fade = 1 - clamp01((u - 0.55) / 0.45);
  for (let i = 0; i < s.count; i++) {
    // Each bolt skips some beats, so they crackle instead of standing.
    if (hash(i * 11 + beat * 3) < 0.25) continue;
    const turn = (i / s.count) * TAU + hash(i + beat * 7) * 1.4;
    const long = s.radius * (0.55 + 0.45 * hash(i * 5 + beat));
    const joints = 5;
    let from = [0, 0, s.height * 0.5];
    for (let j = 1; j <= joints; j++) {
      const t = j / joints;
      const side = (hash(i * 31 + j * 7 + beat * 13) - 0.5) * long * 0.35 * (1 - t * 0.5);
      const to = [Math.cos(turn) * long * t - Math.sin(turn) * side, Math.sin(turn) * long * t + Math.cos(turn) * side, Math.max(1, s.height * (0.5 - t * 0.5) + hash(i + j + beat) * s.height * 0.4)];
      const steps = Math.max(2, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (s.size * 0.7)));
      for (let k = 0; k < steps; k++) {
        const f = k / steps;
        dab(from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f, from[2] + (to[2] - from[2]) * f, s.size * (1 - t * 0.55) * fade, 1 - t * 0.35, true);
      }
      from = to;
    }
  }
};

/** Seconds a ring of fire takes to burn out, at the end of its time. */
const BURN_OUT = 0.45;
const burnedOut = (s: EmberShape, u: number) => clamp01(1 - ((1 - u) * s.duration) / BURN_OUT);

/** Spires standing in a circle. `spin` is the seconds it takes to light them one after another round it. */
const spires: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const gone = burnedOut(s, u);
  for (let i = 0; i < s.count; i++) {
    const lit = age - (i / s.count) * (s.spin ?? 0);
    if (lit < 0) continue;
    const turn = (i / s.count) * TAU - Math.PI / 2;
    const x = Math.cos(turn) * s.radius;
    const z = Math.sin(turn) * s.radius;
    // It shoots up past its height and settles back.
    const tall = s.height * easeOut(lit / 0.12) * (1 + 0.5 * clamp01(1 - lit / 0.35)) * (0.88 + 0.12 * Math.sin(age * 9 + i * 2.3));
    const rows = Math.max(2, Math.ceil(tall / (s.size * 0.75)));
    for (let row = 0; row < rows; row++) {
      const t = row / (rows - 1);
      if (t < gone * 1.1 - 0.1) continue;
      const sway = Math.sin(t * 6 - age * 15 + i) * s.size * 0.6 * t;
      const wide = s.size * (1.35 - t * 0.85) * (0.85 + 0.15 * Math.sin(t * 12 - age * 22 + i)) * (1 - gone * 0.5);
      const torn = hash(row * 7 + i * 31 + frame * 5);
      const y = 1 + tall * t + torn * s.size * 0.7;
      for (const side of [-1, 1]) dab(x + sway + side * wide * 0.85, z, y, wide * 0.8, clamp01(0.45 - t * 0.2 - gone * 0.3), t < 0.7 && gone === 0);
      dab(x + sway, z + 1, y, wide, clamp01(1 - t * 0.55 - gone * 0.5 - torn * 0.15), t < 0.75 && gone === 0);
    }
    // A fleck torn off the tip.
    const off = (age * 2.2 + hash(i + 8)) % 1;
    if (gone < 0.5) dab(x + (hash(i * 5 + Math.floor(age * 2.2 + hash(i + 8))) - 0.5) * s.size * 3, z, tall + off * s.height * 0.35, s.size * 0.55 * (1 - off), 0.7 - off * 0.4);
  }
};

/** An unbroken curtain of flame round a circle, with `count` waves running along it. */
const wall: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const gone = burnedOut(s, u);
  const up = easeOut(age / 0.18) * (1 + 0.6 * clamp01(1 - age / 0.4));
  const columns = Math.max(16, Math.ceil((TAU * s.radius) / (s.size * 0.95)));
  for (let c = 0; c < columns; c++) {
    const turn = (c / columns) * TAU;
    // Gaps open as it dies, a few neighbours at a time.
    if (gone > 0 && 0.5 + 0.3 * Math.sin(turn * 5 + 2) + 0.2 * Math.sin(turn * 13) < gone) continue;
    const wave = 0.65 + 0.25 * Math.sin(turn * s.count + age * 7) + 0.18 * Math.sin(turn * (s.count * 2 + 3) - age * 11) + 0.15 * hash(c * 3 + frame * 7);
    const high = s.height * wave * up * (1 - gone * 0.5);
    const rows = Math.max(2, Math.ceil(high / (s.size * 0.9)));
    const x = Math.cos(turn) * s.radius;
    const z = Math.sin(turn) * s.radius;
    for (let row = 0; row < rows; row++) {
      const t = row / (rows - 1);
      dab(x + Math.sin(age * 13 + c + row) * t * s.size * 0.5, z, 1 + high * t, s.size * (1.05 - t * 0.6), clamp01((row === 0 ? 0.55 : 0.9) - t * 0.65 - gone * 0.4), t < 0.65 && gone === 0);
    }
  }
};

/** Ribbons that climb from a circle and bend in to meet overhead. `spin` twists them round, `height` is where they meet. */
const cage: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const gone = burnedOut(s, u);
  const reached = easeOut(age / 0.3);
  const steps = Math.ceil((s.radius + s.height) / (s.size * 0.8));
  for (let i = 0; i < s.count; i++) {
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      if (t > reached || t < gone * 1.15 - 0.1) continue;
      const turn = (i / s.count) * TAU + t * (s.spin ?? 1.2);
      const out = s.radius * Math.cos(t * 1.45);
      // Brighter beads run up each ribbon.
      const bead = Math.max(0, 1 - Math.abs(((t - age * 1.6 + i * 0.21) % 1 + 1) % 1 - 0.5) * 7);
      const r = s.size * (1.15 - t * 0.55 + bead * 0.45) * (0.85 + 0.3 * hash(k * 3 + frame * 5 + i)) * (1 - gone * 0.5);
      dab(Math.cos(turn) * out, Math.sin(turn) * out, 1 + s.height * Math.sin(t * 1.45), r, clamp01(0.4 + bead * 0.55 + (k === steps ? 0.4 : 0) - gone * 0.4), gone === 0);
    }
  }
};

/** Balls of fire falling on a circle's edge one after another, over `spin` seconds. */
const rain: Collect = (s, _u, age, dab) => {
  const frame = flicker(age);
  const FALL = 0.2;
  for (let i = 0; i < s.count; i++) {
    const t = (age - (i / s.count) * (s.spin ?? 0.2)) / FALL;
    if (t < 0 || t > 2) continue;
    const turn = (i / s.count) * TAU - Math.PI / 2;
    const x = Math.cos(turn) * s.radius;
    const z = Math.sin(turn) * s.radius;
    if (t < 1) {
      for (let k = 0; k < 12; k++) {
        const heat = k / 11;
        const at = t - (1 - heat) * 0.4;
        if (at < 0) continue;
        const high = s.height * (1 - at * at);
        dab(x - high * 0.22, z, 2 + high, s.size * (0.25 + 0.9 * heat) * (0.85 + 0.3 * hash(k + frame * 3 + i)), heat);
      }
      continue;
    }
    // Where it strikes, a splash that jumps up and out.
    const out = easeOut(t - 1);
    for (let k = 0; k < 9; k++) {
      const way = (k / 9) * TAU + i;
      dab(x + Math.cos(way) * out * s.size * 5, z + Math.sin(way) * out * s.size * 5, 1 + Math.sin(out * 3.1) * s.size * 3, s.size * (1.1 - out * 0.8), 1 - out * 0.8);
    }
  }
};

/**
 * Snakes like the one in flight, as long for their thickness, that leap up from
 * the edge and plunge into the middle. `count` of them, winding `spin` turns on
 * the way, `height` at their highest.
 */
const dive: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const long = s.size * (SNAKE_LONG / SNAKE_SIZE);
  const STEPS = 48;
  for (let i = 0; i < s.count; i++) {
    const from = Math.PI + (i / s.count) * TAU;
    // The way from where it leaves the ground to where it strikes, and how far along each point of it is.
    const way: Spot[] = [];
    const gone: number[] = [];
    for (let k = 0; k <= STEPS; k++) {
      const t = k / STEPS;
      const turn = from + t * (s.spin ?? 0) * TAU;
      const out = s.radius * (1 - t * t);
      way.push([Math.cos(turn) * out, Math.sin(turn) * out, 2 + s.height * Math.sin(Math.PI * t ** 0.85)]);
      gone.push(k === 0 ? 0 : gone[k - 1] + Math.hypot(way[k][0] - way[k - 1][0], way[k][1] - way[k - 1][1], way[k][2] - way[k - 1][2]));
    }
    const whole = gone[STEPS];
    /** The spot this far along the way; before its start and past its end it goes straight on. */
    const spot = (far: number): Spot => {
      let k = 1;
      while (k < STEPS && gone[k] < far) k++;
      const t = (far - gone[k - 1]) / Math.max(0.001, gone[k] - gone[k - 1]);
      return [0, 1, 2].map((n) => way[k - 1][n] + (way[k][n] - way[k - 1][n]) * t) as Spot;
    };
    const nose = u * (whole + long);
    const striking = clamp01((nose - whole * 0.4) / (whole * 0.3)) * (1 - clamp01((nose - whole * 0.9) / (whole * 0.1)));
    snake(age, dab, {
      size: s.size,
      long,
      at: (back) => spot(nose - back),
      gape: 0.6 + striking * 2.2,
      shows: (back) => nose - back >= 0 && nose - back <= whole,
    });
    // Where it breaks out of the ground, and where it goes into it.
    for (const [end, burning] of [[0, nose > 0 && nose < long], [whole, nose > whole && nose < whole + long]] as const) {
      if (!burning) continue;
      const [f, a] = spot(end);
      for (let n = 0; n < 10; n++) {
        const turn = (n / 10) * TAU + hash(n + frame) * 0.6;
        const out = s.size * (0.8 + hash(n * 3 + frame) * 1.2);
        dab(f + Math.cos(turn) * out, a + Math.sin(turn) * out, 1 + hash(n + frame * 7) * s.size, s.size * 0.4, 0.55 + 0.35 * hash(n + 5));
      }
    }
  }
};

/** 0 to 1 between `a` and `b`, eased at both ends. */
const smooth = (a: number, b: number, n: number) => {
  const t = clamp01((n - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Grows in at the start of a run and shrinks away at its end, so a dab that starts again doesn't pop. */
const ends = (t: number, grow = 0.12, shrink = 0.12) => smooth(0, grow, t) * (1 - smooth(1 - shrink, 1, t));
/** For a held shape, a rate that goes a whole number of times into its duration, so the Forge's loop has no seam. */
const looped = (s: EmberShape, perSec: number) => (s.hold === undefined ? perSec : Math.max(1, Math.round(perSec * s.duration)) / s.duration);
/** Its own clock, which runs `faster` times quicker by the end, unless it is held. */
const pace = (s: EmberShape, age: number, faster: number) => (s.hold === undefined && !s.repeat ? age + (faster * age * age) / (2 * s.duration) : age);
/** How open a well is, and how far it has closed on itself at its end. Held ones never close; paired ones only as they meet. */
function wellLife(s: EmberShape, u: number): [open: number, shut: number] {
  const open = easeOut(u / 0.16);
  if (s.hold !== undefined || s.repeat) return [open, 0];
  const from = s.apart ? 0.9 : 0.68;
  return [open, clamp01((u - from) / (1 - from)) ** 2];
}

/**
 * A whirlpool of fire. Arms of flame run in along the ground and climb as they
 * near the eye, where a twisting column rises; short flames stand round the rim,
 * leaning in. Unless held, it speeds up and closes on itself at the end. `height`
 * is the column's, `spin` how far the arms curl.
 */
const maelstrom: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const [open, shut] = wellLife(s, u);
  const time = pace(s, age, 2.5);
  const reach = s.radius * (0.45 + 0.55 * open) * (1 - 0.88 * shut);
  const turn0 = TAU * looped(s, 0.4) * time;
  const flow = looped(s, 0.7) * time;
  const spin = s.spin ?? 3;
  // Enough dabs that an arm is one unbroken ribbon.
  const ARM = Math.ceil((s.radius * (1 + spin * 0.45)) / (s.size * 0.62));
  for (let i = 0; i < s.count; i++) {
    for (let k = 0; k < ARM; k++) {
      // 0 at the rim, 1 in the eye; each dab runs in and starts again, too small to see.
      const t = (k / ARM + flow + i * 0.13) % 1;
      const fade = ends(t, 0.2, 0.25) * open;
      const turn = (i / s.count) * TAU + turn0 + spin * t ** 1.25;
      const out = reach * (1 - t) ** 0.9 + s.size * 0.4;
      const x = Math.cos(turn) * out;
      const z = Math.sin(turn) * out;
      const y = 1 + s.height * 0.3 * t ** 2;
      const r = s.size * (0.75 + 0.6 * (1 - t)) * fade * (0.9 + 0.2 * hash(k * 3 + i * 17 + frame * 7));
      const heat = clamp01(0.14 + 0.5 * t + shut * 0.35);
      dab(x, z, y, r, heat);
      // A hotter seam along its top.
      if (k % 2 === 0) dab(x, z, y + r * 0.45, r * 0.6, clamp01(heat + 0.42));
      // Flames lick up off the arm, leaning back the way it turns.
      if ((k + i * 2) % 4) continue;
      const lick = 0.7 + 0.6 * hash(k * 5 + i + frame * 3);
      for (let n = 1; n <= 4; n++) {
        const lean = n * r * 0.4;
        dab(x + Math.sin(turn) * lean, z - Math.cos(turn) * lean, y + n * r * (0.5 + 0.7 * t) * lick, r * (0.95 - n * 0.2), clamp01(heat + 0.25 - n * 0.08));
      }
    }
  }
  // The column rising out of the eye: two strands twisting round each other.
  const tall = s.height * (0.55 + 0.45 * open) * (1 + 0.6 * shut);
  const PUFFS = Math.max(8, Math.ceil(tall / (s.size * 0.5)));
  const rise = looped(s, 1.2) * time;
  for (let j = 0; j < PUFFS; j++) {
    const t = (j / PUFFS + rise) % 1;
    const fade = ends(t, 0.08, 0.4) * open;
    const twist = TAU * looped(s, 1.1) * time + t * 6;
    const wide = s.size * (0.6 + t * 1.6) * (1 - shut * 0.5);
    for (const side of [0, Math.PI]) {
      dab(Math.cos(twist + side) * wide, Math.sin(twist + side) * wide, 2 + t * tall, s.size * (1.5 - t * 0.8) * fade, clamp01(1 - t * 0.7 + shut * 0.3), t < 0.25);
    }
  }
  dab(0, 0, 2.5, s.size * (1.6 + shut * 1.2) * open, 1, true);
  // The rim: a low ragged wall of flame, leaning in as if pulled.
  const RIM = Math.max(16, Math.round((TAU * s.radius) / (s.size * 1.4)));
  const beat = TAU * looped(s, 0.8) * time;
  // Held, the rim and the embers stay put, as a slow turn can't come round in time for the Forge's loop.
  const slow = s.hold === undefined ? turn0 : 0;
  for (let c = 0; c < RIM; c++) {
    const turn = (c / RIM) * TAU + slow * 0.25;
    const ragged = 0.55 + 0.25 * Math.sin(turn * 5 + beat) + 0.2 * Math.sin(turn * 11 - beat * 2 + 1);
    const high = s.size * (0.8 + 3 * ragged) * (1 - shut * 0.6);
    for (let n = 0; n < 3; n++) {
      const out = reach + s.size * 0.5 - n * high * 0.28;
      dab(Math.cos(turn) * out, Math.sin(turn) * out, 1 + n * high * 0.42, s.size * (0.95 - n * 0.25) * open, clamp01(0.18 + n * 0.22 * ragged + shut * 0.3));
    }
  }
  // Embers drawn in from beyond the rim.
  for (let j = 0; j < 12; j++) {
    const t = (j / 12 + looped(s, 0.55) * time + hash(j) * 0.5) % 1;
    const turn = j * 2.4 + slow * 0.6 + t * 1.4;
    const out = reach * (1.55 - 0.55 * t);
    dab(Math.cos(turn) * out, Math.sin(turn) * out, 2 + hash(j + 4) * s.size * 2, s.size * 0.45 * ends(t, 0.3, 0.3) * open, 0.75);
  }
};

/**
 * A fire tornado: a throat that widens as it climbs, its bands of heat winding
 * up it as it turns, fed by arms that run in along the ground. Unless held, it
 * pulls tighter and taller at the end. `count` is the arms, `spin` how steep the bands wind.
 */
const funnel: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const [open, shut] = wellLife(s, u);
  const time = pace(s, age, 2);
  const reach = s.radius * (0.4 + 0.6 * open) * (1 - 0.85 * shut);
  const tall = s.height * (0.3 + 0.7 * open) * (1 + 0.4 * shut);
  const turn0 = TAU * looped(s, 0.9) * time;
  const neck = s.size * 1.2;
  const mouth = (s.size * 1.6 + s.height * 0.24) * (0.6 + 0.4 * open) * (1 - shut * 0.45);
  const rows = Math.max(6, Math.ceil(s.height / s.size));
  const ring = Math.max(8, Math.ceil((TAU * (s.size * 1.6 + s.height * 0.24)) / (s.size * 1.5)));
  const rise = looped(s, 0.9) * time;
  for (let j = 0; j < rows; j++) {
    // Rows climb, swelling in at the foot and thinning away at the top.
    const t = (j / rows + rise) % 1;
    const fade = ends(t, 0.06, 0.3) * open;
    const wide = neck + (mouth - neck) * t ** 1.4 + Math.sin(t * 7 - turn0 * 0.5) * s.size * 0.35 * t;
    const sway = Math.sin(t * 4 + turn0 * 0.5) * s.size * 1.2 * t;
    const r = s.size * (0.75 + 0.5 * t) * fade;
    for (let m = 0; m < ring; m++) {
      const a = (m / ring) * TAU + turn0 + t * 2;
      // Bands of heat wound round it, and the side towards the light brighter.
      const band = Math.max(0, Math.sin(a * 2 - t * (s.spin ?? 7))) ** 4;
      const lit = 0.5 - 0.5 * Math.cos(a);
      const heat = clamp01(0.08 + 0.2 * lit + 0.85 * band * (1 - t * 0.3) + shut * 0.25);
      dab(Math.cos(a) * wide + sway, Math.sin(a) * wide, 2 + t * tall + hash(m + j * 7 + frame * 3) * s.size * 0.5, r, heat, t < 0.75);
    }
  }
  // Arms running in along the ground to its foot.
  const ARM = Math.ceil((s.radius * 1.6) / (s.size * 0.55));
  const flow = looped(s, 0.8) * time;
  for (let i = 0; i < s.count; i++) {
    for (let k = 0; k < ARM; k++) {
      const t = (k / ARM + flow + i * 0.17) % 1;
      const turn = (i / s.count) * TAU + turn0 * 0.5 + 2.6 * t ** 1.3;
      const out = neck + (reach - neck) * (1 - t) ** 1.2;
      const r = s.size * (0.55 + 0.5 * (1 - t)) * ends(t, 0.2, 0.15) * open;
      dab(Math.cos(turn) * out, Math.sin(turn) * out, 1 + t * 2.5, r, clamp01(0.15 + 0.55 * t + shut * 0.3));
      if (k % 2 === 0) dab(Math.cos(turn) * out, Math.sin(turn) * out, 1.4 + t * 2.5 + r * 0.4, r * 0.55, clamp01(0.55 + 0.4 * t));
    }
  }
  dab(0, 0, 2, s.size * 1.5 * open, 1, true);
};

/**
 * Flames stand up round the rim, then are torn off one at a time and dragged in,
 * curling, to vanish in the eye. `count` is how many, `spin` how far they curl.
 */
const drain: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const [open, shut] = wellLife(s, u);
  const time = pace(s, age, 3);
  const reach = s.radius * (0.5 + 0.5 * open) * (1 - 0.85 * shut);
  // Held, it stays put, as a slow turn can't come round in time for the Forge's loop.
  const turn0 = s.hold === undefined ? TAU * 0.15 * time : 0;
  const go = looped(s, 0.8) * time;
  const waver = TAU * looped(s, 3) * time;
  const TAIL = 16;
  for (let i = 0; i < s.count; i++) {
    const p = (go + (i * 0.618) % 1) % 1;
    const home = (i / s.count) * TAU + hash(i + 5) * 0.4 + turn0;
    // It stands and grows, then goes: q is below 0 while it stands.
    const q = (p - 0.35) / 0.65;
    const grow = smooth(0, 0.35, p);
    const high = s.size * (2.5 + s.height / s.size * 0.25) * grow * (0.85 + 0.3 * hash(i + 9));
    // n runs from its tip, which leads, to its foot, which is widest.
    for (let n = 0; n < TAIL; n++) {
      const along = n / (TAIL - 1);
      const x = q - n * 0.03;
      const travel = clamp01(x) ** 1.4;
      const turn = home + (s.spin ?? 2.5) * travel;
      // Standing, its tip already leans in towards the eye.
      const out = reach * (1 - travel * 0.97) - high * 0.45 * (1 - along) * (1 - travel);
      const wave = Math.sin(waver + n * 0.9 + i * 2) * s.size * 0.45 * (1 - along);
      const y = 1 + high * (1 - along) * (1 - travel * 0.75);
      const r = s.size * (0.35 + 0.85 * along ** 0.7) * grow * (1 - smooth(0.75, 1, x)) * open * (0.9 + 0.2 * hash(n + i * 5 + frame * 3));
      dab(Math.cos(turn) * out - Math.sin(turn) * wave, Math.sin(turn) * out + Math.cos(turn) * wave, y, r, clamp01(0.3 + 0.35 * (1 - along) + 0.4 * travel + shut * 0.3));
    }
  }
  dab(0, 0, 2.5, s.size * (1.4 + shut * 1.3) * open, 1, true);
  dab(0, 0, 2 + s.size * 1.5, s.size * 1.1 * open, 0.85);
};

/**
 * Rings of flame that close on the middle one after another, slow then fast,
 * leaning in and burning hotter as they go, while the middle swells. `count` is the rings.
 */
const implode: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const rings = Math.max(1, s.count);
  const columns = Math.max(16, Math.ceil((TAU * s.radius) / (s.size * 1.4)));
  for (let k = 0; k < rings; k++) {
    // Each ring starts a little after the one before, and all of them arrive at the end.
    const start = (k / rings) * 0.55;
    const t = clamp01((u - start) / (1 - start));
    if (t <= 0) continue;
    const near = t ** 2.4;
    const out = s.radius * (1 - near) + s.size * 0.5;
    const show = smooth(0, 0.12, t) * (1 - smooth(0.92, 1, t));
    const high = s.height * (0.15 + 0.35 * near) * (1 - k * 0.12);
    const twist = (k % 2 ? -1 : 1) * near * 1.2 + k * 0.7;
    for (let c = 0; c < columns; c++) {
      const turn = (c / columns) * TAU + twist;
      const ragged = 0.6 + 0.25 * Math.sin(turn * 6 + k * 2 + frame * 0.7) + 0.15 * Math.sin(turn * 13 - frame * 1.3);
      const h = high * ragged;
      for (let n = 0; n < 3; n++) {
        const at = Math.max(0, out - n * h * 0.25);
        dab(Math.cos(turn) * at, Math.sin(turn) * at, 1 + n * h * 0.45, s.size * (1 - n * 0.25) * show, clamp01(0.2 + 0.5 * near + n * 0.12));
      }
    }
  }
  // What repeats keeps its middle the same, so it doesn't jump when it starts again.
  const swell = s.repeat ? 0.6 : u * u;
  dab(0, 0, 2 + s.size, s.size * (0.6 + 2.2 * swell), clamp01(0.6 + swell), true);
};

/** Arms of flame flung out from the middle in a spiral, climbing and burning out: a well undone. */
const unwind: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const head = easeOut(u * 1.5);
  const N = 26;
  for (let i = 0; i < s.count; i++) {
    for (let j = 0; j < N; j++) {
      const t = j / (N - 1);
      const at = head - t * 0.5;
      if (at < 0) continue;
      const turn = (i / s.count) * TAU + (s.spin ?? 2.5) * at;
      const out = s.radius * at;
      const x = Math.cos(turn) * out;
      const z = Math.sin(turn) * out;
      const y = 2 + s.height * Math.sin(at * 2.2) * 0.7 + u * u * s.height * 0.4;
      const left = clamp01((1 - u) * 1.8 - t * 0.5);
      const r = s.size * (1.1 - t * 0.7) * Math.sqrt(left) * (0.85 + 0.3 * hash(j * 3 + i * 11 + frame * 5));
      const heat = clamp01(1.15 - u * 1.2 - t * 0.55);
      dab(x, z, y, r, heat, t < 0.3 && u < 0.4);
      if (j % 3 || left < 0.3) continue;
      for (let n = 1; n <= 2; n++) dab(x, z, y + n * r * 0.6, r * (0.7 - n * 0.2), heat * 0.9);
    }
  }
};

/** A rope of fire arched between two points `radius` to each side, that close in as u cubed. Heat runs down it to the middle. */
const tether: Collect = (s, u, age, dab) => {
  const gap = s.radius * (1 - u ** 3);
  const show = easeOut((u - 0.08) / 0.3);
  if (show <= 0 || gap < 1) return;
  const steps = Math.max(4, Math.ceil((gap * 2) / (s.size * 0.7)));
  const run = TAU * looped(s, 2.5) * age;
  for (let k = 0; k <= steps; k++) {
    const side = (k / steps) * 2 - 1;
    const bead = Math.max(0, Math.sin(Math.abs(side) * 9 + run));
    const arch = s.height * (gap / s.radius) * (1 - side * side);
    const sway = Math.sin(side * 4 - run * 0.7) * s.size * 0.5 * (1 - side * side);
    dab(sway, side * gap, 3 + arch, s.size * (0.55 + 0.45 * bead) * show * (0.7 + 0.3 * (1 - side * side)), 0.5 + 0.5 * bead);
  }
};

/** Half a hooded mage's width at each height (0 the hem, 1 the hood's tip), as a part of the hem's: robe, shoulders, neck, hood. */
const MAGE: [number, number][] = [[0, 1], [0.25, 0.78], [0.45, 0.66], [0.56, 0.8], [0.62, 0.64], [0.66, 0.5], [0.72, 0.6], [0.8, 0.58], [0.88, 0.42], [0.95, 0.22], [1, 0.06]];
function mageWidth(t: number): number {
  for (let k = 1; k < MAGE.length; k++) {
    const [t1, w1] = MAGE[k];
    if (t > t1) continue;
    const [t0, w0] = MAGE[k - 1];
    return w0 + ((w1 - w0) * (t - t0)) / (t1 - t0);
  }
  return 0;
}

/** How a figure of fire burns: whole, as a charred shell that fills again, as a ghost with a tail, or as a small mark that repeats each `MARK_SEC`. */
type MageLook = 'burn' | 'husk' | 'wraith' | 'mark';

/** A Recall mark is shown again each half second, so what it does must come round in exactly that time. */
const MARK_SEC = 0.5;
/** A rate that comes round a whole number of times each `MARK_SEC`. */
const marked = (perSec: number) => Math.max(1, Math.round(perSec * MARK_SEC)) / MARK_SEC;
/** How much of a mark is left: it shrinks away over its last tenth of a second, under the next one if there is one. */
const markLeft = (s: EmberShape, age: number) => 1 - smooth(s.duration - 0.1, s.duration, age);

/**
 * A hooded mage made of fire, facing the camera (lay it `upright`). Bands of heat
 * climb it, its edges lick, and flames stand up off its shoulders and hood and are
 * torn away, whipping. Unless held, it swells and burns white over its last third,
 * to go up as it ends. `radius` is half its hem, `count` the flames torn off, `spin` how hard they whip.
 */
function mage(s: EmberShape, u: number, age: number, dab: Dab, look: MageLook): void {
  const mark = look === 'mark';
  const frame = flicker(age);
  const rate = mark ? marked : (n: number) => n;
  const held = s.hold !== undefined || mark;
  const end = held ? 0 : smooth(0.6, 1, u) ** 1.5;
  const fresh = held ? 0 : 1 - smooth(0, 0.3, age);
  const left = mark ? markLeft(s, age) : 1;
  const tall = s.height * (1 + end * 0.1);
  const half = s.radius * (1 + end * 0.15);
  const lift = look === 'wraith' ? 4 + Math.sin(TAU * rate(1) * age) * 1.5 : 0;
  // It shakes as it is about to go.
  const shake = end * (hash(frame * 3) - 0.5) * s.size * 0.8;
  const climb = rate(1.4) * age;
  // A charred shell fills again from the feet, and is all alight by the end.
  const fill = look === 'husk' ? smooth(0.22, 0.95, u) * 1.15 - 0.08 : 2;
  const crusted = (t: number) => look === 'husk' && t > fill && u > 0.06 + (1 - t) * 0.14;
  const lean = (t: number) => (t > 0.8 ? -(((t - 0.8) / 0.2) ** 1.6) * half * 0.6 : 0);
  const tail = (t: number) => (look === 'wraith' ? Math.sin(t * 7 - TAU * rate(1.3) * age) * half * 0.55 * (1 - smooth(0, 0.5, t)) : 0);
  const width = (t: number) => mageWidth(t) * half * (look === 'wraith' ? 0.25 + 0.75 * smooth(0, 0.45, t) : 1);
  const rows = Math.ceil(tall / (s.size * 0.6));
  const ripple = (t: number) => Math.sin(TAU * (t * 1.3 - rate(1.5) * age)) * s.size * 0.3 * t;
  // The face is a hole in the hood, so the outline shows dark through it.
  const FACE = 0.775;
  const faceX = lean(FACE) + tail(FACE) + ripple(FACE) + shake;
  const faceY = lift + 1 + tall * FACE;
  const faceW = half * 0.3;
  const faceH = tall * 0.07;
  const inFace = (x: number, y: number, pad: number) => ((x - faceX) / (faceW + pad)) ** 2 + ((y - faceY) / (faceH + pad)) ** 2 < 1;
  for (let row = 0; row < rows; row++) {
    const t = row / (rows - 1);
    const w = width(t);
    const mid = lean(t) + tail(t) + ripple(t) + shake;
    const y = lift + 1 + tall * t;
    const cols = Math.max(1, Math.round((w * 2) / (s.size * 0.8)));
    const crust = crusted(t);
    for (let c = 0; c <= cols; c++) {
      const side = cols === 1 ? 0 : (c / cols) * 2 - 1;
      const x = side * w;
      const edge = Math.abs(side);
      const flick = hash(row * 13 + c * 7 + frame * 3);
      const band = 0.5 + 0.5 * Math.sin(TAU * (t * 2.2 - climb) + x * 0.35);
      // Dark at the rim, orange through the body, with yellow bands climbing a hotter core.
      let heat = 0.14 + 0.24 * smooth(1, 0.55, edge) + 0.12 * smooth(0.6, 0, edge) * (1 - t * 0.6) + 0.2 * band * (1 - edge) + 0.45 * end + 0.3 * fresh;
      if (crust) {
        // Charred, with cracks that glow.
        const vein = Math.abs(Math.sin(x * 1.1 + t * 11 + Math.sin(x * 0.7 + t * 23) * 1.6));
        heat = vein < 0.2 ? 0.55 + 0.25 * Math.sin(age * 9 + t * 5) : 0.04;
      } else if (look === 'husk' && t > fill - 0.08) heat += 0.4;
      const r = s.size * (1 - edge * 0.25) * (0.9 + 0.2 * flick) * left;
      const lifted = y + (crust ? 0 : flick * s.size * 0.35);
      if (inFace(mid + x, lifted, r)) continue;
      // As a mark it is a dim ghost, half seen through.
      dab(mid + x, 0, lifted, r, clamp01(mark ? heat * 0.7 : heat), !mark && (crust || t < 0.86));
      // The edges lick outwards and up.
      if (crust || edge < 0.99 || (row + c + frame) % 3 === 0 || t > 0.6) continue;
      const lick = 0.6 + 0.6 * hash(row * 5 + c + frame * 7);
      for (let n = 1; n <= 3; n++) dab(mid + x + side * n * s.size * 0.3, 0, y + n * s.size * 0.55 * lick, r * (0.8 - n * 0.2), clamp01(heat - n * 0.08), mark);
    }
  }
  // Specks too small to show any fire, only their dark outline, fill the face; two eyes burn in it.
  for (let fy = -faceH; fy <= faceH; fy += 0.9) {
    for (let fx = -faceW; fx <= faceW; fx += 0.9) if (inFace(faceX + fx, faceY + fy, 0.2)) dab(faceX + fx, 1, faceY + fy, 0.26, 0, true);
  }
  for (const side of [-1, 1]) dab(faceX + side * faceW * 0.48, 1.5, faceY + faceH * 0.1, s.size * 0.38 * left, crusted(FACE) ? 0.7 : 1, true);
  // A flame stands off the hood's tip, leaning back.
  if (!crusted(1)) {
    const flare = s.size * (2 + 0.8 * Math.sin(TAU * rate(2.5) * age) + end * 3);
    for (let n = 1; n <= 5; n++) {
      const k = n / 5;
      const x = lean(1) + tail(1) + ripple(1) + shake - k * flare * 0.45 + Math.sin(TAU * rate(3) * age + n) * k * s.size * 0.4;
      dab(x, 0.5, lift + 1 + tall + k * flare, s.size * (0.8 - 0.12 * n) * left, clamp01(0.6 - k * 0.25 + end * 0.3), mark);
    }
  }
  // The hem licks the ground.
  if (look !== 'wraith') {
    for (let i = 0; i < 6; i++) {
      const beat = age * rate(3.2) + hash(i) ;
      const high = s.size * (1.6 + 1.3 * Math.sin(TAU * beat)) * (1 + end);
      const x = ((i + 0.5) / 6) * 2 - 1;
      for (let n = 0; n < 3; n++) dab(x * half * 1.1 + shake, 2, 0.8 + n * high * 0.4, s.size * (0.75 - n * 0.2) * left, clamp01(0.55 - n * 0.1 + end * 0.3), mark);
    }
  }
  // Flames torn off its shoulders and hood, whipping as they fly.
  const TAIL = 10;
  const speed = rate(1.5) * (1 + end * 0.8);
  for (let i = 0; i < s.count; i++) {
    const q = age * speed + i * 0.618;
    const cycle = Math.floor(q);
    const p = q - cycle;
    const side = i % 2 ? 1 : -1;
    const from = 0.15 + 0.45 * hash(i * 7 + cycle * 13);
    if (crusted(from)) continue;
    const baseX = side * width(from) + lean(from) + tail(from) + shake;
    const baseY = lift + 1 + tall * from;
    // It stands up off the figure for a third of its time, then is torn away.
    const grow = smooth(0, 0.3, p);
    const travel = clamp01((p - 0.3) / 0.7);
    const high = s.size * (2.4 + hash(i + cycle) * 1.5) * grow;
    const whip = s.spin ?? 2;
    const path = (tau: number): [number, number] => {
      if (tau <= 0) return [baseX + side * (1 + tau / 0.25) * s.size * 0.4, baseY + (1 + tau / 0.25) * high];
      const out = half * 1.6 * tau ** 1.1;
      return [baseX + side * (s.size * 0.4 + out) + Math.sin(tau * 6 + i * 2) * s.size * whip * tau, baseY + high + tall * 0.45 * tau - tall * 0.12 * tau * tau];
    };
    for (let n = 0; n < TAIL; n++) {
      const along = n / (TAIL - 1);
      const [x, y] = path(travel - along * 0.25);
      const r = s.size * (0.25 + 0.55 * along) * grow * (1 - smooth(0.5, 1, travel)) * (1 + end * 0.3) * left;
      dab(x, 0.5, y, r, clamp01(0.95 - along * 0.4 + end * 0.2), mark);
    }
  }
}

const effigy: Collect = (s, u, age, dab) => mage(s, u, age, dab, 'burn');
const husk: Collect = (s, u, age, dab) => mage(s, u, age, dab, 'husk');
const wraith: Collect = (s, u, age, dab) => mage(s, u, age, dab, 'wraith');
const shade: Collect = (s, u, age, dab) => mage(s, u, age, dab, 'mark');

/** The figure with two fainter copies of it either side, a step behind in time, that close on it and are gone into it as it ends. */
const echoes: Collect = (s, u, age, dab) => {
  const gap = s.radius * 3 * (1 - u) ** 1.4;
  const faint = 0.4 + 0.4 * u;
  const ghost = { ...s, count: 0 };
  for (const side of [-1, 1]) {
    mage(ghost, u, age + side * 0.37 + 1, (f, a, y, r, heat) => dab(f + side * gap, a - 1, y, r, heat * faint), 'burn');
  }
  mage(s, u, age, dab, 'burn');
};

/**
 * Burning ground along a way. The game lays it down as pieces in a row, so what
 * is in a piece is placed by where it is along that way (`at`): pieces that
 * overlap paint the same flames in the same places and join into one strip.
 * `radius` is half a piece's length, `height` its flames', `count` flames to each 20 units.
 */
interface Strip {
  s: EmberShape;
  at: Place;
  dab: Dab;
  /** 1 while it burns, down to 0 as it dies. */
  burn: number;
  /** 1 as the hero goes past, 0 soon after. */
  wake: number;
  /** Half how wide it is. */
  wide: number;
  seed: number;
}

function strip(s: EmberShape, age: number, at: Place, dab: Dab): Strip {
  const held = s.hold !== undefined;
  return {
    s,
    at,
    dab,
    burn: held ? 1 : 1 - smooth(s.duration - 1, s.duration, age),
    wake: held ? 0 : 1 - smooth(0, 0.5, age),
    wide: s.radius * 0.85,
    seed: Math.round(at.across * 0.5) * 7.31,
  };
}

/** Calls `each` for every spot on a lattice `gap` apart along the way that falls in this piece, with its number and how far ahead of the piece's middle it is. */
function along(st: Strip, gap: number, each: (k: number, ahead: number) => void): void {
  const first = Math.ceil((st.at.along - st.s.radius) / gap);
  const last = Math.floor((st.at.along + st.s.radius) / gap);
  for (let k = first; k <= last; k++) each(k, k * gap - st.at.along);
}

/** Glowing coals over the ground it covers. */
function coals(st: Strip, age: number, heat: number): void {
  const { s, dab } = st;
  const gap = s.size * 1.3;
  along(st, gap, (k, ahead) => {
    for (let j = 0; j < 3; j++) {
      const n = k * 3 + j + st.seed;
      // Strewn, not in rows: most dull, a few bright, each glowing and dimming in its own time.
      const across = (hash(n * 3) * 2 - 1) * st.wide * (0.75 + 0.25 * hash(n + 7));
      const hot = hash(n + 11) ** 3;
      const glow = 0.5 + 0.5 * Math.sin(TAU * (hash(n) + age * (0.5 + hash(n + 2) * 0.7)));
      const r = s.size * (0.55 + 0.7 * hash(n + 4)) * (0.6 + 0.4 * st.burn);
      dab(ahead + (hash(n + 9) - 0.5) * gap * 1.6, across, 0.4, r, clamp01((heat * 0.5 + hot * 0.55 + 0.12 * glow) * (0.3 + 0.7 * st.burn) + 0.25 * st.wake));
    }
  });
}

/** Tongues of flame that rise, flicker and die in their own time, each lit again somewhere near. */
function flames(st: Strip, age: number, where: (n: number) => number, tall = 1): void {
  const { s, dab } = st;
  const gap = 20 / Math.max(1, s.count);
  const frame = flicker(age);
  along(st, gap, (k, ahead) => {
    const n = k + st.seed;
    const period = 0.5 + 0.4 * hash(n * 3);
    const q = age / period + hash(n + 5);
    const cycle = Math.floor(q);
    const p = q - cycle;
    const m = n * 11 + cycle * 7;
    const x = ahead + (hash(m) - 0.5) * gap * 0.9;
    const across = where(m);
    const high = s.height * tall * (0.55 + 0.6 * hash(m + 3)) * ends(p, 0.25, 0.45) * (0.25 + 0.75 * st.burn) * (1 + st.wake * 0.7);
    if (high < s.size * 0.5) return;
    const lean = (s.spin ?? 1) * st.wake;
    for (let t = 0; t <= 1.001; t += 0.2) {
      const waver = Math.sin(TAU * p * 2 + t * 3 + n) * t * s.size * 0.6;
      const r = s.size * (1 - t) ** 0.7 * (0.85 + 0.3 * hash(m + frame * 3 + t * 9));
      dab(x + lean * t * high * 0.9 + waver, across, 0.5 + t * high * (1 - lean * 0.3), r, clamp01(0.95 - t * 0.65), t < 0.5);
    }
  });
}

/** Embers rising off it. */
function cinders(st: Strip, age: number, perUnit: number): void {
  const { s, dab } = st;
  along(st, 1 / perUnit, (k, ahead) => {
    const n = k + st.seed;
    const life = (age * (0.7 + hash(n) * 0.5) + hash(n + 1)) % 1;
    const across = (hash(n + 2) - 0.5) * 2 * st.wide;
    dab(ahead + Math.sin(life * 5 + n) * 2, across, 2 + life * s.height * 2, s.size * 0.4 * (1 - life) * st.burn, 0.9 - life * 0.5);
  });
}

/** Coals strewn over the way, with tongues of fire standing all over it. */
const brush: Collect = (s, _u, age, dab, at) => {
  const st = strip(s, age, at, dab);
  coals(st, age, 0.28);
  flames(st, age, (m) => (hash(m + 1) - 0.5) * 2 * st.wide * 0.85);
  cinders(st, age, 0.08);
};

/** Surges of flame that keep rolling along the way the hero went, over coals. */
const wake: Collect = (s, _u, age, dab, at) => {
  const st = strip(s, age, at, dab);
  coals(st, age, 0.22);
  const frame = flicker(age);
  const gap = s.size * 1.2;
  // Crests 70 units apart, rolling at 90 a second; each lifts the flames as it passes.
  along(st, gap, (k, ahead) => {
    const g = k * gap;
    const crest = ((g - age * 90) / 70) % 1;
    const behind = crest < 0 ? crest + 1 : crest;
    const swell = Math.max(smooth(0.8, 1, behind), 1 - smooth(0, 0.3, behind)) * (0.35 + 0.65 * st.burn);
    for (const j of [-1, 1]) {
      const n = k * 3 + j + st.seed;
      if (swell < 0.15 && hash(n + frame) < 0.6) continue;
      const across = j * st.wide * 0.6 + (hash(n) - 0.5) * st.wide * 0.4;
      const high = s.height * (0.12 + swell * (0.8 + 0.4 * hash(n + frame))) * (0.4 + 0.6 * st.burn);
      for (let t = 0; t <= 1.001; t += 0.25) {
        // They lean forwards, the way the crest rolls.
        dab(ahead + t * t * high * 0.6 * swell, across, 0.5 + t * high, s.size * (0.9 - t * 0.7), clamp01(0.45 + 0.5 * swell - t * 0.5), t < 0.4);
      }
    }
  });
  cinders(st, age, 0.06);
};

/** A crack of molten fire wandering along the way, flames licking out of it, coals either side. */
const fissure: Collect = (s, _u, age, dab, at) => {
  const st = strip(s, age, at, dab);
  coals(st, age, 0.2);
  const seam = (g: number) => st.wide * 0.4 * (Math.sin(g * 0.13 + st.seed) * 0.7 + Math.sin(g * 0.37 + st.seed * 2) * 0.3);
  const gap = s.size * 0.6;
  along(st, gap, (k, ahead) => {
    const g = k * gap;
    const pulse = 0.5 + 0.5 * Math.sin(g * 0.25 - age * 6);
    dab(ahead, seam(g), 0.6, s.size * (0.9 + 0.3 * pulse) * (0.5 + 0.5 * st.burn), clamp01(0.55 + 0.4 * pulse * st.burn + 0.3 * st.wake), true);
  });
  flames(st, age, (m) => seam(st.at.along) + (hash(m + 1) - 0.5) * st.wide * 0.5, 1.15);
  cinders(st, age, 0.08);
};

/** Low curtains of flame down both edges, marking how far it burns, with embers between. */
const hedge: Collect = (s, _u, age, dab, at) => {
  const st = strip(s, age, at, dab);
  coals(st, age, 0.18);
  const frame = flicker(age);
  const gap = s.size * 1.25;
  along(st, gap, (k, ahead) => {
    const g = k * gap;
    for (const side of [-1, 1]) {
      // Tongues of different heights, rising and falling as waves run along each edge, the two edges against each other.
      const wave = 0.15 + 0.55 * Math.max(0, Math.sin(g * 0.35 - age * 6 * side)) ** 1.5 + 0.35 * Math.max(0, Math.sin(g * 0.83 + age * 9 + side)) ** 2 + 0.15 * hash(k * 2 + side + frame * 7);
      const high = s.height * wave * (0.3 + 0.7 * st.burn) * (1 + st.wake * 0.5);
      const across = side * st.wide * (0.92 + 0.08 * Math.sin(g * 0.5));
      for (let t = 0; t <= 1.001; t += 0.25) {
        dab(ahead + Math.sin(age * 13 + k + t * 4) * t * s.size * 0.6, across, 0.5 + t * high, s.size * (1.1 - t * 0.8), clamp01((t === 0 ? 0.5 : 0.95) - t * 0.65), t < 0.5);
      }
    }
  });
  cinders(st, age, 0.1);
};

/** Ground cracked into plates by glowing seams, a few flames standing up through it. */
const scar: Collect = (s, _u, age, dab, at) => {
  const st = strip(s, age, at, dab);
  const gap = s.size * 0.9;
  along(st, gap, (k, ahead) => {
    const g = k * gap;
    for (let j = -4; j <= 4; j++) {
      const across = (j / 4) * st.wide;
      // Seams where either of two wavy sets of lines passes.
      const a = Math.abs(Math.sin(g * 0.21 + across * 0.12 + Math.sin(across * 0.3 + st.seed) * 1.2));
      const b = Math.abs(Math.sin(across * 0.33 - g * 0.06 + Math.sin(g * 0.17) * 1.5));
      const seam = Math.min(a, b) < 0.16;
      const glow = 0.5 + 0.5 * Math.sin(g * 0.2 + across * 0.3 - age * 4);
      // The ends of the strip are ragged.
      if (Math.abs(across) > st.wide * (0.8 + 0.2 * hash(k + j * 9))) continue;
      if (seam) dab(ahead, across, 0.4, s.size * 0.8, clamp01((0.55 + 0.4 * glow) * (0.35 + 0.65 * st.burn) + 0.3 * st.wake), st.burn > 0.5);
      // The plates between are only a dull glow, thinning away.
      else if ((k + j) % 2 === 0) dab(ahead, across, 0.3, s.size * 0.9, 0.06 * st.burn);
    }
  });
  flames(st, age, (m) => (hash(m + 1) - 0.5) * 2 * st.wide * 0.8, 0.8);
  cinders(st, age, 0.1);
};

/** A low ring of small flames that turns about a beating ember: Recall's mark. Comes round each half second. */
const hearth: Collect = (s, _u, age, dab) => {
  const left = markLeft(s, age);
  const n = Math.max(3, s.count);
  // One flame's step round each half second.
  const turn0 = (TAU / n) * (age / MARK_SEC);
  for (let i = 0; i < n; i++) {
    const turn = (i / n) * TAU + turn0;
    const beat = Math.sin(TAU * (age / MARK_SEC) + i * ((TAU * 2) / n));
    const high = s.height * (0.7 + 0.3 * beat);
    for (let t = 0; t <= 1.001; t += 0.25) {
      const lean = t * s.size * 0.8;
      dab(Math.cos(turn) * s.radius - Math.sin(turn) * lean, Math.sin(turn) * s.radius + Math.cos(turn) * lean, 0.6 + t * high, s.size * (1 - t * 0.65) * left, clamp01(0.85 - t * 0.45), true);
    }
  }
  const beat = Math.max(0, Math.sin(TAU * (age / MARK_SEC))) ** 3;
  dab(0, 0, 1.2, s.size * (1.1 + 0.5 * beat) * left, 0.6 + 0.4 * beat, true);
};

/** A small flame hovering over the spot, bobbing, shedding embers that fall to a glow on the ground. */
const wisp: Collect = (s, _u, age, dab) => {
  const left = markLeft(s, age);
  const frame = flicker(age);
  const ph = age / MARK_SEC;
  const y = s.height + Math.sin(TAU * ph) * s.size * 0.6;
  for (let k = 0; k < 7; k++) {
    const t = k / 6;
    const waver = Math.sin(TAU * ph * 2 + t * 3) * t * s.size * 0.5;
    dab(waver, 0, y + t * s.size * 2.6, s.size * (1 - t * 0.8) * (0.9 + 0.2 * hash(k + frame * 3)) * left, clamp01(1 - t * 0.6), true);
  }
  // Two embers fall each half second.
  for (let i = 0; i < 2; i++) {
    const t = (ph + i * 0.5) % 1;
    dab(Math.sin(TAU * (i * 0.37 + t)) * s.size * 0.8, 0, y - t * (y - 1), s.size * 0.35 * (1 - t * 0.5) * left, 0.85 - t * 0.4, true);
  }
  for (let i = 0; i < 6; i++) {
    const turn = (i / 6) * TAU + (TAU / 6) * ph;
    dab(Math.cos(turn) * s.radius, Math.sin(turn) * s.radius, 0.5, s.size * 0.6 * left, 0.4 + 0.15 * Math.sin(TAU * ph + i), true);
  }
};

/** A ring of embers on the ground with three marks pointing in, beads running round it. */
const sigil: Collect = (s, _u, age, dab) => {
  const left = markLeft(s, age);
  const ph = age / MARK_SEC;
  const beads = Math.max(6, s.count);
  for (let i = 0; i < beads; i++) {
    const turn = ((i + ph) / beads) * TAU;
    const bright = i % 4 === 0 ? 1 : 0;
    dab(Math.cos(turn) * s.radius, Math.sin(turn) * s.radius, 0.5, s.size * (0.7 + 0.3 * bright) * left, 0.45 + 0.4 * bright, true);
  }
  // Each chevron slides in towards the middle and starts again from the ring.
  for (let i = 0; i < 3; i++) {
    const turn = (i / 3) * TAU - Math.PI / 2;
    const t = ph % 1;
    const out = s.radius * (0.8 - 0.45 * t);
    const show = ends(t, 0.3, 0.3);
    for (let k = -2; k <= 2; k++) {
      const back = Math.abs(k) * s.size * 0.6;
      const side = k * s.size * 0.6;
      const f = out + back;
      dab(Math.cos(turn) * f - Math.sin(turn) * side, Math.sin(turn) * f + Math.cos(turn) * side, 0.6 + s.height * 0.1, s.size * 0.85 * show * left, 0.9 - Math.abs(k) * 0.12, true);
    }
  }
  dab(0, 0, 0.8, s.size * 0.8 * left, 0.6 + 0.3 * Math.sin(TAU * ph), true);
};

/** A thin thread of embers climbing out of a glowing spot. */
const beacon: Collect = (s, _u, age, dab) => {
  const left = markLeft(s, age);
  const ph = age / MARK_SEC;
  const n = Math.max(3, s.count);
  for (let i = 0; i < n; i++) {
    const t = (ph + i / n) % 1;
    const turn = TAU * (t * 1.5 + i * 0.25);
    dab(Math.cos(turn) * s.size * 0.8 * t, Math.sin(turn) * s.size * 0.8 * t, 1 + t * s.height, s.size * 0.55 * (1 - t * 0.6) * ends(t, 0.1, 0.35) * left, 0.9 - t * 0.4, true);
  }
  for (let k = 0; k < 4; k++) {
    const t = k / 3;
    dab(Math.sin(TAU * ph + t * 2) * t * s.size * 0.4, 0, 0.6 + t * s.size * 2.2 * (0.85 + 0.15 * Math.sin(TAU * ph * 2)), s.size * (1.1 - t * 0.7) * left, clamp01(0.9 - t * 0.4), true);
  }
  for (let i = 0; i < 8; i++) {
    const turn = (i / 8) * TAU - (TAU / 8) * ph;
    dab(Math.cos(turn) * s.radius, Math.sin(turn) * s.radius, 0.5, s.size * 0.5 * left, i % 2 ? 0.4 : 0.6, true);
  }
};

/** Where something is about to fly: rows of wings sweeping along a lane `height` to each side and `radius` to each end. They start faint and end bright. */
const flyway: Collect = (s, u, age, dab) => {
  const show = clamp01(u * 7) * clamp01((1 - u) * 6);
  const gap = (s.radius * 2) / s.count;
  const span = s.height * 0.3;
  for (let i = 0; i < s.count; i++) {
    for (let lane = -1; lane <= 1; lane++) {
      const ahead = ((i + (lane ? 0.5 : 0) + age * 2.4) % s.count) * gap - s.radius;
      const near = clamp01((1 - Math.abs(ahead) / s.radius) * 2.5) * show;
      if (near < 0.1) continue;
      const heat = clamp01(0.12 + u * 0.75) * (lane ? 0.85 : 1);
      // A bat from above: wings whose front edge bends back past the wrist, with a scalloped back edge, round a body with a head and a tail.
      for (let k = -9; k <= 9; k++) {
        const t = Math.abs(k) / 9;
        const front = t < 0.4 ? -0.2 * (t / 0.4) : -0.2 + 0.85 * ((t - 0.4) / 0.6) ** 1.5;
        const depth = (0.5 - 0.24 * Math.abs(Math.sin(t * Math.PI * 2.5))) * (1 - t);
        for (let n = 0; n < 3; n++) {
          const back = (front + depth * (n / 2)) * span;
          dab(ahead - back, lane * s.height * 0.64 + (k / 9) * span, 0.6, s.size * (0.7 - t * 0.25) * near, clamp01(heat - t * 0.12 + (n ? 0 : 0.15)), u > 0.15);
        }
      }
      for (let n = 0; n < 5; n++) dab(ahead + span * (0.3 - n * 0.2), lane * s.height * 0.64, 0.8, s.size * (n === 4 ? 0.6 : 0.95) * near, clamp01(heat + 0.15), u > 0.15);
    }
  }
  // The lane's two edges.
  const dashes = Math.ceil(s.radius / 9);
  for (let i = 0; i < dashes; i++) {
    const ahead = (((i + age * 5) % dashes) / dashes) * s.radius * 2 - s.radius;
    const near = clamp01((1 - Math.abs(ahead) / s.radius) * 2.5) * show;
    for (const side of [-1, 1]) for (let k = 0; k < 3; k++) dab(ahead - k * 2.4, side * s.height, 0.5, s.size * 0.65 * near, 0.2 + u * 0.6);
  }
};

/** A pool that swells up before a burst: a thick rim `radius` out, thin slime inside it and `count` bubbles. It flashes faster as it goes. */
const pool: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const flash = Math.floor(age * (5 + u * 11)) % 2 === 0;
  const reach = s.radius * easeOut(0.45 + u * 2.2);
  // See-through, as cool dabs dither.
  const inside = Math.ceil((reach * reach) / 26);
  for (let i = 0; i < inside; i++) {
    const out = reach * 0.96 * Math.sqrt((i + 0.5) / inside);
    const x = Math.cos(i * 2.39996) * out;
    const z = Math.sin(i * 2.39996) * out;
    // Not over the body of what is about to burst, which stands up the screen from the middle.
    if ((x / 19) ** 2 + ((z + 13) / 23) ** 2 < 1) continue;
    dab(x, z, 0.3, 4.2, flash ? 0.13 : 0.04);
  }
  const beads = Math.ceil((TAU * reach) / (s.size * 0.9));
  for (let i = 0; i < beads; i++) {
    const turn = (i / beads) * TAU;
    const lump = 0.8 + 0.3 * Math.sin(turn * 9 + age * 6) + 0.2 * hash(i + frame);
    dab(Math.cos(turn) * reach, Math.sin(turn) * reach, 0.6, s.size * lump, flash ? 0.9 : 0.45, true);
  }
  for (let i = 0; i < s.count; i++) {
    const beat = age * (1.4 + hash(i)) + hash(i + 9);
    const t = beat % 1;
    const out = reach * 0.85 * Math.sqrt(hash(i + 20 + Math.floor(beat) * 7));
    const turn = i * 2.4;
    const r = s.size * 1.5 * t * (t > 0.85 ? 0.5 : 1);
    dab(Math.cos(turn) * out, Math.sin(turn) * out, 0.8 + r * 0.6 + s.height * t * 0.2, r, 0.35 + t * 0.6, true);
  }
};

/** Fire sucked along a rope from `radius` ahead back to here, in gulps. `height` is how high it bows. */
const siphon: Collect = (s, _u, age, dab) => {
  const frame = flicker(age);
  const beads = Math.max(4, Math.ceil(s.radius / (s.size * 0.6)));
  for (let k = 0; k < beads; k++) {
    const t = k / (beads - 1);
    const bow = Math.sin(t * Math.PI);
    const gulp = Math.max(0, Math.sin((t * s.radius) / 5.5 + age * 15)) ** 2;
    dab(t * s.radius, Math.sin(t * s.radius * 0.1 + age * 7) * s.height * 0.35 * bow, 6 + s.height * bow, s.size * (0.6 + 0.75 * gulp), 0.4 + 0.6 * gulp, true);
  }
  // Embers torn off the one it drinks from.
  for (let i = 0; i < s.count; i++) {
    const t = (age * (1.1 + hash(i) * 0.6) + hash(i + 5)) % 1;
    const loose = (1 - t) * s.height;
    dab(s.radius * (1 - t * 0.9), Math.sin(i * 2.4 + age * 4) * loose, 8 + Math.cos(i * 2.4 + age * 5) * loose * 0.7 + s.height * 0.5, s.size * 0.5 * (0.7 + 0.5 * hash(i + frame)), 0.95 - t * 0.4, true);
  }
};

/** A ring that fills clockwise from the top of the screen, `hold` saying how far: dull embers where it is still dark, with `count` flames `height` tall where it is lit. */
const dial: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  const at = (t: number): [number, number] => [Math.cos(t * TAU - TAU / 4) * s.radius, Math.sin(t * TAU - TAU / 4) * s.radius];
  const beads = Math.ceil((TAU * s.radius) / (s.size * 1.1));
  for (let i = 0; i < beads; i++) {
    const [x, z] = at(i / beads);
    if (i / beads < u) dab(x, z, 0.6, s.size * (0.9 + 0.25 * hash(i + frame)), 0.62 + 0.2 * hash(i + frame * 3), true);
    else if (i % 3 === 0) dab(x, z, 0.4, s.size * 0.6, 0.16 + 0.1 * Math.sin(age * 3 + i), true);
  }
  for (let i = 0; i < s.count; i++) {
    const t = i / s.count;
    if (t >= u) continue;
    const [x, z] = at(t);
    const tall = s.height * (0.75 + 0.35 * hash(i * 3 + frame));
    for (let k = 0; k < 6; k++) dab(x + Math.sin(age * 12 + i + k) * k * 0.2 * s.size * 0.5, z, 0.6 + (tall * k) / 5, s.size * (1.25 - k * 0.2), 1 - k * 0.12, k < 4);
  }
  // Where it has got to.
  if (u > 0 && u < 1) dab(...at(u), 1.5, s.size * (1.6 + 0.4 * (frame % 2)), 1, true);
};

/** Fire in a bowl `height` off the ground and `radius` wide, growing from glowing coals to `count` tall tongues as `hold` goes from 0 to 1. */
const brazier: Collect = (s, u, age, dab) => {
  const frame = flicker(age);
  for (let i = 0; i < s.count; i++) {
    const turn = i * 2.4 + 0.6;
    const out = s.radius * Math.sqrt((i + 0.3) / s.count) * 0.85;
    const beat = age * (6 + hash(i) * 3) + i * 1.9;
    const mid = 1 - out / s.radius;
    const tall = s.size * (1.2 + u * (5 + 6 * mid)) * (0.75 + 0.25 * Math.sin(beat * 1.5));
    const wide = s.size * (0.6 + 0.5 * u);
    for (let k = 0; k < 10; k++) {
      const t = k / 9;
      dab(Math.cos(turn) * out * (1 - t * 0.45) + Math.sin(beat - t * 4) * t * wide * 0.9, Math.sin(turn) * out, s.height + tall * t, wide * (1 - t) ** 0.65 + 0.2, 1 - t * 0.75, t < 0.6);
    }
  }
  // Sparks carried up off it.
  for (let i = 0; i < 4 + u * 8; i++) {
    const t = (age * (0.7 + hash(i) * 0.5) + hash(i + 3)) % 1;
    dab(Math.sin(i * 2.4 + t * 5) * s.radius * 0.8, 0, s.height + t * s.size * (6 + u * 14), s.size * 0.32 * (1 - t) * (0.8 + 0.4 * hash(i + frame)), 1 - t * 0.5);
  }
};

const SHAPES = { dial, brazier, flyway, pool, siphon, effigy, husk, wraith, shade, echoes, brush, wake, fissure, hedge, scar, hearth, wisp, sigil, beacon, maelstrom, funnel, drain, implode, unwind, tether, blast, smoke, crown, jets, gather, column, comet, stream, spikes, spears, chain, pole, cloth, shell, licks, orbit, sparks, fireball, aura, rock, serpent, skull, phoenix, star, arcs, spires, wall, cage, rain, dive };
export type EmberShapeKind = keyof typeof SHAPES;
export const EMBER_SHAPES = Object.keys(SHAPES) as EmberShapeKind[];

/** Adds a shape's dabs, as it is `age` seconds in. Shapes of one colour join up if painted together. */
export function collectEmberShape(stamps: Stamp[], s: EmberShape, x: number, z: number, age: number, angle = 0, scale = 1): void {
  let u = age / s.duration;
  if (s.repeat) u -= Math.floor(u);
  if (s.hold !== undefined) u = s.hold;
  if (u < 0 || u > 1) return;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Along and across the way it faces, so pieces laid in a row can line up what they paint.
  const at = { along: (x * cos + z * sin) / scale, across: (z * cos - x * sin) / scale };
  const put: Dab = (forward, across, y, r, heat, solid) => {
    if (r < 0.25) return;
    stamps.push({ x: x + (cos * forward - sin * across) * scale, y: y * scale, z: z + (sin * forward + cos * across) * scale, r: r * scale, heat, solid });
  };
  if (!s.apart) {
    SHAPES[s.shape](s, u, age, put, at);
    return;
  }
  const gap = s.apart * (1 - u ** 3);
  for (const side of [-1, 1]) SHAPES[s.shape](s, u, age, (forward, across, y, r, heat, solid) => put(forward, gap * side + across * side, y, r, heat, solid), at);
}
