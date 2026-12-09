import * as THREE from 'three';
import { LAVA, WATER } from '../floorKinds';
import { TILE_SIZE } from '../roomSize';
import type { SpriteBank } from '../sprites';
import type { BiomeId, RoomState } from '../types';
import { CORNERS, cutFaces, Face, fillFaces, hasSea, isCut, SEA_Y, SECTION_TILES, straightFaces } from './areaShape';
import { hash } from './emberStamps';
import { makeCanvas, type MasonryAtlas, type MasonryPart } from './pixelArt';
import { addBox, QuadBatch } from './quadBatch';
import { getThemeArt } from './themeArt';
import { paintFloor, ThreeTextureCache, TILE_PX } from './textures';

const CUT_PX = TILE_PX / 2;
const STONE = [0.72, 0.7, 0.86];
const lit = (shade: number): [number, number, number] => [STONE[0] * shade, STONE[1] * shade, STONE[2] * shade];
/** How cliffs are tinted on the way down. The Crypt's sink into the dark; the others are lit from below. */
const CLIFFS: Record<BiomeId, [y: number, r: number, g: number, b: number][]> = {
  crypt: [[0, ...lit(1.6)], [-28, ...lit(0.85)], [-56, ...lit(0.45)], [-84, ...lit(0.2)], [-112, ...lit(0.07)]],
  catacombs: [[0, 1.3, 1.35, 1.35], [-28, 0.5, 0.7, 0.72], [SEA_Y, 0.45, 1.25, 1.2]],
  sanctum: [[0, 1.4, 1.2, 1.15], [-28, 1, 0.6, 0.5], [SEA_Y, 3.6, 1.15, 0.4]],
};
const ABYSS_Y = -112;
const BRIDGE_DEPTH = 7;
const ABYSS = 0x0b0a18;
const DEEP_TINT = new THREE.Color(0.5, 0.55, 0.85);

export interface AreaGround {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

/** Breaks up the floor's rim and slants its corners, to match the cliffs below. */
function roughenEdges(
  room: RoomState,
  sprites: SpriteBank,
  ctx: CanvasRenderingContext2D,
  nctx: CanvasRenderingContext2D,
  c0: number,
  r0: number,
  c1: number,
  r1: number
): void {
  const inside = (c: number, r: number) => (room.tiles[r]?.[c] ?? 'chasm') !== 'chasm';
  const slab = sprites.biomeFloorTiles[room.biome][1];
  const slabNormal = sprites.biomeFloorNormals[room.biome][1];
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      const px = (c - c0) * TILE_PX;
      const py = (r - r0) * TILE_PX;
      const bite = (i: number) => Math.floor(hash(r * 211 + c * 37 + i * 5) ** 3 * 5);
      if (!inside(c, r)) {
        for (const { corner: [dc, dr] } of fillFaces(inside, c, r)) {
          const bridge = room.tiles[r][c + dc] === 'bridge' || room.tiles[r + dr][c] === 'bridge';
          const [art, normal] = bridge
            ? [sprites.biomeBridgeTile[room.biome], sprites.biomeBridgeNormal[room.biome]]
            : [slab, slabNormal];
          for (let i = 0; i < CUT_PX; i++) {
            const w = CUT_PX - i;
            const y = dr > 0 ? TILE_PX - 1 - i : i;
            const x = dc > 0 ? TILE_PX - w : 0;
            ctx.drawImage(art, x, y, w, 1, px + x, py + y, w, 1);
            nctx.drawImage(normal, x, y, w, 1, px + x, py + y, w, 1);
          }
        }
        continue;
      }
      for (const k of CORNERS) {
        if (!isCut(inside, c, r, k)) continue;
        for (let i = 0; i < CUT_PX; i++) {
          const w = CUT_PX - i + (i % 4 === 0 ? bite(i) : 0);
          ctx.clearRect(px + (k[0] > 0 ? TILE_PX - w : 0), py + (k[1] > 0 ? TILE_PX - 1 - i : i), w, 1);
        }
      }
      for (let i = 0; i < TILE_PX; i += 4) {
        const n = bite(i);
        ctx.fillStyle = 'rgba(176, 168, 208, 0.3)';
        if (!inside(c, r + 1)) {
          ctx.clearRect(px + i, py + TILE_PX - n, 4, n);
          // A worn lip that catches the light. Painted only where there is floor.
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillRect(px + i, py + TILE_PX - n - 2, 4, 2);
          ctx.globalCompositeOperation = 'source-over';
        }
        if (!inside(c, r - 1)) ctx.clearRect(px + i, py, 4, n);
        if (!inside(c - 1, r)) ctx.clearRect(px, py + i, n, 4);
        if (!inside(c + 1, r)) ctx.clearRect(px + TILE_PX - n, py + i, n, 4);
      }
    }
  }
}

