import { COSMETICS } from '../../game/cryptMastery';
import { forgedSummary } from '../../game/forge';
import { GEAR_SLOTS, type GearSlot, getItem, type ItemDef, ITEMS, type ItemSource, starterWeaponKey } from '../../game/gear';
import { getSkill, skillsFor, SLOT_KEYS } from '../../game/skills';
import { skillIcon } from '../../game/skills/icons';
import { forgedOn, gearFor, getCryptMasteryState, loadoutsFor, masteryFor, ownsItem } from '../../game/stash';
import type { WeaponId } from '../../game/types';
import { WEAPON_LIST, WEAPONS } from '../../game/weapons';
import { createEmberPanel } from '../components';
import { appendSectionHeader, createPixelIcon, createScreenButton, ScreenContext } from './screenHelpers';
import { createTipButton, createTipCard, type Tip, zoomToWindow } from './tipCard';

const SLOT_NAMES: Record<GearSlot, string> = { weapon: 'Weapon', armour: 'Armour', charm: 'Charm' };
const SLOT_PLURALS: Record<GearSlot, string> = { weapon: 'Weapons', armour: 'Armour', charm: 'Charms' };
const SOURCE_HINT: Record<ItemSource, string> = {
  foundation: 'Make it at the Ember Forge.',
  warden: 'Drops from The Warden, or make it at the Ember Forge with Boss Hearts.',
  shade: 'Drops from The Shade, or make it at the Ember Forge with Boss Hearts.',
  seraph: 'Drops from The Seraph, or make it at the Ember Forge with Boss Hearts.',
};

type Tab = 'gear' | 'skills' | 'loadouts' | 'aura';

