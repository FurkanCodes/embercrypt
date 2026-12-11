import { Gear, readGear } from './gear';
import { readModifiers } from './cryptMastery';
import type { Mission } from './missions';
import type { DataConnection, Peer } from 'peerjs';
import type {
  BossIntroState,
  CinderTide,
  Decal,
  EmberOrb,
  Enemy,
  FlareRing,
  FloatingText,
  InputState,
  LightningArc,
  Particle,
  Player,
  Prop,
  PyrePillar,
  RollingKeg,
  RoomState,
  ScreenMode,
  SolarBeam,
  VfxSpawnEvent,
  WeaponId,
} from './types';

export type NetRole = 'solo' | 'host' | 'guest';

export interface LobbyMember {
  playerId: string;
  slot: number;
  name: string;
  weaponId: WeaponId;
  gear: Gear;
  isHost: boolean;
  /** This player's Last Stand boost ranks, so the host can run their hero with them. */
  lsBoosts?: Record<string, number>;
  /** This player's Last Stand goals done, for hero/skill locks on the host. */
  lsGoals?: string[];
}

/** About one hero: what rarely changes. The rest is in every snapshot. */
export interface PartyMember
  extends Pick<
    Player,
    | 'id'
    | 'slot'
    | 'name'
    | 'accentColor'
    | 'weaponId'
    | 'gear'
    | 'finds'
    | 'gemFinds'
    | 'matFinds'
    | 'bossGemFinds'
    | 'bossKills'
    | 'maxDashCharges'
    | 'rerolls'
    | 'selfRevives'
    | 'pickQueue'
    | 'merchantItems'
    | 'shrineUsed'
    | 'relics'
    | 'relicOrder'
    | 'goalStats'
    | 'lsDoneGoals'
    | 'lsBoosts'
    | 'goalsDoneThisRun'
  > {
  dashCooldown: number;
  lightRadiusMult: number;
  /** Ids of the relics on offer. */
  offer: string[];
}

export type BossSnapshot = Pick<
  Enemy,
  | 'id'
  | 'kind'
  | 'bossVariant'
  | 'name'
  | 'x'
  | 'y'
  | 'vx'
  | 'vy'
  | 'radius'
  | 'hp'
  | 'maxHp'
  | 'state'
  | 'stateTimer'
  | 'spawnDuration'
  | 'telegraphDuration'
  | 'telegraphX'
  | 'telegraphY'
  | 'flashTimer'
  | 'facing'
  | 'bossPatternIndex'
  | 'slowTimer'
  | 'mark'
  | 'isDecoy'
  | 'frozen'
  | 'bossCycleState'
  | 'bossBreak'
  | 'bossBreakMax'
  | 'telegraphKind'
  | 'telegraphRadius'
>;

/** The room's layout. Sent once per room (and when a boss reshapes it), not with every snapshot. */
export interface RoomSnapshot {
  version: number;
  /** False when the current room was only altered, so guests keep its decals and effects. */
  fresh: boolean;
  tileRows: string[];
  /** Every prop the room began with; snapshots say which still stand. */
  props: Prop[];
  room: Omit<RoomState, 'tiles'>;
}

/**
 * Everything near one guest that changes from moment to moment. A lost snapshot
 * is simply replaced by the next. The number lists are made in coopCodec.ts.
 */
