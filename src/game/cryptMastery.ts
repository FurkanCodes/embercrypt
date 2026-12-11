import { CRYPT_MASTERY, TRAIT_RULES } from './balance';
import type { Materials } from './materials';
import type { MissionKind } from './missions';
import type { Enemy, WeaponId } from './types';

export type GateModifierId =
  | 'volatile_dead'
  | 'overheated_crypt'
  | 'relentless_horde'
  | 'ironclad_elites'
  | 'frenzied_bosses'
  | 'glass_covenant';

export interface GateModifierDef {
  id: GateModifierId;
  name: string;
  short: string;
  desc: string;
  rewardBonus: number;
}

export const GATE_MODIFIERS: readonly GateModifierDef[] = [
  {
    id: 'volatile_dead',
    name: 'Volatile Dead',
    short: 'Explosive Corpses',
    desc: 'Slain non-boss enemies detonate after 0.45s for 10 damage. Dash through the blast.',
    rewardBonus: CRYPT_MASTERY.modifiers.volatile_dead.rewardBonus,
  },
  {
    id: 'overheated_crypt',
    name: 'Overheated Crypt',
    short: 'Faster Overdrive',
    desc: '+35% Heat buildup, Overdrive begins 10 Heat earlier, +20% Overdrive damage.',
    rewardBonus: CRYPT_MASTERY.modifiers.overheated_crypt.rewardBonus,
  },
  {
    id: 'relentless_horde',
    name: 'Relentless Horde',
    short: 'Swifter Foes',
    desc: 'Monsters move 18% faster and deal +20% damage.',
    rewardBonus: CRYPT_MASTERY.modifiers.relentless_horde.rewardBonus,
  },
  {
    id: 'ironclad_elites',
    name: 'Ironclad Elites',
    short: 'Armoured Vanguard',
    desc: 'Every pack Elite & Champion spawns with a trait and +30% HP.',
    rewardBonus: CRYPT_MASTERY.modifiers.ironclad_elites.rewardBonus,
  },
  {
    id: 'frenzied_bosses',
    name: 'Frenzied Bosses',
    short: 'Deadlier Wardens',
    desc: 'Bosses gain +25% HP, +25% Break bar, and 15% faster Assault windups.',
    rewardBonus: CRYPT_MASTERY.modifiers.frenzied_bosses.rewardBonus,
  },
  {
    id: 'glass_covenant',
    name: 'Glass Covenant',
    short: '-25% HP / +25% Dmg',
    desc: 'Heroes have -25% Max HP, +25% outgoing damage, and +1 starting Relic reroll.',
    rewardBonus: CRYPT_MASTERY.modifiers.glass_covenant.rewardBonus,
  },
];

const MOD_BY_ID = new Map(GATE_MODIFIERS.map((m) => [m.id, m]));

export function readModifiers(raw: unknown): GateModifierId[] {
  if (!Array.isArray(raw)) return [];
  const out: GateModifierId[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string' && MOD_BY_ID.has(entry as GateModifierId) && !out.includes(entry as GateModifierId)) {
      out.push(entry as GateModifierId);
    }
  }
  return out;
}

export function gateRewardMult(modifiers: readonly GateModifierId[] | undefined): number {
  if (!modifiers || modifiers.length === 0) return 1;
  let bonus = 0;
  for (const id of modifiers) {
    const def = MOD_BY_ID.get(id);
    if (def) bonus += def.rewardBonus;
  }
  return Math.round((1 + bonus) * 100) / 100;
}

/** Applies active Crypt Mastery Gate Modifiers (`ironclad_elites`, `relentless_horde`, `frenzied_bosses`) to a spawned enemy. */
export function applyGateModifiersToEnemy(e: Enemy, modifiers: readonly GateModifierId[]): void {
  if (modifiers.length === 0) return;
  if (e.kind === 'boss') {
    if (modifiers.includes('frenzied_bosses')) {
      e.hp = e.maxHp = Math.max(1, Math.round(e.maxHp * CRYPT_MASTERY.modifiers.frenzied_bosses.bossHpMult));
    }
    return;
  }
  if (modifiers.includes('relentless_horde')) {
    const rh = CRYPT_MASTERY.modifiers.relentless_horde;
    e.speed *= rh.speedMult;
    e.damage = Math.max(1, Math.round(e.damage * rh.damageMult));
  }
  if (modifiers.includes('ironclad_elites') && (e.elite || e.champion)) {
    const ie = CRYPT_MASTERY.modifiers.ironclad_elites;
    if (!e.trait) {
      e.trait = 'armoured';
    }
    e.hp = e.maxHp = Math.max(1, Math.round(e.maxHp * ie.eliteHpMult));
    if (e.trait === 'warded' && !e.barrier) {
      e.barrier = Math.round(e.maxHp * TRAIT_RULES.warded.share);
    }
  }
}

