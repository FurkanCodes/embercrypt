import type { GameEngine } from '../engine/GameEngine';
import { PALETTE } from '../palette';
import { isEmpowered, keeps } from '../laws';
import { boostFor, chargesOf, cooldownOf, getSkill, heatLimit, heatNeeded, isAuraOn, SLOT_KEYS, SLOTS, waitFor } from '../skills';
import { getGem } from '../skills/gems';
import { penIcon, skillIcon } from '../skills/icons';
import { drawEvolutionBadge, evolutionForSkill, getEvolution } from '../skills/evolutions';
import type { SkillDef } from '../skills/types';
import type { Player } from '../types';
import { OrbFire } from './orbFire';

/**
 * The bar at the bottom: a health orb, the skill slots and a Heat orb. It is
 * painted small, 20 times a second, and shown enlarged by a whole number so
 * its pixels stay square. Words are drawn over it at full sharpness.
 */

const INK = '#090710';
const IRON = ['#1c182b', '#352f4d', '#625685', '#8f84b5'];
const BLOOD = ['#3a0a1c', '#7d1935', '#b3264a', '#e83b5b', '#ff8a94'];
const FIRE = ['#4a1408', '#b83d14', '#ff7b29', '#ffb347', '#ffe9a0'];
const ASH = ['#14121c', '#2a2735', '#41475e', '#5d6580', '#7e88a6'];
/** Heat worth a big Release: blue, then close to white when Burnout is near. */
const BLUE = ['#0b1a4a', '#1c49a8', '#4f9cff', '#9fd4ff', '#f2fbff'];
const WHITE_HOT = ['#1c49a8', '#4f9cff', '#9fd4ff', '#dff3ff', '#ffffff'];
const BLUE_IRON = ['#0c1f4a', '#1d4fa8', '#4f9cff', '#cfe9ff'];
const HOT = 85;
const NEARLY_BURNT = 95;
const SHINE = '#f4eed8';
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const ORB_R = 23;
/** The orb with its rim. */
const ORB_SIZE = (ORB_R + 3) * 2 + 1;
const SLOT = 24;
const STEP = SLOT + 2;
/** The weapon, the skills, then dash. */
const CELLS = SLOTS + 2;
const DASH = CELLS - 1;
const W = 264;
const H = 54;
const HEALTH_X = 28;
const HEAT_X = W - 29;
const ORB_Y = H - ORB_R - 5;
const SLOTS_X = Math.round((W - (CELLS * STEP - 2)) / 2);
const SLOTS_Y = 18;
/** The screen height that shows it at double size. */
const BASE_H = 450;
const PAINT_SEC = 1 / 20;

type Write = (text: string, x: number, y: number, size: number, color: string) => void;

const rgb = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  return (255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16);
};

interface OrbLook {
  ramp: string[];
  fill: number;
  boiling: boolean;
  /** The metal around it, dark to light. */
  rim?: string[];
  /** Share of the orb above which Burnout starts, if it isn't the top. */
  limit?: number;
}

class Orb {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly pixels: Uint32Array;

  constructor() {
    this.canvas.width = this.canvas.height = ORB_SIZE;
    this.ctx = this.canvas.getContext('2d')!;
    this.image = this.ctx.createImageData(ORB_SIZE, ORB_SIZE);
    this.pixels = new Uint32Array(this.image.data.buffer);
  }

