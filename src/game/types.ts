import type { OrbStyle } from './orbShots';
import type { Element } from './elements';
import type { Gear, ShotTraits } from './gear';
import type { Boost } from './skills/gems';
import type { RoomMission } from './missions';
import type { DroppedId, Materials } from './materials';

export type ScreenMode =
  | 'title'
  | 'missions'
  | 'heroes'
  | 'coop'
  | 'records'
  | 'lobby'
  | 'playing'
  | 'merchant'
  | 'shrine'
  | 'checkpoint'
  | 'extraction'
  | 'paused'
  | 'victory'
  | 'gameover';

export const PLAYER_ACCENTS = ['#ff7b29', '#4deeea', '#52e07c', '#a78bfa'] as const;

export type WeaponId = 'wand' | 'scattergun' | 'lance';
export type BiomeId = 'crypt' | 'catacombs' | 'sanctum';
export type RoomType = 'combat' | 'merchant' | 'shrine' | 'cursed' | 'boss' | 'hub';
export type BossVariant = 'warden' | 'shade' | 'seraph';
export type TileKind = 'floor' | 'wall' | 'pillar' | 'chasm' | 'bridge' | 'spike' | 'lava_vent' | 'block';
export type HazardState = 'idle' | 'telegraph' | 'active';

export interface FloorHazard {
  id: number;
  col: number;
  row: number;
  x: number;
  y: number;
  kind: 'spike' | 'lava_vent';
  state: HazardState;
  timer: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  tagline: string;
  desc: string;
  fireRate: number;
  damage: number;
  projectileSpeed: number;
  projectiles: number;
  spread: number;
  range: number;
  pierce: number;
  knockback: number;
  heatPerShot: number;
  color: string;
}

export interface HeroDef extends WeaponDef {
  heroName: string;
  heroTitle: string;
  passiveName: string;
  passiveDesc: string;
  capeColor: string;
  capeTrim: string;
  statBars: {
    power: number; // 1..5
    cadence: number;
    heat: number;
    vitality: number;
  };
  applyPassive: (player: Player) => void;
}

export interface PlayerStats {
  moveSpeed: number;
  fireRate: number;
  damage: number;
  projectileSpeed: number;
  extraProjectiles: number;
  pierce: number;
  bounces: number;
  homingEveryN: number;
  dashCooldown: number;
  dashNova: boolean;
  vampiricThreshold: number;
  magnetRadius: number;
  chainTargets: number;
  critChance: number;
  knockback: number;
  heatPerShot: number;
  heatGainMult: number;
  heatCoolRate: number;
  /** XP gained multiplier (Last Stand Quick Learner boost; 1 elsewhere). */
  xpMult: number;
  overdriveMin: number;
  flareRadius: number;
  flareFreeze: boolean;
  torchTurret: boolean;
  lightRadiusMult: number;
  cursedDamageMult: number;
  cursedStartHeat: number;
  duskSpeedBonus: number;
  emberSiphon: boolean;
  ashVeil: boolean;
  barrelBlastMult: number;
  weaponSpread: number;
  weaponProjectiles: number;
  weaponRange: number;
}

export interface Afterimage {
  x: number;
  y: number;
  alpha: number;
  facing: number;
}

/** Per-run Last Stand goal counters. The host counts; each player's own game saves the goals they imply. */
export interface GoalStats {
  /** Longest run time reached this run, in seconds. */
  time: number;
  /** Most monsters killed by a single Release this run. */
  bestReleaseKills: number;
  miniBossKills: number;
  chestsOpened: number;
  evolutions: number;
  cursesSurvived: number;
  wardenKills: number;
}

