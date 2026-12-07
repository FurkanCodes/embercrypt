import {
  AnimationsLibrary,
  AnimClipName,
  AnimTrackName,
  getAnimationsLibrary,
  resolveClip,
  setAnimationsLibrary,
} from '../game/hd2d/animClips';
import { getVfxLibrary, getVfxRecipe, setVfxLibrary, VfxLibrary } from '../game/hd2d/vfxRecipes';
import { BLUE_FIRE } from '../game/palette';
import { BiomeId } from '../game/types';
import { InspectorHostState, renderInspectorPanel } from './inspector';
import type { LevelEditor } from './level/levelEditor';
import type { PropViewer } from './props/propViewer';
import type { LevelRoom } from './level/levelKit';
import { BENCHMARK, flightTime, StudioPreviewState, StudioStage } from './studioStage';
import { effectOf, gameLibrary, reviewFile, versionName, versionsOf, withDrafts } from './vfxReviews';

/** How far off the dummy and camera are when versions play side by side. */
const SIDE_BY_SIDE = { dummyDist: 84, zoom: 1.45 };

interface StudioAppState extends InspectorHostState {
  biome: BiomeId;
  timeSec: number;
  playing: boolean;
  speed: number;
  loop: boolean;
  showGrid: boolean;
  showDummy: boolean;
  dummyDist: number;
  mode: 'live' | 'filmstrip';
  blue: boolean;
  compare: boolean;
  /** Every version of the effect plays, side by side. */
  sideBySide: boolean;
  zoom: number;
  filmstripFrames: number;
}

function readUrlState(): Partial<StudioAppState> {
  const q = new URLSearchParams(window.location.search);
  const res: Partial<StudioAppState> = {};
  const tab = q.get('tab');
  if (tab === 'anim' || tab === 'vfx') res.tab = tab;
  const rig = q.get('rig');
  if (rig) res.rigId = rig;
  const clip = q.get('clip');
  if (clip) res.clipName = clip as AnimClipName;
  const recipe = q.get('recipe');
  if (recipe) res.recipeId = recipe;
  const biome = q.get('biome');
  if (biome === 'crypt' || biome === 'catacombs' || biome === 'sanctum') res.biome = biome;
  const mode = q.get('mode');
  if (mode === 'live' || mode === 'filmstrip') res.mode = mode;
  const frames = Number(q.get('frames'));
  if (frames >= 2 && frames <= 12) res.filmstripFrames = frames;
  if (q.has('dummy')) res.showDummy = q.get('dummy') !== '0';
  if (q.has('grid')) res.showGrid = q.get('grid') !== '0';
  const dist = Number(q.get('dist'));
  if (!Number.isNaN(dist) && dist >= 20 && dist <= 120) res.dummyDist = dist;
  const t = q.get('t');
  if (t !== null && !Number.isNaN(Number(t))) {
    res.timeSec = Math.max(0, Number(t));
    res.playing = false;
  }
  return res;
}

