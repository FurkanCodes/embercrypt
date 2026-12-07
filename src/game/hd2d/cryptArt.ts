import { BROKEN, MOSAIC, SOIL } from '../floorKinds';
import { generateNormalMap } from '../normalMap';
import { PALETTE } from '../palette';
import type { SceneryKind } from '../types';
import { hash } from './emberStamps';

/** Stone, darkest to lightest. */
const S = ['#1d1929', '#322c44', '#4a4360', '#676081', '#8b84a4', '#b4adc6'];
const BONE = ['#5b5148', '#93876f', '#c9bd9c', '#f0e8cc'];
const WOOD = ['#26150f', '#452818', '#6b4126', '#8f5c36'];
const IRON = ['#171722', '#2f3346', '#4c5268', '#7c86a2'];
const RED = ['#3a0f1e', '#6b1a2e', '#9c2a3c', '#c94552'];
const MOSS = ['#1c3a30', '#2c5a42', '#478059'];
const GOLD = [PALETTE.GOLD_DARK, PALETTE.GOLD];
/** Painted in these colours, a pixel glows by itself. */
const FLAME = ['#ff7b29', '#ffd166', '#fff3c4'];
const DARK = '#0c0914';

/** A small pixel canvas. Everything here is drawn at two pixels per world unit. */
class Px {
  public readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;

  constructor(
    public readonly w: number,
    public readonly h: number
  ) {
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  }

  public rect(x: number, y: number, w: number, h: number, color: string): this {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    return this;
  }

  public clear(x: number, y: number, w: number, h: number): void {
    this.ctx.clearRect(x, y, w, h);
  }

  public disc(cx: number, cy: number, rx: number, ry: number, color: string): this {
    for (let y = -Math.ceil(ry); y <= ry; y++) {
      const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - ((y + 0.5) / ry) ** 2)));
      if (half > 0) this.rect(cx - half, cy + y, half * 2, 1, color);
    }
    return this;
  }

  /** A tapering stroke, lit from the left. */
  public limb(x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, ramp: string[]): void {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const w = Math.max(1, Math.round(w0 + (w1 - w0) * t));
      const x = Math.round(x0 + (x1 - x0) * t - w / 2);
      const y = Math.round(y0 + (y1 - y0) * t);
      this.rect(x, y, w, 2, ramp[1]);
      this.rect(x, y, Math.ceil(w / 3), 2, ramp[2]);
      if (w > 2) this.rect(x + w - 1, y, 1, 2, ramp[0]);
    }
  }

  /** A stone block seen from above and in front: a lit top, then a shaded face. */
  public block(x: number, y: number, w: number, top: number, face: number, ramp = S): void {
    this.rect(x, y, w, top, ramp[4] ?? ramp[3]);
    this.rect(x, y, w, 1, ramp[5] ?? ramp[3]);
    this.rect(x, y + top, w, face, ramp[2]);
    this.rect(x, y + top, w, 1, ramp[3]);
    this.rect(x, y + top, 1, face, ramp[3]);
    this.rect(x + w - 2, y + top, 2, face, ramp[1]);
    this.rect(x, y + top + face - 2, w, 2, ramp[1]);
  }

  public skull(x: number, y: number): void {
    this.rect(x + 1, y, 6, 6, BONE[2]).rect(x, y + 1, 8, 4, BONE[2]);
    this.rect(x + 1, y, 4, 1, BONE[3]).rect(x, y + 1, 2, 2, BONE[3]);
    this.rect(x + 1, y + 3, 2, 2, DARK).rect(x + 5, y + 3, 2, 2, DARK);
    this.rect(x + 2, y + 6, 4, 2, BONE[1]).rect(x + 3, y + 6, 1, 2, DARK).rect(x + 7, y + 2, 1, 3, BONE[1]);
  }

  public candle(x: number, base: number, height: number): void {
    this.rect(x, base - height, 3, height, BONE[2]).rect(x + 2, base - height, 1, height, BONE[1]);
    this.rect(x, base - height - 4, 3, 4, FLAME[0]);
    this.rect(x + 1, base - height - 6, 1, 3, FLAME[1]).rect(x + 1, base - height - 3, 1, 2, FLAME[2]);
  }

  /** Chips and stains on whatever is already painted. */
  public wear(seed: number, count: number, color: string): void {
    this.ctx.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < count; i++) {
      const at = seed * 97 + i * 7;
      this.rect(hash(at) * this.w, hash(at + 1) * this.h, 1 + hash(at + 2) * 3, 1 + hash(at + 3) * 2, color);
    }
    this.ctx.globalCompositeOperation = 'source-over';
  }

  /** Adds the one-pixel ink line every sprite in the game has. */
  public outline(): this {
    const { w, h } = this;
    const src = this.ctx.getImageData(0, 0, w, h).data;
    const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && src[(y * w + x) * 4 + 3] > 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (solid(x, y)) continue;
        if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) {
          this.rect(x, y, 1, 1, PALETTE.OUTLINE);
        }
      }
    }
    return this;
  }
}

type DrawnKind = Exclude<SceneryKind, 'moonbeam'>;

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

