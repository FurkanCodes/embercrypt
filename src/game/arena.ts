import { headToward, tilesBySteps } from './engine/pathing';
import type { MissionKind } from './missions';
import { ENEMY_HITS, LAST_STAND, TRAIT_RULES } from './balance';
import { damagePlayer } from './engine/combat';
import type { GameEngine } from './engine/GameEngine';
import { createInitialPlayer } from './engine/helpers';
import { readGear } from './gear';
import { buildPack } from './hordes';
import { generateHubRoom } from './hub';
import { PASSIVES } from './passives';
import { generateRoom, ROOM_COLS, ROOM_ROWS, TILE_SIZE } from './rooms';
import { gemFits, getSkill, heatLimit, skillsFor, waitFor } from './skills';
import { GEMS } from './skills/gems';
import type { Enemy, Player, WeaponId } from './types';
import { getUpgradeById } from './upgrades';

/** Test fights for comparing builds. Only `scripts/arena.mjs` runs this. */

export interface TestBuild {
  name: string;
  hero?: WeaponId;
  skills: string[];
  gems: string[][];
  forms?: string[];
  passives: string[];
  law?: string;
  relics?: string[];
  /** Never casts. */
  clicks?: boolean;
  /** Fires and casts without looking at the Heat. */
  careless?: boolean;
}

interface Result {
  build: string;
  encounter: string;
  cleared: boolean;
  lived: boolean;
  sec: number;
  dealt: number;
  taken: number;
  warded: number;
  burnouts: number;
  sources: Record<string, number>;
  lowest: number;
  /** The share of the enemies' health left at the end. */
  left: number;
}

const take = (branch: string, count: number) => Array.from({ length: count }, (_, i) => `${branch}.${i + 1}`);
const MAGE = ['fireball', 'pyre_pillar', 'cinder_well', 'cinder_aura'];

