import { fuse } from './passiveEffects';
import { ELEMENT_COLORS, tinted } from '../elements';
import { getTideLayer } from '../hd2d/vfxRecipes';
import { allocId } from '../rooms';
import { TideFlight, tideStages, waveFront } from '../tideFlight';
import type { Boost } from '../skills/gems';
import { CinderTide, Enemy, Player } from '../types';
import { damageSceneryNear } from './breakables';
import { damageEnemy } from './combat';
import type { EngineHost } from './EngineContext';
import { landGems } from './gemEffects';
import { destroyProps, kindleNearbyTorches } from './hazards';
import { clamp } from './helpers';

/** The wave and finale replace every third pillar. */
export const TIDE_EVERY = 3;

const MIN_REACH = 90;
const MAX_REACH = 200;
const WALL_MARGIN = 40;
const WAVE_DAMAGE = 12;
const BLAST_DAMAGE = 38;
const EMPOWERED_MULT = 1.3;
/** How deep the burning band behind the wave's front is. */
const WAVE_DEPTH = 22;
const PULL_SPEED = 70;

export function castCinderTide(host: EngineHost, p: Player, empowered: boolean, boost: Boost): void {
  const dx = p.input.mouseX - p.x;
  const dy = p.input.mouseY - p.y;
  const reach = clamp(Math.hypot(dx, dy), MIN_REACH, MAX_REACH);
  const toX = clamp(p.x + Math.cos(p.aimAngle) * reach, WALL_MARGIN, host.room.worldW - WALL_MARGIN);
  const toY = clamp(p.y + Math.sin(p.aimAngle) * reach, WALL_MARGIN, host.room.worldH - WALL_MARGIN);
  host.cinderTides.push({
    id: allocId(),
    ownerId: p.id,
    x: p.x,
    y: p.y,
    angle: Math.atan2(toY - p.y, toX - p.x),
    dist: Math.hypot(toX - p.x, toY - p.y),
    age: 0,
    stage: 'wave',
    hitIds: [],
    empowered,
    boost,
  });
  host.emitSfx('tideRoll', p);
}

/** Bosses hold their ground and brutes give some. */
function grip(e: Enemy): number {
  return e.kind === 'boss' ? 0 : e.kind === 'brute' ? 0.5 : 1;
}

function sweep(host: EngineHost, f: TideFlight, tide: CinderTide, owner: Player, power: number): void {
  const cos = Math.cos(tide.angle);
  const sin = Math.sin(tide.angle);
  for (const e of [...host.enemies]) {
    if (e.state === 'spawning') continue;
    const forward = (e.x - tide.x) * cos + (e.y - tide.y) * sin;
    const side = ((e.y - tide.y) * cos - (e.x - tide.x) * sin) / (f.waveWidth / 2);
    if (Math.abs(side) > 1 + e.radius / (f.waveWidth / 2)) continue;
    const ahead = forward - waveFront(f, tide.dist, tide.age, clamp(side, -1, 1));
    if (ahead > e.radius + 4 || ahead < -WAVE_DEPTH - e.radius) continue;
    if (!tide.hitIds.includes(e.id)) {
      tide.hitIds.push(e.id);
      fuse(host, owner, e);
      damageEnemy(host, e, WAVE_DAMAGE * power, 0, 0, false, owner, false, tide.boost);
    }
    // Carried along until the wave breaks.
    const carry = f.waveSpeed * grip(e);
    if (carry > 0) {
      e.vx = cos * carry;
      e.vy = sin * carry;
    }
  }
}

function blast(host: EngineHost, f: TideFlight, x: number, y: number, tide: CinderTide, owner: Player, power: number): void {
  const reach = f.blast * tide.boost.size;
  const hit: Enemy[] = [];
  host.emitSfx('tideSlam', { x, y });
  host.emitVfx(tinted('cinder_finale', tide.boost.tint), x, y, 0, reach / 62);
  host.addShake(0.34, 5, { x, y });
  host.emitShockwave(x, y, reach * 1.1, 0.05, 0.36, tide.boost.tint ? ELEMENT_COLORS[tide.boost.tint].colorOuter : tide.empowered ? '#1fb4ff' : '#ff6a1f');
  host.decals.push({ x, y, radius: 26, color: '#2b0f14', alpha: 0.5 });
  kindleNearbyTorches(host, x, y, reach + 18);
  destroyProps(host, (prop) => prop.kind === 'barrel' && Math.hypot(prop.x - x, prop.y - y) <= reach + prop.radius, owner);
  damageSceneryNear(host, x, y, reach);
  for (const e of [...host.enemies]) {
    const d = Math.hypot(e.x - x, e.y - y);
    if (e.state === 'spawning' || e.hp <= 0 || d > reach + e.radius) continue;
    hit.push(e);
    const ang = Math.atan2(e.y - y, e.x - x);
    fuse(host, owner, e);
    damageEnemy(host, e, BLAST_DAMAGE * power, Math.cos(ang) * 210, Math.sin(ang) * 210, true, owner, false, tide.boost);
  }
  landGems(host, owner, tide.boost, { x, y }, reach, hit);
  host.hitStopTimer = Math.max(host.hitStopTimer, 0.06);
}

export function updateCinderTides(host: EngineHost, dt: number): void {
  const f = getTideLayer();
  if (!f) return;
  for (const tide of host.cinderTides) {
    tide.age += dt;
    const owner = host.players.find((pl) => pl.id === tide.ownerId) ?? host.players[0];
    const power = owner.stats.cursedDamageMult * tide.boost.power * (tide.empowered ? EMPOWERED_MULT : 1);
    const ends = tideStages(f, tide.dist);
    const x = tide.x + Math.cos(tide.angle) * tide.dist;
    const y = tide.y + Math.sin(tide.angle) * tide.dist;

    if (tide.stage === 'wave') {
      sweep(host, f, tide, owner, power);
      host.addShake(0.05, 0.9, tide);
      if (tide.age >= ends.wave) {
        tide.stage = 'gather';
        host.emitSfx('tideGather', { x, y });
      }
    } else if (tide.stage === 'gather') {
      for (const e of host.enemies) {
        const d = Math.hypot(e.x - x, e.y - y);
        if (e.state === 'spawning' || grip(e) === 0 || d < 12 || d > f.blast + 14) continue;
        e.vx = ((x - e.x) / d) * PULL_SPEED * grip(e);
        e.vy = ((y - e.y) / d) * PULL_SPEED * grip(e);
      }
      if (tide.age >= ends.blast) {
        tide.stage = 'splash';
        blast(host, f, x, y, tide, owner, power);
      }
    }
  }
  host.cinderTides = host.cinderTides.filter((t) => t.age < tideStages(f, t.dist).end);
}
