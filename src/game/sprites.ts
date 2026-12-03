import { BIOMES, BiomePalette, PALETTE } from './palette';
import { BiomeId, WeaponId } from './types';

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

function buildCalmFloorTile(variant: number, biome: BiomePalette): HTMLCanvasElement {
  const c = makeCanvas(16, 16);
  const ctx = c.getContext('2d')!;

  // Base quiet flagstone tone
  ctx.fillStyle = variant % 2 === 0 ? biome.slabA : biome.slabB;
  ctx.fillRect(0, 0, 16, 16);

  // Subtle 16x16 slab perimeter mortar (quiet, never noisy checkerboard)
  ctx.fillStyle = biome.mortar;
  ctx.fillRect(0, 15, 16, 1);
  ctx.fillRect(15, 0, 1, 16);

  // Faint top-left catch-light edge on large flagstone slabs
  ctx.fillStyle = biome.slabHighlight;
  ctx.fillRect(1, 0, 13, 1);
  ctx.fillRect(0, 1, 1, 13);

  if (variant === 2) {
    // Soft internal slab seam
    ctx.fillStyle = biome.mortar;
    ctx.fillRect(8, 1, 1, 14);
    ctx.fillStyle = biome.slabHighlight;
    ctx.fillRect(9, 1, 1, 12);
  } else if (variant === 3) {
    // Hairline stone crack
    ctx.fillStyle = biome.slabCrack;
    ctx.fillRect(4, 4, 2, 1);
    ctx.fillRect(6, 5, 1, 2);
    ctx.fillRect(7, 7, 2, 1);
    ctx.fillRect(9, 8, 1, 1);
  } else if (variant === 4) {
    // Subtle mineral flecks
    ctx.fillStyle = biome.slabHighlight;
    ctx.fillRect(4, 10, 1, 1);
    ctx.fillRect(11, 5, 1, 1);
    ctx.fillStyle = biome.slabCrack;
    ctx.fillRect(10, 11, 2, 1);
  } else if (variant === 5) {
    // Quiet carved dungeon sigil
    ctx.fillStyle = biome.runeAccent;
    ctx.fillRect(6, 5, 4, 1);
    ctx.fillRect(7, 6, 2, 3);
    ctx.fillRect(6, 9, 4, 1);
  }

  return c;
}

function buildWallTile(isPillar: boolean, biome: BiomePalette): HTMLCanvasElement {
  const c = makeCanvas(16, 16);
  const ctx = c.getContext('2d')!;

  // 2.5D top cap (9px)
  ctx.fillStyle = biome.wallTop;
  ctx.fillRect(0, 0, 16, 9);
  ctx.fillStyle = biome.wallHilite;
  ctx.fillRect(0, 0, 16, 1);
  ctx.fillStyle = biome.wallTrim;
  ctx.fillRect(1, 2, 14, 5);
  ctx.fillStyle = biome.wallHilite;
  ctx.fillRect(2, 2, 12, 1);
  // Lip bevel separating top cap from vertical face
  ctx.fillStyle = biome.mortar;
  ctx.fillRect(0, 8, 16, 1);

  // Vertical front stone face (7px)
  ctx.fillStyle = biome.wallFace;
  ctx.fillRect(0, 9, 16, 7);
  ctx.fillStyle = PALETTE.OUTLINE;
  ctx.fillRect(0, 15, 16, 1);

  // Masonry joints
  ctx.fillStyle = biome.mortar;
  ctx.fillRect(0, 12, 16, 1);
  ctx.fillRect(7, 9, 1, 3);
  ctx.fillRect(3, 13, 1, 2);
  ctx.fillRect(12, 13, 1, 2);

  if (isPillar) {
    ctx.fillStyle = biome.wallHilite;
    ctx.fillRect(0, 0, 1, 14);
    ctx.fillStyle = PALETTE.OUTLINE;
    ctx.fillRect(15, 0, 1, 16);
    // Glowing rune inset on pillar cap
    ctx.fillStyle = biome.pillarAccent;
    ctx.fillRect(6, 4, 4, 2);
    ctx.fillStyle = biome.accentGlow;
    ctx.fillRect(7, 4, 2, 1);
  }
  return c;
}

