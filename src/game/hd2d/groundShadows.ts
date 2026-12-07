import * as THREE from 'three';

const CAPACITY = 128;
const TEX_PX = 20;
const COLOR = 0x05040a;
/** Seen from the game's camera, this makes a round shadow look like it lies flat. */
const DEPTH_RATIO = 0.72;

const MATRIX = new THREE.Matrix4();

/** Solid in the middle, with a dithered rim, so it reads as pixel art. */
function buildTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TEX_PX;
  const ctx = canvas.getContext('2d')!;
  for (let y = 0; y < TEX_PX; y++) {
    for (let x = 0; x < TEX_PX; x++) {
      const d = Math.hypot(x + 0.5 - TEX_PX / 2, y + 0.5 - TEX_PX / 2) / (TEX_PX / 2);
      if (d > 1 || (d > 0.82 && (x + y) % 2)) continue;
      ctx.fillStyle = `rgba(255, 255, 255, ${d < 0.6 ? 1 : 0.62})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

/** Soft shadows under characters, all in one draw call. Drawn with the room, so characters always stand on top. */
export class GroundShadows {
  private readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  constructor(private readonly parent: THREE.Group) {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: buildTexture(),
      color: COLOR,
      opacity: 0.8,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // Above the pools of light on the floor, which would otherwise wash it out.
    this.mesh.renderOrder = 7;
    this.mesh.count = 0;
    parent.add(this.mesh);
  }

  public beginFrame(): void {
    this.mesh.count = 0;
  }

  public add(x: number, z: number, width: number, offsetX = 0, offsetZ = 0): void {
    if (this.mesh.count >= CAPACITY) return;
    MATRIX.makeScale(width, 1, width * DEPTH_RATIO).setPosition(x + offsetX, 0.6, z + 1 + offsetZ);
    this.mesh.setMatrixAt(this.mesh.count++, MATRIX);
  }

  public endFrame(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.parent.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
