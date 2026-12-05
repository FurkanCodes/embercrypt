import { PixelCanvas } from './pixelCanvas.mjs';
import {
  bayerDissolve,
  det,
  drawCrescentSlash,
  drawJaggedShard,
  drawPixelRing,
  drawRampBlob,
  drawSparks,
  drawStarFlash,
  drawTaperedStar,
  easeOut,
  eraseCircle,
  outlineDark,
  RAMP_ARCANE_FIRE,
  RAMP_CRIMSON,
  RAMP_CYAN,
  RAMP_FIRE,
  RAMP_SMOKE,
  RAMP_SOLAR,
  RAMP_SOOT,
} from './vfxPrimitives.mjs';

// ── CINDER MAGE (wand) ────────────────────────────────────────────────────────

function buildWandRuneBolt() {
  const frameW = 48;
  const frameH = 48;
  const frames = 8;
  const out = [];
  const cx = 24;
  const cy = 24;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    const t = f / (frames - 1);
    if (f === 0) {
      drawStarFlash(c, cx, cy, 14, 2, '#fffdf2', '#ffe066');
    } else {
      const spin = f * 0.45;
      const rad = 8 + easeOut(Math.min(1, f / 3)) * 10 - Math.max(0, f - 4) * 1.5;
      // Rotating arcane diamond lattice
      for (let i = 0; i < 4; i++) {
        const a = spin + (i * Math.PI) / 2;
        const px = Math.round(cx + Math.cos(a) * rad);
        const py = Math.round(cy + Math.sin(a) * rad);
        c.line(cx, cy, px, py, '#ffe066', 1);
        const na = spin + ((i + 1) * Math.PI) / 2;
        c.line(px, py, Math.round(cx + Math.cos(na) * rad), Math.round(cy + Math.sin(na) * rad), '#ff942e', 1);
      }
      drawRampBlob(c, cx, cy, Math.max(3, 8.5 - t * 4.5), RAMP_ARCANE_FIRE, 0.25 - t * 0.35);
      if (f <= 4) {
        drawJaggedShard(c, cx + 2, cy, Math.min(44, cx + 11 + f * 2.5), cy, 2, '#fffdf2', '#ffe066');
      }
      drawSparks(c, cx, cy, 8, rad + 4, f * 17, ['#fffdf2', '#ffe066', '#ff942e'], 2);
      if (f >= 5) bayerDissolve(c, 1 - (f - 4) * 0.28);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'wand_rune_bolt', frameW, frameH, frames, fps: 20, canvases: out };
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
      drawJaggedShard(c, cx, 56, cx, 5, 4, '#fffdf2', '#ffe066');
      c.ellipse(cx, 55, 14, 3, '#fffdf2');
    } else if (f <= 5) {
      const surge = easeOut(Math.min(1, f / 3));
      const topY = Math.round(48 - surge * 42);
      for (let y = 57; y >= topY; y--) {
        const v = (57 - y) / Math.max(1, 57 - topY);
        const sway = Math.sin(y * 0.24 - f * 1.9) * (1.8 + v * 3.0);
        const baseFlare = v < 0.24 ? (1 - v / 0.24) * 7.5 : 0;
        const tongue = Math.sin(y * 0.42 + f * 2.1) * 1.6;
        const halfW = Math.max(1, Math.round(8.5 - v * 5.8 + baseFlare + tongue));
        for (let dx = -halfW; dx <= halfW; dx++) {
          const edge = Math.abs(dx) / Math.max(1, halfW);
          const col = edge < 0.28 ? '#fffdf2' : edge < 0.58 ? '#ffe066' : edge < 0.84 ? '#ff942e' : '#e83845';
          c.px(Math.round(cx + sway + dx), y, col);
        }
      }
      for (const side of [-1, 1]) {
        const ly = Math.round(46 - ((f + (side > 0 ? 1 : 0)) % 3) * 8);
        drawRampBlob(c, cx + side * 9, ly, 3.2, RAMP_ARCANE_FIRE, 0.15);
      }
      c.ellipse(cx, 55, 13, 3, '#ffe066');
      drawSparks(c, cx, 32, 12, 15, f * 29, ['#fffdf2', '#ffe066', '#ff942e'], 2);
    } else {
      const age = (f - 5) / 4;
      for (let i = 0; i < 6; i++) {
        const y = Math.round(50 - i * 8 - age * 14);
        const x = Math.round(cx + Math.sin(i * 1.4 + f) * 5);
        if (y > 5 && y < 58) {
          drawRampBlob(c, x, y, i < 2 ? 6 : 4, i < 2 ? RAMP_SMOKE : RAMP_ARCANE_FIRE, -0.05);
        }
      }
      for (let h = 0; h < f; h++) {
        eraseCircle(c, cx + (det(f * 19 + h) - 0.5) * 14, 24 + det(f * 37 + h) * 30, 2.5 + age * 3);
      }
      bayerDissolve(c, 1 - age * 0.65);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'pyre_column', frameW, frameH, frames, fps: 18, canvases: out };
}

