import * as THREE from 'three';
import { PALETTE } from '../palette';
import { TILE_SIZE } from '../roomSize';
import { SpriteBank } from '../sprites';
import { AreaInfo, FloorHazard, RoomState, TileKind } from '../types';
import { BiomeLightSpot, bakeHD2DRoomSurfaces, paintMinimap, ThreeTextureCache } from './textures';
import { buildAreaGround } from './areaGround';
import { getThemeArt } from './themeArt';
import { buildThemedRoom } from './themedRoom';

export interface Pillar3DRef {
  x: number;
  z: number;
  material: THREE.MeshStandardMaterial;
  /** Width of the shaft, if it is a whole column. */
  shaft?: number;
}

export interface Gate3DRef {
  x: number;
  z: number;
  barsGroup: THREE.Group;
  portalMat: THREE.MeshBasicMaterial;
  chevron: THREE.Mesh;
}

export interface Hazard3DRef {
  hazard: FloorHazard;
  plateMat: THREE.MeshStandardMaterial;
  spikes: THREE.Mesh[];
  lavaCore?: THREE.MeshStandardMaterial;
}

export interface Room3DHandle {
  group: THREE.Group;
  lightSpots: BiomeLightSpot[];
  pillars: Pillar3DRef[];
  gates: Gate3DRef[];
  hazards: Hazard3DRef[];
  /** Pictures only this room uses. */
  textures: THREE.Texture[];
  breakScenery: (index: number) => void;
  updateDynamicState: (gateLocked: boolean, time: number, dt: number) => void;
  updatePillarCutaway: (playerX: number, playerZ: number, dt: number) => void;
  dispose: () => void;
}

/** A room's floor is one picture, with its pits cut out. */
function buildRoomGround(
  room: RoomState,
  sprites: SpriteBank,
  cache: ThreeTextureCache,
  floorCanvas: HTMLCanvasElement,
  normalCanvas: HTMLCanvasElement,
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  textures: THREE.Texture[]
): void {
  bakeHD2DRoomSurfaces(room, sprites, floorCanvas, normalCanvas);

  const floorTexture = new THREE.CanvasTexture(floorCanvas);
  floorTexture.magFilter = THREE.NearestFilter;
  floorTexture.minFilter = THREE.NearestFilter;
  floorTexture.generateMipmaps = false;
  floorTexture.colorSpace = THREE.SRGBColorSpace;
  floorTexture.needsUpdate = true;

  const normalTexture = new THREE.CanvasTexture(normalCanvas);
  normalTexture.magFilter = THREE.NearestFilter;
  normalTexture.minFilter = THREE.NearestFilter;
  normalTexture.generateMipmaps = false;
  normalTexture.colorSpace = THREE.NoColorSpace;
  normalTexture.needsUpdate = true;

  textures.push(floorTexture, normalTexture);

  // 1. Floor surface (crisp pixel tiles & chasm cutouts)
  const floorGeo = new THREE.PlaneGeometry(room.worldW, room.worldH);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTexture,
    normalMap: normalTexture,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.85,
    metalness: 0.05,
    alphaTest: 0.25,
    transparent: false,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.set(room.worldW / 2, 0, room.worldH / 2);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);
  geometries.push(floorGeo);
  materials.push(floorMat);

  // 2. Deep chasm abyss backdrop & pit walls
  const abyssGeo = new THREE.PlaneGeometry(room.worldW + 64, room.worldH + 64);
  abyssGeo.rotateX(-Math.PI / 2);
  const abyssMat = new THREE.MeshBasicMaterial({ color: 0x09080f });
  const abyssMesh = new THREE.Mesh(abyssGeo, abyssMat);
  abyssMesh.position.set(room.worldW / 2, -48, room.worldH / 2);
  group.add(abyssMesh);
  geometries.push(abyssGeo);
  materials.push(abyssMat);

  const chasmEdges: Array<{ x: number; y: number; z: number; rotY: number }> = [];
  for (let r = 0; r < room.rows; r++) {
    for (let c = 0; c < room.cols; c++) {
      if (room.tiles[r][c] !== 'chasm') continue;
      const cx = c * TILE_SIZE + TILE_SIZE / 2;
      const cz = r * TILE_SIZE + TILE_SIZE / 2;
      if (room.tiles[r - 1]?.[c] && room.tiles[r - 1][c] !== 'chasm') chasmEdges.push({ x: cx, y: -24, z: r * TILE_SIZE, rotY: 0 });
      if (room.tiles[r + 1]?.[c] && room.tiles[r + 1][c] !== 'chasm') chasmEdges.push({ x: cx, y: -24, z: (r + 1) * TILE_SIZE, rotY: Math.PI });
      if (room.tiles[r]?.[c - 1] && room.tiles[r][c - 1] !== 'chasm') chasmEdges.push({ x: c * TILE_SIZE, y: -24, z: cz, rotY: Math.PI / 2 });
      if (room.tiles[r]?.[c + 1] && room.tiles[r][c + 1] !== 'chasm') chasmEdges.push({ x: (c + 1) * TILE_SIZE, y: -24, z: cz, rotY: -Math.PI / 2 });
    }
  }

  if (chasmEdges.length > 0) {
    const cliffGeo = new THREE.PlaneGeometry(TILE_SIZE, 48);
    const cliffMat = new THREE.MeshStandardMaterial({
      map: cache.get(sprites.biomeChasmEdgeTile[room.biome]),
      normalMap: cache.getNormal(sprites.biomeChasmNormal[room.biome]),
      normalScale: new THREE.Vector2(0.8, 0.8),
      color: 0xb8b2cc,
      roughness: 0.92,
    });
    const cliffMesh = new THREE.InstancedMesh(cliffGeo, cliffMat, chasmEdges.length);
    const dummy = new THREE.Object3D();
    chasmEdges.forEach((e, idx) => {
      dummy.position.set(e.x, e.y, e.z);
      dummy.rotation.set(0, e.rotY, 0);
      dummy.updateMatrix();
      cliffMesh.setMatrixAt(idx, dummy.matrix);
    });
    cliffMesh.receiveShadow = true;
    group.add(cliffMesh);
    geometries.push(cliffGeo);
    materials.push(cliffMat);
  }
}

