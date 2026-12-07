/**
 * Writes src/game/data/areaPieces.json from the drawings beside this file.
 * Usage: node scripts/area-pieces/build.mjs [a theme or a piece's name, to print its map]
 */
import { catacombs } from './catacombs.mjs';
import { crypt } from './crypt.mjs';
import { Piece, save } from './kit.mjs';
import { sanctum } from './sanctum.mjs';

const themes = { crypt, catacombs, sanctum };
save(Object.entries(themes).flatMap(([theme, draw]) => draw((...args) => new Piece(theme, ...args))));
