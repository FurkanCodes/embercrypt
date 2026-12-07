/**
 * Procedural pixel-art UI chrome: 9-slice stone/iron/ember borders, keycaps,
 * sockets, small UI icons, and the animated pixel-art EMBERCRYPT title emblem.
 * 100% coded on offscreen canvases — zero external images.
 */

class MiniPx {
  public readonly canvas = document.createElement('canvas');
  public readonly ctx: CanvasRenderingContext2D;

  constructor(
    public readonly w: number,
    public readonly h: number
  ) {
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
  }

  public rect(x: number, y: number, w: number, h: number, color: string): this {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, y, w, h);
    return this;
  }

  public p(x: number, y: number, color: string): this {
    return this.rect(x, y, 1, 1, color);
  }

  public toUrl(): string {
    return `url("${this.canvas.toDataURL('image/png')}")`;
  }
}

function drawNineSliceFrame(
  size: number,
  opts: {
    outer: string;
    hiTop: string;
    hiInner: string;
    shadeBot: string;
    fill: string;
    fillTop?: string;
    cornerMetal: string;
    cornerHi: string;
    rivet: string;
    rune?: string;
    cursed?: boolean;
    skill?: boolean;
  }
): string {
  const g = new MiniPx(size, size);
  const s = size;
  // Base dark outline (clipped 1px chamfer at corners)
  g.rect(1, 0, s - 2, s, opts.outer);
  g.rect(0, 1, s, s - 2, opts.outer);

  // Outer bevel ring
  g.rect(2, 1, s - 4, s - 2, opts.shadeBot);
  g.rect(1, 2, s - 2, s - 4, opts.shadeBot);
  // Top & left highlight
  g.rect(2, 1, s - 4, 1, opts.hiTop);
  g.rect(1, 2, 1, s - 4, opts.hiTop);
  // Inner rim
  g.rect(2, 2, s - 4, 1, opts.hiInner);
  g.rect(2, 2, 1, s - 4, opts.hiInner);

  // Fill body
  g.rect(3, 3, s - 6, s - 6, opts.fill);
  if (opts.fillTop) {
    g.rect(3, 3, s - 6, 3, opts.fillTop);
  }

  // Carved corner brackets (L-shaped iron/brass plates)
  const drawCorner = (cx: number, cy: number, dx: number, dy: number): void => {
    for (let i = 0; i < 4; i++) {
      g.p(cx + dx * i, cy, opts.cornerMetal);
      g.p(cx, cy + dy * i, opts.cornerMetal);
    }
    g.p(cx + dx, cy + dy, opts.cornerMetal);
    g.p(cx + dx * 2, cy + dy, opts.rivet);
    g.p(cx, cy, opts.cornerHi);
    g.p(cx + dx, cy, opts.cornerHi);
    g.p(cx, cy + dy, opts.cornerHi);
    if (opts.rune) {
      g.p(cx + dx * 2, cy + dy * 2, opts.rune);
    }
  };

  drawCorner(1, 1, 1, 1);
  drawCorner(s - 2, 1, -1, 1);
  drawCorner(1, s - 2, 1, -1);
  drawCorner(s - 2, s - 2, -1, -1);

  if (opts.cursed) {
    // Jagged blood-crimson cracks etched into the border
    g.p(Math.floor(s / 2) - 1, 1, '#e83b5b');
    g.p(Math.floor(s / 2), 2, '#e83b5b');
    g.p(Math.floor(s / 2) + 1, 3, '#8a1b36');
    g.p(1, Math.floor(s / 2), '#e83b5b');
    g.p(2, Math.floor(s / 2) + 1, '#8a1b36');
    g.p(s - 2, Math.floor(s / 2) - 1, '#e83b5b');
    g.p(s - 3, Math.floor(s / 2), '#8a1b36');
  }

  if (opts.skill) {
    // Subtle arcane crystal glints at mid-edges
    const mid = Math.floor(s / 2);
    g.p(mid, 1, '#9dfff0');
    g.p(mid - 1, 1, '#4deeea');
    g.p(mid + 1, 1, '#4deeea');
    g.p(mid, s - 2, '#4deeea');
  }

  return g.toUrl();
}

