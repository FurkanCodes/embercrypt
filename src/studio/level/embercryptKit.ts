import { CRAFTED_ROOMS, CraftedRoom } from '../../game/craftedRooms';
import { getThemeArt } from '../../game/hd2d/themeArt';
import { queuePlaytest } from '../../game/playtest';
import { ROOM_COLS, ROOM_ROWS } from '../../game/rooms';
import { SCENERY } from '../../game/scenery';
import { getSprites } from '../../game/sprites';
import type { BiomeId, RoomType, SceneryKind } from '../../game/types';
import { EmbercryptView, FLOOR_OF_THEME } from './embercryptView';
import type { Cell, LevelKit, LevelRoom, Marker, PieceDef, Problem, ThemeDef, TileDef } from './levelKit';

const LAST_COL = ROOM_COLS - 1;
const LAST_ROW = ROOM_ROWS - 1;
const DOOR_COLS = [18, 19, 34, 35];
/** Room for four heroes side by side. */
const START: Marker = { label: 'Heroes start', col: 23, row: 29, w: 8, h: 2 };
/** Closer than this, an enemy rises on top of the heroes. */
const SAFE_TILES = 6;

const TILES: TileDef[] = [
  { code: '.', label: 'Floor', color: '#3a3549', holds: 'floor' },
  { code: ',', label: 'Carpet', color: '#7a2436', accent: '#92384a', pattern: 'dots', holds: 'floor' },
  { code: '*', label: 'Mosaic', color: '#49425c', accent: '#8a6a3a', pattern: 'diamond', holds: 'floor' },
  { code: '%', label: 'Broken floor', color: '#3a3549', accent: '#1b1724', pattern: 'dots', holds: 'floor' },
  { code: ':', label: 'Soil', color: '#37342f', accent: '#2c5a42', pattern: 'dots', holds: 'floor' },
  { code: 'w', label: 'Shallow water', color: '#15545f', accent: '#7fd0c4', pattern: 'dots', holds: 'floor' },
  { code: 'l', label: 'Lava', color: '#c93814', accent: '#ffd166', pattern: 'dots', holds: 'nothing' },
  { code: '#', label: 'Wall', color: '#8b84a4', accent: '#676081', pattern: 'bricks', holds: 'wall' },
  { code: 'P', label: 'Column', color: '#676081', accent: '#b4adc6', pattern: 'cross', stamp: 2, holds: 'nothing' },
  { code: '~', label: 'Pit', color: '#07060c', holds: 'nothing' },
  { code: '=', label: 'Bridge', color: '#5a4a6e', accent: '#d9a441', pattern: 'bars', holds: 'floor' },
  { code: '^', label: 'Floor trap', color: '#5c2a1e', accent: '#dde5f0', pattern: 'spikes', holds: 'nothing' },
];

export const SCENERY_LABELS: Record<SceneryKind, string> = {
  sarcophagus: 'Tomb',
  sarcophagus_open: 'Open tomb',
  altar: 'Altar',
  knight: 'Knight statue',
  angel: 'Angel statue',
  bookshelf: 'Bookshelf',
  stump: 'Broken column',
  dead_tree: 'Dead tree',
  fence: 'Iron fence',
  tomb_round: 'Gravestone',
  tomb_cross: 'Grave cross',
  tomb_broken: 'Broken grave',
  candelabra: 'Candelabra',
  candles: 'Candles',
  bones: 'Bones',
  skulls: 'Skull pile',
  rubble: 'Rubble',
  banner: 'Banner',
  chains: 'Chains',
  moonbeam: 'Light beam',
  glowcaps: 'Glowing mushrooms',
  giant_cap: 'Giant mushroom',
  wall_caps: 'Wall mushrooms',
  minecart: 'Mine cart',
  mine_post: 'Mine props',
  crystals: 'Crystals',
  lantern: 'Lantern',
  ribcage: 'Giant ribs',
  coffin: 'Coffin',
  tools: 'Miner’s tools',
  waterfall: 'Waterfall',
  roots: 'Hanging roots',
  root_knot: 'Tangled roots',
  saint: 'Hooded statue',
  boat: 'Old boat',
  boulders: 'Boulders',
  stalagmite: 'Stalagmites',
  forge: 'Forge',
  anvil: 'Anvil',
  crucible: 'Crucible',
  bellows: 'Bellows',
  weapon_rack: 'Weapon rack',
  slag_heap: 'Slag heap',
  lava_cracks: 'Lava cracks',
  idol: 'Fire idol',
  pyre_brazier: 'Pyre brazier',
  obelisk: 'Obsidian obelisk',
  fire_altar: 'Fire altar',
  strongbox: 'Strongbox',
  obsidian_spire: 'Obsidian spire',
  iron_cage: 'Iron cage',
  chain_post: 'Chain post',
  lava_fall: 'Lava fall',
  cult_banner: 'Cult banner',
  furnace_grate: 'Furnace grate',
};

