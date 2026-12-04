import { PAL, PixelCanvas } from './pixelCanvas.mjs';

function makeClawFoot(colMain, colDark) {
  const c = new PixelCanvas(16, 14);
  c.ellipse(8, 9, 4.5, 2.5, colMain);
  c.rect(5, 3, 6, 6, colDark);
  c.px(4, 10, PAL.BONE);
  c.px(8, 11, PAL.BONE);
  c.px(12, 10, PAL.BONE);
  c.applyBevelShading();
  c.applyOutline();
  return c;
}

function makeWingOrCloak(w, h, colMain, colDark, trimCol, wings = false) {
  const c = new PixelCanvas(w, h);
  const cx = Math.floor(w / 2);
  if (wings) {
    // Spread bat/seraph wings on left & right of center
    for (let side of [-1, 1]) {
      for (let t = 0; t < 14; t++) {
        const x = cx + side * (5 + t * ((w * 0.4) / 14));
        const topY = 4 + Math.sin((t / 14) * Math.PI) * -2 + (t * 0.5);
        const botY = h - 6 - Math.abs(t - 7) * 1.1;
        c.line(x, topY, x, botY, t % 3 === 0 ? colDark : colMain, 2);
        c.px(x, topY, trimCol);
      }
    }
  } else {
    for (let y = 4; y < h - 4; y++) {
      const t = (y - 4) / Math.max(1, h - 8);
      const hw = Math.round(w * (0.2 + t * 0.24));
      for (let x = cx - hw; x <= cx + hw; x++) {
        if (y > h - 10 && (x + y) % 4 === 0) continue;
        c.px(x, y, (x + y) % 3 === 0 ? colDark : colMain);
      }
    }
    c.rect(cx - Math.floor(w * 0.28), h - 8, Math.floor(w * 0.56), 2, trimCol);
  }
  c.applyBevelShading();
  c.applyOutline();
  return c;
}

function bakeSlime(isMini = false) {
  const s = isMini ? 0.65 : 1;
  const torso = new PixelCanvas(Math.round(38 * s), Math.round(32 * s));
  const tw = torso.w;
  const th = torso.h;
  torso.ellipse(tw / 2, th * 0.58, tw * 0.4, th * 0.34, PAL.SLIME_DARK);
  torso.ellipse(tw / 2, th * 0.52, tw * 0.34, th * 0.28, PAL.SLIME);
  // Translucent inner core & highlights
  torso.ellipse(tw * 0.42, th * 0.38, Math.max(2, tw * 0.14), Math.max(1.5, th * 0.1), PAL.WHITE);
  if (!isMini) {
    torso.ellipse(tw * 0.54, th * 0.58, 3.5, 3, PAL.BONE_SHADE);
  }
  torso.applyBevelShading();
  torso.applyOutline();

  const head = new PixelCanvas(Math.round(28 * s), Math.round(22 * s));
  const hw = head.w;
  const hh = head.h;
  head.ellipse(hw / 2, hh * 0.55, hw * 0.34, hh * 0.3, PAL.SLIME);
  head.rect(Math.round(hw * 0.28), Math.round(hh * 0.48), Math.max(2, Math.round(3 * s)), Math.max(2, Math.round(3 * s)), PAL.EMBER_BRIGHT);
  head.rect(Math.round(hw * 0.6), Math.round(hh * 0.48), Math.max(2, Math.round(3 * s)), Math.max(2, Math.round(3 * s)), PAL.EMBER_BRIGHT);
  head.applyOutline();

  const footL = new PixelCanvas(14, 10);
  footL.ellipse(7, 6, 4.5, 2.2, PAL.SLIME_DARK);
  footL.applyOutline();

  const footR = new PixelCanvas(14, 10);
  footR.ellipse(7, 6, 4.5, 2.2, PAL.SLIME_DARK);
  footR.applyOutline();

  const trail = new PixelCanvas(Math.round(32 * s), Math.round(20 * s));
  trail.ellipse(trail.w / 2, trail.h / 2, trail.w * 0.35, trail.h * 0.28, PAL.SLIME_DARK);
  trail.applyOutline();

  return {
    id: isMini ? 'mini_slime' : 'slime',
    scale: isMini ? 0.38 : 0.42,
    parts: {
      cape: { canvas: trail, ox: 0, oy: 2.5 * s, oz: -0.5 },
      footL: { canvas: footL, ox: -3.2 * s, oy: 1.5 * s, oz: 0.1 },
      footR: { canvas: footR, ox: 3.2 * s, oy: 1.5 * s, oz: 0.2 },
      torso: { canvas: torso, ox: 0, oy: 5.5 * s, oz: 0 },
      head: { canvas: head, ox: 0, oy: 8.8 * s, oz: 0.35 },
      weapon: null,
    },
  };
}

