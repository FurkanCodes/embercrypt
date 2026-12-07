import { PALETTE } from '../palette';
import { allocId, createEnemy } from '../rooms';
import { Enemy, Player, WALL_HIT } from '../types';
import { WEAPONS } from '../weapons';
import { findNearestEnemy } from './ai';
import { damageSceneryNear, shootScenery } from './breakables';
import { findHitObstacle, moveCircleWithCollisions } from './collision';
import type { EngineHost } from './EngineContext';
import { wakePack } from './packs';
import { destroyProp, destroyProps, kindleNearbyTorches } from './hazards';
import { buildJaggedArc, clamp } from './helpers';
import { detonateRollingKeg } from './skills';

export function revivePlayer(host: EngineHost, p: Player): void {
  p.downed = false;
  p.reviveProgress = 0;
  p.hp = Math.max(2, Math.ceil(p.maxHp * 0.5));
  p.invulnTimer = 1.6;
  p.heat = 0;
  p.burnoutTimer = 0;
  host.emitSfx('pickupHeart');
  host.spawnBurst(p.x, p.y, 18, PALETTE.CYAN, 95);
  host.spawnFloatingText(p.x, p.y - 14, 'REVIVED!', PALETTE.CYAN);
}

export function tryTriggerFlareNova(host: EngineHost, p: Player): void {
  if (p.burnoutTimer > 0 || p.heat < 25) {
    if (p.heat < 25 && p.burnoutTimer <= 0 && !host.room.cleared) {
      host.spawnFloatingText(p.x, p.y - 12, 'NEED 25% HEAT', PALETTE.BONE_SHADE);
    }
    return;
  }

  const heatRatio = clamp(p.heat / 100, 0.25, 1);
  const radius = (52 + heatRatio * 42) * p.stats.flareRadius;
  const dmg = Math.round(p.stats.damage * (1.5 + heatRatio * 1.4) * p.stats.cursedDamageMult);

  p.heat = 0;
  p.inOverdrive = false;
  p.castDuration = 0.38;
  p.castTimer = 0.38;
  host.emitSfx('flareNova');
  host.hitStopTimer = 0.04;
  host.addShake(0.22, 3.2);
  const flareColor = p.stats.flareFreeze ? PALETTE.CYAN : PALETTE.EMBER_BRIGHT;
  host.emitShockwave(p.x, p.y, radius * 1.25, 0.055, 0.42, flareColor);
  const novaId =
    p.weaponId === 'lance'
      ? 'lance_flare_nova'
      : p.weaponId === 'scattergun'
        ? 'marauder_flare_nova'
        : 'wand_flare_nova';
  host.emitVfx(novaId, p.x, p.y, p.aimAngle, Math.min(1.5, radius / 62));

  host.flareRings.push({
    x: p.x,
    y: p.y,
    maxRadius: radius,
    life: 0.28,
    maxLife: 0.28,
    color: flareColor,
  });
  host.spawnBurst(p.x, p.y, 24, flareColor, 140);
  for (let s = 0; s < 10; s++) {
    const ang = Math.random() * Math.PI * 2;
    host.particles.push({
      x: p.x + Math.cos(ang) * 8,
      y: p.y + Math.sin(ang) * 8,
      vx: Math.cos(ang) * 35,
      vy: Math.sin(ang) * 35 - 12,
      size: 3,
      color: '#6e648a',
      life: 0.42,
      maxLife: 0.42,
      kind: 'smoke',
    });
  }
  host.decals.push({ x: p.x, y: p.y, radius: 18, color: PALETTE.EMBER_DARK, alpha: 0.35 });

  kindleNearbyTorches(host, p.x, p.y, radius + 14);

  for (const ally of host.players) {
    if (ally.downed && Math.hypot(ally.x - p.x, ally.y - p.y) <= radius + 12) {
      ally.reviveProgress += 0.5;
      if (ally.reviveProgress >= 1) {
        revivePlayer(host, ally);
      }
    }
  }

  const clearR = radius * 0.68;
  for (let i = host.projectiles.length - 1; i >= 0; i--) {
    const proj = host.projectiles[i];
    if (proj.owner === 'enemy' && Math.hypot(proj.x - p.x, proj.y - p.y) <= clearR) {
      host.spawnBurst(proj.x, proj.y, 3, PALETTE.EMBER_BRIGHT, 45);
      host.projectiles.splice(i, 1);
    }
  }

  destroyProps(host, (prop) => prop.kind === 'barrel' && Math.hypot(prop.x - p.x, prop.y - p.y) <= radius + prop.radius, p);
  damageSceneryNear(host, p.x, p.y, radius);

  for (let i = host.enemies.length - 1; i >= 0; i--) {
    const enemy = host.enemies[i];
    if (enemy.state === 'spawning') continue;
    if (Math.hypot(enemy.x - p.x, enemy.y - p.y) <= radius + enemy.radius) {
      if (p.stats.flareFreeze) {
        enemy.slowTimer = 3.0;
      }
      const ang = Math.atan2(enemy.y - p.y, enemy.x - p.x);
      damageEnemy(host, enemy, dmg, Math.cos(ang) * 190, Math.sin(ang) * 190, true, p);
    }
  }
}

