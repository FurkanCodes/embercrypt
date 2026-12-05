import * as THREE from 'three';

const MAX_SEGMENTS = 2048;
const SCRATCH_COLOR = new THREE.Color();

export class FloorLineBatch {
  private readonly positions = new Float32Array(MAX_SEGMENTS * 6);
  private readonly colors = new Float32Array(MAX_SEGMENTS * 8);
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.LineBasicMaterial;
  private readonly mesh: THREE.LineSegments;
  private segCount = 0;

  constructor(private readonly parent: THREE.Group) {
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.colors, 4);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', this.colAttr);
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    });

    this.mesh = new THREE.LineSegments(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.parent.add(this.mesh);
  }

  public beginFrame(): void {
    this.segCount = 0;
  }

  public addSegment(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    color: string | number,
    alpha = 1
  ): void {
    if (this.segCount >= MAX_SEGMENTS) return;
    SCRATCH_COLOR.set(color);
    const pBase = this.segCount * 6;
    this.positions[pBase] = x0;
    this.positions[pBase + 1] = y0;
    this.positions[pBase + 2] = z0;
    this.positions[pBase + 3] = x1;
    this.positions[pBase + 4] = y1;
    this.positions[pBase + 5] = z1;

    const cBase = this.segCount * 8;
    this.colors[cBase] = SCRATCH_COLOR.r;
    this.colors[cBase + 1] = SCRATCH_COLOR.g;
    this.colors[cBase + 2] = SCRATCH_COLOR.b;
    this.colors[cBase + 3] = alpha;
    this.colors[cBase + 4] = SCRATCH_COLOR.r;
    this.colors[cBase + 5] = SCRATCH_COLOR.g;
    this.colors[cBase + 6] = SCRATCH_COLOR.b;
    this.colors[cBase + 7] = alpha;

    this.segCount++;
  }

  public addRing(
    x: number,
    z: number,
    r: number,
    color: string | number,
    alpha: number,
    y = 0.28,
    steps = 24
  ): void {
    const step = (Math.PI * 2) / steps;
    let px = x + r;
    let pz = z;
    for (let i = 1; i <= steps; i++) {
      const a = i * step;
      const nx = x + Math.cos(a) * r;
      const nz = z + Math.sin(a) * r;
      this.addSegment(px, y, pz, nx, y, nz, color, alpha);
      px = nx;
      pz = nz;
    }
  }

  public endFrame(): void {
    this.geometry.setDrawRange(0, this.segCount * 2);
    if (this.segCount > 0) {
      this.posAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.parent.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}
