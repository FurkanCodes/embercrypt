import { ELEMENT_RULES } from '../balance';
import { hasForge } from '../forge';
import { coolOff } from '../laws';
import { PALETTE } from '../palette';
import { hasNode } from '../passives';
import { cooldownOf } from '../skills';
import type { Enemy, Player, Projectile, Vec2 } from '../types';
import { findNearestEnemy } from './ai';
import { damageEnemy } from './combat';
import type { EngineHost } from './EngineContext';
import { buildJaggedArc } from './helpers';
import { afterHit, gainWard, ignite, isBurning, pulled } from './keywords';

/** True once per `sec` for `key` on `p` (host runtime only). */
export function readyForgeIcd(p: Player, key: string, sec: number, now: number): boolean {
  const icd = (p.forgeIcd ??= {});
  if ((icd[key] ?? -Infinity) > now) return false;
  icd[key] = now + sec;
  return true;
}

/** Arcs lightning from `from` to up to `count` nearby enemies, dealing `dmg` and marking Shock. */
export function arcForgeLightning(
  host: EngineHost,
  p: Player,
  from: Vec2,
  dmg: number,
  reach: number,
  count: number,
  exclude = new Set<number>()
): void {
  let origin = from;
  for (let i = 0; i < count; i++) {
    const next = findNearestEnemy(host, origin.x, origin.y, reach, exclude);
    if (!next) break;
    exclude.add(next.id);
    host.lightningArcs.push({
      points: buildJaggedArc(origin.x, origin.y, next.x, next.y),
      life: 0.16,
      maxLife: 0.16,
    });
    next.mark = 'lightning';
    next.markLeft = ELEMENT_RULES.markSec;
    next.markBy = p.id;
    damageEnemy(host, next, dmg, 0, 0, false, p);
    origin = next;
  }
}

export function hasBurningNear(host: EngineHost, p: Player, reach = 95): boolean {
  return (
    hasForge(p, 'syn_burn_bulwark') &&
    host.enemies.some((e) => e.hp > 0 && !e.asleep && isBurning(e) && Math.hypot(e.x - p.x, e.y - p.y) <= reach)
  );
}