function buildWandFlameBlink() {
  const frameW = 48;
  const frameH = 48;
  const frames = 8;
  const out = [];
  const cx = 24;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    const t = f / (frames - 1);
    if (f === 0) {
      drawStarFlash(c, cx, 26, 13, 2, '#fffdf2', '#ffe066');
      c.ellipse(cx, 38, 12, 3, '#ffe066');
    } else {
      // Swirling dual-helix flame step with bright hearth base & upward flickering tongues
      const baseH = 38;
      c.ellipse(cx, baseH, Math.max(4, 13 - t * 6), 3, f <= 3 ? '#fffdf2' : '#ff942e');
      for (let tongue = 0; tongue < 3; tongue++) {
        const phase = tongue * 2.1 + f * 0.9;
        const height = 28 - tongue * 4;
        for (let step = 0; step <= 18; step++) {
          const v = step / 18;
          const y = Math.round(baseH - v * height - t * 5);
          if (y < 4 || y > 43) continue;
          const x = cx + Math.sin(v * 4.5 + phase) * (9 - v * 6.5);
          const r = Math.max(1.6, (4.2 - v * 2.4) * (1 - t * 0.35));
          const ramp = v < 0.72 && f <= 4 ? RAMP_ARCANE_FIRE : RAMP_SMOKE;
          drawRampBlob(c, x, y, r, ramp, 0.2 - t * 0.3);
        }
      }
      if (f >= 4) eraseCircle(c, cx + Math.sin(f) * 4, 24, 2.5 + t * 3);
      drawSparks(c, cx, 24, 10, 11 + t * 8, f * 41, ['#fffdf2', '#ffe066', '#ff942e']);
      if (f >= 5) bayerDissolve(c, 1 - (f - 4) * 0.3);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'wand_flame_blink', frameW, frameH, frames, fps: 20, canvases: out };
}

function buildCinderSupernova() {
  const frameW = 64;
  const frameH = 64;
  const frames = 10;
  const out = [];
  const cx = 32;
  const cy = 32;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    if (f === 0) {
      drawStarFlash(c, cx, cy, 24, 3, '#fffdf2', '#ffe066');
    } else if (f <= 4) {
      const exp = easeOut(f / 4);
      const ringR = 11 + exp * 17;
      // Radiating arcane lotus petals bursting organically from core
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + f * 0.18 + det(i * 11) * 0.25;
        const reach = 14 + exp * 13;
        drawJaggedShard(
          c,
          cx + Math.cos(a) * 4,
          cy + Math.sin(a) * 4,
          cx + Math.cos(a) * reach,
          cy + Math.sin(a) * reach,
          3.6 - exp * 1.1,
          '#fffdf2',
          '#ff942e'
        );
        drawRampBlob(
          c,
          cx + Math.cos(a) * (8 + exp * 10),
          cy + Math.sin(a) * (8 + exp * 10),
          5.5 + (1 - exp) * 2,
          RAMP_ARCANE_FIRE,
          0.18 - f * 0.04
        );
      }
      drawPixelRing(c, cx, cy, ringR, 4.5 - exp * 1.5, RAMP_ARCANE_FIRE, f * 0.35, 0.22);
      drawRampBlob(c, cx, cy, 9 + exp * 3, RAMP_ARCANE_FIRE, 0.32 - f * 0.05);
      drawSparks(c, cx, cy, 14, ringR + 2, f * 13, ['#fffdf2', '#ffe066', '#e83845'], 2);
    } else {
      const age = (f - 4) / 5;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + det(i * 17) * 0.35;
        const dist = 11 + age * 14;
        const bx = cx + Math.cos(a) * dist;
        const by = cy + Math.sin(a) * dist - age * 4;
        drawRampBlob(c, bx, by, 7.5 - age * 2.2, f === 5 && i % 2 === 0 ? RAMP_ARCANE_FIRE : RAMP_SMOKE, -0.05);
      }
      for (let h = 0; h < 3 + f; h++) {
        const ha = det(f * 31 + h * 9) * Math.PI * 2;
        const hd = 6 + det(f * 19 + h) * 18;
        eraseCircle(c, cx + Math.cos(ha) * hd, cy + Math.sin(ha) * hd, 2.5 + age * 3.5);
      }
      drawSparks(c, cx, cy, 10, 18 + age * 8, f * 29, ['#ffe066', '#ff942e']);
      if (f >= 7) bayerDissolve(c, 1 - (f - 6) * 0.28);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'cinder_supernova', frameW, frameH, frames, fps: 16, canvases: out };
}

