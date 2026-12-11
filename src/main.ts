import './ui/tokens.css';
import './ui/components.css';
import './style.css';
import { assetUrl } from './game/assetUrl';
import { initPixelChrome } from './ui/pixelChrome';
import { TitleDiorama } from './ui/titleDiorama';
import { readAreaSeed } from './game/areas';
import { SoundEngine } from './game/audio';
import { GameEngine } from './game/engine';
import { NetClient } from './game/net';
import { setTestRoom } from './game/craftedRooms';
import { perf } from './game/perf';
import { readPlaytest } from './game/playtest';
import { GameRenderer } from './game/renderer';
import { CANVAS_H, CANVAS_W } from './game/rooms';
import { FrameLimiter } from './game/frameLimiter';
import { HubStationKind, isHubStation, PRACTICE_SPOT } from './game/hub';
import { getSettings } from './game/settings';
import { getSprites } from './game/sprites';
import { createRelicDock } from './ui/relicDock';
import { ScreenMode } from './game/types';
import {
  renderCoopScreen,
  renderHeroesScreen,
  renderLobbyScreen,
  renderMissionsScreen,
  renderRecordsScreen,
  renderTitleScreen,
} from './ui/screens/menuScreens';
import {
  renderCheckpointScreen,
  renderExtractionScreen,
  renderGameOverScreen,
  renderVictoryScreen,
} from './ui/screens/endScreens';
import { renderGearScreen } from './ui/screens/gearScreen';
import { renderAltarScreen } from './ui/screens/altarScreen';
import { renderForgeScreen } from './ui/screens/forgeScreen';
import { renderHubMerchantScreen, renderMerchantScreen } from './ui/screens/merchantScreen';
import { renderPausedScreen } from './ui/screens/pauseScreen';
import { renderShrineScreen } from './ui/screens/shrineScreen';
import { renderMissionGateScreen } from './ui/screens/missionGateScreen';
import { ScreenContext } from './ui/screens/screenHelpers';
import { renderSettingsScreen } from './ui/screens/settingsScreen';
import { renderLsBoostsScreen } from './ui/screens/lsBoostScreen';

const stage = document.getElementById('stage') as HTMLElement;
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiLayer = document.getElementById('ui-layer') as HTMLDivElement;

const sound = new SoundEngine();
const renderer = new GameRenderer();
const sprites = getSprites();
const net = new NetClient();

initPixelChrome();
const diorama = new TitleDiorama(stage);
const PRE_GAME_MODES = new Set<ScreenMode>(['title', 'heroes', 'missions', 'coop', 'lobby', 'records']);

function syncDiorama(mode: ScreenMode): void {
  diorama.setHero(engine.selectedWeapon);
  const show = PRE_GAME_MODES.has(mode);
  const dimmed = mode !== 'title' || settingsOver !== null;
  diorama.setVisible(show, dimmed);
}

if ('FontFace' in window) {
  // [family, file, weight] — Dosis body (600/700), Berylium large titles/boss names; HUD keeps EmbercryptDisplay.
  const fontFiles: Array<[string, string, string]> = [
    ['EmbercryptDisplay', 'EmbercryptDisplay.otf', '400 900'],
    ['EmbercryptPixel', 'EmbercryptPixel.otf', '400 900'],
    ['Dosis', 'Dosis-SemiBold.ttf', '600'],
    ['Dosis', 'Dosis-Bold.ttf', '700'],
    ['Berylium', 'Berylium-Regular.otf', '400'],
    ['Berylium', 'Berylium-Bold.otf', '700'],
  ];
  for (const [family, file, weight] of fontFiles) {
    const format = file.endsWith('.otf') ? 'opentype' : 'truetype';
    new FontFace(family, `url("${assetUrl(`assets/fonts/${file}`)}") format("${format}")`, { weight, style: 'normal', display: 'swap' })
      .load()
      .then((loaded) => document.fonts.add(loaded))
      .catch(() => {});
  }
}
let activeCleanups: Array<() => void> = [];
/**
 * Screen that settings or gear was opened over, or null when closed. Each is a
 * UI layer, not an engine mode, so opening it never disturbs a paused run or a lobby.
 */