export function loadoutSummaryText(hero: WeaponId, wornWeapon: string | undefined, forged: Record<string, { foundation?: string; synergy?: string; ascension?: string }>): string {
  const weaponLabel = wornWeapon ? (getItem(wornWeapon)?.name ?? WEAPONS[hero].name) : WEAPONS[hero].name;
  const modCount = Object.values(forged).reduce((sum, f) => sum + (f.foundation ? 1 : 0) + (f.synergy ? 1 : 0) + (f.ascension ? 1 : 0), 0);
  return modCount > 0 ? `${weaponLabel} · ${modCount} Forge mod${modCount === 1 ? '' : 's'}` : weaponLabel;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** What a piece of gear is called in the tray. */
interface Piece {
  /** Forge key: an item id, or the starter weapon's. */
  key: string;
  /** What `wearItem` takes: an item id, or undefined for the starter weapon. */
  wear: string | undefined;
  name: string;
  desc: string;
  slot: GearSlot;
  icon: HTMLCanvasElement | undefined;
  owned: boolean;
  /** Where to get it, if not owned. */
  hint: string;
}

/**
 * The Stash: what a hero wears, casts and saves. Drawn like the Ember Altar: tabs, icon tiles, and a card on hover.
 * It is a layer over the current screen, so it works in the hub, the title screen and after a mission.
 */
export function renderGearScreen(ctx: ScreenContext, onClose: () => void): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const inHub = engine.room?.roomType === 'hub';
  const panel = createEmberPanel({ className: 'overlay--altar overlay--stash' });
  const tips = createTipCard(panel);
  const { card, hide: hideCard } = tips;
  zoomToWindow(ctx, panel);

  let tab: Tab = 'gear';
  let slotPicked = 0;
  let gearSlot: GearSlot = 'weapon';
  let editingSlot: number | null = null;
  /** Why the last click did nothing, shown on the card of what was clicked. */
  let refused = '';

  const draw = (focusId?: string): void => {
    const hero = engine.selectedWeapon;
    const gear = gearFor(hero);
    const scrolled = panel.querySelector('.altar-body')?.scrollTop ?? 0;
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((child) => child.remove());
    hideCard();

    appendSectionHeader(panel, inHub ? 'Stash' : 'Gear', { kicker: WEAPONS[hero].heroName });

    const button = (id: string, className: string, label: string, tip: (() => Tip) | null, onClick: () => void): HTMLButtonElement =>
      createTipButton(sound, tips, { id, className, label, tip, onClick, refusal: () => (id === focusId ? refused : '') });
    const tabRow = (cls: string, entries: readonly (readonly [string, string])[], current: string, pick: (id: string) => void, prefix: string): HTMLElement => {
      const row = el('div', `altar-tabs ${cls}`);
      for (const [id, label] of entries) {
        const btn = button(`${prefix}-${id}`, `altar-tab${current === id ? ' is-picked' : ''}`, label, null, () => pick(id));
        btn.textContent = label;
        btn.setAttribute('aria-pressed', String(current === id));
        row.appendChild(btn);
      }
      return row;
    };

    // Which hero, where the hub lets you change it.
    if (inHub) {
      panel.appendChild(
        tabRow(
          'stash-heroes',
          WEAPON_LIST.map((h) => [h.id, h.heroName] as const),
          hero,
          (id) => {
            engine.setSelectedWeapon(id as WeaponId);
            ctx.onHeroPreview?.();
            slotPicked = 0;
            editingSlot = null;
            draw(`stash-hero-${id}`);
          },
          'stash-hero'
        )
      );
    }
    panel.appendChild(
      tabRow(
        'stash-tabs',
        [
          ['gear', 'Gear'],
          ['skills', 'Skills'],
          ['loadouts', 'Loadouts'],
          ['aura', 'Aura'],
        ],
        tab,
        (id) => {
          tab = id as Tab;
          editingSlot = null;
          draw(`stash-tab-${id}`);
        },
        'stash-tab'
      )
    );

    const body = el('div', 'altar-body');
    const done = createScreenButton(sound, { id: 'btn-gear-done', label: 'Done (Esc)', variant: 'primary', isBack: true, onClick: onClose });
    panel.append(body, done, card);
    const settle = (): void => {
      body.scrollTop = scrolled;
      queueMicrotask(() => {
        document.getElementById(focusId ?? 'btn-gear-done')?.focus({ preventScroll: true });
        refused = '';
      });
    };
    const heading = (text: string): void => void body.appendChild(el('h3', 'gear-slot-title', text));
    const lead = (text: string): void => void body.appendChild(el('p', 'altar-empty', text));
    const tray = (): HTMLElement => {
      const grid = el('div', 'altar-tray');
      body.appendChild(grid);
      return grid;
    };

    // ------------------------------------------------------------------ Gear
    if (tab === 'gear') {
      const pieceOf = (item: ItemDef): Piece => ({
        key: item.id,
        wear: item.id,
        name: item.name,
        desc: item.desc,
        slot: item.slot,
        icon: sprites.itemIcons[item.id],
        owned: ownsItem(item.id),
        hint: SOURCE_HINT[item.source],
      });
      const starter: Piece = {
        key: starterWeaponKey(hero),
        wear: undefined,
        name: WEAPONS[hero].name,
        desc: WEAPONS[hero].desc,
        slot: 'weapon',
        icon: sprites.weaponIcons[hero],
        owned: true,
        hint: '',
      };
      const piecesFor = (slot: GearSlot): Piece[] => [
        ...(slot === 'weapon' ? [starter] : []),
        ...ITEMS.filter((item) => item.slot === slot && (!item.hero || item.hero === hero)).map(pieceOf),
      ];
      /** What is worn in a slot, if anything. */
      const wornIn = (slot: GearSlot): Piece | undefined => {
        const id = gear[slot];
        return id ? piecesFor(slot).find((piece) => piece.wear === id) : slot === 'weapon' ? starter : undefined;
      };
      const mods = (piece: Piece): string => forgedSummary(forgedOn(piece.key));
      const pips = (piece: Piece | undefined): HTMLElement => {
        const set = piece ? forgedOn(piece.key) : undefined;
        const row = el('span', 'forge-pips');
        for (const stage of ['foundation', 'synergy', 'ascension'] as const) row.appendChild(el('span', `forge-pip${set?.[stage] ? ' is-set' : ''}`));
        return row;
      };

      // What is worn in each of the three slots.
      const slots = el('div', 'altar-slots stash-slots');
      for (const slot of GEAR_SLOTS) {
        const worn = wornIn(slot);
        const tile = button(
          `stash-slot-${slot}`,
          `altar-slot${slot === gearSlot ? ' is-picked' : ''}`,
          `${SLOT_NAMES[slot]}: ${worn?.name ?? 'nothing'}`,
          () => ({
            title: worn?.name ?? `No ${SLOT_NAMES[slot].toLowerCase()}`,
            meta: worn ? `${SLOT_NAMES[slot]}${mods(worn) ? ` · ${mods(worn)}` : ''}` : SLOT_NAMES[slot],
            text: worn?.desc ?? `Nothing is worn here. Pick one from the list below.`,
            note: 'Click to change it.',
          }),
          () => {
            gearSlot = slot;
            draw(`stash-slot-${slot}`);
          }
        );
        tile.setAttribute('aria-pressed', String(slot === gearSlot));
        tile.append(
          el('span', 'altar-key', SLOT_NAMES[slot]),
          worn ? createPixelIcon(worn.icon, 'altar-icon') : el('span', 'altar-icon stash-empty'),
          pips(worn)
        );
        slots.appendChild(tile);
      }
      body.appendChild(slots);

      // The one picked: what it is, and what the Forge has done to it.
      const current = wornIn(gearSlot);
      const chosen = el('div', 'altar-chosen');
      const head = el('div', 'altar-chosen-head');
      const words = el('div', 'altar-chosen-words');
      words.append(
        el('div', 'altar-chosen-name', current?.name ?? `No ${SLOT_NAMES[gearSlot].toLowerCase()}`),
        el('div', 'altar-chosen-cost', current ? mods(current) || `${SLOT_NAMES[gearSlot]} · no Forge changes yet` : SLOT_NAMES[gearSlot])
      );
      if (current) head.appendChild(createPixelIcon(current.icon, 'altar-chosen-icon'));
      head.appendChild(words);
      chosen.append(head, el('p', 'altar-chosen-desc', current?.desc ?? 'Pick one from the list below.'));
      // The starter weapon is what a hero holds with nothing else; the others can be taken off.
      if (current && current.wear !== undefined) {
        const off = button(`stash-off-${gearSlot}`, 'altar-try stash-off', `Take off ${current.name}`, null, () => {
          engine.wearItem(gearSlot, undefined);
          draw(`stash-slot-${gearSlot}`);
        });
        off.textContent = gearSlot === 'weapon' ? 'Use starter' : 'Take off';
        chosen.appendChild(off);
      }
      body.appendChild(chosen);

      // Everything that fits this slot. What you don't have yet is dim, and says where to get it.
      heading(SLOT_PLURALS[gearSlot]);
      const grid = tray();
      for (const piece of piecesFor(gearSlot)) {
        const isWorn = current?.key === piece.key;
        const tile = button(
          `gear-${piece.wear ?? 'own'}`,
          `altar-tile${isWorn ? ' is-used' : piece.owned ? '' : ' is-unfit'}`,
          `${piece.name}${isWorn ? ', worn' : piece.owned ? '' : ', not owned'}`,
          () => ({
            title: piece.name,
            meta: `${SLOT_NAMES[piece.slot]}${mods(piece) ? ` · ${mods(piece)}` : ''}${piece.owned ? '' : ' · Not owned yet'}`,
            text: piece.desc,
            note: !piece.owned ? piece.hint : isWorn ? (piece.wear === undefined ? 'Worn.' : 'Worn. Click to take it off.') : 'Click to wear it.',
          }),
          () => {
            if (!piece.owned) {
              refused = piece.hint;
              sound.uiBack();
            } else engine.wearItem(piece.slot, isWorn ? undefined : piece.wear);
            draw(`gear-${piece.wear ?? 'own'}`);
          }
        );
        tile.setAttribute('aria-pressed', String(isWorn));
        tile.appendChild(createPixelIcon(piece.icon, 'altar-icon'));
        grid.appendChild(tile);
      }
      settle();
      return;
    }

    // ---------------------------------------------------------------- Skills
    if (tab === 'skills') {
      const mastery = masteryFor(hero);
      const skills = skillsFor(hero).filter((skill) => mastery.isUnlocked(skill.id));
      const kindOf = (kind: string): string => (kind === 'aura' ? 'Aura' : kind === 'buff' ? 'Buff' : 'Skill');

      const slots = el('div', 'altar-slots');
      gear.skills.forEach((id, slot) => {
        const skill = getSkill(id);
        if (!skill) return;
        const tile = button(
          `stash-key-${slot}`,
          `altar-slot${slot === slotPicked ? ' is-picked' : ''}`,
          `${SLOT_KEYS[slot]}: ${skill.name}`,
          () => ({ title: skill.name, meta: `On ${SLOT_KEYS[slot]} · ${kindOf(skill.kind)}`, text: skill.desc, note: 'Click to change what this key casts.' }),
          () => {
            slotPicked = slot;
            draw(`stash-key-${slot}`);
          }
        );
        tile.setAttribute('aria-pressed', String(slot === slotPicked));
        tile.append(el('span', 'altar-key', SLOT_KEYS[slot]), createPixelIcon(skillIcon(skill), 'altar-icon'));
        slots.appendChild(tile);
      });
      body.appendChild(slots);

      const current = getSkill(gear.skills[slotPicked]);
      if (current) {
        const chosen = el('div', 'altar-chosen');
        const head = el('div', 'altar-chosen-head');
        const words = el('div', 'altar-chosen-words');
        words.append(el('div', 'altar-chosen-name', current.name), el('div', 'altar-chosen-cost', `On ${SLOT_KEYS[slotPicked]} · ${kindOf(current.kind)}`));
        head.append(createPixelIcon(skillIcon(current), 'altar-chosen-icon'), words);
        chosen.append(head, el('p', 'altar-chosen-desc', current.desc));
        body.appendChild(chosen);
      }

      heading('Your skills');
      const grid = tray();
      for (const skill of skills) {
        const at = gear.skills.indexOf(skill.id);
        const tile = button(
          `gear-${skill.id}`,
          `altar-tile${at >= 0 ? ' is-used' : ''}`,
          skill.name,
          () => ({
            title: skill.name,
            meta: `${at >= 0 ? `On ${SLOT_KEYS[at]} · ` : ''}${kindOf(skill.kind)}`,
            text: skill.desc,
            note: at === slotPicked ? '' : `Click to put it on ${SLOT_KEYS[slotPicked]}.`,
          }),
          () => {
            engine.equipSkill(slotPicked, skill.id);
            draw(`gear-${skill.id}`);
          }
        );
        tile.appendChild(createPixelIcon(skillIcon(skill), 'altar-icon'));
        if (at >= 0) tile.appendChild(el('span', 'altar-badge', SLOT_KEYS[at]));
        grid.appendChild(tile);
      }
      lead('Gems go in at the Ember Altar, where new skills unlock.');
      settle();
      return;
    }

    // -------------------------------------------------------------- Loadouts
    if (tab === 'loadouts') {
      lead('Three saves per hero: gear, Forge changes, skills, gems, passives and Law. Click one to wear it.');
      const { slots, active } = loadoutsFor(hero);
      const bar = el('div', 'loadout-bar');
      slots.forEach((saved, idx) => {
        const row = el('div', `loadout-card${active === idx ? ' is-selected' : ''}${!saved ? ' is-empty' : ''}`);
        const main = button(
          `loadout-slot-${idx}`,
          'loadout-card__main',
          saved ? `${saved.name}${active === idx ? ', active' : ''}` : `Empty slot ${idx + 1}`,
          () => ({
            title: saved ? saved.name : `Slot ${idx + 1}`,
            meta: saved ? loadoutSummaryText(hero, saved.worn.weapon, saved.forged) : 'Empty',
            text: saved ? 'Skills, gems, passives, Law and gear, as you saved them.' : 'Saves what you have on now.',
            note: !saved ? 'Click to save your current setup here.' : active === idx ? 'In use.' : 'Click to wear it.',
          }),
          () => {
            if (saved) engine.applyLoadout(idx);
            else engine.saveLoadout(idx);
            editingSlot = null;
            draw(`loadout-slot-${idx}`);
          }
        );
        const top = el('span', 'loadout-card__top');
        top.append(el('span', 'hero-card-name', saved ? saved.name : `Slot ${idx + 1} · Empty`), el('span', 'gear-card-status', !saved ? 'Save' : active === idx ? 'Active' : ''));
        main.append(top, el('span', 'gear-card-desc', saved ? loadoutSummaryText(hero, saved.worn.weapon, saved.forged) : 'Click to save what you have now.'));
        row.appendChild(main);

        if (saved && editingSlot === idx) {
          const form = el('form', 'loadout-rename-form');
          const input = el('input', 'loadout-rename-input');
          input.type = 'text';
          input.maxLength = 24;
          input.value = saved.name;
          input.id = `loadout-rename-input-${idx}`;
          const ok = createScreenButton(sound, { label: 'OK', variant: 'primary', size: 'sm', showRunes: false });
          ok.type = 'submit';
          const cancel = createScreenButton(sound, {
            label: 'Cancel',
            variant: 'ghost',
            size: 'sm',
            showRunes: false,
            onClick: () => {
              editingSlot = null;
              draw(`loadout-slot-${idx}`);
            },
          });
          form.addEventListener('submit', (ev) => {
            ev.preventDefault();
            engine.renameLoadout(idx, input.value);
            editingSlot = null;
            draw(`loadout-slot-${idx}`);
          });
          form.append(input, ok, cancel);
          row.appendChild(form);
        } else if (saved) {
          const actions = el('div', 'loadout-card__actions');
          const small = (label: string, variant: 'secondary' | 'ghost', onClick: () => void): HTMLButtonElement =>
            createScreenButton(sound, { label, variant, size: 'sm', showRunes: false, onClick });
          actions.append(
            small('Save over', 'secondary', () => {
              engine.saveLoadout(idx);
              draw(`loadout-slot-${idx}`);
            }),
            small('Rename', 'ghost', () => {
              editingSlot = idx;
              draw(`loadout-rename-input-${idx}`);
            }),
            small('Clear', 'ghost', () => {
              engine.clearLoadout(idx);
              draw(`loadout-slot-${idx}`);
            })
          );
          row.appendChild(actions);
        }
        bar.appendChild(row);
      });
      body.appendChild(bar);
      settle();
      return;
    }

    // ------------------------------------------------------------------ Aura
    const { cosmetics, equippedCosmetic } = getCryptMasteryState();
    const wearing = equippedCosmetic[hero];
    lead(`Glowing auras for ${WEAPONS[hero].heroName}. Win Mastery Trials at the Mission Gate to unlock them. ${cosmetics.length} of ${COSMETICS.length} unlocked.`);
    const grid = el('div', 'forge-mods stash-auras');
    const aura = (id: string, name: string, color: string | undefined, open: boolean, tip: Tip, pick: () => void): void => {
      const on = (wearing ?? '') === id;
      const btn = button(`cosmetic-${id || 'none'}`, `forge-mod${on ? ' is-picked' : ''}${open ? '' : ' is-locked'}`, `${name}${on ? ', worn' : open ? '' : ', locked'}`, () => tip, () => {
        if (!open) {
          refused = tip.note ?? '';
          sound.uiBack();
        } else pick();
        draw(`cosmetic-${id || 'none'}`);
      });
      btn.setAttribute('aria-pressed', String(on));
      if (color) {
        const swatch = el('span', 'cosmetic-swatch');
        swatch.style.background = color;
        btn.appendChild(swatch);
      }
      btn.appendChild(el('span', 'forge-mod-name', name));
      grid.appendChild(btn);
    };
    aura('', 'None', undefined, true, { title: 'No aura', text: 'Plain, with no glow.', note: !wearing ? 'Worn.' : 'Click to turn it off.' }, () => engine.equipCosmetic(undefined));
    for (const cos of COSMETICS) {
      const open = cosmetics.includes(cos.id);
      aura(cos.id, cos.name, cos.color, open, { title: cos.name, meta: open ? 'Aura' : 'Locked', text: cos.desc, note: open ? (wearing === cos.id ? 'Worn. Click to turn it off.' : 'Click to wear it.') : 'Win a Mastery Trial to unlock it.' }, () =>
        engine.equipCosmetic(wearing === cos.id ? undefined : cos.id)
      );
    }
    body.appendChild(grid);
    settle();
  };
  draw();
  return panel;
}

