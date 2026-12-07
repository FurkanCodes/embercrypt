import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CraftedRoom, setTestRoom } from '../../game/craftedRooms';
import type { GameEngine } from '../../game/engine';
import { createInitialPlayer } from '../../game/engine/helpers';
import { Actor3DPool } from '../../game/hd2d/actor3dPool';
import { UprightBillboardPool } from '../../game/hd2d/billboardPool';
import { GroundShadows } from '../../game/hd2d/groundShadows';
import { LightingRig } from '../../game/hd2d/lighting';
import { FxOverlayPass, PixelActorPass } from '../../game/hd2d/pixelActorPass';
import { RigAssetBank } from '../../game/hd2d/rigManifest';
import { buildRoom3D, Room3DHandle } from '../../game/hd2d/roomGeometry';
import { SolidPropPool } from '../../game/hd2d/solidProps';
import { ThreeTextureCache } from '../../game/hd2d/textures';
import { getThemeArt } from '../../game/hd2d/themeArt';
import { CANVAS_H, CANVAS_W, generateRoom, ROOM_COLS, ROOM_ROWS, TILE_SIZE } from '../../game/rooms';
import { SCENERY } from '../../game/scenery';
import { getSettings } from '../../game/settings';
import { getSprites } from '../../game/sprites';
import type { BiomeId, Player, Prop, PropKind, RoomState, SceneryKind } from '../../game/types';
import { SCENERY_LABELS } from '../level/embercryptKit';
import { FLOOR_OF_THEME } from '../level/embercryptView';
import type { PropEntry, PropKit, PropStage } from './propKit';

const THEMES: { id: BiomeId; label: string }[] = [
  { id: 'crypt', label: 'Crypt' },
  { id: 'catacombs', label: 'Catacombs' },
  { id: 'sanctum', label: 'Sanctum' },
];

/** Props the game places in every theme, with how each is built. */
const COMMON: Record<PropKind, [label: string, made: string]> = {
  crate: ['Crate', '3D shape'],
  barrel: ['Barrel', '3D shape'],
  urn: ['Urn', '3D shape'],
  shrine: ['Shrine', '3D shape'],
  chest: ['Stash Chest', '3D shape'],
  mission_gate: ['Mission Gate', '3D shape'],
  blacksmith: ['Blacksmith Forge', '3D shape + NPC'],
  hub_merchant: ['Merchant Stall', '3D shape + NPC'],
  ember_altar: ['Ember Altar', '3D shape'],
  torch: ['Torch', 'flat sprite'],
  merchant: ['Merchant', '3D character'],
};
const isCommon = (id: string): id is PropKind => id in COMMON;

/** The game camera's tilt and distance. */
const PITCH = (46 * Math.PI) / 180;
const GAME_DIST = 266;
const MIN_DIST = 70;
const MAX_DIST = 800;
/** The row and column the shown props are centred on, well away from the walls. */
const MID_ROW = 18;
const MID_COL = 27;
/** As many rows of props, three tiles apart, as fit between the walls. */
const MAX_LINES = 10;

function entries(theme: string): PropEntry[] {
  const atlas = getThemeArt(theme as BiomeId)!.scenery;
  const scenery = (Object.keys(atlas.rects) as SceneryKind[]).map((id): PropEntry => {
    const def = SCENERY[id];
    const rect = atlas.rects[id]!;
    const icon = document.createElement('canvas');
    icon.width = rect.w * 2;
    icon.height = rect.h * 2;
    const { width, height } = atlas.color;
    icon.getContext('2d')!.drawImage(atlas.color, -Math.round(rect.uv[0] * width), -Math.round((1 - rect.uv[3]) * height));
    const made = atlas.models[id]
      ? 'a model'
      : atlas.solids[id]
        ? 'boxes'
        : def.wall
          ? 'a flat wall piece'
          : 'outline thickness';
    const facts = [
      `${def.tiles} ${def.tiles > 1 ? 'tiles' : 'tile'} wide`,
      def.solid ? 'blocks walking' : 'walk through',
      ...(def.light ? ['gives light'] : []),
    ];
    return { id, label: SCENERY_LABELS[id], made, facts, icon };
  });
  const common = Object.entries(COMMON).map(([id, [label, made]]): PropEntry => ({
    id,
    label,
    made,
    facts: ['in every theme'],
  }));
  return [...scenery, ...common];
}

