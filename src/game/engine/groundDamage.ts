import { ENEMY_HITS } from '../balance';
import { LAVA } from '../floorKinds';
import { PALETTE } from '../palette';
import { TILE_SIZE } from '../rooms';
import { RoomState } from '../types';
import { damageEnemy, damagePlayer } from './combat';
import type { EngineHost } from './EngineContext';
import { clamp } from './helpers';

export interface GroundHazardDef {
  /** Damage dealt to a grounded, non-dashing player per tick. */
  playerDamage: number;
  playerCooldown: number;
  /** Movement speed multiplier while walking on this ground (dash vaults cleanly over it). */
  playerSpeedMult: number;
  /** Damage dealt to a grounded, non-flying enemy per tick. */
  enemyDamage: number;
  enemyCooldown: number;
  /** Grounded enemies path around this tile in pathing.ts (flying enemies ignore it). */
  blocksEnemyPathing: boolean;
  /** Scorch knockback applied when hurt by this ground. */
  knockback: number;
  /** Burst particle colour on trigger. */
  particleColor: string;
  /** Sound effect name emitted on player hurt. */
  sfx: 'trapTrigger';
}

/**
 * Modular floor-variant hazard registry. Future floor types (acid, thorns,
 * cursed mire, etc.) can plug in here without touching rendering or enemy AI.
 */
export const GROUND_HAZARDS: Partial<Record<number, GroundHazardDef>> = {
  [LAVA]: {
    playerDamage: ENEMY_HITS.ground,
    playerCooldown: 0.65,
    playerSpeedMult: 0.52,
    enemyDamage: 16,
    enemyCooldown: 0.6,
    blocksEnemyPathing: true,
    knockback: 95,
    particleColor: PALETTE.EMBER_BRIGHT,
    sfx: 'trapTrigger',
  },
};

function tileCoordsAt(room: RoomState, x: number, y: number): [col: number, row: number] {
  return [
    clamp(Math.floor(x / TILE_SIZE), 0, room.cols - 1),
    clamp(Math.floor(y / TILE_SIZE), 0, room.rows - 1),
  ];
}

/** Returns the ground hazard definition for a walkable floor tile, or undefined. */
export function getGroundHazardAt(room: RoomState, col: number, row: number): GroundHazardDef | undefined {
  if (room.tiles[row]?.[col] !== 'floor') return undefined;
  return GROUND_HAZARDS[room.floorVariants[row]?.[col] ?? 0];
}

/** Whether grounded actors should treat this tile as blocked when pathing. */
export function blocksGroundPath(room: RoomState, col: number, row: number): boolean {
  return Boolean(getGroundHazardAt(room, col, row)?.blocksEnemyPathing);
}

/** Movement speed multiplier at world position `(x, y)` based on floor kind. */
export function getGroundSpeedMult(room: RoomState, x: number, y: number): number {
  const [col, row] = tileCoordsAt(room, x, y);
  return getGroundHazardAt(room, col, row)?.playerSpeedMult ?? 1;
}

/** True when standing on `(col, row)` does not inflict a ground hazard. */
export function isSafeGroundTile(room: RoomState, col: number, row: number): boolean {
  return !getGroundHazardAt(room, col, row);
}

/** Applies floor-variant hazard effects (damage, scorch burst, knockback) to grounded actors. */
export function updateGroundDamage(host: EngineHost): void {
  for (const pl of host.players) {
    if (pl.downed || pl.dashTimer > 0) continue;
    const [col, row] = tileCoordsAt(host.room, pl.x, pl.y);
    const hazard = getGroundHazardAt(host.room, col, row);
    if (!hazard || pl.hazardCooldown > 0) continue;
    pl.hazardCooldown = hazard.playerCooldown;
    const cx = (col + 0.5) * TILE_SIZE;
    const cy = (row + 0.5) * TILE_SIZE;
    damagePlayer(host, pl, hazard.playerDamage, cx, cy, { category: 'hazard', name: 'Lava Floor' });
    host.emitSfx(hazard.sfx, pl);
    host.spawnBurst(pl.x, pl.y, 10, hazard.particleColor, 75);
  }

  for (const e of [...host.enemies]) {
    if (e.hp <= 0 || e.state === 'spawning' || e.asleep || e.hazardCooldown > 0) continue;
    if (e.kind === 'imp' || e.kind === 'shade') continue;
    if (e.kind === 'boss' && e.bossVariant === 'seraph') continue;
    const [col, row] = tileCoordsAt(host.room, e.x, e.y);
    const hazard = getGroundHazardAt(host.room, col, row);
    if (!hazard) continue;
    e.hazardCooldown = hazard.enemyCooldown;
    const cx = (col + 0.5) * TILE_SIZE;
    const cy = (row + 0.5) * TILE_SIZE;
    const ang = e.x === cx && e.y === cy ? Math.random() * Math.PI * 2 : Math.atan2(e.y - cy, e.x - cx);
    damageEnemy(
      host,
      e,
      hazard.enemyDamage,
      Math.cos(ang) * hazard.knockback,
      Math.sin(ang) * hazard.knockback,
      false,
      host.players[0]
    );
    host.spawnBurst(e.x, e.y, 8, hazard.particleColor, 65);
  }
}
