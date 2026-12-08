import { fuse, passiveDamage, popFused } from './passiveEffects';
import { DROPS, FORMS } from '../balance';
import { getItem, wears } from '../gear';
import { hordeTotal } from '../hordes';
import { lootShare } from '../missions';
import { PALETTE } from '../palette';
import { hasCapstone, skillBonus } from '../passives';
import { heatLimit } from '../skills';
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
import { landGems } from './gemEffects';
import { wakePack } from './packs';
import { destroyProp, destroyProps, kindleNearbyTorches } from './hazards';
import { buildJaggedArc, clamp } from './helpers';
import { dropBossGems, dropFinds, dropMaterials } from './loot';
import { applyElement } from './reactions';
import { DEFENCE, LAW_RULES, MODES, tierFor } from '../balance';
import { afterHit, keywordDamage, onKeywordKill, onSkillHit } from './keywords';
import { throughArmour, throughBarrier } from './traits';
import { keeps, payDebt } from '../laws';
import { ELEMENT_COLORS, elementFit, tinted } from '../elements';
import { detonateRollingKeg } from './skills';

export function revivePlayer(host: EngineHost, p: Player): void {
  p.downed = false;
  p.reviveProgress = 0;
  p.hp = Math.ceil(p.maxHp * 0.5);
  p.ward = 0;
  p.invulnTimer = 1.6;
  p.heat = 0;
  p.burnoutTimer = 0;
  host.emitSfx('pickupHeart', p);
  host.spawnBurst(p.x, p.y, 18, PALETTE.CYAN, 95);
  host.spawnFloatingText(p.x, p.y - 14, 'REVIVED!', PALETTE.CYAN);
}

export function triggerFlareNova(host: EngineHost, p: Player, boost: Boost): void {
  const heatRatio = clamp(p.heat / 100, 0.25, 1);
  const radius = (52 + heatRatio * 42) * p.stats.flareRadius * boost.size;
  const dmg = Math.round(p.stats.damage * (1.5 + heatRatio * 1.4) * boost.power * p.stats.cursedDamageMult);

  // It lets out Heat, but pays no debts.
  if (!keeps(p, 'thermal_debt')) p.heat = 0;
  p.inOverdrive = false;
  p.castDuration = 0.38;
  p.castTimer = 0.38;
  host.emitSfx('flareNova', p);
  host.hitStopTimer = 0.04;
  host.addShake(0.22, 3.2, p);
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
      }
      const ang = Math.atan2(enemy.y - p.y, enemy.x - p.x);
      fuse(host, p, enemy);
      damageEnemy(host, enemy, dmg, Math.cos(ang) * 190, Math.sin(ang) * 190, true, p, false, boost);
    }
  }
  landGems(host, p, boost, p, radius, hit);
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
  for (const enemy of [...host.enemies]) {
    if (enemy.state === 'spawning' || enemy.hp <= 0) continue;
    const dx = enemy.x - p.x;
    const dy = enemy.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist > radius + enemy.radius) continue;
    hitIds.add(enemy.id);
    const push = p.stats.knockback / Math.max(1, dist);
    damageEnemy(host, enemy, damage, dx * push, dy * push, false, p);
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
}

/** Sends a shot home, going off where it turns if it has a blast. */
function turnBack(host: EngineHost, proj: Projectile): void {
  blowUp(host, proj);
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
    const dx = owner.x - proj.x;
    const dy = owner.y - proj.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 14) return false;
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
    burnAround(host, proj, traits.aura, proj.damage, 12, owner);
  }
  return true;
}

/** Sends a spent slug on to the next enemy. Returns false if there is none. */
function ricochet(host: EngineHost, proj: Projectile): boolean {
  if (!proj.ricochetsLeft) return false;
  const next = findNearestEnemy(host, proj.x, proj.y, RICOCHET_REACH, proj.hitIds);
  if (!next) return false;
  proj.ricochetsLeft -= 1;
  const speed = Math.hypot(proj.vx, proj.vy);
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
}