  public paint(time: number, { ramp, fill, boiling, limit, rim = IRON }: OrbLook): HTMLCanvasElement {
    const r = ORB_R;
    const mid = r + 3;
    const colors = ramp.map(rgb);
    const [ink, shine, glass, empty] = [INK, SHINE, '#1d1a2b', '#100e19'].map(rgb);
    const iron = rim.map(rgb);
    const limitY = limit === undefined ? null : Math.round(r - 2 * r * limit);
    for (let y = -mid; y <= mid; y++) {
      for (let x = -mid; x <= mid; x++) {
        const d = Math.hypot(x, y);
        let c = 0;
        if (d > mid) c = 0;
        else if (d > r + 2) c = ink;
        else if (d > r) c = x + y < -r * 0.5 ? iron[3] : x + y < r * 0.4 ? iron[2] : iron[1];
        else if (d > r - 1) c = ink;
        else {
          const wave = Math.sin(x * 0.28 + time * (boiling ? 7 : 2)) * (boiling ? 2 : 1) + Math.sin(x * 0.13 - time * 1.6);
          const surface = fill <= 0 ? r : fill >= 1 ? -r - 3 : r - 2 * r * fill + wave;
          if (y < surface) c = d > r - 3 ? glass : empty;
          else if (y < surface + 1.3) c = colors[4];
          else {
            const swirl = Math.sin(x * 0.22 + Math.sin(y * 0.17 + time) * 2 + time * (boiling ? 3 : 0.8)) * 0.55;
            const dither = (DITHER[((y + 64) & 3) * 4 + ((x + 64) & 3)] / 16 - 0.5) * 0.8;
            const shade = 1.9 - ((x + y * 0.9) / r) * 1.1 - (d / r) ** 4 * 1.1 + swirl + dither;
            c = colors[Math.max(0, Math.min(3, Math.round(shade)))];
            if (boiling && Math.sin(x * 12.9 + Math.floor(y + time * 22) * 78.2) > 0.985) c = colors[4];
          }
          if (y === limitY && (x & 1) === 0) c = rgb(PALETTE.CRIMSON);
          const glint = Math.hypot(x + r * 0.42, y + r * 0.48) < r * 0.13;
          const edge = Math.abs(d - r * 0.8) < 0.7 && x < -r * 0.3 && y < -r * 0.1 && y > -r * 0.6;
          if (glint || edge) c = shine;
        }
        this.pixels[(y + mid) * ORB_SIZE + x + mid] = c;
      }
    }
    this.ctx.putImageData(this.image, 0, 0);
    return this.canvas;
  }
}

export class SkillBar {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly health = new Orb();
  private readonly heat = new Orb();
  private readonly skills: (SkillDef | undefined)[] = [];
  private paintedAt = -1;
  private shownHp = 1;
  private shownHeat = 0;
  private readonly fire = new OrbFire();
  /** How tall the fire around the Heat orb is now. */
  private flame = 0;

  constructor() {
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d')!;
  }

