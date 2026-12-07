import type { WeaponId } from '../game/types';

const W = 480;
const H = 270;

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawDitherBand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cTop: string,
  cBot: string
): void {
  for (let py = 0; py < h; py++) {
    const t = py / Math.max(1, h - 1);
    for (let px = 0; px < w; px++) {
      const thresh = (BAYER4[(y + py) & 3][(x + px) & 3] + 0.5) / 16;
      ctx.fillStyle = t > thresh ? cBot : cTop;
      ctx.fillRect(x + px, y + py, 1, 1);
    }
  }
}

function drawStoneBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  base: string,
  hi: string,
  shade: string
): void {
  rect(ctx, x, y, w, h, '#070810');
  rect(ctx, x + 1, y + 1, w - 2, h - 2, base);
  rect(ctx, x + 1, y + 1, w - 2, 1, hi);
  rect(ctx, x + 1, y + 1, 1, h - 2, hi);
  rect(ctx, x + 1, y + h - 2, w - 2, 1, shade);
  rect(ctx, x + w - 2, y + 1, 1, h - 2, shade);
}

interface RainDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  layer: 0 | 1 | 2;
}

interface Splash {
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  source: 'camp' | 'left' | 'right';
}

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

interface Cloud {
  x: number;
  y: number;
  w: number;
  h: number;
  speed: number;
}

/**
 * Full-screen coded pixel-art diorama: Rainy Crypt Courtyard with cold/warm
 * contrast, flickering braziers, puddle reflections, rain splashes, and the
 * selected hero resting beside a sheltered campfire on the right.
 */
export class TitleDiorama {
  public readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly skyPlate: HTMLCanvasElement;
  private readonly scenePlate: HTMLCanvasElement;

  private hero: WeaponId = 'wand';
  private visible = false;
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private lightningTimer = 6.5;
  private lightningAlpha = 0;

  private readonly clouds: Cloud[] = [];
  private readonly rain: RainDrop[] = [];
  private readonly splashes: Splash[] = [];
  private readonly sparks: Spark[] = [];
  private readonly smoke: SmokePuff[] = [];

  constructor(stage: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'title-diorama';
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;

    // Insert behind #game-canvas / #ui-layer (at start of #stage)
    stage.prepend(this.canvas);

    this.skyPlate = this.bakeSkyPlate();
    this.scenePlate = this.bakeScenePlate();
    this.seedWeather();
  }

  public setHero(weaponId: WeaponId): void {
    this.hero = weaponId;
  }

