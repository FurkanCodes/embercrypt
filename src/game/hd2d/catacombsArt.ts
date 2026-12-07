import { BROKEN, CARPET, MOSAIC, SOIL, WATER } from '../floorKinds';
import { generateNormalMap } from '../normalMap';
import { CRYPT_ART } from './cryptArt';
import { hash } from './emberStamps';
import { BONE, DARK, FACE_H, FLAME, GLOW, IRON, MasonryDrawings, MOSS, Px, SceneryDrawings, WOOD } from './pixelArt';
import type { FloorTileArt, JoinedTile, ThemeDrawings } from './themeArt';

/** Wet rock, darkest to lightest. */
const T = ['#14232a', '#213a41', '#34555a', '#4d7474', '#739b94', '#a6c6b6'];
const LEAF = ['#1d4436', '#2f6a48', '#57965a', '#8dc070'];
const CAP = ['#123f52', '#1c6f7d', '#2aa59f'];
const STEM = ['#5d7f78', '#9dbfae', '#d6ecd2'];
const VIOLET = ['#33225c', '#5a3d94', '#8d68cf'];
const ROOT = ['#1f1815', '#4a382b', '#7d6245'];
const RUST = ['#2b1a19', '#593126', '#8a4d30', '#b8733f'];
const WATER_DEEP = '#15444f';

/** A glowing mushroom standing on `base`. */
function mushroom(p: Px, x: number, base: number, height: number, r: number): void {
  const top = base - height;
  const ry = Math.max(3, r * 0.72);
  const stem = Math.max(2, Math.round(r * 0.45));
  p.rect(x - stem / 2, top, stem, height, STEM[1]).rect(x - stem / 2, top, 1, height, STEM[2]);
  if (stem > 2) p.rect(x + stem / 2 - 1, top, 1, height, STEM[0]);
  // Lit gills show under the rim.
  p.rect(x - r + 1, top, r * 2 - 2, 2, GLOW[0]);
  if (r > 5) p.rect(x - r + 3, top + 2, r * 2 - 6, 1, GLOW[1]);
  p.disc(x, top, r, ry, CAP[1]);
  p.clear(x - r, top + 2 + (r > 5 ? 1 : 0), Math.floor(r - stem / 2), ry);
  p.clear(x + Math.ceil(stem / 2), top + 2 + (r > 5 ? 1 : 0), r, ry);
  p.rect(x - r + 1, top, r * 2 - 2, 2, GLOW[0]);
  p.rect(x - stem / 2, top + 2, stem, height - 2, STEM[1]).rect(x - stem / 2, top + 2, 1, height - 2, STEM[2]);
  p.disc(x - r * 0.2, top - ry * 0.35, r * 0.62, ry * 0.5, CAP[2]);
  p.rect(x + r - 3, top - 2, 2, 2, CAP[0]);
  const spots = r > 9 ? [[-0.5, -0.4, 3], [0.15, -0.7, 4], [0.5, -0.25, 3], [-0.1, -0.2, 2]] : [[-0.35, -0.5, 2], [0.3, -0.35, 1]];
  for (const [sx, sy, s] of spots) p.rect(x + sx * r, top + sy * ry, s, Math.max(1, s - 1), GLOW[1]);
}

/** A lump of rock: dark foot, lit shoulder. */
function boulder(p: Px, x: number, y: number, rx: number, ry: number): void {
  p.disc(x, y, rx, ry, T[2]);
  p.disc(x - rx * 0.12, y - ry * 0.18, rx * 0.8, ry * 0.75, T[3]);
  p.disc(x - rx * 0.25, y - ry * 0.4, rx * 0.5, ry * 0.4, T[4]);
  p.rect(x - rx * 0.6, y + ry - 2, rx * 1.2, 1, T[1]);
}

