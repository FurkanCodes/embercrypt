import { TILE_SIZE } from '../roomSize';
import type { Prop, PropKind, RoomState } from '../types';
import type { UnlitFxPool } from './billboardPool';
import type { PieceKind, SolidPropPool } from './solidProps';
import type { ThreeTextureCache } from './textures';

interface Piece {
  kind: PieceKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Tilt, turn and roll, then how fast each changes. */
  rot: [number, number, number];
  spin: [number, number, number];
  scale: number;
  age: number;
}

/** Dust hanging where something broke, or an ember from a snuffed candle. */
interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: string;
  ember: boolean;
  age: number;
  life: number;
}

const DUST: Record<PieceKind, string> = {
  plank: '#7a5a42',
  shard: '#6f6290',
  chip: '#8b84a4',
  slab: '#8b84a4',
  bone: '#a89c82',
  wax: '#5d566e',
  iron: '#5d566e',
};
const EMBER = '#ff9a3d';
const DUST_ALPHA = 0.34;
const MAX_PUFFS = 48;
const MAX_PIECES = 90;
const GRAVITY = 260;
const LIE_SEC = 3.5;
const SHRINK_SEC = 0.4;
/** Height of a lying piece's centre. */
const REST_Y = 0.7;

const BREAKS: Partial<Record<PropKind, { kind: PieceKind; count: number; speed: number }>> = {
  urn: { kind: 'shard', count: 10, speed: 42 },
  crate: { kind: 'plank', count: 10, speed: 46 },
  barrel: { kind: 'plank', count: 8, speed: 105 },
};

/** Loose pieces that fly, bounce and lie about for a while. Looks only; nothing collides with them. */
export class Debris {
  private readonly pieces: Piece[] = [];
  private readonly puffs: Puff[] = [];
  private standing = new Map<number, Prop>();

  public clear(): void {
    this.pieces.length = 0;
    this.puffs.length = 0;
    this.standing.clear();
  }

  /** Breaks something into its pieces, with a little dust. More pieces raise more of it. */
  public smash(pieces: [kind: PieceKind, count: number][], x: number, z: number, speed: number): void {
    let total = 0;
    for (const [kind, count] of pieces) {
      this.fling(kind, count, x, 6, z, speed);
      total += count;
    }
    const [main] = pieces[0];
    const puffs = Math.min(8, 2 + Math.round(total / 3));
    for (let i = 0; i < puffs; i++) {
      const a = ((i + Math.random()) / puffs) * Math.PI * 2;
      const v = 8 + Math.random() * 10 + total * 0.4;
      this.addPuff(x, z, Math.cos(a) * v, 5 + Math.random() * 6, Math.sin(a) * v * 0.7, 6 + Math.random() * 3 + total * 0.12, DUST[main], false);
    }
    for (let i = 0; main === 'wax' && i < 4; i++) {
      this.addPuff(x, z, (Math.random() - 0.5) * 16, 16 + Math.random() * 14, (Math.random() - 0.5) * 8, 1.3, EMBER, true);
    }
  }

  private addPuff(x: number, z: number, vx: number, vy: number, vz: number, size: number, color: string, ember: boolean): void {
    if (this.puffs.length >= MAX_PUFFS) this.puffs.shift();
    this.puffs.push({ x, y: 3, z, vx, vy, vz, size, color, ember, age: 0, life: 0.45 + Math.random() * 0.35 });
  }

  /** Throws pieces from a point, mostly towards (dirX, dirZ). */
  public fling(kind: PieceKind, count: number, x: number, y: number, z: number, speed: number, dirX = 0, dirZ = 0): void {
    for (let i = 0; i < count; i++) {
      if (this.pieces.length >= MAX_PIECES) this.pieces.shift();
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      const turn = () => (Math.random() - 0.5) * 22;
      this.pieces.push({
        kind,
        x: x + Math.cos(a) * 2,
        y: y * (0.6 + Math.random() * 0.8),
        z: z + Math.sin(a) * 2,
        vx: (Math.cos(a) * 0.7 + dirX) * v,
        vy: 30 + Math.random() * 55,
        vz: (Math.sin(a) * 0.7 + dirZ) * v,
        rot: [Math.random() * 6, Math.random() * 6, Math.random() * 6],
        spin: [turn(), turn(), turn()],
        scale: 0.65 + Math.random() * 0.6,
        age: 0,
      });
    }
  }

  /** Spots props that broke since the last frame, so a guest needs no word from the host. */
  public watch(props: readonly Prop[]): void {
    const now = new Map(props.filter((p) => BREAKS[p.kind]).map((p) => [p.id, p]));
    for (const [id, prop] of this.standing) {
      if (now.has(id)) continue;
      const { kind, count, speed } = BREAKS[prop.kind]!;
      // A barrel's own explosion hides any dust.
      if (prop.kind === 'barrel') this.fling(kind, count, prop.x, 6, prop.y, speed);
      else this.smash([[kind, count]], prop.x, prop.y, speed);
    }
    this.standing = now;
  }

  public update(room: RoomState, dt: number): void {
    const tileAt = (x: number, z: number) => room.tiles[Math.floor(z / TILE_SIZE)]?.[Math.floor(x / TILE_SIZE)] ?? 'wall';
    const blocked = (x: number, z: number) => {
      const t = tileAt(x, z);
      return t === 'wall' || t === 'pillar';
    };
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.puffs.splice(i, 1);
        continue;
      }
      const drag = Math.exp(-3 * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i];
      p.age += dt;
      if (p.age > LIE_SEC + SHRINK_SEC || p.y < -40) {
        this.pieces.splice(i, 1);
        continue;
      }
      // Chips fly out of the stone itself, so only open floor can be left.
      const inside = blocked(p.x, p.z);
      if (!inside && blocked(p.x + p.vx * dt, p.z)) p.vx *= -0.4;
      if (!inside && blocked(p.x, p.z + p.vz * dt)) p.vz *= -0.4;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.vy -= GRAVITY * dt;
      p.y += p.vy * dt;
      for (let k = 0; k < 3; k++) p.rot[k] += p.spin[k] * dt;
      const overPit = tileAt(p.x, p.z) === 'chasm';
      if (p.y > REST_Y || overPit) continue;
      p.y = REST_Y;
      p.vy = p.vy < -40 ? p.vy * -0.35 : 0;
      p.vx *= 0.55;
      p.vz *= 0.55;
      for (let k = 0; k < 3; k++) p.spin[k] *= 0.5;
      // Tip over onto the nearest flat side.
      const settle = Math.min(1, dt * 14);
      for (const k of [0, 2]) p.rot[k] += (Math.round(p.rot[k] / Math.PI) * Math.PI - p.rot[k]) * settle;
    }
  }

  public draw(pool: SolidPropPool, fx: UnlitFxPool, textures: ThreeTextureCache): void {
    for (const p of this.puffs) {
      const t = p.age / p.life;
      const size = p.ember ? p.size : p.size * (0.6 + t * 0.8);
      fx.acquire({
        tex: p.ember ? textures.whiteTexture : textures.pixelSmokeTexture,
        x: p.x,
        y: p.y,
        z: p.z,
        w: size,
        h: size,
        color: p.color,
        alpha: (1 - t) * (p.ember ? 0.9 : DUST_ALPHA),
        additive: p.ember,
        rotX: -0.4,
      });
    }
    for (const p of this.pieces) {
      const left = Math.min(1, (LIE_SEC + SHRINK_SEC - p.age) / SHRINK_SEC);
      pool.addPiece(p.kind, p.x, p.y, p.z, p.rot, p.scale * Math.max(0.01, left));
    }
  }
}
