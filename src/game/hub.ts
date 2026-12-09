import { allocId, createEnemy, GeneratedRoom, ROOM_COLS, ROOM_ROWS, TILE_SIZE, WORLD_H, WORLD_W } from './rooms';
import { TRAIT_RULES } from './balance';
import { placeScenery, SceneryPlacement } from './scenery';
import type { Prop, PropKind, Rect, RoomState, TileKind } from './types';

export type HubStationKind = Extract<PropKind, 'hub_merchant' | 'blacksmith' | 'chest' | 'mission_gate' | 'ember_altar'>;

export const HUB_SPAWN = { x: 27 * TILE_SIZE, y: 20 * TILE_SIZE };

/** Skeletons around the Ember Altar to try skills on, as columns and rows. Near enough for skills that hit around the hero. */
const PRACTICE: [number, number][] = [
  [28.8, 22.2],
  [30.4, 23.4],
  [32.6, 23.4],
  [34.2, 22.2],
  [31.5, 24.8],
];
const PRACTICE_HP = 300;
/** The middle of them, where heroes at the altar aim. */
export const PRACTICE_SPOT = { x: 31.5 * TILE_SIZE, y: 23.2 * TILE_SIZE };

const HUB_STATIONS: ReadonlySet<PropKind> = new Set(['hub_merchant', 'blacksmith', 'chest', 'mission_gate', 'ember_altar']);

export function isHubStation(kind: PropKind): kind is HubStationKind {
  return HUB_STATIONS.has(kind);
}

function fillWall(tiles: TileKind[][], col: number, row: number, w: number, h: number): void {
  for (let r = row; r < row + h; r++) {
    for (let c = col; c < col + w; c++) {
      if (tiles[r]?.[c] !== undefined) tiles[r][c] = 'wall';
    }
  }
}

export function generateHubRoom(): GeneratedRoom {
  const tiles: TileKind[][] = [];
  for (let r = 0; r < ROOM_ROWS; r++) {
    tiles.push(new Array<TileKind>(ROOM_COLS).fill('floor'));
  }

  // Frame a cozy sanctuary hall in the middle of the standard 54x34 canvas.
  fillWall(tiles, 0, 0, ROOM_COLS, 8);
  fillWall(tiles, 0, 26, ROOM_COLS, ROOM_ROWS - 26);
  fillWall(tiles, 0, 8, 15, 18);
  fillWall(tiles, 39, 8, ROOM_COLS - 39, 18);

  // Subtle corner alcoves for the Blacksmith (west) and Merchant (east).
  fillWall(tiles, 15, 8, 2, 3);
  fillWall(tiles, 37, 8, 2, 3);
  fillWall(tiles, 15, 23, 2, 3);
  fillWall(tiles, 37, 23, 2, 3);

  const floorVariants: number[][] = [];
  for (let r = 0; r < ROOM_ROWS; r++) {
    const row: number[] = [];
    for (let c = 0; c < ROOM_COLS; c++) {
      const check = (r + c) % 5 === 0 ? 1 : (r * 7 + c * 3) % 11 === 0 ? 2 : 0;
      row.push(check);
    }
    floorVariants.push(row);
  }

  const placements: SceneryPlacement[] = [
    ['banner', 20, 7],
    ['banner', 24, 7],
    ['banner', 29, 7],
    ['banner', 33, 7],
    ['bookshelf', 17, 9],
    ['bookshelf', 35, 9],
    ['candelabra', 24, 10],
    ['candelabra', 29, 10],
    ['candles', 20, 22],
    ['knight', 17, 23],
  ];
  const scenery = placeScenery(tiles, placements);

  const obstacles: Rect[] = [];
  for (let r = 0; r < ROOM_ROWS; r++) {
    let startC = -1;
    for (let c = 0; c <= ROOM_COLS; c++) {
      const solid = c < ROOM_COLS && (tiles[r][c] === 'wall' || tiles[r][c] === 'pillar');
      if (solid && startC === -1) {
        startC = c;
      } else if (!solid && startC !== -1) {
        obstacles.push({ x: startC * TILE_SIZE, y: r * TILE_SIZE, w: (c - startC) * TILE_SIZE, h: TILE_SIZE });
        startC = -1;
      }
    }
  }

  const props: Prop[] = [];
  const torchCoords: [number, number][] = [
    [18, 12],
    [35, 12],
    [18, 20],
    [35, 20],
  ];
  for (const [col, row] of torchCoords) {
    props.push({
      id: allocId(),
      kind: 'torch',
      x: col * TILE_SIZE + 8,
      y: row * TILE_SIZE + 8,
      radius: 6,
      hp: 999,
      destructible: false,
      lit: true,
    });
  }

  const stations: Array<{ kind: HubStationKind; x: number; y: number }> = [
    { kind: 'mission_gate', x: 27 * TILE_SIZE, y: 10 * TILE_SIZE + 8 },
    { kind: 'blacksmith', x: 19 * TILE_SIZE, y: 16 * TILE_SIZE + 8 },
    { kind: 'hub_merchant', x: 35 * TILE_SIZE, y: 16 * TILE_SIZE + 8 },
    { kind: 'chest', x: 22 * TILE_SIZE + 8, y: 22 * TILE_SIZE + 8 },
    { kind: 'ember_altar', x: 31 * TILE_SIZE + 8, y: 20 * TILE_SIZE },
  ];
  for (const st of stations) {
    props.push({
      id: allocId(),
      kind: st.kind,
      x: st.x,
      y: st.y,
      radius: 11,
      hp: 999,
      destructible: false,
    });
  }

  const room: RoomState = {
    floor: 1,
    roomIndex: 0,
    biome: 'crypt',
    biomeName: 'Embercrypt Sanctuary',
    roomType: 'hub',
    isBossRoom: false,
    templateName: 'Sanctuary Hub',
    cols: ROOM_COLS,
    rows: ROOM_ROWS,
    tileSize: TILE_SIZE,
    worldW: WORLD_W,
    worldH: WORLD_H,
    tiles,
    hazards: [],
    floorVariants,
    obstacles,
    scenery,
    waves: [],
    doors: [],
    gateLocked: false,
    cleared: true,
    bossRewardGiven: false,
    bossName: '',
    shrineUsed: false,
    merchantItems: [],
    cursedRewardPending: false,
  };

  const enemies = PRACTICE.flatMap(([col, row]) => {
    const at = { x: col * TILE_SIZE, y: row * TILE_SIZE };
    const dummy = createEnemy('skeleton', 1, tiles, [], at);
    const trait = (['armoured', undefined, 'warded', undefined, 'mender'] as const)[PRACTICE.findIndex(([c]) => c === col)];
    const barrier = trait === 'warded' ? PRACTICE_HP * TRAIT_RULES.warded.share : undefined;
    return dummy ? [{ ...dummy, state: 'chase' as const, hp: PRACTICE_HP, maxHp: PRACTICE_HP, dummy: at, elite: false, trait, barrier }] : [];
  });
  return { room, props, enemies };
}