export interface WorldSnapshot {
  mode: ScreenMode;
  time: number;
  runTime: number;
  roomVersion: number;
  /** One digit for each hazard, in room order. */
  hazards: string;
  gateLocked: boolean;
  /** Where the mission's champions are: x, y, x, y... */
  marks: number[];
  cleared: boolean;
  party: [level: number, xp: number, xpToNext: number];
  banner: [text: string, timer: number] | null;
  roomTransitionAlpha: number;
  doorVoteCounts: number[];
  heroes: number[][];
  mobs: number[];
  bosses: BossSnapshot[];
  shots: number[];
  tints: string[];
  props: string;
  newProps: Prop[];
  /** Smashed scenery. */
  broken: string;
  pickups: number[];
  pyrePillars: PyrePillar[];
  emberOrbs: EmberOrb[];
  cinderTides: CinderTide[];
  rollingKegs: RollingKeg[];
  solarBeams: SolarBeam[];
  bossIntro: BossIntroState | null;
  fx: FxBatch | null;
  checkpoint?: number;
  overtimeKills?: number;
  wardenSpawned?: boolean;
  wardenDead?: boolean;
  extinction?: boolean;
  extinctionStartAt?: number;
  finds?: import('./missions').Find[];
  curseEndsAt?: number;
  descentFloorCleared?: number;
  descentVotes?: Record<string, 'pending' | 'continue' | 'extract'>;
}

/** Effects that started since the last batch. Guests play them out locally. */
export interface FxBatch {
  sfx: string[];
  vfx: VfxSpawnEvent[];
  /** Arguments of spawnBurst. */
  bursts: [x: number, y: number, count: number, color: string, speed: number][];
  /** Arguments of emitShockwave. */
  waves: [x: number, y: number, maxRadius: number, strength: number, maxAge: number, color: string][];
  shake: [duration: number, intensity: number] | null;
  particles: Particle[];
  texts: FloatingText[];
  rings: FlareRing[];
  arcs: LightningArc[];
  decals: Decal[];
}

export type ClientAction =
  | { type: 'pick_upgrade'; id: string }
  | { type: 'reroll_draft' }
  | { type: 'buy_merchant'; index: number }
  | { type: 'choose_shrine'; index: number }
  | { type: 'close_local_modal' }
  | { type: 'checkpoint_choice'; action: 'extract' | 'continue' }
  | { type: 'descent_choice'; action: 'extract' | 'continue' }
  | { type: 'request_restart' };

interface LobbyState {
  code: string;
  mission: Mission;
  ascensionLevel: number;
  members: LobbyMember[];
}

type HostMessage =
  | ({ type: 'room_joined'; playerId: string; slot: number } & LobbyState)
  | ({ type: 'lobby_update' } & LobbyState)
  | ({ type: 'run_started' } & LobbyState)
  | ({ type: 'run_ended' } & LobbyState)
  | { type: 'refused' }
  | { type: 'room'; room: RoomSnapshot }
  | { type: 'party'; members: PartyMember[] }
  | { type: 'state'; seq: number; snapshot: WorldSnapshot }
  | { type: 'ping' }
  | { type: 'bye' };

type GuestMessage =
  | { type: 'join'; weaponId: WeaponId; gear: Gear; canUnzip: boolean; lsBoosts?: Record<string, number>; lsGoals?: string[] }
  | { type: 'lobby_config'; weaponId: WeaponId; gear: Gear; lsBoosts?: Record<string, number>; lsGoals?: string[] }
  | { type: 'input'; seq: number; input: InputState }
  | { type: 'action'; action: ClientAction }
  | { type: 'ping' }
  | { type: 'bye' };

/** One direct connection: an ordered reliable channel, plus a lossy one that never stalls on a lost packet. */
interface Link {
  conn: DataConnection;
  fast: RTCDataChannel | null;
  lastHeard: number;
  lastSeq: number;
  /** Set on the host's side once the guest has been let into the room. */
  member: LobbyMember | null;
  canUnzip: boolean;
  /** Zipping takes a moment, so layouts queue here to arrive in order. */
  layouts: Promise<void>;
}

// Bump when the messages change, so players on an old cached page can't join a room they can't understand.
const PEER_PREFIX = 'embercrypt-v35-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_ATTEMPTS = 5;
const MAX_PLAYERS = 4;
const FAST_CHANNEL_ID = 100;
const SERVICE_TIMEOUT_MS = 12_000;
const LINK_TIMEOUT_MS = 15_000;
const PING_MS = 2_000;
const SILENCE_LIMIT_MS = 15_000;
const RECONNECT_MS = 3_000;
/** Guests only send small messages; anything bigger is junk. */
const MAX_GUEST_MESSAGE = 4_096;
/** Above this a guest can't keep up, so frames are skipped rather than queued into lag. */
const MAX_FAST_BACKLOG = 32_768;

