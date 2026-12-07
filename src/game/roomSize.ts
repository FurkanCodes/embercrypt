/** Kept apart from `rooms.ts`, so files that load in a circle with it can use these while they load. */
export const TILE_SIZE = 16;
export const CANVAS_W = 480; // viewport width
export const CANVAS_H = 272; // viewport height
export const ROOM_COLS = 54;
export const ROOM_ROWS = 34;
export const WORLD_W = ROOM_COLS * TILE_SIZE; // 864
export const WORLD_H = ROOM_ROWS * TILE_SIZE; // 544
export const PLAYER_SPAWN_X = WORLD_W / 2; // 432
export const PLAYER_SPAWN_Y = WORLD_H - 64; // 480
