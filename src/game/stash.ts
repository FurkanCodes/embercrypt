import { DROPS, FORGE, LS_BOOSTS, type LsBoostId, MASTERY, MIGRATION_REFUNDS, PRICES } from './balance';
import { completedGoalIds, normalizeLsBoosts, validateGoalIds } from './goals';
import { type CosmeticId, readCosmetic, TRIALS, type TrialDef } from './cryptMastery';
import { FORGE_STAGES, Forged, ForgeStage, forgeUnlockCost, getForgeMod, modFits, readForged } from './forge';
import { canWear, forgeKeyFor, Gear, GEAR_SLOTS, GearSlot, getItem, ItemDef, ITEMS, itemSlotForKey, starterWeaponKey } from './gear';
import { LawId, readLaw } from './laws';
import { masteryLevel } from './mastery';
import { Materials, MATERIALS } from './materials';
import type { MissionKind } from './missions';
import { readPassives } from './passives';
import { gemFits, getSkill, readForm, readSkills, readSockets, skillsFor, startingSkills } from './skills';
import { ELEMENT_GEMS, GemDef, GemId, GEMS, getGem, MAX_COPIES, SOCKETS } from './skills/gems';
import type { SkillForm } from './skills/types';
import type { BossVariant, GoalStats, WeaponId } from './types';

/**
 * Everything a player owns, kept on their own computer. When the shape changes,
 * raise VERSION and teach `migrateStash` the old one, so nobody loses their items.
 */
export interface Stash {
  version: number;
  /** Owned item id -> 1 (single-copy catalog). */
  items: Record<string, number>;
  worn: Partial<Record<WeaponId, Partial<Record<GearSlot, string>>>>;
  /** Skill ids by slot, for each hero. */
  skills: Partial<Record<WeaponId, string[]>>;
  /** Gem id to how many, up to MAX_COPIES. */
  gems: Record<string, number>;
  /** For each hero, the gems in each skill. Each hero can use every copy. */
  sockets: Partial<Record<WeaponId, Record<string, string[]>>>;
  gold: number;
  /** What the forge will craft with. */
  materials: Materials;
  /** Item key (item id or `starter_<hero>`) to unlocked modifier ids. */
  unlockedForge: Record<string, string[]>;
  /** Item key to selected modifier per stage (`foundation`, `synergy`, `ascension`). */
  forged: Record<string, Forged>;
  /** Per-boss persistent personal pity counter (kills without an unowned drop). */
  bossPity: Partial<Record<BossVariant, number>>;
  /** Persisted Hub Merchant stock of item ids. */
  stock: string[];
  /** All the mastery XP ever earned with each hero. */
  xp: Partial<Record<WeaponId, number>>;
  /** Skills unlocked beyond the starting ones. Never taken back. */
  unlocked: string[];
  /** Skills still to choose: shared ones, and each hero's own. */
  picks: { shared: number } & Partial<Record<WeaponId, number>>;
  passives: Partial<Record<WeaponId, string[]>>;
  /** The Law each hero keeps. */
  laws: Partial<Record<WeaponId, string>>;
  /** Skill id to the missions played with it on a key. A failed one counts for part of one. */
  uses: Record<string, number>;
  /** Forms earned, as `skill/form`. Never taken back. */
  opened: string[];
  /** For each hero, the form chosen for each skill, or '' for none. */
  forms: Partial<Record<WeaponId, Record<string, string>>>;
  /** Up to 3 saved build loadouts per hero. */
  loadouts: Partial<Record<WeaponId, (SavedLoadout | null)[]>>;
  /** Last selected/saved loadout index per hero, or undefined. */
  activeLoadout: Partial<Record<WeaponId, number>>;
  /** Completed Phase 7 Crypt Mastery Trial IDs. */
  trials: string[];
  /** Victory counts per mission mode (`survive`, `hunt`, `descent`). */
  modeWins: Partial<Record<MissionKind, number>>;
  /** Unlocked prestige aura VFX cosmetic IDs. */
  cosmetics: string[];
  /** Active equipped VFX cosmetic per hero. */
  equippedCosmetic: Partial<Record<WeaponId, CosmeticId>>;
  /** Last Stand goals done, forever. Never taken back. */
  goals: string[];
  /** Last Stand Ember Dust boost ranks, by boost id. */
  lsBoosts: Record<string, number>;
}

export interface SavedLoadout {
  name: string;
  worn: Partial<Record<GearSlot, string>>;
  forged: Record<string, Forged>;
  skills: string[];
  sockets: Record<string, string[]>;
  forms: Record<string, string>;
  passives: string[];
  law?: LawId;
}

export const LOADOUT_SLOTS = 3;

/** One item found in a mission. */
export interface Find {
  item: ItemDef;
  /** Single-copy items are always rank 1; kept for summary display. */
  rank: number;
  /** Left behind in a failed Descent mission (outside Safe Pocket). */
  lost?: boolean;
  /** Source boss catalog for deferred Descent drops so pity resets once banked. */
  boss?: BossVariant;
  /** Protected in Descent's 1-slot Safe Pocket. */
  safePocket?: boolean;
}

export interface DropResult {
  find?: Find;
  converted?: Materials;
}

export interface BossDropResult extends DropResult {
  boss: BossVariant;
  pityAfter: number;
}

const STORAGE_KEY = 'embercrypt_stash';
export const STASH_VERSION = 12;
/** So there is something to try at the Ember Altar. */
const STARTER_GEMS = { split: 1, scorch: 1, frost: 1, storm: 1, vacuum: 1 };
const BOSS_VARIANTS: BossVariant[] = ['warden', 'shade', 'seraph'];
export const SPARE_GEM_DUST = PRICES.spareGemDust;
export const DUST_BUNDLE = PRICES.dustBundle;
export const MERCHANT_REFRESH_COST = PRICES.merchantRefresh;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const nonNegInt = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

/** Used when the browser won't store anything, so items last at least until the page closes. */
let unsaved: Stash | null = null;

function emptyStash(): Stash {
  return {
    version: STASH_VERSION,
    items: {},
    worn: {},
    skills: {},
    gems: { ...STARTER_GEMS },
    sockets: {},
    gold: 0,
    materials: {},
    unlockedForge: {},
    forged: {},
    bossPity: {},
    stock: [],
    xp: {},
    unlocked: [],
    picks: { shared: 0 },
    passives: {},
    laws: {},
    uses: {},
    opened: [],
    forms: {},
    loadouts: {},
    activeLoadout: {},
    trials: [],
    modeWins: {},
    cosmetics: [],
    equippedCosmetic: {},
    goals: [],
    lsBoosts: {},
  };
}

function addMaterials(target: Materials, gain: Materials, times = 1): void {
  if (times <= 0) return;
  for (const { id } of MATERIALS) {
    const amt = (gain[id] ?? 0) * times;
    if (amt > 0) target[id] = (target[id] ?? 0) + amt;
  }
}

