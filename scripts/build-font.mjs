import fs from 'node:fs';
import path from 'node:path';
import opentype from 'opentype.js';
import { createCapDefs } from './font-glyphs.mjs';

/** Computes doubled signed area (> 0 = CCW in Y-up space, < 0 = CW). */
function signedArea2(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    sum += x1 * y2 - x2 * y1;
  }
  return sum;
}

/** Ensures CCW winding for outer shells and CW winding for counter holes (CFF/OTF spec). */
function addContour(p, rawPts, isHole = false) {
  const area = signedArea2(rawPts);
  const needsReverse = isHole ? area > 0 : area < 0;
  const pts = needsReverse ? [...rawPts].reverse() : rawPts;
  p.moveTo(Math.round(pts[0][0]), Math.round(pts[0][1]));
  for (let i = 1; i < pts.length; i++) {
    p.lineTo(Math.round(pts[i][0]), Math.round(pts[i][1]));
  }
  p.close();
}

function addDiamond(p, cx, cy, rx, ry, isHole = false) {
  addContour(
    p,
    [
      [cx, cy + ry],
      [cx - rx, cy],
      [cx, cy - ry],
      [cx + rx, cy],
    ],
    isHole
  );
}

function addChamferBox(p, x0, y0, x1, y1, ch = 28, isHole = false) {
  const c = Math.min(ch, (x1 - x0) * 0.35, (y1 - y0) * 0.35);
  addContour(
    p,
    [
      [x0 + c, y1],
      [x0, y1 - c],
      [x0, y0 + c],
      [x0 + c, y0],
      [x1 - c, y0],
      [x1, y0 + c],
      [x1, y1 - c],
      [x1 - c, y1],
    ],
    isHole
  );
}

/** Transforms contours through a scale/offset for small caps or optical scaling. */
function buildTransformedGlyph(name, unicode, advanceWidth, buildFn, sx = 1, sy = 1, dx = 0, dy = 0) {
  const recPath = {
    contours: [],
    current: [],
    moveTo(x, y) {
      this.current = [[x * sx + dx, y * sy + dy]];
    },
    lineTo(x, y) {
      this.current.push([x * sx + dx, y * sy + dy]);
    },
    close() {
      if (this.current.length >= 3) {
        this.contours.push(this.current);
      }
      this.current = [];
    },
  };
  buildFn(recPath);
  const p = new opentype.Path();
  for (const pts of recPath.contours) {
    // Preserve signed orientation from buildFn (outer CCW stays CCW under positive sx, sy)
    p.moveTo(Math.round(pts[0][0]), Math.round(pts[0][1]));
    for (let i = 1; i < pts.length; i++) {
      p.lineTo(Math.round(pts[i][0]), Math.round(pts[i][1]));
    }
    p.close();
  }
  return new opentype.Glyph({
    name,
    unicode,
    advanceWidth: Math.round(advanceWidth),
    path: p,
  });
}