/** Stage II & III hooks when a player hits an enemy. */
export function onForgeHit(host: EngineHost, p: Player, enemy: Enemy, proj?: Projectile): void {
  if (hasForge(p, 'syn_conductor') && enemy.mark === 'lightning' && readyForgeIcd(p, 'syn_conductor', 0.4, host.time)) {
    gainWard(p, 4, host);
  }
  if (!proj) return;
  const dist = Math.hypot(enemy.x - p.x, enemy.y - p.y);
  if (p.inOverdrive && hasNode(p, 'furnace.1')) {
    ignite(p, enemy, Math.max(5, proj.damage * 0.45), ELEMENT_RULES.markSec);
  }
  if (dist <= 85 && hasNode(p, 'scrapper.3') && readyForgeIcd(p, 'scrapper3', 0.4, host.time)) {
    pulled(host, p, enemy, undefined);
  }
  if (hasNode(p, 'scrapper.4') && ((enemy.pulled ?? 0) > 0 || dist <= 70) && readyForgeIcd(p, 'scrapper4', 0.45, host.time)) {
    gainWard(p, 4, host);
  }
  if (proj.isCrit && hasNode(p, 'lancer.1')) {
    enemy.mark = 'lightning';
    enemy.markLeft = ELEMENT_RULES.markSec;
    enemy.markBy = p.id;
  }
  if (proj.pierceLeft > 0 && hasNode(p, 'lancer.3') && readyForgeIcd(p, 'lancer3', 0.35, host.time)) {
    pulled(host, p, enemy, undefined);
  }
  if (proj.forgeTag === 'scrapper_shock') {
    enemy.mark = 'lightning';
    enemy.markLeft = ELEMENT_RULES.markSec;
    enemy.markBy = p.id;
  }
  if (proj.forgeTag === 'riposte') {
    afterHit(host, p, enemy, 'ice', proj.damage);
  }
  if (proj.isCrit && hasForge(p, 'asc_starter_split')) {
    ignite(p, enemy, Math.max(6, proj.damage * 0.4), ELEMENT_RULES.markSec);
  }
  if (proj.forgeTag === 'focus') {
    enemy.mark = 'lightning';
    enemy.markLeft = ELEMENT_RULES.markSec;
    enemy.markBy = p.id;
    pulled(host, p, enemy, undefined);
  }
  if (proj.forgeTag === 'impaled') {
    proj.forgeTag = undefined;
    enemy.mark = 'lightning';
    enemy.markLeft = ELEMENT_RULES.markSec;
    enemy.markBy = p.id;
    host.emitShockwave(enemy.x, enemy.y, 44, 0.03, 0.28, PALETTE.CYAN);
    arcForgeLightning(host, p, enemy, Math.max(8, Math.round(proj.damage * 0.65)), 85, 2, new Set([enemy.id]));
  }
  if (proj.traits?.style === 'moth') {
    if (hasForge(p, 'asc_moth_swarm')) afterHit(host, p, enemy, 'ice', proj.damage);
    if (hasForge(p, 'asc_moth_stalker')) {
      if (enemy.elite || enemy.champion || enemy.kind === 'boss') {
        ignite(p, enemy, Math.max(7, proj.damage * 0.6), ELEMENT_RULES.markSec);
      }
      host.emitVfx('ember_orb_impact', enemy.x, enemy.y, 0, 0.55);
      for (const o of [...host.enemies]) {
        if (o === enemy || o.hp <= 0 || o.state === 'spawning' || Math.hypot(o.x - enemy.x, o.y - enemy.y) > 28 + o.radius) continue;
        damageEnemy(host, o, Math.max(4, Math.round(proj.damage * 0.5)), 0, 0, false, p);
      }
    }
    if (hasForge(p, 'asc_moth_lantern_guard') && readyForgeIcd(p, 'asc_moth_guard', 0.25, host.time)) {
      coolOff(p, 2, 'help');
      gainWard(p, 2, host);
    }
  }
  if (proj.traits?.style === 'flame') {
    if (hasForge(p, 'asc_dragon_wildfire')) {
      ignite(p, enemy, Math.max(5, proj.damage * 0.6), ELEMENT_RULES.markSec);
    }
    if (hasForge(p, 'asc_dragon_meltdown') && isBurning(enemy)) {
      const hits = (p.flameHits ??= new Map());
      const next = (hits.get(enemy.id) ?? 0) + 1;
      if (next >= 6) {
        hits.set(enemy.id, 0);
        const burstDmg = Math.max(12, Math.round((enemy.burn ?? 6) * 1.4));
        enemy.mark = undefined;
        enemy.burn = 0;
        host.emitVfx('powder_pop', enemy.x, enemy.y, 0, 0.9);
        for (const o of [...host.enemies]) {
          if (o.hp <= 0 || o.state === 'spawning' || Math.hypot(o.x - enemy.x, o.y - enemy.y) > 34 + o.radius) continue;
          damageEnemy(host, o, burstDmg, 0, 0, false, p, false, undefined, 'detonation');
        }
      } else {
        hits.set(enemy.id, next);
      }
    }
  }
  if (proj.traits?.style === 'slug' && hasForge(p, 'asc_rattle_pinball')) {
    enemy.mark = 'lightning';
    enemy.markLeft = ELEMENT_RULES.markSec;
    enemy.markBy = p.id;
  }
}

export function onForgeDashStart(host: EngineHost, p: Player): void {
  if (hasForge(p, 'syn_dash_ward')) {
    gainWard(p, 10, host);
    for (const e of [...host.enemies]) {
      if (e.hp > 0 && e.state !== 'spawning' && !e.asleep && Math.hypot(e.x - p.x, e.y - p.y) <= 52 + e.radius) {
        afterHit(host, p, e, 'ice', 8);
      }
    }
  }
  if (hasForge(p, 'asc_armour_vanguard')) {
    for (const e of [...host.enemies]) {
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const dist = Math.hypot(dx, dy);
      if (e.hp <= 0 || e.state === 'spawning' || e.asleep || dist > 56 + e.radius) continue;
      if (e.kind !== 'boss' && dist > 4) {
        e.vx += (dx / dist) * 120;
        e.vy += (dy / dist) * 120;
      }
      pulled(host, p, e, undefined);
      ignite(p, e, 8, ELEMENT_RULES.markSec);
    }
  }
}

