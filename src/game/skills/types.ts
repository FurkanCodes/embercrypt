import type { EngineHost } from '../engine/EngineContext';
import type { Player, WeaponId } from '../types';

/** Auras are switched on and off; everything else is cast. */
export type SkillKind = 'attack' | 'aura' | 'buff' | 'vent';

export interface SkillCast {
  host: EngineHost;
  p: Player;
  /** Cast in Overdrive or after a War Cry. */
  empowered: boolean;
}

/** Draws an icon on an 18x18 grid. */
export type IconPen = (x: number, y: number, w: number, h: number, color: string) => void;

/** A hero an aura covers: its wearer, or a friend near them. */
export interface Covered {
  hero: Player;
  wearer: Player;
}

interface SkillBase {
  /** Saved on players' computers, so never rename one. */
  id: string;
  name: string;
  desc: string;
  /** Attacks belong to one hero; the rest are for everyone. */
  hero?: WeaponId;
  icon: (pen: IconPen) => void;
}

export interface CastSkill extends SkillBase {
  kind: Exclude<SkillKind, 'aura'>;
  cooldown: number;
  /** Heat it adds below Overdrive. In Overdrive it spends some instead. */
  heat: number;
  cast: (c: SkillCast) => void;
  /** Why it can't be cast right now, if it can't. */
  blocked?: (p: Player) => string | undefined;
  /** Small lights on its slot: how many are lit, out of how many. */
  pips?: (p: Player) => [lit: number, of: number];
}

export interface AuraSkill extends SkillBase {
  kind: 'aura';
  /** Sparks mark its edge around everyone it covers. */
  radius: number;
  color: string;
  /** Twice a second, with everyone it covers listed once. */
  pulse: (host: EngineHost, covered: Covered[]) => void;
}

export type SkillDef = CastSkill | AuraSkill;
