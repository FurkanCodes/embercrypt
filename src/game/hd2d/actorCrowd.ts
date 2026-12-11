import * as THREE from 'three';
import { Actor3DRigInstance, createActor3DRig } from './actor3dRig';
import { createCrowdMaterial } from './pixelCelShader';

/** The monsters that come in hordes. */
export const CROWD_KINDS = ['slime', 'mini_slime', 'skeleton', 'imp', 'brute', 'shade', 'bat', 'bloater', 'archer', 'leech'] as const;

/** The most of one kind drawn at once. */
const CAPACITY = 192;
const TINT_MIX = 0.65;
const SCRATCH_COLOR = new THREE.Color();

interface Crowd {
  /** Posed once for every monster; never drawn itself. */
  rig: Actor3DRigInstance;
  parts: THREE.InstancedMesh[];
  /** Flash colour and strength of each monster, shared by all its parts. */
  flash: THREE.InstancedBufferAttribute;
  count: number;
}

function buildCrowd(actorId: string, parent: THREE.Group): Crowd {
  const rig = createActor3DRig(actorId)!;
  const flash = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const parts = rig.meshes.map(({ mesh, outline, mat }) => {
    if (outline) mesh.remove(outline);
    const geo = new THREE.BufferGeometry();
    geo.setIndex(mesh.geometry.index);
    for (const [name, attr] of Object.entries(mesh.geometry.attributes)) geo.setAttribute(name, attr);
    geo.setAttribute('aFlash', flash);
    const part = new THREE.InstancedMesh(geo, createCrowdMaterial(mat), CAPACITY);
    part.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    part.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
    part.frustumCulled = false;
    part.receiveShadow = true;
    part.renderOrder = mesh.renderOrder;
    part.count = 0;
    part.visible = false;
    parent.add(part);
    return part;
  });
  return { rig, parts, flash, count: 0 };
}

function upload(attr: THREE.InstancedBufferAttribute, count: number): void {
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, count * attr.itemSize);
  attr.needsUpdate = true;
}

/** Draws every monster of a kind together: one draw call per body part, however many there are. */
export class ActorCrowd {
  private readonly crowds = new Map<string, Crowd>();

  constructor(private readonly parent: THREE.Group) {
    for (const kind of CROWD_KINDS) this.crowds.set(kind, buildCrowd(kind, parent));
  }

  public beginFrame(): void {
    for (const crowd of this.crowds.values()) crowd.count = 0;
  }

  /** The rig to pose before calling `add`, or null if there's no room or this actor isn't drawn as a crowd. */
  public rigFor(actorId: string): Actor3DRigInstance | null {
    const crowd = this.crowds.get(actorId);
    return crowd && crowd.count < CAPACITY ? crowd.rig : null;
  }

  /** Adds one monster, standing as its rig does now. */
  public add(actorId: string, flashColor: number, flashMix: number, tint?: string | number): void {
    const crowd = this.crowds.get(actorId)!;
    const i = crowd.count++;
    crowd.rig.root.updateMatrixWorld(true);
    SCRATCH_COLOR.setHex(flashColor);
    crowd.flash.setXYZW(i, SCRATCH_COLOR.r, SCRATCH_COLOR.g, SCRATCH_COLOR.b, flashMix);
    if (tint !== undefined) SCRATCH_COLOR.set(tint);
    crowd.parts.forEach((part, k) => {
      const { mesh, mat, baseColor } = crowd.rig.meshes[k];
      part.setMatrixAt(i, mesh.matrixWorld);
      mat.color.copy(baseColor);
      if (tint !== undefined) mat.color.lerp(SCRATCH_COLOR, TINT_MIX);
      part.setColorAt(i, mat.color);
    });
  }

  public endFrame(): void {
    for (const { parts, flash, count } of this.crowds.values()) {
      if (count > 0) upload(flash, count);
      for (const part of parts) {
        part.count = count;
        part.visible = count > 0;
        if (count === 0) continue;
        upload(part.instanceMatrix, count);
        upload(part.instanceColor!, count);
      }
    }
  }

  public dispose(): void {
    for (const { parts } of this.crowds.values()) {
      for (const part of parts) {
        this.parent.remove(part);
        (part.material as THREE.Material).dispose();
        part.dispose();
      }
    }
    this.crowds.clear();
  }
}
