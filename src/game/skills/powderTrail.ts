import { tinted } from '../elements';
import { findHitObstacle } from '../engine/collision';
import { PALETTE } from '../palette';
import { ahead, later, slam } from './parts';
import { ELEMENT_AIDS } from './gems';
import type { CastSkill } from './types';

const POPS = 4;
const SPACING = 33;

export const powderTrail: CastSkill = {
  id: 'powder_trail',
  name: 'Powder Trail',
  desc: 'Lights a line of powder ahead of you that blows up piece by piece. Overdrive: bigger blasts.',
  kind: 'attack',
  element: 'fire',
  gems: ['split', 'echo', 'widen', 'scorch', 'frost', 'reserve', 'soulfeed', 'overburn', ...ELEMENT_AIDS, 'prism', 'reflex'],
  hero: 'scattergun',
  cooldown: 6,
  heat: 16,
  icon: (pen) => {
    for (let i = 0; i < 14; i++) pen(1 + i, 15 - i * 0.6, 2, 2, i % 3 ? PALETTE.IRON : PALETTE.WOOD_DARK);
    for (const [x, y, r] of [[4, 11, 2], [9, 8, 3], [14, 5, 4]]) {
      pen(x - r, y - r, r * 2, r * 2, PALETTE.EMBER_DARK);
      pen(x - r + 1, y - r + 1, r * 2 - 2, r * 2 - 2, PALETTE.EMBER);
      pen(x - 1, y - 1, 2, 2, '#ffe9a0');
    }
  },
  cast: (c) => {
    const { host, p } = c;
    const spots = Array.from({ length: POPS }, (_, i) => ahead(host, p, 30 + i * SPACING, 20));
    const wall = spots.findIndex(({ x, y }) => findHitObstacle(host.room, x, y, 2));
    // Right up against a wall, it goes off at the hero's feet.
    const open = wall < 0 ? spots : wall === 0 ? [{ x: p.x, y: p.y }] : spots.slice(0, wall);
    host.emitVfx(tinted('powder_fuse', c.boost.tint), p.x, p.y, p.aimAngle, (30 + open.length * SPACING) / 160);
    host.emitSfx('skillKeg', p);
    open.forEach((at, i) =>
      later(c, 0.2 + i * 0.1, () => {
        host.emitSfx('barrelExplode', at);
        slam(c, at, { vfx: 'powder_pop', radius: 28, damage: 17, push: 120, joins: i === open.length - 1 });
      })
    );
  },
};
