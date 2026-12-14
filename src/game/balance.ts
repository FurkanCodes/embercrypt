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
export const ENEMY_HITS = { touch: 7, bruteTouch: 12, shot: 10, elite: 16, charge: 28, ground: 10, bossTouch: 24, bossShot: 34, bossCharge: 44, bossSlam: 54, bossUltimate: 62, bossBeam: 64 };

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
    from: 1.4,
    full: 2.7,
    damage: 0.85,
    health: 1.0,
    crowd: 1.25,
    traits: 0.6,
    traitsOneByOne: true,
    flank: 0.7,
    frenzy: true,
    relicPower: 2.5,
    // The LEVELS base already grows ~10x by level 30, so the survive multiplier starts high and eases down:
    // measured income puts pick 10 near 3:00 and pick 29 near 12:00 (see scripts/verify-heat.mjs runs).
    levelCost: { first: 2.01, perLevel: -0.0264 },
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

/** What the Hub Merchant charges. Gold stays for in-run shops & Hub Merchant; Forge runs on the 5 materials. */
export const PRICES = {
  dustBundle: { dust: 18, gold: paced(45) },
  merchantRefresh: paced(25),
  merchant: { weapon: paced(75), other: paced(65) },
  /** What a fifth copy of a gem is worth, in Ember Dust. */
  spareGemDust: 15,
};

/**
 * Materials for the forge, paid when a mission ends, won or lost. A step is a broken seal, five minutes of a last stand,
 * or a Descent floor. Every mode pays all 5 materials so no mode is compulsory.
 */
export const MATERIAL_REWARDS: Record<'survive' | 'hunt' | 'descent', Record<'perMinute' | 'perStep' | 'won', Materials>> & {
  surviveStepSec: number;
  countedSec: number;
  hardTier: number;
  leastSec: number;
} = {
  survive: { perMinute: { dust: 5, iron: 1.5 }, perStep: { soul: 2 }, won: { dust: 25, soul: 2, heart: 1, sigil: 1 } },
  hunt: { perMinute: { dust: 4, iron: 1 }, perStep: { dust: 4, iron: 3, soul: 1 }, won: { iron: 4, soul: 3, heart: 2, sigil: 1 } },
  descent: { perMinute: { dust: 4, iron: 1.5 }, perStep: { iron: 5, soul: 1, sigil: 1 }, won: { heart: 2, sigil: 3 } },
  surviveStepSec: 180,
  /** Minutes past 12:00 pay no AFK time-based materials; Extinction bonus comes strictly from Overtime Champions. */
  countedSec: 720,
  /** Tier 3 gives this many times as much. */
  hardTier: 1.5,
  /** A death after this long always gives at least one Ember Dust. */
  leastSec: 30,
};

/**
 * What the Ember Forge charges in materials:
 * - `craft.foundation`: missing foundation gear (about 1–2 failed missions for armour/charm).
 * - `craft.boss`: deterministic Boss Heart craft for targeted boss items (alternative to boss pity).
 * - `unlock`: one-time cost to unlock a Stage I/II/III modifier on an item; switching unlocked mods is free.
 */
export const FORGE: {
  craft: Record<'foundation' | 'boss', Record<'weapon' | 'armour' | 'charm', Materials>>;
  unlock: Record<'foundation' | 'synergy' | 'ascension', Record<'weapon' | 'armour' | 'charm', Materials>>;
} = {
  craft: {
    foundation: {
      weapon: { dust: 55, iron: 18 },
      armour: { dust: 28, iron: 8 },
      charm: { dust: 28, iron: 8 },
    },
    boss: {
      weapon: { dust: 60, iron: 18, soul: 4, heart: 2 },
      armour: { dust: 45, iron: 16, soul: 3, heart: 2 },
      charm: { dust: 45, soul: 4, heart: 2 },
    },
  },
  unlock: {
    foundation: {
      weapon: { dust: 20, iron: 6 },
      armour: { dust: 18, iron: 6 },
      charm: { dust: 22, soul: 1 },
    },
    synergy: {
      weapon: { dust: 35, soul: 3, heart: 1 },
      armour: { iron: 16, soul: 3, heart: 1 },
      charm: { dust: 35, soul: 3, heart: 1 },
    },
    ascension: {
      weapon: { dust: 50, soul: 4, heart: 1, sigil: 2 },
      armour: { iron: 22, soul: 4, heart: 1, sigil: 2 },
      charm: { dust: 50, soul: 4, heart: 1, sigil: 2 },
    },
  },
};

