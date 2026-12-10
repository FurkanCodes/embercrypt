import type { Element } from '../elements';
import { PALETTE } from '../palette';
import type { Player, UpgradeDef } from '../types';
import type { GemId } from './gems';
import type { IconPen, SkillDef } from './types';

/**
 * Branching Skill Evolutions unlocked in-mission (Last Stand & long runs) once a
 * skill accumulates 2 compatible skill relics. Temporary to the run; never persisted.
 */
export type SkillEvolutionId = 'cataclysm' | 'tempest' | 'glacier' | 'singularity' | 'overclock' | 'bastion';

export interface SkillEvolutionDef {
  id: SkillEvolutionId;
  prefix: string;
  name: string;
  color: string;
  desc: string;
  fits: (skill: SkillDef, activeGems: GemId[], element?: Element) => boolean;
}

const hasAny = (gems: readonly GemId[], target: readonly GemId[]) => target.some((g) => gems.includes(g));

export const SKILL_EVOLUTIONS: SkillEvolutionDef[] = [
  {
    id: 'cataclysm',
    prefix: 'Cataclysmic',
    name: 'Cataclysm',
    color: PALETTE.EMBER_BRIGHT,
    desc: '+35% skill power, +30% area, and landing detonates a fiery shockwave that Ignites nearby foes.',
    fits: (skill, activeGems, element) =>
      skill.kind !== 'buff' &&
      (element === 'fire' || skill.element === 'fire' || hasAny(skill.gems, ['scorch', 'overburn', 'widen', 'ember']) || hasAny(activeGems, ['scorch', 'overburn', 'ember'])),
  },
  {
    id: 'tempest',
    prefix: 'Tempest',
    name: 'Tempest',
    color: '#6fb8ff',
    desc: '-22% cooldown and hits arc Chain Lightning (3 leaps) through lightning-marked (Shocked) foes.',
    fits: (skill, activeGems, element) =>
      skill.kind !== 'buff' &&
      (element === 'lightning' || skill.element === 'lightning' || hasAny(skill.gems, ['storm', 'split', 'echo']) || hasAny(activeGems, ['storm', 'split', 'echo'])),
  },
  {
    id: 'glacier',
    prefix: 'Glacial',
    name: 'Glacier',
    color: '#9eefff',
    desc: 'Casts grant 8 Ward, rapidly chill toward Freeze, and shatter Frozen foes in a frost nova.',
    fits: (skill, activeGems, element) =>
      skill.kind !== 'buff' &&
      (element === 'ice' || skill.element === 'ice' || hasAny(skill.gems, ['frost', 'vacuum', 'widen']) || hasAny(activeGems, ['frost', 'vacuum'])),
  },
  {
    id: 'singularity',
    prefix: 'Singularity',
    name: 'Singularity',
    color: '#d98cff',
    desc: 'Pulls foes inward on hit (bosses build Compression and take extra damage) and refunds 0.35s cooldown per kill.',
    fits: (skill, activeGems) =>
      skill.kind === 'attack' &&
      (hasAny(skill.gems, ['vacuum', 'widen', 'soulfeed', 'echo']) || hasAny(activeGems, ['vacuum', 'soulfeed'])),
  },
  {
    id: 'overclock',
    prefix: 'Overclocked',
    name: 'Overclock',
    color: PALETTE.GOLD,
    desc: '+1 skill charge, -25% cooldown, and casts fire a delayed 65% Echo.',
    fits: (skill) => skill.kind !== 'aura',
  },
  {
    id: 'bastion',
    prefix: 'Radiant',
    name: 'Bastion',
    color: PALETTE.CYAN,
    desc: '+40% reach, and casts or aura pulses grant party Ward and cool Heat.',
    fits: (skill, activeGems) =>
      skill.kind === 'aura' ||
      skill.kind === 'buff' ||
      hasAny(skill.gems, ['reserve', 'reflex', 'soulfeed']) ||
      hasAny(activeGems, ['reserve', 'reflex']),
  },
];

const BY_ID = new Map<string, SkillEvolutionDef>(SKILL_EVOLUTIONS.map((e) => [e.id, e]));

export function getEvolution(id: string | undefined): SkillEvolutionDef | undefined {
  return id === undefined ? undefined : BY_ID.get(id);
}

/** Counts how many run relics (`power:` or `gem:`) have invested into `skillId`. */
export function skillRelicCount(p: Pick<Player, 'relics'>, skillId: string): number {
  let count = p.relics[`power:${skillId}`] ?? 0;
  const suffix = `:${skillId}`;
  for (const [id, stacks] of Object.entries(p.relics)) {
    if (stacks > 0 && id.startsWith('gem:') && id.endsWith(suffix)) count += stacks;
  }
  return count;
}

/** Returns the active branching evolution chosen for `skillId` in this run, if any. */
export function evolutionForSkill(p: Pick<Player, 'relics'>, skillId: string): SkillEvolutionId | undefined {
  const suffix = `:${skillId}`;
  for (const [id, stacks] of Object.entries(p.relics)) {
    if (stacks <= 0 || !id.startsWith('evo:') || !id.endsWith(suffix)) continue;
    const evoId = id.slice(4, -suffix.length);
    if (BY_ID.has(evoId)) return evoId as SkillEvolutionId;
  }
  return undefined;
}

export function buildSkillEvolutionRelic(evoId: string, skill: SkillDef): UpgradeDef | undefined {
  const evo = getEvolution(evoId);
  if (!evo) return undefined;
  const id = `evo:${evo.id}:${skill.id}`;
  return {
    id,
    name: `${evo.prefix} ${skill.name}`,
    tag: 'Evolution',
    desc: evo.desc,
    icon: id,
    maxStacks: 1,
    apply: () => {},
  };
}

/** Returns 2 distinct compatible Evolution UpgradeDefs for `skill`. */
export function rollEvolutionBranchesFor(
  skill: SkillDef,
  activeGems: GemId[],
  element?: Element
): UpgradeDef[] {
  const matching = SKILL_EVOLUTIONS.filter((evo) => evo.fits(skill, activeGems, element));
  for (const fallbackId of ['overclock', 'cataclysm', 'bastion'] as const) {
    if (matching.length >= 2) break;
    const evo = BY_ID.get(fallbackId)!;
    if (!matching.includes(evo)) matching.push(evo);
  }
  // Prioritize element/gem-matched branches while shuffling deterministically per roll.
  const copy = [...matching];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy
    .slice(0, 2)
    .map((evo) => buildSkillEvolutionRelic(evo.id, skill))
    .filter((u): u is UpgradeDef => Boolean(u));
}

/** Draws a crisp 5x5 gold-outlined evolution emblem in the bottom-right corner of a skill icon. */
export function drawEvolutionBadge(pen: IconPen, color: string): void {
  pen(11, 11, 5, 5, PALETTE.OUTLINE);
  pen(13, 10, 1, 7, PALETTE.OUTLINE);
  pen(10, 13, 7, 1, PALETTE.OUTLINE);
  pen(12, 12, 3, 3, color);
  pen(13, 11, 1, 5, PALETTE.WHITE);
  pen(11, 13, 5, 1, PALETTE.WHITE);
}
