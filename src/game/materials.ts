import { LAST_STAND, MATERIAL_REWARDS } from './balance';
import type { MissionKind } from './missions';

/** What the forge will craft with. Saved, so never rename an id. */
export const MATERIALS = [
  { id: 'dust', name: 'Ember Dust', color: '#ff9d4d', from: 'All missions; primary in Last Stand' },
  { id: 'iron', name: 'Crypt Iron', color: '#a8b4c4', from: 'All missions; primary in Descent' },
  { id: 'soul', name: 'Soul Crystal', color: '#6fe3e1', from: 'All missions; primary in Last Stand & bosses' },
  { id: 'heart', name: 'Boss Heart', color: '#e0455e', from: 'Primary in Boss Hunt; also Descent & winning Last Stand' },
  { id: 'sigil', name: 'Ancient Sigil', color: '#b98cff', from: 'Primary in Descent; also Boss Hunt & winning Last Stand' },
] as const;

export type MaterialId = (typeof MATERIALS)[number]['id'];
export type Materials = Partial<Record<MaterialId, number>>;

/** These also fall from monsters. The other two are paid when a mission ends. */
export const DROPPED = ['dust', 'iron', 'soul'] as const;
export type DroppedId = (typeof DROPPED)[number];

export function isDropped(kind: string): kind is DroppedId {
  return (DROPPED as readonly string[]).includes(kind);
}

export interface RewardedRun {
  kind: MissionKind;
  seconds: number;
  /** Seals broken in a hunt, floors cleared in the Descent, or 3-min checkpoints reached in Last Stand. */
  steps: number;
  won: boolean;
  ascension: number;
  /** Fraction of completion bonus paid when extracting early at a Last Stand checkpoint (0..1). */
  winShare?: number;
  /** Active Overtime Champions slain past 12:00 in Last Stand Extinction (awards bonus mats). */
  overtimeKills?: number;
  /** Gate Modifier bonus multiplier (default 1.0). */
  modifierMult?: number;
}

/** What a mission is worth, won or lost. Each player's own game works it out. */
export function materialsFor({ kind, seconds, steps, won, ascension, winShare = 1, overtimeKills = 0, modifierMult = 1 }: RewardedRun): Materials {
  const table = MATERIAL_REWARDS[kind];
  const reached = kind === 'survive' ? Math.max(steps, Math.floor(Math.min(seconds, MATERIAL_REWARDS.countedSec) / MATERIAL_REWARDS.surviveStepSec)) : steps;
  const minutes = Math.min(seconds, MATERIAL_REWARDS.countedSec) / 60;
  const scale = ascension > 0 ? MATERIAL_REWARDS.hardTier : 1;
  const gain: Materials = {};
  for (const { id } of MATERIALS) {
    const wonRaw = table.won[id] ?? 0;
    const wonBonus = won ? (wonRaw > 0 ? Math.floor(wonRaw * winShare) : 0) : 0;
    let overtime = 0;
    if (kind === 'survive' && overtimeKills > 0) {
      overtime += (LAST_STAND.overtimeChampionBonus[id] ?? 0) * overtimeKills;
      if (id === 'heart') overtime += Math.ceil(overtimeKills / 2);
      else if (id === 'sigil') overtime += Math.floor(overtimeKills / 2);
    }
    const amount = Math.floor((((table.perMinute[id] ?? 0) * minutes + (table.perStep[id] ?? 0) * reached + wonBonus) * scale + overtime) * modifierMult);
    if (amount > 0) gain[id] = amount;
  }
  // A death is never for nothing.
  if (!gain.dust && seconds >= MATERIAL_REWARDS.leastSec) gain.dust = 1;
  return gain;
}
