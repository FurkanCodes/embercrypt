import type { Element } from '../elements';
import { PALETTE } from '../palette';
import type { SkillEvolutionId } from './evolutions';
import type { IconPen } from './types';

/**
 * Gems change the skill they are socketed in. This file knows nothing about
 * skills, so skill files can use its lists while they load. What a gem does when
 * a skill lands is in `engine/gemEffects.ts`.
 */

export type GemId = 'split' | 'echo' | 'widen' | 'vacuum' | 'scorch' | 'frost' | 'storm' | 'reserve' | 'soulfeed' | 'overburn' | 'ember' | 'pierce' | 'catalyst' | 'linger' | 'prism' | 'reflex';

export interface GemDef {
  /** Saved on players' computers, so never rename one. */
  id: GemId;
  name: string;
  desc: string;
  /** Dark, middle, light. */
  colors: [string, string, string];
  /** The skill costs this many times the Heat. */
  heat: number;
  power?: number;
  size?: number;
  cooldown?: number;
  /** Turns the skill to this element. */
  element?: Element;
  /** Only bosses drop it. */
  rare?: boolean;
}

export const GEM_HEAT = 1.25;
export const SOCKETS = 2;
export const MAX_COPIES = 4;

export const GEMS: GemDef[] = [
  { id: 'split', name: 'Split', desc: 'Goes three ways at once, each at half strength.', colors: ['#7a4a12', PALETTE.GOLD, '#fff0b8'], heat: GEM_HEAT, power: 0.5 },
  { id: 'echo', name: 'Echo', desc: 'Goes off again half a second later, at half strength.', colors: ['#3c2a78', '#8a6be0', '#dccfff'], heat: GEM_HEAT },
  { id: 'widen', name: 'Widen', desc: 'Covers a third more ground, but takes longer to be ready.', colors: ['#1c5a3a', '#3fb56f', '#c4ffd6'], heat: GEM_HEAT, size: 1.35, cooldown: 1.2 },
  { id: 'vacuum', name: 'Vacuum', desc: 'Drags in enemies from all around as it lands.', colors: ['#4a1a5c', '#a43fc4', '#f2c0ff'], heat: GEM_HEAT },
  { id: 'scorch', name: 'Scorch', desc: 'Leaves the ground burning for three seconds.', colors: ['#7a2410', PALETTE.EMBER, '#ffe0a0'], heat: GEM_HEAT },
  { id: 'frost', name: 'Frost', desc: 'Turns the skill to ice, and slows every enemy it hits.', colors: ['#1d4a78', '#5fb4e8', '#e4f8ff'], heat: GEM_HEAT, element: 'ice' },
  { id: 'storm', name: 'Storm', desc: 'Turns it to lightning that leaps between enemies.', colors: ['#1c2f8a', '#4f78ff', '#d0deff'], heat: GEM_HEAT, element: 'lightning' },
  { id: 'reserve', name: 'Reserve', desc: 'Holds a second charge.', colors: ['#3a4152', '#8e9ab4', '#f0f4ff'], heat: GEM_HEAT },
  { id: 'soulfeed', name: 'Soulfeed', desc: 'Every kill makes it ready sooner, up to half its wait.', colors: ['#0f5450', '#2fc0ac', '#c8fff4'], heat: GEM_HEAT },
  { id: 'overburn', name: 'Overburn', desc: '70% stronger, but costs twice the Heat, even in Overdrive.', colors: ['#6a0f24', PALETTE.CRIMSON, '#ffc0c4'], heat: 2, power: 1.7 },
  { id: 'ember', name: 'Ember', desc: 'Turns the skill to fire.', colors: ['#8a1c1c', '#ff5a2a', '#ffd2a0'], heat: GEM_HEAT, element: 'fire' },
  { id: 'pierce', name: 'Pierce', desc: 'Ignores resistance.', colors: ['#5a4a2a', '#c9b074', '#fff6d8'], heat: GEM_HEAT },
  { id: 'catalyst', name: 'Catalyst', desc: 'Reactions it sets off are bigger and hit harder.', colors: ['#2e5c12', '#84d62f', '#e8ffbc'], heat: GEM_HEAT },
  { id: 'linger', name: 'Linger', desc: 'Element marks it leaves last twice as long.', colors: ['#6a2a52', '#d9679f', '#ffd6ea'], heat: GEM_HEAT },
  { id: 'prism', name: 'Prism', desc: 'Each cast is the next element in turn: fire, ice, lightning.', colors: ['#7a3fb8', '#6fe8e0', '#fff0a0'], heat: GEM_HEAT, rare: true },
  { id: 'reflex', name: 'Reflex', desc: 'The skill casts itself when you dash and it is ready. Its key stops working.', colors: ['#7a5a08', '#ffe03a', '#ffffff'], heat: GEM_HEAT, rare: true },
];