let settingsOver: ScreenMode | null = null;
/** The button that opened it, which gets the focus back. */
let layerButton = 'btn-settings';
let activeHubStation: HubStationKind | null = null;

function setHubStation(kind: HubStationKind | null): void {
  activeHubStation = kind;
  engine.practiceAim = kind === 'ember_altar' ? PRACTICE_SPOT : null;
}

const engine = new GameEngine(sound, (mode) => {
  renderOverlay(mode);
});
engine.attachNet(net);
const relicDock = createRelicDock(stage, engine, sprites, sound);
engine.onLobbySync = () => {
  if (activeHubStation === 'mission_gate') renderHubStation('mission_gate');
};

const screenCtx: ScreenContext = {
  engine,
  sprites,
  sound,
  rerender: (mode) => renderOverlay(mode),
  openSettings: () => openSettings(),
  openGear: () => openGear(),
  openLsBoosts: () => openLsBoosts(),
  returnToHubStation: (station) => {
    if (engine.role === 'guest') return;
    engine.chooseMission();
    openHubStation(station);
  },
  onHeroPreview: () => diorama.setHero(engine.selectedWeapon),
  onCleanup: (fn) => activeCleanups.push(fn),
};

const SCREEN_RENDERERS: Record<Exclude<ScreenMode, 'playing'>, (ctx: ScreenContext) => HTMLElement> = {
  title: renderTitleScreen,
  heroes: renderHeroesScreen,
  missions: renderMissionsScreen,
  coop: renderCoopScreen,
  records: renderRecordsScreen,
  lobby: renderLobbyScreen,
  merchant: renderMerchantScreen,
  shrine: renderShrineScreen,
  checkpoint: renderCheckpointScreen,
  extraction: renderExtractionScreen,
  paused: renderPausedScreen,
  victory: renderVictoryScreen,
  gameover: renderGameOverScreen,
};

/** The game always fills the whole window, whatever its shape. */
function computeCanvasSize(): { w: number; h: number } {
  return { w: Math.max(1, stage.clientWidth), h: Math.max(1, stage.clientHeight) };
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
  engine.input.mouseX = Math.max(0, Math.min(engine.room.worldW, world.x));
  engine.input.mouseY = Math.max(0, Math.min(engine.room.worldH, world.y));
}

function clearOverlay(): void {
  for (const cleanup of activeCleanups) cleanup();
  activeCleanups = [];
  uiLayer.innerHTML = '';
}

function openSettings(): void {
  setHubStation(null);
  settingsOver = engine.mode;
  layerButton = 'btn-settings';
  syncDiorama(engine.mode);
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
          // The boost changes the lighting setup, which needs its own set of shaders.
          renderer.warmUp(engine);
        }
      },
      onClose: closeSettings,
    })
  );
}

function openLsBoosts(): void {
  setHubStation(null);
  settingsOver = engine.mode;
  layerButton = 'btn-ls-boosts';
  syncDiorama(engine.mode);
  clearOverlay();
  uiLayer.appendChild(renderLsBoostsScreen(screenCtx, closeSettings));
}

function openGear(): void {
  setHubStation(null);
  settingsOver = engine.mode;
  layerButton = 'btn-gear';
  syncDiorama(engine.mode);
  clearOverlay();
  uiLayer.appendChild(renderGearScreen(screenCtx, closeSettings));
}

function renderHubStation(kind: HubStationKind): void {
  clearOverlay();
  if (kind === 'hub_merchant') uiLayer.appendChild(renderHubMerchantScreen(screenCtx, closeSettings));
  else if (kind === 'blacksmith') uiLayer.appendChild(renderForgeScreen(screenCtx, closeSettings));
  else if (kind === 'chest') uiLayer.appendChild(renderGearScreen(screenCtx, closeSettings));
  else if (kind === 'ember_altar') uiLayer.appendChild(renderAltarScreen(screenCtx, closeSettings));
  else if (kind === 'mission_gate') uiLayer.appendChild(renderMissionGateScreen(screenCtx, closeSettings));
}

