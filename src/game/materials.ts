import { MATERIAL_REWARDS } from './balance';
import type { MissionKind } from './missions';

/** What the forge will craft with. Saved, so never rename an id. */
export const MATERIALS = [
  { id: 'dust', name: 'Ember Dust', color: '#ff9d4d', from: 'Every mission, most from Last Stand' },
  { id: 'iron', name: 'Crypt Iron', color: '#a8b4c4', from: 'Every mission, most from broken seals and Descent floors' },
  { id: 'soul', name: 'Soul Crystal', color: '#6fe3e1', from: 'Boss kills and long Last Stands' },
  { id: 'heart', name: 'Boss Heart', color: '#e0455e', from: 'Winning a Boss Hunt or the Descent' },
  { id: 'sigil', name: 'Ancient Sigil', color: '#b98cff', from: 'The Descent' },
] as const;

export type MaterialId = (typeof MATERIALS)[number]['id'];
export type Materials = Partial<Record<MaterialId, number>>;

/** These also fall from monsters. The other two are only paid when a mission ends. */
export const DROPPED = ['dust', 'iron', 'soul'] as const;
export type DroppedId = (typeof DROPPED)[number];

export function isDropped(kind: string): kind is DroppedId {
  return (DROPPED as readonly string[]).includes(kind);
}

export interface RewardedRun {
  kind: MissionKind;
  seconds: number;
  /** Seals broken in a hunt, floors cleared in the Descent. A last stand counts its own. */
  steps: number;
  won: boolean;
  ascension: number;
}

/** What a mission is worth, won or lost. Each player's own game works it out. */
export function materialsFor({ kind, seconds, steps, won, ascension }: RewardedRun): Materials {
  const table = MATERIAL_REWARDS[kind];
  const reached = kind === 'survive' ? Math.floor(seconds / MATERIAL_REWARDS.surviveStepSec) : steps;
  const minutes = Math.min(seconds, MATERIAL_REWARDS.countedSec) / 60;
  const scale = ascension > 0 ? MATERIAL_REWARDS.hardTier : 1;
  const gain: Materials = {};
  for (const { id } of MATERIALS) {
    const amount = Math.floor(
      ((table.perMinute[id] ?? 0) * minutes + (table.perStep[id] ?? 0) * reached + (won ? (table.won[id] ?? 0) : 0)) * scale
    );
    if (amount > 0) gain[id] = amount;
  }
  // A death is never for nothing.
  if (!gain.dust && seconds >= MATERIAL_REWARDS.leastSec) gain.dust = 1;
  return gain;
}
