import { TRAIT_RULES as T } from '../balance';
import { hasNode } from '../passives';
import type { Boost } from '../skills/gems';
import type { Enemy, Player } from '../types';
import type { EngineHost } from './EngineContext';
import { isBurning, isFrozen } from './keywords';

/**
 * What some elites are, each asking something of a build. None is an immunity:
 * each has more than one answer. Only the host runs this.
 */

/** What gets through armour. Small hits mostly bounce; freezing cracks it. Burn and Crush never ask. */
export function throughArmour(e: Enemy, damage: number): number {
  if (e.trait !== 'armoured' || isFrozen(e)) return damage;
  return Math.max(damage * T.armoured.least, damage - T.armoured.plate);
}

/** What gets past a ward. Elements wear it down fastest, lightning faster still. */
export function throughBarrier(host: EngineHost, e: Enemy, damage: number, boost: Boost | undefined, attacker?: Player): number {
  if (e.trait !== 'warded') return damage;
  e.barrierAt = host.time + T.warded.restSec;
  if (!e.barrier) return damage;
  const base = e.mark === 'lightning' || boost?.element === 'lightning' ? T.warded.lightning : boost?.element ? T.warded.element : T.warded.plain;
  const bite = base * (attacker && hasNode(attacker, 'powder.5') ? 1.35 : 1);
  const taken = Math.min(e.barrier, damage * bite);
  e.barrier -= taken;
  if (e.barrier <= 0) host.spawnFloatingText(e.x, e.y - e.radius - 12, 'WARD BROKEN', '#7fe8ff');
  return damage - taken / bite;
}

/** Wards grow back when left alone, and menders heal those around them. */
export function updateTraits(host: EngineHost, dt: number): void {
  for (const e of host.enemies) {
    if (!e.trait || e.asleep || e.dummy || e.hp <= 0) continue;
    if (e.trait === 'warded' && (e.barrierAt ?? 0) <= host.time) {
      const full = e.maxHp * T.warded.share;
      e.barrier = Math.min(full, (e.barrier ?? 0) + full * T.warded.regrow * dt);
    }
    // Fire and frost stop a mender in its tracks.
    if (e.trait !== 'mender' || isBurning(e) || isFrozen(e)) continue;
    for (const o of host.enemies) {
      if (o.hp <= 0 || o.hp >= o.maxHp || o.asleep || isBurning(o) || Math.hypot(o.x - e.x, o.y - e.y) > T.mender.reach) continue;
      o.hp = Math.min(o.maxHp, o.hp + o.maxHp * (o === e ? T.mender.self : T.mender.rate) * dt);
    }
  }
}
