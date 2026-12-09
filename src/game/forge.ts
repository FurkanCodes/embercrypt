import { FORGE } from './balance';
import type { GearSlot } from './gear';
import type { Materials } from './materials';
import type { Player } from './types';

export type ForgeStage = 'foundation' | 'synergy' | 'ascension';
export const FORGE_STAGES: ForgeStage[] = ['foundation', 'synergy', 'ascension'];

export const FORGE_STAGE_INFO: Record<ForgeStage, { label: string; sub: string }> = {
  foundation: { label: 'Stage I · Foundation', sub: 'Core stat & keyword focus' },
  synergy: { label: 'Stage II · Synergy', sub: 'Keyword & Heat triggers' },
  ascension: { label: 'Stage III · Ascension', sub: 'Playstyle transformation' },
};

/**
 * Horizontal 3-stage Ember Forge: unlock any modifier once with materials, then
 * switch freely between unlocked modifiers at the Hub. One active mod per stage.
 */
export interface ForgeMod {
  /** Saved on players' computers, so never rename one. */
  id: string;
  stage: ForgeStage;
  slot: GearSlot;
  /** For bespoke weapon Ascensions, the item id (or 'starter' for hero starter weapons). */
  itemId?: string;
  name: string;
  desc: string;
  /** Numeric parameter read by keyword/combat hooks. */
  amount?: number;
  apply?: (p: Player) => void;
}

/** Selected modifier ids for each stage on one item. */
export interface Forged {
  foundation?: string;
  synergy?: string;
  ascension?: string;
}

export const FORGE_SLOTS: GearSlot[] = ['weapon', 'armour', 'charm'];

