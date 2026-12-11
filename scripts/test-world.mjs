/**
 * Last Stand world suite (Round 13): the timeline table drives every arrival — no kind before
 * its time, each row fires exactly once, surges and mini-bosses behave, mini-bosses are never
 * removed for distance. Warden tests live here too (Part 2).
 * Usage: npm run test:world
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
  const { GameEngine } = await load('/src/game/engine/GameEngine.ts');
  const { surviveUnlockedKinds } = await load('/src/game/engine/missionRun.ts');
  const { buildPack } = await load('/src/game/hordes.ts');
  const { LAST_STAND } = await load('/src/game/balance.ts');
  const { damageEnemy } = await load('/src/game/engine/combat.ts');

  const silent = new Proxy({}, { get: () => () => undefined });
  const newEngine = () => {
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    return engine;
  };
  const tick = (engine, n = 1) => {
    for (let i = 0; i < n; i++) {
      engine.player.hp = engine.player.maxHp;
      engine.player.invulnTimer = 1;
      engine.hitStopTimer = 0;
      engine.update(1 / 60);
    }
  };

  // No kind before its time (the unlocked sets themselves).
  const unlockedAt = (t) => surviveUnlockedKinds(t).sort().join(',');
  assert.equal(unlockedAt(0), 'mini_slime,slime');
  assert.equal(unlockedAt(149), 'mini_slime,slime', 'skeletons must not unlock early');
  assert.equal(unlockedAt(150), 'mini_slime,skeleton,slime');
  assert.equal(unlockedAt(329), 'mini_slime,skeleton,slime', 'imps must not unlock early');
  assert.equal(unlockedAt(330), 'imp,mini_slime,skeleton,slime');
  assert.equal(unlockedAt(569), 'imp,mini_slime,skeleton,slime', 'brutes must not unlock early');
  assert.equal(unlockedAt(570), 'brute,imp,mini_slime,skeleton,slime');
  assert.ok(!unlockedAt(900).includes('shade'), 'shade is not in the Last Stand timeline');

  // buildPack gating: casters and leaders cannot bypass the table.
  {
    const engine = newEngine();
    const places = Array.from({ length: 20 }, (_, i) => ({ x: engine.player.x + (i % 5) * 20 - 40, y: engine.player.y + Math.floor(i / 5) * 20 - 30 }));
    const packAt = (t, onlyKinds) => buildPack(engine.room.tiles, places, {
      theme: 'crypt', stage: 4, variety: 1, power: 2, ascension: 0, kind: 'survive',
      players: 1, pack: 1, modifiers: [], rnd: Math.random,
      allowedKinds: surviveUnlockedKinds(t), onlyKinds,
    });
    const kindsOf = (list) => new Set(list.map((e) => e.kind));
    const opening = kindsOf(packAt(0));
    assert.ok([...opening].every((k) => k === 'slime' || k === 'mini_slime'), `opening pack must be slimes only (${[...opening]})`);
    const mid = kindsOf(packAt(200));
    assert.ok(!mid.has('imp') && !mid.has('brute'), `mid pack leaked a late kind: ${[...mid]}`);
    assert.ok(!kindsOf(packAt(340)).has('shade'), 'shade must never appear in Last Stand packs');
    const surge = packAt(500, ['skeleton']);
    assert.deepEqual([...kindsOf(surge)], ['skeleton'], 'a skeleton surge must contain only skeletons');
  }

  // Every timeline row fires exactly once; surges land; mini-boss 1 arrives at 4:00.
  {
    const engine = newEngine();
    const banners = [];
    engine.showBanner = (text) => banners.push(text);
    const p = engine.player;
    const idsBefore = () => new Set(engine.enemies.map((e) => e.id));
    let surgeNew = [];
    let king = null;
    for (const row of LAST_STAND.timeline) {
      p.runTime = row.at;
      const before = idsBefore();
      tick(engine, 3);
      if (row.at === 420) {
        surgeNew = engine.enemies.filter((e) => !before.has(e.id));
      }
      if (row.miniBoss === 'king_slime') {
        king = engine.enemies.find((e) => e.miniBoss === 'king_slime');
        assert.ok(king, 'King Slime must spawn at 4:00');
        assert.equal(king.name, 'King Slime');
        assert.ok(king.champion, 'mini-boss carries the champion flag (drops, never lost-filtered)');
        assert.ok(king.radius >= 30, `mini-boss must be clearly bigger than anything else (radius ${king.radius})`);
        assert.ok(king.maxHp > 1000, `mini-boss health pool (${king.maxHp})`);
      }
    }
    for (const row of LAST_STAND.timeline) {
      if (!row.banner) continue;
      assert.equal(banners.filter((b) => b === row.banner).length, 1, `banner "${row.banner}" must fire exactly once`);
    }
    assert.ok(surgeNew.length >= 12, `7:00 skeleton surge too small (${surgeNew.length})`);
    assert.ok(surgeNew.every((e) => e.kind === 'skeleton'), '7:00 surge must be skeletons only');
    assert.equal(engine.room.mission.timelineIdx, LAST_STAND.timeline.length, 'all rows consumed');
    // Stepping time again must not re-fire anything.
    const bannerCount = banners.length;
    tick(engine, 30);
    assert.equal(banners.length, bannerCount, 'no row may fire twice');
  }

  // Mini-boss left behind: never removed, rises nearer with its health intact; burst + free pick on kill.
  {
    const engine = newEngine();
    const p = engine.player;
    p.runTime = 239;
    tick(engine, 2);
    p.runTime = 240;
    tick(engine, 3);
    const king = engine.enemies.find((e) => e.miniBoss === 'king_slime');
    assert.ok(king, 'King Slime present');
    const hpBefore = king.hp;
    king.x = p.x + 5000;
    king.y = p.y;
    tick(engine, 90);
    assert.ok(engine.enemies.includes(king), 'mini-boss must never be removed for distance');
    assert.equal(king.hp, hpBefore, 'rising again must keep current health');
    assert.ok(Math.hypot(king.x - p.x, king.y - p.y) <= 900, 'mini-boss must rise nearer the heroes when left behind');
    // Kill it: free pick for the hero, and the burst.
    const picksBefore = (p.pickQueue?.length ?? 0) + (p.draftChoices?.length ? 1 : 0);
    const idsBefore = new Set(engine.enemies.map((e) => e.id));
    damageEnemy(engine, king, 1e9, 0, 0, false, p);
    const burst = engine.enemies.filter((e) => !idsBefore.has(e.id) && (e.kind === 'slime' || e.kind === 'mini_slime'));
    assert.ok(burst.length >= 9, `King Slime must burst into about 10 slimes (${burst.length} spawned)`);
    tick(engine, 2);
    assert.ok(((p.pickQueue?.length ?? 0) + (p.draftChoices?.length ? 1 : 0)) > picksBefore, 'mini-boss kill must owe every hero a free pick');
  }

  console.log('All Last Stand world (Part 1) checks passed.');
} finally {
  await server.close();
}
process.exit();
