import * as THREE from 'three';
import { PALETTE } from '../palette';
import {
  geoBox,
  geoDisc,
  geoFlowingCape,
  geoHeroTorso,
  geoHorn,
  geoPauldron,
  geoSculptedHead,
  geoSphere,
  geoSword,
  geoTaperedLimb,
  geoTorus,
  geoWingBlade,
  geoWizardHood,
} from './geometryCraft';
import {
  buildCelMesh,
  CelActorUniforms,
  CelMeshBundle,
  createCelActorUniforms,
  createInkOutlineMaterial,
  PixelSurfaceKind,
} from './pixelCelShader';
import { JointPose, Rig3DMotionArchetype, Rig3DPose } from './rig3dClips';

export interface Actor3DRigInstance {
  actorId: string;
  archetype: Rig3DMotionArchetype;
  hasLegs: boolean;
  hipHeight: number;
  root: THREE.Group;
  uniforms: CelActorUniforms;
  outlineMat: THREE.ShaderMaterial;
  meshes: CelMeshBundle[];
  joints: {
    pelvis: THREE.Group;
    chest: THREE.Group;
    head: THREE.Group;
    armL: THREE.Group;
    forearmL: THREE.Group;
    armR: THREE.Group;
    forearmR: THREE.Group;
    thighL: THREE.Group;
    shinL: THREE.Group;
    thighR: THREE.Group;
    shinR: THREE.Group;
    cape: THREE.Group;
    weapon: THREE.Group;
    wingsL: THREE.Group[];
    wingsR: THREE.Group[];
    innerCore?: THREE.Group;
  };
  baseJointPos: Map<THREE.Group, THREE.Vector3>;
}

interface LimbsDims {
  scale: number;
  hipH: number;
  thighL: number;
  shinL: number;
  hipSpread: number;
  torsoW: number;
  topW: number;
  torsoH: number;
  botD: number;
  topD: number;
  uArmL: number;
  fArmL: number;
}

function makeRigShell(actorId: string, archetype: Rig3DMotionArchetype, outlineThickness: number, hasLegs = true): Actor3DRigInstance {
  const uniforms = createCelActorUniforms();
  const outlineMat = createInkOutlineMaterial(outlineThickness, uniforms, false);
  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  const chest = new THREE.Group();
  const head = new THREE.Group();
  const armL = new THREE.Group();
  const forearmL = new THREE.Group();
  const armR = new THREE.Group();
  const forearmR = new THREE.Group();
  const thighL = new THREE.Group();
  const shinL = new THREE.Group();
  const thighR = new THREE.Group();
  const shinR = new THREE.Group();
  const cape = new THREE.Group();
  const weapon = new THREE.Group();
  const wingsL = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  const wingsR = [new THREE.Group(), new THREE.Group(), new THREE.Group()];

  root.add(pelvis);
  pelvis.add(chest, thighL, thighR);
  thighL.add(shinL);
  thighR.add(shinR);
  chest.add(head, armL, armR, cape, ...wingsL, ...wingsR);
  armL.add(forearmL);
  armR.add(forearmR);
  forearmR.add(weapon);

  return {
    actorId,
    archetype,
    hasLegs,
    hipHeight: 8.2,
    root,
    uniforms,
    outlineMat,
    meshes: [],
    joints: {
      pelvis,
      chest,
      head,
      armL,
      forearmL,
      armR,
      forearmR,
      thighL,
      shinL,
      thighR,
      shinR,
      cape,
      weapon,
      wingsL,
      wingsR,
    },
    baseJointPos: new Map(),
  };
}

function recordBasePositions(rig: Actor3DRigInstance): void {
  const all: THREE.Group[] = [
    rig.joints.pelvis,
    rig.joints.chest,
    rig.joints.head,
    rig.joints.armL,
    rig.joints.forearmL,
    rig.joints.armR,
    rig.joints.forearmR,
    rig.joints.thighL,
    rig.joints.shinL,
    rig.joints.thighR,
    rig.joints.shinR,
    rig.joints.cape,
    rig.joints.weapon,
    ...rig.joints.wingsL,
    ...rig.joints.wingsR,
  ];
  if (rig.joints.innerCore) all.push(rig.joints.innerCore);
  for (const g of all) {
    rig.baseJointPos.set(g, g.position.clone());
  }
}

function applyJointPose(rig: Actor3DRigInstance, group: THREE.Group, jp: JointPose | undefined): void {
  const base = rig.baseJointPos.get(group);
  if (!base || !jp) return;
  group.position.set(base.x + (jp.px ?? 0), base.y + (jp.py ?? 0), base.z + (jp.pz ?? 0));
  group.rotation.set(jp.rx ?? 0, jp.ry ?? 0, jp.rz ?? 0);
  group.scale.set(jp.sx ?? 1, jp.sy ?? 1, jp.sz ?? 1);
}

/** Applies a solved 3D biomechanical pose to all hierarchical joints without heap allocations. */
export function applyPoseToRig3D(rig: Actor3DRigInstance, pose: Rig3DPose): void {
  applyJointPose(rig, rig.joints.pelvis, pose.pelvis);
  applyJointPose(rig, rig.joints.chest, pose.chest);
  applyJointPose(rig, rig.joints.head, pose.head);
  applyJointPose(rig, rig.joints.armL, pose.armL);
  applyJointPose(rig, rig.joints.forearmL, pose.forearmL);
  applyJointPose(rig, rig.joints.armR, pose.armR);
  applyJointPose(rig, rig.joints.forearmR, pose.forearmR);
  applyJointPose(rig, rig.joints.thighL, pose.thighL);
  applyJointPose(rig, rig.joints.shinL, pose.shinL);
  applyJointPose(rig, rig.joints.thighR, pose.thighR);
  applyJointPose(rig, rig.joints.shinR, pose.shinR);
  applyJointPose(rig, rig.joints.cape, pose.cape);
  applyJointPose(rig, rig.joints.weapon, pose.weapon);
  for (let i = 0; i < 3; i++) {
    applyJointPose(rig, rig.joints.wingsL[i], pose.wingsL[i]);
    applyJointPose(rig, rig.joints.wingsR[i], pose.wingsR[i]);
  }
  if (rig.joints.innerCore && pose.innerCore) {
    applyJointPose(rig, rig.joints.innerCore, pose.innerCore);
  }
}

function addPart(
  rig: Actor3DRigInstance,
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  color: string | number,
  opts: {
    pos?: [number, number, number];
    rot?: [number, number, number];
    surface?: PixelSurfaceKind;
    emissive?: string | number;
    emissiveIntensity?: number;
    metalness?: number;
    roughness?: number;
    opacity?: number;
    transparent?: boolean;
    noOutline?: boolean;
    renderOrder?: number;
  } = {}
): THREE.Mesh {
  const m = buildCelMesh(
    geo,
    {
      color,
      surface: opts.surface,
      emissive: opts.emissive,
      emissiveIntensity: opts.emissiveIntensity,
      metalness: opts.metalness,
      roughness: opts.roughness,
      opacity: opts.opacity,
      transparent: opts.transparent,
      noOutline: opts.noOutline,
      renderOrder: opts.renderOrder,
    },
    rig.uniforms,
    rig.outlineMat,
    rig.meshes
  );
  if (opts.pos) m.position.set(...opts.pos);
  if (opts.rot) m.rotation.set(...opts.rot);
  parent.add(m);
  return m;
}

