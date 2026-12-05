import { PixelCanvas } from './pixelCanvas.mjs';

const BAYER = [
  [0 / 16, 8 / 16, 2 / 16, 10 / 16],
  [12 / 16, 4 / 16, 14 / 16, 6 / 16],
  [3 / 16, 11 / 16, 1 / 16, 9 / 16],
  [15 / 16, 7 / 16, 13 / 16, 5 / 16],
];

const RAMP_FIRE = ['#fffbe8', '#ffd166', '#ff8c2b', '#d92638', '#4a183b'];
const RAMP_SMOKE = ['#8d83a8', '#685f85', '#494161', '#312a42', '#1d182b'];
const RAMP_CYAN = ['#fffbe8', '#a6ffff', '#4deeea', '#199ca8', '#1c3e5e'];
const RAMP_VOID = ['#fffbe8', '#d4b2ff', '#9d6bff', '#5829a3', '#231047'];

function det(seed) {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function easeOut(t) {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) * (1 - c);
}

function eraseCircle(c, cx, cy, r) {
  const minX = Math.max(1, Math.floor(cx - r));
  const maxX = Math.min(c.w - 2, Math.ceil(cx + r));
  const minY = Math.max(1, Math.floor(cy - r));
  const maxY = Math.min(c.h - 2, Math.ceil(cy + r));
  const r2 = r * r;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) {
        c.data[(y * c.w + x) * 4 + 3] = 0;
      }
    }
  }
}

function bayerDissolve(c, keepFrac) {
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      const idx = (y * c.w + x) * 4 + 3;
      if (c.data[idx] > 0 && keepFrac < BAYER[y & 3][x & 3]) {
        c.data[idx] = 0;
      }
    }
  }
}

function drawRampBlob(c, cx, cy, r, ramp, heatBias = 0) {
  const minX = Math.max(2, Math.floor(cx - r));
  const maxX = Math.min(c.w - 3, Math.ceil(cx + r));
  const minY = Math.max(2, Math.floor(cy - r));
  const maxY = Math.min(c.h - 3, Math.ceil(cy + r));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = (x - cx) / Math.max(0.5, r);
      const dy = (y - cy) / Math.max(0.5, r);
      const d = Math.hypot(dx, dy);
      if (d > 1) continue;
      // Top-left warm highlight shift + ordered Bayer edge dithering between bands
      const shade = Math.max(0, Math.min(0.99, d * 0.9 + dy * 0.14 - heatBias));
      const fIdx = shade * (ramp.length - 1);
      const b0 = Math.floor(fIdx);
      const b1 = Math.min(ramp.length - 1, b0 + 1);
      const col = fIdx - b0 > BAYER[y & 3][x & 3] + 0.18 ? ramp[b1] : ramp[b0];
      c.px(x, y, col);
    }
  }
}

function drawSparks(c, cx, cy, count, dist, seedBase, colors) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + det(seedBase + i) * 0.6;
    const r = dist * (0.65 + det(seedBase + i + 31) * 0.55);
    const sx = Math.round(cx + Math.cos(a) * r);
    const sy = Math.round(cy + Math.sin(a) * r);
    if (sx < 2 || sy < 2 || sx >= c.w - 2 || sy >= c.h - 2) continue;
    const col = colors[i % colors.length];
    c.px(sx, sy, col);
    if (i % 3 === 0) c.px(sx + 1, sy, col);
  }
}

