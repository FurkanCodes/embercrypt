import type { AreaPlan } from './areas';
import { createEnemy, TILE_SIZE } from './rooms';
import type { BiomeId, Enemy, EnemyKind, Prop, TileKind } from './types';

/** Monsters in one area, for 1 to 4 players. */
const TOTALS = [220, 280, 340, 400];
const PACK_SIZE = 16;
const MIN_PACK = 8;
const MAX_PACK = 24;
/** From this size on a pack has two leaders. */
const TWO_LEADERS = 13;
/** This share of a pack takes a few hits. */
const SOLDIER_SHARE = 0.32;
/** How far a pack spreads from its spot, in tiles. */
const PACK_REACH = 7;
/** Kept clear around the start, the door and the merchant, in tiles. */
const START_CLEAR = 16;
const DOOR_CLEAR = 6;

/** The many that die in one hit, and the leaders among them. Leaders get nastier along the way. */
const HORDES: Record<BiomeId, { weak: EnemyKind[]; leaders: EnemyKind[] }> = {
  crypt: { weak: ['skeleton', 'slime', 'skeleton', 'slime', 'mini_slime'], leaders: ['skeleton', 'slime', 'brute', 'skeleton', 'brute'] },
  catacombs: { weak: ['slime', 'skeleton', 'mini_slime', 'shade'], leaders: ['slime', 'shade', 'brute', 'skeleton', 'brute'] },
  sanctum: { weak: ['imp', 'skeleton', 'shade', 'skeleton'], leaders: ['skeleton', 'brute', 'imp', 'shade', 'brute'] },
};

const RUSH_SPEED: Record<EnemyKind, number> = { slime: 46, mini_slime: 60, skeleton: 50, imp: 56, shade: 58, brute: 36, boss: 0 };

export function hordeTotal(players: number): number {
  return TOTALS[Math.max(1, Math.min(4, players)) - 1];
}

interface Spot {
  stage: number;
  col: number;
  row: number;
  weight: number;
  size: number;
}

/** Picks which of the area's pack spots to fill and how big each pack is. */
function sharePacks(plan: AreaPlan, total: number, rnd: () => number): Spot[] {
  const ranked = plan.placed.flatMap(({ piece, col, row }, stage) =>
    [...piece.packs]
      .sort((a, b) => b[2] - a[2])
      .map(([c, r, count], rank) => ({ rank, spot: { stage, col: col + c, row: row + r, weight: count * (0.75 + rnd() * 0.5), size: MIN_PACK } }))
  );
  // Every piece gets one pack before any gets its second.
  ranked.sort((a, b) => a.rank - b.rank || b.spot.weight - a.spot.weight);
  const spots = ranked.slice(0, Math.round(total / PACK_SIZE)).map((r) => r.spot);
  let left = total - spots.length * MIN_PACK;
  // The first pack a hero meets stays small.
  const growing = spots.filter((s) => s.stage > 0);
  while (left > 0) {
    const room = growing.filter((s) => s.size < MAX_PACK);
    if (!room.length) break;
    const neediest = room.reduce((a, b) => (a.size / a.weight <= b.size / b.weight ? a : b));
    neediest.size++;
    left--;
  }
  return spots.sort((a, b) => a.stage - b.stage);
}