const SERVICE_DOWN = "Couldn't reach the co-op service. Check your internet connection and try again.";
const DIRECT_BLOCKED =
  "Found the room, but your networks won't allow a direct connection. Try another network or a phone hotspot.";
const ROOM_FULL = 'That room is full (4/4).';

function asWeapon(value: unknown): WeaponId {
  return value === 'scattergun' || value === 'lance' ? value : 'wand';
}

function randomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

/** A busy snapshot shrinks several times over, so it fits in a packet or two and is rarely lost. */
function zip(text: string): Promise<ArrayBuffer> {
  return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
}

function unzip(data: ArrayBuffer): Promise<string> {
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}

/** Zips only if someone asks, and then only once. */
function zipOnce(text: string): () => Promise<ArrayBuffer> {
  let packed: Promise<ArrayBuffer> | null = null;
  return () => (packed ??= zip(text));
}

/** Three decimals is finer than a pixel or a frame, and far shorter than a raw float. */
function shortNumbers(_key: string, value: unknown): unknown {
  return typeof value === 'number' ? Math.round(value * 1000) / 1000 : value;
}

/**
 * Co-op over direct browser-to-browser connections. The host's browser owns the
 * room; PeerJS's public service only introduces the players to each other.
 */
export class NetClient {
  private peer: Peer | null = null;
  private role: NetRole = 'solo';
  private lobby: LobbyState = { code: '', mission: { kind: 'hunt', place: 1 }, ascensionLevel: 0, members: [] };
  private started = false;
  public inHub = false;
  /** Host: one per guest. Guest: just the host. */
  private links: Link[] = [];
  private seq = 0;
  private pingTimer = 0;
  private settlePending: ((error?: Error) => void) | null = null;

  public onRoomJoined?: (data: LobbyState & { playerId: string; slot: number; isHost: boolean }) => void;
  public onLobbyUpdate?: (data: LobbyState) => void;
  public onRunStarted?: (data: LobbyState) => void;
  public onRunEnded?: (data: LobbyState) => void;
  public onMemberConfig?: (playerId: string, weaponId: WeaponId, gear: Gear, ls?: { lsBoosts?: Record<string, number>; lsGoals?: string[] }) => void;
  public onGuestInput?: (fromPlayerId: string, input: InputState) => void;
  public onGuestAction?: (fromPlayerId: string, action: ClientAction) => void;
  /** Someone joined a run that is already going. */
  public onGuestJoined?: (member: LobbyMember) => void;
  public onGuestLeft?: (playerId: string) => void;
  public onHostRoom?: (room: RoomSnapshot) => void;
  public onHostState?: (snapshot: WorldSnapshot) => void;
  public onHostParty?: (members: PartyMember[]) => void;
  public onHostLeft?: () => void;

  constructor() {
    // Closing the tab should free the others at once, not after the silence limit.
    window.addEventListener('pagehide', () => {
      for (const link of this.links) this.sendTo(link, { type: 'bye' });
    });
  }

  public isConnected(): boolean {
    return this.links.length > 0;
  }

