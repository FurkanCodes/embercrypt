import { MODES, RUN_EVOLUTIONS, RUN_EVOLUTION_RANK, RUN_SKILL_RANKS } from '../balance';
import { wears } from '../gear';
import { isDropped, MATERIALS } from '../materials';
import { giveMaterial } from './loot';
import { ClientAction } from '../net';
import { PALETTE } from '../palette';
import { Player, ShrineOption, UpgradeDef } from '../types';
import { getUpgradeById, rollRunRelicChoices, rollUpgradeChoices } from '../upgrades';
import { findNearestLivingPlayer } from './ai';
import { revivePlayer } from './combat';
import { TILE_SIZE } from '../rooms';
import type { EngineHost } from './EngineContext';
import { clamp, xpForLevel } from './helpers';
import { boostFor, getSkill } from '../skills';
import { getGem } from '../skills/gems';

export function syncLocalModalToScreenMode(host: EngineHost): void {
  const local = host.player;
  if (local.localModal === 'merchant') host.setMode('merchant');
  else if (local.localModal === 'shrine') host.setMode('shrine');
  else if (host.mode === 'merchant' || host.mode === 'shrine') host.setMode('playing');
}

/** Gains grow by the mission's relic power. Above 1, a relic costs no damage either. */
function applyRelic(p: Player, choice: UpgradeDef): void {
  const power = p.relicPower ?? 1;
  const before = { ...p.stats };
  choice.apply(p);
  if (power === 1) return;
  const s = p.stats;
  for (const key of ['damage', 'fireRate', 'cursedDamageMult'] as const) {
    s[key] = before[key] * (s[key] > before[key] ? 1 + (s[key] / before[key] - 1) * power : 1);
  }
  s.critChance = Math.min(0.85, before.critChance + (s.critChance - before.critChance) * power);
  for (const key of ['pierce', 'bounces', 'chainTargets'] as const) s[key] = before[key] + (s[key] - before[key]) * Math.floor(power);
}

const fmtNum = (v: number): string => (Math.abs(v) >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));

/**
 * The real before → after of a draft card, computed by applying the relic to a clone
 * (so Last Stand's relicPower multiplier is already inside the numbers).
 * Empty string when the relic changes nothing numeric a player can read.
 */
