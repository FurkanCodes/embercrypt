import { FORMS } from '../balance';
import { tinted } from '../elements';
import { castCinderTide, TIDE_EVERY } from '../engine/cinderTide';
import { castEmberOrbs } from '../engine/emberOrbs';
import { PALETTE } from '../palette';
import { allocId } from '../rooms';
import type { PyrePillar } from '../types';
import { aimPoint } from './parts';
import { AIMED_GEMS } from './gems';
import type { CastSkill, IconPen, SkillCast, SkillForm } from './types';

const HOT = '#ffe9a0';
/** Seconds from the cast until a spire or a ring goes off. */
const FUSE = 0.34;

/** A little flame, `tall` pixels high, standing on row `y`. */
function flame(pen: IconPen, x: number, y: number, tall: number): void {
  for (let i = 0; i < tall; i++) {
    const half = i < tall / 2 ? 1 : 0;
    pen(x - half, y - i, half * 2 + 1, 1, i < tall / 2 ? PALETTE.EMBER_DARK : PALETTE.EMBER);
    if (i < tall / 3) pen(x, y - i, 1, 1, HOT);
  }
}

/** An orb with its tail, flying down and to the right. */
function orb(pen: IconPen, x: number, y: number): void {
  pen(x - 3, y - 3, 2, 2, PALETTE.EMBER_DARK);
  pen(x - 2, y - 2, 2, 2, PALETTE.EMBER);
  pen(x - 1, y - 1, 3, 3, PALETTE.EMBER);
  pen(x, y, 1, 1, HOT);
}

const forms: SkillForm[] = [
  {
    id: 'cinder_tide',
    name: 'Cinder Tide',
    desc: 'Every third cast is a wave of fire that carries enemies off and blows up.',
    missions: 0,
    icon: (pen) => {
      for (let x = 0; x < 18; x++) {
        const top = Math.round(11 - Math.sin((x / 17) * Math.PI * 0.85) * 8);
        pen(x, top, 1, 16 - top, PALETTE.EMBER_DARK);
        pen(x, top + 1, 1, 3, PALETTE.EMBER);
        if (x > 6) pen(x, top, 1, 1, HOT);
      }
      pen(14, 6, 3, 2, HOT);
    },
  },
  {
    id: 'ember_swarm',
    name: 'Ember Swarm',
    desc: 'No spire: ten seeking orbs instead of five.',
    missions: FORMS.missions[0],
    icon: (pen) => [[5, 4], [13, 3], [9, 9], [15, 11], [4, 13], [11, 15]].forEach(([x, y]) => orb(pen, x, y)),
  },
  {
    id: 'pyre_ring',
    name: 'Pyre Ring',
    desc: 'Spires rise in a ring that holds whatever is inside, except bosses. No orbs.',
    missions: FORMS.missions[1],
    icon: (pen) => [[6, 8, 6], [12, 8, 6], [2, 12, 7], [16, 12, 7], [6, 16, 8], [12, 16, 8]].forEach(([x, y, tall]) => flame(pen, x, y, tall)),
  },
];

/** The spot aimed at gets one spire, or a ring of them. */
function raise({ host, p, empowered, boost }: SkillCast, ring: boolean): Pick<PyrePillar, 'x' | 'y'> {
  const aim = aimPoint(host, p, 195, 28);
  const x = Math.round(aim.x);
  const y = Math.round(aim.y);
  const radius = (ring ? (empowered ? FORMS.ring.empoweredRadius : FORMS.ring.radius) : empowered ? 44 : 32) * boost.size;
  const life = ring ? FORMS.ring.sec : 5;
  host.pyrePillars.push({ id: allocId(), ownerId: p.id, x, y, radius, fuse: FUSE, maxFuse: FUSE, erupted: false, life, maxLife: life, empowered, boost, ...(ring && { ring, held: [] }) });
  // The ring's whole show is one effect, drawn for its usual radius.
  if (ring) host.emitVfx(tinted('pyre_ring', boost.tint, empowered), x, y, 0, radius / FORMS.ring.radius);
  return { x, y };
}

export const pyrePillar: CastSkill = {
  id: 'pyre_pillar',
  name: 'Pyre Pillar',
  desc: 'A flame spire and five seeking orbs. Overdrive: stronger.',
  kind: 'attack',
  element: 'fire',
  gems: AIMED_GEMS,
  hero: 'wand',
  cooldown: 5,
  heat: 14,
  forms,
  pips: (p, form) => (form === 'cinder_tide' ? [p.tideCharge, TIDE_EVERY - 1] : undefined),
  icon: (pen) =>
    [1, 2, 2, 3, 4, 4, 5, 4, 5, 6, 5, 6, 6, 7, 7, 6].forEach((v, i) => {
      const o = Math.round(Math.sin(i * 0.9));
      pen(9 - v + o, 1 + i, v * 2, 1, PALETTE.EMBER_DARK);
      if (v > 1) pen(10 - v + o, 1 + i, v * 2 - 2, 1, PALETTE.EMBER);
      if (v > 3) pen(12 - v + o, 1 + i, v * 2 - 6, 1, HOT);
    }),
  cast: (c) => {
    const { host, p, empowered, boost, extra } = c;
    if (boost.form === 'cinder_tide') {
      // Further casts do what the first one did, without counting.
      if (!extra) {
        boost.tide = p.tideCharge >= TIDE_EVERY - 1;
        p.tideCharge = boost.tide ? 0 : p.tideCharge + 1;
      }
      if (boost.tide) {
        castCinderTide(host, p, empowered, boost);
        return;
      }
    }
    let at: Pick<PyrePillar, 'x' | 'y'>;
    if (boost.form === 'ember_swarm') {
      // The orbs are all there is, so further casts throw them too.
      at = aimPoint(host, p, 195, 28);
      castEmberOrbs(host, p, at.x, at.y, empowered, boost, true);
    } else {
      const ring = boost.form === 'pyre_ring';
      at = raise(c, ring);
      if (!extra && !ring) castEmberOrbs(host, p, at.x, at.y, empowered, boost);
    }
    host.emitSfx('skillPyre', p);
    host.spawnBurst(at.x, at.y, 8, PALETTE.EMBER, 65);
  },
};
