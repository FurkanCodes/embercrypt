import { BOSS_HUNT, CRYPT_MASTERY, ENEMY_HITS } from '../balance';
import { PALETTE } from '../palette';
import { allocId, createEnemy, TILE_SIZE } from '../rooms';
import { Enemy, Player, ProjectileStyle } from '../types';
import { extractShadowOccluders, moveCircleWithCollisions } from './collision';
import { headToward } from './pathing';
import { damagePlayer } from './combat';
import type { EngineHost } from './EngineContext';
import { clamp } from './helpers';

export function getBossSubtitle(variant: Enemy['bossVariant']): string {
  if (variant === 'warden') return 'Keeper of the Ashen Vault';
  if (variant === 'shade') return 'Devourer of Torchlight';
  return 'Herald of the Dying Sun';
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
  const t = clamp(((px - x1) * vx + (py - y1) * vy) / lenSq, 0, 1);
  const cx = x1 + t * vx;
  const cy = y1 + t * vy;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy);
}

function triggerWardenPhase2(host: EngineHost, boss: Enemy): void {
  // In Last Stand the arena is the whole map: only wreck things near him.
  const local = host.room.mission?.kind === 'survive';
  const pillars: { r: number; c: number }[] = [];
  for (let r = 2; r < host.room.rows - 2; r++) {
    for (let c = 2; c < host.room.cols - 2; c++) {
      if (host.room.tiles[r]?.[c] !== 'pillar') continue;
      if (local && Math.hypot(c * TILE_SIZE + TILE_SIZE / 2 - boss.x, r * TILE_SIZE + TILE_SIZE / 2 - boss.y) > 250) continue;
      pillars.push({ r, c });
    }
  }

  let shattered = 0;
  for (let i = 0; i < pillars.length && shattered < 6; i++) {
    const pick = pillars[Math.floor((i / Math.min(6, pillars.length)) * pillars.length)];
    if (!pick || host.room.tiles[pick.r][pick.c] !== 'pillar') continue;
    host.room.tiles[pick.r][pick.c] = 'floor';
    const px = pick.c * TILE_SIZE + TILE_SIZE / 2;
    const py = pick.r * TILE_SIZE + TILE_SIZE / 2;
    host.spawnBurst(px, py, 14, PALETTE.STONE_LIGHT, 110);
    host.decals.push({ x: px, y: py, radius: 10, color: PALETTE.OUTLINE, alpha: 0.48 });
    shattered++;
  }

  if (shattered > 0) {
    host.shadowOccluders = extractShadowOccluders(host.room);
    host.roomVersion++;
  }

  // Drop 3 fresh explosive barrels around the arena (near him in Last Stand)
  let dropped = 0;
  for (let attempt = 0; attempt < 36 && dropped < 3; attempt++) {
    const px = local ? boss.x + (Math.random() * 2 - 1) * 250 : 72 + Math.random() * (host.room.worldW - 144);
    const py = local ? boss.y + (Math.random() * 2 - 1) * 250 : 72 + Math.random() * (host.room.worldH - 144);
    if (px < 42 || py < 42 || px > host.room.worldW - 42 || py > host.room.worldH - 42) continue;
    const col = Math.floor(px / TILE_SIZE);
    const row = Math.floor(py / TILE_SIZE);
    if (host.room.tiles[row]?.[col] !== 'floor') continue;
    if (Math.hypot(px - boss.x, py - boss.y) < 42) continue;
    host.props.push({
      id: allocId(),
      kind: 'barrel',
      x: Math.round(px),
      y: Math.round(py),
      radius: 7,
      hp: 1,
      destructible: true,
    });
    host.spawnBurst(px, py, 8, PALETTE.EMBER_BRIGHT, 60);
    dropped++;
  }

  host.emitSfx('pillarShatter');
  host.emitShockwave(boss.x, boss.y, 165, 0.06, 0.5, PALETTE.EMBER_BRIGHT);
  host.emitVfx('warden_cleave_vortex', boss.x, boss.y, 0, 1.45);
  host.showBanner('ARENA SHATTERED!', 2.0);
}

