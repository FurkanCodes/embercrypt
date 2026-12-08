import { MASTERY } from './balance';
import type { MissionKind } from './missions';

/** A hero's permanent level, from all the XP ever earned with them. */
export function masteryLevel(xp: number): { level: number; into: number; next: number } {
  let level = 1;
  let into = xp;
  let next = MASTERY.firstLevel;
  while (level < MASTERY.maxLevel && into >= next) {
    into -= next;
    level++;
    next = MASTERY.firstLevel + (level - 1) * MASTERY.perLevel;
  }
  return level < MASTERY.maxLevel ? { level, into, next } : { level, into: 0, next: 0 };
}

/** A failed mission counts for less the sooner it ends, so dying at once earns nothing. */
const FULL_FAIL_SEC = 480;

/** How much of a mission this one counts as. */
export function missionShare(won: boolean, seconds: number): number {
  return won ? 1 : MASTERY.failedShare * Math.min(1, seconds / FULL_FAIL_SEC);
}

export function masteryXpFor(kind: MissionKind, won: boolean, seconds: number): number {
  return Math.round(MASTERY.winXp[kind] * missionShare(won, seconds));
}