function addCliff(batch: QuadBatch, biome: BiomeId, uv: MasonryAtlas['uv'], f: Face, shallow: boolean): void {
  const across = Math.min(1, Math.hypot(f.dx, f.dz) / TILE_SIZE);
  const band = (top: number, bottom: number, bright: THREE.Color, dark: THREE.Color, part: MasonryPart) => {
    const [u0, v0, u1, v1] = uv[part];
    batch.add([f.x, bottom, f.z], [f.dx, 0, f.dz], [0, top - bottom, 0], [u0, v0, u0 + (u1 - u0) * across, v1], dark, bright);
  };
  if (shallow) return band(0, -BRIDGE_DEPTH, new THREE.Color(...lit(1.8)), new THREE.Color(...lit(0.7)), 'cornice');
  const stops = CLIFFS[biome];
  for (let i = 0; i < stops.length - 1; i++) {
    const [top, ...bright] = stops[i];
    const [bottom, ...dark] = stops[i + 1];
    const roll = hash(f.x * 3 + f.z * 7 + i * 13);
    band(top, bottom, new THREE.Color(...bright), new THREE.Color(...dark), roll < 0.14 ? 'cracked' : roll < 0.57 ? 'brickA' : 'brickB');
  }
}

const POURS: Record<number, THREE.Color> = { [WATER]: new THREE.Color(0.02, 0.16, 0.18), [LAVA]: new THREE.Color(0.75, 0.13, 0.02) };

const SEA_PX = 512;
interface Sea {
  /** Cells across and down: wide, flat ones look like ripples. */
  cells: [number, number];
  /** From the seams between the cells inwards: how wide each band is, and its colour. */
  bands: [width: number, color: string][];
}
const SEAS: Partial<Record<BiomeId, Sea>> = {
  catacombs: { cells: [6, 26], bands: [[0.07, '#1c6f6e'], [0.16, '#0f484b'], [0.34, '#0a333a'], [9, '#07262d']] },
  sanctum: { cells: [13, 13], bands: [[0.06, '#e8792a'], [0.12, '#a83a14'], [0.22, '#5c190e'], [0.42, '#32100d'], [9, '#1d0b0b']] },
};

/** Where the sea glows: mostly dark, so it stays behind the floor, with a few bright patches. Repeats with the picture. */
function seaGlow(x: number, y: number): number {
  const n = 4;
  const [gx, gy] = [(x / SEA_PX) * n, (y / SEA_PX) * n];
  const [c, r] = [Math.floor(gx), Math.floor(gy)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  const at = (i: number, j: number) => hash(((r + j) % n) * 17 + ((c + i) % n) * 5 + 2);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const [tx, ty] = [ease(gx - c), ease(gy - r)];
  return mix(mix(at(0, 0), at(1, 0), tx), mix(at(0, 1), at(1, 1), tx), ty) ** 2;
}

/** Ripples on the lake, or crust on the lava: cells with bright seams, in a picture that repeats. */
function paintSea({ cells: [across, down], bands }: Sea): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(SEA_PX, SEA_PX);
  for (let y = 0; y < SEA_PX; y += 2) {
    for (let x = 0; x < SEA_PX; x += 2) {
      const [cx, cy] = [(x / SEA_PX) * across, (y / SEA_PX) * down];
      let [near, next] = [9, 9];
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const [gx, gy] = [Math.floor(cx) + i, Math.floor(cy) + j];
          const cell = ((gy + down) % down) * across + ((gx + across) % across);
          const d = Math.hypot(gx + hash(cell * 7 + 3) - cx, gy + hash(cell * 11 + 5) - cy);
          if (d < near) [near, next] = [d, near];
          else if (d < next) next = d;
        }
      }
      // Away from the glow, the brightest bands go out.
      const band = bands.findIndex(([width]) => next - near < width);
      ctx.fillStyle = bands[Math.max(band, Math.floor((0.55 - seaGlow(x, y)) * 6))][1];
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return canvas;
}

/** Each takes a moment to paint, so it is kept. */
const seas = new Map<BiomeId, HTMLCanvasElement>();

