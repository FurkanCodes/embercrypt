import { castCinderTide, TIDE_EVERY } from '../engine/cinderTide';
import { castEmberOrbs } from '../engine/emberOrbs';
import { PALETTE } from '../palette';
import { allocId } from '../rooms';
import { aimPoint } from './parts';
import { AIMED_GEMS } from './gems';
import type { CastSkill } from './types';

export const pyrePillar: CastSkill = {
  id: 'pyre_pillar',
  name: 'Pyre Pillar',
  desc: 'A flame spire and five seeking orbs. Every third cast is Cinder Tide, a wave of fire. Overdrive: stronger.',
  kind: 'attack',
  element: 'fire',
  gems: AIMED_GEMS,
  hero: 'wand',
  cooldown: 5,
  heat: 14,
  pips: (p) => [p.tideCharge, TIDE_EVERY - 1],
  icon: (pen) =>
    [1, 2, 2, 3, 4, 4, 5, 4, 5, 6, 5, 6, 6, 7, 7, 6].forEach((v, i) => {
      const o = Math.round(Math.sin(i * 0.9));
      pen(9 - v + o, 1 + i, v * 2, 1, PALETTE.EMBER_DARK);
      if (v > 1) pen(10 - v + o, 1 + i, v * 2 - 2, 1, PALETTE.EMBER);
      if (v > 3) pen(12 - v + o, 1 + i, v * 2 - 6, 1, '#ffe9a0');
    }),
  cast: ({ host, p, empowered, boost, extra }) => {
    // Further casts do what the first one did, without counting.
    if (!extra) boost.tide = p.tideCharge >= TIDE_EVERY - 1;
    if (boost.tide) {
      if (!extra) p.tideCharge = 0;
      castCinderTide(host, p, empowered, boost);
      return;
    }
    if (!extra) p.tideCharge += 1;
    const { x, y } = aimPoint(host, p, 195, 28);
    host.pyrePillars.push({
      id: allocId(),
      ownerId: p.id,
      x: Math.round(x),
      y: Math.round(y),
      radius: (empowered ? 44 : 32) * boost.size,
      fuse: 0.34,
      maxFuse: 0.34,
      erupted: false,
      life: 5.0,
      maxLife: 5.0,
      empowered,
      boost,
    });
    if (!extra) castEmberOrbs(host, p, x, y, empowered, boost);
    host.emitSfx('skillPyre', p);
    host.spawnBurst(x, y, 8, PALETTE.EMBER, 65);
  },
};