export const TEST_BUILDS: TestBuild[] = [
  { name: 'No build', skills: MAGE, gems: [[], [], [], []], passives: [] },
  { name: 'Left click only', skills: MAGE, gems: [[], [], [], []], passives: take('inferno', 8), clicks: true },
  { name: 'Attack speed', skills: MAGE, gems: [[], [], [], []], passives: [], clicks: true, relics: ['rapid_cast', 'rapid_cast', 'rapid_cast', 'rapid_cast', 'heavy_cinder', 'heavy_cinder', 'heavy_cinder', 'heavy_cinder', 'twin_volley'] },
  // Flawed on purpose, each in one way. Same budget as the others.
  { name: 'All damage', skills: ['fireball', 'pyre_pillar', 'cinder_well', 'flare_nova'], gems: [['overburn', 'split'], ['overburn', 'echo'], ['overburn', 'widen'], ['overburn', 'widen']], passives: [...take('inferno', 8), 'gravity.1', 'gravity.4', 'gravity.5', 'lantern.3'].filter((id) => id !== 'inferno.2') },
  { name: 'All defence', skills: ['rime_aura', 'cinder_well', 'ash_skin', 'fireball'], gems: [['widen'], ['reserve', 'vacuum'], ['widen'], ['frost', 'reserve']], passives: [...take('gravity', 3), ...take('lantern', 2), ...take('inferno', 2), 'gravity.4', 'lantern.3', 'inferno.3', 'gravity.5', 'lantern.4'] },
  { name: 'All Heat', skills: ['fireball', 'pyre_pillar', 'cinder_well', 'flare_nova'], gems: [['overburn', 'split'], ['overburn', 'split'], ['overburn', 'split'], ['overburn', 'widen']], passives: [...take('gravity', 7), ...take('inferno', 5)], careless: true },
  // The reference builds, and one nobody planned. All spend the same: 12 passive points and 2 gems a skill.
  { name: 'Wildfire', skills: ['fireball', 'pyre_pillar', 'cinder_well', 'flare_nova'], gems: [['split', 'linger'], ['echo', 'widen'], ['widen', 'linger'], ['widen', 'vacuum']], passives: [...take('inferno', 8), ...take('gravity', 4)] },
  { name: 'Shatter', skills: ['fireball', 'pyre_pillar', 'cinder_well', 'rime_aura'], gems: [['frost', 'split'], ['storm', 'widen'], ['storm', 'reserve'], ['widen', 'catalyst']], passives: [...take('lantern', 7), ...take('gravity', 5)] },
  { name: 'Singularity', skills: ['cinder_well', 'pyre_pillar', 'fireball', 'emberstep'], gems: [['overburn', 'echo'], ['storm', 'widen'], ['vacuum', 'split'], ['vacuum', 'widen']], passives: [...take('gravity', 8), ...take('lantern', 4)] },
  { name: 'Frozen Furnace', skills: ['fireball', 'pyre_pillar', 'cinder_well', 'rime_aura'], gems: [['frost', 'split'], ['storm', 'overburn'], ['frost', 'overburn'], ['widen', 'overburn']], passives: [...take('lantern', 5), ...take('gravity', 7)], law: 'imprisonment' },
  // Ash Marauder & Solarian Knight parity builds (same 12-point budget).
  { name: 'Powder Keg', hero: 'scattergun', skills: ['blast_keg', 'breach_charge', 'powder_trail', 'flare_nova'], gems: [['widen', 'linger'], ['frost', 'widen'], ['echo', 'widen'], ['widen', 'vacuum']], passives: [...take('powder', 8), ...take('scrapper', 4)] },
  { name: 'Scrapper Bruiser', hero: 'scattergun', skills: ['chain_hook', 'breach_charge', 'blast_keg', 'ash_skin'], gems: [['widen', 'storm'], ['frost', 'widen'], ['widen', 'reserve'], ['widen', 'reserve']], passives: [...take('scrapper', 8), ...take('powder', 4)] },
  { name: 'Furnace Rage', hero: 'scattergun', skills: ['blast_keg', 'powder_trail', 'breach_charge', 'cinder_aura'], gems: [['overburn', 'widen'], ['overburn', 'echo'], ['overburn', 'widen'], ['widen', 'overburn']], passives: [...take('furnace', 8), ...take('powder', 4)] },
  { name: 'Oath Parry', hero: 'lance', skills: ['aegis_parry', 'oath_seal', 'sunfall', 'zeal_aura'], gems: [['storm', 'reserve'], ['widen', 'frost'], ['widen', 'storm'], ['widen']], passives: [...take('oath', 8), ...take('dawn', 4)] },
  { name: 'Dawn Aura', hero: 'lance', skills: ['dawn_banner', 'oath_seal', 'sunfall', 'cinder_aura'], gems: [['widen', 'frost'], ['storm', 'widen'], ['widen', 'catalyst'], ['widen', 'frost']], passives: [...take('dawn', 8), ...take('oath', 4)] },
  { name: 'Storm Lancer', hero: 'lance', skills: ['sunfall', 'oath_seal', 'aegis_parry', 'zeal_aura'], gems: [['storm', 'widen'], ['frost', 'vacuum'], ['storm', 'reserve'], ['widen']], passives: [...take('lancer', 8), ...take('oath', 4)] },
];

/** The bot notices this share of enemy shots in time. Nobody dodges them all. */
const SEEN = 55;

const ENCOUNTERS = ['Horde of 40', 'Armoured elites', 'Mender pack', 'Fast elite', 'Formation', 'Sustained', 'Boss'] as const;
/** Seconds between the waves of the long fight, and how many come. */
const WAVE_EVERY = 12;
const WAVES = 6;

/** Any skills, gems and passives that are allowed, as many as a real build has. */
function randomBuild(): TestBuild {
  const pick = <T>(list: T[], n: number): T[] => [...list].sort(() => Math.random() - 0.5).slice(0, n);
  const skills = pick(skillsFor('wand').map((s) => s.id), 4);
  const gems = skills.map((id) => pick(GEMS.filter((g) => gemFits(g, getSkill(id))).map((g) => g.id), 2));
  const spent = PASSIVES.wand.map((b) => ({ id: b.id, n: 0 }));
  for (let i = 0; i < 12; ) {
    const branch = spent[Math.floor(Math.random() * spent.length)];
    if (branch.n >= 8) continue;
    branch.n++;
    i++;
  }
  return { name: 'Random builds', skills, gems, passives: spent.flatMap(({ id, n }) => take(id, n)) };
}

