import { damageEnemy } from '../engine/combat';
import { PALETTE } from '../palette';
import type { AuraSkill } from './types';

const RADIUS = 46;
const DAMAGE = 4;

export const cinderAura: AuraSkill = {
  id: 'cinder_aura',
  name: 'Cinder Aura',
  desc: 'Burns enemies near you, and near friends who stay close. While it is on, Burnout comes 15 Heat sooner.',
  kind: 'aura',
  gems: ['widen', 'frost', 'overburn'],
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
  pulse: (host, covered) => {
    for (const enemy of [...host.enemies]) {
      // Sleepers are left alone, so walking past a pack doesn't wake it.
      if (enemy.hp <= 0 || enemy.state === 'spawning' || enemy.asleep) continue;
      const near = covered.find(({ hero, boost }) => Math.hypot(enemy.x - hero.x, enemy.y - hero.y) <= RADIUS * boost.size + enemy.radius);
      if (!near) continue;
      const { wearer, boost } = near;
      if (boost.gems.includes('frost')) enemy.slowTimer = Math.max(enemy.slowTimer, 0.7);
      damageEnemy(host, enemy, DAMAGE * boost.power * wearer.stats.cursedDamageMult, 0, 0, false, wearer, true);
    }
  },
};