const CATACOMB_TILES: ThemeDef['tileLooks'] = {
  '.': { color: '#2c4146' },
  ',': { label: 'Mine track', color: '#4a3222', accent: '#a9bac0', pattern: 'bars' },
  '*': { label: 'Mossy tiles', color: '#3f7774', accent: '#78998d' },
  '%': { color: '#2c4146', accent: '#182729' },
  ':': { label: 'Mud', color: '#3b3a34', accent: '#65695c' },
  '#': { color: '#739b94', accent: '#4d7474' },
  P: { label: 'Rock column', color: '#4d7474', accent: '#57965a' },
};

const SANCTUM_TILES: ThemeDef['tileLooks'] = {
  '.': { color: '#3d2d2a' },
  ',': { label: 'Iron grating', color: '#3d3538', accent: '#d96226', pattern: 'bars' },
  '*': { label: 'Brass inlay', color: '#4a3732', accent: '#c27a34' },
  '%': { color: '#3d2d2a', accent: '#241816' },
  ':': { label: 'Volcanic ash', color: '#2e2220', accent: '#b84a1b' },
  '#': { color: '#876b62', accent: '#4c3835' },
  P: { label: 'Obsidian column', color: '#4c3835', accent: '#ff7b29' },
};

const THEME_LABELS: Record<BiomeId, string> = { crypt: 'Crypt', catacombs: 'Catacombs', sanctum: 'Sanctum' };

function beamIcon(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(127, 157, 255, 0.55)';
  for (let y = 0; y < 24; y++) ctx.fillRect(18 - y / 2, y, 10, 1);
  ctx.fillStyle = 'rgba(190, 205, 255, 0.85)';
  ctx.fillRect(4, 24, 18, 5);
  return canvas;
}

function buildPieces(): PieceDef[] {
  const atlases = (Object.keys(THEME_LABELS) as BiomeId[]).flatMap((id) => getThemeArt(id)?.scenery ?? []);
  const sprites = getSprites();
  const scenery = (Object.keys(SCENERY) as SceneryKind[]).map((id): PieceDef => {
    const { tiles, wall } = SCENERY[id];
    const atlas = atlases.find((a) => a.rects[id]);
    const rect = atlas?.rects[id];
    let icon = beamIcon();
    if (atlas && rect) {
      icon = document.createElement('canvas');
      icon.width = rect.w * 2;
      icon.height = rect.h * 2;
      const { width, height } = atlas.color;
      icon.getContext('2d')!.drawImage(atlas.color, -Math.round(rect.uv[0] * width), -Math.round((1 - rect.uv[3]) * height));
    }
    const on = id === 'moonbeam' ? 'anywhere' : wall ? 'wall' : 'floor';
    return { id, label: SCENERY_LABELS[id], layer: 'scenery', tiles, on, icon, iconScale: 32 };
  });
  const prop = (id: string, label: string, icon: HTMLCanvasElement): PieceDef => ({
    id,
    label,
    layer: 'props',
    tiles: 1,
    on: 'floor',
    icon,
    // Larger than life, so they're easy to spot on the map.
    iconScale: 11,
  });
  return [
    ...scenery,
    prop('torch', 'Torch', sprites.torchLit[0]),
    prop('barrel', 'Ember barrel', sprites.barrel),
    prop('urn', 'Urn', sprites.urn),
    prop('crate', 'Crate', sprites.crate),
  ];
}

