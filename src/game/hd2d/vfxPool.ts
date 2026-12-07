import * as THREE from 'three';
import { assetUrl } from '../assetUrl';
import { PixelBlobBatch } from './pixelBlobs';
import {
  createArcaneSigilMaterial,
  createEnergyBeamMaterial,
  createGroundScorchMaterial,
  createInstancedSpriteSheetMaterial,
  createInstancedStreakMaterial,
  createLightningBoltMaterial,
  createShockwaveRingMaterial,
  createSlashArcMaterial,
  createSlashVortexMaterial,
} from './vfxShaders';

interface LoadedSheetDef {
  x: number;
  y: number;
  frameW: number;
  frameH: number;
  frames: number;
  fps: number;
}

const MAX_INSTANCED_SHEETS = 256;
const MAX_INSTANCED_STREAKS = 160;

const SCRATCH_POS = new THREE.Vector3();
const SCRATCH_EULER = new THREE.Euler();
const SCRATCH_QUAT = new THREE.Quaternion();
const SCRATCH_SCALE = new THREE.Vector3();
const SCRATCH_MAT = new THREE.Matrix4();
const SCRATCH_COLOR = new THREE.Color();

function makePool<T extends THREE.ShaderMaterial>(
  parent: THREE.Group,
  geo: THREE.PlaneGeometry,
  factory: () => T,
  initialCount: number
) {
  const items: Array<{ mesh: THREE.Mesh; mat: T }> = [];
  const createOne = () => {
    const mat = factory();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    parent.add(mesh);
    const entry = { mesh, mat };
    items.push(entry);
    return entry;
  };
  for (let i = 0; i < initialCount; i++) createOne();

  let cursor = 0;
  return {
    beginFrame() {
      cursor = 0;
    },
    acquire() {
      const entry = items[cursor] ?? createOne();
      cursor++;
      entry.mesh.visible = true;
      return entry;
    },
    getCursor() {
      return cursor;
    },
    endFrame() {
      for (let i = cursor; i < items.length; i++) {
        items[i].mesh.visible = false;
      }
    },
    dispose() {
      for (const item of items) item.mat.dispose();
    },
  };
}

export class ShaderVfxPool {
  private readonly unitGeo = new THREE.PlaneGeometry(1, 1);
  private readonly vortices: ReturnType<typeof makePool>;
  private readonly sigils: ReturnType<typeof makePool>;
  private readonly beams: ReturnType<typeof makePool>;
  private readonly bolts: ReturnType<typeof makePool>;
  private readonly slashArcs: ReturnType<typeof makePool>;
  private readonly shockwaves: ReturnType<typeof makePool>;
  private readonly scorches: ReturnType<typeof makePool>;

  // 1-draw-call instanced VFX sprite-sheet atlas batch
  private readonly sheetGeo = new THREE.InstancedBufferGeometry();
  private readonly sheetMat: THREE.ShaderMaterial;
  private readonly sheetMesh: THREE.InstancedMesh;
  private readonly sheetUvData = new Float32Array(MAX_INSTANCED_SHEETS * 4);
  private readonly sheetTintData = new Float32Array(MAX_INSTANCED_SHEETS * 4);
  private readonly sheetDimData = new Float32Array(MAX_INSTANCED_SHEETS * 2);
  private readonly sheetUvAttr: THREE.InstancedBufferAttribute;
  private readonly sheetTintAttr: THREE.InstancedBufferAttribute;
  private readonly sheetDimAttr: THREE.InstancedBufferAttribute;
  private sheetCursor = 0;

  // 1-draw-call instanced projectile streak batch
  private readonly streakGeo = new THREE.InstancedBufferGeometry();
  private readonly streakMat: THREE.ShaderMaterial;
  /** Shots in flight, all but the painted ones. */
  public readonly streakMesh: THREE.InstancedMesh;
  private readonly streakColData = new Float32Array(MAX_INSTANCED_STREAKS * 4);
  private readonly streakStyleData = new Float32Array(MAX_INSTANCED_STREAKS);
  private readonly streakColAttr: THREE.InstancedBufferAttribute;
  private readonly streakStyleAttr: THREE.InstancedBufferAttribute;
  private streakCursor = 0;

  private readonly blobs: PixelBlobBatch;

  private readonly sheetBank = new Map<string, LoadedSheetDef>();
  private atlasTex: THREE.Texture | null = null;
  private atlasW = 640;
  private atlasH = 1152;