/** Builds articulated humanoid lower + upper skeleton proportions; returns dims for dressing armor/weapons. */
function rigStandardHumanoidSkeleton(
  rig: Actor3DRigInstance,
  dims: LimbsDims,
  colors: {
    thigh: string;
    shin: string;
    boot: string;
    arm: string;
    forearm: string;
    glove: string;
    chest: string;
    belt: string;
    limbSurface?: PixelSurfaceKind;
    chestSurface?: PixelSurfaceKind;
    bootSurface?: PixelSurfaceKind;
  }
): void {
  const s = dims.scale;
  const limbSurf = colors.limbSurface ?? 'cloth';
  const chestSurf = colors.chestSurface ?? limbSurf;
  const bootSurf = colors.bootSurface ?? 'leather';
  rig.hipHeight = dims.hipH;
  rig.joints.pelvis.position.set(0, dims.hipH, 0);
  rig.joints.chest.position.set(0, 0.4 * s, 0);
  rig.joints.head.position.set(0.2 * s, dims.torsoH + 0.4 * s, 0);

  // Legs
  for (const [thigh, shin, zSide] of [
    [rig.joints.thighL, rig.joints.shinL, -dims.hipSpread],
    [rig.joints.thighR, rig.joints.shinR, dims.hipSpread],
  ] as [THREE.Group, THREE.Group, number][]) {
    thigh.position.set(0, 0, zSide);
    shin.position.set(0, -dims.thighL, 0);
    addPart(rig, thigh, geoTaperedLimb(1.35 * s, 1.05 * s, dims.thighL), colors.thigh, { surface: limbSurf });
    addPart(rig, shin, geoTaperedLimb(1.05 * s, 0.85 * s, dims.shinL), colors.shin, { surface: limbSurf });
    addPart(rig, shin, geoBox(2.5 * s, 1.45 * s, 1.8 * s), colors.boot, {
      pos: [0.45 * s, -dims.shinL + 0.72 * s, 0],
      surface: bootSurf,
    });
  }

  // Torso + Belt
  addPart(rig, rig.joints.chest, geoHeroTorso(dims.torsoW, dims.topW, dims.torsoH, dims.botD, dims.topD), colors.chest, {
    surface: chestSurf,
  });
  addPart(rig, rig.joints.chest, geoBox(dims.botD * 1.08, 1.3 * s, dims.torsoW * 1.08), colors.belt, {
    pos: [0, 0.85 * s, 0],
    surface: 'leather',
  });

  // Arms & Forearms
  const shY = dims.torsoH * 0.84;
  const shZ = dims.topW * 0.5 + 0.9 * s;
  rig.joints.armL.position.set(0, shY, -shZ);
  rig.joints.armR.position.set(0, shY, shZ);
  rig.joints.forearmL.position.set(0, -dims.uArmL, 0);
  rig.joints.forearmR.position.set(0, -dims.uArmL, 0);
  rig.joints.weapon.position.set(0.2 * s, -dims.fArmL + 0.3 * s, 0);

  for (const [arm, fore] of [
    [rig.joints.armL, rig.joints.forearmL],
    [rig.joints.armR, rig.joints.forearmR],
  ]) {
    addPart(rig, arm, geoTaperedLimb(1.1 * s, 0.88 * s, dims.uArmL), colors.arm, { surface: limbSurf });
    addPart(rig, fore, geoTaperedLimb(0.88 * s, 0.72 * s, dims.fArmL), colors.forearm, { surface: limbSurf });
    addPart(rig, fore, geoSphere(0.95 * s, 7), colors.glove, { pos: [0.1 * s, -dims.fArmL, 0], surface: bootSurf });
  }

  rig.joints.cape.position.set(-dims.topD * 0.5, dims.torsoH * 0.92, 0);
}

// ===========================================================================
// ARCHETYPE BUILDERS (Heroes, Enemies, Bosses — Extensible for future classes)
// ===========================================================================

function buildCinderMage(): Actor3DRigInstance {
  const rig = makeRigShell('wand', 'humanoid_caster', 0.52);
  const d: LimbsDims = {
    scale: 1.22,
    hipH: 8.6,
    thighL: 4.3,
    shinL: 4.3,
    hipSpread: 2.0,
    torsoW: 5.8,
    topW: 7.0,
    torsoH: 8.0,
    botD: 4.4,
    topD: 5.0,
    uArmL: 3.6,
    fArmL: 3.4,
  };
  rigStandardHumanoidSkeleton(rig, d, {
    thigh: '#1f1930',
    shin: '#171224',
    boot: '#38221c',
    arm: '#27203b',
    forearm: '#3d305c',
    glove: '#c91e4a',
    chest: '#221b33',
    belt: '#8a3418',
    limbSurface: 'cloth',
    chestSurface: 'cloth',
  });
  const { chest, head, cape, forearmL, weapon } = rig.joints;
  // Robe skirt flair & golden ember belt buckle
  addPart(rig, rig.joints.pelvis, geoHeroTorso(6.4, 5.6, 4.0, 4.8, 4.2), '#191426', {
    pos: [0, -2.8, 0],
    surface: 'cloth',
  });
  addPart(rig, chest, geoBox(1.0, 1.8, 2.2), PALETTE.EMBER_BRIGHT, {
    pos: [2.4, 1.1, 0],
    emissive: PALETTE.EMBER,
    emissiveIntensity: 1.4,
  });
  // Ember-runed shoulder cuffs + Crimson-Scarlet Hood & Flowing Mantle (distinct from Marauder!)
  addPart(rig, rig.joints.armL, geoPauldron(1.8), '#8a1632', { pos: [0, 0.3, -0.35], surface: 'cloth' });
  addPart(rig, rig.joints.armR, geoPauldron(1.8), '#8a1632', { pos: [0, 0.3, 0.35], surface: 'cloth' });
  addPart(rig, forearmL, geoBox(2.2, 2.6, 0.9), '#5e2318', { pos: [0.9, -2.6, -0.4], surface: 'leather' });
  addPart(rig, forearmL, geoBox(1.2, 1.5, 0.5), PALETTE.EMBER_BRIGHT, {
    pos: [1.5, -2.6, -0.4],
    emissive: PALETTE.EMBER,
    emissiveIntensity: 1.6,
  });
  addPart(rig, cape, geoFlowingCape(3.8, 5.8, 11.4), '#c91e4a', { surface: 'cloth' });

  // Deep Crimson Pointed Sorcerer Hood + Shadow Face + 2 Blazing Golden Eyes
  addPart(rig, head, geoSculptedHead(2.7, 2.7, 2.7), PALETTE.BG_VOID, { surface: 'cloth' });
  addPart(rig, head, geoWizardHood(3.6, 7.2), '#b81d44', { pos: [0.1, 0.6, 0], surface: 'cloth' });
  addPart(rig, head, geoBox(0.6, 0.75, 0.8), PALETTE.EMBER_BRIGHT, {
    pos: [2.5, 2.2, -0.85],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.2,
    noOutline: true,
  });
  addPart(rig, head, geoBox(0.6, 0.75, 0.8), PALETTE.EMBER_BRIGHT, {
    pos: [2.5, 2.2, 0.85],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.2,
    noOutline: true,
  });

  // Ember Wand in Right Hand (tilted slightly forward)
  addPart(rig, weapon, geoSword(6.8, 0.75), PALETTE.WOOD, { pos: [0, 0, 0], rot: [0, 0, 0.25] });
  addPart(rig, weapon, geoSphere(1.25, 7), PALETTE.EMBER_BRIGHT, {
    pos: [7.0, 1.7, 0],
    emissive: PALETTE.EMBER,
    emissiveIntensity: 2.4,
  });
  recordBasePositions(rig);
  return rig;
}

function buildAshMarauder(): Actor3DRigInstance {
  const rig = makeRigShell('scattergun', 'humanoid_gunner', 0.52);
  const d: LimbsDims = {
    scale: 1.22,
    hipH: 9.0,
    thighL: 4.5,
    shinL: 4.5,
    hipSpread: 2.2,
    torsoW: 6.4,
    topW: 7.6,
    torsoH: 8.4,
    botD: 4.6,
    topD: 5.4,
    uArmL: 3.7,
    fArmL: 3.5,
  };
  rigStandardHumanoidSkeleton(rig, d, {
    thigh: '#262b38',
    shin: '#1e232e',
    boot: '#7a4224',
    arm: '#2f3a4f',
    forearm: '#9c562c',
    glove: '#3a2218',
    chest: '#283145',
    belt: '#8a4c26',
    limbSurface: 'leather',
    chestSurface: 'leather',
    bootSurface: 'leather',
  });
  const { chest, head, cape, weapon } = rig.joints;
  // Ash-Silver Duster Scarf/Coat Tail + Saddle-Leather Shoulder Mantle + Ember Brass Bandolier
  addPart(rig, cape, geoFlowingCape(3.8, 5.6, 10.6), '#9299ad', { surface: 'cloth' });
  addPart(rig, rig.joints.armL, geoPauldron(2.2), '#8c4e28', { pos: [0, 0.35, -0.4], surface: 'leather' });
  addPart(rig, rig.joints.armR, geoPauldron(2.3), '#9c562c', { pos: [0, 0.35, 0.45], surface: 'leather' });
  for (let i = 0; i < 4; i++) {
    addPart(rig, chest, geoBox(0.95, 1.05, 0.85), PALETTE.EMBER_BRIGHT, {
      pos: [2.6, 2.4 + i * 1.35, -1.8 + i * 1.2],
      emissive: PALETTE.EMBER,
      emissiveIntensity: 1.6,
      surface: 'plate',
    });
  }
  // Burnished Tan Scarf Collar + Weathered Leather Witchhunter Hat + Glowing Amber Visor Eyes
  addPart(rig, head, geoSculptedHead(2.7, 2.8, 2.7), '#2a2229', { surface: 'leather' });
  addPart(rig, head, geoTorus(2.6, 0.65), '#aeb5c7', { pos: [0, 0.45, 0], rot: [Math.PI / 2, 0, 0], surface: 'cloth' });
  addPart(rig, head, geoDisc(4.4, 0.6, 12), '#8f4d28', { pos: [0, 3.8, 0], surface: 'leather' }); // Round leather brim
  addPart(rig, head, geoWizardHood(2.5, 4.0), '#6b381b', { pos: [0, 4.0, 0], surface: 'leather' }); // Hat crown
  addPart(rig, head, geoBox(0.65, 0.75, 2.5), PALETTE.EMBER_BRIGHT, {
    pos: [2.6, 2.2, 0],
    emissive: PALETTE.EMBER,
    emissiveIntensity: 2.0,
    noOutline: true,
  });
  // Double-barrel Steel & Brass Ash Scattergun
  addPart(rig, weapon, geoBox(6.8, 1.6, 1.3), '#8a99b8', { pos: [2.8, 0.45, 0], surface: 'plate', metalness: 0.55 });
  addPart(rig, weapon, geoBox(2.8, 1.4, 1.05), '#8c4e28', { pos: [-0.9, -0.1, 0], rot: [0, 0, -0.25], surface: 'wood' });
  recordBasePositions(rig);
  return rig;
}