function triggerShadePhase2(host: EngineHost, boss: Enemy, target: Player): void {
  // Snuff all room torches into darkness
  for (const prop of host.props) {
    if (prop.kind === 'torch' && prop.lit) {
      prop.lit = false;
      host.spawnBurst(prop.x, prop.y, 10, PALETTE.VIOLET, 65);
    }
  }
  host.emitSfx('torchSnuff');

  // Spawn 2 Mirror-Clone Decoys
  for (const side of [-1, 1]) {
    const dx = clamp(target.x + side * 76, 42, host.room.worldW - 42);
    const dy = clamp(boss.y + 42, 42, host.room.worldH - 42);
    host.enemies.push({
      id: allocId(),
      kind: 'boss',
      bossVariant: 'shade',
      name: 'Dread Apparition',
      isDecoy: true,
      x: dx,
      y: dy,
      vx: 0,
      vy: 0,
      radius: 13,
      hp: 1,
      maxHp: 1,
      speed: boss.speed * 0.9,
      damage: ENEMY_HITS.touch,
      xpValue: 0,
      scoreValue: 0,
      state: 'chase',
      stateTimer: 0.7,
      spawnDuration: 0.3,
      telegraphDuration: 0.45,
      telegraphX: target.x,
      telegraphY: target.y,
      chargeDirX: 0,
      chargeDirY: 1,
      flashTimer: 0,
      animTime: 0,
      facing: -side,
      bossPhase: 2,
      bossPatternIndex: 0,
      slowTimer: 0,
      slowFactor: 0.5,
      blinkCooldown: 0,
      hazardCooldown: 0,
    });
    host.spawnBurst(dx, dy, 12, PALETTE.CYAN, 80);
  }

  host.emitShockwave(boss.x, boss.y, 130, 0.045, 0.42, PALETTE.VIOLET);
  host.emitVfx('shade_blink_rift', boss.x, boss.y, 0, 1.35);
  host.showBanner('LIGHTS EXTINGUISHED!', 2.0);
}

function spawnSeraphSolarBeams(host: EngineHost, boss: Enemy): void {
  host.solarBeams = [];
  const baseAng = Math.random() * Math.PI;
  for (let k = 0; k < 2; k++) {
    host.solarBeams.push({
      id: allocId(),
      originX: boss.x,
      originY: boss.y,
      angle: baseAng + k * Math.PI,
      angularSpeed: 0.85,
      length: 260,
      width: 10,
      telegraph: 0.75,
      life: 3.1,
      maxLife: 3.1,
      color: PALETTE.EMBER_BRIGHT,
    });
  }
  host.emitSfx('solarBeam');
}

function triggerSeraphPhase2(host: EngineHost, boss: Enemy): void {
  spawnSeraphSolarBeams(host, boss);
  for (const h of host.room.hazards) {
    if (h.kind === 'lava_vent' && h.state === 'idle') {
      h.state = 'telegraph';
      h.timer = 0.75;
    }
  }
  host.emitShockwave(boss.x, boss.y, 150, 0.055, 0.46, PALETTE.EMBER_BRIGHT);
  host.emitVfx('seraph_radiant_nova', boss.x, boss.y, 0, 1.45);
  host.showBanner('SOLAR CONVERGENCE!', 2.0);
}

