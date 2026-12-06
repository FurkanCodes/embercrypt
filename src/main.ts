import '@fontsource/crimson-pro/400.css';
import '@fontsource/crimson-pro/600.css';
import '@fontsource/crimson-pro/700.css';
import './ui/tokens.css';
import './ui/components.css';
import './style.css';
import { assetUrl } from './game/assetUrl';
import { SoundEngine } from './game/audio';
import { GameEngine } from './game/engine';
import { NetClient } from './game/net';
import { perf } from './game/perf';
import { GameRenderer } from './game/renderer';
import { CANVAS_H, CANVAS_W, WORLD_H, WORLD_W } from './game/rooms';
import { getSettings } from './game/settings';
import { getSprites } from './game/sprites';
import { ScreenMode } from './game/types';
import {
  renderCoopScreen,
  renderHeroesScreen,
  renderLobbyScreen,
  renderRecordsScreen,
  renderTitleScreen,
} from './ui/screens/menuScreens';
import {
  renderDraftScreen,
  renderGameOverScreen,
  renderMerchantScreen,
  renderPausedScreen,
  renderShrineScreen,
  renderVictoryScreen,
} from './ui/screens/runScreens';
import { ScreenContext } from './ui/screens/screenHelpers';
import { renderSettingsScreen } from './ui/screens/settingsScreen';

const stage = document.getElementById('stage') as HTMLElement;
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiLayer = document.getElementById('ui-layer') as HTMLDivElement;

const sound = new SoundEngine();
const renderer = new GameRenderer();
const sprites = getSprites();
const net = new NetClient();

document.documentElement.style.setProperty('--title-bg-image', `url("${assetUrl('assets/art/title-bg.png')}")`);
if ('FontFace' in window) {
  const displayFont = new FontFace(
    'EmbercryptDisplay',
    `url("${assetUrl('assets/fonts/EmbercryptDisplay.otf')}") format("opentype")`,
    { weight: '400 900', style: 'normal', display: 'swap' }
  );
  displayFont
    .load()
    .then((loaded) => document.fonts.add(loaded))
    .catch(() => {});
}

let activeCleanups: Array<() => void> = [];
/**
 * Screen the settings page was opened over, or null when closed. Settings is a
 * UI layer, not an engine mode, so opening it never disturbs a paused run.
 */
let settingsOver: ScreenMode | null = null;

const engine = new GameEngine(sound, (mode) => {
  renderOverlay(mode);
});
engine.attachNet(net);

const screenCtx: ScreenContext = {
  engine,
  sprites,
  sound,
  rerender: (mode) => renderOverlay(mode),
  openSettings: () => openSettings(),
  onCleanup: (fn) => activeCleanups.push(fn),
};

const SCREEN_RENDERERS: Record<Exclude<ScreenMode, 'playing'>, (ctx: ScreenContext) => HTMLElement> = {
  title: renderTitleScreen,
  heroes: renderHeroesScreen,
  coop: renderCoopScreen,
  records: renderRecordsScreen,
  lobby: renderLobbyScreen,
  draft: renderDraftScreen,
  merchant: renderMerchantScreen,
  shrine: renderShrineScreen,
  paused: renderPausedScreen,
  victory: renderVictoryScreen,
  gameover: renderGameOverScreen,
};

function computeCanvasSize(): { w: number; h: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rawScale = Math.min(vw / CANVAS_W, vh / CANVAS_H);
  const intScale = Math.floor(rawScale);
  const scale = intScale >= 2 && (CANVAS_W * intScale) / vw >= 0.72 ? intScale : rawScale;
  return {
    w: Math.max(CANVAS_W, Math.floor(CANVAS_W * scale)),
    h: Math.max(CANVAS_H, Math.floor(CANVAS_H * scale)),
  };
}

function resizeCanvas(): void {
  const { w, h } = computeCanvasSize();
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  renderer.resize(w, h);
}

