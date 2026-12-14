import { BOSS_HUNT, LAST_STAND, menaceFor, MODES } from '../balance';
import { LAVA } from '../floorKinds';
import { buildPack, hordeTotal, openTilesAround } from '../hordes';
import { coolOff } from '../laws';
import { ALTAR_RADIUS, SEALS, SURVIVE_SEC } from '../missions';
import { rollRunRelicChoices } from '../upgrades';
import { grantRelic, owePick } from './progression';
import { PALETTE } from '../palette';
import { createEnemy, TILE_SIZE } from '../rooms';
import type { Enemy, EnemyKind, Vec2 } from '../types';
import type { EngineHost } from './EngineContext';
import { gainWard } from './keywords';
import { tilesBySteps } from './pathing';
import { burstBloater, damagePlayer } from './combat';
import { bumpGoal, ensureGoalStats } from '../goals';

const CHAMPION_HP = 3.2;

/** Crowd envelope across Last Stand checkpoints (3:00 / 6:00 / 9:00 / 12:00 / Extinction). */
const PHASE_CURVE = [
  { power: 1.0, crowd: 22 },
  { power: 1.35, crowd: 38 },
  { power: 1.85, crowd: 58 },
  { power: 2.45, crowd: 82 },
  { power: 3.15, crowd: 110 },
];
const CROWD_PER_FRIEND = 0.3;
/** Most monsters in a last stand at once, whatever the party. */
const CROWD_MAX = 170;
const SPAWN_EVERY = 0.25;
/** They rise this many walking steps away. */
const SPAWN_NEAR = 24;
const SPAWN_FAR = 42;
/** Left this far behind, they vanish, and others rise nearer. */
const LOST_DIST = 900;

/** Kinds unlocked by the timeline at `time` — the only kinds alive in Last Stand then. */
export function surviveUnlockedKinds(time: number): EnemyKind[] {
  const kinds = new Set<EnemyKind>();
  for (const row of LAST_STAND.timeline) {
    if (row.at > time) break;
    for (const k of row.kinds ?? []) kinds.add(k as EnemyKind);
  }
  return [...kinds];
}

let spawnTimer = 0;

/** Off every hero's screen. Heroes see further up than down. */
function isUnseen(host: EngineHost, x: number, y: number): boolean {
  return host.players.every((pl) => Math.abs(x - pl.x) > 310 || y - pl.y < -350 || y - pl.y > 200);
}

export function makeChampion(e: Enemy): void {
  e.champion = true;
  e.soldier = false;
  e.minor = false;
  e.hp = e.maxHp = Math.round(e.maxHp * CHAMPION_HP);
  e.xpValue *= 3;
  e.scoreValue *= 4;
}

const NEW_KINDS: readonly string[] = ['bat', 'bloater', 'archer', 'leech'];

/** Who an Overtime Champion crowns: never a mini_slime or one of the four new kinds; elites first. */
export function championCandidate(risen: Enemy[]): Enemy | undefined {
  const pool = risen.filter((e) => e.kind !== 'mini_slime' && !NEW_KINDS.includes(e.kind));
  pool.sort((a, b) => Number(b.elite ?? false) - Number(a.elite ?? false) || b.maxHp - a.maxHp);
  return pool[0];
}

/**
 * Crowns a scheduled champion with FULL pack-leader health: a non-leader is first rescaled
 * by the same factor buildPack gives leaders, then makeChampion applies its multiplier.
 * A full-bar Release from starter gear must not one-shot the result.
 */
export function crownChampion(e: Enemy, power: number): void {
  const wasElite = Boolean(e.elite);
  e.elite = true;
  e.soldier = false;
  e.minor = false;
  if (!wasElite) {
    const toLeader = (e.kind === 'brute' ? 2.2 : 3.2) * (1 + Math.max(0, power - 1) * 0.3);
    e.hp = e.maxHp = Math.round(e.maxHp * toLeader);
  }
  makeChampion(e);
}

/** Raises one pack around a tile, out of sight. Returns who came. */
function raise(host: EngineHost, col: number, row: number, size: number, power: number, asleep: boolean, onlyKinds?: readonly EnemyKind[]): Enemy[] {
  const { room } = host;
  const isFloor = (c: number, r: number) => room.tiles[r]?.[c] === 'floor' && room.floorVariants[r][c] !== LAVA;
  const places = openTilesAround(isFloor, room.cols, col, row)
    .map(([c, r]) => ({ x: c * TILE_SIZE + 8, y: r * TILE_SIZE + 8 }))
    .filter(
      ({ x, y }) =>
        isUnseen(host, x, y) &&
        !host.props.some((p) => Math.hypot(p.x - x, p.y - y) < 14) &&
        !host.enemies.some((e) => Math.hypot(e.x - x, e.y - y) < 9)
    )
    .slice(0, size * 2)
    .sort(() => Math.random() - 0.5)
    .slice(0, size);
  // Spawn whatever open tiles we found — trickle packs of two must not vanish for want of a crowd.
  if (places.length === 0) return [];
  const pack = host.enemies.reduce((max, e) => Math.max(max, e.pack ?? 0), 0) + 1;
  // Last Stand kinds come from the timeline at this moment; nothing appears before its row.
  const survive = room.mission?.kind === 'survive';
  const runTime = host.players[0]?.runTime ?? 0;
  const stage = survive ? Math.min(4, Math.floor(runTime / 180)) : power < 1.3 ? 0 : Math.floor(Math.random() * 5);
  const newKindCounts = { bloater: 0, archer: 0, leech: 0 } as Partial<Record<'bloater' | 'archer' | 'leech', number>>;
  for (const e of host.enemies) {
    if (!e.asleep && (e.kind === 'bloater' || e.kind === 'archer' || e.kind === 'leech')) newKindCounts[e.kind] = (newKindCounts[e.kind] ?? 0) + 1;
  }
  const wardenAlive = survive && Boolean(room.mission?.wardenSpawned && !room.mission.wardenDead);
  const risen = buildPack(room.tiles, places, {
    theme: room.biome,
    stage,
    variety: pack,
    power,
    ascension: host.players[0].ascensionLevel,
    kind: room.mission?.kind ?? 'descent',
    players: host.players.length,
    pack,
    modifiers: host.activeModifiers,
    rnd: Math.random,
    allowedKinds: survive ? surviveUnlockedKinds(runTime) : undefined,
    onlyKinds,
    newKindCounts: survive ? newKindCounts : undefined,
    newKindCaps: wardenAlive
      ? {
          bloater: LAST_STAND.newMonsters.bloater.wardenAliveCap,
          archer: LAST_STAND.newMonsters.archer.wardenAliveCap,
          leech: LAST_STAND.newMonsters.leech.wardenAliveCap,
        }
      : undefined,
  });
  const surviveScale = room.mission?.kind === 'survive' ? surviveScalingAt(host.players[0]?.runTime ?? 0, room.mission.extinctionStartAt) : null;
  if (survive) {
    const newcomer = risen.find((e) => e.kind === 'bloater' || e.kind === 'archer' || e.kind === 'leech');
    if (newcomer) host.emitSfx(newcomer.kind === 'bloater' ? 'bloaterSpawn' : newcomer.kind === 'archer' ? 'archerSpawn' : 'leechSpawn', newcomer);
  }
  for (const e of risen) {
    e.asleep = asleep;
    e.roaming = !asleep && e.kind !== 'bat' && e.kind !== 'bloater' && e.kind !== 'archer' && e.kind !== 'leech';
    if (surviveScale) {
      e.hp = e.maxHp = Math.max(1, Math.round(e.maxHp * surviveScale.hpMult));
      e.speed = Math.round(e.speed * surviveScale.speedMult);
    }
  }
  host.enemies.push(...risen);
  return risen;
}

