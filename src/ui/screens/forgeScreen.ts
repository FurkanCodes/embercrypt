import { FORGE } from '../../game/balance';
import { FORGE_STAGE_INFO, FORGE_STAGES, forgeUnlockCost, modsFor, type ForgeStage } from '../../game/forge';
import { canWear, GEAR_SLOTS, type GearSlot, ITEMS, type ItemDef, type ItemSource, starterWeaponKey } from '../../game/gear';
import { MATERIALS, type Materials } from '../../game/materials';
import {
  bossPityChance,
  bossPityFor,
  craftItem,
  forgedOn,
  getMaterials,
  ownsItem,
  selectForgeMod,
  unlockedModsFor,
  unlockForgeMod,
} from '../../game/stash';
import { WEAPONS } from '../../game/weapons';
import { createEmberPanel } from '../components';
import { appendSectionHeader, createPixelIcon, createScreenButton, materialChip, ScreenContext } from './screenHelpers';
import { createTipButton, createTipCard, type Tip, zoomToWindow } from './tipCard';

const SOURCE_NAMES: Record<ItemSource, string> = {
  foundation: 'Foundation gear',
  warden: 'The Warden',
  shade: 'The Shade',
  seraph: 'The Seraph',
};

const SLOT_NAMES: Record<GearSlot, string> = { weapon: 'Weapon', armour: 'Armour', charm: 'Charm' };

/** Short names for the three stages, in the order they are drawn. */
const STAGE_NAMES: Record<ForgeStage, string> = { foundation: 'I · Foundation', synergy: 'II · Synergy', ascension: 'III · Ascension' };

/** Something the hero can forge: the starter weapon, or a piece of gear they own. */
interface Piece {
  key: string;
  name: string;
  slot: GearSlot;
  desc: string;
  /** The small words under its name. */
  kind: string;
  icon: HTMLCanvasElement | undefined;
}

/** "20 Ember Dust, 6 Crypt Iron" */
function costText(cost: Materials): string {
  return MATERIALS.filter(({ id }) => cost[id])
    .map(({ id, name }) => `${cost[id]} ${name}`)
    .join(', ');
}

/** What is still missing to pay `cost`, or '' if it can be paid. */
function shortBy(cost: Materials, have: Materials): string {
  return MATERIALS.filter(({ id }) => (have[id] ?? 0) < (cost[id] ?? 0))
    .map(({ id, name }) => `${(cost[id] ?? 0) - (have[id] ?? 0)} ${name}`)
    .join(', ');
}