function buildEmberExplosion() {
  const frameW = 64;
  const frameH = 64;
  const frames = 10;
  const out = [];
  const cx = 32;
  const cy = 32;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    if (f === 0) {
      c.ellipse(cx, cy, 10, 10, '#fffbe8');
      c.line(cx - 17, cy, cx + 17, cy, '#fffbe8', 3);
      c.line(cx, cy - 17, cx, cy + 17, '#fffbe8', 3);
      c.line(cx - 10, cy - 10, cx + 10, cy + 10, '#ffd166', 2);
      c.line(cx - 10, cy + 10, cx + 10, cy - 10, '#ffd166', 2);
    } else if (f <= 3) {
      const exp = easeOut(f / 3);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + det(i * 19) * 0.45;
        const d = (3 + 10.5 * exp) * (0.8 + det(i * 7) * 0.35);
        const r = (6.5 + 4 * exp) * (0.8 + det(i * 11) * 0.35);
        drawRampBlob(c, cx + Math.cos(a) * d, cy + Math.sin(a) * d - exp * 2, r, RAMP_FIRE, 0.25 - f * 0.06);
      }
      drawRampBlob(c, cx, cy - 1, 10 + 6.5 * exp, RAMP_FIRE, 0.35 - f * 0.08);
      drawSparks(c, cx, cy, 12, 13 + 9 * exp, f * 17, ['#fffbe8', '#ffd166', '#ff8c2b']);
    } else {
      const age = (f - 3) / (frames - 4);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + det(i * 19) * 0.45;
        const d = (8 + 11.5 * easeOut(age)) * (0.85 + det(i * 7) * 0.3);
        const bx = cx + Math.cos(a) * d;
        const by = cy + Math.sin(a) * d - age * 6;
        const r = Math.max(3, (9.5 - age * 2.5) * (0.8 + det(i * 13) * 0.35));
        drawRampBlob(c, bx, by, r, RAMP_SMOKE, 0.05);
        if (f <= 5 && i % 2 === 0) {
          drawRampBlob(c, bx * 0.62 + cx * 0.38, by * 0.62 + cy * 0.38, 4.5, RAMP_FIRE, -0.1);
        }
      }
      // Circular cutout bite-outs for crisp Metal-Slug-style cloud dissipation
      const holes = 3 + f;
      for (let h = 0; h < holes; h++) {
        const ha = det(f * 31 + h * 11) * Math.PI * 2;
        const hd = (4 + det(f * 13 + h * 7) * 16) * (0.5 + age * 0.6);
        eraseCircle(c, cx + Math.cos(ha) * hd, cy + Math.sin(ha) * hd - age * 5, 2.5 + age * 4.2);
      }
      if (f >= 7) bayerDissolve(c, 1 - (f - 6) * 0.28);
      drawSparks(c, cx, cy - age * 4, 10, 15 + age * 10, f * 23, ['#ffd166', '#ff8c2b']);
    }
    c.applyOutline();
    out.push(c);
  }
  return { id: 'ember_explosion', frameW, frameH, frames, fps: 18, canvases: out };
}

function buildLanceSmear() {
  const frameW = 64;
  const frameH = 48;
  const frames = 8;
  const out = [];
  const oy = 24;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    if (f === 0) {
      c.ellipse(16, oy, 5, 4, '#fffbe8');
      c.line(7, oy, 30, oy, '#fffbe8', 2);
      c.line(16, oy - 7, 16, oy + 7, '#ffd166', 1);
    } else if (f <= 3) {
      const ext = easeOut(f / 3);
      const tipX = Math.round(28 + 31 * ext);
      const baseX = Math.round(8 + f * 5);
      const halfH = Math.round(13 - ext * 3);
      // Hollowed crescent-back razor spearhead smear (no blunt flat triangle!)
      for (let dy = -halfH; dy <= halfH; dy++) {
        const fracY = Math.abs(dy) / Math.max(1, halfH);
        const startX = Math.round(baseX + (1 - fracY * fracY) * (10 + f * 2));
        const endX = Math.round(tipX - fracY * fracY * (tipX - startX));
        for (let x = startX; x <= endX; x++) {
          const u = (x - startX) / Math.max(1, endX - startX);
          const core = fracY < 0.28 && u > 0.3;
          const rim = fracY < 0.58 && u > 0.15;
          const col = u > 0.8 || core ? '#fffbe8' : rim ? '#ffd166' : fracY > 0.78 ? '#d92638' : '#ff8c2b';
          c.px(x, oy + dy, col);
        }
      }
      // Forward razor speed needles slicing right past the cone
      c.line(baseX - 2, oy - 7, tipX - 6, oy - 5, '#ffd166', 1);
      c.line(baseX - 2, oy + 7, tipX - 6, oy + 5, '#ffd166', 1);
      c.line(tipX - 8, oy, Math.min(61, tipX + 4), oy, '#fffbe8', 1);
      drawSparks(c, tipX - 6, oy, 9, 8 + f * 3, f * 19, ['#fffbe8', '#ffd166', '#ff8c2b']);
    } else {
      const age = (f - 3) / 4;
      for (let s = 0; s < 10; s++) {
        const px = Math.round(32 + s * 2.6 + age * 8);
        const py = Math.round(oy + (det(s * 17) - 0.5) * 20 * (0.5 + age));
        if (px > 3 && px < frameW - 4 && py > 3 && py < frameH - 4) {
          c.rect(px, py, s % 2 === 0 ? 4 : 2, 1, s % 3 === 0 ? '#ffd166' : '#ff8c2b');
        }
      }
      drawRampBlob(c, 26 + age * 8, oy, 6.5 - age * 2, RAMP_SMOKE, 0);
      eraseCircle(c, 27 + age * 8, oy - 1, 2 + age * 3.8);
      if (f >= 6) bayerDissolve(c, 1 - (f - 5) * 0.35);
    }
    c.applyOutline();
    out.push(c);
  }
  return { id: 'lance_smear', frameW, frameH, frames, fps: 22, canvases: out };
}

