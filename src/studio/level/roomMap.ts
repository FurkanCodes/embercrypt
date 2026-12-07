import { Cell, LevelKit, LevelRoom, Piece, PieceDef, themedTile, TileDef } from './levelKit';

/** One colour per wave, told apart by number as well. */
export const WAVE_COLORS = ['#4deeea', '#ff8c38', '#c77dff', '#7ee081', '#ff949e'];

export interface MapOverlay {
  hover: Cell[];
  hoverBad: boolean;
  ghost: { def: PieceDef; at: Cell }[];
  problems: Cell[];
  activeWave: number | null;
}

/** The flat plan of a room. */
export class RoomMap {
  public readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private readonly pieces: Map<string, PieceDef>;
  /** Tiles by theme, then code. */
  private readonly tiles: Map<string, Map<string, TileDef>>;
  /** Size of a tile in canvas pixels, and where the map starts. */
  private size = 16;
  private left = 0;
  private top = 0;

  constructor(private readonly kit: LevelKit) {
    this.pieces = new Map(kit.pieces.map((p) => [p.id, p]));
    this.tiles = new Map(
      kit.themes.map((theme) => [theme.id, new Map(kit.tiles.map((t) => [t.code, themedTile(t, theme)]))])
    );
  }

  public resize(w: number, h: number): void {
    const ratio = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(w * ratio);
    this.canvas.height = Math.round(h * ratio);
    const margin = 20 * ratio;
    this.size = Math.max(
      4,
      Math.floor(Math.min((this.canvas.width - margin) / this.kit.cols, (this.canvas.height - margin) / this.kit.rows))
    );
    this.left = Math.floor((this.canvas.width - this.size * this.kit.cols) / 2);
    this.top = Math.floor((this.canvas.height - this.size * this.kit.rows) / 2);
  }

  public pick(x: number, y: number): Cell | null {
    const ratio = this.canvas.width / Math.max(1, this.canvas.clientWidth);
    const c = Math.floor((x * ratio - this.left) / this.size);
    const r = Math.floor((y * ratio - this.top) / this.size);
    return c >= 0 && r >= 0 && c < this.kit.cols && r < this.kit.rows ? [c, r] : null;
  }

  public draw(room: LevelRoom, overlay: MapOverlay): void {
    const { ctx, size } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.translate(this.left, this.top);
    ctx.imageSmoothingEnabled = false;
    const tiles = this.tiles.get(room.theme);
    room.rows.forEach((row, r) => [...row].forEach((ch, c) => this.drawTile(tiles?.get(ch), c, r)));

    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let c = 1; c < this.kit.cols; c++) ctx.fillRect(c * size, 0, 1, this.kit.rows * size);
    for (let r = 1; r < this.kit.rows; r++) ctx.fillRect(0, r * size, this.kit.cols * size, 1);
    // The middle, as a guide for lining things up.
    ctx.fillStyle = 'rgba(77, 238, 234, 0.3)';
    ctx.fillRect((this.kit.cols / 2) * size, 0, 1, this.kit.rows * size);

    this.drawMarkers(room);
    for (const piece of [...room.scenery, ...room.props].sort((a, b) => a[2] - b[2])) this.drawPiece(piece);
    this.drawSpots(room, overlay.activeWave);

