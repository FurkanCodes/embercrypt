import { ELEMENT_RULES, ENEMY_HITS, LAW_RULES, RELIC_DRAFT } from '../balance';
import { hasForge } from '../forge';
import { fadeWard, gainWard, pulled } from './keywords';
import { hasBurningNear, onForgeDashStart, onForgeOverdriveEnter, updateForgePlayerTick } from './forgeEffects';
import { coolOff, keeps, reachesOverdrive } from '../laws';
import { hasCapstone, hasNode } from '../passives';
import { damageEnemy } from './combat';
import { boostFor, getSkill, heatLimit } from '../skills';
import { getSettings } from '../settings';
import { BIOMES, PALETTE } from '../palette';
import { CANVAS_H, CANVAS_W, TILE_SIZE, WORLD_H, WORLD_W } from '../rooms';

export function syncAimCoords(host: {
  room: import('../types').RoomState;
  camX: number;
  camY: number;
  input: import('../types').InputState;
  screenToWorld?: (sx: number, sy: number) => { x: number; y: number };
  practiceAim?: { x: number; y: number } | null;
}): void {
  if (host.practiceAim) {
    host.input.mouseX = host.practiceAim.x;
    host.input.mouseY = host.practiceAim.y;
    return;
  }
  const msx = host.input.mouseScreenX ?? CANVAS_W / 2;
  const msy = host.input.mouseScreenY ?? CANVAS_H / 2;
  if (host.screenToWorld) {
    const w = host.screenToWorld(msx, msy);
    host.input.mouseX = clamp(w.x, 0, host.room.worldW);
    host.input.mouseY = clamp(w.y, 0, host.room.worldH);
  } else {
    host.input.mouseX = clamp(msx + host.camX, 0, host.room.worldW);
    host.input.mouseY = clamp(msy + host.camY, 0, host.room.worldH);
  }
}
import { isHubStation } from '../hub';
import { Enemy, Player, Prop } from '../types';
import { damageSceneryNear } from './breakables';
import { moveCircleWithCollisions } from './collision';
import { damagePlayer, firePlayerVolley, triggerDashNova, triggerFlareNova } from './combat';
import type { EngineHost } from './EngineContext';
import { getGroundSpeedMult, isSafeGroundTile } from './groundDamage';
import { destroyProps, kindleNearbyTorches } from './hazards';
import { clamp } from './helpers';
import { syncLocalModalToScreenMode } from './progression';
import { castReflexes, updateCasting } from './casting';

function tickLife<T extends { life: number }>(list: T[], dt: number): void {
  for (let i = list.length - 1; i >= 0; i--) {
    list[i].life -= dt;
    if (list[i].life <= 0) {
      list.splice(i, 1);
    }
  }
}

export function spawnAmbientMote(host: EngineHost, randomY = false): void {
  const b = BIOMES[host.room?.biome ?? 'crypt'];
  const isCatacombs = host.room?.biome === 'catacombs';
  // A big area only has dust around the camera.
  const inView = Boolean(host.room?.area);
  host.ambientParticles.push({
    x: inView ? host.camX + Math.random() * CANVAS_W : 24 + Math.random() * (WORLD_W - 48),
    y: inView
      ? host.camY + Math.random() * CANVAS_H * 1.3
      : randomY
        ? 24 + Math.random() * (WORLD_H - 48)
        : WORLD_H - 22,
    vx: (Math.random() - 0.5) * 10,
    vy: isCatacombs ? -4 - Math.random() * 7 : -7 - Math.random() * 11,
    size: 1.5,
    color: b.ambientColor,
    life: 2.5 + Math.random() * 3.5,
    maxLife: 6,
  });
}

export function updateShockwaves(host: EngineHost, dt: number): void {
  for (let i = host.shockwaves.length - 1; i >= 0; i--) {
    host.shockwaves[i].age += dt;
    if (host.shockwaves[i].age >= host.shockwaves[i].maxAge) {
      host.shockwaves.splice(i, 1);
    }
  }
}

/** Hard ceiling on live particles; the oldest are dropped first. */
const MAX_PARTICLES = 350;

