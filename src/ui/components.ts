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

const SVG_NS = 'http://www.w3.org/2000/svg';

function createBtnFrame(chamfer: number, variant: EmberButtonVariant): HTMLElement {
  const frame = document.createElement('span');
  frame.className = 'ec-btn__frame';
  frame.setAttribute('aria-hidden', 'true');

  const bracketColor = variant === 'primary' ? '#ffe599' : '#8578aa';
  const rivetColor = variant === 'primary' ? '#fff4cc' : '#d99b32';
  const strokeOpacity = variant === 'ghost' ? '0.55' : '0.88';
  const rivetOpacity = variant === 'ghost' ? '0.45' : '0.84';
  const c = chamfer;
  const s = c + 8;

  const corners: { cls: string; d: string; rx: number; ry: number }[] = [
    { cls: 'tl', d: `M 0.8 ${s} L 0.8 ${c} L ${c} 0.8 L ${s} 0.8`, rx: c + 2, ry: 5 },
    { cls: 'tr', d: `M ${s - 0.8} ${s} L ${s - 0.8} ${c} L ${s - c} 0.8 L 0 0.8`, rx: s - c - 2, ry: 5 },
    { cls: 'br', d: `M ${s - 0.8} 0 L ${s - 0.8} ${s - c} L ${s - c} ${s - 0.8} L 0 ${s - 0.8}`, rx: s - c - 2, ry: s - 5 },
    { cls: 'bl', d: `M 0.8 0 L 0.8 ${s - c} L ${c} ${s - 0.8} L ${s} ${s - 0.8}`, rx: c + 2, ry: s - 5 },
  ];

  for (const item of corners) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', `ec-btn__corner ec-btn__corner--${item.cls}`);
    svg.setAttribute('width', String(s));
    svg.setAttribute('height', String(s));
    svg.setAttribute('viewBox', `0 0 ${s} ${s}`);

    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', item.d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', bracketColor);
    path.setAttribute('stroke-width', '1.6');
    path.setAttribute('stroke-opacity', strokeOpacity);
    svg.appendChild(path);

    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('cx', String(item.rx));
    dot.setAttribute('cy', String(item.ry));
    dot.setAttribute('r', '1.5');
    dot.setAttribute('fill', rivetColor);
    dot.setAttribute('fill-opacity', rivetOpacity);
    svg.appendChild(dot);

    frame.appendChild(svg);
  }

  return frame;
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

  const sheen = document.createElement('span');
  sheen.className = 'ec-btn__sheen';
  plate.appendChild(sheen);

  if (showRunes) {
    const rLeft = document.createElement('span');
    rLeft.className = 'ec-btn__rune ec-btn__rune--left';
    rLeft.textContent = '◆';
    plate.appendChild(rLeft);
  }

  const label = document.createElement('span');
  label.className = 'ec-btn__label';
  label.textContent = opts.label;
  plate.appendChild(label);

  if (showRunes) {
    const rRight = document.createElement('span');
    rRight.className = 'ec-btn__rune ec-btn__rune--right';
    rRight.textContent = '◆';
    plate.appendChild(rRight);
  }

  btn.appendChild(plate);
  btn.appendChild(createBtnFrame(size === 'sm' ? 6 : 9, variant));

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

export function createEmberTitleEmblem(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ec-title-emblem';

  const crest = document.createElementNS(SVG_NS, 'svg');
  crest.setAttribute('class', 'ec-title-crest');
  crest.setAttribute('viewBox', '0 0 80 34');
  crest.setAttribute('aria-hidden', 'true');
  crest.innerHTML = `
    <defs>
      <linearGradient id="ec-crest-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#fff4cc"/>
        <stop offset="55%" stop-color="#ffd166"/>
        <stop offset="100%" stop-color="#e8641c"/>
      </linearGradient>
    </defs>
    <path d="M40 2 L47 14 L56 9 L52 22 L68 25 L50 28 L40 32 L30 28 L12 25 L28 22 L24 9 L33 14 Z" fill="url(#ec-crest-grad)" stroke="#0d0a16" stroke-width="1.5"/>
    <path d="M40 8 L43 18 L40 24 L37 18 Z" fill="#fff9e6"/>
    <circle cx="10" cy="25" r="2" fill="#ffd166"/>
    <circle cx="70" cy="25" r="2" fill="#ffd166"/>
  `;

  const wordmark = document.createElement('h1');
  wordmark.className = 'ec-title-wordmark';
  wordmark.textContent = 'EMBERCRYPT';

  wrap.appendChild(crest);
  wrap.appendChild(wordmark);
  wrap.appendChild(createEmberDivider());
  return wrap;
}

export function createEmberPanel(opts?: { title?: boolean; className?: string }): HTMLDivElement {
  const panel = document.createElement('div');
  panel.className = `overlay ec-panel${opts?.title ? ' overlay--title' : ''}${opts?.className ? ` ${opts.className}` : ''}`;

  if (!opts?.title) {
    const corners = document.createElementNS(SVG_NS, 'svg');
    corners.setAttribute('class', 'ec-panel__corners');
    corners.setAttribute('viewBox', '0 0 400 260');
    corners.setAttribute('preserveAspectRatio', 'none');
    corners.setAttribute('aria-hidden', 'true');
    corners.innerHTML = `
      <path d="M2 22 L2 2 L24 2" fill="none" stroke="#ffd166" stroke-width="1.8" stroke-opacity="0.72"/>
      <path d="M376 2 L398 2 L398 22" fill="none" stroke="#ffd166" stroke-width="1.8" stroke-opacity="0.72"/>
      <path d="M2 238 L2 258 L24 258" fill="none" stroke="#ffd166" stroke-width="1.8" stroke-opacity="0.72"/>
      <path d="M376 258 L398 258 L398 238" fill="none" stroke="#ffd166" stroke-width="1.8" stroke-opacity="0.72"/>
      <circle cx="7" cy="7" r="1.6" fill="#ffd166" fill-opacity="0.8"/>
      <circle cx="393" cy="7" r="1.6" fill="#ffd166" fill-opacity="0.8"/>
      <circle cx="7" cy="253" r="1.6" fill="#ffd166" fill-opacity="0.8"/>
      <circle cx="393" cy="253" r="1.6" fill="#ffd166" fill-opacity="0.8"/>
    `;
    panel.appendChild(corners);
  }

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
