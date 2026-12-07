import { PALETTE } from '../palette';
import { strikeArea } from './parts';
import type { CastSkill } from './types';

export const warCry: CastSkill = {
  id: 'war_cry',
  name: 'War Cry',
  desc: 'Throws back enemies around you, and your next attack skill is empowered for free. Overdrive: your next two.',
  kind: 'buff',
  cooldown: 12,
  heat: 8,
  icon: (pen) => {
    pen(2, 7, 3, 5, PALETTE.BONE_SHADE);
    for (let i = 0; i < 6; i++) pen(5 + i, 7 - i * 0.7, 1, 5 + i * 1.4, i % 2 ? PALETTE.GOLD_DARK : PALETTE.GOLD);
    for (const [x, h] of [[13, 5], [15, 9]]) {
      pen(x, 9.5 - h / 2, 1, h, PALETTE.EMBER_BRIGHT);
      pen(x - 1, 8.5 - h / 2, 1, 1, PALETTE.EMBER);
      pen(x - 1, 9.5 + h / 2, 1, 1, PALETTE.EMBER);
    }
  },
  cast: ({ host, p, empowered }) => {
    p.warCries = empowered ? 2 : 1;
    host.emitVfx('war_cry', p.x, p.y, 0);
    host.emitSfx('overdriveEnter', p);
    host.addShake(0.16, 2.4, p);
    strikeArea(host, p, p, { radius: 60, damage: 6, push: 260 });
  },
};
