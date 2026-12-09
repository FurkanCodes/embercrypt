import { BOSS_HUNT, ELEMENT_RULES, KEYWORD_RULES as K } from '../balance';
import type { Element } from '../elements';
import { forgedAmount, hasForge } from '../forge';
import { coolOff } from '../laws';
import { hasNode } from '../passives';
import type { Boost } from '../skills/gems';
import type { Enemy, Player } from '../types';
import { findNearestEnemy } from './ai';
import { addBossBreak } from './bosses';
import { damageEnemy } from './combat';
import type { EngineHost } from './EngineContext';
import { arcForgeLightning, readyForgeIcd } from './forgeEffects';
import { buildJaggedArc } from './helpers';

/**
 * Burn, Freeze, Shock, Pull and Ward: the few words builds are made of. Anything
 * may apply one and anything may use one, so builds nobody planned can work.
 * Bosses take part in all of them, but are never held or moved. Only the host
 * runs this.
 */

/** Ward soaks damage before health. It never passes a hero's health. */
export function gainWard(p: Player, amount: number, host?: EngineHost): void {
  if (p.downed || amount <= 0) return;
  const soloPact = hasForge(p, 'asc_armour_aegis_pact') && (!host || host.players.length === 1);
  const mult = (1 + forgedAmount(p, 'warding')) * (soloPact ? 1.25 : 1);
  p.ward = Math.min(p.maxHp, p.ward + amount * mult);
  p.wardFadeAt = p.runTime + K.ward.holdSec + (soloPact ? 1.5 : 0);
  if (host && host.players.length > 1 && hasForge(p, 'asc_armour_aegis_pact')) {
    for (const ally of host.players) {
      if (ally === p || ally.downed || Math.hypot(ally.x - p.x, ally.y - p.y) > 130) continue;
      ally.ward = Math.min(ally.maxHp, ally.ward + amount * 0.5 * (1 + forgedAmount(ally, 'warding')));
      ally.wardFadeAt = Math.max(ally.wardFadeAt, ally.runTime + K.ward.holdSec);
    }
  }
}

export function fadeWard(p: Player, dt: number): void {
  if (p.ward > 0 && p.runTime >= p.wardFadeAt) p.ward = Math.max(0, p.ward - K.ward.fade * dt);
}

export function isBurning(e: Enemy): boolean {
  return e.mark === 'fire';
}

export function isFrozen(e: Enemy): boolean {
  return (e.frozen ?? 0) > 0;
}

/** What the keywords on a monster, and the hero's nodes, multiply a hit by. */
export function keywordDamage(host: EngineHost, p: Player, e: Enemy): number {
  let more = 1;
  if (e.mark === 'lightning') {
    const bonus = (hasNode(p, 'lantern.3') ? K.shock.conductor : 0) + (hasNode(p, 'dawn.3') ? K.shock.conductor : 0);
    more *= (ELEMENT_RULES.shocked + bonus) * (1 + forgedAmount(p, 'charged'));
  }
  if ((e.pulled ?? 0) > 0) more *= 1 + forgedAmount(p, 'weighted');
  if (isFrozen(e)) more *= (e.kind === 'boss' ? K.freeze.bossTaken : 1) + (hasNode(p, 'lantern.7') ? K.freeze.deepWinter : 0);
  if (isBurning(e) && hasNode(p, 'inferno.3')) more *= K.burn.sear;
  if ((e.pulled ?? 0) > 0 && hasNode(p, 'gravity.1')) more *= K.pull.heft;
  if (hasNode(p, 'gravity.5')) {
    let near = 0;
    for (const o of host.enemies) if (o !== e && o.hp > 0 && Math.abs(o.x - e.x) < K.pull.crowdReach && Math.abs(o.y - e.y) < K.pull.crowdReach) near++;
    more *= 1 + Math.min(K.pull.crowdMax, near * K.pull.crowdEach);
  }
  return more;
}

/** Sets a monster burning. The hottest fire wins. */
export function ignite(p: Player, e: Enemy, dps: number, sec: number): void {
  e.burn = Math.max(isBurning(e) ? (e.burn ?? 0) : 0, dps);
  e.mark = 'fire';
  e.markLeft = Math.max(sec * (hasNode(p, 'inferno.7') ? 2 : 1), e.markLeft ?? 0);
  e.markBy = p.id;
}