export interface Player {
  id: string;
  slot: number;
  name: string;
  accentColor: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  aimAngle: number;
  facing: number;
  hp: number;
  maxHp: number;
  dashCharges: number;
  maxDashCharges: number;
  dashTimer: number;
  dashCooldownTimer: number;
  dashDirX: number;
  dashDirY: number;
  invulnTimer: number;
  fireTimer: number;
  xp: number;
  xpToNext: number;
  level: number;
  gold: number;
  kills: number;
  vampiricCounter: number;
  score: number;
  shotCount: number;
  animTime: number;
  moving: boolean;
  flashTimer: number;
  weaponId: WeaponId;
  gear: Gear;
  /** Items dropped for this hero so far. Each player's own game decides what they are. */
  finds: number;
  /** Gems dropped for this hero this run, counted like `finds`. */
  gemFinds: number;
  /** Materials picked up this run. Each player's own game saves them. */
  matFinds: Materials;
  /** Gems from bosses, which are the only ones that can be rare. */
  bossGemFinds: number;
  /** Boss kills per variant this run so each player resolves their own pity locally. */
  bossKills: Record<BossVariant, number>;
  /** How many casts each slot's Prism gem has made. Host only. */
  prismTurns: number[];
  /** Run time at which Warden's Plate can block again. */
  wardAt: number;
  heat: number;
  burnoutTimer: number;
  /** Soaks damage before health. Fades after `wardFadeAt` (a run time). */
  ward: number;
  wardFadeAt: number;
  armour: number;
  /** When Heat Harvest may cool again. */
  harvestAt?: number;
  /** The Inversion Law: 0 to 100, for the next attack skill. */
  charge: number;
  heatCoolDelay: number;
  inLightPool: boolean;
  inOverdrive: boolean;
  runTime: number;
  ascensionLevel: number;
  /** How much more relics give in this mission. Unset is 1. */
  relicPower?: number;
  rerolls: number;
  // Co-op fields
  downed: boolean;
  reviveProgress: number;
  /** Relics still to pick, oldest first; true means cursed ones may be offered. */
  pickQueue: boolean[];
  /** What the first of those offers. */
  draftChoices: UpgradeDef[];
  /** Times a lone hero gets back up, refilled on each floor. */
  selfRevives: number;
  merchantItems: MerchantItem[];
  shrineUsed: boolean;
  localModal: 'none' | 'merchant' | 'shrine';
  input: InputState;
  // v3 terrain, cape & hazard timers
  lastSafeX: number;
  lastSafeY: number;
  capeHistory: Vec2[];
  hazardCooldown: number;
  // Visual juice timers
  recoilTimer: number;
  attackAnimTimer: number;
  attackAnimDuration: number;
  castTimer: number;
  castDuration: number;
  stepDustTimer: number;
  hurtVignetteTimer: number;
  burnoutFlashTimer: number;
  dashBufferTimer: number;
  /** Seconds until each skill slot has all its charges back. */
  cooldowns: number[];
  /** Recent presses waiting for a skill to be ready, by slot. */
  castBuffer: number[];
  /** Whether each slot was castable last frame (Heat-ready chime fires on the upward crossing). */
  heatReadyPrev?: boolean[];
  /** Last Stand kill-Heat burst cap: window start (engine time) and Heat gained inside it. */
  heatWindowAt?: number;
  heatWindowGain?: number;
  /** Last Stand direct Release (no vent skill equipped): engine time when it can fire again. */
  releaseReadyAt?: number;
  /** Last Stand Burnout latch: at 100 Heat until the player presses Release to cool down. */
  burntOut?: boolean;
  /** Laws do nothing this run (Last Stand only). The saved Law choice itself is untouched. */
  lawIgnored?: boolean;
  /** One bit for each slot whose aura is on. */
  aurasOn: number;
  /** Attack skills that will be empowered for free. */
  warCries: number;
  /** Hits Ash Skin will still take. */
  ashSkin: number;
  ashSkinUntil: number;
  ashSkinBoost?: Boost;
  /** Attacks this many times as fast, until then. */
  zeal?: { rate: number; until: number };
  /** Where this hero's last area skill landed, for a friend's to join. */
  comboRune?: Vec2 & { radius: number; expires: number };
  /** When this hero can next combine with each friend. */
  comboWait: Record<string, number>;
  prevMoveDirX: number;
  prevMoveDirY: number;
  wasInOverdrive: boolean;
  overdriveWarnTimer: number;
  dashEndSquash: number;
  /** Who the current dash has already struck, with the Lancer passive. Host only. */
  dashStruck?: Set<number>;
  /** Pillars cast since the last Cinder Tide. */
  tideCharge: number;
  aegisTimer: number;
  aegisAngle: number;
  aegisEmpowered: boolean;
  aegisReflectCount: number;
  aegisBoost?: Boost;
  /** Last unlocked Descent floor vote and whether this hero extracted to spectate teammates. */
  extracted?: boolean;
  descentVote?: 'pending' | 'continue' | 'extract';
  /** Viral Last Stand slice: wand/skills auto-fire at the nearest monster; dash still works. */
  viralAuto?: boolean;
  /** Runtime-only Forge cooldowns & transient combat states (never persisted). */
  forgeIcd?: Record<string, number>;
  spearCharged?: boolean;
  flameHits?: Map<number, number>;
  forgeSpeedTimer?: number;
  forgeWardFrac?: number;
  aegisStartedAt?: number;
  scrapperLoaded?: boolean;
  lancerCrit?: boolean;
  stats: PlayerStats;
  /** This run's goal counters (Last Stand). Host-counted, synced to each player's own game. */
  goalStats: GoalStats;
  /** Goals already done when this run started; fixes which skills/relics this run may offer. */
  lsDoneGoals: string[];
  /** Goals completed during this run, in order. */
  goalsDoneThisRun: string[];
  /** Ember Dust boost ranks this hero runs with (Last Stand only). */
  lsBoosts: Record<string, number>;
  relics: Record<string, number>;
  relicOrder: string[];
  afterimages: Afterimage[];
}

