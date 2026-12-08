import { PALETTE } from '../palette';
import { pulseNear } from './parts';
import { ELEMENT_AIDS } from './gems';
import type { AuraSkill } from './types';

const RADIUS = 50;

export const rimeAura: AuraSkill = {
  id: 'rime_aura',
  name: 'Rime Aura',
  desc: 'Slows and chills enemies near you, and near friends who stay close. While it is on, Burnout comes 15 Heat sooner.',
  kind: 'aura',
  element: 'ice',
  gems: ['widen', 'overburn', 'ember', ...ELEMENT_AIDS],
  radius: RADIUS,
  color: '#8fd4ff',
  icon: (pen) => {
    for (let a = 0; a < 6; a++) {
      const q = (a / 6) * Math.PI * 2;
      for (let k = 0; k < 8; k++) pen(8.5 + Math.cos(q) * k, 8.5 + Math.sin(q) * k, 1, 1, k > 5 ? '#5fb4e8' : PALETTE.WHITE);
      for (const turn of [-0.45, 0.45]) pen(8.5 + Math.cos(q + turn) * 6, 8.5 + Math.sin(q + turn) * 6, 1, 1, '#8fd4ff');
    }
  },
  pulse: (host, covered) => pulseNear(host, covered, { radius: RADIUS, damage: 1, slow: 0.7 }),
};
