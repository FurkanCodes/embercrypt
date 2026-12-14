import { TIERS, tierFor } from '../../game/balance';
import { TRIALS } from '../../game/cryptMastery';
import { ELEMENT_NAMES, PLACE_ELEMENTS, type Element } from '../../game/elements';
import { weaponName } from '../../game/gear';
import { readMissionLog } from '../../game/missionLog';
import { MISSION_KINDS, missionName, PLACES } from '../../game/missions';
import { getSkill, SLOT_KEYS } from '../../game/skills';
import { elementIcon } from '../../game/skills/icons';
import { getCryptMasteryState, gearFor, getLsState } from '../../game/stash';
import { goalById, heroGoalId, lsHeroOpen } from '../../game/goals';
import { GLOSSARY_TERMS } from '../../game/glossary';
import { PLAYER_ACCENTS } from '../../game/types';
import { UPGRADES } from '../../game/upgrades';
import { WEAPON_LIST, WEAPONS } from '../../game/weapons';
import { createEmberHeroPill, createEmberPanel, createEmberTitleEmblem } from '../components';
import { getPixelHeroFullArt } from '../pixelPortraits';
import { tierText } from './missionGateScreen';
import { createHeroPortrait, createPixelIcon, createScreenButton, formatTime, PLACE_BIOMES, ScreenContext, appendSectionHeader } from './screenHelpers';
import { createTipButton, createTipCard, el, type Tip, type TipCard, zoomToWindow } from './tipCard';

/** These screens are redrawn whenever a choice is made, so the key that was on a choice goes back to it. */
let lastFocus = '';

function restoreFocus(fallback: HTMLElement | null): void {
  queueMicrotask(() => {
    const again = lastFocus ? document.getElementById(lastFocus) : null;
    lastFocus = '';
    // Unless the screen already put the keys somewhere.
    (again ?? fallback)?.focus({ preventScroll: true });
  });
}

function menuPanel(ctx: ScreenContext, className: string): { panel: HTMLDivElement; tips: TipCard } {
  const panel = createEmberPanel({ className: `overlay--altar ${className}` });
  const tips = createTipCard(panel);
  zoomToWindow(ctx, panel);
  return { panel, tips };
}

/** A wide button with a name and, on the right, a small word. */
function menuRow(
  ctx: ScreenContext,
  tips: TipCard,
  opts: { id: string; label: string; value?: string; tip?: Tip; main?: boolean; disabled?: boolean; onClick: () => void }
): HTMLButtonElement {
  const btn = createTipButton(ctx.sound, tips, {
    id: opts.id,
    className: `altar-row menu-row${opts.main ? ' is-main' : ''}`,
    label: opts.label,
    tip: opts.tip ? () => opts.tip! : null,
    onClick: opts.onClick,
  });
  btn.disabled = Boolean(opts.disabled);
  btn.append(el('span', 'altar-row-label', opts.label), el('span', 'altar-row-value', opts.value ?? ''));
  return btn;
}

/** A choice that redraws the screen: remembers where the keys were. */
function choose(id: string, act: () => void): () => void {
  return () => {
    lastFocus = id;
    act();
  };
}

function backButton(ctx: ScreenContext, onClick: () => void, label = 'Back (Esc)'): HTMLButtonElement {
  return createScreenButton(ctx.sound, { id: 'btn-back', label, variant: 'ghost', size: 'sm', showRunes: false, isBack: true, onClick });
}

function footerOf(...children: HTMLElement[]): HTMLElement {
  const footer = el('div', 'altar-footer');
  footer.append(...children);
  return footer;
}

function footerRow(...children: HTMLElement[]): HTMLElement {
  const row = el('div', `altar-footer-row${children.length === 3 ? ' is-three' : ''}`);
  row.append(...children);
  return row;
}

// ---------------------------------------------------------------------------
// Title
// ---------------------------------------------------------------------------

