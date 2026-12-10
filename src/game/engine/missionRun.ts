import { BOSS_HUNT, LAST_STAND, menaceFor, MODES } from '../balance';
import { LAVA } from '../floorKinds';
import { buildPack, hordeTotal, openTilesAround } from '../hordes';
import { coolOff } from '../laws';
import { SEALS, SURVIVE_SEC } from '../missions';
import { PALETTE } from '../palette';
import { TILE_SIZE } from '../rooms';
import type { Enemy, Vec2 } from '../types';
import type { EngineHost } from './EngineContext';
import { gainWard } from './keywords';
import { tilesBySteps } from './pathing';

const CHAMPION_HP = 3.2;

/** Crowd envelope across Last Stand checkpoints (3:00 / 6:00 / 9:00 / 12:00 / Extinction). */
const PHASE_CURVE = [
  { power: 1.0, crowd: 22 },
  { power: 1.35, crowd: 38 },
  { power: 1.85, crowd: 58 },
  { power: 2.45, crowd: 82 },
  { power: 3.15, crowd: 110 },
];
const FINALE_SEC = 60;
const CROWD_PER_FRIEND = 0.3;
/** Most monsters in a last stand at once, whatever the party. */
const CROWD_MAX = 170;
const CALM_SEC = 2;
const SPAWN_EVERY = 0.25;
/** They rise this many walking steps away. */
const SPAWN_NEAR = 24;
const SPAWN_FAR = 42;
/** Left this far behind, they vanish, and others rise nearer. */
const LOST_DIST = 900;
/** First sight of a kind is a progression event: banner it once per run. */
const ARRIVAL_LINES: Partial<Record<import('../types').EnemyKind, string>> = {
  skeleton: 'THE DEAD STIR · SKELETONS JOIN THE HORDE',
  imp: 'IMPS DESCEND',
  shade: 'SHADES UNRAVEL',
  brute: 'BRUTES STIR',
};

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

