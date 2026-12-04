/**
 * Lightweight performance monitor + F3 overlay.
 *
 * Every entry point returns immediately while the overlay is hidden, so the
 * instrumentation left in the hot loop costs a boolean check per call.
 */

interface PhaseStat {
  sum: number;
  max: number;
  n: number;
  /** Time accumulated in the frame currently being built. */
  frame: number;
}

interface LongFrame {
  at: number;
  ms: number;
  worst: string;
  worstMs: number;
}

const WINDOW = 240; // frames kept for frame-time stats
const LONG_FRAME_MS = 25;
const REFRESH_MS = 250;

class PerfMonitor {
  public enabled = false;
  /** Supplies extra "label: value" lines (entity counts, resolution...). */
  public info: (() => string[]) | null = null;

  private readonly starts = new Map<string, number>();
  private readonly phases = new Map<string, PhaseStat>();
  private readonly frameTimes: number[] = [];
  private readonly longFrames: LongFrame[] = [];
  private lastFrameAt = 0;
  private el: HTMLPreElement | null = null;
  private lastRefresh = 0;
  private totalLong = 0;

  public toggle(): void {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.ensureEl();
      this.el!.style.display = 'block';
      this.reset();
    } else if (this.el) {
      this.el.style.display = 'none';
    }
  }

  public begin(name: string): void {
    if (!this.enabled) return;
    this.starts.set(name, performance.now());
  }

  public end(name: string): void {
    if (!this.enabled) return;
    const s = this.starts.get(name);
    if (s === undefined) return;
    this.record(name, performance.now() - s);
  }

  /** Records a duration measured elsewhere (for example GPU time). */
  public record(name: string, ms: number): void {
    if (!this.enabled) return;
    let p = this.phases.get(name);
    if (!p) {
      p = { sum: 0, max: 0, n: 0, frame: 0 };
      this.phases.set(name, p);
    }
    p.sum += ms;
    p.n++;
    if (ms > p.max) p.max = ms;
    p.frame += ms;
  }

  /** Call once per animation frame, with the rAF timestamp. */
  public frame(now: number): void {
    if (!this.enabled) {
      this.lastFrameAt = now;
      return;
    }
    if (this.lastFrameAt > 0) {
      const ms = now - this.lastFrameAt;
      this.frameTimes.push(ms);
      if (this.frameTimes.length > WINDOW) this.frameTimes.shift();
      if (ms > LONG_FRAME_MS) this.noteLongFrame(now, ms);
    }
    this.lastFrameAt = now;
    for (const p of this.phases.values()) p.frame = 0;
    if (now - this.lastRefresh > REFRESH_MS) {
      this.lastRefresh = now;
      this.refresh();
    }
  }

  private noteLongFrame(now: number, ms: number): void {
    // Phase times of the frame that just finished are still in `frame`.
    let worst = '?';
    let worstMs = 0;
    for (const [name, p] of this.phases) {
      if (name === 'gpu') continue; // GPU time is reported a few frames late
      if (p.frame > worstMs) {
        worstMs = p.frame;
        worst = name;
      }
    }
    this.totalLong++;
    this.longFrames.push({ at: now, ms, worst, worstMs });
    if (this.longFrames.length > 6) this.longFrames.shift();
  }

  private reset(): void {
    this.phases.clear();
    this.frameTimes.length = 0;
    this.longFrames.length = 0;
    this.totalLong = 0;
    this.lastFrameAt = 0;
  }

  private ensureEl(): void {
    if (this.el) return;
    const el = document.createElement('pre');
    el.style.cssText = [
      'position:fixed',
      'top:8px',
      'left:8px',
      'z-index:9999',
      'margin:0',
      'padding:8px 10px',
      'font:11px/1.35 ui-monospace,Menlo,Consolas,monospace',
      'color:#d8ffd0',
      'background:rgba(6,8,12,0.82)',
      'border:1px solid rgba(120,255,160,0.25)',
      'pointer-events:none',
      'white-space:pre',
      'display:none',
    ].join(';');
    document.body.appendChild(el);
    this.el = el;
  }

  private refresh(): void {
    if (!this.el) return;
    const ft = this.frameTimes;
    const lines: string[] = [];

    if (ft.length > 0) {
      const sorted = [...ft].sort((a, b) => a - b);
      const avg = ft.reduce((s, v) => s + v, 0) / ft.length;
      const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
      const max = sorted[sorted.length - 1];
      lines.push(
        `${(1000 / avg).toFixed(0)} fps  frame avg ${avg.toFixed(1)}  p95 ${p95.toFixed(1)}  max ${max.toFixed(1)} ms`
      );
    }
    lines.push(`long frames (>${LONG_FRAME_MS}ms): ${this.totalLong}`);
    lines.push('');
    lines.push('phase            avg     max   (ms)');

    const names = [...this.phases.keys()].sort();
    for (const name of names) {
      const p = this.phases.get(name)!;
      if (p.n === 0) continue;
      lines.push(`${name.padEnd(14)} ${(p.sum / p.n).toFixed(2).padStart(7)} ${p.max.toFixed(2).padStart(7)}`);
      // Decay the max so a single old spike doesn't pin the display forever.
      p.max *= 0.7;
      p.sum = (p.sum / p.n) * Math.min(p.n, 30);
      p.n = Math.min(p.n, 30);
    }

    const extra = this.info?.();
    if (extra && extra.length > 0) {
      lines.push('');
      lines.push(...extra);
    }

    if (this.longFrames.length > 0) {
      lines.push('');
      lines.push('recent long frames:');
      for (const lf of this.longFrames) {
        lines.push(
          `  t=${(lf.at / 1000).toFixed(1)}s ${lf.ms.toFixed(0)}ms  worst: ${lf.worst} ${lf.worstMs.toFixed(1)}ms`
        );
      }
    }
    lines.push('', 'F3 hide');
    this.el.textContent = lines.join('\n');
  }
}

