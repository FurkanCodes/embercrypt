import type { Find, FindKind } from '../missions';
import { drawStanding } from './emberLooks';
import type { SolidPropPool } from './solidProps';
import type { ShaderVfxPool } from './vfxPool';
import type { VfxDynamicLight } from './vfxRecipes';

/** Each one's colour on the map, the arrow and its label. */
export const FIND_COLORS: Record<FindKind, string> = { chest: '#ffd166', altar: '#ff8a3d', shrine: '#c08bff' };

/** Small pictures for the map and the arrow. `#` is the find's colour, `o` white, `x` dark. */
const ICONS: Record<FindKind, string[]> = {
  chest: ['.......', '.#####.', '#######', 'xxxoxxx', '###o###', '#######', '#######'],
  altar: ['...#...', '..##...', '..###..', '.##o##.', '.#ooo#.', 'x.###.x', '.xxxxx.'],
  shrine: ['#.....#', '##...##', '.#####.', '.#x#x#.', '.##x##.', '..###..', '..#.#..'],
};

/** Draws a find's picture centred on a spot, with a dark edge so it shows over anything. */
export function drawFindIcon(ctx: CanvasRenderingContext2D, kind: FindKind, cx: number, cy: number, size: number): void {
  const rows = ICONS[kind];
  const cell = size / rows.length;
  const paint = (dx: number, dy: number, color?: string) =>
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] === '.') continue;
        ctx.fillStyle = color ?? (row[c] === 'o' ? '#fffbe6' : row[c] === 'x' ? '#2a1530' : FIND_COLORS[kind]);
        ctx.fillRect(cx - size / 2 + c * cell + dx, cy - size / 2 + r * cell + dy, cell * 1.08, cell * 1.08);
      }
    });
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) paint(dx * cell, dy * cell, '#07050c');
  paint(0, 0);
}

/** Seconds a chest's lid takes to swing up. */
const LID_SEC = 0.28;

/** Draws what there is to find in a last stand: the models, and the fire on them. */
export class FindLooks {
  /** When each was first seen taken, so guests get the lid's swing too. */
  private readonly takenAt = new Map<number, number>();

  public draw(finds: readonly Find[], solids: SolidPropPool, pool: ShaderVfxPool, lights: VfxDynamicLight[], time: number, gold: number): void {
    for (const id of this.takenAt.keys()) if (!finds.some((f) => f.id === id && f.taken)) this.takenAt.delete(id);
    for (const f of finds) {
      if (f.taken && !this.takenAt.has(f.id)) this.takenAt.set(f.id, time);
      const since = f.taken ? time - this.takenAt.get(f.id)! : -1;
      if (f.kind === 'chest') this.chest(f, since, solids, pool, lights, time, gold);
      else if (f.kind === 'altar') this.altar(f, solids, pool, lights, time);
      else this.shrine(f, solids, pool, lights, time);
    }
  }

  private chest(f: Find, since: number, solids: SolidPropPool, pool: ShaderVfxPool, lights: VfxDynamicLight[], time: number, gold: number): void {
    // It overshoots and settles back.
    const t = Math.min(1, Math.max(0, since) / LID_SEC);
    const open = since < 0 ? 0 : t < 0.7 ? (t / 0.7) * 1.15 : 1.15 - 0.15 * ((t - 0.7) / 0.3);
    solids.add('find_chest', f.x, f.y);
    solids.addPosed('find_lid', f.x, 10.5, f.y - 6.5, [-1.75 * open, 0, 0]);
    if (f.taken) return;
    // It only glitters for a hero who can pay.
    if (gold >= (f.cost ?? 0)) drawStanding(pool, 'chest_glint', f.x, f.y, time, { lights });
    if (f.progress > 0) drawStanding(pool, 'chest_dial', f.x, f.y, time, { change: { hold: f.progress } });
  }

  private altar(f: Find, solids: SolidPropPool, pool: ShaderVfxPool, lights: VfxDynamicLight[], time: number): void {
    solids.add('find_altar', f.x, f.y);
    const full = f.taken ? 1 : f.progress;
    drawStanding(pool, 'altar_flame', f.x, f.y, time, { change: { hold: full }, lights });
    if (!f.taken) drawStanding(pool, 'altar_dial', f.x, f.y, time, { change: { hold: full } });
  }

  private shrine(f: Find, solids: SolidPropPool, pool: ShaderVfxPool, lights: VfxDynamicLight[], time: number): void {
    solids.add('find_shrine', f.x, f.y);
    if (f.taken) return;
    drawStanding(pool, 'shrine_haze', f.x, f.y, time, { lights });
    if (f.progress > 0) drawStanding(pool, 'shrine_dial', f.x, f.y, time, { change: { hold: f.progress } });
  }
}
