import {
  ALL_CLIP_NAMES,
  ALL_TRACK_NAMES,
  AnimClip,
  AnimClipName,
  AnimEase,
  AnimKeyframe,
  AnimTrackName,
  getAnimationsLibrary,
  isRigClipOverridden,
  resolveClip,
  setAnimationsLibrary,
} from '../game/hd2d/animClips';
import { OrbFlight } from '../game/orbFlight';
import { EMBER_SHAPES, EmberShapeKind } from '../game/hd2d/emberShapes';
import { TideFlight } from '../game/tideFlight';
import {
  getVfxLibrary,
  getVfxRecipe,
  recolorRecipe,
  setVfxLibrary,
  VfxLayer,
  VfxOrbLayer,
  VfxTideLayer,
  VfxEmberLayer,
  VfxRecipe,
  VfxShaderKind,
} from '../game/hd2d/vfxRecipes';

import { addColorChips, addVfxGallery, isPainted } from './vfxGallery';
import { addReviewCard, isDraft, ReviewActions } from './vfxReviews';

export interface InspectorHostState {
  tab: 'anim' | 'vfx';
  rigId: string;
  clipName: AnimClipName;
  trackName: AnimTrackName;
  keyIndex: number;
  recipeId: string;
  /** A picture of an effect, for the gallery. */
  pictureOf: (id: string) => string;
  layerIndex: number;
  jsonOpen: boolean;
}

export interface InspectorCallbacks {
  review: Omit<ReviewActions, 'open' | 'refresh'>;
  /** Another effect was opened, so it plays from its start. */
  onOpenEffect: () => void;
  onChange: () => void;
  onSeekNormalized: (normT: number) => void;
}

const RIG_IDS = [
  'wand',
  'scattergun',
  'lance',
  'skeleton',
  'slime',
  'mini_slime',
  'imp',
  'brute',
  'shade',
  'bossWarden',
  'bossShade',
  'bossSeraph',
];

const SHADER_KINDS: VfxShaderKind[] = [
  'slashArc',
  'vortex',
  'sigil',
  'spire',
  'beam',
  'bolt',
  'streak',
  'shockwaveRing',
  'groundScorch',
];

const SHEET_IDS = [
  'ember_explosion',
  'lance_smear',
  'warden_cleave',
  'pyre_column',
  'shadow_rift',
  'death_poof',
];

const NEW_ORB_LAYER: VfxOrbLayer = {
  kind: 'orbs',
  impact: 'ember_orb_impact',
  count: 5,
  duration: 0.72,
  stagger: 0.05,
  fan: 2,
  swing: 80,
  approach: 1.5,
  lift: 22,
  curl: 0,
  slam: 0.5,
  orbRadius: 4.6,
  trail: 0.26,
  colorEdge: '#b3202a',
  colorOuter: '#ff6a1f',
  colorCore: '#ffc04a',
};

const ORB_SLIDERS: [label: string, key: keyof OrbFlight, min: number, max: number, step: number][] = [
  ['Count', 'count', 1, 9, 1],
  ['Flight (s)', 'duration', 0.2, 2, 0.02],
  ['Stagger (s)', 'stagger', 0, 0.3, 0.01],
  ['Fan out', 'fan', 0, 3.14, 0.05],
  ['Swing', 'swing', 0, 180, 2],
  ['Approach', 'approach', -3.14, 3.14, 0.05],
  ['Lift', 'lift', 0, 80, 1],
  ['Spiral', 'curl', 0, 30, 0.5],
  ['Slam', 'slam', 0, 1, 0.05],
  ['Orb size', 'orbRadius', 1.5, 12, 0.1],
  ['Ribbon (s)', 'trail', 0.04, 0.6, 0.02],
];

const NEW_TIDE_LAYER: VfxTideLayer = {
  kind: 'tide',
  impact: 'cinder_finale',
  waveSpeed: 215,
  waveWidth: 104,
  waveHeight: 30,
  gather: 0.62,
  tendrils: 7,
  spin: 5,
  lift: 58,
  ballRadius: 11,
  blast: 62,
  colorEdge: '#b3202a',
  colorOuter: '#ff6a1f',
  colorCore: '#ffc04a',
};

const TIDE_SLIDERS: [label: string, key: keyof TideFlight, min: number, max: number, step: number][] = [
  ['Wave speed', 'waveSpeed', 80, 500, 10],
  ['Wave width', 'waveWidth', 30, 200, 2],
  ['Wave height', 'waveHeight', 6, 70, 1],
  ['Gather (s)', 'gather', 0.2, 1.5, 0.02],
  ['Tendrils', 'tendrils', 0, 12, 1],
  ['Spin', 'spin', -10, 10, 0.2],
  ['Ball height', 'lift', 10, 110, 1],
  ['Ball size', 'ballRadius', 3, 24, 0.5],
  ['Blast size', 'blast', 20, 110, 1],
];

const NEW_EMBER_LAYER: VfxEmberLayer = {
  kind: 'ember',
  shape: 'blast',
  duration: 0.6,
  radius: 40,
  height: 34,
  count: 28,
  size: 8,
  colorEdge: '#b3202a',
  colorOuter: '#ff6a1f',
  colorCore: '#ffc04a',
};