let nextWave: (tier: number) => Enemy[];

function enter(engine: GameEngine, build: TestBuild, encounter: string, tier: number, viral = false): Player {
  const hero = build.hero ?? 'wand';
  const gear = readGear({ ...build, forms: build.forms ?? ['', '', '', ''] }, hero);
  const p = createInitialPlayer('p1', 0, 'P1', hero, tier - 1, gear);
  if (viral) p.viralAuto = true;
  for (const id of build.relics ?? []) getUpgradeById(id)!.apply(p);
  engine.players = [p];
  engine.mode = 'playing';
  const hall = generateHubRoom();
  const edge = (c: number, r: number) => c < 6 || r < 4 || c >= ROOM_COLS - 6 || r >= ROOM_ROWS - 4;
  hall.room.tiles = Array.from({ length: ROOM_ROWS }, (_, r) => Array.from({ length: ROOM_COLS }, (_, c) => (edge(c, r) ? 'wall' : 'floor')));
  Object.assign(hall.room, { roomType: 'combat', scenery: [], obstacles: [] });
  const middle = { x: (ROOM_COLS / 2) * TILE_SIZE, y: (ROOM_ROWS / 2) * TILE_SIZE };
  const pack = (size: number, power: number, stage = 1): Enemy[] => {
    const places = Array.from({ length: size }, (_, i) => ({ x: middle.x - 130 + (i % 10) * 28, y: middle.y - 130 + Math.floor(i / 10) * 18 }));
    return buildPack(hall.room.tiles, places, { theme: 'crypt', stage, variety: 0, power, ascension: tier - 1, kind: 'hunt', players: 1, pack: 1, ...(size < 12 ? { leaders: 1 } : {}), rnd: Math.random });
  };
  nextWave = () => around(pack(14, 2), middle).map((e) => Object.assign(e, { asleep: false, roaming: false, xpValue: 0 }));
  let foes: Enemy[];
  if (encounter === 'Horde of 40') foes = [...pack(24, 2), ...pack(24, 2)].filter((e) => !e.elite).slice(0, 40);
  else if (encounter === 'Formation') foes = formation(pack, middle);
  else if (encounter === 'Sustained') foes = around(pack(14, 2), middle);
  else if (encounter === 'Boss') foes = generateRoom(1, 1, 'boss', p, tier - 1, 1, false, true).enemies.filter((e) => e.kind === 'boss');
  else {
    const leaders = Array.from({ length: 4 }, () => pack(8, 2, 2).find((e) => e.elite)!);
    foes = encounter === 'Armoured elites' ? leaders : encounter === 'Fast elite' ? [leaders[0]] : pack(16, 2, 2);
    leaders.forEach((e, i) => (e.x += i * 30));
    if (encounter === 'Fast elite') foes[0].speed *= 2;
    setTraits(encounter, foes);
  }
  for (const e of foes) Object.assign(e, { asleep: false, roaming: false, xpValue: 0 });
  // The engine's own way in, so nothing from the last fight is left over.
  (engine as unknown as { enterRoom(room: unknown, floor: number, preview: boolean): void }).enterRoom({ ...hall, enemies: foes }, 1, false);
  p.x = middle.x;
  p.y = middle.y + 90;
  return p;
}

/** The same crowd, closing in from four sides. */
function around(foes: Enemy[], middle: { x: number; y: number }): Enemy[] {
  foes.forEach((e, i) => {
    const angle = (i % 4) * (Math.PI / 2) + 0.3;
    e.x = middle.x + Math.cos(angle) * (170 + (i % 5) * 8);
    e.y = middle.y + 40 + Math.sin(angle) * (125 + (i % 3) * 8);
  });
  return foes;
}

/** A mender behind two armoured guards, and a crowd from every side. */
function formation(pack: (size: number, power: number, stage?: number) => Enemy[], middle: { x: number; y: number }): Enemy[] {
  const leaders = Array.from({ length: 3 }, () => pack(8, 2, 2).find((e) => e.elite)!);
  const crowd = around(pack(24, 2).filter((e) => !e.elite), middle);
  leaders.forEach((e, i) => {
    e.trait = i === 0 ? 'mender' : 'armoured';
    e.barrier = undefined;
    e.x = middle.x + [0, -34, 34][i];
    e.y = middle.y - (i === 0 ? 130 : 90);
  });
  return [...leaders, ...crowd];
}

