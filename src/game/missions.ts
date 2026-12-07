import { DROPS, LEVELS } from './balance';
import type { Vec2 } from './types';

export type MissionKind = 'hunt' | 'survive' | 'descent';

export interface Mission {
  kind: MissionKind;
  /** The floor whose theme and boss it uses: 1 Crypt, 2 Catacombs, 3 Sanctum. The Descent ignores it. */
  place: number;
}

/** What the mission still asks for. Part of the room, so plain JSON. */
export interface RoomMission {
  kind: MissionKind;
  /** Where the living champions are. In a hunt, the gate opens once there are none. */
  marks: Vec2[];
  /** Champions still to come in a last stand. */
  owed?: number;
  /** The run time when its rules last ran. */
  at?: number;
}

export const SEALS = 3;
export const SURVIVE_SEC = 600;

export const MISSION_KINDS: { kind: MissionKind; name: string; length: string; desc: string }[] = [
  { kind: 'hunt', name: 'Boss Hunt', length: '10-15 min', desc: 'Kill three seal bearers to open the gate, then slay the boss.' },
  { kind: 'survive', name: 'Last Stand', length: '10 min', desc: 'The horde never stops growing. Stay alive until dawn.' },
  { kind: 'descent', name: 'The Descent', length: '15-25 min', desc: 'All three places and their bosses in one long run.' },
];

export const PLACES = ['Crypt', 'Catacombs', 'Sanctum'];

export function missionName({ kind, place }: Mission): string {
  const { name } = MISSION_KINDS.find((m) => m.kind === kind)!;
  return kind === 'descent' ? name : `${name} · ${PLACES[place - 1]}`;
}

/** Last stands have far more to kill, and ever faster, so levels cost more there. */
export function xpCost(kind: MissionKind | undefined, level: number): number {
  return kind === 'survive' ? LEVELS.survive.first + (level - 1) * LEVELS.survive.perLevel : 1;
}

/** For the same reason the small ones there drop less gold and fewer hearts. */
export function lootShare(kind: MissionKind | undefined): number {
  return kind === 'survive' ? DROPS.surviveShare : 1;
}