/**
 * Normalizes and migrates any saved stash object to `STASH_VERSION` (v12).
 * Idempotent: running on a v12 stash never awards duplicate migration compensation.
 * v12 adds Last Stand `goals`/`lsBoosts` (default empty); older saves keep their modes
 * open through `modeWins`, while Last Stand hero locks apply to every save.
 */
export function migrateStash(saved: unknown): Stash {
  if (!isRecord(saved) || !isRecord(saved.items)) return emptyStash();
  const savedVersion = typeof saved.version === 'number' ? saved.version : 0;
  const fromLegacy = savedVersion < STASH_VERSION;

  const materials: Materials = {};
  for (const { id } of MATERIALS) {
    const count = nonNegInt(isRecord(saved.materials) ? saved.materials[id] : 0);
    if (count > 0) materials[id] = count;
  }

  // Convert legacy Ember Shards -> Ember Dust once during < v11 migration.
  if (fromLegacy) {
    const legacyShards = nonNegInt(saved.shards);
    if (legacyShards > 0) addMaterials(materials, { dust: legacyShards * MIGRATION_REFUNDS.dustPerShard });
  }

  const items: Stash['items'] = {};
  for (const [id, rank] of Object.entries(saved.items)) {
    const r = nonNegInt(rank);
    if (r >= 1) {
      items[id] = 1;
      if (fromLegacy && r > 1) addMaterials(materials, MIGRATION_REFUNDS.perRemovedRank, r - 1);
    }
  }

  const worn: Stash['worn'] = {};
  const skills: Stash['skills'] = {};
  const sockets: Stash['sockets'] = {};
  const gems: Stash['gems'] = isRecord(saved.gems) ? {} : { ...STARTER_GEMS };
  for (const [id, count] of Object.entries(isRecord(saved.gems) ? saved.gems : {})) {
    if (nonNegInt(count) > 0) gems[id] = Math.min(MAX_COPIES, nonNegInt(count));
  }
  if (savedVersion < 8) for (const id of Object.keys(STARTER_GEMS)) gems[id] ||= 1;

  const xp: Stash['xp'] = {};
  const passives: Stash['passives'] = {};
  const laws: Stash['laws'] = {};
  const picks: Stash['picks'] = { shared: nonNegInt(isRecord(saved.picks) ? saved.picks.shared : 0) };
  const forms: Stash['forms'] = {};
  const uses: Stash['uses'] = {};
  for (const [id, played] of Object.entries(isRecord(saved.uses) ? saved.uses : {})) {
    if (typeof played === 'number' && Number.isFinite(played) && played > 0) uses[id] = played;
  }
  const opened = Array.isArray(saved.opened) ? saved.opened.filter((id): id is string => typeof id === 'string') : [];
  const unlocked = Array.isArray(saved.unlocked) ? saved.unlocked.filter((id): id is string => typeof id === 'string') : null;

  for (const hero of ['wand', 'scattergun', 'lance'] as const) {
    xp[hero] = nonNegInt(isRecord(saved.xp) ? saved.xp[hero] : 0);
    picks[hero] = nonNegInt(isRecord(saved.picks) ? saved.picks[hero] : 0);
    const taken = isRecord(saved.passives) ? saved.passives[hero] : undefined;
    if (Array.isArray(taken)) passives[hero] = taken.filter((id): id is string => typeof id === 'string');
    const law = isRecord(saved.laws) ? saved.laws[hero] : undefined;
    if (typeof law === 'string') laws[hero] = law;
    const set = isRecord(saved.worn) ? saved.worn[hero] : undefined;
    if (isRecord(set)) worn[hero] = set as Partial<Record<GearSlot, string>>;
    const chosen = isRecord(saved.skills) ? saved.skills[hero] : undefined;
    if (Array.isArray(chosen)) skills[hero] = chosen.filter((id): id is string => typeof id === 'string');
    const shaped = isRecord(saved.forms) ? saved.forms[hero] : undefined;
    for (const [skillId, formId] of Object.entries(isRecord(shaped) ? shaped : {})) {
      if (typeof formId === 'string') (forms[hero] ??= {})[skillId] = formId;
    }
    const filled = isRecord(saved.sockets) ? saved.sockets[hero] : undefined;
    for (const [skillId, inside] of Object.entries(isRecord(filled) ? filled : {})) {
      if (Array.isArray(inside)) (sockets[hero] ??= {})[skillId] = inside.filter((id): id is string => typeof id === 'string');
    }
  }

  const unlockedForge: Record<string, string[]> = {};
  if (isRecord(saved.unlockedForge)) {
    for (const [key, list] of Object.entries(saved.unlockedForge)) {
      const slot = itemSlotForKey(key);
      if (!slot || !Array.isArray(list)) continue;
      const valid = [...new Set(list.filter((id): id is string => typeof id === 'string' && Boolean(getForgeMod(id))))];
      if (valid.length > 0) unlockedForge[key] = valid;
    }
  }

  const forged: Record<string, Forged> = {};
  for (const [key, value] of Object.entries(isRecord(saved.forged) ? saved.forged : {})) {
    const slot = itemSlotForKey(key);
    if (!slot || !isRecord(value)) continue;
    // Legacy v10 shape: { id: string, level: 1 | 2 }
    if (typeof value.id === 'string') {
      const mod = getForgeMod(value.id);
      if (modFits(mod, slot, mod?.stage ?? 'foundation', key)) {
        const list = (unlockedForge[key] ??= []);
        if (!list.includes(mod.id)) list.push(mod.id);
        forged[key] = { [mod.stage]: mod.id };
        if (fromLegacy && nonNegInt(value.level) >= 2) {
          addMaterials(materials, MIGRATION_REFUNDS.greaterBySlot[slot]);
        }
      }
      continue;
    }
    // v11 shape: { foundation?, synergy?, ascension? }
    const parsed = readForged(value, slot, key);
    if (parsed) {
      const list = (unlockedForge[key] ??= []);
      for (const stage of FORGE_STAGES) {
        const id = parsed[stage];
        if (id && !list.includes(id)) list.push(id);
      }
      forged[key] = parsed;
    }
  }

  const bossPity: Stash['bossPity'] = {};
  if (isRecord(saved.bossPity)) {
    for (const boss of BOSS_VARIANTS) {
      const count = nonNegInt(saved.bossPity[boss]);
      if (count > 0) bossPity[boss] = count;
    }
  }

  const stock = Array.isArray(saved.stock) ? saved.stock.filter((s): s is string => typeof s === 'string') : [];
  const loadouts: Stash['loadouts'] = {};
  const activeLoadout: Stash['activeLoadout'] = {};
  for (const hero of ['wand', 'scattergun', 'lance'] as const) {
    const rawSlots = isRecord(saved.loadouts) ? saved.loadouts[hero] : undefined;
    if (Array.isArray(rawSlots)) {
      loadouts[hero] = Array.from({ length: LOADOUT_SLOTS }, (_, idx) => sanitizeSavedLoadout(rawSlots[idx], hero, idx));
    }
    const rawActive = isRecord(saved.activeLoadout) ? saved.activeLoadout[hero] : undefined;
    if (typeof rawActive === 'number' && Number.isInteger(rawActive) && rawActive >= 0 && rawActive < LOADOUT_SLOTS) {
      if (loadouts[hero]?.[rawActive]) activeLoadout[hero] = rawActive;
    }
  }
  const validTrialIds = new Set<string>(TRIALS.map((t) => t.id));
  const trials = Array.isArray(saved.trials)
    ? [...new Set(saved.trials.filter((id): id is string => typeof id === 'string' && validTrialIds.has(id)))]
    : [];
  const modeWins: Partial<Record<MissionKind, number>> = {};
  if (isRecord(saved.modeWins)) {
    for (const kind of ['hunt', 'survive', 'descent'] as const) {
      const c = nonNegInt(saved.modeWins[kind]);
      if (c > 0) modeWins[kind] = c;
    }
  }
  const cosmetics = Array.isArray(saved.cosmetics)
    ? [...new Set(saved.cosmetics.map((id) => readCosmetic(id)).filter((id): id is CosmeticId => id !== undefined))]
    : [];
  const equippedCosmetic: Partial<Record<WeaponId, CosmeticId>> = {};
  if (isRecord(saved.equippedCosmetic)) {
    for (const hero of ['wand', 'scattergun', 'lance'] as const) {
      const cos = readCosmetic(saved.equippedCosmetic[hero]);
      if (cos && cosmetics.includes(cos)) equippedCosmetic[hero] = cos;
    }
  }
  const goals = validateGoalIds(saved.goals);
  const lsBoosts = normalizeLsBoosts(saved.lsBoosts);
  return {
    version: Math.max(STASH_VERSION, savedVersion),
    items,
    worn,
    skills,
    gems,
    sockets,
    gold: nonNegInt(saved.gold),
    materials,
    unlockedForge,
    forged,
    bossPity,
    stock,
    xp,
    unlocked: unlocked ?? [...new Set(Object.values(skills).flat())],
    picks,
    passives,
    laws,
    uses,
    opened,
    forms,
    loadouts,
    activeLoadout,
    trials,
    modeWins,
    cosmetics,
    equippedCosmetic,
    goals,
    lsBoosts,
  };
}