export function renderTitleScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const panel = createEmberPanel({ title: true });

  const top = document.createElement('div');
  top.className = 'title-top';

  const kicker = document.createElement('div');
  kicker.className = 'kicker';
  kicker.textContent = 'Light & Heat Action Roguelike';

  const emblem = createEmberTitleEmblem(ctx.onCleanup);

  const sub = document.createElement('p');
  sub.className = 'brand-sub';
  sub.textContent = 'Your wand fires automatically. Move to dodge. Build Heat. Release it before you burn out.';

  const menu = document.createElement('div');
  menu.className = 'menu-stack';

  const btnPlay = createScreenButton(sound, {
    id: 'btn-play',
    label: '▶ Play Last Stand',
    variant: 'primary',
    size: 'menu',
    onClick: () => engine.startViralLastStand(),
  });
  menu.appendChild(btnPlay);
  menu.appendChild(
    createScreenButton(sound, {
      id: 'btn-heroes',
      label: 'Heroes & Arsenal',
      variant: 'secondary',
      size: 'menu',
      onClick: () => engine.openScreen('heroes'),
    })
  );
  menu.appendChild(
    createScreenButton(sound, {
      id: 'btn-ls-boosts',
      label: 'Ember Boosts',
      variant: 'secondary',
      size: 'menu',
      onClick: () => ctx.openLsBoosts?.(),
    })
  );
  menu.appendChild(
    createScreenButton(sound, {
      id: 'btn-coop',
      label: 'Online Co-op',
      variant: 'secondary',
      size: 'menu',
      onClick: () => engine.openScreen('coop'),
    })
  );
  menu.appendChild(
    createScreenButton(sound, {
      id: 'btn-records',
      label: 'Codex & Records',
      variant: 'secondary',
      size: 'menu',
      onClick: () => engine.openScreen('records'),
    })
  );
  menu.appendChild(
    createScreenButton(sound, {
      id: 'btn-settings',
      label: 'Settings',
      variant: 'secondary',
      size: 'menu',
      onClick: ctx.openSettings,
    })
  );

  top.append(kicker, emblem, sub, menu);

  const footer = document.createElement('div');
  footer.className = 'title-footer';

  const heroRow = document.createElement('div');
  heroRow.className = 'title-hero-row';

  const h = WEAPONS[engine.selectedWeapon];
  const ascSuffix = ` · Tier ${tierFor(engine.selectedAscension).tier}`;
  heroRow.appendChild(
    createEmberHeroPill({
      portraitEl: createHeroPortrait(h.id, 'portrait-mini'),
      heroName: h.heroName,
      detail: `${h.name}${ascSuffix}`,
    })
  );
  heroRow.appendChild(
    createScreenButton(sound, {
      id: 'btn-gear',
      label: 'Gear',
      variant: 'ghost',
      size: 'sm',
      showRunes: false,
      onClick: ctx.openGear,
    })
  );
  footer.appendChild(heroRow);

  if (engine.records.bestScore > 0) {
    const best = document.createElement('div');
    best.className = 'best-line';
    const fastest =
      engine.records.fastestClearSec !== null
        ? ` · Fastest ${formatTime(engine.records.fastestClearSec)}`
        : '';
    best.textContent = `Best: Floor ${engine.records.bestFloor} · ${engine.records.bestScore} PTS${fastest}`;
    footer.appendChild(best);
  }

  const controls = document.createElement('div');
  controls.className = 'controls-line';
  controls.innerHTML = `
    <span><kbd>WASD</kbd>Move only</span>
    <span><kbd>Auto</kbd>Wand fires itself</span>
    <span><kbd>Space</kbd>Release</span>
    <span><kbd>Shift/E</kbd>Dash</span>
    <span><kbd>1-3</kbd>Relic</span>
  `;
  footer.appendChild(controls);

  panel.appendChild(top);
  panel.appendChild(footer);

  queueMicrotask(() => btnPlay.focus());
  return panel;
}

// ---------------------------------------------------------------------------
// Missions
// ---------------------------------------------------------------------------

/** What a place's monsters are weak to and resist. */
function placeElements(place: number): HTMLElement {
  const { weak, resists } = PLACE_ELEMENTS[PLACE_BIOMES[place - 1]];
  const line = el('div', 'place-elements');
  const part = (label: string, element: Element, cls: string): void => {
    const group = el('span', cls);
    group.append(createPixelIcon(elementIcon(element), 'place-element-icon'), el('span', '', `${label} ${ELEMENT_NAMES[element]}`));
    line.appendChild(group);
  };
  part('Weak to', weak, 'is-weak');
  part('Resists', resists, 'is-resisted');
  return line;
}