/** Fills an area with sleeping packs: a crowd of weak monsters around one or two tough ones. */
export function layHordes(
  plan: AreaPlan,
  theme: BiomeId,
  tiles: TileKind[][],
  props: Prop[],
  rnd: () => number,
  floor: number,
  ascension: number,
  players: number
): Enemy[] {
  const { weak, leaders } = HORDES[theme];
  const coopHpScale = 1 + (players - 1) * 0.45;
  // Relics make heroes stronger all run long, so health climbs to keep up.
  const ascHp = 1 + ascension * 0.15;
  const weakHp = Math.round((6 + (floor - 1) * 4.5) * ascHp);
  const soldierHp = Math.round((30 + (floor - 1) * 26) * ascHp * (1 + (players - 1) * 0.15));
  const leaderHp = 1 + (floor - 1) * 0.3;

  const keepClear: [col: number, row: number, tiles: number][] = [];
  for (const { piece, col, row } of plan.placed) {
    if (piece.start) keepClear.push([col + piece.start[0], row + piece.start[1], START_CLEAR]);
    if (piece.door) keepClear.push([col + piece.door[0], row + piece.door[1], DOOR_CLEAR]);
    if (piece.merchant) keepClear.push([col + piece.merchant[0], row + piece.merchant[1], DOOR_CLEAR]);
  }
  const taken = new Set<number>();
  const at = (c: number, r: number) => r * plan.cols + c;
  const isFloor = (c: number, r: number) => tiles[r]?.[c] === 'floor' && plan.map[r][c] !== 'l';
  const isFree = (c: number, r: number) =>
    !taken.has(at(c, r)) &&
    !keepClear.some(([kc, kr, n]) => Math.abs(kc - c) + Math.abs(kr - r) < n) &&
    !props.some((p) => Math.hypot(p.x - c * TILE_SIZE - 8, p.y - r * TILE_SIZE - 8) < 14);

  /** Free tiles around a spot that can be walked to from it, nearest first. */
  const around = (col: number, row: number): [number, number][] => {
    const queue: [number, number, number][] = [[col, row, 0]];
    const seen = new Set([at(col, row)]);
    for (const [c, r, n] of queue) {
      if (n >= PACK_REACH) continue;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const key = at(c + dc, r + dr);
        if (seen.has(key) || !isFloor(c + dc, r + dr)) continue;
        seen.add(key);
        queue.push([c + dc, r + dr, n + 1]);
      }
    }
    return queue.filter(([c, r]) => isFree(c, r)).map(([c, r]) => [c, r]);
  };

  const enemies: Enemy[] = [];
  /** Those a cramped spot had no room for; later packs take them in. */
  let owed = 0;
  sharePacks(plan, hordeTotal(players), rnd).forEach((spot, i) => {
    const size = Math.min(MAX_PACK, spot.size + owed);
    const free = around(spot.col, spot.row);
    // A loose crowd, not a block: skip some tiles, and come back for them only if needed.
    const loose = free.filter(() => rnd() < 0.5);
    const places = [...loose, ...free.filter((t) => !loose.includes(t))].slice(0, size);
    owed += spot.size - places.length;

    const leaderCount = places.length >= TWO_LEADERS ? 2 : 1;
    const casters = floor === 1 && spot.stage < 2 ? 0 : 1 + (places.length >= TWO_LEADERS && rnd() < 0.5 ? 1 : 0);
    const main = weak[i % weak.length];
    const other = weak[(i + 1 + Math.floor(rnd() * (weak.length - 1))) % weak.length];
    places.forEach(([c, r], n) => {
      taken.add(at(c, r));
      const leads = n < leaderCount;
      const casts = !leads && n < leaderCount + casters;
      const soldier = !leads && !casts && rnd() < SOLDIER_SHARE;
      const kind = leads ? leaders[(spot.stage + n) % leaders.length] : casts ? 'imp' : rnd() < 0.7 ? main : other;
      const pos = { x: c * TILE_SIZE + 8 + (rnd() - 0.5) * 4, y: r * TILE_SIZE + 8 + (rnd() - 0.5) * 4 };
      const enemy = createEnemy(kind, floor, tiles, enemies, pos, ascension, coopHpScale);
      if (!enemy) return;
      Object.assign(enemy, { state: 'chase', asleep: true, pack: i + 1, facing: rnd() < 0.5 ? 1 : -1 });
      if (leads) {
        enemy.elite = true;
        enemy.hp = enemy.maxHp = Math.round(enemy.hp * (kind === 'brute' ? 2.2 : 3.2) * leaderHp);
        enemy.xpValue = 14 + floor;
        enemy.scoreValue *= 2;
      } else {
        if (soldier) enemy.soldier = true;
        else enemy.minor = true;
        enemy.rushes = !casts;
        enemy.hp = enemy.maxHp = soldier ? soldierHp : weakHp;
        enemy.xpValue = casts || soldier ? 4 : 2;
        enemy.scoreValue = casts || soldier ? 25 : 12;
        if (!casts) enemy.speed = RUSH_SPEED[kind] * (0.82 + rnd() * 0.36);
      }
      enemies.push(enemy);
    });
  });
  return enemies;
}
