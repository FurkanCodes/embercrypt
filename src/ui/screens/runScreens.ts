import { Materials, MATERIALS } from '../../game/materials';
import type { MasteryGain } from '../../game/stash';
import { weaponName } from '../../game/gear';
import { missionName } from '../../game/missions';
import { gemIcon } from '../../game/skills/icons';
import type { GemFind } from '../../game/stash';
import { getUpgradeById } from '../../game/upgrades';
import { WEAPONS } from '../../game/weapons';
import { createEmberPanel } from '../components';
import { createGearButton } from './gearScreen';
import {
  appendSectionHeader,
  createPixelIcon,
  createScreenButton,
  formatTime,
  ScreenContext,
  wireMenuSound,
} from './screenHelpers';
import { materialChip } from './screenHelpers';

export function renderDraftScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--draft' });
  const local = engine.player;

  appendSectionHeader(panel, engine.bannerText || 'Choose a Relic', {
    sub: 'Click a card or press 1, 2, or 3',
  });

  const list = document.createElement('div');
  list.className = 'draft-tarot-list';

  engine.draftChoices.forEach((choice, idx) => {
    const isSkill = choice.id.startsWith('gem:') || choice.tag.toLowerCase().includes('skill');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `draft-card-${idx + 1}`;
    btn.className = `relic-tarot${choice.cursed ? ' is-cursed' : isSkill ? ' is-skill' : ''}`;

    const topBar = document.createElement('div');
    topBar.className = 'relic-tarot__top';

    const tag = document.createElement('span');
    tag.className = `relic-tag${choice.cursed ? ' relic-tag--cursed' : isSkill ? ' relic-tag--skill' : ''}`;
    tag.textContent = choice.tag;

    const key = document.createElement('span');
    key.className = 'relic-key';
    key.textContent = String(idx + 1);

    topBar.append(tag, key);

    const medallion = document.createElement('div');
    medallion.className = 'relic-tarot__medallion';
    medallion.appendChild(createPixelIcon(sprites.relicIcons[choice.icon], 'relic-canvas relic-canvas--lg'));

    const name = document.createElement('div');
    name.className = 'relic-name';
    const stacks = local.relics[choice.id] ?? 0;
    name.textContent = stacks > 0 ? `${choice.name} +${stacks + 1}` : choice.name;

    const rule = document.createElement('div');
    rule.className = 'relic-tarot__rule';

    const desc = document.createElement('div');
    desc.className = 'relic-desc';
    desc.textContent = choice.desc;

    btn.append(topBar, medallion, name, rule, desc);

    wireMenuSound(sound, btn);
    btn.addEventListener('click', () => engine.pickUpgrade(idx));
    list.appendChild(btn);
  });

  const footer = document.createElement('div');
  footer.className = 'draft-footer';
  const hasFree = local.rerolls > 0;
  const canAfford = hasFree || local.gold >= 15;
  footer.appendChild(
    createScreenButton(sound, {
      id: 'btn-draft-reroll',
      label: hasFree
        ? `Reroll (${local.rerolls} Free) [R]`
        : `Reroll (15G · ${local.gold}G) [R]`,
      variant: 'secondary',
      size: 'sm',
      disabled: !canAfford,
      onClick: () => engine.rerollDraft(),
    })
  );

  panel.appendChild(list);
  panel.appendChild(footer);
  return panel;
}

