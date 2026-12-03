import { BIOMES, PALETTE } from './palette';
import {
  BiomeId,
  BossVariant,
  DoorOption,
  Enemy,
  EnemyKind,
  Player,
  Prop,
  Rect,
  RoomState,
  RoomType,
} from './types';
import { rollMerchantInventory } from './upgrades';

export const TILE_SIZE = 16;
export const ROOM_COLS = 30;
export const ROOM_ROWS = 17;
export const CANVAS_W = ROOM_COLS * TILE_SIZE; // 480
export const CANVAS_H = ROOM_ROWS * TILE_SIZE; // 272
export const PLAYER_SPAWN_X = CANVAS_W / 2; // 240
export const PLAYER_SPAWN_Y = CANVAS_H - 48; // 224

const LEFT_GATE_RECT: Rect = { x: 8 * TILE_SIZE, y: 0, w: 2 * TILE_SIZE, h: TILE_SIZE };
const RIGHT_GATE_RECT: Rect = { x: 20 * TILE_SIZE, y: 0, w: 2 * TILE_SIZE, h: TILE_SIZE };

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

function tileRect(col: number, row: number, wCols = 1, hRows = 1): Rect {
  return {
    x: col * TILE_SIZE,
    y: row * TILE_SIZE,
    w: wCols * TILE_SIZE,
    h: hRows * TILE_SIZE,
  };
}

