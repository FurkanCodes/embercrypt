import { resetPops } from './passiveEffects';
import { resetReactions } from './reactions';
import { CombatReport, createCombatReport } from '../diagnostics';
import { masteryXpFor, missionShare } from '../mastery';
import { earnMastery, togglePassive, unlockSkill, type MasteryGain } from '../stash';
import { sweepGems } from './loot';
import { isDropped } from '../materials';
import { addMissionRecord, type MissionRecord } from '../missionLog';
import { isSfxName, MusicTrack, SfxName, SoundEngine } from '../audio';
import { ClientAction, LobbyMember, NetClient, NetRole } from '../net';
import { generateArea } from '../areas';
import type { LawId } from '../laws';
import { LAST_STAND, DESCENT, tierFor } from '../balance';
import {
  type CosmeticId,
  evaluateTrials,
  type GateModifierId,
  gateRewardMult,
  readModifiers,
  type TrialDef,
} from '../cryptMastery';
import { computeDescentHaul, getDescentFloor, pickSafePocketIndex } from '../descent';
import { heatLimit } from '../skills';
import { getSettings } from '../settings';
import type { GearSlot } from '../gear';
import { runGearFor } from '../gear';
import { generateHubRoom, HUB_SPAWN } from '../hub';
import { Mission, missionName, MissionKind, SEALS, SURVIVE_SEC } from '../missions';
import { updateMission } from './missionRun';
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
  BossVariant,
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
  EchoCast,
  LaterAct,
  RollingKeg,
  Scorch,
  RoomState,
  RoomType,
  SaveRecords,
  ScreenMode,
  ShockwaveEvent,
  ShrineOption,
  SolarBeam,
  UpgradeDef,
  Vec2,
  VfxSpawnEvent,
  WeaponId,
} from '../types';
import { Materials, materialsFor, MATERIALS } from '../materials';
import {
  applyLoadout,
  bankMaterials,
  chooseForm,
  chooseLaw,
  clearLoadout,
  commitDescentFinds,
  completeTrials,
  equipCosmetic,
  getCryptMasteryState,
  getLsState,
  recordGoalsCompleted,
  practiseSkills,
  equipSkill,
  bankLoot,
  Find,
  findGem,
  findItem,
  gearFor,
  GemFind,
  recordModeWin,
  refreshMerchantStock,
  renameLoadout,
  resolveBossDrop,
  saveLoadout,
  SavedLoadout,
  socketGem,
  wear,
} from '../stash';
import { rollMerchantInventory, rollUpgradeChoices } from '../upgrades';
import { completedGoalIds, ensureGoalStats, goalById, goalToastText, lsHeroOpen } from '../goals';
import { updateEnemies } from './ai';
import { getBossSubtitle, updateSolarBeams } from './bosses';
import { extractShadowOccluders } from './collision';
import { updateProjectiles } from './combat';
import { packMember } from './coopCodec';
import { FxOutbox, fxNear } from './coopFx';
import { attachNetHandlers, buildRoomSnapshot, buildSnapshotFor } from './coopSync';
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
  grantRelic,
  handlePlayerAction as processPlayerAction,
  openRelicDraft,
  owePick,
  syncLocalModalToScreenMode,
  updatePickups,
  updateRevives,
} from './progression';
import {
  clamp,
  createInitialPlayer,
  defaultInput,
  loadRecordsFromStorage,
  isNearView,
  refreshHubPlayer,
  saveRecordsToStorage,
  applyGateModifiersToPlayer,
  xpForLevel,
} from './helpers';

let nextShockwaveId = 1;

const MAX_FLOATING_TEXTS = 24;
const SNAPSHOT_SEC = 1 / 30;
/** How long a found item is shown. */
const FIND_CARD_SEC = 4.5;
/** Enemies left standing when the next wave rises. */
const NEXT_WAVE_AT = 2;
/** Silence from the host before a guest is told why the screen has stopped. */
const HOST_STALL_MS = 1500;
/** Least time between two freezes in an area, where a crowd could chain them. */
/** How close everyone must be for the boss gate to open. */
const GATHER_REACH = 72;
const HIT_STOP_REST = 0.14;
/** Drops of the same kind land in one pile if they are this close. */
const PILE_REACH = 22;

export class GameEngine implements EngineHost {
  public mode: ScreenMode = 'title';
  public role: NetRole = 'solo';
  public localPlayerId = 'p1';
  public selectedWeapon: WeaponId = 'wand';
  public selectedAscension = 0;
  public onDamage?: (damage: number, source: string) => void;
  public onHurt?: (lost: number, warded: number, srcX: number, srcY: number) => void;
  public selectedMission: Mission = { kind: 'hunt', place: 1 };
  /** Viral Last Stand slice: Play goes straight into a move-only Last Stand. */
  public viralLastStand = false;
  /** Set when the Level Designer is testing a room. Records aren't saved then. */
  public playtest: Playtest | null = null;
  /** Builds the same areas every solo run, for testing. Such runs aren't recorded. */
  public areaSeed: number | undefined;
  /** ?at= test link: a Last Stand run jumped to a later second. Nothing from it is saved. */
  public atLink = false;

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
  public scorches: Scorch[] = [];
  public echoes: EchoCast[] = [];
  public later: LaterAct[] = [];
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
  public roomProps: Prop[] = [];
  public decals: Decal[] = [];

  public partyLevel = 1;
  public partyXp = 0;
  public partyXpToNext = xpForLevel(1, 1);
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
  public releaseLessonActive = false;
  public releaseLessonShownAt = 0;
  public releaseLessonCount = 0;
  public releaseLessonReadyAt = 0;
  public roomVersion = 1;
  public activeCheckpoint = 0;
  public descentFloorsCleared = 0;
  public descentExtractedFloor = 0;
  public activeModifiers: GateModifierId[] = [];
  public newTrials: TrialDef[] = [];
  /** Per-player combat telemetry for post-death diagnostics (never persisted). */
  public combatReports: Record<string, CombatReport> = {};
  /** Goes up on entering a room, but not when a boss reshapes the current one. */
  public roomsEntered = 0;
  public endlessVictoryTriggered = false;

  /** What this player found in this mission. */
  public finds: Find[] = [];
  /** What the last finished mission did for the hero's mastery. */
  public masteryGain: MasteryGain | null = null;
  public materialsGain: Materials = {};
  /** Picked up this run, and saved already. */
  public materialsFound: Materials = {};
  private materialsTaken: Materials = {};
  /** Already paid this run, so going on after a win only pays for what is new. */
  private bankedMaterials: Materials = {};
  /** Finds still to be shown during play, the current one first. */
  public findCards: (Find | GemFind)[] = [];
  public findCardTimer = 0;
  private findsTaken = 0;
  private bossKillsTaken: Record<BossVariant, number> = { warden: 0, shade: 0, seraph: 0 };
  private gemsTaken = 0;
  private bossGemsTaken = 0;
  /** False once the mission is won or lost, when nothing more can be lost. */
  private findsAtRisk = false;
  /** Guards against double-settling XP, Gold, and Materials for the same run. */
  private runSettled = false;
  public lastBanked = { gold: 0 };
  /** Best survival time before this run, so the death screen can mark a new record. */
  public bestSurviveAtStart = 0;
  /** While the Ember Altar is open the hero aims here, not at the mouse. */
  public practiceAim: { x: number; y: number } | null = null;
  /** The gem this mission gave, once it is won. */
  public gemsFound: GemFind[] = [];
  private bankedGold = 0;

  private hitStopRest = 0;
  private inHitStop = false;
  private snapshotTimer = 0;
  private readonly fxOutbox = new FxOutbox();
  private sentRoom: RoomState | null = null;
  private sentRoomVersion = 0;
  private knownGuests = new Set<string>();
  private sentParty = '';
  private guestInputTimer = 0;

