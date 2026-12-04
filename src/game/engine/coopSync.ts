import { NetClient, PlayerSnapshot, WorldSnapshot } from '../net';
import { PALETTE } from '../palette';
import { decodeTileRows, encodeTileRows, WORLD_H, WORLD_W } from '../rooms';
import { Particle, ScreenMode, UpgradeDef } from '../types';
import { getUpgradeById } from '../upgrades';
import type { EngineHost } from './EngineContext';
import { clamp, createInitialPlayer } from './helpers';

export function attachNetHandlers(host: EngineHost, net: NetClient): void {
  host.net = net;

  net.onRoomJoined = (data) => {
    host.role = data.isHost ? 'host' : 'guest';
    host.localPlayerId = data.playerId;
    host.roomCode = data.code;
    host.lobbyMembers = data.members;
    host.selectedAscension = data.ascensionLevel;
    host.lobbyError = '';
    host.setMode('lobby');
  };

  net.onLobbyUpdate = (data) => {
    host.roomCode = data.code;
    host.lobbyMembers = data.members;
    host.selectedAscension = data.ascensionLevel;
    if (host.mode === 'lobby') {
      host.onModeChange?.('lobby');
    }
  };

  net.onRoomError = (message) => {
    host.lobbyError = message;
    host.onModeChange?.(host.mode);
  };

  net.onRunStarted = (data) => {
    host.lobbyMembers = data.members;
    host.selectedAscension = data.ascensionLevel;
    if (host.role === 'host') {
      host.startCoopRun(data.members, data.ascensionLevel);
    } else {
      host.initGuestRun(data.members, data.ascensionLevel);
    }
  };

  net.onGuestInput = (fromPlayerId, guestInput) => {
    if (host.role !== 'host') return;
    const target = host.players.find((p) => p.id === fromPlayerId);
    if (!target) return;
    target.input.up = Boolean(guestInput.up);
    target.input.down = Boolean(guestInput.down);
    target.input.left = Boolean(guestInput.left);
    target.input.right = Boolean(guestInput.right);
    target.input.firing = Boolean(guestInput.firing);
    target.input.mouseX = clamp(Number(guestInput.mouseX) || 0, 0, WORLD_W);
    target.input.mouseY = clamp(Number(guestInput.mouseY) || 0, 0, WORLD_H);
    if (guestInput.dashPressed) target.input.dashPressed = true;
    if (guestInput.flarePressed) target.input.flarePressed = true;
    if (guestInput.skillPressed) target.input.skillPressed = true;
    if (guestInput.interactPressed) target.input.interactPressed = true;
  };

  net.onGuestAction = (fromPlayerId, action) => {
    if (host.role !== 'host') return;
    host.handlePlayerAction(fromPlayerId, action);
  };

  net.onGuestLeft = (playerId) => {
    if (host.role !== 'host') return;
    const idx = host.players.findIndex((p) => p.id === playerId);
    if (idx !== -1) {
      const left = host.players[idx];
      host.spawnFloatingText(left.x, left.y - 12, `${left.name} LEFT`, PALETTE.CRIMSON);
      host.players.splice(idx, 1);
      host.checkDraftCompletion();
      host.checkPartyWipe();
    }
  };

  net.onHostState = (snap) => {
    if (host.role !== 'guest') return;
    applySnapshotToHost(host, snap);
  };

  net.onHostEvent = (event) => {
    if (host.role !== 'guest') return;
    if (event.type === 'sfx') {
      host.playSfxByName(event.name);
    } else if (event.type === 'banner') {
      host.showBanner(event.text, event.duration);
    }
  };

  net.onHostLeft = () => {
    if (host.role === 'guest') {
      host.lobbyError = 'Host disconnected.';
      host.returnToTitle();
    }
  };
}

