import { FORGE } from './balance';
import { Forged, FORGE_STAGES, forgeUnlockCost, getForgeMod, modsFor } from './forge';
import { forgeKeyFor, Gear, GearSlot, getItem, ITEMS } from './gear';
import { MATERIALS, Materials } from './materials';
import type { Enemy, WeaponId } from './types';

export type DamageCategory = 'boss' | 'melee' | 'projectile' | 'hazard';

export interface DamageSource {
  category: DamageCategory;
  name: string;
  /** Who landed the hit, when a monster did: Last Stand caps Warden/mini-boss hits by identity, not by name. */
  sourceEnemy?: Enemy;
}

export interface DamageEvent {
  time: number;
  category: DamageCategory;
  source: string;
  raw: number;
  hpLost: number;
  warded: number;
  armourSaved: number;
  duringBurnout: boolean;
}

export interface CombatReport {
  byCategory: Record<DamageCategory, number>;
  totalHpLost: number;
  totalWardAbsorbed: number;
  totalArmourSaved: number;
  burnouts: number;
  hitsTaken: number;
  hitsDuringBurnout: number;
  recentHits: DamageEvent[];
  fatalHit: DamageEvent | null;
}

export type CalloutTarget = 'blacksmith' | 'chest' | 'ember_altar';

export interface ForgeCallout {
  headline: string;
  detail: string;
  suggestion: {
    title: string;
    reason: string;
    target: CalloutTarget;
    actionLabel: string;
    affordable: boolean;
    cost?: Materials;
  };
}

export interface DiagnosticPlayer {
  weaponId: WeaponId;
  armour: number;
  maxHp: number;
  gear: Gear;
}

export interface DiagnosticStash {
  ownedItems: ReadonlySet<string>;
  unlockedMods: Record<string, string[]>;
  forged: Record<string, Forged>;
  materials: Materials;
  gold: number;
}

const RECENT_LIMIT = 5;

export function createCombatReport(): CombatReport {
  return {
    byCategory: { boss: 0, melee: 0, projectile: 0, hazard: 0 },
    totalHpLost: 0,
    totalWardAbsorbed: 0,
    totalArmourSaved: 0,
    burnouts: 0,
    hitsTaken: 0,
    hitsDuringBurnout: 0,
    recentHits: [],
    fatalHit: null,
  };
}

export function recordCombatHit(report: CombatReport, event: DamageEvent, fatal: boolean): void {
  report.byCategory[event.category] += event.hpLost;
  report.totalHpLost += event.hpLost;
  report.totalWardAbsorbed += event.warded;
  report.totalArmourSaved += event.armourSaved;
  if (event.hpLost > 0) report.hitsTaken += 1;
  if (event.duringBurnout && event.hpLost > 0) report.hitsDuringBurnout += 1;
  if (event.hpLost > 0 || event.warded > 0) {
    report.recentHits.push(event);
    if (report.recentHits.length > RECENT_LIMIT) report.recentHits.shift();
  }
  if (fatal) report.fatalHit = event;
}

export function recordBurnout(report: CombatReport): void {
  report.burnouts += 1;
}

function canAfford(wallet: Materials, cost: Materials | undefined): boolean {
  if (!cost) return true;
  return !MATERIALS.some(({ id }) => (wallet[id] ?? 0) < (cost[id] ?? 0));
}

function pickFirst(
  ...candidates: Array<ForgeCallout['suggestion'] | null>
): ForgeCallout['suggestion'] | null {
  return candidates.find((c): c is ForgeCallout['suggestion'] => c !== null) ?? null;
}

function suggestMod(
  player: DiagnosticPlayer,
  stash: DiagnosticStash,
  slot: GearSlot,
  modId: string,
  reason: string
): ForgeCallout['suggestion'] | null {
  const itemKey = forgeKeyFor(player.weaponId, slot, player.gear[slot]);
  if (!itemKey) return null;
  const mod = getForgeMod(modId);
  if (!mod || mod.slot !== slot) return null;
  const active = player.gear.forged?.[slot]?.[mod.stage] ?? stash.forged[itemKey]?.[mod.stage];
  if (active === modId) return null;

  const unlocked = stash.unlockedMods[itemKey]?.includes(modId) ?? false;
  if (unlocked) {
    return {
      title: `Switch ${slot} to ${mod.name}`,
      reason: `${reason} (${mod.desc})`,
      target: 'blacksmith',
      actionLabel: 'Open Ember Forge',
      affordable: true,
    };
  }
  const cost = forgeUnlockCost(slot, mod.stage);
  return {
    title: `Forge ${mod.name}`,
    reason: `${reason} (${mod.desc})`,
    target: 'blacksmith',
    actionLabel: 'Open Ember Forge',
    affordable: canAfford(stash.materials, cost),
    cost,
  };
}

