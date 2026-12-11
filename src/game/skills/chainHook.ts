import { tinted } from '../elements';
import { findHitObstacle } from '../engine/collision';
import { damageEnemy } from '../engine/combat';
import { landGems, SLIDE } from '../engine/gemEffects';
import { pulled } from '../engine/keywords';
import { PALETTE } from '../palette';
import { ELEMENT_AIDS } from './gems';
import type { Enemy } from '../types';
import { ahead } from './parts';
import type { CastSkill } from './types';

const LENGTH = 130;
const WIDTH = 17;
const DAMAGE = 18;
/** How far in front of the hero the catch ends up. */
const HOLD = 28;

export const chainHook: CastSkill = {
  id: 'chain_hook',
  name: 'Chain Hook',
  desc: 'Throws a chain that drags every enemy in its path to your feet and slows them. Overdrive: longer and wider.',
  kind: 'attack',
  gems: ['split', 'echo', 'widen', 'scorch', 'frost', 'storm', 'reserve', 'soulfeed', 'overburn', 'ember', ...ELEMENT_AIDS, 'prism', 'reflex'],
  hero: 'scattergun',
  cooldown: 5.5,
  heat: 10,
  icon: (pen) => {
    for (let i = 0; i < 4; i++) {
      pen(1 + i * 2.5, 13 - i * 2.5, 4, 4, PALETTE.IRON);
      pen(2 + i * 2.5, 14 - i * 2.5, 2, 2, '#171422');
    }
    pen(11, 3, 3, 4, PALETTE.BONE_SHADE);
    pen(13, 1, 3, 3, PALETTE.BONE_SHADE);
    pen(15, 3, 2, 5, PALETTE.WHITE);
    pen(12, 8, 4, 2, PALETTE.BONE_SHADE);
  },
  cast: ({ host, p, empowered, boost }) => {
    const size = (empowered ? 1.3 : 1) * boost.size;
    const cos = Math.cos(p.aimAngle);
    const sin = Math.sin(p.aimAngle);
    // Walls stop the chain.
    let reach = 0;
    while (reach < LENGTH * size && !findHitObstacle(host.room, p.x + cos * reach, p.y + sin * reach, 2)) reach += 5;
    const hold = ahead(host, p, HOLD);
    const hit: Enemy[] = [];
    for (const e of [...host.enemies]) {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const along = dx * cos + dy * sin;
      if (e.hp <= 0 || e.state === 'spawning' || along < 0 || along > reach + e.radius) continue;
      if (Math.abs(dy * cos - dx * sin) > WIDTH * size + e.radius) continue;
      hit.push(e);
      e.slowTimer = Math.max(e.slowTimer, 1.2);
      e.slowFactor = 0.5;
      damageEnemy(host, e, DAMAGE * (empowered ? 1.3 : 1) * boost.power * p.stats.cursedDamageMult, 0, 0, false, p, false, boost);
      pulled(host, p, e, boost);
      if (e.kind === 'boss') continue;
      const pull = SLIDE * (e.kind === 'brute' ? 0.5 : 1);
      e.vx = (hold.x - e.x) * pull;
      e.vy = (hold.y - e.y) * pull;
    }
    host.emitVfx(tinted('chain_hook', boost.tint), p.x, p.y, p.aimAngle, Math.max(0.3, reach / LENGTH));
    host.emitSfx('skillParry', p);
    landGems(host, p, boost, hold, 34 * boost.size, hit);
  },
};