/** Lays the props out in rows on an open floor, centred on the middle of the room. */
function layOut(ids: string[]): { room: CraftedRoom; width: number; depth: number; midRow: number } {
  const rows = Array.from({ length: ROOM_ROWS }, (_, r) =>
    Array.from({ length: ROOM_COLS }, (_, c) => (r === 0 || r === ROOM_ROWS - 1 || c === 0 || c === ROOM_COLS - 1 ? '#' : '.'))
  );
  const tilesOf = (id: string) =>
    id === 'mission_gate' ? 3 : id === 'blacksmith' || id === 'hub_merchant' || id === 'ember_altar' ? 2 : isCommon(id) ? 1 : SCENERY[id as SceneryKind].tiles;
  const wrap = (budget: number) => {
    const wrapped: string[][] = [[]];
    let used = 0;
    for (const id of ids) {
      const need = tilesOf(id) + 1;
      if (used + need > budget) {
        wrapped.push([]);
        used = 0;
      }
      wrapped[wrapped.length - 1].push(id);
      used += need;
    }
    return wrapped;
  };
  // Short rows while they fit, then longer ones. Past a full room, the rest are left out.
  const lines = ([22, 34].map(wrap).find((w) => w.length <= MAX_LINES) ?? wrap(50)).slice(0, MAX_LINES);
  const span = (lines.length - 1) * 3;
  const first = Math.max(2, Math.min(MID_ROW - Math.floor((lines.length - 1) / 2) * 3, ROOM_ROWS - 3 - span));
  const scenery: [string, number, number][] = [];
  const props: [string, number, number][] = [];
  let width = 0;
  lines.forEach((line, i) => {
    const across = line.reduce((sum, id) => sum + tilesOf(id) + 1, -1);
    width = Math.max(width, across);
    const row = first + i * 3;
    let col = MID_COL - Math.floor(across / 2);
    for (const id of line) {
      if (isCommon(id)) props.push([id, col, row]);
      else {
        // A wall piece needs a stretch of wall to hang on.
        if (SCENERY[id as SceneryKind].wall) for (let c = col; c < col + tilesOf(id); c++) rows[row][c] = '#';
        scenery.push([id, col, row]);
      }
      col += tilesOf(id) + 1;
    }
  });
  const room = { rows: rows.map((r) => r.join('')), scenery, props, waves: [] };
  // A lone prop sits on MID_ROW; a lineup is framed on its own middle.
  const midRow = first + Math.floor((lines.length - 1) / 2) * 3;
  return { room: room as unknown as CraftedRoom, width: width * TILE_SIZE, depth: lines.length * 3 * TILE_SIZE, midRow };
}

class EmbercryptPropStage implements PropStage {
  public readonly canvas = document.createElement('canvas');
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(getSettings().fov, 1.6, 20, 1600);
  private readonly world = new THREE.Group();
  private readonly entities = new THREE.Group();
  private readonly actors = new THREE.Group();
  private readonly fx = new THREE.Group();
  private readonly lighting: LightingRig;
  private readonly cache = new ThreeTextureCache();
  private readonly sprites = getSprites();
  private readonly rigBank = new RigAssetBank();
  private readonly billboards = new UprightBillboardPool(this.entities, 8);
  private readonly solids = new SolidPropPool(this.entities);
  private readonly shadows = new GroundShadows(this.entities);
  private readonly heroes = new Actor3DPool(this.actors);

  private handle: Room3DHandle | null = null;
  private state: RoomState | null = null;
  private roomProps: Prop[] = [];
  private hero: Player | null = null;
  private active = false;
  private focus = { x: 0, z: 0 };
  private size = { width: 0, depth: 0 };
  private dist = GAME_DIST;

  public static async create(): Promise<EmbercryptPropStage> {
    const stage = new EmbercryptPropStage();
    await stage.rigBank.load().catch((err) => console.warn('Rig asset bank warning:', err));
    return stage;
  }

