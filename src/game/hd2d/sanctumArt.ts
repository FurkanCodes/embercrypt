import { BROKEN, CARPET, LAVA, MOSAIC, SOIL } from '../floorKinds';
import { generateNormalMap } from '../normalMap';
import { CRYPT_ART } from './cryptArt';
import { hash } from './emberStamps';
import { BONE, boxFace, boxTop, cut, DARK, FACE_H, FLAME, MasonryDrawings, Px, SceneryDrawings, SolidDrawings, WOOD } from './pixelArt';
import type { FloorTileArt, JoinedTile, ThemeDrawings } from './themeArt';

/** Volcanic basalt rock, darkest to lightest. */
const OBS = ['#1c1313', '#312322', '#4c3835', '#694f49', '#876b62', '#a88c81'];
/** Forged dark iron, darkest to lightest. */
const F_IRON = ['#181518', '#302b30', '#4f4850', '#746c76', '#a39ba4'];
/** Scorched brass / forge bronze. */
const BRASS = ['#4f2c12', '#8a5020', '#c27a34', '#e8aa54'];
/** Deep crimson fire-cult cloth. */
const CULT = ['#3a0e14', '#6b1820', '#9e262c', '#c94338'];
const LAVA_DEEP = '#7d190e';
const LAVA_MID = '#b83212';

/** Paints a glowing ember & flame bed centered at `(cx, base)`. */
function flameTongues(p: Px, cx: number, base: number, w: number, h: number, seed = 1): void {
  const half = Math.floor(w / 2);
  p.disc(cx, base - 2, half, Math.max(2, Math.round(h * 0.28)), FLAME[0]);
  for (let i = -half + 1; i < half; i += 2) {
    const spike = Math.max(3, Math.round(h * (0.45 + hash(seed * 19 + i + 50) * 0.55) * (1 - Math.abs(i) / (half + 2))));
    p.rect(cx + i, base - spike, 2, spike, FLAME[0]);
    if (spike > 4) p.rect(cx + i, base - Math.round(spike * 0.72), 2, Math.round(spike * 0.65), FLAME[1]);
    if (spike > 7 && Math.abs(i) <= Math.max(2, half * 0.45)) {
      p.rect(cx + i, base - Math.round(spike * 0.42), 1, Math.round(spike * 0.38), FLAME[2]);
    }
  }
}

/** Craggy basalt lump or slag mound. */
function basaltMound(p: Px, x: number, y: number, rx: number, ry: number): void {
  p.disc(x, y, rx, ry, OBS[2]);
  p.disc(x - rx * 0.14, y - ry * 0.16, rx * 0.78, ry * 0.72, OBS[3]);
  p.disc(x - rx * 0.28, y - ry * 0.36, rx * 0.48, ry * 0.4, OBS[4]);
  p.rect(x - rx * 0.6, y + ry - 2, rx * 1.2, 2, OBS[1]);
}