/** Each encounter asks its own question, whatever the pack rolled. */
function setTraits(encounter: string, foes: Enemy[]): void {
  for (const e of foes) e.trait = e.barrier = undefined;
  const leader = foes.find((e) => e.elite);
  if (encounter === 'Armoured elites') for (const e of foes) e.trait = 'armoured';
  else if (encounter === 'Mender pack' && leader) leader.trait = 'mender';
  else if (encounter === 'Fast elite' && leader) {
    leader.trait = 'warded';
    leader.barrier = leader.maxHp * TRAIT_RULES.warded.share;
  }
}

let route: { key: string; steps: Int32Array } | undefined;

/** A point a little way along the route. The game's own paths stop short of the far end of a big area. */
function waypoint(engine: GameEngine, p: Player, goal: { x: number; y: number }): { x: number; y: number } {
  const { room } = engine;
  const { cols, rows } = room;
  const to = Math.floor(goal.y / TILE_SIZE) * cols + Math.floor(goal.x / TILE_SIZE);
  const key = `${room.floor},${cols},${to}`;
  const open = (i: number) => !['wall', 'pillar', 'block', 'chasm', undefined].includes(room.tiles[Math.floor(i / cols)]?.[i % cols]);
  const beside = (i: number) => [i - 1, i + 1, i - cols, i + cols].filter((n) => n >= 0 && n < cols * rows);
  if (route?.key !== key) {
    const steps = new Int32Array(cols * rows).fill(-1);
    steps[to] = 0;
    const queue = [to];
    for (let head = 0; head < queue.length; head++) {
      for (const n of beside(queue[head])) {
        if (steps[n] >= 0 || !open(n)) continue;
        steps[n] = steps[queue[head]] + 1;
        queue.push(n);
      }
    }
    route = { key, steps };
  }
  let at = Math.floor(p.y / TILE_SIZE) * cols + Math.floor(p.x / TILE_SIZE);
  // Off the route, in a corner say: get back onto it at the nearest tile.
  if (route.steps[at] < 0) {
    for (let reach = 1; reach < 8 && route.steps[at] < 0; reach++) {
      at = [-reach, reach, -reach * cols, reach * cols].map((d) => at + d).find((n) => route!.steps[n] >= 0) ?? at;
    }
  }
  for (let i = 0; i < 6 && route.steps[at] > 0; i++) at = beside(at).find((n) => route!.steps[n] === route!.steps[at] - 1) ?? at;
  return { x: (at % cols) * TILE_SIZE + TILE_SIZE / 2, y: Math.floor(at / cols) * TILE_SIZE + TILE_SIZE / 2 };
}

