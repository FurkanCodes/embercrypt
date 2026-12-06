import type { FxBatch } from '../net';
import type { VfxSpawnEvent } from '../types';
import type { EngineHost } from './EngineContext';

const MAX_VFX = 96;
const MAX_BURSTS = 64;
const MAX_LOOSE_PARTICLES = 48;
const MAX_DECALS = 36;

function emptyBatch(): FxBatch {
  return { vfx: [], bursts: [], waves: [], shake: null, particles: [], texts: [], rings: [], arcs: [], decals: [] };
}

/**
 * Collects the effects the host starts between snapshots. Bursts travel as one
 * line each; anything else added to the effect lists is picked up once and then
 * plays out on each guest's own machine.
 */
export class FxOutbox {
  private batch = emptyBatch();
  private sent = new WeakSet<object>();

  public vfx(ev: VfxSpawnEvent): void {
    if (this.batch.vfx.length < MAX_VFX) this.batch.vfx.push(ev);
  }

  /** `particles` are the ones the burst made here; guests make their own. */
  public burst(args: FxBatch['bursts'][number], particles: readonly object[]): void {
    if (this.batch.bursts.length < MAX_BURSTS) this.batch.bursts.push(args);
    for (const p of particles) this.sent.add(p);
  }

  public wave(args: FxBatch['waves'][number]): void {
    this.batch.waves.push(args);
    if (this.batch.waves.length > 4) this.batch.waves.shift();
  }

  public shake(duration: number, intensity: number): void {
    const [d, i] = this.batch.shake ?? [0, 0];
    this.batch.shake = [Math.max(d, duration), Math.max(i, intensity)];
  }

  public clear(): void {
    this.batch = emptyBatch();
  }

  /** Returns what started since the last call, or null if nothing did. */
  public take(host: EngineHost): FxBatch | null {
    const { batch } = this;
    batch.particles = this.unsent(host.particles).slice(-MAX_LOOSE_PARTICLES);
    batch.texts = this.unsent(host.floatingTexts);
    batch.rings = this.unsent(host.flareRings);
    batch.arcs = this.unsent(host.lightningArcs);
    batch.decals = this.unsent(host.decals);
    this.batch = emptyBatch();
    const isEmpty = Object.values(batch).every((part) => part === null || part.length === 0);
    return isEmpty ? null : batch;
  }

  private unsent<T extends object>(list: readonly T[]): T[] {
    const fresh = list.filter((item) => !this.sent.has(item));
    for (const item of fresh) this.sent.add(item);
    return fresh;
  }
}

export function applyFxBatch(host: EngineHost, fx: FxBatch): void {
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
