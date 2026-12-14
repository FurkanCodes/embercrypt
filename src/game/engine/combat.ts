import { createCombatReport, DamageSource, recordBurnout, recordCombatHit } from '../diagnostics';
import { addBossBreak } from './bosses';
import { fuse, passiveDamage, popFused } from './passiveEffects';
import { BOSS_HUNT, CRYPT_MASTERY, DROPS, ELEMENT_RULES, FORMS } from '../balance';
import { hasForge } from '../forge';
import { getItem, wears } from '../gear';
import { buildPack, hordeTotal } from '../hordes';
import { owePick } from './progression';
import { lootShare } from '../missions';
import { PALETTE } from '../palette';
import { hasCapstone, hasNode, skillBonus } from '../passives';
import { heatLimit } from '../skills';
import { updateSettings } from '../settings';
import type { Boost } from '../skills/gems';
import { drawIn, slam, strikeArea } from '../skills/parts';
import { allocId, createEnemy } from '../rooms';
import { Enemy, Player, Projectile, WALL_HIT } from '../types';
import { WEAPONS } from '../weapons';
import { findNearestEnemy } from './ai';
import { damageSceneryNear, shootScenery } from './breakables';
import { findHitObstacle, moveCircleWithCollisions } from './collision';
import { landSkill } from './combos';
import type { EngineHost } from './EngineContext';
import {
  arcForgeLightning,
  grantPartyWard,
  hasBurningNear,
  onForgeBastionHit,
  onForgeBurnout,
  onForgeHit,
  onForgeWardAbsorbed,
  readyForgeIcd,
} from './forgeEffects';
import { landGems } from './gemEffects';
import { wakePack } from './packs';
import { destroyProp, destroyProps, kindleNearbyTorches } from './hazards';
import { buildJaggedArc, clamp } from './helpers';
import { dropBossFinds, dropBossGems, dropFinds, dropGems, dropMaterials } from './loot';
import { applyElement } from './reactions';
import { DEFENCE, LAST_STAND, LAW_RULES, MODES, tierFor } from '../balance';
import { afterHit, gainWard, ignite, keywordDamage, onKeywordKill, onSkillHit, pulled } from './keywords';
import { throughArmour, throughBarrier } from './traits';
import { coolOff, keeps, payDebt, reachesOverdrive } from '../laws';
import { ELEMENT_COLORS, elementFit, tinted } from '../elements';
import { detonateRollingKeg } from './skills';
import { completeCurse, surviveScalingAt } from './missionRun';
import { bumpGoal, ensureGoalStats } from '../goals';

export function revivePlayer(host: EngineHost, p: Player): void {
  p.downed = false;
  p.reviveProgress = 0;
  p.hp = Math.ceil(p.maxHp * 0.5);
  p.ward = 0;
  p.invulnTimer = 1.6;
  p.heat = 0;
  p.burnoutTimer = 0;
  p.burntOut = false;
  host.emitSfx('pickupHeart', p);
  host.spawnBurst(p.x, p.y, 18, PALETTE.CYAN, 95);
  host.spawnFloatingText(p.x, p.y - 14, 'REVIVED!', PALETTE.CYAN);
}

export function triggerFlareNova(host: EngineHost, p: Player, boost: Boost): void {
  if (p.heat <= 0) return;
  const heatAtRelease = p.heat;
  const heatRatio = clamp(p.heat / 100, 0, 1);
  // Last Stand Release grows steeply: a trickle at low Heat, a crowd-clearer at a full bar.
  const survive = host.room.mission?.kind === 'survive';
  const radius = (survive ? 42 + heatRatio * heatRatio * heatRatio * 218 : 52 + Math.max(heatRatio, 0.25) * 42) * p.stats.flareRadius * boost.size;
  const dmg = Math.round(
    p.stats.damage * (survive ? 0.4 + heatRatio * heatRatio * heatRatio * 29 : 1.5 + Math.max(heatRatio, 0.25) * 1.4) * boost.power * p.stats.cursedDamageMult
  );

  // It lets out Heat, but pays no debts.
  if (!keeps(p, 'thermal_debt')) p.heat = 0;
  // (No invulnerability on hot Releases — the blast clearing space is the reward.)
  p.inOverdrive = false;
  p.castDuration = 0.38;
  p.castTimer = 0.38;
  host.emitSfx('flareNova', p);
  // Hit-stop and shake grow with the Heat spent: a trickle barely pauses, a perfect blast lands.
  host.hitStopTimer = survive ? 0.02 + heatRatio * heatRatio * heatRatio * 0.05 : 0.04;
  if (survive && heatAtRelease >= 85) host.addShake(0.3, 4.4, p);
  else host.addShake(0.22, 3.2, p);
  const flareColor = boost.tint ? ELEMENT_COLORS[boost.tint].colorOuter : p.stats.flareFreeze ? PALETTE.CYAN : PALETTE.EMBER_BRIGHT;
  host.emitShockwave(p.x, p.y, radius * 1.25, 0.055, 0.42, flareColor);
  const novaId =
    p.weaponId === 'lance'
      ? 'lance_flare_nova'
      : p.weaponId === 'scattergun'
        ? 'marauder_flare_nova'
        : 'wand_flare_nova';
  host.emitVfx(tinted(novaId, boost.tint), p.x, p.y, p.aimAngle, Math.min(2, radius / 62));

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

  const hit: Enemy[] = [];
  for (const enemy of [...host.enemies]) {
    if (enemy.hp <= 0 || enemy.state === 'spawning') continue;
    if (Math.hypot(enemy.x - p.x, enemy.y - p.y) <= radius + enemy.radius) {
      hit.push(enemy);
      if (p.stats.flareFreeze) {
        enemy.slowTimer = 3.0;
        enemy.slowFactor = 0.5;
      }
      const ang = Math.atan2(enemy.y - p.y, enemy.x - p.x);
      fuse(host, p, enemy);
      damageEnemy(host, enemy, dmg, Math.cos(ang) * 190, Math.sin(ang) * 190, true, p, false, boost);
    }
  }
  landGems(host, p, boost, p, radius, hit);

  // Last Stand goal: the most monsters this one Release killed.
  if (survive) {
    const kills = hit.filter((e) => e.hp <= 0).length;
    const stats = ensureGoalStats(p);
    const prevBest = stats.bestReleaseKills;
    if (kills > prevBest) stats.bestReleaseKills = kills;
    // Only exceptional Releases announce themselves; ordinary ones stay quiet under the blast.
    const perfect = heatAtRelease >= 85;
    if (kills >= 12 || (perfect && kills >= 8)) {
      const parts = [`${kills} KILLS`];
      if (perfect) parts.push('PERFECT RELEASE · 2× XP');
      if (kills > prevBest && prevBest >= 8) parts.push('NEW RELEASE RECORD');
      host.spawnFloatingText(p.x, p.y - 30, parts.join(' · '), PALETTE.GOLD);
    }
  }

  // Lesson resolution: any Release ends the showing; only a blast that hits a monster teaches it for good.
  if (survive && host.releaseLessonActive) {
    host.releaseLessonActive = false;
    if (hit.length > 0) updateSettings({ releaseLessonSeen: true });
    else host.releaseLessonReadyAt = performance.now() + 1500;
  }

  // A Release made at 85+ Heat pays double XP for the blast's own kills, in a brighter burst.
  if (survive && heatAtRelease >= 85) {
    for (const enemy of hit) {
      if (enemy.hp > 0) continue;
      host.spawnPickup('xp', enemy.x + (Math.random() - 0.5) * 8, enemy.y + (Math.random() - 0.5) * 8, enemy.xpValue);
      host.spawnBurst(enemy.x, enemy.y, 10, PALETTE.GOLD, 130);
    }
  }
}

/** A blast around the hero: from a dash, or from what they wear. */
export function triggerDashNova(host: EngineHost, p: Player, novaRadius = 48, power = 1.15): void {
  const dmg = Math.round(p.stats.damage * power * p.stats.cursedDamageMult);
  host.spawnBurst(p.x, p.y, 18, PALETTE.EMBER, 110);
  host.decals.push({ x: p.x, y: p.y, radius: 14, color: PALETTE.EMBER_DARK, alpha: 0.35 });
  host.emitShockwave(p.x, p.y, novaRadius * 1.2, 0.03, 0.28, PALETTE.EMBER);
  const dashNovaId =
    p.weaponId === 'lance'
      ? 'lance_flare_nova'
      : p.weaponId === 'scattergun'
        ? 'marauder_flare_nova'
        : 'wand_flare_nova';
  host.emitVfx(dashNovaId, p.x, p.y, p.aimAngle, 0.72 * (novaRadius / 48));

  destroyProps(host, (prop) => prop.kind === 'barrel' && Math.hypot(prop.x - p.x, prop.y - p.y) <= novaRadius + prop.radius, p);
  damageSceneryNear(host, p.x, p.y, novaRadius);

  for (const enemy of [...host.enemies]) {
    if (enemy.hp <= 0 || enemy.state === 'spawning') continue;
    const dist = Math.hypot(enemy.x - p.x, enemy.y - p.y);
    if (dist <= novaRadius + enemy.radius) {
      const ang = Math.atan2(enemy.y - p.y, enemy.x - p.x);
      fuse(host, p, enemy);
      damageEnemy(host, enemy, dmg, Math.cos(ang) * 150, Math.sin(ang) * 150, false, p);
    }
  }
}