function addExtraGlyphs(glyphs, notdefWidth) {
  const push = (name, unicode, advanceWidth, drawFn) => {
    const p = new opentype.Path();
    drawFn(p);
    glyphs.push(new opentype.Glyph({ name, unicode, advanceWidth, path: p }));
  };

  push('space', 32, 300, () => {});
  push('period', 46, 240, (p) => addDiamond(p, 120, 62, 62, 62));
  push('comma', 44, 240, (p) =>
    addContour(p, [
      [74, 120],
      [176, 120],
      [176, 10],
      [84, -90],
      [34, -52],
      [88, 16],
      [74, 16],
    ])
  );
  push('colon', 58, 250, (p) => {
    addDiamond(p, 125, 450, 62, 62);
    addDiamond(p, 125, 110, 62, 62);
  });
  push('exclam', 33, 270, (p) => {
    addContour(p, [
      [78, 720],
      [192, 720],
      [174, 220],
      [96, 220],
    ]);
    addDiamond(p, 135, 68, 62, 62);
  });
  push('question', 63, 520, (p) => {
    addContour(p, [
      [130, 720],
      [392, 720],
      [464, 620],
      [464, 424],
      [310, 290],
      [310, 215],
      [204, 215],
      [204, 336],
      [352, 464],
      [352, 588],
      [316, 624],
      [188, 624],
      [138, 536],
      [52, 588],
    ]);
    addDiamond(p, 257, 68, 62, 62);
  });
  push('hyphen', 45, 360, (p) => addChamferBox(p, 56, 300, 304, 392, 18));
  push('emdash', 0x2014, 660, (p) => addChamferBox(p, 50, 304, 610, 388, 20));
  push('endash', 0x2013, 460, (p) => addChamferBox(p, 50, 304, 410, 388, 18));
  push('middledot', 0x00b7, 300, (p) => addDiamond(p, 150, 355, 74, 74));
  push('plus', 43, 540, (p) => {
    addContour(p, [
      [218, 560],
      [322, 560],
      [322, 408],
      [474, 408],
      [474, 304],
      [322, 304],
      [322, 152],
      [218, 152],
      [218, 304],
      [66, 304],
      [66, 408],
      [218, 408],
    ]);
  });
  push('slash', 47, 420, (p) =>
    addContour(p, [
      [284, 720],
      [392, 720],
      [140, 0],
      [32, 0],
    ])
  );
  push('percent', 37, 680, (p) => {
    addContour(p, [
      [470, 720],
      [574, 720],
      [206, 0],
      [102, 0],
    ]);
    addChamferBox(p, 60, 440, 270, 690, 45, false);
    addChamferBox(p, 128, 508, 202, 622, 18, true);
    addChamferBox(p, 410, 30, 620, 280, 45, false);
    addChamferBox(p, 478, 98, 552, 212, 18, true);
  });
  push('ampersand', 38, 660, (p) => {
    addContour(p, [
      [158, 720],
      [396, 720],
      [482, 626],
      [482, 456],
      [372, 366],
      [598, 146],
      [632, 0],
      [476, 0],
      [430, 56],
      [352, 0],
      [130, 0],
      [46, 96],
      [46, 266],
      [148, 366],
      [78, 442],
      [78, 626],
    ]);
    addChamferBox(p, 184, 428, 368, 628, 36, true);
    addContour(
      p,
      [
        [244, 306],
        [388, 170],
        [330, 96],
        [164, 96],
        [164, 240],
      ],
      true
    );
  });
  push('quotesingle', 39, 240, (p) =>
    addContour(p, [
      [76, 720],
      [176, 720],
      [144, 480],
      [82, 480],
    ])
  );
  push('parenleft', 40, 320, (p) =>
    addContour(p, [
      [196, 740],
      [284, 704],
      [180, 520],
      [180, 200],
      [284, 16],
      [196, -20],
      [70, 174],
      [70, 546],
    ])
  );
  push('parenright', 41, 320, (p) =>
    addContour(p, [
      [124, 740],
      [250, 546],
      [250, 174],
      [124, -20],
      [36, 16],
      [140, 200],
      [140, 520],
      [36, 704],
    ])
  );
  push('bracketleft', 91, 320, (p) =>
    addContour(p, [
      [86, 740],
      [272, 740],
      [272, 650],
      [186, 650],
      [186, 70],
      [272, 70],
      [272, -20],
      [86, -20],
    ])
  );
  push('bracketright', 93, 320, (p) =>
    addContour(p, [
      [48, 740],
      [234, 740],
      [234, -20],
      [48, -20],
      [48, 70],
      [134, 70],
      [134, 650],
      [48, 650],
    ])
  );
  push('multiply', 0x00d7, 480, (p) => {
    addContour(p, [
      [96, 540],
      [176, 540],
      [240, 444],
      [304, 540],
      [384, 540],
      [290, 360],
      [384, 180],
      [304, 180],
      [240, 276],
      [176, 180],
      [96, 180],
      [190, 360],
    ]);
  });
  push('diamond', 0x25c6, 520, (p) => addDiamond(p, 260, 360, 195, 220));
  push('triangle', 0x25b6, 500, (p) =>
    addContour(p, [
      [110, 570],
      [110, 150],
      [420, 360],
    ])
  );
  push('star', 0x2605, 620, (p) => {
    const cx = 310;
    const cy = 360;
    const outerR = 265;
    const innerR = 112;
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const ang = Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? outerR : innerR;
      pts.push([cx + Math.cos(ang) * r, cy + Math.sin(ang) * r]);
    }
    addContour(p, pts);
  });

  if (notdefWidth) {
    // Already created
  }
}