  constructor(private readonly parent: THREE.Group) {
    this.vortices = makePool(parent, this.unitGeo, createSlashVortexMaterial, 10);
    this.sigils = makePool(parent, this.unitGeo, createArcaneSigilMaterial, 14);
    this.beams = makePool(parent, this.unitGeo, createEnergyBeamMaterial, 16);
    this.bolts = makePool(parent, this.unitGeo, createLightningBoltMaterial, 16);
    this.slashArcs = makePool(parent, this.unitGeo, createSlashArcMaterial, 16);
    this.shockwaves = makePool(parent, this.unitGeo, createShockwaveRingMaterial, 16);
    this.scorches = makePool(parent, this.unitGeo, createGroundScorchMaterial, 16);

    this.blobs = new PixelBlobBatch(parent, this.unitGeo);

    // Setup instanced atlas sheet batch
    this.sheetGeo.index = this.unitGeo.index;
    this.sheetGeo.attributes.position = this.unitGeo.attributes.position;
    this.sheetGeo.attributes.uv = this.unitGeo.attributes.uv;
    this.sheetUvAttr = new THREE.InstancedBufferAttribute(this.sheetUvData, 4);
    this.sheetUvAttr.setUsage(THREE.DynamicDrawUsage);
    this.sheetTintAttr = new THREE.InstancedBufferAttribute(this.sheetTintData, 4);
    this.sheetTintAttr.setUsage(THREE.DynamicDrawUsage);
    this.sheetDimAttr = new THREE.InstancedBufferAttribute(this.sheetDimData, 2);
    this.sheetDimAttr.setUsage(THREE.DynamicDrawUsage);
    this.sheetGeo.setAttribute('aUvRect', this.sheetUvAttr);
    this.sheetGeo.setAttribute('aTintAlpha', this.sheetTintAttr);
    this.sheetGeo.setAttribute('aPixelDim', this.sheetDimAttr);

    this.sheetMat = createInstancedSpriteSheetMaterial(null);
    this.sheetMesh = new THREE.InstancedMesh(this.sheetGeo, this.sheetMat, MAX_INSTANCED_SHEETS);
    this.sheetMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sheetMesh.frustumCulled = false;
    this.sheetMesh.count = 0;
    this.sheetMesh.renderOrder = 20;
    this.parent.add(this.sheetMesh);

    // Setup instanced streak batch
    this.streakGeo.index = this.unitGeo.index;
    this.streakGeo.attributes.position = this.unitGeo.attributes.position;
    this.streakGeo.attributes.uv = this.unitGeo.attributes.uv;
    this.streakColAttr = new THREE.InstancedBufferAttribute(this.streakColData, 4);
    this.streakColAttr.setUsage(THREE.DynamicDrawUsage);
    this.streakStyleAttr = new THREE.InstancedBufferAttribute(this.streakStyleData, 1);
    this.streakStyleAttr.setUsage(THREE.DynamicDrawUsage);
    this.streakGeo.setAttribute('aColorAlpha', this.streakColAttr);
    this.streakGeo.setAttribute('aStyle', this.streakStyleAttr);

    this.streakMat = createInstancedStreakMaterial();
    this.streakMesh = new THREE.InstancedMesh(this.streakGeo, this.streakMat, MAX_INSTANCED_STREAKS);
    this.streakMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.streakMesh.frustumCulled = false;
    this.streakMesh.count = 0;
    this.streakMesh.renderOrder = 15;
    this.parent.add(this.streakMesh);
  }

