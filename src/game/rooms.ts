import { ENEMY_HITS, tierFor, DIFFICULTY } from './balance';
import { applyGateModifiersToEnemy, type GateModifierId } from './cryptMastery';
export * from './roomSize';
import { CraftedRoom, layCraftedRoom, pickCraftedRoom } from './craftedRooms';
import { getDescentFloor } from './descent';
import { BIOMES, PALETTE } from './palette';
import { PLAYER_SPAWN_X, PLAYER_SPAWN_Y, ROOM_COLS, ROOM_ROWS, TILE_SIZE, WORLD_H, WORLD_W } from './roomSize';
import { placeScenery } from './scenery';
import {
  BiomeId,
  BossVariant,
  DoorOption,
  Enemy,
  EnemyKind,
  FloorHazard,
  Player,
  Prop,
  Rect,
  RoomState,
  RoomType,
  TileKind,
} from './types';
import { rollMerchantInventory } from './upgrades';

/** In a run's first room, torches this close to the start are already lit. */
const LIT_TORCH_ROW = 28;

const LEFT_GATE_COL = 18;
const RIGHT_GATE_COL = 34;
const LEFT_GATE_RECT: Rect = { x: LEFT_GATE_COL * TILE_SIZE, y: 0, w: 2 * TILE_SIZE, h: TILE_SIZE };
const RIGHT_GATE_RECT: Rect = { x: RIGHT_GATE_COL * TILE_SIZE, y: 0, w: 2 * TILE_SIZE, h: TILE_SIZE };

const TILE_CHAR_MAP: Record<TileKind, string> = {
  floor: '.',
  wall: '#',
  pillar: 'P',
  chasm: '~',
  bridge: '=',
  spike: '^',
  lava_vent: 'v',
  block: 'B',
};

export const CHAR_TILE_MAP: Record<string, TileKind> = {
  '.': 'floor',
  '#': 'wall',
  'P': 'pillar',
  '~': 'chasm',
  '=': 'bridge',
  '^': 'spike',
  'v': 'lava_vent',
  'B': 'block',
};

export function encodeTileRows(tiles: TileKind[][]): string[] {
  return tiles.map((row) => row.map((t) => TILE_CHAR_MAP[t] ?? '.').join(''));
}

export function decodeTileRows(rows: string[]): TileKind[][] {
  return rows.map((row) => row.split('').map((ch) => CHAR_TILE_MAP[ch] ?? 'floor'));
}

export function getSpawnPosForSlot(slot: number, totalPlayers: number, start = { x: PLAYER_SPAWN_X, y: PLAYER_SPAWN_Y }): { x: number; y: number } {
  const offset = (slot - (totalPlayers - 1) / 2) * 26;
  return { x: Math.round(start.x + offset), y: start.y };
}

let nextId = 1;
export function allocId(): number {
  return nextId++;
}

export function getBiomeForFloor(floor: number): BiomeId {
  const idx = (floor - 1) % 3;
  if (idx === 0) return 'crypt';
  if (idx === 1) return 'catacombs';
  return 'sanctum';
}

function getBossForFloor(floor: number): { variant: BossVariant; name: string } {
  const idx = (floor - 1) % 3;
  if (idx === 0) return { variant: 'warden', name: 'The Cinder Warden' };
  if (idx === 1) return { variant: 'shade', name: 'The Dread Shade' };
  return { variant: 'seraph', name: 'The Pyre Seraph' };
}

function fillRectTiles(
  tiles: TileKind[][],
  col: number,
  row: number,
  wCols: number,
  hRows: number,
  kind: TileKind
): void {
  for (let r = row; r < row + hRows; r++) {
    if (r < 0 || r >= ROOM_ROWS) continue;
    for (let c = col; c < col + wCols; c++) {
      if (c < 0 || c >= ROOM_COLS) continue;
      tiles[r][c] = kind;
    }
  }
}

export function isPointWalkable(
  x: number,
  y: number,
  radius: number,
  tiles: TileKind[][],
  allowChasm: boolean
): boolean {
  const minC = Math.floor((x - radius) / TILE_SIZE);
  const maxC = Math.floor((x + radius) / TILE_SIZE);
  const minR = Math.floor((y - radius) / TILE_SIZE);
  const maxR = Math.floor((y + radius) / TILE_SIZE);
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (r < 0 || r >= ROOM_ROWS || c < 0 || c >= ROOM_COLS) return false;
      const t = tiles[r][c];
      if (t === 'wall' || t === 'pillar' || t === 'block') return false;
      if (t === 'chasm' && !allowChasm) return false;
    }
  }
  return true;
}