function bakeSkeleton() {
  const head = new PixelCanvas(32, 32);
  head.ellipse(16, 15, 8.5, 9, PAL.BONE);
  head.rect(11, 21, 10, 5, PAL.BONE_SHADE);
  head.rect(10, 14, 4, 4, PAL.DEEP);
  head.rect(18, 14, 4, 4, PAL.DEEP);
  head.rect(11, 15, 2, 2, PAL.CRIMSON);
  head.rect(19, 15, 2, 2, PAL.CRIMSON);
  // Teeth & helm brow
  head.px(13, 23, PAL.OUTLINE);
  head.px(16, 23, PAL.OUTLINE);
  head.px(19, 23, PAL.OUTLINE);
  head.line(7, 11, 25, 11, PAL.IRON_DARK, 3);
  head.applyBevelShading();
  head.applyOutline();

  const torso = new PixelCanvas(32, 34);
  torso.rect(10, 6, 12, 22, PAL.DEEP);
  // Ribcage bones
  for (let r = 0; r < 4; r++) {
    torso.rect(9, 8 + r * 4, 14, 2, r === 0 ? PAL.BONE : PAL.BONE_SHADE);
  }
  torso.rect(15, 7, 2, 19, PAL.BONE);
  torso.rect(9, 22, 14, 4, PAL.IRON_DARK);
  torso.applyBevelShading();
  torso.applyOutline();

  const weapon = new PixelCanvas(42, 20);
  weapon.rect(4, 9, 10, 3, PAL.WOOD_DARK);
  weapon.rect(13, 6, 3, 9, PAL.IRON);
  weapon.line(16, 10, 36, 7, PAL.IRON_HI, 4);
  weapon.line(16, 12, 34, 10, PAL.IRON_DARK, 2);
  weapon.applyBevelShading();
  weapon.applyOutline();

  return {
    id: 'skeleton',
    scale: 0.43,
    parts: {
      cape: { canvas: makeWingOrCloak(34, 38, PAL.CLOAK_SHADE, PAL.DEEP, PAL.IRON_DARK), ox: 0, oy: 8.5, oz: -0.55 },
      footL: { canvas: makeClawFoot(PAL.BONE, PAL.BONE_SHADE), ox: -3.1, oy: 2.1, oz: 0.12 },
      footR: { canvas: makeClawFoot(PAL.BONE, PAL.BONE_SHADE), ox: 3.1, oy: 2.1, oz: 0.22 },
      torso: { canvas: torso, ox: 0, oy: 9.0, oz: 0 },
      head: { canvas: head, ox: 0, oy: 17.0, oz: 0.3 },
      weapon: { canvas: weapon, ox: 5.5, oy: 9.0, oz: 0.65 },
    },
  };
}

function bakeImp() {
  const head = new PixelCanvas(34, 34);
  // Swept demon horns + grinning jaw
  head.line(11, 12, 6, 4, PAL.BONE_SHADE, 3);
  head.line(23, 12, 28, 4, PAL.BONE_SHADE, 3);
  head.ellipse(17, 17, 8, 8, PAL.CRIMSON);
  head.rect(12, 15, 3, 3, PAL.EMBER_BRIGHT);
  head.rect(19, 15, 3, 3, PAL.EMBER_BRIGHT);
  head.rect(13, 21, 8, 2, PAL.WHITE);
  head.applyBevelShading();
  head.applyOutline();

  const torso = new PixelCanvas(30, 30);
  torso.ellipse(15, 14, 8, 10, PAL.CRIMSON_DARK);
  torso.ellipse(15, 13, 5, 6, PAL.CRIMSON);
  torso.rect(13, 10, 4, 5, PAL.EMBER_BRIGHT);
  torso.applyBevelShading();
  torso.applyOutline();

  const weapon = new PixelCanvas(34, 18);
  weapon.rect(4, 8, 18, 2, PAL.IRON_DARK);
  weapon.ellipse(25, 9, 4.5, 4.5, PAL.EMBER);
  weapon.ellipse(25, 9, 2.5, 2.5, PAL.EMBER_BRIGHT);
  weapon.applyOutline();

  return {
    id: 'imp',
    scale: 0.42,
    parts: {
      cape: { canvas: makeWingOrCloak(48, 36, PAL.CRIMSON_DARK, PAL.DEEP, PAL.EMBER, true), ox: 0, oy: 10.5, oz: -0.6 },
      footL: { canvas: makeClawFoot(PAL.CRIMSON, PAL.CRIMSON_DARK), ox: -2.8, oy: 2.2, oz: 0.12 },
      footR: { canvas: makeClawFoot(PAL.CRIMSON, PAL.CRIMSON_DARK), ox: 2.8, oy: 2.2, oz: 0.22 },
      torso: { canvas: torso, ox: 0, oy: 9.0, oz: 0 },
      head: { canvas: head, ox: 0, oy: 16.2, oz: 0.3 },
      weapon: { canvas: weapon, ox: 5.0, oy: 9.2, oz: 0.65 },
    },
  };
}

