import { TIERS, tierFor } from '../../game/balance';
import { weaponName } from '../../game/gear';
import { missionName } from '../../game/missions';
import { readMissionLog } from '../../game/missionLog';
import { TRIALS } from '../../game/cryptMastery';
import { getCryptMasteryState } from '../../game/stash';
import { PLAYER_ACCENTS } from '../../game/types';
import { UPGRADES } from '../../game/upgrades';
import { gearFor } from '../../game/stash';
import { getSkill, SLOT_KEYS } from '../../game/skills';
import { WEAPON_LIST, WEAPONS } from '../../game/weapons';
import {
  createEmberHeroPill,
  createEmberPanel,
  createEmberTitleEmblem,
} from '../components';
import { getPixelHeroFullArt } from '../pixelPortraits';
import { createGearButton } from './gearScreen';
import {
  appendSectionHeader,
  buildCompactHeroSwitcher,
  buildMissionPicker,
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

  const top = document.createElement('div');
  top.className = 'title-top';

  const kicker = document.createElement('div');
  kicker.className = 'kicker';
  kicker.textContent = 'Light & Heat Action Roguelike';

  const emblem = createEmberTitleEmblem(ctx.onCleanup);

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
    onClick: () => engine.enterHub(),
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
    <span><kbd>WASD</kbd>Move</span>
    <span><kbd>LMB</kbd>Attack</span>
    <span><kbd>RMB Q E F</kbd>Skills</span>
    <span><kbd>G</kbd>Use</span>
    <span><kbd>Space</kbd>Dash</span>
  `;
  footer.appendChild(controls);

  panel.appendChild(top);
  panel.appendChild(footer);

  queueMicrotask(() => btnPlay.focus());
  return panel;
}

export function renderMissionsScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const panel = createEmberPanel();
  appendSectionHeader(panel, 'Choose a Mission', { kicker: `Playing as ${WEAPONS[engine.selectedWeapon].heroName}` });
  panel.appendChild(buildMissionPicker(ctx));
  const actions = document.createElement('div');
  actions.className = 'action-row';
  const start = createScreenButton(sound, {
    id: 'btn-start-mission',
    label: 'Start',
    variant: 'primary',
    onClick: () => engine.startNewRun(),
  });
  actions.appendChild(start);
  actions.appendChild(createGearButton(ctx));
  actions.appendChild(createScreenButton(sound, { label: 'Change Hero', variant: 'secondary', onClick: () => engine.openScreen('heroes') }));
  actions.appendChild(createScreenButton(sound, { label: 'Back (Esc)', variant: 'ghost', isBack: true, onClick: () => engine.returnToTitle() }));
  panel.appendChild(actions);
  queueMicrotask(() => {
    // Unless a choice was just made, which keeps its own focus.
    if (!panel.contains(document.activeElement)) start.focus();
  });
  return panel;
}

const HERO_ROLES: Record<'wand' | 'scattergun' | 'lance', [string, string, string]> = {
  wand: ['PYRO', 'OVERDRIVE', 'STAFF'],
  scattergun: ['BLAST', 'VANGUARD', 'KEG'],
  lance: ['AEGIS', 'SOLAR', 'LANCE'],
};

export function renderHeroesScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sound } = ctx;
  const panel = createEmberPanel();
  panel.classList.add('overlay--heroes');
  appendSectionHeader(panel, 'Choose Hero', { kicker: 'Select Your Champion' });

  const showcase = document.createElement('div');
  showcase.className = 'heroes-showcase';

  WEAPON_LIST.forEach((h) => {
    const selected = engine.selectedWeapon === h.id;
    const slot = document.createElement('button');
    slot.type = 'button';
    slot.className = `guild-hero-slot${selected ? ' is-selected' : ''}`;
    slot.id = `hero-card-${h.id}`;
    slot.dataset.hero = h.id;

    const aura = document.createElement('div');
    aura.className = 'guild-hero-aura';
    slot.appendChild(aura);

    const [tagL, tagR, emblemTxt] = HERO_ROLES[h.id];
    const tags = document.createElement('div');
    tags.className = 'guild-hero-tags';
    tags.innerHTML = `<span class="guild-tag">${tagL}</span><span class="guild-tag">${tagR}</span>`;
    slot.appendChild(tags);

    const frame = document.createElement('div');
    frame.className = 'guild-hero-frame';

    const artWrap = document.createElement('div');
    artWrap.className = 'guild-hero-art-wrap';
    artWrap.appendChild(getPixelHeroFullArt(h.id, 'guild-hero-full-img'));

    const plateWrap = document.createElement('div');
    plateWrap.className = 'guild-hero-diamond-wrap';
    const plate = document.createElement('div');
    plate.className = 'guild-hero-diamond';

    const wins = engine.records.winsByWeapon[h.id] ?? 0;
    const statsHtml = `
      <div class="guild-stat-row">
        <span><b>PWR</b> ${h.statBars.power}/5</span>
        <span><b>CAD</b> ${h.statBars.cadence}/5</span>
        <span><b>HEAT</b> ${h.statBars.heat}/5</span>
        <span><b>VIT</b> ${h.statBars.vitality}/5</span>
      </div>
    `;

    plate.innerHTML = `
      <div class="guild-hero-name">${h.heroName}</div>
      <div class="guild-hero-weapon">${h.name}</div>
      ${statsHtml}
      <div class="guild-hero-crest">${wins > 0 ? `★ ${wins}` : emblemTxt}</div>
    `;
    plateWrap.appendChild(plate);

    frame.appendChild(artWrap);
    frame.appendChild(plateWrap);
    slot.appendChild(frame);

    wireMenuSound(sound, slot);
    slot.addEventListener('click', () => {
      engine.setSelectedWeapon(h.id);
      ctx.onHeroPreview?.();
    });
    showcase.appendChild(slot);
  });

  const selected = WEAPONS[engine.selectedWeapon];
  const loadout = document.createElement('div');
  loadout.className = 'hero-loadout-strip';
  loadout.innerHTML = `
    <div class="loadout-box skill-box">
      <div class="skill-label">Skills · change them under Gear or at the hub's Stash</div>
      <div>${gearFor(selected.id).skills.map((id, slot) => `<b>${SLOT_KEYS[slot]}</b> ${getSkill(id)?.name ?? ''}`).join(' · ')}</div>
    </div>
    <div class="loadout-box passive-box">
      <div class="passive-label">Passive · ${selected.passiveName}</div>
      <div>${selected.passiveDesc}</div>
    </div>
  `;

  panel.appendChild(showcase);
  panel.appendChild(loadout);

  {
    const ascRow = document.createElement('div');
    ascRow.className = 'ascension-row';
    const label = document.createElement('span');
    label.textContent = 'Difficulty:';
    ascRow.appendChild(label);
    for (const { level: lvl, name, tier } of TIERS) {
      const ab = document.createElement('button');
      ab.type = 'button';
      ab.className = `asc-btn${engine.selectedAscension === lvl ? ' is-active' : ''}`;
      ab.textContent = `Tier ${tier} · ${name}`;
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
      label: 'Choose Mission',
      variant: 'primary',
      onClick: () => engine.openScreen('missions'),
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
    kicker: '2–4 Players',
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
    label: engine.lobbyBusy === 'hosting' ? 'Opening Room…' : 'Host Co-op Room',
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
  codeInput.value = engine.joinCode;

  const joinBtn = createScreenButton(sound, {
    id: 'btn-join-coop',
    label: engine.lobbyBusy === 'joining' ? 'Joining…' : 'Join Room',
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

  const isBusy = engine.lobbyBusy !== null;
  hostBtn.disabled = isBusy;
  joinBtn.disabled = isBusy;
  codeInput.disabled = isBusy;

  joinBar.appendChild(codeInput);
  joinBar.appendChild(joinBtn);
  box.appendChild(hostBtn);
  box.appendChild(joinBar);

  if (engine.lobbyError) {
    const err = document.createElement('div');
    err.className = 'error-line';
    err.setAttribute('role', 'alert');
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
  const surviveStr =
    (engine.records.bestSurviveSec ?? 0) > 0 ? formatTime(engine.records.bestSurviveSec!) : '--:--';
  const totalWins =
    (engine.records.winsByWeapon.wand ?? 0) +
    (engine.records.winsByWeapon.scattergun ?? 0) +
    (engine.records.winsByWeapon.lance ?? 0);

  stats.innerHTML = `
    <div class="stat-item"><span class="stat-label">Best Floor</span><span class="stat-value">${engine.records.bestFloor}</span></div>
    <div class="stat-item"><span class="stat-label">High Score</span><span class="stat-value">${engine.records.bestScore}</span></div>
    <div class="stat-item"><span class="stat-label">Victories</span><span class="stat-value">${totalWins}</span></div>
    <div class="stat-item"><span class="stat-label">Fastest Descent</span><span class="stat-value">${fastestStr}</span></div>
    <div class="stat-item"><span class="stat-label">Best Last Stand</span><span class="stat-value">${surviveStr}</span></div>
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

  // Horizontal Mastery Trials Progress
  {
    const { trials: doneIds } = getCryptMasteryState();
    const trialHead = document.createElement('h3');
    trialHead.className = 'gear-slot-title';
    trialHead.textContent = `Crypt Mastery Trials (${doneIds.length}/${TRIALS.length})`;
    const tGrid = document.createElement('div');
    tGrid.className = 'trial-grid';
    for (const trial of TRIALS) {
      const done = doneIds.includes(trial.id);
      const card = document.createElement('div');
      card.className = `codex-card trial-card${done ? ' is-done' : ''}`;
      const head = document.createElement('div');
      head.className = 'codex-card-head';
      const name = document.createElement('span');
      name.className = 'codex-card-name';
      name.textContent = `${trial.name} · ${done ? 'Completed' : 'Locked'}`;
      head.appendChild(name);
      const desc = document.createElement('div');
      desc.className = 'codex-card-desc';
      desc.textContent = `${trial.desc} — Reward: ${trial.rewardLabel}`;
      card.append(head, desc);
      tGrid.appendChild(card);
    }
    panel.append(trialHead, tGrid);
  }

  panel.appendChild(grid);
  const footer = document.createElement('div');
  footer.className = 'sticky-panel-footer';
  footer.appendChild(
    createScreenButton(sound, {
      label: 'Back (Esc)',
      variant: 'ghost',
      isBack: true,
      onClick: () => engine.returnToTitle(),
    })
  );
  const missions = readMissionLog();
  const copyLog = createScreenButton(sound, {
    label: `Copy mission log (${missions.length})`,
    variant: 'ghost',
    disabled: missions.length === 0,
    onClick: () => {
      void navigator.clipboard.writeText(JSON.stringify(missions)).then(() => {
        copyLog.textContent = 'Copied';
      });
    },
  });
  footer.appendChild(copyLog);
  panel.appendChild(footer);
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
    right.textContent = `${WEAPONS[m.weaponId].heroName} · ${weaponName(m.weaponId, m.gear)}${m.isHost ? ' · Host' : ''}`;

    card.appendChild(left);
    card.appendChild(right);
    roster.appendChild(card);
  });

  panel.appendChild(codeBox);
  panel.appendChild(roster);
  panel.appendChild(buildCompactHeroSwitcher(ctx));
  if (engine.role === 'host') {
    panel.appendChild(buildMissionPicker(ctx));
  } else {
    const mission = document.createElement('p');
    mission.className = 'section-sub';
    mission.textContent = `Mission: ${missionName(engine.selectedMission)}`;
    panel.appendChild(mission);
  }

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
  actions.appendChild(createGearButton(ctx));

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
