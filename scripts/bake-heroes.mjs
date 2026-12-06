import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildAllHeroSheets } from './lib/heroSheetFrames.mjs';
import { PixelCanvas, writePng } from './lib/pixelCanvas.mjs';

const OUT_DIR = join(process.cwd(), 'public', 'assets', 'heroes');
const PREVIEW_DIR =
  '/Users/furkan/.gemini/antigravity/brain/d4aa606e-2289-4278-abeb-89f6c699e934/scratch/hero-previews';

const FRAME_W = 48;
const FRAME_H = 48;
const ROW_PAD = 2;

function blitCanvas(dst, src, dx, dy, scale = 1) {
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

function buildHeroContactSheet(hero, scale = 4) {
  const clipEntries = Object.entries(hero.clips);
  const maxFrames = Math.max(...clipEntries.map(([, cl]) => cl.frames.length));
  const cellW = FRAME_W * scale;
  const cellH = FRAME_H * scale;
  const pad = 6;
  const sheet = new PixelCanvas(maxFrames * (cellW + pad) + pad, clipEntries.length * (cellH + pad) + pad);
  sheet.rect(0, 0, sheet.w, sheet.h, '#090710');

  for (let r = 0; r < clipEntries.length; r++) {
    const [, clip] = clipEntries[r];
    for (let c = 0; c < clip.frames.length; c++) {
      const x = pad + c * (cellW + pad);
      const y = pad + r * (cellH + pad);
      sheet.rect(x, y, cellW, cellH, '#161224');
      for (let bx = 0; bx < cellW; bx++) {
        sheet.px(x + bx, y, '#38304d');
        sheet.px(x + bx, y + cellH - 1, '#38304d');
      }
      for (let by = 0; by < cellH; by++) {
        sheet.px(x, y + by, '#38304d');
        sheet.px(x + cellW - 1, y + by, '#38304d');
      }
      blitCanvas(sheet, clip.frames[c], x, y, scale);
    }
  }
  return sheet;
}

function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(PREVIEW_DIR, { recursive: true });

  const heroes = buildAllHeroSheets();
  let totalRows = 0;
  let maxFrames = 0;
  for (const h of heroes) {
    const entries = Object.values(h.clips);
    totalRows += entries.length;
    for (const cl of entries) maxFrames = Math.max(maxFrames, cl.frames.length);
  }

  const atlasW = Math.ceil((maxFrames * FRAME_W) / 64) * 64;
  const atlasH = Math.ceil((ROW_PAD + totalRows * (FRAME_H + ROW_PAD)) / 64) * 64;

  const albedoAtlas = new PixelCanvas(atlasW, atlasH);
  const normalAtlas = new PixelCanvas(atlasW, atlasH);
  // Fill normal atlas with neutral upward tangent-space normal (#8080ff) so edges never sample black normals
  normalAtlas.rect(0, 0, atlasW, atlasH, '#8080ff', 255);

  const manifest = {
    version: 1,
    atlas: '/assets/heroes/heroes_atlas.png',
    normalAtlas: '/assets/heroes/heroes_atlas_normal.png',
    atlasW,
    atlasH,
    frameW: FRAME_W,
    frameH: FRAME_H,
    worldW: 22,
    worldH: 22,
    heroes: {},
  };

  let curY = ROW_PAD;
  let totalFrames = 0;
  for (const h of heroes) {
    const clipsOut = {};
    for (const [clipName, cl] of Object.entries(h.clips)) {
      for (let i = 0; i < cl.frames.length; i++) {
        const frame = cl.frames[i];
        const norm = frame.bakeNormalCanvas(2.4);
        blitCanvas(albedoAtlas, frame, i * FRAME_W, curY, 1);
        blitCanvas(normalAtlas, norm, i * FRAME_W, curY, 1);
        totalFrames++;
      }
      clipsOut[clipName] = {
        y: curY,
        frames: cl.frames.length,
        fps: cl.fps,
      };
      curY += FRAME_H + ROW_PAD;
    }
    manifest.heroes[h.id] = { clips: clipsOut };

    const preview = buildHeroContactSheet(h, 4);
    writePng(join(PREVIEW_DIR, `${h.id}_sheet.png`), preview);
  }

  writePng(join(OUT_DIR, 'heroes_atlas.png'), albedoAtlas);
  writePng(join(OUT_DIR, 'heroes_atlas_normal.png'), normalAtlas);
  writeFileSync(join(OUT_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(
    `Baked ${heroes.length} heroes (${totalFrames} frames) into ${atlasW}x${atlasH} heroes_atlas.png + heroes_atlas_normal.png -> public/assets/heroes/`
  );
}

main();
