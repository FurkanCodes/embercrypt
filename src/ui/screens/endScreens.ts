import { DESCENT, LAST_STAND } from '../../game/balance';
import { computeDescentHaul, getDescentFloor, pickSafePocketIndex } from '../../game/descent';
import { buildForgeCallout, type CombatReport, type DamageCategory } from '../../game/diagnostics';
import { weaponName } from '../../game/gear';
import { type Materials, MATERIALS, materialsFor } from '../../game/materials';
import { missionName, SURVIVE_SEC } from '../../game/missions';
import { getSkill } from '../../game/skills';
import { gemIcon, penIcon, skillIcon } from '../../game/skills/icons';
import { FAMILY_LABELS, getUpgradeById, upgradeFamily, type DraftFamily } from '../../game/upgrades';
import { getDiagnosticStash, getLsState } from '../../game/stash';
import { ensureGoalStats, formatGoalAmount, goalById, nearestGoal } from '../../game/goals';
import type { WeaponId } from '../../game/types';
import { WEAPONS } from '../../game/weapons';
import { createEmberPanel } from '../components';
import { appendSectionHeader, createHeroPortrait, createPixelIcon, createScreenButton, formatTime, materialChip, ScreenContext } from './screenHelpers';
import { createTipButton, createTipCard, type TipCard, zoomToWindow } from './tipCard';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Chips for what a pile of materials holds. */
function materialChips(pile: Materials, prefix = '+'): HTMLElement {
  const strip = el('div', 'altar-stats is-left');
  for (const material of MATERIALS) {
    const count = pile[material.id];
    if (count) strip.appendChild(materialChip(material, `${prefix}${count}`, 'altar-stat'));
  }
  return strip;
}

/** A tile with a picture, and its words on the card when hovered. */
function pictureTile(
  ctx: ScreenContext,
  tips: TipCard,
  opts: { id: string; icon: HTMLCanvasElement | undefined; title: string; meta: string; text: string; note?: string; badge?: string; mood?: 'lost' | 'safe' }
): HTMLButtonElement {
  const tile = createTipButton(ctx.sound, tips, {
    id: opts.id,
    className: `altar-tile${opts.mood ? ` is-${opts.mood}` : ''}`,
    label: `${opts.title}, ${opts.meta}`,
    tip: () => ({ title: opts.title, meta: opts.meta, text: opts.text, note: opts.note }),
    onClick: () => undefined,
  });
  tile.appendChild(createPixelIcon(opts.icon, 'altar-icon'));
  if (opts.badge) tile.appendChild(el('span', `altar-badge${opts.mood === 'lost' ? ' is-lost' : ''}`, opts.badge));
  return tile;
}

/** Ember particles over the unlock tiles: under a second, and any key (or click) skips them. */
function startUnlockFx(ctx: ScreenContext, host: HTMLElement): void {
  const canvas = document.createElement('canvas');
  canvas.className = 'ls-unlock-fx';
  host.appendChild(canvas);
  const rect = host.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(rect.width));
  canvas.height = Math.max(1, Math.round(rect.height));
  const g = canvas.getContext('2d');
  if (!g) return;
  const parts = Array.from({ length: 44 }, () => ({
    x: Math.random() * canvas.width,
    y: canvas.height * 0.8 + (Math.random() - 0.5) * 24,
    vx: (Math.random() - 0.5) * 36,
    vy: -(50 + Math.random() * 110),
    max: 0.5 + Math.random() * 0.4,
    size: 2 + Math.random() * 3,
    gold: Math.random() < 0.4,
  }));
  let raf = 0;
  const t0 = performance.now();
  const stop = (): void => {
    cancelAnimationFrame(raf);
    canvas.remove();
    window.removeEventListener('keydown', stop, true);
  };
  const step = (now: number): void => {
    const t = (now - t0) / 1000;
    if (t >= 0.9) {
      stop();
      return;
    }
    g.clearRect(0, 0, canvas.width, canvas.height);
    for (const part of parts) {
      const dt = 1 / 60;
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.vy -= 30 * dt;
      const left = Math.max(0, 1 - t / part.max);
      g.globalAlpha = left;
      g.fillStyle = part.gold ? '#ffd166' : '#ff7b29';
      g.fillRect(part.x, part.y, part.size, part.size);
    }
    g.globalAlpha = 1;
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  window.addEventListener('keydown', stop, true);
  canvas.addEventListener('pointerdown', stop);
  ctx.onCleanup(() => {
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', stop, true);
  });
}

