import type { WeaponId } from '../game/types';

const portraitCache = new Map<WeaponId, HTMLCanvasElement>();
const fullArtCache = new Map<WeaponId, HTMLCanvasElement>();

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  rect(ctx, x, y, 1, 1, color);
}

/**
 * Draws a 32x32 coded pixel-art bust portrait for each hero,
 * lit with warm firelight on the left and cool moonlight on the right.
 */
function buildPortrait(id: WeaponId): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(32, 32);

  // Dark atmospheric backdrop with subtle stone arch vignette
  rect(ctx, 0, 0, 32, 32, '#0c0915');
  rect(ctx, 2, 2, 28, 28, '#141024');
  // Warm subtle glow behind hero
  const glow = id === 'wand' ? '#3a1a12' : id === 'scattergun' ? '#36131c' : '#132836';
  rect(ctx, 5, 5, 22, 22, glow);

  if (id === 'wand') {
    // Cinder Mage: crimson-ember hood, glowing eyes, golden trim, ember staff orb on left
    // Hood silhouette
    rect(ctx, 9, 4, 14, 3, '#07050c');
    rect(ctx, 7, 7, 18, 13, '#07050c');
    rect(ctx, 5, 19, 22, 11, '#07050c');

    // Cape & shoulders
    rect(ctx, 6, 20, 20, 10, '#6b2208');
    rect(ctx, 7, 20, 9, 10, '#9c360c');
    rect(ctx, 18, 20, 7, 10, '#451506');
    // Gold clasp & trim
    rect(ctx, 12, 20, 8, 2, '#d99b32');
    rect(ctx, 14, 21, 4, 3, '#ffd166');
    px(ctx, 15, 22, '#fff5cc');

    // Hood fabric
    rect(ctx, 10, 5, 12, 3, '#b84411');
    rect(ctx, 12, 5, 6, 2, '#ff7b29');
    rect(ctx, 8, 8, 16, 11, '#8a2b09');
    rect(ctx, 8, 8, 5, 10, '#c84b14');
    // Shadow inside hood
    rect(ctx, 11, 10, 10, 9, '#120b18');
    // Glowing ember eyes
    rect(ctx, 12, 13, 2, 2, '#ffd166');
    px(ctx, 13, 13, '#fff5cc');
    rect(ctx, 18, 13, 2, 2, '#ff9f45');
    px(ctx, 18, 13, '#fff5cc');

    // Ember Wand staff & floating flame orb on left
    rect(ctx, 3, 13, 3, 17, '#07050c');
    rect(ctx, 4, 14, 1, 16, '#8f5c36');
    rect(ctx, 2, 7, 5, 6, '#07050c');
    rect(ctx, 3, 8, 3, 4, '#ff7b29');
    rect(ctx, 3, 9, 2, 2, '#ffd166');
    px(ctx, 4, 9, '#fff5cc');
  } else if (id === 'scattergun') {
    // Ash Marauder: iron-rimmed hood/cowl, bandit scarf, brass goggles, scattergun barrel
    rect(ctx, 8, 5, 16, 15, '#07050c');
    rect(ctx, 5, 19, 22, 11, '#07050c');

    // Heavy leather & crimson mantle
    rect(ctx, 6, 20, 20, 10, '#4a1824');
    rect(ctx, 6, 20, 8, 10, '#7a2436');
    // Bandolier across chest
    rect(ctx, 9, 20, 3, 10, '#3a2216');
    rect(ctx, 10, 22, 2, 2, '#d99b32');
    rect(ctx, 11, 26, 2, 2, '#d99b32');

    // Cowl & brow
    rect(ctx, 9, 6, 14, 7, '#5c1e2c');
    rect(ctx, 9, 6, 6, 6, '#8a2b3e');
    // Brass goggles on forehead / eyes
    rect(ctx, 10, 11, 12, 4, '#241a28');
    rect(ctx, 11, 11, 4, 3, '#d99b32');
    rect(ctx, 17, 11, 4, 3, '#b87b22');
    rect(ctx, 12, 12, 2, 1, '#ff9f45');
    rect(ctx, 18, 12, 2, 1, '#ff7b29');
    // Ash mask / scarf
    rect(ctx, 10, 15, 12, 5, '#3b334e');
    rect(ctx, 10, 15, 5, 4, '#5a4e7a');

    // Scattergun barrel slung by shoulder
    rect(ctx, 23, 8, 5, 18, '#07050c');
    rect(ctx, 24, 9, 3, 15, '#4c5268');
    rect(ctx, 24, 9, 1, 15, '#8590ab');
    rect(ctx, 24, 9, 3, 2, '#ff7b29'); // hot muzzle tip
  } else {
    // Solarian Knight: crested steel helm, golden solar visor, cyan/steel cape, Pyre Lance
    rect(ctx, 9, 3, 14, 17, '#07050c');
    rect(ctx, 5, 19, 22, 11, '#07050c');

    // Solar plume on helm
    rect(ctx, 14, 2, 4, 4, '#ff7b29');
    rect(ctx, 15, 1, 2, 3, '#ffd166');

    // Plate pauldrons & cyan/gold tabard
    rect(ctx, 6, 20, 20, 10, '#2f3346');
    rect(ctx, 6, 20, 7, 6, '#5c6480');
    rect(ctx, 7, 20, 4, 2, '#9aa5c4');
    rect(ctx, 12, 21, 8, 9, '#194a54');
    rect(ctx, 15, 21, 2, 9, '#d99b32');

    // Steel helm
    rect(ctx, 10, 6, 12, 13, '#4c5268');
    rect(ctx, 10, 6, 5, 12, '#7c86a2');
    px(ctx, 11, 7, '#b4bfd9');
    // Gold faceplate trim & glowing cyan slit visor
    rect(ctx, 11, 11, 10, 4, '#14111d');
    rect(ctx, 12, 12, 8, 2, '#218588');
    rect(ctx, 13, 12, 3, 1, '#4deeea');
    px(ctx, 14, 12, '#9dfff0');
    rect(ctx, 11, 10, 10, 1, '#d99b32');

    // Pyre Lance blade rising on right
    rect(ctx, 24, 3, 4, 25, '#07050c');
    rect(ctx, 25, 4, 2, 9, '#ffd166');
    px(ctx, 25, 4, '#fff5cc');
    rect(ctx, 25, 13, 2, 15, '#7c86a2');
  }

  return c;
}