function doorBadgeAccent(type: RoomType): string {
  switch (type) {
    case 'merchant':
      return PALETTE.GOLD;
    case 'shrine':
      return PALETTE.CYAN;
    case 'cursed':
      return PALETTE.CRIMSON;
    case 'boss':
      return PALETTE.EMBER_BRIGHT;
    default:
      return PALETTE.BONE;
  }
}

function doorBadgeLabel(type: RoomType, isFloorAdvance?: boolean, floor?: number): string {
  if (isFloorAdvance && floor) return `FLOOR ${floor}`;
  switch (type) {
    case 'merchant':
      return 'SHOP';
    case 'shrine':
      return 'SHRINE';
    case 'cursed':
      return 'CURSED';
    case 'boss':
      return 'BOSS';
    default:
      return 'COMBAT';
  }
}

function buildDoorsForRoom(floor: number, roomIndex: number): DoorOption[] {
  if (roomIndex === 0) {
    const rightType: RoomType = Math.random() < 0.5 ? 'shrine' : 'cursed';
    return [
      {
        rect: { ...LEFT_GATE_RECT },
        roomType: 'combat',
        label: doorBadgeLabel('combat'),
        accent: doorBadgeAccent('combat'),
      },
      {
        rect: { ...RIGHT_GATE_RECT },
        roomType: rightType,
        label: doorBadgeLabel(rightType),
        accent: doorBadgeAccent(rightType),
      },
    ];
  }
  if (roomIndex === 1) {
    const rightType: RoomType = Math.random() < 0.55 ? 'cursed' : 'combat';
    return [
      {
        rect: { ...LEFT_GATE_RECT },
        roomType: 'merchant',
        label: doorBadgeLabel('merchant'),
        accent: doorBadgeAccent('merchant'),
      },
      {
        rect: { ...RIGHT_GATE_RECT },
        roomType: rightType,
        label: doorBadgeLabel(rightType),
        accent: doorBadgeAccent(rightType),
      },
    ];
  }
  if (roomIndex === 2) {
    return [
      {
        rect: { ...LEFT_GATE_RECT },
        roomType: 'boss',
        label: 'BOSS',
        accent: doorBadgeAccent('boss'),
      },
      {
        rect: { ...RIGHT_GATE_RECT },
        roomType: 'boss',
        label: 'BOSS',
        accent: doorBadgeAccent('boss'),
      },
    ];
  }
  const nextFloor = floor + 1;
  return [
    {
      rect: { ...LEFT_GATE_RECT },
      roomType: 'combat',
      label: doorBadgeLabel('combat', true, nextFloor),
      accent: PALETTE.EMBER_BRIGHT,
      isFloorAdvance: true,
    },
    {
      rect: { ...RIGHT_GATE_RECT },
      roomType: 'combat',
      label: doorBadgeLabel('combat', true, nextFloor),
      accent: PALETTE.EMBER_BRIGHT,
      isFloorAdvance: true,
    },
  ];
}

/** Every hunt ends with heroes about as strong, whichever boss waits. */
const HUNT_BOSS_HP = 2300;

export interface GeneratedRoom {
  room: RoomState;
  props: Prop[];
  enemies: Enemy[];
}