export const FORGE_MODS: ForgeMod[] = [
  // =========================================================================
  // STAGE I — FOUNDATION (legacy ids preserved for seamless v10 migration)
  // =========================================================================
  { id: 'kindled', stage: 'foundation', slot: 'weapon', name: 'Kindled', amount: 0.3, desc: 'Your Burns deal 30% more damage.' },
  { id: 'rimed', stage: 'foundation', slot: 'weapon', name: 'Rimed', amount: 0.3, desc: 'Your Ice skills Freeze 30% sooner.' },
  {
    id: 'charged',
    stage: 'foundation',
    slot: 'weapon',
    name: 'Charged',
    amount: 0.2,
    desc: '+20% damage to Shocked enemies and +10% attack speed.',
    apply: (p) => {
      p.stats.fireRate *= 1.1;
    },
  },
  {
    id: 'weighted',
    stage: 'foundation',
    slot: 'weapon',
    name: 'Weighted',
    amount: 0.2,
    desc: '+20% damage to Pulled enemies and +20% knockback.',
    apply: (p) => {
      p.stats.knockback *= 1.2;
    },
  },

  {
    id: 'plated',
    stage: 'foundation',
    slot: 'armour',
    name: 'Plated',
    amount: 30,
    desc: '+30 Armour.',
    apply: (p) => {
      p.armour += 30;
    },
  },
  {
    id: 'hale',
    stage: 'foundation',
    slot: 'armour',
    name: 'Hale',
    amount: 20,
    desc: '+20 Max HP.',
    apply: (p) => {
      p.maxHp += 20;
      p.hp = p.maxHp;
    },
  },
  { id: 'warding', stage: 'foundation', slot: 'armour', name: 'Warding', amount: 0.35, desc: 'Ward you gain is 35% larger.' },

  {
    id: 'venting',
    stage: 'foundation',
    slot: 'charm',
    name: 'Venting',
    amount: 0.3,
    desc: 'Heat cools 30% faster.',
    apply: (p) => {
      p.stats.heatCoolRate *= 1.3;
    },
  },
  {
    id: 'tempered',
    stage: 'foundation',
    slot: 'charm',
    name: 'Tempered',
    amount: 0.15,
    desc: 'Gain 15% less Heat.',
    apply: (p) => {
      p.stats.heatGainMult *= 0.85;
    },
  },
  {
    id: 'eager',
    stage: 'foundation',
    slot: 'charm',
    name: 'Eager',
    amount: 10,
    desc: 'Overdrive starts 10 Heat sooner.',
    apply: (p) => {
      p.stats.overdriveMin -= 10;
    },
  },

  // =========================================================================
  // STAGE II — SYNERGY (keyword & Heat interaction triggers)
  // =========================================================================
  {
    id: 'syn_conductor',
    stage: 'synergy',
    slot: 'weapon',
    name: 'Conductor',
    amount: 4,
    desc: 'Hitting a Shocked enemy grants 4 Ward (0.4s cooldown).',
  },
  {
    id: 'syn_cinder_leech',
    stage: 'synergy',
    slot: 'weapon',
    name: 'Cinder Leech',
    amount: 8,
    desc: 'Killing a Burning enemy cools 8 Heat and grants 3 Ward.',
  },
  {
    id: 'syn_frost_ward',
    stage: 'synergy',
    slot: 'weapon',
    name: 'Glacial Ward',
    amount: 10,
    desc: 'Freezing an enemy grants 10 Ward and cools 6 Heat.',
  },
  {
    id: 'syn_gravity_surge',
    stage: 'synergy',
    slot: 'weapon',
    name: 'Gravity Surge',
    amount: 18,
    desc: 'Pulling or Crushing an enemy arcs lightning to a nearby foe, Shocking it.',
  },

  {
    id: 'syn_dash_ward',
    stage: 'synergy',
    slot: 'armour',
    name: 'Phase Mantle',
    amount: 10,
    desc: 'Dashing grants 10 Ward and chills enemies within 52 units.',
  },
  {
    id: 'syn_ward_retaliate',
    stage: 'synergy',
    slot: 'armour',
    name: 'Storm Ward',
    amount: 18,
    desc: 'When Ward absorbs a hit, arc lightning to 2 nearby attackers and Shock them.',
  },
  {
    id: 'syn_burn_bulwark',
    stage: 'synergy',
    slot: 'armour',
    name: 'Ashen Bulwark',
    amount: 35,
    desc: 'While a Burning enemy is near you, gain +35 Armour and Ward stops fading.',
  },

  {
    id: 'syn_thermocell',
    stage: 'synergy',
    slot: 'charm',
    name: 'Thermocell',
    amount: 10,
    desc: 'Elemental reactions and Shocked kills cool 10 Heat.',
  },
  {
    id: 'syn_overdrive_shield',
    stage: 'synergy',
    slot: 'charm',
    name: 'Overdrive Aegis',
    amount: 16,
    desc: 'Entering Overdrive grants 16 Ward and trims active skill cooldowns by 15%.',
  },
  {
    id: 'syn_burnout_nova',
    stage: 'synergy',
    slot: 'charm',
    name: 'Frostvent',
    amount: 14,
    desc: 'Burnout emits a freezing pulse around you and grants 14 Ward.',
  },

  // =========================================================================
  // STAGE III — BRANCHING ASCENSION (shared Armour/Charm + 30 Weapon Ascensions)
  // =========================================================================
  // Shared Armour Ascensions (3)
  {
    id: 'asc_armour_bastion',
    stage: 'ascension',
    slot: 'armour',
    name: 'Iron Bastion',
    amount: 45,
    desc: 'While you hold Ward, take hits as if you had +45 Armour and shove melee attackers back.',
  },
  {
    id: 'asc_armour_vanguard',
    stage: 'ascension',
    slot: 'armour',
    name: 'Vanguard Wake',
    amount: 56,
    desc: 'Dashing pulls enemies along your path inward and ignites them with Burn.',
  },
  {
    id: 'asc_armour_aegis_pact',
    stage: 'ascension',
    slot: 'armour',
    name: 'Aegis Pact',
    amount: 0.5,
    desc: 'Half of any Ward you gain also shields nearby allies (solo: +25% Ward and +1.5s hold).',
  },

  // Shared Charm Ascensions (3)
  {
    id: 'asc_charm_catalyst',
    stage: 'ascension',
    slot: 'charm',
    name: 'Singularity Core',
    amount: 65,
    desc: 'Elemental reactions pull enemies within 65 units inward and grant 6 Ward.',
  },
  {
    id: 'asc_charm_overclock',
    stage: 'ascension',
    slot: 'charm',
    name: 'Overclocked Sigil',
    amount: 0.2,
    desc: 'Empowered skills refund 20% cooldown and fire a lightning arc at the nearest foe.',
  },
  {
    id: 'asc_charm_equilibrium',
    stage: 'ascension',
    slot: 'charm',
    name: 'Thermal Equilibrium',
    amount: 3,
    desc: 'Between 35 and 75 Heat, regenerate 3 Ward/s and attack 18% faster.',
  },

  // Starter Weapon Ascensions (3 — available on starter_wand, starter_scattergun, starter_lance)
  {
    id: 'asc_starter_split',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'starter',
    name: 'Wild Volley',
    desc: '+2 angled shots per volley (wider sweeps for Lance), and critical hits ignite Burn.',
    apply: (p) => {
      p.stats.extraProjectiles += 2;
      p.stats.weaponSpread = Math.max(p.stats.weaponSpread, 0.2);
    },
  },
  {
    id: 'asc_starter_focus',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'starter',
    name: 'Conduit Lance',
    desc: 'Every 3rd volley fires a piercing Shock bolt that pulls enemies slightly on hit.',
  },
  {
    id: 'asc_starter_wardweave',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'starter',
    name: 'Wardweaver',
    desc: 'Every 4th volley weaves a protective spark granting 5 Ward to you and nearby allies.',
  },

  // Smouldering Orb (3)
  {
    id: 'asc_orb_inferno_wake',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'smoulder_orb',
    name: 'Inferno Wake',
    desc: 'Your drifting orb ignites everyone in its aura with Burn and leaves scorching bursts.',
  },
  {
    id: 'asc_orb_collapse',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'smoulder_orb',
    name: 'Collapsing Star',
    desc: 'Your drifting orb pulls nearby foes inward each pulse and ends in a 52-unit blast.',
  },
  {
    id: 'asc_orb_hearth',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'smoulder_orb',
    name: 'Sanctuary Hearth',
    desc: 'Standing near your drifting orb grants you and allies 4 Ward/s and cools Heat faster.',
  },

  // Stormcaller (3)
  {
    id: 'asc_storm_living',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'stormcaller',
    name: 'Living Storm',
    desc: 'Lightning chains to +2 additional enemies at longer reach and Shocks every target.',
  },
  {
    id: 'asc_storm_thunder_king',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'stormcaller',
    name: 'Thunder King',
    desc: 'Unused lightning chains rebound into the primary target as concentrated Shock strikes.',
  },
  {
    id: 'asc_storm_sanctuary',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'stormcaller',
    name: 'Storm Sanctuary',
    desc: 'Chain lightning volleys grant 4 Ward to you and nearby allies within 130 units.',
  },

  // Moth Lantern (3)
  {
    id: 'asc_moth_swarm',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'moth_lantern',
    name: 'Rime Swarm',
    desc: '+2 homing moths per volley, +1 pierce, and moths chill every enemy they touch.',
    apply: (p) => {
      p.stats.extraProjectiles += 2;
      p.stats.pierce += 1;
    },
  },
  {
    id: 'asc_moth_stalker',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'moth_lantern',
    name: 'Ember Stalkers',
    desc: 'Moths ignite elites and bosses with Burn and erupt in a small blast on impact.',
  },
  {
    id: 'asc_moth_lantern_guard',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'moth_lantern',
    name: 'Lantern Guard',
    desc: 'Each moth hit cools 2 Heat and restores 2 Ward (0.25s cooldown).',
  },

  // Rattlebones (3)
  {
    id: 'asc_rattle_pinball',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'rattlebones',
    name: 'Ricochet Storm',
    desc: 'Bone slugs gain +3 ricochets, accelerate on each bounce, and apply Shock.',
  },
  {
    id: 'asc_rattle_rebound',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'rattlebones',
    name: 'Skullcrusher',
    desc: 'When no other foe is nearby, unused ricochets rebound back into the same target.',
  },
  {
    id: 'asc_rattle_bone_ward',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'rattlebones',
    name: 'Bone Ward',
    desc: 'Each slug ricochet grants 2 Ward and shaves 0.15s off your dash cooldown.',
  },

  // Keg Mortar (3)
  {
    id: 'asc_mortar_cluster',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'keg_mortar',
    name: 'Cluster Shells',
    desc: 'Mortar blasts scatter 3 secondary mini-shells around the crater that ignite foes.',
  },
  {
    id: 'asc_mortar_breach',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'keg_mortar',
    name: 'Breach Crater',
    desc: 'Mortar blasts pull enemies inward and build heavy Compression on elites and bosses.',
  },
  {
    id: 'asc_mortar_smoke',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'keg_mortar',
    name: 'Blast Screen',
    desc: 'Firing near your own mortar blast grants 12 Ward and +20% move speed for 2s.',
  },

  // Dragon's Breath (3)
  {
    id: 'asc_dragon_wildfire',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'dragon_breath',
    name: 'Wildfire Jet',
    desc: 'Wider flame cone with +2 pierce that ignites every enemy touched with Burn.',
    apply: (p) => {
      p.stats.pierce += 2;
      p.stats.weaponSpread += 0.12;
    },
  },
  {
    id: 'asc_dragon_meltdown',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'dragon_breath',
    name: 'Thermal Detonation',
    desc: 'Every 6th flame hit on a Burning enemy detonates its Burn in a 34-unit blast.',
  },
  {
    id: 'asc_dragon_backdraft',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'dragon_breath',
    name: 'Backdraft Shield',
    desc: 'Doubles flame knockback; firing in Overdrive grants 2 Ward per burst.',
    apply: (p) => {
      p.stats.knockback *= 2;
    },
  },

  // Sunspear (3)
  {
    id: 'asc_spear_orbit',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'sunspear',
    name: 'Solar Turnaround',
    desc: 'Spear bursts in a 46-unit nova at turnaround and pulls enemies along its return.',
  },
  {
    id: 'asc_spear_impale',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'sunspear',
    name: 'Lightning Catch',
    desc: 'Catching a returning spear charges your next throw to Shock and blast on first hit.',
  },
  {
    id: 'asc_spear_beacon',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'sunspear',
    name: 'Sunlit Beacon',
    desc: 'Catching a returning spear grants 8 Ward to you and nearby allies and cools 10 Heat.',
  },

  // Halo Glaive (3)
  {
    id: 'asc_glaive_whirl',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'halo_glaive',
    name: 'Vortex Edge',
    desc: 'Spin reaches 22 units wider and pulls outer enemies inward into the blade.',
  },
  {
    id: 'asc_glaive_execution',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'halo_glaive',
    name: 'Duelist Spin',
    desc: 'When a spin hits only 1–2 enemies, it strikes a second time and applies Shock.',
  },
  {
    id: 'asc_glaive_bulwark',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'halo_glaive',
    name: 'Blade Bulwark',
    desc: 'Spinning shatters enemy shots inside its arc and grants 2 Ward per enemy clipped.',
  },

  // Earthsplitter (3)
  {
    id: 'asc_earth_fissure',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'earthsplitter',
    name: 'Magma Fissure',
    desc: 'Tears open fiery tremor bursts along the thrust that ignite enemies with Burn.',
  },
  {
    id: 'asc_earth_faultline',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'earthsplitter',
    name: 'Faultline Crush',
    desc: 'The far blast pulls enemies into the faultline and builds heavy Compression.',
  },
  {
    id: 'asc_earth_fortress',
    stage: 'ascension',
    slot: 'weapon',
    itemId: 'earthsplitter',
    name: 'Stone Bastion',
    desc: 'The far blast grants 10 Ward and trims your dash cooldown by 0.4s.',
  },
];

