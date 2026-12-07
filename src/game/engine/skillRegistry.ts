import type { Player } from '../types';
import type { EngineHost } from './EngineContext';

export interface HeroSkillContext {
  host: EngineHost;
  player: Player;
  empowered: boolean;
}

export type HeroSkillHandler = (ctx: HeroSkillContext) => void;

const registry = new Map<string, HeroSkillHandler>();

/** Registers an active skill handler keyed by hero/weapon ID (extensible for new classes). */
export function registerHeroSkill(id: string, handler: HeroSkillHandler): void {
  registry.set(id, handler);
}

/** Looks up the active skill handler for a hero/weapon ID. */
export function getHeroSkill(id: string): HeroSkillHandler | undefined {
  return registry.get(id);
}