export function triggerDashNova(host: EngineHost, p: Player): void {
  const novaRadius = 48;
  const dmg = Math.round(p.stats.damage * 1.15 * p.stats.cursedDamageMult);
  host.spawnBurst(p.x, p.y, 18, PALETTE.EMBER, 110);
  host.decals.push({ x: p.x, y: p.y, radius: 14, color: PALETTE.EMBER_DARK, alpha: 0.35 });
  host.emitShockwave(p.x, p.y, novaRadius * 1.2, 0.03, 0.28, PALETTE.EMBER);
  const dashNovaId =
    p.weaponId === 'lance'
      ? 'lance_flare_nova'
      : p.weaponId === 'scattergun'
        ? 'marauder_flare_nova'
        : 'wand_flare_nova';
  host.emitVfx(dashNovaId, p.x, p.y, p.aimAngle, 0.72);

  destroyProps(host, (prop) => prop.kind === 'barrel' && Math.hypot(prop.x - p.x, prop.y - p.y) <= novaRadius + prop.radius, p);
  damageSceneryNear(host, p.x, p.y, novaRadius);

  for (let i = host.enemies.length - 1; i >= 0; i--) {
    const enemy = host.enemies[i];
    if (enemy.state === 'spawning') continue;
    const dist = Math.hypot(enemy.x - p.x, enemy.y - p.y);
    if (dist <= novaRadius + enemy.radius) {
      const ang = Math.atan2(enemy.y - p.y, enemy.x - p.x);
      damageEnemy(host, enemy, dmg, Math.cos(ang) * 150, Math.sin(ang) * 150, false, p);
    }
  }
}