/** Read afresh each time, because another tab may have changed it. */
function read(): Stash {
  if (unsaved) return unsaved;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return emptyStash();
    const saved: unknown = JSON.parse(raw);
    if (!isRecord(saved) || !isRecord(saved.items)) throw new Error('Not a stash');
    const savedVersion = typeof saved.version === 'number' ? saved.version : 0;
    const stash = migrateStash(saved);
    if (savedVersion < STASH_VERSION) write(stash);
    return stash;
  } catch {
    try {
      if (raw !== null) localStorage.setItem(`${STORAGE_KEY}_unreadable`, raw);
    } catch {
      // Nothing more to be done.
    }
    return emptyStash();
  }
}

function write(stash: Stash): void {
  // An old cached page must not damage what a newer version saved.
  if (stash.version > STASH_VERSION) {
    unsaved = stash;
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...stash, version: STASH_VERSION }));
  } catch {
    unsaved = stash;
  }
}

export function getWallet(): { gold: number } {
  return { gold: read().gold };
}

export function bankLoot(gold: number): void {
  const addGold = Math.max(0, Math.floor(gold));
  if (addGold === 0) return;
  const stash = read();
  stash.gold += addGold;
  write(stash);
}

export function getMaterials(): Materials {
  return read().materials;
}

export function bankMaterials(gain: Materials): void {
  const hasAny = MATERIALS.some(({ id }) => (gain[id] ?? 0) > 0);
  if (!hasAny) return;
  const stash = read();
  addMaterials(stash.materials, gain);
  write(stash);
}

export function forgedOn(itemKey: string): Forged | undefined {
  return read().forged[itemKey];
}

export function unlockedModsFor(itemKey: string): string[] {
  return read().unlockedForge[itemKey] ?? [];
}

/** Takes materials, unless there are not enough. */
function pay(stash: Stash, cost: Materials): boolean {
  if (MATERIALS.some(({ id }) => (stash.materials[id] ?? 0) < (cost[id] ?? 0))) return false;
  for (const { id } of MATERIALS) {
    if (cost[id]) stash.materials[id] = stash.materials[id]! - cost[id];
  }
  return true;
}

function canForgeKey(stash: Stash, itemKey: string, hero: WeaponId): GearSlot | undefined {
  if (itemKey === starterWeaponKey(hero)) return 'weapon';
  const item = getItem(itemKey);
  if (!item || !stash.items[itemKey] || !canWear(item, item.slot, hero)) return undefined;
  return item.slot;
}

/** Makes a chosen item the player doesn't own (foundation gear or direct Boss Heart craft). */
export function craftItem(itemId: string, hero: WeaponId): Find | null {
  const stash = read();
  const item = getItem(itemId);
  if (!item || stash.items[itemId] || !canWear(item, item.slot, hero)) return null;
  const cost = FORGE.craft[item.source === 'foundation' ? 'foundation' : 'boss'][item.slot];
  if (!pay(stash, cost)) return null;
  const rank = grantToStash(stash, item, hero);
  write(stash);
  return { item, rank };
}

/** Unlocks a Forge modifier once (paying materials) and equips it onto `itemKey`. */
export function unlockForgeMod(itemKey: string, hero: WeaponId, modId: string): boolean {
  const stash = read();
  const slot = canForgeKey(stash, itemKey, hero);
  if (!slot) return false;
  const mod = getForgeMod(modId);
  if (!modFits(mod, slot, mod?.stage ?? 'foundation', itemKey)) return false;
  const list = (stash.unlockedForge[itemKey] ??= []);
  if (list.includes(mod.id)) return false;
  if (!pay(stash, forgeUnlockCost(slot, mod.stage))) return false;
  list.push(mod.id);
  stash.forged[itemKey] = { ...stash.forged[itemKey], [mod.stage]: mod.id };
  write(stash);
  return true;
}

/** Freely switches among previously unlocked Forge modifiers on `itemKey` (or clears with `undefined`). */
export function selectForgeMod(itemKey: string, hero: WeaponId, stage: ForgeStage, modId: string | undefined): boolean {
  const stash = read();
  const slot = canForgeKey(stash, itemKey, hero);
  if (!slot) return false;
  const next: Forged = { ...stash.forged[itemKey] };
  if (modId === undefined) {
    delete next[stage];
  } else {
    const mod = getForgeMod(modId);
    if (!modFits(mod, slot, stage, itemKey)) return false;
    if (!(stash.unlockedForge[itemKey] ?? []).includes(mod.id)) return false;
    next[stage] = mod.id;
  }
  if (next.foundation || next.synergy || next.ascension) stash.forged[itemKey] = next;
  else delete stash.forged[itemKey];
  write(stash);
  return true;
}

export function ownsItem(id: string): boolean {
  return (read().items[id] ?? 0) >= 1;
}

/** 1 if owned, 0 if not (single-copy catalog). */
export function itemRank(id: string): number {
  return ownsItem(id) ? 1 : 0;
}