export function previewRelicGain(p: Player, choice: UpgradeDef): string {
  // Run skill picks: the rank line is the number that matters.
  if (choice.id.startsWith('skill:')) {
    const sid = choice.id.slice('skill:'.length);
    const next = (p.relics[choice.id] ?? 0) + 1;
    if (next === 1) return '';
    const eff = RUN_SKILL_RANKS[sid]?.[next];
    const skill = getSkill(sid);
    // Zeal's power multiplies its +25% bonus, so show the resulting attack-speed percentages.
    const zealPct = (upto: number): number => {
      let m = 1;
      for (let r = 2; r <= upto; r++) m *= RUN_SKILL_RANKS.zeal_aura?.[r]?.power ?? 1;
      return Math.round(25 * m);
    };
    // Rime's slowFactor is the enemy speed left while slowed (0.5 = 50% slow).
    const slowPct = (upto: number): number => {
      let f = 0.5;
      for (let r = 2; r <= upto; r++) f = RUN_SKILL_RANKS.rime_aura?.[r]?.slowFactor ?? f;
      return Math.round((1 - f) * 100);
    };
    const empowers = ((): number => {
      let n = 1;
      for (let r = 2; r <= next; r++) n += RUN_SKILL_RANKS.war_cry?.[r]?.empower ?? 0;
      return n;
    })();
    const describe = eff?.gem
      ? `adds ${getGem(eff.gem as never)?.name ?? eff.gem}`
      : eff?.power && sid === 'zeal_aura'
        ? `Attack speed +${zealPct(next - 1)}%→+${zealPct(next)}%`
        : eff?.slowFactor !== undefined
          ? `Slow ${slowPct(next - 1)}%→${slowPct(next)}%`
          : eff?.empower
            ? `empowers next ${empowers} attacks`
            : eff?.power
        ? `power ×${eff.power}`
        : eff?.size
          ? `area ×${eff.size}`
          : eff?.cooldown
            ? `ready ${Math.round((1 - eff.cooldown) * 100)}% sooner`
            : skill?.kind === 'aura'
              ? next % 2 === 1
                ? 'area ×1.25'
                : 'power ×1.3'
              : next % 2 === 0
                ? 'power ×1.3'
                : 'stronger';
    // Reaching evolution rank with its relic in hand: say so alongside what the rank adds.
    const pair = RUN_EVOLUTIONS[sid];
    const readyToEvolve =
      next === RUN_EVOLUTION_RANK && pair && (p.relics[pair.relic] ?? 0) > 0 && !p.relics[`evo:${pair.evolution}:${sid}`];
    return `Rank ${next}: ${describe}` + (readyToEvolve ? ' · ready to evolve' : '');
  }
  let fake: Player;
  try {
    fake = JSON.parse(JSON.stringify(p)) as Player;
  } catch {
    return '';
  }
  const before = { ...p.stats };
  const beforeMaxHp = p.maxHp;
  const beforeArmour = p.armour;
  grantRelic(fake, choice);
  const after = fake.stats;
  const parts: string[] = [];
  // Skill relics (power:/gem:/evo:) change a skill's boosted power, not raw stats — preview that directly.
  const skillId = ['power:', 'gem:', 'evo:'].some((pre) => choice.id.startsWith(pre)) ? choice.id.split(':').pop() : undefined;
  const slot = skillId ? p.gear.skills.indexOf(skillId) : -1;
  // Evolve cards in Last Stand skip the Skill power line (its sentence says what changes).
  if (slot >= 0 && !(p.lawIgnored && choice.id.startsWith('evo:'))) {
    const pb = boostFor(p, slot).power;
    const pa = boostFor(fake, slot).power;
    if (pa !== pb) parts.push(`Skill power ×${fmtNum(pb)}→×${fmtNum(pa)}`);
  }
  // Twin Volley: rank 1 trades damage for a bolt, rank 3 only raises damage — show both numbers.
  if (after.damage !== before.damage) parts.push(`Damage ${fmtNum(before.damage)}→${fmtNum(after.damage)}`);
  if (after.cursedDamageMult !== before.cursedDamageMult) parts.push(`Damage ×${fmtNum(before.cursedDamageMult)}→×${fmtNum(after.cursedDamageMult)}`);
  if (after.dashCooldown !== before.dashCooldown) parts.push(`Dash ${fmtNum(before.dashCooldown)}s→${fmtNum(after.dashCooldown)}s`);
  if (after.overdriveMin !== before.overdriveMin) parts.push(`Overdrive ${before.overdriveMin}%→${after.overdriveMin}%`);
  if (after.fireRate !== before.fireRate) parts.push(`Fire rate ${fmtNum(before.fireRate)}→${fmtNum(after.fireRate)}`);
  if (after.critChance !== before.critChance) parts.push(`Crit ${Math.round(before.critChance * 100)}%→${Math.round(after.critChance * 100)}%`);
  for (const [key, label] of [['pierce', 'Pierce'], ['bounces', 'Bounce'], ['chainTargets', 'Arc'], ['extraProjectiles', 'Projectiles']] as const) {
    if (after[key] !== before[key]) parts.push(`${label} +${after[key] - before[key]}`);
  }
  if (after.moveSpeed !== before.moveSpeed) parts.push(`Speed ${fmtNum(before.moveSpeed)}→${fmtNum(after.moveSpeed)}`);
  if (after.heatCoolRate !== before.heatCoolRate) parts.push(`Cooling ${fmtNum(before.heatCoolRate)}→${fmtNum(after.heatCoolRate)}`);
  if (after.magnetRadius !== before.magnetRadius) parts.push(`Magnet +${Math.round(after.magnetRadius - before.magnetRadius)}`);
  if (after.homingEveryN !== before.homingEveryN)
    parts.push(before.homingEveryN === 0 ? `Wisps every ${after.homingEveryN} casts` : `Wisps every ${before.homingEveryN}→${after.homingEveryN} casts`);
  if (after.flareRadius !== before.flareRadius) parts.push(`Release radius ×${fmtNum(before.flareRadius)}→×${fmtNum(after.flareRadius)}`);
  if (after.vampiricThreshold !== before.vampiricThreshold)
    parts.push(before.vampiricThreshold === 0 ? `Heal every ${after.vampiricThreshold} kills` : `Heal every ${before.vampiricThreshold}→${after.vampiricThreshold} kills`);
  if (fake.maxHp !== beforeMaxHp) parts.push(`Max HP ${beforeMaxHp}→${fake.maxHp}`);
  if (fake.armour !== beforeArmour) parts.push(`Armour +${fake.armour - beforeArmour}`);
  return parts.slice(0, 2).join(' · ');
}

