import { isSfxName, MusicTrack, SfxName, SoundEngine } from '../audio';
import { ClientAction, LobbyMember, NetClient, NetRole } from '../net';
import { generateArea } from '../areas';
import { PALETTE } from '../palette';
import type { Playtest } from '../playtest';
import {
  allocId,
  CANVAS_H,
  CANVAS_W,
  GeneratedRoom,
  generateRoom,
  getSpawnPosForSlot,
  WORLD_H,
  WORLD_W,
} from '../rooms';
import {
  BossIntroState,
  CinderTide,
  Decal,
  DoorOption,
  EmberOrb,
  Enemy,
  FlareRing,
  FloatingText,
  InputState,
  LightningArc,
  MuzzleFlash,
  Particle,
  Pickup,
  Player,
  Projectile,
  Prop,
  PyrePillar,
  Rect,
  RollingKeg,
  RoomState,
  RoomType,
  SaveRecords,
  ScreenMode,
  ShockwaveEvent,
  ShrineOption,
  SolarBeam,
  UpgradeDef,
  VfxSpawnEvent,
  WeaponId,
} from '../types';
import { rollMerchantInventory } from '../upgrades';
import { updateEnemies } from './ai';
import { getBossSubtitle, updateSolarBeams } from './bosses';
import { extractShadowOccluders } from './collision';
import { updateProjectiles } from './combat';
import { FxOutbox } from './coopFx';
import { attachNetHandlers, buildRoomSnapshot, buildSnapshotFromHost } from './coopSync';
import type { EngineHost } from './EngineContext';
import { updateGuestMotion } from './guestMotion';
import { updateGroundDamage } from './groundDamage';
import { updateHazards, updateTorches } from './hazards';
import { updateHeroSkills } from './skills';
import {
  spawnAmbientMote,
  stepDynamicAudioAndTiming,
  syncAimCoords,
  updateAmbientMotes,
  updateHitStopVfx,
  updateParticles,
  updatePlayer,
  updateShockwaves,
  updateTitleAmbient,
  updateVfx,
} from './playerUpdate';
import {
  buildShrineOptionsFor,
  checkDraftCompletion,
  handlePlayerAction as processPlayerAction,
  openRelicDraft,
  syncLocalModalToScreenMode,
  updatePickups,
  updateRevives,
} from './progression';
import {
  clamp,
  createInitialPlayer,
  defaultInput,
  loadRecordsFromStorage,
  saveRecordsToStorage,
} from './helpers';

let nextShockwaveId = 1;

const MAX_FLOATING_TEXTS = 24;
const SNAPSHOT_SEC = 1 / 30;
/** Silence from the host before a guest is told why the screen has stopped. */
/** Enemies left standing when the next wave rises. */
const NEXT_WAVE_AT = 2;
const HOST_STALL_MS = 1500;

export class GameEngine implements EngineHost {
  public mode: ScreenMode = 'title';
  public role: NetRole = 'solo';
  public localPlayerId = 'p1';
  public selectedWeapon: WeaponId = 'wand';
  public selectedAscension = 0;
  /** Set when the Level Designer is testing a room. Records aren't saved then. */
  public playtest: Playtest | null = null;
  /** Builds the same areas every solo run, for testing. Such runs aren't recorded. */
  public areaSeed: number | undefined;

  public players: Player[] = [createInitialPlayer('p1', 0, 'P1', 'wand', 0)];
  public room!: RoomState;
  public shadowOccluders: Rect[] = [];
  public enemies: Enemy[] = [];
  public projectiles: Projectile[] = [];
  public particles: Particle[] = [];
  public ambientParticles: Particle[] = [];
  public muzzleFlashes: MuzzleFlash[] = [];
  public floatingTexts: FloatingText[] = [];
  public lightningArcs: LightningArc[] = [];
  public flareRings: FlareRing[] = [];
  public shockwaves: ShockwaveEvent[] = [];
  public pyrePillars: PyrePillar[] = [];
  public emberOrbs: EmberOrb[] = [];
  public cinderTides: CinderTide[] = [];
  public rollingKegs: RollingKeg[] = [];
  public solarBeams: SolarBeam[] = [];
  public readonly vfxEvents: VfxSpawnEvent[] = [];
  public bossIntro: BossIntroState = {
    active: false,
    timer: 0,
    duration: 1.25,
    bossName: '',
    subtitle: '',
    bossX: WORLD_W / 2,
    bossY: 128,
  };
  public pickups: Pickup[] = [];
  public props: Prop[] = [];
  public decals: Decal[] = [];

  public partyLevel = 1;
  public partyXp = 0;
  public partyXpToNext = 20;
  public draftIncludesCursed = false;
  public nearbyInteractable: Prop | null = null;
  public hoveredDoor: DoorOption | null = null;
  public doorVoteCounts: number[] = [0, 0];
  private doorVoteTimers: number[] = [0, 0];

