import { CRYPT_MASTERY, ENEMY_HITS, LAST_STAND, MODES, PRESSURE, RAMP } from '../balance';
import { updateTraits } from './traits';
import { updateMarks } from './reactions';
import { PALETTE } from '../palette';
import { allocId } from '../rooms';
import { Enemy, Player, Projectile, ProjectileStyle, Prop } from '../types';
import { updateBossEntity } from './bosses';
import { moveCircleWithCollisions } from './collision';
import { damagePlayer } from './combat';
import type { EngineHost } from './EngineContext';
import { callPacks, roamSpeed, shouldWake, wakePack } from './packs';
import { headToward, isClear, resetPaths } from './pathing';

/** In a big area, shades ignore torches further off than this. */
const TORCH_HUNT = 200;

export function findNearestLivingPlayer(host: EngineHost, x: number, y: number): Player {
  let best: Player | null = null;
  let bestD = Infinity;
  for (const pl of host.players) {
    if (pl.downed || pl.extracted) continue;
    const d = Math.hypot(pl.x - x, pl.y - y);
    if (d < bestD) {
      bestD = d;
      best = pl;
    }
  }
  return best ?? host.players.find((pl) => !pl.extracted) ?? host.players[0];
}

export function findNearestEnemy(
  host: EngineHost,
  x: number,
  y: number,
  maxDist: number,
  excludeIds: Set<number>
): Enemy | null {
  let best: Enemy | null = null;
  let bestDist = maxDist;
  for (const e of host.enemies) {
    if (e.state === 'spawning' || excludeIds.has(e.id)) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = e;
    }
  }
  return best;
}

const KIND_LABELS: Record<Enemy['kind'], string> = {
  slime: 'Slime',
  mini_slime: 'Mini Slime',
  skeleton: 'Skeleton',
  imp: 'Imp',
  brute: 'Brute',
  shade: 'Shade',
  boss: 'Boss',
  bat: 'Bat',
  bloater: 'Bloater',
  archer: 'Bone Archer',
  leech: 'Ember Leech',
};

export function enemyDisplayName(e: Enemy): string {
  if (e.kind === 'boss') return e.name ?? 'Boss';
  if (e.miniBoss) return e.name ?? (e.miniBoss === 'king_slime' ? 'King Slime' : 'Crypt Brute');
  const label = KIND_LABELS[e.kind] ?? e.kind;
  return e.elite ? `Elite ${label}` : label;
}

export function spawnEnemyProjectile(
  host: EngineHost,
  x: number,
  y: number,
  angle: number,
  speed: number,
  damage: number,
  color: string,
  style: ProjectileStyle = 'enemy_skeleton',
  fromBoss = false,
  sourceName?: string,
  sourceEnemy?: Enemy
): Projectile {
  const modDmg = !fromBoss && host.hasModifier('relentless_horde')
    ? Math.max(1, Math.round(damage * CRYPT_MASTERY.modifiers.relentless_horde.damageMult))
    : damage;
  const proj: Projectile = {
    id: allocId(),
    owner: 'enemy',
    fromBoss,
    sourceName,
    sourceEnemyId: sourceEnemy?.id,
    style,
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    radius: 3.5,
    damage: modDmg,
    knockback: 0,
    color,
    coreColor: PALETTE.EMBER_BRIGHT,
    pierceLeft: 0,
    bouncesLeft: 0,
    homing: false,
    life: 3.2,
    isCrit: false,
    hitIds: new Set<number>(),
    trail: [],
  };
  host.projectiles.push(proj);
  return proj;
}

/** Whether the way is open almost up to the hero. Someone with their back to a wall is fair game. */
function canCharge(host: EngineHost, e: Enemy, target: Player): boolean {
  const near = Math.max(0, 1 - 20 / Math.max(1, Math.hypot(target.x - e.x, target.y - e.y)));
  return isClear(host.room, { x: e.x, y: e.y, radius: 9 }, e.x + (target.x - e.x) * near, e.y + (target.y - e.y) * near, false);
}

/** From 0 to 1: how far a monster has worked itself up. */
function frenzy(e: { awake?: number; menace?: number }): number {
  return Math.max(0, Math.min(1, ((e.awake ?? 0) - PRESSURE.after) * PRESSURE.perSec)) * (e.menace ?? 1);
}

/** The share of a full blow it deals: less early in a mission. */
function bite(e: Enemy): number {
  return (RAMP.softest + (1 - RAMP.softest) * (e.menace ?? 1)) * (1 + frenzy(e) * PRESSURE.damage);
}