/** The kind of mission, and where. Used when choosing before a run and in the co-op lobby. */
function buildMissionPicker(ctx: ScreenContext, tips: TipCard, body: HTMLElement): void {
  const { engine, sound } = ctx;
  const { kind, place } = engine.selectedMission;
  body.appendChild(el('h3', 'gear-slot-title', 'Mission'));
  const tray = el('div', 'altar-tray is-three');
  const modesOpen = getLsState().modesOpen;
  for (const m of MISSION_KINDS) {
    const picked = m.kind === kind;
    const locked = m.kind !== 'survive' && !modesOpen;
    const tile = createTipButton(sound, tips, {
      id: `mission-${m.kind}`,
      className: `altar-tile menu-kind${picked ? ' is-used' : ''}${locked ? ' is-locked is-unfit' : ''}`,
      label: locked ? `${m.name}, locked` : `${m.name}, ${m.length}`,
      tip: () => ({ title: m.name, meta: m.length, text: m.desc, note: locked ? 'Locked · Kill the Warden in Last Stand to open this.' : undefined }),
      onClick: choose(`mission-${m.kind}`, () => engine.setMission({ kind: m.kind, place })),
    });
    tile.disabled = locked;
    tile.setAttribute('aria-pressed', String(picked));
    tile.append(el('span', 'menu-kind-name', m.name), el('span', 'menu-kind-length', locked ? 'Locked · Kill the Warden' : m.length));
    tray.appendChild(tile);
  }
  body.appendChild(tray);

  if (kind === 'descent') {
    body.appendChild(el('p', 'altar-empty', 'The Descent crosses all three places.'));
    return;
  }
  body.appendChild(el('h3', 'gear-slot-title', 'Where'));
  const places = el('div', 'altar-tabs');
  PLACES.forEach((name, i) => {
    const btn = createTipButton(sound, tips, {
      id: `place-${i + 1}`,
      className: `altar-tab${place === i + 1 ? ' is-picked' : ''}`,
      label: name,
      tip: null,
      onClick: choose(`place-${i + 1}`, () => engine.setMission({ kind, place: i + 1 })),
    });
    btn.textContent = name;
    btn.setAttribute('aria-pressed', String(place === i + 1));
    places.appendChild(btn);
  });
  body.append(places, placeElements(place));
}

export function renderMissionsScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const { panel, tips } = menuPanel(ctx, 'overlay--menu');
  appendSectionHeader(panel, 'Choose a Mission', { kicker: `Playing as ${WEAPONS[engine.selectedWeapon].heroName}` });
  const body = el('div', 'altar-body');
  buildMissionPicker(ctx, tips, body);
  const start = createScreenButton(sound, {
    id: 'btn-start-mission',
    label: 'Start',
    variant: 'primary',
    onClick: () => {
      if (engine.selectedMission.kind === 'survive' && !lsHeroOpen(engine.selectedWeapon, getLsState().goals)) engine.setSelectedWeapon('wand');
      engine.startNewRun();
    },
  });
  const gear = createScreenButton(sound, { id: 'btn-gear', label: 'Gear', variant: 'secondary', size: 'sm', showRunes: false, onClick: ctx.openGear });
  const change = createScreenButton(sound, { id: 'btn-change-hero', label: 'Change Hero', variant: 'secondary', size: 'sm', showRunes: false, onClick: () => engine.openScreen('heroes') });
  panel.append(body, footerOf(start, footerRow(gear, change, backButton(ctx, () => engine.returnToTitle()))), tips.card);
  restoreFocus(start);
  return panel;
}

// ---------------------------------------------------------------------------
// Heroes
// ---------------------------------------------------------------------------

const HERO_ROLES: Record<'wand' | 'scattergun' | 'lance', string> = {
  wand: 'Pyro · Overdrive',
  scattergun: 'Blast · Vanguard',
  lance: 'Aegis · Solar',
};

function pips(count: number): HTMLElement {
  const row = el('span', 'forge-pips');
  for (let i = 0; i < 5; i++) row.appendChild(el('span', `forge-pip${i < count ? ' is-set' : ''}`));
  return row;
}

