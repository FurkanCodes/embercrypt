import { ORB_SHOTS } from '../orbShots';
import type { BossSnapshot, PartyMember, WorldSnapshot } from '../net';
import type { Enemy, EnemyKind, EnemyState, Pickup, Player, Projectile, ProjectileStyle, Prop, RoomState, Vec2 } from '../types';
import { enemyRadius } from '../rooms';
import { LAST_STAND } from '../balance';
import { ELEMENTS } from '../elements';
import { markBroken } from '../scenery';
import { getUpgradeById, surviveDesc } from '../upgrades';
import { correctProjectile, glideTo } from './guestMotion';

/**
 * Packs what guests see into flat lists of whole numbers. Lists like these zip
 * down to a few bytes per monster; objects with names cost about ten times more.
 * Each pack function and its unpack twin must read and write in the same order.
 */

type Numbers = number[];

/** What a guest is told about, measured from their hero. Wider than any screen, so nothing pops in. */
export function isNearPlayer(room: RoomState, p: Vec2, at: Vec2): boolean {
  if (!room.area) return true;
  const dy = at.y - p.y;
  return Math.abs(at.x - p.x) < 560 && dy > -480 && dy < 300;
}

const KINDS: EnemyKind[] = ['slime', 'mini_slime', 'skeleton', 'imp', 'brute', 'shade', 'bat', 'bloater', 'archer', 'leech'];
const STATES: EnemyState[] = ['spawning', 'chase', 'windup', 'attack', 'recover'];
const PICKUPS: Pickup['kind'][] = ['xp', 'gold', 'heart', 'gem', 'dust', 'iron', 'soul'];
const STYLES: (ProjectileStyle | undefined)[] = [
  undefined,
  'wand',
  'scattergun',
  'lance',
  'enemy_imp',
  'enemy_skeleton',
  'enemy_shade',
  'enemy_seraph',
  'enemy_warden',
  'orb',
  'storm',
  'moth',
  'slug',
  'shell',
  'flame',
  'spear',
  'quake',
  // The plain 'orb' is listed above.
  ...ORB_SHOTS.map((shot) => shot.style).filter((style) => style !== 'orb'),
  'enemy_arrow',
];
const MODALS: Player['localModal'][] = ['none', 'merchant', 'shrine'];

const bits = (...on: unknown[]): number => on.reduce<number>((sum, b, i) => sum + (b ? 1 << i : 0), 0);

/** Walks along a list of numbers. */
class Reader {
  private i = 0;
  constructor(private readonly list: Numbers) {}
  public get more(): boolean {
    return this.i < this.list.length;
  }
  public next(): number {
    return this.list[this.i++] ?? 0;
  }
}