/** Fills the area's empty corners again. */
function refill(host: EngineHost, share: number, power: number): void {
  const size = 18;
  let left = Math.round(hordeTotal(host.players.length) * share);
  const nests = [...(host.room.area?.nests ?? [])].sort(() => Math.random() - 0.5);
  for (const [col, row] of nests) {
    if (left <= 0) break;
    const x = col * TILE_SIZE + 8;
    const y = row * TILE_SIZE + 8;
    if (host.enemies.some((e) => Math.hypot(e.x - x, e.y - y) < 70)) continue;
    left -= raise(host, col, row, Math.min(size, Math.max(8, left)), power, true).length;
  }
}

export interface BatSwarmPlan {
  ox: number;
  oy: number;
  dx: number;
  dy: number;
  tx: number;
  ty: number;
}

/** A swarm's start point: about 440 from the warned point, in a random direction (12 tries),
 * falling back to fixed outward angles only if every random try clamps under 400. */
export function batSwarmOrigin(host: EngineHost, hero: Vec2): BatSwarmPlan {
  const tryAngle = (ang: number): BatSwarmPlan => {
    const ox = Math.max(24, Math.min(host.room.worldW - 24, hero.x - Math.cos(ang) * 440));
    const oy = Math.max(24, Math.min(host.room.worldH - 24, hero.y - Math.sin(ang) * 440));
    const len = Math.hypot(hero.x - ox, hero.y - oy) || 1;
    return { ox, oy, dx: (hero.x - ox) / len, dy: (hero.y - oy) / len, tx: hero.x, ty: hero.y };
  };
  const distOf = (plan: BatSwarmPlan) => Math.hypot(hero.x - plan.ox, hero.y - plan.oy);
  let best: BatSwarmPlan | undefined;
  for (let tries = 0; tries < 12; tries++) {
    const plan = tryAngle(Math.random() * Math.PI * 2);
    if (!best || distOf(plan) > distOf(best)) best = plan;
    if (distOf(plan) >= 400) return plan;
  }
  const outAng = Math.atan2(hero.y - host.room.worldH / 2, hero.x - host.room.worldW / 2);
  for (const ang of [outAng, outAng + Math.PI / 2, outAng - Math.PI / 2, outAng + Math.PI / 4, outAng - Math.PI / 4, outAng + Math.PI]) {
    const plan = tryAngle(ang);
    if (!best || distOf(plan) > distOf(best)) best = plan;
    if (distOf(plan) >= 400) return plan;
  }
  return best!;
}

/**
 * One bat swarm. The warning is read off the hero's position at the warning moment, drawn
 * there, and only then do the bats launch — from ~440 out, through that same point along the
 * warning's angle — so warning and flight path always agree, however the hero is moving.
 * Entry to view (~320 out) lands 0.8s after the warning. Skipped past CROWD_MAX.
 */
function scheduleBatSwarm(host: EngineHost): void {
  const spec = LAST_STAND.newMonsters.bat;
  const mission = host.room.mission!;
  const awake = host.enemies.filter((e) => !e.asleep).length;
  if (awake + spec.swarmSize > CROWD_MAX) return;
  const living = host.players.filter((p) => !p.downed && !p.extracted);
  if (!living.length) return;
  const hero = living[Math.floor(Math.random() * living.length)];
  const warnAt = host.time + Math.max(0, (700 - 320) / spec.speed - spec.warningSec);
  host.later.push({
    at: warnAt,
    playerId: hero.id,
    act: () => {
      if (host.room.mission?.kind !== 'survive') return;
      if (host.room.mission.wardenSpawned && !host.room.mission.wardenDead) return;
      const now = host.players.find((pl) => pl.id === hero.id);
      if (!now || now.extracted) return;
      // Read the warned point once; warning and flight path both key off it.
      const tx = now.x;
      const ty = now.y;
      mission.batWarnPoint = { x: tx, y: ty };
      const plan = batSwarmOrigin(host, { x: tx, y: ty });
      const { ox, oy, dx, dy } = plan;
      host.emitSfx('batScreech', now);
      // On the hero: an effect that starts out of view is dropped.
      host.emitVfx('bat_warning', tx, ty, Math.atan2(dy, dx), 1);
      const dist = Math.hypot(tx - ox, ty - oy);
      const entryDelay = Math.max(0, (dist - 320) / spec.speed);
      const launchDelay = Math.max(0, spec.warningSec - entryDelay);
      host.later.push({
        at: host.time + launchDelay,
        playerId: hero.id,
        act: () => {
          if (host.room.mission?.kind !== 'survive') return;
          if (host.room.mission.wardenSpawned && !host.room.mission.wardenDead) return;
          const perpX = -dy;
          const perpY = dx;
          for (let i = 0; i < spec.swarmSize; i++) {
            const off = (i - (spec.swarmSize - 1) / 2) * 18 + (Math.random() * 10 - 5);
            const b = createEnemy('bat', 1, host.room.tiles, host.enemies, { x: ox + perpX * off, y: oy + perpY * off }, hero.ascensionLevel, 1 + (host.players.length - 1) * 0.45);
            if (!b) continue;
            b.state = 'chase';
            b.asleep = false;
            b.roaming = false;
            b.rushes = false;
            b.minor = true;
            b.soldier = false;
            b.hp = b.maxHp = spec.hp;
            b.speed = spec.speed;
            b.chargeDirX = dx;
            b.chargeDirY = dy;
            b.telegraphX = tx;
            b.telegraphY = ty;
            b.facing = dx < 0 ? -1 : 1;
            b.xpValue = spec.xp;
            host.enemies.push(b);
          }
        },
      });
    },
  });
}

/** Unseen floor tiles in a ring around a hero, where packs and big monsters rise. */
function unseenRing(host: EngineHost, hero: Vec2): Array<[number, number]> {
  return tilesBySteps(host.room, hero.x, hero.y, SPAWN_NEAR, SPAWN_FAR).filter(
    ([c, r]) => host.room.tiles[r]?.[c] === 'floor' && isUnseen(host, c * TILE_SIZE, r * TILE_SIZE)
  );
}

