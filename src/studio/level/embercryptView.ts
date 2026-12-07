import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { CraftedRoom, setTestRoom } from '../../game/craftedRooms';
import type { GameEngine } from '../../game/engine';
import { createInitialPlayer } from '../../game/engine/helpers';
import { UprightBillboardPool } from '../../game/hd2d/billboardPool';
import { LightingRig } from '../../game/hd2d/lighting';
import { RigAssetBank } from '../../game/hd2d/rigManifest';
import { buildRoom3D, Room3DHandle } from '../../game/hd2d/roomGeometry';
import { SolidPropPool } from '../../game/hd2d/solidProps';
import { ThreeTextureCache } from '../../game/hd2d/textures';
import { CANVAS_H, CANVAS_W, generateRoom, ROOM_COLS, ROOM_ROWS, TILE_SIZE, WORLD_H, WORLD_W } from '../../game/rooms';
import { getSprites } from '../../game/sprites';
import type { BiomeId, Prop, RoomState } from '../../game/types';
import type { Cell, LevelRoom, LevelView } from './levelKit';
import { WAVE_COLORS } from './roomMap';

export const FLOOR_OF_THEME: Record<BiomeId, number> = { crypt: 1, catacombs: 2, sanctum: 3 };

const FOV = 36;
const PITCH = (46 * Math.PI) / 180;
/** How far the game's own camera stands. */
const GAME_DIST = 266;
const MIN_DIST = 130;
const MAX_DIST = 1100;
/** Plain slabs are picked at random, so the preview keeps one set or the floor would change with every edit. */
const PLAIN_SLABS = 6;

