/**
 * Natural scenery as real shapes: each part is a skin stretched over a run of cross-sections.
 * Sizes are world units; x is across, y up, and z runs from 0 at the prop's front to negative behind.
 */
import type { SceneryKind } from '../types';
import { BONE, DARK, GLOW, IRON, MOSS, Px, S, WOOD } from './pixelArt';

export type Point = [x: number, y: number, z: number];

export interface ModelPart {
  skin: SkinName;
  /** Rings with the same number of points, joined in order. */
  sections: Point[][];
}

const OBSIDIAN = ['#1c1313', '#312322', '#4c3835', '#694f49'];
const TEAL = ['#123f45', '#1d6a6b', '#2c938c'];

/** Streaks running along a part, over a base colour. */
function streaks(base: string, dark: string, light: string) {
  return (p: Px) => {
    p.rect(0, 0, p.w, p.h, base);
    for (let x = 0; x < p.w; x += 5) p.rect(x, 0, 1, p.h, dark).rect(x + 2, (x * 3) % 9, 1, 6, light);
    p.wear(x(base), 14, dark);
  };
}

function speckle(base: string, dark: string, light: string) {
  return (p: Px) => {
    p.rect(0, 0, p.w, p.h, base);
    p.wear(x(base), 18, dark);
    p.wear(x(base) + 7, 9, light);
  };
}

/** A repeatable seed from a colour. */
function x(color: string): number {
  return parseInt(color.slice(1, 4), 16) % 97;
}

export const SKINS = {
  bark: streaks(WOOD[2], WOOD[1], WOOD[3]),
  deadBark: streaks('#75606e', '#453646', '#a08a92'),
  wood: streaks(WOOD[2], WOOD[0], WOOD[3]),
  inside: streaks(WOOD[0], DARK, WOOD[1]),
  rings: streaks(WOOD[3], WOOD[2], BONE[1]),
  cap: (p: Px) => {
    speckle(TEAL[1], TEAL[0], TEAL[2])(p);
    for (const [cx, cy] of [[3, 4], [11, 3], [7, 10], [13, 12]]) p.rect(cx, cy, 2, 2, GLOW[1]);
  },
  gills: (p: Px) => {
    p.rect(0, 0, p.w, p.h, TEAL[0]);
    for (let i = 0; i < p.w; i += 3) p.rect(i, 0, 1, p.h, GLOW[0]);
  },
  stem: streaks(BONE[1], BONE[0], BONE[2]),
  crystal: (p: Px) => {
    p.rect(0, 0, p.w, p.h, '#5b3a9e');
    p.rect(0, 0, 3, p.h, GLOW[2]).rect(8, 0, 2, p.h, '#7a52c8').rect(1, 0, 1, p.h, GLOW[3]);
    p.rect(12, 0, 4, p.h, '#3d2670');
  },
  stone: speckle(S[2], S[1], S[3]),
  mossStone: speckle(S[2], MOSS[1], MOSS[2]),
  moss: speckle(MOSS[1], MOSS[0], MOSS[2]),
  obsidian: streaks(OBSIDIAN[1], OBSIDIAN[0], OBSIDIAN[3]),
  slag: speckle(OBSIDIAN[1], OBSIDIAN[0], '#ff7b29'),
  iron: speckle(IRON[2], IRON[1], IRON[3]),
};

export type SkinName = keyof typeof SKINS;

