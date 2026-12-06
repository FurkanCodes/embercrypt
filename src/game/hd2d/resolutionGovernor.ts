/** Scale applied to the scene resolution at each level. */
const LEVELS = [1, 0.85, 0.72, 0.6];
const WINDOW_FRAMES = 40;
/** Frames ignored after a change, while the new buffers are allocated. */
const SETTLE_FRAMES = 8;
/** Slower than this on average means frames are being missed at 60 Hz. */
const SLOW_MS = 18.5;
const SMOOTH_MS = 17.2;
/** Longer gaps are tab switches or loading, not rendering cost. */
const MAX_SAMPLE_MS = 120;

/**
 * Lowers the scene resolution when the GPU can't hold 60 fps. It only goes back
 * up between rooms, where the curtain hides the change.
 */
export class ResolutionGovernor {
  private level = 0;
  private frames = -SETTLE_FRAMES;
  private total = 0;
  private lastAvg = 0;
  private fullResAvg = 0;
  /** Lower resolution didn't help (slow CPU, or a browser capped at 30 fps), so stay at full. */
  private locked = false;
  private readonly timesTooSlow = LEVELS.map(() => 0);

  public get scale(): number {
    return LEVELS[this.level];
  }

  public reset(): void {
    this.level = 0;
    this.locked = false;
    this.lastAvg = 0;
    this.timesTooSlow.fill(0);
    this.restartWindow();
  }

  /** Feed one frame interval. Returns true when the scale changed. */
  public sample(ms: number): boolean {
    if (this.locked || ms > MAX_SAMPLE_MS) return false;
    this.frames++;
    if (this.frames <= 0) return false;
    this.total += ms;
    if (this.frames < WINDOW_FRAMES) return false;

    const avg = this.total / this.frames;
    this.lastAvg = avg;
    this.restartWindow(0);
    if (avg <= SLOW_MS) return false;

    if (this.level === LEVELS.length - 1) {
      if (avg < this.fullResAvg * 0.92) return false;
      this.level = 0;
      this.locked = true;
      return true;
    }
    if (this.level === 0) this.fullResAvg = avg;
    this.timesTooSlow[this.level]++;
    this.level++;
    this.restartWindow();
    return true;
  }

  /** Returns true when the scale changed. */
  public onRoomChange(): boolean {
    const canRaise =
      this.level > 0 && this.lastAvg > 0 && this.lastAvg < SMOOTH_MS && this.timesTooSlow[this.level - 1] < 2;
    if (canRaise) this.level--;
    this.lastAvg = 0;
    this.restartWindow();
    return canRaise;
  }

  private restartWindow(from = -SETTLE_FRAMES): void {
    this.frames = from;
    this.total = 0;
  }
}
