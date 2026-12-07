import fs from 'node:fs';
import path from 'node:path';
import opentype from 'opentype.js';

const PX = 100; // 100 font units per pixel in 1000 UPM

/**
 * Each glyph is an array of strings from top to bottom.
 * Baseline is at row index `capRows - 1` (default 7 rows above baseline: indices 0..6,
 * plus optional descender rows below baseline).
 * Standard cap height = 7 rows (y = 700 down to 0).
 * Standard x-height = 5 rows (y = 500 down to 0).
 * Descenders extend 2 rows below baseline (y = 0 down to -200).
 */
const GLYPHS = {
  // Space
  ' ': { w: 4, rows: [] },

  // Uppercase (7 rows tall, baseline at bottom of row 6)
  A: { rows: [' ### ', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'] },
  B: { rows: ['#### ', '#   #', '#   #', '#### ', '#   #', '#   #', '#### '] },
  C: { rows: [' ### ', '#   #', '#    ', '#    ', '#    ', '#   #', ' ### '] },
  D: { rows: ['#### ', '#   #', '#   #', '#   #', '#   #', '#   #', '#### '] },
  E: { rows: ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#####'] },
  F: { rows: ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#    '] },
  G: { rows: [' ### ', '#   #', '#    ', '# ###', '#   #', '#   #', ' ### '] },
  H: { rows: ['#   #', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'] },
  I: { rows: ['###', ' # ', ' # ', ' # ', ' # ', ' # ', '###'] },
  J: { rows: ['  ###', '   # ', '   # ', '   # ', '#  # ', '#  # ', ' ##  '] },
  K: { rows: ['#   #', '#  # ', '# #  ', '##   ', '# #  ', '#  # ', '#   #'] },
  L: { rows: ['#    ', '#    ', '#    ', '#    ', '#    ', '#    ', '#####'] },
  M: { rows: ['#   #', '## ##', '# # #', '# # #', '#   #', '#   #', '#   #'] },
  N: { rows: ['#   #', '##  #', '# # #', '#  ##', '#   #', '#   #', '#   #'] },
  O: { rows: [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '] },
  P: { rows: ['#### ', '#   #', '#   #', '#### ', '#    ', '#    ', '#    '] },
  Q: { rows: [' ### ', '#   #', '#   #', '#   #', '# # #', '#  # ', ' ## #'] },
  R: { rows: ['#### ', '#   #', '#   #', '#### ', '# #  ', '#  # ', '#   #'] },
  S: { rows: [' ####', '#    ', '#    ', ' ### ', '    #', '    #', '#### '] },
  T: { rows: ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  '] },
  U: { rows: ['#   #', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '] },
  V: { rows: ['#   #', '#   #', '#   #', '#   #', '#   #', ' # # ', '  #  '] },
  W: { rows: ['#   #', '#   #', '#   #', '# # #', '# # #', '## ##', '#   #'] },
  X: { rows: ['#   #', '#   #', ' # # ', '  #  ', ' # # ', '#   #', '#   #'] },
  Y: { rows: ['#   #', '#   #', ' # # ', '  #  ', '  #  ', '  #  ', '  #  '] },
  Z: { rows: ['#####', '    #', '   # ', '  #  ', ' #   ', '#    ', '#####'] },

  // Lowercase (7 rows above baseline, +2 descender rows via desc: 2)
  a: { rows: ['     ', '     ', ' ### ', '    #', ' ####', '#   #', ' ####'] },
  b: { rows: ['#    ', '#    ', '#### ', '#   #', '#   #', '#   #', '#### '] },
  c: { rows: ['     ', '     ', ' ### ', '#    ', '#    ', '#    ', ' ### '] },
  d: { rows: ['    #', '    #', ' ####', '#   #', '#   #', '#   #', ' ####'] },
  e: { rows: ['     ', '     ', ' ### ', '#   #', '#####', '#    ', ' ### '] },
  f: { rows: ['  ## ', ' #   ', '#### ', ' #   ', ' #   ', ' #   ', ' #   '] },
  g: { desc: 2, rows: ['     ', '     ', ' ####', '#   #', '#   #', '#   #', ' ####', '    #', ' ### '] },
  h: { rows: ['#    ', '#    ', '#### ', '#   #', '#   #', '#   #', '#   #'] },
  i: { rows: [' # ', '   ', '## ', ' # ', ' # ', ' # ', '###'] },
  j: { desc: 2, rows: ['  # ', '    ', '  # ', '  # ', '  # ', '  # ', '  # ', '# # ', ' #  '] },
  k: { rows: ['#    ', '#    ', '#  # ', '# #  ', '##   ', '# #  ', '#  # '] },
  l: { rows: ['## ', ' # ', ' # ', ' # ', ' # ', ' # ', '###'] },
  m: { rows: ['     ', '     ', '## # ', '# # #', '# # #', '#   #', '#   #'] },
  n: { rows: ['     ', '     ', '#### ', '#   #', '#   #', '#   #', '#   #'] },
  o: { rows: ['     ', '     ', ' ### ', '#   #', '#   #', '#   #', ' ### '] },
  p: { desc: 2, rows: ['     ', '     ', '#### ', '#   #', '#   #', '#   #', '#### ', '#    ', '#    '] },
  q: { desc: 2, rows: ['     ', '     ', ' ####', '#   #', '#   #', '#   #', ' ####', '    #', '    #'] },
  r: { rows: ['     ', '     ', '# ## ', '##  #', '#    ', '#    ', '#    '] },
  s: { rows: ['     ', '     ', ' ####', '#    ', ' ### ', '    #', '#### '] },
  t: { rows: [' #   ', ' #   ', '#### ', ' #   ', ' #   ', ' #  #', '  ## '] },
  u: { rows: ['     ', '     ', '#   #', '#   #', '#   #', '#  ##', ' ## #'] },
  v: { rows: ['     ', '     ', '#   #', '#   #', '#   #', ' # # ', '  #  '] },
  w: { rows: ['     ', '     ', '#   #', '#   #', '# # #', '# # #', ' # # '] },
  x: { rows: ['     ', '     ', '#   #', ' # # ', '  #  ', ' # # ', '#   #'] },
  y: { desc: 2, rows: ['     ', '     ', '#   #', '#   #', '#   #', '#   #', ' ####', '    #', ' ### '] },
  z: { rows: ['     ', '     ', '#####', '   # ', '  #  ', ' #   ', '#####'] },

  // Digits
  '0': { rows: [' ### ', '#  ##', '# # #', '# # #', '##  #', '#   #', ' ### '] },
  '1': { rows: ['  # ', ' ## ', '  # ', '  # ', '  # ', '  # ', ' ###'] },
  '2': { rows: [' ### ', '#   #', '    #', '  ## ', ' #   ', '#    ', '#####'] },
  '3': { rows: ['#### ', '    #', '    #', ' ### ', '    #', '    #', '#### '] },
  '4': { rows: ['#   #', '#   #', '#   #', '#####', '    #', '    #', '    #'] },
  '5': { rows: ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '] },
  '6': { rows: [' ### ', '#    ', '#    ', '#### ', '#   #', '#   #', ' ### '] },
  '7': { rows: ['#####', '    #', '   # ', '  #  ', '  #  ', '  #  ', '  #  '] },
  '8': { rows: [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '] },
  '9': { rows: [' ### ', '#   #', '#   #', ' ####', '    #', '    #', ' ### '] },

  // Punctuation & Symbols
  '.': { rows: ['  ', '  ', '  ', '  ', '  ', '##', '##'] },
  ',': { desc: 2, rows: ['  ', '  ', '  ', '  ', '  ', '##', '##', ' #', '# '] },
  ':': { rows: ['  ', '  ', '##', '##', '  ', '##', '##'] },
  ';': { desc: 2, rows: ['  ', '  ', '##', '##', '  ', '##', '##', ' #', '# '] },
  '!': { rows: ['##', '##', '##', '##', '##', '  ', '##'] },
  '?': { rows: [' ### ', '#   #', '    #', '  ## ', '  #  ', '     ', '  #  '] },
  '-': { rows: ['    ', '    ', '    ', '####', '    ', '    ', '    '] },
  '_': { desc: 1, rows: ['     ', '     ', '     ', '     ', '     ', '     ', '     ', '#####'] },
  '+': { rows: ['     ', '  #  ', '  #  ', '#####', '  #  ', '  #  ', '     '] },
  '=': { rows: ['    ', '    ', '####', '    ', '####', '    ', '    '] },
  '/': { rows: ['    #', '   # ', '   # ', '  #  ', ' #   ', ' #   ', '#    '] },
  '\\': { rows: ['#    ', ' #   ', ' #   ', '  #  ', '   # ', '   # ', '    #'] },
  '|': { rows: ['#', '#', '#', '#', '#', '#', '#'] },
  '(': { rows: ['  #', ' # ', '#  ', '#  ', '#  ', ' # ', '  #'] },
  ')': { rows: ['#  ', ' # ', '  #', '  #', '  #', ' # ', '#  '] },
  '[': { rows: ['###', '#  ', '#  ', '#  ', '#  ', '#  ', '###'] },
  ']': { rows: ['###', '  #', '  #', '  #', '  #', '  #', '###'] },
  '{': { rows: [' ##', ' # ', ' # ', '#  ', ' # ', ' # ', ' ##'] },
  '}': { rows: ['## ', ' # ', ' # ', '  #', ' # ', ' # ', '## '] },
  '<': { rows: ['   #', '  # ', ' #  ', '#   ', ' #  ', '  # ', '   #'] },
  '>': { rows: ['#   ', ' #  ', '  # ', '   #', '  # ', ' #  ', '#   '] },
  "'": { rows: ['##', '##', '# ', '  ', '  ', '  ', '  '] },
  '"': { rows: ['## ##', '## ##', '#  # ', '     ', '     ', '     ', '     '] },
  '`': { rows: ['# ', ' #', '  ', '  ', '  ', '  ', '  '] },
  '~': { rows: ['     ', '     ', ' ## #', '#  # ', '     ', '     ', '     '] },
  '@': { rows: [' ### ', '#   #', '# ###', '# # #', '# ###', '#    ', ' ####'] },
  '#': { rows: [' # # ', '#####', ' # # ', ' # # ', '#####', ' # # ', '     '] },
  '$': { rows: ['  #  ', ' ####', '# #  ', ' ### ', '  # #', '#### ', '  #  '] },
  '%': { rows: ['##  #', '## # ', '  #  ', ' #   ', '#  ##', '   ##', '     '] },
  '^': { rows: ['  #  ', ' # # ', '#   #', '     ', '     ', '     ', '     '] },
  '&': { rows: [' ##  ', '#  # ', '# #  ', ' ##  ', '#  # ', '#  # ', ' ## #'] },
  '*': { rows: ['     ', '# # #', ' ### ', '#####', ' ### ', '# # #', '     '] },

  // Extra UI Symbols
  '\u00b7': { rows: ['  ', '  ', '  ', '##', '##', '  ', '  '] }, // · middle dot
  '\u2022': { rows: ['   ', '   ', '###', '###', '###', '   ', '   '] }, // • bullet
  '\u2013': { rows: ['     ', '     ', '     ', '#####', '     ', '     ', '     '] }, // – en dash
  '\u2014': { rows: ['      ', '      ', '      ', '######', '      ', '      ', '      '] }, // — em dash
  '\u2026': { rows: ['       ', '       ', '       ', '       ', '       ', '## ## #', '## ## #'] }, // … ellipsis
  '\u00d7': { rows: ['     ', '     ', '#   #', ' # # ', '  #  ', ' # # ', '#   #'] }, // × multiply
  '\u00b0': { rows: [' ## ', '#  #', ' ## ', '    ', '    ', '    ', '    '] }, // ° degree
  '\u25c6': { rows: ['  #  ', ' ### ', '#####', ' ### ', '  #  ', '     ', '     '] }, // ◆ diamond
  '\u2192': { rows: ['     ', '  #  ', '   # ', '#####', '   # ', '  #  ', '     '] }, // → right arrow
  '\u2190': { rows: ['     ', '  #  ', ' #   ', '#####', ' #   ', '  #  ', '     '] }, // ← left arrow
  '\u25b2': { rows: ['     ', '  #  ', ' ### ', '#####', '     ', '     ', '     '] }, // ▲ up triangle
  '\u25bc': { rows: ['     ', '     ', '#####', ' ### ', '  #  ', '     ', '     '] }, // ▼ down triangle
  '\u2605': { rows: ['  #  ', '  #  ', '#####', ' ### ', ' # # ', '#   #', '     '] }, // ★ star
};

const GLYPH_NAMES = {
  ' ': 'space',
  '.': 'period',
  ',': 'comma',
  ':': 'colon',
  ';': 'semicolon',
  '!': 'exclam',
  '?': 'question',
  '-': 'hyphen',
  '_': 'underscore',
  '+': 'plus',
  '=': 'equal',
  '/': 'slash',
  '\\': 'backslash',
  '|': 'bar',
  '(': 'parenleft',
  ')': 'parenright',
  '[': 'bracketleft',
  ']': 'bracketright',
  '{': 'braceleft',
  '}': 'braceright',
  '<': 'less',
  '>': 'greater',
  "'": 'quotesingle',
  '"': 'quotedbl',
  '`': 'grave',
  '~': 'asciitilde',
  '@': 'at',
  '#': 'numbersign',
  '$': 'dollar',
  '%': 'percent',
  '^': 'asciicircum',
  '&': 'ampersand',
  '*': 'asterisk',
  '\u00b7': 'periodcentered',
  '\u2022': 'bullet',
  '\u2013': 'endash',
  '\u2014': 'emdash',
  '\u2026': 'ellipsis',
  '\u00d7': 'multiply',
  '\u00b0': 'degree',
  '\u25c6': 'blackdiamond',
  '\u2192': 'arrowright',
  '\u2190': 'arrowleft',
  '\u25b2': 'blackuppoint',
  '\u25bc': 'blackdownpoint',
  '\u2605': 'blackstar',
};

function glyphName(ch) {
  if (GLYPH_NAMES[ch]) return GLYPH_NAMES[ch];
  const code = ch.charCodeAt(0);
  if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) return ch;
  if (code >= 48 && code <= 57) {
    return ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][code - 48];
  }
  return `uni${code.toString(16).toUpperCase().padStart(4, '0')}`;
}

/** Add a CCW rectangle contour in Y-up font coordinates. */
function addRectCCW(p, x0, y0, x1, y1) {
  p.moveTo(x0, y0);
  p.lineTo(x1, y0);
  p.lineTo(x1, y1);
  p.lineTo(x0, y1);
  p.close();
}

function buildPixelGlyph(ch, def) {
  const p = new opentype.Path();
  const rows = def.rows;
  const desc = def.desc ?? 0;
  const capRows = rows.length - desc;
  let widthCols = def.w ?? 0;
  for (const r of rows) widthCols = Math.max(widthCols, r.length);

  // Merge contiguous horizontal runs per row for clean geometry and zero seams.
  for (let r = 0; r < rows.length; r++) {
    const rowStr = rows[r];
    const yTop = (capRows - r) * PX;
    const yBot = yTop - PX;
    let c = 0;
    while (c < rowStr.length) {
      if (rowStr[c] !== '#') {
        c++;
        continue;
      }
      const start = c;
      while (c < rowStr.length && rowStr[c] === '#') c++;
      const x0 = start * PX;
      const x1 = c * PX;
      addRectCCW(p, x0, yBot, x1, yTop);
    }
  }

  return new opentype.Glyph({
    name: glyphName(ch),
    unicode: ch.codePointAt(0),
    advanceWidth: (widthCols + 1) * PX,
    path: p,
  });
}

function buildPixelFont() {
  const notdefPath = new opentype.Path();
  addRectCCW(notdefPath, 0, 0, 500, 700);
  // Inner CW hole
  notdefPath.moveTo(100, 100);
  notdefPath.lineTo(100, 600);
  notdefPath.lineTo(400, 600);
  notdefPath.lineTo(400, 100);
  notdefPath.close();

  const glyphs = [
    new opentype.Glyph({
      name: '.notdef',
      unicode: 0,
      advanceWidth: 600,
      path: notdefPath,
    }),
  ];

  for (const [ch, def] of Object.entries(GLYPHS)) {
    glyphs.push(buildPixelGlyph(ch, def));
  }

  const font = new opentype.Font({
    familyName: 'EmbercryptPixel',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs,
  });

  const outDir = path.resolve('public/assets/fonts');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'EmbercryptPixel.otf');
  const buf = Buffer.from(font.toArrayBuffer());
  fs.writeFileSync(outPath, buf);
  console.log(`Built ${outPath} (${buf.byteLength} bytes, ${glyphs.length} glyphs)`);
}

buildPixelFont();
