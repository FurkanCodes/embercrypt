import { PALETTE } from '../palette';
import type { IconPen } from './types';

/**
 * Gems change the skill they are socketed in. This file knows nothing about
 * skills, so skill files can use its lists while they load. What a gem does when
 * a skill lands is in `engine/gemEffects.ts`.
 */

export type GemId = 'split' | 'echo' | 'widen' | 'vacuum' | 'scorch' | 'frost' | 'storm' | 'reserve' | 'soulfeed' | 'overburn';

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
  { id: 'frost', name: 'Frost', desc: 'Slows every enemy it hits.', colors: ['#1d4a78', '#5fb4e8', '#e4f8ff'], heat: GEM_HEAT },
  { id: 'storm', name: 'Storm', desc: 'Lightning leaps from enemies it hits to others nearby.', colors: ['#1c2f8a', '#4f78ff', '#d0deff'], heat: GEM_HEAT },
  { id: 'reserve', name: 'Reserve', desc: 'Holds a second charge.', colors: ['#3a4152', '#8e9ab4', '#f0f4ff'], heat: GEM_HEAT },
  { id: 'soulfeed', name: 'Soulfeed', desc: 'Every kill makes it ready sooner, up to half its wait.', colors: ['#0f5450', '#2fc0ac', '#c8fff4'], heat: GEM_HEAT },
  { id: 'overburn', name: 'Overburn', desc: 'Hits 70% harder, but costs twice the Heat.', colors: ['#6a0f24', PALETTE.CRIMSON, '#ffc0c4'], heat: 2, power: 1.7 },
];

/** For skills that hit an area. */
export const BLAST_GEMS: GemId[] = ['echo', 'widen', 'vacuum', 'scorch', 'frost', 'storm', 'reserve', 'soulfeed', 'overburn'];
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
  /** This cast of Pyre Pillar was a Cinder Tide, so its further ones are too. */
  tide?: boolean;
}

/** A cut stone, 9 pixels wide, drawn from its top-left corner. */
export function drawGem(pen: IconPen, { colors: [dark, mid, light] }: GemDef, x = 0, y = 0): void {
  [5, 7, 9, 9, 7, 5, 3, 1].forEach((w, i) => {
    const left = x + (9 - w) / 2;
    pen(left, y + i, w, 1, PALETTE.OUTLINE);
    if (w < 3) return;
    pen(left + 1, y + i, w - 2, 1, i === 0 ? PALETTE.OUTLINE : mid);
    if (i === 0) return;
    pen(left + w - 2 - (i > 3 ? 0 : 1), y + i, i > 3 ? 1 : 2, 1, dark);
    if (i < 4) pen(left + 1, y + i, 2, 1, light);
  });
}
