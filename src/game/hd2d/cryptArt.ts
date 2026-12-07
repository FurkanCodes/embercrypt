import { BROKEN, CARPET, MOSAIC, SOIL } from '../floorKinds';
import { generateNormalMap } from '../normalMap';
import { BIOMES } from '../palette';
import { hash } from './emberStamps';
import { BONE, boxFace, boxTop, cut, DARK, FACE_H, GOLD, IRON, MasonryDrawings, MOSS, Px, RED, S, SceneryDrawings, SolidBox, SolidDrawings, WOOD } from './pixelArt';
import type { FloorTileArt, JoinedTile, ThemeDrawings } from './themeArt';

function tombstone(p: Px, seed: number): void {
  p.wear(seed, 10, S[2]);
  p.wear(seed + 5, 4, MOSS[1]);
  const base = p.h - 5;
  p.rect(1, base, p.w - 2, 4, MOSS[0]);
  for (let x = 1; x < p.w - 2; x += 2) p.rect(x, base - Math.floor(hash(seed + x) * 4), 1, 4, MOSS[1 + (x % 4 ? 0 : 1)]);
}

function sarcophagusBody(p: Px): void {
  p.block(1, 32, 62, 3, 10);
  p.rect(5, 18, 54, 15, S[2]).rect(57, 18, 2, 15, S[1]).rect(5, 18, 1, 15, S[3]);
  for (let i = 0; i < 4; i++) {
    const x = 9 + i * 12;
    p.rect(x, 22, 9, 10, S[0]).rect(x + 1, 21, 7, 1, S[0]).rect(x, 32, 9, 1, S[3]);
    p.skull(x + 1, 23);
  }
}

