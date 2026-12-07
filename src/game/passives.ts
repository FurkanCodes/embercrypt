import type { Player, WeaponId } from './types';

/**
 * The passive trees: three branches of eight per hero, taken from the top down.
 * A node's id is its branch and place, and is saved on players' computers, so
 * never rename a branch or reorder one. This file must not import the skills.
 */
export interface PassiveNode {
  id: string;
  name: string;
  desc: string;
  /** Which picture marks it. */
  icon: string;
  /** Changes the hero's numbers when they are made. */
  apply?: (p: Player) => void;
  /** Changes every skill: how strong, how wide, how long to wait. */
  skill?: { power?: number; size?: number; cooldown?: number };
}

export interface Branch {
  id: string;
  name: string;
  nodes: PassiveNode[];
}

export const BRANCH_LENGTH = 8;

type Effect = Pick<PassiveNode, 'desc' | 'icon' | 'apply' | 'skill'>;

const damage = (n: number): Effect => ({ icon: 'damage', desc: `+${n}% weapon damage.`, apply: (p) => void (p.stats.damage *= 1 + n / 100) });
const attackSpeed = (n: number): Effect => ({ icon: 'attackSpeed', desc: `+${n}% attack speed.`, apply: (p) => void (p.stats.fireRate *= 1 + n / 100) });
const crit = (n: number): Effect => ({ icon: 'crit', desc: `+${n}% critical chance.`, apply: (p) => void (p.stats.critChance += n / 100) });
const health = (n: number): Effect => ({ icon: 'health', desc: `+${n} health.`, apply: (p) => void (p.hp = p.maxHp += n) });
const speed = (n: number): Effect => ({ icon: 'speed', desc: `+${n}% movement speed.`, apply: (p) => void (p.stats.moveSpeed *= 1 + n / 100) });
const dash = (n: number): Effect => ({ icon: 'dash', desc: `Dash comes back ${n}% sooner.`, apply: (p) => void (p.stats.dashCooldown *= 1 - n / 100) });
const heatGain = (n: number): Effect => ({ icon: 'heatGain', desc: `Gain ${n}% less Heat.`, apply: (p) => void (p.stats.heatGainMult *= 1 - n / 100) });
const cooling = (n: number): Effect => ({ icon: 'cooling', desc: `Heat cools ${n}% faster.`, apply: (p) => void (p.stats.heatCoolRate *= 1 + n / 100) });
const overdrive = (n: number): Effect => ({ icon: 'overdrive', desc: `Overdrive starts ${n} Heat sooner.`, apply: (p) => void (p.stats.overdriveMin -= n) });
const knockback = (n: number): Effect => ({ icon: 'knockback', desc: `+${n}% knockback.`, apply: (p) => void (p.stats.knockback *= 1 + n / 100) });
const range = (n: number): Effect => ({ icon: 'range', desc: `+${n}% attack range.`, apply: (p) => void (p.stats.weaponRange *= 1 + n / 100) });
const magnet = (n: number): Effect => ({ icon: 'magnet', desc: `Pick things up from ${n}% further.`, apply: (p) => void (p.stats.magnetRadius *= 1 + n / 100) });
const power = (n: number): Effect => ({ icon: 'power', desc: `Skills hit ${n}% harder.`, skill: { power: 1 + n / 100 } });
const size = (n: number): Effect => ({ icon: 'size', desc: `Skills reach ${n}% wider.`, skill: { size: 1 + n / 100 } });
const recharge = (n: number): Effect => ({ icon: 'recharge', desc: `Skills come back ${n}% sooner.`, skill: { cooldown: 1 - n / 100 } });

function branch(id: string, name: string, nodes: [string, Effect][]): Branch {
  return { id, name, nodes: nodes.map(([title, effect], i) => ({ id: `${id}.${i + 1}`, name: title, ...effect })) };
}

const capstone = (icon: string, desc: string): Effect => ({ icon, desc });

