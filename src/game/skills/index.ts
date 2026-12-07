import type { Player, WeaponId } from '../types';
import { aegisParry } from './aegisParry';
import { blastKeg } from './blastKeg';
import { breachCharge } from './breachCharge';
import { cinderAura } from './cinderAura';
import { cinderWell } from './cinderWell';
import { fireball } from './fireball';
import { flareNova } from './flareNova';
import { oathSeal } from './oathSeal';
import { pyrePillar } from './pyrePillar';
import type { SkillDef } from './types';
import { warCry } from './warCry';

/**
 * Every skill in the game. To add one, write its file and list it here; the HUD,
 * the gear screen, saves and co-op pick it up. Import skills only through this
 * file, or the circular imports load in the wrong order.
 */
export const SKILLS: SkillDef[] = [
  pyrePillar,
  cinderWell,
  fireball,
  blastKeg,
  breachCharge,
  aegisParry,
  oathSeal,
  flareNova,
  cinderAura,
  warCry,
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

/** The Heat at which this hero burns out. */
export function heatLimit(p: Player): number {
  let limit = 100;
  for (let slot = 0; slot < SLOTS; slot++) if (isAuraOn(p, slot)) limit -= AURA_HEAT;
  return limit;
}

export function cooldownOf(p: Player, skill: SkillDef): number {
  return skill.kind === 'aura' ? 0 : skill.cooldown * (p.gear.charm === 'cracked_hourglass' ? 0.8 : 1);
}