export type CosmeticId =
  | 'ember_crown'
  | 'storm_veil'
  | 'frost_halo'
  | 'abyss_flame'
  | 'solar_seraph'
  | 'prism_sigil';

export interface CosmeticDef {
  id: CosmeticId;
  name: string;
  desc: string;
  color: string;
  secondaryColor: string;
  radius: number;
  speed: number;
  dualRing?: boolean;
}

export const COSMETICS: readonly CosmeticDef[] = [
  {
    id: 'ember_crown',
    name: 'Ember Crown',
    desc: 'Spinning cindergold ring worn by ascendant Starter Weapon masters.',
    color: '#ffd166',
    secondaryColor: '#ff7b29',
    radius: 20,
    speed: 1.4,
  },
  {
    id: 'storm_veil',
    name: 'Storm Veil',
    desc: 'Crackling cyan tempest sigil earned in Extinction Overtime.',
    color: '#4deeea',
    secondaryColor: '#8be9fd',
    radius: 23,
    speed: -2.2,
  },
  {
    id: 'frost_halo',
    name: 'Frost Halo',
    desc: 'Calm glacial ring awarded for flawless Boss Hunt execution.',
    color: '#8ce9ff',
    secondaryColor: '#e2f8ff',
    radius: 21,
    speed: 0.9,
  },
  {
    id: 'abyss_flame',
    name: 'Abyssal Flame',
    desc: 'Twin violet-crimson abyssal rings claimed at Floor 5 of The Descent.',
    color: '#b98cff',
    secondaryColor: '#e0455e',
    radius: 24,
    speed: -1.6,
    dualRing: true,
  },
  {
    id: 'solar_seraph',
    name: 'Solar Seraph',
    desc: 'Twin radiant sunfire halos forged under 3+ stacked Gate Modifiers.',
    color: '#ffe082',
    secondaryColor: '#ff9d4d',
    radius: 26,
    speed: 1.9,
    dualRing: true,
  },
  {
    id: 'prism_sigil',
    name: 'Prismatic Sigil',
    desc: 'Elemental tri-color Mastery aura earned by conquering all three modes.',
    color: '#ff7b29',
    secondaryColor: '#4deeea',
    radius: 25,
    speed: 2.3,
    dualRing: true,
  },
];

const COSMETIC_BY_ID = new Map(COSMETICS.map((c) => [c.id, c]));

export function readCosmetic(raw: unknown): CosmeticId | undefined {
  return typeof raw === 'string' && COSMETIC_BY_ID.has(raw as CosmeticId) ? (raw as CosmeticId) : undefined;
}

export function getCosmetic(id: string | undefined): CosmeticDef | undefined {
  return id ? COSMETIC_BY_ID.get(id as CosmeticId) : undefined;
}

export type TrialId =
  | 'trial_starter_ascendant'
  | 'trial_last_stand_extinction'
  | 'trial_boss_hunt_unbroken'
  | 'trial_descent_abyss'
  | 'trial_modifier_gauntlet'
  | 'trial_glass_victor'
  | 'trial_all_modes'
  | 'trial_three_heroes';

export interface TrialDef {
  id: TrialId;
  name: string;
  desc: string;
  cosmetic?: CosmeticId;
  materials?: Materials;
  rewardLabel: string;
}

