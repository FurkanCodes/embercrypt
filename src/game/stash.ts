import { DROPS, FORGE, MASTERY, PRICES } from './balance';
import { Forged, forgeCost, getBonus, readForged } from './forge';
import { masteryLevel } from './mastery';
import { Materials, MATERIALS } from './materials';
import { LawId, readLaw } from './laws';
import { readPassives } from './passives';
import { canWear, Gear, GEAR_SLOTS, GearSlot, getItem, ItemDef, ITEMS, MAX_RANK } from './gear';
import { gemFits, getSkill, readForm, readSkills, readSockets, skillsFor, startingSkills } from './skills';
import { ELEMENT_GEMS, GemDef, GemId, GEMS, getGem, MAX_COPIES, SOCKETS } from './skills/gems';
import type { SkillForm } from './skills/types';
import type { WeaponId } from './types';

/**
 * Everything a player owns, kept on their own computer. When the shape changes,
 * raise VERSION and teach `read` the old one, so nobody loses their items.
 */
interface Stash {
  version: number;
  /** Item id to rank, from 1 to MAX_RANK. */
  items: Record<string, number>;
  worn: Partial<Record<WeaponId, Partial<Record<GearSlot, string>>>>;
  /** Skill ids by slot, for each hero. */
  skills: Partial<Record<WeaponId, string[]>>;
  /** Gem id to how many, up to MAX_COPIES. */
  gems: Record<string, number>;
  /** For each hero, the gems in each skill. Each hero can use every copy. */
  sockets: Partial<Record<WeaponId, Record<string, string[]>>>;
  gold: number;
  shards: number;
  /** What the forge will craft with. */
  materials: Materials;
  /** Item id to the bonus forged onto it. Kept even if the item is lost, for when it is found again. */
  forged: Record<string, Forged>;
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
}

/** One item found in a mission. */
export interface Find {
  item: ItemDef;
  /** Its rank now: 1 means it is new. */
  rank: number;
  /** Left behind in a failed mission. */
  lost?: boolean;
}

const STORAGE_KEY = 'embercrypt_stash';
const VERSION = 10;
/** So there is something to try at the Ember Altar. */
const STARTER_GEMS = { split: 1, scorch: 1, frost: 1, storm: 1, vacuum: 1 };
export const SPARE_GEM_SHARDS = PRICES.spareGemShards;
export const UPGRADE_COSTS = PRICES.upgrade;
export const FORGE_MYSTERY_COST = PRICES.forgeMystery;
export const SHARD_BUNDLE = PRICES.shardBundle;
export const MERCHANT_REFRESH_COST = PRICES.merchantRefresh;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const nonNegInt = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

/** Used when the browser won't store anything, so items last at least until the page closes. */
let unsaved: Stash | null = null;

/** Read afresh each time, because another tab may have changed it. */
function read(): Stash {
  const empty: Stash = { version: VERSION, items: {}, worn: {}, skills: {}, gems: { ...STARTER_GEMS }, sockets: {}, gold: 0, shards: 0, materials: {}, forged: {}, stock: [], xp: {}, unlocked: [], picks: { shared: 0 }, passives: {}, laws: {}, uses: {}, opened: [], forms: {} };
  if (unsaved) return unsaved;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return empty;
    const saved: unknown = JSON.parse(raw);
    if (!isRecord(saved) || !isRecord(saved.items)) throw new Error('Not a stash');
    const items: Stash['items'] = {};
    // Items this version doesn't know are kept: a newer one might.
    for (const [id, rank] of Object.entries(saved.items)) {
      if (typeof rank === 'number' && rank >= 1) items[id] = Math.min(MAX_RANK, Math.floor(rank));
    }
    const worn: Stash['worn'] = {};
    const skills: Stash['skills'] = {};
    const sockets: Stash['sockets'] = {};
    const gems: Stash['gems'] = isRecord(saved.gems) ? {} : { ...STARTER_GEMS };
    for (const [id, count] of Object.entries(isRecord(saved.gems) ? saved.gems : {})) {
      if (nonNegInt(count) > 0) gems[id] = Math.min(MAX_COPIES, nonNegInt(count));
    }
    // Saves from before builds were made of keywords get the gems that apply them.
    if (nonNegInt(saved.version) < 8) for (const id of Object.keys(STARTER_GEMS)) gems[id] ||= 1;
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
      if (isRecord(set)) worn[hero] = set;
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
    const materials: Materials = {};
    for (const { id } of MATERIALS) {
      const count = nonNegInt(isRecord(saved.materials) ? saved.materials[id] : 0);
      if (count > 0) materials[id] = count;
    }
    const forged: Stash['forged'] = {};
    for (const [id, value] of Object.entries(isRecord(saved.forged) ? saved.forged : {})) {
      const slot = getItem(id)?.slot;
      const bonus = slot && readForged(value, slot);
      if (bonus) forged[id] = bonus;
    }
    const stock = Array.isArray(saved.stock) ? saved.stock.filter((s): s is string => typeof s === 'string') : [];
    return {
      version: typeof saved.version === 'number' ? saved.version : VERSION,
      items,
      worn,
      skills,
      gems,
      sockets,
      gold: nonNegInt(saved.gold),
      shards: nonNegInt(saved.shards),
      materials,
      forged,
      stock,
      xp,
      // Saves from before mastery keep every skill they had in a slot.
      unlocked: unlocked ?? [...new Set(Object.values(skills).flat())],
      picks,
      passives,
      laws,
      uses,
      opened,
      forms,
    };
  } catch {
    // Keep what can't be read, so it isn't overwritten and gone for good.
    try {
      if (raw !== null) localStorage.setItem(`${STORAGE_KEY}_unreadable`, raw);
    } catch {
      // Nothing more to be done.
    }
    return empty;
  }
}