const SCENERY_ART: SceneryDrawings = {
  sarcophagus: [64, 46, (p) => {
    sarcophagusBody(p);
    // The lid, with its knight carved lying down.
    p.block(3, 3, 58, 13, 4);
    p.rect(6, 5, 52, 9, S[3]).rect(6, 5, 52, 1, S[2]);
    p.disc(13, 9, 4, 4, S[5]).rect(12, 9, 5, 1, S[1]);
    p.rect(18, 6, 22, 7, S[4]).rect(18, 6, 22, 2, S[5]).rect(40, 7, 13, 2, S[4]).rect(40, 10, 13, 2, S[4]);
    p.rect(20, 9, 26, 1, GOLD[1]).rect(23, 7, 1, 5, GOLD[1]);
    p.wear(3, 16, S[2]);
  }],
  sarcophagus_open: [64, 50, (p) => {
    sarcophagusBody(p);
    p.rect(3, 6, 58, 13, S[4]).rect(3, 6, 58, 1, S[5]).rect(7, 9, 50, 9, DARK);
    p.skull(12, 9);
    p.rect(22, 12, 14, 2, BONE[2]).rect(24, 15, 10, 1, BONE[1]);
    // The lid has slid off to one side.
    for (let i = 0; i < 22; i++) p.rect(38 + i, 3 + Math.floor(i / 3), 1, 34, i < 3 ? S[5] : i < 17 ? S[4] : S[2]);
    for (let i = 5; i < 16; i++) p.rect(38 + i, 9 + Math.floor(i / 3), 1, 22, S[3]);
    p.wear(8, 18, S[2]);
  }],
  altar: [64, 52, (p) => {
    p.block(3, 24, 58, 9, 17);
    p.rect(18, 23, 28, 23, RED[1]).rect(18, 23, 28, 10, RED[2]).rect(20, 33, 2, 12, RED[2]).rect(43, 23, 3, 23, RED[0]);
    p.rect(18, 44, 28, 2, GOLD[0]).rect(31, 35, 2, 8, GOLD[1]).rect(28, 37, 8, 2, GOLD[1]);
    p.skull(28, 18);
    [[7, 12], [12, 8], [50, 8], [55, 13]].forEach(([x, h]) => p.candle(x, 29, h));
  }],
  knight: [34, 72, (p) => {
    p.block(2, 56, 30, 4, 11);
    p.rect(11, 42, 5, 15, S[3]).rect(18, 42, 5, 15, S[2]).rect(11, 42, 2, 15, S[4]);
    p.rect(9, 22, 16, 21, S[3]).rect(9, 22, 5, 21, S[4]).rect(22, 22, 3, 21, S[2]).rect(10, 36, 14, 2, S[1]);
    p.disc(8, 23, 5, 4, S[4]).disc(26, 23, 5, 4, S[3]);
    // Great helm.
    p.rect(11, 7, 12, 14, S[4]).rect(11, 7, 3, 14, S[5]).rect(21, 8, 2, 13, S[2]).rect(13, 5, 8, 2, S[4]);
    p.rect(12, 12, 10, 2, DARK).rect(16, 9, 2, 11, S[2]);
    // Both hands on a sword that stands point down.
    p.rect(15, 28, 4, 4, S[5]).rect(10, 32, 14, 2, GOLD[0]).rect(16, 34, 2, 22, IRON[3]).rect(17, 34, 1, 22, IRON[2]);
    p.rect(4, 26, 4, 8, S[3]).rect(26, 26, 4, 8, S[2]).rect(7, 31, 8, 3, S[3]).rect(19, 31, 8, 3, S[2]);
    p.wear(12, 14, S[2]);
    p.wear(13, 6, MOSS[0]);
  }],
  angel: [54, 76, (p) => {
    p.block(11, 61, 32, 4, 10);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const x = 27 + side * (8 + i * 3);
        const top = 14 - Math.round(Math.sin((i / 5) * Math.PI) * 8) + i;
        p.rect(side < 0 ? x - 3 : x, top, 3, 42 - i * 5, side < 0 ? S[4] : S[3]);
        p.rect(side < 0 ? x - 1 : x + 2, top + 2, 1, 40 - i * 5, S[2]);
      }
    }
    // Robes widen to the ground; the face is hidden in both hands.
    for (let y = 24; y < 62; y++) {
      const half = 6 + Math.floor((y - 24) / 6);
      p.rect(27 - half, y, half * 2, 1, S[3]).rect(27 - half, y, 4, 1, S[5]).rect(27 + half - 3, y, 3, 1, S[1]);
    }
    for (const x of [22, 27, 32]) p.rect(x, 38, 1, 23, S[2]);
    p.disc(27, 18, 7, 8, S[4]).rect(21, 12, 4, 9, S[5]).rect(23, 17, 9, 6, S[1]);
    p.rect(22, 19, 4, 9, S[5]).rect(28, 19, 4, 9, S[4]).rect(18, 27, 7, 4, S[4]).rect(30, 27, 6, 4, S[3]);
    p.wear(21, 16, S[2]);
    p.wear(22, 8, MOSS[1]);
  }],
  bookshelf: [64, 66, (p) => {
    p.rect(1, 1, 62, 64, WOOD[1]).rect(1, 1, 62, 5, WOOD[3]).rect(1, 5, 62, 1, WOOD[0]);
    const spines = [RED[1], RED[2], '#2e4a66', '#41698a', MOSS[1], WOOD[3], BONE[1], '#54386e'];
    for (let shelf = 0; shelf < 4; shelf++) {
      const floor = 20 + shelf * 14;
      p.rect(5, floor - 12, 54, 12, DARK).rect(3, floor, 58, 2, WOOD[2]);
      for (let x = 6; x < 56; ) {
        const roll = hash(shelf * 60 + x);
        const w = 2 + Math.floor(roll * 3);
        if (roll > 0.16) {
          const h = 7 + Math.floor(hash(x * 5 + shelf) * 4);
          const color = spines[Math.floor(hash(x * 9 + shelf * 31) * spines.length)];
          p.rect(x, floor - h, w, h, color);
          if (w > 2) p.rect(x, floor - h + 2, w, 1, GOLD[0]);
        }
        x += w + (roll > 0.8 ? 1 : 0);
      }
    }
    p.rect(1, 6, 3, 59, WOOD[2]).rect(60, 6, 3, 59, WOOD[0]).rect(31, 6, 2, 56, WOOD[1]);
    p.skull(40, 12);
  }],
  stump: [36, 42, (p) => {
    p.block(1, 31, 34, 3, 7);
    p.rect(6, 10, 24, 22, S[3]);
    for (let i = 0; i < 6; i++) p.rect(6 + i * 4, 10, 1, 22, S[1 + (i % 2)]);
    p.rect(7, 8, 3, 24, S[5]).rect(26, 8, 4, 24, S[1]);
    // Snapped off at a slant.
    for (let x = 6; x < 30; x++) {
      const top = 4 + Math.floor((x - 6) / 4) + Math.floor(hash(x) * 4);
      p.clear(x, 0, 1, top);
      p.rect(x, top, 1, 14 - top, S[4]).rect(x, top, 1, 2, S[5]);
    }
    p.wear(31, 10, S[2]);
  }],
  dead_tree: [80, 88, (p) => {
    const bark = ['#17121c', '#3a2f3d', '#6a5867'];
    p.limb(40, 84, 37, 46, 14, 8, bark);
    p.limb(37, 48, 24, 26, 7, 4, bark);
    p.limb(24, 28, 12, 18, 4, 2, bark);
    p.limb(25, 28, 25, 8, 4, 1, bark);
    p.limb(12, 19, 4, 22, 2, 1, bark);
    p.limb(15, 20, 13, 7, 2, 1, bark);
    p.limb(38, 50, 52, 30, 7, 4, bark);
    p.limb(52, 31, 68, 24, 4, 2, bark);
    p.limb(51, 32, 49, 9, 4, 1, bark);
    p.limb(67, 24, 76, 13, 2, 1, bark);
    p.limb(60, 27, 62, 14, 2, 1, bark);
    p.limb(40, 62, 54, 54, 4, 1, bark);
    for (const [x, w] of [[26, 5], [54, 5], [33, 6], [47, 6]]) p.limb(40, 78, x, 85, w, 2, bark);
    p.disc(39, 60, 3, 5, DARK);
  }],
  fence: [32, 34, (p) => {
    p.rect(0, 11, 32, 2, IRON[2]).rect(0, 26, 32, 2, IRON[2]).rect(0, 13, 32, 1, IRON[1]).rect(0, 28, 32, 1, IRON[1]);
    for (const x of [2, 10, 18, 26]) {
      p.rect(x, 7, 3, 26, IRON[2]).rect(x, 7, 1, 26, IRON[3]).rect(x + 1, 2, 1, 5, IRON[3]).rect(x - 1, 6, 5, 2, IRON[3]);
    }
  }],
  tomb_round: [28, 36, (p) => {
    p.disc(14, 13, 11, 11, S[3]).rect(3, 13, 22, 19, S[3]);
    p.disc(13, 13, 10, 10, S[4]).rect(3, 13, 19, 19, S[4]).rect(3, 12, 2, 19, S[5]);
    p.rect(12, 8, 3, 9, S[1]).rect(9, 10, 9, 3, S[1]).rect(7, 21, 12, 1, S[2]).rect(8, 24, 10, 1, S[2]);
    tombstone(p, 41);
  }],
  tomb_cross: [28, 44, (p) => {
    p.block(5, 31, 18, 2, 8);
    p.rect(10, 3, 8, 29, S[4]).rect(3, 10, 22, 7, S[4]).rect(10, 3, 2, 29, S[5]).rect(3, 10, 22, 1, S[5]);
    p.rect(16, 3, 2, 29, S[2]).rect(3, 16, 22, 1, S[2]).disc(14, 13, 3, 3, S[1]);
    tombstone(p, 52);
  }],
  tomb_broken: [32, 26, (p) => {
    for (let x = 3; x < 21; x++) {
      const top = 4 + Math.floor((x * 5) / 11) + Math.floor(hash(x + 9) * 3);
      p.rect(x, top, 1, 20 - top, x < 5 ? S[5] : S[4]).rect(x, top, 1, 1, S[5]);
    }
    p.block(21, 15, 9, 3, 4);
    p.rect(7, 13, 9, 1, S[2]);
    tombstone(p, 63);
  }],
  candelabra: [32, 54, (p) => {
    p.rect(8, 49, 16, 3, IRON[2]).rect(11, 46, 10, 3, IRON[2]).rect(15, 20, 3, 28, IRON[2]).rect(15, 20, 1, 28, IRON[3]);
    p.rect(4, 22, 25, 2, IRON[3]).rect(4, 17, 2, 6, IRON[3]).rect(27, 17, 2, 6, IRON[2]).disc(16, 33, 3, 3, GOLD[0]);
    p.rect(2, 16, 6, 2, GOLD[0]).rect(25, 16, 6, 2, GOLD[0]).rect(13, 18, 7, 2, GOLD[0]);
    p.candle(3, 16, 7);
    p.candle(26, 16, 6);
    p.candle(15, 18, 10);
  }],
  candles: [28, 24, (p) => {
    p.disc(14, 20, 12, 3, BONE[1]).disc(13, 19, 9, 2, BONE[2]);
    [[4, 5], [9, 11], [15, 8], [20, 4]].forEach(([x, h]) => p.candle(x, 20, h));
  }],
  bones: [36, 18, (p) => {
    for (const [x, y, w] of [[3, 13, 14], [15, 11, 13], [20, 15, 13]]) {
      p.rect(x, y, w, 2, BONE[2]).rect(x, y - 1, 2, 4, BONE[3]).rect(x + w - 2, y - 1, 2, 4, BONE[1]);
    }
    for (let i = 0; i < 4; i++) p.rect(17 + i * 3, 4 + Math.abs(i - 1), 1, 7, BONE[2]);
    p.skull(6, 4);
  }],
  skulls: [40, 34, (p) => {
    for (const [row, y] of [[0, 25], [1, 18], [2, 11], [3, 4]]) {
      for (let i = 0; i < 4 - row; i++) p.skull(2 + row * 4.5 + i * 9 + (row % 2), y);
    }
  }],
  rubble: [42, 22, (p) => {
    for (const [x, y, w, t, f] of [[16, 3, 12, 4, 6], [3, 9, 13, 4, 6], [25, 9, 13, 4, 7], [13, 13, 9, 3, 4], [35, 16, 5, 2, 2]]) {
      p.block(x, y, w, t, f);
    }
    p.wear(71, 10, S[2]);
  }],
  banner: [26, 50, (p) => {
    p.rect(1, 2, 24, 2, GOLD[0]).rect(1, 2, 24, 1, GOLD[1]);
    for (let x = 3; x < 23; x++) {
      const end = 40 + Math.floor(Math.abs(x - 12.5) * 0.7) - Math.floor(hash(x + 4) * 4);
      p.rect(x, 4, 1, end - 4, x % 6 < 2 ? RED[3] : x % 6 < 5 ? RED[2] : RED[1]);
    }
    p.rect(4, 4, 1, 36, GOLD[0]).rect(21, 4, 1, 36, GOLD[0]);
    // A flame crest.
    p.disc(13, 23, 5, 6, GOLD[1]).rect(12, 11, 2, 8, GOLD[1]).rect(9, 15, 2, 5, GOLD[1]).rect(15, 14, 2, 6, GOLD[1]).disc(13, 25, 2, 3, RED[1]);
  }],
  chains: [26, 48, (p) => {
    for (const [x, len] of [[6, 30], [18, 22]]) {
      p.rect(x - 2, 1, 6, 3, IRON[2]);
      for (let y = 4; y < len; y += 4) p.rect(x, y, 2, 3, IRON[3]).rect(x - 1, y + 2, 4, 2, IRON[2]);
      p.rect(x - 3, len, 8, 7, IRON[2]).rect(x - 3, len, 8, 1, IRON[3]).rect(x - 1, len + 2, 4, 5, DARK);
    }
  }],
};
function brickFace(p: Px, seed: number): void {
  p.rect(0, 0, 32, FACE_H, S[0]);
  for (let course = 0; course < 6; course++) {
    const y = course * 10 - 3;
    const shift = course % 2 ? 8 : 0;
    for (let i = -1; i < 2; i++) {
      const x = i * 16 + shift;
      // Bricks that cross the edge must match the next tile, so they take their shade from the course alone.
      const tone = hash(course * 13 + (x < 0 || x + 16 > 32 ? 0 : seed * 29 + i));
      const body = tone < 0.3 ? '#3b344f' : tone < 0.75 ? '#443c5a' : '#504867';
      p.rect(x, y, 15, 9, body).rect(x, y, 15, 1, S[3]).rect(x, y + 8, 15, 1, S[1]);
    }
  }
  p.wear(seed + 80, 14, S[1]);
  for (let x = 0; x < 32; x += 2) {
    if (hash(seed * 7 + x) > 0.55) p.rect(x, FACE_H - 2 - hash(x + seed) * 5, 2, 7, MOSS[0]);
  }
  p.rect(0, FACE_H - 2, 32, 2, DARK);
}

