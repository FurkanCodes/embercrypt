import * as THREE from 'three';
import { generateNormalMap } from '../normalMap';
import { PALETTE } from '../palette';
import { BONE, boxFace, boxTop, DARK, FLAME, GLOW, GOLD, IRON, makeCanvas, Px, RED, S, WOOD } from './pixelArt';

/** Breakable and usable props, built as real shapes and drawn in code. */
export type SolidPropKind = 'crate' | 'barrel' | 'urn' | 'shrine' | 'chest' | 'mission_gate' | 'blacksmith' | 'hub_merchant' | 'ember_altar' | 'find_chest' | 'find_lid' | 'find_altar' | 'find_shrine';
/** What they, and stone, break into. */
export type PieceKind = 'plank' | 'shard' | 'chip' | 'slab' | 'bone' | 'wax' | 'iron';
type ShapeKind = SolidPropKind | PieceKind;

const ATLAS = 256;
/** Most of one kind a room can show. */
const CAPACITY = 96;
const SIDES = 10;
const CLAY = ['#241d33', '#3d3154', '#5a4a78', '#7d6b9c'];
const VIOLET = ['#1e1330', '#3a225c', '#5b368a', '#7c52b3'];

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
  // Stash Chest
  chestFront: [128, 0, 36, 20, (p) => {
    p.rect(0, 0, 36, 20, WOOD[2]).rect(0, 0, 36, 2, IRON[2]).rect(0, 18, 36, 2, IRON[1]);
    p.rect(0, 0, 3, 20, IRON[2]).rect(33, 0, 3, 20, IRON[1]).rect(8, 0, 2, 20, IRON[2]).rect(26, 0, 2, 20, IRON[2]);
    p.rect(14, 1, 8, 9, GOLD[1]).rect(15, 2, 6, 7, GOLD[0]).rect(17, 4, 2, 3, DARK);
  }],
  chestSide: [166, 0, 24, 20, (p) => {
    p.rect(0, 0, 24, 20, WOOD[1]).rect(0, 0, 24, 2, IRON[1]).rect(0, 18, 24, 2, IRON[0]);
    p.rect(0, 0, 3, 20, IRON[1]).rect(21, 0, 3, 20, IRON[0]);
    p.rect(9, 7, 6, 3, GOLD[1]).rect(10, 9, 4, 2, GOLD[0]);
  }],
  ironBand: [192, 0, 24, 16, (p) => {
    p.rect(0, 0, 24, 16, IRON[1]).rect(0, 0, 24, 2, IRON[3]).rect(0, 14, 24, 2, IRON[0]);
    for (const x of [3, 19]) p.rect(x, 4, 2, 2, GOLD[1]);
  }],
  ironTop: [218, 0, 24, 16, (p) => {
    p.rect(0, 0, 24, 16, IRON[2]).rect(0, 0, 24, 2, IRON[3]).rect(0, 14, 24, 2, IRON[0]);
    p.rect(0, 0, 2, 16, IRON[3]).rect(22, 0, 2, 16, IRON[0]);
  }],
  chestTop: [128, 22, 36, 24, (p) => {
    p.rect(0, 0, 36, 24, WOOD[3]).rect(0, 0, 36, 2, IRON[3]).rect(0, 22, 36, 2, IRON[1]);
    p.rect(0, 0, 3, 24, IRON[2]).rect(33, 0, 3, 24, IRON[1]);
    p.rect(8, 0, 2, 24, GOLD[1]).rect(26, 0, 2, 24, GOLD[1]);
  }],
  chestLidFront: [166, 22, 36, 10, (p) => {
    p.rect(0, 0, 36, 10, WOOD[3]).rect(0, 0, 36, 2, WOOD[3]).rect(0, 8, 36, 2, IRON[2]);
    p.rect(0, 0, 3, 10, IRON[2]).rect(33, 0, 3, 10, IRON[1]);
    p.rect(8, 0, 2, 10, GOLD[1]).rect(26, 0, 2, 10, GOLD[1]).rect(15, 5, 6, 5, GOLD[1]);
  }],
  // Mission Gate
  gatePillar: [128, 48, 16, 48, (p) => {
    boxFace(71, S, 3)(p);
    p.rect(3, 4, 10, 40, S[1]).rect(7, 7, 2, 34, GLOW[0]);
    for (const y of [10, 20, 30]) p.rect(4, y, 8, 2, GLOW[0]).rect(7, y, 2, 2, GLOW[1]);
  }],
  gateLintel: [146, 48, 56, 14, (p) => {
    boxFace(72, S, 3)(p);
    p.rect(4, 5, 48, 4, S[1]).rect(12, 6, 32, 2, GLOW[0]).rect(24, 5, 8, 4, GLOW[1]);
  }],
  gateKeystone: [146, 64, 22, 12, (p) => {
    boxFace(73, S, 4)(p);
    p.rect(7, 3, 8, 6, DARK).rect(9, 4, 4, 4, FLAME[1]).rect(10, 5, 2, 2, FLAME[2]);
  }],
  portalGlow: [170, 64, 32, 48, (p) => {
    p.rect(0, 0, 32, 48, DARK);
    p.rect(2, 2, 28, 44, GLOW[0]).rect(5, 5, 22, 38, GLOW[1]);
    p.disc(16, 24, 7, 14, GLOW[0]).disc(16, 24, 4, 8, GLOW[1]);
    for (const [x, y] of [[8, 12], [23, 16], [10, 34], [22, 36]]) p.rect(x, y, 2, 2, FLAME[2]);
  }],
  // Blacksmith Forge & Anvil
  forgeFront: [0, 108, 44, 24, (p) => {
    boxFace(81, S, 3)(p);
    p.rect(6, 5, 32, 14, DARK);
    p.rect(8, 11, 28, 7, FLAME[0]).rect(11, 13, 22, 4, FLAME[1]).rect(16, 14, 12, 2, FLAME[2]);
    for (let x = 10; x <= 34; x += 6) p.rect(x, 5, 2, 14, IRON[1]);
  }],
  forgeStone: [46, 108, 28, 24, boxFace(82, S, 3)],
  forgeCoalTop: [76, 108, 44, 28, (p) => {
    boxTop(83, S, 3)(p);
    p.rect(8, 6, 28, 16, DARK);
    p.rect(11, 8, 22, 12, FLAME[0]).rect(14, 10, 16, 8, FLAME[1]).rect(18, 12, 8, 4, FLAME[2]);
  }],
  forgeChimney: [0, 136, 32, 30, (p) => {
    boxFace(84, S, 3)(p);
    p.rect(4, 22, 24, 6, IRON[1]).rect(8, 24, 16, 3, FLAME[0]);
  }],
  // Merchant Stall
  stallFront: [40, 138, 48, 22, (p) => {
    p.rect(0, 0, 48, 22, WOOD[2]).rect(0, 0, 48, 3, WOOD[3]).rect(0, 19, 48, 3, WOOD[0]);
    for (const x of [0, 44]) p.rect(x, 0, 4, 22, WOOD[1]);
    p.rect(10, 3, 28, 14, VIOLET[1]).rect(12, 5, 24, 10, VIOLET[2]);
    p.rect(14, 5, 20, 2, GOLD[1]).rect(21, 8, 6, 5, GOLD[1]).rect(22, 9, 4, 3, GOLD[0]);
  }],
  stallSide: [90, 138, 24, 22, (p) => {
    p.rect(0, 0, 24, 22, WOOD[1]).rect(0, 0, 24, 3, WOOD[2]).rect(0, 19, 24, 3, WOOD[0]);
  }],
  stallTop: [40, 162, 48, 24, (p) => {
    p.rect(0, 0, 48, 24, WOOD[3]).rect(0, 0, 48, 2, WOOD[2]).rect(0, 22, 48, 2, WOOD[1]);
    p.rect(7, 6, 8, 10, VIOLET[2]).rect(9, 8, 4, 6, GLOW[0]);
    p.rect(20, 7, 5, 5, GOLD[1]).rect(23, 10, 5, 5, GOLD[1]).rect(26, 7, 4, 4, GOLD[0]);
    p.rect(35, 6, 6, 9, RED[2]).rect(37, 5, 2, 2, FLAME[1]);
  }],
  canopyFront: [90, 162, 54, 10, (p) => {
    for (let x = 0; x < 54; x += 9) p.rect(x, 0, 5, 10, VIOLET[2]).rect(x + 5, 0, 4, 10, GOLD[1]);
    p.rect(0, 8, 54, 2, GOLD[0]);
  }],
  canopyTop: [146, 120, 54, 28, (p) => {
    for (let x = 0; x < 54; x += 9) p.rect(x, 0, 5, 28, VIOLET[3]).rect(x + 5, 0, 4, 28, VIOLET[1]);
    p.rect(0, 0, 54, 2, GOLD[1]).rect(0, 26, 54, 2, GOLD[0]);
  }],
  canopySide: [146, 150, 26, 10, (p) => p.rect(0, 0, 26, 10, VIOLET[1]).rect(0, 8, 26, 2, GOLD[0])],
  woodPost: [174, 150, 8, 36, (p) => p.rect(0, 0, 8, 36, WOOD[2]).rect(0, 0, 2, 36, WOOD[3]).rect(6, 0, 2, 36, WOOD[0])],
  lanternGlow: [184, 150, 10, 14, (p) => {
    p.rect(0, 0, 10, 2, IRON[2]).rect(0, 12, 10, 2, IRON[1]);
    p.rect(1, 2, 8, 10, FLAME[0]).rect(2, 3, 6, 8, FLAME[1]).rect(4, 5, 2, 4, FLAME[2]);
  }],
  // Last Stand's chest: dark red wood, gold bands and a burning keyhole.
  findChestFront: [0, 190, 40, 20, (p) => {
    p.rect(0, 0, 40, 20, RED[1]);
    for (const y of [6, 13]) p.rect(0, y, 40, 1, RED[0]);
    for (const x of [0, 8, 29, 37]) p.rect(x, 0, 3, 20, GOLD[0]).rect(x, 0, 1, 20, GOLD[1]);
    p.rect(0, 0, 40, 2, GOLD[1]).rect(0, 18, 40, 2, GOLD[0]);
    p.rect(14, 1, 12, 12, GOLD[0]).rect(14, 1, 11, 11, GOLD[1]).rect(16, 3, 8, 8, IRON[0]);
    p.rect(19, 4, 2, 3, FLAME[2]).rect(18, 6, 4, 3, FLAME[1]).rect(19, 8, 2, 2, FLAME[0]);
  }],
  findChestSide: [42, 190, 26, 20, (p) => {
    p.rect(0, 0, 26, 20, RED[0]).rect(0, 7, 26, 1, DARK).rect(0, 13, 26, 1, DARK);
    for (const x of [0, 23]) p.rect(x, 0, 3, 20, GOLD[0]);
    p.rect(0, 0, 26, 2, GOLD[0]).rect(10, 8, 6, 2, GOLD[1]).rect(9, 9, 1, 4, GOLD[0]).rect(16, 9, 1, 4, GOLD[0]);
  }],
  findLidTop: [70, 190, 40, 24, (p) => {
    p.rect(0, 0, 40, 24, RED[2]);
    for (const y of [7, 15]) p.rect(0, y, 40, 1, RED[1]);
    for (const x of [0, 8, 29, 37]) p.rect(x, 0, 3, 24, GOLD[1]).rect(x + 2, 0, 1, 24, GOLD[0]);
    for (const x of [8, 29]) for (const y of [3, 11, 19]) p.rect(x + 1, y, 1, 2, BONE[3]);
  }],
  findLidFront: [112, 190, 40, 8, (p) => {
    p.rect(0, 0, 40, 8, RED[2]);
    for (const x of [0, 8, 29, 37]) p.rect(x, 0, 3, 8, GOLD[1]);
    p.rect(0, 6, 40, 2, GOLD[0]).rect(16, 3, 8, 5, GOLD[1]);
  }],
  // What shines out of it once it is open.
  findChestIn: [112, 200, 40, 24, (p) => {
    p.rect(0, 0, 40, 24, GOLD[0]).rect(3, 3, 34, 18, FLAME[0]).rect(5, 5, 30, 14, FLAME[1]).rect(11, 8, 18, 8, FLAME[2]);
    for (const [x, y] of [[8, 7], [27, 6], [31, 13], [13, 15], [21, 16]]) p.rect(x, y, 4, 2, GOLD[1]).rect(x, y + 2, 4, 1, GOLD[0]);
  }],
  // The altar's side goes once round it.
  findDais: [154, 190, 64, 10, (p) => {
    p.rect(0, 0, 64, 10, S[3]).rect(0, 0, 64, 2, S[5]).rect(0, 8, 64, 2, S[1]);
    for (let x = 0; x < 64; x += 6) p.rect(x, 2, 1, 6, S[1]);
    for (let x = 3; x < 64; x += 12) p.rect(x, 4, 2, 3, FLAME[0]);
  }],
  findBowl: [154, 202, 64, 12, (p) => {
    p.rect(0, 0, 64, 12, IRON[1]).rect(0, 0, 64, 3, GOLD[1]).rect(0, 3, 64, 1, GOLD[0]);
    for (let x = 0; x < 64; x += 8) p.rect(x, 4, 3, 8, IRON[2]).rect(x, 4, 1, 8, IRON[3]).rect(x + 5, 6, 1, 3, FLAME[0]);
  }],
  findCoals: [220, 190, 24, 24, (p) => {
    p.rect(0, 0, 24, 24, GOLD[1]).disc(12, 12, 10, 10, DARK).disc(12, 12, 8, 8, RED[1]);
    for (const [x, y] of [[7, 9], [12, 6], [16, 10], [9, 14], [14, 15], [11, 11]]) p.rect(x, y, 3, 2, FLAME[0]).rect(x + 1, y, 1, 1, FLAME[1]);
  }],
  findStep: [220, 216, 24, 24, (p) => {
    p.rect(0, 0, 24, 24, S[2]).disc(12, 12, 11, 11, S[4]).disc(12, 12, 8, 8, S[3]);
  }],
  // The risky shrine: a horned skull on a black stone.
  idolFace: [0, 214, 28, 26, (p) => {
    p.rect(0, 0, 28, 26, BONE[2]).rect(0, 0, 28, 3, BONE[3]).rect(0, 0, 3, 18, BONE[3]).rect(24, 2, 4, 24, BONE[1]);
    for (const x of [4, 16]) p.rect(x, 8, 8, 8, DARK).rect(x + 2, 10, 4, 4, GLOW[2]).rect(x + 3, 11, 2, 2, GLOW[3]);
    p.rect(12, 15, 4, 4, DARK).rect(0, 20, 28, 6, DARK);
    for (let x = 3; x < 25; x += 4) p.rect(x, 20, 3, 5, BONE[3]);
    p.rect(17, 0, 1, 5, BONE[0]).rect(18, 4, 1, 3, BONE[0]);
  }],
  idolSide: [30, 214, 20, 26, (p) => p.rect(0, 0, 20, 26, BONE[1]).rect(0, 0, 20, 3, BONE[2]).rect(5, 9, 6, 6, BONE[0]).rect(0, 20, 20, 6, DARK)],
  idolTop: [52, 216, 24, 20, (p) => p.rect(0, 0, 24, 20, BONE[3]).rect(0, 16, 24, 4, BONE[2]).rect(11, 0, 1, 9, BONE[0]).rect(12, 8, 1, 6, BONE[0])],
  idolStone: [78, 216, 24, 24, (p) => {
    p.rect(0, 0, 24, 24, '#2a2238').rect(0, 0, 24, 2, '#4a3d63').rect(0, 0, 2, 24, '#3b3050').rect(0, 22, 24, 2, '#161022');
    p.rect(11, 5, 2, 14, GLOW[2]).rect(7, 8, 10, 1, GLOW[2]).rect(8, 14, 8, 1, GLOW[2]).rect(11, 8, 2, 2, GLOW[3]);
  }],
  idolStep: [104, 226, 28, 20, (p) => p.rect(0, 0, 28, 20, '#3b3050').rect(0, 0, 28, 2, '#5a4a78').rect(0, 18, 28, 2, '#1e1730')],
  idolHorn: [134, 226, 8, 12, (p) => p.rect(0, 0, 8, 12, BONE[1]).rect(0, 0, 3, 12, BONE[2]).rect(0, 8, 8, 1, BONE[0])],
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
    return this.boxAt(0, 0, w, h, d, y, side, top, front);
  }

  public boxAt(cx: number, cz: number, w: number, h: number, d: number, y: number, side: RegionName, top: RegionName, front = side): this {
    const [x0, x1, z0, z1, t] = [cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, y + h];
    const wall = (region: RegionName, ax: number, az: number, bx: number, bz: number) =>
      this.face(region, [[[ax, y, az], 0, 0], [[bx, y, bz], 1, 0], [[bx, t, bz], 1, 1], [[ax, t, az], 0, 1]]);
    wall(front, x0, z1, x1, z1);
    wall(side, x1, z1, x1, z0);
    wall(side, x1, z0, x0, z0);
    wall(side, x0, z0, x0, z1);
    this.face(top, [[[x0, t, z1], 0, 0], [[x1, t, z1], 1, 0], [[x1, t, z0], 1, 1], [[x0, t, z0], 0, 1]]);
    return this;
  }

  /** Closes a box's underside, for one that can be seen from below. */
  public under(cx: number, cz: number, w: number, d: number, y: number, region: RegionName): this {
    const [x0, x1, z0, z1] = [cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2];
    this.face(region, [[[x0, y, z0], 0, 0], [[x1, y, z0], 1, 0], [[x1, y, z1], 1, 1], [[x0, y, z1], 0, 1]]);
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
    chest: new Shape()
      .box(21, 2, 15, 0, 'ironBand', 'ironTop')
      .box(18, 9, 12, 2, 'chestSide', 'chestTop', 'chestFront')
      .box(18.6, 3.5, 12.6, 11, 'chestSide', 'chestTop', 'chestLidFront')
      .box(15, 2.5, 9, 14.5, 'chestSide', 'chestTop', 'chestLidFront')
      .build(),
    mission_gate: new Shape()
      .box(34, 2.5, 18, 0, 'stone', 'stoneTop')
      .box(28, 2.5, 14, 2.5, 'stone', 'stoneTop')
      .boxAt(-10.5, 0, 6.5, 26, 7.5, 5, 'gatePillar', 'stoneTop')
      .boxAt(10.5, 0, 6.5, 26, 7.5, 5, 'gatePillar', 'stoneTop')
      .boxAt(-10.5, 0, 8, 2, 9, 31, 'stone', 'stoneTop')
      .boxAt(10.5, 0, 8, 2, 9, 31, 'stone', 'stoneTop')
      .box(30, 6.5, 9.5, 33, 'stone', 'stoneTop', 'gateLintel')
      .box(11, 6, 11, 39.5, 'stone', 'stoneTop', 'gateKeystone')
      .box(15, 27, 2.2, 5, 'portalGlow', 'portalGlow')
      .build(),
    blacksmith: new Shape()
      .boxAt(-6, -2, 22, 11, 14, 0, 'forgeStone', 'forgeCoalTop', 'forgeFront')
      .boxAt(-6, -4, 15, 13, 9, 11, 'forgeStone', 'stoneTop', 'forgeChimney')
      .boxAt(-6, -4, 17.5, 2.5, 11, 24, 'stone', 'stoneTop')
      .boxAt(-6, -4, 13, 2, 7.5, 26.5, 'stone', 'stoneTop')
      .boxAt(11, 4, 8, 5, 7, 0, 'crateSide', 'crateTop')
      .boxAt(11, 4, 6.5, 2.2, 5, 5, 'ironBand', 'ironTop')
      .boxAt(11, 4, 10.5, 3.2, 5.5, 7.2, 'ironBand', 'ironTop')
      .boxAt(16.5, 4, 3.2, 2, 3.5, 8.5, 'ironBand', 'ironTop')
      .build(),
    hub_merchant: new Shape()
      .boxAt(0, -3, 24, 10, 12, 0, 'stallSide', 'stallTop', 'stallFront')
      .boxAt(-10.5, -7.5, 2.5, 18, 2.5, 10, 'woodPost', 'crateTop')
      .boxAt(10.5, -7.5, 2.5, 18, 2.5, 10, 'woodPost', 'crateTop')
      .boxAt(0, -2, 27, 4.5, 16, 26, 'canopySide', 'canopyTop', 'canopyFront')
      .boxAt(10, 2, 3.5, 5, 3.5, 21, 'lanternGlow', 'ironTop')
      .build(),
    ember_altar: new Shape()
      .box(24, 3, 16, 0, 'stone', 'stoneTop')
      .box(17, 8, 10, 3, 'pillar', 'stoneTop', 'rune')
      .box(22, 2.5, 13, 11, 'stone', 'stoneTop')
      .box(9, 2.5, 7, 13.5, 'ironBand', 'ironTop')
      .box(4.5, 6, 4, 16, 'lanternGlow', 'lanternGlow')
      .boxAt(-8.5, 1, 2.6, 5, 2.6, 13.5, 'portalGlow', 'portalGlow')
      .boxAt(8.5, 1, 2.6, 5, 2.6, 13.5, 'portalGlow', 'portalGlow')
      .build(),
    find_chest: new Shape()
      .box(22, 1.5, 15, 0, 'ironBand', 'ironTop')
      .box(20, 9, 13, 1.5, 'findChestSide', 'findChestIn', 'findChestFront')
      .build(),
    // Placed at the hinge, along the chest's back edge.
    find_lid: new Shape()
      .boxAt(0, 6.5, 20.8, 3.4, 13.8, 0, 'findChestSide', 'findLidTop', 'findLidFront')
      .boxAt(0, 6.5, 18, 2, 9.6, 3.4, 'findChestSide', 'findLidTop', 'findLidFront')
      .under(0, 6.5, 20.8, 13.8, 0, 'findChestSide')
      .build(),
    find_altar: new Shape()
      .lathe([[16, 0], [15.4, 3]], 'findDais', 'findStep')
      .lathe([[12, 3], [11.4, 6]], 'findDais', 'findStep')
      .lathe([[5.5, 6], [3.8, 9], [3.6, 12], [6, 14.5], [9, 17], [9.6, 20]], 'findBowl', 'findCoals')
      .build(),
    find_shrine: new Shape()
      .box(22, 3, 17, 0, 'idolStep', 'idolStep')
      .box(13, 11, 10, 3, 'idolStone', 'idolStep')
      .box(15, 2, 12, 14, 'idolStep', 'idolStep')
      .box(13, 12, 10, 16, 'idolSide', 'idolTop', 'idolFace')
      .boxAt(-8, 0, 4, 3.4, 4, 23, 'idolHorn', 'idolHorn')
      .boxAt(8, 0, 4, 3.4, 4, 23, 'idolHorn', 'idolHorn')
      .boxAt(-9.6, 0, 3, 5, 3, 25.5, 'idolHorn', 'idolHorn')
      .boxAt(9.6, 0, 3, 5, 3, 25.5, 'idolHorn', 'idolHorn')
      .boxAt(-9, 0, 2, 3.5, 2, 30.5, 'idolHorn', 'idolHorn')
      .boxAt(9, 0, 2, 3.5, 2, 30.5, 'idolHorn', 'idolHorn')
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

  /** One lifted off the floor and turned any way. */
  public addPosed(kind: SolidPropKind, x: number, y: number, z: number, rot: Vec3): void {
    this.put(kind, x, y, z, rot, 1);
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
