import {
  BiomeId,
  BossIntroState,
  BossVariant,
  DoorOption,
  EnemyKind,
  EnemyState,
  FloorHazard,
  InputState,
  MerchantItem,
  PickupKind,
  PropKind,
  PyrePillar,
  RollingKeg,
  RoomType,
  ScreenMode,
  SolarBeam,
  Vec2,
  WeaponId,
} from './types';

export type NetRole = 'solo' | 'host' | 'guest';

export interface LobbyMember {
  playerId: string;
  slot: number;
  name: string;
  weaponId: WeaponId;
  isHost: boolean;
}

export interface PlayerSnapshot {
  id: string;
  slot: number;
  name: string;
  accentColor: string;
  weaponId: WeaponId;
  x: number;
  y: number;
  aimAngle: number;
  facing: number;
  hp: number;
  maxHp: number;
  dashCharges: number;
  maxDashCharges: number;
  dashTimer: number;
  dashCooldownTimer: number;
  dashCooldown: number;
  invulnTimer: number;
  flashTimer: number;
  moving: boolean;
  animTime: number;
  heat: number;
  burnoutTimer: number;
  inLightPool: boolean;
  inOverdrive: boolean;
  recoilTimer: number;
  gold: number;
  kills: number;
  score: number;
  rerolls: number;
  downed: boolean;
  reviveProgress: number;
  draftReady: boolean;
  draftChoiceIds: string[];
  localModal: 'none' | 'merchant' | 'shrine';
  merchantItems: MerchantItem[];
  shrineUsed: boolean;
  relics: Record<string, number>;
  relicOrder: string[];
  afterimages: { x: number; y: number; alpha: number; facing: number }[];
  capeHistory: Vec2[];
  lightRadiusMult: number;
  skillCooldown: number;
  skillMaxCooldown: number;
  aegisTimer: number;
  aegisAngle: number;
  aegisEmpowered: boolean;
}

export interface EnemySnapshot {
  id: number;
  kind: EnemyKind;
  bossVariant?: BossVariant;
  name?: string;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  state: EnemyState;
  stateTimer: number;
  spawnDuration: number;
  telegraphX: number;
  telegraphY: number;
  flashTimer: number;
  animTime: number;
  facing: number;
  bossPatternIndex: number;
  slowTimer: number;
  isDecoy?: boolean;
}

export interface ProjectileSnapshot {
  id: number;
  owner: 'player' | 'enemy';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  coreColor: string;
  trail: Vec2[];
}

export interface PropSnapshot {
  id: number;
  kind: PropKind;
  x: number;
  y: number;
  radius: number;
  lit?: boolean;
  used?: boolean;
}

export interface PickupSnapshot {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  bobPhase: number;
}

export interface WorldSnapshot {
  mode: ScreenMode;
  time: number;
  runTime: number;
  roomVersion: number;
  floor: number;
  roomIndex: number;
  biome: BiomeId;
  biomeName: string;
  roomType: RoomType;
  isBossRoom: boolean;
  templateName: string;
  cols: number;
  rows: number;
  worldW: number;
  worldH: number;
  tileRows: string[];
  hazards: FloorHazard[];
  floorVariants: number[][];
  obstacles: { x: number; y: number; w: number; h: number }[];
  doors: DoorOption[];
  gateLocked: boolean;
  cleared: boolean;
  bossName: string;
  ascensionLevel: number;
  partyLevel: number;
  partyXp: number;
  partyXpToNext: number;
  bannerText: string;
  bannerTimer: number;
  roomTransitionAlpha: number;
  doorVoteCounts: number[];
  players: PlayerSnapshot[];
  enemies: EnemySnapshot[];
  projectiles: ProjectileSnapshot[];
  props: PropSnapshot[];
  pickups: PickupSnapshot[];
  decals: { x: number; y: number; radius: number; color: string; alpha: number }[];
  floatingTexts: { x: number; y: number; text: string; color: string; life: number; maxLife: number }[];
  lightningArcs: { points: Vec2[]; life: number; maxLife: number }[];
  flareRings: { x: number; y: number; maxRadius: number; life: number; maxLife: number; color: string }[];
  muzzleFlashes: { x: number; y: number; radius: number; color: string; life: number; maxLife: number }[];
  particles: { x: number; y: number; size: number; color: string; life: number; maxLife: number; kind?: string }[];
  ambientParticles: { x: number; y: number; color: string; life: number; maxLife: number }[];
  pyrePillars: PyrePillar[];
  rollingKegs: RollingKeg[];
  solarBeams: SolarBeam[];
  bossIntro: BossIntroState;
}