  public setVisible(visible: boolean, dimmed: boolean): void {
    this.canvas.classList.toggle('is-hidden', !visible);
    this.canvas.classList.toggle('is-dimmed', dimmed);

    if (visible === this.visible) return;
    this.visible = visible;

    if (visible) {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    } else if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private bakeSkyPlate(): HTMLCanvasElement {
    const [c, ctx] = makeCanvas(W, H);
    // Cold midnight storm gradient with ordered Bayer dithering
    rect(ctx, 0, 0, W, 62, '#070914');
    drawDitherBand(ctx, 0, 44, W, 28, '#070914', '#0e1429');
    rect(ctx, 0, 72, W, 38, '#0e1429');
    drawDitherBand(ctx, 0, 96, W, 32, '#0e1429', '#16213f');
    rect(ctx, 0, 128, W, 46, '#16213f');
    drawDitherBand(ctx, 0, 152, W, 28, '#16213f', '#1d2b4c');

    // Faint moonlit halo behind clouds on upper-right
    const mx = 398;
    const my = 44;
    for (let dy = -26; dy <= 26; dy++) {
      for (let dx = -26; dx <= 26; dx++) {
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < 25) {
          const thresh = (BAYER4[(my + dy) & 3][(mx + dx) & 3] + 0.5) / 16;
          const fall = 1 - d / 25;
          if (fall > thresh * 0.9) {
            ctx.fillStyle = fall > 0.55 ? '#263861' : '#1b2847';
            ctx.fillRect(mx + dx, my + dy, 1, 1);
          }
        }
      }
    }
    // Curved pixel crescent moon
    for (let dy = -7; dy <= 7; dy++) {
      for (let dx = -7; dx <= 7; dx++) {
        const inMoon = dx * dx + dy * dy <= 42;
        const inCut = (dx + 3) * (dx + 3) + (dy - 1) * (dy - 1) <= 32;
        if (inMoon && !inCut) {
          ctx.fillStyle = dx > 2 ? '#b8d0f5' : '#7c99cc';
          ctx.fillRect(mx + dx, my + dy, 1, 1);
        }
      }
    }

    // Distant jagged mountains & sunken spires on horizon
    const skySil = '#0d1222';
    const farCrypt = '#12182d';
    const peaks = [
      [0, 138], [28, 128], [52, 134], [84, 118], [116, 129], [148, 122], [176, 136],
      [204, 124], [232, 114], [258, 126], [360, 124], [392, 112], [430, 128], [462, 118], [480, 126],
    ];
    for (let i = 0; i < peaks.length - 1; i++) {
      const [x0, y0] = peaks[i];
      const [x1, y1] = peaks[i + 1];
      for (let x = x0; x < x1; x++) {
        const t = (x - x0) / (x1 - x0);
        const y = Math.round(y0 + (y1 - y0) * t);
        rect(ctx, x, y, 1, 185 - y, skySil);
      }
    }
    // Distant ruined tower & dead pine silhouettes on left-center (kept dark for menu legibility)
    rect(ctx, 186, 98, 16, 65, farCrypt);
    rect(ctx, 184, 96, 4, 4, farCrypt);
    rect(ctx, 192, 95, 4, 5, farCrypt);
    rect(ctx, 200, 96, 4, 4, farCrypt);
    // Tiny distant amber window slit in the far spire
    rect(ctx, 193, 112, 2, 4, '#9c360c');
    rect(ctx, 193, 113, 2, 2, '#ff7b29');

    // Dead twisted tree silhouette on far left cliff
    rect(ctx, 26, 118, 4, 52, '#0a0e1b');
    rect(ctx, 20, 122, 7, 2, '#0a0e1b');
    rect(ctx, 29, 126, 9, 2, '#0a0e1b');
    rect(ctx, 17, 117, 3, 5, '#0a0e1b');
    rect(ctx, 37, 120, 4, 6, '#0a0e1b');

    return c;
  }

