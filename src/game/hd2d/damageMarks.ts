import * as THREE from 'three';
import { TILE_SIZE } from '../roomSize';
import { SCENERY_CRACK, WALL_HIT, type RoomState, type SceneryKind, type VfxSpawnEvent } from '../types';
import type { Debris } from './debris';
import { hash } from './emberStamps';
import { DARK, makeCanvas, Px, S } from './pixelArt';
import type { Pillar3DRef } from './roomGeometry';
import { areaWallHeight } from './areaShape';
import { getThemeArt } from './themeArt';
import { LEAN } from './themedRoom';

/** Reach at scale 1, and how many of the hits that crack stone each one counts for. */
const BLASTS: Record<string, { reach: number; power: number }> = {
  barrel_explosion: { reach: 68, power: 1 },
  keg_detonation: { reach: 62, power: 1 },
  fireball_blast: { reach: 56, power: 1 },
  fireball_blast_serpent: { reach: 56, power: 1 },
  fireball_blast_phoenix: { reach: 56, power: 1 },
  fireball_blast_meteor: { reach: 66, power: 1.5 },
  cinder_well_burst: { reach: 56, power: 1 },
  pyre_eruption: { reach: 44, power: 1 },
  pyre_ring: { reach: 58, power: 1 },
  cinder_finale: { reach: 62, power: 1.5 },
  wand_flare_nova: { reach: 62, power: 1 },
  marauder_flare_nova: { reach: 62, power: 1 },
  lance_flare_nova: { reach: 62, power: 1 },
  warden_cleave_vortex: { reach: 62, power: 1 },
  seraph_radiant_nova: { reach: 62, power: 1 },
  ember_orb_impact: { reach: 18, power: 0.34 },
};
const CRACKED_AT = 1;
const BADLY_CRACKED_AT = 3;

/** Stone furniture that cracks. */
const STONE = new Set<SceneryKind>(['sarcophagus', 'sarcophagus_open', 'altar', 'knight', 'angel', 'tomb_round', 'tomb_cross', 'tomb_broken']);

/** The oldest shot mark makes way for the newest. Cracks have their own share, so shots never wipe them. */
const MAX_SHOTS = 160;
const MAX_CRACKS = 128;
const MAX_MARKS = MAX_SHOTS + MAX_CRACKS;
const ATLAS = 128;
/** Just off the stone, but behind anything hanging on it. */
const LIFT = 0.15;

type Vec3 = [number, number, number];
type Art = [x: number, y: number, w: number, h: number];

const CHIPS: Art[] = [[0, 74, 16, 13], [18, 74, 16, 13], [36, 74, 16, 13]];
const SCORCHES: Art[] = [[0, 46, 32, 26], [34, 46, 32, 26]];
const CRACKS: Art[] = [[76, 0, 24, 32], [102, 0, 24, 32]];
const BIG_CRACKS: Art[] = [[0, 0, 36, 44], [38, 0, 36, 44]];

/** A hole with pale, freshly broken stone around it. */
function drawChip(p: Px, seed: number): void {
  const x = 7 + Math.round(hash(seed) * 2);
  p.disc(8, 7, 5, 4, S[3]).rect(hash(seed + 1) * 3 + 1, 4, 3, 2, S[3]).rect(11, 7 + hash(seed + 2) * 2, 4, 2, S[3]);
  p.disc(x, 6, 4, 3, DARK).rect(4, 10, 7, 1, S[5]).rect(3, 9, 2, 1, S[5]);
}

/** Soot, thinning out in loose pixels. */
function drawScorch(p: Px, seed: number): void {
  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      const d = Math.hypot((x - p.w / 2) / (p.w / 2), (y - p.h * 0.55) / (p.h * 0.5));
      if (hash(seed + y * 61 + x) > (1 - d) * 1.7) continue;
      p.rect(x, y, 1, 1, d < 0.35 ? DARK : '#191424');
    }
  }
}

