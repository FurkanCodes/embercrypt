import { LAW_RULES } from './balance';
import type { SkillKind } from './skills/types';
import type { Player } from './types';

/**
 * Laws of the Crypt: each rewrites how Heat works for the hero who keeps it. One at
 * a time, chosen at the Ember Altar. This file must not import the skills.
 */
export type LawId = 'thermal_debt' | 'imprisonment' | 'inversion';

export interface LawDef {
  /** Saved on players' computers, so never rename one. Its icon has the same name. */
  id: LawId;
  name: string;
  desc: string;
  /** How to play it, in a few words. */
  play: string;
}

export const LAWS: LawDef[] = [
  {
    id: 'thermal_debt',
    name: 'Thermal Debt',
    desc: 'Your skills are always empowered, but each one adds debt, even Flare Nova. Landing attacks pays it off. Too much burns you out. No Overdrive.',
    play: 'Spend first, then fight to pay it back.',
  },
  {
    id: 'imprisonment',
    name: 'Imprisonment',
    desc: 'Burnout erupts from the ground around you instead of weakening you. Until then Heat only rises: waiting, dashing and casting never lower it.',
    play: 'Hold the Heat, dive in, go off.',
  },
  {
    id: 'inversion',
    name: 'Inversion',
    desc: `Heat that cools off charges your next attack skill, which hits up to ${1 + LAW_RULES.inversion.power} times as hard. It is empowered from ${LAW_RULES.inversion.empoweredAt}% charge. No Overdrive.`,
    play: 'Attack, back off, unleash.',
  },
];

type Geared = { gear: { law?: LawId } };

/** Comes from saves and from other players, so nothing is taken on trust. */
export function readLaw(value: unknown): LawId | undefined {
  return LAWS.find((law) => law.id === value)?.id;
}

export function keeps(p: Geared, law: LawId): boolean {
  return p.gear.law === law;
}

/** Whether a hero this hot is in Overdrive. */
export function reachesOverdrive(p: Player): boolean {
  return p.heat >= p.stats.overdriveMin && !keeps(p, 'thermal_debt') && !keeps(p, 'inversion');
}

/** Whether a skill cast now is empowered, War Cry aside. */
export function isEmpowered(p: Player, kind: SkillKind): boolean {
  if (p.burnoutTimer > 0 || kind === 'aura') return false;
  if (keeps(p, 'thermal_debt')) return true;
  if (keeps(p, 'inversion')) return kind === 'attack' && p.charge >= LAW_RULES.inversion.empoweredAt;
  return p.inOverdrive;
}

/** Lowers a hero's Heat, as far as their Law lets it. `help` is a parry or a friend's banner. */
export function coolOff(p: Player, amount: number, by: 'time' | 'dash' | 'help'): void {
  if (keeps(p, 'imprisonment') || (keeps(p, 'thermal_debt') && by !== 'help')) return;
  const fast = keeps(p, 'inversion') && by === 'time' ? LAW_RULES.inversion.coolRate : 1;
  const lost = Math.min(p.heat, amount * fast);
  p.heat -= lost;
  if (keeps(p, 'inversion') && p.burnoutTimer <= 0) p.charge = Math.min(100, p.charge + lost);
}

/** Thermal Debt: an attack landed. Each volley pays once, however many it hits. */
export function payDebt(p: Player, volley: { paid: boolean } | undefined): void {
  if (!volley || volley.paid || p.burnoutTimer > 0) return;
  volley.paid = true;
  // Passives and relics that cool Heat faster pay faster.
  p.heat = Math.max(0, p.heat - p.stats.heatPerShot * LAW_RULES.debt.pays * (p.stats.heatCoolRate / LAW_RULES.debt.usualCooling));
}

/** Inversion: spends the charge. Returns how many times as hard the skill hits. */
export function spendCharge(p: Player): number {
  const { charge } = p;
  p.charge = 0;
  return 1 + (charge / 100) * LAW_RULES.inversion.power;
}