function shard(p: Px, x: number, base: number, height: number, half: number, lean: number): void {
  for (let i = 0; i < height; i++) {
    const w = i > height - half * 2 ? Math.max(1, Math.ceil((height - i) / 2)) : half;
    const cx = Math.round(x + (lean * i) / height);
    p.rect(cx - w, base - i, w, 1, VIOLET[2]).rect(cx, base - i, w, 1, VIOLET[1]);
    p.rect(cx - 1, base - i, 1, 1, GLOW[3]);
    if (w > 2) p.rect(cx + w - 1, base - i, 1, 1, VIOLET[0]).rect(cx - w + 1, base - i, 1, 1, GLOW[2]);
  }
}

/** Tufts of moss along a ledge. */
function mossEdge(p: Px, x: number, y: number, w: number, drop: number, seed: number): void {
  for (let i = 0; i < w; i += 2) {
    const len = 2 + Math.floor(hash(seed * 31 + i) * drop);
    p.rect(x + i, y, 2, len, LEAF[1]).rect(x + i, y, 2, 2, LEAF[2]);
    if (hash(seed + i * 3) > 0.7) p.rect(x + i, y, 1, 1, LEAF[3]);
  }
}

const plank = (p: Px, x: number, y: number, w: number, h: number) =>
  p.rect(x, y, w, h, WOOD[2]).rect(x, y, w, 1, WOOD[3]).rect(x, y + h - 1, w, 1, WOOD[1]);

