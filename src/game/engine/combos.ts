import { PALETTE } from '../palette';
import { Strike, strikeArea } from '../skills/parts';
import type { Player, Vec2, WeaponId } from '../types';
import type { EngineHost } from './EngineContext';

interface Combo extends Strike {
  name: string;
  recipe: string;
}

const COMBOS: Record<'powderSun' | 'eclipse' | 'siegeBell', Combo> = {
  powderSun: { name: 'Powder Sun', recipe: 'powder_sun', radius: 64, damage: 44, push: 240 },
  eclipse: { name: 'Eclipse', recipe: 'eclipse_seal', radius: 55, damage: 33, push: -230, slow: 2 },
  siegeBell: { name: 'Siege Bell', recipe: 'siege_bell', radius: 60, damage: 36, push: 285, slow: 1.4 },
};

/** How long after one skill lands a friend's can still join it. */
const WINDOW_SEC = 1.5;
/** Each pair of heroes has to wait this long between combos. */
const PAIR_SEC = 8;

function comboFor(a: WeaponId, b: WeaponId): Combo {
  if (a !== 'lance' && b !== 'lance') return COMBOS.powderSun;
  if (a !== 'scattergun' && b !== 'scattergun') return COMBOS.eclipse;
  return COMBOS.siegeBell;
}

/** Call when an area skill lands: if one from another class just landed here, they combine. */
export function landSkill(host: EngineHost, p: Player, { x, y }: Vec2, radius: number): void {
  const partner = host.players.find((ally) => {
    const mark = ally.comboRune;
    return (
      ally.weaponId !== p.weaponId &&
      !ally.downed &&
      mark &&
      mark.expires > host.time &&
      (p.comboWait[ally.id] ?? 0) <= host.time &&
      Math.hypot(mark.x - x, mark.y - y) <= Math.max(mark.radius, radius)
    );
  });
  if (!partner) {
    p.comboRune = { x, y, radius, expires: host.time + WINDOW_SEC };
    return;
  }
  p.comboRune = partner.comboRune = undefined;
  p.comboWait[partner.id] = partner.comboWait[p.id] = host.time + PAIR_SEC;
  const combo = comboFor(p.weaponId, partner.weaponId);
  host.emitVfx(combo.recipe, x, y, p.aimAngle);
  host.spawnFloatingText(x, y - 16, combo.name.toUpperCase(), PALETTE.GOLD);
  strikeArea(host, p, { x, y }, combo);
}