const EMBER_SLIDERS: [label: string, key: 'delay' | 'duration' | 'radius' | 'height' | 'count' | 'size' | 'spin' | 'apart', min: number, max: number, step: number][] = [
  ['Delay (s)', 'delay', 0, 2, 0.02],
  ['Duration (s)', 'duration', 0.1, 8, 0.02],
  ['Reach', 'radius', 2, 160, 1],
  ['Height', 'height', -60, 150, 1],
  ['Count', 'count', 0, 40, 1],
  ['Thickness', 'size', 0.5, 16, 0.1],
  ['Spin', 'spin', -24, 24, 0.5],
  // Two of it, this far to each side, closing to meet as it ends. 0 for one.
  ['Apart', 'apart', 0, 120, 1],
];

const EMBER_COLORS: [label: string, key: 'colorEdge' | 'colorOuter' | 'colorCore'][] = [
  ['Edge', 'colorEdge'],
  ['Body', 'colorOuter'],
  ['Core', 'colorCore'],
];

const EASE_KINDS: AnimEase[] = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'easeOutBack'];

function clone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function addSliderRow(
  parent: HTMLElement,
  label: string,
  value: number,
  min: number,
  max: number,
  step: number,
  onInput: (v: number) => void
): void {
  const row = document.createElement('div');
  row.className = 'field-grid';
  const lbl = document.createElement('label');
  lbl.textContent = label;
  const rng = document.createElement('input');
  rng.type = 'range';
  rng.min = String(min);
  rng.max = String(max);
  rng.step = String(step);
  rng.value = String(value);
  const out = document.createElement('span');
  out.className = 'val mono';
  out.textContent = value.toFixed(step >= 1 ? 0 : 2);
  rng.addEventListener('input', () => {
    const v = Number(rng.value);
    out.textContent = v.toFixed(step >= 1 ? 0 : 2);
    onInput(v);
  });
  row.append(lbl, rng, out);
  parent.appendChild(row);
}

function addColorRow(
  parent: HTMLElement,
  label: string,
  value: string,
  onInput: (hex: string) => void
): void {
  const row = document.createElement('div');
  row.className = 'field-grid';
  const lbl = document.createElement('label');
  lbl.textContent = label;
  const col = document.createElement('input');
  col.type = 'color';
  col.value = value.startsWith('#') && value.length === 7 ? value : '#ff8c38';
  const out = document.createElement('span');
  out.className = 'val mono';
  out.textContent = col.value;
  col.addEventListener('input', () => {
    out.textContent = col.value;
    onInput(col.value);
  });
  row.append(lbl, col, out);
  parent.appendChild(row);
}

export function renderInspectorPanel(
  root: HTMLElement,
  state: InspectorHostState,
  cb: InspectorCallbacks
): void {
  root.innerHTML = '';
  if (state.tab === 'anim') {
    renderAnimInspector(root, state, cb);
  } else {
    renderVfxInspector(root, state, cb);
  }
}

function ensureEditableRigClip(state: InspectorHostState): AnimClip {
  const lib = clone(getAnimationsLibrary());
  if (!lib.rigs[state.rigId]) lib.rigs[state.rigId] = {};
  if (!lib.rigs[state.rigId]![state.clipName]) {
    const base = resolveClip(state.rigId, state.clipName);
    lib.rigs[state.rigId]![state.clipName] = clone(
      base ?? { duration: 0.4, loop: false, tracks: {} }
    );
  }
  setAnimationsLibrary(lib);
  return lib.rigs[state.rigId]![state.clipName]!;
}

function mutateRigClip(state: InspectorHostState, mutator: (clip: AnimClip) => void): void {
  const lib = clone(getAnimationsLibrary());
  if (!lib.rigs[state.rigId]) lib.rigs[state.rigId] = {};
  if (!lib.rigs[state.rigId]![state.clipName]) {
    const base = resolveClip(state.rigId, state.clipName);
    lib.rigs[state.rigId]![state.clipName] = clone(
      base ?? { duration: 0.4, loop: false, tracks: {} }
    );
  }
  mutator(lib.rigs[state.rigId]![state.clipName]!);
  setAnimationsLibrary(lib);
}

