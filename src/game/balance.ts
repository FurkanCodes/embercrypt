import type { Materials } from './materials';
/**
 * The numbers that decide how long and how hard the game is. Change them here,
 * then run `node scripts/balance.mjs` to see what it does to the hours.
 * No imports: the script reads this file on its own.
 */

/** Stretches or shrinks everything players keep. 1 is about 20 hours, 2 about 40. */
export const PACE = 1;

const paced = (n: number) => Math.round(n * PACE);

/** Hits on heroes: a monster's 1 is `hit` health. Armour takes off `a / (a + armourHalf)`. */
export const DEFENCE = { health: 80, armourHalf: 100, grace: 0.6 };

/** What each attack takes off a hero with no armour, at tier 1. After any hit nothing else lands for `DEFENCE.grace`. */
export const ENEMY_HITS = { touch: 7, bruteTouch: 12, shot: 10, elite: 16, charge: 28, ground: 10, bossTouch: 24, bossShot: 34, bossCharge: 44, bossBeam: 64 };

/**
 * What makes a fight dangerous besides damage. A monster left alive `after` seconds works up, by `perSec`, into a
 * frenzy that adds `speed` and `damage`. Rushers come at a hero from up to `flank` to the side, and menders keep `menderKeeps` away.
 */
export const PRESSURE = { after: 8, perSec: 0.08, speed: 0.35, damage: 0.25, flank: 60, menderKeeps: 130 };

/** The two difficulties of this slice, by the Ascension level that picks them. */
export const TIERS = [
  { level: 0, name: 'Kindling', tier: 1, menace: 0, monsterHealth: 1, leaderHealth: 2.2, bossHealth: 2, damage: 1, speed: 1, traitChance: 0.3 },
  { level: 2, name: 'Inferno', tier: 3, menace: 0.2, monsterHealth: 1.35, leaderHealth: 3.5, bossHealth: 4, damage: 1.2, speed: 1.15, traitChance: 1 },
];

/**
 * Each mission type is its own kind of hard. A last stand is for growing strong and mowing down crowds; hunts and the
 * Descent are for a good build and good play. Skills, items and damage rules are the same in all three.
 */
export interface ModeProfile {
  /** The pack strength (`power`) where danger starts to grow, and where it is full. */
  from: number;
  full: number;
  /** What every blow on a hero, and every monster's health, is multiplied by. */
  damage: number;
  health: number;
  /** How many are up in a last stand. */
  crowd: number;
  /** The share of the tier's elite traits. With `traitsOneByOne`, armoured comes first, then warded, then menders. */
  traits: number;
  traitsOneByOne: boolean;
  /** How far a crowd spreads to surround. */
  flank: number;
  /** Whether monsters left alive work themselves up. */
  frenzy: boolean;
  /** How many times as much a relic's damage, speed, crit, pierce, bounce and arc gains give. Above 1 they cost no damage. */
  relicPower: number;
  /** What levels cost: this much of the usual, and this much more each level. */
  levelCost: { first: number; perLevel: number };
  /** Every `everySec`, living heroes get this share of their health back. */
  mend?: { everySec: number; share: number };
  /** The part of the usual gold and hearts the small ones give. */
  gold: number;
  hearts: number;
}

const BUILD_TEST = { health: 1, crowd: 1, traits: 1, traitsOneByOne: false, flank: 1, frenzy: true, relicPower: 1, levelCost: { first: 1, perLevel: 0 }, gold: 1, hearts: 1 };

export const MODES: Record<'survive' | 'hunt' | 'descent', ModeProfile> = {
  survive: {
    from: 1.6,
    full: 2.9,
    damage: 0.6,
    health: 0.8,
    crowd: 1.25,
    traits: 0.3,
    traitsOneByOne: true,
    flank: 0.3,
    frenzy: false,
    relicPower: 2.5,
    levelCost: { first: 1.1, perLevel: 0.22 },
    mend: { everySec: 45, share: 0.2 },
    gold: 0.35,
    hearts: 0.8,
  },
  hunt: { ...BUILD_TEST, from: 1.1, full: 1.9, damage: 1.15 },
  descent: { ...BUILD_TEST, from: 1.1, full: 2.2, damage: 1.1 },
};
export type ModeKind = keyof typeof MODES;

