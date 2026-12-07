import { PALETTE } from './palette';
import type { Scenery, SceneryKind, TileKind } from './types';

const TILE = 16;

export interface SceneryLight {
  color: string;
  /** Radius of the glow on the floor. */
  r: number;
}

export interface SceneryDef {
  /** Tiles across. Each piece is one tile deep. */
  tiles: number;
  /** Blocks walking. Shots still fly over it. */
  solid: boolean;
  /** Hangs on the south face of a wall. */
  wall?: boolean;
  light?: SceneryLight;
}

export const SCENERY: Record<SceneryKind, SceneryDef> = {
  sarcophagus: { tiles: 2, solid: true },
  sarcophagus_open: { tiles: 2, solid: true },
  altar: { tiles: 2, solid: true, light: { color: PALETTE.EMBER, r: 34 } },
  knight: { tiles: 1, solid: true },
  angel: { tiles: 1, solid: true },
  bookshelf: { tiles: 2, solid: true },
  stump: { tiles: 1, solid: true },
  dead_tree: { tiles: 1, solid: true },
  fence: { tiles: 1, solid: true },
  tomb_round: { tiles: 1, solid: true },
  tomb_cross: { tiles: 1, solid: true },
  tomb_broken: { tiles: 1, solid: true },
  candelabra: { tiles: 1, solid: true, light: { color: PALETTE.EMBER, r: 38 } },
  candles: { tiles: 1, solid: false, light: { color: PALETTE.EMBER, r: 26 } },
  bones: { tiles: 1, solid: false },
  skulls: { tiles: 1, solid: false },
  rubble: { tiles: 1, solid: false },
  banner: { tiles: 1, solid: false, wall: true },
  chains: { tiles: 1, solid: false, wall: true },
  moonbeam: { tiles: 1, solid: false },
};

/** [kind, column, row]; for wall pieces, the wall's own row. */
export type SceneryPlacement = [kind: SceneryKind, col: number, row: number];

/** Adds scenery to a room and marks the tiles it blocks. Pieces that don't fit are left out. */
export function placeScenery(tiles: TileKind[][], placements: SceneryPlacement[]): Scenery[] {
  const out: Scenery[] = [];
  for (const [kind, col, row] of placements) {
    const def = SCENERY[kind];
    const cells = Array.from({ length: def.tiles }, (_, i) => col + i);
    const ground: TileKind = def.wall ? 'wall' : 'floor';
    if (kind !== 'moonbeam' && cells.some((c) => tiles[row]?.[c] !== ground)) continue;
    if (def.solid) for (const c of cells) tiles[row][c] = 'block';
    out.push({ kind, x: (col + def.tiles / 2) * TILE, y: (row + 1) * TILE - (def.wall ? 0 : 3) });
  }
  return out;
}
