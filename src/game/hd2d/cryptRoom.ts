import * as THREE from 'three';
import { TILE_SIZE } from '../rooms';
import { SCENERY } from '../scenery';
import type { RoomState } from '../types';
import { AtlasRect, buildLightAtlas, buildMasonryAtlas, buildSceneryAtlas, LightAtlas, MasonryAtlas, MasonryPart, SceneryAtlas } from './cryptArt';
import { hash } from './emberStamps';
import type { Pillar3DRef } from './roomGeometry';
import type { BiomeLightSpot, ThreeTextureCache } from './textures';

const WALL_H = 28;
/** Nothing stands behind the far wall, so it can be tall without hiding anyone. */
const FAR_WALL_H = 42;
const NEAR_WALL_H = 7;
const CORNICE_H = 3;
/** Matches the lean of characters and props, so all sprites sort the same way. */
const LEAN = 0.42;
const MOONLIGHT = new THREE.Color('#7f9dff');

let art: { masonry: MasonryAtlas; scenery: SceneryAtlas; light: LightAtlas } | null = null;
function getArt() {
  return (art ??= { masonry: buildMasonryAtlas(), scenery: buildSceneryAtlas(), light: buildLightAtlas() });
}

type Vec3 = [number, number, number];

/** Collects many flat faces into one mesh, so a whole room's walls are one draw call. */
class QuadBatch {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly index: number[] = [];