export function onForgeOverdriveEnter(host: EngineHost, p: Player): void {
  if (!hasForge(p, 'syn_overdrive_shield') || !readyForgeIcd(p, 'syn_od_shield', 0.5, host.time)) return;
  gainWard(p, 16, host);
  p.cooldowns = p.cooldowns.map((c) => c * 0.85);
}

export function onForgeBurnout(host: EngineHost, p: Player): void {
  if (!hasForge(p, 'syn_burnout_nova')) return;
  gainWard(p, 14, host);
  host.emitVfx('gem_frost', p.x, p.y, 0, 1.4);
  for (const e of [...host.enemies]) {
    if (e.hp > 0 && e.state !== 'spawning' && !e.asleep && Math.hypot(e.x - p.x, e.y - p.y) <= 70 + e.radius) {
      afterHit(host, p, e, 'ice', 12);
    }
  }
}

export function onForgeEmpoweredCast(host: EngineHost, p: Player, slot: number): void {
  if (!hasForge(p, 'asc_charm_overclock')) return;
  p.cooldowns[slot] = Math.max(0, p.cooldowns[slot] - cooldownOf(p, slot) * 0.2);
  arcForgeLightning(host, p, p, Math.max(14, Math.round(p.stats.damage * 1.4)), 140, 1);
}

export function onForgeReaction(host: EngineHost, p: Player, at: Vec2): void {
  if (hasForge(p, 'syn_thermocell') && readyForgeIcd(p, 'syn_thermocell', 0.25, host.time)) {
    coolOff(p, 10, 'help');
  }
  if (hasForge(p, 'asc_charm_catalyst')) {
    gainWard(p, 6, host);
    for (const e of [...host.enemies]) {
      const dx = at.x - e.x;
      const dy = at.y - e.y;
      const dist = Math.hypot(dx, dy);
      if (e.hp <= 0 || e.state === 'spawning' || e.asleep || dist > 65 + e.radius) continue;
      if (e.kind !== 'boss' && dist > 4) {
        e.vx += (dx / dist) * 110;
        e.vy += (dy / dist) * 110;
      }
      pulled(host, p, e, undefined);
    }
  }
}

export function onForgeWardAbsorbed(host: EngineHost, p: Player): void {
  if (!hasForge(p, 'syn_ward_retaliate') || !readyForgeIcd(p, 'syn_ward_retaliate', 0.6, host.time)) return;
  arcForgeLightning(host, p, p, 18, 110, 2);
}

export function onForgeBastionHit(host: EngineHost, p: Player, hadWard: boolean): void {
  if (!hadWard || !hasForge(p, 'asc_armour_bastion') || !readyForgeIcd(p, 'asc_bastion', 0.4, host.time)) return;
  for (const e of [...host.enemies]) {
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (e.hp <= 0 || e.state === 'spawning' || e.kind === 'boss' || dist > 38 + e.radius) continue;
    const force = 150 / Math.max(1, dist);
    e.vx += dx * force;
    e.vy += dy * force;
  }
}

export function updateForgePlayerTick(host: EngineHost, p: Player, dt: number): void {
  if (p.forgeSpeedTimer && p.forgeSpeedTimer > 0) p.forgeSpeedTimer = Math.max(0, p.forgeSpeedTimer - dt);
  if (hasForge(p, 'asc_charm_equilibrium') && p.heat >= 35 && p.heat <= 75 && p.burnoutTimer <= 0) {
    p.forgeWardFrac = (p.forgeWardFrac ?? 0) + 3 * dt;
    if (p.forgeWardFrac >= 1) {
      const whole = Math.floor(p.forgeWardFrac);
      p.forgeWardFrac -= whole;
      gainWard(p, whole, host);
    }
  }
}

export function grantPartyWard(host: EngineHost, p: Player, amount: number, reach = 130): void {
  gainWard(p, amount, host);
  for (const ally of host.players) {
    if (ally !== p && !ally.downed && Math.hypot(ally.x - p.x, ally.y - p.y) <= reach) {
      gainWard(ally, amount, host);
    }
  }
}