  public records: SaveRecords = loadRecordsFromStorage();
  public readonly input: InputState = defaultInput();

  public onModeChange?: (mode: ScreenMode) => void;
  public onLobbySync?: () => void;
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

  private readonly lastSfxAt = new Map<string, number>();

  public emitSfx(name: SfxName, at?: Vec2): void {
    // The same sound twice inside 40ms can't be told apart, and a crowd would make dozens.
    const now = performance.now();
    const recent = (key: string): boolean => {
      if (now - (this.lastSfxAt.get(key) ?? -Infinity) < 40) return true;
      this.lastSfxAt.set(key, now);
      return false;
    };
    if ((!at || isNearView(this, at.x, at.y)) && !recent(name)) this.sound[name]();
    // Kept apart by place, so a fight elsewhere doesn't silence a guest's own.
    const place = at && this.room.area ? `${Math.round(at.x / 300)},${Math.round(at.y / 300)}` : '';
    if (this.role === 'host' && !recent(`${name}@${place}`)) this.fxOutbox.sound(name, at);
  }

  /** Plays a sound named by the network; ignores anything outside the SFX allowlist. */
  public playSfxByName(name: string): void {
    if (isSfxName(name)) this.sound[name]();
  }

  public setMode(next: ScreenMode): void {
    if (this.mode === next) return;
    if (next === 'victory') {
      if (!this.runSettled) {
        this.masteryGain = null;
        this.materialsGain = {};
        this.takeFinds();
        if (this.isDescent() && !this.playtest && this.areaSeed === undefined && this.room?.roomType !== 'hub') {
          this.settleDescentExtraction(Math.max(this.descentFloorsCleared, this.room?.floor ?? 1));
        } else {
          this.runSettled = true;
          this.findsAtRisk = false;
          this.bankRunLoot();
          this.finishMission('won');
        }
      } else {
        this.findsAtRisk = false;
      }
    } else if (next === 'gameover') {
      if (!this.runSettled) {
        this.masteryGain = null;
        this.materialsGain = {};
        this.takeFinds();
        if (this.isDescent() && !this.playtest && this.areaSeed === undefined && this.room?.roomType !== 'hub') {
          this.settleDescentWipe();
        } else {
          this.runSettled = true;
          this.forfeitFinds(false);
          this.bankRunLoot();
          this.finishMission('died');
        }
      } else {
        // The win was already paid in full at the Warden's death. Dying in Extinction pays
        // only the delta (extra minutes + Overtime bounties) — never the win a second time.
        const m = this.room?.mission;
        if (m?.kind === 'survive' && m.extinction && !m.extinctionSettled && !this.atLink) {
          m.extinctionSettled = true;
          // Bank what Extinction picked up (gold + finds), then show only Extinction's earnings.
          this.takeFinds();
          this.bankRunLoot();
          this.masteryGain = null;
          this.payMaterials('survive', true);
          this.settleTrials('survive', true, false);
        }
        this.findsAtRisk = false;
      }
    } else if (next === 'playing' && (this.mode === 'victory' || this.mode === 'gameover')) {
      // A new run, or on into the endless floors: what was won is safe.
      this.startFinds();
    }
    this.mode = next;
    // What was found or lost may have changed our gear for the next run.
    if (next === 'victory' || next === 'gameover') this.shareHero();
    this.syncMusicTrack();
    this.onModeChange?.(next);
  }

  private syncMusicTrack(): void {
    let track: MusicTrack = 'none';
    if (
      this.mode === 'title' ||
      this.mode === 'heroes' ||
      this.mode === 'missions' ||
      this.mode === 'coop' ||
      this.mode === 'records' ||
      this.mode === 'lobby'
    ) {
      track = 'title';
    } else if (
      this.mode === 'playing' ||
      this.mode === 'merchant' ||
      this.mode === 'shrine'
    ) {
      if (this.room.isBossRoom || (this.room.mission?.kind === 'survive' && this.room.mission.wardenSpawned && !this.room.mission.wardenDead)) track = 'boss';
      else if (this.room.roomType === 'merchant' || this.room.roomType === 'shrine' || this.room.roomType === 'hub')
        track = 'merchant';
      else track = this.room.biome;
    }
    this.sound.setMusicTrack(track);
  }

  public saveRecords(wonRun = false): void {
    if (this.role === 'guest' || this.playtest || this.atLink || this.areaSeed !== undefined) return;
    const prev = this.records;
    const winsByWeapon = { ...prev.winsByWeapon };
    let fastest = prev.fastestClearSec;
    let unlockedAsc = prev.unlockedAscension;

    const p = this.player;
    const totalScore = this.players.reduce((sum, pl) => sum + pl.score, 0);

    const isDescent = this.isDescent();
    if (wonRun) winsByWeapon[p.weaponId] = (winsByWeapon[p.weaponId] ?? 0) + 1;
    if (wonRun && isDescent) {
      const runSec = Math.round(p.runTime);
      if (fastest === null || runSec < fastest) {
        fastest = runSec;
      }
      unlockedAsc = Math.min(3, Math.max(unlockedAsc, p.ascensionLevel + 1));
    }

    this.records = {
      bestScore: Math.max(prev.bestScore, totalScore),
      bestFloor: isDescent ? Math.max(prev.bestFloor, this.room.floor) : prev.bestFloor,
      winsByWeapon,
      fastestClearSec: fastest,
      bestSurviveSec:
        this.selectedMission.kind === 'survive' && !isDescent
          ? Math.max(prev.bestSurviveSec ?? 0, Math.round(p.runTime))
          : (prev.bestSurviveSec ?? 0),
      unlockedAscension: unlockedAsc,
    };
    saveRecordsToStorage(this.records);
  }

  private startFinds(): void {
    this.finds = [];
    this.findCards = [];
    this.gemsFound = [];
    this.materialsFound = {};
    this.findsAtRisk = true;
  }

  /** Commits Safe Pocket + all unbanked Descent finds and Depth-Multiplied materials once. */
  /** Form practice from run skills — Last Stand run builds are never saved, so they practise nothing. */
  private practiseRunForms(won: boolean): string[] {
    return this.selectedMission.kind === 'survive' ? [] : practiseSkills(this.player.gear.skills, missionShare(won, this.player.runTime));
  }

  public settleDescentExtraction(floorsCleared: number): void {
    if (this.runSettled || this.playtest || this.areaSeed !== undefined || this.room?.roomType === 'hub') return;
    this.takeFinds();
    this.masteryGain = null;
    this.materialsGain = {};
    const keptFinds = this.finds.filter((f) => !f.lost);
    commitDescentFinds(this.player.weaponId, keptFinds);
    const haul = computeDescentHaul({
      floorsCleared,
      seconds: this.player.runTime,
      ascension: this.player.ascensionLevel,
      pickedMaterials: this.materialsFound,
      finds: this.finds,
      modifierMult: gateRewardMult(this.activeModifiers),
    });
    const newlyBanked: Materials = {};
    for (const { id } of MATERIALS) {
      const alreadyPaid = (this.materialsFound[id] ?? 0) + (this.bankedMaterials[id] ?? 0);
      const total = haul.combined[id] ?? 0;
      const more = total - alreadyPaid;
      if (more <= 0) continue;
      newlyBanked[id] = more;
      this.materialsGain[id] = more;
      this.bankedMaterials[id] = (this.bankedMaterials[id] ?? 0) + more;
    }
    if (Object.keys(newlyBanked).length > 0) bankMaterials(newlyBanked);
    this.bankRunLoot();
    const xp = masteryXpFor('descent', true, this.player.runTime);
    if (xp > 0) this.masteryGain = earnMastery(this.player.weaponId, xp);
    const forms = this.practiseRunForms(true);
    this.masteryGain?.rewards.push(...forms);
    this.descentExtractedFloor = Math.max(this.descentExtractedFloor, floorsCleared);
    this.settleTrials('descent', true);
    this.logMission('won');
    this.findsAtRisk = false;
    this.runSettled = true;
    this.shareHero();
  }