export const TRIALS: readonly TrialDef[] = [
  {
    id: 'trial_starter_ascendant',
    name: 'Humble Mastery',
    desc: 'Win any mission wielding a Starter Weapon with an active Forge Ascension.',
    cosmetic: 'ember_crown',
    rewardLabel: 'Aura: Ember Crown',
  },
  {
    id: 'trial_last_stand_extinction',
    name: 'Dawnbreaker',
    desc: 'Survive past 12:00 in Last Stand and slay 2+ Overtime Champions.',
    cosmetic: 'storm_veil',
    rewardLabel: 'Aura: Storm Veil',
  },
  {
    id: 'trial_boss_hunt_unbroken',
    name: 'Flawless Execution',
    desc: 'Win Boss Hunt with at least 1 Gate Modifier active and ≤3 hits taken.',
    cosmetic: 'frost_halo',
    rewardLabel: 'Aura: Frost Halo',
  },
  {
    id: 'trial_descent_abyss',
    name: 'Abyss Walker',
    desc: 'Clear Floor 5 (The Abyss) in The Descent.',
    cosmetic: 'abyss_flame',
    rewardLabel: 'Aura: Abyssal Flame',
  },
  {
    id: 'trial_modifier_gauntlet',
    name: 'Crucible of Ash',
    desc: 'Win any mission with 3 or more Gate Modifiers active simultaneously.',
    cosmetic: 'solar_seraph',
    rewardLabel: 'Aura: Solar Seraph',
  },
  {
    id: 'trial_glass_victor',
    name: "Razor's Edge",
    desc: 'Win any mission under the Glass Covenant Gate Modifier.',
    materials: CRYPT_MASTERY.trialCaches.glassVictor,
    rewardLabel: 'Triumph Cache (40 Dust · 15 Iron · 4 Soul · 2 Sigils)',
  },
  {
    id: 'trial_all_modes',
    name: 'Master of the Crypt',
    desc: 'Earn at least 1 victory in Last Stand, Boss Hunt, and The Descent.',
    cosmetic: 'prism_sigil',
    rewardLabel: 'Aura: Prismatic Sigil',
  },
  {
    id: 'trial_three_heroes',
    name: 'Threefold Oath',
    desc: 'Earn a victory with all 3 heroes (Pyre Mage, Ash Marauder, Solarian Knight).',
    materials: CRYPT_MASTERY.trialCaches.threeHeroes,
    rewardLabel: 'Grand Cache (50 Dust · 20 Iron · 5 Soul · 2 Hearts · 2 Sigils)',
  },
];

export interface TrialContext {
  kind: MissionKind;
  won: boolean;
  hero: WeaponId;
  usingStarterWeapon: boolean;
  hasAscension: boolean;
  modifiers: readonly GateModifierId[];
  runTime: number;
  /** Last Stand: the Warden is dead (reaching 12:00 alone never counts). */
  wardenDead?: boolean;
  overtimeKills: number;
  hitsTaken: number;
  descentFloorCleared: number;
  modeWins: Partial<Record<MissionKind, number>>;
  winsByWeapon: Partial<Record<WeaponId, number>>;
}

/** Evaluates which Horizontal Mastery Trials just qualified on mission settlement (excluding already done trials). */
export function evaluateTrials(ctx: TrialContext, alreadyDone: readonly string[]): TrialDef[] {
  if (!ctx.won) return [];
  const done = new Set(alreadyDone);
  const earned: TrialDef[] = [];
  const allModesWon =
    (ctx.modeWins.survive ?? 0) > 0 &&
    (ctx.modeWins.hunt ?? 0) > 0 &&
    (ctx.modeWins.descent ?? 0) > 0;
  const allHeroesWon =
    ((ctx.winsByWeapon.wand ?? 0) > 0 || ctx.hero === 'wand') &&
    ((ctx.winsByWeapon.scattergun ?? 0) > 0 || ctx.hero === 'scattergun') &&
    ((ctx.winsByWeapon.lance ?? 0) > 0 || ctx.hero === 'lance');

  for (const trial of TRIALS) {
    if (done.has(trial.id)) continue;
    let passed = false;
    switch (trial.id) {
      case 'trial_starter_ascendant':
        passed = ctx.usingStarterWeapon && ctx.hasAscension;
        break;
      case 'trial_last_stand_extinction':
        passed = ctx.kind === 'survive' && Boolean(ctx.wardenDead) && ctx.overtimeKills >= 2;
        break;
      case 'trial_boss_hunt_unbroken':
        passed = ctx.kind === 'hunt' && ctx.modifiers.length >= 1 && ctx.hitsTaken <= 3;
        break;
      case 'trial_descent_abyss':
        passed = ctx.kind === 'descent' && ctx.descentFloorCleared >= 5;
        break;
      case 'trial_modifier_gauntlet':
        passed = ctx.modifiers.length >= 3;
        break;
      case 'trial_glass_victor':
        passed = ctx.modifiers.includes('glass_covenant');
        break;
      case 'trial_all_modes':
        passed = allModesWon;
        break;
      case 'trial_three_heroes':
        passed = allHeroesWon;
        break;
    }
    if (passed) earned.push(trial);
  }
  return earned;
}