function drawNineSliceButton(
  size: number,
  opts: {
    outer: string;
    top: string;
    mid: string;
    bot: string;
    hi: string;
    edge: string;
    rivet: string;
  }
): string {
  const g = new MiniPx(size, size);
  const s = size;
  g.rect(1, 0, s - 2, s, opts.outer);
  g.rect(0, 1, s, s - 2, opts.outer);

  g.rect(1, 1, s - 2, s - 2, opts.edge);
  g.rect(2, 2, s - 4, s - 4, opts.mid);
  g.rect(2, 2, s - 4, 2, opts.top);
  g.rect(2, s - 4, s - 4, 2, opts.bot);
  g.rect(2, 2, s - 4, 1, opts.hi);

  // Corner rivets
  g.p(2, 2, opts.rivet);
  g.p(s - 3, 2, opts.rivet);
  g.p(2, s - 3, opts.rivet);
  g.p(s - 3, s - 3, opts.rivet);
  return g.toUrl();
}

function drawKeycap(): string {
  const g = new MiniPx(12, 12);
  g.rect(1, 0, 10, 12, '#07050c');
  g.rect(0, 1, 12, 10, '#07050c');
  g.rect(1, 1, 10, 10, '#2e2744');
  g.rect(2, 1, 8, 1, '#8578aa');
  g.rect(1, 2, 1, 7, '#645987');
  g.rect(2, 2, 8, 7, '#191429');
  g.rect(2, 9, 8, 2, '#0e0b18');
  return g.toUrl();
}

function drawSocket(filled: boolean): string {
  const g = new MiniPx(16, 16);
  // Octagonal dark rim
  g.rect(4, 0, 8, 16, '#07050c');
  g.rect(2, 1, 12, 14, '#07050c');
  g.rect(1, 2, 14, 12, '#07050c');
  g.rect(0, 4, 16, 8, '#07050c');

  const rim = filled ? '#d99b32' : '#4c5268';
  const hi = filled ? '#ffd166' : '#8578aa';
  const dark = filled ? '#6b2208' : '#251f3b';
  g.rect(4, 1, 8, 14, rim);
  g.rect(2, 2, 12, 12, rim);
  g.rect(1, 4, 14, 8, rim);
  g.rect(4, 1, 8, 1, hi);
  g.rect(2, 2, 2, 2, hi);
  g.rect(4, 14, 8, 1, dark);

  // Inner well
  g.rect(4, 3, 8, 10, '#090710');
  g.rect(3, 4, 10, 8, '#090710');
  g.rect(5, 4, 6, 8, filled ? '#1b1326' : '#120e1c');
  if (!filled) {
    // Etched cross inside empty socket
    g.p(7, 7, '#2a223f');
    g.p(8, 7, '#2a223f');
    g.p(7, 8, '#2a223f');
    g.p(8, 8, '#2a223f');
  }
  return g.toUrl();
}

let initialized = false;