  /** Settles a Descent wipe: keeps only Safe Pocket item + Secured materials; forfeits At-Risk bonus & extra drops. */
  private settleDescentWipe(): void {
    const spIdx = pickSafePocketIndex(this.finds);
    if (spIdx >= 0) {
      commitDescentFinds(this.player.weaponId, [this.finds[spIdx]]);
    }
    this.finds.forEach((f, idx) => {
      if (idx !== spIdx) f.lost = true;
      f.safePocket = idx === spIdx;
    });
    const haul = computeDescentHaul({
      floorsCleared: this.descentFloorsCleared,
      seconds: this.player.runTime,
      ascension: this.player.ascensionLevel,
      pickedMaterials: this.materialsFound,
      finds: this.finds,
      modifierMult: gateRewardMult(this.activeModifiers),
    });
    const newlyBanked: Materials = {};
    for (const { id } of MATERIALS) {
      const alreadyPaid = (this.materialsFound[id] ?? 0) + (this.bankedMaterials[id] ?? 0);
      const total = haul.secured[id] ?? 0;
      const more = total - alreadyPaid;
      if (more <= 0) continue;
      newlyBanked[id] = more;
      this.materialsGain[id] = more;
      this.bankedMaterials[id] = (this.bankedMaterials[id] ?? 0) + more;
    }
    if (Object.keys(newlyBanked).length > 0) bankMaterials(newlyBanked);
    this.bankRunLoot();
    const xp = masteryXpFor('descent', false, this.player.runTime);
    if (xp > 0) this.masteryGain = earnMastery(this.player.weaponId, xp);
    const forms = this.practiseRunForms(false);
    this.masteryGain?.rewards.push(...forms);
    this.logMission('died');
    this.findsAtRisk = false;
    this.runSettled = true;
  }

  /** Closes out an active run when leaving early without wiping earned uniques. */
  private forfeitFinds(leaving = true): void {
    if (this.isDescent() && this.findsAtRisk && !this.runSettled && !this.playtest && this.areaSeed === undefined) {
      const spIdx = pickSafePocketIndex(this.finds);
      if (spIdx >= 0) commitDescentFinds(this.player.weaponId, [this.finds[spIdx]]);
      this.finds.forEach((f, idx) => {
        if (idx !== spIdx) f.lost = true;
        f.safePocket = idx === spIdx;
      });
    }
    if (leaving) this.noteLeaving();
    this.findsAtRisk = false;
  }

  /** Logs a mission that ran to its end and gives the hero its mastery XP. */
  private finishMission(result: 'won' | 'died'): void {
    this.logMission(result);
    if (this.playtest || this.atLink || this.areaSeed !== undefined || this.room.roomType === 'hub') return;
    const kind = this.isDescent() ? 'descent' : this.selectedMission.kind;
    const effectiveWon = result === 'won';
    const xp = masteryXpFor(kind, result === 'won', this.player.runTime);
    if (xp > 0) this.masteryGain = earnMastery(this.player.weaponId, xp);
    this.payMaterials(kind, result === 'won');
    const forms = this.practiseRunForms(result === 'won');
    this.masteryGain?.rewards.push(...forms);
    this.settleTrials(kind, effectiveWon);
  }

  private settleTrials(kind: MissionKind, won: boolean, countWin = true): void {
    this.newTrials = [];
    if (!won || this.playtest || this.atLink || this.areaSeed !== undefined || this.room?.roomType === 'hub') return;
    const modeWins = countWin ? recordModeWin(kind) : getCryptMasteryState().modeWins;
    const { trials: alreadyDone } = getCryptMasteryState();
    const forged = this.player.gear.forged;
    const qualified = evaluateTrials(
      {
        kind,
        won,
        hero: this.player.weaponId,
        usingStarterWeapon: !this.player.gear.weapon,
        hasAscension: Boolean(forged?.weapon?.ascension || forged?.armour?.ascension || forged?.charm?.ascension),
        modifiers: this.activeModifiers,
        runTime: this.player.runTime,
        wardenDead: Boolean(this.room.mission?.wardenDead),
        overtimeKills: this.room.mission?.overtimeKills ?? 0,
        hitsTaken: this.getCombatReport().hitsTaken,
        descentFloorCleared: Math.max(this.descentFloorsCleared, this.descentExtractedFloor),
        modeWins,
        winsByWeapon: this.records.winsByWeapon,
      },
      alreadyDone
    );
    const res = completeTrials(qualified);
    this.newTrials = res.completed;
    for (const { id } of MATERIALS) {
      const extra = res.materials[id];
      if (extra) this.materialsGain[id] = (this.materialsGain[id] ?? 0) + extra;
    }
  }

  private payMaterials(kind: MissionKind, won: boolean): void {
    const { player, room } = this;
    const broken = room.mission?.kind === 'hunt' ? SEALS - room.mission.marks.length : room.isBossRoom || won ? SEALS : 0;
    const surviveSteps = Math.floor(Math.min(player.runTime, SURVIVE_SEC) / 180);
    const steps = kind === 'descent' ? room.floor - (won ? 0 : 1) : kind === 'survive' ? surviveSteps : broken;
    // Last Stand is endless now: falling pays the run like finishing it, scaled by minutes survived.
    // (Trials/mastery still treat an early death as a loss — see finishMission.)
    const effectiveWon = won || kind === 'survive';
    const winShare =
      kind === 'survive' && effectiveWon
        ? surviveSteps <= 0
          ? 0
          : (LAST_STAND.checkpointWinShare[Math.min(surviveSteps - 1, LAST_STAND.checkpointWinShare.length - 1)] ?? 1)
        : 1;
    const total = materialsFor({
      kind,
      seconds: player.runTime,
      steps,
      won: effectiveWon,
      ascension: player.ascensionLevel,
      winShare,
      overtimeKills: room.mission?.overtimeKills ?? 0,
      modifierMult: gateRewardMult(this.activeModifiers),
    });
    this.materialsGain = {};
    for (const { id } of MATERIALS) {
      const paid = this.bankedMaterials[id] ?? 0;
      const more = (total[id] ?? 0) - paid;
      if (more <= 0) continue;
      this.materialsGain[id] = more;
      this.bankedMaterials[id] = paid + more;
    }
    bankMaterials(this.materialsGain);
  }

  /** Logs a mission that is being given up, by choice or by closing the page. */
  public noteLeaving(): void {
    if (this.findsAtRisk && !this.runSettled) {
      this.runSettled = true;
      this.logMission('left');
    }
  }

  private logMission(result: MissionRecord['result']): void {
    const { player, room } = this;
    // Restarts in the first seconds say nothing about how long or hard a mission is.
    if (this.playtest || this.atLink || this.areaSeed !== undefined || !room || room.roomType === 'hub') return;
    if (result !== 'won' && player.runTime < 30) return;
    addMissionRecord({
      at: new Date().toISOString(),
      kind: this.isDescent() ? 'descent' : this.selectedMission.kind,
      hero: player.weaponId,
      players: this.players.length,
      ascension: player.ascensionLevel,
      result,
      seconds: Math.round(player.runTime),
      level: this.partyLevel,
      kills: player.kills,
      floor: room.floor,
      boss: room.isBossRoom,
      seals: room.mission?.kind === 'hunt' ? room.mission.marks.length : undefined,
      gold: result === 'left' ? 0 : this.lastBanked.gold,
      items: this.finds.filter((f) => !f.lost).length,
      itemsLost: this.finds.filter((f) => f.lost).length,
    });
  }

  /** How many unbanked Descent finds beyond the Safe Pocket leaving now would forfeit. */
  public findsToLose(): number {
    if (!this.isDescent() || !this.findsAtRisk || this.player.extracted) return 0;
    const active = this.finds.filter((f) => !f.lost).length;
    return Math.max(0, active - (pickSafePocketIndex(this.finds) >= 0 ? 1 : 0));
  }

