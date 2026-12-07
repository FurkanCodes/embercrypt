/** Screens don't tick perfectly evenly, so a frame this close to its time counts as on time. */
const ON_TIME_MS = 1;

/**
 * Decides which screen refreshes to draw. When the refresh rate isn't a multiple
 * of the limit, frames come out late, so it remembers how late and draws a later
 * one sooner. That way the average still matches the limit.
 */
export class FrameLimiter {
  private lastDraw = -Infinity;
  private late = 0;

  /** `fps` of 0 means no limit. */
  public shouldDraw(now: number, fps: number): boolean {
    const interval = fps > 0 ? 1000 / fps : 0;
    const gap = now - this.lastDraw;
    if (gap + this.late < interval - ON_TIME_MS) return false;
    this.lastDraw = now;
    const off = gap - interval;
    // After a pause, start afresh instead of rushing out the missed frames.
    if (gap > interval * 4) this.late = 0;
    else if (Math.abs(off) > ON_TIME_MS) this.late = Math.min(interval, this.late + off);
    return true;
  }
}
