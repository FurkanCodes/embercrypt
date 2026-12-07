import { NetClient, PlayerSnapshot, RoomSnapshot, WorldSnapshot } from '../net';
import { PALETTE } from '../palette';
import { markBroken } from '../scenery';
import { decodeTileRows, encodeTileRows } from '../rooms';
import { ScreenMode, UpgradeDef } from '../types';
import { getUpgradeById } from '../upgrades';
import { applyFxBatch } from './coopFx';
import type { EngineHost } from './EngineContext';
import { correctOrb, correctProjectile, correctTide, glideTo } from './guestMotion';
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
    host.hostRoomVersion = 0;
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
    target.input.mouseX = clamp(Number(guestInput.mouseX) || 0, 0, host.room.worldW);
    target.input.mouseY = clamp(Number(guestInput.mouseY) || 0, 0, host.room.worldH);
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

  net.onHostRoom = (data) => {
    if (host.role !== 'guest') return;
    const { tileRows, room, version, fresh } = data;
    host.hostRoomVersion = version;
    host.enterSharedRoom({ ...room, tiles: decodeTileRows(tileRows) }, fresh);
  };

  net.onHostFx = (fx) => {
    if (host.role === 'guest') applyFxBatch(host, fx);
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
      host.returnToTitle();
      host.lobbyError = 'The host left, so the room has closed.';
      host.setMode('coop');
    }
  };
}

export function buildRoomSnapshot(host: EngineHost, fresh: boolean): RoomSnapshot {
  const { tiles, ...room } = host.room;
  return { version: host.roomVersion, fresh, tileRows: encodeTileRows(tiles), room: { ...room, waves: [] } };
}

/** Screens only the host has open; for everyone else the run goes on. */
function sharedMode(mode: ScreenMode): ScreenMode {
  return mode === 'paused' || mode === 'merchant' || mode === 'shrine' ? 'playing' : mode;
}

export function buildSnapshotFromHost(host: EngineHost): WorldSnapshot {
  return {
    mode: sharedMode(host.mode),
    time: host.time,
    runTime: host.players[0]?.runTime ?? 0,
    roomVersion: host.roomVersion,
    hazards: host.room.hazards.map((h) => [h.state, h.timer]),
    gateLocked: host.room.gateLocked,
    cleared: host.room.cleared,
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
      attackAnimTimer: p.attackAnimTimer,
      attackAnimDuration: p.attackAnimDuration,
      castTimer: p.castTimer,
      castDuration: p.castDuration,
      dashEndSquash: p.dashEndSquash,
      hurtVignetteTimer: p.hurtVignetteTimer,
      burnoutFlashTimer: p.burnoutFlashTimer,
      lightRadiusMult: p.stats.lightRadiusMult,
      skillCooldown: p.skillCooldown,
      skillMaxCooldown: p.skillMaxCooldown,
      tideCharge: p.tideCharge,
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
      vx: Math.round(e.vx),
      vy: Math.round(e.vy),
      radius: e.radius,
      hp: e.hp,
      maxHp: e.maxHp,
      state: e.state,
      stateTimer: e.stateTimer,
      spawnDuration: e.spawnDuration,
      telegraphDuration: e.telegraphDuration,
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
      style: pr.style,
      isCrit: pr.isCrit,
      x: Math.round(pr.x * 10) / 10,
      y: Math.round(pr.y * 10) / 10,
      vx: pr.vx,
      vy: pr.vy,
      radius: pr.radius,
      color: pr.color,
      coreColor: pr.coreColor,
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
    broken: host.room.scenery.flatMap((item, i) => (item.broken ? [i] : [])),
    pickups: host.pickups.map((pk) => ({
      id: pk.id,
      kind: pk.kind,
      x: Math.round(pk.x),
      y: Math.round(pk.y),
      bobPhase: pk.bobPhase,
    })),
    pyrePillars: host.pyrePillars,
    emberOrbs: host.emberOrbs,
    cinderTides: host.cinderTides,
    rollingKegs: host.rollingKegs,
    solarBeams: host.solarBeams,
    bossIntro: host.bossIntro,
  };
}

