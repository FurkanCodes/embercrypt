import { clonePixelIcon, createPixelTitleLogo } from './pixelChrome';

export type EmberButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type EmberButtonSize = 'md' | 'sm' | 'menu';

export interface EmberButtonOptions {
  label: string;
  variant?: EmberButtonVariant;
  size?: EmberButtonSize;
  id?: string;
  disabled?: boolean;
  onClick?: () => void;
  showRunes?: boolean;
}

export function createEmberButton(opts: EmberButtonOptions): HTMLButtonElement {
  const variant = opts.variant ?? 'secondary';
  const size = opts.size ?? 'md';
  const showRunes = opts.showRunes ?? size !== 'sm';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `ec-btn ec-btn--${variant}${size === 'md' ? '' : ` ec-btn--${size}`}`;
  if (opts.id) btn.id = opts.id;
  if (opts.disabled) btn.disabled = true;

  const plate = document.createElement('span');
  plate.className = 'ec-btn__plate';

  if (size === 'menu') {
    const flame = clonePixelIcon('flame', 'ec-btn__cursor');
    flame.setAttribute('aria-hidden', 'true');
    plate.appendChild(flame);
  } else if (showRunes) {
    const rLeft = document.createElement('span');
    rLeft.className = 'ec-btn__rune ec-btn__rune--left';
    rLeft.textContent = '◆';
    plate.appendChild(rLeft);
  }

  const label = document.createElement('span');
  label.className = 'ec-btn__label';
  label.textContent = opts.label;
  plate.appendChild(label);

  if (size !== 'menu' && showRunes) {
    const rRight = document.createElement('span');
    rRight.className = 'ec-btn__rune ec-btn__rune--right';
    rRight.textContent = '◆';
    plate.appendChild(rRight);
  }

  btn.appendChild(plate);

  if (opts.onClick) {
    btn.addEventListener('click', opts.onClick);
  }

  return btn;
}

export function createEmberDivider(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ec-divider';
  wrap.innerHTML = `
    <span class="ec-divider__line"></span>
    <span class="ec-divider__gem">◆</span>
    <span class="ec-divider__line ec-divider__line--right"></span>
  `;
  return wrap;
}

export function createEmberTitleEmblem(onCleanup?: (fn: () => void) => void): HTMLElement {
  return createPixelTitleLogo(onCleanup);
}

export function createEmberPanel(opts?: { title?: boolean; className?: string }): HTMLDivElement {
  const panel = document.createElement('div');
  panel.className = `overlay ec-panel${opts?.title ? ' overlay--title' : ''}${opts?.className ? ` ${opts.className}` : ''}`;
  return panel;
}

export function createEmberHeroPill(opts: {
  portraitEl: HTMLElement;
  heroName: string;
  detail: string;
}): HTMLDivElement {
  const pill = document.createElement('div');
  pill.className = 'ec-hero-pill';
  pill.appendChild(opts.portraitEl);

  const text = document.createElement('div');
  text.className = 'ec-hero-pill__text';

  const hero = document.createElement('span');
  hero.className = 'ec-hero-pill__hero';
  hero.textContent = opts.heroName;

  const sep = document.createElement('span');
  sep.className = 'ec-hero-pill__sep';
  sep.textContent = '◆';

  const weapon = document.createElement('span');
  weapon.className = 'ec-hero-pill__weapon';
  weapon.textContent = opts.detail;

  text.appendChild(hero);
  text.appendChild(sep);
  text.appendChild(weapon);
  pill.appendChild(text);
  return pill;
}
