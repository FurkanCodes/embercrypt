import * as THREE from 'three';
import { createPixelBlobMaterial } from './vfxShaders';

const MAX_BLOBS = 49152;
/** Thousands of stamps a frame share a few colours, so each is only worked out once. */
const COLORS = new Map<string, THREE.Color>();

function colorOf(hex: string): THREE.Color {
  let color = COLORS.get(hex);
  if (!color) COLORS.set(hex, (color = new THREE.Color(hex)));
  return color;
}

/**
 * Round stamps that all fill the same screen-facing pixel grid, in one draw
 * call. Stamps added later cover earlier ones, so a shape is built by stamping
 * its outline, then its body, then its core.
 */
export class PixelBlobBatch {
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material = createPixelBlobMaterial();
  private readonly mesh: THREE.Mesh;
  private readonly discs = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BLOBS * 4), 4);
  private readonly tints = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BLOBS * 4), 4);
  private count = 0;

  constructor(private readonly parent: THREE.Group, quad: THREE.PlaneGeometry) {
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.attributes.position);
    this.geometry.setAttribute('aDisc', this.discs.setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aTint', this.tints.setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    // Above the sprite-sheet effects, so an explosion never hides an orb in flight.
    this.mesh.renderOrder = 22;
    this.parent.add(this.mesh);
  }

  public beginFrame(): void {
    this.count = 0;
  }

  public add(x: number, y: number, z: number, radius: number, color: string, alpha = 1): void {
    if (this.count >= MAX_BLOBS) return;
    const i = this.count++;
    const { r, g, b } = colorOf(color);
    this.discs.setXYZW(i, x, y, z, radius);
    this.tints.setXYZW(i, r, g, b, alpha);
  }

  public endFrame(): void {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    for (const attr of [this.discs, this.tints]) {
      attr.clearUpdateRanges();
      if (this.count === 0) continue;
      attr.addUpdateRange(0, this.count * 4);
      attr.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.parent.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}