/** A one-off surge: a ring of monsters rising out of sight on all sides, capped by the crowd ceiling. */
function spawnSurge(host: EngineHost, count: number, onlyKinds?: readonly EnemyKind[]): void {
  const hero = host.players.find((p) => !p.downed) ?? host.players[0];
  if (!hero) return;
  const awake = host.enemies.filter((e) => !e.asleep).length;
  const left = Math.min(count, Math.max(0, CROWD_MAX - awake));
  if (left <= 0) return;
  const spots = unseenRing(host, hero);
  if (!spots.length) return;
  const picked: Array<[number, number]> = [];
  for (const [c, r] of [...spots].sort(() => Math.random() - 0.5)) {
    const ang = Math.atan2(r * TILE_SIZE - hero.y, c * TILE_SIZE - hero.x);
    const tooClose = picked.some(([pc, pr]) => {
      let d = Math.abs(ang - Math.atan2(pr * TILE_SIZE - hero.y, pc * TILE_SIZE - hero.x));
      if (d > Math.PI) d = 2 * Math.PI - d;
      return d < 1.4;
    });
    if (tooClose) continue;
    picked.push([c, r]);
    if (picked.length >= 4) break;
  }
  if (!picked.length) return;
  const power = surviveScalingAt(host.players[0].runTime).power;
  const per = Math.max(2, Math.ceil(left / picked.length));
  let raised = 0;
  for (const [col, row] of picked) raised += raise(host, col, row, per, power, false, onlyKinds).length;
  // Blocked spots must not starve the surge: keep trying other unseen tiles (wider ring too) until it lands.
  if (raised < left) {
    const used = new Set(picked.map(([c, r]) => `${c},${r}`));
    const wide = tilesBySteps(host.room, hero.x, hero.y, SPAWN_NEAR, SPAWN_FAR + 24).filter(
      ([c, r]) => host.room.tiles[r]?.[c] === 'floor' && isUnseen(host, c * TILE_SIZE, r * TILE_SIZE)
    );
    const rest = [...spots, ...wide].sort(() => Math.random() - 0.5).filter(([c, r]) => !used.has(`${c},${r}`));
    let tries = 0;
    for (const [col, row] of rest) {
      if (raised >= left || tries >= 12) break;
      tries++;
      raised += raise(host, col, row, Math.min(4, left - raised), power, false, onlyKinds).length;
    }
  }
}

/** A timeline mini-boss: a giant of its kind, champion-flagged so it is never removed for distance. */
function spawnMiniBoss(host: EngineHost, which: 'king_slime' | 'crypt_brute'): boolean {
  const hero = host.players.find((p) => !p.downed) ?? host.players[0];
  if (!hero) return false;
  const spots = spaciousSpots(host, hero, LAST_STAND.miniBosses[which].radius);
  const anySpots = spots.length ? spots : unseenRing(host, hero);
  if (!anySpots.length) return false;
  const [c, r] = anySpots[Math.floor(Math.random() * anySpots.length)];
  const stats = LAST_STAND.miniBosses[which];
  const kind: EnemyKind = which === 'king_slime' ? 'slime' : 'brute';
  const e = createEnemy(kind, 1, host.room.tiles, host.enemies, { x: c * TILE_SIZE + TILE_SIZE / 2, y: r * TILE_SIZE + TILE_SIZE / 2 }, hero.ascensionLevel, 1 + (host.players.length - 1) * 0.45);
  if (!e) return false;
  const env = surviveScalingAt(host.players[0].runTime);
  e.name = which === 'king_slime' ? 'King Slime' : 'Crypt Brute';
  e.miniBoss = which;
  e.champion = true;
  e.elite = true;
  e.soldier = false;
  e.minor = false;
  e.radius = stats.radius;
  e.hp = e.maxHp = Math.max(1, Math.round(e.hp * stats.hpMult * env.hpMult));
  e.speed = Math.round(e.speed * stats.speedMult * env.speedMult);
  e.xpValue *= 3;
  e.scoreValue *= 4;
  e.state = 'chase';
  e.asleep = false;
  e.roaming = false;
  host.enemies.push(e);
  host.emitSfx('bossRoar', e);
  return true;
}

/** The Warden rises near the heroes in the open area and walks to them. No boss room, no gate. */
function spawnWarden(host: EngineHost): boolean {
  const mission = host.room.mission!;
  if (mission.wardenSpawned) return true;
  const hero = host.players.find((p) => !p.downed) ?? host.players[0];
  if (!hero) return false;
  const spots = spaciousSpots(host, hero, LAST_STAND.warden.radius);
  const anySpots = spots.length ? spots : unseenRing(host, hero);
  if (!anySpots.length) return false;
  const [c, r] = anySpots[Math.floor(Math.random() * anySpots.length)];
  const e = createEnemy('boss', 1, host.room.tiles, host.enemies, { x: c * TILE_SIZE + TILE_SIZE / 2, y: r * TILE_SIZE + TILE_SIZE / 2 }, hero.ascensionLevel, 1 + (host.players.length - 1) * 0.45);
  if (!e) return false;
  const env = surviveScalingAt(host.players[0].runTime, mission.extinctionStartAt);
  const coopBossScale = 1 + Math.max(0, host.players.length - 1) * 0.8;
  e.bossVariant = 'warden';
  e.name = 'The Cinder Warden';
  e.isWarden = true;
  e.radius = LAST_STAND.warden.radius;
  e.hp = e.maxHp = Math.round(LAST_STAND.warden.hp * coopBossScale);
  e.speed = Math.round(LAST_STAND.warden.speed * env.speedMult);
  e.damage = 24; // ENEMY_HITS.bossTouch; the survive curve + hit cap govern what it does (see damagePlayer)
  e.xpValue = 60;
  e.scoreValue = 1500;
  e.state = 'chase';
  e.asleep = false;
  e.roaming = false;
  host.enemies.push(e);
  mission.wardenSpawned = true;
  host.emitSfx('bossRoar', e);
  return true;
}

/** Spots with room for a whole big body: floor tiles all around, no prop inside the body. */
function spaciousSpots(host: EngineHost, hero: Vec2, radius: number): Array<[number, number]> {
  const reach = Math.ceil(radius / TILE_SIZE) + 1;
  return unseenRing(host, hero).filter(([c, r]) => {
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        if (host.room.tiles[r + dy]?.[c + dx] !== 'floor') return false;
      }
    }
    const cx = c * TILE_SIZE + TILE_SIZE / 2;
    const cy = r * TILE_SIZE + TILE_SIZE / 2;
    return !host.props.some((p) => Math.hypot(p.x - cx, p.y - cy) < radius + 6);
  });
}

interface RiseState {
  x: number;
  y: number;
  at: number;
  riseAt: number;
}
const riseStates = new WeakMap<Enemy, RiseState>();