export function packMobs(mobs: Enemy[], now: number, players: Player[]): Numbers {
  const out: Numbers = [];
  let lastId = 0;
  for (const e of mobs) {
    const waking = e.rushes && e.stateTimer > 0;
    const hurt = e.hp < e.maxHp;
    // The mark takes two bits: none, or one of the three.
    const mark = e.mark ? ELEMENTS.indexOf(e.mark) + 1 : 0;
    const flags = bits(e.facing < 0, e.asleep, e.minor, e.elite, e.rushes, waking, e.flashTimer > 0, e.slowTimer > 0, e.soldier, e.roaming, hurt, e.champion, mark & 1, mark & 2, e.trait === 'armoured' || e.trait === 'mender', e.trait === 'warded' || e.trait === 'mender', (e.frozen ?? 0) > 0, e.miniBoss === 'king_slime', e.miniBoss === 'crypt_brute', e.bloaterFuseAt !== undefined, e.kind === 'leech' && ((e.leechDrankBy && Object.keys(e.leechDrankBy).length > 0) || e.leechVictimId !== undefined));
    // Room for sixteen kinds of monster.
    out.push(e.id - lastId, KINDS.indexOf(e.kind) + STATES.indexOf(e.state) * 16 + flags * 128, Math.round(e.x * 2), Math.round(e.y * 2));
    lastId = e.id;
    if (hurt || e.elite) out.push(Math.ceil(e.hp), e.maxHp);
    if (e.trait === 'warded') out.push(Math.ceil(e.barrier ?? 0));
    if (e.state !== 'chase') {
      const whole = e.state === 'spawning' ? e.spawnDuration : e.telegraphDuration;
      out.push(Math.round(e.stateTimer * 100), Math.round(whole * 100), Math.round(e.telegraphX), Math.round(e.telegraphY));
    }
    if (e.bloaterFuseAt !== undefined) out.push(Math.round(Math.max(0, e.bloaterFuseAt - now) * 100));
    if (e.kind === 'leech' && ((e.leechDrankBy && Object.keys(e.leechDrankBy).length > 0) || e.leechVictimId !== undefined)) {
      const entries = Object.entries(e.leechDrankBy ?? {});
      const victimSlot = e.leechVictimId !== undefined ? (players.find((pl) => pl.id === e.leechVictimId)?.slot ?? -1) : -1;
      out.push(victimSlot, entries.length);
      for (const [vid, amt] of entries) out.push(players.find((pl) => pl.id === vid)?.slot ?? -1, Math.round(amt * 10));
    }
  }
  return out;
}

function newMob(id: number, x: number, y: number): Enemy {
  return {
    id,
    kind: 'slime',
    x,
    y,
    vx: 0,
    vy: 0,
    radius: 7,
    hp: 1,
    maxHp: 1,
    speed: 0,
    damage: 1,
    xpValue: 0,
    scoreValue: 0,
    state: 'chase',
    stateTimer: 0,
    spawnDuration: 0.5,
    telegraphDuration: 0.4,
    telegraphX: x,
    telegraphY: y,
    chargeDirX: 0,
    chargeDirY: 1,
    flashTimer: 0,
    animTime: 0.2 + Math.random() * 2,
    facing: 1,
    bossPhase: 1,
    bossPatternIndex: 0,
    slowTimer: 0,
    slowFactor: 0.5,
    blinkCooldown: 0,
    hazardCooldown: 0,
  };
}

export function unpackMobs(list: Numbers, known: Map<number, Enemy>, now: number, players: Player[]): Enemy[] {
  const read = new Reader(list);
  const out: Enemy[] = [];
  let id = 0;
  while (read.more) {
    id += read.next();
    const code = read.next();
    const x = read.next() / 2;
    const y = read.next() / 2;
    const old = known.get(id);
    const e = old ?? newMob(id, x, y);
    const on = (bit: number) => Boolean((code >> (7 + bit)) & 1);
    e.kind = KINDS[code & 15] ?? 'slime';
    e.state = STATES[(code >> 4) & 7] ?? 'chase';
    e.radius = enemyRadius(e.kind);
    e.miniBoss = on(17) ? 'king_slime' : on(18) ? 'crypt_brute' : undefined;
    if (e.miniBoss) {
      e.radius = LAST_STAND.miniBosses[e.miniBoss].radius;
      e.name = e.miniBoss === 'king_slime' ? 'King Slime' : 'Crypt Brute';
    }
    e.facing = on(0) ? -1 : 1;
    e.asleep = on(1);
    e.minor = on(2);
    e.elite = on(3);
    e.rushes = on(4);
    e.stateTimer = on(5) ? 1 : 0;
    e.flashTimer = on(6) ? 0.08 : 0;
    e.slowTimer = on(7) ? 1 : 0;
    e.soldier = on(8);
    e.roaming = on(9);
    e.champion = on(11);
    e.mark = ELEMENTS[(on(12) ? 1 : 0) + (on(13) ? 2 : 0) - 1];
    const told = on(10) || e.elite;
    e.hp = told ? read.next() : 1;
    e.maxHp = told ? read.next() : 1;
    e.trait = ([undefined, 'armoured', 'warded', 'mender'] as const)[(on(14) ? 1 : 0) + (on(15) ? 2 : 0)];
    e.frozen = on(16) ? 1 : 0;
    if (e.trait === 'warded') e.barrier = read.next();
    if (e.state !== 'chase') {
      e.stateTimer = read.next() / 100;
      e.spawnDuration = e.telegraphDuration = read.next() / 100;
      e.telegraphX = read.next();
      e.telegraphY = read.next();
    }
    e.bloaterFuseAt = on(19) ? now + read.next() / 100 : undefined;
    if (on(20)) {
      const victimSlot = read.next();
      const count = read.next();
      e.leechVictimId = victimSlot >= 0 ? players.find((pl) => pl.slot === victimSlot)?.id : undefined;
      e.leechDrankBy = {};
      for (let i = 0; i < count; i++) {
        const slot = read.next();
        const amt = read.next() / 10;
        const owner = players.find((pl) => pl.slot === slot);
        if (owner && amt > 0) e.leechDrankBy[owner.id] = amt;
      }
    } else {
      e.leechVictimId = undefined;
      e.leechDrankBy = undefined;
    }
    glideTo(e, x, y, !old);
    out.push(e);
  }
  return out;
}

