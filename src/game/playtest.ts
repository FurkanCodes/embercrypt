import type { CraftedRoom } from './craftedRooms';
import type { RoomType } from './types';

/** Where a run starts when the Level Designer tests a room. */
export interface Playtest {
  room: CraftedRoom;
  floor: number;
  roomIndex: number;
  roomType: RoomType;
}

const STORAGE_KEY = 'embercrypt_playtest';
const URL_FLAG = 'playtest';

/** Hands a test over to the game and returns the address that starts it. */
export function queuePlaytest(test: Playtest): string {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(test));
  return `./?${URL_FLAG}`;
}

export function readPlaytest(): Playtest | null {
  if (!new URLSearchParams(location.search).has(URL_FLAG)) return null;
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Playtest | null;
  } catch {
    return null;
  }
}