function markersFor(room: LevelRoom): Marker[] {
  const markers: Marker[] = [
    { label: 'Door', col: 18, row: 0, w: 2, h: 1 },
    { label: 'Door', col: 34, row: 0, w: 2, h: 1 },
    START,
  ];
  if (room.use === 'safe') markers.push({ label: 'Shop', col: 25, row: 14, w: 4, h: 3 });
  if (room.use === 'boss') markers.push({ label: 'Boss', col: 25, row: 6, w: 4, h: 4 });
  if (room.use === 'title') markers.push({ label: 'Fire', col: 26, row: 16, w: 2, h: 2 });
  return markers;
}

function checkRoom(room: LevelRoom): Problem[] {
  const problems: Problem[] = [];
  const report = (level: Problem['level'], text: string, cells: Cell[] = []) => problems.push({ level, text, cells });
  const key = (c: number, r: number) => r * ROOM_COLS + c;
  const blocked = new Set<number>();
  room.rows.forEach((row, r) => [...row].forEach((ch, c) => '#P~l'.includes(ch) && blocked.add(key(c, r))));
  for (const [kind, c, r] of room.scenery) {
    const def = SCENERY[kind as SceneryKind];
    if (def?.solid) for (let i = 0; i < def.tiles; i++) blocked.add(key(c + i, r));
  }

  for (const m of markersFor(room)) {
    if (m.label === 'Door') continue;
    const cells: Cell[] = [];
    for (let r = m.row; r < m.row + m.h; r++) {
      for (let c = m.col; c < m.col + m.w; c++) if (blocked.has(key(c, r)) || room.rows[r][c] === '^') cells.push([c, r]);
    }
    if (cells.length > 0) report('error', `Something is in the way where it says “${m.label}”`, cells);
  }

  const reached = new Set<number>([key(27, 30)]);
  const queue: Cell[] = [[27, 30]];
  for (const [c, r] of queue) {
    for (const [x, y] of [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]]) {
      const k = key(x, y);
      if (x < 0 || y < 0 || x > LAST_COL || y > LAST_ROW || blocked.has(k) || reached.has(k)) continue;
      reached.add(k);
      queue.push([x, y]);
    }
  }
  const cutOff = (cells: Cell[]) => cells.filter(([c, r]) => !reached.has(key(c, r)));

  const doors = cutOff(DOOR_COLS.map((c): Cell => [c, 0]));
  if (doors.length > 0) report('error', 'Heroes can’t walk to a door', doors);
  const lost = cutOff(room.props.map(([, c, r]): Cell => [c, r]));
  if (lost.length > 0) report('warning', 'Heroes can’t reach some torches, barrels or urns', lost);

  if (room.use === 'fight') {
    if (room.waves.length === 0) report('error', 'A fight needs at least one wave');
    room.waves.forEach((wave, w) => {
      if (wave.spots.length === 0) report('error', `Wave ${w + 1} has no spawn points`);
      if (wave.kinds.length === 0) report('warning', `Wave ${w + 1} has no enemies picked, so it uses any`);
      const stuck = cutOff(wave.spots);
      if (stuck.length > 0) report('error', `Wave ${w + 1} enemies would be trapped`, stuck);
      const close = wave.spots.filter(([c, r]) => Math.hypot(c - 26.5, r - 29.5) < SAFE_TILES);
      if (close.length > 0) report('warning', `Wave ${w + 1} rises right where the heroes start`, close);
    });
    if (!room.props.some(([kind]) => kind === 'torch')) report('warning', 'No torches, so heroes have no light to fight in');
  }

  const sealed: Cell[] = [];
  const stumps: Cell[] = [];
  const used = new Set<number>();
  const column = (c: number, r: number) => room.rows[r]?.[c] === 'P' && !used.has(key(c, r));
  for (let r = 0; r < ROOM_ROWS; r++) {
    for (let c = 0; c < ROOM_COLS; c++) {
      if (!blocked.has(key(c, r)) && !reached.has(key(c, r))) sealed.push([c, r]);
      if (!column(c, r)) continue;
      const whole = column(c + 1, r) && column(c, r + 1) && column(c + 1, r + 1);
      if (whole) for (const k of [key(c, r), key(c + 1, r), key(c, r + 1), key(c + 1, r + 1)]) used.add(k);
      else stumps.push([c, r]);
    }
  }
  if (sealed.length > 0) report('warning', 'Part of the floor is sealed off', sealed);
  if (stumps.length > 0) report('warning', 'Columns that aren’t 2×2 show as stumps', stumps);
  return problems;
}