function bakeBrute() {
  const head = new PixelCanvas(40, 38);
  // Horned Iron Greathelm
  head.line(10, 14, 4, 6, PAL.BONE, 4);
  head.line(30, 14, 36, 6, PAL.BONE, 4);
  head.rect(10, 10, 20, 20, PAL.IRON_DARK);
  head.rect(12, 11, 16, 14, PAL.IRON);
  head.rect(12, 18, 16, 4, PAL.DEEP);
  head.rect(14, 19, 4, 2, PAL.CRIMSON);
  head.rect(22, 19, 4, 2, PAL.CRIMSON);
  head.applyBevelShading();
  head.applyOutline();

  const torso = new PixelCanvas(48, 44);
  // Broad armored chest + glowing furnace grate + spiked pauldrons
  torso.ellipse(8, 12, 7, 6, PAL.IRON);
  torso.ellipse(40, 12, 7, 6, PAL.IRON);
  torso.rect(10, 8, 28, 28, PAL.IRON_DARK);
  torso.rect(13, 10, 22, 16, PAL.IRON);
  torso.rect(17, 15, 14, 8, PAL.EMBER_DARK);
  torso.rect(19, 17, 10, 4, PAL.EMBER_BRIGHT);
  torso.rect(11, 27, 26, 5, PAL.GOLD_DARK);
  torso.applyBevelShading();
  torso.applyOutline();

  const weapon = new PixelCanvas(58, 30);
  // Huge serrated cleaver axe
  weapon.rect(4, 14, 36, 4, PAL.WOOD_DARK);
  weapon.rect(32, 4, 18, 22, PAL.IRON);
  weapon.rect(42, 6, 8, 18, PAL.IRON_HI);
  weapon.rect(47, 8, 4, 14, PAL.CRIMSON);
  weapon.applyBevelShading();
  weapon.applyOutline();

  return {
    id: 'brute',
    scale: 0.48,
    parts: {
      cape: { canvas: makeWingOrCloak(48, 46, PAL.CRIMSON_DARK, PAL.DEEP, PAL.IRON), ox: 0, oy: 12, oz: -0.7 },
      footL: { canvas: makeClawFoot(PAL.IRON, PAL.IRON_DARK), ox: -5.2, oy: 2.6, oz: 0.15 },
      footR: { canvas: makeClawFoot(PAL.IRON, PAL.IRON_DARK), ox: 5.2, oy: 2.6, oz: 0.25 },
      torso: { canvas: torso, ox: 0, oy: 11.5, oz: 0 },
      head: { canvas: head, ox: 0, oy: 22.5, oz: 0.35 },
      weapon: { canvas: weapon, ox: 8.5, oy: 11.5, oz: 0.8 },
    },
  };
}