function shotDamage(e: Enemy): number {
  return (e.elite ? ENEMY_HITS.elite : ENEMY_HITS.shot) * bite(e);
}

function touchDamage(e: Enemy): number {
  if (e.state === 'attack' && e.kind === 'boss') return ENEMY_HITS.bossCharge;
  const base = e.state === 'attack' && e.kind === 'brute' ? ENEMY_HITS.charge : e.elite ? ENEMY_HITS.elite : e.damage;
  return base * bite(e);
}

/** Rushers each come from their own side, so a crowd closes around a hero instead of trailing behind. */
function surround(host: EngineHost, e: Enemy, target: Player, dist: number, flies: boolean): [number, number] {
  if (dist > 36) {
    const side = e.id * 2.4;
    const reach = Math.min(PRESSURE.flank, dist * 0.6) * MODES[host.room.mission?.kind ?? 'descent'].flank;
    const x = target.x + Math.cos(side) * reach;
    const y = target.y + Math.sin(side) * reach;
    // Only in the open: a path of its own for each would be too slow.
    if (isClear(host.room, e, x, y, flies)) {
      const way = Math.hypot(x - e.x, y - e.y) || 1;
      return [(x - e.x) / way, (y - e.y) / way];
    }
  }
  return headToward(host.room, e, target.x, target.y, flies);
}

/** A practice skeleton shrugs off what hits it and walks back to its place. */
function holdPost(host: EngineHost, e: Enemy, dt: number): void {
  const { x, y } = e.dummy!;
  e.hp = Math.min(e.maxHp, e.hp + (e.maxHp / 12) * dt);
  e.vx *= Math.pow(0.002, dt);
  e.vy *= Math.pow(0.002, dt);
  const dist = Math.hypot(x - e.x, y - e.y);
  const walk = dist < 1 || Math.hypot(e.vx, e.vy) > 12 ? 0 : (Math.min(22, dist * 4) * (e.slowTimer > 0 ? e.slowFactor : e.mark === 'ice' ? 0.5 : 1)) / dist;
  moveCircleWithCollisions(host.room, e, (e.vx + (x - e.x) * walk) * dt, (e.vy + (y - e.y) * walk) * dt, false, false);
}

