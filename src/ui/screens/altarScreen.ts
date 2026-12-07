import { auraHeat, gemFits, getSkill, heatFactor, heatNeeded, skillsFor, SLOT_KEYS } from '../../game/skills';
import { getGem, GEMS, SOCKETS } from '../../game/skills/gems';
import { gemIcon, skillIcon } from '../../game/skills/icons';
import type { SkillDef } from '../../game/skills/types';
import { gearFor, gemCounts } from '../../game/stash';
import { WEAPONS } from '../../game/weapons';
import { createEmberPanel } from '../components';
import { appendSectionHeader, createPixelIcon, createScreenButton, ScreenContext, wireMenuSound } from './screenHelpers';

const HINT = 'Drag skills and gems into place, or click a slot and then what goes in it. Your skill keys work here too.';

/** What is being dragged. Browsers hide a drag's data until it is dropped. */
let dragged: { kind: 'skill' | 'gem'; id: string } | null = null;

/** Stands to one side, so the practice skeletons stay in view. */
export function renderAltarScreen(ctx: ScreenContext, onClose: () => void): HTMLElement {
  const { engine, sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--altar' });
  let picked = { slot: 0, socket: 0 };
  let about = HINT;

  const draw = (focusId?: string): void => {
    const hero = engine.selectedWeapon;
    const gear = gearFor(hero);
    const counts = gemCounts(hero);
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((el) => el.remove());
    appendSectionHeader(panel, 'Ember Altar', { kicker: WEAPONS[hero].heroName });

    const info = document.createElement('p');
    info.className = 'altar-info';
    info.setAttribute('aria-live', 'polite');
    info.textContent = about;
    const say = (text: string): void => {
      info.textContent = text;
    };

    const button = (id: string, className: string, label: string, text: string, onClick: () => void): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = id;
      btn.className = className;
      btn.setAttribute('aria-label', label);
      wireMenuSound(sound, btn);
      for (const ev of ['mouseenter', 'focus']) btn.addEventListener(ev, () => say(text));
      btn.addEventListener('mouseleave', () => say(about));
      btn.addEventListener('click', onClick);
      return btn;
    };
    const draggable = (btn: HTMLElement, kind: 'skill' | 'gem', id: string): void => {
      btn.draggable = true;
      btn.addEventListener('dragstart', (ev) => {
        dragged = { kind, id };
        // Firefox won't start a drag without data.
        ev.dataTransfer?.setData('text/plain', id);
      });
      btn.addEventListener('dragend', () => (dragged = null));
    };
    const dropzone = (el: HTMLElement, kinds: string[], onDrop: (id: string, kind: string) => void): void => {
      el.addEventListener('dragover', (ev) => {
        if (!dragged || !kinds.includes(dragged.kind)) return;
        ev.preventDefault();
        el.classList.add('is-over');
      });
      el.addEventListener('dragleave', () => el.classList.remove('is-over'));
      el.addEventListener('drop', (ev) => {
        if (!dragged || !kinds.includes(dragged.kind)) return;
        ev.preventDefault();
        ev.stopPropagation();
        onDrop(dragged.id, dragged.kind);
      });
    };

    const putSkill = (slot: number, id: string): void => {
      engine.equipSkill(slot, id);
      picked = { slot, socket: 0 };
      about = `${getSkill(id)!.name} is on ${SLOT_KEYS[slot]}.`;
      draw(`altar-skill-${id}`);
    };
    const putGem = (slot: number, socket: number, id: string): void => {
      const skill = getSkill(gear.skills[slot])!;
      const gem = getGem(id)!;
      picked = { slot, socket };
      if (engine.socketGem(skill.id, socket, id)) {
        about = `${gem.name} is in ${skill.name}.`;
        const free = gearFor(hero).gems[slot].length;
        if (free < SOCKETS) picked.socket = free;
      } else {
        about = gear.gems[slot].includes(id) ? `${skill.name} already has ${gem.name}.` : `${gem.name} doesn't fit ${skill.name}.`;
        sound.uiBack();
      }
      draw(`altar-gem-${id}`);
    };

    const slots = document.createElement('div');
    slots.className = 'altar-slots';
    gear.skills.forEach((id, slot) => {
      const skill = getSkill(id)!;
      const row = document.createElement('div');
      row.className = `altar-slot${slot === picked.slot ? ' is-picked' : ''}`;
      const choose = button(`altar-slot-${slot}`, 'altar-slot-skill', `${SLOT_KEYS[slot]}: ${skill.name}`, skill.desc, () => {
        picked = { slot, socket: Math.min(gear.gems[slot].length, SOCKETS - 1) };
        about = skill.desc;
        draw(`altar-slot-${slot}`);
      });
      choose.setAttribute('aria-pressed', String(slot === picked.slot));
      draggable(choose, 'skill', id);
      const words = document.createElement('span');
      words.className = 'altar-slot-words';
      for (const [cls, text] of [['altar-slot-name', skill.name], ['altar-slot-cost', costOf(skill, slot)]]) {
        const line = document.createElement('span');
        line.className = cls;
        line.textContent = text;
        words.appendChild(line);
      }
      const key = document.createElement('span');
      key.className = 'altar-key';
      key.textContent = SLOT_KEYS[slot];
      choose.append(key, createPixelIcon(skillIcon(skill), 'altar-icon'), words);
      row.appendChild(choose);

      for (let socket = 0; socket < SOCKETS; socket++) {
        const gem = getGem(gear.gems[slot][socket]);
        const here = slot === picked.slot && socket === picked.socket;
        const hole = button(
          `altar-socket-${slot}-${socket}`,
          `altar-socket${gem ? ' is-filled' : ''}${here ? ' is-picked' : ''}`,
          gem ? `${gem.name}: take out of ${skill.name}` : `Empty socket in ${skill.name}`,
          gem ? `${gem.name}: ${gem.desc} Click to take it out.` : 'An empty socket. Pick a gem below.',
          () => {
            picked = { slot, socket };
            if (gem) engine.socketGem(id, socket, undefined);
            about = gem ? `${gem.name} taken out.` : 'Now pick a gem.';
            draw(`altar-socket-${slot}-${socket}`);
          }
        );
        if (gem) {
          hole.appendChild(createPixelIcon(gemIcon(gem), 'altar-gem'));
          draggable(hole, 'gem', gem.id);
        }
        dropzone(hole, ['gem'], (gemId) => putGem(slot, socket, gemId));
        row.appendChild(hole);
      }
      const aura = skill.kind === 'aura';
      const test = button(`altar-try-${slot}`, 'altar-try', `Try ${skill.name}`, aura ? `Switches ${skill.name} on or off.` : `Casts ${skill.name} on the practice skeletons.`, () => {
        engine.input.casts |= 1 << slot;
      });
      test.textContent = aura ? 'On/off' : 'Try';
      row.appendChild(test);
      dropzone(row, ['skill', 'gem'], (dropId, kind) => (kind === 'skill' ? putSkill(slot, dropId) : putGem(slot, Math.min(gear.gems[slot].length, SOCKETS - 1), dropId)));
      slots.appendChild(row);
    });

    /** Heat & cooldown for a cast with its gems. */
    function costOf(skill: SkillDef, slot: number): string {
      if (skill.kind === 'aura') return `Burnout ${auraHeat({ gear }, slot)} Heat sooner`;
      const need = heatNeeded({ gear }, slot);
      const heatTxt = need > 0 ? `Needs ${need} Heat` : `${Math.round(skill.heat * heatFactor({ gear }, slot))} Heat`;
      return skill.cooldown > 0 ? `${heatTxt} · ${skill.cooldown}s CD` : heatTxt;
    }

    const current = getSkill(gear.skills[picked.slot])!;
    const section = (title: string): HTMLElement => {
      const heading = document.createElement('h3');
      heading.className = 'gear-slot-title';
      heading.textContent = title;
      const tray = document.createElement('div');
      tray.className = 'altar-tray';
      panel.append(heading, tray);
      return tray;
    };

    panel.append(slots, info);
    const skillTray = section('Skills');
    for (const skill of skillsFor(hero)) {
      const at = gear.skills.indexOf(skill.id);
      const tile = button(`altar-skill-${skill.id}`, `altar-tile${at >= 0 ? ' is-used' : ''}`, skill.name, `${skill.name}: ${skill.desc}`, () => putSkill(picked.slot, skill.id));
      tile.appendChild(createPixelIcon(skillIcon(skill), 'altar-icon'));
      tile.appendChild(tileName(skill.name));
      if (at >= 0) tile.append(badge(SLOT_KEYS[at]));
      draggable(tile, 'skill', skill.id);
      skillTray.appendChild(tile);
    }
    const gemTray = section('Gems');
    for (const gem of GEMS) {
      const { owned, used } = counts[gem.id];
      const fits = gemFits(gem, current);
      const note = owned === 0 ? ' Not found yet: every finished mission gives a gem.' : fits ? '' : ` Doesn't fit ${current.name}.`;
      const tile = button(`altar-gem-${gem.id}`, `altar-tile${owned === 0 ? ' is-missing' : fits ? '' : ' is-unfit'}`, `${gem.name}, ${owned - used} of ${owned} free`, `${gem.name}: ${gem.desc}${note}`, () => {
        if (owned > 0) putGem(picked.slot, picked.socket, gem.id);
      });
      tile.appendChild(createPixelIcon(gemIcon(gem), 'altar-gem'));
      tile.appendChild(tileName(gem.name));
      if (owned > 0) {
        tile.append(badge(`${Math.max(0, owned - used)}/${owned}`));
        draggable(tile, 'gem', gem.id);
      }
      gemTray.appendChild(tile);
    }

    panel.appendChild(createScreenButton(sound, { id: 'btn-hub-done', label: 'Done (Esc)', variant: 'primary', isBack: true, onClick: onClose }));
    queueMicrotask(() => {
      document.getElementById(focusId ?? 'btn-hub-done')?.focus({ preventScroll: true });
      say(about);
    });
  };
  draw();
  return panel;
}

function tileName(text: string): HTMLElement {
  const el = document.createElement('span');
  el.className = 'altar-tile-name';
  el.textContent = text;
  return el;
}

function badge(text: string): HTMLElement {
  const el = document.createElement('span');
  el.className = 'altar-badge';
  el.textContent = text;
  return el;
}
