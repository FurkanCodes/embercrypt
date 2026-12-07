import { BiomeId } from './types';

export const PALETTE = {
  BG_VOID: '#0d0b14',
  OUTLINE: '#090710',
  STONE_DARK: '#171422',
  STONE_MID: '#221e33',
  STONE_LIGHT: '#352f4d',
  WALL_TOP: '#2b2540',
  WALL_FACE: '#1c182b',
  WALL_TRIM: '#494066',
  WALL_HILITE: '#625685',
  EMBER: '#ff7b29',
  EMBER_DARK: '#b83d14',
  EMBER_BRIGHT: '#ffd166',
  CRIMSON: '#e83b5b',
  CRIMSON_DARK: '#7d1935',
  CYAN: '#4deeea',
  CYAN_DARK: '#1c6d7a',
  SLIME: '#52e07c',
  SLIME_DARK: '#1f7a4c',
  BONE: '#f4eed8',
  BONE_SHADE: '#b8ae97',
  IRON: '#7e88a6',
  IRON_DARK: '#41475e',
  WOOD: '#8a5534',
  WOOD_DARK: '#522f1c',
  GOLD: '#f7c948',
  GOLD_DARK: '#a87018',
  CLOAK: '#2b2847',
  CLOAK_SHADE: '#1a172e',
  VIOLET: '#8b5cf6',
  VIOLET_DARK: '#3b1e6e',
  WHITE: '#ffffff',
  SHADOW: 'rgba(8, 6, 14, 0.55)',
} as const;

export interface BiomePalette {
  id: BiomeId;
  name: string;
  slabA: string;
  slabB: string;
  slabHighlight: string;
  slabCrack: string;
  mortar: string;
  runeAccent: string;
  wallTop: string;
  wallFace: string;
  wallTrim: string;
  wallHilite: string;
  pillarAccent: string;
  carpetA: string;
  carpetB: string;
  accentGlow: string;
  ambientColor: string;
  duskTint: string;
}

export const BIOMES: Record<BiomeId, BiomePalette> = {
  crypt: {
    id: 'crypt',
    name: 'Ashen Crypt',
    slabA: '#3a3549',
    slabB: '#403a50',
    slabHighlight: '#524b65',
    slabCrack: '#252130',
    mortar: '#262232',
    runeAccent: '#5d5078',
    wallTop: '#2b2540',
    wallFace: '#1c182b',
    wallTrim: '#494066',
    wallHilite: '#695c8c',
    pillarAccent: '#b83d14',
    carpetA: '#4a1727',
    carpetB: '#6e2135',
    accentGlow: '#ff7b29',
    ambientColor: '#ff9b4a',
    duskTint: '6, 5, 16',
  },
  catacombs: {
    id: 'catacombs',
    name: 'Gloom Catacombs',
    slabA: '#2c4146',
    slabB: '#32494d',
    slabHighlight: '#456264',
    slabCrack: '#192a2e',
    mortar: '#1b2d31',
    runeAccent: '#2f6f70',
    wallTop: '#1d323d',
    wallFace: '#122029',
    wallTrim: '#325261',
    wallHilite: '#4e798c',
    pillarAccent: '#1c6d7a',
    carpetA: '#14383b',
    carpetB: '#1d5250',
    accentGlow: '#4deeea',
    ambientColor: '#6ef2ec',
    duskTint: '4, 11, 18',
  },
  sanctum: {
    id: 'sanctum',
    name: 'Magma Sanctum',
    slabA: '#3f2f2c',
    slabB: '#493733',
    slabHighlight: '#634c45',
    slabCrack: '#241816',
    mortar: '#221716',
    runeAccent: '#694338',
    wallTop: '#352624',
    wallFace: '#241918',
    wallTrim: '#694f49',
    wallHilite: '#876b62',
    pillarAccent: '#ff7b29',
    carpetA: '#3d3538',
    carpetB: '#52464a',
    accentGlow: '#ff7b29',
    ambientColor: '#ffd166',
    duskTint: '14, 6, 4',
  },
};

/** Added to an effect's name, this plays it in Overdrive's blue fire. */
export const BLUE_FIRE = '+';