  private refreshSafePocket(): void {
    if (!this.isDescent()) return;
    const spIdx = pickSafePocketIndex(this.finds);
    this.finds.forEach((f, idx) => {
      f.safePocket = idx === spIdx;
    });
  }

  /** Gems still on the floor go to their owners before a run ends or is thrown away. */
  private claimFloorGems(): void {
    if (this.role === 'guest' || !this.pickups.some((item) => item.kind === 'gem' || isDropped(item.kind))) return;
    sweepGems(this);
    // Guests must hear of them before anything resets.
    this.pushSnapshotNow();
    this.takeFinds();
  }

  /** The host only says that something dropped. What it is depends on what each player owns. */
  public takeFinds(): void {
    const { player } = this;
    let changed = false;
    // The host began a new run, which guests only notice by the count starting over.
    const startedOver =
      MATERIALS.some(({ id }) => (player.matFinds[id] ?? 0) < (this.materialsTaken[id] ?? 0)) ||
      (['warden', 'shade', 'seraph'] as const).some((b) => (player.bossKills?.[b] ?? 0) < this.bossKillsTaken[b]);
    if (startedOver || player.finds < this.findsTaken || player.gemFinds < this.gemsTaken || player.bossGemFinds < this.bossGemsTaken) {
      this.forfeitFinds();
      this.startFinds();
      this.findsTaken = 0;
      this.bossKillsTaken = { warden: 0, shade: 0, seraph: 0 };
      this.gemsTaken = 0;
      this.bossGemsTaken = 0;
      this.materialsTaken = {};
    }
    // Testing runs and fixed layouts give nothing to keep.
    const keeps = !this.playtest && !this.atLink && this.areaSeed === undefined;
    const defer = this.isDescent() && !player.extracted;
    while (this.findsTaken < player.finds) {
      this.findsTaken++;
      if (!keeps) continue;
      const res = findItem(player.weaponId, this.finds, Math.random, defer);
      changed = true;
      if (res.find) {
        this.finds.push(res.find);
        this.refreshSafePocket();
        this.showFind(res.find);
      } else if (res.converted) {
        for (const { id } of MATERIALS) {
          if (res.converted[id]) this.materialsFound[id] = (this.materialsFound[id] ?? 0) + res.converted[id]!;
        }
      }
    }
    for (const boss of ['warden', 'shade', 'seraph'] as const) {
      const kills = player.bossKills?.[boss] ?? 0;
      while (this.bossKillsTaken[boss] < kills) {
        this.bossKillsTaken[boss]++;
        if (!keeps) continue;
        const res = resolveBossDrop(player.weaponId, boss, this.finds, Math.random, defer);
        changed = true;
        if (res.find) {
          this.finds.push(res.find);
          this.refreshSafePocket();
          this.showFind(res.find);
        } else if (res.converted) {
          for (const { id } of MATERIALS) {
            if (res.converted[id]) this.materialsFound[id] = (this.materialsFound[id] ?? 0) + res.converted[id]!;
          }
        }
      }
    }
    // Gems are saved at once and never lost.
    while (this.gemsTaken < player.gemFinds || this.bossGemsTaken < player.bossGemFinds) {
      const fromBoss = this.bossGemsTaken < player.bossGemFinds;
      if (fromBoss) this.bossGemsTaken++;
      else this.gemsTaken++;
      if (!keeps) continue;
      const found = findGem(fromBoss);
      changed = true;
      this.gemsFound.push(found);
      this.showFind(found);
    }
    // Materials too.
    const picked: Materials = {};
    for (const { id } of MATERIALS) {
      const more = (player.matFinds[id] ?? 0) - (this.materialsTaken[id] ?? 0);
      if (more <= 0) continue;
      this.materialsTaken[id] = player.matFinds[id];
      if (!keeps) continue;
      picked[id] = more;
      this.materialsFound[id] = (this.materialsFound[id] ?? 0) + more;
      changed = true;
    }
    if (Object.keys(picked).length > 0) bankMaterials(picked);
    // A guest may hear of the last drop just after the victory screen opens.
    if (changed && this.mode === 'victory') {
      this.shareHero();
      this.onModeChange?.(this.mode);
    }
    this.recordRunGoals();
  }

  /**
   * Last Stand goals for the local hero: stats are host-counted (and arrive by snapshot for guests),
   * but each player's own game saves its own goals — the same way finds bank here. Writes only on a
   * new completion, never per kill; the toast is a banner plus a short sound, and play goes on.
   */
  private recordRunGoals(): void {
    if (this.selectedMission.kind !== 'survive' || this.playtest || this.atLink || this.areaSeed !== undefined) return;
    const p = this.player;
    if (!p) return;
    const stats = ensureGoalStats(p);
    const already = new Set([...(p.lsDoneGoals ?? []), ...(p.goalsDoneThisRun ?? [])]);
    const reached = completedGoalIds(stats).filter((id) => !already.has(id));
    if (!reached.length) return;
    p.goalsDoneThisRun = [...(p.goalsDoneThisRun ?? []), ...reached];
    // Only goals the stash didn't already hold get a toast.
    const fresh = recordGoalsCompleted(reached);
    if (!fresh.length) return;
    if (this.mode === 'playing') {
      for (const id of fresh) {
        const goal = goalById(id);
        if (goal) this.showBanner(goalToastText(goal), 2.6);
      }
      this.emitSfx('goalDone', p);
    }
    if (this.role === 'host') this.pushSnapshotNow();
  }

  private showFind(find: Find | GemFind): void {
    this.findCards.push(find);
    if (this.findCards.length === 1) this.findCardTimer = FIND_CARD_SEC;
    this.sound.levelUp();
  }

  private updateFinds(dt: number): void {
    this.takeFinds();
    if (this.findCards.length === 0 || this.mode !== 'playing') return;
    this.findCardTimer -= dt;
    if (this.findCardTimer > 0) return;
    this.findCards.shift();
    this.findCardTimer = FIND_CARD_SEC;
  }

  /** Banks mission gold to the local stash once per amount earned. */
  private bankRunLoot(): void {
    if (this.playtest || this.atLink || this.areaSeed !== undefined || this.room?.roomType === 'hub') return;
    const gold = Math.max(0, this.player.gold - this.bankedGold);
    this.bankedGold += gold;
    this.lastBanked = { gold };
    bankLoot(gold);
    refreshMerchantStock();
  }

  /** Spends a mastery pick on a skill. */
  public unlockSkill(id: string): boolean {
    return unlockSkill(this.selectedWeapon, id);
  }

  public togglePassive(id: string): boolean {
    if (!togglePassive(this.selectedWeapon, id)) return false;
    this.syncHubGear();
    this.shareHero();
    return true;
  }

  /** Changes what the chosen hero wears from the next mission on, or right away in the hub. */
  public wearItem(slot: GearSlot, id: string | undefined): void {
    wear(this.selectedWeapon, slot, id);
    this.syncHubGear();
  }

  /** Puts a skill in a slot from the next mission on, or right away in the hub. */
  public equipSkill(slot: number, id: string): void {
    equipSkill(this.selectedWeapon, slot, id);
    this.syncHubGear();
  }

  /** Chooses the form of a skill of the chosen hero; '' for none. */
  public chooseForm(skillId: string, id: string): boolean {
    const done = chooseForm(this.selectedWeapon, skillId, id);
    if (done) this.syncHubGear();
    return done;
  }

  /** Chooses the Law the chosen hero keeps, or none. */
  public chooseLaw(id: LawId | undefined): void {
    chooseLaw(this.selectedWeapon, id);
    this.syncHubGear();
  }

  /** Puts a gem in a skill of the chosen hero, or takes one out. */
  public socketGem(skillId: string, socket: number, id: string | undefined): boolean {
    const done = socketGem(this.selectedWeapon, skillId, socket, id);
    if (done) this.syncHubGear();
    return done;
  }

