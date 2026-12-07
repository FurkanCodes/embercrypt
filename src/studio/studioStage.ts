import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { AnimClipName, collectClipEvents, resolveClip } from '../game/hd2d/animClips';
import { UnlitFxPool, UprightBillboardPool } from '../game/hd2d/billboardPool';
import { HeroSheetBank, HeroSpriteSheetPool } from '../game/hd2d/heroSheetPool';
import { drawOrbPaths } from '../game/hd2d/orbRibbons';
import { RigPool } from '../game/hd2d/rigAnimator';
import { RigAssetBank } from '../game/hd2d/rigManifest';
import { ThreeTextureCache } from '../game/hd2d/textures';
import { ShaderVfxPool } from '../game/hd2d/vfxPool';
import { drawFlight } from '../game/hd2d/emberLooks';
import { getVfxRecipe, renderRecipeAtTime, VfxDynamicLight } from '../game/hd2d/vfxRecipes';
import { tideStages } from '../game/tideFlight';
import { BIOMES, BLUE_FIRE, PALETTE } from '../game/palette';
import { getSprites, SpriteBank } from '../game/sprites';
import { BiomeId } from '../game/types';

export interface StudioPreviewState {
  tab: 'anim' | 'vfx';
  rigId: string;
  clipName: AnimClipName;
  recipeId: string;
  biome: BiomeId;
  timeSec: number;
  showGrid: boolean;
  showDummy: boolean;
  dummyDist: number;
  /** How much further away the camera is. */
  zoom: number;
  /** Cinder Tide plays next to the effect. */
  compare: boolean;
}

/** What every effect should look as rich as. */
export const BENCHMARK = 'cinder_tide';

/** How fast a shot flies in before its blast, like the Fireball. */
const SHOT_SPEED = 165;

/** How long the shot before an effect is in the air. */
export const flightTime = (recipeId: string, dist: number): number => (getVfxRecipe(recipeId)?.arrives ? dist / SHOT_SPEED : 0);

const CAM_FOV = 36;
const CAM_PITCH_RAD = (46 * Math.PI) / 180;
const CAM_DIST = 175;
const STAGE_W = 480;
const STAGE_H = 300;
const THUMB = { width: 200, height: 150 };

const STAGE_BIOME_MOOD: Record<BiomeId, { bg: number; hemiSky: number; hemiGround: number; dir: number }> = {
  crypt: { bg: 0x090713, hemiSky: 0x5c5385, hemiGround: 0x120d1c, dir: 0xd8c8ff },
  catacombs: { bg: 0x071318, hemiSky: 0x45808f, hemiGround: 0x0b161b, dir: 0x9cf0f5 },
  sanctum: { bg: 0x16090c, hemiSky: 0x8c5646, hemiGround: 0x1a0b0e, dir: 0xffc694 },
};

export class StudioStage {
  private readonly sprites: SpriteBank = getSprites();
  private readonly texCache = new ThreeTextureCache();
  public readonly rigBank = new RigAssetBank();
  private readonly heroSheetBank = new HeroSheetBank();

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer | null = null;

  private readonly worldGroup = new THREE.Group();
  private readonly entityGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();
  private readonly gridHelper: THREE.GridHelper;

  private readonly billboardPool: UprightBillboardPool;
  private readonly rigPool: RigPool;
  private readonly heroSheetPool: HeroSpriteSheetPool;
  private readonly fxPool: UnlitFxPool;
  private readonly vfxPool: ShaderVfxPool;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly ambientLight: THREE.AmbientLight;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly torchLights: THREE.PointLight[] = [];
  private readonly dynamicLights: THREE.PointLight[] = [];

  private floorMesh: THREE.Mesh | null = null;
  private floorTex: THREE.CanvasTexture | null = null;
  private floorNormTex: THREE.CanvasTexture | null = null;
  private builtBiome: BiomeId | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.add(this.worldGroup, this.entityGroup, this.fxGroup);

    const offsetY = Math.sin(CAM_PITCH_RAD) * CAM_DIST;
    const offsetZ = Math.cos(CAM_PITCH_RAD) * CAM_DIST;
    this.camera = new THREE.PerspectiveCamera(CAM_FOV, 16 / 10, 10, 900);
    this.camera.position.set(14, offsetY, offsetZ);
    this.camera.lookAt(14, 4, 0);

