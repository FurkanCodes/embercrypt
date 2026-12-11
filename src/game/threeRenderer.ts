import { isDropped, MATERIALS } from './materials';
import { TRAITS } from './traitLooks';
import { getCosmetic } from './cryptMastery';
import { ORB_SHOTS } from './orbShots';
import { getGem } from './skills/gems';
import { gemIcon } from './skills/icons';
import * as THREE from 'three';
import type { Enemy, ProjectileStyle } from './types';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GameEngine } from './engine';
import { isNearView } from './engine/helpers';
import { AnimClipName, collectClipEvents, resolveClip } from './hd2d/animClips';
import { Actor3DPool, renderPlayer3D } from './hd2d/actor3dPool';
import { DamageMarks } from './hd2d/damageMarks';
import { Debris } from './hd2d/debris';
import { GroundShadows } from './hd2d/groundShadows';
import { SolidPropPool } from './hd2d/solidProps';
import { FxOverlayPass, HeroesOnTopPass, PixelActorPass } from './hd2d/pixelActorPass';
import { UnlitFxPool, UprightBillboardPool } from './hd2d/billboardPool';
import { HeroSheetBank, HeroSpriteSheetPool, renderPlayerSpriteOrRig } from './hd2d/heroSheetPool';
import { HudOverlay3D } from './hd2d/hudOverlay';
import { LightingRig } from './hd2d/lighting';
import { FloorLineBatch } from './hd2d/lineBatch';
import { ResolutionGovernor } from './hd2d/resolutionGovernor';
import { EMPOWERED_COLORS } from './hd2d/emberStamps';
import { drawFlight, drawStanding, followWake, Wake } from './hd2d/emberLooks';
import { drawOrbs } from './hd2d/orbRibbons';
import { drawTide } from './hd2d/tideRender';
import { RigPool } from './hd2d/rigAnimator';
import { RigAssetBank } from './hd2d/rigManifest';
import { buildRoom3D, buildShaderKeeperRoom, Room3DHandle } from './hd2d/roomGeometry';
import { ThreeTextureCache } from './hd2d/textures';
import { ShaderVfxPool } from './hd2d/vfxPool';
import { getOrbLayer, getTideLayer, VfxDynamicLight, VfxRecipePlayer } from './hd2d/vfxRecipes';
import { OrbPoint, flightFor, orbPointAt } from './orbFlight';
import { tideStages, waveFront } from './tideFlight';
import { coveredByAuras } from './engine/casting';
import { BLUE_FIRE, PALETTE } from './palette';
import { Element, ELEMENTS, elementColors, tinted } from './elements';
import { perf } from './perf';
import { CANVAS_H, CANVAS_W, enemyDrawScale, TILE_SIZE, WORLD_H, WORLD_W } from './rooms';
import { LAST_STAND } from './balance';
import { SCENERY } from './scenery';
import { getSettings } from './settings';
import { getSprites, SpriteBank } from './sprites';

interface PrevActorClipState {
  minor?: boolean;
  clipName: AnimClipName;
  normT: number;
  rigId: string;
  x: number;
  z: number;
  facing: number;
  aimAngle?: number;
}

interface DeathGhost {
  rigId: string;
  x: number;
  z: number;
  facing: number;
  age: number;
  duration: number;
}

const CAM_PITCH_RAD = (46 * Math.PI) / 180;
const CAM_DIST = 266;
const BASE_ASPECT = CANVAS_W / CANVAS_H;
/** Beyond this the camera starts to see past the far wall toward the horizon. */
const MAX_VERTICAL_FOV = 55;
/**
 * Most pixels the 3D scene renders, whatever the window size; the browser scales
 * the result up and the HUD stays at full resolution. Every pixel is lit by up to
 * 12 lights, so native 4K costs four times as much for little visible gain.
 */
const MAX_SCENE_PIXELS = 1600 * 900;
const BOOST_SCENE_PIXELS = 1280 * 800;
const MIN_SCENE_PIXELS = 854 * 480;
/** Use even-sized scene pixels if that keeps at least this much of the scene's pixels. */
const MIN_EVEN_SHARE = 0.8;
const MAX_BLOOM_W = 640;
const HERO_SHADOW_W = 23;
/** Shadow width for each unit of an enemy's radius. Slimes are so round that they'd hide a smaller one. */
const ENEMY_SHADOW_SCALE = 3.2;
const SLIME_SHADOW_SCALE = 4.5;
/** Pack leaders stand taller than the crowd (scales themselves live in rooms.enemyDrawScale). */

function isRunning(e: Enemy): boolean {
  if (e.asleep) return false;
  if (e.roaming) return true;
  if (e.rushes) return e.stateTimer <= 0;
  if (e.kind === 'bloater') return e.bloaterFuseAt === undefined && e.state === 'chase';
  if (e.state === 'chase' && (e.kind === 'slime' || e.kind === 'mini_slime' || e.kind === 'brute' || e.kind === 'shade' || e.kind === 'bat' || e.kind === 'archer' || e.kind === 'leech')) return true;
  return Math.hypot(e.vx, e.vy) > 6;
}

/** Who a monster faces: in co-op that isn't always our own hero. */
function nearestHero(engine: GameEngine, e: Enemy): { x: number; y: number } {
  let best = engine.player;
  let bestDist = Infinity;
  for (const pl of engine.players) {
    const dist = Math.hypot(pl.x - e.x, pl.y - e.y);
    if (pl.downed || dist >= bestDist) continue;
    best = pl;
    bestDist = dist;
  }
  return best;
}
const ASLEEP_TINT = '#6f7492';
const FLOOR_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function isMenuBgMode(mode: GameEngine['mode']): boolean {
  return (
    mode === 'title' ||
    mode === 'heroes' ||
    mode === 'missions' ||
    mode === 'coop' ||
    mode === 'records' ||
    mode === 'lobby'
  );
}


/** How special weapons' shots look: a streak shape, and its size next to the shot's radius. */
/** Plates in the shell for each hit Ash Skin can still take. */
const ASH_PLATES = 3;

/** Orbs of one strength and element are painted together. */
const ORB_LOOKS: [empowered: boolean, tint: Element | undefined][] = [false, true].flatMap((empowered) =>
  [undefined, ...ELEMENTS].map((tint): [boolean, Element | undefined] => [empowered, tint])
);

/** The shots that are painted as fire, and the effect each is. */
const FIREBALLS: Partial<Record<ProjectileStyle, string>> = Object.fromEntries(
  ORB_SHOTS.map(({ style, flight, tint, empowered }) => [style, tinted(flight, tint, empowered)])
);

const SPECIAL_SHOTS: Partial<Record<ProjectileStyle, { style: number; len: number; width: number; color: string }>> = {
  storm: { style: 2, len: 7, width: 1.8, color: '#7fd8ff' },
  moth: { style: 0, len: 4, width: 3, color: '#ffe9a0' },
  slug: { style: 1, len: 4, width: 2.6, color: '#efe3c4' },
  shell: { style: 3, len: 3.2, width: 2.6, color: '#ff8a3a' },
  flame: { style: 1, len: 4.2, width: 3.2, color: '#ff5a1a' },
  spear: { style: 2, len: 8, width: 2.4, color: '#ffd166' },
  quake: { style: 0, len: 6, width: 4, color: '#ffb347' },
  enemy_arrow: { style: 2, len: 9, width: 1.3, color: '#efe3c4' },
};

export class ThreeHD2DRenderer {
  private readonly sprites: SpriteBank = getSprites();
  private readonly texCache = new ThreeTextureCache();
  private readonly rigBank = new RigAssetBank();
  private readonly heroSheetBank = new HeroSheetBank();
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private readonly governor = new ResolutionGovernor();
  private cssW = CANVAS_W;
  private cssH = CANVAS_H;

  private lighting!: LightingRig;
  private billboardPool!: UprightBillboardPool;
  private rigPool!: RigPool;
  private heroSheetPool!: HeroSpriteSheetPool;
  private actor3dPool!: Actor3DPool;
  private groundShadows!: GroundShadows;
  private solidProps!: SolidPropPool;
  private readonly debris = new Debris();
  private damageMarks!: DamageMarks;
  private fxPool!: UnlitFxPool;
  private vfxPool!: ShaderVfxPool;
  /** Where each serpent shot has been, by its id. */
  private wakes = new Map<number, Wake>();
  private lineBatch!: FloorLineBatch;
  private hudOverlay!: HudOverlay3D;

  private readonly worldGroup = new THREE.Group();
  private readonly entityGroup = new THREE.Group();
  private readonly actor3dGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();

  private readonly floorCanvas: HTMLCanvasElement;
  private readonly normalCanvas: HTMLCanvasElement;
  private readonly minimapCanvas: HTMLCanvasElement;
  private roomHandle: Room3DHandle | null = null;
  private shaderKeeperRooms: Room3DHandle[] = [];
  private cachedRoomVersion = -1;
  private cachedRoomsEntered = -1;
  private readonly brokenShown = new Set<number>();

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly rayHit = new THREE.Vector3();
  private camMargin = { side: CANVAS_W / 2, south: CANVAS_H / 2 };
  private lastCamFocusX = WORLD_W / 2;
  private lastCamFocusZ = WORLD_H / 2;
  private lastRenderTime = performance.now();
  /** The frozen frame is already on screen; a paused game needn't redraw it 30 times a second. */
  private pausedShown = false;
  private readonly shadowLights: Array<{ x: number; z: number; r: number }> = [];
  private shadowLightCount = 0;

