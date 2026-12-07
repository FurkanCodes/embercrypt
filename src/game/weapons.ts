import { PALETTE } from './palette';
import { HeroDef, WeaponId } from './types';

export const TECHNIQUES = {
  wand: { name: 'Cinder Well', desc: 'Pull enemies toward the cursor.', cooldown: 7, reach: 160, radius: 42, damage: 17, impulse: -155, recipe: 'cinder_well' },
  scattergun: { name: 'Breach Charge', desc: 'Blast a pack ahead of you and scatter it.', cooldown: 6, reach: 62, radius: 39, damage: 26, impulse: 210, recipe: 'breach_charge' },
  lance: { name: 'Oath Seal', desc: 'Slow enemies in a circle around you.', cooldown: 8, reach: 0, radius: 48, damage: 20, impulse: 30, recipe: 'oath_seal' },
} as const;

export const WEAPONS: Record<WeaponId, HeroDef> = {
  wand: {
    id: 'wand',
    heroName: 'Cinder Mage',
    heroTitle: 'Keeper of the First Flame',
    name: 'Ember Wand',
    tagline: 'Bursting Bolts · Light & Heat Control',
    desc: 'Quick arcane bolts that burst on the first enemy and scorch those beside it.',
    passiveName: 'Kindle Affinity',
    passiveDesc: '+15% Heat cooling speed and +20% torchlight aura radius.',
    skillName: 'Pyre Pillar',
    skillDesc: 'Raise a flame spire and loose 5 seeking orbs. Every third cast is Cinder Tide: a wave of fire that ends in a falling fireball. Overdrive: stronger.',
    skillCooldown: 5.0,
    capeColor: PALETTE.EMBER_DARK,
    capeTrim: PALETTE.EMBER_BRIGHT,
    statBars: { power: 3, cadence: 4, heat: 5, vitality: 3 },
    fireRate: 3.8,
    damage: 12,
    projectileSpeed: 245,
    projectiles: 1,
    spread: 0.14,
    range: 1.5,
    pierce: 0,
    knockback: 115,
    heatPerShot: 8,
    color: PALETTE.EMBER,
    applyPassive: (p) => {
      p.stats.heatCoolRate *= 1.15;
      p.stats.lightRadiusMult *= 1.2;
    },
  },
  scattergun: {
    id: 'scattergun',
    heroName: 'Ash Marauder',
    heroTitle: 'Vault Breaker',
    name: 'Ash Scattergun',
    tagline: '5-Pellet Blast · Barrel & Nova Bruiser',
    desc: 'Wide close-range blast that tears through two rows and builds Heat fast for Flare Novas.',
    passiveName: "Scrapper's Grit",
    passiveDesc: '+2 Max HP (10 HP) and +40% Ember Barrel explosion radius.',
    skillName: 'Blast Keg',
    skillDesc: 'Hurl a rolling keg that detonates & chains barrels. Overdrive: twin mini-blasts.',
    skillCooldown: 5.5,
    capeColor: PALETTE.CRIMSON_DARK,
    capeTrim: PALETTE.EMBER,
    statBars: { power: 4, cadence: 3, heat: 3, vitality: 5 },
    fireRate: 1.9,
    damage: 7,
    projectileSpeed: 225,
    projectiles: 5,
    spread: 0.16,
    range: 0.58,
    pierce: 1,
    knockback: 145,
    heatPerShot: 18,
    color: PALETTE.EMBER_BRIGHT,
    applyPassive: (p) => {
      p.maxHp += 2;
      p.hp = p.maxHp;
      p.stats.barrelBlastMult = 1.4;
    },
  },
  lance: {
    id: 'lance',
    heroName: 'Solarian Knight',
    heroTitle: 'Oathsworn Lancer',
    name: 'Pyre Lance',
    tagline: 'Piercing Thrust · Overdrive Duelist',
    desc: 'A thrust that runs through a whole line of enemies and cuts down those close in front.',
    passiveName: 'Radiant Focus',
    passiveDesc: '+10% Crit chance and Overdrive activates earlier at 52% Heat.',
    skillName: 'Aegis Parry',
    skillDesc: 'Raise a radiant shield reflecting enemy bolts as crits. Overdrive: 3-way split.',
    skillCooldown: 4.5,
    capeColor: PALETTE.CYAN_DARK,
    capeTrim: PALETTE.GOLD,
    statBars: { power: 5, cadence: 2, heat: 4, vitality: 4 },
    fireRate: 1.55,
    damage: 26,
    projectileSpeed: 345,
    projectiles: 1,
    spread: 0.1,
    range: 1.55,
    pierce: 8,
    knockback: 155,
    heatPerShot: 24,
    color: PALETTE.CYAN,
    applyPassive: (p) => {
      p.stats.critChance += 0.1;
      p.stats.overdriveMin = 52;
    },
  },
};

export const WEAPON_LIST: HeroDef[] = [WEAPONS.wand, WEAPONS.scattergun, WEAPONS.lance];
