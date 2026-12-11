import { BOSS_HUNT, CRYPT_MASTERY, DESCENT, DIFFICULTY, grownFor, LAST_STAND, menaceFor, ModeKind, MODES, RAMP, tierFor, TRAIT_RULES } from './balance';
import type { GateModifierId } from './cryptMastery';
import type { AreaPlan } from './areas';
import { createEnemy, TILE_SIZE } from './rooms';
import type { BiomeId, Enemy, EnemyKind, Prop, TileKind, Vec2 } from './types';

const PACK_SIZE = 16;
const MIN_PACK = 8;
const MAX_PACK = 24;
/** From this size on a pack has two leaders. */
const TWO_LEADERS = 13;
/** This share of a pack takes a few hits. */
const SOLDIER_SHARE = 0.32;
/** How far a pack spreads from its spot, in tiles. */
const PACK_REACH = 7;
/** Kept clear around the start, the door and the merchant, in tiles. */
const START_CLEAR = 16;
const DOOR_CLEAR = 6;

/** The many that die in one hit, and the leaders among them. Leaders get nastier along the way. */
const HORDES: Record<BiomeId, { weak: EnemyKind[]; leaders: EnemyKind[] }> = {
  crypt: { weak: ['skeleton', 'slime', 'skeleton', 'slime', 'mini_slime'], leaders: ['skeleton', 'slime', 'brute', 'skeleton', 'brute'] },
  catacombs: { weak: ['slime', 'skeleton', 'mini_slime', 'shade'], leaders: ['slime', 'shade', 'brute', 'skeleton', 'brute'] },
  sanctum: { weak: ['imp', 'skeleton', 'shade', 'skeleton'], leaders: ['skeleton', 'brute', 'imp', 'shade', 'brute'] },
};

const RUSH_SPEED: Record<EnemyKind, number> = { slime: 60, mini_slime: 78, skeleton: 66, imp: 56, shade: 74, brute: 46, boss: 0, bat: 150, bloater: 26, archer: 48, leech: 78 };

export function hordeTotal(players: number): number {
  return DIFFICULTY.hordeSize[Math.max(1, Math.min(4, players)) - 1];
}

interface Spot {
  stage: number;
  col: number;
  row: number;
  weight: number;
  size: number;
}

/** Picks which of the area's pack spots to fill and how big each pack is. */
function sharePacks(plan: AreaPlan, total: number, rnd: () => number): Spot[] {
  const ranked = plan.placed.flatMap(({ piece, col, row }, stage) =>
    [...piece.packs]
      .sort((a, b) => b[2] - a[2])
      .map(([c, r, count], rank) => ({ rank, spot: { stage, col: col + c, row: row + r, weight: count * (0.75 + rnd() * 0.5), size: MIN_PACK } }))
  );
  // Every piece gets one pack before any gets its second.
  ranked.sort((a, b) => a.rank - b.rank || b.spot.weight - a.spot.weight);
  const spots = ranked.slice(0, Math.round(total / PACK_SIZE)).map((r) => r.spot);
  let left = total - spots.length * MIN_PACK;
  // The first pack a hero meets stays small.
  const growing = spots.filter((s) => s.stage > 0);
  while (left > 0) {
    const room = growing.filter((s) => s.size < MAX_PACK);
    if (!room.length) break;
    const neediest = room.reduce((a, b) => (a.size / a.weight <= b.size / b.weight ? a : b));
    neediest.size++;
    left--;
  }
  return spots.sort((a, b) => a.stage - b.stage);
}

/** Tiles around a spot that can be walked to from it, nearest first. */
export function openTilesAround(isFloor: (c: number, r: number) => boolean, cols: number, col: number, row: number): [number, number][] {
  const queue: [number, number, number][] = [[col, row, 0]];
  const seen = new Set([row * cols + col]);
  for (const [c, r, n] of queue) {
    if (n >= PACK_REACH) continue;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const key = (r + dr) * cols + c + dc;
      if (seen.has(key) || !isFloor(c + dc, r + dr)) continue;
      seen.add(key);
      queue.push([c + dc, r + dr, n + 1]);
    }
  }
  return queue.map(([c, r]) => [c, r]);
}

