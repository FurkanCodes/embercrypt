import { ELEMENT_RULES } from './balance';
import { BLUE_FIRE } from './palette';
import type { IconPen } from './skills/types';
import type { BiomeId, BossVariant, Enemy, EnemyKind } from './types';

/**
 * Fire, ice and lightning: what resists what, and how each looks. Only skills
 * have an element, so left-click attacks are never resisted. Marks and
 * reactions are in `engine/reactions.ts`, the numbers in `balance.ts`.
 */

export type Element = 'fire' | 'ice' | 'lightning';

/** In the order a Prism gem goes through them, and the order co-op counts them. */
export const ELEMENTS: Element[] = ['fire', 'ice', 'lightning'];

export interface Matchup {
  weak: Element;
  resists: Element;
}

/** What monsters are weak to and resist in each place. A new place won't compile without a line here. */
export const PLACE_ELEMENTS: Record<BiomeId, Matchup> = {
  crypt: { weak: 'fire', resists: 'lightning' },
  catacombs: { weak: 'lightning', resists: 'ice' },
  sanctum: { weak: 'ice', resists: 'fire' },
};

/** A monster kind or boss with a line here goes by it, wherever it is. */
export const MONSTER_ELEMENTS: Partial<Record<EnemyKind | BossVariant, Matchup>> = {};

export function matchupFor(place: BiomeId, enemy?: Pick<Enemy, 'kind' | 'bossVariant'>): Matchup {
  return (enemy && MONSTER_ELEMENTS[enemy.bossVariant ?? enemy.kind]) ?? PLACE_ELEMENTS[place];
}

/** What a hit of this element is multiplied by. The horde's small ones don't care. */
export function elementFit(place: BiomeId, enemy: Enemy, element: Element, pierce: boolean): number {
  if (enemy.minor) return 1;
  const { weak, resists } = matchupFor(place, enemy);
  if (element === weak) return ELEMENT_RULES.weak;
  return element === resists && !pierce ? ELEMENT_RULES.resisted : 1;
}

export const ELEMENT_NAMES: Record<Element, string> = { fire: 'Fire', ice: 'Ice', lightning: 'Lightning' };

/** Ice stays pale, because deep blue means Overdrive. */
export const ELEMENT_COLORS: Record<Element, { colorEdge: string; colorOuter: string; colorCore: string; colorHot: string }> = {
  fire: { colorEdge: '#b3202a', colorOuter: '#ff6a1f', colorCore: '#ffc04a', colorHot: '#fff3b0' },
  ice: { colorEdge: '#226a82', colorOuter: '#58c4d4', colorCore: '#aeeaec', colorHot: '#f4ffff' },
  lightning: { colorEdge: '#47209a', colorOuter: '#9d5cff', colorCore: '#ddc6ff', colorHot: '#ffffff' },
};

/** In Overdrive each is a shade brighter, with a white-hot middle. Much paler and bloom turns them into white blobs. */
const EMPOWERED_ELEMENT: typeof ELEMENT_COLORS = {
  fire: { colorEdge: '#e0481c', colorOuter: '#ffa028', colorCore: '#ffe27a', colorHot: '#ffffff' },
  ice: { colorEdge: '#2a88a0', colorOuter: '#58d8e8', colorCore: '#b8f6f4', colorHot: '#ffffff' },
  lightning: { colorEdge: '#5a22c8', colorOuter: '#a85cff', colorCore: '#ead8ff', colorHot: '#ffffff' },
};

export function elementColors(element: Element, empowered = false): (typeof ELEMENT_COLORS)[Element] {
  return (empowered ? EMPOWERED_ELEMENT : ELEMENT_COLORS)[element];
}

/** Added to an effect's name, before any `BLUE_FIRE`, these play it in an element's colours. */
export const ELEMENT_SUFFIX: Record<Element, string> = { fire: '!', ice: '*', lightning: '^' };

/** The name that plays an effect as a cast should look. `tint` is an element that isn't the skill's own. */
export function tinted(id: string, tint?: Element, empowered = false): string {
  return id + (tint ? ELEMENT_SUFFIX[tint] : '') + (empowered ? BLUE_FIRE : '');
}

const FLAME_ROWS = ['....o...', '....oo..', '...omo..', '..ommo.o', '.ommmooo', '.omllmmo', 'omllllmo', 'omllllmo', '.omllmo.', '..oooo..'];
const FLAKE_ROWS = ['....l....', '..m.l.m..', '...mlm...', '.m..l..m.', 'llllllllm', '.m..l..m.', '...mlm...', '..m.l.m..', '....m....'];
const BOLT_ROWS = ['....lll.', '...llm..', '..llm...', '.llm....', 'lllllm..', '...llm..', '..llm...', '..lm....', '.lm.....', '.m......'];

const SHAPES: Record<Element, string[]> = { fire: FLAME_ROWS, ice: FLAKE_ROWS, lightning: BOLT_ROWS };

/** An element's mark on an 18x18 grid, with a dark rim so it reads over anything. */
export function drawElement(pen: IconPen, element: Element): void {
  const rows = SHAPES[element];
  const { colorEdge, colorOuter, colorCore } = ELEMENT_COLORS[element];
  const colors: Record<string, string> = { o: element === 'fire' ? colorEdge : colorOuter, m: colorOuter, l: colorCore };
  const left = Math.floor((18 - rows[0].length * 1.6) / 2);
  const dots = rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === '.' ? [] : [{ x: left + Math.round(x * 1.6), y: 1 + Math.round(y * 1.6), color: colors[c] }])));
  for (const d of dots) pen(d.x - 1, d.y - 1, 4, 4, '#090710');
  for (const d of dots) pen(d.x, d.y, 2, 2, d.color);
}
