import type { ItemDef } from '../../game/gear';
import { FORGE_BONUSES, forgeCost, getBonus } from '../../game/forge';
import { MATERIALS } from '../../game/materials';
import { FORGE, TIERS } from '../../game/balance';
import { canWear, ITEMS, MAX_RANK, RANK_DAMAGE, weaponName } from '../../game/gear';
import { missionName } from '../../game/missions';
import {
  buyHubMerchantItem,
  buyShardBundle,
  FORGE_MYSTERY_COST,
  forgeMystery,
  forgeUpgrade,
  getHubMerchantStock,
  addBonus,
  craftItem,
  forgedOn,
  getMaterials,
  getWallet,
  itemRank,
  MERCHANT_REFRESH_COST,
  merchantPrice,
  rerollMerchantStock,
  SHARD_BUNDLE,
  upgradeCost,
} from '../../game/stash';
import { PLAYER_ACCENTS } from '../../game/types';
import { WEAPONS } from '../../game/weapons';
import { createEmberPanel } from '../components';
import { clonePixelIcon } from '../pixelChrome';
import {
  appendSectionHeader,
  buildMissionPicker,
  buildPlaceElements,
  createHeroPortrait,
  createPixelIcon,
  createScreenButton,
  ScreenContext,
  wireMenuSound,
} from './screenHelpers';
import { materialChip } from './screenHelpers';

function buildWalletBar(): HTMLElement {
  const wallet = getWallet();
  const bar = document.createElement('div');
  bar.className = 'wallet-bar';
  const gold = document.createElement('span');
  gold.className = 'wallet-pill wallet-pill--gold';
  gold.append(clonePixelIcon('coin'), document.createTextNode(`Gold: ${wallet.gold}G`));
  const shards = document.createElement('span');
  shards.className = 'wallet-pill wallet-pill--shard';
  shards.append(clonePixelIcon('shard'), document.createTextNode(`Ember Shards: ${wallet.shards}`));
  bar.append(gold, shards);
  const owned = getMaterials();
  for (const material of MATERIALS) bar.appendChild(materialChip(material, `${owned[material.id] ?? 0}`, 'wallet-pill'));
  return bar;
}

