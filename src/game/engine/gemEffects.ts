import { tinted } from '../elements';
import { hasCapstone } from '../passives';
import { PALETTE } from '../palette';
import { cooldownOf } from '../skills';
import type { Boost } from '../skills/gems';
import type { Enemy, Player, Scorch, Vec2 } from '../types';
import { damageEnemy, triggerChainLightning } from './combat';
import type { EngineHost } from './EngineContext';
import { afterHit, ignite, isFrozen, pulled } from './keywords';

const VACUUM_CRUSH = 14;
const FROST_SEC = 2;
/** How far around a skill Vacuum reaches, and how much of the way in it drags them. */
const VACUUM_REACH = 1.8;
const VACUUM_DRAG = 0.75;
/** Enemies lose speed at this rate, so one thrown at speed v slides v / SLIDE. */
export const SLIDE = 6.2;
const STORM_BOLTS = 3;
const STORM_LEAPS = 2;
const STORM_DAMAGE = 9;
const SCORCH_SEC = 3;
const SCORCH_TICK = 0.5;
const SCORCH_DAMAGE = 5;
/** The radius its effect is drawn for. */
const SCORCH_VFX = 40;
/** Seconds each kill takes off the wait, up to this share of it for each cast. */
const FEED_SEC = 0.25;
const FEED_MAX = 0.5;

export function feed(host: EngineHost, p: Player, boost: Boost, hit: Enemy[]): void {
  const kills = hit.reduce((sum, e) => sum + (e.hp <= 0 ? 1 : 0), 0);
  const gain = Math.min(kills * FEED_SEC, cooldownOf(p, boost.slot) * FEED_MAX - boost.fed.sec);
  if (gain <= 0) return;
  boost.fed.sec += gain;
  p.cooldowns[boost.slot] = Math.max(0, p.cooldowns[boost.slot] - gain);
  host.spawnBurst(p.x, p.y - 6, 4, '#2fc0ac', 40);
}