const SCENERY_ART: SceneryDrawings = {
  glowcaps: [36, 28, (p) => {
    p.disc(18, 25, 15, 3, LEAF[0]).disc(16, 24, 10, 2, LEAF[1]);
    mushroom(p, 27, 24, 9, 5);
    mushroom(p, 8, 24, 7, 5);
    mushroom(p, 17, 26, 15, 7);
    mushroom(p, 31, 26, 4, 3);
  }],
  giant_cap: [60, 72, (p) => {
    p.disc(30, 67, 20, 4, LEAF[0]).disc(28, 66, 14, 3, LEAF[1]);
    mushroom(p, 48, 67, 12, 7);
    mushroom(p, 28, 68, 42, 25);
    // A frilled ring around the stalk.
    p.rect(20, 40, 16, 3, STEM[2]).rect(22, 43, 12, 2, STEM[0]);
    mushroom(p, 11, 68, 9, 6);
  }],
  wall_caps: [32, 44, (p) => {
    for (const [x, y, r] of [[11, 10, 8], [21, 23, 9], [10, 36, 7]]) {
      p.disc(x, y, r, 4, CAP[1]).disc(x - 1, y - 1, r * 0.7, 2, CAP[2]).rect(x - r + 1, y + 2, r * 2 - 2, 2, GLOW[0]);
      p.rect(x - r + 3, y + 4, r * 2 - 6, 1, GLOW[1]).rect(x - 3, y - 2, 2, 1, GLOW[1]);
    }
  }],
  minecart: [60, 46, (p) => {
    // The load: ore with a few crystals in it.
    for (const [x, y, r] of [[16, 13, 8], [42, 13, 8], [29, 10, 10]]) boulder(p, x, y, r, r * 0.75);
    shard(p, 23, 12, 10, 2, -3);
    shard(p, 38, 11, 11, 2, 3);
    p.rect(3, 14, 54, 4, RUST[3]).rect(3, 14, 54, 1, '#dc9a5c').rect(3, 18, 54, 1, RUST[0]);
    for (let y = 19; y < 36; y++) {
      const inset = 4 + Math.floor((y - 19) / 4);
      p.rect(inset, y, 60 - inset * 2, 1, RUST[2]).rect(60 - inset - 4, y, 4, 1, RUST[1]);
    }
    for (const x of [13, 29, 45]) p.rect(x, 19, 3, 17, RUST[1]).rect(x, 19, 1, 17, RUST[3]).rect(x, 22, 2, 2, IRON[3]).rect(x, 31, 2, 2, IRON[3]);
    p.wear(204, 22, RUST[1]);
    for (const x of [16, 44]) p.disc(x, 38, 6, 6, IRON[1]).disc(x, 38, 4, 4, IRON[2]).rect(x - 1, 37, 2, 2, IRON[3]);
  }],
  mine_post: [46, 78, (p) => {
    for (const x of [6, 33]) {
      p.rect(x, 14, 7, 61, WOOD[2]).rect(x, 14, 2, 61, WOOD[3]).rect(x + 5, 14, 2, 61, WOOD[1]);
      p.rect(x + 3, 24, 1, 12, WOOD[1]).rect(x + 3, 50, 1, 16, WOOD[1]);
      p.rect(x - 1, 56, 9, 3, IRON[2]).rect(x - 1, 56, 9, 1, IRON[3]);
    }
    p.limb(12, 32, 20, 16, 4, 4, WOOD);
    p.limb(34, 32, 26, 16, 4, 4, WOOD);
    p.rect(1, 5, 44, 9, WOOD[2]).rect(1, 5, 44, 3, WOOD[3]).rect(1, 13, 44, 1, WOOD[0]).rect(8, 10, 20, 1, WOOD[1]);
    mossEdge(p, 4, 4, 18, 5, 12);
  }],
  crystals: [42, 50, (p) => {
    shard(p, 9, 44, 18, 4, -5);
    shard(p, 33, 44, 22, 4, 6);
    shard(p, 20, 46, 42, 6, -2);
    shard(p, 28, 47, 17, 4, 3);
    boulder(p, 13, 45, 8, 4);
    boulder(p, 33, 46, 7, 3);
  }],
  lantern: [26, 60, (p) => {
    p.rect(5, 6, 4, 52, WOOD[2]).rect(5, 6, 1, 52, WOOD[3]).rect(8, 6, 1, 52, WOOD[1]);
    boulder(p, 7, 56, 6, 3);
    p.rect(3, 6, 19, 3, WOOD[2]).rect(3, 6, 19, 1, WOOD[3]).limb(8, 18, 14, 9, 2, 2, WOOD);
    p.rect(18, 9, 1, 5, IRON[3]).rect(15, 14, 7, 2, IRON[2]).rect(13, 16, 11, 12, FLAME[0]);
    p.rect(15, 18, 7, 9, FLAME[1]).rect(17, 20, 3, 6, FLAME[2]);
    p.rect(13, 16, 1, 12, IRON[2]).rect(23, 16, 1, 12, IRON[1]).rect(12, 28, 13, 2, IRON[2]).rect(12, 15, 13, 1, IRON[3]);
  }],
  ribcage: [64, 42, (p) => {
    // Something enormous died down here.
    p.rect(6, 35, 52, 3, BONE[1]).rect(6, 35, 52, 1, BONE[2]);
    for (let i = 0; i < 6; i++) {
      const x = 12 + i * 8;
      const h = [20, 28, 31, 29, 23, 15][i];
      p.limb(x, 36, x - 3, 36 - h * 0.6, 4, 3, BONE.slice(1));
      p.limb(x - 3, 36 - h * 0.6, x + 3, 36 - h, 3, 2, BONE.slice(1));
      p.rect(x + 2, 36 - h, 3, 2, BONE[2]);
    }
    p.disc(57, 34, 5, 5, BONE[2]).disc(56, 33, 3, 3, BONE[3]).rect(57, 33, 3, 3, DARK);
    mossEdge(p, 8, 35, 14, 3, 21);
    mossEdge(p, 36, 35, 12, 3, 22);
  }],
  coffin: [38, 58, (p) => {
    // Propped upright with its lid half off.
    for (let y = 3; y < 55; y++) {
      const half = y < 18 ? 8 + Math.floor((y - 3) / 3) : 13 - Math.floor((y - 18) / 7);
      p.rect(17 - half, y, half * 2, 1, WOOD[2]).rect(17 - half, y, 2, 1, WOOD[3]).rect(17 - half + 3, y, half * 2 - 6, 1, DARK);
    }
    p.rect(14, 21, 6, 26, BONE[1]).rect(14, 21, 2, 26, BONE[2]);
    for (let y = 23; y < 46; y += 4) p.rect(13, y, 8, 1, BONE[0]);
    p.skull(13, 12);
    for (let y = 10; y < 55; y++) {
      const half = y < 24 ? 4 + Math.floor((y - 10) / 4) : 7 - Math.floor((y - 24) / 12);
      p.rect(28 - half, y, half * 2, 1, WOOD[2]).rect(28 - half, y, 1, 1, WOOD[3]).rect(28 + half - 2, y, 2, 1, WOOD[1]);
    }
    p.rect(27, 18, 2, 14, IRON[3]).rect(24, 22, 8, 2, IRON[3]);
    mossEdge(p, 5, 52, 26, 3, 25);
  }],
  tools: [42, 36, (p) => {
    plank(p, 8, 20, 22, 12);
    p.rect(8, 20, 22, 4, WOOD[3]).rect(8, 24, 22, 1, WOOD[0]).rect(12, 25, 2, 7, WOOD[1]).rect(24, 25, 2, 7, WOOD[1]);
    p.limb(10, 32, 20, 6, 3, 3, WOOD.slice(1));
    p.limb(8, 11, 20, 4, 2, 4, IRON.slice(1));
    p.limb(20, 4, 32, 10, 4, 2, IRON.slice(1));
    p.limb(36, 4, 32, 26, 3, 3, WOOD.slice(1));
    p.rect(28, 24, 8, 8, IRON[2]).rect(28, 24, 2, 8, IRON[3]).rect(30, 32, 4, 2, IRON[2]);
  }],
  waterfall: [36, 56, (p) => {
    p.disc(18, 14, 14, 12, T[3]).rect(4, 14, 28, 8, T[3]).disc(18, 14, 13, 11, T[4]).disc(18, 15, 10, 9, DARK).rect(8, 15, 20, 7, DARK);
    for (const x of [11, 17, 23]) p.rect(x, 7, 2, 14, IRON[2]);
    p.rect(4, 21, 28, 2, T[4]);
    for (let x = 9; x < 27; x++) {
      const tone = hash(x * 5);
      p.rect(x, 17, 1, 37, tone < 0.35 ? '#2b7f8c' : tone < 0.8 ? '#46aab0' : '#a5ece2');
    }
    for (let x = 5; x < 31; x += 2) p.rect(x, 51 - hash(x) * 4, 3, 5, hash(x + 2) > 0.4 ? '#d4fff2' : '#7fd6d0');
    mossEdge(p, 3, 21, 6, 12, 31);
    mossEdge(p, 27, 21, 6, 14, 32);
  }],
  roots: [40, 52, (p) => {
    for (const [x0, x1, x2, end, w] of [[6, 10, 5, 38, 5], [15, 12, 18, 49, 6], [24, 28, 24, 34, 5], [33, 30, 35, 44, 5]]) {
      p.limb(x0, 1, x1, end * 0.5, w, w * 0.7, ROOT);
      p.limb(x1, end * 0.5, x2, end, w * 0.7, 1, ROOT);
    }
    p.limb(13, 22, 5, 33, 2, 1, ROOT);
    p.limb(28, 18, 20, 29, 2, 1, ROOT);
    mossEdge(p, 2, 0, 36, 6, 41);
  }],
  root_knot: [62, 50, (p) => {
    for (const [x0, y0, x1, y1, w] of [[6, 46, 18, 20, 5], [18, 20, 32, 14, 8], [32, 14, 46, 22, 8], [46, 22, 57, 46, 5], [20, 46, 28, 18, 5], [43, 46, 34, 18, 6], [31, 46, 31, 16, 7]]) {
      p.limb(x0, y0, x1, y1, w, w + 3, ROOT);
    }
    p.limb(26, 17, 20, 4, 5, 1, ROOT);
    p.limb(38, 17, 45, 6, 5, 1, ROOT);
    mossEdge(p, 20, 12, 24, 7, 44);
    mushroom(p, 13, 47, 6, 4);
    mushroom(p, 50, 47, 8, 5);
  }],
  saint: [36, 78, (p) => {
    p.block(3, 62, 30, 4, 11, T);
    for (let y = 18; y < 63; y++) {
      const half = 8 + Math.floor((y - 18) / 10);
      p.rect(18 - half, y, half * 2, 1, T[3]).rect(18 - half, y, 4, 1, T[4]).rect(18 + half - 4, y, 4, 1, T[2]);
    }
    for (const x of [14, 18, 23]) p.rect(x, 42, 1, 20, T[2]);
    p.disc(18, 14, 9, 11, T[3]).disc(16, 12, 7, 9, T[4]).disc(18, 16, 5, 7, DARK);
    // It still watches.
    p.rect(15, 16, 2, 2, GLOW[1]).rect(19, 16, 2, 2, GLOW[1]);
    p.rect(9, 32, 8, 5, T[3]).rect(19, 32, 8, 5, T[2]).rect(15, 27, 3, 10, T[5]).rect(18, 27, 3, 10, T[4]);
    p.wear(51, 18, T[2]);
    mossEdge(p, 8, 20, 10, 12, 52);
    mossEdge(p, 22, 24, 6, 16, 53);
    mossEdge(p, 3, 61, 30, 7, 54);
  }],
  boat: [66, 34, (p) => {
    for (let x = 2; x < 64; x++) {
      const end = Math.abs(x - 33) / 31;
      const top = 14 - Math.round(end ** 3 * 10);
      const bottom = 30 - Math.round(end ** 3 * 13);
      p.rect(x, top, 1, bottom - top, WOOD[2]).rect(x, top, 1, 2, WOOD[3]);
      if (end < 0.85) p.rect(x, top + 2, 1, 5, DARK);
      p.rect(x, top + 11, 1, 1, WOOD[1]).rect(x, bottom - 3, 1, 3, WOOD[1]);
    }
    for (const x of [20, 41]) p.rect(x, 14, 5, 7, WOOD[3]).rect(x + 4, 14, 1, 7, WOOD[1]);
    p.limb(28, 18, 52, 4, 2, 2, WOOD.slice(1));
    p.rect(50, 1, 7, 4, WOOD[3]);
    p.disc(34, 25, 4, 3, DARK);
    mossEdge(p, 8, 19, 12, 7, 61);
  }],
  boulders: [44, 28, (p) => {
    boulder(p, 28, 14, 13, 11);
    boulder(p, 11, 19, 9, 7);
    boulder(p, 24, 23, 6, 4);
    mossEdge(p, 20, 4, 14, 6, 71);
  }],
  stalagmite: [36, 56, (p) => {
    for (const [x, base, h, w] of [[27, 52, 26, 6], [8, 52, 20, 5], [17, 53, 49, 9]]) {
      for (let i = 0; i < h; i++) {
        const half = Math.max(1, Math.round(w * (1 - i / h) ** 0.8 + (i % 9 < 2 ? 1 : 0)));
        p.rect(x - half, base - i, half * 2, 1, T[3]).rect(x - half, base - i, Math.ceil(half * 0.7), 1, T[4]).rect(x + half - 1, base - i, 1, 1, T[1]);
      }
      p.rect(x - 1, base - h, 1, 3, T[5]);
    }
    p.wear(81, 14, T[2]);
    mossEdge(p, 3, 50, 28, 3, 82);
  }],
  bones: CRYPT_ART.scenery.bones,
  skulls: CRYPT_ART.scenery.skulls,
};