/** Generates all pixel-art 9-slice textures and exposes them as CSS variables. */
export function initPixelChrome(): void {
  if (initialized) return;
  initialized = true;
  const root = document.documentElement.style;

  // Panels (24x24, border-image-slice: 8)
  root.setProperty(
    '--ec-px-panel',
    drawNineSliceFrame(24, {
      outer: '#07050c',
      hiTop: '#6b608e',
      hiInner: '#352d52',
      shadeBot: '#1b152b',
      fill: 'rgba(14, 11, 24, 0.94)',
      fillTop: 'rgba(26, 21, 42, 0.95)',
      cornerMetal: '#5a4e7a',
      cornerHi: '#9d92b6',
      rivet: '#ffd166',
    })
  );

  root.setProperty(
    '--ec-px-panel-altar',
    drawNineSliceFrame(24, {
      outer: '#07050c',
      hiTop: '#7a5248',
      hiInner: '#3a2730',
      shadeBot: '#1b121c',
      fill: 'rgba(15, 11, 22, 0.94)',
      fillTop: 'rgba(34, 21, 28, 0.95)',
      cornerMetal: '#6b4238',
      cornerHi: '#d99b32',
      rivet: '#ff9f45',
      rune: '#ff7b29',
    })
  );

  // Cards (18x18, border-image-slice: 6)
  root.setProperty(
    '--ec-px-card',
    drawNineSliceFrame(18, {
      outer: '#07050c',
      hiTop: '#5b507c',
      hiInner: '#2e2744',
      shadeBot: '#161124',
      fill: 'rgba(22, 17, 36, 0.96)',
      fillTop: 'rgba(31, 25, 49, 0.96)',
      cornerMetal: '#4c4469',
      cornerHi: '#8578aa',
      rivet: '#d99b32',
    })
  );

  root.setProperty(
    '--ec-px-card-hover',
    drawNineSliceFrame(18, {
      outer: '#07050c',
      hiTop: '#ff9f45',
      hiInner: '#8d4316',
      shadeBot: '#291514',
      fill: 'rgba(38, 22, 26, 0.97)',
      fillTop: 'rgba(54, 30, 26, 0.97)',
      cornerMetal: '#b84411',
      cornerHi: '#ffd166',
      rivet: '#fff2c6',
    })
  );

  root.setProperty(
    '--ec-px-card-selected',
    drawNineSliceFrame(18, {
      outer: '#07050c',
      hiTop: '#ffd166',
      hiInner: '#a86919',
      shadeBot: '#382214',
      fill: 'rgba(46, 26, 24, 0.98)',
      fillTop: 'rgba(66, 36, 25, 0.98)',
      cornerMetal: '#d99b32',
      cornerHi: '#fff2c6',
      rivet: '#ff7b29',
    })
  );

  // Tarot / Stone Relic Draft Cards (24x24, border-image-slice: 8)
  root.setProperty(
    '--ec-px-relic-normal',
    drawNineSliceFrame(24, {
      outer: '#07050c',
      hiTop: '#d99b32',
      hiInner: '#6b4818',
      shadeBot: '#251a18',
      fill: 'rgba(22, 17, 32, 0.97)',
      fillTop: 'rgba(42, 30, 34, 0.97)',
      cornerMetal: '#b87b22',
      cornerHi: '#ffd166',
      rivet: '#fff2c6',
      rune: '#ff7b29',
    })
  );

  root.setProperty(
    '--ec-px-relic-skill',
    drawNineSliceFrame(24, {
      outer: '#07050c',
      hiTop: '#4deeea',
      hiInner: '#218588',
      shadeBot: '#122430',
      fill: 'rgba(13, 22, 32, 0.97)',
      fillTop: 'rgba(20, 42, 54, 0.97)',
      cornerMetal: '#218588',
      cornerHi: '#9dfff0',
      rivet: '#4deeea',
      rune: '#4deeea',
      skill: true,
    })
  );

  root.setProperty(
    '--ec-px-relic-cursed',
    drawNineSliceFrame(24, {
      outer: '#07050c',
      hiTop: '#e83b5b',
      hiInner: '#6b1a2e',
      shadeBot: '#240b15',
      fill: 'rgba(24, 11, 20, 0.97)',
      fillTop: 'rgba(48, 14, 28, 0.97)',
      cornerMetal: '#8a1b36',
      cornerHi: '#ff7b93',
      rivet: '#e83b5b',
      rune: '#e83b5b',
      cursed: true,
    })
  );

  // Buttons (18x18, border-image-slice: 6)
  root.setProperty(
    '--ec-px-btn-primary',
    drawNineSliceButton(18, {
      outer: '#07050c',
      top: '#ffaa44',
      mid: '#e06b1c',
      bot: '#9c360c',
      hi: '#ffe599',
      edge: '#ffd166',
      rivet: '#fff4cc',
    })
  );
  root.setProperty(
    '--ec-px-btn-primary-hover',
    drawNineSliceButton(18, {
      outer: '#07050c',
      top: '#ffd166',
      mid: '#ff8528',
      bot: '#b84411',
      hi: '#fff9e6',
      edge: '#fff2c6',
      rivet: '#ffffff',
    })
  );
  root.setProperty(
    '--ec-px-btn-primary-active',
    drawNineSliceButton(18, {
      outer: '#07050c',
      top: '#c45614',
      mid: '#b04210',
      bot: '#782607',
      hi: '#ff9f45',
      edge: '#d99b32',
      rivet: '#ffd166',
    })
  );

  root.setProperty(
    '--ec-px-btn-secondary',
    drawNineSliceButton(18, {
      outer: '#07050c',
      top: '#2e2744',
      mid: '#201a32',
      bot: '#130f20',
      hi: '#6d6194',
      edge: '#4b416b',
      rivet: '#d99b32',
    })
  );
  root.setProperty(
    '--ec-px-btn-secondary-hover',
    drawNineSliceButton(18, {
      outer: '#07050c',
      top: '#472d32',
      mid: '#2b1c26',
      bot: '#19101a',
      hi: '#ffd166',
      edge: '#d99b32',
      rivet: '#fff2c6',
    })
  );
  root.setProperty(
    '--ec-px-btn-secondary-active',
    drawNineSliceButton(18, {
      outer: '#07050c',
      top: '#181426',
      mid: '#141020',
      bot: '#0c0914',
      hi: '#5a4e7a',
      edge: '#3d3556',
      rivet: '#8d611a',
    })
  );

  root.setProperty(
    '--ec-px-btn-ghost',
    drawNineSliceButton(18, {
      outer: '#07050c',
      top: '#221c33',
      mid: '#171324',
      bot: '#0f0c18',
      hi: '#4f456e',
      edge: '#383052',
      rivet: '#8578aa',
    })
  );
  root.setProperty(
    '--ec-px-btn-danger',
    drawNineSliceButton(18, {
      outer: '#07050c',
      top: '#631d32',
      mid: '#441323',
      bot: '#290a15',
      hi: '#e83b5b',
      edge: '#9c2a3c',
      rivet: '#ff8da1',
    })
  );

  root.setProperty('--ec-px-keycap', drawKeycap());
  root.setProperty('--ec-px-socket-empty', drawSocket(false));
  root.setProperty('--ec-px-socket-filled', drawSocket(true));
}

