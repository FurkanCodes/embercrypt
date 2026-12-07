import { ClientAction } from '../net';
import { PALETTE } from '../palette';
import { Player, ShrineOption, UpgradeDef } from '../types';
import { getUpgradeById, rollUpgradeChoices } from '../upgrades';
import { findNearestLivingPlayer } from './ai';
import { revivePlayer } from './combat';
import type { EngineHost } from './EngineContext';
import { clamp } from './helpers';

export function syncLocalModalToScreenMode(host: EngineHost): void {
  const local = host.player;
  if (local.localModal === 'merchant') host.setMode('merchant');
  else if (local.localModal === 'shrine') host.setMode('shrine');
  else if (host.mode === 'merchant' || host.mode === 'shrine') host.setMode('playing');
}

export function grantRelic(p: Player, choice: UpgradeDef): void {
  choice.apply(p);
  p.relics[choice.id] = (p.relics[choice.id] ?? 0) + 1;
  if (!p.relicOrder.includes(choice.id)) {
    p.relicOrder.push(choice.id);
  }
}

export function buildShrineOptionsFor(host: EngineHost, p: Player): ShrineOption[] {
  return [
    {
      id: 'blood_boon',
      name: 'Ember Tithe',
      costLabel: 'Costs 2 HP',
      desc: 'Receive a random Relic and +1 Reroll.',
      icon: 'cursed_flame',
      affordable: p.hp > 2,
      apply: (pl) => {
        pl.hp = Math.max(1, pl.hp - 2);
        pl.rerolls += 1;
        const picks = rollUpgradeChoices(pl, 1, true);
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
      desc: 'Gain +2 Max HP & full Heal.',
      icon: 'vital_vessel',
      affordable: p.gold >= 12,
      apply: (pl) => {
        pl.gold -= 12;
        pl.maxHp += 2;
        pl.hp = pl.maxHp;
        host.spawnFloatingText(pl.x, pl.y - 14, 'RESTORED!', PALETTE.SLIME);
      },
    },
    {
      id: 'free_spark',
      name: 'Kindled Grace',
      costLabel: 'Free Blessing',
      desc: 'Heal 2 HP and gain +15 Gold.',
      icon: 'ember_siphon',
      affordable: true,
      apply: (pl) => {
        pl.hp = Math.min(pl.maxHp, pl.hp + 2);
        pl.gold += 15;
        host.spawnFloatingText(pl.x, pl.y - 14, '+2 HP · +15G', PALETTE.GOLD);
      },
    },
  ];
}

export function checkDraftCompletion(host: EngineHost): void {
  if (host.mode !== 'draft') return;
  if (host.players.every((pl) => pl.draftReady)) {
    host.setMode('playing');
  } else if (host.player.draftReady) {
    host.onModeChange?.('draft');
  }
}

export function openRelicDraft(host: EngineHost, banner: string, includeCursed: boolean): void {
  host.draftIncludesCursed = includeCursed;
  let anyChoices = false;
  for (const pl of host.players) {
    const choices = rollUpgradeChoices(pl, 3, includeCursed);
    if (choices.length > 0) {
      pl.draftChoices = choices;
      pl.draftReady = false;
      anyChoices = true;
    } else {
      pl.hp = Math.min(pl.maxHp, pl.hp + 2);
      pl.score += 250;
      pl.draftReady = true;
    }
  }
  if (!anyChoices) return;

  host.bannerText = banner;
  host.emitSfx('levelUp');
  host.setMode('draft');
  host.pushSnapshotNow();
}

export function checkLevelUp(host: EngineHost): void {
  // A tomb can open a draft in the same frame. Don't replace it; the next gem brings the level.
  if (host.room.area && host.mode === 'draft') return;
  if (host.partyXp >= host.partyXpToNext) {
    host.partyXp -= host.partyXpToNext;
    host.partyLevel += 1;
    host.partyXpToNext = Math.round(
      host.partyXpToNext * 1.32 + 8 + (host.players.length - 1) * 6
    );
    for (const pl of host.players) {
      pl.level = host.partyLevel;
      pl.xp = host.partyXp;
      pl.xpToNext = host.partyXpToNext;
    }
    openRelicDraft(host, `LEVEL ${host.partyLevel} · CHOOSE A RELIC`, false);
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

  if (action.type === 'close_local_modal') {
    p.localModal = 'none';
    if (p.id === host.localPlayerId) {
      syncLocalModalToScreenMode(host);
    }
    host.pushSnapshotNow();
    return;
  }

  if (action.type === 'pick_upgrade') {
    if (host.mode !== 'draft' || p.draftReady) return;
    const choice = p.draftChoices[action.index];
    if (!choice) return;
    grantRelic(p, choice);
    p.draftChoices = [];
    p.draftReady = true;
    host.emitSfx('pickupHeart');
    host.spawnFloatingText(p.x, p.y - 14, choice.name.toUpperCase(), PALETTE.EMBER_BRIGHT);
    checkDraftCompletion(host);
    host.pushSnapshotNow();
    return;
  }

  if (action.type === 'reroll_draft') {
    if (host.mode !== 'draft' || p.draftReady) return;
    if (p.rerolls > 0) p.rerolls -= 1;
    else if (p.gold >= 15) p.gold -= 15;
    else return;
    host.emitSfx('buyItem');
    p.draftChoices = rollUpgradeChoices(p, 3, host.draftIncludesCursed);
    if (p.id === host.localPlayerId) {
      host.onModeChange?.('draft');
    }
    host.pushSnapshotNow();
    return;
  }

  if (action.type === 'buy_merchant') {
    const item = p.merchantItems[action.index];
    if (!item || item.sold || p.gold < item.cost) return;
    p.gold -= item.cost;
    item.sold = true;
    host.emitSfx('buyItem');

    if (item.kind === 'heal') {
      p.hp = Math.min(p.maxHp, p.hp + 4);
      host.spawnFloatingText(p.x, p.y - 14, '+4 HP', PALETTE.SLIME);
    } else if (item.kind === 'max_hp') {
      p.maxHp += 2;
      p.hp = Math.min(p.maxHp, p.hp + 2);
      p.rerolls += 1;
      host.spawnFloatingText(p.x, p.y - 14, '+2 MAX HP', PALETTE.GOLD);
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
    host.emitSfx('levelUp');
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
    if (!downed.downed) continue;
    const healerNear = host.players.some(
      (ally) => !ally.downed && Math.hypot(ally.x - downed.x, ally.y - downed.y) <= 28
    );
    if (healerNear) {
      downed.reviveProgress += dt / 2.2;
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

    if (dist < picker.stats.magnetRadius || host.room.cleared) {
      const pullSpeed = host.room.cleared ? 295 : 155;
      if (dist > 0.01) {
        item.vx = (dx / dist) * pullSpeed;
        item.vy = (dy / dist) * pullSpeed;
      }
    }

    item.x = clamp(item.x + item.vx * dt, 20, host.room.worldW - 20);
    item.y = clamp(item.y + item.vy * dt, 22, host.room.worldH - 22);

    if (dist < picker.radius + 7 && !picker.downed) {
      host.pickups.splice(i, 1);
      if (item.kind === 'xp') {
        host.emitSfx('pickupXp');
        host.partyXp += item.value;
        for (const pl of host.players) {
          pl.xp = host.partyXp;
          pl.score += item.value * 2;
        }
        checkLevelUp(host);
      } else if (item.kind === 'gold') {
        host.emitSfx('pickupGold');
        for (const pl of host.players) {
          pl.gold += item.value;
          pl.score += item.value * 15;
        }
        host.spawnFloatingText(picker.x, picker.y - 10, `+${item.value}G`, PALETTE.GOLD);
      } else if (item.kind === 'heart') {
        host.emitSfx('pickupHeart');
        let receiver = picker;
        if (picker.hp >= picker.maxHp) {
          const wounded = host.players.find((pl) => !pl.downed && pl.hp < pl.maxHp);
          if (wounded) receiver = wounded;
        }
        const prev = receiver.hp;
        receiver.hp = Math.min(receiver.maxHp, receiver.hp + item.value);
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