export function bossPityFor(boss: BossVariant): number {
  return read().bossPity[boss] ?? 0;
}

export function bossPityChance(boss: BossVariant): number {
  const pity = bossPityFor(boss);
  return DROPS.bossPity[Math.min(pity, DROPS.bossPity.length - 1)];
}

function grantToStash(stash: Stash, item: ItemDef, hero: WeaponId): number {
  stash.items[item.id] = 1;
  // Nothing there yet, so it goes straight on. Weapons change how you play, so those are the player's choice.
  const worn = stash.worn[hero]?.[item.slot];
  if (item.slot !== 'weapon' && (worn === undefined || !stash.items[worn])) {
    stash.worn[hero] = { ...stash.worn[hero], [item.slot]: item.id };
  }
  return 1;
}

export function gearFor(hero: WeaponId): Gear {
  const stash = read();
  const { items, worn, skills: chosen, sockets, passives, xp } = stash;
  const skills = readSkills(chosen[hero], hero);
  const gear: Gear = {
    skills,
    gems: skills.map((id) => readSockets(sockets[hero]?.[id], id)),
    forms: skills.map((id) => chosenForm(stash, hero, id)),
  };
  gear.passives = readPassives(passives[hero], hero, pointsAt(xp[hero]));
  gear.law = readLaw(stash.laws[hero]);
  const cos = stash.equippedCosmetic[hero];
  if (cos && stash.cosmetics.includes(cos)) gear.cosmetic = cos;
  for (const slot of GEAR_SLOTS) {
    const id = worn[hero]?.[slot];
    if (id !== undefined && items[id] && canWear(getItem(id), slot, hero)) gear[slot] = id;
    const key = forgeKeyFor(hero, slot, gear[slot]);
    if (!key) continue;
    const unlocked = new Set(stash.unlockedForge[key] ?? []);
    const selected = stash.forged[key];
    if (!selected) continue;
    const verified: Forged = {};
    for (const stage of FORGE_STAGES) {
      const modId = selected[stage];
      if (modId && unlocked.has(modId)) verified[stage] = modId;
    }
    const clean = readForged(verified, slot, key);
    if (clean) (gear.forged ??= {})[slot] = clean;
  }
  return gear;
}

/** `?unlock` in the address opens every skill and passive, for testing. Nothing is saved by it. */
const UNLOCK_ALL = typeof location !== 'undefined' && new URLSearchParams(location.search).has('unlock');

/** One passive point for each mastery level. */
function pointsAt(xp: number | undefined): number {
  return UNLOCK_ALL ? MASTERY.maxLevel : masteryLevel(xp ?? 0).level;
}

function isUnlocked(id: string, hero: WeaponId, unlocked: string[]): boolean {
  return UNLOCK_ALL || unlocked.includes(id) || startingSkills(hero).includes(id);
}

const lockedSkills = (stash: Stash, hero: WeaponId, shared: boolean) =>
  skillsFor(hero).filter((skill) => (skill.hero === undefined) === shared && !isUnlocked(skill.id, hero, stash.unlocked));

function isFormOpen(stash: Stash, skillId: string, form: SkillForm): boolean {
  return UNLOCK_ALL || stash.opened.includes(`${skillId}/${form.id}`) || (stash.uses[skillId] ?? 0) >= form.missions;
}

function chosenForm(stash: Stash, hero: WeaponId, skillId: string): string {
  const id = readForm(stash.forms[hero]?.[skillId], skillId);
  const form = getSkill(skillId)?.forms?.find((other) => other.id === id);
  if (!form) return '';
  return isFormOpen(stash, skillId, form) ? id : readForm(undefined, skillId);
}

export interface FormView {
  /** The chosen one, or '' for none. */
  chosen: string;
  /** Missions played with the skill. */
  played: number;
  isOpen: (form: SkillForm) => boolean;
}

export function formsFor(hero: WeaponId, skillId: string): FormView {
  const stash = read();
  return { chosen: chosenForm(stash, hero, skillId), played: stash.uses[skillId] ?? 0, isOpen: (form) => isFormOpen(stash, skillId, form) };
}

/** Switching is free, and so is having none ('' as the id). */
export function chooseForm(hero: WeaponId, skillId: string, id: string): boolean {
  const stash = read();
  const form = getSkill(skillId)?.forms?.find((other) => other.id === id);
  if (id !== '' && (!form || !isFormOpen(stash, skillId, form))) return false;
  (stash.forms[hero] ??= {})[skillId] = id;
  write(stash);
  return true;
}

/** Switching is free, and so is having none. */
export function chooseLaw(hero: WeaponId, id: LawId | undefined): void {
  const stash = read();
  if (id) stash.laws[hero] = id;
  else delete stash.laws[hero];
  write(stash);
}

/** Counts a mission for the skills that were on keys. Returns the forms it opened, in words. */
export function practiseSkills(skillIds: string[], share: number): string[] {
  const stash = read();
  const news: string[] = [];
  for (const skillId of skillIds) {
    const skill = getSkill(skillId);
    if (!skill) continue;
    const before = stash.uses[skillId] ?? 0;
    stash.uses[skillId] = Math.round((before + share) * 1000) / 1000;
    for (const form of skill.forms ?? []) {
      const key = `${skillId}/${form.id}`;
      if (form.missions === 0 || stash.opened.includes(key) || stash.uses[skillId] < form.missions) continue;
      stash.opened.push(key);
      news.push(`${skill.name} form: ${form.name}`);
    }
  }
  write(stash);
  return news;
}

export interface MasteryView {
  xp: number;
  level: number;
  into: number;
  next: number;
  points: number;
  taken: string[];
  /** Skills that may be unlocked right now, if any picks wait. */
  choices: string[];
  isUnlocked: (id: string) => boolean;
}

export function masteryFor(hero: WeaponId): MasteryView {
  const stash = read();
  const xp = stash.xp[hero] ?? 0;
  const choices = [
    ...((stash.picks.shared ?? 0) > 0 ? lockedSkills(stash, hero, true) : []),
    ...((stash.picks[hero] ?? 0) > 0 ? lockedSkills(stash, hero, false) : []),
  ].map((skill) => skill.id);
  return {
    xp,
    ...masteryLevel(xp),
    points: pointsAt(xp),
    taken: readPassives(stash.passives[hero], hero, pointsAt(xp)),
    choices,
    isUnlocked: (id) => isUnlocked(id, hero, stash.unlocked),
  };
}

/** Spends a pick on a skill. */
export function unlockSkill(hero: WeaponId, id: string): boolean {
  const stash = read();
  const skill = getSkill(id);
  if (!skill || isUnlocked(id, hero, stash.unlocked) || (skill.hero !== undefined && skill.hero !== hero)) return false;
  const pool = skill.hero === undefined ? 'shared' : hero;
  if (!stash.picks[pool]) return false;
  stash.picks[pool] -= 1;
  stash.unlocked.push(id);
  write(stash);
  return true;
}