/** Heats a hero up, into Burnout if it is too much. */
export function addHeat(host: EngineHost, p: Player, amount: number): void {
  if (p.burnoutTimer > 0) return;
  p.heat += amount;
  p.heatCoolDelay = keeps(p, 'inversion') ? LAW_RULES.inversion.delay : 0.3;
  if (p.heat >= heatLimit(p)) {
    if (keeps(p, 'imprisonment')) return erupt(host, p);
    // Burning out always costs the full wait, however low the limit.
    p.heat = 100;
    p.burnoutTimer = 2.0;
    p.burnoutFlashTimer = 0.35;
    p.inOverdrive = false;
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
    if (wears(p, 'coal_heart')) triggerDashNova(host, p, ...COAL_BLAST);
  }
}

export function firePlayerVolley(host: EngineHost, p: Player): void {
  const w = WEAPONS[p.weaponId];
  const special = getItem(p.gear.weapon);
  const traits = special?.shot;
  p.shotCount += 1;

  // Attacks pay debt instead of adding to it.
  const volley = keeps(p, 'thermal_debt') ? { paid: false } : undefined;
  if (!volley) addHeat(host, p, p.stats.heatPerShot * p.stats.heatGainMult);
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
  const swept = new Set<number>();
  const swingDamage = p.stats.damage * overdriveMult * lightDmgMult * p.stats.cursedDamageMult;
  if (special?.spin) spinGlaive(host, p, swept, swingDamage * SPIN_DAMAGE, special.spin + p.stats.extraProjectiles * 8);
  else if (p.weaponId === 'lance' && !traits) sweepLance(host, p, swept, swingDamage * SWEEP_DAMAGE);
  if (swept.size > 0) payDebt(p, volley);
  const aimDist = Math.hypot(p.input.mouseX - p.x, p.input.mouseY - p.y);
  for (let i = 0; i < total; i++) {
    const offsetIndex = i - (total - 1) / 2;
    const angle = p.aimAngle + offsetIndex * spreadStep;
    const isCrit = Math.random() < effectiveCrit;
    if (isCrit) anyCrit = true;

    const baseDmg = p.stats.damage * overdriveMult * lightDmgMult * p.stats.cursedDamageMult;
    const dmg = rollWhole(isCrit ? baseDmg * 2 : baseDmg);
    const speed = p.stats.projectileSpeed * (isHomingShot ? 0.9 : 1);
    const muzzleDist = 9;
    host.projectiles.push({
      id: allocId(),
      owner: 'player',
      ownerId: p.id,
      volley,
      blast: p.weaponId === 'wand' && !traits ? BOLT_BLAST : undefined,
      reach: traits ? traits.reach : p.weaponId === 'lance' ? 4 : undefined,
      traits,
      ricochetsLeft: traits?.ricochets,
      style: traits?.style ?? p.weaponId,
      x: p.x + Math.cos(angle) * muzzleDist,
      y: p.y + Math.sin(angle) * muzzleDist,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: traits ? traits.radius : isCrit ? 4 : p.weaponId === 'lance' ? 3.5 : 3,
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
      homing: traits?.homing || (isHomingShot && i === Math.floor(total / 2)),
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
          if (proj.boost?.gems.includes('frost')) enemy.slowTimer = Math.max(enemy.slowTimer, 2);
          // Shots that fly on through do most of their harm by touch.
          if (proj.traits?.weave || proj.traits?.drag || (proj.boost && proj.traits?.returns)) fuse(host, owner, enemy);
          damageEnemy(host, enemy, proj.damage, kbX, kbY, proj.isCrit, owner, false, proj.boost);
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
  maxTargets: number,
  attacker: Player,
  boost?: Boost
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
    damageEnemy(host, next, roundedDmg, 0, 0, false, attacker, false, boost);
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
  attacker: Player,
  /** For damage that comes often, like an aura's: no flash, sparks, numbers or sound. */
  quiet = false,
  /** The skill cast that hit, for its element. Attacks and reactions have none. */
  boost?: Boost,
  /** Damage from a keyword, not a hit: armour doesn't ask, and no node is set off again. */
  pure?: 'burn' | 'crush' | 'detonation'
): void {
  // One blast can set off another, which may have killed it already.
  if (enemy.hp <= 0) return;
  if (boost && !quiet) onSkillHit(host, attacker, enemy);
  if (enemy.hp <= 0) return;
  const element = boost?.element;
  const fit = element ? elementFit(host.room.biome, enemy, element, boost.gems.includes('pierce')) : 1;
  let raw = amount * passiveDamage(attacker, enemy) * fit * keywordDamage(host, attacker, enemy);
  if (!pure) raw = throughArmour(enemy, raw);
  raw = throughBarrier(host, enemy, raw, boost);
  const dmg = raw <= 0 ? 0 : Math.max(1, Math.round(raw));
  host.onDamage?.(Math.min(dmg, enemy.hp), pure ?? (boost ? (attacker.gear.skills[boost.slot] ?? 'other') : 'attacks'));
  enemy.hp -= dmg;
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

  host.emitSfx('enemyKill', enemy);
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
  popFused(host, killer, enemy);
  onKeywordKill(host, killer, enemy);
  // In a hunt the boss is one drop of several; in the Descent bosses are all there is.
  if (enemy.kind === 'boss') {
    dropFinds(host, host.room.mission?.kind === 'hunt' ? DROPS.items.huntBoss : DROPS.items.boss);
    // Straight to everyone, since the run may end this very moment.
    dropBossGems(host, DROPS.gems.boss);
  } else if (enemy.champion) dropFinds(host, DROPS.items.champion);

  if (killer.stats.emberSiphon && killer.inLightPool) {
    killer.burnoutTimer = 0;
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
  if (enemy.kind === 'boss') {
    host.spawnPickup('shard', enemy.x, enemy.y + 5, host.room.mission?.kind === 'hunt' ? DROPS.shards.huntBoss : DROPS.shards.boss);
  } else if (enemy.champion) {
    host.spawnPickup('shard', enemy.x, enemy.y + 5, DROPS.shards.champion);
  } else if (enemy.elite && Math.random() < DROPS.shards.eliteChance) {
    host.spawnPickup('shard', enemy.x, enemy.y + 5, DROPS.shards.elite);
  }

  dropMaterials(host, enemy, share);

  const gemChance = enemy.champion ? DROPS.gems.championChance : enemy.elite ? DROPS.gems.eliteChance * share : 0;
  if (enemy.kind !== 'boss' && Math.random() < gemChance) host.spawnPickup('gem', enemy.x, enemy.y, 1);

  // Saving is slow, so not for every one of a horde.
  if (!enemy.minor && !enemy.soldier) host.saveRecords(false);
  if (enemy.elite) burstLeader(host, enemy, killer);
  if (killer.kills % BELL_KILLS === 0 && !killer.downed && wears(killer, 'grave_bell')) {
    host.emitSfx('skillParry', killer);
    triggerDashNova(host, killer, ...BELL_BLAST);
  }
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
  srcY: number
): void {
  if (p.downed || p.invulnTimer > 0) return;
  if (wears(p, 'warden_plate') && p.runTime >= p.wardAt) {
    p.wardAt = p.runTime + WARD_SEC;
    p.invulnTimer = 0.72;
    host.emitSfx('parryReflect', p);
    host.spawnBurst(p.x, p.y, 12, PALETTE.CYAN, 90);
    host.spawnFloatingText(p.x, p.y - 12, 'BLOCKED!', PALETTE.CYAN);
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

  // The harder the tier, the harder everything hits. Armour first, then Ward.
  const raw = amount * tierFor(p.ascensionLevel).damage * MODES[host.room.mission?.kind ?? 'descent'].damage;
  const hit = Math.max(1, Math.round((raw * DEFENCE.armourHalf) / (DEFENCE.armourHalf + p.armour)));
  const warded = Math.min(p.ward, hit);
  p.ward -= warded;
  const lost = Math.round(hit - warded);
  host.onHurt?.(Math.min(p.hp, lost), warded, srcX, srcY);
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
    if (host.players.length === 1 && p.selfRevives > 0) {
      p.selfRevives--;
      revivePlayer(host, p);
      p.invulnTimer = 2.2;
      shoveEnemies(host, p.x, p.y, 110, 320);
      host.emitShockwave(p.x, p.y, 120, 0.06, 0.5, PALETTE.CYAN);
      host.showBanner('SECOND WIND', 1.8);
      return;
    }
    const hasLivingAlly = host.players.some((ally) => ally.id !== p.id && !ally.downed);
    if (hasLivingAlly) {
      p.downed = true;
      p.ashSkin = 0;
      p.reviveProgress = 0;
      p.heat = 0;
      p.burnoutTimer = 0;
      host.spawnFloatingText(p.x, p.y - 16, 'DOWNED!', PALETTE.CRIMSON);
    } else {
      host.checkPartyWipe();
    }
  }
}