  /** Returns the current or last run's combat telemetry for `playerId`. */
  public getCombatReport(playerId = this.localPlayerId): CombatReport {
    return this.combatReports[playerId] ?? createCombatReport();
  }

  public saveLoadout(slot: number, name?: string): SavedLoadout | null {
    const saved = saveLoadout(this.selectedWeapon, slot, name);
    if (saved) this.onLobbySync?.();
    return saved;
  }

  public applyLoadout(slot: number): boolean {
    const applied = applyLoadout(this.selectedWeapon, slot);
    if (!applied) return false;
    this.syncHubGear();
    this.onLobbySync?.();
    return true;
  }

  public renameLoadout(slot: number, name: string): boolean {
    const ok = renameLoadout(this.selectedWeapon, slot, name);
    if (ok) this.onLobbySync?.();
    return ok;
  }

  public clearLoadout(slot: number): boolean {
    const ok = clearLoadout(this.selectedWeapon, slot);
    if (ok) this.onLobbySync?.();
    return ok;
  }

  /** Applies current stash gear and weapon changes live when standing in the hub. */
  public syncHubGear(): void {
    this.shareHero();
    if (this.room?.roomType !== 'hub' || this.role === 'guest') return;
    const localGear = gearFor(this.selectedWeapon);
    refreshHubPlayer(this.player, this.selectedWeapon, localGear, this.selectedAscension);
    for (const pl of this.players) {
      if (pl !== this.player) refreshHubPlayer(pl, pl.weaponId, pl.gear, this.selectedAscension);
    }
    this.pushSnapshotNow();
  }

  /** This machine's Last Stand state, in the shape the lobby messages carry. */
  private lsForNet(): { lsBoosts: Record<string, number>; lsGoals: string[] } {
    const s = getLsState();
    return { lsBoosts: s.lsBoosts, lsGoals: s.goals };
  }

  /** Tells the party about our hero and gear. */
  private shareHero(): void {
    if (this.role === 'solo') return;
    this.net?.updateLobbyConfig(this.selectedWeapon, gearFor(this.selectedWeapon), this.role === 'host' ? this.selectedAscension : undefined, this.lsForNet());
  }

  public setSelectedWeapon(weaponId: WeaponId): void {
    this.selectedWeapon = weaponId;
    if (this.mode === 'title' || this.mode === 'heroes' || this.mode === 'coop') {
      this.player.weaponId = weaponId;
      this.onModeChange?.(this.mode);
    } else if (this.room?.roomType === 'hub') {
      this.syncHubGear();
      this.onLobbySync?.();
    } else if (this.mode === 'lobby') {
      this.shareHero();
    }
  }

  public setAscensionLevel(level: number): void {
    this.selectedAscension = tierFor(level).level;
    if (this.mode === 'title' || this.mode === 'heroes') {
      this.onModeChange?.(this.mode);
    } else if (this.room?.roomType === 'hub') {
      if (this.role === 'host') this.shareHero();
      this.onLobbySync?.();
    } else if (this.mode === 'lobby' && this.role === 'host') {
      this.shareHero();
    }
  }

  public hasModifier(id: GateModifierId): boolean {
    return this.activeModifiers.includes(id);
  }

  public toggleGateModifier(id: GateModifierId): void {
    const cur = readModifiers(this.selectedMission.modifiers);
    const next = cur.includes(id) ? cur.filter((m) => m !== id) : [...cur, id];
    this.setMission({ ...this.selectedMission, modifiers: next });
  }

  public equipCosmetic(id: CosmeticId | undefined): boolean {
    if (!equipCosmetic(this.selectedWeapon, id)) return false;
    this.syncHubGear();
    this.onLobbySync?.();
    return true;
  }

  public setMission(mission: Mission): void {
    const clean = { ...mission, modifiers: readModifiers(mission.modifiers) };
    this.selectedMission = clean;
    if (this.mode === 'lobby' || (this.room?.roomType === 'hub' && this.role === 'host')) {
      this.net?.updateMission(clean);
      this.onLobbySync?.();
    } else if (this.room?.roomType === 'hub') {
      this.onLobbySync?.();
    } else {
      this.onModeChange?.(this.mode);
    }
  }

  /** The long run of three floors, which rooms tested from the Level Designer also follow. */
  private isDescent(): boolean {
    return this.selectedMission.kind === 'descent' || this.playtest !== null;
  }

  /** Names where a run begins. */
  private announceRun(): void {
    if (this.selectedMission.kind === 'survive' && this.players[0]?.viralAuto) {
      this.showBanner('LAST STAND · MOVE · SURVIVE', 2.6);
      return;
    }
    const name = this.isDescent() ? `FLOOR ${this.room.floor} · ${this.room.biomeName}` : missionName(this.selectedMission);
    this.showBanner(name.toUpperCase(), 2.4);
  }

  public openScreen(mode: ScreenMode): void {
    this.sound.uiConfirm();
    this.setMode(mode);
  }

  public async hostLobby(): Promise<void> {
    const { net } = this;
    if (!net) return;
    await this.connectLobby('hosting', () => net.hostRoom(this.selectedWeapon, gearFor(this.selectedWeapon), this.selectedAscension, this.selectedMission, this.lsForNet()));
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
    await this.connectLobby('joining', () => net.joinRoom(cleaned, this.selectedWeapon, gearFor(this.selectedWeapon), this.lsForNet()));
  }

  public startLobbyRun(): void {
    if (this.role !== 'host' || !this.net) return;
    this.sound.unlock();
    this.net.startRun();
  }

  /** Front door: straight into Last Stand with auto-fire on, solo. Hero/tier are the player's current picks. */
  public startViralLastStand(): void {
    if (this.role === 'guest') return;
    if (this.role === 'host' && this.lobbyMembers.length > 0) return;
    this.viralLastStand = true;
    this.selectedMission = { kind: 'survive', place: 1 };
    // A hero still locked in Last Stand never fronts the game; the Mage opens instead.
    if (!lsHeroOpen(this.selectedWeapon, getLsState().goals)) this.selectedWeapon = 'wand';
    this.startNewRun();
  }

  public startNewRun(): void {
    this.atLink = false;
    this.claimFloorGems();
    this.sound.unlock();
    if (this.role === 'host' && this.lobbyMembers.length > 0 && this.net) {
      this.forfeitFinds();
      this.shareHero();
      this.net.startRun();
      return;
    }
    if (this.role === 'guest') {
      this.net?.sendGuestAction({ type: 'request_restart' });
      return;
    }
    this.role = 'solo';
    this.localPlayerId = 'p1';
    this.forfeitFinds();
    this.players = [
      createInitialPlayer(
        'p1',
        0,
        'P1',
        this.selectedWeapon,
        this.selectedAscension,
        this.selectedMission.kind === 'survive' ? runGearFor() : gearFor(this.selectedWeapon),
        this.selectedMission.kind === 'survive' ? { mission: 'survive' } : undefined
      ),
    ];
    // Auto-combat snapshot: Last Stand is move/dash/Release only, always. Other modes follow the saved setting.
    // (Co-op parity is deferred — see release plan workstream V.)
    const autoCombat = !this.playtest && (this.selectedMission.kind === 'survive' || this.viralLastStand || getSettings().autoFire);
    if (autoCombat) for (const p of this.players) p.viralAuto = true;
    if (this.selectedMission.kind === 'survive') for (const p of this.players) p.lawIgnored = true;
    this.resetRunState();
    this.activeModifiers = this.playtest ? [] : readModifiers(this.selectedMission.modifiers);
    for (const p of this.players) applyGateModifiersToPlayer(p, this.activeModifiers);
    const { floor, roomIndex, roomType } = this.playtest ?? { floor: this.firstFloor(), roomIndex: 0, roomType: 'combat' };
    this.loadRoom(floor, roomIndex, roomType, false);
    this.announceRun();
    this.setMode('playing');
  }

