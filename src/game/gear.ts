import { MASTERY } from './balance';
import { Forged, readForged } from './forge';
import { LawId, readLaw } from './laws';
import { readPassives } from './passives';
import { readForm, readSkills, readSockets } from './skills';
import type { HeroDef, Player, ProjectileStyle, WeaponId } from './types';
import { WEAPONS } from './weapons';

export type GearSlot = 'weapon' | 'armour' | 'charm';

/** What a special weapon's shots do differently. */
export interface ShotTraits {
  style: ProjectileStyle;
  radius: number;
  /** Extra width, against enemies only. */
  reach?: number;
  /** Leaps of lightning from each enemy it hits. */
  chain?: number;
  homing?: boolean;
  /** Flies on to this many more enemies, one after another. */
  ricochets?: number;
  /** Blows up this far wherever it ends. */
  endBlast?: number;
  /** Effect for that blast, drawn for a reach of 56. */
  blastVfx?: string;
  /** That blast can join a friend's skill in a combo. */
  lands?: boolean;
  /** Lands where the hero aims, if that is in range. */
  lobbed?: boolean;
  /** Burns everything this near, several times a second. */
  aura?: number;
  /** Tears up the ground as it goes. */
  quakes?: boolean;
  /** Comes back to the hero, hitting everything again. */
  returns?: boolean;
  /** Swings this far to each side of its course as it flies. */
  weave?: { width: number; rate: number };
  /** Drags in everything this near as it goes, hurting it a little. */
  drag?: { radius: number; damage: number };
}

type WeaponStats = Partial<
  Pick<HeroDef, 'fireRate' | 'damage' | 'projectileSpeed' | 'projectiles' | 'spread' | 'range' | 'pierce' | 'knockback' | 'heatPerShot'>
>;

export interface ItemDef {
  id: string;
  slot: GearSlot;
  name: string;
  desc: string;
  /** Weapons belong to one hero. */
  hero?: WeaponId;
  /** Replaces these numbers of the hero's own weapon. */
  stats?: WeaponStats;
  shot?: ShotTraits;
  /** Each attack also cuts all around the hero, this far. */
  spin?: number;
  apply?: (p: Player) => void;
}

/** What a hero wears, by item id. Plain JSON, because guests send theirs to the host. */
export interface Gear {
  weapon?: string;
  armour?: string;
  charm?: string;
  /** A skill id for each slot. */
  skills: string[];
  /** The gems in each of them. */
  gems: string[][];
  /** The form of each, or '' for none. */
  forms: string[];
  /** The forge bonus on each worn item. */
  forged?: Partial<Record<GearSlot, Forged>>;
  /** Ranks above the first, over everything worn. */
  power: number;
  /** Passive node ids from `passives.ts`. */
  passives?: string[];
  /** The Law from `laws.ts` this hero keeps. */
  law?: LawId;
}

export const GEAR_SLOTS: GearSlot[] = ['weapon', 'armour', 'charm'];
export const MAX_RANK = 5;
/** Damage for each rank above the first. Small on purpose: gear is for new ways to play. */
export const RANK_DAMAGE = 0.015;