export function firePlayerVolley(host: EngineHost, p: Player): void {
  const w = WEAPONS[p.weaponId];
  p.shotCount += 1;

  if (p.burnoutTimer <= 0) {
    p.heat += p.stats.heatPerShot * p.stats.heatGainMult;
    p.heatCoolDelay = 0.3;
    if (p.heat >= 100) {
      p.heat = 100;
      p.burnoutTimer = 2.0;
      p.burnoutFlashTimer = 0.35;
      p.inOverdrive = false;
      host.emitSfx('burnout');
      host.emitVfx('burnout_steam', p.x, p.y, 0, 1);
      host.addShake(0.18, 2.5);
      host.spawnBurst(p.x, p.y, 14, PALETTE.CRIMSON, 85);
      for (let s = 0; s < 6; s++) {
        host.particles.push({
          x: p.x + (Math.random() - 0.5) * 6,
          y: p.y,
          vx: (Math.random() - 0.5) * 24,
          vy: -18 - Math.random() * 14,
          size: 2.5,
          color: '#6b5e7a',
          life: 0.45,
          maxLife: 0.45,
          kind: 'smoke',
        });
      }
      host.spawnFloatingText(p.x, p.y - 14, 'BURNOUT!', PALETTE.CRIMSON);
    }
  }
  p.recoilTimer = 0.12;
  p.attackAnimDuration = p.weaponId === 'scattergun' ? 0.28 : p.weaponId === 'lance' ? 0.26 : 0.22;
  p.attackAnimTimer = p.attackAnimDuration;

  const total = p.stats.weaponProjectiles + p.stats.extraProjectiles;
  const spreadStep = p.stats.weaponSpread;
  const isHomingShot = p.stats.homingEveryN > 0 && p.shotCount % p.stats.homingEveryN === 0;

  const overdriveMult = p.inOverdrive ? 1.35 : 1;
  const lightDmgMult = p.inLightPool ? 1.25 : 1;
  const effectiveCrit = Math.min(0.95, p.stats.critChance + (p.inLightPool ? 0.25 : 0));

  let anyCrit = false;
  for (let i = 0; i < total; i++) {
    const offsetIndex = i - (total - 1) / 2;
    const angle = p.aimAngle + offsetIndex * spreadStep;
    const isCrit = Math.random() < effectiveCrit;
    if (isCrit) anyCrit = true;

    const baseDmg = p.stats.damage * overdriveMult * lightDmgMult * p.stats.cursedDamageMult;
    const dmg = Math.max(1, Math.round(isCrit ? baseDmg * 2 : baseDmg));
    const speed = p.stats.projectileSpeed * (isHomingShot ? 0.9 : 1);
    const muzzleDist = 9;
    host.projectiles.push({
      id: allocId(),
      owner: 'player',
      style: p.weaponId,
      x: p.x + Math.cos(angle) * muzzleDist,
      y: p.y + Math.sin(angle) * muzzleDist,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: isCrit ? 4 : p.weaponId === 'lance' ? 3.5 : 3,
      damage: dmg,
      knockback: p.stats.knockback,
      color: isHomingShot
        ? PALETTE.CYAN
        : p.inOverdrive
          ? PALETTE.EMBER_BRIGHT
          : isCrit
            ? PALETTE.EMBER_BRIGHT
            : w.color,
      coreColor: PALETTE.WHITE,
      pierceLeft: p.stats.pierce,
      bouncesLeft: p.stats.bounces,
      homing: isHomingShot && i === Math.floor(total / 2),
      life: p.stats.weaponRange,
      isCrit,
      hitIds: new Set<number>(),
      trail: [],
    });
  }

  if (anyCrit) host.emitSfx('critShoot');
  else host.emitSfx('shoot');

  const baseKick = p.weaponId === 'scattergun' ? 3.2 : p.weaponId === 'lance' ? 2.4 : 1.3;
  const kickMult = anyCrit || p.inOverdrive ? 1.35 : 1;
  host.addCameraKick(-Math.cos(p.aimAngle) * baseKick * kickMult, -Math.sin(p.aimAngle) * baseKick * kickMult);

  const mx = p.x + Math.cos(p.aimAngle) * 11;
  const my = p.y + Math.sin(p.aimAngle) * 11;
  const flashColor = isHomingShot ? PALETTE.CYAN : PALETTE.EMBER_BRIGHT;
  host.muzzleFlashes.push({
    x: mx,
    y: my,
    radius: p.weaponId === 'scattergun' ? 9 : 6,
    color: flashColor,
    life: 0.08,
    maxLife: 0.08,
  });
  host.spawnBurst(mx, my, 3, flashColor, 45);
}

