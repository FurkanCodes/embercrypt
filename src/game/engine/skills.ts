import { fuse } from './passiveEffects';
import { hasCapstone } from '../passives';
import { ELEMENT_COLORS, tinted } from '../elements';
import { PALETTE } from '../palette';
import { allocId } from '../rooms';
import { Enemy, RollingKeg } from '../types';
import { findNearestEnemy } from './ai';
import { updateAuras, updateEchoes, updateLater } from './casting';
import { damageSceneryNear } from './breakables';
import { updateCinderTides } from './cinderTide';
import { findHitObstacle } from './collision';
import { damageEnemy } from './combat';
import { landSkill } from './combos';
import { updateEmberOrbs } from './emberOrbs';
import type { EngineHost } from './EngineContext';
import { landGems, updateScorches } from './gemEffects';
import { destroyProps, kindleNearbyTorches } from './hazards';
import { clamp } from './helpers';
/** A parry this soon after raising the shield is a perfect one. */
const PERFECT_SEC = 0.16;

export function detonateRollingKeg(host: EngineHost, keg: RollingKeg): void {
  const owner = host.players.find((pl) => pl.id === keg.ownerId) ?? host.players[0];
  const blastRadius = (keg.empowered ? 74 : 62) * owner.stats.barrelBlastMult * keg.boost.size;
  const dmg = Math.round((keg.empowered ? 44 : 34) * keg.boost.power * owner.stats.cursedDamageMult);

  const triggerBlast = (bx: number, by: number, rad: number, hitDmg: number): Enemy[] => {
    const hit: Enemy[] = [];
    host.emitSfx('barrelExplode', keg);
    host.hitStopTimer = 0.04;
    host.addShake(0.24, 3.8, keg);
    host.emitShockwave(bx, by, rad * 1.15, 0.042, 0.34, PALETTE.EMBER_BRIGHT);
    host.emitVfx(tinted('keg_detonation', keg.boost.tint, keg.empowered), bx, by, 0, Math.min(1.9, rad / 62));
    host.flareRings.push({
      x: bx,
      y: by,
      maxRadius: rad,
      life: 0.26,
      maxLife: 0.26,
      color: PALETTE.EMBER,
    });
    host.spawnBurst(bx, by, 22, PALETTE.EMBER_BRIGHT, 135);
    host.decals.push({ x: bx, y: by, radius: 16, color: PALETTE.OUTLINE, alpha: 0.5 });
    kindleNearbyTorches(host, bx, by, rad + 16);

    for (const e of [...host.enemies]) {
      if (e.hp <= 0 || e.state === 'spawning') continue;
      if (Math.hypot(e.x - bx, e.y - by) <= rad + e.radius) {
        hit.push(e);
        const ang = Math.atan2(e.y - by, e.x - bx);
        fuse(host, owner, e);
        damageEnemy(host, e, hitDmg, Math.cos(ang) * 200, Math.sin(ang) * 200, true, owner, false, keg.boost);
      }
    }

    destroyProps(host, (prop) => prop.kind === 'barrel' && Math.hypot(prop.x - bx, prop.y - by) <= rad, owner);
    damageSceneryNear(host, bx, by, rad);
    return hit;
  };

  const hit = triggerBlast(keg.x, keg.y, blastRadius, dmg);
  landGems(host, owner, keg.boost, keg, blastRadius, hit);
  landSkill(host, owner, keg, blastRadius);

  if (keg.empowered) {
    const perp = Math.atan2(keg.vy, keg.vx) + Math.PI / 2;
    for (const side of [-1, 1]) {
      const sx = clamp(keg.x + Math.cos(perp) * 22 * side, 26, host.room.worldW - 26);
      const sy = clamp(keg.y + Math.sin(perp) * 22 * side, 26, host.room.worldH - 26);
      triggerBlast(sx, sy, blastRadius * 0.65, Math.round(dmg * 0.65));
    }
  }
}

