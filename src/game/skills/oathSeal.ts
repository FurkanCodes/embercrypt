import { PALETTE } from '../palette';
import { slam } from './parts';
import { BLAST_GEMS } from './gems';
import type { CastSkill } from './types';

export const oathSeal: CastSkill = {
  id: 'oath_seal',
  name: 'Oath Seal',
  desc: 'Strikes and slows enemies in a circle around you. Overdrive: wider, and slows for longer.',
  kind: 'attack',
  gems: [...BLAST_GEMS, 'ember'],
  hero: 'lance',
  cooldown: 8,
  heat: 14,
  icon: (pen) => {
    for (let a = 0; a < 60; a++) {
      const q = (a / 60) * Math.PI * 2;
      pen(8.5 + Math.cos(q) * 8, 8.5 + Math.sin(q) * 8, 1, 1, PALETTE.CYAN);
      if (a % 15 === 0) pen(7.5 + Math.cos(q) * 7, 7.5 + Math.sin(q) * 7, 3, 3, PALETTE.GOLD);
    }
    pen(8, 4, 2, 10, PALETTE.CYAN);
    pen(5, 7, 8, 2, PALETTE.CYAN);
    pen(8, 7, 2, 2, PALETTE.WHITE);
  },
  cast: (c) => {
    c.host.emitSfx('skillParry', c.p);
    slam(c, c.p, { vfx: 'oath_seal', radius: 48, damage: 20, push: 30, slow: 1.6 });
  },
};