/** Numbers on a monster that resisted. */
const RESISTED_GREY = '#8b8799';
/** Mage bolts burst this far, for this share of their damage. */
const BOLT_BLAST = 26;
const BOLT_BLAST_DAMAGE = 0.5;
/** The Knight's thrust also cuts a short arc in front. */
const SWEEP_REACH = 36;
const SWEEP_HALF_ANGLE = Math.PI / 3;
const SWEEP_DAMAGE = 0.6;
/** The Halo Glaive's circle hits harder than that. */
const SPIN_DAMAGE = 0.9;
/** Share of a special shot's damage dealt by its blast and its lightning. */
const END_BLAST_DAMAGE = 0.9;
const LEAP_DAMAGE = 0.7;
const AURA_SEC = 0.22;
const QUAKE_SEC = 0.08;
const RICOCHET_REACH = 120;
/** How long a thrown spear may take to come back. */
const RETURN_SEC = 1.6;
/** Seconds until a weaving shot swings its full width. */
const WEAVE_RAMP = 0.25;
const WARD_SEC = 25;

/** What worn items set off, as blast radius and share of the hero's damage. */
const MAIL_BLAST = [72, 2] as const;
const BELL_BLAST = [95, 2] as const;
const COAL_BLAST = [100, 3] as const;
const BELL_KILLS = 40;

/** Whole damage whose average is exact, so small bonuses count on small hits too. */
function rollWhole(damage: number): number {
  return Math.max(1, Math.floor(damage + Math.random()));
}

function spinGlaive(host: EngineHost, p: Player, hitIds: Set<number>, damage: number, radius: number): void {
  for (const turn of [0, 1, 2]) host.emitVfx('lance_thrust_arc', p.x, p.y, p.aimAngle + (turn * Math.PI * 2) / 3, radius / 45);
  damageSceneryNear(host, p.x, p.y, radius, 1);
  destroyProps(host, (prop) => prop.destructible && prop.kind !== 'barrel' && Math.hypot(prop.x - p.x, prop.y - p.y) <= radius, p);
  const whirl = hasForge(p, 'asc_glaive_whirl');
  if (hasForge(p, 'asc_glaive_bulwark')) {
    for (let i = host.projectiles.length - 1; i >= 0; i--) {
      const s = host.projectiles[i];
      if (s.owner === 'enemy' && Math.hypot(s.x - p.x, s.y - p.y) <= radius) {
        host.spawnBurst(s.x, s.y, 4, PALETTE.CYAN, 55);
        host.projectiles.splice(i, 1);
      }
    }
  }
  const struck: Enemy[] = [];
  for (const enemy of [...host.enemies]) {
    if (enemy.state === 'spawning' || enemy.hp <= 0) continue;
    const dx = enemy.x - p.x;
    const dy = enemy.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist > radius + enemy.radius) continue;
    if (whirl && dist > Math.max(10, radius - 18) && enemy.kind !== 'boss') {
      enemy.x -= (dx / Math.max(1, dist)) * 16;
      enemy.y -= (dy / Math.max(1, dist)) * 16;
      pulled(host, p, enemy, undefined);
    }
    hitIds.add(enemy.id);
    struck.push(enemy);
    const push = whirl ? -90 / Math.max(1, dist) : p.stats.knockback / Math.max(1, dist);
    damageEnemy(host, enemy, damage, dx * push, dy * push, false, p);
  }
  if (hasForge(p, 'asc_glaive_bulwark') && hitIds.size > 0) {
    gainWard(p, Math.min(10, hitIds.size * 2), host);
  }
  if (hasForge(p, 'asc_glaive_execution') && struck.length >= 1 && struck.length <= 2) {
    for (const enemy of struck) {
      if (enemy.hp <= 0) continue;
      enemy.mark = 'lightning';
      enemy.markLeft = ELEMENT_RULES.markSec;
      enemy.markBy = p.id;
      damageEnemy(host, enemy, damage * 0.7, 0, 0, true, p);
    }
  }
}

/** Hurts every enemy this near a shot, and returns them. */
function burnAround(host: EngineHost, proj: Projectile, reach: number, damage: number, push: number, owner: Player): Enemy[] {
  const hit: Enemy[] = [];
  for (const enemy of [...host.enemies]) {
    if (enemy.state === 'spawning' || enemy.hp <= 0) continue;
    const dx = enemy.x - proj.x;
    const dy = enemy.y - proj.y;
    const dist = Math.hypot(dx, dy);
    if (dist > reach + enemy.radius) continue;
    const force = push / Math.max(1, dist);
    hit.push(enemy);
    fuse(host, owner, enemy);
    damageEnemy(host, enemy, damage, dx * force, dy * force, false, owner, false, proj.boost);
  }
  if (hit.length > 0) payDebt(owner, proj.volley);
  return hit;
}

/** Takes a hero's shot away, with a bang if it has one. */
function endShot(host: EngineHost, index: number): void {
  const [proj] = host.projectiles.splice(index, 1);
  const owner = host.players.find((pl) => pl.id === proj.ownerId) ?? host.players[0];
  if (proj.traits?.style === 'orb' && hasForge(owner, 'asc_orb_collapse')) {
    host.emitSfx('barrelExplode', proj);
    host.emitVfx('barrel_explosion', proj.x, proj.y, 0, 52 / 80);
    burnAround(host, proj, 52, proj.damage * 1.4, 140, owner);
  }
  // One on its way back has had its bang.
  if (!proj.returning) blowUp(host, proj);
}

function blowUp(host: EngineHost, proj: Projectile): void {
  const blast = proj.traits?.endBlast;
  if (!blast) return;
  const owner = host.players.find((pl) => pl.id === proj.ownerId) ?? host.players[0];
  const reach = blast * owner.stats.barrelBlastMult;
  const { x, y } = proj;
  host.emitSfx('barrelExplode', proj);
  if (proj.traits?.blastVfx) host.emitVfx(proj.traits.blastVfx, x, y, 0, reach / 56);
  else host.emitVfx('barrel_explosion', x, y, 0, reach / 80);
  host.addShake(0.12, 1.8, proj);
  damageSceneryNear(host, x, y, reach);
  destroyProps(host, (prop) => prop.destructible && Math.hypot(prop.x - x, prop.y - y) <= reach, owner);
  const hit = burnAround(host, proj, reach, proj.damage * END_BLAST_DAMAGE, 130, owner);
  landGems(host, owner, proj.boost, { x, y }, reach, hit);
  if (proj.traits?.lands) landSkill(host, owner, { x, y }, reach);

  if (proj.traits?.style === 'shell') {
    if (hasForge(owner, 'asc_mortar_breach')) {
      for (const e of [...host.enemies]) {
        const dx = x - e.x;
        const dy = y - e.y;
        const dist = Math.hypot(dx, dy);
        if (e.hp <= 0 || e.state === 'spawning' || dist > reach + 24 + e.radius) continue;
        if (e.kind !== 'boss' && dist > 4) {
          e.vx += (dx / dist) * 140;
          e.vy += (dy / dist) * 140;
        }
        e.squeezeAt = 0;
        pulled(host, owner, e, undefined);
        e.squeezeAt = 0;
        pulled(host, owner, e, undefined);
      }
    }
    if (hasForge(owner, 'asc_mortar_cluster')) {
      for (let c = 0; c < 3; c++) {
        const ang = (c * Math.PI * 2) / 3 + 0.4;
        const cx = x + Math.cos(ang) * 36;
        const cy = y + Math.sin(ang) * 36;
        host.later.push({
          at: host.time + 0.12 + c * 0.08,
          playerId: owner.id,
          act: () => {
            host.emitSfx('barrelExplode', { x: cx, y: cy });
            host.emitVfx('barrel_explosion', cx, cy, 0, 28 / 80);
            for (const e of [...host.enemies]) {
              if (e.hp <= 0 || e.state === 'spawning' || Math.hypot(e.x - cx, e.y - cy) > 28 + e.radius) continue;
              damageEnemy(host, e, Math.max(6, Math.round(proj.damage * 0.45)), 0, 0, false, owner);
              ignite(owner, e, Math.max(5, proj.damage * 0.3), ELEMENT_RULES.markSec);
            }
          },
        });
      }
    }
    if (hasForge(owner, 'asc_mortar_smoke') && Math.hypot(owner.x - x, owner.y - y) <= 80) {
      gainWard(owner, 12, host);
      owner.forgeSpeedTimer = 2.0;
    }
  } else if (proj.traits?.style === 'quake') {
    if (hasForge(owner, 'asc_earth_faultline')) {
      for (const e of [...host.enemies]) {
        const dx = x - e.x;
        const dy = y - e.y;
        const dist = Math.hypot(dx, dy);
        if (e.hp <= 0 || e.state === 'spawning' || dist > reach + 22 + e.radius) continue;
        if (e.kind !== 'boss' && dist > 4) {
          e.vx += (dx / dist) * 140;
          e.vy += (dy / dist) * 140;
        }
        e.squeezeAt = 0;
        pulled(host, owner, e, undefined);
        e.squeezeAt = 0;
        pulled(host, owner, e, undefined);
      }
    }
    if (hasForge(owner, 'asc_earth_fortress')) {
      gainWard(owner, 10, host);
      owner.dashCooldownTimer += 0.4;
    }
  }
}