const SCENERY_ART: SceneryDrawings = {
  forge: [76, 56, (p) => {
    // Tapered stone chimney hood & arched furnace body.
    p.rect(18, 2, 40, 12, OBS[2]).rect(18, 2, 6, 12, OBS[4]).rect(52, 2, 6, 12, OBS[1]);
    p.rect(14, 13, 48, 3, BRASS[1]).rect(14, 13, 48, 1, BRASS[3]);
    p.block(6, 16, 64, 5, 31, OBS);
    // Masonry courses & brass corner rivets.
    for (const y of [28, 38]) p.rect(8, y, 60, 1, OBS[1]).rect(8, y + 1, 24, 1, OBS[3]);
    for (const [rx, ry] of [[9, 24], [64, 24], [9, 44], [64, 44]]) p.rect(rx, ry, 3, 2, BRASS[2]);
    // Recessed arched hearth filled with roaring coals & molten magma.
    p.rect(20, 26, 36, 23, OBS[0]).rect(22, 24, 32, 25, DARK);
    p.rect(22, 23, 32, 2, OBS[4]);
    p.rect(24, 42, 28, 7, LAVA_MID).rect(26, 44, 24, 4, FLAME[0]);
    flameTongues(p, 38, 45, 24, 16, 7);
    // Heavy wrought-iron grate bars across the hearth opening.
    for (let x = 25; x <= 50; x += 6) p.rect(x, 26, 2, 22, F_IRON[1]).rect(x, 26, 1, 22, F_IRON[3]);
    p.rect(18, 49, 40, 4, OBS[3]).rect(18, 49, 40, 1, OBS[5]);
    // Hanging tongs on the left wall.
    p.rect(11, 27, 2, 16, F_IRON[3]).rect(13, 27, 1, 14, F_IRON[2]).rect(10, 25, 4, 2, BRASS[2]);
    p.wear(401, 14, OBS[1]);
  }],
  anvil: [44, 34, (p) => {
    // Charred oak base block.
    p.block(9, 19, 26, 4, 9, WOOD);
    p.rect(9, 25, 26, 2, F_IRON[2]).rect(9, 25, 26, 1, F_IRON[3]);
    // Anvil waist & wide stepped foot.
    p.rect(11, 16, 22, 5, F_IRON[1]).rect(11, 16, 8, 5, F_IRON[2]);
    p.rect(15, 11, 14, 6, F_IRON[2]).rect(15, 11, 4, 6, F_IRON[3]);
    // Horn on the left, heel & face on the right.
    for (let i = 0; i < 10; i++) {
      const h = Math.max(2, Math.round(5 - i * 0.35));
      p.rect(13 - i, 7, 1, h, i < 6 ? F_IRON[3] : F_IRON[4]);
    }
    p.rect(13, 6, 22, 6, F_IRON[2]).rect(13, 6, 22, 2, F_IRON[4]).rect(35, 6, 5, 4, F_IRON[3]).rect(35, 6, 5, 1, F_IRON[4]);
    // Glowing white-hot forged blade resting on the face.
    p.rect(17, 4, 15, 2, FLAME[0]).rect(19, 4, 10, 2, FLAME[1]).rect(22, 4, 5, 1, FLAME[2]);
    // Hammer leaning against the block on the right.
    p.limb(33, 30, 38, 17, 2, 2, WOOD);
    p.rect(35, 14, 6, 4, F_IRON[3]).rect(35, 14, 6, 1, F_IRON[4]);
  }],
  crucible: [44, 48, (p) => {
    // Tripod iron legs.
    p.limb(10, 44, 15, 32, 4, 3, F_IRON);
    p.limb(34, 44, 29, 32, 4, 3, F_IRON);
    p.rect(20, 34, 4, 11, F_IRON[1]).rect(20, 34, 1, 11, F_IRON[2]);
    // Heavy cauldron pot.
    p.disc(22, 25, 15, 13, F_IRON[1]);
    p.disc(19, 24, 11, 11, F_IRON[2]);
    p.rect(7, 14, 30, 5, F_IRON[3]).rect(7, 14, 30, 1, F_IRON[4]).rect(7, 27, 30, 3, BRASS[1]).rect(7, 27, 30, 1, BRASS[2]);
    for (const rx of [10, 17, 25, 32]) p.rect(rx, 28, 2, 2, BRASS[3]);
    // Brimming molten lava pool + overflowing slag drip.
    p.disc(22, 13, 12, 4, FLAME[0]).disc(21, 13, 9, 3, FLAME[1]).disc(20, 12, 5, 2, FLAME[2]);
    p.rect(25, 15, 2, 8, FLAME[0]).rect(25, 17, 1, 4, FLAME[1]).rect(28, 16, 2, 5, FLAME[0]);
    p.wear(412, 10, F_IRON[0]);
  }],
  bellows: [44, 32, (p) => {
    // Glowing forge coal bed on the right.
    p.disc(33, 25, 9, 4, OBS[1]).disc(33, 24, 7, 3, FLAME[0]).disc(32, 24, 4, 2, FLAME[1]).rect(31, 23, 2, 1, FLAME[2]);
    // Tapered leather-and-brass twin paddles & nozzle.
    p.rect(22, 20, 9, 3, F_IRON[3]).rect(22, 20, 9, 1, F_IRON[4]);
    for (let i = 0; i < 16; i++) {
      const h = 4 + Math.round((i / 16) * 11);
      p.rect(22 - i, 21 - Math.floor(h / 2), 1, h, i % 4 === 0 ? WOOD[1] : CULT[1]);
    }
    // Angled top paddle handle & brass rivets.
    p.limb(22, 18, 4, 8, 4, 3, WOOD);
    p.limb(22, 22, 5, 26, 4, 3, WOOD);
    p.rect(14, 14, 3, 2, BRASS[2]).rect(18, 16, 2, 2, BRASS[3]);
  }],
  weapon_rack: [52, 46, (p) => {
    // Frame posts & crossbars.
    for (const x of [6, 42]) {
      p.rect(x, 6, 4, 37, WOOD[2]).rect(x, 6, 1, 37, WOOD[3]).rect(x + 3, 6, 1, 37, WOOD[1]);
      p.rect(x - 2, 40, 8, 3, OBS[2]).rect(x - 2, 40, 8, 1, OBS[3]);
    }
    p.rect(4, 11, 44, 3, F_IRON[2]).rect(4, 11, 44, 1, F_IRON[3]);
    p.rect(5, 31, 42, 3, WOOD[2]).rect(5, 31, 42, 1, WOOD[3]);
    // Left greatsword (heated edge).
    p.rect(14, 12, 3, 24, F_IRON[3]).rect(14, 12, 1, 24, F_IRON[4]).rect(16, 20, 1, 14, FLAME[0]);
    p.rect(11, 12, 9, 2, BRASS[2]).rect(15, 7, 1, 5, WOOD[2]).rect(14, 5, 3, 2, BRASS[3]);
    // Center obsidian halberd / spear.
    p.rect(25, 10, 2, 32, WOOD[2]).rect(25, 10, 1, 32, WOOD[3]);
    p.rect(24, 3, 4, 8, F_IRON[4]).rect(25, 1, 2, 3, FLAME[1]).rect(22, 7, 2, 5, F_IRON[3]);
    // Right bearded forge axe.
    p.rect(36, 10, 2, 30, WOOD[2]).rect(36, 10, 1, 30, WOOD[3]);
    p.rect(31, 14, 8, 7, F_IRON[3]).rect(30, 15, 3, 8, F_IRON[4]).rect(30, 16, 1, 6, FLAME[0]);
  }],
  slag_heap: [48, 30, (p) => {
    basaltMound(p, 16, 20, 12, 7);
    basaltMound(p, 33, 21, 11, 6);
    basaltMound(p, 24, 16, 13, 9);
    // Glowing molten seams cracking through dark slag.
    p.rect(19, 17, 8, 2, FLAME[0]).rect(21, 17, 4, 1, FLAME[1]);
    p.rect(28, 20, 6, 2, FLAME[0]).rect(12, 22, 5, 1, FLAME[1]).rect(24, 11, 3, 2, FLAME[0]);
    p.wear(420, 14, OBS[1]);
  }],
  lava_cracks: [48, 22, (p) => {
    // Low scorched fissure carpet piece.
    p.disc(24, 12, 19, 6, OBS[1]).disc(24, 12, 16, 4, LAVA_DEEP);
    p.limb(7, 12, 22, 10, 3, 4, [LAVA_MID, FLAME[0], FLAME[1]]);
    p.limb(22, 10, 40, 14, 4, 2, [LAVA_MID, FLAME[0], FLAME[1]]);
    p.limb(20, 11, 28, 5, 2, 1, [LAVA_MID, FLAME[0], FLAME[2]]);
    p.limb(18, 12, 12, 17, 2, 1, [LAVA_MID, FLAME[0], FLAME[1]]);
    p.rect(20, 10, 6, 2, FLAME[2]).rect(29, 11, 3, 2, FLAME[1]);
  }],
  idol: [56, 76, (p) => {
    // Stepped obsidian plinth.
    p.block(6, 56, 44, 5, 12, OBS);
    p.rect(12, 50, 32, 7, OBS[3]).rect(12, 50, 32, 1, OBS[5]);
    p.rect(14, 60, 28, 2, BRASS[2]);
    // Angular folded obsidian wings.
    for (let y = 16; y < 50; y++) {
      const span = y < 28 ? 14 + Math.floor((y - 16) * 0.8) : 24 - Math.floor((y - 28) * 0.35);
      p.rect(28 - span, y, span, 1, OBS[3]).rect(28, y, span, 1, OBS[2]);
      p.rect(28 - span, y, 3, 1, OBS[4]).rect(28 + span - 2, y, 2, 1, OBS[1]);
    }
    // Robed fire-cult seraph torso & horned helm.
    p.rect(20, 19, 16, 32, OBS[2]).rect(20, 19, 6, 32, OBS[4]).rect(32, 19, 4, 32, OBS[1]);
    p.rect(25, 26, 6, 24, BRASS[1]).rect(26, 26, 3, 24, BRASS[2]);
    p.disc(28, 14, 6, 7, OBS[3]).disc(27, 13, 4, 5, OBS[4]);
    p.limb(22, 11, 14, 3, 3, 1, OBS.slice(2));
    p.limb(34, 11, 42, 3, 3, 1, OBS.slice(1));
    // Glowing flame eyes & brazier chalice held in center.
    p.rect(25, 13, 2, 2, FLAME[2]).rect(29, 13, 2, 2, FLAME[2]);
    p.rect(22, 33, 12, 4, BRASS[2]).rect(24, 31, 8, 3, FLAME[0]);
    flameTongues(p, 28, 32, 10, 10, 19);
    p.wear(433, 16, OBS[1]);
  }],
  pyre_brazier: [36, 50, (p) => {
    // Tripod legs & flared base ring.
    p.limb(8, 46, 13, 30, 3, 3, F_IRON);
    p.limb(28, 46, 23, 30, 3, 3, F_IRON);
    p.rect(17, 30, 2, 16, F_IRON[1]);
    p.rect(10, 39, 16, 2, BRASS[1]).rect(10, 39, 16, 1, BRASS[2]);
    // Deep spiked fire bowl.
    p.rect(6, 22, 24, 6, F_IRON[2]).rect(6, 22, 8, 6, F_IRON[3]).rect(9, 28, 18, 4, F_IRON[1]);
    p.rect(5, 21, 26, 2, BRASS[2]).rect(5, 21, 26, 1, BRASS[3]);
    for (const sx of [6, 14, 21, 28]) p.rect(sx, 19, 2, 3, F_IRON[3]);
    // Roaring multi-tone pyre flame.
    flameTongues(p, 18, 22, 22, 18, 29);
  }],
  obelisk: [40, 74, (p) => {
    // Base block.
    p.block(7, 58, 26, 4, 10, OBS);
    // Tapered hexagonal basalt spire.
    for (let y = 12; y < 58; y++) {
      const half = 4 + Math.floor(((y - 12) / 46) * 7);
      p.rect(20 - half, y, half * 2, 1, OBS[2]).rect(20 - half, y, Math.ceil(half * 0.7), 1, OBS[3]).rect(20 - half, y, 2, 1, OBS[4]);
      p.rect(20 + half - 2, y, 2, 1, OBS[1]);
    }
    // Pyramid tip.
    for (let i = 0; i < 8; i++) {
      const w = Math.max(1, Math.floor((i + 1) / 2));
      p.rect(20 - w, 4 + i, w * 2, 1, OBS[3]).rect(20 - w, 4 + i, w, 1, OBS[4]);
    }
    // Glowing engraved volcanic runes down center.
    for (const ry of [17, 25, 34, 43, 51]) {
      p.rect(18, ry, 4, 2, FLAME[0]).rect(19, ry, 2, 1, FLAME[2]);
      p.rect(17, ry + 3, 2, 2, FLAME[1]).rect(21, ry + 2, 2, 3, FLAME[0]);
    }
    p.rect(12, 32, 16, 2, BRASS[1]).rect(12, 32, 8, 1, BRASS[2]);
    p.wear(441, 14, OBS[1]);
  }],
  fire_altar: [64, 52, (p) => {
    // Stepped basalt dais + crimson-brass draped altar block.
    p.block(4, 38, 56, 4, 8, OBS);
    p.block(10, 21, 44, 5, 14, OBS);
    p.rect(21, 25, 22, 18, CULT[1]).rect(21, 25, 22, 5, CULT[2]).rect(21, 25, 3, 18, CULT[3]);
    p.rect(20, 25, 2, 18, BRASS[2]).rect(42, 25, 2, 18, BRASS[1]).rect(20, 41, 24, 2, BRASS[2]);
    p.rect(31, 29, 2, 10, FLAME[0]).rect(28, 32, 8, 2, FLAME[1]).rect(31, 32, 2, 2, FLAME[2]);
    // Twin glowing ember chalices & central molten basin on top slab.
    p.rect(23, 17, 18, 4, F_IRON[2]).rect(25, 16, 14, 2, FLAME[0]).rect(27, 15, 10, 2, FLAME[1]).rect(30, 15, 4, 1, FLAME[2]);
    for (const cx of [14, 50]) {
      p.rect(cx - 3, 17, 6, 4, BRASS[2]).rect(cx - 2, 13, 4, 4, FLAME[0]).rect(cx - 1, 12, 2, 3, FLAME[2]);
    }
  }],
  strongbox: [56, 34, (p) => {
    // Iron-bound lid over a plated chest, held shut by a brass lock.
    p.rect(2, 2, 52, 11, F_IRON[2]).rect(2, 2, 52, 2, F_IRON[4]).rect(2, 11, 52, 2, F_IRON[0]);
    p.rect(4, 13, 48, 20, WOOD[2]).rect(4, 13, 48, 2, WOOD[0]).rect(4, 22, 48, 1, WOOD[0]).rect(4, 23, 48, 1, WOOD[3]).rect(4, 31, 48, 2, WOOD[0]);
    for (const x of [6, 18, 33, 45]) {
      p.rect(x, 2, 5, 31, BRASS[1]).rect(x, 2, 1, 31, BRASS[3]).rect(x + 4, 2, 1, 31, BRASS[0]);
      for (const y of [5, 16, 28]) p.rect(x + 2, y, 1, 1, BRASS[3]);
    }
    p.rect(24, 9, 8, 11, BRASS[2]).rect(24, 9, 8, 1, BRASS[3]).rect(24, 9, 1, 11, BRASS[3]).rect(27, 13, 2, 4, DARK);
  }],
  obsidian_spire: [38, 60, (p) => {
    const drawShard = (cx: number, base: number, h: number, w: number, lean: number) => {
      for (let i = 0; i < h; i++) {
        const half = Math.max(1, Math.round(w * (1 - i / h) ** 0.78));
        const x = Math.round(cx + (lean * i) / h);
        p.rect(x - half, base - i, half, 1, OBS[4]).rect(x, base - i, half, 1, OBS[2]);
        p.rect(x - half, base - i, 1, 1, OBS[5]);
        if (i < 7 && i % 2 === 0) p.rect(x - 1, base - i, 2, 1, FLAME[0]);
      }
    };
    drawShard(10, 52, 24, 5, -4);
    drawShard(28, 52, 28, 5, 5);
    drawShard(19, 53, 47, 8, -2);
    basaltMound(p, 19, 52, 15, 5);
    p.rect(12, 53, 14, 2, FLAME[0]).rect(16, 53, 6, 1, FLAME[1]);
  }],
  iron_cage: [36, 58, (p) => {
    // Tripod frame / hanging gibbet arm.
    p.rect(4, 50, 28, 4, OBS[2]).rect(4, 50, 28, 1, OBS[4]);
    p.rect(6, 6, 4, 44, F_IRON[2]).rect(6, 6, 1, 44, F_IRON[3]);
    p.rect(6, 4, 22, 3, F_IRON[3]).rect(6, 4, 22, 1, F_IRON[4]);
    p.rect(20, 7, 2, 7, F_IRON[2]);
    // Hanging cage frame + skull & bones inside.
    p.rect(11, 14, 20, 3, F_IRON[3]).rect(11, 41, 20, 3, F_IRON[2]).rect(13, 17, 16, 24, DARK);
    p.skull(15, 29);
    p.rect(14, 38, 12, 2, BONE[2]).rect(22, 26, 2, 10, BONE[1]);
    for (const bx of [11, 17, 23, 29]) p.rect(bx, 17, 2, 24, F_IRON[2]).rect(bx, 17, 1, 24, F_IRON[3]);
    p.rect(11, 27, 20, 2, F_IRON[3]);
  }],
  chain_post: [28, 44, (p) => {
    p.block(4, 34, 20, 4, 4, OBS);
    p.rect(10, 12, 8, 22, F_IRON[2]).rect(10, 12, 3, 22, F_IRON[3]).rect(16, 12, 2, 22, F_IRON[1]);
    p.rect(8, 8, 12, 5, F_IRON[3]).rect(8, 8, 12, 1, F_IRON[4]);
    p.rect(9, 17, 10, 3, BRASS[2]).rect(9, 17, 10, 1, BRASS[3]);
    // Draped chain loops.
    for (let x = 2; x <= 24; x += 3) {
      const sag = Math.round(4 - ((x - 13) / 11) ** 2 * 4);
      p.rect(x, 20 + sag, 3, 3, F_IRON[2]).rect(x, 20 + sag, 2, 1, F_IRON[4]);
    }
  }],
  lava_fall: [32, 56, (p) => {
    // Carved basalt dragon-maw spout projecting from wall face.
    p.disc(16, 13, 12, 10, OBS[3]).rect(4, 13, 24, 8, OBS[2]);
    p.disc(16, 13, 9, 7, OBS[4]).disc(16, 15, 7, 5, DARK);
    p.rect(6, 7, 4, 4, BRASS[2]).rect(22, 7, 4, 4, BRASS[2]);
    p.rect(5, 20, 22, 2, OBS[4]);
    // Molten lava stream & bright bottom splash.
    for (let x = 10; x < 22; x++) {
      const hot = Math.abs(x - 15.5) < 2.2;
      const mid = Math.abs(x - 15.5) < 4;
      p.rect(x, 16, 1, 38, hot ? FLAME[2] : mid ? FLAME[1] : FLAME[0]);
    }
    for (let y = 18; y < 50; y += 7) {
      p.rect(11 + (y % 4), y, 3, 3, LAVA_MID).rect(15, y + 2, 2, 3, FLAME[2]);
    }
    p.disc(16, 52, 11, 3, FLAME[0]).disc(16, 52, 7, 2, FLAME[1]).rect(13, 51, 6, 2, FLAME[2]);
  }],
  cult_banner: [30, 52, (p) => {
    // Brass crossbar with spiked finials.
    p.rect(1, 3, 28, 2, BRASS[2]).rect(1, 3, 28, 1, BRASS[3]);
    p.rect(0, 2, 2, 4, FLAME[1]).rect(28, 2, 2, 4, FLAME[1]);
    // Tattered obsidian-trimmed crimson banner cloth.
    for (let x = 4; x < 26; x++) {
      const end = 44 + Math.floor(Math.abs(x - 14.5) * 0.6) - Math.floor(hash(x + 31) * 5);
      p.rect(x, 5, 1, end - 5, x < 7 || x > 22 ? OBS[1] : x % 5 < 2 ? CULT[3] : x % 5 < 4 ? CULT[2] : CULT[1]);
    }
    p.rect(7, 5, 1, 38, BRASS[1]).rect(22, 5, 1, 38, BRASS[1]);
    // Glowing fire-seraph eye sigil.
    p.disc(15, 22, 5, 6, FLAME[0]).disc(15, 22, 3, 4, FLAME[1]).rect(14, 20, 2, 4, FLAME[2]);
    p.rect(14, 11, 2, 6, FLAME[1]).rect(11, 14, 2, 4, FLAME[0]).rect(17, 14, 2, 4, FLAME[0]);
  }],
  furnace_grate: [44, 46, (p) => {
    // Heavy volcanic brick arch around a roaring furnace vent.
    p.block(3, 5, 38, 4, 37, OBS);
    p.disc(22, 20, 15, 13, OBS[3]).rect(7, 20, 30, 22, OBS[3]).rect(5, 39, 34, 4, OBS[4]);
    // Glowing furnace interior.
    p.disc(22, 21, 11, 10, FLAME[0]).rect(11, 21, 22, 18, FLAME[0]);
    p.disc(22, 23, 8, 7, FLAME[1]).rect(14, 23, 16, 16, FLAME[1]);
    p.rect(17, 27, 10, 11, FLAME[2]);
    // Thick iron cage bars over the fire.
    for (const x of [11, 16, 21, 26, 31]) p.rect(x, 12, 2, 27, F_IRON[1]).rect(x, 12, 1, 27, F_IRON[3]);
    p.rect(9, 25, 26, 3, F_IRON[2]).rect(9, 25, 26, 1, F_IRON[4]);
    p.rect(5, 39, 34, 2, F_IRON[3]);
  }],
  chains: CRYPT_ART.scenery.chains,
  skulls: CRYPT_ART.scenery.skulls,
};