  /** Resolves once the room is open, or quietly if disconnect() cancels it. */
  public async hostRoom(weaponId: WeaponId, gear: Gear, ascensionLevel: number, mission: Mission, ls?: { lsBoosts: Record<string, number>; lsGoals: string[] }): Promise<void> {
    this.disconnect();
    return this.attempt(async (isCurrent, settle) => {
      const { Peer } = await import('peerjs');
      if (!isCurrent()) return;

      const open = (attemptsLeft: number): void => {
        const code = randomCode();
        const peer = new Peer(PEER_PREFIX + code);
        this.peer = peer;
        let ready = false;

        peer.on('open', () => {
          if (ready || this.peer !== peer) return;
          ready = true;
          this.role = 'host';
          this.started = true;
          this.inHub = true;
          const self: LobbyMember = { playerId: 'p1', slot: 0, name: 'P1', weaponId, gear, isHost: true, lsBoosts: ls?.lsBoosts, lsGoals: ls?.lsGoals };
          const cleanMission = { ...mission, modifiers: readModifiers(mission.modifiers) };
          this.lobby = { code, mission: cleanMission, ascensionLevel, members: [self] };
          this.startPings();
          settle();
          this.onRoomJoined?.({ ...this.lobby, playerId: 'p1', slot: 0, isHost: true });
        });
        peer.on('connection', (conn) => this.acceptGuest(conn));
        peer.on('disconnected', () => this.reopenLobby(peer));
        peer.on('error', (err) => {
          if (ready || this.peer !== peer) return;
          if (err.type === 'unavailable-id' && attemptsLeft > 1) {
            peer.destroy();
            open(attemptsLeft - 1);
          } else {
            settle(new Error(SERVICE_DOWN));
          }
        });
      };
      open(CODE_ATTEMPTS);
    }, SERVICE_TIMEOUT_MS);
  }

  /** Resolves once the host has let us in, or quietly if disconnect() cancels it. */
  public async joinRoom(code: string, weaponId: WeaponId, gear: Gear, ls?: { lsBoosts: Record<string, number>; lsGoals: string[] }): Promise<void> {
    this.disconnect();
    return this.attempt(async (isCurrent, settle) => {
      const { Peer } = await import('peerjs');
      if (!isCurrent()) return;
      const peer = new Peer();
      this.peer = peer;

      peer.on('open', () => {
        if (this.peer !== peer || this.links.length > 0) return;
        const conn = peer.connect(PEER_PREFIX + code, { serialization: 'raw', reliable: true });
        const link = this.createLink(conn);
        this.links = [link];
        window.setTimeout(() => {
          if (isCurrent()) settle(new Error(DIRECT_BLOCKED));
        }, LINK_TIMEOUT_MS);

        conn.on('open', () => this.sendTo(link, { type: 'join', weaponId, gear, canUnzip: 'DecompressionStream' in window, lsBoosts: ls?.lsBoosts, lsGoals: ls?.lsGoals }));
        conn.on('close', () => {
          if (!this.links.includes(link)) return;
          if (isCurrent()) settle(new Error(DIRECT_BLOCKED));
          else this.loseHost();
        });
        this.listen(link, (msg) => this.handleHostMessage(msg as HostMessage, link, settle));
      });
      peer.on('error', (err) => {
        // Once we're in, the introduction service no longer matters.
        if (this.peer !== peer || !isCurrent()) return;
        if (err.type === 'peer-unavailable') {
          settle(new Error(`Room "${code}" not found. Check the code with your host.`));
        } else if (err.type === 'webrtc') {
          settle(new Error(DIRECT_BLOCKED));
        } else {
          settle(new Error(SERVICE_DOWN));
        }
      });
    }, SERVICE_TIMEOUT_MS);
  }

  public updateLobbyConfig(weaponId: WeaponId, gear: Gear, ascensionLevel?: number, ls?: { lsBoosts: Record<string, number>; lsGoals: string[] }): void {
    if (this.role === 'guest') {
      this.sendTo(this.links[0], { type: 'lobby_config', weaponId, gear, lsBoosts: ls?.lsBoosts, lsGoals: ls?.lsGoals });
    } else if (this.role === 'host') {
      if (ascensionLevel !== undefined) this.lobby.ascensionLevel = ascensionLevel;
      this.setMemberHero('p1', weaponId, gear, ls);
    }
  }

  public startRun(): void {
    if (this.role !== 'host') return;
    this.started = true;
    this.inHub = false;
    this.broadcast({ type: 'run_started', ...this.lobby });
    this.onRunStarted?.(this.lobby);
  }

  public updateMission(mission: Mission): void {
    if (this.role !== 'host') return;
    this.lobby.mission = { ...mission, modifiers: readModifiers(mission.modifiers) };
    this.publishLobby();
  }

