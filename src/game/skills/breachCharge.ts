import { landSkill } from '../engine/combos';
import { PALETTE } from '../palette';
import { ahead, strikeArea } from './parts';
import type { CastSkill } from './types';

export const breachCharge: CastSkill = {
  id: 'breach_charge',
  name: 'Breach Charge',
  desc: 'Blasts a pack ahead of you and scatters it. Overdrive: bigger blast.',
  kind: 'attack',
  hero: 'scattergun',
  cooldown: 6,
  heat: 14,
  icon: (pen) => {
    for (let a = 0; a < 12; a++) {
      const q = (a / 12) * Math.PI * 2;
      for (let k = 3; k < (a % 2 ? 6 : 9); k++) pen(8.5 + Math.cos(q) * k, 8.5 + Math.sin(q) * k, 2, 2, k > 6 ? PALETTE.CRIMSON_DARK : k > 4 ? PALETTE.EMBER_DARK : PALETTE.EMBER);
    }
    pen(6, 6, 6, 6, PALETTE.EMBER_BRIGHT);
    pen(7, 7, 3, 3, PALETTE.WHITE);
  },
  cast: ({ host, p, empowered }) => {
    const at = ahead(host, p, 62);
    const size = empowered ? 1.4 : 1;
    host.emitVfx('breach_charge', at.x, at.y, p.aimAngle, size);
    host.emitSfx('skillKeg', at);
    strikeArea(host, p, at, { radius: 39 * size, damage: 26 * size, push: 210 });
    landSkill(host, p, at, 39 * size);
  },
};
