import type { Element } from '../elements';
import { RUN_SKILL_RANKS } from '../balance';
import { keeps } from '../laws';
import { hasCapstone, skillBonus } from '../passives';
import type { Player, WeaponId } from '../types';
import { evolutionForSkill } from './evolutions';
import { aegisParry } from './aegisParry';
import { ashSkin } from './ashSkin';
import { blastKeg } from './blastKeg';
import { bloodPact } from './bloodPact';
import { breachCharge } from './breachCharge';
import { chainHook } from './chainHook';
import { cinderAura } from './cinderAura';
import { cinderWell } from './cinderWell';
import { dawnBanner } from './dawnBanner';
import { emberstep } from './emberstep';
import { fireball } from './fireball';
import { flareNova } from './flareNova';
import { oathSeal } from './oathSeal';
import { powderTrail } from './powderTrail';
import { pyrePillar } from './pyrePillar';
import { Boost, ELEMENT_GEMS, getGem, GEMS, GemDef, GemId, SOCKETS } from './gems';
import type { SkillDef } from './types';
import { rimeAura } from './rimeAura';
import { sunfall } from './sunfall';
import { warCry } from './warCry';
import { zealAura } from './zealAura';

/**
 * Every skill in the game. To add one, write its file and list it here; the HUD,
 * the gear screen, saves and co-op pick it up. Import skills only through this
 * file, or the circular imports load in the wrong order.
 */
export const SKILLS: SkillDef[] = [
  pyrePillar,
  cinderWell,
  fireball,
  emberstep,
  blastKeg,
  breachCharge,
  powderTrail,
  chainHook,
  aegisParry,
  oathSeal,
  sunfall,
  dawnBanner,
  flareNova,
  cinderAura,
  rimeAura,
  zealAura,
  warCry,
  ashSkin,
  bloodPact,
];

export const SLOT_KEYS = ['RMB', 'Q', 'E', 'F'];
export const SLOTS = SLOT_KEYS.length;
export const MAX_AURAS = 2;
/** How much sooner Burnout comes for each aura that is on. */
export const AURA_HEAT = 15;

const STARTERS: Record<WeaponId, string[]> = {
  wand: ['flare_nova', 'pyre_pillar', 'cinder_well', 'cinder_aura'],
  scattergun: ['flare_nova', 'blast_keg', 'breach_charge', 'cinder_aura'],
  lance: ['flare_nova', 'aegis_parry', 'oath_seal', 'cinder_aura'],
};

const BY_ID = new Map(SKILLS.map((skill) => [skill.id, skill]));

/** What every hero can use from the start. */
export function startingSkills(hero: WeaponId): readonly string[] {
  return STARTERS[hero];
}

export function getSkill(id: string | undefined): SkillDef | undefined {
  return id === undefined ? undefined : BY_ID.get(id);
}

export function skillsFor(hero: WeaponId): SkillDef[] {
  return SKILLS.filter((skill) => skill.hero === undefined || skill.hero === hero);
}

/** Four different skills this hero can use. Comes from saves and from other players, so nothing is taken on trust. */
export function readSkills(value: unknown, hero: WeaponId): string[] {
  const asked: unknown[] = Array.isArray(value) ? value : [];
  const usable = skillsFor(hero).map((skill) => skill.id);
  const out: (string | undefined)[] = Array.from({ length: SLOTS }, (_, i) => {
    const id = asked[i];
    return typeof id === 'string' && usable.includes(id) && asked.indexOf(id) === i ? id : undefined;
  });
  // Empty slots get back what they start with, or else whatever is left.
  STARTERS[hero].forEach((id, i) => {
    if (!out[i] && !out.includes(id)) out[i] = id;
  });
  return out.map((id, i) => id ?? (out[i] = [...STARTERS[hero], ...usable].find((other) => !out.includes(other))!));
}

export function isAuraOn(p: Player, slot: number): boolean {
  return Boolean((p.aurasOn >> slot) & 1);
}

/** Auras are on when a mission starts. */
export function startingAuras(skills: string[]): number {
  let bits = 0;
  let count = 0;
  skills.forEach((id, slot) => {
    if (getSkill(id)?.kind === 'aura' && count++ < MAX_AURAS) bits |= 1 << slot;
  });
  return bits;
}

