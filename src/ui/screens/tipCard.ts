import type { SoundEngine } from '../../game/audio';
import { type ScreenContext, wireMenuSound } from './screenHelpers';

/** A new element with a class and some text. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** What the card beside a left-hand panel says about whatever is under the mouse. */
export interface Tip {
  title: string;
  /** Small words under the title: a cost, a key, a count. */
  meta?: string;
  text: string;
  /** What clicking does, or why it won't. */
  note?: string;
}

/** The panel is drawn for this window, and grows or shrinks with others. */
const DRAWN_FOR = { width: 1380, height: 780 };
/** The hero bar takes about this much of that height at the bottom. */
const HUD_HEIGHT = 96;

/** How much to scale something drawn for a 1380 by 780 window. */
export function windowZoom(): number {
  const zoom = Math.min(window.innerWidth / DRAWN_FOR.width, window.innerHeight / DRAWN_FOR.height);
  // Narrower than this and the words are too small; wider and the hero bar is covered.
  return Math.min(2.8, Math.max(0.72, zoom));
}

/** Scales a left-hand panel to the window, and keeps doing so until the screen closes. */
export function zoomToWindow(ctx: ScreenContext, panel: HTMLElement): void {
  const fit = (): void => {
    panel.style.zoom = String(windowZoom());
  };
  fit();
  window.addEventListener('resize', fit);
  ctx.onCleanup(() => window.removeEventListener('resize', fit));
}

/** The hover card, styled like the Ember Altar's. Add `card` to the panel after each redraw. */
export function createTipCard(panel: HTMLElement): { card: HTMLElement; show: (anchor: HTMLElement, tip: Tip) => void; hide: () => void } {
  const card = document.createElement('div');
  card.className = 'altar-card';
  card.id = 'altar-card';
  card.setAttribute('role', 'tooltip');

  const line = (cls: string, text: string): HTMLElement => {
    const node = document.createElement('div');
    node.className = cls;
    node.textContent = text;
    return node;
  };

  const show = (anchor: HTMLElement, tip: Tip): void => {
    card.replaceChildren(line('altar-card-title', tip.title));
    if (tip.meta) card.appendChild(line('altar-card-meta', tip.meta));
    card.appendChild(line('altar-card-text', tip.text));
    if (tip.note) card.appendChild(line('altar-card-note', tip.note));
    card.classList.add('is-shown');
    // Level with what it describes, but never off the screen or over the HUD. Screen pixels are `zoom` times ours.
    const zoom = Number(panel.style.zoom) || 1;
    const box = panel.getBoundingClientRect();
    const top = (anchor.getBoundingClientRect().top - box.top) / zoom;
    card.style.top = `${Math.max(8, Math.min(top, box.height / zoom - card.offsetHeight - HUD_HEIGHT))}px`;
  };
  const hide = (): void => card.classList.remove('is-shown');
  return { card, show, hide };
}

/** The hover card of one panel, as `createTipCard` makes it. */
export type TipCard = ReturnType<typeof createTipCard>;

/**
 * A button that shows `tip` on the card while it is hovered or focused.
 * `refusal` is why the last click did nothing; it is added to the card of the button it was for.
 */
export function createTipButton(
  sound: SoundEngine,
  tips: TipCard,
  opts: { id: string; className: string; label: string; tip: (() => Tip) | null; onClick: () => void; refusal?: () => string }
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = opts.id;
  btn.className = opts.className;
  btn.setAttribute('aria-label', opts.label);
  wireMenuSound(sound, btn);
  if (opts.tip) {
    const tip = opts.tip;
    btn.setAttribute('aria-describedby', tips.card.id);
    const show = (): void => {
      const about = tip();
      const refused = opts.refusal?.() ?? '';
      tips.show(btn, refused ? { ...about, note: refused } : about);
    };
    btn.addEventListener('mouseenter', show);
    btn.addEventListener('focus', show);
    btn.addEventListener('mouseleave', tips.hide);
    btn.addEventListener('blur', tips.hide);
  }
  btn.addEventListener('click', opts.onClick);
  return btn;
}