/** Circles the nearest enemy at arm's length, dashes out of trouble and casts what is ready. */
function play(engine: GameEngine, p: Player, build: TestBuild, held: number[], goal?: { x: number; y: number }): void {
  const { input } = engine;
  // Survive: cast bit 0 is Release (raising other bits would cast skills / waste Heat) and skills fire
  // themselves — the bot sends ONLY bit 0, when a Release is worth it or Burnout needs cooling.
  const surviveBot = p.lawIgnored;
  if (surviveBot) input.casts = p.heat >= 85 || p.burntOut ? 1 : 0;
  // On a mission, only what is up and close is fought.
  const foes = engine.enemies.filter((e) => e.hp > 0 && e.state !== 'spawning' && (!goal || (!e.asleep && Math.hypot(e.x - p.x, e.y - p.y) < 210)));
  const near = [...foes].sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
  const target = near.find((e) => e.elite && Math.hypot(e.x - p.x, e.y - p.y) < 130) ?? near[0];
  input.firing = false;
  input.up = input.down = input.left = input.right = false;
  const step = goal && waypoint(engine, p, goal);
  const way = step ? headToward(engine.room, p, step.x, step.y) : undefined;
  const steer = (x: number, y: number) => {
    input.right = x > 0.38;
    input.left = x < -0.38;
    input.down = y > 0.38;
    input.up = y < -0.38;
  };
  if (!target) {
    // Eight directions only, so lean into the smaller part or a corner holds the bot for ever.
    if (way) steer(way[0] * 1.5, way[1] * 1.5);
    return;
  }
  engine.practiceAim = { x: target.x, y: target.y };
  input.mouseX = target.x;
  input.mouseY = target.y;
  // Away from everyone close, and around the middle so as not to end up in a corner.
  let mx = 0;
  let my = 0;
  const keepDist = p.weaponId === 'scattergun' ? 60 : 95;
  for (const e of near.slice(0, 12)) {
    const d = Math.max(8, Math.hypot(e.x - p.x, e.y - p.y));
    if (d > keepDist) continue;
    mx += (p.x - e.x) / (d * d);
    my += (p.y - e.y) / (d * d);
  }
  const cx = (ROOM_COLS / 2) * TILE_SIZE - p.x;
  const cy = (ROOM_ROWS / 2) * TILE_SIZE - p.y;
  const out = Math.hypot(cx, cy) / 150;
  if (way) {
    // Onwards, unless something is in the way.
    mx += way[0] * 0.012;
    my += way[1] * 0.012;
  } else {
    mx += (cx / 150) * out * 0.03 - (cy / 150) * 0.012;
    my += (cy / 150) * out * 0.03 + (cx / 150) * 0.012;
  }
  const size = Math.hypot(mx, my);
  if (size > 0.004) steer(mx / size, my / size);
  const gap = Math.hypot(near[0].x - p.x, near[0].y - p.y) - near[0].radius;
  const shot = engine.projectiles.some((s) => s.owner === 'enemy' && s.id % 100 < SEEN && Math.hypot(s.x - p.x, s.y - p.y) < 24);
  if ((gap < 14 || shot) && p.dashCharges > 0 && p.dashTimer <= 0 && p.invulnTimer <= 0) input.dashPressed = true;
  const law = build.law;
  const hot = !build.careless && p.heat > heatLimit(p) - 30 && law !== 'imprisonment' && law !== 'thermal_debt';
  if (hot) held[0] = 1;
  if (p.heat < 45) held[0] = 0;
  input.firing = !held[0];
  if (build.clicks || surviveBot) return;
  for (let slot = 0; slot < 4; slot++) {
    const skill = getSkill(p.gear.skills[slot]);
    if (!skill || skill.kind === 'aura' || waitFor(p, slot) > 0) continue;
    if (skill.kind === 'vent' && p.heat < 70) continue;
    if (skill.id === 'aegis_parry' && !shot && gap >= 26) continue;
    // Nobody casts into a Burnout they didn't ask for.
    if (!build.careless && p.heat > heatLimit(p) - 14 && law !== 'imprisonment' && law !== 'inversion' && skill.kind !== 'vent') continue;
    input.casts |= 1 << slot;
    break;
  }
}

export function runArena(o: { engine: () => GameEngine; seed: (n: number) => void; tier: number; runs: number; only?: string; limit: number; frame: number; viral?: boolean }): Result[] {
  const results: Result[] = [];
  const builds = [...TEST_BUILDS.map((b) => () => b), randomBuild];
  for (const make of builds) {
    for (let run = 0; run < o.runs; run++) {
      o.seed(run + 1);
      const build = make();
      if (o.only && !build.name.toLowerCase().includes(o.only.toLowerCase())) continue;
      for (const encounter of ENCOUNTERS) {
        o.seed(run * 100 + 7);
        const engine = o.engine();
        const p = enter(engine, build, encounter, o.tier, o.viral);
        const r: Result = { build: build.name, encounter, cleared: false, lived: true, sec: 0, dealt: 0, taken: 0, warded: 0, burnouts: 0, sources: {}, lowest: p.maxHp, left: 0 };
        const waves = encounter === 'Sustained' ? Array.from({ length: WAVES - 1 }, () => nextWave(o.tier)) : [];
        let health = engine.enemies.reduce((sum, e) => sum + e.maxHp, 0);
        engine.onDamage = (dmg, source) => {
          r.dealt += dmg;
          r.sources[source] = (r.sources[source] ?? 0) + dmg;
        };
        engine.onHurt = (lost, warded) => {
          r.taken += lost;
          r.warded += warded;
        };
        const held = [0];
        let burnt = false;
        while (r.sec < o.limit) {
          play(engine, p, build, held);
          const heat = p.heat;
          engine.update(o.frame);
          engine.pickups = [];
          r.sec += o.frame;
          r.lowest = Math.min(r.lowest, p.hp);
          if (waves.length && r.sec >= (WAVES - waves.length) * WAVE_EVERY) {
            const wave = waves.shift()!;
            health += wave.reduce((sum, e) => sum + e.maxHp, 0);
            engine.enemies.push(...wave);
          }
          if (p.burnoutTimer > 0 && !burnt) r.burnouts++;
          burnt = p.burnoutTimer > 0;
          // An eruption is its Law's Burnout.
          if (build.law === 'imprisonment' && heat > 50 && p.heat === 0) r.burnouts++;
          if (p.hp <= 0 || p.downed) {
            r.lived = false;
            break;
          }
          if (engine.enemies.length === 0 && !waves.length) {
            r.cleared = true;
            break;
          }
        }
        r.left = (engine.enemies.reduce((sum, e) => sum + Math.max(0, e.hp), 0) + waves.flat().reduce((sum, e) => sum + e.maxHp, 0)) / health;
        results.push(r);
      }
    }
  }
  return results;
}