/** Cold builds up until it freezes. Elites take more of it, and bosses more still. */
function chill(host: EngineHost, p: Player, e: Enemy): void {
  if (isFrozen(e)) return;
  const stubborn = e.kind === 'boss' ? K.freeze.boss : e.elite ? K.freeze.elite : 1;
  e.chill =
    (e.chill ?? 0) +
    K.freeze.perHit *
      stubborn *
      (hasNode(p, 'lantern.1') ? K.freeze.coldGlass : 1) *
      (hasNode(p, 'dawn.3') ? 1.35 : 1) *
      (1 + forgedAmount(p, 'rimed'));
  if (e.chill < 1) return;
  e.chill = 0;
  e.frozen = K.freeze.sec + (hasNode(p, 'lantern.7') ? 1 : 0);
  host.spawnFloatingText(e.x, e.y - e.radius - 10, e.kind === 'boss' ? 'BRITTLE' : 'FROZEN', '#aeeaec');
  host.emitVfx('gem_frost', e.x, e.y, 0, (e.radius + 6) / 40);
  // A boss is never held, but Assault wind-ups break and Exposure feeds the Break bar.
  if (e.kind === 'boss') {
    if (e.bossCycleState === 'exposure') {
      addBossBreak(host, e, (e.bossBreakMax ?? 100) * BOSS_HUNT.bossCycle.freezeBreakFill);
    } else if (e.state === 'windup') {
      e.state = 'recover';
      e.stateTimer = 0.6;
    }
  }
  if (hasNode(p, 'lantern.2')) gainWard(p, K.freeze.ward, host);
  if (hasNode(p, 'lantern.5')) coolOff(p, K.freeze.cools, 'help');
  if (hasForge(p, 'syn_frost_ward') && readyForgeIcd(p, 'syn_frost_ward', 0.4, host.time)) {
    gainWard(p, 10, host);
    coolOff(p, 6, 'help');
  }
}

/**
 * A pull reaches a monster. Whatever called this moves the small ones; bosses and
 * elites also build Compression, which crushes them when full.
 */
export function pulled(host: EngineHost, p: Player, e: Enemy, boost: Boost | undefined): void {
  if (e.hp <= 0) return;
  const fresh = (e.pulled ?? 0) <= 0;
  e.pulled = K.pull.sec;
  if (fresh) {
    if (hasNode(p, 'gravity.2')) gainWard(p, K.pull.ward, host);
    if (hasNode(p, 'gravity.4')) spreadPulled(host, p, e);
    if (hasForge(p, 'syn_gravity_surge') && readyForgeIcd(p, 'syn_gravity', 0.6, host.time)) {
      arcForgeLightning(host, p, e, 18, 95, 1, new Set([e.id]));
    }
  }
  if (e.kind !== 'boss' && !e.elite) return;
  // At most so often, however many things pull at once.
  if ((e.squeezeAt ?? 0) > host.time) return;
  e.squeezeAt = host.time + K.pull.every;
  e.compression =
    (e.compression ?? 0) +
    K.pull.build * (hasNode(p, 'gravity.6') ? 2 : 1) * (hasNode(p, 'powder.5') ? 1.5 : 1) * (e.kind === 'boss' ? K.pull.boss : 1);
  if (e.compression < 1) return;
  e.compression = 0;
  if (hasNode(p, 'gravity.2')) gainWard(p, K.pull.crushWard, host);
  if (hasForge(p, 'syn_gravity_surge') && readyForgeIcd(p, 'syn_gravity', 0.6, host.time)) {
    arcForgeLightning(host, p, e, 18, 95, 1, new Set([e.id]));
  }
  host.spawnFloatingText(e.x, e.y - e.radius - 14, 'CRUSHED', '#d9a0ff');
  host.emitVfx('gem_vacuum', e.x, e.y, 0, 0.6);
  host.emitSfx('barrelExplode', e);
  if (e.kind === 'boss' && e.bossCycleState === 'exposure') {
    addBossBreak(host, e, (e.bossBreakMax ?? 100) * BOSS_HUNT.bossCycle.crushBreakFill);
  }
  damageEnemy(host, e, K.pull.crush * (boost?.power ?? 1) * p.stats.cursedDamageMult, 0, 0, true, p, false, undefined, 'crush');
}

/** The Gravity branch's fourth node: what one pulled monster carries, those beside it catch. */
function spreadPulled(host: EngineHost, p: Player, from: Enemy): void {
  if (!from.mark) return;
  for (const o of host.enemies) {
    if (o === from || o.hp <= 0 || o.mark || Math.hypot(o.x - from.x, o.y - from.y) > K.pull.spreadReach) continue;
    if (from.mark === 'fire') ignite(p, o, from.burn ?? 0, from.markLeft ?? ELEMENT_RULES.markSec);
    else Object.assign(o, { mark: from.mark, markLeft: from.markLeft, markBy: p.id });
  }
}

/** After a skill's hit: what its element leaves behind. Reactions are `reactions.ts`'s. */
export function afterHit(host: EngineHost, p: Player, e: Enemy, element: Element, damage: number): void {
  if (element === 'ice') chill(host, p, e);
  if (element === 'fire' && isBurning(e)) {
    const mult =
      (hasNode(p, 'inferno.1') ? K.burn.kindling : 1) *
      (hasNode(p, 'powder.1') ? 1.3 : 1) *
      (hasNode(p, 'dawn.3') ? 1.35 : 1) *
      (1 + forgedAmount(p, 'kindled'));
    e.burn = Math.max(e.burn ?? 0, damage * K.burn.share * mult);
  }
}

