import { PALETTE } from '../palette';
import type { CastSkill } from './types';

const HITS = 2;
const LASTS_SEC = 10;

/** `damagePlayer` takes the hits off and sets off the bursts. */
export const ashSkin: CastSkill = {
  id: 'ash_skin',
  name: 'Ash Skin',
  desc: 'A crust of ash takes the next two hits for you, for up to 10 seconds. Each one bursts over the enemies around you. Overdrive: three hits.',
  kind: 'buff',
  gems: ['widen', 'vacuum', 'scorch', 'frost', 'storm', 'overburn'],
  cooldown: 18,
  heat: 8,
  pips: (p) => [p.ashSkin, Math.max(HITS, p.ashSkin)],
  icon: (pen) => {
    [8, 12, 14, 14, 14, 14, 12, 12, 10, 8, 6, 4].forEach((w, i) => {
      pen(9 - w / 2, 3 + i, w, 1, '#41475e');
      pen(10 - w / 2, 3 + i, w / 2, 1, '#7e88a6');
    });
    for (const [x, y] of [[8, 4], [9, 6], [8, 7], [7, 9], [8, 10], [11, 7], [12, 8], [9, 12]]) pen(x, y, 1, 2, PALETTE.EMBER);
  },
  cast: ({ host, p, empowered, boost }) => {
    p.ashSkin = HITS + (empowered ? 1 : 0);
    p.ashSkinUntil = host.time + LASTS_SEC;
    p.ashSkinBoost = boost;
    host.emitVfx('ash_skin', p.x, p.y, 0);
    host.emitSfx('torchSnuff', p);
  },
};