export function grantRelic(p: Player, choice: UpgradeDef): void {
  applyRelic(p, choice);
  p.relics[choice.id] = (p.relics[choice.id] ?? 0) + 1;
  if (choice.id.startsWith('evo:') && p.goalStats) p.goalStats.evolutions += 1;
  if (!p.relicOrder.includes(choice.id)) {
    p.relicOrder.push(choice.id);
  }
}

export function buildShrineOptionsFor(host: EngineHost, p: Player): ShrineOption[] {
  return [
    {
      id: 'blood_boon',
      name: host.selectedMission.kind === 'survive' ? 'Greed Shrine · Blood Tithe' : 'Ember Tithe',
      costLabel: 'Costs 20 HP',
      desc: host.selectedMission.kind === 'survive' ? 'A random Relic and +1 Reroll. The crypt laughs. Take it anyway.' : 'Receive a random Relic and +1 Reroll.',
      icon: 'cursed_flame',
      affordable: p.hp > 20,
      apply: (pl) => {
        pl.hp = Math.max(1, pl.hp - 20);
        pl.rerolls += 1;
        const picks = pl.lawIgnored ? rollRunRelicChoices(pl, 1) : rollUpgradeChoices(pl, 1, true);
        if (picks[0]) {
          grantRelic(pl, picks[0]);
          host.spawnFloatingText(pl.x, pl.y - 14, picks[0].name.toUpperCase(), PALETTE.EMBER_BRIGHT);
        }
      },
    },
    {
      id: 'gold_blessing',
      name: 'Gilded Candle',
      costLabel: 'Costs 12 Gold',
      desc: 'Gain +15 Max HP & full Heal.',
      icon: 'vital_vessel',
      affordable: p.gold >= 12,
      apply: (pl) => {
        pl.gold -= 12;
        pl.maxHp += 15;
        pl.hp = pl.maxHp;
        host.spawnFloatingText(pl.x, pl.y - 14, 'RESTORED!', PALETTE.SLIME);
      },
    },
    {
      id: 'free_spark',
      name: 'Kindled Grace',
      costLabel: 'Free Blessing',
      desc: 'Heal 20 HP and gain +15 Gold.',
      icon: 'ember_siphon',
      affordable: true,
      apply: (pl) => {
        pl.hp = Math.min(pl.maxHp, pl.hp + 20);
        pl.gold += 15;
        host.spawnFloatingText(pl.x, pl.y - 14, '+20 HP · +15G', PALETTE.GOLD);
      },
    },
  ];
}

/** Health in one point of a heart. */
const HEART_HEAL = 10;

/** Puts the next relic a hero is owed in front of them. */
function offerNext(p: Player): void {
  p.draftChoices = [];
  while (p.pickQueue.length > 0) {
    p.draftChoices = rollUpgradeChoices(p, 3, p.pickQueue[0]);
    if (p.draftChoices.length > 0) return;
    // Nothing left to learn.
    p.pickQueue.shift();
    p.hp = Math.min(p.maxHp, p.hp + 20);
    p.score += 250;
  }
}

export function owePick(p: Player, includeCursed: boolean): void {
  p.pickQueue.push(includeCursed);
  if (p.pickQueue.length === 1) offerNext(p);
}

/** Everyone gets to choose a relic. It waits in the corner of the screen; alone, time only slows while it does. */
export function openRelicDraft(host: EngineHost, banner: string, includeCursed: boolean): void {
  for (const pl of host.players) owePick(pl, includeCursed);
  host.emitSfx('levelUp');
  if (host.role === 'solo' && host.player.pickQueue.length === 0) return;
  host.showBanner(banner, 2.2);
  if (host.role !== 'solo') host.pushSnapshotNow();
}

export function checkLevelUp(host: EngineHost): void {
  while (host.partyXp >= host.partyXpToNext) {
    host.partyXp -= host.partyXpToNext;
    host.partyLevel += 1;
    host.partyXpToNext = xpForLevel(host.partyLevel, host.players.length, host.room.mission?.kind);
    for (const pl of host.players) {
      pl.level = host.partyLevel;
      pl.xp = host.partyXp;
      pl.xpToNext = host.partyXpToNext;
    }
    const power = MODES[host.room.mission?.kind ?? 'descent'].relicPower;
    const note = power > 1 ? ` · RELICS ${power}× STRONGER` : '';
    openRelicDraft(host, host.room.mission?.kind === 'survive' ? `LEVEL ${host.partyLevel}` : `LEVEL ${host.partyLevel} · CHOOSE A RELIC${note}`, false);
  }
}

