import { MATERIALS } from '../../game/materials';
import { SoundEngine } from '../../game/audio';
import { GameEngine } from '../../game/engine';
import type { BiomeId } from '../../game/types';
import { SpriteBank } from '../../game/sprites';
import { ScreenMode, WeaponId } from '../../game/types';
import { createEmberButton, EmberButtonOptions } from '../components';
import { getPixelHeroPortrait } from '../pixelPortraits';

export interface ScreenContext {
  readonly engine: GameEngine;
  readonly sprites: SpriteBank;
  readonly sound: SoundEngine;
  readonly rerender: (mode: ScreenMode) => void;
  readonly openSettings: () => void;
  readonly openGear: () => void;
  /** Opens the Last Stand Ember boosts layer over the current screen, if the shell supports it. */
  readonly openLsBoosts?: () => void;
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

export const PLACE_BIOMES: BiomeId[] = ['crypt', 'catacombs', 'sanctum'];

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
