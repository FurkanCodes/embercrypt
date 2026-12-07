import { PALETTE } from './palette';
import type { Scenery, SceneryKind, TileKind } from './types';

const TILE = 16;
/** Deep enough that a room full of mushrooms doesn't wash out. */
const SPORE = '#1fa596';
const LAMP = '#e0863a';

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
  /** Water pours down its front. */
  pours?: boolean;
  light?: SceneryLight;
  /** Thickness in world units, when the one worked out from its width looks wrong. */
  depth?: number;
}

export const SCENERY: Record<SceneryKind, SceneryDef> = {
  sarcophagus: { tiles: 2, solid: true },
  sarcophagus_open: { tiles: 2, solid: true },
  altar: { tiles: 2, solid: true, light: { color: PALETTE.EMBER, r: 34 } },
  knight: { tiles: 1, solid: true },
  angel: { tiles: 1, solid: true },
  bookshelf: { tiles: 2, solid: true },
  stump: { tiles: 1, solid: true },
  dead_tree: { tiles: 1, solid: true, depth: 3 },
  fence: { tiles: 1, solid: true, depth: 2 },
  tomb_round: { tiles: 1, solid: true },
  tomb_cross: { tiles: 1, solid: true },
  tomb_broken: { tiles: 1, solid: true },
  candelabra: { tiles: 1, solid: true, depth: 3, light: { color: PALETTE.EMBER, r: 38 } },
  candles: { tiles: 1, solid: false, depth: 2, light: { color: PALETTE.EMBER, r: 26 } },
  bones: { tiles: 1, solid: false, depth: 1.5 },
  skulls: { tiles: 1, solid: false, depth: 3 },
  rubble: { tiles: 1, solid: false, depth: 3 },
  banner: { tiles: 1, solid: false, wall: true },
  chains: { tiles: 1, solid: false, wall: true },
  moonbeam: { tiles: 1, solid: false },
  glowcaps: { tiles: 1, solid: false, light: { color: SPORE, r: 30 } },
  giant_cap: { tiles: 1, solid: true, light: { color: SPORE, r: 48 } },
  wall_caps: { tiles: 1, solid: false, wall: true, light: { color: SPORE, r: 28 } },
  minecart: { tiles: 2, solid: true },
  mine_post: { tiles: 1, solid: true },
  crystals: { tiles: 1, solid: true, light: { color: PALETTE.VIOLET, r: 40 } },
  lantern: { tiles: 1, solid: true, light: { color: LAMP, r: 40 } },
  ribcage: { tiles: 2, solid: true },
  coffin: { tiles: 1, solid: true },
  tools: { tiles: 1, solid: false, depth: 1.5 },
  waterfall: { tiles: 1, solid: false, wall: true, pours: true },
  roots: { tiles: 1, solid: false, wall: true },
  root_knot: { tiles: 1, solid: true },
  saint: { tiles: 1, solid: true },
  boat: { tiles: 2, solid: true },
  boulders: { tiles: 1, solid: false },
  stalagmite: { tiles: 1, solid: true },
  forge: { tiles: 2, solid: true, light: { color: '#d95a22', r: 34 } },
  anvil: { tiles: 1, solid: true },
  crucible: { tiles: 1, solid: true, light: { color: '#d95a22', r: 28 } },
  bellows: { tiles: 1, solid: true },
  weapon_rack: { tiles: 2, solid: true },
  slag_heap: { tiles: 1, solid: true },
  lava_cracks: { tiles: 1, solid: false, depth: 0.5, light: { color: '#b83c18', r: 20 } },
  idol: { tiles: 2, solid: true, light: { color: '#c9431e', r: 28 } },
  pyre_brazier: { tiles: 1, solid: true, light: { color: '#d95a22', r: 32 } },
  obelisk: { tiles: 1, solid: true, light: { color: '#c9431e', r: 24 } },
  fire_altar: { tiles: 2, solid: true, light: { color: '#c9431e', r: 30 } },
  obsidian_spire: { tiles: 1, solid: true },
  iron_cage: { tiles: 1, solid: true },
  chain_post: { tiles: 1, solid: true, depth: 3 },
  lava_fall: { tiles: 1, solid: false, wall: true, pours: true, light: { color: '#d95a22', r: 32 } },
  cult_banner: { tiles: 1, solid: false, wall: true },
  furnace_grate: { tiles: 1, solid: false, wall: true, light: { color: '#c9431e', r: 26 } },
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
