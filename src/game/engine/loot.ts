import { DROPS } from '../balance';
import type { LootKind } from '../scenery';
import type { BossVariant, Enemy, Scenery } from '../types';
import { DROPPED, DroppedId, isDropped } from '../materials';
import type { EngineHost } from './EngineContext';
import { openRelicDraft } from './progression';

/** Everyone gets their own foundation drops (or materials if complete). */
export function dropFinds(host: EngineHost, count: number): void {
  for (const pl of host.players) {
    if (!pl.extracted) pl.finds += count;
  }
}

/** Everyone gets their own targeted boss roll (with personal 4-kill pity). */
export function dropBossFinds(host: EngineHost, boss: BossVariant, count: number): void {
  for (const pl of host.players) {
    if (pl.extracted) continue;
    pl.bossKills = { ...pl.bossKills, [boss]: (pl.bossKills[boss] ?? 0) + count };
  }
}

/** Like items: each player's own game picks which gem. */
export function dropGems(host: EngineHost, count: number): void {
  for (const pl of host.players) {
    if (!pl.extracted) pl.gemFinds += count;
  }
}

/** A boss's are counted apart, because only they can be rare. */
export function dropBossGems(host: EngineHost, count: number): void {
  for (const pl of host.players) {
    if (!pl.extracted) pl.bossGemFinds += count;
  }
}

/** What a monster leaves for the forge. `share` makes up for bigger parties killing more. */
export function dropMaterials(host: EngineHost, enemy: Enemy, share: number): void {
  const { eliteChance, champion, boss } = DROPS.materials;
  const sure = enemy.kind === 'boss' ? boss : enemy.champion ? champion : undefined;
  if (!sure && !enemy.elite) return;
  for (const id of DROPPED) {
    const amount = sure ? (sure[id] ?? 0) : Math.random() < (eliteChance[id] ?? 0) * share ? 1 : 0;
    if (amount > 0) host.spawnPickup(id, enemy.x, enemy.y, amount);
  }
}

/** Everyone gets the whole of what one hero picks up. */
export function giveMaterial(host: EngineHost, id: DroppedId, amount: number): void {
  for (const pl of host.players) {
    if (pl.extracted) continue;
    pl.matFinds = { ...pl.matFinds, [id]: (pl.matFinds[id] ?? 0) + amount };
  }
}

/** Gives out gems and materials still lying around, so changing rooms or winning never loses one. */
export function sweepGems(host: EngineHost): void {
  for (const item of host.pickups) {
    if (item.kind === 'gem') dropGems(host, item.value);
    else if (isDropped(item.kind)) giveMaterial(host, item.kind, item.value);
  }
  host.pickups = host.pickups.filter((item) => item.kind !== 'gem' && !isDropped(item.kind));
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
  host.spawnPickup('dust', tomb.x - 6, tomb.y + 8, prize.dust);
  host.spawnPickup('iron', tomb.x + 6, tomb.y + 8, prize.iron);
  host.spawnPickup('heart', tomb.x, tomb.y + 8, prize.hearts);
  if (Math.random() < prize.itemChance) dropFinds(host, 1);
  if (Math.random() < DROPS.gems.tombChance) host.spawnPickup('gem', tomb.x, tomb.y + 8, 1);
  openRelicDraft(host, 'TREASURE FOUND · CLAIM A RELIC', false);
}