export type EnemyKind = 'slime' | 'mini_slime' | 'skeleton' | 'imp' | 'brute' | 'shade' | 'boss' | 'bat' | 'bloater' | 'archer' | 'leech';

export type EnemyState = 'spawning' | 'chase' | 'windup' | 'attack' | 'recover';

export interface Enemy {
  /** How dangerous its pack is, 0 to 1 (`RAMP`). Without one, as dangerous as can be. Only the host has this. */
  menace?: number;
  /** Seconds it has been up and fighting. Only the host has this. */
  awake?: number;
  id: number;
  kind: EnemyKind;
  bossVariant?: BossVariant;
  name?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  xpValue: number;
  scoreValue: number;
  state: EnemyState;
  stateTimer: number;
  spawnDuration: number;
  telegraphDuration: number;
  telegraphX: number;
  telegraphY: number;
  chargeDirX: number;
  chargeDirY: number;
  flashTimer: number;
  animTime: number;
  facing: number;
  bossPhase: number;
  bossPatternIndex: number;
  slowTimer: number;
  /** Speed multiplier while slowTimer > 0 (0.5 normally; Rime Aura run ranks in Last Stand go lower). */
  slowFactor: number;
  /** Burn's damage a second, how near it is to freezing, and how long it stays frozen. */
  burn?: number;
  chill?: number;
  frozen?: number;
  /** How long a pull still counts, and how near a Crush is. */
  pulled?: number;
  compression?: number;
  squeezeAt?: number;
  /** What kind of elite it is, and for a warded one, what is left of its ward. */
  trait?: 'armoured' | 'warded' | 'mender';
  barrier?: number;
  barrierAt?: number;
  /** The element a skill's hit left, which another element uses up. */
  mark?: Element;
  /** Seconds of it left, whose it is, and when this monster can react again. Host only. */
  markLeft?: number;
  markBy?: string;
  reactAt?: number;
  /** Set off if it dies before this time, by the Inferno or Powder passive. Host only. */
  fused?: number;
  blinkCooldown: number;
  hazardCooldown: number;
  targetTorchId?: number;
  isDecoy?: boolean;
  /** Waits where it stands until a hero comes near or hits its pack. */
  asleep?: boolean;
  pack?: number;
  /** One of a horde's many: dies in a hit or two, with little fuss. */
  minor?: boolean;
  /** A step up from those: takes a few hits. */
  soldier?: boolean;
  /** A leader worth hunting: a seal bearer, or one a last stand sends. */
  champion?: boolean;
  /** Last Stand Extinction Overtime Champion: drops bonus bounty materials & items on kill. */
  overtimeChampion?: boolean;
  /** Last Stand timeline mini-boss: a giant of its kind, never removed for distance. */
  miniBoss?: 'king_slime' | 'crypt_brute';
  /** The Last Stand Warden: killing him wins the run. */
  isWarden?: boolean;
  /** Bloater fuse: swelling for 0.6s before it bursts (host only). */
  bloaterFuseAt?: number;
  bloaterKillerId?: string;
  /** Leech: Heat drunk from each hero by player id, kept until it dies (host only). */
  leechDrankBy?: Record<string, number>;
  leechVictimId?: string;
  /** Bat flown past its line: remove silently, no XP/kill/drops. */
  batGone?: boolean;
  /** Walking in from afar; fights once it gets close. */
  roaming?: boolean;
  /** Leads a pack. */
  elite?: boolean;
  /** Runs at heroes instead of doing what its kind does. */
  rushes?: boolean;
  /** Stands in the hub to be hit. Never fights and never dies. */
  dummy?: Vec2;
  /** 3-State Boss cycle (`assault` -> `exposure` -> `broken`). */
  bossCycleState?: 'assault' | 'exposure' | 'broken';
  /** Current accumulated Break damage during `exposure`. */
  bossBreak?: number;
  /** Break bar capacity required to stagger the boss into `broken`. */
  bossBreakMax?: number;
  /** Visual ground telegraph shape during boss `windup`. */
  telegraphKind?: 'ring' | 'line' | 'target_ring' | 'channel';
  /** Ground telegraph radius in world units. */
  telegraphRadius?: number;
}

