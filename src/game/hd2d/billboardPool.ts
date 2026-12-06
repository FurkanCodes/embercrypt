import * as THREE from 'three';

const TILT_X = -0.42;
const FX_BUCKET_CAPACITY = 384;

const SCRATCH_POS = new THREE.Vector3();
const SCRATCH_EULER = new THREE.Euler();
const SCRATCH_QUAT = new THREE.Quaternion();
const SCRATCH_SCALE = new THREE.Vector3();
const SCRATCH_MAT = new THREE.Matrix4();
const SCRATCH_COLOR = new THREE.Color();

export interface BillboardAcquireOpts {
  tex: THREE.Texture;
  normalTex?: THREE.Texture;
  x: number;
  y?: number;
  z: number;
  w: number;
  h: number;
  alpha?: number;
  flash?: boolean;
  tint?: string | number;
  tiltX?: number;
  rotZ?: number;
  castShadow?: boolean;
}

export class UprightBillboardPool {
  private readonly meshes: THREE.Mesh[] = [];
  private readonly geo: THREE.PlaneGeometry;
  private cursor = 0;

  constructor(private readonly parent: THREE.Group, initialSize = 64) {
    // Bottom-center origin so scale & elevation pivot from the ground feet.
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.geo.translate(0, 0.5, 0);
    for (let i = 0; i < initialSize; i++) {
      this.meshes.push(this.createItem());
    }
  }

  private createItem(): THREE.Mesh {
    const mat = new THREE.MeshStandardMaterial({
      roughness: 0.86,
      metalness: 0.08,
      alphaTest: 0.18,
      side: THREE.DoubleSide,
      transparent: false,
      // The quad is flat, so three.js's back-then-front double pass would only redraw it.
      forceSinglePass: true,
    });
    const m = new THREE.Mesh(this.geo, mat);
    m.visible = false;
    m.castShadow = true;
    m.receiveShadow = true;
    this.parent.add(m);
    return m;
  }

  public beginFrame(): void {
    this.cursor = 0;
  }

  public acquire(opts: BillboardAcquireOpts): THREE.Mesh {
    let m = this.meshes[this.cursor];
    if (!m) {
      m = this.createItem();
      this.meshes.push(m);
    }
    this.cursor++;

    const mat = m.material as THREE.MeshStandardMaterial;
    const normalTex = opts.normalTex ?? null;
    // Swapping one texture for another keeps the same shader; only adding or removing one needs a new one.
    if (!mat.map || !mat.normalMap !== !normalTex) mat.needsUpdate = true;
    mat.map = opts.tex;
    mat.normalMap = normalTex;

    const alpha = opts.alpha ?? 1;
    const isTrans = alpha < 0.99;
    if (mat.transparent !== isTrans) {
      mat.transparent = isTrans;
      mat.alphaTest = isTrans ? 0.05 : 0.18;
      mat.needsUpdate = true;
    }
    mat.opacity = alpha;
    mat.color.set(opts.tint ?? 0xffffff);

    if (opts.flash) {
      mat.emissive.setHex(0xffffff);
      mat.emissiveIntensity = 1.65;
    } else {
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0;
    }

    m.position.set(opts.x, opts.y ?? 0, opts.z);
    m.scale.set(opts.w, opts.h, 1);
    m.rotation.set(opts.tiltX ?? TILT_X, 0, opts.rotZ ?? 0);
    m.castShadow = opts.castShadow ?? alpha >= 0.99;
    m.visible = true;
    return m;
  }

  public endFrame(): void {
    for (let i = this.cursor; i < this.meshes.length; i++) {
      this.meshes[i].visible = false;
    }
  }

  public dispose(): void {
    for (const m of this.meshes) {
      (m.material as THREE.Material).dispose();
    }
    this.geo.dispose();
  }
}

export interface FlatFxOpts {
  tex: THREE.Texture;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  color?: string | number;
  alpha?: number;
  additive?: boolean;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
}

interface FxBucket {
  mesh: THREE.InstancedMesh;
  mat: THREE.ShaderMaterial;
  geo: THREE.InstancedBufferGeometry;
  colorData: Float32Array;
  colorAttr: THREE.InstancedBufferAttribute;
  cursor: number;
}