export interface SpriteBank {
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
  torchLit: [HTMLCanvasElement, HTMLCanvasElement];
  torchUnlit: HTMLCanvasElement;
  brazier: [HTMLCanvasElement, HTMLCanvasElement];
  merchantNpc: HTMLCanvasElement;
  shrineAltar: HTMLCanvasElement;
  bonePile: HTMLCanvasElement;
  mossPatch: HTMLCanvasElement;
  mushroomCluster: HTMLCanvasElement;
  lavaCrack: HTMLCanvasElement;
  wallChain: HTMLCanvasElement;
  heartFull: HTMLCanvasElement;
  heartHalf: HTMLCanvasElement;
  heartEmpty: HTMLCanvasElement;
  coin: HTMLCanvasElement;
  xpGem: HTMLCanvasElement;
  biomeFloorTiles: Record<BiomeId, HTMLCanvasElement[]>;
  biomeWallTile: Record<BiomeId, HTMLCanvasElement>;
  biomePillarTile: Record<BiomeId, HTMLCanvasElement>;
  heldWeapons: Record<WeaponId, HTMLCanvasElement>;
  weaponIcons: Record<WeaponId, HTMLCanvasElement>;
  relicIcons: Record<string, HTMLCanvasElement>;
}

let cachedBank: SpriteBank | null = null;

