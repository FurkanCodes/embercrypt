import * as THREE from 'three';
import { PALETTE } from '../palette';
import type { Player } from '../types';
import {
  Actor3DRigInstance,
  applyPoseToRig3D,
  createActor3DRig,
  disposeActor3DRig,
  hasActor3DBuilder,
} from './actor3dRig';
import { ActorCrowd, CROWD_KINDS } from './actorCrowd';
import type { AnimClipName } from './animClips';
import { HERO_ALPHA } from './pixelCelShader';
import { createNeutralPose, evaluateRig3DPose } from './rig3dClips';

export interface Actor3DAcquireOpts {
  actorId: string;
  clipName: AnimClipName;
  clipTime: number;
  time: number;
  x: number;
  y?: number;
  z: number;
  facing: number;
  aimAngle?: number;
  alpha?: number;
  tint?: string | number;
  flash?: boolean;
  /** A soft white flash. */
  pulse?: boolean;
  windup?: boolean;
  overdrive?: boolean;
  dashSquashRatio?: number;
  recoilRatio?: number;
  popScale?: number;
  /** Never hidden by effects. */
  hero?: boolean;
}

const FLASH = 0xffffff;
const WINDUP = 0xff3838;
const OVERDRIVE = 0xff9b2a;

const SCRATCH_POSE = createNeutralPose();
const SCRATCH_TINT = new THREE.Color();