/** A skill takes one of these at most. */
export const ELEMENT_GEMS: GemId[] = ['ember', 'frost', 'storm', 'prism'];
/** For anything that hurts: what they do shows in its element. */
export const ELEMENT_AIDS: GemId[] = ['pierce', 'catalyst', 'linger'];
/** For skills that hit an area. Ember is only for those that aren't fire already, so they list it themselves. */
export const BLAST_GEMS: GemId[] = ['echo', 'widen', 'vacuum', 'scorch', 'frost', 'storm', 'reserve', 'soulfeed', 'overburn', ...ELEMENT_AIDS, 'prism', 'reflex'];
/** For those that are also aimed. */
export const AIMED_GEMS: GemId[] = ['split', ...BLAST_GEMS];

const BY_ID = new Map<string, GemDef>(GEMS.map((gem) => [gem.id, gem]));

export function getGem(id: string | undefined): GemDef | undefined {
  return id === undefined ? undefined : BY_ID.get(id);
}

/**
 * What gems and skill relics do to one cast. Everything the cast leaves in the
 * world carries it until it lands. Plain JSON, because some of those are sent to guests.
 */
export interface Boost {
  slot: number;
  power: number;
  size: number;
  gems: GemId[];
  /** Seconds kills have taken off the wait so far. An echo shares its first cast's count. */
  fed: { sec: number };
  /** What this cast's hits are. */
  element?: Element;
  /** The element again when it isn't the skill's own, so effects change colour. */
  tint?: Element;
  /** A Prism gem decides the element, anew with each cast. */
  prism?: boolean;
  /** The skill's chosen form. */
  form?: string;
  /** Branching Last Stand skill evolution, if unlocked this run. */
  evolution?: SkillEvolutionId;
  /** This cast of Pyre Pillar was a Cinder Tide, so its further ones are too. */
  tide?: boolean;
  /** Enemy speed multiplier while this aura slows them (Last Stand run ranks; 0.5 is the usual slow). */
  slowFactor?: number;
  /** Extra attack skills each War Cry cast empowers (Last Stand run ranks). */
  warCries?: number;
}

/** A cut stone, 9 pixels wide, drawn from its top-left corner. */
export function drawGem(pen: IconPen, { colors: [dark, mid, light], rare }: GemDef, x = 0, y = 0): void {
  [5, 7, 9, 9, 7, 5, 3, 1].forEach((w, i) => {
    const left = x + (9 - w) / 2;
    pen(left, y + i, w, 1, PALETTE.OUTLINE);
    if (w < 3) return;
    pen(left + 1, y + i, w - 2, 1, i === 0 ? PALETTE.OUTLINE : mid);
    if (i === 0) return;
    pen(left + w - 2 - (i > 3 ? 0 : 1), y + i, i > 3 ? 1 : 2, 1, dark);
    if (i < 4) pen(left + 1, y + i, 2, 1, light);
  });
  // Rare ones glint.
  if (!rare) return;
  pen(x + 6, y + 1, 3, 1, PALETTE.WHITE);
  pen(x + 7, y, 1, 3, PALETTE.WHITE);
}