export type PixelUiIconKind = 'coin' | 'shard' | 'flame' | 'lock' | 'check';

const iconCache = new Map<PixelUiIconKind, HTMLCanvasElement>();

/** Small crisp coded pixel icons for wallet pills, indicators, and menu cursors. */
export function getPixelUiIcon(kind: PixelUiIconKind): HTMLCanvasElement {
  const cached = iconCache.get(kind);
  if (cached) return cached;

  const g = new MiniPx(10, 10);
  if (kind === 'coin') {
    g.rect(3, 1, 4, 8, '#07050c');
    g.rect(2, 2, 6, 6, '#07050c');
    g.rect(3, 2, 4, 6, '#d99b32');
    g.rect(2, 3, 6, 4, '#d99b32');
    g.rect(3, 2, 3, 2, '#ffd166');
    g.p(4, 2, '#fff2c6');
    g.rect(4, 4, 2, 2, '#8d611a');
  } else if (kind === 'shard') {
    g.p(5, 0, '#07050c');
    g.rect(4, 1, 3, 2, '#07050c');
    g.rect(3, 3, 5, 4, '#07050c');
    g.rect(4, 7, 3, 2, '#07050c');
    g.p(5, 9, '#07050c');
    g.p(5, 1, '#fff2c6');
    g.rect(4, 2, 2, 5, '#ff7b29');
    g.p(4, 3, '#ffd166');
    g.p(5, 3, '#fff2c6');
    g.p(6, 4, '#b84411');
    g.p(5, 7, '#ff7b29');
  } else if (kind === 'flame') {
    g.p(4, 1, '#ffd166');
    g.rect(3, 2, 3, 2, '#ff9f45');
    g.rect(2, 4, 5, 3, '#ff7b29');
    g.rect(3, 7, 3, 2, '#b84411');
    g.p(4, 4, '#fff2c6');
    g.rect(3, 5, 2, 2, '#ffd166');
  } else if (kind === 'lock') {
    g.rect(3, 1, 4, 4, '#8578aa');
    g.rect(4, 2, 2, 3, '#07050c');
    g.rect(2, 4, 6, 5, '#4c5268');
    g.rect(3, 5, 4, 3, '#251f3b');
    g.p(4, 6, '#ffd166');
  } else if (kind === 'check') {
    g.p(8, 2, '#4deeea');
    g.p(7, 3, '#4deeea');
    g.p(6, 4, '#4deeea');
    g.p(5, 5, '#9dfff0');
    g.p(4, 6, '#9dfff0');
    g.p(3, 5, '#4deeea');
    g.p(2, 4, '#4deeea');
  }

  iconCache.set(kind, g.canvas);
  return g.canvas;
}

export function clonePixelIcon(kind: PixelUiIconKind, cls = 'px-ui-icon'): HTMLCanvasElement {
  const src = getPixelUiIcon(kind);
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  c.className = cls;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0);
  return c;
}