/** Sends a shot home, going off where it turns if it has a blast. */
function turnBack(host: EngineHost, proj: Projectile): void {
  blowUp(host, proj);
  const owner = host.players.find((pl) => pl.id === proj.ownerId) ?? host.players[0];
  if (proj.traits?.style === 'spear' && hasForge(owner, 'asc_spear_orbit')) {
    host.emitSfx('barrelExplode', proj);
    host.emitVfx('barrel_explosion', proj.x, proj.y, 0, 46 / 80);
    const hit = burnAround(host, proj, 46, proj.damage * 0.85, 110, owner);
    for (const e of hit) ignite(owner, e, Math.max(5, proj.damage * 0.35), ELEMENT_RULES.markSec);
  }
  proj.returning = true;
  proj.life = RETURN_SEC;
  // A skill's shot would shove everything onto the hero on its way home.
  if (proj.boost) proj.knockback = 0;
  // However big the crowd, it gets back.
  proj.pierceLeft = Infinity;
  proj.hitIds.clear();
}

/** What special shots do as they fly. Returns false once a thrown spear is back in hand. */
function flySpecialShot(host: EngineHost, proj: Projectile, dt: number): boolean {
  const traits = proj.traits!;
  const owner = host.players.find((pl) => pl.id === proj.ownerId) ?? host.players[0];
  if (proj.returning) {
    if (traits.style === 'spear' && hasForge(owner, 'asc_spear_orbit')) {
      for (const e of [...host.enemies]) {
        const dx = proj.x - e.x;
        const dy = proj.y - e.y;
        const d = Math.hypot(dx, dy);
        if (e.hp > 0 && e.kind !== 'boss' && d > 4 && d <= 32 + e.radius) {
          e.vx += (dx / d) * 140 * dt * 8;
          e.vy += (dy / d) * 140 * dt * 8;
        }
      }
    }
    const dx = owner.x - proj.x;
    const dy = owner.y - proj.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 14) {
      if (traits.style === 'spear') {
        if (hasForge(owner, 'asc_spear_impale')) owner.spearCharged = true;
        if (hasForge(owner, 'asc_spear_beacon')) {
          grantPartyWard(host, owner, 8);
          coolOff(owner, 10, 'help');
        }
      }
      return false;
    }
    const speed = Math.hypot(proj.vx, proj.vy);
    proj.vx = (dx / dist) * speed;
    proj.vy = (dy / dist) * speed;
  }
  if (traits.weave) {
    proj.age = (proj.age ?? 0) + dt;
    // The swing grows from nothing, so the shot leaves along the aim. This is the way it must
    // point to be `width * ramp * sin(age * rate)` to the side of its course.
    const { width, rate } = traits.weave;
    const ramp = Math.min(1, proj.age / WEAVE_RAMP);
    const growing = ramp < 1 ? Math.sin(proj.age * rate) / WEAVE_RAMP : 0;
    const across = width * (growing + ramp * rate * Math.cos(proj.age * rate));
    const sway = Math.atan2(across, Math.hypot(proj.vx, proj.vy));
    const turn = sway - (proj.sway ?? 0);
    const { vx, vy } = proj;
    proj.vx = vx * Math.cos(turn) - vy * Math.sin(turn);
    proj.vy = vx * Math.sin(turn) + vy * Math.cos(turn);
    proj.sway = sway;
  }
  if (traits.drag) {
    proj.pulseTimer = (proj.pulseTimer ?? FORMS.wellTickSec) - dt;
    if (proj.pulseTimer > 0) return true;
    proj.pulseTimer = FORMS.wellTickSec;
    drawIn(host, owner, proj, traits.drag.radius, traits.drag.damage, proj.boost);
    return true;
  }
  if (!traits.aura && !traits.quakes) return true;
  proj.pulseTimer = (proj.pulseTimer ?? 0) - dt;
  if (proj.pulseTimer > 0) return true;
  proj.pulseTimer = traits.aura ? AURA_SEC : QUAKE_SEC;
  host.emitVfx('ember_orb_impact', proj.x, proj.y, 0, traits.aura ? 0.9 : 0.7);
  if (traits.aura) {
    damageSceneryNear(host, proj.x, proj.y, traits.aura, 1);
    const hit = burnAround(host, proj, traits.aura, proj.damage, 12, owner);
    if (hasForge(owner, 'asc_orb_inferno_wake')) {
      for (const e of hit) ignite(owner, e, Math.max(6, proj.damage * 0.5), ELEMENT_RULES.markSec);
    }
    if (hasForge(owner, 'asc_orb_collapse')) {
      for (const e of [...host.enemies]) {
        const dx = proj.x - e.x;
        const dy = proj.y - e.y;
        const d = Math.hypot(dx, dy);
        if (e.hp <= 0 || e.state === 'spawning' || d > traits.aura + 18 + e.radius) continue;
        if (e.kind !== 'boss' && d > 4) {
          e.vx += (dx / d) * 65;
          e.vy += (dy / d) * 65;
        }
        pulled(host, owner, e, undefined);
      }
    }
    if (hasForge(owner, 'asc_orb_hearth')) {
      if (host.players.some((pl) => !pl.downed && !pl.extracted && Math.hypot(pl.x - proj.x, pl.y - proj.y) <= 54)) {
        grantPartyWard(host, owner, 4 * AURA_SEC, 54);
        coolOff(owner, 4 * AURA_SEC, 'help');
      }
    }
  }
  if (traits.quakes && hasForge(owner, 'asc_earth_fissure')) {
    const hit = burnAround(host, proj, 26, Math.max(4, proj.damage * 0.4), 25, owner);
    for (const e of hit) ignite(owner, e, Math.max(5, proj.damage * 0.35), ELEMENT_RULES.markSec);
  }
  return true;
}

/** Sends a spent slug on to the next enemy. Returns false if there is none. */
function ricochet(host: EngineHost, proj: Projectile): boolean {
  if (!proj.ricochetsLeft) return false;
  const owner = host.players.find((pl) => pl.id === proj.ownerId) ?? host.players[0];
  let next = findNearestEnemy(host, proj.x, proj.y, RICOCHET_REACH, proj.hitIds);
  if (!next && hasForge(owner, 'asc_rattle_rebound')) {
    const currentId = [...proj.hitIds].pop();
    next =
      host.enemies.find(
        (e) => e.hp > 0 && e.state !== 'spawning' && !e.asleep && e.id !== currentId && Math.hypot(e.x - proj.x, e.y - proj.y) <= RICOCHET_REACH
      ) ??
      host.enemies.find((e) => e.hp > 0 && e.state !== 'spawning' && !e.asleep && Math.hypot(e.x - proj.x, e.y - proj.y) <= RICOCHET_REACH) ??
      null;
    if (next) proj.hitIds.clear();
  }
  if (!next) return false;
  proj.ricochetsLeft -= 1;
  if (hasForge(owner, 'asc_rattle_bone_ward')) {
    gainWard(owner, 2, host);
    owner.dashCooldownTimer += 0.15;
  }
  const speed = Math.hypot(proj.vx, proj.vy) * (hasForge(owner, 'asc_rattle_pinball') ? 1.12 : 1);
  const angle = Math.atan2(next.y - proj.y, next.x - proj.x);
  proj.vx = Math.cos(angle) * speed;
  proj.vy = Math.sin(angle) * speed;
  proj.life = Math.max(proj.life, 0.6);
  return true;
}

function sweepLance(host: EngineHost, p: Player, hitIds: Set<number>, damage: number): void {
  const tipX = p.x + Math.cos(p.aimAngle) * 20;
  const tipY = p.y + Math.sin(p.aimAngle) * 20;
  damageSceneryNear(host, tipX, tipY, 18, 1);
  destroyProps(host, (prop) => prop.destructible && prop.kind !== 'barrel' && Math.hypot(prop.x - tipX, prop.y - tipY) <= 20, p);
  for (const enemy of [...host.enemies]) {
    if (enemy.state === 'spawning' || enemy.hp <= 0) continue;
    const dx = enemy.x - p.x;
    const dy = enemy.y - p.y;
    if (Math.hypot(dx, dy) > SWEEP_REACH + enemy.radius) continue;
    const ang = Math.atan2(dy, dx);
    if (Math.cos(ang - p.aimAngle) < Math.cos(SWEEP_HALF_ANGLE)) continue;
    // Whoever the thrust itself will strike takes that instead.
    if (Math.abs(Math.sin(ang - p.aimAngle)) * Math.hypot(dx, dy) < enemy.radius + 3) continue;
    hitIds.add(enemy.id);
    damageEnemy(host, enemy, damage, Math.cos(ang) * p.stats.knockback, Math.sin(ang) * p.stats.knockback, false, p);
  }
}

