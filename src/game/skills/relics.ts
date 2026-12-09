import { PALETTE } from '../palette';
import type { Player, UpgradeDef } from '../types';
import { boostFor, gemFits, getSkill, RELIC_POWER, SKILLS } from './index';
import {
  buildSkillEvolutionRelic,
  drawEvolutionBadge,
  evolutionForSkill,
  rollEvolutionBranchesFor,
  SKILL_EVOLUTIONS,
  skillRelicCount,
} from './evolutions';
import { drawGem, getGem, GEMS } from './gems';
import { penIcon } from './icons';
import type { SkillDef } from './types';

/**
 * Relics about one skill, for this run only: a gem's effect at no Heat, or more
 * damage. They have no list: the id says it all, as in `gem:scorch:fireball` or
 * `power:fireball`. `boostFor` reads them.
 */

const MAX_POWER = 3;

const gemRelic = (gemId: string, skill: SkillDef): UpgradeDef | undefined => {
  const gem = getGem(gemId);
  // Rare gems only come from bosses. Ember also lets a fire skill have its fire back.
  const restores = gem?.id === 'ember' && skill.element === 'fire' && skill.gems.includes('pierce');
  if (!gem || gem.rare || !(gemFits(gem, skill) || restores)) return undefined;
  const id = `gem:${gem.id}:${skill.id}`;
  // Overburn's own words are about Heat, which a relic doesn't cost.
  const desc = gem.id === 'overburn' ? '70% stronger.' : gem.desc;
  return { id, name: `${gem.name} ${skill.name}`, tag: 'Skill', desc, icon: id, maxStacks: 1, apply: () => {} };
};

const powerRelic = (skill: SkillDef): UpgradeDef | undefined => {
  // Buffs are not about their damage.
  if (skill.kind === 'buff') return undefined;
  const id = `power:${skill.id}`;
  return { id, name: `Fierce ${skill.name}`, tag: 'Skill', desc: `${skill.name} is ${RELIC_POWER * 100}% stronger.`, icon: id, maxStacks: MAX_POWER, apply: () => {} };
};

export function getSkillRelic(id: string): UpgradeDef | undefined {
  const [kind, a, b] = id.split(':');
  const skill = getSkill(kind === 'gem' || kind === 'evo' ? b : a);
  if (!skill) return undefined;
  return kind === 'gem' ? gemRelic(a, skill) : kind === 'evo' ? buildSkillEvolutionRelic(a, skill) : kind === 'power' ? powerRelic(skill) : undefined;
}

/** One for a random skill the hero has on a key. Biases toward completing a 2nd relic for evolution pacing. */
export function rollSkillRelic(p: Player): UpgradeDef | undefined {
  const bySkill = p.gear.skills
    .map((id, slot) => {
      const skill = getSkill(id)!;
      const { gems, element } = boostFor(p, slot);
      // An element relic has to change something.
      const offers = GEMS.filter((gem) => !gems.includes(gem.id) && !(gem.element && gem.element === element)).map((gem) => gemRelic(gem.id, skill))
        // A replaced element relic is gone from `gems`, but is still owned.
        .filter((offer) => offer && !p.relics[offer.id]);
      const power = powerRelic(skill);
      if (power && (p.relics[power.id] ?? 0) < MAX_POWER) offers.push(power);
      return { id, offers: offers.filter((offer): offer is UpgradeDef => offer !== undefined) };
    })
    .filter((entry) => entry.offers.length > 0);
  if (bySkill.length === 0) return undefined;

  const noEvoYet = p.gear.skills.every((id) => !evolutionForSkill(p, id));
  const readyForSecond = noEvoYet ? bySkill.filter((entry) => skillRelicCount(p, entry.id) === 1) : [];
  const pool = readyForSecond.length > 0 && Math.random() < 0.65 ? readyForSecond : bySkill;
  const picked = pool[Math.floor(Math.random() * pool.length)];
  return picked?.offers[Math.floor(Math.random() * picked.offers.length)];
}

/** Returns 2 branching Evolution choices for the first equipped skill that has 2+ compatible skill relics. */
export function rollEvolutionBranchChoices(p: Player): UpgradeDef[] {
  for (let slot = 0; slot < p.gear.skills.length; slot++) {
    const id = p.gear.skills[slot];
    if (!id || evolutionForSkill(p, id) || skillRelicCount(p, id) < 2) continue;
    const skill = getSkill(id);
    if (!skill) continue;
    const { gems, element } = boostFor(p, slot);
    const branches = rollEvolutionBranchesFor(skill, gems, element);
    if (branches.length >= 2) return branches;
  }
  return [];
}

/** An icon for each: the skill, with the gem, arrow, or evolution star in its corner. */
export function drawSkillRelics(): Record<string, HTMLCanvasElement> {
  const out: Record<string, HTMLCanvasElement> = {};
  const draw = (skill: SkillDef, relic: UpgradeDef | undefined, gemId?: string, evoColor?: string): void => {
    if (!relic) return;
    out[relic.id] = penIcon(relic.id, (pen) => {
      skill.icon(pen);
      if (evoColor) {
        drawEvolutionBadge(pen, evoColor);
        return;
      }
      const gem = getGem(gemId);
      if (gem) {
        drawGem(pen, gem, 9, 10);
        return;
      }
      [3, 5, 7, 7].forEach((w, i) => pen(14 - (w - 1) / 2, 9 + i, w, 2, PALETTE.OUTLINE));
      pen(13, 13, 3, 5, PALETTE.OUTLINE);
      [1, 3, 5].forEach((w, i) => pen(14 - (w - 1) / 2, 10 + i, w, 1, PALETTE.SLIME));
      pen(14, 13, 1, 4, PALETTE.SLIME);
    });
  };
  for (const skill of SKILLS) {
    for (const gem of GEMS) draw(skill, gemRelic(gem.id, skill), gem.id);
    draw(skill, powerRelic(skill));
    for (const evo of SKILL_EVOLUTIONS) draw(skill, buildSkillEvolutionRelic(evo.id, skill), undefined, evo.color);
  }
  return out;
}
