import { FORGE } from './balance';
import type { GearSlot } from './gear';
import type { Materials } from './materials';
import type { Player } from './types';

/**
 * Bonuses the blacksmith adds to an item: one to each, chosen by the player, never
 * rolled. Weapons lean on keywords, armour on staying alive, charms on Heat.
 */
export interface ForgeBonus {
  /** Saved on players' computers, so never rename one. */
  id: string;
  slot: GearSlot;
  name: string;
  /** What it does at each of its two levels. */
  amounts: [number, number];
  desc: (n: number) => string;
  /** For those that change a hero's numbers. The rest are asked for where they act. */
  apply?: (p: Player, n: number) => void;
}

/** The bonus on a worn item, and its level: 1, or 2 once made greater. */
export interface Forged {
  id: string;
  level: number;
}

const percent = (n: number) => Math.round(n * 100);

export const FORGE_BONUSES: ForgeBonus[] = [
  { id: 'kindled', slot: 'weapon', name: 'Kindled', amounts: [0.25, 0.45], desc: (n) => `Your Burns do ${percent(n)}% more.` },
  { id: 'rimed', slot: 'weapon', name: 'Rimed', amounts: [0.25, 0.45], desc: (n) => `Your cold freezes ${percent(n)}% sooner.` },
  { id: 'charged', slot: 'weapon', name: 'Charged', amounts: [0.15, 0.25], desc: (n) => `${percent(n)}% more damage to the Shocked.` },
  { id: 'weighted', slot: 'weapon', name: 'Weighted', amounts: [0.15, 0.25], desc: (n) => `${percent(n)}% more damage to the Pulled.` },
  { id: 'plated', slot: 'armour', name: 'Plated', amounts: [25, 45], desc: (n) => `+${n} armour.`, apply: (p, n) => void (p.armour += n) },
  {
    id: 'hale',
    slot: 'armour',
    name: 'Hale',
    amounts: [15, 28],
    desc: (n) => `+${n} Max HP.`,
    apply: (p, n) => {
      p.maxHp += n;
      p.hp = p.maxHp;
    },
  },
  { id: 'warding', slot: 'armour', name: 'Warding', amounts: [0.3, 0.55], desc: (n) => `Ward you gain is ${percent(n)}% bigger.` },
  { id: 'venting', slot: 'charm', name: 'Venting', amounts: [0.25, 0.45], desc: (n) => `Heat cools ${percent(n)}% faster.`, apply: (p, n) => void (p.stats.heatCoolRate *= 1 + n) },
  { id: 'tempered', slot: 'charm', name: 'Tempered', amounts: [0.12, 0.22], desc: (n) => `Gain ${percent(n)}% less Heat.`, apply: (p, n) => void (p.stats.heatGainMult *= 1 - n) },
  { id: 'eager', slot: 'charm', name: 'Eager', amounts: [8, 14], desc: (n) => `Overdrive starts ${n} Heat sooner.`, apply: (p, n) => void (p.stats.overdriveMin -= n) },
];

export const FORGE_SLOTS: GearSlot[] = ['weapon', 'armour', 'charm'];

export function getBonus(id: string | undefined): ForgeBonus | undefined {
  return FORGE_BONUSES.find((bonus) => bonus.id === id);
}

export function bonusText({ id, level }: Forged): string {
  const bonus = getBonus(id)!;
  return `${level > 1 ? 'Greater ' : ''}${bonus.name}: ${bonus.desc(bonus.amounts[level - 1])}`;
}

/** What it costs to put a bonus on an item at level 1, or to make it greater. */
export function forgeCost(slot: GearSlot, level: number): Materials {
  return level === 1 ? FORGE.add[slot] : FORGE.greater[slot];
}

/** A saved or sent bonus, if it is one that fits this slot. */
export function readForged(value: unknown, slot: GearSlot): Forged | undefined {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const bonus = getBonus(typeof raw.id === 'string' ? raw.id : undefined);
  return bonus?.slot === slot ? { id: bonus.id, level: raw.level === 2 ? 2 : 1 } : undefined;
}

/** How much of a bonus the hero has, or 0. */
export function forged(p: Player, id: string): number {
  const bonus = getBonus(id)!;
  const worn = p.gear.forged?.[bonus.slot];
  return worn?.id === id ? bonus.amounts[worn.level - 1] : 0;
}

export function applyForged(p: Player): void {
  for (const slot of FORGE_SLOTS) {
    const worn = p.gear.forged?.[slot];
    const bonus = getBonus(worn?.id);
    if (worn && bonus) bonus.apply?.(p, bonus.amounts[worn.level - 1]);
  }
}
