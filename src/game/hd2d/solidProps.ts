import * as THREE from 'three';
import { generateNormalMap } from '../normalMap';
import { PALETTE } from '../palette';
import { BONE, boxFace, boxTop, DARK, FLAME, GLOW, GOLD, IRON, makeCanvas, Px, RED, S, WOOD } from './pixelArt';

/** Breakable and usable props, built as real shapes and drawn in code. */
export type SolidPropKind = 'crate' | 'barrel' | 'urn' | 'shrine';
/** What they, and stone, break into. */
export type PieceKind = 'plank' | 'shard' | 'chip' | 'slab' | 'bone' | 'wax' | 'iron';
type ShapeKind = SolidPropKind | PieceKind;

const ATLAS = 128;
/** Most of one kind a room can show. */
const CAPACITY = 96;
const SIDES = 10;
const CLAY = ['#241d33', '#3d3154', '#5a4a78', '#7d6b9c'];

/** A region of the atlas, in pixels from its top-left corner. */
type Region = [x: number, y: number, w: number, h: number, draw: (p: Px) => void];

const REGIONS = {
  crateSide: [0, 0, 26, 26, (p) => {
    p.rect(0, 0, 26, 26, WOOD[2]);
    for (const x of [8, 17]) p.rect(x, 0, 1, 26, WOOD[0]);
    for (let i = 0; i < 22; i++) p.rect(2 + i, 2 + i, 3, 2, WOOD[1]);
    p.rect(0, 0, 26, 3, WOOD[3]).rect(0, 23, 26, 3, WOOD[1]).rect(0, 0, 3, 26, WOOD[3]).rect(23, 0, 3, 26, WOOD[1]);
    for (const [x, y] of [[1, 1], [23, 1], [1, 23], [23, 23]]) p.rect(x, y, 2, 2, IRON[3]);
  }],
  crateTop: [28, 0, 26, 26, (p) => {
    p.rect(0, 0, 26, 26, WOOD[3]);
    for (const x of [8, 17]) p.rect(x, 0, 1, 26, WOOD[1]);
    p.rect(0, 0, 26, 2, WOOD[2]).rect(0, 24, 26, 2, WOOD[2]).rect(0, 0, 2, 26, WOOD[2]).rect(24, 0, 2, 26, WOOD[2]);
    for (const [x, y] of [[1, 1], [23, 1], [1, 23], [23, 23]]) p.rect(x, y, 2, 2, GOLD[1]);
  }],
  // Wraps once around the barrel, so each mark is repeated where the camera can see it.
  barrelSide: [0, 28, 80, 32, (p) => {
    p.rect(0, 0, 80, 32, WOOD[2]);
    for (let x = 0; x < 80; x += 8) p.rect(x, 0, 1, 32, WOOD[0]).rect(x + 1, 0, 2, 32, WOOD[3]);
    for (const y of [4, 24]) p.rect(0, y, 80, 4, IRON[1]).rect(0, y, 80, 1, IRON[3]);
    // The ember mark that warns it will blow.
    for (const x of [0, 40, 80]) p.disc(x, 16, 5, 6, RED[1]).disc(x, 16, 3, 4, FLAME[0]).rect(x - 1, 14, 2, 3, FLAME[1]);
  }],
  barrelLid: [56, 0, 24, 24, (p) => {
    p.rect(0, 0, 24, 24, IRON[2]);
    p.disc(12, 12, 10, 10, WOOD[3]);
    for (const x of [8, 15]) p.rect(x, 3, 1, 18, WOOD[1]);
    p.disc(12, 12, 2, 2, DARK);
  }],
  urnSide: [0, 62, 80, 28, (p) => {
    p.rect(0, 0, 80, 28, CLAY[2]);
    p.rect(0, 0, 80, 3, GOLD[1]).rect(0, 3, 80, 2, GOLD[0]).rect(0, 24, 80, 4, CLAY[1]);
    p.rect(0, 12, 80, 4, CLAY[1]);
    for (let x = 2; x < 80; x += 8) p.rect(x, 13, 3, 2, BONE[2]);
    for (const x of [10, 50]) p.rect(x, 6, 2, 3, DARK).rect(x + 2, 8, 2, 4, DARK);
    p.wear(31, 24, CLAY[1]);
  }],
  urnMouth: [82, 0, 16, 16, (p) => {
    p.rect(0, 0, 16, 16, GOLD[1]);
    p.disc(8, 8, 5, 5, DARK);
  }],
  stone: [82, 18, 32, 12, boxFace(40)],
  stoneTop: [82, 32, 32, 12, boxTop(41)],
  pillar: [82, 46, 20, 30, boxFace(42, S, 3)],
  rune: [104, 46, 20, 30, (p) => {
    boxFace(43, S, 3)(p);
    p.rect(3, 4, 14, 22, DARK);
    p.rect(9, 6, 2, 18, GLOW[0]).rect(5, 12, 10, 2, GLOW[0]).rect(9, 12, 2, 2, GLOW[1]);
  }],
  chalice: [114, 18, 12, 12, (p) => {
    p.rect(0, 0, 12, 12, PALETTE.GOLD_DARK);
    p.rect(0, 0, 12, 4, GLOW[0]).rect(4, 0, 4, 3, GLOW[1]);
  }],
  plank: [0, 92, 14, 4, (p) => p.rect(0, 0, 14, 4, WOOD[2]).rect(0, 0, 14, 1, WOOD[3]).rect(0, 3, 14, 1, WOOD[0])],
  shard: [16, 92, 8, 8, (p) => p.rect(0, 0, 8, 8, CLAY[2]).rect(0, 0, 8, 1, CLAY[3]).rect(5, 5, 3, 3, CLAY[1])],
  chip: [26, 92, 6, 6, (p) => p.rect(0, 0, 6, 6, S[3]).rect(0, 0, 6, 1, S[4]).rect(0, 5, 6, 1, S[1])],
  bone: [34, 92, 10, 4, (p) => p.rect(0, 0, 10, 4, BONE[2]).rect(0, 0, 10, 1, BONE[3]).rect(0, 3, 10, 1, BONE[1])],
  iron: [46, 92, 8, 4, (p) => p.rect(0, 0, 8, 4, IRON[2]).rect(0, 0, 8, 1, IRON[3])],
  slab: [56, 92, 12, 10, boxFace(44, S, 3)],
} satisfies Record<string, Region>;