function createInstancedFxMaterial(tex: THREE.Texture, additive: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aColorAlpha;
      varying vec2 vUv;
      varying vec4 vColorAlpha;

      void main() {
        vUv = uv;
        vColorAlpha = aColorAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec4 vColorAlpha;

      void main() {
        vec4 texel = texture2D(uMap, vUv);
        float a = texel.a * vColorAlpha.a;
        if (a < 0.02) discard;
        gl_FragColor = vec4(texel.rgb * vColorAlpha.rgb, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Bucketed InstancedMesh FX quad pool: 1 draw call per unique (texture, blendMode) pair,
 * zero per-frame material mutations or JS allocations.
 */
export class UnlitFxPool {
  private readonly baseGeo = new THREE.PlaneGeometry(1, 1);
  private readonly buckets = new Map<string, FxBucket>();
  private activeTotal = 0;

  constructor(private readonly parent: THREE.Group, _initialSize = 180) {}

  private getOrCreateBucket(tex: THREE.Texture, additive: boolean): FxBucket {
    const key = `${tex.uuid}:${additive ? 1 : 0}`;
    const existing = this.buckets.get(key);
    if (existing) return existing;

    const geo = new THREE.InstancedBufferGeometry();
    geo.index = this.baseGeo.index;
    geo.attributes.position = this.baseGeo.attributes.position;
    geo.attributes.uv = this.baseGeo.attributes.uv;

    const colorData = new Float32Array(FX_BUCKET_CAPACITY * 4);
    const colorAttr = new THREE.InstancedBufferAttribute(colorData, 4);
    colorAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aColorAlpha', colorAttr);

    const mat = createInstancedFxMaterial(tex, additive);
    const mesh = new THREE.InstancedMesh(geo, mat, FX_BUCKET_CAPACITY);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.renderOrder = additive ? 12 : 10;
    this.parent.add(mesh);

    const bucket: FxBucket = { mesh, mat, geo, colorData, colorAttr, cursor: 0 };
    this.buckets.set(key, bucket);
    return bucket;
  }

  public beginFrame(): void {
    this.activeTotal = 0;
    for (const bucket of this.buckets.values()) {
      bucket.cursor = 0;
    }
  }

  public acquire(opts: FlatFxOpts): void {
    const bucket = this.getOrCreateBucket(opts.tex, Boolean(opts.additive));
    const idx = bucket.cursor;
    if (idx >= FX_BUCKET_CAPACITY) return;
    bucket.cursor++;
    this.activeTotal++;

    SCRATCH_POS.set(opts.x, opts.y, opts.z);
    SCRATCH_EULER.set(opts.rotX ?? -Math.PI / 2, opts.rotY ?? 0, opts.rotZ ?? 0);
    SCRATCH_QUAT.setFromEuler(SCRATCH_EULER);
    SCRATCH_SCALE.set(opts.w, opts.h, 1);
    SCRATCH_MAT.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    bucket.mesh.setMatrixAt(idx, SCRATCH_MAT);

    SCRATCH_COLOR.set(opts.color ?? 0xffffff);
    const base = idx * 4;
    bucket.colorData[base] = SCRATCH_COLOR.r;
    bucket.colorData[base + 1] = SCRATCH_COLOR.g;
    bucket.colorData[base + 2] = SCRATCH_COLOR.b;
    bucket.colorData[base + 3] = opts.alpha ?? 1;
  }

  public getActiveCount(): number {
    return this.activeTotal;
  }

  public endFrame(): void {
    for (const bucket of this.buckets.values()) {
      bucket.mesh.count = bucket.cursor;
      bucket.mesh.visible = bucket.cursor > 0;
      if (bucket.cursor > 0) {
        bucket.mesh.instanceMatrix.needsUpdate = true;
        bucket.colorAttr.needsUpdate = true;
      }
    }
  }

  public dispose(): void {
    for (const bucket of this.buckets.values()) {
      this.parent.remove(bucket.mesh);
      bucket.mat.dispose();
      bucket.geo.dispose();
    }
    this.buckets.clear();
    this.baseGeo.dispose();
  }
}
