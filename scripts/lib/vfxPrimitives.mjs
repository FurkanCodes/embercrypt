export const BAYER = [
  [0 / 16, 8 / 16, 2 / 16, 10 / 16],
  [12 / 16, 4 / 16, 14 / 16, 6 / 16],
  [3 / 16, 11 / 16, 1 / 16, 9 / 16],
  [15 / 16, 7 / 16, 13 / 16, 5 / 16],
];

// Hue-shifted 5-step pixel-art color ramps (core -> shadow)
export const RAMP_FIRE = ['#fffbe8', '#ffd166', '#ff8c2b', '#d92638', '#4a183b'];
export const RAMP_ARCANE_FIRE = ['#fffdf2', '#ffe066', '#ff942e', '#e83845', '#5e1754'];
export const RAMP_SMOKE = ['#8d83a8', '#685f85', '#494161', '#312a42', '#1d182b'];
export const RAMP_SOOT = ['#786d80', '#544a5c', '#3b3342', '#26202b', '#14101a'];
export const RAMP_CYAN = ['#fffbe8', '#a6ffff', '#4deeea', '#199ca8', '#1c3e5e'];
export const RAMP_SOLAR = ['#ffffff', '#c7ffff', '#4deeea', '#f4c542', '#1e4a73'];
export const RAMP_CRIMSON = ['#fff6e0', '#ffb347', '#ff3847', '#a61433', '#38091f'];
export const RAMP_VOID = ['#fffbe8', '#d4b2ff', '#9d6bff', '#5829a3', '#231047'];
export const RAMP_SLIME = ['#f5ffe0', '#a6ff7a', '#70e075', '#2a9c4b', '#17402a'];
export const RAMP_STONE = ['#fff3d6', '#b8b0c9', '#77718f', '#4c4663', '#231e33'];
export const RAMP_SPARK_NEUTRAL = ['#ffffff', '#f5f2ff', '#d5cfe6', '#a89ec2', '#6d6287'];

export function det(seed) {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function easeOut(t) {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) * (1 - c);
}

export function easeInOut(t) {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

export function eraseCircle(c, cx, cy, r) {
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

export function bayerDissolve(c, keepFrac) {
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      const idx = (y * c.w + x) * 4 + 3;
      if (c.data[idx] > 0 && keepFrac < BAYER[y & 3][x & 3]) {
        c.data[idx] = 0;
      }
    }
  }
}

export function drawRampBlob(c, cx, cy, r, ramp, heatBias = 0) {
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
      const shade = Math.max(0, Math.min(0.99, d * 0.9 + dy * 0.14 - heatBias));
      const fIdx = shade * (ramp.length - 1);
      const b0 = Math.floor(fIdx);
      const b1 = Math.min(ramp.length - 1, b0 + 1);
      const col = fIdx - b0 > BAYER[y & 3][x & 3] + 0.18 ? ramp[b1] : ramp[b0];
      c.px(x, y, col);
    }
  }
}

export function drawSparks(c, cx, cy, count, dist, seedBase, colors, streakLen = 1) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + det(seedBase + i) * 0.65;
    const r = dist * (0.55 + det(seedBase + i + 31) * 0.6);
    const sx = Math.round(cx + Math.cos(a) * r);
    const sy = Math.round(cy + Math.sin(a) * r);
    if (sx < 2 || sy < 2 || sx >= c.w - 2 || sy >= c.h - 2) continue;
    const col = colors[i % colors.length];
    c.px(sx, sy, col);
    if (streakLen > 1 && i % 2 === 0) {
      c.px(Math.round(sx + Math.cos(a)), Math.round(sy + Math.sin(a)), col);
    }
  }
}

