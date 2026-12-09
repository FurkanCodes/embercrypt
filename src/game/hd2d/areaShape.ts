import { TILE_SIZE } from '../roomSize';
import type { RoomState } from '../types';
import { hash } from './emberStamps';

/** How far a corner is cut off or filled in. Half a tile turns a staircase of tiles into a straight slant. */
export const CUT = TILE_SIZE / 2;
/** Areas are drawn in square sections, so the ones out of sight cost nothing. */
export const SECTION_TILES = 16;

export type Inside = (c: number, r: number) => boolean;

/** Which way each corner of a tile points, going round from the north-west. */
export const CORNERS: [dc: -1 | 1, dr: -1 | 1][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/** A corner sticking out, to be cut off. */
export function isCut(inside: Inside, c: number, r: number, [dc, dr]: [number, number]): boolean {
  return inside(c, r) && !inside(c + dc, r) && !inside(c, r + dr);
}

/** The inner corner of a bend, to be filled in. */
export function isFilled(inside: Inside, c: number, r: number, [dc, dr]: [number, number]): boolean {
  return !inside(c, r) && inside(c + dc, r) && inside(c, r + dr) && inside(c + dc, r + dr);
}

/** One upright face of an outline: starts at (x, z), runs along (dx, dz), and faces out. */
export interface Face {
  x: number;
  z: number;
  dx: number;
  dz: number;
  /** The neighbour it looks at; both set when it is a slant. */
  dc: number;
  dr: number;
}

const SIDES = [
  { dc: 0, dr: 1, x: 0, z: 1, rx: 1, rz: 0 },
  { dc: 0, dr: -1, x: 1, z: 0, rx: -1, rz: 0 },
  { dc: 1, dr: 0, x: 1, z: 1, rx: 0, rz: -1 },
  { dc: -1, dr: 0, x: 0, z: 0, rx: 0, rz: 1 },
];

/** The slant across a tile's corner. `out` says whether it faces the corner (a cut) or away from it (a fill). */
function slant(c: number, r: number, [dc, dr]: [number, number], out: boolean): Face {
  const x = (c + (dc > 0 ? 1 : 0)) * TILE_SIZE;
  const z = (r + (dr > 0 ? 1 : 0)) * TILE_SIZE;
  const onRow = [x - dc * CUT, z];
  const onCol = [x, z - dr * CUT];
  // Going from one to the other with the open side on the right-hand side.
  const [from, to] = (dc === dr) === out ? [onRow, onCol] : [onCol, onRow];
  const s = out ? 1 : -1;
  return { x: from[0], z: from[1], dx: to[0] - from[0], dz: to[1] - from[1], dc: dc * s, dr: dr * s };
}

/** Straight faces of a tile towards neighbours outside, shortened where a slant takes over. */
export function straightFaces(inside: Inside, c: number, r: number): Face[] {
  const out: Face[] = [];
  for (const s of SIDES) {
    if (inside(c + s.dc, r + s.dr)) continue;
    const trim = (dir: number) => {
      // The corner at this end, seen from our tile and from the neighbour.
      const along: [number, number] = [s.rx * dir, s.rz * dir];
      const ours: [number, number] = [s.dc + along[0], s.dr + along[1]];
      const theirs: [number, number] = [along[0] - s.dc, along[1] - s.dr];
      return isCut(inside, c, r, ours) || isFilled(inside, c + s.dc, r + s.dr, theirs) ? CUT : 0;
    };
    const [a, b] = [trim(-1), trim(1)];
    const length = TILE_SIZE - a - b;
    if (length <= 0) continue;
    out.push({
      x: (c + s.x) * TILE_SIZE + s.rx * a,
      z: (r + s.z) * TILE_SIZE + s.rz * a,
      dx: s.rx * length,
      dz: s.rz * length,
      dc: s.dc,
      dr: s.dr,
    });
  }
  return out;
}

export function cutFaces(inside: Inside, c: number, r: number): Face[] {
  return CORNERS.filter((k) => isCut(inside, c, r, k)).map((k) => slant(c, r, k, true));
}

export function fillFaces(inside: Inside, c: number, r: number): { corner: [number, number]; face: Face }[] {
  return CORNERS.filter((k) => isFilled(inside, c, r, k)).map((corner) => ({ corner, face: slant(c, r, corner, false) }));
}

const WALKED = new Set<string>(['floor', 'bridge', 'block', 'spike']);

/**
 * Height of a wall tile in an area. The camera looks from the south, so a wall
 * only rises as far as it can without hiding the ground north of it.
 */
export function areaWallHeight(room: RoomState, c: number, r: number): number {
  if (room.tiles[r]?.[c] !== 'wall') return 0;
  for (const [k, low] of [[1, 6], [2, 17], [3, 27]]) {
    if (WALKED.has(room.tiles[r - k]?.[c])) return low + Math.round(hash(r * 31 + c * 17) * 3);
  }
  const patch = hash(Math.floor(r / 2) * 71 + Math.floor(c / 3) * 13);
  const tall = 31 + Math.round(patch * 4) * 3;
  // Ruined walls crumble towards their ends.
  const end = room.tiles[r][c - 1] !== 'wall' || room.tiles[r][c + 1] !== 'wall';
  return end ? 13 + Math.round(patch * 9) : tall;
}

/** The sections of an area that hold anything, as tile ranges. */
export function sectionKey(x: number, z: number): string {
  const size = SECTION_TILES * TILE_SIZE;
  return `${Math.floor(x / size)},${Math.floor(z / size)}`;
}

/** How far below the floor the lake or the lava sea lies. The Crypt has only a dark drop. */
export const SEA_Y = -56;
export const hasSea = (room: RoomState): boolean => room.biome !== 'crypt';
