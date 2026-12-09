import { createEmberPanel } from '../components';
import { appendSectionHeader, createPixelIcon, createScreenButton, ScreenContext } from './screenHelpers';
import { createTipButton, createTipCard, zoomToWindow } from './tipCard';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** The Ancient Shrine: one blessing, once. Each is a wide row, so what it costs and gives is all in view. */
export function renderShrineScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--altar overlay--shrine' });
  const tips = createTipCard(panel);
  const local = engine.player;
  zoomToWindow(ctx, panel);

  appendSectionHeader(panel, 'Ancient Shrine', { kicker: 'Choose one blessing' });
  const stats = el('div', 'altar-stats');
  stats.append(el('span', 'altar-stat', `HP ${local.hp}/${local.maxHp}`), el('span', 'altar-stat', `${local.gold}G`));

  const body = el('div', 'altar-body');
  body.appendChild(el('p', 'altar-empty', 'You can take only one, and only once.'));
  const list = el('div', 'altar-rows');
  engine.shrineOptions.forEach((opt, idx) => {
    const about = {
      title: opt.name,
      meta: opt.costLabel,
      text: opt.desc,
      note: opt.affordable ? 'Click to take this blessing.' : `You can't pay for this: ${opt.costLabel.toLowerCase()}.`,
    };
    const btn = createTipButton(sound, tips, {
      id: `shrine-option-${idx}`,
      className: `altar-row shrine-option${opt.affordable ? '' : ' is-unfit'}`,
      label: `${opt.name}. ${opt.costLabel}. ${opt.desc}`,
      tip: () => about,
      onClick: () => {
        if (!opt.affordable) {
          sound.uiBack();
          tips.show(btn, about);
          return;
        }
        engine.chooseShrineOption(idx);
      },
    });
    const words = el('span', 'shrine-words');
    const top = el('span', 'shrine-top');
    top.append(el('span', 'altar-row-label', opt.name), el('span', 'shrine-cost', opt.costLabel));
    words.append(top, el('span', 'shrine-desc', opt.desc));
    btn.append(createPixelIcon(sprites.relicIcons[opt.icon], 'altar-icon'), words);
    list.appendChild(btn);
  });
  body.appendChild(list);

  const leave = createScreenButton(sound, { id: 'btn-shrine-leave', label: 'Leave (Esc)', variant: 'primary', isBack: true, onClick: () => engine.togglePause() });
  panel.append(stats, body, leave, tips.card);
  queueMicrotask(() => leave.focus({ preventScroll: true }));
  return panel;
}