export function updateSolarBeams(host: EngineHost, dt: number): void {
  if (host.solarBeams.length === 0) return;
  const seraph = host.enemies.find((e) => e.kind === 'boss' && !e.isDecoy && e.bossVariant === 'seraph');

  for (let i = host.solarBeams.length - 1; i >= 0; i--) {
    const beam = host.solarBeams[i];
    if (seraph) {
      beam.originX = seraph.x;
      beam.originY = seraph.y;
    }

    if (beam.telegraph > 0) {
      beam.telegraph = Math.max(0, beam.telegraph - dt);
      continue;
    }

    beam.angle += beam.angularSpeed * dt;
    beam.life -= dt;
    if (beam.life <= 0) {
      host.solarBeams.splice(i, 1);
      continue;
    }

    const ex = beam.originX + Math.cos(beam.angle) * beam.length;
    const ey = beam.originY + Math.sin(beam.angle) * beam.length;
    const hitDistSq = (beam.width * 0.5 + 4) * (beam.width * 0.5 + 4);

    for (const pl of host.players) {
      if (pl.downed || pl.extracted || pl.dashTimer > 0 || pl.invulnTimer > 0) continue;
      if (pointToSegmentDistSq(pl.x, pl.y, beam.originX, beam.originY, ex, ey) <= hitDistSq) {
        damagePlayer(host, pl, ENEMY_HITS.bossBeam, beam.originX, beam.originY, { category: 'boss', name: 'Solar Beam' });
      }
    }
  }
}

/** Feeds the Break bar during `exposure` and shatters the boss into `broken` (175% damage taken) when full. */
export function addBossBreak(host: EngineHost, boss: Enemy, amount: number): boolean {
  if (boss.kind !== 'boss' || boss.isDecoy || boss.bossCycleState !== 'exposure' || (boss.bossBreakMax ?? 0) <= 0 || amount <= 0) {
    return false;
  }
  boss.bossBreak = Math.min(boss.bossBreakMax!, (boss.bossBreak ?? 0) + amount);
  if (boss.bossBreak < boss.bossBreakMax!) return false;

  boss.bossCycleState = 'broken';
  boss.state = 'recover';
  boss.stateTimer = BOSS_HUNT.bossCycle.brokenSec;
  boss.telegraphKind = undefined;
  boss.telegraphRadius = undefined;
  host.solarBeams = [];
  for (let j = host.enemies.length - 1; j >= 0; j--) {
    if (host.enemies[j].isDecoy) {
      host.spawnBurst(host.enemies[j].x, host.enemies[j].y, 10, PALETTE.VIOLET, 70);
      host.enemies.splice(j, 1);
    }
  }
  host.emitSfx('pillarShatter', boss);
  host.addShake(0.32, 4);
  host.emitShockwave(boss.x, boss.y, 130, 0.055, 0.45, PALETTE.CYAN);
  host.spawnBurst(boss.x, boss.y, 22, PALETTE.CYAN, 115);
  host.spawnFloatingText(boss.x, boss.y - boss.radius - 16, 'BROKEN! 175% DMG', PALETTE.CYAN);
  return true;
}

function hitPlayersInCircle(
  host: EngineHost,
  cx: number,
  cy: number,
  radius: number,
  damage: number,
  sourceName: string,
  boss?: Enemy
): void {
  for (const pl of host.players) {
    if (pl.downed || pl.extracted || pl.dashTimer > 0 || pl.invulnTimer > 0) continue;
    if (Math.hypot(pl.x - cx, pl.y - cy) <= radius + pl.radius) {
      damagePlayer(host, pl, damage, cx, cy, { category: 'boss', name: sourceName, sourceEnemy: boss });
    }
  }
}

