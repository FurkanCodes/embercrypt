import { DESCENT, MATERIAL_REWARDS } from './balance';
import type { ItemDef } from './gear';
import { MATERIALS, Materials, materialsFor } from './materials';
import type { Find } from './stash';
import type { BiomeId, BossVariant } from './types';

export interface DescentFloorInfo {
  floor: number;
  name: string;
  biome: BiomeId;
  boss: BossVariant;
  bossName: string;
  depthMult: number;
  vaultBonus: boolean;
  threatHpMult: number;
  threatDmgMult: number;
}

const ENDLESS_ROTATION: Array<{ biome: BiomeId; boss: BossVariant; bossName: string }> = [
  { biome: 'crypt', boss: 'warden', bossName: 'Abyssal Warden' },
  { biome: 'catacombs', boss: 'shade', bossName: 'Abyssal Shade' },
  { biome: 'sanctum', boss: 'seraph', bossName: 'Abyssal Seraph' },
];

/** Returns structured metadata, biome/boss pairing, Depth Multiplier, and threat scaling for any Descent floor (1..5+). */
export function getDescentFloor(floor: number): DescentFloorInfo {
  const safeFloor = Math.max(1, Math.floor(floor));
  if (safeFloor <= DESCENT.totalFloors) {
    return DESCENT.floors[safeFloor - 1];
  }
  const extra = safeFloor - DESCENT.totalFloors;
  const pick = ENDLESS_ROTATION[(safeFloor - 1) % ENDLESS_ROTATION.length];
  return {
    floor: safeFloor,
    name: `Abyssal Depth ${safeFloor}`,
    biome: pick.biome,
    boss: pick.boss,
    bossName: pick.bossName,
    depthMult: Math.round((DESCENT.floors[DESCENT.totalFloors - 1].depthMult + extra * DESCENT.endlessMultStep) * 100) / 100,
    vaultBonus: safeFloor % 2 === 1,
    threatHpMult: Math.round((1.9 + extra * 0.35) * 100) / 100,
    threatDmgMult: Math.round((1.55 + extra * 0.22) * 100) / 100,
  };
}

/** Rarity priority used to protect the best unbanked drop inside the single Safe Pocket. */
export function itemRarityScore(item: ItemDef): number {
  const isBoss = item.source !== 'foundation';
  const isWeapon = item.slot === 'weapon';
  if (isBoss && isWeapon) return 4;
  if (isBoss) return 3;
  if (isWeapon) return 2;
  return 1;
}

/** Index of the single highest-priority non-lost item safeguarded in the Safe Pocket (-1 if none). */
export function pickSafePocketIndex(finds: readonly Find[]): number {
  let bestIdx = -1;
  let bestScore = -1;
  for (let i = 0; i < finds.length; i++) {
    const f = finds[i];
    if (f.lost) continue;
    const score = itemRarityScore(f.item);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export interface DescentHaul {
  floorsCleared: number;
  depthMult: number;
  nextDepthMult: number;
  secured: Materials;
  atRisk: Materials;
  combined: Materials;
  safePocketIndex: number;
  atRiskItemCount: number;
}

function addMat(dst: Materials, src: Materials | undefined): void {
  if (!src) return;
  for (const { id } of MATERIALS) {
    const v = src[id] ?? 0;
    if (v > 0) dst[id] = (dst[id] ?? 0) + v;
  }
}

/** Splits current Descent rewards cleanly into Secured (kept even on wipe) vs At-Risk (lost on wipe, Depth-multiplied on Extract). */
export function computeDescentHaul(params: {
  floorsCleared: number;
  seconds: number;
  ascension: number;
  pickedMaterials?: Materials;
  finds?: readonly Find[];
  modifierMult?: number;
}): DescentHaul {
  const floorsCleared = Math.max(0, Math.floor(params.floorsCleared));
  const curInfo = getDescentFloor(Math.max(1, floorsCleared));
  const nextInfo = getDescentFloor(Math.max(1, floorsCleared) + 1);
  const depthMult = floorsCleared > 0 ? curInfo.depthMult : 1.0;
  const tierScale = params.ascension > 0 ? MATERIAL_REWARDS.hardTier : 1;
  const modifierMult = params.modifierMult ?? 1;

  const secured = materialsFor({
    kind: 'descent',
    seconds: params.seconds,
    steps: floorsCleared,
    won: false,
    ascension: params.ascension,
    modifierMult,
  });
  addMat(secured, params.pickedMaterials);

  const rawRisk: Materials = {};
  for (let f = 1; f <= floorsCleared; f++) {
    addMat(rawRisk, DESCENT.atRiskPerFloor);
    if (getDescentFloor(f).vaultBonus) {
      addMat(rawRisk, DESCENT.vaultAtRiskBonus);
    }
  }

  const atRisk: Materials = {};
  for (const { id } of MATERIALS) {
    const base = rawRisk[id] ?? 0;
    if (base > 0) {
      const scaled = Math.floor(base * depthMult * tierScale * modifierMult);
      if (scaled > 0) atRisk[id] = scaled;
    }
  }

  if (floorsCleared >= DESCENT.totalFloors) {
    for (const { id } of MATERIALS) {
      const wonAmt = MATERIAL_REWARDS.descent.won[id] ?? 0;
      if (wonAmt > 0) {
        atRisk[id] = (atRisk[id] ?? 0) + Math.floor(wonAmt * tierScale * modifierMult);
      }
    }
  }

  const combined: Materials = {};
  addMat(combined, secured);
  addMat(combined, atRisk);

  const finds = params.finds ?? [];
  const safePocketIndex = pickSafePocketIndex(finds);
  const activeFinds = finds.filter((f) => !f.lost).length;
  const atRiskItemCount = Math.max(0, activeFinds - (safePocketIndex >= 0 ? 1 : 0));

  return {
    floorsCleared,
    depthMult,
    nextDepthMult: nextInfo.depthMult,
    secured,
    atRisk,
    combined,
    safePocketIndex,
    atRiskItemCount,
  };
}
