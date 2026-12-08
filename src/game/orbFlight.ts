import { EmberOrb } from './types';

/** How a volley of orbs leaves the caster, bends and lands. Edited in the studio, stored in vfx.json. */
export interface OrbFlight {
  count: number;
  /** Seconds one orb is in the air. */
  duration: number;
  /** Seconds between launches. */
  stagger: number;
  /** How far round from straight ahead the outermost orbs leave, in radians. */
  fan: number;
  /** How far orbs swing out before turning in. */
  swing: number;
  /** How far round the target the outermost orbs come in from, in radians. */
  approach: number;
  /** Extra height halfway. */
  lift: number;
  /** Radius of the corkscrew around the path; 0 is a clean curve. */
  curl: number;
  /** 0 is a steady pace, 1 hangs back and then rushes the target. */
  slam: number;
  orbRadius: number;
  /** Seconds of path the ribbon covers. */
  trail: number;
}

export interface OrbPoint {
  x: number;
  y: number;
  z: number;
}

const LAUNCH_Y = 13;
const HIT_Y = 8;
const CURL_TURNS = 1.5;
/** How fast the end of the curve follows a moving target, per second. */
const FOLLOW_RATE = 14;

/**
 * Where an orb is `age` seconds after launch. Everything is worked out from the
 * two ends of the path, so ribbons, guests and the studio's scrubber need no
 * recorded history.
 */
export function orbPointAt(
  f: OrbFlight,
  index: number,
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  age: number,
  out: OrbPoint
): OrbPoint {
  const s = Math.max(0, Math.min(1, age / f.duration));
  const t = s * (1 - f.slam) + s * s * f.slam;
  const u = 1 - t;
  const side = f.count > 1 ? (index / (f.count - 1)) * 2 - 1 : 0;
  const heading = Math.atan2(toZ - fromZ, toX - fromX);

  const leave = heading + side * f.fan;
  const arrive = heading + Math.PI - side * f.approach;
  const b0 = u * u * u;
  const b1 = 3 * u * u * t;
  const b2 = 3 * u * t * t;
  const b3 = t * t * t;
  const hump = Math.sin(Math.PI * t);
  const twist = (t * CURL_TURNS + index / f.count) * Math.PI * 2;
  const across = Math.cos(twist) * f.curl * hump;

  out.x =
    (b0 + b1) * fromX + (b2 + b3) * toX + (b1 * Math.cos(leave) + b2 * Math.cos(arrive)) * f.swing - Math.sin(heading) * across;
  out.z =
    (b0 + b1) * fromZ + (b2 + b3) * toZ + (b1 * Math.sin(leave) + b2 * Math.sin(arrive)) * f.swing + Math.cos(heading) * across;
  // Inner orbs fly higher, so the volley opens like a hand instead of a flat fan.
  out.y =
    LAUNCH_Y * u + HIT_Y * t + hump * f.lift * (1 - 0.6 * Math.abs(side)) + Math.sin(twist) * f.curl * hump;
  return out;
}

/** The flight spread out for a volley of another size. */
export function flightFor(f: OrbFlight, volley: number | undefined): OrbFlight {
  return volley && volley !== f.count ? { ...f, count: volley } : f;
}

/** Moves an orb on and bends the rest of its path towards its target. Runs on the host and on guests. */
export function flyOrb(orb: EmberOrb, dt: number): void {
  orb.age += dt;
  if (orb.hit) return;
  const k = 1 - Math.exp(-FOLLOW_RATE * dt);
  orb.toX += (orb.aimX - orb.toX) * k;
  orb.toY += (orb.aimY - orb.toY) * k;
}
