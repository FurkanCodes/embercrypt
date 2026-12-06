import { PAL, PixelCanvas } from './pixelCanvas.mjs';

export function newHeroFrame() {
  return new PixelCanvas(48, 48);
}

/** Smooth flowing cloak, duster, or warcape behind the character, with optional organic jagged tail points. */
export function drawPixelCape(c, topX, topY, height, baseHalfW, sway, billow, mainCol, shadeCol, trimCol, tatter = false) {
  for (let row = 0; row < height; row++) {
    const t = row / Math.max(1, height - 1);
    const wave = Math.sin(t * 3.2 - sway * 1.4) * (1.0 + billow * 2.4 * t);
    const centerX = topX - billow * t * 6.5 + wave;
    const hw = baseHalfW * (0.7 + t * 0.56);
    const y = Math.round(topY + row);
    const x0 = Math.round(centerX - hw);
    const x1 = Math.round(centerX + hw);
    for (let x = x0; x <= x1; x++) {
      if (tatter && t > 0.8) {
        // Organic swallow-tail notches rather than periodic dots
        const rel = Math.abs(x - centerX) / Math.max(1, hw);
        const notch = Math.sin(rel * Math.PI * 2.5) * 0.14;
        if (t > 0.88 + notch) continue;
      }
      const edge = Math.abs(x - centerX) / Math.max(1, hw);
      const fold = Math.sin((x - centerX) * 0.7 + t * 2.1);
      const isTrim = t > 0.84 && (!tatter || t < 0.92);
      const col = isTrim ? trimCol : edge > 0.72 || fold < -0.25 ? shadeCol : mainCol;
      c.px(x, y, col);
    }
  }
  c.rect(Math.round(topX - baseHalfW * 0.7), Math.round(topY), Math.round(baseHalfW * 1.4), 2, trimCol);
}

/** Articulated left/right boots planted on or stepping above baseY. */
export function drawPixelBoots(c, cx, baseY, stride, liftL, liftR, bootCol, hiCol, cuffCol) {
  const drawSingleBoot = (bx, by) => {
    const iy = Math.round(by);
    const ix = Math.round(bx);
    c.rect(ix - 2, iy - 6, 4, 4, bootCol);
    c.rect(ix - 2, iy - 6, 4, 2, cuffCol);
    c.rect(ix - 2, iy - 2, 5, 2, bootCol);
    c.px(ix - 1, iy - 4, hiCol);
    c.px(ix + 1, iy - 2, hiCol);
  };
  drawSingleBoot(cx - 3.5 - stride * 5.2, baseY - liftL);
  drawSingleBoot(cx + 3.5 + stride * 5.2, baseY - liftR);
}

