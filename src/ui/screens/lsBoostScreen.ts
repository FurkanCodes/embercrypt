import { LS_BOOSTS, type LsBoostId } from '../../game/balance';
import { PALETTE } from '../../game/palette';
import { penIcon } from '../../game/skills/icons';
import { buyLsBoost, getLsState, getMaterials } from '../../game/stash';
import { createEmberPanel } from '../components';
import { appendSectionHeader, createPixelIcon, createScreenButton, materialChip, ScreenContext } from './screenHelpers';
import { createTipButton, createTipCard, type TipCard, zoomToWindow, el } from './tipCard';
import { MATERIALS } from '../../game/materials';

/** Boost icons, drawn with the same pen as skill icons. */
const BOOST_ICONS: Record<LsBoostId, (pen: (x: number, y: number, w: number, h: number, color: string) => void) => void> = {
  vigour: (pen) => {
    const heart = ['.XX...XX.', 'XXXXX.XXXX', 'XXXXXXXXXX', '.XXXXXXXX.', '..XXXXXX..', '...XXXX...', '....XX....'];
    heart.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === 'X') pen(4 + x, 3 + y, 1, 1, x === 6 && y === 1 ? '#ffd166' : PALETTE.CRIMSON); }));
  },
  quick_learner: (pen) => {
    pen(2, 4, 6, 10, '#f4e8d1');
    pen(10, 4, 6, 10, '#e8d9b8');
    pen(8, 4, 2, 10, PALETTE.EMBER_DARK);
    pen(3, 6, 4, 1, PALETTE.EMBER);
    pen(11, 6, 4, 1, PALETTE.EMBER);
    pen(3, 9, 4, 1, '#8a7a5a');
    pen(11, 9, 4, 1, '#8a7a5a');
    pen(14, 1, 2, 2, '#ffd166');
    pen(1, 1, 2, 2, '#ffd166');
  },
  light_step: (pen) => {
    pen(3, 2, 3, 8, PALETTE.EMBER_DARK);
    pen(3, 10, 8, 3, PALETTE.EMBER_DARK);
    pen(11, 11, 3, 2, PALETTE.EMBER);
    pen(5, 4, 2, 4, '#ffd166');
    pen(12, 4, 4, 1, PALETTE.CYAN);
    pen(13, 7, 4, 1, PALETTE.CYAN);
    pen(12, 10, 3, 1, PALETTE.CYAN);
  },
  second_choice: (pen) => {
    pen(3, 3, 9, 2, PALETTE.EMBER);
    pen(10, 3, 2, 4, PALETTE.EMBER);
    pen(8, 7, 2, 2, '#ffd166');
    pen(6, 11, 9, 2, PALETTE.CYAN);
    pen(6, 9, 2, 4, PALETTE.CYAN);
    pen(8, 11, 2, 2, '#ffd166');
    pen(4, 8, 2, 3, PALETTE.EMBER_DARK);
    pen(12, 8, 2, 3, PALETTE.EMBER_DARK);
  },
  steady_flame: (pen) => {
    pen(7, 2, 4, 3, PALETTE.EMBER);
    pen(6, 5, 6, 4, PALETTE.EMBER);
    pen(8, 9, 2, 3, '#ffd166');
    pen(7, 12, 4, 2, PALETTE.EMBER_DARK);
    pen(2, 15, 14, 1, PALETTE.EMBER_DARK);
    pen(4, 16, 10, 1, '#5a4632');
    pen(14, 5, 2, 2, PALETTE.EMBER);
    pen(2, 7, 2, 2, PALETTE.EMBER);
  },
};

function boostIcon(id: LsBoostId): HTMLCanvasElement {
  return penIcon(`lsboost:${id}`, BOOST_ICONS[id]);
}

function pips(rank: number, max: number): HTMLElement {
  const row = el('span', 'forge-pips');
  for (let i = 0; i < max; i++) row.appendChild(el('span', `forge-pip${i < rank ? ' is-set' : ''}`));
  return row;
}

/** Ember Dust boosts for Last Stand: small permanent edges, bought once, felt every run after. */
export function renderLsBoostsScreen(ctx: ScreenContext, onClose: () => void): HTMLElement {
  const { sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--altar overlay--merchant' });
  const tips: TipCard = createTipCard(panel);
  zoomToWindow(ctx, panel);

  const draw = (focusId?: string): void => {
    const state = getLsState();
    const dust = getMaterials().dust ?? 0;
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((child) => child.remove());
    tips.hide();

    appendSectionHeader(panel, 'Ember Boosts', { kicker: 'Last Stand only · paid in Ember Dust' });
    const mats = el('div', 'altar-stats');
    const dustMat = MATERIALS.find((m) => m.id === 'dust')!;
    mats.appendChild(materialChip(dustMat, String(dust), 'altar-stat'));
    panel.appendChild(mats);

    const body = el('div', 'altar-body');
    const grid = el('div', 'altar-wares ls-boost-grid');
    for (const id of Object.keys(LS_BOOSTS) as LsBoostId[]) {
      const def = LS_BOOSTS[id];
      const rank = state.lsBoosts[id] ?? 0;
      const maxed = rank >= def.costs.length;
      const cost = maxed ? undefined : def.costs[rank];
      const poor = cost !== undefined && dust < cost;
      const card = el('div', 'ls-boost-card');
      const main = createTipButton(sound, tips, {
        id: `lsboost-${id}`,
        className: `altar-tile ls-boost-main${maxed ? ' is-used' : ''}`,
        label: `${def.name}, rank ${rank} of ${def.costs.length}`,
        tip: () => ({
          title: def.name,
          meta: `Rank ${rank}/${def.costs.length} · ${maxed ? 'Maximum' : `${cost} Ember Dust`}`,
          text: def.desc,
          note: maxed ? 'Fully bought.' : poor ? `You need ${cost! - dust} more Ember Dust.` : 'Click Buy to spend Ember Dust.',
        }),
        onClick: () => undefined,
      });
      main.append(createPixelIcon(boostIcon(id), 'altar-icon'), el('span', 'merchant-ware-name', def.name));
      main.appendChild(pips(rank, def.costs.length));
      card.appendChild(main);
      const buy = createScreenButton(sound, {
        id: `lsboost-buy-${id}`,
        label: maxed ? 'Maximum' : `Buy · ${cost} dust`,
        variant: poor || maxed ? 'ghost' : 'primary',
        size: 'sm',
        showRunes: false,
        onClick: () => {
          if (maxed || poor || !buyLsBoost(id)) {
            sound.uiBack();
            return;
          }
          sound.buyItem();
          draw(`lsboost-buy-${id}`);
        },
      });
      buy.disabled = maxed || poor;
      card.appendChild(buy);
      grid.appendChild(card);
    }
    body.appendChild(grid);

    const done = createScreenButton(sound, { id: 'btn-lsboosts-done', label: 'Done (Esc)', variant: 'primary', isBack: true, onClick: onClose });
    panel.append(body, done, tips.card);
    queueMicrotask(() => (document.getElementById(focusId ?? '') ?? done)?.focus({ preventScroll: true }));
  };

  draw();
  return panel;
}
