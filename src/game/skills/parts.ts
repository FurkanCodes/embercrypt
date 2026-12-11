import { CRUSH, fuse } from '../engine/passiveEffects';
import { hasCapstone } from '../passives';
import { damageSceneryNear } from '../engine/breakables';
import { damageEnemy } from '../engine/combat';
import { landSkill } from '../engine/combos';
import type { EngineHost } from '../engine/EngineContext';
import { destroyProps, kindleNearbyTorches } from '../engine/hazards';
import { landGems, SLIDE } from '../engine/gemEffects';
import { clamp } from '../engine/helpers';
import { pulled } from '../engine/keywords';
import { allocId } from '../rooms';
import type { Enemy, Player, Projectile, Vec2 } from '../types';
import type { ShotTraits } from '../gear';
import { tinted } from '../elements';
import { PALETTE } from '../palette';
import type { Boost } from './gems';
import type { Covered, SkillCast } from './types';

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
  /** The cast it belongs to, for its element. */
  boost?: Boost;
}

/** Hits everything in a circle: monsters, torches, barrels and furniture. Returns the monsters. */
export function strikeArea(host: EngineHost, p: Player, { x, y }: Vec2, { radius, damage, push, slow = 0, boost }: Strike): Enemy[] {
  const hit: Enemy[] = [];
  for (const enemy of [...host.enemies]) {
    const dx = enemy.x - x;
    const dy = enemy.y - y;
    const dist = Math.hypot(dx, dy);
    if (enemy.hp <= 0 || enemy.state === 'spawning' || dist > radius + enemy.radius) continue;
    hit.push(enemy);
    enemy.slowTimer = Math.max(enemy.slowTimer, slow);
    if (slow > 0) enemy.slowFactor = 0.5;
    const force = push / Math.max(1, dist);
    fuse(host, p, enemy);
    if (push < 0) pulled(host, p, enemy, boost);
    const crush = push < 0 && hasCapstone(p, 'gravity') ? CRUSH : 1;
    damageEnemy(host, enemy, damage * crush * p.stats.cursedDamageMult, dx * force, dy * force, false, p, false, boost);
  }
  kindleNearbyTorches(host, x, y, radius);
  destroyProps(host, (prop) => prop.kind === 'barrel' && Math.hypot(prop.x - x, prop.y - y) <= radius + prop.radius, p);
  damageSceneryNear(host, x, y, radius);
  return hit;
}

/** An open well drags a monster this share of the way to its middle. */
const WELL_GRIP = 0.7;

/**
 * One tick of an open well: everything near is dragged to the middle and hurt a
 * little. Bosses stand their ground. It is hit often, so it is quiet.
 */
export function drawIn(host: EngineHost, p: Player, { x, y }: Vec2, radius: number, damage: number, boost?: Boost): void {
  const crush = hasCapstone(p, 'gravity') ? CRUSH : 1;
  for (const enemy of [...host.enemies]) {
    const dx = x - enemy.x;
    const dy = y - enemy.y;
    if (enemy.hp <= 0 || enemy.state === 'spawning' || Math.hypot(dx, dy) > radius + enemy.radius) continue;
    if (enemy.kind !== 'boss') {
      const grip = SLIDE * WELL_GRIP * (enemy.kind === 'brute' ? 0.5 : 1);
      enemy.vx = dx * grip;
      enemy.vy = dy * grip;
    }
    fuse(host, p, enemy);
    pulled(host, p, enemy, boost);
    damageEnemy(host, enemy, damage * crush * p.stats.cursedDamageMult, 0, 0, false, p, true, boost);
  }
}

/** How much bigger an empowered slam is. */
export const EMPOWERED = 1.4;

/**
 * A skill lands: its effect, what it hits, its gems, and a combo if a friend's
 * skill just landed here. The effect is drawn for `radius`.
 */
export function slam({ host, p, empowered, boost }: SkillCast, at: Vec2, { vfx, joins = true, ...strike }: Strike & { vfx: string; joins?: boolean }): void {
  const grow = empowered ? EMPOWERED : 1;
  const radius = strike.radius * grow * boost.size;
  host.emitVfx(tinted(vfx, boost.tint, empowered), at.x, at.y, p.aimAngle, grow * boost.size);
  const hit = strikeArea(host, p, at, {
    radius,
    damage: strike.damage * grow * boost.power,
    push: strike.push * grow,
    slow: (strike.slow ?? 0) * grow,
    boost,
  });
  landGems(host, p, boost, at, radius, hit);
  if (joins) landSkill(host, p, at, radius);
}

/** Does something in a while, if the hero is still in the room. */
export function later({ host, p }: SkillCast, sec: number, act: () => void): void {
  host.later.push({ at: host.time + sec, playerId: p.id, act });
}

/** What an aura does to enemies near the heroes it covers. */
export function pulseNear(host: EngineHost, covered: Covered[], { radius, damage, slow = 0 }: { radius: number; damage: number; slow?: number }): void {
  for (const enemy of [...host.enemies]) {
    // Sleepers are left alone, so walking past a pack doesn't wake it.
    if (enemy.hp <= 0 || enemy.state === 'spawning' || enemy.asleep) continue;
    const near = covered.find(({ hero, boost }) => Math.hypot(enemy.x - hero.x, enemy.y - hero.y) <= radius * boost.size + enemy.radius);
    if (!near) continue;
    const { wearer, boost } = near;
    const frosted = boost.gems.includes('frost');
    enemy.slowTimer = Math.max(enemy.slowTimer, frosted ? 0.7 : slow);
    // Strength, not duration: the pulse refreshes every 0.5s, so a longer slow would change nothing inside.
    if (frosted || slow > 0) enemy.slowFactor = frosted ? 0.5 : (boost.slowFactor ?? 0.5);
    damageEnemy(host, enemy, damage * boost.power * wearer.stats.cursedDamageMult, 0, 0, false, wearer, true, boost);
  }
}

/** Throws a shot that flies to where the hero aims, or to the first thing it meets. */
export function throwShot({ host, p, boost }: SkillCast, o: { speed: number; reach: number; damage: number; traits: ShotTraits; turn?: number }): Projectile {
  const angle = p.aimAngle + (o.turn ?? 0);
  const muzzle = 9;
  const dist = clamp(Math.hypot(p.input.mouseX - p.x, p.input.mouseY - p.y) - muzzle, 12, o.reach);
  const shot: Projectile = {
    id: allocId(),
    owner: 'player',
    ownerId: p.id,
    traits: o.traits.endBlast ? { ...o.traits, endBlast: o.traits.endBlast * boost.size } : o.traits,
    boost,
    reach: o.traits.reach,
    ricochetsLeft: o.traits.ricochets,
    style: o.traits.style,
    x: p.x + Math.cos(angle) * muzzle,
    y: p.y + Math.sin(angle) * muzzle,
    vx: Math.cos(angle) * o.speed,
    vy: Math.sin(angle) * o.speed,
    radius: o.traits.radius,
    damage: o.damage * boost.power * p.stats.cursedDamageMult,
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
  };
  host.projectiles.push(shot);
  return shot;
}