export function updateParticles(host: EngineHost, dt: number): void {
  if (host.particles.length > MAX_PARTICLES) {
    host.particles.splice(0, host.particles.length - MAX_PARTICLES);
  }
  for (let i = host.particles.length - 1; i >= 0; i--) {
    const pt = host.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      host.particles.splice(i, 1);
      continue;
    }
    if (pt.gravity) pt.vy += pt.gravity * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= Math.pow(0.08, dt);
    if (!pt.gravity) pt.vy *= Math.pow(0.08, dt);
  }
}

export function updateAmbientMotes(host: EngineHost, dt: number): void {
  if (host.ambientParticles.length < 32 && Math.random() < dt * 6) {
    spawnAmbientMote(host, false);
  }
  for (let i = host.ambientParticles.length - 1; i >= 0; i--) {
    const m = host.ambientParticles[i];
    m.life -= dt;
    m.x += (m.vx + Math.sin(host.time * 2 + i) * 4) * dt;
    m.y += m.vy * dt;
    if (m.life <= 0 || m.y < 18) {
      host.ambientParticles.splice(i, 1);
    }
  }
}

export function stepDynamicAudioAndTiming(host: EngineHost, baseDt: number): number {
  const localPlayer = host.player;
  const isCombatActive =
    host.mode === 'playing' && !host.room.cleared && host.enemies.some((e) => !e.isDecoy && !e.asleep);
  const isMuffled =
    host.mode === 'paused' ||
    Boolean(localPlayer?.burnoutTimer > 0 || localPlayer?.burntOut) ||
    (host.mode === 'playing' && Boolean(localPlayer && localPlayer.hp <= localPlayer.maxHp * 0.15));
  host.sound.setCombatIntensity(isCombatActive);
  host.sound.setFilterMood(isMuffled);

  let dt = baseDt;
  if (host.slowMoTimer > 0 && host.mode === 'playing') {
    host.slowMoTimer = Math.max(0, host.slowMoTimer - baseDt);
    if (host.slowMoTimer > 0) {
      dt = baseDt * host.slowMoScale;
    }
  }
  // A lone hero's game slows for a relic in most modes — but in Last Stand it stops dead:
  // three big centred cards, pick, then the horde resumes.
  if (host.role === 'solo' && host.mode === 'playing' && localPlayer && localPlayer.draftChoices.length > 0) {
    dt = host.room.mission?.kind === 'survive' ? 0 : Math.min(dt, baseDt * RELIC_DRAFT.soloSlow);
  }
  // The one-time Release lesson slows solo time while it waits to be pressed.
  if (host.role === 'solo' && host.mode === 'playing' && host.releaseLessonActive) {
    dt *= 0.25;
  }
  host.time += dt;

  const kickDecay = Math.exp(-18 * baseDt);
  host.camKickX *= kickDecay;
  host.camKickY *= kickDecay;
  if (Math.abs(host.camKickX) < 0.05) host.camKickX = 0;
  if (Math.abs(host.camKickY) < 0.05) host.camKickY = 0;
  return dt;
}

export function updateVfx(host: EngineHost, dt: number, full: boolean): void {
  updateParticles(host, dt);
  tickLife(host.muzzleFlashes, dt);
  tickLife(host.flareRings, dt);
  updateShockwaves(host, dt);
  if (!full) return;

  updateAmbientMotes(host, dt);
  tickLife(host.lightningArcs, dt);
  for (let i = host.floatingTexts.length - 1; i >= 0; i--) {
    const ft = host.floatingTexts[i];
    ft.life -= dt;
    if (ft.life <= 0) {
      host.floatingTexts.splice(i, 1);
      continue;
    }
    ft.y += ft.vy * dt;
    ft.vy *= Math.pow(0.25, dt);
  }
}

export function updateHitStopVfx(host: EngineHost, dt: number): void {
  updateParticles(host, dt * 0.35);
  tickLife(host.muzzleFlashes, dt);
  tickLife(host.flareRings, dt);
  updateShockwaves(host, dt * 0.5);
}

function pushAmbientSpark(host: EngineHost, x: number, y: number, vxSpread: number, vyBase: number): void {
  host.particles.push({
    x,
    y,
    vx: (Math.random() - 0.5) * vxSpread,
    vy: vyBase - Math.random() * 20,
    size: 1.5,
    color: Math.random() < 0.5 ? PALETTE.EMBER : PALETTE.EMBER_BRIGHT,
    life: 0.65,
    maxLife: 0.65,
    kind: 'spark',
  });
}