export function updateProjectiles(host: EngineHost, dt: number): void {
  for (let i = host.projectiles.length - 1; i >= 0; i--) {
    const proj = host.projectiles[i];
    proj.life -= dt;
    if (proj.life <= 0) {
      host.projectiles.splice(i, 1);
      continue;
    }

    proj.trail.push({ x: proj.x, y: proj.y });
    if (proj.trail.length > 5) {
      proj.trail.shift();
    }

    if (proj.owner === 'player' && proj.homing) {
      const target = findNearestEnemy(host, proj.x, proj.y, 180, proj.hitIds);
      if (target) {
        const speed = Math.hypot(proj.vx, proj.vy);
        const desired = Math.atan2(target.y - proj.y, target.x - proj.x);
        const current = Math.atan2(proj.vy, proj.vx);
        let diff = desired - current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const nextAng = current + clamp(diff, -5.5 * dt, 5.5 * dt);
        proj.vx = Math.cos(nextAng) * speed;
        proj.vy = Math.sin(nextAng) * speed;
      }
    }

    const nextX = proj.x + proj.vx * dt;
    const nextY = proj.y + proj.vy * dt;

    if (proj.owner === 'player') {
      kindleNearbyTorches(host, nextX, nextY, 15);
    }

    let hitWall = false;
    const hitRectX = findHitObstacle(host.room, nextX, proj.y, proj.radius);
    const hitRectY = findHitObstacle(host.room, proj.x, nextY, proj.radius);

    if (hitRectX || hitRectY) {
      host.emitVfx(WALL_HIT, proj.x, proj.y, Math.atan2(proj.vy, proj.vx));
      if (proj.bouncesLeft > 0) {
        proj.bouncesLeft -= 1;
        if (hitRectX) proj.vx = -proj.vx;
        if (hitRectY) proj.vy = -proj.vy;
        host.spawnBurst(proj.x, proj.y, 4, proj.color, 55);
      } else {
        hitWall = true;
      }
    } else {
      const cornerHit = findHitObstacle(host.room, nextX, nextY, proj.radius);
      if (cornerHit) {
        if (proj.bouncesLeft > 0) {
          proj.bouncesLeft -= 1;
          proj.vx = -proj.vx;
          proj.vy = -proj.vy;
          host.spawnBurst(proj.x, proj.y, 4, proj.color, 55);
        } else {
          hitWall = true;
        }
      } else {
        proj.x = nextX;
        proj.y = nextY;
      }
    }

    if (hitWall) {
      host.spawnBurst(proj.x, proj.y, 4, proj.color, 50);
      host.projectiles.splice(i, 1);
      continue;
    }

    if (proj.owner === 'player') {
      shootScenery(host, proj);
      let consumed = false;
      for (let k = host.rollingKegs.length - 1; k >= 0; k--) {
        const keg = host.rollingKegs[k];
        if (Math.hypot(keg.x - proj.x, keg.y - proj.y) < keg.radius + proj.radius + 2) {
          host.rollingKegs.splice(k, 1);
          detonateRollingKeg(host, keg);
          if (proj.pierceLeft > 0) proj.pierceLeft -= 1;
          else consumed = true;
          break;
        }
      }
      if (consumed) {
        host.projectiles.splice(i, 1);
        continue;
      }
      for (let k = host.props.length - 1; k >= 0; k--) {
        const prop = host.props[k];
        if (!prop.destructible) continue;
        if (Math.hypot(prop.x - proj.x, prop.y - proj.y) < prop.radius + proj.radius) {
          destroyProp(host, k, host.players[0]);
          if (proj.pierceLeft > 0) proj.pierceLeft -= 1;
          else consumed = true;
          break;
        }
      }
      if (consumed) {
        host.projectiles.splice(i, 1);
        continue;
      }

      const chainCount = Math.max(...host.players.map((pl) => pl.stats.chainTargets));
      for (let k = host.enemies.length - 1; k >= 0; k--) {
        const enemy = host.enemies[k];
        if (!enemy || enemy.state === 'spawning' || proj.hitIds.has(enemy.id)) continue;
        if (Math.hypot(enemy.x - proj.x, enemy.y - proj.y) < enemy.radius + proj.radius) {
          proj.hitIds.add(enemy.id);
          const spd = Math.max(1, Math.hypot(proj.vx, proj.vy));
          const kbX = (proj.vx / spd) * proj.knockback;
          const kbY = (proj.vy / spd) * proj.knockback;
          damageEnemy(host, enemy, proj.damage, kbX, kbY, proj.isCrit, host.players[0]);

          if (chainCount > 0) {
            triggerChainLightning(host, enemy, proj.damage * 0.5, chainCount);
          }

          if (proj.pierceLeft > 0) {
            proj.pierceLeft -= 1;
          } else {
            host.projectiles.splice(i, 1);
            break;
          }
        }
      }
    } else {
      for (const pl of host.players) {
        if (
          !pl.downed &&
          pl.invulnTimer <= 0 &&
          Math.hypot(pl.x - proj.x, pl.y - proj.y) < pl.radius + proj.radius - 1
        ) {
          damagePlayer(host, pl, proj.damage, proj.x, proj.y);
          host.spawnBurst(proj.x, proj.y, 6, PALETTE.CRIMSON, 65);
          host.projectiles.splice(i, 1);
          break;
        }
      }
    }
  }
}