const MASONRY: MasonryDrawings = {
  brickA: [FACE_H, (p) => brickFace(p, 1)],
  brickB: [FACE_H, (p) => brickFace(p, 2)],
  cracked: [FACE_H, (p) => {
    brickFace(p, 3);
    let x = 14;
    for (let y = 4; y < 44; y += 2) {
      x += Math.floor(hash(y) * 5) - 2;
      p.rect(x, y, 3, 2, DARK).rect(x + 3, y, 1, 2, S[3]);
    }
    p.rect(8, 28, 9, 7, DARK).rect(8, 35, 9, 1, S[3]);
  }],
  niche: [FACE_H, (p) => {
    brickFace(p, 4);
    for (const y of [8, 31]) {
      p.rect(3, y, 26, 17, S[3]).rect(5, y + 2, 22, 13, DARK).rect(3, y + 15, 26, 2, S[4]);
      p.skull(7, y + 7);
      p.rect(17, y + 12, 9, 2, BONE[1]).rect(18, y + 9, 7, 2, BONE[2]);
    }
  }],
  pilaster: [FACE_H, (p) => {
    brickFace(p, 5);
    p.rect(6, 0, 20, FACE_H, S[3]).rect(6, 0, 3, FACE_H, S[4]).rect(23, 0, 3, FACE_H, S[1]);
    p.rect(13, 8, 1, 38, S[1]).rect(18, 8, 1, 38, S[1]);
    p.rect(4, 0, 24, 6, S[4]).rect(4, 5, 24, 1, S[1]).rect(4, 48, 24, 8, S[3]).rect(4, 48, 24, 1, S[4]);
  }],
  top: [32, (p) => {
    p.rect(0, 0, 32, 32, '#1a1626');
    for (const [x, y, w, h] of [[0, 0, 18, 15], [19, 0, 13, 15], [0, 16, 11, 15], [12, 16, 20, 15]]) {
      p.rect(x, y, w - 1, h, '#231e32').rect(x, y, w - 1, 1, '#2f2942');
    }
  }],
  cornice: [8, (p) => p.rect(0, 0, 32, 8, S[4]).rect(0, 0, 32, 2, S[5]).rect(0, 5, 32, 3, S[2]).rect(31, 0, 1, 8, S[2])],
  shaft: [FACE_H, (p) => {
    // Stacked drums, shaded darker towards the edges so the square shaft looks round.
    p.rect(0, 0, 32, FACE_H, S[2]).rect(3, 0, 26, FACE_H, '#585170').rect(7, 0, 15, FACE_H, S[3]).rect(10, 0, 5, FACE_H, '#787192');
    p.wear(91, 14, '#585170');
    for (const y of [13, 28, 42]) p.rect(0, y, 32, 1, S[1]).rect(3, y + 1, 24, 1, S[4]);
    p.rect(18, 4, 2, 5, S[2]).rect(20, 8, 2, 4, S[2]).rect(5, 32, 2, 4, S[2]).rect(7, 35, 3, 2, S[2]);
  }],
  cap: [32, (p) => {
    p.rect(0, 0, 32, 32, S[3]).rect(0, 0, 32, 1, S[4]).rect(3, 3, 26, 26, S[1]).rect(4, 4, 24, 24, S[2]);
    p.wear(95, 16, S[1]);
    // A carved cross, a crack and a chipped corner.
    p.rect(15, 8, 3, 16, S[1]).rect(10, 12, 13, 3, S[1]).rect(15, 24, 3, 1, S[3]).rect(10, 15, 5, 1, S[3]).rect(18, 15, 5, 1, S[3]);
    p.rect(22, 20, 2, 4, DARK).rect(24, 23, 2, 5, DARK).rect(26, 27, 6, 5, S[1]);
  }],
};
function buildFloorTiles(slab: HTMLCanvasElement): Record<number, FloorTileArt> {
  const make = (draw: (p: Px) => void): FloorTileArt => {
    const p = new Px(32, 32);
    draw(p);
    return { color: p.canvas, normal: generateNormalMap(p.canvas, 'sprite', 1.2) };
  };
  return {
    [SOIL]: make((p) => {
      p.rect(0, 0, 32, 32, '#37303c');
      p.wear(101, 26, '#453b47');
      p.wear(102, 18, '#292230');
      p.wear(103, 12, MOSS[0]);
      for (let i = 0; i < 5; i++) p.rect(hash(i + 110) * 30, hash(i + 120) * 26, 1, 4, MOSS[1]);
    }),
    [MOSAIC]: make((p) => {
      p.rect(0, 0, 32, 32, '#262232').rect(1, 1, 30, 30, '#49425c');
      for (let i = 0; i < 12; i++) {
        p.rect(15 - i, 4 + i, 2 + i * 2, 1, i < 2 ? GOLD[0] : '#57385a');
        p.rect(15 - i, 27 - i, 2 + i * 2, 1, i < 2 ? GOLD[0] : '#4a2f4e');
      }
      p.rect(12, 13, 8, 6, GOLD[0]).rect(14, 14, 4, 4, '#49425c');
    }),
    [BROKEN]: make((p) => {
      p.canvas.getContext('2d')!.drawImage(slab, 0, 0);
      const hole = '#211c2b';
      p.disc(12, 12, 9, 6, hole).disc(19, 18, 8, 6, hole).disc(9, 20, 4, 3, hole);
      for (const [x, y, w, h] of [[7, 9, 5, 4], [17, 14, 6, 5], [12, 17, 4, 3], [25, 25, 4, 3], [4, 26, 3, 2]]) {
        p.rect(x, y, w, h, '#4b455d').rect(x, y, w, 1, '#676079').rect(x, y + h, w, 1, '#171320');
      }
    }),
  };
}