/**
 * Left behind or stuck: rises again on an unseen tile within 500 units straight-line of the
 * hero, keeping current health. At least 4s between rises; never mid-pattern (callers gate),
 * and no rise at all when no such tile exists.
 */
function teleportRise(host: EngineHost, e: Enemy, hero: Vec2): boolean {
  const now = host.players[0]?.runTime ?? 0; // runTime everywhere: host.time drifts from it after teleports
  const st = riseStates.get(e);
  if (st && now < st.riseAt) return false;
  const within500 = ([c, r]: [number, number]) =>
    Math.hypot(c * TILE_SIZE + TILE_SIZE / 2 - hero.x, r * TILE_SIZE + TILE_SIZE / 2 - hero.y) <= 500;
  const roomy = spaciousSpots(host, hero, e.radius).filter(within500);
  const spots = roomy.length ? roomy : unseenRing(host, hero).filter(within500);
  if (!spots.length) return false;
  const [c, r] = spots[Math.floor(Math.random() * spots.length)];
  e.x = c * TILE_SIZE + TILE_SIZE / 2;
  e.y = r * TILE_SIZE + TILE_SIZE / 2;
  e.vx = 0;
  e.vy = 0;
  e.state = 'spawning';
  e.stateTimer = 0.35;
  e.spawnDuration = 0.35;
  riseStates.set(e, { x: e.x, y: e.y, at: now, riseAt: now + 4 });
  host.emitSfx('bossRoar', e);
  host.spawnBurst(e.x, e.y, 16, PALETTE.CRIMSON, 90);
  return true;
}

function updateHunt(host: EngineHost, before: number, marks: Vec2[]): void {
  const { room } = host;
  if (marks.length >= before) return;
  for (let broken = SEALS - before; broken < SEALS - marks.length; broken++) {
    const share = BOSS_HUNT.sealRefillShare[broken] ?? 0;
    if (share > 0) refill(host, share, BOSS_HUNT.sealRefillPower[broken] ?? 2);
  }
  for (const e of host.enemies) {
    if (!e.champion) continue;
    e.maxHp = Math.round(e.maxHp * BOSS_HUNT.bearerGrowth);
    e.hp = Math.round(e.hp * BOSS_HUNT.bearerGrowth);
    e.menace = menaceFor(BOSS_HUNT.sealRefillPower[SEALS - marks.length - 1] ?? 2, host.players[0].ascensionLevel, 'hunt');
  }
  // Recovery & loot breather on Seal Bearer defeat.
  for (const pl of host.players) {
    if (pl.downed) continue;
    const heal = Math.round(pl.maxHp * BOSS_HUNT.sealHealShare);
    pl.hp = Math.min(pl.maxHp, pl.hp + heal);
    pl.burnoutTimer = 0;
    coolOff(pl, BOSS_HUNT.sealCoolHeat, 'help');
    gainWard(pl, BOSS_HUNT.sealWardGrant, host);
    host.emitShockwave(pl.x, pl.y, 90, 0.04, 0.36, PALETTE.CYAN);
    host.spawnFloatingText(pl.x, pl.y - 16, `SEAL BREATHER · +${heal} HP`, PALETTE.CYAN);
  }
  const anchor = host.players.find((pl) => !pl.downed) ?? host.players[0];
  if (anchor) {
    host.spawnPickup('gold', anchor.x - 10, anchor.y + 6, 4);
    host.spawnPickup('heart', anchor.x, anchor.y - 8, 1);
    host.spawnPickup('dust', anchor.x + 10, anchor.y + 6, 2);
    host.spawnPickup('iron', anchor.x + 14, anchor.y - 4, 1);
  }
  host.addShake(0.4, 3);
  if (marks.length === 0) {
    room.gateLocked = false;
    host.emitSfx('doorOpen');
    host.showBanner('THE BOSS GATE IS OPEN', 3);
  } else {
    host.emitSfx('pillarShatter');
    host.showBanner(`SEAL BROKEN · ${marks.length} LEFT · ESCORTS STIR`, 2.6);
  }
}

/** Wave scaling (HP, incoming damage, speed, pack power, crowd) across 0–12+ min Last Stand.
 * Before Extinction is entered the curve stops at its 12:00 values (the Warden fight);
 * Extinction scaling counts minutes from extinctionStartAt, not from 12:00 on the clock. */
export function surviveScalingAt(time: number, extinctionStartAt?: number | null): {
  power: number;
  crowd: number;
  hpMult: number;
  dmgMult: number;
  speedMult: number;
} {
  const cps = LAST_STAND.checkpoints;
  if (extinctionStartAt != null && time >= extinctionStartAt) {
    const extMin = (time - extinctionStartAt) / 60;
    return {
      power: PHASE_CURVE[4].power + extMin * LAST_STAND.extinctionPowerPerMin,
      crowd: Math.min(CROWD_MAX, PHASE_CURVE[4].crowd + extMin * 14),
      hpMult: LAST_STAND.waveHpMult[4] * Math.pow(LAST_STAND.extinctionHpMultPerMin, extMin),
      dmgMult: LAST_STAND.waveDamageMult[4] + extMin * LAST_STAND.extinctionDamageAddPerMin,
      speedMult: Math.min(LAST_STAND.maxWaveSpeedMult, LAST_STAND.waveSpeedMult[4] + extMin * LAST_STAND.extinctionSpeedAddPerMin),
    };
  }
  if (time >= cps[cps.length - 1]) {
    return {
      power: PHASE_CURVE[4].power,
      crowd: PHASE_CURVE[4].crowd,
      hpMult: LAST_STAND.waveHpMult[4],
      dmgMult: LAST_STAND.waveDamageMult[4],
      speedMult: LAST_STAND.waveSpeedMult[4],
    };
  }
  if (time < cps[cps.length - 1]) {
    let idx = 0;
    while (idx < cps.length - 1 && time >= cps[idx]) idx++;
    const start = idx === 0 ? 0 : cps[idx - 1];
    const span = Math.max(1, cps[idx] - start);
    const t = Math.max(0, Math.min(1, (time - start) / span));
    const lerp = (a: number, b: number) => a + (b - a) * t;
    return {
      power: lerp(PHASE_CURVE[idx].power, PHASE_CURVE[idx + 1].power),
      crowd: lerp(PHASE_CURVE[idx].crowd, PHASE_CURVE[idx + 1].crowd),
      hpMult: lerp(LAST_STAND.waveHpMult[idx], LAST_STAND.waveHpMult[idx + 1]),
      dmgMult: lerp(LAST_STAND.waveDamageMult[idx], LAST_STAND.waveDamageMult[idx + 1]),
      speedMult: lerp(LAST_STAND.waveSpeedMult[idx], LAST_STAND.waveSpeedMult[idx + 1]),
    };
  }
  // Unreachable: the branches above cover every time.
  return {
    power: PHASE_CURVE[4].power,
    crowd: PHASE_CURVE[4].crowd,
    hpMult: LAST_STAND.waveHpMult[4],
    dmgMult: LAST_STAND.waveDamageMult[4],
    speedMult: LAST_STAND.waveSpeedMult[4],
  };
}