function buildSolarianKnight(): Actor3DRigInstance {
  const rig = makeRigShell('lance', 'humanoid_knight', 0.52);
  const d: LimbsDims = {
    scale: 1.24,
    hipH: 9.4,
    thighL: 4.7,
    shinL: 4.7,
    hipSpread: 2.2,
    torsoW: 6.6,
    topW: 8.2,
    torsoH: 8.6,
    botD: 4.8,
    topD: 5.8,
    uArmL: 3.7,
    fArmL: 3.6,
  };
  rigStandardHumanoidSkeleton(rig, d, {
    thigh: '#6d82a3',
    shin: '#b6cae8',
    boot: '#5a6e8f',
    arm: '#b6cae8',
    forearm: '#7b92b5',
    glove: PALETTE.GOLD,
    chest: '#cadbf2',
    belt: PALETTE.GOLD_DARK,
    limbSurface: 'plate',
    chestSurface: 'plate',
    bootSurface: 'plate',
  });
  const { chest, head, cape, armL, armR, forearmL, weapon } = rig.joints;
  // Gold sun emblem & ornate armor pauldrons + Vibrant Sapphire Blue Royal Cape
  addPart(rig, chest, geoBox(1.1, 2.6, 2.6), PALETTE.GOLD, {
    pos: [2.7, 5.0, 0],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 0.5,
    surface: 'plate',
  });
  addPart(rig, armL, geoPauldron(2.5), PALETTE.GOLD, { pos: [0, 0.45, -0.35], metalness: 0.5, surface: 'plate' });
  addPart(rig, armR, geoPauldron(2.5), PALETTE.GOLD, { pos: [0, 0.45, 0.35], metalness: 0.5, surface: 'plate' });
  addPart(rig, cape, geoFlowingCape(4.0, 6.0, 11.0), '#1f5eff', { surface: 'cloth' });

  // Greathelm + Sun Crest + Sapphire Plume + Glowing Cyan Visor Slit
  addPart(rig, head, geoSculptedHead(2.9, 3.1, 2.8), '#cadbf2', { metalness: 0.55, surface: 'plate' });
  addPart(rig, head, geoBox(0.65, 0.85, 3.2), PALETTE.CYAN, {
    pos: [2.7, 2.4, 0],
    emissive: PALETTE.CYAN,
    emissiveIntensity: 2.3,
    noOutline: true,
  });
  addPart(rig, head, geoHorn(1.1, 3.5, 0.9), '#1f5eff', { pos: [-0.45, 4.2, 0], surface: 'cloth' });
  addPart(rig, head, geoBox(1.4, 1.7, 0.7), PALETTE.GOLD, { pos: [1.7, 4.8, 0], surface: 'plate' });

  // Left Aegis Kite Shield & Right Pyre Lance
  addPart(rig, forearmL, geoHeroTorso(4.8, 6.0, 7.0, 1.0, 1.0), '#28457a', {
    pos: [1.7, -4.8, -0.9],
    rot: [0, 0.35, 0],
    surface: 'plate',
  });
  addPart(rig, forearmL, geoBox(1.2, 2.6, 2.6), PALETTE.GOLD, { pos: [2.1, -1.8, -1.0], rot: [0, 0.35, 0], surface: 'plate' });
  addPart(rig, weapon, geoSword(10.8, 1.0), PALETTE.GOLD, { pos: [-1.4, 0, 0], rot: [0, 0, 0.12], surface: 'plate' });
  addPart(rig, weapon, geoSword(4.4, 1.8), PALETTE.CYAN, {
    pos: [8.8, 1.0, 0],
    rot: [0, 0, 0.12],
    emissive: PALETTE.CYAN,
    emissiveIntensity: 1.8,
  });
  recordBasePositions(rig);
  return rig;
}

function buildSlime(mini = false): Actor3DRigInstance {
  const s = mini ? 0.66 : 1.0;
  const rig = makeRigShell(mini ? 'mini_slime' : 'slime', 'slime_gel', 0.42 * s, false);
  rig.hipHeight = 0;
  const core = new THREE.Group();
  rig.joints.innerCore = core;
  rig.joints.pelvis.add(core);
  core.position.set(0, 4.8 * s, 0);

  // Translucent Toxic-Emerald Slime Dome + Acid Lime Core + Floating Bone Skull
  const outerMat = addPart(rig, rig.joints.pelvis, geoSphere(7.2 * s, 10, 0.88, 1.06, 1.06), '#22c462', {
    pos: [0, 5.4 * s, 0],
    surface: 'slime',
    opacity: 0.62,
    transparent: true,
    roughness: 0.32,
    renderOrder: 2,
  });
  outerMat.castShadow = true;

  // Inner Glowing Volatile Lime Nucleus + Trapped Skull
  addPart(rig, core, geoSphere(2.9 * s, 8), '#b8ff4d', {
    emissive: '#8cff2e',
    emissiveIntensity: 1.75,
    noOutline: true,
    renderOrder: 1,
  });
  if (!mini) {
    addPart(rig, core, geoBox(2.2, 2.2, 2.0), '#fff5db', {
      pos: [1.5, 0.4, -1.3],
      rot: [0.3, 0.4, -0.3],
      surface: 'bone',
      renderOrder: 1,
    });
  }
  // Glowing eyes on front face
  addPart(rig, rig.joints.pelvis, geoBox(0.9 * s, 1.2 * s, 1.0 * s), PALETTE.EMBER_BRIGHT, {
    pos: [6.0 * s, 5.5 * s, -2.1 * s],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.0,
    noOutline: true,
    renderOrder: 3,
  });
  addPart(rig, rig.joints.pelvis, geoBox(0.9 * s, 1.2 * s, 1.0 * s), PALETTE.EMBER_BRIGHT, {
    pos: [6.0 * s, 5.5 * s, 2.1 * s],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.0,
    noOutline: true,
    renderOrder: 3,
  });
  recordBasePositions(rig);
  return rig;
}

