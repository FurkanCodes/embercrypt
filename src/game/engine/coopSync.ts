import type { FxBatch, LobbyMember, NetClient, PartyMember, RoomSnapshot, WorldSnapshot } from '../net';
import { HUB_SPAWN, isHubStation } from '../hub';
import { PALETTE } from '../palette';
import { decodeTileRows, encodeTileRows, getSpawnPosForSlot, isPointWalkable } from '../rooms';
import { Player, ScreenMode } from '../types';
import { rollMerchantInventory } from '../upgrades';
import { runGearFor } from '../gear';
import {
  isNearPlayer,
  packBoss,
  packBroken,
  packHero,
  packMobs,
  packPickups,
  packProps,
  packShots,
  unpackBoss,
  unpackBroken,
  unpackHero,
  unpackMember,
  unpackMobs,
  unpackPickups,
  unpackProps,
  unpackShots,
} from './coopCodec';
import { applyFxBatch } from './coopFx';
import type { EngineHost } from './EngineContext';
import { correctOrb, correctTide } from './guestMotion';
import { clamp, createInitialPlayer, refreshHubPlayer } from './helpers';
import { lsHeroOpen } from '../goals';
import { owePick } from './progression';

const HAZARD_STATES = ['idle', 'telegraph', 'active'] as const;

/** Brings someone into a run that is already going, as strong as the others. */
function addLatePlayer(host: EngineHost, member: LobbyMember): void {
  const team = [...host.players];
  const friend = team.find((pl) => !pl.downed) ?? team[0];
  const average = (of: (pl: Player) => number) => Math.round(team.reduce((sum, pl) => sum + of(pl), 0) / team.length);
  const survive = host.selectedMission.kind === 'survive';
  const weaponId = survive && !lsHeroOpen(member.weaponId, member.lsGoals ?? []) ? 'wand' : member.weaponId;
  const p = createInitialPlayer(
    member.playerId,
    member.slot,
    member.name,
    weaponId,
    host.selectedAscension,
    survive ? runGearFor() : member.gear,
    survive ? { mission: 'survive', lsBoosts: member.lsBoosts, lsGoals: member.lsGoals } : undefined
  );
  if (host.selectedMission.kind === 'survive') { p.viralAuto = true; p.lawIgnored = true; }
  const spot = [0, 1, 2, 3, 4, 5, 6, 7]
    .map((i) => ({ x: friend.x + Math.cos((i * Math.PI) / 4) * 20, y: friend.y + Math.sin((i * Math.PI) / 4) * 20 }))
    .find(({ x, y }) => isPointWalkable(x, y, p.radius + 1, host.room.tiles, false));
  const { x, y } = spot ?? friend;
  Object.assign(p, { x, y, lastSafeX: x, lastSafeY: y, capeHistory: p.capeHistory.map(() => ({ x, y })) });
  p.invulnTimer = 2.5;
  p.level = host.partyLevel;
  p.xp = host.partyXp;
  p.xpToNext = host.partyXpToNext;
  p.gold = average((pl) => pl.gold);
  p.runTime = host.players[0].runTime;
  for (let i = average((pl) => Object.values(pl.relics).reduce((a, b) => a + b, 0)); i > 0; i--) owePick(p, false);
  if (host.props.some((prop) => prop.kind === 'merchant')) p.merchantItems = rollMerchantInventory(p, host.room.floor);
  host.players.push(p);
  host.players.sort((a, b) => a.slot - b.slot);
  host.spawnBurst(x, y, 18, PALETTE.CYAN, 95);
  host.showBanner(`${p.name} JOINED`, 1.8);
  host.emitSfx('levelUp');
  host.pushSnapshotNow();
}