export function generateRoom(
  floor: number,
  roomIndex: number,
  roomType: RoomType,
  player: Player,
  ascensionLevel: number,
  playerCount = 1,
  isTitlePreview = false,
  isHunt = false,
  isDescent = false,
  modifiers: readonly GateModifierId[] = []
): GeneratedRoom {
  const descentInfo = isDescent ? getDescentFloor(floor) : undefined;
  const biome = descentInfo ? descentInfo.biome : getBiomeForFloor(floor);
  const biomeInfo = BIOMES[biome];
  const isBossRoom = roomIndex === 3 || roomType === 'boss';
  const effectiveType: RoomType = isBossRoom ? 'boss' : roomType;
  const isSafeRoom = effectiveType === 'merchant' || effectiveType === 'shrine';

  const tiles: TileKind[][] = [];
  for (let r = 0; r < ROOM_ROWS; r++) {
    tiles.push(new Array<TileKind>(ROOM_COLS).fill('floor'));
  }

  // Perimeter walls (leaving Left Gate cols 18..19 and Right Gate cols 34..35)
  fillRectTiles(tiles, 0, 0, ROOM_COLS, 1, 'wall');
  fillRectTiles(tiles, 0, ROOM_ROWS - 1, ROOM_COLS, 1, 'wall');
  fillRectTiles(tiles, 0, 0, 1, ROOM_ROWS, 'wall');
  fillRectTiles(tiles, ROOM_COLS - 1, 0, 1, ROOM_ROWS, 'wall');
  // Open gate tiles on row 0 (doors lock/unlock dynamically)
  tiles[0][LEFT_GATE_COL] = 'floor';
  tiles[0][LEFT_GATE_COL + 1] = 'floor';
  tiles[0][RIGHT_GATE_COL] = 'floor';
  tiles[0][RIGHT_GATE_COL + 1] = 'floor';

  // Floor slab visual variants
  const floorVariants: number[][] = [];
  for (let r = 0; r < ROOM_ROWS; r++) {
    const row: number[] = [];
    for (let c = 0; c < ROOM_COLS; c++) {
      const roll = Math.random();
      if (roll < 0.44) row.push(0);
      else if (roll < 0.78) row.push(1);
      else if (roll < 0.87) row.push(2);
      else if (roll < 0.93) row.push(3);
      else if (roll < 0.97) row.push(4);
      else row.push(5);
    }
    floorVariants.push(row);
  }

  const use = isTitlePreview ? 'title' : isSafeRoom ? 'safe' : isBossRoom ? 'boss' : 'fight';
  const crafted = pickCraftedRoom(biome, use, roomIndex);

  let templateName = 'Sanctuary';
  const hazardSpots: { col: number; row: number }[] = [];

  if (crafted) {
    templateName = crafted.name;
    layCraftedRoom(crafted, tiles, floorVariants, CHAR_TILE_MAP);
    tiles.forEach((row, r) => row.forEach((t, c) => t === 'spike' && hazardSpots.push({ col: c, row: r })));
    for (const { col, row } of hazardSpots) tiles[row][col] = 'floor';
  } else if (isTitlePreview) {
    templateName = 'Grand Nave Courtyard';
    // Carved alcoves & twin colonnade pillars around the central brazier
    fillRectTiles(tiles, 1, 1, 8, 5, 'wall');
    fillRectTiles(tiles, 45, 1, 8, 5, 'wall');
    fillRectTiles(tiles, 1, 28, 8, 5, 'wall');
    fillRectTiles(tiles, 45, 28, 8, 5, 'wall');
    fillRectTiles(tiles, 19, 11, 2, 2, 'pillar');
    fillRectTiles(tiles, 33, 11, 2, 2, 'pillar');
    fillRectTiles(tiles, 19, 21, 2, 2, 'pillar');
    fillRectTiles(tiles, 33, 21, 2, 2, 'pillar');
    fillRectTiles(tiles, 10, 14, 4, 6, 'chasm');
    fillRectTiles(tiles, 40, 14, 4, 6, 'chasm');
  } else if (isSafeRoom) {
    templateName = effectiveType === 'merchant' ? 'Ember Market' : 'Ancient Shrine';
    // Cozy sculpted sanctuary with carved corner wings & open central plaza
    fillRectTiles(tiles, 1, 1, 10, 8, 'wall');
    fillRectTiles(tiles, 43, 1, 10, 8, 'wall');
    fillRectTiles(tiles, 1, 23, 10, 10, 'wall');
    fillRectTiles(tiles, 43, 23, 10, 10, 'wall');
    fillRectTiles(tiles, 16, 12, 2, 2, 'pillar');
    fillRectTiles(tiles, 36, 12, 2, 2, 'pillar');
    fillRectTiles(tiles, 16, 22, 2, 2, 'pillar');
    fillRectTiles(tiles, 36, 22, 2, 2, 'pillar');
  } else if (isBossRoom) {
    templateName = 'Colossal Boss Arena';
    // Octagonal carved corners + flanking abyssal chasms + 4 corner bastions
    fillRectTiles(tiles, 1, 1, 7, 5, 'wall');
    fillRectTiles(tiles, 46, 1, 7, 5, 'wall');
    fillRectTiles(tiles, 1, 28, 7, 5, 'wall');
    fillRectTiles(tiles, 46, 28, 7, 5, 'wall');
    fillRectTiles(tiles, 11, 8, 2, 2, 'pillar');
    fillRectTiles(tiles, 41, 8, 2, 2, 'pillar');
    fillRectTiles(tiles, 11, 23, 2, 2, 'pillar');
    fillRectTiles(tiles, 41, 23, 2, 2, 'pillar');
    fillRectTiles(tiles, 3, 12, 4, 10, 'chasm');
    fillRectTiles(tiles, 47, 12, 4, 10, 'chasm');
    hazardSpots.push(
      { col: 18, row: 14 },
      { col: 35, row: 14 },
      { col: 18, row: 21 },
      { col: 35, row: 21 }
    );
  } else {
    const templateId = (floor * 3 + roomIndex + Math.floor(Math.random() * 2)) % 5;
    if (templateId === 0) {
      templateName = 'Grand Nave Courtyard';
      fillRectTiles(tiles, 1, 1, 9, 6, 'wall');
      fillRectTiles(tiles, 44, 1, 9, 6, 'wall');
      fillRectTiles(tiles, 1, 27, 9, 6, 'wall');
      fillRectTiles(tiles, 44, 27, 9, 6, 'wall');
      fillRectTiles(tiles, 16, 9, 2, 2, 'pillar');
      fillRectTiles(tiles, 36, 9, 2, 2, 'pillar');
      fillRectTiles(tiles, 16, 17, 2, 2, 'pillar');
      fillRectTiles(tiles, 36, 17, 2, 2, 'pillar');
      fillRectTiles(tiles, 16, 24, 2, 2, 'pillar');
      fillRectTiles(tiles, 36, 24, 2, 2, 'pillar');
      hazardSpots.push(
        { col: 12, row: 13 },
        { col: 41, row: 13 },
        { col: 26, row: 15 },
        { col: 27, row: 15 },
        { col: 12, row: 22 },
        { col: 41, row: 22 }
      );
    } else if (templateId === 1) {
      templateName = 'Twin Bridges';
      // Wide Abyssal Chasm bisecting the chamber with twin stone bridges + narrow center Dash-gap!
      fillRectTiles(tiles, 2, 15, ROOM_COLS - 4, 4, 'chasm');
      fillRectTiles(tiles, 12, 15, 4, 4, 'bridge');
      fillRectTiles(tiles, 38, 15, 4, 4, 'bridge');
      // Narrow 2-tile chasm gap in the very center (dash-vaultable!)
      fillRectTiles(tiles, 26, 14, 2, 1, 'bridge');
      fillRectTiles(tiles, 26, 19, 2, 1, 'bridge');
      fillRectTiles(tiles, 8, 8, 2, 2, 'pillar');
      fillRectTiles(tiles, 44, 8, 2, 2, 'pillar');
      fillRectTiles(tiles, 8, 23, 2, 2, 'pillar');
      fillRectTiles(tiles, 44, 23, 2, 2, 'pillar');
      hazardSpots.push(
        { col: 13, row: 11 },
        { col: 39, row: 11 },
        { col: 13, row: 22 },
        { col: 39, row: 22 },
        { col: 26, row: 9 },
        { col: 27, row: 9 }
      );
    } else if (templateId === 2) {
      templateName = 'Sunken Ring';
      // Central abyssal pit encircled by wide ring + 4 bridge spurs
      fillRectTiles(tiles, 18, 11, 18, 12, 'chasm');
      fillRectTiles(tiles, 25, 11, 4, 12, 'bridge');
      fillRectTiles(tiles, 18, 16, 18, 2, 'bridge');
      fillRectTiles(tiles, 25, 15, 4, 4, 'floor');
      fillRectTiles(tiles, 26, 16, 2, 2, 'pillar');
      fillRectTiles(tiles, 8, 7, 2, 2, 'pillar');
      fillRectTiles(tiles, 44, 7, 2, 2, 'pillar');
      fillRectTiles(tiles, 8, 25, 2, 2, 'pillar');
      fillRectTiles(tiles, 44, 25, 2, 2, 'pillar');
      hazardSpots.push(
        { col: 14, row: 9 },
        { col: 39, row: 9 },
        { col: 14, row: 24 },
        { col: 39, row: 24 },
        { col: 11, row: 16 },
        { col: 42, row: 16 }
      );
    } else if (templateId === 3) {
      templateName = 'Cross-Hall Sanctum';
      // Non-rectangular cathedral plus-shape (solid carved corner quadrants)
      fillRectTiles(tiles, 1, 1, 13, 9, 'wall');
      fillRectTiles(tiles, 40, 1, 13, 9, 'wall');
      fillRectTiles(tiles, 1, 24, 13, 9, 'wall');
      fillRectTiles(tiles, 40, 24, 13, 9, 'wall');
      fillRectTiles(tiles, 21, 13, 2, 2, 'pillar');
      fillRectTiles(tiles, 31, 13, 2, 2, 'pillar');
      fillRectTiles(tiles, 21, 19, 2, 2, 'pillar');
      fillRectTiles(tiles, 31, 19, 2, 2, 'pillar');
      hazardSpots.push(
        { col: 16, row: 16 },
        { col: 37, row: 16 },
        { col: 26, row: 8 },
        { col: 27, row: 8 },
        { col: 26, row: 24 },
        { col: 27, row: 24 }
      );
    } else {
      templateName = 'Split Causeway';
      // Twin vertical chasms creating 3 connected causeways
      fillRectTiles(tiles, 14, 6, 3, 21, 'chasm');
      fillRectTiles(tiles, 37, 6, 3, 21, 'chasm');
      fillRectTiles(tiles, 14, 9, 3, 3, 'bridge');
      fillRectTiles(tiles, 14, 21, 3, 3, 'bridge');
      fillRectTiles(tiles, 37, 9, 3, 3, 'bridge');
      fillRectTiles(tiles, 37, 21, 3, 3, 'bridge');
      fillRectTiles(tiles, 24, 13, 6, 2, 'pillar');
      fillRectTiles(tiles, 24, 20, 6, 2, 'pillar');
      hazardSpots.push(
        { col: 7, row: 16 },
        { col: 46, row: 16 },
        { col: 20, row: 10 },
        { col: 33, row: 10 },
        { col: 20, row: 22 },
        { col: 33, row: 22 }
      );
    }
  }

  if (!crafted) {
    // Ensure North Gate approaches are always walkable
    fillRectTiles(tiles, LEFT_GATE_COL, 1, 2, 4, 'floor');
    fillRectTiles(tiles, RIGHT_GATE_COL, 1, 2, 4, 'floor');
    // Ensure bottom spawn plaza is always clear walkable stone
    fillRectTiles(tiles, 22, ROOM_ROWS - 6, 10, 5, 'floor');
  }

  const hazards: FloorHazard[] = [];
  const hazardKind: FloorHazard['kind'] = biome === 'sanctum' ? 'lava_vent' : 'spike';
  hazardSpots.forEach((spot, idx) => {
    if (tiles[spot.row]?.[spot.col] === 'floor') {
      tiles[spot.row][spot.col] = hazardKind;
      hazards.push({
        id: allocId(),
        col: spot.col,
        row: spot.row,
        x: spot.col * TILE_SIZE + TILE_SIZE / 2,
        y: spot.row * TILE_SIZE + TILE_SIZE / 2,
        kind: hazardKind,
        state: 'idle',
        timer: 1.2 + (idx % 3) * 0.75,
      });
    }
  });

  const scenery = placeScenery(tiles, crafted?.scenery ?? []);

  // Merge contiguous wall/pillar tiles horizontally into obstacle rects for debug/legacy metadata
  const obstacles: Rect[] = [];
  for (let r = 0; r < ROOM_ROWS; r++) {
    let startC = -1;
    for (let c = 0; c <= ROOM_COLS; c++) {
      const isSolid = c < ROOM_COLS && (tiles[r][c] === 'wall' || tiles[r][c] === 'pillar');
      if (isSolid && startC === -1) {
        startC = c;
      } else if (!isSolid && startC !== -1) {
        obstacles.push({
          x: startC * TILE_SIZE,
          y: r * TILE_SIZE,
          w: (c - startC) * TILE_SIZE,
          h: TILE_SIZE,
        });
        startC = -1;
      }
    }
  }

  // 8 Torches distributed cleanly across walkable tiles in the 54x34 hall
  const torchCandidateColsRows = crafted
    ? crafted.props.filter(([kind]) => kind === 'torch').map(([, c, r]) => [c, r])
    : isTitlePreview
    ? [
        [17, 13],
        [36, 13],
        [17, 20],
        [36, 20],
        [27, 8],
        [27, 26],
      ]
    : [
        [15, 5],
        [38, 5],
        [10, 12],
        [43, 12],
        [10, 22],
        [43, 22],
        [23, 29],
        [30, 29],
      ];

  const props: Prop[] = [];
  torchCandidateColsRows.forEach(([tc, tr]) => {
    if (tiles[tr]?.[tc] === 'floor') {
      props.push({
        id: allocId(),
        kind: 'torch',
        x: tc * TILE_SIZE + 8,
        y: tr * TILE_SIZE + 8,
        radius: 6,
        hp: 999,
        destructible: false,
        lit: isTitlePreview || isSafeRoom || (roomIndex === 0 && floor === 1 && tr >= LIT_TORCH_ROW),
        turretTimer: 0.4 + Math.random() * 0.8,
      });
    }
  });

  if (effectiveType === 'merchant') {
    props.push({
      id: allocId(),
      kind: 'merchant',
      x: WORLD_W / 2,
      y: WORLD_H / 2 - 20,
      radius: 9,
      hp: 999,
      destructible: false,
    });
  } else if (effectiveType === 'shrine') {
    props.push({
      id: allocId(),
      kind: 'shrine',
      x: WORLD_W / 2,
      y: WORLD_H / 2 - 16,
      radius: 10,
      hp: 999,
      destructible: false,
      used: false,
    });
  }

  for (const [kind, c, r] of crafted?.props ?? []) {
    if (kind === 'torch') continue;
    const x = c * TILE_SIZE + 8;
    const y = r * TILE_SIZE + 8;
    props.push({ id: allocId(), kind, x, y, radius: kind === 'barrel' ? 7 : 6, hp: 1, destructible: true });
  }

  // Explosive Ember Barrels + Destructible Urns/Crates
  const barrelCount = crafted || isTitlePreview || isSafeRoom ? 0 : isBossRoom ? 5 : 6;
  for (let i = 0; i < barrelCount; i++) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const px = 64 + Math.random() * (WORLD_W - 128);
      const py = 72 + Math.random() * (WORLD_H - 160);
      if (Math.hypot(px - PLAYER_SPAWN_X, py - PLAYER_SPAWN_Y) < 88) continue;
      if (!isPointWalkable(px, py, 10, tiles, false)) continue;
      if (props.some((p) => Math.hypot(p.x - px, p.y - py) < 42)) continue;
      props.push({
        id: allocId(),
        kind: 'barrel',
        x: Math.round(px),
        y: Math.round(py),
        radius: 7,
        hp: 1,
        destructible: true,
      });
      break;
    }
  }

  const propCount = crafted ? 0 : isTitlePreview ? 5 : isSafeRoom ? 4 : isBossRoom ? 8 : 10;
  for (let i = 0; i < propCount; i++) {
    for (let attempt = 0; attempt < 25; attempt++) {
      const px = 48 + Math.random() * (WORLD_W - 96);
      const py = 56 + Math.random() * (WORLD_H - 120);
      if (Math.hypot(px - PLAYER_SPAWN_X, py - PLAYER_SPAWN_Y) < 76) continue;
      if (isSafeRoom && Math.hypot(px - WORLD_W / 2, py - WORLD_H / 2) < 62) continue;
      if (!isPointWalkable(px, py, 10, tiles, false)) continue;
      if (props.some((p) => Math.hypot(p.x - px, p.y - py) < 30)) continue;
      props.push({
        id: allocId(),
        kind: Math.random() < 0.65 ? 'urn' : 'crate',
        x: Math.round(px),
        y: Math.round(py),
        radius: 6,
        hp: 1,
        destructible: true,
      });
      break;
    }
  }

  const bossInfo = descentInfo
    ? { variant: descentInfo.boss, name: descentInfo.bossName }
    : getBossForFloor(floor);
  const enemies: Enemy[] = [];
  const waves: Enemy[][] = [];
  const ascHpScale = tierFor(ascensionLevel).bossHealth;
  const coopHpScale = 1 + Math.max(0, playerCount - 1) * 0.45;
  // A lone target takes everyone's fire at once.
  const coopBossScale = 1 + Math.max(0, playerCount - 1) * 0.8;
  const coopCountScale = 1 + Math.max(0, playerCount - 1) * 0.25;

  if (!isTitlePreview) {
    if (isBossRoom) {
      const baseHp = bossInfo.variant === 'warden' ? 1150 : bossInfo.variant === 'shade' ? 1650 : 2500;
      const descentHpFactor = descentInfo ? descentInfo.threatHpMult : 1;
      const extraFloorHp = descentInfo ? 0 : Math.max(0, floor - 3) * 600;
      const bossHp = Math.round(((isHunt ? HUNT_BOSS_HP : baseHp) * descentHpFactor + extraFloorHp) * ascHpScale * coopBossScale * DIFFICULTY.bossHealth);
      enemies.push({
        id: allocId(),
        kind: 'boss',
        bossVariant: bossInfo.variant,
        name: bossInfo.name,
        x: WORLD_W / 2,
        y: 128,
        vx: 0,
        vy: 0,
        radius: 14,
        hp: bossHp,
        maxHp: bossHp,
        speed: (42 + (floor - 1) * 4) * tierFor(ascensionLevel).speed,
        damage: Math.round(ENEMY_HITS.bossTouch * (descentInfo ? descentInfo.threatDmgMult : 1)),
        xpValue: 40 + floor * 12,
        scoreValue: 600 * floor,
        state: 'spawning',
        stateTimer: 0.75,
        spawnDuration: 0.75,
        telegraphDuration: 0.6,
        telegraphX: PLAYER_SPAWN_X,
        telegraphY: PLAYER_SPAWN_Y,
        chargeDirX: 0,
        chargeDirY: 1,
        flashTimer: 0,
        animTime: 0,
        facing: 1,
        bossPhase: 1,
        bossPatternIndex: 0,
        slowTimer: 0,
        slowFactor: 0.5,
        blinkCooldown: 2.5,
        hazardCooldown: 0,
      });
    } else if (!isSafeRoom) {
      const baseCount = Math.round((7 + floor * 3 + roomIndex * 2 + ascensionLevel) * coopCountScale);
      const count = effectiveType === 'cursed' ? Math.ceil(baseCount * 1.35) : baseCount;
      const pool: EnemyKind[] = ['slime', 'skeleton'];
      if (floor >= 1 && roomIndex >= 1) pool.push('imp');
      if (floor >= 2 || roomIndex >= 2) pool.push('brute');
      if (floor >= 2 || effectiveType === 'cursed') pool.push('shade');

      if (crafted) {
        waves.push(...buildWaves(crafted, count, pool, floor, tiles, ascensionLevel, coopHpScale));
        enemies.push(...(waves.shift() ?? []));
      }
      for (let i = 0; !crafted && i < count; i++) {
        const kind = pool[Math.floor(Math.random() * pool.length)];
        const enemy = createEnemy(
          kind,
          floor,
          tiles,
          enemies,
          undefined,
          ascensionLevel,
          coopHpScale
        );
        if (enemy) enemies.push(enemy);
      }
    }
  }

  const doors = buildDoorsForRoom(floor, roomIndex);
  for (const e of enemies) applyGateModifiersToEnemy(e, modifiers);
  for (const wave of waves) {
    for (const e of wave) applyGateModifiersToEnemy(e, modifiers);
  }
  const merchantItems =
    effectiveType === 'merchant' ? rollMerchantInventory(player, floor) : [];

  const room: RoomState = {
    floor,
    roomIndex,
    biome,
    biomeName: descentInfo ? descentInfo.name : biomeInfo.name,
    roomType: effectiveType,
    isBossRoom,
    templateName,
    cols: ROOM_COLS,
    rows: ROOM_ROWS,
    tileSize: TILE_SIZE,
    worldW: WORLD_W,
    worldH: WORLD_H,
    tiles,
    hazards,
    floorVariants,
    obstacles,
    scenery,
    waves,
    doors,
    gateLocked: isTitlePreview ? true : enemies.length > 0,
    cleared: isTitlePreview ? false : enemies.length === 0,
    bossRewardGiven: false,
    bossName: bossInfo.name,
    shrineUsed: false,
    merchantItems,
    cursedRewardPending: effectiveType === 'cursed',
  };

  return { room, props, enemies };
}

