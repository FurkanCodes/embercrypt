/**
 * Phase 7 regression suite: Crypt Mastery Gate Modifiers, Cross-Mode Reward Scaling,
 * Horizontal Mastery Trials (idempotent), Unlockable VFX Cosmetics, and v11 Migration Compatibility.
 * Usage: node scripts/test-phase7.mjs
 */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const load = (p) => server.ssrLoadModule(p);
  await load('/src/game/skills/index.ts');
  const { CRYPT_MASTERY } = await load('/src/game/balance.ts');
  const { readModifiers, gateRewardMult, evaluateTrials, TRIALS } = await load('/src/game/cryptMastery.ts');
  const { materialsFor } = await load('/src/game/materials.ts');
  const { computeDescentHaul } = await load('/src/game/descent.ts');
  const { generateArea } = await load('/src/game/areas.ts');
  const { generateRoom, createEnemy } = await load('/src/game/rooms.ts');
  const { readGear } = await load('/src/game/gear.ts');
  const { migrateStash, getCryptMasteryState, completeTrials, equipCosmetic, gearFor, getDiagnosticStash } = await load('/src/game/stash.ts');
  const { createInitialPlayer, applyGateModifiersToPlayer } = await load('/src/game/engine/helpers.ts');
  const { GameEngine } = await load('/src/game/engine/GameEngine.ts');
  const { damageEnemy, onEnemyKilled } = await load('/src/game/engine/combat.ts');
  const { updateBossEntity } = await load('/src/game/engine/bosses.ts');

  const silent = new Proxy({}, { get: () => () => undefined });

  // 1. Gate Modifiers validation & Symmetric Cross-Mode Reward Scaling
  {
    const mods = readModifiers(['volatile_dead', 'glass_covenant', 'volatile_dead', 'bogus_mod']);
    assert.deepEqual(mods, ['volatile_dead', 'glass_covenant']);
    const mult = gateRewardMult(mods);
    assert.equal(mult, 1.45, 'Volatile Dead (+20%) + Glass Covenant (+25%) must stack to 1.45x');

    const baseHunt = materialsFor({ kind: 'hunt', seconds: 600, steps: 3, won: true, ascension: 0, modifierMult: 1 });
    const modHunt = materialsFor({ kind: 'hunt', seconds: 600, steps: 3, won: true, ascension: 0, modifierMult: mult });
    assert.ok((modHunt.dust ?? 0) > (baseHunt.dust ?? 0) && (modHunt.heart ?? 0) >= (baseHunt.heart ?? 0));

    const baseSurv = materialsFor({ kind: 'survive', seconds: 720, steps: 4, won: true, ascension: 0, modifierMult: 1 });
    const modSurv = materialsFor({ kind: 'survive', seconds: 720, steps: 4, won: true, ascension: 0, modifierMult: mult });
    assert.ok((modSurv.dust ?? 0) > (baseSurv.dust ?? 0) && (modSurv.soul ?? 0) > (baseSurv.soul ?? 0));

    const baseDesc = computeDescentHaul({ floorsCleared: 3, seconds: 540, ascension: 0, modifierMult: 1 });
    const modDesc = computeDescentHaul({ floorsCleared: 3, seconds: 540, ascension: 0, modifierMult: mult });
    assert.ok((modDesc.combined.sigil ?? 0) > (baseDesc.combined.sigil ?? 0), 'Descent combined Sigils must scale with Gate Modifiers');
  }

  // 2. Combat Modifier Hooks (Glass Covenant, Overheated Crypt, Ironclad Elites, Relentless Horde, Frenzied Bosses, Volatile Dead)
  {
    const pBase = createInitialPlayer('p1', 0, 'P1', 'wand', 0, readGear({}, 'wand'));
    const pGlass = createInitialPlayer('p1', 0, 'P1', 'wand', 0, readGear({}, 'wand'));
    applyGateModifiersToPlayer(pGlass, ['glass_covenant', 'overheated_crypt']);
    assert.equal(pGlass.maxHp, Math.round(pBase.maxHp * CRYPT_MASTERY.modifiers.glass_covenant.hpMult));
    assert.ok(pGlass.stats.damage > pBase.stats.damage);
    assert.equal(pGlass.rerolls, pBase.rerolls + 1);
    assert.ok(pGlass.stats.heatGainMult > pBase.stats.heatGainMult);
    assert.equal(pGlass.stats.overdriveMin, pBase.stats.overdriveMin - 10);

    // Overheated Crypt +20% Overdrive damage
    const eng = new GameEngine(silent);
    eng.activeModifiers = ['overheated_crypt'];
    const pTest = createInitialPlayer('p1', 0, 'P1', 'wand', 0, readGear({}, 'wand'));
    pTest.inOverdrive = true;
    const dummy = createEnemy('brute', 1, eng.room.tiles, [], { x: 200, y: 200 }, 0);
    dummy.hp = dummy.maxHp = 500;
    eng.enemies = [dummy];
    eng.players = [pTest];
    damageEnemy(eng, dummy, 100, 0, 0, false, pTest);
    const dmgWithOverdriveMod = 500 - dummy.hp;
    eng.activeModifiers = [];
    dummy.hp = 500;
    damageEnemy(eng, dummy, 100, 0, 0, false, pTest);
    const dmgWithout = 500 - dummy.hp;
    assert.ok(dmgWithOverdriveMod > dmgWithout, 'Overheated Crypt must boost Overdrive damage');

    // Ironclad Elites + Relentless Horde in generateArea
    const areaBase = generateArea(1, 0, 1, 5555, 'descent', []);
    const areaMods = generateArea(1, 0, 1, 5555, 'descent', ['ironclad_elites', 'relentless_horde']);
    const elites = areaMods.enemies.filter((e) => e.elite);
    assert.ok(elites.length > 0 && elites.every((e) => Boolean(e.trait)), 'Ironclad Elites must guarantee traits on every pack elite');
    const baseMob = areaBase.enemies.find((e) => !e.elite && e.speed > 0);
    const modMob = areaMods.enemies.find((e) => !e.elite && e.speed > 0);
    assert.ok(modMob && baseMob && modMob.speed > baseMob.speed, 'Relentless Horde must raise monster speed');

    // Frenzied Bosses HP, Break bar, and faster windups
    const baseBossRoom = generateRoom(1, 3, 'boss', pBase, 0, 1, false, true, false, []);
    const frenziedBossRoom = generateRoom(1, 3, 'boss', pBase, 0, 1, false, true, false, ['frenzied_bosses']);
    assert.ok(frenziedBossRoom.enemies[0].maxHp > baseBossRoom.enemies[0].maxHp, 'Frenzied Bosses must scale boss HP');
    eng.activeModifiers = ['frenzied_bosses'];
    const boss = frenziedBossRoom.enemies[0];
    boss.state = 'chase';
    boss.stateTimer = 0;
    boss.bossPatternIndex = 0;
    updateBossEntity(eng, boss, 1 / 60, pTest, 0, 1, 1, () => {});
    assert.ok(boss.telegraphDuration < 0.9, 'Frenzied Bosses must tighten Assault windup');

    // Volatile Dead queues delayed detonation on non-boss death
    eng.activeModifiers = ['volatile_dead'];
    eng.later = [];
    eng.flareRings = [];
    const targetMob = createEnemy('skeleton', 1, eng.room.tiles, [], { x: pTest.x + 8, y: pTest.y }, 0);
    onEnemyKilled(eng, targetMob, false, pTest);
    assert.equal(eng.later.length, 1, 'Volatile Dead must queue corpse detonation');
    const hpBeforeDet = pTest.hp;
    pTest.invulnTimer = 0;
    pTest.dashTimer = 0;
    eng.later[0].act();
    assert.ok(pTest.hp < hpBeforeDet, 'Volatile Dead detonation must damage nearby player');
  }

  // 3. Mastery Trials, Idempotency, VFX Cosmetics & Pre-Phase-7 Migration
  {
    store.clear();
    const migrated = migrateStash({
      version: 11,
      items: { cinder_heart: 1 },
      worn: { wand: { armour: 'cinder_heart' } },
      materials: { dust: 42 },
    });
    assert.deepEqual(migrated.trials, []);
    assert.deepEqual(migrated.cosmetics, []);
    assert.equal(migrated.items.cinder_heart, 1);
    assert.equal(migrated.materials.dust, 42);

    // Evaluate multiple trials across runs
    const t1 = evaluateTrials(
      {
        kind: 'hunt',
        won: true,
        hero: 'wand',
        usingStarterWeapon: true,
        hasAscension: true,
        modifiers: ['glass_covenant', 'relentless_horde', 'volatile_dead'],
        runTime: 400,
        overtimeKills: 0,
        hitsTaken: 2,
        descentFloorCleared: 0,
        modeWins: { hunt: 1 },
        winsByWeapon: { wand: 1 },
      },
      []
    );
    const ids1 = t1.map((t) => t.id);
    assert.ok(ids1.includes('trial_starter_ascendant'));
    assert.ok(ids1.includes('trial_boss_hunt_unbroken'));
    assert.ok(ids1.includes('trial_modifier_gauntlet'));
    assert.ok(ids1.includes('trial_glass_victor'));

    const res1 = completeTrials(t1);
    assert.equal(res1.completed.length, t1.length);
    const dustAfterFirst = getDiagnosticStash().materials.dust ?? 0;
    assert.equal(dustAfterFirst, CRYPT_MASTERY.trialCaches.glassVictor.dust);

    // Calling completeTrials again with same list must be strictly idempotent
    const resDup = completeTrials(t1);
    assert.equal(resDup.completed.length, 0);
    assert.equal(getDiagnosticStash().materials.dust ?? 0, dustAfterFirst, 'Duplicate Trial completion must never grant extra mats');

    // Equip unlocked cosmetic vs reject locked cosmetic
    assert.equal(equipCosmetic('wand', 'ember_crown'), true);
    assert.equal(equipCosmetic('wand', 'abyss_flame'), false, 'Locked cosmetic must be rejected');
    assert.equal(gearFor('wand').cosmetic, 'ember_crown');
    assert.equal(readGear(gearFor('wand'), 'wand').cosmetic, 'ember_crown', 'readGear must preserve valid cosmetic for co-op');

    // Unlock remaining Trials (Extinction, Abyss Floor 5, All Modes, Three Heroes)
    const remaining = evaluateTrials(
      {
        kind: 'descent',
        won: true,
        hero: 'lance',
        usingStarterWeapon: false,
        hasAscension: false,
        modifiers: [],
        runTime: 780,
        overtimeKills: 2,
        hitsTaken: 5,
        descentFloorCleared: 5,
        modeWins: { survive: 1, hunt: 1, descent: 1 },
        winsByWeapon: { wand: 1, scattergun: 1, lance: 1 },
      },
      getCryptMasteryState().trials
    );
    completeTrials(remaining);
    const surviveTrial = evaluateTrials(
      {
        kind: 'survive',
        won: true,
        hero: 'scattergun',
        usingStarterWeapon: false,
        hasAscension: false,
        modifiers: [],
        runTime: 780,
        wardenDead: true,
        overtimeKills: 3,
        hitsTaken: 0,
        descentFloorCleared: 0,
        modeWins: { survive: 1, hunt: 1, descent: 1 },
        winsByWeapon: { wand: 1, scattergun: 1, lance: 1 },
      },
      getCryptMasteryState().trials
    );
    completeTrials(surviveTrial);
    assert.equal(getCryptMasteryState().trials.length, TRIALS.length, 'All 8 Mastery Trials should be completable');
  }

  console.log('All Phase 7 Crypt Mastery Endgame checks passed.');
} finally {
  await server.close();
}
process.exit(0);