function suggestItem(
  player: DiagnosticPlayer,
  stash: DiagnosticStash,
  itemId: string,
  reason: string
): ForgeCallout['suggestion'] | null {
  const item = getItem(itemId);
  if (!item) return null;
  if (item.hero && item.hero !== player.weaponId) return null;
  if (player.gear[item.slot] === itemId) return null;

  if (stash.ownedItems.has(itemId)) {
    return {
      title: `Equip ${item.name}`,
      reason: `${reason} (${item.desc})`,
      target: 'chest',
      actionLabel: 'Open Gear Chest',
      affordable: true,
    };
  }

  const cost = FORGE.craft[item.source === 'foundation' ? 'foundation' : 'boss'][item.slot];
  return {
    title: `Craft ${item.name}`,
    reason: `${reason} (${item.desc})`,
    target: 'blacksmith',
    actionLabel: 'Open Ember Forge',
    affordable: canAfford(stash.materials, cost),
    cost,
  };
}

function suggestCheapestUpgrade(player: DiagnosticPlayer, stash: DiagnosticStash): ForgeCallout['suggestion'] {
  for (const slot of ['armour', 'charm', 'weapon'] as const) {
    const itemKey = forgeKeyFor(player.weaponId, slot, player.gear[slot]);
    if (!itemKey) continue;
    for (const stage of FORGE_STAGES.slice(0, 2)) {
      const equipped = player.gear.forged?.[slot]?.[stage] ?? stash.forged[itemKey]?.[stage];
      if (equipped) continue;
      const options = modsFor(slot, stage, itemKey);
      for (const mod of options) {
        const hit = suggestMod(player, stash, slot, mod.id, `Fill your empty ${slot} ${stage} slot.`);
        if (hit) return hit;
      }
    }
  }

  for (const item of ITEMS) {
    if (item.source !== 'foundation' || (item.hero && item.hero !== player.weaponId)) continue;
    if (!player.gear[item.slot]) {
      const hit = suggestItem(player, stash, item.id, `Fill your open ${item.slot} slot with Foundation gear.`);
      if (hit) return hit;
    }
  }

  return {
    title: 'Tune Skills & Passives at the Ember Altar',
    reason: 'Adjust keyword synergies, gems, or Laws to sharpen sustain and burst.',
    target: 'ember_altar',
    actionLabel: 'Open Ember Altar',
    affordable: true,
  };
}

/**
 * Translates a run's damage telemetry into a targeted Hub build recommendation
 * calibrated against owned gear, unlocked Forge choices, and material affordability.
 */