const takenAtByFind = new WeakMap<object, number>();
const altarEvents = new WeakMap<object, { started: boolean; half: boolean }>();
const chestDeniedBy = new WeakMap<object, Set<string>>();
const chestPayerBy = new WeakMap<object, string>();

/** A reachable open spot for a find: 250–450 from a random living hero, unseen, clear of other finds. */
export function findSpot(host: EngineHost): Vec2 | undefined {
  const spec = LAST_STAND.finds;
  const living = host.players.filter((p) => !p.downed && !p.extracted);
  if (!living.length) return undefined;
  const finds = host.room.mission?.finds ?? [];
  for (let tries = 0; tries < 24; tries++) {
    const hero = living[Math.floor(Math.random() * living.length)];
    const spots = tilesBySteps(host.room, hero.x, hero.y, 16, 44).filter(([c, r]) => {
      if (host.room.tiles[r]?.[c] !== 'floor') return false;
      const x = c * TILE_SIZE + TILE_SIZE / 2;
      const y = r * TILE_SIZE + TILE_SIZE / 2;
      const d = Math.hypot(x - hero.x, y - hero.y);
      if (d < spec.spawnMinDist || d > spec.spawnMaxDist) return false;
      if (!isUnseen(host, x, y)) return false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (host.room.tiles[r + dy]?.[c + dx] !== 'floor') return false;
      if (host.props.some((p) => Math.hypot(p.x - x, p.y - y) < 18)) return false;
      if (finds.some((f) => Math.hypot(f.x - x, f.y - y) < spec.minBetweenFinds)) return false;
      return true;
    });
    if (spots.length) {
      const [c, r] = spots[Math.floor(Math.random() * spots.length)];
      return { x: c * TILE_SIZE + TILE_SIZE / 2, y: r * TILE_SIZE + TILE_SIZE / 2 };
    }
  }
  return undefined;
}

function livingHeroAt(host: EngineHost, x: number, y: number, radius: number) {
  return host.players.find((p) => !p.downed && !p.extracted && Math.hypot(p.x - x, p.y - y) <= radius);
}

/** The curse survived: every living hero gets a pick, ring lifts. */
export function completeCurse(host: EngineHost): void {
  const mission = host.room.mission!;
  if (mission.curseEndsAt === undefined) return;
  delete mission.curseEndsAt;
  let first = true;
  for (const pl of host.players) {
    if (pl.downed || pl.extracted) continue;
    bumpGoal(pl, 'cursesSurvived');
    host.emitVfx('curse_lifted', pl.x, pl.y, 0, 1);
    if (first) {
      host.emitSfx('curseLifted', pl);
      first = false;
    }
    owePick(pl, false);
  }
}

/** Things to find (Round 15): chests, altars, risky shrines. Host-owned, Last Stand only. */
function updateFinds(host: EngineHost, dt: number, time: number): void {
  const mission = host.room.mission!;
  const spec = LAST_STAND.finds;
  mission.finds ??= [];
  if (mission.chestNextAt === undefined) {
    let t = spec.chest.firstSec;
    while (t <= time && t <= spec.chest.lastSec) t += spec.chest.everySec;
    mission.chestNextAt = t;
  }
  if (mission.altarIdx === undefined) mission.altarIdx = spec.altar.times.filter((t) => t <= time).length;
  if (mission.shrineIdx === undefined) mission.shrineIdx = spec.shrine.times.filter((t) => t <= time).length;

  // Taken finds linger 4s so the lid/flame can be seen, then go.
  mission.finds = mission.finds.filter((f) => !f.taken || time - (takenAtByFind.get(f) ?? time) <= 4);

  // Curse expiry pays the survivors.
  if (mission.curseEndsAt !== undefined && time >= mission.curseEndsAt) completeCurse(host);
  const curseActive = mission.curseEndsAt !== undefined;

  // At clearSec untaken altars and shrines vanish (taken ones linger their 4s); chests stay.
  if (time >= spec.clearSec) {
    mission.finds = mission.finds.filter((f) => f.kind === 'chest' || f.taken);
  }

  // Spawning schedules (nothing new from clearSec on, in the Warden fight, or in Extinction).
  const canSpawn = time < spec.clearSec && !mission.extinction;
  if (canSpawn) {
    const unopenedChests = mission.finds.filter((f) => f.kind === 'chest' && !f.taken).length;
    if (time >= mission.chestNextAt && mission.chestNextAt <= spec.chest.lastSec && unopenedChests < spec.chest.maxUnopened) {
      const spot = findSpot(host);
      if (spot) {
        mission.finds.push({
          id: (mission.findSeq = (mission.findSeq ?? 0) + 1),
          kind: 'chest',
          x: spot.x,
          y: spot.y,
          progress: 0,
          cost: spec.chest.basePrice + (mission.chestOpened ?? 0) * spec.chest.priceRise,
        });
        mission.chestNextAt += spec.chest.everySec;
      }
    }
    const altarSpec = spec.altar;
    if (mission.altarIdx < altarSpec.times.length && time >= altarSpec.times[mission.altarIdx]) {
      const old = mission.finds.find((f) => f.kind === 'altar' && !f.taken);
      if (!old || old.progress <= 0) {
        const spot = findSpot(host);
        if (spot) {
          if (old) mission.finds = mission.finds.filter((f) => f !== old);
          mission.finds.push({ id: (mission.findSeq = (mission.findSeq ?? 0) + 1), kind: 'altar', x: spot.x, y: spot.y, progress: 0 });
          mission.altarIdx++;
        }
      }
    }
    if (mission.shrineIdx < spec.shrine.times.length && time >= spec.shrine.times[mission.shrineIdx]) {
      const old = mission.finds.find((f) => f.kind === 'shrine' && !f.taken);
      if (!old) {
        const spot = findSpot(host);
        if (spot) {
          mission.finds.push({ id: (mission.findSeq = (mission.findSeq ?? 0) + 1), kind: 'shrine', x: spot.x, y: spot.y, progress: 0 });
          mission.shrineIdx++;
        }
      }
    }
  }

  for (const f of [...mission.finds]) {
    if (f.taken) continue;
    if (f.kind === 'chest') {
      const inside = host.players.filter((pl) => !pl.downed && !pl.extracted && Math.hypot(pl.x - f.x, pl.y - f.y) <= spec.chest.radius);
      let denied = chestDeniedBy.get(f);
      if (!denied) chestDeniedBy.set(f, (denied = new Set()));
      for (const pl of host.players) if (!inside.includes(pl)) denied.delete(pl.id);
      if (!inside.length) {
        f.progress = 0;
        chestPayerBy.delete(f);
        continue;
      }
      // A chest with no relic left to give is free (heal instead); otherwise the first hero
      // on it who can pay channels — a poor hero standing there does not block a rich one.
      const freeFor = (pl: (typeof inside)[number]) => rollRunRelicChoices(pl, 1).length === 0;
      const hero = inside.find((pl) => freeFor(pl) || pl.gold >= (f.cost ?? 0));
      if (!hero) {
        f.progress = 0;
        chestPayerBy.delete(f);
        for (const pl of inside) {
          if (!denied.has(pl.id)) {
            denied.add(pl.id);
            host.emitSfx('chestDenied', f);
          }
        }
        continue;
      }
      if (chestPayerBy.get(f) !== hero.id) {
        chestPayerBy.set(f, hero.id);
        f.progress = 0;
      }
      f.progress = Math.min(1, f.progress + dt / spec.chest.channelSec);
      if (f.progress >= 1) {
        bumpGoal(hero, 'chestsOpened');
        const relic = rollRunRelicChoices(hero, 1)[0];
        if (relic) hero.gold -= f.cost ?? 0;
        mission.chestOpened = (mission.chestOpened ?? 0) + 1;
        if (relic) {
          grantRelic(hero, relic);
          host.spawnFloatingText(hero.x, hero.y - 16, relic.name.toUpperCase(), PALETTE.GOLD);
        } else {
          hero.hp = Math.min(hero.maxHp, hero.hp + spec.chest.healIfNone);
          host.spawnFloatingText(hero.x, hero.y - 16, `+${spec.chest.healIfNone} HP`, PALETTE.GOLD);
        }
        f.taken = true;
        takenAtByFind.set(f, time);
        host.emitVfx('chest_open', f.x, f.y, 0, 1);
        host.emitSfx('chestOpen', f);
      }
    } else if (f.kind === 'altar') {
      const inside = livingHeroAt(host, f.x, f.y, ALTAR_RADIUS);
      f.progress = Math.max(0, Math.min(1, f.progress + (inside ? dt : -dt / 2) / spec.altar.chargeSec));
      let events = altarEvents.get(f);
      if (!events) altarEvents.set(f, (events = { started: false, half: false }));
      if (!events.started && f.progress > 0) {
        events.started = true;
        spawnSurge(host, spec.altar.surgeFirst);
        host.emitVfx('altar_call', f.x, f.y, 0, 1);
        host.emitSfx('altarCall', f);
      }
      if (!events.half && f.progress >= 0.5) {
        events.half = true;
        spawnSurge(host, spec.altar.surgeHalf);
        host.emitVfx('altar_call', f.x, f.y, 0, 1);
        host.emitSfx('altarCall', f);
      }
      if (f.progress >= 1) {
        f.taken = true;
        takenAtByFind.set(f, time);
        host.showBanner('ALTAR LIT', 2.4);
        host.emitVfx('altar_lit', f.x, f.y, 0, 1);
        host.emitSfx('altarLit', f);
        for (const pl of host.players) {
          if (pl.downed || pl.extracted) continue;
          pl.hp = Math.min(pl.maxHp, pl.hp + Math.round(pl.maxHp * spec.altar.healShare));
          owePick(pl, false);
        }
      }
    } else {
      // Shrine: channel only while no curse is running.
      if (curseActive) {
        f.progress = 0;
        continue;
      }
      const hero = livingHeroAt(host, f.x, f.y, spec.shrine.radius);
      if (!hero) {
        f.progress = 0;
        continue;
      }
      f.progress = Math.min(1, f.progress + dt / spec.shrine.channelSec);
      if (f.progress >= 1) {
        f.taken = true;
        takenAtByFind.set(f, time);
        mission.curseEndsAt = time + spec.shrine.curseSec;
        host.emitVfx('curse_taken', f.x, f.y, 0, 1);
        host.emitSfx('curseTaken', f);
      }
    }
  }
}