export function triggerChainLightning(
  host: EngineHost,
  sourceEnemy: Enemy,
  dmg: number,
  maxTargets: number
): void {
  const visited = new Set<number>([sourceEnemy.id]);
  let prev = sourceEnemy;
  const roundedDmg = Math.max(2, Math.round(dmg));

  for (let t = 0; t < maxTargets; t++) {
    const next = findNearestEnemy(host, prev.x, prev.y, 95, visited);
    if (!next) break;
    visited.add(next.id);
    host.lightningArcs.push({
      points: buildJaggedArc(prev.x, prev.y, next.x, next.y),
      life: 0.14,
      maxLife: 0.14,
    });
    damageEnemy(host, next, roundedDmg, 0, 0, false, host.players[0]);
    prev = next;
  }
}

export function damageEnemy(
  host: EngineHost,
  enemy: Enemy,
  amount: number,
  kbX: number,
  kbY: number,
  isCrit: boolean,
  attacker: Player
): void {
  const dmg = Math.max(1, Math.round(amount));
  enemy.hp -= dmg;
  if (enemy.asleep) wakePack(host, enemy);
  enemy.flashTimer = 0.08;
  const kbScale = enemy.kind === 'boss' ? 0.15 : enemy.kind === 'brute' ? 0.4 : 1;
  enemy.vx += kbX * kbScale;
  enemy.vy += kbY * kbScale;

  const hitVfxId = isCrit
    ? 'crit_impact'
    : attacker.weaponId === 'lance'
      ? 'hit_spark_lance'
      : attacker.weaponId === 'scattergun'
        ? 'hit_spark_scatter'
        : 'hit_spark_wand';
  host.emitVfx(hitVfxId, enemy.x, enemy.y, Math.atan2(kbY, kbX), isCrit ? 1.15 : 0.85);

  host.spawnBurst(
    enemy.x,
    enemy.y,
    isCrit ? 8 : 4,
    isCrit ? PALETTE.EMBER_BRIGHT : PALETTE.EMBER,
    75
  );
  host.spawnFloatingText(
    enemy.x + (Math.random() - 0.5) * 8,
    enemy.y - enemy.radius - 4,
    isCrit ? `${dmg}!` : `${dmg}`,
    isCrit ? PALETTE.EMBER_BRIGHT : PALETTE.BONE
  );

  if (enemy.hp <= 0) {
    const idx = host.enemies.indexOf(enemy);
    if (idx !== -1) host.enemies.splice(idx, 1);
    onEnemyKilled(host, enemy, isCrit, attacker);
  } else {
    host.emitSfx('enemyHit');
    if (isCrit) host.hitStopTimer = 0.025;
  }
}

