import { GearSlot, GEAR_SLOTS, getItem, ITEMS, ItemSource, starterWeaponKey } from '../../game/gear';
import { getSkill, skillsFor, SLOT_KEYS } from '../../game/skills';
import { skillIcon } from '../../game/skills/icons';
import { COSMETICS } from '../../game/cryptMastery';
import { forgedSummary } from '../../game/forge';
import { forgedOn, gearFor, getCryptMasteryState, loadoutsFor, ownsItem } from '../../game/stash';
import { WEAPONS } from '../../game/weapons';
import type { WeaponId } from '../../game/types';
import { createEmberPanel } from '../components';
import { appendSectionHeader, buildCompactHeroSwitcher, createPixelIcon, createScreenButton, ScreenContext, wireMenuSound } from './screenHelpers';

const SLOT_NAMES: Record<GearSlot, string> = { weapon: 'Weapon', armour: 'Armour', charm: 'Charm' };
const SOURCE_HINT: Record<ItemSource, string> = {
  foundation: 'Craft at Ember Forge',
  warden: 'Drops from The Warden · Forge with Boss Hearts',
  shade: 'Drops from The Shade · Forge with Boss Hearts',
  seraph: 'Drops from The Seraph · Forge with Boss Hearts',
};

interface Card {
  id: string;
  icon: HTMLCanvasElement | undefined;
  name: string;
  desc: string;
  owned?: boolean;
  missingNote?: string;
  /** Shown beside the icon. */
  note?: string;
  worn: boolean;
  onPick: () => void;
}

function buildCard({ sound }: ScreenContext, card: Card): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = `gear-${card.id}`;
  const missing = card.owned === false;
  btn.className = `hero-card gear-card${card.worn ? ' is-selected' : ''}${missing ? ' is-missing' : ''}`;
  btn.disabled = missing;
  btn.setAttribute('aria-pressed', String(card.worn));

  const head = document.createElement('span');
  head.className = 'gear-card-head';
  head.appendChild(createPixelIcon(card.icon));
  const status = document.createElement('span');
  status.className = 'gear-card-status';
  status.textContent = missing ? (card.missingNote ?? 'Not owned yet') : card.note ?? (card.worn ? 'Equipped' : '');
  head.appendChild(status);
  btn.appendChild(head);

  for (const [cls, text] of [['hero-card-name', card.name], ['gear-card-desc', card.desc]]) {
    const line = document.createElement('span');
    line.className = cls;
    line.textContent = text;
    btn.appendChild(line);
  }
  wireMenuSound(sound, btn);
  btn.addEventListener('click', card.onPick);
  return btn;
}

function loadoutSummaryText(hero: WeaponId, wornWeapon: string | undefined, forged: Record<string, { foundation?: string; synergy?: string; ascension?: string }>): string {
  const weaponLabel = wornWeapon ? (getItem(wornWeapon)?.name ?? WEAPONS[hero].name) : WEAPONS[hero].name;
  const modCount = Object.values(forged).reduce(
    (sum, f) => sum + (f.foundation ? 1 : 0) + (f.synergy ? 1 : 0) + (f.ascension ? 1 : 0),
    0
  );
  return modCount > 0 ? `${weaponLabel} · ${modCount} Forge mod${modCount === 1 ? '' : 's'}` : weaponLabel;
}

