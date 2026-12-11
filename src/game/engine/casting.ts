import { ELEMENTS } from '../elements';
import { LAW_RULES } from '../balance';
import { coolOff, isEmpowered, keeps, reachesOverdrive, spendCharge } from '../laws';
import { hasCapstone, hasNode } from '../passives';
import { PALETTE } from '../palette';
import { aurasRunning, boostFor, cooldownOf, getSkill, heatFactor, heatLimit, heatNeeded, isAuraOn, MAX_AURAS, setElement, SLOTS, waitFor } from '../skills';
import type { Boost } from '../skills/gems';
import type { AuraSkill, CastSkill, Covered } from '../skills/types';
import type { Player, Vec2 } from '../types';
import { addHeat, damageEnemy, triggerChainLightning } from './combat';
import type { EngineHost } from './EngineContext';
import { grantPartyWard, onForgeEmpoweredCast, readyForgeIcd } from './forgeEffects';
import { afterHit, gainWard, ignite, isFrozen } from './keywords';

/** A press this soon before a skill is ready still counts. */
const BUFFER_SEC = 0.13;
const OVERDRIVE_COST = 20;
const PULSE_SEC = 0.5;
/** Friends this near share an aura. */
const AURA_REACH = 90;
const SPLIT_TURN = 0.5;
const ECHO_SEC = 0.5;
const ECHO_POWER = 0.5;
/** Skills come back this much faster in the hub, for trying them out. */
const HUB_SPEED = 4;
const Q_SLOT = 1;
const LANTERN_NEAR = 220;
const LANTERN_SIGHT = 150;
const LANTERN_TORCHES = 2;
const LANTERN_POWER = 0.4;

/** Does something as if the hero aimed at `to`. */
function aimedAt(p: Player, to: Vec2, act: () => void): void {
  const { mouseX, mouseY } = p.input;
  const { aimAngle } = p;
  p.input.mouseX = to.x;
  p.input.mouseY = to.y;
  p.aimAngle = Math.atan2(to.y - p.y, to.x - p.x);
  act();
  p.input.mouseX = mouseX;
  p.input.mouseY = mouseY;
  p.aimAngle = aimAngle;
}

/** One cast, or three with a Split gem. */
function release(host: EngineHost, p: Player, skill: CastSkill, empowered: boolean, boost: Boost, extra = false): void {
  skill.cast({ host, p, empowered, boost, extra });
  if (!boost.gems.includes('split')) return;
  const dx = p.input.mouseX - p.x;
  const dy = p.input.mouseY - p.y;
  for (const turn of [-SPLIT_TURN, SPLIT_TURN]) {
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    aimedAt(p, { x: p.x + dx * cos - dy * sin, y: p.y + dx * sin + dy * cos }, () => skill.cast({ host, p, empowered, boost, extra: true }));
  }
}

/** The Lantern passive: the nearest lit torches cast it too, each at a monster near itself. */
function castFromTorches(host: EngineHost, p: Player, skill: CastSkill, empowered: boolean, boost: Boost): void {
  // A dash would carry the hero off.
  if (skill.id === 'emberstep') return;
  const torches = host.props
    .filter((t) => t.kind === 'torch' && t.lit && Math.hypot(t.x - p.x, t.y - p.y) < LANTERN_NEAR)
    .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))
    .slice(0, LANTERN_TORCHES);
  const { x, y } = p;
  for (const torch of torches) {
    const target = host.enemies.find((e) => e.hp > 0 && !e.asleep && Math.hypot(e.x - torch.x, e.y - torch.y) < LANTERN_SIGHT);
    if (!target) continue;
    p.x = torch.x;
    p.y = torch.y + 8;
    const thrown = host.emberOrbs.length;
    aimedAt(p, target, () => skill.cast({ host, p, empowered, boost: { ...boost, power: boost.power * LANTERN_POWER }, extra: true }));
    for (const orb of host.emberOrbs.slice(thrown)) orb.planted = true;
    p.x = x;
    p.y = y;
  }
}

/** Does what skills put off until now. */
export function updateLater(host: EngineHost): void {
  const due = host.later.filter((task) => task.at <= host.time);
  if (due.length === 0) return;
  host.later = host.later.filter((task) => task.at > host.time);
  for (const { playerId, act } of due) if (host.players.some((p) => p.id === playerId)) act();
}

