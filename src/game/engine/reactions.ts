import { ELEMENT_RULES, REACTIONS } from '../balance';
import { coolOff } from '../laws';
import { hasNode } from '../passives';
import { aurasRunning } from '../skills';
import { isFrozen } from './keywords';
import { Element, ELEMENT_COLORS } from '../elements';
import type { Boost } from '../skills/gems';
import type { Enemy, Player, Vec2 } from '../types';
import { findNearestEnemy } from './ai';
import { buildJaggedArc } from './helpers';
import { damageEnemy } from './combat';
import type { EngineHost } from './EngineContext';
import { onForgeReaction } from './forgeEffects';

/**
 * Skill hits leave a mark of their element, and a different element uses it up.
 * Reactions have no element themselves, so they can't set each other off. Only
 * the host runs this.
 */

type Reaction = 'steam' | 'shatter' | 'overload';

const NAMES: Record<Reaction, { text: string; color: string }> = {
  steam: { text: 'STEAM BURST', color: '#e8f4f2' },
  shatter: { text: 'SHATTER', color: ELEMENT_COLORS.ice.colorOuter },
  overload: { text: 'OVERLOAD', color: '#d8a0ff' },
};

/** When each waiting one goes off. Times, because the task of a player who leaves never runs. */
let waiting: number[] = [];

/** `later` tasks are dropped when the room changes, so forget the waiting ones too. */
export function resetReactions(): void {
  waiting = [];
}

function between(a: Element, b: Element): Reaction {
  if (a !== 'lightning' && b !== 'lightning') return 'steam';
  return a === 'fire' || b === 'fire' ? 'overload' : 'shatter';
}

/** A skill's hit reaches a monster: it marks it, or uses up a mark of another element. */
export function applyElement(host: EngineHost, enemy: Enemy, element: Element, attacker: Player, boost: Boost): void {
  const old = enemy.mark;
  waiting = waiting.filter((at) => at > host.time);
  // The horde's small ones carry marks but never react, or a crowd would chain without end.
  if (!enemy.minor && old && old !== element && (enemy.reactAt ?? 0) <= host.time && waiting.length < REACTIONS.max) {
    enemy.mark = undefined;
    enemy.reactAt = host.time + REACTIONS.wait;
    queue(host, between(old, element), enemy, attacker, boost);
    return;
  }
  // A new fire starts from nothing; `afterHit` says how hot.
  if (element === 'fire' && old !== 'fire') enemy.burn = 0;
  enemy.mark = element;
  enemy.markLeft = ELEMENT_RULES.markSec * (boost.gems.includes('linger') ? ELEMENT_RULES.linger : 1);
  enemy.markBy = attacker.id;
  if (element === 'fire' && hasNode(attacker, 'inferno.7')) enemy.markLeft *= 2;
}

/**
 * Runs marks down, and burns with them. Apart from the monsters' own update,
 * because a burn can kill a leader whose blast removes others.
 */
export function updateMarks(host: EngineHost, dt: number): void {
  for (const e of host.enemies) {
    if (e.frozen) e.frozen = Math.max(0, e.frozen - dt);
    if (e.pulled) e.pulled = Math.max(0, e.pulled - dt);
  }
  for (const enemy of host.enemies.filter((e) => e.mark)) {
    if (enemy.hp <= 0) continue;
    const left = enemy.markLeft ?? 0;
    enemy.markLeft = left - dt;
    const { every } = ELEMENT_RULES.burn;
    const damage = Math.max(ELEMENT_RULES.burn.damage, (enemy.burn ?? 0) * every);
    if (enemy.mark === 'fire' && Math.ceil(left / every) !== Math.ceil(enemy.markLeft / every)) {
      const owner = host.players.find((p) => p.id === enemy.markBy) ?? host.players[0];
      damageEnemy(host, enemy, damage * owner.stats.cursedDamageMult, 0, 0, false, owner, true, undefined, 'burn');
    }
    if (enemy.markLeft <= 0) enemy.mark = undefined;
  }
}