function buildSkeleton(): Actor3DRigInstance {
  const rig = makeRigShell('skeleton', 'skeleton_melee', 0.42);
  const d: LimbsDims = {
    scale: 0.96,
    hipH: 7.8,
    thighL: 3.9,
    shinL: 3.9,
    hipSpread: 1.75,
    torsoW: 4.5,
    topW: 5.4,
    torsoH: 6.4,
    botD: 3.0,
    topD: 3.6,
    uArmL: 3.0,
    fArmL: 2.8,
  };
  rigStandardHumanoidSkeleton(rig, d, {
    thigh: '#d8cfb8',
    shin: '#faf0d7',
    boot: '#3c266e',
    arm: '#faf0d7',
    forearm: '#d8cfb8',
    glove: '#faf0d7',
    chest: '#221738',
    belt: '#552c9e',
    limbSurface: 'bone',
    chestSurface: 'bone',
    bootSurface: 'cloth',
  });
  const { chest, head, armL, armR, forearmL, weapon } = rig.joints;
  // Individual Ribcage Arches & Vivid Royal-Purple Pauldrons
  for (let r = 0; r < 3; r++) {
    addPart(rig, chest, geoBox(3.7, 0.85, 5.0), r === 2 ? '#faf0d7' : '#dfd4b8', {
      pos: [0.1, 2.5 + r * 1.45, 0],
      surface: 'bone',
    });
  }
  addPart(rig, armL, geoPauldron(1.8), '#5e2ca8', { pos: [0, 0.3, -0.2], surface: 'cloth' });
  addPart(rig, armR, geoPauldron(1.8), '#5e2ca8', { pos: [0, 0.3, 0.2], surface: 'cloth' });

  // Ivory Skull + Dark Iron Brow + Crimson Eye Sockets
  addPart(rig, head, geoSculptedHead(2.3, 2.4, 2.2), '#faf0d7', { surface: 'bone' });
  addPart(rig, head, geoBox(3.6, 0.9, 4.4), '#3a3f54', { pos: [0, 3.0, 0], surface: 'plate' });
  addPart(rig, head, geoBox(0.55, 0.7, 0.7), PALETTE.CRIMSON, {
    pos: [2.1, 1.9, -0.8],
    emissive: '#ff2b4a',
    emissiveIntensity: 2.4,
    noOutline: true,
  });
  addPart(rig, head, geoBox(0.55, 0.7, 0.7), PALETTE.CRIMSON, {
    pos: [2.1, 1.9, 0.8],
    emissive: '#ff2b4a',
    emissiveIntensity: 2.4,
    noOutline: true,
  });

  // Wooden Round Buckler & Notched Iron Shortblade
  addPart(rig, forearmL, geoDisc(3.5, 0.9, 10), '#9c5c30', { pos: [1.2, -2.0, -0.8], rot: [0, 0, Math.PI / 2], surface: 'wood' });
  addPart(rig, forearmL, geoSphere(1.2, 6), '#c2d0eb', { pos: [1.8, -2.0, -0.8], surface: 'plate' });
  addPart(rig, weapon, geoSword(7.0, 1.1), '#c2d0eb', { pos: [0, 0, 0], rot: [0, 0, 0.1], surface: 'plate' });
  recordBasePositions(rig);
  return rig;
}

function buildImp(): Actor3DRigInstance {
  const rig = makeRigShell('imp', 'flyer_wing', 0.4);
  const d: LimbsDims = {
    scale: 0.86,
    hipH: 6.4,
    thighL: 3.2,
    shinL: 3.2,
    hipSpread: 1.4,
    torsoW: 4.2,
    topW: 5.0,
    torsoH: 5.6,
    botD: 2.8,
    topD: 3.6,
    uArmL: 2.6,
    fArmL: 2.4,
  };
  rigStandardHumanoidSkeleton(rig, d, {
    thigh: '#a82218',
    shin: '#eb4428',
    boot: '#1e1629',
    arm: '#f24b29',
    forearm: '#b52818',
    glove: PALETTE.EMBER_BRIGHT,
    chest: '#f24b29',
    belt: '#1e1629',
    limbSurface: 'demon',
    chestSurface: 'demon',
  });
  const { chest, head, forearmL, forearmR, wingsL, wingsR } = rig.joints;
  // Ivory Curved Horns + Blazing Ember Eyes (horns read sharply against dark wings/floor)
  addPart(rig, head, geoSculptedHead(2.1, 2.0, 2.0), '#f24b29', { surface: 'demon' });
  addPart(rig, head, geoHorn(0.65, 3.6, 0.55), '#fff0cc', { pos: [0, 3.0, -1.2], rot: [-0.25, 0, 0], surface: 'bone' });
  addPart(rig, head, geoHorn(0.65, 3.6, 0.55), '#fff0cc', { pos: [0, 3.0, 1.2], rot: [0.25, 0, 0], surface: 'bone' });
  addPart(rig, head, geoBox(0.5, 0.65, 0.65), PALETTE.EMBER_BRIGHT, {
    pos: [1.9, 1.6, -0.7],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.4,
    noOutline: true,
  });
  addPart(rig, head, geoBox(0.5, 0.65, 0.65), PALETTE.EMBER_BRIGHT, {
    pos: [1.9, 1.6, 0.7],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.4,
    noOutline: true,
  });

  // Dark Bat Wings + Ember Demon Tail
  wingsL[0].position.set(-1.6, 4.4, -1.8);
  wingsR[0].position.set(-1.6, 4.4, 1.8);
  addPart(rig, wingsL[0], geoWingBlade(7.5, 4.2, 2.4, -1), '#28182b', { surface: 'demon' });
  addPart(rig, wingsR[0], geoWingBlade(7.5, 4.2, 2.4, 1), '#28182b', { surface: 'demon' });

  // Fiery Orb Hands & Demon Tail
  addPart(rig, chest, geoHorn(0.45, 5.2, 1.2), '#f24b29', { pos: [-2.0, 0.8, 0], rot: [0, 0, 1.9], surface: 'demon' });
  addPart(rig, forearmL, geoSphere(1.4, 7), PALETTE.EMBER_BRIGHT, { pos: [0.5, -2.5, 0], emissive: PALETTE.EMBER, emissiveIntensity: 2.2 });
  addPart(rig, forearmR, geoSphere(1.4, 7), PALETTE.EMBER_BRIGHT, { pos: [0.5, -2.5, 0], emissive: PALETTE.EMBER, emissiveIntensity: 2.2 });
  recordBasePositions(rig);
  return rig;
}

function buildBrute(): Actor3DRigInstance {
  const rig = makeRigShell('brute', 'brute_heavy', 0.56);
  const d: LimbsDims = {
    scale: 1.42,
    hipH: 10.2,
    thighL: 5.1,
    shinL: 5.1,
    hipSpread: 2.9,
    torsoW: 8.6,
    topW: 11.2,
    torsoH: 10.4,
    botD: 6.4,
    topD: 8.2,
    uArmL: 4.5,
    fArmL: 4.4,
  };
  rigStandardHumanoidSkeleton(rig, d, {
    thigh: '#3a465e',
    shin: '#566785',
    boot: '#232a3b',
    arm: '#4d5d7a',
    forearm: '#7a8dad',
    glove: '#2c3345',
    chest: '#42506b',
    belt: '#a65a2a',
    limbSurface: 'plate',
    chestSurface: 'plate',
    bootSurface: 'plate',
  });
  const { chest, head, armL, armR, weapon } = rig.joints;
  // Glowing Molten Furnace Core on Chest
  addPart(rig, chest, geoSphere(2.4, 7), PALETTE.EMBER_BRIGHT, {
    pos: [3.8, 5.8, 0],
    emissive: PALETTE.EMBER,
    emissiveIntensity: 2.2,
  });
  // Bronze Spiked Giant Iron Pauldrons
  for (const [arm, sz] of [
    [armL, -0.5],
    [armR, 0.5],
  ] as [THREE.Group, number][]) {
    addPart(rig, arm, geoPauldron(3.4), '#a65a2a', { pos: [0, 0.6, sz], metalness: 0.5, surface: 'plate' });
    addPart(rig, arm, geoHorn(0.7, 3.2, 0.2), '#faf0d7', { pos: [0, 3.0, sz * 2], rot: [sz * 0.6, 0, 0], surface: 'bone' });
  }
  // Horned Iron War-Helm + Glowing Red Eyes
  addPart(rig, head, geoSculptedHead(3.2, 3.2, 3.2), '#4e5f7d', { surface: 'plate' });
  addPart(rig, head, geoHorn(0.8, 4.2, 0.4), '#faf0d7', { pos: [0, 3.8, -2.1], rot: [-0.45, 0, 0], surface: 'bone' });
  addPart(rig, head, geoHorn(0.8, 4.2, 0.4), '#faf0d7', { pos: [0, 3.8, 2.1], rot: [0.45, 0, 0], surface: 'bone' });
  addPart(rig, head, geoBox(0.65, 0.85, 1.0), PALETTE.CRIMSON, {
    pos: [2.9, 2.5, -1.1],
    emissive: '#ff2b4a',
    emissiveIntensity: 2.4,
    noOutline: true,
  });
  addPart(rig, head, geoBox(0.65, 0.85, 1.0), PALETTE.CRIMSON, {
    pos: [2.9, 2.5, 1.1],
    emissive: '#ff2b4a',
    emissiveIntensity: 2.4,
    noOutline: true,
  });
  // Colossal Forge Hammer
  addPart(rig, weapon, geoSword(10.8, 1.1), '#6e3f24', { pos: [-1.5, 0, 0], surface: 'wood' });
  addPart(rig, weapon, geoBox(4.2, 6.2, 4.2), '#8da0bf', { pos: [8.8, 0, 0], metalness: 0.6, surface: 'plate' });
  addPart(rig, weapon, geoBox(4.4, 1.5, 4.4), PALETTE.EMBER, {
    pos: [8.8, 0, 0],
    emissive: PALETTE.EMBER,
    emissiveIntensity: 1.5,
  });
  recordBasePositions(rig);
  return rig;
}