/** What this run opened, as rising tiles. Returns true when anything opened. */
function buildOpenedThisRun(ctx: ScreenContext, body: HTMLElement, tips: TipCard): boolean {
  const p = ctx.engine.player;
  const doneRun = p.goalsDoneThisRun ?? [];
  if (!doneRun.length) return false;
  body.appendChild(el('h3', 'gear-slot-title', 'Opened this run'));
  const wrap = el('div', 'ls-unlock-wrap');
  const tray = el('div', 'altar-tray');
  let idx = 0;
  const addTile = (icon: HTMLCanvasElement | undefined, title: string, meta: string, text: string): void => {
    const tile = pictureTile(ctx, tips, { id: `ls-opened-${idx++}`, icon, title, meta, text, badge: 'New' });
    tile.classList.add('ls-unlock-tile');
    tray.appendChild(tile);
  };
  for (const id of doneRun) {
    const goal = goalById(id);
    if (!goal) continue;
    for (const unlock of goal.unlocks) {
      if (goal.unlockKind === 'skill') {
        const skill = getSkill(unlock);
        if (skill) addTile(skillIcon(skill), skill.name, 'Skill opens', skill.desc);
      } else if (goal.unlockKind === 'relic') {
        const def = getUpgradeById(unlock);
        if (def) addTile(ctx.sprites.relicIcons[unlock], def.name, 'Relic opens', def.desc);
      } else {
        // hero, or hero+modes
        const hero = WEAPONS[unlock as WeaponId];
        if (hero) {
          addTile(createHeroPortrait(hero.id, 'altar-icon'), hero.heroName, 'Hero opens', hero.passiveDesc);
        } else {
          const modeName = unlock === 'hunt' ? 'Boss Hunt' : 'The Descent';
          const icon = penIcon(`goal-mode-${unlock}`, (pen) => {
            pen(8, 2, 2, 12, '#ffd166');
            pen(6, 4, 6, 2, '#ff7b29');
            pen(3, 14, 12, 2, '#8a5a2a');
            pen(9, 10, 6, 2, '#c8c8c8');
          });
          addTile(icon, modeName, 'Mode opens', unlock === 'hunt' ? 'Three seal bearers, then the boss.' : 'Five floors, deeper each time.');
        }
      }
    }
  }
  wrap.appendChild(tray);
  body.appendChild(wrap);
  startUnlockFx(ctx, wrap);
  return true;
}

/** The unfinished goal this run got closest to, as a bar. */
function buildNearestGoal(ctx: ScreenContext, body: HTMLElement): void {
  const p = ctx.engine.player;
  const stats = ensureGoalStats(p);
  const near = nearestGoal(stats, getLsState().goals);
  body.appendChild(el('h3', 'gear-slot-title', 'Nearest goal'));
  if (!near) {
    body.appendChild(el('p', 'altar-empty', 'All goals complete. The crypt has nothing left to promise you.'));
    return;
  }
  const opens = near.goal.unlockLabel.replace(/ opens?$/, '');
  const box = el('div', 'ls-goal');
  box.appendChild(el('div', 'ls-goal-text', `${near.goal.label} · ${formatGoalAmount(near.goal, near.current)} / ${formatGoalAmount(near.goal, near.target)} → ${opens}`));
  const bar = el('div', 'ls-goal-bar');
  const fill = el('div', 'ls-goal-fill');
  fill.style.width = `${Math.round(near.ratio * 100)}%`;
  bar.appendChild(fill);
  box.appendChild(bar);
  body.appendChild(box);
}

/** The left-hand panel every end screen shares: the story on top, the answers in the body, the choices pinned below. */
function endPanel(
  ctx: ScreenContext,
  opts: {
    kicker: string;
    title: string;
    sub: string;
    stats?: Array<[string, string | number]>;
    /** Pinned under the body. Return the button to put the keys on. */
    footer: (footer: HTMLElement) => void;
    body: (body: HTMLElement, tips: TipCard, tab: string) => void;
    tabs?: Array<[string, string]>;
  }
): HTMLElement {
  const panel = createEmberPanel({ className: 'overlay--altar overlay--end' });
  const tips = createTipCard(panel);
  zoomToWindow(ctx, panel);
  let tab = opts.tabs?.[0]?.[0] ?? '';

  const draw = (focusId?: string): void => {
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((child) => child.remove());
    tips.hide();
    // In co-op these words come from another player's browser, so they are only ever set as text.
    appendSectionHeader(panel, opts.title, { kicker: opts.kicker, sub: opts.sub });
    if (opts.stats) {
      const stats = el('div', 'altar-stats');
      for (const [label, value] of opts.stats) stats.appendChild(el('span', 'altar-stat', `${label} ${value}`));
      panel.appendChild(stats);
    }
    if (opts.tabs) {
      const tabs = el('div', 'altar-tabs');
      tabs.style.gridTemplateColumns = `repeat(${opts.tabs.length}, 1fr)`;
      for (const [id, label] of opts.tabs) {
        const btn = createTipButton(ctx.sound, tips, {
          id: `end-tab-${id}`,
          className: `altar-tab${tab === id ? ' is-picked' : ''}`,
          label,
          tip: null,
          onClick: () => {
            tab = id;
            draw(`end-tab-${id}`);
          },
        });
        btn.textContent = label;
        btn.setAttribute('aria-pressed', String(tab === id));
        tabs.appendChild(btn);
      }
      panel.appendChild(tabs);
    }
    const body = el('div', 'altar-body');
    opts.body(body, tips, tab);
    const footer = el('div', 'altar-footer');
    opts.footer(footer);
    panel.append(body, footer, tips.card);
    queueMicrotask(() => (document.getElementById(focusId ?? '') ?? footer.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true }));
  };
  draw();
  return panel;
}