/**
 * A mission opens gently and grows dangerous. Its mode's `from` to `full` takes its menace from
 * the tier's starting `menace` to 1. At 0 its leaders have no traits or extra health, nobody frenzies, and monsters hit
 * only `softest` as hard and run only `slowest` as fast.
 */
export const RAMP = { softest: 0.55, slowest: 0.75 };

/** How far a pack of this strength is along the ramp, 0 to 1. Traits go by this alone, so no tier opens with them. */
export function grownFor(power: number, kind: ModeKind): number {
  const { from, full } = MODES[kind];
  return Math.max(0, Math.min(1, (power - from) / (full - from)));
}

export function menaceFor(power: number, ascension: number, kind: ModeKind): number {
  return tierFor(ascension).menace + (1 - tierFor(ascension).menace) * grownFor(power, kind);
}

export function tierFor(ascension: number) {
  return TIERS[ascension >= 2 ? 1 : 0];
}

/** Burn, Freeze, Shock, Pull and Ward (`engine/keywords.ts`). */
export const KEYWORD_RULES = {
  /** Ward holds this long, then fades by `fade` a second. */
  ward: { holdSec: 4, fade: 4 },
  /** A burn does `share` of the fire hit each second. */
  burn: { share: 0.35, kindling: 1.35, sear: 1.3, detonate: 0.6, ward: 4, spreadReach: 48, harvest: 4, harvestEvery: 0.4 },
  /** Each ice hit adds `perHit` of a freeze, less on `elite`s and `boss`es. A frozen boss takes more instead of stopping. */
  freeze: { perHit: 0.5, coldGlass: 1.4, elite: 0.6, boss: 0.3, sec: 1.8, bossTaken: 1.3, deepWinter: 0.3, ward: 6, cools: 12 },
  shock: { conductor: 0.2, arc: 22, arcReach: 80 },
  /** Elites and bosses build `build` of a Compression each `every` seconds of being pulled; full, it does `crush`. */
  pull: { sec: 2, ward: 3, crushWard: 12, heft: 1.25, crowdReach: 34, crowdEach: 0.08, crowdMax: 0.4, every: 0.25, build: 0.2, boss: 0.8, crush: 110, spreadReach: 44 },
};

/** Elites that ask something of a build (`engine/traits.ts`). */
export const TRAIT_RULES = {
  /** Each hit loses `plate`, but never more than all but `least` of it. */
  armoured: { plate: 24, least: 0.15 },
  /** The ward is `share` of its health; each kind of hit wears it that many times as fast. */
  warded: { share: 0.6, plain: 0.35, element: 1, lightning: 2.5, restSec: 3, regrow: 0.35 },
  /** Heals others near it, and itself, this share of their health a second. */
  mender: { reach: 90, rate: 0.16, self: 0.04 },
};

/** Laws of the Crypt (`laws.ts`). */
export const LAW_RULES = {
  /** A skill adds `cost` debt, more with gems. A volley that lands pays `pays` of the Heat it would have added, at the `usualCooling` heroes start with. */
  debt: { cost: 26, pays: 0.4, usualCooling: 18 },
  /** The eruption. Its effect is drawn for a radius of `drawnFor`. */
  imprisonment: { radius: 84, damage: 28, push: 240, drawnFor: 66, perWard: 4 },
  /** A full charge adds `power` times the damage. Heat cools `coolRate` times as fast, once `delay` seconds pass without an attack or skill. */
  inversion: { power: 1.5, empoweredAt: 60, coolRate: 2, delay: 0.7 },
};

