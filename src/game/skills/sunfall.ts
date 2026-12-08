import { tinted } from '../elements';
import { PALETTE } from '../palette';
import { AIMED_GEMS } from './gems';
import { aimPoint, later, slam } from './parts';
import type { CastSkill } from './types';

const FALL_SEC = 0.85;

export const sunfall: CastSkill = {
  id: 'sunfall',
  name: 'Sunfall',
  desc: 'Calls down a small sun. It takes a moment to fall and flattens whatever is under it. Overdrive: a bigger sun.',
  kind: 'attack',
  element: 'fire',
  gems: AIMED_GEMS,
  hero: 'lance',
  cooldown: 10,
  heat: 22,
  icon: (pen) => {
    for (let a = -5; a <= 5; a++) {
      for (let b = -5; b <= 5; b++) {
        const d = Math.hypot(a, b);
        if (d < 5.3) pen(9 + a, 6 + b, 1, 1, d > 4 ? PALETTE.GOLD_DARK : d > 2.5 ? PALETTE.GOLD : PALETTE.WHITE);
      }
    }
    for (const x of [4, 8, 9, 13]) pen(x, 12, 1, x === 8 || x === 9 ? 4 : 2, PALETTE.GOLD);
    pen(1, 16, 16, 1, PALETTE.EMBER);
    pen(4, 17, 10, 1, PALETTE.EMBER_DARK);
  },
  cast: (c) => {
    const { host, p } = c;
    const at = aimPoint(host, p, 170, 24);
    host.emitVfx(tinted('sunfall_mark', c.boost.tint, c.empowered), at.x, at.y, 0, (c.empowered ? 1.4 : 1) * c.boost.size);
    host.emitSfx('tideGather', at);
    later(c, FALL_SEC, () => {
      host.emitSfx('tideSlam', at);
      host.addShake(0.28, 4, at);
      slam(c, at, { vfx: 'sunfall', radius: 56, damage: 50, push: 220 });
    });
  },
};