export function buildRoom3D(
  room: RoomState,
  sprites: SpriteBank,
  cache: ThreeTextureCache,
  floorCanvas: HTMLCanvasElement,
  normalCanvas: HTMLCanvasElement,
  minimapCanvas: HTMLCanvasElement
): Room3DHandle {
  paintMinimap(room, minimapCanvas);
  const lightSpots: BiomeLightSpot[] = [];
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];
  if (room.area) {
    const ground = buildAreaGround(room, sprites, cache, group);
    geometries.push(...ground.geometries);
    materials.push(...ground.materials);
    ownedTextures.push(...ground.textures);
  } else {
    buildRoomGround(room, sprites, cache, floorCanvas, normalCanvas, group, geometries, materials, ownedTextures);
  }

  const art = getThemeArt(room.biome);
  const themed = art && buildThemedRoom(room, art, cache, group, geometries, materials);
  if (themed) lightSpots.push(...themed.lightSpots);

  // 3. Crisp Pixel-Art 3D Masonry Walls (open-front diorama)
  const tallWallCells: Array<{ r: number; c: number }> = [];
  const lowWallCells: Array<{ r: number; c: number }> = [];
  const pillarCells: Array<{ r: number; c: number }> = [];

  for (let r = 0; r < room.rows; r++) {
    for (let c = 0; c < room.cols; c++) {
      const t = room.tiles[r][c];
      if (t === 'wall') {
        if (themed) continue;
        if (r === room.rows - 1) lowWallCells.push({ r, c });
        else tallWallCells.push({ r, c });
      } else if (t === 'pillar' && !themed) {
        pillarCells.push({ r, c });
      }
    }
  }

  const wallSideTex = cache.getWallSide(room.biome, sprites.biomeWallTile[room.biome]);
  const wallTopTex = cache.get(sprites.biomeWallTile[room.biome]);
  const wallTopNorm = cache.getNormal(sprites.biomeWallNormal[room.biome]);
  const wallSideMat = new THREE.MeshStandardMaterial({
    map: wallSideTex,
    roughness: 0.86,
    metalness: 0.08,
  });
  const wallTopMat = new THREE.MeshStandardMaterial({
    map: wallTopTex,
    normalMap: wallTopNorm,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.86,
    metalness: 0.08,
  });
  const wallMatArray = [wallSideMat, wallSideMat, wallTopMat, wallTopMat, wallSideMat, wallSideMat];
  materials.push(wallSideMat, wallTopMat);

  const dummy = new THREE.Object3D();
  if (tallWallCells.length > 0) {
    const tallH = 28;
    const tallGeo = new THREE.BoxGeometry(TILE_SIZE, tallH, TILE_SIZE);
    const tallMesh = new THREE.InstancedMesh(tallGeo, wallMatArray, tallWallCells.length);
    tallWallCells.forEach(({ r, c }, idx) => {
      dummy.position.set(c * TILE_SIZE + 8, tallH / 2, r * TILE_SIZE + 8);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      tallMesh.setMatrixAt(idx, dummy.matrix);
    });
    tallMesh.castShadow = true;
    tallMesh.receiveShadow = true;
    group.add(tallMesh);
    geometries.push(tallGeo);
  }

  if (lowWallCells.length > 0) {
    const lowH = 7;
    const lowGeo = new THREE.BoxGeometry(TILE_SIZE, lowH, TILE_SIZE);
    const lowMesh = new THREE.InstancedMesh(lowGeo, wallMatArray, lowWallCells.length);
    lowWallCells.forEach(({ r, c }, idx) => {
      dummy.position.set(c * TILE_SIZE + 8, lowH / 2, r * TILE_SIZE + 8);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      lowMesh.setMatrixAt(idx, dummy.matrix);
    });
    lowMesh.castShadow = true;
    lowMesh.receiveShadow = true;
    group.add(lowMesh);
    geometries.push(lowGeo);
  }

  // 4. Crisp Pixel-Textured Masonry Pillars + cutaway fade
  const pillars: Pillar3DRef[] = themed?.pillars ?? [];
  const pillarGeo = new THREE.BoxGeometry(TILE_SIZE, 28, TILE_SIZE);
  const pillarTopTex = cache.get(sprites.biomePillarTile[room.biome]);
  const pillarTopNorm = cache.getNormal(sprites.biomePillarNormal[room.biome]);
  geometries.push(pillarGeo);

  for (const { r, c } of pillarCells) {
    const px = c * TILE_SIZE + 8;
    const pz = r * TILE_SIZE + 8;
    const sideMat = new THREE.MeshStandardMaterial({
      map: wallSideTex,
      roughness: 0.86,
      metalness: 0.1,
      transparent: true,
      opacity: 1,
    });
    const topMat = new THREE.MeshStandardMaterial({
      map: pillarTopTex,
      normalMap: pillarTopNorm,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.86,
      metalness: 0.1,
      transparent: true,
      opacity: 1,
    });
    materials.push(sideMat, topMat);
    pillars.push({ x: px, z: pz, material: sideMat });
    pillars.push({ x: px, z: pz, material: topMat });

    const pMesh = new THREE.Mesh(pillarGeo, [sideMat, sideMat, topMat, topMat, sideMat, sideMat]);
    pMesh.position.set(px, 14, pz);
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    group.add(pMesh);
  }

  // 5. Recessed North Stone Door Arches & Retractable Iron Gates
  const gates: Gate3DRef[] = [];
  const archSpanGeo = new THREE.TorusGeometry(17, 4.2, 8, 16, Math.PI);
  const jambGeo = new THREE.BoxGeometry(5, 26, 16);
  const barGeo = new THREE.BoxGeometry(2, 22, 2);
  const chevronGeo = new THREE.OctahedronGeometry(3.4, 0);
  const barMat = new THREE.MeshStandardMaterial({ color: PALETTE.IRON, roughness: 0.4, metalness: 0.75 });
  const archMat = new THREE.MeshStandardMaterial({
    map: wallTopTex,
    normalMap: wallTopNorm,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0xd0cce0,
    roughness: 0.8,
  });
  geometries.push(archSpanGeo, jambGeo, barGeo, chevronGeo);
  materials.push(barMat, archMat);

  for (const door of room.doors) {
    const dr = door.rect;
    const cx = dr.x + dr.w / 2;
    const cz = dr.y + dr.h / 2;

    const leftJamb = new THREE.Mesh(jambGeo, archMat);
    leftJamb.position.set(dr.x - 1, 13, cz);
    leftJamb.castShadow = true;

    const rightJamb = new THREE.Mesh(jambGeo, archMat);
    rightJamb.position.set(dr.x + dr.w + 1, 13, cz);
    rightJamb.castShadow = true;

    const arch = new THREE.Mesh(archSpanGeo, archMat);
    arch.position.set(cx, 24, cz);
    arch.castShadow = true;

    const portalGeo = new THREE.PlaneGeometry(dr.w - 2, 26);
    const portalMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(door.accent),
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    const portal = new THREE.Mesh(portalGeo, portalMat);
    portal.position.set(cx, 13, cz + 5);
    geometries.push(portalGeo);
    materials.push(portalMat);

    const barsGroup = new THREE.Group();
    barsGroup.position.set(cx, 11, cz + 7);
    for (let bx = -12; bx <= 12; bx += 6) {
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.position.x = bx;
      bar.castShadow = true;
      barsGroup.add(bar);
    }

    const chevMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(door.accent) });
    const chevron = new THREE.Mesh(chevronGeo, chevMat);
    chevron.position.set(cx, 43, cz + 6);
    materials.push(chevMat);

    group.add(leftJamb, rightJamb, arch, portal, barsGroup, chevron);
    gates.push({ x: cx, z: cz + 8, barsGroup, portalMat, chevron });
  }

  // 7. 3D Hazards (Spike grates + Lava vents)
  const hazards: Hazard3DRef[] = [];
  const plateGeo = new THREE.PlaneGeometry(TILE_SIZE - 2, TILE_SIZE - 2);
  plateGeo.rotateX(-Math.PI / 2);
  const spikeGeo = new THREE.ConeGeometry(1.6, 9, 4);
  const lavaGeo = new THREE.BoxGeometry(10, 1.2, 10);
  const spikeMat = new THREE.MeshStandardMaterial({ color: 0xdde5f0, roughness: 0.3, metalness: 0.85 });
  geometries.push(plateGeo, spikeGeo, lavaGeo);
  materials.push(spikeMat);

  for (const h of room.hazards) {
    const hx = h.col * TILE_SIZE + 8;
    const hz = h.row * TILE_SIZE + 8;
    const plateMat = new THREE.MeshStandardMaterial({
      map: cache.get(h.kind === 'spike' ? sprites.spikeIdle : sprites.ventIdle),
      roughness: 0.78,
      metalness: h.kind === 'spike' ? 0.55 : 0.25,
    });
    materials.push(plateMat);
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(hx, 0.14, hz);
    plate.receiveShadow = true;
    group.add(plate);

    const spikes: THREE.Mesh[] = [];
    let lavaCore: THREE.MeshStandardMaterial | undefined;
    if (h.kind === 'spike') {
      for (const [ox, oz] of [[-3.5, -3.5], [3.5, -3.5], [-3.5, 3.5], [3.5, 3.5]]) {
        const sp = new THREE.Mesh(spikeGeo, spikeMat);
        sp.position.set(hx + ox, -4.5, hz + oz);
        sp.castShadow = true;
        group.add(sp);
        spikes.push(sp);
      }
    } else {
      lavaCore = new THREE.MeshStandardMaterial({
        color: 0x3b130a,
        emissive: new THREE.Color(PALETTE.EMBER),
        emissiveIntensity: 0.3,
        roughness: 0.5,
      });
      materials.push(lavaCore);
      const core = new THREE.Mesh(lavaGeo, lavaCore);
      core.position.set(hx, 0.12, hz);
      group.add(core);
    }

    hazards.push({ hazard: h, plateMat, spikes, lavaCore });
  }

  const gateBarLift = { y: 11 };

  return {
    group,
    lightSpots,
    pillars,
    gates,
    hazards,
    textures: ownedTextures,
    breakScenery(index: number) {
      const spot = themed?.breakScenery(index);
      if (spot) lightSpots.splice(lightSpots.indexOf(spot), 1);
    },
    updateDynamicState(gateLocked: boolean, time: number, dt: number) {
      themed?.update(time);
      const targetBarY = gateLocked ? 11 : -16;
      gateBarLift.y += (targetBarY - gateBarLift.y) * Math.min(1, dt * 10);
      for (const gate of gates) {
        gate.barsGroup.position.y = gateBarLift.y;
        gate.barsGroup.visible = gateBarLift.y > -14;
        gate.portalMat.opacity = gateLocked ? 0.1 : 0.45 + 0.18 * Math.sin(time * 6);
        gate.chevron.visible = !gateLocked;
        gate.chevron.position.y = 43 + Math.sin(time * 5) * 1.8;
        gate.chevron.rotation.y = time * 2.2;
      }

      for (const hz of hazards) {
        const st = hz.hazard.state;
        if (hz.hazard.kind === 'spike') {
          const targetY = st === 'active' ? 4.3 : st === 'telegraph' ? -1.2 : -4.8;
          for (const sp of hz.spikes) {
            sp.position.y += (targetY - sp.position.y) * Math.min(1, dt * 18);
          }
          hz.plateMat.emissive.setHex(st === 'telegraph' ? 0x6b2c12 : 0x000000);
          hz.plateMat.emissiveIntensity = st === 'telegraph' ? 0.5 + 0.4 * Math.sin(time * 24) : 0;
        } else if (hz.lavaCore) {
          hz.lavaCore.emissiveIntensity =
            st === 'active' ? 2.4 : st === 'telegraph' ? 1.1 + 0.6 * Math.sin(time * 20) : 0.25;
        }
      }
    },
    updatePillarCutaway(playerX: number, playerZ: number, dt: number) {
      for (const pil of pillars) {
        const occludes =
          pil.z > playerZ + 2 &&
          pil.z - playerZ < 58 &&
          Math.abs(pil.x - playerX) < 32;
        const targetOp = occludes ? 0.28 : 1.0;
        pil.material.opacity += (targetOp - pil.material.opacity) * Math.min(1, dt * 14);
      }
    },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of ownedTextures) t.dispose();
    },
  };
}

