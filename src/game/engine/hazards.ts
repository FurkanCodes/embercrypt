import { ENEMY_HITS } from '../balance';
import { fuse } from './passiveEffects';
import { PALETTE } from '../palette';
import { allocId } from '../rooms';
import { Player, Prop } from '../types';
import { findNearestEnemy } from './ai';
import { damageSceneryNear } from './breakables';
import { damageEnemy, damagePlayer } from './combat';
import type { EngineHost } from './EngineContext';
import { isNearView } from './helpers';
import { dropLoot } from './loot';

const TRAP_HEARD = 260;

export function kindleNearbyTorches(host: EngineHost, x: number, y: number, radius: number): void {
  for (const prop of host.props) {
    if (prop.kind !== 'torch' || prop.lit) continue;
    if (Math.hypot(prop.x - x, prop.y - y) <= radius) {
      prop.lit = true;
      host.emitSfx('torchKindle', prop);
      host.spawnBurst(prop.x, prop.y - 2, 8, PALETTE.EMBER_BRIGHT, 55);
    }
  }
}

export function updateHazards(host: EngineHost, dt: number): void {
  for (const h of host.room.hazards) {
    h.timer -= dt;
    if (h.state === 'idle' && h.timer <= 0) {
      h.state = 'telegraph';
      h.timer = 0.75;
    } else if (h.state === 'telegraph' && h.timer <= 0) {
      h.state = 'active';
      h.timer = 0.65;
      // In a big area, traps too far away to see stay quiet.
      if (!host.room.area || host.players.some((pl) => Math.hypot(pl.x - h.x, pl.y - h.y) < TRAP_HEARD)) host.emitSfx('trapTrigger', h);
    } else if (h.state === 'active' && h.timer <= 0) {
      h.state = 'idle';
      h.timer = 2.4;
    }

    if (h.state !== 'active') continue;

    for (const pl of host.players) {
      if (pl.downed || pl.dashTimer > 0 || pl.hazardCooldown > 0) continue;
      if (Math.hypot(pl.x - h.x, pl.y - h.y) < 10) {
        pl.hazardCooldown = 0.65;
        damagePlayer(host, pl, ENEMY_HITS.ground, h.x, h.y, {
          category: 'hazard',
          name: h.kind === 'lava_vent' ? 'Lava Vent' : 'Spike Trap',
        });
      }
    }

    for (const e of [...host.enemies]) {
      if (e.hp <= 0 || e.state === 'spawning' || e.asleep || e.hazardCooldown > 0) continue;
      if (e.kind === 'imp' || e.kind === 'shade') continue;
      if (Math.hypot(e.x - h.x, e.y - h.y) < e.radius + 7) {
        e.hazardCooldown = 0.6;
        const ang = Math.atan2(e.y - h.y, e.x - h.x);
        damageEnemy(host, e, 16, Math.cos(ang) * 90, Math.sin(ang) * 90, false, host.players[0]);
      }
    }
  }
}

export function updateTorches(host: EngineHost, dt: number): void {
  const turretOwner = host.players.find((pl) => pl.stats.torchTurret);
  for (const prop of host.props) {
    if (prop.kind !== 'torch' || !prop.lit) continue;

    if (Math.random() < dt * 4 && isNearView(host, prop.x, prop.y)) {
      host.particles.push({
        x: prop.x + (Math.random() - 0.5) * 4,
        y: prop.y - 3,
        vx: (Math.random() - 0.5) * 10,
        vy: -14 - Math.random() * 14,
        size: 1.5,
        color: Math.random() < 0.5 ? PALETTE.EMBER : PALETTE.EMBER_BRIGHT,
        life: 0.45,
        maxLife: 0.45,
      });
    }

    if (turretOwner && !host.room.cleared) {
      prop.turretTimer = (prop.turretTimer ?? 1.2) - dt;
      if (prop.turretTimer <= 0) {
        prop.turretTimer = 1.55;
        const target = findNearestEnemy(host, prop.x, prop.y, 145, new Set());
        if (target) {
          const ang = Math.atan2(target.y - prop.y, target.x - prop.x);
          host.projectiles.push({
            id: allocId(),
            owner: 'player',
            ownerId: turretOwner.id,
            x: prop.x,
            y: prop.y - 2,
            vx: Math.cos(ang) * 210,
            vy: Math.sin(ang) * 210,
            radius: 2.5,
            damage: Math.max(4, Math.round(turretOwner.stats.damage * 0.55)),
            knockback: 45,
            color: PALETTE.EMBER_BRIGHT,
            coreColor: PALETTE.WHITE,
            pierceLeft: 0,
            bouncesLeft: 0,
            homing: false,
            life: 0.85,
            isCrit: false,
            hitIds: new Set<number>(),
            trail: [],
          });
        }
      }
    }
  }
}