function buildShade(): Actor3DRigInstance {
  const rig = makeRigShell('shade', 'flyer_wing', 0.42, false);
  rig.hipHeight = 6.5;
  rig.joints.pelvis.position.set(0, 6.5, 0);
  rig.joints.chest.position.set(0, 0.5, 0);
  rig.joints.head.position.set(0.3, 7.2, 0);
  rig.joints.armL.position.set(0, 5.8, -3.5);
  rig.joints.armR.position.set(0, 5.8, 3.5);
  rig.joints.forearmL.position.set(0, -2.8, 0);
  rig.joints.forearmR.position.set(0, -2.8, 0);
  rig.joints.cape.position.set(-1.6, 6.4, 0);

  // Shrouded Torso & Flowing Violet Mantle + Floating Ghost Skirt
  addPart(rig, rig.joints.pelvis, geoFlowingCape(5.0, 6.8, 7.0), PALETTE.BG_VOID, { pos: [-0.4, 0.6, 0] });
  addPart(rig, rig.joints.chest, geoHeroTorso(4.4, 5.6, 6.6, 3.4, 4.0), PALETTE.CLOAK);
  addPart(rig, rig.joints.chest, geoSphere(1.7, 7), PALETTE.CYAN, {
    pos: [2.0, 4.0, 0],
    emissive: PALETTE.CYAN,
    emissiveIntensity: 2.2,
  });
  addPart(rig, rig.joints.cape, geoFlowingCape(5.4, 8.8, 12.0), PALETTE.VIOLET_DARK);

  // Pointed Spectral Hood + Glowing Cyan Eyes + Clawed Arms
  addPart(rig, rig.joints.head, geoSculptedHead(2.3, 2.3, 2.3), PALETTE.BG_VOID);
  addPart(rig, rig.joints.head, geoWizardHood(3.0, 5.8), PALETTE.CLOAK, { pos: [0.1, 0.4, 0] });
  addPart(rig, rig.joints.head, geoBox(0.55, 0.7, 0.7), PALETTE.CYAN, {
    pos: [2.1, 1.9, -0.75],
    emissive: PALETTE.CYAN,
    emissiveIntensity: 2.5,
    noOutline: true,
  });
  addPart(rig, rig.joints.head, geoBox(0.55, 0.7, 0.7), PALETTE.CYAN, {
    pos: [2.1, 1.9, 0.75],
    emissive: PALETTE.CYAN,
    emissiveIntensity: 2.5,
    noOutline: true,
  });
  for (const [arm, fore] of [
    [rig.joints.armL, rig.joints.forearmL],
    [rig.joints.armR, rig.joints.forearmR],
  ]) {
    addPart(rig, arm, geoTaperedLimb(1.0, 0.75, 2.8), PALETTE.VIOLET_DARK);
    addPart(rig, fore, geoTaperedLimb(0.75, 0.45, 2.8), PALETTE.VIOLET);
    addPart(rig, fore, geoSword(2.8, 0.7), PALETTE.CYAN, {
      pos: [0.2, -2.6, 0],
      rot: [0, 0, -0.4],
      emissive: PALETTE.CYAN,
      emissiveIntensity: 2.0,
    });
  }
  recordBasePositions(rig);
  return rig;
}

function buildBossWarden(): Actor3DRigInstance {
  const rig = makeRigShell('bossWarden', 'boss_warden', 0.66);
  const d: LimbsDims = {
    scale: 1.75,
    hipH: 12.6,
    thighL: 6.3,
    shinL: 6.3,
    hipSpread: 3.4,
    torsoW: 9.8,
    topW: 12.4,
    torsoH: 12.6,
    botD: 7.0,
    topD: 8.8,
    uArmL: 5.6,
    fArmL: 5.4,
  };
  rigStandardHumanoidSkeleton(rig, d, {
    thigh: '#24293d',
    shin: '#3a435e',
    boot: PALETTE.GOLD,
    arm: '#2c334a',
    forearm: '#596787',
    glove: PALETTE.GOLD,
    chest: '#23283b',
    belt: PALETTE.GOLD,
    limbSurface: 'plate',
    chestSurface: 'plate',
    bootSurface: 'plate',
  });
  const { chest, head, cape, armL, armR, weapon } = rig.joints;
  addPart(rig, cape, geoFlowingCape(10.5, 16.5, 21.0), '#b81d44', { surface: 'cloth' });
  addPart(rig, chest, geoBox(1.2, 3.0, 3.0), '#faf0d7', { pos: [4.6, 1.8, 0], surface: 'bone' });
  addPart(rig, chest, geoBox(1.0, 2.6, 2.6), PALETTE.EMBER, {
    pos: [4.6, 8.2, 0],
    emissive: PALETTE.EMBER,
    emissiveIntensity: 1.8,
  });
  // Giant Bleached-Bone Skull Pauldrons + Steel Spikes
  for (const [arm, sz] of [
    [armL, -0.8],
    [armR, 0.8],
  ] as [THREE.Group, number][]) {
    addPart(rig, arm, geoPauldron(4.2), PALETTE.GOLD_DARK, { pos: [0, 0.6, sz], surface: 'plate' });
    addPart(rig, arm, geoSculptedHead(2.4, 2.3, 2.4), '#faf0d7', { pos: [0, 1.0, sz * 1.4], surface: 'bone' });
    addPart(rig, arm, geoHorn(0.8, 4.2, 0.2), '#dce6f7', { pos: [0, 3.8, sz * 1.6], rot: [sz * 0.4, 0, 0], surface: 'plate' });
  }
  // Bleached Skull Helm + Sun-Gold Royal Crown
  addPart(rig, head, geoSculptedHead(4.0, 4.2, 3.8), '#faf0d7', { surface: 'bone' });
  addPart(rig, head, geoBox(1.0, 1.1, 1.1), PALETTE.EMBER_BRIGHT, {
    pos: [3.6, 3.2, -1.3],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.5,
    noOutline: true,
  });
  addPart(rig, head, geoBox(1.0, 1.1, 1.1), PALETTE.EMBER_BRIGHT, {
    pos: [3.6, 3.2, 1.3],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.5,
    noOutline: true,
  });
  addPart(rig, head, geoBox(7.2, 1.8, 7.2), PALETTE.GOLD, { pos: [0, 6.2, 0] });
  for (const pz of [-2.4, 0, 2.4]) {
    addPart(rig, head, geoHorn(0.75, 3.0, 0), PALETTE.GOLD, { pos: [2.4, 7.4, pz] });
  }
  // Colossal Rune Greatsword
  addPart(rig, weapon, geoBox(2.2, 1.6, 5.2), PALETTE.GOLD, { pos: [1.0, 0, 0] });
  addPart(rig, weapon, geoSword(17.5, 2.6), '#cbd5e1', { pos: [1.5, 0, 0], metalness: 0.7 });
  addPart(rig, weapon, geoSword(13.0, 0.9), PALETTE.EMBER, {
    pos: [2.2, 0, 0],
    emissive: PALETTE.EMBER,
    emissiveIntensity: 1.8,
  });
  recordBasePositions(rig);
  return rig;
}

