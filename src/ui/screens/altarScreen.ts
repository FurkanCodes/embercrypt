import { ELEMENT_NAMES, matchupFor } from '../../game/elements';
import { auraHeat, boostFor, gemFits, getSkill, heatFactor, heatNeeded, skillsFor, SLOT_KEYS } from '../../game/skills';
import { GemDef, getGem, GEMS, SOCKETS } from '../../game/skills/gems';
import { elementIcon, gemIcon, penIcon, skillIcon } from '../../game/skills/icons';
import type { SkillDef } from '../../game/skills/types';
import { LAW_RULES } from '../../game/balance';
import { keeps, LAWS } from '../../game/laws';
import { PASSIVES } from '../../game/passives';
import { formsFor, gearFor, gemCounts, masteryFor } from '../../game/stash';
import { WEAPONS } from '../../game/weapons';
import { createEmberPanel } from '../components';
import { passiveIcon } from '../passiveIcons';
import { appendSectionHeader, createPixelIcon, createScreenButton, ScreenContext, wireMenuSound } from './screenHelpers';

const KEYWORDS = [
  { name: 'Burn', from: 'Fire skills', text: 'Damage over time. Armour does not stop it, and a Burning mender cannot heal.' },
  { name: 'Freeze', from: 'Ice skills, Frost gem', text: 'Builds up with ice hits, then holds the enemy still and cracks its armour. Bosses are never held: they take more damage and lose their wind-up.' },
  { name: 'Shock', from: 'Lightning skills, Storm gem', text: 'A Shocked enemy takes more damage. Lightning tears through wards. Lightning on ice Shatters.' },
  { name: 'Pull', from: 'Cinder Well, Vacuum gem', text: 'Drags enemies together. Elites and bosses build up to a Crush instead, which armour does not stop.' },
  { name: 'Ward', from: 'Passive nodes', text: 'Soaks damage before your health. It fades after a few seconds without more.' },
];

/** What is being dragged. Browsers hide a drag's data until it is dropped. */
let dragged: { kind: 'skill' | 'gem'; id: string } | null = null;

/** What the card beside the panel says about whatever is under the mouse. */
interface Tip {
  title: string;
  /** Small words under the title: a cost, a key, a count. */
  meta?: string;
  text: string;
  /** Skills of yours it works with, as icons. */
  fits?: SkillDef[];
  /** What clicking does, or why it won't. */
  note?: string;
}

/** The panel is drawn for this window, and grows or shrinks with others. */
const DRAWN_FOR = { width: 1380, height: 780 };
/** The hero bar takes about this much of that height at the bottom. */
const HUD_HEIGHT = 96;

