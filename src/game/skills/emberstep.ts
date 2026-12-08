import { moveCircleWithCollisions } from '../engine/collision';
import { tinted } from '../elements';
import { PALETTE } from '../palette';
import { TILE_SIZE } from '../roomSize';
import { slam } from './parts';
import { ELEMENT_AIDS } from './gems';
import type { CastSkill } from './types';

const REACH = 110;
const STEP = 4;

export const emberstep: CastSkill = {
  id: 'emberstep',
  name: 'Emberstep',
  desc: 'Vanish and step out where you aim, with a burst of fire at both ends. Crosses pits, not walls. Overdrive: bigger bursts.',
  kind: 'attack',
  element: 'fire',
  gems: ['widen', 'vacuum', 'scorch', 'frost', 'storm', 'reserve', 'soulfeed', 'overburn', ...ELEMENT_AIDS, 'prism'],
  hero: 'wand',
  cooldown: 6,
  heat: 10,
  icon: (pen) => {
    for (const [x, y, dark, light] of [[1, 8, PALETTE.CRIMSON_DARK, PALETTE.EMBER_DARK], [10, 2, PALETTE.EMBER, '#ffe9a0']] as const) {
      pen(x + 2, y, 3, 3, light);
      pen(x + 1, y + 3, 5, 4, dark);
      pen(x + 2, y + 4, 2, 2, light);
      pen(x + 1, y + 7, 2, 2, dark);
      pen(x + 4, y + 7, 2, 2, dark);
    }
    for (let i = 0; i < 4; i++) pen(7 + i, 13 - i * 1.5, 1, 1, PALETTE.EMBER_BRIGHT);
  },
  cast: (c) => {
    const { host, p } = c;
    const burst = { vfx: 'emberstep', radius: 36, damage: 18, push: 130 };
    slam(c, { x: p.x, y: p.y }, { ...burst, joins: false });
    const dist = Math.min(REACH, Math.hypot(p.input.mouseX - p.x, p.input.mouseY - p.y));
    // A walk in one go, so nothing solid is passed through. It ends on the last firm ground.
    const from = { x: p.x, y: p.y };
    let safe = from;
    for (let gone = STEP; gone <= dist; gone += STEP) {
      moveCircleWithCollisions(host.room, p, Math.cos(p.aimAngle) * STEP, Math.sin(p.aimAngle) * STEP, false, true);
      if (host.room.tiles[Math.floor(p.y / TILE_SIZE)]?.[Math.floor(p.x / TILE_SIZE)] !== 'chasm') safe = { x: p.x, y: p.y };
    }
    Object.assign(p, safe);
    p.invulnTimer = Math.max(p.invulnTimer, 0.35);
    const gone = Math.hypot(safe.x - from.x, safe.y - from.y);
    if (gone > 12) host.emitVfx(tinted('emberstep_trail', c.boost.tint, c.empowered), from.x, from.y, Math.atan2(safe.y - from.y, safe.x - from.x), gone / REACH);
    host.emitSfx('dash', p);
    host.emitSfx('skillPyre', p);
    slam(c, safe, burst);
  },
};
