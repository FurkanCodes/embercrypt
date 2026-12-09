import { MATERIALS } from '../../game/materials';
import { SoundEngine } from '../../game/audio';
import { GameEngine } from '../../game/engine';
import { Element, ELEMENT_NAMES, PLACE_ELEMENTS } from '../../game/elements';
import { MISSION_KINDS, PLACES } from '../../game/missions';
import { elementIcon } from '../../game/skills/icons';
import type { BiomeId } from '../../game/types';
import { SpriteBank } from '../../game/sprites';
import { ScreenMode, WeaponId } from '../../game/types';
import { WEAPON_LIST } from '../../game/weapons';
import { createEmberButton, EmberButtonOptions } from '../components';
import { getPixelHeroPortrait } from '../pixelPortraits';

export interface ScreenContext {
  readonly engine: GameEngine;
  readonly sprites: SpriteBank;
  readonly sound: SoundEngine;
  readonly rerender: (mode: ScreenMode) => void;
  readonly openSettings: () => void;
  readonly openGear: () => void;
  readonly returnToHubStation?: (station: 'blacksmith' | 'chest' | 'ember_altar') => void;
  readonly onHeroPreview?: () => void;
  readonly onCleanup: (fn: () => void) => void;
}

export function createHeroPortrait(weaponId: WeaponId, cls: string): HTMLCanvasElement {
  return getPixelHeroPortrait(weaponId, cls);
}

export function createPixelIcon(
  iconCanvas: HTMLCanvasElement | undefined,
  cls = 'relic-canvas'
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.className = cls;
  c.width = iconCanvas?.width ?? 10;
  c.height = iconCanvas?.height ?? 10;
  if (iconCanvas) {
    const ictx = c.getContext('2d')!;
    ictx.imageSmoothingEnabled = false;
    ictx.drawImage(iconCanvas, 0, 0);
  }
  return c;
}

export function formatTime(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function wireMenuSound(sound: SoundEngine, el: HTMLElement, isBack = false): void {
  el.addEventListener('mouseenter', () => sound.uiHover());
  el.addEventListener('click', () => {
    sound.unlock();
    if (isBack) sound.uiBack();
    else sound.uiConfirm();
  });
}

export function createScreenButton(
  sound: SoundEngine,
  opts: EmberButtonOptions & { isBack?: boolean }
): HTMLButtonElement {
  const btn = createEmberButton(opts);
  wireMenuSound(sound, btn, Boolean(opts.isBack));
  return btn;
}

export function appendSectionHeader(
  panel: HTMLElement,
  titleText: string,
  opts?: { kicker?: string; sub?: string }
): void {
  if (opts?.kicker) {
    const kicker = document.createElement('div');
    kicker.className = 'kicker';
    kicker.textContent = opts.kicker;
    panel.appendChild(kicker);
  }

  const title = document.createElement('h2');
  title.className = 'section-title';
  title.textContent = titleText;
  panel.appendChild(title);

  if (opts?.sub) {
    const sub = document.createElement('p');
    sub.className = 'section-sub';
    sub.textContent = opts.sub;
    panel.appendChild(sub);
  }
}

/** Cards for the kind of mission, and a row for where. */
export function buildMissionPicker(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const { kind, place } = engine.selectedMission;
  const box = document.createElement('div');
  box.className = 'mission-picker';
  const grid = document.createElement('div');
  grid.className = 'weapon-grid';
  for (const m of MISSION_KINDS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `mission-${m.kind}`;
    btn.className = `hero-card mission-card${m.kind === kind ? ' is-selected' : ''}`;
    btn.setAttribute('aria-pressed', String(m.kind === kind));
    for (const [cls, text] of [['hero-card-name', m.name], ['hero-card-weapon', m.length], ['mission-desc', m.desc]]) {
      const line = document.createElement('span');
      line.className = cls;
      line.textContent = text;
      btn.appendChild(line);
    }
    wireMenuSound(sound, btn);
    btn.addEventListener('click', () => {
      engine.setMission({ kind: m.kind, place });
      document.getElementById(btn.id)?.focus();
    });
    grid.appendChild(btn);
  }
  box.appendChild(grid);

  const row = document.createElement('div');
  row.className = 'ascension-row';
  // Kept in the layout for the Descent, so nothing jumps.
  if (kind === 'descent') row.style.visibility = 'hidden';
  const label = document.createElement('span');
  label.textContent = 'Where:';
  row.appendChild(label);
  PLACES.forEach((name, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `place-${i + 1}`;
    btn.className = `asc-btn${place === i + 1 ? ' is-active' : ''}`;
    btn.setAttribute('aria-pressed', String(place === i + 1));
    btn.disabled = kind === 'descent';
    btn.textContent = name;
    wireMenuSound(sound, btn);
    btn.addEventListener('click', () => {
      engine.setMission({ kind, place: i + 1 });
      document.getElementById(btn.id)?.focus();
    });
    row.appendChild(btn);
  });
  box.appendChild(row);
  const matchup = buildPlaceElements(place);
  if (kind === 'descent') matchup.style.visibility = 'hidden';
  box.appendChild(matchup);
  return box;
}

const PLACE_BIOMES: BiomeId[] = ['crypt', 'catacombs', 'sanctum'];

/** What a place's monsters are weak to and what they resist. */
export function buildPlaceElements(place: number): HTMLElement {
  const { weak, resists } = PLACE_ELEMENTS[PLACE_BIOMES[place - 1]];
  const line = document.createElement('div');
  line.className = 'place-elements';
  const part = (label: string, element: Element, cls: string): void => {
    const group = document.createElement('span');
    group.className = cls;
    const words = document.createElement('span');
    words.textContent = `${label} ${ELEMENT_NAMES[element]}`;
    group.append(createPixelIcon(elementIcon(element), 'place-element-icon'), words);
    line.appendChild(group);
  };
  part('Weak to', weak, 'is-weak');
  part('Resists', resists, 'is-resisted');
  return line;
}

export function buildCompactHeroSwitcher(ctx: ScreenContext): HTMLElement {
  const grid = document.createElement('div');
  grid.className = 'weapon-grid';

  WEAPON_LIST.forEach((h) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `hero-card${ctx.engine.selectedWeapon === h.id ? ' is-selected' : ''}`;
    btn.appendChild(createHeroPortrait(h.id, 'portrait-card-img'));

    const meta = document.createElement('div');
    meta.className = 'hero-card-meta';
    const nameEl = document.createElement('span');
    nameEl.className = 'hero-card-name';
    nameEl.textContent = h.heroName;
    const wepEl = document.createElement('span');
    wepEl.className = 'hero-card-weapon';
    wepEl.textContent = h.name;
    meta.appendChild(nameEl);
    meta.appendChild(wepEl);
    btn.appendChild(meta);

    wireMenuSound(ctx.sound, btn);
    btn.addEventListener('click', () => {
      ctx.engine.setSelectedWeapon(h.id);
      ctx.onHeroPreview?.();
    });
    grid.appendChild(btn);
  });

  return grid;
}

/** A material by its colour and name. Hovering says where it comes from. */
export function materialChip(material: (typeof MATERIALS)[number], count: string, className: string): HTMLElement {
  const chip = document.createElement('span');
  chip.className = className;
  chip.title = material.from;
  const mark = document.createElement('span');
  mark.className = 'material-mark';
  mark.style.background = material.color;
  chip.append(mark, document.createTextNode(`${material.name} ${count}`));
  return chip;
}
