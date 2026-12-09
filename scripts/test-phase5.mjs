/**
 * Phase 5 regression suite: Boss Hunt curated elite packs, Seal Bearer recovery breathers,
 * and 3-state deadly Warden / Shade / Seraph boss cycle with Exposure Break bar.
 * Usage: node scripts/test-phase5.mjs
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
  const { BOSS_HUNT } = await load('/src/game/balance.ts');
  const { generateArea } = await load('/src/game/areas.ts');
  const { generateRoom, createEnemy } = await load('/src/game/rooms.ts');
  const { readGear } = await load('/src/game/gear.ts');
  const { createInitialPlayer } = await load('/src/game/engine/helpers.ts');
  const { GameEngine } = await load('/src/game/engine/GameEngine.ts');
  const { updateMission } = await load('/src/game/engine/missionRun.ts');
  const { updateBossEntity, addBossBreak } = await load('/src/game/engine/bosses.ts');
  const { damageEnemy } = await load('/src/game/engine/combat.ts');
  const { pulled } = await load('/src/game/engine/keywords.ts');
  const { packBoss, unpackBoss } = await load('/src/game/engine/coopCodec.ts');

  const silent = new Proxy({}, { get: () => () => undefined });

  // 1. Pre-boss curated pacing & Seal Bearer recovery/loot breathers
  {
    const area = generateArea(1, 0, 1, 12345, 'hunt');
    assert.ok(area.enemies.length < 140, `Boss Hunt must stay curated (< 140), got ${area.enemies.length}`);
    const bearers = area.enemies.filter((e) => e.champion);
    assert.equal(bearers.length, 3, 'Boss Hunt area must spawn 3 Seal Bearers');
    assert.equal(BOSS_HUNT.sealRefillShare[2], 0, '3rd seal must not refill the map');

    const engine = new GameEngine(silent);
    engine.mode = 'playing';
    engine.room = area.room;
    engine.enemies = [...area.enemies];
    const p = createInitialPlayer('p1', 0, 'P1', 'wand', 0, readGear({}, 'wand'));
    p.hp = 30;
    p.ward = 0;
    p.burnoutTimer = 1.5;
    p.heat = 95;
    engine.players = [p];
    engine.pickups = [];

    // Slay one Seal Bearer and tick updateMission -> breather heal, Ward, Burnout clear, pickups.
    const idx = engine.enemies.findIndex((e) => e.champion);
    engine.enemies.splice(idx, 1);
    updateMission(engine, 1 / 60);
    assert.equal(p.hp, 30 + Math.round(p.maxHp * BOSS_HUNT.sealHealShare));
    assert.ok(p.ward >= BOSS_HUNT.sealWardGrant);
    assert.equal(p.burnoutTimer, 0);
    assert.ok(engine.pickups.length >= 4, 'Seal breather should drop recovery/loot pickups');
  }

  // 2. 3-State Deadly Boss Cycle across Warden, Shade, and Seraph + Break Bar + 1.75x Broken multiplier
  for (const variant of ['warden', 'shade', 'seraph']) {
    const floor = variant === 'warden' ? 1 : variant === 'shade' ? 2 : 3;
    const bossRoom = generateRoom(floor, 3, 'boss', false, 0, 1);
    const engine = new GameEngine(silent);
    engine.mode = 'playing';
    engine.room = bossRoom.room;
    const p = createInitialPlayer('p1', 0, 'P1', 'wand', 0, readGear({}, 'wand'));
    p.x = 27 * 16;
    p.y = 24 * 16;
    engine.players = [p];

    const boss = createEnemy('boss', floor, bossRoom.room.tiles, [], { x: 27 * 16, y: 12 * 16 }, 0);
    boss.bossVariant = variant;
    boss.hp = boss.maxHp = 1600;
    boss.state = 'chase';
    boss.stateTimer = 0.5;
    engine.enemies = [boss];

    const shots = [];
    const spawnProj = (...args) => shots.push(args);

    // Baseline assault damage
    const hpBeforeAssault = boss.hp;
    damageEnemy(engine, boss, 20, 0, 0, false, p);
    const assaultDealt = hpBeforeAssault - boss.hp;
    assert.ok(assaultDealt >= 18, `${variant} must take full damage in Assault`);

    // Step through 3 Assault patterns -> enters Exposure
    boss.bossPatternIndex = BOSS_HUNT.bossCycle.patternsPerCycle;
    boss.state = 'chase';
    boss.stateTimer = 0;
    updateBossEntity(engine, boss, 1 / 60, p, 0, 1, 1, spawnProj);
    assert.equal(boss.bossCycleState, 'exposure', `${variant} must enter Exposure after 3 patterns`);
    assert.equal(boss.telegraphKind, 'channel');
    assert.ok((boss.bossBreakMax ?? 0) > 0);

    // Compression Crush + Shock/Direct hits shatter Break Bar & clear hazards/decoys
    engine.solarBeams = [{ id: 1, originX: boss.x, originY: boss.y, angle: 0, angularSpeed: 1, length: 200, width: 10, telegraph: 0, life: 3, maxLife: 3, color: '#fff' }];
    boss.compression = 0.9;
    pulled(engine, p, boss, undefined); // triggers Crush (+40% Break bar)
    addBossBreak(engine, boss, boss.bossBreakMax * 0.7);
    assert.equal(boss.bossCycleState, 'broken', `${variant} must shatter into Broken when Break bar fills`);
    assert.equal(engine.solarBeams.length, 0, 'Breaking boss must cancel active solar beams');

    // Verify 175% Broken damage multiplier
    const hpBeforeBroken = boss.hp;
    damageEnemy(engine, boss, 20, 0, 0, false, p);
    const brokenDealt = hpBeforeBroken - boss.hp;
    assert.ok(brokenDealt >= Math.round(assaultDealt * 1.65), `${variant} must take ~1.75x damage when Broken`);

    // Co-op BossSnapshot pack/unpack round-trip
    const snap = packBoss(boss);
    const unpacked = unpackBoss(snap, new Map());
    assert.equal(unpacked.bossCycleState, 'broken');
    assert.equal(unpacked.bossBreakMax, boss.bossBreakMax);

    // Recover from Broken -> Assault, then let unbroken Exposure execute ultimate cleanly
    boss.stateTimer = 0;
    updateBossEntity(engine, boss, 1 / 60, p, 0, 1, 1, spawnProj);
    assert.equal(boss.bossCycleState, 'assault', `${variant} must return to Assault after Broken expires`);

    boss.bossPatternIndex = BOSS_HUNT.bossCycle.patternsPerCycle;
    boss.state = 'chase';
    boss.stateTimer = 0;
    updateBossEntity(engine, boss, 1 / 60, p, 0, 1, 1, spawnProj);
    assert.equal(boss.bossCycleState, 'exposure');
    shots.length = 0;
    boss.stateTimer = 0;
    updateBossEntity(engine, boss, 1 / 60, p, 0, 1, 1, spawnProj);
    assert.equal(boss.bossCycleState, 'assault', 'Unbroken Exposure must resolve back to Assault');
    assert.ok(shots.length >= 10, `${variant} unbroken Exposure finale must unleash lethal barrage`);
  }

  console.log('All Phase 5 Boss Hunt Overhaul checks passed.');
} finally {
  await server.close();
}
process.exit();