/** Breaks every matching prop. One barrel can set off others on the list, so each is looked up again first. */
export function destroyProps(host: EngineHost, test: (prop: Prop) => boolean, attacker?: Player): void {
  for (const prop of host.props.filter(test)) {
    const index = host.props.indexOf(prop);
    if (index >= 0) destroyProp(host, index, attacker);
  }
}

export function destroyProp(host: EngineHost, index: number, attacker?: Player): void {
  const prop = host.props[index];
  host.props.splice(index, 1);

  if (prop.kind === 'barrel') {
    detonateBarrel(host, prop, attacker ?? host.players[0]);
    return;
  }

  host.emitSfx('urnBreak', prop);
  const chunkColor = prop.kind === 'urn' ? PALETTE.BONE_SHADE : PALETTE.WOOD;
  host.spawnBurst(prop.x, prop.y, 4, chunkColor, 45);
  dropLoot(host, 'pot', prop.x, prop.y);
}

export function detonateBarrel(host: EngineHost, barrel: Prop, attacker: Player): void {
  const blastRadius = 68 * attacker.stats.barrelBlastMult;
  const dmg = Math.round(38 * attacker.stats.cursedDamageMult);

  host.emitSfx('barrelExplode', barrel);
  host.hitStopTimer = 0.045;
  host.addShake(0.26, 4, barrel);
  host.emitShockwave(barrel.x, barrel.y, blastRadius * 1.15, 0.042, 0.36, PALETTE.EMBER_BRIGHT);
  host.emitVfx('barrel_explosion', barrel.x, barrel.y, 0, Math.min(1.5, blastRadius / 68));

  host.flareRings.push({
    x: barrel.x,
    y: barrel.y,
    maxRadius: blastRadius,
    life: 0.26,
    maxLife: 0.26,
    color: PALETTE.EMBER,
  });
  host.spawnBurst(barrel.x, barrel.y, 26, PALETTE.EMBER_BRIGHT, 145);
  host.decals.push({ x: barrel.x, y: barrel.y, radius: 18, color: PALETTE.OUTLINE, alpha: 0.55 });
  for (let s = 0; s < 8; s++) {
    const ang = Math.random() * Math.PI * 2;
    host.particles.push({
      x: barrel.x + Math.cos(ang) * 6,
      y: barrel.y + Math.sin(ang) * 6,
      vx: Math.cos(ang) * 32,
      vy: Math.sin(ang) * 32 - 14,
      size: 3,
      color: '#6b5e7a',
      life: 0.45,
      maxLife: 0.45,
      kind: 'smoke',
    });
  }

  kindleNearbyTorches(host, barrel.x, barrel.y, blastRadius + 16);

  for (const e of [...host.enemies]) {
    if (e.hp <= 0 || e.state === 'spawning') continue;
    if (Math.hypot(e.x - barrel.x, e.y - barrel.y) <= blastRadius + e.radius) {
      const ang = Math.atan2(e.y - barrel.y, e.x - barrel.x);
      fuse(host, attacker, e);
      damageEnemy(host, e, dmg, Math.cos(ang) * 210, Math.sin(ang) * 210, true, attacker);
    }
  }

  destroyProps(host, (prop) => prop.kind === 'barrel' && Math.hypot(prop.x - barrel.x, prop.y - barrel.y) <= blastRadius, attacker);
  damageSceneryNear(host, barrel.x, barrel.y, blastRadius);
}
