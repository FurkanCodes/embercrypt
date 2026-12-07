import type { BiomeId } from '../types';
import { CATACOMBS_ART } from './catacombsArt';
import { CRYPT_ART } from './cryptArt';
import { SANCTUM_ART } from './sanctumArt';
import { SCENERY_MODELS } from './sceneryModels';
import {
  buildLightAtlas,
  buildMasonryAtlas,
  buildRippleAtlas,
  buildSceneryAtlas,
  LightAtlas,
  MasonryAtlas,
  MasonryDrawings,
  RippleAtlas,
  SceneryAtlas,
  SceneryDrawings,
  SolidDrawings,
} from './pixelArt';

export interface FloorTileArt {
  color: HTMLCanvasElement;
  normal: HTMLCanvasElement;
}

/** Paints over a tile by which neighbours are the same kind. */
export type JoinedTile = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  joins: (dr: number, dc: number) => boolean
) => void;

/** Everything that has to be drawn to give a floor its own look. */
export interface ThemeDrawings {
  scenery: SceneryDrawings;
  solids?: SolidDrawings;
  masonry: MasonryDrawings;
  /** Special floor tiles by floor kind, given the plain slab to draw on. */
  floorTiles: (slab: HTMLCanvasElement) => Record<number, FloorTileArt>;
  joinedTiles: Record<number, JoinedTile>;
  /** Colour of the light falling from above. */
  skylight: string;
  /** Breathes slowly like mushrooms, instead of flickering like candles. */
  slowGlow?: boolean;
}

export interface ThemeArt {
  scenery: SceneryAtlas;
  masonry: MasonryAtlas;
  light: LightAtlas;
  ripples: RippleAtlas;
  skylight: string;
  slowGlow: boolean;
}

/** Floors without drawings here keep the older plain walls. */
const DRAWINGS: Partial<Record<BiomeId, ThemeDrawings>> = {
  crypt: CRYPT_ART,
  catacombs: CATACOMBS_ART,
  sanctum: SANCTUM_ART,
};

const built = new Map<BiomeId, ThemeArt>();
const builtFloors = new Map<BiomeId, Record<number, FloorTileArt>>();

export function getThemeArt(biome: BiomeId): ThemeArt | null {
  const drawings = DRAWINGS[biome];
  if (!drawings) return null;
  let art = built.get(biome);
  if (!art) {
    art = {
      scenery: buildSceneryAtlas(drawings.scenery, drawings.solids, SCENERY_MODELS),
      masonry: buildMasonryAtlas(drawings.masonry),
      light: buildLightAtlas(),
      ripples: buildRippleAtlas(),
      skylight: drawings.skylight,
      slowGlow: drawings.slowGlow ?? false,
    };
    built.set(biome, art);
  }
  return art;
}

export function getThemeFloor(biome: BiomeId, slab: HTMLCanvasElement): Record<number, FloorTileArt> | null {
  const drawings = DRAWINGS[biome];
  if (!drawings) return null;
  let tiles = builtFloors.get(biome);
  if (!tiles) builtFloors.set(biome, (tiles = drawings.floorTiles(slab)));
  return tiles;
}

export function getJoinedTile(biome: BiomeId, floorKind: number): JoinedTile | undefined {
  return DRAWINGS[biome]?.joinedTiles[floorKind];
}