  /** `right` and `up` run along the edges from the bottom-left corner. */
  public add(at: Vec3, right: Vec3, up: Vec3, uv: AtlasRect['uv'], color?: THREE.Color): void {
    const base = this.positions.length / 3;
    const [u0, v0, u1, v1] = uv;
    const n = new THREE.Vector3(...right).cross(new THREE.Vector3(...up)).normalize();
    for (const [a, b, u, v] of [[0, 0, u0, v0], [1, 0, u1, v0], [1, 1, u1, v1], [0, 1, u0, v1]]) {
      for (let k = 0; k < 3; k++) this.positions.push(at[k] + right[k] * a + up[k] * b);
      this.normals.push(n.x, n.y, n.z);
      this.uvs.push(u, v);
      if (color) this.colors.push(color.r, color.g, color.b);
    }
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  public get empty(): boolean {
    return this.index.length === 0;
  }

  public build(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    if (this.colors.length) geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.setIndex(this.index);
    return geo;
  }
}

/** The four upright sides of a box: direction to the neighbour, then where the face starts and runs. */
const SIDES = [
  { dr: 1, dc: 0, x: 0, z: 1, rx: 1, rz: 0 },
  { dr: -1, dc: 0, x: 1, z: 0, rx: -1, rz: 0 },
  { dr: 0, dc: 1, x: 1, z: 1, rx: 0, rz: -1 },
  { dr: 0, dc: -1, x: 0, z: 0, rx: 0, rz: 1 },
];

function addBox(
  batch: QuadBatch,
  uv: MasonryAtlas['uv'],
  cx: number,
  cz: number,
  size: number,
  y0: number,
  y1: number,
  side: MasonryPart
): void {
  const x = cx - size / 2;
  const z = cz - size / 2;
  for (const s of SIDES) {
    batch.add([x + s.x * size, y0, z + s.z * size], [s.rx * size, 0, s.rz * size], [0, y1 - y0, 0], uv[side]);
  }
  batch.add([x, y1, z + size], [size, 0, 0], [0, 0, -size], uv.cap);
}

function pickFace(r: number, c: number): MasonryPart {
  if (c % 6 === 3) return 'pilaster';
  const roll = hash(r * 57 + c * 3);
  return roll < 0.42 ? 'brickA' : roll < 0.78 ? 'brickB' : roll < 0.88 ? 'cracked' : 'niche';
}

function buildWalls(room: RoomState, uv: MasonryAtlas['uv']): QuadBatch {
  const batch = new QuadBatch();
  const heightAt = (r: number, c: number): number => {
    if (room.tiles[r]?.[c] !== 'wall') return 0;
    return r === 0 ? FAR_WALL_H : r === room.rows - 1 ? NEAR_WALL_H : WALL_H;
  };
  for (let r = 0; r < room.rows; r++) {
    for (let c = 0; c < room.cols; c++) {
      const h = heightAt(r, c);
      if (h === 0) continue;
      const x = c * TILE_SIZE;
      const z = r * TILE_SIZE;
      batch.add([x, h, z + TILE_SIZE], [TILE_SIZE, 0, 0], [0, 0, -TILE_SIZE], uv.top);
      for (const s of SIDES) {
        const from = heightAt(r + s.dr, c + s.dc);
        if (from >= h) continue;
        const face = (y0: number, y1: number, part: MasonryPart, v0: number, v1: number) => {
          const [u0, b, u1, t] = uv[part];
          batch.add(
            [x + s.x * TILE_SIZE, y0, z + s.z * TILE_SIZE],
            [s.rx * TILE_SIZE, 0, s.rz * TILE_SIZE],
            [0, y1 - y0, 0],
            [u0, b + (t - b) * v0, u1, b + (t - b) * v1]
          );
        };
        const top = h - CORNICE_H;
        const main = Math.min(top, WALL_H);
        if (main > from) face(from, main, pickFace(r, c), from / WALL_H, main / WALL_H);
        if (top > WALL_H) face(Math.max(from, WALL_H), top, 'brickB', 0.3, 0.3 + (top - WALL_H) / WALL_H);
        face(Math.max(from, top), h, 'cornice', 0, 1);
      }
    }
  }
  return batch;
}

export interface CryptRoomParts {
  pillars: Pillar3DRef[];
  lightSpots: BiomeLightSpot[];
  /** Makes the candles flicker. */
  update: (time: number) => void;
}

export function buildCryptRoom(
  room: RoomState,
  cache: ThreeTextureCache,
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): CryptRoomParts {
  const { masonry, scenery, light } = getArt();
  const addMesh = (batch: QuadBatch, material: THREE.Material, shadows: boolean) => {
    const geo = batch.build();
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    group.add(mesh);
    return mesh;
  };
  const stone = (transparent: boolean) => {
    const mat = new THREE.MeshStandardMaterial({
      map: cache.get(masonry.color),
      normalMap: cache.getNormal(masonry.normal),
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.88,
      metalness: 0.04,
      transparent,
    });
    materials.push(mat);
    return mat;
  };

  const walls = buildWalls(room, masonry.uv);
  if (!walls.empty) addMesh(walls, stone(false), true);

  // Columns stand on two-by-two blocks. A block missing a corner was smashed by the boss, so its remains are stumps.
  const pillars: Pillar3DRef[] = [];
  const used = new Set<string>();
  const free = (r: number, c: number) => room.tiles[r]?.[c] === 'pillar' && !used.has(`${r},${c}`);
  for (let r = 0; r < room.rows; r++) {
    for (let c = 0; c < room.cols; c++) {
      if (!free(r, c)) continue;
      const batch = new QuadBatch();
      const whole = free(r, c + 1) && free(r + 1, c) && free(r + 1, c + 1);
      const tiles = whole ? 2 : 1;
      const x = (c + tiles / 2) * TILE_SIZE;
      const z = (r + tiles / 2) * TILE_SIZE;
      for (let i = 0; i < tiles; i++) for (let k = 0; k < tiles; k++) used.add(`${r + i},${c + k}`);
      if (whole) {
        addBox(batch, masonry.uv, x, z, 30, 0, 4, 'cornice');
        addBox(batch, masonry.uv, x, z, 25, 4, 7, 'cornice');
        addBox(batch, masonry.uv, x, z, 20, 7, 31, 'shaft');
        addBox(batch, masonry.uv, x, z, 25, 31, 34, 'cornice');
        addBox(batch, masonry.uv, x, z, 29, 34, 37, 'cornice');
      } else {
        addBox(batch, masonry.uv, x, z, 15, 0, 4, 'cornice');
        addBox(batch, masonry.uv, x, z, 12, 4, 9 + Math.round(hash(r * 9 + c) * 7), 'shaft');
      }
      const material = stone(true);
      addMesh(batch, material, true);
      pillars.push({ x, z, material });
    }
  }

  const sprites = new QuadBatch();
  const glows = new QuadBatch();
  const lightSpots: BiomeLightSpot[] = [];
  const floorGlow = (x: number, z: number, rx: number, rz: number, color: THREE.Color) =>
    glows.add([x - rx, 0.4, z + rz], [rx * 2, 0, 0], [0, 0, -rz * 2], light.pool, color);

  for (const item of room.scenery) {
    if (item.kind === 'moonbeam') {
      floorGlow(item.x, item.y, 40, 26, MOONLIGHT.clone().multiplyScalar(0.2));
      glows.add([item.x - 24, 0.5, item.y], [48, 0, 0], [40, 110, -34], light.shaft, MOONLIGHT.clone().multiplyScalar(0.12));
      lightSpots.push({ x: item.x, y: item.y, color: '#8ea6ff', r: 34 });
      continue;
    }
    const def = SCENERY[item.kind];
    const { uv, w, h } = scenery.rects[item.kind];
    const y = def.wall ? (item.y === TILE_SIZE ? 10 : 2) : 0;
    const up: Vec3 = def.wall ? [0, h, 0] : [0, h * Math.cos(LEAN), -h * Math.sin(LEAN)];
    sprites.add([item.x - w / 2, y, item.y + (def.wall ? 0.4 : 0)], [w, 0, 0], up, uv);
    if (def.light) {
      const { color, r } = def.light;
      lightSpots.push({ x: item.x, y: item.y + 4, color, r });
      floorGlow(item.x, item.y, r, r * 0.8, new THREE.Color(color).multiplyScalar(0.3));
    }
  }

  let flames: THREE.MeshStandardMaterial | null = null;
  if (!sprites.empty) {
    flames = new THREE.MeshStandardMaterial({
      map: cache.get(scenery.color),
      normalMap: cache.getNormal(scenery.normal),
      emissiveMap: cache.get(scenery.glow),
      emissive: 0xffffff,
      roughness: 0.86,
      metalness: 0.06,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    });
    materials.push(flames);
    addMesh(sprites, flames, true);
  }
  if (!glows.empty) {
    const glowMat = new THREE.MeshBasicMaterial({
      map: cache.get(light.canvas),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      fog: false,
    });
    materials.push(glowMat);
    addMesh(glows, glowMat, false).renderOrder = 6;
  }

  return {
    pillars,
    lightSpots,
    update(time) {
      if (flames) flames.emissiveIntensity = 1.5 + 0.3 * Math.sin(time * 13) + 0.2 * Math.sin(time * 31);
    },
  };
}
