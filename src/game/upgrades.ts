import { getSkillRelic, rollEvolutionBranchChoices, rollSkillRelic } from './skills/relics';
import { MerchantItem, Player, UpgradeDef } from './types';

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'twin_volley',
    name: 'Twin Volley',
    tag: 'Multishot',
    desc: '+1 bolt per attack, each 30% weaker.',
    icon: 'twin_volley',
    maxStacks: 1,
    apply: (p) => {
      p.stats.extraProjectiles += 1;
      p.stats.damage *= 0.7;
    },
  },
  {
    id: 'ember_pierce',
    name: 'Ember Lance',
    tag: 'Piercing',
    desc: 'Bolts pierce +1 additional enemy.',
    icon: 'ember_pierce',
    maxStacks: 3,
    apply: (p) => {
      p.stats.pierce += 1;
    },
  },
  {
    id: 'bouncing_runes',
    name: 'Ricochet Rune',
    tag: 'Bounce',
    desc: 'Bolts bounce +1 time off dungeon stone.',
    icon: 'bouncing_runes',
    maxStacks: 3,
    apply: (p) => {
      p.stats.bounces += 1;
    },
  },
  {
    id: 'rapid_cast',
    name: 'Quicksilver Sigil',
    tag: 'Cadence',
    desc: '+8% cast speed.',
    icon: 'rapid_cast',
    maxStacks: 4,
    apply: (p) => {
      p.stats.fireRate *= 1.08;
    },
  },
  {
    id: 'heavy_cinder',
    name: 'Cinder Core',
    tag: 'Power',
    desc: '+10% bolt damage and stronger knockback.',
    icon: 'heavy_cinder',
    maxStacks: 4,
    apply: (p) => {
      p.stats.damage = Math.max(1, p.stats.damage * 1.1);
      p.stats.knockback *= 1.2;
    },
  },
  {
    id: 'homing_wisps',
    name: 'Soul Seeker',
    tag: 'Homing',
    desc: 'Every 3rd cast launches a homing arcane wisp (or faster).',
    icon: 'homing_wisps',
    maxStacks: 2,
    apply: (p) => {
      p.stats.homingEveryN = p.stats.homingEveryN === 0 ? 3 : 2;
    },
  },
  {
    id: 'phantom_nova',
    name: 'Phantom Nova',
    tag: 'Dash',
    desc: 'Dash unleashes an ember blast and recharges 25% faster.',
    icon: 'phantom_nova',
    maxStacks: 2,
    apply: (p) => {
      p.stats.dashNova = true;
      p.stats.dashCooldown *= 0.75;
    },
  },
  {
    id: 'vampiric_sigil',
    name: 'Blood Chalice',
    tag: 'Sustain',
    desc: 'Every 20 of your kills restores 8 HP (14 with a second).',
    icon: 'vampiric_sigil',
    maxStacks: 2,
    apply: (p) => {
      p.stats.vampiricThreshold = p.stats.vampiricThreshold === 0 ? 20 : 14;
    },
  },
  {
    id: 'swift_boots',
    name: 'Wraith Greaves',
    tag: 'Mobility',
    desc: '+15% move speed and wider gem magnet.',
    icon: 'swift_boots',
    maxStacks: 3,
    apply: (p) => {
      p.stats.moveSpeed *= 1.15;
      p.stats.magnetRadius += 28;
    },
  },
  {
    id: 'vital_vessel',
    name: 'Vital Vessel',
    tag: 'Vitality',
    desc: '+15 Max HP and 20 armour, and heal 15.',
    icon: 'vital_vessel',
    maxStacks: 4,
    apply: (p) => {
      p.maxHp += 15;
      p.armour += 20;
      p.hp = Math.min(p.maxHp, p.hp + 15);
    },
  },
  {
    id: 'chain_spark',
    name: 'Storm Conduit',
    tag: 'Arc',
    desc: 'Hits arc lightning to +1 nearby enemy for 50% damage.',
    icon: 'chain_spark',
    maxStacks: 3,
    apply: (p) => {
      p.stats.chainTargets += 1;
    },
  },
  {
    id: 'crit_focus',
    name: 'Solar Prism',
    tag: 'Critical',
    desc: '+8% crit chance for 2x damage and ember sparks.',
    icon: 'crit_focus',
    maxStacks: 3,
    apply: (p) => {
      p.stats.critChance = Math.min(0.85, p.stats.critChance + 0.08);
    },
  },
  // v2 Light / Heat / Cursed Relics
  {
    id: 'sunfire_torch',
    name: 'Sunfire Braziers',
    tag: 'Torchlight',
    desc: 'Lit torches automatically shoot ember sparks at nearby foes.',
    icon: 'sunfire_torch',
    maxStacks: 2,
    apply: (p) => {
      p.stats.torchTurret = true;
      p.stats.lightRadiusMult *= 1.12;
    },
  },
  {
    id: 'frost_vent',
    name: 'Rime Vent',
    tag: 'Release',
    desc: 'Your Release chills enemies (-50% speed for 3s) and grows 35% wider.',
    icon: 'frost_vent',
    maxStacks: 2,
    apply: (p) => {
      p.stats.flareFreeze = true;
      p.stats.flareRadius *= 1.35;
    },
  },
  {
    id: 'furnace_heart',
    name: 'Furnace Heart',
    tag: 'Heat',
    desc: 'Overdrive starts earlier (45% Heat) and Heat cools 30% faster.',
    icon: 'furnace_heart',
    maxStacks: 2,
    apply: (p) => {
      p.stats.overdriveMin = Math.max(30, p.stats.overdriveMin - 15);
      p.stats.heatCoolRate *= 1.3;
    },
  },
  {
    id: 'ember_siphon',
    name: 'Ember Siphon',
    tag: 'Torchlight',
    desc: 'Kills inside torchlight clear Burnout and often give +1 Gold.',
    icon: 'ember_siphon',
    maxStacks: 1,
    apply: (p) => {
      p.stats.emberSiphon = true;
    },
  },
  {
    id: 'ash_veil',
    name: 'Ash Veil',
    tag: 'Light & Dash',
    desc: 'Dashing auto-kindles nearby torches and +15% speed in dusk.',
    icon: 'ash_veil',
    maxStacks: 1,
    apply: (p) => {
      p.stats.ashVeil = true;
      p.stats.duskSpeedBonus += 0.15;
    },
  },
  {
    id: 'cursed_flame',
    name: 'Cursed Pyre',
    tag: 'Cursed',
    cursed: true,
    desc: '+20% all damage & enter chambers at 60% Heat, -25% torch radius.',
    icon: 'cursed_flame',
    maxStacks: 2,
    apply: (p) => {
      p.stats.cursedDamageMult *= 1.2;
      p.stats.cursedStartHeat = Math.min(80, p.stats.cursedStartHeat + 60);
      p.stats.lightRadiusMult *= 0.75;
    },
  },
];

