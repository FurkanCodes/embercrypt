import * as THREE from 'three';
import { LAVA } from '../floorKinds';
import { BIOMES } from '../palette';
import { SpriteBank } from '../sprites';
import { BiomeId, RoomState } from '../types';
import { getJoinedTile, getThemeFloor } from './themeArt';

export interface BiomeLightSpot {
  x: number;
  y: number;
  color: string;
  r: number;
}

/** Tiles with visible floor. Scenery stands on 'block'. */
const WALKED = new Set<string>(['floor', 'block']);
export const TILE_PX = 32;

export class ThreeTextureCache {
  private readonly colorMap = new WeakMap<HTMLCanvasElement, THREE.CanvasTexture>();
  private readonly normalMap = new WeakMap<HTMLCanvasElement, THREE.CanvasTexture>();
  private readonly wallSideCache = new Map<BiomeId, THREE.CanvasTexture>();
  private readonly allOwned: THREE.Texture[] = [];
  public readonly glowTexture: THREE.CanvasTexture;
  public readonly whiteTexture: THREE.CanvasTexture;
  public readonly pixelSparkTexture: THREE.CanvasTexture;
  public readonly pixelSmokeTexture: THREE.CanvasTexture;

  constructor() {
    this.glowTexture = this.buildGlowTexture();
    this.whiteTexture = this.buildWhiteTexture();
    this.pixelSparkTexture = this.buildPixelSparkTexture();
    this.pixelSmokeTexture = this.buildPixelSmokeTexture();
  }

  public get(canvas: HTMLCanvasElement): THREE.CanvasTexture {
    let tex = this.colorMap.get(canvas);
    if (!tex) {
      tex = new THREE.CanvasTexture(canvas);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      this.colorMap.set(canvas, tex);
      this.allOwned.push(tex);
    }
    return tex;
  }

  public getNormal(canvas: HTMLCanvasElement): THREE.CanvasTexture {
    let tex = this.normalMap.get(canvas);
    if (!tex) {
      tex = new THREE.CanvasTexture(canvas);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.NoColorSpace;
      tex.needsUpdate = true;
      this.normalMap.set(canvas, tex);
      this.allOwned.push(tex);
    }
    return tex;
  }

  /** Creates a vertical 32x56 pixel-art masonry texture for tall walls and pillars. */
  public getWallSide(biome: BiomeId, wallTile: HTMLCanvasElement): THREE.CanvasTexture {
    const cached = this.wallSideCache.get(biome);
    if (cached) return cached;

    const pal = BIOMES[biome];
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 56;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = pal.wallTrim;
    ctx.fillRect(0, 0, 32, 6);
    ctx.fillStyle = pal.wallHilite;
    ctx.fillRect(0, 0, 32, 2);

    // Tile the stone brick sprite down the vertical column.
    ctx.drawImage(wallTile, 0, 6);
    ctx.drawImage(wallTile, 0, 30);

    // Horizontal mortar joints & subtle base grime for grounded contact shadow.
    ctx.fillStyle = 'rgba(5, 4, 10, 0.45)';
    ctx.fillRect(0, 22, 32, 2);
    ctx.fillRect(0, 38, 32, 2);
    ctx.fillRect(0, 50, 32, 6);

    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.wallSideCache.set(biome, tex);
    this.allOwned.push(tex);
    return tex;
  }

  private buildGlowTexture(): THREE.CanvasTexture {
    const size = 32;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d')!;
    const steps = 6;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x + 0.5 - size / 2) / (size / 2);
        const dy = (y + 0.5 - size / 2) / (size / 2);
        const level = Math.max(0, 1 - Math.hypot(dx, dy));
        const shown = Math.floor(level * steps + ((x + y) % 2) * 0.5) / steps;
        if (shown <= 0) continue;
        g.fillStyle = `rgba(255,255,255,${Math.min(1, shown)})`;
        g.fillRect(x, y, 1, 1);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.allOwned.push(tex);
    return tex;
  }

  private buildWhiteTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 2, 2);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.allOwned.push(tex);
    return tex;
  }

  /** Crisp 8x8 diamond pixel spark with hot center pixel & hard silhouette. */
  private buildPixelSparkTexture(): THREE.CanvasTexture {
    const pattern = [
      '........',
      '...##...',
      '..#WW#..',
      '.#WWWW#.',
      '.#WWWW#.',
      '..#WW#..',
      '...##...',
      '........',
    ];
    const c = document.createElement('canvas');
    c.width = 8;
    c.height = 8;
    const g = c.getContext('2d')!;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const ch = pattern[y][x];
        if (ch === '.') continue;
        g.fillStyle = ch === 'W' ? '#ffffff' : '#ffd2a6';
        g.fillRect(x, y, 1, 1);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.allOwned.push(tex);
    return tex;
  }

  /** Crisp 12x12 cel-shaded pixel puff with lit highlight, mid shadow, and 1px dark outline. */
  private buildPixelSmokeTexture(): THREE.CanvasTexture {
    const pattern = [
      '....oooo....',
      '..ooLLLLoo..',
      '.oLLLLLLLLo.',
      '.oLLLLLLMMo.',
      'oLLLLLLMMMMo',
      'oLLLLMMMMMMo',
      'oLLLMMMMMMMo',
      'oLLMMMMMSSSo',
      '.oMMMMSSSSo.',
      '.oMMSSSSSSo.',
      '..ooSSSSoo..',
      '....oooo....',
    ];
    const c = document.createElement('canvas');
    c.width = 12;
    c.height = 12;
    const g = c.getContext('2d')!;
    const pal: Record<string, string> = {
      o: '#1b1426',
      L: '#ffffff',
      M: '#c9c2d8',
      S: '#8f86a6',
    };
    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 12; x++) {
        const col = pal[pattern[y][x]];
        if (!col) continue;
        g.fillStyle = col;
        g.fillRect(x, y, 1, 1);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.allOwned.push(tex);
    return tex;
  }

  public dispose(): void {
    for (const tex of this.allOwned) {
      tex.dispose();
    }
    this.allOwned.length = 0;
  }
}