/** Shows a room exactly as the game builds it. */
export class EmbercryptView implements LevelView {
  public readonly canvas = document.createElement('canvas');
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1.6, 20, 2600);
  private readonly lighting: LightingRig;
  private readonly cache = new ThreeTextureCache();
  private readonly sprites = getSprites();
  private readonly rigBank = new RigAssetBank();
  private readonly props = new THREE.Group();
  private readonly overlay = new THREE.Group();
  private readonly billboards = new UprightBillboardPool(this.props, 24);
  private readonly solids = new SolidPropPool(this.props);
  private readonly cellGeo = new THREE.PlaneGeometry(TILE_SIZE, TILE_SIZE).rotateX(-Math.PI / 2);
  private readonly spotGeo = new THREE.RingGeometry(4, 6.5, 20).rotateX(-Math.PI / 2);
  private readonly spotMats = WAVE_COLORS.map((color) => new THREE.MeshBasicMaterial({ color, fog: false }));
  private readonly hoverMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthTest: false, fog: false });
  private readonly hover = new THREE.InstancedMesh(this.cellGeo, this.hoverMat, ROOM_COLS * ROOM_ROWS);
  private readonly slabs = Array.from({ length: ROOM_ROWS * ROOM_COLS }, () =>
    Math.max(0, Math.floor(Math.random() * 20) - 14)
  );

  private handle: Room3DHandle | null = null;
  private stale: Room3DHandle | null = null;
  private state: RoomState | null = null;
  private pending: LevelRoom | null = null;
  private roomProps: Prop[] = [];
  private active = false;
  private last = 0;
  private focusX = WORLD_W / 2;
  private focusZ = WORLD_H / 2;
  private dist = MAX_DIST;
  private fitted = true;

  public static async create(): Promise<EmbercryptView> {
    const view = new EmbercryptView();
    await view.rigBank.load().catch((err) => console.warn('Rig asset bank warning:', err));
    return view;
  }

  private constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Brighter than the game's 1.05, standing in for the light the hero carries around.
    this.renderer.toneMappingExposure = 1.5;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new OutputPass());
    this.lighting = new LightingRig(this.scene);
    this.hover.renderOrder = 50;
    this.hover.frustumCulled = false;
    this.hover.count = 0;
    this.scene.add(this.props, this.overlay, this.hover);
  }

  public show(room: LevelRoom): void {
    this.pending = room;
  }

  public highlight(cells: Cell[], bad: boolean): void {
    const at = new THREE.Matrix4();
    cells.forEach(([c, r], i) => this.hover.setMatrixAt(i, at.makeTranslation((c + 0.5) * TILE_SIZE, 1, (r + 0.5) * TILE_SIZE)));
    this.hover.count = cells.length;
    this.hover.instanceMatrix.needsUpdate = true;
    this.hoverMat.color.set(bad ? '#ff5566' : '#ffffff');
  }

  public pick(x: number, y: number): Cell | null {
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2((x / this.canvas.clientWidth) * 2 - 1, 1 - (y / this.canvas.clientHeight) * 2);
    ray.setFromCamera(ndc, this.camera);
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (!hit) return null;
    const c = Math.floor(hit.x / TILE_SIZE);
    const r = Math.floor(hit.z / TILE_SIZE);
    return c >= 0 && r >= 0 && c < ROOM_COLS && r < ROOM_ROWS ? [c, r] : null;
  }

  public pan(dx: number, dy: number): void {
    const perPixel = (2 * this.dist * Math.tan((FOV * Math.PI) / 360)) / Math.max(1, this.canvas.clientHeight);
    this.focusX = THREE.MathUtils.clamp(this.focusX + dx * perPixel, 0, WORLD_W);
    this.focusZ = THREE.MathUtils.clamp(this.focusZ + (dy * perPixel) / Math.sin(PITCH), 0, WORLD_H);
    this.fitted = false;
  }

  public zoom(factor: number): void {
    this.dist = THREE.MathUtils.clamp(this.dist / factor, MIN_DIST, MAX_DIST);
    this.fitted = false;
  }

  public fit(): void {
    this.fitted = true;
    const half = Math.tan((FOV * Math.PI) / 360);
    const forWidth = WORLD_W / 2 / (half * this.camera.aspect) + WORLD_H * 0.2;
    const forHeight = (WORLD_H * Math.sin(PITCH)) / 2 / half + WORLD_H * 0.2;
    this.focusX = WORLD_W / 2;
    this.focusZ = WORLD_H / 2;
    this.dist = Math.min(MAX_DIST, Math.max(forWidth, forHeight));
  }

  public resize(w: number, h: number): void {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.fitted) this.fit();
  }

  public setActive(active: boolean): void {
    if (active && !this.active) requestAnimationFrame(this.frame);
    this.active = active;
  }

  private readonly frame = (now: number): void => {
    if (!this.active) return;
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.pending) this.rebuild(this.pending);
    this.pending = null;
    if (!this.state || !this.handle) return;
    const time = now / 1000;

    this.camera.position.set(this.focusX, Math.sin(PITCH) * this.dist, this.focusZ + Math.cos(PITCH) * this.dist);
    this.camera.lookAt(this.focusX, 0, this.focusZ);
    // The rig reads only these parts of the engine.
    const engine = {
      room: this.state,
      mode: 'playing',
      time,
      player: null,
      pyrePillars: [],
      rollingKegs: [],
      flareRings: [],
      enemies: [],
      props: this.roomProps,
      camX: this.focusX - CANVAS_W / 2,
      camY: this.focusZ - CANVAS_H / 2,
    } as unknown as GameEngine;
    this.lighting.update(engine, this.handle.lightSpots, this.focusX, this.focusZ);
    // Seen from far off, the game's fog would hide the room.
    if (this.scene.fog) (this.scene.fog as THREE.FogExp2).density = 0.00115 * Math.min(1, GAME_DIST / this.dist);
    this.handle.updateDynamicState(true, time, dt);
    this.drawProps(time);
    this.composer.render();
    // Freed only now, so the new room could reuse its shaders.
    if (this.stale) {
      this.scene.remove(this.stale.group);
      this.stale.dispose();
      this.stale = null;
    }
  };

  private rebuild(room: LevelRoom): void {
    // A menu room is built like any other; only the game treats it differently.
    const use = room.use === 'title' ? 'fight' : room.use;
    setTestRoom({ ...room, use } as unknown as CraftedRoom);
    const type = room.use === 'boss' ? 'boss' : room.use === 'safe' ? 'merchant' : 'combat';
    const hero = createInitialPlayer('p1', 0, 'P1', 'wand', 0);
    const made = generateRoom(FLOOR_OF_THEME[room.theme as BiomeId], type === 'boss' ? 3 : 1, type, hero, 0);
    made.room.floorVariants.forEach((row, r) =>
      row.forEach((v, c) => {
        if (v < PLAIN_SLABS) row[c] = this.slabs[r * ROOM_COLS + c];
      })
    );
    this.state = made.room;
    this.roomProps = made.props;
    for (const prop of made.props) prop.lit = true;

    const canvas = () => document.createElement('canvas');
    this.stale = this.handle;
    if (this.stale) this.stale.group.visible = false;
    this.handle = buildRoom3D(made.room, this.sprites, this.cache, canvas(), canvas(), canvas());
    this.scene.add(this.handle.group);

    this.overlay.clear();
    room.waves.forEach((wave, w) => {
      for (const [c, r] of wave.spots) {
        const ring = new THREE.Mesh(this.spotGeo, this.spotMats[w % this.spotMats.length]);
        ring.position.set((c + 0.5) * TILE_SIZE, 0.6, (r + 0.5) * TILE_SIZE);
        this.overlay.add(ring);
      }
    });
  }

  private drawProps(time: number): void {
    this.billboards.beginFrame();
    this.solids.beginFrame();
    for (const prop of this.roomProps) {
      if (prop.kind !== 'torch' && prop.kind !== 'merchant') {
        this.solids.add(prop.kind, prop.x, prop.y);
        continue;
      }
      if (prop.kind === 'merchant') continue;
      const lit = Math.floor(time * 8 + prop.id) % 2;
      const key = prop.kind === 'torch' ? `torch_lit_${lit}` : prop.kind;
      const spec = this.rigBank.getProp(key);
      if (spec) this.billboards.acquire({ ...spec, x: prop.x, z: prop.y });
    }
    this.billboards.endFrame();
    this.solids.endFrame();
  }
}