export function createEmbercryptKit(): LevelKit {
  const sprites = getSprites();
  const pieces = buildPieces();
  const common = ['.', '#', 'P', '~', '=', '^'];
  const props = pieces.filter((p) => p.layer === 'props').map((p) => p.id);
  return {
    cols: ROOM_COLS,
    rows: ROOM_ROWS,
    baseTile: '.',
    tiles: TILES,
    pieces,
    enemies: [
      { id: 'slime', label: 'Slime', icon: sprites.slime[0].normal },
      { id: 'skeleton', label: 'Skeleton', icon: sprites.skeleton[0].normal },
      { id: 'imp', label: 'Imp', icon: sprites.imp[0].normal },
      { id: 'brute', label: 'Brute', icon: sprites.brute[0].normal },
      { id: 'shade', label: 'Shade', icon: sprites.shade[0].normal },
    ],
    enemyNote: (room) => {
      const count = 'The game sets how many come, based on floor and party size.';
      if (room.theme === 'crypt') {
        return `${count} On floor 1, imps start in fight 2, brutes in fight 3, and shades only come in cursed rooms.`;
      }
      return `${count} Imps start in fight 2.`;
    },
    themes: (Object.keys(THEME_LABELS) as BiomeId[]).map((id) => {
      const art = getThemeArt(id);
      return {
        id,
        label: `${THEME_LABELS[id]} (floor ${FLOOR_OF_THEME[id]})`,
        tiles: art
          ? TILES.map((t) => t.code).filter(
              (code) => (code !== 'w' || id === 'catacombs') && (code !== 'l' || id === 'sanctum')
            )
          : common,
        tileLooks: id === 'catacombs' ? CATACOMB_TILES : id === 'sanctum' ? SANCTUM_TILES : undefined,
        pieces: art ? [...Object.keys(art.scenery.rects), 'moonbeam', ...props] : props,
        note: art ? undefined : `${THEME_LABELS[id]} scenery isn’t drawn yet. You can still lay out rooms and waves.`,
      };
    }),
    uses: [
      { id: 'fight', label: 'Fight', hasWaves: true },
      { id: 'boss', label: 'Boss arena', hasWaves: false },
      { id: 'safe', label: 'Market and shrine', hasWaves: false },
      { id: 'title', label: 'Behind the main menu', hasWaves: false },
    ],
    savedRooms: () => structuredClone(CRAFTED_ROOMS) as unknown as LevelRoom[],
    newRoom: (theme, use, name) => {
      const rows = Array.from({ length: ROOM_ROWS }, (_, r) =>
        Array.from({ length: ROOM_COLS }, (_, c) => {
          if (r === 0) return DOOR_COLS.includes(c) ? '.' : '#';
          return r === LAST_ROW || c === 0 || c === LAST_COL ? '#' : '.';
        }).join('')
      );
      return {
        name,
        theme,
        use,
        draft: true,
        rows,
        scenery: [],
        props: [['torch', 21, 28], ['torch', 32, 28], ['torch', 15, 5], ['torch', 38, 5]],
        waves: use === 'fight' ? [{ kinds: ['skeleton', 'slime'], spots: [[22, 10], [27, 8], [31, 10]] }] : [],
      };
    },
    isLocked: (c, r) => r === 0 || c === 0 || r === LAST_ROW || c === LAST_COL,
    markers: markersFor,
    check: checkRoom,
    playOptions: [
      { id: '0', label: 'as fight 1' },
      { id: '1', label: 'as fight 2' },
      { id: '2', label: 'as fight 3' },
    ],
    play: (room, option) => {
      const roomType: RoomType = room.use === 'boss' ? 'boss' : room.use === 'safe' ? 'merchant' : 'combat';
      // The menu room has no place in a run, so walk around it as an empty fight.
      const use = room.use === 'title' ? 'fight' : room.use;
      return queuePlaytest({
        room: { ...room, use } as unknown as CraftedRoom,
        floor: FLOOR_OF_THEME[room.theme as BiomeId],
        roomIndex: room.use === 'boss' ? 3 : room.use === 'fight' ? Number(option) : 1,
        roomType,
      });
    },
    createView: () => EmbercryptView.create(),
  };
}
