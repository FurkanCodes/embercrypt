import * as THREE from 'three';
import { LAVA, WATER } from '../floorKinds';
import { TILE_SIZE } from '../rooms';
import { SCENERY } from '../scenery';
import type { RoomState, SceneryKind } from '../types';
import { hash } from './emberStamps';
import type { AtlasRect, MasonryAtlas, MasonryPart, PropEdge, SceneryAtlas } from './pixelArt';
import type { Pillar3DRef } from './roomGeometry';
import type { ThemeArt } from './themeArt';
import type { BiomeLightSpot, ThreeTextureCache } from './textures';

const WALL_H = 28;
/** Nothing stands behind the far wall, so it can be tall without hiding anyone. */
const FAR_WALL_H = 42;
const NEAR_WALL_H = 7;
const CORNICE_H = 3;
const SHAFT_W = 20;
/** Matches the lean of characters and props, so all sprites sort the same way. */
export const LEAN = 0.42;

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

  /** A four-cornered patch that need not be flat or square; `uv` holds a pair per corner. */
  public patch(corners: Vec3[], uv: [number, number][]): void {
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) {
      const [p, q, r] = [corners[a], corners[b], corners[c]].map((v) => new THREE.Vector3(...v));
      const n = q.clone().sub(p).cross(r.clone().sub(p));
      // A ring closed to a point leaves one triangle of each pair with no area.
      if (n.lengthSq() < 1e-6) continue;
      n.normalize();
      const base = this.positions.length / 3;
      for (const i of [a, b, c]) {
        this.positions.push(...corners[i]);
        this.normals.push(n.x, n.y, n.z);
        this.uvs.push(...uv[i]);
      }
      this.index.push(base, base + 1, base + 2);
    }
  }

  /** Corners so far. */
  public get size(): number {
    return this.positions.length / 3;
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

/** Gives a leaning card a body: its outline carried straight back by `depth`. */
function addThickness(batch: QuadBatch, edges: PropEdge[], x: number, z: number, depth: number): void {
  const back: Vec3 = [0, 0, -depth];
  for (const e of edges) {
    const rise = e.y * Math.cos(LEAN);
    const at: Vec3 = [x + e.x, rise, z - e.y * Math.sin(LEAN)];
    const along: Vec3 = [0, e.length * Math.cos(LEAN), -e.length * Math.sin(LEAN)];
    if (e.side === 'top') batch.add(at, [e.length, 0, 0], back, e.uv);
    else if (e.side === 'right') batch.add(at, back, along, e.uv);
    else batch.add([at[0], at[1], at[2] - depth], [0, 0, depth], along, e.uv);
  }
}

/** Stretches each part's skin over its cross-sections, standing at (x, z). */
function addModel(batch: QuadBatch, parts: NonNullable<SceneryAtlas['models'][SceneryKind]>, x: number, z: number): void {
  for (const { uv, sections } of parts) {
    const [u0, v0, u1, v1] = uv;
    for (let s = 0; s < sections.length - 1; s++) {
      const [near, far] = [sections[s], sections[s + 1]];
      for (let k = 0; k < near.length - 1; k++) {
        const place = ([px, py, pz]: Vec3): Vec3 => [x + px, py, z + pz];
        const across = (i: number) => u0 + ((u1 - u0) * i) / (near.length - 1);
        const along = (i: number) => v0 + ((v1 - v0) * i) / (sections.length - 1);
        batch.patch(
          [near[k], near[k + 1], far[k + 1], far[k]].map(place),
          [[across(k), along(s)], [across(k + 1), along(s)], [across(k + 1), along(s + 1)], [across(k), along(s + 1)]]
        );
      }
    }
  }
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

/** Shrinks some of a mesh's faces to nothing, sending only those to the graphics card. */
function collapse(mesh: THREE.Mesh | undefined, [from, to]: [number, number]): void {
  if (!mesh || from === to) return;
  const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  position.array.fill(0, from * 3, to * 3);
  position.addUpdateRange(from * 3, (to - from) * 3);
  position.needsUpdate = true;
}

export interface ThemedRoomParts {
  pillars: Pillar3DRef[];
  lightSpots: BiomeLightSpot[];
  /** Takes a piece of scenery out of the mesh and returns the light it gave, if any. */
  breakScenery: (index: number) => BiomeLightSpot | undefined;
  /** Makes lights flicker and water move. */
  update: (time: number) => void;
}

/** Builds a room's walls, columns and scenery from its theme's drawings. */
export function buildThemedRoom(
  room: RoomState,
  art: ThemeArt,
  cache: ThreeTextureCache,
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): ThemedRoomParts {
  const { masonry, scenery, light, ripples } = art;
  const skylight = new THREE.Color(art.skylight);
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
        addBox(batch, masonry.uv, x, z, SHAFT_W, 7, 31, 'shaft');
        addBox(batch, masonry.uv, x, z, 25, 31, 34, 'cornice');
        addBox(batch, masonry.uv, x, z, 29, 34, 37, 'cornice');
      } else {
        addBox(batch, masonry.uv, x, z, 15, 0, 4, 'cornice');
        addBox(batch, masonry.uv, x, z, 12, 4, 9 + Math.round(hash(r * 9 + c) * 7), 'shaft');
      }
      const material = stone(true);
      addMesh(batch, material, true);
      pillars.push({ x, z, material, shaft: whole ? SHAFT_W : undefined });
    }
  }

  const sprites = new QuadBatch();
  const glows = new QuadBatch();
  const water = new QuadBatch();
  const glint = skylight.clone().multiplyScalar(0.28);
  const lavaGlint = new THREE.Color('#ff8c2b').multiplyScalar(0.5);
  for (let r = 0; r < room.rows; r++) {
    for (let c = 0; c < room.cols; c++) {
      const fv = room.floorVariants[r]?.[c];
      if ((fv !== WATER && fv !== LAVA) || room.tiles[r][c] === 'wall') continue;
      const at: Vec3 = [c * TILE_SIZE, 0.3, (r + 1) * TILE_SIZE];
      water.add(
        at,
        [TILE_SIZE, 0, 0],
        [0, 0, -TILE_SIZE],
        ripples.pool(hash(r * 41 + c * 7)),
        fv === LAVA ? lavaGlint : glint
      );
    }
  }
  const lightSpots: BiomeLightSpot[] = [];
  const floorGlow = (x: number, z: number, rx: number, rz: number, color: THREE.Color) =>
    glows.add([x - rx, 0.4, z + rz], [rx * 2, 0, 0], [0, 0, -rz * 2], light.pool, color);

  /** What each breakable piece added, so it can be taken away without rebuilding the room. */
  const parts = new Map<number, { sprites: [number, number]; glows: [number, number]; spot?: BiomeLightSpot }>();
  for (const [i, item] of room.scenery.entries()) {
    if (item.broken) continue;
    const start = [sprites.size, glows.size];
    if (item.kind === 'moonbeam') {
      floorGlow(item.x, item.y, 40, 26, skylight.clone().multiplyScalar(0.2));
      glows.add([item.x - 24, 0.5, item.y], [48, 0, 0], [40, 110, -34], light.shaft, skylight.clone().multiplyScalar(0.12));
      lightSpots.push({ x: item.x, y: item.y, color: art.skylight, r: 34 });
      continue;
    }
    const def = SCENERY[item.kind];
    const rect = scenery.rects[item.kind];
    if (!rect) continue;
    const { uv, w, h } = rect;
    const model = scenery.models[item.kind];
    if (model) addModel(sprites, model, item.x, item.y);
    for (const box of scenery.solids[item.kind] ?? []) {
      const x0 = item.x + box.x - box.w / 2;
      const x1 = x0 + box.w;
      const front = item.y - box.back;
      const rear = front - box.d;
      const up: Vec3 = [0, box.h, 0];
      sprites.add([x0, box.lift, front], [box.w, 0, 0], up, box.front);
      sprites.add([x1, box.lift, front], [0, 0, -box.d], up, box.side);
      sprites.add([x0, box.lift, rear], [0, 0, box.d], up, box.side);
      sprites.add([x0, box.lift + box.h, front], [box.w, 0, 0], [0, 0, -box.d], box.top);
    }
    const y = def.wall && !def.pours ? (item.y === TILE_SIZE ? 10 : 2) : 0;
    const up: Vec3 = def.wall ? [0, h, 0] : [0, h * Math.cos(LEAN), -h * Math.sin(LEAN)];
    if (!model && !scenery.solids[item.kind]) {
      sprites.add([item.x - w / 2, y, item.y + (def.wall ? 0.4 : 0)], [w, 0, 0], up, uv);
      // Hanging pieces stay flat on their wall.
      if (!def.wall) addThickness(sprites, scenery.edges[item.kind] ?? [], item.x - w / 2, item.y, def.depth ?? Math.min(3, w / 6));
    }
    if (def.pours) {
      water.add([item.x - 4.5, 1, item.y + 0.6], [9, 0, 0], [0, 18, 0], ripples.fall, skylight.clone().multiplyScalar(0.6));
    }
    if (def.light) {
      const { color, r } = def.light;
      lightSpots.push({ x: item.x, y: item.y + 4, color, r });
      floorGlow(item.x, item.y, r, r * 0.8, new THREE.Color(color).multiplyScalar(0.3));
    }
    if (def.breaks) {
      parts.set(i, {
        sprites: [start[0], sprites.size],
        glows: [start[1], glows.size],
        spot: def.light && lightSpots[lightSpots.length - 1],
      });
    }
  }

  let flames: THREE.MeshStandardMaterial | null = null;
  let spriteMesh: THREE.Mesh | undefined;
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
    spriteMesh = addMesh(sprites, flames, true);
  }
  const addLight = (batch: QuadBatch, map: THREE.Texture) => {
    if (batch.empty) return undefined;
    const mat = new THREE.MeshBasicMaterial({
      map,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      fog: false,
    });
    materials.push(mat);
    const mesh = addMesh(batch, mat, false);
    mesh.renderOrder = 6;
    return mesh;
  };
  const rippleMap = cache.get(ripples.canvas);
  addLight(water, rippleMap);
  const glowMesh = addLight(glows, cache.get(light.canvas));

  return {
    pillars,
    lightSpots,
    breakScenery(index) {
      const part = parts.get(index);
      if (!part) return undefined;
      collapse(spriteMesh, part.sprites);
      collapse(glowMesh, part.glows);
      return part.spot;
    },
    update(time) {
      rippleMap.offset.x = (Math.floor(time * 5) % ripples.frames) / ripples.frames;
      if (!flames) return;
      flames.emissiveIntensity = art.slowGlow
        ? 1.15 + 0.25 * Math.sin(time * 1.6)
        : 1.5 + 0.3 * Math.sin(time * 13) + 0.2 * Math.sin(time * 31);
    },
  };
}