export type ProjectileStyle =
  | 'wand'
  | 'scattergun'
  | 'lance'
  | OrbStyle
  | 'storm'
  | 'moth'
  | 'slug'
  | 'shell'
  | 'flame'
  | 'spear'
  | 'quake'
  | 'enemy_imp'
  | 'enemy_skeleton'
  | 'enemy_shade'
  | 'enemy_seraph'
  | 'enemy_warden'
  | 'enemy_arrow';

/** An effect with no recipe: a shot struck a wall or column, which the renderer marks. */
export const WALL_HIT = 'wall_hit';
/** Likewise: shots have half broken a piece of scenery. */
export const SCENERY_CRACK = 'scenery_crack';

export interface VfxSpawnEvent {
  id: string;
  x: number;
  y: number;
  angle?: number;
  scale?: number;
}

export interface Projectile {
  id: number;
  owner: 'player' | 'enemy';
  /** The hero who fired it. */
  ownerId?: string;
  /** True when fired by a boss or boss decoy. */
  fromBoss?: boolean;
  /** Display name of the enemy or hazard that spawned it. */
  sourceName?: string;
  /** The enemy who fired it (host only), so its hits can be capped by who they came from. */
  sourceEnemyId?: number;
  /** Bursts on the first enemy it hits, this far. */
  blast?: number;
  /** Extra width, against enemies only. */
  reach?: number;
  /** Set on a special weapon's shots. Only the host has these. */
  traits?: ShotTraits;
  /** Runtime tag for special Forge Ascension or passive shots. */
  forgeTag?: 'focus' | 'impaled' | 'riposte' | 'scrapper_shock';
  /** Set on a skill's shots. Only the host has these. */
  boost?: Boost;
  /** Shared by the shots of one attack, for the Thermal Debt Law. Only the host has these. */
  volley?: { paid: boolean };
  /** Until its aura burns or the ground cracks again. */
  pulseTimer?: number;
  ricochetsLeft?: number;
  returning?: boolean;
  /** Seconds a weaving shot has flown, and the angle it is turned off its course. */
  age?: number;
  sway?: number;
  style?: ProjectileStyle;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  knockback: number;
  color: string;
  coreColor: string;
  pierceLeft: number;
  bouncesLeft: number;
  homing: boolean;
  life: number;
  isCrit: boolean;
  hitIds: Set<number>;
  trail: Vec2[];
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity?: number;
  kind?: 'spark' | 'dust' | 'smoke' | 'debris';
}

