import { DESCENT, LAST_STAND } from '../../game/balance';
import { computeDescentHaul, getDescentFloor, pickSafePocketIndex } from '../../game/descent';
import { buildForgeCallout, CombatReport, DamageCategory } from '../../game/diagnostics';
import { Materials, MATERIALS, materialsFor } from '../../game/materials';
import { getDiagnosticStash, type MasteryGain } from '../../game/stash';
import { weaponName } from '../../game/gear';
import { missionName, SURVIVE_SEC } from '../../game/missions';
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
    const isEvo = choice.tag === 'Evolution';
    const isSkill = !isEvo && (choice.id.startsWith('gem:') || choice.tag.toLowerCase().includes('skill'));
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `draft-card-${idx + 1}`;
    btn.className = `relic-tarot${choice.cursed ? ' is-cursed' : isEvo ? ' is-evolution' : isSkill ? ' is-skill' : ''}`;

    const topBar = document.createElement('div');
    topBar.className = 'relic-tarot__top';

    const tag = document.createElement('span');
    tag.className = `relic-tag${choice.cursed ? ' relic-tag--cursed' : isEvo ? ' relic-tag--evolution' : isSkill ? ' relic-tag--skill' : ''}`;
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
  for (const { item, lost: isLost, safePocket } of engine.finds) {
    const chip = document.createElement('span');
    chip.className = `pause-relic-chip${isLost ? ' is-lost' : safePocket ? ' is-safe-pocket' : ''}`;
    chip.appendChild(createPixelIcon(sprites.itemIcons[item.id]));
    const text = document.createElement('span');
    text.textContent = `${item.name} · ${isLost ? 'Lost' : safePocket ? 'Safe Pocket' : 'New'}`;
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
  for (const { gem, isNew, dust } of found) {
    const chip = document.createElement('span');
    chip.className = 'pause-relic-chip';
    chip.appendChild(createPixelIcon(gemIcon(gem)));
    const text = document.createElement('span');
    const gain = dust > 0 ? `Enough already: +${dust} Ember Dust` : isNew ? `New · ${gem.desc}` : 'One more copy';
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
    extraContent?: HTMLElement[];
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
  if (opts.extraContent) {
    for (const block of opts.extraContent) panel.appendChild(block);
  }
  const { gold: bankedGold } = ctx.engine.lastBanked;
  if (bankedGold > 0) {
    addText(panel, 'p', 'section-sub', `Banked to Stash: ${bankedGold} Gold`);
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
  if (ctx.engine.newTrials.length > 0) {
    const tBox = document.createElement('div');
    tBox.className = 'finds';
    const tHead = document.createElement('h3');
    tHead.className = 'gear-slot-title';
    tHead.textContent = 'Crypt Mastery Trials Completed!';
    const strip = document.createElement('div');
    strip.className = 'pause-relics';
    for (const trial of ctx.engine.newTrials) {
      const chip = document.createElement('span');
      chip.className = 'pause-relic-chip is-safe-pocket';
      chip.textContent = `${trial.name} · ${trial.rewardLabel}`;
      strip.appendChild(chip);
    }
    tBox.append(tHead, strip);
    panel.appendChild(tBox);
  }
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
  const isSurvive = engine.selectedMission.kind === 'survive' && !isDescent;
  const otKills = engine.room.mission?.overtimeKills ?? 0;
  const extractedAt = engine.descentExtractedFloor;
  const descentFloor = extractedAt > 0 ? extractedAt : engine.room.floor;
  const descentInfo = isDescent ? getDescentFloor(descentFloor) : null;
  const stats: Array<[string, string | number]> = [
    ['Time', formatTime(local.runTime)],
    ['Score', totalScore],
    ['Slain', totalKills],
    ['Level', local.level],
  ];
  if (isDescent && descentInfo) {
    stats.unshift(['Depth', `F${descentFloor} (${descentInfo.depthMult}×)`]);
  }
  if (isSurvive) {
    stats.push(['Record', formatTime(Math.max(engine.records.bestSurviveSec ?? 0, Math.round(local.runTime)))]);
    if (otKills > 0) stats.push(['Overtime', otKills]);
  }

  const partialExtract = isDescent && extractedAt > 0 && extractedAt < DESCENT.totalFloors;
  return buildRunSummaryPanel(ctx, {
    kicker: isDescent ? (descentInfo?.name ?? 'The Abyss') : missionName(engine.selectedMission),
    title: partialExtract ? 'Extracted Safely!' : isDescent ? 'Abyss Conquered!' : 'Mission Complete!',
    sub: `${h.heroName} (${weaponName(local.weaponId, local.gear)}) · Heat Ascension ${local.ascensionLevel}`,
    stats,
    buildActions: (actions) => {
      if (engine.role !== 'guest') {
        if (isDescent && !local.extracted && engine.room.floor >= DESCENT.totalFloors) {
          actions.appendChild(
            createScreenButton(sound, {
              id: 'btn-endless',
              label: `Continue Endless (Floor ${DESCENT.totalFloors + 1}+)`,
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

const CATEGORY_META: Array<{ key: DamageCategory; label: string }> = [
  { key: 'boss', label: 'Boss' },
  { key: 'melee', label: 'Melee' },
  { key: 'projectile', label: 'Projectiles' },
  { key: 'hazard', label: 'Hazards' },
];

function buildDiagnosticsSection(ctx: ScreenContext, report: CombatReport): HTMLElement[] {
  const { engine, sound } = ctx;
  const local = engine.player;
  const blocks: HTMLElement[] = [];

  if (report.totalHpLost > 0 || report.totalWardAbsorbed > 0 || report.recentHits.length > 0) {
    const box = document.createElement('div');
    box.className = 'finds death-diag';
    const heading = document.createElement('h3');
    heading.className = 'gear-slot-title';
    heading.textContent = 'Post-Death Diagnostics';
    box.appendChild(heading);

    if (report.fatalHit) {
      const fatal = document.createElement('div');
      fatal.className = 'diag-fatal';
      const f = report.fatalHit;
      fatal.textContent = `Felled by ${f.source} (${f.hpLost} dmg${f.duringBurnout ? ' · Burnt Out' : ''})`;
      box.appendChild(fatal);
    }

    if (report.totalHpLost > 0) {
      const bar = document.createElement('div');
      bar.className = 'diag-bar';
      for (const { key } of CATEGORY_META) {
        const val = report.byCategory[key];
        if (val <= 0) continue;
        const seg = document.createElement('div');
        seg.className = `diag-bar__seg diag-bar__seg--${key}`;
        seg.style.width = `${Math.max(4, Math.round((val / report.totalHpLost) * 100))}%`;
        bar.appendChild(seg);
      }
      box.appendChild(bar);
    }

    const legend = document.createElement('div');
    legend.className = 'pause-relics';
    for (const { key, label } of CATEGORY_META) {
      const val = report.byCategory[key];
      if (val <= 0) continue;
      const pct = report.totalHpLost > 0 ? Math.round((val / report.totalHpLost) * 100) : 0;
      const chip = document.createElement('span');
      chip.className = `pause-relic-chip diag-chip--${key}`;
      chip.textContent = `${label}: ${val} (${pct}%)`;
      legend.appendChild(chip);
    }
    const defArmour = document.createElement('span');
    defArmour.className = 'pause-relic-chip';
    defArmour.textContent = `Armour blocked ~${report.totalArmourSaved}`;
    legend.appendChild(defArmour);
    const defWard = document.createElement('span');
    defWard.className = 'pause-relic-chip';
    defWard.textContent = `Ward soaked ${Math.round(report.totalWardAbsorbed)}`;
    legend.appendChild(defWard);
    if (report.burnouts > 0) {
      const burnChip = document.createElement('span');
      burnChip.className = 'pause-relic-chip';
      burnChip.textContent = `Burnouts: ${report.burnouts}`;
      legend.appendChild(burnChip);
    }
    box.appendChild(legend);

    if (report.recentHits.length > 0) {
      const hitsList = document.createElement('div');
      hitsList.className = 'diag-hits';
      for (const h of [...report.recentHits].reverse()) {
        const row = document.createElement('div');
        row.className = 'diag-hit-row';
        const left = document.createElement('span');
        left.textContent = `${formatTime(h.time)} · ${h.source}${h.duringBurnout ? ' [Burnout]' : ''}`;
        const right = document.createElement('span');
        const wardNote = h.warded > 0 ? ` (${h.warded} warded)` : '';
        right.textContent = `-${h.hpLost} HP${wardNote}`;
        row.append(left, right);
        hitsList.appendChild(row);
      }
      box.appendChild(hitsList);
    }
    blocks.push(box);
  }

  const callout = buildForgeCallout(report, local, getDiagnosticStash());
  const card = document.createElement('div');
  card.className = `finds forge-callout${callout.suggestion.affordable ? ' forge-callout--ready' : ''}`;

  const top = document.createElement('div');
  top.className = 'forge-callout__head';
  const title = document.createElement('strong');
  title.textContent = callout.headline;
  const status = document.createElement('span');
  status.className = `forge-callout__badge${callout.suggestion.affordable ? ' is-ready' : ''}`;
  status.textContent = callout.suggestion.affordable ? 'Ready to Forge' : 'Need materials';
  top.append(title, status);
  card.appendChild(top);

  const detail = document.createElement('div');
  detail.className = 'gear-card-desc';
  detail.textContent = callout.detail;
  card.appendChild(detail);

  const rec = document.createElement('div');
  rec.className = 'forge-callout__rec';
  const recTitle = document.createElement('strong');
  recTitle.textContent = callout.suggestion.title;
  const recReason = document.createElement('span');
  recReason.className = 'gear-card-desc';
  recReason.textContent = ` — ${callout.suggestion.reason}`;
  rec.append(recTitle, recReason);
  card.appendChild(rec);

  if (callout.suggestion.cost) {
    const costRow = document.createElement('div');
    costRow.className = 'forge-price';
    for (const mat of MATERIALS) {
      const amt = callout.suggestion.cost[mat.id];
      if (amt) costRow.appendChild(materialChip(mat, `${amt}`, 'pause-relic-chip'));
    }
    card.appendChild(costRow);
  }

  const canAct = engine.role !== 'guest' || callout.suggestion.target === 'chest';
  if (canAct) {
    const actRow = document.createElement('div');
    actRow.className = 'forge-callout__actions';
    actRow.appendChild(
      createScreenButton(sound, {
        id: 'btn-diag-action',
        label: callout.suggestion.actionLabel,
        variant: callout.suggestion.affordable ? 'primary' : 'secondary',
        size: 'sm',
        onClick: () => {
          if (engine.role === 'guest') ctx.openGear();
          else ctx.returnToHubStation?.(callout.suggestion.target);
        },
      })
    );
    card.appendChild(actRow);
  }

  blocks.push(card);
  return blocks;
}

export function renderCheckpointScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const panel = createEmberPanel();
  const local = engine.player;
  const cp = engine.activeCheckpoint || 1;
  const finalCp = cp >= LAST_STAND.checkpoints.length;

  appendSectionHeader(panel, `Checkpoint ${cp}/4 Reached`, {
    kicker: `Last Stand · ${formatTime(local.runTime)}`,
    sub: finalCp
      ? 'Dawn Milestone reached! Extract now with full 12:00 rewards, or enter uninterrupted Extinction with Overtime Champions.'
      : 'Extract now with zero loss, or restore +30% HP and keep fighting for stronger evolutions and rewards.',
  });

  const winShare = LAST_STAND.checkpointWinShare[Math.min(cp - 1, LAST_STAND.checkpointWinShare.length - 1)] ?? 1;
  const preview = materialsFor({
    kind: 'survive',
    seconds: local.runTime,
    steps: cp,
    won: true,
    ascension: local.ascensionLevel,
    winShare,
    overtimeKills: engine.room.mission?.overtimeKills ?? 0,
  });

  if (Object.keys(preview).length > 0) {
    const box = document.createElement('div');
    box.className = 'finds';
    const title = document.createElement('h3');
    title.className = 'gear-slot-title';
    title.textContent = 'Secured Extraction Payout';
    const strip = document.createElement('div');
    strip.className = 'pause-relics';
    for (const mat of MATERIALS) {
      const amt = preview[mat.id];
      if (amt) strip.appendChild(materialChip(mat, `+${amt}`, 'pause-relic-chip'));
    }
    box.append(title, strip);
    panel.appendChild(box);
  }

  const threat = document.createElement('p');
  threat.className = 'section-sub';
  if (finalCp) {
    threat.textContent = `Extinction Threat: ×${LAST_STAND.waveHpMult[4]} HP (×${LAST_STAND.extinctionHpMultPerMin}/min) · ×${LAST_STAND.waveDamageMult[4]} Damage & Overtime Champions`;
  } else {
    threat.textContent = `Next Wave Threat: ×${LAST_STAND.waveHpMult[cp]} Monster HP · ×${LAST_STAND.waveDamageMult[cp]} Monster Damage`;
  }
  panel.appendChild(threat);

  const actions = document.createElement('div');
  actions.className = 'action-row checkpoint-grid';
  if (engine.role !== 'guest') {
    actions.appendChild(
      createScreenButton(sound, {
        id: 'btn-cp-extract',
        label: 'Extract Safely (Zero Loss)',
        variant: finalCp ? 'primary' : 'secondary',
        onClick: () => engine.resolveCheckpoint('extract'),
      })
    );
    actions.appendChild(
      createScreenButton(sound, {
        id: 'btn-cp-continue',
        label: finalCp ? 'Enter Extinction (+30% HP)' : 'Continue Fighting (+30% HP)',
        variant: finalCp ? 'secondary' : 'primary',
        onClick: () => engine.resolveCheckpoint('continue'),
      })
    );
  } else {
    const wait = document.createElement('span');
    wait.className = 'waiting-text';
    wait.textContent = 'Waiting for host to extract or continue...';
    actions.appendChild(wait);
  }
  panel.appendChild(actions);
  return panel;
}

export function renderExtractionScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const panel = createEmberPanel();
  const local = engine.player;
  const floor = Math.max(1, engine.descentFloorsCleared || engine.room.floor);
  const curInfo = getDescentFloor(floor);
  const nextFloor = floor + 1;
  const nextInfo = getDescentFloor(nextFloor);

  const haul = computeDescentHaul({
    floorsCleared: floor,
    seconds: local.runTime,
    ascension: local.ascensionLevel,
    pickedMaterials: engine.materialsFound,
    finds: engine.finds,
  });

  const floorLabel = floor <= DESCENT.totalFloors ? `Floor ${floor}/${DESCENT.totalFloors}` : `Endless Floor ${floor}`;
  appendSectionHeader(panel, `${floorLabel} Cleared — ${curInfo.name}`, {
    kicker: `The Descent · ${curInfo.depthMult}× Depth Multiplier`,
    sub: local.extracted
      ? 'Your haul is safely banked to Stash. Waiting for active teammates to descend...'
      : 'Bank your Secured & At-Risk haul safely now, or risk it deeper for a higher Depth Multiplier and a Boss Relic.',
  });

  const grid = document.createElement('div');
  grid.className = 'extraction-grid';

  // Secured Column
  const safeCol = document.createElement('div');
  safeCol.className = 'finds extraction-col extraction-col--safe';
  const safeTitle = document.createElement('h3');
  safeTitle.className = 'gear-slot-title';
  safeTitle.textContent = 'Secured (Kept Even on Wipe)';
  safeCol.appendChild(safeTitle);

  const spIdx = haul.safePocketIndex >= 0 ? haul.safePocketIndex : pickSafePocketIndex(engine.finds);
  const pocketStrip = document.createElement('div');
  pocketStrip.className = 'pause-relics';
  if (spIdx >= 0 && engine.finds[spIdx]) {
    const f = engine.finds[spIdx];
    const chip = document.createElement('span');
    chip.className = 'pause-relic-chip is-safe-pocket';
    chip.appendChild(createPixelIcon(sprites.itemIcons[f.item.id]));
    const lbl = document.createElement('span');
    lbl.textContent = `Safe Pocket: ${f.item.name}`;
    chip.appendChild(lbl);
    pocketStrip.appendChild(chip);
  }
  for (const mat of MATERIALS) {
    const amt = haul.secured[mat.id];
    if (amt) pocketStrip.appendChild(materialChip(mat, `+${amt}`, 'pause-relic-chip'));
  }
  if (pocketStrip.childElementCount === 0) {
    const empty = document.createElement('span');
    empty.className = 'gear-card-desc';
    empty.textContent = 'No drops yet — earned floor materials stay safe.';
    pocketStrip.appendChild(empty);
  }
  safeCol.appendChild(pocketStrip);

  const ownedNote = document.createElement('p');
  ownedNote.className = 'gear-card-desc';
  ownedNote.textContent = 'Already-discovered Uniques in your Stash are never lost.';
  safeCol.appendChild(ownedNote);

  // At-Risk Column
  const riskCol = document.createElement('div');
  riskCol.className = 'finds extraction-col extraction-col--risk';
  const riskTitle = document.createElement('h3');
  riskTitle.className = 'gear-slot-title';
  riskTitle.textContent = `At-Risk (${curInfo.depthMult}× Depth · Lost on Wipe)`;
  riskCol.appendChild(riskTitle);

  const riskStrip = document.createElement('div');
  riskStrip.className = 'pause-relics';
  engine.finds.forEach((f, idx) => {
    if (f.lost || idx === spIdx) return;
    const chip = document.createElement('span');
    chip.className = 'pause-relic-chip is-lost';
    chip.appendChild(createPixelIcon(sprites.itemIcons[f.item.id]));
    const lbl = document.createElement('span');
    lbl.textContent = `${f.item.name} · At-Risk`;
    chip.appendChild(lbl);
    riskStrip.appendChild(chip);
  });
  for (const mat of MATERIALS) {
    const amt = haul.atRisk[mat.id];
    if (amt) riskStrip.appendChild(materialChip(mat, `+${amt}`, 'pause-relic-chip'));
  }
  if (riskStrip.childElementCount === 0) {
    const empty = document.createElement('span');
    empty.className = 'gear-card-desc';
    empty.textContent = 'Pushing deeper stakes bonus Ancient Sigils & Crypt Iron.';
    riskStrip.appendChild(empty);
  }
  riskCol.appendChild(riskStrip);

  grid.append(safeCol, riskCol);
  panel.appendChild(grid);

  const preview = document.createElement('p');
  preview.className = 'section-sub';
  const vaultTag = nextInfo.vaultBonus ? ' · Vault Bonus Loot' : '';
  preview.textContent = `Next: Floor ${nextFloor} — ${nextInfo.name} (${nextInfo.depthMult}× Loot · +${Math.round((nextInfo.threatHpMult - 1) * 100)}% Threat HP${vaultTag})`;
  panel.appendChild(preview);

  if (engine.players.length > 1) {
    const votes = document.createElement('div');
    votes.className = 'extraction-votes';
    for (const pl of engine.players) {
      const vote = pl.extracted ? 'extract' : (pl.descentVote ?? 'pending');
      const chip = document.createElement('span');
      chip.className = `pause-relic-chip extraction-vote-chip is-${vote}`;
      const status =
        vote === 'extract'
          ? 'Extracted · Spectating'
          : vote === 'continue'
            ? 'Pushing Deeper'
            : 'Deciding...';
      chip.textContent = `${pl.name}: ${status}`;
      votes.appendChild(chip);
    }
    panel.appendChild(votes);
  }

  const actions = document.createElement('div');
  actions.className = 'action-row checkpoint-grid';
  if (local.extracted) {
    const wait = document.createElement('span');
    wait.className = 'waiting-text';
    wait.textContent = 'Banked! Waiting for teammates to finish choosing...';
    actions.appendChild(wait);
  } else if (local.descentVote === 'continue') {
    const wait = document.createElement('span');
    wait.className = 'waiting-text';
    wait.textContent = `Ready for Floor ${nextFloor} (${nextInfo.name}). Waiting for party...`;
    actions.appendChild(wait);
  } else {
    actions.appendChild(
      createScreenButton(sound, {
        id: 'btn-descent-extract',
        label: engine.players.length > 1 ? 'Bank & Spectate (Safe)' : 'Extract Safely (Bank All)',
        variant: 'secondary',
        onClick: () => engine.resolveDescentChoice('extract'),
      })
    );
    actions.appendChild(
      createScreenButton(sound, {
        id: 'btn-descent-continue',
        label: `Push Deeper → F${nextFloor} (${nextInfo.depthMult}× + Relic)`,
        variant: 'primary',
        onClick: () => engine.resolveDescentChoice('continue'),
      })
    );
  }
  panel.appendChild(actions);
  return panel;
}

export function renderGameOverScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const local = engine.player;
  const h = WEAPONS[local.weaponId];
  const totalKills = engine.players.reduce((s, pl) => s + pl.kills, 0);
  const totalScore = engine.players.reduce((s, pl) => s + pl.score, 0);
  const report = engine.getCombatReport();
  const isSurvive = engine.selectedMission.kind === 'survive';
  const extractedEarly = engine.selectedMission.kind === 'descent' && engine.descentExtractedFloor > 0;
  const otKills = engine.room.mission?.overtimeKills ?? 0;
  const stats: Array<[string, string | number]> = [
    engine.selectedMission.kind === 'descent' ? ['Floor', `${engine.descentExtractedFloor || engine.room.floor}-${engine.room.roomIndex + 1}`] : ['Level', local.level],
    ['Score', totalScore],
    ['Slain', totalKills],
    ['Best', engine.records.bestScore],
  ];
  if (isSurvive && local.runTime >= SURVIVE_SEC) {
    stats.push(['Extinction', formatTime(local.runTime)]);
    if (otKills > 0) stats.push(['Overtime', otKills]);
  }

  return buildRunSummaryPanel(ctx, {
    kicker: extractedEarly
      ? `Extracted Safely after Floor ${engine.descentExtractedFloor}`
      : `Slain in ${engine.room.biomeName}`,
    title: extractedEarly ? 'Extracted Safely!' : isSurvive && local.runTime >= SURVIVE_SEC ? 'Extinction Ended' : 'Run Ended',
    sub: `${h.heroName} (${weaponName(local.weaponId, local.gear)}) · ${formatTime(local.runTime)}`,
    stats,
    extraContent: extractedEarly ? undefined : buildDiagnosticsSection(ctx, report),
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
