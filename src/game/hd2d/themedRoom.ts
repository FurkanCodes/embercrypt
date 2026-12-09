import * as THREE from 'three';
import { LAVA, WATER } from '../floorKinds';
import { TILE_SIZE } from '../roomSize';
import { SCENERY } from '../scenery';
import type { RoomState, SceneryKind } from '../types';
import { hash } from './emberStamps';
import { areaWallHeight, CORNERS, CUT, cutFaces, Face, fillFaces, isCut, sectionKey, straightFaces, hasSea, SEA_Y } from './areaShape';
import type { MasonryAtlas, MasonryPart, PropEdge, SceneryAtlas } from './pixelArt';
import { addBox, QuadBatch, SIDES, Vec3 } from './quadBatch';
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

/** An area's walls: slanted corners, and tops at many heights. One batch per section. */
function buildAreaWalls(room: RoomState, uv: MasonryAtlas['uv']): Map<string, QuadBatch> {
  const batches = new Map<string, QuadBatch>();
  const isWall = (c: number, r: number) => room.tiles[r]?.[c] === 'wall';
  const heightAt = (c: number, r: number) => areaWallHeight(room, c, r);
  for (let r = 0; r < room.rows; r++) {
    for (let c = 0; c < room.cols; c++) {
      const wall = isWall(c, r);
      const fills = fillFaces(isWall, c, r);
      if (!wall && fills.length === 0) continue;
      const x = c * TILE_SIZE;
      const z = r * TILE_SIZE;
      const key = sectionKey(x, z);
      const batch = batches.get(key) ?? new QuadBatch();
      batches.set(key, batch);
      const raise = (f: Pick<Face, 'x' | 'z' | 'dx' | 'dz'>, from: number, h: number) => {
        const across = Math.min(1, Math.hypot(f.dx, f.dz) / TILE_SIZE);
        const part = (y0: number, y1: number, name: MasonryPart, v0: number, v1: number) => {
          if (y1 <= y0) return;
          const [u0, b, u1, t] = uv[name];
          batch.add([f.x, y0, f.z], [f.dx, 0, f.dz], [0, y1 - y0, 0], [u0, b + (t - b) * v0, u0 + (u1 - u0) * across, b + (t - b) * v1]);
        };
        const top = h - CORNICE_H;
        const main = Math.min(top, WALL_H);
        part(from, main, pickFace(r, c), from / WALL_H, main / WALL_H);
        part(Math.max(from, WALL_H), top, 'brickB', 0.3, 0.3 + (top - WALL_H) / WALL_H);
        part(Math.max(from, top), h, 'cornice', 0, 1);
      };

      if (wall) {
        const h = heightAt(c, r);
        const outline = CORNERS.flatMap((k, i): [number, number][] => {
          const px = x + (k[0] > 0 ? TILE_SIZE : 0);
          const pz = z + (k[1] > 0 ? TILE_SIZE : 0);
          if (!isCut(isWall, c, r, k)) return [[px, pz]];
          const ends: [number, number][] = [[px, pz - k[1] * CUT], [px - k[0] * CUT, pz]];
          return i % 2 ? ends.reverse() : ends;
        });
        batch.level(outline, h, x, z, uv.top);
        for (const f of [...straightFaces(isWall, c, r), ...cutFaces(isWall, c, r)]) raise(f, 0, h);
        for (const s of SIDES) {
          const from = heightAt(c + s.dc, r + s.dr);
          if (from === 0 || from >= h) continue;
          raise({ x: x + s.x * TILE_SIZE, z: z + s.z * TILE_SIZE, dx: s.rx * TILE_SIZE, dz: s.rz * TILE_SIZE }, from, h);
        }
      }
      for (const { corner: [dc, dr], face } of fills) {
        const sideH = heightAt(c + dc, r);
        const rowH = heightAt(c, r + dr);
        const h = Math.max(sideH, rowH);
        const px = x + (dc > 0 ? TILE_SIZE : 0);
        const pz = z + (dr > 0 ? TILE_SIZE : 0);
        const tri: [number, number][] = [[px, pz], [px - dc * CUT, pz], [px, pz - dr * CUT]];
        batch.level(dc === dr ? tri : [tri[0], tri[2], tri[1]], h, x, z, uv.top);
        raise(face, 0, h);
        // The back of the wedge shows above whichever neighbour is lower.
        if (sideH < h) raise(dc > 0 ? { x: px, z: pz - (dr < 0 ? -CUT : 0), dx: 0, dz: -CUT } : { x: px, z: pz - (dr < 0 ? 0 : CUT), dx: 0, dz: CUT }, sideH, h);
        if (rowH < h) raise(dr > 0 ? { x: px - (dc > 0 ? CUT : 0), z: pz, dx: CUT, dz: 0 } : { x: px + (dc > 0 ? 0 : CUT), z: pz, dx: -CUT, dz: 0 }, rowH, h);
      }
    }
  }
  return batches;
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
    // Now, while every piece is still standing: smashed ones shrink to a far corner of the world.
    geo.computeBoundingSphere();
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

  const walls = room.area ? [...buildAreaWalls(room, masonry.uv).values()] : [buildWalls(room, masonry.uv)];
  const wallStone = stone(false);
  for (const batch of walls) if (!batch.empty) addMesh(batch, wallStone, true);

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

  /** A room's scenery is one section; an area has many. */
  const sections = new Map<string, { sprites: QuadBatch; glows: QuadBatch; spriteMesh?: THREE.Mesh; glowMesh?: THREE.Mesh }>();
  const sectionAt = (x: number, z: number) => {
    const key = room.area ? sectionKey(x, z) : '';
    let section = sections.get(key);
    if (!section) sections.set(key, (section = { sprites: new QuadBatch(), glows: new QuadBatch() }));
    return section;
  };
  const water = new QuadBatch();
  const glint = skylight.clone().multiplyScalar(0.28);
  const lavaGlint = new THREE.Color('#ff8c2b').multiplyScalar(0.5);
  for (let r = 0; r < room.rows; r++) {
    for (let c = 0; c < room.cols; c++) {
      const fv = room.floorVariants[r]?.[c];
      if (room.area && hasSea(room) && room.tiles[r][c] === 'chasm') {
        const pick = hash(r * 53 + c * 29);
        if (pick < 0.12) water.add([c * TILE_SIZE, SEA_Y + 0.5, (r + 1) * TILE_SIZE], [TILE_SIZE * 2, 0, 0], [0, 0, -TILE_SIZE * 2], ripples.pool(pick / 0.12), glint);
        continue;
      }
      if ((fv !== WATER && fv !== LAVA) || room.tiles[r][c] === 'wall') continue;
      const at: Vec3 = [c * TILE_SIZE, 0.3, (r + 1) * TILE_SIZE];
      water.add(
        at,
        [TILE_SIZE, 0, 0],
        [0, 0, -TILE_SIZE],
        ripples.pool(hash(r * 41 + c * 7)),
        fv === LAVA ? lavaGlint : glint
      );
      // A stream that reaches the edge pours over it.
      if (room.area && room.tiles[r + 1]?.[c] === 'chasm') {
        const color = fv === LAVA ? lavaGlint : skylight.clone().multiplyScalar(0.5);
        for (const y of [SEA_Y, SEA_Y / 2]) water.add([c * TILE_SIZE, y, (r + 1) * TILE_SIZE + 0.6], [TILE_SIZE, 0, 0], [0, -SEA_Y / 2, 0], ripples.fall, color);
      }
    }
  }
  const lightSpots: BiomeLightSpot[] = [];
  const floorGlow = (glows: QuadBatch, x: number, z: number, rx: number, rz: number, color: THREE.Color) =>
    glows.add([x - rx, 0.4, z + rz], [rx * 2, 0, 0], [0, 0, -rz * 2], light.pool, color);

  /** What each breakable piece added, so it can be taken away without rebuilding the room. */
  const parts = new Map<number, { section: ReturnType<typeof sectionAt>; sprites: [number, number]; glows: [number, number]; spot?: BiomeLightSpot }>();
  for (const [i, item] of room.scenery.entries()) {
    if (item.broken) continue;
    const section = sectionAt(item.x, item.y);
    const { sprites, glows } = section;
    const start = [sprites.size, glows.size];
    if (item.kind === 'moonbeam') {
      floorGlow(glows, item.x, item.y, 40, 26, skylight.clone().multiplyScalar(0.2));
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
      floorGlow(glows, item.x, item.y, r, r * 0.8, new THREE.Color(color).multiplyScalar(0.3));
    }
    if (def.breaks) {
      parts.set(i, {
        section,
        sprites: [start[0], sprites.size],
        glows: [start[1], glows.size],
        spot: def.light && lightSpots[lightSpots.length - 1],
      });
    }
  }

  let flames: THREE.MeshStandardMaterial | null = null;
  const drawn = [...sections.values()];
  if (drawn.some((s) => !s.sprites.empty)) {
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
    for (const s of drawn) if (!s.sprites.empty) s.spriteMesh = addMesh(s.sprites, flames, true);
  }
  const lightMaterial = (map: THREE.Texture) => {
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
    return mat;
  };
  const addLight = (batch: QuadBatch, mat: THREE.Material) => {
    if (batch.empty) return undefined;
    const mesh = addMesh(batch, mat, false);
    mesh.renderOrder = 6;
    return mesh;
  };
  const rippleMap = cache.get(ripples.canvas);
  addLight(water, lightMaterial(rippleMap));
  const glowMaterial = lightMaterial(cache.get(light.canvas));
  for (const s of drawn) s.glowMesh = addLight(s.glows, glowMaterial);

  return {
    pillars,
    lightSpots,
    breakScenery(index) {
      const part = parts.get(index);
      if (!part) return undefined;
      collapse(part.section.spriteMesh, part.sprites);
      collapse(part.section.glowMesh, part.glows);
      return part.spot;
    },
    update(time) {
      rippleMap.offset.x = (Math.floor(time * 5) % ripples.frames) / ripples.frames;
      glowMaterial.opacity = art.slowGlow
        ? 0.9 + 0.1 * Math.sin(time * 1.6)
        : 0.92 + 0.08 * Math.sin(time * 6.5);
      if (!flames) return;
      flames.emissiveIntensity = art.slowGlow
        ? 1.15 + 0.25 * Math.sin(time * 1.6)
        : 1.5 + 0.3 * Math.sin(time * 13) + 0.2 * Math.sin(time * 31);
    },
  };
}