export function renderHubMerchantScreen(ctx: ScreenContext, onClose: () => void): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--gear' });

  const draw = (focusId?: string, note?: string): void => {
    const hero = engine.selectedWeapon;
    const wallet = getWallet();
    const stock = getHubMerchantStock(hero);
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((el) => el.remove());

    appendSectionHeader(panel, 'Ember Merchant', {
      kicker: `${WEAPONS[hero].heroName} · Sanctuary Stock`,
      sub: note ?? 'Spends saved Gold. Fresh wares arrive after every mission.',
    });
    panel.appendChild(buildWalletBar());

    const grid = document.createElement('div');
    grid.className = 'gear-grid';

    for (const item of stock) {
      const price = merchantPrice(item.id);
      const rank = itemRank(item.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `hub-buy-${item.id}`;
      btn.className = 'hero-card gear-card';
      btn.disabled = wallet.gold < price;

      const head = document.createElement('span');
      head.className = 'gear-card-head';
      head.appendChild(createPixelIcon(sprites.itemIcons[item.id]));
      const status = document.createElement('span');
      status.className = 'gear-card-status';
      status.textContent = `${rank > 0 ? `Rank ${rank} → ${rank + 1}` : `New ${item.slot}`} · ${price}G`;
      head.appendChild(status);
      btn.appendChild(head);

      for (const [cls, text] of [['hero-card-name', item.name], ['gear-card-desc', item.desc]]) {
        const line = document.createElement('span');
        line.className = cls;
        line.textContent = text;
        btn.appendChild(line);
      }
      wireMenuSound(sound, btn);
      btn.addEventListener('click', () => {
        const bought = buyHubMerchantItem(item.id, hero);
        if (!bought) return;
        sound.buyItem();
        engine.syncHubGear();
        draw('btn-hub-done', `Bought ${bought.item.name} (${bought.rank === 1 ? 'New' : `Rank ${bought.rank}`}).`);
      });
      grid.appendChild(btn);
    }

    const bundleBtn = document.createElement('button');
    bundleBtn.type = 'button';
    bundleBtn.id = 'hub-buy-shards';
    bundleBtn.className = 'hero-card gear-card';
    bundleBtn.disabled = wallet.gold < SHARD_BUNDLE.gold;
    const bHead = document.createElement('span');
    bHead.className = 'gear-card-head';
    bHead.appendChild(createPixelIcon(sprites.emberShard));
    const bStatus = document.createElement('span');
    bStatus.className = 'gear-card-status';
    bStatus.textContent = `${SHARD_BUNDLE.gold}G`;
    bHead.appendChild(bStatus);
    bundleBtn.appendChild(bHead);
    const bName = document.createElement('span');
    bName.className = 'hero-card-name';
    bName.textContent = `${SHARD_BUNDLE.shards} Ember Shards`;
    const bDesc = document.createElement('span');
    bDesc.className = 'gear-card-desc';
    bDesc.textContent = 'Smelted forge cinder for upgrading gear at the Blacksmith.';
    bundleBtn.append(bName, bDesc);
    wireMenuSound(sound, bundleBtn);
    bundleBtn.addEventListener('click', () => {
      if (!buyShardBundle()) return;
      sound.buyItem();
      draw('hub-buy-shards', `Bought ${SHARD_BUNDLE.shards} Ember Shards.`);
    });
    grid.appendChild(bundleBtn);
    panel.appendChild(grid);

    const actions = document.createElement('div');
    actions.className = 'action-row hub-station-actions';
    actions.appendChild(
      createScreenButton(sound, {
        id: 'btn-merchant-reroll',
        label: `Refresh Stock (${MERCHANT_REFRESH_COST}G)`,
        variant: 'secondary',
        disabled: wallet.gold < MERCHANT_REFRESH_COST,
        onClick: () => {
          if (!rerollMerchantStock(hero)) return;
          sound.buyItem();
          draw('btn-merchant-reroll', 'Stock refreshed.');
        },
      })
    );
    actions.appendChild(
      createScreenButton(sound, { id: 'btn-hub-done', label: 'Done (Esc)', variant: 'primary', isBack: true, onClick: onClose })
    );
    panel.appendChild(actions);
    queueMicrotask(() => document.getElementById(focusId ?? 'btn-hub-done')?.focus({ preventScroll: true }));
  };

  draw();
  return panel;
}

/** One bonus for each item, bought with materials. */
function buildBonuses(
  { sound }: ScreenContext,
  owned: ItemDef[],
  shaping: string,
  choose: (itemId: string) => void,
  buy: (bonusId: string, note: string) => void
): HTMLElement {
  const box = document.createElement('div');
  box.className = 'finds';
  const title = document.createElement('h3');
  title.className = 'gear-slot-title';
  title.textContent = 'Forge a bonus · one for each item';
  const items = document.createElement('div');
  items.className = 'ascension-row';
  for (const item of owned) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.id = `shape-${item.id}`;
    tab.className = `asc-btn${item.id === shaping ? ' is-active' : ''}`;
    tab.textContent = item.name;
    wireMenuSound(sound, tab);
    tab.addEventListener('click', () => choose(item.id));
    items.appendChild(tab);
  }
  const item = owned.find((it) => it.id === shaping)!;
  const has = forgedOn(item.id);
  const materials = getMaterials();
  const grid = document.createElement('div');
  grid.className = 'gear-grid';
  for (const bonus of FORGE_BONUSES.filter((b) => b.slot === item.slot)) {
    const mine = has?.id === bonus.id;
    const level = mine ? has.level + 1 : 1;
    const done = level > 2;
    const cost = done ? {} : forgeCost(item.slot, level);
    const card = document.createElement('button');
    card.type = 'button';
    card.id = `bonus-${bonus.id}`;
    card.className = `hero-card gear-card${mine ? ' is-selected' : ''}`;
    card.disabled = done || MATERIALS.some(({ id }) => (materials[id] ?? 0) < (cost[id] ?? 0));
    const head = document.createElement('span');
    head.className = 'gear-card-status';
    head.textContent = done ? 'Greater · On this item' : mine ? 'On this item · Make greater' : has ? `Replaces ${getBonus(has.id)!.name}` : 'Add';
    const name = document.createElement('span');
    name.className = 'hero-card-name';
    name.textContent = `${level > 1 ? 'Greater ' : ''}${bonus.name}`;
    const desc = document.createElement('span');
    desc.className = 'gear-card-desc';
    desc.textContent = bonus.desc(bonus.amounts[Math.min(level, 2) - 1]);
    const price = document.createElement('span');
    price.className = 'forge-price';
    for (const material of MATERIALS) {
      const count = cost[material.id];
      if (count) price.appendChild(materialChip(material, `${count}`, 'pause-relic-chip'));
    }
    card.append(head, name, desc, price);
    wireMenuSound(sound, card);
    card.addEventListener('click', () => buy(bonus.id, `${item.name} is now ${level > 1 ? 'Greater ' : ''}${bonus.name}.`));
    grid.appendChild(card);
  }
  box.append(title, items, grid);
  return box;
}

