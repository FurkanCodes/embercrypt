import { gainWard } from '../engine/keywords';
import { PALETTE } from '../palette';
import { hasNode } from '../passives';
import { ahead } from './parts';
import { ELEMENT_AIDS } from './gems';
import type { CastSkill } from './types';

export const aegisParry: CastSkill = {
  id: 'aegis_parry',
  name: 'Aegis Parry',
  desc: 'A moment of shield that throws enemy shots back as crits. Overdrive: each comes back as three.',
  kind: 'attack',
  gems: ['widen', 'frost', 'storm', 'reserve', 'overburn', 'ember', ...ELEMENT_AIDS, 'prism', 'reflex'],
  hero: 'lance',
  cooldown: 4.5,
  heat: 6,
  icon: (pen) =>
    [12, 12, 12, 12, 12, 12, 12, 10, 10, 8, 8, 6, 4, 2].forEach((w, i) => {
      pen(9 - w / 2, 2 + i, w, 1, PALETTE.CYAN_DARK);
      if (w > 2) pen(10 - w / 2, 2 + i, w - 2, 1, i === 0 ? PALETTE.CYAN_DARK : i < 7 && i > 4 ? PALETTE.GOLD : PALETTE.CYAN);
      if (w > 4) pen(8, 2 + i, 2, 1, PALETTE.GOLD);
    }),
  cast: ({ host, p, empowered, boost }) => {
    p.aegisTimer = empowered ? 0.62 : 0.46;
    p.aegisStartedAt = host.time;
    p.aegisAngle = p.aimAngle;
    p.aegisEmpowered = empowered;
    p.aegisBoost = boost;
    p.aegisReflectCount = 0;
    // Do not set invulnTimer upfront: damagePlayer blocks & counters hits while aegisTimer > 0.
    if (hasNode(p, 'oath.2')) gainWard(p, 14, host);
    host.emitSfx('skillParry', p);
    const { x, y } = ahead(host, p, 10);
    host.spawnBurst(x, y, 10, empowered ? PALETTE.EMBER_BRIGHT : PALETTE.CYAN, 70);
  },
};