export function updateBossEntity(
  host: EngineHost,
  boss: Enemy,
  dt: number,
  target: Player,
  nx: number,
  ny: number,
  slowMult: number,
  spawnEnemyProj: (
    x: number,
    y: number,
    ang: number,
    speed: number,
    dmg: number,
    col: string,
    style?: ProjectileStyle
  ) => void
): void {
  // Handle Mirror-Clone Decoy AI lightly
  if (boss.isDecoy) {
    if (boss.state === 'chase') {
      boss.stateTimer -= dt;
      moveCircleWithCollisions(host.room, boss, (nx * boss.speed + boss.vx) * dt, (ny * boss.speed + boss.vy) * dt, false);
      if (boss.stateTimer <= 0) {
        boss.state = 'windup';
        boss.stateTimer = 0.45;
      }
    } else if (boss.state === 'windup') {
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        const ang = Math.atan2(target.y - boss.y, target.x - boss.x);
        spawnEnemyProj(boss.x, boss.y, ang - 0.14, 132, ENEMY_HITS.bossShot, PALETTE.VIOLET, 'enemy_shade');
        spawnEnemyProj(boss.x, boss.y, ang + 0.14, 132, ENEMY_HITS.bossShot, PALETTE.VIOLET, 'enemy_shade');
        boss.state = 'chase';
        boss.stateTimer = 1.45;
      }
    }
    return;
  }

  const enraged = boss.hp <= boss.maxHp * 0.5;
  const variant = boss.bossVariant ?? 'warden';
  boss.bossCycleState ??= 'assault';

  if (enraged && boss.bossPhase === 1) {
    boss.bossPhase = 2;
    host.emitSfx('bossRoar');
    host.addShake(0.32, 4.2);
    host.spawnBurst(boss.x, boss.y, 24, PALETTE.EMBER_BRIGHT, 120);
    host.spawnFloatingText(boss.x, boss.y - 18, 'PHASE 2 · ENRAGED!', PALETTE.CRIMSON);

    if (variant === 'warden') triggerWardenPhase2(host, boss);
    else if (variant === 'shade') triggerShadePhase2(host, boss, target);
    else triggerSeraphPhase2(host, boss);
  }

  // 3-State Cycle: BROKEN (punish window)
  if (boss.bossCycleState === 'broken') {
    boss.stateTimer -= dt;
    if (boss.stateTimer <= 0) {
      boss.bossCycleState = 'assault';
      boss.bossBreak = 0;
      boss.bossBreakMax = 0;
      boss.state = 'chase';
      boss.stateTimer = enraged ? 0.65 : 0.9;
    }
    return;
  }

  // 3-State Cycle: EXPOSURE (interruptible lethal channel with visible Break bar)
  if (boss.bossCycleState === 'exposure') {
    boss.stateTimer -= dt;
    if (boss.stateTimer <= 0) {
      boss.bossCycleState = 'assault';
      boss.bossBreak = 0;
      boss.bossBreakMax = 0;
      boss.telegraphKind = undefined;
      boss.telegraphRadius = undefined;

      if (variant === 'warden') {
        hitPlayersInCircle(host, boss.x, boss.y, 130, ENEMY_HITS.bossUltimate, 'Seismic Cataclysm', boss);
        const count = enraged ? 16 : 12;
        const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
        for (let k = 0; k < count; k++) {
          spawnEnemyProj(boss.x, boss.y, baseAng + (k / count) * Math.PI * 2, 134, ENEMY_HITS.bossShot, PALETTE.EMBER_BRIGHT, 'enemy_warden');
        }
        host.emitShockwave(boss.x, boss.y, 145, 0.05, 0.45, PALETTE.CRIMSON);
        host.emitVfx('warden_cleave_vortex', boss.x, boss.y, baseAng, 1.45);
      } else if (variant === 'shade') {
        hitPlayersInCircle(host, boss.x, boss.y, 115, ENEMY_HITS.bossUltimate, 'Eclipse Harvest', boss);
        for (const pr of host.props) {
          if (pr.kind === 'torch' && pr.lit && Math.hypot(pr.x - boss.x, pr.y - boss.y) < 220) pr.lit = false;
        }
        const count = enraged ? 16 : 12;
        for (let k = 0; k < count; k++) {
          spawnEnemyProj(boss.x, boss.y, (k / count) * Math.PI * 2, 138, ENEMY_HITS.bossShot, PALETTE.VIOLET, 'enemy_shade');
        }
        host.emitShockwave(boss.x, boss.y, 130, 0.045, 0.42, PALETTE.VIOLET);
        host.emitVfx('shade_blink_rift', boss.x, boss.y, 0, 1.35);
      } else {
        hitPlayersInCircle(host, boss.x, boss.y, 120, ENEMY_HITS.bossUltimate, 'Solar Convergence', boss);
        spawnSeraphSolarBeams(host, boss);
        const count = enraged ? 14 : 10;
        for (let k = 0; k < count; k++) {
          spawnEnemyProj(boss.x, boss.y, (k / count) * Math.PI * 2, 142, ENEMY_HITS.bossShot, PALETTE.EMBER_BRIGHT, 'enemy_seraph');
        }
        host.emitShockwave(boss.x, boss.y, 135, 0.05, 0.45, PALETTE.EMBER_BRIGHT);
        host.emitVfx('seraph_radiant_nova', boss.x, boss.y, 0, 1.4);
      }
      boss.state = 'recover';
      boss.stateTimer = 0.9;
    }
    return;
  }

  // 3-State Cycle: ASSAULT (crisp telegraphed lethal patterns, transitions to Exposure every 3 patterns)
  if (boss.state === 'chase') {
    boss.stateTimer -= dt;
    const spd = boss.speed * (enraged ? 1.25 : 1) * slowMult;
    // The Last Stand Warden hunts across a whole open area: pathfind instead of pushing straight at walls.
    const [hx, hy] = boss.isWarden && host.room.mission?.kind === 'survive' ? headToward(host.room, boss, target.x, target.y) : [nx, ny];
    moveCircleWithCollisions(host.room, boss, (hx * spd + boss.vx) * dt, (hy * spd + boss.vy) * dt, false);
    if (boss.stateTimer <= 0) {
      if (boss.bossPatternIndex >= BOSS_HUNT.bossCycle.patternsPerCycle) {
        boss.bossPatternIndex = 0;
        boss.bossCycleState = 'exposure';
        boss.state = 'windup';
        boss.stateTimer = BOSS_HUNT.bossCycle.exposureSec;
        boss.telegraphDuration = BOSS_HUNT.bossCycle.exposureSec;
        boss.telegraphKind = 'channel';
        boss.telegraphRadius = 46;
        boss.bossBreak = 0;
        const breakMult = host.hasModifier('frenzied_bosses') ? CRYPT_MASTERY.modifiers.frenzied_bosses.bossBreakMult : 1;
        boss.bossBreakMax = Math.max(80, Math.round(boss.maxHp * BOSS_HUNT.bossCycle.breakBarShare * breakMult));
        host.emitSfx('bossRoar');
        const label =
          variant === 'warden'
            ? 'MOLTEN CATACLYSM · BREAK!'
            : variant === 'shade'
              ? 'ECLIPSE HARVEST · BREAK!'
              : 'SOLAR CONVERGENCE · BREAK!';
        host.spawnFloatingText(boss.x, boss.y - boss.radius - 16, label, PALETTE.GOLD);
        return;
      }

      const baseWindup = enraged ? BOSS_HUNT.bossCycle.assaultWindup.enraged : BOSS_HUNT.bossCycle.assaultWindup.base;
      const windup = baseWindup * (host.hasModifier('frenzied_bosses') ? CRYPT_MASTERY.modifiers.frenzied_bosses.windupMult : 1);
      boss.state = 'windup';
      boss.stateTimer = windup;
      boss.telegraphDuration = windup;
      boss.chargeDirX = hx;
      boss.chargeDirY = hy;

      const pattern = boss.bossPatternIndex % 3;
      if (pattern === 2) {
        boss.telegraphKind = 'line';
        boss.telegraphRadius = 44;
        boss.telegraphX = boss.x + nx * 130;
        boss.telegraphY = boss.y + ny * 130;
      } else if (pattern === 0 && (variant === 'shade' || variant === 'seraph')) {
        boss.telegraphKind = 'target_ring';
        boss.telegraphRadius = enraged ? 68 : 58;
        boss.telegraphX = clamp(target.x, 42, host.room.worldW - 42);
        boss.telegraphY = clamp(target.y, 42, host.room.worldH - 42);
      } else {
        boss.telegraphKind = 'ring';
        boss.telegraphRadius = pattern === 0 && variant === 'warden' ? (enraged ? 86 : 76) : 34;
        boss.telegraphX = boss.x + nx * 80;
        boss.telegraphY = boss.y + ny * 80;
      }
    }
  } else if (boss.state === 'windup') {
    boss.stateTimer -= dt;
    if (boss.stateTimer <= 0) {
      const pattern = boss.bossPatternIndex % 3;
      boss.bossPatternIndex += 1;
      const slamRadius = boss.telegraphRadius ?? 72;
      boss.telegraphKind = undefined;
      boss.telegraphRadius = undefined;

      if (variant === 'warden') {
        if (pattern === 0) {
          hitPlayersInCircle(host, boss.x, boss.y, slamRadius, ENEMY_HITS.bossSlam, 'Seismic Slam', boss);
          const count = enraged ? 12 : 8;
          const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
          for (let k = 0; k < count; k++) {
            spawnEnemyProj(boss.x, boss.y, baseAng + (k / count) * Math.PI * 2, 126, ENEMY_HITS.bossShot, PALETTE.EMBER, 'enemy_warden');
          }
          host.emitShockwave(boss.x, boss.y, slamRadius, 0.035, 0.34, PALETTE.EMBER);
          host.emitVfx('warden_cleave_vortex', boss.x, boss.y, baseAng, 1.25);
          boss.state = 'recover';
          boss.stateTimer = enraged ? 0.55 : 0.78;
        } else if (pattern === 1) {
          const count = enraged ? 7 : 5;
          const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
          for (let k = 0; k < count; k++) {
            const offset = k - (count - 1) / 2;
            spawnEnemyProj(boss.x, boss.y, baseAng + offset * 0.2, 156, ENEMY_HITS.bossShot, PALETTE.CRIMSON, 'enemy_warden');
          }
          boss.state = 'recover';
          boss.stateTimer = enraged ? 0.48 : 0.7;
        } else {
          boss.state = 'attack';
          boss.stateTimer = 0.42;
        }
      } else if (variant === 'shade') {
        if (pattern === 0) {
          host.spawnBurst(boss.x, boss.y, 12, PALETTE.VIOLET, 80);
          boss.x = boss.telegraphX || clamp(target.x, 42, host.room.worldW - 42);
          boss.y = boss.telegraphY || clamp(target.y, 42, host.room.worldH - 42);
          for (const pr of host.props) {
            if (pr.kind === 'torch' && pr.lit && Math.hypot(pr.x - boss.x, pr.y - boss.y) < 110) {
              pr.lit = false;
              host.emitSfx('torchSnuff');
            }
          }
          hitPlayersInCircle(host, boss.x, boss.y, slamRadius, ENEMY_HITS.bossSlam, 'Void Ambush', boss);
          host.emitSfx('shadeBlink');
          host.emitShockwave(boss.x, boss.y, slamRadius, 0.035, 0.34, PALETTE.VIOLET);
          host.emitVfx('shade_blink_rift', boss.x, boss.y, 0, 1.15);
          host.spawnBurst(boss.x, boss.y, 14, PALETTE.CYAN, 85);
          const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
          const arcHalf = enraged ? 3 : 2;
          for (let k = -arcHalf; k <= arcHalf; k++) {
            spawnEnemyProj(boss.x, boss.y, baseAng + k * 0.21, 142, ENEMY_HITS.bossShot, PALETTE.VIOLET, 'enemy_shade');
          }
          boss.state = 'recover';
          boss.stateTimer = enraged ? 0.55 : 0.78;
        } else if (pattern === 1) {
          const minions = host.enemies.filter((e) => e.kind === 'shade').length;
          if (minions < 3) {
            const wisp = createEnemy(
              'shade',
              host.room.floor,
              host.room.tiles,
              host.enemies,
              {
                x: clamp(boss.x + (Math.random() < 0.5 ? -26 : 26), 34, host.room.worldW - 34),
                y: clamp(boss.y + 14, 34, host.room.worldH - 34),
              },
              target.ascensionLevel
            );
            if (wisp) host.enemies.push(wisp);
          }
          const count = enraged ? 12 : 8;
          for (let k = 0; k < count; k++) {
            spawnEnemyProj(boss.x, boss.y, (k / count) * Math.PI * 2, 122, ENEMY_HITS.bossShot, PALETTE.CYAN, 'enemy_shade');
          }
          boss.state = 'recover';
          boss.stateTimer = 0.7;
        } else {
          boss.state = 'attack';
          boss.stateTimer = 0.38;
        }
      } else {
        if (pattern === 0) {
          const tx = boss.telegraphX || boss.x;
          const ty = boss.telegraphY || boss.y;
          hitPlayersInCircle(host, tx, ty, slamRadius, ENEMY_HITS.bossSlam, 'Solar Judgment', boss);
          host.emitShockwave(tx, ty, slamRadius, 0.04, 0.36, PALETTE.EMBER_BRIGHT);
          host.emitVfx('seraph_radiant_nova', tx, ty, 0, 1.2);
          const spokes = enraged ? 14 : 10;
          const rot = boss.bossPatternIndex * 0.35;
          for (let k = 0; k < spokes; k++) {
            spawnEnemyProj(boss.x, boss.y, rot + (k / spokes) * Math.PI * 2, 132, ENEMY_HITS.bossShot, PALETTE.EMBER_BRIGHT, 'enemy_seraph');
          }
          if (enraged && host.solarBeams.length === 0) {
            spawnSeraphSolarBeams(host, boss);
          }
          boss.state = 'recover';
          boss.stateTimer = enraged ? 0.45 : 0.65;
        } else if (pattern === 1) {
          const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
          const count = enraged ? 7 : 5;
          for (let k = 0; k < count; k++) {
            const offset = k - (count - 1) / 2;
            spawnEnemyProj(boss.x, boss.y, baseAng + offset * 0.18, 166, ENEMY_HITS.bossShot, PALETTE.CRIMSON, 'enemy_seraph');
          }
          boss.state = 'recover';
          boss.stateTimer = enraged ? 0.45 : 0.65;
        } else {
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2 + 0.4;
            spawnEnemyProj(boss.x, boss.y, a, 148, ENEMY_HITS.bossShot, PALETTE.EMBER, 'enemy_seraph');
          }
          boss.state = 'attack';
          boss.stateTimer = 0.36;
        }
      }
    }
  } else if (boss.state === 'attack') {
    boss.stateTimer -= dt;
    const chargeSpeed = (enraged ? 235 : 195) * slowMult;
    moveCircleWithCollisions(
      host.room,
      boss,
      boss.chargeDirX * chargeSpeed * dt,
      boss.chargeDirY * chargeSpeed * dt,
      false
    );
    if (boss.stateTimer <= 0) {
      hitPlayersInCircle(host, boss.x, boss.y, 44, ENEMY_HITS.bossCharge, `${boss.name ?? 'Boss'} Slam`, boss);
      host.emitShockwave(boss.x, boss.y, 50, 0.025, 0.24, PALETTE.EMBER);
      boss.state = 'recover';
      boss.stateTimer = enraged ? 0.45 : 0.65;
    }
  } else if (boss.state === 'recover') {
    boss.stateTimer -= dt;
    if (boss.stateTimer <= 0) {
      boss.state = 'chase';
      boss.stateTimer = enraged ? 0.78 : 1.05;
    }
  }
}