  private bakeScenePlate(): HTMLCanvasElement {
    const [c, ctx] = makeCanvas(W, H);

    // 1) Courtyard cliff ledge & abyss mist at very bottom / left
    rect(ctx, 0, 182, W, 88, '#0b0c16');
    // Sunken abyss cliff bricks along far left drop-off
    for (let row = 0; row < 5; row++) {
      const y = 200 + row * 12;
      for (let col = 0; col < 10; col++) {
        const x = col * 16 - (row % 2) * 6;
        drawStoneBlock(ctx, x, y, 16, 12, '#141728', '#1d2238', '#0a0b14');
      }
    }

    // 2) Crypt retaining wall & mossy masonry behind courtyard (x = 120..480)
    rect(ctx, 130, 146, 350, 56, '#131626');
    for (let row = 0; row < 4; row++) {
      const y = 146 + row * 14;
      const offset = (row % 2) * 11;
      for (let x = 128 - offset; x < 480; x += 22) {
        const shade = hash(x * 3 + row * 17) > 0.5 ? '#1c2036' : '#171a2d';
        drawStoneBlock(ctx, x, y, 22, 14, shade, '#29304d', '#0d0f1a');
      }
    }
    // Hanging moss tufts on wall
    for (let mx = 148; mx < 460; mx += 29) {
      const mh = 4 + Math.floor(hash(mx) * 8);
      rect(ctx, mx, 146, 4, mh, '#1a3832');
      rect(ctx, mx + 1, 146, 2, Math.max(2, mh - 2), '#2b5944');
    }

    // 3) Main Carved Crypt Entrance Monument (x = 228..336, y = 74..198)
    // Heavy stone facade
    rect(ctx, 226, 78, 112, 122, '#070810');
    for (let row = 0; row < 8; row++) {
      const y = 80 + row * 15;
      const off = (row % 2) * 9;
      for (let x = 228; x < 336; x += 18) {
        const w = Math.min(18, 336 - x);
        drawStoneBlock(ctx, x + (row % 2 === 0 ? 0 : 0), y, w, 15, '#1d2136', '#2e3554', '#0e101c');
        void off;
      }
    }
    // Stepped crypt gable / pediment roof
    drawStoneBlock(ctx, 220, 70, 124, 12, '#242942', '#3a4369', '#111321');
    drawStoneBlock(ctx, 236, 58, 92, 13, '#1d2136', '#333b5c', '#0e101c');
    drawStoneBlock(ctx, 256, 46, 52, 13, '#1d2136', '#333b5c', '#0e101c');
    // Peak finial spire
    rect(ctx, 278, 30, 8, 17, '#070810');
    rect(ctx, 279, 32, 6, 14, '#29304d');
    rect(ctx, 280, 26, 4, 6, '#5a4e7a');
    rect(ctx, 281, 22, 2, 4, '#ffd166');

    // Crypt doorway arch opening with warm molten interior glow
    const ax = 256;
    const ay = 112;
    const aw = 52;
    const ah = 86;
    // Outer stone arch frame
    rect(ctx, ax - 6, ay - 6, aw + 12, ah + 6, '#070810');
    for (let i = 0; i < 6; i++) {
      drawStoneBlock(ctx, ax - 5, ay + i * 14, 10, 14, '#2a304a', '#434d73', '#131624');
      drawStoneBlock(ctx, ax + aw - 5, ay + i * 14, 10, 14, '#2a304a', '#434d73', '#131624');
    }
    // Arch lintel with warm under-lit rim
    drawStoneBlock(ctx, ax - 6, ay - 8, aw + 12, 12, '#2a304a', '#434d73', '#6b2208');
    // Warm glowing interior passage
    rect(ctx, ax + 4, ay + 4, aw - 8, ah - 4, '#1b0b0c');
    rect(ctx, ax + 10, ay + 14, aw - 20, ah - 14, '#3a140e');
    rect(ctx, ax + 16, ay + 34, aw - 32, ah - 34, '#6b2208');
    rect(ctx, ax + 20, ay + 54, aw - 40, ah - 54, '#b84411');
    rect(ctx, ax + 22, ay + 68, aw - 44, ah - 68, '#ff7b29');

    // Half-raised iron portcullis bars
    rect(ctx, ax + 4, ay + 24, aw - 8, 3, '#171722');
    for (let bx = ax + 8; bx < ax + aw - 6; bx += 7) {
      rect(ctx, bx, ay + 4, 2, 24, '#2f3346');
      rect(ctx, bx, ay + 4, 1, 24, '#4c5268');
    }

    // Flanking stone staircases & balustrade leading down into courtyard
    drawStoneBlock(ctx, 244, 194, 76, 8, '#282d46', '#40486b', '#121524');
    drawStoneBlock(ctx, 236, 200, 92, 8, '#23283e', '#38405f', '#10121f');

    // Two wrought-iron brazier pedestals flanking the gate (at x = 236 and x = 324)
    for (const bx of [234, 326]) {
      rect(ctx, bx - 5, 172, 10, 28, '#070810');
      rect(ctx, bx - 4, 174, 8, 5, '#3d3556');
      rect(ctx, bx - 3, 174, 6, 1, '#7c86a2');
      rect(ctx, bx - 2, 179, 4, 17, '#252838');
      rect(ctx, bx - 4, 196, 8, 4, '#3d3556');
    }

    // 4) Wet Flagstone Courtyard (y = 200..270)
    rect(ctx, 0, 200, W, 70, '#121524');
    for (let row = 0; row < 7; row++) {
      const y = 200 + row * 10;
      const off = (row % 2) * 14;
      for (let x = -14 + off; x < W; x += 28) {
        const v = hash(x * 7 + row * 31);
        const col = v > 0.65 ? '#1e2338' : v > 0.3 ? '#181c2e' : '#141726';
        drawStoneBlock(ctx, x, y, 28, 10, col, '#2b324e', '#0c0e18');
      }
    }

    // Low stone parapet / balustrade along the left courtyard edge (x = 0..176)
    for (let x = 0; x < 176; x += 22) {
      drawStoneBlock(ctx, x, 186, 22, 14, '#1a1e30', '#2b324e', '#0c0e18');
    }
    for (let x = 8; x < 172; x += 36) {
      drawStoneBlock(ctx, x, 174, 10, 14, '#20253b', '#363f61', '#0e101c');
    }

    // 5) Sheltered Alcove / Overhang on Foreground Right (protects Campfire & Hero)
    // Back timber & stone shrine shelter (x = 348..474, y = 114..206)
    // Heavy stone corner pillars
    for (let py = 122; py < 204; py += 14) {
      drawStoneBlock(ctx, 352, py, 14, 14, '#242940', '#3a4263', '#101320');
      drawStoneBlock(ctx, 456, py, 14, 14, '#202438', '#333b59', '#0d0f1a');
    }
    // Sloped weathered shingle roof canopy keeping the rain off the campfire & hero
    rect(ctx, 342, 114, 134, 16, '#070810');
    for (let ry = 0; ry < 4; ry++) {
      const y = 104 + ry * 4;
      const xStart = 348 + (3 - ry) * 6;
      const w = 132 - (3 - ry) * 6;
      rect(ctx, xStart, y, w, 5, '#070810');
      rect(ctx, xStart + 1, y + 1, w - 2, 3, ry % 2 === 0 ? '#2f2230' : '#241a28');
      rect(ctx, xStart + 1, y + 1, w - 2, 1, '#4a3a4f');
    }
    // Timber beam under eave (lit warm from below)
    rect(ctx, 346, 120, 130, 5, '#070810');
    rect(ctx, 348, 121, 126, 3, '#452818');
    rect(ctx, 348, 123, 126, 1, '#6b4126');

    // Campfire stone ring & logs at (cx = 378, cy = 216)
    rect(ctx, 366, 212, 24, 8, '#070810');
    drawStoneBlock(ctx, 365, 213, 6, 6, '#2a2e45', '#5a4e7a', '#131522');
    drawStoneBlock(ctx, 385, 213, 6, 6, '#2a2e45', '#5a4e7a', '#131522');
    drawStoneBlock(ctx, 372, 215, 12, 5, '#25283d', '#4c5268', '#111320');
    // Charred logs
    rect(ctx, 371, 211, 14, 3, '#452818');
    rect(ctx, 373, 210, 10, 2, '#6b2208');
    rect(ctx, 375, 211, 6, 2, '#ff7b29');

    // Warm puddle bases (wet dark mirrors in courtyard)
    const puddles: Array<[number, number, number, number]> = [
      [196, 224, 48, 8],
      [268, 218, 40, 7],
      [310, 236, 56, 9],
      [112, 238, 42, 7],
      [44, 216, 34, 6],
    ];
    for (const [px, py, pw, ph] of puddles) {
      rect(ctx, px + 3, py, pw - 6, ph, '#0a0e1b');
      rect(ctx, px, py + 2, pw, ph - 4, '#0c1222');
      rect(ctx, px + 2, py + 1, pw - 4, 1, '#263459');
    }

    return c;
  }

