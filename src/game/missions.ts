import { MODES } from './balance';
import { GATE_MODIFIERS, type GateModifierId, readModifiers } from './cryptMastery';
import type { EnemyKind, Vec2 } from './types';

export type MissionKind = 'hunt' | 'survive' | 'descent';

export interface Mission {
  kind: MissionKind;
  /** The floor whose theme and boss it uses: 1 Crypt, 2 Catacombs, 3 Sanctum. The Descent ignores it. */
  place: number;
  /** Optional Crypt Mastery mix-and-match Gate Modifiers active for this run. */
  modifiers?: GateModifierId[];
}

export type FindKind = 'chest' | 'altar' | 'shrine';

/** Something to find in a last stand. Plain JSON, kept by the host. */
export interface Find {
  id: number;
  kind: FindKind;
  x: number;
  y: number;
  /** 0 to 1: how far it is opened, charged or taken. */
  progress: number;
  /** A chest's price in gold. */
  cost?: number;
  /** It has been used. It stays a few seconds to show it, then goes. */
  taken?: boolean;
}

/** An altar's circle. */
export const ALTAR_RADIUS = 70;

/** What the mission still asks for. Part of the room, so plain JSON. */
export interface RoomMission {
  kind: MissionKind;
  /** Where the living champions are. In a hunt, the gate opens once there are none. */
  marks: Vec2[];
  /** Champions still to come in a last stand. */
  owed?: number;
  /** The run time when its rules last ran. */
  at?: number;
  /** Last Stand: next checkpoint index (0..3, >=4 means Extinction active). */
  checkpoint?: number;
  /** Last Stand: checkpoint index (1..4) chosen if the party extracted early or on dawn. */
  extractedAtCheckpoint?: number;
  /** Last Stand: Overtime Champions slain during Extinction (past 12:00). */
  overtimeKills?: number;
  /** Last Stand: timestamp for next Overtime Champion arrival. */
  nextOvertimeAt?: number;
  /** Last Stand: enemy kinds already announced this run (arrival banners fire once per kind). */
  seenKinds?: EnemyKind[];
  /** Last Stand: next timeline row (index into LAST_STAND.timeline) still to fire. */
  timelineIdx?: number;
  /** Last Stand: next opening-surge (index into LAST_STAND.opening.surgeTimes) still to fire. */
  openingSurgeIdx?: number;
  /** Last Stand: run time of the next bat swarm. */
  batNextAt?: number;
  /** Last Stand: the point the current bat warning is drawn through (host-set). */
  batWarnPoint?: { x: number; y: number };
  /** Last Stand find schedules (host-set). */
  chestNextAt?: number;
  chestOpened?: number;
  altarIdx?: number;
  shrineIdx?: number;
  findSeq?: number;
  /** Last Stand: the Warden has risen / is dead (killing him wins the run). */
  wardenSpawned?: boolean;
  wardenDead?: boolean;
  /** Last Stand Extinction: entered after the Warden fell; scaling counts from extinctionStartAt. */
  extinction?: boolean;
  extinctionStartAt?: number;
  /** Extinction's delta payout (overtime rewards) already settled on death/leave. */
  extinctionSettled?: boolean;
  /** Host-only Warden stuck sampling. */
  wardenSampleAt?: number;
  wardenSampleX?: number;
  wardenSampleY?: number;
  /** Last Stand: what there is to find. */
  finds?: Find[];
  /** Last Stand: the run time a shrine's curse ends, while there is one. */
  curseEndsAt?: number;
  /** Last Stand: next onboarding coach-mark index shown this run. */
  coach?: number;
}

export const SEALS = 3;
export const SURVIVE_SEC = 720;

export const MISSION_KINDS: { kind: MissionKind; name: string; length: string; desc: string }[] = [
  { kind: 'hunt', name: 'Boss Hunt', length: '10-15 min', desc: 'Kill three seal bearers to open the gate, then slay the boss.' },
  { kind: 'survive', name: 'Last Stand', length: 'Endless · 12:00+ overtime', desc: 'One endless horde. Evolve your build, survive past 12:00 into Extinction — falling keeps your loot.' },
  { kind: 'descent', name: 'The Descent', length: '15-25 min', desc: 'Five procedural floors with Safe Pocket protection, Vaults, and stacking Depth Multipliers.' },
];

export const PLACES = ['Crypt', 'Catacombs', 'Sanctum'];

export function missionName({ kind, place }: Mission): string {
  const { name } = MISSION_KINDS.find((m) => m.kind === kind)!;
  return kind === 'descent' ? name : `${name} · ${PLACES[place - 1]}`;
}

export function missionModifierSummary(modifiers: readonly GateModifierId[] | undefined): string {
  const clean = readModifiers(modifiers);
  if (clean.length === 0) return 'No Gate Modifiers';
  return clean.map((id) => GATE_MODIFIERS.find((m) => m.id === id)?.name ?? id).join(' · ');
}

/** Last stands have far more to kill, and ever faster, so levels cost more there. */
export function xpCost(kind: MissionKind | undefined, level: number): number {
  const { first, perLevel } = MODES[kind ?? 'descent'].levelCost;
  const mult = first + (level - 1) * perLevel;
  // Survive's multiplier eases down (negative perLevel) but never below its level-30 value:
  // past that the LEVELS base keeps costs rising instead of falling through zero into a freeze.
  if (kind === 'survive' && perLevel < 0) return Math.max(mult, first + perLevel * 29);
  return mult;
}

/** For the same reason the small ones there drop less gold. */
export function lootShare(kind: MissionKind | undefined): number {
  return MODES[kind ?? 'descent'].gold;
}