function buildBossShade(): Actor3DRigInstance {
  const rig = makeRigShell('bossShade', 'boss_shade', 0.64, false);
  rig.hipHeight = 11.5;
  rig.joints.pelvis.position.set(0, 11.5, 0);
  rig.joints.chest.position.set(0, 0.8, 0);
  rig.joints.head.position.set(0.5, 13.0, 0);
  rig.joints.armL.position.set(0, 10.6, -6.8);
  rig.joints.armR.position.set(0, 10.6, 6.8);
  rig.joints.forearmL.position.set(0, -5.0, 0);
  rig.joints.forearmR.position.set(0, -5.0, 0);
  rig.joints.cape.position.set(-2.5, 11.8, 0);

  // Towering Spectral Torso + Glowing Cyan Heart Core + Tattered Veil
  addPart(rig, rig.joints.pelvis, geoFlowingCape(9.2, 13.5, 12.8), PALETTE.BG_VOID, { pos: [-0.8, 1.0, 0] });
  addPart(rig, rig.joints.chest, geoHeroTorso(8.2, 10.8, 12.4, 5.8, 7.2), PALETTE.CLOAK);
  addPart(rig, rig.joints.chest, geoSphere(3.2, 8), PALETTE.CYAN, {
    pos: [3.6, 7.2, 0],
    emissive: PALETTE.CYAN,
    emissiveIntensity: 2.5,
  });
  addPart(rig, rig.joints.cape, geoFlowingCape(10.0, 16.5, 22.0), PALETTE.VIOLET_DARK);

  // Hood + Floating Horned Spectral Crown
  addPart(rig, rig.joints.head, geoSculptedHead(3.8, 3.8, 3.8), PALETTE.BG_VOID);
  addPart(rig, rig.joints.head, geoWizardHood(5.0, 9.6), PALETTE.CLOAK, { pos: [0.2, 0.6, 0] });
  addPart(rig, rig.joints.head, geoBox(0.9, 1.1, 1.1), PALETTE.CYAN, {
    pos: [3.5, 3.2, -1.2],
    emissive: PALETTE.CYAN,
    emissiveIntensity: 2.5,
    noOutline: true,
  });
  addPart(rig, rig.joints.head, geoBox(0.9, 1.1, 1.1), PALETTE.CYAN, {
    pos: [3.5, 3.2, 1.2],
    emissive: PALETTE.CYAN,
    emissiveIntensity: 2.5,
    noOutline: true,
  });
  addPart(rig, rig.joints.head, geoTorus(4.4, 0.7), PALETTE.VIOLET, {
    pos: [0, 8.2, 0],
    rot: [Math.PI / 2, 0, 0],
    emissive: PALETTE.VIOLET,
    emissiveIntensity: 1.4,
  });

  // Twin Glowing Spectral Scythes
  for (const [arm, fore] of [
    [rig.joints.armL, rig.joints.forearmL],
    [rig.joints.armR, rig.joints.forearmR],
  ]) {
    addPart(rig, arm, geoPauldron(3.2), PALETTE.VIOLET);
    addPart(rig, arm, geoTaperedLimb(1.8, 1.4, 5.0), PALETTE.CLOAK);
    addPart(rig, fore, geoTaperedLimb(1.4, 1.0, 4.8), PALETTE.VIOLET_DARK);
    addPart(rig, fore, geoSword(11.0, 1.0), PALETTE.IRON_DARK, { pos: [-1.0, -4.5, 0], rot: [0, 0, -0.3] });
    addPart(rig, fore, geoSword(8.0, 2.2), PALETTE.CYAN, {
      pos: [7.5, -2.5, 0],
      rot: [0, 0, -1.45],
      emissive: PALETTE.CYAN,
      emissiveIntensity: 2.2,
    });
  }
  recordBasePositions(rig);
  return rig;
}

function buildBossSeraph(): Actor3DRigInstance {
  const rig = makeRigShell('bossSeraph', 'boss_seraph', 0.66);
  const d: LimbsDims = {
    scale: 1.72,
    hipH: 13.0,
    thighL: 6.5,
    shinL: 6.5,
    hipSpread: 3.1,
    torsoW: 8.6,
    topW: 11.4,
    torsoH: 12.2,
    botD: 6.0,
    topD: 7.8,
    uArmL: 5.5,
    fArmL: 5.2,
  };
  rigStandardHumanoidSkeleton(rig, d, {
    thigh: '#d9c8a9',
    shin: '#fff2d6',
    boot: '#f5c242',
    arm: '#f5c242',
    forearm: '#fff2d6',
    glove: PALETTE.EMBER_BRIGHT,
    chest: '#fff0cc',
    belt: '#c91b48',
    limbSurface: 'plate',
    chestSurface: 'plate',
    bootSurface: 'plate',
  });
  const { chest, head, armL, armR, weapon, wingsL, wingsR } = rig.joints;

  // Crimson Royal Tabard & Radiant Molten Chest Core
  addPart(rig, rig.joints.pelvis, geoHeroTorso(6.5, 5.5, 7.0, 3.6, 3.6), '#c91b48', {
    pos: [0, -5.0, 0],
    surface: 'cloth',
  });
  addPart(rig, chest, geoSphere(3.2, 8), PALETTE.EMBER_BRIGHT, {
    pos: [3.9, 7.6, 0],
    emissive: PALETTE.EMBER,
    emissiveIntensity: 2.5,
  });
  addPart(rig, armL, geoPauldron(3.8), PALETTE.GOLD, { pos: [0, 0.7, -0.5], metalness: 0.65, surface: 'plate' });
  addPart(rig, armR, geoPauldron(3.8), PALETTE.GOLD, { pos: [0, 0.7, 0.5], metalness: 0.65, surface: 'plate' });

  // Six Tri-Tone Blazing Articulated Feathered Wings (Top White-Gold, Mid Amber, Lower Royal Ruby)
  const wingSpecs: Array<{ y: number; span: number; chord: number; col: string }> = [
    { y: 10.6, span: 15.5, chord: 4.8, col: '#fff2cc' },
    { y: 7.8, span: 17.5, chord: 5.2, col: '#ff9626' },
    { y: 4.8, span: 13.5, chord: 4.4, col: '#d91e4f' },
  ];
  wingSpecs.forEach((ws, idx) => {
    wingsL[idx].position.set(-3.2, ws.y, -4.5);
    wingsR[idx].position.set(-3.2, ws.y, 4.5);
    addPart(rig, wingsL[idx], geoWingBlade(ws.span, ws.chord, 4.2, -1), ws.col, {
      emissive: ws.col,
      emissiveIntensity: 0.75,
      surface: 'cloth',
    });
    addPart(rig, wingsR[idx], geoWingBlade(ws.span, ws.chord, 4.2, 1), ws.col, {
      emissive: ws.col,
      emissiveIntensity: 0.75,
      surface: 'cloth',
    });
  });

  // Angelic White-Gold Visored Helm + Blazing Solar Halo behind crown
  addPart(rig, head, geoSculptedHead(3.4, 3.7, 3.4), '#fff0cc', { metalness: 0.6, surface: 'plate' });
  addPart(rig, head, geoBox(0.9, 1.0, 1.0), PALETTE.WHITE, {
    pos: [3.2, 3.0, -1.1],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.8,
    noOutline: true,
  });
  addPart(rig, head, geoBox(0.9, 1.0, 1.0), PALETTE.WHITE, {
    pos: [3.2, 3.0, 1.1],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.8,
    noOutline: true,
  });
  addPart(rig, head, geoTorus(6.2, 0.75), PALETTE.EMBER_BRIGHT, {
    pos: [-2.0, 5.2, 0],
    rot: [0, Math.PI / 2, 0],
    emissive: PALETTE.EMBER,
    emissiveIntensity: 2.4,
  });

  // Blazing Solar Spear
  addPart(rig, weapon, geoSword(16.0, 1.2), PALETTE.WOOD, { pos: [-3.0, 0, 0] });
  addPart(rig, weapon, geoSword(7.5, 2.8), PALETTE.EMBER_BRIGHT, {
    pos: [12.0, 0, 0],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.4,
  });
  recordBasePositions(rig);
  return rig;
}