interface PackPlan {
  theme: BiomeId;
  /** How far into the area: leaders get nastier along the way. */
  stage: number;
  /** Packs with different numbers mix different monsters. */
  variety: number;
  /** How strong: 1 is right for a new hero, 3 for one at the end of a mission. */
  power: number;
  ascension: number;
  /** The mission it is for. */
  kind: ModeKind;
  players: number;
  pack: number;
  /** Pin the leader count (default: ~1 per 12 monsters, none in trickle packs). */
  leaders?: number;
  /** Last Stand: kinds unlocked by the timeline at spawn time. No other kind may appear. */
  allowedKinds?: readonly EnemyKind[];
  /** Last Stand surge: restrict this pack to these kinds (a subset of the unlocked ones). */
  onlyKinds?: readonly EnemyKind[];
  /** Last Stand: how many of each new kind are already alive (caps replacement spots). */
  newKindCounts?: Partial<Record<PackNewKind, number>>;
  /** Last Stand: alive caps per new kind (the Warden fight tightens them). */
  newKindCaps?: Partial<Record<PackNewKind, number>>;
  modifiers?: readonly GateModifierId[];
  rnd: () => number;
}

/** The stage a monster kind first joins the horde. New kinds are progression events, not minute-1 noise. */
export const KIND_STAGE: Record<EnemyKind, number> = {
  mini_slime: 0,
  slime: 0,
  skeleton: 1,
  imp: 2,
  shade: 2,
  brute: 3,
  boss: 4,
  bat: 1,
  bloater: 3,
  archer: 4,
  leech: 5,
};

/** Round 14 pack kinds (Last Stand only; bats have their own spawner and never ride packs). */
const PACK_NEW_KINDS = ['bloater', 'archer', 'leech'] as const;
export type PackNewKind = (typeof PACK_NEW_KINDS)[number];

