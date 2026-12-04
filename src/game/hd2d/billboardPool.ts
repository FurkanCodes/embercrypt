import * as THREE from 'three';

const TILT_X = -0.42;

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
    if (mat.map !== opts.tex || mat.normalMap !== (opts.normalTex ?? null)) {
      mat.map = opts.tex;
      mat.normalMap = opts.normalTex ?? null;
      mat.needsUpdate = true;
    }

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

export class UnlitFxPool {
  private readonly meshes: THREE.Mesh[] = [];
  private readonly geo: THREE.PlaneGeometry;
  private cursor = 0;

  constructor(private readonly parent: THREE.Group, initialSize = 180) {
    this.geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < initialSize; i++) {
      this.meshes.push(this.createItem());
    }
  }

  private createItem(): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(this.geo, mat);
    m.visible = false;
    this.parent.add(m);
    return m;
  }

  public beginFrame(): void {
    this.cursor = 0;
  }

  public acquire(opts: FlatFxOpts): THREE.Mesh {
    let m = this.meshes[this.cursor];
    if (!m) {
      m = this.createItem();
      this.meshes.push(m);
    }
    this.cursor++;

    const mat = m.material as THREE.MeshBasicMaterial;
    if (mat.map !== opts.tex) {
      mat.map = opts.tex;
      mat.needsUpdate = true;
    }
    const wantBlend = opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    if (mat.blending !== wantBlend) {
      mat.blending = wantBlend;
      mat.needsUpdate = true;
    }
    mat.color.set(opts.color ?? 0xffffff);
    mat.opacity = opts.alpha ?? 1;

    m.position.set(opts.x, opts.y, opts.z);
    m.scale.set(opts.w, opts.h, 1);
    m.rotation.set(opts.rotX ?? -Math.PI / 2, opts.rotY ?? 0, opts.rotZ ?? 0);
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