export interface MuzzleFlash {
  x: number;
  y: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  /** A hit its target was weak to shows bigger, and a resisted one dull. */
  fit?: 'weak' | 'resisted';
}

export interface LightningArc {
  points: Vec2[];
  life: number;
  maxLife: number;
}

export interface FlareRing {
  x: number;
  y: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface ShockwaveEvent {
  id: number;
  x: number;
  y: number;
  age: number;
  maxAge: number;
  maxRadius: number;
  strength: number;
  color: string;
}

export interface PyrePillar {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  radius: number;
  fuse: number;
  maxFuse: number;
  erupted: boolean;
  life: number;
  maxLife: number;
  empowered: boolean;
  boost: Boost;
  /** A ring of spires: `radius` is the ring's, and `life` how long it holds. */
  ring?: boolean;
  /** Enemies a ring has caught. Only the host keeps count. */
  held?: number[];
}

export interface EmberOrb {
  id: number;
  ownerId: string;
  /** Place in the volley, which decides its curve. */
  index: number;
  /** How many are in the volley, if not as many as usual. */
  volley?: number;
  /** An Ember Swarm's first orb: where it lands, the cast's gems do. */
  lands?: boolean;
  /** Waits where it was thrown from, not with its owner: a torch threw it. */
  planted?: boolean;
  fromX: number;
  fromY: number;
  /** Where its path ends now; eases towards aimX/aimY. */
  toX: number;
  toY: number;
  aimX: number;
  aimY: number;
  targetId: number | null;
  /** Seconds since launch; negative while waiting its turn. */
  age: number;
  hit: boolean;
  empowered: boolean;
  boost: Boost;
}

export interface CinderTide {
  id: number;
  ownerId: string;
  /** Where it was cast; it runs `dist` along `angle` and the finale lands there. */
  x: number;
  y: number;
  angle: number;
  dist: number;
  age: number;
  stage: 'wave' | 'gather' | 'splash';
  hitIds: number[];
  empowered: boolean;
  boost: Boost;
}

export interface RollingKeg {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  empowered: boolean;
  boost: Boost;
}

/** Ground a Scorch gem left burning. Only the host has these; guests see the effect. */
export interface Scorch {
  ownerId: string;
  x: number;
  y: number;
  radius: number;
  age: number;
  boost: Boost;
}

/** Something a skill does after a delay. Only the host has these. */
export interface LaterAct {
  /** In game time. */
  at: number;
  playerId: string;
  act: () => void;
}

/** A cast an Echo gem will repeat. Only the host has these. */
export interface EchoCast {
  /** In game time. */
  at: number;
  playerId: string;
  skillId: string;
  empowered: boolean;
  boost: Boost;
  /** Where the first one was aimed. */
  aim: Vec2;
}

export interface SolarBeam {
  id: number;
  originX: number;
  originY: number;
  angle: number;
  angularSpeed: number;
  length: number;
  width: number;
  telegraph: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface BossIntroState {
  active: boolean;
  timer: number;
  duration: number;
  bossName: string;
  subtitle: string;
  bossX: number;
  bossY: number;
}

export type PickupKind = 'xp' | 'gold' | 'heart' | 'gem' | DroppedId;

export interface Pickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  bobPhase: number;
  life: number;
}

export type PropKind = 'urn' | 'crate' | 'barrel' | 'torch' | 'merchant' | 'shrine' | 'hub_merchant' | 'blacksmith' | 'chest' | 'mission_gate' | 'ember_altar';

export interface Prop {
  id: number;
  kind: PropKind;
  x: number;
  y: number;
  radius: number;
  hp: number;
  destructible: boolean;
  lit?: boolean;
  turretTimer?: number;
  used?: boolean;
}

export type SceneryKind =
  | 'sarcophagus'
  | 'sarcophagus_open'
  | 'altar'
  | 'knight'
  | 'angel'
  | 'bookshelf'
  | 'stump'
  | 'dead_tree'
  | 'fence'
  | 'tomb_round'
  | 'tomb_cross'
  | 'tomb_broken'
  | 'candelabra'
  | 'candles'
  | 'bones'
  | 'skulls'
  | 'rubble'
  | 'banner'
  | 'chains'
  | 'moonbeam'
  | 'glowcaps'
  | 'giant_cap'
  | 'wall_caps'
  | 'minecart'
  | 'mine_post'
  | 'crystals'
  | 'lantern'
  | 'ribcage'
  | 'coffin'
  | 'tools'
  | 'waterfall'
  | 'roots'
  | 'root_knot'
  | 'saint'
  | 'boat'
  | 'boulders'
  | 'stalagmite'
  | 'forge'
  | 'anvil'
  | 'crucible'
  | 'bellows'
  | 'weapon_rack'
  | 'slag_heap'
  | 'lava_cracks'
  | 'idol'
  | 'pyre_brazier'
  | 'obelisk'
  | 'fire_altar'
  | 'strongbox'
  | 'obsidian_spire'
  | 'iron_cage'
  | 'chain_post'
  | 'lava_fall'
  | 'cult_banner'
  | 'furnace_grate';

/** Furniture. Unlike a Prop it is part of the room's mesh, and all it can do is break. */
export interface Scenery {
  kind: SceneryKind;
  x: number;
  y: number;
  /** Damage so far. Only the host counts it. */
  hits?: number;
  broken?: boolean;
  /** Holds the prize at the end of a side path. */
  reward?: boolean;
}

export interface Decal {
  x: number;
  y: number;
  radius: number;
  color: string;
  alpha: number;
}

export interface DoorOption {
  rect: Rect;
  label: string;
  roomType: RoomType;
  accent: string;
  isFloorAdvance?: boolean;
}

export interface MerchantItem {
  id: string;
  kind: 'relic' | 'heal' | 'max_hp' | 'reroll';
  name: string;
  desc: string;
  cost: number;
  icon: string;
  upgradeId?: string;
  sold: boolean;
}

export interface ShrineOption {
  id: string;
  name: string;
  costLabel: string;
  desc: string;
  icon: string;
  affordable: boolean;
  apply: (player: Player) => void;
}

export interface RoomState {
  floor: number;
  roomIndex: number;
  biome: BiomeId;
  biomeName: string;
  roomType: RoomType;
  isBossRoom: boolean;
  templateName: string;
  cols: number;
  rows: number;
  tileSize: number;
  worldW: number;
  worldH: number;
  tiles: TileKind[][];
  hazards: FloorHazard[];
  floorVariants: number[][];
  obstacles: Rect[];
  scenery: Scenery[];
  /** Enemies still to come, one group at a time. Only the host has them. */
  waves: Enemy[][];
  doors: DoorOption[];
  gateLocked: boolean;
  cleared: boolean;
  bossRewardGiven: boolean;
  bossName: string;
  shrineUsed: boolean;
  merchantItems: MerchantItem[];
  cursedRewardPending: boolean;
  /** Set when this is a big explorable area, not a single room. */
  area?: AreaInfo;
  mission?: RoomMission;
}

/** Plain JSON, like the rest of a room. */
export interface AreaInfo {
  seed: number;
  start: { x: number; y: number };
  /** In tiles. */
  pieces: { name: string; col: number; row: number; mirrored: boolean; side: boolean }[];
  rewards: { kind: 'tomb' | 'shrine'; x: number; y: number }[];
  /** Where packs can sleep, in tiles. */
  nests: [col: number, row: number][];
}

export interface UpgradeDef {
  id: string;
  name: string;
  tag: string;
  desc: string;
  icon: string;
  maxStacks: number;
  cursed?: boolean;
  apply: (player: Player) => void;
}

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  firing: boolean;
  dashPressed: boolean;
  /** One bit for each skill slot just pressed. */
  casts: number;
  interactPressed: boolean;
  mouseX: number;
  mouseY: number;
  mouseScreenX?: number;
  mouseScreenY?: number;
}

export interface SaveRecords {
  bestScore: number;
  bestFloor: number;
  winsByWeapon: Record<WeaponId, number>;
  fastestClearSec: number | null;
  bestSurviveSec?: number;
  unlockedAscension: number;
}