/** Takes the next node of a branch, or with a node already taken, gives back it and all below it. Resets are free. */
export function togglePassive(hero: WeaponId, id: string): boolean {
  const stash = read();
  const points = pointsAt(stash.xp[hero]);
  const taken = readPassives(stash.passives[hero], hero, points);
  const [branch, place] = id.split('.');
  const next = taken.includes(id)
    ? taken.filter((other) => !(other.startsWith(`${branch}.`) && Number(other.split('.')[1]) >= Number(place)))
    : readPassives([...taken, id], hero, points);
  if (next.length === taken.length) return false;
  stash.passives[hero] = next;
  write(stash);
  return true;
}

export interface MasteryGain {
  xp: number;
  from: number;
  to: number;
  /** What the new levels gave, in words. */
  rewards: string[];
}

/** Adds a mission's mastery XP and hands out what any new levels give. */
export function earnMastery(hero: WeaponId, amount: number): MasteryGain {
  const stash = read();
  const before = masteryLevel(stash.xp[hero] ?? 0).level;
  stash.xp[hero] = (stash.xp[hero] ?? 0) + amount;
  const after = masteryLevel(stash.xp[hero]!).level;
  const rewards: string[] = [];
  let gems = 0;
  let weapons = 0;
  for (let level = before + 1; level <= after; level++) {
    const reward = MASTERY.rewards[level - 2];
    const shared = reward === 'shared';
    const pool = shared ? 'shared' : hero;
    if (shared || reward === 'class') {
      if (lockedSkills(stash, hero, shared).length > (stash.picks[pool] ?? 0)) {
        stash.picks[pool] = (stash.picks[pool] ?? 0) + 1;
        rewards.push(shared ? 'Choose a shared skill at the Ember Altar' : 'Choose a class skill at the Ember Altar');
      } else gems++;
    } else if (reward === 'weapon') weapons++;
    else gems++;
  }
  write(stash);
  for (; weapons > 0; weapons--) {
    const res = giveWeapon(hero);
    if (res.find) rewards.push(res.find.item.name);
    else gems++;
  }
  for (; gems > 0; gems--) {
    const { gem, dust } = findGem();
    rewards.push(dust > 0 ? `+${dust} Ember Dust` : `${gem.name} gem`);
  }
  return { xp: amount, from: before, to: after, rewards };
}

/** Grants an unowned special weapon for `hero`, or converts to materials once all are owned. */
function giveWeapon(hero: WeaponId): DropResult {
  const stash = read();
  const fresh = ITEMS.filter((item) => item.slot === 'weapon' && item.hero === hero && !stash.items[item.id]);
  if (fresh.length === 0) {
    addMaterials(stash.materials, DROPS.duplicateMaterials);
    write(stash);
    return { converted: { ...DROPS.duplicateMaterials } };
  }
  const item = fresh[Math.floor(Math.random() * fresh.length)];
  const rank = grantToStash(stash, item, hero);
  write(stash);
  return { find: { item, rank } };
}

/** Puts an item on, or with no id takes off what is there. */
export function wear(hero: WeaponId, slot: GearSlot, id: string | undefined): void {
  const stash = read();
  if (id !== undefined && (!stash.items[id] || !canWear(getItem(id), slot, hero))) return;
  stash.worn[hero] = { ...stash.worn[hero], [slot]: id };
  write(stash);
}

/** Puts a skill in a slot. If it was in another one, the two swap. */
export function equipSkill(hero: WeaponId, slot: number, id: string): void {
  const stash = read();
  if (!isUnlocked(id, hero, stash.unlocked)) return;
  const skills = readSkills(stash.skills[hero], hero);
  const from = skills.indexOf(id);
  if (from >= 0) skills[from] = skills[slot];
  skills[slot] = id;
  stash.skills[hero] = readSkills(skills, hero);
  write(stash);
}

/** How many of each gem a player has, and how many this hero has in use. */
export function gemCounts(hero: WeaponId): Record<string, { owned: number; used: number }> {
  const { gems, sockets } = read();
  const inUse = Object.entries(sockets[hero] ?? {}).flatMap(([skillId, ids]) => readSockets(ids, skillId));
  return Object.fromEntries(GEMS.map(({ id }) => [id, { owned: gems[id] ?? 0, used: inUse.filter((other) => other === id).length }]));
}

/**
 * Puts a gem in a skill's socket, or with no id empties it. With no spare copy
 * it comes out of another skill, one that isn't on a key if there is one.
 */
export function socketGem(hero: WeaponId, skillId: string, socket: number, id: string | undefined): boolean {
  const stash = read();
  const filled = (stash.sockets[hero] ??= {});
  const inside: string[] = readSockets(filled[skillId], skillId);
  if (id === undefined) {
    inside.splice(socket, 1);
  } else {
    const owned = stash.gems[id] ?? 0;
    if (owned < 1 || !gemFits(getGem(id), getSkill(skillId)) || inside.includes(id)) return false;
    const onKeys = readSkills(stash.skills[hero], hero);
    const holders = Object.keys(filled)
      .filter((other) => readSockets(filled[other], other).includes(id as GemId))
      .sort((a, b) => Number(onKeys.includes(a)) - Number(onKeys.includes(b)));
    if (holders.length >= owned) filled[holders[0]] = filled[holders[0]].filter((other) => other !== id);
    const old = ELEMENT_GEMS.includes(id as GemId) ? inside.findIndex((other) => ELEMENT_GEMS.includes(other as GemId)) : -1;
    inside[old >= 0 ? old : Math.min(socket, inside.length, SOCKETS - 1)] = id;
  }
  filled[skillId] = inside;
  write(stash);
  return true;
}

/** The gem a finished mission gave. */
export interface GemFind {
  gem: GemDef;
  isNew: boolean;
  /** Ember Dust instead, when the player already owns all usable copies. */
  dust: number;
}

/** Gives a random gem, most often one the player doesn't have. A boss's may be a rare one. */
export function findGem(fromBoss = false): GemFind {
  const stash = read();
  const rare = fromBoss && Math.random() < DROPS.rareGemShare;
  const pool = GEMS.filter((g) => Boolean(g.rare) === rare);
  const weight = ({ id }: GemDef) => (stash.gems[id] ? 1 : 3);
  let roll = Math.random() * pool.reduce((sum, gem) => sum + weight(gem), 0);
  const gem = pool.find((g) => (roll -= weight(g)) < 0) ?? pool[0];
  const owned = stash.gems[gem.id] ?? 0;
  const dust = owned >= MAX_COPIES ? SPARE_GEM_DUST : 0;
  if (dust > 0) addMaterials(stash.materials, { dust });
  else stash.gems[gem.id] = owned + 1;
  write(stash);
  return { gem, isNew: owned === 0, dust };
}

/**
 * Grants an unowned Foundation item for `hero` (from champions/tombs).
 * Once all Foundation items are owned, converts into Forge Materials.
 * When `deferGrant` is true (Descent unbanked satchel), returns the rolled item without writing to `stash.items` yet.
 */