/** How many tiles of drop lie around a tile, up to `max`. */
function dropAround(room: RoomState, c: number, r: number, max: number): number {
  for (let d = 1; d <= max; d++) {
    for (let i = -d; i <= d; i++) {
      for (const [x, y] of [[c + i, r - d], [c + i, r + d], [c - d, r + i], [c + d, r + i]]) {
        if ((room.tiles[y]?.[x] ?? 'chasm') !== 'chasm') return d - 1;
      }
    }
  }
  return max;
}

const ROAM = 9;

/** Drowned columns and halls far below, and the mist between them. */
function addSunkenRuins(room: RoomState, ruins: QuadBatch, mist: QuadBatch, c: number, r: number): void {
  const roll = hash(r * 977 + c * 131);
  const sea = hasSea(room);
  if (roll > (sea ? 0.032 : 0.05)) return;
  const space = dropAround(room, c, r, ROAM);
  if (space < 1 || space >= ROAM) return;
  const art = getThemeArt(room.biome)!;
  const x = (c + 0.5) * TILE_SIZE;
  const z = (r + 0.5) * TILE_SIZE;
  const [, ...low] = CLIFFS[room.biome][CLIFFS[room.biome].length - 1];
  const shade = (y: number) => sea ? new THREE.Color(...low).multiplyScalar(y > SEA_Y ? 0.45 : 0.9) : DEEP_TINT.clone().multiplyScalar(Math.max(0.1, 2.4 * (1 + y / -ABYSS_Y) ** 1.2));
  const bottom = sea ? SEA_Y : ABYSS_Y;
  const rise = (least: number, most: number, roll2: number) => bottom + (sea ? 0.6 : 1) * (least + roll2 * (most - least));
  const block = (bx: number, bz: number, size: number, y1: number, part: 'shaft' | 'brickA' | 'cracked') =>
    addBox(ruins, art.masonry.uv, bx, bz, size, bottom, y1, part, shade(bottom), shade(y1));
  if (roll < 0.02) {
    const top = rise(34, 68, hash(c * 7 + r));
    block(x, z, 13, top, 'shaft');
    if (hash(c + r * 3) < 0.5) addBox(ruins, art.masonry.uv, x, z, 18, top, top + 4, 'cornice', shade(top), shade(top));
  } else if (roll < 0.032) {
    // A stretch of broken wall.
    for (let i = 0; i < 4; i++) block(x + i * 15 - 24, z + (i % 2) * 4, 15, rise(14, 50, hash(c * 5 + i * 11)), i % 2 ? 'cracked' : 'brickA');
  } else {
    const [rx, rz] = [70 + roll * 400, 40 + roll * 200];
    const ember = hash(c * 3 + r * 19) < 0.14;
    const color = new THREE.Color(ember ? '#c4501c' : art.skylight).multiplyScalar(ember ? 0.22 : 0.13);
    mist.add([x - rx, -84, z + rz], [rx * 2, 0, 0], [0, 0, -rz * 2], art.light.pool, color);
  }
}

