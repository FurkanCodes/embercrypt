import { Application, Assets, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import { GameEngine } from './engine';
import { GpuTimer, perf } from './perf';
import { RaycastShadowMap } from './raycastShadow';
import { bakeRoomTextures, BiomeLightSpot } from './renderer/roomBaker';
import { HudRenderer } from './renderer/hudLayer';
import { CanvasTextureCache, SpritePool } from './renderer/spritePool';
import {
  collectActiveLights,
  renderEmissiveCombat,
  renderEntities,
  renderFloorAndGates,
  renderHazards,
  updatePostShaderUniforms,
  WorldPassContext,
} from './renderer/worldPasses';
import { CANVAS_H, CANVAS_W, WORLD_H, WORLD_W } from './rooms';
import { createEmberPostFilter, EmberPostFilterBundle } from './shaders';
import { getSprites, SpriteBank } from './sprites';
import { WeaponId } from './types';

function makeCanvas(width: number, height: number, pixelated = true): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  if (pixelated) ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function makeRadialGlowTexture(): Texture {
  const { canvas, ctx } = makeCanvas(64, 64, false);
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.52)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'linear';
  return tex;
}

function makePixelTexture(): Texture {
  const { canvas, ctx } = makeCanvas(2, 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 2, 2);
  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'nearest';
  return tex;
}

/**
 * Backing-store scale of the WebGL canvas. The art is 480x272 pixel art shown at
 * a whole-number zoom, so rendering the lit/post-processed frame at device
 * resolution only multiplies fill cost. Default 1; `?res=2` restores sharper
 * output on high-DPI displays (useful for comparing against the F3 overlay).
 */
function pickRenderResolution(): number {
  const raw = Number(new URLSearchParams(window.location.search).get('res'));
  if (Number.isFinite(raw) && raw > 0) return Math.min(2, Math.max(0.5, raw));
  return 1;
}

export class PixiGameRenderer {
  private app!: Application;
  private initialized = false;
  private readonly sprites: SpriteBank;
  private cachedRoomVersion = -1;

  private readonly roomAlbedoCanvas: HTMLCanvasElement;
  private readonly roomAlbedoCtx: CanvasRenderingContext2D;
  private readonly roomNormalCanvas: HTMLCanvasElement;
  private readonly roomNormalCtx: CanvasRenderingContext2D;
  private roomAlbedoTex!: Texture;
  private roomNormalTex!: Texture;

  private readonly raycastShadow = new RaycastShadowMap();
  private lightAccumTex!: Texture;

  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly minimapCtx: CanvasRenderingContext2D;
  private minimapTex!: Texture;

  private readonly worldLabelCanvas: HTMLCanvasElement;
  private readonly worldLabelCtx: CanvasRenderingContext2D;
  private worldLabelTex!: Texture;

  private readonly texCache = new CanvasTextureCache();
  private readonly hud = new HudRenderer();
  private readonly paintedPortraits: Partial<Record<WeaponId, Texture>> = {};

  private worldLayer!: Container;
  private worldContent!: Container;
  private emissiveLayer!: Container;
  private emissiveContent!: Container;
  private postFilter!: EmberPostFilterBundle;
  private passCtx!: WorldPassContext;
  private biomeLightSpots: BiomeLightSpot[] = [];

  private cssW = CANVAS_W * 2;
  private cssH = CANVAS_H * 2;
  private zoomScale = 2;
  private resolution = 1;
  private lightCount = 0;
  private gpuTimer: GpuTimer | null = null;

  constructor() {
    this.sprites = getSprites();
    ({ canvas: this.roomAlbedoCanvas, ctx: this.roomAlbedoCtx } = makeCanvas(
      WORLD_W * 2,
      WORLD_H * 2
    ));
    ({ canvas: this.roomNormalCanvas, ctx: this.roomNormalCtx } = makeCanvas(
      WORLD_W * 2,
      WORLD_H * 2
    ));
    ({ canvas: this.minimapCanvas, ctx: this.minimapCtx } = makeCanvas(54, 34));
    ({ canvas: this.worldLabelCanvas, ctx: this.worldLabelCtx } = makeCanvas(CANVAS_W, CANVAS_H));
  }

