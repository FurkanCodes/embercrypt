import { landSkill } from '../engine/combos';
import { PALETTE } from '../palette';
import { aimPoint, strikeArea } from './parts';
import type { CastSkill } from './types';

const REACH = 160;

export const cinderWell: CastSkill = {
  id: 'cinder_well',
  name: 'Cinder Well',
  desc: 'Pulls enemies together where you aim. Overdrive: pulls from further away.',
  kind: 'attack',
  hero: 'wand',
  cooldown: 7,
  heat: 14,
  icon: (pen) => {
    for (let a = 0; a < 60; a++) {
      const r = 1 + a * 0.125;
      pen(9 + Math.cos(a * 0.3) * r, 9 + Math.sin(a * 0.3) * r, 2, 2, a > 40 ? PALETTE.EMBER_DARK : a > 18 ? PALETTE.EMBER : '#ffe9a0');
    }
  },
  cast: ({ host, p, empowered }) => {
    const at = aimPoint(host, p, REACH);
    const size = empowered ? 1.4 : 1;
    const dist = Math.hypot(at.x - p.x, at.y - p.y);
    if (dist >= 12) host.emitVfx('cinder_well_stream', p.x, p.y, Math.atan2(at.y - p.y, at.x - p.x), dist / REACH);
    host.emitVfx('cinder_well', at.x, at.y, p.aimAngle, size);
    host.emitSfx('skillPyre', at);
    strikeArea(host, p, at, { radius: 42 * size, damage: 17 * size, push: -155 * size });
    landSkill(host, p, at, 42 * size);
  },
};
