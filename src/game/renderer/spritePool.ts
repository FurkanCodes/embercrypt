import { Container, Sprite, Texture } from 'pixi.js';
import { ScreenMode } from '../types';

export class SpritePool {
  private readonly items: Sprite[] = [];
  private cursor = 0;

  constructor(private readonly parent: Container) {}

  public beginFrame(): void {
    this.cursor = 0;
  }

  public acquire(tex: Texture): Sprite {
    let spr = this.items[this.cursor];
    if (!spr) {
      spr = new Sprite(tex);
      this.items.push(spr);
      this.parent.addChild(spr);
    } else if (spr.texture !== tex) {
      spr.texture = tex;
    }
    this.cursor++;
    spr.visible = true;
    spr.alpha = 1;
    spr.tint = 0xffffff;
    spr.rotation = 0;
    spr.scale.set(1, 1);
    spr.anchor.set(0, 0);
    spr.blendMode = 'normal';
    spr.zIndex = 0;
    return spr;
  }

  public endFrame(): void {
    for (let i = this.cursor; i < this.items.length; i++) {
      this.items[i].visible = false;
    }
  }
}

export class CanvasTextureCache {
  private readonly cache = new Map<HTMLCanvasElement, Texture>();

  public get(canvas: HTMLCanvasElement): Texture {
    let tex = this.cache.get(canvas);
    if (!tex) {
      tex = Texture.from(canvas);
      tex.source.scaleMode = 'nearest';
      this.cache.set(canvas, tex);
    }
    return tex;
  }
}

export function hexToRgb255(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [255, 150, 60];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function isMenuBackgroundMode(mode: ScreenMode): boolean {
  return (
    mode === 'title' ||
    mode === 'heroes' ||
    mode === 'coop' ||
    mode === 'records' ||
    mode === 'lobby'
  );
}

const tintCache = new Map<string, number>();

/**
 * Pixi runs a full colord() parse whenever a string colour differs from the last
 * one it saw (tints, Graphics fills and strokes), which allocates every time.
 * The renderer reuses a small set of palette colours, so convert each once.
 */
export function tintOf(color: string | number): number | string {
  if (typeof color === 'number') return color;
  const hit = tintCache.get(color);
  if (hit !== undefined) return hit;
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  const n = parseInt(color.slice(1), 16);
  tintCache.set(color, n);
  return n;
}
