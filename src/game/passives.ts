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

const recharge = (n: number): Effect => ({ icon: 'recharge', desc: `Skills come back ${n}% sooner.`, skill: { cooldown: 1 - n / 100 } });

function branch(id: string, name: string, nodes: [string, Effect][]): Branch {
  return { id, name, nodes: nodes.map(([title, effect], i) => ({ id: `${id}.${i + 1}`, name: title, ...effect })) };
}

const capstone = (icon: string, desc: string): Effect => ({ icon, desc });
/** A node whose effect is looked up where it happens, with `hasNode`. */
const rule = capstone;

export const PASSIVES: Record<WeaponId, Branch[]> = {
  // The Mage's tree is built from keywords (`engine/keywords.ts`), early nodes first, so branches can be mixed.
  wand: [
    branch('inferno', 'Burn', [
      ['Kindling', rule('power', 'Your Burns do 35% more.')],
      ['Warm Ashes', rule('health', 'Killing a Burning enemy gives you 4 Ward.')],
      ['Sear', rule('crit', 'You hit Burning enemies 30% harder.')],
      ['Wildfire', rule('size', 'When a Burning enemy dies, its Burn spreads to those near it.')],
      ['Detonator', rule('damage', 'Your skill hits use up Burn, dealing much of what was left of it at once.')],
      ['Heat Harvest', rule('cooling', 'Skill hits on Burning enemies take Heat off you.')],
      ['White Flame', rule('overdrive', 'Your Burns last twice as long.')],
      ['Inferno', capstone('inferno', 'Enemies your skills leave burning often explode when they die.')],
    ]),
    branch('gravity', 'Pull', [
      ['Heft', rule('knockback', 'You hit Pulled enemies 25% harder.')],
      ['Event Edge', rule('magnet', 'Each enemy you start to Pull gives you 3 Ward, and each Crush 12.')],
      ['Dense Matter', { icon: 'health', desc: '+60 armour.', apply: (p) => void (p.armour += 60) }],
      ['Entangle', rule('range', 'A Pulled enemy passes its Burn, Freeze or Shock mark to those beside it.')],
      ['Crowding', rule('size', 'You hit enemies packed together up to 40% harder.')],
      ['Compression', rule('damage', 'Pulls bring elites and bosses to a Crush twice as fast.')],
      ['Orbit', recharge(15)],
      ['Gravity', capstone('gravity', 'Pulled enemies are crushed: pulls hit much harder.')],
    ]),
    branch('lantern', 'Frost & Storm', [
      ['Cold Glass', rule('cooling', 'Your ice Freezes 40% faster.')],
      ['Rime Guard', rule('health', 'Freezing an enemy gives you 6 Ward.')],
      ['Conductor', rule('power', 'You hit Shocked enemies 20% harder still.')],
      ['Brittle', rule('crit', 'Your Shatters hit twice as hard.')],
      ['Cold Hearth', rule('heatGain', 'Freezing an enemy takes 12 Heat off you.')],
      ['Static', rule('range', 'A Shocked enemy that dies leaps lightning to another, Shocking it.')],
      ['Deep Winter', rule('overdrive', 'Freeze lasts a second longer, and you hit frozen enemies 30% harder.')],
      ['Lantern', capstone('lantern', 'Lit torches near you cast your Q skill too, at less strength.')],
    ]),
  ],
  scattergun: [
    branch('powder', 'Powder', [
      ['Black Powder', { icon: 'size', desc: 'Your blasts and skills reach 12% wider and apply 30% hotter Burns.', skill: { size: 1.12 } }],
      ['Shrapnel Ward', rule('health', 'Hitting enemies with blasts or skills grants 3 Ward per hit (short cooldown).')],
      ['Shock Charge', rule('crit', 'Blast Keg, Breach Charge, and Powder Trail hit Burning foes 25% harder and Shock nearby enemies.')],
      ['Sapper Plate', { icon: 'health', desc: '+55 armour.', apply: (p) => void (p.armour += 55) }],
      ['Flashbang', rule('damage', 'Your hits strip 35% extra enemy barrier and build Compression 50% faster.')],
      ['Chain Fuse', rule('recharge', 'Killing a Burning or Fused enemy trims Blast Keg, Breach Charge, and Powder Trail cooldowns by 0.6s.')],
      ['Big Keg', { icon: 'power', desc: '+20% skill blast radius and +12% skill power.', skill: { size: 1.2, power: 1.12 } }],
      ['Powder', capstone('powder', 'Enemies caught in your blasts often set off another burning explosion when they die.')],
    ]),
    branch('scrapper', 'Scrapper', [
      ['Point Blank', { icon: 'health', desc: '+20 Max HP, and hits within 85 units deal 20% more damage.', apply: (p) => void (p.hp = p.maxHp += 20) }],
      ['Iron Grit', { icon: 'health', desc: '+60 armour.', apply: (p) => void (p.armour += 60) }],
      ['Buckshot Impact', { icon: 'knockback', desc: '+30% knockback; close-range hits apply Pull and build Compression.', apply: (p) => void (p.stats.knockback *= 1.3) }],
      ["Brawler's Ward", rule('magnet', 'Hitting a Pulled or close-range enemy grants 4 Ward (0.45s cooldown).')],
      ['Breach Reload', rule('dash', 'Dashing reloads immediately and empowers your next volley with +2 Shocking shots.')],
      ['Cold Iron', rule('cooling', 'Close-range skill blasts chill enemies, and you hit Frozen or Pulled foes 25% harder.')],
      ['Pump Action', { icon: 'attackSpeed', desc: '+18% attack speed and 15% faster dash recovery.', apply: (p) => { p.stats.fireRate *= 1.18; p.stats.dashCooldown *= 0.85; } }],
      ['Scrapper', capstone('scrapper', 'The closer the enemy, the harder you hit: up to 40% more.')],
    ]),
    branch('furnace', 'Furnace', [
      ['Stoked Barrel', { icon: 'overdrive', desc: 'Overdrive starts 10 Heat sooner, and weapon attacks in Overdrive ignite Burn.', apply: (p) => void (p.stats.overdriveMin -= 10) }],
      ['Heat Shield', rule('health', 'Entering Overdrive grants 18 Ward; while in Overdrive or Burnout, gain +40 armour.')],
      ['Asbestos', { icon: 'heatGain', desc: 'Gain 15% less Heat and +20 Max HP.', apply: (p) => { p.stats.heatGainMult *= 0.85; p.hp = p.maxHp += 20; } }],
      ['Thermal Vent', rule('speed', 'Killing a Burning enemy cools 7 Heat and grants +12% move speed for 2s.')],
      ['Overheated', rule('damage', 'Deal 25% more damage to Burning enemies above 50 Heat or during Burnout.')],
      ['Draught', { icon: 'cooling', desc: 'Heat cools 25% faster; Burnout ends sooner unless Furnace rage is active (lasting 0.6s longer).', apply: (p) => void (p.stats.heatCoolRate *= 1.25) }],
      ['White-Hot', rule('power', 'Entering Burnout unleashes a 75-unit fire wave that ignites enemies and grants 16 Ward.')],
      ['Furnace', capstone('furnace', 'Burnout is a rage: you attack faster, run faster and hit 50% harder.')],
    ]),
  ],
  lance: [
    branch('oath', 'Oath', [
      ['Oathplate', { icon: 'health', desc: '+65 armour.', apply: (p) => void (p.armour += 65) }],
      ['Aegis Bulwark', rule('magnet', 'Raising Aegis Parry grants 14 Ward; parrying a hit grants +12 Ward and Shocks nearby foes.')],
      ['Riposte', rule('crit', 'Reflected shots and parry counters hit 35% harder and chill struck enemies.')],
      ['Vow of Resolve', { icon: 'heatGain', desc: 'Gain 12% less Heat, and while holding Ward gain +45 armour.', apply: (p) => void (p.stats.heatGainMult *= 0.88) }],
      ['Judgement', rule('power', 'Oath Seal and Sunfall hit Shocked or Frozen foes 30% harder and apply double Compression.')],
      ['Second Plate', { icon: 'recharge', desc: '+25 Max HP and 15% faster skill cooldowns.', apply: (p) => void (p.hp = p.maxHp += 25), skill: { cooldown: 0.85 } }],
      ['Retribution', rule('knockback', 'Parrying or blocking a blow unleashes a 70-unit shockwave that shoves and Shocks foes.')],
      ['Oath', capstone('oath', 'A perfect parry (shot or melee) resets your other skill cooldowns.')],
    ]),
    branch('dawn', 'Dawn', [
      ['First Light', { icon: 'size', desc: '+18% aura and skill reach, and Heat cools 20% faster.', skill: { size: 1.18 }, apply: (p) => void (p.stats.heatCoolRate *= 1.2) }],
      ['Sanctuary Aura', rule('health', 'Every aura pulse grants 4 Ward to you and all covered allies.')],
      ['Solar Brand', rule('power', 'Burns are 35% hotter, Ice Freezes 35% faster, and Shocked foes take +20% damage.')],
      ['Hearthguard', { icon: 'health', desc: '+45 armour and +15 Max HP.', apply: (p) => { p.armour += 45; p.hp = p.maxHp += 15; } }],
      ['Radiant Conduit', rule('cooling', 'While running an aura, elemental reactions hit 40% harder and cool 5 Heat.')],
      ['Sunrise', { icon: 'overdrive', desc: 'Overdrive starts 8 Heat sooner, and empowered skills grant 10 Ward to nearby allies.', apply: (p) => void (p.stats.overdriveMin -= 8) }],
      ['Zenith', { icon: 'power', desc: '+20% skill power, and Dawn Banner pulses grant 6 Ward to heroes inside.', skill: { power: 1.2 } }],
      ['Dawn', capstone('dawn', 'Your auras reach twice as far and hit 50% harder.')],
    ]),
    branch('lancer', 'Lancer', [
      ['Keen Point', { icon: 'crit', desc: '+10% critical chance, +15% range, and critical hits apply Shock.', apply: (p) => { p.stats.critChance += 0.1; p.stats.weaponRange *= 1.15; } }],
      ['Vanguard Stride', { icon: 'dash', desc: 'Dashing grants 12 Ward and recharges 15% sooner.', apply: (p) => void (p.stats.dashCooldown *= 0.85) }],
      ['Impaling Thrust', rule('damage', 'Piercing weapon hits Pull enemies and hit Shocked or Pulled foes 25% harder.')],
      ['Momentum', { icon: 'speed', desc: '+12% move speed, 15% faster dash, and your next weapon attack after dashing crits.', apply: (p) => { p.stats.moveSpeed *= 1.12; p.stats.dashCooldown *= 0.85; } }],
      ['Stormwake', rule('cooling', 'Dashing cools 6 Heat and Shocks enemies you pass through.')],
      ['Flurry', { icon: 'attackSpeed', desc: '+18% attack speed and +40 armour.', apply: (p) => { p.stats.fireRate *= 1.18; p.armour += 40; } }],
      ['Second Wind', { icon: 'dash', desc: '+1 dash charge.', apply: (p) => { p.maxDashCharges += 1; p.dashCharges = p.maxDashCharges; } }],
      ['Lancer', capstone('lancer', 'Dashing through enemies strikes them critically and applies Pull.')],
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

export function hasNode(p: Taken, id: string): boolean {
  return p.gear.passives?.includes(id) ?? false;
}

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