/** Gear, and the way back to the title: the small buttons under the main ones. */
function sideButtons(ctx: ScreenContext, footer: HTMLElement): void {
  const row = el('div', 'altar-footer-row');
  row.append(
    createScreenButton(ctx.sound, { id: 'btn-gear', label: 'Gear', variant: 'secondary', size: 'sm', showRunes: false, onClick: ctx.openGear }),
    createScreenButton(ctx.sound, { id: 'btn-title', label: 'Title Screen', variant: 'ghost', size: 'sm', showRunes: false, isBack: true, onClick: () => ctx.engine.returnToTitle() })
  );
  footer.appendChild(row);
}

/** Viral receipt: the build that just cooked, in one strip. */
function buildBuildStrip(ctx: ScreenContext, body: HTMLElement): void {
  if (!ctx.engine.viralLastStand) return;
  const p = ctx.engine.player;
  const skills = p.gear.skills.filter(Boolean).map((id) => getSkill(id)?.name ?? id);
  // Run skills already headline the strip; as relics they would blank/duplicate.
  const relicIds = p.relicOrder.filter((id) => !id.startsWith('skill:'));
  const relics = relicIds.map((id) => getUpgradeById(id)?.name ?? id);
  const byFamily = new Map<DraftFamily, string[]>();
  relicIds.forEach((id, i) => {
    const fam = upgradeFamily(getUpgradeById(id) ?? ({ id } as never));
    byFamily.set(fam, [...(byFamily.get(fam) ?? []), relics[i]]);
  });
  const relicLine = (['power', 'flow', 'survival'] as DraftFamily[])
    .filter((f) => byFamily.has(f))
    .map((f) => `${FAMILY_LABELS[f]}: ${(byFamily.get(f) ?? []).join(', ')}`)
    .join(' · ');
  const box = el('div', 'altar-chosen');
  box.appendChild(el('div', 'altar-chosen-name', skills.join(' · ') || 'Wand'));
  if (relicLine) box.appendChild(el('div', 'altar-chosen-cost', relicLine));
  body.appendChild(el('h3', 'gear-slot-title', 'Your build'));
  body.appendChild(box);
}

