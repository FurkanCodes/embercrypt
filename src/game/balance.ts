/**
 * The numbers that decide how long and how hard the game is. Change them here,
 * then run `node scripts/balance.mjs` to see what it does to the hours.
 * No imports: the script reads this file on its own.
 */

/** Stretches or shrinks everything players keep. 1 is about 20 hours, 2 about 40. */
export const PACE = 1;

const paced = (n: number) => Math.round(n * PACE);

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
  /** The prize at the end of an area's side path. */
  tomb: { coins: 3, gold: 4, shards: 2, hearts: 2, itemChance: 0.35 },
};