export function renderHeroesScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const { panel, tips } = menuPanel(ctx, 'overlay--menu');
  appendSectionHeader(panel, 'Choose Hero', { kicker: 'Select your champion' });
  const body = el('div', 'altar-body');

  const tray = el('div', 'altar-tray is-three');
  const doneGoals = getLsState().goals;
  for (const h of WEAPON_LIST) {
    const picked = engine.selectedWeapon === h.id;
    const wins = engine.records.winsByWeapon[h.id] ?? 0;
    const lockGoalId = heroGoalId(h.id);
    const lockGoal = lockGoalId ? goalById(lockGoalId) : undefined;
    const locked = Boolean(lockGoal) && !lsHeroOpen(h.id, doneGoals);
    const tile = createTipButton(sound, tips, {
      id: `hero-card-${h.id}`,
      className: `altar-tile menu-hero-tile${picked ? ' is-used' : ''}${locked ? ' is-locked' : ''}`,
      label: locked ? `${h.heroName}, locked in Last Stand` : `${h.heroName}, ${h.name}`,
      tip: () => ({
        title: h.heroName,
        meta: `${h.name} · ${HERO_ROLES[h.id]}${wins > 0 ? ` · ★ ${wins}` : ''}`,
        text: h.passiveDesc,
        note: locked && lockGoal ? `Locked in Last Stand · ${lockGoal.label} (${lockGoal.unlockLabel}).` : undefined,
      }),
      onClick: choose(`hero-card-${h.id}`, () => {
        engine.setSelectedWeapon(h.id);
        ctx.onHeroPreview?.();
      }),
    });
    tile.setAttribute('aria-pressed', String(picked));
    const art = getPixelHeroFullArt(h.id, 'menu-hero-art');
    if (locked) art.style.filter = 'grayscale(1) brightness(0.5)';
    tile.append(art, el('span', 'menu-kind-name', h.heroName));
    if (locked && lockGoal) tile.appendChild(el('span', 'menu-hero-lock', `Locked in Last Stand · ${lockGoal.label}`));
    tray.appendChild(tile);
  }
  body.appendChild(tray);

  const h = WEAPONS[engine.selectedWeapon];
  const wins = engine.records.winsByWeapon[h.id] ?? 0;
  const chosen = el('div', 'altar-chosen');
  chosen.append(el('div', 'altar-chosen-name', h.heroName), el('div', 'altar-chosen-cost', `${h.name} · ${HERO_ROLES[h.id]}${wins > 0 ? ` · ★ ${wins} wins` : ''}`));
  const stats = el('div', 'menu-stats');
  for (const [label, value] of [['Power', h.statBars.power], ['Cadence', h.statBars.cadence], ['Heat', h.statBars.heat], ['Vitality', h.statBars.vitality]] as const) {
    const line = el('div', 'menu-stat');
    line.append(el('span', '', label), pips(value));
    stats.appendChild(line);
  }
  chosen.appendChild(stats);
  chosen.appendChild(el('div', 'forge-stage-name menu-label', `Passive · ${h.passiveName}`));
  chosen.appendChild(el('p', 'altar-chosen-desc', h.passiveDesc));
  chosen.appendChild(el('div', 'forge-stage-name menu-label', 'Skills'));
  chosen.appendChild(el('p', 'altar-chosen-desc', gearFor(h.id).skills.map((id, slot) => `${SLOT_KEYS[slot]} ${getSkill(id)?.name ?? ''}`).join(' · ')));
  chosen.appendChild(el('p', 'altar-empty', "Change skills under Gear, or at the hub's Stash."));
  body.appendChild(chosen);

  body.appendChild(el('h3', 'gear-slot-title', 'Difficulty'));
  const tiers = el('div', 'altar-tabs');
  tiers.style.gridTemplateColumns = `repeat(${TIERS.length}, 1fr)`;
  for (const t of TIERS) {
    const btn = createTipButton(sound, tips, {
      id: `tier-${t.tier}`,
      className: `altar-tab${engine.selectedAscension === t.level ? ' is-picked' : ''}`,
      label: `Tier ${t.tier} ${t.name}`,
      tip: () => ({ title: `Tier ${t.tier} · ${t.name}`, text: tierText(t) }),
      onClick: choose(`tier-${t.tier}`, () => engine.setAscensionLevel(t.level)),
    });
    btn.textContent = `Tier ${t.tier} · ${t.name}`;
    btn.setAttribute('aria-pressed', String(engine.selectedAscension === t.level));
    tiers.appendChild(btn);
  }
  body.appendChild(tiers);

  const go = createScreenButton(sound, { id: 'btn-hero-play', label: 'Choose Mission', variant: 'primary', onClick: () => engine.openScreen('missions') });
  panel.append(body, footerOf(go, footerRow(backButton(ctx, () => engine.returnToTitle()))), tips.card);
  restoreFocus(go);
  return panel;
}