/** Ids are saved on players' computers, so never rename one. */
export const ITEMS: ItemDef[] = [
  {
    id: 'smoulder_orb',
    slot: 'weapon',
    hero: 'wand',
    name: 'Smouldering Orb',
    desc: 'A slow, heavy orb that drifts through crowds and burns everyone near it.',
    stats: { fireRate: 1.1, damage: 11, projectileSpeed: 75, range: 2.2, spread: 0.4, pierce: 99, knockback: 20, heatPerShot: 22 },
    shot: { style: 'orb', radius: 7, aura: 30 },
  },
  {
    id: 'stormcaller',
    slot: 'weapon',
    hero: 'wand',
    name: 'Stormcaller',
    desc: 'Bolts no longer burst. Lightning leaps from each hit to three more enemies.',
    stats: { fireRate: 3.2, damage: 13, projectileSpeed: 300 },
    shot: { style: 'storm', radius: 3, chain: 3 },
  },
  {
    id: 'moth_lantern',
    slot: 'weapon',
    hero: 'wand',
    name: 'Moth Lantern',
    desc: 'Frees three glowing moths at a time. They find enemies on their own.',
    stats: { fireRate: 2.5, damage: 10, projectileSpeed: 170, projectiles: 3, spread: 0.55, range: 2, pierce: 1, knockback: 50, heatPerShot: 11 },
    shot: { style: 'moth', radius: 3, homing: true },
  },
  {
    id: 'rattlebones',
    slot: 'weapon',
    hero: 'scattergun',
    name: 'Rattlebones',
    desc: 'Fires three bone slugs that bounce from enemy to enemy.',
    stats: { fireRate: 1.8, damage: 10, projectiles: 3, spread: 0.2, range: 0.8, pierce: 0, projectileSpeed: 260 },
    shot: { style: 'slug', radius: 3, ricochets: 4 },
  },
  {
    id: 'keg_mortar',
    slot: 'weapon',
    hero: 'scattergun',
    name: 'Keg Mortar',
    desc: 'Fires one shell that blows up where you aim, or on the first enemy it meets.',
    stats: { fireRate: 1.1, damage: 32, projectiles: 1, spread: 0.25, range: 1, pierce: 0, projectileSpeed: 235, heatPerShot: 26 },
    shot: { style: 'shell', radius: 5, endBlast: 36, lobbed: true },
  },
  {
    id: 'dragon_breath',
    slot: 'weapon',
    hero: 'scattergun',
    name: "Dragon's Breath",
    desc: 'A steady stream of short-range fire that burns right through a crowd.',
    stats: { fireRate: 9, damage: 5, projectiles: 2, spread: 0.2, range: 0.36, pierce: 4, projectileSpeed: 230, knockback: 25, heatPerShot: 3.4 },
    shot: { style: 'flame', radius: 5 },
  },
  {
    id: 'sunspear',
    slot: 'weapon',
    hero: 'lance',
    name: 'Sunspear',
    desc: 'Throws the lance. It flies back to you and hits everyone again on the way.',
    stats: { fireRate: 1.3, damage: 22, projectileSpeed: 330, range: 0.5, pierce: 99, heatPerShot: 22 },
    shot: { style: 'spear', radius: 4, reach: 5, returns: true },
  },
  {
    id: 'halo_glaive',
    slot: 'weapon',
    hero: 'lance',
    name: 'Halo Glaive',
    desc: 'Every swing cuts in a full circle. Short reach, but nothing gets behind you.',
    stats: { fireRate: 1.6, damage: 24, range: 0.16, heatPerShot: 20 },
    shot: { style: 'lance', radius: 3.5, reach: 4 },
    spin: 52,
  },
  {
    id: 'earthsplitter',
    slot: 'weapon',
    hero: 'lance',
    name: 'Earthsplitter',
    desc: 'Each thrust tears a wide crack through the crowd, with a blast at the far end.',
    stats: { fireRate: 1.1, damage: 21, projectileSpeed: 250, range: 0.65, pierce: 99, spread: 0.35, heatPerShot: 28 },
    shot: { style: 'quake', radius: 4, reach: 13, quakes: true, endBlast: 42 },
  },
  {
    id: 'cinder_mail',
    slot: 'armour',
    name: 'Cinder Mail',
    desc: 'Being hit sets off a blast of fire around you.',
  },
  {
    id: 'warden_plate',
    slot: 'armour',
    name: "Warden's Plate",
    desc: 'Blocks one hit completely, every 25 seconds.',
  },
  {
    id: 'wayfarer_cloak',
    slot: 'armour',
    name: "Wayfarer's Cloak",
    desc: 'One more dash.',
    apply: (p) => {
      p.maxDashCharges += 1;
      p.dashCharges = p.maxDashCharges;
    },
  },
  {
    id: 'gravekeeper_coat',
    slot: 'armour',
    name: "Gravekeeper's Coat",
    desc: '+20 Max HP, and you revive friends twice as fast.',
    apply: (p) => {
      p.maxHp += 20;
      p.hp = p.maxHp;
    },
  },
  {
    id: 'grave_bell',
    slot: 'charm',
    name: 'Grave Bell',
    desc: 'Tolls on every 40th kill, and a wave of fire bursts from you.',
  },
  {
    id: 'coal_heart',
    slot: 'charm',
    name: 'Coal Heart',
    desc: 'Burnout sets off a huge blast around you.',
  },
  {
    id: 'cracked_hourglass',
    slot: 'charm',
    name: 'Cracked Hourglass',
    desc: 'All your skills are ready 20% sooner.',
  },
  {
    id: 'lodestone',
    slot: 'charm',
    name: 'Lodestone',
    desc: 'Gems, gold and hearts fly to you from much further away.',
    apply: (p) => {
      p.stats.magnetRadius += 110;
    },
  },
];

const BY_ID = new Map(ITEMS.map((item) => [item.id, item]));

export function getItem(id: string | undefined): ItemDef | undefined {
  return id === undefined ? undefined : BY_ID.get(id);
}

export function canWear(item: ItemDef | undefined, slot: GearSlot, hero: WeaponId): boolean {
  return item !== undefined && item.slot === slot && (item.hero === undefined || item.hero === hero);
}

/** Another player's browser sent this, so nothing in it is taken on trust. */
export function readGear(value: unknown, hero: WeaponId): Gear {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const skills = readSkills(raw.skills, hero);
  const sockets: unknown[] = Array.isArray(raw.gems) ? raw.gems : [];
  const forms: unknown[] = Array.isArray(raw.forms) ? raw.forms : [];
  const gear: Gear = { power: 0, skills, gems: skills.map((id, slot) => readSockets(sockets[slot], id)), forms: skills.map((id, slot) => readForm(forms[slot], id)) };
  let most = 0;
  for (const slot of GEAR_SLOTS) {
    const id = raw[slot];
    if (typeof id === 'string' && canWear(getItem(id), slot, hero)) {
      gear[slot] = id;
      most += MAX_RANK - 1;
      const bonus = readForged((raw.forged as Record<string, unknown> | undefined)?.[slot], slot);
      if (bonus) (gear.forged ??= {})[slot] = bonus;
    }
  }
  gear.power = Math.min(most, Math.max(0, Math.floor(Number(raw.power)) || 0));
  gear.passives = readPassives(raw.passives, hero, MASTERY.maxLevel);
  gear.law = readLaw(raw.law);
  return gear;
}

export function wears(p: Player, id: string): boolean {
  return p.gear.armour === id || p.gear.charm === id;
}

export function weaponName(hero: WeaponId, gear: Gear): string {
  return getItem(gear.weapon)?.name ?? WEAPONS[hero].name;
}