/** Uneven dark volcanic basalt courses with crisp mortar & subtle glowing magma veins. */
function basaltFace(p: Px, seed: number): void {
  p.rect(0, 0, 32, FACE_H, OBS[0]);
  for (let course = 0; course < 6; course++) {
    const y = course * 10 - 3;
    const shift = course % 2 ? 8 : 0;
    for (let i = -1; i < 2; i++) {
      const x = i * 16 + shift;
      const tone = hash(course * 17 + (x < 0 || x + 16 > 32 ? 0 : seed * 31 + i));
      const body = tone < 0.3 ? '#3d2d2b' : tone < 0.72 ? '#4d3936' : '#5e4642';
      p.rect(x, y, 15, 9, body).rect(x, y, 15, 1, OBS[4]).rect(x, y + 8, 15, 1, OBS[1]);
    }
  }
  p.wear(seed + 140, 14, OBS[1]);
  // Soot shadow at the bottom wall foot.
  p.rect(0, FACE_H - 3, 32, 3, OBS[0]);
}

const MASONRY: MasonryDrawings = {
  brickA: [FACE_H, (p) => basaltFace(p, 1)],
  brickB: [FACE_H, (p) => basaltFace(p, 2)],
  cracked: [FACE_H, (p) => {
    basaltFace(p, 3);
    // Jagged fracture with molten magma hairline glow deep inside.
    let x = 15;
    for (let y = 5; y < 44; y += 2) {
      x += Math.floor(hash(y + 11) * 5) - 2;
      p.rect(x, y, 3, 2, DARK).rect(x + 3, y, 1, 2, OBS[4]);
      if (y > 14 && y < 38) p.rect(x + 1, y, 1, 2, y % 6 === 0 ? '#ffd166' : '#ff7b29');
    }
  }],
  niche: [FACE_H, (p) => {
    basaltFace(p, 4);
    for (const y of [8, 30]) {
      p.rect(4, y, 24, 17, OBS[3]).rect(6, y + 2, 20, 13, DARK).rect(4, y + 15, 24, 2, OBS[4]);
      // Glowing ember bowl & obsidian urn inside the alcove.
      p.rect(9, y + 11, 8, 3, BRASS[1]).rect(10, y + 9, 6, 2, '#ff7b29').rect(12, y + 8, 2, 2, '#ffd166');
      p.skull(19, y + 7);
    }
  }],
  pilaster: [FACE_H, (p) => {
    basaltFace(p, 5);
    p.rect(6, 0, 20, FACE_H, OBS[3]).rect(6, 0, 4, FACE_H, OBS[4]).rect(23, 0, 3, FACE_H, OBS[1]);
    p.rect(13, 8, 1, 38, OBS[1]).rect(18, 8, 1, 38, OBS[1]);
    // Forged brass bands clamping the basalt pilaster.
    p.rect(4, 2, 24, 6, BRASS[1]).rect(4, 2, 24, 2, BRASS[3]).rect(4, 7, 24, 1, BRASS[0]);
    p.rect(4, 46, 24, 8, OBS[3]).rect(4, 46, 24, 2, BRASS[2]);
  }],
  top: [32, (p) => {
    p.rect(0, 0, 32, 32, '#241a19');
    for (const [x, y, w, h] of [[0, 0, 17, 15], [18, 0, 14, 15], [0, 16, 12, 15], [13, 16, 19, 15]]) {
      p.rect(x, y, w - 1, h, '#352624').rect(x, y, w - 1, 1, '#473430');
    }
    p.wear(510, 8, '#1b1312');
  }],
  cornice: [8, (p) => {
    p.rect(0, 0, 32, 8, OBS[4]).rect(0, 0, 32, 2, OBS[5]).rect(0, 5, 32, 3, OBS[2]);
    p.rect(0, 4, 32, 1, BRASS[1]).rect(31, 0, 1, 8, OBS[2]);
  }],
  shaft: [FACE_H, (p) => {
    p.rect(0, 0, 32, FACE_H, OBS[2]).rect(3, 0, 26, FACE_H, '#533e3a').rect(7, 0, 15, FACE_H, OBS[3]).rect(10, 0, 5, FACE_H, OBS[5]);
    p.wear(520, 14, OBS[2]);
    for (const y of [13, 28, 42]) p.rect(0, y, 32, 1, OBS[1]).rect(3, y + 1, 24, 1, BRASS[1]);
    p.rect(19, 6, 2, 6, '#ff7b29').rect(20, 8, 1, 2, '#ffd166');
  }],
  cap: [32, (p) => {
    p.rect(0, 0, 32, 32, OBS[3]).rect(0, 0, 32, 1, OBS[4]).rect(3, 3, 26, 26, OBS[1]).rect(4, 4, 24, 24, OBS[2]);
    p.wear(530, 14, OBS[1]);
    // Carved brass forge-cross medallion & ember center.
    p.rect(14, 8, 4, 16, BRASS[1]).rect(8, 14, 16, 4, BRASS[1]).rect(14, 14, 4, 4, BRASS[2]);
    p.rect(15, 15, 2, 2, '#ff7b29');
  }],
};