// ---------------------------------------------------------------------------
// Co-op
// ---------------------------------------------------------------------------

/** The three heroes as small tiles, for choosing in the lobby. */
function heroSwitcher(ctx: ScreenContext, tips: TipCard, body: HTMLElement): void {
  const { engine, sound } = ctx;
  body.appendChild(el('h3', 'gear-slot-title', 'Your hero'));
  const tray = el('div', 'altar-tray is-three');
  const doneGoals = getLsState().goals;
  for (const h of WEAPON_LIST) {
    const picked = engine.selectedWeapon === h.id;
    const lockGoalId = heroGoalId(h.id);
    const lockGoal = lockGoalId ? goalById(lockGoalId) : undefined;
    const locked = Boolean(lockGoal) && !lsHeroOpen(h.id, doneGoals);
    const tile = createTipButton(sound, tips, {
      id: `lobby-hero-${h.id}`,
      className: `altar-tile menu-hero-tile is-small${picked ? ' is-used' : ''}${locked ? ' is-locked' : ''}`,
      label: locked ? `${h.heroName}, locked in Last Stand` : `${h.heroName}, ${h.name}`,
      tip: () => ({ title: h.heroName, meta: h.name, text: h.passiveDesc, note: locked && lockGoal ? `Locked in Last Stand · ${lockGoal.label}.` : undefined }),
      onClick: choose(`lobby-hero-${h.id}`, () => {
        engine.setSelectedWeapon(h.id);
        ctx.onHeroPreview?.();
      }),
    });
    tile.setAttribute('aria-pressed', String(picked));
    const portrait = createHeroPortrait(h.id, 'altar-hero-portrait');
    if (locked) portrait.style.filter = 'grayscale(1) brightness(0.5)';
    tile.append(portrait, el('span', 'menu-kind-name', h.heroName));
    if (locked && lockGoal) tile.appendChild(el('span', 'menu-hero-lock', `Locked · ${lockGoal.label}`));
    tray.appendChild(tile);
  }
  body.appendChild(tray);
}

export function renderCoopScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const { panel, tips } = menuPanel(ctx, 'overlay--menu');
  appendSectionHeader(panel, 'Online Co-op', { kicker: '2–4 players', sub: 'Revive downed allies as Ashen Spirits, share Gold and XP, and draft personal relics.' });
  const body = el('div', 'altar-body');
  const busy = engine.lobbyBusy !== null;

  const host = menuRow(ctx, tips, {
    id: 'btn-host-coop',
    label: engine.lobbyBusy === 'hosting' ? 'Opening Room…' : 'Host Co-op Room',
    main: true,
    disabled: busy,
    tip: { title: 'Host a room', text: 'You get a 4-letter code to share. You run the game for everyone.' },
    onClick: () => void engine.hostLobby(),
  });
  body.appendChild(el('div', 'altar-rows')).appendChild(host);

  body.appendChild(el('h3', 'gear-slot-title', 'Or join a friend'));
  const bar = el('div', 'coop-bar');
  const code = el('input', 'room-input');
  code.type = 'text';
  code.maxLength = 4;
  code.placeholder = 'CODE';
  code.id = 'input-room-code';
  code.setAttribute('aria-label', 'Room code');
  code.value = engine.joinCode;
  code.disabled = busy;
  code.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      void engine.joinLobby(code.value);
    }
  });
  const join = createScreenButton(sound, {
    id: 'btn-join-coop',
    label: engine.lobbyBusy === 'joining' ? 'Joining…' : 'Join Room',
    variant: 'secondary',
    size: 'sm',
    showRunes: false,
    disabled: busy,
    onClick: () => void engine.joinLobby(code.value),
  });
  bar.append(code, join);
  body.appendChild(bar);
  if (engine.lobbyError) {
    const err = el('div', 'error-line', engine.lobbyError);
    err.setAttribute('role', 'alert');
    body.appendChild(err);
  }

  const h = WEAPONS[engine.selectedWeapon];
  const hero = el('div', 'altar-chosen menu-hero');
  const words = el('div', 'altar-chosen-words');
  words.append(el('div', 'altar-chosen-name', h.heroName), el('div', 'altar-chosen-cost', h.name));
  hero.append(createHeroPortrait(h.id, 'altar-hero-portrait'), words);
  body.appendChild(hero);

  panel.append(body, footerOf(footerRow(backButton(ctx, () => engine.returnToTitle()))), tips.card);
  return panel;
}