/** Bosses and their decoys are few and change a lot, so they travel whole. */
export function packBoss(e: Enemy): BossSnapshot {
  const { id, kind, bossVariant, name, x, y, vx, vy, radius, hp, maxHp, state, stateTimer, spawnDuration, telegraphDuration } = e;
  const { telegraphX, telegraphY, flashTimer, facing, bossPatternIndex, slowTimer, mark, isDecoy, frozen } = e;
  const { bossCycleState, bossBreak, bossBreakMax, telegraphKind, telegraphRadius } = e;
  return {
    id, kind, bossVariant, name, x, y, vx, vy, radius, hp, maxHp, state, stateTimer, spawnDuration, telegraphDuration,
    telegraphX, telegraphY, flashTimer, facing, bossPatternIndex, slowTimer, mark, isDecoy, frozen,
    bossCycleState, bossBreak, bossBreakMax, telegraphKind, telegraphRadius,
  };
}

export function unpackBoss({ x, y, ...rest }: BossSnapshot, known: Map<number, Enemy>): Enemy {
  const old = known.get(rest.id);
  // JSON drops undefined optional fields, so clear stale marks/telegraphs before assigning.
  const e = Object.assign(
    old ?? newMob(rest.id, x, y),
    { mark: undefined, telegraphKind: undefined, telegraphRadius: undefined, bossCycleState: undefined, bossBreak: undefined, bossBreakMax: undefined },
    rest
  );
  glideTo(e, x, y, !old);
  return e;
}

export function packShots(shots: Projectile[]): { nums: Numbers; tints: string[] } {
  const nums: Numbers = [];
  const tints: string[] = [];
  const tint = (color: string): number => {
    if (!tints.includes(color)) tints.push(color);
    return tints.indexOf(color);
  };
  let lastId = 0;
  for (const s of shots) {
    nums.push(
      s.id - lastId,
      bits(s.owner === 'enemy', s.isCrit) + STYLES.indexOf(s.style) * 4,
      tint(s.color),
      tint(s.coreColor),
      Math.round(s.x * 2),
      Math.round(s.y * 2),
      Math.round(s.vx),
      Math.round(s.vy),
      Math.round(s.radius * 10)
    );
    lastId = s.id;
  }
  return { nums, tints };
}