const DRAW: Record<DrawnKind, [w: number, h: number, draw: (p: Px) => void]> = {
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

export interface AtlasRect {
  /** Texture coordinates: left, bottom, right, top. */
  uv: [number, number, number, number];
  /** World size. */
  w: number;
  h: number;
}

export interface SceneryAtlas {
  color: HTMLCanvasElement;
  normal: HTMLCanvasElement;
  glow: HTMLCanvasElement;
  rects: Record<DrawnKind, AtlasRect>;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!];
}

/** A copy holding only the flame pixels. */
function flamesOnly(src: HTMLCanvasElement): HTMLCanvasElement {
  const [out, ctx] = makeCanvas(src.width, src.height);
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const flames = new Set(FLAME.map((hex) => parseInt(hex.slice(1), 16)));
  for (let i = 0; i < img.data.length; i += 4) {
    const [r, g, b] = img.data.subarray(i, i + 3);
    if (!flames.has((r << 16) | (g << 8) | b)) img.data.fill(0, i, i + 3);
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

export function buildSceneryAtlas(): SceneryAtlas {
  const size = 512;
  const [color, cctx] = makeCanvas(size, size);
  const [normal, nctx] = makeCanvas(size, size);
  nctx.fillStyle = 'rgb(128, 128, 255)';
  nctx.fillRect(0, 0, size, size);
  const rects = {} as Record<DrawnKind, AtlasRect>;
  let x = 0;
  let y = 0;
  let rowH = 0;
  for (const kind of Object.keys(DRAW) as DrawnKind[]) {
    const [w, h, draw] = DRAW[kind];
    const px = new Px(w, h);
    draw(px);
    px.outline();
    if (x + w > size) {
      x = 0;
      y += rowH + 2;
      rowH = 0;
    }
    cctx.drawImage(px.canvas, x, y);
    nctx.drawImage(generateNormalMap(px.canvas, 'prop', 2.2), x, y);
    rects[kind] = { uv: [x / size, 1 - (y + h) / size, (x + w) / size, 1 - y / size], w: w / 2, h: h / 2 };
    x += w + 2;
    rowH = Math.max(rowH, h);
  }
  return { color, normal, glow: flamesOnly(color), rects };
}

export type MasonryPart =
  | 'brickA'
  | 'brickB'
  | 'cracked'
  | 'niche'
  | 'pilaster'
  | 'top'
  | 'cornice'
  | 'shaft'
  | 'cap';

export interface MasonryAtlas {
  color: HTMLCanvasElement;
  normal: HTMLCanvasElement;
  uv: Record<MasonryPart, AtlasRect['uv']>;
}

const FACE_H = 56;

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

const MASONRY: Record<MasonryPart, [h: number, draw: (p: Px) => void]> = {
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

/** Stepped light in chunky pixels: a pool on the left half, a falling shaft on the right. */
export function buildLightAtlas(): LightAtlas {
  const size = 32;
  const [canvas, ctx] = makeCanvas(size * 2, size);
  const steps = 6;
  const plot = (x: number, y: number, level: number) => {
    const shown = Math.floor(level * steps + ((x + y) % 2) * 0.5) / steps;
    if (shown <= 0) return;
    ctx.fillStyle = `rgba(255,255,255,${Math.min(1, shown)})`;
    ctx.fillRect(x, y, 1, 1);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const across = Math.abs(x + 0.5 - size / 2) / (size / 2);
      const down = Math.abs(y + 0.5 - size / 2) / (size / 2);
      plot(x, y, Math.max(0, 1 - Math.hypot(across, down)));
      plot(x + size, y, Math.max(0, 1 - across) * Math.min(1, ((y + 0.5) / size) * 1.4, ((size - y) / size) * 5));
    }
  }
  return { canvas, pool: [0, 0, 0.5, 1], shaft: [0.5, 0, 1, 1] };
}

export interface LightAtlas {
  canvas: HTMLCanvasElement;
  pool: AtlasRect['uv'];
  shaft: AtlasRect['uv'];
}

export function buildMasonryAtlas(): MasonryAtlas {
  const parts = Object.keys(MASONRY) as MasonryPart[];
  const [color, cctx] = makeCanvas(parts.length * 32, 64);
  const [normal, nctx] = makeCanvas(color.width, color.height);
  const uv = {} as MasonryAtlas['uv'];
  parts.forEach((part, i) => {
    const [h, draw] = MASONRY[part];
    const px = new Px(32, h);
    draw(px);
    cctx.drawImage(px.canvas, i * 32, 0);
    nctx.drawImage(generateNormalMap(px.canvas, 'floor', 2.2), i * 32, 0);
    // Pull the edges in a hair so neighbouring parts never bleed through.
    const e = 0.02;
    uv[part] = [(i * 32 + e) / color.width, 1 - (h - e) / 64, (i * 32 + 32 - e) / color.width, 1 - e / 64];
  });
  return { color, normal, uv };
}

export interface CryptFloorTile {
  color: HTMLCanvasElement;
  normal: HTMLCanvasElement;
}

export function buildCryptFloorTiles(slab: HTMLCanvasElement): Record<number, CryptFloorTile> {
  const make = (draw: (p: Px) => void): CryptFloorTile => {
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
