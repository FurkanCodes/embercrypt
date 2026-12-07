import { PALETTE } from '../palette';
import type { AuraSkill } from './types';

const FASTER = 0.25;

export const zealAura: AuraSkill = {
  id: 'zeal_aura',
  name: 'Zeal Aura',
  desc: 'You attack 25% faster, and so do friends who stay close. While it is on, Burnout comes 15 Heat sooner.',
  kind: 'aura',
  gems: ['widen', 'overburn'],
  radius: 22,
  color: PALETTE.GOLD,
  tail: '#a8480e',
  head: '#fff0b8',
  icon: (pen) => {
    for (const x of [2, 7, 12]) {
      for (let i = 0; i < 5; i++) {
        pen(x + i * 0.8, 4 + i, 2, 1, x === 12 ? '#fff0b8' : PALETTE.GOLD);
        pen(x + i * 0.8, 13 - i, 2, 1, x === 12 ? PALETTE.GOLD : PALETTE.GOLD_DARK);
      }
    }
  },
  pulse: (host, covered) => {
    for (const { hero, boost } of covered) hero.zeal = { rate: 1 + FASTER * boost.power, until: host.time + 0.7 };
  },
};
