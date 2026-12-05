import * as THREE from 'three';
import {
  createArcaneSigilMaterial,
  createEnergyBeamMaterial,
  createGroundScorchMaterial,
  createLightningBoltMaterial,
  createProjectileStreakMaterial,
  createShockwaveRingMaterial,
  createSlashArcMaterial,
  createSlashVortexMaterial,
} from './vfxShaders';

function makePool<T extends THREE.ShaderMaterial>(
  parent: THREE.Group,
  geo: THREE.PlaneGeometry,
  factory: () => T,
  initialCount: number
) {
  const items: Array<{ mesh: THREE.Mesh; mat: T }> = [];
  const createOne = () => {
    const mat = factory();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    parent.add(mesh);
    const entry = { mesh, mat };
    items.push(entry);
    return entry;
  };
  for (let i = 0; i < initialCount; i++) createOne();

  let cursor = 0;
  return {
    beginFrame() {
      cursor = 0;
    },
    acquire() {
      const entry = items[cursor] ?? createOne();
      cursor++;
      entry.mesh.visible = true;
      return entry;
    },
    endFrame() {
      for (let i = cursor; i < items.length; i++) {
        items[i].mesh.visible = false;
      }
    },
    dispose() {
      for (const item of items) item.mat.dispose();
    },
  };
}

export class ShaderVfxPool {
  private readonly unitGeo = new THREE.PlaneGeometry(1, 1);
  private readonly vortices: ReturnType<typeof makePool>;
  private readonly sigils: ReturnType<typeof makePool>;
  private readonly beams: ReturnType<typeof makePool>;
  private readonly bolts: ReturnType<typeof makePool>;
  private readonly streaks: ReturnType<typeof makePool>;
  private readonly slashArcs: ReturnType<typeof makePool>;
  private readonly shockwaves: ReturnType<typeof makePool>;
  private readonly scorches: ReturnType<typeof makePool>;

  constructor(parent: THREE.Group) {
    this.vortices = makePool(parent, this.unitGeo, createSlashVortexMaterial, 10);
    this.sigils = makePool(parent, this.unitGeo, createArcaneSigilMaterial, 12);
    this.beams = makePool(parent, this.unitGeo, createEnergyBeamMaterial, 16);
    this.bolts = makePool(parent, this.unitGeo, createLightningBoltMaterial, 16);
    this.streaks = makePool(parent, this.unitGeo, createProjectileStreakMaterial, 72);
    this.slashArcs = makePool(parent, this.unitGeo, createSlashArcMaterial, 16);
    this.shockwaves = makePool(parent, this.unitGeo, createShockwaveRingMaterial, 16);
    this.scorches = makePool(parent, this.unitGeo, createGroundScorchMaterial, 16);
  }

  public beginFrame(): void {
    this.vortices.beginFrame();
    this.sigils.beginFrame();
    this.beams.beginFrame();
    this.bolts.beginFrame();
    this.streaks.beginFrame();
    this.slashArcs.beginFrame();
    this.shockwaves.beginFrame();
    this.scorches.beginFrame();
  }

  public spawnVortex(
    x: number,
    y: number,
    z: number,
    radius: number,
    progress: number,
    outerColor: string | number,
    coreColor: string | number,
    alpha: number,
    time: number
  ): void {
    const size = Math.max(10, radius * 2.15);
    // Flat floor vortex disc
    const flat = this.vortices.acquire();
    flat.mesh.position.set(x, y, z);
    flat.mesh.rotation.set(-Math.PI / 2, 0, time * 2.4);
    flat.mesh.scale.set(size, size, 1);
    flat.mat.uniforms.uTime.value = time;
    flat.mat.uniforms.uProgress.value = progress;
    flat.mat.uniforms.uAlpha.value = alpha;
    flat.mat.uniforms.uColorOuter.value.set(outerColor);
    flat.mat.uniforms.uColorCore.value.set(coreColor);

    // Second tilted crescent halo for dramatic 2.5D Guildrun slash volume
    const tilted = this.vortices.acquire();
    tilted.mesh.position.set(x, y + 6, z);
    tilted.mesh.rotation.set(-Math.PI / 2 + 0.34, 0, -time * 3.1);
    tilted.mesh.scale.set(size * 0.9, size * 0.9, 1);
    tilted.mat.uniforms.uTime.value = time + 1.7;
    tilted.mat.uniforms.uProgress.value = progress;
    tilted.mat.uniforms.uAlpha.value = alpha * 0.8;
    tilted.mat.uniforms.uColorOuter.value.set(outerColor);
    tilted.mat.uniforms.uColorCore.value.set(coreColor);
  }

