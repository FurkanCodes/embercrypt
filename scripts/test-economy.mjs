/**
 * Phase 1 Economy & Horizontal Ember Forge regression suite.
 * Usage: node scripts/test-economy.mjs
 */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

// Minimal in-memory localStorage mock before importing stash/engine modules.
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
  const { FORGE, MATERIAL_REWARDS, MIGRATION_REFUNDS, DROPS } = await load('/src/game/balance.ts');
  const { materialsFor } = await load('/src/game/materials.ts');
  const { ITEMS, readGear, starterWeaponKey } = await load('/src/game/gear.ts');
  const { FORGE_MODS, FORGE_STAGES, forgeUnlockCost, modsFor } = await load('/src/game/forge.ts');
  const {
    STASH_VERSION,
    migrateStash,
    getMaterials,
    bankMaterials,
    craftItem,
    unlockForgeMod,
    selectForgeMod,
    unlockedModsFor,
    forgedOn,
    gearFor,
    ownsItem,
    resolveBossDrop,
    findItem,
    bossPityFor,
    bossPityChance,
  } = await load('/src/game/stash.ts');
  const { createInitialPlayer } = await load('/src/game/engine/helpers.ts');
  const { GameEngine } = await load('/src/game/engine/GameEngine.ts');

  const STASH_KEY = 'embercrypt_stash';
  const silent = new Proxy({}, { get: () => () => undefined });

  // 1-3. Legacy v10 -> v11 migration preserves progression, compensates shards/ranks/Greater, and is strictly idempotent.
  {
    store.clear();
    const v10 = {
      version: 10,
      items: { stormcaller: 3, cinder_mail: 2, cracked_hourglass: 1 },
      worn: { wand: { weapon: 'stormcaller', armour: 'cinder_mail', charm: 'cracked_hourglass' } },
      skills: { wand: ['fireball', 'pyre_pillar', 'cinder_well', 'cinder_aura'] },
      gems: { split: 2, frost: 1 },
      sockets: { wand: { fireball: ['split'] } },
      gold: 140,
      shards: 10,
      materials: { dust: 5 },
      forged: {
        stormcaller: { id: 'kindled', level: 2 },
        cinder_mail: { id: 'plated', level: 1 },
      },
      stock: [],
      xp: { wand: 220 },
      unlocked: ['fireball'],
      picks: { shared: 1, wand: 0 },
      passives: { wand: ['inferno.1', 'inferno.2'] },
      laws: { wand: 'thermal_debt' },
      uses: { fireball: 3 },
      opened: ['fireball/serpent'],
      forms: { wand: { fireball: 'serpent' } },
    };
    localStorage.setItem(STASH_KEY, JSON.stringify(v10));

    const firstMats = getMaterials();
    // Shards: 10 * 3 = 30 dust
    // Removed ranks: (3-1) + (2-1) = 3 ranks -> 3*18 = 54 dust, 3*5 = 15 iron
    // Greater weapon refund: 40 dust, 4 soul, 1 heart
    // Existing dust: 5 -> total dust = 5 + 30 + 54 + 40 = 129
    assert.equal(firstMats.dust, 5 + 10 * MIGRATION_REFUNDS.dustPerShard + 3 * MIGRATION_REFUNDS.perRemovedRank.dust + MIGRATION_REFUNDS.greaterBySlot.weapon.dust);
    assert.equal(firstMats.iron, 3 * MIGRATION_REFUNDS.perRemovedRank.iron);
    assert.equal(firstMats.soul, MIGRATION_REFUNDS.greaterBySlot.weapon.soul);
    assert.equal(firstMats.heart, MIGRATION_REFUNDS.greaterBySlot.weapon.heart);
    assert.equal(ownsItem('stormcaller'), true);
    assert.equal(ownsItem('cinder_mail'), true);
    assert.equal(ownsItem('cracked_hourglass'), true);
    assert.deepEqual(forgedOn('stormcaller'), { foundation: 'kindled' });
    assert.deepEqual(forgedOn('cinder_mail'), { foundation: 'plated' });
    assert.ok(unlockedModsFor('stormcaller').includes('kindled'));

    // Idempotency: reading twice and running migrateStash twice must never duplicate materials.
    const secondMats = getMaterials();
    assert.deepEqual(secondMats, firstMats);
    const persisted = JSON.parse(localStorage.getItem(STASH_KEY));
    assert.equal(persisted.version, STASH_VERSION);
    assert.equal(persisted.items.stormcaller, 1);
    assert.equal(persisted.items.cinder_mail, 1);
    const remigrated = migrateStash(persisted);
    assert.deepEqual(remigrated.materials, firstMats);
    const g = gearFor('wand');
    assert.equal(g.weapon, 'stormcaller');
    assert.equal(g.law, 'thermal_debt');
    assert.deepEqual(g.forms[0], 'serpent');
    assert.deepEqual(g.passives, ['inferno.1', 'inferno.2']);
  }

  // 4. Duplicate equipment drops convert into materials instead of raising ranks.
  {
    store.clear();
    const foundationIds = ITEMS.filter((it) => it.source === 'foundation' && (!it.hero || it.hero === 'wand')).map((it) => it.id);
    localStorage.setItem(
      STASH_KEY,
      JSON.stringify({ version: STASH_VERSION, items: Object.fromEntries(foundationIds.map((id) => [id, 1])), materials: {} })
    );
    const res = findItem('wand', []);
    assert.equal(res.find, undefined);
    assert.deepEqual(res.converted, DROPS.duplicateMaterials);
    assert.equal(getMaterials().dust, DROPS.duplicateMaterials.dust);
  }

  // 5. Foundation gear is affordable after 1-2 failed missions.
  {
    store.clear();
    const run1 = materialsFor({ kind: 'survive', seconds: 240, steps: 0, won: false, ascension: 0 });
    const run2 = materialsFor({ kind: 'survive', seconds: 240, steps: 0, won: false, ascension: 0 });
    bankMaterials(run1);
    bankMaterials(run2);
    const crafted = craftItem('gravekeeper_coat', 'wand');
    assert.ok(crafted, 'Two 4-minute failed Last Stand runs should afford foundation armour');
    assert.equal(ownsItem('gravekeeper_coat'), true);
  }

  // 6-7. Forge catalog completeness, unlock once, free switching, 1 active per stage, and starter weapon forging.
  {
    assert.equal(FORGE_MODS.filter((m) => m.stage === 'ascension' && m.slot === 'weapon' && m.itemId !== 'starter').length, 27);
    assert.equal(FORGE_MODS.filter((m) => m.stage === 'ascension' && m.slot === 'weapon' && m.itemId === 'starter').length, 3);
    assert.equal(FORGE_MODS.filter((m) => m.stage === 'ascension' && m.slot !== 'weapon').length, 6);
    for (const mod of FORGE_MODS) {
      assert.ok(mod.name && mod.desc, `Forge mod ${mod.id} must have name and desc`);
      const cost = forgeUnlockCost(mod.slot, mod.stage);
      assert.ok(Object.values(cost).some((v) => v > 0), `Forge mod ${mod.id} must have visible cost`);
    }

    store.clear();
    bankMaterials({ dust: 300, iron: 100, soul: 40, heart: 10, sigil: 10 });
    const starter = starterWeaponKey('wand');
    assert.equal(unlockForgeMod(starter, 'wand', 'kindled'), true);
    const afterFirst = { ...getMaterials() };
    // Re-unlocking already unlocked mod must fail and not charge.
    assert.equal(unlockForgeMod(starter, 'wand', 'kindled'), false);
    assert.deepEqual(getMaterials(), afterFirst);

    assert.equal(unlockForgeMod(starter, 'wand', 'rimed'), true);
    const afterSecond = { ...getMaterials() };
    // Free switching between unlocked mods costs 0 materials and keeps only 1 mod active per stage.
    assert.equal(selectForgeMod(starter, 'wand', 'foundation', 'kindled'), true);
    assert.deepEqual(getMaterials(), afterSecond);
    assert.deepEqual(forgedOn(starter), { foundation: 'kindled' });

    assert.equal(unlockForgeMod(starter, 'wand', 'syn_conductor'), true);
    assert.equal(unlockForgeMod(starter, 'wand', 'asc_starter_split'), true);
    const g = gearFor('wand');
    assert.equal(g.weapon, undefined);
    assert.deepEqual(g.forged?.weapon, {
      foundation: 'kindled',
      synergy: 'syn_conductor',
      ascension: 'asc_starter_split',
    });

    // readGear accepts valid starter mods and rejects invalid ones.
    const verified = readGear(g, 'wand');
    assert.deepEqual(verified.forged?.weapon, g.forged?.weapon);
    const spoofed = readGear({ forged: { weapon: { ascension: 'asc_storm_living' } } }, 'wand');
    assert.equal(spoofed.forged?.weapon?.ascension, undefined);
  }

  // 8-9. Targeted Boss 4-kill pity (25 -> 50 -> 75 -> 100%), persistence, isolation, catalog completion & direct Boss Heart craft.
  {
    store.clear();
    assert.equal(bossPityChance('warden'), 0.25);
    const miss1 = resolveBossDrop('wand', 'warden', [], () => 0.99);
    assert.equal(miss1.find, undefined);
    assert.equal(miss1.pityAfter, 1);
    assert.equal(bossPityChance('warden'), 0.5);

    const miss2 = resolveBossDrop('wand', 'warden', [], () => 0.99);
    assert.equal(miss2.pityAfter, 2);
    assert.equal(bossPityChance('warden'), 0.75);

    const miss3 = resolveBossDrop('wand', 'warden', [], () => 0.99);
    assert.equal(miss3.pityAfter, 3);
    assert.equal(bossPityChance('warden'), 1);
    // Independent per boss.
    assert.equal(bossPityFor('shade'), 0);

    // 4th kill guarantees unowned item & resets pity.
    const hit4 = resolveBossDrop('wand', 'warden', [], () => 0.99);
    assert.ok(hit4.find);
    assert.equal(hit4.find.item.source, 'warden');
    assert.equal(hit4.pityAfter, 0);
    assert.equal(bossPityFor('warden'), 0);

    // Direct Boss Heart craft works for targeted boss item.
    bankMaterials(FORGE.craft.boss.armour);
    if (!ownsItem('warden_plate')) {
      const crafted = craftItem('warden_plate', 'wand');
      assert.ok(crafted);
      assert.equal(ownsItem('warden_plate'), true);
    }

    // Complete Warden catalog for wand, then verify further Warden rolls convert to materials.
    for (const it of ITEMS.filter((i) => i.source === 'warden' && (!i.hero || i.hero === 'wand'))) {
      if (!ownsItem(it.id)) {
        bankMaterials(FORGE.craft.boss[it.slot]);
        assert.ok(craftItem(it.id, 'wand'));
      }
    }
    const extra = resolveBossDrop('wand', 'warden', [], () => 0.01);
    assert.equal(extra.find, undefined);
    assert.deepEqual(extra.converted, DROPS.duplicateMaterials);
  }

  // 10. Non-monopolized mode rewards: every mode can earn all 5 materials.
  {
    for (const kind of ['survive', 'hunt', 'descent']) {
      const won = materialsFor({ kind, seconds: 720, steps: 3, won: true, ascension: 0 });
      for (const id of ['dust', 'iron', 'soul', 'heart', 'sigil']) {
        assert.ok((won[id] ?? 0) > 0, `Winning ${kind} must pay ${id}`);
      }
    }
  }

  // 11. Mission settlement guard cannot award materials/XP twice on repeated victory/gameover transitions.
  {
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'hunt', place: 1 };
    engine.startNewRun();
    engine.player.runTime = 300;
    engine.setMode('victory');
    const afterFirst = { ...getMaterials() };
    assert.ok((afterFirst.dust ?? 0) > 0);
    engine.mode = 'playing';
    engine.setMode('victory');
    assert.deepEqual(getMaterials(), afterFirst);
  }

  // 12. Forge modifiers interact with Laws, Gems, and Passives cleanly without mutating persistent stash.
  {
    store.clear();
    bankMaterials({ dust: 500, iron: 200, soul: 50, heart: 20, sigil: 20 });
    const starter = starterWeaponKey('wand');
    assert.ok(unlockForgeMod(starter, 'wand', 'kindled'));
    assert.ok(craftItem('gravekeeper_coat', 'wand'));
    assert.ok(unlockForgeMod('gravekeeper_coat', 'wand', 'plated'));
    assert.ok(craftItem('cracked_hourglass', 'wand'));
    assert.ok(unlockForgeMod('cracked_hourglass', 'wand', 'eager'));

    const snapshotBefore = localStorage.getItem(STASH_KEY);
    const gear = gearFor('wand');
    gear.law = 'thermal_debt';
    const player = createInitialPlayer('p1', 0, 'P1', 'wand', 0, gear);
    assert.equal(player.armour, 30);
    assert.equal(player.maxHp, 100); // 80 + 20 Gravekeeper's Coat
    assert.equal(player.stats.overdriveMin, 50); // 60 - 10 Eager
    player.heat = 999; // Mutating temporary runtime state must not touch stash.
    assert.equal(localStorage.getItem(STASH_KEY), snapshotBefore);
  }

  console.log('All Phase 1 economy & Ember Forge checks passed.');
} finally {
  await server.close();
}
process.exit();