/** The items this hero doesn't have yet, made from materials. */
function buildCrafting({ sprites, sound }: ScreenContext, missing: ItemDef[], craft: (item: ItemDef) => void): HTMLElement {
  const box = document.createElement('div');
  box.className = 'finds';
  const title = document.createElement('h3');
  title.className = 'gear-slot-title';
  title.textContent = 'Craft an item · from materials';
  const materials = getMaterials();
  const grid = document.createElement('div');
  grid.className = 'gear-grid';
  for (const item of missing) {
    const cost = FORGE.craft[item.slot];
    const card = document.createElement('button');
    card.type = 'button';
    card.id = `craft-${item.id}`;
    card.className = 'hero-card gear-card';
    card.disabled = MATERIALS.some(({ id }) => (materials[id] ?? 0) < (cost[id] ?? 0));
    const head = document.createElement('span');
    head.className = 'gear-card-head';
    const slot = document.createElement('span');
    slot.className = 'gear-card-status';
    slot.textContent = item.slot;
    head.append(createPixelIcon(sprites.itemIcons[item.id]), slot);
    const name = document.createElement('span');
    name.className = 'hero-card-name';
    name.textContent = item.name;
    const desc = document.createElement('span');
    desc.className = 'gear-card-desc';
    desc.textContent = item.desc;
    const price = document.createElement('span');
    price.className = 'forge-price';
    for (const material of MATERIALS) {
      const count = cost[material.id];
      if (count) price.appendChild(materialChip(material, `${count}`, 'pause-relic-chip'));
    }
    card.append(head, name, desc, price);
    wireMenuSound(sound, card);
    card.addEventListener('click', () => craft(item));
    grid.appendChild(card);
  }
  box.append(title, grid);
  return box;
}

