import { CRYPT_MASTERY, DEFENCE, GOALS, LEVELS } from '../balance';
import { applyLsBoosts, emptyGoalStats, LS_OPEN_ALL } from '../goals';
import { getLsState } from '../stash';
import type { GateModifierId } from '../cryptMastery';
import { applyPassives } from '../passives';
import { applyForged } from '../forge';
import { Gear, getItem, readGear } from '../gear';
import { SLOTS, startingAuras } from '../skills';
import { hordeTotal } from '../hordes';
import { MissionKind, xpCost } from '../missions';
import { CANVAS_H, CANVAS_W, PLAYER_SPAWN_X, PLAYER_SPAWN_Y } from '../roomSize';
import { InputState, Player, PLAYER_ACCENTS, RoomState, SaveRecords, Vec2, WeaponId } from '../types';
import { WEAPONS } from '../weapons';

export const SAVE_STORAGE_KEY = 'embercrypt_records_v2';

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** Experience from one level to the next. Bigger parties meet more monsters, so they need more. */
export function xpForLevel(level: number, players: number, kind?: MissionKind): number {
  const cost = (LEVELS.firstLevel + (level - 1) * LEVELS.perLevel) * (LEVELS.early[level - 1] ?? 1);
  return Math.max(1, Math.round((cost * xpCost(kind, level) * hordeTotal(players)) / hordeTotal(1)));
}

export function defaultInput(): InputState {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    firing: false,
    dashPressed: false,
    casts: 0,
    interactPressed: false,
    mouseX: PLAYER_SPAWN_X,
    mouseY: PLAYER_SPAWN_Y - 40,
    mouseScreenX: CANVAS_W / 2,
    mouseScreenY: CANVAS_H / 2 - 40,
  };
}

export interface CreatePlayerOpts {
  /** Last Stand applies this hero's boosts and goal unlocks; every other mission leaves them off. */
  mission?: MissionKind;
  /** Boost ranks to run with (a guest's own, sent to the host). Defaults to this machine's stash. */
  lsBoosts?: Record<string, number>;
  /** Goals done at run start. Defaults to this machine's stash. */
  lsGoals?: string[];
}

export function createInitialPlayer(
  id: string,
  slot: number,
  name: string,
  weaponId: WeaponId,
  ascensionLevel: number,
  gear: Gear = readGear(null, weaponId),
  opts?: CreatePlayerOpts
): Player {
  const w = { ...WEAPONS[weaponId], ...getItem(gear.weapon)?.stats };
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
    hp: DEFENCE.health,
    maxHp: DEFENCE.health,
    ward: 0,
    wardFadeAt: 0,
    armour: 0,
    dashCharges: 2,
    maxDashCharges: 2,
    dashTimer: 0,
    dashCooldownTimer: 0,
    dashDirX: 0,
    dashDirY: -1,
    invulnTimer: 0,
    fireTimer: 0,
    xp: 0,
    xpToNext: xpForLevel(1, 1),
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
    gear,
    finds: 0,
    gemFinds: 0,
    matFinds: {},
    bossGemFinds: 0,
    bossKills: { warden: 0, shade: 0, seraph: 0 },
    prismTurns: [0, 0, 0, 0],
    wardAt: 0,
    heat: 0,
    burnoutTimer: 0,
    charge: 0,
    heatCoolDelay: 0,
    inLightPool: false,
    inOverdrive: false,
    runTime: 0,
    ascensionLevel,
    rerolls: 1,
    downed: false,
    reviveProgress: 0,
    pickQueue: [],
    draftChoices: [],
    selfRevives: 0,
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
    attackAnimTimer: 0,
    attackAnimDuration: 0,
    castTimer: 0,
    castDuration: 0,
    stepDustTimer: 0,
    hurtVignetteTimer: 0,
    burnoutFlashTimer: 0,
    dashBufferTimer: 0,
    cooldowns: Array(SLOTS).fill(0),
    castBuffer: Array(SLOTS).fill(0),
    aurasOn: startingAuras(gear.skills),
    warCries: 0,
    ashSkin: 0,
    ashSkinUntil: 0,
    comboWait: {},
    prevMoveDirX: 0,
    prevMoveDirY: 0,
    wasInOverdrive: false,
    overdriveWarnTimer: 0,
    dashEndSquash: 0,
    tideCharge: 0,
    aegisTimer: 0,
    aegisAngle: -Math.PI / 2,
    aegisEmpowered: false,
    aegisReflectCount: 0,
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
      xpMult: 1,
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
    goalStats: emptyGoalStats(),
    lsDoneGoals: [],
    goalsDoneThisRun: [],
    lsBoosts: {},
    relics: {},
    relicOrder: [],
    afterimages: [],
  };
  w.applyPassive(p);
  getItem(gear.armour)?.apply?.(p);
  getItem(gear.charm)?.apply?.(p);
  applyForged(p);
  applyPassives(p);
  if (opts?.mission === 'survive') {
    // Last Stand only: hub gear/passives are already empty here (runGearFor), so nothing else leaks in.
    const local = opts.lsBoosts === undefined && opts.lsGoals === undefined ? getLsState() : undefined;
    p.lsDoneGoals = LS_OPEN_ALL ? GOALS.map((g) => g.id) : (opts.lsGoals ?? local?.goals ?? []);
    applyLsBoosts(p, opts.lsBoosts ?? local?.lsBoosts);
    // The starter wand's full knockback holds a stationary bubble against the opening stream;
    // in Last Stand only, bolts shove less so closing packs actually arrive.
    if (p.weaponId === 'wand') p.stats.knockback = Math.round(p.stats.knockback * 0.6);
  }
  return p;
}