// ── ASH MARAUDER (scattergun) ─────────────────────────────────────────────────

function buildScatterCone() {
  const frameW = 64;
  const frameH = 48;
  const frames = 8;
  const out = [];
  const ox = 8;
  const oy = 24;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    if (f === 0) {
      c.ellipse(ox + 6, oy, 7, 8, '#fffbe8');
      drawJaggedShard(c, ox + 5, oy, ox + 28, oy - 7, 2, '#fffbe8', '#ffd166');
      drawJaggedShard(c, ox + 5, oy, ox + 28, oy + 7, 2, '#fffbe8', '#ffd166');
      drawJaggedShard(c, ox + 5, oy, ox + 32, oy, 2.5, '#fffbe8', '#ffffff');
    } else if (f <= 3) {
      const ext = easeOut(f / 3);
      for (let p = 0; p < 4; p++) {
        const ang = (p - 1.5) * 0.22;
        const reach = 22 + ext * 24;
        const px = Math.min(59, Math.round(ox + 6 + Math.cos(ang) * reach));
        const py = Math.max(4, Math.min(43, Math.round(oy + Math.sin(ang) * reach)));
        const mx = Math.round(ox + 6 + Math.cos(ang) * reach * 0.5);
        const my = Math.round(oy + Math.sin(ang) * reach * 0.5);
        c.line(ox + 6, oy, mx, my, '#ffd166', 1);
        c.line(mx, my, px, py, '#fffbe8', 1);
        c.rect(px - 1, py - 1, 2, 2, '#fffbe8');
      }
      for (let j = -2; j <= 2; j++) {
        const len = (13 + f * 3.5) * (1 - Math.abs(j) * 0.22);
        drawRampBlob(c, ox + 8 + len * 0.52, oy + j * 4.2, 4.6 - f * 0.4, RAMP_CRIMSON, 0.2 - f * 0.08);
      }
      drawSparks(c, ox + 24, oy, 10, 12 + ext * 10, f * 23, ['#fffbe8', '#ffd166', '#ff8c2b'], 2);
    } else {
      const age = (f - 3) / 4;
      for (let i = 0; i < 6; i++) {
        const bx = ox + 10 + i * 5.5 + age * 8;
        const by = oy + (det(i * 19 + f) - 0.5) * 20;
        const ramp = f === 4 && i < 2 ? RAMP_FIRE : RAMP_SOOT;
        drawRampBlob(c, Math.min(56, bx), by, 6 - age * 2, ramp, f === 4 ? 0.05 : -0.05);
      }
      eraseCircle(c, ox + 16 + age * 8, oy, 3 + age * 4);
      if (f >= 6) bayerDissolve(c, 1 - (f - 5) * 0.35);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'scatter_cone', frameW, frameH, frames, fps: 22, canvases: out };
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
      drawStarFlash(c, cx, cy, 18, 3, '#fffbe8', '#ffd166');
    } else if (f <= 3) {
      const exp = easeOut(f / 3);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + det(i * 19) * 0.45;
        const d = (3 + 10.5 * exp) * (0.8 + det(i * 7) * 0.35);
        const r = (6.5 + 4 * exp) * (0.8 + det(i * 11) * 0.35);
        drawRampBlob(c, cx + Math.cos(a) * d, cy + Math.sin(a) * d - exp * 2, r, RAMP_FIRE, 0.25 - f * 0.06);
      }
      drawRampBlob(c, cx, cy - 1, 10 + 6.5 * exp, RAMP_FIRE, 0.35 - f * 0.08);
      drawSparks(c, cx, cy, 12, 13 + 9 * exp, f * 17, ['#fffbe8', '#ffd166', '#ff8c2b'], 2);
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
      for (let h = 0; h < 3 + f; h++) {
        const ha = det(f * 31 + h * 11) * Math.PI * 2;
        const hd = (4 + det(f * 13 + h * 7) * 16) * (0.5 + age * 0.6);
        eraseCircle(c, cx + Math.cos(ha) * hd, cy + Math.sin(ha) * hd - age * 5, 2.5 + age * 4.2);
      }
      if (f >= 7) bayerDissolve(c, 1 - (f - 6) * 0.28);
      drawSparks(c, cx, cy - age * 4, 10, 15 + age * 10, f * 23, ['#ffd166', '#ff8c2b']);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'ember_explosion', frameW, frameH, frames, fps: 18, canvases: out };
}

