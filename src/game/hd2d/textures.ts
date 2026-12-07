import * as THREE from 'three';
import { BIOMES, PALETTE } from '../palette';
import { TILE_SIZE } from '../rooms';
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
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.48)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);

    const tex = new THREE.CanvasTexture(c);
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

export function bakeHD2DRoomSurfaces(
  room: RoomState,
  sprites: SpriteBank,
  albedoCanvas: HTMLCanvasElement,
  normalCanvas: HTMLCanvasElement,
  minimapCanvas: HTMLCanvasElement
): BiomeLightSpot[] {
  const texW = room.worldW * 2;
  const texH = room.worldH * 2;

  if (albedoCanvas.width !== texW || albedoCanvas.height !== texH) {
    albedoCanvas.width = texW;
    albedoCanvas.height = texH;
    normalCanvas.width = texW;
    normalCanvas.height = texH;
  }
  if (minimapCanvas.width !== room.cols || minimapCanvas.height !== room.rows) {
    minimapCanvas.width = room.cols;
    minimapCanvas.height = room.rows;
  }

  const actx = albedoCanvas.getContext('2d')!;
  const nctx = normalCanvas.getContext('2d')!;
  const mctx = minimapCanvas.getContext('2d')!;
  actx.imageSmoothingEnabled = false;
  nctx.imageSmoothingEnabled = false;

  const biome = BIOMES[room.biome];
  const floorSet = sprites.biomeFloorTiles[room.biome];
  const floorNormSet = sprites.biomeFloorNormals[room.biome];
  const bridgeTile = sprites.biomeBridgeTile[room.biome];
  const bridgeNorm = sprites.biomeBridgeNormal[room.biome];
  const wallTile = sprites.biomeWallTile[room.biome];
  const wallNorm = sprites.biomeWallNormal[room.biome];
  const pillarTile = sprites.biomePillarTile[room.biome];
  const pillarNorm = sprites.biomePillarNormal[room.biome];
  const lightSpots: BiomeLightSpot[] = [];

  actx.clearRect(0, 0, texW, texH);
  nctx.fillStyle = 'rgb(128, 128, 255)';
  nctx.fillRect(0, 0, texW, texH);
  mctx.clearRect(0, 0, room.cols, room.rows);

  const themeTiles = getThemeFloor(room.biome, floorSet[0]);
  const tilePx = 32;
  for (let r = 0; r < room.rows; r++) {
    for (let c = 0; c < room.cols; c++) {
      const tile = room.tiles[r][c];
      const px = c * tilePx;
      const py = r * tilePx;

      if (tile === 'chasm') {
        mctx.fillStyle = 'rgba(4, 3, 8, 0.92)';
        mctx.fillRect(c, r, 1, 1);
      } else if (tile === 'bridge') {
        actx.drawImage(bridgeTile, px, py);
        nctx.drawImage(bridgeNorm, px, py);
        mctx.fillStyle = '#473d5e';
        mctx.fillRect(c, r, 1, 1);
      } else if (tile === 'wall' || tile === 'pillar') {
        actx.drawImage(tile === 'wall' ? wallTile : pillarTile, px, py);
        nctx.drawImage(tile === 'wall' ? wallNorm : pillarNorm, px, py);
        mctx.fillStyle = tile === 'pillar' ? biome.wallHilite : biome.wallTrim;
        mctx.fillRect(c, r, 1, 1);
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
        mctx.fillStyle = '#241f36';
        mctx.fillRect(c, r, 1, 1);
      }
    }
  }

  const drawIfFloor = (img: HTMLCanvasElement, wx: number, wy: number) => {
    const c = Math.floor(wx / TILE_SIZE);
    const r = Math.floor(wy / TILE_SIZE);
    if (room.tiles[r]?.[c] === 'floor') {
      actx.drawImage(img, Math.round(wx * 2), Math.round(wy * 2), img.width * 2, img.height * 2);
      return true;
    }
    return false;
  };

  if (room.biome === 'sanctum') {
    for (const [lx, ly] of [
      [216, 132],
      [612, 138],
      [224, 396],
      [608, 392],
      [424, 266],
    ]) {
      if (drawIfFloor(sprites.lavaCrack, lx, ly)) {
        lightSpots.push({ x: lx + 7, y: ly + 4, color: PALETTE.EMBER, r: 26 });
      }
    }
  }

  return lightSpots;
}