function pointBlocked(x: number, y: number, radius: number, obstacles: Rect[]): boolean {
  for (const r of obstacles) {
    const cx = Math.max(r.x, Math.min(x, r.x + r.w));
    const cy = Math.max(r.y, Math.min(y, r.y + r.h));
    const dx = x - cx;
    const dy = y - cy;
    if (dx * dx + dy * dy < radius * radius) return true;
  }
  return false;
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
  // Room 3 (Boss cleared) -> floor advance doors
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
  ascensionLevel: number
): GeneratedRoom {
  const biome = getBiomeForFloor(floor);
  const biomeInfo = BIOMES[biome];
  const isBossRoom = roomIndex === 3 || roomType === 'boss';
  const effectiveType: RoomType = isBossRoom ? 'boss' : roomType;
  const isSafeRoom = effectiveType === 'merchant' || effectiveType === 'shrine';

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

  // Perimeter walls leaving Left Gate (cols 8..9) and Right Gate (cols 20..21)
  const obstacles: Rect[] = [
    tileRect(0, 0, 8, 1), // top-left
    tileRect(10, 0, 10, 1), // top-center
    tileRect(22, 0, 8, 1), // top-right
    tileRect(0, ROOM_ROWS - 1, ROOM_COLS, 1), // bottom wall
    tileRect(0, 1, 1, ROOM_ROWS - 2), // left wall
    tileRect(ROOM_COLS - 1, 1, 1, ROOM_ROWS - 2), // right wall
  ];

  let templateName = 'Sanctuary';
  if (isSafeRoom) {
    templateName = effectiveType === 'merchant' ? 'Ember Market' : 'Ancient Shrine';
    obstacles.push(
      tileRect(6, 5, 2, 2),
      tileRect(22, 5, 2, 2),
      tileRect(6, 11, 2, 2),
      tileRect(22, 11, 2, 2)
    );
  } else if (isBossRoom) {
    templateName = 'Boss Sanctum';
    obstacles.push(
      tileRect(5, 4, 2, 2),
      tileRect(23, 4, 2, 2),
      tileRect(5, 11, 2, 2),
      tileRect(23, 11, 2, 2)
    );
  } else {
    const templateId = (floor + roomIndex) % 4;
    if (templateId === 0) {
      templateName = 'Four Pillars';
      obstacles.push(
        tileRect(7, 4, 2, 2),
        tileRect(21, 4, 2, 2),
        tileRect(7, 11, 2, 2),
        tileRect(21, 11, 2, 2)
      );
    } else if (templateId === 1) {
      templateName = 'Central Sanctum';
      obstacles.push(
        tileRect(13, 7, 4, 2),
        tileRect(5, 5, 2, 1),
        tileRect(23, 5, 2, 1),
        tileRect(5, 11, 2, 1),
        tileRect(23, 11, 2, 1)
      );
    } else if (templateId === 2) {
      templateName = 'Twin Barricades';
      obstacles.push(
        tileRect(8, 5, 2, 5),
        tileRect(20, 5, 2, 5),
        tileRect(14, 8, 2, 1)
      );
    } else {
      templateName = 'Cross Corridor';
      obstacles.push(
        tileRect(6, 4, 4, 1),
        tileRect(20, 4, 4, 1),
        tileRect(6, 12, 4, 1),
        tileRect(20, 12, 4, 1),
        tileRect(14, 5, 2, 2)
      );
    }
  }

  // Torches — start unlit in combat/cursed/boss rooms, pre-lit in safe rooms
  const torchPositions = [
    { x: 64, y: 24 },
    { x: 240, y: 24 },
    { x: 416, y: 24 },
    { x: 28, y: 136 },
    { x: CANVAS_W - 28, y: 136 },
    { x: 240, y: 184 },
  ];

  const props: Prop[] = torchPositions.map((pos, idx) => ({
    id: allocId(),
    kind: 'torch',
    x: pos.x,
    y: pos.y,
    radius: 6,
    hp: 999,
    destructible: false,
    // Keep the player's starting torch near spawn lit on room 0, or all lit in safe rooms
    lit: isSafeRoom || (roomIndex === 0 && floor === 1 && idx === 5),
    turretTimer: 0.4 + Math.random() * 0.8,
  }));

  if (effectiveType === 'merchant') {
    props.push({
      id: allocId(),
      kind: 'merchant',
      x: 240,
      y: 112,
      radius: 9,
      hp: 999,
      destructible: false,
    });
  } else if (effectiveType === 'shrine') {
    props.push({
      id: allocId(),
      kind: 'shrine',
      x: 240,
      y: 118,
      radius: 10,
      hp: 999,
      destructible: false,
      used: false,
    });
  }

  // Destructible urns and crates
  const propCount = isSafeRoom ? 3 : isBossRoom ? 4 : 6;
  for (let i = 0; i < propCount; i++) {
    for (let attempt = 0; attempt < 25; attempt++) {
      const px = 42 + Math.random() * (CANVAS_W - 84);
      const py = 46 + Math.random() * (CANVAS_H - 98);
      if (Math.hypot(px - PLAYER_SPAWN_X, py - PLAYER_SPAWN_Y) < 68) continue;
      if (isSafeRoom && Math.hypot(px - 240, py - 115) < 52) continue;
      if (pointBlocked(px, py, 14, obstacles)) continue;
      if (props.some((p) => Math.hypot(p.x - px, p.y - py) < 26)) continue;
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

  const bossInfo = getBossForFloor(floor);
  const enemies: Enemy[] = [];
  const ascHpScale = 1 + ascensionLevel * 0.22;

  if (isBossRoom) {
    const baseHp = bossInfo.variant === 'warden' ? 210 : bossInfo.variant === 'shade' ? 270 : 340;
    const bossHp = Math.round((baseHp + Math.max(0, floor - 3) * 120) * ascHpScale);
    enemies.push({
      id: allocId(),
      kind: 'boss',
      bossVariant: bossInfo.variant,
      name: bossInfo.name,
      x: CANVAS_W / 2,
      y: 78,
      vx: 0,
      vy: 0,
      radius: 13,
      hp: bossHp,
      maxHp: bossHp,
      speed: 38 + (floor - 1) * 4 + ascensionLevel * 4,
      damage: 2,
      xpValue: 38 + floor * 12,
      scoreValue: 550 * floor,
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
      blinkCooldown: 2.5,
    });
  } else if (!isSafeRoom) {
    const baseCount = 4 + floor * 2 + roomIndex * 2 + ascensionLevel;
    const count = effectiveType === 'cursed' ? Math.ceil(baseCount * 1.35) : baseCount;
    const pool: EnemyKind[] = ['slime', 'skeleton'];
    if (floor >= 1 && roomIndex >= 1) pool.push('imp');
    if (floor >= 2 || roomIndex >= 2) pool.push('brute');
    if (floor >= 2 || effectiveType === 'cursed') pool.push('shade');

    for (let i = 0; i < count; i++) {
      const kind = pool[Math.floor(Math.random() * pool.length)];
      const enemy = createEnemy(kind, floor, obstacles, enemies, undefined, ascensionLevel);
      if (enemy) enemies.push(enemy);
    }
  }

  const doors = buildDoorsForRoom(floor, roomIndex);
  const merchantItems =
    effectiveType === 'merchant' ? rollMerchantInventory(player, floor) : [];

  const room: RoomState = {
    floor,
    roomIndex,
    biome,
    biomeName: biomeInfo.name,
    roomType: effectiveType,
    isBossRoom,
    templateName,
    cols: ROOM_COLS,
    rows: ROOM_ROWS,
    tileSize: TILE_SIZE,
    floorVariants,
    obstacles,
    doors,
    gateLocked: enemies.length > 0,
    cleared: enemies.length === 0,
    bossRewardGiven: false,
    bossName: bossInfo.name,
    shrineUsed: false,
    merchantItems,
    cursedRewardPending: effectiveType === 'cursed',
  };

  return { room, props, enemies };
}

export function createEnemy(
  kind: EnemyKind,
  floor: number,
  obstacles: Rect[],
  existing: Enemy[],
  forcedPos?: { x: number; y: number },
  ascensionLevel = 0
): Enemy | null {
  let x = forcedPos?.x ?? 0;
  let y = forcedPos?.y ?? 0;
  const radius = kind === 'mini_slime' ? 5 : kind === 'brute' ? 9 : kind === 'boss' ? 13 : 7;

  if (!forcedPos) {
    let placed = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      const cx = 36 + Math.random() * (CANVAS_W - 72);
      const cy = 36 + Math.random() * (CANVAS_H - 108);
      if (Math.hypot(cx - PLAYER_SPAWN_X, cy - PLAYER_SPAWN_Y) < 96) continue;
      if (pointBlocked(cx, cy, radius + 6, obstacles)) continue;
      if (existing.some((e) => Math.hypot(e.x - cx, e.y - cy) < radius + e.radius + 10)) continue;
      x = cx;
      y = cy;
      placed = true;
      break;
    }
    if (!placed) return null;
  }

  const scale = (1 + (floor - 1) * 0.34) * (1 + ascensionLevel * 0.18);
  const statsByKind: Record<
    Exclude<EnemyKind, 'boss'>,
    { hp: number; speed: number; damage: number; xp: number; score: number }
  > = {
    slime: { hp: Math.round(22 * scale), speed: 42, damage: 1, xp: 4, score: 40 },
    mini_slime: { hp: Math.round(10 * scale), speed: 62, damage: 1, xp: 2, score: 20 },
    skeleton: { hp: Math.round(20 * scale), speed: 34, damage: 1, xp: 5, score: 65 },
    imp: { hp: Math.round(18 * scale), speed: 62, damage: 1, xp: 5, score: 85 },
    brute: { hp: Math.round(48 * scale), speed: 30, damage: 2, xp: 9, score: 125 },
    shade: { hp: Math.round(24 * scale), speed: 56, damage: 1, xp: 6, score: 95 },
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
    blinkCooldown: 0,
  };
}