/** Jagged arms from one struck point, each with a lit lower edge. */
function drawCrack(p: Px, seed: number, arms: number): void {
  const steps: [x: number, y: number, w: number][] = [];
  for (let a = 0; a < arms; a++) {
    let x = p.w / 2;
    let y = p.h * 0.45;
    const heading = (a / arms) * Math.PI * 2 + hash(seed + a) * 0.9 + 0.5;
    for (let i = 0; x > 1 && y > 1 && x < p.w - 2 && y < p.h - 2 && i < 40; i++) {
      steps.push([x, y, i < 5 ? 2 : 1]);
      const turn = heading + (hash(seed * 13 + a * 41 + (i >> 2)) - 0.5) * 2.2;
      x += Math.cos(turn);
      y += Math.sin(turn);
    }
  }
  for (const [x, y, w] of steps) p.rect(x + 1, y + 1, w, w, S[4]);
  for (const [x, y, w] of steps) p.rect(x, y, w, w, DARK);
}

function buildTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(ATLAS, ATLAS);
  const paint = (arts: Art[], draw: (p: Px, seed: number) => void) =>
    arts.forEach(([x, y, w, h], i) => {
      const px = new Px(w, h);
      draw(px, i * 211 + w);
      ctx.drawImage(px.canvas, x, y);
    });
  paint(CHIPS, drawChip);
  paint(SCORCHES, drawScorch);
  paint(CRACKS, (p, seed) => drawCrack(p, seed, 4));
  paint(BIG_CRACKS, (p, seed) => drawCrack(p, seed, 7));
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A flat patch of stone that can be marked. `right` and `up` have length one. */
interface Surface {
  mid: Vec3;
  right: Vec3;
  up: Vec3;
  w: number;
  h: number;
  column?: Pillar3DRef;
}

interface Target {
  x: number;
  z: number;
  size: number;
  surfaces: Surface[];
}

interface Mark {
  corners: Float32Array;
  column?: Pillar3DRef;
  hidden: boolean;
}

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
const keyOf = (at: { x: number; z: number }) => `${at.x},${at.z}`;

function upright(x: number, y: number, z: number, side: -1 | 0 | 1, w: number, h: number, column?: Pillar3DRef): Surface {
  const mid: Vec3 = side === 0 ? [x, y, z + LIFT] : [x + side * LIFT, y, z];
  return { mid, right: side === 0 ? [1, 0, 0] : [0, 0, -side], up: [0, 1, 0], w, h, column };
}

/**
 * Chips, soot and cracks left on stone. Each player's own machine adds them from effects
 * it already plays, and nothing here changes what blocks whom. All marks share one mesh.
 */