function buildFont() {
  const CAP_DEFS = createCapDefs({ addContour, addDiamond, addChamferBox });
  const notdefPath = new opentype.Path();
  addChamferBox(notdefPath, 80, 0, 480, 680, 60, false);
  addChamferBox(notdefPath, 160, 80, 400, 600, 40, true);

  const glyphs = [
    new opentype.Glyph({
      name: '.notdef',
      unicode: 0,
      advanceWidth: 560,
      path: notdefPath,
    }),
  ];

  // Uppercase A-Z and Numerals 0-9
  for (const [char, def] of Object.entries(CAP_DEFS)) {
    const code = char.charCodeAt(0);
    glyphs.push(buildTransformedGlyph(char, code, def.w, def.draw, 1, 1, 0, 0));
  }

  // Lowercase a-z mapped as regal Small-Caps (0.86 width, 0.80 height) for crisp mixed-case typography
  for (let code = 65; code <= 90; code++) {
    const up = String.fromCharCode(code);
    const low = up.toLowerCase();
    const def = CAP_DEFS[up];
    glyphs.push(
      buildTransformedGlyph(
        low,
        low.charCodeAt(0),
        Math.round(def.w * 0.88),
        def.draw,
        0.88,
        0.8,
        4,
        0
      )
    );
  }

  addExtraGlyphs(glyphs, 560);

  const font = new opentype.Font({
    familyName: 'EmbercryptDisplay',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 820,
    descender: -180,
    glyphs,
  });

  // Add subtle optical kerning pairs
  font.kerningPairs = font.kerningPairs || {};
  const byName = new Map(glyphs.map((g, idx) => [g.name, idx]));
  const kernPairs = [
    ['A', 'V', -55],
    ['V', 'A', -55],
    ['T', 'A', -55],
    ['A', 'T', -55],
    ['L', 'T', -45],
    ['L', 'Y', -55],
    ['P', 'A', -45],
    ['F', 'A', -45],
    ['Y', 'O', -38],
    ['T', 'O', -32],
    ['R', 'O', -20],
    ['W', 'A', -40],
    ['W', 'E', -22],
    ['A', 'W', -42],
  ];
  for (const [left, right, val] of kernPairs) {
    const lIdx = byName.get(left);
    const rIdx = byName.get(right);
    if (lIdx !== undefined && rIdx !== undefined) {
      font.kerningPairs[`${lIdx},${rIdx}`] = val;
    }
    const llIdx = byName.get(left.toLowerCase());
    const lrIdx = byName.get(right.toLowerCase());
    if (llIdx !== undefined && lrIdx !== undefined) {
      font.kerningPairs[`${llIdx},${lrIdx}`] = Math.round(val * 0.85);
    }
  }

  const outDir = path.resolve('public/assets/fonts');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'EmbercryptDisplay.otf');
  const buf = Buffer.from(font.toArrayBuffer());
  fs.writeFileSync(outPath, buf);
  console.log(`Built ${outPath} (${buf.byteLength} bytes, ${glyphs.length} glyphs)`);
}

buildFont();