export function findItem(hero: WeaponId, already: Find[], rng = Math.random, deferGrant = false): DropResult {
  const stash = read();
  const pool = ITEMS.filter(
    (item) =>
      item.source === 'foundation' &&
      canWear(item, item.slot, hero) &&
      !stash.items[item.id] &&
      !already.some((find) => find.item.id === item.id)
  );
  if (pool.length === 0) {
    addMaterials(stash.materials, DROPS.duplicateMaterials);
    write(stash);
    return { converted: { ...DROPS.duplicateMaterials } };
  }
  const item = pool[Math.floor(rng() * pool.length)];
  if (deferGrant) {
    return { find: { item, rank: 1 } };
  }
  const rank = grantToStash(stash, item, hero);
  write(stash);
  return { find: { item, rank } };
}

/**
 * Targeted boss drop with persistent personal 4-kill pity (25% -> 50% -> 75% -> 100%).
 * Shared across eligible modes, independent per boss, never reset on mission failure.
 * Converts to materials on miss or once the boss's catalog for `hero` is complete.
 * When `deferGrant` is true (Descent unbanked satchel), returns the rolled item without writing to `stash.items` yet.
 */
export function resolveBossDrop(
  hero: WeaponId,
  boss: BossVariant,
  already: Find[],
  rng = Math.random,
  deferGrant = false
): BossDropResult {
  const stash = read();
  const pool = ITEMS.filter(
    (item) =>
      item.source === boss &&
      canWear(item, item.slot, hero) &&
      !stash.items[item.id] &&
      !already.some((find) => find.item.id === item.id)
  );
  if (pool.length === 0) {
    addMaterials(stash.materials, DROPS.duplicateMaterials);
    write(stash);
    return { boss, pityAfter: stash.bossPity[boss] ?? 0, converted: { ...DROPS.duplicateMaterials } };
  }
  const pity = stash.bossPity[boss] ?? 0;
  const chance = DROPS.bossPity[Math.min(pity, DROPS.bossPity.length - 1)];
  if (rng() < chance) {
    const item = pool[Math.floor(rng() * pool.length)];
    if (deferGrant) {
      return { boss, pityAfter: 0, find: { item, rank: 1, boss } };
    }
    const rank = grantToStash(stash, item, hero);
    delete stash.bossPity[boss];
    write(stash);
    return { boss, pityAfter: 0, find: { item, rank, boss } };
  }
  const nextPity = pity + 1;
  stash.bossPity[boss] = nextPity;
  addMaterials(stash.materials, DROPS.duplicateMaterials);
  write(stash);
  return { boss, pityAfter: nextPity, converted: { ...DROPS.duplicateMaterials } };
}

/**
 * Commits surviving/extracted Descent satchel drops into persistent stash ownership
 * and clears boss pity for any committed boss drops. Never removes previously owned items.
 */
export function commitDescentFinds(hero: WeaponId, keptFinds: readonly Find[]): void {
  if (keptFinds.length === 0) return;
  const stash = read();
  let changed = false;
  for (const f of keptFinds) {
    if (f.lost) continue;
    if (!stash.items[f.item.id]) {
      grantToStash(stash, f.item, hero);
      changed = true;
    }
    if (f.boss && stash.bossPity[f.boss]) {
      delete stash.bossPity[f.boss];
      changed = true;
    }
  }
  if (changed) write(stash);
}

export function merchantPrice(id: string): number {
  const item = getItem(id);
  const { weapon, other } = PRICES.merchant;
  if (!item) return other;
  return item.slot === 'weapon' ? weapon : other;
}