/** Uneven fieldstones. Every course starts on the same joint, so any two tiles meet cleanly. */
function rockFace(p: Px, seed: number): void {
  p.rect(0, 0, 32, FACE_H, T[0]);
  let y = -2;
  [11, 14, 10, 13, 12].forEach((h, course) => {
    const shift = course % 2 ? 9 : 0;
    const split = 11 + Math.floor(hash(seed * 17 + course) * 9);
    for (const [from, w, own] of [[0, split, true], [split, 32 - split, false]] as [number, number, boolean][]) {
      const tone = hash(course * 11 + (own ? seed * 23 : 3));
      const body = tone < 0.35 ? '#2a474d' : tone < 0.75 ? '#34555a' : '#3e6264';
      for (const x of [from + shift, from + shift - 32]) {
        p.rect(x + 1, y, w - 3, h - 1, body).rect(x, y + 1, w - 1, h - 3, body);
        p.rect(x + 1, y, w - 4, 1, T[3]).rect(x, y + 2, 1, h - 5, T[3]).rect(x + 2, y + h - 3, w - 4, 1, T[1]);
      }
    }
    y += h;
  });
  p.wear(seed + 300, 12, T[1]);
  mossEdge(p, 0, 0, 32, 4 + seed * 2, seed + 7);
  for (let x = 0; x < 32; x += 2) p.rect(x, FACE_H - 3 - hash(x + seed * 9) * 6, 2, 10, MOSS[hash(x + seed) > 0.6 ? 1 : 0]);
  p.rect(0, FACE_H - 2, 32, 2, T[0]);
}

