import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const PAL = {
  OUTLINE: '#090710',
  DEEP: '#130e1d',
  WHITE: '#fff8e7',
  BONE: '#f4e8d1',
  BONE_SHADE: '#baa692',
  CLOAK: '#272440',
  CLOAK_HI: '#46416e',
  CLOAK_SHADE: '#181529',
  EMBER: '#ff7b29',
  EMBER_DARK: '#9e2b17',
  EMBER_BRIGHT: '#ffd166',
  CRIMSON: '#e83b4a',
  CRIMSON_DARK: '#7d172c',
  SLIME: '#70e075',
  SLIME_DARK: '#226943',
  IRON: '#9aa4ba',
  IRON_HI: '#d0daef',
  IRON_DARK: '#4d566d',
  WOOD: '#8c5a3c',
  WOOD_DARK: '#4f2f20',
  GOLD: '#f4c542',
  GOLD_DARK: '#9e6b1b',
  CYAN: '#4deeea',
  CYAN_DARK: '#1b6d78',
  VIOLET: '#9d6bff',
  VIOLET_DARK: '#4b2a88',
  STONE_HI: '#77718f',
  STONE_MID: '#4c4663',
  STONE_DARK: '#2c283e',
};

export function hexToRgba(hex, a = 255) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}

export class PixelCanvas {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h * 4);
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  getAlpha(x, y) {
    if (!this.inBounds(x, y)) return 0;
    return this.data[(y * this.w + x) * 4 + 3];
  }

  px(x, y, hex, a = 255) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (!this.inBounds(ix, iy)) return;
    const [r, g, b] = typeof hex === 'string' ? hexToRgba(hex, a) : hex;
    const idx = (iy * this.w + ix) * 4;
    this.data[idx] = r;
    this.data[idx + 1] = g;
    this.data[idx + 2] = b;
    this.data[idx + 3] = a;
  }

  rect(x, y, w, h, hex, a = 255) {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    const x1 = x0 + Math.round(w);
    const y1 = y0 + Math.round(h);
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) {
        this.px(xx, yy, hex, a);
      }
    }
  }

  ditherRect(x, y, w, h, hexA, hexB) {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    for (let yy = 0; yy < h; yy++) {
      for (let xx = 0; xx < w; xx++) {
        this.px(x0 + xx, y0 + yy, (xx + yy) % 2 === 0 ? hexA : hexB);
      }
    }
  }

  ellipse(cx, cy, rx, ry, hex, a = 255) {
    const minX = Math.floor(cx - rx);
    const maxX = Math.ceil(cx + rx);
    const minY = Math.floor(cy - ry);
    const maxY = Math.ceil(cy + ry);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = (x - cx) / Math.max(0.5, rx);
        const dy = (y - cy) / Math.max(0.5, ry);
        if (dx * dx + dy * dy <= 1.0) {
          this.px(x, y, hex, a);
        }
      }
    }
  }

  line(x0, y0, x1, y1, hex, thickness = 1, a = 255) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5));
    const r = Math.max(0, (thickness - 1) / 2);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      if (r <= 0.4) {
        this.px(x, y, hex, a);
      } else {
        this.ellipse(x, y, r, r, hex, a);
      }
    }
  }

  /** Draws a clean 1px dark outline around all opaque pixels. */
  applyOutline(outlineHex = PAL.OUTLINE) {
    const copy = new Uint8Array(this.data);
    const [or, og, ob] = hexToRgba(outlineHex);
    const has = (x, y) => x >= 0 && y >= 0 && x < this.w && y < this.h && copy[(y * this.w + x) * 4 + 3] > 20;
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (has(x, y)) continue;
        if (has(x - 1, y) || has(x + 1, y) || has(x, y - 1) || has(x, y + 1)) {
          const idx = (y * this.w + x) * 4;
          this.data[idx] = or;
          this.data[idx + 1] = og;
          this.data[idx + 2] = ob;
          this.data[idx + 3] = 255;
        }
      }
    }
  }

  /** Subtle top-left rim light + bottom shadow across interior non-outline pixels. */
  applyBevelShading() {
    const copy = new Uint8Array(this.data);
    const isOpaque = (x, y) => x >= 0 && y >= 0 && x < this.w && y < this.h && copy[(y * this.w + x) * 4 + 3] > 20;
    for (let y = 1; y < this.h - 1; y++) {
      for (let x = 1; x < this.w - 1; x++) {
        const idx = (y * this.w + x) * 4;
        if (copy[idx + 3] <= 20) continue;
        // Preserve pure outline or white highlight pixels
        if (copy[idx] + copy[idx + 1] + copy[idx + 2] < 45) continue;
        const topAir = !isOpaque(x, y - 2);
        const botAir = !isOpaque(x, y + 2);
        if (topAir) {
          this.data[idx] = Math.min(255, copy[idx] + 18);
          this.data[idx + 1] = Math.min(255, copy[idx + 1] + 16);
          this.data[idx + 2] = Math.min(255, copy[idx + 2] + 12);
        } else if (botAir) {
          this.data[idx] = Math.max(0, Math.round(copy[idx] * 0.82));
          this.data[idx + 1] = Math.max(0, Math.round(copy[idx + 1] * 0.8));
          this.data[idx + 2] = Math.max(0, Math.round(copy[idx + 2] * 0.84));
        }
      }
    }
  }

  /** Bakes a Sobel tangent-space normal map from sprite silhouette & luminance. */
  bakeNormalCanvas(strength = 2.6) {
    const norm = new PixelCanvas(this.w, this.h);
    const heightAt = (x, y) => {
      const cx = Math.max(0, Math.min(this.w - 1, x));
      const cy = Math.max(0, Math.min(this.h - 1, y));
      const idx = (cy * this.w + cx) * 4;
      const a = this.data[idx + 3] / 255;
      if (a <= 0.05) return 0;
      const lum = (0.299 * this.data[idx] + 0.587 * this.data[idx + 1] + 0.114 * this.data[idx + 2]) / 255;
      return a * (0.45 + 0.55 * lum);
    };

    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const a = this.getAlpha(x, y);
        if (a <= 10) {
          norm.px(x, y, [128, 128, 255, 255]);
          continue;
        }
        const tl = heightAt(x - 1, y - 1);
        const t = heightAt(x, y - 1);
        const tr = heightAt(x + 1, y - 1);
        const l = heightAt(x - 1, y);
        const r = heightAt(x + 1, y);
        const bl = heightAt(x - 1, y + 1);
        const b = heightAt(x, y + 1);
        const br = heightAt(x + 1, y + 1);

        const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
        const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
        const nx = -dx * strength;
        const ny = dy * strength;
        const nz = 1.0;
        const len = Math.hypot(nx, ny, nz);
        norm.px(x, y, [
          Math.round(((nx / len) * 0.5 + 0.5) * 255),
          Math.round(((ny / len) * 0.5 + 0.5) * 255),
          Math.round(((nz / len) * 0.5 + 0.5) * 255),
          255,
        ]);
      }
    }
    return norm;
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, 'ascii');
  const body = Buffer.concat([name, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

export function writePng(filePath, pixelCanvas) {
  const { w, h, data } = pixelCanvas;
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    const srcOff = y * w * 4;
    raw.set(data.subarray(srcOff, srcOff + w * 4), y * stride + 1);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = deflateSync(raw, { level: 9 });
  const png = Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, png);
}