const FIRST_WAVE_SHARE = 0.4;
/** Long enough to see where the dead are rising and step away. */
const RISE_SEC = 0.9;

/** Splits a room's usual number of enemies between its waves. */
function buildWaves(
  room: CraftedRoom,
  count: number,
  pool: EnemyKind[],
  floor: number,
  tiles: TileKind[][],
  ascensionLevel: number,
  coopHpScale: number
): Enemy[][] {
  const first = Math.ceil(count * FIRST_WAVE_SHARE);
  const later = room.waves.length - 1;
  return room.waves.map((wave, w) => {
    const size = later === 0 ? count : w === 0 ? first : Math.floor((count - first + w - 1) / later);
    const allowed = wave.kinds.filter((k) => pool.includes(k));
    const kinds = allowed.length > 0 ? allowed : pool;
    const group: Enemy[] = [];
    for (let i = 0; i < size; i++) {
      const [c, r] = wave.spots[i % wave.spots.length];
      // Once every spot is taken, the next enemies rise beside the first ones.
      const side = i >= wave.spots.length ? 14 : 0;
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      const at = { x: c * TILE_SIZE + 8 + side, y: r * TILE_SIZE + 8 };
      const enemy = createEnemy(kind, floor, tiles, group, at, ascensionLevel, coopHpScale);
      if (!enemy) continue;
      enemy.spawnDuration = RISE_SEC;
      enemy.stateTimer = RISE_SEC + Math.random() * 0.3;
      group.push(enemy);
    }
    return group;
  });
}

