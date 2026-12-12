import { getSkillRelic, rollEvolutionBranchChoices, rollSkillRelic } from './skills/relics';
import { getSkill, skillsFor } from './skills';
import { RUN_EVOLUTIONS, RUN_EVOLUTION_RANK } from './balance';
import { lsRelicOpen, lsSkillOpen } from './goals';
import { MerchantItem, Player, UpgradeDef } from './types';

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'twin_volley',
    name: 'Twin Volley',
    tag: 'Multishot',
    desc: '+1 bolt per attack, each weaker.',
    icon: 'twin_volley',
    maxStacks: 1,
    apply: (p) => {
      // Survive ranks 2-3 (unreachable in other modes' one-stack cap): another bolt, then harder bolts.
      const stacks = p.relics['twin_volley'] ?? 0;
      if (stacks < 2) p.stats.extraProjectiles += 1;
      if (stacks === 0) p.stats.damage *= 0.7;
      else if (stacks === 2) p.stats.damage *= 1.15;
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
    desc: 'Cast bolts faster.',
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
    desc: 'Bolts hit harder, knock enemies back.',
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
      // Rank 3 (Last Stand only): every cast launches a wisp.
      const stacks = p.relics['homing_wisps'] ?? 0;
      p.stats.homingEveryN = stacks === 0 ? 3 : stacks === 1 ? 2 : 1;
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
      const stacks = p.relics['vampiric_sigil'] ?? 0;
      p.stats.vampiricThreshold = stacks === 0 ? 20 : stacks === 1 ? 14 : 10;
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
    desc: 'Crits hit much harder and spark with embers.',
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
      // Survive: +35% then +15% twice (x1.35 cubed would stretch a full Release past the screen).
      const stacks = p.relics['frost_vent'] ?? 0;
      p.stats.flareRadius *= p.lawIgnored ? [1.35, 1.15, 1.15][Math.min(stacks, 2)] : 1.35;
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
      // Survive: every rank lowers Overdrive by 10 (60>50>40>30) and cooling is a penalty there, so none.
      if (p.lawIgnored) {
        p.stats.overdriveMin = Math.max(30, p.stats.overdriveMin - 10);
        return;
      }
      p.stats.overdriveMin = Math.max(30, p.stats.overdriveMin - 15);
      p.stats.heatCoolRate *= 1.3;
    },
  },
  {
    id: 'ember_siphon',
    name: 'Ember Siphon',
    tag: 'Torchlight',
    desc: 'Kills in torchlight often give +1 Gold.',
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

/** Last Stand run-build pools (Round 10). Mage gets the designed eight; other heroes their filtered lists. */
export const RUN_SKILL_POOL_MAGE = ['fireball', 'pyre_pillar', 'cinder_well', 'cinder_aura', 'rime_aura', 'zeal_aura', 'war_cry', 'ash_skin'];
const RUN_SKILL_EXCLUDED = new Set(['flare_nova', 'emberstep', 'blood_pact']);
export const RUN_RELIC_POOL = [
  'rapid_cast',
  'heavy_cinder',
  'homing_wisps',
  'chain_spark',
  'crit_focus',
  'frost_vent',
  'furnace_heart',
  'swift_boots',
  'vital_vessel',
  'vampiric_sigil',
  'ember_pierce',
  'twin_volley',
];
const RUN_SHORT_DESCS: Record<string, string> = {
  fireball: 'A slow fireball that explodes on impact.',
  pyre_pillar: 'A flame spire launches seeking orbs.',
  cinder_well: 'Pulls enemies together where you aim.',
  cinder_aura: 'Burns enemies near you.',
  rime_aura: 'Slows and chills nearby enemies.',
  zeal_aura: 'You and nearby friends attack faster.',
  war_cry: 'Throws enemies back; empowers next attack.',
  ash_skin: 'Ash crust blocks the next two hits.',
};

/** Last Stand skill pick (`skill:<id>`): equips into the next empty slot (auras switch on), repeats raise rank. */
export function runSkillPickDef(skillId: string): UpgradeDef | undefined {
  const skill = getSkill(skillId);
  if (!skill) return undefined;
  const firstSentence = skill.desc.split('.')[0] + '.';
  return {
    id: `skill:${skill.id}`,
    name: skill.name,
    tag: 'Skill',
    desc: RUN_SHORT_DESCS[skill.id] ?? (firstSentence.split(/\s+/).length <= 12 ? firstSentence : `${skill.name} joins your run.`),
    icon: `skill:${skill.id}`,
    maxStacks: 5,
    apply: (p) => {
      if (p.gear.skills.includes(skill.id)) return;
      const empty = p.gear.skills.indexOf('');
      if (empty < 0) return;
      p.gear.skills[empty] = skill.id;
      if (skill.kind === 'aura') p.aurasOn |= 1 << empty;
    },
  };
}

export function getUpgradeById(id: string): UpgradeDef | undefined {
  if (id.startsWith('skill:')) return runSkillPickDef(id.slice('skill:'.length));
  return UPGRADES.find((u) => u.id === id) ?? getSkillRelic(id);
}

const shuffle = <T>(list: T[]): T[] => [...list].sort(() => Math.random() - 0.5);

export interface ReadyEvolution {
  skillId: string;
  relicId: string;
  evolutionId: string;
}

/** Last Stand evolutions ready to offer: skill at evolution rank, matching relic owned, not yet evolved.
 * A locked skill's evolution is never offered (its relic may still drop, and does nothing yet). */
export function runEvolutionReady(p: Player): ReadyEvolution[] {
  const done = p.lsDoneGoals ?? [];
  return Object.entries(RUN_EVOLUTIONS)
    .filter(
      ([skillId, pair]) =>
        lsSkillOpen(skillId, done) &&
        (p.relics[`skill:${skillId}`] ?? 0) >= RUN_EVOLUTION_RANK &&
        (p.relics[pair.relic] ?? 0) > 0 &&
        !(p.relics[`evo:${pair.evolution}:${skillId}`] ?? 0)
    )
    .map(([skillId, pair]) => ({ skillId, relicId: pair.relic, evolutionId: pair.evolution }));
}

/** Survive-true one-liners: static descs lie there (relicPower turns +1s into +2s, Furnace Heart's 45% moves). */
export function surviveDesc(def: UpgradeDef, p: Player): string {
  if (def.id.startsWith('evo:')) {
    const pair = RUN_EVOLUTIONS[def.id.split(':').pop() ?? ''];
    return pair?.desc ?? def.desc;
  }
  const rank = p.relics[def.id] ?? 0;
  switch (def.id) {
    case 'twin_volley':
      return rank >= 2 ? 'Bolts hit harder.' : '1 more bolt per attack.';
    case 'homing_wisps': {
      const every = rank === 0 ? 3 : rank === 1 ? 2 : 1;
      return `A homing wisp every ${every} cast${every === 1 ? '' : 's'}.`;
    }
    case 'chain_spark':
      return 'Lightning arcs to 2 extra enemies.';
    case 'ember_pierce':
      return 'Bolts pierce through 2 extra enemies.';
    case 'furnace_heart':
      // Rank-based, not stat-based, so a guest rebuilding the card gets the host's number.
      return `Overdrive starts at ${Math.max(30, 60 - 10 * (rank + 1))}% Heat.`;
    case 'frost_vent': {
      const mult = [1.35, 1.15, 1.15][Math.min(rank, 2)];
      return `Release chills enemies, grows ${Math.round((mult - 1) * 100)}% wider.`;
    }
    case 'vampiric_sigil': {
      const after = rank === 0 ? 20 : rank === 1 ? 14 : 10;
      return `Heal 8 HP every ${after} kills.`;
    }
    default:
      return def.desc;
  }
}

/** Survive relic-only offers (shrines): pool only, rank < 3, at most four different relics. Never evolutions. */
export function rollRunRelicChoices(p: Player, count: number, weighted?: ReadonlySet<string>): UpgradeDef[] {
  const done = p.lsDoneGoals ?? [];
  const open = RUN_RELIC_POOL.filter((id) => lsRelicOpen(id, done));
  const distinct = open.filter((id) => (p.relics[id] ?? 0) > 0).length;
  // At the four-relic cap only rank-ups of the owned four remain on offer.
  const cands = open.filter((id) => {
    const rank = p.relics[id] ?? 0;
    return rank < 3 && (distinct < 4 || rank > 0);
  });
  // Weighted ids enter the shuffle twice (the matching relic of a rank-3+ skill is twice as likely).
  const pool = cands.flatMap((id) => (weighted?.has(id) ? [id, id] : [id]));
  const seen = new Set<string>();
  return shuffle(pool)
    .filter((id) => !seen.has(id) && (seen.add(id), true))
    .slice(0, count)
    .flatMap((id) => getUpgradeById(id) ?? [])
    .map((def) => ({ ...def, desc: surviveDesc(def, p) }));
}

/** Survive draft composition: skills until two are learned, then at least one skill while any remains. */
function rollRunChoices(p: Player, count: number): UpgradeDef[] {
  const learned = p.gear.skills.filter(Boolean);
  const ranks = (id: string) => p.relics[`skill:${id}`] ?? 0;
  const auraCount = learned.filter((id) => getSkill(id)?.kind === 'aura').length;
  const done = p.lsDoneGoals ?? [];
  const pool = (
    p.weaponId === 'wand'
      ? RUN_SKILL_POOL_MAGE
      : skillsFor(p.weaponId)
          .map((s) => s.id)
          .filter((id) => !RUN_SKILL_EXCLUDED.has(id))
  ).filter((id) => lsSkillOpen(id, done));
  const skillCands = pool.filter((id) => {
    const skill = getSkill(id);
    if (!skill || ranks(id) >= 5) return false;
    if (learned.includes(id)) return true;
    return learned.length < 4 && !(skill.kind === 'aura' && auraCount >= 2);
  });
  // A ready evolution takes one slot in every draft until taken (one per draft); it costs no cap.
  const ready = runEvolutionReady(p);
  let evoDef: UpgradeDef | undefined;
  if (ready.length > 0) {
    const pick = ready[Math.floor(Math.random() * ready.length)];
    const def = getUpgradeById(`evo:${pick.evolutionId}:${pick.skillId}`);
    if (def) evoDef = { ...def, desc: surviveDesc(def, p) };
  }
  const slots = evoDef ? Math.max(0, count - 1) : count;
  // The missing matching relic of a rank-3+ skill appears twice as often (never for a locked skill).
  const weighted = new Set(
    Object.entries(RUN_EVOLUTIONS)
      .filter(([sid, pair]) => lsSkillOpen(sid, done) && ranks(sid) >= 3 && !(p.relics[pair.relic] ?? 0))
      .map(([, pair]) => pair.relic)
  );
  const relicCands = rollRunRelicChoices(p, RUN_RELIC_POOL.length, weighted);
  const skillDefs = shuffle(skillCands).flatMap((id) => getUpgradeById(`skill:${id}`) ?? []);
  const wantSkills = learned.length < 2 ? 2 : skillCands.length > 0 ? 1 : 0;
  const picks: UpgradeDef[] = [];
  picks.push(...skillDefs.slice(0, Math.min(wantSkills, slots)));
  picks.push(...relicCands);
  picks.push(...skillDefs.slice(picks.filter((c) => c.id.startsWith('skill:')).length));
  const drafted = picks.slice(0, slots);
  if (evoDef) drafted.push(evoDef);
  return shuffle(drafted);
}

/** Of three choices, one is always about a skill the hero has on a key. */
export function rollUpgradeChoices(
  player: Player,
  count = 3,
  includeCursed = false
): UpgradeDef[] {
  // Last Stand run builds draft from the run pools plus ready evolutions only — caps enforced.
  if (player.lawIgnored) return rollRunChoices(player, count);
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