export function attachNetHandlers(host: EngineHost, net: NetClient): void {
  host.net = net;

  net.onRoomJoined = (data) => {
    host.role = data.isHost ? 'host' : 'guest';
    host.localPlayerId = data.playerId;
    host.roomCode = data.code;
    host.lobbyMembers = data.members;
    host.selectedAscension = data.ascensionLevel;
    host.selectedMission = data.mission;
    host.lobbyError = '';
    host.hostRoomVersion = 0;
    if (data.isHost) host.enterHub();
    else host.setMode('lobby');
  };

  net.onLobbyUpdate = (data) => {
    host.roomCode = data.code;
    host.lobbyMembers = data.members;
    host.selectedAscension = data.ascensionLevel;
    host.selectedMission = data.mission;
    if (host.mode === 'lobby') {
      host.onModeChange?.('lobby');
    } else if (host.room?.roomType === 'hub') {
      host.onLobbySync?.();
    }
  };

  net.onRunStarted = (data) => {
    host.lobbyMembers = data.members;
    host.selectedAscension = data.ascensionLevel;
    host.selectedMission = data.mission;
    if (host.role === 'host') {
      host.startCoopRun(data.members, data.ascensionLevel);
    } else {
      host.initGuestRun(data.members, data.ascensionLevel);
    }
  };

  net.onRunEnded = (data) => {
    host.lobbyMembers = data.members;
    host.enterLobby();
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
    target.input.casts |= Number(guestInput.casts) || 0;
    if (guestInput.interactPressed) target.input.interactPressed = true;
  };

  net.onGuestAction = (fromPlayerId, action) => {
    if (host.role !== 'host') return;
    host.handlePlayerAction(fromPlayerId, action);
  };

  net.onGuestJoined = (member) => {
    if (host.role !== 'host' || host.players.some((p) => p.id === member.playerId)) return;
    if (host.room.roomType === 'hub') {
      const p = createInitialPlayer(member.playerId, member.slot, member.name, member.weaponId, host.selectedAscension, member.gear);
      const sp = getSpawnPosForSlot(member.slot, host.lobbyMembers.length, HUB_SPAWN);
      Object.assign(p, { x: sp.x, y: sp.y, lastSafeX: sp.x, lastSafeY: sp.y, capeHistory: p.capeHistory.map(() => ({ x: sp.x, y: sp.y })) });
      for (const pl of host.players) refreshHubPlayer(pl, pl.weaponId, pl.gear, host.selectedAscension);
      host.players.push(p);
      host.players.sort((a, b) => a.slot - b.slot);
      host.spawnBurst(sp.x, sp.y, 16, PALETTE.CYAN, 85);
      host.showBanner(`${p.name} ENTERED THE HUB`, 1.8);
      host.emitSfx('levelUp');
      host.pushSnapshotNow();
      return;
    }
    addLatePlayer(host, member);
  };

  net.onMemberConfig = (playerId, weaponId, gear) => {
    if (host.role !== 'host' || host.room.roomType !== 'hub') return;
    const target = host.players.find((p) => p.id === playerId);
    if (!target) return;
    refreshHubPlayer(target, weaponId, gear, host.selectedAscension);
    host.pushSnapshotNow();
  };

  net.onGuestLeft = (playerId) => {
    if (host.role !== 'host') return;
    const idx = host.players.findIndex((p) => p.id === playerId);
    if (idx !== -1) {
      const left = host.players[idx];
      host.spawnFloatingText(left.x, left.y - 12, `${left.name} LEFT`, PALETTE.CRIMSON);
      host.players.splice(idx, 1);
      host.checkPartyWipe();
      // Drops them from the list at once, in case they come straight back.
      host.pushSnapshotNow();
    }
  };

  net.onHostState = (snap) => {
    if (host.role !== 'guest') return;
    applySnapshotToHost(host, snap);
  };

  net.onHostRoom = (data) => {
    // One from a run that has just ended may still turn up in the lobby.
    if (host.role !== 'guest' || host.mode === 'lobby') return;
    const { tileRows, room, version, fresh, props } = data;
    host.hostRoomVersion = version;
    host.roomProps = props;
    host.enterSharedRoom({ ...room, tiles: decodeTileRows(tileRows) }, fresh);
  };

  net.onHostParty = (members) => {
    if (host.role === 'guest') applyParty(host, members);
  };

  net.onHostLeft = () => {
    if (host.role === 'guest') {
      host.returnToTitle(true);
      host.lobbyError = 'The host left, so the room has closed.';
      host.setMode('coop');
    }
  };
}

export function buildRoomSnapshot(host: EngineHost, fresh: boolean): RoomSnapshot {
  const { tiles, ...room } = host.room;
  return {
    version: host.roomVersion,
    fresh,
    tileRows: encodeTileRows(tiles),
    props: host.roomProps,
    room: { ...room, waves: [] },
  };
}

/** Screens only the host has open; for everyone else the run goes on. */
function sharedMode(mode: ScreenMode): ScreenMode {
  return mode === 'paused' || mode === 'merchant' || mode === 'shrine' ? 'playing' : mode;
}

