import type { AnimClipName } from './animClips';

export interface JointPose {
  px?: number;
  py?: number;
  pz?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

export interface Rig3DPose {
  pelvis: JointPose;
  chest: JointPose;
  head: JointPose;
  armL: JointPose;
  forearmL: JointPose;
  armR: JointPose;
  forearmR: JointPose;
  thighL: JointPose;
  shinL: JointPose;
  thighR: JointPose;
  shinR: JointPose;
  cape: JointPose;
  weapon: JointPose;
  wingsL: JointPose[];
  wingsR: JointPose[];
  innerCore?: JointPose;
}

export type Rig3DMotionArchetype =
  | 'humanoid_caster'
  | 'humanoid_gunner'
  | 'humanoid_knight'
  | 'martial' // Ready for Monk or agile melee classes
  | 'skeleton_melee'
  | 'brute_heavy'
  | 'slime_gel'
  | 'flyer_wing'
  | 'boss_warden'
  | 'boss_shade'
  | 'boss_seraph';

function zeroJoint(): JointPose {
  return { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
}

export function createNeutralPose(): Rig3DPose {
  return {
    pelvis: zeroJoint(),
    chest: zeroJoint(),
    head: zeroJoint(),
    armL: zeroJoint(),
    forearmL: zeroJoint(),
    armR: zeroJoint(),
    forearmR: zeroJoint(),
    thighL: zeroJoint(),
    shinL: zeroJoint(),
    thighR: zeroJoint(),
    shinR: zeroJoint(),
    cape: zeroJoint(),
    weapon: zeroJoint(),
    wingsL: [zeroJoint(), zeroJoint(), zeroJoint()],
    wingsR: [zeroJoint(), zeroJoint(), zeroJoint()],
    innerCore: zeroJoint(),
  };
}

/** Reset every joint in place (0 heap allocations during hot frame loop). */
export function resetPose(pose: Rig3DPose): void {
  const joints: JointPose[] = [
    pose.pelvis,
    pose.chest,
    pose.head,
    pose.armL,
    pose.forearmL,
    pose.armR,
    pose.forearmR,
    pose.thighL,
    pose.shinL,
    pose.thighR,
    pose.shinR,
    pose.cape,
    pose.weapon,
    ...pose.wingsL,
    ...pose.wingsR,
  ];
  if (pose.innerCore) joints.push(pose.innerCore);
  for (const j of joints) {
    j.px = 0;
    j.py = 0;
    j.pz = 0;
    j.rx = 0;
    j.ry = 0;
    j.rz = 0;
    j.sx = 1;
    j.sy = 1;
    j.sz = 1;
  }
}

function snapOut(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - u, 3);
}

function snapAttackCurve(t: number): number {
  // Fast anticipation (0..0.18), explosive follow-through (0.18..0.48), crisp settle
  if (t < 0.18) return -0.35 * (t / 0.18);
  if (t < 0.45) return -0.35 + 1.35 * snapOut((t - 0.18) / 0.27);
  return 1.0 - 0.65 * Math.pow((t - 0.45) / 0.55, 1.4);
}

/**
 * Evaluates a full biomechanical 3D skeleton pose for `clipName` at normalized time `t` (`0..1`).
 * Coordinate space of skeleton when facing `+X`:
 *   +X = Forward | +Y = Up | +Z = Character's Right | -Z = Character's Left
 *   Hinging downward limbs (arms/legs): rz > 0 swings FORWARD (+X), rz < 0 swings BACKWARD (-X)
 *   Hinging upward spine/head: rz < 0 leans FORWARD (+X), rz > 0 leans BACKWARD (-X)
 */
export function evaluateRig3DPose(
  out: Rig3DPose,
  archetype: Rig3DMotionArchetype,
  clipName: AnimClipName,
  tNorm: number,
  time: number,
  options?: { recoil?: number; dashSquash?: number; aimYawDelta?: number }
): void {
  resetPose(out);
  const t = ((tNorm % 1) + 1) % 1;
  const tau = Math.PI * 2;
  const phase = t * tau;

  // --- SLIME GEL PHYSICS ---
  if (archetype === 'slime_gel') {
    const core = out.innerCore!;
    if (clipName === 'idle') {
      const s = Math.sin(phase);
      out.pelvis.sx = 1 + 0.08 * s;
      out.pelvis.sz = 1 + 0.08 * s;
      out.pelvis.sy = 1 - 0.1 * s;
      core.py = Math.sin(phase - 0.7) * 0.45;
      core.ry = time * 1.1;
    } else if (clipName === 'run') {
      const hop = Math.abs(Math.sin(phase));
      const squash = hop < 0.25 ? 1 - hop * 4 : 0;
      out.pelvis.py = hop * 4.5;
      out.pelvis.sx = hop > 0.25 ? 0.88 : 1 + squash * 0.22;
      out.pelvis.sz = out.pelvis.sx;
      out.pelvis.sy = hop > 0.25 ? 1.18 : 1 - squash * 0.22;
      core.py = -Math.cos(phase) * 0.8;
      core.ry = time * 2.2;
    } else if (clipName === 'windup') {
      const p = snapOut(t);
      out.pelvis.sx = 1 + 0.28 * p;
      out.pelvis.sz = 1 + 0.28 * p;
      out.pelvis.sy = 1 - 0.32 * p;
      out.pelvis.px = -1.2 * p;
    } else if (clipName === 'attack' || clipName === 'cast') {
      const s = snapAttackCurve(t);
      out.pelvis.px = s * 3.8;
      out.pelvis.py = Math.max(0, Math.sin(t * Math.PI)) * 3.2;
      out.pelvis.sx = 1 + Math.max(0, s) * 0.24;
      out.pelvis.sy = 1 - Math.max(0, s) * 0.16;
      core.px = s * 1.1;
    } else if (clipName === 'hurt') {
      const h = Math.sin(t * Math.PI);
      out.pelvis.px = -2.2 * h;
      out.pelvis.sx = 1 + 0.2 * h;
      out.pelvis.sy = 1 - 0.24 * h;
    } else if (clipName === 'death') {
      const d = snapOut(t);
      out.pelvis.sx = 1 + 0.55 * d;
      out.pelvis.sz = 1 + 0.55 * d;
      out.pelvis.sy = Math.max(0.18, 1 - 0.82 * d);
      core.sy = Math.max(0.25, 1 - 0.75 * d);
    }
    return;
  }

  // --- WINGED / HOVERING ARCHETYPES (Imp, Shade, Boss Shade, Boss Seraph) ---
  const isBossSeraph = archetype === 'boss_seraph';
  const isBossShade = archetype === 'boss_shade';
  const isFlyer = archetype === 'flyer_wing' || isBossShade || isBossSeraph;
  const isBrute = archetype === 'brute_heavy' || archetype === 'boss_warden';
  const isKnight = archetype === 'humanoid_knight';
  const isGunner = archetype === 'humanoid_gunner';
  const isMartial = archetype === 'martial';

  if (clipName === 'idle') {
    const breath = Math.sin(phase);
    if (isFlyer) {
      out.pelvis.py = 1.6 + breath * 1.1;
      out.chest.rz = -0.08 + breath * 0.04;
      out.head.rz = 0.05 - breath * 0.04;
      out.armL.rz = 0.35 + breath * 0.1;
      out.armR.rz = 0.45 - breath * 0.1;
      out.forearmL.rz = 0.45;
      out.forearmR.rz = 0.55;
      out.thighL.rz = -0.22;
      out.shinL.rz = -0.35;
      out.thighR.rz = 0.15;
      out.shinR.rz = -0.25;
      out.cape.rz = -0.25 - breath * 0.08;
      // 6-wing / bat-wing staggered rhythm
      for (let w = 0; w < 3; w++) {
        const wBeat = Math.sin(phase - w * 0.55);
        out.wingsR[w].rx = 0.18 - w * 0.14 + wBeat * (0.28 + w * 0.04);
        out.wingsL[w].rx = -(0.18 - w * 0.14 + wBeat * (0.28 + w * 0.04));
        out.wingsR[w].ry = -0.22 - wBeat * 0.14;
        out.wingsL[w].ry = 0.22 + wBeat * 0.14;
      }
    } else {
      // Combat ready heroic stance
      out.pelvis.py = breath * 0.35;
      out.pelvis.ry = -0.14; // subtle 3/4 stance twist
      out.chest.ry = 0.12;
      out.chest.rz = -0.06 + breath * 0.03;
      out.head.rz = 0.05 - breath * 0.03;
      out.thighL.rz = 0.18;
      out.shinL.rz = -0.24;
      out.thighR.rz = -0.2;
      out.shinR.rz = -0.14;
      out.armL.rz = isKnight ? 0.55 : 0.28 + breath * 0.06;
      out.forearmL.rz = isKnight ? 0.85 : 0.55;
      out.armR.rz = isBrute ? 0.35 : 0.42 - breath * 0.06;
      out.forearmR.rz = isGunner ? 0.95 : 0.65;
      out.cape.rz = -0.18 - Math.sin(time * 2.4) * 0.08;
    }
  } else if (clipName === 'run') {
    const stride = Math.sin(phase);
    const bounce = Math.abs(Math.cos(phase));
    if (isFlyer) {
      out.pelvis.py = 2.0 + Math.sin(phase) * 1.2;
      out.chest.rz = -0.28;
      out.head.rz = 0.22;
      out.thighL.rz = -0.35 + stride * 0.15;
      out.shinL.rz = -0.45;
      out.thighR.rz = -0.15 - stride * 0.15;
      out.shinR.rz = -0.35;
      out.armL.rz = -0.35;
      out.armR.rz = 0.6;
      out.forearmR.rz = 0.5;
      out.cape.rz = -0.58 - Math.cos(phase) * 0.1;
      for (let w = 0; w < 3; w++) {
        const wBeat = Math.sin(phase * 1.5 - w * 0.5);
        out.wingsR[w].rx = 0.1 - w * 0.12 + wBeat * 0.45;
        out.wingsL[w].rx = -(0.1 - w * 0.12 + wBeat * 0.45);
        out.wingsR[w].ry = -0.3 - wBeat * 0.18;
        out.wingsL[w].ry = 0.3 + wBeat * 0.18;
      }
    } else {
      // Full Dead-Cells-style weighted athletic run
      const stepAmp = isBrute ? 0.62 : 0.9;
      out.pelvis.py = (1 - bounce) * (isBrute ? 0.9 : 1.5) - 0.5;
      out.pelvis.ry = stride * 0.2;
      out.chest.ry = -stride * 0.26;
      out.chest.rz = -(isBrute ? 0.14 : 0.24) - bounce * 0.06;
      out.head.rz = 0.16;

      // Left leg forward/back + knee tuck when swinging forward
      out.thighL.rz = stride * stepAmp;
      out.shinL.rz = stride > 0 ? -0.15 - (1 - stride) * 0.45 : -0.85 * Math.abs(stride);
      // Right leg opposite
      out.thighR.rz = -stride * stepAmp;
      out.shinR.rz = -stride > 0 ? -0.15 - (1 + stride) * 0.45 : -0.85 * Math.abs(stride);

      // Opposite arm swing
      out.armL.rz = -stride * 0.72 + (isKnight ? 0.35 : 0.1);
      out.forearmL.rz = isKnight ? 0.9 : 0.85;
      out.armR.rz = stride * 0.58 + 0.35;
      out.forearmR.rz = isGunner ? 0.95 : 0.75;
      out.cape.rz = -0.45 - Math.sin(phase * 2) * 0.14;
    }
  } else if (clipName === 'dash') {
    const p = Math.sin(t * Math.PI);
    out.pelvis.py = 1.6 * p;
    out.chest.rz = -0.52;
    out.head.rz = 0.35;
    out.thighL.rz = 0.75;
    out.shinL.rz = -0.9;
    out.thighR.rz = -0.85;
    out.shinR.rz = -0.4;
    out.armL.rz = -0.85;
    out.armR.rz = 0.85;
    out.forearmR.rz = 0.35;
    out.cape.rz = -0.88;
  } else if (clipName === 'windup') {
    const c = snapOut(t);
    out.pelvis.py = -0.8 * c;
    out.pelvis.ry = 0.28 * c;
    out.chest.ry = 0.48 * c;
    out.chest.rz = 0.22 * c;
    out.head.rz = -0.15 * c;
    out.thighL.rz = 0.38 * c;
    out.shinL.rz = -0.52 * c;
    out.thighR.rz = -0.45 * c;
    out.shinR.rz = -0.35 * c;
    // Cock weapon / hammer / orb back high
    out.armR.rz = -1.35 * c;
    out.armR.rx = -0.45 * c;
    out.forearmR.rz = 0.7 * c;
    out.armL.rz = 0.65 * c;
    out.cape.rz = -0.15;
    if (isFlyer) {
      out.pelvis.py = 2.8 * c;
      for (let w = 0; w < 3; w++) {
        out.wingsR[w].rx = -0.45 * c;
        out.wingsL[w].rx = 0.45 * c;
        out.wingsR[w].ry = -0.48 * c;
        out.wingsL[w].ry = 0.48 * c;
      }
    }
  } else if (clipName === 'attack') {
    const s = snapAttackCurve(t);
    out.pelvis.px = Math.max(0, s) * 2.2;
    out.pelvis.ry = -s * 0.35;
    out.chest.ry = -s * 0.58;
    out.chest.rz = -0.24 * Math.max(0, s);
    out.head.rz = 0.16 * Math.max(0, s);
    out.thighL.rz = 0.42 * s;
    out.shinL.rz = -0.38;
    out.thighR.rz = -0.42 * s;
    out.shinR.rz = -0.2;

    if (isBrute || archetype === 'skeleton_melee') {
      // Heavy overhead slam / horizontal cleave
      out.armR.rz = -0.9 + s * 2.35;
      out.forearmR.rz = 0.25;
      out.weapon.rz = s * 0.55;
      out.armL.rz = -0.35 * s;
    } else if (isGunner) {
      // Crisp shotgun kickback
      out.armR.rz = 1.15 - s * 0.42;
      out.forearmR.rz = 0.35;
      out.chest.rz = 0.14 * Math.max(0, s);
    } else if (isMartial) {
      // Snappy cross jab & kick extension (future Monk!)
      out.armR.rz = 1.65 * s;
      out.forearmR.rz = 0.15;
      out.armL.rz = -0.55 * s;
    } else {
      // Clean cast / thrust
      out.armR.rz = 1.38 * s;
      out.forearmR.rz = 0.22;
      out.armL.rz = isKnight ? 0.72 : -0.3 * s;
    }
    out.cape.rz = -0.42 - Math.max(0, s) * 0.22;
    if (isFlyer) {
      out.pelvis.py = 1.8 - s * 0.6;
      for (let w = 0; w < 3; w++) {
        out.wingsR[w].rx = 0.45 * s;
        out.wingsL[w].rx = -0.45 * s;
      }
    }
  } else if (clipName === 'cast') {
    const raise = Math.sin(t * Math.PI);
    out.pelvis.py = (isFlyer ? 3.2 : 1.0) * raise;
    out.chest.rz = -0.15 + raise * 0.25;
    out.head.rz = -0.15 * raise;
    if (isKnight) {
      // Aegis Parry: shield sweeps prominently across front
      out.armL.rz = 1.35 * raise;
      out.armL.ry = -0.55 * raise;
      out.forearmL.rz = 0.45;
      out.armR.rz = -0.35;
    } else {
      // Raise both arms overhead / thrust spell
      out.armL.rz = 1.55 * raise;
      out.armR.rz = 1.75 * raise;
      out.forearmL.rz = 0.35;
      out.forearmR.rz = 0.35;
    }
    out.cape.rz = -0.55 * raise - 0.15;
    if (isFlyer) {
      for (let w = 0; w < 3; w++) {
        out.wingsR[w].rx = -0.55 * raise;
        out.wingsL[w].rx = 0.55 * raise;
      }
    }
  } else if (clipName === 'hurt') {
    const h = Math.sin(t * Math.PI);
    out.pelvis.px = -1.6 * h;
    out.chest.rz = 0.38 * h;
    out.head.rz = 0.25 * h;
    out.armL.rz = -0.55 * h;
    out.armR.rz = -0.65 * h;
    out.thighL.rz = 0.25 * h;
    out.thighR.rz = -0.25 * h;
  } else if (clipName === 'death') {
    const d = snapOut(t);
    out.pelvis.py = -7.5 * d;
    out.pelvis.rz = -1.42 * d;
    out.pelvis.rx = 0.28 * d;
    out.chest.rz = -0.2 * d;
    out.thighL.rz = 0.35 * d;
    out.shinL.rz = -0.45 * d;
    out.thighR.rz = -0.2 * d;
    out.armL.rz = 0.65 * d;
    out.armR.rz = -0.75 * d;
    out.cape.rz = 0.4 * d;
  }

  // Secondary micro-effects (weapon recoil + dash landing squash)
  if (options?.recoil && options.recoil > 0) {
    const r = options.recoil;
    out.chest.rz = (out.chest.rz ?? 0) + 0.16 * r;
    out.armR.rz = (out.armR.rz ?? 0) - 0.35 * r;
  }
  if (options?.dashSquash && options.dashSquash > 0) {
    const sq = options.dashSquash;
    out.pelvis.sy = (out.pelvis.sy ?? 1) * (1 - 0.15 * sq);
    out.pelvis.sx = (out.pelvis.sx ?? 1) * (1 + 0.12 * sq);
    out.pelvis.sz = (out.pelvis.sz ?? 1) * (1 + 0.12 * sq);
  }

  // 360° Upper-Body Aim Twist: lets torso/shoulders/head/gun track mouse angle cleanly
  if (options?.aimYawDelta && clipName !== 'death') {
    const clampedYaw = Math.max(-1.05, Math.min(1.05, options.aimYawDelta));
    out.chest.ry = (out.chest.ry ?? 0) + clampedYaw * 0.62;
    out.head.ry = (out.head.ry ?? 0) + clampedYaw * 0.34;
    out.armR.ry = (out.armR.ry ?? 0) + clampedYaw * 0.12;
  }
}