/** A layer over the current screen, like settings, so it works in the lobby and after a mission. */
export function renderGearScreen(ctx: ScreenContext, onClose: () => void): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const inHub = engine.room?.roomType === 'hub';
  const panel = createEmberPanel({ className: 'overlay--gear' });

  let slotPicked = 0;
  let editingSlot: number | null = null;
  const draw = (focusId?: string): void => {
    const hero = engine.selectedWeapon;
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((el) => el.remove());
    const gear = gearFor(hero);
    appendSectionHeader(panel, inHub ? 'Stash & Gear' : 'Gear', {
      kicker: WEAPONS[hero].heroName,
      sub: 'Single-copy gear · Unlock modifiers once at the Ember Forge and switch freely between builds.',
    });
    if (inHub) {
      const switcher = buildCompactHeroSwitcher(ctx);
      switcher.addEventListener('click', (ev) => {
        if ((ev.target as HTMLElement).closest('button')) {
          editingSlot = null;
          queueMicrotask(() => draw());
        }
      });
      panel.appendChild(switcher);
    }

    // Saved Loadouts (3 slots per hero)
    {
      const { slots, active } = loadoutsFor(hero);
      const secTitle = document.createElement('h3');
      secTitle.className = 'gear-slot-title';
      secTitle.textContent = 'Saved Loadouts · 3 Slots per Hero';
      const bar = document.createElement('div');
      bar.className = 'loadout-bar';

      slots.forEach((saved, idx) => {
        const card = document.createElement('div');
        card.className = `loadout-card${active === idx ? ' is-selected' : ''}${!saved ? ' is-empty' : ''}`;

        const mainBtn = document.createElement('button');
        mainBtn.type = 'button';
        mainBtn.id = `loadout-slot-${idx}`;
        mainBtn.className = 'loadout-card__main';

        const top = document.createElement('span');
        top.className = 'loadout-card__top';
        const titleEl = document.createElement('span');
        titleEl.className = 'hero-card-name';
        titleEl.textContent = saved ? saved.name : `Slot ${idx + 1} · Empty`;
        const badge = document.createElement('span');
        badge.className = 'gear-card-status';
        badge.textContent = !saved ? 'Click to Save Current' : active === idx ? 'Active' : 'Click to Equip';
        top.append(titleEl, badge);

        const subEl = document.createElement('span');
        subEl.className = 'gear-card-desc';
        subEl.textContent = saved
          ? loadoutSummaryText(hero, saved.worn.weapon, saved.forged)
          : 'Snapshots gear, Forge mods, skills, gems, passives & Law.';
        mainBtn.append(top, subEl);
        wireMenuSound(sound, mainBtn);
        mainBtn.addEventListener('click', () => {
          if (saved) engine.applyLoadout(idx);
          else engine.saveLoadout(idx);
          editingSlot = null;
          draw(`loadout-slot-${idx}`);
        });
        card.appendChild(mainBtn);

        if (saved) {
          if (editingSlot === idx) {
            const form = document.createElement('form');
            form.className = 'loadout-rename-form';
            const input = document.createElement('input');
            input.type = 'text';
            input.className = 'loadout-rename-input';
            input.maxLength = 24;
            input.value = saved.name;
            input.id = `loadout-rename-input-${idx}`;
            const okBtn = createScreenButton(sound, { label: 'OK', variant: 'primary', size: 'sm', showRunes: false });
            okBtn.type = 'submit';
            const cancelBtn = createScreenButton(sound, {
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
            form.append(input, okBtn, cancelBtn);
            card.appendChild(form);
          } else {
            const actions = document.createElement('div');
            actions.className = 'loadout-card__actions';
            actions.appendChild(
              createScreenButton(sound, {
                label: 'Save',
                variant: 'secondary',
                size: 'sm',
                showRunes: false,
                onClick: () => {
                  engine.saveLoadout(idx);
                  draw(`loadout-slot-${idx}`);
                },
              })
            );
            actions.appendChild(
              createScreenButton(sound, {
                label: 'Rename',
                variant: 'ghost',
                size: 'sm',
                showRunes: false,
                onClick: () => {
                  editingSlot = idx;
                  draw(`loadout-rename-input-${idx}`);
                },
              })
            );
            actions.appendChild(
              createScreenButton(sound, {
                label: 'Clear',
                variant: 'ghost',
                size: 'sm',
                showRunes: false,
                onClick: () => {
                  engine.clearLoadout(idx);
                  draw(`loadout-slot-${idx}`);
                },
              })
            );
            card.appendChild(actions);
          }
        }
        bar.appendChild(card);
      });
      panel.append(secTitle, bar);
    }
    const wearAndDraw = (slot: GearSlot, id: string | undefined, cardId: string): void => {
      engine.wearItem(slot, id);
      draw(`gear-${cardId}`);
    };

    const skillTitle = document.createElement('h3');
    skillTitle.className = 'gear-slot-title';
    skillTitle.textContent = 'Skills: pick a key, then what it casts. Gems go in at the Ember Altar';
    const keys = document.createElement('div');
    keys.className = 'skill-keys';
    gear.skills.forEach((id, slot) => {
      const key = document.createElement('button');
      key.type = 'button';
      key.id = `skill-key-${slot}`;
      key.className = `asc-btn${slot === slotPicked ? ' is-active' : ''}`;
      key.setAttribute('aria-pressed', String(slot === slotPicked));
      key.textContent = `${SLOT_KEYS[slot]} · ${getSkill(id)?.name ?? ''}`;
      wireMenuSound(sound, key);
      key.addEventListener('click', () => {
        slotPicked = slot;
        draw(key.id);
      });
      keys.appendChild(key);
    });
    const skillGrid = document.createElement('div');
    skillGrid.className = 'gear-grid';
    for (const skill of skillsFor(hero)) {
      const at = gear.skills.indexOf(skill.id);
      skillGrid.appendChild(
        buildCard(ctx, {
          id: skill.id,
          icon: skillIcon(skill),
          name: skill.name,
          desc: skill.desc,
          note: at >= 0 ? SLOT_KEYS[at] : skill.kind === 'aura' ? 'Aura' : skill.kind === 'buff' ? 'Buff' : '',
          worn: at === slotPicked,
          onPick: () => {
            engine.equipSkill(slotPicked, skill.id);
            draw(`gear-${skill.id}`);
          },
        })
      );
    }
    panel.append(skillTitle, keys, skillGrid);

    for (const slot of GEAR_SLOTS) {
      const title = document.createElement('h3');
      title.className = 'gear-slot-title';
      title.textContent = SLOT_NAMES[slot];
      const grid = document.createElement('div');
      grid.className = 'gear-grid';
      if (slot === 'weapon') {
        const own = WEAPONS[hero];
        const starterSummary = forgedSummary(forgedOn(starterWeaponKey(hero)));
        grid.appendChild(
          buildCard(ctx, {
            id: 'own',
            icon: sprites.weaponIcons[hero],
            name: own.name,
            desc: starterSummary ? `${own.desc} [${starterSummary}]` : own.desc,
            owned: true,
            worn: gear.weapon === undefined,
            onPick: () => wearAndDraw('weapon', undefined, 'own'),
          })
        );
      }
      for (const item of ITEMS) {
        if (item.slot !== slot || (item.hero && item.hero !== hero)) continue;
        const worn = gear[slot] === item.id;
        const summary = forgedSummary(forgedOn(item.id));
        grid.appendChild(
          buildCard(ctx, {
            id: item.id,
            icon: sprites.itemIcons[item.id],
            name: item.name,
            desc: summary ? `${item.desc} [${summary}]` : item.desc,
            owned: ownsItem(item.id),
            missingNote: SOURCE_HINT[item.source],
            worn,
            onPick: () => wearAndDraw(slot, worn ? undefined : item.id, item.id),
          })
        );
      }
      panel.append(title, grid);
    }

    // Prestige Aura VFX Cosmetics (unlocked via Mastery Trials)
    {
      const { cosmetics, equippedCosmetic } = getCryptMasteryState();
      const activeCos = equippedCosmetic[hero];
      const cosTitle = document.createElement('h3');
      cosTitle.className = 'gear-slot-title';
      cosTitle.textContent = `Mastery Aura VFX (${cosmetics.length}/${COSMETICS.length} Unlocked)`;
      const row = document.createElement('div');
      row.className = 'cosmetic-row';

      const noneBtn = document.createElement('button');
      noneBtn.type = 'button';
      noneBtn.id = 'cosmetic-none';
      noneBtn.className = `asc-btn${!activeCos ? ' is-active' : ''}`;
      noneBtn.textContent = 'None';
      wireMenuSound(sound, noneBtn);
      noneBtn.addEventListener('click', () => {
        engine.equipCosmetic(undefined);
        draw('cosmetic-none');
      });
      row.appendChild(noneBtn);

      for (const cos of COSMETICS) {
        const unlocked = cosmetics.includes(cos.id);
        const equipped = activeCos === cos.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = `cosmetic-${cos.id}`;
        btn.className = `asc-btn${equipped ? ' is-active' : ''}`;
        btn.disabled = !unlocked;
        btn.title = unlocked ? cos.desc : `Locked · Complete a Mastery Trial to unlock`;
        const sw = document.createElement('span');
        sw.className = 'cosmetic-swatch';
        sw.style.background = cos.color;
        btn.append(sw, document.createTextNode(unlocked ? cos.name : `${cos.name} (Locked)`));
        wireMenuSound(sound, btn);
        btn.addEventListener('click', () => {
          engine.equipCosmetic(cos.id);
          draw(btn.id);
        });
        row.appendChild(btn);
      }
      panel.append(cosTitle, row);
    }

    const footer = document.createElement('div');
    footer.className = 'sticky-panel-footer';
    const done = createScreenButton(sound, { id: 'btn-gear-done', label: 'Done (Esc)', variant: 'primary', isBack: true, onClick: onClose });
    footer.appendChild(done);
    panel.appendChild(footer);
    queueMicrotask(() => document.getElementById(focusId ?? 'btn-gear-done')?.focus({ preventScroll: true }));
  };
  draw();
  return panel;
}

export function createGearButton({ sound, openGear }: ScreenContext): HTMLButtonElement {
  return createScreenButton(sound, { id: 'btn-gear', label: 'Gear', variant: 'secondary', onClick: openGear });
}
