import { canWear, Gear, GEAR_SLOTS, GearSlot, getItem, ItemDef, ITEMS, MAX_RANK } from './gear';
import type { WeaponId } from './types';

/**
 * Everything a player owns, kept on their own computer. When the shape changes,
 * raise VERSION and teach `read` the old one, so nobody loses their items.
 */
interface Stash {
  version: number;
  /** Item id to rank, from 1 to MAX_RANK. */
  items: Record<string, number>;
  worn: Partial<Record<WeaponId, Partial<Record<GearSlot, string>>>>;
}

/** One item found in a mission. */
export interface Find {
  item: ItemDef;
  /** Its rank now: 1 means it is new. */
  rank: number;
  /** Left behind in a failed mission. */
  lost?: boolean;
}

const STORAGE_KEY = 'embercrypt_stash';
const VERSION = 1;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Used when the browser won't store anything, so items last at least until the page closes. */
let unsaved: Stash | null = null;

/** Read afresh each time, because another tab may have changed it. */
function read(): Stash {
  const empty: Stash = { version: VERSION, items: {}, worn: {} };
  if (unsaved) return unsaved;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return empty;
    const saved: unknown = JSON.parse(raw);
    if (!isRecord(saved) || !isRecord(saved.items)) throw new Error('Not a stash');
    const items: Stash['items'] = {};
    // Items this version doesn't know are kept: a newer one might.
    for (const [id, rank] of Object.entries(saved.items)) {
      if (typeof rank === 'number' && rank >= 1) items[id] = Math.min(MAX_RANK, Math.floor(rank));
    }
    const worn: Stash['worn'] = {};
    for (const hero of ['wand', 'scattergun', 'lance'] as const) {
      const set = isRecord(saved.worn) ? saved.worn[hero] : undefined;
      if (isRecord(set)) worn[hero] = set;
    }
    return { version: typeof saved.version === 'number' ? saved.version : VERSION, items, worn };
  } catch {
    // Keep what can't be read, so it isn't overwritten and gone for good.
    try {
      if (raw !== null) localStorage.setItem(`${STORAGE_KEY}_unreadable`, raw);
    } catch {
      // Nothing more to be done.
    }
    return empty;
  }
}

function write(stash: Stash): void {
  // An old cached page must not damage what a newer version saved.
  if (stash.version > VERSION) {
    unsaved = stash;
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stash));
  } catch {
    unsaved = stash;
  }
}

export function itemRank(id: string): number {
  return read().items[id] ?? 0;
}

export function gearFor(hero: WeaponId): Gear {
  const { items, worn } = read();
  const gear: Gear = { power: 0 };
  for (const slot of GEAR_SLOTS) {
    const id = worn[hero]?.[slot];
    if (id === undefined || !items[id] || !canWear(getItem(id), slot, hero)) continue;
    gear[slot] = id;
    gear.power += items[id] - 1;
  }
  return gear;
}

/** Puts an item on, or with no id takes off what is there. */
export function wear(hero: WeaponId, slot: GearSlot, id: string | undefined): void {
  const stash = read();
  if (id !== undefined && (!stash.items[id] || !canWear(getItem(id), slot, hero))) return;
  stash.worn[hero] = { ...stash.worn[hero], [slot]: id };
  write(stash);
}

/**
 * Gives a random item this hero can use: usually a new one, otherwise a rank for an old one.
 * Leaves out what this mission already gave, while there is anything else. Null once all are at their best.
 */
export function findItem(hero: WeaponId, already: Find[]): Find | null {
  const stash = read();
  const rankOf = (item: ItemDef) => stash.items[item.id] ?? 0;
  const useful = ITEMS.filter((item) => canWear(item, item.slot, hero) && rankOf(item) < MAX_RANK);
  const others = useful.filter((item) => !already.some((find) => find.item === item));
  const pool = others.length > 0 ? others : useful;
  const weight = (item: ItemDef) => (rankOf(item) === 0 ? 3 : 1);
  let roll = Math.random() * pool.reduce((sum, item) => sum + weight(item), 0);
  const item = pool.find((it) => (roll -= weight(it)) < 0) ?? pool[0];
  if (!item) return null;
  const rank = rankOf(item) + 1;
  stash.items[item.id] = rank;
  // Nothing there yet, so it goes straight on. Weapons change how you play, so those are the player's choice.
  const worn = stash.worn[hero]?.[item.slot];
  if (item.slot !== 'weapon' && (worn === undefined || !stash.items[worn])) stash.worn[hero] = { ...stash.worn[hero], [item.slot]: item.id };
  write(stash);
  return { item, rank };
}

/** A failed mission costs half of what was found in it, rounded down. Marks those as lost. */
export function loseHalf(finds: Find[]): void {
  const lost = [...finds].sort(() => Math.random() - 0.5).slice(0, Math.floor(finds.length / 2));
  if (lost.length === 0) return;
  const stash = read();
  for (const find of lost) {
    find.lost = true;
    const { id } = find.item;
    const rank = (stash.items[id] ?? 0) - 1;
    if (rank > 0) stash.items[id] = rank;
    else delete stash.items[id];
  }
  write(stash);
}