// 9px-tall sculpted serif pixel lettering for EMBERCRYPT wordmark
const TITLE_LETTERS: Record<string, string[]> = {
  E: [
    '#######',
    ' ##  ##',
    ' ##    ',
    ' ####  ',
    ' ##    ',
    ' ##  ##',
    '#######',
  ],
  M: [
    '##   ##',
    '### ###',
    '#######',
    '## # ##',
    '##   ##',
    '##   ##',
    '##   ##',
  ],
  B: [
    '###### ',
    ' ##  ##',
    ' ##  ##',
    ' ##### ',
    ' ##  ##',
    ' ##  ##',
    '###### ',
  ],
  R: [
    '###### ',
    ' ##  ##',
    ' ##  ##',
    ' ##### ',
    ' ## ## ',
    ' ##  ##',
    '##   ##',
  ],
  C: [
    ' ##### ',
    '##   ##',
    '##     ',
    '##     ',
    '##     ',
    '##   ##',
    ' ##### ',
  ],
  Y: [
    '##   ##',
    '##   ##',
    ' ## ## ',
    '  ###  ',
    '   ##  ',
    '   ##  ',
    '  #### ',
  ],
  P: [
    '###### ',
    ' ##  ##',
    ' ##  ##',
    ' ##### ',
    ' ##    ',
    ' ##    ',
    '####   ',
  ],
  T: [
    '#######',
    '#  ## #',
    '   ##  ',
    '   ##  ',
    '   ##  ',
    '   ##  ',
    '  #### ',
  ],
};

const WORD = 'EMBERCRYPT';
const LOGO_W = 148;
const LOGO_H = 44;

function buildStaticTitleBase(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = LOGO_W;
  c.height = LOGO_H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Compute total text width (each letter 7px + 2px gap, except tight pairs)
  const letterW = 7;
  const gap = 2;
  const totalW = WORD.length * letterW + (WORD.length - 1) * gap; // 88px
  const startX = Math.floor((LOGO_W - totalW) / 2);
  const startY = 21;

  // Row color ramp from top to bottom of the carved letters
  const rowColors = ['#fff5cc', '#ffe38e', '#ffd166', '#f2a134', '#e07222', '#b84411', '#8a2b09'];

  // 1) Dark obsidian drop shadow + outline
  ctx.fillStyle = '#07050c';
  for (let i = 0; i < WORD.length; i++) {
    const rows = TITLE_LETTERS[WORD[i]];
    const ox = startX + i * (letterW + gap);
    for (let r = 0; r < rows.length; r++) {
      for (let col = 0; col < rows[r].length; col++) {
        if (rows[r][col] !== '#') continue;
        const px = ox + col;
        const py = startY + r;
        ctx.fillRect(px - 1, py - 1, 3, 3);
        ctx.fillRect(px, py + 1, 2, 2);
      }
    }
  }

  // 2) Lit carved gold/ember fill
  for (let i = 0; i < WORD.length; i++) {
    const rows = TITLE_LETTERS[WORD[i]];
    const ox = startX + i * (letterW + gap);
    for (let r = 0; r < rows.length; r++) {
      ctx.fillStyle = rowColors[r];
      for (let col = 0; col < rows[r].length; col++) {
        if (rows[r][col] === '#') {
          ctx.fillRect(ox + col, startY + r, 1, 1);
        }
      }
    }
  }

  // 3) Ornamental iron & brass underline bar with center diamond
  const barY = 33;
  ctx.fillStyle = '#07050c';
  ctx.fillRect(startX - 4, barY - 1, totalW + 8, 4);
  ctx.fillStyle = '#5a4e7a';
  ctx.fillRect(startX - 2, barY, totalW + 4, 2);
  ctx.fillStyle = '#d99b32';
  ctx.fillRect(startX + 10, barY, totalW - 20, 1);
  // Center diamond jewel
  const mid = Math.floor(LOGO_W / 2);
  ctx.fillStyle = '#07050c';
  ctx.fillRect(mid - 3, barY - 2, 6, 5);
  ctx.fillStyle = '#ff7b29';
  ctx.fillRect(mid - 2, barY - 1, 4, 3);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(mid - 1, barY - 1, 2, 2);
  ctx.fillStyle = '#fff5cc';
  ctx.fillRect(mid - 1, barY - 1, 1, 1);

  // 4) Iron brazier pedestal for the animated crest flame above
  const cx = Math.floor(LOGO_W / 2);
  ctx.fillStyle = '#07050c';
  ctx.fillRect(cx - 10, 13, 20, 5);
  ctx.fillStyle = '#3d3556';
  ctx.fillRect(cx - 8, 14, 16, 2);
  ctx.fillStyle = '#8578aa';
  ctx.fillRect(cx - 7, 14, 14, 1);
  ctx.fillStyle = '#d99b32';
  ctx.fillRect(cx - 9, 14, 2, 2);
  ctx.fillRect(cx + 7, 14, 2, 2);

  return c;
}