  public async init(
    canvas: HTMLCanvasElement,
    initialW = CANVAS_W * 2,
    initialH = CANVAS_H * 2
  ): Promise<void> {
    if (this.initialized) return;

    this.cssW = Math.max(CANVAS_W, initialW);
    this.cssH = Math.max(CANVAS_H, initialH);
    this.zoomScale = this.cssW / CANVAS_W;
    const dpr = pickRenderResolution();
    this.resolution = dpr;

    this.app = new Application();
    await this.app.init({
      canvas,
      preference: 'webgl',
      autoStart: false,
      width: this.cssW,
      height: this.cssH,
      backgroundColor: 0x0d0b14,
      resolution: dpr,
      autoDensity: true,
      antialias: false,
    });
    this.app.ticker.stop();
    this.gpuTimer = new GpuTimer((this.app.renderer as unknown as { gl?: unknown }).gl);

    this.roomAlbedoTex = Texture.from(this.roomAlbedoCanvas);
    this.roomAlbedoTex.source.scaleMode = 'nearest';
    this.roomNormalTex = Texture.from(this.roomNormalCanvas);
    this.roomNormalTex.source.scaleMode = 'linear';
    this.lightAccumTex = Texture.from(this.raycastShadow.canvas);
    this.lightAccumTex.source.scaleMode = 'linear';
    this.minimapTex = Texture.from(this.minimapCanvas);
    this.minimapTex.source.scaleMode = 'nearest';
    this.worldLabelTex = Texture.from(this.worldLabelCanvas);
    this.worldLabelTex.source.scaleMode = 'nearest';

    this.worldLayer = new Container();
    this.worldLayer.scale.set(this.zoomScale);
    this.worldLayer.filterArea = new Rectangle(0, 0, this.cssW, this.cssH);

    this.worldContent = new Container();
    this.worldLayer.addChild(this.worldContent);

    const roomBgSprite = new Sprite(this.roomAlbedoTex);
    roomBgSprite.scale.set(0.5);
    this.worldContent.addChild(roomBgSprite);

    const decalGfx = new Graphics();
    this.worldContent.addChild(decalGfx);

    const floorGfx = new Graphics();
    this.worldContent.addChild(floorGfx);

    const hazardContainer = new Container();
    this.worldContent.addChild(hazardContainer);
    const hazardPool = new SpritePool(hazardContainer);

    const entityLayer = new Container();
    entityLayer.sortableChildren = true;
    this.worldContent.addChild(entityLayer);

    const entityShadowGfx = new Graphics();
    entityShadowGfx.zIndex = -10;
    entityLayer.addChild(entityShadowGfx);

    const capeGfx = new Graphics();
    capeGfx.zIndex = -5;
    entityLayer.addChild(capeGfx);

    const entityPool = new SpritePool(entityLayer);

    this.postFilter = createEmberPostFilter(this.roomNormalTex, this.lightAccumTex);
    this.worldLayer.filters = [this.postFilter.filter];

    this.emissiveLayer = new Container();
    this.emissiveLayer.scale.set(this.zoomScale);
    this.emissiveContent = new Container();
    this.emissiveLayer.addChild(this.emissiveContent);

    const glowContainer = new Container();
    this.emissiveContent.addChild(glowContainer);
    const glowPool = new SpritePool(glowContainer);

    const combatGfx = new Graphics();
    this.emissiveContent.addChild(combatGfx);

    const emissiveSprites = new Container();
    this.emissiveContent.addChild(emissiveSprites);
    const emissivePool = new SpritePool(emissiveSprites);

    const worldLabelSprite = new Sprite(this.worldLabelTex);
    this.emissiveLayer.addChild(worldLabelSprite);

    this.hud.init(
      this.cssW,
      this.cssH,
      this.zoomScale,
      dpr,
      this.minimapTex,
      this.texCache.get(this.sprites.heroPortraits.wand)
    );

    this.passCtx = {
      sprites: this.sprites,
      texCache: this.texCache,
      glowTex: makeRadialGlowTexture(),
      pixelTex: makePixelTexture(),
      decalGfx,
      decalSig: { count: -1, firstX: 0, firstY: 0, lastX: 0, lastY: 0, lastR: 0 },
      floorGfx,
      hazardPool,
      entityShadowGfx,
      capeGfx,
      entityPool,
      glowPool,
      combatGfx,
      emissivePool,
      worldLabelCtx: this.worldLabelCtx,
      worldLabelTex: this.worldLabelTex,
      postFilter: this.postFilter,
    };

    this.app.stage.addChild(this.worldLayer, this.emissiveLayer, this.hud.container);
    this.prewarmSpriteTextures();
    this.initialized = true;

    const weaponIds: WeaponId[] = ['wand', 'scattergun', 'lance'];
    void Promise.all(
      weaponIds.map(async (id) => {
        try {
          const tex = await Assets.load<Texture>(`/assets/art/hero-${id}.png`);
          if (tex) {
            tex.source.scaleMode = 'linear';
            this.paintedPortraits[id] = tex;
          }
        } catch {
          // Keep pixel portrait fallback gracefully
        }
      })
    );
  }