/** The three draft families: which part of the character a relic grows. */
export type DraftFamily = 'power' | 'flow' | 'survival';

export const FAMILY_LABELS: Record<DraftFamily, string> = {
  power: 'Power',
  flow: 'Flow',
  survival: 'Survival',
};

const FLOW_IDS = new Set(['swift_boots', 'rapid_cast', 'furnace_heart', 'phantom_nova', 'ash_veil']);
const SURVIVAL_IDS = new Set(['vital_vessel', 'vampiric_sigil']);

/** Family of a draft choice: evolutions and skill relics are Power by default. */
export function upgradeFamily(u: UpgradeDef): DraftFamily {
  if (SURVIVAL_IDS.has(u.id)) return 'survival';
  if (FLOW_IDS.has(u.id)) return 'flow';
  return 'power';
}

export function getUpgradeById(id: string): UpgradeDef | undefined {
  return UPGRADES.find((u) => u.id === id) ?? getSkillRelic(id);
}

/** Of three choices, one is always about a skill the hero has on a key. */
export function rollUpgradeChoices(
  player: Player,
  count = 3,
  includeCursed = false
): UpgradeDef[] {
  const available = UPGRADES.filter(
    (u) => (player.relics[u.id] ?? 0) < u.maxStacks && (includeCursed || !u.cursed)
  );
  const pool = [...available];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const choices = pool.slice(0, count);
  if (count === 3) {
    const evoChoices = rollEvolutionBranchChoices(player);
    if (evoChoices.length >= 2) {
      return [evoChoices[0], evoChoices[1], ...choices].slice(0, 3);
    }
    const skillRelic = rollSkillRelic(player);
    if (skillRelic) choices.splice(Math.floor(Math.random() * count), choices.length < count ? 0 : 1, skillRelic);
  }
  return choices;
}

export function rollMerchantInventory(player: Player, floor: number): MerchantItem[] {
  const relics = rollUpgradeChoices(player, 2, true);
  const items: MerchantItem[] = [];

  relics.forEach((rel, idx) => {
    items.push({
      id: `merch_relic_${idx}_${rel.id}`,
      kind: 'relic',
      name: rel.name,
      desc: rel.desc,
      cost: (rel.cursed ? 14 : 18) + (floor - 1) * 4,
      icon: rel.icon,
      upgradeId: rel.id,
      sold: false,
    });
  });

  items.push({
    id: 'merch_heal',
    kind: 'heal',
    name: 'Crimson Draught',
    desc: 'Restore 35 HP immediately.',
    cost: 10 + (floor - 1) * 2,
    icon: 'vampiric_sigil',
    sold: false,
  });

  items.push({
    id: 'merch_max_hp',
    kind: 'max_hp',
    name: 'Iron Chalice',
    desc: '+15 Max HP, heal 15 HP, and +1 Relic Reroll.',
    cost: 22 + (floor - 1) * 4,
    icon: 'vital_vessel',
    sold: false,
  });

  return items;
}