/** A round limb through `[x, y, z, radius]` joints. A radius of 0 makes a point. */
function tube(skin: SkinName, joints: [number, number, number, number][], sides = 7): ModelPart {
  const sections = joints.map(([cx, cy, cz, r], i) => {
    const a = joints[Math.max(0, i - 1)];
    const b = joints[Math.min(joints.length - 1, i + 1)];
    const along = normal([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const side = normal(cross(Math.abs(along[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], along));
    const other = cross(along, side);
    return Array.from({ length: sides + 1 }, (_, k): Point => {
      const turn = (k / sides) * Math.PI * 2;
      const u = Math.cos(turn) * r;
      const v = Math.sin(turn) * r;
      return [cx + side[0] * u + other[0] * v, cy + side[1] * u + other[1] * v, cz + side[2] * u + other[2] * v];
    });
  });
  return { skin, sections };
}

function cross(a: Point, b: Point): Point {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normal(v: Point): Point {
  const length = Math.hypot(...v) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

/** An upright turned shape from `[radius, height]` rings. */
function turned(skin: SkinName, cx: number, cz: number, rings: [number, number][], sides = 9): ModelPart {
  const sections = rings.map(([r, y]) =>
    Array.from({ length: sides + 1 }, (_, k): Point => {
      const turn = (k / sides) * Math.PI * 2;
      return [cx + Math.sin(turn) * r, y, cz + Math.cos(turn) * r];
    })
  );
  return { skin, sections };
}

function mushroom(cx: number, cz: number, height: number, radius: number, lean = 0): ModelPart[] {
  const stalk = radius * 0.28;
  const top = cx + lean;
  return [
    tube('stem', [[cx, 0, cz, stalk * 1.5], [cx + lean * 0.3, height * 0.4, cz, stalk], [top, height * 0.78, cz, stalk * 0.9]]),
    turned('gills', top, cz, [[stalk, height * 0.74], [radius, height * 0.68]]),
    turned('cap', top, cz, [
      [radius, height * 0.68],
      [radius * 0.94, height * 0.8],
      [radius * 0.68, height * 0.92],
      [radius * 0.34, height * 0.99],
      [0, height],
    ]),
  ];
}

/** A six-sided shard, leaning from its foot to its tip. */
function shard(skin: SkinName, cx: number, cz: number, height: number, r: number, leanX: number, leanZ = 0): ModelPart {
  return tube(
    skin,
    [
      [cx, 0, cz, r * 0.8],
      [cx + leanX * 0.7, height * 0.72, cz + leanZ * 0.7, r],
      [cx + leanX, height, cz + leanZ, 0],
    ],
    6
  );
}

function rock(skin: SkinName, cx: number, cz: number, r: number, height: number): ModelPart {
  return turned(skin, cx, cz, [[r * 0.8, 0], [r, height * 0.35], [r * 0.75, height * 0.78], [r * 0.3, height], [0, height]], 6);
}

/** A rowing boat: hull sections from stern to bow, each a U from one rail to the other. */
function boat(): ModelPart[] {
  const stations: [x: number, halfWidth: number, keel: number, rail: number][] = [
    [-15, 1.5, 4, 10],
    [-11, 4.5, 1, 8],
    [-4, 6, 0, 6.5],
    [4, 6, 0, 6.5],
    [11, 4, 1, 8],
    [15.5, 0, 6, 11],
  ];
  const hull = (skin: SkinName, shrink: number, lift: number): ModelPart => ({
    skin,
    sections: stations.map(([sx, half, keel, rail]) =>
      [-1, -0.9, -0.55, 0, 0.55, 0.9, 1].map(
        (s): Point => [sx * shrink, keel + lift + (rail - keel - lift) * s * s, -7 + s * half * shrink]
      )
    ),
  });
  const rail = (s: number) =>
    tube('wood', stations.map(([sx, half, , y]) => [sx, y, -7 + s * half, 0.8]), 5);
  return [
    hull('wood', 1, 0),
    hull('bark', 0.88, 1.2),
    rail(-1),
    rail(1),
    tube('rings', [[-5, 5, -12.5, 1], [-5, 5, -1.5, 1]], 4),
    tube('rings', [[5, 5, -12.5, 1], [5, 5, -1.5, 1]], 4),
    tube('wood', [[-9, 7, -9, 0.5], [3, 8, 1, 0.5], [7, 6, 4, 1.4]], 4),
  ];
}

/** A gnarled bare tree: a twisted trunk, crooked boughs that fork into twigs, and roots. */
function deadTree(): ModelPart[] {
  const bough = (joints: [number, number, number, number][]) => tube('deadBark', joints, 6);
  // Two thin forks growing from a point on a bough.
  const twigs = (cx: number, cy: number, cz: number, side: number) => [
    bough([[cx, cy, cz, 1], [cx + side * 3, cy + 3, cz + 2, 0.7], [cx + side * 4, cy + 8, cz + 2, 0]]),
    bough([[cx, cy, cz, 0.9], [cx + side * 5, cy + 1, cz - 2, 0.6], [cx + side * 8, cy + 4, cz - 3, 0]]),
  ];
  return [
    bough([[0, 0, -6, 6], [0, 4, -6, 4.4], [-2, 12, -6, 3.8], [1, 20, -6, 3.2], [0, 27, -6, 2.4]]),
    bough([[0, 27, -6, 2.4], [-4, 34, -5, 1.7], [-3, 40, -5, 1], [-5, 45, -4, 0]]),
    bough([[0, 27, -6, 1.8], [4, 33, -7, 1.3], [4, 41, -6, 0]]),
    bough([[-2, 13, -6, 2.8], [-8, 20, -4, 2.1], [-13, 22, -3, 1.5], [-17, 29, -2, 0]]),
    bough([[1, 20, -6, 2.6], [8, 25, -8, 1.9], [14, 27, -9, 1.3], [16, 35, -9, 0]]),
    ...twigs(-8, 20, -4, -1),
    ...twigs(8, 25, -8, 1),
    ...twigs(-4, 34, -5, -1),
    ...twigs(4, 33, -7, 1),
    bough([[0, 4, -6, 3], [-6, 1.5, -3, 1.8], [-11, 0, -1, 0.5]]),
    bough([[0, 4, -6, 3], [6, 1.5, -4, 1.8], [11, 0, -3, 0.5]]),
    bough([[0, 4, -5, 3], [2, 1.5, -1, 1.7], [3, 0, 4, 0.5]]),
    bough([[0, 4, -7, 3], [-2, 1, -12, 1.5], [-4, 0, -15, 0.5]]),
    // A hollow in the trunk, and moss where it meets the ground.
    turned('inside', -1, -2.6, [[0, 8], [1.5, 10], [1.3, 13], [0, 15]], 6),
    rock('moss', -4, -2, 2.6, 2.2),
    rock('moss', 4, -9, 3, 2.6),
  ];
}

function brokenColumn(): ModelPart[] {
  const sides = 10;
  const ring = (r: number, height: (turn: number, i: number) => number): Point[] =>
    Array.from({ length: sides + 1 }, (_, k): Point => {
      const i = k % sides;
      const turn = (i / sides) * Math.PI * 2;
      return [Math.sin(turn) * r, height(turn, i), -7 + Math.cos(turn) * r];
    });
  const broken = (turn: number, i: number) => 15 + Math.sin(turn) * 4 + ((i * 7) % 3);
  return [
    turned('stone', 0, -7, [[8, 0], [8, 3], [6.5, 4.5]], sides),
    { skin: 'stone', sections: [ring(5.6, () => 4.5), ring(5.6, broken)] },
    { skin: 'stone', sections: [ring(5.6, broken), ring(0, () => 16)] },
    rock('stone', 6, -1, 2.6, 3),
    rock('stone', -7, -2, 1.8, 2),
  ];
}

const PARTS: Partial<Record<SceneryKind, ModelPart[]>> = {
  dead_tree: deadTree(),
  // A column snapped off at a slant, with what fell from it.
  stump: brokenColumn(),
  root_knot: [
    turned('bark', 0, -7, [[6, 0], [4, 5], [2.5, 11], [0, 15]], 7),
    tube('bark', [[-1, 9, -6, 2], [-6, 12, -4, 1.7], [-8, 0, 0, 0.8]], 6),
    tube('bark', [[1, 7, -6, 2], [7, 9, -7, 1.6], [8, 0, -3, 0.8]], 6),
    tube('bark', [[0, 5, -5, 1.8], [2, 8, -1, 1.4], [1, 0, 3, 0.6]], 6),
    rock('moss', -4, -3, 2.5, 2.5),
  ],
  giant_cap: [...mushroom(-1, -8, 31, 11, -1), ...mushroom(7, -4, 15, 5, 1), ...mushroom(-7, -2, 9, 3.5, -1)],
  glowcaps: [...mushroom(-2, -7, 11, 4.5, -1), ...mushroom(4, -4, 7.5, 3.2, 1), ...mushroom(-5, -2, 5, 2.4), ...mushroom(2, -10, 8, 2.8)],
  crystals: [
    shard('crystal', -1, -8, 26, 3.6, -2, -1),
    shard('crystal', 3, -6, 18, 2.8, 4),
    shard('crystal', -5, -5, 14, 2.5, -4, 1),
    shard('crystal', 2, -2, 9, 2, 2, 2),
    rock('stone', -4, -2, 3.2, 3),
    rock('stone', 5, -4, 3.5, 3.5),
  ],
  stalagmite: [
    turned('stone', -1, -7, [[6.5, 0], [4.5, 7], [3.6, 11], [2.4, 18], [1.6, 21], [0, 30]], 8),
    turned('stone', 5, -4, [[3.8, 0], [2.4, 6], [0, 15]], 7),
    turned('mossStone', -5, -2, [[3, 0], [1.6, 4], [0, 9]], 6),
  ],
  boulders: [rock('mossStone', -2, -7, 5.5, 7), rock('stone', 4, -4, 4, 5), rock('stone', -4, -1, 2.8, 3)],
  obsidian_spire: [
    shard('obsidian', 0, -7, 29, 4.5, 1),
    shard('obsidian', -4, -5, 17, 3, -5),
    shard('obsidian', 5, -5, 20, 3, 5),
    shard('obsidian', 1, -1, 8, 2.2, 1, 2),
    rock('slag', -3, -2, 3, 2.5),
  ],
  slag_heap: [rock('slag', 0, -7, 8, 9), rock('slag', 5, -3, 4.5, 5), rock('obsidian', -6, -3, 3.5, 4)],
  boat: boat(),
};

export interface ModelSet {
  skins: typeof SKINS;
  parts: typeof PARTS;
}

export const SCENERY_MODELS: ModelSet = { skins: SKINS, parts: PARTS };