function renderAnimInspector(
  root: HTMLElement,
  state: InspectorHostState,
  cb: InspectorCallbacks
): void {
  const isOver = isRigClipOverridden(state.rigId, state.clipName);
  const clip = resolveClip(state.rigId, state.clipName);
  const archName = getAnimationsLibrary().rigArchetype[state.rigId] ?? 'hero_base';

  // 1. Target Rig & Clip Selector
  const targetCard = document.createElement('div');
  targetCard.className = 'insp-card';
  targetCard.innerHTML = `<div class="insp-head"><span>Rig & Clip</span><span class="badge ${isOver ? 'override' : ''}">${isOver ? 'Override' : archName}</span></div>`;

  const rigRow = document.createElement('div');
  rigRow.className = 'row-2';
  const rigSel = document.createElement('select');
  for (const id of RIG_IDS) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = id;
    if (id === state.rigId) o.selected = true;
    rigSel.appendChild(o);
  }
  rigSel.addEventListener('change', () => {
    state.rigId = rigSel.value;
    state.keyIndex = 0;
    cb.onChange();
  });

  const clipSel = document.createElement('select');
  for (const cn of ALL_CLIP_NAMES) {
    const o = document.createElement('option');
    o.value = cn;
    o.textContent = isRigClipOverridden(state.rigId, cn) ? `${cn} *` : cn;
    if (cn === state.clipName) o.selected = true;
    clipSel.appendChild(o);
  }
  clipSel.addEventListener('change', () => {
    state.clipName = clipSel.value as AnimClipName;
    state.keyIndex = 0;
    cb.onChange();
  });
  rigRow.append(rigSel, clipSel);
  targetCard.appendChild(rigRow);

  if (isOver) {
    const revBtn = document.createElement('button');
    revBtn.className = 'small-btn danger';
    revBtn.textContent = `Revert ${state.clipName} to ${archName} default`;
    revBtn.addEventListener('click', () => {
      const lib = clone(getAnimationsLibrary());
      if (lib.rigs[state.rigId]) delete lib.rigs[state.rigId]![state.clipName];
      setAnimationsLibrary(lib);
      cb.onChange();
    });
    targetCard.appendChild(revBtn);
  } else {
    const forkBtn = document.createElement('button');
    forkBtn.className = 'small-btn';
    forkBtn.textContent = `Create ${state.rigId}.${state.clipName} override`;
    forkBtn.addEventListener('click', () => {
      ensureEditableRigClip(state);
      cb.onChange();
    });
    targetCard.appendChild(forkBtn);
  }
  root.appendChild(targetCard);

  if (!clip) return;

  // 2. Clip Timing
  const timingCard = document.createElement('div');
  timingCard.className = 'insp-card';
  timingCard.innerHTML = `<div class="insp-head"><span>Clip Timing</span><label class="ctrl-inline"><input id="chk-clip-loop" type="checkbox" ${clip.loop ? 'checked' : ''} />Loop</label></div>`;
  addSliderRow(timingCard, 'Duration (s)', clip.duration, 0.1, 2.0, 0.02, (v) => {
    mutateRigClip(state, (c) => {
      c.duration = v;
    });
    cb.onChange();
  });
  timingCard.querySelector('#chk-clip-loop')?.addEventListener('change', (ev) => {
    const checked = (ev.target as HTMLInputElement).checked;
    mutateRigClip(state, (c) => {
      c.loop = checked;
    });
    cb.onChange();
  });
  root.appendChild(timingCard);

  // 3. Track & Keyframe Editor
  const trackCard = document.createElement('div');
  trackCard.className = 'insp-card';
  trackCard.innerHTML = `<div class="insp-head"><span>Part Track</span><span>${state.trackName}</span></div>`;

  const trackRow = document.createElement('div');
  trackRow.className = 'chip-row';
  for (const tr of ALL_TRACK_NAMES) {
    const count = clip.tracks[tr]?.length ?? 0;
    const btn = document.createElement('button');
    btn.className = `chip-btn ${tr === state.trackName ? 'active' : ''}`;
    btn.textContent = count > 0 ? `${tr} (${count})` : tr;
    btn.addEventListener('click', () => {
      state.trackName = tr;
      state.keyIndex = 0;
      cb.onChange();
    });
    trackRow.appendChild(btn);
  }
  trackCard.appendChild(trackRow);

  const keys = clip.tracks[state.trackName] ?? [];
  const keyRow = document.createElement('div');
  keyRow.className = 'chip-row';
  keys.forEach((kf, idx) => {
    const kb = document.createElement('button');
    kb.className = `chip-btn ${idx === state.keyIndex ? 'active' : ''}`;
    kb.textContent = `${Math.round(kf.t * 100)}%`;
    kb.addEventListener('click', () => {
      state.keyIndex = idx;
      cb.onSeekNormalized(kf.t);
      cb.onChange();
    });
    keyRow.appendChild(kb);
  });
  const addKfBtn = document.createElement('button');
  addKfBtn.className = 'small-btn';
  addKfBtn.textContent = '+ Key';
  addKfBtn.addEventListener('click', () => {
    mutateRigClip(state, (c) => {
      const list = (c.tracks[state.trackName] ??= []);
      const nextT = list.length === 0 ? 0 : list.length === 1 ? 1 : 0.5;
      list.push({ t: nextT, ease: 'easeOut' });
      list.sort((a, b) => a.t - b.t);
      state.keyIndex = list.findIndex((k) => k.t === nextT);
    });
    cb.onChange();
  });
  keyRow.appendChild(addKfBtn);
  trackCard.appendChild(keyRow);

  const curKey: AnimKeyframe | undefined = keys[state.keyIndex];
  if (curKey) {
    const updateKf = (fn: (k: AnimKeyframe) => void) => {
      mutateRigClip(state, (c) => {
        const list = c.tracks[state.trackName];
        const k = list?.[state.keyIndex];
        if (k) {
          fn(k);
          list!.sort((a, b) => a.t - b.t);
          state.keyIndex = list!.indexOf(k);
        }
      });
      cb.onChange();
    };
    addSliderRow(trackCard, 'Time (t)', curKey.t, 0, 1, 0.02, (v) => {
      updateKf((k) => (k.t = v));
      cb.onSeekNormalized(v);
    });
    addSliderRow(trackCard, 'Offset X', curKey.dx ?? 0, -12, 16, 0.2, (v) => updateKf((k) => (k.dx = v)));
    addSliderRow(trackCard, 'Offset Y', curKey.dy ?? 0, -10, 14, 0.2, (v) => updateKf((k) => (k.dy = v)));
    addSliderRow(trackCard, 'Rotate', curKey.rot ?? 0, -1.8, 1.8, 0.04, (v) => updateKf((k) => (k.rot = v)));
    addSliderRow(trackCard, 'Scale X', curKey.sx ?? 1, 0.4, 2.0, 0.02, (v) => updateKf((k) => (k.sx = v)));
    addSliderRow(trackCard, 'Scale Y', curKey.sy ?? 1, 0.2, 2.0, 0.02, (v) => updateKf((k) => (k.sy = v)));
    addSliderRow(trackCard, 'Emissive', curKey.emissive ?? 0, 0, 1.6, 0.05, (v) => updateKf((k) => (k.emissive = v)));
    addSliderRow(trackCard, 'Alpha', curKey.alpha ?? 1, 0, 1, 0.05, (v) => updateKf((k) => (k.alpha = v)));

    const easeRow = document.createElement('div');
    easeRow.className = 'row-2';
    const easeSel = document.createElement('select');
    for (const ek of EASE_KINDS) {
      const o = document.createElement('option');
      o.value = ek;
      o.textContent = `Ease: ${ek}`;
      if ((curKey.ease ?? 'linear') === ek) o.selected = true;
      easeSel.appendChild(o);
    }
    easeSel.addEventListener('change', () => updateKf((k) => (k.ease = easeSel.value as AnimEase)));
    const delBtn = document.createElement('button');
    delBtn.className = 'small-btn danger';
    delBtn.textContent = 'Delete Key';
    delBtn.addEventListener('click', () => {
      mutateRigClip(state, (c) => {
        c.tracks[state.trackName]?.splice(state.keyIndex, 1);
      });
      state.keyIndex = Math.max(0, state.keyIndex - 1);
      cb.onChange();
    });
    easeRow.append(easeSel, delBtn);
    trackCard.appendChild(easeRow);
  }
  root.appendChild(trackCard);

  // 4. Animation Events (hitFrame / VFX trigger)
  const evCard = document.createElement('div');
  evCard.className = 'insp-card';
  evCard.innerHTML = `<div class="insp-head"><span>Events (${clip.events?.length ?? 0})</span></div>`;
  const recipes = Object.keys(getVfxLibrary().recipes).filter((id) => !isDraft(id));
  (clip.events ?? []).forEach((ev, idx) => {
    const row = document.createElement('div');
    row.className = 'row-2';
    const tIn = document.createElement('input');
    tIn.type = 'number';
    tIn.min = '0';
    tIn.max = '1';
    tIn.step = '0.02';
    tIn.value = String(ev.t);
    tIn.style.width = '58px';
    tIn.addEventListener('change', () => {
      mutateRigClip(state, (c) => {
        if (c.events?.[idx]) c.events[idx].t = Number(tIn.value);
      });
      cb.onChange();
    });

    const idSel = document.createElement('select');
    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = ev.type === 'hitFrame' ? 'hitFrame' : '(none)';
    idSel.appendChild(noneOpt);
    for (const rid of recipes) {
      const o = document.createElement('option');
      o.value = rid;
      o.textContent = `vfx: ${rid}`;
      if (ev.id === rid) o.selected = true;
      idSel.appendChild(o);
    }
    idSel.addEventListener('change', () => {
      mutateRigClip(state, (c) => {
        const target = c.events?.[idx];
        if (!target) return;
        if (!idSel.value) {
          target.type = 'hitFrame';
          delete target.id;
        } else {
          target.type = 'vfx';
          target.id = idSel.value;
        }
      });
      cb.onChange();
    });

    const rm = document.createElement('button');
    rm.className = 'small-btn danger';
    rm.textContent = '×';
    rm.addEventListener('click', () => {
      mutateRigClip(state, (c) => {
        c.events?.splice(idx, 1);
      });
      cb.onChange();
    });
    row.append(tIn, idSel, rm);
    evCard.appendChild(row);
  });

  const addEv = document.createElement('button');
  addEv.className = 'small-btn';
  addEv.textContent = '+ Add VFX Event';
  addEv.addEventListener('click', () => {
    mutateRigClip(state, (c) => {
      (c.events ??= []).push({ t: 0.3, type: 'vfx', id: recipes[0] ?? 'lance_thrust_arc' });
    });
    cb.onChange();
  });
  evCard.appendChild(addEv);
  root.appendChild(evCard);

  appendRawJsonCard(
    root,
    state,
    () => JSON.stringify(clip, null, 2),
    (parsed) => {
      mutateRigClip(state, (c) => {
        Object.assign(c, parsed as AnimClip);
      });
    },
    cb
  );
}

