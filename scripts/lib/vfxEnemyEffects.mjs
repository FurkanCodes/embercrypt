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
  RAMP_CRIMSON,
  RAMP_FIRE,
  RAMP_SLIME,
  RAMP_SMOKE,
  RAMP_SOLAR,
  RAMP_SPARK_NEUTRAL,
  RAMP_STONE,
  RAMP_VOID,
} from './vfxPrimitives.mjs';

function buildSlimeSplat() {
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
      drawRampBlob(c, cx, cy, 9, RAMP_SLIME, 0.2);
      c.ellipse(cx, cy - 2, 5, 3, '#f5ffe0');
    } else {
      const exp = easeOut(t);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + det(i * 19) * 0.45;
        const d = (4 + exp * 13) * (0.75 + det(i * 7) * 0.45);
        const r = Math.max(2, (5.8 - exp * 2.2) * (0.8 + det(i * 11) * 0.35));
        drawRampBlob(c, cx + Math.cos(a) * d, cy + Math.sin(a) * d - exp * 6, r, RAMP_SLIME, 0.08 - t * 0.2);
      }
      if (f >= 3) {
        for (let h = 0; h < f; h++) {
          eraseCircle(
            c,
            cx + (det(f * 17 + h) - 0.5) * 18,
            cy + (det(f * 31 + h) - 0.5) * 18 - exp * 4,
            1.8 + exp * 2.4
          );
        }
      }
      drawSparks(c, cx, cy - exp * 5, 8, 9 + exp * 9, f * 23, ['#f5ffe0', '#a6ff7a', '#70e075']);
      if (f >= 5) bayerDissolve(c, 1 - (f - 4) * 0.3);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'slime_splat', frameW, frameH, frames, fps: 18, canvases: out };
}

function buildSeismicSlam() {
  const frameW = 64;
  const frameH = 48;
  const frames = 8;
  const out = [];
  const cx = 32;
  const baseY = 39;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    const t = f / (frames - 1);
    if (f === 0) {
      drawJaggedShard(c, cx, baseY, cx - 22, baseY - 4, 3, '#fff3d6', '#ff8c2b');
      drawJaggedShard(c, cx, baseY, cx + 22, baseY - 4, 3, '#fff3d6', '#ff8c2b');
      c.ellipse(cx, baseY - 2, 16, 4, '#fff3d6');
    } else {
      const exp = easeOut(t);
      // 4 bold asymmetric granite rock spikes erupting upward from the ground crater
      const spikeCfg = [
        { ox: -10, tx: -19, h: 20, w: 3.2 },
        { ox: -3, tx: -7, h: 26, w: 3.6 },
        { ox: 4, tx: 9, h: 24, w: 3.4 },
        { ox: 11, tx: 20, h: 18, w: 3.0 },
      ];
      for (const sp of spikeCfg) {
        const rise = Math.sin(Math.min(1, exp * 1.15) * Math.PI);
        if (rise > 0.12) {
          drawJaggedShard(
            c,
            cx + sp.ox,
            baseY,
            cx + sp.tx,
            baseY - sp.h * rise,
            sp.w,
            RAMP_STONE[0],
            RAMP_STONE[2]
          );
        }
      }
      // Organic crater dust & ember burst clouds
      for (let i = 0; i < 6; i++) {
        const a = (i / 5) * Math.PI;
        const bx = cx - Math.cos(a) * (8 + exp * 16);
        const by = baseY - 2 - Math.sin(a) * (4 + exp * 6);
        const r = Math.max(2.5, (7.5 - exp * 2.5) * (0.75 + det(i * 13) * 0.4));
        drawRampBlob(c, bx, by, r, f <= 3 ? RAMP_FIRE : RAMP_STONE, f <= 2 ? 0.12 : -0.1);
      }
      if (f >= 4) eraseCircle(c, cx + 2, baseY - 5, 3 + t * 5);
      if (f >= 6) bayerDissolve(c, 1 - (f - 5) * 0.35);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'seismic_slam', frameW, frameH, frames, fps: 18, canvases: out };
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
      drawSparks(c, cx, cy, 8, 12 + t * 14, f * 53, ['#4deeea', '#d4b2ff'], 2);
      if (f >= 5) bayerDissolve(c, 1 - (f - 4) * 0.28);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'shadow_rift', frameW, frameH, frames, fps: 20, canvases: out };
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
      drawCrescentSlash(c, cx, cy, outerR, thick, headAng, span, RAMP_CRIMSON, t);
      if (f >= 4) {
        const age = (f - 4) / 5;
        for (let p = 0; p < 5; p++) {
          const pa = headAng - p * 0.75;
          drawRampBlob(
            c,
            cx + Math.cos(pa) * (outerR - 4),
            cy + Math.sin(pa) * (outerR - 4),
            5.5 - age * 2,
            RAMP_SMOKE,
            0
          );
        }
        for (let h = 0; h < f; h++) {
          const ha = det(f * 29 + h * 7) * Math.PI * 2;
          eraseCircle(c, cx + Math.cos(ha) * (outerR - 2), cy + Math.sin(ha) * (outerR - 2), 2 + age * 3);
        }
      }
      drawSparks(c, cx, cy, 10, outerR + 1, f * 41, ['#fff6e0', '#ffb347', '#ff3847'], 2);
      if (f >= 7) bayerDissolve(c, 1 - (f - 6) * 0.26);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'warden_cleave', frameW, frameH, frames, fps: 18, canvases: out };
}

