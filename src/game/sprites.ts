import { createFlatNormalTile, generateNormalMap } from './normalMap';
import { BIOMES, BiomePalette, PALETTE } from './palette';
import { drawPixelText, measurePixelText } from './pixelFont';
import { drawSkillRelics } from './skills/relics';
import { BiomeId, WeaponId } from './types';
import type { DroppedId } from './materials';

export interface SpritePair {
  normal: HTMLCanvasElement;
  flipped: HTMLCanvasElement;
  flash: HTMLCanvasElement;
  flashFlipped: HTMLCanvasElement;
  w: number;
  h: number;
}

type ColorLegend = Record<string, string>;

const BASE_LEGEND: ColorLegend = {
  '.': '',
  '#': PALETTE.OUTLINE,
  'W': PALETTE.WHITE,
  'B': PALETTE.BONE,
  'b': PALETTE.BONE_SHADE,
  'C': PALETTE.CLOAK,
  'c': PALETTE.CLOAK_SHADE,
  'E': PALETTE.EMBER,
  'e': PALETTE.EMBER_DARK,
  'Y': PALETTE.EMBER_BRIGHT,
  'R': PALETTE.CRIMSON,
  'r': PALETTE.CRIMSON_DARK,
  'G': PALETTE.SLIME,
  'g': PALETTE.SLIME_DARK,
  'I': PALETTE.IRON,
  'i': PALETTE.IRON_DARK,
  'O': PALETTE.WOOD,
  'o': PALETTE.WOOD_DARK,
  'A': PALETTE.GOLD,
  'a': PALETTE.GOLD_DARK,
  'X': PALETTE.CYAN,
  'x': PALETTE.CYAN_DARK,
  'V': PALETTE.VIOLET,
  'v': PALETTE.VIOLET_DARK,
  'S': PALETTE.STONE_LIGHT,
  's': PALETTE.STONE_MID,
  'd': PALETTE.STONE_DARK,
  'M': '#2c7852',
  'm': '#194734',
};

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function bakeMatrix(rows: string[], extraLegend?: ColorLegend): HTMLCanvasElement {
  const h = rows.length;
  const w = rows[0]?.length ?? 1;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (!ch || ch === '.') continue;
      const color = extraLegend?.[ch] ?? BASE_LEGEND[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

function flipCanvasX(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext('2d')!;
  ctx.translate(src.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(src, 0, 0);
  return c;
}

function makeFlashCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = PALETTE.WHITE;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

function buildPair(rows: string[], extraLegend?: ColorLegend): SpritePair {
  const normal = bakeMatrix(rows, extraLegend);
  const flipped = flipCanvasX(normal);
  const flash = makeFlashCanvas(normal);
  const flashFlipped = flipCanvasX(flash);
  return { normal, flipped, flash, flashFlipped, w: normal.width, h: normal.height };
}

/** Upscale an 18x19 hero SpritePair to crisp 2x (36x38) with bevel shading and per-frame offset. */
function buildHero2xPair(src: SpritePair, yBobPx = 0, footShiftPx = 0): SpritePair {
  const w = src.w * 2;
  const h = src.h * 2;
  const normal = makeCanvas(w, h);
  const ctx = normal.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Draw upper body (top 72%) with subtle vertical breath bob
  const upperSrcH = Math.floor(src.h * 0.72);
  ctx.drawImage(src.normal, 0, 0, src.w, upperSrcH, 0, yBobPx, w, upperSrcH * 2);
  // Draw lower robes/boots with slight horizontal stride shift
  const lowerSrcH = src.h - upperSrcH;
  ctx.drawImage(
    src.normal,
    0,
    upperSrcH,
    src.w,
    lowerSrcH,
    footShiftPx,
    upperSrcH * 2 + Math.round(yBobPx * 0.5),
    w,
    lowerSrcH * 2
  );

  // Add subtle 1px top-left specular bevel inside non-outline opaque pixels
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const isSolid = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 20;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = (y * w + x) * 4;
      if (d[idx + 3] < 200) continue;
      // Only lighten bright interior pixels whose pixel above is darker outline
      const aboveIdx = ((y - 1) * w + x) * 4;
      const lum = d[idx] + d[idx + 1] + d[idx + 2];
      const aboveLum = d[aboveIdx] + d[aboveIdx + 1] + d[aboveIdx + 2];
      if (lum > 140 && isSolid(x, y - 1) && aboveLum < 100 && (x + y) % 2 === 0) {
        d[idx] = Math.min(255, d[idx] + 22);
        d[idx + 1] = Math.min(255, d[idx + 1] + 20);
        d[idx + 2] = Math.min(255, d[idx + 2] + 24);
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  const flipped = flipCanvasX(normal);
  const flash = makeFlashCanvas(normal);
  const flashFlipped = flipCanvasX(flash);
  return { normal, flipped, flash, flashFlipped, w, h };
}

function buildCalmFloorTile(variant: number, biome: BiomePalette): HTMLCanvasElement {
  const c = makeCanvas(32, 32);
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = variant % 2 === 0 ? biome.slabA : biome.slabB;
  ctx.fillRect(0, 0, 32, 32);

  // Subtle carved stone grain
  ctx.fillStyle = biome.slabHighlight;
  ctx.globalAlpha = 0.28;
  for (let i = 0; i < 6; i++) {
    const gx = (i * 11 + variant * 7) % 28 + 2;
    const gy = (i * 17 + variant * 5) % 26 + 2;
    ctx.fillRect(gx, gy, 2, 1);
  }
  ctx.globalAlpha = 1;

  // Chiseled 2px mortar seams + chamfered top/left highlights
  ctx.fillStyle = biome.mortar;
  ctx.fillRect(0, 30, 32, 2);
  ctx.fillRect(30, 0, 2, 32);

  ctx.fillStyle = biome.slabHighlight;
  ctx.fillRect(2, 1, 27, 1);
  ctx.fillRect(1, 2, 1, 27);
  ctx.fillStyle = biome.slabCrack;
  ctx.fillRect(2, 29, 27, 1);

  if (variant === 2) {
    // Split twin-ashlar stone seam
    ctx.fillStyle = biome.mortar;
    ctx.fillRect(15, 2, 2, 28);
    ctx.fillStyle = biome.slabHighlight;
    ctx.fillRect(17, 2, 1, 26);
  } else if (variant === 3) {
    // Detailed diagonal flagstone fracture
    ctx.fillStyle = biome.slabCrack;
    ctx.fillRect(6, 7, 4, 2);
    ctx.fillRect(10, 9, 3, 2);
    ctx.fillRect(13, 11, 2, 3);
    ctx.fillRect(15, 14, 4, 2);
    ctx.fillRect(19, 16, 3, 2);
    ctx.fillStyle = biome.slabHighlight;
    ctx.fillRect(7, 6, 3, 1);
    ctx.fillRect(16, 13, 3, 1);
  } else if (variant === 4) {
    // Weathered pits and micro-pebbles
    ctx.fillStyle = biome.slabHighlight;
    ctx.fillRect(7, 20, 2, 2);
    ctx.fillRect(22, 9, 2, 2);
    ctx.fillStyle = biome.slabCrack;
    ctx.fillRect(8, 22, 2, 1);
    ctx.fillRect(19, 22, 5, 2);
  } else if (variant === 5) {
    // Carved arcane floor sigil
    ctx.fillStyle = biome.runeAccent;
    ctx.fillRect(11, 9, 10, 2);
    ctx.fillRect(15, 11, 2, 10);
    ctx.fillRect(11, 21, 10, 2);
    ctx.fillRect(9, 14, 2, 4);
    ctx.fillRect(21, 14, 2, 4);
  }

  return c;
}

function buildWallTile(isPillar: boolean, biome: BiomePalette): HTMLCanvasElement {
  const c = makeCanvas(32, 32);
  const ctx = c.getContext('2d')!;

  // Upper horizontal parapet cap (top 18px of 32px)
  ctx.fillStyle = biome.wallTop;
  ctx.fillRect(0, 0, 32, 18);
  ctx.fillStyle = biome.wallHilite;
  ctx.fillRect(0, 0, 32, 2);
  ctx.fillStyle = biome.wallTrim;
  ctx.fillRect(2, 4, 28, 10);
  ctx.fillStyle = biome.wallHilite;
  ctx.fillRect(3, 4, 26, 2);
  ctx.fillStyle = biome.mortar;
  ctx.fillRect(0, 16, 32, 2);

  // Lower south-facing masonry block courses
  ctx.fillStyle = biome.wallFace;
  ctx.fillRect(0, 18, 32, 14);
  ctx.fillStyle = PALETTE.OUTLINE;
  ctx.fillRect(0, 30, 32, 2);

  // Beveled stone brick joints
  ctx.fillStyle = biome.mortar;
  ctx.fillRect(0, 24, 32, 2);
  ctx.fillRect(14, 18, 2, 6);
  ctx.fillRect(6, 26, 2, 4);
  ctx.fillRect(24, 26, 2, 4);
  ctx.fillStyle = biome.wallHilite;
  ctx.fillRect(1, 19, 12, 1);
  ctx.fillRect(17, 19, 14, 1);
  ctx.fillRect(9, 26, 14, 1);

  if (isPillar) {
    ctx.fillStyle = biome.wallHilite;
    ctx.fillRect(0, 0, 2, 29);
    ctx.fillStyle = PALETTE.OUTLINE;
    ctx.fillRect(30, 0, 2, 32);
    // Ornamental inlaid brazier-gem trim on pillar face
    ctx.fillStyle = biome.pillarAccent;
    ctx.fillRect(11, 8, 10, 4);
    ctx.fillStyle = biome.accentGlow;
    ctx.fillRect(13, 9, 6, 2);
    ctx.fillStyle = biome.pillarAccent;
    ctx.fillRect(13, 21, 6, 3);
  }
  return c;
}

function buildBridgeTile(biome: BiomePalette): HTMLCanvasElement {
  const c = makeCanvas(32, 32);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = biome.wallTrim;
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = biome.slabB;
  ctx.fillRect(2, 2, 28, 28);
  // Crisp stone & ironwork bridge planks
  ctx.fillStyle = biome.mortar;
  ctx.fillRect(0, 14, 32, 2);
  ctx.fillRect(14, 0, 2, 16);
  ctx.fillRect(22, 16, 2, 16);
  ctx.fillStyle = biome.wallHilite;
  ctx.fillRect(0, 0, 32, 2);
  ctx.fillRect(0, 30, 32, 2);
  ctx.fillRect(2, 16, 18, 1);
  // 4 corner brass/gold rivets
  ctx.fillStyle = PALETTE.GOLD_DARK;
  ctx.fillRect(4, 4, 3, 3);
  ctx.fillRect(25, 4, 3, 3);
  ctx.fillRect(4, 25, 3, 3);
  ctx.fillRect(25, 25, 3, 3);
  ctx.fillStyle = PALETTE.GOLD;
  ctx.fillRect(4, 4, 2, 2);
  ctx.fillRect(25, 4, 2, 2);
  ctx.fillRect(4, 25, 2, 2);
  ctx.fillRect(25, 25, 2, 2);
  return c;
}

function buildChasmEdgeTile(biome: BiomePalette): HTMLCanvasElement {
  const c = makeCanvas(32, 32);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#05040a';
  ctx.fillRect(0, 0, 32, 32);
  // Stratified upper crumbling cliff face
  ctx.fillStyle = biome.wallFace;
  ctx.fillRect(0, 0, 32, 14);
  ctx.fillStyle = biome.mortar;
  ctx.fillRect(0, 12, 32, 3);
  ctx.fillRect(10, 0, 2, 12);
  ctx.fillRect(24, 3, 2, 9);
  ctx.fillStyle = biome.wallHilite;
  ctx.fillRect(2, 1, 7, 1);
  ctx.fillRect(14, 1, 9, 1);
  ctx.fillStyle = '#090710';
  ctx.fillRect(0, 15, 32, 5);
  return c;
}

function buildHeroPortrait(weaponId: WeaponId): HTMLCanvasElement {
  const c = makeCanvas(32, 32);
  const ctx = c.getContext('2d')!;

  // Rich dark portrait backdrop
  ctx.fillStyle = '#120e1e';
  ctx.fillRect(0, 0, 32, 32);

  if (weaponId === 'wand') {
    // Cinder Mage — indigo hood, golden ember eyes, warm collar glow
    ctx.fillStyle = '#24172b';
    ctx.fillRect(0, 18, 32, 14);
    const art = bakeMatrix([
      '..........##########..........',
      '........##CCCCCCCCCC##........',
      '.......#CCCCCCCCCCCCCC#.......',
      '......#CCCCSSSSSSSSCCCC#......',
      '.....#CCCC#cccccccc#CCCC#.....',
      '.....#CCC#cccccccccc#CCC#.....',
      '....#CCCC#cc######cc#CCCC#....',
      '....#CCC#c##YYYYYY##c#CCC#....',
      '....#CCC#c#YYWWWWYY#c#CCC#....',
      '....#CCC#c#EEWWWWEE#c#CCC#....',
      '....#CCC#cc########cc#CCC#....',
      '....#CCC#cccccccccccc#CCC#....',
      '.....#CCc#cccccccccc#cCC#.....',
      '.....#CCc############cCC#.....',
      '....##CCeEEEEEEEEEEEEeCC##....',
      '...#CCCEEEYYYYAAAYYYYEEECC#...',
      '..#CCCCEEeeCCCCCCCCeeEECCCC#..',
      '.#CCCCCCeeCCCCCCCCCCeeCCCCCC#.',
      '.#CCCCCC#CCCCCCCCCCCC#CCCCCC#.',
    ]);
    ctx.drawImage(art, 1, 6);
  } else if (weaponId === 'scattergun') {
    // Ash Marauder — wide-brimmed hat, brass goggles, crimson coat
    ctx.fillStyle = '#241219';
    ctx.fillRect(0, 18, 32, 14);
    const art = bakeMatrix([
      '.........############.........',
      '........#OOOOOOOOOOOO#........',
      '.......#OOOOOOAAOOOOOO#.......',
      '....####OOOOOOooOOOOOO####....',
      '..##OOOOOOOOOOOOOOOOOOOOOO##..',
      '..##########################..',
      '......#cc#IIIIIIIIII#cc#......',
      '.....#cc#IAAYY##YYAAI#cc#.....',
      '.....#cc#IAAWW##WWAAI#cc#.....',
      '.....#cc##IIIIIIIIII##cc#.....',
      '......#cc#iiRRRRRRii#cc#......',
      '......#ccc#rrrrrrrr#ccc#......',
      '.....##ccc##########ccc##.....',
      '...##RRRRR#AAAAAAAA#RRRRR##...',
      '..#RRRRRRr#AAaaaaAA#rRRRRRR#..',
      '.#RRRRRRr#RRRRRRRRRR#rRRRRRR#.',
      '.#rrrrrr#RRRRRAAARRRR#rrrrrr#.',
    ]);
    ctx.drawImage(art, 1, 7);
  } else {
    // Solarian Knight — plumed gold-and-steel helm, cyan visor slit
    ctx.fillStyle = '#0f1e29';
    ctx.fillRect(0, 18, 32, 14);
    const art = bakeMatrix([
      '............######............',
      '..........##XXXXXX##..........',
      '.........#XXWWWWWWXX#.........',
      '........##XxxXXXXxxX##........',
      '.......#AA##########AA#.......',
      '......#AAIIIIIIIIIIIIAA#......',
      '.....#AIIIIIIIIIIIIIIIIA#.....',
      '.....#IIIII########IIIII#.....',
      '.....#IIII#XXXXXXXX#IIII#.....',
      '.....#IIII#XWWWWWWX#IIII#.....',
      '.....#IIII##########IIII#.....',
      '.....#IIii#IIIIIIII#iiII#.....',
      '......#iii#AAIIIIAA#iii#......',
      '....##IIII##########IIII##....',
      '..##IIIII#CCCCCCCCCC#IIIII##..',
      '.#IIIAAII#CCXXXXXXCC#IIAAIII#.',
      '.#iiiAAii#CCCCCCCCCC#iiAAiii#.',
    ]);
    ctx.drawImage(art, 1, 7);
  }

  // Subtle gold inner border highlight
  ctx.fillStyle = 'rgba(255, 209, 102, 0.25)';
  ctx.fillRect(0, 0, 32, 1);
  ctx.fillRect(0, 0, 1, 32);
  ctx.fillStyle = 'rgba(9, 7, 16, 0.75)';
  ctx.fillRect(0, 31, 32, 1);
  ctx.fillRect(31, 0, 1, 32);

  return c;
}

function buildTitleLogo(): HTMLCanvasElement {
  const title = 'EMBERCRYPT';
  const scale = 2;
  const textW = measurePixelText(title, scale);
  const w = textW + 24;
  const h = 30;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d')!;

  // Small pixel crown flame above the title
  const crown = bakeMatrix([
    '.....YY.....',
    '...YEEEEY...',
    '..YEEWWEEY..',
    '.#EEEWWEEE#.',
    '..#AAYYAA#..',
    '...######...',
  ]);
  ctx.drawImage(crown, Math.round((w - crown.width) / 2), 1);

  // Carved obsidian bevel behind lettering
  drawPixelText(ctx, title, Math.round(w / 2) + 2, 13, PALETTE.OUTLINE, {
    align: 'center',
    scale,
    shadowColor: null,
  });
  drawPixelText(ctx, title, Math.round(w / 2), 12, PALETTE.EMBER_DARK, {
    align: 'center',
    scale,
    shadowColor: PALETTE.OUTLINE,
  });
  drawPixelText(ctx, title, Math.round(w / 2), 11, PALETTE.BONE, {
    align: 'center',
    scale,
    shadowColor: null,
  });

  // Top gold highlight strip on letters using source-atop
  const mask = makeCanvas(w, h);
  const mctx = mask.getContext('2d')!;
  drawPixelText(mctx, title, Math.round(w / 2), 11, PALETTE.EMBER_BRIGHT, {
    align: 'center',
    scale,
    shadowColor: null,
  });
  mctx.globalCompositeOperation = 'source-in';
  mctx.fillStyle = PALETTE.EMBER_BRIGHT;
  mctx.fillRect(0, 11, w, 4);
  ctx.drawImage(mask, 0, 0);

  // Ornamental gold divider line underneath
  ctx.fillStyle = PALETTE.OUTLINE;
  ctx.fillRect(10, 27, w - 20, 3);
  ctx.fillStyle = PALETTE.EMBER_DARK;
  ctx.fillRect(12, 27, w - 24, 1);
  ctx.fillStyle = PALETTE.EMBER_BRIGHT;
  ctx.fillRect(Math.round(w / 2) - 18, 27, 36, 1);

  return c;
}

export interface HeroSpriteSet {
  idle: [SpritePair, SpritePair];
  run: [SpritePair, SpritePair];
  idleFrames: [SpritePair, SpritePair, SpritePair, SpritePair];
  runFrames: [SpritePair, SpritePair, SpritePair, SpritePair];
}

export interface SpriteBank {
  heroes: Record<WeaponId, HeroSpriteSet>;
  heroPortraits: Record<WeaponId, HTMLCanvasElement>;
  titleLogo: HTMLCanvasElement;
  playerIdle: [SpritePair, SpritePair];
  playerRun: [SpritePair, SpritePair];
  slime: [SpritePair, SpritePair];
  miniSlime: [SpritePair, SpritePair];
  skeleton: [SpritePair, SpritePair];
  imp: [SpritePair, SpritePair];
  brute: [SpritePair, SpritePair];
  shade: [SpritePair, SpritePair];
  bossWarden: [SpritePair, SpritePair];
  bossShade: [SpritePair, SpritePair];
  bossSeraph: [SpritePair, SpritePair];
  urn: HTMLCanvasElement;
  crate: HTMLCanvasElement;
  barrel: HTMLCanvasElement;
  torchLit: [HTMLCanvasElement, HTMLCanvasElement];
  torchUnlit: HTMLCanvasElement;
  brazier: [HTMLCanvasElement, HTMLCanvasElement];
  shrineAltar: HTMLCanvasElement;
  bonePile: HTMLCanvasElement;
  wallChain: HTMLCanvasElement;
  spikeIdle: HTMLCanvasElement;
  spikeWarn: HTMLCanvasElement;
  spikeActive: HTMLCanvasElement;
  ventIdle: HTMLCanvasElement;
  ventWarn: HTMLCanvasElement;
  ventActive: HTMLCanvasElement;
  heartFull: HTMLCanvasElement;
  heartHalf: HTMLCanvasElement;
  heartEmpty: HTMLCanvasElement;
  coin: HTMLCanvasElement;
  emberShard: HTMLCanvasElement;
  /** Forge materials lying on the floor. */
  materialDrops: Record<DroppedId, HTMLCanvasElement>;
  xpGem: HTMLCanvasElement;
  biomeFloorTiles: Record<BiomeId, HTMLCanvasElement[]>;
  biomeWallTile: Record<BiomeId, HTMLCanvasElement>;
  biomePillarTile: Record<BiomeId, HTMLCanvasElement>;
  biomeBridgeTile: Record<BiomeId, HTMLCanvasElement>;
  biomeChasmEdgeTile: Record<BiomeId, HTMLCanvasElement>;
  biomeFloorNormals: Record<BiomeId, HTMLCanvasElement[]>;
  biomeWallNormal: Record<BiomeId, HTMLCanvasElement>;
  biomePillarNormal: Record<BiomeId, HTMLCanvasElement>;
  biomeBridgeNormal: Record<BiomeId, HTMLCanvasElement>;
  biomeChasmNormal: Record<BiomeId, HTMLCanvasElement>;
  flatNormal: HTMLCanvasElement;
  heldWeapons: Record<WeaponId, HTMLCanvasElement>;
  weaponIcons: Record<WeaponId, HTMLCanvasElement>;
  relicIcons: Record<string, HTMLCanvasElement>;
  /** Gear, by item id. */
  itemIcons: Record<string, HTMLCanvasElement>;
}

let cachedBank: SpriteBank | null = null;

export function getSprites(): SpriteBank {
  if (cachedBank) return cachedBank;

  // --- HERO 1: Cinder Mage (18x20) — tall hooded indigo robe, golden eyes, ember sash ---
  const mageIdle0 = buildPair([
    '.......####.......',
    '......#CCCC#......',
    '.....#CCSSCC#.....',
    '....#CCCCCCCC#....',
    '...#CCCWWWWCCC#...',
    '...#CC#YYYY#CC#...',
    '...#CC#EEEE#CC#...',
    '...#cc######cc#...',
    '....#CCCCCCCC#....',
    '...#CCCEeeECCC#...',
    '..#CCCeAAAAeCCC#..',
    '..#CCcCCCCCCcCC#..',
    '..#CCc#CCCC#cCC#..',
    '...#cc#CCCC#cc#...',
    '...#cc#EEEE#cc#...',
    '....##CCCCCC##....',
    '.....#cc##cc#.....',
    '.....#ii..ii#.....',
    '.....###..###.....',
  ]);
  const mageIdle1 = buildPair([
    '..................',
    '.......####.......',
    '......#CCCC#......',
    '.....#CCSSCC#.....',
    '....#CCCCCCCC#....',
    '...#CCCWWWWCCC#...',
    '...#CC#YYYY#CC#...',
    '...#CC#EEEE#CC#...',
    '...#cc######cc#...',
    '....#CCCCCCCC#....',
    '...#CCCEeeECCC#...',
    '..#CCCeAAAAeCCC#..',
    '..#CCcCCCCCCcCC#..',
    '...#cc#CCCC#cc#...',
    '...#cc#EEEE#cc#...',
    '....##CCCCCC##....',
    '.....#cc##cc#.....',
    '.....#ii..ii#.....',
    '.....###..###.....',
  ]);
  const mageRun0 = buildPair([
    '.......####.......',
    '......#CCCC#......',
    '.....#CCSSCC#.....',
    '....#CCCCCCCC#....',
    '...#CCCWWWWCCC#...',
    '...#CC#YYYY#CC#...',
    '...#CC#EEEE#CC#...',
    '...#cc######cc#...',
    '....#CCCCCCCC#....',
    '...#CCCEeeECCC#...',
    '..#CCCeAAAAeCCC#..',
    '..#CCcCCCCCCcCC#..',
    '...#ccCCCCCCcc#...',
    '....#cc#..#cc#....',
    '...#cc#....#cc#...',
    '...#ii#....#ii#...',
    '...###......###...',
    '..................',
    '..................',
  ]);
  const mageRun1 = buildPair([
    '..................',
    '.......####.......',
    '......#CCCC#......',
    '.....#CCSSCC#.....',
    '....#CCCCCCCC#....',
    '...#CCCWWWWCCC#...',
    '...#CC#YYYY#CC#...',
    '...#CC#EEEE#CC#...',
    '...#cc######cc#...',
    '....#CCCCCCCC#....',
    '...#CCCEeeECCC#...',
    '..#CCCeAAAAeCCC#..',
    '...#ccCCCCCCcc#...',
    '....#cc#..#cc#....',
    '.....#cc##cc#.....',
    '.....#ii..ii#.....',
    '.....###..###.....',
    '..................',
    '..................',
  ]);

  // --- HERO 2: Ash Marauder (18x20) — broad-brimmed hat, brass goggles, crimson trenchcoat ---
  const marauderIdle0 = buildPair([
    '.....########.....',
    '....#OOOOOOOO#....',
    '..##OOOOAAOOOO##..',
    '.#OOOOOOOOOOOOOO#.',
    '..##############..',
    '....#IIIIIIII#....',
    '....#IYY##YYI#....',
    '....#Icc##ccI#....',
    '...##IIIIIIII##...',
    '..#RRRRAAAAARRRR#.',
    '.#RRRRRaaAAaaRRRR#',
    '.#RRrRRRRRRRRRrRR#',
    '.#RRr#RRAAAA#RrRR#',
    '..#r##RRRRRR##r#..',
    '....#rrrrrrrr#....',
    '....#cc#..#cc#....',
    '....#OO#..#OO#....',
    '....###....###....',
    '..................',
  ]);
  const marauderIdle1 = buildPair([
    '..................',
    '.....########.....',
    '....#OOOOOOOO#....',
    '..##OOOOAAOOOO##..',
    '.#OOOOOOOOOOOOOO#.',
    '..##############..',
    '....#IIIIIIII#....',
    '....#IYY##YYI#....',
    '....#Icc##ccI#....',
    '...##IIIIIIII##...',
    '..#RRRRAAAAARRRR#.',
    '.#RRRRRaaAAaaRRRR#',
    '.#RRr#RRAAAA#RrRR#',
    '..#r##RRRRRR##r#..',
    '....#rrrrrrrr#....',
    '....#cc#..#cc#....',
    '....#OO#..#OO#....',
    '....###....###....',
    '..................',
  ]);
  const marauderRun0 = buildPair([
    '.....########.....',
    '....#OOOOOOOO#....',
    '..##OOOOAAOOOO##..',
    '.#OOOOOOOOOOOOOO#.',
    '..##############..',
    '....#IIIIIIII#....',
    '....#IYY##YYI#....',
    '....#Icc##ccI#....',
    '...##IIIIIIII##...',
    '..#RRRRAAAAARRRR#.',
    '.#RRRRRaaAAaaRRRR#',
    '..#r##RRRRRR##r#..',
    '....#rrrrrrrr#....',
    '...#cc#....#cc#...',
    '..#OO#......#OO#..',
    '..###........###..',
    '..................',
    '..................',
    '..................',
  ]);
  const marauderRun1 = buildPair([
    '..................',
    '.....########.....',
    '....#OOOOOOOO#....',
    '..##OOOOAAOOOO##..',
    '.#OOOOOOOOOOOOOO#.',
    '..##############..',
    '....#IIIIIIII#....',
    '....#IYY##YYI#....',
    '....#Icc##ccI#....',
    '...##IIIIIIII##...',
    '..#RRRRAAAAARRRR#.',
    '.#RRRRRaaAAaaRRRR#',
    '..#r##RRRRRR##r#..',
    '....#rrrrrrrr#....',
    '....#cc#..#cc#....',
    '.....#OO##OO#.....',
    '.....###..###.....',
    '..................',
    '..................',
  ]);

  // --- HERO 3: Solarian Knight (18x20) — plumed helm, cyan visor, gold/steel pauldrons ---
  const knightIdle0 = buildPair([
    '.......####.......',
    '......#XXXX#......',
    '.....#XXWWXX#.....',
    '....#AA####AA#....',
    '...#IIIIIIIIII#...',
    '...#III####III#...',
    '...#II#XXXX#II#...',
    '...#II######II#...',
    '..#AAIIIIIIIIAA#..',
    '.#IIIAAXXXXAAIII#.',
    '.#II#IIIIIIII#II#.',
    '.#ii#IIAAAAII#ii#.',
    '..##.#iiiiii#.##..',
    '....#IIIIIIII#....',
    '....#ii#..#ii#....',
    '....#AA#..#AA#....',
    '....#II#..#II#....',
    '....###....###....',
    '..................',
  ]);
  const knightIdle1 = buildPair([
    '..................',
    '.......####.......',
    '......#XXXX#......',
    '.....#XXWWXX#.....',
    '....#AA####AA#....',
    '...#IIIIIIIIII#...',
    '...#III####III#...',
    '...#II#XXXX#II#...',
    '...#II######II#...',
    '..#AAIIIIIIIIAA#..',
    '.#IIIAAXXXXAAIII#.',
    '.#II#IIIIIIII#II#.',
    '..##.#iiiiii#.##..',
    '....#IIIIIIII#....',
    '....#ii#..#ii#....',
    '....#AA#..#AA#....',
    '....#II#..#II#....',
    '....###....###....',
    '..................',
  ]);
  const knightRun0 = buildPair([
    '.......####.......',
    '......#XXXX#......',
    '.....#XXWWXX#.....',
    '....#AA####AA#....',
    '...#IIIIIIIIII#...',
    '...#III####III#...',
    '...#II#XXXX#II#...',
    '...#II######II#...',
    '..#AAIIIIIIIIAA#..',
    '.#IIIAAXXXXAAIII#.',
    '..##.#iiiiii#.##..',
    '....#IIIIIIII#....',
    '...#ii#....#ii#...',
    '..#AA#......#AA#..',
    '..###........###..',
    '..................',
    '..................',
    '..................',
    '..................',
  ]);
  const knightRun1 = buildPair([
    '..................',
    '.......####.......',
    '......#XXXX#......',
    '.....#XXWWXX#.....',
    '....#AA####AA#....',
    '...#IIIIIIIIII#...',
    '...#III####III#...',
    '...#II#XXXX#II#...',
    '...#II######II#...',
    '..#AAIIIIIIIIAA#..',
    '.#IIIAAXXXXAAIII#.',
    '..##.#iiiiii#.##..',
    '....#IIIIIIII#....',
    '....#ii#..#ii#....',
    '.....#AA##AA#.....',
    '.....###..###.....',
    '..................',
    '..................',
    '..................',
  ]);

  const slime0 = buildPair([
    '..............',
    '....######....',
    '...#GGGGGG#...',
    '..#GGWWWWGG#..',
    '..#GGGGGGGG#..',
    '.#GG#WGG#WGG#.',
    '.#GG#gGG#gGG#.',
    '.#GGGGGGGGGG#.',
    '.#GggggggggG#.',
    '.#gggggggggg#.',
    '..##########..',
    '..............',
  ]);

  const slime1 = buildPair([
    '..............',
    '..............',
    '....######....',
    '..##GGGGGG##..',
    '.#GGWWGGGGGG#.',
    '.#GG#WGG#WGG#.',
    '.#GG#gGG#gGG#.',
    '#GGGGGGGGGGGG#',
    '#GggggggggggG#',
    '#gggggggggggg#',
    '.############.',
    '..............',
  ]);

  const miniSlime0 = buildPair([
    '..######..',
    '.#GGWWGG#.',
    '.#GGGGGG#.',
    '#G#WGG#WG#',
    '#GGGGGGGG#',
    '#GggggggG#',
    '.########.',
  ]);

  const miniSlime1 = buildPair([
    '..........',
    '..######..',
    '.#GGWWGG#.',
    '#G#WGG#WG#',
    '#GGGGGGGG#',
    '#gggggggg#',
    '.########.',
  ]);

  const skeleton0 = buildPair([
    '.....######.....',
    '....#BBBBBB#....',
    '...#BBWWWWBB#...',
    '...#B#R##R#B#...',
    '...#BB#bb#BB#...',
    '....#BbBBbB#....',
    '.....######.....',
    '....#b#BB#b#....',
    '..#B#B#bb#B#B#..',
    '.#B.#B#BB#B.#B#.',
    '.##..#bbbb#..##.',
    '.....#B..B#.....',
    '.....#b..b#.....',
    '.....#B..B#.....',
    '....##....##....',
  ]);

  const skeleton1 = buildPair([
    '................',
    '.....######.....',
    '....#BBBBBB#....',
    '...#BBWWWWBB#...',
    '...#B#R##R#B#...',
    '...#BB#bb#BB#...',
    '....#BbBBbB#....',
    '.....######.....',
    '..#B#B#bb#B#B#..',
    '..#B.#B##B.#B#..',
    '.....#bbbb#.....',
    '....#B....B#....',
    '....#b....b#....',
    '....##....##....',
    '................',
  ]);

  const imp0 = buildPair([
    '..##........##..',
    '.#AA#......#AA#.',
    '...#R######R#...',
    '#r#RRRRRRRRRR#r#',
    '#r#RR#Y##Y#RR#r#',
    '.##RRRRRRRRRR##.',
    '..#RRrEEEErRR#..',
    '...#rRRRRRRr#...',
    '...#R#rrrr#R#...',
    '....#r....r#....',
    '....##....##....',
    '................',
  ]);

  const imp1 = buildPair([
    '.###........###.',
    '#rAA#......#AAr#',
    '#r##R######R##r#',
    '.##RRRRRRRRRR##.',
    '..#RR#Y##Y#RR#..',
    '..#RRRRRRRRRR#..',
    '..#RRrEEEErRR#..',
    '...#rRRRRRRr#...',
    '...#R#rrrr#R#...',
    '...#r......r#...',
    '...##......##...',
    '................',
  ]);

  const brute0 = buildPair([
    '...############...',
    '..#AA########AA#..',
    '..#IIIIIIIIIIII#..',
    '.#III########III#.',
    '.#III#RRRRRR#III#.',
    '.#III#EEEEEE#III#.',
    '.#iii########iii#.',
    '#IIIIIIIeeIIIIIII#',
    '#II#IIIeYYeIII#II#',
    '#II#IIIIIIIIII#II#',
    '#II#iiiiiiiiii#II#',
    '.##.#III##III#.##.',
    '....#III..III#....',
    '....#iii..iii#....',
    '...#III#..#III#...',
    '...####....####...',
  ]);

  const brute1 = buildPair([
    '..................',
    '...############...',
    '..#AA########AA#..',
    '..#IIIIIIIIIIII#..',
    '.#III########III#.',
    '.#III#RRRRRR#III#.',
    '.#III#EEEEEE#III#.',
    '.#iii########iii#.',
    '#IIIIIIIeeIIIIIII#',
    '#II#IIIeYYeIII#II#',
    '#II#IIIIIIIIII#II#',
    '.#i#iiiiiiiiii#i#.',
    '...#III#..#III#...',
    '...#iii#..#iii#...',
    '..#III#....#III#..',
    '..####......####..',
  ]);

  const shade0 = buildPair([
    '.....######.....',
    '....#vvvvvv#....',
    '...#vVVVVVVv#...',
    '..#vVV####VVv#..',
    '.#vVV#X##X#VVv#.',
    '.#vVV#W##W#VVv#.',
    '.#vVVVVVVVVVVv#.',
    '..#vVVVvvVVVv#..',
    '..#vVV#vv#VVv#..',
    '...#v#....#v#...',
    '..#v#......#v#..',
    '..##........##..',
  ]);

  const shade1 = buildPair([
    '................',
    '.....######.....',
    '....#vvvvvv#....',
    '...#vVVVVVVv#...',
    '..#vVV####VVv#..',
    '.#vVV#X##X#VVv#.',
    '.#vVV#W##W#VVv#.',
    '.#vVVVVVVVVVVv#.',
    '..#vVVVvvVVVv#..',
    '...#v#vvvv#v#...',
    '...#v#....#v#...',
    '...##......##...',
  ]);

  // Bosses (26x24)
  const warden0 = buildPair([
    '..###................###..',
    '.#AAA#..............#AAA#.',
    '.#AaaA#...######...#AaaA#.',
    '..#AAa###RRRRRRRR###aAA#..',
    '...#IIIIIIIIIIIIIIIIII#...',
    '..#IIIIII########IIIIII#..',
    '..#IIIII#RYYYYYYR#IIIII#..',
    '..#IIIII#REEEEEER#IIIII#..',
    '..#iiiii##########iiiii#..',
    '.#IIIIIIIIIeeeeeeeeIIIII#.',
    '#IIII#IIIeYYYYYYYYeIII#II#',
    '#IIII#IIeYYEEEEEEYYeII#II#',
    '#IIII#IIeYEEWWWWEEYeII#II#',
    '#IIII#IIIeEEEEEEEEeIII#II#',
    '#iiii#IIIIeeeeeeeeIIII#ii#',
    '.###.#IIIIIIIIIIIIIIII#.#.',
    '.....#IIIIII#rr#IIIIII#...',
    '.....#iiiiii#..#iiiiii#...',
    '....#IIIIII#....#IIIIII#..',
    '....#iiiiii#....#iiiiii#..',
    '...#IIIIII#......#IIIIII#.',
    '...#######........#######.',
  ]);

  const warden1 = buildPair([
    '..........................',
    '..###................###..',
    '.#AAA#..............#AAA#.',
    '.#AaaA#...######...#AaaA#.',
    '..#AAa###RRRRRRRR###aAA#..',
    '...#IIIIIIIIIIIIIIIIII#...',
    '..#IIIIII########IIIIII#..',
    '..#IIIII#RYYYYYYR#IIIII#..',
    '..#IIIII#REEEEEER#IIIII#..',
    '..#iiiii##########iiiii#..',
    '.#IIIIIIIIIeeeeeeeeIIIII#.',
    '#IIII#IIIeYYYYYYYYeIII#II#',
    '#IIII#IIeYYEEEEEEYYeII#II#',
    '#IIII#IIeYEEWWWWEEYeII#II#',
    '#IIII#IIIeEEEEEEEEeIII#II#',
    '.#iii#IIIIeeeeeeeeIIII#ii#',
    '..##.#IIIIIIIIIIIIIIII#.#.',
    '.....#IIIIII#rr#IIIIII#...',
    '....#IIIIII#....#IIIIII#..',
    '....#iiiiii#....#iiiiii#..',
    '....#######......#######..',
    '..........................',
  ]);

  const bossShade0 = buildPair([
    '.....##............##.....',
    '....#XX#..........#XX#....',
    '...#VvvV#...##...#VvvV#...',
    '...#VVVV##VVVVVV##VVVV#...',
    '..#vVVVVVVVVVVVVVVVVVVv#..',
    '.#vVVVV############VVVVv#.',
    '.#vVVV#XX########XX#VVVv#.',
    '.#vVVV#XW#vvvvvv#WX#VVVv#.',
    '.#vVVVV############VVVVv#.',
    '..#vVVVVvvXXXXXXvvVVVVv#..',
    '.#vVVVVVvXXWWWWXXvVVVVVv#.',
    '#vVV#VVVvXWWVVWWXvVVV#VVv#',
    '#vV.#VVVvvXXXXXXvvVVV#.Vv#',
    '.##.#vVVVVVvvvvVVVVVv#.##.',
    '....#vVVVV#vvvv#VVVVv#....',
    '...#vVVVv#..##..#vVVVv#...',
    '...#vVVv#........#vVVv#...',
    '..#vVVv#..........#vVVv#..',
    '..#vvv#............#vvv#..',
    '...###..............###...',
    '..........................',
    '..........................',
  ]);

  const bossShade1 = buildPair([
    '..........................',
    '.....##............##.....',
    '....#XX#..........#XX#....',
    '...#VvvV#...##...#VvvV#...',
    '...#VVVV##VVVVVV##VVVV#...',
    '..#vVVVVVVVVVVVVVVVVVVv#..',
    '.#vVVVV############VVVVv#.',
    '.#vVVV#XX########XX#VVVv#.',
    '.#vVVV#XW#vvvvvv#WX#VVVv#.',
    '.#vVVVV############VVVVv#.',
    '..#vVVVVvvXXXXXXvvVVVVv#..',
    '.#vVVVVVvXXWWWWXXvVVVVVv#.',
    '#vVV#VVVvXWWVVWWXvVVV#VVv#',
    '.##.#VVVvvXXXXXXvvVVV#.##.',
    '....#vVVVVVvvvvVVVVVv#....',
    '....#vVVVV#vvvv#VVVVv#....',
    '...#vVVVv#..##..#vVVVv#...',
    '...#vVVv#........#vVVv#...',
    '...#vvv#..........#vvv#...',
    '...####............####...',
    '..........................',
    '..........................',
  ]);

  const seraph0 = buildPair([
    '.##....................##.',
    '#YY#.......####.......#YY#',
    '#EYY#.....#AAAA#.....#YYE#',
    '.#EEY#...#AAWWAA#...#YEE#.',
    '.#rEEY###AARRRRAA###YEEr#.',
    '..#rEE#AAAR#YY#RAAA#EEr#..',
    '..#rEE#AAAR#WW#RAAA#EEr#..',
    '...##.#AAA######AAA#.##...',
    '.#YY#.#EEEEEYYEEEEE#.#YY#.',
    '#EYYY##EEEYYWWYYEEE##YYYE#',
    '#rEEY#EEYWWWWWWWWYEE#YEEr#',
    '.#rEE#EEYYWWWWWWYYEE#EEr#.',
    '..##.#rEEEEEYYEEEEEer#.##.',
    '.....#rRIIIIIIIIIIrR#.....',
    '......#rR#EEEEEE#Rr#......',
    '......#rr#eeYYee#rr#......',
    '.......#r###ee###r#.......',
    '.......#R#......#R#.......',
    '........##......##........',
    '..........................',
    '..........................',
    '..........................',
  ]);

  const seraph1 = buildPair([
    '..........................',
    '.##....................##.',
    '#YY#.......####.......#YY#',
    '#EYY#.....#AAAA#.....#YYE#',
    '.#EEY#...#AAWWAA#...#YEE#.',
    '.#rEEY###AARRRRAA###YEEr#.',
    '..#rEE#AAAR#YY#RAAA#EEr#..',
    '..#rEE#AAAR#WW#RAAA#EEr#..',
    '.#YY#.#AAA######AAA#.#YY#.',
    '#EYYY##EEEYYWWYYEEE##YYYE#',
    '#rEEY#EEYWWWWWWWWYEE#YEEr#',
    '.#rEE#EEYYWWWWWWYYEE#EEr#.',
    '..#rE#rEEEEEYYEEEEEer#Er#.',
    '...##.#rRIIIIIIIIrR#.##...',
    '......#rR#EEEEEE#Rr#......',
    '......#rr#eeYYee#rr#......',
    '.......#r###ee###r#.......',
    '.......#R#......#R#.......',
    '........##......##........',
    '..........................',
    '..........................',
    '..........................',
  ]);

  const urn = bakeMatrix([
    '..######..',
    '.#OOOOOO#.',
    '..#oooo#..',
    '.#OOAAOO#.',
    '#OOOOOOoo#',
    '#OOAAOOoo#',
    '#OooooooO#',
    '.#oooooo#.',
    '..######..',
  ]);

  const crate = bakeMatrix([
    '.##########.',
    '#OOOOOOOOOO#',
    '#OoOOOOOOoO#',
    '#OOoOOOOoOO#',
    '#OOOoOOoOOO#',
    '#OOOOooOOOO#',
    '#OOOoOOoOOO#',
    '#OOoOOOOoOO#',
    '#OoOOOOOOoO#',
    '#oooooooooo#',
    '.##########.',
  ]);

  // Explosive Ember Barrel (12x14)
  const barrel = bakeMatrix([
    '..########..',
    '.#OOOOOOOO#.',
    '.#iiiiiiii#.',
    '#OOoOOOOoOO#',
    '#OO#EEEE#OO#',
    '#OO#EYYE#OO#',
    '#iiiiiiiiii#',
    '#OO#EEEE#OO#',
    '#OOoOOOOoOO#',
    '#iiiiiiiiii#',
    '.#oooooooo#.',
    '..########..',
  ]);

  const torchLit0 = bakeMatrix([
    '...YY...',
    '..YEEY..',
    '..EYYE..',
    '.#eEEe#.',
    '..#II#..',
    '..#ii#..',
    '..#OO#..',
    '..#oo#..',
    '..#oo#..',
    '...##...',
  ]);

  const torchLit1 = bakeMatrix([
    '..Y..Y..',
    '..EYYE..',
    '.#YEEY#.',
    '..#EE#..',
    '..#II#..',
    '..#ii#..',
    '..#OO#..',
    '..#oo#..',
    '..#oo#..',
    '...##...',
  ]);

  const torchUnlit = bakeMatrix([
    '........',
    '........',
    '...##...',
    '..#ii#..',
    '..#II#..',
    '..#ii#..',
    '..#OO#..',
    '..#oo#..',
    '..#oo#..',
    '...##...',
  ]);

  const brazier0 = bakeMatrix([
    '........YYYY........',
    '......YYEEEEYY......',
    '.....YEEWWWWEEY.....',
    '....YEEWWYYWWEEY....',
    '....EEYYEEEEYYEE....',
    '...#eEEEEEEEEEEe#...',
    '..#IIIIIIIIIIIIII#..',
    '.#IIIeEEEEEEEEeIII#.',
    '.#III#eeeeeeee#III#.',
    '..###IIIIIIIIII###..',
    '....#SSSSSSSSSS#....',
    '....#SssAAAAssS#....',
    '.....#SSSSSSSS#.....',
    '.....#ssssssss#.....',
    '....#SSSSSSSSSS#....',
    '....#dddddddddd#....',
    '...##############...',
  ]);

  const brazier1 = bakeMatrix([
    '......Y..YY..Y......',
    '.....YYEEEEEEYY.....',
    '.....EEWWYYWWEE.....',
    '....YEEWWWWWWEEY....',
    '....eEYYEEEEYYEe....',
    '...#eEEEEEEEEEEe#...',
    '..#IIIIIIIIIIIIII#..',
    '.#IIIeEEEEEEEEeIII#.',
    '.#III#eeeeeeee#III#.',
    '..###IIIIIIIIII###..',
    '....#SSSSSSSSSS#....',
    '....#SssAAAAssS#....',
    '.....#SSSSSSSS#.....',
    '.....#ssssssss#.....',
    '....#SSSSSSSSSS#....',
    '....#dddddddddd#....',
    '...##############...',
  ]);

  const shrineAltar = bakeMatrix([
    '.....######.....',
    '....#XXXXXX#....',
    '...#XWWWWWWX#...',
    '...#XxxXXxxX#...',
    '..##SSSSSSSS##..',
    '.#SSSSSSSSSSSS#.',
    '.#SsXXssssXXsS#.',
    '.#SssXXXXXXssS#.',
    '.#SssssssssssS#.',
    '..#dddddddddd#..',
    '.#SSSSSSSSSSSS#.',
    '.#dddddddddddd#.',
    '..############..',
  ]);

  // Floor Hazard tiles (16x16)
  const spikeIdle = bakeMatrix([
    '.##############.',
    '#dddddddddddddd#',
    '#d#..#d..d#..#d#',
    '#d#dd#d##d#dd#d#',
    '#dddddddddddddd#',
    '#dddddddddddddd#',
    '#d#..#d..d#..#d#',
    '#d#dd#d##d#dd#d#',
    '#dddddddddddddd#',
    '#dddddddddddddd#',
    '#d#..#d..d#..#d#',
    '#d#dd#d##d#dd#d#',
    '#dddddddddddddd#',
    '.##############.',
  ]);
  const spikeWarn = bakeMatrix([
    '.##############.',
    '#ddEEddddddEEdd#',
    '#d#YY#d..d#YY#d#',
    '#d#EE#d##d#EE#d#',
    '#dddddddddddddd#',
    '#ddddddEEdddddd#',
    '#d#EE#dYY#dEE#d#',
    '#d#YY#dEE#dYY#d#',
    '#dddddddddddddd#',
    '#dddddddddddddd#',
    '#d#EE#dYY#dEE#d#',
    '#d#YY#dEE#dYY#d#',
    '#ddEEddddddEEdd#',
    '.##############.',
  ]);
  const spikeActive = bakeMatrix([
    '.##..######..##.',
    '#WW##ddWWdd##WW#',
    '#WI##d#WI#d##WI#',
    '#Ii##d#Ii#d##Ii#',
    '#dd##ddii##ddii#',
    '#ddddddddddWWdd#',
    '#d#WW#dWW#dWI#d#',
    '#d#WI#dWI#dIi#d#',
    '#d#Ii#dIi#dii#d#',
    '#dddddddddddddd#',
    '#d#WW#dddd#WW#d#',
    '#d#WI#dWW#dWI#d#',
    '#d#Ii#dIi#dIi#d#',
    '.##############.',
  ]);

  const ventIdle = bakeMatrix([
    '..############..',
    '.#dddddddddddd#.',
    '#dd##dddddd##dd#',
    '#d#ee#dddd#ee#d#',
    '#dd##dd##dd##dd#',
    '#ddddd#ee#ddddd#',
    '#ddddd#ee#ddddd#',
    '#dd##dd##dd##dd#',
    '#d#ee#dddd#ee#d#',
    '#dd##dddddd##dd#',
    '.#dddddddddddd#.',
    '..############..',
  ]);
  const ventWarn = bakeMatrix([
    '..############..',
    '.#ddddEEEEdddd#.',
    '#dd##EEYYEE##dd#',
    '#d#EE#YYYY#EE#d#',
    '#dd##EYYYYE##dd#',
    '#ddddEYWWYEdddd#',
    '#ddddEYWWYEdddd#',
    '#dd##EYYYYE##dd#',
    '#d#EE#YYYY#EE#d#',
    '#dd##EEYYEE##dd#',
    '.#ddddEEEEdddd#.',
    '..############..',
  ]);
  const ventActive = bakeMatrix([
    '...YYYYYYYYYY...',
    '..YYEEEEEEEEYY..',
    '.YYEEWWWWWWEEYY.',
    '.YEEWWWWWWWWEEY.',
    'YYEWWYYYYYYWWEYY',
    'YEWWYYEEEEYYWWEY',
    'YEWWYYEEEEYYWWEY',
    'YYEWWYYYYYYWWEYY',
    '.YEEWWWWWWWWEEY.',
    '.YYEEWWWWWWEEYY.',
    '..YYEEEEEEEEYY..',
    '...YYYYYYYYYY...',
  ]);

  const bonePile = bakeMatrix([
    '....####......',
    '...#BBBB#..##.',
    '..#Bb##bB##BB#',
    '..#BBBBBB#bb#.',
    '...#bbbb#.##..',
    '.###....###...',
    '#BBb#..#bBB#..',
    '.###....###...',
  ]);

  const wallChain = bakeMatrix([
    '.##.',
    '#II#',
    '#ii#',
    '.##.',
    '#II#',
    '#ii#',
    '.##.',
    '#II#',
    '.##.',
  ]);

  const heartFull = bakeMatrix([
    '.###..###.',
    '#RRR##RRR#',
    '#RWWRRRRR#',
    '#RWRRRRRr#',
    '#RRRRRRrr#',
    '.#RRRRrr#.',
    '..#RRrr#..',
    '...#rr#...',
    '....##....',
  ]);

  const heartHalf = bakeMatrix([
    '.###..###.',
    '#RRR##ddd#',
    '#RWWR#ddd#',
    '#RWRR#ddd#',
    '#RRRR#ddd#',
    '.#RRR#dd#.',
    '..#RR#d#..',
    '...#r##...',
    '....##....',
  ]);

  const heartEmpty = bakeMatrix([
    '.###..###.',
    '#ddd##ddd#',
    '#dddddddd#',
    '#dddddddd#',
    '#dddddddd#',
    '.#dddddd#.',
    '..#dddd#..',
    '...#dd#...',
    '....##....',
  ]);

  const coin = bakeMatrix([
    '..####..',
    '.#AAAA#.',
    '#AAWWAA#',
    '#AAaAAA#',
    '#AAaAAA#',
    '#AAAAAA#',
    '.#aaaa#.',
    '..####..',
  ]);

  const emberShard = bakeMatrix([
    '...##...',
    '..#YY#..',
    '.#YWWY#.',
    '#YYEEYY#',
    '#YEEEEY#',
    '.#EEeE#.',
    '..#ee#..',
    '...##...',
  ]);

  // A heap of dust, an ingot and a crystal, each dark to light.
  const materialDrops = {
    dust: bakeMatrix(['........', '...##...', '..#cb#..', '..#bb#..', '.#cbba#.', '#cbbbaa#', '#bbaaaa#', '.######.'], { a: '#8a3a12', b: '#ff9d4d', c: '#ffe0b0' }),
    iron: bakeMatrix(['........', '..#####.', '.#cccc#.', '#cccc#a#', '#bbbb#a#', '#bbbb#a#', '#bbbb##.', '#####...'], { a: '#4a5260', b: '#8b98ab', c: '#e6edf5' }),
    soul: bakeMatrix(['...##...', '..#cb#..', '.#ccba#.', '.#cbba#.', '.#cbba#.', '.#bbaa#.', '..#ba#..', '...##...'], { a: '#1e6f73', b: '#6fe3e1', c: '#e0ffff' }),
  };

  const xpGem = bakeMatrix([
    '...##...',
    '..#XX#..',
    '.#XWWX#.',
    '#XXxxXX#',
    '.#XxxX#.',
    '..#xx#..',
    '...##...',
  ]);

  const heldWeapons: Record<WeaponId, HTMLCanvasElement> = {
    wand: bakeMatrix([
      '.........##..',
      '........#YY#.',
      '########YWWY#',
      '#ooOOOOO#EEY#',
      '########YEE#.',
      '........#YY#.',
      '.........##..',
    ]),
    scattergun: bakeMatrix([
      '....########.',
      '.###IIIIIIII#',
      '#OOoIIIIIIii#',
      '#OOOO########',
      '.#####.......',
    ]),
    lance: bakeMatrix([
      '..........###..',
      '.#########XXX#.',
      '#ooOOAAAAXWWWX#',
      '.#########XXX#.',
      '..........###..',
    ]),
  };

  const weaponIcons: Record<WeaponId, HTMLCanvasElement> = {
    wand: bakeMatrix([
      '.......###',
      '......#YY#',
      '.....#YEY#',
      '....#OO##.',
      '...#OO#...',
      '..#Oo#....',
      '.#Oo#.....',
      '#oo#......',
      '###.......',
      '..........',
    ]),
    scattergun: bakeMatrix([
      '......####',
      '....##IIII',
      '..##IIiIII',
      '.#OOOO####',
      '#OOOOOO#..',
      '#OooOO#...',
      '.##.#o#...',
      '....##....',
      '..........',
      '..........',
    ]),
    lance: bakeMatrix([
      '........##',
      '.......#WX',
      '......#XX#',
      '.....#XX#.',
      '....#XX#..',
      '...#AA#...',
      '..#AA#....',
      '.#OO#.....',
      '#OO#......',
      '###.......',
    ]),
  };

  const itemIcons: Record<string, HTMLCanvasElement> = {
    smoulder_orb: bakeMatrix([
      '...####...',
      '..#EEEE#..',
      '.#EYYYEE#.',
      '#EYWWYYEE#',
      '#EYWYYEEe#',
      '#EEYYEEEe#',
      '.#EEEEee#.',
      '..#eeee#..',
      '...####...',
      '..........',
    ]),
    stormcaller: bakeMatrix([
      '.......###',
      '......#XX#',
      '..##.#XWX#',
      '.#X##OXX#.',
      '.##XOO##..',
      '..#OO#X#..',
      '.#Oo##.##.',
      '#Oo#......',
      '#o#.......',
      '.#........',
    ]),
    moth_lantern: bakeMatrix([
      '...####...',
      '..#a..a#..',
      '...####...',
      '..#AAAA#..',
      '.#YYWWYY#.',
      '.#YWWWWY#.',
      '.#YYWWYY#.',
      '..#AAAA#..',
      '..#aaaa#..',
      '...####...',
    ]),
    rattlebones: bakeMatrix([
      '.......###',
      '.....##BB#',
      '...##BBBB#',
      '.##BBbb##.',
      '#OOBB##...',
      '#OOO#B#...',
      '#Oo##b#...',
      '.##..#....',
      '..........',
      '..........',
    ]),
    keg_mortar: bakeMatrix([
      '......###.',
      '.....#iii#',
      '....#IIIi#',
      '...#IIII#.',
      '..#IIIi#..',
      '.#AIIi#...',
      '.#AAi#....',
      '#OO##OO#..',
      '#oo##oo#..',
      '.##..##...',
    ]),
    dragon_breath: bakeMatrix([
      '......#.#.',
      '..##.#Y#E#',
      '.#ii#YWYE#',
      '#IIIIEYYE#',
      '#IRIIEYE#.',
      '#IIIi#E#..',
      '.####.#...',
      '.#O#......',
      '.#o#......',
      '..#.......',
    ]),
    sunspear: bakeMatrix([
      '.......###',
      '......#YW#',
      '.....#YWY#',
      '.....#AY#.',
      '..##.#A#..',
      '.#A##O#...',
      '.#AAO#....',
      '..#OAA#...',
      '.#O##A#...',
      '#o#..#....',
    ]),
    halo_glaive: bakeMatrix([
      '..#####...',
      '.#XWWXX#..',
      '#XW###XX#.',
      '#W#...#X#.',
      '#X#.#A##X#',
      '#X##AO#.#.',
      '.#.#OA#...',
      '..#O##....',
      '.#o#......',
      '..#.......',
    ]),
    earthsplitter: bakeMatrix([
      '....##....',
      '...#YY#...',
      '...#AA#...',
      '...#II#...',
      '..#IIIi#..',
      '..#IIii#..',
      '...#Ii#...',
      '##..##..##',
      '#E##YY##E#',
      '.#eEEEEe#.',
    ]),
    cinder_mail: bakeMatrix([
      '.##....##.',
      '#ii#..#ii#',
      '#iII##IIi#',
      '.#IEIIEI#.',
      '.#IIEEIi#.',
      '.#IEYYEi#.',
      '.#IIEEii#.',
      '.#iIIiii#.',
      '..######..',
      '..........',
    ]),
    warden_plate: bakeMatrix([
      '.########.',
      '#XXXAAXXX#',
      '#XWXAAXXx#',
      '#XXXAAXxx#',
      '#AAAAAAAA#',
      '#XXXAAxxx#',
      '.#XXAAxx#.',
      '..#XAAx#..',
      '...#Ax#...',
      '....##....',
    ]),
    wayfarer_cloak: bakeMatrix([
      '....##....',
      '...#VV#...',
      '..#V##V#..',
      '..#VVVV#..',
      '.#VVAVVv#.',
      '.#VVVVvv#.',
      '#VVVVVvvv#',
      '#VVvVVvVv#',
      '#v#vv#v#v#',
      '.#.##.#.#.',
    ]),
    gravekeeper_coat: bakeMatrix([
      '.##....##.',
      '#MM#BB#MM#',
      '#MMMBBMMm#',
      '#MM#MA#mm#',
      '#M##MM##m#',
      '.#.#MA#.#.',
      '..#MMmm#..',
      '..#MMAm#..',
      '..#Mmmm#..',
      '...####...',
    ]),
    grave_bell: bakeMatrix([
      '....##....',
      '...#AA#...',
      '..#AWAa#..',
      '..#AWAa#..',
      '..#AAAa#..',
      '.#AAAAaa#.',
      '.#AAAAaa#.',
      '#aaaaaaaa#',
      '.###YY###.',
      '....##....',
    ]),
    coal_heart: bakeMatrix([
      '.###..###.',
      '#ddd##dEd#',
      '#dEddddEd#',
      '#ddEYdEdd#',
      '#dddEYEdd#',
      '.#dddYEd#.',
      '..#ddEd#..',
      '...#dd#...',
      '....##....',
      '..........',
    ]),
    cracked_hourglass: bakeMatrix([
      '##########',
      '#AAAAAAAA#',
      '.#X....X#.',
      '.#XYYYYX#.',
      '..#XYYX#..',
      '..#XYWX#..',
      '.#X.Y.WX#.',
      '.#XYYYYX#.',
      '#AAAAAAAA#',
      '##########',
    ]),
    lodestone: bakeMatrix([
      '.###..###.',
      '#WW#..#WW#',
      '#II#..#II#',
      '#RR#..#RR#',
      '#RR#..#Rr#',
      '#RR#..#Rr#',
      '#RRR##Rrr#',
      '.#RRRRrr#.',
      '..#rrrr#..',
      '...####...',
    ]),
  };

  const relicIcons: Record<string, HTMLCanvasElement> = {
    ...drawSkillRelics(),
    twin_volley: bakeMatrix([
      '....##....',
      '...#YY#...',
      '..#YEEY#..',
      '.#EE..EE#.',
      '#YY....YY#',
      '#EE....EE#',
      '.##....##.',
      '..#Y..Y#..',
      '..#E..E#..',
      '...#..#...',
    ]),
    ember_pierce: bakeMatrix([
      '........##',
      '.......#WY',
      '......#YE#',
      '....##YE#.',
      '...#YYE#..',
      '..#YE##...',
      '.#YE#.....',
      '#YE#......',
      '#e#.......',
      '##........',
    ]),
    bouncing_runes: bakeMatrix([
      '.########.',
      '#s#....#s#',
      '#.#.XX.#.#',
      '#.#X..X#.#',
      '#.#.X.X#.#',
      '#.#..X.#.#',
      '#.#.X..#.#',
      '#.#X...#.#',
      '#s#....#s#',
      '.########.',
    ]),
    rapid_cast: bakeMatrix([
      '....###...',
      '...#YYY#..',
      '..#YEE#...',
      '.#YYYYY#..',
      '...#YEE#..',
      '..#YY#....',
      '.#YE#.....',
      '.#E#......',
      '.##.......',
      '..........',
    ]),
    heavy_cinder: bakeMatrix([
      '..######..',
      '.#EEEEYY#.',
      '#EEYYYYYE#',
      '#EYWWWWYE#',
      '#EYYYYYEE#',
      '#EEeeeeEE#',
      '.#eeeeee#.',
      '..######..',
      '..........',
      '..........',
    ]),
    homing_wisps: bakeMatrix([
      '....##....',
      '...#XX#...',
      '..#XWWX#..',
      '..#XXXX#..',
      '...#xx#...',
      '.##....##.',
      '#XX#..#XX#',
      '.##....##.',
      '..........',
      '..........',
    ]),
    phantom_nova: bakeMatrix([
      '....##....',
      '..##XX##..',
      '.#X#YY#X#.',
      '#X#YWWY#X#',
      '#X#YEEY#X#',
      '.#X#EE#X#.',
      '..##XX##..',
      '....##....',
      '..........',
      '..........',
    ]),
    vampiric_sigil: bakeMatrix([
      '.###..###.',
      '#RRR##RRR#',
      '#RWRRRRWR#',
      '#RRRRRRRR#',
      '.#RRRRRR#.',
      '..#RRRR#..',
      '...#rr#...',
      '....##....',
      '..........',
      '..........',
    ]),
    swift_boots: bakeMatrix([
      '...####...',
      '..#XXXX#..',
      '..#X##X#..',
      '..#XXXX#..',
      '.#XXXXXX#.',
      '#XXXWWXXX#',
      '#xxxxxxxx#',
      '.########.',
      '..........',
      '..........',
    ]),
    vital_vessel: bakeMatrix([
      '...####...',
      '..#AAAA#..',
      '..#RRRR#..',
      '.#RRWWRR#.',
      '.#RRRRRR#.',
      '.#RRrrRR#.',
      '..#rrrr#..',
      '...####...',
      '..........',
      '..........',
    ]),
    chain_spark: bakeMatrix([
      '.....###..',
      '....#XX#..',
      '...#XWX#..',
      '..#XXXX#..',
      '.#XXXXX#..',
      '...#XX#...',
      '..#XWX#...',
      '.#XX#.....',
      '.##.......',
      '..........',
    ]),
    crit_focus: bakeMatrix([
      '....##....',
      '....#Y#...',
      '..##YY##..',
      '.#YWWWWY#.',
      '#YYWAAWYY#',
      '.#YWWWWY#.',
      '..##YY##..',
      '...#Y#....',
      '....##....',
      '..........',
    ]),
    sunfire_torch: bakeMatrix([
      '...#YY#...',
      '..#YEEY#..',
      '..#EYYE#..',
      '.#AAEEAA#.',
      '..#IIII#..',
      '..#iOOi#..',
      '...#OO#...',
      '...#oo#...',
      '...####...',
      '..........',
    ]),
    frost_vent: bakeMatrix([
      '....##....',
      '..##XX##..',
      '.#XWWWWX#.',
      '#XWXXXXWX#',
      '#XWXWWXWX#',
      '.#XWWWWX#.',
      '..##XX##..',
      '....##....',
      '..........',
      '..........',
    ]),
    furnace_heart: bakeMatrix([
      '..######..',
      '.#IIIIII#.',
      '#I#YYYY#I#',
      '#I#YEEY#I#',
      '#I#EEEE#I#',
      '#I#eeee#I#',
      '.#IIIIII#.',
      '..######..',
      '..........',
      '..........',
    ]),
    ember_siphon: bakeMatrix([
      '...####...',
      '..#AAAA#..',
      '.#AAYYAA#.',
      '.#AEEEEA#.',
      '..#eEEe#..',
      '...#ee#...',
      '..#AAAA#..',
      '..######..',
      '..........',
      '..........',
    ]),
    ash_veil: bakeMatrix([
      '..######..',
      '.#VVVVVV#.',
      '#VVWWWWVV#',
      '#V#XXXX#V#',
      '#VVVVVVVV#',
      '.#vVVVVv#.',
      '.#v#vv#v#.',
      '..#....#..',
      '..........',
      '..........',
    ]),
    cursed_flame: bakeMatrix([
      '...####...',
      '..#RRRR#..',
      '.#RRVVRR#.',
      '#RRVWWVRR#',
      '#RRVVVVRR#',
      '.#rRRRRr#.',
      '..#rrrr#..',
      '...####...',
      '..........',
      '..........',
    ]),
  };

  const biomeIds: BiomeId[] = ['crypt', 'catacombs', 'sanctum'];
  const biomeFloorTiles = {} as Record<BiomeId, HTMLCanvasElement[]>;
  const biomeWallTile = {} as Record<BiomeId, HTMLCanvasElement>;
  const biomePillarTile = {} as Record<BiomeId, HTMLCanvasElement>;
  const biomeBridgeTile = {} as Record<BiomeId, HTMLCanvasElement>;
  const biomeChasmEdgeTile = {} as Record<BiomeId, HTMLCanvasElement>;

  const biomeFloorNormals = {} as Record<BiomeId, HTMLCanvasElement[]>;
  const biomeWallNormal = {} as Record<BiomeId, HTMLCanvasElement>;
  const biomePillarNormal = {} as Record<BiomeId, HTMLCanvasElement>;
  const biomeBridgeNormal = {} as Record<BiomeId, HTMLCanvasElement>;
  const biomeChasmNormal = {} as Record<BiomeId, HTMLCanvasElement>;

  for (const id of biomeIds) {
    const bp = BIOMES[id];
    biomeFloorTiles[id] = [0, 1, 2, 3, 4, 5].map((v) => buildCalmFloorTile(v, bp));
    biomeWallTile[id] = buildWallTile(false, bp);
    biomePillarTile[id] = buildWallTile(true, bp);
    biomeBridgeTile[id] = buildBridgeTile(bp);
    biomeChasmEdgeTile[id] = buildChasmEdgeTile(bp);

    biomeFloorNormals[id] = biomeFloorTiles[id].map((tile) => generateNormalMap(tile, 'floor', 2.2));
    biomeWallNormal[id] = generateNormalMap(biomeWallTile[id], 'wall', 3.0);
    biomePillarNormal[id] = generateNormalMap(biomePillarTile[id], 'pillar', 3.2);
    biomeBridgeNormal[id] = generateNormalMap(biomeBridgeTile[id], 'bridge', 2.6);
    biomeChasmNormal[id] = generateNormalMap(biomeChasmEdgeTile[id], 'chasm', 2.5);
  }

  const makeHeroSet = (
    i0: SpritePair,
    i1: SpritePair,
    r0: SpritePair,
    r1: SpritePair
  ): HeroSpriteSet => {
    const idleFrames: [SpritePair, SpritePair, SpritePair, SpritePair] = [
      buildHero2xPair(i0, 0, 0),
      buildHero2xPair(i0, 1, 0),
      buildHero2xPair(i1, 0, 0),
      buildHero2xPair(i0, -1, 0),
    ];
    const runFrames: [SpritePair, SpritePair, SpritePair, SpritePair] = [
      buildHero2xPair(r0, -1, -2),
      buildHero2xPair(i0, 0, 0),
      buildHero2xPair(r1, -1, 2),
      buildHero2xPair(i1, 1, 0),
    ];
    return {
      idle: [idleFrames[0], idleFrames[2]],
      run: [runFrames[0], runFrames[2]],
      idleFrames,
      runFrames,
    };
  };

  const heroes: Record<WeaponId, HeroSpriteSet> = {
    wand: makeHeroSet(mageIdle0, mageIdle1, mageRun0, mageRun1),
    scattergun: makeHeroSet(marauderIdle0, marauderIdle1, marauderRun0, marauderRun1),
    lance: makeHeroSet(knightIdle0, knightIdle1, knightRun0, knightRun1),
  };

  const heroPortraits: Record<WeaponId, HTMLCanvasElement> = {
    wand: buildHeroPortrait('wand'),
    scattergun: buildHeroPortrait('scattergun'),
    lance: buildHeroPortrait('lance'),
  };

  cachedBank = {
    heroes,
    heroPortraits,
    titleLogo: buildTitleLogo(),
    playerIdle: heroes.wand.idle,
    playerRun: heroes.wand.run,
    slime: [slime0, slime1],
    miniSlime: [miniSlime0, miniSlime1],
    skeleton: [skeleton0, skeleton1],
    imp: [imp0, imp1],
    brute: [brute0, brute1],
    shade: [shade0, shade1],
    bossWarden: [warden0, warden1],
    bossShade: [bossShade0, bossShade1],
    bossSeraph: [seraph0, seraph1],
    urn,
    crate,
    barrel,
    torchLit: [torchLit0, torchLit1],
    torchUnlit,
    brazier: [brazier0, brazier1],
    shrineAltar,
    bonePile,
    wallChain,
    spikeIdle,
    spikeWarn,
    spikeActive,
    ventIdle,
    ventWarn,
    ventActive,
    heartFull,
    heartHalf,
    heartEmpty,
    coin,
    emberShard,
    materialDrops,
    xpGem,
    biomeFloorTiles,
    biomeWallTile,
    biomePillarTile,
    biomeBridgeTile,
    biomeChasmEdgeTile,
    biomeFloorNormals,
    biomeWallNormal,
    biomePillarNormal,
    biomeBridgeNormal,
    biomeChasmNormal,
    flatNormal: createFlatNormalTile(32, 32),
    heldWeapons,
    weaponIcons,
    relicIcons,
    itemIcons,
  };

  return cachedBank;
}