export function buildSnapshotFromHost(host: EngineHost): WorldSnapshot {
  return {
    mode: host.mode,
    time: host.time,
    runTime: host.players[0]?.runTime ?? 0,
    roomVersion: host.roomVersion,
    floor: host.room.floor,
    roomIndex: host.room.roomIndex,
    biome: host.room.biome,
    biomeName: host.room.biomeName,
    roomType: host.room.roomType,
    isBossRoom: host.room.isBossRoom,
    templateName: host.room.templateName,
    cols: host.room.cols,
    rows: host.room.rows,
    worldW: host.room.worldW,
    worldH: host.room.worldH,
    tileRows: encodeTileRows(host.room.tiles),
    hazards: host.room.hazards,
    floorVariants: host.room.floorVariants,
    obstacles: host.room.obstacles,
    doors: host.room.doors,
    gateLocked: host.room.gateLocked,
    cleared: host.room.cleared,
    bossName: host.room.bossName,
    ascensionLevel: host.selectedAscension,
    partyLevel: host.partyLevel,
    partyXp: host.partyXp,
    partyXpToNext: host.partyXpToNext,
    bannerText: host.bannerText,
    bannerTimer: host.bannerTimer,
    roomTransitionAlpha: host.roomTransitionAlpha,
    doorVoteCounts: [...host.doorVoteCounts],
    players: host.players.map((p): PlayerSnapshot => ({
      id: p.id,
      slot: p.slot,
      name: p.name,
      accentColor: p.accentColor,
      weaponId: p.weaponId,
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      aimAngle: Math.round(p.aimAngle * 100) / 100,
      facing: p.facing,
      hp: p.hp,
      maxHp: p.maxHp,
      dashCharges: p.dashCharges,
      maxDashCharges: p.maxDashCharges,
      dashTimer: p.dashTimer,
      dashCooldownTimer: p.dashCooldownTimer,
      dashCooldown: p.stats.dashCooldown,
      invulnTimer: p.invulnTimer,
      flashTimer: p.flashTimer,
      moving: p.moving,
      animTime: p.animTime,
      heat: Math.round(p.heat),
      burnoutTimer: p.burnoutTimer,
      inLightPool: p.inLightPool,
      inOverdrive: p.inOverdrive,
      recoilTimer: p.recoilTimer,
      gold: p.gold,
      kills: p.kills,
      score: p.score,
      rerolls: p.rerolls,
      downed: p.downed,
      reviveProgress: p.reviveProgress,
      draftReady: p.draftReady,
      draftChoiceIds: p.draftChoices.map((d) => d.id),
      localModal: p.localModal,
      merchantItems: p.merchantItems,
      shrineUsed: p.shrineUsed,
      relics: p.relics,
      relicOrder: p.relicOrder,
      afterimages: p.afterimages,
      capeHistory: p.capeHistory,
      lightRadiusMult: p.stats.lightRadiusMult,
      skillCooldown: p.skillCooldown,
      skillMaxCooldown: p.skillMaxCooldown,
      aegisTimer: p.aegisTimer,
      aegisAngle: p.aegisAngle,
      aegisEmpowered: p.aegisEmpowered,
    })),
    enemies: host.enemies.map((e) => ({
      id: e.id,
      kind: e.kind,
      bossVariant: e.bossVariant,
      name: e.name,
      x: Math.round(e.x * 10) / 10,
      y: Math.round(e.y * 10) / 10,
      radius: e.radius,
      hp: e.hp,
      maxHp: e.maxHp,
      state: e.state,
      stateTimer: e.stateTimer,
      spawnDuration: e.spawnDuration,
      telegraphX: e.telegraphX,
      telegraphY: e.telegraphY,
      flashTimer: e.flashTimer,
      animTime: e.animTime,
      facing: e.facing,
      bossPatternIndex: e.bossPatternIndex,
      slowTimer: e.slowTimer,
      isDecoy: e.isDecoy,
    })),
    projectiles: host.projectiles.map((pr) => ({
      id: pr.id,
      owner: pr.owner,
      x: Math.round(pr.x * 10) / 10,
      y: Math.round(pr.y * 10) / 10,
      vx: pr.vx,
      vy: pr.vy,
      radius: pr.radius,
      color: pr.color,
      coreColor: pr.coreColor,
      trail: pr.trail,
    })),
    props: host.props.map((pr) => ({
      id: pr.id,
      kind: pr.kind,
      x: pr.x,
      y: pr.y,
      radius: pr.radius,
      lit: pr.lit,
      used: pr.used,
    })),
    pickups: host.pickups.map((pk) => ({
      id: pk.id,
      kind: pk.kind,
      x: Math.round(pk.x),
      y: Math.round(pk.y),
      bobPhase: pk.bobPhase,
    })),
    decals: host.decals,
    floatingTexts: host.floatingTexts.map((f) => ({
      x: Math.round(f.x),
      y: Math.round(f.y),
      text: f.text,
      color: f.color,
      life: f.life,
      maxLife: f.maxLife,
    })),
    lightningArcs: host.lightningArcs,
    flareRings: host.flareRings,
    muzzleFlashes: host.muzzleFlashes,
    particles: host.particles.map((pt) => ({
      x: Math.round(pt.x),
      y: Math.round(pt.y),
      size: pt.size,
      color: pt.color,
      life: pt.life,
      maxLife: pt.maxLife,
      kind: pt.kind,
    })),
    ambientParticles: host.ambientParticles.map((am) => ({
      x: Math.round(am.x),
      y: Math.round(am.y),
      color: am.color,
      life: am.life,
      maxLife: am.maxLife,
    })),
    pyrePillars: host.pyrePillars,
    rollingKegs: host.rollingKegs,
    solarBeams: host.solarBeams,
    bossIntro: host.bossIntro,
  };
}