export function renderMerchantScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const panel = createEmberPanel();
  const local = engine.player;

  appendSectionHeader(panel, 'Ember Merchant', {
    sub: `Gold: ${local.gold}G · HP: ${local.hp}/${local.maxHp}`,
  });

  const list = document.createElement('div');
  list.className = 'shop-list';

  local.merchantItems.forEach((item, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'relic-option';
    btn.disabled = item.sold || local.gold < item.cost;

    const head = document.createElement('div');
    head.className = 'relic-head';

    const iconWrap = document.createElement('div');
    iconWrap.className = 'relic-icon-wrap';
    iconWrap.appendChild(createPixelIcon(sprites.relicIcons[item.icon]));

    const name = document.createElement('span');
    name.className = 'relic-name';
    name.textContent = item.name;
    iconWrap.appendChild(name);

    const cost = document.createElement('span');
    cost.className = 'relic-cost';
    cost.textContent = item.sold ? 'SOLD' : `${item.cost}G`;

    head.appendChild(iconWrap);
    head.appendChild(cost);

    const desc = document.createElement('div');
    desc.className = 'relic-desc';
    desc.textContent = item.desc;

    btn.appendChild(head);
    btn.appendChild(desc);
    wireMenuSound(sound, btn);
    btn.addEventListener('click', () => engine.buyMerchantItem(idx));
    list.appendChild(btn);
  });

  panel.appendChild(list);
  panel.appendChild(
    createScreenButton(sound, {
      label: 'Leave Shop',
      variant: 'primary',
      isBack: true,
      onClick: () => engine.togglePause(),
    })
  );
  return panel;
}

export function renderShrineScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const panel = createEmberPanel();
  const local = engine.player;

  appendSectionHeader(panel, 'Ancient Shrine', {
    sub: `Choose one blessing · HP: ${local.hp}/${local.maxHp} · Gold: ${local.gold}G`,
  });

  const list = document.createElement('div');
  list.className = 'draft-list';

  engine.shrineOptions.forEach((opt, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'relic-option';
    btn.disabled = !opt.affordable;

    const head = document.createElement('div');
    head.className = 'relic-head';

    const iconWrap = document.createElement('div');
    iconWrap.className = 'relic-icon-wrap';
    iconWrap.appendChild(createPixelIcon(sprites.relicIcons[opt.icon]));

    const tag = document.createElement('span');
    tag.className = 'relic-tag';
    tag.textContent = opt.costLabel;
    iconWrap.appendChild(tag);
    head.appendChild(iconWrap);

    const name = document.createElement('div');
    name.className = 'relic-name';
    name.textContent = opt.name;

    const desc = document.createElement('div');
    desc.className = 'relic-desc';
    desc.textContent = opt.desc;

    btn.appendChild(head);
    btn.appendChild(name);
    btn.appendChild(desc);
    wireMenuSound(sound, btn);
    btn.addEventListener('click', () => engine.chooseShrineOption(idx));
    list.appendChild(btn);
  });

  const footer = document.createElement('div');
  footer.className = 'draft-footer';
  footer.appendChild(
    createScreenButton(sound, {
      label: 'Leave (Esc)',
      variant: 'ghost',
      isBack: true,
      onClick: () => engine.togglePause(),
    })
  );

  panel.appendChild(list);
  panel.appendChild(footer);
  return panel;
}

