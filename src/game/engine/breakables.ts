import { PALETTE } from '../palette';
import { TILE_SIZE } from '../rooms';
import { markBroken, SCENERY } from '../scenery';
import { Projectile, Scenery, SCENERY_CRACK } from '../types';
import type { EngineHost } from './EngineContext';
import { clamp } from './helpers';
import { dropLoot, plunderTomb } from './loot';

/** How many shots one blast is worth. */
export const BLAST_HITS = 4;

/** Distance from a point to the tiles a piece stands on. */
function distanceTo(item: Scenery, x: number, y: number): number {
  const half = (SCENERY[item.kind].tiles * TILE_SIZE) / 2;
  const bottom = Math.ceil(item.y / TILE_SIZE) * TILE_SIZE;
  return Math.hypot(x - clamp(x, item.x - half, item.x + half), y - clamp(y, bottom - TILE_SIZE, bottom));
}

/** Returns true if that broke it. */
function hitScenery(host: EngineHost, index: number, hits: number): boolean {
  const item = host.room.scenery[index];
  const { hp, loot } = SCENERY[item.kind].breaks!;
  const before = item.hits ?? 0;
  item.hits = before + hits;
  if (item.hits < hp) {
    if (before < hp / 2 && item.hits >= hp / 2) host.emitVfx(SCENERY_CRACK, item.x, item.y);
    return false;
  }
  markBroken(host.room, index);
  if (item.reward) plunderTomb(host, item);
  else dropLoot(host, loot, item.x, item.y);
  return true;
}

/** Hits every breakable piece of scenery in reach. Anything tougher than `maxHp` shrugs it off. */
export function damageSceneryNear(host: EngineHost, x: number, y: number, reach: number, hits = BLAST_HITS, maxHp = Infinity): void {
  let broke = false;
  let brokeTomb = false;
  host.room.scenery.forEach((item, i) => {
    const breaks = SCENERY[item.kind].breaks;
    if (!breaks || item.broken || breaks.hp > maxHp || distanceTo(item, x, y) > reach) return;
    if (!hitScenery(host, i, hits)) return;
    broke = true;
    brokeTomb ||= breaks.loot === 'tomb';
  });
  // One sound for the lot, or a blast among bones would be deafening.
  if (broke) host.emitSfx(brokeTomb ? 'pillarShatter' : 'urnBreak', { x, y });
}

/** Shots hit what they pass over, once each, and fly on. */
export function shootScenery(host: EngineHost, proj: Projectile): void {
  host.room.scenery.forEach((item, i) => {
    const breaks = SCENERY[item.kind].breaks;
    // Enemy ids are positive, so these can share the list.
    const id = -1 - i;
    if (!breaks || item.broken || distanceTo(item, proj.x, proj.y) > proj.radius || proj.hitIds.has(id)) return;
    proj.hitIds.add(id);
    host.spawnBurst(proj.x, proj.y, 2, PALETTE.STONE_LIGHT, 40);
    if (hitScenery(host, i, 1)) host.emitSfx(breaks.loot === 'tomb' ? 'pillarShatter' : 'urnBreak', proj);
  });
}
