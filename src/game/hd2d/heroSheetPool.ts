import * as THREE from 'three';
import { assetUrl } from '../assetUrl';
import { PALETTE } from '../palette';
import { Player } from '../types';
import { AnimClip, AnimClipName } from './animClips';
import { RigPool } from './rigAnimator';
import { LoadedRigDef, RigPartTextures } from './rigManifest';

const TILT_X = -0.44;
const FOOT_OFFSET_Y = -(4 / 48);

export interface HeroSheetClipMeta {
  y: number;
  frames: number;
  fps: number;
}

interface RawHeroManifest {
  version: number;
  atlas: string;
  normalAtlas: string;
  atlasW: number;
  atlasH: number;
  frameW: number;
  frameH: number;
  worldW: number;
  worldH: number;
  heroes: Record<string, { clips: Record<string, HeroSheetClipMeta> }>;
}

function loadPixelTexture(url: string, isNormal: boolean): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = isNormal ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = () => reject(new Error(`Failed to load hero sheet texture: ${url}`));
    img.src = url;
  });
}

export class HeroSheetBank {
  public atlasTex: THREE.Texture | null = null;
  public normalAtlasTex: THREE.Texture | null = null;
  public atlasW = 320;
  public atlasH = 1088;
  public frameW = 48;
  public frameH = 48;
  public worldW = 26;
  public worldH = 26;
  public ready = false;
  private readonly heroes = new Map<string, Record<string, HeroSheetClipMeta>>();

  public async load(): Promise<void> {
    if (this.ready) return;
    const res = await fetch(assetUrl('assets/heroes/manifest.json'));
    if (!res.ok) return;
    const raw = (await res.json()) as RawHeroManifest;
    this.atlasW = raw.atlasW;
    this.atlasH = raw.atlasH;
    this.frameW = raw.frameW;
    this.frameH = raw.frameH;
    this.worldW = Math.max(25, raw.worldW);
    this.worldH = Math.max(25, raw.worldH);

    const [albedo, normal] = await Promise.all([
      loadPixelTexture(assetUrl(raw.atlas), false),
      loadPixelTexture(assetUrl(raw.normalAtlas), true),
    ]);
    this.atlasTex = albedo;
    this.normalAtlasTex = normal;
    for (const [id, spec] of Object.entries(raw.heroes)) {
      this.heroes.set(id, spec.clips);
    }
    this.ready = true;
  }

  public hasHero(id: string): boolean {
    return this.ready && this.heroes.has(id);
  }

  public getClipMeta(heroId: string, clipName: string): HeroSheetClipMeta | undefined {
    const clips = this.heroes.get(heroId);
    if (!clips) return undefined;
    return clips[clipName] ?? clips.idle;
  }

  public dispose(): void {
    this.atlasTex?.dispose();
    this.normalAtlasTex?.dispose();
    this.atlasTex = null;
    this.normalAtlasTex = null;
    this.heroes.clear();
    this.ready = false;
  }
}

export interface HeroSpriteAcquireOpts {
  heroId: string;
  clipName: AnimClipName;
  clipTime: number;
  x: number;
  y?: number;
  z: number;
  facing: number;
  aimAngle?: number;
  weaponSpec?: RigPartTextures | null;
  alpha?: number;
  tint?: string | number;
  flash?: boolean;
  overdrive?: boolean;
  dashSquashRatio?: number;
  recoilRatio?: number;
  castShadow?: boolean;
  scaleMult?: number;
}

interface HeroPoolEntry {
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
  bodyGeo: THREE.PlaneGeometry;
  bodyMat: THREE.MeshStandardMaterial;
  uvAttr: THREE.BufferAttribute;
  weaponMesh: THREE.Mesh;
  weaponMat: THREE.MeshStandardMaterial;
}

export class HeroSpriteSheetPool {
  private readonly entries: HeroPoolEntry[] = [];
  private readonly weaponGeo: THREE.PlaneGeometry;
  private cursor = 0;

  constructor(
    private readonly parent: THREE.Group,
    private readonly bank: HeroSheetBank,
    initialSize = 14
  ) {
    this.weaponGeo = new THREE.PlaneGeometry(1, 1);
    this.weaponGeo.translate(0.32, 0, 0);
    for (let i = 0; i < initialSize; i++) {
      this.entries.push(this.createEntry());
    }
  }

  private createEntry(): HeroPoolEntry {
    const root = new THREE.Group();
    root.visible = false;
    this.parent.add(root);

    const bodyGeo = new THREE.PlaneGeometry(1, 1);
    bodyGeo.translate(0, 0.5, 0);
    const uvAttr = bodyGeo.attributes.uv as THREE.BufferAttribute;
    uvAttr.setUsage(THREE.DynamicDrawUsage);

    const bodyMat = new THREE.MeshStandardMaterial({
      roughness: 0.84,
      metalness: 0.1,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      transparent: false,
      forceSinglePass: true,
    });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;

    const weaponMat = new THREE.MeshStandardMaterial({
      roughness: 0.84,
      metalness: 0.1,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      transparent: false,
      forceSinglePass: true,
    });
    const weaponMesh = new THREE.Mesh(this.weaponGeo, weaponMat);
    weaponMesh.castShadow = false;
    weaponMesh.receiveShadow = false;

    root.add(bodyMesh, weaponMesh);
    return { root, bodyMesh, bodyGeo, bodyMat, uvAttr, weaponMesh, weaponMat };
  }