export function applySnapshotToHost(host: EngineHost, snap: WorldSnapshot): void {
  const roomChanged = host.roomVersion !== snap.roomVersion;
  host.time = snap.time;
  host.roomVersion = snap.roomVersion;
  host.partyLevel = snap.partyLevel;
  host.partyXp = snap.partyXp;
  host.partyXpToNext = snap.partyXpToNext;
  host.bannerText = snap.bannerText;
  host.bannerTimer = snap.bannerTimer;
  host.roomTransitionAlpha = snap.roomTransitionAlpha;
  host.doorVoteCounts = snap.doorVoteCounts;

  host.room = {
    floor: snap.floor,
    roomIndex: snap.roomIndex,
    biome: snap.biome,
    biomeName: snap.biomeName,
    roomType: snap.roomType,
    isBossRoom: snap.isBossRoom,
    templateName: snap.templateName,
    cols: snap.cols,
    rows: snap.rows,
    tileSize: 16,
    worldW: snap.worldW,
    worldH: snap.worldH,
    tiles: decodeTileRows(snap.tileRows),
    hazards: snap.hazards,
    floorVariants: snap.floorVariants,
    obstacles: snap.obstacles,
    doors: snap.doors,
    gateLocked: snap.gateLocked,
    cleared: snap.cleared,
    bossRewardGiven: false,
    bossName: snap.bossName,
    shrineUsed: false,
    merchantItems: [],
    cursedRewardPending: false,
  };

  const existingMap = new Map(host.players.map((pl) => [pl.id, pl]));
  host.players = snap.players.map((ps) => {
    const p =
      existingMap.get(ps.id) ??
      createInitialPlayer(ps.id, ps.slot, ps.name, ps.weaponId, snap.ascensionLevel);
    p.slot = ps.slot;
    p.name = ps.name;
    p.accentColor = ps.accentColor;
    p.weaponId = ps.weaponId;
    p.x = ps.x;
    p.y = ps.y;
    p.aimAngle = ps.aimAngle;
    p.facing = ps.facing;
    p.hp = ps.hp;
    p.maxHp = ps.maxHp;
    p.dashCharges = ps.dashCharges;
    p.maxDashCharges = ps.maxDashCharges;
    p.dashTimer = ps.dashTimer;
    p.dashCooldownTimer = ps.dashCooldownTimer;
    p.stats.dashCooldown = ps.dashCooldown;
    p.invulnTimer = ps.invulnTimer;
    p.flashTimer = ps.flashTimer;
    p.moving = ps.moving;
    p.animTime = ps.animTime;
    p.heat = ps.heat;
    p.burnoutTimer = ps.burnoutTimer;
    p.inLightPool = ps.inLightPool;
    p.inOverdrive = ps.inOverdrive;
    p.recoilTimer = ps.recoilTimer;
    p.gold = ps.gold;
    p.kills = ps.kills;
    p.score = ps.score;
    p.rerolls = ps.rerolls;
    p.runTime = snap.runTime;
    p.level = snap.partyLevel;
    p.xp = snap.partyXp;
    p.xpToNext = snap.partyXpToNext;
    p.downed = ps.downed;
    p.reviveProgress = ps.reviveProgress;
    p.draftReady = ps.draftReady;
    p.draftChoices = ps.draftChoiceIds
      .map((id) => getUpgradeById(id))
      .filter((u): u is UpgradeDef => Boolean(u));
    p.localModal = ps.localModal;
    p.merchantItems = ps.merchantItems;
    p.shrineUsed = ps.shrineUsed;
    p.relics = ps.relics;
    p.relicOrder = ps.relicOrder;
    p.afterimages = ps.afterimages;
    p.capeHistory = ps.capeHistory;
    p.stats.lightRadiusMult = ps.lightRadiusMult;
    p.skillCooldown = ps.skillCooldown;
    p.skillMaxCooldown = ps.skillMaxCooldown;
    p.aegisTimer = ps.aegisTimer;
    p.aegisAngle = ps.aegisAngle;
    p.aegisEmpowered = ps.aegisEmpowered;
    return p;
  });

  host.enemies = snap.enemies.map((es) => ({
    id: es.id,
    kind: es.kind,
    bossVariant: es.bossVariant,
    name: es.name,
    x: es.x,
    y: es.y,
    vx: 0,
    vy: 0,
    radius: es.radius,
    hp: es.hp,
    maxHp: es.maxHp,
    speed: 0,
    damage: 1,
    xpValue: 0,
    scoreValue: 0,
    state: es.state,
    stateTimer: es.stateTimer,
    spawnDuration: es.spawnDuration,
    telegraphDuration: 0.4,
    telegraphX: es.telegraphX,
    telegraphY: es.telegraphY,
    chargeDirX: 0,
    chargeDirY: 0,
    flashTimer: es.flashTimer,
    animTime: es.animTime,
    facing: es.facing,
    bossPhase: 1,
    bossPatternIndex: es.bossPatternIndex,
    slowTimer: es.slowTimer,
    blinkCooldown: 0,
    hazardCooldown: 0,
    isDecoy: es.isDecoy,
  }));

  host.projectiles = snap.projectiles.map((pr) => ({
    id: pr.id,
    owner: pr.owner,
    x: pr.x,
    y: pr.y,
    vx: pr.vx,
    vy: pr.vy,
    radius: pr.radius,
    damage: 0,
    knockback: 0,
    color: pr.color,
    coreColor: pr.coreColor,
    pierceLeft: 0,
    bouncesLeft: 0,
    homing: false,
    life: 1,
    isCrit: false,
    hitIds: new Set<number>(),
    trail: pr.trail,
  }));

  host.props = snap.props.map((pr) => ({
    id: pr.id,
    kind: pr.kind,
    x: pr.x,
    y: pr.y,
    radius: pr.radius,
    hp: 999,
    destructible: pr.kind === 'urn' || pr.kind === 'crate' || pr.kind === 'barrel',
    lit: pr.lit,
    used: pr.used,
  }));

  host.pickups = snap.pickups.map((pk) => ({
    id: pk.id,
    kind: pk.kind,
    x: pk.x,
    y: pk.y,
    vx: 0,
    vy: 0,
    value: 0,
    bobPhase: pk.bobPhase,
    life: 10,
  }));

  host.decals = snap.decals;
  host.floatingTexts = snap.floatingTexts.map((f) => ({ ...f, vy: 0 }));
  host.lightningArcs = snap.lightningArcs;
  host.flareRings = snap.flareRings;
  host.muzzleFlashes = snap.muzzleFlashes;
  host.pyrePillars = snap.pyrePillars ?? [];
  host.rollingKegs = snap.rollingKegs ?? [];
  host.solarBeams = snap.solarBeams ?? [];
  host.bossIntro = snap.bossIntro ?? host.bossIntro;
  host.particles = snap.particles.map((pt) => ({
    ...pt,
    vx: 0,
    vy: 0,
    kind: pt.kind as Particle['kind'],
  }));
  host.ambientParticles = snap.ambientParticles.map((am) => ({
    ...am,
    vx: 0,
    vy: 0,
    size: 1.5,
  }));

  const local = host.players.find((p) => p.id === host.localPlayerId) ?? host.players[0];
  host.nearbyInteractable = null;
  for (const prop of host.props) {
    const canUse =
      prop.kind === 'merchant' || (prop.kind === 'shrine' && !local.shrineUsed && !prop.used);
    if (canUse && Math.hypot(prop.x - local.x, prop.y - local.y) < 34) {
      host.nearbyInteractable = prop;
      break;
    }
  }

  let desiredMode: ScreenMode = snap.mode;
  if (snap.mode === 'playing') {
    if (host.mode === 'paused') desiredMode = 'paused';
    else if (local.localModal === 'merchant') desiredMode = 'merchant';
    else if (local.localModal === 'shrine') desiredMode = 'shrine';
  }

  const uiSig =
    desiredMode === 'draft'
      ? `draft:${local.draftReady}:${local.draftChoices.map((c) => c.id).join(',')}:${local.rerolls}:${local.gold}:${host.players.filter((pl) => pl.draftReady).length}`
      : desiredMode === 'merchant'
        ? `merch:${local.gold}:${local.hp}:${local.merchantItems.map((m) => m.sold).join(',')}`
        : desiredMode === 'shrine'
          ? `shrine:${local.gold}:${local.hp}:${local.shrineUsed}`
          : desiredMode;

  if (host.mode !== desiredMode || roomChanged) {
    host.setMode(desiredMode);
    host.lastUiSignature = uiSig;
  } else if (uiSig !== host.lastUiSignature) {
    host.lastUiSignature = uiSig;
    host.onModeChange?.(host.mode);
  }
}