export const PASSIVES: Record<WeaponId, Branch[]> = {
  wand: [
    branch('inferno', 'Inferno', [
      ['Kindling', power(6)],
      ['Quick Hands', attackSpeed(6)],
      ['Hotter Coals', power(6)],
      ['Sear', crit(4)],
      ['Wildfire', size(10)],
      ['White Flame', damage(10)],
      ['Conflagration', power(10)],
      ['Inferno', capstone('inferno', 'Enemies your skills leave burning often explode when they die.')],
    ]),
    branch('gravity', 'Gravity', [
      ['Heft', knockback(15)],
      ['Wider Pull', size(8)],
      ['Anchor', health(1)],
      ['Orbit', recharge(6)],
      ['Event Edge', size(8)],
      ['Drawn In', magnet(40)],
      ['Dense Matter', power(10)],
      ['Gravity', capstone('gravity', 'Pulled enemies are crushed: pulls hit much harder.')],
    ]),
    branch('lantern', 'Lantern', [
      ['Wick', range(10)],
      ['Cool Glass', cooling(12)],
      ['Light Step', speed(5)],
      ['Trimmed Flame', heatGain(8)],
      ['Bright Mind', recharge(6)],
      ['Beacon', health(1)],
      ['Afterglow', overdrive(5)],
      ['Lantern', capstone('lantern', 'Lit torches near you cast your Q skill too, at less strength.')],
    ]),
  ],
  scattergun: [
    branch('powder', 'Powder', [
      ['Black Powder', power(6)],
      ['Packed Charge', size(8)],
      ['Short Fuse', recharge(6)],
      ['Hot Barrel', damage(6)],
      ['Big Keg', size(8)],
      ['Saltpetre', power(8)],
      ['Fuse Master', recharge(8)],
      ['Powder', capstone('powder', 'Enemies caught in your blasts often set off another when they die.')],
    ]),
    branch('scrapper', 'Scrapper', [
      ['Thick Skin', health(1)],
      ['Heavy Shot', damage(6)],
      ['Shove', knockback(15)],
      ['Footwork', speed(5)],
      ['Scar Tissue', health(1)],
      ['Pump Action', attackSpeed(8)],
      ['Low Blow', crit(6)],
      ['Scrapper', capstone('scrapper', 'The closer the enemy, the harder you hit: up to 40% more.')],
    ]),
    branch('furnace', 'Furnace', [
      ['Bellows', cooling(10)],
      ['Early Fire', overdrive(5)],
      ['Asbestos', heatGain(8)],
      ['Stoked', damage(6)],
      ['Iron Gut', health(1)],
      ['Draught', cooling(12)],
      ['Roar', attackSpeed(8)],
      ['Furnace', capstone('furnace', 'Burnout is a rage: you attack faster, run faster and hit 50% harder.')],
    ]),
  ],
  lance: [
    branch('oath', 'Oath', [
      ['Plate', health(1)],
      ['Steady Arm', knockback(15)],
      ['Discipline', recharge(6)],
      ['Resolve', heatGain(8)],
      ['Judgement', power(8)],
      ['Second Plate', health(1)],
      ['Devotion', recharge(8)],
      ['Oath', capstone('oath', 'A parry raised just as a shot arrives readies your other skills.')],
    ]),
    branch('dawn', 'Dawn', [
      ['First Light', size(8)],
      ['Warmth', cooling(10)],
      ['Radiance', power(6)],
      ['Hearth', health(1)],
      ['Long Shadow', size(8)],
      ['Sunrise', overdrive(5)],
      ['Zenith', power(8)],
      ['Dawn', capstone('dawn', 'Your auras reach twice as far and hit harder.')],
    ]),
    branch('lancer', 'Lancer', [
      ['Reach', range(10)],
      ['Sprint', speed(5)],
      ['Keen Point', crit(4)],
      ['Momentum', dash(10)],
      ['Drive', damage(8)],
      ['Flurry', attackSpeed(8)],
      ['Second Wind', dash(10)],
      ['Lancer', capstone('lancer', 'Dashing through enemies strikes them.')],
    ]),
  ],
};

const BY_ID = new Map(Object.values(PASSIVES).flat().flatMap((b) => b.nodes.map((node) => [node.id, node] as const)));

/** Nodes this hero may have: each branch from the top without gaps, no more than `points`. Nothing is taken on trust. */
export function readPassives(value: unknown, hero: WeaponId, points: number): string[] {
  const asked = new Set(Array.isArray(value) ? value : []);
  const out: string[] = [];
  for (const { nodes } of PASSIVES[hero]) {
    for (const node of nodes) {
      if (!asked.has(node.id) || out.length >= points) break;
      out.push(node.id);
    }
  }
  return out;
}

type Taken = { gear: { passives?: string[] } };

/** Whether a hero took a branch's last node. */
export function hasCapstone(p: Taken, branchId: string): boolean {
  return p.gear.passives?.includes(`${branchId}.${BRANCH_LENGTH}`) ?? false;
}

export function applyPassives(p: Player): void {
  for (const id of p.gear.passives ?? []) BY_ID.get(id)?.apply?.(p);
}

/** What a hero's passives do to every skill, multiplied together. */
export function skillBonus(p: Taken, what: 'power' | 'size' | 'cooldown'): number {
  return (p.gear.passives ?? []).reduce((sum, id) => sum * (BY_ID.get(id)?.skill?.[what] ?? 1), 1);
}