export function handlePlayerAction(
  host: EngineHost,
  playerId: string,
  action: ClientAction
): void {
  const p = host.players.find((pl) => pl.id === playerId);
  if (!p) return;

  if (action.type === 'request_restart') {
    if (host.mode === 'gameover' || host.mode === 'victory') {
      host.startNewRun();
    }
    return;
  }

  if (action.type === 'checkpoint_choice') {
    if (host.mode === 'checkpoint' && playerId === host.localPlayerId) {
      host.resolveCheckpoint(action.action);
    }
    return;
  }

  if (action.type === 'descent_choice') {
    if (host.mode === 'extraction') {
      host.resolveDescentChoice(action.action, playerId);
    }
    return;
  }

  if (action.type === 'close_local_modal') {
    p.localModal = 'none';
    if (p.id === host.localPlayerId) {
      syncLocalModalToScreenMode(host);
    }
    host.pushSnapshotNow();
    return;
  }

  if (action.type === 'pick_upgrade') {
    // Named, not numbered, so a late key press can't take from an offer the hero hasn't seen.
    const choice = p.draftChoices.find((c) => c.id === action.id);
    if (!choice) return;
    grantRelic(p, choice);
    p.pickQueue.shift();
    offerNext(p);
    if (choice.id.startsWith('evo:')) {
      host.emitSfx('levelUp', p);
      host.emitShockwave(p.x, p.y, 110, 0.05, 0.45, PALETTE.GOLD);
      host.spawnFloatingText(p.x, p.y - 18, `${choice.name.toUpperCase()} EVOLVED!`, PALETTE.GOLD);
    } else {
      host.emitSfx('pickupHeart', p);
      host.spawnFloatingText(p.x, p.y - 14, choice.name.toUpperCase(), PALETTE.EMBER_BRIGHT);
    }
    host.pushSnapshotNow();
    return;
  }

  if (action.type === 'reroll_draft') {
    if (p.pickQueue.length === 0) return;
    if (p.rerolls > 0) p.rerolls -= 1;
    else if (p.gold >= 15) p.gold -= 15;
    else return;
    host.emitSfx('buyItem', p);
    offerNext(p);
    host.pushSnapshotNow();
    return;
  }

  if (action.type === 'buy_merchant') {
    const item = p.merchantItems[action.index];
    if (!item || item.sold || p.gold < item.cost) return;
    p.gold -= item.cost;
    item.sold = true;
    host.emitSfx('buyItem', p);

    if (item.kind === 'heal') {
      p.hp = Math.min(p.maxHp, p.hp + 35);
      host.spawnFloatingText(p.x, p.y - 14, '+35 HP', PALETTE.SLIME);
    } else if (item.kind === 'max_hp') {
      p.maxHp += 15;
      p.hp = Math.min(p.maxHp, p.hp + 15);
      p.rerolls += 1;
      host.spawnFloatingText(p.x, p.y - 14, '+15 MAX HP', PALETTE.GOLD);
    } else if (item.kind === 'relic' && item.upgradeId) {
      const def = getUpgradeById(item.upgradeId);
      if (def) {
        grantRelic(p, def);
        host.spawnFloatingText(p.x, p.y - 14, def.name.toUpperCase(), PALETTE.EMBER_BRIGHT);
      }
    }
    if (p.id === host.localPlayerId) {
      host.onModeChange?.('merchant');
    }
    host.pushSnapshotNow();
    return;
  }

  if (action.type === 'choose_shrine') {
    if (p.shrineUsed) return;
    const opts = buildShrineOptionsFor(host, p);
    const opt = opts[action.index];
    if (!opt || !opt.affordable) return;
    opt.apply(p);
    p.shrineUsed = true;
    p.localModal = 'none';
    if (host.players.every((pl) => pl.shrineUsed)) {
      host.room.shrineUsed = true;
      const shrineProp = host.props.find((pr) => pr.kind === 'shrine');
      if (shrineProp) shrineProp.used = true;
    }
    host.emitSfx('levelUp', p);
    host.spawnBurst(p.x, p.y, 16, PALETTE.CYAN, 85);
    if (p.id === host.localPlayerId) {
      host.setMode('playing');
    }
    host.pushSnapshotNow();
  }
}