function buildMarauderThruster() {
  const frameW = 48;
  const frameH = 48;
  const frames = 8;
  const out = [];
  const oy = 24;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    if (f === 0) {
      c.ellipse(14, oy, 6, 7, '#fffbe8');
      drawJaggedShard(c, 12, oy, 38, oy, 3, '#fffbe8', '#ffd166');
    } else {
      const exp = easeOut(f / 5);
      for (let i = 0; i < 6; i++) {
        const d = i * 5.2 + exp * 10;
        const px = Math.min(43, 10 + d);
        const py = oy + Math.sin(i * 1.9 + f) * (2 + i * 0.9);
        const ramp = i < 2 && f <= 3 ? RAMP_CRIMSON : RAMP_SOOT;
        drawRampBlob(c, px, py, Math.max(2.5, 6.2 - i * 0.45 - exp * 1.6), ramp, 0.15 - f * 0.05);
      }
      drawSparks(c, 22 + exp * 8, oy, 8, 9 + exp * 6, f * 31, ['#fffbe8', '#ffb347', '#ff3847'], 2);
      if (f >= 4) eraseCircle(c, 18 + exp * 10, oy, 2 + (f - 3) * 1.4);
      if (f >= 6) bayerDissolve(c, 1 - (f - 5) * 0.35);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'marauder_thruster', frameW, frameH, frames, fps: 20, canvases: out };
}

function buildShrapnelNova() {
  const frameW = 64;
  const frameH = 64;
  const frames = 10;
  const out = [];
  const cx = 32;
  const cy = 32;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    if (f === 0) {
      drawStarFlash(c, cx, cy, 22, 3, '#fff6e0', '#ff3847');
    } else if (f <= 4) {
      const exp = easeOut(f / 4);
      for (let s = 0; s < 12; s++) {
        const a = (s / 12) * Math.PI * 2 + det(s * 13) * 0.25;
        const r0 = 6 + exp * 8;
        const r1 = r0 + 12 + det(s * 29) * 8;
        c.line(
          Math.round(cx + Math.cos(a) * r0),
          Math.round(cy + Math.sin(a) * r0),
          Math.max(3, Math.min(60, Math.round(cx + Math.cos(a) * r1))),
          Math.max(3, Math.min(60, Math.round(cy + Math.sin(a) * r1))),
          s % 2 === 0 ? '#fff6e0' : '#ffb347',
          1
        );
      }
      drawPixelRing(c, cx, cy, 8 + exp * 16, 6 - exp * 2, RAMP_CRIMSON, f * 0.2, 0.12);
      drawRampBlob(c, cx, cy, 11 - f * 1.4, RAMP_CRIMSON, 0.2);
    } else {
      const age = (f - 4) / 5;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + det(i * 21) * 0.4;
        const d = 10 + age * 15;
        drawRampBlob(
          c,
          cx + Math.cos(a) * d,
          cy + Math.sin(a) * d - age * 4,
          7.5 - age * 2.5,
          f === 5 ? RAMP_CRIMSON : RAMP_SOOT,
          f === 5 ? -0.15 : -0.1
        );
      }
      for (let h = 0; h < 3 + f; h++) {
        eraseCircle(
          c,
          cx + (det(f * 23 + h) - 0.5) * 28,
          cy + (det(f * 41 + h) - 0.5) * 28,
          2.5 + age * 3.5
        );
      }
      drawSparks(c, cx, cy, 10, 18 + age * 10, f * 47, ['#ffb347', '#ff3847']);
      if (f >= 7) bayerDissolve(c, 1 - (f - 6) * 0.3);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'shrapnel_nova', frameW, frameH, frames, fps: 18, canvases: out };
}

