import { MusicTrack, SoundEngine } from './audio';
import {
  ClientAction,
  LobbyMember,
  NetClient,
  NetRole,
  PlayerSnapshot,
  WorldSnapshot,
} from './net';
import { BIOMES, PALETTE } from './palette';
import {
  allocId,
  CANVAS_H,
  CANVAS_W,
  createEnemy,
  decodeTileRows,
  encodeTileRows,
  generateRoom,
  getSpawnPosForSlot,
  PLAYER_SPAWN_X,
  PLAYER_SPAWN_Y,
  ROOM_COLS,
  ROOM_ROWS,
  TILE_SIZE,
  WORLD_H,
  WORLD_W,
} from './rooms';
import {
  Decal,
  DoorOption,
  Enemy,
  FlareRing,
  FloatingText,
  InputState,
  LightningArc,
  MuzzleFlash,
  Particle,
  Pickup,
  Player,
  PLAYER_ACCENTS,
  Projectile,
  Prop,
  Rect,
  RoomState,
  RoomType,
  SaveRecords,
  ScreenMode,
  ShrineOption,
  UpgradeDef,
  WeaponId,
} from './types';
import { getUpgradeById, rollMerchantInventory, rollUpgradeChoices } from './upgrades';
import { WEAPONS } from './weapons';

const SAVE_STORAGE_KEY = 'embercrypt_records_v2';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function defaultInput(): InputState {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    firing: false,
    dashPressed: false,
    flarePressed: false,
    interactPressed: false,
    mouseX: PLAYER_SPAWN_X,
    mouseY: PLAYER_SPAWN_Y - 40,
    mouseScreenX: CANVAS_W / 2,
    mouseScreenY: CANVAS_H / 2 - 40,
  };
}

function createInitialPlayer(
  id: string,
  slot: number,
  name: string,
  weaponId: WeaponId,
  ascensionLevel: number
): Player {
  const w = WEAPONS[weaponId];
  const p: Player = {
    id,
    slot,
    name,
    accentColor: PLAYER_ACCENTS[slot % PLAYER_ACCENTS.length],
    x: PLAYER_SPAWN_X,
    y: PLAYER_SPAWN_Y,
    vx: 0,
    vy: 0,
    radius: 5,
    aimAngle: -Math.PI / 2,
    facing: 1,
    hp: 8,
    maxHp: 8,
    dashCharges: 2,
    maxDashCharges: 2,
    dashTimer: 0,
    dashCooldownTimer: 0,
    dashDirX: 0,
    dashDirY: -1,
    invulnTimer: 0,
    fireTimer: 0,
    xp: 0,
    xpToNext: 20,
    level: 1,
    gold: 0,
    kills: 0,
    vampiricCounter: 0,
    score: 0,
    shotCount: 0,
    animTime: 0,
    moving: false,
    flashTimer: 0,
    weaponId,
    heat: 0,
    burnoutTimer: 0,
    heatCoolDelay: 0,
    inLightPool: false,
    inOverdrive: false,
    runTime: 0,
    ascensionLevel,
    rerolls: 1,
    downed: false,
    reviveProgress: 0,
    draftReady: true,
    draftChoices: [],
    merchantItems: [],
    shrineUsed: false,
    localModal: 'none',
    input: defaultInput(),
    lastSafeX: PLAYER_SPAWN_X,
    lastSafeY: PLAYER_SPAWN_Y,
    capeHistory: [
      { x: PLAYER_SPAWN_X, y: PLAYER_SPAWN_Y },
      { x: PLAYER_SPAWN_X, y: PLAYER_SPAWN_Y },
      { x: PLAYER_SPAWN_X, y: PLAYER_SPAWN_Y },
      { x: PLAYER_SPAWN_X, y: PLAYER_SPAWN_Y },
    ],
    hazardCooldown: 0,
    recoilTimer: 0,
    stepDustTimer: 0,
    hurtVignetteTimer: 0,
    burnoutFlashTimer: 0,
    stats: {
      moveSpeed: 98,
      fireRate: w.fireRate,
      damage: w.damage,
      projectileSpeed: w.projectileSpeed,
      extraProjectiles: 0,
      pierce: w.pierce,
      bounces: 0,
      homingEveryN: 0,
      dashCooldown: 1.5,
      dashNova: false,
      vampiricThreshold: 0,
      magnetRadius: 58,
      chainTargets: 0,
      critChance: 0.08,
      knockback: w.knockback,
      heatPerShot: w.heatPerShot,
      heatGainMult: 1,
      heatCoolRate: 18,
      overdriveMin: 60,
      flareRadius: 1,
      flareFreeze: false,
      torchTurret: false,
      lightRadiusMult: 1,
      cursedDamageMult: 1,
      cursedStartHeat: 0,
      duskSpeedBonus: 0,
      emberSiphon: false,
      ashVeil: false,
      barrelBlastMult: 1,
      weaponSpread: w.spread,
      weaponProjectiles: w.projectiles,
      weaponRange: w.range,
    },
    relics: {},
    relicOrder: [],
    afterimages: [],
  };
  w.applyPassive(p);
  return p;
}

export class GameEngine {
  public mode: ScreenMode = 'title';
  public role: NetRole = 'solo';
  public localPlayerId = 'p1';
  public selectedWeapon: WeaponId = 'wand';
  public selectedAscension = 0;

  public players: Player[] = [createInitialPlayer('p1', 0, 'P1', 'wand', 0)];
  public room!: RoomState;
  public enemies: Enemy[] = [];
  public projectiles: Projectile[] = [];
  public particles: Particle[] = [];
  public ambientParticles: Particle[] = [];
  public muzzleFlashes: MuzzleFlash[] = [];
  public floatingTexts: FloatingText[] = [];
  public lightningArcs: LightningArc[] = [];
  public flareRings: FlareRing[] = [];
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
  public lastUiSignature = '';

  public time = 0;
  public camX = 0;
  public camY = 0;
  public hitStopTimer = 0;
  public shakeTimer = 0;
  public shakeIntensity = 0;
  public roomTransitionAlpha = 0;
  private transitioningDoor: DoorOption | null = null;
  public bannerText = '';
  public bannerTimer = 0;
  public roomVersion = 1;
  public endlessVictoryTriggered = false;

  private snapshotTimer = 0;
  private guestInputTimer = 0;

  public records: SaveRecords = {
    bestScore: 0,
    bestFloor: 1,
    winsByWeapon: { wand: 0, scattergun: 0, lance: 0 },
    fastestClearSec: null,
    unlockedAscension: 0,
  };

  public readonly input: InputState = defaultInput();

  private onModeChange?: (mode: ScreenMode) => void;
  public net?: NetClient;

  constructor(public readonly sound: SoundEngine, onModeChange?: (mode: ScreenMode) => void) {
    this.onModeChange = onModeChange;
    this.loadRecords();
    this.loadRoom(1, 0, 'combat', true);
  }

  public get player(): Player {
    return this.players.find((p) => p.id === this.localPlayerId) ?? this.players[0];
  }

  public get draftChoices(): UpgradeDef[] {
    return this.player.draftChoices;
  }

  public get shrineOptions(): ShrineOption[] {
    return this.buildShrineOptionsFor(this.player);
  }

  public attachNet(net: NetClient): void {
    this.net = net;

    net.onRoomJoined = (data) => {
      this.role = data.isHost ? 'host' : 'guest';
      this.localPlayerId = data.playerId;
      this.roomCode = data.code;
      this.lobbyMembers = data.members;
      this.selectedAscension = data.ascensionLevel;
      this.lobbyError = '';
      this.setMode('lobby');
    };

    net.onLobbyUpdate = (data) => {
      this.roomCode = data.code;
      this.lobbyMembers = data.members;
      this.selectedAscension = data.ascensionLevel;
      if (this.mode === 'lobby') {
        this.onModeChange?.('lobby');
      }
    };

    net.onRoomError = (message) => {
      this.lobbyError = message;
      this.onModeChange?.(this.mode);
    };

    net.onRunStarted = (data) => {
      this.lobbyMembers = data.members;
      this.selectedAscension = data.ascensionLevel;
      if (this.role === 'host') {
        this.startCoopRun(data.members, data.ascensionLevel);
      } else {
        this.initGuestRun(data.members, data.ascensionLevel);
      }
    };

    net.onGuestInput = (fromPlayerId, guestInput) => {
      if (this.role !== 'host') return;
      const target = this.players.find((p) => p.id === fromPlayerId);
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
      if (guestInput.interactPressed) target.input.interactPressed = true;
    };

    net.onGuestAction = (fromPlayerId, action) => {
      if (this.role !== 'host') return;
      this.handlePlayerAction(fromPlayerId, action);
    };

    net.onGuestLeft = (playerId) => {
      if (this.role !== 'host') return;
      const idx = this.players.findIndex((p) => p.id === playerId);
      if (idx !== -1) {
        const left = this.players[idx];
        this.spawnFloatingText(left.x, left.y - 12, `${left.name} LEFT`, PALETTE.CRIMSON);
        this.players.splice(idx, 1);
        this.checkDraftCompletion();
        this.checkPartyWipe();
      }
    };

    net.onHostState = (snap) => {
      if (this.role !== 'guest') return;
      this.applySnapshot(snap);
    };

    net.onHostEvent = (event) => {
      if (this.role !== 'guest') return;
      if (event.type === 'sfx') {
        this.playSfxByName(event.name);
      } else if (event.type === 'banner') {
        this.showBanner(event.text, event.duration);
      }
    };

    net.onHostLeft = () => {
      if (this.role === 'guest') {
        this.lobbyError = 'Host disconnected.';
        this.returnToTitle();
      }
    };
  }

  private emitSfx(name: keyof SoundEngine): void {
    const fn = this.sound[name];
    if (typeof fn === 'function') {
      (fn as () => void).call(this.sound);
    }
    if (this.role === 'host' && this.net?.isConnected()) {
      this.net.sendHostEvent({ type: 'sfx', name: String(name) });
    }
  }

  private playSfxByName(name: string): void {
    const fn = (this.sound as unknown as Record<string, unknown>)[name];
    if (typeof fn === 'function') {
      (fn as () => void).call(this.sound);
    }
  }