export function getSprites(): SpriteBank {
  if (cachedBank) return cachedBank;

  const playerIdle0 = buildPair([
    '....######....',
    '...#CCCCCC#...',
    '..#CCWWWWCC#..',
    '..#C#YYYY#C#..',
    '..#C#EEEE#C#..',
    '..#c######c#..',
    '...#CCCCCC#...',
    '..#CCEeeECC#..',
    '..#CCeAAeCC#..',
    '..#CCcCCcCC#..',
    '...#cc##cc#...',
    '...#cc..cc#...',
    '...#ii..ii#...',
    '...###..###...',
  ]);

  const playerIdle1 = buildPair([
    '..............',
    '....######....',
    '...#CCCCCC#...',
    '..#CCWWWWCC#..',
    '..#C#YYYY#C#..',
    '..#C#EEEE#C#..',
    '..#c######c#..',
    '...#CCCCCC#...',
    '..#CCEeeECC#..',
    '..#CCeAAeCC#..',
    '..#CCcCCcCC#..',
    '...#cc##cc#...',
    '...#ii..ii#...',
    '...###..###...',
  ]);

  const playerRun0 = buildPair([
    '....######....',
    '...#CCCCCC#...',
    '..#CCWWWWCC#..',
    '..#C#YYYY#C#..',
    '..#C#EEEE#C#..',
    '..#c######c#..',
    '...#CCCCCC#...',
    '..#CCEeeECC#..',
    '..#CCeAAeCC#..',
    '...#CCcCCC#...',
    '..#cc#..#cc#..',
    '..#ii#...#ii#.',
    '..###.....###.',
    '..............',
  ]);

  const playerRun1 = buildPair([
    '..............',
    '....######....',
    '...#CCCCCC#...',
    '..#CCWWWWCC#..',
    '..#C#YYYY#C#..',
    '..#C#EEEE#C#..',
    '..#c######c#..',
    '...#CCCCCC#...',
    '..#CCEeeECC#..',
    '..#CCeAAeCC#..',
    '...#CCcCCC#...',
    '...#cc##cc#...',
    '....#ii#ii#...',
    '....###.###...',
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
    '....######....',
    '...#BBBBBB#...',
    '..#BBWWWWBB#..',
    '..#B#R##R#B#..',
    '..#BB#bb#BB#..',
    '...#BbBBbB#...',
    '....######....',
    '...#b#BB#b#...',
    '..#B#BbbB#B#..',
    '..#B.#BB#.B#..',
    '..##.#bb#.##..',
    '....#B..B#....',
    '....#b..b#....',
    '....#B..B#....',
    '....##..##....',
  ]);

  const skeleton1 = buildPair([
    '..............',
    '....######....',
    '...#BBBBBB#...',
    '..#BBWWWWBB#..',
    '..#B#R##R#B#..',
    '..#BB#bb#BB#..',
    '...#BbBBbB#...',
    '....######....',
    '..#B#BbbB#B#..',
    '..#B.#BB#.B#..',
    '...#.#bb#.#...',
    '...#B....B#...',
    '...#b....b#...',
    '...##....##...',
    '..............',
  ]);

  const imp0 = buildPair([
    '..##......##..',
    '.#AA#....#AA#.',
    '..#R######R#..',
    '#r#RRRRRRRR#r#',
    '#r#R#Y##Y#R#r#',
    '.##RRRRRRRR##.',
    '..#RrEEEErR#..',
    '...#rRRRRr#...',
    '...#R#rr#R#...',
    '....#r..r#....',
    '....##..##....',
    '..............',
  ]);

  const imp1 = buildPair([
    '.###......###.',
    '#rAA#....#AAr#',
    '#r#R######R#r#',
    '.##RRRRRRRR##.',
    '..#R#Y##Y#R#..',
    '..#RRRRRRRR#..',
    '..#RrEEEErR#..',
    '...#rRRRRr#...',
    '...#R#rr#R#...',
    '...#r....r#...',
    '...##....##...',
    '..............',
  ]);

  const brute0 = buildPair([
    '...##########...',
    '..#AA######AA#..',
    '..#IIIIIIIIII#..',
    '.#II########II#.',
    '.#II#RRRRRR#II#.',
    '.#II#EEEEEE#II#.',
    '.#ii########ii#.',
    '#IIIIIIeeIIIIII#',
    '#II#IIeYYeII#II#',
    '#II#IIIIIIII#II#',
    '#ii#iiiiiiii#ii#',
    '.##.#II##II#.##.',
    '....#II..II#....',
    '....#ii..ii#....',
    '...#II#..#II#...',
    '...###....###...',
  ]);

  const brute1 = buildPair([
    '................',
    '...##########...',
    '..#AA######AA#..',
    '..#IIIIIIIIII#..',
    '.#II########II#.',
    '.#II#RRRRRR#II#.',
    '.#II#EEEEEE#II#.',
    '.#ii########ii#.',
    '#IIIIIIeeIIIIII#',
    '#II#IIeYYeII#II#',
    '#II#IIIIIIII#II#',
    '.#i#iiiiiiii#i#.',
    '...#II#..#II#...',
    '...#ii#..#ii#...',
    '..#II#....#II#..',
    '..###......###..',
  ]);

  const shade0 = buildPair([
    '....######....',
    '...#vvvvvv#...',
    '..#vVVVVVVv#..',
    '.#vVV####VVv#.',
    '.#vV#X##X#Vv#.',
    '.#vV#W##W#Vv#.',
    '.#vVVVVVVVVv#.',
    '..#vVVvvVVv#..',
    '..#vV#vv#Vv#..',
    '...#v#..#v#...',
    '..#v#....#v#..',
    '..##......##..',
  ]);

  const shade1 = buildPair([
    '..............',
    '....######....',
    '...#vvvvvv#...',
    '..#vVVVVVVv#..',
    '.#vVV####VVv#.',
    '.#vV#X##X#Vv#.',
    '.#vV#W##W#Vv#.',
    '.#vVVVVVVVVv#.',
    '..#vVVvvVVv#..',
    '...#v#vv#v#...',
    '...#v#..#v#...',
    '...##....##...',
  ]);

  const warden0 = buildPair([
    '..###..............###..',
    '.#AAA#............#AAA#.',
    '.#AaaA#..######..#AaaA#.',
    '..#AAa##RRRRRRRR##aAA#..',
    '...#IIIIIIIIIIIIIIII#...',
    '..#IIIII########IIIII#..',
    '..#IIII#RYYYYYYR#IIII#..',
    '..#IIII#REEEEEER#IIII#..',
    '..#iiii##########iiii#..',
    '.#IIIIIIIIeeeeeeeeIIII#.',
    '#III#IIIeYYYYYYYYeIII#I#',
    '#III#IIeYYEEEEEEYYeII#I#',
    '#III#IIeYEEWWWWEEYeII#I#',
    '#III#IIIeEEEEEEEEeIII#I#',
    '#iii#IIIIeeeeeeeeIIII#i#',
    '.###.#IIIIIIIIIIIIII#.##',
    '.....#IIIII#rr#IIIII#...',
    '.....#iiiii#..#iiiii#...',
    '....#IIIII#....#IIIII#..',
    '....#iiiii#....#iiiii#..',
    '...#IIIII#......#IIIII#.',
    '...######........######.',
  ]);

  const warden1 = buildPair([
    '........................',
    '..###..............###..',
    '.#AAA#............#AAA#.',
    '.#AaaA#..######..#AaaA#.',
    '..#AAa##RRRRRRRR##aAA#..',
    '...#IIIIIIIIIIIIIIII#...',
    '..#IIIII########IIIII#..',
    '..#IIII#RYYYYYYR#IIII#..',
    '..#IIII#REEEEEER#IIII#..',
    '..#iiii##########iiii#..',
    '.#IIIIIIIIeeeeeeeeIIII#.',
    '#III#IIIeYYYYYYYYeIII#I#',
    '#III#IIeYYEEEEEEYYeII#I#',
    '#III#IIeYEEWWWWEEYeII#I#',
    '#III#IIIeEEEEEEEEeIII#I#',
    '.#ii#IIIIeeeeeeeeIIII#i#',
    '..##.#IIIIIIIIIIIIII#.#.',
    '.....#IIIII#rr#IIIII#...',
    '....#IIIII#....#IIIII#..',
    '....#iiiii#....#iiiii#..',
    '....######......######..',
    '........................',
  ]);

  const bossShade0 = buildPair([
    '.....##..........##.....',
    '....#XX#........#XX#....',
    '...#VvvV#..##..#VvvV#...',
    '...#VVVV##VVVV##VVVV#...',
    '..#vVVVVVVVVVVVVVVVVv#..',
    '.#vVVV############VVVv#.',
    '.#vVV#XX########XX#VVv#.',
    '.#vVV#XW#vvvvvv#WX#VVv#.',
    '.#vVVV############VVVv#.',
    '..#vVVVvvXXXXXXvvVVVv#..',
    '.#vVVVVvXXWWWWXXvVVVVv#.',
    '#vVV#VVvXWWVVWWXvVV#VVv#',
    '#vV.#VVvvXXXXXXvvVV#.Vv#',
    '.##.#vVVVVvvvvVVVVv#.##.',
    '....#vVVV#vvvv#VVVv#....',
    '...#vVVv#..##..#vVVv#...',
    '...#vVv#........#vVv#...',
    '..#vVv#..........#vVv#..',
    '..#vv#............#vv#..',
    '...##..............##...',
    '........................',
    '........................',
  ]);

  const bossShade1 = buildPair([
    '........................',
    '.....##..........##.....',
    '....#XX#........#XX#....',
    '...#VvvV#..##..#VvvV#...',
    '...#VVVV##VVVV##VVVV#...',
    '..#vVVVVVVVVVVVVVVVVv#..',
    '.#vVVV############VVVv#.',
    '.#vVV#XX########XX#VVv#.',
    '.#vVV#XW#vvvvvv#WX#VVv#.',
    '.#vVVV############VVVv#.',
    '..#vVVVvvXXXXXXvvVVVv#..',
    '.#vVVVVvXXWWWWXXvVVVVv#.',
    '#vVV#VVvXWWVVWWXvVV#VVv#',
    '.##.#VVvvXXXXXXvvVV#.##.',
    '....#vVVVVvvvvVVVVv#....',
    '....#vVVV#vvvv#VVVv#....',
    '...#vVVv#..##..#vVVv#...',
    '...#vVv#........#vVv#...',
    '...#vv#..........#vv#...',
    '...###............###...',
    '........................',
    '........................',
  ]);

  const seraph0 = buildPair([
    '.##..................##.',
    '#YY#......####......#YY#',
    '#EYY#....#AAAA#....#YYE#',
    '.#EEY#..#AAWWAA#..#YEE#.',
    '.#rEEY##AARRRRAA##YEEr#.',
    '..#rEE#AAR#YY#RAA#EEr#..',
    '..#rEE#AAR#WW#RAA#EEr#..',
    '...##.#AA######AA#.##...',
    '.#YY#.#EEEEYYEEEE#.#YY#.',
    '#EYYY##EEYYWWYYEE##YYYE#',
    '#rEEY#EEYWWWWWWYEE#YEEr#',
    '.#rEE#EEYYWWWWYYEE#EEr#.',
    '..##.#rEEEEYYEEEEr#.##..',
    '.....#rRIIIIIIIIrR#.....',
    '......#rR#EEEE#Rr#......',
    '......#rr#eYYe#rr#......',
    '.......#r##ee##r#.......',
    '.......#R#....#R#.......',
    '........##....##........',
    '........................',
    '........................',
    '........................',
  ]);

  const seraph1 = buildPair([
    '........................',
    '.##..................##.',
    '#YY#......####......#YY#',
    '#EYY#....#AAAA#....#YYE#',
    '.#EEY#..#AAWWAA#..#YEE#.',
    '.#rEEY##AARRRRAA##YEEr#.',
    '..#rEE#AAR#YY#RAA#EEr#..',
    '..#rEE#AAR#WW#RAA#EEr#..',
    '.#YY#.#AA######AA#.#YY#.',
    '#EYYY##EEEEYYEEEE##YYYE#',
    '#rEEY#EEYYWWWWYYEE#YEEr#',
    '.#rEE#EEYWWWWWWYEE#EEr#.',
    '..#rE#rEEEEYYEEEEr#Er#..',
    '...##.#rRIIIIIIrR#.##...',
    '......#rR#EEEE#Rr#......',
    '......#rr#eYYe#rr#......',
    '.......#r##ee##r#.......',
    '.......#R#....#R#.......',
    '........##....##........',
    '........................',
    '........................',
    '........................',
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

  // 20x20 Animated Stone Fire Brazier for Title Centerpiece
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

  const merchantNpc = bakeMatrix([
    '....######....',
    '...#VVVVVV#...',
    '..#VvvvvvvV#..',
    '..#V#AAAA#V#..',
    '..#v######v#..',
    '...#VVVVVV#...',
    '..#VVAAAAVV#..',
    '.#Y#VaAAaV#...',
    '#YY#VVVVVV#...',
    '.#E#VVvvVV#...',
    '..##.#vv#.#...',
    '.....#ii#.....',
    '.....####.....',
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

  // Biome floor storytelling decals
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

  const mossPatch = bakeMatrix([
    '..####....###..',
    '.#MMMM#..#MMM#.',
    '#MMmMMM##MMmMM#',
    '.#mMMMMMMMMm#..',
    '..#mmMMMMmm#...',
    '...########....',
  ]);

  const mushroomCluster = bakeMatrix([
    '..####........',
    '.#XXXX#..###..',
    '#XWWWWX##XXX#.',
    '.#xXXx#.#XWWX#',
    '..#BB#...#BB#.',
    '..#bb#...#bb#.',
  ]);

  const lavaCrack = bakeMatrix([
    '##............',
    '.#ee#.........',
    '..#EEe#.......',
    '...#EYEe##....',
    '....#eEYEEe#..',
    '......#eEEYe#.',
    '........#ee#..',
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

  const xpGem = bakeMatrix([
    '...##...',
    '..#XX#..',
    '.#XWWX#.',
    '#XXxxXX#',
    '.#XxxX#.',
    '..#xx#..',
    '...##...',
  ]);

  // Real rotating pixel-art held weapons (oriented pointing RIGHT along +X)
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

  const relicIcons: Record<string, HTMLCanvasElement> = {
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

  for (const id of biomeIds) {
    const bp = BIOMES[id];
    biomeFloorTiles[id] = [0, 1, 2, 3, 4, 5].map((v) => buildCalmFloorTile(v, bp));
    biomeWallTile[id] = buildWallTile(false, bp);
    biomePillarTile[id] = buildWallTile(true, bp);
  }

  cachedBank = {
    playerIdle: [playerIdle0, playerIdle1],
    playerRun: [playerRun0, playerRun1],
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
    torchLit: [torchLit0, torchLit1],
    torchUnlit,
    brazier: [brazier0, brazier1],
    merchantNpc,
    shrineAltar,
    bonePile,
    mossPatch,
    mushroomCluster,
    lavaCrack,
    wallChain,
    heartFull,
    heartHalf,
    heartEmpty,
    coin,
    xpGem,
    biomeFloorTiles,
    biomeWallTile,
    biomePillarTile,
    heldWeapons,
    weaponIcons,
    relicIcons,
  };

  return cachedBank;
}
