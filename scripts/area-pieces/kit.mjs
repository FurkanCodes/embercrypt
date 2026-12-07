/**
 * Draws area pieces with shapes instead of typing maps by hand. Coordinates are tiles, [column, row].
 * `~` drop, `#` wall, `P` column, `=` bridge, `^` trap, `.` floor, and the special floors in FLOOR_CHARS.
 */
import fs from 'node:fs';

const root = new URL('../../', import.meta.url);
const scenery = fs.readFileSync(new URL('src/game/scenery.ts', root), 'utf8');
const DEF = {};
for (const m of scenery.matchAll(/^  (\w+): \{ tiles: (\d), solid: (\w+)(.*)$/gm)) {
  DEF[m[1]] = { tiles: +m[2], solid: m[3] === 'true', wall: m[4].includes('wall: true') };
}
/** Floor that things may stand on. */
const GROUND = '.:*%,';

function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Piece {
  constructor(theme, name, role, w, h, seed, extra = {}) {
    Object.assign(this, { theme, name, role, w, h, extra });
    this.g = Array.from({ length: h }, () => Array(w).fill('~'));
    this.rnd = random(seed);
    this.scenery = [];
    this.props = [];
    this.sockets = [];
    this.packs = [];
  }

  at(c, r) {
    return this.g[r]?.[c] ?? '~';
  }

  /** With `only`, changes just the tiles that hold one of those characters. */
  set(c, r, ch, only) {
    if (r < 0 || c < 0 || r >= this.h || c >= this.w) return;
    if (!only || only.includes(this.g[r][c])) this.g[r][c] = ch;
  }

  each(fn) {
    for (let r = 0; r < this.h; r++) for (let c = 0; c < this.w; c++) fn(c, r);
    return this;
  }

  poly(pts, ch = '.', only) {
    return this.each((c, r) => {
      const [x, y] = [c + 0.5, r + 0.5];
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) this.set(c, r, ch, only);
    });
  }

  /** A path `w` tiles wide through the points. */
  line(pts, w, ch = '.', only) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      this.each((c, r) => {
        const [x, y] = [c + 0.5 - a[0], r + 0.5 - a[1]];
        const t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(x - dx * t, y - dy * t) <= w / 2) this.set(c, r, ch, only);
      });
    }
    return this;
  }

  disc(x, y, radius, ch = '.', only) {
    return this.line([[x, y], [x + 0.01, y]], radius * 2, ch, only);
  }

  /** One tile wide and always square, like rails: goes across, then down. */
  rail(pts, ch = ',', only = '.:%') {
    for (let i = 0; i < pts.length - 1; i++) {
      let [c, r] = pts[i];
      const [c1, r1] = pts[i + 1];
      this.set(c, r, ch, only);
      while (c !== c1) this.set((c += Math.sign(c1 - c)), r, ch, only);
      while (r !== r1) this.set(c, (r += Math.sign(r1 - r)), ch, only);
    }
    return this;
  }

  /** Whole columns, two tiles square, by their top-left tile. */
  columns(...spots) {
    for (const [c, r] of spots) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) this.set(c + a, r + b, 'P', '.:*%,');
    return this;
  }

  /** Roughens the outline. */
  nibble(n, keep = '.:') {
    for (let i = 0; i < n; i++) {
      const c = 1 + Math.floor(this.rnd() * (this.w - 2));
      const r = 1 + Math.floor(this.rnd() * (this.h - 2));
      const solid = (a, b) => this.at(a, b) !== '~';
      const around = [solid(c + 1, r), solid(c - 1, r), solid(c, r + 1), solid(c, r - 1)].filter(Boolean).length;
      if (keep.includes(this.at(c, r)) && around === 3) this.set(c, r, '~');
      else if (this.at(c, r) === '~' && around === 1 && this.rnd() < 0.6) this.set(c, r, '.');
    }
    return this;
  }

  /** Walls standing along the north edge of the ground inside a box. */
  walls(c0, c1, r0, r1, thick = 2) {
    const add = [];
    for (let c = c0; c <= c1; c++) {
      for (let r = r0; r <= r1; r++) {
        if ('~#='.includes(this.at(c, r)) || this.at(c, r - 1) !== '~') continue;
        const t = Math.max(1, thick - (this.rnd() < 0.35 ? 1 : 0));
        for (let k = 1; k <= t; k++) if (this.at(c, r - k) === '~') add.push([c, r - k]);
      }
    }
    for (const [c, r] of add) this.set(c, r, '#');
    return this;
  }

  /** A ledge where a bridge to another piece can start, and the ground that leads to it from (fc, fr). */
  socket(side, c, r, fc, fr, w = 4) {
    this.line([[fc, fr], [c + 0.5, r + 0.5]], w, '.', '~#');
    this.sockets.push([side, c, r]);
    return this;
  }

  /** Breaks `n` random slabs. */
  crack(n) {
    for (let i = 0; i < n; i++) this.set(Math.floor(this.rnd() * this.w), Math.floor(this.rnd() * this.h), '%', '.,');
    return this;
  }

  put(list) {
    for (const [kind, c, r] of list) (DEF[kind] ? this.scenery : this.props).push([kind, c, r]);
    return this;
  }

  pack(...list) {
    this.packs.push(...list);
    return this;
  }

  /** Moves things that don't fit to the nearest spot that does, and reports the hopeless ones. */
  done() {
    const used = new Set();
    const errors = [];
    const free = (c, r) => GROUND.includes(this.at(c, r)) && !used.has(`${c},${r}`);
    const hangs = (c, r) =>
      !used.has(`${c},${r}`) && [-1, 0, 1].every((i) => this.at(c + i, r) === '#' && !'#~P='.includes(this.at(c + i, r + 1)));
    const settle = (what, list, fits, width = () => 1) => {
      for (const item of list) {
        const at = typeof item[0] === 'string' ? 1 : 0;
        const [c, r] = [item[at], item[at + 1]];
        let best = null;
        // Good walls to hang things on are rare.
        const reach = DEF[item[0]]?.wall ? 10 : 4;
        for (let dr = -reach; dr <= reach; dr++) {
          for (let dc = -reach; dc <= reach; dc++) {
            const d = Math.hypot(dc, dr);
            if ((!best || d < best[0]) && fits(item, c + dc, r + dr)) best = [d, c + dc, r + dr];
          }
        }
        if (!best) {
          errors.push(`${what} ${item} does not fit`);
          continue;
        }
        [item[at], item[at + 1]] = [best[1], best[2]];
        for (let i = 0; i < width(item); i++) used.add(`${best[1] + i},${best[2]}`);
      }
    };
    const { reward, merchant } = this.extra;
    if (reward?.[0] === 'shrine') used.add(`${reward[1]},${reward[2]}`);
    if (merchant) used.add(String(merchant));
    const pieces = this.scenery.filter(([kind]) => kind !== 'moonbeam');
    const tiles = ([kind]) => DEF[kind].tiles;
    settle('scenery', pieces, (item, c, r) =>
      DEF[item[0]].wall ? hangs(c, r) : Array.from({ length: tiles(item) }, (_, i) => free(c + i, r)).every(Boolean), tiles);
    settle('prop', this.props, (_, c, r) => free(c, r));
    settle('pack', this.packs, (_, c, r) => free(c, r));
    if (reward?.[0] === 'tomb' && !pieces.some(([, c, r]) => c === reward[1] && r === reward[2])) errors.push('nothing to plunder at the reward');

    // Every ledge, pack and reward must join up without crossing lava.
    const solid = new Set(pieces.flatMap(([kind, c, r]) => (DEF[kind].solid ? Array.from({ length: DEF[kind].tiles }, (_, i) => `${c + i},${r}`) : [])));
    const walk = [this.sockets[0].slice(1)];
    const seen = new Set(walk.map(String));
    for (const [c, r] of walk) {
      for (const next of [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]]) {
        if (seen.has(String(next)) || solid.has(String(next)) || '~#Pl'.includes(this.at(...next))) continue;
        seen.add(String(next));
        walk.push(next);
      }
    }
    const { start, door } = this.extra;
    const need = [...this.sockets.map((s) => ['ledge', ...s.slice(1)]), ...this.packs.map((s) => ['pack', ...s])];
    if (start) need.push(['start', ...start]);
    if (door) need.push(['door', door[0], door[1] + 1]);
    if (merchant) need.push(['merchant', ...merchant]);
    if (reward) need.push(['reward', reward[1], reward[2] + 1]);
    for (const [what, c, r] of need) if (!seen.has(`${c},${r}`)) errors.push(`${what} ${c},${r} is cut off`);

    const rows = this.g.map((row) => row.join(''));
    const floor = rows.join('').replace(/[~#P]/g, '').length;
    if (process.argv[2] === this.name || process.argv[2] === this.theme) {
      const view = this.g.map((row) => [...row]);
      for (const [kind, c, r] of pieces) view[r][c] = DEF[kind].wall ? 'W' : kind[0].toUpperCase();
      for (const [kind, c, r] of this.props) view[r][c] = kind[0];
      for (const [, c, r] of this.sockets) view[r][c] = '@';
      for (const [c, r] of this.packs) view[r][c] = '!';
      console.log(`\n${this.name} ${this.w}x${this.h}, ${floor} floor tiles`);
      console.log(view.map((row, i) => String(i).padStart(2) + ' ' + row.join('')).join('\n'));
    }
    if (errors.length) console.log(`${this.name}:\n  ${errors.join('\n  ')}`);
    const { theme, name, role, extra, sockets, packs, props } = this;
    return { theme, name, role, ...extra, rows, sockets, packs, scenery: this.scenery, props };
  }
}

/** JSON with short lists kept on one line. */
function format(value, indent = '') {
  const flat = JSON.stringify(value);
  if (flat.length + indent.length <= 110 || typeof value !== 'object') return flat;
  const deeper = indent + '  ';
  const [open, close] = Array.isArray(value) ? '[]' : '{}';
  const lines = Array.isArray(value)
    ? value.map((v) => deeper + format(v, deeper))
    : Object.entries(value).map(([k, v]) => `${deeper}${JSON.stringify(k)}: ${format(v, deeper)}`);
  return `${open}\n${lines.join(',\n')}\n${indent}${close}`;
}

export function save(pieces) {
  fs.writeFileSync(new URL('src/game/data/areaPieces.json', root), format({ pieces }) + '\n');
}
