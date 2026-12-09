import * as THREE from 'three';
import { GameEngine } from '../engine';
import { isNearView } from '../engine/helpers';
import { PALETTE } from '../palette';
import { CANVAS_H, CANVAS_W, WORLD_H, WORLD_W } from '../roomSize';
import { BiomeId, Prop } from '../types';
import { BiomeLightSpot } from './textures';
import { VfxDynamicLight } from './vfxRecipes';

interface BiomeMood {
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  dirColor: number;
  dirIntensity: number;
  /** Where the sky light stands, from north (negative) to south. Southern light reaches the wall faces players see. */
  dirZ: number;
  ambientIntensity: number;
}

const BIOME_MOOD: Record<BiomeId, BiomeMood> = {
  crypt: {
    fogColor: 0x090713,
    fogDensity: 0.00115,
    hemiSky: 0x8582a8,
    hemiGround: 0x2c2436,
    hemiIntensity: 1.95,
    dirColor: 0xc6cdf2,
    dirIntensity: 1.45,
    dirZ: 90,
    ambientIntensity: 0.65,
  },
  catacombs: {
    fogColor: 0x061416,
    fogDensity: 0.00125,
    hemiSky: 0x7ba6a4,
    hemiGround: 0x2a3d3a,
    hemiIntensity: 2.15,
    dirColor: 0xc4ece2,
    dirIntensity: 1.6,
    dirZ: 90,
    ambientIntensity: 0.68,
  },
  sanctum: {
    fogColor: 0x180b09,
    fogDensity: 0.00112,
    hemiSky: 0xc4927e,
    hemiGround: 0x42261e,
    hemiIntensity: 2.08,
    dirColor: 0xffd7b5,
    dirIntensity: 1.58,
    dirZ: 90,
    ambientIntensity: 0.68,
  },
};

const LIGHT_INFO = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
const LIGHT_CALL = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
const IN_REACH = 'if ( dot( lightGap, lightGap ) < pointLight.distance * pointLight.distance )';
const lightsChunk = THREE.ShaderChunk.lights_fragment_begin;
if (!lightsChunk.includes(IN_REACH)) {
  // three.js works out every point light for every pixel, even ones far out of reach.
  // Measuring the distance first skips most of that. The first matches are the point light loop.
  THREE.ShaderChunk.lights_fragment_begin = lightsChunk
    .replace('PointLight pointLight;', 'PointLight pointLight;\n\tvec3 lightGap;')
    .replace(LIGHT_INFO, `lightGap = pointLight.position - geometryPosition;\n\t\t${IN_REACH} {\n\t\t${LIGHT_INFO}`)
    .replace(LIGHT_CALL, `${LIGHT_CALL}\n\t\t}`);
}

/** A light this short reaches nothing, so every pixel skips it. Zero would mean endless. */
const OFF = 0.001;

const MAX_POINT_LIGHTS = 12;
const BOOST_POINT_LIGHTS = 8;

/** How many of the nearest torches stay lit however much is burning. */
const TORCHES_KEPT = 4;

export class LightingRig {
  private readonly ambient: THREE.AmbientLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly dir: THREE.DirectionalLight;
  private readonly pointPool: THREE.PointLight[] = [];
  private readonly scratchTorches: Prop[] = [];
  private readonly skillLights: VfxDynamicLight[] = [];
  private activeBiome: BiomeId | null = null;
  private pointLimit = MAX_POINT_LIGHTS;
  private dirOffX = -85;
  private dirOffZ = 90;

  constructor(private readonly scene: THREE.Scene) {
    this.ambient = new THREE.AmbientLight(0x887eb8, 0.42);
    this.hemi = new THREE.HemisphereLight(0x6c6596, 0x161021, 1.05);
    this.dir = new THREE.DirectionalLight(0xffd7a8, 1.0);
    this.dir.castShadow = true;
    this.dir.shadow.mapSize.set(1024, 1024);
    this.dir.shadow.camera.near = 20;
    this.dir.shadow.camera.far = 420;
    this.dir.shadow.camera.left = -280;
    this.dir.shadow.camera.right = 280;
    this.dir.shadow.camera.top = 200;
    this.dir.shadow.camera.bottom = -200;
    this.dir.shadow.bias = -0.0012;

    this.scene.add(this.ambient, this.hemi, this.dir, this.dir.target);

    for (let i = 0; i < MAX_POINT_LIGHTS; i++) {
      const pt = new THREE.PointLight(0xff8c2b, 0, 175, 1.0);
      pt.position.set(0, 18, 0);
      this.scene.add(pt);
      this.pointPool.push(pt);
    }
  }