/** What one guest needs to know right now. */
export function buildSnapshotFor(host: EngineHost, viewer: Player, fx: FxBatch | null): WorldSnapshot {
  const viewTarget = viewer.extracted
    ? (host.players.find((pl) => !pl.extracted && !pl.downed) ?? host.players.find((pl) => !pl.extracted) ?? viewer)
    : viewer;
  const near = <T extends { x: number; y: number }>(list: T[]): T[] => list.filter((at) => isNearPlayer(host.room, viewTarget, at));
  const shots = packShots(near(host.projectiles));
  return {
    mode: sharedMode(host.mode),
    time: host.time,
    runTime: host.players[0]?.runTime ?? 0,
    roomVersion: host.roomVersion,
    hazards: host.room.hazards.map((h) => HAZARD_STATES.indexOf(h.state)).join(''),
    gateLocked: host.room.gateLocked,
    cleared: host.room.cleared,
    marks: host.room.mission?.marks.flatMap(({ x, y }) => [x, y]) ?? [],
    party: [host.partyLevel, host.partyXp, host.partyXpToNext],
    banner: host.bannerTimer > 0 ? [host.bannerText, host.bannerTimer] : null,
    roomTransitionAlpha: host.roomTransitionAlpha,
    doorVoteCounts: host.doorVoteCounts,
    heroes: host.players.map(packHero),
    mobs: packMobs(near(host.enemies.filter((e) => e.kind !== 'boss' && !e.isDecoy)), host.time, host.players),
    bosses: host.enemies.filter((e) => e.kind === 'boss' || e.isDecoy).map(packBoss),
    shots: shots.nums,
    tints: shots.tints,
    ...packProps(host.roomProps, host.props),
    broken: packBroken(host.room),
    pickups: packPickups(near(host.pickups)),
    pyrePillars: near(host.pyrePillars),
    emberOrbs: host.emberOrbs.filter((o) => isNearPlayer(host.room, viewTarget, { x: o.toX, y: o.toY })),
    cinderTides: near(host.cinderTides),
    rollingKegs: near(host.rollingKegs),
    solarBeams: host.solarBeams,
    bossIntro: host.bossIntro.active ? host.bossIntro : null,
    fx,
    checkpoint: host.activeCheckpoint || undefined,
    overtimeKills: host.room.mission?.overtimeKills,
    wardenSpawned: host.room.mission?.wardenSpawned,
    wardenDead: host.room.mission?.wardenDead,
    extinction: host.room.mission?.extinction,
    extinctionStartAt: host.room.mission?.extinctionStartAt,
    finds: host.room.mission?.finds,
    curseEndsAt: host.room.mission?.curseEndsAt,
    descentFloorCleared: host.descentFloorsCleared || undefined,
    descentVotes:
      host.mode === 'extraction'
        ? Object.fromEntries(host.players.map((pl) => [pl.id, pl.descentVote ?? 'pending']))
        : undefined,
  };
}

/** Guest: who is in the run. Comes before any snapshot that shows them. */
function applyParty(host: EngineHost, members: PartyMember[]): void {
  const known = new Map(host.players.map((pl) => [pl.id, pl]));
  host.players = members.map((m) => {
    const p = known.get(m.id) ?? createInitialPlayer(m.id, m.slot, m.name, m.weaponId, host.selectedAscension, m.gear);
    if (!known.has(m.id)) host.snapActors = true;
    unpackMember(m, p);
    return p;
  });
  // Read at once: the host may reset the counts before our next frame.
  host.takeFinds();
}

