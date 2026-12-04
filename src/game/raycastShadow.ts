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

export class RaycastShadowMap {
  public readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly singleCanvas: HTMLCanvasElement;
  private readonly singleCtx: CanvasRenderingContext2D;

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

    for (let i = 0; i < lights.length; i++) {
      const light = lights[i];
      const lx = (light.x - camX) * sx;
      const ly = (light.y - camY) * sy;
      const rad = light.radius * sx;

      if (lx + rad < 0 || lx - rad > LIGHTMAP_W || ly + rad < 0 || ly - rad > LIGHTMAP_H) {
        continue;
      }

      const sctx = this.singleCtx;
      sctx.globalCompositeOperation = 'source-over';
      sctx.clearRect(0, 0, LIGHTMAP_W, LIGHTMAP_H);

      const peakAlpha = Math.min(1, Math.max(0.05, light.intensity));
      const grad = sctx.createRadialGradient(lx, ly, 0, lx, ly, rad);
      grad.addColorStop(0, `rgba(${light.r}, ${light.g}, ${light.b}, ${peakAlpha})`);
      grad.addColorStop(0.42, `rgba(${light.r}, ${light.g}, ${light.b}, ${peakAlpha * 0.56})`);
      grad.addColorStop(0.78, `rgba(${light.r}, ${light.g}, ${light.b}, ${peakAlpha * 0.16})`);
      grad.addColorStop(1, `rgba(${light.r}, ${light.g}, ${light.b}, 0)`);

      sctx.fillStyle = grad;
      sctx.fillRect(lx - rad, ly - rad, rad * 2, rad * 2);

      // Subtract extruded umbra polygons from every occluder in range
      sctx.globalCompositeOperation = 'destination-out';
      sctx.fillStyle = 'rgba(0, 0, 0, 1)';
      const extrudeLen = rad * 1.9 + 64;

      for (let o = 0; o < occluders.length; o++) {
        const rect = occluders[o];
        const rx0 = (rect.x - camX) * sx;
        const ry0 = (rect.y - camY) * sy;
        const rx1 = rx0 + rect.w * sx;
        const ry1 = ry0 + rect.h * sy;

        // Broad-phase AABB cull against light radius
        if (rx1 < lx - rad || rx0 > lx + rad || ry1 < ly - rad || ry0 > ly + rad) {
          continue;
        }
        // Skip if light origin sits inside this occluder
        if (lx >= rx0 && lx <= rx1 && ly >= ry0 && ly <= ry1) {
          continue;
        }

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

      accum.drawImage(this.singleCanvas, 0, 0);
    }

    accum.globalCompositeOperation = 'source-over';
    return this.canvas;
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