function buildFloorTiles(slab: HTMLCanvasElement): Record<number, FloorTileArt> {
  const make = (draw: (p: Px) => void, bumps = 1.2): FloorTileArt => {
    const p = new Px(32, 32);
    draw(p);
    return { color: p.canvas, normal: generateNormalMap(p.canvas, 'sprite', bumps) };
  };
  return {
    [SOIL]: make((p) => {
      // Scorched volcanic ash & glowing ember cinders.
      p.rect(0, 0, 32, 32, '#2e2220');
      p.wear(541, 26, '#3d2c28');
      p.wear(542, 18, '#201615');
      for (const [x, y] of [[6, 9], [23, 6], [15, 23], [27, 19], [11, 14]]) {
        p.rect(x, y, 2, 2, '#b83d14').rect(x, y, 1, 1, '#ff7b29');
      }
    }),
    [MOSAIC]: make((p) => {
      // Polished black basalt & forged-brass temple/foundry inlay.
      p.rect(0, 0, 32, 32, '#241918').rect(1, 1, 30, 30, '#463430');
      p.rect(3, 3, 26, 26, '#3a2b28').rect(4, 4, 24, 1, BRASS[1]).rect(4, 27, 24, 1, BRASS[1]);
      for (let i = 0; i < 10; i++) {
        p.rect(15 - i, 6 + i, 2 + i * 2, 1, i < 2 ? BRASS[2] : '#5c3b2c');
        p.rect(15 - i, 25 - i, 2 + i * 2, 1, i < 2 ? BRASS[2] : '#4e3124');
      }
      p.rect(13, 13, 6, 6, BRASS[2]).rect(14, 14, 4, 4, '#241918').rect(15, 15, 2, 2, '#ff7b29');
    }),
    [BROKEN]: make((p) => {
      p.canvas.getContext('2d')!.drawImage(slab, 0, 0);
      const pit = '#1b1111';
      p.disc(14, 14, 9, 7, pit).disc(21, 19, 7, 5, pit);
      p.rect(11, 14, 8, 2, '#b83d14').rect(13, 15, 5, 1, '#ff7b29').rect(20, 19, 4, 1, '#ff7b29');
      for (const [x, y, w, h] of [[8, 10, 5, 4], [19, 14, 5, 4], [12, 19, 4, 3], [25, 25, 4, 3]]) {
        p.rect(x, y, w, h, OBS[3]).rect(x, y, w, 1, OBS[4]);
      }
    }),
    [LAVA]: make((p) => {
      // Churning bright magma core clearly readable as a deadly ground hazard.
      p.rect(0, 0, 32, 32, LAVA_MID);
      p.disc(11, 10, 8, 6, LAVA_DEEP).disc(24, 23, 8, 5, LAVA_DEEP);
      p.disc(16, 16, 9, 6, '#e85818').disc(9, 24, 5, 4, '#ff7b29').disc(23, 8, 6, 4, '#ff7b29');
      p.rect(8, 14, 14, 3, '#ff7b29').rect(11, 14, 8, 2, '#ffd166').rect(13, 14, 3, 1, '#fff3c4');
      p.rect(4, 5, 6, 2, '#ff7b29').rect(20, 20, 7, 2, '#ffd166');
      p.wear(551, 8, '#96220d');
    }, 0.25),
  };
}