    this.ambientLight = new THREE.AmbientLight(0x887eb8, 0.36);
    this.hemiLight = new THREE.HemisphereLight(0x5c5385, 0x120d1c, 0.74);
    this.dirLight = new THREE.DirectionalLight(0xd8c8ff, 0.5);
    this.dirLight.position.set(-55, 130, -45);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.scene.add(this.ambientLight, this.hemiLight, this.dirLight);

    for (let i = 0; i < 2; i++) {
      const tl = new THREE.PointLight(PALETTE.EMBER, 85, 145, 1.0);
      tl.position.set(i === 0 ? -52 : 76, 18, -30);
      this.scene.add(tl);
      this.torchLights.push(tl);
    }
    for (let i = 0; i < 4; i++) {
      const dl = new THREE.PointLight(0xffffff, 0, 160, 1.0);
      this.scene.add(dl);
      this.dynamicLights.push(dl);
    }

    this.gridHelper = new THREE.GridHelper(320, 20, 0x4deeea, 0x2c2640);
    this.gridHelper.position.set(0, 0.16, 0);
    (this.gridHelper.material as THREE.Material).opacity = 0.28;
    (this.gridHelper.material as THREE.Material).transparent = true;
    this.worldGroup.add(this.gridHelper);

    this.billboardPool = new UprightBillboardPool(this.entityGroup, 24);
    this.rigPool = new RigPool(this.entityGroup, 16);
    this.heroSheetPool = new HeroSpriteSheetPool(this.entityGroup, this.heroSheetBank, 8);
    this.fxPool = new UnlitFxPool(this.fxGroup, 160);
    this.vfxPool = new ShaderVfxPool(this.fxGroup);

