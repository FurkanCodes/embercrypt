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
  assert.equal(unlockedAt(89), 'mini_slime,slime', 'bats must not unlock early');
  assert.ok(unlockedAt(90).includes('bat'));
  assert.equal(unlockedAt(149), 'bat,mini_slime,slime', 'skeletons must not unlock early');
  assert.equal(unlockedAt(150), 'bat,mini_slime,skeleton,slime');
  assert.ok(!unlockedAt(269).includes('bloater'), 'bloaters must not unlock early');
  assert.ok(unlockedAt(270).includes('bloater'));
  assert.ok(!unlockedAt(329).includes('imp'), 'imps must not unlock early');
  assert.ok(unlockedAt(330).includes('imp'));
  assert.ok(!unlockedAt(569).includes('brute'), 'brutes must not unlock early');
  assert.ok(!unlockedAt(419).includes('archer'), 'archers must not unlock early');
  assert.ok(unlockedAt(420).includes('archer'));
  assert.ok(!unlockedAt(524).includes('leech'), 'leeches must not unlock early');
  assert.ok(unlockedAt(525).includes('leech'));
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
      if (row.at === 660) {
        surgeNew = engine.enemies.filter((e) => !before.has(e.id));
      }
      if (row.miniBoss === 'king_slime') {
        king = engine.enemies.find((e) => e.miniBoss === 'king_slime');
        assert.ok(king, 'King Slime must spawn at 4:00');
        assert.equal(king.name, 'King Slime');
        assert.ok(king.champion, 'mini-boss carries the champion flag (drops, never lost-filtered)');
        assert.ok(king.radius >= 20, `mini-boss must be clearly bigger than anything else (radius ${king.radius})`);
        assert.ok(king.maxHp > 1000, `mini-boss health pool (${king.maxHp})`);
      }
    }
    for (const row of LAST_STAND.timeline) {
      if (!row.banner) continue;
      assert.equal(banners.filter((b) => b === row.banner).length, 1, `banner "${row.banner}" must fire exactly once`);
    }
    assert.ok(surgeNew.length >= 25, `11:00 everything-surge too small (${surgeNew.length})`);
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
    p.viralAuto = false;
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

  // ---- Part 2: the Warden, victory, Extinction ----
  const { damagePlayer } = await load('/src/game/engine/combat.ts');
  const { readStash } = await load('/src/game/stash.ts').catch(() => ({ readStash: null }));
  const spawnWardenRun = () => {
    const engine = newEngine();
    const p = engine.player;
    p.viralAuto = false;
    p.runTime = 719;
    tick(engine, 2);
    p.runTime = 720;
    tick(engine, 3);
    return { engine, p, warden: engine.enemies.find((e) => e.isWarden) };
  };

  // Arrival in the open area: no boss room, never removed for distance, rises nearer when left behind.
  {
    const { engine, p, warden } = spawnWardenRun();
    assert.ok(warden, 'Warden must spawn at 12:00');
    assert.equal(warden.kind, 'boss');
    assert.equal(warden.bossVariant, 'warden');
    assert.equal(engine.room.isBossRoom, false, 'Last Stand areas are not boss rooms');
    assert.ok(engine.room.mission.wardenSpawned && !engine.room.mission.wardenDead);
    const hpBefore = warden.hp;
    warden.x = p.x + 5000;
    warden.y = p.y;
    tick(engine, 90);
    assert.ok(engine.enemies.includes(warden), 'the Warden must never be removed for distance');
    assert.equal(warden.hp, hpBefore, 'rising again must keep current health');
    assert.ok(Math.hypot(warden.x - p.x, warden.y - p.y) <= 900, 'Warden must rise nearer when left ~400+ behind');
  }

  // Trickle while he lives, and the per-hit damage cap.
  {
    const { engine, p, warden } = spawnWardenRun();
    assert.ok(warden);
    engine.enemies = engine.enemies.filter((e) => e.isWarden);
    tick(engine, 300);
    const crowd = engine.enemies.filter((e) => !e.isWarden && !e.asleep).length;
    assert.ok(crowd >= 3 && crowd <= 22, `trickle crowd while the Warden lives (${crowd})`);
    p.invulnTimer = 0;
    p.ward = 0;
    const hp0 = p.hp;
    damagePlayer(engine, p, 62, p.x, p.y, { category: 'boss', name: 'Seismic Cataclysm', sourceEnemy: warden });
    const lost = hp0 - p.hp;
    assert.ok(lost > 0 && lost <= Math.round(p.maxHp * 0.4), `no single Warden hit may exceed 40% max HP (lost ${lost} of ${p.maxHp})`);
  }

  // Killing him wins and pays exactly once; Extinction death pays only the delta.
  {
    const { engine, p, warden } = spawnWardenRun();
    assert.ok(warden);
    warden.hp = 1;
    damageEnemy(engine, warden, 1e9, 0, 0, false, p);
    tick(engine, 2);
    assert.equal(engine.mode, 'victory', 'killing the Warden must win');
    assert.ok(engine.room.mission.wardenDead);
    assert.ok(engine.runSettled, 'the win settles immediately');
    const bankedAtWin = { ...engine.bankedMaterials };
    const winDust = bankedAtWin.dust ?? 0;
    assert.ok(winDust > 0, 'the win pays materials in full');
    // Enter Extinction: same run, scaling counts from now.
    engine.enterExtinction();
    assert.equal(engine.mode, 'playing');
    assert.ok(engine.room.mission.extinction, 'Extinction active after entering');
    const startAt = engine.room.mission.extinctionStartAt;
    assert.ok(Math.abs(startAt - p.runTime) < 5, 'Extinction clock starts at entry, not 12:00');
    // Two overtime kills happen, then the hero falls.
    engine.room.mission.overtimeKills = 2;
    p.invulnTimer = 0;
    p.hp = 5;
    p.selfRevives = 0;
    damagePlayer(engine, p, 9999, p.x, p.y, { category: 'melee', name: 'Test Blow' });
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(engine.mode, 'gameover');
    assert.ok(engine.room.mission.wardenDead, 'dying in Extinction must not un-win the run');
    assert.ok(engine.room.mission.extinctionSettled, 'Extinction delta settled once');
    const dustDelta = (engine.bankedMaterials.dust ?? 0) - winDust;
    assert.ok(dustDelta >= 12, `Overtime bounties must pay on Extinction death (dust delta ${dustDelta})`);
    assert.ok(dustDelta < winDust, `the win must not pay twice (delta ${dustDelta} vs win ${winDust})`);
  }

  // Dying to the Warden is a loss.
  {
    const { engine, p, warden } = spawnWardenRun();
    assert.ok(warden);
    for (let i = 0; i < 20 && engine.mode === 'playing'; i++) {
      p.invulnTimer = 0;
      damagePlayer(engine, p, 9999, p.x, p.y, { category: 'boss', name: 'Seismic Slam' });
      engine.hitStopTimer = 0;
      engine.update(1 / 60);
    }
    assert.equal(engine.mode, 'gameover', 'dying to the Warden must be a loss, not a win');
    assert.ok(!engine.room.mission.wardenDead);
  }

  // ?at= link: jumps the clock with picks taken, and saves nothing.
  {
    const engine = newEngine();
    engine.applyAtLink(690);
    const p = engine.player;
    assert.equal(p.runTime, 690);
    assert.ok(engine.partyLevel >= 20, `at=690 should carry ~28 picks (level ${engine.partyLevel})`);
    assert.ok(p.gear.skills.filter(Boolean).length > 0, 'at= link run has skills from its picks');
    assert.ok(engine.atLink);
    const stashBefore = JSON.stringify([...store.entries()]);
    engine.saveRecords(true);
    engine.setMode('victory');
    assert.equal(JSON.stringify([...store.entries()]), stashBefore, 'an at= run must save nothing');
  }

  // ---- Round 13.1: caps by identity, draw scale, teleport rules, Extinction gold, atLink ----
  {
    const { enemyDrawScale, enemyRadius, createEnemy } = await load('/src/game/rooms.ts');
    const { packMobs, unpackMobs } = await load('/src/game/engine/coopCodec.ts');
    const { getWallet } = await load('/src/game/stash.ts');
    const { ENEMY_HITS } = await load('/src/game/balance.ts');

    // A Crypt Brute hit is capped at 40% of max HP; a plain brute's identical hit is not.
    {
      const engine = newEngine();
      const p = engine.player;
      p.runTime = 479;
      tick(engine, 2);
      p.runTime = 480;
      tick(engine, 3);
      const brute = engine.enemies.find((e) => e.miniBoss === 'crypt_brute');
      assert.ok(brute, 'Crypt Brute present');
      const { enemyDisplayName } = await load('/src/game/engine/ai.ts');
      assert.equal(enemyDisplayName(brute), 'Crypt Brute', 'death record must name the mini-boss, not Elite Brute');
      p.invulnTimer = 0;
      p.ward = 0;
      const hp0 = p.hp;
      damagePlayer(engine, p, ENEMY_HITS.charge, brute.x, brute.y, { category: 'melee', name: 'Crypt Brute', sourceEnemy: brute });
      const lost = hp0 - p.hp;
      assert.ok(lost > 0 && lost <= Math.round(p.maxHp * 0.4), `mini-boss hit must be capped at 40% max HP (lost ${lost})`);
      // Drawn scale equals radius / base radius.
      assert.equal(enemyDrawScale(brute), brute.radius / enemyRadius(brute.kind));
      // Codec round trip keeps the tag, radius and name.
      const [round] = unpackMobs(packMobs([brute]), new Map());
      assert.equal(round.miniBoss, 'crypt_brute');
      assert.equal(round.radius, brute.radius);
      assert.equal(round.name, 'Crypt Brute');
    }
    {
      const engine = newEngine();
      const p = engine.player;
      p.runTime = 480; // late-wave damage multiplier, same clock as the mini-boss hit above
      const plain = createEnemy('brute', 1, engine.room.tiles, [], { x: p.x + 40, y: p.y }, 0);
      engine.enemies = [plain];
      p.invulnTimer = 0;
      p.selfRevives = 0;
      const hp0 = p.hp;
      damagePlayer(engine, p, ENEMY_HITS.charge, plain.x, plain.y, { category: 'melee', name: 'Brute', sourceEnemy: plain });
      assert.ok(hp0 - p.hp > Math.round(p.maxHp * 0.4), 'a plain brute hit must NOT be capped (cap is mini-bosses/Warden only)');
    }

    // Teleport rules: 600 away = no rise; 5000 away = exactly one rise within 4s; none in exposure.
    const countRises = (engine, frames, pin) => {
      const w = engine.enemies.find((e) => e.isWarden);
      let rises = 0;
      let px = w.x, py = w.y;
      for (let i = 0; i < frames; i++) {
        pin?.(w);
        tick(engine, 1);
        if (Math.hypot(w.x - px, w.y - py) > 200) rises++;
        px = w.x; py = w.y;
        if (!engine.enemies.includes(w)) break;
      }
      return rises;
    };
    {
      const { engine, p, warden } = spawnWardenRun();
      assert.ok(warden);
      p.viralAuto = false;
      warden.x = p.x + (p.x < engine.room.worldW / 2 ? 600 : -600); // toward the open middle, not the rim wall
      warden.y = p.y;
      const rises = countRises(engine, 240, null);
      assert.equal(rises, 0, 'Warden 600 away (inside rejoinDist 650) must not teleport');
    }
    {
      const { engine, p, warden } = spawnWardenRun();
      assert.ok(warden);
      p.viralAuto = false;
      warden.x = p.x + 5000;
      warden.y = p.y;
      const rises = countRises(engine, 240, null);
      assert.equal(rises, 1, `Warden 5000 away must rise exactly once within 4s (got ${rises})`);
      assert.ok(Math.hypot(warden.x - p.x, warden.y - p.y) <= 500, 'the rise lands within 500 straight-line of the hero');
    }
    {
      const { engine, p, warden } = spawnWardenRun();
      assert.ok(warden);
      p.viralAuto = false;
      warden.x = p.x + 5000;
      warden.y = p.y;
      const rises = countRises(engine, 300, (w) => {
        w.bossCycleState = 'exposure';
        w.stateTimer = 999;
      });
      assert.equal(rises, 0, 'no teleport during exposure, even far away');
    }

    // Gold picked up in Extinction is banked on death, exactly once.
    {
      const { engine, p, warden } = spawnWardenRun();
      assert.ok(warden);
      warden.hp = 1;
      damageEnemy(engine, warden, 1e9, 0, 0, false, p);
      tick(engine, 2);
      assert.equal(engine.mode, 'victory');
      engine.enterExtinction();
      const walletBefore = getWallet().gold;
      p.gold += 500;
      p.selfRevives = 0;
      p.invulnTimer = 0;
      p.hp = 5;
      damagePlayer(engine, p, 9999, p.x, p.y, { category: 'melee', name: 'Test Blow' });
      assert.equal(engine.mode, 'gameover');
      assert.equal(getWallet().gold, walletBefore + 500, 'Extinction gold must bank on death');
      engine.setMode('gameover');
      assert.equal(getWallet().gold, walletBefore + 500, 'Extinction gold must bank exactly once');
    }

    // atLink resets on hub/new run; ?at=720 still brings the Warden.
    {
      const engine = newEngine();
      engine.applyAtLink(690);
      assert.ok(engine.atLink);
      engine.enterHub();
      assert.equal(engine.atLink, false, 'atLink must reset when the hub is entered');
      const engine2 = newEngine();
      engine2.applyAtLink(690);
      assert.ok(engine2.atLink);
      engine2.startNewRun();
      assert.equal(engine2.atLink, false, 'atLink must reset on a normal new run');
      const engine3 = newEngine();
      engine3.applyAtLink(720);
      tick(engine3, 5);
      assert.ok(engine3.enemies.some((e) => e.isWarden), '?at=720 must still bring the Warden straight away');
    }
  }

  // ---- Round 14 commit 1: bats & bloaters, Hunt/Descent exclusion, clock fix ----
  {
    const { createEnemy } = await load('/src/game/rooms.ts');

    // Hunt/Descent packs never contain the new kinds.
    {
      const engine = newEngine();
      const places = Array.from({ length: 20 }, (_, i) => ({ x: engine.player.x + (i % 5) * 20 - 40, y: engine.player.y + Math.floor(i / 5) * 20 - 30 }));
      for (const kind of ['hunt', 'descent']) {
        const pack = buildPack(engine.room.tiles, places, {
          theme: 'crypt', stage: 4, variety: 1, power: 2, ascension: 0, kind,
          players: 1, pack: 1, modifiers: [], rnd: Math.random,
        });
        const kinds = new Set(pack.map((e) => e.kind));
        for (const nk of ['bat', 'bloater', 'archer', 'leech']) assert.ok(!kinds.has(nk), `${kind} must never spawn ${nk}`);
      }
    }

    // Bat swarm: straight line, silent exit (no kill, no XP).
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      const kills0 = p.kills;
      p.runTime = 89;
      tick(engine, 2);
      p.runTime = 90;
      tick(engine, 2);
      let bat = null;
      for (let i = 0; i < 180 && !bat; i++) {
        tick(engine, 1);
        bat = engine.enemies.find((e) => e.kind === 'bat');
      }
      assert.ok(bat, 'bats must arrive at 1:30');
      const x1 = bat.x, y1 = bat.y;
      tick(engine, 30);
      assert.ok(engine.enemies.includes(bat), 'bat still flying');
      const cross = Math.abs((bat.x - x1) * bat.chargeDirY - (bat.y - y1) * bat.chargeDirX);
      assert.ok(cross < 1.5, `bat must fly dead straight (cross deviation ${cross})`);
      const dirTravel = (bat.x - x1) * bat.chargeDirX + (bat.y - y1) * bat.chargeDirY;
      assert.ok(dirTravel > 40, `bat must travel along its line (${dirTravel})`);
      for (let i = 0; i < 900 && engine.enemies.includes(bat); i++) tick(engine, 1);
      assert.ok(!engine.enemies.includes(bat), 'bat must leave silently past the hero line');
      assert.equal(p.kills, kills0, 'a bat leaving must count no kill');
    }

    // Bloater: fuse first (no harm), burst after 0.6s (hurts monsters and heroes), chain of 5 ends.
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      const mkBloater = (dx) => {
        const b = createEnemy('bloater', 1, engine.room.tiles, [], { x: p.x + dx, y: p.y }, 0);
        b.state = 'chase';
        b.hp = b.maxHp = 500;
        engine.enemies.push(b);
        return b;
      };
      const soldier = createEnemy('skeleton', 1, engine.room.tiles, [], { x: p.x + 130, y: p.y }, 0);
      soldier.state = 'chase';
      soldier.soldier = true;
      soldier.hp = soldier.maxHp = 500;
      engine.enemies.push(soldier);
      const b = mkBloater(60);
      damageEnemy(engine, b, 1e9, 0, 0, false, p);
      assert.ok(engine.enemies.includes(b), 'bloater stays while fusing');
      assert.ok(b.bloaterFuseAt !== undefined, 'bloater fuse set on death');
      for (let i = 0; i < 18; i++) { p.invulnTimer = 0; engine.update(1 / 60); }
      assert.equal(soldier.hp, 500, 'no burst before the fuse burns');
      assert.equal(p.hp, p.maxHp, 'no hero damage before the burst');
      for (let i = 0; i < 30; i++) { p.invulnTimer = 0; engine.update(1 / 60); }
      assert.ok(!engine.enemies.includes(b), 'bloater bursts and is gone');
      assert.ok(soldier.hp <= 0 || !engine.enemies.includes(soldier), 'burst kills the nearby soldier');
      assert.ok(p.hp < p.maxHp, 'burst hurts heroes too');
    }
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      const chain = [];
      for (let i = 0; i < 5; i++) {
        const b = createEnemy('bloater', 1, engine.room.tiles, [], { x: p.x + 100 + i * 50, y: p.y }, 0);
        b.state = 'chase';
        b.hp = b.maxHp = 100;
        engine.enemies.push(b);
        chain.push(b);
      }
      damageEnemy(engine, chain[0], 1e9, 0, 0, false, p);
      for (let i = 0; i < 60 * 6; i++) { p.hp = p.maxHp; p.invulnTimer = 1; engine.update(1 / 60); }
      assert.ok(chain.every((b) => !engine.enemies.includes(b)), 'a chain of 5 bloaters must end (no recursion hang)');
    }

    // Clock fix: a mini-boss rises a second time even with host.time far ahead of runTime.
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      p.runTime = 239;
      tick(engine, 2);
      p.runTime = 240;
      tick(engine, 3);
      const king = engine.enemies.find((e) => e.miniBoss === 'king_slime');
      assert.ok(king, 'King Slime present for clock test');
      engine.time = 100000; // host clock far ahead of runTime (240)
      king.x = p.x + 5000;
      king.y = p.y;
      const rises = [];
      let px = king.x;
      for (let i = 0; i < 60 * 12; i++) {
        tick(engine, 1);
        if (Math.hypot(king.x - px, king.y - p.y) > 200 || Math.abs(king.x - px) > 200) rises.push(p.runTime);
        px = king.x;
        // Keep re-stranding him so a second rise is required.
        if (engine.enemies.includes(king) && Math.hypot(king.x - p.x, king.y - p.y) < 900) { king.x = p.x + 5000; king.y = p.y; px = king.x; }
      }
      assert.ok(rises.length >= 2, `mini-boss must rise twice despite clock drift (got ${rises.length})`);
    }
  }

  // ---- Round 14 commit 2: archers, leeches, caps, 30% hit cap, codec ----
  {
    const { createEnemy } = await load('/src/game/rooms.ts');

    // Alive caps hold over a simulated minute at 9:00, and tighten during the Warden fight.
    const capRun = (startAt, caps, label) => {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      p.runTime = startAt - 1;
      tick(engine, 2);
      p.runTime = startAt;
      tick(engine, 2);
      if (label === 'warden') engine.enemies = engine.enemies.filter((e) => e.isWarden);
      for (let f = 0; f < 60 * 60; f += 60) {
        tick(engine, 60);
        for (const [kind, cap] of Object.entries(caps)) {
          const n = engine.enemies.filter((e) => e.kind === kind && !e.asleep && e.hp > 0).length;
          assert.ok(n <= cap, `${label}: ${kind} alive ${n} exceeds cap ${cap}`);
        }
        if (label === 'warden') assert.ok(!engine.enemies.some((e) => e.kind === 'bat'), 'no bat swarms during the Warden fight');
      }
      return engine;
    };
    capRun(540, { bloater: 5, archer: 8, leech: 3 }, '9:00');
    capRun(720, { bloater: 2, archer: 3, leech: 1 }, 'warden');

    // Archer: never rushes, holds its distance, and its arrow flies and hurts.
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      outer: for (let r = 2; r < engine.room.rows - 2; r++) {
        for (let c = 2; c < engine.room.cols - 16; c++) {
          let open = true;
          for (let dx = 0; dx <= 14 && open; dx++) {
            if (engine.room.tiles[r]?.[c + dx] !== 'floor' || engine.room.tiles[r - 1]?.[c + dx] !== 'floor' || engine.room.tiles[r + 1]?.[c + dx] !== 'floor') open = false;
          }
          if (open) {
            p.x = c * 16 + 8;
            p.y = r * 16 + 8;
            break outer;
          }
        }
      }
      const archer = createEnemy('archer', 1, engine.room.tiles, [], { x: p.x + 200, y: p.y }, 0);
      archer.state = 'chase';
      archer.rushes = false;
      engine.enemies = [archer];
      let arrowSeen = false;
      let windupSeen = false;
      for (let i = 0; i < 180; i++) {
        p.invulnTimer = 1;
        engine.update(1 / 60);
        if (engine.projectiles.some((pr) => pr.style === 'enemy_arrow')) arrowSeen = true;
        if (archer.state === 'windup') windupSeen = true;
      }
      const dist = Math.hypot(archer.x - p.x, archer.y - p.y);
      assert.ok(dist >= 120 && dist <= 260, `archer must hold its range (dist ${Math.round(dist)})`);
      assert.equal(archer.rushes, false);
      p.hp = p.maxHp;
      p.invulnTimer = 0;
      for (let i = 0; i < 60 * 6 && p.hp >= p.maxHp; i++) {
        p.invulnTimer = 0;
        engine.update(1 / 60);
        if (engine.projectiles.some((pr) => pr.style === 'enemy_arrow')) arrowSeen = true;
        if (archer.state === 'windup') windupSeen = true;
      }
      assert.ok(arrowSeen || windupSeen, 'archer must loose a visible arrow');
      assert.ok(p.hp < p.maxHp, 'the arrow must hurt the hero');
    }

    // Leech: drains at 8/s, lets go past 80, returns Heat on death, never burns the hero out.
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      p.heat = 99;
      const leech = createEnemy('leech', 1, engine.room.tiles, [], { x: p.x + 30, y: p.y }, 0);
      leech.state = 'chase';
      engine.enemies = [leech];
      for (let i = 0; i < 120 && leech.leechVictimId === undefined; i++) tick(engine, 1);
      assert.ok(leech.leechVictimId === p.id, 'leech must latch onto the hero');
      tick(engine, 60);
      assert.ok((leech.leechDrankBy?.[p.id] ?? 0) > 6, `latched leech drains ~8/s (drank ${leech.leechDrankBy?.[p.id]})`);
      assert.ok(p.heat < 99, 'heat falls while latched');
      assert.ok(!p.burntOut && p.burnoutTimer === 0, 'draining must never cause Burnout');
      const drankBeforeRelease = leech.leechDrankBy?.[p.id] ?? 0;
      leech.x = p.x + 200;
      tick(engine, 30);
      assert.ok(Math.abs((leech.leechDrankBy?.[p.id] ?? 0) - drankBeforeRelease) < 0.01, 'leech must stop draining past 80 units');
      // Death returns the drunk Heat, capped below Burnout.
      leech.x = p.x + 30;
      leech.leechVictimId = p.id;
      leech.leechDrankBy = { [p.id]: 20 };
      p.heat = 95;
      damageEnemy(engine, leech, 1e9, 0, 0, false, p);
      assert.ok(p.heat <= 99 && p.heat > 95, `slain leech returns Heat capped (heat ${p.heat})`);
      assert.ok(!p.burntOut && p.burnoutTimer === 0, 'returned Heat must never tip into Burnout');
    }

    // No hit from the four exceeds 30% of max HP at 12:00.
    {
      const { ENEMY_HITS: HITS } = await load('/src/game/balance.ts');
      for (const kind of ['bat', 'bloater', 'archer', 'leech']) {
        const engine = newEngine();
        const p = engine.player;
        p.runTime = 720;
        p.invulnTimer = 0;
        p.ward = 0;
        const src = createEnemy(kind, 1, engine.room.tiles, [], { x: p.x + 30, y: p.y }, 0);
        engine.enemies = [src];
        const hp0 = p.hp;
        damagePlayer(engine, p, 9999, src.x, src.y, { category: 'melee', name: kind, sourceEnemy: src });
        assert.ok(hp0 - p.hp <= Math.round(p.maxHp * 0.3), `${kind} hit capped at 30% (lost ${hp0 - p.hp})`);
        void HITS;
      }
      // …and the bloater's burst, whose source is already dead when it pops.
      const engine = newEngine();
      const p = engine.player;
      p.runTime = 720;
      const b = createEnemy('bloater', 1, engine.room.tiles, [], { x: p.x + 30, y: p.y }, 0);
      b.state = 'chase';
      b.hp = b.maxHp = 50;
      b.bloaterFuseAt = engine.time;
      b.bloaterKillerId = p.id;
      engine.enemies = [b];
      p.invulnTimer = 0;
      const hp0 = p.hp;
      const { burstBloater } = await load('/src/game/engine/combat.ts');
      burstBloater(engine, b);
      assert.ok(p.hp < hp0 && hp0 - p.hp <= Math.round(p.maxHp * 0.3), `bloater burst capped at 30% (lost ${hp0 - p.hp})`);
    }

    // All four kinds survive the co-op codec round trip.
    {
      const engine = newEngine();
      const p = engine.player;
      const { packMobs, unpackMobs } = await load('/src/game/engine/coopCodec.ts');
      for (const kind of ['bat', 'bloater', 'archer', 'leech']) {
        const e = createEnemy(kind, 1, engine.room.tiles, [], { x: p.x + 40, y: p.y }, 0);
        e.hp = e.maxHp;
        const [round] = unpackMobs(packMobs([e]), new Map());
        assert.equal(round.kind, kind, `${kind} must survive packMobs/unpackMobs`);
      }
    }
  }

  // ---- Round 14.1: readable warnings, chained bloater, leech memory, co-op data ----
  {
    const { createEnemy } = await load('/src/game/rooms.ts');
    const { batSwarmOrigin } = await load('/src/game/engine/missionRun.ts');

    // Bat starts are never within 400 units, over 200 swarms at random spots.
    {
      const engine = newEngine();
      const p = engine.player;
      for (let i = 0; i < 200; i++) {
        p.x = 100 + Math.random() * (engine.room.worldW - 200);
        p.y = 100 + Math.random() * (engine.room.worldH - 200);
        const plan = batSwarmOrigin(engine, p);
        const d = Math.hypot(plan.ox - p.x, plan.oy - p.y);
        assert.ok(d >= 400, `bat swarm start too close (${Math.round(d)})`);
      }
    }
    // Directions stay random: 100 origins from one open spot cover at least 6 of 8 sectors.
    {
      const engine = newEngine();
      const p = engine.player;
      p.x = engine.room.worldW / 2;
      p.y = engine.room.worldH / 2;
      const sectors = new Set();
      for (let i = 0; i < 100; i++) {
        const plan = batSwarmOrigin(engine, p);
        const ang = Math.atan2(plan.dy, plan.dx); // flight direction
        sectors.add(Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 8) % 8);
      }
      assert.ok(sectors.size >= 6, `swarm directions must stay random (sectors ${sectors.size}/8)`);
    }

    // Moving hero: the swarm's centre line passes through the warned point, along the warned
    // angle, and every bat starts at least 400 from that point. Edge hero included.
    for (const edgeX of [null, 40]) {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      if (edgeX !== null) p.x = edgeX;
      p.runTime = 89;
      tick(engine, 2);
      p.runTime = 90;
      let warned = null;
      const spawnDist = [];
      const spawns = [];
      const seen = new Set();
      for (let i = 0; i < 900; i++) {
        engine.input.right = true;
        tick(engine, 1);
        if (!warned && engine.room.mission.batWarnPoint) warned = { ...engine.room.mission.batWarnPoint };
        for (const b of engine.enemies) {
          if (b.kind !== 'bat' || seen.has(b.id)) continue;
          seen.add(b.id);
          spawns.push({ x: b.x, y: b.y, dx: b.chargeDirX, dy: b.chargeDirY });
          spawnDist.push(Math.hypot(b.x - warned.x, b.y - warned.y));
        }
        if (seen.size >= 12) break;
      }
      assert.ok(warned, 'warning point recorded');
      assert.equal(seen.size, 12, 'whole swarm spawned');
      const cx = spawns.reduce((a, s) => a + s.x, 0) / spawns.length;
      const cy = spawns.reduce((a, s) => a + s.y, 0) / spawns.length;
      const perp = Math.abs((warned.x - cx) * spawns[0].dy - (warned.y - cy) * spawns[0].dx);
      assert.ok(perp <= 5, `swarm centre line must pass through the warned point (perp ${perp.toFixed(2)})`);
      assert.ok(Math.min(...spawnDist) >= 395, `every bat starts ≥400 from the warned point (min ${Math.min(...spawnDist).toFixed(0)})`);
    }

    // A chained bloater shot mid-fuse still bursts, and counts as exactly one kill.
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      const mk = (dx) => {
        const b = createEnemy('bloater', 1, engine.room.tiles, [], { x: p.x + dx, y: p.y }, 0);
        b.state = 'chase';
        b.hp = b.maxHp = 50;
        engine.enemies.push(b);
        return b;
      };
      const b1 = mk(30);
      const b2 = mk(80);
      const kills0 = p.kills;
      damageEnemy(engine, b1, 1e9, 0, 0, false, p);
      assert.equal(p.kills, kills0 + 1, 'first bloater counts once at fuse start');
      for (let i = 0; i < 40; i++) { p.hp = p.maxHp; p.invulnTimer = 1; engine.update(1 / 60); }
      assert.ok(b2.bloaterFuseAt !== undefined, 'burst must chain-set the second fuse');
      assert.equal(p.kills, kills0 + 2, 'chained bloater counts once, credited to the chain-setter');
      damageEnemy(engine, b2, 1e9, 0, 0, false, p); // shooting it mid-fuse does nothing
      assert.equal(p.kills, kills0 + 2, 'shooting a fusing bloater must not count again');
      assert.ok(engine.enemies.includes(b2), 'fusing bloater cannot be shot away');
      for (let i = 0; i < 60; i++) { p.hp = p.maxHp; p.invulnTimer = 1; engine.update(1 / 60); }
      assert.ok(!engine.enemies.includes(b2), 'chained bloater still bursts on its fuse');
      assert.equal(p.kills, kills0 + 2, 'exactly one kill per bloater, chain included');
    }

    // A leech that let go still returns its Heat; Heat above the cap is never lowered.
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      const leech = createEnemy('leech', 1, engine.room.tiles, [], { x: p.x + 30, y: p.y }, 0);
      leech.state = 'chase';
      engine.enemies = [leech];
      p.heat = 50;
      tick(engine, 60);
      assert.ok((leech.leechDrankBy?.[p.id] ?? 0) > 4, 'leech drank from this hero');
      leech.x = p.x + 300; // let go far away
      tick(engine, 30);
      const drank = leech.leechDrankBy?.[p.id] ?? 0;
      assert.ok(drank > 4);
      p.heat = 40;
      damageEnemy(engine, leech, 1e9, 0, 0, false, p);
      assert.ok(p.heat > 40 && Math.abs(p.heat - (40 + drank)) < 1.5, `let-go leech returns its Heat (heat ${p.heat}, drank ${drank})`);
      // Above the cap: giving back must never reduce Heat.
      const engine2 = newEngine();
      const p2 = engine2.player;
      const leech2 = createEnemy('leech', 1, engine2.room.tiles, [], { x: p2.x + 30, y: p2.y }, 0);
      leech2.state = 'chase';
      leech2.leechDrankBy = { [p2.id]: 30 };
      engine2.enemies = [leech2];
      p2.heat = 99.5;
      damageEnemy(engine2, leech2, 1e9, 0, 0, false, p2);
      assert.ok(p2.heat >= 99.5, `Heat above the cap must never be lowered (heat ${p2.heat})`);
    }

    // Fuse, victim and drank survive the co-op codec.
    {
      const engine = newEngine();
      const p = engine.player;
      const { packMobs, unpackMobs } = await load('/src/game/engine/coopCodec.ts');
      const now = engine.time;
      const b = createEnemy('bloater', 1, engine.room.tiles, [], { x: p.x + 40, y: p.y }, 0);
      b.bloaterFuseAt = now + 0.3;
      const [roundB] = unpackMobs(packMobs([b], now, engine.players), new Map(), now, engine.players);
      assert.ok(roundB.bloaterFuseAt !== undefined && Math.abs(roundB.bloaterFuseAt - (now + 0.3)) < 0.03, 'fuse time left must round-trip');
      const l = createEnemy('leech', 1, engine.room.tiles, [], { x: p.x + 30, y: p.y }, 0);
      l.leechVictimId = p.id;
      l.leechDrankBy = { [p.id]: 25.5 };
      const [roundL] = unpackMobs(packMobs([l], now, engine.players), new Map(), now, engine.players);
      assert.equal(roundL.leechVictimId, p.id, 'leech victim must round-trip by slot');
      assert.ok(Math.abs((roundL.leechDrankBy?.[p.id] ?? 0) - 25.5) < 0.2, 'drank amount must round-trip');
    }
  }

  // ---- Round 15: finds (chests, altars, risky shrines) ----
  {
    const { findSpot } = await load('/src/game/engine/missionRun.ts');
    const { RUN_RELIC_POOL } = await load('/src/game/upgrades.ts');
    const pushFind = (engine, kind, dx, cost) => {
      const f = { id: 900 + Math.floor(Math.random() * 1e6), kind, x: engine.player.x + dx, y: engine.player.y, progress: 0, ...(cost !== undefined ? { cost } : {}) };
      (engine.room.mission.finds ??= []).push(f);
      return f;
    };
    // Move the hero to a real floor tile at least `dist` from a point (teleporting into a wall snaps back).
    const moveHeroFar = (engine, from, dist) => {
      const p = engine.player;
      for (let r = 4; r < engine.room.rows - 4; r++) {
        for (let c = 4; c < engine.room.cols - 4; c++) {
          if (engine.room.tiles[r]?.[c] !== 'floor') continue;
          const x = c * 16 + 8;
          const y = r * 16 + 8;
          if (Math.hypot(x - from.x, y - from.y) >= dist) {
            p.x = x;
            p.y = y;
            return;
          }
        }
      }
    };
    const relicStacks = (p) => Object.entries(p.relics).reduce((a, [, v]) => a + v, 0);

    // Chest: charged only by a hero who can pay; pays exactly once; stepping off resets.
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      const chest = pushFind(engine, 'chest', 10, 30);
      p.gold = 0;
      tick(engine, 60);
      assert.equal(chest.progress, 0, 'poor hero cannot charge a chest');
      assert.ok(!chest.taken);
      p.gold = 100;
      tick(engine, 20);
      assert.ok(chest.progress > 0, 'chest charges while a paying hero stands on it');
      const bx = p.x, by = p.y;
      moveHeroFar(engine, chest, 300);
      tick(engine, 5);
      assert.equal(chest.progress, 0, 'stepping off resets the chest');
      p.x = bx; p.y = by;
      const stacks0 = relicStacks(p);
      tick(engine, 50);
      assert.ok(chest.taken, 'chest opens after 0.6s of paying channel');
      assert.equal(p.gold, 70, 'exact gold paid');
      assert.equal(relicStacks(p), stacks0 + 1, 'one relic granted');
      tick(engine, 60);
      assert.equal(p.gold, 70, 'chest pays exactly once');
      assert.equal(relicStacks(p), stacks0 + 1, 'relic granted exactly once');
    }
    // No relic left: free heal instead.
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      for (const id of RUN_RELIC_POOL) p.relics[id] = 3;
      p.hp = 10;
      p.gold = 100;
      const chest = pushFind(engine, 'chest', 10, 30);
      for (let i = 0; i < 50; i++) { p.invulnTimer = 1; engine.update(1 / 60); }
      assert.ok(chest.taken, 'chest opens when no relic remains');
      assert.equal(p.hp, 40, 'heals 30 instead of a relic');
      assert.equal(p.gold, 100, 'a no-relic chest is free');
    }
    // Free chest works with 0 gold too, and a poor hero never blocks a rich one (co-op payer).
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      for (const id of RUN_RELIC_POOL) p.relics[id] = 3;
      p.hp = 10;
      p.gold = 0;
      let chestDenied = 0;
      engine.emitSfx = (name) => { if (name === 'chestDenied') chestDenied++; };
      const chest = pushFind(engine, 'chest', 10, 30);
      for (let i = 0; i < 50; i++) { p.invulnTimer = 1; engine.update(1 / 60); }
      assert.ok(chest.taken && p.hp === 40 && p.gold === 0, 'free chest heals even with 0 gold');
      assert.equal(chestDenied, 0, 'a free chest never knocks chestDenied');
    }
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      const { createInitialPlayer } = await load('/src/game/engine/helpers.ts');
      const { runGearFor } = await load('/src/game/gear.ts');
      const p2 = createInitialPlayer('p2', 1, 'P2', 'wand', 0, runGearFor());
      p2.lawIgnored = true;
      p2.viralAuto = false;
      p2.x = p.x + 10;
      p2.y = p.y;
      p2.gold = 100;
      engine.players.push(p2);
      p.gold = 0; // poor hero first in the list must not block the rich one
      const chest = pushFind(engine, 'chest', 10, 30);
      tick(engine, 50);
      assert.ok(chest.taken, 'rich second hero channels the chest past the poor first hero');
      assert.equal(p2.gold, 70, 'the payer pays');
      assert.equal(p.gold, 0, 'the poor hero pays nothing');
    }
    // If the payer changes mid-channel, progress resets for the new payer.
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      const { createInitialPlayer } = await load('/src/game/engine/helpers.ts');
      const { runGearFor } = await load('/src/game/gear.ts');
      const p2 = createInitialPlayer('p2', 1, 'P2', 'wand', 0, runGearFor());
      p2.lawIgnored = true;
      p2.viralAuto = false;
      p2.gold = 100;
      p2.x = p.x + 500;
      p2.y = p.y;
      engine.players.push(p2);
      p.gold = 100;
      const chest = pushFind(engine, 'chest', 10, 30);
      tick(engine, 18);
      const before = chest.progress;
      assert.ok(before > 0.4 && before < 0.6, `first payer half-charges (${before})`);
      moveHeroFar(engine, chest, 300);
      p2.x = chest.x;
      p2.y = chest.y;
      tick(engine, 1);
      assert.ok(chest.progress > 0 && chest.progress < before * 0.5, `payer change resets progress (${before} -> ${chest.progress})`);
      tick(engine, 50);
      assert.ok(chest.taken, 'second payer finishes after restarting the channel');
      assert.equal(p2.gold, 70, 'second payer pays');
      assert.equal(p.gold, 100, 'first payer pays nothing once replaced');
    }

    // Altar: surges once at start and once at half, drains empty, pays once at full.
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      const altar = pushFind(engine, 'altar', 20);
      let surgeAtStart = 0;
      let surgeAtHalf = 0;
      let prevN = engine.enemies.length;
      let started = false;
      let halved = false;
      for (let i = 0; i < 60 * 14 && !altar.taken; i++) {
        if (altar.progress > 0.95) {
          p.hp = 10; // no tick() here: it would refill HP before the heal lands
          p.invulnTimer = 1;
          engine.update(1 / 60);
        } else {
          tick(engine, 1);
        }
        const n = engine.enemies.length;
        if (!started && altar.progress > 0) { started = true; surgeAtStart = n - prevN; }
        if (!halved && altar.progress >= 0.5) { halved = true; surgeAtHalf = n - prevN; }
        prevN = n;
      }
      assert.ok(started, 'altar began charging');
      assert.ok(surgeAtStart >= 5, `first surge spawns a ring (${surgeAtStart})`);
      assert.ok(halved && surgeAtHalf >= 5, `half surge spawns a ring (${surgeAtHalf})`);
      assert.ok(altar.taken, 'altar fills in 12s');
      assert.ok(p.hp >= 40, `altar heals 40% (hp ${p.hp})`);
      assert.ok(p.draftChoices.length > 0 || p.pickQueue.length > 0, 'altar grants a pick');
      engine.pickUpgradeByIndex?.(0);
      if (p.draftChoices.length) engine.pickUpgrade(0);
      tick(engine, 90);
      assert.equal(p.pickQueue.length, 0, 'altar reward paid exactly once');
    }
    // Altar drains at half speed when left.
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      const altar = pushFind(engine, 'altar', 20);
      tick(engine, 360); // ~6s inside: halfway
      const half = altar.progress;
      assert.ok(half > 0.4 && half < 0.6, `altar half-charged (${half})`);
      moveHeroFar(engine, altar, 400);
      tick(engine, 120); // 2s empty: drains 2/24
      assert.ok(altar.progress < half - 0.05, `altar drains when left (${half} -> ${altar.progress})`);
    }

    // Shrine: curse effects on, off at 40s, pays once; a dead run pays nothing; caps hold.
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      const shrine = pushFind(engine, 'shrine', 10);
      tick(engine, 100);
      assert.ok(shrine.taken, 'shrine taken after 1.5s channel');
      const { damagePlayer: dp } = await load('/src/game/engine/combat.ts');
      const dummySrc = engine.enemies[0];
      p.invulnTimer = 0;
      const hp0 = p.hp;
      dp(engine, p, 10, p.x, p.y, { category: 'melee', name: 'Test', sourceEnemy: dummySrc });
      const lostCursed = hp0 - p.hp;
      assert.ok(engine.room.mission.curseEndsAt !== undefined, 'curse running');
      const left = engine.room.mission.curseEndsAt - p.runTime;
      assert.ok(left > 37 && left <= 40, `curse lasts 40s (left ${left})`);
      engine.room.mission.curseEndsAt = p.runTime - 1;
      tick(engine, 2);
      assert.equal(engine.room.mission.curseEndsAt, undefined, 'curse lifts at 40s');
      assert.ok(p.draftChoices.length > 0 || p.pickQueue.length > 0, 'survived curse grants a pick');
      if (p.draftChoices.length) engine.pickUpgrade(0);
      tick(engine, 120);
      assert.equal(p.pickQueue.length, 0, 'curse reward paid exactly once');
      // Damage multiplier while cursed (same hit, before/after).
      const e2 = newEngine();
      const p2 = e2.player;
      p2.viralAuto = false;
      const src = engine.enemies[0];
      p2.invulnTimer = 0;
      const h0 = p2.hp;
      dp(e2, p2, 20, p2.x, p2.y, { category: 'melee', name: 'Test', sourceEnemy: src });
      const plain = h0 - p2.hp;
      e2.room.mission.curseEndsAt = p2.runTime + 30;
      p2.invulnTimer = 0;
      p2.hp = p2.maxHp;
      dp(e2, p2, 20, p2.x, p2.y, { category: 'melee', name: 'Test', sourceEnemy: src });
      const cursed = p2.maxHp - p2.hp;
      assert.ok(cursed >= plain * 1.15 && cursed <= plain * 1.4 + 1, `curse multiplies damage x1.25 (${plain} -> ${cursed})`);
    }
    {
      // Dead run pays nothing.
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      engine.room.mission.curseEndsAt = p.runTime + 30;
      p.selfRevives = 0;
      p.invulnTimer = 0;
      p.hp = 5;
      const { damagePlayer: dp } = await load('/src/game/engine/combat.ts');
      dp(engine, p, 9999, p.x, p.y, { category: 'melee', name: 'Test Blow' });
      tick(engine, 30);
      assert.equal(engine.mode, 'gameover');
      assert.equal(p.pickQueue.length, 0, 'a dead run pays no curse reward');
      assert.equal(p.draftChoices.length, 0);
    }

    // Schedules: chest cadence, no flood at ?at=600, 11:30 (690s) clears altars/shrines only.
    {
      const engine = newEngine();
      const p = engine.player;
      p.viralAuto = false;
      p.runTime = 44;
      tick(engine, 2);
      assert.ok(!(engine.room.mission.finds ?? []).some((f) => f.kind === 'chest'), 'no chest before 0:45');
      p.runTime = 45;
      let chest = null;
      for (let i = 0; i < 600 && !chest; i++) {
        tick(engine, 1);
        chest = (engine.room.mission.finds ?? []).find((f) => f.kind === 'chest');
      }
      assert.ok(chest, 'first chest spawns at 0:45');
      // ?at=600 does not flood missed finds.
      const late = newEngine();
      late.applyAtLink(600);
      tick(late, 120);
      const lateFinds = late.room.mission.finds ?? [];
      assert.ok(lateFinds.length <= 1, `at=600 must not flood missed finds (${lateFinds.length})`);
      // 11:30 (690s): untaken altar/shrine vanish, chest stays, running curse keeps its full time.
      const e3 = newEngine();
      const p3 = e3.player;
      p3.viralAuto = false;
      e3.room.mission.finds = [
        { id: 1, kind: 'altar', x: p3.x + 100, y: p3.y, progress: 0.3 },
        { id: 2, kind: 'shrine', x: p3.x + 200, y: p3.y, progress: 0 },
        { id: 3, kind: 'chest', x: p3.x + 300, y: p3.y, progress: 0, cost: 30 },
      ];
      e3.room.mission.curseEndsAt = 725;
      p3.runTime = 689;
      tick(e3, 2);
      let kinds = (e3.room.mission.finds ?? []).map((f) => f.kind);
      assert.ok(kinds.includes('altar') && kinds.includes('shrine'), 'altars/shrines still there at 689');
      p3.runTime = 690;
      tick(e3, 10);
      kinds = (e3.room.mission.finds ?? []).map((f) => f.kind);
      assert.ok(!kinds.includes('altar') && !kinds.includes('shrine'), '11:30 (690) clears altars and shrines');
      assert.ok(kinds.includes('chest'), 'chests stay at 11:30');
      assert.equal(e3.room.mission.curseEndsAt, 725, 'a running curse does NOT finish at 11:30');
      // It runs its full time through the Warden fight and pays at expiry (725 < fight end).
      p3.runTime = 720;
      tick(e3, 10);
      assert.ok(e3.enemies.some((e) => e.isWarden), 'Warden has risen');
      assert.equal(e3.room.mission.curseEndsAt, 725, 'curse still running during the Warden fight');
      p3.runTime = 726;
      tick(e3, 5);
      assert.equal(e3.room.mission.curseEndsAt, undefined, 'curse pays at its own 40s expiry');
      assert.ok(p3.draftChoices.length > 0 || p3.pickQueue.length > 0, 'expired curse pays during the fight');
      // Warden dies first: the running curse pays at that moment, once.
      const e4 = newEngine();
      const p4 = e4.player;
      p4.viralAuto = false;
      p4.runTime = 719;
      tick(e4, 2);
      e4.room.mission.curseEndsAt = 730;
      p4.draftChoices = [];
      p4.pickQueue = [];
      p4.runTime = 720;
      tick(e4, 3);
      const warden4 = e4.enemies.find((e) => e.isWarden);
      assert.ok(warden4, 'Warden present for curse-at-kill test');
      assert.equal(e4.room.mission.curseEndsAt, 730, 'curse still running when the Warden rises');
      warden4.hp = 1;
      damageEnemy(e4, warden4, 1e9, 0, 0, false, p4);
      tick(e4, 2);
      assert.equal(e4.mode, 'victory');
      assert.equal(e4.room.mission.curseEndsAt, undefined, 'curse settled when the Warden fell');
      assert.ok(p4.draftChoices.length > 0 || p4.pickQueue.length > 0, 'curse pays at the Warden kill');
    }

    // Placement quality over 200 random hero spots.
    {
      const engine = newEngine();
      const p = engine.player;
      let placed = 0;
      const floorTiles = [];
      for (let r = 2; r < engine.room.rows - 2; r++) for (let c = 2; c < engine.room.cols - 2; c++) if (engine.room.tiles[r]?.[c] === 'floor') floorTiles.push([c, r]);
      for (let i = 0; i < 200; i++) {
        const [hc, hr] = floorTiles[Math.floor(Math.random() * floorTiles.length)];
        p.x = hc * 16 + 8;
        p.y = hr * 16 + 8;
        engine.room.mission.finds = [{ id: 1, kind: 'chest', x: p.x + 300, y: p.y, progress: 0 }];
        const spot = findSpot(engine);
        if (!spot) continue;
        placed++;
        const d = Math.hypot(spot.x - p.x, spot.y - p.y);
        assert.ok(d >= 250 && d <= 450, `find placement distance ${Math.round(d)}`);
        assert.equal(engine.room.tiles[Math.floor(spot.y / 16)]?.[Math.floor(spot.x / 16)], 'floor');
        assert.ok(Math.hypot(spot.x - (p.x + 300), spot.y - p.y) >= 150, 'finds never stack');
      }
      assert.ok(placed >= 150, `placement usually succeeds (${placed}/200)`);
    }

    // Hunt/Descent spawn none; a new run starts clean.
    for (const kind of ['hunt', 'descent']) {
      const engine = new GameEngine(silent);
      engine.selectedMission = { kind, place: 1 };
      engine.startNewRun();
      engine.player.runTime = 700;
      for (let i = 0; i < 120; i++) {
        engine.player.hp = engine.player.maxHp;
        engine.player.invulnTimer = 1;
        engine.update(1 / 60);
      }
      assert.ok(!(engine.room.mission?.finds?.length > 0), `${kind} must spawn no finds`);
    }
    {
      const engine = newEngine();
      const p = engine.player;
      engine.room.mission.finds = [{ id: 5, kind: 'chest', x: p.x, y: p.y, progress: 0 }];
      engine.room.mission.curseEndsAt = p.runTime + 30;
      engine.startNewRun();
      assert.ok(!(engine.room.mission.finds?.length > 0), 'new run starts with no finds');
      assert.equal(engine.room.mission.curseEndsAt, undefined, 'new run starts with no curse');
    }

    // Co-op round trip: finds and curse timer survive the snapshot.
    {
      const host = newEngine();
      const p = host.player;
      host.room.mission.finds = [
        { id: 7, kind: 'chest', x: p.x + 100, y: p.y, progress: 0.5, cost: 45 },
        { id: 8, kind: 'altar', x: p.x + 200, y: p.y, progress: 0.25 },
        { id: 9, kind: 'shrine', x: p.x + 300, y: p.y, progress: 0, taken: true },
      ];
      host.room.mission.curseEndsAt = p.runTime + 23;
      const { buildSnapshotFor } = await load('/src/game/engine/coopSync.ts');
      const snap = buildSnapshotFor(host, p, null);
      assert.deepEqual(snap.finds, host.room.mission.finds, 'snapshot carries every find field');
      assert.equal(snap.curseEndsAt, host.room.mission.curseEndsAt);
      const guest = newEngine();
      guest.hostRoomVersion = snap.roomVersion;
      const { applySnapshotToHost } = await load('/src/game/engine/coopSync.ts');
      applySnapshotToHost(guest, snap);
      assert.deepEqual(guest.room.mission.finds, host.room.mission.finds, 'guest rebuilds finds');
      assert.equal(guest.room.mission.curseEndsAt, host.room.mission.curseEndsAt, 'guest rebuilds curse timer');
    }
  }

  console.log('All Last Stand world (Part 1 + Part 2 + 13.1 + R14 + 14.1 + R15) checks passed.');
} finally {
  await server.close();
}
process.exit();