  public beginFrame(): void {
    this.cursor = 0;
  }

  public acquire(opts: HeroSpriteAcquireOpts): void {
    if (!this.bank.atlasTex) return;
    const clipMeta = this.bank.getClipMeta(opts.heroId, opts.clipName);
    if (!clipMeta) return;

    let entry = this.entries[this.cursor];
    if (!entry) {
      entry = this.createEntry();
      this.entries.push(entry);
    }
    this.cursor++;

    if (entry.bodyMat.map !== this.bank.atlasTex) {
      entry.bodyMat.map = this.bank.atlasTex;
      entry.bodyMat.normalMap = this.bank.normalAtlasTex;
      entry.bodyMat.needsUpdate = true;
    }

    const alpha = opts.alpha ?? 1;
    const isTrans = alpha < 0.99;
    if (entry.bodyMat.transparent !== isTrans) {
      entry.bodyMat.transparent = isTrans;
      entry.bodyMat.alphaTest = isTrans ? 0.08 : 0.42;
      entry.bodyMat.needsUpdate = true;
    }
    entry.bodyMat.opacity = alpha;
    entry.bodyMat.color.set(opts.tint ?? 0xffffff);

    if (opts.flash) {
      entry.bodyMat.emissive.setHex(0xffffff);
      entry.bodyMat.emissiveIntensity = 0.78;
    } else if (opts.overdrive) {
      entry.bodyMat.emissive.setHex(0xff9b2a);
      entry.bodyMat.emissiveIntensity = 0.24;
    } else {
      entry.bodyMat.emissive.setHex(0x000000);
      entry.bodyMat.emissiveIntensity = 0;
    }

    const frameIdx = Math.min(
      clipMeta.frames - 1,
      Math.max(0, Math.floor(Math.max(0, Math.min(0.999, opts.clipTime)) * clipMeta.frames))
    );
    const u0 = (frameIdx * this.bank.frameW + 0.25) / this.bank.atlasW;
    const u1 = ((frameIdx + 1) * this.bank.frameW - 0.25) / this.bank.atlasW;
    const v0 = 1.0 - (clipMeta.y + this.bank.frameH - 0.25) / this.bank.atlasH;
    const v1 = 1.0 - (clipMeta.y + 0.25) / this.bank.atlasH;
    const uvArr = entry.uvAttr.array as Float32Array;
    uvArr[0] = u0;
    uvArr[1] = v1;
    uvArr[2] = u1;
    uvArr[3] = v1;
    uvArr[4] = u0;
    uvArr[5] = v0;
    uvArr[6] = u1;
    uvArr[7] = v0;
    entry.uvAttr.needsUpdate = true;

    const facing = opts.facing < 0 ? -1 : 1;
    const scaleMult = opts.scaleMult ?? 1;
    const squash = opts.dashSquashRatio ?? 0;
    const recoil = opts.recoilRatio ?? 0;
    let sx = this.bank.worldW * scaleMult;
    let sy = this.bank.worldH * scaleMult;
    if (squash > 0) {
      sx *= 1 + 0.14 * squash;
      sy *= 1 - 0.12 * squash;
    } else if (recoil > 0.45) {
      sx *= 1.05;
      sy *= 0.96;
    }

    entry.root.position.set(opts.x, opts.y ?? 0, opts.z);
    entry.root.rotation.set(TILT_X, 0, 0);
    entry.root.visible = alpha > 0.02;

    entry.bodyMesh.position.set(0, FOOT_OFFSET_Y * sy, 0);
    entry.bodyMesh.scale.set(sx * facing, sy, 1);
    entry.bodyMesh.castShadow = opts.castShadow ?? alpha >= 0.99;

    // Hybrid mode: overlay 360°-aimed pixel weapon on idle/run frames cleanly
    const showHybridWeapon =
      (opts.clipName === 'idle' || opts.clipName === 'run') &&
      Boolean(opts.weaponSpec) &&
      opts.aimAngle !== undefined;
    if (showHybridWeapon && opts.weaponSpec && opts.aimAngle !== undefined) {
      const ws = opts.weaponSpec;
      const wm = entry.weaponMat;
      if (!wm.map || !wm.normalMap !== !ws.normalTex) wm.needsUpdate = true;
      wm.map = ws.tex;
      wm.normalMap = ws.normalTex;
      if (wm.transparent !== isTrans) {
        wm.transparent = isTrans;
        wm.alphaTest = isTrans ? 0.08 : 0.42;
        wm.needsUpdate = true;
      }
      wm.opacity = alpha;
      wm.color.set(opts.tint ?? 0xffffff);
      if (opts.flash) {
        wm.emissive.setHex(0xffffff);
        wm.emissiveIntensity = 0.78;
      } else if (opts.overdrive) {
        wm.emissive.setHex(0xffbf45);
        wm.emissiveIntensity = 0.52;
      } else {
        wm.emissive.setHex(0x000000);
        wm.emissiveIntensity = 0;
      }

      const ang = opts.aimAngle;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const rotSign = cos < 0 ? -1 : 1;
      entry.weaponMesh.position.set(cos * 3.0, ws.oy, ws.oz + (sin >= 0 ? 0.3 : -0.35));
      entry.weaponMesh.rotation.set(0, 0, -ang);
      entry.weaponMesh.scale.set(ws.w, ws.h * rotSign, 1);
      entry.weaponMesh.visible = true;
    } else {
      entry.weaponMesh.visible = false;
    }
  }