/** CINDER MAGE: pointed sorcerer hood, glowing amber eyes, rune mantle & crimson sash. */
export function drawCinderMageBody(c, cx, baseY, opts = {}) {
  const {
    lean = 0,
    bob = 0,
    stride = 0,
    liftL = 0,
    liftR = 0,
    capeSway = 0,
    capeBillow = 0.25,
    headTilt = 0,
    showArm = false,
    armY = 0,
    squash = 0,
  } = opts;

  const ty = Math.round(baseY - 19 + bob + squash);
  const hx = Math.round(cx + lean * 1.25 + headTilt);
  const hy = Math.round(ty - 6 + squash * 0.35);

  // Flowing cloak behind robe
  drawPixelCape(c, cx - 2 + lean * 0.4, ty + 2, 16 - Math.round(squash), 7, capeSway, capeBillow, PAL.CLOAK, PAL.CLOAK_SHADE, PAL.EMBER, true);

  // Boots clearly visible below hem
  drawPixelBoots(c, cx + lean * 0.2, baseY, stride, liftL, liftR, PAL.IRON_DARK, PAL.IRON, PAL.CRIMSON_DARK);

  // Robed torso (stops 3px above baseY so boots stay planted)
  const robeH = Math.max(9, 15 - Math.round(squash * 0.7));
  const robeBotW = Math.round(7.5 + squash * 1.2);
  for (let row = 0; row < robeH; row++) {
    const t = row / robeH;
    const hw = Math.round(5.5 + t * (robeBotW - 5.5));
    const rx = Math.round(cx + lean * (1 - t * 0.6));
    const y = ty + row;
    c.rect(rx - hw, y, hw * 2 + 1, 1, row >= robeH - 2 ? PAL.EMBER : row % 5 === 4 ? PAL.CLOAK_SHADE : PAL.CLOAK);
    if (row < robeH - 2) c.rect(rx - 2, y, 5, 1, PAL.CLOAK_HI);
  }
  // Crimson belt + golden ember buckle
  c.rect(Math.round(cx + lean * 0.6) - 6, ty + 8, 13, 2, PAL.CRIMSON_DARK);
  c.rect(Math.round(cx + lean * 0.6) - 2, ty + 7, 5, 4, PAL.GOLD);
  c.rect(Math.round(cx + lean * 0.6) - 1, ty + 8, 3, 2, PAL.EMBER_BRIGHT);

  // Mantle pauldrons
  c.ellipse(Math.round(cx + lean - 6), ty + 2, 3, 2.2, PAL.GOLD_DARK);
  c.ellipse(Math.round(cx + lean + 6), ty + 2, 3, 2.2, PAL.GOLD);
  c.px(Math.round(cx + lean - 6), ty + 1, PAL.EMBER_BRIGHT);
  c.px(Math.round(cx + lean + 6), ty + 1, PAL.EMBER_BRIGHT);

  if (showArm) {
    c.line(Math.round(cx + lean + 4), ty + 3, Math.round(cx + lean + 9), ty + 5 + armY, PAL.CLOAK_HI, 3);
    c.rect(Math.round(cx + lean + 8), ty + 4 + armY, 2, 2, PAL.GOLD);
  }

  // Tall pointed hood seated flush on shoulders
  c.ellipse(hx, hy + 2, 6.8, 6.0, PAL.CLOAK);
  for (let row = 0; row < 8; row++) {
    const t = row / 7;
    const hw = Math.max(1, Math.round(t * 5.2));
    const tipLag = Math.round((1 - t) * (-2.8 - capeBillow * 2.2));
    c.rect(hx + tipLag - hw, hy - 8 + row, hw * 2, 1, row < 3 ? PAL.CLOAK_HI : PAL.CLOAK);
  }
  c.rect(hx - 4, hy - 1, 9, 6, PAL.DEEP);
  c.rect(hx - 5, hy - 2, 10, 1, PAL.GOLD);
  c.px(hx, hy - 3, PAL.EMBER_BRIGHT);
  c.rect(hx - 1, hy + 1, 2, 2, PAL.EMBER_BRIGHT);
  c.rect(hx + 3, hy + 1, 2, 2, PAL.EMBER_BRIGHT);
  c.px(hx, hy + 1, PAL.WHITE);
  c.px(hx + 4, hy + 1, PAL.WHITE);
}