async function boot(): Promise<void> {
  const webglCanvas = document.getElementById('studio-webgl') as HTMLCanvasElement;
  const filmstripCanvas = document.getElementById('studio-filmstrip') as HTMLCanvasElement;
  const stageHud = document.getElementById('stage-hud') as HTMLDivElement;
  const saveToast = document.getElementById('save-toast') as HTMLDivElement;
  const inspectorEl = document.getElementById('inspector-panel') as HTMLElement;

  const btnAnim = document.getElementById('tab-anim') as HTMLButtonElement;
  const btnVfx = document.getElementById('tab-vfx') as HTMLButtonElement;
  const selBiome = document.getElementById('sel-biome') as HTMLSelectElement;
  const btnGrid = document.getElementById('btn-grid') as HTMLButtonElement;
  const btnBlue = document.getElementById('btn-blue') as HTMLButtonElement;
  const btnCompare = document.getElementById('btn-compare') as HTMLButtonElement;
  const btnDummy = document.getElementById('btn-dummy') as HTMLButtonElement;
  const rngDummyDist = document.getElementById('rng-dummy-dist') as HTMLInputElement;
  const lblDummyDist = document.getElementById('lbl-dummy-dist') as HTMLSpanElement;
  const btnFilmstrip = document.getElementById('btn-filmstrip') as HTMLButtonElement;
  const btnSave = document.getElementById('btn-save') as HTMLButtonElement;
  const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
  const btnStepBack = document.getElementById('btn-step-back') as HTMLButtonElement;
  const btnStepFwd = document.getElementById('btn-step-fwd') as HTMLButtonElement;
  const selSpeed = document.getElementById('sel-speed') as HTMLSelectElement;
  const btnLoop = document.getElementById('btn-loop') as HTMLButtonElement;
  const rngScrub = document.getElementById('rng-scrub') as HTMLInputElement;
  const markersEl = document.getElementById('timeline-markers') as HTMLDivElement;
  const lblTime = document.getElementById('lbl-time') as HTMLSpanElement;

  const urlInit = readUrlState();
  const state: StudioAppState = {
    tab: urlInit.tab ?? 'anim',
    rigId: urlInit.rigId ?? 'lance',
    clipName: urlInit.clipName ?? 'attack',
    trackName: 'weapon' as AnimTrackName,
    keyIndex: 0,
    recipeId: urlInit.recipeId ?? 'pyre_eruption',
    pictureOf: (id) => pictureOf(id),
    blue: false,
    compare: false,
    sideBySide: new URLSearchParams(window.location.search).has('drafts'),
    zoom: 1.5,
    layerIndex: 0,
    jsonOpen: false,
    biome: urlInit.biome ?? 'crypt',
    timeSec: urlInit.timeSec ?? 0,
    playing: urlInit.playing ?? (urlInit.mode !== 'filmstrip'),
    speed: 1,
    loop: true,
    showGrid: urlInit.showGrid ?? true,
    showDummy: urlInit.showDummy ?? true,
    dummyDist: urlInit.dummyDist ?? 44,
    mode: urlInit.mode ?? 'live',
    filmstripFrames: urlInit.filmstripFrames ?? 6,
  };

  setVfxLibrary(withDrafts(getVfxLibrary()));
  const stage = new StudioStage(webglCanvas);
  await stage.init();

  const showsAll = () => state.tab === 'vfx' && state.sideBySide && state.mode === 'live' && versionsOf(state.recipeId).length > 1;

  const currentDuration = () => {
    if (state.tab === 'anim') {
      return Math.max(0.1, resolveClip(state.rigId, state.clipName)?.duration ?? 0.5);
    }
    const lasts = (id: string) => flightTime(id, showsAll() ? SIDE_BY_SIDE.dummyDist : state.dummyDist) + (getVfxRecipe(id)?.duration ?? 0.5);
    if (showsAll()) return Math.max(...versionsOf(state.recipeId).map(lasts));
    const own = Math.max(0.1, lasts(state.recipeId));
    return state.compare ? Math.max(own, getVfxRecipe(BENCHMARK)?.duration ?? 0) : own;
  };

  const toPreviewState = (): StudioPreviewState => ({
    tab: state.tab,
    rigId: state.rigId,
    clipName: state.clipName,
    recipeId: state.blue ? state.recipeId + BLUE_FIRE : state.recipeId,
    biome: state.biome,
    timeSec: state.timeSec,
    showGrid: state.showGrid,
    showDummy: state.showDummy,
    dummyDist: state.dummyDist,
    zoom: state.tab === 'vfx' ? state.zoom : 1,
    compare: state.tab === 'vfx' && state.compare,
  });

  // Pictures are drawn once, and again for an effect that has changed when another is opened.
  const pictures = new Map<string, string>();
  const pictureOf = (id: string): string => {
    if (!pictures.has(id)) pictures.set(id, stage.pictureOf(id, toPreviewState()));
    return pictures.get(id)!;
  };
  let openEffect = state.recipeId;

  const syncStageSize = () => {
    const vp = webglCanvas.parentElement!;
    stage.resize(vp.clientWidth || 800, vp.clientHeight || 500);
  };
  window.addEventListener('resize', () => {
    syncStageSize();
    renderVisuals();
  });
  syncStageSize();

  let toastTimer = 0;
  const showToast = (msg: string, isErr = false) => {
    saveToast.textContent = msg;
    saveToast.style.borderColor = isErr ? '#e83b4a' : '#4deeea';
    saveToast.style.color = isErr ? '#ff949e' : '#4deeea';
    saveToast.classList.remove('hidden');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => saveToast.classList.add('hidden'), isErr ? 5000 : 3200);
  };

  const renderMarkers = () => {
    markersEl.innerHTML = '';
    if (state.tab === 'anim') {
      const clip = resolveClip(state.rigId, state.clipName);
      if (!clip) return;
      for (const kf of clip.tracks[state.trackName] ?? []) {
        const dot = document.createElement('div');
        dot.className = 'tl-dot';
        dot.style.left = `${kf.t * 100}%`;
        markersEl.appendChild(dot);
      }
      for (const ev of clip.events ?? []) {
        const dot = document.createElement('div');
        dot.className = 'tl-dot event';
        dot.style.left = `${ev.t * 100}%`;
        markersEl.appendChild(dot);
      }
    } else {
      const rec = getVfxRecipe(state.recipeId);
      if (!rec) return;
      const dur = currentDuration();
      const landsAt = flightTime(state.recipeId, state.dummyDist);
      for (const layer of rec.layers) {
        const dot = document.createElement('div');
        dot.className = 'tl-dot event';
        dot.style.left = `${Math.min(100, ((landsAt + (layer.delay ?? 0)) / dur) * 100)}%`;
        markersEl.appendChild(dot);
      }
    }
  };

  const renderTransportLabels = () => {
    const dur = currentDuration();
    const norm = Math.max(0, Math.min(1, state.timeSec / dur));
    rngScrub.value = norm.toFixed(3);
    lblTime.textContent = `${state.timeSec.toFixed(2)}s / ${dur.toFixed(2)}s`;
    btnPlay.textContent = state.playing ? '⏸ Pause' : '▶ Play';
    btnAnim.classList.toggle('active', state.tab === 'anim');
    btnVfx.classList.toggle('active', state.tab === 'vfx');
    selBiome.value = state.biome;
    btnGrid.classList.toggle('active', state.showGrid);
    btnBlue.classList.toggle('active', state.blue);
    btnCompare.classList.toggle('active', state.compare);
    for (const btn of [btnBlue, btnCompare]) btn.classList.toggle('hidden', state.tab !== 'vfx');
    btnDummy.classList.toggle('active', state.showDummy);
    rngDummyDist.value = String(state.dummyDist);
    lblDummyDist.textContent = String(state.dummyDist);
    btnLoop.classList.toggle('active', state.loop);
    btnFilmstrip.classList.toggle('active', state.mode === 'filmstrip');
    btnFilmstrip.textContent = `Filmstrip ${state.filmstripFrames}f`;

    stageHud.textContent =
      state.tab === 'anim'
        ? `${state.rigId} · ${state.clipName} · ${state.biome}${state.showDummy ? ` · dummy@${state.dummyDist}px` : ''}`
        : `VFX: ${state.recipeId} · ${state.biome}${state.showDummy ? ` · dummy@${state.dummyDist}px` : ''}`;
  };

  let sideBySideCols = 0;
  const renderVisuals = () => {
    const all = showsAll();
    filmstripCanvas.classList.toggle('drafts', all);
    if (sideBySideCols && !all) {
      sideBySideCols = 0;
      webglCanvas.classList.remove('hidden');
      syncStageSize();
    }
    if (all) {
      filmstripCanvas.classList.remove('hidden');
      webglCanvas.classList.add('hidden');
      const blue = state.blue ? BLUE_FIRE : '';
      const effects = versionsOf(state.recipeId).map((id) => ({ id: id + blue, name: versionName(id) + (id === effectOf(id) ? ' (in game)' : '') }));
      sideBySideCols = stage.renderSideBySide(filmstripCanvas, { ...toPreviewState(), ...SIDE_BY_SIDE }, effects);
    } else if (state.mode === 'filmstrip') {
      filmstripCanvas.classList.remove('hidden');
      webglCanvas.classList.add('hidden');
      stage.renderFilmstripToCanvas(filmstripCanvas, toPreviewState(), state.filmstripFrames);
    } else {
      filmstripCanvas.classList.add('hidden');
      webglCanvas.classList.remove('hidden');
      stage.renderFrame(toPreviewState());
    }
  };

  let levelOpen = false;
  let levelEditor: LevelEditor | null = null;

  // Rebuilding the panel replaces the slider under the cursor, which would end the drag.
  let sliderHeld = false;
  const refreshAll = () => {
    if (levelOpen) return;
    renderTransportLabels();
    renderMarkers();
    if (!sliderHeld) renderInspector();
    renderVisuals();
  };
  inspectorEl.addEventListener('pointerdown', (e) => {
    sliderHeld = (e.target as HTMLInputElement).type === 'range';
  });
  for (const release of ['pointerup', 'pointercancel']) {
    window.addEventListener(release, () => {
      if (!sliderHeld) return;
      sliderHeld = false;
      refreshAll();
    });
  }

  const renderInspector = () => {
    renderInspectorPanel(inspectorEl, state, {
      review: {
        // A failed save has already shown its message.
        saveReviews: () => void postSave('reviews', reviewFile()).catch(() => {}),
        saveAll: () => void saveToRepo('vfx').catch(() => {}),
        addFile: addReference,
        playAll: () => {
          state.sideBySide = !state.sideBySide;
          state.mode = 'live';
          state.playing = true;
          state.timeSec = 0;
          refreshAll();
        },
        playingAll: showsAll(),
      },
      onChange: () => {
        refreshAll();
        renderVisuals();
      },
      onOpenEffect: () => {
        pictures.delete(openEffect);
        openEffect = state.recipeId;
        state.timeSec = 0;
        refreshAll();
      },
      onSeekNormalized: (normT) => {
        state.playing = false;
        state.timeSec = normT * currentDuration();
        renderTransportLabels();
        renderVisuals();
      },
    });
  };

  const post = async (path: string, body: BodyInit, done: string) => {
    const fail = (reason: string): never => {
      showToast(`Not saved: ${reason}`, true);
      throw new Error(reason);
    };
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).catch(() => fail('the studio server isn’t running'));
    // Only the dev server can write files; anywhere else this address has no such page.
    if (!res.headers.get('Content-Type')?.includes('json')) fail('saving only works when you run the studio with npm run dev');
    const reply = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !reply.ok) fail(reply.error ?? res.statusText);
    showToast(done);
    return reply;
  };
  const postSave = (target: 'animations' | 'vfx' | 'rooms' | 'reviews', data: unknown) =>
    post('/__studio/save', JSON.stringify({ target, data }), target === 'reviews' ? 'Review saved' : `Saved src/game/data/${target}.json`);

  /** Keeps a clip or picture in the project's `references` folder, and returns where. */
  const addReference = async (effect: string, file: File): Promise<string> => {
    const dot = file.name.lastIndexOf('.');
    const base = file.name.slice(0, dot).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const name = `${effect}-${base}${file.name.slice(dot).toLowerCase()}`;
    await post(`/__studio/reference?name=${encodeURIComponent(name)}`, file, 'Reference added');
    return `references/${name}`;
  };

  const saveToRepo = async (target: 'animations' | 'vfx' = state.tab === 'anim' ? 'animations' : 'vfx') => {
    if (target === 'animations') return postSave(target, getAnimationsLibrary());
    await postSave('reviews', reviewFile());
    return postSave('vfx', gameLibrary());
  };

  const levelStage = document.getElementById('level-stage') as HTMLDivElement;
  const levelPanel = document.getElementById('level-panel') as HTMLElement;
  const btnLevel = document.getElementById('tab-level') as HTMLButtonElement;

  const setLevelOpen = async (open: boolean) => {
    levelOpen = open;
    if (open) setPropsOpen(false);
    for (const node of document.querySelectorAll('[data-preview-only]')) node.classList.toggle('hidden', open);
    levelStage.classList.toggle('hidden', !open);
    levelPanel.classList.toggle('hidden', !open);
    btnLevel.classList.toggle('active', open);
    if (open) {
      btnAnim.classList.remove('active');
      btnVfx.classList.remove('active');
      if (!levelEditor) {
        const [{ LevelEditor }, { createEmbercryptKit }] = await Promise.all([
          import('./level/levelEditor'),
          import('./level/embercryptKit'),
        ]);
        levelEditor ??= new LevelEditor(createEmbercryptKit(), {
          stage: levelStage,
          panel: levelPanel,
          save: async (rooms: LevelRoom[]) => void (await postSave('rooms', { rooms })),
          toast: showToast,
        });
      }
    } else {
      syncStageSize();
    }
    // levelOpen also pauses the preview under the Prop Viewer, where the editor must stay off.
    levelEditor?.setVisible(levelOpen && !propsOpen);
  };

  const propsStage = document.getElementById('props-stage') as HTMLDivElement;
  const propsPanel = document.getElementById('props-panel') as HTMLElement;
  const btnProps = document.getElementById('tab-props') as HTMLButtonElement;
  let propViewer: PropViewer | null = null;
  let propsOpen = false;
  let propsLoading: Promise<void> | null = null;

  const setPropsOpen = (open: boolean) => {
    // Leaving the tab takes it out of the address, so a reload stays where you are.
    if (propsOpen && !open) history.replaceState(null, '', location.pathname);
    propsOpen = open;
    propsStage.classList.toggle('hidden', !open);
    propsPanel.classList.toggle('hidden', !open);
    btnProps.classList.toggle('active', open);
    // The viewer has nothing to save, and this button would save rooms or animations from here.
    btnSave.classList.toggle('hidden', open);
    propViewer?.setVisible(open);
  };

  const openProps = async () => {
    await setLevelOpen(false);
    // The other tabs' preview stays paused while this one is open, like under the Level Designer.
    levelOpen = true;
    for (const node of document.querySelectorAll('[data-preview-only]')) node.classList.add('hidden');
    btnAnim.classList.remove('active');
    btnVfx.classList.remove('active');
    setPropsOpen(true);
    propsLoading ??= Promise.all([import('./props/propViewer'), import('./props/embercryptProps')]).then(
      ([{ PropViewer }, { createEmbercryptProps }]) => {
        propViewer = new PropViewer(createEmbercryptProps(), { stage: propsStage, panel: propsPanel });
        propViewer.setVisible(propsOpen);
      }
    );
    await propsLoading;
  };

  // Wire toolbar & transport
  btnLevel.addEventListener('click', () => void setLevelOpen(true));
  btnProps.addEventListener('click', () => void openProps());
  btnAnim.addEventListener('click', () => {
    setPropsOpen(false);
    void setLevelOpen(false);
    state.tab = 'anim';
    state.timeSec = 0;
    refreshAll();
  });
  btnVfx.addEventListener('click', () => {
    setPropsOpen(false);
    void setLevelOpen(false);
    state.tab = 'vfx';
    state.timeSec = 0;
    refreshAll();
  });
  selBiome.addEventListener('change', () => {
    state.biome = selBiome.value as BiomeId;
    refreshAll();
  });
  btnGrid.addEventListener('click', () => {
    state.showGrid = !state.showGrid;
    refreshAll();
  });
  btnBlue.addEventListener('click', () => {
    state.blue = !state.blue;
    refreshAll();
  });
  btnCompare.addEventListener('click', () => {
    state.compare = !state.compare;
    state.zoom = state.compare ? 2.4 : 1.5;
    state.timeSec = 0;
    refreshAll();
  });
  // A click on one of the versions playing side by side opens it.
  filmstripCanvas.addEventListener('click', (e) => {
    if (!showsAll()) return;
    const versions = versionsOf(state.recipeId);
    const rows = Math.ceil(versions.length / sideBySideCols);
    const col = Math.floor((e.offsetX / filmstripCanvas.clientWidth) * sideBySideCols);
    const id = versions[Math.floor((e.offsetY / filmstripCanvas.clientHeight) * rows) * sideBySideCols + col];
    if (!id) return;
    state.recipeId = id;
    state.layerIndex = 0;
    state.sideBySide = false;
    state.timeSec = 0;
    refreshAll();
  });
  webglCanvas.addEventListener(
    'wheel',
    (e) => {
      if (state.tab !== 'vfx') return;
      e.preventDefault();
      state.zoom = Math.max(0.5, Math.min(3, state.zoom * Math.exp(e.deltaY * 0.0015)));
      renderVisuals();
    },
    { passive: false }
  );
  btnDummy.addEventListener('click', () => {
    state.showDummy = !state.showDummy;
    refreshAll();
  });
  rngDummyDist.addEventListener('input', () => {
    state.dummyDist = Number(rngDummyDist.value);
    renderTransportLabels();
    renderVisuals();
  });
  btnFilmstrip.addEventListener('click', () => {
    state.mode = state.mode === 'filmstrip' ? 'live' : 'filmstrip';
    if (state.mode === 'filmstrip') state.playing = false;
    refreshAll();
  });
  btnSave.addEventListener('click', () => {
    // A failed save has already shown its message.
    void (levelOpen ? levelEditor?.save() : saveToRepo())?.catch(() => {});
  });

  btnPlay.addEventListener('click', () => {
    state.playing = !state.playing;
    if (state.playing && state.mode === 'filmstrip') state.mode = 'live';
    refreshAll();
  });
  btnStepBack.addEventListener('click', () => {
    state.playing = false;
    const dur = currentDuration();
    state.timeSec = Math.max(0, state.timeSec - 0.05);
    if (state.timeSec > dur) state.timeSec = dur;
    renderTransportLabels();
    renderVisuals();
  });
  btnStepFwd.addEventListener('click', () => {
    state.playing = false;
    const dur = currentDuration();
    state.timeSec = Math.min(dur, state.timeSec + 0.05);
    renderTransportLabels();
    renderVisuals();
  });
  selSpeed.addEventListener('change', () => {
    state.speed = Number(selSpeed.value);
  });
  btnLoop.addEventListener('click', () => {
    state.loop = !state.loop;
    renderTransportLabels();
  });
  rngScrub.addEventListener('input', () => {
    state.playing = false;
    state.timeSec = Number(rngScrub.value) * currentDuration();
    renderTransportLabels();
    renderVisuals();
  });

  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'Space' && !levelOpen) {
      e.preventDefault();
      state.playing = !state.playing;
      if (state.playing && state.mode === 'filmstrip') state.mode = 'live';
      refreshAll();
    }
  });

  // Expose AI & automation API
  (window as unknown as { studio: Record<string, unknown> }).studio = {
    getState: () => ({ ...state, duration: currentDuration() }),
    setState: (patch: Partial<StudioAppState>) => {
      Object.assign(state, patch);
      refreshAll();
    },
    seek: (timeSec: number) => {
      state.playing = false;
      state.timeSec = Math.max(0, timeSec);
      renderTransportLabels();
      renderVisuals();
    },
    setMode: (mode: 'live' | 'filmstrip', frames = state.filmstripFrames) => {
      state.mode = mode;
      state.filmstripFrames = frames;
      if (mode === 'filmstrip') state.playing = false;
      refreshAll();
    },
    applyAnimationsJson: (lib: AnimationsLibrary) => {
      setAnimationsLibrary(lib);
      refreshAll();
    },
    applyVfxJson: (lib: VfxLibrary) => {
      setVfxLibrary(withDrafts(lib));
      refreshAll();
    },
    save: saveToRepo,
  };

  refreshAll();
  if (new URLSearchParams(window.location.search).get('tab') === 'level') void setLevelOpen(true);
  if (new URLSearchParams(window.location.search).get('tab') === 'props') void openProps();

  let lastTs = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    if (state.playing && state.mode === 'live' && !levelOpen) {
      const dur = currentDuration();
      state.timeSec += dt * state.speed;
      if (state.timeSec >= dur) {
        state.timeSec = state.loop ? state.timeSec % dur : dur;
        if (!state.loop) state.playing = false;
      }
      renderTransportLabels();
      renderVisuals();
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

void boot();
