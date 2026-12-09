/**
 * Phase 3 regression suite: Post-Death Diagnostics, Smart Forge Callout & Saved Loadouts.
 * Usage: node scripts/test-phase3.mjs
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
  const { buildForgeCallout, createCombatReport, recordBurnout, recordCombatHit } = await load('/src/game/diagnostics.ts');
  const { readGear, starterWeaponKey } = await load('/src/game/gear.ts');
  const {
    applyLoadout,
    bankMaterials,
    chooseLaw,
    clearLoadout,
    craftItem,
    gearFor,
    loadoutsFor,
    migrateStash,
    renameLoadout,
    saveLoadout,
    selectForgeMod,
    socketGem,
    togglePassive,
    unlockForgeMod,
    wear,
  } = await load('/src/game/stash.ts');
  const { createInitialPlayer } = await load('/src/game/engine/helpers.ts');
  const { GameEngine } = await load('/src/game/engine/GameEngine.ts');
  const { generateHubRoom, HUB_SPAWN } = await load('/src/game/hub.ts');
  const { addHeat, damagePlayer } = await load('/src/game/engine/combat.ts');

  const STASH_KEY = 'embercrypt_stash';
  const silent = new Proxy({}, { get: () => () => undefined });

  // 1. Live telemetry: damagePlayer & addHeat categories, Ward/Armour savings, 5-hit FIFO buffer, Second Wind, and run reset.
  {
    store.clear();
    const engine = new GameEngine(silent);
    engine.mode = 'playing';
    const hub = generateHubRoom();
    engine.room = hub.room;
    const p = createInitialPlayer('p1', 0, 'Mage', 'wand', 0, readGear({}, 'wand'));
    Object.assign(p, HUB_SPAWN);
    p.armour = 40;
    p.selfRevives = 1;
    engine.players = [p];

    // Hit 1: melee while holding 20 Ward -> soaked partially by Ward
    p.ward = 20;
    p.runTime = 4;
    damagePlayer(engine, p, 30, p.x + 10, p.y, { category: 'melee', name: 'Brute' });
    p.invulnTimer = 0;

    // Hit 2: projectile
    p.runTime = 8;
    damagePlayer(engine, p, 12, p.x + 20, p.y, { category: 'projectile', name: 'Skeleton' });
    p.invulnTimer = 0;

    // Hit 3: hazard
    p.runTime = 11;
    damagePlayer(engine, p, 10, p.x, p.y, { category: 'hazard', name: 'Lava Vent' });
    p.invulnTimer = 0;

    // Trigger Burnout + Hit 4 while burnt out
    addHeat(engine, p, 200);
    assert.ok(p.burnoutTimer > 0, 'addHeat should enter Burnout');
    p.runTime = 14;
    damagePlayer(engine, p, 15, p.x + 15, p.y, { category: 'boss', name: 'The Cinder Warden' });
    p.invulnTimer = 0;
    p.burnoutTimer = 0;

    // Hits 5 & 6 -> verifies 5-hit cap on recentHits
    p.runTime = 17;
    damagePlayer(engine, p, 10, p.x + 10, p.y, { category: 'melee', name: 'Slime' });
    p.invulnTimer = 0;
    p.runTime = 19;
    damagePlayer(engine, p, 10, p.x + 10, p.y, { category: 'projectile', name: 'Imp' });
    p.invulnTimer = 0;

    // Hit 7: lethal blow while selfRevives === 1 -> Second Wind saves player, so fatalHit stays null!
    p.runTime = 22;
    p.burnoutTimer = 0;
    damagePlayer(engine, p, 500, p.x + 10, p.y, { category: 'boss', name: 'Solar Beam' });
    assert.equal(p.selfRevives, 0);
    assert.ok(p.hp > 0);
    assert.equal(engine.getCombatReport('p1').fatalHit, null, 'Second Wind revive must not mark hit as fatal');

    // Hit 8: true lethal blow
    p.invulnTimer = 0;
    p.runTime = 26;
    damagePlayer(engine, p, 500, p.x + 10, p.y, { category: 'boss', name: 'The Cinder Warden' });

    const rep = engine.getCombatReport('p1');
    assert.equal(rep.burnouts, 1);
    assert.equal(rep.hitsDuringBurnout, 1);
    assert.ok(rep.totalWardAbsorbed > 0);
    assert.ok(rep.totalArmourSaved > 0);
    assert.ok(rep.byCategory.melee > 0 && rep.byCategory.projectile > 0 && rep.byCategory.hazard > 0 && rep.byCategory.boss > 0);
    assert.equal(rep.recentHits.length, 5, 'recentHits must keep at most 5 hits');
    assert.equal(rep.recentHits[4].source, 'The Cinder Warden');
    assert.equal(rep.fatalHit?.source, 'The Cinder Warden');

    // Starting a new run resets telemetry cleanly.
    engine.startNewRun();
    const freshRep = engine.getCombatReport('p1');
    assert.equal(freshRep.totalHpLost, 0);
    assert.equal(freshRep.burnouts, 0);
    assert.equal(freshRep.fatalHit, null);
  }

  // 2. Smart Forge Callout rules & real affordability tracking.
  {
    const baseStash = { ownedItems: new Set(), unlockedMods: {}, forged: {}, materials: {}, gold: 0 };

    // Rule 1: Burnout Overload
    {
      const r = createCombatReport();
      recordBurnout(r);
      recordCombatHit(r, { time: 20, category: 'melee', source: 'Brute', raw: 30, hpLost: 30, warded: 0, armourSaved: 0, duringBurnout: true }, true);
      const out = buildForgeCallout(r, { weaponId: 'wand', armour: 20, maxHp: 80, gear: readGear({}, 'wand') }, baseStash);
      assert.match(out.headline, /Burnout/);
      assert.equal(out.suggestion.affordable, false);
    }

    // Rule 2: Low Armour vs Melee/Boss + affordable toggle once dust/iron available + switch once unlocked
    {
      const r = createCombatReport();
      recordCombatHit(r, { time: 15, category: 'melee', source: 'Elite Brute', raw: 50, hpLost: 50, warded: 0, armourSaved: 0, duringBurnout: false }, true);
      const poor = buildForgeCallout(r, { weaponId: 'wand', armour: 0, maxHp: 80, gear: readGear({}, 'wand') }, baseStash);
      assert.match(poor.headline, /Low Armour/);
      assert.equal(poor.suggestion.title, "Craft Gravekeeper's Coat");
      assert.equal(poor.suggestion.affordable, false);

      const rich = buildForgeCallout(
        r,
        { weaponId: 'wand', armour: 0, maxHp: 80, gear: readGear({}, 'wand') },
        { ...baseStash, materials: { dust: 40, iron: 12 } }
      );
      assert.equal(rich.suggestion.title, "Craft Gravekeeper's Coat");
      assert.equal(rich.suggestion.affordable, true);

      const unlockedSwitch = buildForgeCallout(
        r,
        { weaponId: 'wand', armour: 20, maxHp: 100, gear: readGear({ armour: 'gravekeeper_coat' }, 'wand') },
        { ...baseStash, ownedItems: new Set(['gravekeeper_coat']), unlockedMods: { gravekeeper_coat: ['plated'] }, forged: {} }
      );
      assert.equal(unlockedSwitch.suggestion.title, 'Switch armour to Plated');
      assert.equal(unlockedSwitch.suggestion.affordable, true);
      assert.equal(unlockedSwitch.suggestion.cost, undefined);
    }

    // Rule 3: Little Ward absorbed
    {
      const r = createCombatReport();
      recordCombatHit(r, { time: 25, category: 'projectile', source: 'Skeleton', raw: 40, hpLost: 30, warded: 0, armourSaved: 10, duringBurnout: false }, true);
      const out = buildForgeCallout(r, { weaponId: 'wand', armour: 50, maxHp: 80, gear: readGear({ armour: 'cinder_mail' }, 'wand') }, { ...baseStash, ownedItems: new Set(['cinder_mail']) });
      assert.match(out.headline, /Ward/);
      assert.match(out.suggestion.title, /Warding/);
    }

    // Rule 4: Boss Burst
    {
      const r = createCombatReport();
      recordCombatHit(
        r,
        { time: 90, category: 'boss', source: 'The Cinder Warden', raw: 80, hpLost: 65, warded: 35, armourSaved: 15, duringBurnout: false },
        true
      );
      const out = buildForgeCallout(
        r,
        { weaponId: 'wand', armour: 60, maxHp: 80, gear: readGear({ armour: 'cinder_mail' }, 'wand') },
        { ...baseStash, ownedItems: new Set(['cinder_mail']), materials: { dust: 50, iron: 20, soul: 10, sigil: 5 } }
      );
      assert.match(out.headline, /Boss burst/);
      assert.match(out.suggestion.title, /Iron Bastion/);
    }

    // Rule 5: Arena hazards
    {
      const r = createCombatReport();
      recordCombatHit(r, { time: 30, category: 'hazard', source: 'Lava Vent', raw: 30, hpLost: 25, warded: 35, armourSaved: 5, duringBurnout: false }, true);
      const out = buildForgeCallout(r, { weaponId: 'wand', armour: 60, maxHp: 80, gear: readGear({}, 'wand') }, baseStash);
      assert.match(out.headline, /hazards/);
      assert.match(out.suggestion.title, /Wayfarer/);
    }
  }

  // 3. Saved Loadouts: 3 slots/hero, switching Forge configurations on same item, persistence & tamper sanitization.
  {
    store.clear();
    bankMaterials({ dust: 500, iron: 300, soul: 80, heart: 20, sigil: 20 });
    assert.ok(craftItem('cinder_mail', 'wand'));
    assert.ok(craftItem('cracked_hourglass', 'wand'));
    assert.ok(craftItem('stormcaller', 'wand'));

    const starterKey = starterWeaponKey('wand');
    assert.ok(unlockForgeMod(starterKey, 'wand', 'kindled'));
    assert.ok(unlockForgeMod(starterKey, 'wand', 'asc_starter_focus'));
    assert.ok(unlockForgeMod(starterKey, 'wand', 'asc_starter_wardweave'));
    assert.ok(unlockForgeMod('cinder_mail', 'wand', 'plated'));

    // Build A -> Slot 0 ("Starter Focus")
    wear('wand', 'weapon', undefined);
    wear('wand', 'armour', undefined);
    wear('wand', 'charm', undefined);
    selectForgeMod(starterKey, 'wand', 'foundation', 'kindled');
    selectForgeMod(starterKey, 'wand', 'ascension', 'asc_starter_focus');
    chooseLaw('wand', 'thermal_debt');
    socketGem('wand', 'pyre_pillar', 0, 'split');
    const saved0 = saveLoadout('wand', 0, 'Starter Focus');
    assert.ok(saved0);

    // Build B -> Slot 1 ("Ward Tank" — different Ascension on the SAME starter weapon!)
    wear('wand', 'armour', 'cinder_mail');
    wear('wand', 'charm', 'cracked_hourglass');
    selectForgeMod(starterKey, 'wand', 'ascension', 'asc_starter_wardweave');
    selectForgeMod('cinder_mail', 'wand', 'foundation', 'plated');
    chooseLaw('wand', 'inversion');
    socketGem('wand', 'pyre_pillar', 0, 'frost');
    assert.ok(saveLoadout('wand', 1, 'Ward Tank'));

    // Build C -> Slot 2 ("Stormcaller")
    wear('wand', 'weapon', 'stormcaller');
    assert.ok(saveLoadout('wand', 2, 'Stormcaller'));

    // Switch back to Slot 0 in 1 call -> must swap weapon back to starter, remove armour/charm, restore asc_starter_focus, thermal_debt, and split gem.
    assert.equal(applyLoadout('wand', 0), true);
    const g0 = gearFor('wand');
    assert.equal(g0.weapon, undefined);
    assert.equal(g0.armour, undefined);
    assert.equal(g0.charm, undefined);
    assert.equal(g0.forged?.weapon?.ascension, 'asc_starter_focus');
    assert.equal(g0.law, 'thermal_debt');
    assert.deepEqual(g0.gems[1], ['split']);

    // Switch to Slot 1 -> restores cinder_mail + plated + cracked_hourglass + asc_starter_wardweave + inversion + frost gem.
    assert.equal(applyLoadout('wand', 1), true);
    const g1 = gearFor('wand');
    assert.equal(g1.weapon, undefined);
    assert.equal(g1.armour, 'cinder_mail');
    assert.equal(g1.charm, 'cracked_hourglass');
    assert.equal(g1.forged?.weapon?.ascension, 'asc_starter_wardweave');
    assert.equal(g1.forged?.armour?.foundation, 'plated');
    assert.equal(g1.law, 'inversion');
    assert.deepEqual(g1.gems[1], ['frost']);

    // Rename & persistence round-trip
    assert.equal(renameLoadout('wand', 2, 'Lightning Chain'), true);
    const persisted = migrateStash(JSON.parse(localStorage.getItem(STASH_KEY)));
    assert.equal(persisted.loadouts.wand?.[2]?.name, 'Lightning Chain');
    assert.equal(persisted.activeLoadout.wand, 1);

    // Clear slot 2
    assert.equal(clearLoadout('wand', 2), true);
    assert.equal(loadoutsFor('wand').slots[2], null);

    // Tamper check: unowned halo_glaive / un-unlocked syn_burn_bulwark / locked sunfall / excess split gems must be stripped safely on applyLoadout.
    const rawStash = JSON.parse(localStorage.getItem(STASH_KEY));
    rawStash.loadouts.wand[0] = {
      name: 'Tampered',
      worn: { weapon: 'smoulder_orb', armour: 'cinder_mail' }, // smoulder_orb is NOT owned!
      forged: { cinder_mail: { foundation: 'plated', synergy: 'syn_burn_bulwark' } }, // syn_burn_bulwark NOT unlocked!
      skills: ['sunfall', 'flare_nova', 'pyre_pillar', 'cinder_well'], // sunfall belongs to lance, locked!
      sockets: { flare_nova: ['frost'], pyre_pillar: ['frost'] }, // only 1 copy of frost owned!
      forms: { pyre_pillar: 'bogus_form' },
      passives: ['inferno.1', 'inferno.2'], // mastery 1 has 1 passive point -> inferno.2 must be trimmed!
      law: 'thermal_debt',
    };
    localStorage.setItem(STASH_KEY, JSON.stringify(rawStash));

    assert.equal(applyLoadout('wand', 0), true);
    const sanitized = gearFor('wand');
    assert.equal(sanitized.weapon, undefined, 'Unowned smoulder_orb must be stripped');
    assert.equal(sanitized.armour, 'cinder_mail');
    assert.equal(sanitized.forged?.armour?.foundation, 'plated');
    assert.equal(sanitized.forged?.armour?.synergy, undefined, 'Un-unlocked Forge mod must be stripped');
    assert.ok(!sanitized.skills.includes('sunfall'), 'Locked/foreign skill must be stripped');
    const frostTotal = sanitized.gems.flat().filter((g) => g === 'frost').length;
    assert.ok(frostTotal <= 1, 'Cannot duplicate limited gem copies via tampered loadout');
    assert.ok((sanitized.passives?.length ?? 0) <= 1, 'Passive point cap must be enforced');
  }

  console.log('All Phase 3 Post-Death Diagnostics & Saved Loadouts checks passed.');
} finally {
  await server.close();
}
process.exit();
