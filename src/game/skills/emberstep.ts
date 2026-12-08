import { FORMS } from '../balance';
import { moveCircleWithCollisions } from '../engine/collision';
import { damageEnemy } from '../engine/combat';
import type { EngineHost } from '../engine/EngineContext';
import { fuse } from '../engine/passiveEffects';
import { tinted } from '../elements';
import { PALETTE } from '../palette';
import { TILE_SIZE } from '../roomSize';
import type { Player, Vec2 } from '../types';
import { drawIn, EMPOWERED, later, slam } from './parts';
import { ELEMENT_AIDS, Boost } from './gems';
import type { CastSkill, IconPen, SkillCast, SkillForm } from './types';

const REACH = 110;
const STEP = 4;
const HOT = '#ffe9a0';

/** A small hooded figure with its feet on row `y + 8`. */
function figure(pen: IconPen, x: number, y: number, body: string, light: string): void {
  pen(x + 2, y, 3, 3, light);
  pen(x + 1, y + 3, 5, 4, body);
  pen(x + 1, y + 7, 2, 2, body);
  pen(x + 4, y + 7, 2, 2, body);
}

const forms: SkillForm[] = [
  {
    id: 'afterimage',
    name: 'Afterimage',
    desc: 'Leaves a burning copy behind that drags enemies in, then blows up.',
    missions: FORMS.missions[0],
    icon: (pen) => {
      figure(pen, 6, 4, PALETTE.EMBER, HOT);
      for (const [x, y] of [[1, 3], [15, 3], [0, 9], [16, 9], [2, 15], [14, 15]]) pen(x, y, 2, 2, PALETTE.EMBER_DARK);
    },
  },
  {
    id: 'firewalk',
    name: 'Firewalk',
    desc: 'The way you cross stays burning.',
    missions: FORMS.missions[1],
    icon: (pen) => {
      for (let x = 0; x < 17; x += 4) {
        pen(x, 13, 3, 3, PALETTE.EMBER_DARK);
        pen(x + 1, 11 - (x % 8) / 4, 1, 4, PALETTE.EMBER);
      }
      figure(pen, 10, 1, PALETTE.EMBER, HOT);
    },
  },
  {
    id: 'recall',
    name: 'Recall',
    desc: 'Press again within three seconds to step back where you came from, with another burst.',
    missions: FORMS.missions[2],
    icon: (pen) => {
      figure(pen, 1, 8, PALETTE.EMBER_DARK, PALETTE.EMBER);
      figure(pen, 11, 1, PALETTE.EMBER, HOT);
      for (const [x, y] of [[8, 2], [6, 3], [4, 5]]) pen(x, y, 2, 1, HOT);
      pen(3, 6, 3, 1, HOT);
      pen(3, 4, 1, 2, HOT);
    },
  },
];

const BURST = { vfx: 'emberstep', radius: 36, damage: 18, push: 130 };

/** Carries the hero towards `to`, no further than `dist`, and returns where they left from. */
function stepTo(host: EngineHost, p: Player, angle: number, dist: number): Vec2 {
  // A walk in one go, so nothing solid is passed through. It ends on the last firm ground.
  const from = { x: p.x, y: p.y };
  let safe = from;
  for (let gone = STEP; gone <= dist; gone += STEP) {
    moveCircleWithCollisions(host.room, p, Math.cos(angle) * STEP, Math.sin(angle) * STEP, false, true);
    if (host.room.tiles[Math.floor(p.y / TILE_SIZE)]?.[Math.floor(p.x / TILE_SIZE)] !== 'chasm') safe = { x: p.x, y: p.y };
  }
  Object.assign(p, safe);
  return from;
}

/** The ribbon from where the hero left, the sounds, and a moment nothing can touch them. */
function arrive(host: EngineHost, p: Player, from: Vec2, boost: Boost, empowered: boolean): void {
  p.invulnTimer = Math.max(p.invulnTimer, 0.35);
  const gone = Math.hypot(p.x - from.x, p.y - from.y);
  if (gone > 12) host.emitVfx(tinted('emberstep_trail', boost.tint, empowered), from.x, from.y, Math.atan2(p.y - from.y, p.x - from.x), gone / REACH);
  host.emitSfx('dash', p);
  host.emitSfx('skillPyre', p);
}