  private firstFloor(): number {
    return this.isDescent() ? 1 : this.selectedMission.place;
  }

  /** Ends the run and returns solo or the whole co-op party to the walkable Sanctuary Hub. */
  public chooseMission(): void {
    if (this.role === 'guest') return;
    this.enterHub();
  }

  /** Enters the walkable Sanctuary Hub (solo or shared in co-op). */
  public enterHub(): void {
    this.atLink = false;
    this.claimFloorGems();
    if (this.role === 'guest') return;
    this.sound.unlock();
    this.forfeitFinds();
    if (this.role === 'host') this.net?.returnToHub();
    if (this.role === 'host' && this.lobbyMembers.length > 0) {
      this.players = this.lobbyMembers.map((m) =>
        createInitialPlayer(m.playerId, m.slot, m.name, m.weaponId, this.selectedAscension, m.gear)
      );
      this.knownGuests.clear();
    } else {
      this.role = 'solo';
      this.localPlayerId = 'p1';
      this.players = [
        createInitialPlayer('p1', 0, 'P1', this.selectedWeapon, this.selectedAscension, gearFor(this.selectedWeapon)),
      ];
    }
    this.resetRunState();
    this.viralLastStand = false;
    this.findsAtRisk = false;
    this.activeModifiers = [];
    this.enterRoom(generateHubRoom(), 1, false);
    this.showBanner('SANCTUARY HUB', 1.8);
    this.setMode('playing');
    this.pushSnapshotNow();
  }

  /** Back in the lobby with everyone still connected. */
  public enterLobby(): void {
    this.claimFloorGems();
    this.hostRoomVersion = 0;
    this.forfeitFinds();
    this.loadRoom(1, 0, 'combat', true);
    this.setMode('lobby');
    // What was found may have changed our gear.
    this.shareHero();
  }

  public startCoopRun(members: LobbyMember[], ascension: number): void {
    this.viralLastStand = false;
    this.role = 'host';
    this.localPlayerId = 'p1';
    const survive = this.selectedMission.kind === 'survive';
    this.players = members.map((m) => {
      const weaponId = survive && !lsHeroOpen(m.weaponId, m.lsGoals ?? []) ? 'wand' : m.weaponId;
      return createInitialPlayer(
        m.playerId,
        m.slot,
        m.name,
        weaponId,
        ascension,
        survive ? runGearFor() : m.gear,
        survive ? { mission: 'survive', lsBoosts: m.lsBoosts, lsGoals: m.lsGoals } : undefined
      );
    });
    // Co-op Last Stand is move-only for every player, guests included (host simulates their auto-fire).
    if (this.selectedMission.kind === 'survive') for (const p of this.players) { p.viralAuto = true; p.lawIgnored = true; }
    this.resetRunState();
    this.activeModifiers = readModifiers(this.selectedMission.modifiers);
    for (const p of this.players) applyGateModifiersToPlayer(p, this.activeModifiers);
    this.knownGuests.clear();
    this.loadRoom(this.firstFloor(), 0, 'combat', false);
    this.announceRun();
    this.setMode('playing');
    this.pushSnapshotNow();
  }

  public initGuestRun(members: LobbyMember[], ascension: number): void {
    this.viralLastStand = false;
    this.role = 'guest';
    const survive = this.selectedMission.kind === 'survive';
    this.players = members.map((m) => {
      const weaponId = survive && !lsHeroOpen(m.weaponId, m.lsGoals ?? []) ? 'wand' : m.weaponId;
      return createInitialPlayer(
        m.playerId,
        m.slot,
        m.name,
        weaponId,
        ascension,
        survive ? runGearFor() : m.gear,
        survive ? { mission: 'survive', lsBoosts: m.lsBoosts, lsGoals: m.lsGoals } : undefined
      );
    });
    if (survive) for (const p of this.players) { p.viralAuto = true; p.lawIgnored = true; }
    this.resetRunState();
    this.activeModifiers = readModifiers(this.selectedMission.modifiers);
    for (const p of this.players) applyGateModifiersToPlayer(p, this.activeModifiers);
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
    this.bestSurviveAtStart = this.records.bestSurviveSec ?? 0;
    this.forfeitFinds();
    this.startFinds();
    this.findsTaken = 0;
    this.bossKillsTaken = { warden: 0, shade: 0, seraph: 0 };
    this.gemsTaken = 0;
    this.bossGemsTaken = 0;
    this.materialsTaken = {};
    this.bankedGold = 0;
    this.bankedMaterials = {};
    this.materialsGain = {};
    this.lastBanked = { gold: 0 };
    this.runSettled = false;
    this.activeCheckpoint = 0;
    this.releaseLessonActive = false;
    this.releaseLessonShownAt = 0;
    this.releaseLessonCount = 0;
    this.releaseLessonReadyAt = 0;
    this.descentFloorsCleared = 0;
    this.descentExtractedFloor = 0;
    this.activeModifiers = [];
    this.newTrials = [];
    this.combatReports = {};
    this.partyLevel = 1;
    this.partyXp = 0;
    this.partyXpToNext = xpForLevel(1, this.players.length, this.isDescent() ? undefined : this.selectedMission.kind);
    for (const p of this.players) {
      p.xpToNext = this.partyXpToNext;
      p.extracted = false;
      p.descentVote = undefined;
    }
    this.transitioningDoor = null;
    this.roomTransitionAlpha = 0;
    this.endlessVictoryTriggered = false;
  }

  public continueEndless(): void {
    if (this.mode !== 'victory' || this.role === 'guest' || !this.isDescent()) return;
    this.sound.unlock();
    this.endlessVictoryTriggered = true;
    this.runSettled = false;
    this.descentExtractedFloor = 0;
    const nextFloor = DESCENT.totalFloors + 1;
    this.loadRoom(nextFloor, 0, 'combat', false);
    this.showBanner(`ENDLESS DESCENT · FLOOR ${nextFloor}`, 2.2);
    this.setMode('playing');
    this.pushSnapshotNow();
  }

  public returnToTitle(keepFinds = false): void {
    this.claimFloorGems();
    if (keepFinds) {
      this.noteLeaving();
      this.findsAtRisk = false;
    }
    this.forfeitFinds();
    this.net?.disconnect();
    this.viralLastStand = false;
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
    const choice = this.player.draftChoices[index];
    if (!choice) return;
    if (this.role === 'guest') {
      this.sound.unlock();
      this.net?.sendGuestAction({ type: 'pick_upgrade', id: choice.id });
      // The next offer is on its way; until then another press does nothing.
      this.player.draftChoices = [];
      return;
    }
    this.handlePlayerAction(this.localPlayerId, { type: 'pick_upgrade', id: choice.id });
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
    this.scorches = [];
    this.echoes = [];
    this.later = [];
    resetPops();
    resetReactions();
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
    const kind = this.isDescent() ? 'descent' : this.selectedMission.kind;
    // A floor is one big area and then the boss.
    if (this.role !== 'guest' && roomIndex === 0 && !isTitlePreview && !this.playtest) {
      this.enterRoom(generateArea(floor, lead.ascensionLevel, this.players.length, this.areaSeed, kind, this.activeModifiers), floor, false);
      return;
    }
    const generated = generateRoom(
      floor,
      roomIndex,
      roomType,
      lead,
      lead.ascensionLevel,
      this.players.length,
      isTitlePreview,
      kind === 'hunt',
      this.isDescent(),
      this.activeModifiers
    );
    if (kind === 'hunt' && !isTitlePreview) generated.room.mission = { kind, marks: [] };
    this.enterRoom(generated, floor, isTitlePreview);
  }