  /** Drops shadows and the last point lights; three.js recompiles the lit shaders for the new counts. */
  public setPerformanceBoost(on: boolean): void {
    this.dir.castShadow = !on;
    this.pointLimit = on ? BOOST_POINT_LIGHTS : MAX_POINT_LIGHTS;
    this.pointPool.forEach((light, i) => {
      light.visible = i < this.pointLimit;
    });
  }

  public syncBiome(biome: BiomeId): void {
    if (this.activeBiome === biome) return;
    this.activeBiome = biome;
    const m = BIOME_MOOD[biome];
    this.scene.background = new THREE.Color(m.fogColor);
    this.scene.fog = new THREE.FogExp2(m.fogColor, m.fogDensity);
    this.hemi.color.setHex(m.hemiSky);
    this.hemi.groundColor.setHex(m.hemiGround);
    this.hemi.intensity = m.hemiIntensity;
    this.dir.color.setHex(m.dirColor);
    this.dir.intensity = m.dirIntensity;
    this.ambient.intensity = m.ambientIntensity;
  }

  public update(
    engine: GameEngine,
    biomeSpots: BiomeLightSpot[],
    focusX: number,
    focusZ: number,
    extraLights?: VfxDynamicLight[]
  ): void {
    this.syncBiome(engine.room.biome);

    const t = engine.time;
    const mood = BIOME_MOOD[engine.room.biome];
    const lp = engine.player;

    // Nearest lit torches sorted toward camera focus (zero per-frame heap allocation)
    const cx = engine.camX + CANVAS_W / 2;
    const cz = engine.camY + CANVAS_H / 2;
    this.scratchTorches.length = 0;
    for (const pr of engine.props) {
      if (pr.kind === 'torch' && pr.lit && isNearView(engine, pr.x, pr.y)) this.scratchTorches.push(pr);
    }
    this.scratchTorches.sort((a, b) => (a.x - cx) ** 2 + (a.y - cz) ** 2 - ((b.x - cx) ** 2 + (b.y - cz) ** 2));

    // Steer directional shadow angle smoothly toward nearby flames and player lantern + subtle breath.
    let targetOffX = -85;
    let targetOffZ = mood.dirZ;
    if (lp && !lp.downed) {
      targetOffX += Math.max(-52, Math.min(52, (lp.x - focusX) * 0.5));
      targetOffZ += Math.max(-32, Math.min(32, (lp.y - focusZ) * 0.38));
    }
    const anchor = engine.pyrePillars[0] ?? this.scratchTorches[0];
    if (anchor) {
      const dx = anchor.x - focusX;
      const dz = anchor.y - focusZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 4 && dist < 210) {
        const w = (1 - dist / 210) * 0.35;
        targetOffX += Math.max(-32, Math.min(32, dx * w));
        targetOffZ += Math.max(-22, Math.min(22, dz * w));
      }
    }
    targetOffX += Math.sin(t * 2.1) * 1.6;
    targetOffZ += Math.cos(t * 1.9) * 1.2;
    this.dirOffX += (targetOffX - this.dirOffX) * 0.1;
    this.dirOffZ += (targetOffZ - this.dirOffZ) * 0.1;

    // Keep shadow frustum tightly centered around the visible arena.
    this.dir.target.position.set(focusX, 0, focusZ);
    this.dir.position.set(focusX + this.dirOffX, 160, focusZ + this.dirOffZ);
    this.dir.intensity = mood.dirIntensity * (1 + 0.025 * Math.sin(t * 5.5));
    this.dir.target.updateMatrixWorld();

    let idx = 0;
    const pushPoint = (x: number, y: number, z: number, color: string | number, intensity: number, dist: number) => {
      if (idx >= this.pointLimit) return;
      const l = this.pointPool[idx++];
      l.position.set(x, y, z);
      l.color.set(color);
      l.intensity = intensity;
      l.distance = dist;
    };

    const isMenu =
      engine.mode === 'title' ||
      engine.mode === 'heroes' ||
      engine.mode === 'missions' ||
      engine.mode === 'coop' ||
      engine.mode === 'records' ||
      engine.mode === 'lobby';

    if (isMenu) {
      const f = 1 + Math.sin(t * 7.5) * 0.08;
      pushPoint(WORLD_W / 2 + Math.sin(t * 4.2) * 0.8, 18 + Math.cos(t * 6.4) * 0.6, WORLD_H / 2 + Math.cos(t * 3.7) * 0.8, PALETTE.EMBER_BRIGHT, 130 * f, 260);
    }

