import { PLAYER_ACCENTS } from '../../game/types';
import { UPGRADES } from '../../game/upgrades';
import { WEAPON_LIST, WEAPONS } from '../../game/weapons';
import {
  createEmberHeroPill,
  createEmberPanel,
  createEmberTitleEmblem,
} from '../components';
import {
  appendSectionHeader,
  buildCompactHeroSwitcher,
  createHeroPortrait,
  createPixelIcon,
  createScreenButton,
  formatTime,
  ScreenContext,
  wireMenuSound,
} from './screenHelpers';

export function renderTitleScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const panel = createEmberPanel({ title: true });

  const kicker = document.createElement('div');
  kicker.className = 'kicker';
  kicker.textContent = 'Dark-Fantasy Light & Heat Roguelike';

  const emblem = createEmberTitleEmblem();

  const sub = document.createElement('p');
  sub.className = 'brand-sub';
  sub.textContent = 'Kindle dark vaults, surf Overdrive Heat, and shatter ancient bosses.';

  const menu = document.createElement('div');
  menu.className = 'menu-stack';

  const btnPlay = createScreenButton(sound, {
    id: 'btn-play',
    label: 'Play Solo',
    variant: 'primary',
    size: 'menu',
    onClick: () => engine.startNewRun(),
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

  const footer = document.createElement('div');
  footer.className = 'title-footer';

  const h = WEAPONS[engine.selectedWeapon];
  const ascSuffix = engine.selectedAscension > 0 ? ` · Heat +${engine.selectedAscension}` : '';
  footer.appendChild(
    createEmberHeroPill({
      portraitEl: createHeroPortrait(h.id, 'portrait-mini'),
      heroName: h.heroName,
      detail: `${h.name}${ascSuffix}`,
    })
  );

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
    <span><kbd>WASD</kbd>Move</span>
    <span><kbd>LMB</kbd>Cast</span>
    <span><kbd>RMB / Q</kbd>Hero Skill</span>
    <span><kbd>E</kbd>Flare Nova</span>
    <span><kbd>Space</kbd>Dash</span>
  `;
  footer.appendChild(controls);

  panel.appendChild(kicker);
  panel.appendChild(emblem);
  panel.appendChild(sub);
  panel.appendChild(menu);
  panel.appendChild(footer);

  queueMicrotask(() => btnPlay.focus());
  return panel;
}

export function renderHeroesScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sprites, sound, onCleanup } = ctx;
  const panel = createEmberPanel();
  appendSectionHeader(panel, 'Heroes & Arsenal', { kicker: 'Select Your Champion' });

  const layout = document.createElement('div');
  layout.className = 'heroes-layout';

  const list = document.createElement('div');
  list.className = 'hero-list';

  WEAPON_LIST.forEach((h) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `hero-card${engine.selectedWeapon === h.id ? ' is-selected' : ''}`;
    card.id = `hero-card-${h.id}`;
    card.appendChild(createHeroPortrait(h.id, 'portrait-card-img'));

    const meta = document.createElement('div');
    meta.className = 'hero-card-meta';
    const nameEl = document.createElement('span');
    nameEl.className = 'hero-card-name';
    nameEl.textContent = h.heroName;
    const wepEl = document.createElement('span');
    wepEl.className = 'hero-card-weapon';
    wepEl.textContent = h.name;
    const wins = engine.records.winsByWeapon[h.id] ?? 0;
    const winEl = document.createElement('span');
    winEl.className = 'hero-card-wins';
    winEl.textContent = wins > 0 ? `★ ${wins} Victory` : 'Unclaimed Crown';

    meta.appendChild(nameEl);
    meta.appendChild(wepEl);
    meta.appendChild(winEl);
    card.appendChild(meta);

    wireMenuSound(sound, card);
    card.addEventListener('click', () => engine.setSelectedWeapon(h.id));
    list.appendChild(card);
  });

  const selected = WEAPONS[engine.selectedWeapon];
  const detail = document.createElement('div');
  detail.className = 'hero-detail';

  const top = document.createElement('div');
  top.className = 'hero-detail-top';

  const media = document.createElement('div');
  media.className = 'hero-detail-media';
  media.appendChild(createHeroPortrait(selected.id, 'portrait-hero-art'));

  const pedestal = document.createElement('canvas');
  pedestal.className = 'pedestal-canvas';
  pedestal.width = 48;
  pedestal.height = 48;
  const pctx = pedestal.getContext('2d')!;
  pctx.imageSmoothingEnabled = false;

  let pedFrame = 0;
  const drawPedestal = () => {
    pctx.clearRect(0, 0, 48, 48);
    const frames = sprites.heroes[selected.id].idleFrames;
    const pair = frames[pedFrame % frames.length];
    pctx.fillStyle = 'rgba(8, 6, 14, 0.7)';
    pctx.fillRect(14, 40, 20, 4);
    pctx.drawImage(pair.normal, Math.round(24 - pair.w / 2), 6);
    pctx.drawImage(sprites.heldWeapons[selected.id], 26, 22);
    pedFrame++;
  };
  drawPedestal();
  const timerId = window.setInterval(drawPedestal, 210);
  onCleanup(() => window.clearInterval(timerId));
  media.appendChild(pedestal);

  const info = document.createElement('div');
  const hTitle = document.createElement('div');
  hTitle.className = 'hero-detail-title';
  hTitle.textContent = selected.heroName;
  const hSub = document.createElement('div');
  hSub.className = 'hero-detail-sub';
  hSub.textContent = `${selected.heroTitle} · ${selected.name}`;
  const hDesc = document.createElement('div');
  hDesc.className = 'hero-detail-desc';
  hDesc.textContent = selected.desc;
  info.appendChild(hTitle);
  info.appendChild(hSub);
  info.appendChild(hDesc);

  top.appendChild(media);
  top.appendChild(info);

  const bars = document.createElement('div');
  bars.className = 'stat-bars';
  const barDefs: [string, number][] = [
    ['Power', selected.statBars.power],
    ['Cadence', selected.statBars.cadence],
    ['Heat Ctrl', selected.statBars.heat],
    ['Vitality', selected.statBars.vitality],
  ];
  for (const [label, val] of barDefs) {
    const row = document.createElement('div');
    row.className = 'stat-bar-row';
    const lbl = document.createElement('span');
    lbl.textContent = label;
    const pips = document.createElement('span');
    pips.className = 'stat-pips';
    for (let i = 1; i <= 5; i++) {
      const pip = document.createElement('span');
      pip.className = `stat-pip${i <= val ? ' is-filled' : ''}`;
      pips.appendChild(pip);
    }
    row.appendChild(lbl);
    row.appendChild(pips);
    bars.appendChild(row);
  }

  const skillBox = document.createElement('div');
  skillBox.className = 'skill-box';
  skillBox.innerHTML = `<div class="skill-label">Signature Skill [RMB / Q] · ${selected.skillName} (${selected.skillCooldown.toFixed(1)}s)</div><div>${selected.skillDesc}</div>`;

  const passiveBox = document.createElement('div');
  passiveBox.className = 'passive-box';
  passiveBox.innerHTML = `<div class="passive-label">Passive · ${selected.passiveName}</div><div>${selected.passiveDesc}</div>`;

  detail.appendChild(top);
  detail.appendChild(bars);
  detail.appendChild(skillBox);
  detail.appendChild(passiveBox);

  layout.appendChild(list);
  layout.appendChild(detail);
  panel.appendChild(layout);

  if (engine.records.unlockedAscension > 0) {
    const ascRow = document.createElement('div');
    ascRow.className = 'ascension-row';
    const label = document.createElement('span');
    label.textContent = 'Heat Ascension:';
    ascRow.appendChild(label);
    for (let lvl = 0; lvl <= engine.records.unlockedAscension; lvl++) {
      const ab = document.createElement('button');
      ab.type = 'button';
      ab.className = `asc-btn${engine.selectedAscension === lvl ? ' is-active' : ''}`;
      ab.textContent = lvl === 0 ? 'Normal' : `Heat +${lvl}`;
      wireMenuSound(sound, ab);
      ab.addEventListener('click', () => engine.setAscensionLevel(lvl));
      ascRow.appendChild(ab);
    }
    panel.appendChild(ascRow);
  }

  const actions = document.createElement('div');
  actions.className = 'action-row';
  actions.appendChild(
    createScreenButton(sound, {
      id: 'btn-hero-play',
      label: 'Enter Crypt',
      variant: 'primary',
      onClick: () => engine.startNewRun(),
    })
  );
  actions.appendChild(
    createScreenButton(sound, {
      label: 'Back (Esc)',
      variant: 'ghost',
      isBack: true,
      onClick: () => engine.returnToTitle(),
    })
  );
  panel.appendChild(actions);
  return panel;
}

export function renderCoopScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const panel = createEmberPanel();
  appendSectionHeader(panel, 'Online Co-op', {
    kicker: '2–4 Player WebSocket Relay',
    sub: 'Revive downed allies as Ashen Spirits, share Gold & XP, and draft personal Relics.',
  });

  const h = WEAPONS[engine.selectedWeapon];
  const heroPill = createEmberHeroPill({
    portraitEl: createHeroPortrait(h.id, 'portrait-mini'),
    heroName: h.heroName,
    detail: h.name,
  });
  heroPill.style.marginBottom = '12px';

  const box = document.createElement('div');
  box.className = 'coop-panel-box';

  const hostBtn = createScreenButton(sound, {
    id: 'btn-host-coop',
    label: 'Host Co-op Room',
    variant: 'primary',
    onClick: () => void engine.hostLobby(),
  });

  const joinBar = document.createElement('div');
  joinBar.className = 'coop-bar';

  const codeInput = document.createElement('input');
  codeInput.type = 'text';
  codeInput.maxLength = 4;
  codeInput.placeholder = 'CODE';
  codeInput.className = 'room-input';
  codeInput.id = 'input-room-code';
  codeInput.setAttribute('aria-label', 'Room code');

  const joinBtn = createScreenButton(sound, {
    id: 'btn-join-coop',
    label: 'Join Room',
    variant: 'ghost',
    size: 'sm',
    onClick: () => void engine.joinLobby(codeInput.value),
  });

  codeInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      void engine.joinLobby(codeInput.value);
    }
  });

  joinBar.appendChild(codeInput);
  joinBar.appendChild(joinBtn);
  box.appendChild(hostBtn);
  box.appendChild(joinBar);

  if (engine.lobbyError) {
    const err = document.createElement('div');
    err.className = 'error-line';
    err.textContent = engine.lobbyError;
    box.appendChild(err);
  }

  panel.appendChild(heroPill);
  panel.appendChild(box);
  panel.appendChild(
    createScreenButton(sound, {
      label: 'Back (Esc)',
      variant: 'ghost',
      isBack: true,
      onClick: () => engine.returnToTitle(),
    })
  );
  return panel;
}

export function renderRecordsScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const panel = createEmberPanel();
  appendSectionHeader(panel, 'Codex & Records', { kicker: 'Vault Archives' });

  const stats = document.createElement('div');
  stats.className = 'stats-row';
  const fastestStr =
    engine.records.fastestClearSec !== null ? formatTime(engine.records.fastestClearSec) : '--:--';
  const totalWins =
    (engine.records.winsByWeapon.wand ?? 0) +
    (engine.records.winsByWeapon.scattergun ?? 0) +
    (engine.records.winsByWeapon.lance ?? 0);

  stats.innerHTML = `
    <div class="stat-item"><span class="stat-label">Best Floor</span><span class="stat-value">${engine.records.bestFloor}</span></div>
    <div class="stat-item"><span class="stat-label">High Score</span><span class="stat-value">${engine.records.bestScore}</span></div>
    <div class="stat-item"><span class="stat-label">Victories</span><span class="stat-value">${totalWins}</span></div>
    <div class="stat-item"><span class="stat-label">Fastest Clear</span><span class="stat-value">${fastestStr}</span></div>
  `;

  const grid = document.createElement('div');
  grid.className = 'codex-grid';
  UPGRADES.forEach((u) => {
    const card = document.createElement('div');
    card.className = 'codex-card';
    const head = document.createElement('div');
    head.className = 'codex-card-head';
    head.appendChild(createPixelIcon(sprites.relicIcons[u.icon]));
    const name = document.createElement('span');
    name.className = 'codex-card-name';
    name.textContent = u.name;
    head.appendChild(name);
    const desc = document.createElement('div');
    desc.className = 'codex-card-desc';
    desc.textContent = u.desc;
    card.appendChild(head);
    card.appendChild(desc);
    grid.appendChild(card);
  });

  panel.appendChild(stats);
  panel.appendChild(grid);
  panel.appendChild(
    createScreenButton(sound, {
      label: 'Back (Esc)',
      variant: 'ghost',
      isBack: true,
      onClick: () => engine.returnToTitle(),
    })
  );
  return panel;
}

export function renderLobbyScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const panel = createEmberPanel();
  appendSectionHeader(panel, 'Gather Your Party', { kicker: 'Online Co-op Lobby' });

  const codeBox = document.createElement('div');
  codeBox.className = 'lobby-code-box';
  const codeSpan = document.createElement('span');
  codeSpan.className = 'lobby-code';
  codeSpan.id = 'lobby-room-code';
  codeSpan.textContent = engine.roomCode;

  const copyBtn = createScreenButton(sound, {
    label: 'Copy',
    variant: 'ghost',
    size: 'sm',
    showRunes: false,
    onClick: () => {
      void navigator.clipboard?.writeText(engine.roomCode);
      const lbl = copyBtn.querySelector('.ec-btn__label');
      if (lbl) lbl.textContent = 'Copied!';
      window.setTimeout(() => {
        if (lbl) lbl.textContent = 'Copy';
      }, 1200);
    },
  });
  codeBox.appendChild(codeSpan);
  codeBox.appendChild(copyBtn);

  const roster = document.createElement('div');
  roster.className = 'lobby-roster';

  engine.lobbyMembers.forEach((m) => {
    const card = document.createElement('div');
    card.className = 'lobby-slot';

    const left = document.createElement('div');
    left.className = 'lobby-slot-left';
    const dot = document.createElement('span');
    dot.className = 'lobby-dot';
    dot.style.background = PLAYER_ACCENTS[m.slot % PLAYER_ACCENTS.length];
    left.appendChild(dot);
    left.appendChild(createHeroPortrait(m.weaponId, 'portrait-mini'));

    const name = document.createElement('strong');
    name.textContent = `${m.name}${m.playerId === engine.localPlayerId ? ' (You)' : ''}`;
    left.appendChild(name);

    const right = document.createElement('span');
    right.className = 'lobby-badge';
    right.textContent = `${WEAPONS[m.weaponId].heroName}${m.isHost ? ' · Host' : ''}`;

    card.appendChild(left);
    card.appendChild(right);
    roster.appendChild(card);
  });

  panel.appendChild(codeBox);
  panel.appendChild(roster);
  panel.appendChild(buildCompactHeroSwitcher(ctx));

  const actions = document.createElement('div');
  actions.className = 'action-row';

  if (engine.role === 'host') {
    actions.appendChild(
      createScreenButton(sound, {
        id: 'btn-start-coop',
        label: `Start Co-op (${engine.lobbyMembers.length}/4)`,
        variant: 'primary',
        onClick: () => engine.startLobbyRun(),
      })
    );
  } else {
    const wait = document.createElement('span');
    wait.className = 'waiting-text';
    wait.textContent = 'Waiting for host to start...';
    actions.appendChild(wait);
  }

  actions.appendChild(
    createScreenButton(sound, {
      label: 'Leave Lobby',
      variant: 'danger',
      isBack: true,
      onClick: () => engine.returnToTitle(),
    })
  );

  panel.appendChild(actions);
  return panel;
}