/** Paints the tiles from (c0, r0) up to (c1, r1), with the first at the canvas corner. */
export function paintFloor(
  room: RoomState,
  sprites: SpriteBank,
  actx: CanvasRenderingContext2D,
  nctx: CanvasRenderingContext2D,
  c0: number,
  r0: number,
  c1: number,
  r1: number
): void {
  const floorSet = sprites.biomeFloorTiles[room.biome];
  const floorNormSet = sprites.biomeFloorNormals[room.biome];
  const bridgeTile = sprites.biomeBridgeTile[room.biome];
  const bridgeNorm = sprites.biomeBridgeNormal[room.biome];
  const wallTile = sprites.biomeWallTile[room.biome];
  const wallNorm = sprites.biomeWallNormal[room.biome];
  const pillarTile = sprites.biomePillarTile[room.biome];
  const pillarNorm = sprites.biomePillarNormal[room.biome];
  actx.imageSmoothingEnabled = false;
  nctx.imageSmoothingEnabled = false;
  actx.clearRect(0, 0, actx.canvas.width, actx.canvas.height);
  nctx.fillStyle = 'rgb(128, 128, 255)';
  nctx.fillRect(0, 0, nctx.canvas.width, nctx.canvas.height);

  const themeTiles = getThemeFloor(room.biome, floorSet[0]);
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      const tile = room.tiles[r][c];
      const px = (c - c0) * TILE_PX;
      const py = (r - r0) * TILE_PX;
      if (tile === 'chasm') continue;
      if (tile === 'bridge') {
        actx.drawImage(bridgeTile, px, py);
        nctx.drawImage(bridgeNorm, px, py);
      } else if ((tile === 'wall' && !room.area) || tile === 'pillar') {
        // An area's walls have cut corners, so floor shows at their feet.
        actx.drawImage(tile === 'wall' ? wallTile : pillarTile, px, py);
        nctx.drawImage(tile === 'wall' ? wallNorm : pillarNorm, px, py);
      } else {
        const variant = room.floorVariants[r]?.[c] ?? 0;
        const special = themeTiles?.[variant];
        const v = variant % floorSet.length;
        actx.drawImage(special?.color ?? floorSet[v], px, py);
        nctx.drawImage(special?.normal ?? floorNormSet[v], px, py);
        getJoinedTile(room.biome, variant)?.(actx, px, py, (dr, dc) => {
          const r2 = r + dr;
          const c2 = c + dc;
          const next = room.tiles[r2]?.[c2];
          return next === 'bridge' || (WALKED.has(next) && room.floorVariants[r2][c2] === variant);
        });
      }
    }
  }
}

const AREA_MAP_COLORS: Record<RoomState['biome'], [ground: string, wall: string]> = {
  crypt: ['#6f6796', '#37304f'],
  catacombs: ['#4f8a82', '#263f42'],
  sanctum: ['#92695c', '#472c29'],
};

/** One pixel per tile. */
export function paintMinimap(room: RoomState, canvas: HTMLCanvasElement): void {
  if (canvas.width !== room.cols || canvas.height !== room.rows) {
    canvas.width = room.cols;
    canvas.height = room.rows;
  }
  const biome = BIOMES[room.biome];
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, room.cols, room.rows);
  room.tiles.forEach((row, r) =>
    row.forEach((tile, c) => {
      // Drawn small and over a dark plate, so brighter, and the drop all around is left out.
      if (room.area) {
        if (tile === 'chasm') return;
        const [ground, wall] = AREA_MAP_COLORS[room.biome];
        ctx.fillStyle = tile === 'bridge' ? '#a39a7c' : tile === 'wall' ? wall : room.floorVariants[r]?.[c] === LAVA ? '#c4501c' : ground;
        ctx.fillRect(c, r, 1, 1);
        return;
      }
      ctx.fillStyle =
        tile === 'chasm'
          ? 'rgba(4, 3, 8, 0.92)'
          : tile === 'bridge'
            ? '#473d5e'
            : tile === 'pillar'
              ? biome.wallHilite
              : tile === 'wall'
                ? biome.wallTrim
                : '#241f36';
      ctx.fillRect(c, r, 1, 1);
    })
  );
}

export function bakeHD2DRoomSurfaces(
  room: RoomState,
  sprites: SpriteBank,
  albedoCanvas: HTMLCanvasElement,
  normalCanvas: HTMLCanvasElement
): void {
  const texW = room.cols * TILE_PX;
  const texH = room.rows * TILE_PX;
  for (const canvas of [albedoCanvas, normalCanvas]) {
    if (canvas.width === texW && canvas.height === texH) continue;
    canvas.width = texW;
    canvas.height = texH;
  }
  paintFloor(room, sprites, albedoCanvas.getContext('2d')!, normalCanvas.getContext('2d')!, 0, 0, room.cols, room.rows);
}
