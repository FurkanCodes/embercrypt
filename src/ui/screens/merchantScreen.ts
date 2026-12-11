import { MATERIALS } from '../../game/materials';
import {
  buyDustBundle,
  buyHubMerchantItem,
  DUST_BUNDLE,
  getHubMerchantStock,
  getMaterials,
  getWallet,
  MERCHANT_REFRESH_COST,
  merchantPrice,
  rerollMerchantStock,
} from '../../game/stash';
import type { MerchantItem } from '../../game/types';
import { getUpgradeById } from '../../game/upgrades';
import { WEAPONS } from '../../game/weapons';
import { createEmberPanel } from '../components';
import { clonePixelIcon } from '../pixelChrome';
import { appendSectionHeader, createPixelIcon, createScreenButton, materialChip, ScreenContext } from './screenHelpers';
import { createTipButton, createTipCard, type Tip, type TipCard, zoomToWindow } from './tipCard';
import { getSkill } from '../../game/skills';
import { skillIcon } from '../../game/skills/icons';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** What a ware is, in a word. */
const KIND_NAMES: Record<MerchantItem['kind'], string> = {
  relic: 'Relic',
  heal: 'Healing',
  max_hp: 'Max health',
  reroll: 'Reroll',
};

/** The ware that was bought last, so the next screen can put the mouse and keys back on it. */
let lastWare = '';

/** One thing for sale: its picture, name and price. What it does is on the card. */
function wareTile(
  ctx: ScreenContext,
  tips: TipCard,
  opts: { id: string; name: string; price: string; icon: HTMLCanvasElement | undefined; tip: Tip; state: 'ok' | 'poor' | 'sold'; refusal: string; onBuy: () => void }
): HTMLButtonElement {
  const { sound } = ctx;
  const btn = createTipButton(sound, tips, {
    id: opts.id,
    className: `altar-tile merchant-ware${opts.state === 'ok' ? '' : ' is-unfit'}${opts.state === 'poor' ? ' is-poor' : ''}`,
    label: `${opts.name}, ${opts.state === 'sold' ? 'sold' : opts.price}`,
    tip: () => opts.tip,
    onClick: () => {
      if (opts.state !== 'ok') {
        sound.uiBack();
        // Nothing redraws, so the reason goes on the card that is already open.
        tips.show(btn, { ...opts.tip, note: opts.refusal });
        return;
      }
      opts.onBuy();
    },
  });
  btn.append(createPixelIcon(opts.icon, 'altar-icon'), el('span', 'merchant-ware-name', opts.name), el('span', 'merchant-ware-price', opts.state === 'sold' ? 'Sold' : opts.price));
  return btn;
}

/** The Ember Merchant who turns up in a run. Spends the gold found in it. */
export function renderMerchantScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--altar overlay--merchant' });
  const tips = createTipCard(panel);
  const local = engine.player;
  zoomToWindow(ctx, panel);

  appendSectionHeader(panel, 'Ember Merchant', { kicker: 'Spend your gold' });
  const stats = el('div', 'altar-stats');
  stats.append(el('span', 'altar-stat', `${local.gold}G`), el('span', 'altar-stat', `HP ${local.hp}/${local.maxHp}`));

  const body = el('div', 'altar-body');
  const grid = el('div', 'altar-wares');
  local.merchantItems.forEach((item, idx) => {
    const sold = item.sold;
    const poor = !sold && local.gold < item.cost;
    const def = item.upgradeId ? getUpgradeById(item.upgradeId) : undefined;
    const have = item.upgradeId ? (local.relics[item.upgradeId] ?? 0) : 0;
    const kind = `${def?.tag ?? KIND_NAMES[item.kind]}${have > 0 ? ` · you have ${have}` : ''}`;
    grid.appendChild(
      wareTile(ctx, tips, {
        id: `merchant-ware-${idx}`,
        name: item.name,
        price: `${item.cost}G`,
        icon: item.upgradeId?.startsWith('skill:') ? skillIcon(getSkill(item.upgradeId.slice('skill:'.length))!) : sprites.relicIcons[item.icon],
        tip: {
          title: item.name,
          meta: `${kind} · ${item.cost}G`,
          text: item.desc,
          note: sold ? 'Already bought.' : poor ? `You need ${item.cost - local.gold} more gold.` : 'Click to buy.',
        },
        state: sold ? 'sold' : poor ? 'poor' : 'ok',
        refusal: sold ? 'Already bought.' : `You need ${item.cost - local.gold} more gold.`,
        onBuy: () => {
          lastWare = `merchant-ware-${idx}`;
          engine.buyMerchantItem(idx);
        },
      })
    );
  });
  if (!local.merchantItems.length) grid.appendChild(el('p', 'altar-empty', 'Nothing left for sale.'));
  body.appendChild(grid);

  const leave = createScreenButton(sound, { id: 'btn-merchant-leave', label: 'Leave Shop (Esc)', variant: 'primary', isBack: true, onClick: () => engine.togglePause() });
  panel.append(stats, body, leave, tips.card);

  // A purchase draws this screen again; the mouse or keys go back to where they were.
  queueMicrotask(() => {
    const again = lastWare ? (document.getElementById(lastWare) as HTMLButtonElement | null) : null;
    (again ?? leave).focus({ preventScroll: true });
    lastWare = '';
  });
  return panel;
}