/** Carpet tiles join up; a gold hem runs along every open edge. */
const carpet: JoinedTile = (ctx, x, y, joins) => {
  const { carpetA, carpetB } = BIOMES.crypt;
  ctx.fillStyle = carpetB;
  ctx.fillRect(x, y, 32, 32);
  ctx.fillStyle = carpetA;
  for (const [dx, dy] of [[8, 8], [24, 24]]) {
    ctx.fillRect(x + dx - 1, y + dy - 3, 2, 6);
    ctx.fillRect(x + dx - 3, y + dy - 1, 6, 2);
  }
  for (const [dr, dc] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    if (joins(dr, dc)) continue;
    const band = (from: number, size: number, color: string) => {
      ctx.fillStyle = color;
      const bx = dc === 1 ? 32 - from - size : dc ? from : 0;
      const by = dr === 1 ? 32 - from - size : dr ? from : 0;
      ctx.fillRect(x + bx, y + by, dc ? size : 32, dr ? size : 32);
    };
    band(0, 8, carpetA);
    band(3, 2, GOLD[0]);
  }
};

const SARCOPHAGUS: SolidDrawings['sarcophagus'] = [
  // Plinth.
  { w: 62, h: 7, d: 28, front: boxFace(3, S, 2), side: boxFace(4, S, 2), top: boxTop(5) },
  // Chest, with a niche for each skull.
  {
    w: 54, h: 17, d: 20, lift: 7, back: 4,
    front: (p) => {
      boxFace(6, S, 2)(p);
      for (let i = 0; i < 4; i++) {
        const x = 5 + i * 12;
        p.rect(x, 4, 9, 11, S[0]).rect(x + 1, 3, 7, 1, S[0]).rect(x, 15, 9, 1, S[4]);
        p.skull(x + 1, 6);
      }
    },
    side: (p) => {
      boxFace(7, S, 2)(p);
      p.rect(8, 4, 4, 11, S[0]).rect(5, 7, 10, 3, S[0]);
    },
    top: boxTop(8),
  },
  // Lid, with a gold band.
  {
    w: 60, h: 6, d: 26, lift: 24, back: 1,
    front: (p) => {
      boxFace(9, S, 3)(p);
      p.rect(1, 3, 57, 1, GOLD[0]);
      for (let x = 6; x < 56; x += 8) p.rect(x, 2, 2, 2, GOLD[1]);
    },
    side: (p) => {
      boxFace(10, S, 3)(p);
      p.rect(1, 3, p.w - 3, 1, GOLD[0]);
    },
    top: (p) => {
      boxTop(11)(p);
      p.rect(3, 3, 54, 1, S[2]).rect(3, 22, 54, 1, S[5]).rect(3, 3, 1, 20, S[2]).rect(56, 3, 1, 20, S[5]);
    },
  },
  // The knight lying on the lid: head, body and feet.
  {
    w: 9, h: 5, d: 10, x: -18, lift: 30, back: 9,
    front: boxFace(12, S, 3),
    side: boxFace(13, S, 3),
    top: (p) => {
      p.rect(0, 0, 9, 10, S[5]).rect(2, 3, 5, 1, S[1]).rect(4, 3, 1, 5, S[2]).rect(8, 0, 1, 10, S[3]);
    },
  },
  {
    w: 28, h: 4, d: 14, x: 1, lift: 30, back: 7,
    front: boxFace(14, S, 3),
    side: boxFace(15, S, 3),
    top: (p) => {
      boxTop(16)(p);
      // A gilded sword down the chest, hands folded on the hilt.
      p.rect(4, 6, 22, 2, GOLD[1]).rect(8, 3, 2, 8, GOLD[1]).rect(4, 5, 4, 4, S[5]);
    },
  },
  {
    w: 9, h: 3, d: 10, x: 20, lift: 30, back: 9,
    front: boxFace(17, S, 3),
    side: boxFace(18, S, 3),
    top: (p) => {
      boxTop(19)(p);
      p.rect(0, 4, 9, 2, S[2]);
    },
  },
];

