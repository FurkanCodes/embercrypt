import type { SoundEngine } from '../game/audio';
import type { GameEngine } from '../game/engine';
import type { SpriteBank } from '../game/sprites';
import type { UpgradeDef } from '../game/types';
import { getUpgradeById, upgradeFamily } from '../game/upgrades';
import { RUN_EVOLUTIONS } from '../game/balance';
import { previewRelicGain } from '../game/engine/progression';
import { getSkill } from '../game/skills';
import { skillIcon } from '../game/skills/icons';
import { createPixelIcon } from './screens/screenHelpers';
import { windowZoom } from './screens/tipCard';

const REROLL_COST = 15;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** What kind of relic it is, for its colour. */
function kindOf(choice: UpgradeDef): 'cursed' | 'evolution' | 'skill' | 'plain' {
  if (choice.cursed) return 'cursed';
  if (choice.tag === 'Evolution') return 'evolution';
  if (choice.id.startsWith('gem:') || choice.tag.toLowerCase().includes('skill')) return 'skill';
  return 'plain';
}

/** The gain line, with "3.8→4.6" spaced out and the new value in its own colour. */
function gainEl(line: string): HTMLElement {
  const node = el('span', 'relic-dock__gain');
  line.split(/→(\S+)/).forEach((bit, i) => {
    if (i % 2 === 0) node.append(bit);
    else node.append(' → ', el('strong', 'relic-dock__after', bit));
  });
  return node;
}

/**
 * Relics wait in the corner while you play: click one, or press 1, 2 or 3. Alone, time slows while it is open;
 * in co-op nothing stops. It is on screen only while there is a pick to make.
 */
export function createRelicDock(parent: HTMLElement, engine: GameEngine, sprites: SpriteBank, sound: SoundEngine): { update: () => void } {
  const dock = el('div', 'relic-dock');
  dock.setAttribute('role', 'group');
  dock.setAttribute('aria-label', 'Choose a relic');
  // A click here must not take the keyboard, or Space (dash) would press the button.
  dock.addEventListener('mousedown', (ev) => ev.preventDefault());
  parent.appendChild(dock);

  const fit = (): void => {
    dock.style.zoom = String(Math.min(2.2, windowZoom()));
  };
  fit();
  window.addEventListener('resize', fit);

  let drawn = '';
  return {
    update: () => {
      const p = engine.player;
      const choices = p.draftChoices;
      const open = engine.mode === 'playing' && choices.length > 0;
      const centered = engine.role === 'solo' && engine.room.mission?.kind === 'survive';
      dock.classList.toggle('is-centered', centered);
      dock.classList.toggle('is-open', open);
      if (!open) return;

      const canReroll = p.rerolls > 0 || p.gold >= REROLL_COST;
      // Only redrawn when something it shows has changed.
      const key = [choices.map((c) => `${c.id}:${p.relics[c.id] ?? 0}`).join(','), p.rerolls, canReroll, p.pickQueue.length, engine.role === 'solo'].join('|');
      if (key === drawn) return;
      drawn = key;

      const head = el('div', 'relic-dock__head');
      head.appendChild(el('span', 'relic-dock__title', engine.room.mission?.kind === 'survive' ? 'Level up' : 'Choose a relic'));
      const waiting = p.pickQueue.length - 1;
      if (waiting > 0) head.appendChild(el('span', 'relic-dock__more', `+${waiting} more`));
      const list = el('div', 'relic-dock__list');

      choices.forEach((choice, idx) => {
        const kind = kindOf(choice);
        const family = upgradeFamily(choice);
        const row = el('button', `relic-dock__card is-${kind} fam-${family}`);
        row.type = 'button';
        row.tabIndex = -1;
        row.id = `relic-dock-${idx + 1}`;
        const owned = p.relics[choice.id] ?? 0;
        row.setAttribute('aria-label', `${idx + 1}: ${choice.name}. ${choice.desc}`);
        row.style.animationDelay = `${idx * 45}ms`;

        const icon = el('span', 'relic-dock__icon');
        const pickSkill = choice.id.startsWith('skill:') ? getSkill(choice.id.slice('skill:'.length)) : undefined;
        icon.appendChild(createPixelIcon(pickSkill ? skillIcon(pickSkill) : sprites.relicIcons[choice.icon], 'relic-canvas'));
        const words = el('span', 'relic-dock__words');
        const top = el('span', 'relic-dock__top');
        const badge = kind === 'evolution' ? 'EVOLVE' : owned > 0 ? `UPGRADE · ${owned}→${owned + 1}` : 'NEW';
        top.append(
          el('span', 'relic-dock__name', choice.name),
          el('span', `relic-tag relic-tag--${kind} relic-family fam-${family}--label`, badge)
        );
        words.append(top, el('span', 'relic-dock__desc', choice.desc));
        // Which skill this touches (evolutions evolve one; skill/gem relics belong to one), with real numbers.
        const skillId = ['evo:', 'gem:', 'power:', 'skill:'].some((pre) => choice.id.startsWith(pre)) ? choice.id.split(':').pop() : undefined;
        const skillName = skillId ? getSkill(skillId)?.name : undefined;
        let skillLabel = choice.id.startsWith('skill:') ? '' : skillName ? (kind === 'evolution' ? `Evolves ${skillName}` : `For ${skillName}`) : '';
        // Last Stand pairs: a skill card names its relic, a relic card names its skill — only while unevolved.
        if (engine.room.mission?.kind === 'survive' && kind !== 'evolution') {
          skillLabel = '';
          if (choice.id.startsWith('skill:')) {
            const sid = choice.id.slice('skill:'.length);
            const pair = RUN_EVOLUTIONS[sid];
            if (pair && (p.relics[pair.relic] ?? 0) > 0 && !p.relics[`evo:${pair.evolution}:${sid}`]) {
              const relicName = getUpgradeById(pair.relic)?.name ?? pair.relic;
              skillLabel = `Evolves with ${relicName}`;
            }
          } else {
            const entry = Object.entries(RUN_EVOLUTIONS).find(([, pr]) => pr.relic === choice.id);
            if (entry && p.gear.skills.includes(entry[0]) && !p.relics[`evo:${entry[1].evolution}:${entry[0]}`]) {
              skillLabel = `Evolves ${getSkill(entry[0])?.name ?? entry[0]}`;
            }
          }
        }
        const gainLine = [skillLabel, previewRelicGain(p, choice)]
          .filter(Boolean)
          .join(' · ');
        if (gainLine) words.append(gainEl(gainLine));
        row.append(el('span', 'relic-key', String(idx + 1)), icon, words);

        row.addEventListener('mouseenter', () => sound.uiHover());
        row.addEventListener('click', () => engine.pickUpgrade(idx));
        list.appendChild(row);
      });

      const foot = el('div', 'relic-dock__foot');
      const reroll = el('button', `relic-dock__reroll${canReroll ? '' : ' is-spent'}`);
      reroll.type = 'button';
      reroll.tabIndex = -1;
      reroll.id = 'relic-dock-reroll';
      reroll.textContent = `Reroll · ${p.rerolls > 0 ? `${p.rerolls} free` : `${REROLL_COST}G`}  [R]`;
      reroll.addEventListener('click', () => (canReroll ? engine.rerollDraft() : sound.uiBack()));
      foot.appendChild(reroll);
      if (engine.role === 'solo') foot.appendChild(el('span', 'relic-dock__slow', centered ? 'Time stopped — pick one' : 'Time is slowed'));

      dock.replaceChildren(head, list, foot);
    },
  };
}