export function unpackShots(list: Numbers, tints: string[], known: Map<number, Projectile>): Projectile[] {
  const read = new Reader(list);
  const out: Projectile[] = [];
  let id = 0;
  while (read.more) {
    id += read.next();
    const code = read.next();
    const color = tints[read.next()] ?? '#ffffff';
    const coreColor = tints[read.next()] ?? '#ffffff';
    const x = read.next() / 2;
    const y = read.next() / 2;
    const moving = { vx: read.next(), vy: read.next(), radius: read.next() / 10 };
    const old = known.get(id);
    if (old) {
      correctProjectile(old, x, y);
      out.push(Object.assign(old, moving, { color, coreColor }));
      continue;
    }
    out.push({
      id,
      owner: code & 1 ? 'enemy' : 'player',
      isCrit: Boolean(code & 2),
      style: STYLES[code >> 2],
      x,
      y,
      ...moving,
      color,
      coreColor,
      damage: 0,
      knockback: 0,
      pierceLeft: 0,
      bouncesLeft: 0,
      homing: false,
      life: 1,
      hitIds: new Set<number>(),
      trail: [],
    });
  }
  return out;
}

export function packPickups(pickups: Pickup[]): Numbers {
  let lastId = 0;
  return pickups.flatMap((p) => {
    const step = p.id - lastId;
    lastId = p.id;
    return [step, PICKUPS.indexOf(p.kind), Math.round(p.x), Math.round(p.y)];
  });
}

export function unpackPickups(list: Numbers, known: Map<number, Pickup>): Pickup[] {
  const read = new Reader(list);
  const out: Pickup[] = [];
  let id = 0;
  while (read.more) {
    id += read.next();
    const kind = PICKUPS[read.next()] ?? 'xp';
    const x = read.next();
    const y = read.next();
    const old = known.get(id);
    const p = old ?? { id, kind, x, y, vx: 0, vy: 0, value: 0, bobPhase: Math.random() * 6, life: 10 };
    glideTo(p, x, y, !old);
    out.push(p);
  }
  return out;
}

/** Numbers about a hero that change all the time, and how finely each is sent. */
const HERO_NUMBERS = {
  x: 10,
  y: 10,
  aimAngle: 100,
  hp: 1,
  maxHp: 1,
  dashCharges: 1,
  dashTimer: 100,
  dashCooldownTimer: 50,
  invulnTimer: 50,
  flashTimer: 100,
  heat: 1,
  burnoutTimer: 50,
  charge: 1,
  ward: 1,
  recoilTimer: 100,
  gold: 1,
  kills: 1,
  score: 1,
  reviveProgress: 100,
  attackAnimTimer: 100,
  attackAnimDuration: 100,
  castTimer: 100,
  castDuration: 100,
  dashEndSquash: 100,
  hurtVignetteTimer: 50,
  burnoutFlashTimer: 50,
  aurasOn: 1,
  warCries: 1,
  ashSkin: 1,
  tideCharge: 1,
  aegisTimer: 100,
  aegisAngle: 100,
  burntOut: 1,
} as const;
const HERO_KEYS = Object.keys(HERO_NUMBERS) as (keyof typeof HERO_NUMBERS)[];

export function packHero(p: Player): Numbers {
  const flags = bits(p.facing < 0, p.moving, p.inLightPool, p.inOverdrive, p.downed, p.aegisEmpowered, p.extracted);
  return [p.slot, flags + MODALS.indexOf(p.localModal) * 128, ...HERO_KEYS.map((key) => Math.round((p[key] as number) * HERO_NUMBERS[key])), ...p.cooldowns.map((sec) => Math.ceil(sec * 20))];
}

export function unpackHero([, code, ...nums]: Numbers, p: Player, instant: boolean): void {
  const { x, y } = p;
  HERO_KEYS.forEach((key, i) => {
    if (key === 'burntOut') return;
    (p as unknown as Record<string, number>)[key] = (nums[i] ?? 0) / HERO_NUMBERS[key];
  });
  p.cooldowns = p.cooldowns.map((_, slot) => (nums[HERO_KEYS.length + slot] ?? 0) / 20);
  const to = { x: p.x, y: p.y };
  p.x = x;
  p.y = y;
  glideTo(p, to.x, to.y, instant);
  p.facing = code & 1 ? -1 : 1;
  p.moving = Boolean(code & 2);
  p.inLightPool = Boolean(code & 4);
  p.inOverdrive = Boolean(code & 8);
  p.downed = Boolean(code & 16);
  p.aegisEmpowered = Boolean(code & 32);
  p.extracted = Boolean(code & 64);
  p.burntOut = (nums[HERO_KEYS.indexOf('burntOut')] ?? 0) > 0;
  p.localModal = MODALS[code >> 7] ?? 'none';
}

