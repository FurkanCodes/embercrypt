import { TILE_SIZE } from '../rooms';
import type { RoomState } from '../types';
import { bodyRadius } from './collision';
import { blocksGroundPath } from './groundDamage';

interface Walker {
  x: number;
  y: number;
  radius: number;
}

/** How many tiles ahead a walker looks to cut corners. */
const LOOK_AHEAD = 8;
const HALF = TILE_SIZE / 2;

/** Steps to a target from every tile, shared by everyone chasing it. */
const fields = new Map<string, { steps: Int16Array; age: number }>();
/** A field is good for this many frames; after that, something may have been broken open. */
const FIELD_FRAMES = 12;
/** Old fields, to use again: an area's are too big to throw away all the time. */
const spare: Int16Array[] = [];
let fieldsRoom: RoomState | null = null;
let fieldsTiles: RoomState['tiles'] | null = null;
/** How far a field reaches in a big area. Ordinary rooms are searched whole. */
const AREA_STEPS = 56;

/** Call once a frame. */
export function resetPaths(room: RoomState): void {
  const moved = room !== fieldsRoom || room.tiles !== fieldsTiles || !room.area;
  fieldsRoom = room;
  fieldsTiles = room.tiles;
  for (const [key, field] of fields) {
    if (!moved && ++field.age < FIELD_FRAMES) continue;
    if (spare.length < 12) spare.push(field.steps);
    fields.delete(key);
  }
}

/** A walker's distance in tiles to a point, or -1 if there is no way there or it is too far. */
export function stepsTo(room: RoomState, from: { x: number; y: number }, x: number, y: number): number {
  const field = getField(room, Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE), false, false);
  return field[Math.floor(from.y / TILE_SIZE) * room.cols + Math.floor(from.x / TILE_SIZE)] ?? -1;
}

/** Every tile between two walking distances from a point. */
export function tilesBySteps(room: RoomState, x: number, y: number, min: number, max: number): [col: number, row: number][] {
  const field = getField(room, Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE), false, false);
  const out: [number, number][] = [];
  field.forEach((n, i) => n >= min && n <= max && out.push([i % room.cols, Math.floor(i / room.cols)]));
  return out;
}

function isSolid(room: RoomState, c: number, r: number, flies: boolean): boolean {
  // Row 0 holds the doors, which enemies can't use.
  if (r < 1 || c < 1 || r >= room.rows - 1 || c >= room.cols - 1) return true;
  const t = room.tiles[r][c];
  return t === 'wall' || t === 'pillar' || t === 'block' || (!flies && (t === 'chasm' || blocksGroundPath(room, c, r)));
}

/** Whether a walker could go straight to a point. */
export function isClear(room: RoomState, from: Walker, x: number, y: number, flies: boolean): boolean {
  const dx = x - from.x;
  const dy = y - from.y;
  const dist = Math.hypot(dx, dy);
  const reach = bodyRadius(room, from.radius) - 1;
  for (let d = HALF; d < dist; d += HALF) {
    const px = from.x + (dx / dist) * d;
    const py = from.y + (dy / dist) * d;
    // Its corners, and its middle: a big one's corners can straddle a tile.
    for (let i = 0; i < 5; i++) {
      const cx = i === 4 ? px : px + (i & 1 ? reach : -reach);
      const cy = i === 4 ? py : py + (i & 2 ? reach : -reach);
      if (isSolid(room, Math.floor(cx / TILE_SIZE), Math.floor(cy / TILE_SIZE), flies)) return false;
    }
  }
  return true;
}

function getField(room: RoomState, tc: number, tr: number, flies: boolean, wide: boolean): Int16Array {
  const key = `${tc},${tr},${flies},${wide}`;
  const known = fields.get(key);
  if (known) return known.steps;

  const size = room.cols * room.rows;
  let steps = spare.pop();
  if (steps?.length !== size) steps = new Int16Array(size);
  steps.fill(-1);
  const limit = room.area ? AREA_STEPS : Infinity;
  const queue: number[] = [];
  const fits = (c: number, r: number) =>
    !isSolid(room, c, r, flies) &&
    !(
      wide &&
      (isSolid(room, c - 1, r, flies) ||
        isSolid(room, c + 1, r, flies) ||
        isSolid(room, c, r - 1, flies) ||
        isSolid(room, c, r + 1, flies))
    );
  const found = steps;
  const visit = (c: number, r: number, n: number) => {
    const i = r * room.cols + c;
    if (found[i] >= 0) return;
    found[i] = n;
    queue.push(i);
  };
  visit(tc, tr, 0);
  // A wide walker can still close in on someone standing in a gap it can't enter.
  for (let r = tr - 1; r <= tr + 1; r++) {
    for (let c = tc - 1; c <= tc + 1; c++) if (!isSolid(room, c, r, flies)) visit(c, r, 1);
  }
  for (let head = 0; head < queue.length; head++) {
    const c = queue[head] % room.cols;
    const r = Math.floor(queue[head] / room.cols);
    const n = steps[queue[head]] + 1;
    if (n > limit) break;
    if (fits(c + 1, r)) visit(c + 1, r, n);
    if (fits(c - 1, r)) visit(c - 1, r, n);
    if (fits(c, r + 1)) visit(c, r + 1, n);
    if (fits(c, r - 1)) visit(c, r - 1, n);
  }
  fields.set(key, { steps, age: 0 });
  return steps;
}

/** The direction to walk to reach a point: straight there if nothing is in the way, otherwise around it. */
export function headToward(room: RoomState, walker: Walker, x: number, y: number, flies = false): [number, number] {
  let goalX = x;
  let goalY = y;
  if (!isClear(room, walker, x, y, flies)) {
    const tc = Math.floor(x / TILE_SIZE);
    const tr = Math.floor(y / TILE_SIZE);
    let c = Math.floor(walker.x / TILE_SIZE);
    let r = Math.floor(walker.y / TILE_SIZE);
    const steps = getField(room, tc, tr, flies, bodyRadius(room, walker.radius) > HALF);
    for (let i = 0; i < LOOK_AHEAD; i++) {
      const here = steps[r * room.cols + c];
      let best = here < 0 ? Infinity : here;
      let nextC = c;
      let nextR = r;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const n = steps[(r + dr) * room.cols + c + dc];
          if (n === undefined || n < 0 || n >= best) continue;
          // No squeezing diagonally past a corner.
          if (dr && dc && (isSolid(room, c + dc, r, flies) || isSolid(room, c, r + dr, flies))) continue;
          best = n;
          nextC = c + dc;
          nextR = r + dr;
        }
      }
      if (nextC === c && nextR === r) break;
      const px = nextC * TILE_SIZE + HALF;
      const py = nextR * TILE_SIZE + HALF;
      if (i > 0 && !isClear(room, walker, px, py, flies)) break;
      goalX = px;
      goalY = py;
      c = nextC;
      r = nextR;
    }
  }
  const dx = goalX - walker.x;
  const dy = goalY - walker.y;
  const dist = Math.max(0.001, Math.hypot(dx, dy));
  return [dx / dist, dy / dist];
}