  /**
   * Draws onto `ctx`, whose units are `unit` screen pixels wide. `write` puts
   * down outlined words in the same units. Returns how tall the bar is.
   */
  public draw(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    weaponIcon: HTMLCanvasElement,
    view: { w: number; h: number; unit: number },
    write: Write
  ): number {
    const p = engine.player;
    const now = performance.now() / 1000;
    if (now - this.paintedAt >= PAINT_SEC || now < this.paintedAt) {
      for (let slot = 0; slot < SLOTS; slot++) this.skills[slot] = getSkill(p.gear.skills[slot]);
      this.paint(p, weaponIcon, now, engine.room.mission?.kind === 'survive');
      this.paintedAt = now;
    }

    const fit = (view.h * view.unit) / BASE_H;
    const px = (fit < 2 ? fit : Math.floor(fit)) / view.unit;
    const left = Math.round(((view.w - W * px) / 2) * view.unit) / view.unit;
    const top = Math.round((view.h - H * px) * view.unit) / view.unit;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    // Behind the bar, so it never covers the dash slot.
    if (this.flame > 0.5) {
      const { canvas, midX, midY } = this.fire;
      ctx.drawImage(canvas, left + (HEAT_X - midX) * px, top + (ORB_Y - midY) * px, canvas.width * px, canvas.height * px);
    }
    ctx.drawImage(this.canvas, left, top, W * px, H * px);
    ctx.restore();

    const say = (text: string, x: number, y: number, size: number, color: string) => write(text, left + x * px, top + y * px, size * px, color);
    const middle = (cell: number) => SLOTS_X + cell * STEP + SLOT / 2;
    // A Reflex gem moves a skill's key to the dash. Auto-fire runs label themselves instead.
    const survive = engine.room.mission?.kind === 'survive';
    const keyLabels = p.viralAuto
      ? survive
        ? ['AUTO', ...SLOT_KEYS.map((_, slot) => (!this.skills[slot] ? '' : this.skills[slot]?.kind === 'vent' ? 'SPACE' : 'AUTO')), 'SHIFT/E']
        : ['AUTO', ...SLOT_KEYS.map((_, slot) => (this.skills[slot]?.kind === 'vent' ? 'RELEASE' : 'AUTO')), 'SPACE']
      : ['LMB', ...SLOT_KEYS.map((key, slot) => (boostFor(p, slot).gems.includes('reflex') ? 'DASH' : key)), 'SPACE'];
    keyLabels.forEach((key, cell) => say(key, middle(cell), SLOTS_Y - 5, key.length > 3 ? 6.5 : 7.5, PALETTE.BONE_SHADE));
    for (let slot = 0; slot < SLOTS; slot++) {
      const wait = waitFor(p, slot);
      if (wait > 0) say(wait > 1 ? String(Math.ceil(wait)) : wait.toFixed(1), middle(slot + 1), SLOTS_Y + SLOT / 2, 12, SHINE);
    }
    say(`${Math.ceil(p.hp)}/${p.maxHp}`, HEALTH_X, ORB_Y + 2, 10, SHINE);
    if (p.ward >= 1) say(`WARD ${Math.ceil(p.ward)}`, HEALTH_X, ORB_Y - 9, 7, '#7fe8ff');
    say(`LV ${p.level}`, HEALTH_X, ORB_Y - ORB_R - 8, 8, PALETTE.GOLD);
    if (survive && p.burntOut) {
      say('SPACE', HEAT_X, ORB_Y + 2, 9, SHINE);
      say('COOL DOWN!', HEAT_X, ORB_Y - ORB_R - 8, 9, PALETTE.GOLD);
    } else if (p.burnoutTimer > 0) say('BURNOUT', HEAT_X, ORB_Y - ORB_R - 8, 8, '#b8c0d8');
    else if (keeps(p, 'thermal_debt')) say('DEBT', HEAT_X, ORB_Y - ORB_R - 8, 8, PALETTE.CRIMSON);
    else if (keeps(p, 'inversion')) say(`CHARGE ${Math.floor(p.charge)}`, HEAT_X, ORB_Y - ORB_R - 8, 8, isEmpowered(p, 'attack') ? PALETTE.CYAN : PALETTE.BONE_SHADE);
    else if (survive && p.heat >= 85) {
      // The big word is the HUD's Release prompt, above the bar; the orb names the window.
      say('SPACE', HEAT_X, ORB_Y + 2, 9, SHINE);
      say(`PERFECT ${Math.floor(p.heat)}% · 2× XP`, HEAT_X, ORB_Y - ORB_R - 8, 8, '#ffd166');
    }
    else if (p.inOverdrive) say(`OVERDRIVE ${Math.floor(p.heat)}%`, HEAT_X, ORB_Y - ORB_R - 8, 8, PALETTE.EMBER_BRIGHT);
    else if (survive && p.heat >= 1) say(`HEAT ${Math.floor(p.heat)}%`, HEAT_X, ORB_Y - ORB_R - 8, 8, PALETTE.EMBER_BRIGHT);
    return H * px;
  }