const MASONRY: MasonryDrawings = {
  brickA: [FACE_H, (p) => rockFace(p, 1)],
  brickB: [FACE_H, (p) => rockFace(p, 2)],
  cracked: [FACE_H, (p) => {
    rockFace(p, 3);
    // Roots have pushed through.
    p.limb(22, 0, 14, 22, 5, 4, ROOT);
    p.limb(14, 22, 19, 48, 4, 1, ROOT);
    p.limb(15, 20, 6, 36, 2, 1, ROOT);
  }],
  niche: [FACE_H, (p) => {
    rockFace(p, 4);
    for (const y of [7, 31]) {
      // A burial shelf with a wrapped body on it.
      p.rect(1, y, 30, 18, T[3]).rect(2, y + 1, 28, 15, DARK).rect(1, y + 15, 30, 3, T[4]).rect(1, y + 17, 30, 1, T[1]);
      p.rect(5, y + 9, 21, 6, BONE[1]).rect(5, y + 9, 20, 2, BONE[2]).disc(6, y + 11, 4, 4, BONE[2]);
      for (let x = 11; x < 26; x += 4) p.rect(x, y + 9, 1, 6, BONE[0]);
    }
    mossEdge(p, 18, 22, 12, 6, 91);
  }],
  pilaster: [FACE_H, (p) => {
    rockFace(p, 5);
    p.rect(9, 0, 14, FACE_H, WOOD[2]).rect(9, 0, 4, FACE_H, WOOD[3]).rect(20, 0, 3, FACE_H, WOOD[1]);
    p.rect(15, 10, 1, 18, WOOD[1]).rect(17, 34, 1, 14, WOOD[1]);
    p.rect(2, 2, 28, 8, WOOD[2]).rect(2, 2, 28, 2, WOOD[3]).rect(2, 9, 28, 1, WOOD[0]);
    for (const x of [11, 19]) p.rect(x, 5, 2, 2, IRON[3]);
    p.rect(8, 44, 16, 4, IRON[2]).rect(8, 44, 16, 1, IRON[3]);
  }],
  top: [32, (p) => {
    p.rect(0, 0, 32, 32, '#12211f');
    for (const [x, y, rx, ry] of [[8, 8, 7, 6], [23, 7, 7, 5], [15, 21, 8, 6], [27, 24, 4, 5], [4, 25, 4, 4]]) {
      p.disc(x, y, rx, ry, '#1a302d').disc(x - 1, y - 1, rx * 0.6, ry * 0.5, '#213c36');
    }
    p.wear(301, 10, LEAF[0]);
  }],
  cornice: [8, (p) => {
    p.rect(0, 0, 32, 8, T[3]).rect(0, 5, 32, 3, T[2]);
    mossEdge(p, 0, 0, 32, 5, 95);
  }],
  shaft: [FACE_H, (p) => {
    p.rect(0, 0, 32, FACE_H, T[2]).rect(3, 0, 25, FACE_H, '#40656a').rect(6, 0, 16, FACE_H, T[3]).rect(9, 0, 5, FACE_H, '#5f8784');
    for (let i = 0; i < 9; i++) {
      const y = 2 + i * 6;
      p.rect(hash(i + 310) * 18, y, 8 + hash(i + 320) * 10, 2, i % 2 ? T[2] : '#5f8784');
    }
    // A vine winds round it.
    for (let y = 0; y < FACE_H; y += 2) {
      const x = 14 + Math.round(Math.sin(y / 8) * 9);
      p.rect(x, y, 3, 2, LEAF[1]);
      if (y % 8 === 0) p.rect(x - 2, y, 7, 3, LEAF[2]).rect(x - 1, y, 2, 1, LEAF[3]);
    }
  }],
  cap: [32, (p) => {
    p.rect(0, 0, 32, 32, T[2]).disc(16, 16, 15, 14, T[3]);
    p.disc(13, 13, 11, 9, LEAF[0]).disc(12, 12, 8, 6, LEAF[1]).disc(22, 22, 6, 5, LEAF[1]);
    p.wear(331, 18, LEAF[2]);
  }],
};

