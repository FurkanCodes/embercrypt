import { TILE_SIZE } from '../rooms';
import { CORNERS, CUT } from '../hd2d/areaShape';
import { Rect, RoomState } from '../types';
import { clamp } from './helpers';

/** Big areas have gaps one tile wide, and everyone fits through them. */
export function bodyRadius(room: RoomState, radius: number): number {
  return room.area ? Math.min(radius, 7) : radius;
}

export function moveCircleWithCollisions(
  room: RoomState,
  entity: { x: number; y: number; radius: number },
  dx: number,
  dy: number,
  allowNorthDoors: boolean,
  allowChasm = false
): void {
  const { radius } = entity;
  entity.radius = bodyRadius(room, radius);
  entity.x += dx;
  resolveObstacles(room, entity, allowNorthDoors, allowChasm);
  entity.y += dy;
  resolveObstacles(room, entity, allowNorthDoors, allowChasm);
  entity.radius = radius;
}

export function resolveObstacles(
  room: RoomState,
  entity: { x: number; y: number; radius: number },
  allowNorthDoors: boolean,
  allowChasm = false
): void {
  const minC = Math.max(0, Math.floor((entity.x - entity.radius) / TILE_SIZE) - 1);
  const maxC = Math.min(room.cols - 1, Math.floor((entity.x + entity.radius) / TILE_SIZE) + 1);
  const minR = Math.max(0, Math.floor((entity.y - entity.radius) / TILE_SIZE) - 1);
  const maxR = Math.min(room.rows - 1, Math.floor((entity.y + entity.radius) / TILE_SIZE) + 1);

  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const t = room.tiles[r]?.[c];
      const blocks = t === 'wall' || t === 'pillar' || t === 'block' || (t === 'chasm' && !allowChasm);
      if (blocks) {
        pushCircleOutOfRect(entity, {
          x: c * TILE_SIZE,
          y: r * TILE_SIZE,
          w: TILE_SIZE,
          h: TILE_SIZE,
        });
      } else if (room.area) {
        pushOffSlants(room, entity, c, r, allowChasm);
      }
    }
  }
  if (!allowNorthDoors) {
    for (const d of room.doors) {
      pushCircleOutOfRect(entity, d.rect);
    }
  }
  entity.x = clamp(entity.x, 16 + entity.radius, room.worldW - 16 - entity.radius);
  const inDoorway =
    allowNorthDoors &&
    room.doors.some((d) => entity.x >= d.rect.x + 2 && entity.x <= d.rect.x + d.rect.w - 2);
  entity.y = clamp(entity.y, inDoorway ? 4 : 16 + entity.radius, room.worldH - 16 - entity.radius);
}

/** Areas slant the inner corners of their walls and cut the outer corners off their ledges. */
function pushOffSlants(
  room: RoomState,
  entity: { x: number; y: number; radius: number },
  c: number,
  r: number,
  allowChasm: boolean
): void {
  for (const [dc, dr] of CORNERS) {
    const side = room.tiles[r][c + dc];
    if (side !== room.tiles[r + dr]?.[c]) continue;
    const solid = side === 'wall' ? room.tiles[r + dr][c + dc] === 'wall' : side === 'chasm' && !allowChasm;
    if (!solid) continue;
    // How far the entity is from the corner along each side; the slant is where they add up to CUT.
    const fromX = (c + (dc > 0 ? 1 : 0)) * TILE_SIZE - entity.x;
    const fromY = (r + (dr > 0 ? 1 : 0)) * TILE_SIZE - entity.y;
    const ax = fromX * dc;
    const ay = fromY * dr;
    if (ax < 0 || ay < 0 || ax > TILE_SIZE || ay > TILE_SIZE) continue;
    const overlap = entity.radius - (ax + ay - CUT) * Math.SQRT1_2;
    if (overlap <= 0) continue;
    entity.x -= dc * overlap * Math.SQRT1_2;
    entity.y -= dr * overlap * Math.SQRT1_2;
  }
}