function openHubStation(kind: HubStationKind): void {
  heldMoveKeys.clear();
  engine.input.up = false;
  engine.input.down = false;
  engine.input.left = false;
  engine.input.right = false;
  engine.input.firing = false;
  setHubStation(kind);
  settingsOver = engine.mode;
  layerButton = '';
  sound.uiConfirm();
  renderHubStation(kind);
}

function closeSettings(): void {
  setHubStation(null);
  settingsOver = null;
  renderOverlay(engine.mode);
  // Queued after the title screen's own autofocus.
  if (layerButton) queueMicrotask(() => document.getElementById(layerButton)?.focus());
}

function renderOverlay(mode: ScreenMode): void {
  // Same-screen refreshes (co-op sync) must not close settings; a real mode change does.
  if (settingsOver === mode) return;
  setHubStation(null);
  settingsOver = null;
  clearOverlay();
  syncDiorama(mode);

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
    moveMenuFocus(e.code === 'ArrowDown' || e.code === 'KeyS' ? 1 : -1, 'button:not(:disabled), input');
  }
}

function handleMenuNavigation(code: string): boolean {
  const isMenuScreen =
    engine.mode === 'title' ||
    engine.mode === 'heroes' ||
    engine.mode === 'missions' ||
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

function isTypingTarget(el: EventTarget | null): boolean {
  const node = el as HTMLElement | null;
  if (!node) return false;
  const tag = node.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || node.isContentEditable;
}

/** Lets go of everything held. For whenever the browser may have kept a release to itself. */
function releaseInput(): void {
  heldMoveKeys.clear();
  engine.input.up = false;
  engine.input.down = false;
  engine.input.left = false;
  engine.input.right = false;
  engine.input.firing = false;
  engine.input.dashPressed = false;
  engine.input.casts = 0;
  engine.input.interactPressed = false;
}

/** Keys that hand the keyboard to the browser or Windows, so what was held may never be let go. */
const STEALS_KEYS = ['AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'ContextMenu'];
const BROWSER_HIJACK_CODES = new Set([
  'Tab',
  'Slash',
  'Quote',
  'F1',
  'F5',
  'F6',
  'F7',
  'F10',
  'BrowserBack',
  'BrowserForward',
  'BrowserRefresh',
]);
const PLAYING_CTRL_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'KeyF',
  'KeyG',
  'KeyR',
  'KeyP',
  'Space',
  'Equal',
  'Minus',
  'Digit0',
  'ArrowLeft',
  'ArrowRight',
]);

const MOVE_KEYS: Record<string, 'up' | 'down' | 'left' | 'right'> = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
};
/** Movement keys physically down. Directions are worked out from this, so W and Up can share one. */
const heldMoveKeys = new Set<string>();

function syncMoveInput(): void {
  engine.input.up = engine.input.down = engine.input.left = engine.input.right = false;
  for (const code of heldMoveKeys) engine.input[MOVE_KEYS[code]] = true;
}

function setMoveKey(code: string, pressed: boolean): boolean {
  if (!(code in MOVE_KEYS)) return false;
  if (pressed) heldMoveKeys.add(code);
  else heldMoveKeys.delete(code);
  syncMoveInput();
  return true;
}

/** Keys for the skill slots. The first slot is the right mouse button. */
const SKILL_KEYS = ['', 'KeyQ', 'KeyE', 'KeyF'];

/** A relic waits in the corner of the screen while you play. */
function canPickRelic(): boolean {
  return engine.mode === 'playing' && engine.draftChoices.length > 0;
}