  // Lobby state
  public roomCode = '';
  public lobbyMembers: LobbyMember[] = [];
  public lobbyError = '';
  /** Set while a connection is being made, so the co-op screen can say so. */
  public lobbyBusy: 'hosting' | 'joining' | null = null;
  public joinCode = '';
  public hostRoomVersion = 0;
  public snapActors = false;
  public lastHostStateAt = 0;
  public lastUiSignature = '';

  public time = 0;
  public camX = 0;
  public camY = 0;
  /** Closest the camera focus may get to the side and south walls; the renderer sets it from what is visible. */
  public camMargin: { readonly side: number; readonly south: number } = {
    side: CANVAS_W / 2,
    south: CANVAS_H / 2,
  };
  public hitStopTimer = 0;
  public slowMoTimer = 0;
  public slowMoScale = 1;
  public camKickX = 0;
  public camKickY = 0;
  public shakeTimer = 0;
  public shakeIntensity = 0;
  public roomTransitionAlpha = 0;
  private transitioningDoor: DoorOption | null = null;
  public bannerText = '';
  public bannerTimer = 0;
  public roomVersion = 1;
  /** Goes up on entering a room, but not when a boss reshapes the current one. */
  public roomsEntered = 0;
  public endlessVictoryTriggered = false;

  private snapshotTimer = 0;
  private readonly fxOutbox = new FxOutbox();
  private sentRoom: RoomState | null = null;
  private sentRoomVersion = 0;
  private guestInputTimer = 0;

  public records: SaveRecords = loadRecordsFromStorage();
  public readonly input: InputState = defaultInput();

  public onModeChange?: (mode: ScreenMode) => void;
  public net?: NetClient;
  public screenToWorld?: (sx: number, sy: number) => { x: number; y: number };

  constructor(public readonly sound: SoundEngine, onModeChange?: (mode: ScreenMode) => void) {
    this.onModeChange = onModeChange;
    this.loadRoom(1, 0, 'combat', true);
  }

  public get player(): Player {
    return this.players.find((p) => p.id === this.localPlayerId) ?? this.players[0];
  }

  public get draftChoices(): UpgradeDef[] {
    return this.player.draftChoices;
  }

  public get shrineOptions(): ShrineOption[] {
    return buildShrineOptionsFor(this, this.player);
  }

  public attachNet(net: NetClient): void {
    attachNetHandlers(this, net);
  }

  private readonly lastSfxSentAt = new Map<SfxName, number>();

  public emitSfx(name: SfxName): void {
    this.sound[name]();
    if (this.role === 'host' && this.net?.isConnected()) {
      // Same sound twice inside 40ms is inaudible as a repeat; don't flood guests.
      const now = performance.now();
      if (now - (this.lastSfxSentAt.get(name) ?? -Infinity) >= 40) {
        this.lastSfxSentAt.set(name, now);
        this.net.sendHostEvent({ type: 'sfx', name });
      }
    }
  }

  /** Plays a sound named by the network; ignores anything outside the SFX allowlist. */
  public playSfxByName(name: string): void {
    if (isSfxName(name)) this.sound[name]();
  }

  public setMode(next: ScreenMode): void {
    if (this.mode === next) return;
    this.mode = next;
    this.syncMusicTrack();
    this.onModeChange?.(next);
  }

  private syncMusicTrack(): void {
    let track: MusicTrack = 'none';
    if (
      this.mode === 'title' ||
      this.mode === 'heroes' ||
      this.mode === 'coop' ||
      this.mode === 'records' ||
      this.mode === 'lobby'
    ) {
      track = 'title';
    } else if (
      this.mode === 'playing' ||
      this.mode === 'draft' ||
      this.mode === 'merchant' ||
      this.mode === 'shrine'
    ) {
      if (this.room.isBossRoom) track = 'boss';
      else if (this.room.roomType === 'merchant' || this.room.roomType === 'shrine')
        track = 'merchant';
      else track = this.room.biome;
    }
    this.sound.setMusicTrack(track);
  }

  public saveRecords(wonRun = false): void {
    if (this.role === 'guest' || this.playtest || this.areaSeed !== undefined) return;
    const prev = this.records;
    const winsByWeapon = { ...prev.winsByWeapon };
    let fastest = prev.fastestClearSec;
    let unlockedAsc = prev.unlockedAscension;

    const p = this.player;
    const totalScore = this.players.reduce((sum, pl) => sum + pl.score, 0);

    if (wonRun) {
      winsByWeapon[p.weaponId] = (winsByWeapon[p.weaponId] ?? 0) + 1;
      const runSec = Math.round(p.runTime);
      if (fastest === null || runSec < fastest) {
        fastest = runSec;
      }
      unlockedAsc = Math.min(3, Math.max(unlockedAsc, p.ascensionLevel + 1));
    }

    this.records = {
      bestScore: Math.max(prev.bestScore, totalScore),
      bestFloor: Math.max(prev.bestFloor, this.room.floor),
      winsByWeapon,
      fastestClearSec: fastest,
      unlockedAscension: unlockedAsc,
    };
    saveRecordsToStorage(this.records);
  }