/** One-time compensation when migrating pre-v11 saves (Ember Shards, item Ranks > 1, Greater Forge bonuses). */
export const MIGRATION_REFUNDS = {
  dustPerShard: 3,
  perRemovedRank: { dust: 18, iron: 5 } as Materials,
  greaterBySlot: {
    weapon: { dust: 40, soul: 4, heart: 1 },
    armour: { iron: 20, soul: 3, heart: 1 },
    charm: { dust: 40, soul: 3, sigil: 2 },
  } as Record<'weapon' | 'armour' | 'charm', Materials>,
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
  /** Items each player gets. */
  items: { huntBoss: 1, boss: 2, champion: 1 },
  /** Per-boss persistent personal pity across eligible kills without an unowned drop (25% → 50% → 75% → 100%). */
  bossPity: [0.25, 0.5, 0.75, 1] as const,
  /** Materials awarded when an item drop or boss roll converts because of duplicates or a pity miss. */
  duplicateMaterials: { dust: 16, iron: 5, soul: 1 } as Materials,
  /** Gems each player gets, about 1.5 in a won hunt. Bosses and dawn always give one. */
  gems: { boss: 1, dawn: 1, championChance: 0.1 / PACE, eliteChance: 0.008 / PACE, tombChance: 0.1 / PACE },
  /** The share of a boss's gems that are rare ones. Nothing else drops those. */
  rareGemShare: 0.08,
  /** The prize at the end of an area's side path. */
  tomb: { coins: 3, gold: 4, dust: 8, iron: 3, hearts: 2, itemChance: 0.35 },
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

/** One arrival in the Last Stand timeline (see LAST_STAND.timeline). */
export interface SurviveTimelineRow {
  at: number;
  kinds?: readonly string[];
  surge?: number;
  surgeKinds?: readonly string[];
  miniBoss?: 'king_slime' | 'crypt_brute';
  warden?: boolean;
  banner?: string;
}

/**
 * Last Stand Warframe-style checkpoints, Tier 1 wave escalation, and Extinction Overtime tuning.
 */
export const LAST_STAND = {
  /** Zero-loss extract-or-continue checkpoints in seconds (3:00 / 6:00 / 9:00 / 12:00). */
  checkpoints: [180, 360, 540, 720] as const,
  /** Share of the mission completion bonus paid when extracting at checkpoints 1..4. */
  checkpointWinShare: [0.25, 0.5, 0.75, 1] as const,
  /** HP share restored to living heroes upon continuing past a checkpoint. */
  continueHealShare: 0.3,
  /**
   * The Last Stand timeline (Round 13): one row per arrival. `kinds` unlock permanently;
   * `surge` is a one-off ring of that many monsters (`surgeKinds` restricts it, default all
   * unlocked kinds); `miniBoss`/`warden` spawn that enemy; `banner` fires once per run.
   * Adding a monster later is one new row. No kind appears before its row.
   */
  timeline: [
    { at: 0, kinds: ['slime', 'mini_slime'] },
    { at: 90, kinds: ['bat'], banner: 'BATS SWARM' },
    { at: 150, kinds: ['skeleton'], banner: 'SKELETONS JOIN THE HORDE' },
    { at: 240, miniBoss: 'king_slime', banner: 'KING SLIME STIRS' },
    { at: 270, kinds: ['bloater'], banner: 'BLOATERS WADDLE IN' },
    { at: 330, kinds: ['imp'], banner: 'IMPS DESCEND' },
    { at: 420, kinds: ['archer'], banner: 'BONE ARCHERS TAKE AIM' },
    { at: 480, miniBoss: 'crypt_brute', banner: 'THE CRYPT BRUTE STIRS' },
    { at: 525, kinds: ['leech'], banner: 'EMBER LEECHES HUNGER' },
    { at: 570, kinds: ['brute'], banner: 'BRUTES JOIN THE HORDE' },
    { at: 660, surge: 40, banner: 'THE HORDE SURGES' },
    { at: 690, banner: 'THE WARDEN COMES' },
    { at: 720, warden: true, banner: 'THE WARDEN' },
  ] as SurviveTimelineRow[],
  /** The four Round 14 monsters (Last Stand only). All their numbers live here. */
  newMonsters: {
    bat: {
      swarmSize: 12,
      swarmEverySec: 22,
      swarmEveryLateSec: 15,
      lateFromSec: 480,
      warningSec: 0.8,
      speed: 150,
      hp: 6,
      radius: 4,
      xp: 1,
      pastHeroDist: 900,
    },
    bloater: {
      speed: 26,
      radius: 11,
      hpMult: 1.5, // of a soldier's health
      aliveCap: 5,
      wardenAliveCap: 2,
      fuseSec: 0.6,
      blastRadius: 70,
      leaderShare: 0.4,
      bossShare: 0.05,
      heroDamage: 20,
    },
    archer: {
      speed: 48,
      radius: 6,
      aliveCap: 8,
      wardenAliveCap: 3,
      keepMin: 150,
      keepMax: 220,
      drawSec: 0.6,
      cooldownSec: 2.8,
      range: 320,
      arrowSpeed: 95,
      arrowRange: 400,
    },
    leech: {
      speed: 78,
      radius: 8,
      hpMult: 2, // of a soldier's health
      aliveCap: 3,
      wardenAliveCap: 1,
      latchDist: 45,
      releaseDist: 80,
      drainPerSec: 8,
      drainCapPerSec: 12,
      biteDamage: 7,
    },
    /** No single hit from the four ever takes over this share of a hero's max HP. */
    hitCapShare: 0.3,
  },
  /** Mini-boss bodies: giant versions of their kind. HP is a multiplier on the kind's base, scaled by the wave curve at spawn. */
  miniBosses: {
    king_slime: { hpMult: 20, radius: 22, speedMult: 1.5 },
    crypt_brute: { hpMult: 7, radius: 24, speedMult: 2.2 },
  },
  /** The Warden at 12:00. Damage rides the survive curve (×3.4 by then); no single hit takes over hitCapShare of a hero's max HP. */
  warden: {
    hp: 6000,
    speed: 95,
    radius: 18,
    hitCapShare: 0.4,
    trickleCrowd: 15,
    rejoinDist: 650,
  },
  /**
   * The opening minute (Gameplay Overhaul): spawns rise just out of sight sooner and arrive in
   * readable pulses from several bearings, so standing still gets dangerous within seconds
   * while the first kills stay visible. Steps are walking tiles from the hero.
   */
  opening: {
    calmSec: 1,
    nearSteps: 22,
    farSteps: 36,
    /** Straight-line spawn ring for the first minute, just outside the unseen box. */
    ringMinDist: 230,
    ringMaxDist: 380,
    /** Opening packs arrive in synchronized pulses from several bearings, then a short lull. */
    pulseSec: 0.45,
    /** Most monsters one spawn tick may add while the opening beds in. */
    trickleMaxEarly: 4,
    trickleMaxMid: 7,
    earlyUntilSec: 15,
    midUntilSec: 45,
    /** Timed encirclement packs in the first minute: the stationary bubble gets tested. */
    surgeTimes: [8, 20, 35, 50],
    surgeSize: 12,
    /** Extra crowd target while the opening beds in. */
    crowdBoostEarly: 8,
    crowdBoostUntilSec: 30,
  },
  /** Kill-fed Heat (Gameplay Overhaul): slower climb so Overdrive/perfect windows are decisions, not reflexes. */
  heat: {
    minor: 0.9,
    soldier: 2,
    elite: 5,
    champion: 10,
    boss: 15,
    /** Most Heat ordinary kills may add per window; elites and above always pay in full. */
    windowCap: 9,
    windowSec: 0.25,
  },
  /** Things to find (Round 15, Last Stand only). The altar radius is ALTAR_RADIUS in missions.ts. */
  finds: {
    chest: {
      firstSec: 45,
      everySec: 75,
      lastSec: 660,
      maxUnopened: 2,
      channelSec: 0.6,
      radius: 24,
      basePrice: 55,
      priceRise: 15,
      healIfNone: 30,
    },
    altar: {
      times: [200, 375, 600],
      chargeSec: 12,
      surgeFirst: 14,
      surgeHalf: 20,
      healShare: 0.4,
    },
    shrine: {
      times: [300, 450],
      channelSec: 1.5,
      radius: 24,
      curseSec: 40,
      crowdMult: 1.4,
      damageMult: 1.25,
    },
    spawnMinDist: 250,
    spawnMaxDist: 450,
    minBetweenFinds: 150,
    /** At this second untaken altars/shrines vanish and nothing new spawns. */
    clearSec: 690,
  },
  /** First Overtime Champion arrival after entering Extinction (12:00+) and interval thereafter. */
  overtimeFirstSec: 765,
  overtimeEverySec: 60,
  /** Per-wave HP, damage, and speed multipliers at 0:00, 3:00, 6:00, 9:00, and 12:00. */
  waveHpMult: [1.0, 2.2, 4.5, 8.5, 14.0] as const,
  waveDamageMult: [0.85, 1.35, 1.95, 2.65, 3.4] as const,
  waveSpeedMult: [0.92, 1.04, 1.16, 1.28, 1.38] as const,
  /** Monster power slope added per minute past 12:00 during Extinction. */
  extinctionPowerPerMin: 0.25,
  /** Compounding Extinction scaling per minute past 12:00. */
  extinctionHpMultPerMin: 1.32,
  extinctionDamageAddPerMin: 0.45,
  extinctionSpeedAddPerMin: 0.06,
  maxWaveSpeedMult: 1.75,
  /** Active material bonus granted per Overtime Champion slain (never AFK time). */
  overtimeChampionBonus: { dust: 6, soul: 2 } as Materials,
};

/**
 * Boss Hunt pre-boss elite pacing, Seal Bearer recovery breathers, and 3-State Boss cycle tuning.
 */
export const BOSS_HUNT = {
  /** Curated pre-boss pack population share relative to standard hordeTotal. */
  packTotalShare: 0.42,
  /** Tactical elite escort reinforcement on seal break (replaces old 65% map-wide horde refills). */
  sealRefillShare: [0.12, 0.12, 0] as const,
  sealRefillPower: [1.65, 2.1, 2.4] as const,
  /** Remaining Seal Bearers grow by this factor when another falls. */
  bearerGrowth: 1.35,
  /** Recovery breather granted to living heroes when a Seal Bearer is slain. */
  sealHealShare: 0.35,
  sealWardGrant: 24,
  sealCoolHeat: 35,
  /** 3-State Boss rhythm: Assault (100% dmg) -> Exposure (100% dmg + Break bar) -> Broken (175% dmg). */
  bossCycle: {
    patternsPerCycle: 3,
    assaultWindup: { base: 0.95, enraged: 0.8 },
    exposureSec: 4.0,
    brokenSec: 2.8,
    brokenDmgMult: 1.75,
    breakBarShare: 0.14,
    freezeBreakFill: 0.35,
    shockBreakBonus: 1.25,
    crushBreakFill: 0.4,
    parryBreakFill: 0.35,
  },
};

/**
 * Descent Extraction Expedition: 5 shorter procedural floors with Safe Pocket, Vaults & Depth Multiplier.
 */
export const DESCENT = {
  totalFloors: 5,
  floors: [
    { floor: 1, name: 'Outer Crypt', biome: 'crypt' as const, boss: 'warden' as const, bossName: 'The Cinder Warden', depthMult: 1.0, vaultBonus: false, threatHpMult: 1.0, threatDmgMult: 1.0 },
    { floor: 2, name: 'Burial Chambers', biome: 'catacombs' as const, boss: 'shade' as const, bossName: 'The Dread Shade', depthMult: 1.35, vaultBonus: false, threatHpMult: 1.18, threatDmgMult: 1.12 },
    { floor: 3, name: 'Forbidden Vault', biome: 'crypt' as const, boss: 'warden' as const, bossName: 'Vault Warden', depthMult: 1.75, vaultBonus: true, threatHpMult: 1.38, threatDmgMult: 1.25 },
    { floor: 4, name: 'Sealed Sanctum', biome: 'sanctum' as const, boss: 'seraph' as const, bossName: 'The Pyre Seraph', depthMult: 2.25, vaultBonus: false, threatHpMult: 1.62, threatDmgMult: 1.38 },
    { floor: 5, name: 'The Abyss', biome: 'catacombs' as const, boss: 'seraph' as const, bossName: 'Abyssal Seraph', depthMult: 3.0, vaultBonus: true, threatHpMult: 1.9, threatDmgMult: 1.55 },
  ],
  endlessMultStep: 0.5,
  /** Compact procedural floor sizing (3-5 min per floor). */
  pathCount: 2,
  sideCount: 1,
  vaultSideCount: 2,
  minFloorTiles: 2600,
  packTotalShare: 0.62,
  /** At-Risk bonus per floor cleared (multiplied by active Depth Multiplier). */
  atRiskPerFloor: { iron: 2, sigil: 1 } as Materials,
  vaultAtRiskBonus: { dust: 5, iron: 3, soul: 1, sigil: 1 } as Materials,
  /** HP share restored to living players who push deeper past an Extraction boundary. */
  pushHealShare: 0.35,
};

/**
 * Crypt Mastery Horizontal Endgame: mix-and-match Gate Modifiers and one-time Trial Triumph Caches.
 */
export const CRYPT_MASTERY = {
  modifiers: {
    volatile_dead: { rewardBonus: 0.2, delaySec: 0.45, radius: 34, damage: 10 },
    overheated_crypt: { rewardBonus: 0.2, heatGainMult: 1.35, overdriveShift: 10, overdriveDmgBonus: 0.2 },
    relentless_horde: { rewardBonus: 0.2, speedMult: 1.18, damageMult: 1.2 },
    ironclad_elites: { rewardBonus: 0.2, eliteHpMult: 1.3 },
    frenzied_bosses: { rewardBonus: 0.25, bossHpMult: 1.25, bossBreakMult: 1.25, windupMult: 0.85 },
    glass_covenant: { rewardBonus: 0.25, hpMult: 0.75, damageMult: 1.25, bonusRerolls: 1 },
  },
  trialCaches: {
    glassVictor: { dust: 40, iron: 15, soul: 4, sigil: 2 } as Materials,
    threeHeroes: { dust: 50, iron: 20, soul: 5, heart: 2, sigil: 2 } as Materials,
  },
};

/**
 * Last Stand run-build ranks (Round 10): rank = picks taken. Multipliers are cumulative
 * thresholds (rank 2 applies at rank >=2, etc.) and are NOT scaled by relicPower.
 * Attacks: +30% power at 2 and 4, a gem effect at 3 and 5.
 * Auras/buffs use power/size/cooldown — the fields their casts actually read.
 */
export interface RunSkillRankEffect {
  power?: number;
  size?: number;
  cooldown?: number;
  gem?: string;
  /** Enemy speed multiplier while Rime Aura slows them (0.5 is the usual 50% slow; lower is stronger). */
  slowFactor?: number;
  /** War Cry: each cast empowers this many extra attack skills. */
  empower?: number;
}

export const RUN_SKILL_RANKS: Record<string, Partial<Record<number, RunSkillRankEffect>>> = {
  fireball: { 2: { power: 1.3 }, 3: { gem: 'split' }, 4: { power: 1.3 }, 5: { gem: 'scorch' } },
  pyre_pillar: { 2: { power: 1.3 }, 3: { gem: 'echo' }, 4: { power: 1.3 }, 5: { gem: 'reserve' } },
  cinder_well: { 2: { power: 1.3 }, 3: { gem: 'widen' }, 4: { power: 1.3 }, 5: { gem: 'echo' } },
  cinder_aura: { 2: { power: 1.3 }, 3: { size: 1.25 }, 4: { power: 1.3 }, 5: { size: 1.25 } },
  rime_aura: { 2: { slowFactor: 0.4 }, 3: { size: 1.25 }, 4: { slowFactor: 0.3 }, 5: { size: 1.25 } },
  zeal_aura: { 2: { power: 1.3 }, 3: { power: 1.3 }, 4: { power: 1.3 }, 5: { power: 1.3 } },
  war_cry: { 2: { empower: 1 }, 3: { cooldown: 0.8 }, 4: { empower: 1 }, 5: { size: 1.3 } },
  ash_skin: { 2: { power: 1.3 }, 3: { cooldown: 0.75 }, 4: { power: 1.3 }, 5: { size: 1.3 } },
};

/**
 * Last Stand evolutions (Round 11): a skill evolves at `RUN_EVOLUTION_RANK` while the hero
 * owns its matching relic (any rank). One per skill; id travels as `evo:<evolution>:<skill>`.
 * Rank 5 stays available, evolved or not, and still improves the skill.
 */
export const RUN_EVOLUTION_RANK = 4;
export interface RunEvolutionPair {
  relic: string;
  evolution: string;
  /** Card sentence, 12 words or fewer, saying what changes for that skill. */
  desc: string;
}

export const RUN_EVOLUTIONS: Record<string, RunEvolutionPair> = {
  fireball: { relic: 'heavy_cinder', evolution: 'cataclysm', desc: 'Explosions detonate again and ignite nearby monsters.' },
  pyre_pillar: { relic: 'chain_spark', evolution: 'tempest', desc: 'Lightning arcs from hits; pillar returns sooner.' },
  cinder_well: { relic: 'homing_wisps', evolution: 'singularity', desc: 'Pulls monsters in; kills recharge the well.' },
  cinder_aura: { relic: 'crit_focus', evolution: 'cataclysm', desc: 'The burning aura ignites monsters standing in it.' },
  rime_aura: { relic: 'frost_vent', evolution: 'glacier', desc: 'Aura chills monsters until they freeze and shatter.' },
  zeal_aura: { relic: 'rapid_cast', evolution: 'tempest', desc: 'Lightning arcs between monsters near you.' },
  war_cry: { relic: 'twin_volley', evolution: 'overclock', desc: 'The war cry echoes itself moments later.' },
  ash_skin: { relic: 'vital_vessel', evolution: 'bastion', desc: 'Ash skin grants Ward whenever you cast it.' },
};

/**
 * Last Stand goals (Round 16): each is done once, forever, and opens one thing for later runs.
 * `metric` names a `GoalStats` field in types.ts; `target` is in that metric's units (seconds for `time`).
 */
export const GOALS = [
  { id: 'survive_3m', label: 'Survive 3:00', metric: 'time', target: 180, unlockKind: 'skill', unlocks: ['rime_aura'], unlockLabel: 'Rime Aura opens' },
  { id: 'release_50', label: 'Kill 50 with one Release', metric: 'bestReleaseKills', target: 50, unlockKind: 'skill', unlocks: ['zeal_aura'], unlockLabel: 'Zeal Aura opens' },
  { id: 'first_miniboss', label: 'Kill the first mini-boss', metric: 'miniBossKills', target: 1, unlockKind: 'skill', unlocks: ['cinder_well'], unlockLabel: 'Cinder Well opens' },
  { id: 'chests_3', label: 'Open 3 chests in one run', metric: 'chestsOpened', target: 3, unlockKind: 'relic', unlocks: ['ember_pierce'], unlockLabel: 'Ember Pierce opens' },
  { id: 'first_evolution', label: 'Evolve a skill', metric: 'evolutions', target: 1, unlockKind: 'relic', unlocks: ['furnace_heart'], unlockLabel: 'Furnace Heart opens' },
  { id: 'curse_survived', label: "Survive a shrine's curse", metric: 'cursesSurvived', target: 1, unlockKind: 'relic', unlocks: ['vampiric_sigil'], unlockLabel: 'Vampiric Sigil opens' },
  { id: 'survive_8m', label: 'Survive 8:00', metric: 'time', target: 480, unlockKind: 'hero', unlocks: ['scattergun'], unlockLabel: 'Ash Marauder opens' },
  { id: 'kill_warden', label: 'Kill the Warden', metric: 'wardenKills', target: 1, unlockKind: 'hero+modes', unlocks: ['lance', 'hunt', 'descent'], unlockLabel: 'Solarian Knight, Boss Hunt and the Descent open' },
] as const;

export type GoalId = (typeof GOALS)[number]['id'];

/** Last Stand skills locked behind goals (Mage). Everything else in the Mage pool starts open. */
export const LS_LOCKED_SKILLS: Record<string, GoalId> = {
  rime_aura: 'survive_3m',
  zeal_aura: 'release_50',
  cinder_well: 'first_miniboss',
};

/** Last Stand relics locked behind goals. Everything else in the relic pool starts open. */
export const LS_LOCKED_RELICS: Record<string, GoalId> = {
  ember_pierce: 'chests_3',
  furnace_heart: 'first_evolution',
  vampiric_sigil: 'curse_survived',
};

/** Permanent Ember Dust boosts, Last Stand only. Small on purpose: the run build must matter more. */
export const LS_BOOSTS = {
  vigour: { name: 'Vigour', desc: '+8 max health per rank', costs: [30, 60, 100], healthPerRank: 8 },
  quick_learner: { name: 'Quick Learner', desc: '+5% XP per rank', costs: [30, 60, 100], xpPerRank: 0.05 },
  light_step: { name: 'Light Step', desc: '+4% move speed per rank', costs: [40, 80], speedPerRank: 0.04 },
  second_choice: { name: 'Second Choice', desc: '+1 reroll per run, per rank', costs: [50, 100], rerollsPerRank: 1 },
  steady_flame: { name: 'Steady Flame', desc: 'Heat drains 10% slower per rank', costs: [50, 100], drainSlowPerRank: 0.1 },
} as const;

export type LsBoostId = keyof typeof LS_BOOSTS;

/** A relic waits in the corner of the screen and the game never stops. Alone, though, the world slows while one is offered. */
export const RELIC_DRAFT = {
  /** How fast time runs (1 is normal) for a lone hero while a relic is waiting to be picked. */
  soloSlow: 0.3,
};
