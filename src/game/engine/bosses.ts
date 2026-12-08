import { ENEMY_HITS } from '../balance';
import { PALETTE } from '../palette';
import { allocId, createEnemy, TILE_SIZE } from '../rooms';
import { Enemy, Player, ProjectileStyle } from '../types';
import { extractShadowOccluders, moveCircleWithCollisions } from './collision';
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
  const pillars: { r: number; c: number }[] = [];
  for (let r = 2; r < host.room.rows - 2; r++) {
    for (let c = 2; c < host.room.cols - 2; c++) {
      if (host.room.tiles[r]?.[c] === 'pillar') {
        pillars.push({ r, c });
      }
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

  // Drop 3 fresh explosive barrels around the arena
  let dropped = 0;
  for (let attempt = 0; attempt < 36 && dropped < 3; attempt++) {
    const px = 72 + Math.random() * (host.room.worldW - 144);
    const py = 72 + Math.random() * (host.room.worldH - 144);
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
      if (pl.downed || pl.dashTimer > 0 || pl.invulnTimer > 0) continue;
      if (pointToSegmentDistSq(pl.x, pl.y, beam.originX, beam.originY, ex, ey) <= hitDistSq) {
        damagePlayer(host, pl, ENEMY_HITS.bossBeam, beam.originX, beam.originY);
      }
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

  if (boss.state === 'chase') {
    boss.stateTimer -= dt;
    const spd = boss.speed * (enraged ? 1.25 : 1) * slowMult;
    moveCircleWithCollisions(host.room, boss, (nx * spd + boss.vx) * dt, (ny * spd + boss.vy) * dt, false);
    if (boss.stateTimer <= 0) {
      boss.state = 'windup';
      boss.stateTimer = enraged ? 0.48 : 0.62;
      boss.chargeDirX = nx;
      boss.chargeDirY = ny;
      boss.telegraphX = boss.x + nx * 120;
      boss.telegraphY = boss.y + ny * 120;
    }
  } else if (boss.state === 'windup') {
    boss.stateTimer -= dt;
    if (boss.stateTimer <= 0) {
      const pattern = boss.bossPatternIndex % 3;
      boss.bossPatternIndex += 1;

      if (variant === 'warden') {
        if (pattern === 0) {
          const count = enraged ? 12 : 8;
          const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
          for (let k = 0; k < count; k++) {
            spawnEnemyProj(boss.x, boss.y, baseAng + (k / count) * Math.PI * 2, 122, ENEMY_HITS.bossShot, PALETTE.EMBER, 'enemy_warden');
          }
          host.emitShockwave(boss.x, boss.y, 70, 0.025, 0.28, PALETTE.EMBER);
          host.emitVfx('warden_cleave_vortex', boss.x, boss.y, baseAng, 1.15);
          boss.state = 'recover';
          boss.stateTimer = enraged ? 0.55 : 0.78;
        } else if (pattern === 1) {
          const count = enraged ? 5 : 3;
          const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
          for (let k = 0; k < count; k++) {
            const offset = k - (count - 1) / 2;
            spawnEnemyProj(boss.x, boss.y, baseAng + offset * 0.22, 152, ENEMY_HITS.bossShot, PALETTE.CRIMSON, 'enemy_warden');
          }
          boss.state = 'recover';
          boss.stateTimer = enraged ? 0.48 : 0.7;
        } else {
          boss.state = 'attack';
          boss.stateTimer = 0.4;
        }
      } else if (variant === 'shade') {
        if (pattern === 0) {
          host.spawnBurst(boss.x, boss.y, 12, PALETTE.VIOLET, 80);
          const litTorch = host.props.find((pr) => pr.kind === 'torch' && pr.lit);
          if (litTorch) {
            boss.x = clamp(litTorch.x, 42, host.room.worldW - 42);
            boss.y = clamp(litTorch.y + 18, 42, host.room.worldH - 42);
            litTorch.lit = false;
            host.emitSfx('torchSnuff');
          } else {
            boss.x = clamp(target.x + (Math.random() < 0.5 ? -68 : 68), 44, host.room.worldW - 44);
            boss.y = clamp(target.y - 45, 44, host.room.worldH - 44);
          }
          host.emitSfx('shadeBlink');
          host.emitShockwave(boss.x, boss.y, 75, 0.03, 0.3, PALETTE.VIOLET);
          host.emitVfx('shade_blink_rift', boss.x, boss.y, 0, 1.05);
          host.spawnBurst(boss.x, boss.y, 14, PALETTE.CYAN, 85);
          const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
          const arcHalf = enraged ? 3 : 2;
          for (let k = -arcHalf; k <= arcHalf; k++) {
            spawnEnemyProj(boss.x, boss.y, baseAng + k * 0.21, 140, ENEMY_HITS.bossShot, PALETTE.VIOLET, 'enemy_shade');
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
          const count = enraged ? 10 : 7;
          for (let k = 0; k < count; k++) {
            spawnEnemyProj(boss.x, boss.y, (k / count) * Math.PI * 2, 118, ENEMY_HITS.bossShot, PALETTE.CYAN, 'enemy_shade');
          }
          boss.state = 'recover';
          boss.stateTimer = 0.7;
        } else {
          boss.state = 'attack';
          boss.stateTimer = 0.36;
        }
      } else {
        if (pattern === 0) {
          const spokes = enraged ? 14 : 10;
          const rot = boss.bossPatternIndex * 0.35;
          for (let k = 0; k < spokes; k++) {
            spawnEnemyProj(boss.x, boss.y, rot + (k / spokes) * Math.PI * 2, 128, ENEMY_HITS.bossShot, PALETTE.EMBER_BRIGHT, 'enemy_seraph');
          }
          host.emitShockwave(boss.x, boss.y, 85, 0.032, 0.32, PALETTE.EMBER_BRIGHT);
          host.emitVfx('seraph_radiant_nova', boss.x, boss.y, rot, 1.15);
          if (enraged && host.solarBeams.length === 0) {
            spawnSeraphSolarBeams(host, boss);
          }
          boss.state = 'recover';
          boss.stateTimer = enraged ? 0.42 : 0.62;
        } else if (pattern === 1) {
          const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
          const count = enraged ? 7 : 5;
          for (let k = 0; k < count; k++) {
            const offset = k - (count - 1) / 2;
            spawnEnemyProj(boss.x, boss.y, baseAng + offset * 0.18, 162, ENEMY_HITS.bossShot, PALETTE.CRIMSON, 'enemy_seraph');
          }
          boss.state = 'recover';
          boss.stateTimer = enraged ? 0.45 : 0.65;
        } else {
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2 + 0.4;
            spawnEnemyProj(boss.x, boss.y, a, 145, ENEMY_HITS.bossShot, PALETTE.EMBER, 'enemy_seraph');
          }
          boss.state = 'attack';
          boss.stateTimer = 0.34;
        }
      }
    }
  } else if (boss.state === 'attack') {
    boss.stateTimer -= dt;
    const chargeSpeed = (enraged ? 225 : 185) * slowMult;
    moveCircleWithCollisions(
      host.room,
      boss,
      boss.chargeDirX * chargeSpeed * dt,
      boss.chargeDirY * chargeSpeed * dt,
      false
    );
    if (boss.stateTimer <= 0) {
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