  private setMode(next: ScreenMode): void {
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

  private loadRecords(): void {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SaveRecords>;
        this.records = {
          bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
          bestFloor: typeof parsed.bestFloor === 'number' ? parsed.bestFloor : 1,
          winsByWeapon: {
            wand: parsed.winsByWeapon?.wand ?? 0,
            scattergun: parsed.winsByWeapon?.scattergun ?? 0,
            lance: parsed.winsByWeapon?.lance ?? 0,
          },
          fastestClearSec:
            typeof parsed.fastestClearSec === 'number' ? parsed.fastestClearSec : null,
          unlockedAscension:
            typeof parsed.unlockedAscension === 'number' ? parsed.unlockedAscension : 0,
        };
      }
    } catch {
      // Ignore storage errors
    }
  }

  private saveRecords(wonRun = false): void {
    if (this.role === 'guest') return;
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

    try {
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.records));
    } catch {
      // Ignore storage errors
    }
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
    if (!this.net) return;
    this.sound.unlock();
    this.lobbyError = '';
    try {
      await this.net.hostRoom(this.selectedWeapon, this.selectedAscension);
    } catch (err) {
      this.lobbyError = err instanceof Error ? err.message : 'Failed to host room.';
      this.onModeChange?.(this.mode);
    }
  }

  public async joinLobby(code: string): Promise<void> {
    if (!this.net) return;
    const cleaned = code.trim().toUpperCase();
    if (cleaned.length < 4) {
      this.lobbyError = 'Enter a 4-character room code.';
      this.onModeChange?.(this.mode);
      return;
    }
    this.sound.unlock();
    this.lobbyError = '';
    try {
      await this.net.joinRoom(cleaned, this.selectedWeapon);
    } catch (err) {
      this.lobbyError = err instanceof Error ? err.message : 'Failed to join room.';
      this.onModeChange?.(this.mode);
    }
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
    this.loadRoom(1, 0, 'combat', false);
    this.showBanner(`FLOOR 1 · ${this.room.biomeName.toUpperCase()}`, 2.0);
    this.setMode('playing');
  }

  private startCoopRun(members: LobbyMember[], ascension: number): void {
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

  private initGuestRun(members: LobbyMember[], ascension: number): void {
    this.role = 'guest';
    this.players = members.map((m) =>
      createInitialPlayer(m.playerId, m.slot, m.name, m.weaponId, ascension)
    );
    this.resetRunState();
    this.loadRoom(1, 0, 'combat', true);
    this.setMode('playing');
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
        this.syncLocalModalToScreenMode();
      }
      return;
    }

    if (this.role !== 'solo') {
      // In co-op, P/Esc toggles local Pause overlay without freezing teammates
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

  private handlePlayerAction(playerId: string, action: ClientAction): void {
    const p = this.players.find((pl) => pl.id === playerId);
    if (!p) return;

    if (action.type === 'request_restart') {
      if (this.mode === 'gameover' || this.mode === 'victory') {
        this.startNewRun();
      }
      return;
    }

    if (action.type === 'close_local_modal') {
      p.localModal = 'none';
      if (p.id === this.localPlayerId) {
        this.syncLocalModalToScreenMode();
      }
      this.pushSnapshotNow();
      return;
    }

    if (action.type === 'pick_upgrade') {
      if (this.mode !== 'draft' || p.draftReady) return;
      const choice = p.draftChoices[action.index];
      if (!choice) return;
      this.grantRelic(p, choice);
      p.draftChoices = [];
      p.draftReady = true;
      this.emitSfx('pickupHeart');
      this.spawnFloatingText(p.x, p.y - 14, choice.name.toUpperCase(), PALETTE.EMBER_BRIGHT);
      this.checkDraftCompletion();
      this.pushSnapshotNow();
      return;
    }

    if (action.type === 'reroll_draft') {
      if (this.mode !== 'draft' || p.draftReady) return;
      if (p.rerolls > 0) p.rerolls -= 1;
      else if (p.gold >= 15) p.gold -= 15;
      else return;
      this.emitSfx('buyItem');
      p.draftChoices = rollUpgradeChoices(p, 3, this.draftIncludesCursed);
      if (p.id === this.localPlayerId) {
        this.onModeChange?.('draft');
      }
      this.pushSnapshotNow();
      return;
    }

    if (action.type === 'buy_merchant') {
      const item = p.merchantItems[action.index];
      if (!item || item.sold || p.gold < item.cost) return;
      p.gold -= item.cost;
      item.sold = true;
      this.emitSfx('buyItem');

      if (item.kind === 'heal') {
        p.hp = Math.min(p.maxHp, p.hp + 4);
        this.spawnFloatingText(p.x, p.y - 14, '+4 HP', PALETTE.SLIME);
      } else if (item.kind === 'max_hp') {
        p.maxHp += 2;
        p.hp = Math.min(p.maxHp, p.hp + 2);
        p.rerolls += 1;
        this.spawnFloatingText(p.x, p.y - 14, '+2 MAX HP', PALETTE.GOLD);
      } else if (item.kind === 'relic' && item.upgradeId) {
        const def = getUpgradeById(item.upgradeId);
        if (def) {
          this.grantRelic(p, def);
          this.spawnFloatingText(p.x, p.y - 14, def.name.toUpperCase(), PALETTE.EMBER_BRIGHT);
        }
      }
      if (p.id === this.localPlayerId) {
        this.onModeChange?.('merchant');
      }
      this.pushSnapshotNow();
      return;
    }

    if (action.type === 'choose_shrine') {
      if (p.shrineUsed) return;
      const opts = this.buildShrineOptionsFor(p);
      const opt = opts[action.index];
      if (!opt || !opt.affordable) return;
      opt.apply(p);
      p.shrineUsed = true;
      p.localModal = 'none';
      if (this.players.every((pl) => pl.shrineUsed)) {
        this.room.shrineUsed = true;
        const shrineProp = this.props.find((pr) => pr.kind === 'shrine');
        if (shrineProp) shrineProp.used = true;
      }
      this.emitSfx('levelUp');
      this.spawnBurst(p.x, p.y, 16, PALETTE.CYAN, 85);
      if (p.id === this.localPlayerId) {
        this.setMode('playing');
      }
      this.pushSnapshotNow();
    }
  }

  private checkDraftCompletion(): void {
    if (this.mode !== 'draft') return;
    if (this.players.every((pl) => pl.draftReady)) {
      this.setMode('playing');
    } else if (this.player.draftReady) {
      this.onModeChange?.('draft');
    }
  }

  private grantRelic(p: Player, choice: UpgradeDef): void {
    choice.apply(p);
    p.relics[choice.id] = (p.relics[choice.id] ?? 0) + 1;
    if (!p.relicOrder.includes(choice.id)) {
      p.relicOrder.push(choice.id);
    }
  }

  private buildShrineOptionsFor(p: Player): ShrineOption[] {
    return [
      {
        id: 'blood_boon',
        name: 'Ember Tithe',
        costLabel: 'Costs 2 HP',
        desc: 'Receive a random Relic and +1 Reroll.',
        icon: 'cursed_flame',
        affordable: p.hp > 2,
        apply: (pl) => {
          pl.hp = Math.max(1, pl.hp - 2);
          pl.rerolls += 1;
          const picks = rollUpgradeChoices(pl, 1, true);
          if (picks[0]) {
            this.grantRelic(pl, picks[0]);
            this.spawnFloatingText(pl.x, pl.y - 14, picks[0].name.toUpperCase(), PALETTE.EMBER_BRIGHT);
          }
        },
      },
      {
        id: 'gold_blessing',
        name: 'Gilded Candle',
        costLabel: 'Costs 12 Gold',
        desc: 'Gain +2 Max HP & full Heal.',
        icon: 'vital_vessel',
        affordable: p.gold >= 12,
        apply: (pl) => {
          pl.gold -= 12;
          pl.maxHp += 2;
          pl.hp = pl.maxHp;
          this.spawnFloatingText(pl.x, pl.y - 14, 'RESTORED!', PALETTE.SLIME);
        },
      },
      {
        id: 'free_spark',
        name: 'Kindled Grace',
        costLabel: 'Free Blessing',
        desc: 'Heal 2 HP and gain +15 Gold.',
        icon: 'ember_siphon',
        affordable: true,
        apply: (pl) => {
          pl.hp = Math.min(pl.maxHp, pl.hp + 2);
          pl.gold += 15;
          this.spawnFloatingText(pl.x, pl.y - 14, '+2 HP · +15G', PALETTE.GOLD);
        },
      },
    ];
  }

  private syncLocalModalToScreenMode(): void {
    const local = this.player;
    if (local.localModal === 'merchant') this.setMode('merchant');
    else if (local.localModal === 'shrine') this.setMode('shrine');
    else if (this.mode === 'merchant' || this.mode === 'shrine') this.setMode('playing');
  }

  private showBanner(text: string, duration = 1.8): void {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  private loadRoom(
    floor: number,
    roomIndex: number,
    roomType: RoomType,
    isTitlePreview: boolean
  ): void {
    const lead = this.players[0];
    const generated = generateRoom(
      floor,
      roomIndex,
      roomType,
      lead,
      lead.ascensionLevel,
      this.players.length,
      isTitlePreview
    );
    this.room = generated.room;
    this.props = generated.props;
    this.enemies = isTitlePreview ? [] : generated.enemies;
    this.projectiles = [];
    this.particles = [];
    this.ambientParticles = [];
    this.muzzleFlashes = [];
    this.floatingTexts = [];
    this.lightningArcs = [];
    this.flareRings = [];
    this.pickups = [];
    this.decals = [];
    this.nearbyInteractable = null;
    this.hoveredDoor = null;
    this.doorVoteCounts = [0, 0];
    this.doorVoteTimers = [0, 0];

    for (let i = 0; i < 24; i++) {
      this.spawnAmbientMote(true);
    }

    const count = this.players.length;
    this.players.forEach((p, idx) => {
      const sp = isTitlePreview
        ? { x: WORLD_W / 2, y: WORLD_H / 2 + 44 }
        : getSpawnPosForSlot(idx, count);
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
      p.heat = p.stats.cursedStartHeat;
      p.afterimages = [];
      p.localModal = 'none';
      p.shrineUsed = false;
      p.merchantItems =
        this.room.roomType === 'merchant' ? rollMerchantInventory(p, floor) : [];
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
      this.camX = clamp(local.x - CANVAS_W / 2, 0, WORLD_W - CANVAS_W);
      this.camY = clamp(local.y - CANVAS_H / 2, 0, WORLD_H - CANVAS_H);
    }

    this.roomVersion++;

    if (!isTitlePreview && this.role !== 'guest') {
      this.syncMusicTrack();
      if (this.room.isBossRoom) {
        this.emitSfx('bossRoar');
        this.showBanner(this.room.bossName.toUpperCase(), 2.3);
        this.addShake(0.28, 3);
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
    const dt = Math.max(0, Math.min(rawDt, 0.05));
    this.time += dt;

    if (
      this.mode === 'title' ||
      this.mode === 'heroes' ||
      this.mode === 'coop' ||
      this.mode === 'records' ||
      this.mode === 'lobby'
    ) {
      const targetCamX = Math.round(WORLD_W / 2 - CANVAS_W / 2);
      const targetCamY = Math.round(WORLD_H / 2 - CANVAS_H / 2);
      this.camX += (targetCamX - this.camX) * Math.min(1, dt * 6);
      this.camY += (targetCamY - this.camY) * Math.min(1, dt * 6);
      this.updateTitleAmbient(dt);
      this.updateAmbientMotes(dt);
      return;
    }

    // Guest client mode: send input & interpolate visuals without running authoritative sim
    if (this.role === 'guest') {
      this.updateGuestClient(dt);
      return;
    }

    if (this.mode !== 'playing' && this.role === 'solo') {
      return;
    }

    // In co-op, simulation keeps running even while a player looks at Merchant/Shrine/Paused,
    // except during party-wide Draft, Victory, or Gameover
    if (this.mode === 'draft' || this.mode === 'victory' || this.mode === 'gameover') {
      if (this.role === 'host') this.tickSnapshotBroadcast(dt);
      return;
    }

    this.updateCameraSway(dt);
    // Compute world mouse coordinates from screen mouse + live camera before copying to P1
    this.input.mouseX = clamp((this.input.mouseScreenX ?? CANVAS_W / 2) + this.camX, 0, WORLD_W);
    this.input.mouseY = clamp((this.input.mouseScreenY ?? CANVAS_H / 2) + this.camY, 0, WORLD_H);

    // Copy local host input onto player 1
    this.syncLocalInputToPlayer(this.players[0]);

    for (const p of this.players) {
      p.runTime += dt;
    }

    this.updateCameraSway(dt);

    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      this.updateParticles(dt * 0.35);
      this.updateMuzzleFlashes(dt);
      this.updateFlareRings(dt);
      if (this.role === 'host') this.tickSnapshotBroadcast(dt);
      return;
    }

    if (this.transitioningDoor) {
      this.roomTransitionAlpha += dt * 4.5;
      if (this.roomTransitionAlpha >= 1) {
        this.advanceToDoor(this.transitioningDoor);
      }
      if (this.role === 'host') this.tickSnapshotBroadcast(dt);
      return;
    } else if (this.roomTransitionAlpha > 0) {
      this.roomTransitionAlpha = Math.max(0, this.roomTransitionAlpha - dt * 4.5);
    }

    for (const p of this.players) {
      this.updatePlayer(p, dt);
    }
    this.updateRevives(dt);
    this.updateHazards(dt);
    this.updateTorches(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updatePickups(dt);
    this.updateParticles(dt);
    this.updateAmbientMotes(dt);
    this.updateMuzzleFlashes(dt);
    this.updateFloatingTexts(dt);
    this.updateLightningArcs(dt);
    this.updateFlareRings(dt);
    this.checkRoomClearAndDoors(dt);

    if (this.role === 'host') {
      this.tickSnapshotBroadcast(dt);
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
    if (this.input.interactPressed) {
      p.input.interactPressed = true;
      this.input.interactPressed = false;
    }
  }

  private updateCameraSway(dt: number): void {
    const local = this.player;
    const msx = this.input.mouseScreenX ?? CANVAS_W / 2;
    const msy = this.input.mouseScreenY ?? CANVAS_H / 2;
    const aimOffsetX = clamp(((msx - CANVAS_W / 2) / (CANVAS_W / 2)) * 24, -24, 24);
    const aimOffsetY = clamp(((msy - CANVAS_H / 2) / (CANVAS_H / 2)) * 16, -16, 16);
    const targetX = clamp(local.x - CANVAS_W / 2 + aimOffsetX, 0, Math.max(0, WORLD_W - CANVAS_W));
    const targetY = clamp(local.y - CANVAS_H / 2 + aimOffsetY, 0, Math.max(0, WORLD_H - CANVAS_H));
    const lerpT = Math.min(1, dt * 9);
    this.camX += (targetX - this.camX) * lerpT;
    this.camY += (targetY - this.camY) * lerpT;
  }

  private updateGuestClient(dt: number): void {
    this.updateCameraSway(dt);
    this.input.mouseX = clamp((this.input.mouseScreenX ?? CANVAS_W / 2) + this.camX, 0, WORLD_W);
    this.input.mouseY = clamp((this.input.mouseScreenY ?? CANVAS_H / 2) + this.camY, 0, WORLD_H);
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    // Send local guest input at 30Hz or immediately on discrete action
    const hasDiscrete =
      this.input.dashPressed || this.input.flarePressed || this.input.interactPressed;
    this.guestInputTimer -= dt;
    if (hasDiscrete || this.guestInputTimer <= 0) {
      this.guestInputTimer = 1 / 30;
      const sendPayload: InputState = { ...this.input };
      this.input.dashPressed = false;
      this.input.flarePressed = false;
      this.input.interactPressed = false;
      this.net?.sendGuestInput(sendPayload);
    }
  }

  private updateTitleAmbient(dt: number): void {
    this.player.animTime += dt;
    if (Math.random() < dt * 14) {
      this.particles.push({
        x: WORLD_W / 2 + (Math.random() - 0.5) * 8,
        y: WORLD_H / 2 - 6,
        vx: (Math.random() - 0.5) * 16,
        vy: -18 - Math.random() * 20,
        size: 1.5,
        color: Math.random() < 0.5 ? PALETTE.EMBER : PALETTE.EMBER_BRIGHT,
        life: 0.65,
        maxLife: 0.65,
        kind: 'spark',
      });
    }
    if (Math.random() < dt * 10) {
      const torches = this.props.filter((p) => p.kind === 'torch' && p.lit);
      if (torches.length > 0) {
        const t = torches[Math.floor(Math.random() * torches.length)];
        this.particles.push({
          x: t.x + (Math.random() - 0.5) * 4,
          y: t.y - 3,
          vx: (Math.random() - 0.5) * 14,
          vy: -16 - Math.random() * 18,
          size: 1.5,
          color: Math.random() < 0.5 ? PALETTE.EMBER : PALETTE.EMBER_BRIGHT,
          life: 0.65,
          maxLife: 0.65,
          kind: 'spark',
        });
      }
    }
    this.updateParticles(dt);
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
        `FLOOR ${nextFloor} · ${this.room.biomeName.toUpperCase()} (${nextIndex + 1}/4)`,
        1.6
      );
    }
    this.pushSnapshotNow();
  }

  private updatePlayer(p: Player, dt: number): void {
    p.animTime += dt;
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.flashTimer > 0) p.flashTimer = Math.max(0, p.flashTimer - dt);
    if (p.fireTimer > 0) p.fireTimer = Math.max(0, p.fireTimer - dt);
    if (p.recoilTimer > 0) p.recoilTimer = Math.max(0, p.recoilTimer - dt);
    if (p.hurtVignetteTimer > 0) p.hurtVignetteTimer = Math.max(0, p.hurtVignetteTimer - dt);
    if (p.burnoutFlashTimer > 0) p.burnoutFlashTimer = Math.max(0, p.burnoutFlashTimer - dt);
    if (p.hazardCooldown > 0) p.hazardCooldown = Math.max(0, p.hazardCooldown - dt);

    // Update flowing cape history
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

    if (p.downed) {
      p.vx = 0;
      p.vy = 0;
      p.moving = false;
      p.input.dashPressed = false;
      p.input.flarePressed = false;
      p.input.interactPressed = false;
      return;
    }

    const lightPoolR = 52 * p.stats.lightRadiusMult;
    p.inLightPool = this.props.some(
      (pr) => pr.kind === 'torch' && pr.lit && Math.hypot(pr.x - p.x, pr.y - p.y) <= lightPoolR
    );

    // Check nearby interactive Merchant or Shrine for local player hint & E interaction
    let nearProp: Prop | null = null;
    for (const prop of this.props) {
      const canUse =
        prop.kind === 'merchant' || (prop.kind === 'shrine' && !p.shrineUsed && !prop.used);
      if (canUse && Math.hypot(prop.x - p.x, prop.y - p.y) < 34) {
        nearProp = prop;
        break;
      }
    }
    if (p.id === this.localPlayerId) {
      this.nearbyInteractable = nearProp;
    }

    if (p.input.interactPressed) {
      p.input.interactPressed = false;
      if (nearProp) {
        if (nearProp.kind === 'merchant') {
          p.localModal = p.localModal === 'merchant' ? 'none' : 'merchant';
          if (p.id === this.localPlayerId) this.syncLocalModalToScreenMode();
          this.pushSnapshotNow();
          return;
        }
        if (nearProp.kind === 'shrine' && !p.shrineUsed) {
          p.localModal = p.localModal === 'shrine' ? 'none' : 'shrine';
          if (p.id === this.localPlayerId) this.syncLocalModalToScreenMode();
          this.pushSnapshotNow();
          return;
        }
      } else if (p.localModal === 'none') {
        this.tryTriggerFlareNova(p);
      }
    }

    if (p.input.flarePressed) {
      p.input.flarePressed = false;
      if (p.localModal === 'none') {
        this.tryTriggerFlareNova(p);
      }
    }

    if (p.localModal !== 'none') {
      p.vx = 0;
      p.vy = 0;
      p.moving = false;
      return;
    }

    // Heat & Burnout
    if (p.burnoutTimer > 0) {
      p.burnoutTimer = Math.max(0, p.burnoutTimer - dt);
      p.heat = Math.max(0, p.heat - 55 * dt);
      p.inOverdrive = false;
    } else {
      if (p.heatCoolDelay > 0) {
        p.heatCoolDelay = Math.max(0, p.heatCoolDelay - dt);
      } else if (p.heat > 0) {
        p.heat = Math.max(0, p.heat - p.stats.heatCoolRate * dt);
      }
      p.inOverdrive = p.heat >= p.stats.overdriveMin;
    }

    // Dash charges
    if (p.dashCharges < p.maxDashCharges) {
      p.dashCooldownTimer += dt;
      if (p.dashCooldownTimer >= p.stats.dashCooldown) {
        p.dashCooldownTimer = 0;
        p.dashCharges += 1;
      }
    }

    // Aim angle
    p.aimAngle = Math.atan2(p.input.mouseY - p.y, p.input.mouseX - p.x);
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
      if (p.dashCharges > 0 && p.dashTimer <= 0) {
        p.dashCharges -= 1;
        p.dashTimer = 0.15;
        p.invulnTimer = Math.max(p.invulnTimer, 0.19);
        p.heat = Math.max(0, p.heat - 10);
        if (len > 0) {
          p.dashDirX = ix;
          p.dashDirY = iy;
        } else {
          p.dashDirX = Math.cos(p.aimAngle);
          p.dashDirY = Math.sin(p.aimAngle);
        }
        this.emitSfx('dash');
        this.spawnBurst(p.x, p.y, 10, PALETTE.CYAN, 65);
        this.kindleNearbyTorches(p.x, p.y, p.stats.ashVeil ? 54 : 26);
        if (p.stats.dashNova) {
          this.triggerDashNova(p);
        }
      }
    }

    const duskSpeedBoost = !p.inLightPool ? 1 + p.stats.duskSpeedBonus : 1;
    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      const dashSpeed = 315;
      p.vx = p.dashDirX * dashSpeed;
      p.vy = p.dashDirY * dashSpeed;
      p.moving = true;
      p.afterimages.push({ x: p.x, y: p.y, alpha: 0.75, facing: p.facing });
      this.kindleNearbyTorches(p.x, p.y, p.stats.ashVeil ? 52 : 24);
    } else {
      p.vx = ix * p.stats.moveSpeed * duskSpeedBoost;
      p.vy = iy * p.stats.moveSpeed * duskSpeedBoost;
      p.moving = len > 0;
    }

    if (p.moving) {
      p.stepDustTimer -= dt;
      if (p.stepDustTimer <= 0) {
        p.stepDustTimer = p.dashTimer > 0 ? 0.04 : 0.16;
        this.particles.push({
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
    this.moveCircleWithCollisions(p, p.vx * dt, p.vy * dt, !this.room.gateLocked, canVaultChasm);

    const curCol = clamp(Math.floor(p.x / TILE_SIZE), 0, ROOM_COLS - 1);
    const curRow = clamp(Math.floor(p.y / TILE_SIZE), 0, ROOM_ROWS - 1);
    const standingTile = this.room.tiles[curRow]?.[curCol] ?? 'floor';
    if (!canVaultChasm) {
      if (standingTile === 'chasm') {
        p.x = p.lastSafeX;
        p.y = p.lastSafeY;
        this.spawnBurst(p.x, p.y, 10, PALETTE.VIOLET, 70);
        this.damagePlayer(p, 1, p.x, p.y);
      } else if (standingTile !== 'wall' && standingTile !== 'pillar') {
        p.lastSafeX = p.x;
        p.lastSafeY = p.y;
      }
    }

    if (p.dashTimer > 0) {
      for (let i = this.props.length - 1; i >= 0; i--) {
        const prop = this.props[i];
        if (!prop.destructible) continue;
        if (Math.hypot(prop.x - p.x, prop.y - p.y) < prop.radius + p.radius + 4) {
          this.destroyProp(i, p);
        }
      }
    }

    if (p.input.firing && p.fireTimer <= 0) {
      this.firePlayerVolley(p);
      const cadenceMult = p.burnoutTimer > 0 ? 0.5 : 1;
      p.fireTimer = 1 / (p.stats.fireRate * cadenceMult);
    }
  }

  private updateRevives(dt: number): void {
    if (this.players.length <= 1) return;
    for (const downed of this.players) {
      if (!downed.downed) continue;
      const healerNear = this.players.some(
        (ally) => !ally.downed && Math.hypot(ally.x - downed.x, ally.y - downed.y) <= 28
      );
      if (healerNear) {
        downed.reviveProgress += dt / 2.2;
        if (downed.reviveProgress >= 1) {
          this.revivePlayer(downed);
        }
      } else {
        downed.reviveProgress = Math.max(0, downed.reviveProgress - dt * 0.15);
      }
    }
  }

  private revivePlayer(p: Player): void {
    p.downed = false;
    p.reviveProgress = 0;
    p.hp = Math.max(2, Math.ceil(p.maxHp * 0.5));
    p.invulnTimer = 1.6;
    p.heat = 0;
    p.burnoutTimer = 0;
    this.emitSfx('pickupHeart');
    this.spawnBurst(p.x, p.y, 18, PALETTE.CYAN, 95);
    this.spawnFloatingText(p.x, p.y - 14, 'REVIVED!', PALETTE.CYAN);
  }

  private tryTriggerFlareNova(p: Player): void {
    if (p.burnoutTimer > 0 || p.heat < 25) {
      if (p.heat < 25 && p.burnoutTimer <= 0 && !this.room.cleared) {
        this.spawnFloatingText(p.x, p.y - 12, 'NEED 25% HEAT', PALETTE.BONE_SHADE);
      }
      return;
    }

    const heatRatio = clamp(p.heat / 100, 0.25, 1);
    const radius = (52 + heatRatio * 42) * p.stats.flareRadius;
    const dmg = Math.round(p.stats.damage * (1.5 + heatRatio * 1.4) * p.stats.cursedDamageMult);

    p.heat = 0;
    p.inOverdrive = false;
    this.emitSfx('flareNova');
    this.hitStopTimer = 0.04;
    this.addShake(0.22, 3.2);

    this.flareRings.push({
      x: p.x,
      y: p.y,
      maxRadius: radius,
      life: 0.28,
      maxLife: 0.28,
      color: p.stats.flareFreeze ? PALETTE.CYAN : PALETTE.EMBER_BRIGHT,
    });
    this.spawnBurst(p.x, p.y, 24, p.stats.flareFreeze ? PALETTE.CYAN : PALETTE.EMBER_BRIGHT, 140);
    for (let s = 0; s < 10; s++) {
      const ang = Math.random() * Math.PI * 2;
      this.particles.push({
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
    this.decals.push({ x: p.x, y: p.y, radius: 18, color: PALETTE.EMBER_DARK, alpha: 0.35 });

    this.kindleNearbyTorches(p.x, p.y, radius + 14);

    // Flare Nova boosts downed ally revive progress!
    for (const ally of this.players) {
      if (ally.downed && Math.hypot(ally.x - p.x, ally.y - p.y) <= radius + 12) {
        ally.reviveProgress += 0.5;
        if (ally.reviveProgress >= 1) {
          this.revivePlayer(ally);
        }
      }
    }

    const clearR = radius * 0.68;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      if (proj.owner === 'enemy' && Math.hypot(proj.x - p.x, proj.y - p.y) <= clearR) {
        this.spawnBurst(proj.x, proj.y, 3, PALETTE.EMBER_BRIGHT, 45);
        this.projectiles.splice(i, 1);
      }
    }

    // Flare Nova detonates barrels in radius!
    for (let i = this.props.length - 1; i >= 0; i--) {
      const prop = this.props[i];
      if (prop.kind === 'barrel' && Math.hypot(prop.x - p.x, prop.y - p.y) <= radius + prop.radius) {
        this.destroyProp(i, p);
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      if (enemy.state === 'spawning') continue;
      if (Math.hypot(enemy.x - p.x, enemy.y - p.y) <= radius + enemy.radius) {
        if (p.stats.flareFreeze) {
          enemy.slowTimer = 3.0;
        }
        const ang = Math.atan2(enemy.y - p.y, enemy.x - p.x);
        this.damageEnemy(enemy, dmg, Math.cos(ang) * 190, Math.sin(ang) * 190, true, p);
      }
    }
  }

  private kindleNearbyTorches(x: number, y: number, radius: number): void {
    for (const prop of this.props) {
      if (prop.kind !== 'torch' || prop.lit) continue;
      if (Math.hypot(prop.x - x, prop.y - y) <= radius) {
        prop.lit = true;
        this.emitSfx('torchKindle');
        this.spawnBurst(prop.x, prop.y - 2, 8, PALETTE.EMBER_BRIGHT, 55);
      }
    }
  }

  private updateHazards(dt: number): void {
    for (const h of this.room.hazards) {
      h.timer -= dt;
      if (h.state === 'idle' && h.timer <= 0) {
        h.state = 'telegraph';
        h.timer = 0.75;
      } else if (h.state === 'telegraph' && h.timer <= 0) {
        h.state = 'active';
        h.timer = 0.65;
        this.emitSfx('trapTrigger');
      } else if (h.state === 'active' && h.timer <= 0) {
        h.state = 'idle';
        h.timer = 2.4;
      }

      if (h.state !== 'active') continue;

      // Friendly-fire trap damage to grounded players
      for (const pl of this.players) {
        if (pl.downed || pl.dashTimer > 0 || pl.hazardCooldown > 0) continue;
        if (Math.hypot(pl.x - h.x, pl.y - h.y) < 10) {
          pl.hazardCooldown = 0.65;
          this.damagePlayer(pl, 1, h.x, h.y);
        }
      }

      // Friendly-fire trap damage to enemies
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (e.state === 'spawning' || e.hazardCooldown > 0) continue;
        if (e.kind === 'imp' || e.kind === 'shade') continue;
        if (Math.hypot(e.x - h.x, e.y - h.y) < e.radius + 7) {
          e.hazardCooldown = 0.6;
          const ang = Math.atan2(e.y - h.y, e.x - h.x);
          this.damageEnemy(e, 16, Math.cos(ang) * 90, Math.sin(ang) * 90, false, this.players[0]);
        }
      }
    }
  }

  private updateTorches(dt: number): void {
    const turretOwner = this.players.find((pl) => pl.stats.torchTurret);
    for (const prop of this.props) {
      if (prop.kind !== 'torch' || !prop.lit) continue;

      if (Math.random() < dt * 4) {
        this.particles.push({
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

      if (turretOwner && !this.room.cleared) {
        prop.turretTimer = (prop.turretTimer ?? 1.2) - dt;
        if (prop.turretTimer <= 0) {
          prop.turretTimer = 1.55;
          const target = this.findNearestEnemy(prop.x, prop.y, 145, new Set());
          if (target) {
            const ang = Math.atan2(target.y - prop.y, target.x - prop.x);
            this.projectiles.push({
              id: allocId(),
              owner: 'player',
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

  private triggerDashNova(p: Player): void {
    const novaRadius = 48;
    const dmg = Math.round(p.stats.damage * 1.15 * p.stats.cursedDamageMult);
    this.spawnBurst(p.x, p.y, 18, PALETTE.EMBER, 110);
    this.decals.push({ x: p.x, y: p.y, radius: 14, color: PALETTE.EMBER_DARK, alpha: 0.35 });
    // Flare Nova detonates barrels in radius!
    for (let i = this.props.length - 1; i >= 0; i--) {
      const prop = this.props[i];
      if (prop.kind === 'barrel' && Math.hypot(prop.x - p.x, prop.y - p.y) <= novaRadius + prop.radius) {
        this.destroyProp(i, p);
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      if (enemy.state === 'spawning') continue;
      const dist = Math.hypot(enemy.x - p.x, enemy.y - p.y);
      if (dist <= novaRadius + enemy.radius) {
        const ang = Math.atan2(enemy.y - p.y, enemy.x - p.x);
        this.damageEnemy(enemy, dmg, Math.cos(ang) * 150, Math.sin(ang) * 150, false, p);
      }
    }
  }

  private firePlayerVolley(p: Player): void {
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
        this.emitSfx('burnout');
        this.addShake(0.18, 2.5);
        this.spawnBurst(p.x, p.y, 14, PALETTE.CRIMSON, 85);
        for (let s = 0; s < 6; s++) {
          this.particles.push({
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
        this.spawnFloatingText(p.x, p.y - 14, 'BURNOUT!', PALETTE.CRIMSON);
      }
    }
    p.recoilTimer = 0.12;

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
      this.projectiles.push({
        id: allocId(),
        owner: 'player',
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

    if (anyCrit) this.emitSfx('critShoot');
    else this.emitSfx('shoot');

    const mx = p.x + Math.cos(p.aimAngle) * 11;
    const my = p.y + Math.sin(p.aimAngle) * 11;
    const flashColor = isHomingShot ? PALETTE.CYAN : PALETTE.EMBER_BRIGHT;
    this.muzzleFlashes.push({
      x: mx,
      y: my,
      radius: p.weaponId === 'scattergun' ? 9 : 6,
      color: flashColor,
      life: 0.08,
      maxLife: 0.08,
    });
    this.spawnBurst(mx, my, 3, flashColor, 45);
  }

  private findNearestLivingPlayer(x: number, y: number): Player {
    let best: Player | null = null;
    let bestD = Infinity;
    for (const pl of this.players) {
      if (pl.downed) continue;
      const d = Math.hypot(pl.x - x, pl.y - y);
      if (d < bestD) {
        bestD = d;
        best = pl;
      }
    }
    return best ?? this.players[0];
  }

  private updateEnemies(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.animTime += dt;
      if (e.flashTimer > 0) e.flashTimer = Math.max(0, e.flashTimer - dt);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.hazardCooldown > 0) e.hazardCooldown = Math.max(0, e.hazardCooldown - dt);

      if (e.state === 'spawning') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'chase';
          e.stateTimer =
            e.kind === 'skeleton' || e.kind === 'imp' ? 1.0 + Math.random() * 0.6 : 1.4;
        }
        continue;
      }

      const target = this.findNearestLivingPlayer(e.x, e.y);
      const slowMult = e.slowTimer > 0 ? 0.5 : 1;
      const dx = target.x - e.x;
      const dy = target.y - e.y;
      const dist = Math.max(0.001, Math.hypot(dx, dy));
      const nx = dx / dist;
      const ny = dy / dist;
      if (nx < -0.05) e.facing = -1;
      else if (nx > 0.05) e.facing = 1;

      e.vx *= Math.pow(0.002, dt);
      e.vy *= Math.pow(0.002, dt);

      if (e.kind === 'slime' || e.kind === 'mini_slime') {
        const hopBoost = Math.sin(e.animTime * 7) > 0.2 ? 1.25 : 0.72;
        this.moveCircleWithCollisions(
          e,
          (nx * e.speed * hopBoost * slowMult + e.vx) * dt,
          (ny * e.speed * hopBoost * slowMult + e.vy) * dt,
          false
        );
      } else if (e.kind === 'imp') {
        if (e.state === 'chase') {
          e.stateTimer -= dt;
          const strafe = Math.sin(e.animTime * 4.5 + e.id) * 34;
          const approach = dist > 110 ? 0.85 : dist < 68 ? -0.6 : 0.2;
          const moveX = (nx * e.speed * approach * slowMult - ny * strafe * slowMult + e.vx) * dt;
          const moveY = (ny * e.speed * approach * slowMult + nx * strafe * slowMult + e.vy) * dt;
          this.moveCircleWithCollisions(e, moveX, moveY, false, true);
          if (e.stateTimer <= 0) {
            e.state = 'windup';
            e.stateTimer = 0.34;
            e.telegraphX = target.x;
            e.telegraphY = target.y;
          }
        } else if (e.state === 'windup') {
          e.stateTimer -= dt;
          this.moveCircleWithCollisions(e, e.vx * dt, e.vy * dt, false);
          if (e.stateTimer <= 0) {
            const ang = Math.atan2(target.y - e.y, target.x - e.x);
            this.spawnEnemyProjectile(e.x, e.y, ang, 148, 1, PALETTE.EMBER);
            e.state = 'chase';
            e.stateTimer = 1.35 + Math.random() * 0.5;
          }
        }
      } else if (e.kind === 'shade') {
        const litTorches = this.props.filter((pr) => pr.kind === 'torch' && pr.lit);
        let targetX = target.x;
        let targetY = target.y;
        let huntingTorch: Prop | null = null;
        if (litTorches.length > 0) {
          let bestD = Infinity;
          for (const t of litTorches) {
            const d = Math.hypot(t.x - e.x, t.y - e.y);
            if (d < bestD) {
              bestD = d;
              huntingTorch = t;
            }
          }
          if (huntingTorch) {
            targetX = huntingTorch.x;
            targetY = huntingTorch.y;
          }
        }
        const tdx = targetX - e.x;
        const tdy = targetY - e.y;
        const td = Math.max(0.001, Math.hypot(tdx, tdy));
        const inLight = this.props.some(
          (pr) => pr.kind === 'torch' && pr.lit && Math.hypot(pr.x - e.x, pr.y - e.y) < 44
        );
        const shadeMult = (inLight ? 0.9 : 1.35) * slowMult;
        this.moveCircleWithCollisions(
          e,
          ((tdx / td) * e.speed * shadeMult + e.vx) * dt,
          ((tdy / td) * e.speed * shadeMult + e.vy) * dt,
          false,
          true
        );
        if (huntingTorch && td < 14) {
          huntingTorch.lit = false;
          this.emitSfx('torchSnuff');
          this.spawnBurst(huntingTorch.x, huntingTorch.y, 10, PALETTE.VIOLET, 60);
        }
      } else if (e.kind === 'skeleton') {
        if (e.state === 'chase') {
          e.stateTimer -= dt;
          let moveFactor = 0;
          if (dist > 135) moveFactor = 1;
          else if (dist < 82) moveFactor = -0.8;
          this.moveCircleWithCollisions(
            e,
            (nx * e.speed * moveFactor * slowMult + e.vx) * dt,
            (ny * e.speed * moveFactor * slowMult + e.vy) * dt,
            false
          );
          if (e.stateTimer <= 0) {
            e.state = 'windup';
            e.stateTimer = e.telegraphDuration;
            e.telegraphX = target.x;
            e.telegraphY = target.y;
          }
        } else if (e.state === 'windup') {
          e.stateTimer -= dt;
          this.moveCircleWithCollisions(e, e.vx * dt, e.vy * dt, false);
          if (e.stateTimer <= 0) {
            const ang = Math.atan2(target.y - e.y, target.x - e.x);
            this.spawnEnemyProjectile(e.x, e.y, ang, 138, 1, PALETTE.CRIMSON);
            e.state = 'chase';
            e.stateTimer = 1.6 + Math.random() * 0.6;
          }
        }
      } else if (e.kind === 'brute') {
        if (e.state === 'chase') {
          e.stateTimer -= dt;
          this.moveCircleWithCollisions(
            e,
            (nx * e.speed * slowMult + e.vx) * dt,
            (ny * e.speed * slowMult + e.vy) * dt,
            false
          );
          if (e.stateTimer <= 0 && dist < 170) {
            e.state = 'windup';
            e.stateTimer = e.telegraphDuration;
            e.chargeDirX = nx;
            e.chargeDirY = ny;
            e.telegraphX = e.x + nx * 95;
            e.telegraphY = e.y + ny * 95;
          }
        } else if (e.state === 'windup') {
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            e.state = 'attack';
            e.stateTimer = 0.34;
          }
        } else if (e.state === 'attack') {
          e.stateTimer -= dt;
          const chargeSpeed = 195 * slowMult;
          this.moveCircleWithCollisions(
            e,
            e.chargeDirX * chargeSpeed * dt,
            e.chargeDirY * chargeSpeed * dt,
            false
          );
          if (e.stateTimer <= 0) {
            e.state = 'recover';
            e.stateTimer = 0.55;
          }
        } else if (e.state === 'recover') {
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            e.state = 'chase';
            e.stateTimer = 1.6;
          }
        }
      } else if (e.kind === 'boss') {
        this.updateBoss(e, dt, target, nx, ny, slowMult);
      }

      for (let j = i - 1; j >= 0; j--) {
        const other = this.enemies[j];
        if (other.state === 'spawning') continue;
        const sdx = e.x - other.x;
        const sdy = e.y - other.y;
        const minSep = e.radius + other.radius;
        const sdist = Math.hypot(sdx, sdy);
        if (sdist > 0.01 && sdist < minSep) {
          const push = (minSep - sdist) * 0.5;
          const sx = (sdx / sdist) * push;
          const sy = (sdy / sdist) * push;
          this.moveCircleWithCollisions(e, sx, sy, false);
          this.moveCircleWithCollisions(other, -sx, -sy, false);
        }
      }

      for (const pl of this.players) {
        if (
          !pl.downed &&
          pl.invulnTimer <= 0 &&
          Math.hypot(pl.x - e.x, pl.y - e.y) < pl.radius + e.radius - 1
        ) {
          this.damagePlayer(pl, e.damage, e.x, e.y);
        }
      }
    }
  }

  private updateBoss(
    boss: Enemy,
    dt: number,
    target: Player,
    nx: number,
    ny: number,
    slowMult: number
  ): void {
    const enraged = boss.hp <= boss.maxHp * 0.5;
    if (enraged && boss.bossPhase === 1) {
      boss.bossPhase = 2;
      this.emitSfx('bossRoar');
      this.spawnBurst(boss.x, boss.y, 24, PALETTE.EMBER_BRIGHT, 120);
      this.spawnFloatingText(boss.x, boss.y - 18, 'ENRAGED!', PALETTE.CRIMSON);
    }

    const variant = boss.bossVariant ?? 'warden';

    if (boss.state === 'chase') {
      boss.stateTimer -= dt;
      const spd = boss.speed * (enraged ? 1.25 : 1) * slowMult;
      this.moveCircleWithCollisions(boss, (nx * spd + boss.vx) * dt, (ny * spd + boss.vy) * dt, false);
      if (boss.stateTimer <= 0) {
        boss.state = 'windup';
        boss.stateTimer = enraged ? 0.48 : 0.62;
        boss.chargeDirX = nx;
        boss.chargeDirY = ny;
        boss.telegraphX = boss.x + nx * 120;
        boss.telegraphY = boss.y + ny * 120;
      }
    } else if (boss.state === 'windup') {
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        const pattern = boss.bossPatternIndex % 3;
        boss.bossPatternIndex += 1;

        if (variant === 'warden') {
          if (pattern === 0) {
            const count = enraged ? 12 : 8;
            const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
            for (let k = 0; k < count; k++) {
              this.spawnEnemyProjectile(
                boss.x,
                boss.y,
                baseAng + (k / count) * Math.PI * 2,
                122,
                1,
                PALETTE.EMBER
              );
            }
            boss.state = 'recover';
            boss.stateTimer = enraged ? 0.55 : 0.78;
          } else if (pattern === 1) {
            const count = enraged ? 5 : 3;
            const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
            for (let k = 0; k < count; k++) {
              const offset = k - (count - 1) / 2;
              this.spawnEnemyProjectile(
                boss.x,
                boss.y,
                baseAng + offset * 0.22,
                152,
                1,
                PALETTE.CRIMSON
              );
            }
            boss.state = 'recover';
            boss.stateTimer = enraged ? 0.48 : 0.7;
          } else {
            boss.state = 'attack';
            boss.stateTimer = 0.4;
          }
        } else if (variant === 'shade') {
          if (pattern === 0) {
            this.spawnBurst(boss.x, boss.y, 12, PALETTE.VIOLET, 80);
            const litTorch = this.props.find((pr) => pr.kind === 'torch' && pr.lit);
            if (litTorch) {
              boss.x = clamp(litTorch.x, 42, WORLD_W - 42);
              boss.y = clamp(litTorch.y + 18, 42, WORLD_H - 42);
              litTorch.lit = false;
              this.emitSfx('torchSnuff');
            } else {
              boss.x = clamp(target.x + (Math.random() < 0.5 ? -68 : 68), 44, WORLD_W - 44);
              boss.y = clamp(target.y - 45, 44, WORLD_H - 44);
            }
            this.emitSfx('shadeBlink');
            this.spawnBurst(boss.x, boss.y, 14, PALETTE.CYAN, 85);
            const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
            for (let k = -2; k <= 2; k++) {
              this.spawnEnemyProjectile(boss.x, boss.y, baseAng + k * 0.24, 140, 1, PALETTE.VIOLET);
            }
            boss.state = 'recover';
            boss.stateTimer = enraged ? 0.55 : 0.78;
          } else if (pattern === 1) {
            const minions = this.enemies.filter((e) => e.kind === 'shade').length;
            if (minions < 3) {
              const wisp = createEnemy(
                'shade',
                this.room.floor,
                this.room.tiles,
                this.enemies,
                {
                  x: clamp(boss.x + (Math.random() < 0.5 ? -26 : 26), 34, WORLD_W - 34),
                  y: clamp(boss.y + 14, 34, WORLD_H - 34),
                },
                target.ascensionLevel
              );
              if (wisp) this.enemies.push(wisp);
            }
            const count = enraged ? 10 : 7;
            for (let k = 0; k < count; k++) {
              this.spawnEnemyProjectile(
                boss.x,
                boss.y,
                (k / count) * Math.PI * 2,
                118,
                1,
                PALETTE.CYAN
              );
            }
            boss.state = 'recover';
            boss.stateTimer = 0.7;
          } else {
            boss.state = 'attack';
            boss.stateTimer = 0.36;
          }
        } else {
          if (pattern === 0) {
            const spokes = enraged ? 14 : 10;
            const rot = boss.bossPatternIndex * 0.35;
            for (let k = 0; k < spokes; k++) {
              this.spawnEnemyProjectile(
                boss.x,
                boss.y,
                rot + (k / spokes) * Math.PI * 2,
                128,
                1,
                PALETTE.EMBER_BRIGHT
              );
            }
            boss.state = 'recover';
            boss.stateTimer = enraged ? 0.42 : 0.62;
          } else if (pattern === 1) {
            const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
            const count = enraged ? 7 : 5;
            for (let k = 0; k < count; k++) {
              const offset = k - (count - 1) / 2;
              this.spawnEnemyProjectile(
                boss.x,
                boss.y,
                baseAng + offset * 0.18,
                162,
                1,
                PALETTE.CRIMSON
              );
            }
            boss.state = 'recover';
            boss.stateTimer = enraged ? 0.45 : 0.65;
          } else {
            for (let k = 0; k < 4; k++) {
              const a = (k * Math.PI) / 2 + 0.4;
              this.spawnEnemyProjectile(boss.x, boss.y, a, 145, 1, PALETTE.EMBER);
            }
            boss.state = 'attack';
            boss.stateTimer = 0.34;
          }
        }
      }
    } else if (boss.state === 'attack') {
      boss.stateTimer -= dt;
      const chargeSpeed = (enraged ? 225 : 185) * slowMult;
      this.moveCircleWithCollisions(
        boss,
        boss.chargeDirX * chargeSpeed * dt,
        boss.chargeDirY * chargeSpeed * dt,
        false
      );
      if (boss.stateTimer <= 0) {
        boss.state = 'recover';
        boss.stateTimer = enraged ? 0.45 : 0.65;
      }
    } else if (boss.state === 'recover') {
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        boss.state = 'chase';
        boss.stateTimer = enraged ? 0.78 : 1.05;
      }
    }
  }

  private spawnEnemyProjectile(
    x: number,
    y: number,
    angle: number,
    speed: number,
    damage: number,
    color: string
  ): void {
    this.projectiles.push({
      id: allocId(),
      owner: 'enemy',
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 3.5,
      damage,
      knockback: 0,
      color,
      coreColor: PALETTE.EMBER_BRIGHT,
      pierceLeft: 0,
      bouncesLeft: 0,
      homing: false,
      life: 3.2,
      isCrit: false,
      hitIds: new Set<number>(),
      trail: [],
    });
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.life -= dt;
      if (proj.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      proj.trail.push({ x: proj.x, y: proj.y });
      if (proj.trail.length > 5) {
        proj.trail.shift();
      }

      if (proj.owner === 'player' && proj.homing) {
        const target = this.findNearestEnemy(proj.x, proj.y, 180, proj.hitIds);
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
        this.kindleNearbyTorches(nextX, nextY, 15);
      }

      let hitWall = false;
      const hitRectX = this.findHitObstacle(nextX, proj.y, proj.radius);
      const hitRectY = this.findHitObstacle(proj.x, nextY, proj.radius);

      if (hitRectX || hitRectY) {
        if (proj.bouncesLeft > 0) {
          proj.bouncesLeft -= 1;
          if (hitRectX) proj.vx = -proj.vx;
          if (hitRectY) proj.vy = -proj.vy;
          this.spawnBurst(proj.x, proj.y, 4, proj.color, 55);
        } else {
          hitWall = true;
        }
      } else {
        const cornerHit = this.findHitObstacle(nextX, nextY, proj.radius);
        if (cornerHit) {
          if (proj.bouncesLeft > 0) {
            proj.bouncesLeft -= 1;
            proj.vx = -proj.vx;
            proj.vy = -proj.vy;
            this.spawnBurst(proj.x, proj.y, 4, proj.color, 55);
          } else {
            hitWall = true;
          }
        } else {
          proj.x = nextX;
          proj.y = nextY;
        }
      }

      if (hitWall) {
        this.spawnBurst(proj.x, proj.y, 4, proj.color, 50);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (proj.owner === 'player') {
        let consumed = false;
        for (let k = this.props.length - 1; k >= 0; k--) {
          const prop = this.props[k];
          if (!prop.destructible) continue;
          if (Math.hypot(prop.x - proj.x, prop.y - proj.y) < prop.radius + proj.radius) {
            this.destroyProp(k, this.players[0]);
            if (proj.pierceLeft > 0) proj.pierceLeft -= 1;
            else consumed = true;
            break;
          }
        }
        if (consumed) {
          this.projectiles.splice(i, 1);
          continue;
        }

        const chainCount = Math.max(...this.players.map((pl) => pl.stats.chainTargets));
        for (let k = this.enemies.length - 1; k >= 0; k--) {
          const enemy = this.enemies[k];
          if (enemy.state === 'spawning' || proj.hitIds.has(enemy.id)) continue;
          if (Math.hypot(enemy.x - proj.x, enemy.y - proj.y) < enemy.radius + proj.radius) {
            proj.hitIds.add(enemy.id);
            const spd = Math.max(1, Math.hypot(proj.vx, proj.vy));
            const kbX = (proj.vx / spd) * proj.knockback;
            const kbY = (proj.vy / spd) * proj.knockback;
            this.damageEnemy(enemy, proj.damage, kbX, kbY, proj.isCrit, this.players[0]);

            if (chainCount > 0) {
              this.triggerChainLightning(enemy, proj.damage * 0.5, chainCount);
            }

            if (proj.pierceLeft > 0) {
              proj.pierceLeft -= 1;
            } else {
              this.projectiles.splice(i, 1);
              break;
            }
          }
        }
      } else {
        for (const pl of this.players) {
          if (
            !pl.downed &&
            pl.invulnTimer <= 0 &&
            Math.hypot(pl.x - proj.x, pl.y - proj.y) < pl.radius + proj.radius - 1
          ) {
            this.damagePlayer(pl, proj.damage, proj.x, proj.y);
            this.spawnBurst(proj.x, proj.y, 6, PALETTE.CRIMSON, 65);
            this.projectiles.splice(i, 1);
            break;
          }
        }
      }
    }
  }

  private triggerChainLightning(sourceEnemy: Enemy, dmg: number, maxTargets: number): void {
    const visited = new Set<number>([sourceEnemy.id]);
    let prev = sourceEnemy;
    const roundedDmg = Math.max(2, Math.round(dmg));

    for (let t = 0; t < maxTargets; t++) {
      const next = this.findNearestEnemy(prev.x, prev.y, 95, visited);
      if (!next) break;
      visited.add(next.id);
      this.lightningArcs.push({
        points: this.buildJaggedArc(prev.x, prev.y, next.x, next.y),
        life: 0.14,
        maxLife: 0.14,
      });
      this.damageEnemy(next, roundedDmg, 0, 0, false, this.players[0]);
      prev = next;
    }
  }

  private buildJaggedArc(x1: number, y1: number, x2: number, y2: number): { x: number; y: number }[] {
    const pts = [{ x: x1, y: y1 }];
    const segments = 4;
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      pts.push({
        x: x1 + (x2 - x1) * t + (Math.random() - 0.5) * 12,
        y: y1 + (y2 - y1) * t + (Math.random() - 0.5) * 12,
      });
    }
    pts.push({ x: x2, y: y2 });
    return pts;
  }

  private findNearestEnemy(
    x: number,
    y: number,
    maxDist: number,
    excludeIds: Set<number>
  ): Enemy | null {
    let best: Enemy | null = null;
    let bestDist = maxDist;
    for (const e of this.enemies) {
      if (e.state === 'spawning' || excludeIds.has(e.id)) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  private damageEnemy(
    enemy: Enemy,
    amount: number,
    kbX: number,
    kbY: number,
    isCrit: boolean,
    attacker: Player
  ): void {
    const dmg = Math.max(1, Math.round(amount));
    enemy.hp -= dmg;
    enemy.flashTimer = 0.08;
    const kbScale = enemy.kind === 'boss' ? 0.15 : enemy.kind === 'brute' ? 0.4 : 1;
    enemy.vx += kbX * kbScale;
    enemy.vy += kbY * kbScale;

    this.spawnBurst(
      enemy.x,
      enemy.y,
      isCrit ? 8 : 4,
      isCrit ? PALETTE.EMBER_BRIGHT : PALETTE.EMBER,
      75
    );
    this.spawnFloatingText(
      enemy.x + (Math.random() - 0.5) * 8,
      enemy.y - enemy.radius - 4,
      isCrit ? `${dmg}!` : `${dmg}`,
      isCrit ? PALETTE.EMBER_BRIGHT : PALETTE.BONE
    );

    if (enemy.hp <= 0) {
      const idx = this.enemies.indexOf(enemy);
      if (idx !== -1) this.enemies.splice(idx, 1);
      this.onEnemyKilled(enemy, isCrit, attacker);
    } else {
      this.emitSfx('enemyHit');
      if (isCrit) this.hitStopTimer = 0.025;
    }
  }

  private onEnemyKilled(enemy: Enemy, wasCrit: boolean, killer: Player): void {
    this.emitSfx('enemyKill');
    this.hitStopTimer = enemy.kind === 'boss' ? 0.09 : wasCrit ? 0.035 : 0.02;
    this.addShake(enemy.kind === 'boss' ? 0.35 : 0.08, enemy.kind === 'boss' ? 4 : 1.5);

    killer.kills += 1;
    killer.score += enemy.scoreValue;

    for (const pl of this.players) {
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
            this.emitSfx('pickupHeart');
            this.spawnFloatingText(pl.x, pl.y - 12, '+1 HP', PALETTE.SLIME);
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
    this.decals.push({
      x: enemy.x,
      y: enemy.y,
      radius: enemy.radius + 2,
      color: decalColor,
      alpha: 0.45,
    });
    if (this.decals.length > 36) this.decals.shift();

    this.spawnBurst(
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

    if (enemy.kind === 'slime' && this.room.floor >= 2) {
      for (const offsetX of [-8, 8]) {
        const mini = createEnemy(
          'mini_slime',
          this.room.floor,
          this.room.tiles,
          this.enemies,
          {
            x: clamp(enemy.x + offsetX, 26, WORLD_W - 26),
            y: clamp(enemy.y, 28, WORLD_H - 28),
          },
          killer.ascensionLevel
        );
        if (mini) this.enemies.push(mini);
      }
    }

    this.spawnPickup('xp', enemy.x, enemy.y, enemy.xpValue);
    if (Math.random() < 0.58 || enemy.kind === 'boss') {
      const goldAmt = enemy.kind === 'boss' ? 15 : 1 + Math.floor(Math.random() * 2);
      this.spawnPickup('gold', enemy.x + 4, enemy.y - 3, goldAmt);
    }
    if (
      enemy.kind === 'boss' ||
      (this.players.some((pl) => pl.hp < pl.maxHp) && Math.random() < 0.12)
    ) {
      this.spawnPickup('heart', enemy.x - 4, enemy.y + 3, 2);
    }

    this.saveRecords(false);
  }

  private damagePlayer(p: Player, amount: number, srcX: number, srcY: number): void {
    if (p.downed || p.invulnTimer > 0) return;

    p.hp = Math.max(0, p.hp - amount);
    p.invulnTimer = 0.72;
    p.flashTimer = 0.14;
    p.hurtVignetteTimer = 0.42;
    this.emitSfx('playerHurt');
    this.hitStopTimer = 0.045;
    this.addShake(0.22, 3.5);
    this.spawnBurst(p.x, p.y, 12, PALETTE.CRIMSON, 90);
    this.spawnFloatingText(p.x, p.y - 12, `-${amount}`, PALETTE.CRIMSON);

    const ang = Math.atan2(p.y - srcY, p.x - srcX);
    this.moveCircleWithCollisions(p, Math.cos(ang) * 10, Math.sin(ang) * 10, false);

    if (p.hp <= 0) {
      const hasLivingAlly = this.players.some((ally) => ally.id !== p.id && !ally.downed);
      if (hasLivingAlly) {
        p.downed = true;
        p.reviveProgress = 0;
        p.heat = 0;
        p.burnoutTimer = 0;
        this.spawnFloatingText(p.x, p.y - 16, 'DOWNED!', PALETTE.CRIMSON);
      } else {
        this.checkPartyWipe();
      }
    }
  }

  private checkPartyWipe(): void {
    if (this.players.every((pl) => pl.hp <= 0 || pl.downed)) {
      this.saveRecords(false);
      this.emitSfx('gameOver');
      this.setMode('gameover');
      this.pushSnapshotNow();
    }
  }

  private destroyProp(index: number, attacker?: Player): void {
    const prop = this.props[index];
    this.props.splice(index, 1);

    if (prop.kind === 'barrel') {
      this.detonateBarrel(prop, attacker ?? this.players[0]);
      return;
    }

    this.emitSfx('urnBreak');
    const chunkColor = prop.kind === 'urn' ? PALETTE.BONE_SHADE : PALETTE.WOOD;
    for (let k = 0; k < 7; k++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 32 + Math.random() * 52;
      this.particles.push({
        x: prop.x,
        y: prop.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        size: 2.5,
        color: k % 2 === 0 ? chunkColor : PALETTE.WOOD_DARK,
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55,
        gravity: 110,
        kind: 'debris',
      });
    }
    const roll = Math.random();
    if (roll < 0.5) {
      this.spawnPickup('gold', prop.x, prop.y, 1 + Math.floor(Math.random() * 2));
    } else if (roll < 0.8) {
      this.spawnPickup('xp', prop.x, prop.y, 3);
    } else if (roll < 0.92 && this.players.some((pl) => pl.hp < pl.maxHp)) {
      this.spawnPickup('heart', prop.x, prop.y, 1);
    }
  }

  private detonateBarrel(barrel: Prop, attacker: Player): void {
    const blastRadius = 68 * attacker.stats.barrelBlastMult;
    const dmg = Math.round(38 * attacker.stats.cursedDamageMult);

    this.emitSfx('barrelExplode');
    this.hitStopTimer = 0.045;
    this.addShake(0.26, 4);

    this.flareRings.push({
      x: barrel.x,
      y: barrel.y,
      maxRadius: blastRadius,
      life: 0.26,
      maxLife: 0.26,
      color: PALETTE.EMBER,
    });
    this.spawnBurst(barrel.x, barrel.y, 26, PALETTE.EMBER_BRIGHT, 145);
    this.decals.push({ x: barrel.x, y: barrel.y, radius: 18, color: PALETTE.OUTLINE, alpha: 0.55 });
    for (let s = 0; s < 8; s++) {
      const ang = Math.random() * Math.PI * 2;
      this.particles.push({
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

    this.kindleNearbyTorches(barrel.x, barrel.y, blastRadius + 16);

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.state === 'spawning') continue;
      if (Math.hypot(e.x - barrel.x, e.y - barrel.y) <= blastRadius + e.radius) {
        const ang = Math.atan2(e.y - barrel.y, e.x - barrel.x);
        this.damageEnemy(e, dmg, Math.cos(ang) * 210, Math.sin(ang) * 210, true, attacker);
      }
    }

    // Chain-detonate nearby barrels
    for (let i = this.props.length - 1; i >= 0; i--) {
      const other = this.props[i];
      if (other.kind === 'barrel' && Math.hypot(other.x - barrel.x, other.y - barrel.y) <= blastRadius) {
        this.destroyProp(i, attacker);
      }
    }
  }

  private spawnPickup(kind: Pickup['kind'], x: number, y: number, value: number): void {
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

  private updatePickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const item = this.pickups[i];
      item.bobPhase += dt * 5;
      item.vx *= Math.pow(0.01, dt);
      item.vy *= Math.pow(0.01, dt);

      const picker = this.findNearestLivingPlayer(item.x, item.y);
      const dx = picker.x - item.x;
      const dy = picker.y - item.y;
      const dist = Math.hypot(dx, dy);

      if (dist < picker.stats.magnetRadius || this.room.cleared) {
        const pullSpeed = this.room.cleared ? 190 : 155;
        if (dist > 0.01) {
          item.vx = (dx / dist) * pullSpeed;
          item.vy = (dy / dist) * pullSpeed;
        }
      }

      item.x = clamp(item.x + item.vx * dt, 20, WORLD_W - 20);
      item.y = clamp(item.y + item.vy * dt, 22, WORLD_H - 22);

      if (dist < picker.radius + 7 && !picker.downed) {
        this.pickups.splice(i, 1);
        if (item.kind === 'xp') {
          this.emitSfx('pickupXp');
          this.partyXp += item.value;
          for (const pl of this.players) {
            pl.xp = this.partyXp;
            pl.score += item.value * 2;
          }
          this.checkLevelUp();
        } else if (item.kind === 'gold') {
          this.emitSfx('pickupGold');
          // Shared gold: every player receives the coins
          for (const pl of this.players) {
            pl.gold += item.value;
            pl.score += item.value * 15;
          }
          this.spawnFloatingText(picker.x, picker.y - 10, `+${item.value}G`, PALETTE.GOLD);
        } else if (item.kind === 'heart') {
          this.emitSfx('pickupHeart');
          let receiver = picker;
          if (picker.hp >= picker.maxHp) {
            const wounded = this.players.find((pl) => !pl.downed && pl.hp < pl.maxHp);
            if (wounded) receiver = wounded;
          }
          const prev = receiver.hp;
          receiver.hp = Math.min(receiver.maxHp, receiver.hp + item.value);
          const healed = receiver.hp - prev;
          this.spawnFloatingText(
            receiver.x,
            receiver.y - 10,
            healed > 0 ? `+${healed} HP` : 'MAX HP',
            PALETTE.SLIME
          );
        }
      }
    }
  }

  private checkLevelUp(): void {
    if (this.partyXp >= this.partyXpToNext) {
      this.partyXp -= this.partyXpToNext;
      this.partyLevel += 1;
      this.partyXpToNext = Math.round(
        this.partyXpToNext * 1.32 + 8 + (this.players.length - 1) * 6
      );
      for (const pl of this.players) {
        pl.level = this.partyLevel;
        pl.xp = this.partyXp;
        pl.xpToNext = this.partyXpToNext;
      }
      this.openRelicDraft(`LEVEL ${this.partyLevel} · CHOOSE A RELIC`, false);
    }
  }

  private openRelicDraft(banner: string, includeCursed: boolean): void {
    this.draftIncludesCursed = includeCursed;
    let anyChoices = false;
    for (const pl of this.players) {
      const choices = rollUpgradeChoices(pl, 3, includeCursed);
      if (choices.length > 0) {
        pl.draftChoices = choices;
        pl.draftReady = false;
        anyChoices = true;
      } else {
        pl.hp = Math.min(pl.maxHp, pl.hp + 2);
        pl.score += 250;
        pl.draftReady = true;
      }
    }
    if (!anyChoices) return;

    this.bannerText = banner;
    this.emitSfx('levelUp');
    this.setMode('draft');
    this.pushSnapshotNow();
  }

  private checkRoomClearAndDoors(dt: number): void {
    if (!this.room.cleared && this.enemies.length === 0) {
      this.room.cleared = true;
      this.room.gateLocked = false;
      this.emitSfx('doorOpen');
      // Auto-revive downed allies on chamber clear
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
        this.openRelicDraft('BOSS REWARD · CLAIM A RELIC', true);
      } else if (this.room.cursedRewardPending) {
        this.room.cursedRewardPending = false;
        for (const pl of this.players) {
          pl.gold += 10;
        }
        this.showBanner('VAULT PURGED · +10 GOLD & CURSED RELIC', 2.2);
        this.openRelicDraft('CURSED VAULT · CLAIM A RELIC', true);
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
          (pl) => pl.x >= g.x + 2 && pl.x <= g.x + g.w - 2 && pl.y <= g.y + g.h + 7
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

  private moveCircleWithCollisions(
    entity: { x: number; y: number; radius: number },
    dx: number,
    dy: number,
    allowNorthDoors: boolean,
    allowChasm = false
  ): void {
    entity.x += dx;
    this.resolveObstacles(entity, allowNorthDoors, allowChasm);
    entity.y += dy;
    this.resolveObstacles(entity, allowNorthDoors, allowChasm);
  }

  private resolveObstacles(
    entity: { x: number; y: number; radius: number },
    allowNorthDoors: boolean,
    allowChasm = false
  ): void {
    const minC = Math.max(0, Math.floor((entity.x - entity.radius) / TILE_SIZE) - 1);
    const maxC = Math.min(ROOM_COLS - 1, Math.floor((entity.x + entity.radius) / TILE_SIZE) + 1);
    const minR = Math.max(0, Math.floor((entity.y - entity.radius) / TILE_SIZE) - 1);
    const maxR = Math.min(ROOM_ROWS - 1, Math.floor((entity.y + entity.radius) / TILE_SIZE) + 1);

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const t = this.room.tiles[r]?.[c];
        const blocks = t === 'wall' || t === 'pillar' || (t === 'chasm' && !allowChasm);
        if (blocks) {
          this.pushCircleOutOfRect(entity, {
            x: c * TILE_SIZE,
            y: r * TILE_SIZE,
            w: TILE_SIZE,
            h: TILE_SIZE,
          });
        }
      }
    }
    if (!allowNorthDoors) {
      for (const d of this.room.doors) {
        this.pushCircleOutOfRect(entity, d.rect);
      }
    }
    entity.x = clamp(entity.x, 16 + entity.radius, WORLD_W - 16 - entity.radius);
    const inDoorway =
      allowNorthDoors &&
      this.room.doors.some(
        (d) => entity.x >= d.rect.x + 2 && entity.x <= d.rect.x + d.rect.w - 2
      );
    entity.y = clamp(entity.y, inDoorway ? 4 : 16 + entity.radius, WORLD_H - 16 - entity.radius);
  }

  private pushCircleOutOfRect(entity: { x: number; y: number; radius: number }, r: Rect): void {
    const cx = clamp(entity.x, r.x, r.x + r.w);
    const cy = clamp(entity.y, r.y, r.y + r.h);
    const dx = entity.x - cx;
    const dy = entity.y - cy;
    const distSq = dx * dx + dy * dy;
    if (distSq >= entity.radius * entity.radius) return;

    const dist = Math.sqrt(distSq);
    if (dist > 0.0001) {
      const overlap = entity.radius - dist;
      entity.x += (dx / dist) * overlap;
      entity.y += (dy / dist) * overlap;
    } else {
      const leftPen = entity.x - r.x;
      const rightPen = r.x + r.w - entity.x;
      const topPen = entity.y - r.y;
      const botPen = r.y + r.h - entity.y;
      const minPen = Math.min(leftPen, rightPen, topPen, botPen);
      if (minPen === leftPen) entity.x = r.x - entity.radius;
      else if (minPen === rightPen) entity.x = r.x + r.w + entity.radius;
      else if (minPen === topPen) entity.y = r.y - entity.radius;
      else entity.y = r.y + r.h + entity.radius;
    }
  }

  private findHitObstacle(x: number, y: number, radius: number): Rect | null {
    const check = (r: Rect) => {
      const cx = clamp(x, r.x, r.x + r.w);
      const cy = clamp(y, r.y, r.y + r.h);
      const dx = x - cx;
      const dy = y - cy;
      return dx * dx + dy * dy < radius * radius;
    };
    const minC = Math.max(0, Math.floor((x - radius) / TILE_SIZE) - 1);
    const maxC = Math.min(ROOM_COLS - 1, Math.floor((x + radius) / TILE_SIZE) + 1);
    const minR = Math.max(0, Math.floor((y - radius) / TILE_SIZE) - 1);
    const maxR = Math.min(ROOM_ROWS - 1, Math.floor((y + radius) / TILE_SIZE) + 1);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const t = this.room.tiles[r]?.[c];
        if (t === 'wall' || t === 'pillar') {
          const rect = { x: c * TILE_SIZE, y: r * TILE_SIZE, w: TILE_SIZE, h: TILE_SIZE };
          if (check(rect)) return rect;
        }
      }
    }
    for (const d of this.room.doors) {
      if (check(d.rect)) return d.rect;
    }
    return null;
  }

  private spawnBurst(x: number, y: number, count: number, color: string, speed: number): void {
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
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string): void {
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

  private addShake(duration: number, intensity: number): void {
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (pt.gravity) {
        pt.vy += pt.gravity * dt;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.08, dt);
      if (!pt.gravity) pt.vy *= Math.pow(0.08, dt);
    }
  }

  private spawnAmbientMote(randomY = false): void {
    const b = BIOMES[this.room?.biome ?? 'crypt'];
    const isCatacombs = this.room?.biome === 'catacombs';
    this.ambientParticles.push({
      x: 24 + Math.random() * (WORLD_W - 48),
      y: randomY ? 24 + Math.random() * (WORLD_H - 48) : WORLD_H - 22,
      vx: (Math.random() - 0.5) * 10,
      vy: isCatacombs ? -4 - Math.random() * 7 : -7 - Math.random() * 11,
      size: 1.5,
      color: b.ambientColor,
      life: 2.5 + Math.random() * 3.5,
      maxLife: 6,
    });
  }

  private updateAmbientMotes(dt: number): void {
    if (this.ambientParticles.length < 32 && Math.random() < dt * 6) {
      this.spawnAmbientMote(false);
    }
    for (let i = this.ambientParticles.length - 1; i >= 0; i--) {
      const m = this.ambientParticles[i];
      m.life -= dt;
      m.x += (m.vx + Math.sin(this.time * 2 + i) * 4) * dt;
      m.y += m.vy * dt;
      if (m.life <= 0 || m.y < 18) {
        this.ambientParticles.splice(i, 1);
      }
    }
  }

  private updateMuzzleFlashes(dt: number): void {
    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      this.muzzleFlashes[i].life -= dt;
      if (this.muzzleFlashes[i].life <= 0) {
        this.muzzleFlashes.splice(i, 1);
      }
    }
  }

  private updateFloatingTexts(dt: number): void {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.25, dt);
    }
  }

  private updateLightningArcs(dt: number): void {
    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      this.lightningArcs[i].life -= dt;
      if (this.lightningArcs[i].life <= 0) {
        this.lightningArcs.splice(i, 1);
      }
    }
  }

  private updateFlareRings(dt: number): void {
    for (let i = this.flareRings.length - 1; i >= 0; i--) {
      this.flareRings[i].life -= dt;
      if (this.flareRings[i].life <= 0) {
        this.flareRings.splice(i, 1);
      }
    }
  }

  // --- Host Snapshot Export & Guest Snapshot Import ---

  private tickSnapshotBroadcast(dt: number): void {
    this.snapshotTimer -= dt;
    if (this.snapshotTimer <= 0) {
      this.snapshotTimer = 1 / 30;
      this.pushSnapshotNow();
    }
  }

  public pushSnapshotNow(): void {
    if (this.role !== 'host' || !this.net?.isConnected()) return;
    this.net.sendHostSnapshot(this.buildSnapshot());
  }

  public buildSnapshot(): WorldSnapshot {
    return {
      mode: this.mode,
      time: this.time,
      runTime: this.players[0]?.runTime ?? 0,
      roomVersion: this.roomVersion,
      floor: this.room.floor,
      roomIndex: this.room.roomIndex,
      biome: this.room.biome,
      biomeName: this.room.biomeName,
      roomType: this.room.roomType,
      isBossRoom: this.room.isBossRoom,
      templateName: this.room.templateName,
      cols: this.room.cols,
      rows: this.room.rows,
      worldW: this.room.worldW,
      worldH: this.room.worldH,
      tileRows: encodeTileRows(this.room.tiles),
      hazards: this.room.hazards,
      floorVariants: this.room.floorVariants,
      obstacles: this.room.obstacles,
      doors: this.room.doors,
      gateLocked: this.room.gateLocked,
      cleared: this.room.cleared,
      bossName: this.room.bossName,
      ascensionLevel: this.selectedAscension,
      partyLevel: this.partyLevel,
      partyXp: this.partyXp,
      partyXpToNext: this.partyXpToNext,
      bannerText: this.bannerText,
      bannerTimer: this.bannerTimer,
      roomTransitionAlpha: this.roomTransitionAlpha,
      doorVoteCounts: [...this.doorVoteCounts],
      players: this.players.map((p): PlayerSnapshot => ({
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
      })),
      enemies: this.enemies.map((e) => ({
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
      })),
      projectiles: this.projectiles.map((pr) => ({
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
      props: this.props.map((pr) => ({
        id: pr.id,
        kind: pr.kind,
        x: pr.x,
        y: pr.y,
        radius: pr.radius,
        lit: pr.lit,
        used: pr.used,
      })),
      pickups: this.pickups.map((pk) => ({
        id: pk.id,
        kind: pk.kind,
        x: Math.round(pk.x),
        y: Math.round(pk.y),
        bobPhase: pk.bobPhase,
      })),
      decals: this.decals,
      floatingTexts: this.floatingTexts.map((f) => ({
        x: Math.round(f.x),
        y: Math.round(f.y),
        text: f.text,
        color: f.color,
        life: f.life,
        maxLife: f.maxLife,
      })),
      lightningArcs: this.lightningArcs,
      flareRings: this.flareRings,
      muzzleFlashes: this.muzzleFlashes,
      particles: this.particles.map((pt) => ({
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        size: pt.size,
        color: pt.color,
        life: pt.life,
        maxLife: pt.maxLife,
        kind: pt.kind,
      })),
      ambientParticles: this.ambientParticles.map((am) => ({
        x: Math.round(am.x),
        y: Math.round(am.y),
        color: am.color,
        life: am.life,
        maxLife: am.maxLife,
      })),
    };
  }

  public applySnapshot(snap: WorldSnapshot): void {
    const roomChanged = this.roomVersion !== snap.roomVersion;
    this.time = snap.time;
    this.roomVersion = snap.roomVersion;
    this.partyLevel = snap.partyLevel;
    this.partyXp = snap.partyXp;
    this.partyXpToNext = snap.partyXpToNext;
    this.bannerText = snap.bannerText;
    this.bannerTimer = snap.bannerTimer;
    this.roomTransitionAlpha = snap.roomTransitionAlpha;
    this.doorVoteCounts = snap.doorVoteCounts;

    this.room = {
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

    const existingMap = new Map(this.players.map((pl) => [pl.id, pl]));
    this.players = snap.players.map((ps) => {
      const p = existingMap.get(ps.id) ?? createInitialPlayer(ps.id, ps.slot, ps.name, ps.weaponId, snap.ascensionLevel);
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
      return p;
    });

    this.enemies = snap.enemies.map((es) => ({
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
    }));

    this.projectiles = snap.projectiles.map((pr) => ({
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

    this.props = snap.props.map((pr) => ({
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

    this.pickups = snap.pickups.map((pk) => ({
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

    this.decals = snap.decals;
    this.floatingTexts = snap.floatingTexts.map((f) => ({ ...f, vy: 0 }));
    this.lightningArcs = snap.lightningArcs;
    this.flareRings = snap.flareRings;
    this.muzzleFlashes = snap.muzzleFlashes;
    this.particles = snap.particles.map((pt) => ({
      ...pt,
      vx: 0,
      vy: 0,
      kind: pt.kind as Particle['kind'],
    }));
    this.ambientParticles = snap.ambientParticles.map((am) => ({
      ...am,
      vx: 0,
      vy: 0,
      size: 1.5,
    }));

    // Update nearby interactable hint for Guest
    const local = this.player;
    this.nearbyInteractable = null;
    for (const prop of this.props) {
      const canUse =
        prop.kind === 'merchant' || (prop.kind === 'shrine' && !local.shrineUsed && !prop.used);
      if (canUse && Math.hypot(prop.x - local.x, prop.y - local.y) < 34) {
        this.nearbyInteractable = prop;
        break;
      }
    }

    // Determine effective screen mode for Guest
    let desiredMode: ScreenMode = snap.mode;
    if (snap.mode === 'playing') {
      if (this.mode === 'paused') desiredMode = 'paused';
      else if (local.localModal === 'merchant') desiredMode = 'merchant';
      else if (local.localModal === 'shrine') desiredMode = 'shrine';
    }

    const uiSig =
      desiredMode === 'draft'
        ? `draft:${local.draftReady}:${local.draftChoices.map((c) => c.id).join(',')}:${local.rerolls}:${local.gold}:${this.players.filter((pl) => pl.draftReady).length}`
        : desiredMode === 'merchant'
          ? `merch:${local.gold}:${local.hp}:${local.merchantItems.map((m) => m.sold).join(',')}`
          : desiredMode === 'shrine'
            ? `shrine:${local.gold}:${local.hp}:${local.shrineUsed}`
            : desiredMode;

    if (this.mode !== desiredMode || roomChanged) {
      this.setMode(desiredMode);
      this.lastUiSignature = uiSig;
    } else if (uiSig !== this.lastUiSignature) {
      this.lastUiSignature = uiSig;
      this.onModeChange?.(this.mode);
    }
  }
}