function buildFloorTiles(slab: HTMLCanvasElement): Record<number, FloorTileArt> {
  const make = (draw: (p: Px) => void, bumps = 1.2): FloorTileArt => {
    const p = new Px(32, 32);
    draw(p);
    return { color: p.canvas, normal: generateNormalMap(p.canvas, 'sprite', bumps) };
  };
  const onSlab = (p: Px) => p.canvas.getContext('2d')!.drawImage(slab, 0, 0);
  return {
    [SOIL]: make((p) => {
      p.rect(0, 0, 32, 32, '#3b3a34');
      p.wear(341, 26, '#4a473c');
      p.wear(342, 18, '#2b2d2a');
      p.wear(343, 9, LEAF[0]);
      for (const [x, y] of [[6, 9], [22, 5], [14, 23], [27, 19]]) p.rect(x, y, 3, 2, '#65695c').rect(x, y + 2, 3, 1, '#222623');
    }),
    [MOSAIC]: make((p) => {
      // An old tiled floor the moss is taking back.
      p.rect(0, 0, 32, 32, '#22393b');
      for (const [x, y] of [[0, 0], [16, 0], [0, 16], [16, 16]]) {
        const dark = x === y;
        p.rect(x + 1, y + 1, 14, 14, dark ? '#38625f' : '#4c6d67').rect(x + 1, y + 1, 14, 1, dark ? '#4a7a74' : '#62857c');
        p.rect(x + 6, y + 6, 4, 4, dark ? '#4c6d67' : '#38625f');
      }
      p.disc(16, 15, 4, 3, LEAF[0]);
      p.wear(351, 9, LEAF[1]);
      p.wear(352, 3, LEAF[2]);
    }),
    [BROKEN]: make((p) => {
      onSlab(p);
      p.disc(13, 14, 9, 7, '#182729').disc(20, 19, 7, 5, '#182729');
      for (const [x, y, w, h] of [[8, 11, 5, 4], [18, 16, 5, 4], [12, 19, 4, 3], [25, 25, 4, 3]]) p.rect(x, y, w, h, T[2]).rect(x, y, w, 1, T[3]);
      p.disc(6, 25, 4, 3, LEAF[1]).disc(24, 8, 4, 3, LEAF[0]);
    }),
    [WATER]: make((p) => {
      p.rect(0, 0, 32, 32, WATER_DEEP);
      p.wear(361, 8, '#184d58');
    }, 0.2),
  };
}