  /** Host: marks the party back in the walkable hub and updates everyone's lobby state. */
  public returnToHub(): void {
    if (this.role !== 'host') return;
    this.started = true;
    this.inHub = true;
    this.publishLobby();
  }

  /** Host: takes everyone back to the lobby to pick another mission. */
  public reopenLobbyScreen(): void {
    if (this.role !== 'host') return;
    this.started = false;
    this.inHub = false;
    this.broadcast({ type: 'run_ended', ...this.lobby });
    this.onRunEnded?.(this.lobby);
  }

  /** Held keys and aim may be lost and replaced; presses (reliable) must arrive. */
  public sendGuestInput(input: InputState, reliable: boolean): void {
    const link = this.links[0];
    if (this.role !== 'guest' || !link) return;
    const msg: GuestMessage = { type: 'input', seq: ++this.seq, input };
    if (reliable) this.sendTo(link, msg);
    else this.sendFast(link, JSON.stringify(msg, shortNumbers));
  }

  public sendGuestAction(action: ClientAction): void {
    if (this.role === 'guest') this.sendTo(this.links[0], { type: 'action', action });
  }

  /** Who to send snapshots to. */
  public guestIds(): string[] {
    return this.guests().map((l) => l.member!.playerId);
  }

  public sendHostRoom(room: RoomSnapshot, playerIds: string[]): void {
    const raw = JSON.stringify({ type: 'room', room } satisfies HostMessage, shortNumbers);
    const packed = zipOnce(raw);
    for (const link of this.guests()) {
      if (!playerIds.includes(link.member!.playerId)) continue;
      link.layouts = link.layouts.then(async () => {
        const data = link.canUnzip ? await packed() : raw;
        if (link.conn.open) void link.conn.send(data);
      });
    }
  }

  public sendHostParty(members: PartyMember[]): void {
    this.broadcast({ type: 'party', members });
  }

  public sendHostSnapshot(playerId: string, snapshot: WorldSnapshot): void {
    const link = this.guests().find((l) => l.member!.playerId === playerId);
    if (!link) return;
    const raw = JSON.stringify({ type: 'state', seq: ++this.seq, snapshot } satisfies HostMessage, shortNumbers);
    if (link.canUnzip) void zip(raw).then((packed) => this.sendFast(link, packed));
    else this.sendFast(link, raw);
  }

  /** Leaves the room. Also cancels a connection attempt that is still running. */
  public disconnect(): void {
    const { peer, links } = this;
    this.peer = null;
    this.links = [];
    this.role = 'solo';
    this.started = false;
    this.inHub = false;
    window.clearInterval(this.pingTimer);
    for (const link of links) this.sendTo(link, { type: 'bye' });
    if (peer) {
      // Give the goodbye a moment to leave before the connection is torn down.
      window.setTimeout(() => peer.destroy(), links.length > 0 ? 200 : 0);
    }
    this.settlePending?.();
  }

