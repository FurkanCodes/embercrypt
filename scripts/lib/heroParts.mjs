import { PAL, PixelCanvas } from './pixelCanvas.mjs';

function makeFoot(bootCol, cuffCol) {
  const c = new PixelCanvas(16, 14);
  c.ellipse(8, 9, 4.5, 2.5, bootCol);
  c.rect(5, 3, 6, 6, bootCol);
  c.rect(5, 3, 6, 2, cuffCol);
  c.applyBevelShading();
  c.applyOutline();
  return c;
}

function makeCape(colorMain, colorShade, trimCol, tatter = false) {
  const c = new PixelCanvas(38, 44);
  for (let y = 5; y < 39; y++) {
    const t = (y - 5) / 34;
    const halfW = 7 + t * 8;
    for (let x = Math.round(19 - halfW); x <= Math.round(19 + halfW); x++) {
      if (tatter && y > 32 && (x + y) % 5 === 0) continue;
      const ridge = Math.sin((x - 19) * 0.55) > 0.2;
      c.px(x, y, ridge ? colorMain : colorShade);
    }
  }
  c.rect(8, 34, 22, 3, trimCol);
  c.rect(12, 4, 14, 3, trimCol);
  c.applyBevelShading();
  c.applyOutline();
  return c;
}

function bakeCinderMage() {
  const head = new PixelCanvas(34, 34);
  // Pointed tall hood + stone shoulder clasp
  head.ellipse(17, 18, 10, 10, PAL.CLOAK);
  for (let y = 3; y < 14; y++) {
    const hw = Math.max(1, ((y - 2) / 12) * 8);
    head.rect(17 - hw, y, hw * 2, 1, y < 7 ? PAL.CLOAK_HI : PAL.CLOAK);
  }
  head.rect(9, 13, 16, 12, PAL.DEEP);
  // Glowing golden eyes inside hood shadow
  head.rect(12, 17, 3, 3, PAL.EMBER_BRIGHT);
  head.rect(19, 17, 3, 3, PAL.EMBER_BRIGHT);
  head.px(13, 18, PAL.WHITE);
  head.px(20, 18, PAL.WHITE);
  // Arcane brow trim
  head.line(8, 12, 26, 12, PAL.GOLD, 2);
  head.px(17, 11, PAL.EMBER_BRIGHT);
  head.applyBevelShading();
  head.applyOutline();

  const torso = new PixelCanvas(34, 36);
  // Robed mantle + crimson sash + rune core
  torso.ellipse(17, 15, 10, 11, PAL.CLOAK);
  torso.rect(8, 16, 18, 14, PAL.CLOAK_SHADE);
  torso.rect(12, 8, 10, 21, PAL.CLOAK_HI);
  // Shoulder mantle clasps
  torso.ellipse(8, 9, 4, 3, PAL.GOLD_DARK);
  torso.ellipse(26, 9, 4, 3, PAL.GOLD_DARK);
  torso.px(8, 8, PAL.EMBER_BRIGHT);
  torso.px(26, 8, PAL.EMBER_BRIGHT);
  // Crimson belt + ember rune buckle
  torso.rect(8, 17, 18, 4, PAL.CRIMSON_DARK);
  torso.rect(14, 16, 6, 6, PAL.GOLD);
  torso.rect(16, 18, 2, 2, PAL.EMBER_BRIGHT);
  // Hem trim
  torso.rect(9, 28, 16, 2, PAL.EMBER);
  torso.applyBevelShading();
  torso.applyOutline();

  const weapon = new PixelCanvas(46, 22);
  // Ornate Ember Wand held horizontally toward +X
  weapon.rect(4, 9, 28, 4, PAL.WOOD);
  weapon.rect(4, 11, 28, 2, PAL.WOOD_DARK);
  weapon.rect(10, 8, 3, 6, PAL.GOLD_DARK);
  weapon.rect(24, 8, 4, 6, PAL.GOLD);
  // Brass claw setting holding blazing ember gem
  weapon.line(31, 6, 37, 8, PAL.GOLD, 2);
  weapon.line(31, 15, 37, 13, PAL.GOLD, 2);
  weapon.ellipse(38, 11, 4.5, 4.5, PAL.EMBER);
  weapon.ellipse(38, 11, 2.5, 2.5, PAL.EMBER_BRIGHT);
  weapon.px(38, 10, PAL.WHITE);
  weapon.applyBevelShading();
  weapon.applyOutline();

  return {
    id: 'wand',
    scale: 0.44,
    parts: {
      cape: { canvas: makeCape(PAL.CLOAK, PAL.CLOAK_SHADE, PAL.EMBER, true), ox: 0, oy: 9, oz: -0.6 },
      footL: { canvas: makeFoot(PAL.IRON_DARK, PAL.CRIMSON_DARK), ox: -3.2, oy: 2.3, oz: 0.12 },
      footR: { canvas: makeFoot(PAL.IRON_DARK, PAL.CRIMSON_DARK), ox: 3.2, oy: 2.3, oz: 0.22 },
      torso: { canvas: torso, ox: 0, oy: 9.2, oz: 0 },
      head: { canvas: head, ox: 0, oy: 17.5, oz: 0.3 },
      weapon: { canvas: weapon, ox: 5.5, oy: 9.2, oz: 0.72 },
    },
  };
}

