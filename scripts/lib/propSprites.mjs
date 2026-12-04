import { PAL, PixelCanvas } from './pixelCanvas.mjs';

function makeTorch(litFrame) {
  const c = new PixelCanvas(32, 48);
  // Wrought-iron sconce wall bracket + bowl
  c.rect(14, 22, 4, 22, PAL.IRON_DARK);
  c.rect(13, 22, 2, 20, PAL.IRON);
  c.rect(10, 18, 12, 5, PAL.IRON_DARK);
  c.rect(11, 18, 10, 2, PAL.GOLD_DARK);

  if (litFrame >= 0) {
    const sway = litFrame === 0 ? -1 : 1;
    c.ellipse(16, 13, 5.5, 6.5, PAL.EMBER);
    c.ellipse(16 + sway, 10, 3.5, 5, PAL.EMBER_BRIGHT);
    c.ellipse(16 + sway, 12, 2, 3, PAL.WHITE);
  } else {
    c.rect(12, 16, 8, 2, PAL.DEEP);
  }
  c.applyBevelShading();
  c.applyOutline();
  return c;
}

function makeBrazier(frame) {
  const c = new PixelCanvas(56, 56);
  // Tripod legs + broad gothic fire basin
  c.line(18, 34, 12, 50, PAL.IRON_DARK, 4);
  c.line(38, 34, 44, 50, PAL.IRON_DARK, 4);
  c.rect(26, 36, 4, 14, PAL.IRON);
  c.ellipse(28, 30, 16, 6, PAL.IRON_DARK);
  c.rect(13, 25, 30, 6, PAL.IRON);
  c.rect(14, 25, 28, 2, PAL.GOLD_DARK);
  // Roaring coals + dual flame tongues
  const s = frame === 0 ? -1 : 1;
  c.ellipse(28, 21, 12, 6, PAL.EMBER_DARK);
  c.ellipse(28 + s, 16, 9, 8, PAL.EMBER);
  c.ellipse(28 - s, 12, 5.5, 7, PAL.EMBER_BRIGHT);
  c.ellipse(28 + s, 14, 3, 4, PAL.WHITE);
  c.applyBevelShading();
  c.applyOutline();
  return c;
}

function makeUrn() {
  const c = new PixelCanvas(32, 38);
  c.ellipse(16, 22, 9.5, 11, PAL.CLOAK_SHADE);
  c.ellipse(15, 20, 7.5, 8.5, PAL.STONE_MID);
  c.rect(11, 8, 10, 5, PAL.GOLD_DARK);
  c.rect(10, 6, 12, 3, PAL.GOLD);
  c.line(12, 18, 19, 25, PAL.DEEP, 1);
  c.applyBevelShading();
  c.applyOutline();
  return c;
}

function makeCrate() {
  const c = new PixelCanvas(38, 38);
  c.rect(5, 6, 28, 26, PAL.WOOD_DARK);
  c.rect(7, 8, 24, 22, PAL.WOOD);
  // Frame & diagonal brace + iron corner rivets
  c.rect(7, 8, 24, 3, PAL.IRON_DARK);
  c.rect(7, 27, 24, 3, PAL.IRON_DARK);
  c.line(8, 10, 29, 28, PAL.WOOD_DARK, 3);
  c.line(29, 10, 8, 28, PAL.WOOD_DARK, 3);
  for (const [rx, ry] of [
    [9, 9],
    [29, 9],
    [9, 28],
    [29, 28],
  ]) {
    c.px(rx, ry, PAL.GOLD);
  }
  c.applyBevelShading();
  c.applyOutline();
  return c;
}

function makeBarrel() {
  const c = new PixelCanvas(36, 42);
  c.ellipse(18, 22, 11, 14, PAL.CRIMSON_DARK);
  c.ellipse(17, 21, 9, 12, PAL.WOOD);
  c.rect(8, 14, 20, 3, PAL.IRON);
  c.rect(8, 27, 20, 3, PAL.IRON);
  c.ellipse(18, 21, 4, 4, PAL.EMBER);
  c.ellipse(18, 21, 2, 2, PAL.EMBER_BRIGHT);
  c.applyBevelShading();
  c.applyOutline();
  return c;
}

function makeMerchant() {
  const c = new PixelCanvas(44, 54);
  // Robed merchant with ornate gold hood, crimson coat, lantern & pack
  c.ellipse(22, 30, 14, 16, PAL.CLOAK_SHADE);
  c.rect(12, 22, 20, 23, PAL.CRIMSON_DARK);
  c.rect(16, 24, 12, 19, PAL.CLOAK);
  c.ellipse(22, 15, 9, 9, PAL.GOLD_DARK);
  c.rect(16, 13, 12, 8, PAL.DEEP);
  c.rect(18, 16, 3, 2, PAL.GOLD);
  c.rect(23, 16, 3, 2, PAL.GOLD);
  // Hanging golden lantern on left hand
  c.rect(7, 24, 5, 8, PAL.GOLD);
  c.rect(8, 26, 3, 4, PAL.EMBER_BRIGHT);
  c.applyBevelShading();
  c.applyOutline();
  return c;
}

function makeShrine() {
  const c = new PixelCanvas(56, 64);
  // Carved gothic pedestal + obelisk + glowing cyan rune glyph
  c.rect(10, 46, 36, 10, PAL.STONE_DARK);
  c.rect(14, 38, 28, 9, PAL.STONE_MID);
  c.rect(18, 12, 20, 28, PAL.STONE_MID);
  c.rect(20, 10, 16, 4, PAL.STONE_HI);
  c.rect(21, 16, 14, 18, PAL.DEEP);
  // Glowing cyan rune
  c.line(28, 18, 28, 32, PAL.CYAN, 2);
  c.line(23, 24, 33, 24, PAL.CYAN, 2);
  c.px(28, 24, PAL.WHITE);
  // Flame chalice on top
  c.ellipse(28, 8, 5, 3, PAL.GOLD_DARK);
  c.ellipse(28, 5, 3, 3, PAL.CYAN);
  c.applyBevelShading();
  c.applyOutline();
  return c;
}

export function buildAllPropSprites() {
  return [
    { key: 'torch_lit_0', canvas: makeTorch(0), w: 13, h: 19 },
    { key: 'torch_lit_1', canvas: makeTorch(1), w: 13, h: 19 },
    { key: 'torch_unlit', canvas: makeTorch(-1), w: 13, h: 19 },
    { key: 'brazier_0', canvas: makeBrazier(0), w: 22, h: 22 },
    { key: 'brazier_1', canvas: makeBrazier(1), w: 22, h: 22 },
    { key: 'urn', canvas: makeUrn(), w: 13, h: 15 },
    { key: 'crate', canvas: makeCrate(), w: 15, h: 15 },
    { key: 'barrel', canvas: makeBarrel(), w: 14, h: 17 },
    { key: 'merchant', canvas: makeMerchant(), w: 18, h: 22 },
    { key: 'shrine', canvas: makeShrine(), w: 22, h: 26 },
  ];
}