function pickStockFor(stash: Stash, hero: WeaponId, exclude: Set<string>): ItemDef | undefined {
  const pool = ITEMS.filter(
    (item) =>
      item.source === 'foundation' &&
      canWear(item, item.slot, hero) &&
      !stash.items[item.id] &&
      !exclude.has(item.id)
  );
  if (pool.length === 0) return undefined;
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Returns up to 3 unowned Foundation items for `hero`, persisting stock. */
export function getHubMerchantStock(hero: WeaponId): ItemDef[] {
  const stash = read();
  const valid: ItemDef[] = [];
  const seen = new Set<string>();
  for (const id of stash.stock) {
    const item = getItem(id);
    if (!item || item.source !== 'foundation' || seen.has(id) || !canWear(item, item.slot, hero) || stash.items[id]) continue;
    valid.push(item);
    seen.add(id);
    if (valid.length >= 3) break;
  }
  let changed = valid.length !== stash.stock.length;
  while (valid.length < 3) {
    const picked = pickStockFor(stash, hero, seen);
    if (!picked) break;
    valid.push(picked);
    seen.add(picked.id);
    changed = true;
  }
  if (changed) {
    stash.stock = valid.map((it) => it.id);
    write(stash);
  }
  return valid;
}

/** Clears the Hub Merchant's stock (e.g. after returning from a mission). */
export function refreshMerchantStock(): void {
  const stash = read();
  if (stash.stock.length === 0) return;
  stash.stock = [];
  write(stash);
}

/** Pays gold to reroll the Hub Merchant's stock for `hero`. */
export function rerollMerchantStock(hero: WeaponId): boolean {
  const stash = read();
  if (stash.gold < MERCHANT_REFRESH_COST) return false;
  stash.gold -= MERCHANT_REFRESH_COST;
  const next: ItemDef[] = [];
  const seen = new Set<string>();
  while (next.length < 3) {
    const picked = pickStockFor(stash, hero, seen);
    if (!picked) break;
    next.push(picked);
    seen.add(picked.id);
  }
  stash.stock = next.map((it) => it.id);
  write(stash);
  return true;
}

/** Buys an unowned Foundation item from the Hub Merchant stock with gold. */
export function buyHubMerchantItem(id: string, hero: WeaponId): Find | null {
  const stash = read();
  if (!stash.stock.includes(id)) return null;
  const item = getItem(id);
  if (!item || item.source !== 'foundation' || !canWear(item, item.slot, hero) || stash.items[id]) return null;
  const price = merchantPrice(id);
  if (stash.gold < price) return null;
  stash.gold -= price;
  stash.stock = stash.stock.filter((s) => s !== id);
  const rank = grantToStash(stash, item, hero);
  write(stash);
  return { item, rank };
}

/** Buys a bundle of Ember Dust for gold. */
export function buyDustBundle(): boolean {
  const stash = read();
  if (stash.gold < DUST_BUNDLE.gold) return false;
  stash.gold -= DUST_BUNDLE.gold;
  addMaterials(stash.materials, { dust: DUST_BUNDLE.dust });
  write(stash);
  return true;
}

function sanitizeSavedLoadout(raw: unknown, hero: WeaponId, slotIdx: number): SavedLoadout | null {
  if (!isRecord(raw)) return null;
  const name =
    typeof raw.name === 'string' && raw.name.trim().length > 0
      ? raw.name.trim().slice(0, 24)
      : `Loadout ${slotIdx + 1}`;
  const worn: Partial<Record<GearSlot, string>> = {};
  if (isRecord(raw.worn)) {
    for (const s of GEAR_SLOTS) {
      const id = raw.worn[s];
      if (typeof id === 'string' && canWear(getItem(id), s, hero)) worn[s] = id;
    }
  }
  const forged: Record<string, Forged> = {};
  if (isRecord(raw.forged)) {
    for (const [key, cfg] of Object.entries(raw.forged)) {
      const itemSlot = itemSlotForKey(key);
      if (!itemSlot) continue;
      const clean = readForged(cfg, itemSlot, key);
      if (clean) forged[key] = clean;
    }
  }
  const skills = Array.isArray(raw.skills) ? raw.skills.filter((s): s is string => typeof s === 'string') : [];
  const sockets: Record<string, string[]> = {};
  if (isRecord(raw.sockets)) {
    for (const [skillId, inside] of Object.entries(raw.sockets)) {
      if (Array.isArray(inside)) {
        sockets[skillId] = inside.filter((g): g is string => typeof g === 'string');
      }
    }
  }
  const forms: Record<string, string> = {};
  if (isRecord(raw.forms)) {
    for (const [skillId, formId] of Object.entries(raw.forms)) {
      if (typeof formId === 'string') forms[skillId] = formId;
    }
  }
  const passives = Array.isArray(raw.passives) ? raw.passives.filter((id): id is string => typeof id === 'string') : [];
  const law = readLaw(raw.law);
  return { name, worn, forged, skills, sockets, forms, passives, law };
}

/** Returns all 3 saved loadout slots for `hero` and the currently active slot index (-1 if none). */
export function loadoutsFor(hero: WeaponId): { slots: (SavedLoadout | null)[]; active: number } {
  const stash = read();
  const raw = stash.loadouts[hero] ?? [];
  const slots = Array.from({ length: LOADOUT_SLOTS }, (_, idx) => (raw[idx] ? structuredCloneSafe(raw[idx]!) : null));
  const activeIdx = stash.activeLoadout[hero];
  const active = typeof activeIdx === 'number' && slots[activeIdx] ? activeIdx : -1;
  return { slots, active };
}

function structuredCloneSafe(l: SavedLoadout): SavedLoadout {
  return {
    name: l.name,
    worn: { ...l.worn },
    forged: Object.fromEntries(Object.entries(l.forged).map(([k, v]) => [k, { ...v }])),
    skills: [...l.skills],
    sockets: Object.fromEntries(Object.entries(l.sockets).map(([k, v]) => [k, [...v]])),
    forms: { ...l.forms },
    passives: [...l.passives],
    law: l.law,
  };
}

/** Saves the hero's current equipment, active Forge choices, skills, gems, forms, passives, and Law into `slot` (0-2). */
export function saveLoadout(hero: WeaponId, slot: number, name?: string): SavedLoadout | null {
  if (!Number.isInteger(slot) || slot < 0 || slot >= LOADOUT_SLOTS) return null;
  const stash = read();
  const existing = stash.loadouts[hero]?.[slot];
  const cleanName =
    name !== undefined && name.trim().length > 0
      ? name.trim().slice(0, 24)
      : existing?.name ?? `Loadout ${slot + 1}`;

  const worn: Partial<Record<GearSlot, string>> = {};
  const forged: Record<string, Forged> = {};
  for (const gearSlot of GEAR_SLOTS) {
    const itemId = stash.worn[hero]?.[gearSlot];
    if (itemId !== undefined && stash.items[itemId] && canWear(getItem(itemId), gearSlot, hero)) {
      worn[gearSlot] = itemId;
    }
    const key = forgeKeyFor(hero, gearSlot, worn[gearSlot]);
    if (!key) continue;
    const active = stash.forged[key];
    if (!active) continue;
    const unlocked = new Set(stash.unlockedForge[key] ?? []);
    const verified: Forged = {};
    for (const stage of FORGE_STAGES) {
      const modId = active[stage];
      if (modId && unlocked.has(modId)) verified[stage] = modId;
    }
    const clean = readForged(verified, gearSlot, key);
    if (clean) forged[key] = clean;
  }

  const skills = readSkills(stash.skills[hero], hero);
  const sockets: Record<string, string[]> = {};
  const forms: Record<string, string> = {};
  for (const skillId of skills) {
    const inside = readSockets(stash.sockets[hero]?.[skillId], skillId);
    if (inside.length > 0) sockets[skillId] = inside;
    const f = chosenForm(stash, hero, skillId);
    if (f) forms[skillId] = f;
  }

  const points = pointsAt(stash.xp[hero]);
  const passives = readPassives(stash.passives[hero], hero, points);
  const law = readLaw(stash.laws[hero]);

  const snapshot: SavedLoadout = { name: cleanName, worn, forged, skills, sockets, forms, passives, law };
  const slots = Array.from({ length: LOADOUT_SLOTS }, (_, idx) => stash.loadouts[hero]?.[idx] ?? null);
  slots[slot] = snapshot;
  stash.loadouts[hero] = slots;
  stash.activeLoadout[hero] = slot;
  write(stash);
  return structuredCloneSafe(snapshot);
}

/**
 * Applies saved loadout `slot` (0-2) to `hero`, validating every item, Forge mod,
 * skill, gem copy, form, passive point, and Law against current stash ownership.
 */
export function applyLoadout(hero: WeaponId, slot: number): boolean {
  if (!Number.isInteger(slot) || slot < 0 || slot >= LOADOUT_SLOTS) return false;
  const stash = read();
  const target = stash.loadouts[hero]?.[slot];
  if (!target) return false;

  const restoredWorn: Partial<Record<GearSlot, string>> = {};
  for (const gearSlot of GEAR_SLOTS) {
    const itemId = target.worn[gearSlot];
    if (itemId !== undefined && stash.items[itemId] && canWear(getItem(itemId), gearSlot, hero)) {
      restoredWorn[gearSlot] = itemId;
    }
    const key = forgeKeyFor(hero, gearSlot, restoredWorn[gearSlot]);
    if (!key) continue;
    const unlocked = new Set(stash.unlockedForge[key] ?? []);
    const asked = target.forged[key];
    if (asked) {
      const verified: Forged = {};
      for (const stage of FORGE_STAGES) {
        const modId = asked[stage];
        if (modId && unlocked.has(modId)) verified[stage] = modId;
      }
      const clean = readForged(verified, gearSlot, key);
      if (clean) stash.forged[key] = clean;
      else delete stash.forged[key];
    } else {
      delete stash.forged[key];
    }
  }
  stash.worn[hero] = restoredWorn;

  const validSkillsAsk = target.skills.filter((id) => isUnlocked(id, hero, stash.unlocked));
  const restoredSkills = readSkills(validSkillsAsk, hero);
  stash.skills[hero] = restoredSkills;

  // Validate gems against ownership and copy limits across the hero's restored skills.
  const budget: Record<string, number> = { ...stash.gems };
  const restoredSockets: Record<string, string[]> = {};
  const restoredForms: Record<string, string> = {};
  for (const skillId of restoredSkills) {
    const skillDef = getSkill(skillId);
    const wantedGems = readSockets(target.sockets[skillId], skillId);
    const chosen: string[] = [];
    for (const gemId of wantedGems) {
      if ((budget[gemId] ?? 0) <= 0 || !gemFits(getGem(gemId), skillDef) || chosen.includes(gemId)) continue;
      budget[gemId] -= 1;
      chosen.push(gemId);
      if (chosen.length >= SOCKETS) break;
    }
    if (chosen.length > 0) restoredSockets[skillId] = chosen;

    const formId = target.forms[skillId] ?? '';
    const form = skillDef?.forms?.find((f) => f.id === formId);
    if (formId && form && isFormOpen(stash, skillId, form)) {
      restoredForms[skillId] = formId;
    } else {
      restoredForms[skillId] = '';
    }
  }
  stash.sockets[hero] = restoredSockets;
  stash.forms[hero] = restoredForms;

  const points = pointsAt(stash.xp[hero]);
  stash.passives[hero] = readPassives(target.passives, hero, points);

  const validLaw = readLaw(target.law);
  if (validLaw) stash.laws[hero] = validLaw;
  else delete stash.laws[hero];

  stash.activeLoadout[hero] = slot;
  write(stash);
  return true;
}

export function renameLoadout(hero: WeaponId, slot: number, name: string): boolean {
  if (!Number.isInteger(slot) || slot < 0 || slot >= LOADOUT_SLOTS) return false;
  const clean = name.trim().slice(0, 24);
  if (!clean) return false;
  const stash = read();
  const target = stash.loadouts[hero]?.[slot];
  if (!target) return false;
  target.name = clean;
  write(stash);
  return true;
}

export function clearLoadout(hero: WeaponId, slot: number): boolean {
  if (!Number.isInteger(slot) || slot < 0 || slot >= LOADOUT_SLOTS) return false;
  const stash = read();
  const slots = stash.loadouts[hero];
  if (!slots || !slots[slot]) return false;
  slots[slot] = null;
  if (stash.activeLoadout[hero] === slot) delete stash.activeLoadout[hero];
  write(stash);
  return true;
}

/** Exposes a read-only stash snapshot for Post-Death Smart Forge Callout evaluation. */
export function getDiagnosticStash(): {
  ownedItems: Set<string>;
  unlockedMods: Record<string, string[]>;
  forged: Record<string, Forged>;
  materials: Materials;
  gold: number;
} {
  const stash = read();
  const ownedItems = new Set(Object.keys(stash.items).filter((id) => (stash.items[id] ?? 0) > 0));
  return {
    ownedItems,
    unlockedMods: Object.fromEntries(Object.entries(stash.unlockedForge).map(([k, v]) => [k, [...v]])),
    forged: Object.fromEntries(Object.entries(stash.forged).map(([k, v]) => [k, { ...v }])),
    materials: { ...stash.materials },
    gold: stash.gold,
  };
}

/** Read-only Crypt Mastery Trials, Mode Wins, and Prestige Cosmetic snapshot. */
export function getCryptMasteryState(): {
  trials: string[];
  modeWins: Partial<Record<MissionKind, number>>;
  cosmetics: string[];
  equippedCosmetic: Partial<Record<WeaponId, CosmeticId>>;
} {
  const stash = read();
  return {
    trials: [...stash.trials],
    modeWins: { ...stash.modeWins },
    cosmetics: [...stash.cosmetics],
    equippedCosmetic: { ...stash.equippedCosmetic },
  };
}

/** Equips or clears an unlocked prestige aura VFX cosmetic for `hero` (free switching at Hub/Gear). */
export function equipCosmetic(hero: WeaponId, id: CosmeticId | undefined): boolean {
  const stash = read();
  if (id === undefined) {
    delete stash.equippedCosmetic[hero];
    write(stash);
    return true;
  }
  const clean = readCosmetic(id);
  if (!clean || !stash.cosmetics.includes(clean)) return false;
  stash.equippedCosmetic[hero] = clean;
  write(stash);
  return true;
}

/** Increments persistent victory count for `kind` and returns the updated counts. */
export function recordModeWin(kind: MissionKind): Partial<Record<MissionKind, number>> {
  const stash = read();
  stash.modeWins[kind] = (stash.modeWins[kind] ?? 0) + 1;
  write(stash);
  return { ...stash.modeWins };
}

export interface LsState {
  goals: string[];
  lsBoosts: Record<string, number>;
  /** Boss Hunt/Descent: open by the Warden goal, or kept open by wins before goals existed. */
  modesOpen: boolean;
}

export function getLsState(): LsState {
  const stash = read();
  const modesOpen =
    UNLOCK_ALL || stash.goals.includes('kill_warden') || (stash.modeWins.hunt ?? 0) > 0 || (stash.modeWins.descent ?? 0) > 0;
  return { goals: [...stash.goals], lsBoosts: { ...stash.lsBoosts }, modesOpen };
}

/** Marks goals done, forever. Returns only the newly completed ones; writes only then. */
export function recordGoalsCompleted(ids: readonly string[]): string[] {
  const valid = validateGoalIds(ids);
  if (!valid.length) return [];
  const stash = read();
  const fresh = valid.filter((id) => !stash.goals.includes(id));
  if (!fresh.length) return [];
  stash.goals.push(...fresh);
  write(stash);
  return fresh;
}

/** Marks every goal these run stats satisfy. Call at run end and when a goal completes. */
export function recordGoalStats(stats: GoalStats): string[] {
  return recordGoalsCompleted(completedGoalIds(stats));
}

/** Pays Ember Dust for the next rank of a Last Stand boost. */
export function buyLsBoost(id: LsBoostId): boolean {
  const def = LS_BOOSTS[id];
  if (!def) return false;
  const stash = read();
  const rank = stash.lsBoosts[id] ?? 0;
  const cost = def.costs[rank];
  if (cost === undefined || (stash.materials.dust ?? 0) < cost) return false;
  stash.materials.dust = (stash.materials.dust ?? 0) - cost;
  stash.lsBoosts[id] = rank + 1;
  write(stash);
  return true;
}

/**
 * Idempotently completes qualified Mastery Trials, unlocking their VFX cosmetics
 * and granting one-time Triumph Material Caches.
 */
export function completeTrials(trials: readonly TrialDef[]): {
  completed: TrialDef[];
  materials: Materials;
  cosmetics: CosmeticId[];
} {
  if (trials.length === 0) return { completed: [], materials: {}, cosmetics: [] };
  const stash = read();
  const completed: TrialDef[] = [];
  const materials: Materials = {};
  const cosmetics: CosmeticId[] = [];
  for (const t of trials) {
    if (stash.trials.includes(t.id)) continue;
    stash.trials.push(t.id);
    completed.push(t);
    if (t.cosmetic && !stash.cosmetics.includes(t.cosmetic)) {
      stash.cosmetics.push(t.cosmetic);
      cosmetics.push(t.cosmetic);
    }
    if (t.materials) {
      addMaterials(stash.materials, t.materials);
      addMaterials(materials, t.materials);
    }
  }
  if (completed.length > 0) write(stash);
  return { completed, materials, cosmetics };
}