function bakeAshMarauder() {
  const head = new PixelCanvas(34, 34);
  // Wide-brim witchhunter hat + glowing crimson visor eyes + crimson scarf
  head.ellipse(17, 14, 13, 3.5, PAL.CLOAK_SHADE);
  head.rect(10, 4, 14, 10, PAL.CLOAK);
  head.rect(10, 11, 14, 3, PAL.CRIMSON);
  head.rect(11, 16, 12, 9, PAL.DEEP);
  head.rect(12, 18, 3, 2, PAL.EMBER_BRIGHT);
  head.rect(19, 18, 3, 2, PAL.EMBER_BRIGHT);
  head.rect(10, 22, 14, 5, PAL.CRIMSON_DARK);
  head.rect(13, 23, 8, 3, PAL.CRIMSON);
  head.applyBevelShading();
  head.applyOutline();

  const torso = new PixelCanvas(34, 36);
  // Leather brigandine + brass bandolier + crimson duster
  torso.rect(8, 7, 18, 22, PAL.WOOD_DARK);
  torso.rect(10, 8, 14, 14, PAL.WOOD);
  // Diagonal bandolier with brass shells
  for (let i = 0; i < 6; i++) {
    torso.rect(10 + i * 2, 9 + i * 2, 3, 3, PAL.GOLD);
    torso.px(11 + i * 2, 10 + i * 2, PAL.EMBER_BRIGHT);
  }
  torso.ellipse(7, 10, 4, 3, PAL.IRON_DARK);
  torso.ellipse(27, 10, 4, 3, PAL.IRON_DARK);
  torso.rect(9, 19, 16, 3, PAL.IRON_DARK);
  torso.rect(15, 19, 4, 3, PAL.GOLD);
  torso.applyBevelShading();
  torso.applyOutline();

  const weapon = new PixelCanvas(48, 22);
  // Twin-barrel Ash Scattergun with wooden stock and heated muzzle
  weapon.rect(3, 11, 11, 5, PAL.WOOD);
  weapon.rect(13, 8, 24, 3, PAL.IRON_HI);
  weapon.rect(13, 11, 24, 3, PAL.IRON_DARK);
  weapon.rect(20, 7, 3, 8, PAL.GOLD_DARK);
  weapon.rect(35, 8, 5, 6, PAL.EMBER_DARK);
  weapon.px(38, 10, PAL.EMBER_BRIGHT);
  weapon.px(38, 12, PAL.EMBER_BRIGHT);
  weapon.applyBevelShading();
  weapon.applyOutline();

  return {
    id: 'scattergun',
    scale: 0.44,
    parts: {
      cape: { canvas: makeCape(PAL.CRIMSON_DARK, PAL.WOOD_DARK, PAL.GOLD_DARK, true), ox: 0, oy: 9, oz: -0.6 },
      footL: { canvas: makeFoot(PAL.WOOD_DARK, PAL.IRON), ox: -3.2, oy: 2.3, oz: 0.12 },
      footR: { canvas: makeFoot(PAL.WOOD_DARK, PAL.IRON), ox: 3.2, oy: 2.3, oz: 0.22 },
      torso: { canvas: torso, ox: 0, oy: 9.2, oz: 0 },
      head: { canvas: head, ox: 0, oy: 17.6, oz: 0.3 },
      weapon: { canvas: weapon, ox: 5.5, oy: 9.0, oz: 0.72 },
    },
  };
}