export function renderPausedScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sprites, sound, rerender } = ctx;
  const panel = createEmberPanel();
  const local = engine.player;
  const h = WEAPONS[local.weaponId];
  const inHub = engine.room?.roomType === 'hub';

  appendSectionHeader(panel, 'Paused', {
    sub: inHub
      ? `${h.heroName} (${weaponName(local.weaponId, local.gear)}) · Sanctuary Hub${engine.roomCode ? ` · Room ${engine.roomCode}` : ''}`
      : `${h.heroName} (${weaponName(local.weaponId, local.gear)}) · Floor ${engine.room.floor} (${engine.room.biomeName}) · Chamber ${engine.room.roomIndex + 1}/4`,
  });

  if (local.relicOrder.length > 0) {
    const strip = document.createElement('div');
    strip.className = 'pause-relics';
    local.relicOrder.forEach((id) => {
      const def = getUpgradeById(id);
      if (!def) return;
      const chip = document.createElement('span');
      chip.className = 'pause-relic-chip';
      chip.appendChild(createPixelIcon(sprites.relicIcons[def.icon]));
      const count = local.relics[id] ?? 1;
      const txt = document.createElement('span');
      txt.textContent = count > 1 ? `${def.name} x${count}` : def.name;
      chip.appendChild(txt);
      strip.appendChild(chip);
    });
    panel.appendChild(strip);
  }

  const atStake = engine.findsToLose();
  if (atStake > 0) {
    const warning = document.createElement('p');
    warning.className = 'section-sub';
    warning.textContent = `Leaving or restarting now costs ${atStake} of the ${engine.finds.length} items you found.`;
    panel.appendChild(warning);
  }

  const row = document.createElement('div');
  row.className = 'action-row';
  row.appendChild(
    createScreenButton(sound, {
      label: 'Resume',
      variant: 'primary',
      onClick: () => engine.togglePause(),
    })
  );
  row.appendChild(
    createScreenButton(sound, {
      label: sound.isMuted() ? 'Audio: Off (M)' : 'Audio: On (M)',
      variant: 'ghost',
      size: 'sm',
      showRunes: false,
      onClick: () => {
        sound.toggleMute();
        rerender('paused');
      },
    })
  );
  row.appendChild(
    createScreenButton(sound, {
      label: sound.isMusicMuted() ? 'Music: Off (N)' : 'Music: On (N)',
      variant: 'ghost',
      size: 'sm',
      showRunes: false,
      onClick: () => {
        sound.toggleMusicMute();
        rerender('paused');
      },
    })
  );
  row.appendChild(
    createScreenButton(sound, {
      id: 'btn-settings',
      label: 'Settings',
      variant: 'ghost',
      size: 'sm',
      showRunes: false,
      onClick: ctx.openSettings,
    })
  );

  if (!inHub && engine.role !== 'guest') {
    row.appendChild(
      createScreenButton(sound, {
        label: 'Restart',
        variant: 'secondary',
        size: 'sm',
        showRunes: false,
        onClick: () => engine.startNewRun(),
      })
    );
    row.appendChild(
      createScreenButton(sound, {
        label: 'Return to Hub',
        variant: 'secondary',
        size: 'sm',
        showRunes: false,
        onClick: () => engine.chooseMission(),
      })
    );
  }
  if (inHub && engine.roomCode) {
    const copyBtn = createScreenButton(sound, {
      label: `Copy Code (${engine.roomCode})`,
      variant: 'secondary',
      size: 'sm',
      showRunes: false,
      onClick: () => {
        void navigator.clipboard?.writeText(engine.roomCode);
        const lbl = copyBtn.querySelector('.ec-btn__label');
        if (lbl) lbl.textContent = 'Copied!';
        window.setTimeout(() => {
          if (lbl) lbl.textContent = `Copy Code (${engine.roomCode})`;
        }, 1200);
      },
    });
    row.appendChild(copyBtn);
  }

  row.appendChild(
    createScreenButton(sound, {
      label: 'Title Screen',
      variant: 'danger',
      size: 'sm',
      showRunes: false,
      isBack: true,
      onClick: () => engine.returnToTitle(),
    })
  );

  panel.appendChild(row);
  return panel;
}

/** What the mission gave, and what failing it cost. */
function buildFinds({ engine, sprites }: ScreenContext): HTMLElement {
  const box = document.createElement('div');
  box.className = 'finds';
  const title = document.createElement('h3');
  title.className = 'gear-slot-title';
  const lost = engine.finds.filter((f) => f.lost).length;
  title.textContent = lost > 0 ? `Items found · ${lost} lost` : 'Items found';
  const strip = document.createElement('div');
  strip.className = 'pause-relics';
  for (const { item, rank, lost: isLost } of engine.finds) {
    const chip = document.createElement('span');
    chip.className = `pause-relic-chip${isLost ? ' is-lost' : ''}`;
    chip.appendChild(createPixelIcon(sprites.itemIcons[item.id]));
    const text = document.createElement('span');
    text.textContent = `${item.name} · ${isLost ? 'Lost' : rank === 1 ? 'New' : `Rank ${rank}`}`;
    chip.appendChild(text);
    strip.appendChild(chip);
  }
  box.append(title, strip);
  return box;
}