type RegionName = keyof typeof REGIONS;
type Vec3 = [number, number, number];

class Shape {
  private readonly positions: number[] = [];
  private readonly uvs: number[] = [];

  private uv(region: RegionName, u: number, v: number): [number, number] {
    const [x, y, w, h] = REGIONS[region];
    return [(x + u * w) / ATLAS, 1 - (y + h - v * h) / ATLAS];
  }

  /** Corners go anticlockwise as seen from outside; each has its place in the region. */
  private face(region: RegionName, corners: [Vec3, number, number][]): void {
    for (let i = 1; i < corners.length - 1; i++) {
      for (const [at, u, v] of [corners[0], corners[i], corners[i + 1]]) {
        this.positions.push(...at);
        this.uvs.push(...this.uv(region, u, v));
      }
    }
  }

  public box(w: number, h: number, d: number, y: number, side: RegionName, top: RegionName, front = side): this {
    const [x, z, t] = [w / 2, d / 2, y + h];
    const wall = (region: RegionName, ax: number, az: number, bx: number, bz: number) =>
      this.face(region, [[[ax, y, az], 0, 0], [[bx, y, bz], 1, 0], [[bx, t, bz], 1, 1], [[ax, t, az], 0, 1]]);
    wall(front, -x, z, x, z);
    wall(side, x, z, x, -z);
    wall(side, x, -z, -x, -z);
    wall(side, -x, -z, -x, z);
    this.face(top, [[[-x, t, z], 0, 0], [[x, t, z], 1, 0], [[x, t, -z], 1, 1], [[-x, t, -z], 0, 1]]);
    return this;
  }

  /** A loose piece, closed all round and centred so it can tumble. */
  public piece(w: number, h: number, d: number, region: RegionName): this {
    const [x, y, z] = [w / 2, h / 2, d / 2];
    this.box(w, h, d, -y, region, region);
    this.face(region, [[[-x, -y, -z], 0, 0], [[x, -y, -z], 1, 0], [[x, -y, z], 1, 1], [[-x, -y, z], 0, 1]]);
    return this;
  }

  /** A turned shape from `[radius, height]` rings, bottom first, closed with a lid. */
  public lathe(rings: [number, number][], side: RegionName, lid: RegionName): this {
    const height = rings[rings.length - 1][1];
    const at = (r: number, y: number, i: number): Vec3 => {
      const a = (i / SIDES) * Math.PI * 2;
      return [Math.sin(a) * r, y, Math.cos(a) * r];
    };
    for (let k = 0; k < rings.length - 1; k++) {
      const [r0, y0] = rings[k];
      const [r1, y1] = rings[k + 1];
      for (let i = 0; i < SIDES; i++) {
        const u0 = i / SIDES;
        const u1 = (i + 1) / SIDES;
        this.face(side, [
          [at(r0, y0, i), u0, y0 / height],
          [at(r0, y0, i + 1), u1, y0 / height],
          [at(r1, y1, i + 1), u1, y1 / height],
          [at(r1, y1, i), u0, y1 / height],
        ]);
      }
    }
    const r = rings[rings.length - 1][0];
    const rim = Array.from({ length: SIDES }, (_, i): [Vec3, number, number] => {
      const p = at(r, height, i);
      return [p, 0.5 + p[0] / r / 2, 0.5 - p[2] / r / 2];
    });
    this.face(lid, rim);
    return this;
  }

  public build(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    // Unshared corners give every face its own flat normal.
    geo.computeVertexNormals();
    return geo;
  }
}

