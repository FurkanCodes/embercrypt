/**
 * The line between the Level Designer and a game. The editor only knows these
 * types; a game describes its tiles, pieces and rules in a LevelKit. To use the
 * designer for another game, write another kit.
 */

export type Cell = [col: number, row: number];
export type Piece = [kind: string, col: number, row: number];

export interface LevelWave {
  kinds: string[];
  spots: Cell[];
}

/** The saved room format: plain data, one character per tile. */
export interface LevelRoom {
  name: string;
  theme: string;
  use: string;
  draft?: boolean;
  rows: string[];
  scenery: Piece[];
  props: Piece[];
  waves: LevelWave[];
}

export type PieceLayer = 'scenery' | 'props';

export interface TileDef {
  code: string;
  label: string;
  color: string;
  /** Second colour for a simple pattern, so tiles differ by more than hue. */
  accent?: string;
  pattern?: 'bricks' | 'dots' | 'cross' | 'bars' | 'spikes' | 'diamond';
  /** Stamped as a square this many tiles wide. */
  stamp?: number;
  /** What can stand here. */
  holds: 'floor' | 'wall' | 'nothing';
}

export interface PieceDef {
  id: string;
  label: string;
  layer: PieceLayer;
  /** Tiles across. */
  tiles: number;
  on: 'floor' | 'wall' | 'anywhere';
  icon: HTMLCanvasElement;
  /** Icon pixels per tile on the map. */
  iconScale: number;
}

export interface EnemyDef {
  id: string;
  label: string;
  icon: HTMLCanvasElement;
}

export interface ThemeDef {
  id: string;
  label: string;
  tiles: string[];
  /** Tiles that look different in this theme, by code. */
  tileLooks?: Record<string, Partial<TileDef>>;
  pieces: string[];
  /** Shown when the theme has something missing or unusual. */
  note?: string;
}

/** A tile as it looks in a theme. */
export function themedTile(tile: TileDef, theme?: ThemeDef): TileDef {
  return { ...tile, ...theme?.tileLooks?.[tile.code] };
}

export interface UseDef {
  id: string;
  label: string;
  hasWaves: boolean;
}

/** A spot the game reserves, such as a door or the place the player starts. */
export interface Marker {
  label: string;
  col: number;
  row: number;
  w: number;
  h: number;
}

export interface Problem {
  level: 'error' | 'warning';
  text: string;
  cells: Cell[];
}

export interface PlayOption {
  id: string;
  label: string;
}

/** The real game renderer, showing the room being edited. */
export interface LevelView {
  canvas: HTMLCanvasElement;
  show(room: LevelRoom): void;
  highlight(cells: Cell[], bad: boolean): void;
  /** The tile under a point on the canvas. */
  pick(x: number, y: number): Cell | null;
  pan(dx: number, dy: number): void;
  zoom(factor: number): void;
  fit(): void;
  resize(w: number, h: number): void;
  setActive(active: boolean): void;
}

export interface LevelKit {
  cols: number;
  rows: number;
  /** What the eraser leaves behind. */
  baseTile: string;
  tiles: TileDef[];
  pieces: PieceDef[];
  enemies: EnemyDef[];
  /** A line about which enemies turn up when. */
  enemyNote: (room: LevelRoom) => string;
  themes: ThemeDef[];
  uses: UseDef[];
  savedRooms: () => LevelRoom[];
  newRoom: (theme: string, use: string, name: string) => LevelRoom;
  /** Tiles the game needs as they are, such as the outer wall. */
  isLocked: (col: number, row: number) => boolean;
  markers: (room: LevelRoom) => Marker[];
  check: (room: LevelRoom) => Problem[];
  playOptions: PlayOption[];
  /** Gets a test ready and returns the page that runs it. */
  play: (room: LevelRoom, option: string) => string;
  createView: () => Promise<LevelView>;
}
