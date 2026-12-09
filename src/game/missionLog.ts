import type { MissionKind } from './missions';
import type { WeaponId } from './types';

/** How one mission went, kept on this computer so the numbers in `balance.ts` can be tuned from real play. */
export interface MissionRecord {
  /** When it ended, as a date and time. */
  at: string;
  kind: MissionKind;
  hero: WeaponId;
  players: number;
  ascension: number;
  result: 'won' | 'died' | 'left';
  seconds: number;
  /** The level reached in the mission. */
  level: number;
  kills: number;
  /** Where it ended: the floor, whether in its boss room, and seals still unbroken in a hunt. */
  floor: number;
  boss: boolean;
  seals?: number;
  /** What came home. */
  gold: number;
  shards?: number;
  items: number;
  itemsLost: number;
}

const KEY = 'embercrypt_log';
const KEPT = 300;

export function readMissionLog(): MissionRecord[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(saved) ? (saved as MissionRecord[]) : [];
  } catch {
    return [];
  }
}

export function addMissionRecord(record: MissionRecord): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...readMissionLog(), record].slice(-KEPT)));
  } catch {
    // The log is a nicety; a full or blocked store must not stop the game.
  }
}