/** The Ember Forge: pick a piece of gear, then pick what each of its three stages does. */
export function renderForgeScreen(ctx: ScreenContext, onClose: () => void): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--altar overlay--forge' });
  const tips = createTipCard(panel);
  const { card, hide: hideCard } = tips;
  let tab: 'modify' | 'craft' = 'modify';
  /** The key of the piece whose stages are open. */
  let shaping = '';
  /** What the last click did, or why it did nothing. */
  let notice = '';
  let refused = '';
  zoomToWindow(ctx, panel);

  const draw = (focusId?: string): void => {
    const hero = engine.selectedWeapon;
    const have = getMaterials();
    const scrolled = panel.querySelector('.altar-body')?.scrollTop ?? 0;
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((child) => child.remove());
    hideCard();

    // Starter weapon first, then what the hero owns: weapons, armour, charms.
    const owned = ITEMS.filter((it) => canWear(it, it.slot, hero) && ownsItem(it.id)).sort(
      (a, b) => GEAR_SLOTS.indexOf(a.slot) - GEAR_SLOTS.indexOf(b.slot)
    );
    const pieces: Piece[] = [
      { key: starterWeaponKey(hero), name: WEAPONS[hero].name, slot: 'weapon', desc: WEAPONS[hero].desc, kind: 'Starter weapon', icon: sprites.weaponIcons[hero] },
      ...owned.map((it) => ({ key: it.id, name: it.name, slot: it.slot, desc: it.desc, kind: SLOT_NAMES[it.slot], icon: sprites.itemIcons[it.id] })),
    ];
    if (!pieces.some((piece) => piece.key === shaping)) shaping = pieces[0].key;
    const missing = ITEMS.filter((it) => canWear(it, it.slot, hero) && !ownsItem(it.id));

    appendSectionHeader(panel, 'Ember Forge', { kicker: WEAPONS[hero].heroName });

    // What there is to spend.
    const mats = document.createElement('div');
    mats.className = 'forge-mats';
    for (const material of MATERIALS) mats.appendChild(materialChip(material, String(have[material.id] ?? 0), 'forge-mat'));

    const button = (id: string, className: string, label: string, tip: (() => Tip) | null, onClick: () => void): HTMLButtonElement =>
      createTipButton(sound, tips, { id, className, label, tip, onClick, refusal: () => (id === focusId ? refused : '') });

    const tabs = document.createElement('div');
    tabs.className = 'altar-tabs forge-tabs';
    const tabNames = [
      ['modify', 'Modify'],
      ['craft', missing.length ? `Craft · ${missing.length} to make` : 'Craft'],
    ] as const;
    for (const [id, label] of tabNames) {
      const btn = button(`forge-tab-${id}`, `altar-tab${tab === id ? ' is-picked' : ''}`, label, null, () => {
        tab = id;
        notice = '';
        draw(`forge-tab-${id}`);
      });
      btn.textContent = label;
      btn.setAttribute('aria-pressed', String(tab === id));
      tabs.appendChild(btn);
    }

    const body = document.createElement('div');
    body.className = 'altar-body';
    const done = createScreenButton(sound, { id: 'btn-hub-done', label: 'Done (Esc)', variant: 'primary', isBack: true, onClick: onClose });
    panel.append(mats, tabs, body, done, card);
    const settle = (): void => {
      body.scrollTop = scrolled;
      queueMicrotask(() => {
        document.getElementById(focusId ?? 'btn-hub-done')?.focus({ preventScroll: true });
        refused = '';
      });
    };

    const title = (text: string): HTMLElement => {
      const head = document.createElement('h3');
      head.className = 'gear-slot-title';
      head.textContent = text;
      return head;
    };
    const trayOf = (heading: string): HTMLElement => {
      body.appendChild(title(heading));
      const grid = document.createElement('div');
      grid.className = 'altar-tray';
      body.appendChild(grid);
      return grid;
    };
    if (notice) {
      const line = document.createElement('p');
      line.className = 'forge-notice';
      line.textContent = notice;
      body.appendChild(line);
    }

    // ---- Craft: gear the hero doesn't own yet. ----
    if (tab === 'craft') {
      if (!missing.length) {
        body.appendChild(Object.assign(document.createElement('p'), { className: 'altar-empty', textContent: `${WEAPONS[hero].heroName} has every piece of gear.` }));
        settle();
        return;
      }
      body.appendChild(
        Object.assign(document.createElement('p'), { className: 'altar-empty', textContent: 'Make gear from materials. Boss gear also drops from its boss.' })
      );
      const groups: [string, ItemDef[]][] = [
        ['Foundation gear', missing.filter((it) => it.source === 'foundation')],
        ['Boss gear', missing.filter((it) => it.source !== 'foundation')],
      ];
      for (const [heading, items] of groups) {
        if (!items.length) continue;
        const grid = trayOf(heading);
        for (const item of items) {
          const cost = FORGE.craft[item.source === 'foundation' ? 'foundation' : 'boss'][item.slot];
          const short = shortBy(cost, have);
          const boss = item.source !== 'foundation';
          const drop = boss ? ` · ${Math.round(bossPityChance(item.source as Exclude<ItemSource, 'foundation'>) * 100)}% to drop (${bossPityFor(item.source as Exclude<ItemSource, 'foundation'>)}/4 kills)` : '';
          const tile = button(
            `craft-${item.id}`,
            `altar-tile${short ? ' is-unfit' : ''}`,
            `${item.name}, ${short ? 'short of materials' : 'can be made'}`,
            () => ({
              title: item.name,
              meta: `${SLOT_NAMES[item.slot]} · ${SOURCE_NAMES[item.source]}${drop}`,
              text: item.desc,
              note: short ? `Costs ${costText(cost)}. Short by ${short}.` : `Click to make it. Costs ${costText(cost)}.`,
            }),
            () => {
              if (!craftItem(item.id, hero)) {
                refused = `Short by ${short || 'materials'}.`;
                sound.uiBack();
                return draw(`craft-${item.id}`);
              }
              sound.levelUp();
              engine.syncHubGear();
              shaping = item.id;
              tab = 'modify';
              notice = `Made ${item.name}.${item.slot === 'weapon' ? ' Wear it from your gear chest.' : ''}`;
              draw(`forge-piece-${item.id}`);
            }
          );
          tile.appendChild(createPixelIcon(sprites.itemIcons[item.id], 'altar-icon'));
          grid.appendChild(tile);
        }
      }
      settle();
      return;
    }

    // ---- Modify: the pieces, then the stages of the one picked. ----
    const forged = (key: string) => forgedOn(key);
    const tray = trayOf('Your gear');
    for (const piece of pieces) {
      const set = forged(piece.key);
      const tile = button(
        `forge-piece-${piece.key}`,
        `altar-tile forge-piece${piece.key === shaping ? ' is-used' : ''}`,
        `${piece.name}${piece.key === shaping ? ', open' : ''}`,
        () => ({
          title: piece.name,
          meta: piece.kind,
          text: piece.desc,
          note: piece.key === shaping ? '' : 'Click to change what it does.',
        }),
        () => {
          shaping = piece.key;
          notice = '';
          draw(`forge-piece-${piece.key}`);
        }
      );
      tile.setAttribute('aria-pressed', String(piece.key === shaping));
      const pips = document.createElement('span');
      pips.className = 'forge-pips';
      for (const stage of FORGE_STAGES) pips.appendChild(Object.assign(document.createElement('span'), { className: `forge-pip${set?.[stage] ? ' is-set' : ''}` }));
      tile.append(createPixelIcon(piece.icon, 'altar-icon'), pips);
      tray.appendChild(tile);
    }

    const piece = pieces.find((p) => p.key === shaping)!;
    const active = forged(piece.key);
    const unlocked = new Set(unlockedModsFor(piece.key));
    const chosen = document.createElement('div');
    chosen.className = 'altar-chosen';
    const head = document.createElement('div');
    head.className = 'altar-chosen-head';
    const words = document.createElement('div');
    words.className = 'altar-chosen-words';
    const stagesSet = FORGE_STAGES.filter((stage) => active?.[stage]).length;
    words.append(
      Object.assign(document.createElement('div'), { className: 'altar-chosen-name', textContent: piece.name }),
      Object.assign(document.createElement('div'), { className: 'altar-chosen-cost', textContent: `${piece.kind} · ${stagesSet} of 3 stages set` })
    );
    head.append(createPixelIcon(piece.icon, 'altar-chosen-icon'), words);
    chosen.append(head, Object.assign(document.createElement('p'), { className: 'altar-chosen-desc', textContent: piece.desc }));

    for (const stage of FORGE_STAGES) {
      const cost = forgeUnlockCost(piece.slot, stage);
      const mods = modsFor(piece.slot, stage, piece.key);
      const locked = mods.filter((mod) => !unlocked.has(mod.id)).length;
      const row = document.createElement('div');
      row.className = 'forge-stage-head';
      row.append(
        Object.assign(document.createElement('span'), { className: 'forge-stage-name', textContent: STAGE_NAMES[stage] }),
        Object.assign(document.createElement('span'), { className: 'forge-stage-sub', textContent: FORGE_STAGE_INFO[stage].sub })
      );
      chosen.appendChild(row);

      const grid = document.createElement('div');
      grid.className = 'forge-mods';
      for (const mod of mods) {
        const isUnlocked = unlocked.has(mod.id);
        const isOn = active?.[stage] === mod.id;
        const short = isUnlocked ? '' : shortBy(cost, have);
        const note = isOn
          ? 'Equipped. Click to take it off.'
          : isUnlocked
            ? 'Unlocked. Click to equip it. Switching is free.'
            : short
              ? `Locked. Unlocking costs ${costText(cost)}. Short by ${short}.`
              : `Locked. Click to unlock and equip it for ${costText(cost)}. You only pay once.`;
        const btn = button(
          `forge-mod-${mod.id}`,
          `forge-mod${isOn ? ' is-picked' : ''}${isUnlocked ? '' : ' is-locked'}${short ? ' is-poor' : ''}`,
          `${mod.name}${isOn ? ', equipped' : isUnlocked ? '' : ', locked'}`,
          () => ({ title: mod.name, meta: `${STAGE_NAMES[stage]} · ${isOn ? 'Equipped' : isUnlocked ? 'Unlocked' : 'Locked'}`, text: mod.desc, note }),
          () => {
            if (isOn) {
              if (!selectForgeMod(piece.key, hero, stage, undefined)) return;
              sound.uiBack();
              notice = `${mod.name} taken off.`;
            } else if (isUnlocked) {
              if (!selectForgeMod(piece.key, hero, stage, mod.id)) return;
              sound.uiConfirm();
              notice = '';
            } else {
              if (!unlockForgeMod(piece.key, hero, mod.id)) {
                refused = note;
                sound.uiBack();
                return draw(`forge-mod-${mod.id}`);
              }
              sound.levelUp();
              notice = `${mod.name} unlocked and equipped.`;
            }
            engine.syncHubGear();
            draw(`forge-mod-${mod.id}`);
          }
        );
        btn.setAttribute('aria-pressed', String(isOn));
        btn.appendChild(Object.assign(document.createElement('span'), { className: 'forge-mod-name', textContent: mod.name }));
        grid.appendChild(btn);
      }
      chosen.appendChild(grid);

      // The price is the same for each in a stage, so it is said once.
      if (locked) {
        const price = document.createElement('div');
        price.className = 'forge-price';
        price.appendChild(Object.assign(document.createElement('span'), { className: 'forge-price-label', textContent: 'Unlock once:' }));
        for (const material of MATERIALS) {
          const count = cost[material.id];
          if (!count) continue;
          const chip = materialChip(material, String(count), 'forge-mat');
          if ((have[material.id] ?? 0) < count) chip.classList.add('is-short');
          price.appendChild(chip);
        }
        chosen.appendChild(price);
      }
    }
    body.appendChild(chosen);
    settle();
  };
  draw();
  return panel;
}