function updateLastStand(host: EngineHost, dt: number, last: number): void {
  const mission = host.room.mission!;
  const time = host.players[0].runTime;
  for (const pl of host.players) {
    const stats = ensureGoalStats(pl);
    const whole = Math.floor(pl.runTime);
    if (whole > stats.time) stats.time = whole;
  }
  const lost = (e: Enemy) => host.players.every((pl) => Math.hypot(pl.x - e.x, pl.y - e.y) > LOST_DIST);
  // The timeline: every row fires exactly once per run, however several come due at once.
  if (mission.timelineIdx === undefined) {
    let next = LAST_STAND.timeline.findIndex((row) => row.at > time);
    // A run jumped to/past 12:00 (?at=720) still gets its Warden: leave his row to fire now.
    if (next < 0) next = time >= LAST_STAND.timeline[LAST_STAND.timeline.length - 1].at ? LAST_STAND.timeline.length - 1 : LAST_STAND.timeline.length;
    mission.timelineIdx = next;
  }
  while (mission.timelineIdx < LAST_STAND.timeline.length) {
    const row = LAST_STAND.timeline[mission.timelineIdx];
    if (time < row.at) break;
    if (row.surge) spawnSurge(host, row.surge, row.surgeKinds as EnemyKind[] | undefined);
    if (row.miniBoss && !spawnMiniBoss(host, row.miniBoss)) break;
    if (row.warden && !spawnWarden(host)) break;
    if (row.banner) host.showBanner(row.banner, 2.6);
    mission.timelineIdx++;
  }

  updateFinds(host, dt, time);

  // Bat swarms on their own clock (never during the Warden fight).
  if (time >= 90) {
    const bat = LAST_STAND.newMonsters.bat;
    if (mission.batNextAt === undefined) mission.batNextAt = 90;
    if (time >= mission.batNextAt) {
      mission.batNextAt = time + (time >= bat.lateFromSec ? bat.swarmEveryLateSec : bat.swarmEverySec);
      if (!(mission.wardenSpawned && !mission.wardenDead)) scheduleBatSwarm(host);
    }
  }

  // Bloater fuses detonate on time (each chain link gets its own 0.6s inside burstBloater).
  for (const e of [...host.enemies]) {
    if (e.kind === 'bloater' && e.bloaterFuseAt !== undefined && host.time >= e.bloaterFuseAt) burstBloater(host, e);
  }

  // Ember leeches drain their latched hero (several never add up past the cap); at 0 Heat they bite.
  {
    const spec = LAST_STAND.newMonsters.leech;
    const byVictim = new Map<string, Enemy[]>();
    for (const e of host.enemies) {
      if (e.kind !== 'leech' || e.leechVictimId === undefined) continue;
      const victim = host.players.find((pl) => pl.id === e.leechVictimId);
      if (!victim || victim.downed || victim.extracted) continue;
      if (Math.hypot(victim.x - e.x, victim.y - e.y) > spec.releaseDist) continue;
      byVictim.set(victim.id, [...(byVictim.get(victim.id) ?? []), e]);
    }
    for (const [vid, group] of byVictim) {
      const victim = host.players.find((pl) => pl.id === vid)!;
      if (victim.heat > 0) {
        const wanted = Math.min(spec.drainCapPerSec, spec.drainPerSec * group.length) * dt;
        const beforeHeat = victim.heat;
        coolOff(victim, wanted, 'help');
        const actual = beforeHeat - victim.heat;
        for (const e of group) {
          e.leechDrankBy = { ...(e.leechDrankBy ?? {}), [victim.id]: (e.leechDrankBy?.[victim.id] ?? 0) + actual / group.length };
        }
      } else {
        for (const e of group) {
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            e.stateTimer = 1;
            damagePlayer(host, victim, spec.biteDamage, e.x, e.y, { category: 'melee', name: 'Ember Leech Bite', sourceEnemy: e });
          }
        }
      }
    }
  }

  // Overtime Champions arrive in Extinction, counted from when it was entered, not from 12:00.
  if (mission.extinction) {
    const nextOt = mission.nextOvertimeAt ?? (mission.extinctionStartAt ?? SURVIVE_SEC) + (LAST_STAND.overtimeFirstSec - SURVIVE_SEC);
    if (time >= nextOt) {
      mission.owed = (mission.owed ?? 0) + 1;
      mission.nextOvertimeAt = nextOt + LAST_STAND.overtimeEverySec;
      host.emitSfx('bossRoar');
      host.showBanner('OVERTIME CHAMPION ARRIVES', 2.4);
    }
  }

  const { mend, crowd: denser, relicPower } = MODES.survive;
  // Set here so those who join late get it too.
  for (const pl of host.players) pl.relicPower = relicPower;
  if (mend && Math.floor(time / mend.everySec) > Math.floor(last / mend.everySec)) {
    for (const pl of host.players) {
      if (pl.downed || pl.hp >= pl.maxHp) continue;
      pl.hp = Math.min(pl.maxHp, pl.hp + Math.round(pl.maxHp * mend.share));
      host.spawnFloatingText(pl.x, pl.y - 14, 'THE EMBERS MEND YOU', PALETTE.SLIME);
    }
  }

  // Onboarding coach marks: three quiet floating hints in the first minute, wording by control scheme.
  const COACH: Array<[number, string, string]> = [
    [8, 'WASD MOVE · CLICK ATTACK', 'MOVE — WEAPONS FIRE THEMSELVES'],
    [50, 'SURVIVE — DEATH KEEPS YOUR LOOT', 'SURVIVE — DEATH KEEPS YOUR LOOT'],
  ];
  const coachIdx = mission.coach ?? 0;
  if (coachIdx < COACH.length && time >= COACH[coachIdx][0]) {
    mission.coach = coachIdx + 1;
    const pl = host.players[0];
    if (pl && !pl.downed) host.spawnFloatingText(pl.x, pl.y - 22, pl.viralAuto ? COACH[coachIdx][2] : COACH[coachIdx][1], PALETTE.GOLD);
  }

  // Mini-bosses and the Warden are never removed for distance. Left behind (or stuck on
  // walls/pits while chasing), they rise again nearer, keeping current health — but never
  // mid-pattern: not in windup/charge/recover, not in the Warden's exposure/broken, at most
  // once every 4s, and only onto an unseen tile within 500 units. Stuck sampling counts
  // chase time only.
  const livingHeroes = host.players.filter((pl) => !pl.downed && !pl.extracted);
  for (const e of host.enemies) {
    if (!e.miniBoss && !e.isWarden) continue;
    if (e.state !== 'chase' && e.state !== 'spawning') {
      // Freeze the stuck sample (chase time only) but keep the 4s rise cooldown.
      const st = riseStates.get(e);
      if (st) {
        st.at = time;
        st.x = e.x;
        st.y = e.y;
      }
      continue;
    }
    if (e.isWarden && (e.bossCycleState === 'exposure' || e.bossCycleState === 'broken')) {
      const st = riseStates.get(e);
      if (st) {
        st.at = time;
        st.x = e.x;
        st.y = e.y;
      }
      continue;
    }
    if (!livingHeroes.length) continue;
    const hero = livingHeroes.reduce((best, pl) => (Math.hypot(pl.x - e.x, pl.y - e.y) < Math.hypot(best.x - e.x, best.y - e.y) ? pl : best));
    const heroDist = Math.hypot(hero.x - e.x, hero.y - e.y);
    const limit = e.isWarden ? LAST_STAND.warden.rejoinDist : LOST_DIST;
    let shouldRise = heroDist > limit;
    let st = riseStates.get(e);
    if (!st) {
      st = { x: e.x, y: e.y, at: time, riseAt: 0 };
      riseStates.set(e, st);
    } else if (time - st.at >= 2) {
      if (Math.hypot(e.x - st.x, e.y - st.y) < 30 && heroDist > 170) shouldRise = true;
      st.at = time;
      st.x = e.x;
      st.y = e.y;
    }
    if (shouldRise) teleportRise(host, e, hero);
  }

  spawnTimer -= dt;
  const opening = LAST_STAND.opening;
  if (spawnTimer > 0 || time < opening.calmSec) return;
  spawnTimer = time < opening.earlyUntilSec ? opening.pulseSec : SPAWN_EVERY;
  const keepable = (e: Enemy) => (e.kind === 'bat' ? !e.batGone : e.champion || e.miniBoss || e.isWarden || !lost(e));
  if (host.enemies.some((e) => !keepable(e))) host.enemies = host.enemies.filter(keepable);

  const env = surviveScalingAt(time, mission.extinctionStartAt);
  const power = env.power;
  // While the Warden lives, spawns drop to a trickle so Heat can still be built.
  const wardenAlive = Boolean(mission.wardenSpawned && !mission.wardenDead);
  const curseActive = mission.curseEndsAt !== undefined && time < mission.curseEndsAt;
  const crowd = wardenAlive
    ? LAST_STAND.warden.trickleCrowd
    : denser * (env.crowd + (time < opening.crowdBoostUntilSec ? opening.crowdBoostEarly : 0)) * (curseActive ? LAST_STAND.finds.shrine.crowdMult : 1);

  // Timed opening surges: one close ring from several bearings at once, so a stationary
  // firing lane gets flanked instead of fed one stream at a time.
  if (mission.openingSurgeIdx === undefined) mission.openingSurgeIdx = opening.surgeTimes.filter((t) => t <= time).length;
  while (mission.openingSurgeIdx < opening.surgeTimes.length && time >= opening.surgeTimes[mission.openingSurgeIdx]) {
    const anchor = host.players.find((pl) => !pl.downed) ?? host.players[0];
    if (!anchor) break;
    const ring = tilesBySteps(host.room, anchor.x, anchor.y, 12, 30).filter(([c, r]) => {
      if (host.room.tiles[r][c] !== 'floor' || !isUnseen(host, c * TILE_SIZE, r * TILE_SIZE)) return false;
      const d = Math.hypot(c * TILE_SIZE + TILE_SIZE / 2 - anchor.x, r * TILE_SIZE + TILE_SIZE / 2 - anchor.y);
      return d >= opening.ringMinDist && d <= opening.ringMaxDist;
    });
    const bearings: Array<[number, number]> = [];
    for (const [c, r] of [...ring].sort(() => Math.random() - 0.5)) {
      const ang = Math.atan2(r * TILE_SIZE - anchor.y, c * TILE_SIZE - anchor.x);
      const tooClose = bearings.some(([pc, pr]) => {
        let d = Math.abs(ang - Math.atan2(pr * TILE_SIZE - anchor.y, pc * TILE_SIZE - anchor.x));
        if (d > Math.PI) d = 2 * Math.PI - d;
        return d < 1.2;
      });
      if (!tooClose) bearings.push([c, r]);
      if (bearings.length >= 4) break;
    }
    if (!bearings.length) break;
    const per = Math.max(2, Math.ceil(opening.surgeSize / bearings.length));
    let spawned = 0;
    for (const [c, r] of bearings) spawned += raise(host, c, r, per, power, false).length;
    if (!spawned) break;
    mission.openingSurgeIdx++;
  }
  const heroes = host.players.filter((pl) => !pl.downed);
  for (const pl of heroes) {
    if (host.enemies.length >= CROWD_MAX) return;
    const company = heroes.filter((o) => Math.hypot(o.x - pl.x, o.y - pl.y) < 320).length;
    const up = host.enemies.filter((e) => Math.hypot(e.x - pl.x, e.y - pl.y) < LOST_DIST).length;
    const missing = crowd * (1 + (company - 1) * CROWD_PER_FRIEND) - up;
    const owed = mission.owed ?? 0;
    if (missing < 3 && !owed) continue;
    // Opening minute: rise just out of sight, so the first groups are on screen within a second or two.
    // Straight-line distance, not walking steps: a close ring a stationary hero cannot outrange.
    // If it has no unseen floor here (tight pockets), fall back through the wider rings.
    const inOpening = time < 60;
    const unseenFloor = ([c, r]: [number, number]) => host.room.tiles[r][c] === 'floor' && isUnseen(host, c * TILE_SIZE, r * TILE_SIZE);
    let spots: Array<[number, number]> = [];
    if (inOpening) {
      spots = tilesBySteps(host.room, pl.x, pl.y, 12, 30).filter(
        ([c, r]) =>
          unseenFloor([c, r]) &&
          Math.hypot(c * TILE_SIZE + TILE_SIZE / 2 - pl.x, r * TILE_SIZE + TILE_SIZE / 2 - pl.y) >= opening.ringMinDist &&
          Math.hypot(c * TILE_SIZE + TILE_SIZE / 2 - pl.x, r * TILE_SIZE + TILE_SIZE / 2 - pl.y) <= opening.ringMaxDist
      );
    }
    if (!spots.length && inOpening) spots = tilesBySteps(host.room, pl.x, pl.y, opening.nearSteps, opening.farSteps).filter(unseenFloor);
    if (!spots.length) spots = tilesBySteps(host.room, pl.x, pl.y, SPAWN_NEAR, SPAWN_FAR).filter(unseenFloor);
    if (!spots.length) continue;
    // Spawn from up to three wide-apart bearings at once: pressure should arrive from everywhere,
    // in a trickle sized by how far below the crowd target we are.
    const picked: Array<[number, number]> = [];
    const shuffled = [...spots].sort(() => Math.random() - 0.5);
    for (const [c, r] of shuffled) {
      const ang = Math.atan2(r * TILE_SIZE - pl.y, c * TILE_SIZE - pl.x);
      const tooClose = picked.some(([pc, pr]) => {
        let d = Math.abs(ang - Math.atan2(pr * TILE_SIZE - pl.y, pc * TILE_SIZE - pl.x));
        if (d > Math.PI) d = 2 * Math.PI - d;
        return d < 1.9;
      });
      if (tooClose) continue;
      picked.push([c, r]);
      if (picked.length >= 3) break;
    }
    if (!picked.length) continue;
    const trickleCap = time < opening.earlyUntilSec ? opening.trickleMaxEarly : time < opening.midUntilSec ? opening.trickleMaxMid : 12;
    const total = owed ? 6 : Math.max(3, Math.min(trickleCap, Math.ceil(missing * 0.25)));
    const per = Math.max(2, Math.ceil(total / picked.length));
    const risenAll: Enemy[] = [];
    for (const [col, row] of picked) risenAll.push(...raise(host, col, row, per, power, false));
    if (!owed) continue;
    // Overtime champion: crown an elite when the trickle rolled one, else the toughest non-mini foe.
    const leader = championCandidate(risenAll);
    if (!leader) continue;
    crownChampion(leader, power);
    leader.overtimeChampion = true;
    leader.name = 'Overtime Champion';
    const extScale = 1 + Math.max(0, (time - (mission.extinctionStartAt ?? SURVIVE_SEC)) / 60) * 0.25;
    leader.hp = leader.maxHp = Math.round(leader.maxHp * extScale);
    mission.owed = owed - 1;
  }
}