  public setSelectedWeapon(weaponId: WeaponId): void {
    this.selectedWeapon = weaponId;
    if (this.mode === 'title' || this.mode === 'heroes' || this.mode === 'coop') {
      this.player.weaponId = weaponId;
      this.onModeChange?.(this.mode);
    } else if (this.mode === 'lobby') {
      this.net?.updateLobbyConfig(weaponId, this.role === 'host' ? this.selectedAscension : undefined);
    }
  }

  public setAscensionLevel(level: number): void {
    this.selectedAscension = clamp(level, 0, this.records.unlockedAscension);
    if (this.mode === 'title' || this.mode === 'heroes') {
      this.onModeChange?.(this.mode);
    } else if (this.mode === 'lobby' && this.role === 'host') {
      this.net?.updateLobbyConfig(this.selectedWeapon, this.selectedAscension);
    }
  }

  public openScreen(mode: ScreenMode): void {
    this.sound.uiConfirm();
    this.setMode(mode);
  }

  public async hostLobby(): Promise<void> {
    const { net } = this;
    if (!net) return;
    await this.connectLobby('hosting', () => net.hostRoom(this.selectedWeapon, this.selectedAscension));
  }

  private async connectLobby(busy: 'hosting' | 'joining', connect: () => Promise<void>): Promise<void> {
    if (this.lobbyBusy) return;
    this.sound.unlock();
    this.lobbyError = '';
    this.lobbyBusy = busy;
    this.onModeChange?.(this.mode);
    try {
      await connect();
    } catch (err) {
      this.lobbyError = err instanceof Error ? err.message : "Couldn't connect. Try again.";
    }
    this.lobbyBusy = null;
    if (this.mode === 'coop') this.onModeChange?.('coop');
  }

  public async joinLobby(code: string): Promise<void> {
    const { net } = this;
    if (!net) return;
    const cleaned = code.trim().toUpperCase();
    this.joinCode = cleaned;
    if (cleaned.length < 4) {
      this.lobbyError = 'Enter a 4-character room code.';
      this.onModeChange?.(this.mode);
      return;
    }
    await this.connectLobby('joining', () => net.joinRoom(cleaned, this.selectedWeapon));
  }

  public startLobbyRun(): void {
    if (this.role !== 'host' || !this.net) return;
    this.sound.unlock();
    this.net.startRun();
  }

  public startNewRun(): void {
    this.sound.unlock();
    if (this.role === 'host' && this.lobbyMembers.length > 0) {
      this.startCoopRun(this.lobbyMembers, this.selectedAscension);
      return;
    }
    if (this.role === 'guest') {
      this.net?.sendGuestAction({ type: 'request_restart' });
      return;
    }
    this.role = 'solo';
    this.localPlayerId = 'p1';
    this.players = [
      createInitialPlayer('p1', 0, 'P1', this.selectedWeapon, this.selectedAscension),
    ];
    this.resetRunState();
    const { floor, roomIndex, roomType } = this.playtest ?? { floor: 1, roomIndex: 0, roomType: 'combat' };
    this.loadRoom(floor, roomIndex, roomType, false);
    this.showBanner(`FLOOR ${this.room.floor} · ${this.room.biomeName.toUpperCase()}`, 2.0);
    this.setMode('playing');
  }

  public startCoopRun(members: LobbyMember[], ascension: number): void {
    this.role = 'host';
    this.localPlayerId = 'p1';
    this.players = members.map((m) =>
      createInitialPlayer(m.playerId, m.slot, m.name, m.weaponId, ascension)
    );
    this.resetRunState();
    this.loadRoom(1, 0, 'combat', false);
    this.showBanner(`FLOOR 1 · ${this.room.biomeName.toUpperCase()}`, 2.0);
    this.setMode('playing');
    this.pushSnapshotNow();
  }

  public initGuestRun(members: LobbyMember[], ascension: number): void {
    this.role = 'guest';
    this.players = members.map((m) =>
      createInitialPlayer(m.playerId, m.slot, m.name, m.weaponId, ascension)
    );
    this.resetRunState();
    this.loadRoom(1, 0, 'combat', true);
    this.hostRoomVersion = 0;
    this.lastHostStateAt = performance.now();
    this.setMode('playing');
  }