export const perf = new PerfMonitor();

interface TimerExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/**
 * GPU frame time through EXT_disjoint_timer_query_webgl2. Many browsers hide
 * this extension; `supported` is false then and the overlay shows no gpu row.
 */
export class GpuTimer {
  public readonly supported: boolean;
  private readonly gl: WebGL2RenderingContext | null;
  private readonly ext: TimerExt | null;
  private readonly pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;

  constructor(gl: unknown) {
    const ctx = gl as WebGL2RenderingContext | undefined;
    let ext: TimerExt | null = null;
    try {
      ext = (ctx?.getExtension?.('EXT_disjoint_timer_query_webgl2') as TimerExt | null) ?? null;
    } catch {
      ext = null;
    }
    this.gl = ext && ctx ? ctx : null;
    this.ext = ext;
    this.supported = Boolean(this.gl && this.ext);
  }

  public begin(): void {
    if (!perf.enabled || !this.gl || !this.ext || this.active) return;
    if (this.pending.length >= 6) return; // results are lagging; don't pile up
    const q = this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }

  public end(): void {
    if (!this.gl || !this.ext || !this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }

  /** Collects finished queries; call once per frame. */
  public poll(): void {
    if (!perf.enabled || !this.gl || !this.ext) return;
    while (this.pending.length > 0) {
      const q = this.pending[0];
      const ready = this.gl.getQueryParameter(q, this.gl.QUERY_RESULT_AVAILABLE) as boolean;
      if (!ready) break;
      const disjoint = this.gl.getParameter(this.ext.GPU_DISJOINT_EXT) as boolean;
      if (!disjoint) {
        const ns = this.gl.getQueryParameter(q, this.gl.QUERY_RESULT) as number;
        perf.record('gpu', ns / 1e6);
      }
      this.gl.deleteQuery(q);
      this.pending.shift();
    }
  }
}
