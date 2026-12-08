import { tinted } from '../elements';
import { PALETTE } from '../palette';
import { throwShot } from './parts';
import { AIMED_GEMS } from './gems';
import type { CastSkill } from './types';

export const fireball: CastSkill = {
  id: 'fireball',
  name: 'Fireball',
  desc: 'A slow ball of fire that blows up where you aim, or on the first enemy it meets. Overdrive: bigger blast.',
  kind: 'attack',
  element: 'fire',
  gems: AIMED_GEMS,
  hero: 'wand',
  cooldown: 4,
  heat: 20,
  icon: (pen) => {
    for (let i = 0; i < 10; i++) {
      pen(12 - i * 0.6, 1 + i * 0.7, 3, 2, PALETTE.EMBER_DARK);
      pen(16 - i, 1 + i, 2, 1, PALETTE.EMBER_DARK);
      pen(15 - i * 0.7, 4 + i * 0.6, 2, 2, PALETTE.EMBER);
    }
    for (let a = -5; a <= 5; a++) {
      for (let b = -5; b <= 5; b++) {
        const d = Math.hypot(a, b);
        if (d < 5.3) pen(7 + a, 11 + b, 1, 1, d > 4 ? PALETTE.EMBER_DARK : Math.hypot(a + 1, b + 1) < 2.2 ? '#ffe9a0' : PALETTE.EMBER);
      }
    }
  },
  cast: (c) => {
    const { host, p, empowered } = c;
    const blast = empowered ? 76 : 56;
    const { tint } = c.boost;
    const style = tint === 'ice' ? (empowered ? 'orb_ice_hot' : 'orb_ice') : tint === 'lightning' ? (empowered ? 'orb_storm_hot' : 'orb_storm') : empowered ? 'orb_blue' : 'orb';
    throwShot(c, {
      speed: 165,
      reach: 230,
      damage: empowered ? 46 : 32,
      traits: { style, radius: empowered ? 9 : 7, reach: 3, endBlast: blast, blastVfx: tinted('fireball_blast', tint, empowered), lands: true },
    });
    host.emitSfx('skillPyre', p);
  },
};