type Join = (dr: number, dc: number) => boolean;

/** Rails follow whichever neighbours carry track. */
const rails: JoinedTile = (ctx, x, y, joins: Join) => {
  const upDown = joins(-1, 0) || joins(1, 0);
  const across = joins(0, -1) || joins(0, 1);
  const box = (bx: number, by: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + bx, y + by, w, h);
  };
  // Where a run goes, as [start, length] along the tile.
  const run = (before: boolean, after: boolean): [number, number] => {
    const from = before ? 0 : 5;
    return [from, (after ? 32 : 27) - from];
  };
  const [top, tall] = run(joins(-1, 0), joins(1, 0));
  const [left, wide] = run(joins(0, -1), joins(0, 1));
  const vertical = upDown || !across;
  if (vertical) for (let i = 2; i < 32; i += 11) if (i >= top - 3 && i < top + tall) box(2, i, 28, 5, '#4a3222'), box(2, i, 28, 1, '#6d4a30');
  if (across) for (let i = 2; i < 32; i += 11) if (i >= left - 3 && i < left + wide) box(i, 2, 5, 28, '#4a3222'), box(i, 2, 1, 28, '#6d4a30');
  if (vertical) for (const rx of [7, 22]) box(rx, top, 3, tall, '#6c7a86'), box(rx, top, 1, tall, '#a9bac0'), box(rx + 3, top, 1, tall, '#131b1f');
  if (across) for (const ry of [7, 22]) box(left, ry, wide, 3, '#6c7a86'), box(left, ry, wide, 1, '#a9bac0'), box(left, ry + 3, wide, 1, '#131b1f');
};