/** It goes off a moment later, so one blast doesn't run inside another. */
function queue(host: EngineHost, kind: Reaction, enemy: Enemy, attacker: Player, boost: Boost): void {
  const at = host.time + 0.08;
  waiting.push(at);
  const big = boost.gems.includes('catalyst');
  const size = big ? REACTIONS.catalyst.size : 1;
  const dawnBoost = hasNode(attacker, 'dawn.5') && aurasRunning(attacker) > 0;
  if (dawnBoost) coolOff(attacker, 5, 'help');
  const power = (big ? REACTIONS.catalyst.damage : 1) * (dawnBoost ? 1.4 : 1) * boost.power * attacker.stats.cursedDamageMult;
  host.later.push({
    at,
    playerId: attacker.id,
    act: () => {
      const at = { x: enemy.x, y: enemy.y };
      host.spawnFloatingText(at.x, at.y - 18, NAMES[kind].text, NAMES[kind].color);
      onForgeReaction(host, attacker, at);
      if (kind === 'steam') steam(host, at, attacker, size, power);
      else if (kind === 'shatter') shatter(host, enemy, attacker, size, power);
      else overload(host, enemy, attacker, size, power);
    },
  });
}

/** Everyone in a circle, pushed away from its middle. */
function blast(host: EngineHost, at: Vec2, attacker: Player, radius: number, damage: number, push: number): void {
  for (const e of [...host.enemies]) {
    const dx = e.x - at.x;
    const dy = e.y - at.y;
    const dist = Math.hypot(dx, dy);
    if (e.hp <= 0 || e.state === 'spawning' || dist > radius + e.radius) continue;
    const force = push / Math.max(1, dist);
    damageEnemy(host, e, damage, dx * force, dy * force, false, attacker);
  }
}

function steam(host: EngineHost, at: Vec2, attacker: Player, size: number, power: number): void {
  const { radius, damage, push } = REACTIONS.steam;
  host.emitSfx('barrelExplode', at);
  host.emitVfx('steam_burst', at.x, at.y, 0, size);
  host.addShake(0.12, 2, at);
  blast(host, at, attacker, radius * size, damage * power, push);
}

function shatter(host: EngineHost, enemy: Enemy, attacker: Player, size: number, power: number): void {
  const { reach, shards, shardDamage } = REACTIONS.shatter;
  const damage = REACTIONS.shatter.damage * (hasNode(attacker, 'lantern.4') ? 2 : 1) * (isFrozen(enemy) ? REACTIONS.shatter.frozen : 1);
  const at = { x: enemy.x, y: enemy.y };
  host.emitSfx('critShoot', at);
  host.emitVfx('shatter', at.x, at.y, 0, size);
  damageEnemy(host, enemy, damage * power, 0, 0, true, attacker);
  const near = host.enemies
    .filter((e) => e !== enemy && e.hp > 0 && e.state !== 'spawning' && !e.asleep && Math.hypot(e.x - at.x, e.y - at.y) <= reach * size + e.radius)
    .slice(0, shards);
  for (const e of near) {
    const angle = Math.atan2(e.y - at.y, e.x - at.x);
    damageEnemy(host, e, shardDamage * power, Math.cos(angle) * 90, Math.sin(angle) * 90, false, attacker);
  }
}

function overload(host: EngineHost, enemy: Enemy, attacker: Player, size: number, power: number): void {
  const { radius, damage, jumps, reach } = REACTIONS.overload;
  let at = { x: enemy.x, y: enemy.y };
  const visited = new Set<number>([enemy.id]);
  host.emitSfx('barrelExplode', at);
  for (let i = 0; i <= jumps; i++) {
    host.emitVfx('overload', at.x, at.y, 0, size * (i ? 0.75 : 1));
    blast(host, at, attacker, radius * size, damage * power * (i ? 0.6 : 1), 120);
    const next = findNearestEnemy(host, at.x, at.y, reach, visited);
    if (!next) break;
    visited.add(next.id);
    host.lightningArcs.push({ points: buildJaggedArc(at.x, at.y, next.x, next.y), life: 0.2, maxLife: 0.2 });
    at = { x: next.x, y: next.y };
  }
}