/** Repeats what Echo gems asked for. */
export function updateEchoes(host: EngineHost): void {
  const due = host.echoes.filter((echo) => echo.at <= host.time);
  if (due.length === 0) return;
  host.echoes = host.echoes.filter((echo) => echo.at > host.time);
  for (const { playerId, skillId, empowered, boost, aim } of due) {
    const p = host.players.find((pl) => pl.id === playerId);
    const skill = getSkill(skillId);
    if (!p || p.downed || !skill || skill.kind === 'aura') continue;
    aimedAt(p, aim, () => release(host, p, skill, empowered, { ...boost, power: boost.power * ECHO_POWER }, true));
  }
}

function castSkill(host: EngineHost, p: Player, slot: number, skill: CastSkill): void {
  const overdrive = p.inOverdrive && p.burnoutTimer <= 0;
  const inDebt = keeps(p, 'thermal_debt');
  // Under Imprisonment, Heat only rises.
  // An Overburn skill gets no such relief: it adds its Heat even in Overdrive.
  // Last Stand: skills neither cost nor add Heat — kills feed it, Release spends it.
  const spends = overdrive && !keeps(p, 'imprisonment') && !p.gear.gems[slot].includes('overburn') && host.room.mission?.kind !== 'survive';
  const cried = skill.kind === 'attack' && p.warCries > 0;
  const empowered = cried || isEmpowered(p, skill.kind);
  if (skill.kind !== 'vent') {
    if (cried) {
      p.warCries -= 1;
    } else if (spends) {
      p.heat = Math.max(0, p.heat - OVERDRIVE_COST * heatFactor(p, slot));
      p.inOverdrive = reachesOverdrive(p);
    }
    // In debt every one is, so there is no need to say so.
    if (empowered && !inDebt) host.spawnFloatingText(p.x, p.y - 16, 'EMPOWERED!', PALETTE.EMBER_BRIGHT);
  }
  p.cooldowns[slot] += cooldownOf(p, slot);
  // Release cannot be spammed in Last Stand: a short lockout after every vent.
  if (host.room.mission?.kind === 'survive' && skill.kind === 'vent') p.cooldowns[slot] = Math.max(p.cooldowns[slot], 1.2);
  p.castDuration = p.castTimer = 0.38;
  const boost = boostFor(p, slot);
  if (keeps(p, 'inversion') && skill.kind === 'attack' && !cried) boost.power *= spendCharge(p);
  if (boost.prism) setElement(boost, skill, ELEMENTS[p.prismTurns[slot]++ % ELEMENTS.length]);
  release(host, p, skill, empowered, boost);
  if (boost.evolution === 'glacier') gainWard(p, 8, host);
  if (boost.evolution === 'bastion') {
    grantPartyWard(host, p, 12);
    // Cooling is a penalty in Last Stand (Heat is the resource there), so Bastion skips it in survive.
    if (host.room.mission?.kind !== 'survive') coolOff(p, 10, 'help');
  }
  if (boost.evolution === 'overclock') {
    host.echoes.push({
      at: host.time + 0.45,
      playerId: p.id,
      skillId: skill.id,
      empowered,
      boost: { ...boost, power: boost.power * (0.65 / ECHO_POWER), evolution: undefined },
      aim: { x: p.input.mouseX, y: p.input.mouseY },
    });
  }
  if (empowered && skill.kind !== 'vent') {
    onForgeEmpoweredCast(host, p, slot);
    if (hasNode(p, 'dawn.6')) grantPartyWard(host, p, 10);
  }
  if (slot === Q_SLOT && skill.kind === 'attack' && hasCapstone(p, 'lantern')) castFromTorches(host, p, skill, empowered, boost);
  if (boost.gems.includes('echo')) {
    host.echoes.push({ at: host.time + ECHO_SEC, playerId: p.id, skillId: skill.id, empowered, boost, aim: { x: p.input.mouseX, y: p.input.mouseY } });
  }
  const heat = host.room.mission?.kind === 'survive' && skill.kind !== 'vent' ? 0 : inDebt ? LAW_RULES.debt.cost : spends ? 0 : skill.heat;
  if (!cried && heat > 0) addHeat(host, p, heat * heatFactor(p, slot) * p.stats.heatGainMult);
}

function toggleAura(host: EngineHost, p: Player, slot: number, skill: AuraSkill): void {
  const on = !isAuraOn(p, slot);
  if (on && aurasRunning(p) >= MAX_AURAS) {
    host.spawnFloatingText(p.x, p.y - 12, `${MAX_AURAS} AURAS AT MOST`, PALETTE.BONE_SHADE);
    return;
  }
  p.aurasOn ^= 1 << slot;
  // Switching one on must not burn you out on the spot.
  if (p.burnoutTimer <= 0) p.heat = Math.min(p.heat, heatLimit(p) - 1);
  host.spawnFloatingText(p.x, p.y - 14, `${skill.name.toUpperCase()} ${on ? 'ON' : 'OFF'}`, on ? skill.color : PALETTE.BONE_SHADE);
  host.emitSfx(on ? 'torchKindle' : 'torchSnuff', p);
}