/** A hero, or just what one would wear. */
type Geared = Pick<Player, 'gear'>;

/** The gems this hero found for a skill this run. They cost no Heat. */
function relicGems(p: Player, skillId: string): GemId[] {
  return GEMS.filter((gem) => p.relics[`gem:${gem.id}:${skillId}`]).map((gem) => gem.id);
}

export const RELIC_POWER = 0.12;

/** The element gem that counts: the last one found this run, or else the one socketed. */
function elementGem(p: Player, slot: number): GemDef | undefined {
  const id = p.gear.skills[slot];
  const found = [...p.relicOrder].reverse().find((relic) => {
    const [kind, gem, skill] = relic.split(':');
    return kind === 'gem' && skill === id && ELEMENT_GEMS.includes(gem as GemId);
  });
  return getGem(found?.split(':')[1] ?? p.gear.gems[slot].find((gem) => ELEMENT_GEMS.includes(gem as GemId)));
}

/** Gives a cast an element, and a new look if it isn't what the skill does by itself. */
export function setElement(boost: Boost, skill: SkillDef | undefined, element: Element | undefined): void {
  boost.element = element;
  boost.tint = element !== skill?.element ? element : undefined;
}

/** Last Stand run-build rank of a skill: how many times it was picked this run (0 = not learned). */
export function runSkillRank(p: Player, id: string): number {
  return p.relics[`skill:${id}`] ?? 0;
}

export function boostFor(p: Player, slot: number): Boost {
  const id = p.gear.skills[slot];
  const skill = getSkill(id);
  const changer = elementGem(p, slot);
  // Only that one element gem works: a relic's takes the others' whole effect, not just their element.
  const gems = [...new Set([...(p.gear.gems[slot] as GemId[]), ...relicGems(p, id)])].filter((gem) => !ELEMENT_GEMS.includes(gem) || gem === changer?.id);
  const dawn = skill?.kind === 'aura' && hasCapstone(p, 'dawn');
  const evolution = evolutionForSkill(p, id);
  const boost: Boost = {
    slot,
    power: (1 + (p.relics[`power:${id}`] ?? 0) * RELIC_POWER * (p.relicPower ?? 1)) * skillBonus(p, 'power') * (dawn ? 1.5 : 1) * (evolution === 'cataclysm' ? 1.35 : 1),
    size: skillBonus(p, 'size') * (dawn ? 2 : 1) * (evolution === 'cataclysm' ? 1.3 : evolution === 'bastion' ? 1.4 : 1),
    gems,
    fed: { sec: 0 },
    form: p.gear.forms[slot] || undefined,
    evolution,
  };
  // Last Stand run ranks (balance.ts table): power/size/gem effects by rank, never relicPower-scaled.
  const rank = runSkillRank(p, id);
  if (skill && rank > 0) {
    const table = RUN_SKILL_RANKS[id];
    if (table) {
      for (let r = 2; r <= rank; r++) {
        const eff = table[r];
        if (!eff) continue;
        boost.power *= eff.power ?? 1;
        boost.size *= eff.size ?? 1;
        if (eff.slowFactor !== undefined) boost.slowFactor = eff.slowFactor;
        if (eff.empower) boost.warCries = (boost.warCries ?? 0) + eff.empower;
        if (eff.gem && !gems.includes(eff.gem as GemId)) gems.push(eff.gem as GemId);
      }
    } else if (skill.kind === 'aura') {
      if (rank >= 2) boost.power *= 1.3;
      if (rank >= 3) boost.size *= 1.25;
      if (rank >= 4) boost.power *= 1.3;
      if (rank >= 5) boost.size *= 1.25;
    } else {
      if (rank >= 2) boost.power *= 1.3;
      if (rank >= 4) boost.power *= 1.3;
    }
  }
  boost.prism = changer?.id === 'prism';
  // Until a cast says otherwise, a Prism stands at its first element.
  setElement(boost, skill, changer ? (changer.element ?? 'fire') : skill?.element);
  for (const gem of gems) {
    const def = getGem(gem)!;
    boost.power *= def.power ?? 1;
    boost.size *= def.size ?? 1;
  }
  return boost;
}

/** How many times the usual Heat a slot costs, for its gems. */
export function heatFactor(p: Geared, slot: number): number {
  return p.gear.gems[slot].reduce((sum, id) => sum * (getGem(id)?.heat ?? 1), 1);
}