export function updateRevives(host: EngineHost, dt: number): void {
  if (host.players.length <= 1) return;
  for (const downed of host.players) {
    if (!downed.downed || downed.extracted) continue;
    const healers = host.players.filter(
      (ally) => !ally.downed && !ally.extracted && Math.hypot(ally.x - downed.x, ally.y - downed.y) <= 28
    );
    if (healers.length > 0) {
      downed.reviveProgress += (dt / 2.2) * (healers.some((ally) => wears(ally, 'gravekeeper_coat')) ? 2 : 1);
      if (downed.reviveProgress >= 1) {
        revivePlayer(host, downed);
      }
    } else {
      downed.reviveProgress = Math.max(0, downed.reviveProgress - dt * 0.15);
    }
  }
}

export function updatePickups(host: EngineHost, dt: number): void {
  for (let i = host.pickups.length - 1; i >= 0; i--) {
    const item = host.pickups[i];
    item.bobPhase += dt * 5;
    item.vx *= Math.pow(0.01, dt);
    item.vy *= Math.pow(0.01, dt);

    const picker = findNearestLivingPlayer(host, item.x, item.y);
    const dx = picker.x - item.x;
    const dy = picker.y - item.y;
    const dist = Math.hypot(dx, dy);

    // Nobody can walk to what fell over a drop, so it comes from further away.
    // Gold, gems, and materials auto-collect from far away so players never backtrack for currency.
    const overDrop = host.room.tiles[Math.floor(item.y / TILE_SIZE)]?.[Math.floor(item.x / TILE_SIZE)] === 'chasm';
    const farPull = item.kind === 'gold' || item.kind === 'gem' || isDropped(item.kind);
    const baseReach =
      farPull
        ? Math.max(140, picker.stats.magnetRadius)
        : picker.stats.magnetRadius;
    const reach = overDrop ? Math.max(200, baseReach) : baseReach;
    if (dist < reach || host.room.cleared) {
      const pullSpeed = host.room.cleared ? 295 : farPull ? 210 : 155;
      if (dist > 0.01) {
        item.vx = (dx / dist) * pullSpeed;
        item.vy = (dy / dist) * pullSpeed;
      }
    }

    item.x = clamp(item.x + item.vx * dt, 20, host.room.worldW - 20);
    item.y = clamp(item.y + item.vy * dt, 22, host.room.worldH - 22);

    if (dist < picker.radius + 7 && !picker.downed && !picker.extracted) {
      host.pickups.splice(i, 1);
      if (item.kind === 'xp') {
        host.emitSfx('pickupXp', picker);
        host.partyXp += item.value * (picker.stats.xpMult ?? 1);
        for (const pl of host.players) {
          if (pl.extracted) continue;
          pl.xp = host.partyXp;
          pl.score += item.value * 2;
        }
        checkLevelUp(host);
      } else if (item.kind === 'gold') {
        host.emitSfx('pickupGold', picker);
        for (const pl of host.players) {
          if (pl.extracted) continue;
          pl.gold += item.value;
          pl.score += item.value * 15;
        }
        host.spawnFloatingText(picker.x, picker.y - 10, `+${item.value}G`, PALETTE.GOLD);
      } else if (item.kind === 'gem') {
        host.emitSfx('levelUp', picker);
        for (const pl of host.players) if (!pl.extracted) pl.gemFinds += item.value;
        host.spawnFloatingText(picker.x, picker.y - 12, 'GEM', '#c9a7ff');
      } else if (isDropped(item.kind)) {
        const material = MATERIALS.find((m) => m.id === item.kind)!;
        host.emitSfx('pickupGold', picker);
        giveMaterial(host, item.kind, item.value);
        host.spawnFloatingText(picker.x, picker.y - 12, `+${item.value} ${material.name.toUpperCase()}`, material.color);
      } else if (item.kind === 'heart') {
        host.emitSfx('pickupHeart', picker);
        let receiver = picker;
        if (picker.hp >= picker.maxHp) {
          const wounded = host.players.find((pl) => !pl.downed && !pl.extracted && pl.hp < pl.maxHp);
          if (wounded) receiver = wounded;
        }
        const prev = receiver.hp;
        receiver.hp = Math.min(receiver.maxHp, receiver.hp + item.value * HEART_HEAL);
        const healed = receiver.hp - prev;
        host.spawnFloatingText(
          receiver.x,
          receiver.y - 10,
          healed > 0 ? `+${healed} HP` : 'MAX HP',
          PALETTE.SLIME
        );
      }
    }
  }
}