/** Water meets land in a wobbly bank with a bright waterline. */
const shore: JoinedTile = (ctx, x, y, joins: Join) => {
  const open = (dr: number, dc: number) => !joins(dr, dc);
  for (let i = 0; i < 32; i += 2) {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      if (!open(dr, dc)) continue;
      const along = dr ? x + i : y + i;
      const bank = 3 + Math.round(Math.sin(along / 7) * 1.5 + Math.sin(along / 3.1));
      // The far bank is a drop, so more of it shows.
      const depth = dr === -1 ? 5 : 2;
      let at = 0;
      for (const [size, color] of [[bank, '#4b5a4a'], [depth, '#22302c'], [1, '#7fd0c4'], [4, '#1f5f68']] as [number, string][]) {
        ctx.fillStyle = color;
        const from = dr === 1 || dc === 1 ? 32 - at - size : at;
        if (dr) ctx.fillRect(x + i, y + from, 2, size);
        else ctx.fillRect(x + from, y + i, size, 2);
        at += size;
      }
    }
  }
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    if (open(dr, 0) || open(0, dc) || !open(dr, dc)) continue;
    ctx.fillStyle = '#7fd0c4';
    ctx.fillRect(x + (dc > 0 ? 25 : 0), y + (dr > 0 ? 25 : 0), 7, 7);
    ctx.fillStyle = '#4b5a4a';
    ctx.fillRect(x + (dc > 0 ? 26 : 0), y + (dr > 0 ? 26 : 0), 6, 6);
  }
};

export const CATACOMBS_ART: ThemeDrawings = {
  scenery: SCENERY_ART,
  masonry: MASONRY,
  floorTiles: buildFloorTiles,
  joinedTiles: { [CARPET]: rails, [WATER]: shore },
  skylight: '#62e6d2',
  slowGlow: true,
};