export function drawTaperedStar(c, cx, cy, armLen, halfWidth, coreCol, rimCol, withDiagonals = true) {
  const r = Math.ceil(armLen);
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      const hArm = ax <= armLen && ay <= halfWidth * Math.pow(1 - ax / Math.max(1, armLen), 1.35);
      const vArm = ay <= armLen && ax <= halfWidth * Math.pow(1 - ay / Math.max(1, armLen), 1.35);
      if (hArm || vArm) {
        const inner = Math.min(ax, ay) <= Math.max(0.5, halfWidth * 0.45) && Math.hypot(ax, ay) < armLen * 0.72;
        c.px(cx + dx, cy + dy, inner ? coreCol : rimCol);
      }
    }
  }
  if (withDiagonals) {
    const dArm = Math.round(armLen * 0.56);
    for (let s = -dArm; s <= dArm; s++) {
      const frac = Math.abs(s) / Math.max(1, dArm);
      const col = frac < 0.4 ? coreCol : rimCol;
      c.px(cx + s, cy + s, col);
      c.px(cx + s, cy - s, col);
    }
  }
  c.ellipse(cx, cy, Math.max(2, halfWidth * 0.9), Math.max(2, halfWidth * 0.9), coreCol);
}

export function drawStarFlash(c, cx, cy, armLen, thickness, coreCol, rimCol) {
  drawTaperedStar(c, cx, cy, armLen, Math.max(2, thickness * 1.15), coreCol, rimCol, true);
}

export function drawJaggedShard(c, cx, cy, tipX, tipY, baseHalfW, highlightCol, bodyCol) {
  const dx = tipX - cx;
  const dy = tipY - cy;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const steps = Math.ceil(len * 2);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const hw = baseHalfW * (1 - t);
    const sx = cx + dx * t;
    const sy = cy + dy * t;
    for (let w = -Math.ceil(hw); w <= Math.ceil(hw); w++) {
      const px = Math.round(sx + nx * w);
      const py = Math.round(sy + ny * w);
      if (px > 1 && py > 1 && px < c.w - 2 && py < c.h - 2) {
        c.px(px, py, w < 0 || t > 0.65 ? highlightCol : bodyCol);
      }
    }
  }
}

export function drawPixelRing(c, cx, cy, radius, thick, ramp, angleOffset = 0, arcGapChance = 0) {
  const minX = Math.max(2, Math.floor(cx - radius - thick));
  const maxX = Math.min(c.w - 3, Math.ceil(cx + radius + thick));
  const minY = Math.max(2, Math.floor(cy - radius - thick));
  const maxY = Math.min(c.h - 3, Math.ceil(cy + radius + thick));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d = Math.hypot(x - cx, y - cy);
      const distFromRing = Math.abs(d - radius);
      if (distFromRing > thick * 0.5) continue;
      if (arcGapChance > 0) {
        const ang = Math.atan2(y - cy, x - cx) + angleOffset;
        if (Math.sin(ang * 5.0) * 0.5 + 0.5 < arcGapChance) continue;
      }
      const norm = distFromRing / Math.max(0.5, thick * 0.5);
      const idx = Math.min(ramp.length - 1, Math.floor(norm * (ramp.length - 0.5)));
      c.px(x, y, ramp[idx]);
    }
  }
}

export function drawCrescentSlash(c, cx, cy, outerR, thick, headAng, span, ramp, erosionT = 0) {
  for (let r = outerR - thick; r <= outerR; r += 0.75) {
    const band = (r - (outerR - thick)) / Math.max(1, thick);
    for (let da = 0; da <= span; da += 0.035) {
      const a = headAng - da;
      const fade = 1 - da / span;
      if (erosionT > 0 && fade < det(Math.round(r * 13 + da * 57)) * erosionT) continue;
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy + Math.sin(a) * r);
      if (x < 2 || y < 2 || x >= c.w - 2 || y >= c.h - 2) continue;
      const idx = band > 0.72 && fade > 0.5 ? 0 : band > 0.42 && fade > 0.28 ? 1 : fade > 0.22 ? 2 : 3;
      c.px(x, y, ramp[idx]);
    }
  }
}

export function outlineDark(c) {
  c.applyOutline();
}