/** An area's floor, cliffs and depths, split into sections so the camera can skip most of them. */
export function buildAreaGround(room: RoomState, sprites: SpriteBank, cache: ThreeTextureCache, group: THREE.Group): AreaGround {
  const out: AreaGround = { geometries: [], materials: [], textures: [] };
  const art = getThemeArt(room.biome)!;
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(geo, mat);
    out.geometries.push(geo);
    group.add(mesh);
    return mesh;
  };
  const { uv } = art.masonry;
  const stone = new THREE.MeshStandardMaterial({
    map: cache.get(art.masonry.color),
    normalMap: cache.getNormal(art.masonry.normal),
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.92,
    vertexColors: true,
  });
  out.materials.push(stone);
  const mistLight = new THREE.MeshBasicMaterial({
    map: cache.get(art.light.canvas),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    fog: false,
  });
  out.materials.push(mistLight);

  const sea = SEAS[room.biome];
  const [seaW, seaH] = [room.worldW + 1600, room.worldH + 1600];
  let bottom: THREE.MeshBasicMaterial;
  if (sea) {
    let canvas = seas.get(room.biome);
    if (!canvas) seas.set(room.biome, (canvas = paintSea(sea)));
    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.magFilter = map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.colorSpace = THREE.SRGBColorSpace;
    map.repeat.set((seaW * 2) / SEA_PX, (seaH * 2) / SEA_PX);
    out.textures.push(map);
    bottom = new THREE.MeshBasicMaterial({ map });
  } else {
    bottom = new THREE.MeshBasicMaterial({ color: ABYSS });
  }
  out.materials.push(bottom);
  const bottomGeo = new THREE.PlaneGeometry(seaW, seaH);
  bottomGeo.rotateX(-Math.PI / 2);
  add(bottomGeo, bottom).position.set(room.worldW / 2, sea ? SEA_Y : ABYSS_Y, room.worldH / 2);

  const inside = (c: number, r: number) => (room.tiles[r]?.[c] ?? 'chasm') !== 'chasm';
  const isBridge = (c: number, r: number) => room.tiles[r]?.[c] === 'bridge';
  const px = SECTION_TILES * TILE_PX;

  for (let r0 = 0; r0 < room.rows; r0 += SECTION_TILES) {
    for (let c0 = 0; c0 < room.cols; c0 += SECTION_TILES) {
      const r1 = Math.min(room.rows, r0 + SECTION_TILES);
      const c1 = Math.min(room.cols, c0 + SECTION_TILES);
      const stonework = new QuadBatch();
      const mist = new QuadBatch();
      let hasFloor = false;
      for (let r = r0; r < r1; r++) {
        for (let c = c0; c < c1; c++) {
          if (!inside(c, r)) {
            for (const { corner: [dc, dr], face } of fillFaces(inside, c, r)) {
              hasFloor = true;
              addCliff(stonework, room.biome, uv, face, isBridge(c + dc, r) || isBridge(c, r + dr));
            }
            addSunkenRuins(room, stonework, mist, c, r);
            continue;
          }
          hasFloor = true;
          const bridge = isBridge(c, r);
          const pour = POURS[room.floorVariants[r]?.[c]];
          // The body of a stream going over the edge; its streaks are in themedRoom.
          if (pour && !inside(c, r + 1)) {
            const [u0, v0, u1, v1] = art.light.pool;
            const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
            mist.add([c * TILE_SIZE, SEA_Y, (r + 1) * TILE_SIZE + 0.4], [TILE_SIZE, 0, 0], [0, -SEA_Y, 0], [u, v, u, v], pour, pour);
          }
          for (const f of [...straightFaces(inside, c, r), ...cutFaces(inside, c, r)]) addCliff(stonework, room.biome, uv, f, bridge);
          // Bridges are thin, so the cliff they spring from shows underneath.
          if (!bridge && isBridge(c, r + 1)) addCliff(stonework, room.biome, uv, { x: c * TILE_SIZE, z: (r + 1) * TILE_SIZE, dx: TILE_SIZE, dz: 0, dc: 0, dr: 1 }, false);
          if (!bridge && isBridge(c + 1, r)) addCliff(stonework, room.biome, uv, { x: (c + 1) * TILE_SIZE, z: (r + 1) * TILE_SIZE, dx: 0, dz: -TILE_SIZE, dc: 1, dr: 0 }, false);
          if (!bridge && isBridge(c - 1, r)) addCliff(stonework, room.biome, uv, { x: c * TILE_SIZE, z: r * TILE_SIZE, dx: 0, dz: TILE_SIZE, dc: -1, dr: 0 }, false);
        }
      }
      if (!stonework.empty) add(stonework.build(), stone);
      if (!mist.empty) add(mist.build(), mistLight);
      if (!hasFloor) continue;

      const [color, ctx] = makeCanvas(px, px);
      const [normal, nctx] = makeCanvas(px, px);
      paintFloor(room, sprites, ctx, nctx, c0, r0, c1, r1);
      roughenEdges(room, sprites, ctx, nctx, c0, r0, c1, r1);
      const [map, normalMap] = [color, normal].map((canvas, i) => {
        const tex = new THREE.CanvasTexture(canvas);
        tex.magFilter = tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.colorSpace = i === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        out.textures.push(tex);
        return tex;
      });
      const mat = new THREE.MeshStandardMaterial({
        map,
        normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.85,
        metalness: 0.05,
        alphaTest: 0.25,
      });
      out.materials.push(mat);
      const size = SECTION_TILES * TILE_SIZE;
      const geo = new THREE.PlaneGeometry(size, size);
      geo.rotateX(-Math.PI / 2);
      const mesh = add(geo, mat);
      mesh.position.set(c0 * TILE_SIZE + size / 2, 0, r0 * TILE_SIZE + size / 2);
      mesh.receiveShadow = true;
    }
  }
  return out;
}