    // Active local player lantern light
    if (lp && !lp.downed) {
      const radius = 155 * lp.stats.lightRadiusMult;
      const col = lp.burnoutTimer > 0
        ? PALETTE.CRIMSON
        : lp.inOverdrive
          ? PALETTE.EMBER_BRIGHT
          : '#ffaa58';
      const boost = lp.inOverdrive ? 125 : 92;
      const sway = 0.96 + 0.04 * Math.sin(t * 6.5);
      pushPoint(
        lp.x + Math.sin(t * 4.4) * 0.6,
        18 + Math.cos(t * 6.1) * 0.6,
        lp.y + Math.cos(t * 3.9) * 0.6,
        col,
        boost * sway,
        radius
      );
    }

    // Everything that burns in a fight. The brightest get lights, and the nearest torches always keep theirs.
    const burning = this.skillLights;
    burning.length = 0;
    if (extraLights) for (const light of extraLights) if (isNearView(engine, light.x, light.z)) burning.push(light);
    for (const pil of engine.pyrePillars) {
      if (!isNearView(engine, pil.x, pil.y)) continue;
      burning.push({ x: pil.x, y: pil.erupted ? 22 : 12, z: pil.y, color: pil.empowered ? PALETTE.CYAN : PALETTE.EMBER_BRIGHT, intensity: pil.erupted ? 125 : 55, distance: 165 });
    }
    for (const keg of engine.rollingKegs) {
      if (!isNearView(engine, keg.x, keg.y)) continue;
      burning.push({ x: keg.x, y: 12, z: keg.y, color: keg.empowered ? PALETTE.CYAN : PALETTE.EMBER, intensity: 72, distance: 120 });
    }
    for (const ring of engine.flareRings) {
      if (!isNearView(engine, ring.x, ring.y)) continue;
      burning.push({ x: ring.x, y: 18, z: ring.y, color: ring.color, intensity: 135 * Math.max(0, ring.life / ring.maxLife), distance: ring.maxRadius * 1.7 });
    }
    burning.sort((a, b) => b.intensity - a.intensity);
    const room = this.pointLimit - idx - Math.min(TORCHES_KEPT, this.scratchTorches.length) - 1;
    for (const [i, l] of burning.slice(0, room).entries()) {
      pushPoint(l.x, l.y, l.z, l.color, l.intensity * (0.92 + 0.08 * Math.sin(t * 23 + i * 2.4) + 0.05 * Math.sin(t * 41 + i)), l.distance);
    }

    for (const torch of this.scratchTorches) {
      if (idx >= this.pointLimit - 1) break;
      const flicker = 0.9 + 0.08 * Math.sin(t * 7.5 + torch.id * 3) + 0.04 * Math.sin(t * 16 + torch.id * 7);
      pushPoint(
        torch.x + Math.sin(t * 5.2 + torch.id * 2.1) * 0.9,
        18 + Math.cos(t * 7.4 + torch.id * 1.7) * 0.8,
        torch.y + Math.cos(t * 4.6 + torch.id * 3.3) * 0.9,
        PALETTE.EMBER,
        82 * flicker,
        145
      );
    }

    // Candles and other fixed lights take the slots that remain, nearest first
    const slowGlow = engine.room.biome === 'catacombs';
    biomeSpots.sort((a, b) => (a.x - cx) ** 2 + (a.y - cz) ** 2 - ((b.x - cx) ** 2 + (b.y - cz) ** 2));
    for (const spot of biomeSpots) {
      if (idx >= this.pointLimit) break;
      const phase = spot.x * 0.13 + spot.y * 0.07;
      const flicker = slowGlow
        ? 0.9 + 0.1 * Math.sin(t * 1.6 + phase)
        : 0.92 + 0.08 * Math.sin(t * 6.5 + phase);
      const wx = slowGlow ? 0 : Math.sin(t * 4.8 + phase) * 0.5;
      const wz = slowGlow ? 0 : Math.cos(t * 4.1 + phase * 1.3) * 0.5;
      pushPoint(spot.x + wx, 10, spot.y + wz, spot.color, 48 * flicker, spot.r * 3.2);
    }

    // Boss aura light
    const boss = engine.enemies.find((e) => e.kind === 'boss' && !e.isDecoy);
    if (boss && idx < this.pointLimit) {
      pushPoint(
        boss.x,
        22,
        boss.y,
        boss.bossVariant === 'shade' ? PALETTE.VIOLET : PALETTE.CRIMSON,
        95,
        170
      );
    }

    for (; idx < this.pointLimit; idx++) {
      this.pointPool[idx].intensity = 0;
      this.pointPool[idx].distance = OFF;
    }
  }
}