function buildBlacksmith(): Actor3DRigInstance {
  const rig = makeRigShell('blacksmith', 'humanoid_knight', 0.54);
  const d: LimbsDims = {
    scale: 1.26,
    hipH: 9.2,
    thighL: 4.6,
    shinL: 4.6,
    hipSpread: 2.3,
    torsoW: 6.8,
    topW: 8.6,
    torsoH: 8.6,
    botD: 4.8,
    topD: 6.0,
    uArmL: 3.8,
    fArmL: 3.6,
  };
  rigStandardHumanoidSkeleton(rig, d, {
    thigh: '#26242e',
    shin: '#1e1c24',
    boot: '#3b2418',
    arm: '#4b5063',
    forearm: '#7a4425',
    glove: '#362118',
    chest: '#363a4a',
    belt: '#8f4f28',
    limbSurface: 'leather',
    chestSurface: 'plate',
    bootSurface: 'leather',
  });
  const { chest, head, armL, armR, weapon } = rig.joints;

  // Heavy Leather Smith Apron & Glowing Forge Medallion
  addPart(rig, rig.joints.pelvis, geoHeroTorso(7.2, 6.2, 5.2, 5.0, 4.4), '#6b381b', {
    pos: [0, -2.5, 0],
    surface: 'leather',
  });
  addPart(rig, chest, geoBox(1.1, 2.2, 2.4), PALETTE.EMBER, {
    pos: [2.7, 4.5, 0],
    emissive: PALETTE.EMBER,
    emissiveIntensity: 1.1,
    surface: 'plate',
  });
  addPart(rig, armL, geoPauldron(2.4), '#565e73', { pos: [0, 0.4, -0.4], metalness: 0.5, surface: 'plate' });
  addPart(rig, armR, geoPauldron(2.4), '#565e73', { pos: [0, 0.4, 0.4], metalness: 0.5, surface: 'plate' });

  // Forged Iron Brow-Helm + Soot Visor + Glowing Amber Eyes
  addPart(rig, head, geoSculptedHead(2.9, 3.0, 2.9), '#4c5268', { metalness: 0.5, surface: 'plate' });
  addPart(rig, head, geoBox(3.4, 1.0, 3.3), '#69728f', { pos: [0.3, 3.4, 0], metalness: 0.55, surface: 'plate' });
  addPart(rig, head, geoBox(0.65, 0.75, 0.85), PALETTE.EMBER_BRIGHT, {
    pos: [2.7, 2.2, -0.9],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.0,
    noOutline: true,
  });
  addPart(rig, head, geoBox(0.65, 0.75, 0.85), PALETTE.EMBER_BRIGHT, {
    pos: [2.7, 2.2, 0.9],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.0,
    noOutline: true,
  });

  // Heavy Forged Smithing Hammer with Hot Ember Face
  addPart(rig, weapon, geoSword(8.0, 0.85), PALETTE.WOOD, { pos: [-0.8, 0, 0], rot: [0, 0, 0.18], surface: 'wood' });
  addPart(rig, weapon, geoBox(2.8, 4.4, 2.8), '#6c7694', { pos: [7.4, 1.2, 0], rot: [0, 0, 0.18], metalness: 0.65, surface: 'plate' });
  addPart(rig, weapon, geoBox(3.0, 1.2, 2.2), PALETTE.EMBER_BRIGHT, {
    pos: [7.4, 1.2, 0],
    rot: [0, 0, 0.18],
    emissive: PALETTE.EMBER,
    emissiveIntensity: 2.0,
    noOutline: true,
  });

  recordBasePositions(rig);
  return rig;
}

function buildMerchant(): Actor3DRigInstance {
  const rig = makeRigShell('merchant', 'humanoid_caster', 0.52);
  const d: LimbsDims = {
    scale: 1.22,
    hipH: 8.6,
    thighL: 4.3,
    shinL: 4.3,
    hipSpread: 2.0,
    torsoW: 5.8,
    topW: 7.2,
    torsoH: 8.2,
    botD: 4.4,
    topD: 5.0,
    uArmL: 3.6,
    fArmL: 3.4,
  };
  rigStandardHumanoidSkeleton(rig, d, {
    thigh: '#24183b',
    shin: '#191029',
    boot: '#3b2818',
    arm: '#3a225c',
    forearm: '#5b368a',
    glove: PALETTE.GOLD_DARK,
    chest: '#2e1c4a',
    belt: PALETTE.GOLD,
    limbSurface: 'cloth',
    chestSurface: 'cloth',
  });
  const { chest, head, cape, weapon } = rig.joints;

  // Royal Violet Robe Skirt, Gold Trim & Flowing Cloak
  addPart(rig, rig.joints.pelvis, geoHeroTorso(6.5, 5.6, 4.4, 4.8, 4.2), '#24183b', {
    pos: [0, -2.8, 0],
    surface: 'cloth',
  });
  addPart(rig, chest, geoBox(1.1, 2.0, 2.2), PALETTE.GOLD, {
    pos: [2.4, 1.2, 0],
    metalness: 0.5,
    surface: 'plate',
  });
  addPart(rig, rig.joints.armL, geoPauldron(1.9), '#5b368a', { pos: [0, 0.35, -0.35], surface: 'cloth' });
  addPart(rig, rig.joints.armR, geoPauldron(1.9), '#5b368a', { pos: [0, 0.35, 0.35], surface: 'cloth' });
  addPart(rig, cape, geoFlowingCape(3.8, 5.8, 11.4), '#5b368a', { surface: 'cloth' });

  // Pointed Hood + Shadow Face + Glowing Golden Eyes
  addPart(rig, head, geoSculptedHead(2.7, 2.7, 2.7), PALETTE.BG_VOID, { surface: 'cloth' });
  addPart(rig, head, geoWizardHood(3.6, 7.2), '#492975', { pos: [0.1, 0.6, 0], surface: 'cloth' });
  addPart(rig, head, geoBox(0.6, 0.75, 0.8), PALETTE.GOLD, {
    pos: [2.5, 2.2, -0.85],
    emissive: PALETTE.GOLD,
    emissiveIntensity: 2.2,
    noOutline: true,
  });
  addPart(rig, head, geoBox(0.6, 0.75, 0.8), PALETTE.GOLD, {
    pos: [2.5, 2.2, 0.85],
    emissive: PALETTE.GOLD,
    emissiveIntensity: 2.2,
    noOutline: true,
  });

  // Gilded Lantern Staff
  addPart(rig, weapon, geoSword(7.8, 0.75), PALETTE.GOLD, { pos: [0, 0, 0], rot: [0, 0, 0.22], surface: 'plate' });
  addPart(rig, weapon, geoBox(2.2, 2.8, 2.2), PALETTE.EMBER_BRIGHT, {
    pos: [7.6, 1.5, 0],
    emissive: PALETTE.EMBER,
    emissiveIntensity: 2.4,
  });

  recordBasePositions(rig);
  return rig;
}

function buildBat(): Actor3DRigInstance {
  const rig = makeRigShell('bat', 'flyer_wing', 0.35, false);
  rig.hipHeight = 0;
  const { chest, head, wingsL, wingsR } = rig.joints;
  // Small pale-violet body (anything darker vanishes on the crypt floor), head low between the wings.
  addPart(rig, chest, geoSphere(2.6, 8, 0.8, 1.15, 0.95), '#e2d8ff', { pos: [0, 4.6, 0], surface: 'demon' });
  addPart(rig, head, geoSphere(1.7, 8, 0.85, 1, 1), '#efe8ff', { pos: [0.4, 5.6, 0], surface: 'demon' });
  addPart(rig, head, geoHorn(0.35, 1.6, 0.3), '#d8cfb8', { pos: [0, 1.4, -0.9], rot: [-0.3, 0, 0], surface: 'bone' });
  addPart(rig, head, geoHorn(0.35, 1.6, 0.3), '#d8cfb8', { pos: [0, 1.4, 0.9], rot: [0.3, 0, 0], surface: 'bone' });
  addPart(rig, head, geoBox(0.45, 0.5, 0.5), '#ff4d6d', {
    pos: [1.5, 0.2, -0.7],
    emissive: '#ff4d6d',
    emissiveIntensity: 3.2,
    noOutline: true,
  });
  addPart(rig, head, geoBox(0.45, 0.5, 0.5), '#ff4d6d', {
    pos: [1.5, 0.2, 0.7],
    emissive: '#ff4d6d',
    emissiveIntensity: 3.2,
    noOutline: true,
  });
  addPart(rig, chest, geoHorn(0.3, 2.6, 0.5), '#e2d8ff', { pos: [-2.6, 4.2, 0], rot: [0, 0, 1.75], surface: 'demon' });
  wingsL[0].position.set(-0.6, 5.2, -1.4);
  wingsR[0].position.set(-0.6, 5.2, 1.4);
  addPart(rig, wingsL[0], geoWingBlade(6.4, 3.0, 1.8, -1), '#bda9f5', { surface: 'demon' });
  addPart(rig, wingsR[0], geoWingBlade(6.4, 3.0, 1.8, 1), '#bda9f5', { surface: 'demon' });
  recordBasePositions(rig);
  return rig;
}