/** The Sanctuary's merchant: gear and dust for the gold the hero has saved. */
export function renderHubMerchantScreen(ctx: ScreenContext, onClose: () => void): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--altar overlay--merchant' });
  const tips = createTipCard(panel);
  zoomToWindow(ctx, panel);

  const draw = (focusId?: string, notice?: string): void => {
    const hero = engine.selectedWeapon;
    const wallet = getWallet();
    const owned = getMaterials();
    const stock = getHubMerchantStock(hero);
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((child) => child.remove());
    tips.hide();

    appendSectionHeader(panel, 'Ember Merchant', { kicker: `${WEAPONS[hero].heroName} · Sanctuary stock` });

    // What there is to spend.
    const mats = el('div', 'altar-stats');
    const gold = el('span', 'altar-stat');
    gold.append(clonePixelIcon('coin'), document.createTextNode(`${wallet.gold}G`));
    mats.appendChild(gold);
    for (const material of MATERIALS) mats.appendChild(materialChip(material, String(owned[material.id] ?? 0), 'altar-stat'));

    const body = el('div', 'altar-body');
    body.appendChild(el('p', notice ? 'forge-notice' : 'altar-empty', notice ?? 'New wares arrive after every mission.'));

    const grid = el('div', 'altar-wares');
    for (const item of stock) {
      const price = merchantPrice(item.id);
      const poor = wallet.gold < price;
      const slot = item.slot.charAt(0).toUpperCase() + item.slot.slice(1);
      grid.appendChild(
        wareTile(ctx, tips, {
          id: `hub-buy-${item.id}`,
          name: item.name,
          price: `${price}G`,
          icon: sprites.itemIcons[item.id],
          tip: { title: item.name, meta: `New ${slot} · ${price}G`, text: item.desc, note: poor ? `You need ${price - wallet.gold} more gold.` : 'Click to buy. It goes to your gear chest.' },
          state: poor ? 'poor' : 'ok',
          refusal: `You need ${price - wallet.gold} more gold.`,
          onBuy: () => {
            const bought = buyHubMerchantItem(item.id, hero);
            if (!bought) return;
            sound.buyItem();
            engine.syncHubGear();
            draw(`hub-buy-${item.id}`, `Bought ${bought.item.name}.`);
          },
        })
      );
    }
    const dustPoor = wallet.gold < DUST_BUNDLE.gold;
    grid.appendChild(
      wareTile(ctx, tips, {
        id: 'hub-buy-dust',
        name: `${DUST_BUNDLE.dust} Ember Dust`,
        price: `${DUST_BUNDLE.gold}G`,
        icon: sprites.materialDrops.dust,
        tip: {
          title: `${DUST_BUNDLE.dust} Ember Dust`,
          meta: `Material · ${DUST_BUNDLE.gold}G`,
          text: 'Forge cinder. Makes gear and pays for Stage I modifiers at the Ember Forge.',
          note: dustPoor ? `You need ${DUST_BUNDLE.gold - wallet.gold} more gold.` : 'Click to buy.',
        },
        state: dustPoor ? 'poor' : 'ok',
        refusal: `You need ${DUST_BUNDLE.gold - wallet.gold} more gold.`,
        onBuy: () => {
          if (!buyDustBundle()) return;
          sound.buyItem();
          draw('hub-buy-dust', `Bought ${DUST_BUNDLE.dust} Ember Dust.`);
        },
      })
    );
    body.appendChild(grid);

    // Swapping the wares is a wide row below them.
    const refreshPoor = wallet.gold < MERCHANT_REFRESH_COST;
    const refresh = createTipButton(sound, tips, {
      id: 'btn-merchant-reroll',
      className: `altar-row${refreshPoor ? ' is-unfit' : ''}`,
      label: `Refresh stock, ${MERCHANT_REFRESH_COST}G`,
      tip: () => ({
        title: 'Refresh stock',
        meta: `${MERCHANT_REFRESH_COST}G`,
        text: 'Swaps these wares for new ones now, instead of waiting for the next mission.',
        note: refreshPoor ? `You need ${MERCHANT_REFRESH_COST - wallet.gold} more gold.` : 'Click to refresh.',
      }),
      onClick: () => {
        if (refreshPoor || !rerollMerchantStock(hero)) {
          sound.uiBack();
          return;
        }
        sound.buyItem();
        draw('btn-merchant-reroll', 'Stock refreshed.');
      },
    });
    refresh.append(el('span', 'altar-row-label', 'Refresh stock'), el('span', 'altar-row-value', `${MERCHANT_REFRESH_COST}G`));
    body.appendChild(el('div', 'altar-rows')).appendChild(refresh);

    const done = createScreenButton(sound, { id: 'btn-hub-done', label: 'Done (Esc)', variant: 'primary', isBack: true, onClick: onClose });
    panel.append(mats, body, done, tips.card);
    queueMicrotask(() => document.getElementById(focusId ?? 'btn-hub-done')?.focus({ preventScroll: true }));
  };

  draw();
  return panel;
}
