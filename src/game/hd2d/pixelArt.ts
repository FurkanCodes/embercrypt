import { generateNormalMap } from '../normalMap';
import { PALETTE } from '../palette';
import type { SceneryKind } from '../types';
import { hash } from './emberStamps';
import type { ModelPart, ModelSet, Point } from './sceneryModels';

/** Stone, darkest to lightest. */
export const S = ['#1d1929', '#322c44', '#4a4360', '#676081', '#8b84a4', '#b4adc6'];
export const BONE = ['#5b5148', '#93876f', '#c9bd9c', '#f0e8cc'];
export const WOOD = ['#26150f', '#452818', '#6b4126', '#8f5c36'];
export const IRON = ['#171722', '#2f3346', '#4c5268', '#7c86a2'];
export const RED = ['#3a0f1e', '#6b1a2e', '#9c2a3c', '#c94552'];
export const MOSS = ['#1c3a30', '#2c5a42', '#478059'];
export const GOLD = [PALETTE.GOLD_DARK, PALETTE.GOLD];
/** Painted in these colours, a pixel glows by itself. */
export const FLAME = ['#ff7b29', '#ffd166', '#fff3c4'];
/** These glow too: two teals for mushrooms, two violets for crystals. */
export const GLOW = ['#2fc9bb', '#9dfff0', '#a06bff', '#e2c8ff'];
export const DARK = '#0c0914';

/** A small pixel canvas. Everything here is drawn at two pixels per world unit. */
export class Px {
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

  /** Copies another canvas on, with its pixel (x, y) at this one's top-left corner. */
  public stamp(source: HTMLCanvasElement, x: number, y: number): this {
    this.ctx.drawImage(source, -x, -y);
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
/** Size in pixels, then the painter. */
export type Drawing = [w: number, h: number, draw: (p: Px) => void];
export type SceneryDrawings = Partial<Record<SceneryKind, Drawing>>;

/** A box face cut from a prop's flat drawing, so both always match. */
export function cut([w, h, draw]: Drawing, x: number, y: number): (p: Px) => void {
  return (p) => {
    const whole = new Px(w, h);
    draw(whole);
    p.stamp(whole.canvas, x, y);
  };
}

/** An upright box face: lit along the top and left, shaded to the right and along the foot. */
export function boxFace(seed: number, ramp = S, base = 2): (p: Px) => void {
  return (p) => {
    const at = (i: number) => ramp[Math.max(0, Math.min(ramp.length - 1, i))];
    p.rect(0, 0, p.w, p.h, at(base));
    p.rect(0, 0, p.w, 1, at(base + 2)).rect(0, 0, 1, p.h, at(base + 1));
    p.rect(p.w - 2, 0, 2, p.h, at(base - 1)).rect(0, p.h - 1, p.w, 1, at(base - 2));
    p.wear(seed, Math.round((p.w * p.h) / 90), at(base - 1));
  };
}

/** A box's top, seen from above, so lighter than any face. */
export function boxTop(seed: number, ramp = S, base = 4): (p: Px) => void {
  return (p) => {
    const at = (i: number) => ramp[Math.max(0, Math.min(ramp.length - 1, i))];
    p.rect(0, 0, p.w, p.h, at(base));
    p.rect(0, p.h - 1, p.w, 1, at(base + 1)).rect(0, 0, 1, p.h, at(base + 1));
    p.rect(0, 0, p.w, 1, at(base - 1)).rect(p.w - 1, 0, 1, p.h, at(base - 2));
    p.wear(seed, Math.round((p.w * p.h) / 110), at(base - 1));
  };
}

/**
 * One box of a solid prop, in pixels. `lift` is its height off the floor, `back` how far
 * its front sits behind the prop's front. `x` shifts it from the centre.
 */
export interface SolidBox {
  w: number;
  h: number;
  d: number;
  x?: number;
  lift?: number;
  back?: number;
  front: (p: Px) => void;
  top: (p: Px) => void;
  side: (p: Px) => void;
}

/** Props listed here stand in the room as stacked boxes instead of a flat card. */
export type SolidDrawings = Partial<Record<SceneryKind, SolidBox[]>>;

/** A packed box: the same measures in world units, with each face's place in the atlas. */
export interface AtlasBox {
  w: number;
  h: number;
  d: number;
  x: number;
  lift: number;
  back: number;
  front: AtlasRect['uv'];
  top: AtlasRect['uv'];
  side: AtlasRect['uv'];
}

/** One straight run of a drawing's silhouette, from which its thickness is built. */
export interface PropEdge {
  side: 'top' | 'left' | 'right';
  /** The border itself, in world units from the drawing's bottom-left corner. */
  x: number;
  y: number;
  length: number;
  /** The pixels just inside the ink line, which colour the face. */
  uv: [number, number, number, number];
}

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
  rects: Partial<Record<SceneryKind, AtlasRect>>;
  solids: Partial<Record<SceneryKind, AtlasBox[]>>;
  edges: Partial<Record<SceneryKind, PropEdge[]>>;
  /** Props that are modelled outright, each part with its skin's place in the atlas. */
  models: Partial<Record<SceneryKind, { uv: AtlasRect['uv']; sections: Point[][] }[]>>;
}

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!];
}

