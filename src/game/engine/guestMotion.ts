import { flyOrb } from '../orbFlight';
import type { CinderTide, EmberOrb, Vec2 } from '../types';
import type { EngineHost } from './EngineContext';

/** A little longer than the 33ms between snapshots, so movement never reaches its target and stalls. */
const GLIDE_SEC = 0.045;
/** Further than anything walks between snapshots: a blink or respawn, shown instantly. */
const TELEPORT_DIST = 48;
/** Projectiles fly on their own between snapshots; this much of any drift is corrected each time. */
const DRIFT_CORRECTION = 0.3;
const PROJECTILE_SNAP_DIST = 24;
const AGE_SNAP_SEC = 0.15;

interface Glide {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  t: number;
}

const glides = new WeakMap<object, Glide>();

/** Heads a player, enemy or drop towards where the host says it is. */
export function glideTo(actor: Vec2, x: number, y: number, instant: boolean): void {
  if (instant || Math.hypot(x - actor.x, y - actor.y) > TELEPORT_DIST) {
    actor.x = x;
    actor.y = y;
  }
  glides.set(actor, { fromX: actor.x, fromY: actor.y, toX: x, toY: y, t: 0 });
}

export function correctProjectile(shot: Vec2, x: number, y: number): void {
  const k = Math.hypot(x - shot.x, y - shot.y) > PROJECTILE_SNAP_DIST ? 1 : DRIFT_CORRECTION;
  shot.x += (x - shot.x) * k;
  shot.y += (y - shot.y) * k;
}

function correctAge(age: number, hostAge: number): number {
  const drift = hostAge - age;
  return age + drift * (Math.abs(drift) > AGE_SNAP_SEC ? 1 : DRIFT_CORRECTION);
}

export function correctTide(tide: CinderTide, next: CinderTide): CinderTide {
  return Object.assign(tide, next, { age: correctAge(tide.age, next.age) });
}

/** The path's end keeps easing on its own, so only where it is heading needs the host's word. */
export function correctOrb(orb: EmberOrb, next: EmberOrb): EmberOrb {
  const { toX, toY } = orb;
  return Object.assign(orb, next, {
    toX,
    toY,
    age: correctAge(orb.age, next.age),
  });
}

/** Keeps a guest's screen moving at full frame rate between the host's 30 updates a second. */
export function updateGuestMotion(host: EngineHost, dt: number): void {
  for (const actor of [...host.players, ...host.enemies, ...host.pickups]) {
    const g = glides.get(actor);
    if (!g) continue;
    g.t = Math.min(1, g.t + dt / GLIDE_SEC);
    actor.x = g.fromX + (g.toX - g.fromX) * g.t;
    actor.y = g.fromY + (g.toY - g.fromY) * g.t;
  }
  for (const p of host.players) {
    p.animTime += dt;
    if (p.dashTimer > 0) p.afterimages.push({ x: p.x, y: p.y, alpha: 0.75, facing: p.facing });
    for (const ghost of p.afterimages) ghost.alpha -= dt * 5.2;
    p.afterimages = p.afterimages.filter((ghost) => ghost.alpha > 0);
  }
  for (const e of host.enemies) {
    e.animTime += dt;
    if (e.state !== 'chase') e.stateTimer = Math.max(0, e.stateTimer - dt);
  }
  for (const item of host.pickups) item.bobPhase += dt * 5;
  for (const shot of host.projectiles) {
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
  }
  for (const orb of host.emberOrbs) flyOrb(orb, dt);
  for (const tide of host.cinderTides) tide.age += dt;
  // Turn our own hero to the cursor now rather than after a round trip to the host.
  const local = host.player;
  if (!local.downed && local.localModal === 'none') {
    local.aimAngle = Math.atan2(host.input.mouseY - local.y, host.input.mouseX - local.x);
    const side = Math.cos(local.aimAngle);
    if (Math.abs(side) > 0.1) local.facing = side < 0 ? -1 : 1;
  }
}