  private seedWeather(): void {
    this.clouds.length = 0;
    for (let i = 0; i < 6; i++) {
      this.clouds.push({
        x: i * 95 + hash(i) * 40,
        y: 12 + (i % 3) * 18,
        w: 64 + Math.floor(hash(i + 11) * 54),
        h: 14 + Math.floor(hash(i + 23) * 10),
        speed: 3 + (i % 3) * 1.8,
      });
    }

    this.rain.length = 0;
    for (let i = 0; i < 150; i++) {
      const layer = (i % 3) as 0 | 1 | 2;
      this.rain.push({
        x: hash(i * 3) * (W + 100),
        y: hash(i * 5) * H,
        vx: -28 - layer * 14,
        vy: 155 + layer * 65,
        len: 4 + layer * 3,
        layer,
      });
    }
  }

  private tick = (now: number): void => {
    if (!this.visible) return;
    this.rafId = requestAnimationFrame(this.tick);

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    this.update(dt);
    this.render();
  };

  private update(dt: number): void {
    // Clouds
    for (const cl of this.clouds) {
      cl.x += cl.speed * dt;
      if (cl.x > W + 20) cl.x = -cl.w - 20;
    }

    // Distant lightning
    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningAlpha = 1;
      this.lightningTimer = 7 + hash(Math.floor(this.elapsed * 10)) * 7;
    }
    if (this.lightningAlpha > 0) {
      this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 3.8);
    }

    // Raindrops (skipping directly under sheltered overhang right side for nice detail)
    for (const r of this.rain) {
      r.x += r.vx * dt;
      r.y += r.vy * dt;

      // Ground splash line (outside roof shelter x: 344..476)
      const groundY = 204 + (hash(Math.floor(r.x)) * 58);
      if (r.y >= groundY && (r.x < 346 || r.x > 474) && r.layer >= 1 && this.splashes.length < 36) {
        if (hash(r.x + this.elapsed) > 0.7) {
          this.splashes.push({ x: Math.round(r.x), y: Math.round(groundY), age: 0, maxAge: 0.28 });
        }
        r.y = -10;
        r.x = hash(r.x + this.elapsed * 19) * (W + 90);
      } else if (r.y > H + 12 || r.x < -20) {
        r.y = -10;
        r.x = hash(r.y + this.elapsed * 31 + r.len) * (W + 90);
      }
    }

    // Splashes
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      this.splashes[i].age += dt;
      if (this.splashes[i].age >= this.splashes[i].maxAge) {
        this.splashes.splice(i, 1);
      }
    }

    // Campfire & brazier sparks
    if (this.sparks.length < 28 && Math.random() < dt * 14) {
      const roll = Math.random();
      const source: Spark['source'] = roll < 0.55 ? 'camp' : roll < 0.78 ? 'left' : 'right';
      const sx = source === 'camp' ? 378 : source === 'left' ? 234 : 326;
      const sy = source === 'camp' ? 206 : 168;
      this.sparks.push({
        x: sx + (Math.random() - 0.5) * 6,
        y: sy,
        vx: -8 + (Math.random() - 0.5) * 14,
        vy: -22 - Math.random() * 26,
        life: 0,
        maxLife: 0.8 + Math.random() * 1.1,
        source,
      });
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life += dt;
      sp.x += (sp.vx + Math.sin(this.elapsed * 5 + i) * 6) * dt;
      sp.y += sp.vy * dt;
      if (sp.life >= sp.maxLife) this.sparks.splice(i, 1);
    }

    // Smoke puffs from campfire
    if (this.smoke.length < 14 && Math.random() < dt * 4.5) {
      this.smoke.push({
        x: 377 + (Math.random() - 0.5) * 4,
        y: 196,
        vx: -6 - Math.random() * 6,
        vy: -16 - Math.random() * 10,
        life: 0,
        maxLife: 1.8 + Math.random() * 0.9,
        size: 3 + Math.floor(Math.random() * 3),
      });
    }
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const sm = this.smoke[i];
      sm.life += dt;
      sm.x += sm.vx * dt;
      sm.y += sm.vy * dt;
      if (sm.life >= sm.maxLife) this.smoke.splice(i, 1);
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const t = this.elapsed;

    // 1) Pre-baked storm sky
    ctx.drawImage(this.skyPlate, 0, 0);

    // Distant lightning flash brightening clouds & horizon
    if (this.lightningAlpha > 0.15) {
      ctx.fillStyle = this.lightningAlpha > 0.6 ? 'rgba(148, 184, 255, 0.22)' : 'rgba(110, 148, 224, 0.1)';
      ctx.fillRect(0, 0, W, 170);
    }

    // 2) Drifting storm clouds
    for (const cl of this.clouds) {
      const cx = Math.round(cl.x);
      const cy = Math.round(cl.y);
      rect(ctx, cx + 6, cy, cl.w - 12, cl.h, '#0b1021');
      rect(ctx, cx, cy + 4, cl.w, cl.h - 5, '#0d1429');
      rect(ctx, cx + 10, cy + 2, cl.w - 20, 3, this.lightningAlpha > 0.4 ? '#4f6aa3' : '#182445');
    }

    // 3) Pre-baked Crypt, Courtyard & Shelter
    ctx.drawImage(this.scenePlate, 0, 0);

    // 4) Flickering warm dithered light halos (warm vs cold contrast!)
    const flickerA = Math.sin(t * 9.3) * 2 + Math.cos(t * 14.7) * 1.5;
    const flickerB = Math.cos(t * 8.1) * 2 + Math.sin(t * 13.1) * 1.5;
    this.drawWarmLightHalo(ctx, 282, 180, 44 + flickerA, 0.24);
    this.drawWarmLightHalo(ctx, 234, 168, 26 + flickerB, 0.34);
    this.drawWarmLightHalo(ctx, 326, 168, 26 - flickerB, 0.34);
    this.drawWarmLightHalo(ctx, 378, 204, 48 + flickerA * 1.4, 0.42);

    // 5) Puddle firelight shimmer reflections
    this.drawPuddleReflections(ctx, t);

    // 6) Rising campfire smoke
    for (const sm of this.smoke) {
      const alpha = Math.max(0, 0.35 * (1 - sm.life / sm.maxLife));
      ctx.fillStyle = `rgba(38, 36, 56, ${alpha.toFixed(2)})`;
      const s = sm.size + (sm.life > 0.8 ? 2 : 0);
      ctx.fillRect(Math.round(sm.x), Math.round(sm.y), s, Math.max(2, s - 1));
    }

    // 7) Animated flames on braziers and campfire
    const frame = Math.floor(t * 10);
    this.drawFlame(ctx, 234, 173, 5, 9, frame);
    this.drawFlame(ctx, 326, 173, 5, 9, frame + 2);
    this.drawFlame(ctx, 378, 211, 9, 15, frame + 1);

    // 8) Selected Hero resting by the campfire (x = 408, y = 166)
    this.drawCampHero(ctx, this.hero, frame);

    // 9) Glowing ember sparks
    for (const sp of this.sparks) {
      const ratio = sp.life / sp.maxLife;
      ctx.fillStyle = ratio < 0.35 ? '#fff5cc' : ratio < 0.7 ? '#ffd166' : '#ff7b29';
      ctx.fillRect(Math.round(sp.x), Math.round(sp.y), 1, 1);
    }

    // 10) Multi-depth pixel rain streaks (skipping inside sheltered alcove)
    for (const r of this.rain) {
      const rx = Math.round(r.x);
      const ry = Math.round(r.y);
      // Keep rain in front of or behind shelter roof cleanly
      if (rx >= 352 && rx <= 470 && ry >= 122 && ry <= 216 && r.layer < 2) continue;

      ctx.fillStyle =
        r.layer === 0
          ? 'rgba(72, 98, 148, 0.35)'
          : r.layer === 1
            ? 'rgba(116, 148, 204, 0.52)'
            : 'rgba(168, 202, 245, 0.7)';

      // Draw crisp stepped diagonal streak (1px wide pixel steps)
      const dx = -Math.max(1, Math.round(r.len * 0.25));
      for (let s = 0; s < r.len; s++) {
        const px = rx + Math.round((dx * s) / r.len);
        const py = ry + s;
        ctx.fillRect(px, py, 1, 1);
      }
    }

    // 11) Rain splashes on flagstones & puddles
    for (const sp of this.splashes) {
      const k = sp.age / sp.maxAge;
      const spread = k < 0.5 ? 1 : 2;
      ctx.fillStyle = k < 0.5 ? '#9abce8' : '#4a6494';
      ctx.fillRect(sp.x - spread, sp.y, 1, 1);
      ctx.fillRect(sp.x + spread, sp.y, 1, 1);
      if (k < 0.4) ctx.fillRect(sp.x, sp.y - 1, 1, 1);
    }
  }

  private drawWarmLightHalo(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, strength: number): void {
    const r = Math.round(radius);
    // Soft warm glow core + fine 1px Bayer dithered edge
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > r) continue;
        const falloff = 1 - dist / r;
        const bayer = (BAYER4[(cy + dy) & 3][(cx + dx) & 3] + 0.5) / 16;
        if (falloff * 1.1 > bayer) {
          const alpha = (falloff * strength * 0.72).toFixed(2);
          ctx.fillStyle = falloff > 0.52 ? `rgba(255, 168, 66, ${alpha})` : `rgba(204, 78, 22, ${alpha})`;
          ctx.fillRect(cx + dx, cy + dy, 1, 1);
        }
      }
    }
  }

  private drawPuddleReflections(ctx: CanvasRenderingContext2D, t: number): void {
    const tick = Math.floor(t * 7);
    const glints: Array<[number, number, number, string]> = [
      [224, 226, 14, '#ff7b29'],
      [230, 228, 8, '#ffd166'],
      [278, 221, 16, '#b84411'],
      [284, 220, 10, '#ff7b29'],
      [322, 239, 18, '#ff7b29'],
      [330, 241, 10, '#ffd166'],
      [126, 241, 12, '#2d4473'],
      [54, 218, 10, '#2d4473'],
    ];
    for (let i = 0; i < glints.length; i++) {
      const [gx, gy, gw, color] = glints[i];
      ctx.fillStyle = color;
      for (let x = 0; x < gw; x += 3) {
        if ((x + tick + i) % 4 !== 0) {
          ctx.fillRect(gx + x + ((tick + i) % 2), gy + (i % 2), 2, 1);
        }
      }
    }
  }

  private drawFlame(ctx: CanvasRenderingContext2D, cx: number, baseY: number, halfW: number, height: number, frame: number): void {
    const sway = frame % 4 === 0 ? -1 : frame % 4 === 2 ? 1 : 0;
    const hMod = frame % 3 === 0 ? 1 : 0;
    const totH = height + hMod;

    for (let row = 0; row < totH; row++) {
      const t = row / totH; // 0 = base, 1 = tip
      const rowW = Math.max(1, Math.round(halfW * (1 - t * 0.85)));
      const ox = cx - rowW + Math.round(sway * t * 1.6);
      const y = baseY - row;

      ctx.fillStyle = t > 0.72 ? '#b84411' : t > 0.35 ? '#ff7b29' : '#ffd166';
      ctx.fillRect(ox, y, rowW * 2, 1);

      if (t < 0.45 && rowW > 1) {
        ctx.fillStyle = t < 0.2 ? '#fff5cc' : '#ffd166';
        ctx.fillRect(cx - Math.max(1, Math.floor(rowW * 0.5)), y, Math.max(1, rowW), 1);
      }
    }
  }

  private drawCampHero(ctx: CanvasRenderingContext2D, id: WeaponId, frame: number): void {
    const x = 406;
    const bob = frame % 6 < 3 ? 0 : 1;
    const y = 166 + bob;
    const cloakFlutter = frame % 4 < 2 ? 0 : 1;

    // Ground shadow
    rect(ctx, x + 3, 214, 22, 3, '#07050c');
    rect(ctx, x + 5, 214, 8, 2, '#3a1a12');

    if (id === 'wand') {
      // Cinder Mage: peaked pointed hood, draped mantle, tapered hem & boots, glowing ember staff
      // Pointed hood tip
      rect(ctx, x + 13, y + 3, 5, 3, '#07050c');
      rect(ctx, x + 14, y + 4, 3, 2, '#8a2b09');
      rect(ctx, x + 9, y + 5, 11, 12, '#07050c');
      rect(ctx, x + 10, y + 6, 9, 10, '#8a2b09');
      rect(ctx, x + 10, y + 6, 3, 9, '#d95718');
      rect(ctx, x + 11, y + 10, 5, 5, '#120b18');
      rect(ctx, x + 11, y + 12, 2, 1, '#ffd166');
      // Mantle shoulders & flared cloak
      rect(ctx, x + 7, y + 16, 15, 5, '#07050c');
      rect(ctx, x + 8, y + 17, 13, 4, '#9c360c');
      rect(ctx, x + 6, y + 21, 17, 17, '#07050c');
      rect(ctx, x + 7, y + 21, 15, 16, '#6b2208');
      rect(ctx, x + 7, y + 21, 5, 16, '#c84b14');
      rect(ctx, x + 7, y + 22, 2, 14, '#ff7b29');
      // Fluttering cloak tail on right
      rect(ctx, x + 21, y + 26 + cloakFlutter, 3, 12, '#07050c');
      rect(ctx, x + 21, y + 27 + cloakFlutter, 2, 10, '#451506');
      // Flared robe skirt & boots
      rect(ctx, x + 5, y + 37, 19, 6, '#07050c');
      rect(ctx, x + 6, y + 37, 17, 5, '#7a2408');
      rect(ctx, x + 6, y + 40, 17, 2, '#d99b32');
      rect(ctx, x + 9, y + 43, 4, 5, '#1d1929');
      rect(ctx, x + 16, y + 43, 4, 5, '#14111d');
      // Forearm reaching toward staff
      rect(ctx, x + 4, y + 21, 4, 4, '#07050c');
      rect(ctx, x + 4, y + 22, 3, 2, '#ff7b29');
      // Ember Staff + ornate pronged cradle
      rect(ctx, x + 2, y + 10, 3, 38, '#07050c');
      rect(ctx, x + 3, y + 11, 1, 36, '#8f5c36');
      rect(ctx, x + 0, y + 8, 7, 3, '#d99b32');
      rect(ctx, x + 1, y + 3, 5, 6, '#07050c');
      rect(ctx, x + 2, y + 4, 3, 4, '#ff7b29');
      rect(ctx, x + 2, y + 5, 2, 2, frame % 2 === 0 ? '#ffd166' : '#fff5cc');
    } else if (id === 'scattergun') {
      // Ash Marauder: wide stance boots, belt coat, layered scarf, brass goggles, scattergun
      // Wide-stance boots
      rect(ctx, x + 7, y + 36, 5, 12, '#07050c');
      rect(ctx, x + 16, y + 36, 5, 12, '#07050c');
      rect(ctx, x + 8, y + 36, 3, 11, '#2f3346');
      rect(ctx, x + 17, y + 36, 3, 11, '#1d202e');
      // Coat hem & torso
      rect(ctx, x + 6, y + 17, 16, 20, '#07050c');
      rect(ctx, x + 7, y + 18, 14, 18, '#5c1e2c');
      rect(ctx, x + 7, y + 18, 5, 17, '#9e3343');
      rect(ctx, x + 5, y + 29, 18, 7, '#07050c');
      rect(ctx, x + 6, y + 30, 16, 5, '#4a1824');
      rect(ctx, x + 7, y + 28, 14, 2, '#452818');
      rect(ctx, x + 10, y + 28, 3, 2, '#ffd166');
      // Cowl & scarf
      rect(ctx, x + 8, y + 6, 12, 12, '#07050c');
      rect(ctx, x + 9, y + 7, 10, 10, '#7a2436');
      rect(ctx, x + 9, y + 7, 4, 7, '#b33b4e');
      rect(ctx, x + 9, y + 11, 7, 3, '#d99b32');
      rect(ctx, x + 10, y + 12, 2, 1, '#ff9f45');
      rect(ctx, x + 8, y + 15, 13, 4, '#3d3556');
      rect(ctx, x + 21, y + 15 + cloakFlutter, 5, 3, '#4a4360');
      // Scattergun rested across shoulder
      rect(ctx, x + 2, y + 18, 21, 5, '#07050c');
      rect(ctx, x + 3, y + 19, 16, 3, '#4c5268');
      rect(ctx, x + 3, y + 19, 16, 1, '#9aa5c4');
      rect(ctx, x + 2, y + 19, 2, 3, '#ff7b29');
    } else {
      // Solarian Knight: rounded pauldrons, tapered waist, flowing cape, crested helm, Pyre Lance
      // Greaves & boots
      rect(ctx, x + 8, y + 35, 5, 13, '#07050c');
      rect(ctx, x + 15, y + 35, 5, 13, '#07050c');
      rect(ctx, x + 9, y + 35, 3, 12, '#4c5268');
      rect(ctx, x + 16, y + 35, 3, 12, '#2f3346');
      // Flowing cape
      rect(ctx, x + 17, y + 19, 7 + cloakFlutter, 24, '#07050c');
      rect(ctx, x + 17, y + 20, 5 + cloakFlutter, 22, '#174854');
      // Rounded pauldrons + chestplate
      rect(ctx, x + 5, y + 17, 6, 7, '#07050c');
      rect(ctx, x + 6, y + 18, 4, 5, '#b09a8e');
      rect(ctx, x + 16, y + 17, 6, 7, '#07050c');
      rect(ctx, x + 17, y + 18, 4, 5, '#4c5268');
      rect(ctx, x + 8, y + 18, 11, 18, '#07050c');
      rect(ctx, x + 9, y + 19, 9, 15, '#5c6480');
      rect(ctx, x + 9, y + 19, 4, 14, '#968078');
      rect(ctx, x + 11, y + 21, 5, 14, '#1b5b66');
      rect(ctx, x + 13, y + 21, 2, 14, '#d99b32');
      // Crested helm
      rect(ctx, x + 12, y + 2, 5, 4, '#ff7b29');
      rect(ctx, x + 13, y + 1, 3, 3, '#ffd166');
      rect(ctx, x + 8, y + 6, 12, 12, '#07050c');
      rect(ctx, x + 9, y + 7, 10, 10, '#66708c');
      rect(ctx, x + 9, y + 7, 4, 9, '#b09a8e');
      rect(ctx, x + 10, y + 11, 6, 2, '#110d1b');
      rect(ctx, x + 10, y + 11, 5, 1, '#4deeea');
      // Pyre Lance
      rect(ctx, x + 2, y + 2, 4, 46, '#07050c');
      rect(ctx, x + 3, y + 3, 2, 11, '#ffd166');
      rect(ctx, x + 3, y + 3, 1, 9, '#fff5cc');
      rect(ctx, x + 3, y + 14, 2, 33, '#5c6480');
      rect(ctx, x + 1, y + 13, 6, 2, '#d99b32');
    }
  }
}