export function renderBlacksmithScreen(ctx: ScreenContext, onClose: () => void): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--gear' });
  /** The item whose bonus is being chosen. */
  let shaping = '';

  const draw = (focusId?: string, note?: string): void => {
    const hero = engine.selectedWeapon;
    const wallet = getWallet();
    const usable = ITEMS.filter((it) => canWear(it, it.slot, hero));
    const owned = usable.filter((it) => itemRank(it.id) > 0);
    const hasUpgradable = usable.some((it) => itemRank(it.id) < MAX_RANK);

    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((el) => el.remove());
    appendSectionHeader(panel, 'Blacksmith Forge', {
      kicker: WEAPONS[hero].heroName,
      sub: note ?? 'Temper owned gear with Gold & Ember Shards, or forge something new.',
    });
    panel.appendChild(buildWalletBar());

    const mysteryRow = document.createElement('div');
    mysteryRow.className = 'hub-forge-row';
    const canForge =
      hasUpgradable && wallet.gold >= FORGE_MYSTERY_COST.gold && wallet.shards >= FORGE_MYSTERY_COST.shards;
    const forgeBtn = createScreenButton(sound, {
      id: 'btn-forge-mystery',
      label: hasUpgradable
        ? `Forge New Gear (${FORGE_MYSTERY_COST.gold}G + ${FORGE_MYSTERY_COST.shards} Shards)`
        : 'All Hero Gear Maxed',
      variant: 'primary',
      disabled: !canForge,
      onClick: () => {
        const forged = forgeMystery(hero);
        if (!forged) return;
        sound.levelUp();
        engine.syncHubGear();
        draw('btn-forge-mystery', `Forged ${forged.item.name} (${forged.rank === 1 ? 'New' : `Rank ${forged.rank}`})!`);
      },
    });
    mysteryRow.appendChild(forgeBtn);
    panel.appendChild(mysteryRow);

    const grid = document.createElement('div');
    grid.className = 'gear-grid';

    if (owned.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'section-sub';
      empty.textContent = 'No gear owned for this hero yet. Craft an item below, or find one in a mission.';
      panel.appendChild(empty);
    } else {
      for (const item of owned) {
        const rank = itemRank(item.id);
        const maxed = rank >= MAX_RANK;
        const cost = upgradeCost(rank);
        const affordable = !maxed && wallet.gold >= cost.gold && wallet.shards >= cost.shards;
        const bonusPct = Math.round((rank - 1) * RANK_DAMAGE * 1000) / 10;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = `forge-${item.id}`;
        btn.className = `hero-card gear-card${maxed ? ' is-selected' : ''}`;
        btn.disabled = !affordable;

        const head = document.createElement('span');
        head.className = 'gear-card-head';
        head.appendChild(createPixelIcon(sprites.itemIcons[item.id]));
        const status = document.createElement('span');
        status.className = 'gear-card-status';
        status.textContent = maxed
          ? `Rank ${rank}/${MAX_RANK} · Maxed`
          : `Rank ${rank}/${MAX_RANK} → ${cost.gold}G + ${cost.shards} Shards`;
        head.appendChild(status);
        btn.appendChild(head);

        const name = document.createElement('span');
        name.className = 'hero-card-name';
        name.textContent = item.name;
        const desc = document.createElement('span');
        desc.className = 'gear-card-desc';
        desc.textContent = maxed
          ? `+${bonusPct}% weapon damage when equipped.`
          : `+${bonusPct}% now · Next rank: +${Math.round(rank * RANK_DAMAGE * 1000) / 10}% when equipped.`;
        btn.append(name, desc);

        wireMenuSound(sound, btn);
        btn.addEventListener('click', () => {
          const res = forgeUpgrade(item.id);
          if (!res.ok) return;
          sound.levelUp();
          engine.syncHubGear();
          draw(`forge-${item.id}`, `Tempered ${item.name} to Rank ${res.rank}/${MAX_RANK}.`);
        });
        grid.appendChild(btn);
      }
      panel.appendChild(grid);

      if (!owned.some((item) => item.id === shaping)) shaping = owned[0].id;
      panel.appendChild(
        buildBonuses(ctx, owned, shaping, (id) => {
          shaping = id;
          draw(`shape-${id}`);
        }, (bonusId, text) => {
          if (!addBonus(shaping, bonusId)) return;
          sound.levelUp();
          engine.syncHubGear();
          draw(`bonus-${bonusId}`, text);
        })
      );
    }

    const missing = usable.filter((it) => itemRank(it.id) === 0);
    if (missing.length > 0) {
      panel.appendChild(
        buildCrafting(ctx, missing, (item) => {
          if (!craftItem(item.id, hero)) return;
          sound.levelUp();
          engine.syncHubGear();
          shaping = item.id;
          const next = item.slot === 'weapon' ? ' Wear it from your gear chest.' : '';
          draw(`shape-${item.id}`, `Crafted ${item.name}.${next}`);
        })
      );
    }

    const done = createScreenButton(sound, {
      id: 'btn-hub-done',
      label: 'Done (Esc)',
      variant: 'secondary',
      isBack: true,
      onClick: onClose,
    });
    panel.appendChild(done);
    queueMicrotask(() => document.getElementById(focusId ?? 'btn-hub-done')?.focus({ preventScroll: true }));
  };

  draw();
  return panel;
}

