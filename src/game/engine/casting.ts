import { PALETTE } from '../palette';
import { AURA_HEAT, cooldownOf, getSkill, heatLimit, isAuraOn, MAX_AURAS, SLOTS } from '../skills';
import type { AuraSkill, CastSkill, Covered } from '../skills/types';
import type { Player } from '../types';
import { addHeat } from './combat';
import type { EngineHost } from './EngineContext';

/** A press this soon before a skill is ready still counts. */
const BUFFER_SEC = 0.13;
const OVERDRIVE_COST = 20;
const PULSE_SEC = 0.5;
/** Friends this near share an aura. */
const AURA_REACH = 90;

function castSkill(host: EngineHost, p: Player, slot: number, skill: CastSkill): void {
  const overdrive = p.inOverdrive && p.burnoutTimer <= 0;
  const cried = skill.kind === 'attack' && p.warCries > 0;
  if (skill.kind !== 'vent') {
    if (cried) {
      p.warCries -= 1;
    } else if (overdrive) {
      p.heat = Math.max(0, p.heat - OVERDRIVE_COST);
      p.inOverdrive = p.heat >= p.stats.overdriveMin;
    }
    if (cried || overdrive) host.spawnFloatingText(p.x, p.y - 16, 'EMPOWERED!', PALETTE.EMBER_BRIGHT);
  }
  p.cooldowns[slot] = cooldownOf(p, skill);
  p.castDuration = p.castTimer = 0.38;
  skill.cast({ host, p, empowered: cried || overdrive });
  if (!cried && !overdrive && skill.heat > 0) addHeat(host, p, skill.heat * p.stats.heatGainMult);
}

function toggleAura(host: EngineHost, p: Player, slot: number, skill: AuraSkill): void {
  const on = !isAuraOn(p, slot);
  if (on && heatLimit(p) <= 100 - AURA_HEAT * MAX_AURAS) {
    host.spawnFloatingText(p.x, p.y - 12, `${MAX_AURAS} AURAS AT MOST`, PALETTE.BONE_SHADE);
    return;
  }
  p.aurasOn ^= 1 << slot;
  // Switching one on must not burn you out on the spot.
  if (p.burnoutTimer <= 0) p.heat = Math.min(p.heat, heatLimit(p) - 1);
  host.spawnFloatingText(p.x, p.y - 14, `${skill.name.toUpperCase()} ${on ? 'ON' : 'OFF'}`, on ? skill.color : PALETTE.BONE_SHADE);
  host.emitSfx(on ? 'torchKindle' : 'torchSnuff', p);
}

/** Casts whatever the player pressed. */
export function updateCasting(host: EngineHost, p: Player, dt: number): void {
  const pressed = p.input.casts;
  p.input.casts = 0;
  for (let slot = 0; slot < SLOTS; slot++) {
    p.cooldowns[slot] = Math.max(0, p.cooldowns[slot] - dt);
    p.castBuffer[slot] = Math.max(0, p.castBuffer[slot] - dt);
    const isNew = Boolean((pressed >> slot) & 1);
    if (isNew) p.castBuffer[slot] = BUFFER_SEC;
    const skill = getSkill(p.gear.skills[slot]);
    if (p.castBuffer[slot] <= 0 || !skill || p.localModal !== 'none') continue;
    if (skill.kind === 'aura') {
      p.castBuffer[slot] = 0;
      toggleAura(host, p, slot, skill);
      continue;
    }
    if (p.cooldowns[slot] > 0) continue;
    const reason = skill.blocked?.(p);
    if (reason) {
      if (isNew) host.spawnFloatingText(p.x, p.y - 12, reason, PALETTE.BONE_SHADE);
      continue;
    }
    p.castBuffer[slot] = 0;
    castSkill(host, p, slot, skill);
  }
}

/** Everyone each aura covers right now. Two of the same don't stack: a hero is listed once. */
export function coveredByAuras(players: Player[]): Map<AuraSkill, Covered[]> {
  const out = new Map<AuraSkill, Covered[]>();
  const standing = players.filter((p) => !p.downed);
  for (const wearer of standing) {
    for (let slot = 0; slot < SLOTS; slot++) {
      const skill = getSkill(wearer.gear.skills[slot]);
      if (skill?.kind !== 'aura' || !isAuraOn(wearer, slot)) continue;
      const covered = out.get(skill) ?? [];
      out.set(skill, covered);
      for (const hero of standing) {
        if (Math.hypot(hero.x - wearer.x, hero.y - wearer.y) > AURA_REACH || covered.some((c) => c.hero === hero)) continue;
        covered.push({ hero, wearer });
      }
    }
  }
  return out;
}

export function updateAuras(host: EngineHost, dt: number): void {
  if (Math.floor(host.time / PULSE_SEC) === Math.floor((host.time - dt) / PULSE_SEC)) return;
  for (const [skill, covered] of coveredByAuras(host.players)) skill.pulse(host, covered);
}