  private readonly skyBolts: Array<{ id: number; x: number; z: number; life: number; maxLife: number; color: string }> = [];
  private readonly seenEruptions = new Set<number>();
  private readonly vfxRecipes = new VfxRecipePlayer();
  private readonly prevPlayerClips = new Map<string, PrevActorClipState>();
  private readonly prevEnemyClips = new Map<number, PrevActorClipState>();
  private readonly deathGhosts: DeathGhost[] = [];
  private lastTrackedRoomVersion = -1;

  constructor() {
    this.floorCanvas = document.createElement('canvas');
    this.normalCanvas = document.createElement('canvas');
    this.minimapCanvas = document.createElement('canvas');
  }

  public async init(canvas: HTMLCanvasElement, cssW: number, cssH: number): Promise<void> {
    this.cssW = cssW;
    this.cssH = cssH;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      // The scene renders into the composer's own buffers, so canvas MSAA would only cost fill rate.
      antialias: false,
      stencil: false,
      // Let the browser pick the efficient GPU unless Performance Boost asks for the fast one:
      // forcing the discrete GPU on dual-GPU laptops is a fan-noise machine.
      powerPreference: getSettings().performanceBoost ? 'high-performance' : 'default',
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.add(this.worldGroup, this.entityGroup, this.actor3dGroup, this.fxGroup);

    this.camera = new THREE.PerspectiveCamera(getSettings().fov, cssW / cssH, 20, 1200);
    this.updateProjection();
    this.updateCameraTransform(WORLD_W / 2, WORLD_H / 2);

    this.lighting = new LightingRig(this.scene);
    this.billboardPool = new UprightBillboardPool(this.entityGroup, 72);
    this.rigPool = new RigPool(this.entityGroup, 40);
    this.heroSheetPool = new HeroSpriteSheetPool(this.entityGroup, this.heroSheetBank, 14);
    this.actor3dPool = new Actor3DPool(this.actor3dGroup);
    this.groundShadows = new GroundShadows(this.entityGroup);
    this.solidProps = new SolidPropPool(this.entityGroup);
    this.damageMarks = new DamageMarks(this.entityGroup, this.debris);
    this.fxPool = new UnlitFxPool(this.fxGroup, 260);
    this.vfxPool = new ShaderVfxPool(this.fxGroup);
    this.lineBatch = new FloorLineBatch(this.fxGroup);

    await Promise.all([
      this.rigBank.load().catch((err) => console.warn('Rig asset bank warning:', err)),
      this.heroSheetBank.load().catch((err) => console.warn('Hero sheet load warning:', err)),
      this.vfxPool.loadSheets().catch((err) => console.warn('VFX sheet load warning:', err)),
    ]);

    this.hudOverlay = new HudOverlay3D(canvas.parentElement ?? document.body);

    try {
      const composer = new EffectComposer(this.renderer);
      const { scene, camera, worldGroup, entityGroup, actor3dGroup, fxGroup } = this;
      const actors = new PixelActorPass(scene, camera, worldGroup, entityGroup, actor3dGroup, fxGroup);
      composer.addPass(actors);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new FxOverlayPass(actors, scene, camera, worldGroup, entityGroup, actor3dGroup, fxGroup, this.vfxPool.streakMesh));
      const bloomPass = new UnrealBloomPass(new THREE.Vector2(CANVAS_W, CANVAS_H), 0.12, 0.18, 0.92);
      composer.addPass(bloomPass);
      composer.addPass(new HeroesOnTopPass(actors));
      composer.addPass(new OutputPass());
      this.bloomPass = bloomPass;
      this.composer = composer;
      this.actor3dPool.setMeshOutlinesEnabled(false);
    } catch {
      this.composer = null;
      this.bloomPass = null;
      this.actor3dPool.setMeshOutlinesEnabled(true);
    }
    this.applyQuality();
    this.resize(cssW, cssH);
  }

  private applyQuality(): void {
    const boost = getSettings().performanceBoost;
    this.lighting.setPerformanceBoost(boost);
    // Keep the composer itself on: OutputPass does the tone mapping the art is tuned for.
    if (this.bloomPass) this.bloomPass.enabled = !boost;
  }

  /** Applies saved settings to the running game. Call resize() afterwards if the resolution may have changed. */
  public applySettings(): void {
    if (!this.camera) return;
    this.updateProjection();
    this.applyQuality();
  }

  /**
   * Wide windows see more to the sides. Windows narrower than the base aspect
   * see more vertically, to keep the usual width in view, up to MAX_VERTICAL_FOV.
   */
  private updateProjection(): void {
    const halfTan = Math.tan(THREE.MathUtils.degToRad(getSettings().fov / 2));
    const widen = Math.max(1, BASE_ASPECT / this.camera.aspect);
    const fov = THREE.MathUtils.radToDeg(Math.atan(halfTan * widen)) * 2;
    this.camera.fov = Math.min(MAX_VERTICAL_FOV, fov);
    this.camera.updateProjectionMatrix();

    // Floor visible beside and below the focus point. Using a bit less keeps a hero at the wall on screen and clear of the HUD.
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const halfWidth = CAM_DIST * Math.tan(halfFov) * this.camera.aspect;
    const southReach =
      CAM_DIST * (Math.cos(CAM_PITCH_RAD) - Math.sin(CAM_PITCH_RAD) / Math.tan(CAM_PITCH_RAD + halfFov));
    this.camMargin = {
      side: Math.min(CANVAS_W / 2, halfWidth * 0.8),
      south: Math.min(CANVAS_H / 2, southReach * 0.85),
    };
  }

  public resize(cssW: number, cssH: number): void {
    if (!this.renderer) return;
    this.pausedShown = false;
    this.cssW = cssW;
    this.cssH = cssH;
    this.governor.reset();
    if (this.camera) {
      this.camera.aspect = cssW / cssH;
      this.updateProjection();
    }
    this.applySceneResolution();
    this.hudOverlay?.resize(cssW, cssH, this.windowDpr());
  }

  private windowDpr(): number {
    return Math.min(window.devicePixelRatio || 1, 2);
  }

  private applySceneResolution(): void {
    const { cssW, cssH } = this;
    const boost = getSettings().performanceBoost;
    const dprForPixels = (pixels: number) => Math.sqrt(pixels / (cssW * cssH));
    const screen = this.windowDpr();
    let full = Math.min(screen, dprForPixels(boost ? BOOST_SCENE_PIXELS : MAX_SCENE_PIXELS));
    // Scene pixels that cover a whole number of screen pixels look cleaner, and 4K needs a tenth fewer.
    const even = screen / Math.ceil(screen / full);
    if ((even / full) ** 2 >= MIN_EVEN_SHARE) full = even;
    const sceneDpr = Math.min(full, Math.max(full * this.governor.scale, dprForPixels(MIN_SCENE_PIXELS)));
    this.renderer.setPixelRatio(sceneDpr);
    this.renderer.setSize(cssW, cssH, false);
    if (this.composer) {
      this.composer.setPixelRatio(sceneDpr);
      this.composer.setSize(cssW, cssH);
      const bloomW = Math.min(MAX_BLOOM_W, cssW / 2);
      this.bloomPass?.setSize(Math.max(1, Math.floor(bloomW)), Math.max(1, Math.floor((bloomW * cssH) / cssW)));
    }
  }

  /**
   * Draws one of everything while the page is still loading. Browsers compile a
   * shader the first time it is drawn, which used to freeze the first shot,
   * skill and kill for up to half a second.
   */
  public warmUp(engine: GameEngine): void {
    this.render(engine);
    for (const tex of this.rigBank.textures()) this.renderer.initTexture(tex);

    const x = this.lastCamFocusX;
    const z = this.lastCamFocusZ;
    this.beginEntityFrame();
    const rig = this.rigBank.getRig('skeleton');
    const heroId = engine.player.weaponId;
    this.groundShadows.add(x, z, 18);
    for (const alpha of [1, 0.5]) {
      if (rig) this.rigPool.acquire({ rig, x, z, facing: 1, animTime: 0, moving: false, aimAngle: 0, alpha });
      this.heroSheetPool.acquire({ heroId, clipName: 'attack', clipTime: 0, x, z, facing: 1, alpha });
      this.actor3dPool.acquire({ actorId: heroId, clipName: 'attack', clipTime: 0, time: 0, x, z, facing: 1, alpha });
    }
    this.actor3dPool.addWarmupSet(x, z);
    for (const kind of ['crate', 'barrel', 'urn', 'shrine'] as const) this.solidProps.add(kind, x, z);
    this.drawProp('torch_unlit', x, z, this.sprites.torchUnlit);
    this.billboardPool.acquire({ tex: this.texCache.get(this.sprites.coin), x, z, w: 8, h: 8 });
    for (const tex of [
      this.texCache.glowTexture,
      this.texCache.whiteTexture,
      this.texCache.pixelSparkTexture,
      this.texCache.pixelSmokeTexture,
    ]) {
      for (const additive of [false, true]) this.fxPool.acquire({ tex, x, y: 1, z, w: 4, h: 4, additive });
    }
    this.vfxPool.spawnWarmupSet(x, z);
    this.lineBatch.addSegment(x, 1, z, x + 10, 1, z, '#ffffff');
    this.endEntityFrame();

    // One room of each floor, so reaching a new floor has no art left to draw or shaders to compile.
    if (this.shaderKeeperRooms.length === 0) {
      const area = { seed: 0, start: { x: 0, y: 0 }, pieces: [], rewards: [], nests: [] };
      this.shaderKeeperRooms = (['crypt', 'catacombs', 'sanctum'] as const).flatMap((biome) =>
        [undefined, area].map((kind) => buildShaderKeeperRoom(engine.room, biome, this.sprites, this.texCache, kind))
      );
    }
    const keepers = this.shaderKeeperRooms.map((room) => room.group);
    for (const keeper of keepers) keeper.position.set(x - 32, 0, z - 32);
    this.worldGroup.add(...keepers);
    this.drawScene();
    this.worldGroup.remove(...keepers);

    // Replace the warm-up picture before the browser shows it.
    this.render(engine);
  }

  private updateCameraTransform(focusX: number, focusZ: number): void {
    this.lastCamFocusX = focusX;
    this.lastCamFocusZ = focusZ;
    const offsetY = Math.sin(CAM_PITCH_RAD) * CAM_DIST;
    const offsetZ = Math.cos(CAM_PITCH_RAD) * CAM_DIST;
    this.camera.position.set(focusX, offsetY, focusZ + offsetZ);
    this.camera.lookAt(focusX, 0, focusZ);
    this.camera.updateMatrixWorld();
  }

  public screenToWorld(sx: number, sy: number): { x: number; y: number } {
    if (!this.camera) return { x: WORLD_W / 2, y: WORLD_H / 2 };
    this.ndc.set((sx / CANVAS_W) * 2 - 1, -(sy / CANVAS_H) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(FLOOR_PLANE, this.rayHit);
    return hit ? { x: hit.x, y: hit.z } : { x: this.lastCamFocusX, y: this.lastCamFocusZ };
  }

  public describePerf(engine: GameEngine): string[] {
    const vfx = this.vfxPool?.getActiveCounts() ?? { sheets: 0, streaks: 0, shaders: 0 };
    const draws = this.renderer?.info.render.calls ?? 0;
    const buf = this.renderer?.domElement;
    return [
      `renderer ThreeJS HD-2D Instanced (draws ${draws})  scene ${buf?.width}x${buf?.height}`,
      `rigsReady ${this.rigBank.ready}  pillars ${this.roomHandle?.pillars.length ?? 0}`,
      `enemies ${engine.enemies.length}  proj ${engine.projectiles.length}  particles ${engine.particles.length}  vfxSht ${vfx.sheets} strk ${vfx.streaks} fx ${this.fxPool?.getActiveCount() ?? 0}`,
    ];
  }

  private tickSkyBolts(engine: GameEngine, dt: number): void {
    for (let i = this.skyBolts.length - 1; i >= 0; i--) {
      this.skyBolts[i].life -= dt;
      if (this.skyBolts[i].life <= 0) this.skyBolts.splice(i, 1);
    }
    for (const pil of engine.pyrePillars) {
      if (pil.erupted && !pil.ring && !this.seenEruptions.has(pil.id)) {
        this.seenEruptions.add(pil.id);
        this.skyBolts.push({
          id: pil.id,
          x: pil.x,
          z: pil.y,
          life: 0.18,
          maxLife: 0.18,
          color: pil.empowered ? PALETTE.CYAN : '#ffe066',
        });
      }
    }
    if (this.seenEruptions.size > 64) this.seenEruptions.clear();
  }

  public render(engine: GameEngine): void {
    if (engine.mode === 'paused' && this.pausedShown) return;
    const now = performance.now();
    const frameMs = now - this.lastRenderTime;
    const dt = Math.min(0.05, Math.max(0.001, frameMs / 1000));
    this.lastRenderTime = now;
    engine.camMargin = this.camMargin;
    // Menus run at 30 fps on purpose, which says nothing about the GPU.
    const limit = getSettings().frameLimit;
    const targetMs = limit > 0 ? 1000 / limit : 1000 / 60;
    if (engine.mode === 'playing' && this.governor.sample(frameMs, targetMs)) this.applySceneResolution();

    if (this.cachedRoomVersion !== engine.roomVersion) {
      perf.begin('bake');
      if (this.governor.onRoomChange()) this.applySceneResolution();
      if (this.roomHandle) {
        this.worldGroup.remove(this.roomHandle.group);
        this.roomHandle.dispose();
      }
      this.roomHandle = buildRoom3D(
        engine.room,
        this.sprites,
        this.texCache,
        this.floorCanvas,
        this.normalCanvas,
        this.minimapCanvas
      );
      this.worldGroup.add(this.roomHandle.group);
      // Send an area's floor over now, not bit by bit as the hero reaches it.
      if (engine.room.area) for (const tex of this.roomHandle.textures) this.renderer.initTexture(tex);
      const fresh = this.cachedRoomsEntered !== engine.roomsEntered;
      this.cachedRoomsEntered = engine.roomsEntered;
      if (fresh) {
        this.debris.clear();
        // What was still playing belongs to the room left behind.
        this.vfxRecipes.clear();
        this.brokenShown.clear();
        engine.room.scenery.forEach((item, i) => item.broken && this.brokenShown.add(i));
      }
      this.damageMarks.setRoom(engine.room, this.roomHandle.pillars, fresh);
      this.cachedRoomVersion = engine.roomVersion;
      perf.end('bake');
    }

    let shakeX = 0;
    let shakeZ = 0;
    if (engine.shakeTimer > 0) {
      const mag = engine.shakeIntensity * (engine.shakeTimer / 0.25);
      shakeX = (Math.random() - 0.5) * 2 * Math.min(mag, 5);
      shakeZ = (Math.random() - 0.5) * 2 * Math.min(mag, 5);
    }
    const focusX = engine.camX + CANVAS_W / 2 + shakeX + engine.camKickX;
    const focusZ = engine.camY + CANVAS_H / 2 + shakeZ + engine.camKickY;
    this.updateCameraTransform(focusX, focusZ);

    perf.begin('entities');
    for (let i = 0; i < engine.vfxEvents.length; i++) {
      const ev = engine.vfxEvents[i];
      this.vfxRecipes.spawn(ev.id, ev.x, ev.y, { angle: ev.angle, scale: ev.scale });
      this.damageMarks.onEffect(ev);
    }
    engine.vfxEvents.length = 0;
    this.vfxRecipes.update(dt);
    this.showBrokenScenery(engine);
    this.tickSkyBolts(engine, dt);
    const vfxLights = this.renderSceneEntities(engine, dt);
    perf.end('entities');

    perf.begin('lightmap');
    if (this.roomHandle) {
      this.roomHandle.updateDynamicState(engine.room.gateLocked, engine.time, dt);
      this.roomHandle.updatePillarCutaway(engine.player.x, engine.player.y, dt);
      this.damageMarks.update();
      this.lighting.update(engine, this.roomHandle.lightSpots, focusX, focusZ, vfxLights);
    }
    perf.end('lightmap');

    perf.begin('present');
    this.drawScene();
    this.pausedShown = engine.mode === 'paused';
    perf.end('present');

    perf.begin('hud');
    this.hudOverlay.render(engine, this.sprites, this.minimapCanvas, this.camera);
    perf.end('hud');
  }

  /** Goes by the room itself, so it works the same for the host and guests. */
  private showBrokenScenery(engine: GameEngine): void {
    engine.room.scenery.forEach((item, i) => {
      if (!item.broken || this.brokenShown.has(i)) return;
      this.brokenShown.add(i);
      this.roomHandle?.breakScenery(i);
      this.damageMarks.remove(item.x, item.y);
      const breaks = SCENERY[item.kind].breaks;
      if (breaks) this.debris.smash(breaks.pieces, item.x, item.y - 5, 44);
    });
  }

  private drawScene(): void {
    if (this.composer) {
      // Hide low-res pixel actors & overlay FX during base RenderPass; PixelActorPass & FxOverlayPass render them.
      this.actor3dGroup.visible = false;
      this.fxGroup.visible = false;
      this.composer.render();
      this.actor3dGroup.visible = true;
      this.fxGroup.visible = true;
    } else {
      this.actor3dGroup.visible = true;
      this.fxGroup.visible = true;
      this.renderer.render(this.scene, this.camera);
    }
  }

  private beginEntityFrame(): void {
    this.billboardPool.beginFrame();
    this.rigPool.beginFrame();
    this.heroSheetPool.beginFrame();
    this.actor3dPool.beginFrame();
    this.groundShadows.beginFrame();
    this.solidProps.beginFrame();
    this.fxPool.beginFrame();
    this.vfxPool.beginFrame();
    this.lineBatch.beginFrame();
  }

  private endEntityFrame(): void {
    this.billboardPool.endFrame();
    this.rigPool.endFrame();
    this.heroSheetPool.endFrame();
    this.actor3dPool.endFrame();
    this.groundShadows.endFrame();
    this.solidProps.endFrame();
    this.fxPool.endFrame();
    this.vfxPool.endFrame();
    this.lineBatch.endFrame();
  }

  private addShadowLight(x: number, z: number, r: number): void {
    let slot = this.shadowLights[this.shadowLightCount];
    if (!slot) {
      slot = { x, z, r };
      this.shadowLights.push(slot);
    } else {
      slot.x = x;
      slot.z = z;
      slot.r = r;
    }
    this.shadowLightCount++;
  }

  /** Flying enemies cross pits, where there's no floor to catch a shadow. */
  private drawShadow(engine: GameEngine, x: number, z: number, width: number): void {
    if (engine.room.tiles[Math.floor(z / TILE_SIZE)]?.[Math.floor(x / TILE_SIZE)] === 'chasm') return;
    let bestW = 0;
    let ox = 0;
    let oz = 0;
    for (let i = 0; i < this.shadowLightCount; i++) {
      const l = this.shadowLights[i];
      const dx = x - l.x;
      const dz = z - l.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 3 || dist >= l.r) continue;
      const w = 1 - dist / l.r;
      if (w > bestW) {
        bestW = w;
        const push = w * 4.5;
        ox = (dx / dist) * push;
        oz = (dz / dist) * push;
      }
    }
    this.groundShadows.add(x, z, width, ox, oz);
  }

  private drawProp(
    key: string,
    x: number,
    z: number,
    fallbackCanvas: HTMLCanvasElement,
    rotZ = 0
  ): void {
    const spec = this.rigBank.getProp(key);
    if (spec) {
      this.billboardPool.acquire({
        tex: spec.tex,
        normalTex: spec.normalTex,
        x,
        z,
        w: spec.w,
        h: spec.h,
        rotZ,
      });
    } else {
      this.billboardPool.acquire({
        tex: this.texCache.get(fallbackCanvas),
        x,
        z,
        w: fallbackCanvas.width,
        h: fallbackCanvas.height,
        rotZ,
      });
    }
  }

  private fireClipEventsForActor(
    actorId: string | number,
    map: Map<string | number, PrevActorClipState> | Map<string, PrevActorClipState> | Map<number, PrevActorClipState>,
    rigId: string,
    clipName: AnimClipName,
    normT: number,
    x: number,
    z: number,
    facing: number,
    aimAngle: number | undefined,
    scale = 1,
    minor = false,
    blue = false
  ): void {
    const typedMap = map as Map<string | number, PrevActorClipState>;
    const prev = typedMap.get(actorId);
    const clip = resolveClip(rigId, clipName);
    if (clip?.events && clip.events.length > 0) {
      const prevNorm = !prev || prev.clipName !== clipName ? -0.001 : prev.normT;
      const events = collectClipEvents(clip, prevNorm, normT);
      const vfxAngle = aimAngle ?? (facing < 0 ? Math.PI : 0);
      for (const ev of events) {
        if (ev.type === 'vfx' && ev.id) {
          this.vfxRecipes.spawn(blue ? ev.id + BLUE_FIRE : ev.id, x, z, { angle: vfxAngle, scale });
        }
      }
    }
    typedMap.set(actorId, { clipName, normT, rigId, x, z, facing, aimAngle, minor });
  }

  /** Marks the tomb at the end of a side path until it is plundered. */
  private drawRewardGlow(engine: GameEngine, lights: VfxDynamicLight[]): void {
    for (const item of engine.room.scenery) {
      if (!item.reward || item.broken || !isNearView(engine, item.x, item.y)) continue;
      const size = 88 + Math.sin(engine.time * 2.4) * 10;
      this.fxPool.acquire({
        tex: this.texCache.glowTexture,
        x: item.x,
        y: 0.3,
        z: item.y - 2,
        w: size,
        h: size,
        color: PALETTE.GOLD,
        alpha: 0.42,
        additive: true,
        rotX: -Math.PI / 2,
      });
      lights.push({ x: item.x, y: 24, z: item.y + 12, color: PALETTE.GOLD, intensity: 70, distance: 110 });
    }
  }

  private drawEmberOrbs(engine: GameEngine, lights: VfxDynamicLight[]): void {
    const flight = getOrbLayer();
    if (!flight || engine.emberOrbs.length === 0) return;
    for (const [empowered, tint] of ORB_LOOKS) {
      const orbs = engine.emberOrbs.filter((o) => o.empowered === empowered && o.boost.tint === tint);
      if (orbs.length === 0) continue;
      const colors = tint ? elementColors(tint, empowered) : empowered ? EMPOWERED_COLORS : flight;
      drawOrbs(this.vfxPool, flight, colors, orbs);

      const flying = orbs.filter((o) => o.age >= 0 && o.age < flight.duration);
      if (flying.length === 0) continue;
      const color = colors.colorOuter;
      const at: OrbPoint = { x: 0, y: 0, z: 0 };
      // One light for the lot: every extra one would put out a torch.
      const light: VfxDynamicLight = { x: 0, y: 20, z: 0, color, intensity: 70, distance: 130 };
      for (const o of flying) {
        orbPointAt(flightFor(flight, o.volley), o.index, o.fromX, o.fromY, o.toX, o.toY, o.age, at);
        light.x += at.x / flying.length;
        light.z += at.z / flying.length;
        this.fxPool.acquire({
          tex: this.texCache.glowTexture,
          x: at.x,
          y: 0.3,
          z: at.z,
          w: 30,
          h: 30,
          color,
          alpha: 0.4,
          additive: true,
          rotX: -Math.PI / 2,
        });
      }
      lights.push(light);
    }
  }

  private drawCinderTides(engine: GameEngine, lights: VfxDynamicLight[]): void {
    const flight = getTideLayer();
    if (!flight) return;
    for (const tide of engine.cinderTides) {
      const colors = tide.boost.tint ? elementColors(tide.boost.tint, tide.empowered) : tide.empowered ? EMPOWERED_COLORS : flight;
      drawTide(this.vfxPool, flight, colors, tide);
      if (tide.age >= tideStages(flight, tide.dist).blast) continue;
      const front = waveFront(flight, tide.dist, tide.age, 0);
      lights.push({
        x: tide.x + Math.cos(tide.angle) * front,
        y: 24,
        z: tide.y + Math.sin(tide.angle) * front,
        color: colors.colorOuter,
        intensity: 120,
        distance: 170,
      });
    }
  }

  private renderSceneEntities(engine: GameEngine, dt: number): VfxDynamicLight[] {
    this.beginEntityFrame();

    if (this.lastTrackedRoomVersion !== engine.roomVersion || engine.mode !== 'playing') {
      this.prevEnemyClips.clear();
      if (engine.mode !== 'playing') this.deathGhosts.length = 0;
      this.lastTrackedRoomVersion = engine.roomVersion;
    }

    const vfxLights: VfxDynamicLight[] = [];
    const isMenu = isMenuBgMode(engine.mode);
    const glowTex = this.texCache.glowTexture;
    const whiteTex = this.texCache.whiteTexture;

    // Gather nearby lights so actor ground shadows lean away from flames and dance with them.
    this.shadowLightCount = 0;
    for (const prop of engine.props) {
      if (!isNearView(engine, prop.x, prop.y)) continue;
      if (prop.kind === 'torch' && prop.lit) this.addShadowLight(prop.x, prop.y, 130);
      else if (prop.kind === 'blacksmith') this.addShadowLight(prop.x - 6, prop.y - 2, 120);
      else if (prop.kind === 'hub_merchant') this.addShadowLight(prop.x + 10, prop.y + 2, 95);
      else if (prop.kind === 'ember_altar') this.addShadowLight(prop.x, prop.y, 110);
      else if (prop.kind === 'mission_gate') this.addShadowLight(prop.x, prop.y + 4, 125);
    }
    for (const pil of engine.pyrePillars) {
      if (isNearView(engine, pil.x, pil.y)) this.addShadowLight(pil.x, pil.y, 140);
    }
    if (this.roomHandle) {
      for (const spot of this.roomHandle.lightSpots) {
        if (isNearView(engine, spot.x, spot.y)) this.addShadowLight(spot.x, spot.y, spot.r * 2.5);
      }
    }

    for (const d of engine.decals) {
      this.fxPool.acquire({
        tex: glowTex,
        x: d.x,
        y: 0.08,
        z: d.y,
        w: d.radius * 2.2,
        h: d.radius * 2.2,
        color: d.color,
        alpha: d.alpha * 0.78,
      });
    }

    // Lit torch ground halos + upright normal-mapped pixel props
    const lightPoolR = 52 * engine.player.stats.lightRadiusMult;
    const poolAlpha = engine.player.inLightPool ? 0.36 : 0.18;
    for (const prop of engine.props) {
      if (!isNearView(engine, prop.x, prop.y)) continue;
      if (prop.kind === 'torch') {
        const litIdx = Math.floor(engine.time * 8 + prop.id) % 2;
        this.drawProp(
          prop.lit ? (litIdx === 0 ? 'torch_lit_0' : 'torch_lit_1') : 'torch_unlit',
          prop.x,
          prop.y,
          prop.lit ? this.sprites.torchLit[litIdx] : this.sprites.torchUnlit
        );
        if (prop.lit) {
          if (engine.room.roomType !== 'hub') {
            this.lineBatch.addRing(prop.x, prop.y, lightPoolR, PALETTE.EMBER_BRIGHT, poolAlpha, 0.28, 24);
          }
          const w = litIdx === 0 ? 44 : 46;
          this.fxPool.acquire({
            tex: glowTex,
            x: prop.x,
            y: 0.22,
            z: prop.y,
            w,
            h: w,
            color: PALETTE.EMBER,
            alpha: 0.3 + 0.04 * Math.sin(engine.time * 7 + prop.id),
            additive: true,
            rotX: -Math.PI / 2,
          });
        }
      } else if (prop.kind === 'merchant') {
        this.actor3dPool.acquire({
          actorId: 'merchant',
          clipName: 'idle',
          clipTime: engine.time,
          time: engine.time,
          x: prop.x,
          z: prop.y,
          facing: -1,
        });
        this.drawShadow(engine, prop.x, prop.y, HERO_SHADOW_W);
        this.fxPool.acquire({
          tex: glowTex,
          x: prop.x,
          y: 0.18,
          z: prop.y,
          w: 36,
          h: 36,
          color: '#e0863a',
          alpha: 0.22,
          additive: true,
          rotX: -Math.PI / 2,
        });
      } else if (prop.kind === 'ember_altar') {
        this.solidProps.add('ember_altar', prop.x, prop.y);
        this.fxPool.acquire({
          tex: glowTex,
          x: prop.x,
          y: 0.2,
          z: prop.y + 4,
          w: 54,
          h: 54,
          color: PALETTE.EMBER,
          alpha: 0.26 + 0.05 * Math.sin(engine.time * 4 + prop.id),
          additive: true,
          rotX: -Math.PI / 2,
        });
      } else if (prop.kind === 'hub_merchant') {
        this.solidProps.add('hub_merchant', prop.x, prop.y);
        this.actor3dPool.acquire({
          actorId: 'merchant',
          clipName: 'idle',
          clipTime: engine.time,
          time: engine.time,
          x: prop.x - 14,
          z: prop.y + 4,
          facing: -1,
        });
        this.drawShadow(engine, prop.x - 14, prop.y + 4, HERO_SHADOW_W);
        this.fxPool.acquire({
          tex: glowTex,
          x: prop.x + 10,
          y: 0.2,
          z: prop.y + 2,
          w: 40,
          h: 40,
          color: '#e0863a',
          alpha: 0.24 + 0.03 * Math.sin(engine.time * 5 + prop.id),
          additive: true,
          rotX: -Math.PI / 2,
        });
      } else if (prop.kind === 'blacksmith') {
        this.solidProps.add('blacksmith', prop.x, prop.y);
        this.actor3dPool.acquire({
          actorId: 'blacksmith',
          clipName: 'idle',
          clipTime: engine.time,
          time: engine.time,
          x: prop.x + 19,
          z: prop.y + 3,
          facing: -1,
        });
        this.drawShadow(engine, prop.x + 19, prop.y + 3, HERO_SHADOW_W);
        this.fxPool.acquire({
          tex: glowTex,
          x: prop.x - 6,
          y: 0.2,
          z: prop.y - 2,
          w: 48,
          h: 48,
          color: PALETTE.EMBER,
          alpha: 0.32 + 0.04 * Math.sin(engine.time * 7),
          additive: true,
          rotX: -Math.PI / 2,
        });
        vfxLights.push({
          x: prop.x - 6,
          y: 16,
          z: prop.y - 2,
          color: PALETTE.EMBER,
          intensity: 75 + Math.sin(engine.time * 7) * 5,
          distance: 110,
        });
      } else if (prop.kind === 'chest') {
        this.solidProps.add('chest', prop.x, prop.y);
        this.fxPool.acquire({
          tex: glowTex,
          x: prop.x,
          y: 0.18,
          z: prop.y,
          w: 30,
          h: 30,
          color: '#e0863a',
          alpha: 0.18,
          additive: true,
          rotX: -Math.PI / 2,
        });
      } else if (prop.kind === 'mission_gate') {
        this.solidProps.add('mission_gate', prop.x, prop.y);
        this.fxPool.acquire({
          tex: glowTex,
          x: prop.x,
          y: 0.22,
          z: prop.y + 4,
          w: 60,
          h: 60,
          color: PALETTE.CYAN,
          alpha: 0.28 + 0.06 * Math.sin(engine.time * 3.2),
          additive: true,
          rotX: -Math.PI / 2,
        });
        vfxLights.push({
          x: prop.x,
          y: 22,
          z: prop.y + 4,
          color: PALETTE.CYAN,
          intensity: 85 + Math.sin(engine.time * 3.2) * 8,
          distance: 120,
        });
      } else if (prop.kind === 'shrine') {
        this.solidProps.add('shrine', prop.x, prop.y);
      } else {
        // A small turn that differs per prop, so a row of them shows its sides.
        this.solidProps.add(prop.kind, prop.x, prop.y, ((prop.id * 37) % 9 - 4) * 0.1);
      }
    }

    // A guest still holds the last room's props until the host's first update arrives.
    if (!engine.snapActors) this.debris.watch(engine.props);
    if (engine.mode === 'playing' || engine.role !== 'solo') this.debris.update(engine.room, dt);
    this.debris.draw(this.solidProps, this.fxPool, this.texCache);

    if (isMenu) {
      const brazIdx = Math.floor(engine.time * 7) % 2;
      this.drawProp(
        brazIdx === 0 ? 'brazier_0' : 'brazier_1',
        WORLD_W / 2,
        WORLD_H / 2,
        this.sprites.brazier[brazIdx]
      );
      this.fxPool.acquire({
        tex: glowTex,
        x: WORLD_W / 2,
        y: 0.25,
        z: WORLD_H / 2,
        w: 96 + Math.sin(engine.time * 9) * 8,
        h: 96 + Math.sin(engine.time * 9) * 8,
        color: PALETTE.EMBER_BRIGHT,
        alpha: 0.4,
        additive: true,
        rotX: -Math.PI / 2,
      });
    }

    if (engine.room.area) this.drawRewardGlow(engine, vfxLights);

    // Pickups (XP gems, gold coins, hearts) with floor glow
    for (const item of engine.pickups) {
      if (!isNearView(engine, item.x, item.y)) continue;
      const bobY = 3 + Math.sin(item.bobPhase) * 1.6;
      const material = isDropped(item.kind) ? MATERIALS.find((m) => m.id === item.kind) : undefined;
      const img = isDropped(item.kind)
        ? this.sprites.materialDrops[item.kind]
        : item.kind === 'xp'
          ? this.sprites.xpGem
          : item.kind === 'gold'
            ? this.sprites.coin
            : item.kind === 'gem'
              ? gemIcon(getGem('echo')!)
              : this.sprites.heartFull;
      const glowCol = material
        ? material.color
        : item.kind === 'xp'
          ? PALETTE.CYAN
          : item.kind === 'gold'
            ? PALETTE.GOLD
            : item.kind === 'gem'
              ? '#c9a7ff'
              : PALETTE.CRIMSON;
      // A gem is rare enough to be worth spotting across the room.
      const rare = item.kind === 'gem' || item.kind === 'soul';
      this.fxPool.acquire({
        tex: glowTex,
        x: item.x,
        y: 0.14,
        z: item.y,
        w: rare ? 20 + Math.sin(item.bobPhase) * 3 : 14,
        h: rare ? 20 + Math.sin(item.bobPhase) * 3 : 14,
        color: glowCol,
        alpha: rare ? 0.55 : 0.42,
        additive: true,
        rotX: -Math.PI / 2,
      });
      this.billboardPool.acquire({
        tex: this.texCache.get(img),
        x: item.x,
        y: bobY + (rare ? 6 : 0),
        z: item.y,
        w: img.width * (rare ? 1.5 : 1),
        h: img.height * (rare ? 1.5 : 1),
        castShadow: false,
      });
    }

    // Players (frame-by-frame baked pixel-art hero sprite sheets + hybrid 360° aimed weapons)
    for (const p of engine.players) {
      if (p.extracted) continue;
      const rig = this.rigBank.getRig(p.weaponId);
      const use3D = this.actor3dPool.hasActor(p.weaponId);
      const useSheet = use3D || this.heroSheetBank.hasHero(p.weaponId);
      this.drawShadow(engine, p.x, p.y, HERO_SHADOW_W);

      if (p.downed) {
        if (use3D) {
          renderPlayer3D(this.actor3dPool, p, 'hurt', 0.5, engine.time);
        } else {
          renderPlayerSpriteOrRig(this.heroSheetBank, this.heroSheetPool, this.rigPool, rig, p, 'hurt', undefined, 0.5, engine.time);
        }
        continue;
      }

      // While nothing can hurt them they pulse. They never vanish, or players lose track of them.
      const pulse = p.invulnTimer > 0 && p.dashTimer <= 0 && Math.floor(engine.time * 12) % 2 === 0;

      if (useSheet || rig) {
        let pClipName: AnimClipName = p.moving ? 'run' : 'idle';
        let pNormT = 0;
        if (p.castTimer > 0 && p.castDuration > 0) {
          pClipName = 'cast';
          pNormT = 1 - p.castTimer / p.castDuration;
        } else if (p.dashTimer > 0) {
          pClipName = 'dash';
          pNormT = 1 - p.dashTimer / 0.15;
        } else if (p.attackAnimTimer > 0 && p.attackAnimDuration > 0) {
          pClipName = 'attack';
          pNormT = 1 - p.attackAnimTimer / p.attackAnimDuration;
        } else if (p.flashTimer > 0) {
          pClipName = 'hurt';
          pNormT = 1 - Math.min(1, p.flashTimer / 0.14);
        }
        const pClip = resolveClip(p.weaponId, pClipName);
        if (pClipName === 'idle' || pClipName === 'run') {
          const dur = Math.max(0.1, pClip?.duration ?? 0.5);
          pNormT = ((p.animTime / dur) % 1 + 1) % 1;
        }

        const blue = p.inOverdrive && p.weaponId === 'wand' && pClipName === 'cast';
        this.fireClipEventsForActor(p.id, this.prevPlayerClips, p.weaponId, pClipName, pNormT, p.x, p.y, p.facing, p.aimAngle, 1, false, blue);
        if (use3D) {
          renderPlayer3D(this.actor3dPool, p, pClipName, pNormT, engine.time, pulse);
        } else {
          renderPlayerSpriteOrRig(this.heroSheetBank, this.heroSheetPool, this.rigPool, rig, p, pClipName, pClip, pNormT, engine.time);
        }
      } else {
        const heroSet = this.sprites.heroes[p.weaponId];
        const frameIdx = p.moving ? Math.floor(p.animTime * 8) % heroSet.run.length : Math.floor(p.animTime * 3) % heroSet.idle.length;
        const pair = p.moving ? heroSet.run[frameIdx] : heroSet.idle[frameIdx];
        this.billboardPool.acquire({
          tex: this.texCache.get(p.facing < 0 ? pair.flipped : pair.normal),
          x: p.x,
          y: p.dashTimer > 0 ? 3 : 0,
          z: p.y,
          w: pair.w * 0.6,
          h: pair.h * 0.6,
          flash: p.flashTimer > 0,
        });
      }

      if (p.inOverdrive) {
        this.vfxPool.spawnSigil(p.x, p.y, 22, PALETTE.GOLD, 0.42, engine.time);
      }
      const cos = getCosmetic(p.gear.cosmetic);
      if (cos) {
        const prismCols = ['#ff7b29', '#4deeea', '#8ce9ff'] as const;
        const primary = cos.id === 'prism_sigil' ? prismCols[Math.floor(engine.time * 2) % 3] : cos.color;
        this.vfxPool.spawnSigil(p.x, p.y, cos.radius, primary, 0.36, engine.time * cos.speed);
        if (cos.dualRing) {
          this.vfxPool.spawnSigil(p.x, p.y, cos.radius * 0.72, cos.secondaryColor, 0.28, -engine.time * cos.speed * 1.3);
        }
      }
      if (p.ashSkin > 0) drawStanding(this.vfxPool, 'ash_shell', p.x, p.y, engine.time + 1, { change: { count: p.ashSkin * ASH_PLATES }, lights: vfxLights });
      if (p.aegisTimer > 0) {
        const shieldR = p.radius + 16;
        const aegisCol = p.aegisEmpowered ? PALETTE.EMBER_BRIGHT : PALETTE.CYAN;
        this.vfxPool.spawnSigil(p.x, p.y, shieldR * 1.15, aegisCol, 0.58, engine.time * 1.8);
      }
    }

    for (const [skill, covered] of isMenuBgMode(engine.mode) ? [] : coveredByAuras(engine.players, engine.room.mission?.kind === 'survive')) {
      for (const { hero, boost } of covered) drawStanding(this.vfxPool, tinted(skill.id, boost.tint), hero.x, hero.y, engine.time, { scale: boost.size, lights: vfxLights });
    }

    // Rolling Kegs (spinning barrel billboard)
    for (const keg of engine.rollingKegs) {
      this.drawProp('barrel', keg.x, keg.y, this.sprites.barrel, engine.time * 10);
      drawFlight(this.vfxPool, tinted('keg_flame', keg.boost.tint, keg.empowered), keg.x - Math.sign(keg.vx) * 7, keg.y, Math.atan2(keg.vy, keg.vx), 0.4, 40, engine.time);
    }

    // Enemies & Bosses (6-part articulated pixel rigs + death collapses)
    const aliveEnemyIds = new Set<number>();
    for (const e of engine.enemies) {
      aliveEnemyIds.add(e.id);
      if (!isNearView(engine, e.x, e.y)) {
        // Out of sight it can't be seen to die, so forget it.
        this.prevEnemyClips.delete(e.id);
        continue;
      }
      if (e.state === 'spawning') {
        const progress = 1 - Math.max(0, e.stateTimer / e.spawnDuration);
        const r = Math.max(6, e.radius * (1.4 - progress * 0.35));
        this.vfxPool.spawnSigil(e.x, e.y, r * 1.25, PALETTE.CRIMSON, 0.4 + progress * 0.5, engine.time * 2);
        continue;
      }

      const rigId =
        e.kind === 'boss'
          ? e.bossVariant === 'shade'
            ? 'bossShade'
            : e.bossVariant === 'seraph'
              ? 'bossSeraph'
              : 'bossWarden'
          : e.kind;
      const rig = this.rigBank.getRig(rigId);

      let squash = 1;
      if (e.animTime < 0.18) {
        const t = e.animTime / 0.18;
        squash = t < 0.6 ? 0.65 + (t / 0.6) * 0.47 : 1.12 - ((t - 0.6) / 0.4) * 0.12;
      }
      const pop = enemyDrawScale(e) * squash;
      // A fusing bloater swells toward its burst.
      const bloaterFuse = e.kind === 'bloater' && e.bloaterFuseAt !== undefined ? Math.min(1, Math.max(0, 1 - (e.bloaterFuseAt - engine.time) / 0.6)) : 0;
      const bloaterPop = bloaterFuse > 0 ? 1 + bloaterFuse * 0.55 + Math.sin(engine.time * (10 + bloaterFuse * 30)) * 0.08 * bloaterFuse : 1;
      // Faster and faster white-green flash as the fuse burns down.
      const bloaterTint = bloaterFuse > 0 && Math.floor(engine.time * (6 + bloaterFuse * 16)) % 2 === 0 ? '#eaffb0' : undefined;
      // A leech swells as it drinks.
      const leechPop = e.kind === 'leech' ? 1 + Math.min(0.6, Object.values(e.leechDrankBy ?? {}).reduce((a, b) => a + b, 0) / 60) : 1;
      const isSlime = e.kind === 'slime' || e.kind === 'mini_slime';
      const shadowScale = isSlime ? SLIME_SHADOW_SCALE : ENEMY_SHADOW_SCALE;
      // A mini-boss's drawn scale already IS its radius ratio: scale its shadow once, by radius alone.
      const shadowPop = (e.miniBoss ? squash : pop) * bloaterPop * leechPop;
      this.drawShadow(engine, e.x, e.y, e.radius * shadowScale * shadowPop * (e.isDecoy ? 0.7 : 1));
      const moving = isRunning(e);
      const prey = e.kind === 'boss' ? engine.player : nearestHero(engine, e);
      // Sleepers look off to their own side, not at the hero.
      const aimAngle = e.asleep
        ? e.facing < 0 ? Math.PI * 0.8 : Math.PI * 0.2
        : e.kind === 'skeleton' || e.kind === 'brute' || e.kind === 'boss'
          ? Math.atan2(prey.y - e.y, prey.x - e.x)
          : undefined;

      let eClipName: AnimClipName = moving ? 'run' : 'idle';
      let eNormT = 0;
      if (e.state === 'windup') {
        eClipName = 'windup';
        eNormT = 1 - Math.min(1, Math.max(0, e.stateTimer / Math.max(0.05, e.telegraphDuration || 0.45)));
      } else if (e.state === 'attack') {
        eClipName = 'attack';
        eNormT = 1 - Math.min(1, Math.max(0, e.stateTimer / 0.34));
      } else if (e.flashTimer > 0) {
        eClipName = 'hurt';
        eNormT = 1 - Math.min(1, e.flashTimer / 0.14);
      }
      const eClip = resolveClip(rigId, eClipName);
      if (eClipName === 'idle' || eClipName === 'run') {
        const dur = Math.max(0.1, eClip?.duration ?? 0.5);
        eNormT = ((e.animTime / dur) % 1 + 1) % 1;
      }

      this.fireClipEventsForActor(
        e.id,
        this.prevEnemyClips,
        rigId,
        eClipName,
        eNormT,
        e.x,
        e.y,
        e.facing,
        aimAngle,
        e.kind === 'boss' ? 1.25 : 0.9,
        e.minor
      );

      const enemyAim =
        aimAngle ?? Math.atan2(prey.y - e.y, prey.x - e.x);
      if ((e.elite || e.trait) && !e.asleep) this.lineBatch.addRing(e.x, e.y, e.radius + 5, e.trait ? TRAITS[e.trait].color : PALETTE.GOLD, 0.75, 0.8, 20);
      if (this.actor3dPool.hasActor(rigId)) {
        this.actor3dPool.acquire({
          actorId: rigId,
          clipName: eClipName,
          clipTime: eNormT,
          time: engine.time,
          x: e.x,
          z: e.y,
          facing: e.facing,
          aimAngle: enemyAim,
          flash: e.flashTimer > 0,
          windup: e.state === 'windup',
          popScale: pop * bloaterPop * leechPop,
          alpha: e.isDecoy ? 0.62 : 1,
          tint: e.isDecoy ? PALETTE.VIOLET : bloaterTint ?? (e.asleep ? ASLEEP_TINT : undefined),
        });
      } else if (rig) {
        this.rigPool.acquire({
          rig,
          x: e.x,
          z: e.y,
          facing: e.facing,
          animTime: e.animTime,
          moving,
          clip: eClip,
          clipTime: eNormT,
          aimAngle,
          flash: e.flashTimer > 0,
          windup: e.state === 'windup',
          hover: e.kind === 'shade' || e.kind === 'imp' || (e.kind === 'boss' && e.bossVariant !== 'warden'),
          slimeSquish: isSlime,
          wingsFlap: e.kind === 'imp' || (e.kind === 'boss' && e.bossVariant === 'seraph'),
          popScale: pop * bloaterPop * leechPop,
          alpha: e.isDecoy ? 0.62 : 1,
          tint: e.isDecoy ? PALETTE.VIOLET : bloaterTint,
        });
      }

      if (e.kind === 'archer' && e.state === 'windup') {
        // The aim line, so the shot can be dodged on purpose.
        this.lineBatch.addSegment(e.x, 2, e.y, e.telegraphX, 2, e.telegraphY, '#e83b5b', 0.75);
      }
      if (e.kind === 'leech' && e.leechVictimId !== undefined) {
        const victim = engine.players.find((pl) => pl.id === e.leechVictimId);
        if (victim && Math.hypot(victim.x - e.x, victim.y - e.y) <= LAST_STAND.newMonsters.leech.releaseDist) {
          // Thick wavy tether with ember blobs flowing hero→leech: obvious even in a crowd.
          const tLen = Math.hypot(victim.x - e.x, victim.y - e.y) || 1;
          const ux = (victim.x - e.x) / tLen;
          const uy = (victim.y - e.y) / tLen;
          const px = -uy;
          const py = ux;
          const wavy = (t: number, strand: number) => {
            const off = Math.sin(t * 9 + engine.time * 10 + strand * 2.1) * 6 * Math.sin(t * Math.PI) * (strand === 0 ? 0.4 : 1);
            return { x: e.x + (victim.x - e.x) * t + px * off, y: e.y + (victim.y - e.y) * t + py * off };
          };
          for (const strand of [-1, 0, 1]) {
            let prev = wavy(0, strand);
            for (let s = 1; s <= 5; s++) {
              const pt = wavy(s / 5, strand);
              this.lineBatch.addSegment(prev.x, 3, prev.y, pt.x, 3, pt.y, strand === 0 ? '#ffb347' : '#ff7b29', strand === 0 ? 0.95 : 0.7);
              prev = pt;
            }
          }
          for (let k = 0; k < 3; k++) {
            const t = (engine.time * 0.7 + k / 3) % 1; // flowing victim → leech
            const pt = { x: victim.x + (e.x - victim.x) * t, y: victim.y + (e.y - victim.y) * t };
            this.vfxPool.spawnSigil(pt.x, pt.y, 9, '#ffb347', 0.9, engine.time);
          }
        }
      }
      if (bloaterFuse > 0) {
        // Filled sickly disc (concentric rings) with a thick edge while the fuse burns.
        const blastR = LAST_STAND.newMonsters.bloater.blastRadius;
        for (const rr of [blastR, blastR * 0.82, blastR * 0.64, blastR * 0.46, blastR * 0.28]) {
          this.lineBatch.addRing(e.x, e.y, rr, '#a4e84d', 0.1 + bloaterFuse * 0.14, 0.3, 28);
        }
        this.lineBatch.addRing(e.x, e.y, blastR, '#d8f77a', 0.85, 3.2, 32);
      }
      if (e.slowTimer > 0) {
        // Frost can slow a whole horde, whose rings would hide the fight.
        const small = e.minor || e.soldier;
        this.vfxPool.spawnSigil(e.x, e.y, e.radius + (small ? 1 : 7), PALETTE.CYAN, small ? 0.4 : 0.72, engine.time);
      }
      // The ring shows the bigger ones' element; the HUD puts its sign by every health bar.
      if (e.mark && !e.soldier) this.vfxPool.spawnSigil(e.x, e.y, e.radius + 5, elementColors(e.mark).colorOuter, 0.55, engine.time * 2);
      if (e.kind === 'boss' && e.bossCycleState === 'broken') {
        this.lineBatch.addRing(e.x, e.y, e.radius + 10, PALETTE.CYAN, 0.95, 1.1, 24);
      } else if (e.state === 'windup') {
        const prog = 1 - Math.min(1, Math.max(0, e.stateTimer / Math.max(0.05, e.telegraphDuration || 0.8)));
        if (e.kind === 'boss' && e.telegraphKind === 'channel') {
          const r = e.telegraphRadius ?? 46;
          this.lineBatch.addRing(e.x, e.y, r, PALETTE.GOLD, 0.92, 1.0, 28);
          this.lineBatch.addRing(e.x, e.y, Math.max(8, r * (1 - prog * 0.65)), PALETTE.EMBER_BRIGHT, 0.85, 0.9, 24);
        } else if (e.kind === 'boss' && e.telegraphKind === 'target_ring') {
          const r = e.telegraphRadius ?? 60;
          this.lineBatch.addSegment(e.x, 1.5, e.y, e.telegraphX, 1.5, e.telegraphY, '#ff5c33', 0.65);
          this.lineBatch.addRing(e.telegraphX, e.telegraphY, r, '#ff2640', 0.95, 1.0, 28);
          this.lineBatch.addRing(e.telegraphX, e.telegraphY, Math.max(6, r * prog), '#ff8c42', 0.85, 0.9, 24);
        } else if (e.kind === 'boss' && e.telegraphKind === 'ring') {
          const r = e.telegraphRadius ?? e.radius + 10;
          this.lineBatch.addRing(e.x, e.y, r, '#ff2640', 0.95, 1.0, 28);
          this.lineBatch.addRing(e.x, e.y, Math.max(6, r * prog), '#ff8c42', 0.85, 0.9, 24);
        } else if (e.kind === 'brute' || (e.kind === 'boss' && (e.telegraphKind === 'line' || e.bossPatternIndex % 3 === 2))) {
          this.lineBatch.addSegment(e.x, 1.5, e.y, e.telegraphX, 1.5, e.telegraphY, '#ff2640', 0.9);
          if (e.kind === 'boss') this.lineBatch.addRing(e.telegraphX, e.telegraphY, e.telegraphRadius ?? 44, '#ff5c33', 0.85, 0.9, 22);
        } else {
          this.lineBatch.addRing(e.x, e.y, e.radius + 6, '#ff5c33', 0.9, 0.8, 20);
        }
      }
    }

    // Spawn non-blocking enemy death collapse animations when an enemy dies in combat
    for (const [eid, prev] of this.prevEnemyClips) {
      if (!aliveEnemyIds.has(eid)) {
        this.prevEnemyClips.delete(eid);
        if (engine.mode === 'playing') {
          const deathClip = resolveClip(prev.rigId, 'death');
          const dur = deathClip?.duration ?? 0.36;
          this.deathGhosts.push({
            rigId: prev.rigId,
            x: prev.x,
            z: prev.z,
            facing: prev.facing,
            age: 0,
            duration: dur,
          });
          const deathVfxId =
            prev.minor
              ? prev.rigId === 'slime' || prev.rigId === 'mini_slime' ? 'horde_splat' : 'horde_death'
              : prev.rigId === 'slime' || prev.rigId === 'mini_slime'
              ? 'slime_death'
              : prev.rigId === 'shade' || prev.rigId === 'bossShade'
                ? 'shade_blink_rift'
                : prev.rigId === 'bossSeraph'
                  ? 'seraph_radiant_nova'
                  : 'enemy_death_dissolve';
          this.vfxRecipes.spawn(deathVfxId, prev.x, prev.z, {
            scale: prev.rigId.startsWith('boss') ? 1.5 : 1,
          });
        }
      }
    }

    for (let i = this.deathGhosts.length - 1; i >= 0; i--) {
      const dg = this.deathGhosts[i];
      dg.age += dt;
      if (dg.age >= dg.duration) {
        this.deathGhosts.splice(i, 1);
        continue;
      }
      const rig = this.rigBank.getRig(dg.rigId);
      const deathClip = resolveClip(dg.rigId, 'death');
      if (this.actor3dPool.hasActor(dg.rigId)) {
        this.actor3dPool.acquire({
          actorId: dg.rigId,
          clipName: 'death',
          clipTime: dg.age / Math.max(0.05, dg.duration),
          time: engine.time,
          x: dg.x,
          z: dg.z,
          facing: dg.facing,
        });
      } else if (rig) {
        this.rigPool.acquire({
          rig,
          x: dg.x,
          z: dg.z,
          facing: dg.facing,
          animTime: dg.age,
          moving: false,
          clip: deathClip,
          clipTime: dg.age / Math.max(0.05, dg.duration),
        });
      }
    }

    for (const pil of engine.pyrePillars) {
      const { tint } = pil.boost;
      const color = tint ? elementColors(tint, pil.empowered).colorOuter : pil.empowered ? EMPOWERED_COLORS.colorOuter : PALETTE.EMBER;
      if (pil.ring) {
        // Its spires are an effect of their own; this marks the ground it holds.
        const left = pil.erupted ? Math.min(1, pil.life / 0.5) : 1 - pil.fuse / pil.maxFuse;
        this.vfxPool.spawnSigil(pil.x, pil.y, pil.radius, color, left * 0.35, engine.time * 0.8);
      } else if (!pil.erupted) {
        const full = 1 - pil.fuse / pil.maxFuse;
        this.vfxPool.spawnSigil(pil.x, pil.y, pil.radius * (0.45 + full * 0.55), color, 0.45 + full * 0.3, engine.time * 2.2);
        drawStanding(this.vfxPool, tinted('pyre_pillar_rise', tint, pil.empowered), pil.x, pil.y, engine.time, { change: { radius: pil.radius, hold: full } });
      } else {
        const left = Math.min(1, pil.life / 0.8);
        this.vfxPool.spawnSigil(pil.x, pil.y, pil.radius + 20, color, left * 0.3, engine.time);
        drawStanding(this.vfxPool, tinted('pyre_pillar', tint, pil.empowered), pil.x, pil.y, engine.time + (pil.id % 10), { left });
      }
    }

    this.drawEmberOrbs(engine, vfxLights);
    this.drawCinderTides(engine, vfxLights);

    // Solar Beams (Guildrun Image 5 Sweeping Cyan/White Plasma)
    for (const beam of engine.solarBeams) {
      const ex = beam.originX + Math.cos(beam.angle) * beam.length;
      const ey = beam.originY + Math.sin(beam.angle) * beam.length;
      if (beam.telegraph > 0) {
        this.lineBatch.addSegment(beam.originX, 6, beam.originY, ex, 6, ey, PALETTE.CYAN, 0.75);
      } else {
        const fade = Math.min(1, beam.life * 2);
        this.vfxPool.spawnFloorBeam(
          beam.originX,
          beam.originY,
          beam.angle,
          beam.length,
          beam.width * 2.2,
          '#00e5ff',
          PALETTE.WHITE,
          fade * 0.95,
          engine.time
        );
      }
    }

    // Sky-to-Ground Lightning Strikes & Chain Lightning
    for (const sb of this.skyBolts) {
      const a = Math.max(0, sb.life / sb.maxLife);
      this.vfxPool.spawnSkyBolt(sb.x, sb.z, 130, sb.color, a, engine.time, sb.id);
    }
    for (const arc of engine.lightningArcs) {
      if (arc.points.length < 2) continue;
      const a = arc.life / arc.maxLife;
      for (let i = 0; i < arc.points.length - 1; i++) {
        this.vfxPool.spawnSegmentBolt(
          arc.points[i].x,
          arc.points[i].y,
          arc.points[i + 1].x,
          arc.points[i + 1].y,
          '#2ef2ff',
          a,
          engine.time,
          i + 1
        );
      }
    }

    // Instanced Per-Character Projectile Streaks (1 draw call)
    const wakes = new Map<number, Wake>();
    for (const proj of engine.projectiles) {
      const ang = Math.atan2(proj.vy, proj.vx);
      const ball = proj.style && FIREBALLS[proj.style];
      if (ball !== undefined) {
        // Guests aren't told who threw it, so the nearest hero stands in.
        const flown = Math.min(...engine.players.map((p) => Math.hypot(p.x - proj.x, p.y - proj.y)));
        let wake: Wake | undefined;
        // A serpent's body lies along where its head has been.
        if (proj.style?.endsWith('_serpent')) {
          wake = this.wakes.get(proj.id) ?? [];
          followWake(wake, proj.x, proj.y);
          wakes.set(proj.id, wake);
        }
        // A well turns on the spot it has got to, with no tail to cut short.
        if (proj.style?.endsWith('_well')) drawStanding(this.vfxPool, ball, proj.x, proj.y, engine.time, { scale: proj.radius / 7, lights: vfxLights });
        else drawFlight(this.vfxPool, ball, proj.x, proj.y, ang, proj.radius / 7, flown, engine.time, vfxLights, wake);
        continue;
      }
      let streakLen = proj.radius * 4.5;
      let streakW = proj.radius * 2.2;
      let col: string = proj.color;
      let styleIdx = 3;
      const look = proj.style && SPECIAL_SHOTS[proj.style];
      if (look) {
        styleIdx = look.style;
        streakLen = proj.radius * look.len;
        streakW = proj.radius * look.width;
        col = look.color;
      } else if (proj.style === 'lance') {
        styleIdx = 2;
        streakLen = proj.radius * 7.8;
        streakW = proj.radius * 2.1;
        col = '#4deeea';
      } else if (proj.style === 'scattergun') {
        styleIdx = 1;
        streakLen = proj.radius * 3.8;
        streakW = proj.radius * 2.8;
        col = '#ff7b29';
      } else if (proj.style === 'wand') {
        styleIdx = 0;
        streakLen = proj.radius * 5.2;
        streakW = proj.radius * 2.5;
        col = proj.isCrit ? '#ffe066' : '#ff942e';
      } else if (proj.owner === 'player') {
        styleIdx = 0;
        streakLen = proj.radius * 5.2;
      } else {
        styleIdx = 3;
        streakLen = proj.radius * 3.6;
        col =
          proj.style === 'enemy_shade'
            ? '#9d6bff'
            : proj.style === 'enemy_seraph'
              ? '#ffd166'
              : '#ff1f44';
      }
      this.vfxPool.spawnStreak(
        proj.x - Math.cos(ang) * (streakLen * 0.25),
        8,
        proj.y - Math.sin(ang) * (streakLen * 0.25),
        streakLen,
        streakW,
        ang,
        col,
        0.96,
        styleIdx
      );
    }
    // Shots that are gone are forgotten.
    this.wakes = wakes;

    // Deep Saturated Crimson / Ink-Black Slash Vortices (Guildrun Image 4 style)
    for (const ring of engine.flareRings) {
      const t = 1 - ring.life / ring.maxLife;
      const a = Math.max(0, ring.life / ring.maxLife);
      this.vfxPool.spawnVortex(
        ring.x,
        1.5,
        ring.y,
        ring.maxRadius,
        t,
        '#ff112e',
        '#ff4d24',
        a,
        engine.time
      );
    }
    for (const sw of engine.shockwaves) {
      const p = sw.age / sw.maxAge;
      this.vfxPool.spawnVortex(
        sw.x,
        1.2,
        sw.y,
        sw.maxRadius * 0.9,
        p,
        '#e81430',
        '#ff9436',
        (1 - p) * 0.85,
        engine.time + 0.5
      );
    }

    // Particles
    for (const pt of engine.particles) {
      const a = Math.max(0, pt.life / pt.maxLife) * (pt.kind === 'smoke' ? 0.55 : 0.95);
      const liftY = pt.kind === 'smoke' || pt.kind === 'spark' ? 5 + (1 - pt.life / pt.maxLife) * 10 : 3;
      this.fxPool.acquire({
        tex: whiteTex,
        x: pt.x,
        y: liftY,
        z: pt.y,
        w: Math.max(1.4, pt.size),
        h: Math.max(1.4, pt.size),
        color: pt.color,
        alpha: a,
        additive: pt.kind !== 'smoke' && pt.kind !== 'dust',
        rotX: -0.4,
      });
    }
    for (const m of engine.ambientParticles) {
      const a = Math.max(0, Math.min(1, m.life / m.maxLife)) * 0.65;
      this.fxPool.acquire({
        tex: glowTex,
        x: m.x,
        y: 8 + Math.sin(engine.time * 2 + m.x) * 4,
        z: m.y,
        w: 5,
        h: 5,
        color: m.color,
        alpha: a,
        additive: true,
        rotX: -0.4,
      });
    }

    this.vfxRecipes.render(this.vfxPool, this.fxPool, this.texCache, (l) => vfxLights.push(l), (x, z) => isNearView(engine, x, z));

    this.endEntityFrame();
    return vfxLights;
  }

  public destroy(): void {
    this.vfxRecipes.clear();
    this.hudOverlay?.destroy();
    this.billboardPool?.dispose();
    this.solidProps?.dispose();
    this.damageMarks?.dispose();
    this.rigPool?.dispose();
    this.rigBank.dispose();
    this.heroSheetPool?.dispose();
    this.heroSheetBank.dispose();
    this.actor3dPool?.dispose();
    this.groundShadows?.dispose();
    this.fxPool?.dispose();
    this.vfxPool?.dispose();
    this.lineBatch?.dispose();
    this.roomHandle?.dispose();
    for (const room of this.shaderKeeperRooms) room.dispose();
    this.texCache.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();
  }
}