/** What stops a slot from being cast right now, if anything. */
function whyNot(host: EngineHost, p: Player, slot: number, skill: CastSkill): string | undefined {
  if (skill.kind === 'vent' && p.burnoutTimer > 0) return 'BURNOUT';
  // Last Stand skills neither cost nor are gated by Heat — except Release, which needs Heat to spend.
  // Burnout stops everything for its full duration: no skills, no Release, no aura toggles.
  if (host.room.mission?.kind === 'survive') {
    if (p.burnoutTimer > 0 || p.burntOut) return 'BURNOUT';
    if (skill.kind === 'vent' && p.heat <= 0) return 'NO HEAT';
    return skill.blocked?.(p);
  }
  const need = heatNeeded(p, slot);
  const heat = need === 0 ? '' : p.burnoutTimer > 0 ? 'BURNOUT' : p.heat < need ? `NEED ${need}% HEAT` : '';
  return heat || skill.blocked?.(p);
}

/** Skills with a Reflex gem go off by themselves as the hero dashes. */
export function castReflexes(host: EngineHost, p: Player): void {
  for (let slot = 0; slot < SLOTS; slot++) {
    const skill = getSkill(p.gear.skills[slot]);
    if (!skill || skill.kind === 'aura' || p.localModal !== 'none' || waitFor(p, slot) > 0) continue;
    if (boostFor(p, slot).gems.includes('reflex') && !whyNot(host, p, slot, skill)) castSkill(host, p, slot, skill);
  }
}

/** Casts whatever the player pressed. In the viral slice the hero casts by themselves. */
export function updateCasting(host: EngineHost, p: Player, dt: number): void {
  const pressed = p.input.casts;
  p.input.casts = 0;
  const viral = Boolean(p.viralAuto);
  for (let slot = 0; slot < SLOTS; slot++) {
    p.cooldowns[slot] = Math.max(0, p.cooldowns[slot] - dt * (host.room.roomType === 'hub' ? HUB_SPEED : 1));
    p.castBuffer[slot] = Math.max(0, p.castBuffer[slot] - dt);
    const manual = Boolean((pressed >> slot) & 1);
    const isNew = manual || viral;
    if (isNew) p.castBuffer[slot] = BUFFER_SEC;
    const skill = getSkill(p.gear.skills[slot]);
    // Heat-ready cue: chime once on the upward crossing into castable (manual play only;
    // auto-fire casts the instant it can, so there is nothing to announce).
    if (!viral && skill && skill.kind !== 'aura' && p.localModal === 'none') {
      const readyNow = waitFor(p, slot) <= 0 && !whyNot(host, p, slot, skill);
      const prev = (p.heatReadyPrev ??= Array(SLOTS).fill(false));
      if (readyNow && !prev[slot] && heatNeeded(p, slot) > 0) host.emitSfx('heatReady', p);
      prev[slot] = readyNow;
    }
    if (p.castBuffer[slot] <= 0 || !skill || p.localModal !== 'none') continue;
    if (skill.kind === 'aura') {
      p.castBuffer[slot] = 0;
      if (host.room.mission?.kind === 'survive' && (p.burnoutTimer > 0 || p.burntOut) && !isAuraOn(p, slot)) continue;
      if (viral && isAuraOn(p, slot)) continue;
      if (viral && aurasRunning(p) >= MAX_AURAS) continue;
      toggleAura(host, p, slot, skill);
      continue;
    }
    // A Reflex gem takes the key away — except there is no dash to wait for in the viral slice.
    if (boostFor(p, slot).gems.includes('reflex') && !viral) {
      p.castBuffer[slot] = 0;
      if (manual) host.spawnFloatingText(p.x, p.y - 12, 'DASH TO CAST IT', PALETTE.BONE_SHADE);
      continue;
    }
    // Auto-fire: attack skills go off by themselves at monsters in reach. In Last Stand the
    // Release NEVER fires itself — the player chooses the moment. (Other modes keep the cluster auto-Nova.)
    if (viral && skill.kind === 'vent' && !manual) {
      p.castBuffer[slot] = 0;
      if (host.room.mission?.kind === 'survive') continue;
      const clustered = host.enemies.filter((e) => e.hp > 0 && Math.hypot(e.x - p.x, e.y - p.y) < 170).length;
      if (!(p.heat >= 60 && clustered >= 3)) continue;
    }
    if (viral && skill.kind !== 'vent') {
      const near = host.enemies.some(
        (e) => e.hp > 0 && !e.asleep && e.state !== 'spawning' && Math.hypot(e.x - p.x, e.y - p.y) < 420
      );
      if (!near) continue;
    }
    if (manual && skill.again?.(host, p)) {
      p.castBuffer[slot] = 0;
      continue;
    }
    if (waitFor(p, slot) > 0) continue;
    const need = heatNeeded(p, slot);
    // There is nothing in the hub to build up Heat on.
    if (need > 0 && isNew && host.room.roomType === 'hub') p.heat = Math.max(p.heat, need);
    const why = whyNot(host, p, slot, skill);
    if (why) {
      if (manual) host.spawnFloatingText(p.x, p.y - 12, why, PALETTE.BONE_SHADE);
      continue;
    }
    p.castBuffer[slot] = 0;
    castSkill(host, p, slot, skill);
  }
}