  public async loadSheets(): Promise<void> {
    if (this.sheetBank.size > 0 && this.atlasTex) return;
    const res = await fetch(assetUrl('assets/vfx/manifest.json'));
    if (!res.ok) return;
    const raw = (await res.json()) as {
      atlas: string;
      atlasW: number;
      atlasH: number;
      sheets: Record<string, LoadedSheetDef>;
    };
    this.atlasW = raw.atlasW;
    this.atlasH = raw.atlasH;
    for (const [id, spec] of Object.entries(raw.sheets)) {
      this.sheetBank.set(id, spec);
    }

    await new Promise<void>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        const tex = new THREE.Texture(img);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        this.atlasTex?.dispose();
        this.atlasTex = tex;
        this.sheetMat.uniforms.uMap.value = tex;
        resolve();
      };
      img.onerror = () => resolve();
      img.src = assetUrl(raw.atlas);
    });
  }

  public getSheetIds(): string[] {
    return Array.from(this.sheetBank.keys());
  }

  public getActiveCounts(): { sheets: number; streaks: number; shaders: number } {
    const shaders =
      this.vortices.getCursor() +
      this.sigils.getCursor() +
      this.beams.getCursor() +
      this.bolts.getCursor() +
      this.slashArcs.getCursor() +
      this.shockwaves.getCursor() +
      this.scorches.getCursor();
    return { sheets: this.sheetCursor, streaks: this.streakCursor, shaders };
  }

  public beginFrame(): void {
    this.vortices.beginFrame();
    this.sigils.beginFrame();
    this.beams.beginFrame();
    this.bolts.beginFrame();
    this.slashArcs.beginFrame();
    this.shockwaves.beginFrame();
    this.scorches.beginFrame();
    this.blobs.beginFrame();
    this.sheetCursor = 0;
    this.streakCursor = 0;
  }

  public spawnVortex(
    x: number,
    y: number,
    z: number,
    radius: number,
    progress: number,
    outerColor: string | number,
    coreColor: string | number,
    alpha: number,
    time: number
  ): void {
    const size = Math.max(10, radius * 2.15);
    const flat = this.vortices.acquire();
    flat.mesh.position.set(x, y, z);
    flat.mesh.rotation.set(-Math.PI / 2, 0, time * 2.4);
    flat.mesh.scale.set(size, size, 1);
    flat.mat.uniforms.uTime.value = time;
    flat.mat.uniforms.uProgress.value = progress;
    flat.mat.uniforms.uAlpha.value = alpha;
    flat.mat.uniforms.uColorOuter.value.set(outerColor);
    flat.mat.uniforms.uColorCore.value.set(coreColor);

    const tilted = this.vortices.acquire();
    tilted.mesh.position.set(x, y + 6, z);
    tilted.mesh.rotation.set(-Math.PI / 2 + 0.34, 0, -time * 3.1);
    tilted.mesh.scale.set(size * 0.9, size * 0.9, 1);
    tilted.mat.uniforms.uTime.value = time + 1.7;
    tilted.mat.uniforms.uProgress.value = progress;
    tilted.mat.uniforms.uAlpha.value = alpha * 0.8;
    tilted.mat.uniforms.uColorOuter.value.set(outerColor);
    tilted.mat.uniforms.uColorCore.value.set(coreColor);
  }

  public spawnSigil(
    x: number,
    z: number,
    radius: number,
    color: string | number,
    alpha: number,
    time: number
  ): void {
    const { mesh, mat } = this.sigils.acquire();
    mesh.position.set(x, 0.35, z);
    mesh.rotation.set(-Math.PI / 2, 0, 0);
    mesh.scale.set(radius * 2, radius * 2, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uColor.value.set(color);
  }

  public spawnVerticalSpire(
    x: number,
    z: number,
    height: number,
    width: number,
    outerColor: string | number,
    coreColor: string | number,
    alpha: number,
    time: number
  ): void {
    const { mesh, mat } = this.beams.acquire();
    mesh.position.set(x, height * 0.5, z);
    mesh.rotation.set(-0.35, 0, Math.PI / 2);
    mesh.scale.set(height, width, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uColorOuter.value.set(outerColor);
    mat.uniforms.uColorCore.value.set(coreColor);
  }

  public spawnFloorBeam(
    ox: number,
    oz: number,
    angle: number,
    length: number,
    width: number,
    outerColor: string | number,
    coreColor: string | number,
    alpha: number,
    time: number
  ): void {
    const { mesh, mat } = this.beams.acquire();
    const cx = ox + Math.cos(angle) * (length * 0.5);
    const cz = oz + Math.sin(angle) * (length * 0.5);
    mesh.position.set(cx, 7.5, cz);
    mesh.rotation.set(-Math.PI / 2, 0, -angle);
    mesh.scale.set(length, width, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uColorOuter.value.set(outerColor);
    mat.uniforms.uColorCore.value.set(coreColor);
  }

  public spawnSkyBolt(
    x: number,
    z: number,
    height: number,
    color: string | number,
    alpha: number,
    time: number,
    seed: number
  ): void {
    const { mesh, mat } = this.bolts.acquire();
    mesh.position.set(x, height * 0.5, z);
    mesh.rotation.set(-0.28, 0, Math.PI / 2);
    mesh.scale.set(height, 26, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uSeed.value = seed;
    mat.uniforms.uColor.value.set(color);
  }

  public spawnSegmentBolt(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    color: string | number,
    alpha: number,
    time: number,
    seed: number
  ): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1) return;
    const { mesh, mat } = this.bolts.acquire();
    mesh.position.set((x0 + x1) * 0.5, 8, (z0 + z1) * 0.5);
    mesh.rotation.set(-Math.PI / 2, 0, -Math.atan2(dz, dx));
    mesh.scale.set(len, 12, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uSeed.value = seed;
    mat.uniforms.uColor.value.set(color);
  }

  public spawnStreak(
    x: number,
    y: number,
    z: number,
    len: number,
    width: number,
    angle: number,
    color: string | number,
    alpha: number,
    style = 0
  ): void {
    if (this.streakCursor >= MAX_INSTANCED_STREAKS) return;
    const idx = this.streakCursor++;

    SCRATCH_POS.set(x, y, z);
    SCRATCH_EULER.set(-Math.PI / 2, 0, -angle);
    SCRATCH_QUAT.setFromEuler(SCRATCH_EULER);
    SCRATCH_SCALE.set(len, width, 1);
    SCRATCH_MAT.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    this.streakMesh.setMatrixAt(idx, SCRATCH_MAT);

    SCRATCH_COLOR.set(color);
    const cBase = idx * 4;
    this.streakColData[cBase] = SCRATCH_COLOR.r;
    this.streakColData[cBase + 1] = SCRATCH_COLOR.g;
    this.streakColData[cBase + 2] = SCRATCH_COLOR.b;
    this.streakColData[cBase + 3] = alpha;
    this.streakStyleData[idx] = style;
  }

  /** A round, flat-coloured pixel stamp. Later stamps cover earlier ones. */
  public spawnBlob(x: number, y: number, z: number, radius: number, color: string, alpha = 1): void {
    this.blobs.add(x, y, z, radius, color, alpha);
  }

  /** Call before painting a fire: the part of its stamps it may use, and how many more fit. */
  public askForBlobs(stamps: number): { share: number; room: number } {
    return { share: this.blobs.share, room: this.blobs.ask(stamps) };
  }

  public spawnSlashArc(
    x: number,
    y: number,
    z: number,
    radius: number,
    angle: number,
    progress: number,
    outerColor: string | number,
    coreColor: string | number,
    alpha: number,
    arcSpan = 1.8
  ): void {
    const { mesh, mat } = this.slashArcs.acquire();
    const size = Math.max(8, radius * 2);
    mesh.position.set(x, y, z);
    mesh.rotation.set(-Math.PI / 2, 0, -angle);
    mesh.scale.set(size, size, 1);
    mat.uniforms.uProgress.value = progress;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uArcSpan.value = arcSpan;
    mat.uniforms.uColorOuter.value.set(outerColor);
    mat.uniforms.uColorCore.value.set(coreColor);
  }

  public spawnShockwaveRing(
    x: number,
    y: number,
    z: number,
    radius: number,
    progress: number,
    outerColor: string | number,
    coreColor: string | number,
    alpha: number,
    time: number
  ): void {
    const { mesh, mat } = this.shockwaves.acquire();
    const size = Math.max(8, radius * 2);
    mesh.position.set(x, y, z);
    mesh.rotation.set(-Math.PI / 2, 0, 0);
    mesh.scale.set(size, size, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uProgress.value = progress;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uColorOuter.value.set(outerColor);
    mat.uniforms.uColorCore.value.set(coreColor);
  }

  public spawnGroundScorch(
    x: number,
    z: number,
    radius: number,
    progress: number,
    outerColor: string | number,
    coreColor: string | number,
    alpha: number,
    time: number
  ): void {
    const { mesh, mat } = this.scorches.acquire();
    const size = Math.max(8, radius * 2);
    mesh.position.set(x, 0.2, z);
    mesh.rotation.set(-Math.PI / 2, 0, 0);
    mesh.scale.set(size, size, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uProgress.value = progress;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uColorOuter.value.set(outerColor);
    mat.uniforms.uColorCore.value.set(coreColor);
  }

  public spawnSpriteSheet(
    sheetId: string,
    x: number,
    y: number,
    z: number,
    size: number,
    angle: number,
    progress: number,
    orientation: 'upright' | 'floor' = 'upright',
    alpha = 1,
    tint: string | number = '#ffffff'
  ): void {
    if (!this.atlasTex || this.sheetCursor >= MAX_INSTANCED_SHEETS) return;
    const def = this.sheetBank.get(sheetId);
    if (!def) return;

    const idx = this.sheetCursor++;
    const frameIdx = Math.min(def.frames - 1, Math.max(0, Math.floor(progress * def.frames)));
    const maxDim = Math.max(def.frameW, def.frameH);
    const w = (def.frameW / maxDim) * size;
    const h = (def.frameH / maxDim) * size;

    SCRATCH_POS.set(x, y, z);
    if (orientation === 'floor') {
      SCRATCH_EULER.set(-Math.PI / 2, 0, -angle);
    } else {
      SCRATCH_EULER.set(-0.38, 0, 0);
    }
    SCRATCH_QUAT.setFromEuler(SCRATCH_EULER);
    SCRATCH_SCALE.set(w, h, 1);
    SCRATCH_MAT.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    this.sheetMesh.setMatrixAt(idx, SCRATCH_MAT);

    // OpenGL flipY = true maps top-down pixel rows to (1.0 - bottom/atlasH .. 1.0 - top/atlasH)
    const u0 = (def.x + frameIdx * def.frameW + 0.25) / this.atlasW;
    const du = (def.frameW - 0.5) / this.atlasW;
    const v0 = 1.0 - (def.y + def.frameH - 0.25) / this.atlasH;
    const dv = (def.frameH - 0.5) / this.atlasH;
    const uvBase = idx * 4;
    this.sheetUvData[uvBase] = u0;
    this.sheetUvData[uvBase + 1] = v0;
    this.sheetUvData[uvBase + 2] = du;
    this.sheetUvData[uvBase + 3] = dv;

    SCRATCH_COLOR.set(tint);
    this.sheetTintData[uvBase] = SCRATCH_COLOR.r;
    this.sheetTintData[uvBase + 1] = SCRATCH_COLOR.g;
    this.sheetTintData[uvBase + 2] = SCRATCH_COLOR.b;
    this.sheetTintData[uvBase + 3] = alpha;

    const dimBase = idx * 2;
    this.sheetDimData[dimBase] = def.frameW;
    this.sheetDimData[dimBase + 1] = def.frameH;
  }

  /** Draws one of every effect so its shader is ready before the first shot. */
  public spawnWarmupSet(x: number, z: number): void {
    const c = '#ffffff';
    this.spawnVortex(x, 1, z, 12, 0.3, c, c, 1, 0);
    this.spawnSigil(x, z, 12, c, 1, 0);
    this.spawnFloorBeam(x, z, 0, 20, 8, c, c, 1, 0);
    this.spawnSegmentBolt(x, z, x + 20, z, c, 1, 0, 1);
    this.spawnStreak(x, 8, z, 12, 6, 0, c, 1);
    this.spawnSlashArc(x, 1, z, 12, 0, 0.3, c, c, 1);
    this.spawnShockwaveRing(x, 1, z, 12, 0.3, c, c, 1, 0);
    this.spawnGroundScorch(x, z, 12, 0.3, c, c, 1, 0);
    this.spawnBlob(x, 8, z, 4, c);
    const sheet = this.sheetBank.keys().next().value;
    if (sheet) this.spawnSpriteSheet(sheet, x, 8, z, 12, 0, 0.3);
  }

  public endFrame(): void {
    this.vortices.endFrame();
    this.sigils.endFrame();
    this.beams.endFrame();
    this.bolts.endFrame();
    this.slashArcs.endFrame();
    this.shockwaves.endFrame();
    this.scorches.endFrame();
    this.blobs.endFrame();

    const activeSheets = this.atlasTex ? this.sheetCursor : 0;
    this.sheetMesh.count = activeSheets;
    this.sheetMesh.visible = activeSheets > 0;
    if (activeSheets > 0) {
      this.sheetMesh.instanceMatrix.needsUpdate = true;
      this.sheetUvAttr.needsUpdate = true;
      this.sheetTintAttr.needsUpdate = true;
      this.sheetDimAttr.needsUpdate = true;
    }

    this.streakMesh.count = this.streakCursor;
    this.streakMesh.visible = this.streakCursor > 0;
    if (this.streakCursor > 0) {
      this.streakMesh.instanceMatrix.needsUpdate = true;
      this.streakColAttr.needsUpdate = true;
      this.streakStyleAttr.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.vortices.dispose();
    this.sigils.dispose();
    this.beams.dispose();
    this.bolts.dispose();
    this.slashArcs.dispose();
    this.shockwaves.dispose();
    this.scorches.dispose();
    this.blobs.dispose();
    this.parent.remove(this.sheetMesh);
    this.sheetMat.dispose();
    this.sheetGeo.dispose();
    this.parent.remove(this.streakMesh);
    this.streakMat.dispose();
    this.streakGeo.dispose();
    this.atlasTex?.dispose();
    this.atlasTex = null;
    this.sheetBank.clear();
    this.unitGeo.dispose();
  }
}