function buildSolarCrossNova() {
  const frameW = 64;
  const frameH = 64;
  const frames = 10;
  const out = [];
  const cx = 32;
  const cy = 32;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    if (f === 0) {
      drawTaperedStar(c, cx, cy, 25, 4.5, '#ffffff', '#ffd166', true);
    } else if (f <= 5) {
      const exp = easeOut(f / 5);
      const r = 9 + exp * 18;
      drawPixelRing(c, cx, cy, r, 4, RAMP_VOID, f * 0.25, 0.2);
      drawPixelRing(c, cx, cy, r * 0.6, 3, RAMP_SOLAR, 0, 0);
      drawTaperedStar(c, cx, cy, Math.round(14 + exp * 15), 3.6 - exp * 1.1, '#ffffff', '#d4b2ff', true);
      drawSparks(c, cx, cy, 12, r + 3, f * 29, ['#ffffff', '#ffd166', '#d4b2ff']);
    } else {
      const age = (f - 5) / 4;
      drawPixelRing(c, cx, cy, 22 + age * 7, 3, RAMP_VOID, f * 0.3, 0.35);
      drawSparks(c, cx, cy, 10, 20 + age * 10, f * 43, ['#ffd166', '#d4b2ff']);
      bayerDissolve(c, 1 - age * 0.72);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'solar_cross_nova', frameW, frameH, frames, fps: 16, canvases: out };
}

function buildImpactStar() {
  const frameW = 48;
  const frameH = 48;
  const frames = 6;
  const out = [];
  const cx = 24;
  const cy = 24;

  for (let f = 0; f < frames; f++) {
    const c = new PixelCanvas(frameW, frameH);
    const t = f / (frames - 1);
    if (f === 0) {
      drawTaperedStar(c, cx, cy, 17, 3.5, '#ffffff', '#d5cfe6', true);
    } else {
      const exp = easeOut(t);
      const r = 5 + exp * 13;
      drawCrescentSlash(c, cx, cy, r, 3, f * 0.9, 2.2, RAMP_SPARK_NEUTRAL, t * 0.5);
      drawCrescentSlash(c, cx, cy, r, 3, f * 0.9 + Math.PI, 2.2, RAMP_SPARK_NEUTRAL, t * 0.5);
      drawTaperedStar(c, cx, cy, Math.round(13 * (1 - t * 0.45)), 2.2 * (1 - t * 0.5), '#ffffff', '#d5cfe6', false);
      drawSparks(c, cx, cy, 8, r + 3, f * 23, ['#ffffff', '#f5f2ff', '#d5cfe6'], 2);
      if (f >= 4) bayerDissolve(c, 1 - (f - 3) * 0.42);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'impact_star', frameW, frameH, frames, fps: 24, canvases: out };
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
      drawStarFlash(c, cx, cy, 12, 2, '#fffbe8', '#ffd166');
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
          eraseCircle(
            c,
            cx + Math.cos(ha) * (4 + age * 10),
            cy + Math.sin(ha) * (4 + age * 10) - age * 5,
            2 + age * 3
          );
        }
      }
      drawSparks(c, cx, cy - t * 7, 6, 8 + t * 9, f * 37, ['#ffd166', '#ff8c2b']);
      if (f >= 5) bayerDissolve(c, 1 - (f - 4) * 0.28);
    }
    outlineDark(c);
    out.push(c);
  }
  return { id: 'death_poof', frameW, frameH, frames, fps: 18, canvases: out };
}

export function buildEnemyVfxEffects() {
  return [
    buildSlimeSplat(),
    buildSeismicSlam(),
    buildShadowRift(),
    buildWardenCleave(),
    buildSolarCrossNova(),
    buildImpactStar(),
    buildDeathPoof(),
  ];
}