/** ASH MARAUDER: wide-brim witchhunter hat, crimson scarf, bandolier & leather coat. */
export function drawAshMarauderBody(c, cx, baseY, opts = {}) {
  const {
    lean = 0,
    bob = 0,
    stride = 0,
    liftL = 0,
    liftR = 0,
    capeSway = 0,
    capeBillow = 0.25,
    hatTilt = 0,
    showArm = false,
    armY = 0,
    squash = 0,
  } = opts;

  const ty = Math.round(baseY - 19 + bob + squash);
  const hx = Math.round(cx + lean * 1.25);
  const hy = Math.round(ty - 5 + squash * 0.35);

  drawPixelCape(c, cx - 2 + lean * 0.4, ty + 3, 15 - Math.round(squash), 7, capeSway, capeBillow, PAL.CRIMSON_DARK, PAL.WOOD_DARK, PAL.GOLD_DARK, true);

  // Whipping trailing crimson scarf tail
  for (let s = 0; s < 10; s++) {
    const sx = Math.round(hx - 4 - s - capeBillow * s * 0.45);
    const sy = Math.round(hy + 4 + Math.sin(s * 0.55 - capeSway * 2) * (1.2 + capeBillow));
    c.rect(sx, sy, 2, 2, s % 3 === 0 ? PAL.CRIMSON : PAL.CRIMSON_DARK);
  }

  drawPixelBoots(c, cx + lean * 0.2, baseY, stride, liftL, liftR, PAL.WOOD_DARK, PAL.WOOD, PAL.IRON);

  const bx = Math.round(cx + lean * 0.7);
  c.rect(bx - 6, ty, 13, 13 - Math.round(squash * 0.6), PAL.WOOD_DARK);
  c.rect(bx - 5, ty + 1, 11, 10, PAL.WOOD);
  for (let i = 0; i < 4; i++) {
    c.rect(bx - 4 + i * 2, ty + 2 + i * 2, 2, 2, PAL.GOLD);
    c.px(bx - 4 + i * 2, ty + 2 + i * 2, PAL.EMBER_BRIGHT);
  }
  c.rect(bx - 6, ty + 9, 13, 2, PAL.IRON_DARK);
  c.rect(bx - 1, ty + 9, 3, 2, PAL.GOLD);
  c.ellipse(bx - 6, ty + 2, 2.8, 2.2, PAL.IRON_DARK);
  c.ellipse(bx + 6, ty + 2, 2.8, 2.2, PAL.IRON);
  if (showArm) {
    c.line(bx + 4, ty + 3, bx + 9, ty + 5 + armY, PAL.WOOD, 2);
  }

  // Scarf collar + shadowed face + wide-brim hat seated cleanly on shoulders
  c.rect(hx - 5, hy - 2, 10, 5, PAL.DEEP);
  c.rect(hx - 1, hy - 1, 2, 2, PAL.EMBER_BRIGHT);
  c.rect(hx + 3, hy - 1, 2, 2, PAL.EMBER_BRIGHT);
  c.rect(hx - 6, hy + 2, 12, 3, PAL.CRIMSON_DARK);
  c.rect(hx - 4, hy + 2, 8, 2, PAL.CRIMSON);

  c.rect(hx - 5, hy - 9, 9, 6, PAL.CLOAK);
  c.rect(hx - 5, hy - 5, 9, 2, PAL.CRIMSON);
  c.line(hx - 10, hy - 3 - hatTilt, hx + 9, hy - 3 + hatTilt, PAL.CLOAK_SHADE, 2);
}

/** SOLARIAN KNIGHT: crested steel greathelm, gorget collar, flowing crimson plume & solar cuirass. */
export function drawSolarianKnightBody(c, cx, baseY, opts = {}) {
  const {
    lean = 0,
    bob = 0,
    stride = 0,
    liftL = 0,
    liftR = 0,
    capeSway = 0,
    capeBillow = 0.25,
    plumeWave = 0,
    showArm = false,
    armY = 0,
    squash = 0,
  } = opts;

  const ty = Math.round(baseY - 20 + bob + squash);
  const hx = Math.round(cx + lean * 1.2);
  // Seated directly into cuirass gorget (no floating neck gap!)
  const hy = Math.round(ty - 5 + squash * 0.35);

  drawPixelCape(c, cx - 2 + lean * 0.4, ty + 2, 15 - Math.round(squash), 7, capeSway, capeBillow, PAL.BONE_SHADE, PAL.STONE_DARK, PAL.GOLD, false);
  drawPixelBoots(c, cx + lean * 0.2, baseY, stride, liftL, liftR, PAL.IRON, PAL.IRON_HI, PAL.GOLD);

  const bx = Math.round(cx + lean * 0.75);
  // Steel neck gorget connecting helm & cuirass
  c.rect(bx - 4, ty - 2, 9, 3, PAL.IRON_DARK);
  c.rect(bx - 6, ty, 13, 13 - Math.round(squash * 0.5), PAL.IRON_DARK);
  c.rect(bx - 5, ty + 1, 11, 9, PAL.IRON);
  c.rect(bx - 3, ty + 2, 7, 6, PAL.IRON_HI);
  c.ellipse(bx + 1, ty + 5, 2.2, 2.2, PAL.EMBER_BRIGHT);
  c.px(bx + 1, ty + 5, PAL.WHITE);
  c.rect(bx - 5, ty + 10, 11, 4, PAL.BONE_SHADE);
  c.rect(bx - 1, ty + 10, 3, 4, PAL.GOLD);
  c.ellipse(bx - 6, ty + 2, 3.2, 2.5, PAL.GOLD);
  c.ellipse(bx + 6, ty + 2, 3.2, 2.5, PAL.GOLD);
  if (showArm) {
    c.line(bx + 4, ty + 3, bx + 9, ty + 5 + armY, PAL.IRON_HI, 2);
  }

  // Flowing crimson crest plume atop helm
  for (let p = 0; p < 9; p++) {
    const px = hx - p - Math.round(capeBillow * p * 0.35);
    const py = hy - 7 - Math.round(Math.sin(p * 0.55 + plumeWave) * 1.4 - p * 0.25);
    c.rect(px, py, 2, 3, p < 5 ? PAL.CRIMSON : PAL.CRIMSON_DARK);
  }
  c.ellipse(hx, hy, 5.8, 5.8, PAL.IRON);
  c.rect(hx - 3, hy - 5, 7, 9, PAL.IRON_HI);
  c.rect(hx - 3, hy, 8, 2, PAL.DEEP);
  c.rect(hx, hy - 2, 2, 6, PAL.GOLD);
  c.rect(hx - 2, hy, 2, 1, PAL.CYAN);
  c.rect(hx + 2, hy, 2, 1, PAL.CYAN);
}