function updateMouseCoords(e: MouseEvent): void {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const nx = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
  const ny = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
  engine.input.mouseScreenX = Math.max(0, Math.min(CANVAS_W, nx));
  engine.input.mouseScreenY = Math.max(0, Math.min(CANVAS_H, ny));
  const world = renderer.screenToWorld(engine.input.mouseScreenX, engine.input.mouseScreenY);
  engine.input.mouseX = Math.max(0, Math.min(WORLD_W, world.x));
  engine.input.mouseY = Math.max(0, Math.min(WORLD_H, world.y));
}

function clearOverlay(): void {
  for (const cleanup of activeCleanups) cleanup();
  activeCleanups = [];
  uiLayer.innerHTML = '';
}

function openSettings(): void {
  settingsOver = engine.mode;
  let boost = getSettings().performanceBoost;
  clearOverlay();
  uiLayer.appendChild(
    renderSettingsScreen(screenCtx, {
      onChange: () => {
        renderer.applySettings();
        // Only the boost changes resolution; don't reallocate buffers on every FOV step.
        if (boost !== getSettings().performanceBoost) {
          boost = !boost;
          resizeCanvas();
        }
      },
      onClose: closeSettings,
    })
  );
}

function closeSettings(): void {
  settingsOver = null;
  renderOverlay(engine.mode);
  // Queued after the title screen's own autofocus.
  queueMicrotask(() => document.getElementById('btn-settings')?.focus());
}

function renderOverlay(mode: ScreenMode): void {
  // Same-screen refreshes (co-op sync) must not close settings; a real mode change does.
  if (settingsOver === mode) return;
  settingsOver = null;
  clearOverlay();

  if (mode === 'playing') return;
  uiLayer.appendChild(SCREEN_RENDERERS[mode](screenCtx));
}

function moveMenuFocus(dir: 1 | -1, selector = 'button:not(:disabled)'): boolean {
  const controls = Array.from(uiLayer.querySelectorAll<HTMLElement>(selector));
  if (controls.length === 0) return false;
  const activeIdx = controls.indexOf(document.activeElement as HTMLElement);
  const nextIdx = activeIdx === -1 ? 0 : (activeIdx + dir + controls.length) % controls.length;
  controls[nextIdx].focus();
  sound.uiHover();
  return true;
}

/** Left/Right, Space, Enter and Tab keep their native behaviour on the settings controls. */
function handleSettingsKey(e: KeyboardEvent): void {
  if (e.code === 'Escape') {
    e.preventDefault();
    if (e.repeat) return;
    sound.uiBack();
    closeSettings();
  } else if (e.code === 'ArrowDown' || e.code === 'KeyS' || e.code === 'ArrowUp' || e.code === 'KeyW') {
    e.preventDefault();
    moveMenuFocus(e.code === 'ArrowDown' || e.code === 'KeyS' ? 1 : -1, 'button, input');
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
    return moveMenuFocus(code === 'ArrowDown' || code === 'KeyS' ? 1 : -1);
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
  if (e.code === 'F3' && !e.repeat) {
    e.preventDefault();
    perf.toggle();
    return;
  }
  if (settingsOver !== null) {
    handleSettingsKey(e);
    return;
  }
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
      engine.input.skillPressed = true;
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
    engine.input.skillPressed = true;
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

async function boot(): Promise<void> {
  const { w, h } = computeCanvasSize();
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  await renderer.init(canvas, w, h);
  engine.screenToWorld = (sx, sy) => renderer.screenToWorld(sx, sy);
  sound.prewarm();
  await document.fonts.ready.catch(() => {});
  resizeCanvas();
  renderOverlay(engine.mode);

  perf.info = () => renderer.describePerf(engine);
  const MAX_FRAME_DT = 0.05;
  let lastTime = performance.now();
  function loop(now: number): void {
    // Cap the step so a backgrounded tab doesn't resume with a multi-second dt.
    const dt = Math.min(MAX_FRAME_DT, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    perf.frame(now);
    perf.begin('update');
    engine.update(dt);
    perf.end('update');
    renderer.render(engine);
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
}

void boot();