function mutateVfxRecipe(state: InspectorHostState, mutator: (r: VfxRecipe) => void): void {
  const lib = clone(getVfxLibrary());
  const rec = lib.recipes[state.recipeId];
  if (!rec) return;
  mutator(rec);
  setVfxLibrary(lib);
}

function renderVfxInspector(
  root: HTMLElement,
  state: InspectorHostState,
  cb: InspectorCallbacks
): void {
  const lib = getVfxLibrary();
  const recipeIds = Object.keys(lib.recipes);
  if (!lib.recipes[state.recipeId] && recipeIds.length > 0) {
    state.recipeId = recipeIds[0];
  }
  const recipe = getVfxRecipe(state.recipeId);

  const selCard = document.createElement('div');
  selCard.className = 'insp-card';
  selCard.innerHTML = `<div class="insp-head"><span>VFX Recipe</span><span>${recipeIds.filter((id) => !isDraft(id)).length} spells</span></div>`;
  const open = (id: string) => {
    state.recipeId = id;
    state.layerIndex = 0;
    cb.onOpenEffect();
  };
  addVfxGallery(selCard, state.recipeId, state.pictureOf, open);
  const copyRow = document.createElement('div');
  copyRow.className = 'copy-row';
  const copyName = document.createElement('input');
  copyName.placeholder = 'Name for a copy';
  copyName.setAttribute('aria-label', 'Name for a copy of this effect');
  const copyBtn = document.createElement('button');
  copyBtn.className = 'small-btn';
  copyBtn.textContent = 'Copy effect';
  copyBtn.addEventListener('click', () => {
    const base = copyName.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || `${state.recipeId.replace('~', '_')}_copy`;
    const next = clone(getVfxLibrary());
    let id = base;
    for (let n = 2; next.recipes[id]; n++) id = `${base}_${n}`;
    next.recipes = { [id]: clone(next.recipes[state.recipeId]), ...next.recipes };
    setVfxLibrary(next);
    open(id);
  });
  copyRow.append(copyName, copyBtn);
  selCard.appendChild(copyRow);
  root.appendChild(selCard);

  if (!recipe) return;
  addReviewCard(root, state.recipeId, { ...cb.review, open, refresh: cb.onChange });

  const timCard = document.createElement('div');
  timCard.className = 'insp-card';
  timCard.innerHTML = `<div class="insp-head"><span>Spell Duration</span><label class="ctrl-inline"><input id="chk-vfx-loop" type="checkbox" ${recipe.loop ? 'checked' : ''} />Loop</label></div>`;
  addSliderRow(timCard, 'Duration (s)', recipe.duration, 0.12, 8, 0.02, (v) => {
    mutateVfxRecipe(state, (r) => (r.duration = v));
    cb.onChange();
  });
  timCard.querySelector('#chk-vfx-loop')?.addEventListener('change', (ev) => {
    const checked = (ev.target as HTMLInputElement).checked;
    mutateVfxRecipe(state, (r) => (r.loop = checked));
    cb.onChange();
  });
  root.appendChild(timCard);

  if (isPainted(recipe)) {
    const colorCard = document.createElement('div');
    colorCard.className = 'insp-card';
    colorCard.innerHTML = '<div class="insp-head"><span>Colour the whole effect</span></div>';
    addColorChips(colorCard, (colors) => {
      mutateVfxRecipe(state, (r) => (r.layers = recolorRecipe(r, colors).layers));
      cb.onChange();
    });
    root.appendChild(colorCard);
  }

  // Layers list
  const listCard = document.createElement('div');
  listCard.className = 'insp-card';
  listCard.innerHTML = `<div class="insp-head"><span>Layers (${recipe.layers.length})</span></div>`;
  recipe.layers.forEach((layer, idx) => {
    const item = document.createElement('div');
    item.className = `layer-item ${idx === state.layerIndex ? 'active' : ''}`;
    const label =
      layer.kind === 'shader'
        ? `shader · ${layer.shader}`
        : layer.kind === 'spriteSheet'
          ? `sheet · ${layer.sheet}`
          : layer.kind === 'particles'
            ? `particles ×${layer.count}`
            : layer.kind === 'orbs'
              ? `orbs ×${layer.count}`
              : layer.kind === 'ember'
                ? `fire · ${layer.shape}`
                : `${layer.kind}`;
    const left = document.createElement('span');
    left.textContent = `${idx + 1}. ${label}`;
    const tog = document.createElement('input');
    tog.type = 'checkbox';
    tog.checked = layer.enabled !== false;
    tog.addEventListener('click', (e) => e.stopPropagation());
    tog.addEventListener('change', () => {
      mutateVfxRecipe(state, (r) => {
        r.layers[idx].enabled = tog.checked;
      });
      cb.onChange();
    });
    item.addEventListener('click', () => {
      state.layerIndex = idx;
      cb.onChange();
    });
    item.append(left, tog);
    listCard.appendChild(item);
  });

  const addRow = document.createElement('div');
  addRow.className = 'row-2';
  const addShader = document.createElement('button');
  addShader.className = 'small-btn';
  addShader.textContent = '+ Shader';
  addShader.addEventListener('click', () => {
    mutateVfxRecipe(state, (r) => {
      r.layers.push({
        kind: 'shader',
        shader: 'shockwaveRing',
        delay: 0,
        duration: 0.32,
        radiusStart: 8,
        radiusEnd: 36,
        colorOuter: '#4deeea',
        colorCore: '#ffffff',
        alpha: 0.9,
      });
      state.layerIndex = r.layers.length - 1;
    });
    cb.onChange();
  });
  const addPts = document.createElement('button');
  addPts.className = 'small-btn';
  addPts.textContent = '+ Particles';
  addPts.addEventListener('click', () => {
    mutateVfxRecipe(state, (r) => {
      r.layers.push({
        kind: 'particles',
        count: 14,
        delay: 0,
        duration: 0.35,
        speedMin: 30,
        speedMax: 90,
        spreadAngle: 6.283,
        sizeStart: 2.5,
        sizeEnd: 0.5,
        colorStart: '#ffd166',
        colorEnd: '#ff5522',
        additive: true,
      });
      state.layerIndex = r.layers.length - 1;
    });
    cb.onChange();
  });
  const addSheet = document.createElement('button');
  addSheet.className = 'small-btn';
  addSheet.textContent = '+ Sheet';
  addSheet.addEventListener('click', () => {
    mutateVfxRecipe(state, (r) => {
      r.layers.push({
        kind: 'spriteSheet',
        sheet: 'ember_explosion',
        delay: 0,
        duration: 0.5,
        size: 52,
        offsetY: 16,
        orientation: 'upright',
        alpha: 1,
      });
      state.layerIndex = r.layers.length - 1;
    });
    cb.onChange();
  });
  const addOrbs = document.createElement('button');
  addOrbs.className = 'small-btn';
  addOrbs.textContent = '+ Orbs';
  addOrbs.addEventListener('click', () => {
    mutateVfxRecipe(state, (r) => {
      r.layers.push({ ...NEW_ORB_LAYER });
      r.duration = Math.max(r.duration, 1.3);
      state.layerIndex = r.layers.length - 1;
    });
    cb.onChange();
  });
  const addTide = document.createElement('button');
  addTide.className = 'small-btn';
  addTide.textContent = '+ Tide';
  addTide.addEventListener('click', () => {
    mutateVfxRecipe(state, (r) => {
      r.layers.push({ ...NEW_TIDE_LAYER });
      r.duration = Math.max(r.duration, 1.9);
      state.layerIndex = r.layers.length - 1;
    });
    cb.onChange();
  });
  const addEmber = document.createElement('button');
  addEmber.className = addTide.className;
  addEmber.textContent = '+ Fire shape';
  addEmber.addEventListener('click', () => {
    mutateVfxRecipe(state, (r) => {
      r.layers.push({ ...NEW_EMBER_LAYER });
      r.duration = Math.max(r.duration, NEW_EMBER_LAYER.duration);
      state.layerIndex = r.layers.length - 1;
    });
    cb.onChange();
  });
  addRow.style.flexWrap = 'wrap';
  addRow.append(addShader, addPts, addSheet, addOrbs, addTide, addEmber);
  listCard.appendChild(addRow);
  root.appendChild(listCard);

  // Layer detail controls
  const curLayer: VfxLayer | undefined = recipe.layers[state.layerIndex];
  if (curLayer) {
    const detCard = document.createElement('div');
    detCard.className = 'insp-card';
    detCard.innerHTML = `<div class="insp-head"><span>Layer #${state.layerIndex + 1} (${curLayer.kind})</span></div>`;
    const updateLayer = (fn: (l: VfxLayer) => void) => {
      mutateVfxRecipe(state, (r) => {
        const l = r.layers[state.layerIndex];
        if (l) fn(l);
      });
      cb.onChange();
    };

    if (curLayer.kind === 'shader') {
      const shSel = document.createElement('select');
      for (const sk of SHADER_KINDS) {
        const o = document.createElement('option');
        o.value = sk;
        o.textContent = `Shader: ${sk}`;
        if (sk === curLayer.shader) o.selected = true;
        shSel.appendChild(o);
      }
      shSel.addEventListener('change', () =>
        updateLayer((l) => {
          if (l.kind === 'shader') l.shader = shSel.value as VfxShaderKind;
        })
      );
      detCard.appendChild(shSel);
      addSliderRow(detCard, 'Delay (s)', curLayer.delay ?? 0, 0, 1, 0.02, (v) => updateLayer((l) => (l.delay = v)));
      addSliderRow(detCard, 'Duration', curLayer.duration, 0.06, 2, 0.02, (v) => updateLayer((l) => {
          if (l.kind !== 'tide') l.duration = v;
        }));
      addSliderRow(detCard, 'Rad Start', curLayer.radiusStart ?? 14, 2, 80, 1, (v) =>
        updateLayer((l) => {
          if (l.kind === 'shader') l.radiusStart = v;
        })
      );
      addSliderRow(detCard, 'Rad End', curLayer.radiusEnd ?? 40, 4, 140, 1, (v) =>
        updateLayer((l) => {
          if (l.kind === 'shader') l.radiusEnd = v;
        })
      );
      addSliderRow(detCard, 'Forward', curLayer.offsetForward ?? 0, -20, 48, 1, (v) =>
        updateLayer((l) => {
          if (l.kind === 'shader') l.offsetForward = v;
        })
      );
      addSliderRow(detCard, 'Height Y', curLayer.offsetY ?? 1, 0, 30, 0.5, (v) =>
        updateLayer((l) => {
          if (l.kind === 'shader') l.offsetY = v;
        })
      );
      addSliderRow(detCard, 'Alpha', curLayer.alpha ?? 0.95, 0.05, 1, 0.05, (v) =>
        updateLayer((l) => {
          if (l.kind === 'shader') l.alpha = v;
        })
      );
      addColorRow(detCard, 'Color Outer', curLayer.colorOuter, (hex) =>
        updateLayer((l) => {
          if (l.kind === 'shader') l.colorOuter = hex;
        })
      );
      addColorRow(detCard, 'Color Core', curLayer.colorCore ?? '#ffffff', (hex) =>
        updateLayer((l) => {
          if (l.kind === 'shader') l.colorCore = hex;
        })
      );
    } else if (curLayer.kind === 'particles') {
      addSliderRow(detCard, 'Count', curLayer.count, 1, 48, 1, (v) =>
        updateLayer((l) => {
          if (l.kind === 'particles') l.count = v;
        })
      );
      addSliderRow(detCard, 'Delay (s)', curLayer.delay ?? 0, 0, 1, 0.02, (v) => updateLayer((l) => (l.delay = v)));
      addSliderRow(detCard, 'Duration', curLayer.duration, 0.06, 2, 0.02, (v) => updateLayer((l) => {
          if (l.kind !== 'tide') l.duration = v;
        }));
      addSliderRow(detCard, 'Max Speed', curLayer.speedMax, 10, 220, 2, (v) =>
        updateLayer((l) => {
          if (l.kind === 'particles') l.speedMax = v;
        })
      );
      addSliderRow(detCard, 'Spread', curLayer.spreadAngle, 0.2, 6.283, 0.1, (v) =>
        updateLayer((l) => {
          if (l.kind === 'particles') l.spreadAngle = v;
        })
      );
      addColorRow(detCard, 'Start Color', curLayer.colorStart, (hex) =>
        updateLayer((l) => {
          if (l.kind === 'particles') l.colorStart = hex;
        })
      );
      addColorRow(detCard, 'End Color', curLayer.colorEnd ?? curLayer.colorStart, (hex) =>
        updateLayer((l) => {
          if (l.kind === 'particles') l.colorEnd = hex;
        })
      );
    } else if (curLayer.kind === 'spriteSheet') {
      const shSel = document.createElement('select');
      for (const sid of SHEET_IDS) {
        const o = document.createElement('option');
        o.value = sid;
        o.textContent = `Sheet: ${sid}`;
        if (sid === curLayer.sheet) o.selected = true;
        shSel.appendChild(o);
      }
      shSel.addEventListener('change', () =>
        updateLayer((l) => {
          if (l.kind === 'spriteSheet') l.sheet = shSel.value;
        })
      );
      const oriSel = document.createElement('select');
      for (const ori of ['upright', 'floor'] as const) {
        const o = document.createElement('option');
        o.value = ori;
        o.textContent = `Orient: ${ori}`;
        if (ori === (curLayer.orientation ?? 'upright')) o.selected = true;
        oriSel.appendChild(o);
      }
      oriSel.addEventListener('change', () =>
        updateLayer((l) => {
          if (l.kind === 'spriteSheet') l.orientation = oriSel.value as 'upright' | 'floor';
        })
      );
      detCard.append(shSel, oriSel);
      addSliderRow(detCard, 'Delay (s)', curLayer.delay ?? 0, 0, 1, 0.02, (v) => updateLayer((l) => (l.delay = v)));
      addSliderRow(detCard, 'Duration', curLayer.duration, 0.1, 2, 0.02, (v) => updateLayer((l) => {
          if (l.kind !== 'tide') l.duration = v;
        }));
      addSliderRow(detCard, 'Size', curLayer.size, 12, 128, 2, (v) =>
        updateLayer((l) => {
          if (l.kind === 'spriteSheet') l.size = v;
        })
      );
      addSliderRow(detCard, 'Forward', curLayer.offsetForward ?? 0, -20, 56, 1, (v) =>
        updateLayer((l) => {
          if (l.kind === 'spriteSheet') l.offsetForward = v;
        })
      );
      addSliderRow(detCard, 'Height Y', curLayer.offsetY ?? 14, 0, 48, 1, (v) =>
        updateLayer((l) => {
          if (l.kind === 'spriteSheet') l.offsetY = v;
        })
      );
      addSliderRow(detCard, 'Alpha', curLayer.alpha ?? 1, 0.1, 1, 0.05, (v) =>
        updateLayer((l) => {
          if (l.kind === 'spriteSheet') l.alpha = v;
        })
      );
    } else if (curLayer.kind === 'orbs') {
      for (const [label, key, min, max, step] of ORB_SLIDERS) {
        addSliderRow(detCard, label, curLayer[key], min, max, step, (v) =>
          updateLayer((l) => {
            if (l.kind === 'orbs') l[key] = v;
          })
        );
      }
    } else if (curLayer.kind === 'tide') {
      for (const [label, key, min, max, step] of TIDE_SLIDERS) {
        addSliderRow(detCard, label, curLayer[key], min, max, step, (v) =>
          updateLayer((l) => {
            if (l.kind === 'tide') l[key] = v;
          })
        );
      }
    } else if (curLayer.kind === 'ember') {
      const pick = document.createElement('select');
      for (const shape of EMBER_SHAPES) pick.add(new Option(shape, shape, false, shape === curLayer.shape));
      pick.addEventListener('change', () =>
        updateLayer((l) => {
          if (l.kind === 'ember') l.shape = pick.value as EmberShapeKind;
        })
      );
      detCard.appendChild(pick);
      for (const [label, key, min, max, step] of EMBER_SLIDERS) {
        addSliderRow(detCard, label, curLayer[key] ?? 0, min, max, step, (v) =>
          updateLayer((l) => {
            if (l.kind === 'ember') l[key] = v;
          })
        );
      }
    } else if (curLayer.kind === 'light') {
      addSliderRow(detCard, 'Intensity', curLayer.intensity, 10, 260, 5, (v) =>
        updateLayer((l) => {
          if (l.kind === 'light') l.intensity = v;
        })
      );
      addSliderRow(detCard, 'Distance', curLayer.distance, 30, 280, 5, (v) =>
        updateLayer((l) => {
          if (l.kind === 'light') l.distance = v;
        })
      );
      addColorRow(detCard, 'Color', curLayer.color, (hex) =>
        updateLayer((l) => {
          if (l.kind === 'light') l.color = hex;
        })
      );
    }

    if (curLayer.kind === 'orbs' || curLayer.kind === 'tide' || curLayer.kind === 'ember') {
      addColorChips(detCard, (colors) =>
        updateLayer((l) => {
          if (l.kind === 'orbs' || l.kind === 'tide' || l.kind === 'ember') Object.assign(l, { colorHot: undefined }, colors);
        })
      );
      for (const [label, key] of EMBER_COLORS) {
        addColorRow(detCard, label, curLayer[key], (hex) =>
          updateLayer((l) => {
            if (l.kind === 'orbs' || l.kind === 'tide' || l.kind === 'ember') l[key] = hex;
          })
        );
      }
    }

    const delBtn = document.createElement('button');
    delBtn.className = 'small-btn danger';
    delBtn.textContent = 'Delete Layer';
    delBtn.addEventListener('click', () => {
      mutateVfxRecipe(state, (r) => {
        r.layers.splice(state.layerIndex, 1);
      });
      state.layerIndex = Math.max(0, state.layerIndex - 1);
      cb.onChange();
    });
    detCard.appendChild(delBtn);
    root.appendChild(detCard);
  }

  appendRawJsonCard(
    root,
    state,
    () => JSON.stringify(recipe, null, 2),
    (parsed) => {
      mutateVfxRecipe(state, (r) => {
        Object.assign(r, parsed as VfxRecipe);
      });
    },
    cb
  );
}

