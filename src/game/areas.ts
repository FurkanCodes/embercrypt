import { DESCENT } from './balance';
import type { GateModifierId } from './cryptMastery';
import type { CraftedProp } from './craftedRooms';
import { FLOOR_CHARS } from './craftedRooms';
import rawPieces from './data/areaPieces.json';
import { getDescentFloor } from './descent';
import { pickSealBearers } from './engine/missionRun';
import { layHordes } from './hordes';
import type { MissionKind } from './missions';
import { BIOMES, PALETTE } from './palette';
import { allocId, CHAR_TILE_MAP, GeneratedRoom, getBiomeForFloor, TILE_SIZE } from './rooms';
import { placeScenery, SCENERY, SceneryPlacement } from './scenery';
import type { AreaInfo, BiomeId, FloorHazard, Prop, RoomState, TileKind } from './types';

type Side = 'n' | 's' | 'e' | 'w';

/** A hand-made part of an area. `~` is the drop all around it. */
interface AreaPiece {
  theme: BiomeId;
  name: string;
  /** Side pieces are dead ends with a reward. */
  role: 'start' | 'path' | 'side' | 'gate';
  rows: string[];
  /** Ledges where a bridge to another piece can start. */
  sockets: [side: Side, col: number, row: number][];
  /** Where packs may sleep. The count only says how big a pack is next to the others. */
  packs: [col: number, row: number, count: number][];
  scenery: SceneryPlacement[];
  props: CraftedProp[];
  start?: [col: number, row: number];
  /** Left tile of the boss door. */
  door?: [col: number, row: number];
  merchant?: [col: number, row: number];
  /** A tomb is a piece of scenery to smash open; it also stands in the piece's scenery. */
  reward?: [kind: 'tomb' | 'shrine', col: number, row: number];
}

interface Placed {
  piece: AreaPiece;
  col: number;
  row: number;
  mirrored: boolean;
  used: Set<number>;
}

type Tile = [col: number, row: number];

interface Link {
  tiles: Tile[];
  stone: boolean;
}

/** A finished floor plan, before anything is put on it. */
export interface AreaPlan {
  seed: number;
  cols: number;
  rows: number;
  map: string[];
  /** The main path from start to gate, then the side pieces. */
  placed: Placed[];
}