type Join = (dr: number, dc: number) => boolean;

/** Industrial iron forge grating that connects orthogonally along foundry walkways. */
const grate: JoinedTile = (ctx, x, y, joins: Join) => {
  const upDown = joins(-1, 0) || joins(1, 0);
  const across = joins(0, -1) || joins(0, 1);
  const box = (bx: number, by: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + bx, y + by, w, h);
  };
  const run = (before: boolean, after: boolean): [number, number] => {
    const from = before ? 0 : 4;
    return [from, (after ? 32 : 28) - from];
  };
  const [top, tall] = run(joins(-1, 0), joins(1, 0));
  const [left, wide] = run(joins(0, -1), joins(0, 1));
  const vertical = upDown || !across;
  // Warm furnace heat pit below the grate bars.
  if (vertical) box(5, top, 22, tall, '#261311');
  if (across) box(left, 5, wide, 22, '#261311');
  if (vertical) {
    box(8, top, 16, tall, '#3e1810');
    for (let i = 2; i < 32; i += 6) {
      if (i >= top - 2 && i < top + tall) box(4, i, 24, 3, F_IRON[2]), box(4, i, 24, 1, F_IRON[3]);
    }
    for (const rx of [4, 25]) box(rx, top, 3, tall, F_IRON[1]), box(rx, top, 1, tall, F_IRON[4]), box(rx + 1, top, 1, tall, BRASS[1]);
  }
  if (across) {
    box(left, 8, wide, 16, '#3e1810');
    for (let i = 2; i < 32; i += 6) {
      if (i >= left - 2 && i < left + wide) box(i, 4, 3, 24, F_IRON[2]), box(i, 4, 1, 24, F_IRON[3]);
    }
    for (const ry of [4, 25]) box(left, ry, wide, 3, F_IRON[1]), box(left, ry, wide, 1, F_IRON[4]), box(left, ry + 1, wide, 1, BRASS[1]);
  }
};