export function renderLobbyScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const { panel, tips } = menuPanel(ctx, 'overlay--menu');
  appendSectionHeader(panel, 'Gather Your Party', { kicker: 'Online Co-op Lobby' });
  const body = el('div', 'altar-body');

  const codeBox = el('div', 'altar-chosen lobby-code-row');
  const label = el('div', 'altar-chosen-words');
  const codeSpan = el('div', 'lobby-code', engine.roomCode);
  codeSpan.id = 'lobby-room-code';
  label.append(el('div', 'altar-chosen-cost', 'Room code'), codeSpan);
  const copy = createScreenButton(sound, {
    label: 'Copy',
    variant: 'ghost',
    size: 'sm',
    showRunes: false,
    onClick: () => {
      void navigator.clipboard?.writeText(engine.roomCode);
      const lbl = copy.querySelector('.ec-btn__label');
      if (lbl) lbl.textContent = 'Copied!';
      window.setTimeout(() => {
        if (lbl) lbl.textContent = 'Copy';
      }, 1200);
    },
  });
  codeBox.append(label, copy);
  body.appendChild(codeBox);

  body.appendChild(el('h3', 'gear-slot-title', `Party · ${engine.lobbyMembers.length}/4`));
  const roster = el('div', 'altar-rows');
  for (const m of engine.lobbyMembers) {
    const row = el('div', 'altar-member');
    const dot = el('span', 'lobby-dot');
    dot.style.background = PLAYER_ACCENTS[m.slot % PLAYER_ACCENTS.length];
    const words = el('span', 'altar-member-words');
    words.append(el('span', 'altar-row-label', `${m.name}${m.playerId === engine.localPlayerId ? ' (You)' : ''}`), el('span', 'altar-row-value', `${WEAPONS[m.weaponId].heroName} · ${weaponName(m.weaponId, m.gear)}${m.isHost ? ' · Host' : ''}`));
    row.append(dot, createHeroPortrait(m.weaponId, 'altar-hero-portrait is-small'), words);
    roster.appendChild(row);
  }
  body.appendChild(roster);

  heroSwitcher(ctx, tips, body);
  if (engine.role === 'host') buildMissionPicker(ctx, tips, body);
  else body.appendChild(el('p', 'altar-empty', `Mission: ${missionName(engine.selectedMission)}`));

  const gear = createScreenButton(sound, { id: 'btn-gear', label: 'Gear', variant: 'secondary', size: 'sm', showRunes: false, onClick: ctx.openGear });
  const leave = createScreenButton(sound, { id: 'btn-leave-lobby', label: 'Leave Lobby', variant: 'danger', size: 'sm', showRunes: false, isBack: true, onClick: () => engine.returnToTitle() });
  const main =
    engine.role === 'host'
      ? createScreenButton(sound, { id: 'btn-start-coop', label: `Start Co-op (${engine.lobbyMembers.length}/4)`, variant: 'primary', onClick: () => engine.startLobbyRun() })
      : el('span', 'waiting-text', 'Waiting for host to start...');
  panel.append(body, footerOf(main, footerRow(gear, leave)), tips.card);
  restoreFocus(null);
  return panel;
}

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

