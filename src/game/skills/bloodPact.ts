import { isEmpowered } from '../laws';
import { PALETTE } from '../palette';
import { BLAST_GEMS } from './gems';
import { slam } from './parts';
import type { CastSkill } from './types';

const PRICE = 10;

export const bloodPact: CastSkill = {
  id: 'blood_pact',
  name: 'Blood Pact',
  desc: 'Pay 10 health: your other skills are ready at once, and blood bursts over the enemies around you. Overdrive: no health.',
  kind: 'buff',
  gems: BLAST_GEMS.filter((gem) => gem !== 'reserve'),
  cooldown: 24,
  heat: 6,
  blocked: (p) => (p.hp <= PRICE && !isEmpowered(p, 'buff') ? 'TOO LITTLE HEALTH' : undefined),
  icon: (pen) => {
    [2, 2, 4, 6, 8, 10, 12, 12, 12, 10, 6].forEach((w, i) => {
      pen(9 - w / 2, 2 + i, w, 1, PALETTE.CRIMSON_DARK);
      if (w > 2) pen(10 - w / 2, 2 + i, w - 3, 1, PALETTE.CRIMSON);
    });
    pen(6, 8, 2, 3, '#ffc0c4');
    pen(3, 15, 12, 1, PALETTE.GOLD);
    pen(5, 16, 8, 1, PALETTE.GOLD_DARK);
  },
  cast: (c) => {
    const { host, p, boost, extra } = c;
    if (!extra) {
      if (!c.empowered && host.room.roomType !== 'hub') {
        p.hp -= PRICE;
        host.spawnFloatingText(p.x, p.y - 12, `-${PRICE}`, PALETTE.CRIMSON);
      }
      p.cooldowns = p.cooldowns.map((sec, slot) => (slot === boost.slot ? sec : 0));
    }
    host.emitSfx('overdriveEnter', p);
    slam(c, p, { vfx: 'blood_pact', radius: 50, damage: 16, push: 150, joins: false });
  },
};