export function updateEnemies(host: EngineHost, dt: number): void {
  resetPaths(host.room);
  callPacks(host, dt);
  updateMarks(host, dt);
  updateTraits(host, dt);
  for (let i = host.enemies.length - 1; i >= 0; i--) {
    const e = host.enemies[i];
    if (!e) continue;
    e.animTime += dt;
    if (e.flashTimer > 0) e.flashTimer = Math.max(0, e.flashTimer - dt);
    if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
    if (e.hazardCooldown > 0) e.hazardCooldown = Math.max(0, e.hazardCooldown - dt);

    if (e.dummy) {
      holdPost(host, e, dt);
      continue;
    }

    if (e.asleep) {
      if (!shouldWake(host, e)) continue;
      wakePack(host, e);
    }

    if (e.state === 'spawning') {
      e.stateTimer -= dt;
      if (e.stateTimer <= 0) {
        e.state = 'chase';
        e.stateTimer = e.kind === 'skeleton' || e.kind === 'imp' ? 1.0 + Math.random() * 0.6 : 1.4;
      }
      continue;
    }

    // Frozen, it can do nothing at all. A boss is never held.
    if ((e.frozen ?? 0) > 0 && e.kind !== 'boss') {
      moveCircleWithCollisions(host.room, e, e.vx * dt, e.vy * dt, false);
      e.vx *= Math.pow(0.002, dt);
      e.vy *= Math.pow(0.002, dt);
      continue;
    }

    const target = findNearestLivingPlayer(host, e.x, e.y);
    // Left alive, it works itself into a frenzy. Bosses have their own.
    if (!e.roaming && e.kind !== 'boss' && MODES[host.room.mission?.kind ?? 'descent'].frenzy) e.awake = (e.awake ?? 0) + dt;
    const fury = frenzy(e);
    if (e.elite && fury > 0 && frenzy({ awake: (e.awake ?? 0) - dt, menace: e.menace }) === 0) host.spawnFloatingText(e.x, e.y - e.radius - 12, 'FRENZY', PALETTE.CRIMSON);
    const slowMult = (e.slowTimer > 0 ? e.slowFactor : e.mark === 'ice' ? 0.5 : 1) * (1 + fury * PRESSURE.speed);
    const dx = target.x - e.x;
    const dy = target.y - e.y;
    const dist = Math.max(0.001, Math.hypot(dx, dy));
    const nx = dx / dist;
    const ny = dy / dist;
    if (nx < -0.05) e.facing = -1;
    else if (nx > 0.05) e.facing = 1;

    e.vx *= Math.pow(0.002, dt);
    e.vy *= Math.pow(0.002, dt);

    const roam = e.roaming ? roamSpeed(host, e) : 0;
    if (roam > 0) {
      const flies = e.kind === 'imp' || e.kind === 'shade';
      const [hx, hy] = headToward(host.room, e, target.x, target.y, flies);
      moveCircleWithCollisions(host.room, e, (hx * e.speed * roam + e.vx) * dt, (hy * e.speed * roam + e.vy) * dt, false, flies);
    } else if (e.trait === 'mender') {
      // It hangs back behind the others and lets them do the work.
      const way = dist < PRESSURE.menderKeeps ? -1 : dist > PRESSURE.menderKeeps + 60 ? 1 : 0;
      const [hx, hy] = way > 0 ? headToward(host.room, e, target.x, target.y) : [nx * way, ny * way];
      moveCircleWithCollisions(host.room, e, (hx * e.speed * slowMult + e.vx) * dt, (hy * e.speed * slowMult + e.vy) * dt, false);
    } else if (e.kind === 'bat') {
      // Straight line over pits and walls, never turning; past its line it is gone silently.
      e.vx = e.chargeDirX * e.speed;
      e.vy = e.chargeDirY * e.speed;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if ((e.x - e.telegraphX) * e.chargeDirX + (e.y - e.telegraphY) * e.chargeDirY > LAST_STAND.newMonsters.bat.pastHeroDist) e.batGone = true;
    } else if (e.kind === 'bloater') {
      if (e.bloaterFuseAt === undefined) {
        const [hx, hy] = headToward(host.room, e, target.x, target.y);
        moveCircleWithCollisions(host.room, e, (hx * e.speed * slowMult + e.vx) * dt, (hy * e.speed * slowMult + e.vy) * dt, false);
      }
    } else if (e.kind === 'archer') {
      const spec = LAST_STAND.newMonsters.archer;
      if (e.state === 'chase') {
        e.stateTimer -= dt;
        let mx = 0;
        let my = 0;
        if (dist < spec.keepMin) {
          mx = -nx;
          my = -ny;
        } else if (dist > spec.keepMax) {
          [mx, my] = headToward(host.room, e, target.x, target.y);
        }
        moveCircleWithCollisions(host.room, e, (mx * e.speed * slowMult + e.vx) * dt, (my * e.speed * slowMult + e.vy) * dt, false);
        if (e.stateTimer <= 0 && dist <= spec.range) {
          e.state = 'windup';
          e.stateTimer = spec.drawSec;
          e.telegraphDuration = spec.drawSec;
          e.telegraphX = target.x;
          e.telegraphY = target.y;
        }
      } else if (e.state === 'windup') {
        e.stateTimer -= dt;
        e.telegraphX = target.x;
        e.telegraphY = target.y;
        moveCircleWithCollisions(host.room, e, e.vx * dt, e.vy * dt, false);
        if (e.stateTimer <= 0) {
          const ang = Math.atan2(e.telegraphY - e.y, e.telegraphX - e.x);
          const arrow = spawnEnemyProjectile(host, e.x, e.y, ang, spec.arrowSpeed, shotDamage(e), '#efe3c4', 'enemy_arrow', false, enemyDisplayName(e), e);
          arrow.life = spec.arrowRange / spec.arrowSpeed;
          e.state = 'chase';
          e.stateTimer = spec.cooldownSec;
        }
      }
    } else if (e.kind === 'leech') {
      const spec = LAST_STAND.newMonsters.leech;
      // A latched leech measures to ITS victim, and lets go if that victim goes down.
      const victim = e.leechVictimId !== undefined ? host.players.find((pl) => pl.id === e.leechVictimId && !pl.downed && !pl.extracted) : undefined;
      if (e.leechVictimId !== undefined && !victim) e.leechVictimId = undefined;
      const hunt = victim ?? target;
      const huntDist = victim ? Math.hypot(victim.x - e.x, victim.y - e.y) : dist;
      const latched = victim !== undefined && huntDist <= spec.releaseDist;
      if (huntDist > spec.latchDist || !latched) {
        const [hx, hy] = headToward(host.room, e, hunt.x, hunt.y);
        moveCircleWithCollisions(host.room, e, (hx * e.speed * slowMult + e.vx) * dt, (hy * e.speed * slowMult + e.vy) * dt, false);
        if (huntDist <= spec.latchDist) e.leechVictimId = hunt.id;
      }
      // Latched: stopped, no touch damage (the touch loop skips latched leeches); missionRun drains.
    } else if (e.kind === 'slime' || e.kind === 'mini_slime' || e.rushes) {
      const isSlime = e.kind === 'slime' || e.kind === 'mini_slime';
      const flies = e.kind === 'imp' || e.kind === 'shade';
      let hopBoost = isSlime ? (Math.sin(e.animTime * 7) > 0.2 ? 1.25 : 0.72) : 1;
      if (e.rushes && e.stateTimer > 0) {
        // Still getting up.
        e.stateTimer -= dt;
        hopBoost = 0;
      }
      const [hx, hy] = surround(host, e, target, dist, flies);
      moveCircleWithCollisions(
        host.room,
        e,
        (hx * e.speed * hopBoost * slowMult + e.vx) * dt,
        (hy * e.speed * hopBoost * slowMult + e.vy) * dt,
        false,
        flies
      );
    } else if (e.kind === 'imp') {
      if (e.state === 'chase') {
        e.stateTimer -= dt;
        const strafe = Math.sin(e.animTime * 4.5 + e.id) * 34;
        const approach = dist > 110 ? 0.85 : dist < 68 ? -0.6 : 0.2;
        const [hx, hy] = approach > 0 ? headToward(host.room, e, target.x, target.y, true) : [nx, ny];
        const moveX = (hx * e.speed * approach * slowMult - ny * strafe * slowMult + e.vx) * dt;
        const moveY = (hy * e.speed * approach * slowMult + nx * strafe * slowMult + e.vy) * dt;
        moveCircleWithCollisions(host.room, e, moveX, moveY, false, true);
        if (e.stateTimer <= 0) {
          e.state = 'windup';
          e.stateTimer = 0.34;
          e.telegraphX = target.x;
          e.telegraphY = target.y;
        }
      } else if (e.state === 'windup') {
        e.stateTimer -= dt;
        moveCircleWithCollisions(host.room, e, e.vx * dt, e.vy * dt, false);
        if (e.stateTimer <= 0) {
          const ang = Math.atan2(target.y - e.y, target.x - e.x);
          spawnEnemyProjectile(host, e.x, e.y, ang, 148, shotDamage(e), PALETTE.EMBER, 'enemy_imp', false, enemyDisplayName(e));
          host.emitVfx('imp_cast_flare', e.x, e.y, ang, 0.85);
          e.state = 'chase';
          e.stateTimer = 1.35 + Math.random() * 0.5;
        }
      }
    } else if (e.kind === 'shade') {
      // Single pass over props: nearest lit torch, and whether we stand in light.
      let targetX = target.x;
      let targetY = target.y;
      let huntingTorch: Prop | null = null;
      let bestD = Infinity;
      let inLight = false;
      for (const pr of host.props) {
        if (pr.kind !== 'torch' || !pr.lit) continue;
        const d = Math.hypot(pr.x - e.x, pr.y - e.y);
        if (d < 44) inLight = true;
        if (d < bestD && (!host.room.area || d < TORCH_HUNT)) {
          bestD = d;
          huntingTorch = pr;
        }
      }
      if (huntingTorch) {
        targetX = huntingTorch.x;
        targetY = huntingTorch.y;
      }
      const td = Math.hypot(targetX - e.x, targetY - e.y);
      const [hx, hy] = headToward(host.room, e, targetX, targetY, true);
      const shadeMult = (inLight ? 0.9 : 1.35) * slowMult;
      moveCircleWithCollisions(
        host.room,
        e,
        (hx * e.speed * shadeMult + e.vx) * dt,
        (hy * e.speed * shadeMult + e.vy) * dt,
        false,
        true
      );
      if (huntingTorch && td < 14) {
        huntingTorch.lit = false;
        host.emitSfx('torchSnuff', huntingTorch);
        host.emitVfx('shade_blink_rift', huntingTorch.x, huntingTorch.y, 0, 0.85);
        host.spawnBurst(huntingTorch.x, huntingTorch.y, 10, PALETTE.VIOLET, 60);
      }
    } else if (e.kind === 'skeleton') {
      if (e.state === 'chase') {
        e.stateTimer -= dt;
        let moveFactor = 0;
        if (dist > 135) moveFactor = 1;
        else if (dist < 82) moveFactor = -0.8;
        const [hx, hy] = moveFactor > 0 ? headToward(host.room, e, target.x, target.y) : [nx, ny];
        moveCircleWithCollisions(
          host.room,
          e,
          (hx * e.speed * moveFactor * slowMult + e.vx) * dt,
          (hy * e.speed * moveFactor * slowMult + e.vy) * dt,
          false
        );
        if (e.stateTimer <= 0) {
          e.state = 'windup';
          e.stateTimer = e.telegraphDuration;
          e.telegraphX = target.x;
          e.telegraphY = target.y;
        }
      } else if (e.state === 'windup') {
        e.stateTimer -= dt;
        moveCircleWithCollisions(host.room, e, e.vx * dt, e.vy * dt, false);
        if (e.stateTimer <= 0) {
          const ang = Math.atan2(target.y - e.y, target.x - e.x);
          spawnEnemyProjectile(host, e.x, e.y, ang, 138, shotDamage(e), PALETTE.CRIMSON, 'enemy_skeleton', false, enemyDisplayName(e));
          e.state = 'chase';
          e.stateTimer = 1.6 + Math.random() * 0.6;
        }
      }
    } else if (e.kind === 'brute') {
      if (e.state === 'chase') {
        e.stateTimer -= dt;
        const [hx, hy] = headToward(host.room, e, target.x, target.y);
        moveCircleWithCollisions(
          host.room,
          e,
          (hx * e.speed * slowMult + e.vx) * dt,
          (hy * e.speed * slowMult + e.vy) * dt,
          false
        );
        // No charging at walls: it would never get around them.
        if (e.stateTimer <= 0 && dist < 170 && canCharge(host, e, target)) {
          e.state = 'windup';
          e.stateTimer = e.telegraphDuration;
          e.chargeDirX = nx;
          e.chargeDirY = ny;
          e.telegraphX = e.x + nx * 95;
          e.telegraphY = e.y + ny * 95;
        }
      } else if (e.state === 'windup') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'attack';
          e.stateTimer = 0.34;
        }
      } else if (e.state === 'attack') {
        e.stateTimer -= dt;
        const chargeSpeed = 195 * slowMult;
        moveCircleWithCollisions(
          host.room,
          e,
          e.chargeDirX * chargeSpeed * dt,
          e.chargeDirY * chargeSpeed * dt,
          false
        );
        if (e.stateTimer <= 0) {
          e.state = 'recover';
          e.stateTimer = 0.55;
        }
      } else if (e.state === 'recover') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'chase';
          e.stateTimer = 1.6;
        }
      }
    } else if (e.kind === 'boss') {
      updateBossEntity(host, e, dt, target, nx, ny, slowMult, (px, py, ang, spd, dmg, col, st) =>
        spawnEnemyProjectile(host, px, py, ang, spd, dmg, col, st, true, e.name ?? 'Boss', e)
      );
    }

    for (let j = i - 1; j >= 0; j--) {
      const other = host.enemies[j];
      if (e.kind === 'bat' || other.kind === 'bat') continue; // bats never shove or get shoved
      if (other.state === 'spawning' || other.asleep) continue;
      const sdx = e.x - other.x;
      const sdy = e.y - other.y;
      const minSep = e.radius + other.radius;
      const sdist = Math.hypot(sdx, sdy);
      if (sdist > 0.01 && sdist < minSep) {
        const push = (minSep - sdist) * 0.5;
        const sx = (sdx / sdist) * push;
        const sy = (sdy / sdist) * push;
        moveCircleWithCollisions(host.room, e, sx, sy, false);
        moveCircleWithCollisions(host.room, other, -sx, -sy, false);
      }
    }

    for (const pl of host.players) {
      if (
        !pl.downed &&
        !pl.extracted &&
        e.bloaterFuseAt === undefined &&
        !(e.kind === 'leech' && e.leechVictimId !== undefined) &&
        pl.invulnTimer <= 0 &&
        Math.hypot(pl.x - e.x, pl.y - e.y) < pl.radius + e.radius - 1
      ) {
        damagePlayer(host, pl, touchDamage(e), e.x, e.y, {
          category: e.kind === 'boss' ? 'boss' : 'melee',
          name: enemyDisplayName(e),
          sourceEnemy: e,
        });
      }
    }
  }
}