// ── SOLARIAN KNIGHT (lance) ───────────────────────────────────────────────────

function buildLanceSmear() {
  const frameW = 64;
  const frameH = 48;
  const frames = 8;
  const out = [];
  const oy = 24;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    if (f === 0) {
      drawJaggedShard(c, 10, oy, 36, oy, 3, '#ffffff', '#4deeea');
      c.line(16, oy - 8, 16, oy + 8, '#f4c542', 1);
    } else if (f <= 3) {
      const ext = easeOut(f / 3);
      const tipX = Math.round(28 + 31 * ext);
      const baseX = Math.round(8 + f * 5);
      const halfH = Math.round(13 - ext * 3);
      for (let dy = -halfH; dy <= halfH; dy++) {
        const fracY = Math.abs(dy) / Math.max(1, halfH);
        const startX = Math.round(baseX + (1 - fracY * fracY) * (10 + f * 2));
        const endX = Math.round(tipX - fracY * fracY * (tipX - startX));
        for (let x = startX; x <= endX; x++) {
          const u = (x - startX) / Math.max(1, endX - startX);
          const core = fracY < 0.28 && u > 0.28;
          const rim = fracY < 0.58 && u > 0.14;
          const col = u > 0.8 || core ? '#ffffff' : rim ? '#4deeea' : fracY > 0.78 ? '#f4c542' : '#c7ffff';
          c.px(x, oy + dy, col);
        }
      }
      c.line(baseX - 2, oy - 7, tipX - 6, oy - 5, '#f4c542', 1);
      c.line(baseX - 2, oy + 7, tipX - 6, oy + 5, '#f4c542', 1);
      c.line(tipX - 8, oy, Math.min(60, tipX + 3), oy, '#ffffff', 1);
      drawSparks(c, tipX - 6, oy, 10, 8 + f * 3, f * 19, ['#ffffff', '#4deeea', '#f4c542'], 2);
    } else {
      const age = (f - 3) / 4;
      for (let s = 0; s < 10; s++) {
        const px = Math.round(32 + s * 2.6 + age * 8);
        const py = Math.round(oy + (det(s * 17) - 0.5) * 20 * (0.5 + age));
        if (px > 3 && px < frameW - 4 && py > 3 && py < frameH - 4) {
          c.rect(px, py, s % 2 === 0 ? 4 : 2, 1, s % 3 === 0 ? '#f4c542' : '#4deeea');
        }
      }
      drawRampBlob(c, 26 + age * 8, oy, 6 - age * 2, RAMP_CYAN, 0);
      eraseCircle(c, 27 + age * 8, oy - 1, 2 + age * 3.8);
      if (f >= 6) bayerDissolve(c, 1 - (f - 5) * 0.35);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'lance_smear', frameW, frameH, frames, fps: 22, canvases: out };
}

