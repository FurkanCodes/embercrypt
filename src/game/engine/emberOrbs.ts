import { fuse } from './passiveEffects';
import { tinted } from '../elements';
import { getOrbLayer } from '../hd2d/vfxRecipes';
import { FORMS } from '../balance';
import { flyOrb } from '../orbFlight';
import { allocId } from '../rooms';
import type { Boost } from '../skills/gems';
import { Enemy, Player } from '../types';
import { findNearestEnemy } from './ai';
import { damageEnemy } from './combat';
import { damageSceneryNear } from './breakables';
import { landSkill } from './combos';
import { feed, landGems } from './gemEffects';
import type { EngineHost } from './EngineContext';

const SEEK_RADIUS = 110;
const HIT_RADIUS = 24;
const DAMAGE = 5;
const EMPOWERED_DAMAGE = 7;
/** Around where a swarm lands, for its gems and for combos. */
const SWARM_RADIUS = 32;
/** Past this much of the flight an orb keeps its landing spot, or it would visibly swerve. */
const LAST_RETARGET = 0.7;
const NOBODY = new Set<number>();

/** One enemy per orb, nearest the aim point first; spare orbs double up. */
function pickTargets(host: EngineHost, x: number, y: number, count: number, seek: number): Enemy[] {
  const taken = new Set<number>();
  const targets: Enemy[] = [];
  while (targets.length < count) {
    const next = findNearestEnemy(host, x, y, seek, taken);
    if (!next) break;
    taken.add(next.id);
    targets.push(next);
  }
  return targets;
}

/** A volley from the hero to around `x`, `y`. A swarm is a bigger one, with nothing else to land its cast. */
export function castEmberOrbs(host: EngineHost, p: Player, x: number, y: number, empowered: boolean, boost: Boost, swarm = false): void {
  const flight = getOrbLayer();
  if (!flight) return;
  const count = swarm ? flight.count * FORMS.swarm.volleys : flight.count;
  const targets = pickTargets(host, x, y, count, swarm ? FORMS.swarm.seek * boost.size : SEEK_RADIUS);
  for (let i = 0; i < count; i++) {
    const target = targets[i % Math.max(1, targets.length)];
    const ring = (i / count) * Math.PI * 2;
    const aimX = target ? target.x : x + Math.cos(ring) * 12;
    const aimY = target ? target.y : y + Math.sin(ring) * 12;
    host.emberOrbs.push({
      id: allocId(),
      ownerId: p.id,
      index: i,
      ...(swarm && { volley: count, lands: i === 0 }),
      fromX: p.x,
      fromY: p.y,
      toX: aimX,
      toY: aimY,
      aimX,
      aimY,
      targetId: target?.id ?? null,
      age: -i * flight.stagger,
      hit: false,
      empowered,
      boost,
    });
  }
}

export function updateEmberOrbs(host: EngineHost, dt: number): void {
  const flight = getOrbLayer();
  if (!flight) return;
  for (const orb of host.emberOrbs) {
    const owner = host.players.find((pl) => pl.id === orb.ownerId) ?? host.players[0];
    if (orb.age < 0 && !orb.planted) {
      orb.fromX = owner.x;
      orb.fromY = owner.y;
    }
    if (!orb.hit && orb.targetId !== null) {
      let target = host.enemies.find((e) => e.id === orb.targetId) ?? null;
      if (!target && orb.age < flight.duration * LAST_RETARGET) {
        target = findNearestEnemy(host, orb.aimX, orb.aimY, SEEK_RADIUS, NOBODY);
      }
      orb.targetId = target?.id ?? null;
      if (target) {
        orb.aimX = target.x;
        orb.aimY = target.y;
      }
    }
    const waiting = orb.age <= 0;
    flyOrb(orb, dt);
    if (waiting && orb.age > 0) host.emitSfx('orbLaunch', owner);
    if (orb.hit || orb.age < flight.duration) continue;

    orb.hit = true;
    host.emitSfx('orbImpact', { x: orb.toX, y: orb.toY });
    host.emitVfx(tinted('ember_orb_impact', orb.boost.tint), orb.toX, orb.toY, 0, orb.empowered ? 1.2 : 1);
    host.addShake(0.07, 1.2, { x: orb.toX, y: orb.toY });
    damageSceneryNear(host, orb.toX, orb.toY, HIT_RADIUS, 1);
    const victim = findNearestEnemy(host, orb.toX, orb.toY, HIT_RADIUS, NOBODY);
    if (victim) {
      const ang = Math.atan2(orb.toY - orb.fromY, orb.toX - orb.fromX);
      const dmg = (orb.empowered ? EMPOWERED_DAMAGE : DAMAGE) * orb.boost.power * owner.stats.cursedDamageMult;
      if (orb.boost.gems.includes('frost')) {
        victim.slowTimer = Math.max(victim.slowTimer, 2);
        victim.slowFactor = 0.5;
      }
      fuse(host, owner, victim);
      damageEnemy(host, victim, dmg, Math.cos(ang) * 35, Math.sin(ang) * 35, false, owner, false, orb.boost);
    }
    if (orb.lands) {
      const at = { x: orb.toX, y: orb.toY };
      const radius = SWARM_RADIUS * orb.boost.size;
      const near = host.enemies.filter((e) => e.hp > 0 && e.state !== 'spawning' && !e.asleep && Math.hypot(e.x - at.x, e.y - at.y) <= radius + e.radius);
      // The orb may just have killed the only one there.
      if (victim && !near.includes(victim)) near.push(victim);
      landGems(host, owner, orb.boost, at, radius, near);
      landSkill(host, owner, at, radius);
    } else if (orb.volley && victim && orb.boost.gems.includes('soulfeed')) {
      // Every orb of a swarm is the skill itself, so every kill of theirs counts.
      feed(host, owner, orb.boost, [victim]);
    }
  }
  // A landed orb stays until its ribbon has followed it in.
  host.emberOrbs = host.emberOrbs.filter((o) => o.age < flight.duration + flight.trail);
}