/** Before a skill's hit: nodes that use up or lean on what a monster carries. */
export function onSkillHit(host: EngineHost, p: Player, e: Enemy, boost?: Boost): void {
  const skillId = boost ? p.gear.skills[boost.slot] : undefined;
  if (hasNode(p, 'powder.2') && readyForgeIcd(p, 'powder2', 0.12, host.time)) {
    gainWard(p, 3, host);
  }
  if (hasNode(p, 'scrapper.6') && Math.hypot(e.x - p.x, e.y - p.y) <= 95) {
    chill(host, p, e);
  }
  if (
    hasNode(p, 'powder.3') &&
    isBurning(e) &&
    (skillId === 'blast_keg' || skillId === 'breach_charge' || skillId === 'powder_trail') &&
    readyForgeIcd(p, `powder3:${e.id}`, 0.4, host.time)
  ) {
    arcForgeLightning(host, p, e, 14, 85, 1, new Set([e.id]));
    damageEnemy(host, e, 14 * p.stats.cursedDamageMult, 0, 0, false, p, false, undefined, 'detonation');
    if (e.hp <= 0) return;
  }
  if (hasNode(p, 'oath.5') && (skillId === 'oath_seal' || skillId === 'sunfall')) {
    if (e.mark === 'lightning' || isFrozen(e)) {
      damageEnemy(host, e, 14 * (boost?.power ?? 1) * p.stats.cursedDamageMult, 0, 0, true, p, false, undefined, 'detonation');
      if (e.hp <= 0) return;
    }
    e.squeezeAt = 0;
    pulled(host, p, e, boost);
    e.squeezeAt = 0;
    pulled(host, p, e, boost);
  }

  if (!isBurning(e)) return;
  if (hasNode(p, 'inferno.6') && (p.harvestAt ?? 0) <= host.time) {
    p.harvestAt = host.time + K.burn.harvestEvery;
    p.heat = Math.max(0, p.heat - K.burn.harvest);
  }
  if (!hasNode(p, 'inferno.5')) return;
  // A Burn made to last longer is worth no more to use up, or duration would multiply this.
  const rest = (e.burn ?? 0) * Math.max(0, Math.min(e.markLeft ?? 0, ELEMENT_RULES.markSec)) * K.burn.detonate;
  if (rest < 1) return;
  e.mark = undefined;
  e.burn = 0;
  host.emitVfx('powder_pop', e.x, e.y, 0, 0.8);
  damageEnemy(host, e, rest, 0, 0, true, p, false, undefined, 'detonation');
}

/** A monster carrying something has died. */
export function onKeywordKill(host: EngineHost, p: Player, e: Enemy): void {
  if (hasNode(p, 'powder.6') && (isBurning(e) || (e.fused ?? 0) >= host.time)) {
    p.gear.skills.forEach((id, slot) => {
      if (id === 'blast_keg' || id === 'breach_charge' || id === 'powder_trail') {
        p.cooldowns[slot] = Math.max(0, p.cooldowns[slot] - 0.6);
      }
    });
  }
  if (isBurning(e)) {
    if (hasNode(p, 'inferno.2')) gainWard(p, K.burn.ward, host);
    if (hasForge(p, 'syn_cinder_leech')) {
      coolOff(p, 8, 'help');
      gainWard(p, 3, host);
    }
    if (hasNode(p, 'furnace.4') && readyForgeIcd(p, 'furnace4', 0.3, host.time)) {
      coolOff(p, 7, 'help');
      p.forgeSpeedTimer = Math.max(p.forgeSpeedTimer ?? 0, 2.0);
    }
    if (hasNode(p, 'inferno.4')) {
      for (const o of host.enemies) {
        if (o.hp > 0 && !o.asleep && Math.hypot(o.x - e.x, o.y - e.y) <= K.burn.spreadReach) ignite(p, o, e.burn ?? 0, ELEMENT_RULES.markSec);
      }
    }
  }
  if (e.mark === 'lightning' && hasForge(p, 'syn_thermocell') && readyForgeIcd(p, 'syn_thermocell', 0.25, host.time)) {
    coolOff(p, 10, 'help');
  }
  if (e.mark !== 'lightning' || !hasNode(p, 'lantern.6')) return;
  const next = findNearestEnemy(host, e.x, e.y, K.shock.arcReach, new Set([e.id]));
  if (!next) return;
  host.lightningArcs.push({ points: buildJaggedArc(e.x, e.y, next.x, next.y), life: 0.18, maxLife: 0.18 });
  Object.assign(next, { mark: 'lightning', markLeft: ELEMENT_RULES.markSec, markBy: p.id });
  // A moment later, so a chain of deaths doesn't run inside itself.
  host.later.push({ at: host.time + 0.1, playerId: p.id, act: () => damageEnemy(host, next, K.shock.arc * p.stats.cursedDamageMult, 0, 0, false, p) });
}