const BY_ID = new Map(FORGE_MODS.map((m) => [m.id, m]));

export function getForgeMod(id: string | undefined): ForgeMod | undefined {
  return id === undefined ? undefined : BY_ID.get(id);
}

/** Matches a modifier to `(slot, stage, itemKey)`. Starter keys match `itemId === 'starter'`. */
export function modFits(mod: ForgeMod | undefined, slot: GearSlot, stage: ForgeStage, itemKey?: string): mod is ForgeMod {
  if (!mod || mod.slot !== slot || mod.stage !== stage) return false;
  if (!mod.itemId) return true;
  if (mod.itemId === 'starter') return Boolean(itemKey?.startsWith('starter_'));
  return mod.itemId === itemKey;
}

export function modsFor(slot: GearSlot, stage: ForgeStage, itemKey?: string): ForgeMod[] {
  return FORGE_MODS.filter((mod) => modFits(mod, slot, stage, itemKey));
}

export function forgeUnlockCost(slot: GearSlot, stage: ForgeStage): Materials {
  return FORGE.unlock[stage][slot];
}

export function readForged(value: unknown, slot: GearSlot, itemKey?: string): Forged | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Record<string, unknown>;
  const out: Forged = {};
  for (const stage of FORGE_STAGES) {
    const id = raw[stage];
    const mod = typeof id === 'string' ? getForgeMod(id) : undefined;
    if (modFits(mod, slot, stage, itemKey)) out[stage] = mod.id;
  }
  return out.foundation || out.synergy || out.ascension ? out : undefined;
}

