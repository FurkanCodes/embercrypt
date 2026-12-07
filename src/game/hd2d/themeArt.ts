import type { BiomeId } from '../types';
import { CRYPT_ART } from './cryptArt';
import {
  buildLightAtlas,
  buildMasonryAtlas,
  buildSceneryAtlas,
  LightAtlas,
  MasonryAtlas,
  MasonryDrawings,
  SceneryAtlas,
  SceneryDrawings,
} from './pixelArt';

export interface FloorTileArt {
  color: HTMLCanvasElement;
  normal: HTMLCanvasElement;
}

/** Everything that has to be drawn to give a floor its own look. */
export interface ThemeDrawings {
  scenery: SceneryDrawings;
  masonry: MasonryDrawings;
  /** Special floor tiles by floor kind, given the plain slab to draw on. */
  floorTiles: (slab: HTMLCanvasElement) => Record<number, FloorTileArt>;
  /** Colour of the light falling from above. */
  skylight: string;
}

export interface ThemeArt {
  scenery: SceneryAtlas;
  masonry: MasonryAtlas;
  light: LightAtlas;
  skylight: string;
}

/** Floors without drawings here keep the older plain walls. */
const DRAWINGS: Partial<Record<BiomeId, ThemeDrawings>> = { crypt: CRYPT_ART };

const built = new Map<BiomeId, ThemeArt>();
const builtFloors = new Map<BiomeId, Record<number, FloorTileArt>>();

export function getThemeArt(biome: BiomeId): ThemeArt | null {
  const drawings = DRAWINGS[biome];
  if (!drawings) return null;
  let art = built.get(biome);
  if (!art) {
    art = {
      scenery: buildSceneryAtlas(drawings.scenery),
      masonry: buildMasonryAtlas(drawings.masonry),
      light: buildLightAtlas(),
      skylight: drawings.skylight,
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
