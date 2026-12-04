export type NormalBakeMode = 'floor' | 'wall' | 'pillar' | 'bridge' | 'chasm' | 'prop' | 'sprite';

export function createFlatNormalTile(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgb(128, 128, 255)';
  ctx.fillRect(0, 0, w, h);
  return c;
}

/**
 * Derives a tangent-space normal map canvas from a pixel-art albedo texture using
 * luminance relief + geometry-aware surface sculpting + a 3x3 Sobel filter.
 */
export function generateNormalMap(
  albedo: HTMLCanvasElement,
  mode: NormalBakeMode = 'floor',
  strength = 2.6
): HTMLCanvasElement {
  const w = albedo.width;
  const h = albedo.height;
  const srcCtx = albedo.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const outCtx = out.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const heightField = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const a = srcData[idx + 3] / 255;
      if (a < 0.05) {
        heightField[y * w + x] = 0;
        continue;
      }

      const r = srcData[idx] / 255;
      const g = srcData[idx + 1] / 255;
      const b = srcData[idx + 2] / 255;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      let shapeBias = 0;
      const nx = (x + 0.5) / w;
      const ny = (y + 0.5) / h;

      if (mode === 'wall') {
        // Upper parapet lip sits higher than lower brick face, with a beveled ridge
        if (ny < 0.54) {
          shapeBias = 0.55 + Math.sin((ny / 0.54) * Math.PI) * 0.22;
        } else {
          shapeBias = 0.22 + (1 - ny) * 0.15;
        }
      } else if (mode === 'pillar') {
        // Convex cylindrical stone column + upper cap bevel
        const cx = (nx - 0.5) * 2;
        const cyl = Math.sqrt(Math.max(0, 1 - cx * cx * 0.85));
        const cap = ny < 0.52 ? 0.28 : 0.05;
        shapeBias = cyl * 0.45 + cap;
      } else if (mode === 'bridge') {
        // Horizontal plank ridges + raised side stone rails
        const rail = nx < 0.14 || nx > 0.86 ? 0.3 : 0;
        const plank = Math.sin(ny * Math.PI * 4) * 0.08;
        shapeBias = 0.25 + rail + plank;
      } else if (mode === 'chasm') {
        shapeBias = ny < 0.46 ? 0.4 - ny * 0.6 : 0;
      } else if (mode === 'prop' || mode === 'sprite') {
        const cx = (nx - 0.5) * 2;
        const cy = (ny - 0.5) * 2;
        shapeBias = Math.max(0, 1 - (cx * cx + cy * cy) * 0.7) * 0.45 * a;
      } else {
        // Floor slab subtle chamfered center
        const edgeX = Math.min(nx, 1 - nx);
        const edgeY = Math.min(ny, 1 - ny);
        const edge = Math.min(edgeX, edgeY);
        shapeBias = Math.min(0.18, edge * 1.4);
      }

      heightField[y * w + x] = lum * 0.72 + shapeBias;
    }
  }

  const sampleH = (sx: number, sy: number): number => {
    const cx = Math.max(0, Math.min(w - 1, sx));
    const cy = Math.max(0, Math.min(h - 1, sy));
    return heightField[cy * w + cx];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const a = srcData[idx + 3];
      if (a < 12) {
        dst[idx] = 128;
        dst[idx + 1] = 128;
        dst[idx + 2] = 255;
        dst[idx + 3] = 0;
        continue;
      }

      const tl = sampleH(x - 1, y - 1);
      const tc = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const ml = sampleH(x - 1, y);
      const mr = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const bc = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const gx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * 0.25 * strength;
      const gy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * 0.25 * strength;

      // In screen space (Y down), surface tilts away from higher height on negative side
      const vx = -gx;
      const vy = -gy;
      const vz = 1.0;
      const len = Math.hypot(vx, vy, vz) || 1;

      dst[idx] = Math.round(((vx / len) * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round(((vy / len) * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round(((vz / len) * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return out;
}