function write(stash: Stash): void {
  // An old cached page must not damage what a newer version saved.
  if (stash.version > VERSION) {
    unsaved = stash;
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...stash, version: VERSION }));
  } catch {
    unsaved = stash;
  }
}

export function getWallet(): { gold: number; shards: number } {
  const { gold, shards } = read();
  return { gold, shards };
}

export function bankLoot(gold: number, shards: number): void {
  const addGold = Math.max(0, Math.floor(gold));
  const addShards = Math.max(0, Math.floor(shards));
  if (addGold === 0 && addShards === 0) return;
  const stash = read();
  stash.gold += addGold;
  stash.shards += addShards;
  write(stash);
}

export function getMaterials(): Materials {
  return read().materials;
}

export function bankMaterials(gain: Materials): void {
  const stash = read();
  for (const { id } of MATERIALS) {
    if (gain[id]) stash.materials[id] = (stash.materials[id] ?? 0) + gain[id];
  }
  write(stash);
}

export function forgedOn(itemId: string): Forged | undefined {
  return read().forged[itemId];
}

/** Takes materials, unless there are not enough. */
function pay(stash: Stash, cost: Materials): boolean {
  if (MATERIALS.some(({ id }) => (stash.materials[id] ?? 0) < (cost[id] ?? 0))) return false;
  for (const { id } of MATERIALS) {
    if (cost[id]) stash.materials[id] = stash.materials[id]! - cost[id];
  }
  return true;
}

/** Makes a chosen item the player doesn't own. Further ranks come from finding or buying it. */
export function craftItem(itemId: string, hero: WeaponId): Find | null {
  const stash = read();
  const item = getItem(itemId);
  if (!item || stash.items[itemId] || !canWear(item, item.slot, hero) || !pay(stash, FORGE.craft[item.slot])) return null;
  const rank = grantToStash(stash, item, hero);
  write(stash);
  return { item, rank };
}

/** Puts a bonus on an owned item, or makes the one it has greater. False if it can't be done or paid for. */
export function addBonus(itemId: string, bonusId: string): boolean {
  const stash = read();
  const slot = getItem(itemId)?.slot;
  if (!slot || !stash.items[itemId] || getBonus(bonusId)?.slot !== slot) return false;
  const has = stash.forged[itemId];
  const level = has?.id === bonusId ? has.level + 1 : 1;
  if (level > 2) return false;
  if (!pay(stash, forgeCost(slot, level))) return false;
  stash.forged[itemId] = { id: bonusId, level };
  write(stash);
  return true;
}

export function upgradeCost(currentRank: number): { gold: number; shards: number } {
  return UPGRADE_COSTS[currentRank] ?? UPGRADE_COSTS[4];
}

export function itemRank(id: string): number {
  return read().items[id] ?? 0;
}