export function updateHeroSkills(host: EngineHost, dt: number): void {
  updateEmberOrbs(host, dt);
  updateCinderTides(host, dt);
  updateAuras(host, dt);
  updateEchoes(host);
  updateLater(host);
  updateScorches(host, dt);

  // 1. Update Cinder Mage Pyre Pillars
  for (let i = host.pyrePillars.length - 1; i >= 0; i--) {
    const pillar = host.pyrePillars[i];
    if (!pillar.erupted) {
      pillar.fuse -= dt;
      if (pillar.fuse <= 0) {
        pillar.erupted = true;
        const owner = host.players.find((pl) => pl.id === pillar.ownerId) ?? host.players[0];
        const dmg = Math.round((pillar.empowered ? 34 : 26) * pillar.boost.power * owner.stats.cursedDamageMult);

        host.emitSfx('flareNova', pillar);
        host.addShake(0.18, 2.8, pillar);
        host.emitVfx(tinted('pyre_eruption', pillar.boost.tint, pillar.empowered), pillar.x, pillar.y, 0, (pillar.empowered ? 1.25 : 0.95) * pillar.boost.size);
        host.flareRings.push({
          x: pillar.x,
          y: pillar.y,
          maxRadius: pillar.radius,
          life: 0.24,
          maxLife: 0.24,
          color: pillar.boost.tint ? ELEMENT_COLORS[pillar.boost.tint].colorOuter : PALETTE.EMBER_BRIGHT,
        });
        host.spawnBurst(pillar.x, pillar.y, 10, PALETTE.EMBER_BRIGHT, 125);
        host.decals.push({ x: pillar.x, y: pillar.y, radius: 15, color: PALETTE.BG_VOID, alpha: 0.4 });
        kindleNearbyTorches(host, pillar.x, pillar.y, pillar.radius + 18);

        destroyProps(host, (prop) => prop.kind === 'barrel' && Math.hypot(prop.x - pillar.x, prop.y - pillar.y) <= pillar.radius + prop.radius, owner);
        damageSceneryNear(host, pillar.x, pillar.y, pillar.radius);

        const hit: Enemy[] = [];
        for (const e of [...host.enemies]) {
          if (e.hp <= 0 || e.state === 'spawning') continue;
          if (Math.hypot(e.x - pillar.x, e.y - pillar.y) <= pillar.radius + e.radius) {
            hit.push(e);
            const ang = Math.atan2(e.y - pillar.y, e.x - pillar.x);
            fuse(host, owner, e);
            damageEnemy(host, e, dmg, Math.cos(ang) * 165, Math.sin(ang) * 165, pillar.empowered, owner, false, pillar.boost);
          }
        }

        landGems(host, owner, pillar.boost, pillar, pillar.radius, hit);
        landSkill(host, owner, pillar, pillar.radius);

        if (pillar.empowered) {
          for (let b = 0; b < 6; b++) {
            const ang = (b / 6) * Math.PI * 2;
            host.projectiles.push({
              id: allocId(),
              owner: 'player',
              ownerId: owner.id,
              style: 'wand',
              boost: pillar.boost,
              x: pillar.x,
              y: pillar.y,
              vx: Math.cos(ang) * 235,
              vy: Math.sin(ang) * 235,
              radius: 3.2,
              damage: Math.max(8, Math.round(owner.stats.damage * 0.9)),
              knockback: 80,
              color: PALETTE.EMBER_BRIGHT,
              coreColor: PALETTE.WHITE,
              pierceLeft: 1,
              bouncesLeft: 0,
              homing: false,
              life: 0.9,
              isCrit: false,
              hitIds: new Set<number>(),
              trail: [],
            });
          }
        }
      }
    } else {
      pillar.life -= dt;
      if (Math.random() < dt * 10) {
        host.particles.push({
          x: pillar.x + (Math.random() - 0.5) * 10,
          y: pillar.y - 2,
          vx: (Math.random() - 0.5) * 14,
          vy: -22 - Math.random() * 18,
          size: 1.8,
          color: Math.random() < 0.5 ? PALETTE.EMBER : PALETTE.EMBER_BRIGHT,
          life: 0.42,
          maxLife: 0.42,
          kind: 'spark',
        });
      }
      if (pillar.life <= 0) {
        host.pyrePillars.splice(i, 1);
      }
    }
  }

  // 2. Update Ash Marauder Rolling Kegs
  for (let i = host.rollingKegs.length - 1; i >= 0; i--) {
    const keg = host.rollingKegs[i];
    keg.life -= dt;
    keg.vx *= Math.pow(0.45, dt);
    keg.vy *= Math.pow(0.45, dt);

    const nextX = keg.x + keg.vx * dt;
    const nextY = keg.y + keg.vy * dt;
    const hitObstacle = findHitObstacle(host.room, nextX, nextY, keg.radius);
    const hitEnemy = host.enemies.some(
      (e) => e.state !== 'spawning' && Math.hypot(e.x - nextX, e.y - nextY) <= e.radius + keg.radius + 2
    );

    if (hitObstacle || hitEnemy || keg.life <= 0) {
      host.rollingKegs.splice(i, 1);
      detonateRollingKeg(host, keg);
    } else {
      keg.x = nextX;
      keg.y = nextY;
      if (Math.random() < dt * 20) {
        host.particles.push({
          x: keg.x,
          y: keg.y - 3,
          vx: (Math.random() - 0.5) * 16,
          vy: -16 - Math.random() * 10,
          size: 1.5,
          color: PALETTE.EMBER_BRIGHT,
          life: 0.22,
          maxLife: 0.22,
          kind: 'spark',
        });
      }
    }
  }

  // 3. Update Solarian Knight Aegis Parry reflection window
  for (const p of host.players) {
    if (p.aegisTimer <= 0) continue;

    p.aegisTimer = Math.max(0, p.aegisTimer - dt);
    p.aegisAngle = p.aimAngle;
    const boost = p.aegisBoost;
    const maxArc = (p.aegisEmpowered ? 1.85 : 1.25) * (boost?.size ?? 1);
    const shieldDist = p.radius + 18 * (boost?.size ?? 1);

    for (let i = host.projectiles.length - 1; i >= 0; i--) {
      const proj = host.projectiles[i];
      if (proj.owner !== 'enemy') continue;
      const dist = Math.hypot(proj.x - p.x, proj.y - p.y);
      if (dist > shieldDist + proj.radius) continue;

      const incomingAng = Math.atan2(proj.y - p.y, proj.x - p.x);
      let diff = incomingAng - p.aegisAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > maxArc) continue;

      host.projectiles.splice(i, 1);
      p.aegisReflectCount += 1;
      // The Oath passive: raised just as the shot arrives, the other skills are ready again.
      const raised = (p.aegisEmpowered ? 0.62 : 0.46) - p.aegisTimer;
      if (p.aegisReflectCount === 1 && raised <= PERFECT_SEC && hasCapstone(p, 'oath')) {
        p.cooldowns = p.cooldowns.map((wait, slot) => (p.gear.skills[slot] === 'aegis_parry' ? wait : 0));
        host.spawnFloatingText(p.x, p.y - 18, 'PERFECT!', PALETTE.EMBER_BRIGHT);
      }
      p.heat = Math.max(0, p.heat - 8);

      const nearest = findNearestEnemy(host, p.x, p.y, 260, new Set());
      const baseReflectAng = nearest
        ? Math.atan2(nearest.y - proj.y, nearest.x - proj.x)
        : p.aegisAngle;
      const spd = Math.max(260, Math.hypot(proj.vx, proj.vy) * 2.15);
      const dmg = Math.round(p.stats.damage * 1.45 * (boost?.power ?? 1) * p.stats.cursedDamageMult);

      const offsets = p.aegisEmpowered ? [-0.2, 0, 0.2] : [0];
      for (const off of offsets) {
        const ang = baseReflectAng + off;
        host.projectiles.push({
          id: allocId(),
          owner: 'player',
          ownerId: p.id,
          style: 'lance',
          traits: boost?.gems.includes('storm') ? { style: 'lance', radius: 4, chain: 2 } : undefined,
          boost,
          x: proj.x,
          y: proj.y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          radius: 4,
          damage: dmg,
          knockback: 165,
          color: PALETTE.CYAN,
          coreColor: PALETTE.WHITE,
          pierceLeft: 2,
          bouncesLeft: 0,
          homing: false,
          life: 1.5,
          isCrit: true,
          hitIds: new Set<number>(),
          trail: [],
        });
      }

      host.emitSfx('parryReflect', p);
      host.emitVfx('aegis_parry_counter', proj.x, proj.y, baseReflectAng, p.aegisEmpowered ? 1.25 : 1);
      host.hitStopTimer = 0.035;
      host.addShake(0.12, 2.5, p);
      host.emitShockwave(proj.x, proj.y, 44, 0.025, 0.24, PALETTE.CYAN);
      host.spawnBurst(proj.x, proj.y, 12, PALETTE.EMBER_BRIGHT, 110);
      host.spawnFloatingText(p.x, p.y - 16, 'PARRIED!', PALETTE.CYAN);
    }
  }
}