/** True if the hero currently has `modId` equipped on any slot. */
export function hasForge(p: Pick<Player, 'gear'>, modId: string): boolean {
  const mod = getForgeMod(modId);
  if (!mod) return false;
  return p.gear.forged?.[mod.slot]?.[mod.stage] === modId;
}

/** Returns the numeric `amount` of `modId` if equipped on the hero, else 0. */
export function forgedAmount(p: Pick<Player, 'gear'>, modId: string): number {
  const mod = getForgeMod(modId);
  if (!mod || p.gear.forged?.[mod.slot]?.[mod.stage] !== modId) return 0;
  return mod.amount ?? 1;
}

/** Applies all static start-of-run Forge modifiers across weapon, armour, and charm. */
export function applyForged(p: Player): void {
  for (const slot of FORGE_SLOTS) {
    const worn = p.gear.forged?.[slot];
    if (!worn) continue;
    for (const stage of FORGE_STAGES) {
      getForgeMod(worn[stage])?.apply?.(p);
    }
  }
}

/** Human-readable summary of active Forge mods on an item. */
export function forgedSummary(forged: Forged | undefined): string {
  if (!forged) return '';
  return FORGE_STAGES.map((stage) => getForgeMod(forged[stage])?.name)
    .filter((n): n is string => Boolean(n))
    .join(' · ');
}
