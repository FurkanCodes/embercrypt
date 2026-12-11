import type { SfxName, SoundEngine } from '../audio';
import type { GateModifierId } from '../cryptMastery';
import type { CombatReport } from '../diagnostics';
import type { Mission } from '../missions';
import type { NetClient, NetRole } from '../net';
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
  MuzzleFlash,
  Particle,
  Pickup,
  Player,
  Projectile,
  Prop,
  PyrePillar,
  Rect,
  EchoCast,
  LaterAct,
  RollingKeg,
  Scorch,
  RoomState,
  SaveRecords,
  ScreenMode,
  ShockwaveEvent,
  SolarBeam,
  Vec2,
  VfxSpawnEvent,
} from '../types';

export interface EngineHost {
  mode: ScreenMode;
  role: NetRole;
  localPlayerId: string;
  selectedAscension: number;
  /** For the test arena: what each hit did, and what it cost a hero. */
  onDamage?: (damage: number, source: string) => void;
  onHurt?: (lost: number, warded: number, srcX: number, srcY: number) => void;
  selectedMission: Mission;
  /** Viral Last Stand slice is running (solo, move-only). */
  viralLastStand: boolean;
  players: Player[];
  room: RoomState;
  shadowOccluders: Rect[];
  enemies: Enemy[];
  projectiles: Projectile[];
  particles: Particle[];
  ambientParticles: Particle[];
  muzzleFlashes: MuzzleFlash[];
  floatingTexts: FloatingText[];
  lightningArcs: LightningArc[];
  flareRings: FlareRing[];
  camX: number;
  camY: number;
  shockwaves: ShockwaveEvent[];
  pyrePillars: PyrePillar[];
  emberOrbs: EmberOrb[];
  cinderTides: CinderTide[];
  rollingKegs: RollingKeg[];
  scorches: Scorch[];
  echoes: EchoCast[];
  later: LaterAct[];
  solarBeams: SolarBeam[];
  vfxEvents: VfxSpawnEvent[];
  bossIntro: BossIntroState;
  pickups: Pickup[];
  props: Prop[];
  /** The props this room began with, which snapshots count from. */
  roomProps: Prop[];
  decals: Decal[];

  partyLevel: number;
  partyXp: number;
  partyXpToNext: number;
  readonly player: Player;
  nearbyInteractable: Prop | null;
  doorVoteCounts: number[];
  roomCode: string;
  lobbyMembers: import('../net').LobbyMember[];
  lobbyError: string;
  /** Guest: the host's version number for the room we are in (0 = none received yet). */
  hostRoomVersion: number;
  /** Guest: place players directly on the next snapshot, because the room just changed. */
  snapActors: boolean;
  lastHostStateAt: number;
  lastUiSignature: string;

  time: number;
  hitStopTimer: number;
  slowMoTimer: number;
  slowMoScale: number;
  camKickX: number;
  camKickY: number;
  shakeTimer: number;
  shakeIntensity: number;
  roomTransitionAlpha: number;
  bannerText: string;
  bannerTimer: number;
  /** Last Stand first-Release lesson is currently on screen (slows solo time). */
  releaseLessonActive: boolean;
  /** Real-clock timestamp the current lesson showing began (4s timeout uses real time). */
  releaseLessonShownAt: number;
  /** How many times the lesson has been shown this run (max 3). */
  releaseLessonCount: number;
  /** Real-clock time before which the lesson may not show again. */
  releaseLessonReadyAt: number;
  roomVersion: number;
  activeCheckpoint: number;
  descentFloorsCleared: number;
  descentExtractedFloor: number;
  activeModifiers: GateModifierId[];
  records: SaveRecords;
  combatReports: Record<string, CombatReport>;

  readonly input: InputState;
  readonly sound: SoundEngine;
  net?: NetClient;
  screenToWorld?: (sx: number, sy: number) => { x: number; y: number };

  /** With a place, only players near it hear it. */
  emitSfx(name: SfxName, at?: Vec2): void;
  emitVfx(id: string, x: number, y: number, angle?: number, scale?: number): void;
  playSfxByName(name: string): void;
  hasModifier(id: GateModifierId): boolean;
  setMode(next: ScreenMode): void;
  showBanner(text: string, duration?: number): void;
  spawnBurst(x: number, y: number, count: number, color: string, speed: number): void;
  spawnFloatingText(x: number, y: number, text: string, color: string, fit?: FloatingText['fit']): void;
  addShake(duration: number, intensity: number, at?: Vec2): void;
  addCameraKick(dx: number, dy: number): void;
  emitShockwave(x: number, y: number, maxRadius: number, strength: number, maxAge: number, color: string): void;
  spawnPickup(kind: Pickup['kind'], x: number, y: number, value: number): void;
  saveRecords(wonRun?: boolean): void;
  winRun(): void;
  openCheckpoint(checkpointNumber: number): void;
  resolveCheckpoint(action: 'extract' | 'continue'): void;
  resolveDescentChoice(action: 'extract' | 'continue', playerId?: string): void;
  settleDescentExtraction(floorsCleared: number): void;
  checkPartyWipe(): void;
  pushSnapshotNow(): void;
  /** Takes the items and gems dropped for this player since it last looked. */
  takeFinds(): void;
  startNewRun(): void;
  startViralLastStand(): void;
  startCoopRun(members: import('../net').LobbyMember[], ascension: number): void;
  initGuestRun(members: import('../net').LobbyMember[], ascension: number): void;
  enterSharedRoom(room: RoomState, fresh: boolean): void;
  enterHub(): void;
  enterLobby(): void;
  /** Leaving a mission early costs items, unless it wasn't this player's doing. */
  returnToTitle(keepFinds?: boolean): void;
  handlePlayerAction(playerId: string, action: import('../net').ClientAction): void;
  onModeChange?: (mode: ScreenMode) => void;
  onLobbySync?: () => void;
}