  private rect(x: number, y: number, w: number, h: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, y, w, h);
  }

  private paint(p: Player, weaponIcon: HTMLCanvasElement, now: number, survive = false): void {
    const { ctx } = this;
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = false;

    const span = HEAT_X - HEALTH_X;
    this.rect(HEALTH_X, SLOTS_Y - 4, span, 34, INK);
    this.rect(HEALTH_X, SLOTS_Y - 3, span, 1, IRON[2]);
    this.rect(HEALTH_X, SLOTS_Y - 2, span, 31, IRON[0]);
    this.rect(HEALTH_X, SLOTS_Y + 28, span, 1, IRON[1]);
    const xpW = CELLS * STEP - 2;
    this.rect(SLOTS_X, SLOTS_Y + 26, xpW, 3, INK);
    this.rect(SLOTS_X, SLOTS_Y + 27, Math.round(Math.min(1, p.xp / p.xpToNext) * xpW), 1, PALETTE.CYAN);

    this.cell(0, weaponIcon, { rim: IRON[2] });
    this.skills.forEach((skill, slot) => {
      if (!skill) {
        this.cell(slot + 1, null, { rim: IRON[1], dim: true, plain: true });
        return;
      }
      const aura = skill.kind === 'aura';
      const on = aura && isAuraOn(p, slot);
      const empowered = (skill.kind === 'attack' && p.warCries > 0) || (skill.kind !== 'vent' && isEmpowered(p, skill.kind));
      const whole = cooldownOf(p, slot);
      const charges = chargesOf(p, slot);
      const need = heatNeeded(p, slot);
      // Evolved skills wear the evolution star on their slot (Last Stand run builds only).
      const evo = survive ? evolutionForSkill(p, skill.id) : undefined;
      const icon = evo
        ? penIcon(`evo-slot:${skill.id}:${evo}`, (pen) => {
            skill.icon(pen);
            drawEvolutionBadge(pen, getEvolution(evo)?.color ?? '#ffffff');
          })
        : skillIcon(skill);
      this.cell(slot + 1, icon, {
        rim: on ? PALETTE.GOLD : empowered ? PALETTE.EMBER : IRON[2],
        back: on ? '#3a1a12' : undefined,
        dim: aura ? !on : Boolean((skill.kind === 'vent' && p.burnoutTimer > 0) || (need > 0 && (p.burnoutTimer > 0 || p.heat < need)) || skill.blocked?.(p)),
        wait: whole > 0 ? waitFor(p, slot) / whole : 0,
        pips: (p.relics[`skill:${skill.id}`] ?? 0) > 0 ? [p.relics[`skill:${skill.id}`] ?? 0, 5] : skill.kind === 'aura' ? undefined : skill.pips?.(p, p.gear.forms[slot]),
        charges: charges > 1 ? [charges - Math.ceil((p.cooldowns[slot] - 0.05) / whole), charges] : undefined,
        gems: p.gear.gems[slot].map((id) => getGem(id)?.colors[1] ?? IRON[1]),
      });
    });
    const charging = p.dashCharges < p.maxDashCharges ? 1 - p.dashCooldownTimer / p.stats.dashCooldown : 0;
    this.cell(DASH, null, { rim: IRON[2], wait: p.dashCharges === 0 ? charging : 0, pips: [p.dashCharges, p.maxDashCharges] });

    this.shownHp += (Math.max(0, p.hp / p.maxHp) - this.shownHp) * 0.35;
    this.shownHeat += (p.heat / 100 - this.shownHeat) * 0.5;
    const burnt = p.burnoutTimer > 0 || (survive && Boolean(p.burntOut));
    const limit = (survive ? 100 : heatLimit(p)) / 100;
    this.orb(HEALTH_X, this.health.paint(now, { ramp: BLOOD, fill: this.shownHp, boiling: p.hp <= p.maxHp * 0.25 }));
    const raging = survive && p.inOverdrive && !burnt;
    const hot = raging && p.heat >= HOT;
    const white = hot && p.heat >= NEARLY_BURNT && Math.floor(now * 6) % 2 === 0;
    this.orb(
      HEAT_X,
      this.heat.paint(
        now,
        burnt
          ? { ramp: ASH, fill: 1, boiling: false }
          : {
              ramp: white ? WHITE_HOT : hot ? BLUE : FIRE,
              fill: this.shownHeat,
              boiling: p.inOverdrive,
              limit: limit < 1 ? limit : undefined,
              rim: raging ? BLUE_IRON : undefined,
            }
      )
    );
    if (burnt) this.crack();

    // It smoulders in Overdrive, and roars once a Release is worth making.
    const tall = !raging ? 0 : hot ? (p.heat >= NEARLY_BURNT ? 27 : 21) : 8;
    this.flame += (tall - this.flame) * 0.3;
    if (this.flame > 0.5) this.fire.paint(now, ORB_R + 2, this.flame);
  }

  private cell(
    index: number,
    icon: HTMLCanvasElement | null,
    {
      rim,
      back = '#171422',
      dim,
      wait = 0,
      pips,
      charges,
      gems = [],
      plain = false,
    }: { rim: string; back?: string; dim?: boolean; wait?: number; pips?: [number, number]; charges?: [number, number]; gems?: string[]; plain?: boolean }
  ): void {
    const x = SLOTS_X + index * STEP;
    const y = SLOTS_Y;
    this.rect(x, y, SLOT, SLOT, INK);
    this.rect(x + 1, y + 1, SLOT - 2, SLOT - 2, rim);
    this.rect(x + 2, y + 2, SLOT - 4, SLOT - 4, INK);
    this.rect(x + 3, y + 3, SLOT - 6, SLOT - 6, back);
    if (icon) this.ctx.drawImage(icon, x + 3, y + 3, 18, 18);
    else if (!plain) this.chevrons(x + 3, y + 2);
    this.ctx.globalAlpha = 0.72;
    if (dim) this.rect(x + 2, y + 2, SLOT - 4, SLOT - 4, INK);
    const shade = Math.ceil((SLOT - 4) * Math.min(1, wait));
    if (shade > 0) this.rect(x + 2, y + SLOT - 2 - shade, SLOT - 4, shade, INK);
    this.ctx.globalAlpha = 1;
    // Socketed gems sit on the top edge, spare charges down the right.
    gems.forEach((color, i) => {
      this.rect(x + 2 + i * 5, y, 5, 4, INK);
      this.rect(x + 3 + i * 5, y, 3, 3, color);
      this.rect(x + 3 + i * 5, y, 1, 1, SHINE);
    });
    for (let i = 0; charges && i < charges[1]; i++) {
      this.rect(x + SLOT - 4, y + SLOT - 8 - i * 5, 4, 5, INK);
      this.rect(x + SLOT - 3, y + SLOT - 7 - i * 5, 2, 3, i < charges[0] ? PALETTE.CYAN : IRON[1]);
    }
    if (pips) {
      const [lit, of] = pips;
      for (let i = 0; i < of; i++) {
        const px = x + SLOT / 2 - of * 2.5 + i * 5;
        this.rect(Math.floor(px), y + SLOT - 5, 5, 4, INK);
        this.rect(Math.floor(px) + 1, y + SLOT - 4, 3, 2, i < lit ? PALETTE.GOLD : IRON[1]);
      }
    }
  }

  private chevrons(x: number, y: number): void {
    for (const left of [3, 9]) {
      for (let i = 0; i < 5; i++) {
        this.rect(x + left + i, y + 3 + i, 2, 1, PALETTE.CYAN);
        this.rect(x + left + i, y + 12 - i, 2, 1, PALETTE.CYAN);
      }
    }
  }

  private orb(x: number, image: HTMLCanvasElement): void {
    this.ctx.drawImage(image, x - ORB_R - 3, ORB_Y - ORB_R - 3);
    for (const [dx, dy] of [[0, -ORB_R - 2], [-ORB_R - 2, 0], [ORB_R + 2, 0]]) {
      this.rect(x + dx - 2, ORB_Y + dy - 2, 5, 5, INK);
      this.rect(x + dx - 1, ORB_Y + dy - 1, 3, 3, PALETTE.GOLD_DARK);
      this.rect(x + dx - 1, ORB_Y + dy - 1, 2, 2, PALETTE.GOLD);
    }
  }

  private crack(): void {
    const turns = [1, 0, -1, 1, 1, -1, -1, 0];
    let x = HEAT_X - 3;
    const top = ORB_Y - ORB_R + 2;
    for (let i = 0; i < 2 * ORB_R - 5; i++) {
      this.rect(x, top + i, 1, 1, INK);
      this.rect(x + 1, top + i, 1, 1, '#b8c0d8');
      x += turns[i % 8];
      if (i % 9 === 5) for (let k = 1; k < 9; k++) this.rect(x + (i % 2 ? k : -k), top + i + (k >> 1), 1, 1, INK);
    }
  }
}