export type ClientAction =
  | { type: 'pick_upgrade'; index: number }
  | { type: 'reroll_draft' }
  | { type: 'buy_merchant'; index: number }
  | { type: 'choose_shrine'; index: number }
  | { type: 'close_local_modal' }
  | { type: 'request_restart' };

export type HostEventPayload =
  | { type: 'sfx'; name: string }
  | { type: 'banner'; text: string; duration: number };

export class NetClient {
  private ws: WebSocket | null = null;
  private connectPromise: Promise<void> | null = null;

  public onRoomJoined?: (data: {
    code: string;
    playerId: string;
    slot: number;
    isHost: boolean;
    ascensionLevel: number;
    members: LobbyMember[];
  }) => void;
  public onLobbyUpdate?: (data: {
    code: string;
    ascensionLevel: number;
    members: LobbyMember[];
  }) => void;
  public onRoomError?: (message: string) => void;
  public onRunStarted?: (data: {
    code: string;
    ascensionLevel: number;
    members: LobbyMember[];
  }) => void;
  public onGuestInput?: (fromPlayerId: string, input: InputState) => void;
  public onGuestAction?: (fromPlayerId: string, action: ClientAction) => void;
  public onGuestLeft?: (playerId: string) => void;
  public onHostState?: (snapshot: WorldSnapshot) => void;
  public onHostEvent?: (event: HostEventPayload) => void;
  public onHostLeft?: () => void;
  public onClose?: () => void;

  public isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public async connect(): Promise<void> {
    if (this.isConnected()) return;
    if (this.connectPromise) return this.connectPromise;

    this.connectPromise = new Promise((resolve, reject) => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      this.ws = ws;

      const failTimer = window.setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) {
          ws.close();
          this.connectPromise = null;
          reject(new Error('WebSocket connection timed out.'));
        }
      }, 5000);

      ws.onopen = () => {
        window.clearTimeout(failTimer);
        this.connectPromise = null;
        resolve();
      };

      ws.onerror = () => {
        window.clearTimeout(failTimer);
        this.connectPromise = null;
        reject(new Error('Could not connect to multiplayer relay.'));
      };

      ws.onclose = () => {
        window.clearTimeout(failTimer);
        this.connectPromise = null;
        if (this.ws === ws) {
          this.ws = null;
        }
        this.onClose?.();
      };

      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        switch (msg.type) {
          case 'room_joined':
            this.onRoomJoined?.(
              msg as unknown as Parameters<NonNullable<NetClient['onRoomJoined']>>[0]
            );
            break;
          case 'lobby_update':
            this.onLobbyUpdate?.(
              msg as unknown as Parameters<NonNullable<NetClient['onLobbyUpdate']>>[0]
            );
            break;
          case 'room_error':
            this.onRoomError?.(String(msg.message ?? 'Room error'));
            break;
          case 'run_started':
            this.onRunStarted?.(
              msg as unknown as Parameters<NonNullable<NetClient['onRunStarted']>>[0]
            );
            break;
          case 'guest_input':
            this.onGuestInput?.(String(msg.fromPlayerId), msg.input as InputState);
            break;
          case 'guest_action':
            this.onGuestAction?.(String(msg.fromPlayerId), msg.action as ClientAction);
            break;
          case 'guest_left':
            this.onGuestLeft?.(String(msg.playerId));
            break;
          case 'host_state':
            this.onHostState?.(msg.snapshot as WorldSnapshot);
            break;
          case 'host_event':
            this.onHostEvent?.(msg.event as HostEventPayload);
            break;
          case 'host_left':
            this.onHostLeft?.();
            break;
        }
      };
    });

    return this.connectPromise;
  }

  private send(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public async hostRoom(weaponId: WeaponId, ascensionLevel: number): Promise<void> {
    await this.connect();
    this.send({ type: 'host_create', weaponId, ascensionLevel });
  }

  public async joinRoom(code: string, weaponId: WeaponId): Promise<void> {
    await this.connect();
    this.send({ type: 'client_join', code: code.trim().toUpperCase(), weaponId });
  }

  public updateLobbyConfig(weaponId: WeaponId, ascensionLevel?: number): void {
    this.send({ type: 'lobby_config', weaponId, ascensionLevel });
  }

  public startRun(): void {
    this.send({ type: 'start_run' });
  }

  public sendGuestInput(input: InputState): void {
    this.send({ type: 'guest_input', input });
  }

  public sendGuestAction(action: ClientAction): void {
    this.send({ type: 'guest_action', action });
  }

  public sendHostSnapshot(snapshot: WorldSnapshot): void {
    this.send({ type: 'host_state', snapshot });
  }

  public sendHostEvent(event: HostEventPayload, toPlayerId?: string): void {
    this.send({ type: 'host_event', event, toPlayerId });
  }

  public disconnect(): void {
    this.connectPromise = null;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