    try {
      const composer = new EffectComposer(this.renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(STAGE_W, STAGE_H), 0.12, 0.18, 0.92));
      composer.addPass(new OutputPass());
      this.composer = composer;
    } catch {
      this.composer = null;
    }
  }

  public async init(): Promise<void> {
    await Promise.all([
      this.rigBank.load(),
      this.heroSheetBank.load().catch((err) => console.warn('Hero sheet load warning:', err)),
      this.vfxPool.loadSheets().catch((err) => console.warn('VFX sheet load warning:', err)),
    ]);
    this.resize(STAGE_W, STAGE_H);
  }

  public resize(cssW: number, cssH: number): void {
    const w = Math.max(320, Math.round(cssW));
    const h = Math.max(200, Math.round(cssH));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.composer.setSize(w, h);
    }
  }

  private ensureBiomeStage(biome: BiomeId): void {
    if (this.builtBiome === biome) return;
    this.builtBiome = biome;
    const mood = STAGE_BIOME_MOOD[biome];
    this.scene.background = new THREE.Color(mood.bg);
    this.scene.fog = new THREE.FogExp2(mood.bg, 0.0012);
    this.hemiLight.color.setHex(mood.hemiSky);
    this.hemiLight.groundColor.setHex(mood.hemiGround);
    this.dirLight.color.setHex(mood.dir);

    if (this.floorMesh) {
      this.worldGroup.remove(this.floorMesh);
      this.floorMesh.geometry.dispose();
      (this.floorMesh.material as THREE.Material).dispose();
      this.floorTex?.dispose();
      this.floorNormTex?.dispose();
    }

    const cols = 14;
    const rows = 10;
    const fc = document.createElement('canvas');
    const nc = document.createElement('canvas');
    fc.width = cols * 32;
    fc.height = rows * 32;
    nc.width = cols * 32;
    nc.height = rows * 32;
    const fctx = fc.getContext('2d')!;
    const nctx = nc.getContext('2d')!;
    const floorTiles = this.sprites.biomeFloorTiles[biome];
    const normTiles = this.sprites.biomeFloorNormals[biome];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const v = (r * 7 + c * 13) % floorTiles.length;
        fctx.drawImage(floorTiles[v], c * 32, r * 32);
        nctx.drawImage(normTiles[v], c * 32, r * 32);
      }
    }
    const wallRow = this.sprites.biomeWallTile[biome];
    const wallNorm = this.sprites.biomeWallNormal[biome];
    for (let c = 0; c < cols; c++) {
      fctx.drawImage(wallRow, c * 32, 0);
      nctx.drawImage(wallNorm, c * 32, 0);
    }
    if (biome === 'crypt') {
      const bp = BIOMES.crypt;
      fctx.fillStyle = bp.carpetA;
      fctx.fillRect(0, rows * 16 - 24, fc.width, 48);
      fctx.fillStyle = bp.carpetB;
      fctx.fillRect(0, rows * 16 - 16, fc.width, 32);
    }

    this.floorTex = new THREE.CanvasTexture(fc);
    this.floorTex.magFilter = THREE.NearestFilter;
    this.floorTex.minFilter = THREE.NearestFilter;
    this.floorTex.colorSpace = THREE.SRGBColorSpace;
    this.floorNormTex = new THREE.CanvasTexture(nc);
    this.floorNormTex.magFilter = THREE.NearestFilter;
    this.floorNormTex.minFilter = THREE.NearestFilter;
    this.floorNormTex.colorSpace = THREE.NoColorSpace;

    const geo = new THREE.PlaneGeometry(cols * 16, rows * 16);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      map: this.floorTex,
      normalMap: this.floorNormTex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.85,
      metalness: 0.05,
    });
    this.floorMesh = new THREE.Mesh(geo, mat);
    this.floorMesh.receiveShadow = true;
    this.worldGroup.add(this.floorMesh);
  }

  public renderFrame(state: StudioPreviewState): { duration: number; firedVfx: string[] } {
    this.ensureBiomeStage(state.biome);
    this.gridHelper.visible = state.showGrid;

    this.billboardPool.beginFrame();
    this.rigPool.beginFrame();
    this.heroSheetPool.beginFrame();
    this.fxPool.beginFrame();
    this.vfxPool.beginFrame();

    const firedVfx: string[] = [];
    const glowTex = this.texCache.glowTexture;

    // Two flanking pixel torches for warm chiaroscuro studio depth
    const torchIdx = Math.floor(state.timeSec * 8) % 2;
    const torchSpec = this.rigBank.getProp(torchIdx === 0 ? 'torch_lit_0' : 'torch_lit_1');
    for (const tx of [-52, 76]) {
      if (torchSpec) {
        this.billboardPool.acquire({
          tex: torchSpec.tex,
          normalTex: torchSpec.normalTex,
          x: tx,
          z: -30,
          w: torchSpec.w,
          h: torchSpec.h,
        });
      }
      this.fxPool.acquire({
        tex: glowTex,
        x: tx,
        y: 0.2,
        z: -30,
        w: 44,
        h: 44,
        color: PALETTE.EMBER,
        alpha: 0.34,
        additive: true,
        rotX: -Math.PI / 2,
      });
    }

    this.camera.position.set(14, Math.sin(CAM_PITCH_RAD) * CAM_DIST * state.zoom, Math.cos(CAM_PITCH_RAD) * CAM_DIST * state.zoom);
    let duration = 0.6;
    const vfxLights: VfxDynamicLight[] = [];
    const isTravelling =
      state.tab === 'vfx' && (getVfxRecipe(state.recipeId)?.arrives || getVfxRecipe(state.recipeId)?.layers.some((l) => l.kind === 'orbs' || l.kind === 'tide'));
    // Effects that travel need both ends of the trip in view.
    const side = state.compare ? -95 : 0;
    const actorX = side + (getVfxRecipe(state.recipeId)?.arrives && state.tab === 'vfx' && state.dummyDist ? 40 - state.dummyDist : isTravelling ? 14 - state.dummyDist / 2 : state.showDummy ? -10 : 0);
    const dummyX = actorX + state.dummyDist;
    let dummyHitFlash = false;

    if (state.tab === 'anim') {
      const clip = resolveClip(state.rigId, state.clipName);
      duration = Math.max(0.08, clip?.duration ?? 0.5);
      const normT = clip?.loop
        ? ((state.timeSec / duration) % 1 + 1) % 1
        : Math.max(0, Math.min(1, state.timeSec / duration));
      const elapsedInClip = normT * duration;

      const rig = this.rigBank.getRig(state.rigId);
      const useSheet = this.heroSheetBank.hasHero(state.rigId);
      if (useSheet || rig) {
        this.fxPool.acquire({
          tex: glowTex,
          x: actorX,
          y: 0.12,
          z: 0,
          w: 22,
          h: 12,
          color: 0x05040a,
          alpha: 0.65,
        });
        if ((state.clipName === 'attack' || state.clipName === 'cast') && normT >= 0.22 && normT <= 0.52) {
          if (useSheet) {
            this.heroSheetPool.acquire({
              heroId: state.rigId,
              clipName: state.clipName,
              clipTime: Math.max(0, normT - 0.11),
              x: actorX - 1.5,
              z: 0,
              facing: 1,
              alpha: 0.34,
              tint: '#ffb35c',
            });
          } else if (rig) {
            this.rigPool.acquire({
              rig,
              x: actorX - 1.5,
              z: 0,
              facing: 1,
              animTime: state.timeSec,
              moving: false,
              clip,
              clipTime: Math.max(0, normT - 0.11),
              aimAngle: 0,
              alpha: 0.34,
              tint: '#ffb35c',
            });
          }
        }
        if (useSheet) {
          this.heroSheetPool.acquire({
            heroId: state.rigId,
            clipName: state.clipName,
            clipTime: normT,
            x: actorX,
            z: 0,
            facing: 1,
            aimAngle: 0,
            weaponSpec: rig?.parts.weapon,
            overdrive: false,
          });
        } else if (rig) {
          this.rigPool.acquire({
            rig,
            x: actorX,
            z: 0,
            facing: 1,
            animTime: state.timeSec,
            moving: state.clipName === 'run',
            clip,
            clipTime: normT,
            aimAngle: 0,
            overdrive: false,
          });
        }
      }

      if (clip?.events) {
        const eventsPast = collectClipEvents(clip, -0.001, normT);
        for (const ev of eventsPast) {
          if (ev.type === 'hitFrame' && normT - ev.t < 0.25) {
            dummyHitFlash = true;
          }
          if (ev.type === 'vfx' && ev.id) {
            firedVfx.push(ev.id);
            const recipe = getVfxRecipe(ev.id);
            if (recipe) {
              const localElapsed = elapsedInClip - ev.t * duration;
              renderRecipeAtTime(
                recipe,
                localElapsed,
                actorX,
                0,
                0,
                1,
                this.vfxPool,
                this.fxPool,
                this.texCache,
                (l) => vfxLights.push(l)
              );
            }
          }
        }
      }
    } else {
      const recipe = getVfxRecipe(state.recipeId);
      const flight = flightTime(state.recipeId, state.dummyDist);
      duration = flight + Math.max(0.1, recipe?.duration ?? 0.5);
      const heroRig = this.rigBank.getRig(state.rigId);
      if (this.heroSheetBank.hasHero(state.rigId)) {
        const idleDur = resolveClip(state.rigId, 'idle')?.duration ?? 0.6;
        this.heroSheetPool.acquire({
          heroId: state.rigId,
          clipName: 'idle',
          clipTime: ((state.timeSec / idleDur) % 1 + 1) % 1,
          x: actorX,
          z: 0,
          facing: 1,
          aimAngle: 0,
          weaponSpec: heroRig?.parts.weapon,
        });
      } else if (heroRig) {
        this.rigPool.acquire({
          rig: heroRig,
          x: actorX,
          z: 0,
          facing: 1,
          animTime: state.timeSec,
          moving: false,
          aimAngle: 0,
        });
      }
      const tide = state.compare && getVfxRecipe(BENCHMARK);
      if (tide) {
        duration = Math.max(duration, tide.duration);
        renderRecipeAtTime(tide, state.timeSec, 50, 0, 0, 1, this.vfxPool, this.fxPool, this.texCache, (l) => vfxLights.push(l), 80);
      }
      if (recipe) {
        const elapsed = recipe.loop
          ? state.timeSec
          : Math.max(0, state.timeSec);
        if (recipe.arrives && elapsed < flight) {
          const id = state.recipeId.endsWith(BLUE_FIRE) ? recipe.arrives + BLUE_FIRE : recipe.arrives;
          drawFlight(this.vfxPool, id, actorX + elapsed * SHOT_SPEED, 0, 0, 1, elapsed * SHOT_SPEED, elapsed, vfxLights);
        }
        renderRecipeAtTime(
          recipe,
          elapsed - flight,
          recipe.arrives ? dummyX : actorX,
          0,
          0,
          1,
          this.vfxPool,
          this.fxPool,
          this.texCache,
          (l) => vfxLights.push(l),
          state.dummyDist
        );
        if (state.showGrid) {
          for (const layer of recipe.layers) {
            if (layer.kind === 'orbs') drawOrbPaths(this.vfxPool, layer, state.dummyDist, actorX);
          }
        }
        const orbs = recipe.layers.find((l) => l.kind === 'orbs');
        const tide = recipe.layers.find((l) => l.kind === 'tide');
        let hitAt = recipe.arrives ? flight : 0.08;
        let hitEnd = recipe.arrives ? flight + 0.15 : duration * 0.55;
        if (orbs) {
          hitAt = (orbs.delay ?? 0) + orbs.duration;
          hitEnd = hitAt + orbs.stagger * orbs.count;
        } else if (tide) {
          hitAt = (tide.delay ?? 0) + tideStages(tide, state.dummyDist).blast;
          hitEnd = hitAt + 0.12;
        }
        if (elapsed > hitAt && elapsed < hitEnd) {
          dummyHitFlash = true;
        }
      }
    }

    if (state.showDummy) {
      const dummyRig = this.rigBank.getRig('skeleton');
      if (dummyRig) {
        this.fxPool.acquire({
          tex: glowTex,
          x: dummyX,
          y: 0.12,
          z: 0,
          w: 18,
          h: 10,
          color: 0x05040a,
          alpha: 0.6,
        });
        this.rigPool.acquire({
          rig: dummyRig,
          x: dummyX,
          z: 0,
          facing: -1,
          animTime: state.timeSec,
          moving: false,
          flash: dummyHitFlash,
          aimAngle: Math.PI,
        });
      }
    }

    for (let i = 0; i < this.dynamicLights.length; i++) {
      const src = vfxLights[i];
      const dst = this.dynamicLights[i];
      if (src) {
        dst.position.set(src.x, src.y, src.z);
        dst.color.set(src.color);
        dst.intensity = src.intensity;
        dst.distance = src.distance;
      } else {
        dst.intensity = 0;
      }
    }

    this.billboardPool.endFrame();
    this.rigPool.endFrame();
    this.heroSheetPool.endFrame();
    this.fxPool.endFrame();
    this.vfxPool.endFrame();

    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);

    return { duration, firedVfx };
  }

  /** A small picture of an effect at its fullest. */
  public pictureOf(recipeId: string, state: StudioPreviewState): string {
    const recipe = getVfxRecipe(recipeId);
    if (!recipe) return '';
    const travels = recipe.layers.some((l) => l.kind === 'orbs' || l.kind === 'tide');
    const still = recipe.layers.every((l) => l.kind !== 'ember' || l.hold === undefined);
    const timeSec = travels || recipe.duration < 0.4 ? recipe.duration * 0.4 : still ? Math.min(0.2, recipe.duration * 0.4) : 1.4;
    const { width: w, height: h } = THUMB;
    const prevW = this.canvas.clientWidth || STAGE_W;
    const prevH = this.canvas.clientHeight || STAGE_H;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(1);
    this.composer?.setSize(w, h);
    this.renderFrame({ ...state, tab: 'vfx', recipeId, timeSec, showGrid: false, showDummy: false, compare: false, dummyDist: recipe.arrives ? 0 : 60, zoom: 0.8 });
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    out.getContext('2d')!.drawImage(this.canvas, 0, 0, w, h);
    this.resize(prevW, prevH);
    return out.toDataURL('image/jpeg', 0.85);
  }

  /** Several effects at once, each on a stage of its own. Returns how many stand in a row. */
  public renderSideBySide(outCanvas: HTMLCanvasElement, state: StudioPreviewState, effects: { id: string; name: string }[]): number {
    const cols = Math.ceil(Math.sqrt(effects.length));
    const rows = Math.ceil(effects.length / cols);
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const cellW = Math.max(120, Math.floor((outCanvas.clientWidth * ratio) / cols));
    const cellH = Math.max(90, Math.floor((outCanvas.clientHeight * ratio) / rows));
    // Changing a canvas's size clears it, and is slow.
    if (outCanvas.width !== cellW * cols || outCanvas.height !== cellH * rows) {
      outCanvas.width = cellW * cols;
      outCanvas.height = cellH * rows;
    }
    if (this.canvas.width !== cellW || this.canvas.height !== cellH) {
      this.camera.aspect = cellW / cellH;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(cellW, cellH, false);
      this.composer?.setPixelRatio(1);
      this.composer?.setSize(cellW, cellH);
    }
    const ctx = outCanvas.getContext('2d')!;
    ctx.font = `700 ${13 * ratio}px ui-monospace, Menlo, monospace`;
    effects.forEach(({ id, name }, i) => {
      this.renderFrame({ ...state, recipeId: id, compare: false });
      const x = (i % cols) * cellW;
      const y = Math.floor(i / cols) * cellH;
      ctx.drawImage(this.canvas, x, y);
      ctx.strokeStyle = '#2d2740';
      ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);
      ctx.fillStyle = '#f0e6d2';
      ctx.fillText(name, x + 10 * ratio, y + cellH - 10 * ratio);
    });
    return cols;
  }

  public renderFilmstripToCanvas(
    outCanvas: HTMLCanvasElement,
    state: StudioPreviewState,
    frameCount = 6
  ): void {
    const cols = frameCount <= 6 ? 3 : 4;
    const rows = Math.ceil(frameCount / cols);
    const cellW = 420;
    const cellH = 262;
    const headerH = 38;

    outCanvas.width = cols * cellW;
    outCanvas.height = headerH + rows * cellH;
    const ctx = outCanvas.getContext('2d')!;
    ctx.fillStyle = '#07060c';
    ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

    // Temporarily render each frame cleanly at fixed cell resolution
    const prevW = this.canvas.clientWidth || STAGE_W;
    const prevH = this.canvas.clientHeight || STAGE_H;
    this.camera.aspect = cellW / cellH;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(cellW, cellH, false);
    this.composer?.setPixelRatio(1);
    this.composer?.setSize(cellW, cellH);

    const probe = this.renderFrame(state);
    const totalDur = probe.duration;

    ctx.fillStyle = '#13111d';
    ctx.fillRect(0, 0, outCanvas.width, headerH);
    ctx.fillStyle = '#d9a441';
    ctx.font = '700 15px ui-monospace, Menlo, monospace';
    const title =
      state.tab === 'anim'
        ? `FILMSTRIP · ANIMATION · rig=${state.rigId} · clip=${state.clipName} (${totalDur.toFixed(2)}s) · biome=${state.biome}`
        : `FILMSTRIP · VFX · recipe=${state.recipeId} (${totalDur.toFixed(2)}s) · biome=${state.biome}`;
    ctx.fillText(title, 14, 24);

    for (let i = 0; i < frameCount; i++) {
      const frac = frameCount === 1 ? 0 : (i / (frameCount - 1)) * 0.94;
      const sampleT = frac * totalDur;
      const res = this.renderFrame({ ...state, timeSec: sampleT });

      const c = i % cols;
      const r = Math.floor(i / cols);
      const x = c * cellW;
      const y = headerH + r * cellH;

      ctx.drawImage(this.canvas, 0, 0, cellW, cellH, x, y, cellW, cellH);
      ctx.strokeStyle = '#2d2740';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);

      // Frame stamp + VFX badge
      ctx.fillStyle = 'rgba(10, 9, 16, 0.85)';
      ctx.fillRect(x + 8, y + 8, 134, 22);
      ctx.fillStyle = '#f0e6d2';
      ctx.font = '700 12px ui-monospace, Menlo, monospace';
      ctx.fillText(`#${i + 1}  ${Math.round(frac * 100)}%  ${sampleT.toFixed(2)}s`, x + 14, y + 23);

      if (res.firedVfx.length > 0) {
        ctx.fillStyle = 'rgba(10, 9, 16, 0.88)';
        ctx.fillRect(x + 8, y + 34, 190, 20);
        ctx.fillStyle = '#4deeea';
        ctx.font = '600 11px ui-monospace, Menlo, monospace';
        ctx.fillText(`vfx: ${res.firedVfx.join(', ')}`, x + 14, y + 48);
      }
    }

    // Restore live stage viewport size
    this.resize(prevW, prevH);
    this.renderFrame(state);
  }

  public dispose(): void {
    this.billboardPool.dispose();
    this.rigPool.dispose();
    this.rigBank.dispose();
    this.heroSheetPool.dispose();
    this.heroSheetBank.dispose();
    this.fxPool.dispose();
    this.vfxPool.dispose();
    this.texCache.dispose();
    this.floorTex?.dispose();
    this.floorNormTex?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