function burstBolt(host: EngineHost, proj: Projectile, struck: Enemy, owner: Player): void {
  host.emitVfx('ember_orb_impact', struck.x, struck.y, 0, 0.8);
  damageSceneryNear(host, struck.x, struck.y, proj.blast!, 1);
  destroyProps(host, (prop) => prop.destructible && Math.hypot(prop.x - struck.x, prop.y - struck.y) <= proj.blast!, owner);
  for (const enemy of [...host.enemies]) {
    if (enemy === struck || enemy.state === 'spawning' || enemy.hp <= 0 || proj.hitIds.has(enemy.id)) continue;
    const dx = enemy.x - struck.x;
    const dy = enemy.y - struck.y;
    const dist = Math.hypot(dx, dy);
    if (dist > proj.blast! + enemy.radius) continue;
    const push = 70 / Math.max(1, dist);
    damageEnemy(host, enemy, proj.damage * BOLT_BLAST_DAMAGE, dx * push, dy * push, false, owner);
  }
}

/** Burnout under the Imprisonment Law: the ground takes the Heat and throws it back up. */
function erupt(host: EngineHost, p: Player): void {
  const { radius, damage, push, drawnFor } = LAW_RULES.imprisonment;
  const reach = radius * skillBonus(p, 'size');
  p.heat = 0;
  p.inOverdrive = false;
  // Furnace's rage is worth having, so it still comes.
  if (hasCapstone(p, 'furnace')) p.burnoutTimer = 2;
  host.emitSfx('barrelExplode', p);
  host.emitVfx('fireball_blast_meteor', p.x, p.y, 0, reach / drawnFor);
  host.addShake(0.22, 3.2, p);
  host.spawnFloatingText(p.x, p.y - 14, 'ERUPTION!', PALETTE.EMBER_BRIGHT);
  // Whatever Ward was stored goes up with it.
  const stored = p.ward * LAW_RULES.imprisonment.perWard;
  p.ward = 0;
  strikeArea(host, p, p, { radius: reach, damage: (damage + stored) * skillBonus(p, 'power'), push });
  if (wears(p, 'coal_heart')) triggerDashNova(host, p, ...COAL_BLAST);
  onForgeBurnout(host, p);
}

/** Heats a hero up, into Burnout if it is too much. */
export function addHeat(host: EngineHost, p: Player, amount: number): void {
  if (p.burnoutTimer > 0 || p.burntOut) return;
  const beforeHeat = p.heat;
  p.heat += amount;
  // Crossing into the perfect window (85+) gets its own short cue, distinct from level-up.
  if (host.room.mission?.kind === 'survive' && beforeHeat < 85 && p.heat >= 85) host.emitSfx('heatReady', p);
  p.heatCoolDelay = keeps(p, 'inversion') ? LAW_RULES.inversion.delay : 0.3;
  // Burnout always means a full bar in Last Stand — auras cannot lower the threshold there.
  const limit = host.room.mission?.kind === 'survive' ? 100 : heatLimit(p);
  if (p.heat >= limit) {
    if (keeps(p, 'imprisonment')) return erupt(host, p);
    // Burning out always costs the full wait, however low the limit.
    // In Last Stand Burnout latches at 100 until the player presses Release to cool down (no timer).
    p.heat = 100;
    if (host.room.mission?.kind === 'survive') {
      p.burntOut = true;
      p.burnoutTimer = 0;
    } else {
      p.burnoutTimer = hasNode(p, 'furnace.6') ? (hasCapstone(p, 'furnace') ? 2.6 : 1.6) : 2.0;
    }
    p.burnoutFlashTimer = 0.35;
    p.inOverdrive = false;
    recordBurnout((host.combatReports[p.id] ??= createCombatReport()));
    host.emitSfx('burnout', p);
    host.emitVfx('burnout_steam', p.x, p.y, 0, 1);
    host.addShake(0.18, 2.5, p);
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
    if (hasNode(p, 'furnace.7')) {
      gainWard(p, 16, host);
      host.emitVfx('fireball_blast_meteor', p.x, p.y, 0, 75 / 66);
      for (const e of [...host.enemies]) {
        if (e.hp > 0 && e.state !== 'spawning' && Math.hypot(e.x - p.x, e.y - p.y) <= 75 + e.radius) {
          damageEnemy(host, e, 24 * p.stats.cursedDamageMult, 0, 0, false, p);
          ignite(p, e, 10, ELEMENT_RULES.markSec);
        }
      }
    }
    if (wears(p, 'coal_heart')) triggerDashNova(host, p, ...COAL_BLAST);
    onForgeBurnout(host, p);
  }
}