function buildWardenCleave() {
  const frameW = 64;
  const frameH = 64;
  const frames = 10;
  const out = [];
  const cx = 32;
  const cy = 32;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    const t = f / (frames - 1);
    if (f === 0) {
      c.ellipse(cx, cy, 9, 9, '#fffbe8');
      c.line(cx - 22, cy - 8, cx + 22, cy + 8, '#fffbe8', 3);
      c.line(cx - 10, cy + 16, cx + 10, cy - 16, '#ffd166', 2);
    } else {
      const outerR = 16 + easeOut(Math.min(1, t * 1.4)) * 12;
      const thick = Math.max(2, Math.round(8 * (1 - t * 0.65)));
      const headAng = -1.8 + t * 5.2;
      const span = 3.9 - t * 1.4;
      for (let r = outerR - thick; r <= outerR; r += 0.8) {
        const band = (r - (outerR - thick)) / Math.max(1, thick);
        for (let da = 0; da <= span; da += 0.04) {
          const a = headAng - da;
          const fade = 1 - da / span;
          if (fade < det(Math.round(r * 13 + da * 57)) * t) continue;
          const x = Math.round(cx + Math.cos(a) * r);
          const y = Math.round(cy + Math.sin(a) * r);
          const idx = band > 0.72 && fade > 0.55 ? 0 : band > 0.45 && fade > 0.3 ? 1 : fade > 0.25 ? 2 : 3;
          c.px(x, y, RAMP_FIRE[idx]);
        }
      }
      if (f >= 4) {
        const age = (f - 4) / 5;
        for (let p = 0; p < 5; p++) {
          const pa = headAng - p * 0.75;
          drawRampBlob(c, cx + Math.cos(pa) * (outerR - 4), cy + Math.sin(pa) * (outerR - 4), 5.5 - age * 2, RAMP_SMOKE, 0);
        }
        for (let h = 0; h < f; h++) {
          const ha = det(f * 29 + h * 7) * Math.PI * 2;
          eraseCircle(c, cx + Math.cos(ha) * (outerR - 2), cy + Math.sin(ha) * (outerR - 2), 2 + age * 3);
        }
      }
      drawSparks(c, cx, cy, 10, outerR + 1, f * 41, ['#fffbe8', '#ffd166', '#d92638']);
      if (f >= 7) bayerDissolve(c, 1 - (f - 6) * 0.26);
    }
    c.applyOutline();
    out.push(c);
  }
  return { id: 'warden_cleave', frameW, frameH, frames, fps: 20, canvases: out };
}

function buildPyreColumn() {
  const frameW = 48;
  const frameH = 64;
  const frames = 10;
  const out = [];
  const cx = 24;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    if (f === 0) {
      c.rect(cx - 2, 5, 5, 52, '#fffbe8');
      c.ellipse(cx, 54, 13, 4, '#fffbe8');
    } else if (f <= 5) {
      const surge = easeOut(Math.min(1, f / 3));
      const topY = Math.round(48 - surge * 42);
      // Wide tapering flame hearth + multi-tongue roaring column
      for (let y = 57; y >= topY; y--) {
        const v = (57 - y) / Math.max(1, 57 - topY);
        const sway = Math.sin(y * 0.24 - f * 1.9) * (1.8 + v * 3.0);
        const baseFlare = v < 0.24 ? (1 - v / 0.24) * 7.5 : 0;
        const tongue = Math.sin(y * 0.42 + f * 2.1) * 1.6;
        const halfW = Math.max(1, Math.round((8.5 - v * 5.8 + baseFlare + tongue)));
        for (let dx = -halfW; dx <= halfW; dx++) {
          const edge = Math.abs(dx) / Math.max(1, halfW);
          const col = edge < 0.28 ? '#fffbe8' : edge < 0.58 ? '#a6ffff' : edge < 0.84 ? '#4deeea' : '#199ca8';
          c.px(Math.round(cx + sway + dx), y, col);
        }
      }
      // Dancing secondary side flame licks
      for (const side of [-1, 1]) {
        const ly = Math.round(46 - ((f + (side > 0 ? 1 : 0)) % 3) * 8);
        drawRampBlob(c, cx + side * 8, ly, 3.2, RAMP_CYAN, 0.1);
      }
      drawSparks(c, cx, 32, 12, 15, f * 29, ['#fffbe8', '#4deeea']);
    } else {
      const age = (f - 5) / 4;
      for (let i = 0; i < 6; i++) {
        const y = Math.round(50 - i * 8 - age * 14);
        const x = Math.round(cx + Math.sin(i * 1.4 + f) * 5);
        if (y > 5 && y < 58) {
          drawRampBlob(c, x, y, i < 2 ? 6 : 4, i < 2 ? RAMP_SMOKE : RAMP_CYAN, -0.05);
        }
      }
      for (let h = 0; h < f; h++) {
        eraseCircle(c, cx + (det(f * 19 + h) - 0.5) * 14, 24 + det(f * 37 + h) * 30, 2.5 + age * 3);
      }
      bayerDissolve(c, 1 - age * 0.65);
    }
    c.applyOutline();
    out.push(c);
  }
  return { id: 'pyre_column', frameW, frameH, frames, fps: 18, canvases: out };
}

