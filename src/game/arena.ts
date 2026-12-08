import { TRAIT_RULES } from './balance';
import type { GameEngine } from './engine/GameEngine';
import { createInitialPlayer } from './engine/helpers';
import { readGear } from './gear';
import { buildPack } from './hordes';
import { generateHubRoom } from './hub';
import { PASSIVES } from './passives';
import { generateRoom, ROOM_COLS, ROOM_ROWS, TILE_SIZE } from './rooms';
import { gemFits, getSkill, heatLimit, skillsFor, waitFor } from './skills';
import { GEMS } from './skills/gems';
import type { Enemy, Player } from './types';
import { getUpgradeById } from './upgrades';

/** Test fights for comparing builds. Only `scripts/arena.mjs` runs this. */

export interface TestBuild {
  name: string;
  skills: string[];
  gems: string[][];
  forms?: string[];
  passives: string[];
  law?: string;
  relics?: string[];
  /** Never casts. */
  clicks?: boolean;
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
}

const take = (branch: string, count: number) => Array.from({ length: count }, (_, i) => `${branch}.${i + 1}`);
const MAGE = ['fireball', 'pyre_pillar', 'cinder_well', 'cinder_aura'];

export const TEST_BUILDS: TestBuild[] = [
  { name: 'No build', skills: MAGE, gems: [[], [], [], []], passives: [] },
  { name: 'Left click only', skills: MAGE, gems: [[], [], [], []], passives: take('inferno', 8), clicks: true },
  { name: 'Left click + relics', skills: MAGE, gems: [[], [], [], []], passives: [], clicks: true, relics: ['rapid_cast', 'rapid_cast', 'rapid_cast', 'rapid_cast', 'heavy_cinder', 'heavy_cinder', 'heavy_cinder', 'heavy_cinder', 'twin_volley'] },
  // The reference builds, and one nobody planned. All spend the same: 12 passive points and 2 gems a skill.
  { name: 'Wildfire', skills: ['fireball', 'pyre_pillar', 'cinder_well', 'flare_nova'], gems: [['split', 'linger'], ['echo', 'widen'], ['widen', 'linger'], ['widen', 'vacuum']], passives: [...take('inferno', 8), ...take('gravity', 4)] },
  { name: 'Shatter', skills: ['fireball', 'pyre_pillar', 'cinder_well', 'rime_aura'], gems: [['frost', 'split'], ['storm', 'widen'], ['storm', 'reserve'], ['widen', 'catalyst']], passives: [...take('lantern', 7), ...take('gravity', 5)] },
  { name: 'Singularity', skills: ['cinder_well', 'pyre_pillar', 'fireball', 'emberstep'], gems: [['overburn', 'echo'], ['storm', 'widen'], ['vacuum', 'split'], ['vacuum', 'widen']], passives: [...take('gravity', 8), ...take('lantern', 4)] },
  { name: 'Frozen Furnace', skills: ['fireball', 'pyre_pillar', 'cinder_well', 'rime_aura'], gems: [['frost', 'split'], ['storm', 'overburn'], ['frost', 'overburn'], ['widen', 'overburn']], passives: [...take('lantern', 5), ...take('gravity', 7)], law: 'imprisonment' },
];

/** The bot notices this share of enemy shots in time. Nobody dodges them all. */
const SEEN = 55;

const ENCOUNTERS = ['Horde of 40', 'Armoured elites', 'Mender pack', 'Fast elite', 'Boss'] as const;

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

function enter(engine: GameEngine, build: TestBuild, encounter: string, tier: number): Player {
  const gear = readGear({ ...build, forms: build.forms ?? ['', '', '', ''] }, 'wand');
  const p = createInitialPlayer('p1', 0, 'P1', 'wand', tier - 1, gear);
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
    return buildPack(hall.room.tiles, places, { theme: 'crypt', stage, variety: 0, power, ascension: tier - 1, players: 1, pack: 1, rnd: Math.random });
  };
  let foes: Enemy[];
  if (encounter === 'Horde of 40') foes = [...pack(24, 2), ...pack(24, 2)].filter((e) => !e.elite).slice(0, 40);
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

