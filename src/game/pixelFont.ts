// Crisp 5x7 hard-edged bitmap font rasterised with integer fillRect, cached per string

const GLYPHS: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00100', '00100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '[': ['01110', '01000', '01000', '01000', '01000', '01000', '01110'],
  ']': ['01110', '00010', '00010', '00010', '00010', '00010', '01110'],
  '(': ['00100', '01000', '01000', '01000', '01000', '01000', '00100'],
  ')': ['00100', '00010', '00010', '00010', '00010', '00010', '00100'],
  '·': ['00000', '00000', '00000', '00100', '00000', '00000', '00000'],
  ',': ['00000', '00000', '00000', '00000', '00100', '00100', '01000'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '?': ['01110', '10001', '00010', '00100', '00100', '00000', '00100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

export interface PixelTextOptions {
  align?: 'left' | 'center' | 'right';
  scale?: number;
  shadowColor?: string | null;
}

export function measurePixelText(text: string, scale = 1): number {
  if (!text) return 0;
  return (text.length * 6 - 1) * scale;
}

/**
 * Rendered strings, keyed by text/colours/scale. Drawing a glyph costs up to 35
 * fillRect calls per pass, and the HUD and world labels redraw every frame, so
 * each distinct string is rasterised once and then blitted with one drawImage.
 */
const textCache = new Map<string, HTMLCanvasElement>();
const TEXT_CACHE_LIMIT = 400;

function rasterizeText(upper: string, color: string, shadow: string | null, scale: number): HTMLCanvasElement {
  const key = `${scale}|${color}|${shadow ?? ''}|${upper}`;
  const hit = textCache.get(key);
  if (hit) return hit;

  if (textCache.size >= TEXT_CACHE_LIMIT) textCache.clear();
  const w = Math.max(1, measurePixelText(upper, scale) + (shadow ? scale : 0));
  const h = 7 * scale + (shadow ? scale : 0);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const renderPass = (ox: number, oy: number, fill: string) => {
    ctx.fillStyle = fill;
    let cx = ox;
    for (let i = 0; i < upper.length; i++) {
      const glyph = GLYPHS[upper[i]] ?? GLYPHS[' '];
      for (let row = 0; row < 7; row++) {
        const line = glyph[row];
        for (let col = 0; col < 5; col++) {
          if (line[col] === '1') {
            ctx.fillRect(cx + col * scale, oy + row * scale, scale, scale);
          }
        }
      }
      cx += 6 * scale;
    }
  };

  if (shadow) renderPass(scale, scale, shadow);
  renderPass(0, 0, color);
  textCache.set(key, canvas);
  return canvas;
}

export function drawPixelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  opts?: PixelTextOptions
): void {
  if (!text) return;
  const upper = text.toUpperCase();
  const scale = Math.max(1, Math.round(opts?.scale ?? 1));
  const align = opts?.align ?? 'left';
  const shadow = opts?.shadowColor === undefined ? '#090710' : opts.shadowColor;

  const totalW = measurePixelText(upper, scale);
  let startX = Math.round(x);
  if (align === 'center') startX = Math.round(x - totalW / 2);
  else if (align === 'right') startX = Math.round(x - totalW);
  const startY = Math.round(y);

  // Integer position, 1:1 size: the blit is pixel-identical to the old fillRect path.
  ctx.drawImage(rasterizeText(upper, color, shadow, scale), startX, startY);
}