/** Action-frame integrated weapons so attack/cast/dash have true smears & poses. */
export function drawWandInHand(c, x0, y0, x1, y1, flareSize = 0) {
  c.line(x0, y0, x1, y1, PAL.WOOD, 2);
  c.px(Math.round((x0 + x1) * 0.5), Math.round((y0 + y1) * 0.5), PAL.GOLD);
  c.ellipse(x1, y1, 2.2 + flareSize, 2.2 + flareSize, PAL.EMBER);
  c.ellipse(x1, y1, 1.2 + flareSize * 0.5, 1.2 + flareSize * 0.5, PAL.EMBER_BRIGHT);
  c.px(x1, y1, PAL.WHITE);
}

export function drawScattergunInHand(c, x0, y0, angleRad, recoilKick = 0) {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const bx = Math.round(x0 + cos * 3);
  const by = Math.round(y0 + sin * 3);
  const tx = Math.round(x0 + cos * 15);
  const ty = Math.round(y0 + sin * 15);
  c.line(x0, y0, bx, by, PAL.WOOD, 2);
  c.line(bx, by, tx, ty, PAL.IRON_HI, 2);
  c.line(bx, by + 1, tx, ty + 1, PAL.IRON_DARK, 1);
  c.px(tx, ty, PAL.EMBER_BRIGHT);
  if (recoilKick > 0) {
    c.ellipse(tx + Math.round(cos * 2), ty + Math.round(sin * 2), recoilKick, recoilKick * 0.8, PAL.WHITE);
  }
}

export function drawLanceInHand(c, x0, y0, x1, y1, glare = false) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const gx = Math.round(x0 + dx * 0.35);
  const gy = Math.round(y0 + dy * 0.35);
  c.line(x0, y0, gx, gy, PAL.WOOD, 2);
  c.line(gx, gy, x1, y1, glare ? PAL.WHITE : PAL.IRON_HI, 2);
  c.rect(gx - 1, gy - 2, 2, 5, PAL.GOLD);
  c.px(x1, y1, PAL.CYAN);
  if (glare) {
    c.line(gx, gy, x1 + 2, y1, PAL.CYAN, 1);
  }
}

export function drawAegisShieldInHand(c, sx, sy, glow = true) {
  c.rect(sx - 2, sy - 6, 4, 12, PAL.IRON_HI);
  c.rect(sx - 1, sy - 5, 2, 10, PAL.GOLD);
  if (glow) {
    c.line(sx + 2, sy - 7, sx + 2, sy + 7, PAL.CYAN, 1);
    c.px(sx + 3, sy, PAL.WHITE);
  }
}

export function drawKegInHand(c, kx, ky) {
  c.ellipse(kx, ky, 4, 4, PAL.WOOD);
  c.rect(kx - 4, ky - 1, 8, 2, PAL.IRON_DARK);
  c.px(kx, ky - 4, PAL.EMBER_BRIGHT);
  c.px(kx + 1, ky - 5, PAL.WHITE);
}
