import { PALETTE } from '../palette';
import { pulseNear } from './parts';
import { ELEMENT_AIDS } from './gems';
import type { AuraSkill } from './types';

const RADIUS = 46;

export const cinderAura: AuraSkill = {
  id: 'cinder_aura',
  name: 'Cinder Aura',
  desc: 'Burns enemies near you, and near friends who stay close. While it is on, Burnout comes 15 Heat sooner.',
  kind: 'aura',
  element: 'fire',
  gems: ['widen', 'frost', 'overburn', ...ELEMENT_AIDS],
  radius: RADIUS,
  color: PALETTE.EMBER,
  icon: (pen) => {
    for (let a = 0; a < 60; a++) {
      const q = (a / 60) * Math.PI * 2;
      pen(9 + Math.cos(q) * 8, 13 + Math.sin(q) * 3.5, 1, 1, a % 5 ? PALETTE.EMBER : '#ffe9a0');
    }
    pen(7, 3, 4, 4, PALETTE.BONE_SHADE);
    pen(6, 7, 6, 7, PALETTE.CRIMSON_DARK);
    pen(7, 8, 2, 5, PALETTE.CRIMSON);
  },
  pulse: (host, covered) => pulseNear(host, covered, { radius: RADIUS, damage: 4 }),
};
