import rawRooms from './data/rooms.json';
import { BROKEN, CARPET, MOSAIC, SOIL } from './floorKinds';
import { SCENERY, SceneryPlacement } from './scenery';
import type { EnemyKind, PropKind, TileKind } from './types';

export type CraftedProp = [kind: Extract<PropKind, 'torch' | 'barrel' | 'urn' | 'crate'>, col: number, row: number];

export interface CraftedWave {
  /** Preferred enemies; kinds the floor hasn't unlocked yet are skipped. */
  kinds: EnemyKind[];
  spots: [col: number, row: number][];
}

export interface CraftedRoom {
  name: string;
  /** One character per tile: the codes in CHAR_TILE_MAP, plus those in FLOOR_CHARS. */
  rows: string[];
  scenery: SceneryPlacement[];
  props: CraftedProp[];
  waves: CraftedWave[];
}

const { rooms, dressing } = rawRooms as unknown as {
  rooms: CraftedRoom[];
  dressing: Record<string, SceneryPlacement[]>;
};

const FLOOR_CHARS: Record<string, number> = { ':': SOIL, '*': MOSAIC, '%': BROKEN, ',': CARPET };

/** Scenery for the crypt's generated rooms, such as the shop and the boss arena. */
export function getDressing(templateName: string): SceneryPlacement[] {
  return dressing[templateName] ?? [];
}

function mirror(room: CraftedRoom): CraftedRoom {
  const cols = room.rows[0].length;
  return {
    ...room,
    rows: room.rows.map((row) => [...row].reverse().join('')),
    scenery: room.scenery.map(([kind, c, r]) => [kind, cols - c - SCENERY[kind].tiles, r]),
    props: room.props.map(([kind, c, r]) => [kind, cols - 1 - c, r]),
    waves: room.waves.map((w) => ({ ...w, spots: w.spots.map(([c, r]) => [cols - 1 - c, r]) })),
  };
}

let firstRoom = 0;

/** Every room of a floor is a different one, and each may come up mirrored. */
export function pickCraftedRoom(roomIndex: number): CraftedRoom {
  if (roomIndex === 0) firstRoom = Math.floor(Math.random() * rooms.length);
  const room = rooms[(firstRoom + roomIndex) % rooms.length];
  return Math.random() < 0.5 ? room : mirror(room);
}

/** Copies the room's floor plan into `tiles` and `floorVariants`. */
export function layCraftedRoom(
  room: CraftedRoom,
  tiles: TileKind[][],
  floorVariants: number[][],
  tileKinds: Record<string, TileKind>
): void {
  room.rows.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      tiles[r][c] = tileKinds[ch] ?? 'floor';
      if (ch in FLOOR_CHARS) floorVariants[r][c] = FLOOR_CHARS[ch];
    });
  });
}
