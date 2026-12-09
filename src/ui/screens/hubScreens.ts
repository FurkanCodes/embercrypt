import type { ItemDef, ItemSource } from '../../game/gear';
import {
  FORGE_STAGE_INFO,
  FORGE_STAGES,
  forgedSummary,
  forgeUnlockCost,
  modsFor,
} from '../../game/forge';
import { MATERIALS } from '../../game/materials';
import { FORGE, TIERS } from '../../game/balance';
import { canWear, ITEMS, itemSlotForKey, starterWeaponKey, weaponName } from '../../game/gear';
import { missionName } from '../../game/missions';
import { GATE_MODIFIERS, gateRewardMult, readModifiers, TRIALS } from '../../game/cryptMastery';
import {
  bossPityChance,
  bossPityFor,
  buyDustBundle,
  buyHubMerchantItem,
  craftItem,
  DUST_BUNDLE,
  forgedOn,
  getCryptMasteryState,
  getHubMerchantStock,
  getMaterials,
  getWallet,
  loadoutsFor,
  MERCHANT_REFRESH_COST,
  merchantPrice,
  ownsItem,
  rerollMerchantStock,
  selectForgeMod,
  unlockedModsFor,
  unlockForgeMod,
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

const SOURCE_NAMES: Record<ItemSource, string> = {
  foundation: 'Foundation Gear',
  warden: 'The Warden',
  shade: 'The Shade',
  seraph: 'The Seraph',
};

function buildWalletBar(): HTMLElement {
  const wallet = getWallet();
  const bar = document.createElement('div');
  bar.className = 'wallet-bar';
  const gold = document.createElement('span');
  gold.className = 'wallet-pill wallet-pill--gold';
  gold.append(clonePixelIcon('coin'), document.createTextNode(`Gold: ${wallet.gold}G`));
  bar.append(gold);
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
      status.textContent = `New ${item.slot} · ${price}G`;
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
        draw('btn-hub-done', `Bought ${bought.item.name}.`);
      });
      grid.appendChild(btn);
    }

    const bundleBtn = document.createElement('button');
    bundleBtn.type = 'button';
    bundleBtn.id = 'hub-buy-dust';
    bundleBtn.className = 'hero-card gear-card';
    bundleBtn.disabled = wallet.gold < DUST_BUNDLE.gold;
    const bHead = document.createElement('span');
    bHead.className = 'gear-card-head';
    bHead.appendChild(createPixelIcon(sprites.materialDrops.dust));
    const bStatus = document.createElement('span');
    bStatus.className = 'gear-card-status';
    bStatus.textContent = `${DUST_BUNDLE.gold}G`;
    bHead.appendChild(bStatus);
    bundleBtn.appendChild(bHead);
    const bName = document.createElement('span');
    bName.className = 'hero-card-name';
    bName.textContent = `${DUST_BUNDLE.dust} Ember Dust`;
    const bDesc = document.createElement('span');
    bDesc.className = 'gear-card-desc';
    bDesc.textContent = 'Refined forge cinder for crafting gear and Stage I modifiers.';
    bundleBtn.append(bName, bDesc);
    wireMenuSound(sound, bundleBtn);
    bundleBtn.addEventListener('click', () => {
      if (!buyDustBundle()) return;
      sound.buyItem();
      draw('hub-buy-dust', `Bought ${DUST_BUNDLE.dust} Ember Dust.`);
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

/** Horizontal 3-stage modifier picker for the selected item (or starter weapon). */
function buildForgeStages(
  { sound }: ScreenContext,
  tabs: { key: string; name: string }[],
  shaping: string,
  choose: (itemKey: string) => void,
  onUnlock: (modId: string, name: string) => void,
  onSelect: (stage: (typeof FORGE_STAGES)[number], modId: string | undefined, label: string) => void
): HTMLElement {
  const box = document.createElement('div');
  box.className = 'finds';
  const title = document.createElement('h3');
  title.className = 'gear-slot-title';
  title.textContent = 'Ember Forge · Unlock once, switch freely between configurations';
  const items = document.createElement('div');
  items.className = 'ascension-row';
  for (const tab of tabs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `shape-${tab.key}`;
    btn.className = `asc-btn${tab.key === shaping ? ' is-active' : ''}`;
    btn.textContent = tab.name;
    wireMenuSound(sound, btn);
    btn.addEventListener('click', () => choose(tab.key));
    items.appendChild(btn);
  }
  box.append(title, items);

  const slot = itemSlotForKey(shaping);
  if (!slot) return box;
  const active = forgedOn(shaping);
  const summary = forgedSummary(active);
  if (summary) {
    const activeLine = document.createElement('p');
    activeLine.className = 'section-sub';
    activeLine.textContent = `Active configuration: ${summary}`;
    box.appendChild(activeLine);
  }

  const unlocked = new Set(unlockedModsFor(shaping));
  const materials = getMaterials();

  for (const stage of FORGE_STAGES) {
    const info = FORGE_STAGE_INFO[stage];
    const stageHead = document.createElement('h3');
    stageHead.className = 'gear-slot-title';
    stageHead.textContent = `${info.label} · ${info.sub}`;
    box.appendChild(stageHead);

    const grid = document.createElement('div');
    grid.className = 'gear-grid';
    const cost = forgeUnlockCost(slot, stage);
    const affordable = !MATERIALS.some(({ id }) => (materials[id] ?? 0) < (cost[id] ?? 0));

    for (const mod of modsFor(slot, stage, shaping)) {
      const isUnlocked = unlocked.has(mod.id);
      const isEquipped = active?.[stage] === mod.id;
      const card = document.createElement('button');
      card.type = 'button';
      card.id = `forge-mod-${mod.id}`;
      card.className = `hero-card gear-card${isEquipped ? ' is-selected' : ''}`;
      card.disabled = !isUnlocked && !affordable;

      const status = document.createElement('span');
      status.className = 'gear-card-status';
      status.textContent = isEquipped
        ? 'Equipped · Click to Clear'
        : isUnlocked
          ? 'Unlocked · Switch (Free)'
          : 'Unlock';
      const name = document.createElement('span');
      name.className = 'hero-card-name';
      name.textContent = mod.name;
      const desc = document.createElement('span');
      desc.className = 'gear-card-desc';
      desc.textContent = mod.desc;
      card.append(status, name, desc);

      if (!isUnlocked) {
        const price = document.createElement('span');
        price.className = 'forge-price';
        for (const material of MATERIALS) {
          const count = cost[material.id];
          if (count) price.appendChild(materialChip(material, `${count}`, 'pause-relic-chip'));
        }
        card.appendChild(price);
      }

      wireMenuSound(sound, card);
      card.addEventListener('click', () => {
        if (isEquipped) onSelect(stage, undefined, `Cleared ${mod.name}.`);
        else if (isUnlocked) onSelect(stage, mod.id, `Equipped ${mod.name}.`);
        else onUnlock(mod.id, `Unlocked & equipped ${mod.name}.`);
      });
      grid.appendChild(card);
    }
    box.appendChild(grid);
  }
  return box;
}

/** Missing items craftable from materials (Foundation gear + direct Boss Heart crafting). */
function buildCrafting(
  { sprites, sound }: ScreenContext,
  heading: string,
  missing: ItemDef[],
  craft: (item: ItemDef) => void
): HTMLElement {
  const box = document.createElement('div');
  box.className = 'finds';
  const title = document.createElement('h3');
  title.className = 'gear-slot-title';
  title.textContent = heading;
  const materials = getMaterials();
  const grid = document.createElement('div');
  grid.className = 'gear-grid';
  for (const item of missing) {
    const cost = FORGE.craft[item.source === 'foundation' ? 'foundation' : 'boss'][item.slot];
    const card = document.createElement('button');
    card.type = 'button';
    card.id = `craft-${item.id}`;
    card.className = 'hero-card gear-card';
    card.disabled = MATERIALS.some(({ id }) => (materials[id] ?? 0) < (cost[id] ?? 0));
    const head = document.createElement('span');
    head.className = 'gear-card-head';
    const slot = document.createElement('span');
    slot.className = 'gear-card-status';
    if (item.source === 'foundation') {
      slot.textContent = `${item.slot} · Foundation`;
    } else {
      const pct = Math.round(bossPityChance(item.source) * 100);
      const kills = bossPityFor(item.source);
      slot.textContent = `${SOURCE_NAMES[item.source]} · Drop ${pct}% (${kills}/4)`;
    }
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
  const { engine, sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--gear' });
  /** The item (or starter weapon key) whose 3-stage Forge is open. */
  let shaping = '';

  const draw = (focusId?: string, note?: string): void => {
    const hero = engine.selectedWeapon;
    const usable = ITEMS.filter((it) => canWear(it, it.slot, hero));
    const owned = usable.filter((it) => ownsItem(it.id));
    const starterKey = starterWeaponKey(hero);
    const tabs = [{ key: starterKey, name: `${WEAPONS[hero].name} (Starter)` }, ...owned.map((it) => ({ key: it.id, name: it.name }))];

    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((el) => el.remove());
    appendSectionHeader(panel, 'Ember Forge', {
      kicker: WEAPONS[hero].heroName,
      sub: note ?? 'Single-copy equipment · Unlock modifiers once with materials, switch freely at any time.',
    });
    panel.appendChild(buildWalletBar());

    if (!tabs.some((tab) => tab.key === shaping)) shaping = tabs[0].key;
    panel.appendChild(
      buildForgeStages(
        ctx,
        tabs,
        shaping,
        (key) => {
          shaping = key;
          draw(`shape-${key}`);
        },
        (modId, msg) => {
          if (!unlockForgeMod(shaping, hero, modId)) return;
          sound.levelUp();
          engine.syncHubGear();
          draw(`forge-mod-${modId}`, msg);
        },
        (stage, modId, msg) => {
          if (!selectForgeMod(shaping, hero, stage, modId)) return;
          sound.uiConfirm();
          engine.syncHubGear();
          draw(modId ? `forge-mod-${modId}` : `shape-${shaping}`, msg);
        }
      )
    );

    const missing = usable.filter((it) => !ownsItem(it.id));
    const foundationMissing = missing.filter((it) => it.source === 'foundation');
    const bossMissing = missing.filter((it) => it.source !== 'foundation');
    const onCraft = (item: ItemDef): void => {
      if (!craftItem(item.id, hero)) return;
      sound.levelUp();
      engine.syncHubGear();
      shaping = item.id;
      const next = item.slot === 'weapon' ? ' Equip it from your gear chest.' : '';
      draw(`shape-${item.id}`, `Crafted ${item.name}.${next}`);
    };
    if (foundationMissing.length > 0) {
      panel.appendChild(buildCrafting(ctx, 'Craft Foundation Gear · from Ember Dust & Crypt Iron', foundationMissing, onCraft));
    }
    if (bossMissing.length > 0) {
      panel.appendChild(buildCrafting(ctx, 'Targeted Boss Catalog · Drop from bosses or craft with Boss Hearts', bossMissing, onCraft));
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

  const draw = (focusId?: string): void => {
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((el) => el.remove());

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

    // 1-click Loadout Switcher for the active hero
    {
      const { slots, active } = loadoutsFor(engine.selectedWeapon);
      const savedAny = slots.some(Boolean);
      const row = document.createElement('div');
      row.className = 'ascension-row gate-loadouts';
      const label = document.createElement('span');
      label.textContent = 'Loadout:';
      row.appendChild(label);
      if (savedAny) {
        slots.forEach((saved, idx) => {
          if (!saved) return;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.id = `gate-loadout-${idx}`;
          btn.className = `asc-btn${active === idx ? ' is-active' : ''}`;
          btn.textContent = saved.name;
          wireMenuSound(sound, btn);
          btn.addEventListener('click', () => {
            engine.applyLoadout(idx);
            draw(btn.id);
          });
          row.appendChild(btn);
        });
      } else {
        const quickSave = document.createElement('button');
        quickSave.type = 'button';
        quickSave.id = 'gate-loadout-save';
        quickSave.className = 'asc-btn';
        quickSave.textContent = 'Save Current to Slot 1';
        wireMenuSound(sound, quickSave);
        quickSave.addEventListener('click', () => {
          engine.saveLoadout(0);
          draw('gate-loadout-0');
        });
        row.appendChild(quickSave);
        const hint = document.createElement('span');
        hint.className = 'gear-card-desc';
        hint.textContent = 'Manage all 3 slots at the Gear Chest.';
        row.appendChild(hint);
      }
      panel.appendChild(row);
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
          ab.addEventListener('click', () => {
            engine.setAscensionLevel(lvl);
            draw();
          });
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

    // Crypt Mastery · Mix-and-Match Gate Modifiers
    {
      const activeMods = readModifiers(engine.selectedMission.modifiers);
      const { trials } = getCryptMasteryState();
      const box = document.createElement('div');
      box.className = 'finds';
      const title = document.createElement('h3');
      title.className = 'gear-slot-title';
      const bonusPct = Math.round((gateRewardMult(activeMods) - 1) * 100);
      title.textContent = `Crypt Mastery · Gate Modifiers (+${bonusPct}% Forge Mats · ${trials.length}/${TRIALS.length} Trials)`;
      box.appendChild(title);

      const grid = document.createElement('div');
      grid.className = 'modifier-grid';
      for (const mod of GATE_MODIFIERS) {
        const on = activeMods.includes(mod.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = `gate-mod-${mod.id}`;
        btn.className = `asc-btn modifier-chip${on ? ' is-active' : ''}`;
        btn.title = mod.desc;
        btn.disabled = engine.role === 'guest';
        btn.textContent = `${mod.name} (+${Math.round(mod.rewardBonus * 100)}%)`;
        wireMenuSound(sound, btn);
        btn.addEventListener('click', () => {
          engine.toggleGateModifier(mod.id);
          draw(btn.id);
        });
        grid.appendChild(btn);
      }
      box.appendChild(grid);

      const hint = document.createElement('p');
      hint.className = 'gear-card-desc';
      hint.textContent =
        activeMods.length > 0
          ? activeMods.map((id) => `${GATE_MODIFIERS.find((m) => m.id === id)?.name}: ${GATE_MODIFIERS.find((m) => m.id === id)?.desc}`).join(' · ')
          : 'Optional endgame challenges. Stack any modifiers across Last Stand, Boss Hunt, or Descent for extra Forge Materials.';
      box.appendChild(hint);
      panel.appendChild(box);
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
      if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
      else if (!panel.contains(document.activeElement)) focusTarget.focus({ preventScroll: true });
    });
  };

  draw();
  return panel;
}
