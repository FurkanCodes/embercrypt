import { PALETTE } from '../palette';
import { allocId } from '../rooms';
import { AIMED_GEMS } from './gems';
import type { CastSkill } from './types';

export const blastKeg: CastSkill = {
  id: 'blast_keg',
  name: 'Blast Keg',
  desc: 'A rolling keg that blows up and sets off barrels. Overdrive: two more blasts.',
  kind: 'attack',
  element: 'fire',
  gems: AIMED_GEMS,
  hero: 'scattergun',
  cooldown: 5.5,
  heat: 16,
  icon: (pen) => {
    pen(4, 5, 10, 12, PALETTE.WOOD_DARK);
    pen(5, 5, 7, 12, PALETTE.WOOD);
    pen(6, 6, 2, 10, '#b5774c');
    for (const y of [7, 13]) pen(3, y, 12, 2, PALETTE.IRON);
    pen(9, 2, 1, 3, PALETTE.BONE_SHADE);
    pen(10, 0, 3, 3, PALETTE.EMBER_BRIGHT);
    pen(11, 1, 1, 1, PALETTE.WHITE);
  },
  cast: ({ host, p, empowered, boost }) => {
    const speed = empowered ? 215 : 188;
    const cos = Math.cos(p.aimAngle);
    const sin = Math.sin(p.aimAngle);
    const x = p.x + cos * 11;
    const y = p.y + sin * 11;
    host.rollingKegs.push({ id: allocId(), ownerId: p.id, x, y, vx: cos * speed, vy: sin * speed, radius: 7, life: 1.15, empowered, boost });
    host.emitSfx('skillKeg', p);
    host.spawnBurst(x, y, 6, PALETTE.EMBER_BRIGHT, 55);
  },
};
