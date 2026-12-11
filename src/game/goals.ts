import { GOALS, LS_BOOSTS, LS_LOCKED_RELICS, LS_LOCKED_SKILLS, type GoalId, type LsBoostId } from './balance';
import type { GoalStats, Player, WeaponId } from './types';

/** `?unlock` opens every Last Stand goal lock too, for testing. Nothing is saved by it. */
export const LS_OPEN_ALL = typeof location !== 'undefined' && new URLSearchParams(location.search).has('unlock');

export type GoalDef = (typeof GOALS)[number];

export const LS_STARTER_SKILLS = ['fireball', 'pyre_pillar', 'cinder_aura', 'war_cry', 'ash_skin'];

export function emptyGoalStats(): GoalStats {
  return { time: 0, bestReleaseKills: 0, miniBossKills: 0, chestsOpened: 0, evolutions: 0, cursesSurvived: 0, wardenKills: 0 };
}

/** Players rebuilt by hand in tests may predate the field; real heroes always have it. */
export function ensureGoalStats(p: Player): GoalStats {
  p.goalStats ??= emptyGoalStats();
  return p.goalStats;
}

export function bumpGoal(p: Player, key: keyof GoalStats, amount = 1): void {
  const stats = ensureGoalStats(p);
  stats[key] += amount;
}

export function goalById(id: string): GoalDef | undefined {
  return GOALS.find((g) => g.id === id);
}

export function goalCurrent(goal: GoalDef, stats: GoalStats): number {
  const raw = stats[goal.metric] ?? 0;
  return goal.metric === 'time' ? Math.floor(raw) : raw;
}

export function isGoalDone(goal: GoalDef, stats: GoalStats): boolean {
  return goalCurrent(goal, stats) >= goal.target;
}

/** Every goal these stats satisfy, in table order. */
export function completedGoalIds(stats: GoalStats): string[] {
  return GOALS.filter((g) => isGoalDone(g, stats)).map((g) => g.id);
}

export interface GoalProgress {
  goal: GoalDef;
  current: number;
  target: number;
  ratio: number;
}

export function goalProgress(goal: GoalDef, stats: GoalStats): GoalProgress {
  const current = goalCurrent(goal, stats);
  return { goal, current, target: goal.target, ratio: Math.max(0, Math.min(1, current / goal.target)) };
}

/** The unfinished goal with the most progress; ties go to the earlier goal in the table. */
export function nearestGoal(stats: GoalStats, doneIds: readonly string[] = []): GoalProgress | undefined {
  const done = new Set(doneIds);
  let best: GoalProgress | undefined;
  for (const goal of GOALS) {
    if (done.has(goal.id) || isGoalDone(goal, stats)) continue;
    const progress = goalProgress(goal, stats);
    if (!best || progress.ratio > best.ratio) best = progress;
  }
  return best;
}

export function validateGoalIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<string>(GOALS.map((g) => g.id));
  return [...new Set(raw.filter((id): id is string => typeof id === 'string' && valid.has(id)))];
}

/** Boost ranks, clamped to what exists; unknown ids and junk dropped. */
export function normalizeLsBoosts(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, rank] of Object.entries(raw as Record<string, unknown>)) {
    const def = LS_BOOSTS[id as LsBoostId];
    if (!def || typeof rank !== 'number' || !Number.isFinite(rank)) continue;
    const clamped = Math.max(0, Math.min(def.costs.length, Math.floor(rank)));
    if (clamped > 0) out[id] = clamped;
  }
  return out;
}

export function lsBoostCost(id: string, rank: number): number | undefined {
  return LS_BOOSTS[id as LsBoostId]?.costs[rank];
}

export function lsBoostMax(id: string): number {
  return LS_BOOSTS[id as LsBoostId]?.costs.length ?? 0;
}

/** Applies Last Stand boosts to a fresh hero. Callers gate this to survive runs; nowhere else. */
export function applyLsBoosts(p: Player, rawRanks: Record<string, number> | undefined): void {
  const ranks = normalizeLsBoosts(rawRanks);
  p.lsBoosts = ranks;
  const vigour = ranks.vigour ?? 0;
  if (vigour > 0) {
    const gain = LS_BOOSTS.vigour.healthPerRank * vigour;
    p.maxHp += gain;
    p.hp += gain;
  }
  const learner = ranks.quick_learner ?? 0;
  if (learner > 0) p.stats.xpMult = 1 + LS_BOOSTS.quick_learner.xpPerRank * learner;
  const step = ranks.light_step ?? 0;
  if (step > 0) p.stats.moveSpeed *= 1 + LS_BOOSTS.light_step.speedPerRank * step;
  const choice = ranks.second_choice ?? 0;
  if (choice > 0) p.rerolls += LS_BOOSTS.second_choice.rerollsPerRank * choice;
  const steady = ranks.steady_flame ?? 0;
  if (steady > 0) p.stats.heatCoolRate *= Math.max(0, 1 - LS_BOOSTS.steady_flame.drainSlowPerRank * steady);
}

export function goalDoneFor(doneIds: readonly string[], goalId: GoalId): boolean {
  return LS_OPEN_ALL || doneIds.includes(goalId);
}

export function lsSkillOpen(skillId: string, doneIds: readonly string[]): boolean {
  if (LS_OPEN_ALL || LS_STARTER_SKILLS.includes(skillId)) return true;
  const goal = LS_LOCKED_SKILLS[skillId];
  return !goal || doneIds.includes(goal);
}

export function lsRelicOpen(relicId: string, doneIds: readonly string[]): boolean {
  if (LS_OPEN_ALL) return true;
  const goal = LS_LOCKED_RELICS[relicId];
  return !goal || doneIds.includes(goal);
}

export function lsHeroOpen(hero: WeaponId, doneIds: readonly string[]): boolean {
  if (LS_OPEN_ALL || hero === 'wand') return true;
  return goalDoneFor(doneIds, hero === 'scattergun' ? 'survive_8m' : 'kill_warden');
}

/** Hunt/Descent open by the Warden goal; old saves keep them open via `legacyProgress` (see stash). */
export function lsModesOpen(doneIds: readonly string[]): boolean {
  return LS_OPEN_ALL || doneIds.includes('kill_warden');
}

/** The goal that opens a hero, for lock labels in the picker. */
export function heroGoalId(hero: WeaponId): GoalId | undefined {
  return hero === 'scattergun' ? 'survive_8m' : hero === 'lance' ? 'kill_warden' : undefined;
}

export function goalToastText(goal: GoalDef): string {
  return `Goal: ${goal.label} · ${goal.unlockLabel}`;
}

export function formatGoalAmount(goal: GoalDef, value: number): string {
  if (goal.metric !== 'time') return String(value);
  const m = Math.floor(value / 60);
  const s = Math.floor(value % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}