/** A crowd of weak monsters around one or two tough ones, asleep. */
export function buildPack(tiles: TileKind[][], places: Vec2[], plan: PackPlan): Enemy[] {
  const { theme, stage, variety, power, ascension, kind: mode, players, pack, modifiers = [], rnd } = plan;
  const roster = HORDES[theme];
  const survive = mode === 'survive';
  // Last Stand gates kinds by the timeline (allowedKinds, restricted further by onlyKinds for
  // surges); Hunt/Descent are frozen and keep the original rosters exactly.
  const gate = survive ? plan.onlyKinds ?? plan.allowedKinds : undefined;
  const allowed = (kinds: EnemyKind[]): EnemyKind[] => {
    if (!gate) return kinds;
    const kept = kinds.filter((k) => gate.includes(k));
    if (kept.length > 0) return kept;
    // A roster with nothing unlocked yet (e.g. Sanctum leaders at 0:00) falls back to slimes, never early kinds.
    const fallback = gate.includes('slime') ? 'slime' : gate[0];
    return fallback ? [fallback as EnemyKind] : kinds.slice(0, 1);
  };
  const weak = survive ? allowed(roster.weak) : roster.weak;
  const leaders = survive ? allowed(roster.leaders) : roster.leaders;
  // Relics make heroes stronger all run long, so health climbs to keep up.
  const tier = tierFor(ascension);
  const ascHp = tier.monsterHealth * MODES[mode].health;
  const menace = menaceFor(power, ascension, mode);
  const weakHp = Math.round((6 + (power - 1) * 4.5) * ascHp * DIFFICULTY.monsterHealth);
  const soldierHp = Math.round((30 + (power - 1) * 26) * ascHp * (1 + (players - 1) * 0.15) * DIFFICULTY.monsterHealth);
  const leaderHp = 1 + (power - 1) * 0.3;
  // Last Stand elites are ~1 in 12 of ALL spawns (per-enemy roll, so trickle packs contribute their share);
  // Hunt/Descent keep the original per-pack leader rule untouched. plan.leaders pins an explicit count.
  const leaderCount = plan.leaders ?? (survive ? places.filter(() => rnd() < 1 / 12).length : places.length >= (mode === 'hunt' ? 10 : TWO_LEADERS) ? 2 : 1);
  const soldierShare = mode === 'hunt' ? 0.55 : SOLDIER_SHARE;
  const impUnlocked = !gate || gate.includes('imp');
  const casters = survive
    ? !impUnlocked
      ? 0
      : 1 + (places.length >= TWO_LEADERS && rnd() < 0.5 ? 1 : 0)
    : power < 1.5 && stage < 2
      ? 0
      : 1 + (places.length >= TWO_LEADERS && rnd() < 0.5 ? 1 : 0);
  const main = weak[variety % weak.length];
  const other = weak[(variety + 1 + Math.floor(rnd() * (weak.length - 1))) % weak.length];
  const enemies: Enemy[] = [];
  // Last Stand packs of 6+: up to two places go to unlocked new kinds under their alive
  // caps. They replace crowd members; they are never leaders.
  const newCaps: Record<PackNewKind, number> = {
    bloater: plan.newKindCaps?.bloater ?? LAST_STAND.newMonsters.bloater.aliveCap,
    archer: plan.newKindCaps?.archer ?? LAST_STAND.newMonsters.archer.aliveCap,
    leech: plan.newKindCaps?.leech ?? LAST_STAND.newMonsters.leech.aliveCap,
  };
  const packNewCounts: Partial<Record<PackNewKind, number>> = {};
  let newUsed = 0;
  const pickNewKind = (): PackNewKind | undefined => {
    if (!survive || places.length < 6 || newUsed >= 2) return undefined;
    const candidates = PACK_NEW_KINDS.filter(
      (k) => gate?.includes(k) && (plan.newKindCounts?.[k] ?? 0) + (packNewCounts[k] ?? 0) < newCaps[k]
    );
    if (!candidates.length) return undefined;
    const kind = candidates[(variety + newUsed) % candidates.length];
    packNewCounts[kind] = (packNewCounts[kind] ?? 0) + 1;
    newUsed++;
    return kind;
  };
  places.forEach((at, n) => {
    const leads = n < leaderCount;
    const casts = !leads && n < leaderCount + casters;
    const newKind = !leads && !casts ? pickNewKind() : undefined;
    const soldier = !leads && !casts && (newKind !== undefined || rnd() < soldierShare);
    const kind = leads ? leaders[(stage + n) % leaders.length] : casts ? 'imp' : (newKind ?? (rnd() < 0.7 ? main : other));
    const pos = { x: at.x + (rnd() - 0.5) * 4, y: at.y + (rnd() - 0.5) * 4 };
    const enemy = createEnemy(kind, power, tiles, enemies, pos, 0, 1 + (players - 1) * 0.45);
    if (!enemy) return;
    Object.assign(enemy, { menace, state: 'chase', asleep: true, pack, facing: rnd() < 0.5 ? 1 : -1 });
    if (leads) {
      enemy.elite = true;
      enemy.hp = enemy.maxHp = Math.round(enemy.hp * MODES[mode].health * (kind === 'brute' ? 2.2 : 3.2) * leaderHp * (1 + (tier.leaderHealth - 1) * menace));
      const forceTrait = modifiers.includes('ironclad_elites');
      if (forceTrait || rnd() < tier.traitChance * MODES[mode].traits * grownFor(power, mode)) {
        const known = forceTrait ? 3 : MODES[mode].traitsOneByOne ? 1 + Math.floor(grownFor(power, mode) * 2.5) : 3;
        enemy.trait = (['armoured', 'warded', 'mender'] as const)[Math.floor(rnd() * Math.min(3, known))];
        if (enemy.trait === 'warded') enemy.barrier = enemy.maxHp * TRAIT_RULES.warded.share;
      }
      if (forceTrait) {
        enemy.hp = enemy.maxHp = Math.max(1, Math.round(enemy.hp * CRYPT_MASTERY.modifiers.ironclad_elites.eliteHpMult));
        if (enemy.trait === 'warded') enemy.barrier = enemy.maxHp * TRAIT_RULES.warded.share;
      }
      enemy.xpValue = 14 + Math.round(power);
      enemy.scoreValue *= 2;
    } else {
      if (soldier) enemy.soldier = true;
      else enemy.minor = true;
      enemy.rushes = !casts;
      enemy.hp = enemy.maxHp = soldier ? soldierHp : weakHp;
      enemy.xpValue = casts || soldier ? 4 : 2;
      enemy.scoreValue = casts || soldier ? 25 : 12;
      if (!casts) enemy.speed = RUSH_SPEED[kind] * (0.82 + rnd() * 0.36) * tier.speed * (RAMP.slowest + (1 - RAMP.slowest) * menace);
      // Round 14 kinds: never rushers (updateEnemies would run them straight at the hero),
      // with their own health shapes. Bats never ride packs, but the shape holds if one ever does.
      if (kind === 'bat' || kind === 'bloater' || kind === 'archer' || kind === 'leech') {
        enemy.rushes = false;
        enemy.roaming = false;
        if (kind === 'bat') {
          enemy.hp = enemy.maxHp = LAST_STAND.newMonsters.bat.hp;
          enemy.xpValue = LAST_STAND.newMonsters.bat.xp;
        } else if (kind === 'bloater') {
          enemy.hp = enemy.maxHp = Math.round(soldierHp * LAST_STAND.newMonsters.bloater.hpMult);
        } else if (kind === 'leech') {
          enemy.hp = enemy.maxHp = Math.round(soldierHp * LAST_STAND.newMonsters.leech.hpMult);
        }
      }
    }
    if (modifiers.includes('relentless_horde')) {
      enemy.speed *= CRYPT_MASTERY.modifiers.relentless_horde.speedMult;
      enemy.damage = Math.max(1, Math.round(enemy.damage * CRYPT_MASTERY.modifiers.relentless_horde.damageMult));
    }
    enemies.push(enemy);
  });
  // A mender never leads alone with the other leader unarmoured: the two make a formation to break.
  const [first, second] = enemies.filter((e) => e.elite);
  if (second && (first.trait === 'mender' || second.trait === 'mender')) {
    const guard = first.trait === 'mender' ? second : first;
    guard.trait = 'armoured';
    guard.barrier = undefined;
  }
  return enemies;
}