function buildBloater(): Actor3DRigInstance {
  const rig = makeRigShell('bloater', 'slime_gel', 0.5, false);
  rig.hipHeight = 0;
  const core = new THREE.Group();
  rig.joints.innerCore = core;
  rig.joints.pelvis.add(core);
  core.position.set(0, 5.2, 0);
  // Fat sickly yellow-green dome (nothing like an elite slime), lopsided, with pus boils.
  const outerMat = addPart(rig, rig.joints.pelvis, geoSphere(9.5, 10, 0.95, 1.12, 0.92), '#b5c93a', {
    pos: [0, 6.2, 0],
    rot: [0, 0, 0.14],
    surface: 'slime',
    opacity: 0.88,
    transparent: true,
    roughness: 0.4,
    renderOrder: 2,
  });
  outerMat.castShadow = true;
  addPart(rig, rig.joints.pelvis, geoSphere(6.4, 9, 0.8, 1, 1), '#d8e86a', {
    pos: [1.8, 3.4, 0],
    surface: 'slime',
    opacity: 0.9,
    transparent: true,
    renderOrder: 1,
  });
  // Pus boils under the dome skin.
  for (const [bx, by, bz, br] of [
    [4.5, 10.5, -3.5, 2.2],
    [-3.5, 11.5, 2.5, 1.8],
    [1.5, 13.5, -1.5, 1.5],
    [-5.5, 8.5, -4.5, 1.6],
    [6.5, 7.5, 4.0, 1.4],
  ] as const) {
    addPart(rig, rig.joints.pelvis, geoSphere(br, 7), '#eef7a8', {
      pos: [bx, by, bz],
      emissive: '#c9d94a',
      emissiveIntensity: 0.7,
      noOutline: true,
      renderOrder: 3,
    });
  }
  // Stubby legs under the sag.
  for (const [lx, lz] of [
    [4.5, -4.5],
    [4.5, 4.5],
    [-4.5, -4.5],
    [-4.5, 4.5],
  ] as const) {
    addPart(rig, rig.joints.pelvis, geoBox(1.8, 2.6, 1.8), '#5d8a2a', { pos: [lx, 1.2, lz], surface: 'slime' });
  }
  addPart(rig, core, geoSphere(3.4, 8), '#e8f77a', {
    emissive: '#b8d93a',
    emissiveIntensity: 1.2,
    noOutline: true,
    renderOrder: 1,
  });
  addPart(rig, rig.joints.pelvis, geoBox(1.1, 1.4, 1.2), '#3a2a12', {
    pos: [8.2, 5.2, -2.6],
    noOutline: true,
    renderOrder: 3,
  });
  addPart(rig, rig.joints.pelvis, geoBox(1.1, 1.4, 1.2), '#3a2a12', {
    pos: [8.2, 5.2, 2.6],
    noOutline: true,
    renderOrder: 3,
  });
  recordBasePositions(rig);
  return rig;
}

function buildArcher(): Actor3DRigInstance {
  const rig = makeRigShell('archer', 'skeleton_melee', 0.4);
  const d: LimbsDims = {
    scale: 1.02,
    hipH: 8.6,
    thighL: 4.3,
    shinL: 4.3,
    hipSpread: 1.5,
    torsoW: 3.6,
    topW: 4.4,
    torsoH: 7.2,
    botD: 2.4,
    topD: 3.0,
    uArmL: 3.1,
    fArmL: 3.0,
  };
  rigStandardHumanoidSkeleton(rig, d, {
    thigh: '#cfc4a8',
    shin: '#e8dfc4',
    boot: '#241a30',
    arm: '#e8dfc4',
    forearm: '#cfc4a8',
    glove: '#e8dfc4',
    chest: '#2e2138',
    belt: '#4a3620',
    limbSurface: 'bone',
    chestSurface: 'cloth',
    bootSurface: 'cloth',
  });
  const { chest, head, weapon } = rig.joints;
  // Dark hood over a skull, cyan eyes — reads nothing like the melee skeleton at a glance.
  addPart(rig, head, geoSculptedHead(2.1, 2.2, 2.0), '#e8dfc4', { surface: 'bone' });
  addPart(rig, head, geoWizardHood(2.9, 3.4), '#33264a', { pos: [-0.4, 1.6, 0], rot: [0, 0, -0.18], surface: 'cloth' });
  addPart(rig, head, geoBox(0.5, 0.6, 0.6), PALETTE.CYAN, {
    pos: [1.9, 1.8, -0.8],
    emissive: PALETTE.CYAN,
    emissiveIntensity: 2.2,
    noOutline: true,
  });
  addPart(rig, head, geoBox(0.5, 0.6, 0.6), PALETTE.CYAN, {
    pos: [1.9, 1.8, 0.8],
    emissive: PALETTE.CYAN,
    emissiveIntensity: 2.2,
    noOutline: true,
  });
  // Ribcage slats and a quiver on the back.
  for (let r = 0; r < 3; r++) {
    addPart(rig, chest, geoBox(3.0, 0.7, 4.2), r === 2 ? '#e8dfc4' : '#cfc4a8', {
      pos: [0.1, 2.4 + r * 1.4, 0],
      surface: 'bone',
    });
  }
  addPart(rig, chest, geoBox(1.4, 4.4, 1.4), '#5e4630', { pos: [-2.6, 1.8, -1.6], rot: [0, 0, 0.35], surface: 'leather' });
  // The bow: a torus arc in the weapon hand, string drawn as a thin bar.
  addPart(rig, weapon, geoTorus(3.4, 0.32, 6, 14), '#6e3f24', { pos: [2.2, 0, 0], rot: [0, Math.PI / 2, 0], surface: 'wood' });
  addPart(rig, weapon, geoBox(0.18, 5.6, 0.18), '#e8dfc4', { pos: [1.2, 0, 0], noOutline: true });
  recordBasePositions(rig);
  return rig;
}

function buildLeech(): Actor3DRigInstance {
  const rig = makeRigShell('leech', 'slime_gel', 0.45, false);
  rig.hipHeight = 0;
  const core = new THREE.Group();
  rig.joints.innerCore = core;
  rig.joints.pelvis.add(core);
  core.position.set(2.5, 2.6, 0);
  // Low segmented body: fat red-orange front tapering back, glowing ember core.
  addPart(rig, rig.joints.pelvis, geoSphere(5.2, 9, 0.55, 1.15, 1), '#c93a1e', {
    pos: [2.5, 2.6, 0],
    surface: 'demon',
    roughness: 0.5,
  });
  addPart(rig, rig.joints.pelvis, geoSphere(4.1, 8, 0.5, 1.1, 0.95), '#e8542a', {
    pos: [-1.2, 2.2, 0],
    surface: 'demon',
  });
  addPart(rig, rig.joints.pelvis, geoSphere(2.8, 8, 0.45, 1.1, 0.9), '#f24b29', {
    pos: [-4.4, 1.9, 0],
    surface: 'demon',
  });
  addPart(rig, core, geoSphere(2.0, 8), PALETTE.EMBER_BRIGHT, {
    emissive: PALETTE.EMBER,
    emissiveIntensity: 2.0,
    noOutline: true,
    renderOrder: 1,
  });
  addPart(rig, rig.joints.pelvis, geoBox(1.6, 0.7, 2.2), '#2a0e08', {
    pos: [7.4, 2.0, 0],
    noOutline: true,
    renderOrder: 3,
  });
  addPart(rig, rig.joints.pelvis, geoBox(0.6, 0.7, 0.6), PALETTE.EMBER_BRIGHT, {
    pos: [5.6, 4.4, -1.8],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.2,
    noOutline: true,
    renderOrder: 3,
  });
  addPart(rig, rig.joints.pelvis, geoBox(0.6, 0.7, 0.6), PALETTE.EMBER_BRIGHT, {
    pos: [5.6, 4.4, 1.8],
    emissive: PALETTE.EMBER_BRIGHT,
    emissiveIntensity: 2.2,
    noOutline: true,
    renderOrder: 3,
  });
  recordBasePositions(rig);
  return rig;
}

const BUILDERS: Record<string, () => Actor3DRigInstance> = {
  wand: buildCinderMage,
  scattergun: buildAshMarauder,
  lance: buildSolarianKnight,
  blacksmith: buildBlacksmith,
  merchant: buildMerchant,
  slime: () => buildSlime(false),
  mini_slime: () => buildSlime(true),
  skeleton: buildSkeleton,
  imp: buildImp,
  brute: buildBrute,
  shade: buildShade,
  bat: buildBat,
  bloater: buildBloater,
  archer: buildArcher,
  leech: buildLeech,
  bossWarden: buildBossWarden,
  bossShade: buildBossShade,
  bossSeraph: buildBossSeraph,
};

export function createActor3DRig(actorId: string): Actor3DRigInstance | null {
  const fn = BUILDERS[actorId];
  return fn ? fn() : null;
}

export function hasActor3DBuilder(actorId: string): boolean {
  return actorId in BUILDERS;
}

export function disposeActor3DRig(rig: Actor3DRigInstance): void {
  rig.outlineMat.dispose();
  for (const bundle of rig.meshes) {
    bundle.mat.dispose();
  }
}
