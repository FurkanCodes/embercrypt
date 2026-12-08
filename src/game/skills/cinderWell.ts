import { tinted } from '../elements';
import { PALETTE } from '../palette';
import { aimPoint, slam } from './parts';
import { AIMED_GEMS } from './gems';
import type { CastSkill } from './types';

const REACH = 160;

export const cinderWell: CastSkill = {
  id: 'cinder_well',
  name: 'Cinder Well',
  desc: 'Pulls enemies together where you aim. Overdrive: pulls from further away.',
  kind: 'attack',
  element: 'fire',
  gems: AIMED_GEMS,
  hero: 'wand',
  cooldown: 7,
  heat: 14,
  icon: (pen) => {
    for (let a = 0; a < 60; a++) {
      const r = 1 + a * 0.125;
      pen(9 + Math.cos(a * 0.3) * r, 9 + Math.sin(a * 0.3) * r, 2, 2, a > 40 ? PALETTE.EMBER_DARK : a > 18 ? PALETTE.EMBER : '#ffe9a0');
    }
  },
  cast: (c) => {
    const { host, p } = c;
    const at = aimPoint(host, p, REACH);
    const dist = Math.hypot(at.x - p.x, at.y - p.y);
    if (dist >= 12) host.emitVfx(tinted('cinder_well_stream', c.boost.tint), p.x, p.y, Math.atan2(at.y - p.y, at.x - p.x), dist / REACH);
    host.emitSfx('skillPyre', at);
    slam(c, at, { vfx: 'cinder_well', radius: 42, damage: 17, push: -155 });
  },
};