function buildShapes(): Record<ShapeKind, THREE.BufferGeometry> {
  return {
    crate: new Shape().box(12, 12, 12, 0, 'crateSide', 'crateTop').build(),
    barrel: new Shape()
      .lathe([[5, 0], [6.4, 4], [6.6, 8], [6.4, 11], [5, 15]], 'barrelSide', 'barrelLid')
      .build(),
    urn: new Shape()
      .lathe([[3.2, 0], [5.8, 3], [6.2, 6.5], [4.6, 10], [2.8, 11.5], [4, 14]], 'urnSide', 'urnMouth')
      .build(),
    shrine: new Shape()
      .box(18, 4, 14, 0, 'stone', 'stoneTop')
      .box(14, 4, 11, 4, 'stone', 'stoneTop')
      .box(10, 15, 8, 8, 'pillar', 'stoneTop', 'rune')
      .box(13, 2, 10, 23, 'stone', 'stoneTop')
      .box(5, 4, 5, 25, 'chalice', 'chalice')
      .build(),
    plank: new Shape().piece(7, 1.2, 2, 'plank').build(),
    shard: new Shape().piece(4, 1.1, 3.4, 'shard').build(),
    slab: new Shape().piece(6, 2.2, 5, 'slab').build(),
    bone: new Shape().piece(5, 1.1, 1.2, 'bone').build(),
    wax: new Shape().piece(2.4, 1.4, 1.4, 'bone').build(),
    iron: new Shape().piece(4, 0.9, 0.9, 'iron').build(),
    chip: new Shape().piece(2.2, 1.5, 1.8, 'chip').build(),
  };
}

function buildMaterial(): THREE.MeshStandardMaterial {
  const [color, ctx] = makeCanvas(ATLAS, ATLAS);
  const [glow, gctx] = makeCanvas(ATLAS, ATLAS);
  gctx.fillStyle = '#000';
  gctx.fillRect(0, 0, ATLAS, ATLAS);
  for (const [x, y, w, h, draw] of Object.values(REGIONS) as Region[]) {
    const px = new Px(w, h);
    draw(px);
    ctx.drawImage(px.canvas, x, y);
  }
  const img = ctx.getImageData(0, 0, ATLAS, ATLAS);
  const lit = new Set([...FLAME, ...GLOW].map((hex) => parseInt(hex.slice(1), 16)));
  gctx.fillStyle = '#fff';
  for (let i = 0; i < img.data.length; i += 4) {
    const [r, g, b] = img.data.subarray(i, i + 3);
    if (!lit.has((r << 16) | (g << 8) | b)) continue;
    gctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    gctx.fillRect((i / 4) % ATLAS, Math.floor(i / 4 / ATLAS), 1, 1);
  }
  const texture = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return new THREE.MeshStandardMaterial({
    map: texture(color, true),
    normalMap: texture(generateNormalMap(color, 'prop', 1.6), false),
    emissiveMap: texture(glow, true),
    emissive: 0xffffff,
    emissiveIntensity: 1.3,
    roughness: 0.86,
    metalness: 0.06,
    alphaTest: 0.5,
  });
}

/** One instanced mesh per kind, refilled every frame. */
export class SolidPropPool {
  private readonly material = buildMaterial();
  private readonly meshes: Record<ShapeKind, THREE.InstancedMesh>;
  private readonly place = new THREE.Object3D();

  constructor(parent: THREE.Group) {
    const shapes = buildShapes();
    this.meshes = Object.fromEntries(
      Object.entries(shapes).map(([kind, geo]) => {
        const mesh = new THREE.InstancedMesh(geo, this.material, CAPACITY);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.count = 0;
        parent.add(mesh);
        return [kind, mesh];
      })
    ) as unknown as Record<ShapeKind, THREE.InstancedMesh>;
  }

  public beginFrame(): void {
    for (const mesh of Object.values(this.meshes)) mesh.count = 0;
  }

  public add(kind: SolidPropKind, x: number, z: number, yaw = 0): void {
    this.put(kind, x, 0, z, [0, yaw, 0], 1);
  }

  public addPiece(kind: PieceKind, x: number, y: number, z: number, rot: Vec3, scale: number): void {
    this.put(kind, x, y, z, rot, scale);
  }

  private put(kind: ShapeKind, x: number, y: number, z: number, rot: Vec3, scale: number): void {
    const mesh = this.meshes[kind];
    if (mesh.count >= CAPACITY) return;
    this.place.position.set(x, y, z);
    this.place.rotation.set(...rot);
    this.place.scale.setScalar(scale);
    this.place.updateMatrix();
    mesh.setMatrixAt(mesh.count++, this.place.matrix);
  }

  public endFrame(): void {
    for (const mesh of Object.values(this.meshes)) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const mesh of Object.values(this.meshes)) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    for (const map of [this.material.map, this.material.normalMap, this.material.emissiveMap]) map?.dispose();
    this.material.dispose();
  }
}
