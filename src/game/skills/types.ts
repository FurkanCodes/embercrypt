import type { Element } from '../elements';
import type { EngineHost } from '../engine/EngineContext';
import type { Player, WeaponId } from '../types';
import type { Boost, GemId } from './gems';

/** Auras are switched on and off; everything else is cast. */
export type SkillKind = 'attack' | 'aura' | 'buff' | 'vent';

export interface SkillCast {
  host: EngineHost;
  p: Player;
  /** Cast in Overdrive or after a War Cry. */
  empowered: boolean;
  /** What its gems add. The parts in `parts.ts` apply it. */
  boost: Boost;
  /** One of the further casts a Split or Echo gem makes. */
  extra?: boolean;
}

/** Draws an icon on an 18x18 grid. */
export type IconPen = (x: number, y: number, w: number, h: number, color: string) => void;

/** A hero an aura covers: its wearer, or a friend near them. */
export interface Covered {
  hero: Player;
  wearer: Player;
  boost: Boost;
}

/** Another way a skill can play. A hero picks one at the Ember Altar, or none. */
export interface SkillForm {
  /** Saved on players' computers, so never rename one. */
  id: string;
  name: string;
  desc: string;
  /** Missions with the skill on a key before it opens; 0 is open from the start, and chosen. */
  missions: number;
  icon: (pen: IconPen) => void;
}

interface SkillBase {
  /** Saved on players' computers, so never rename one. */
  id: string;
  name: string;
  desc: string;
  /** What its hits are. Without one they are never resisted and leave no mark. */
  element?: Element;
  /** Attacks belong to one hero; the rest are for everyone. */
  hero?: WeaponId;
  /** The gems that fit it. */
  gems: GemId[];
  icon: (pen: IconPen) => void;
  /** The chosen one is in `boost.form`. */
  forms?: SkillForm[];
}

export interface CastSkill extends SkillBase {
  kind: Exclude<SkillKind, 'aura'>;
  cooldown: number;
  /** Heat it adds below Overdrive. In Overdrive it spends some instead. */
  heat: number;
  cast: (c: SkillCast) => void;
  /** It can't be cast with less Heat than this. Each gem asks for 10 more. */
  minHeat?: number;
  /** Any other reason it can't be cast right now. */
  blocked?: (p: Player) => string | undefined;
  /** A second press that does something else, even while cooling down. It costs nothing; true if it did. */
  again?: (host: EngineHost, p: Player) => boolean;
  /** Small lights on its slot: how many are lit, out of how many. */
  pips?: (p: Player, form: string) => [lit: number, of: number] | undefined;
}

export interface AuraSkill extends SkillBase {
  kind: 'aura';
  /** The effect in `data/vfx.json` with the skill's id marks this edge around everyone it covers. */
  radius: number;
  color: string;
  /** Twice a second, with everyone it covers listed once. */
  pulse: (host: EngineHost, covered: Covered[]) => void;
}

export type SkillDef = CastSkill | AuraSkill;