/** The health one hit of each kind takes from an unhurt hero with this armour and Ward, as a share. */
export function hitTable(engine: () => GameEngine, tier: number, defences: { name: string; armour: number; ward: number }[]) {
  return defences.map(({ name, armour, ward }) => ({
    name,
    shares: Object.entries(ENEMY_HITS).map(([kind, amount]) => {
      const e = engine();
      const p = createInitialPlayer('p1', 0, 'P1', 'wand', tier - 1, readGear({}, 'wand'));
      Object.assign(p, { armour, ward, invulnTimer: 0 });
      e.players = [p];
      e.room = generateHubRoom().room;
      damagePlayer(e, p, amount, p.x - 10, p.y);
      return [kind, (p.maxHp - p.hp) / p.maxHp] as const;
    }),
  }));
}

export interface MissionResult {
  build: string;
  relics: boolean;
  won: boolean;
  sec: number;
  seals: number;
  boss: boolean;
  /** The boss's health left, as a share. 1 if never reached. */
  bossLeft: number;
  lowest: number;
  taken: number;
  warded: number;
  revived: number;
  taken_relics: number;
  /** Seconds until the first level. */
  firstLevel: number;
  killedBy: string;
  sources: Record<string, number>;
}

/** What struck, told by where the blow came from: a shot, a monster where it stands, or the room itself. */
function hitName(engine: GameEngine, x: number, y: number): string {
  const shot = engine.projectiles.find((s) => s.owner === 'enemy' && s.x === x && s.y === y);
  if (shot) return shot.damage >= ENEMY_HITS.bossShot ? 'boss shot' : 'shot';
  const e = engine.enemies.find((o) => o.x === x && o.y === y);
  if (!e) return engine.room.isBossRoom ? 'boss beam or floor' : 'trap or floor';
  if (e.kind === 'boss') return e.state === 'attack' ? 'boss charge' : 'boss touch';
  return `${e.champion ? 'seal bearer' : e.elite ? 'elite' : 'ordinary'} ${e.kind}`;
}