function buildMaterials(gain: Materials): HTMLElement {
  const box = document.createElement('div');
  box.className = 'finds';
  const title = document.createElement('h3');
  title.className = 'gear-slot-title';
  title.textContent = 'Materials kept';
  const strip = document.createElement('div');
  strip.className = 'pause-relics';
  for (const material of MATERIALS) {
    const count = gain[material.id];
    if (count) strip.appendChild(materialChip(material, `+${count}`, 'pause-relic-chip'));
  }
  box.append(title, strip);
  return box;
}

function buildMastery({ xp, from, to, rewards }: MasteryGain): HTMLElement {
  const box = document.createElement('div');
  box.className = 'finds';
  const title = document.createElement('h3');
  title.className = 'gear-slot-title';
  title.textContent = to > from ? `Mastery ${from} → ${to} · +${xp} XP` : `Mastery ${to} · +${xp} XP`;
  box.appendChild(title);
  if (rewards.length > 0) {
    const strip = document.createElement('div');
    strip.className = 'pause-relics';
    for (const reward of rewards) {
      const chip = document.createElement('span');
      chip.className = 'pause-relic-chip';
      chip.textContent = reward;
      strip.appendChild(chip);
    }
    box.appendChild(strip);
  }
  return box;
}

function buildGemsFound(found: GemFind[]): HTMLElement {
  const box = document.createElement('div');
  box.className = 'finds';
  const title = document.createElement('h3');
  title.className = 'gear-slot-title';
  title.textContent = 'Gems found';
  const strip = document.createElement('div');
  strip.className = 'pause-relics';
  for (const { gem, isNew, shards } of found) {
    const chip = document.createElement('span');
    chip.className = 'pause-relic-chip';
    chip.appendChild(createPixelIcon(gemIcon(gem)));
    const text = document.createElement('span');
    const gain = shards > 0 ? `Enough already: +${shards} Ember Shards` : isNew ? `New · ${gem.desc}` : 'One more copy';
    text.textContent = `${gem.name} · ${gain}`;
    chip.appendChild(text);
    strip.appendChild(chip);
  }
  box.append(title, strip);
  return box;
}

function buildRunSummaryPanel(
  ctx: ScreenContext,
  opts: {
    kicker: string;
    title: string;
    sub: string;
    stats: Array<[string, string | number]>;
    buildActions: (container: HTMLElement) => void;
  }
): HTMLElement {
  const panel = createEmberPanel();
  // In co-op these values come from another player's browser, so they are only ever set as text.
  const addText = (parent: HTMLElement, tag: string, className: string, text: string): void => {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    parent.appendChild(el);
  };
  panel.replaceChildren();
  addText(panel, 'div', 'kicker', opts.kicker);
  addText(panel, 'h2', 'section-title', opts.title);
  addText(panel, 'p', 'section-sub', opts.sub);
  const statsRow = document.createElement('div');
  statsRow.className = 'stats-row';
  for (const [label, val] of opts.stats) {
    const item = document.createElement('div');
    item.className = 'stat-item';
    addText(item, 'span', 'stat-label', label);
    addText(item, 'span', 'stat-value', String(val));
    statsRow.appendChild(item);
  }
  panel.appendChild(statsRow);
  const { gold: bankedGold, shards: bankedShards } = ctx.engine.lastBanked;
  if (bankedGold > 0 || bankedShards > 0) {
    addText(
      panel,
      'p',
      'section-sub',
      `Banked to Stash: ${[bankedGold > 0 ? `${bankedGold} Gold` : '', bankedShards > 0 ? `${bankedShards} Ember Shards` : ''].filter(Boolean).join(' · ')}`
    );
  }
  if (ctx.engine.finds.length > 0) panel.appendChild(buildFinds(ctx));
  if (ctx.engine.gemsFound.length > 0) panel.appendChild(buildGemsFound(ctx.engine.gemsFound));
  // What the end paid, and what was picked up along the way.
  const kept: Materials = {};
  for (const { id } of MATERIALS) {
    const count = (ctx.engine.materialsGain[id] ?? 0) + (ctx.engine.materialsFound[id] ?? 0);
    if (count > 0) kept[id] = count;
  }
  if (Object.keys(kept).length > 0) panel.appendChild(buildMaterials(kept));
  if (ctx.engine.masteryGain) panel.appendChild(buildMastery(ctx.engine.masteryGain));

  const actions = document.createElement('div');
  actions.className = 'action-row';
  opts.buildActions(actions);
  actions.appendChild(createGearButton(ctx));
  actions.appendChild(
    createScreenButton(ctx.sound, {
      id: 'btn-title',
      label: 'Title Screen',
      variant: 'ghost',
      isBack: true,
      onClick: () => ctx.engine.returnToTitle(),
    })
  );
  panel.appendChild(actions);
  return panel;
}

