import { damageSceneryNear } from '../engine/breakables';
import { damageEnemy } from '../engine/combat';
import type { EngineHost } from '../engine/EngineContext';
import { destroyProps, kindleNearbyTorches } from '../engine/hazards';
import { clamp } from '../engine/helpers';
import { allocId } from '../rooms';
import type { Player, Vec2 } from '../types';
import type { ShotTraits } from '../gear';
import { PALETTE } from '../palette';

/**
 * What skills are built from. Guests see all of these already, so a skill made
 * from them needs nothing new in co-op. Call them from inside `cast`, not while
 * a skill file loads.
 */

/** Where the hero aims, no further than `reach`. */
export function aimPoint(host: EngineHost, p: Player, reach: number, margin = 0): Vec2 {
  const dist = Math.min(reach, Math.hypot(p.input.mouseX - p.x, p.input.mouseY - p.y));
  return ahead(host, p, dist, margin);
}

/** A spot straight ahead of the hero. */
export function ahead(host: EngineHost, p: Player, dist: number, margin = 0): Vec2 {
  return {
    x: clamp(p.x + Math.cos(p.aimAngle) * dist, margin, host.room.worldW - margin),
    y: clamp(p.y + Math.sin(p.aimAngle) * dist, margin, host.room.worldH - margin),
  };
}

export interface Strike {
  radius: number;
  damage: number;
  /** Away from the middle, or towards it when negative. */
  push: number;
  /** Seconds. */
  slow?: number;
}

/** Hits everything in a circle: monsters, torches, barrels and furniture. */
export function strikeArea(host: EngineHost, p: Player, { x, y }: Vec2, { radius, damage, push, slow = 0 }: Strike): void {
  for (const enemy of [...host.enemies]) {
    const dx = enemy.x - x;
    const dy = enemy.y - y;
    const dist = Math.hypot(dx, dy);
    if (enemy.hp <= 0 || enemy.state === 'spawning' || dist > radius + enemy.radius) continue;
    enemy.slowTimer = Math.max(enemy.slowTimer, slow);
    const force = push / Math.max(1, dist);
    damageEnemy(host, enemy, damage * p.stats.cursedDamageMult, dx * force, dy * force, false, p);
  }
  kindleNearbyTorches(host, x, y, radius);
  destroyProps(host, (prop) => prop.kind === 'barrel' && Math.hypot(prop.x - x, prop.y - y) <= radius + prop.radius, p);
  damageSceneryNear(host, x, y, radius);
}

/** Throws a shot that flies to where the hero aims, or to the first thing it meets. */
export function throwShot(host: EngineHost, p: Player, o: { speed: number; reach: number; damage: number; traits: ShotTraits; turn?: number }): void {
  const angle = p.aimAngle + (o.turn ?? 0);
  const muzzle = 9;
  const dist = clamp(Math.hypot(p.input.mouseX - p.x, p.input.mouseY - p.y) - muzzle, 12, o.reach);
  host.projectiles.push({
    id: allocId(),
    owner: 'player',
    ownerId: p.id,
    traits: o.traits,
    reach: o.traits.reach,
    ricochetsLeft: o.traits.ricochets,
    style: o.traits.style,
    x: p.x + Math.cos(angle) * muzzle,
    y: p.y + Math.sin(angle) * muzzle,
    vx: Math.cos(angle) * o.speed,
    vy: Math.sin(angle) * o.speed,
    radius: o.traits.radius,
    damage: o.damage * p.stats.cursedDamageMult,
    knockback: 120,
    color: PALETTE.EMBER,
    coreColor: PALETTE.WHITE,
    pierceLeft: 0,
    bouncesLeft: 0,
    homing: o.traits.homing ?? false,
    life: dist / o.speed,
    isCrit: false,
    hitIds: new Set<number>(),
    trail: [],
  });
}