window.addEventListener(
  'keydown',
  (e) => {
    if (e.code === 'F3' && !e.repeat) {
      e.preventDefault();
      perf.toggle();
      return;
    }
    if (STEALS_KEYS.includes(e.code)) {
      e.preventDefault();
      releaseInput();
      return;
    }
    const typing = isTypingTarget(document.activeElement);
    if (!typing) {
      if (BROWSER_HIJACK_CODES.has(e.code)) {
        e.preventDefault();
      } else if (engine.mode === 'playing' && (e.ctrlKey || e.metaKey || e.altKey) && PLAYING_CTRL_CODES.has(e.code)) {
        e.preventDefault();
      }
    }
    if (settingsOver !== null) {
      const key = SKILL_KEYS.indexOf(e.code);
      if (activeHubStation === 'ember_altar' && key >= 0 && !e.repeat && !typing) engine.input.casts |= 1 << key;
      else handleSettingsKey(e);
      return;
    }
    if (typing) {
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
        // Last Stand: Space releases Heat (right-click works too), Shift dashes. Elsewhere Space dashes.
        if (e.code === 'Space' && engine.room?.mission?.kind === 'survive') engine.input.casts |= 1;
        else engine.input.dashPressed = true;
      }
      return;
    }

    if (e.code === 'KeyG' && !e.repeat) {
      e.preventDefault();
      if (engine.mode === 'playing') {
        if (engine.room?.roomType === 'hub' && engine.nearbyInteractable && isHubStation(engine.nearbyInteractable.kind)) {
          openHubStation(engine.nearbyInteractable.kind);
        } else {
          engine.input.interactPressed = true;
        }
      }
      return;
    }

    const slot = SKILL_KEYS.indexOf(e.code);
    if (slot >= 0) {
      e.preventDefault();
      if (engine.mode === 'playing' && !e.repeat) {
        // E dashes too in Last Stand (repeated Shift taps trigger Sticky Keys on Windows).
        if (slot === 2 && engine.room?.mission?.kind === 'survive') engine.input.dashPressed = true;
        else engine.input.casts |= 1 << slot;
      }
      return;
    }

    if (e.code === 'Enter') {
      const autoSurvive = engine.selectedMission.kind === 'survive' && engine.player.viralAuto;
      const wardenChoice = engine.selectedMission.kind === 'survive' && engine.room?.mission?.wardenDead;
      if (engine.mode === 'gameover' || (engine.mode === 'victory' && (engine.viralLastStand || autoSurvive) && !wardenChoice)) {
        if (engine.viralLastStand) engine.startViralLastStand();
        else engine.startNewRun();
        const atSec = Number(new URLSearchParams(location.search).get('at'));
        if (atSec > 0) engine.applyAtLink(atSec);
      }
      return;
    }

    if (e.code === 'KeyR' && !e.repeat) {
      const autoSurvive = engine.selectedMission.kind === 'survive' && engine.player.viralAuto;
      const wardenChoice = engine.selectedMission.kind === 'survive' && engine.room?.mission?.wardenDead;
      if (engine.mode === 'gameover' || (engine.mode === 'victory' && (engine.viralLastStand || autoSurvive) && !wardenChoice)) {
        if (engine.viralLastStand) engine.startViralLastStand();
        else engine.startNewRun();
        const atSec = Number(new URLSearchParams(location.search).get('at'));
        if (atSec > 0) engine.applyAtLink(atSec);
      } else if (canPickRelic()) {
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

    if (canPickRelic() && !e.repeat) {
      if (e.code === 'Digit1') engine.pickUpgrade(0);
      else if (e.code === 'Digit2') engine.pickUpgrade(1);
      else if (e.code === 'Digit3') engine.pickUpgrade(2);
    }
  },
  { capture: true }
);

window.addEventListener('pagehide', () => engine.noteLeaving());

window.addEventListener('keyup', (e) => {
  setMoveKey(e.code, false);
  if (STEALS_KEYS.includes(e.code)) {
    // A lone Alt would open the browser's menu.
    e.preventDefault();
    releaseInput();
  }
});

const suppressBrowserMouse = (e: MouseEvent): void => {
  if (e.button === 1 || e.button === 2 || e.button === 3 || e.button === 4) {
    e.preventDefault();
  }
  // Firefox forcibly opens the native context menu on Shift+Right-Click even when prevented; release held movement so WASD never sticks.
  if (e.type === 'mousedown' && e.button === 2 && e.shiftKey && navigator.userAgent.includes('Firefox')) {
    releaseInput();
  }
};
window.addEventListener('mousedown', suppressBrowserMouse, { capture: true });
window.addEventListener('mouseup', suppressBrowserMouse, { capture: true });
window.addEventListener(
  'auxclick',
  (e) => {
    if (e.button !== 0) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },
  { capture: true }
);

const blockContextMenu = (e: MouseEvent): void => {
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.shiftKey) releaseInput();
};
window.addEventListener('contextmenu', blockContextMenu, { capture: true });
document.addEventListener('contextmenu', blockContextMenu, { capture: true });