function grantToStash(stash: Stash, item: ItemDef, hero: WeaponId): number {
  const rank = (stash.items[item.id] ?? 0) + 1;
  stash.items[item.id] = rank;
  // Nothing there yet, so it goes straight on. Weapons change how you play, so those are the player's choice.
  const worn = stash.worn[hero]?.[item.slot];
  if (item.slot !== 'weapon' && (worn === undefined || !stash.items[worn])) {
    stash.worn[hero] = { ...stash.worn[hero], [item.slot]: item.id };
  }
  return rank;
}

export function gearFor(hero: WeaponId): Gear {
  const stash = read();
  const { items, worn, skills: chosen, sockets, passives, xp } = stash;
  const skills = readSkills(chosen[hero], hero);
  const gear: Gear = { power: 0, skills, gems: skills.map((id) => readSockets(sockets[hero]?.[id], id)), forms: skills.map((id) => chosenForm(stash, hero, id)) };
  gear.passives = readPassives(passives[hero], hero, pointsAt(xp[hero]));
  gear.law = readLaw(stash.laws[hero]);
  for (const slot of GEAR_SLOTS) {
    const id = worn[hero]?.[slot];
    if (id === undefined || !items[id] || !canWear(getItem(id), slot, hero)) continue;
    gear[slot] = id;
    gear.power += items[id] - 1;
    if (stash.forged[id]) (gear.forged ??= {})[slot] = stash.forged[id];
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
  // One that isn't open here was chosen with `?unlock`.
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
    // Rounded, so ten halves make five and not 4.999...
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
    // A pick with nothing left to spend it on becomes a gem.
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
    const found = giveWeapon(hero);
    if (found) rewards.push(`${found.item.name}${found.rank > 1 ? ` rank ${found.rank}` : ''}`);
    else gems++;
  }
  for (; gems > 0; gems--) {
    const { gem, shards } = findGem();
    rewards.push(shards > 0 ? `${shards} Ember Shards` : `${gem.name} gem`);
  }
  return { xp: amount, from: before, to: after, rewards };
}

/** A special weapon the hero doesn't have yet, or else a rank on one they do. */
function giveWeapon(hero: WeaponId): Find | null {
  const stash = read();
  const own = ITEMS.filter((item) => item.slot === 'weapon' && item.hero === hero && (stash.items[item.id] ?? 0) < MAX_RANK);
  const fresh = own.filter((item) => !stash.items[item.id]);
  const pool = fresh.length > 0 ? fresh : own;
  const item = pool[Math.floor(Math.random() * pool.length)];
  if (!item) return null;
  const rank = grantToStash(stash, item, hero);
  write(stash);
  return { item, rank };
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
  // Only what a skill really takes: an old save may hold a gem that no longer counts.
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
    // One element to a skill: a new one takes the old one's place.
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
  /** Ember Shards instead, when the player had all the copies they can use. */
  shards: number;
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
  const shards = owned >= MAX_COPIES ? SPARE_GEM_SHARDS : 0;
  if (shards > 0) stash.shards += shards;
  else stash.gems[gem.id] = owned + 1;
  write(stash);
  return { gem, isNew: owned === 0, shards };
}

/**
 * Gives a random item this hero can use: usually a new one, otherwise a rank for an old one.
 * Leaves out what this mission already gave, while there is anything else. Null once all are at their best.
 */
export function findItem(hero: WeaponId, already: Find[]): Find | null {
  const stash = read();
  const rankOf = (item: ItemDef) => stash.items[item.id] ?? 0;
  const useful = ITEMS.filter((item) => canWear(item, item.slot, hero) && rankOf(item) < MAX_RANK);
  const others = useful.filter((item) => !already.some((find) => find.item === item));
  const pool = others.length > 0 ? others : useful;
  const weight = (item: ItemDef) => (rankOf(item) === 0 ? 3 : 1);
  let roll = Math.random() * pool.reduce((sum, item) => sum + weight(item), 0);
  const item = pool.find((it) => (roll -= weight(it)) < 0) ?? pool[0];
  if (!item) return null;
  const rank = grantToStash(stash, item, hero);
  write(stash);
  return { item, rank };
}

