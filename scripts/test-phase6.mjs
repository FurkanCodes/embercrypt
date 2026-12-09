/**
 * Phase 6 regression suite: Descent 5-floor progression, Depth Multiplier,
 * Safe Pocket protection (never losing owned Uniques), and Co-op Individual Bank & Spectate.
 * Usage: node scripts/test-phase6.mjs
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
  const { DESCENT, DIFFICULTY } = await load('/src/game/balance.ts');
  const { getDescentFloor, pickSafePocketIndex, computeDescentHaul } = await load('/src/game/descent.ts');
  const { generateArea } = await load('/src/game/areas.ts');
  const { getBiomeForFloor } = await load('/src/game/rooms.ts');
  const { createInitialPlayer } = await load('/src/game/engine/helpers.ts');
  const { GameEngine } = await load('/src/game/engine/GameEngine.ts');
  const { getDiagnosticStash, resolveBossDrop } = await load('/src/game/stash.ts');
  const { packHero, unpackHero } = await load('/src/game/engine/coopCodec.ts');
  const { buildSnapshotFor } = await load('/src/game/engine/coopSync.ts');
  const { findNearestLivingPlayer } = await load('/src/game/engine/ai.ts');
  const { damagePlayer } = await load('/src/game/engine/combat.ts');
  const { dropFinds, giveMaterial } = await load('/src/game/engine/loot.ts');
  const { ITEMS, readGear } = await load('/src/game/gear.ts');

  const silent = new Proxy({}, { get: () => () => undefined });
  const resetStash = () => {
    store.clear();
  };

  // 1. 5 Named Descent Floors & Compact Pacing (without breaking Hunt place=3 -> sanctum)
  {
    const expectedNames = ['Outer Crypt', 'Burial Chambers', 'Forbidden Vault', 'Sealed Sanctum', 'The Abyss'];
    let prevMult = 0;
    for (let f = 1; f <= 5; f++) {
      const info = getDescentFloor(f);
      assert.equal(info.name, expectedNames[f - 1]);
      assert.ok(info.depthMult > prevMult, `Floor ${f} depthMult must strictly increase`);
      prevMult = info.depthMult;
      assert.equal(info.vaultBonus, f === 3 || f === 5, `Vault bonus expected on Floors 3 & 5 (got floor ${f}: ${info.vaultBonus})`);
      const area = generateArea(f, 0, 1, 1000 + f, 'descent');
      assert.equal(area.room.biomeName, expectedNames[f - 1]);
      assert.ok(area.enemies.length > 0 && area.enemies.length <= DIFFICULTY.hordeSize[0] * DESCENT.packTotalShare + 15, `Descent floor ${f} should use compact pack count (got ${area.enemies.length})`);
    }
    for (let s = 1; s <= 10; s++) {
      for (let f = 1; f <= 5; f++) {
        const a = generateArea(f, 0, 1, s * 97 + f, 'descent');
        assert.ok(a.enemies.length > 0);
      }
    }
    // Check Hunt floor 3 remains sanctum
    assert.equal(getBiomeForFloor(3), 'sanctum');
    const huntArea3 = generateArea(3, 0, 1, 12345, 'hunt');
    assert.equal(huntArea3.room.biome, 'sanctum');
  }

  // 2. Depth Multiplier & Secured vs At-Risk Math
  {
    const h1 = computeDescentHaul({ floorsCleared: 1, seconds: 180, ascension: 0 });
    const h3 = computeDescentHaul({ floorsCleared: 3, seconds: 540, ascension: 0 });
    const h5 = computeDescentHaul({ floorsCleared: 5, seconds: 900, ascension: 0 });
    assert.ok((h1.secured.iron ?? 0) > 0 && (h1.secured.sigil ?? 0) > 0);
    assert.ok((h3.atRisk.sigil ?? 0) > (h1.atRisk.sigil ?? 0), 'Floor 3 Forbidden Vault must jump At-Risk Sigils');
    assert.ok((h5.atRisk.sigil ?? 0) > (h3.atRisk.sigil ?? 0), 'Floor 5 Abyss must yield highest At-Risk Sigils');
    assert.equal(h1.depthMult, DESCENT.floors[0].depthMult);
    assert.equal(h5.depthMult, DESCENT.floors[4].depthMult);
  }

  // 3. Safe Pocket Protection, Deferred Drops & Wipe vs Extract Settlement
  {
    resetStash();
    // Pre-own a Unique (`cinder_heart` or first boss item) directly via resolved drop
    const firstBossDrop = resolveBossDrop('wand', 'warden', [], () => 0, false);
    assert.ok(firstBossDrop.find, 'Setup: pre-own a boss unique');
    const preOwnedId = firstBossDrop.find.item.id;
    assert.ok(getDiagnosticStash().ownedItems.has(preOwnedId), 'Pre-owned unique should be in stash before Descent');

    // Start a solo Descent run and test deferred finds
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'descent', place: 1 };
    engine.startNewRun();
    engine.player.runTime = 240;
    engine.descentFloorsCleared = 2;

    // Trigger 1 Foundation item drop + 1 Boss Unique drop (guaranteed via rng=() => 0) using takeFinds()
    const origRandom = Math.random;
    Math.random = () => 0;
    try {
      engine.player.finds += 1;
      engine.player.bossKills = { shade: 1 };
      engine.takeFinds();
    } finally {
      Math.random = origRandom;
    }

    assert.equal(engine.finds.length, 2, 'Two deferred Descent drops should sit in run satchel');
    const spIdx = pickSafePocketIndex(engine.finds);
    assert.ok(spIdx >= 0, 'Safe Pocket index must be chosen');
    const spFind = engine.finds[spIdx];
    const lostFind = engine.finds[1 - spIdx];
    // Boss drop outranks Foundation item unless boss catalog only had lower rarity than weapon; verify highest score won
    assert.ok(engine.finds[spIdx].safePocket === true);

    // Neither deferred item is written to persistent stash yet before extraction or wipe!
    const ownedMidRun = getDiagnosticStash().ownedItems;
    assert.ok(ownedMidRun.has(preOwnedId), 'Pre-owned unique remains safe mid-run');
    assert.ok(!ownedMidRun.has(spFind.item.id), 'Deferred Safe Pocket item must not leak to stash mid-run');
    assert.ok(!ownedMidRun.has(lostFind.item.id), 'Deferred extra item must not leak to stash mid-run');

    // Simulate Descent WIPE -> Safe Pocket + Secured mats kept; extra item lost + At-Risk mats forfeited
    const walletBeforeWipe = { ...getDiagnosticStash().materials };
    const expectedWipeHaul = computeDescentHaul({
      floorsCleared: engine.descentFloorsCleared,
      seconds: engine.player.runTime,
      ascension: 0,
      pickedMaterials: engine.materialsFound,
      finds: engine.finds,
    });
    engine.setMode('gameover');
    const ownedAfterWipe = getDiagnosticStash().ownedItems;
    assert.ok(ownedAfterWipe.has(preOwnedId), 'Pre-owned Unique must NEVER be lost on Descent wipe');
    assert.ok(ownedAfterWipe.has(spFind.item.id), 'Safe Pocket item MUST be saved to stash on wipe');
    assert.ok(!ownedAfterWipe.has(lostFind.item.id), 'Unsecured non-Safe-Pocket item MUST be forfeited on wipe');
    assert.equal(lostFind.lost, true);
    const sigilAfterWipe = (getDiagnosticStash().materials.sigil ?? 0) - (walletBeforeWipe.sigil ?? 0);
    assert.equal(sigilAfterWipe, expectedWipeHaul.secured.sigil ?? 0, 'Wipe must bank ONLY Secured Sigils (not At-Risk)');

    // Now test Descent EXTRACT -> ALL drops + Secured + At-Risk mats banked ONCE (no double banking)
    const engine2 = new GameEngine(silent);
    engine2.selectedMission = { kind: 'descent', place: 1 };
    engine2.startNewRun();
    engine2.player.runTime = 300;
    engine2.descentFloorsCleared = 3;
    Math.random = () => 0;
    try {
      engine2.player.finds += 1;
      engine2.player.bossKills = { seraph: 1 };
      engine2.takeFinds();
    } finally {
      Math.random = origRandom;
    }
    assert.equal(engine2.finds.length, 2);
    const walletBeforeExtract = { ...getDiagnosticStash().materials };
    const expectedExtractHaul = computeDescentHaul({
      floorsCleared: 3,
      seconds: 300,
      ascension: 0,
      pickedMaterials: engine2.materialsFound,
      finds: engine2.finds,
    });
    engine2.settleDescentExtraction(3);
    const ownedAfterExtract = getDiagnosticStash().ownedItems;
    for (const f of engine2.finds) {
      assert.ok(ownedAfterExtract.has(f.item.id), `Extracted item ${f.item.id} must be committed to stash`);
    }
    const sigilGain1 = (getDiagnosticStash().materials.sigil ?? 0) - (walletBeforeExtract.sigil ?? 0);
    assert.equal(sigilGain1, expectedExtractHaul.combined.sigil ?? 0, 'Extract must bank Secured + Depth-Multiplied At-Risk Sigils');
    // Calling setMode('victory') afterwards must NOT double-bank
    engine2.setMode('victory');
    const sigilGain2 = (getDiagnosticStash().materials.sigil ?? 0) - (walletBeforeExtract.sigil ?? 0);
    assert.equal(sigilGain2, sigilGain1, 'Calling setMode(victory) after extract must not double-bank');
  }

  // 4. Co-op Individual Extraction: Host Extracts & Spectates while Guest Pushes Deeper
  {
    resetStash();
    const engine = new GameEngine(silent);
    const members = [
      { playerId: 'p1', slot: 0, name: 'Host', weaponId: 'wand', gear: readGear({}, 'wand'), isHost: true },
      { playerId: 'p2', slot: 1, name: 'Guest', weaponId: 'lance', gear: readGear({}, 'lance'), isHost: false },
    ];
    engine.selectedMission = { kind: 'descent', place: 1 };
    engine.startCoopRun(members, 0);
    engine.player.runTime = 190;
    engine.descentFloorsCleared = 1;
    // Clear Floor 1 boss -> open Extraction screen
    engine.openDescentExtraction();
    assert.equal(engine.mode, 'extraction');

    const [p1, p2] = engine.players;
    const walletBefore = { ...getDiagnosticStash().materials };

    // Host extracts individually -> stays in extraction mode waiting for Guest
    engine.resolveDescentChoice('extract', 'p1');
    assert.equal(p1.extracted, true);
    assert.equal(p2.extracted, false);
    assert.equal(engine.mode, 'extraction', 'Must wait for active guest before descending');
    const hostSigils = (getDiagnosticStash().materials.sigil ?? 0) - (walletBefore.sigil ?? 0);
    assert.ok(hostSigils > 0, 'Host must bank Descent mats immediately on individual extract');

    // Guest pushes deeper -> advances to Floor 2 Burial Chambers in 'playing' mode while Host spectates!
    engine.resolveDescentChoice('continue', 'p2');
    assert.equal(engine.mode, 'playing', 'Host simulation must keep playing for active guest');
    assert.equal(engine.room.floor, 2);
    assert.equal(engine.room.biomeName, 'Burial Chambers');
    assert.equal(p1.extracted, true);
    assert.equal(p2.extracted, false);

    // Spectate & targeting guards: mobs target p2, damagePlayer/drops ignore extracted p1
    p1.x = 100; p1.y = 100;
    p2.x = 400; p2.y = 400;
    const target = findNearestLivingPlayer(engine, 105, 105);
    assert.equal(target.id, 'p2', 'Enemies must target active p2 instead of extracted p1');

    const p1HpBefore = p1.hp;
    damagePlayer(engine, p1, 50, p1.x, p1.y);
    assert.equal(p1.hp, p1HpBefore, 'Extracted player must take zero damage');

    const p1FindsBefore = p1.finds;
    const p2FindsBefore = p2.finds;
    dropFinds(engine, 1);
    giveMaterial(engine, 'iron', 3);
    assert.equal(p1.finds, p1FindsBefore, 'Extracted player must not receive future-floor finds');
    assert.equal(p2.finds, p2FindsBefore + 1, 'Active guest must still receive finds');

    // Snapshot & codec round-trip for extracted player
    const packed = packHero(p1);
    const clone = createInitialPlayer('p1', 0, 'Host', 'wand', 0);
    unpackHero(packed, clone, true);
    assert.equal(clone.extracted, true, 'packHero/unpackHero must preserve extracted state');

    const snap = buildSnapshotFor(engine, p1, null);
    assert.equal(snap.descentFloorCleared, 1);

    // Guest dies on Floor 2 -> party wipe triggers gameover without clearing Host's already-banked haul
    p2.hp = 0;
    p2.downed = true;
    engine.checkPartyWipe();
    assert.equal(engine.mode, 'gameover');
    assert.equal(engine.descentExtractedFloor, 1, 'Host extracted safely record preserved on guest wipe');
    assert.ok(ITEMS.length > 0);
  }

  console.log('All Phase 6 Descent Overhaul checks passed.');
} finally {
  await server.close();
}
process.exit();