/** The Heat a skill needs before it can be cast. */
export function heatNeeded(p: Geared, slot: number): number {
  const skill = getSkill(p.gear.skills[slot]);
  if (!skill || skill.kind === 'aura' || !skill.minHeat || keeps(p, 'thermal_debt')) return 0;
  return skill.minHeat + gemWeight(p, slot) * 10;
}

/** A slot's gems, where one that costs double counts as two. */
function gemWeight(p: Geared, slot: number): number {
  return p.gear.gems[slot].reduce((sum, id) => sum + ((getGem(id)?.heat ?? 1) >= 2 ? 2 : 1), 0);
}

/** How much sooner Burnout comes while a slot's aura is on. */
export function auraHeat(p: Geared, slot: number): number {
  return AURA_HEAT + gemWeight(p, slot) * 5;
}

export function aurasRunning(p: Player): number {
  let count = 0;
  for (let slot = 0; slot < SLOTS; slot++) if (isAuraOn(p, slot)) count++;
  return count;
}

/** The Heat at which this hero burns out. */
export function heatLimit(p: Player): number {
  let limit = 100;
  for (let slot = 0; slot < SLOTS; slot++) if (isAuraOn(p, slot)) limit -= auraHeat(p, slot);
  return limit;
}

/** Seconds for one charge. */
export function cooldownOf(p: Player, slot: number): number {
  const skill = getSkill(p.gear.skills[slot]);
  if (!skill || skill.kind === 'aura') return 0;
  const boost = boostFor(p, slot);
  const gems = boost.gems.reduce((sum, id) => sum * (getGem(id)?.cooldown ?? 1), 1);
  const evoMult = boost.evolution === 'tempest' ? 0.78 : boost.evolution === 'overclock' ? 0.75 : 1;
  let rankCd = 1;
  const table = RUN_SKILL_RANKS[p.gear.skills[slot]];
  if (table) {
    const rank = runSkillRank(p, p.gear.skills[slot]);
    for (let r = 2; r <= rank; r++) rankCd *= table[r]?.cooldown ?? 1;
  }
  return skill.cooldown * gems * skillBonus(p, 'cooldown') * evoMult * rankCd * (p.gear.charm === 'cracked_hourglass' ? 0.8 : 1);
}

export function chargesOf(p: Player, slot: number): number {
  const boost = boostFor(p, slot);
  return 1 + (boost.gems.includes('reserve') ? 1 : 0) + (boost.evolution === 'overclock' ? 1 : 0);
}

/**
 * `p.cooldowns` holds the time until every charge is back, so a skill with two
 * is ready while no more than one is missing.
 */
export function waitFor(p: Player, slot: number): number {
  const spare = (chargesOf(p, slot) - 1) * cooldownOf(p, slot);
  // Guests get these rounded up to a twentieth of a second.
  return spare > 0 ? Math.max(0, p.cooldowns[slot] - spare - 0.05) : p.cooldowns[slot];
}

export function gemFits(gem: GemDef | undefined, skill: SkillDef | undefined): boolean {
  return Boolean(gem && skill?.gems.includes(gem.id));
}

/** The form a skill has before anyone chooses: the one that is open from the start, if any. */
function startingForm(skill: SkillDef | undefined): string {
  return skill?.forms?.find((form) => form.missions === 0)?.id ?? '';
}

/** A skill's chosen form, or '' for none. Comes from saves and from other players. */
export function readForm(value: unknown, skillId: string): string {
  const skill = getSkill(skillId);
  if (value === '') return '';
  return skill?.forms?.find((form) => form.id === value)?.id ?? startingForm(skill);
}

/** The gems in one skill: two at most, all different, one element gem at most, and all of them fit. Nothing is taken on trust. */
export function readSockets(value: unknown, skillId: string): GemId[] {
  const asked: unknown[] = Array.isArray(value) ? value : [];
  const skill = getSkill(skillId);
  const out = asked.filter((id, i): id is GemId => typeof id === 'string' && asked.indexOf(id) === i && gemFits(getGem(id), skill));
  const first = out.find((id) => ELEMENT_GEMS.includes(id));
  return out.filter((id) => id === first || !ELEMENT_GEMS.includes(id)).slice(0, SOCKETS);
}