function appendRawJsonCard(
  root: HTMLElement,
  state: InspectorHostState,
  getText: () => string,
  applyObj: (parsed: unknown) => void,
  cb: InspectorCallbacks
): void {
  const card = document.createElement('div');
  card.className = 'insp-card';
  const head = document.createElement('div');
  head.className = 'insp-head';
  head.innerHTML = '<span>Raw JSON</span>';
  const toggleBtn = document.createElement('button');
  toggleBtn.className = 'small-btn';
  toggleBtn.textContent = state.jsonOpen ? 'Hide' : 'Edit JSON';
  toggleBtn.addEventListener('click', () => {
    state.jsonOpen = !state.jsonOpen;
    cb.onChange();
  });
  head.appendChild(toggleBtn);
  card.appendChild(head);

  if (state.jsonOpen) {
    const area = document.createElement('textarea');
    area.className = 'json-box';
    area.value = getText();
    const applyBtn = document.createElement('button');
    applyBtn.className = 'small-btn';
    applyBtn.textContent = 'Apply JSON';
    applyBtn.addEventListener('click', () => {
      try {
        applyObj(JSON.parse(area.value));
        cb.onChange();
      } catch (err) {
        alert(`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
    card.append(area, applyBtn);
  }
  root.appendChild(card);
}
