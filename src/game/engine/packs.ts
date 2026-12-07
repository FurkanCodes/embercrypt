import { PALETTE } from '../palette';
import type { Enemy } from '../types';
import type { EngineHost } from './EngineContext';
import { stepsTo } from './pathing';

/** Walking distance in tiles, so a pack across a drop sleeps on. */
const WAKE_STEPS = 13;
/** No path is this much shorter than it looks, so skip the search. */
const WAKE_REACH = WAKE_STEPS * 16;

/** Wakes everyone an enemy sleeps beside. */
export function wakePack(host: EngineHost, sleeper: Enemy): void {
  for (const e of host.enemies) {
    if (!e.asleep || (e !== sleeper && e.pack !== sleeper.pack)) continue;
    e.asleep = false;
    e.state = 'chase';
    // Nobody attacks the moment they open their eyes.
    e.stateTimer = 0.8 + Math.random() * 0.9;
    if (!e.minor) host.spawnBurst(e.x, e.y, 5, PALETTE.STONE_LIGHT, 45);
  }
  host.spawnFloatingText(sleeper.x, sleeper.y - 16, 'AWAKE!', PALETTE.CRIMSON);
  host.emitSfx('urnBreak', sleeper);
}

export function shouldWake(host: EngineHost, e: Enemy): boolean {
  return host.players.some((pl) => {
    if (pl.downed || Math.hypot(pl.x - e.x, pl.y - e.y) > WAKE_REACH) return false;
    const steps = stepsTo(host.room, e, pl.x, pl.y);
    return steps >= 0 && steps <= WAKE_STEPS;
  });
}