/** Cooled obsidian crust shore framing lava where magma meets walkable ground. */
const crust: JoinedTile = (ctx, x, y, joins: Join) => {
  const open = (dr: number, dc: number) => !joins(dr, dc);
  for (let i = 0; i < 32; i += 2) {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      if (!open(dr, dc)) continue;
      const along = dr ? x + i : y + i;
      const lip = 3 + Math.round(Math.sin(along / 6.5) * 1.4 + Math.cos(along / 3.3));
      const drop = dr === -1 ? 4 : 2;
      let at = 0;
      for (const [size, color] of [
        [lip, '#3d2c28'],
        [drop, '#1c1211'],
        [1, '#ff7b29'],
        [2, '#ffd166'],
      ] as [number, string][]) {
        ctx.fillStyle = color;
        const from = dr === 1 || dc === 1 ? 32 - at - size : at;
        if (dr) ctx.fillRect(x + i, y + from, 2, size);
        else ctx.fillRect(x + from, y + i, size, 2);
        at += size;
      }
    }
  }
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    if (open(dr, 0) || open(0, dc) || !open(dr, dc)) continue;
    ctx.fillStyle = '#ff7b29';
    ctx.fillRect(x + (dc > 0 ? 25 : 0), y + (dr > 0 ? 25 : 0), 7, 7);
    ctx.fillStyle = '#2d2020';
    ctx.fillRect(x + (dc > 0 ? 26 : 0), y + (dr > 0 ? 26 : 0), 6, 6);
  }
};