  private enterRoom(generated: GeneratedRoom, floor: number, isTitlePreview: boolean): void {
    this.room = generated.room;
    this.shadowOccluders = extractShadowOccluders(this.room);
    this.props = generated.props;
    this.roomProps = [...generated.props];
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
    const origin = this.room.roomType === 'hub' ? HUB_SPAWN : this.room.area?.start;
    this.players.forEach((p, idx) => {
      const sp = isTitlePreview
        ? { x: WORLD_W / 2, y: WORLD_H / 2 + 44 }
        : getSpawnPosForSlot(idx, count, origin);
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
      p.cooldowns.fill(0);
      p.ashSkin = 0;
      p.zeal = undefined;
      p.comboRune = undefined;
      p.comboWait = {};
      p.charge = 0;
      p.ward = 0;
      p.wardFadeAt = 0;
      p.heat = Math.min(p.stats.cursedStartHeat, heatLimit(p) - 10);
      p.afterimages = [];
      p.localModal = 'none';
      p.shrineUsed = false;
      if (this.room.area) p.selfRevives = 1;
      p.merchantItems =
        this.props.some((prop) => prop.kind === 'merchant') ? rollMerchantInventory(p, floor) : [];
      if (p.downed && !p.extracted) {
        p.downed = false;
        p.reviveProgress = 0;
        p.hp = Math.ceil(p.maxHp * 0.5);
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
      this.mode === 'missions' ||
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

    this.updateFinds(baseDt);

    if (this.role === 'guest') {
      updateGuestMotion(this, baseDt);
      this.updateGuestClient(baseDt);
      updateVfx(this, baseDt, true);
      return;
    }

    if (this.mode !== 'playing' && this.role === 'solo') {
      return;
    }

    if (this.mode === 'checkpoint' || this.mode === 'extraction' || this.mode === 'victory' || this.mode === 'gameover') {
      if (this.role === 'host') this.tickSnapshotBroadcast(baseDt);
      return;
    }

    // The boss intro drives the camera itself (pan to boss, then sway).
    if (!this.bossIntro.active) this.updateCameraSway(baseDt);
    syncAimCoords(this);

    if (!this.players[0].extracted) {
      this.syncLocalInputToPlayer(this.players[0]);
    }

    if (this.room.roomType !== 'hub') {
      for (const p of this.players) {
        if (!p.extracted) p.runTime += dt;
      }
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

    // A crowd would freeze the game over and over, and in co-op for people far from it.
    this.hitStopRest = Math.max(0, this.hitStopRest - baseDt);
    if (this.room.area && this.hitStopTimer > 0 && !this.inHitStop && (this.role !== 'solo' || this.hitStopRest > 0)) this.hitStopTimer = 0;
    this.inHitStop = this.hitStopTimer > 0;
    if (this.inHitStop) {
      this.hitStopRest = HIT_STOP_REST;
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
    if (this.room.roomType !== 'hub') {
      if (updateMission(this, dt)) this.winRun();
      this.checkRoomClearAndDoors(dt);
    }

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
    p.input.casts |= this.input.casts;
    this.input.casts = 0;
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
    const camTarget = local.extracted
      ? (this.players.find((pl) => !pl.extracted && !pl.downed) ?? this.players.find((pl) => !pl.extracted) ?? local)
      : local;
    const msx = this.input.mouseScreenX ?? CANVAS_W / 2;
    const msy = this.input.mouseScreenY ?? CANVAS_H / 2;
    const aimOffsetX = local.extracted ? 0 : clamp(((msx - CANVAS_W / 2) / (CANVAS_W / 2)) * 24, -24, 24);
    const aimOffsetY = local.extracted ? 0 : clamp(((msy - CANVAS_H / 2) / (CANVAS_H / 2)) * 16, -16, 16);
    const targetX = this.clampCamX(camTarget.x - CANVAS_W / 2 + aimOffsetX);
    const targetY = this.clampCamY(camTarget.y - CANVAS_H / 2 + aimOffsetY);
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
      this.input.casts !== 0 ||
      this.input.interactPressed;
    this.guestInputTimer -= dt;
    if (hasDiscrete || this.guestInputTimer <= 0) {
      this.guestInputTimer = 1 / 30;
      const sendPayload: InputState = { ...this.input };
      this.input.dashPressed = false;
      this.input.casts = 0;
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

    sweepGems(this);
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

  public openCheckpoint(checkpointNumber: number): void {
    if (this.role === 'guest') return;
    this.activeCheckpoint = checkpointNumber;
    this.emitSfx(this.room.mission?.kind === 'survive' ? 'greedSting' : 'levelUp', this.player);
    this.setMode('checkpoint');
    this.pushSnapshotNow();
  }

  public resolveCheckpoint(action: 'extract' | 'continue'): void {
    if (this.role === 'guest') {
      this.net?.sendGuestAction({ type: 'checkpoint_choice', action });
      return;
    }
    if (this.mode !== 'checkpoint') return;
    const cp = this.activeCheckpoint || 1;
    if (action === 'extract') {
      if (this.room.mission) this.room.mission.extractedAtCheckpoint = cp;
      this.activeCheckpoint = 0;
      this.winRun();
      return;
    }
    for (const pl of this.players) {
      if (pl.downed) continue;
      pl.hp = Math.min(pl.maxHp, pl.hp + Math.round(pl.maxHp * LAST_STAND.continueHealShare));
      pl.invulnTimer = Math.max(pl.invulnTimer, 1.2);
    }
    this.activeCheckpoint = 0;
    const banner = cp >= LAST_STAND.checkpoints.length ? 'EXTINCTION BEGINS · OVERTIME FOR RECORD' : `WAVE ${cp + 1} · KEEP PUSHING`;
    this.showBanner(banner, 2.4);
    this.setMode('playing');
    this.pushSnapshotNow();
  }

  public openDescentExtraction(): void {
    if (this.role === 'guest') return;
    sweepGems(this);
    this.takeFinds();
    for (const pl of this.players) {
      pl.descentVote = pl.extracted ? 'extract' : 'pending';
    }
    this.emitSfx('levelUp');
    this.setMode('extraction');
    this.pushSnapshotNow();
  }

  public resolveDescentChoice(action: 'extract' | 'continue', playerId = this.localPlayerId): void {
    if (this.role === 'guest') {
      this.net?.sendGuestAction({ type: 'descent_choice', action });
      return;
    }
    if (this.mode !== 'extraction') return;
    const target = this.players.find((pl) => pl.id === playerId);
    if (!target || target.extracted) return;

    if (action === 'extract') {
      target.extracted = true;
      target.descentVote = 'extract';
      if (target.id === this.localPlayerId) {
        this.settleDescentExtraction(this.descentFloorsCleared);
      }
      if (this.players.length > 1) {
        this.showBanner(`${target.name} EXTRACTED SAFELY`, 2.0);
      }
    } else {
      target.descentVote = 'continue';
    }

    const active = this.players.filter((pl) => !pl.extracted);
    if (active.length === 0) {
      this.winRun();
      return;
    }
    if (active.every((pl) => pl.descentVote === 'continue')) {
      this.advanceDescentFloor();
      return;
    }
    this.onModeChange?.('extraction');
    this.pushSnapshotNow();
  }

  private advanceDescentFloor(): void {
    const nextFloor = this.room.floor + 1;
    for (const pl of this.players) {
      pl.descentVote = pl.extracted ? 'extract' : undefined;
      if (pl.extracted) continue;
      if (pl.downed) {
        pl.downed = false;
        pl.reviveProgress = 0;
        pl.hp = Math.ceil(pl.maxHp * 0.5);
      } else {
        pl.hp = Math.min(pl.maxHp, pl.hp + Math.round(pl.maxHp * DESCENT.pushHealShare));
      }
      pl.invulnTimer = Math.max(pl.invulnTimer, 1.2);
      owePick(pl, true);
    }
    this.loadRoom(nextFloor, 0, 'combat', false);
    const info = getDescentFloor(nextFloor);
    this.showBanner(`FLOOR ${nextFloor} · ${info.name.toUpperCase()} · ${info.depthMult}× LOOT`, 2.4);
    this.setMode('playing');
    this.pushSnapshotNow();
  }

  public checkPartyWipe(): void {
    const active = this.players.filter((pl) => !pl.extracted);
    if (active.length > 0 && active.every((pl) => pl.hp <= 0 || pl.downed)) {
      this.saveRecords(false);
      this.emitSfx('gameOver');
      this.claimFloorGems();
      this.setMode('gameover');
      this.pushSnapshotNow();
    }
  }

  public spawnPickup(kind: Pickup['kind'], x: number, y: number, value: number): void {
    const pile = this.room.area && kind !== 'heart' && this.pickups.find((o) => o.kind === kind && Math.hypot(o.x - x, o.y - y) < PILE_REACH);
    if (pile) {
      pile.value += value;
      return;
    }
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

  public winRun(): void {
    sweepGems(this);
    this.saveRecords(true);
    this.emitSfx('victoryFanfare');
    this.setMode('victory');
    this.pushSnapshotNow();
  }

  /** From the Victory screen: resume the same run, same build, into Extinction (host/solo only). */
  public enterExtinction(): void {
    if (this.role === 'guest') return;
    const m = this.room?.mission;
    if (!m || m.kind !== 'survive' || !m.wardenDead || m.extinction) return;
    m.extinction = true;
    m.extinctionStartAt = this.player.runTime;
    m.nextOvertimeAt = this.player.runTime + (LAST_STAND.overtimeFirstSec - SURVIVE_SEC);
    m.extinctionSettled = false;
    // runSettled stays true: the win was paid in full. setMode('playing') resets run finds
    // (already banked at the victory settle) but keeps bankedMaterials, so a later Extinction
    // death pays only the delta. See the gameover branch of setMode.
    this.setMode('playing');
    this.pushSnapshotNow();
  }

  /** ?at=<seconds>: jump a fresh Last Stand run to that second with about 28 random picks taken (fewer earlier). Saves nothing. */
  public applyAtLink(seconds: number): void {
    if (this.selectedMission.kind !== 'survive' || !this.room?.mission) return;
    this.atLink = true;
    const p = this.player;
    const picks = Math.min(28, Math.round(seconds / 25));
    for (let i = 0; i < picks; i++) {
      const offers = rollUpgradeChoices(p, 3, false);
      if (!offers.length) break;
      grantRelic(p, offers[Math.floor(Math.random() * offers.length)]);
    }
    p.runTime = seconds;
    this.partyLevel = picks + 1;
    p.level = this.partyLevel;
    this.partyXp = 0;
    p.xp = 0;
    this.partyXpToNext = xpForLevel(this.partyLevel, this.players.length, 'survive');
    p.xpToNext = this.partyXpToNext;
    this.room.mission.at = seconds;
    for (const pl of this.players) {
      pl.viralAuto = true;
      pl.lawIgnored = true;
    }
  }

  private checkRoomClearAndDoors(dt: number): void {
    this.callNextWave();
    // An area has no waves to beat: the way ahead is open from the start.
    if (!this.room.area && !this.room.cleared && this.enemies.length === 0) {
      this.room.cleared = true;
      this.room.gateLocked = false;
      this.emitSfx('doorOpen');
      for (const pl of this.players) {
        if (pl.extracted) continue;
        if (pl.downed) {
          pl.downed = false;
          pl.reviveProgress = 0;
          pl.hp = Math.ceil(pl.maxHp * 0.25);
          this.spawnFloatingText(pl.x, pl.y - 12, 'REVIVED!', PALETTE.CYAN);
        }
      }
      this.saveRecords(false);

      if (this.room.isBossRoom && !this.room.bossRewardGiven) {
        this.room.bossRewardGiven = true;
        for (const pl of this.players) {
          if (!pl.extracted) pl.hp = Math.min(pl.maxHp, pl.hp + 20);
        }
        if (!this.isDescent()) {
          this.winRun();
          return;
        }
        this.descentFloorsCleared = Math.max(this.descentFloorsCleared, this.room.floor);
        if (this.room.floor === DESCENT.totalFloors && !this.endlessVictoryTriggered) {
          this.winRun();
          return;
        }
        this.openDescentExtraction();
        return;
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
      const living = this.players.filter((pl) => !pl.downed && !pl.extracted);
      const livingCount = Math.max(1, living.length);

      this.room.doors.forEach((door, idx) => {
        const g = door.rect;
        const inDoor = living.filter(
          (pl) => pl.x >= g.x + 2 && pl.x <= g.x + g.w - 2 && pl.y >= g.y && pl.y <= g.y + g.h + 7
        );
        if (this.room.area) {
          // Beyond is the boss, and no way back: it waits for everyone.
          const near = living.filter((pl) => Math.hypot(pl.x - g.x - g.w / 2, pl.y - g.y - g.h) < GATHER_REACH).length;
          this.doorVoteCounts[idx] = near;
          if (inDoor.length === 0) return;
          if (near >= livingCount) this.transitioningDoor = door;
          else this.showBanner('THE GATE WAITS FOR EVERYONE', 0.8);
          return;
        }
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
    if (this.vfxEvents.length < 96 && isNearView(this, x, y)) this.vfxEvents.push(ev);
    if (this.role === 'host') this.fxOutbox.vfx(ev);
  }

  public spawnBurst(x: number, y: number, count: number, color: string, speed: number): void {
    const here = isNearView(this, x, y) ? count : 0;
    for (let i = 0; i < here; i++) {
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
      this.fxOutbox.burst([x, y, count, color, speed], here > 0 ? this.particles.slice(-here) : []);
    }
  }

  public spawnFloatingText(x: number, y: number, text: string, color: string, fit?: FloatingText['fit']): void {
    const ft: FloatingText = { x, y, vy: -22, text, color, life: 0.65, maxLife: 0.65, fit };
    if (this.role === 'host') this.fxOutbox.text({ ...ft });
    if (!isNearView(this, x, y)) return;
    if (this.floatingTexts.length >= MAX_FLOATING_TEXTS) this.floatingTexts.shift();
    this.floatingTexts.push(ft);
  }

  public addShake(duration: number, intensity: number, at?: Vec2): void {
    if (this.role === 'host') this.fxOutbox.shake(duration, intensity, at);
    if (!getSettings().screenShake) return;
    if (at && !isNearView(this, at.x, at.y)) return;
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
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
    if (this.role === 'host') this.fxOutbox.wave([x, y, maxRadius, strength, maxAge, color]);
    if (!isNearView(this, x, y)) return;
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
    if (this.role !== 'host' || !this.net) return;
    const fx = this.fxOutbox.take(this);
    const guests = this.net.guestIds();
    const changed = this.sentRoomVersion !== this.roomVersion;
    // Those who were here already; everyone else needs it all from the start.
    const old = guests.filter((id) => this.knownGuests.has(id));
    const fresh = guests.filter((id) => !this.knownGuests.has(id));
    this.knownGuests = new Set(guests);
    if (changed && old.length > 0) this.net.sendHostRoom(buildRoomSnapshot(this, this.sentRoom !== this.room), old);
    if (fresh.length > 0) this.net.sendHostRoom(buildRoomSnapshot(this, true), fresh);
    this.sentRoom = this.room;
    this.sentRoomVersion = this.roomVersion;
    if (guests.length === 0) return;

    const party = this.players.map(packMember);
    const text = JSON.stringify(party);
    if (text !== this.sentParty || fresh.length > 0) this.net.sendHostParty(party);
    this.sentParty = text;
    for (const id of guests) {
      const viewer = this.players.find((p) => p.id === id);
      if (viewer) this.net.sendHostSnapshot(id, buildSnapshotFor(this, viewer, fxNear(fx, this.room, viewer)));
    }
  }
}