function bakeShade() {
  const head = new PixelCanvas(34, 34);
  head.ellipse(17, 16, 9, 10, PAL.VIOLET_DARK);
  head.rect(11, 12, 12, 12, PAL.DEEP);
  head.rect(12, 16, 4, 3, PAL.CYAN);
  head.rect(18, 16, 4, 3, PAL.CYAN);
  head.px(14, 17, PAL.WHITE);
  head.px(20, 17, PAL.WHITE);
  head.applyBevelShading();
  head.applyOutline();

  const torso = new PixelCanvas(34, 38);
  for (let y = 6; y < 34; y++) {
    const hw = Math.round(10 - (y - 6) * 0.18 + Math.sin(y * 0.7) * 2);
    torso.rect(17 - hw, y, hw * 2, 1, y < 18 ? PAL.VIOLET_DARK : PAL.DEEP);
  }
  torso.rect(14, 11, 6, 9, PAL.CYAN_DARK);
  torso.px(17, 14, PAL.CYAN);
  torso.applyBevelShading();
  torso.applyOutline();

  const weapon = new PixelCanvas(48, 28);
  weapon.rect(4, 13, 30, 3, PAL.VIOLET_DARK);
  weapon.line(33, 14, 42, 4, PAL.CYAN, 4);
  weapon.line(42, 4, 44, 18, PAL.CYAN_DARK, 3);
  weapon.applyBevelShading();
  weapon.applyOutline();

  return {
    id: 'shade',
    scale: 0.44,
    parts: {
      cape: { canvas: makeWingOrCloak(42, 44, PAL.VIOLET_DARK, PAL.DEEP, PAL.CYAN), ox: 0, oy: 10.5, oz: -0.6 },
      footL: { canvas: makeClawFoot(PAL.VIOLET_DARK, PAL.DEEP), ox: -2.8, oy: 2.5, oz: 0.1 },
      footR: { canvas: makeClawFoot(PAL.VIOLET_DARK, PAL.DEEP), ox: 2.8, oy: 2.5, oz: 0.2 },
      torso: { canvas: torso, ox: 0, oy: 10.2, oz: 0 },
      head: { canvas: head, ox: 0, oy: 19.0, oz: 0.32 },
      weapon: { canvas: weapon, ox: 6.0, oy: 10.2, oz: 0.7 },
    },
  };
}

function bakeBoss(variant) {
  const isWarden = variant === 'warden';
  const isShade = variant === 'shade';
  const primary = isWarden ? PAL.IRON : isShade ? PAL.VIOLET_DARK : PAL.GOLD;
  const secondary = isWarden ? PAL.CRIMSON_DARK : isShade ? PAL.DEEP : PAL.BONE;
  const accent = isWarden ? PAL.EMBER_BRIGHT : isShade ? PAL.CYAN : PAL.WHITE;

  const head = new PixelCanvas(52, 52);
  // Crown & Majestic Helmet
  for (const hx of [14, 26, 38]) {
    head.line(hx, 15, hx, 4, accent, 4);
  }
  head.ellipse(26, 26, 13, 14, primary);
  head.rect(16, 21, 20, 12, secondary);
  head.rect(18, 25, 6, 3, accent);
  head.rect(28, 25, 6, 3, accent);
  if (isShade) head.rect(24, 19, 4, 4, PAL.CYAN);
  head.applyBevelShading();
  head.applyOutline();

  const torso = new PixelCanvas(60, 56);
  torso.ellipse(10, 16, 9, 8, primary);
  torso.ellipse(50, 16, 9, 8, primary);
  torso.rect(14, 10, 32, 38, secondary);
  torso.rect(18, 13, 24, 20, primary);
  torso.ellipse(30, 22, 6, 6, accent);
  torso.ellipse(30, 22, 3, 3, PAL.WHITE);
  torso.rect(16, 33, 28, 5, PAL.GOLD_DARK);
  torso.applyBevelShading();
  torso.applyOutline();

  const weapon = new PixelCanvas(64, 32);
  weapon.rect(4, 14, 40, 4, PAL.WOOD_DARK);
  weapon.rect(38, 6, 18, 20, accent);
  weapon.rect(44, 10, 14, 12, PAL.WHITE);
  weapon.applyBevelShading();
  weapon.applyOutline();

  return {
    id: isWarden ? 'bossWarden' : isShade ? 'bossShade' : 'bossSeraph',
    scale: 0.56,
    parts: {
      cape: {
        canvas: makeWingOrCloak(64, 58, secondary, PAL.DEEP, accent, !isWarden),
        ox: 0,
        oy: 16,
        oz: -0.9,
      },
      footL: { canvas: makeClawFoot(primary, secondary), ox: -7.0, oy: 3.2, oz: 0.15 },
      footR: { canvas: makeClawFoot(primary, secondary), ox: 7.0, oy: 3.2, oz: 0.25 },
      torso: { canvas: torso, ox: 0, oy: 15.5, oz: 0 },
      head: { canvas: head, ox: 0, oy: 30.5, oz: 0.4 },
      weapon: { canvas: weapon, ox: 12, oy: 15.5, oz: 0.9 },
    },
  };
}

export function buildAllEnemyRigs() {
  return [
    bakeSlime(false),
    bakeSlime(true),
    bakeSkeleton(),
    bakeImp(),
    bakeBrute(),
    bakeShade(),
    bakeBoss('warden'),
    bakeBoss('shade'),
    bakeBoss('seraph'),
  ];
}