/** What the mission gave, and what failing it cost. */
function buildRewards(ctx: ScreenContext, body: HTMLElement, tips: TipCard): void {
  const { engine, sprites } = ctx;
  const title = (text: string): void => {
    body.appendChild(el('h3', 'gear-slot-title', text));
  };
  let any = false;
  buildBuildStrip(ctx, body);
  if (engine.viralLastStand) any = true;

  if (engine.selectedMission.kind === 'survive') {
    if (buildOpenedThisRun(ctx, body, tips)) any = true;
    buildNearestGoal(ctx, body);
    any = true;
  }

  const mastery = engine.masteryGain;
  if (mastery) {
    any = true;
    const box = el('div', 'altar-chosen');
    box.append(
      el('div', 'altar-chosen-name', mastery.to > mastery.from ? `Mastery ${mastery.from} → ${mastery.to}` : `Mastery ${mastery.to}`),
      el('div', 'altar-chosen-cost', `+${mastery.xp} XP`)
    );
    if (mastery.rewards.length) {
      const strip = el('div', 'altar-stats is-left');
      for (const reward of mastery.rewards) strip.appendChild(el('span', 'altar-stat', reward));
      box.appendChild(strip);
    }
    body.appendChild(box);
  }

  if (engine.newTrials.length > 0) {
    any = true;
    title('Crypt Mastery trials completed');
    const strip = el('div', 'altar-stats is-left');
    for (const trial of engine.newTrials) strip.appendChild(el('span', 'altar-stat is-good', `${trial.name} · ${trial.rewardLabel}`));
    body.appendChild(strip);
  }

  // What the end paid, and what was picked up along the way.
  const kept: Materials = {};
  for (const { id } of MATERIALS) {
    const count = (engine.materialsGain[id] ?? 0) + (engine.materialsFound[id] ?? 0);
    if (count > 0) kept[id] = count;
  }
  const { gold } = engine.lastBanked;
  if (Object.keys(kept).length > 0 || gold > 0) {
    any = true;
    title('Kept');
    const strip = materialChips(kept);
    if (gold > 0) strip.prepend(el('span', 'altar-stat', `+${gold}G`));
    body.appendChild(strip);
  }

  if (engine.finds.length > 0) {
    any = true;
    const lost = engine.finds.filter((f) => f.lost).length;
    title(lost > 0 ? `Items found · ${lost} lost` : 'Items found');
    const tray = el('div', 'altar-tray');
    engine.finds.forEach(({ item, lost: isLost, safePocket }, idx) => {
      const status = isLost ? 'Lost' : safePocket ? 'Safe Pocket' : 'New';
      tray.appendChild(
        pictureTile(ctx, tips, {
          id: `end-item-${idx}`,
          icon: sprites.itemIcons[item.id],
          title: item.name,
          meta: status,
          text: item.desc,
          note: isLost ? 'Left behind in the dark. It was not in your Safe Pocket.' : safePocket ? 'Protected by your Safe Pocket, even if you fall.' : 'Added to your Stash.',
          badge: isLost ? 'Lost' : undefined,
          mood: isLost ? 'lost' : safePocket ? 'safe' : undefined,
        })
      );
    });
    body.appendChild(tray);
  }

  if (engine.gemsFound.length > 0) {
    any = true;
    title('Gems found');
    const tray = el('div', 'altar-tray');
    engine.gemsFound.forEach(({ gem, isNew, dust }, idx) => {
      tray.appendChild(
        pictureTile(ctx, tips, {
          id: `end-gem-${idx}`,
          icon: gemIcon(gem),
          title: gem.name,
          meta: dust > 0 ? 'Already enough' : isNew ? 'New' : 'One more copy',
          text: gem.desc,
          note: dust > 0 ? `Turned into +${dust} Ember Dust.` : 'Socket it at the Ember Altar.',
          badge: isNew && dust <= 0 ? 'New' : undefined,
        })
      );
    });
    body.appendChild(tray);
  }

  if (!any) body.appendChild(el('p', 'altar-empty', 'Nothing to show from this run.'));
}

const CATEGORY_META: Array<{ key: DamageCategory; label: string }> = [
  { key: 'boss', label: 'Boss' },
  { key: 'melee', label: 'Melee' },
  { key: 'projectile', label: 'Projectiles' },
  { key: 'hazard', label: 'Hazards' },
];