  private constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene.add(this.world, this.entities, this.actors, this.fx);
    this.lighting = new LightingRig(this.scene);
    // The same passes as the game, so what you see here is what you get.
    this.composer = new EffectComposer(this.renderer);
    const actors = new PixelActorPass(this.scene, this.camera, this.world, this.entities, this.actors, this.fx);
    this.composer.addPass(actors);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new FxOverlayPass(actors, this.scene, this.camera, this.world, this.entities, this.actors, this.fx));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(CANVAS_W, CANVAS_H), 0.12, 0.18, 0.92));
    this.composer.addPass(new OutputPass());
    this.heroes.setMeshOutlinesEnabled(false);
  }

  public show(theme: string, ids: string[]): void {
    const { room, width, depth, midRow } = layOut(ids);
    setTestRoom({ ...room, name: 'Prop viewer', theme: theme as BiomeId, use: 'fight' } as CraftedRoom);
    const hero = createInitialPlayer('p1', 0, 'P1', 'wand', 0);
    const made = generateRoom(FLOOR_OF_THEME[theme as BiomeId], 1, 'combat', hero, 0);
    // One plain slab everywhere, so nothing on the floor competes with the prop.
    made.room.floorVariants.forEach((row) => row.fill(0));
    made.room.doors = [];
    this.state = made.room;
    this.roomProps = made.props;
    for (const prop of this.roomProps) prop.lit = true;

    const stale = this.handle;
    const canvas = () => document.createElement('canvas');
    this.handle = buildRoom3D(made.room, this.sprites, this.cache, canvas(), canvas(), canvas());
    this.world.add(this.handle.group);
    if (stale) {
      this.world.remove(stale.group);
      stale.dispose();
    }

    const alone = ids.length === 1;
    this.focus = { x: (MID_COL + (alone ? 0.5 : 0)) * TILE_SIZE, z: (midRow + 0.5) * TILE_SIZE };
    this.size = { width, depth };
    // Beside a lone prop, clear of its widest side.
    this.hero = alone ? Object.assign(hero, { x: this.focus.x + width / 2 + 22, y: this.focus.z }) : null;
    if (this.hero) this.focus.x += 12;
    this.view('close');
  }

  public view(how: 'close' | 'game'): void {
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const wide = (this.size.width + (this.hero ? 90 : 40)) / 2 / (half * this.camera.aspect);
    const tall = (this.size.depth + 60) / 2 / half;
    this.dist = how === 'game' ? GAME_DIST : THREE.MathUtils.clamp(Math.max(wide, tall), 120, MAX_DIST);
  }

  public zoom(factor: number): void {
    this.dist = THREE.MathUtils.clamp(this.dist / factor, MIN_DIST, MAX_DIST);
  }

  public resize(w: number, h: number): void {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.view('close');
  }

  public setActive(active: boolean): void {
    if (active && !this.active) requestAnimationFrame(this.frame);
    this.active = active;
  }

  private readonly frame = (now: number): void => {
    if (!this.active) return;
    requestAnimationFrame(this.frame);
    if (!this.state || !this.handle) return;
    const time = now / 1000;
    const { x, z } = this.focus;
    this.camera.position.set(x, Math.sin(PITCH) * this.dist, z + Math.cos(PITCH) * this.dist);
    this.camera.lookAt(x, 0, z);

    this.billboards.beginFrame();
    this.solids.beginFrame();
    this.shadows.beginFrame();
    this.heroes.beginFrame();
    for (const prop of this.roomProps) {
      if (prop.kind === 'torch') {
        const spec = this.rigBank.getProp(`torch_lit_${Math.floor(time * 8) % 2}`);
        if (spec) this.billboards.acquire({ ...spec, x: prop.x, z: prop.y });
      } else if (prop.kind === 'merchant') {
        this.shadows.add(prop.x, prop.y, 18);
        this.heroes.acquire({ actorId: 'merchant', clipName: 'idle', clipTime: time, time, x: prop.x, z: prop.y, facing: -1 });
      } else {
        this.solids.add(prop.kind, prop.x, prop.y);
        if (prop.kind === 'blacksmith') {
          this.shadows.add(prop.x + 19, prop.y + 3, 18);
          this.heroes.acquire({ actorId: 'blacksmith', clipName: 'idle', clipTime: time, time, x: prop.x + 19, z: prop.y + 3, facing: -1 });
        } else if (prop.kind === 'hub_merchant') {
          this.shadows.add(prop.x - 14, prop.y + 4, 18);
          this.heroes.acquire({ actorId: 'merchant', clipName: 'idle', clipTime: time, time, x: prop.x - 14, z: prop.y + 4, facing: -1 });
        }
      }
    }
    if (this.hero) {
      const { x: hx, y: hz } = this.hero;
      this.shadows.add(hx, hz, 18);
      this.heroes.acquire({ actorId: 'wand', clipName: 'idle', clipTime: time, time, x: hx, z: hz, facing: -1 });
    }
    this.billboards.endFrame();
    this.solids.endFrame();
    this.shadows.endFrame();
    this.heroes.endFrame();

    // The light rig reads only these parts of the engine.
    const engine = {
      room: this.state,
      mode: 'playing',
      time,
      player: this.hero,
      pyrePillars: [],
      rollingKegs: [],
      flareRings: [],
      enemies: [],
      props: this.roomProps,
      camX: x - CANVAS_W / 2,
      camY: z - CANVAS_H / 2,
    } as unknown as GameEngine;
    this.lighting.update(engine, this.handle.lightSpots, x, z);
    // Seen from far off, the game's fog would hide the props.
    if (this.scene.fog) (this.scene.fog as THREE.FogExp2).density = 0.00115 * Math.min(1, GAME_DIST / this.dist);
    this.handle.updateDynamicState(true, time, 1 / 60);
    // PixelActorPass draws the characters itself.
    this.actors.visible = false;
    this.fx.visible = false;
    this.composer.render();
    this.actors.visible = true;
    this.fx.visible = true;
  };
}

export function createEmbercryptProps(): PropKit {
  return { themes: THEMES, entries, createStage: () => EmbercryptPropStage.create() };
}
