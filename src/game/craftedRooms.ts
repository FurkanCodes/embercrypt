import rawRooms from './data/rooms.json';
import { BROKEN, CARPET, LAVA, MOSAIC, SOIL, WATER } from './floorKinds';
import { SCENERY, SceneryPlacement } from './scenery';
import type { BiomeId, EnemyKind, PropKind, TileKind } from './types';

export type CraftedPropKind = Extract<PropKind, 'torch' | 'barrel' | 'urn' | 'crate'>;
export type CraftedProp = [kind: CraftedPropKind, col: number, row: number];

export interface CraftedWave {
  /** Preferred enemies; kinds the floor hasn't unlocked yet are skipped. */
  kinds: EnemyKind[];
  spots: [col: number, row: number][];
}

/** Safe rooms are the market and the shrine. The title room is the one behind the main menu. */
export type RoomUse = 'fight' | 'boss' | 'safe' | 'title';

/** Made in the studio's Level Designer and stored in data/rooms.json. */
export interface CraftedRoom {
  name: string;
  theme: BiomeId;
  use: RoomUse;
  /** Drafts stay out of the game. */
  draft?: boolean;
  /** One character per tile: the codes in CHAR_TILE_MAP, plus those in FLOOR_CHARS. */
  rows: string[];
  scenery: SceneryPlacement[];
  props: CraftedProp[];
  waves: CraftedWave[];
}

export const CRAFTED_ROOMS = rawRooms.rooms as unknown as CraftedRoom[];

/** Fights before each boss. */
const FIGHTS_PER_FLOOR = 3;

export const FLOOR_CHARS: Record<string, number> = { ':': SOIL, '*': MOSAIC, '%': BROKEN, ',': CARPET, w: WATER, l: LAVA };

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

let testRoom: CraftedRoom | null = null;

/** While set, this room replaces every other room of its theme and use. */
export function setTestRoom(room: CraftedRoom): void {
  testRoom = room;
}

let firstFight = 0;

/**
 * Picks a hand-made room, or null to use a generated one. A floor never repeats
 * a fight, so a theme with too few of them fills the gaps with generated rooms.
 */
export function pickCraftedRoom(theme: BiomeId, use: RoomUse, roomIndex: number): CraftedRoom | null {
  if (testRoom?.theme === theme && testRoom.use === use) return testRoom;
  const rooms = CRAFTED_ROOMS.filter((room) => room.theme === theme && room.use === use && !room.draft);
  let pick = Math.floor(Math.random() * rooms.length);
  if (use === 'fight') {
    const slots = Math.max(FIGHTS_PER_FLOOR, rooms.length);
    if (roomIndex === 0) firstFight = Math.floor(Math.random() * slots);
    pick = (firstFight + roomIndex) % slots;
  }
  const room = rooms[pick];
  if (!room) return null;
  return use === 'title' || Math.random() < 0.5 ? room : mirror(room);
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
