/** Blue pixel fire that licks up around the Heat orb. Painted small, like the bar, so its pixels match. */

const SIZE_W = 84;
const SIZE_H = 88;
/** Where the orb's middle sits on the fire's own canvas: low, as fire rises. */
const MID_X = SIZE_W >> 1;
const MID_Y = 56;

/** Outline, then dark to light. */
const COLORS = ['#080c24', '#163a94', '#2f78e6', '#6fb8ff', '#d4efff'].map((hex) => {
  const n = parseInt(hex.slice(1), 16);
  return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
});

const hash = (x: number, y: number): number => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

/** Smooth noise, 0 to 1. */
function noise(x: number, y: number): number {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const u = (x - cx) ** 2 * (3 - 2 * (x - cx));
  const v = (y - cy) ** 2 * (3 - 2 * (y - cy));
  const low = hash(cx, cy) + (hash(cx + 1, cy) - hash(cx, cy)) * u;
  const high = hash(cx, cy + 1) + (hash(cx + 1, cy + 1) - hash(cx, cy + 1)) * u;
  return low + (high - low) * v;
}

export class OrbFire {
  public readonly canvas = document.createElement('canvas');
  /** From the canvas's corner to the orb's middle. */
  public readonly midX = MID_X;
  public readonly midY = MID_Y;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly pixels: Uint32Array;

  constructor() {
    this.canvas.width = SIZE_W;
    this.canvas.height = SIZE_H;
    this.ctx = this.canvas.getContext('2d')!;
    this.image = this.ctx.createImageData(SIZE_W, SIZE_H);
    this.pixels = new Uint32Array(this.image.data.buffer);
  }

  /** `height` is how far the tallest flames reach past an orb `radius` wide. */
  public paint(time: number, radius: number, height: number): void {
    for (let py = 0; py < SIZE_H; py++) {
      for (let px = 0; px < SIZE_W; px++) {
        const x = px - MID_X;
        const y = py - MID_Y;
        const d = Math.hypot(x, y);
        let c = 0;
        if (d > radius - 2) {
          // 1 straight above the orb, 0 at its sides and below.
          const up = Math.max(0, -y / d);
          const out = d - radius;
          const most = height * (0.22 + 0.78 * up);
          // Most of the canvas is out of reach of any flame.
          if (out < most * 2 + 1) {
            const sway = Math.sin(y * 0.16 + time * 6) * Math.min(3, out * 0.15);
            const tongues = noise((x + sway) * 0.21 + 40, y * 0.1 + time * 4.6) * 0.75 + noise((x - sway) * 0.43 + 90, y * 0.2 + time * 7.5) * 0.45;
            // Squared, so the flames come to points.
            const left = most * (0.1 + tongues * tongues * 1.3) + 1 - out;
            const heat = left / Math.max(4, height * 0.55);
            if (left > 0) c = left < 1.2 ? COLORS[0] : heat > 0.82 ? COLORS[4] : heat > 0.52 ? COLORS[3] : heat > 0.26 ? COLORS[2] : COLORS[1];
          }
        }
        this.pixels[py * SIZE_W + px] = c;
      }
    }
    this.ctx.putImageData(this.image, 0, 0);
  }
}
