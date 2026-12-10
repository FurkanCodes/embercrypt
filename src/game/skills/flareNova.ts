import { triggerFlareNova } from '../engine/combat';
import { PALETTE } from '../palette';
import { ELEMENT_AIDS } from './gems';
import type { CastSkill } from './types';

export const flareNova: CastSkill = {
  id: 'flare_nova',
  name: 'Heat Release',
  desc: 'Lets out all your Heat in a blast that also clears enemy shots and helps up fallen friends. More Heat, bigger blast.',
  kind: 'vent',
  element: 'fire',
  gems: ['widen', 'vacuum', 'scorch', 'frost', 'storm', 'overburn', ...ELEMENT_AIDS, 'prism'],
  cooldown: 0,
  heat: 0,
  minHeat: 25,
  icon: (pen) => {
    for (let a = 0; a < 48; a++) {
      const q = (a / 48) * Math.PI * 2;
      pen(9 + Math.cos(q) * 6.5, 9 + Math.sin(q) * 6.5, 1, 1, PALETTE.EMBER);
      if (a % 6 === 0) for (let k = 4; k < 9; k++) pen(9 + Math.cos(q) * k, 9 + Math.sin(q) * k, 1, 1, k > 6 ? PALETTE.EMBER_DARK : PALETTE.EMBER_BRIGHT);
    }
    pen(7, 7, 4, 4, '#ffe9a0');
  },
  cast: ({ host, p, boost }) => triggerFlareNova(host, p, boost),
};
