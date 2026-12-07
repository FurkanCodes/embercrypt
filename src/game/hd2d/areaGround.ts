import * as THREE from 'three';
import { TILE_SIZE } from '../rooms';
import type { SpriteBank } from '../sprites';
import type { RoomState } from '../types';
import { CORNERS, cutFaces, Face, fillFaces, isCut, SECTION_TILES, straightFaces } from './areaShape';
import { hash } from './emberStamps';
import { makeCanvas, type MasonryAtlas, type MasonryPart } from './pixelArt';
import { addBox, QuadBatch } from './quadBatch';
import { getThemeArt } from './themeArt';
import { paintFloor, ThreeTextureCache, TILE_PX } from './textures';

const CUT_PX = TILE_PX / 2;
/** Cliffs sink into the dark in steps: depth, then how bright the stone still is there. */
const CLIFF: [y: number, shade: number][] = [[0, 1.6], [-28, 0.85], [-56, 0.45], [-84, 0.2], [-112, 0.07]];
const ABYSS_Y = -112;
const BRIDGE_DEPTH = 7;
const ABYSS = 0x0b0a18;
const STONE_TINT = new THREE.Color(0.72, 0.7, 0.86);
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

function addCliff(batch: QuadBatch, uv: MasonryAtlas['uv'], f: Face, shallow: boolean): void {
  const across = Math.min(1, Math.hypot(f.dx, f.dz) / TILE_SIZE);
  const band = (top: number, bottom: number, bright: number, dark: number, part: MasonryPart) => {
    const [u0, v0, u1, v1] = uv[part];
    batch.add(
      [f.x, bottom, f.z],
      [f.dx, 0, f.dz],
      [0, top - bottom, 0],
      [u0, v0, u0 + (u1 - u0) * across, v1],
      STONE_TINT.clone().multiplyScalar(dark),
      STONE_TINT.clone().multiplyScalar(bright)
    );
  };
  if (shallow) return band(0, -BRIDGE_DEPTH, 1.8, 0.7, 'cornice');
  for (let i = 0; i < CLIFF.length - 1; i++) {
    const roll = hash(f.x * 3 + f.z * 7 + i * 13);
    band(CLIFF[i][0], CLIFF[i + 1][0], CLIFF[i][1], CLIFF[i + 1][1], roll < 0.14 ? 'cracked' : roll < 0.57 ? 'brickA' : 'brickB');
  }
}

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
  if (roll > 0.05) return;
  const space = dropAround(room, c, r, ROAM);
  if (space < 1 || space >= ROAM) return;
  const art = getThemeArt(room.biome)!;
  const x = (c + 0.5) * TILE_SIZE;
  const z = (r + 0.5) * TILE_SIZE;
  const shade = (y: number) => DEEP_TINT.clone().multiplyScalar(Math.max(0.1, 2.4 * (1 + y / -ABYSS_Y) ** 1.2));
  const block = (bx: number, bz: number, size: number, y1: number, part: 'shaft' | 'brickA' | 'cracked') =>
    addBox(ruins, art.masonry.uv, bx, bz, size, ABYSS_Y, y1, part, shade(ABYSS_Y), shade(y1));
  if (roll < 0.02) {
    const top = -44 - hash(c * 7 + r) * 34;
    block(x, z, 13, top, 'shaft');
    if (hash(c + r * 3) < 0.5) addBox(ruins, art.masonry.uv, x, z, 18, top, top + 4, 'cornice', shade(top), shade(top));
  } else if (roll < 0.032) {
    // A stretch of broken wall.
    for (let i = 0; i < 4; i++) block(x + i * 15 - 24, z + (i % 2) * 4, 15, -62 - hash(c * 5 + i * 11) * 36, i % 2 ? 'cracked' : 'brickA');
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

  const abyss = new THREE.MeshBasicMaterial({ color: ABYSS });
  out.materials.push(abyss);
  const abyssGeo = new THREE.PlaneGeometry(room.worldW + 1600, room.worldH + 1600);
  abyssGeo.rotateX(-Math.PI / 2);
  add(abyssGeo, abyss).position.set(room.worldW / 2, ABYSS_Y, room.worldH / 2);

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
              addCliff(stonework, uv, face, isBridge(c + dc, r) || isBridge(c, r + dr));
            }
            addSunkenRuins(room, stonework, mist, c, r);
            continue;
          }
          hasFloor = true;
          const bridge = isBridge(c, r);
          for (const f of [...straightFaces(inside, c, r), ...cutFaces(inside, c, r)]) addCliff(stonework, uv, f, bridge);
          // Bridges are thin, so the cliff they spring from shows underneath.
          if (!bridge && isBridge(c, r + 1)) addCliff(stonework, uv, { x: c * TILE_SIZE, z: (r + 1) * TILE_SIZE, dx: TILE_SIZE, dz: 0, dc: 0, dr: 1 }, false);
          if (!bridge && isBridge(c + 1, r)) addCliff(stonework, uv, { x: (c + 1) * TILE_SIZE, z: (r + 1) * TILE_SIZE, dx: 0, dz: -TILE_SIZE, dc: 1, dr: 0 }, false);
          if (!bridge && isBridge(c - 1, r)) addCliff(stonework, uv, { x: c * TILE_SIZE, z: r * TILE_SIZE, dx: 0, dz: TILE_SIZE, dc: -1, dr: 0 }, false);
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
