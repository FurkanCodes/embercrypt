# Embercrypt handover: big explorable areas

Read `CLAUDE.md` in the repo root first. It is the project guide (commands, file map, art, room and speed rules) and applies to any assistant.

## Where things stand

- The first big explorable Crypt area is built and merged to `main`. The owner played it and said it looks great.
- Every solo floor is now a big area, then the boss: Crypt, Catacombs (over a lake), Sanctum (over a lava sea), and the endless floors. Co-op still uses the normal rooms. The Catacombs and Sanctum are on `feature/all-areas`, not merged yet. Add `?seed=7` to the game's address to always build the same layout; those runs don't save records.
- A push to `main` deploys to https://furkancodes.github.io/embercrypt/. Push only when the owner says so.

## Why it exists

Levels felt repetitive. The owner likes Path of Exile 2's uneven edges, spaces that open and close, props grouped into small scenes, and something visible below the edge, but not its huge mazes.

Decisions agreed with the owner:
- Bigger areas joined from handmade pieces, 3-5 minutes each, then the boss arena.
- Fights don't lock doors. Sleeping packs wake when a hero comes near or hits them.
- Co-op players may split up freely. Only the boss arena locks, once everyone is in.
- The camera stays as it is. The less boxy look comes from jagged edges and diagonal paths.
- Solo Crypt came first; the owner then asked for the other floors. Co-op areas haven't been asked for yet.

## What was built

- **Eight pieces per theme:** one start, four main-path, two side pieces with rewards (something to smash open and a shrine) and the boss gate.
- **Joiner:** uses 6 or 7 pieces per run, mirrors some, and links them with slanted bridges or rubble paths. There is one main path plus 1-2 short side paths that end in a reward. Floor space is about 4x a normal room.
- **Look:** tile staircases are drawn as real slants, over brick cliffs with sunken ruins and mist below. Walls stay low where they would hide the floor behind them.
- **Play:** 58-89 enemies asleep in packs, a minimap that fills in as you explore, a merchant beside the boss gate, and a gate that leads to the existing boss arena.
- **Speed:** floor, walls and scenery are split into 16x16-tile sections, and those out of view are skipped.

| File | What it does |
|---|---|
| `src/game/areas.ts` | Joins pieces, fills in enemies and props, reads `?seed=` |
| `scripts/area-pieces/` | Drawings of the pieces; `build.mjs` turns them into `src/game/data/areaPieces.json` |
| `src/game/engine/packs.ts` | Waking sleeping packs |
| `src/game/engine/collision.ts` | `pushOffSlants` keeps characters out of slanted corners |
| `src/game/hd2d/areaShape.ts` | Slanted outlines, wall heights |
| `src/game/hd2d/areaGround.ts` | Floor sections, cliffs, ruins, mist |
| `src/game/hd2d/areaMap.ts` | Minimap |
| `scripts/check-areas.mjs` | Checks that generated layouts are reachable |

`room.area` marks an area. Keep area-only behaviour behind it so normal rooms don't change. Use `room.cols`, `room.rows`, `room.worldW` and `room.worldH`, not the fixed room size.

## Adding a piece

Draw it in the theme's file in `scripts/area-pieces/` and run `node scripts/area-pieces/build.mjs "Piece Name"`, which prints the map and anything cut off. Don't edit the JSON by hand; the Level Designer can't open pieces yet. All positions are `[column, row]`, counted from 0 at the piece's top-left.

- `rows`: the map, one character per tile. `~` is the drop, and it should surround the piece. The other characters match normal rooms (see `CLAUDE.md` and `FLOOR_CHARS` in `craftedRooms.ts`).
- `role`: `start`, `path`, `side` or `gate`.
- `sockets`: ledges where a link can start, as `[side, column, row]` with side `n`, `s`, `e` or `w`.
- `packs`: `[column, row, how many]`.
- `scenery` and `props`: `[name, column, row]`.
- `start`, `door` and `reward` are only for the pieces that need them.

Then run `node scripts/check-areas.mjs 500` (it must say 0 bad), run `npm run build`, and look at a few seeds in the game.

## What was checked

- 500 generated layouts per theme: the boss gate and every reward can be reached in all of them, without crossing lava. The slowest took 26 ms to plan.
- A bot that couldn't die played ten seeds through floors 1-4, bosses weakened. It cleared all 40 areas, in 56-105 s each.
- 4K window, 24 enemies awake, M5 Mac: areas 6.8-7.7 ms typical and 9-11 ms for the slowest 1%; normal rooms 6.6-6.8 ms and 9 ms. No shaders compiled during play. (The game caps the scene at about 2.3 million pixels and scales it up.)
- Loading an area freezes the game for 0.13-0.17 s.

## Known gaps

- Only four main-path pieces per theme, and each run uses three or four, so places repeat quickly.
- You can run past sleeping packs, so the 3-5 minute goal is unproven for a real player.
- Solo no longer has cursed rooms, because areas replaced the rooms they appeared in.
- One 24 ms frame in the Sanctum speed test was not explained.
- Not built: co-op in areas. Not tested: slower computers, difficulty for a real player.

## Suggested next steps (not yet approved by the owner)

1. Add 4-6 more main-path pieces per theme, each with its own shape and scene.
2. Give players a reason to fight packs instead of running past them.
3. Make areas work in co-op.

## Working rules

- Start substantial work on a fresh `feature/<name>` branch from an up-to-date `main`.
- Commits are authored by the owner, with no AI credit or co-author lines.
- Draw all art in code: no AI images, no downloads.
- Keep replies to the owner short and plain.
