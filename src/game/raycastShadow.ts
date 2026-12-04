import { CANVAS_H, CANVAS_W } from './rooms';
import { Rect } from './types';

export interface LightSource {
  /** World X position */
  x: number;
  /** World Y position */
  y: number;
  /** Radius in world units (480x272 logical viewport space) */
  radius: number;
  /** RGB channels 0..255 */
  r: number;
  g: number;
  b: number;
  /** Intensity scalar 0..1.5 */
  intensity: number;
}

export const LIGHTMAP_W = 240;
export const LIGHTMAP_H = 136;

const GLOW_SIZE = 128;

export class RaycastShadowMap {
  public readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly singleCanvas: HTMLCanvasElement;
  private readonly singleCtx: CanvasRenderingContext2D;
  private readonly glowCache = new Map<number, HTMLCanvasElement>();
  private readonly hitScratch: number[] = [];

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = LIGHTMAP_W;
    this.canvas.height = LIGHTMAP_H;
    this.ctx = this.canvas.getContext('2d')!;

    this.singleCanvas = document.createElement('canvas');
    this.singleCanvas.width = LIGHTMAP_W;
    this.singleCanvas.height = LIGHTMAP_H;
    this.singleCtx = this.singleCanvas.getContext('2d')!;
  }

  /**
   * Renders atmospheric dusk ambient + per-light 2D raycast shadows cast by
   * interior wall & pillar rectangles, compositing into `this.canvas`.
   */
  public render(
    camX: number,
    camY: number,
    lights: LightSource[],
    occluders: Rect[]
  ): HTMLCanvasElement {
    const sx = LIGHTMAP_W / CANVAS_W;
    const sy = LIGHTMAP_H / CANVAS_H;

    const accum = this.ctx;
    accum.globalCompositeOperation = 'source-over';
    // Atmospheric Dusk ambient: rich indigo darkness that still reveals walls & floor outlines
    accum.fillStyle = 'rgb(48, 40, 74)';
    accum.fillRect(0, 0, LIGHTMAP_W, LIGHTMAP_H);

    accum.globalCompositeOperation = 'lighter';

    const hits = this.hitScratch;

    for (let i = 0; i < lights.length; i++) {
      const light = lights[i];
      const lx = (light.x - camX) * sx;
      const ly = (light.y - camY) * sy;
      const rad = light.radius * sx;

      if (lx + rad < 0 || lx - rad > LIGHTMAP_W || ly + rad < 0 || ly - rad > LIGHTMAP_H) {
        continue;
      }

      const peakAlpha = Math.min(1, Math.max(0.05, light.intensity));
      const glow = this.getGlow(light.r, light.g, light.b);

      // Broad phase: which occluders can actually shade this light?
      hits.length = 0;
      for (let o = 0; o < occluders.length; o++) {
        const rect = occluders[o];
        const rx0 = (rect.x - camX) * sx;
        const ry0 = (rect.y - camY) * sy;
        const rx1 = rx0 + rect.w * sx;
        const ry1 = ry0 + rect.h * sy;

        if (rx1 < lx - rad || rx0 > lx + rad || ry1 < ly - rad || ry0 > ly + rad) {
          continue;
        }
        // Skip if light origin sits inside this occluder
        if (lx >= rx0 && lx <= rx1 && ly >= ry0 && ly <= ry1) {
          continue;
        }
        hits.push(o);
      }

      // Unshadowed light: composite the cached glow straight into the accumulator.
      if (hits.length === 0) {
        accum.globalAlpha = peakAlpha;
        accum.drawImage(glow, lx - rad, ly - rad, rad * 2, rad * 2);
        accum.globalAlpha = 1;
        continue;
      }

      // Shadowed light: work only inside this light's bounding box.
      const bx0 = Math.max(0, Math.floor(lx - rad));
      const by0 = Math.max(0, Math.floor(ly - rad));
      const bx1 = Math.min(LIGHTMAP_W, Math.ceil(lx + rad));
      const by1 = Math.min(LIGHTMAP_H, Math.ceil(ly + rad));
      const bw = bx1 - bx0;
      const bh = by1 - by0;
      if (bw <= 0 || bh <= 0) continue;

      const sctx = this.singleCtx;
      sctx.globalCompositeOperation = 'source-over';
      sctx.clearRect(bx0, by0, bw, bh);
      sctx.globalAlpha = peakAlpha;
      sctx.drawImage(glow, lx - rad, ly - rad, rad * 2, rad * 2);
      sctx.globalAlpha = 1;

      // Subtract extruded umbra polygons from every occluder in range
      sctx.globalCompositeOperation = 'destination-out';
      sctx.fillStyle = 'rgba(0, 0, 0, 1)';
      const extrudeLen = rad * 1.9 + 64;

      for (let h = 0; h < hits.length; h++) {
        const rect = occluders[hits[h]];
        const rx0 = (rect.x - camX) * sx;
        const ry0 = (rect.y - camY) * sy;
        const rx1 = rx0 + rect.w * sx;
        const ry1 = ry0 + rect.h * sy;

        // Extrude back-facing edges so the front face stays lit while behind casts shadow
        if (ly > ry0) {
          this.cutShadowQuad(sctx, lx, ly, rx0, ry0, rx1, ry0, extrudeLen);
        }
        if (ly < ry1) {
          this.cutShadowQuad(sctx, lx, ly, rx1, ry1, rx0, ry1, extrudeLen);
        }
        if (lx > rx0) {
          this.cutShadowQuad(sctx, lx, ly, rx0, ry1, rx0, ry0, extrudeLen);
        }
        if (lx < rx1) {
          this.cutShadowQuad(sctx, lx, ly, rx1, ry0, rx1, ry1, extrudeLen);
        }
      }

      accum.drawImage(this.singleCanvas, bx0, by0, bw, bh, bx0, by0, bw, bh);
    }

    accum.globalCompositeOperation = 'source-over';
    return this.canvas;
  }

  /**
   * Unit-intensity radial falloff for one light colour, cached. Scaling it with
   * globalAlpha reproduces the old per-frame gradient exactly (its stops were
   * all multiples of the peak alpha), without rebuilding colour strings.
   */
  private getGlow(r: number, g: number, b: number): HTMLCanvasElement {
    const key = ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
    let glow = this.glowCache.get(key);
    if (glow) return glow;

    if (this.glowCache.size >= 96) this.glowCache.clear();
    glow = document.createElement('canvas');
    glow.width = GLOW_SIZE;
    glow.height = GLOW_SIZE;
    const gctx = glow.getContext('2d')!;
    const c = GLOW_SIZE / 2;
    const grad = gctx.createRadialGradient(c, c, 0, c, c, c);
    const rgb = `${r | 0}, ${g | 0}, ${b | 0}`;
    grad.addColorStop(0, `rgba(${rgb}, 1)`);
    grad.addColorStop(0.42, `rgba(${rgb}, 0.56)`);
    grad.addColorStop(0.78, `rgba(${rgb}, 0.16)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
    this.glowCache.set(key, glow);
    return glow;
  }

  private cutShadowQuad(
    ctx: CanvasRenderingContext2D,
    lx: number,
    ly: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    extrudeLen: number
  ): void {
    const adx = ax - lx;
    const ady = ay - ly;
    const alen = Math.hypot(adx, ady) || 1;
    const aex = ax + (adx / alen) * extrudeLen;
    const aey = ay + (ady / alen) * extrudeLen;

    const bdx = bx - lx;
    const bdy = by - ly;
    const blen = Math.hypot(bdx, bdy) || 1;
    const bex = bx + (bdx / blen) * extrudeLen;
    const bey = by + (bdy / blen) * extrudeLen;

    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.lineTo(bex, bey);
    ctx.lineTo(aex, aey);
    ctx.closePath();
    ctx.fill();
  }
}