export function renderRecordsScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const { panel, tips } = menuPanel(ctx, 'overlay--menu');
  const { trials: doneIds } = getCryptMasteryState();
  let tab: 'stats' | 'relics' | 'trials' | 'words' = 'stats';

  const draw = (focusId?: string): void => {
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((child) => child.remove());
    tips.hide();
    appendSectionHeader(panel, 'Codex & Records', { kicker: 'Vault archives' });

    const tabs = el('div', 'altar-tabs');
    tabs.style.gridTemplateColumns = 'repeat(3, 1fr)';
    for (const [id, name] of [['stats', 'Records'], ['relics', `Relics · ${UPGRADES.length}`], ['trials', `Trials · ${doneIds.length}/${TRIALS.length}`], ['words', `Words · ${GLOSSARY_TERMS.length}`]] as const) {
      const btn = createTipButton(sound, tips, { id: `rec-tab-${id}`, className: `altar-tab${tab === id ? ' is-picked' : ''}`, label: name, tip: null, onClick: () => {
        tab = id;
        draw(`rec-tab-${id}`);
      } });
      btn.textContent = name;
      btn.setAttribute('aria-pressed', String(tab === id));
      tabs.appendChild(btn);
    }
    const body = el('div', 'altar-body');

    if (tab === 'stats') {
      const wins = (engine.records.winsByWeapon.wand ?? 0) + (engine.records.winsByWeapon.scattergun ?? 0) + (engine.records.winsByWeapon.lance ?? 0);
      const rows: Array<[string, string | number]> = [
        ['Best floor', engine.records.bestFloor],
        ['High score', engine.records.bestScore],
        ['Victories', wins],
        ['Fastest Descent', engine.records.fastestClearSec !== null ? formatTime(engine.records.fastestClearSec) : '--:--'],
        ['Best Last Stand', (engine.records.bestSurviveSec ?? 0) > 0 ? formatTime(engine.records.bestSurviveSec!) : '--:--'],
      ];
      const list = el('div', 'altar-rows');
      for (const [name, value] of rows) {
        const row = el('div', 'altar-member');
        row.append(el('span', 'altar-row-label', name), el('span', 'altar-row-value is-big', String(value)));
        list.appendChild(row);
      }
      body.appendChild(list);
    } else if (tab === 'relics') {
      body.appendChild(el('p', 'altar-empty', 'Every relic you can be offered. Hover one to read it.'));
      const tray = el('div', 'altar-tray');
      for (const u of UPGRADES) {
        const tile = createTipButton(sound, tips, { id: `codex-${u.id}`, className: 'altar-tile', label: u.name, tip: () => ({ title: u.name, meta: u.tag, text: u.desc }), onClick: () => undefined });
        tile.appendChild(createPixelIcon(sprites.relicIcons[u.icon], 'altar-icon'));
        tray.appendChild(tile);
      }
      body.appendChild(tray);
    } else if (tab === 'words') {
      body.appendChild(el('p', 'altar-empty', 'Every keyword in the game, in one place. Same words on every card, every time.'));
      const list = el('div', 'altar-rows');
      for (const { term, def } of GLOSSARY_TERMS) {
        const row = el('div', 'altar-member');
        const words = el('span', 'altar-member-words');
        words.append(el('span', 'altar-row-label', term), el('span', 'altar-row-value', def));
        row.appendChild(words);
        list.appendChild(row);
      }
      body.appendChild(list);
    } else {
      const list = el('div', 'altar-rows');
      for (const trial of TRIALS) {
        const done = doneIds.includes(trial.id);
        const row = el('div', `altar-member trial-row${done ? ' is-done' : ''}`);
        const words = el('span', 'altar-member-words');
        words.append(el('span', 'altar-row-label', `${trial.name} · ${done ? 'Completed' : 'Locked'}`), el('span', 'altar-row-value', `${trial.desc} Reward: ${trial.rewardLabel}`));
        row.appendChild(words);
        list.appendChild(row);
      }
      body.appendChild(list);
    }

    const missions = readMissionLog();
    const copyLog = createScreenButton(sound, {
      label: `Copy mission log (${missions.length})`,
      variant: 'ghost',
      size: 'sm',
      showRunes: false,
      disabled: missions.length === 0,
      onClick: () => {
        void navigator.clipboard.writeText(JSON.stringify(missions)).then(() => {
          const lbl = copyLog.querySelector('.ec-btn__label');
          if (lbl) lbl.textContent = 'Copied';
        });
      },
    });
    panel.append(tabs, body, footerOf(footerRow(copyLog, backButton(ctx, () => engine.returnToTitle()))), tips.card);
    queueMicrotask(() => (focusId ? document.getElementById(focusId) : null)?.focus({ preventScroll: true }));
  };
  draw();
  return panel;
}
