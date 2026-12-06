import * as THREE from 'three';
import { AnimClip, sampleClip } from './animClips';
import { LoadedRigDef, RigPartName, RigPartTextures } from './rigManifest';

const TILT_X = -0.44;
const PART_NAMES: RigPartName[] = ['cape', 'footL', 'footR', 'torso', 'head', 'weapon'];

export interface RigPoseState {
  rig: LoadedRigDef;
  x: number;
  y?: number;
  z: number;
  facing: number;
  animTime: number;
  moving: boolean;
  clip?: AnimClip;
  clipTime?: number;
  aimAngle?: number;
  recoilRatio?: number;
  dashRatio?: number;
  dashSquashRatio?: number;
  flash?: boolean;
  overdrive?: boolean;
  windup?: boolean;
  hover?: boolean;
  slimeSquish?: boolean;
  wingsFlap?: boolean;
  popScale?: number;
  alpha?: number;
  tint?: string | number;
  scaleMult?: number;
}

interface RigInstance {
  root: THREE.Group;
  parts: Record<RigPartName, THREE.Mesh>;
}

export class RigPool {
  private readonly instances: RigInstance[] = [];
  private readonly centerGeo: THREE.PlaneGeometry;
  private readonly weaponGeo: THREE.PlaneGeometry;
  private cursor = 0;

  constructor(private readonly parent: THREE.Group, initialSize = 36) {
    this.centerGeo = new THREE.PlaneGeometry(1, 1);
    this.weaponGeo = new THREE.PlaneGeometry(1, 1);
    // Offset grip near left edge so 360° aiming pivots right at the hand.
    this.weaponGeo.translate(0.32, 0, 0);

    for (let i = 0; i < initialSize; i++) {
      this.instances.push(this.createInstance());
    }
  }

  private createInstance(): RigInstance {
    const root = new THREE.Group();
    root.visible = false;
    this.parent.add(root);

    const parts = {} as Record<RigPartName, THREE.Mesh>;
    for (const name of PART_NAMES) {
      const mat = new THREE.MeshStandardMaterial({
        roughness: 0.84,
        metalness: 0.1,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        transparent: false,
        forceSinglePass: true,
      });
      const mesh = new THREE.Mesh(name === 'weapon' ? this.weaponGeo : this.centerGeo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);
      parts[name] = mesh;
    }

    return { root, parts };
  }

  public beginFrame(): void {
    this.cursor = 0;
  }

  private applyPartMaterial(
    mesh: THREE.Mesh,
    spec: RigPartTextures,
    opts: {
      alpha: number;
      tint: string | number;
      flash: boolean;
      emissiveHex: string | number;
      emissiveInt: number;
      castShadow: boolean;
    }
  ): void {
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (!mat.map || !mat.normalMap !== !spec.normalTex) mat.needsUpdate = true;
    mat.map = spec.tex;
    mat.normalMap = spec.normalTex;
    const isTrans = opts.alpha < 0.99;
    if (mat.transparent !== isTrans) {
      mat.transparent = isTrans;
      mat.alphaTest = isTrans ? 0.08 : 0.42;
      mat.needsUpdate = true;
    }
    mat.opacity = opts.alpha;
    mat.color.set(opts.tint);

    if (opts.flash) {
      mat.emissive.setHex(0xffffff);
      mat.emissiveIntensity = 0.78;
    } else if (opts.emissiveInt > 0) {
      mat.emissive.set(opts.emissiveHex);
      mat.emissiveIntensity = opts.emissiveInt;
    } else {
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0;
    }
    mesh.castShadow = opts.castShadow;
  }