/** The whole left side, so the practice skeletons stay in view. */
export function renderAltarScreen(ctx: ScreenContext, onClose: () => void): HTMLElement {
  const { engine, sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--altar' });
  const card = el('div', 'altar-card');
  card.setAttribute('role', 'tooltip');
  card.id = 'altar-card';
  let picked = { slot: 0, socket: 0 };
  let tab: 'skills' | 'passives' | 'laws' = 'skills';
  /** Why the last click did nothing, shown on the card of what was clicked. */
  let refused = '';

  const fit = (): void => {
    const zoom = Math.min(window.innerWidth / DRAWN_FOR.width, window.innerHeight / DRAWN_FOR.height);
    // Narrower than this and the words are too small; wider and the hero bar is covered.
    panel.style.zoom = String(Math.min(2.8, Math.max(0.72, zoom)));
  };
  fit();
  window.addEventListener('resize', fit);
  ctx.onCleanup(() => window.removeEventListener('resize', fit));

  const showCard = (anchor: HTMLElement, tip: Tip): void => {
    card.replaceChildren(el('div', 'altar-card-title', tip.title));
    if (tip.meta) card.appendChild(el('div', 'altar-card-meta', tip.meta));
    card.appendChild(el('div', 'altar-card-text', tip.text));
    if (tip.fits) {
      const row = el('div', 'altar-card-fits');
      row.appendChild(el('span', '', tip.fits.length ? 'Fits' : 'Fits none of your four skills'));
      for (const skill of tip.fits) {
        const icon = createPixelIcon(skillIcon(skill), 'altar-card-icon');
        icon.title = skill.name;
        row.appendChild(icon);
      }
      card.appendChild(row);
    }
    if (tip.note) card.appendChild(el('div', 'altar-card-note', tip.note));
    card.classList.add('is-shown');
    // Level with what it describes, but never off the screen or over the HUD. Screen pixels are `zoom` times ours.
    const zoom = Number(panel.style.zoom) || 1;
    const box = panel.getBoundingClientRect();
    const top = (anchor.getBoundingClientRect().top - box.top) / zoom;
    card.style.top = `${Math.max(8, Math.min(top, box.height / zoom - card.offsetHeight - HUD_HEIGHT))}px`;
  };
  const hideCard = (): void => card.classList.remove('is-shown');

  const draw = (focusId?: string): void => {
    const hero = engine.selectedWeapon;
    const gear = gearFor(hero);
    const counts = gemCounts(hero);
    const mastery = masteryFor(hero);
    const scrolled = panel.querySelector('.altar-body')?.scrollTop ?? 0;
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((child) => child.remove());
    hideCard();

    const toNext = mastery.next ? ` · ${mastery.into}/${mastery.next} XP` : ' · Mastered';
    appendSectionHeader(panel, 'Ember Altar', { kicker: `${WEAPONS[hero].heroName} · Mastery ${mastery.level}${toNext}` });

    const button = (id: string, className: string, label: string, tip: (() => Tip) | null, onClick: () => void): HTMLButtonElement => {
      const btn = el('button', className);
      btn.type = 'button';
      btn.id = id;
      btn.setAttribute('aria-label', label);
      wireMenuSound(sound, btn);
      if (tip) {
        btn.setAttribute('aria-describedby', card.id);
        const show = () => {
          const about = tip();
          showCard(btn, refused && id === focusId ? { ...about, note: refused } : about);
        };
        btn.addEventListener('mouseenter', show);
        btn.addEventListener('focus', show);
        btn.addEventListener('mouseleave', hideCard);
        btn.addEventListener('blur', hideCard);
      }
      btn.addEventListener('click', onClick);
      return btn;
    };
    const draggable = (btn: HTMLElement, kind: 'skill' | 'gem', id: string): void => {
      btn.draggable = true;
      btn.addEventListener('dragstart', (ev) => {
        dragged = { kind, id };
        hideCard();
        // Firefox won't start a drag without data.
        ev.dataTransfer?.setData('text/plain', id);
      });
      btn.addEventListener('dragend', () => (dragged = null));
    };
    const dropzone = (target: HTMLElement, kinds: string[], onDrop: (id: string, kind: string) => void): void => {
      target.addEventListener('dragover', (ev) => {
        if (!dragged || !kinds.includes(dragged.kind)) return;
        ev.preventDefault();
        target.classList.add('is-over');
      });
      target.addEventListener('dragleave', () => target.classList.remove('is-over'));
      target.addEventListener('drop', (ev) => {
        if (!dragged || !kinds.includes(dragged.kind)) return;
        ev.preventDefault();
        ev.stopPropagation();
        onDrop(dragged.id, dragged.kind);
      });
    };

    const freeSocket = (slot: number): number => Math.min(gearFor(hero).gems[slot].length, SOCKETS - 1);
    // `focusId` is what to focus afterwards: for a drop, what is under the mouse.
    const putSkill = (slot: number, id: string, focusId = `altar-skill-${id}`): void => {
      engine.equipSkill(slot, id);
      picked = { slot, socket: freeSocket(slot) };
      draw(focusId);
    };
    const putGem = (slot: number, socket: number, id: string, focusId = `altar-gem-${id}`): void => {
      const skill = getSkill(gear.skills[slot])!;
      const gem = getGem(id)!;
      picked = { slot, socket };
      if (engine.socketGem(skill.id, socket, id)) {
        const free = gearFor(hero).gems[slot].length;
        if (free < SOCKETS) picked.socket = free;
      } else {
        refused = gear.gems[slot].includes(id) ? `${skill.name} already has ${gem.name}.` : `${gem.name} doesn't fit ${skill.name}.`;
        sound.uiBack();
      }
      draw(focusId);
    };

    /** Heat and cooldown for a cast with the gems in a slot, or with none. */
    const costOf = (skill: SkillDef, slot: number): string => {
      const geared = { gear: slot < 0 ? { ...gear, skills: [skill.id], gems: [[]], forms: [''] } : gear };
      const at = Math.max(0, slot);
      if (skill.kind === 'aura') return `Burnout ${auraHeat(geared, at)} Heat sooner`;
      const need = heatNeeded(geared, at);
      const inDebt = keeps(geared, 'thermal_debt');
      const heat = inDebt ? `${Math.round(LAW_RULES.debt.cost * heatFactor(geared, at))} debt` : need > 0 ? `Needs ${need} Heat` : `${Math.round(skill.heat * heatFactor(geared, at))} Heat`;
      return skill.cooldown > 0 ? `${heat} · ${skill.cooldown}s cooldown` : heat;
    };
    const skillTip = (skill: SkillDef, note: string): Tip => {
      const at = gear.skills.indexOf(skill.id);
      const form = skill.forms?.find((other) => other.id === formsFor(hero, skill.id).chosen);
      const text = form ? `${skill.desc} ${form.name}: ${form.desc}` : skill.desc;
      return { title: skill.name, meta: `${at >= 0 ? `On ${SLOT_KEYS[at]} · ` : ''}${costOf(skill, at)}`, text, note };
    };
    const gemTip = (gem: GemDef, note: string): Tip => {
      const { owned, used } = counts[gem.id];
      const heat = gem.heat >= 2 ? 'Costs twice the Heat' : `+${Math.round((gem.heat - 1) * 100)}% Heat`;
      return {
        title: `${gem.name} gem`,
        meta: `${gem.rare ? 'Rare · ' : ''}${heat} · ${Math.max(0, owned - used)} of ${owned} free`,
        text: gem.desc,
        fits: gear.skills.map((id) => getSkill(id)!).filter((skill) => gemFits(gem, skill)),
        note,
      };
    };

    const tabs = el('div', 'altar-tabs');
    const free = mastery.points - mastery.taken.length;
    const tabNames = [
      ['skills', mastery.choices.length ? 'Skills · Unlock!' : 'Skills'],
      ['passives', free > 0 ? `Passives · ${free} to spend` : 'Passives'],
      ['laws', 'Laws'],
    ] as const;
    for (const [id, label] of tabNames) {
      const btn = button(`altar-tab-${id}`, `altar-tab${tab === id ? ' is-picked' : ''}`, label, null, () => {
        tab = id;
        draw(`altar-tab-${id}`);
      });
      btn.textContent = label;
      btn.setAttribute('aria-pressed', String(tab === id));
      tabs.appendChild(btn);
    }

    const body = el('div', 'altar-body');
    const done = createScreenButton(sound, { id: 'btn-hub-done', label: 'Done (Esc)', variant: 'primary', isBack: true, onClick: onClose });
    panel.append(tabs, body, done, card);
    const settle = () => {
      body.scrollTop = scrolled;
      queueMicrotask(() => {
        document.getElementById(focusId ?? 'btn-hub-done')?.focus({ preventScroll: true });
        refused = '';
      });
    };

    if (tab === 'passives') {
      // The Mage's builds are made of these words; each says what applies it and what it does.
      if (hero === 'wand') {
        const words = el('div', 'altar-words');
        for (const word of KEYWORDS) {
          const btn = button(`altar-word-${word.name}`, 'altar-tab', word.name, () => ({ title: word.name, meta: word.from, text: word.text }), () => {});
          btn.textContent = word.name;
          words.appendChild(btn);
        }
        body.appendChild(words);
      }
      const tree = el('div', 'altar-tree');
      for (const branch of PASSIVES[hero]) {
        const column = el('div', 'altar-branch');
        column.appendChild(el('h3', 'gear-slot-title', branch.name));
        branch.nodes.forEach((node, i) => {
          const has = mastery.taken.includes(node.id);
          const open = !has && free > 0 && (i === 0 || mastery.taken.includes(branch.nodes[i - 1].id));
          const last = i === branch.nodes.length - 1;
          const note = has ? 'Taken. Click to give it back, free.' : open ? 'Click to take it.' : free > 0 ? 'Take the one above it first.' : 'No points to spend. Each mastery level gives one.';
          const btn = button(
            `altar-node-${node.id}`,
            `altar-node${has ? ' is-taken' : open ? ' is-open' : ''}${last ? ' is-last' : ''}`,
            `${node.name}${has ? ', taken' : ''}`,
            () => ({ title: node.name, meta: last ? `${branch.name} · Last node` : branch.name, text: node.desc, note }),
            () => {
              if (!engine.togglePassive(node.id)) {
                refused = note;
                sound.uiBack();
              }
              draw(`altar-node-${node.id}`);
            }
          );
          btn.appendChild(createPixelIcon(passiveIcon(node.icon), 'altar-node-icon'));
          btn.setAttribute('aria-pressed', String(has));
          column.appendChild(btn);
        });
        tree.appendChild(column);
      }
      body.appendChild(tree);
      settle();
      return;
    }

    if (tab === 'laws') {
      body.appendChild(el('p', 'altar-empty', 'A Law rewrites how Heat works for this hero. Keep one, or none. Switching is free.'));
      const list = el('div', 'altar-laws');
      for (const law of [undefined, ...LAWS]) {
        const on = gear.law === law?.id;
        const name = law?.name ?? 'No Law';
        const btnId = `altar-law-${law?.id ?? 'none'}`;
        const tile = button(btnId, `altar-law${on ? ' is-picked' : ''}`, `${name}${on ? ', chosen' : ''}`, null, () => {
          engine.chooseLaw(law?.id);
          draw(btnId);
        });
        tile.setAttribute('aria-pressed', String(on));
        const words = el('span', 'altar-law-words');
        words.append(el('span', 'altar-law-name', name), el('span', '', law?.desc ?? 'Heat as it always was: Overdrive, then Burnout.'));
        if (law) words.appendChild(el('span', 'altar-law-play', law.play));
        tile.append(createPixelIcon(passiveIcon(law?.id ?? 'overdrive'), 'altar-law-icon'), words);
        list.appendChild(tile);
      }
      body.appendChild(list);
      settle();
      return;
    }

    // The four keys.
    const slots = el('div', 'altar-slots');
    gear.skills.forEach((id, slot) => {
      const skill = getSkill(id)!;
      const tile = button(
        `altar-slot-${slot}`,
        `altar-slot${slot === picked.slot ? ' is-picked' : ''}`,
        `${SLOT_KEYS[slot]}: ${skill.name}`,
        () => skillTip(skill, 'Click to change its gems.'),
        () => {
          picked = { slot, socket: freeSocket(slot) };
          draw(`altar-slot-${slot}`);
        }
      );
      tile.setAttribute('aria-pressed', String(slot === picked.slot));
      const pips = el('span', 'altar-pips');
      for (let socket = 0; socket < SOCKETS; socket++) {
        const gem = getGem(gear.gems[slot][socket]);
        pips.appendChild(gem ? createPixelIcon(gemIcon(gem), 'altar-pip') : el('span', 'altar-pip is-empty'));
      }
      tile.append(el('span', 'altar-key', SLOT_KEYS[slot]), createPixelIcon(skillIcon(skill), 'altar-icon'), pips);
      draggable(tile, 'skill', id);
      dropzone(tile, ['skill', 'gem'], (dropId, kind) => (kind === 'skill' ? putSkill(slot, dropId, tile.id) : putGem(slot, freeSocket(slot), dropId, tile.id)));
      slots.appendChild(tile);
    });
    body.appendChild(slots);

    /** The ways a skill can play: none, or one of its forms. */
    const formRow = (skill: SkillDef): HTMLElement => {
      const view = formsFor(hero, skill.id);
      const row = el('div', 'altar-forms');
      const choices = [{ id: '', name: 'No form', desc: 'The skill as it is.', form: undefined }, ...skill.forms!.map((form) => ({ ...form, form }))];
      for (const { id, name, desc, form } of choices) {
        const open = !form || view.isOpen(form);
        const on = view.chosen === id;
        const played = Math.floor(view.played * 10) / 10;
        const note = on ? 'Chosen.' : open ? 'Click to use it. Switching is free.' : `Opens after ${form!.missions} missions with ${skill.name} on a key: ${played} so far. A failed one counts for less.`;
        const btnId = `altar-form-${id || 'none'}`;
        const tile = button(
          btnId,
          `altar-form${on ? ' is-picked' : ''}${open ? '' : ' is-locked'}`,
          `${name}${on ? ', chosen' : open ? '' : ', locked'}`,
          () => ({ title: name, meta: `Form of ${skill.name}`, text: desc, note }),
          () => {
            if (!engine.chooseForm(skill.id, id)) {
              refused = note;
              sound.uiBack();
            }
            draw(btnId);
          }
        );
        tile.setAttribute('aria-pressed', String(on));
        if (form) tile.appendChild(createPixelIcon(penIcon(`form:${skill.id}:${id}`, form.icon), 'altar-form-icon'));
        tile.appendChild(el('span', 'altar-form-name', open ? name : `${played}/${form!.missions}`));
        row.appendChild(tile);
      }
      return row;
    };

    // The chosen one, with its sockets.
    const slot = picked.slot;
    const current = getSkill(gear.skills[slot])!;
    const chosen = el('div', 'altar-chosen');
    const words = el('div', 'altar-chosen-words');
    words.append(el('div', 'altar-chosen-name', current.name), el('div', 'altar-chosen-cost', costOf(current, slot)));
    // What its hits are with these gems, and how the practice skeletons take that.
    const { element, prism } = boostFor({ ...engine.player, gear, relics: {}, relicOrder: [] }, slot);
    if (element && current.kind !== 'buff') {
      const { weak, resists } = matchupFor(engine.room.biome);
      const takes = prism ? '' : element === weak ? ' · the skeletons are weak to it' : element === resists ? ' · the skeletons resist it' : '';
      const line = el('div', 'altar-chosen-element');
      line.append(createPixelIcon(elementIcon(element), 'altar-element-icon'), el('span', '', prism ? 'Fire, ice, lightning in turn' : `${ELEMENT_NAMES[element]}${takes}`));
      words.appendChild(line);
    }
    const head = el('div', 'altar-chosen-head');
    head.append(createPixelIcon(skillIcon(current), 'altar-chosen-icon'), words);
    const sockets = el('div', 'altar-sockets');
    for (let socket = 0; socket < SOCKETS; socket++) {
      const gem = getGem(gear.gems[slot][socket]);
      const hole = button(
        `altar-socket-${slot}-${socket}`,
        `altar-socket${gem ? ' is-filled' : ''}${socket === picked.socket ? ' is-picked' : ''}`,
        gem ? `${gem.name}: take out of ${current.name}` : `Empty socket in ${current.name}`,
        () => (gem ? gemTip(gem, 'Click to take it out.') : { title: 'Empty socket', text: 'Click a gem below, or drag one here.' }),
        () => {
          picked = { slot, socket };
          if (gem) engine.socketGem(current.id, socket, undefined);
          draw(`altar-socket-${slot}-${socket}`);
        }
      );
      if (gem) {
        hole.appendChild(createPixelIcon(gemIcon(gem), 'altar-gem'));
        draggable(hole, 'gem', gem.id);
      }
      dropzone(hole, ['gem'], (gemId) => putGem(slot, socket, gemId, hole.id));
      sockets.appendChild(hole);
    }
    const aura = current.kind === 'aura';
    const tryIt = button(`altar-try-${slot}`, 'altar-try', `Try ${current.name}`, null, () => {
      engine.input.casts |= 1 << slot;
    });
    // With a Reflex gem only a dash casts it.
    tryIt.textContent = aura ? 'On/off' : gear.gems[slot].includes('reflex') ? 'Dash!' : 'Try';
    sockets.appendChild(tryIt);
    chosen.append(head, el('p', `altar-chosen-desc${current.forms ? ' has-forms' : ''}`, current.desc));
    if (current.forms) chosen.appendChild(formRow(current));
    chosen.appendChild(sockets);
    dropzone(chosen, ['gem'], (gemId) => putGem(slot, freeSocket(slot), gemId, `altar-socket-${slot}-${freeSocket(slot)}`));
    body.appendChild(chosen);

    const tray = (title: string, empty: string): HTMLElement => {
      body.appendChild(el('h3', 'gear-slot-title', title));
      const grid = el('div', 'altar-tray');
      if (empty) grid.appendChild(el('p', 'altar-empty', empty));
      body.appendChild(grid);
      return grid;
    };

    // Only what has been found.
    const owned = GEMS.filter((gem) => counts[gem.id].owned > 0);
    const gemTray = tray('Your gems', owned.length ? '' : 'None yet. Elites, seal bearers, tombs and bosses drop them.');
    gemTray.classList.add('is-gems');
    for (const gem of owned) {
      const { owned: have, used } = counts[gem.id];
      const fits = gemFits(gem, current);
      const tile = button(
        `altar-gem-${gem.id}`,
        `altar-tile${fits ? '' : ' is-unfit'}`,
        `${gem.name}, ${have - used} of ${have} free`,
        () => gemTip(gem, gear.gems[slot].includes(gem.id) ? `Already in ${current.name}.` : fits ? `Click to put it in ${current.name}.` : `Doesn't fit ${current.name}.`),
        () => putGem(slot, picked.socket, gem.id)
      );
      tile.append(createPixelIcon(gemIcon(gem), 'altar-gem'), el('span', 'altar-badge', String(Math.max(0, have - used))));
      draggable(tile, 'gem', gem.id);
      gemTray.appendChild(tile);
    }

    const skillTray = tray(mastery.choices.length ? 'Your skills · pick a new one' : 'Your skills', '');
    for (const skill of skillsFor(hero)) {
      const open = mastery.isUnlocked(skill.id);
      const choice = mastery.choices.includes(skill.id);
      if (!open && !choice) continue;
      const at = gear.skills.indexOf(skill.id);
      const tile = button(
        `altar-skill-${skill.id}`,
        `altar-tile${at >= 0 ? ' is-used' : open ? '' : ' is-choice'}`,
        `${skill.name}${open ? '' : ', locked'}`,
        () => skillTip(skill, !open ? 'Click to unlock it.' : at === slot ? '' : `Click to put it on ${SLOT_KEYS[slot]}.`),
        () => {
          if (open) return putSkill(slot, skill.id);
          if (!engine.unlockSkill(skill.id)) return sound.uiBack();
          draw(`altar-skill-${skill.id}`);
        }
      );
      tile.appendChild(createPixelIcon(skillIcon(skill), 'altar-icon'));
      if (at >= 0) tile.appendChild(el('span', 'altar-badge', SLOT_KEYS[at]));
      else if (!open) tile.appendChild(el('span', 'altar-badge', 'NEW'));
      if (open) draggable(tile, 'skill', skill.id);
      skillTray.appendChild(tile);
    }
    settle();
  };
  draw();
  return panel;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}
