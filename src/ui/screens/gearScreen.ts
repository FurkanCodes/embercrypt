import { GearSlot, GEAR_SLOTS, ITEMS, MAX_RANK, RANK_DAMAGE } from '../../game/gear';
import { getSkill, skillsFor, SLOT_KEYS } from '../../game/skills';
import { skillIcon } from '../../game/skills/icons';
import { bonusText } from '../../game/forge';
import { forgedOn, gearFor, itemRank } from '../../game/stash';
import { WEAPONS } from '../../game/weapons';
import { createEmberPanel } from '../components';
import { appendSectionHeader, buildCompactHeroSwitcher, createPixelIcon, createScreenButton, ScreenContext, wireMenuSound } from './screenHelpers';

const SLOT_NAMES: Record<GearSlot, string> = { weapon: 'Weapon', armour: 'Armour', charm: 'Charm' };

interface Card {
  id: string;
  icon: HTMLCanvasElement | undefined;
  name: string;
  desc: string;
  /** 0 until found. The hero's own weapon has none. */
  rank?: number;
  /** Shown beside the icon. */
  note?: string;
  worn: boolean;
  onPick: () => void;
}

function buildCard({ sound }: ScreenContext, card: Card): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = `gear-${card.id}`;
  const missing = card.rank === 0;
  btn.className = `hero-card gear-card${card.worn ? ' is-selected' : ''}${missing ? ' is-missing' : ''}`;
  btn.disabled = missing;
  btn.setAttribute('aria-pressed', String(card.worn));

  const head = document.createElement('span');
  head.className = 'gear-card-head';
  head.appendChild(createPixelIcon(card.icon));
  const status = document.createElement('span');
  status.className = 'gear-card-status';
  const rank = card.rank === undefined ? '' : `Rank ${card.rank}/${MAX_RANK}`;
  status.textContent = missing ? 'Not found yet' : [card.note ?? (card.worn ? 'Equipped' : ''), rank].filter(Boolean).join(' · ');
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

/** A layer over the current screen, like settings, so it works in the lobby and after a mission. */
export function renderGearScreen(ctx: ScreenContext, onClose: () => void): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const inHub = engine.room?.roomType === 'hub';
  const panel = createEmberPanel({ className: 'overlay--gear' });

  let slotPicked = 0;
  const draw = (focusId?: string): void => {
    const hero = engine.selectedWeapon;
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((el) => el.remove());
    const gear = gearFor(hero);
    const bonus = Math.round(gear.power * RANK_DAMAGE * 1000) / 10;
    appendSectionHeader(panel, inHub ? 'Stash & Gear' : 'Gear', {
      kicker: WEAPONS[hero].heroName,
      sub: `Champions and bosses drop items. Finding one again raises its rank${bonus > 0 ? `: +${bonus}% damage so far.` : ' and your damage.'}`,
    });
    if (inHub) {
      const switcher = buildCompactHeroSwitcher(ctx);
      switcher.addEventListener('click', (ev) => {
        if ((ev.target as HTMLElement).closest('button')) queueMicrotask(() => draw());
      });
      panel.appendChild(switcher);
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
        grid.appendChild(
          buildCard(ctx, {
            id: 'own',
            icon: sprites.weaponIcons[hero],
            name: own.name,
            desc: own.desc,
            worn: gear.weapon === undefined,
            onPick: () => wearAndDraw('weapon', undefined, 'own'),
          })
        );
      }
      for (const item of ITEMS) {
        if (item.slot !== slot || (item.hero && item.hero !== hero)) continue;
        const worn = gear[slot] === item.id;
        grid.appendChild(
          buildCard(ctx, {
            id: item.id,
            icon: sprites.itemIcons[item.id],
            name: item.name,
            desc: forgedOn(item.id) ? `${item.desc} ${bonusText(forgedOn(item.id)!)}` : item.desc,
            rank: itemRank(item.id),
            worn,
            onPick: () => wearAndDraw(slot, worn ? undefined : item.id, item.id),
          })
        );
      }
      panel.append(title, grid);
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