/** What took the hero's health, and the one thing the Forge could do about it. */
function buildDiagnosis(ctx: ScreenContext, body: HTMLElement, report: CombatReport): void {
  const { engine, sound } = ctx;
  const local = engine.player;
  buildBuildStrip(ctx, body);

  if (report.totalHpLost > 0 || report.totalWardAbsorbed > 0 || report.recentHits.length > 0) {
    const box = el('div', 'death-diag');
    if (report.fatalHit) {
      const f = report.fatalHit;
      box.appendChild(el('div', 'diag-fatal', `Felled by ${f.source} (${f.hpLost} dmg${f.duringBurnout ? ' · Burnt Out' : ''})`));
    }
    if (report.totalHpLost > 0) {
      const bar = el('div', 'diag-bar');
      for (const { key } of CATEGORY_META) {
        const val = report.byCategory[key];
        if (val <= 0) continue;
        const seg = el('div', `diag-bar__seg diag-bar__seg--${key}`);
        seg.style.width = `${Math.max(4, Math.round((val / report.totalHpLost) * 100))}%`;
        bar.appendChild(seg);
      }
      box.appendChild(bar);
    }
    const legend = el('div', 'altar-stats is-left');
    for (const { key, label } of CATEGORY_META) {
      const val = report.byCategory[key];
      if (val <= 0) continue;
      const pct = report.totalHpLost > 0 ? Math.round((val / report.totalHpLost) * 100) : 0;
      legend.appendChild(el('span', `altar-stat diag-chip--${key}`, `${label} ${val} (${pct}%)`));
    }
    legend.appendChild(el('span', 'altar-stat', `Armour blocked ~${report.totalArmourSaved}`));
    legend.appendChild(el('span', 'altar-stat', `Ward soaked ${Math.round(report.totalWardAbsorbed)}`));
    if (report.burnouts > 0) legend.appendChild(el('span', 'altar-stat', `Burnouts ${report.burnouts}`));
    box.appendChild(legend);

    if (report.recentHits.length > 0) {
      const hits = el('div', 'diag-hits');
      for (const h of [...report.recentHits].reverse()) {
        const row = el('div', 'diag-hit-row');
        row.append(
          el('span', '', `${formatTime(h.time)} · ${h.source}${h.duringBurnout ? ' [Burnout]' : ''}`),
          el('span', '', `-${h.hpLost} HP${h.warded > 0 ? ` (${h.warded} warded)` : ''}`)
        );
        hits.appendChild(row);
      }
      box.appendChild(hits);
    }
    body.appendChild(box);
  }

  // Last Stand run gear is never saved, so a Forge/Altar suggestion is meaningless there — keep only what happened.
  if (local.lawIgnored) return;
  const callout = buildForgeCallout(report, local, getDiagnosticStash());
  const card = el('div', `forge-callout${callout.suggestion.affordable ? ' forge-callout--ready' : ''}`);
  const top = el('div', 'forge-callout__head');
  top.append(el('strong', '', callout.headline), el('span', `forge-callout__badge${callout.suggestion.affordable ? ' is-ready' : ''}`, callout.suggestion.affordable ? 'Ready to Forge' : 'Need materials'));
  card.append(top, el('div', 'gear-card-desc', callout.detail));
  const rec = el('div', 'forge-callout__rec');
  rec.append(el('strong', '', callout.suggestion.title), el('span', 'gear-card-desc', ` — ${callout.suggestion.reason}`));
  card.appendChild(rec);
  if (callout.suggestion.cost) {
    const costRow = materialChips(callout.suggestion.cost, '');
    card.appendChild(costRow);
  }
  if (engine.role !== 'guest' || callout.suggestion.target === 'chest') {
    const act = el('div', 'forge-callout__actions');
    act.appendChild(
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
    card.appendChild(act);
  }
  body.appendChild(card);
}

/** A mission is over: what you did, what it gave, and where to go next. */
function summaryPanel(
  ctx: ScreenContext,
  opts: { kicker: string; title: string; sub: string; stats: Array<[string, string | number]>; report?: CombatReport; actions: (footer: HTMLElement) => void }
): HTMLElement {
  const { report } = opts;
  return endPanel(ctx, {
    kicker: opts.kicker,
    title: opts.title,
    sub: opts.sub,
    stats: opts.stats,
    tabs: report ? [['diagnosis', 'What happened'], ['rewards', 'Rewards']] : undefined,
    body: (body, tips, tab) => {
      if (report && tab === 'diagnosis') buildDiagnosis(ctx, body, report);
      else buildRewards(ctx, body, tips);
    },
    footer: (footer) => {
      opts.actions(footer);
      sideButtons(ctx, footer);
    },
  });
}

function nextMissionButton({ engine, sound }: ScreenContext, variant: 'primary' | 'secondary'): HTMLButtonElement {
  return createScreenButton(sound, { id: 'btn-next-mission', label: 'Return to Hub', variant, onClick: () => engine.chooseMission() });
}

function waiting(text: string): HTMLElement {
  return el('span', 'waiting-text', text);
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
  if (isDescent && descentInfo) stats.unshift(['Depth', `F${descentFloor} (${descentInfo.depthMult}×)`]);
  if (isSurvive) {
    stats.push(['Record', formatTime(Math.max(engine.records.bestSurviveSec ?? 0, Math.round(local.runTime)))]);
    if (otKills > 0) stats.push(['Overtime', otKills]);
  }

  const partialExtract = isDescent && extractedAt > 0 && extractedAt < DESCENT.totalFloors;
  return summaryPanel(ctx, {
    kicker: isDescent ? (descentInfo?.name ?? 'The Abyss') : missionName(engine.selectedMission),
    title: partialExtract ? 'Extracted Safely!' : isDescent ? 'Abyss Conquered!' : 'Mission Complete!',
    sub: `${h.heroName} (${weaponName(local.weaponId, local.gear)}) · Heat Ascension ${local.ascensionLevel}`,
    stats,
    actions: (footer) => {
      if (engine.role === 'guest') return footer.appendChild(waiting('Waiting for host...'));
      if (isSurvive && engine.room.mission?.wardenDead) {
        footer.appendChild(
          createScreenButton(sound, { id: 'btn-go-home', label: 'Go home', variant: 'secondary', onClick: () => engine.chooseMission() })
        );
        footer.appendChild(
          createScreenButton(sound, { id: 'btn-extinction', label: 'Enter Extinction', variant: 'primary', onClick: () => engine.enterExtinction() })
        );
        return;
      }
      if (engine.viralLastStand || (isSurvive && local.viralAuto)) {
        footer.appendChild(
          createScreenButton(sound, {
            id: 'btn-run-again',
            label: '▶ RUN AGAIN',
            variant: 'primary',
            onClick: () => (engine.viralLastStand ? engine.startViralLastStand() : engine.startNewRun()),
          })
        );
        footer.appendChild(nextMissionButton(ctx, 'secondary'));
        return;
      }
      if (isDescent && !local.extracted && engine.room.floor >= DESCENT.totalFloors) {
        footer.appendChild(
          createScreenButton(sound, { id: 'btn-endless', label: `Continue Endless (Floor ${DESCENT.totalFloors + 1}+)`, variant: 'primary', onClick: () => engine.continueEndless() })
        );
      }
      footer.appendChild(nextMissionButton(ctx, isDescent ? 'secondary' : 'primary'));
    },
  });
}

/** Last Stand death screen: time and record, what opened, the nearest goal, the take, then one-key restart. */
function surviveGameOverPanel(ctx: ScreenContext, totalKills: number): HTMLElement {
  const { engine, sound } = ctx;
  const local = engine.player;
  const h = WEAPONS[local.weaponId];
  const secs = Math.round(local.runTime);
  const isRecord = secs > 0 && secs > engine.bestSurviveAtStart;
  const record = Math.max(engine.records.bestSurviveSec ?? 0, secs);
  return endPanel(ctx, {
    kicker: `Slain in ${engine.room.biomeName}`,
    title: local.runTime >= SURVIVE_SEC ? 'Extinction Ended' : 'Run Ended',
    sub: `${h.heroName} (${weaponName(local.weaponId, local.gear)}) · ${formatTime(local.runTime)}`,
    stats: [
      ['Time', formatTime(local.runTime)],
      ['Record', `${formatTime(record)}${isRecord ? ' · NEW RECORD' : ''}`],
      ['Kills', totalKills],
      ['Level', local.level],
    ],
    body: (body, tips) => {
      buildOpenedThisRun(ctx, body, tips);
      buildNearestGoal(ctx, body);
      const notes: string[] = [];
      const bestRelease = ensureGoalStats(local).bestReleaseKills;
      if (bestRelease > 0) notes.push(`Best Release ${bestRelease} kills`);
      const report = engine.getCombatReport();
      if (report && report.burnouts > 0) notes.push(`Burnouts ${report.burnouts}`);
      if (isRecord && engine.bestSurviveAtStart > 0) notes.push(`+${secs - engine.bestSurviveAtStart}s on your previous best`);
      if (notes.length) {
        const strip = el('div', 'altar-stats is-left');
        for (const note of notes) strip.appendChild(el('span', 'altar-stat', note));
        body.appendChild(strip);
      }
      body.appendChild(el('h3', 'gear-slot-title', 'Materials earned'));
      const kept: Materials = {};
      for (const { id } of MATERIALS) {
        const count = (engine.materialsGain[id] ?? 0) + (engine.materialsFound[id] ?? 0);
        if (count > 0) kept[id] = count;
      }
      const strip = materialChips(kept);
      const gold = engine.lastBanked.gold;
      if (gold > 0) strip.prepend(el('span', 'altar-stat', `+${gold}G`));
      body.appendChild(Object.keys(kept).length > 0 || gold > 0 ? strip : el('p', 'altar-empty', 'Nothing earned this time.'));
    },
    footer: (footer) => {
      const row = el('div', 'action-row ls-end-actions');
      row.append(
        createScreenButton(sound, {
          id: 'btn-run-again',
          label: engine.viralLastStand || local.viralAuto ? '▶ RUN AGAIN (R)' : 'Run Again (R)',
          variant: 'primary',
          onClick: () => (engine.viralLastStand ? engine.startViralLastStand() : engine.startNewRun()),
        }),
        createScreenButton(sound, {
          id: 'btn-ls-boosts',
          label: 'Ember Boosts',
          variant: 'secondary',
          showRunes: false,
          onClick: () => ctx.openLsBoosts?.(),
        }),
        createScreenButton(sound, {
          id: 'btn-menu',
          label: 'Menu',
          variant: 'ghost',
          showRunes: false,
          isBack: true,
          onClick: () => engine.returnToTitle(),
        })
      );
      footer.appendChild(row);
    },
  });
}

export function renderGameOverScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const local = engine.player;
  const h = WEAPONS[local.weaponId];
  const totalKills = engine.players.reduce((s, pl) => s + pl.kills, 0);
  const totalScore = engine.players.reduce((s, pl) => s + pl.score, 0);
  const isSurvive = engine.selectedMission.kind === 'survive';
  if (isSurvive) return surviveGameOverPanel(ctx, totalKills);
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
  if (isSurvive && local.viralAuto) stats.unshift(['Time', formatTime(local.runTime)]);

  return summaryPanel(ctx, {
    kicker: extractedEarly ? `Extracted Safely after Floor ${engine.descentExtractedFloor}` : `Slain in ${engine.room.biomeName}`,
    title: extractedEarly ? 'Extracted Safely!' : isSurvive && local.runTime >= SURVIVE_SEC ? 'Extinction Ended' : 'Run Ended',
    sub: `${h.heroName} (${weaponName(local.weaponId, local.gear)}) · ${formatTime(local.runTime)}`,
    stats,
    report: extractedEarly ? undefined : engine.getCombatReport(),
    actions: (footer) => {
      footer.appendChild(
        createScreenButton(sound, {
          id: 'btn-run-again',
          label: engine.viralLastStand || (isSurvive && local.viralAuto) ? '▶ RUN AGAIN' : 'Try Again',
          variant: 'primary',
          onClick: () => (engine.viralLastStand ? engine.startViralLastStand() : engine.startNewRun()),
        })
      );
      if (engine.role !== 'guest') footer.appendChild(nextMissionButton(ctx, 'secondary'));
    },
  });
}

