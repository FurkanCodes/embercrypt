import { ELEMENT_RULES } from '../balance';
import { hasCapstone, hasNode } from '../passives';
import { strikeArea } from '../skills/parts';
import type { Enemy, Player } from '../types';
import type { EngineHost } from './EngineContext';
import { ignite, isBurning, isFrozen } from './keywords';

/** What the passive trees' last nodes do in a fight. Only the host runs these. */

/** How much harder a pull hits with Gravity. */
export const CRUSH = 1.7;
const FUSE_SEC = 3;
const POP_CHANCE = 0.35;
const POP_RADIUS = 28;
const POP_DAMAGE = 14;
/** Most pops waiting at once, so a horde can't chain without end. */
const POPS_MAX = 8;
let waiting = 0;

const SCRAP_NEAR = 20;
const SCRAP_FAR = 100;
const SCRAP_BONUS = 0.4;
const RAGE_DAMAGE = 1.5;

/** Marks a monster that a blast or skill caught, so it may go off when it dies. */
export function fuse(host: EngineHost, p: Player, enemy: Enemy): void {
  if (hasCapstone(p, 'inferno') || hasCapstone(p, 'powder')) enemy.fused = host.time + FUSE_SEC;
}

/** A fused monster has died. */
export function popFused(host: EngineHost, killer: Player, enemy: Enemy): void {
  if (!enemy.fused || enemy.fused < host.time || waiting >= POPS_MAX || Math.random() >= POP_CHANCE) return;
  waiting++;
  const at = { x: enemy.x, y: enemy.y };
  host.later.push({
    at: host.time + 0.12,
    playerId: killer.id,
    act: () => {
      waiting--;
      host.emitVfx('powder_pop', at.x, at.y, 0, 1);
      const hit = strikeArea(host, killer, at, { radius: POP_RADIUS, damage: POP_DAMAGE, push: 90 });
      if (hasCapstone(killer, 'powder')) {
        for (const e of hit) ignite(killer, e, 8, ELEMENT_RULES.markSec);
      }
    },
  });
}

/** `later` tasks are dropped when the room changes, so forget the waiting ones too. */
export function resetPops(): void {
  waiting = 0;
}

/** What a hero's passives multiply damage on this monster by. */
export function passiveDamage(attacker: Player, enemy: Enemy): number {
  let mult = 1;
  const dist = Math.hypot(enemy.x - attacker.x, enemy.y - attacker.y);
  if (hasNode(attacker, 'scrapper.1') && dist <= 85) mult *= 1.2;
  if (hasNode(attacker, 'scrapper.6') && (isFrozen(enemy) || (enemy.pulled ?? 0) > 0)) mult *= 1.25;
  if (hasNode(attacker, 'furnace.5') && isBurning(enemy) && (attacker.heat >= 50 || attacker.burnoutTimer > 0)) mult *= 1.25;
  if (hasNode(attacker, 'lancer.3') && (enemy.mark === 'lightning' || (enemy.pulled ?? 0) > 0)) mult *= 1.25;
  if (hasCapstone(attacker, 'scrapper')) {
    mult *= 1 + SCRAP_BONUS * Math.max(0, Math.min(1, (SCRAP_FAR - dist) / (SCRAP_FAR - SCRAP_NEAR)));
  }
  if (attacker.burnoutTimer > 0 && hasCapstone(attacker, 'furnace')) mult *= RAGE_DAMAGE;
  return mult;
}
