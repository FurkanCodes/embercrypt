import type { GameEngine } from '../engine';
import { PALETTE } from '../palette';
import { TILE_SIZE } from '../rooms';

/** The most room the map may take on the HUD. */
const MAX_W = 88;
const MAX_H = 68;
/** How far a hero sees, in tiles. */
const SIGHT_COLS = 14;
const SIGHT_ROWS = 10;

/** The map of a big area, which fills in as the hero explores. */
export class AreaMap {
  private readonly canvas = document.createElement('canvas');
  private seen = new Uint8Array(0);
  private room = -1;
  private lastTile = -1;

  private sees(col: number, row: number, cols: number): boolean {
    return this.seen[Math.floor(row) * cols + Math.floor(col)] === 1;
  }

  private explore(engine: GameEngine, full: HTMLCanvasElement): void {
    const { cols, rows } = engine.room;
    if (this.room !== engine.roomsEntered) {
      this.room = engine.roomsEntered;
      this.lastTile = -1;
      this.canvas.width = cols;
      this.canvas.height = rows;
      this.seen = new Uint8Array(cols * rows);
    }
    const c = Math.floor(engine.player.x / TILE_SIZE);
    const r = Math.floor(engine.player.y / TILE_SIZE);
    if (this.lastTile === r * cols + c) return;
    this.lastTile = r * cols + c;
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
  ): void {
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
    for (const pl of engine.players) dot(pl.x, pl.y, pl.id === engine.localPlayerId ? '#ffffff' : pl.accentColor, 2.4);
  }
}