/** Everyone each aura covers right now. Two of the same don't stack: a hero is listed once. */
export function coveredByAuras(players: Player[], survive = false): Map<AuraSkill, Covered[]> {
  const out = new Map<AuraSkill, Covered[]>();
  const standing = players.filter((p) => !p.downed && !p.extracted);
  for (const wearer of standing) {
    // Burnout silences auras in Last Stand only; Hunt/Descent keep the frozen behavior.
    if (survive && (wearer.burnoutTimer > 0 || wearer.burntOut)) continue;
    for (let slot = 0; slot < SLOTS; slot++) {
      const skill = getSkill(wearer.gear.skills[slot]);
      if (skill?.kind !== 'aura' || !isAuraOn(wearer, slot)) continue;
      const boost = boostFor(wearer, slot);
      const covered = out.get(skill) ?? [];
      out.set(skill, covered);
      for (const hero of standing) {
        if (Math.hypot(hero.x - wearer.x, hero.y - wearer.y) > AURA_REACH * boost.size || covered.some((c) => c.hero === hero)) continue;
        covered.push({ hero, wearer, boost });
      }
    }
  }
  return out;
}

export function updateAuras(host: EngineHost, dt: number): void {
  if (Math.floor(host.time / PULSE_SEC) === Math.floor((host.time - dt) / PULSE_SEC)) return;
  for (const [skill, covered] of coveredByAuras(host.players, host.room.mission?.kind === 'survive')) {
    skill.pulse(host, covered);
    const wearers = new Set<Player>();
    for (const { hero, wearer, boost } of covered) {
      if (hasNode(wearer, 'dawn.2') && readyForgeIcd(hero, `dawn2:${wearer.id}`, 0.45, host.time)) {
        gainWard(hero, 4, host);
      }
      if (!wearers.has(wearer)) {
        wearers.add(wearer);
        if (boost.evolution === 'bastion') {
          grantPartyWard(host, wearer, 6);
          if (host.room.mission?.kind !== 'survive') coolOff(wearer, 4, 'help');
        } else if (boost.evolution === 'cataclysm' || boost.evolution === 'glacier' || boost.evolution === 'tempest') {
          const reach = AURA_REACH * boost.size;
          const nearby = host.enemies.filter((e) => e.hp > 0 && e.state !== 'spawning' && !e.asleep && Math.hypot(e.x - wearer.x, e.y - wearer.y) <= reach);
          if (boost.evolution === 'cataclysm') {
            for (const e of nearby) ignite(wearer, e, Math.max(6, wearer.stats.damage * 0.4 * boost.power), 3);
          } else if (boost.evolution === 'glacier') {
            for (const e of nearby) {
              afterHit(host, wearer, e, 'ice', wearer.stats.damage * 0.4 * boost.power);
              // An aura has no landing for the Glacier nova, and same-element pulses cannot reaction-shatter:
              // in Last Stand the frozen monster itself shatters instead of only freezing.
              if (host.room.mission?.kind === 'survive' && isFrozen(e)) {
                damageEnemy(host, e, Math.round(wearer.stats.damage * 0.9 * boost.power * wearer.stats.cursedDamageMult), 0, 0, false, wearer, true, undefined);
              }
            }
          } else if (boost.evolution === 'tempest' && nearby[0]) {
            triggerChainLightning(host, nearby[0], Math.max(8, wearer.stats.damage * 0.55 * boost.power), 2, wearer, boost);
          }
        }
      }
    }
  }
}