  public resize(cssW: number, cssH: number): void {
    this.cssW = Math.max(CANVAS_W, Math.round(cssW));
    this.cssH = Math.max(CANVAS_H, Math.round(cssH));
    this.zoomScale = this.cssW / CANVAS_W;
    if (!this.initialized) return;

    this.app.renderer.resize(this.cssW, this.cssH);
    this.worldLayer.scale.set(this.zoomScale);
    this.worldLayer.filterArea = new Rectangle(0, 0, this.cssW, this.cssH);
    this.emissiveLayer.scale.set(this.zoomScale);
    this.hud.resize(this.cssW, this.cssH, this.zoomScale);
  }

  public render(engine: GameEngine): void {
    if (!this.initialized) return;

    perf.begin('render');
    if (this.cachedRoomVersion !== engine.roomVersion) {
      perf.begin('bake');
      this.biomeLightSpots = bakeRoomTextures(engine.room, this.sprites, {
        albedoCanvas: this.roomAlbedoCanvas,
        albedoCtx: this.roomAlbedoCtx,
        normalCanvas: this.roomNormalCanvas,
        normalCtx: this.roomNormalCtx,
        minimapCanvas: this.minimapCanvas,
        minimapCtx: this.minimapCtx,
        albedoTex: this.roomAlbedoTex,
        normalTex: this.roomNormalTex,
        minimapTex: this.minimapTex,
      });
      this.cachedRoomVersion = engine.roomVersion;
      perf.end('bake');
    }

    let shakeX = 0;
    let shakeY = 0;
    if (engine.shakeTimer > 0) {
      const mag = engine.shakeIntensity * (engine.shakeTimer / 0.25);
      shakeX = (Math.random() - 0.5) * 2 * Math.min(mag, 5);
      shakeY = (Math.random() - 0.5) * 2 * Math.min(mag, 5);
    }

    const ox = Math.round(-(engine.camX - shakeX));
    const oy = Math.round(-(engine.camY - shakeY));

    this.worldContent.position.set(ox, oy);
    this.emissiveContent.position.set(ox, oy);

    perf.begin('lightmap');
    const lights = collectActiveLights(engine, this.biomeLightSpots);
    this.lightCount = lights.length;
    this.raycastShadow.render(-ox, -oy, lights, engine.shadowOccluders);
    this.lightAccumTex.source.update();
    perf.end('lightmap');

    perf.begin('uniforms');
    updatePostShaderUniforms(this.postFilter, engine, -ox, -oy, lights);
    perf.end('uniforms');

    perf.begin('floor+hazard');
    renderFloorAndGates(engine, this.passCtx);
    renderHazards(engine, this.passCtx);
    perf.end('floor+hazard');

    perf.begin('entities');
    renderEntities(engine, this.passCtx);
    perf.end('entities');

    perf.begin('emissive');
    renderEmissiveCombat(engine, this.passCtx, ox, oy);
    perf.end('emissive');

    perf.begin('hud');
    this.hud.render(engine, this.sprites, this.paintedPortraits, this.texCache);
    perf.end('hud');

    perf.begin('pixi.render');
    this.gpuTimer?.begin();
    this.app.render();
    this.gpuTimer?.end();
    perf.end('pixi.render');
    this.gpuTimer?.poll();
    perf.end('render');
  }

  /**
   * Upload every sprite canvas to the GPU during boot. Pixi otherwise uploads a
   * texture the first time it is drawn, so each new enemy, flip or hit-flash
   * variant caused a small hitch during the first minutes of play.
   */
  private prewarmSpriteTextures(): void {
    const textureSystem = (
      this.app.renderer as unknown as { texture?: { initSource?: (source: Texture['source']) => void } }
    ).texture;
    const seen = new Set<unknown>();
    const visit = (value: unknown, depth: number): void => {
      if (!value || typeof value !== 'object' || depth > 5 || seen.has(value)) return;
      seen.add(value);
      if (value instanceof HTMLCanvasElement) {
        const tex = this.texCache.get(value);
        try {
          textureSystem?.initSource?.(tex.source);
        } catch {
          // Upload happens lazily on first draw instead.
        }
        return;
      }
      for (const child of Object.values(value as Record<string, unknown>)) visit(child, depth + 1);
    };
    perf.begin('prewarm');
    visit(this.sprites, 0);
    perf.end('prewarm');
  }

  /** Extra lines for the F3 overlay. */
  public describePerf(engine: GameEngine): string[] {
    const cv = this.app.canvas;
    return [
      `canvas ${cv.width}x${cv.height} px  (css ${this.cssW}x${this.cssH}, res ${this.resolution})`,
      `lights ${this.lightCount}  occluders ${engine.shadowOccluders.length}`,
      `enemies ${engine.enemies.length}  pickups ${engine.pickups.length}  projectiles ${engine.projectiles.length}`,
      `particles ${engine.particles.length}  floatingText ${engine.floatingTexts.length}  decals ${engine.decals.length}`,
      this.gpuTimer?.supported ? 'gpu timer: on' : 'gpu timer: unavailable in this browser',
    ];
  }
}