export function applySnapshotToHost(host: EngineHost, snap: WorldSnapshot): void {
  // The layout travels on the other channel; until it lands this snapshot has no room to go in.
  if (snap.roomVersion !== host.hostRoomVersion) return;
  host.lastHostStateAt = performance.now();
  // Our own clock keeps ticking between snapshots; only step it when it has really drifted.
  if (Math.abs(host.time - snap.time) > 0.25) host.time = snap.time;
  host.partyLevel = snap.partyLevel;
  host.partyXp = snap.partyXp;
  host.partyXpToNext = snap.partyXpToNext;
  host.bannerText = snap.bannerText;
  host.bannerTimer = snap.bannerTimer;
  host.roomTransitionAlpha = snap.roomTransitionAlpha;
  host.doorVoteCounts = snap.doorVoteCounts;

  host.room.gateLocked = snap.gateLocked;
  host.room.cleared = snap.cleared;
  // The renderer holds on to these hazard objects, so update them in place.
  snap.hazards.forEach(([state, timer], i) => {
    const hazard = host.room.hazards[i];
    if (hazard) Object.assign(hazard, { state, timer });
  });

  const existingMap = new Map(host.players.map((pl) => [pl.id, pl]));
  host.players = snap.players.map((ps) => {
    const known = existingMap.get(ps.id);
    const p =
      known ??
      createInitialPlayer(ps.id, ps.slot, ps.name, ps.weaponId, snap.ascensionLevel);
    p.slot = ps.slot;
    p.name = ps.name;
    p.accentColor = ps.accentColor;
    p.weaponId = ps.weaponId;
    glideTo(p, ps.x, ps.y, !known || host.snapActors);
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
    p.attackAnimTimer = ps.attackAnimTimer;
    p.attackAnimDuration = ps.attackAnimDuration;
    p.castTimer = ps.castTimer;
    p.castDuration = ps.castDuration;
    p.dashEndSquash = ps.dashEndSquash;
    p.hurtVignetteTimer = ps.hurtVignetteTimer;
    p.burnoutFlashTimer = ps.burnoutFlashTimer;
    p.stats.lightRadiusMult = ps.lightRadiusMult;
    p.skillCooldown = ps.skillCooldown;
    p.skillMaxCooldown = ps.skillMaxCooldown;
    p.tideCharge = ps.tideCharge ?? 0;
    p.aegisTimer = ps.aegisTimer;
    p.aegisAngle = ps.aegisAngle;
    p.aegisEmpowered = ps.aegisEmpowered;
    return p;
  });

  const knownEnemies = new Map(host.enemies.map((e) => [e.id, e]));
  host.enemies = snap.enemies.map(({ x, y, ...es }) => {
    const known = knownEnemies.get(es.id);
    const e = Object.assign(
      known ?? {
        x,
        y,
        speed: 0,
        damage: 1,
        xpValue: 0,
        scoreValue: 0,
        chargeDirX: 0,
        chargeDirY: 0,
        bossPhase: 1,
        blinkCooldown: 0,
        hazardCooldown: 0,
      },
      es
    );
    glideTo(e, x, y, !known);
    return e;
  });

  const knownShots = new Map(host.projectiles.map((pr) => [pr.id, pr]));
  host.projectiles = snap.projectiles.map(({ x, y, ...ps }) => {
    const known = knownShots.get(ps.id);
    if (known) {
      correctProjectile(known, x, y);
      return Object.assign(known, ps);
    }
    return {
      ...ps,
      x,
      y,
      damage: 0,
      knockback: 0,
      pierceLeft: 0,
      bouncesLeft: 0,
      homing: false,
      life: 1,
      hitIds: new Set<number>(),
      trail: [],
    };
  });
  host.snapActors = false;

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

  for (const i of snap.broken) markBroken(host.room, i);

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

  host.pyrePillars = snap.pyrePillars ?? [];
  const knownOrbs = new Map(host.emberOrbs.map((o) => [o.id, o]));
  host.emberOrbs = (snap.emberOrbs ?? []).map((os) => {
    const known = knownOrbs.get(os.id);
    return known ? correctOrb(known, os) : os;
  });
  const knownTides = new Map(host.cinderTides.map((t) => [t.id, t]));
  host.cinderTides = (snap.cinderTides ?? []).map((ts) => {
    const known = knownTides.get(ts.id);
    return known ? correctTide(known, ts) : ts;
  });
  host.rollingKegs = snap.rollingKegs ?? [];
  host.solarBeams = snap.solarBeams ?? [];
  host.bossIntro = snap.bossIntro ?? host.bossIntro;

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

  if (host.mode !== desiredMode) {
    host.setMode(desiredMode);
    host.lastUiSignature = uiSig;
  } else if (uiSig !== host.lastUiSignature) {
    host.lastUiSignature = uiSig;
    host.onModeChange?.(host.mode);
  }
}