/** A candle as two flat faces; its empty top is cut away. */
function candleBox(x: number, lift: number, back: number, height: number): SolidBox {
  const wax = (p: Px) => p.candle(0, p.h, height);
  return { w: 3, h: height + 6, d: 3, x, lift, back, front: wax, side: wax, top: () => {} };
}

const SOLIDS: SolidDrawings = {
  sarcophagus: SARCOPHAGUS,
  // The same tomb, its lid pushed aside to show who lies inside.
  sarcophagus_open: [
    ...SARCOPHAGUS.slice(0, 1),
    {
      ...SARCOPHAGUS[1],
      top: (p) => {
        boxTop(20)(p);
        p.rect(3, 3, 48, 14, DARK);
        p.skull(8, 6);
        p.rect(19, 8, 16, 2, BONE[2]).rect(21, 12, 11, 1, BONE[1]);
      },
    },
    { w: 22, h: 5, d: 28, x: 21, lift: 24, front: boxFace(21, S, 3), side: boxFace(22, S, 3), top: boxTop(23) },
  ],
  altar: [
    {
      w: 58, h: 17, d: 24,
      front: cut(SCENERY_ART.altar!, 3, 33),
      side: boxFace(24),
      top: (p) => {
        boxTop(25)(p);
        p.rect(15, 0, 28, p.h, RED[2]).rect(15, 0, 2, p.h, RED[3]).rect(41, 0, 2, p.h, RED[0]);
      },
    },
    { w: 8, h: 8, d: 7, lift: 17, back: 8, front: (p) => p.skull(0, 0), side: boxFace(26, BONE, 2), top: boxTop(27, BONE, 2) },
    candleBox(-22, 17, 6, 12),
    candleBox(-16, 17, 14, 8),
    candleBox(16, 17, 14, 8),
    candleBox(22, 17, 6, 13),
  ],
  bookshelf: [
    { w: 62, h: 64, d: 16, back: 6, front: cut(SCENERY_ART.bookshelf!, 1, 1), side: boxFace(28, WOOD, 1), top: boxTop(29, WOOD, 3) },
  ],
};

export const CRYPT_ART: ThemeDrawings = {
  scenery: SCENERY_ART,
  solids: SOLIDS,
  masonry: MASONRY,
  floorTiles: buildFloorTiles,
  joinedTiles: { [CARPET]: carpet },
  skylight: '#7f9dff',
};