export function onEnemyKilled(
  host: EngineHost,
  enemy: Enemy,
  wasCrit: boolean,
  killer: Player
): void {
  if (enemy.isDecoy) {
    host.emitSfx('shadeBlink');
    host.spawnBurst(enemy.x, enemy.y, 16, PALETTE.VIOLET, 95);
    host.spawnFloatingText(enemy.x, enemy.y - 10, 'ILLUSION!', PALETTE.CYAN);
    return;
  }

  host.emitSfx('enemyKill');
  host.hitStopTimer = enemy.kind === 'boss' ? 0.09 : wasCrit ? 0.035 : 0.02;
  host.addShake(enemy.kind === 'boss' ? 0.35 : 0.08, enemy.kind === 'boss' ? 4 : 1.5);
  if (enemy.kind === 'boss') {
    host.emitShockwave(enemy.x, enemy.y, 130, 0.06, 0.5, PALETTE.EMBER_BRIGHT);
    host.solarBeams = [];
    for (let j = host.enemies.length - 1; j >= 0; j--) {
      if (host.enemies[j].isDecoy) {
        host.spawnBurst(host.enemies[j].x, host.enemies[j].y, 10, PALETTE.VIOLET, 70);
        host.enemies.splice(j, 1);
      }
    }
    host.slowMoTimer = 0.32;
    host.slowMoScale = 0.24;
  } else if (!host.room.cleared && host.room.waves.length === 0 && !host.room.area && host.enemies.every((e) => e.isDecoy)) {
    host.slowMoTimer = 0.16;
    host.slowMoScale = 0.32;
    host.emitShockwave(enemy.x, enemy.y, 76, 0.05, 0.38, PALETTE.EMBER_BRIGHT);
  }

  killer.kills += 1;
  killer.score += enemy.scoreValue;

  for (const pl of host.players) {
    if (pl.stats.emberSiphon && pl.inLightPool) {
      pl.burnoutTimer = 0;
      pl.gold += 1;
    }
    if (pl.stats.vampiricThreshold > 0) {
      pl.vampiricCounter += 1;
      if (pl.vampiricCounter >= pl.stats.vampiricThreshold) {
        pl.vampiricCounter = 0;
        if (!pl.downed && pl.hp < pl.maxHp) {
          pl.hp = Math.min(pl.maxHp, pl.hp + 1);
          host.emitSfx('pickupHeart');
          host.spawnFloatingText(pl.x, pl.y - 12, '+1 HP', PALETTE.SLIME);
        }
      }
    }
  }

  const decalColor =
    enemy.kind === 'slime' || enemy.kind === 'mini_slime'
      ? PALETTE.SLIME_DARK
      : enemy.kind === 'shade'
        ? PALETTE.VIOLET_DARK
        : PALETTE.CRIMSON_DARK;
  host.decals.push({
    x: enemy.x,
    y: enemy.y,
    radius: enemy.radius + 2,
    color: decalColor,
    alpha: 0.45,
  });
  if (host.decals.length > 36) host.decals.shift();

  host.spawnBurst(
    enemy.x,
    enemy.y,
    enemy.kind === 'boss' ? 32 : 12,
    enemy.kind === 'slime' || enemy.kind === 'mini_slime'
      ? PALETTE.SLIME
      : enemy.kind === 'shade'
        ? PALETTE.CYAN
        : PALETTE.EMBER,
    enemy.kind === 'boss' ? 140 : 95
  );

  if (enemy.kind === 'slime' && host.room.floor >= 2) {
    for (const offsetX of [-8, 8]) {
      const mini = createEnemy(
        'mini_slime',
        host.room.floor,
        host.room.tiles,
        host.enemies,
        {
          x: clamp(enemy.x + offsetX, 26, host.room.worldW - 26),
          y: clamp(enemy.y, 28, host.room.worldH - 28),
        },
        killer.ascensionLevel
      );
      if (mini) host.enemies.push(mini);
    }
  }

  host.spawnPickup('xp', enemy.x, enemy.y, enemy.xpValue);
  if (Math.random() < 0.58 || enemy.kind === 'boss') {
    const goldAmt = enemy.kind === 'boss' ? 15 : 1 + Math.floor(Math.random() * 2);
    host.spawnPickup('gold', enemy.x + 4, enemy.y - 3, goldAmt);
  }
  if (
    enemy.kind === 'boss' ||
    (host.players.some((pl) => pl.hp < pl.maxHp) && Math.random() < 0.12)
  ) {
    host.spawnPickup('heart', enemy.x - 4, enemy.y + 3, 2);
  }

  host.saveRecords(false);
}

export function damagePlayer(
  host: EngineHost,
  p: Player,
  amount: number,
  srcX: number,
  srcY: number
): void {
  if (p.downed || p.invulnTimer > 0) return;

  p.hp = Math.max(0, p.hp - amount);
  p.invulnTimer = 0.72;
  p.flashTimer = 0.14;
  p.hurtVignetteTimer = 0.42;
  host.emitSfx('playerHurt');
  host.hitStopTimer = 0.045;
  host.addShake(0.22, 3.5);
  host.spawnBurst(p.x, p.y, 12, PALETTE.CRIMSON, 90);
  host.spawnFloatingText(p.x, p.y - 12, `-${amount}`, PALETTE.CRIMSON);

  const ang = Math.atan2(p.y - srcY, p.x - srcX);
  host.addCameraKick(Math.cos(ang) * 4.5, Math.sin(ang) * 4.5);
  moveCircleWithCollisions(host.room, p, Math.cos(ang) * 10, Math.sin(ang) * 10, false);

  if (p.hp <= 0) {
    const hasLivingAlly = host.players.some((ally) => ally.id !== p.id && !ally.downed);
    if (hasLivingAlly) {
      p.downed = true;
      p.reviveProgress = 0;
      p.heat = 0;
      p.burnoutTimer = 0;
      host.spawnFloatingText(p.x, p.y - 16, 'DOWNED!', PALETTE.CRIMSON);
    } else {
      host.checkPartyWipe();
    }
  }
}
