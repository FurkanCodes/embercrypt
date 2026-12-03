import './style.css';
import { SoundEngine } from './game/audio';
import { GameEngine } from './game/engine';
import { GameRenderer } from './game/renderer';
import { CANVAS_H, CANVAS_W } from './game/rooms';
import { getSprites } from './game/sprites';
import { ScreenMode } from './game/types';
import { getUpgradeById } from './game/upgrades';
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

const engine = new GameEngine(sound, (mode) => {
  renderOverlay(mode);
});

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
  engine.input.mouseX = Math.max(0, Math.min(CANVAS_W, nx));
  engine.input.mouseY = Math.max(0, Math.min(CANVAS_H, ny));
}

function createPixelIcon(iconCanvas: HTMLCanvasElement | undefined): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.className = 'relic-canvas';
  c.width = 10;
  c.height = 10;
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

function renderOverlay(mode: ScreenMode): void {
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

    const title = document.createElement('h1');
    title.className = 'brand-title';
    title.textContent = 'EMBERCRYPT';

    const sub = document.createElement('p');
    sub.className = 'brand-sub';
    sub.textContent =
      'Kindle dark vaults, surf Overdrive Heat, and vent Flare Novas through three cursed floors.';

    const weaponGrid = document.createElement('div');
    weaponGrid.className = 'weapon-grid';

    WEAPON_LIST.forEach((w) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `weapon-option${engine.selectedWeapon === w.id ? ' is-selected' : ''}`;

      const top = document.createElement('div');
      top.className = 'weapon-top';

      const nameWrap = document.createElement('div');
      nameWrap.className = 'weapon-name-wrap';
      nameWrap.appendChild(createPixelIcon(sprites.weaponIcons[w.id]));

      const nameEl = document.createElement('span');
      nameEl.className = 'weapon-name';
      nameEl.textContent = w.name;
      nameWrap.appendChild(nameEl);

      const wins = engine.records.winsByWeapon[w.id] ?? 0;
      const winEl = document.createElement('span');
      winEl.className = 'weapon-wins';
      winEl.textContent = wins > 0 ? `★ ${wins}` : '';

      top.appendChild(nameWrap);
      top.appendChild(winEl);

      const tag = document.createElement('div');
      tag.className = 'weapon-tag';
      tag.textContent = w.tagline;

      const desc = document.createElement('div');
      desc.className = 'weapon-desc';
      desc.textContent = w.desc;

      btn.appendChild(top);
      btn.appendChild(tag);
      btn.appendChild(desc);

      btn.addEventListener('click', () => engine.setSelectedWeapon(w.id));
      weaponGrid.appendChild(btn);
    });

    panel.appendChild(kicker);
    panel.appendChild(title);
    panel.appendChild(sub);
    panel.appendChild(weaponGrid);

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
        ab.addEventListener('click', () => engine.setAscensionLevel(lvl));
        ascRow.appendChild(ab);
      }
      panel.appendChild(ascRow);
    }

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn-primary';
    playBtn.id = 'btn-play';
    playBtn.textContent = 'Enter Crypt';
    playBtn.addEventListener('click', () => engine.startNewRun());
    panel.appendChild(playBtn);

    if (engine.records.bestScore > 0) {
      const best = document.createElement('div');
      best.className = 'best-line';
      const fastest =
        engine.records.fastestClearSec !== null
          ? ` · Fastest Clear ${formatTime(engine.records.fastestClearSec)}`
          : '';
      best.textContent = `Best: Floor ${engine.records.bestFloor} · ${engine.records.bestScore} PTS${fastest}`;
      panel.appendChild(best);
    }

    const controls = document.createElement('div');
    controls.className = 'controls-line';
    controls.innerHTML = `
      <span><kbd>WASD</kbd>Move</span>
      <span><kbd>LMB</kbd>Cast</span>
      <span><kbd>RMB / E</kbd>Flare Nova</span>
      <span><kbd>Space</kbd>Dash</span>
      <span><kbd>P</kbd>Pause</span>
      <span><kbd>M / N</kbd>Audio / Music</span>
    `;
    panel.appendChild(controls);

    uiLayer.appendChild(panel);
    return;
  }

  if (mode === 'draft') {
    const panel = document.createElement('div');
    panel.className = 'overlay';

    const heading = document.createElement('h2');
    heading.className = 'section-title';
    heading.textContent = engine.bannerText || 'Choose a Relic';

    const sub = document.createElement('p');
    sub.className = 'section-sub';
    sub.textContent = 'Click a relic or press 1, 2, or 3';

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
      const stacks = engine.player.relics[choice.id] ?? 0;
      name.textContent = stacks > 0 ? `${choice.name} +${stacks + 1}` : choice.name;

      const desc = document.createElement('div');
      desc.className = 'relic-desc';
      desc.textContent = choice.desc;

      btn.appendChild(head);
      btn.appendChild(name);
      btn.appendChild(desc);

      btn.addEventListener('click', () => engine.pickUpgrade(idx));
      list.appendChild(btn);
    });

    const footer = document.createElement('div');
    footer.className = 'draft-footer';
    const rerollBtn = document.createElement('button');
    rerollBtn.type = 'button';
    rerollBtn.className = 'btn-ghost';
    const hasFree = engine.player.rerolls > 0;
    const canAfford = hasFree || engine.player.gold >= 15;
    rerollBtn.disabled = !canAfford;
    rerollBtn.textContent = hasFree
      ? `Reroll (${engine.player.rerolls} Free) [R]`
      : `Reroll (15G · You have ${engine.player.gold}G) [R]`;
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

    const heading = document.createElement('h2');
    heading.className = 'section-title';
    heading.textContent = 'Ember Merchant';

    const sub = document.createElement('p');
    sub.className = 'section-sub';
    sub.textContent = `Gold: ${engine.player.gold}G · HP: ${engine.player.hp}/${engine.player.maxHp}`;

    const list = document.createElement('div');
    list.className = 'shop-list';

    engine.room.merchantItems.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'relic-option';
      btn.disabled = item.sold || engine.player.gold < item.cost;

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
      btn.addEventListener('click', () => engine.buyMerchantItem(idx));
      list.appendChild(btn);
    });

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn-primary';
    backBtn.textContent = 'Leave Shop';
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

    const heading = document.createElement('h2');
    heading.className = 'section-title';
    heading.textContent = 'Ancient Shrine';

    const sub = document.createElement('p');
    sub.className = 'section-sub';
    sub.textContent = `Choose one blessing · HP: ${engine.player.hp}/${engine.player.maxHp} · Gold: ${engine.player.gold}G`;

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
      btn.addEventListener('click', () => engine.chooseShrineOption(idx));
      list.appendChild(btn);
    });

    const footer = document.createElement('div');
    footer.className = 'draft-footer';
    const leaveBtn = document.createElement('button');
    leaveBtn.type = 'button';
    leaveBtn.className = 'btn-ghost';
    leaveBtn.textContent = 'Leave (Esc)';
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

    const title = document.createElement('h2');
    title.className = 'section-title';
    title.textContent = 'Paused';

    const wName = WEAPONS[engine.player.weaponId].name;
    const sub = document.createElement('p');
    sub.className = 'section-sub';
    sub.textContent = `${wName} · Floor ${engine.room.floor} (${engine.room.biomeName}) · Chamber ${engine.room.roomIndex + 1}/4`;

    panel.appendChild(title);
    panel.appendChild(sub);

    if (engine.player.relicOrder.length > 0) {
      const strip = document.createElement('div');
      strip.className = 'pause-relics';
      engine.player.relicOrder.forEach((id) => {
        const def = getUpgradeById(id);
        if (!def) return;
        const chip = document.createElement('span');
        chip.className = 'pause-relic-chip';
        chip.appendChild(createPixelIcon(sprites.relicIcons[def.icon]));
        const count = engine.player.relics[id] ?? 1;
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
    resumeBtn.addEventListener('click', () => engine.togglePause());

    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = 'btn-ghost';
    muteBtn.textContent = sound.isMuted() ? 'Audio: Off (M)' : 'Audio: On (M)';
    muteBtn.addEventListener('click', () => {
      sound.toggleMute();
      renderOverlay('paused');
    });

    const musicBtn = document.createElement('button');
    musicBtn.type = 'button';
    musicBtn.className = 'btn-ghost';
    musicBtn.textContent = sound.isMusicMuted() ? 'Music: Off (N)' : 'Music: On (N)';
    musicBtn.addEventListener('click', () => {
      sound.toggleMusicMute();
      renderOverlay('paused');
    });

    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = 'btn-ghost';
    restartBtn.textContent = 'Restart';
    restartBtn.addEventListener('click', () => engine.startNewRun());

    row.appendChild(resumeBtn);
    row.appendChild(muteBtn);
    row.appendChild(musicBtn);
    row.appendChild(restartBtn);
    panel.appendChild(row);
    uiLayer.appendChild(panel);
    return;
  }

  if (mode === 'victory') {
    const panel = document.createElement('div');
    panel.className = 'overlay';
    const wName = WEAPONS[engine.player.weaponId].name;
    panel.innerHTML = `
      <div class="kicker">Pyre Sanctum Conquered</div>
      <h2 class="section-title">Crypt Cleared!</h2>
      <p class="section-sub">${wName} · Heat Ascension ${engine.player.ascensionLevel} · Heat +${engine.records.unlockedAscension} Unlocked</p>
      <div class="stats-row">
        <div class="stat-item">
          <span class="stat-label">Time</span>
          <span class="stat-value">${formatTime(engine.player.runTime)}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">Score</span>
          <span class="stat-value">${engine.player.score}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">Slain</span>
          <span class="stat-value">${engine.player.kills}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">Level</span>
          <span class="stat-value">${engine.player.level}</span>
        </div>
      </div>
      <div class="action-row">
        <button type="button" class="btn-primary" id="btn-endless">Continue Endless (Floor 4+)</button>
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
    const wName = WEAPONS[engine.player.weaponId].name;
    panel.innerHTML = `
      <div class="kicker">Slain in ${engine.room.biomeName}</div>
      <h2 class="section-title">Run Ended</h2>
      <p class="section-sub">${wName} · ${formatTime(engine.player.runTime)}</p>
      <div class="stats-row">
        <div class="stat-item">
          <span class="stat-label">Floor</span>
          <span class="stat-value">${engine.room.floor}-${engine.room.roomIndex + 1}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">Score</span>
          <span class="stat-value">${engine.player.score}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">Slain</span>
          <span class="stat-value">${engine.player.kills}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">Best</span>
          <span class="stat-value">${engine.records.bestScore}</span>
        </div>
      </div>
      <div class="action-row">
        <button type="button" class="btn-primary" id="btn-retry">Descend Again</button>
        <button type="button" class="btn-ghost" id="btn-title">Change Weapon</button>
      </div>
    `;
    uiLayer.appendChild(panel);
    panel.querySelector('#btn-retry')?.addEventListener('click', () => engine.startNewRun());
    panel.querySelector('#btn-title')?.addEventListener('click', () => engine.returnToTitle());
  }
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
  if (setMoveKey(e.code, true)) {
    e.preventDefault();
    return;
  }

  if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
    e.preventDefault();
    if (engine.mode === 'playing' && !e.repeat) {
      engine.input.dashPressed = true;
    } else if (engine.mode === 'title' && e.code === 'Space') {
      engine.startNewRun();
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
    if (engine.mode === 'title' || engine.mode === 'gameover') {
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