/** Fills an area with sleeping packs. `powerAt` says how strong each part's are. Also returns which part each pack is in. */
export function layHordes(
  plan: AreaPlan,
  theme: BiomeId,
  tiles: TileKind[][],
  props: Prop[],
  rnd: () => number,
  powerAt: (stage: number) => number,
  ascension: number,
  players: number,
  kind: ModeKind,
  modifiers: readonly GateModifierId[] = []
): { enemies: Enemy[]; stages: Map<number, number> } {
  const keepClear: [col: number, row: number, tiles: number][] = [];
  for (const { piece, col, row } of plan.placed) {
    if (piece.start) keepClear.push([col + piece.start[0], row + piece.start[1], START_CLEAR]);
    if (piece.door) keepClear.push([col + piece.door[0], row + piece.door[1], DOOR_CLEAR]);
    if (piece.merchant) keepClear.push([col + piece.merchant[0], row + piece.merchant[1], DOOR_CLEAR]);
  }
  const taken = new Set<number>();
  const at = (c: number, r: number) => r * plan.cols + c;
  const isFloor = (c: number, r: number) => tiles[r]?.[c] === 'floor' && plan.map[r][c] !== 'l';
  const isFree = (c: number, r: number) =>
    !taken.has(at(c, r)) &&
    !keepClear.some(([kc, kr, n]) => Math.abs(kc - c) + Math.abs(kr - r) < n) &&
    !props.some((p) => Math.hypot(p.x - c * TILE_SIZE - 8, p.y - r * TILE_SIZE - 8) < 14);

  const enemies: Enemy[] = [];
  const stages = new Map<number, number>();
  /** Those a cramped spot had no room for; later packs take them in. */
  let owed = 0;
  const targetTotal =
    kind === 'hunt'
      ? Math.round(hordeTotal(players) * BOSS_HUNT.packTotalShare)
      : kind === 'descent'
        ? Math.round(hordeTotal(players) * DESCENT.packTotalShare)
        : hordeTotal(players);
  sharePacks(plan, targetTotal, rnd).forEach((spot, i) => {
    const size = Math.min(MAX_PACK, spot.size + owed);
    const free = openTilesAround(isFloor, plan.cols, spot.col, spot.row).filter(([c, r]) => isFree(c, r));
    // A loose crowd, not a block: skip some tiles, and come back for them only if needed.
    const loose = free.filter(() => rnd() < 0.5);
    const places = [...loose, ...free.filter((t) => !loose.includes(t))].slice(0, size);
    owed += spot.size - places.length;
    for (const [c, r] of places) taken.add(at(c, r));
    stages.set(i + 1, spot.stage);
    const spots = places.map(([c, r]) => ({ x: c * TILE_SIZE + 8, y: r * TILE_SIZE + 8 }));
    // Last Stand opens with the timeline's first roster everywhere; later kinds arrive by raise().
    const allowedKinds = kind === 'survive' ? (LAST_STAND.timeline[0].kinds as readonly EnemyKind[]) : undefined;
    const newKindCounts = { bloater: 0, archer: 0, leech: 0 } as Partial<Record<PackNewKind, number>>;
    for (const e of enemies) if (e.kind === 'bloater' || e.kind === 'archer' || e.kind === 'leech') newKindCounts[e.kind] = (newKindCounts[e.kind] ?? 0) + 1;
    enemies.push(...buildPack(tiles, spots, { theme, stage: spot.stage, variety: i, power: powerAt(spot.stage), ascension, kind, players, pack: i + 1, modifiers, rnd, allowedKinds, newKindCounts }));
  });
  return { enemies, stages };
}
