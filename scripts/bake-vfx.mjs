import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PixelCanvas, writePng } from './lib/pixelCanvas.mjs';
import { buildAllVfxEffects } from './lib/vfxEffects.mjs';

const OUT_DIR = join(process.cwd(), 'public', 'assets', 'vfx');
const PREVIEW_DIR =
  '/Users/furkan/.gemini/antigravity/brain/d4aa606e-2289-4278-abeb-89f6c699e934/scratch/vfx-previews';

function blitScaled(dst, src, dx, dy, scale) {
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const si = (y * src.w + x) * 4;
      const a = src.data[si + 3];
      if (a === 0) continue;
      const rgba = [src.data[si], src.data[si + 1], src.data[si + 2], a];
      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          dst.px(dx + x * scale + sx, dy + y * scale + sy, rgba, a);
        }
      }
    }
  }
}

function buildContactSheet(effect, scale = 4) {
  const cols = effect.frames <= 8 ? 4 : 5;
  const rows = Math.ceil(effect.frames / cols);
  const cellW = effect.frameW * scale;
  const cellH = effect.frameH * scale;
  const pad = 6;
  const sheet = new PixelCanvas(cols * (cellW + pad) + pad, rows * (cellH + pad) + pad);
  sheet.rect(0, 0, sheet.w, sheet.h, '#090710');

  for (let i = 0; i < effect.frames; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const x = pad + c * (cellW + pad);
    const y = pad + r * (cellH + pad);
    sheet.rect(x, y, cellW, cellH, '#161224');
    // Border
    for (let bx = 0; bx < cellW; bx++) {
      sheet.px(x + bx, y, '#38304d');
      sheet.px(x + bx, y + cellH - 1, '#38304d');
    }
    for (let by = 0; by < cellH; by++) {
      sheet.px(x, y + by, '#38304d');
      sheet.px(x + cellW - 1, y + by, '#38304d');
    }
    blitScaled(sheet, effect.canvases[i], x, y, scale);
  }
  return sheet;
}

function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(PREVIEW_DIR, { recursive: true });

  const effects = buildAllVfxEffects();
  const manifest = { version: 1, sheets: {} };

  for (const fx of effects) {
    const strip = new PixelCanvas(fx.frameW * fx.frames, fx.frameH);
    for (let i = 0; i < fx.frames; i++) {
      blitScaled(strip, fx.canvases[i], i * fx.frameW, 0, 1);
    }
    const stripFile = `${fx.id}.png`;
    writePng(join(OUT_DIR, stripFile), strip);

    const preview = buildContactSheet(fx, 4);
    writePng(join(PREVIEW_DIR, `${fx.id}_sheet.png`), preview);

    manifest.sheets[fx.id] = {
      file: `/assets/vfx/${stripFile}`,
      frameW: fx.frameW,
      frameH: fx.frameH,
      frames: fx.frames,
      fps: fx.fps,
    };
  }

  writeFileSync(join(OUT_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Baked ${effects.length} pixel VFX sprite sheets + 4x contact sheets -> public/assets/vfx/`);
}

main();