export function applySnapshotToHost(host: EngineHost, snap: WorldSnapshot): void {
  // The layout and the party travel on the other channel; until they land this snapshot makes no sense.
  if (host.mode === 'lobby' || snap.roomVersion !== host.hostRoomVersion) return;
  const heroes = snap.heroes.map((nums) => ({ nums, p: host.players.find((pl) => pl.slot === nums[0]) }));
  if (heroes.some(({ p }) => !p)) return;
  host.lastHostStateAt = performance.now();
  // Our own clock keeps ticking between snapshots; only step it when it has really drifted.
  if (Math.abs(host.time - snap.time) > 0.25) host.time = snap.time;
  [host.partyLevel, host.partyXp, host.partyXpToNext] = snap.party;
  if (snap.banner) [host.bannerText, host.bannerTimer] = snap.banner;
  else host.bannerTimer = 0;
  host.roomTransitionAlpha = snap.roomTransitionAlpha;
  host.doorVoteCounts = snap.doorVoteCounts;

  host.room.gateLocked = snap.gateLocked;
  host.room.cleared = snap.cleared;
  if (host.room.mission) host.room.mission.marks = Array.from({ length: snap.marks.length / 2 }, (_, i) => ({ x: snap.marks[i * 2], y: snap.marks[i * 2 + 1] }));
  // The renderer holds on to these hazard objects, so update them in place.
  host.room.hazards.forEach((h, i) => (h.state = HAZARD_STATES[Number(snap.hazards[i])] ?? 'idle'));

  const localBefore = host.players.find((p) => p.id === host.localPlayerId) ?? host.players[0];
  const wasExtracted = Boolean(localBefore?.extracted);
  for (const { nums, p } of heroes) {
    if (!p) continue;
    unpackHero(nums, p, host.snapActors);
    p.runTime = snap.runTime;
    p.level = host.partyLevel;
    p.xp = host.partyXp;
    p.xpToNext = host.partyXpToNext;
    p.descentVote = snap.descentVotes?.[p.id];
  }
  if (snap.descentFloorCleared !== undefined) host.descentFloorsCleared = snap.descentFloorCleared;

  const knownEnemies = new Map(host.enemies.map((e) => [e.id, e]));
  host.enemies = [...unpackMobs(snap.mobs, knownEnemies, host.time, host.players), ...snap.bosses.map((b) => unpackBoss(b, knownEnemies))];
  host.projectiles = unpackShots(snap.shots, snap.tints, new Map(host.projectiles.map((pr) => [pr.id, pr])));
  host.pickups = unpackPickups(snap.pickups, new Map(host.pickups.map((pk) => [pk.id, pk])));
  host.snapActors = false;

  host.props = unpackProps(host.roomProps, snap);
  host.room.shrineUsed = host.props.some((pr) => pr.kind === 'shrine' && pr.used);
  unpackBroken(host.room, snap.broken);

  host.pyrePillars = snap.pyrePillars;
  const knownOrbs = new Map(host.emberOrbs.map((o) => [o.id, o]));
  host.emberOrbs = snap.emberOrbs.map((os) => {
    const known = knownOrbs.get(os.id);
    return known ? correctOrb(known, os) : os;
  });
  const knownTides = new Map(host.cinderTides.map((t) => [t.id, t]));
  host.cinderTides = snap.cinderTides.map((ts) => {
    const known = knownTides.get(ts.id);
    return known ? correctTide(known, ts) : ts;
  });
  host.rollingKegs = snap.rollingKegs;
  host.solarBeams = snap.solarBeams;
  host.activeCheckpoint = snap.checkpoint ?? 0;
  if (host.room.mission) {
    host.room.mission.overtimeKills = snap.overtimeKills ?? 0;
    host.room.mission.wardenSpawned = snap.wardenSpawned ?? false;
    host.room.mission.wardenDead = snap.wardenDead ?? false;
    host.room.mission.extinction = snap.extinction ?? false;
    host.room.mission.extinctionStartAt = snap.extinctionStartAt;
    host.room.mission.finds = snap.finds ?? [];
    host.room.mission.curseEndsAt = snap.curseEndsAt;
  }
  if (snap.bossIntro) host.bossIntro = snap.bossIntro;
  else host.bossIntro.active = false;
  if (snap.fx) applyFxBatch(host, snap.fx);

  const local = host.players.find((p) => p.id === host.localPlayerId) ?? host.players[0];
  if (!wasExtracted && local.extracted) {
    host.settleDescentExtraction(snap.descentFloorCleared ?? host.room.floor);
  }
  host.nearbyInteractable = null;
  for (const prop of host.props) {
    const canUse =
      !local.extracted &&
      (prop.kind === 'merchant' ||
        isHubStation(prop.kind) ||
        (prop.kind === 'shrine' && !local.shrineUsed && !prop.used));
    const reach = isHubStation(prop.kind) ? 38 : 34;
    if (canUse && Math.hypot(prop.x - local.x, prop.y - local.y) < reach) {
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
    desiredMode === 'merchant'
      ? `merch:${local.gold}:${local.hp}:${local.merchantItems.map((m) => m.sold).join(',')}`
      : desiredMode === 'shrine'
        ? `shrine:${local.gold}:${local.hp}:${local.shrineUsed}`
        : desiredMode === 'extraction'
          ? `ext:${Boolean(local.extracted)}:${local.descentVote ?? ''}:${JSON.stringify(snap.descentVotes ?? {})}`
          : desiredMode;

  if (host.mode !== desiredMode) {
    host.setMode(desiredMode);
    host.lastUiSignature = uiSig;
  } else if (uiSig !== host.lastUiSignature) {
    host.lastUiSignature = uiSig;
    host.onModeChange?.(host.mode);
  }
}
