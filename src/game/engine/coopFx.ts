import type { FxBatch } from '../net';
import type { FloatingText, RoomState, Vec2, VfxSpawnEvent } from '../types';
import { isNearPlayer } from './coopCodec';
import type { EngineHost } from './EngineContext';

const MAX_VFX = 96;
const MAX_BURSTS = 64;
const MAX_SOUNDS = 16;
const MAX_TEXTS = 24;
const MAX_LOOSE_PARTICLES = 24;
const MAX_DECALS = 36;

/** Sounds and shakes with no place reach everyone. */
export interface FxCollected extends Omit<FxBatch, 'sfx' | 'shake'> {
  sfx: { name: string; at?: Vec2 }[];
  shakes: { duration: number; intensity: number; at?: Vec2 }[];
}

function emptyBatch(): FxCollected {
  return { sfx: [], vfx: [], bursts: [], waves: [], shakes: [], particles: [], texts: [], rings: [], arcs: [], decals: [] };
}

/**
 * Collects the effects the host starts between snapshots. Bursts travel as one
 * line each; anything else added to the effect lists is picked up once and then
 * plays out on each guest's own machine.
 */
export class FxOutbox {
  private batch = emptyBatch();
  private sent = new WeakSet<object>();

  public sound(name: string, at?: Vec2): void {
    if (this.batch.sfx.length < MAX_SOUNDS) this.batch.sfx.push({ name, at: at && { x: at.x, y: at.y } });
  }

  public vfx(ev: VfxSpawnEvent): void {
    if (this.batch.vfx.length < MAX_VFX) this.batch.vfx.push(ev);
  }

  /** `particles` are the ones the burst made here; guests make their own. */
  public burst(args: FxBatch['bursts'][number], particles: readonly object[]): void {
    if (this.batch.bursts.length < MAX_BURSTS) this.batch.bursts.push(args);
    for (const p of particles) this.sent.add(p);
  }

  public text(text: FloatingText): void {
    if (this.batch.texts.length < MAX_TEXTS) this.batch.texts.push(text);
  }

  public wave(args: FxBatch['waves'][number]): void {
    this.batch.waves.push(args);
    if (this.batch.waves.length > 4) this.batch.waves.shift();
  }

  public shake(duration: number, intensity: number, at?: Vec2): void {
    this.batch.shakes.push({ duration, intensity, at: at && { x: at.x, y: at.y } });
  }

  public clear(): void {
    this.batch = emptyBatch();
  }

  /** Returns what started since the last call. */
  public take(host: EngineHost): FxCollected {
    const { batch } = this;
    batch.particles = this.unsent(host.particles);
    batch.rings = this.unsent(host.flareRings);
    batch.arcs = this.unsent(host.lightningArcs);
    batch.decals = this.unsent(host.decals);
    this.batch = emptyBatch();
    return batch;
  }

  private unsent<T extends object>(list: readonly T[]): T[] {
    const fresh = list.filter((item) => !this.sent.has(item));
    for (const item of fresh) this.sent.add(item);
    return fresh;
  }
}

/** The part of it one guest can see or hear, or null if that's nothing. */
export function fxNear(fx: FxCollected, room: RoomState, viewer: Vec2): FxBatch | null {
  const near = (at?: Vec2) => !at || isNearPlayer(room, viewer, at);
  const shakes = fx.shakes.filter((s) => near(s.at));
  const batch: FxBatch = {
    sfx: fx.sfx.filter((s) => near(s.at)).map((s) => s.name),
    vfx: fx.vfx.filter(near),
    bursts: fx.bursts.filter(([x, y]) => near({ x, y })),
    waves: fx.waves.filter(([x, y]) => near({ x, y })),
    shake: shakes.length ? [Math.max(...shakes.map((s) => s.duration)), Math.max(...shakes.map((s) => s.intensity))] : null,
    particles: fx.particles.filter(near).slice(-MAX_LOOSE_PARTICLES),
    texts: fx.texts.filter(near),
    rings: fx.rings.filter(near),
    arcs: fx.arcs.filter((arc) => near(arc.points[0])),
    decals: fx.decals.filter(near),
  };
  return Object.values(batch).every((part) => part === null || part.length === 0) ? null : batch;
}

export function applyFxBatch(host: EngineHost, fx: FxBatch): void {
  for (const name of fx.sfx) host.playSfxByName(name);
  for (const ev of fx.vfx) host.emitVfx(ev.id, ev.x, ev.y, ev.angle, ev.scale);
  for (const burst of fx.bursts) host.spawnBurst(...burst);
  for (const wave of fx.waves) host.emitShockwave(...wave);
  if (fx.shake) host.addShake(...fx.shake);
  host.particles.push(...fx.particles);
  host.floatingTexts.push(...fx.texts);
  host.flareRings.push(...fx.rings);
  host.lightningArcs.push(...fx.arcs);
  host.decals.push(...fx.decals);
  if (host.decals.length > MAX_DECALS) host.decals.splice(0, host.decals.length - MAX_DECALS);
}