export function renderMissionGateScreen(ctx: ScreenContext, onClose: () => void): HTMLElement {
  const { engine, sound } = ctx;
  const panel = createEmberPanel();
  const isCoop = engine.role !== 'solo';

  appendSectionHeader(panel, 'Mission Gate', {
    kicker: isCoop ? 'Co-op Party Expedition' : `Playing as ${WEAPONS[engine.selectedWeapon].heroName}`,
    sub: isCoop ? 'Everyone enters the mission together with their equipped gear.' : undefined,
  });

  if (isCoop && engine.roomCode) {
    const codeBox = document.createElement('div');
    codeBox.className = 'lobby-code-box';
    const codeSpan = document.createElement('span');
    codeSpan.className = 'lobby-code';
    codeSpan.textContent = engine.roomCode;
    const copyBtn = createScreenButton(sound, {
      label: 'Copy Code',
      variant: 'ghost',
      size: 'sm',
      showRunes: false,
      onClick: () => {
        void navigator.clipboard?.writeText(engine.roomCode);
        const lbl = copyBtn.querySelector('.ec-btn__label');
        if (lbl) lbl.textContent = 'Copied!';
        window.setTimeout(() => {
          if (lbl) lbl.textContent = 'Copy Code';
        }, 1200);
      },
    });
    codeBox.append(codeSpan, copyBtn);
    panel.appendChild(codeBox);

    const roster = document.createElement('div');
    roster.className = 'lobby-roster';
    for (const m of engine.lobbyMembers) {
      const card = document.createElement('div');
      card.className = 'lobby-slot';
      const left = document.createElement('div');
      left.className = 'lobby-slot-left';
      const dot = document.createElement('span');
      dot.className = 'lobby-dot';
      dot.style.background = PLAYER_ACCENTS[m.slot % PLAYER_ACCENTS.length];
      left.append(dot, createHeroPortrait(m.weaponId, 'portrait-mini'));
      const name = document.createElement('strong');
      name.textContent = `${m.name}${m.playerId === engine.localPlayerId ? ' (You)' : ''}`;
      left.appendChild(name);
      const right = document.createElement('span');
      right.className = 'lobby-badge';
      right.textContent = `${WEAPONS[m.weaponId].heroName} · ${weaponName(m.weaponId, m.gear)}${m.isHost ? ' · Host' : ''}`;
      card.append(left, right);
      roster.appendChild(card);
    }
    panel.appendChild(roster);
  }

  if (engine.role !== 'guest') {
    panel.appendChild(buildMissionPicker(ctx));
    {
      const ascRow = document.createElement('div');
      ascRow.className = 'ascension-row';
      const label = document.createElement('span');
      label.textContent = 'Difficulty:';
      ascRow.appendChild(label);
      for (const { level: lvl, name, tier } of TIERS) {
        const ab = document.createElement('button');
        ab.type = 'button';
        ab.className = `asc-btn${engine.selectedAscension === lvl ? ' is-active' : ''}`;
        ab.textContent = `Tier ${tier} · ${name}`;
        wireMenuSound(sound, ab);
        ab.addEventListener('click', () => engine.setAscensionLevel(lvl));
        ascRow.appendChild(ab);
      }
      panel.appendChild(ascRow);
    }
  } else {
    const mission = document.createElement('p');
    mission.className = 'section-sub';
    mission.textContent = `Selected Mission: ${missionName(engine.selectedMission)}`;
    panel.appendChild(mission);
    if (engine.selectedMission.kind !== 'descent') panel.appendChild(buildPlaceElements(engine.selectedMission.place));
  }

  const actions = document.createElement('div');
  actions.className = 'action-row';
  let focusTarget: HTMLButtonElement;
  if (engine.role !== 'guest') {
    const embark = createScreenButton(sound, {
      id: 'btn-embark',
      label: isCoop ? `Embark (${engine.lobbyMembers.length}/4)` : 'Embark',
      variant: 'primary',
      onClick: () => {
        onClose();
        engine.startNewRun();
      },
    });
    focusTarget = embark;
    actions.appendChild(embark);
  } else {
    const wait = document.createElement('span');
    wait.className = 'waiting-text';
    wait.textContent = 'Waiting for host to embark...';
    actions.appendChild(wait);
    focusTarget = createScreenButton(sound, {
      id: 'btn-hub-done',
      label: 'Close (Esc)',
      variant: 'ghost',
      isBack: true,
      onClick: onClose,
    });
    actions.appendChild(focusTarget);
  }

  if (engine.role !== 'guest') {
    actions.appendChild(
      createScreenButton(sound, {
        id: 'btn-hub-done',
        label: 'Stay in Hub (Esc)',
        variant: 'ghost',
        isBack: true,
        onClick: onClose,
      })
    );
  }
  panel.appendChild(actions);

  queueMicrotask(() => {
    if (!panel.contains(document.activeElement)) focusTarget.focus({ preventScroll: true });
  });
  return panel;
}
