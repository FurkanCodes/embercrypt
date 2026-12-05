import { buildEnemyVfxEffects } from './vfxEnemyEffects.mjs';
import { buildHeroVfxEffects } from './vfxHeroEffects.mjs';

export function buildAllVfxEffects() {
  return [...buildHeroVfxEffects(), ...buildEnemyVfxEffects()];
}