  /** Runs one connection attempt. Only the first settle() counts; failure leaves nothing half-open. */
  private attempt(
    run: (isCurrent: () => boolean, settle: (error?: Error) => void) => Promise<void>,
    serviceTimeoutMs: number
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const settle = (error?: Error): void => {
        if (this.settlePending !== settle) return;
        this.settlePending = null;
        window.clearTimeout(timer);
        if (error) {
          this.disconnect();
          reject(error);
        } else {
          resolve();
        }
      };
      this.settlePending = settle;
      const timer = window.setTimeout(() => {
        // A link in progress means the service answered; that stage has its own time limit.
        if (this.links.length === 0) settle(new Error(SERVICE_DOWN));
      }, serviceTimeoutMs);
      run(() => this.settlePending === settle, settle).catch(() => settle(new Error(SERVICE_DOWN)));
    });
  }

  /** The service can drop an idle host. Guests already in are unaffected, but new ones need it back. */
  private reopenLobby(peer: Peer): void {
    window.setTimeout(() => {
      if (this.peer !== peer || this.role !== 'host') return;
      if (!peer.disconnected || peer.destroyed) return;
      peer.reconnect();
      this.reopenLobby(peer);
    }, RECONNECT_MS);
  }

  private createLink(conn: DataConnection): Link {
    const link: Link = { conn, fast: null, lastHeard: performance.now(), lastSeq: 0, member: null, canUnzip: false, layouts: Promise.resolve() };
    // PeerJS also reports these as a close, which is where they are handled.
    conn.on('error', () => {});
    return link;
  }

  private listen(link: Link, handle: (msg: HostMessage | GuestMessage) => void): void {
    const receive = (raw: unknown): void => {
      // Only the host zips, and only towards guests.
      if (raw instanceof ArrayBuffer && this.role === 'guest') {
        void unzip(raw).then(receive, () => {});
        return;
      }
      if (typeof raw !== 'string' || !this.links.includes(link)) return;
      if (this.role === 'host' && raw.length > MAX_GUEST_MESSAGE) return;
      let msg: HostMessage | GuestMessage | null;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      link.lastHeard = performance.now();
      handle(msg);
    };
    link.conn.on('data', receive);
    link.conn.on('open', () => {
      link.lastHeard = performance.now();
      const fast = link.conn.peerConnection.createDataChannel('fast', {
        negotiated: true,
        id: FAST_CHANNEL_ID,
        ordered: false,
        maxRetransmits: 0,
      });
      fast.binaryType = 'arraybuffer';
      fast.onmessage = (ev) => receive(ev.data);
      link.fast = fast;
    });
  }

  private acceptGuest(conn: DataConnection): void {
    if (this.role !== 'host') {
      conn.close();
      return;
    }
    const link = this.createLink(conn);
    this.links.push(link);
    conn.on('close', () => this.dropGuest(link));
    this.listen(link, (msg) => this.handleGuestMessage(msg as GuestMessage, link));
  }

  private handleGuestMessage(msg: GuestMessage, link: Link): void {
    if (msg.type === 'bye') {
      this.dropGuest(link);
      return;
    }
    if (msg.type === 'join') {
      link.canUnzip = msg.canUnzip === true && 'CompressionStream' in window;
      if (!link.member) this.admitGuest(link, asWeapon(msg.weaponId), msg.gear, { lsBoosts: msg.lsBoosts, lsGoals: msg.lsGoals });
      return;
    }
    if (!link.member) return;
    const { playerId } = link.member;
    if (msg.type === 'lobby_config') {
      const weaponId = asWeapon(msg.weaponId);
      // During a mission the hero is fixed, but gear may be changed for the next one; in the hub both update live.
      if (!this.started || this.inHub || weaponId === link.member.weaponId) {
        const gear = readGear(msg.gear, weaponId);
        const ls = { lsBoosts: msg.lsBoosts, lsGoals: msg.lsGoals };
        this.setMemberHero(playerId, weaponId, gear, ls);
        this.onMemberConfig?.(playerId, weaponId, gear, ls);
      }
    } else if (msg.type === 'input') {
      if (!msg.input || typeof msg.input !== 'object' || typeof msg.seq !== 'number') return;
      const { dashPressed, casts, interactPressed } = msg.input;
      const isPress = dashPressed || casts || interactPressed;
      if (msg.seq <= link.lastSeq && !isPress) return;
      link.lastSeq = Math.max(link.lastSeq, msg.seq);
      this.onGuestInput?.(playerId, msg.input);
    } else if (msg.type === 'action') {
      if (msg.action && typeof msg.action === 'object') this.onGuestAction?.(playerId, msg.action);
    }
  }

  private admitGuest(link: Link, weaponId: WeaponId, gear: unknown, ls?: { lsBoosts?: Record<string, number>; lsGoals?: string[] }): void {
    const { members } = this.lobby;
    if (members.length >= MAX_PLAYERS) {
      this.sendTo(link, { type: 'refused' });
      return;
    }
    let slot = 1;
    while (members.some((m) => m.slot === slot)) slot++;
    const playerId = `p${slot + 1}`;
    link.member = { playerId, slot, name: `P${slot + 1}`, weaponId, gear: readGear(gear, weaponId), isHost: false, lsBoosts: ls?.lsBoosts, lsGoals: ls?.lsGoals };
    this.lobby.members = [...members, link.member].sort((a, b) => a.slot - b.slot);
    this.sendTo(link, { type: 'room_joined', ...this.lobby, playerId, slot });
    this.publishLobby();
    if (this.started) {
      this.sendTo(link, { type: 'run_started', ...this.lobby });
      this.onGuestJoined?.(link.member);
    }
  }

  private dropGuest(link: Link): void {
    if (!this.links.includes(link)) return;
    this.links = this.links.filter((l) => l !== link);
    link.conn.close();
    const { member } = link;
    if (!member) return;
    this.lobby.members = this.lobby.members.filter((m) => m.playerId !== member.playerId);
    this.publishLobby();
    this.onGuestLeft?.(member.playerId);
  }

  private setMemberHero(playerId: string, weaponId: WeaponId, gear: Gear, ls?: { lsBoosts?: Record<string, number>; lsGoals?: string[] }): void {
    const member = this.lobby.members.find((m) => m.playerId === playerId);
    if (member) Object.assign(member, { weaponId, gear, lsBoosts: ls?.lsBoosts ?? member.lsBoosts, lsGoals: ls?.lsGoals ?? member.lsGoals });
    this.publishLobby();
  }

  private publishLobby(): void {
    this.broadcast({ type: 'lobby_update', ...this.lobby });
    this.onLobbyUpdate?.(this.lobby);
  }

  private handleHostMessage(msg: HostMessage, link: Link, settle: (error?: Error) => void): void {
    switch (msg.type) {
      case 'room_joined':
        this.role = 'guest';
        this.startPings();
        settle();
        this.onRoomJoined?.({ ...msg, isHost: false });
        break;
      case 'refused':
        settle(new Error(ROOM_FULL));
        break;
      case 'lobby_update':
        this.onLobbyUpdate?.(msg);
        break;
      case 'run_started':
        this.onRunStarted?.(msg);
        break;
      case 'run_ended':
        this.onRunEnded?.(msg);
        break;
      case 'room':
        this.onHostRoom?.(msg.room);
        break;
      case 'state':
        if (msg.seq <= link.lastSeq) return;
        link.lastSeq = msg.seq;
        this.onHostState?.(msg.snapshot);
        break;
      case 'party':
        this.onHostParty?.(msg.members);
        break;
      case 'bye':
        this.loseHost();
        break;
    }
  }

  private loseHost(): void {
    this.disconnect();
    this.onHostLeft?.();
  }

  private startPings(): void {
    window.clearInterval(this.pingTimer);
    this.pingTimer = window.setInterval(() => {
      const now = performance.now();
      for (const link of this.links) {
        if (now - link.lastHeard > SILENCE_LIMIT_MS) {
          if (this.role === 'host') this.dropGuest(link);
          else this.loseHost();
        } else {
          this.sendTo(link, { type: 'ping' });
        }
      }
    }, PING_MS);
  }

  private guests(): Link[] {
    return this.role === 'host' ? this.links.filter((l) => l.member) : [];
  }

  private broadcast(msg: HostMessage): void {
    for (const link of this.guests()) this.sendTo(link, msg);
  }

  private sendTo(link: Link | undefined, msg: HostMessage | GuestMessage): void {
    if (link?.conn.open) void link.conn.send(JSON.stringify(msg, shortNumbers));
  }

  private sendFast(link: Link, data: string | ArrayBuffer): void {
    const channel = link.fast?.readyState === 'open' ? link.fast : link.conn.dataChannel;
    if (channel?.readyState !== 'open' || channel.bufferedAmount >= MAX_FAST_BACKLOG) return;
    if (typeof data === 'string') channel.send(data);
    else channel.send(data);
  }
}
