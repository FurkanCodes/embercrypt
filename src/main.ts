import './style.css';
import { SoundEngine } from './game/audio';
import { GameEngine } from './game/engine';
import { NetClient } from './game/net';
import { GameRenderer } from './game/renderer';
import { CANVAS_H, CANVAS_W } from './game/rooms';
import { getSprites } from './game/sprites';
import { PLAYER_ACCENTS, ScreenMode } from './game/types';
import { getUpgradeById, UPGRADES } from './game/upgrades';
import { WEAPON_LIST, WEAPONS } from './game/weapons';

const stage = document.getElementById('stage') as HTMLElement;
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiLayer = document.getElementById('ui-layer') as HTMLDivElement;
const ctx = canvas.getContext('2d')!;

canvas.width = CANVAS_W;
canvas.height = CANVAS_H;

const sound = new SoundEngine();
const renderer = new GameRenderer();
const sprites = getSprites();
const net = new NetClient();

let pedestalTimer: number | null = null;

const engine = new GameEngine(sound, (mode) => {
  renderOverlay(mode);
});
engine.attachNet(net);

function resizeCanvas(): void {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rawScale = Math.min(vw / CANVAS_W, vh / CANVAS_H);
  const intScale = Math.floor(rawScale);
  const scale = intScale >= 2 && (CANVAS_W * intScale) / vw >= 0.72 ? intScale : rawScale;
  canvas.style.width = `${Math.floor(CANVAS_W * scale)}px`;
  canvas.style.height = `${Math.floor(CANVAS_H * scale)}px`;
}

function updateMouseCoords(e: MouseEvent): void {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const nx = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
  const ny = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
  engine.input.mouseScreenX = Math.max(0, Math.min(CANVAS_W, nx));
  engine.input.mouseScreenY = Math.max(0, Math.min(CANVAS_H, ny));
  engine.input.mouseX = engine.input.mouseScreenX + engine.camX;
  engine.input.mouseY = engine.input.mouseScreenY + engine.camY;
}

function createPixelIcon(iconCanvas: HTMLCanvasElement | undefined, cls = 'relic-canvas'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.className = cls;
  c.width = iconCanvas?.width ?? 10;
  c.height = iconCanvas?.height ?? 10;
  if (iconCanvas) {
    const ictx = c.getContext('2d')!;
    ictx.imageSmoothingEnabled = false;
    ictx.drawImage(iconCanvas, 0, 0);
  }
  return c;
}

function formatTime(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function wireMenuSound(el: HTMLElement, isBack = false): void {
  el.addEventListener('mouseenter', () => sound.uiHover());
  el.addEventListener('click', () => {
    sound.unlock();
    if (isBack) sound.uiBack();
    else sound.uiConfirm();
  });
}

function buildCompactHeroSwitcher(): HTMLElement {
  const grid = document.createElement('div');
  grid.className = 'weapon-grid';

  WEAPON_LIST.forEach((h) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `hero-card${engine.selectedWeapon === h.id ? ' is-selected' : ''}`;
    btn.appendChild(createPixelIcon(sprites.heroPortraits[h.id], 'portrait-card-img'));

    const meta = document.createElement('div');
    meta.className = 'hero-card-meta';
    const nameEl = document.createElement('span');
    nameEl.className = 'hero-card-name';
    nameEl.textContent = h.heroName;
    const wepEl = document.createElement('span');
    wepEl.className = 'hero-card-weapon';
    wepEl.textContent = h.name;
    meta.appendChild(nameEl);
    meta.appendChild(wepEl);
    btn.appendChild(meta);

    wireMenuSound(btn);
    btn.addEventListener('click', () => engine.setSelectedWeapon(h.id));
    grid.appendChild(btn);
  });

  return grid;
}