/** What a skill's gems do where it lands. `hit` is everyone it just struck, dead or not. */
export function landGems(host: EngineHost, p: Player, boost: Boost | undefined, { x, y }: Vec2, radius: number, hit: Enemy[]): void {
  if (!boost) return;
  const has = (gem: Boost['gems'][number]) => boost.gems.includes(gem);
  if (has('frost') && hit.length > 0) {
    for (const e of hit) {
      e.slowTimer = Math.max(e.slowTimer, FROST_SEC);
      e.slowFactor = 0.5;
    }
    host.emitVfx('gem_frost', x, y, 0, radius / SCORCH_VFX);
  }
  if (has('vacuum')) {
    for (const e of [...host.enemies]) {
      const dx = x - e.x;
      const dy = y - e.y;
      if (e.kind === 'boss' || e.asleep || e.state === 'spawning' || Math.hypot(dx, dy) > radius * VACUUM_REACH) continue;
      const pull = SLIDE * VACUUM_DRAG * (e.kind === 'brute' ? 0.5 : 1);
      e.vx = dx * pull;
      e.vy = dy * pull;
      pulled(host, p, e, boost);
      if (hasCapstone(p, 'gravity')) damageEnemy(host, e, VACUUM_CRUSH * boost.power * p.stats.cursedDamageMult, 0, 0, false, p, true, boost);
    }
    host.emitVfx('gem_vacuum', x, y, 0, (radius * VACUUM_REACH) / 72);
  }
  if (has('storm')) {
    for (const e of hit.slice(0, STORM_BOLTS)) triggerChainLightning(host, e, STORM_DAMAGE * boost.power * p.stats.cursedDamageMult, STORM_LEAPS, p, boost);
  }
  if (has('scorch')) {
    host.scorches.push({ ownerId: p.id, x, y, radius, age: 0, boost });
    host.emitVfx(tinted('gem_scorch', boost.element === 'fire' ? undefined : boost.element), x, y, 0, radius / SCORCH_VFX);
  }
  if (has('soulfeed')) feed(host, p, boost, hit);

  // Branching Last Stand Skill Evolutions (shared keyword/element rules)
  const evo = boost.evolution;
  if (!evo) return;
  if (evo === 'cataclysm') {
    const r = radius * 1.25;
    const burnDps = Math.max(8, p.stats.damage * 0.6 * boost.power);
    const splash = Math.max(8, Math.round(p.stats.damage * 0.65 * boost.power * p.stats.cursedDamageMult));
    host.emitShockwave(x, y, r, 0.04, 0.28, PALETTE.EMBER_BRIGHT);
    host.spawnBurst(x, y, 10, PALETTE.EMBER_BRIGHT, 95);
    for (const e of [...host.enemies]) {
      if (e.hp <= 0 || e.state === 'spawning' || e.asleep || Math.hypot(e.x - x, e.y - y) > r + e.radius) continue;
      ignite(p, e, burnDps, 3.5);
      damageEnemy(host, e, splash, 0, 0, false, p, true, undefined);
    }
  } else if (evo === 'tempest') {
    for (const e of hit.slice(0, 3)) {
      triggerChainLightning(host, e, Math.max(10, 14 * boost.power * p.stats.cursedDamageMult), 3, p, undefined);
    }
  } else if (evo === 'glacier') {
    for (const e of hit) {
      if (e.hp > 0) afterHit(host, p, e, 'ice', Math.max(10, 14 * boost.power));
    }
    if (hit.some((e) => isFrozen(e))) {
      const nova = Math.round(p.stats.damage * 0.9 * boost.power * p.stats.cursedDamageMult);
      host.emitVfx('gem_frost', x, y, 0, 48 / SCORCH_VFX);
      for (const e of [...host.enemies]) {
        if (e.hp <= 0 || e.state === 'spawning' || e.asleep || Math.hypot(e.x - x, e.y - y) > 48 + e.radius) continue;
        damageEnemy(host, e, nova, 0, 0, false, p, true, undefined);
      }
    }
  } else if (evo === 'singularity') {
    const reach = radius * 2.1;
    for (const e of [...host.enemies]) {
      const dx = x - e.x;
      const dy = y - e.y;
      if (e.hp <= 0 || e.asleep || e.state === 'spawning' || Math.hypot(dx, dy) > reach) continue;
      if (e.kind !== 'boss') {
        const pull = SLIDE * 0.9 * (e.kind === 'brute' ? 0.5 : 1);
        e.vx = dx * pull;
        e.vy = dy * pull;
      }
      pulled(host, p, e, boost);
    }
    host.emitVfx('gem_vacuum', x, y, 0, reach / 72);
    const evoKills = hit.filter((e) => e.hp <= 0).length;
    if (evoKills > 0) {
      const refund = Math.min(evoKills * 0.35, cooldownOf(p, boost.slot) * 0.6);
      p.cooldowns[boost.slot] = Math.max(0, p.cooldowns[boost.slot] - refund);
    }
  }
}

function burn(host: EngineHost, { ownerId, x, y, radius, boost }: Scorch): void {
  const owner = host.players.find((pl) => pl.id === ownerId);
  if (!owner) return;
  const hit = host.enemies.filter((e) => e.hp > 0 && e.state !== 'spawning' && !e.asleep && Math.hypot(e.x - x, e.y - y) <= radius + e.radius);
  for (const e of hit) damageEnemy(host, e, SCORCH_DAMAGE * boost.power * owner.stats.cursedDamageMult, 0, 0, false, owner, true, boost);
  if (hit.length > 0) host.spawnBurst(x, y, 3, PALETTE.EMBER, 50);
  if (boost.gems.includes('soulfeed')) feed(host, owner, boost, hit);
}

/** Ground that Scorch gems left burning. */
export function updateScorches(host: EngineHost, dt: number): void {
  for (const scorch of host.scorches) {
    const ticks = Math.floor(scorch.age / SCORCH_TICK);
    scorch.age += dt;
    if (Math.floor(scorch.age / SCORCH_TICK) > ticks) burn(host, scorch);
  }
  host.scorches = host.scorches.filter((s) => s.age < SCORCH_SEC);
}
