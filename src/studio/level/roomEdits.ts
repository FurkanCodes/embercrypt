import type { Cell, LevelKit, LevelRoom, Piece, PieceDef, TileDef } from './levelKit';

export function cloneRoom(room: LevelRoom): LevelRoom {
  return structuredClone(room);
}

/** Changes to one room. They alter the room passed in, so pass a copy. */
export class RoomEdits {
  private readonly tiles: Map<string, TileDef>;
  private readonly pieces: Map<string, PieceDef>;

  constructor(private readonly kit: LevelKit) {
    this.tiles = new Map(kit.tiles.map((t) => [t.code, t]));
    this.pieces = new Map(kit.pieces.map((p) => [p.id, p]));
  }

  public tileAt(room: LevelRoom, [c, r]: Cell): TileDef | undefined {
    return this.tiles.get(room.rows[r]?.[c]);
  }

  public piece(id: string): PieceDef | undefined {
    return this.pieces.get(id);
  }

  public cellsOf([kind, c, r]: Piece): Cell[] {
    return Array.from({ length: this.pieces.get(kind)?.tiles ?? 1 }, (_, i) => [c + i, r]);
  }

  /** The same spot on the other half of the room, for something `width` tiles wide. */
  public mirrorCell([c, r]: Cell, width = 1): Cell {
    return [this.kit.cols - c - width, r];
  }

  /** Why a piece can't stand somewhere, or null if it can. */
  public whyNot(room: LevelRoom, kind: string, at: Cell): string | null {
    const def = this.pieces.get(kind);
    if (!def) return 'This theme has no drawing for that piece';
    const cells = this.cellsOf([kind, ...at]);
    if (cells.some(([c, r]) => c < 0 || r < 0 || c >= this.kit.cols || r >= this.kit.rows)) return 'Outside the room';
    if (def.on === 'anywhere') return null;
    if (cells.some((cell) => this.tileAt(room, cell)?.holds !== def.on)) {
      return def.on === 'wall' ? `${def.label} hangs on a wall` : `${def.label} needs floor under it`;
    }
    const belowIsWall = cells.some(([c, r]) => this.tileAt(room, [c, r + 1])?.holds === 'wall' || r + 1 >= this.kit.rows);
    if (def.on === 'wall' && belowIsWall) return `${def.label} needs a wall you can see the front of`;
    return null;
  }

  public paint(room: LevelRoom, cells: Cell[], code: string): void {
    const rows = room.rows.map((row) => [...row]);
    for (const [c, r] of cells) if (rows[r]?.[c] !== undefined && !this.kit.isLocked(c, r)) rows[r][c] = code;
    room.rows = rows.map((row) => row.join(''));
    // Whatever no longer fits goes with the tile it stood on.
    const fits = (p: Piece) => this.whyNot(room, p[0], [p[1], p[2]]) === null;
    room.scenery = room.scenery.filter(fits);
    room.props = room.props.filter(fits);
    for (const wave of room.waves) wave.spots = wave.spots.filter((spot) => this.tileAt(room, spot)?.holds === 'floor');
  }

  /** Puts a piece down, replacing any other piece in the way. */
  public place(room: LevelRoom, kind: string, at: Cell): void {
    const def = this.pieces.get(kind);
    if (!def || this.whyNot(room, kind, at)) return;
    const cells = this.cellsOf([kind, ...at]);
    const clash = (p: Piece) =>
      (p[0] === kind && p[1] === at[0] && p[2] === at[1]) ||
      (def.on !== 'anywhere' &&
        this.pieces.get(p[0])?.on !== 'anywhere' &&
        this.cellsOf(p).some(([c, r]) => cells.some(([x, y]) => x === c && y === r)));
    room.scenery = room.scenery.filter((p) => !clash(p));
    room.props = room.props.filter((p) => !clash(p));
    room[def.layer].push([kind, ...at]);
  }

  /** The topmost thing on a tile. */
  public find(room: LevelRoom, [c, r]: Cell): Found | null {
    for (let w = room.waves.length - 1; w >= 0; w--) {
      const index = room.waves[w].spots.findIndex(([x, y]) => x === c && y === r);
      if (index >= 0) return { layer: 'spot', wave: w, index };
    }
    for (const layer of ['props', 'scenery'] as const) {
      const covers = (p: Piece) => this.cellsOf(p).some(([x, y]) => x === c && y === r);
      const solid = room[layer].findIndex((p) => covers(p) && this.pieces.get(p[0])?.on !== 'anywhere');
      const index = solid >= 0 ? solid : room[layer].findIndex(covers);
      if (index >= 0) return { layer, index };
    }
    return null;
  }

  public remove(room: LevelRoom, found: Found): void {
    if (found.layer === 'spot') room.waves[found.wave].spots.splice(found.index, 1);
    else room[found.layer].splice(found.index, 1);
  }

  public addSpot(room: LevelRoom, wave: number, at: Cell): void {
    if (this.tileAt(room, at)?.holds !== 'floor') return;
    const spots = room.waves[wave]?.spots;
    if (spots && !spots.some(([c, r]) => c === at[0] && r === at[1])) spots.push(at);
  }
}

export type Found = { layer: 'spot'; wave: number; index: number } | { layer: 'props' | 'scenery'; index: number };