function wrapAngleDiff(target: number, source: number): number {
  let d = target - source;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Pooled Dead-Cells style 3D Pixel-Cel Actor Manager.
 * Pre-allocates typed articulated rigs per actorId for zero-GC, zero-recompile 120 FPS rendering.
 */
export class Actor3DPool {
  private readonly pools = new Map<string, Actor3DRigInstance[]>();
  private readonly cursors = new Map<string, number>();
  private meshOutlinesEnabled = true;
  private readonly crowd: ActorCrowd;

  constructor(private readonly parent: THREE.Group) {
    this.crowd = new ActorCrowd(parent);
    // Warm up one of each actor upfront so shaders & geometries are resident before gameplay
    for (const id of [
      'wand',
      'scattergun',
      'lance',
      'blacksmith',
      'merchant',
      'slime',
      'mini_slime',
      'skeleton',
      'imp',
      'brute',
      'shade',
      'bossWarden',
      'bossShade',
      'bossSeraph',
    ]) {
      this.ensurePool(id, 1);
    }
  }

  public hasActor(id: string): boolean {
    return hasActor3DBuilder(id);
  }

  public setMeshOutlinesEnabled(enabled: boolean): void {
    if (this.meshOutlinesEnabled === enabled) return;
    this.meshOutlinesEnabled = enabled;
    for (const list of this.pools.values()) {
      for (const inst of list) {
        for (const bundle of inst.meshes) {
          if (bundle.outline) bundle.outline.visible = enabled;
        }
      }
    }
  }

  private ensurePool(actorId: string, minSize: number): Actor3DRigInstance[] {
    let list = this.pools.get(actorId);
    if (!list) {
      list = [];
      this.pools.set(actorId, list);
    }
    while (list.length < minSize) {
      const inst = createActor3DRig(actorId);
      if (!inst) break;
      inst.root.visible = false;
      for (const bundle of inst.meshes) {
        if (bundle.outline) bundle.outline.visible = this.meshOutlinesEnabled;
      }
      this.parent.add(inst.root);
      list.push(inst);
    }
    return list;
  }

  public beginFrame(): void {
    for (const id of this.pools.keys()) {
      this.cursors.set(id, 0);
    }
    this.crowd.beginFrame();
  }

  /** Adds one of each horde monster, so their shaders are compiled before play. */
  public addWarmupSet(x: number, z: number): void {
    for (const actorId of CROWD_KINDS) this.acquire({ actorId, clipName: 'idle', clipTime: 0, time: 0, x, z, facing: 1 });
  }

  public acquire(opts: Actor3DAcquireOpts): void {
    if (!hasActor3DBuilder(opts.actorId)) return;
    const alpha = opts.alpha ?? 1;
    // Crowds have no outlines of their own; those come from PixelActorPass.
    const crowdRig = alpha >= 0.99 && !this.meshOutlinesEnabled ? this.crowd.rigFor(opts.actorId) : null;
    if (crowdRig) {
      this.pose(crowdRig, opts);
      const mix = opts.flash ? 0.85 : opts.windup ? 0.14 : 0;
      this.crowd.add(opts.actorId, opts.flash ? FLASH : WINDUP, mix, opts.tint);
      return;
    }

    const list = this.ensurePool(opts.actorId, 1);
    const idx = this.cursors.get(opts.actorId) ?? 0;
    if (idx >= list.length) this.ensurePool(opts.actorId, idx + 1);
    const inst = list[idx];
    if (!inst) return;
    this.cursors.set(opts.actorId, idx + 1);

    inst.root.visible = alpha > 0.02;
    if (!inst.root.visible) return;
    this.pose(inst, opts);

    // Uniform flash / overdrive / windup & alpha handling with zero material cloning
    if (opts.flash) {
      inst.uniforms.uFlashColor.value.setHex(FLASH);
      inst.uniforms.uFlashMix.value = 0.85;
    } else if (opts.pulse) {
      inst.uniforms.uFlashColor.value.setHex(FLASH);
      inst.uniforms.uFlashMix.value = 0.08;
    } else if (opts.windup) {
      inst.uniforms.uFlashColor.value.setHex(WINDUP);
      inst.uniforms.uFlashMix.value = 0.14;
    } else if (opts.overdrive) {
      inst.uniforms.uFlashColor.value.setHex(OVERDRIVE);
      inst.uniforms.uFlashMix.value = 0.1;
    } else {
      inst.uniforms.uFlashMix.value = 0;
    }

    inst.uniforms.uSolidAlpha.value = opts.hero ? HERO_ALPHA : 1;
    inst.uniforms.uOutlineOpacity.value = alpha;
    const wantTrans = alpha < 0.99;
    inst.outlineMat.transparent = wantTrans;
    inst.outlineMat.depthWrite = !wantTrans;

    const hasTint = opts.tint !== undefined && opts.tint !== 0xffffff && opts.tint !== '#ffffff';
    if (hasTint) {
      SCRATCH_TINT.set(opts.tint!);
    }
    for (const bundle of inst.meshes) {
      if (hasTint) {
        bundle.mat.color.copy(bundle.baseColor).lerp(SCRATCH_TINT, 0.65);
      } else {
        bundle.mat.color.copy(bundle.baseColor);
      }
      const effectiveAlpha = bundle.baseOpacity * alpha;
      bundle.mat.opacity = effectiveAlpha;
      const matTrans = effectiveAlpha < 0.99;
      if (bundle.mat.transparent !== matTrans) {
        bundle.mat.transparent = matTrans;
        bundle.mat.depthWrite = !matTrans;
      }
      bundle.mesh.castShadow = !matTrans && alpha >= 0.98;
    }
  }

  private pose(inst: Actor3DRigInstance, opts: Actor3DAcquireOpts): void {
    // Orient character cleanly around +Y in 3D space (never invert scale! Keeps BackSide outlines solid)
    const facingAngle = opts.facing < 0 ? Math.PI : 0;
    const bodyAim = opts.aimAngle !== undefined ? opts.aimAngle : facingAngle;
    const hemiAngle = Math.cos(bodyAim) < 0 ? Math.PI : 0;
    const rawDelta = wrapAngleDiff(bodyAim, hemiAngle);
    // Split rotation: pelvis rotates mostly with movement/aim, upper torso twists to face target cleanly
    const pelvisRotY = -hemiAngle - rawDelta * 0.55;
    const chestTwist = -rawDelta * 0.45;

    const scale = opts.popScale ?? 1;
    inst.root.position.set(opts.x, opts.y ?? 0, opts.z);
    inst.root.rotation.set(0, pelvisRotY, 0);
    inst.root.scale.set(scale, scale, scale);

    evaluateRig3DPose(SCRATCH_POSE, inst.archetype, opts.clipName, opts.clipTime, opts.time, {
      recoil: opts.recoilRatio ?? 0,
      dashSquash: opts.dashSquashRatio ?? 0,
      aimYawDelta: chestTwist,
    });
    applyPoseToRig3D(inst, SCRATCH_POSE);
  }

  public endFrame(): void {
    this.crowd.endFrame();
    for (const [id, list] of this.pools) {
      const used = this.cursors.get(id) ?? 0;
      for (let i = used; i < list.length; i++) {
        list[i].root.visible = false;
      }
    }
  }

  public dispose(): void {
    for (const list of this.pools.values()) {
      for (const inst of list) {
        this.parent.remove(inst.root);
        disposeActor3DRig(inst);
      }
    }
    this.crowd.dispose();
    this.pools.clear();
    this.cursors.clear();
  }
}

export function renderPlayer3D(
  pool: Actor3DPool,
  p: Player,
  clipName: AnimClipName,
  normT: number,
  time: number,
  pulse = false
): void {
  if (p.downed) {
    const hoverY = 3 + Math.sin(time * 5 + p.slot) * 2;
    pool.acquire({
      actorId: p.weaponId,
      clipName: 'hurt',
      clipTime: 0.5,
      time,
      x: p.x,
      y: hoverY,
      z: p.y,
      facing: p.facing,
      alpha: 0.45,
      tint: PALETTE.CYAN,
    });
    return;
  }

  for (const ghost of p.afterimages) {
    pool.acquire({
      actorId: p.weaponId,
      clipName: 'dash',
      clipTime: 0.5,
      time,
      x: ghost.x,
      z: ghost.y,
      facing: ghost.facing,
      aimAngle: p.aimAngle,
      alpha: ghost.alpha * 0.36,
      tint: PALETTE.CYAN,
    });
  }

  const py = p.dashTimer > 0 ? 2.5 : 0;
  pool.acquire({
    actorId: p.weaponId,
    clipName,
    clipTime: normT,
    time,
    x: p.x,
    y: py,
    z: p.y,
    facing: p.facing,
    aimAngle: p.aimAngle,
    dashSquashRatio: p.dashEndSquash / 0.12,
    recoilRatio: p.recoilTimer / 0.12,
    flash: p.flashTimer > 0,
    pulse,
    overdrive: p.inOverdrive,
    hero: true,
  });
}