export function updateTitleAmbient(host: EngineHost, dt: number): void {
  host.player.animTime += dt;
  if (Math.random() < dt * 14) {
    pushAmbientSpark(host, WORLD_W / 2 + (Math.random() - 0.5) * 8, WORLD_H / 2 - 6, 16, -18);
  }
  if (Math.random() < dt * 10) {
    const torches = host.props.filter((p) => p.kind === 'torch' && p.lit);
    if (torches.length > 0) {
      const t = torches[Math.floor(Math.random() * torches.length)];
      pushAmbientSpark(host, t.x + (Math.random() - 0.5) * 4, t.y - 3, 14, -16);
    }
  }
  updateParticles(host, dt);
  updateAmbientMotes(host, dt);
}

export function updatePlayer(host: EngineHost, p: Player, dt: number): void {
  p.animTime += dt;
  if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  if (p.flashTimer > 0) p.flashTimer = Math.max(0, p.flashTimer - dt);
  if (p.fireTimer > 0) p.fireTimer = Math.max(0, p.fireTimer - dt);
  if (p.recoilTimer > 0) p.recoilTimer = Math.max(0, p.recoilTimer - dt);
  if (p.attackAnimTimer > 0) p.attackAnimTimer = Math.max(0, p.attackAnimTimer - dt);
  if (p.castTimer > 0) p.castTimer = Math.max(0, p.castTimer - dt);
  if (p.hurtVignetteTimer > 0) p.hurtVignetteTimer = Math.max(0, p.hurtVignetteTimer - dt);
  if (p.burnoutFlashTimer > 0) p.burnoutFlashTimer = Math.max(0, p.burnoutFlashTimer - dt);
  if (p.hazardCooldown > 0) p.hazardCooldown = Math.max(0, p.hazardCooldown - dt);
  if (p.dashEndSquash > 0) p.dashEndSquash = Math.max(0, p.dashEndSquash - dt);
  if (p.dashBufferTimer > 0) p.dashBufferTimer = Math.max(0, p.dashBufferTimer - dt);
  if (p.overdriveWarnTimer > 0) p.overdriveWarnTimer = Math.max(0, p.overdriveWarnTimer - dt);

  // Time stopped (solo Last Stand draft): the world is frozen — no casts, Releases, dashes or auto-attacks.
  if (dt <= 0) {
    p.input.casts = 0;
    p.input.dashPressed = false;
    p.input.interactPressed = false;
    return;
  }

  if (p.capeHistory.length > 0) {
    p.capeHistory[0] = { x: p.x, y: p.y + 1 };
    for (let c = 1; c < p.capeHistory.length; c++) {
      const prev = p.capeHistory[c - 1];
      const cur = p.capeHistory[c];
      const follow = Math.min(1, dt * 22);
      cur.x += (prev.x - cur.x) * follow;
      cur.y += (prev.y - cur.y) * follow;
    }
  }

  if (p.downed || p.extracted) {
    p.vx = 0;
    p.vy = 0;
    p.moving = false;
    p.input.dashPressed = false;
    p.input.casts = 0;
    p.input.interactPressed = false;
    p.dashBufferTimer = 0;
    p.wasInOverdrive = false;
    p.burntOut = false;
    return;
  }

  const lightPoolR = 52 * p.stats.lightRadiusMult;
  p.inLightPool =
    host.props.some(
      (pr) => pr.kind === 'torch' && pr.lit && Math.hypot(pr.x - p.x, pr.y - p.y) <= lightPoolR
    ) ||
    host.pyrePillars.some(
      (pil) => pil.erupted && Math.hypot(pil.x - p.x, pil.y - p.y) <= pil.radius + 32
    );

  let nearProp: Prop | null = null;
  for (const prop of host.props) {
    const canUse =
      prop.kind === 'merchant' ||
      isHubStation(prop.kind) ||
      (prop.kind === 'shrine' && host.room.mission?.kind !== 'survive' && !p.shrineUsed && !prop.used);
    const reach = isHubStation(prop.kind) ? 38 : 34;
    if (canUse && Math.hypot(prop.x - p.x, prop.y - p.y) < reach) {
      nearProp = prop;
      break;
    }
  }
  if (p.id === host.localPlayerId) {
    host.nearbyInteractable = nearProp;
  }

  // Viral slice: walking into a shrine is enough to tempt fate.
  const wantsInteract = p.input.interactPressed || (p.viralAuto && nearProp?.kind === 'shrine');
  if (wantsInteract) {
    p.input.interactPressed = false;
    if (nearProp) {
      if (nearProp.kind === 'merchant') {
        p.localModal = p.localModal === 'merchant' ? 'none' : 'merchant';
        if (p.id === host.localPlayerId) syncLocalModalToScreenMode(host);
        host.pushSnapshotNow();
        return;
      }
      if (nearProp.kind === 'shrine' && !p.shrineUsed) {
        p.localModal = p.localModal === 'shrine' ? 'none' : 'shrine';
        if (p.id === host.localPlayerId) syncLocalModalToScreenMode(host);
        host.pushSnapshotNow();
        return;
      }
    }
  }

  // Viral slice: the hero aims at the nearest monster by themselves.
  let viralTarget: Enemy | null = null;
  if (p.viralAuto) {
    let best = 420 * 420;
    for (const e of host.enemies) {
      if (e.hp <= 0 || e.bloaterFuseAt !== undefined || e.asleep || e.isDecoy || e.state === 'spawning') continue;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        viralTarget = e;
      }
    }
    if (viralTarget) {
      p.input.mouseX = viralTarget.x;
      p.input.mouseY = viralTarget.y;
    }
  }
  p.aimAngle = Math.atan2(p.input.mouseY - p.y, p.input.mouseX - p.x);
  if (p.ashSkinUntil <= host.time) p.ashSkin = 0;
  // Burnt out in Last Stand: pressing Release cools down instead — no blast, no bonus, skills return after 1.5s.
  if (host.room.mission?.kind === 'survive' && p.burntOut && (p.input.casts & 1) !== 0) {
    p.burntOut = false;
    p.heat = 0;
    p.burnoutTimer = 1.5;
    p.inOverdrive = false;
    p.input.casts = 0;
    host.emitSfx('torchSnuff', p);
    host.spawnFloatingText(p.x, p.y - 16, 'COOLED DOWN', PALETTE.CYAN);
  }
  // Last Stand Release: Space/right-click (cast bit 0) vents all Heat. Bit 0 is always consumed here —
  // it must never cast whatever skill sits in slot 0, at any Heat. Release takes no slot of its own:
  // a vent skill if one is somehow equipped, else a neutral boost (slot 0 must not strengthen it).
  if (host.room.mission?.kind === 'survive' && p.viralAuto && (p.input.casts & 1) !== 0) {
    p.input.casts &= ~1;
    if (p.burnoutTimer <= 0 && p.heat > 0) {
      const ventSlot = p.gear.skills.findIndex((id) => getSkill(id)?.kind === 'vent');
      if (ventSlot >= 0) p.input.casts |= 1 << ventSlot;
      else if (host.time >= (p.releaseReadyAt ?? 0)) {
        triggerFlareNova(host, p, { slot: 0, power: 1, size: 1, gems: [], fed: { sec: 0 } });
        p.releaseReadyAt = host.time + 1.2;
      }
    }
    // Lesson dismissal on a real Release is handled in triggerFlareNova (hit = learned, miss = retry later).
  }
  // Teach Release once: at 60+ Heat with a real crowd inside the blast you'd make right now.
  // Evaluated before casting — this frame's auto-casts would otherwise kill the very crowd being counted.
  // Ends on Release (combat.ts marks it learned only if the blast hits), on Burnout, or after 4 real seconds.
  if (host.room.mission?.kind === 'survive' && p.id === host.localPlayerId) {
    const nowMs = performance.now();
    if (host.releaseLessonActive && (p.burnoutTimer > 0 || p.burntOut || nowMs - host.releaseLessonShownAt > 4000)) {
      host.releaseLessonActive = false;
      host.releaseLessonReadyAt = nowMs + 1500;
    }
    if (
      !host.releaseLessonActive &&
      !p.burntOut &&
      p.burnoutTimer <= 0 &&
      p.heat >= 60 &&
      !getSettings().releaseLessonSeen &&
      host.releaseLessonCount < 3 &&
      nowMs >= host.releaseLessonReadyAt
    ) {
      const ventSlot = p.gear.skills.findIndex((id) => getSkill(id)?.kind === 'vent');
      const hr = Math.min(1, p.heat / 100);
      const blastR = (42 + hr * hr * hr * 218) * p.stats.flareRadius * boostFor(p, ventSlot >= 0 ? ventSlot : 0).size;
      const inBlast = host.enemies.filter(
        (e) => e.hp > 0 && e.state !== 'spawning' && Math.hypot(e.x - p.x, e.y - p.y) <= blastR + e.radius
      ).length;
      if (inBlast >= 5) {
        host.releaseLessonActive = true;
        host.releaseLessonShownAt = nowMs;
        host.releaseLessonCount += 1;
      }
    }
  }
  updateCasting(host, p, dt);
  if (!hasBurningNear(host, p)) fadeWard(p, dt);
  updateForgePlayerTick(host, p, dt);

  if (p.localModal !== 'none') {
    p.vx = 0;
    p.vy = 0;
    p.moving = false;
    return;
  }

  if (p.burntOut) {
    // Latched Burnout (Last Stand): Heat stays pinned at 100 until Release cools it down.
    p.heat = 100;
    p.inOverdrive = false;
  } else if (p.burnoutTimer > 0) {
    p.burnoutTimer = Math.max(0, p.burnoutTimer - dt);
    p.heat = Math.max(0, p.heat - 55 * dt);
    p.inOverdrive = false;
  } else {
    if (p.heatCoolDelay > 0) {
      p.heatCoolDelay = Math.max(0, p.heatCoolDelay - dt);
    } else if (p.heat > 0) {
      const before = p.charge;
      coolOff(p, p.stats.heatCoolRate * dt, 'time');
      if (before < LAW_RULES.inversion.empoweredAt && p.charge >= LAW_RULES.inversion.empoweredAt) {
        host.emitSfx('overdriveEnter', p);
        host.spawnFloatingText(p.x, p.y - 16, 'CHARGED!', PALETTE.CYAN);
      }
    }
    p.inOverdrive = reachesOverdrive(p);
  }

  if (!p.wasInOverdrive && p.inOverdrive) {
    host.emitSfx('overdriveEnter', p);
    host.spawnBurst(p.x, p.y, 8, PALETTE.EMBER_BRIGHT, 55);
    onForgeOverdriveEnter(host, p);
    if (hasNode(p, 'furnace.2')) gainWard(p, 18, host);
  }
  p.wasInOverdrive = p.inOverdrive;
  // Heat that stays put warns only as it rises.
  const holds = keeps(p, 'thermal_debt') || keeps(p, 'imprisonment');
  const warnLimit = host.room.mission?.kind === 'survive' ? 100 : heatLimit(p);
  if (p.heat >= warnLimit - 10 && (!holds || p.heatCoolDelay > 0) && p.burnoutTimer <= 0 && !p.burntOut && p.overdriveWarnTimer <= 0) {
    p.overdriveWarnTimer = 0.28;
    host.emitSfx('overdriveWarn', p);
  }

  if (p.dashCharges < p.maxDashCharges) {
    p.dashCooldownTimer += dt;
    if (p.dashCooldownTimer >= p.stats.dashCooldown) {
      p.dashCooldownTimer = 0;
      p.dashCharges += 1;
    }
  }

  if (Math.cos(p.aimAngle) < -0.1) p.facing = -1;
  else if (Math.cos(p.aimAngle) > 0.1) p.facing = 1;

  let ix = (p.input.right ? 1 : 0) - (p.input.left ? 1 : 0);
  let iy = (p.input.down ? 1 : 0) - (p.input.up ? 1 : 0);
  const len = Math.hypot(ix, iy);
  if (len > 0) {
    ix /= len;
    iy /= len;
  }

  if (p.input.dashPressed) {
    p.input.dashPressed = false;
    p.dashBufferTimer = 0.13;
  }
  if (p.dashBufferTimer > 0 && p.dashCharges > 0 && p.dashTimer <= 0) {
    p.dashBufferTimer = 0;
    p.dashCharges -= 1;
    p.dashTimer = 0.15;
    p.dashStruck = new Set();
    p.fireTimer = Math.min(p.fireTimer, 0.04);
    p.invulnTimer = Math.max(p.invulnTimer, 0.19);
    coolOff(p, 10, 'dash');
    if (len > 0) {
      p.dashDirX = ix;
      p.dashDirY = iy;
    } else {
      p.dashDirX = Math.cos(p.aimAngle);
      p.dashDirY = Math.sin(p.aimAngle);
    }
    host.emitSfx('dash', p);
    const dashAng = Math.atan2(p.dashDirY, p.dashDirX);
    if (p.weaponId === 'wand') {
      host.emitVfx('wand_flame_dash', p.x, p.y, dashAng, 1);
    } else if (p.weaponId === 'scattergun') {
      host.emitVfx('marauder_blast_dash', p.x, p.y, dashAng + Math.PI, 1);
    } else {
      host.emitVfx('lance_solar_dash', p.x, p.y, dashAng, 1);
    }
    host.spawnBurst(p.x, p.y, 10, PALETTE.CYAN, 65);
    kindleNearbyTorches(host, p.x, p.y, p.stats.ashVeil ? 54 : 26);
    if (p.stats.dashNova) {
      triggerDashNova(host, p);
    }
    if (hasNode(p, 'scrapper.5')) {
      p.fireTimer = 0;
      p.scrapperLoaded = true;
    }
    if (hasNode(p, 'lancer.2')) gainWard(p, 12, host);
    if (hasNode(p, 'lancer.4')) p.lancerCrit = true;
    if (hasNode(p, 'lancer.5')) coolOff(p, 6, 'help');
    onForgeDashStart(host, p);
    castReflexes(host, p);
  }

  const raging = p.burnoutTimer > 0 && hasCapstone(p, 'furnace');
  const duskSpeedBoost =
    (!p.inLightPool ? 1 + p.stats.duskSpeedBonus : 1) *
    (raging ? 1.2 : 1) *
    (p.forgeSpeedTimer && p.forgeSpeedTimer > 0 ? 1.2 : 1);
  if (p.dashTimer > 0) {
    const prevDash = p.dashTimer;
    p.dashTimer -= dt;
    const dashSpeed = 315;
    p.vx = p.dashDirX * dashSpeed;
    p.vy = p.dashDirY * dashSpeed;
    p.moving = true;
    p.afterimages.push({ x: p.x, y: p.y, alpha: 0.75, facing: p.facing });
    kindleNearbyTorches(host, p.x, p.y, p.stats.ashVeil ? 52 : 24);
    if (prevDash > 0 && p.dashTimer <= 0) {
      p.dashEndSquash = 0.12;
      for (let d = 0; d < 4; d++) {
        host.particles.push({
          x: p.x + (Math.random() - 0.5) * 6,
          y: p.y + 6,
          vx: (Math.random() - 0.5) * 32,
          vy: -8 - Math.random() * 10,
          size: 1.8,
          color: '#7a7099',
          life: 0.22,
          maxLife: 0.22,
          kind: 'dust',
        });
      }
    }
  } else {
    if (len > 0 && (p.prevMoveDirX !== 0 || p.prevMoveDirY !== 0)) {
      if (ix * p.prevMoveDirX + iy * p.prevMoveDirY < -0.35) {
        for (let s = 0; s < 3; s++) {
          host.particles.push({
            x: p.x + (Math.random() - 0.5) * 5,
            y: p.y + 6,
            vx: p.prevMoveDirX * 26 + (Math.random() - 0.5) * 14,
            vy: -5 - Math.random() * 6,
            size: 1.6,
            color: '#6b6088',
            life: 0.2,
            maxLife: 0.2,
            kind: 'dust',
          });
        }
      }
    }
    p.prevMoveDirX = ix;
    p.prevMoveDirY = iy;
    const groundMult = getGroundSpeedMult(host.room, p.x, p.y);
    p.vx = ix * p.stats.moveSpeed * duskSpeedBoost * groundMult;
    p.vy = iy * p.stats.moveSpeed * duskSpeedBoost * groundMult;
    p.moving = len > 0;
  }

  if (p.moving) {
    p.stepDustTimer -= dt;
    if (p.stepDustTimer <= 0) {
      p.stepDustTimer = p.dashTimer > 0 ? 0.04 : 0.16;
      host.particles.push({
        x: p.x + (Math.random() - 0.5) * 4,
        y: p.y + 5,
        vx: -p.vx * 0.12 + (Math.random() - 0.5) * 12,
        vy: -6 - Math.random() * 8,
        size: p.dashTimer > 0 ? 2 : 1.5,
        color: p.dashTimer > 0 ? PALETTE.CYAN : '#5c5378',
        life: 0.25,
        maxLife: 0.25,
        kind: 'dust',
      });
    }
  }

  for (let i = p.afterimages.length - 1; i >= 0; i--) {
    p.afterimages[i].alpha -= dt * 5.2;
    if (p.afterimages[i].alpha <= 0) {
      p.afterimages.splice(i, 1);
    }
  }

  const canVaultChasm = p.dashTimer > 0;
  moveCircleWithCollisions(host.room, p, p.vx * dt, p.vy * dt, !host.room.gateLocked, canVaultChasm);

  const curCol = clamp(Math.floor(p.x / TILE_SIZE), 0, host.room.cols - 1);
  const curRow = clamp(Math.floor(p.y / TILE_SIZE), 0, host.room.rows - 1);
  const standingTile = host.room.tiles[curRow]?.[curCol] ?? 'floor';
  if (!canVaultChasm) {
    if (standingTile === 'chasm') {
      p.x = p.lastSafeX;
      p.y = p.lastSafeY;
      host.spawnBurst(p.x, p.y, 10, PALETTE.VIOLET, 70);
      damagePlayer(host, p, ENEMY_HITS.ground, p.x, p.y, { category: 'hazard', name: 'Chasm Fall' });
    } else if (standingTile !== 'wall' && standingTile !== 'pillar' && standingTile !== 'block' && isSafeGroundTile(host.room, curCol, curRow)) {
      p.lastSafeX = p.x;
      p.lastSafeY = p.y;
    }
  }

  if (p.dashTimer > 0) {
    const reach = p.radius + 4;
    destroyProps(host, (prop) => prop.destructible && Math.hypot(prop.x - p.x, prop.y - p.y) < prop.radius + reach, p);
    // Too quick to fell a tree, but bones and candles scatter.
    damageSceneryNear(host, p.x, p.y, reach, 1, 1);
    if (hasCapstone(p, 'lancer') || hasNode(p, 'lancer.5')) strikeThrough(host, p);
  }

  if ((p.input.firing || (p.viralAuto && viralTarget)) && p.fireTimer <= 0) {
    firePlayerVolley(host, p);
    const zeal = p.zeal && p.zeal.until > host.time ? p.zeal.rate : 1;
    const burnt = p.burnoutTimer > 0 || p.burntOut ? (hasCapstone(p, 'furnace') ? 1.3 : 0.5) : 1;
    const eqMult = hasForge(p, 'asc_charm_equilibrium') && p.heat >= 35 && p.heat <= 75 ? 1.18 : 1;
    const cadenceMult = burnt * zeal * eqMult;
    p.fireTimer = 1 / (p.stats.fireRate * cadenceMult);
  }
}

const DASH_DAMAGE = 2.2;

/** The Lancer branch: dashing through enemies Shocks them (lancer.5) and critically strikes + Pulls (lancer.8). */
function strikeThrough(host: EngineHost, p: Player): void {
  const struck = (p.dashStruck ??= new Set());
  const capstone = hasCapstone(p, 'lancer');
  const shock = hasNode(p, 'lancer.5');
  for (const enemy of [...host.enemies]) {
    if (struck.has(enemy.id) || enemy.state === 'spawning' || Math.hypot(enemy.x - p.x, enemy.y - p.y) > enemy.radius + p.radius + 9) continue;
    struck.add(enemy.id);
    if (shock) {
      enemy.mark = 'lightning';
      enemy.markLeft = ELEMENT_RULES.markSec;
      enemy.markBy = p.id;
    }
    if (capstone) {
      damageEnemy(host, enemy, p.stats.damage * DASH_DAMAGE * p.stats.cursedDamageMult, p.dashDirX * 90, p.dashDirY * 90, true, p);
      pulled(host, p, enemy, undefined);
    }
  }
}