/**
 * A tiny room holding one of every tile, door and hazard, so it uses every shader
 * a real room can. Keep it undisposed: three.js deletes a shader once its last
 * material is disposed, so without this each new room recompiled all of them.
 */
export function buildShaderKeeperRoom(
  template: RoomState,
  biome: RoomState['biome'],
  sprites: SpriteBank,
  cache: ThreeTextureCache,
  area?: AreaInfo
): Room3DHandle {
  const tiles: TileKind[][] = [
    ['wall', 'wall', 'wall', 'wall'],
    ['floor', 'chasm', 'pillar', 'floor'],
    ['floor', 'spike', 'lava_vent', 'floor'],
    ['wall', 'wall', 'wall', 'wall'],
  ];
  const hazard = (kind: FloorHazard['kind'], col: number): FloorHazard => ({
    id: -col,
    kind,
    col,
    row: 2,
    x: col * TILE_SIZE,
    y: 2 * TILE_SIZE,
    state: 'idle',
    timer: 0,
  });
  const room: RoomState = {
    ...template,
    area,
    biome,
    scenery: [
      { kind: 'candles', x: 8, y: 30 },
      { kind: 'moonbeam', x: 8, y: 30 },
    ],
    rows: tiles.length,
    cols: tiles[0].length,
    worldW: tiles[0].length * TILE_SIZE,
    worldH: tiles.length * TILE_SIZE,
    tiles,
    floorVariants: [],
    hazards: [hazard('spike', 1), hazard('lava_vent', 2)],
    doors: template.doors.slice(0, 1).map((door) => ({ ...door, rect: { x: 16, y: 0, w: 32, h: 16 } })),
  };
  const canvas = () => document.createElement('canvas');
  return buildRoom3D(room, sprites, cache, canvas(), canvas(), canvas());
}