export const FORMS = {
  /** Missions with a skill on a key before its first, second and third form open. */
  missions: [paced(2), paced(5), paced(9)],
  /** Pyre Pillar's Ember Swarm: this many times the usual orbs, which look this far for targets. */
  swarm: { volleys: 2, seek: 150 },
  /**
   * Pyre Pillar's Pyre Ring. `sec` is how long it holds what is inside. `tick` hurts
   * those pushing at the flames, each `tickSec`. The spires' effect is drawn for `radius`.
   */
  ring: { radius: 48, empoweredRadius: 60, sec: 3, damage: 20, empoweredDamage: 26, tick: 4, tickSec: 0.5 },
  /**
   * Fireball's forms, with `damage` and `blast` as [usual, empowered]. A shot's damage is
   * what touching it does, and its blast does 90% of that. `blast` is how far it reaches.
   * `radius` is the shot's own size. Serpent swings `weave.width` to each side of its
   * course, `weave.rate` radians of its swing a second.
   */
  shotRadius: [7, 9],
  serpent: { speed: 150, reach: 230, damage: [24, 34], blast: [44, 60], weave: { width: 14, rate: 8 } },
  /** Falls `sec` after the cast. Empowered ones grow as other slams do. */
  meteor: { sec: 0.8, reach: 230, damage: 62, radius: 66, push: 220, shake: { sec: 0.2, strength: 3 } },
  /** Turns for home where aimed, never nearer than `least`. */
  phoenix: { speed: 190, reach: 220, least: 90, damage: [24, 34], blast: [40, 54], wings: 9 },
  /**
   * Cinder Well's forms. An open well drags in what is near and hurts it for `tick`,
   * every `wellTickSec`. All three end in a blast whose effect is drawn for a radius of 56.
   */
  wellTickSec: 0.25,
  /** Pulls for `sec`, then bursts. */
  collapse: { sec: 1.2, radius: 56, tick: 3, damage: 36, push: 220 },
  /** Drifts `reach` from the hero, with `radius` and `damage` as [usual, empowered]. */
  wander: { speed: 60, reach: 190, radius: [44, 56], damage: [14, 19], tick: 4, blast: [40, 52] },
  /** Two wells `apart` to each side of the aim rush together over `sec` and clash. */
  twin: { sec: 0.9, apart: 48, radius: 40, tick: 3, damage: 40, blast: 56, push: 160 },
  /** Emberstep's Afterimage drags in what is within `pull` for `sec`, then blows up. */
  afterimage: { sec: 1.4, pull: 52, tick: 3, radius: 40, damage: 34, push: 200 },
  /** Emberstep's Firewalk: fire every `apart` along the way, `width` from its middle, for `sec`. */
  firewalk: { sec: 3, tickSec: 0.4, damage: 5, width: 15, apart: 20 },
  /** Emberstep's Recall: for `sec` the key brings you back. The mark shows every `pulseSec`. */
  recall: { sec: 3, pulseSec: 0.5 },
};

/** How hard monsters are. 1 is normal. */
export const DIFFICULTY = {
  monsterHealth: 1,
  bossHealth: 1,
  /** Monsters in one area, for 1 to 4 players. */
  hordeSize: [220, 280, 340, 400],
};

/** A hero's permanent level. Not in the game yet: part 3b reads it. */
export const MASTERY = {
  maxLevel: 12,
  /** XP from level 1 to 2, and how much more each level after costs. */
  firstLevel: paced(90),
  perLevel: paced(25),
  winXp: { hunt: 100, survive: 100, descent: 175 },
  /** The part of that a failed mission gives. */
  failedShare: 0.5,
  /** Besides a passive point, what each level from 2 up gives. */
  rewards: ['shared', 'class', 'shared', 'gem', 'class', 'gem', 'shared', 'gem', 'weapon', 'gem', 'gem'] as const,
};

/** Levels inside one mission, which start over every time. */
export const LEVELS = {
  firstLevel: 85,
  perLevel: 26,
  /** The share of its cost each of the first levels takes, so a hero grows fast at the start of a mission. */
  early: [0.3, 0.45, 0.6, 0.75, 0.9],
};

/** What the blacksmith and merchant charge. */
export const PRICES = {
  /** By the item's current rank. */
  upgrade: {
    1: { gold: paced(40), shards: paced(4) },
    2: { gold: paced(80), shards: paced(8) },
    3: { gold: paced(140), shards: paced(14) },
    4: { gold: paced(220), shards: paced(22) },
  } as Record<number, { gold: number; shards: number }>,
  forgeMystery: { gold: paced(60), shards: paced(10) },
  shardBundle: { shards: 5, gold: paced(45) },
  merchantRefresh: paced(25),
  merchant: { spareCopy: paced(50), weapon: paced(75), other: paced(65) },
  /** What a fifth copy of a gem is worth, in shards. */
  spareGemShards: 6,
};