function nextMissionButton({ engine, sound }: ScreenContext, variant: 'primary' | 'secondary'): HTMLButtonElement {
  return createScreenButton(sound, { id: 'btn-next-mission', label: 'Return to Hub', variant, onClick: () => engine.chooseMission() });
}

export function renderVictoryScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const local = engine.player;
  const h = WEAPONS[local.weaponId];
  const totalKills = engine.players.reduce((s, pl) => s + pl.kills, 0);
  const totalScore = engine.players.reduce((s, pl) => s + pl.score, 0);

  const isDescent = engine.selectedMission.kind === 'descent';

  return buildRunSummaryPanel(ctx, {
    kicker: isDescent ? 'Pyre Sanctum Conquered' : missionName(engine.selectedMission),
    title: isDescent ? 'Crypt Cleared!' : 'Mission Complete!',
    sub: `${h.heroName} (${weaponName(local.weaponId, local.gear)}) · Heat Ascension ${local.ascensionLevel}`,
    stats: [
      ['Time', formatTime(local.runTime)],
      ['Score', totalScore],
      ['Slain', totalKills],
      ['Level', local.level],
    ],
    buildActions: (actions) => {
      if (engine.role !== 'guest') {
        if (isDescent) {
          actions.appendChild(
            createScreenButton(sound, {
              id: 'btn-endless',
              label: 'Continue Endless (Floor 4+)',
              variant: 'primary',
              onClick: () => engine.continueEndless(),
            })
          );
        }
        actions.appendChild(nextMissionButton(ctx, isDescent ? 'secondary' : 'primary'));
      } else {
        const wait = document.createElement('span');
        wait.className = 'waiting-text';
        wait.textContent = 'Waiting for host...';
        actions.appendChild(wait);
      }
    },
  });
}

export function renderGameOverScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const local = engine.player;
  const h = WEAPONS[local.weaponId];
  const totalKills = engine.players.reduce((s, pl) => s + pl.kills, 0);
  const totalScore = engine.players.reduce((s, pl) => s + pl.score, 0);

  return buildRunSummaryPanel(ctx, {
    kicker: `Slain in ${engine.room.biomeName}`,
    title: 'Run Ended',
    sub: `${h.heroName} (${weaponName(local.weaponId, local.gear)}) · ${formatTime(local.runTime)}`,
    stats: [
      engine.selectedMission.kind === 'descent' ? ['Floor', `${engine.room.floor}-${engine.room.roomIndex + 1}`] : ['Level', local.level],
      ['Score', totalScore],
      ['Slain', totalKills],
      ['Best', engine.records.bestScore],
    ],
    buildActions: (actions) => {
      actions.appendChild(
        createScreenButton(sound, {
          id: 'btn-retry',
          label: 'Try Again',
          variant: 'primary',
          onClick: () => engine.startNewRun(),
        })
      );
      if (engine.role !== 'guest') actions.appendChild(nextMissionButton(ctx, 'secondary'));
    },
  });
}
