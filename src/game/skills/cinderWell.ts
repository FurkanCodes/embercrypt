import { FORMS } from '../balance';
import { tinted } from '../elements';
import { orbStyle } from '../orbShots';
import { PALETTE } from '../palette';
import { aimPoint, drawIn, EMPOWERED, later, slam, throwShot } from './parts';
import { AIMED_GEMS } from './gems';
import type { CastSkill, IconPen, SkillCast, SkillForm } from './types';

const REACH = 160;
const HOT = '#ffe9a0';

/** A little whirl of fire, `size` pixels from its middle to its edge. */
function eddy(pen: IconPen, x: number, y: number, size: number): void {
  for (let arm = 0; arm < 3; arm++) {
    for (let k = 0; k <= size * 2; k++) {
      const out = 1 + (k / (size * 2)) * (size - 1);
      const turn = (arm / 3) * Math.PI * 2 + out * 0.55;
      pen(Math.round(x + Math.cos(turn) * out), Math.round(y + Math.sin(turn) * out), 2, 2, k > size ? PALETTE.EMBER_DARK : PALETTE.EMBER);
    }
  }
  pen(x, y, 2, 2, HOT);
}

const forms: SkillForm[] = [
  {
    id: 'collapse',
    name: 'Collapse',
    desc: 'The well stays open, dragging enemies in, then bursts.',
    missions: FORMS.missions[0],
    icon: (pen) => {
      eddy(pen, 8, 8, 5);
      for (const [x, y] of [[1, 1], [15, 1], [1, 15], [15, 15]]) pen(x, y, 2, 2, HOT);
      for (const [x, y] of [[3, 3], [13, 3], [3, 13], [13, 13]]) pen(x, y, 2, 2, PALETTE.EMBER);
    },
  },
  {
    id: 'wandering_well',
    name: 'Wandering Well',
    desc: 'The well drifts the way you aim, dragging enemies along, and bursts at the end.',
    missions: FORMS.missions[1],
    icon: (pen) => {
      eddy(pen, 11, 8, 5);
      for (const [x, y, w] of [[0, 4, 4], [1, 8, 3], [0, 12, 5]]) pen(x, y, w, 1, PALETTE.EMBER_DARK);
    },
  },
  {
    id: 'twin_wells',
    name: 'Twin Wells',
    desc: 'Two wells open to either side, rush together and clash.',
    missions: FORMS.missions[2],
    icon: (pen) => {
      eddy(pen, 4, 4, 3);
      eddy(pen, 13, 13, 3);
      pen(8, 8, 2, 2, HOT);
    },
  },
];

/** The ribbon of fire from the hero to where a well opens. */
function reachOut({ host, p, boost }: SkillCast, at: { x: number; y: number }): void {
  const dist = Math.hypot(at.x - p.x, at.y - p.y);
  if (dist >= 12) host.emitVfx(tinted('cinder_well_stream', boost.tint), p.x, p.y, Math.atan2(at.y - p.y, at.x - p.x), dist / REACH);
  host.emitSfx('skillPyre', at);
}

/** The blast every form ends in. */
function burst(c: SkillCast, at: { x: number; y: number }, radius: number, damage: number, push: number): void {
  c.host.emitSfx('barrelExplode', at);
  c.host.addShake(0.14, 2.2, at);
  slam(c, at, { vfx: 'cinder_well_burst', radius, damage, push });
}

function collapse(c: SkillCast): void {
  const { host, p, empowered, boost } = c;
  const { sec, radius, tick, damage, push } = FORMS.collapse;
  const at = aimPoint(host, p, REACH);
  const grow = empowered ? EMPOWERED : 1;
  const size = grow * boost.size;
  reachOut(c, at);
  host.emitVfx(tinted('cinder_well_collapse', boost.tint, empowered), at.x, at.y, 0, size);
  for (let t = 0; t < sec; t += FORMS.wellTickSec) later(c, t, () => drawIn(host, p, at, radius * size, tick * grow * boost.power, boost));
  later(c, sec, () => burst(c, at, radius, damage, push));
}

function wander(c: SkillCast): void {
  const { host, p, empowered, boost } = c;
  const { speed, reach, radius, damage, tick, blast } = FORMS.wander;
  const level = empowered ? 1 : 0;
  const shot = throwShot(c, {
    speed,
    reach,
    damage: damage[level],
    traits: {
      style: orbStyle(boost.tint, empowered, 'well'),
      // Its size is how the renderer knows how big to paint it.
      radius: FORMS.shotRadius[level] * boost.size,
      drag: { radius: radius[level] * boost.size, damage: tick * boost.power },
      endBlast: blast[level],
      blastVfx: tinted('cinder_well_burst', boost.tint, empowered),
      lands: true,
    },
  });
  shot.pierceLeft = Infinity;
  shot.knockback = 0;
  // However near the aim, it drifts all the way.
  shot.life = reach / speed;
  host.emitSfx('skillPyre', p);
}

function twin(c: SkillCast): void {
  const { host, p, empowered, boost } = c;
  const { sec, apart, radius, tick, damage, blast, push } = FORMS.twin;
  const at = aimPoint(host, p, REACH);
  const grow = empowered ? EMPOWERED : 1;
  const size = grow * boost.size;
  const angle = p.aimAngle;
  reachOut(c, at);
  host.emitVfx(tinted('cinder_well_twin', boost.tint, empowered), at.x, at.y, angle, size);
  for (let t = 0; t < sec; t += FORMS.wellTickSec) {
    later(c, t, () => {
      // Where the painted wells are by now: they hang back, then rush in.
      const gap = apart * size * (1 - (t / sec) ** 3);
      for (const side of [-1, 1]) {
        const well = { x: at.x - Math.sin(angle) * gap * side, y: at.y + Math.cos(angle) * gap * side };
        drawIn(host, p, well, radius * size, tick * grow * boost.power, boost);
      }
    });
  }
  later(c, sec, () => burst(c, at, blast, damage, push));
}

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
  forms,
  cast: (c) => {
    const { form } = c.boost;
    if (form === 'collapse') collapse(c);
    else if (form === 'wandering_well') wander(c);
    else if (form === 'twin_wells') twin(c);
    else {
      const at = aimPoint(c.host, c.p, REACH);
      reachOut(c, at);
      slam(c, at, { vfx: 'cinder_well', radius: 42, damage: 17, push: -155 });
    }
  },
};