export function pushCircleOutOfRect(
  entity: { x: number; y: number; radius: number },
  r: Rect
): void {
  const cx = clamp(entity.x, r.x, r.x + r.w);
  const cy = clamp(entity.y, r.y, r.y + r.h);
  const dx = entity.x - cx;
  const dy = entity.y - cy;
  const distSq = dx * dx + dy * dy;
  if (distSq >= entity.radius * entity.radius) return;

  const dist = Math.sqrt(distSq);
  if (dist > 0.0001) {
    const overlap = entity.radius - dist;
    entity.x += (dx / dist) * overlap;
    entity.y += (dy / dist) * overlap;
  } else {
    const leftPen = entity.x - r.x;
    const rightPen = r.x + r.w - entity.x;
    const topPen = entity.y - r.y;
    const botPen = r.y + r.h - entity.y;
    const minPen = Math.min(leftPen, rightPen, topPen, botPen);
    if (minPen === leftPen) entity.x = r.x - entity.radius;
    else if (minPen === rightPen) entity.x = r.x + r.w + entity.radius;
    else if (minPen === topPen) entity.y = r.y - entity.radius;
    else entity.y = r.y + r.h + entity.radius;
  }
}

export function findHitObstacle(room: RoomState, x: number, y: number, radius: number): Rect | null {
  const check = (r: Rect) => {
    const cx = clamp(x, r.x, r.x + r.w);
    const cy = clamp(y, r.y, r.y + r.h);
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy < radius * radius;
  };
  const minC = Math.max(0, Math.floor((x - radius) / TILE_SIZE) - 1);
  const maxC = Math.min(room.cols - 1, Math.floor((x + radius) / TILE_SIZE) + 1);
  const minR = Math.max(0, Math.floor((y - radius) / TILE_SIZE) - 1);
  const maxR = Math.min(room.rows - 1, Math.floor((y + radius) / TILE_SIZE) + 1);
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const t = room.tiles[r]?.[c];
      if (t === 'wall' || t === 'pillar') {
        const rect = { x: c * TILE_SIZE, y: r * TILE_SIZE, w: TILE_SIZE, h: TILE_SIZE };
        if (check(rect)) return rect;
      }
    }
  }
  for (const d of room.doors) {
    if (check(d.rect)) return d.rect;
  }
  return null;
}

/**
 * Merges contiguous interior `pillar` and interior `wall` tiles into minimal
 * axis-aligned rectangles for fast 2D raycast shadow extrusion. Outer border walls
 * are excluded so the perimeter stays cleanly framed.
 */
export function extractShadowOccluders(room: RoomState): Rect[] {
  const rows = room.rows;
  const cols = room.cols;
  const visited: boolean[][] = Array.from({ length: rows }, () => new Array<boolean>(cols).fill(false));
  const rects: Rect[] = [];

  const isOccluder = (r: number, c: number): boolean => {
    if (r <= 0 || r >= rows - 1 || c <= 0 || c >= cols - 1) return false;
    const t = room.tiles[r]?.[c];
    return t === 'pillar' || t === 'wall';
  };

  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      if (visited[r][c] || !isOccluder(r, c)) continue;

      let w = 1;
      while (c + w < cols - 1 && !visited[r][c + w] && isOccluder(r, c + w)) {
        w++;
      }

      let h = 1;
      outer: while (r + h < rows - 1) {
        for (let k = 0; k < w; k++) {
          if (visited[r + h][c + k] || !isOccluder(r + h, c + k)) {
            break outer;
          }
        }
        h++;
      }

      for (let dr = 0; dr < h; dr++) {
        for (let dc = 0; dc < w; dc++) {
          visited[r + dr][c + dc] = true;
        }
      }

      rects.push({
        x: c * TILE_SIZE,
        y: r * TILE_SIZE,
        w: w * TILE_SIZE,
        h: h * TILE_SIZE,
      });
    }
  }

  return rects;
}