/** A copy holding only the pixels that glow. */
function glowOnly(src: HTMLCanvasElement): HTMLCanvasElement {
  const [out, ctx] = makeCanvas(src.width, src.height);
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const glowing = new Set([...FLAME, ...GLOW].map((hex) => parseInt(hex.slice(1), 16)));
  for (let i = 0; i < img.data.length; i += 4) {
    const [r, g, b] = img.data.subarray(i, i + 3);
    if (!glowing.has((r << 16) | (g << 8) | b)) img.data.fill(0, i, i + 3);
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/**
 * Traces the top and sides of an outlined drawing. `x0` and `y0` are its place in a
 * `size` square atlas. Glowing pixels get no thickness, so flames stay flat.
 */
function traceEdges(px: Px, x0: number, y0: number, size: number): PropEdge[] {
  const { w, h } = px;
  const data = px.canvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const glowing = new Set([...FLAME, ...GLOW].map((hex) => parseInt(hex.slice(1), 16)));
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 0;
  const glows = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return glowing.has((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
  };
  const edges: PropEdge[] = [];
  const trace = (side: PropEdge['side'], dx: number, dy: number) => {
    const across = side === 'top';
    for (let line = 0; line < (across ? h : w); line++) {
      let start = -1;
      for (let at = 0; at <= (across ? w : h); at++) {
        const x = across ? at : line;
        const y = across ? line : at;
        // A border pixel is solid, open on this side, and has a solid pixel behind it to take colour from.
        const edge = solid(x, y) && !solid(x + dx, y + dy) && solid(x - dx, y - dy) && !glows(x - dx, y - dy);
        if (edge && start < 0) start = at;
        if (edge || start < 0) continue;
        const length = at - start;
        const left = x0 + (across ? start : line - dx);
        const top = y0 + (across ? line - dy : start);
        edges.push({
          side,
          x: (across ? start : line + (dx > 0 ? 1 : 0)) / 2,
          y: (h - (across ? line : at)) / 2,
          length: length / 2,
          uv: [left / size, 1 - (top + (across ? 1 : length)) / size, (left + (across ? length : 1)) / size, 1 - top / size],
        });
        start = -1;
      }
    }
  };
  trace('top', 0, -1);
  trace('left', -1, 0);
  trace('right', 1, 0);
  return edges;
}

class AtlasFull extends Error {}

/** Packs a theme's props into one sheet, doubling it when they no longer fit. */
export function buildSceneryAtlas(
  drawings: SceneryDrawings,
  solidDrawings: SolidDrawings = {},
  modelSet?: ModelSet
): SceneryAtlas {
  for (let size = 512; size < 4096; size *= 2) {
    try {
      return packScenery(size, drawings, solidDrawings, modelSet);
    } catch (error) {
      if (!(error instanceof AtlasFull)) throw error;
    }
  }
  return packScenery(4096, drawings, solidDrawings, modelSet);
}

function packScenery(size: number, drawings: SceneryDrawings, solidDrawings: SolidDrawings, modelSet?: ModelSet): SceneryAtlas {
  const [color, cctx] = makeCanvas(size, size);
  const [normal, nctx] = makeCanvas(size, size);
  nctx.fillStyle = 'rgb(128, 128, 255)';
  nctx.fillRect(0, 0, size, size);
  const rects: SceneryAtlas['rects'] = {};
  const edges: SceneryAtlas['edges'] = {};
  let x = 0;
  let y = 0;
  let rowH = 0;
  const pack = (w: number, h: number, draw: (p: Px) => void, outline: boolean) => {
    const px = new Px(w, h);
    draw(px);
    if (outline) px.outline();
    if (x + w > size) {
      x = 0;
      y += rowH + 2;
      rowH = 0;
    }
    if (y + h > size) throw new AtlasFull('Scenery atlas is full');
    cctx.drawImage(px.canvas, x, y);
    nctx.drawImage(generateNormalMap(px.canvas, 'prop', 2.2), x, y);
    const uv: AtlasRect['uv'] = [x / size, 1 - (y + h) / size, (x + w) / size, 1 - y / size];
    const placed = { uv, px, x, y };
    x += w + 2;
    rowH = Math.max(rowH, h);
    return placed;
  };
  for (const [kind, [w, h, draw]] of Object.entries(drawings) as [SceneryKind, Drawing][]) {
    const placed = pack(w, h, draw, true);
    rects[kind] = { uv: placed.uv, w: w / 2, h: h / 2 };
    edges[kind] = traceEdges(placed.px, placed.x, placed.y, size);
  }
  const solids: SceneryAtlas['solids'] = {};
  for (const [kind, boxes] of Object.entries(solidDrawings) as [SceneryKind, SolidBox[]][]) {
    solids[kind] = boxes.map((box) => ({
      w: box.w / 2,
      h: box.h / 2,
      d: box.d / 2,
      x: (box.x ?? 0) / 2,
      lift: (box.lift ?? 0) / 2,
      back: (box.back ?? 0) / 2,
      front: pack(box.w, box.h, box.front, false).uv,
      top: pack(box.w, box.d, box.top, false).uv,
      side: pack(box.d, box.h, box.side, false).uv,
    }));
  }
  const models: SceneryAtlas['models'] = {};
  const skins = new Map<ModelPart['skin'], AtlasRect['uv']>();
  for (const kind of Object.keys(drawings) as SceneryKind[]) {
    models[kind] = modelSet?.parts[kind]?.map(({ skin, sections }: ModelPart) => {
      let uv = skins.get(skin);
      if (!uv) skins.set(skin, (uv = pack(16, 16, modelSet!.skins[skin], false).uv));
      return { uv, sections };
    });
  }
  return { color, normal, glow: glowOnly(color), rects, solids, edges, models };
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

/** Pixel height of a wall face, which covers 28 world units. */
export const FACE_H = 56;
/** Every part is 32 pixels wide. */
export type MasonryDrawings = Record<MasonryPart, [h: number, draw: (p: Px) => void]>;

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

const RIPPLE_FRAMES = 4;
const RIPPLE_ROWS = 4;

export interface RippleAtlas {
  canvas: HTMLCanvasElement;
  frames: number;
  /** Glints for still water. */
  pool: (pick: number) => AtlasRect['uv'];
  /** Streaks for falling water. */
  fall: AtlasRect['uv'];
}

/** Moving light on water: animation frames side by side, different patterns down the rows. */
export function buildRippleAtlas(): RippleAtlas {
  const rows = RIPPLE_ROWS + 1;
  const [canvas, ctx] = makeCanvas(RIPPLE_FRAMES * 32, rows * 32);
  ctx.fillStyle = '#ffffff';
  for (let f = 0; f < RIPPLE_FRAMES; f++) {
    for (let row = 0; row < RIPPLE_ROWS; row++) {
      for (let i = 0; i < 3; i++) {
        // Each glint grows, then shrinks, out of step with the others.
        const life = [4, 8, 12, 6][(f + i + row) % RIPPLE_FRAMES];
        const x = 8 + Math.floor(hash(row * 13 + i * 5 + 400) * 16);
        const y = 3 + i * 10 + Math.floor(hash(row * 7 + i * 3 + 420) * 6);
        ctx.fillRect(f * 32 + x - life / 2, row * 32 + y, life, 1);
      }
    }
    for (let x = 1; x < 31; x += 3) {
      const start = Math.floor(hash(x + 440) * 32) + f * 8;
      for (let i = 0; i < 9; i++) ctx.fillRect(f * 32 + x, RIPPLE_ROWS * 32 + ((start + i) % 32), 1, 1);
    }
  }
  const uv = (row: number): AtlasRect['uv'] => [0, 1 - (row + 1) / rows, 1 / RIPPLE_FRAMES, 1 - row / rows];
  return { canvas, frames: RIPPLE_FRAMES, pool: (pick) => uv(Math.floor(pick * RIPPLE_ROWS)), fall: uv(RIPPLE_ROWS) };
}

export interface LightAtlas {
  canvas: HTMLCanvasElement;
  pool: AtlasRect['uv'];
  shaft: AtlasRect['uv'];
}
export function buildMasonryAtlas(drawings: MasonryDrawings): MasonryAtlas {
  const parts = Object.keys(drawings) as MasonryPart[];
  const [color, cctx] = makeCanvas(parts.length * 32, 64);
  const [normal, nctx] = makeCanvas(color.width, color.height);
  const uv = {} as MasonryAtlas['uv'];
  parts.forEach((part, i) => {
    const [h, draw] = drawings[part];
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
