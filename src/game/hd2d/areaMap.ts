import type { GameEngine } from '../engine';
import { PALETTE } from '../palette';
import { TILE_SIZE } from '../roomSize';
import { drawFindIcon } from './findLooks';

/** The most room the map may take on the HUD. */
const MAX_W = 62;
const MAX_H = 50;
/** How far a hero sees, in tiles. */
const SIGHT_COLS = 14;
const SIGHT_ROWS = 10;

/** The map of a big area, which fills in as the hero explores. */
export class AreaMap {
  private readonly canvas = document.createElement('canvas');
  private seen = new Uint8Array(0);
  private room = -1;
  /** The tile each hero last looked around from. */
  private readonly lastTiles = new Map<string, number>();

  private sees(col: number, row: number, cols: number): boolean {
    return this.seen[Math.floor(row) * cols + Math.floor(col)] === 1;
  }

  private explore(engine: GameEngine, full: HTMLCanvasElement): void {
    const { cols, rows } = engine.room;
    if (this.room !== engine.roomsEntered) {
      this.room = engine.roomsEntered;
      this.lastTiles.clear();
      this.canvas.width = cols;
      this.canvas.height = rows;
      this.seen = new Uint8Array(cols * rows);
    }
    // What one hero finds, the whole party sees.
    for (const pl of engine.players) {
      const c = Math.floor(pl.x / TILE_SIZE);
      const r = Math.floor(pl.y / TILE_SIZE);
      if (this.lastTiles.get(pl.id) === r * cols + c) continue;
      this.lastTiles.set(pl.id, r * cols + c);
      this.reveal(full, c, r, cols, rows);
    }
  }

  private reveal(full: HTMLCanvasElement, c: number, r: number, cols: number, rows: number): void {
    const ctx = this.canvas.getContext('2d')!;
    for (let y = Math.max(0, r - SIGHT_ROWS); y <= Math.min(rows - 1, r + SIGHT_ROWS); y++) {
      const half = Math.round(SIGHT_COLS * Math.sqrt(1 - ((y - r) / (SIGHT_ROWS + 0.5)) ** 2));
      const x0 = Math.max(0, c - half);
      const x1 = Math.min(cols - 1, c + half);
      ctx.clearRect(x0, y, x1 - x0 + 1, 1);
      ctx.drawImage(full, x0, y, x1 - x0 + 1, 1, x0, y, x1 - x0 + 1, 1);
      this.seen.fill(1, y * cols + x0, y * cols + x1 + 1);
    }
  }

  /** Draws it into the top-right corner. `plate` paints the frame behind it. */
  public draw(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    full: HTMLCanvasElement,
    viewW: number,
    plate: (x: number, y: number, w: number, h: number) => void
  ): number {
    this.explore(engine, full);
    const { room } = engine;
    const scale = Math.min(MAX_W / room.cols, MAX_H / room.rows);
    const w = room.cols * scale;
    const h = room.rows * scale;
    const x = viewW - w - 10;
    const y = 6;
    plate(x - 3, y - 3, w + 6, h + 6);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.canvas, x, y, w, h);
    ctx.restore();

    const dot = (wx: number, wy: number, color: string, size: number) => {
      ctx.fillStyle = color;
      ctx.fillRect(x + (wx / TILE_SIZE) * scale - size / 2, y + (wy / TILE_SIZE) * scale - size / 2, size, size);
    };
    const known = (wx: number, wy: number) => this.sees(wx / TILE_SIZE, wy / TILE_SIZE, room.cols);
    for (const reward of room.area?.rewards ?? []) {
      const taken = reward.kind === 'shrine' ? room.shrineUsed : room.scenery.some((s) => s.reward && s.broken);
      if (!taken && known(reward.x, reward.y)) dot(reward.x, reward.y, reward.kind === 'shrine' ? PALETTE.CYAN : PALETTE.GOLD, 3);
    }
    for (const prop of engine.props) if (prop.kind === 'merchant' && known(prop.x, prop.y)) dot(prop.x, prop.y, '#7ee08a', 3);
    for (const { rect } of room.doors) {
      if (known(rect.x, rect.y + rect.h)) dot(rect.x + rect.w / 2, rect.y + rect.h / 2, PALETTE.EMBER_BRIGHT, 3);
    }
    for (const e of engine.enemies) if (!e.asleep && known(e.x, e.y)) dot(e.x, e.y, '#ff6b82', 1.2);
    // Champions show even where nobody has been yet, so there is always somewhere to go.
    const pulse = 3.4 + Math.sin(engine.time * 5) * 0.8;
    for (const mark of room.mission?.marks ?? []) dot(mark.x, mark.y, PALETTE.CRIMSON, pulse);
    // So does what there is to find.
    for (const f of room.mission?.finds ?? []) {
      if (!f.taken) drawFindIcon(ctx, f.kind, x + (f.x / TILE_SIZE) * scale, y + (f.y / TILE_SIZE) * scale, 5.5);
    }
    for (const pl of engine.players) {
      const color = pl.id === engine.localPlayerId ? '#ffffff' : pl.accentColor;
      // A fallen friend blinks, so they can be found.
      const blink = pl.downed && Math.floor(engine.time * 4) % 2 === 0;
      dot(pl.x, pl.y, blink ? PALETTE.CYAN : color, pl.downed ? 4 : 2.4);
    }
    return y + h + 3;
  }
}