/** The rest about a hero: rarely changes, and must not get lost. */
export function packMember(p: Player): PartyMember {
  return {
    id: p.id,
    slot: p.slot,
    name: p.name,
    accentColor: p.accentColor,
    weaponId: p.weaponId,
    gear: p.gear,
    finds: p.finds,
    gemFinds: p.gemFinds,
    matFinds: p.matFinds,
    bossGemFinds: p.bossGemFinds,
    bossKills: p.bossKills,
    maxDashCharges: p.maxDashCharges,
    dashCooldown: p.stats.dashCooldown,
    lightRadiusMult: p.stats.lightRadiusMult,
    rerolls: p.rerolls,
    selfRevives: p.selfRevives,
    pickQueue: p.pickQueue,
    offer: p.draftChoices.map((c) => c.id),
    merchantItems: p.merchantItems,
    shrineUsed: p.shrineUsed,
    relics: p.relics,
    relicOrder: p.relicOrder,
    goalStats: { ...(p.goalStats ?? { time: 0, bestReleaseKills: 0, miniBossKills: 0, chestsOpened: 0, evolutions: 0, cursesSurvived: 0, wardenKills: 0 }) },
    lsDoneGoals: [...(p.lsDoneGoals ?? [])],
    lsBoosts: { ...(p.lsBoosts ?? {}) },
    goalsDoneThisRun: [...(p.goalsDoneThisRun ?? [])],
  };
}

// `goalsDoneThisRun` is the guest's own: the host never records goals for guests, so its copy is always empty.
export function unpackMember({ dashCooldown, lightRadiusMult, offer, goalsDoneThisRun: _hostGoals, ...rest }: PartyMember, p: Player): void {
  Object.assign(p, rest);
  p.stats.dashCooldown = dashCooldown;
  p.stats.lightRadiusMult = lightRadiusMult;
  // Guests rebuild offers from ids, so re-apply the host's survive-true descriptions here.
  p.draftChoices = offer.flatMap((id) => {
    const def = getUpgradeById(id);
    if (!def) return [];
    return [{ ...def, desc: p.lawIgnored ? surviveDesc(def, p) : def.desc }];
  });
}

/** One digit for each prop the room began with: 0 gone, 1 standing, 2 lit or used. */
export function packProps(start: Prop[], now: Prop[]): Pick<WorldSnapshot, 'props' | 'newProps'> {
  const standing = new Set(now);
  const began = new Set(start);
  return {
    props: start.map((p) => (!standing.has(p) ? '0' : p.lit || p.used ? '2' : '1')).join(''),
    newProps: now.filter((p) => !began.has(p)),
  };
}

export function unpackProps(start: Prop[], { props, newProps }: Pick<WorldSnapshot, 'props' | 'newProps'>): Prop[] {
  const standing = start.filter((p, i) => {
    const on = props[i] === '2';
    if (p.kind === 'torch') p.lit = on;
    else p.used = on;
    return props[i] !== '0';
  });
  return [...standing, ...newProps];
}

/** Four pieces of scenery to a hex digit, set once smashed. */
export function packBroken({ scenery }: RoomState): string {
  let out = '';
  for (let i = 0; i < scenery.length; i += 4) {
    out += bits(scenery[i]?.broken, scenery[i + 1]?.broken, scenery[i + 2]?.broken, scenery[i + 3]?.broken).toString(16);
  }
  return out;
}

export function unpackBroken(room: RoomState, text: string): void {
  room.scenery.forEach((item, i) => {
    if (!item.broken && (parseInt(text[i >> 2] ?? '0', 16) >> (i & 3)) & 1) markBroken(room, i);
  });
}