export class DamageMarks {
  private readonly geometry = new THREE.BufferGeometry();
  private readonly position = new THREE.BufferAttribute(new Float32Array(MAX_MARKS * 12), 3);
  private readonly normal = new THREE.BufferAttribute(new Float32Array(MAX_MARKS * 12), 3);
  private readonly uv = new THREE.BufferAttribute(new Float32Array(MAX_MARKS * 8), 2);
  private readonly material = new THREE.MeshStandardMaterial({
    map: buildTexture(),
    alphaTest: 0.5,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  private marks: (Mark | null)[] = new Array(MAX_MARKS).fill(null);
  private nextShot = 0;
  private room: RoomState | null = null;
  private columns: Pillar3DRef[] = [];
  private targets: Target[] = [];
  private readonly damage = new Map<string, { hits: number; slots: number[] }>();

  constructor(
    parent: THREE.Group,
    private readonly debris: Debris
  ) {
    const index: number[] = [];
    for (let i = 0; i < MAX_MARKS * 4; i += 4) index.push(i, i + 1, i + 2, i, i + 2, i + 3);
    this.geometry.setIndex(index);
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('normal', this.normal);
    this.geometry.setAttribute('uv', this.uv);
    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.receiveShadow = true;
    // Always drawn, even when empty, so its shader compiles while the page loads.
    mesh.frustumCulled = false;
    parent.add(mesh);
  }

  /** Call whenever the room's mesh is rebuilt. A room that was only altered keeps its marks. */
  public setRoom(room: RoomState, pillars: Pillar3DRef[], fresh: boolean): void {
    this.room = room;
    this.columns = pillars.filter((p) => p.shaft);
    const standing = new Map(this.columns.map((c) => [keyOf(c), c]));
    if (fresh) this.damage.clear();
    this.marks.forEach((mark, slot) => {
      if (!mark) return;
      if (mark.column) mark.column = standing.get(keyOf(mark.column));
      else if (!fresh) return;
      if (fresh || !mark.column) this.erase(slot);
    });

    this.targets = this.columns.map((c) => {
      const half = c.shaft! / 2;
      const face = (side: -1 | 0 | 1) =>
        upright(c.x + side * half, 19, c.z + (side === 0 ? half : 0), side, c.shaft!, 24, c);
      return { x: c.x, z: c.z, size: 14, surfaces: [face(0), face(-1), face(1)] };
    });
    const scenery = getThemeArt(room.biome)?.scenery;
    for (const { kind, x, y: z, broken } of room.scenery) {
      const rect = scenery?.rects[kind];
      if (!rect || broken || !STONE.has(kind)) continue;
      const boxes = scenery?.solids[kind];
      let surfaces: Surface[];
      if (boxes) {
        const area = (b: (typeof boxes)[number]) => b.w * b.h;
        const b = boxes.reduce((best, box) => (area(box) > area(best) ? box : best));
        // The highest of the broad boxes: a lid, not the plinth or the knight lying on top.
        const broad = Math.max(...boxes.map((box) => box.w * box.d)) * 0.7;
        const lid = boxes.filter((box) => box.w * box.d >= broad).reduce((best, box) => (box.lift + box.h > best.lift + best.h ? box : best));
        // Run the crack over a low carving, but not over tall candles.
        const lidTop = lid.lift + lid.h;
        const top = Math.max(...boxes.map((box) => box.lift + box.h).filter((y) => y <= lidTop + 3));
        surfaces = [
          upright(x + b.x, b.lift + b.h / 2, z - b.back, 0, b.w, b.h),
          { mid: [x + lid.x, top + LIFT, z - lid.back - lid.d / 2], right: [1, 0, 0], up: [0, 0, -1], w: lid.w, h: lid.d },
        ];
      } else {
        // These lean back like every flat prop. Stay well inside the outline.
        const [cos, sin] = [Math.cos(LEAN), Math.sin(LEAN)];
        const up = rect.h * 0.45;
        surfaces = [
          { mid: [x, up * cos + LIFT, z - up * sin + LIFT], right: [1, 0, 0], up: [0, cos, -sin], w: rect.w * 0.45, h: rect.h * 0.4 },
        ];
      }
      this.targets.push({ x, z, size: rect.w / 2, surfaces });
    }
  }

  public onEffect(ev: VfxSpawnEvent): void {
    if (ev.id === WALL_HIT) {
      this.strike(ev.x, ev.y, ev.angle ?? 0);
      return;
    }
    if (ev.id === SCENERY_CRACK) {
      const target = this.targets.find((t) => t.x === ev.x && t.z === ev.y);
      if (target) this.hurt(target, CRACKED_AT);
      return;
    }
    const blast = BLASTS[ev.id];
    if (blast) this.blast(ev.x, ev.y, blast.reach * (ev.scale ?? 1), blast.power);
  }

  /** Hides the marks on any column that is faded out to show a hero behind it. */
  public update(): void {
    this.marks.forEach((mark, slot) => {
      if (!mark?.column) return;
      const hidden = mark.column.material.opacity < 0.95;
      if (hidden === mark.hidden) return;
      mark.hidden = hidden;
      this.writeCorners(slot, hidden ? null : mark.corners);
    });
  }

  private strike(x: number, z: number, angle: number): void {
    const hit = this.findSurface(x, z, angle, 14);
    if (!hit) return;
    const slot = this.nextShot;
    this.nextShot = (this.nextShot + 1) % MAX_SHOTS;
    this.put(slot, hit, pick(CHIPS), (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 5);
    this.debris.fling('chip', 1, hit.mid[0], hit.mid[1], hit.mid[2], 28, -Math.cos(angle) * 0.6, -Math.sin(angle) * 0.6);
  }

  private blast(x: number, z: number, reach: number, power: number): void {
    for (const target of this.targets) {
      if (Math.hypot(target.x - x, target.z - z) <= reach + target.size) this.hurt(target, power);
    }

    // Soot on the closest bit of wall.
    let nearest: Surface | null = null;
    let nearestDist = Infinity;
    for (let i = 0; i < 12 && power >= 1; i++) {
      const hit = this.findSurface(x, z, (i / 12) * Math.PI * 2, reach * 0.75);
      // A column is too narrow for soot, and cracks anyway.
      if (!hit || hit.column) continue;
      const d = Math.hypot(hit.mid[0] - x, hit.mid[2] - z);
      if (d < nearestDist) [nearest, nearestDist] = [hit, d];
    }
    if (!nearest) return;
    const slot = this.nextShot;
    this.nextShot = (this.nextShot + 1) % MAX_SHOTS;
    this.put(slot, nearest, pick(SCORCHES));
  }

  private hurt(target: Target, power: number): void {
    const key = keyOf(target);
    const state = this.damage.get(key) ?? { hits: 0, slots: [] };
    this.damage.set(key, state);
    const before = state.hits;
    state.hits += power;
    const crossed = (level: number) => before < level && state.hits >= level;
    if (!crossed(CRACKED_AT) && !crossed(BADLY_CRACKED_AT)) return;
    const art = state.hits >= BADLY_CRACKED_AT ? BIG_CRACKS : CRACKS;
    target.surfaces.forEach((surface, i) => {
      state.slots[i] ??= this.freeCrack(target);
      if (state.slots[i] >= 0) this.put(state.slots[i], surface, pick(art));
    });
    const [mx, my, mz] = target.surfaces[0].mid;
    this.debris.fling('chip', 6, mx, my, mz + 1, 40, 0, 0.5);
  }

  /** A big area holds more stone than there are cracks, so the farthest damage makes way for new. */
  private freeCrack(near: Target): number {
    const free = this.marks.indexOf(null, MAX_SHOTS);
    if (free >= 0 || !this.room?.area) return free;
    let farthest: Target | null = null;
    let farthestDist = 0;
    for (const t of this.targets) {
      const d = Math.hypot(t.x - near.x, t.z - near.z);
      if (d > farthestDist && this.damage.get(keyOf(t))?.slots.length) [farthest, farthestDist] = [t, d];
    }
    if (!farthest) return -1;
    this.clearCracks(farthest);
    return this.marks.indexOf(null, MAX_SHOTS);
  }

  private clearCracks(at: { x: number; z: number }): void {
    const key = keyOf(at);
    for (const slot of this.damage.get(key)?.slots ?? []) if (slot >= 0) this.erase(slot);
    this.damage.delete(key);
  }

  /** Clears the cracks of something that has been smashed. */
  public remove(x: number, z: number): void {
    const key = keyOf({ x, z });
    this.targets = this.targets.filter((t) => keyOf(t) !== key);
    this.clearCracks({ x, z });
  }

  /** The stone a shot would strike, or null if there is none or it faces away from the camera. */
  private findSurface(x: number, z: number, angle: number, reach: number): Surface | null {
    const { room } = this;
    if (!room) return null;
    const solid = (r: number, c: number) => room.tiles[r]?.[c] === 'wall' || room.tiles[r]?.[c] === 'pillar';
    const tile = (v: number) => Math.floor(v / TILE_SIZE);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    if (solid(tile(z), tile(x))) return null;
    for (let d = 1; d <= reach; d++) {
      const [px, pz] = [x + cos * d, z + sin * d];
      const [r, c] = [tile(pz), tile(px)];
      if (!solid(r, c)) continue;
      const fromRow = tile(pz - sin);
      const fromCol = tile(px - cos);
      const south = fromRow > r && !solid(r + 1, c);
      if (!south && fromCol === c) return null;
      const side = south ? 0 : fromCol < c ? -1 : 1;
      if (room.tiles[r][c] === 'pillar') {
        const column = this.columns.find((p) => Math.abs(p.x - px) <= TILE_SIZE && Math.abs(p.z - pz) <= TILE_SIZE);
        if (!column) return null;
        const half = column.shaft! / 2;
        const at = (v: number, mid: number) => clamp(v, mid - half + 4, mid + half - 4);
        return side === 0
          ? upright(at(px, column.x), 13, column.z + half, 0, 8, 10, column)
          : upright(column.x + side * half, 13, at(pz, column.z), side, 8, 10, column);
      }
      // As much wall as runs on either side of the point, up to a tile each way.
      const open = (k: number) => (side === 0 ? solid(r, c + k) && !solid(r + 1, c + k) : solid(r + k, c) && !solid(r + k, c + side));
      // An area's walls slant at every corner and many are low, so only mark the middle of a straight, tall run.
      if (room.area && (!open(-1) || !open(1) || areaWallHeight(room, c, r) < 20)) return null;
      const start = (side === 0 ? c : r) * TILE_SIZE;
      const lo = start - (open(-1) && !room.area ? TILE_SIZE : 0);
      const hi = start + TILE_SIZE + (open(1) && !room.area ? TILE_SIZE : 0);
      const along = clamp(side === 0 ? px : pz, lo + 8, hi - 8);
      return side === 0
        ? upright(along, 10, (r + 1) * TILE_SIZE, 0, 16, 18)
        : upright((c + (side > 0 ? 1 : 0)) * TILE_SIZE, 10, along, side, 16, 18);
    }
    return null;
  }

  /** Draws `art` on a surface, cut to fit it. */
  private put(slot: number, s: Surface, [ax, ay, aw, ah]: Art, shiftX = 0, shiftY = 0): void {
    const w = Math.min(aw / 2, s.w);
    const h = Math.min(ah / 2, s.h);
    const dx = clamp(shiftX, (w - s.w) / 2, (s.w - w) / 2);
    const dy = clamp(shiftY, (h - s.h) / 2, (s.h - h) / 2);
    const corners = new Float32Array(12);
    const normal = new THREE.Vector3(...s.right).cross(new THREE.Vector3(...s.up));
    const flip = Math.random() < 0.5 ? -1 : 1;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], i) => {
      for (let k = 0; k < 3; k++) {
        corners[i * 3 + k] = s.mid[k] + s.right[k] * (dx + (a * w) / 2) + s.up[k] * (dy + (b * h) / 2);
      }
      this.normal.setXYZ(slot * 4 + i, normal.x, normal.y, normal.z);
      this.uv.setXY(slot * 4 + i, (ax + aw / 2 + a * flip * w) / ATLAS, 1 - (ay + ah / 2 - b * h) / ATLAS);
    });
    this.normal.needsUpdate = true;
    this.uv.needsUpdate = true;
    const hidden = (s.column?.material.opacity ?? 1) < 0.95;
    this.marks[slot] = { corners, column: s.column, hidden };
    this.writeCorners(slot, hidden ? null : corners);
  }

  private erase(slot: number): void {
    this.marks[slot] = null;
    this.writeCorners(slot, null);
  }

  /** With no corners, the mark shrinks to nothing. */
  private writeCorners(slot: number, corners: Float32Array | null): void {
    const array = this.position.array as Float32Array;
    if (corners) array.set(corners, slot * 12);
    else array.fill(0, slot * 12, slot * 12 + 12);
    this.position.needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.map?.dispose();
    this.material.dispose();
  }
}