const PIECES = rawPieces.pieces as unknown as AreaPiece[];
const VOID = '~';
const WALKED = /[^~#P]/;
const OPPOSITE: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' };
const STEP: Record<Side, Tile> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const FACING: Record<Side, Side> = { n: 'n', s: 's', e: 'w', w: 'e' };

/** Pieces are laid out on a big sheet that is cropped afterwards. */
const SHEET = 400;
/** A dash clears three tiles, so anything closer than this would be a shortcut. */
const GAP = 4;
const MARGIN = 10;
const MAX_COLS = 200;
const MAX_ROWS = 165;
const MIN_FLOOR = 4300;
const LINK_W = 3.4;

/** Same numbers every time for the same seed. */
function seededRandom(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(list: readonly T[], rnd: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const k = Math.floor(rnd() * (i + 1));
    [out[i], out[k]] = [out[k], out[i]];
  }
  return out;
}

const mirrored = new Map<AreaPiece, AreaPiece>();

function mirror(piece: AreaPiece): AreaPiece {
  let flipped = mirrored.get(piece);
  if (!flipped) mirrored.set(piece, (flipped = buildMirror(piece)));
  return flipped;
}

/** How many tiles across a reward is. */
function rewardWidth(piece: AreaPiece): number {
  const [, col, row] = piece.reward!;
  const tomb = piece.scenery.find(([kind, c, r]) => c === col && r === row && kind !== 'moonbeam');
  return tomb ? SCENERY[tomb[0]].tiles : 1;
}

function buildMirror(piece: AreaPiece): AreaPiece {
  const last = piece.rows[0].length - 1;
  return {
    ...piece,
    rows: piece.rows.map((row) => [...row].reverse().join('')),
    sockets: piece.sockets.map(([side, c, r]) => [FACING[side], last - c, r]),
    packs: piece.packs.map(([c, r, n]) => [last - c, r, n]),
    scenery: piece.scenery.map(([kind, c, r]) => [kind, last + 1 - c - SCENERY[kind].tiles, r]),
    props: piece.props.map(([kind, c, r]) => [kind, last - c, r]),
    start: piece.start && [last - piece.start[0], piece.start[1]],
    door: piece.door && [last - 1 - piece.door[0], piece.door[1]],
    merchant: piece.merchant && [last - piece.merchant[0], piece.merchant[1]],
    reward: piece.reward && [piece.reward[0], last + 1 - piece.reward[1] - rewardWidth(piece), piece.reward[2]],
  };
}

/** One sheet of paper: which piece owns each tile. Bridges own theirs too. */
class Sheet {
  private readonly owner = new Int8Array(SHEET * SHEET).fill(-1);

  public mark(tiles: Tile[], id: number): void {
    for (const [c, r] of tiles) if (this.owner[r * SHEET + c] < 0) this.owner[r * SHEET + c] = id;
  }

  public unmark(tiles: Tile[]): void {
    for (const [c, r] of tiles) this.owner[r * SHEET + c] = -1;
  }

  public at(c: number, r: number): number {
    return this.owner[r * SHEET + c];
  }

  /** True if every tile keeps its distance from everything but the pieces in `ignore`. */
  public isClear(tiles: Tile[], ignore: number[]): boolean {
    return tiles.every(([c, r]) => {
      if (c < GAP || r < GAP || c >= SHEET - GAP || r >= SHEET - GAP) return false;
      for (let y = r - GAP; y <= r + GAP; y++) {
        for (let x = c - GAP; x <= c + GAP; x++) {
          const o = this.owner[y * SHEET + x];
          if (o >= 0 && !ignore.includes(o)) return false;
        }
      }
      return true;
    });
  }
}

/** The same piece is tried in hundreds of places. */
const shapes = new Map<AreaPiece, { ground: Tile[]; edge: Tile[] }>();

function shapeOf(piece: AreaPiece): { ground: Tile[]; edge: Tile[] } {
  let shape = shapes.get(piece);
  if (!shape) {
    const ground: Tile[] = [];
    piece.rows.forEach((line, r) => [...line].forEach((ch, c) => ch !== VOID && ground.push([c, r])));
    const isEdge = ([c, r]: Tile) => Object.values(STEP).some(([dc, dr]) => (piece.rows[r + dr]?.[c + dc] ?? VOID) === VOID);
    shape = { ground, edge: ground.filter(isEdge) };
    shapes.set(piece, shape);
  }
  return shape;
}

const move = (tiles: Tile[], col: number, row: number) => tiles.map(([c, r]): Tile => [c + col, r + row]);

/** The tiles of a slanting bridge between two ledges. */
function stroke([ac, ar]: Tile, [bc, br]: Tile): Tile[] {
  const out: Tile[] = [];
  const [dx, dy] = [bc - ac, br - ar];
  for (let r = Math.min(ar, br) - 2; r <= Math.max(ar, br) + 2; r++) {
    for (let c = Math.min(ac, bc) - 2; c <= Math.max(ac, bc) + 2; c++) {
      const t = Math.max(0, Math.min(1, ((c - ac) * dx + (r - ar) * dy) / (dx * dx + dy * dy)));
      if (Math.hypot(c - ac - dx * t, r - ar - dy * t) <= LINK_W / 2) out.push([c, r]);
    }
  }
  return out;
}

const LINK_ID = 100;

/** Tries to hang `next` off any free ledge of `from`. */
function attach(sheet: Sheet, placed: Placed[], from: number, next: AreaPiece, links: Link[], rnd: () => number): boolean {
  const base = placed[from];
  const flipped = rnd() < 0.5;
  for (const mirrored of [flipped, !flipped]) {
    const piece = mirrored ? mirror(next) : next;
    for (const i of shuffle([...base.piece.sockets.keys()], rnd)) {
      const [side, sc, sr] = base.piece.sockets[i];
      if (base.used.has(i)) continue;
      for (const k of shuffle([...piece.sockets.keys()], rnd)) {
        const [other, oc, or] = piece.sockets[k];
        if (other !== OPPOSITE[side]) continue;
        for (let attempt = 0; attempt < 5; attempt++) {
          const gap = 7 + Math.floor(rnd() * 5);
          const slant = Math.round((rnd() - 0.5) * 12);
          const [dx, dy] = STEP[side];
          const a: Tile = [base.col + sc, base.row + sr];
          const b: Tile = [a[0] + dx * gap + (dx === 0 ? slant : 0), a[1] + dy * gap + (dy === 0 ? slant : 0)];
          const spot: Placed = { piece, col: b[0] - oc, row: b[1] - or, mirrored, used: new Set([k]) };
          const shape = shapeOf(piece);
          if (!sheet.isClear(move(shape.edge, spot.col, spot.row), [])) continue;
          const ground = move(shape.ground, spot.col, spot.row);
          const id = placed.length;
          sheet.mark(ground, id);
          const tiles = stroke(a, b).filter(([c, r]) => sheet.at(c, r) < 0);
          if (!sheet.isClear(tiles, [from, id])) {
            sheet.unmark(ground);
            continue;
          }
          sheet.mark(tiles, LINK_ID + links.length);
          links.push({ tiles, stone: rnd() < 0.6 });
          base.used.add(i);
          placed.push(spot);
          return true;
        }
      }
    }
  }
  return false;
}

export interface PlanOptions {
  maxPaths?: number;
  sides?: number;
}

function tryPlan(seed: number, theme: BiomeId, rnd: () => number, options?: PlanOptions): AreaPlan | null {
  const pick = (role: AreaPiece['role']) => shuffle(PIECES.filter((p) => p.theme === theme && p.role === role), rnd);
  const paths = pick('path');
  const maxPaths = options?.maxPaths !== undefined ? Math.min(paths.length, options.maxPaths) : (rnd() < 0.45 ? paths.length : paths.length - 1);
  const middle = paths.slice(0, maxPaths);
  const sidePool = pick('side');
  const sideCount = options?.sides !== undefined
    ? Math.min(sidePool.length, options.sides)
    : (middle.length === paths.length || rnd() < 0.25 ? 1 : 2);
  const sides = sidePool.slice(0, sideCount);

  const sheet = new Sheet();
  const links: Link[] = [];
  const startMirrored = rnd() < 0.5;
  const start = startMirrored ? mirror(pick('start')[0]) : pick('start')[0];
  const placed: Placed[] = [{ piece: start, col: SHEET / 2, row: SHEET / 2, mirrored: startMirrored, used: new Set() }];
  sheet.mark(move(shapeOf(start).ground, SHEET / 2, SHEET / 2), 0);

  const main = [...middle, pick('gate')[0]];
  for (const piece of main) if (!attach(sheet, placed, placed.length - 1, piece, links, rnd)) return null;
  for (const piece of sides) {
    const hosts = shuffle(main.map((_, i) => i), rnd);
    if (!hosts.some((host) => attach(sheet, placed, host, piece, links, rnd))) return null;
  }

  const all = placed.map((p) => ({ ...p, right: p.col + p.piece.rows[0].length, bottom: p.row + p.piece.rows.length }));
  const left = Math.min(...all.map((p) => p.col)) - MARGIN;
  const top = Math.min(...all.map((p) => p.row)) - MARGIN;
  const cols = Math.max(...all.map((p) => p.right)) + MARGIN - left;
  const rows = Math.max(...all.map((p) => p.bottom)) + MARGIN - top;
  if (cols > MAX_COLS || rows > MAX_ROWS) return null;

  const map = Array.from({ length: rows }, () => new Array<string>(cols).fill(VOID));
  for (const p of placed) {
    p.col -= left;
    p.row -= top;
    p.piece.rows.forEach((line, r) => [...line].forEach((ch, c) => ch !== VOID && (map[p.row + r][p.col + c] = ch)));
  }
  for (const { tiles, stone } of links) {
    for (const [c, r] of tiles) map[r - top][c - left] = stone ? '=' : rnd() < 0.3 ? '%' : '.';
  }
  return { seed, cols, rows, map: map.map((row) => row.join('')), placed };
}

function placeAll(plan: AreaPlan): { tiles: TileKind[][]; scenery: RoomState['scenery'] } {
  const tiles = plan.map.map((row) => [...row].map((ch): TileKind => CHAR_TILE_MAP[ch] ?? 'floor'));
  const wanted = plan.placed.flatMap(({ piece, col, row }) =>
    piece.scenery.map(([kind, c, r]): SceneryPlacement => [kind, col + c, row + r])
  );
  return { tiles, scenery: placeScenery(tiles, wanted) };
}

/** Everything a run needs to get to, in tiles: every pack and reward, and the door. */
export function findUnreachable(plan: AreaPlan): string[] {
  const { tiles } = placeAll(plan);
  // Lava burns, so no way may need it.
  const open = (c: number, r: number) => plan.map[r]?.[c] !== 'l' && (tiles[r]?.[c] === 'floor' || tiles[r]?.[c] === 'bridge' || tiles[r]?.[c] === 'spike');
  const { piece: start, col, row } = plan.placed[0];
  const queue: Tile[] = [[col + start.start![0], row + start.start![1]]];
  const seen = new Set(queue.map(String));
  for (const [c, r] of queue) {
    for (const [dc, dr] of Object.values(STEP)) {
      const key = String([c + dc, r + dr]);
      if (seen.has(key) || !open(c + dc, r + dr)) continue;
      seen.add(key);
      queue.push([c + dc, r + dr]);
    }
  }
  const missing: string[] = [];
  for (const { piece, col: pc, row: pr } of plan.placed) {
    const need = (what: string, c: number, r: number) => {
      if (!seen.has(String([pc + c, pr + r]))) missing.push(`${piece.name}: ${what}`);
    };
    piece.packs.forEach(([c, r], i) => need(`pack ${i + 1}`, c, r));
    if (piece.door) need('door', piece.door[0], piece.door[1] + 1);
    if (piece.merchant) need('merchant', piece.merchant[0], piece.merchant[1]);
    // Rewards are used from the tile in front.
    if (piece.reward) need(piece.reward[0], piece.reward[1], piece.reward[2] + 1);
  }
  return missing;
}

/** Joins pieces into an area where everything can be reached. */
export function planArea(seed: number, theme: BiomeId = 'crypt', options?: PlanOptions & { minFloor?: number }): AreaPlan {
  const rnd = seededRandom(seed);
  const minFloor = options?.minFloor ?? MIN_FLOOR;
  for (let attempt = 0; attempt < 500; attempt++) {
    const plan = tryPlan(seed, theme, rnd, options);
    if (!plan) continue;
    const floor = plan.map.join('').split('').filter((ch) => WALKED.test(ch)).length;
    if (floor >= minFloor && findUnreachable(plan).length === 0) return plan;
  }
  throw new Error(`No ${theme} area fits seed ${seed}`);
}

const AREA_NAMES: Record<BiomeId, string> = { crypt: 'Crypt Depths', catacombs: 'Drowned Depths', sanctum: 'Burning Depths' };

function makeProp(kind: Prop['kind'], col: number, row: number): Prop {
  const fixed = kind === 'torch' || kind === 'shrine' || kind === 'merchant';
  return {
    id: allocId(),
    kind,
    x: col * TILE_SIZE + 8,
    y: row * TILE_SIZE + 8,
    radius: kind === 'shrine' || kind === 'merchant' ? 10 : kind === 'barrel' ? 7 : 6,
    hp: fixed ? 999 : 1,
    destructible: !fixed,
  };
}

/** A whole floor to explore in one go, ending at the boss door. */
export function generateArea(
  floor: number,
  ascension: number,
  players = 1,
  seed = Math.floor(Math.random() * 1e6),
  kind: MissionKind = 'descent',
  modifiers: readonly GateModifierId[] = []
): GeneratedRoom {
  const descentInfo = kind === 'descent' ? getDescentFloor(floor) : undefined;
  const biome = descentInfo ? descentInfo.biome : getBiomeForFloor(floor);
  const plan = planArea(
    seed,
    biome,
    descentInfo
      ? {
          maxPaths: DESCENT.pathCount,
          sides: descentInfo.vaultBonus ? DESCENT.vaultSideCount : DESCENT.sideCount,
          minFloor: DESCENT.minFloorTiles,
        }
      : undefined
  );
  const rnd = seededRandom(seed + 1);
  const { tiles, scenery } = placeAll(plan);
  const floorVariants = plan.map.map((row) =>
    [...row].map((ch) => {
      const roll = rnd();
      return FLOOR_CHARS[ch] ?? (roll < 0.44 ? 0 : roll < 0.78 ? 1 : roll < 0.87 ? 2 : roll < 0.93 ? 3 : roll < 0.97 ? 4 : 5);
    })
  );

  const hazards: FloorHazard[] = [];
  tiles.forEach((row, r) =>
    row.forEach((t, c) => {
      if (t !== 'spike') return;
      row[c] = 'floor';
      hazards.push({ id: allocId(), col: c, row: r, x: c * TILE_SIZE + 8, y: r * TILE_SIZE + 8, kind: 'spike', state: 'idle', timer: 1.2 + (hazards.length % 3) * 0.75 });
    })
  );

  const props: Prop[] = [];
  const rewards: AreaInfo['rewards'] = [];
  let start = { x: 0, y: 0 };
  const doors: RoomState['doors'] = [];
  for (const { piece, col, row } of plan.placed) {
    for (const [kind, c, r] of piece.props) {
      const prop = makeProp(kind, col + c, row + r);
      if (kind === 'torch') Object.assign(prop, { lit: piece.role === 'start', turretTimer: 0.4 + rnd() * 0.8 });
      props.push(prop);
    }
    if (piece.start) start = { x: (col + piece.start[0]) * TILE_SIZE + 8, y: (row + piece.start[1]) * TILE_SIZE + 8 };
    if (piece.door) {
      const rect = { x: (col + piece.door[0]) * TILE_SIZE, y: (row + piece.door[1]) * TILE_SIZE, w: TILE_SIZE * 2, h: TILE_SIZE };
      doors.push({ rect, roomType: 'boss', label: kind === 'survive' ? 'SEALED' : 'BOSS', accent: PALETTE.EMBER_BRIGHT });
    }
    if (piece.merchant) props.push(makeProp('merchant', col + piece.merchant[0], row + piece.merchant[1]));
    if (piece.reward) {
      const [rk, c, r] = piece.reward;
      const x = (col + c + rewardWidth(piece) / 2) * TILE_SIZE;
      // Last Stand has risky shrines of its own now: the old shrine prop and its map dot go there.
      if (!(kind === 'survive' && rk === 'shrine')) {
        rewards.push({ kind: rk, x, y: (row + r) * TILE_SIZE + 8 });
        if (rk === 'shrine') props.push({ ...makeProp('shrine', col + c, row + r), used: false });
      }
      const tomb = scenery.find((s) => s.x === x && Math.floor(s.y / TILE_SIZE) === row + r);
      if (rk === 'tomb' && tomb) tomb.reward = true;
    }
  }

  const area: AreaInfo = {
    seed,
    start,
    pieces: plan.placed.map(({ piece, col, row, mirrored }) => ({ name: piece.name, col, row, mirrored, side: piece.role === 'side' })),
    rewards,
    nests: plan.placed.flatMap(({ piece, col, row }) => piece.packs.map(([c, r]): Tile => [col + c, row + r])),
  };
  const room: RoomState = {
    floor,
    // The boss comes next, as it does after a floor's third room.
    roomIndex: 2,
    biome,
    biomeName: descentInfo ? descentInfo.name : BIOMES[biome].name,
    roomType: 'combat',
    isBossRoom: false,
    templateName: descentInfo ? descentInfo.name : AREA_NAMES[biome],
    cols: plan.cols,
    rows: plan.rows,
    tileSize: TILE_SIZE,
    worldW: plan.cols * TILE_SIZE,
    worldH: plan.rows * TILE_SIZE,
    tiles,
    hazards,
    floorVariants,
    obstacles: [],
    scenery,
    waves: [],
    doors,
    gateLocked: kind !== 'descent',
    cleared: false,
    bossRewardGiven: false,
    bossName: '',
    shrineUsed: false,
    merchantItems: [],
    cursedRewardPending: false,
    area,
  };
  // In a last stand nobody sleeps here: they rise around the heroes instead.
  if (kind === 'survive') return { room: { ...room, mission: { kind, marks: [] } }, props, enemies: [] };
  // Missions start heroes from nothing wherever they are, so strength goes by how far in a pack is.
  const last = plan.placed.length - 1;
  const { enemies, stages } = layHordes(plan, biome, tiles, props, rnd, (stage) => (kind === 'hunt' ? 1 + (stage / last) * 0.8 : floor + (stage / last) * 0.5), ascension, players, kind, modifiers);
  if (kind === 'hunt') {
    pickSealBearers(enemies, stages);
    room.mission = { kind, marks: enemies.filter((e) => e.champion).map(({ x, y }) => ({ x, y })) };
  }
  return { room, props, enemies };
}

/** `?seed=7` in the address makes every run build the same areas. */
export function readAreaSeed(): number | undefined {
  const seed = new URLSearchParams(location.search).get('seed');
  return seed && Number.isFinite(Number(seed)) ? Number(seed) : undefined;
}