/** Circles the nearest enemy at arm's length, dashes out of trouble and casts what is ready. */
function play(engine: GameEngine, p: Player, build: TestBuild, held: number[]): void {
  const { input } = engine;
  const foes = engine.enemies.filter((e) => e.hp > 0 && e.state !== 'spawning');
  const near = [...foes].sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
  const target = near.find((e) => e.elite && Math.hypot(e.x - p.x, e.y - p.y) < 130) ?? near[0];
  input.firing = false;
  input.up = input.down = input.left = input.right = false;
  if (!target) return;
  engine.practiceAim = { x: target.x, y: target.y };
  input.mouseX = target.x;
  input.mouseY = target.y;
  // Away from everyone close, and around the middle so as not to end up in a corner.
  let mx = 0;
  let my = 0;
  for (const e of near.slice(0, 12)) {
    const d = Math.max(8, Math.hypot(e.x - p.x, e.y - p.y));
    if (d > 95) continue;
    mx += (p.x - e.x) / (d * d);
    my += (p.y - e.y) / (d * d);
  }
  const cx = (ROOM_COLS / 2) * TILE_SIZE - p.x;
  const cy = (ROOM_ROWS / 2) * TILE_SIZE - p.y;
  const out = Math.hypot(cx, cy) / 150;
  mx += (cx / 150) * out * 0.03 - (cy / 150) * 0.012;
  my += (cy / 150) * out * 0.03 + (cx / 150) * 0.012;
  const size = Math.hypot(mx, my);
  if (size > 0.004) {
    input.right = mx / size > 0.38;
    input.left = mx / size < -0.38;
    input.down = my / size > 0.38;
    input.up = my / size < -0.38;
  }
  const gap = Math.hypot(near[0].x - p.x, near[0].y - p.y) - near[0].radius;
  const shot = engine.projectiles.some((s) => s.owner === 'enemy' && s.id % 100 < SEEN && Math.hypot(s.x - p.x, s.y - p.y) < 24);
  if ((gap < 14 || shot) && p.dashCharges > 0 && p.dashTimer <= 0 && p.invulnTimer <= 0) input.dashPressed = true;
  const law = build.law;
  const hot = p.heat > heatLimit(p) - 30 && law !== 'imprisonment' && law !== 'thermal_debt';
  if (hot) held[0] = 1;
  if (p.heat < 45) held[0] = 0;
  input.firing = !held[0];
  if (build.clicks) return;
  for (let slot = 0; slot < 4; slot++) {
    const skill = getSkill(p.gear.skills[slot]);
    if (!skill || skill.kind === 'aura' || waitFor(p, slot) > 0) continue;
    if (skill.kind === 'vent' && p.heat < 70) continue;
    // Nobody casts into a Burnout they didn't ask for.
    if (p.heat > heatLimit(p) - 14 && law !== 'imprisonment' && law !== 'inversion' && skill.kind !== 'vent') continue;
    input.casts |= 1 << slot;
    break;
  }
}

export function runArena(o: { engine: () => GameEngine; seed: (n: number) => void; tier: number; runs: number; only?: string; limit: number; frame: number }): Result[] {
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
        const p = enter(engine, build, encounter, o.tier);
        const r: Result = { build: build.name, encounter, cleared: false, lived: true, sec: 0, dealt: 0, taken: 0, warded: 0, burnouts: 0, sources: {} };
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
          if (p.burnoutTimer > 0 && !burnt) r.burnouts++;
          burnt = p.burnoutTimer > 0;
          // An eruption is its Law's Burnout.
          if (build.law === 'imprisonment' && heat > 50 && p.heat === 0) r.burnouts++;
          if (p.hp <= 0 || p.downed) {
            r.lived = false;
            break;
          }
          if (engine.enemies.length === 0) {
            r.cleared = true;
            break;
          }
        }
        results.push(r);
      }
    }
  }
  return results;
}