/** Rebuilds a hero's weapon, gear, and passive stats in place when swapping loadouts in the hub. */
export function refreshHubPlayer(p: Player, weaponId: WeaponId, gear: Gear, ascensionLevel: number): void {
  const fresh = createInitialPlayer(p.id, p.slot, p.name, weaponId, ascensionLevel, gear);
  // Someone else changing gear must not switch this hero's auras back on.
  if (gear.skills.join() !== p.gear.skills.join()) p.aurasOn = fresh.aurasOn;
  // Debt, Heat and charge mean different things under another Law.
  if (gear.law !== p.gear.law) p.heat = p.charge = p.burnoutTimer = 0;
  p.weaponId = weaponId;
  p.gear = gear;
  p.ascensionLevel = ascensionLevel;
  p.hp = fresh.hp;
  p.maxHp = fresh.maxHp;
  p.armour = fresh.armour;
  p.ward = 0;
  p.maxDashCharges = fresh.maxDashCharges;
  p.dashCharges = fresh.dashCharges;
  p.cooldowns = fresh.cooldowns;
  p.warCries = 0;
  p.ashSkin = 0;
  p.zeal = undefined;
  p.comboRune = undefined;
  p.stats = fresh.stats;
}

/** Applies active Crypt Mastery Gate Modifiers to a player at run start. */
export function applyGateModifiersToPlayer(p: Player, modifiers: readonly GateModifierId[]): void {
  if (modifiers.includes('glass_covenant')) {
    const gc = CRYPT_MASTERY.modifiers.glass_covenant;
    p.maxHp = Math.max(20, Math.round(p.maxHp * gc.hpMult));
    p.hp = Math.min(p.hp, p.maxHp);
    p.stats.damage *= gc.damageMult;
    p.rerolls += gc.bonusRerolls;
  }
  if (modifiers.includes('overheated_crypt')) {
    const oc = CRYPT_MASTERY.modifiers.overheated_crypt;
    p.stats.heatGainMult *= oc.heatGainMult;
    p.stats.overdriveMin = Math.max(20, p.stats.overdriveMin - oc.overdriveShift);
  }
}

export function loadRecordsFromStorage(): SaveRecords {
  const fallback: SaveRecords = {
    bestScore: 0,
    bestFloor: 1,
    winsByWeapon: { wand: 0, scattergun: 0, lance: 0 },
    fastestClearSec: null,
    unlockedAscension: 0,
  };
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SaveRecords>;
    return {
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      bestFloor: typeof parsed.bestFloor === 'number' ? parsed.bestFloor : 1,
      winsByWeapon: {
        wand: parsed.winsByWeapon?.wand ?? 0,
        scattergun: parsed.winsByWeapon?.scattergun ?? 0,
        lance: parsed.winsByWeapon?.lance ?? 0,
      },
      fastestClearSec: typeof parsed.fastestClearSec === 'number' ? parsed.fastestClearSec : null,
      bestSurviveSec: typeof parsed.bestSurviveSec === 'number' ? parsed.bestSurviveSec : 0,
      unlockedAscension: typeof parsed.unlockedAscension === 'number' ? parsed.unlockedAscension : 0,
    };
  } catch {
    return fallback;
  }
}

export function saveRecordsToStorage(records: SaveRecords): void {
  try {
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage errors
  }
}

export function buildJaggedArc(x1: number, y1: number, x2: number, y2: number): Vec2[] {
  const pts: Vec2[] = [{ x: x1, y: y1 }];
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

/** Far enough past the screen edge, in any window shape, that nobody can see it. Ordinary rooms count as all in view. */
export function isNearView(host: { room: RoomState; camX: number; camY: number }, x: number, y: number): boolean {
  if (!host.room.area) return true;
  const dx = x - host.camX - CANVAS_W / 2;
  const dy = y - host.camY - CANVAS_H / 2;
  return Math.abs(dx) < 480 && dy > -420 && dy < 240;
}
