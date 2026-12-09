import * as THREE from 'three';
import { TILE_SIZE } from '../roomSize';
import type { AtlasRect, MasonryAtlas, MasonryPart } from './pixelArt';

export type Vec3 = [number, number, number];

/** Collects many flat faces into one mesh, so a room's walls, or one section of an area's, are one draw call. */
export class QuadBatch {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly index: number[] = [];

  /** `right` and `up` run along the edges from the bottom-left corner. With a `topColor`, the colour blends upwards. */
  public add(at: Vec3, right: Vec3, up: Vec3, uv: AtlasRect['uv'], color?: THREE.Color, topColor = color): void {
    const base = this.positions.length / 3;
    const [u0, v0, u1, v1] = uv;
    const n = new THREE.Vector3(...right).cross(new THREE.Vector3(...up)).normalize();
    for (const [a, b, u, v] of [[0, 0, u0, v0], [1, 0, u1, v0], [1, 1, u1, v1], [0, 1, u0, v1]]) {
      for (let k = 0; k < 3; k++) this.positions.push(at[k] + right[k] * a + up[k] * b);
      this.normals.push(n.x, n.y, n.z);
      this.uvs.push(u, v);
      const tint = b ? topColor : color;
      if (tint) this.colors.push(tint.r, tint.g, tint.b);
    }
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** A flat, level shape with its corners in order. `uv` is stretched over the tile at (x, z). */
  public level(corners: [x: number, z: number][], y: number, x: number, z: number, [u0, v0, u1, v1]: AtlasRect['uv']): void {
    const base = this.positions.length / 3;
    for (const [px, pz] of corners) {
      this.positions.push(px, y, pz);
      this.normals.push(0, 1, 0);
      this.uvs.push(u0 + ((u1 - u0) * (px - x)) / TILE_SIZE, v1 + ((v0 - v1) * (pz - z)) / TILE_SIZE);
    }
    // The corners go clockwise seen from above, so each triangle is turned over to face up.
    for (let i = 1; i < corners.length - 1; i++) this.index.push(base, base + i + 1, base + i);
  }

  /** A four-cornered patch that need not be flat or square; `uv` holds a pair per corner. */
  public patch(corners: Vec3[], uv: [number, number][]): void {
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) {
      const [p, q, r] = [corners[a], corners[b], corners[c]].map((v) => new THREE.Vector3(...v));
      const n = q.clone().sub(p).cross(r.clone().sub(p));
      // A ring closed to a point leaves one triangle of each pair with no area.
      if (n.lengthSq() < 1e-6) continue;
      n.normalize();
      const base = this.positions.length / 3;
      for (const i of [a, b, c]) {
        this.positions.push(...corners[i]);
        this.normals.push(n.x, n.y, n.z);
        this.uvs.push(...uv[i]);
      }
      this.index.push(base, base + 1, base + 2);
    }
  }

  /** Corners so far. */
  public get size(): number {
    return this.positions.length / 3;
  }

  public get empty(): boolean {
    return this.index.length === 0;
  }

  public build(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    if (this.colors.length) geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.setIndex(this.index);
    return geo;
  }
}

/** The four upright sides of a box: direction to the neighbour, then where the face starts and runs. */
export const SIDES = [
  { dr: 1, dc: 0, x: 0, z: 1, rx: 1, rz: 0 },
  { dr: -1, dc: 0, x: 1, z: 0, rx: -1, rz: 0 },
  { dr: 0, dc: 1, x: 1, z: 1, rx: 0, rz: -1 },
  { dr: 0, dc: -1, x: 0, z: 0, rx: 0, rz: 1 },
];

export function addBox(
  batch: QuadBatch,
  uv: MasonryAtlas['uv'],
  cx: number,
  cz: number,
  size: number,
  y0: number,
  y1: number,
  side: MasonryPart,
  color?: THREE.Color,
  topColor?: THREE.Color
): void {
  const x = cx - size / 2;
  const z = cz - size / 2;
  for (const s of SIDES) {
    batch.add([x + s.x * size, y0, z + s.z * size], [s.rx * size, 0, s.rz * size], [0, y1 - y0, 0], uv[side], color, topColor);
  }
  batch.add([x, y1, z + size], [size, 0, 0], [0, 0, -size], uv.cap, topColor);
}