const obsidian = (w: number, h: number, d: number, seed: number) => ({
  w,
  h,
  d,
  side: boxFace(seed, OBS),
  top: boxTop(seed + 1, OBS),
});

const SOLIDS: SolidDrawings = {
  forge: [
    { ...obsidian(64, 31, 24, 410), front: cut(SCENERY_ART.forge!, 6, 21) },
    { ...obsidian(48, 3, 20, 412), lift: 31, back: 2, front: cut(SCENERY_ART.forge!, 14, 13) },
    { ...obsidian(40, 12, 14, 414), lift: 34, back: 6, front: cut(SCENERY_ART.forge!, 18, 2) },
  ],
  strongbox: [
    { w: 48, h: 20, d: 24, front: cut(SCENERY_ART.strongbox!, 4, 13), side: boxFace(430, WOOD, 1), top: () => {} },
    { w: 52, h: 11, d: 28, lift: 20, front: cut(SCENERY_ART.strongbox!, 2, 2), side: boxFace(432, F_IRON), top: (p) => {
      boxTop(433, F_IRON, 3)(p);
      for (const x of [4, 16, 31, 43]) p.rect(x, 0, 5, p.h, BRASS[2]).rect(x, 0, 1, p.h, BRASS[3]);
    } },
  ],
  fire_altar: [
    { ...obsidian(56, 8, 28, 420), front: cut(SCENERY_ART.fire_altar!, 4, 42) },
    { ...obsidian(44, 17, 20, 422), lift: 8, back: 4, front: cut(SCENERY_ART.fire_altar!, 10, 23) },
    { ...obsidian(18, 6, 10, 424), lift: 25, back: 9, front: cut(SCENERY_ART.fire_altar!, 23, 15) },
    { ...obsidian(6, 9, 6, 426), x: -18, lift: 25, back: 11, front: cut(SCENERY_ART.fire_altar!, 11, 12), top: () => {} },
    { ...obsidian(6, 9, 6, 428), x: 18, lift: 25, back: 11, front: cut(SCENERY_ART.fire_altar!, 47, 12), top: () => {} },
  ],
};

export const SANCTUM_ART: ThemeDrawings = {
  scenery: SCENERY_ART,
  solids: SOLIDS,
  masonry: MASONRY,
  floorTiles: buildFloorTiles,
  joinedTiles: { [CARPET]: grate, [LAVA]: crust },
  skylight: '#ff8c38',
};