  public spawnSigil(
    x: number,
    z: number,
    radius: number,
    color: string | number,
    alpha: number,
    time: number
  ): void {
    const { mesh, mat } = this.sigils.acquire();
    mesh.position.set(x, 0.35, z);
    mesh.rotation.set(-Math.PI / 2, 0, 0);
    mesh.scale.set(radius * 2, radius * 2, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uColor.value.set(color);
  }

  public spawnVerticalSpire(
    x: number,
    z: number,
    height: number,
    width: number,
    outerColor: string | number,
    coreColor: string | number,
    alpha: number,
    time: number
  ): void {
    const { mesh, mat } = this.beams.acquire();
    mesh.position.set(x, height * 0.5, z);
    // Horizontal noise scrolls up (+X UV becomes +Y vertical by rotating Z +PI/2)
    mesh.rotation.set(-0.35, 0, Math.PI / 2);
    mesh.scale.set(height, width, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uColorOuter.value.set(outerColor);
    mat.uniforms.uColorCore.value.set(coreColor);
  }

  public spawnFloorBeam(
    ox: number,
    oz: number,
    angle: number,
    length: number,
    width: number,
    outerColor: string | number,
    coreColor: string | number,
    alpha: number,
    time: number
  ): void {
    const { mesh, mat } = this.beams.acquire();
    const cx = ox + Math.cos(angle) * (length * 0.5);
    const cz = oz + Math.sin(angle) * (length * 0.5);
    mesh.position.set(cx, 7.5, cz);
    mesh.rotation.set(-Math.PI / 2, 0, -angle);
    mesh.scale.set(length, width, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uColorOuter.value.set(outerColor);
    mat.uniforms.uColorCore.value.set(coreColor);
  }

  public spawnSkyBolt(
    x: number,
    z: number,
    height: number,
    color: string | number,
    alpha: number,
    time: number,
    seed: number
  ): void {
    const { mesh, mat } = this.bolts.acquire();
    mesh.position.set(x, height * 0.5, z);
    mesh.rotation.set(-0.28, 0, Math.PI / 2);
    mesh.scale.set(height, 26, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uSeed.value = seed;
    mat.uniforms.uColor.value.set(color);
  }

  public spawnSegmentBolt(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    color: string | number,
    alpha: number,
    time: number,
    seed: number
  ): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1) return;
    const { mesh, mat } = this.bolts.acquire();
    mesh.position.set((x0 + x1) * 0.5, 8, (z0 + z1) * 0.5);
    mesh.rotation.set(-Math.PI / 2, 0, -Math.atan2(dz, dx));
    mesh.scale.set(len, 12, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uSeed.value = seed;
    mat.uniforms.uColor.value.set(color);
  }

  public spawnStreak(
    x: number,
    y: number,
    z: number,
    len: number,
    width: number,
    angle: number,
    color: string | number,
    alpha: number
  ): void {
    const { mesh, mat } = this.streaks.acquire();
    mesh.position.set(x, y, z);
    mesh.rotation.set(-Math.PI / 2, 0, -angle);
    mesh.scale.set(len, width, 1);
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uColor.value.set(color);
  }

  public spawnSlashArc(
    x: number,
    y: number,
    z: number,
    radius: number,
    angle: number,
    progress: number,
    outerColor: string | number,
    coreColor: string | number,
    alpha: number,
    arcSpan = 1.8
  ): void {
    const { mesh, mat } = this.slashArcs.acquire();
    const size = Math.max(8, radius * 2);
    mesh.position.set(x, y, z);
    mesh.rotation.set(-Math.PI / 2, 0, -angle);
    mesh.scale.set(size, size, 1);
    mat.uniforms.uProgress.value = progress;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uArcSpan.value = arcSpan;
    mat.uniforms.uColorOuter.value.set(outerColor);
    mat.uniforms.uColorCore.value.set(coreColor);
  }

  public spawnShockwaveRing(
    x: number,
    y: number,
    z: number,
    radius: number,
    progress: number,
    outerColor: string | number,
    coreColor: string | number,
    alpha: number,
    time: number
  ): void {
    const { mesh, mat } = this.shockwaves.acquire();
    const size = Math.max(8, radius * 2);
    mesh.position.set(x, y, z);
    mesh.rotation.set(-Math.PI / 2, 0, 0);
    mesh.scale.set(size, size, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uProgress.value = progress;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uColorOuter.value.set(outerColor);
    mat.uniforms.uColorCore.value.set(coreColor);
  }

  public spawnGroundScorch(
    x: number,
    z: number,
    radius: number,
    progress: number,
    outerColor: string | number,
    coreColor: string | number,
    alpha: number,
    time: number
  ): void {
    const { mesh, mat } = this.scorches.acquire();
    const size = Math.max(8, radius * 2);
    mesh.position.set(x, 0.2, z);
    mesh.rotation.set(-Math.PI / 2, 0, 0);
    mesh.scale.set(size, size, 1);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uProgress.value = progress;
    mat.uniforms.uAlpha.value = alpha;
    mat.uniforms.uColorOuter.value.set(outerColor);
    mat.uniforms.uColorCore.value.set(coreColor);
  }

  public endFrame(): void {
    this.vortices.endFrame();
    this.sigils.endFrame();
    this.beams.endFrame();
    this.bolts.endFrame();
    this.streaks.endFrame();
    this.slashArcs.endFrame();
    this.shockwaves.endFrame();
    this.scorches.endFrame();
  }

  public dispose(): void {
    this.vortices.dispose();
    this.sigils.dispose();
    this.beams.dispose();
    this.bolts.dispose();
    this.streaks.dispose();
    this.slashArcs.dispose();
    this.shockwaves.dispose();
    this.scorches.dispose();
    this.unitGeo.dispose();
  }
}