/** Upgrades an owned item by 1 rank if affordable. */
export function forgeUpgrade(id: string): { ok: boolean; rank: number } {
  const stash = read();
  const rank = stash.items[id] ?? 0;
  if (rank < 1 || rank >= MAX_RANK || !getItem(id)) return { ok: false, rank };
  const cost = upgradeCost(rank);
  if (stash.gold < cost.gold || stash.shards < cost.shards) return { ok: false, rank };
  stash.gold -= cost.gold;
  stash.shards -= cost.shards;
  stash.items[id] = rank + 1;
  write(stash);
  return { ok: true, rank: rank + 1 };
}

/** Forges a random unowned item (or rank-up) for `hero` using gold and shards. */
export function forgeMystery(hero: WeaponId): Find | null {
  const stash = read();
  if (stash.gold < FORGE_MYSTERY_COST.gold || stash.shards < FORGE_MYSTERY_COST.shards) return null;
  const rankOf = (item: ItemDef) => stash.items[item.id] ?? 0;
  const unowned = ITEMS.filter((item) => canWear(item, item.slot, hero) && rankOf(item) === 0);
  const upgradable = ITEMS.filter((item) => canWear(item, item.slot, hero) && rankOf(item) < MAX_RANK);
  const pool = unowned.length > 0 ? unowned : upgradable;
  const item = pool[Math.floor(Math.random() * pool.length)];
  if (!item) return null;
  stash.gold -= FORGE_MYSTERY_COST.gold;
  stash.shards -= FORGE_MYSTERY_COST.shards;
  const rank = grantToStash(stash, item, hero);
  write(stash);
  return { item, rank };
}

export function merchantPrice(id: string): number {
  const item = getItem(id);
  const { spareCopy, weapon, other } = PRICES.merchant;
  if (!item) return other;
  if (itemRank(id) > 0) return spareCopy;
  return item.slot === 'weapon' ? weapon : other;
}

function pickStockFor(stash: Stash, hero: WeaponId, exclude: Set<string>): ItemDef | undefined {
  const rankOf = (item: ItemDef) => stash.items[item.id] ?? 0;
  const usable = ITEMS.filter((item) => canWear(item, item.slot, hero) && rankOf(item) < MAX_RANK && !exclude.has(item.id));
  const unowned = usable.filter((item) => rankOf(item) === 0);
  const pool = unowned.length > 0 ? unowned : usable;
  if (pool.length === 0) return undefined;
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Returns up to 3 usable items for `hero`, filling missing or maxed slots and persisting stock. */
export function getHubMerchantStock(hero: WeaponId): ItemDef[] {
  const stash = read();
  const valid: ItemDef[] = [];
  const seen = new Set<string>();
  for (const id of stash.stock) {
    const item = getItem(id);
    if (!item || seen.has(id) || !canWear(item, item.slot, hero) || (stash.items[id] ?? 0) >= MAX_RANK) continue;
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

/** Buys an item from the Hub Merchant stock with gold. */
export function buyHubMerchantItem(id: string, hero: WeaponId): Find | null {
  const stash = read();
  if (!stash.stock.includes(id)) return null;
  const item = getItem(id);
  if (!item || !canWear(item, item.slot, hero) || (stash.items[id] ?? 0) >= MAX_RANK) return null;
  const price = merchantPrice(id);
  if (stash.gold < price) return null;
  stash.gold -= price;
  stash.stock = stash.stock.filter((s) => s !== id);
  const rank = grantToStash(stash, item, hero);
  write(stash);
  return { item, rank };
}

/** Buys a bundle of Ember Shards for gold. */
export function buyShardBundle(): boolean {
  const stash = read();
  if (stash.gold < SHARD_BUNDLE.gold) return false;
  stash.gold -= SHARD_BUNDLE.gold;
  stash.shards += SHARD_BUNDLE.shards;
  write(stash);
  return true;
}

/** A failed mission costs half of what was found in it, rounded down. Marks those as lost. */
export function loseHalf(finds: Find[]): void {
  const lost = [...finds].sort(() => Math.random() - 0.5).slice(0, Math.floor(finds.length / 2));
  if (lost.length === 0) return;
  const stash = read();
  for (const find of lost) {
    find.lost = true;
    const { id } = find.item;
    const rank = (stash.items[id] ?? 0) - 1;
    if (rank > 0) stash.items[id] = rank;
    else delete stash.items[id];
  }
  write(stash);
}