function buildAegisDome() {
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
      drawStarFlash(c, cx, cy, 18, 2, '#ffffff', '#4deeea');
    } else {
      const r = 14 + easeOut(Math.min(1, f / 3)) * 12;
      for (let side = 0; side < 6; side++) {
        const a0 = (side / 6) * Math.PI * 2 + f * 0.14;
        const a1 = ((side + 1) / 6) * Math.PI * 2 + f * 0.14;
        c.line(
          Math.round(cx + Math.cos(a0) * r),
          Math.round(cy + Math.sin(a0) * r),
          Math.round(cx + Math.cos(a1) * r),
          Math.round(cy + Math.sin(a1) * r),
          f <= 3 ? '#ffffff' : '#4deeea',
          1
        );
        const rIn = r * 0.88;
        c.line(
          Math.round(cx + Math.cos(a0) * rIn),
          Math.round(cy + Math.sin(a0) * rIn),
          Math.round(cx + Math.cos(a1) * rIn),
          Math.round(cy + Math.sin(a1) * rIn),
          '#f4c542',
          1
        );
      }
      drawPixelRing(c, cx, cy, r * 0.68, 2.5, RAMP_SOLAR, f * 0.3, 0.2);
      drawTaperedStar(c, cx, cy, Math.round(r * 0.72), 2.2 * (1 - t * 0.4), '#ffffff', '#f4c542', false);
      if (f >= 5) bayerDissolve(c, 1 - (f - 4) * 0.28);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'aegis_dome', frameW, frameH, frames, fps: 18, canvases: out };
}

function buildAegisParryBurst() {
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
      drawTaperedStar(c, cx, cy, 27, 4.5, '#ffffff', '#4deeea', true);
    } else {
      const r = 10 + easeOut(t) * 19;
      drawPixelRing(c, cx, cy, r, Math.max(2, 6 - t * 4), RAMP_CYAN, 0, 0);
      drawPixelRing(c, cx, cy, r * 0.62, 2, RAMP_SOLAR, f * 0.5, 0.25);
      // Tapered anime counter star
      drawTaperedStar(c, cx, cy, Math.round(28 - t * 10), Math.max(1.5, 3.2 - t * 1.8), '#ffffff', '#f4c542', false);
      drawSparks(c, cx, cy, 12, r + 2, f * 37, ['#ffffff', '#4deeea', '#f4c542'], 2);
      if (f >= 5) bayerDissolve(c, 1 - (f - 4) * 0.3);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'aegis_parry_burst', frameW, frameH, frames, fps: 24, canvases: out };
}

function buildSolarLanceNova() {
  const frameW = 64;
  const frameH = 64;
  const frames = 10;
  const out = [];
  const cx = 32;
  const cy = 32;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    if (f === 0) {
      drawTaperedStar(c, cx, cy, 27, 4.5, '#ffffff', '#f4c542', true);
    } else if (f <= 5) {
      const exp = easeOut(f / 5);
      const r = 10 + exp * 18;
      drawPixelRing(c, cx, cy, r, 5, RAMP_SOLAR, 0, 0);
      drawCrescentSlash(c, cx, cy, r - 3, 4, f * 0.7, 3.6, RAMP_CYAN, 0);
      drawTaperedStar(c, cx, cy, Math.round(14 + exp * 14), 3.4 - exp * 1.2, '#ffffff', '#4deeea', false);
      drawSparks(c, cx, cy, 14, r + 3, f * 19, ['#ffffff', '#4deeea', '#f4c542'], 2);
    } else {
      const age = (f - 5) / 4;
      drawPixelRing(c, cx, cy, 22 + age * 7, 3, RAMP_CYAN, f * 0.25, 0.35);
      drawSparks(c, cx, cy, 12, 18 + age * 11, f * 31, ['#4deeea', '#f4c542']);
      bayerDissolve(c, 1 - age * 0.72);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'solar_lance_nova', frameW, frameH, frames, fps: 18, canvases: out };
}

export function buildHeroVfxEffects() {
  return [
    buildWandRuneBolt(),
    buildPyreColumn(),
    buildWandFlameBlink(),
    buildCinderSupernova(),
    buildScatterCone(),
    buildEmberExplosion(),
    buildMarauderThruster(),
    buildShrapnelNova(),
    buildLanceSmear(),
    buildAegisDome(),
    buildAegisParryBurst(),
    buildSolarLanceNova(),
  ];
}