function buildShadowRift() {
  const frameW = 64;
  const frameH = 64;
  const frames = 8;
  const out = [];
  const cx = 32;
  const cy = 32;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    const t = f / (frames - 1);
    if (f === 0) {
      c.line(12, 46, 52, 18, '#fffbe8', 3);
    } else {
      const open = f <= 3 ? easeOut(f / 3) : Math.max(0.15, 1 - (f - 3) / 4);
      for (let s = -22; s <= 22; s++) {
        const u = (s + 22) / 44;
        const jag = Math.round(Math.sin(u * 14 + f * 2) * 2.5);
        const rx = cx + s;
        const ry = cy - Math.round(s * 0.55) + jag;
        const thick = Math.round((1 - Math.abs(u - 0.5) * 1.8) * 10 * open);
        for (let dy = -thick; dy <= thick; dy++) {
          const dist = Math.abs(dy) / Math.max(1, thick);
          const col = dist < 0.38 ? '#130e1d' : dist < 0.68 ? '#4deeea' : dist < 0.86 ? '#9d6bff' : '#5829a3';
          c.px(rx, ry + dy, col);
        }
      }
      drawSparks(c, cx, cy, 8, 12 + t * 14, f * 53, ['#4deeea', '#d4b2ff']);
      if (f >= 5) bayerDissolve(c, 1 - (f - 4) * 0.28);
    }
    c.applyOutline();
    out.push(c);
  }
  return { id: 'shadow_rift', frameW, frameH, frames, fps: 18, canvases: out };
}

function buildDeathPoof() {
  const frameW = 48;
  const frameH = 48;
  const frames = 8;
  const out = [];
  const cx = 24;
  const cy = 26;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    const t = f / (frames - 1);
    if (f === 0) {
      c.ellipse(cx, cy, 7, 7, '#fffbe8');
      c.line(cx - 12, cy, cx + 12, cy, '#ffd166', 2);
      c.line(cx, cy - 12, cx, cy + 12, '#ffd166', 2);
    } else {
      const exp = easeOut(t);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + det(i * 17) * 0.5;
        const d = (3.5 + exp * 10.5) * (0.75 + det(i * 23) * 0.45);
        const r = (5.8 - exp * 1.2) * (0.8 + det(i * 11) * 0.4);
        const ramp = f <= 2 ? RAMP_FIRE : RAMP_SMOKE;
        drawRampBlob(c, cx + Math.cos(a) * d, cy + Math.sin(a) * d - exp * 7, r, ramp, 0.1 - t * 0.2);
      }
      if (f >= 3) {
        const age = (f - 3) / 4;
        for (let h = 0; h < f; h++) {
          const ha = det(f * 23 + h * 11) * Math.PI * 2;
          eraseCircle(c, cx + Math.cos(ha) * (4 + age * 10), cy + Math.sin(ha) * (4 + age * 10) - age * 5, 2 + age * 3);
        }
      }
      drawSparks(c, cx, cy - t * 7, 6, 8 + t * 9, f * 37, ['#ffd166', '#ff8c2b']);
      if (f >= 5) bayerDissolve(c, 1 - (f - 4) * 0.28);
    }
    c.applyOutline();
    out.push(c);
  }
  return { id: 'death_poof', frameW, frameH, frames, fps: 18, canvases: out };
}

export function buildAllVfxEffects() {
  return [
    buildEmberExplosion(),
    buildLanceSmear(),
    buildWardenCleave(),
    buildPyreColumn(),
    buildShadowRift(),
    buildDeathPoof(),
  ];
}