/**
 * Draws a 48x64 full-body pixel-art champion sprite for the Heroes Showcase.
 */
function buildFullArt(id: WeaponId): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(48, 64);

  // Subtle floor shadow under feet
  rect(ctx, 13, 58, 22, 3, '#07050c');
  rect(ctx, 16, 59, 16, 2, '#140f20');

  if (id === 'wand') {
    // Cinder Mage full body: pointed hood, draped mantle, flared skirt, ornate staff
    rect(ctx, 21, 5, 6, 4, '#07050c');
    rect(ctx, 22, 6, 4, 3, '#8a2b09');
    rect(ctx, 16, 8, 16, 15, '#07050c');
    rect(ctx, 17, 9, 14, 13, '#8a2b09');
    rect(ctx, 17, 9, 6, 12, '#c84b14');
    rect(ctx, 19, 14, 10, 7, '#120b18');
    rect(ctx, 20, 16, 2, 2, '#ffd166');
    rect(ctx, 26, 16, 2, 2, '#ff9f45');
    // Draped shoulder mantle & tapered cloak
    rect(ctx, 13, 21, 22, 7, '#07050c');
    rect(ctx, 14, 22, 20, 5, '#9c360c');
    rect(ctx, 11, 26, 26, 24, '#07050c');
    rect(ctx, 12, 27, 24, 22, '#6b2208');
    rect(ctx, 12, 27, 9, 21, '#b84411');
    rect(ctx, 10, 46, 28, 7, '#07050c');
    rect(ctx, 11, 47, 26, 5, '#7a2408');
    rect(ctx, 11, 50, 26, 2, '#d99b32');
    // Boots
    rect(ctx, 16, 53, 5, 6, '#1d1929');
    rect(ctx, 27, 53, 5, 6, '#1d1929');
    // Chest sash
    rect(ctx, 21, 24, 6, 14, '#d99b32');
    rect(ctx, 22, 25, 4, 10, '#ff7b29');
    // Staff & cradle
    rect(ctx, 7, 13, 4, 46, '#07050c');
    rect(ctx, 8, 14, 2, 44, '#6b4126');
    rect(ctx, 8, 14, 1, 44, '#8f5c36');
    rect(ctx, 4, 11, 10, 4, '#d99b32');
    rect(ctx, 5, 4, 8, 8, '#07050c');
    rect(ctx, 6, 5, 6, 6, '#ff7b29');
    rect(ctx, 7, 6, 4, 4, '#ffd166');
    rect(ctx, 8, 7, 2, 2, '#fff5cc');
  } else if (id === 'scattergun') {
    // Ash Marauder full body: wide stance, belted coat, scarf, goggles, scattergun
    rect(ctx, 14, 45, 7, 14, '#07050c');
    rect(ctx, 27, 45, 7, 14, '#07050c');
    rect(ctx, 15, 46, 5, 12, '#2f3346');
    rect(ctx, 28, 46, 5, 12, '#252838');
    // Rounded shoulders & tapered coat
    rect(ctx, 12, 22, 24, 16, '#07050c');
    rect(ctx, 13, 23, 22, 14, '#5c1e2c');
    rect(ctx, 13, 23, 9, 13, '#8a2b3e');
    rect(ctx, 10, 36, 28, 10, '#07050c');
    rect(ctx, 11, 37, 26, 8, '#4a1824');
    // Belt & bandolier
    rect(ctx, 13, 35, 22, 3, '#452818');
    rect(ctx, 22, 35, 4, 3, '#ffd166');
    rect(ctx, 16, 24, 4, 11, '#3a2216');
    rect(ctx, 17, 26, 2, 2, '#d99b32');
    rect(ctx, 18, 30, 2, 2, '#d99b32');
    // Cowl, goggles & scarf
    rect(ctx, 16, 10, 16, 14, '#07050c');
    rect(ctx, 17, 11, 14, 8, '#7a2436');
    rect(ctx, 18, 16, 12, 3, '#d99b32');
    rect(ctx, 19, 17, 3, 1, '#ff9f45');
    rect(ctx, 26, 17, 3, 1, '#ff7b29');
    rect(ctx, 16, 19, 16, 4, '#4a4360');
    // Heavy Ash Scattergun
    rect(ctx, 21, 29, 22, 7, '#07050c');
    rect(ctx, 22, 30, 18, 5, '#4c5268');
    rect(ctx, 22, 30, 18, 2, '#7c86a2');
    rect(ctx, 18, 32, 6, 4, '#6b4126');
    rect(ctx, 39, 30, 3, 4, '#ff7b29');
    px(ctx, 41, 31, '#ffd166');
  } else {
    // Solarian Knight full body
    // Armored boots
    rect(ctx, 16, 45, 6, 14, '#07050c');
    rect(ctx, 26, 45, 6, 14, '#07050c');
    rect(ctx, 17, 46, 4, 12, '#4c5268');
    rect(ctx, 27, 46, 4, 12, '#3d4256');
    // Flowing cyan & gold cape behind
    rect(ctx, 11, 23, 25, 29, '#07050c');
    rect(ctx, 12, 24, 23, 26, '#15424c');
    rect(ctx, 13, 24, 8, 25, '#216973');
    // Steel breastplate & pauldrons
    rect(ctx, 11, 21, 9, 8, '#07050c');
    rect(ctx, 28, 21, 9, 8, '#07050c');
    rect(ctx, 12, 22, 7, 6, '#7c86a2');
    rect(ctx, 29, 22, 7, 6, '#4c5268');
    rect(ctx, 16, 22, 16, 22, '#4c5268');
    rect(ctx, 17, 23, 7, 16, '#7c86a2');
    // Tabard & solar crest
    rect(ctx, 20, 27, 8, 19, '#1a5a63');
    rect(ctx, 23, 27, 2, 19, '#d99b32');
    rect(ctx, 22, 29, 4, 4, '#ffd166');
    // Helm & plume
    rect(ctx, 22, 4, 4, 5, '#ff7b29');
    rect(ctx, 23, 3, 2, 4, '#ffd166');
    rect(ctx, 17, 8, 14, 14, '#07050c');
    rect(ctx, 18, 9, 12, 12, '#626b85');
    rect(ctx, 18, 9, 5, 11, '#9aa5c4');
    rect(ctx, 19, 14, 10, 3, '#110d1b');
    rect(ctx, 20, 15, 8, 1, '#4deeea');
    px(ctx, 22, 15, '#9dfff0');
    rect(ctx, 19, 13, 10, 1, '#d99b32');
    // Pyre Lance on right
    rect(ctx, 37, 4, 5, 55, '#07050c');
    rect(ctx, 38, 5, 3, 14, '#ffd166');
    rect(ctx, 39, 5, 1, 13, '#fff5cc');
    rect(ctx, 38, 19, 3, 39, '#4c5268');
    rect(ctx, 36, 18, 7, 2, '#d99b32');
  }

  return c;
}

function cloneCanvas(src: HTMLCanvasElement, cls: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  c.className = cls;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0);
  return c;
}

export function getPixelHeroPortrait(weaponId: WeaponId, cls: string): HTMLCanvasElement {
  let cached = portraitCache.get(weaponId);
  if (!cached) {
    cached = buildPortrait(weaponId);
    portraitCache.set(weaponId, cached);
  }
  return cloneCanvas(cached, cls);
}

export function getPixelHeroFullArt(weaponId: WeaponId, cls: string): HTMLCanvasElement {
  let cached = fullArtCache.get(weaponId);
  if (!cached) {
    cached = buildFullArt(weaponId);
    fullArtCache.set(weaponId, cached);
  }
  return cloneCanvas(cached, cls);
}