  /** Guest: move into the room the host sent, or update the one we're in if it was only altered. */
  public enterSharedRoom(room: RoomState, fresh: boolean): void {
    this.room = room;
    this.shadowOccluders = extractShadowOccluders(room);
    // Counted separately from the host's number so the renderer always sees a change.
    this.roomVersion++;
    if (!fresh) return;
    this.snapActors = true;
    this.clearTransients();
    this.syncMusicTrack();
  }

  private resetRunState(): void {
    this.partyLevel = 1;
    this.partyXp = 0;
    this.partyXpToNext = 20 + (this.players.length - 1) * 10;
    this.draftIncludesCursed = false;
    this.transitioningDoor = null;
    this.roomTransitionAlpha = 0;
    this.endlessVictoryTriggered = false;
  }

  public continueEndless(): void {
    if (this.mode !== 'victory' || this.role === 'guest') return;
    this.sound.unlock();
    this.endlessVictoryTriggered = true;
    this.loadRoom(4, 0, 'combat', false);
    this.showBanner('ENDLESS DESCENT · FLOOR 4', 2.2);
    this.setMode('playing');
    this.pushSnapshotNow();
  }

  public returnToTitle(): void {
    this.net?.disconnect();
    this.role = 'solo';
    this.localPlayerId = 'p1';
    this.roomCode = '';
    this.lobbyError = '';
    this.lobbyMembers = [];
    this.players = [
      createInitialPlayer('p1', 0, 'P1', this.selectedWeapon, this.selectedAscension),
    ];
    this.loadRoom(1, 0, 'combat', true);
    this.setMode('title');
  }

  public togglePause(): void {
    const local = this.player;
    if (local.localModal !== 'none') {
      if (this.role === 'guest') {
        this.net?.sendGuestAction({ type: 'close_local_modal' });
        local.localModal = 'none';
        this.setMode('playing');
      } else {
        local.localModal = 'none';
        syncLocalModalToScreenMode(this);
      }
      return;
    }

    if (this.role !== 'solo') {
      if (this.mode === 'playing') this.setMode('paused');
      else if (this.mode === 'paused') this.setMode('playing');
      return;
    }

    if (this.mode === 'playing') {
      this.setMode('paused');
    } else if (this.mode === 'paused' || this.mode === 'merchant' || this.mode === 'shrine') {
      this.setMode('playing');
    }
  }

  public pauseIfPlaying(): void {
    if (this.role === 'solo' && this.mode === 'playing') {
      this.setMode('paused');
    }
  }

  public pickUpgrade(index: number): void {
    if (this.role === 'guest') {
      this.sound.unlock();
      this.net?.sendGuestAction({ type: 'pick_upgrade', index });
      return;
    }
    this.handlePlayerAction(this.localPlayerId, { type: 'pick_upgrade', index });
  }

  public rerollDraft(): void {
    if (this.role === 'guest') {
      this.sound.unlock();
      this.net?.sendGuestAction({ type: 'reroll_draft' });
      return;
    }
    this.handlePlayerAction(this.localPlayerId, { type: 'reroll_draft' });
  }

  public buyMerchantItem(index: number): void {
    if (this.role === 'guest') {
      this.sound.unlock();
      this.net?.sendGuestAction({ type: 'buy_merchant', index });
      return;
    }
    this.handlePlayerAction(this.localPlayerId, { type: 'buy_merchant', index });
  }

  public chooseShrineOption(index: number): void {
    if (this.role === 'guest') {
      this.sound.unlock();
      this.net?.sendGuestAction({ type: 'choose_shrine', index });
      return;
    }
    this.handlePlayerAction(this.localPlayerId, { type: 'choose_shrine', index });
  }

  public handlePlayerAction(playerId: string, action: ClientAction): void {
    processPlayerAction(this, playerId, action);
  }

  public checkDraftCompletion(): void {
    checkDraftCompletion(this);
  }