/**
 * Renders the pixel-art EMBERCRYPT logo canvas with a flickering ember crest
 * and rising sparks. Cleans up its animation loop via `onCleanup`.
 */
export function createPixelTitleLogo(onCleanup?: (fn: () => void) => void): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ec-title-emblem';

  const canvas = document.createElement('canvas');
  canvas.width = LOGO_W;
  canvas.height = LOGO_H;
  canvas.className = 'ec-title-pixel-logo';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'EMBERCRYPT');
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const base = buildStaticTitleBase();
  const sparks: Array<{ x: number; y: number; vy: number; vx: number; life: number }> = [];
  let raf = 0;
  let lastDraw = 0;
  let tick = 0;

  const drawFrame = (now: number): void => {
    raf = requestAnimationFrame(drawFrame);
    if (now - lastDraw < 90) return; // ~11 fps crisp pixel flame cadence
    lastDraw = now;
    tick++;

    ctx.clearRect(0, 0, LOGO_W, LOGO_H);
    ctx.drawImage(base, 0, 0);

    // Animated pixel crest flame sitting in the iron brazier above the wordmark
    const cx = Math.floor(LOGO_W / 2);
    const sway = tick % 4 === 0 ? -1 : tick % 4 === 2 ? 1 : 0;
    const hBoost = tick % 3 === 0 ? 1 : 0;

    // Outer deep orange flame
    ctx.fillStyle = '#b84411';
    ctx.fillRect(cx - 5, 11, 10, 3);
    ctx.fillRect(cx - 4, 8, 8, 3);
    ctx.fillRect(cx - 2 + sway, 5 - hBoost, 4, 3 + hBoost);
    ctx.fillRect(cx - 1 + sway, 3 - hBoost, 2, 2);

    // Mid bright ember
    ctx.fillStyle = '#ff7b29';
    ctx.fillRect(cx - 4, 11, 8, 3);
    ctx.fillRect(cx - 3, 9, 6, 2);
    ctx.fillRect(cx - 1 + sway, 6 - hBoost, 3, 3);

    // Gold core
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(cx - 2, 11, 4, 3);
    ctx.fillRect(cx - 1, 9, 2, 2);
    ctx.fillStyle = '#fff5cc';
    ctx.fillRect(cx - 1, 12, 2, 2);

    // Side ember wing flares
    const wingY = 12 + (tick % 2);
    ctx.fillStyle = '#ff7b29';
    ctx.fillRect(cx - 14, wingY, 3, 1);
    ctx.fillRect(cx + 11, wingY, 3, 1);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(cx - 12, wingY, 1, 1);
    ctx.fillRect(cx + 11, wingY, 1, 1);

    // Spawn and step rising pixel sparks
    if (tick % 3 === 0 && sparks.length < 8) {
      sparks.push({
        x: cx - 5 + ((tick * 7) % 11),
        y: 8,
        vy: -1,
        vx: (tick % 3) - 1,
        life: 6 + (tick % 4),
      });
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.x += sp.vx * (tick % 2);
      sp.y += sp.vy;
      sp.life--;
      if (sp.life <= 0 || sp.y < 0) {
        sparks.splice(i, 1);
        continue;
      }
      ctx.fillStyle = sp.life > 4 ? '#ffd166' : '#ff7b29';
      ctx.fillRect(Math.round(sp.x), Math.round(sp.y), 1, 1);
    }
  };

  raf = requestAnimationFrame(drawFrame);
  onCleanup?.(() => cancelAnimationFrame(raf));

  wrap.appendChild(canvas);
  return wrap;
}
