import { tinted } from '../elements';
import { gainWard } from '../engine/keywords';
import { coolOff } from '../laws';
import { PALETTE } from '../palette';
import { hasNode } from '../passives';
import { aimPoint, later, slam } from './parts';
import { ELEMENT_AIDS } from './gems';
import type { CastSkill } from './types';

const PULSES = 8;
const RADIUS = 50;
const COOLS = 9;

export const dawnBanner: CastSkill = {
  id: 'dawn_banner',
  name: 'Dawn Banner',
  desc: 'Plants a banner of light for 8 seconds. It strikes enemies every second and cools the Heat of heroes near it. Overdrive: wider.',
  kind: 'attack',
  gems: ['widen', 'frost', 'storm', 'reserve', 'soulfeed', 'overburn', 'ember', ...ELEMENT_AIDS, 'prism', 'reflex'],
  hero: 'lance',
  cooldown: 14,
  heat: 10,
  icon: (pen) => {
    pen(4, 1, 2, 16, PALETTE.GOLD_DARK);
    pen(4, 1, 1, 16, PALETTE.GOLD);
    [10, 10, 10, 10, 10, 10, 10, 8, 6].forEach((w, i) => pen(6, 2 + i, w, 1, i < 1 ? PALETTE.GOLD : PALETTE.CYAN_DARK));
    pen(10, 4, 2, 5, PALETTE.WHITE);
    pen(9, 5, 4, 2, PALETTE.WHITE);
    pen(2, 16, 6, 1, PALETTE.BONE_SHADE);
  },
  cast: (c) => {
    const { host, p } = c;
    const at = aimPoint(host, p, 90, 20);
    host.emitVfx(tinted('dawn_banner_stand', c.boost.tint), at.x, at.y);
    host.emitSfx('skillParry', at);
    for (let i = 0; i < PULSES; i++) {
      later(c, i, () => {
        slam(c, at, { vfx: 'dawn_banner', radius: RADIUS, damage: 8, push: 25, joins: i === 0 });
        const reach = RADIUS * c.boost.size * (c.empowered ? 1.4 : 1);
        for (const hero of host.players) {
          if (hero.downed || Math.hypot(hero.x - at.x, hero.y - at.y) > reach) continue;
          if (hero.burnoutTimer <= 0) coolOff(hero, COOLS, 'help');
          if (hasNode(p, 'dawn.7')) gainWard(hero, 6, host);
        }
      });
    }
  },
};