    ctx.lineWidth = Math.max(2, size / 8);
    ctx.strokeStyle = '#ff5566';
    for (const [c, r] of overlay.problems) ctx.strokeRect(c * size + 1, r * size + 1, size - 2, size - 2);
    ctx.globalAlpha = 0.65;
    for (const { def, at } of overlay.ghost) this.drawPiece([def.id, ...at]);
    ctx.globalAlpha = 1;
    ctx.fillStyle = overlay.hoverBad ? 'rgba(232, 59, 74, 0.45)' : 'rgba(255, 255, 255, 0.28)';
    for (const [c, r] of overlay.hover) ctx.fillRect(c * size, r * size, size, size);
  }

  private drawTile(tile: TileDef | undefined, c: number, r: number): void {
    if (tile) drawTileSwatch(this.ctx, tile, c * this.size, r * this.size, this.size, (c + r) % 2 === 1);
  }

  private drawPiece([kind, c, r]: Piece): void {
    const def = this.pieces.get(kind);
    if (!def) return;
    const k = this.size / def.iconScale;
    const w = def.icon.width * k;
    const h = def.icon.height * k;
    // Stand it on its tile; tall pieces reach up over the ones behind, as in the game.
    this.ctx.drawImage(def.icon, (c + def.tiles / 2) * this.size - w / 2, (r + 1) * this.size - h, w, h);
  }

  private drawMarkers(room: LevelRoom): void {
    const { ctx, size } = this;
    ctx.save();
    ctx.setLineDash([size / 4, size / 4]);
    ctx.strokeStyle = '#d9a441';
    ctx.fillStyle = '#f0d9a0';
    ctx.lineWidth = Math.max(1, size / 12);
    ctx.font = `600 ${Math.max(9, Math.round(size * 0.55))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const m of this.kit.markers(room)) {
      ctx.strokeRect(m.col * size, m.row * size, m.w * size, m.h * size);
      ctx.fillText(m.label, (m.col + m.w / 2) * size, (m.row + m.h / 2) * size);
    }
    ctx.restore();
  }

  private drawSpots(room: LevelRoom, activeWave: number | null): void {
    const { ctx, size } = this;
    ctx.save();
    ctx.font = `700 ${Math.round(size * 0.62)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    room.waves.forEach((wave, w) => {
      ctx.globalAlpha = activeWave === null || activeWave === w ? 1 : 0.35;
      for (const [c, r] of wave.spots) {
        ctx.beginPath();
        ctx.arc((c + 0.5) * size, (r + 0.5) * size, size * 0.46, 0, Math.PI * 2);
        ctx.fillStyle = WAVE_COLORS[w % WAVE_COLORS.length];
        ctx.fill();
        ctx.fillStyle = '#0a0910';
        ctx.fillText(String(w + 1), (c + 0.5) * size, (r + 0.54) * size);
      }
    });
    ctx.restore();
  }
}

/** Also used for the buttons in the panel. */
export function drawTileSwatch(
  ctx: CanvasRenderingContext2D,
  tile: TileDef,
  x: number,
  y: number,
  size: number,
  odd = false
): void {
  const u = size / 8;
  const box = (bx: number, by: number, w: number, h: number) =>
    ctx.fillRect(Math.round(x + bx * u), Math.round(y + by * u), Math.max(1, Math.round(w * u)), Math.max(1, Math.round(h * u)));
  ctx.fillStyle = tile.color;
  ctx.fillRect(x, y, size, size);
  if (odd && !tile.pattern) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.fillRect(x, y, size, size);
  }
  if (!tile.accent) return;
  ctx.fillStyle = tile.accent;
  if (tile.pattern === 'bricks') {
    box(0, 0, 8, 1);
    box(0, 4, 8, 1);
    box(2, 1, 1, 3);
    box(6, 5, 1, 3);
  } else if (tile.pattern === 'dots') {
    box(1, 2, 1, 1);
    box(5, 1, 1, 1);
    box(3, 5, 1, 1);
    box(6, 6, 1, 1);
  } else if (tile.pattern === 'cross') {
    box(1, 1, 6, 6);
    ctx.fillStyle = tile.color;
    box(2, 2, 4, 4);
  } else if (tile.pattern === 'bars') {
    box(0, 1, 8, 1);
    box(0, 6, 8, 1);
  } else if (tile.pattern === 'spikes') {
    for (const [sx, sy] of [[1, 1], [5, 1], [1, 5], [5, 5]]) box(sx, sy, 2, 2);
  } else if (tile.pattern === 'diamond') {
    box(3, 1, 2, 6);
    box(1, 3, 6, 2);
    box(2, 2, 4, 4);
  }
}