/** Who a scheduled champion crowns: never a mini_slime; elites first, then the toughest body available. */
export function championCandidate(risen: Enemy[]): Enemy | undefined {
  const pool = risen.filter((e) => e.kind !== 'mini_slime');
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
function raise(host: EngineHost, col: number, row: number, size: number, power: number, asleep: boolean): Enemy[] {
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
  // Last Stand timeline: the roster itself levels up with the clock (stage gates kinds in buildPack).
  const surviveCap =
    room.mission?.kind === 'survive'
      ? (host.players[0]?.runTime ?? 0) < 60
        ? 0
        : (host.players[0]?.runTime ?? 0) < 150
          ? 1
          : (host.players[0]?.runTime ?? 0) < 270
            ? 2
            : (host.players[0]?.runTime ?? 0) < 420
              ? 3
              : 4
      : 4;
  const stage = Math.floor(Math.random() * (surviveCap + 1));
  const risen = buildPack(room.tiles, places, {
    theme: room.biome,
    stage: room.mission?.kind === 'survive' ? stage : power < 1.3 ? 0 : stage,
    variety: pack,
    power,
    ascension: host.players[0].ascensionLevel,
    kind: room.mission?.kind ?? 'descent',
    players: host.players.length,
    pack,
    modifiers: host.activeModifiers,
    rnd: Math.random,
  });
  const surviveScale = room.mission?.kind === 'survive' ? surviveScalingAt(host.players[0]?.runTime ?? 0) : null;
  for (const e of risen) {
    e.asleep = asleep;
    e.roaming = !asleep;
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

/** Wave scaling (HP, incoming damage, speed, pack power, crowd) across 0–12+ min Last Stand. */
export function surviveScalingAt(time: number): {
  power: number;
  crowd: number;
  hpMult: number;
  dmgMult: number;
  speedMult: number;
} {
  const cps = LAST_STAND.checkpoints;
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
  const extMin = (time - SURVIVE_SEC) / 60;
  return {
    power: PHASE_CURVE[4].power + extMin * LAST_STAND.extinctionPowerPerMin,
    crowd: Math.min(CROWD_MAX, PHASE_CURVE[4].crowd + extMin * 14),
    hpMult: LAST_STAND.waveHpMult[4] * Math.pow(LAST_STAND.extinctionHpMultPerMin, extMin),
    dmgMult: LAST_STAND.waveDamageMult[4] + extMin * LAST_STAND.extinctionDamageAddPerMin,
    speedMult: Math.min(LAST_STAND.maxWaveSpeedMult, LAST_STAND.waveSpeedMult[4] + extMin * LAST_STAND.extinctionSpeedAddPerMin),
  };
}

function updateLastStand(host: EngineHost, dt: number, last: number): void {
  const mission = host.room.mission!;
  const time = host.players[0].runTime;
  const lost = (e: Enemy) => host.players.every((pl) => Math.hypot(pl.x - e.x, pl.y - e.y) > LOST_DIST);
  const due = LAST_STAND.championsAt.find((at) => time >= at && last < at);
  if (due !== undefined) mission.owed = (mission.owed ?? 0) + 1;
  if (time >= SURVIVE_SEC - FINALE_SEC && last < SURVIVE_SEC - FINALE_SEC) {
    host.showBanner('ONE MINUTE TO EXTINCTION', 2.6);
  }

  // Overtime Champions arrive past 12:00 with escalating HP and guaranteed bonus drops on kill.
  if (time >= SURVIVE_SEC) {
    const nextOt = mission.nextOvertimeAt ?? LAST_STAND.overtimeFirstSec;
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
    [22, 'ATTACK BUILDS HEAT FOR SKILLS', 'HEAT BUILDS YOUR NOVA BLAST'],
    [50, 'SURVIVE — DEATH KEEPS YOUR LOOT', 'SURVIVE — DEATH KEEPS YOUR LOOT'],
  ];
  const coachIdx = mission.coach ?? 0;
  if (coachIdx < COACH.length && time >= COACH[coachIdx][0]) {
    mission.coach = coachIdx + 1;
    const pl = host.players[0];
    if (pl && !pl.downed) host.spawnFloatingText(pl.x, pl.y - 22, pl.viralAuto ? COACH[coachIdx][2] : COACH[coachIdx][1], PALETTE.GOLD);
  }

  spawnTimer -= dt;
  if (spawnTimer > 0 || time < CALM_SEC) return;
  spawnTimer = SPAWN_EVERY;
  if (host.enemies.some((e) => !e.champion && lost(e))) host.enemies = host.enemies.filter((e) => e.champion || !lost(e));

  const env = surviveScalingAt(time);
  const power = env.power;
  const crowd = denser * env.crowd;
  const heroes = host.players.filter((pl) => !pl.downed);
  for (const pl of heroes) {
    if (host.enemies.length >= CROWD_MAX) return;
    const company = heroes.filter((o) => Math.hypot(o.x - pl.x, o.y - pl.y) < 320).length;
    const up = host.enemies.filter((e) => Math.hypot(e.x - pl.x, e.y - pl.y) < LOST_DIST).length;
    const missing = crowd * (1 + (company - 1) * CROWD_PER_FRIEND) - up;
    const owed = mission.owed ?? 0;
    if (missing < 3 && !owed) continue;
    const spots = tilesBySteps(host.room, pl.x, pl.y, SPAWN_NEAR, SPAWN_FAR).filter(
      ([c, r]) => host.room.tiles[r][c] === 'floor' && isUnseen(host, c * TILE_SIZE, r * TILE_SIZE)
    );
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
    const total = owed ? 6 : Math.max(3, Math.min(12, Math.ceil(missing * 0.25)));
    const per = Math.max(2, Math.ceil(total / picked.length));
    const risenAll: Enemy[] = [];
    for (const [col, row] of picked) risenAll.push(...raise(host, col, row, per, power, false));
    if (!owed) continue;
    // Scheduled champion: crown an elite when the trickle rolled one, else the toughest non-mini foe.
    const leader = championCandidate(risenAll);
    if (!leader) continue;
    crownChampion(leader, power);
    if (time >= SURVIVE_SEC) {
      leader.overtimeChampion = true;
      leader.name = 'Overtime Champion';
      const extScale = 1 + Math.max(0, (time - SURVIVE_SEC) / 60) * 0.25;
      leader.hp = leader.maxHp = Math.round(leader.maxHp * extScale);
    } else {
      host.emitSfx('bossRoar');
      host.showBanner('A CHAMPION IS COMING', 2.2);
    }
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
    const seenKinds = (mission.seenKinds ??= ['mini_slime', 'slime']);
    for (const e of host.enemies) {
      if (e.hp <= 0 || e.asleep || seenKinds.includes(e.kind)) continue;
      seenKinds.push(e.kind);
      const line = ARRIVAL_LINES[e.kind];
      if (line) {
        host.showBanner(line, 2.2);
        if (e.kind === 'brute' || e.kind === 'shade') host.emitSfx('bossRoar', e);
      }
      break;
    }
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