/** Materials for the forge, paid when a mission ends, won or lost. A step is a broken seal, five minutes of a last stand, or a Descent floor. */
export const MATERIAL_REWARDS: Record<'survive' | 'hunt' | 'descent', Record<'perMinute' | 'perStep' | 'won', Materials>> & {
  surviveStepSec: number;
  countedSec: number;
  hardTier: number;
  leastSec: number;
} = {
  survive: { perMinute: { dust: 5, iron: 1.5 }, perStep: { soul: 1 }, won: { dust: 20, soul: 1 } },
  hunt: { perMinute: { dust: 4, iron: 1 }, perStep: { dust: 4, iron: 3 }, won: { iron: 3, soul: 3, heart: 1 } },
  descent: { perMinute: { dust: 4, iron: 1 }, perStep: { iron: 4, soul: 1, sigil: 1 }, won: { heart: 1, sigil: 2 } },
  surviveStepSec: 300,
  /** Minutes past this pay nothing, so waiting somewhere safe isn't worth it. */
  countedSec: 900,
  /** Tier 3 gives this many times as much. */
  hardTier: 1.5,
  /** A death after this long always gives at least one Ember Dust. */
  leastSec: 30,
};

/**
 * What the blacksmith takes in materials: to craft an item the player doesn't own, and for a bonus on one
 * (`forge.ts`). Changing an item's bonus costs the same as adding one. An armour or charm is about two failed runs.
 */
export const FORGE: Record<'craft' | 'add' | 'greater', Record<'weapon' | 'armour' | 'charm', Materials>> = {
  craft: {
    weapon: { dust: 70, iron: 22 },
    armour: { dust: 30, iron: 8 },
    charm: { dust: 30, iron: 8 },
  },
  add: {
    weapon: { dust: 25, iron: 8, soul: 2 },
    armour: { dust: 20, iron: 8 },
    charm: { dust: 30, soul: 2 },
  },
  greater: {
    weapon: { dust: 40, soul: 4, heart: 1 },
    armour: { iron: 20, soul: 3, heart: 1 },
    charm: { dust: 40, soul: 3, sigil: 2 },
  },
};

/** What monsters and furniture drop. Chances are 0 to 1. */
export const DROPS = {
  goldChance: { minor: 0.05, soldier: 0.12, elite: 0.8, other: 0.58 },
  heartChance: { minor: 0.015, soldier: 0.035, elite: 0.3, other: 0.12 },
  bossGold: 15,
  /** Materials picked up mid-mission, on top of what its end pays. Leaders by chance, champions and bosses always. */
  materials: {
    eliteChance: { dust: 0.35, iron: 0.08 } as Materials,
    champion: { dust: 4, iron: 3 } as Materials,
    boss: { dust: 8, iron: 5, soul: 1 } as Materials,
  },
  shards: { huntBoss: 4, boss: 5, champion: 2, elite: 1, eliteChance: 0.5 },
  /** Items each player gets. A mission should give 3-6. */
  items: { huntBoss: 1, boss: 2, champion: 1 },
  /** Gems each player gets, about 1.5 in a won hunt. Bosses and dawn always give one. */
  gems: { boss: 1, dawn: 1, championChance: 0.1 / PACE, eliteChance: 0.008 / PACE, tombChance: 0.1 / PACE },
  /** The share of a boss's gems that are rare ones. Nothing else drops those. */
  rareGemShare: 0.08,
  /** The prize at the end of an area's side path. */
  tomb: { coins: 3, gold: 4, shards: 2, hearts: 2, itemChance: 0.35 },
};

/** Elements: what weakness and resistance do, and the marks skill hits leave. */
export const ELEMENT_RULES = {
  weak: 1.3,
  resisted: 0.7,
  /** Seconds a mark lasts. A Linger gem stretches it. */
  markSec: 3,
  linger: 2,
  /** A burning mark's damage, and how often it comes. */
  burn: { damage: 3, every: 0.5 },
  /** A shocked monster takes this many times the damage. */
  shocked: 1.25,
};

/** What happens when a second element uses up a mark. Radius and reach are in world units. */
export const REACTIONS = {
  /** Fire and ice. */
  steam: { radius: 52, damage: 20, push: 240 },
  /** Ice and lightning: a heavy hit on one, and shards for those nearby. */
  shatter: { damage: 65, reach: 55, shards: 5, shardDamage: 20, frozen: 1.3 },
  /** Fire and lightning: a blast that jumps to others. */
  overload: { radius: 28, damage: 24, jumps: 2, reach: 95 },
  /** A Catalyst gem makes the reactions it sets off this much bigger. */
  catalyst: { size: 1.4, damage: 1.5 },
  /** Seconds before the same monster can react again. */
  wait: 1,
  /** Most waiting to go off at once, so a horde can't chain without end. */
  max: 6,
};
