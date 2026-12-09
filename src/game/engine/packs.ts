import { PALETTE } from '../palette';
import type { Enemy } from '../types';
import type { EngineHost } from './EngineContext';
import { stepsTo } from './pathing';

/** Walking distance in tiles, so a pack across a drop sleeps on. */
const WAKE_STEPS = 13;
/** No path is this much shorter than it looks, so skip the search. */
const WAKE_REACH = WAKE_STEPS * 16;

/** Packs this close, in walking steps, come looking for the heroes. */
const CALL_STEPS = 55;
/** How many may be up around each hero before no more are called, for the first hero and for each one more. */
const CALL_UNTIL = 42;
const CALL_UNTIL_EXTRA = 14;
const CALL_EVERY = 0.6;
/** Nobody comes until a hero leaves the start. */
const START_REST = 90;
/** Left this far behind, an enemy lies down again. */
const FORGET_DIST = 1000;
/** They hurry until they are about to come into view, then walk. */
const HURRY_STEPS = 24;
const HURRY_SPEED = 1.9;
const ROAM_SPEED = 0.75;
let callTimer = 0;

/** Wakes everyone an enemy sleeps or walks beside. */
export function wakePack(host: EngineHost, first: Enemy): void {
  const slept = first.asleep;
  for (const e of host.enemies) {
    if ((!e.asleep && !e.roaming) || (e !== first && e.pack !== first.pack)) continue;
    // Nobody attacks the moment they open their eyes; those on their way are already up.
    e.stateTimer = e.roaming && e.rushes ? 0 : 0.8 + Math.random() * 0.9;
    e.asleep = false;
    e.roaming = false;
    e.state = 'chase';
    if (slept && !e.minor) host.spawnBurst(e.x, e.y, 5, PALETTE.STONE_LIGHT, 45);
  }
  if (!slept) return;
  host.spawnFloatingText(first.x, first.y - 16, 'AWAKE!', PALETTE.CRIMSON);
  host.emitSfx('urnBreak', first);
}

function stepsToHeroes(host: EngineHost, e: Enemy): number {
  let best = Infinity;
  for (const pl of host.players) {
    const steps = pl.downed || pl.extracted ? -1 : stepsTo(host.room, e, pl.x, pl.y);
    if (steps >= 0) best = Math.min(best, steps);
  }
  return best;
}

/** Keeps the fight coming: while few are up, the nearest sleeping pack sets off towards the heroes. */
export function callPacks(host: EngineHost, dt: number): void {
  const start = host.room.area?.start;
  callTimer -= dt;
  // A last stand brings in its own.
  if (!start || callTimer > 0 || host.room.mission?.kind === 'survive') return;
  callTimer = CALL_EVERY;
  const heroes = host.players.filter((pl) => !pl.downed && !pl.extracted);
  for (const e of host.enemies) {
    if (e.asleep || heroes.some((pl) => Math.hypot(pl.x - e.x, pl.y - e.y) < FORGET_DIST)) continue;
    e.asleep = true;
    e.roaming = false;
    e.state = 'chase';
  }
  // Seal bearers have to be found.
  const guards = new Set(host.enemies.filter((e) => e.champion).map((e) => e.pack));
  for (const pl of heroes) {
    if (Math.hypot(pl.x - start.x, pl.y - start.y) < START_REST) continue;
    const company = heroes.filter((o) => Math.hypot(o.x - pl.x, o.y - pl.y) < 320).length;
    const up = host.enemies.filter((e) => !e.asleep && Math.hypot(e.x - pl.x, e.y - pl.y) < 900).length;
    if (up >= CALL_UNTIL + (company - 1) * CALL_UNTIL_EXTRA) continue;
    let next: Enemy | null = null;
    let nearest = CALL_STEPS + 1;
    for (const e of host.enemies) {
      const steps = e.asleep && !guards.has(e.pack) ? stepsTo(host.room, e, pl.x, pl.y) : -1;
      if (steps < 0 || steps >= nearest) continue;
      next = e;
      nearest = steps;
    }
    if (!next) continue;
    const { pack } = next;
    for (const e of host.enemies) {
      if (!e.asleep || e.pack !== pack) continue;
      e.asleep = false;
      e.roaming = true;
      e.stateTimer = 0;
    }
  }
}

/** Walks a called enemy in. Returns how fast it goes, or 0 once it should fight. */
export function roamSpeed(host: EngineHost, e: Enemy): number {
  const steps = stepsToHeroes(host, e);
  if (steps > WAKE_STEPS - 2) return steps > HURRY_STEPS ? HURRY_SPEED : ROAM_SPEED;
  e.roaming = false;
  e.stateTimer = e.rushes ? 0 : 0.6 + Math.random() * 0.8;
  return 0;
}

export function shouldWake(host: EngineHost, e: Enemy): boolean {
  return host.players.some((pl) => {
    if (pl.downed || pl.extracted || Math.hypot(pl.x - e.x, pl.y - e.y) > WAKE_REACH) return false;
    const steps = stepsTo(host.room, e, pl.x, pl.y);
    return steps >= 0 && steps <= WAKE_STEPS;
  });
}