  public acquire(pose: RigPoseState): void {
    let inst = this.instances[this.cursor];
    if (!inst) {
      inst = this.createInstance();
      this.instances.push(inst);
    }
    this.cursor++;

    const t = pose.animTime;
    const facing = pose.facing < 0 ? -1 : 1;
    const scaleMult = pose.scaleMult ?? 1;
    const pop = pose.popScale ?? 1;
    const tint = pose.tint ?? 0xffffff;
    const flash = Boolean(pose.flash);
    let qClipTime = pose.clipTime ?? 0;
    if (pose.clip && !pose.clip.loop) {
      const steps = Math.max(5, Math.round(pose.clip.duration * 18));
      qClipTime = Math.floor(Math.max(0, Math.min(1, qClipTime)) * steps) / steps;
    }
    const sampled = pose.clip ? sampleClip(pose.clip, qClipTime) : null;

    if (sampled) {
      const rp = sampled.root;
      const alpha = (pose.alpha ?? 1) * rp.alpha;
      const rootSx = pop * scaleMult * rp.sx;
      const rootSy = pop * scaleMult * rp.sy;

      inst.root.position.set(
        pose.x + rp.dx * facing,
        (pose.y ?? 0) + rp.dy,
        pose.z + rp.dz
      );
      inst.root.rotation.set(TILT_X, 0, -rp.rot * facing);
      inst.root.scale.set(rootSx, rootSy, 1);
      inst.root.visible = alpha > 0.02;

      const baseEmissiveHex = pose.windup ? '#ff4522' : pose.overdrive ? '#ff9b2a' : '#000000';
      const baseEmissiveInt = pose.windup ? 0.35 : pose.overdrive ? 0.24 : 0;

      const applySimplePart = (name: Exclude<RigPartName, 'weapon'>) => {
        const spec = pose.rig.parts[name];
        const mesh = inst.parts[name];
        if (!spec) {
          mesh.visible = false;
          return;
        }
        const pt = sampled[name];
        const partAlpha = alpha * pt.alpha;
        const emInt = pt.emissive > 0 ? pt.emissive : baseEmissiveInt;
        const emCol = pt.emissive > 0 && pt.emissiveColor ? pt.emissiveColor : baseEmissiveHex;
        this.applyPartMaterial(mesh, spec, {
          alpha: partAlpha,
          tint,
          flash,
          emissiveHex: emCol,
          emissiveInt: emInt,
          castShadow: partAlpha >= 0.99,
        });
        mesh.position.set(
          (spec.ox + pt.dx) * facing,
          spec.oy + pt.dy,
          spec.oz + pt.dz
        );
        mesh.rotation.set(0, 0, -pt.rot * facing);
        mesh.scale.set(spec.w * facing * pt.sx, spec.h * pt.sy, 1);
        mesh.visible = partAlpha > 0.02;
      };

      applySimplePart('cape');
      applySimplePart('footL');
      applySimplePart('footR');
      applySimplePart('torso');
      applySimplePart('head');

      const weaponSpec = pose.rig.parts.weapon;
      if (weaponSpec && pose.aimAngle !== undefined) {
        const m = inst.parts.weapon;
        const wt = sampled.weapon;
        const emInt = wt.emissive > 0 ? wt.emissive : pose.overdrive ? 0.52 : baseEmissiveInt;
        const emCol =
          wt.emissive > 0 && wt.emissiveColor
            ? wt.emissiveColor
            : pose.overdrive
              ? '#ffbf45'
              : baseEmissiveHex;
        this.applyPartMaterial(m, weaponSpec, {
          alpha: alpha * wt.alpha,
          tint,
          flash,
          emissiveHex: emCol,
          emissiveInt: emInt,
          castShadow: false,
        });
        const ang = pose.aimAngle;
        const aimCos = Math.cos(ang);
        const aimSin = Math.sin(ang);
        const rotSign = aimCos < 0 ? -1 : 1;
        m.position.set(
          aimCos * (2.6 + wt.dx),
          weaponSpec.oy + wt.dy,
          weaponSpec.oz + (aimSin >= 0 ? 0.3 : -0.35) + aimSin * wt.dx * 0.4 + wt.dz
        );
        m.rotation.set(0, 0, -ang + wt.rot * rotSign);
        m.scale.set(weaponSpec.w * wt.sx, weaponSpec.h * rotSign * wt.sy, 1);
        m.visible = alpha * wt.alpha > 0.02;
      } else {
        inst.parts.weapon.visible = false;
      }
      return;
    }

    const alpha = pose.alpha ?? 1;
    const dash = pose.dashRatio ?? 0;
    const squash = pose.dashSquashRatio ?? 0;
    const recoil = pose.recoilRatio ?? 0;

    let rootSx = pop * scaleMult;
    let rootSy = pop * scaleMult;
    if (dash > 0) {
      rootSx *= 1.22;
      rootSy *= 0.82;
    } else if (squash > 0) {
      rootSx *= 1 + 0.16 * squash;
      rootSy *= 1 - 0.14 * squash;
    } else if (recoil > 0.45) {
      rootSx *= 1.07;
      rootSy *= 0.94;
    }
    if (pose.slimeSquish) {
      const sl = Math.sin(t * 7.5) * 0.14;
      rootSx *= 1 - sl;
      rootSy *= 1 + sl;
    }

    const stridePhase = t * 11;
    const bodyBob = pose.moving ? Math.abs(Math.sin(stridePhase)) * 1.15 : Math.sin(t * 3.2) * 0.35;
    const hoverLift = pose.hover ? 2.2 + Math.sin(t * 4.2) * 1.3 : 0;
    const windupCrouch = pose.windup ? -1.4 : 0;
    const torsoLean = pose.moving ? facing * 0.08 : 0;
    const dashLean = dash > 0 ? -facing * 0.28 : 0;

    inst.root.position.set(pose.x, pose.y ?? 0, pose.z);
    inst.root.rotation.set(TILT_X, 0, dashLean);
    inst.root.scale.set(rootSx, rootSy, 1);
    inst.root.visible = true;

    const capeSpec = pose.rig.parts.cape;
    const footLSpec = pose.rig.parts.footL;
    const footRSpec = pose.rig.parts.footR;
    const torsoSpec = pose.rig.parts.torso;
    const headSpec = pose.rig.parts.head;
    const weaponSpec = pose.rig.parts.weapon;

    const matCommon = {
      alpha,
      tint,
      flash,
      emissiveHex: pose.windup ? 0xff4522 : pose.overdrive ? 0xff9b2a : 0x000000,
      emissiveInt: pose.windup ? 0.35 : pose.overdrive ? 0.24 : 0,
      castShadow: alpha >= 0.99,
    };

    // 1. Cape / Wings
    if (capeSpec) {
      const m = inst.parts.cape;
      this.applyPartMaterial(m, capeSpec, matCommon);
      const flapScale = pose.wingsFlap ? 0.85 + Math.sin(t * 17) * 0.2 : 1;
      const sway = pose.moving ? Math.sin(t * 10) * 0.12 : Math.sin(t * 2.8) * 0.05;
      m.position.set(
        capeSpec.ox * facing - (pose.moving ? facing * 1.1 : 0),
        capeSpec.oy + bodyBob * 0.7 + hoverLift + windupCrouch,
        capeSpec.oz
      );
      m.rotation.set(0, 0, sway - facing * dash * 0.22);
      m.scale.set(capeSpec.w * facing * flapScale, capeSpec.h, 1);
      m.visible = true;
    } else {
      inst.parts.cape.visible = false;
    }

    // 2. Feet (alternating stride)
    const strideL = pose.moving && dash <= 0 && !pose.hover ? Math.sin(stridePhase) : 0;
    const strideR = pose.moving && dash <= 0 && !pose.hover ? -Math.sin(stridePhase) : 0;
    if (footLSpec) {
      const m = inst.parts.footL;
      this.applyPartMaterial(m, footLSpec, matCommon);
      m.position.set(
        footLSpec.ox * facing + strideL * 1.4,
        footLSpec.oy + Math.max(0, strideL) * 1.6 + hoverLift * 0.5,
        footLSpec.oz
      );
      m.rotation.set(0, 0, strideL * 0.16);
      m.scale.set(footLSpec.w * facing, footLSpec.h, 1);
      m.visible = true;
    } else {
      inst.parts.footL.visible = false;
    }

    if (footRSpec) {
      const m = inst.parts.footR;
      this.applyPartMaterial(m, footRSpec, matCommon);
      m.position.set(
        footRSpec.ox * facing + strideR * 1.4,
        footRSpec.oy + Math.max(0, strideR) * 1.6 + hoverLift * 0.5,
        footRSpec.oz
      );
      m.rotation.set(0, 0, strideR * 0.16);
      m.scale.set(footRSpec.w * facing, footRSpec.h, 1);
      m.visible = true;
    } else {
      inst.parts.footR.visible = false;
    }

    // 3. Torso
    if (torsoSpec) {
      const m = inst.parts.torso;
      this.applyPartMaterial(m, torsoSpec, matCommon);
      m.position.set(torsoSpec.ox * facing, torsoSpec.oy + bodyBob + hoverLift + windupCrouch, torsoSpec.oz);
      m.rotation.set(0, 0, -torsoLean);
      m.scale.set(torsoSpec.w * facing, torsoSpec.h, 1);
      m.visible = true;
    } else {
      inst.parts.torso.visible = false;
    }

    // 4. Head (independent counter-bob + subtle gaze tilt)
    if (headSpec) {
      const m = inst.parts.head;
      this.applyPartMaterial(m, headSpec, matCommon);
      const breathHead = pose.moving ? bodyBob * 1.15 : Math.sin(t * 3.2 - 0.6) * 0.5;
      m.position.set(
        headSpec.ox * facing + torsoLean * 2,
        headSpec.oy + breathHead + hoverLift + windupCrouch * 1.25,
        headSpec.oz
      );
      m.rotation.set(0, 0, -torsoLean * 0.6);
      m.scale.set(headSpec.w * facing, headSpec.h, 1);
      m.visible = true;
    } else {
      inst.parts.head.visible = false;
    }

    // 5. Weapon arm (360° cursor aim tracking + recoil kickback + Overdrive glow)
    if (weaponSpec && pose.aimAngle !== undefined) {
      const m = inst.parts.weapon;
      this.applyPartMaterial(m, weaponSpec, {
        ...matCommon,
        emissiveHex: pose.windup ? 0xff4522 : pose.overdrive ? 0xffbf45 : 0x000000,
        emissiveInt: pose.windup ? 0.55 : pose.overdrive ? 0.52 : 0,
        castShadow: false,
      });
      const ang = pose.aimAngle;
      const aimCos = Math.cos(ang);
      const aimSin = Math.sin(ang);
      const kickDist = -recoil * 3.2;
      const pivotX = aimCos * (2.6 + kickDist);
      const pivotY = weaponSpec.oy + bodyBob + hoverLift + windupCrouch + Math.sin(t * 3.2) * 0.2;
      const pivotZ = weaponSpec.oz + (aimSin >= 0 ? 0.3 : -0.35);

      const windupSwing = pose.windup ? facing * 0.65 : 0;
      m.position.set(pivotX, pivotY, pivotZ);
      m.rotation.set(0, 0, -ang + windupSwing);
      m.scale.set(weaponSpec.w, weaponSpec.h * (aimCos < 0 ? -1 : 1), 1);
      m.visible = true;
    } else {
      inst.parts.weapon.visible = false;
    }
  }

  public endFrame(): void {
    for (let i = this.cursor; i < this.instances.length; i++) {
      this.instances[i].root.visible = false;
    }
  }

  public dispose(): void {
    for (const inst of this.instances) {
      for (const name of PART_NAMES) {
        (inst.parts[name].material as THREE.Material).dispose();
      }
    }
    this.centerGeo.dispose();
    this.weaponGeo.dispose();
  }
}