/** One of the two answers to a question, with what it means said under it. */
function choiceCard(
  ctx: ScreenContext,
  opts: { id: string; title: string; lines: string[]; main: boolean; onClick: () => void }
): HTMLButtonElement {
  const btn = el('button', `altar-choice${opts.main ? ' is-main' : ''}`);
  btn.type = 'button';
  btn.id = opts.id;
  btn.addEventListener('mouseenter', () => ctx.sound.uiHover());
  btn.addEventListener('click', () => {
    ctx.sound.unlock();
    ctx.sound.uiConfirm();
    opts.onClick();
  });
  btn.appendChild(el('span', 'altar-choice-title', opts.title));
  for (const line of opts.lines) btn.appendChild(el('span', 'altar-choice-line', line));
  return btn;
}

export function renderCheckpointScreen(ctx: ScreenContext): HTMLElement {
  const { engine } = ctx;
  const local = engine.player;
  const cp = engine.activeCheckpoint || 1;
  const finalCp = cp >= LAST_STAND.checkpoints.length;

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
  const threat = finalCp
    ? `Extinction: ×${LAST_STAND.waveHpMult[4]} monster HP (×${LAST_STAND.extinctionHpMultPerMin} each minute), ×${LAST_STAND.waveDamageMult[4]} damage, and Overtime Champions.`
    : `Next wave: ×${LAST_STAND.waveHpMult[cp]} monster HP and ×${LAST_STAND.waveDamageMult[cp]} damage.`;

  return endPanel(ctx, {
    kicker: `Last Stand · ${formatTime(local.runTime)}`,
    title: `Checkpoint ${cp}/4`,
    sub: finalCp ? 'Dawn reached. Take the full 12:00 rewards, or push into Extinction.' : 'Take your rewards now, or keep fighting for more.',
    body: (body) => {
      if (Object.keys(preview).length > 0) {
        body.appendChild(el('h3', 'gear-slot-title', 'Your payout if you extract'));
        body.appendChild(materialChips(preview));
      }
      body.appendChild(el('h3', 'gear-slot-title', 'If you keep fighting'));
      body.appendChild(el('p', 'altar-empty', threat));
    },
    footer: (footer) => {
      if (engine.role === 'guest') return footer.appendChild(waiting('Waiting for host to extract or continue...'));
      footer.append(
        choiceCard(ctx, {
          id: 'btn-cp-continue',
          title: finalCp ? 'GREED IT — Enter Extinction' : 'GREED IT — Keep fighting',
          lines: ['Restores 30% HP.', finalCp ? 'Overtime Champions join the fight.' : 'Stronger evolutions and rewards ahead.'],
          main: !finalCp,
          onClick: () => engine.resolveCheckpoint('continue'),
        }),
        choiceCard(ctx, {
          id: 'btn-cp-extract',
          title: 'BANK IT — Extract safely',
          lines: ['Nothing is lost. You keep the payout above.'],
          main: finalCp,
          onClick: () => engine.resolveCheckpoint('extract'),
        })
      );
    },
  });
}