/** A whole mission in the Crypt, from the door to the boss, with the same simple bot. */
export function runMission(o: { engine: () => GameEngine; seed: (n: number) => void; tier: number; run: number; build: string; relics: boolean; kind?: MissionKind; limit: number; frame: number; viral?: boolean }): MissionResult {
  o.seed(o.run * 100 + 11);
  const build = o.build === 'Random builds' ? randomBuild() : TEST_BUILDS.find((b) => b.name === o.build)!;
  const hero = build.hero ?? 'wand';
  o.seed(o.run * 100 + 13);
  route = undefined;
  const engine = o.engine();
  engine.selectedWeapon = hero;
  engine.selectedAscension = o.tier - 1;
  engine.selectedMission = { kind: o.kind ?? 'hunt', place: 1 };
  engine.startNewRun();
  const gear = readGear({ ...build, forms: build.forms ?? ['', '', '', ''] }, hero);
  // Survive bots play real run builds: keep the engine's fresh run-gear player (drafts fill it).
  const p = o.kind === 'survive' ? engine.players[0] : createInitialPlayer('p1', 0, 'P1', hero, o.tier - 1, gear);
  if (o.viral) p.viralAuto = true;
  Object.assign(p, { x: engine.players[0].x, y: engine.players[0].y, lastSafeX: engine.players[0].x, lastSafeY: engine.players[0].y });
  engine.players = [p];
  const r: MissionResult = { build: build.name, relics: o.relics, won: false, sec: 0, seals: 0, boss: false, bossLeft: 1, lowest: p.maxHp, taken: 0, warded: 0, revived: 0, taken_relics: 0, firstLevel: 0, killedBy: '', sources: {} };
  let last = '';
  engine.onDamage = (dmg, source) => (r.sources[source] = (r.sources[source] ?? 0) + dmg);
  engine.onHurt = (lost, warded, x, y) => {
    r.taken += lost;
    r.warded += warded;
    last = hitName(engine, x, y);
  };
  let roam = { x: p.x, y: p.y };
  let roamAt = 0;
  const held = [0];
  const revives = p.selfRevives;
  let still = { x: p.x, y: p.y, at: 0 };
  while (r.sec < o.limit) {
    if (engine.mode === 'victory' || engine.mode === 'gameover') break;
    if (engine.mode === 'playing' && p.draftChoices.length > 0) {
      r.firstLevel ||= Math.round(r.sec);
      if (o.relics) {
        engine.pickUpgrade(Math.floor(Math.random() * p.draftChoices.length));
        r.taken_relics++;
      } else {
        p.draftChoices = [];
      }
    }
    if (engine.mode === 'checkpoint') {
      const cpAction = engine.activeCheckpoint >= LAST_STAND.checkpoints.length ? 'extract' : 'continue';
      engine.resolveCheckpoint(cpAction);
      if (cpAction === 'extract') break;
    }
    if (p.localModal === 'shrine') engine.chooseShrineOption(2);
    if (engine.mode !== 'playing') engine.setMode('playing');
    const mission = engine.room.mission;
    const marks = [...(mission?.marks ?? [])].sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
    const door = engine.room.doors[0]?.rect;
    // In a last stand there is nowhere to go, so it wanders.
    if (o.kind === 'survive' && engine.room.area && r.sec >= roamAt) {
      roamAt = r.sec + 4;
      const near = tilesBySteps(engine.room, p.x, p.y, 10, 20);
      const [c, row] = near[Math.floor(Math.random() * near.length)] ?? [0, 0];
      if (near.length) roam = { x: c * TILE_SIZE + 8, y: row * TILE_SIZE + 8 };
    }
    const goal = o.kind === 'survive' ? roam : engine.room.area ? marks[0] ?? (door && { x: door.x + door.w / 2, y: door.y + 4 }) : undefined;
    if (engine.room.isBossRoom) r.boss = true;
    play(engine, p, build, held, goal);
    // Stuck on a corner, which a person would not be: put the bot a little way on.
    if (goal && r.sec - still.at > 3 && !engine.enemies.some((e) => !e.asleep && Math.hypot(e.x - p.x, e.y - p.y) < 210)) {
      Object.assign(p, waypoint(engine, p, goal));
      still = { x: p.x, y: p.y, at: r.sec };
    }
    engine.update(o.frame);
    r.sec += o.frame;
    r.lowest = Math.min(r.lowest, p.hp);
    if (engine.room.area && marks.length) r.seals = Math.max(r.seals, 3 - marks.length);
    else if (r.boss || (mission && !marks.length)) r.seals = 3;
    const boss = engine.enemies.find((e) => e.kind === 'boss' && !e.isDecoy);
    if (boss) r.bossLeft = boss.hp / boss.maxHp;
    if (Math.hypot(p.x - still.x, p.y - still.y) > 30) still = { x: p.x, y: p.y, at: r.sec };
    if (p.downed) break;
  }
  r.won = engine.mode === 'victory';
  if (r.won) r.bossLeft = 0;
  r.revived = revives - p.selfRevives;
  if (p.downed || engine.mode === 'gameover') r.killedBy = last;
  else if (!r.won) r.killedBy = 'out of time';
  return r;
}