/** A copy of the hero stands where they left, drags in what is near, and blows up. */
function leaveImage(c: SkillCast, at: Vec2): void {
  const { host, p, empowered, boost } = c;
  const { sec, pull, tick, radius, damage, push } = FORMS.afterimage;
  const grow = empowered ? EMPOWERED : 1;
  host.emitVfx(tinted('emberstep_afterimage', boost.tint, empowered), at.x, at.y, p.aimAngle, grow * boost.size);
  for (let t = FORMS.wellTickSec; t < sec; t += FORMS.wellTickSec) {
    later(c, t, () => drawIn(host, p, at, pull * grow * boost.size, tick * grow * boost.power, boost));
  }
  later(c, sec, () => {
    host.emitSfx('barrelExplode', at);
    slam(c, at, { vfx: 'emberstep', radius, damage, push });
  });
}

/** The way from `from` to the hero burns for a while. */
function burnWay(c: SkillCast, from: Vec2): void {
  const { host, p, empowered, boost } = c;
  const { sec, tickSec, damage, width, apart } = FORMS.firewalk;
  const grow = empowered ? EMPOWERED : 1;
  const size = grow * boost.size;
  const long = Math.hypot(p.x - from.x, p.y - from.y);
  const patches: Vec2[] = [];
  const count = Math.max(1, Math.round(long / apart));
  for (let i = 0; i <= count; i++) {
    const patch = { x: from.x + ((p.x - from.x) * i) / count, y: from.y + ((p.y - from.y) * i) / count };
    patches.push(patch);
    host.emitVfx(tinted('emberstep_firewalk', boost.tint, empowered), patch.x, patch.y, Math.atan2(p.y - from.y, p.x - from.x), size);
  }
  for (let t = tickSec; t <= sec; t += tickSec) {
    later(c, t, () => {
      // Once a tick, however many patches an enemy stands in. It burns often, so it is quiet.
      for (const enemy of [...host.enemies]) {
        if (enemy.hp <= 0 || enemy.state === 'spawning' || enemy.asleep) continue;
        if (!patches.some((patch) => Math.hypot(enemy.x - patch.x, enemy.y - patch.y) <= width * size + enemy.radius)) continue;
        fuse(host, p, enemy);
        damageEnemy(host, enemy, damage * grow * boost.power * p.stats.cursedDamageMult, 0, 0, false, p, true, boost);
      }
    });
  }
}

/** Where each hero may still step back to. Only the host keeps these. */
const anchors = new WeakMap<Player, { at: Vec2; until: number; room: EngineHost['room']; boost: Boost; empowered: boolean }>();

function markReturn(c: SkillCast, at: Vec2): void {
  const { host, p, empowered, boost } = c;
  const { sec, pulseSec } = FORMS.recall;
  const anchor = { at, until: host.time + sec, room: host.room, boost, empowered };
  anchors.set(p, anchor);
  // Shown a pulse at a time, so the mark goes as soon as it is used or replaced.
  const show = () => {
    if (anchors.get(p) === anchor) host.emitVfx(tinted('emberstep_anchor', boost.tint, empowered), at.x, at.y, 0, 1);
  };
  show();
  for (let t = pulseSec; t < sec; t += pulseSec) later(c, t, show);
}

function stepBack(host: EngineHost, p: Player): boolean {
  const anchor = anchors.get(p);
  if (!anchor || anchor.room !== host.room || host.time > anchor.until) return false;
  anchors.delete(p);
  const { at, boost, empowered } = anchor;
  const c: SkillCast = { host, p, empowered, boost };
  const from = { x: p.x, y: p.y };
  slam(c, from, { ...BURST, joins: false });
  Object.assign(p, at);
  arrive(host, p, from, boost, empowered);
  slam(c, at, BURST);
  return true;
}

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
  forms,
  again: stepBack,
  cast: (c) => {
    const { host, p, empowered, boost, extra } = c;
    const { form } = boost;
    // The Afterimage takes the place of the burst left behind.
    if (form !== 'afterimage') slam(c, { x: p.x, y: p.y }, { ...BURST, joins: false });
    const dist = Math.min(REACH, Math.hypot(p.input.mouseX - p.x, p.input.mouseY - p.y));
    const from = stepTo(host, p, p.aimAngle, dist);
    arrive(host, p, from, boost, empowered);
    slam(c, { x: p.x, y: p.y }, BURST);
    if (form === 'afterimage') leaveImage(c, from);
    else if (form === 'firewalk') burnWay(c, from);
    // Further casts step on without moving the way home.
    else if (form === 'recall' && !extra) markReturn(c, from);
  },
};