/** Runs the mission's rules. Returns true once it is won; Last Stand wins via Checkpoint extraction instead. */
export function updateMission(host: EngineHost, dt: number): boolean {
  const { mission } = host.room;
  if (!mission || !host.room.area || mission.kind === 'descent') return false;
  if (mission.kind === 'survive') {
    const time = host.players[0].runTime;
    const last = mission.at ?? 0;
    mission.at = time;
    updateLastStand(host, dt, last);
    // Arrival banners come from the timeline rows only (no per-kind lines).
    // Endless by design: no pausing checkpoints. Death ends the run and pays out
    // (see GameEngine.payMaterials); the 3/6/9/12-minute marks remain as scaling/pay steps.
  }
  const before = mission.marks.length;
  mission.marks = host.enemies.filter((e) => e.champion).map((e) => ({ x: Math.round(e.x), y: Math.round(e.y) }));
  if (mission.kind === 'hunt') updateHunt(host, before, mission.marks);
  return false;
}

/** Gives three packs, each in its own part of the area, a seal bearer. */
export function pickSealBearers(enemies: Enemy[], stages: Map<number, number>): void {
  const leaders = enemies.filter((e) => e.elite && (stages.get(e.pack!) ?? 0) > 0);
  const places = [...new Set(leaders.map((e) => stages.get(e.pack!)!))].sort((a, b) => a - b);
  // The furthest part, and two others spread out before it.
  const chosen = new Set(Array.from({ length: SEALS }, (_, i) => places[Math.round(((i + 1) * (places.length - 1)) / SEALS)]));
  for (const stage of chosen) {
    const leader = leaders.find((e) => stages.get(e.pack!) === stage);
    if (leader) makeChampion(leader);
  }
}
