import { FORMS } from '../balance';
import { tinted } from '../elements';
import { orbStyle } from '../orbShots';
import { PALETTE } from '../palette';
import { aimPoint, EMPOWERED, later, slam, throwShot } from './parts';
import { AIMED_GEMS } from './gems';
import type { CastSkill, IconPen, SkillCast, SkillForm } from './types';

const HOT = '#ffe9a0';

/** A small ball of fire, five pixels across. */
function ember(pen: IconPen, x: number, y: number): void {
  pen(x - 1, y - 2, 3, 5, PALETTE.EMBER);
  pen(x - 2, y - 1, 5, 3, PALETTE.EMBER);
  pen(x - 1, y - 1, 2, 2, HOT);
}

const forms: SkillForm[] = [
  {
    id: 'serpent',
    name: 'Serpent',
    desc: 'A snake of fire that weaves through enemies, burning each, and blows up at the end.',
    missions: FORMS.missions[0],
    icon: (pen) => {
      for (let x = 1; x < 13; x++) {
        const y = Math.round(9 + Math.sin(x * 0.75) * 5);
        pen(x, y, 2, 2, x < 6 ? PALETTE.EMBER_DARK : PALETTE.EMBER);
        pen(x, y + 2, 2, 1, PALETTE.EMBER_DARK);
      }
      ember(pen, 14, 11);
    },
  },
  {
    id: 'meteor',
    name: 'Meteor',
    desc: 'Falls from the sky where you aim after a moment, with a much bigger blast.',
    missions: FORMS.missions[1],
    icon: (pen) => {
      for (let i = 0; i < 8; i++) {
        pen(1 + i, 1 + i, 3, 2, PALETTE.EMBER_DARK);
        pen(4 + i, i, 1, 2, PALETTE.EMBER_DARK);
      }
      ember(pen, 10, 10);
      pen(3, 15, 13, 1, PALETTE.EMBER);
      pen(1, 16, 17, 1, PALETTE.EMBER_DARK);
    },
  },
  {
    id: 'phoenix',
    name: 'Phoenix',
    desc: 'Flies out through enemies, flares, and flies back to you, burning them again.',
    missions: FORMS.missions[2],
    icon: (pen) => {
      for (let i = 0; i < 7; i++) {
        for (const x of [8 - i, 9 + i]) pen(x, 8 - Math.round(Math.sin(i * 0.5) * 5), 1, 3, i > 4 ? PALETTE.EMBER_DARK : PALETTE.EMBER);
      }
      ember(pen, 9, 9);
      pen(8, 12, 3, 3, PALETTE.EMBER_DARK);
      pen(9, 15, 1, 2, PALETTE.EMBER_DARK);
    },
  },
];

/** With no form: a slow ball that blows up where aimed. */
function ball(c: SkillCast): void {
  const { empowered } = c;
  const { tint } = c.boost;
  throwShot(c, {
    speed: 165,
    reach: 230,
    damage: empowered ? 46 : 32,
    traits: { style: orbStyle(tint, empowered), radius: FORMS.shotRadius[empowered ? 1 : 0], reach: 3, endBlast: empowered ? 76 : 56, blastVfx: tinted('fireball_blast', tint, empowered), lands: true },
  });
}

function serpent(c: SkillCast): void {
  const { empowered } = c;
  const { tint } = c.boost;
  const { speed, reach, damage, blast, weave } = FORMS.serpent;
  const level = empowered ? 1 : 0;
  const shot = throwShot(c, {
    speed,
    reach,
    damage: damage[level],
    traits: { style: orbStyle(tint, empowered, 'serpent'), radius: FORMS.shotRadius[level], reach: 5, weave, endBlast: blast[level], blastVfx: tinted('fireball_blast_serpent', tint, empowered), lands: true },
  });
  shot.pierceLeft = Infinity;
  // Swinging from side to side, it gets forward more slowly: this share of its speed, over a whole swing.
  const steep = (weave.width * weave.rate) / speed;
  let forward = 0;
  for (let i = 0; i < 16; i++) forward += 1 / Math.hypot(1, steep * Math.cos((i / 16) * Math.PI * 2)) / 16;
  shot.life /= forward;
}

function meteor(c: SkillCast): void {
  const { host, p, empowered, boost } = c;
  const { sec, reach, damage, radius, push, shake } = FORMS.meteor;
  const at = aimPoint(host, p, reach);
  // The mark on the ground shows how far the blast will reach.
  host.emitVfx(tinted('fireball_meteor_mark', boost.tint, empowered), at.x, at.y, 0, (empowered ? EMPOWERED : 1) * boost.size);
  // It comes in from over the hero's side.
  host.emitVfx(tinted('fireball_meteor', boost.tint, empowered), at.x, at.y, Math.atan2(at.y - p.y, at.x - p.x), boost.size);
  later(c, sec, () => {
    host.emitSfx('barrelExplode', at);
    host.addShake(shake.sec, shake.strength, at);
    slam(c, at, { vfx: 'fireball_blast_meteor', radius, damage, push });
  });
}

function phoenix(c: SkillCast): void {
  const { empowered } = c;
  const { tint } = c.boost;
  const { speed, reach, least, damage, blast, wings } = FORMS.phoenix;
  const level = empowered ? 1 : 0;
  const shot = throwShot(c, {
    speed,
    reach,
    damage: damage[level],
    traits: { style: orbStyle(tint, empowered, 'phoenix'), radius: FORMS.shotRadius[level], reach: wings, returns: true, endBlast: blast[level], blastVfx: tinted('fireball_blast_phoenix', tint, empowered), lands: true },
  });
  shot.pierceLeft = Infinity;
  shot.life = Math.max(shot.life, least / speed);
}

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
  forms,
  cast: (c) => {
    const { host, p, boost } = c;
    if (boost.form === 'serpent') serpent(c);
    else if (boost.form === 'meteor') meteor(c);
    else if (boost.form === 'phoenix') phoenix(c);
    else ball(c);
    host.emitSfx('skillPyre', p);
  },
};