export function enemyRadius(kind: EnemyKind): number {
  return kind === 'mini_slime' ? 5 : kind === 'brute' ? 10 : kind === 'boss' ? 14 : kind === 'bat' ? 4 : kind === 'bloater' ? 11 : kind === 'archer' ? 6 : kind === 'leech' ? 8 : 7;
}

/** How big a monster is drawn, relative to its kind's model. Mini-bosses draw at their true radius. */
export function enemyDrawScale(e: { kind: EnemyKind; radius: number; miniBoss?: unknown; champion?: boolean; elite?: boolean; soldier?: boolean }): number {
  if (e.miniBoss) return e.radius / enemyRadius(e.kind);
  if (e.kind === 'bat') return 1.25;
  return e.champion ? 1.9 : e.elite ? 1.35 : e.soldier ? 1.16 : 1;
}

export function createEnemy(
  kind: EnemyKind,
  floor: number,
  tiles: TileKind[][],
  existing: Enemy[],
  forcedPos?: { x: number; y: number },
  ascensionLevel = 0,
  coopHpScale = 1
): Enemy | null {
  let x = forcedPos?.x ?? 0;
  let y = forcedPos?.y ?? 0;
  const radius = enemyRadius(kind);
  const canFly = kind === 'imp' || kind === 'shade';

  if (!forcedPos) {
    let placed = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      const cx = 48 + Math.random() * (WORLD_W - 96);
      const cy = 48 + Math.random() * (WORLD_H - 160);
      if (Math.hypot(cx - PLAYER_SPAWN_X, cy - PLAYER_SPAWN_Y) < 120) continue;
      if (!isPointWalkable(cx, cy, radius + 4, tiles, canFly)) continue;
      if (existing.some((e) => Math.hypot(e.x - cx, e.y - cy) < radius + e.radius + 14)) continue;
      x = cx;
      y = cy;
      placed = true;
      break;
    }
    if (!placed) return null;
  }

  const scale = (1 + (floor - 1) * 0.34) * tierFor(ascensionLevel).monsterHealth * coopHpScale * DIFFICULTY.monsterHealth;
  const statsByKind: Record<
    Exclude<EnemyKind, 'boss'>,
    { hp: number; speed: number; damage: number; xp: number; score: number }
  > = {
    slime: { hp: Math.round(22 * scale), speed: 44, damage: ENEMY_HITS.touch, xp: 4, score: 40 },
    mini_slime: { hp: Math.round(10 * scale), speed: 64, damage: ENEMY_HITS.touch, xp: 2, score: 20 },
    skeleton: { hp: Math.round(20 * scale), speed: 36, damage: ENEMY_HITS.touch, xp: 5, score: 65 },
    imp: { hp: Math.round(18 * scale), speed: 64, damage: ENEMY_HITS.touch, xp: 5, score: 85 },
    brute: { hp: Math.round(48 * scale), speed: 32, damage: ENEMY_HITS.bruteTouch, xp: 9, score: 125 },
    shade: { hp: Math.round(24 * scale), speed: 58, damage: ENEMY_HITS.touch, xp: 6, score: 95 },
    bat: { hp: 6, speed: 150, damage: ENEMY_HITS.touch, xp: 1, score: 10 },
    bloater: { hp: Math.round(44 * scale), speed: 26, damage: ENEMY_HITS.touch, xp: 6, score: 90 },
    archer: { hp: Math.round(30 * scale), speed: 48, damage: ENEMY_HITS.shot, xp: 6, score: 100 },
    leech: { hp: Math.round(60 * scale), speed: 78, damage: ENEMY_HITS.touch, xp: 8, score: 120 },
  };

  const s = statsByKind[kind === 'boss' ? 'brute' : kind];
  const spawnDur = forcedPos ? 0.15 : 0.55;

  return {
    id: allocId(),
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    radius,
    hp: s.hp,
    maxHp: s.hp,
    speed: s.speed,
    damage: s.damage,
    xpValue: s.xp,
    scoreValue: s.score,
    state: 'spawning',
    stateTimer: spawnDur + Math.random() * 0.18,
    spawnDuration: spawnDur,
    telegraphDuration: kind === 'brute' ? 0.45 : 0.38,
    telegraphX: x,
    telegraphY: y,
    chargeDirX: 0,
    chargeDirY: 1,
    flashTimer: 0,
    animTime: Math.random() * 2,
    facing: 1,
    bossPhase: 1,
    bossPatternIndex: 0,
    slowTimer: 0,
    slowFactor: 0.5,
    blinkCooldown: 0,
    hazardCooldown: 0,
  };
}
