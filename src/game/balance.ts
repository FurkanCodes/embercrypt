/**
 * The numbers that decide how long and how hard the game is. Change them here,
 * then run `node scripts/balance.mjs` to see what it does to the hours.
 * No imports: the script reads this file on its own.
 */

/** Stretches or shrinks everything players keep. 1 is about 20 hours, 2 about 40. */
export const PACE = 1;

const paced = (n: number) => Math.round(n * PACE);

/** Laws of the Crypt (`laws.ts`). */
export const LAW_RULES = {
  /** A skill adds `cost` debt, more with gems. A volley that lands pays `pays` of the Heat it would have added, at the `usualCooling` heroes start with. */
  debt: { cost: 26, pays: 0.4, usualCooling: 18 },
  /** The eruption. Its effect is drawn for a radius of `drawnFor`. */
  imprisonment: { radius: 84, damage: 45, push: 240, drawnFor: 66 },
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
  /** A last stand has far more to kill, so levels cost this much more, growing each level. */
  survive: { first: 1.7, perLevel: 0.35 },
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

/** What monsters and furniture drop. Chances are 0 to 1. */
export const DROPS = {
  /** In a last stand the small ones give this part of the gold and hearts. */
  surviveShare: 0.35,
  goldChance: { minor: 0.05, soldier: 0.12, elite: 0.8, other: 0.58 },
  heartChance: { minor: 0.015, soldier: 0.035, elite: 0.3, other: 0.12 },
  bossGold: 15,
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
  burn: { damage: 2, every: 0.5 },
  /** A shocked monster takes this many times the damage. */
  shocked: 1.1,
};

/** What happens when a second element uses up a mark. Radius and reach are in world units. */
export const REACTIONS = {
  /** Fire and ice. */
  steam: { radius: 52, damage: 20, push: 240 },
  /** Ice and lightning: a heavy hit on one, and shards for those nearby. */
  shatter: { damage: 45, reach: 55, shards: 5, shardDamage: 12 },
  /** Fire and lightning: a blast that jumps to others. */
  overload: { radius: 28, damage: 24, jumps: 2, reach: 95 },
  /** A Catalyst gem makes the reactions it sets off this much bigger. */
  catalyst: { size: 1.4, damage: 1.5 },
  /** Seconds before the same monster can react again. */
  wait: 1,
  /** Most waiting to go off at once, so a horde can't chain without end. */
  max: 6,
};