export function buildForgeCallout(
  report: CombatReport,
  player: DiagnosticPlayer,
  stash: DiagnosticStash
): ForgeCallout {
  const { byCategory, totalHpLost: total, fatalHit } = report;

  // 1. Burnout Overload
  if (fatalHit?.duringBurnout || (report.burnouts >= 3 && report.hitsDuringBurnout >= 2)) {
    const suggestion =
      pickFirst(
        suggestMod(player, stash, 'charm', 'venting', 'Cool Heat faster so you recover before threats close in.'),
        suggestMod(player, stash, 'charm', 'tempered', 'Generate less Heat per cast to avoid unintentional Burnout.'),
        suggestMod(player, stash, 'charm', 'syn_thermocell', 'Dump 10 Heat cleanly whenever reactions trigger.'),
        suggestMod(player, stash, 'charm', 'syn_burnout_nova', 'Turn unavoidable Burnouts into a freezing Ward cushion.'),
        suggestMod(player, stash, 'weapon', 'syn_cinder_leech', 'Cool 8 Heat on Burning kills to stay in Overdrive.'),
        suggestItem(player, stash, 'cracked_hourglass', 'Shorter skill cooldowns leave less downtime around Heat spikes.')
      ) ?? {
        title: 'Tune Heat & Law at the Ember Altar',
        reason: 'Swap in cooling gems/passives or change Laws if Heat penalties are biting you.',
        target: 'ember_altar',
        actionLabel: 'Open Ember Altar',
        affordable: true,
      };

    return {
      headline: `Burnout left you exposed (${report.burnouts} overheats)`,
      detail: fatalHit?.duringBurnout
        ? `The fatal ${fatalHit.source} hit (${fatalHit.hpLost} dmg) landed while burnt out.`
        : `${report.hitsDuringBurnout} hits landed while fire rate was halved by Burnout.`,
      suggestion,
    };
  }

  // 2. Low Armour vs Melee / Boss pressure
  if (player.armour < 45 && total > 0 && (byCategory.melee + byCategory.boss) / total >= 0.45) {
    const ownedUnwornArmour = !player.gear.armour
      ? pickFirst(
          suggestItem(player, stash, 'warden_plate', 'Wearing armour lets you forge Plated (+30 Armour).'),
          suggestItem(player, stash, 'gravekeeper_coat', 'Adds +20 Max HP and opens Armour Forge slots.'),
          suggestItem(player, stash, 'cinder_mail', 'Punishes melee attackers and opens Armour Forge slots.'),
          suggestItem(player, stash, 'wayfarer_cloak', 'Adds a dash charge and opens Armour Forge slots.')
        )
      : null;

    const suggestion =
      pickFirst(
        ownedUnwornArmour?.target === 'chest' ? ownedUnwornArmour : null,
        suggestMod(player, stash, 'armour', 'plated', 'Raises flat Armour to blunt heavy physical hits.'),
        suggestMod(player, stash, 'armour', 'hale', 'Builds a larger health buffer against big swings.'),
        suggestMod(player, stash, 'armour', 'syn_burn_bulwark', 'Grants +35 Armour and halts Ward decay near burning foes.'),
        suggestItem(player, stash, 'gravekeeper_coat', 'Craft affordable Foundation armour to unlock Plated & Ward mods.'),
        suggestItem(player, stash, 'cinder_mail', 'Craft Foundation armour to unlock defensive Forge mods.')
      ) ?? suggestCheapestUpgrade(player, stash);

    return {
      headline: `Low Armour (${Math.round(player.armour)}) — heavy hits landed near full force`,
      detail: `${Math.round(((byCategory.melee + byCategory.boss) / total) * 100)}% of damage came from melee and boss strikes.`,
      suggestion,
    };
  }

  // 3. Low Ward sustain under sustained combat
  if (
    report.totalWardAbsorbed < player.maxHp * 0.35 &&
    total > 0 &&
    (byCategory.projectile + byCategory.melee) / total >= 0.45
  ) {
    const suggestion =
      pickFirst(
        suggestMod(player, stash, 'armour', 'warding', 'Amplifies every Ward barrier trigger by 35%.'),
        suggestMod(player, stash, 'armour', 'syn_dash_ward', 'Grants reliable 10 Ward on every dash cooldown.'),
        suggestMod(player, stash, 'charm', 'syn_overdrive_shield', 'Creates 16 Ward whenever you enter Overdrive.'),
        suggestMod(player, stash, 'weapon', 'syn_frost_ward', 'Turns Freezes into 10 Ward and 6 Heat cooled.'),
        suggestMod(player, stash, 'weapon', 'syn_conductor', 'Turns Shocked hits into steady 4-Ward upkeep.'),
        suggestItem(player, stash, 'cinder_mail', 'Equip/craft Armour to unlock Warding and Phase Mantle.')
      ) ?? {
        title: 'Invest in Ward Nodes at the Ember Altar',
        reason: 'Pick a Ward passive or dash-shield modifier so chip shots soak into barrier first.',
        target: 'ember_altar',
        actionLabel: 'Open Ember Altar',
        affordable: true,
      };

    return {
      headline: `Little Ward absorbed (${Math.round(report.totalWardAbsorbed)} soaked)`,
      detail: 'Adding a repeatable Ward source absorbs chip volleys and melee scrapes before HP drops.',
      suggestion,
    };
  }

  // 4. Boss burst / fatal boss strike
  if (fatalHit?.category === 'boss' || (total > 0 && byCategory.boss / total >= 0.45)) {
    const suggestion =
      pickFirst(
        suggestMod(player, stash, 'armour', 'asc_armour_bastion', '+45 Armour while Ward holds and cleanses marks when it breaks.'),
        suggestMod(player, stash, 'armour', 'plated', 'Raises mitigation against lethal boss slams and beams.'),
        suggestMod(player, stash, 'armour', 'hale', '+20 Max HP gives breathing room to survive boss telegraphs.'),
        suggestItem(player, stash, 'warden_plate', 'Negates one heavy boss blow every 25 seconds.'),
        suggestMod(player, stash, 'charm', 'syn_overdrive_shield', 'Instant 16 Ward buffer when ramping up into Overdrive.'),
        suggestItem(player, stash, 'gravekeeper_coat', 'Adds +20 Max HP and opens Armour defensive mods.')
      ) ?? suggestCheapestUpgrade(player, stash);

    return {
      headline: fatalHit?.category === 'boss' ? `Boss burst (${fatalHit.source}) ended the run` : 'Boss damage dominated the fight',
      detail: 'Higher mitigation, a wider HP/Ward buffer, or Freeze/Compression breaks will open safer punish windows.',
      suggestion,
    };
  }

  // 5. Arena hazard damage
  if (total > 0 && byCategory.hazard / total >= 0.3) {
    const suggestion =
      pickFirst(
        suggestItem(player, stash, 'wayfarer_cloak', 'An extra dash charge helps clear lava vents and spike traps cleanly.'),
        suggestMod(player, stash, 'armour', 'syn_dash_ward', 'Rewards evasive dashing through floor traps with 10 Ward.')
      ) ?? {
        title: 'Dash Through Floor Traps & Beams',
        reason: 'Dashing grants brief invulnerability frames over spikes, lava vents, and beams.',
        target: 'chest',
        actionLabel: 'Review Gear & Skills',
        affordable: true,
      };

    return {
      headline: `Arena hazards dealt ${Math.round((byCategory.hazard / total) * 100)}% of your damage`,
      detail: 'Lava vents, spikes, and chasms bypassed your positioning cleanly.',
      suggestion,
    };
  }

  // 6. General fallback
  return {
    headline: `Armour blocked ~${report.totalArmourSaved} · Ward soaked ${Math.round(report.totalWardAbsorbed)}`,
    detail: fatalHit ? `Final blow: ${fatalHit.source} (${fatalHit.hpLost} dmg).` : 'Sharpen your Forge loadout for the next attempt.',
    suggestion: suggestCheapestUpgrade(player, stash),
  };
}