export function renderExtractionScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sprites } = ctx;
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
  const spIdx = haul.safePocketIndex >= 0 ? haul.safePocketIndex : pickSafePocketIndex(engine.finds);

  return endPanel(ctx, {
    kicker: `The Descent · ${curInfo.depthMult}× Depth`,
    title: `${floorLabel} Cleared`,
    sub: local.extracted ? 'Your haul is banked. Waiting for teammates to descend...' : `${curInfo.name}. Bank your haul, or push deeper for more.`,
    body: (body, tips) => {
      const title = (text: string): void => {
        body.appendChild(el('h3', 'gear-slot-title', text));
      };
      const tray = el('div', 'altar-tray');

      // Kept even on a wipe.
      title('Safe · kept even if you fall');
      if (spIdx >= 0 && engine.finds[spIdx]) {
        const { item } = engine.finds[spIdx];
        tray.appendChild(
          pictureTile(ctx, tips, { id: 'ext-safe', icon: sprites.itemIcons[item.id], title: item.name, meta: 'Safe Pocket', text: item.desc, note: 'Your Safe Pocket protects one find.', mood: 'safe' })
        );
        body.appendChild(tray);
      }
      const safeMats = materialChips(haul.secured);
      if (safeMats.childElementCount > 0) body.appendChild(safeMats);
      else if (!tray.childElementCount) body.appendChild(el('p', 'altar-empty', 'Nothing yet. Floor materials you earn stay safe.'));
      body.appendChild(el('p', 'altar-empty', 'Uniques already in your Stash are never lost.'));

      // Lost on a wipe.
      title(`At risk · lost if you fall (${curInfo.depthMult}× depth)`);
      const riskTray = el('div', 'altar-tray');
      engine.finds.forEach((f, idx) => {
        if (f.lost || idx === spIdx) return;
        riskTray.appendChild(
          pictureTile(ctx, tips, { id: `ext-risk-${idx}`, icon: sprites.itemIcons[f.item.id], title: f.item.name, meta: 'At risk', text: f.item.desc, note: 'Lost if you fall deeper. Extract to keep it.', mood: 'lost' })
        );
      });
      if (riskTray.childElementCount > 0) body.appendChild(riskTray);
      const riskMats = materialChips(haul.atRisk);
      if (riskMats.childElementCount > 0) body.appendChild(riskMats);
      else if (!riskTray.childElementCount) body.appendChild(el('p', 'altar-empty', 'Pushing deeper stakes bonus Ancient Sigils and Crypt Iron.'));

      title(`Next: Floor ${nextFloor}`);
      body.appendChild(
        el('p', 'altar-empty', `${nextInfo.name} · ${nextInfo.depthMult}× loot · +${Math.round((nextInfo.threatHpMult - 1) * 100)}% monster HP${nextInfo.vaultBonus ? ' · bonus vault loot' : ''}`)
      );

      if (engine.players.length > 1) {
        title('Party');
        const votes = el('div', 'altar-stats is-left');
        for (const pl of engine.players) {
          const vote = pl.extracted ? 'extract' : (pl.descentVote ?? 'pending');
          const status = vote === 'extract' ? 'Extracted' : vote === 'continue' ? 'Pushing deeper' : 'Deciding...';
          votes.appendChild(el('span', `altar-stat is-vote-${vote}`, `${pl.name}: ${status}`));
        }
        body.appendChild(votes);
      }
    },
    footer: (footer) => {
      if (local.extracted) return footer.appendChild(waiting('Banked! Waiting for teammates to finish choosing...'));
      if (local.descentVote === 'continue') return footer.appendChild(waiting(`Ready for Floor ${nextFloor} (${nextInfo.name}). Waiting for party...`));
      const solo = engine.players.length === 1;
      footer.append(
        choiceCard(ctx, {
          id: 'btn-descent-continue',
          title: `Push deeper to Floor ${nextFloor}`,
          lines: [`${nextInfo.depthMult}× loot and a Boss Relic. Your at-risk haul stays at risk.`],
          main: true,
          onClick: () => engine.resolveDescentChoice('continue'),
        }),
        choiceCard(ctx, {
          id: 'btn-descent-extract',
          title: solo ? 'Extract and bank everything' : 'Bank and spectate',
          lines: [solo ? 'Safe and at-risk loot are both kept. The run ends.' : 'Everything is kept. You watch your team from here.'],
          main: false,
          onClick: () => engine.resolveDescentChoice('extract'),
        })
      );
    },
  });
}
