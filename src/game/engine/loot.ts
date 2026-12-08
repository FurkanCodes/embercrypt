import { DROPS } from '../balance';
import type { LootKind } from '../scenery';
import type { Scenery } from '../types';
import type { EngineHost } from './EngineContext';
import { openRelicDraft } from './progression';

/** Everyone gets their own items, wherever they are. A mission should give 3-6 each. */
export function dropFinds(host: EngineHost, count: number): void {
  for (const pl of host.players) pl.finds += count;
}

/** Like items: each player's own game picks which gem. */
export function dropGems(host: EngineHost, count: number): void {
  for (const pl of host.players) pl.gemFinds += count;
}

/** A boss's are counted apart, because only they can be rare. */
export function dropBossGems(host: EngineHost, count: number): void {
  for (const pl of host.players) pl.bossGemFinds += count;
}

/** Gives out gems still lying around, so changing rooms or winning never loses one. */
export function sweepGems(host: EngineHost): void {
  for (const item of host.pickups) if (item.kind === 'gem') dropGems(host, item.value);
  host.pickups = host.pickups.filter((item) => item.kind !== 'gem');
}

/** Chances are tried in order, gold first; whatever is left over is nothing. Hearts only drop for a hurt party. */
interface LootTable {
  gold: number;
  /** Least and most gold in one drop. */
  amount: [number, number];
  xp: number;
  xpValue: number;
  heart: number;
}

/** A relic costs about 18 gold and a room holds dozens of things to break, so keep these small. */
const TABLES: Record<LootKind, LootTable> = {
  pot: { gold: 0.5, amount: [1, 2], xp: 0.3, xpValue: 3, heart: 0.12 },
  scrap: { gold: 0.07, amount: [1, 1], xp: 0.05, xpValue: 2, heart: 0 },
  wood: { gold: 0.15, amount: [1, 1], xp: 0.12, xpValue: 3, heart: 0.03 },
  tomb: { gold: 0.4, amount: [1, 2], xp: 0.45, xpValue: 6, heart: 0.15 },
};

/** Everything that breaks gets its drops here. */
export function dropLoot(host: EngineHost, kind: LootKind, x: number, y: number): void {
  const table = TABLES[kind];
  const roll = Math.random();
  if (roll < table.gold) {
    const [least, most] = table.amount;
    host.spawnPickup('gold', x, y, least + Math.floor(Math.random() * (most - least + 1)));
  } else if (roll < table.gold + table.xp) {
    host.spawnPickup('xp', x, y, table.xpValue);
  } else if (roll < table.gold + table.xp + table.heart && host.players.some((pl) => pl.hp < pl.maxHp)) {
    host.spawnPickup('heart', x, y, 1);
  }
}

/** The prize at the end of an area's side path. */
export function plunderTomb(host: EngineHost, tomb: Scenery): void {
  const prize = DROPS.tomb;
  for (let i = 0; i < prize.coins; i++) host.spawnPickup('gold', tomb.x, tomb.y + 8, prize.gold);
  host.spawnPickup('shard', tomb.x, tomb.y + 8, prize.shards);
  host.spawnPickup('heart', tomb.x, tomb.y + 8, prize.hearts);
  if (Math.random() < prize.itemChance) dropFinds(host, 1);
  if (Math.random() < DROPS.gems.tombChance) host.spawnPickup('gem', tomb.x, tomb.y + 8, 1);
  openRelicDraft(host, 'TREASURE FOUND · CLAIM A RELIC', false);
}