function renderOverlay(mode: ScreenMode): void {
  if (pedestalTimer !== null) {
    window.clearInterval(pedestalTimer);
    pedestalTimer = null;
  }
  uiLayer.innerHTML = '';

  if (mode === 'playing') {
    return;
  }

  if (mode === 'title') {
    const panel = document.createElement('div');
    panel.className = 'overlay overlay--title';

    const kicker = document.createElement('div');
    kicker.className = 'kicker';
    kicker.textContent = '16-Bit Light & Heat Roguelike';

    const logoCanvas = createPixelIcon(sprites.titleLogo, 'title-logo-canvas');

    const sub = document.createElement('p');
    sub.className = 'brand-sub';
    sub.textContent = 'Kindle dark vaults, surf Overdrive Heat, and vent Flare Novas.';

    const menu = document.createElement('div');
    menu.className = 'menu-stack';

    const btnPlay = document.createElement('button');
    btnPlay.type = 'button';
    btnPlay.className = 'menu-btn menu-btn--primary';
    btnPlay.id = 'btn-play';
    btnPlay.textContent = 'Play Solo';
    wireMenuSound(btnPlay);
    btnPlay.addEventListener('click', () => engine.startNewRun());

    const btnHeroes = document.createElement('button');
    btnHeroes.type = 'button';
    btnHeroes.className = 'menu-btn';
    btnHeroes.id = 'btn-heroes';
    btnHeroes.textContent = 'Heroes & Arsenal';
    wireMenuSound(btnHeroes);
    btnHeroes.addEventListener('click', () => engine.openScreen('heroes'));

    const btnCoop = document.createElement('button');
    btnCoop.type = 'button';
    btnCoop.className = 'menu-btn';
    btnCoop.id = 'btn-coop';
    btnCoop.textContent = 'Online Co-op';
    wireMenuSound(btnCoop);
    btnCoop.addEventListener('click', () => engine.openScreen('coop'));

    const btnRecords = document.createElement('button');
    btnRecords.type = 'button';
    btnRecords.className = 'menu-btn';
    btnRecords.id = 'btn-records';
    btnRecords.textContent = 'Codex & Records';
    wireMenuSound(btnRecords);
    btnRecords.addEventListener('click', () => engine.openScreen('records'));

    menu.appendChild(btnPlay);
    menu.appendChild(btnHeroes);
    menu.appendChild(btnCoop);
    menu.appendChild(btnRecords);

    const footer = document.createElement('div');
    footer.className = 'title-footer';

    const h = WEAPONS[engine.selectedWeapon];
    const heroPill = document.createElement('div');
    heroPill.className = 'hero-pill';
    heroPill.appendChild(createPixelIcon(sprites.heroPortraits[h.id], 'portrait-mini'));
    const pillTxt = document.createElement('span');
    pillTxt.textContent = `${h.heroName} · ${h.name}${engine.selectedAscension > 0 ? ` · Heat +${engine.selectedAscension}` : ''}`;
    heroPill.appendChild(pillTxt);
    footer.appendChild(heroPill);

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
      <span><kbd>RMB / E</kbd>Flare Nova</span>
      <span><kbd>Space</kbd>Dash</span>
    `;
    footer.appendChild(controls);

    panel.appendChild(kicker);
    panel.appendChild(logoCanvas);
    panel.appendChild(sub);
    panel.appendChild(menu);
    panel.appendChild(footer);
    uiLayer.appendChild(panel);
    btnPlay.focus();
    return;
  }

  if (mode === 'heroes') {
    const panel = document.createElement('div');
    panel.className = 'overlay';

    const kicker = document.createElement('div');
    kicker.className = 'kicker';
    kicker.textContent = 'Select Your Champion';

    const title = document.createElement('h2');
    title.className = 'section-title';
    title.textContent = 'Heroes & Arsenal';

    const layout = document.createElement('div');
    layout.className = 'heroes-layout';

    const list = document.createElement('div');
    list.className = 'hero-list';

    WEAPON_LIST.forEach((h) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `hero-card${engine.selectedWeapon === h.id ? ' is-selected' : ''}`;
      card.id = `hero-card-${h.id}`;
      card.appendChild(createPixelIcon(sprites.heroPortraits[h.id], 'portrait-card-img'));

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

      wireMenuSound(card);
      card.addEventListener('click', () => engine.setSelectedWeapon(h.id));
      list.appendChild(card);
    });

    const selected = WEAPONS[engine.selectedWeapon];
    const detail = document.createElement('div');
    detail.className = 'hero-detail';

    const top = document.createElement('div');
    top.className = 'hero-detail-top';

    const pedestal = document.createElement('canvas');
    pedestal.className = 'pedestal-canvas';
    pedestal.width = 36;
    pedestal.height = 36;
    const pctx = pedestal.getContext('2d')!;
    pctx.imageSmoothingEnabled = false;

    let pedFrame = 0;
    const drawPedestal = () => {
      pctx.clearRect(0, 0, 36, 36);
      const pair = sprites.heroes[selected.id].idle[pedFrame % 2];
      pctx.fillStyle = 'rgba(8, 6, 14, 0.7)';
      pctx.fillRect(10, 28, 16, 4);
      pctx.drawImage(pair.normal, Math.round(18 - pair.w / 2), 9);
      const wep = sprites.heldWeapons[selected.id];
      pctx.drawImage(wep, 20, 18);
      pedFrame++;
    };
    drawPedestal();
    pedestalTimer = window.setInterval(drawPedestal, 280);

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

    top.appendChild(pedestal);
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

    const passiveBox = document.createElement('div');
    passiveBox.className = 'passive-box';
    passiveBox.innerHTML = `<div class="passive-label">Passive · ${selected.passiveName}</div><div>${selected.passiveDesc}</div>`;

    detail.appendChild(top);
    detail.appendChild(bars);
    detail.appendChild(passiveBox);

    layout.appendChild(list);
    layout.appendChild(detail);

    panel.appendChild(kicker);
    panel.appendChild(title);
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
        wireMenuSound(ab);
        ab.addEventListener('click', () => engine.setAscensionLevel(lvl));
        ascRow.appendChild(ab);
      }
      panel.appendChild(ascRow);
    }

    const actions = document.createElement('div');
    actions.className = 'action-row';
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn-primary';
    playBtn.id = 'btn-hero-play';
    playBtn.textContent = 'Enter Crypt';
    wireMenuSound(playBtn);
    playBtn.addEventListener('click', () => engine.startNewRun());

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn-ghost';
    backBtn.textContent = 'Back (Esc)';
    wireMenuSound(backBtn, true);
    backBtn.addEventListener('click', () => engine.returnToTitle());

    actions.appendChild(playBtn);
    actions.appendChild(backBtn);
    panel.appendChild(actions);
    uiLayer.appendChild(panel);
    return;
  }

  if (mode === 'coop') {
    const panel = document.createElement('div');
    panel.className = 'overlay';

    const kicker = document.createElement('div');
    kicker.className = 'kicker';
    kicker.textContent = '2–4 Player WebSocket Relay';

    const title = document.createElement('h2');
    title.className = 'section-title';
    title.textContent = 'Online Co-op';

    const sub = document.createElement('p');
    sub.className = 'section-sub';
    sub.textContent = 'Revive downed allies as Ashen Spirits, share Gold & XP, and draft personal Relics.';

    const h = WEAPONS[engine.selectedWeapon];
    const heroPill = document.createElement('div');
    heroPill.className = 'hero-pill';
    heroPill.style.marginBottom = '12px';
    heroPill.appendChild(createPixelIcon(sprites.heroPortraits[h.id], 'portrait-mini'));
    const pillTxt = document.createElement('span');
    pillTxt.textContent = `Champion: ${h.heroName} (${h.name})`;
    heroPill.appendChild(pillTxt);

    const box = document.createElement('div');
    box.className = 'coop-panel-box';

    const hostBtn = document.createElement('button');
    hostBtn.type = 'button';
    hostBtn.className = 'btn-primary';
    hostBtn.id = 'btn-host-coop';
    hostBtn.textContent = 'Host Co-op Room';
    wireMenuSound(hostBtn);
    hostBtn.addEventListener('click', () => void engine.hostLobby());

    const joinBar = document.createElement('div');
    joinBar.className = 'coop-bar';

    const codeInput = document.createElement('input');
    codeInput.type = 'text';
    codeInput.maxLength = 4;
    codeInput.placeholder = 'CODE';
    codeInput.className = 'room-input';
    codeInput.id = 'input-room-code';
    codeInput.setAttribute('aria-label', 'Room code');

    const joinBtn = document.createElement('button');
    joinBtn.type = 'button';
    joinBtn.className = 'btn-ghost';
    joinBtn.id = 'btn-join-coop';
    joinBtn.textContent = 'Join Room';
    wireMenuSound(joinBtn);
    joinBtn.addEventListener('click', () => void engine.joinLobby(codeInput.value));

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

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn-ghost';
    backBtn.textContent = 'Back (Esc)';
    wireMenuSound(backBtn, true);
    backBtn.addEventListener('click', () => engine.returnToTitle());

    panel.appendChild(kicker);
    panel.appendChild(title);
    panel.appendChild(sub);
    panel.appendChild(heroPill);
    panel.appendChild(box);
    panel.appendChild(backBtn);
    uiLayer.appendChild(panel);
    return;
  }

  if (mode === 'records') {
    const panel = document.createElement('div');
    panel.className = 'overlay';

    const kicker = document.createElement('div');
    kicker.className = 'kicker';
    kicker.textContent = 'Vault Archives';

    const title = document.createElement('h2');
    title.className = 'section-title';
    title.textContent = 'Codex & Records';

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

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn-ghost';
    backBtn.textContent = 'Back (Esc)';
    wireMenuSound(backBtn, true);
    backBtn.addEventListener('click', () => engine.returnToTitle());

    panel.appendChild(kicker);
    panel.appendChild(title);
    panel.appendChild(stats);
    panel.appendChild(grid);
    panel.appendChild(backBtn);
    uiLayer.appendChild(panel);
    return;
  }

  if (mode === 'lobby') {
    const panel = document.createElement('div');
    panel.className = 'overlay';

    const kicker = document.createElement('div');
    kicker.className = 'kicker';
    kicker.textContent = 'Online Co-op Lobby';

    const title = document.createElement('h2');
    title.className = 'section-title';
    title.textContent = 'Gather Your Party';

    const codeBox = document.createElement('div');
    codeBox.className = 'lobby-code-box';
    const codeSpan = document.createElement('span');
    codeSpan.className = 'lobby-code';
    codeSpan.id = 'lobby-room-code';
    codeSpan.textContent = engine.roomCode;

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn-ghost';
    copyBtn.textContent = 'Copy';
    copyBtn.addEventListener('click', () => {
      sound.uiConfirm();
      void navigator.clipboard?.writeText(engine.roomCode);
      copyBtn.textContent = 'Copied!';
      window.setTimeout(() => {
        copyBtn.textContent = 'Copy';
      }, 1200);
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
      left.appendChild(createPixelIcon(sprites.heroPortraits[m.weaponId], 'portrait-mini'));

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

    panel.appendChild(kicker);
    panel.appendChild(title);
    panel.appendChild(codeBox);
    panel.appendChild(roster);
    panel.appendChild(buildCompactHeroSwitcher());

    const actions = document.createElement('div');
    actions.className = 'action-row';

    if (engine.role === 'host') {
      const startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.className = 'btn-primary';
      startBtn.id = 'btn-start-coop';
      startBtn.textContent = `Start Co-op (${engine.lobbyMembers.length}/4)`;
      wireMenuSound(startBtn);
      startBtn.addEventListener('click', () => engine.startLobbyRun());
      actions.appendChild(startBtn);
    } else {
      const wait = document.createElement('span');
      wait.className = 'waiting-text';
      wait.textContent = 'Waiting for host to start...';
      actions.appendChild(wait);
    }

    const leaveBtn = document.createElement('button');
    leaveBtn.type = 'button';
    leaveBtn.className = 'btn-ghost';
    leaveBtn.textContent = 'Leave Lobby';
    wireMenuSound(leaveBtn, true);
    leaveBtn.addEventListener('click', () => engine.returnToTitle());
    actions.appendChild(leaveBtn);

    panel.appendChild(actions);
    uiLayer.appendChild(panel);
    return;
  }

  if (mode === 'draft') {
    const panel = document.createElement('div');
    panel.className = 'overlay';

    const local = engine.player;
    const readyCount = engine.players.filter((pl) => pl.draftReady).length;

    if (local.draftReady && engine.players.length > 1) {
      const heading = document.createElement('h2');
      heading.className = 'section-title';
      heading.textContent = 'Relic Forged';

      const sub = document.createElement('p');
      sub.className = 'section-sub';
      sub.textContent = `Waiting for allies (${readyCount}/${engine.players.length} ready)...`;

      panel.appendChild(heading);
      panel.appendChild(sub);
      uiLayer.appendChild(panel);
      return;
    }

    const heading = document.createElement('h2');
    heading.className = 'section-title';
    heading.textContent = engine.bannerText || 'Choose a Relic';

    const sub = document.createElement('p');
    sub.className = 'section-sub';
    sub.textContent =
      engine.players.length > 1
        ? `Pick your personal relic (1, 2, 3) · ${readyCount}/${engine.players.length} ready`
        : 'Click a relic or press 1, 2, or 3';

    const list = document.createElement('div');
    list.className = 'draft-list';

    engine.draftChoices.forEach((choice, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `relic-option${choice.cursed ? ' is-cursed' : ''}`;

      const head = document.createElement('div');
      head.className = 'relic-head';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'relic-icon-wrap';
      iconWrap.appendChild(createPixelIcon(sprites.relicIcons[choice.icon]));

      const tag = document.createElement('span');
      tag.className = `relic-tag${choice.cursed ? ' relic-tag--cursed' : ''}`;
      tag.textContent = choice.tag;
      iconWrap.appendChild(tag);

      const key = document.createElement('span');
      key.className = 'relic-key';
      key.textContent = String(idx + 1);

      head.appendChild(iconWrap);
      head.appendChild(key);

      const name = document.createElement('div');
      name.className = 'relic-name';
      const stacks = local.relics[choice.id] ?? 0;
      name.textContent = stacks > 0 ? `${choice.name} +${stacks + 1}` : choice.name;

      const desc = document.createElement('div');
      desc.className = 'relic-desc';
      desc.textContent = choice.desc;

      btn.appendChild(head);
      btn.appendChild(name);
      btn.appendChild(desc);

      wireMenuSound(btn);
      btn.addEventListener('click', () => engine.pickUpgrade(idx));
      list.appendChild(btn);
    });

    const footer = document.createElement('div');
    footer.className = 'draft-footer';
    const rerollBtn = document.createElement('button');
    rerollBtn.type = 'button';
    rerollBtn.className = 'btn-ghost';
    const hasFree = local.rerolls > 0;
    const canAfford = hasFree || local.gold >= 15;
    rerollBtn.disabled = !canAfford;
    rerollBtn.textContent = hasFree
      ? `Reroll (${local.rerolls} Free) [R]`
      : `Reroll (15G · You have ${local.gold}G) [R]`;
    wireMenuSound(rerollBtn);
    rerollBtn.addEventListener('click', () => engine.rerollDraft());
    footer.appendChild(rerollBtn);

    panel.appendChild(heading);
    panel.appendChild(sub);
    panel.appendChild(list);
    panel.appendChild(footer);
    uiLayer.appendChild(panel);
    return;
  }

  if (mode === 'merchant') {
    const panel = document.createElement('div');
    panel.className = 'overlay';

    const local = engine.player;
    const heading = document.createElement('h2');
    heading.className = 'section-title';
    heading.textContent = 'Ember Merchant';

    const sub = document.createElement('p');
    sub.className = 'section-sub';
    sub.textContent = `Gold: ${local.gold}G · HP: ${local.hp}/${local.maxHp}`;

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
      wireMenuSound(btn);
      btn.addEventListener('click', () => engine.buyMerchantItem(idx));
      list.appendChild(btn);
    });

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn-primary';
    backBtn.textContent = 'Leave Shop';
    wireMenuSound(backBtn, true);
    backBtn.addEventListener('click', () => engine.togglePause());

    panel.appendChild(heading);
    panel.appendChild(sub);
    panel.appendChild(list);
    panel.appendChild(backBtn);
    uiLayer.appendChild(panel);
    return;
  }

  if (mode === 'shrine') {
    const panel = document.createElement('div');
    panel.className = 'overlay';

    const local = engine.player;
    const heading = document.createElement('h2');
    heading.className = 'section-title';
    heading.textContent = 'Ancient Shrine';

    const sub = document.createElement('p');
    sub.className = 'section-sub';
    sub.textContent = `Choose one blessing · HP: ${local.hp}/${local.maxHp} · Gold: ${local.gold}G`;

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
      wireMenuSound(btn);
      btn.addEventListener('click', () => engine.chooseShrineOption(idx));
      list.appendChild(btn);
    });

    const footer = document.createElement('div');
    footer.className = 'draft-footer';
    const leaveBtn = document.createElement('button');
    leaveBtn.type = 'button';
    leaveBtn.className = 'btn-ghost';
    leaveBtn.textContent = 'Leave (Esc)';
    wireMenuSound(leaveBtn, true);
    leaveBtn.addEventListener('click', () => engine.togglePause());
    footer.appendChild(leaveBtn);

    panel.appendChild(heading);
    panel.appendChild(sub);
    panel.appendChild(list);
    panel.appendChild(footer);
    uiLayer.appendChild(panel);
    return;
  }

  if (mode === 'paused') {
    const panel = document.createElement('div');
    panel.className = 'overlay';

    const local = engine.player;
    const h = WEAPONS[local.weaponId];
    const title = document.createElement('h2');
    title.className = 'section-title';
    title.textContent = 'Paused';

    const sub = document.createElement('p');
    sub.className = 'section-sub';
    sub.textContent = `${h.heroName} (${h.name}) · Floor ${engine.room.floor} (${engine.room.biomeName}) · Chamber ${engine.room.roomIndex + 1}/4`;

    panel.appendChild(title);
    panel.appendChild(sub);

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

    const row = document.createElement('div');
    row.className = 'action-row';

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'btn-primary';
    resumeBtn.textContent = 'Resume';
    wireMenuSound(resumeBtn);
    resumeBtn.addEventListener('click', () => engine.togglePause());

    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = 'btn-ghost';
    muteBtn.textContent = sound.isMuted() ? 'Audio: Off (M)' : 'Audio: On (M)';
    wireMenuSound(muteBtn);
    muteBtn.addEventListener('click', () => {
      sound.toggleMute();
      renderOverlay('paused');
    });

    const musicBtn = document.createElement('button');
    musicBtn.type = 'button';
    musicBtn.className = 'btn-ghost';
    musicBtn.textContent = sound.isMusicMuted() ? 'Music: Off (N)' : 'Music: On (N)';
    wireMenuSound(musicBtn);
    musicBtn.addEventListener('click', () => {
      sound.toggleMusicMute();
      renderOverlay('paused');
    });

    row.appendChild(resumeBtn);
    row.appendChild(muteBtn);
    row.appendChild(musicBtn);

    if (engine.role !== 'guest') {
      const restartBtn = document.createElement('button');
      restartBtn.type = 'button';
      restartBtn.className = 'btn-ghost';
      restartBtn.textContent = 'Restart';
      wireMenuSound(restartBtn);
      restartBtn.addEventListener('click', () => engine.startNewRun());
      row.appendChild(restartBtn);
    }

    const leaveBtn = document.createElement('button');
    leaveBtn.type = 'button';
    leaveBtn.className = 'btn-ghost';
    leaveBtn.textContent = 'Title Screen';
    wireMenuSound(leaveBtn, true);
    leaveBtn.addEventListener('click', () => engine.returnToTitle());
    row.appendChild(leaveBtn);

    panel.appendChild(row);
    uiLayer.appendChild(panel);
    return;
  }

  if (mode === 'victory') {
    const panel = document.createElement('div');
    panel.className = 'overlay';
    const local = engine.player;
    const h = WEAPONS[local.weaponId];
    const totalKills = engine.players.reduce((s, pl) => s + pl.kills, 0);
    const totalScore = engine.players.reduce((s, pl) => s + pl.score, 0);

    panel.innerHTML = `
      <div class="kicker">Pyre Sanctum Conquered</div>
      <h2 class="section-title">Crypt Cleared!</h2>
      <p class="section-sub">${h.heroName} (${h.name}) · Heat Ascension ${local.ascensionLevel}</p>
      <div class="stats-row">
        <div class="stat-item"><span class="stat-label">Time</span><span class="stat-value">${formatTime(local.runTime)}</span></div>
        <div class="stat-item"><span class="stat-label">Score</span><span class="stat-value">${totalScore}</span></div>
        <div class="stat-item"><span class="stat-label">Slain</span><span class="stat-value">${totalKills}</span></div>
        <div class="stat-item"><span class="stat-label">Level</span><span class="stat-value">${local.level}</span></div>
      </div>
      <div class="action-row">
        ${engine.role !== 'guest' ? '<button type="button" class="btn-primary" id="btn-endless">Continue Endless (Floor 4+)</button>' : '<span class="waiting-text">Waiting for host...</span>'}
        <button type="button" class="btn-ghost" id="btn-title">Title Screen</button>
      </div>
    `;
    uiLayer.appendChild(panel);
    panel.querySelector('#btn-endless')?.addEventListener('click', () => engine.continueEndless());
    panel.querySelector('#btn-title')?.addEventListener('click', () => engine.returnToTitle());
    return;
  }

  if (mode === 'gameover') {
    const panel = document.createElement('div');
    panel.className = 'overlay';
    const local = engine.player;
    const h = WEAPONS[local.weaponId];
    const totalKills = engine.players.reduce((s, pl) => s + pl.kills, 0);
    const totalScore = engine.players.reduce((s, pl) => s + pl.score, 0);

    panel.innerHTML = `
      <div class="kicker">Slain in ${engine.room.biomeName}</div>
      <h2 class="section-title">Run Ended</h2>
      <p class="section-sub">${h.heroName} (${h.name}) · ${formatTime(local.runTime)}</p>
      <div class="stats-row">
        <div class="stat-item"><span class="stat-label">Floor</span><span class="stat-value">${engine.room.floor}-${engine.room.roomIndex + 1}</span></div>
        <div class="stat-item"><span class="stat-label">Score</span><span class="stat-value">${totalScore}</span></div>
        <div class="stat-item"><span class="stat-label">Slain</span><span class="stat-value">${totalKills}</span></div>
        <div class="stat-item"><span class="stat-label">Best</span><span class="stat-value">${engine.records.bestScore}</span></div>
      </div>
      <div class="action-row">
        <button type="button" class="btn-primary" id="btn-retry">Descend Again</button>
        <button type="button" class="btn-ghost" id="btn-title">Title Screen</button>
      </div>
    `;
    uiLayer.appendChild(panel);
    panel.querySelector('#btn-retry')?.addEventListener('click', () => engine.startNewRun());
    panel.querySelector('#btn-title')?.addEventListener('click', () => engine.returnToTitle());
  }
}

function handleMenuNavigation(code: string): boolean {
  const isMenuScreen =
    engine.mode === 'title' ||
    engine.mode === 'heroes' ||
    engine.mode === 'coop' ||
    engine.mode === 'records';
  if (!isMenuScreen) return false;

  if (code === 'Escape' && engine.mode !== 'title') {
    sound.uiBack();
    engine.returnToTitle();
    return true;
  }

  if (code === 'ArrowDown' || code === 'ArrowUp' || code === 'KeyS' || code === 'KeyW') {
    const buttons = Array.from(
      uiLayer.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
    );
    if (buttons.length === 0) return false;
    const activeIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const dir = code === 'ArrowDown' || code === 'KeyS' ? 1 : -1;
    const nextIdx =
      activeIdx === -1 ? 0 : (activeIdx + dir + buttons.length) % buttons.length;
    buttons[nextIdx].focus();
    sound.uiHover();
    return true;
  }

  return false;
}

function setMoveKey(code: string, pressed: boolean): boolean {
  switch (code) {
    case 'KeyW':
    case 'ArrowUp':
      engine.input.up = pressed;
      return true;
    case 'KeyS':
    case 'ArrowDown':
      engine.input.down = pressed;
      return true;
    case 'KeyA':
    case 'ArrowLeft':
      engine.input.left = pressed;
      return true;
    case 'KeyD':
    case 'ArrowRight':
      engine.input.right = pressed;
      return true;
    default:
      return false;
  }
}

window.addEventListener('keydown', (e) => {
  const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
    if (e.code === 'Escape') {
      sound.uiBack();
      engine.returnToTitle();
    }
    return;
  }

  if (handleMenuNavigation(e.code)) {
    e.preventDefault();
    return;
  }

  if (setMoveKey(e.code, true)) {
    e.preventDefault();
    return;
  }

  if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
    e.preventDefault();
    if (engine.mode === 'playing' && !e.repeat) {
      engine.input.dashPressed = true;
    }
    return;
  }

  if (e.code === 'KeyE' && !e.repeat) {
    if (engine.mode === 'playing') {
      engine.input.interactPressed = true;
    }
    return;
  }

  if (e.code === 'KeyQ' && !e.repeat) {
    if (engine.mode === 'playing') {
      engine.input.flarePressed = true;
    }
    return;
  }

  if (e.code === 'Enter') {
    if (engine.mode === 'gameover') {
      engine.startNewRun();
    }
    return;
  }

  if (e.code === 'KeyR' && !e.repeat) {
    if (engine.mode === 'gameover') {
      engine.startNewRun();
    } else if (engine.mode === 'draft') {
      engine.rerollDraft();
    }
    return;
  }

  if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
    engine.togglePause();
    return;
  }

  if (e.code === 'KeyM' && !e.repeat) {
    sound.toggleMute();
    if (engine.mode === 'paused') renderOverlay('paused');
    return;
  }

  if (e.code === 'KeyN' && !e.repeat) {
    sound.toggleMusicMute();
    if (engine.mode === 'paused') renderOverlay('paused');
    return;
  }

  if (engine.mode === 'draft' && !e.repeat) {
    if (e.code === 'Digit1') engine.pickUpgrade(0);
    else if (e.code === 'Digit2') engine.pickUpgrade(1);
    else if (e.code === 'Digit3') engine.pickUpgrade(2);
  }
});

window.addEventListener('keyup', (e) => {
  setMoveKey(e.code, false);
});

canvas.addEventListener('mousemove', updateMouseCoords);
canvas.addEventListener('mousedown', (e) => {
  sound.unlock();
  updateMouseCoords(e);
  if (e.button === 0) {
    engine.input.firing = true;
  } else if (e.button === 2 && engine.mode === 'playing') {
    engine.input.flarePressed = true;
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) {
    engine.input.firing = false;
  }
});
stage.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('blur', () => {
  engine.input.up = false;
  engine.input.down = false;
  engine.input.left = false;
  engine.input.right = false;
  engine.input.firing = false;
  engine.pauseIfPlaying();
});

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
renderOverlay(engine.mode);

let lastTime = performance.now();
function loop(now: number): void {
  const dt = Math.max(0, (now - lastTime) / 1000);
  lastTime = now;
  engine.update(dt);
  renderer.render(ctx, engine);
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