  public showBanner(text: string, duration = 1.8): void {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  /** Effects belong to the room they happened in. */
  private clearTransients(): void {
    this.roomsEntered++;
    this.particles = [];
    this.ambientParticles = [];
    this.muzzleFlashes = [];
    this.floatingTexts = [];
    this.lightningArcs = [];
    this.flareRings = [];
    this.shockwaves = [];
    this.decals = [];
    this.emberOrbs = [];
    this.cinderTides = [];
    this.fxOutbox.clear();
    for (let i = 0; i < 24; i++) {
      spawnAmbientMote(this, true);
    }
  }

  private loadRoom(
    floor: number,
    roomIndex: number,
    roomType: RoomType,
    isTitlePreview: boolean
  ): void {
    const lead = this.players[0];
    // Solo floors are one big area and then the boss; co-op still plays them room by room.
    if (this.role === 'solo' && roomIndex === 0 && !isTitlePreview && !this.playtest) {
      this.enterRoom(generateArea(floor, lead.ascensionLevel, this.areaSeed), floor, false);
      return;
    }
    const generated = generateRoom(
      floor,
      roomIndex,
      roomType,
      lead,
      lead.ascensionLevel,
      this.players.length,
      isTitlePreview
    );
    this.enterRoom(generated, floor, isTitlePreview);
  }

  private enterRoom(generated: GeneratedRoom, floor: number, isTitlePreview: boolean): void {
    this.room = generated.room;
    this.shadowOccluders = extractShadowOccluders(this.room);
    this.props = generated.props;
    this.enemies = isTitlePreview ? [] : generated.enemies;
    this.projectiles = [];
    this.clearTransients();
    this.pyrePillars = [];
    this.rollingKegs = [];
    this.solarBeams = [];
    this.bossIntro = {
      active: false,
      timer: 0,
      duration: 1.25,
      bossName: '',
      subtitle: '',
      bossX: WORLD_W / 2,
      bossY: 128,
    };
    this.pickups = [];
    this.slowMoTimer = 0;
    this.slowMoScale = 1;
    this.camKickX = 0;
    this.camKickY = 0;
    this.nearbyInteractable = null;
    this.hoveredDoor = null;
    this.doorVoteCounts = [0, 0];
    this.doorVoteTimers = [0, 0];

    const count = this.players.length;
    this.players.forEach((p, idx) => {
      const sp = isTitlePreview
        ? { x: WORLD_W / 2, y: WORLD_H / 2 + 44 }
        : getSpawnPosForSlot(idx, count, this.room.area?.start);
      p.x = sp.x;
      p.y = sp.y;
      p.lastSafeX = sp.x;
      p.lastSafeY = sp.y;
      p.capeHistory = [
        { x: sp.x, y: sp.y },
        { x: sp.x, y: sp.y },
        { x: sp.x, y: sp.y },
        { x: sp.x, y: sp.y },
      ];
      p.vx = 0;
      p.vy = 0;
      p.dashTimer = 0;
      p.burnoutTimer = 0;
      p.hazardCooldown = 0;
      p.aegisTimer = 0;
      p.skillCooldown = 0;
      p.heat = p.stats.cursedStartHeat;
      p.afterimages = [];
      p.localModal = 'none';
      p.shrineUsed = false;
      p.merchantItems =
        this.props.some((prop) => prop.kind === 'merchant') ? rollMerchantInventory(p, floor) : [];
      if (p.downed) {
        p.downed = false;
        p.reviveProgress = 0;
        p.hp = Math.max(2, Math.ceil(p.maxHp * 0.5));
      }
    });

    if (isTitlePreview) {
      this.camX = Math.round(WORLD_W / 2 - CANVAS_W / 2);
      this.camY = Math.round(WORLD_H / 2 - CANVAS_H / 2);
    } else {
      const local = this.player;
      this.camX = this.clampCamX(local.x - CANVAS_W / 2);
      this.camY = this.clampCamY(local.y - CANVAS_H / 2);
    }

    this.roomVersion++;

    if (!isTitlePreview && this.role !== 'guest') {
      this.syncMusicTrack();
      if (this.room.isBossRoom) {
        const bossEnt = this.enemies.find((e) => e.kind === 'boss');
        this.bossIntro = {
          active: true,
          timer: 1.25,
          duration: 1.25,
          bossName: this.room.bossName.toUpperCase(),
          subtitle: getBossSubtitle(bossEnt?.bossVariant),
          bossX: bossEnt?.x ?? WORLD_W / 2,
          bossY: bossEnt?.y ?? 128,
        };
        this.emitSfx('bossRoar');
        this.addShake(0.32, 3.2);
        this.emitShockwave(this.bossIntro.bossX, this.bossIntro.bossY, 120, 0.045, 0.45, PALETTE.EMBER_BRIGHT);
      } else if (this.room.roomType === 'merchant') {
        this.showBanner('EMBER MERCHANT · PRESS E TO TRADE', 2.4);
      } else if (this.room.roomType === 'shrine') {
        this.showBanner('ANCIENT SHRINE · PRESS E TO COMMUNE', 2.4);
      } else if (this.room.roomType === 'cursed') {
        this.showBanner('CURSED VAULT · HIGH RISK', 2.0);
      }
    }
  }

  public update(rawDt: number): void {
    const baseDt = Math.max(0, Math.min(rawDt, 0.05));
    const dt = stepDynamicAudioAndTiming(this, baseDt);

    if (
      this.mode === 'title' ||
      this.mode === 'heroes' ||
      this.mode === 'coop' ||
      this.mode === 'records' ||
      this.mode === 'lobby'
    ) {
      const targetCamX = Math.round(WORLD_W / 2 - CANVAS_W / 2);
      const targetCamY = Math.round(WORLD_H / 2 - CANVAS_H / 2);
      this.camX += (targetCamX - this.camX) * Math.min(1, baseDt * 6);
      this.camY += (targetCamY - this.camY) * Math.min(1, baseDt * 6);
      updateTitleAmbient(this, baseDt);
      return;
    }

    if (this.role === 'guest') {
      updateGuestMotion(this, baseDt);
      this.updateGuestClient(baseDt);
      updateVfx(this, baseDt, true);
      return;
    }

    if (this.mode !== 'playing' && this.role === 'solo') {
      return;
    }

    if (this.mode === 'draft' || this.mode === 'victory' || this.mode === 'gameover') {
      if (this.role === 'host') this.tickSnapshotBroadcast(baseDt);
      return;
    }

    // The boss intro drives the camera itself (pan to boss, then sway).
    if (!this.bossIntro.active) this.updateCameraSway(baseDt);
    syncAimCoords(this);

    this.syncLocalInputToPlayer(this.players[0]);

    for (const p of this.players) {
      p.runTime += dt;
    }

    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    if (this.bossIntro.active) {
      this.bossIntro.timer = Math.max(0, this.bossIntro.timer - dt);
      const elapsed = this.bossIntro.duration - this.bossIntro.timer;
      if (elapsed < 0.8) {
        const bx = this.clampCamX(this.bossIntro.bossX - CANVAS_W / 2);
        const by = this.clampCamY(this.bossIntro.bossY - CANVAS_H / 2);
        this.camX += (bx - this.camX) * Math.min(1, dt * 8);
        this.camY += (by - this.camY) * Math.min(1, dt * 8);
      } else {
        this.updateCameraSway(dt);
      }
      updateParticles(this, dt);
      updateAmbientMotes(this, dt);
      updateShockwaves(this, dt);
      if (this.bossIntro.timer <= 0) {
        this.bossIntro.active = false;
      }
      if (this.role === 'host') this.tickSnapshotBroadcast(baseDt);
      return;
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      updateHitStopVfx(this, dt);
      if (this.role === 'host') this.tickSnapshotBroadcast(baseDt);
      return;
    }

    if (this.transitioningDoor) {
      this.roomTransitionAlpha += dt * 4.5;
      if (this.roomTransitionAlpha >= 1) {
        this.advanceToDoor(this.transitioningDoor);
      }
      if (this.role === 'host') this.tickSnapshotBroadcast(baseDt);
      return;
    } else if (this.roomTransitionAlpha > 0) {
      this.roomTransitionAlpha = Math.max(0, this.roomTransitionAlpha - dt * 4.5);
    }

    for (const p of this.players) {
      updatePlayer(this, p, dt);
    }
    updateRevives(this, dt);
    updateHazards(this, dt);
    updateGroundDamage(this);
    updateTorches(this, dt);
    updateHeroSkills(this, dt);
    updateEnemies(this, dt);
    updateSolarBeams(this, dt);
    updateProjectiles(this, dt);
    updatePickups(this, dt);
    updateVfx(this, dt, true);
    this.checkRoomClearAndDoors(dt);

    if (this.role === 'host') {
      this.tickSnapshotBroadcast(baseDt);
    }
  }

  private syncLocalInputToPlayer(p: Player): void {
    p.input.up = this.input.up;
    p.input.down = this.input.down;
    p.input.left = this.input.left;
    p.input.right = this.input.right;
    p.input.firing = this.input.firing;
    p.input.mouseX = this.input.mouseX;
    p.input.mouseY = this.input.mouseY;
    if (this.input.dashPressed) {
      p.input.dashPressed = true;
      this.input.dashPressed = false;
    }
    if (this.input.flarePressed) {
      p.input.flarePressed = true;
      this.input.flarePressed = false;
    }
    if (this.input.skillPressed) {
      p.input.skillPressed = true;
      this.input.skillPressed = false;
    }
    if (this.input.interactPressed) {
      p.input.interactPressed = true;
      this.input.interactPressed = false;
    }
  }

  private clampCamX(x: number): number {
    const { side } = this.camMargin;
    return clamp(x, side - CANVAS_W / 2, this.room.worldW - side - CANVAS_W / 2);
  }

  private clampCamY(y: number): number {
    return clamp(y, 0, this.room.worldH - this.camMargin.south - CANVAS_H / 2);
  }

  private updateCameraSway(dt: number): void {
    const local = this.player;
    const msx = this.input.mouseScreenX ?? CANVAS_W / 2;
    const msy = this.input.mouseScreenY ?? CANVAS_H / 2;
    const aimOffsetX = clamp(((msx - CANVAS_W / 2) / (CANVAS_W / 2)) * 24, -24, 24);
    const aimOffsetY = clamp(((msy - CANVAS_H / 2) / (CANVAS_H / 2)) * 16, -16, 16);
    const targetX = this.clampCamX(local.x - CANVAS_W / 2 + aimOffsetX);
    const targetY = this.clampCamY(local.y - CANVAS_H / 2 + aimOffsetY);
    // Exponential smoothing: same follow speed at any frame rate.
    const lerpT = 1 - Math.exp(-9 * dt);
    this.camX += (targetX - this.camX) * lerpT;
    this.camY += (targetY - this.camY) * lerpT;
  }

  private updateGuestClient(dt: number): void {
    if (this.bossIntro.active) {
      const elapsed = this.bossIntro.duration - this.bossIntro.timer;
      if (elapsed < 0.8) {
        const bx = this.clampCamX(this.bossIntro.bossX - CANVAS_W / 2);
        const by = this.clampCamY(this.bossIntro.bossY - CANVAS_H / 2);
        this.camX += (bx - this.camX) * Math.min(1, dt * 8);
        this.camY += (by - this.camY) * Math.min(1, dt * 8);
      } else {
        this.updateCameraSway(dt);
      }
    } else {
      this.updateCameraSway(dt);
    }
    syncAimCoords(this);
    if (performance.now() - this.lastHostStateAt > HOST_STALL_MS) {
      this.showBanner('WAITING FOR THE HOST', 0.5);
    }
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    const hasDiscrete =
      this.input.dashPressed ||
      this.input.flarePressed ||
      this.input.skillPressed ||
      this.input.interactPressed;
    this.guestInputTimer -= dt;
    if (hasDiscrete || this.guestInputTimer <= 0) {
      this.guestInputTimer = 1 / 30;
      const sendPayload: InputState = { ...this.input };
      this.input.dashPressed = false;
      this.input.flarePressed = false;
      this.input.skillPressed = false;
      this.input.interactPressed = false;
      this.net?.sendGuestInput(sendPayload, hasDiscrete);
    }
  }

  private advanceToDoor(door: DoorOption): void {
    this.transitioningDoor = null;
    let nextFloor = this.room.floor;
    let nextIndex = this.room.roomIndex + 1;
    let nextType = door.roomType;

    if (door.isFloorAdvance || nextIndex >= 4) {
      nextFloor += 1;
      nextIndex = 0;
      nextType = 'combat';
    }

    this.loadRoom(nextFloor, nextIndex, nextType, false);
    this.saveRecords(false);
    if (!this.room.isBossRoom && nextType === 'combat') {
      this.showBanner(
        `FLOOR ${nextFloor} · ${this.room.biomeName.toUpperCase()}${this.room.area ? '' : ` (${nextIndex + 1}/4)`}`,
        1.6
      );
    }
    this.pushSnapshotNow();
  }

  public checkPartyWipe(): void {
    if (this.players.every((pl) => pl.hp <= 0 || pl.downed)) {
      this.saveRecords(false);
      this.emitSfx('gameOver');
      this.setMode('gameover');
      this.pushSnapshotNow();
    }
  }

  public spawnPickup(kind: Pickup['kind'], x: number, y: number, value: number): void {
    const ang = Math.random() * Math.PI * 2;
    const spd = 28 + Math.random() * 24;
    this.pickups.push({
      id: allocId(),
      kind,
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      value,
      bobPhase: Math.random() * Math.PI * 2,
      life: 30,
    });
  }

  /** Sends in the next group once the last one is nearly beaten. */
  private callNextWave(): void {
    if (this.enemies.length > NEXT_WAVE_AT) return;
    const wave = this.room.waves.shift();
    if (!wave) return;
    this.enemies.push(...wave);
    this.emitSfx('pillarShatter');
    this.addShake(0.2, 2);
    this.showBanner('THE DEAD RISE', 1.4);
  }

  private checkRoomClearAndDoors(dt: number): void {
    this.callNextWave();
    // An area has no waves to beat: the way ahead is open from the start.
    if (!this.room.area && !this.room.cleared && this.enemies.length === 0) {
      this.room.cleared = true;
      this.room.gateLocked = false;
      this.emitSfx('doorOpen');
      for (const pl of this.players) {
        if (pl.downed) {
          pl.downed = false;
          pl.reviveProgress = 0;
          pl.hp = Math.max(2, Math.min(pl.maxHp, 2));
          this.spawnFloatingText(pl.x, pl.y - 12, 'REVIVED!', PALETTE.CYAN);
        }
      }
      this.saveRecords(false);

      if (this.room.isBossRoom && !this.room.bossRewardGiven) {
        this.room.bossRewardGiven = true;
        for (const pl of this.players) {
          pl.hp = Math.min(pl.maxHp, pl.hp + 2);
        }
        if (this.room.floor === 3 && !this.endlessVictoryTriggered) {
          this.saveRecords(true);
          this.emitSfx('victoryFanfare');
          this.setMode('victory');
          this.pushSnapshotNow();
          return;
        }
        this.showBanner('BOSS VANQUISHED · CHOOSE NEXT PATH', 2.4);
        openRelicDraft(this, 'BOSS REWARD · CLAIM A RELIC', true);
      } else if (this.room.cursedRewardPending) {
        this.room.cursedRewardPending = false;
        for (const pl of this.players) {
          pl.gold += 10;
        }
        this.showBanner('VAULT PURGED · +10 GOLD & CURSED RELIC', 2.2);
        openRelicDraft(this, 'CURSED VAULT · CLAIM A RELIC', true);
      } else {
        this.showBanner('CHAMBER CLEAR · CHOOSE A DOOR', 1.8);
      }
    }

    this.hoveredDoor = null;
    if (!this.room.gateLocked && !this.transitioningDoor) {
      const living = this.players.filter((pl) => !pl.downed);
      const livingCount = Math.max(1, living.length);

      this.room.doors.forEach((door, idx) => {
        const g = door.rect;
        const inDoor = living.filter(
          (pl) => pl.x >= g.x + 2 && pl.x <= g.x + g.w - 2 && pl.y >= g.y && pl.y <= g.y + g.h + 7
        );
        this.doorVoteCounts[idx] = inDoor.length;
        if (inDoor.length > 0) {
          this.doorVoteTimers[idx] += dt;
          if (inDoor.length >= livingCount || this.doorVoteTimers[idx] >= 2.0) {
            this.transitioningDoor = door;
          }
        } else {
          this.doorVoteTimers[idx] = 0;
        }
      });
    }
  }

  public emitVfx(id: string, x: number, y: number, angle = 0, scale = 1): void {
    const ev: VfxSpawnEvent = { id, x, y, angle, scale };
    if (this.vfxEvents.length < 96) this.vfxEvents.push(ev);
    if (this.role === 'host') this.fxOutbox.vfx(ev);
  }

  public spawnBurst(x: number, y: number, count: number, color: string, speed: number): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.75);
      const life = 0.18 + Math.random() * 0.28;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 1.5 + Math.random() * 1.8,
        color,
        life,
        maxLife: life,
      });
    }
    if (this.role === 'host' && count > 0) {
      this.fxOutbox.burst([x, y, count, color, speed], this.particles.slice(-count));
    }
  }

  public spawnFloatingText(x: number, y: number, text: string, color: string): void {
    if (this.floatingTexts.length >= MAX_FLOATING_TEXTS) this.floatingTexts.shift();
    this.floatingTexts.push({
      x,
      y,
      vy: -22,
      text,
      color,
      life: 0.65,
      maxLife: 0.65,
    });
  }

  public addShake(duration: number, intensity: number): void {
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    if (this.role === 'host') this.fxOutbox.shake(duration, intensity);
  }

  public addCameraKick(dx: number, dy: number): void {
    this.camKickX = clamp(this.camKickX + dx, -7, 7);
    this.camKickY = clamp(this.camKickY + dy, -7, 7);
  }

  public emitShockwave(
    x: number,
    y: number,
    maxRadius: number,
    strength: number,
    maxAge: number,
    color: string
  ): void {
    this.shockwaves.push({
      id: nextShockwaveId++,
      x,
      y,
      age: 0,
      maxAge,
      maxRadius,
      strength,
      color,
    });
    if (this.shockwaves.length > 4) {
      this.shockwaves.shift();
    }
    if (this.role === 'host') this.fxOutbox.wave([x, y, maxRadius, strength, maxAge, color]);
  }

  private tickSnapshotBroadcast(dt: number): void {
    this.snapshotTimer -= dt;
    if (this.snapshotTimer <= 0) {
      // Carry the remainder over, or frame timing drags the rate well below 30 a second.
      this.snapshotTimer = Math.max(0, this.snapshotTimer + SNAPSHOT_SEC);
      this.pushSnapshotNow();
    }
  }

  public pushSnapshotNow(): void {
    if (this.role !== 'host' || !this.net?.isConnected()) return;
    if (this.sentRoomVersion !== this.roomVersion) {
      this.net.sendHostRoom(buildRoomSnapshot(this, this.sentRoom !== this.room));
      this.sentRoom = this.room;
      this.sentRoomVersion = this.roomVersion;
    }
    const fx = this.fxOutbox.take(this);
    if (fx) this.net.sendHostFx(fx);
    this.net.sendHostSnapshot(buildSnapshotFromHost(this));
  }
}