function bakeSolarianKnight() {
  const head = new PixelCanvas(34, 36);
  // Flowing crimson crest plume + crested steel greathelm + golden visor
  head.ellipse(17, 5, 4, 4, PAL.CRIMSON);
  head.rect(14, 5, 5, 6, PAL.CRIMSON_DARK);
  head.ellipse(17, 17, 9, 10, PAL.IRON);
  head.rect(13, 10, 8, 15, PAL.IRON_HI);
  // Cross visor slit glowing cyan/gold
  head.rect(11, 16, 12, 3, PAL.DEEP);
  head.rect(16, 13, 2, 10, PAL.GOLD);
  head.rect(12, 17, 3, 2, PAL.CYAN);
  head.rect(19, 17, 3, 2, PAL.CYAN);
  head.applyBevelShading();
  head.applyOutline();

  const torso = new PixelCanvas(36, 36);
  // Forged iron cuirass, gilded pauldrons & solar crest
  torso.rect(8, 7, 20, 22, PAL.IRON_DARK);
  torso.rect(10, 8, 16, 14, PAL.IRON);
  torso.rect(13, 9, 10, 10, PAL.IRON_HI);
  // Pauldrons
  torso.ellipse(7, 10, 5, 4, PAL.GOLD);
  torso.ellipse(29, 10, 5, 4, PAL.GOLD);
  // Solar chest sigil
  torso.ellipse(18, 14, 3.5, 3.5, PAL.EMBER_BRIGHT);
  torso.px(18, 14, PAL.WHITE);
  // Tasset skirt
  torso.rect(10, 21, 16, 7, PAL.BONE_SHADE);
  torso.rect(16, 21, 4, 7, PAL.GOLD);
  torso.applyBevelShading();
  torso.applyOutline();

  const weapon = new PixelCanvas(56, 20);
  // Sun-Lance with gilded crossguard and gleaming spearpoint
  weapon.rect(4, 9, 28, 3, PAL.WOOD);
  weapon.rect(29, 5, 4, 11, PAL.GOLD);
  weapon.rect(32, 8, 16, 5, PAL.IRON_HI);
  weapon.rect(44, 9, 8, 3, PAL.EMBER_BRIGHT);
  weapon.px(52, 10, PAL.WHITE);
  weapon.applyBevelShading();
  weapon.applyOutline();

  return {
    id: 'lance',
    scale: 0.45,
    parts: {
      cape: { canvas: makeCape(PAL.BONE_SHADE, PAL.STONE_DARK, PAL.GOLD, false), ox: 0, oy: 9.2, oz: -0.6 },
      footL: { canvas: makeFoot(PAL.IRON, PAL.GOLD), ox: -3.5, oy: 2.3, oz: 0.12 },
      footR: { canvas: makeFoot(PAL.IRON, PAL.GOLD), ox: 3.5, oy: 2.3, oz: 0.22 },
      torso: { canvas: torso, ox: 0, oy: 9.5, oz: 0 },
      head: { canvas: head, ox: 0, oy: 18.2, oz: 0.3 },
      weapon: { canvas: weapon, ox: 6.2, oy: 9.5, oz: 0.72 },
    },
  };
}

export function buildAllHeroRigs() {
  return [bakeCinderMage(), bakeAshMarauder(), bakeSolarianKnight()];
}