  public endFrame(): void {
    for (let i = this.cursor; i < this.entries.length; i++) {
      this.entries[i].root.visible = false;
    }
  }

  public dispose(): void {
    for (const e of this.entries) {
      this.parent.remove(e.root);
      e.bodyGeo.dispose();
      e.bodyMat.dispose();
      e.weaponMat.dispose();
    }
    this.entries.length = 0;
    this.weaponGeo.dispose();
  }
}

export function renderPlayerSpriteOrRig(
  sheetBank: HeroSheetBank,
  sheetPool: HeroSpriteSheetPool,
  rigPool: RigPool,
  rig: LoadedRigDef | undefined,
  p: Player,
  clipName: AnimClipName,
  clip: AnimClip | undefined,
  normT: number,
  time: number
): void {
  const useSheet = sheetBank.hasHero(p.weaponId);
  if (!useSheet && !rig) return;

  if (p.downed) {
    const hoverY = 3 + Math.sin(time * 5 + p.slot) * 2;
    if (useSheet) {
      sheetPool.acquire({
        heroId: p.weaponId,
        clipName: 'hurt',
        clipTime: 0.5,
        x: p.x,
        y: hoverY,
        z: p.y,
        facing: p.facing,
        alpha: 0.45,
        tint: PALETTE.CYAN,
      });
    } else if (rig) {
      rigPool.acquire({
        rig,
        x: p.x,
        y: hoverY,
        z: p.y,
        facing: p.facing,
        animTime: p.animTime,
        moving: false,
        hover: true,
        alpha: 0.45,
        tint: PALETTE.CYAN,
      });
    }
    return;
  }

  for (const ghost of p.afterimages) {
    if (useSheet) {
      sheetPool.acquire({
        heroId: p.weaponId,
        clipName: 'dash',
        clipTime: 0.5,
        x: ghost.x,
        z: ghost.y,
        facing: ghost.facing,
        alpha: ghost.alpha * 0.4,
        tint: PALETTE.CYAN,
      });
    } else if (rig) {
      rigPool.acquire({
        rig,
        x: ghost.x,
        z: ghost.y,
        facing: ghost.facing,
        animTime: p.animTime,
        moving: true,
        alpha: ghost.alpha * 0.4,
        tint: PALETTE.CYAN,
      });
    }
  }

  const py = p.dashTimer > 0 ? 3 : 0;
  const hasEcho = (clipName === 'attack' || clipName === 'cast') && normT >= 0.22 && normT <= 0.52;
  if (useSheet) {
    if (hasEcho) {
      sheetPool.acquire({
        heroId: p.weaponId,
        clipName,
        clipTime: Math.max(0, normT - 0.11),
        x: p.x,
        y: py,
        z: p.y,
        facing: p.facing,
        alpha: 0.34,
        tint: '#ffb35c',
      });
    }
    sheetPool.acquire({
      heroId: p.weaponId,
      clipName,
      clipTime: normT,
      x: p.x,
      y: py,
      z: p.y,
      facing: p.facing,
      aimAngle: p.aimAngle,
      weaponSpec: rig?.parts.weapon,
      dashSquashRatio: p.dashEndSquash / 0.12,
      recoilRatio: p.recoilTimer / 0.12,
      flash: p.flashTimer > 0,
      overdrive: p.inOverdrive,
    });
  } else if (rig) {
    if (hasEcho) {
      rigPool.acquire({
        rig,
        x: p.x,
        y: py,
        z: p.y,
        facing: p.facing,
        animTime: p.animTime,
        moving: false,
        clip,
        clipTime: Math.max(0, normT - 0.11),
        aimAngle: p.aimAngle,
        alpha: 0.34,
        tint: '#ffb35c',
      });
    }
    rigPool.acquire({
      rig,
      x: p.x,
      y: py,
      z: p.y,
      facing: p.facing,
      animTime: p.animTime,
      moving: p.moving,
      clip,
      clipTime: normT,
      aimAngle: p.aimAngle,
      recoilRatio: p.recoilTimer / 0.12,
      dashRatio: p.dashTimer > 0 ? 1 : 0,
      dashSquashRatio: p.dashEndSquash / 0.12,
      flash: p.flashTimer > 0,
      overdrive: p.inOverdrive,
    });
  }
}