canvas.addEventListener('mousemove', updateMouseCoords);
canvas.addEventListener('mousedown', (e) => {
  // Or holding and moving starts a browser drag, which swallows the release. Also stops middle-click scrolling.
  e.preventDefault();
  sound.unlock();
  updateMouseCoords(e);
  if (e.button === 0) {
    engine.input.firing = true;
  } else if (e.button === 2 && engine.mode === 'playing') {
    engine.input.casts |= 1;
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) {
    engine.input.firing = false;
  }
});
// A release the page never heard of shows up as the button no longer being down.
window.addEventListener('mousemove', (e) => {
  if (engine.mode === 'playing') updateMouseCoords(e);
  if (!(e.buttons & 1)) engine.input.firing = false;
});
window.addEventListener('pointercancel', releaseInput);
document.addEventListener(
  'dragstart',
  (e) => {
    if (!isTypingTarget(e.target)) e.preventDefault();
  },
  { capture: true }
);
document.addEventListener(
  'selectstart',
  (e) => {
    if (!isTypingTarget(e.target)) e.preventDefault();
  },
  { capture: true }
);
window.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey || engine.mode === 'playing') e.preventDefault();
  },
  { passive: false, capture: true }
);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) releaseInput();
});

// A native menu, a browser mouse gesture or another window can take the keyboard without a blur,
// and then the key releases go to them. The page has lost focus whenever that happens, so let go.
setInterval(() => {
  if (!document.hasFocus() && (heldMoveKeys.size > 0 || engine.input.firing)) releaseInput();
}, 100);

window.addEventListener('focus', releaseInput);
window.addEventListener('blur', () => {
  releaseInput();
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
  renderer.warmUp(engine);
  renderOverlay(engine.mode);
  engine.areaSeed = readAreaSeed();
  engine.playtest = readPlaytest();
  if (engine.playtest) {
    setTestRoom(engine.playtest.room);
    engine.startNewRun();
  }
  // ?viral (or ?laststand) drops straight into the move-only Last Stand slice.
  const params = new URLSearchParams(location.search);
  if (!engine.playtest && (params.has('viral') || params.has('laststand'))) {
    engine.startViralLastStand();
    const atSec = Number(params.get('at'));
    if (atSec > 0) engine.applyAtLink(atSec);
  }

  perf.info = () => renderer.describePerf(engine);
  const MAX_FRAME_DT = 0.05;
  const MENU_FPS = 30;
  let lastTime = performance.now();
  const limiter = new FrameLimiter();
  function loop(now: number): void {
    requestAnimationFrame(loop);
    // In co-op the fight goes on behind one player's menu, so only solo menus slow down.
    const idle = engine.role === 'solo' && engine.mode !== 'playing';
    if (!limiter.shouldDraw(now, idle ? MENU_FPS : getSettings().frameLimit)) return;
    // Cap the step so a backgrounded tab doesn't resume with a multi-second dt.
    const dt = Math.min(MAX_FRAME_DT, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    perf.frame(now);
    perf.begin('update');
    engine.update(dt);
    relicDock.update();
    // The host may start the mission while a guest is still at a station.
    if (activeHubStation && engine.room?.roomType !== 'hub') closeSettings();
    perf.end('update');
    renderer.render(engine);
  }

  requestAnimationFrame(loop);
  keepCoopAliveInBackground();
}

/**
 * Browsers stop drawing a hidden tab, which would freeze the run for the whole
 * party whenever the host looks away. A worker's timer keeps ticking, so it
 * drives the game (without drawing) until the tab is visible again.
 */
function keepCoopAliveInBackground(): void {
  const TICK_MS = 33;
  const source = `setInterval(() => postMessage(0), ${TICK_MS})`;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  let ticker: Worker | null = null;
  document.addEventListener('visibilitychange', () => {
    ticker?.terminate();
    ticker = null;
    if (!document.hidden || engine.role === 'solo') return;
    ticker = new Worker(url);
    ticker.onmessage = () => engine.update(TICK_MS / 1000);
  });
}

void boot();