export function firePlayerVolley(host: EngineHost, p: Player): void {
  const w = WEAPONS[p.weaponId];
  const special = getItem(p.gear.weapon);
  const traits = special?.shot;
  p.shotCount += 1;

  // Attacks pay debt instead of adding to it.
  const volley = keeps(p, 'thermal_debt') ? { paid: false } : undefined;
  // Last Stand Heat comes from kills, not shots (see onEnemyKilled).
  if (!volley && host.room.mission?.kind !== 'survive') addHeat(host, p, p.stats.heatPerShot * p.stats.heatGainMult);
  p.recoilTimer = 0.12;
  p.attackAnimDuration = p.weaponId === 'scattergun' ? 0.28 : p.weaponId === 'lance' ? 0.26 : 0.22;
  p.attackAnimTimer = p.attackAnimDuration;

  if (p.inOverdrive && hasForge(p, 'asc_dragon_backdraft') && readyForgeIcd(p, 'asc_backdraft', 0.3, host.time)) {
    gainWard(p, 2, host);
  }
  if (p.shotCount % 4 === 0 && hasForge(p, 'asc_starter_wardweave')) {
    grantPartyWard(host, p, 5);
  }
  const focusVolley = p.shotCount % 3 === 0 && hasForge(p, 'asc_starter_focus');
  const impaledVolley = Boolean(p.spearCharged && hasForge(p, 'asc_spear_impale'));
  if (impaledVolley) p.spearCharged = false;
  const scrapperBonus = Boolean(p.scrapperLoaded && hasNode(p, 'scrapper.5'));
  if (scrapperBonus) p.scrapperLoaded = false;
  const guaranteedCrit = Boolean(p.lancerCrit && hasNode(p, 'lancer.4'));
  if (guaranteedCrit) p.lancerCrit = false;

  const total = p.stats.weaponProjectiles + p.stats.extraProjectiles + (scrapperBonus ? 2 : 0);
  const spreadStep = p.stats.weaponSpread;
  const isHomingShot = p.stats.homingEveryN > 0 && p.shotCount % p.stats.homingEveryN === 0;

  const overdriveMult = p.inOverdrive ? 1.35 : 1;
  const lightDmgMult = p.inLightPool ? 1.25 : 1;
  const effectiveCrit = Math.min(0.95, p.stats.critChance + (p.inLightPool ? 0.25 : 0));

  let anyCrit = false;
  const swept = new Set<number>();
  const swingDamage = p.stats.damage * overdriveMult * lightDmgMult * p.stats.cursedDamageMult;
  if (special?.spin) {
    const spinR = special.spin + p.stats.extraProjectiles * 8 + (hasForge(p, 'asc_glaive_whirl') ? 22 : 0);
    spinGlaive(host, p, swept, swingDamage * SPIN_DAMAGE, spinR);
  } else if (p.weaponId === 'lance' && !traits) {
    sweepLance(host, p, swept, swingDamage * SWEEP_DAMAGE);
  }
  if (swept.size > 0) payDebt(p, volley);
  const aimDist = Math.hypot(p.input.mouseX - p.x, p.input.mouseY - p.y);
  const centerIdx = Math.floor(total / 2);
  for (let i = 0; i < total; i++) {
    const offsetIndex = i - (total - 1) / 2;
    const angle = p.aimAngle + offsetIndex * spreadStep;
    const isCrit = guaranteedCrit || Math.random() < effectiveCrit;
    if (isCrit) anyCrit = true;

    const baseDmg = p.stats.damage * overdriveMult * lightDmgMult * p.stats.cursedDamageMult;
    const dmg = rollWhole(isCrit ? baseDmg * 2 : baseDmg);
    const isFocus = focusVolley && i === centerIdx;
    const speed = p.stats.projectileSpeed * (isHomingShot ? 0.9 : 1) * (isFocus ? 1.3 : 1);
    const muzzleDist = 9;
    host.projectiles.push({
      id: allocId(),
      owner: 'player',
      ownerId: p.id,
      volley,
      blast: p.weaponId === 'wand' && !traits ? BOLT_BLAST : undefined,
      reach: traits ? traits.reach : p.weaponId === 'lance' ? 4 : undefined,
      traits,
      forgeTag:
        impaledVolley && i === centerIdx
          ? 'impaled'
          : isFocus
            ? 'focus'
            : scrapperBonus
              ? 'scrapper_shock'
              : undefined,
      ricochetsLeft:
        traits?.ricochets !== undefined ? traits.ricochets + (hasForge(p, 'asc_rattle_pinball') ? 3 : 0) : undefined,
      style: traits?.style ?? p.weaponId,
      x: p.x + Math.cos(angle) * muzzleDist,
      y: p.y + Math.sin(angle) * muzzleDist,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: traits ? traits.radius : isCrit || isFocus ? 4 : p.weaponId === 'lance' ? 3.5 : 3,
      damage: dmg,
      knockback: p.stats.knockback,
      color:
        isHomingShot || isFocus || (impaledVolley && i === centerIdx)
          ? PALETTE.CYAN
          : p.inOverdrive
            ? PALETTE.EMBER_BRIGHT
            : isCrit
              ? PALETTE.EMBER_BRIGHT
              : w.color,
      coreColor: PALETTE.WHITE,
      pierceLeft: p.stats.pierce + (isFocus ? 2 : 0),
      bouncesLeft: p.stats.bounces,
      homing: traits?.homing || (isHomingShot && i === centerIdx),
      life: traits?.lobbed ? clamp((aimDist - muzzleDist) / speed, 0.08, p.stats.weaponRange) : p.stats.weaponRange,
      isCrit,
      hitIds: new Set(swept),
      trail: [],
    });
  }

  if (anyCrit) host.emitSfx('critShoot', p);
  else host.emitSfx('shoot', p);

  const baseKick = p.weaponId === 'scattergun' ? 3.2 : p.weaponId === 'lance' ? 2.4 : 1.3;
  const kickMult = anyCrit || p.inOverdrive ? 1.35 : 1;
  if (p.id === host.localPlayerId) host.addCameraKick(-Math.cos(p.aimAngle) * baseKick * kickMult, -Math.sin(p.aimAngle) * baseKick * kickMult);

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
    if (proj.life <= 0 && proj.traits?.returns && !proj.returning) turnBack(host, proj);
    if (proj.life <= 0) {
      endShot(host, i);
      continue;
    }
    if (proj.traits && !flySpecialShot(host, proj, dt)) {
      host.projectiles.splice(i, 1);
      continue;
    }

    proj.trail.push({ x: proj.x, y: proj.y });
    if (proj.trail.length > 5) {
      proj.trail.shift();
    }

    if (proj.owner === 'player' && proj.homing) {
      const owner = host.players.find((pl) => pl.id === proj.ownerId);
      let target: Enemy | null = null;
      if (owner && proj.traits?.style === 'moth' && hasForge(owner, 'asc_moth_stalker')) {
        let best = Infinity;
        for (const e of host.enemies) {
          if (e.hp <= 0 || e.state === 'spawning' || e.asleep || proj.hitIds.has(e.id)) continue;
          if (!e.elite && !e.champion && e.kind !== 'boss') continue;
          const d = Math.hypot(e.x - proj.x, e.y - proj.y);
          if (d <= 180 && d < best) {
            best = d;
            target = e;
          }
        }
      }
      target ??= findNearestEnemy(host, proj.x, proj.y, 180, proj.hitIds);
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
    // Big shots still fit where small ones do, and a spear on its way back goes through walls.
    const girth = Math.min(4, proj.radius);
    const strikes = (x: number, y: number) => (proj.returning ? null : findHitObstacle(host.room, x, y, proj.owner === 'player' ? girth : proj.radius));
    const hitRectX = strikes(nextX, proj.y);
    const hitRectY = strikes(proj.x, nextY);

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
      const cornerHit = strikes(nextX, nextY);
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
      if (proj.traits?.returns) turnBack(host, proj);
      else endShot(host, i);
      continue;
    }

    if (proj.owner === 'player') {
      const owner = host.players.find((pl) => pl.id === proj.ownerId) ?? host.players[0];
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
        endShot(host, i);
        continue;
      }
      for (let k = host.props.length - 1; k >= 0; k--) {
        const prop = host.props[k];
        if (!prop.destructible) continue;
        if (Math.hypot(prop.x - proj.x, prop.y - proj.y) < prop.radius + proj.radius) {
          destroyProp(host, k, owner);
          if (proj.pierceLeft > 0) proj.pierceLeft -= 1;
          else consumed = true;
          break;
        }
      }
      if (consumed) {
        endShot(host, i);
        continue;
      }

      const chainCount = owner.stats.chainTargets;
      const reach = proj.radius + (proj.reach ?? 0);
      for (let k = host.enemies.length - 1; k >= 0; k--) {
        const enemy = host.enemies[k];
        if (!enemy || enemy.state === 'spawning' || proj.hitIds.has(enemy.id)) continue;
        if (Math.hypot(enemy.x - proj.x, enemy.y - proj.y) < enemy.radius + reach) {
          proj.hitIds.add(enemy.id);
          payDebt(owner, proj.volley);
          const spd = Math.max(1, Math.hypot(proj.vx, proj.vy));
          const kbX = (proj.vx / spd) * proj.knockback;
          const kbY = (proj.vy / spd) * proj.knockback;
          if (proj.boost?.gems.includes('frost')) {
            enemy.slowTimer = Math.max(enemy.slowTimer, 2);
            enemy.slowFactor = 0.5;
          }
          // Shots that fly on through do most of their harm by touch.
          if (proj.traits?.weave || proj.traits?.drag || (proj.boost && proj.traits?.returns)) fuse(host, owner, enemy);
          damageEnemy(host, enemy, proj.damage, kbX, kbY, proj.isCrit, owner, false, proj.boost);
          onForgeHit(host, owner, enemy, proj);
          if (proj.blast) burstBolt(host, proj, enemy, owner);

          const leaps = proj.traits?.chain ?? 0;
          if (chainCount + leaps > 0) {
            triggerChainLightning(host, enemy, proj.damage * (leaps ? LEAP_DAMAGE : 0.5), chainCount + leaps, owner, proj.boost);
          }

          if (proj.pierceLeft > 0) {
            proj.pierceLeft -= 1;
          } else if (ricochet(host, proj)) {
            break;
          } else {
            endShot(host, i);
            break;
          }
        }
      }
    } else {
      for (const pl of host.players) {
        if (
          !pl.downed &&
          !pl.extracted &&
          pl.invulnTimer <= 0 &&
          Math.hypot(pl.x - proj.x, pl.y - proj.y) < pl.radius + proj.radius - 1
        ) {
          damagePlayer(host, pl, proj.damage, proj.x, proj.y, {
            category: proj.fromBoss ? 'boss' : 'projectile',
            name: proj.sourceName ?? (proj.fromBoss ? 'Boss Shot' : 'Enemy Shot'),
            sourceEnemy: proj.sourceEnemyId === undefined ? undefined : host.enemies.find((e) => e.id === proj.sourceEnemyId),
          });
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
  maxTargets: number,
  attacker: Player,
  boost?: Boost
): void {
  const living = hasForge(attacker, 'asc_storm_living');
  const thunderKing = hasForge(attacker, 'asc_storm_thunder_king');
  const targets = maxTargets + (living ? 2 : 0);
  const reach = living ? 130 : 95;
  const visited = new Set<number>([sourceEnemy.id]);
  let prev = sourceEnemy;
  const roundedDmg = Math.max(2, Math.round(dmg));
  let jumped = 0;

  for (let t = 0; t < targets; t++) {
    const next = findNearestEnemy(host, prev.x, prev.y, reach, visited);
    if (!next) break;
    jumped++;
    visited.add(next.id);
    host.lightningArcs.push({
      points: buildJaggedArc(prev.x, prev.y, next.x, next.y),
      life: 0.14,
      maxLife: 0.14,
    });
    if (living) {
      next.mark = 'lightning';
      next.markLeft = ELEMENT_RULES.markSec;
      next.markBy = attacker.id;
    }
    damageEnemy(host, next, roundedDmg, 0, 0, false, attacker, false, boost);
    prev = next;
  }

  if (thunderKing && jumped < targets && sourceEnemy.hp > 0) {
    const unused = targets - jumped;
    sourceEnemy.mark = 'lightning';
    sourceEnemy.markLeft = ELEMENT_RULES.markSec;
    sourceEnemy.markBy = attacker.id;
    host.spawnFloatingText(sourceEnemy.x, sourceEnemy.y - sourceEnemy.radius - 10, 'THUNDER!', PALETTE.CYAN);
    damageEnemy(host, sourceEnemy, Math.max(2, Math.round(roundedDmg * 0.35 * unused)), 0, 0, true, attacker, false, boost);
  }

  if (hasForge(attacker, 'asc_storm_sanctuary') && readyForgeIcd(attacker, 'asc_storm_sanctuary', 0.4, host.time)) {
    grantPartyWard(host, attacker, 4);
  }
}

export function damageEnemy(
  host: EngineHost,
  enemy: Enemy,
  amount: number,
  kbX: number,
  kbY: number,
  isCrit: boolean,
  attacker: Player,
  /** For damage that comes often, like an aura's: no flash, sparks, numbers or sound. */
  quiet = false,
  /** The skill cast that hit, for its element. Attacks and reactions have none. */
  boost?: Boost,
  /** Damage from a keyword, not a hit: armour doesn't ask, and no node is set off again. */
  pure?: 'burn' | 'crush' | 'detonation'
): void {
  // One blast can set off another, which may have killed it already.
  // A fusing bloater cannot be hit at all, whatever its remaining hp.
  if (enemy.bloaterFuseAt !== undefined) return;
  if (enemy.hp <= 0) return;
  if (boost && !quiet) onSkillHit(host, attacker, enemy, boost);
  if (enemy.hp <= 0) return;
  const element = boost?.element;
  const fit = element ? elementFit(host.room.biome, enemy, element, boost.gems.includes('pierce')) : 1;
  let raw = amount * passiveDamage(attacker, enemy) * fit * keywordDamage(host, attacker, enemy);
  if (attacker.inOverdrive && host.hasModifier('overheated_crypt')) {
    raw *= 1 + CRYPT_MASTERY.modifiers.overheated_crypt.overdriveDmgBonus;
  }
  if (enemy.kind === 'boss' && enemy.bossCycleState === 'broken') {
    raw *= BOSS_HUNT.bossCycle.brokenDmgMult;
  }
  if (!pure) raw = throughArmour(enemy, raw);
  raw = throughBarrier(host, enemy, raw, boost, attacker);
  const dmg = raw <= 0 ? 0 : Math.max(1, Math.round(raw));
  host.onDamage?.(Math.min(dmg, enemy.hp), pure ?? (boost ? (attacker.gear.skills[boost.slot] ?? 'other') : 'attacks'));
  enemy.hp -= dmg;
  if (enemy.kind === 'boss' && !enemy.isDecoy && enemy.bossCycleState === 'exposure' && dmg > 0) {
    addBossBreak(host, enemy, dmg * (enemy.mark === 'lightning' ? BOSS_HUNT.bossCycle.shockBreakBonus : 1));
  }
  if (enemy.dummy) enemy.hp = Math.max(1, enemy.hp);
  if (enemy.asleep || enemy.roaming) wakePack(host, enemy);
  if (!quiet) enemy.flashTimer = 0.08;
  const kbScale = enemy.kind === 'boss' ? 0.15 : enemy.kind === 'brute' ? 0.4 : 1;
  enemy.vx += kbX * kbScale;
  enemy.vy += kbY * kbScale;

  if (element) {
    applyElement(host, enemy, element, attacker, boost);
    afterHit(host, attacker, enemy, element, amount);
  }
  if (!quiet && !pure) onForgeHit(host, attacker, enemy);

  // A crowd dying at once has enough going on: no sparks or numbers for each.
  if (!quiet && (!enemy.minor || enemy.hp > 0)) {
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
      fit < 1 ? RESISTED_GREY : isCrit ? PALETTE.EMBER_BRIGHT : PALETTE.BONE,
      fit > 1 ? 'weak' : fit < 1 ? 'resisted' : undefined
    );
  }

  if (enemy.hp <= 0) {
    // A bloater does not die clean: it swells for its fuse, then bursts (see burstBloater).
    if (enemy.kind === 'bloater' && enemy.bloaterFuseAt === undefined && host.room.mission?.kind === 'survive') {
      enemy.bloaterFuseAt = host.time + LAST_STAND.newMonsters.bloater.fuseSec;
      enemy.bloaterKillerId = attacker.id;
      onEnemyKilled(host, enemy, isCrit, attacker);
      return;
    }
    const idx = host.enemies.indexOf(enemy);
    if (idx !== -1) host.enemies.splice(idx, 1);
    onEnemyKilled(host, enemy, isCrit, attacker);
  } else {
    if (!quiet) host.emitSfx('enemyHit', enemy);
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
    host.emitSfx('shadeBlink', enemy);
    host.spawnBurst(enemy.x, enemy.y, 16, PALETTE.VIOLET, 95);
    host.spawnFloatingText(enemy.x, enemy.y - 10, 'ILLUSION!', PALETTE.CYAN);
    return;
  }

  host.emitSfx(enemy.kind === 'bat' ? 'batDie' : enemy.kind === 'archer' ? 'archerDie' : enemy.kind === 'leech' ? 'leechDie' : 'enemyKill', enemy);
  if (!enemy.minor && !enemy.soldier) {
    host.hitStopTimer = enemy.kind === 'boss' ? 0.09 : wasCrit ? 0.035 : 0.02;
    host.addShake(enemy.kind === 'boss' ? 0.35 : 0.08, enemy.kind === 'boss' ? 4 : 1.5, enemy);
  }
  if (enemy.kind === 'boss') {
    host.emitShockwave(enemy.x, enemy.y, 130, 0.06, 0.5, PALETTE.EMBER_BRIGHT);
    host.solarBeams = [];
    for (let j = host.enemies.length - 1; j >= 0; j--) {
      if (host.enemies[j].isDecoy) {
        host.spawnBurst(host.enemies[j].x, host.enemies[j].y, 10, PALETTE.VIOLET, 70);
        host.enemies[j].hp = 0;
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
  // Last Stand Heat economy: kills feed Heat (and hold the drain off briefly); stop killing and it cools.
  if (host.room.mission?.kind === 'survive') {
    const heatSpec = LAST_STAND.heat;
    const killHeat =
      enemy.kind === 'boss' ? heatSpec.boss : enemy.champion ? heatSpec.champion : enemy.elite ? heatSpec.elite : enemy.soldier ? heatSpec.soldier : heatSpec.minor;
    // Cap the climb per window: one AoE frame must not dump a whole Burnout on the player.
    if (killer.heatWindowAt === undefined || host.time - killer.heatWindowAt > heatSpec.windowSec) {
      killer.heatWindowAt = host.time;
      killer.heatWindowGain = 0;
    }
    // Elites, champions and bosses always pay in full — they can push Heat past the window cap.
    const uncapped = enemy.elite || enemy.champion || enemy.kind === 'boss';
    const gain = uncapped ? killHeat : Math.min(killHeat, Math.max(0, heatSpec.windowCap - (killer.heatWindowGain ?? 0)));
    if (gain > 0) {
      addHeat(host, killer, gain);
      killer.heatWindowGain = (killer.heatWindowGain ?? 0) + gain;
      if (!keeps(killer, 'inversion')) killer.heatCoolDelay = 2;
    }
  }
  popFused(host, killer, enemy);
  onKeywordKill(host, killer, enemy);
  // In a hunt the boss is one drop of several; in the Descent bosses are all there is.
  if (enemy.kind === 'boss') {
    dropBossFinds(host, enemy.bossVariant ?? 'warden', host.room.mission?.kind === 'hunt' ? DROPS.items.huntBoss : DROPS.items.boss);
    // Straight to everyone, since the run may end this very moment.
    dropBossGems(host, DROPS.gems.boss);
    // The Warden's death wins the Last Stand run, saved in full at once (see GameEngine.winRun).
    // A curse still running pays out at that moment, once.
    if (enemy.isWarden && host.room.mission?.kind === 'survive' && !host.room.mission.wardenDead) {
      bumpGoal(killer, 'wardenKills');
      if (host.room.mission.curseEndsAt !== undefined) completeCurse(host);
      host.room.mission.wardenDead = true;
      host.winRun();
    }
  } else if (enemy.champion) {
    dropFinds(host, DROPS.items.champion);
    if (enemy.miniBoss) {
      if (host.room.mission?.kind === 'survive') bumpGoal(killer, 'miniBossKills');
      // A mini-boss kill hands every hero a free pick, on top of the champion drops above.
      for (const pl of host.players) if (!pl.extracted) owePick(pl, false);
    }
    if (enemy.overtimeChampion && host.room.mission) {
      host.room.mission.overtimeKills = (host.room.mission.overtimeKills ?? 0) + 1;
      dropGems(host, 1);
      host.spawnFloatingText(enemy.x, enemy.y - 18, 'OVERTIME BOUNTY!', PALETTE.GOLD);
    }
  }
  // A slain leech gives each hero back their own share — never lowering anyone's Heat, never into Burnout.
  if (enemy.kind === 'leech') {
    for (const [vid, drank] of Object.entries(enemy.leechDrankBy ?? {})) {
      const victim = host.players.find((pl) => pl.id === vid);
      if (!victim || drank <= 0 || victim.extracted) continue;
      const cap = host.room.mission?.kind === 'survive' ? 99 : Math.max(0, heatLimit(victim) - 1);
      const giveBack = Math.max(0, Math.min(drank, cap - victim.heat));
      if (giveBack <= 0) continue;
      victim.heat += giveBack;
      if (victim.burnoutTimer <= 0 && !victim.burntOut) victim.inOverdrive = reachesOverdrive(victim);
      host.spawnBurst(victim.x, victim.y, 14, PALETTE.EMBER_BRIGHT, 90);
    }
  }

  if (killer.stats.emberSiphon && killer.inLightPool) {
    // Last Stand Burnout is the player's to press out of — Ember Siphon no longer clears it there.
    if (host.room.mission?.kind !== 'survive') killer.burnoutTimer = 0;
    if (!enemy.minor || Math.random() < 0.2) killer.gold += 1;
  }
  if (killer.stats.vampiricThreshold > 0) {
    killer.vampiricCounter += 1;
    if (killer.vampiricCounter >= killer.stats.vampiricThreshold) {
      killer.vampiricCounter = 0;
      if (!killer.downed && killer.hp < killer.maxHp) {
        killer.hp = Math.min(killer.maxHp, killer.hp + 8);
        host.emitSfx('pickupHeart', killer);
        host.spawnFloatingText(killer.x, killer.y - 12, '+1 HP', PALETTE.SLIME);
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
    enemy.kind === 'boss' ? 32 : enemy.minor ? 3 : 12,
    enemy.kind === 'slime' || enemy.kind === 'mini_slime'
      ? PALETTE.SLIME
      : enemy.kind === 'shade'
        ? PALETTE.CYAN
        : PALETTE.EMBER,
    enemy.kind === 'boss' ? 140 : 95
  );

  if (enemy.kind === 'slime' && !enemy.minor && !enemy.soldier && (enemy.elite || host.room.floor >= 2)) {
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
  // Coins go to everyone and bigger parties kill more, so each kill drops less.
  const fewer = lootShare(host.room.mission?.kind);
  const share = (hordeTotal(1) / hordeTotal(host.players.length)) * fewer;
  const gold = DROPS.goldChance;
  const goldChance = enemy.minor ? gold.minor * share : enemy.soldier ? gold.soldier * share : enemy.elite ? gold.elite * share : gold.other;
  if (enemy.kind === 'boss' || Math.random() < goldChance) {
    const goldAmt = enemy.kind === 'boss' ? DROPS.bossGold : enemy.minor ? 1 : 1 + Math.floor(Math.random() * 2);
    host.spawnPickup('gold', enemy.x + 4, enemy.y - 3, goldAmt);
  }
  const heart = DROPS.heartChance;
  const { hearts } = MODES[host.room.mission?.kind ?? 'descent'];
  const heartChance = hearts * (enemy.minor ? heart.minor : enemy.soldier ? heart.soldier : enemy.elite ? heart.elite : heart.other);
  if (enemy.kind === 'boss' || (host.players.some((pl) => pl.hp < pl.maxHp) && Math.random() < heartChance)) {
    host.spawnPickup('heart', enemy.x - 4, enemy.y + 3, enemy.minor || enemy.soldier ? 1 : 2);
  }

  dropMaterials(host, enemy, share);

  const gemChance = enemy.champion ? DROPS.gems.championChance : enemy.elite ? DROPS.gems.eliteChance * share : 0;
  if (enemy.kind !== 'boss' && Math.random() < gemChance) host.spawnPickup('gem', enemy.x, enemy.y, 1);

  if (enemy.kind !== 'boss' && host.hasModifier('volatile_dead')) {
    const vd = CRYPT_MASTERY.modifiers.volatile_dead;
    const bx = enemy.x;
    const by = enemy.y;
    host.flareRings.push({ x: bx, y: by, maxRadius: vd.radius, life: vd.delaySec, maxLife: vd.delaySec, color: PALETTE.CRIMSON });
    host.later.push({
      at: host.time + vd.delaySec,
      playerId: killer.id,
      act: () => {
        host.emitSfx('barrelExplode', { x: bx, y: by });
        host.emitVfx('barrel_explosion', bx, by, 0, vd.radius / 80);
        host.spawnBurst(bx, by, 10, PALETTE.EMBER_BRIGHT, 90);
        for (const pl of host.players) {
          if (pl.downed || pl.extracted || pl.dashTimer > 0) continue;
          if (Math.hypot(pl.x - bx, pl.y - by) <= vd.radius + pl.radius) {
            damagePlayer(host, pl, vd.damage, bx, by, { category: 'hazard', name: 'Volatile Dead' });
          }
        }
      },
    });
  }
  // Saving is slow, so not for every one of a horde.
  if (!enemy.minor && !enemy.soldier) host.saveRecords(false);
  if (enemy.elite) burstLeader(host, enemy, killer);
  // After the leader blast, or it would kill the newborns.
  if (enemy.miniBoss === 'king_slime') burstKingSlime(host, enemy, killer);
  if (killer.kills % BELL_KILLS === 0 && !killer.downed && wears(killer, 'grave_bell')) {
    host.emitSfx('skillParry', killer);
    triggerDashNova(host, killer, ...BELL_BLAST);
  }
}

/**
 * A fused bloater bursts (sickly green, unlike the safe orange leader blast): minors and
 * soldiers die, leaders lose a share, mini-bosses/Warden a small share, heroes are hurt.
 * Other bloaters only start their own fuse — no recursion. Kills credit the bloater's killer.
 */
export function burstBloater(host: EngineHost, e: Enemy): void {
  const idx = host.enemies.indexOf(e);
  if (idx === -1) return;
  host.enemies.splice(idx, 1);
  const spec = LAST_STAND.newMonsters.bloater;
  host.spawnBurst(e.x, e.y, 22, '#a4e84d', 120);
  host.emitVfx('bloater_burst', e.x, e.y, 0, spec.blastRadius / 64);
  host.emitShockwave(e.x, e.y, spec.blastRadius, 0.05, 0.4, '#7ac74f');
  host.emitSfx('bloaterBurst', e);
  const killer = host.players.find((pl) => pl.id === e.bloaterKillerId) ?? host.players[0];
  for (const v of [...host.enemies]) {
    if (v.hp <= 0 || Math.hypot(v.x - e.x, v.y - e.y) > spec.blastRadius + v.radius) continue;
    if (v.kind === 'bloater') {
      if (v.bloaterFuseAt === undefined) {
        v.bloaterFuseAt = host.time + spec.fuseSec;
        v.bloaterKillerId = killer.id;
        v.hp = 0;
        // Counted once, credited to whoever set off the chain; shooting it now does nothing.
        onEnemyKilled(host, v, false, killer);
      }
      continue;
    }
    if (v.minor || v.soldier) {
      damageEnemy(host, v, 1e9, 0, 0, false, killer, true, undefined, 'detonation');
    } else {
      const share = v.isWarden || v.miniBoss ? spec.bossShare : spec.leaderShare;
      damageEnemy(host, v, Math.max(1, Math.round(v.maxHp * share)), 0, 0, false, killer, true, undefined, 'detonation');
    }
  }
  for (const pl of host.players) {
    if (pl.downed || pl.extracted) continue;
    if (Math.hypot(pl.x - e.x, pl.y - e.y) <= spec.blastRadius + pl.radius) {
      damagePlayer(host, pl, spec.heroDamage, e.x, e.y, { category: 'hazard', name: 'Bloater Burst', sourceEnemy: e });
    }
  }
}

/** The King Slime bursts into about ten slimes instead of dying clean. */
function burstKingSlime(host: EngineHost, enemy: Enemy, killer: Player): void {
  const places = Array.from({ length: 10 }, (_, i) => {
    const ang = (i / 10) * Math.PI * 2 + Math.random() * 0.6;
    const reach = 14 + Math.random() * 22;
    return { x: enemy.x + Math.cos(ang) * reach, y: enemy.y + Math.sin(ang) * reach };
  });
  const power = surviveScalingAt(killer.runTime).power;
  const risen = buildPack(host.room.tiles, places, {
    theme: host.room.biome,
    stage: 0,
    variety: 1,
    power,
    ascension: killer.ascensionLevel,
    kind: 'survive',
    players: host.players.length,
    pack: 0,
    leaders: 0,
    allowedKinds: ['slime', 'mini_slime'],
    modifiers: host.activeModifiers,
    rnd: Math.random,
  });
  for (const e of risen) {
    e.state = 'chase';
    e.asleep = false;
    e.roaming = false;
  }
  host.enemies.push(...risen);
  host.spawnBurst(enemy.x, enemy.y, 20, PALETTE.SLIME, 110);
  host.emitSfx('barrelExplode', enemy);
}

/** A fallen leader blows up and takes its own crowd along. Heroes are safe from it. */
const LEADER_BLAST = 62;

function burstLeader(host: EngineHost, leader: Enemy, killer: Player): void {
  const { x, y } = leader;
  host.emitSfx('barrelExplode', leader);
  host.emitVfx('barrel_explosion', x, y, 0, 0.9);
  host.addShake(0.2, 3, leader);
  host.emitShockwave(x, y, LEADER_BLAST * 1.2, 0.04, 0.34, PALETTE.EMBER_BRIGHT);
  for (const e of [...host.enemies]) {
    const dx = e.x - x;
    const dy = e.y - y;
    const dist = Math.hypot(dx, dy);
    if (e.state === 'spawning' || e.hp <= 0 || dist > LEADER_BLAST + e.radius) continue;
    const push = 190 / Math.max(1, dist);
    damageEnemy(host, e, 24 + host.room.floor * 10, dx * push, dy * push, false, killer);
  }
  destroyProps(host, (prop) => prop.destructible && Math.hypot(prop.x - x, prop.y - y) <= LEADER_BLAST, killer);
  damageSceneryNear(host, x, y, LEADER_BLAST);
}

/** A hit in a crowd buys a moment's peace and some room. */
const CROWD_SHOVE = 46;

export function shoveEnemies(host: EngineHost, x: number, y: number, reach: number, push: number): void {
  for (const e of host.enemies) {
    const dist = Math.hypot(e.x - x, e.y - y);
    if (dist > reach || e.kind === 'boss' || e.asleep) continue;
    const force = (e.kind === 'brute' ? 0.4 : 1) * push / Math.max(1, dist);
    e.vx += (e.x - x) * force;
    e.vy += (e.y - y) * force;
  }
}

export function damagePlayer(
  host: EngineHost,
  p: Player,
  amount: number,
  srcX: number,
  srcY: number,
  source: DamageSource = { category: 'melee', name: 'Enemy Attack' }
): void {
  if (p.downed || p.extracted || p.invulnTimer > 0) return;

  // Aegis Parry blocks and counters melee hits in addition to reflecting shots (ahead of Warden's Plate).
  if (p.aegisTimer > 0) {
    p.aegisReflectCount += 1;
    p.invulnTimer = Math.max(p.invulnTimer, 0.45);
    coolOff(p, 8, 'help');
    host.emitSfx('parryReflect', p);
    host.emitVfx('aegis_parry_counter', p.x, p.y, p.aimAngle, p.aegisEmpowered ? 1.25 : 1);
    host.spawnBurst(p.x, p.y, 12, PALETTE.EMBER_BRIGHT, 110);
    host.spawnFloatingText(p.x, p.y - 16, 'PARRIED!', PALETTE.CYAN);
    const raised = host.time - (p.aegisStartedAt ?? 0);
    if (p.aegisReflectCount === 1 && raised <= 0.16 && hasCapstone(p, 'oath')) {
      p.cooldowns = p.cooldowns.map((wait, slot) => (p.gear.skills[slot] === 'aegis_parry' ? wait : 0));
      host.spawnFloatingText(p.x, p.y - 24, 'PERFECT!', PALETTE.EMBER_BRIGHT);
    }
    if (hasNode(p, 'oath.2')) gainWard(p, 12, host);
    const reach = hasNode(p, 'oath.7') ? 70 : 52;
    const riposte = hasNode(p, 'oath.3');
    const counterDmg = p.stats.damage * (riposte ? 1.65 : 1.2) * (p.aegisBoost?.power ?? 1) * p.stats.cursedDamageMult;
    for (const e of [...host.enemies]) {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = Math.hypot(dx, dy);
      if (e.hp <= 0 || e.state === 'spawning' || d > reach + e.radius) continue;
      if (hasNode(p, 'oath.2') || hasNode(p, 'oath.7')) {
        e.mark = 'lightning';
        e.markLeft = ELEMENT_RULES.markSec;
        e.markBy = p.id;
      }
      if (riposte) afterHit(host, p, e, 'ice', counterDmg);
      if (e.kind === 'boss' && !e.isDecoy && e.bossCycleState === 'exposure') {
        addBossBreak(host, e, (e.bossBreakMax ?? 100) * BOSS_HUNT.bossCycle.parryBreakFill);
      }
      const force = 180 / Math.max(1, d);
      damageEnemy(host, e, counterDmg, dx * force, dy * force, true, p, false, p.aegisBoost);
    }
    if (hasNode(p, 'oath.7')) host.emitShockwave(p.x, p.y, 70, 0.04, 0.3, PALETTE.CYAN);
    return;
  }

  if (wears(p, 'warden_plate') && p.runTime >= p.wardAt) {
    p.wardAt = p.runTime + WARD_SEC;
    p.invulnTimer = 0.72;
    host.emitSfx('parryReflect', p);
    host.spawnBurst(p.x, p.y, 12, PALETTE.CYAN, 90);
    host.spawnFloatingText(p.x, p.y - 12, 'BLOCKED!', PALETTE.CYAN);
    if (hasNode(p, 'oath.7')) {
      host.emitShockwave(p.x, p.y, 70, 0.04, 0.3, PALETTE.CYAN);
      arcForgeLightning(host, p, p, Math.max(10, Math.round(p.stats.damage * 0.8)), 70, 3);
      shoveEnemies(host, p.x, p.y, 70, 180);
    }
    return;
  }

  if (p.ashSkin > 0 && p.ashSkinBoost) {
    p.ashSkin -= 1;
    p.invulnTimer = 0.72;
    host.emitSfx('barrelExplode', p);
    host.spawnFloatingText(p.x, p.y - 12, 'ASH SKIN', '#b8c0d8');
    slam({ host, p, empowered: false, boost: p.ashSkinBoost }, p, { vfx: 'ash_burst', radius: 46, damage: 16, push: 190, joins: false });
    return;
  }

  // The harder the tier (and later Last Stand waves), the harder everything hits. Armour first, then Ward.
  const curseActive = host.room.mission?.kind === 'survive' && host.room.mission.curseEndsAt !== undefined && p.runTime < host.room.mission.curseEndsAt;
  const surviveDmg =
    (host.room.mission?.kind === 'survive' ? surviveScalingAt(p.runTime, host.room.mission?.extinctionStartAt).dmgMult : 1) * (curseActive ? LAST_STAND.finds.shrine.damageMult : 1);
  const raw = amount * tierFor(p.ascensionLevel).damage * MODES[host.room.mission?.kind ?? 'descent'].damage * surviveDmg;
  const hadWard = p.ward > 0;
  const effArmour =
    p.armour +
    (hasBurningNear(host, p) ? 35 : 0) +
    (hadWard && hasForge(p, 'asc_armour_bastion') ? 45 : 0) +
    ((p.inOverdrive || p.burnoutTimer > 0) && hasNode(p, 'furnace.2') ? 40 : 0) +
    (hadWard && hasNode(p, 'oath.4') ? 45 : 0);
  const hit = Math.max(1, Math.round((raw * DEFENCE.armourHalf) / (DEFENCE.armourHalf + effArmour)));
  const warded = Math.min(p.ward, hit);
  p.ward -= warded;
  if (warded > 0) onForgeWardAbsorbed(host, p);
  onForgeBastionHit(host, p, hadWard);
  // No single Warden/mini-boss hit (40%) or new-monster hit (30%) in Last Stand exceeds its share of max health.
  const srcKind = source.sourceEnemy?.kind;
  const capShare =
    host.room.mission?.kind === 'survive' && source.sourceEnemy
      ? source.sourceEnemy.isWarden || source.sourceEnemy.miniBoss
        ? LAST_STAND.warden.hitCapShare
        : srcKind === 'bat' || srcKind === 'bloater' || srcKind === 'archer' || srcKind === 'leech'
          ? LAST_STAND.newMonsters.hitCapShare
          : undefined
      : undefined;
  const lost = Math.min(Math.round(hit - warded), capShare === undefined ? Infinity : Math.round(p.maxHp * capShare));
  const hpLost = Math.min(p.hp, lost);
  const armourSaved = Math.max(0, Math.round(raw) - hit);
  const willBeFatal = p.hp - hpLost <= 0 && !(host.players.length === 1 && p.selfRevives > 0);
  recordCombatHit(
    (host.combatReports[p.id] ??= createCombatReport()),
    {
      time: p.runTime,
      category: source.category,
      source: source.name,
      raw: Math.round(raw),
      hpLost,
      warded: Math.round(warded),
      armourSaved,
      duringBurnout: p.burnoutTimer > 0,
    },
    willBeFatal
  );
  host.onHurt?.(hpLost, warded, srcX, srcY);
  p.hp = Math.max(0, p.hp - lost);
  p.invulnTimer = DEFENCE.grace;
  if (host.room.area) shoveEnemies(host, p.x, p.y, CROWD_SHOVE, 190);
  p.flashTimer = 0.14;
  p.hurtVignetteTimer = 0.42;
  host.emitSfx('playerHurt', p);
  host.hitStopTimer = 0.045;
  host.addShake(0.22, 3.5, p);
  host.spawnBurst(p.x, p.y, 12, PALETTE.CRIMSON, 90);
  host.spawnFloatingText(p.x, p.y - 12, lost > 0 ? `-${lost}` : 'WARD', PALETTE.CRIMSON);

  const ang = Math.atan2(p.y - srcY, p.x - srcX);
  if (p.id === host.localPlayerId) host.addCameraKick(Math.cos(ang) * 4.5, Math.sin(ang) * 4.5);
  moveCircleWithCollisions(host.room, p, Math.cos(ang) * 10, Math.sin(ang) * 10, false);
  if (wears(p, 'cinder_mail')) triggerDashNova(host, p, ...MAIL_BLAST);

  if (p.hp <= 0) {
    const activePartySize = host.players.filter((ally) => !ally.extracted).length;
    if (activePartySize === 1 && p.selfRevives > 0) {
      p.selfRevives--;
      revivePlayer(host, p);
      p.invulnTimer = 2.2;
      shoveEnemies(host, p.x, p.y, 110, 320);
      host.emitShockwave(p.x, p.y, 120, 0.06, 0.5, PALETTE.CYAN);
      host.showBanner('SECOND WIND', 1.8);
      return;
    }
    const hasLivingAlly = host.players.some((ally) => ally.id !== p.id && !ally.downed && !ally.extracted);
    if (hasLivingAlly) {
      p.downed = true;
      p.ashSkin = 0;
      p.reviveProgress = 0;
      p.heat = 0;
      p.burnoutTimer = 0;
      p.burntOut = false;
      host.spawnFloatingText(p.x, p.y - 16, 'DOWNED!', PALETTE.CRIMSON);
    } else {
      host.checkPartyWipe();
    }
  }
}
