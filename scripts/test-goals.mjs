/**
 * Round 16 suite: Last Stand goals (fire once, save forever), migration from v11 (twice),
 * locked skills/relics/heroes never offered, Ember Dust boosts in Last Stand only,
 * nearest-goal pick, and co-op goal saving on each player's own machine.
 * Usage: npm run test:goals
 */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let active = new Map();
const freshStore = () => {
  active = new Map();
  return active;
};
globalThis.localStorage = {
  getItem: (k) => active.get(k) ?? null,
  setItem: (k, v) => active.set(k, String(v)),
  removeItem: (k) => active.delete(k),
  clear: () => active.clear(),
};

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const load = (p) => server.ssrLoadModule(p);
  await load('/src/game/skills/index.ts');
  const { GOALS, LS_BOOSTS } = await load('/src/game/balance.ts');
  const { completedGoalIds, emptyGoalStats, goalById, lsHeroOpen, lsRelicOpen, lsSkillOpen, nearestGoal, normalizeLsBoosts, validateGoalIds } = await load('/src/game/goals.ts');
  const { STASH_VERSION, buyLsBoost, getLsState, getMaterials, migrateStash, recordGoalStats, recordGoalsCompleted } = await load('/src/game/stash.ts');
  const { createInitialPlayer } = await load('/src/game/engine/helpers.ts');
  const { runGearFor } = await load('/src/game/gear.ts');
  const { GameEngine } = await load('/src/game/engine/GameEngine.ts');
  const { getUpgradeById, rollRunRelicChoices, rollUpgradeChoices, runEvolutionReady, RUN_RELIC_POOL } = await load('/src/game/upgrades.ts');
  const { damageEnemy, damagePlayer, triggerFlareNova } = await load('/src/game/engine/combat.ts');
  const { completeCurse } = await load('/src/game/engine/missionRun.ts');
  const { boostFor } = await load('/src/game/skills/index.ts');
  const { createEnemy } = await load('/src/game/rooms.ts');
  const { packMember, unpackMember } = await load('/src/game/engine/coopCodec.ts');
  const { grantRelic } = await load('/src/game/engine/progression.ts');

  const silent = new Proxy({}, { get: () => () => undefined });
  const rng = (seed) => {
    let s = seed >>> 0;
    Math.random = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };
  const newEngine = () => {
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
  const stashGoals = () => getLsState().goals;
  const assertGoalOnce = (engine, id) => {
    tick(engine, 3);
    assert.equal(engine.player.goalsDoneThisRun.filter((g) => g === id).length, 1, `${id} recorded once this run`);
    assert.equal(stashGoals().filter((g) => g === id).length, 1, `${id} saved once`);
  };

  // 0. Migration from v11, twice: defaults in, no double compensation, legacy modes stay open.
  {
    assert.equal(STASH_VERSION, 12);
    const v11 = { version: 11, items: {}, materials: { dust: 10 }, shards: 5, modeWins: { hunt: 1 } };
    const once = migrateStash(v11);
    const twice = migrateStash(once);
    assert.equal(once.version, 12);
    assert.deepEqual(twice.goals, [], 'migration adds no goals');
    assert.deepEqual(twice.lsBoosts, {}, 'migration adds no boosts');
    assert.equal(twice.materials.dust, once.materials.dust, 'second migration pays nothing again');
    assert.equal(once.modeWins.hunt, 1, 'legacy hunt progress kept');
    assert.deepEqual(validateGoalIds(['survive_3m', 'bogus', 'survive_3m']), ['survive_3m']);
    assert.deepEqual(normalizeLsBoosts({ vigour: 9, bogus: 2, light_step: 1 }), { vigour: 3, light_step: 1 });

    freshStore();
    active.set('embercrypt_stash', JSON.stringify(v11));
    const state = getLsState();
    assert.equal(state.modesOpen, true, 'a save with hunt progress keeps Boss Hunt open');
    assert.deepEqual(state.goals, [], 'but Last Stand goals start empty');
    assert.equal(lsHeroOpen('scattergun', state.goals), false, 'hero locks apply to every save');
    assert.equal(lsHeroOpen('lance', state.goals), false);
    assert.equal(lsHeroOpen('wand', state.goals), true);
  }

  // 1. Every goal fires once from its stats, and recording twice is a no-op the second time.
  {
    for (const goal of GOALS) {
      freshStore();
      const stats = emptyGoalStats();
      stats[goal.metric] = goal.target;
      assert.ok(completedGoalIds(stats).includes(goal.id), `${goal.id} completes at its target`);
      const marked = recordGoalStats(stats);
      assert.ok(marked.includes(goal.id), `${goal.id} newly recorded`);
      assert.deepEqual(recordGoalStats(stats).filter((id) => id === goal.id), [], `${goal.id} does not fire twice`);
      assert.equal(stashGoals().filter((g) => g === goal.id).length, 1);
    }
    assert.deepEqual(recordGoalsCompleted(['nope']), []);
  }

  // 2. Locked skills/relics/heroes are never offered; opening goals lets them appear.
  {
    freshStore();
    const lockedSkills = ['skill:cinder_well', 'skill:rime_aura', 'skill:zeal_aura'];
    const lockedRelics = ['ember_pierce', 'furnace_heart', 'vampiric_sigil'];
    const mkPlayer = (doneIds) => {
      const p = createInitialPlayer('p1', 0, 'P1', 'wand', 0, runGearFor(), { mission: 'survive', lsGoals: doneIds, lsBoosts: {} });
      p.lawIgnored = true;
      p.relicPower = 2.5;
      return p;
    };
    rng(777);
    const p = mkPlayer([]);
    for (let i = 0; i < 300; i++) {
      for (const card of rollUpgradeChoices(p, 3, false)) {
        assert.ok(!lockedSkills.includes(card.id), `locked skill offered: ${card.id}`);
        assert.ok(!lockedRelics.includes(card.id), `locked relic offered: ${card.id}`);
      }
      for (const card of rollRunRelicChoices(p, 12)) assert.ok(!lockedRelics.includes(card.id), `locked relic in shrine offers: ${card.id}`);
    }
    // A locked skill's evolution relic may drop, but the evolution itself is never ready or offered.
    p.relics['skill:cinder_well'] = 4;
    p.relics['homing_wisps'] = 1;
    assert.ok(!runEvolutionReady(p).some((r) => r.skillId === 'cinder_well'), 'locked skill evolution must not be ready');
    for (let i = 0; i < 100; i++) {
      assert.ok(rollUpgradeChoices(p, 3, false).every((c) => c.id !== 'evo:singularity:cinder_well'), 'locked evolution offered');
    }
    // With their goals done, the same items appear.
    const allDone = GOALS.map((g) => g.id);
    const veteran = mkPlayer(allDone);
    const seen = new Set();
    for (let i = 0; i < 400; i++) {
      for (const card of rollUpgradeChoices(veteran, 3, false)) seen.add(card.id);
      for (const card of rollRunRelicChoices(veteran, 12)) seen.add(card.id);
    }
    for (const id of [...lockedSkills, ...lockedRelics]) assert.ok(seen.has(id), `unlocked item never offered: ${id}`);
    assert.ok(lsSkillOpen('rime_aura', ['survive_3m']) && !lsSkillOpen('rime_aura', []));
    assert.ok(lsRelicOpen('vampiric_sigil', ['curse_survived']) && !lsRelicOpen('vampiric_sigil', []));
  }

  // 3. Nearest goal: most progress wins, ties keep table order.
  {
    const at = (patch) => ({ ...emptyGoalStats(), ...patch });
    assert.equal(nearestGoal(at({ time: 372 }), ['survive_3m']).goal.id, 'survive_8m', '6:12 of 8:00 is nearest');
    assert.equal(nearestGoal(at({ time: 100, bestReleaseKills: 25 }), []).goal.id, 'survive_3m', '100/180 beats 25/50');
    assert.equal(nearestGoal(at({ time: 60, bestReleaseKills: 25 }), []).goal.id, 'release_50', '25/50 beats 60/180');
    assert.equal(nearestGoal(at({}), ['survive_3m']).goal.id, 'release_50', 'zero-progress tie goes to the next goal in order');
    assert.equal(nearestGoal(at({}), GOALS.map((g) => g.id)), undefined, 'all done: no nearest goal');
    assert.equal(goalById('survive_8m').label, 'Survive 8:00');
  }

  // 4. Boosts: Last Stand only, sized as tabled; bought with dust; XP boost actually pays XP.
  {
    freshStore();
    const plain = createInitialPlayer('p1', 0, 'P1', 'wand', 0, runGearFor(), { lsBoosts: { vigour: 3, quick_learner: 2, light_step: 2, second_choice: 2, steady_flame: 2 } });
    assert.equal(plain.maxHp, 80, 'no mission: boosts do not apply');
    assert.equal(plain.rerolls, 1);
    assert.equal(plain.stats.xpMult, 1);
    const boosted = createInitialPlayer('p1', 0, 'P1', 'wand', 0, runGearFor(), {
      mission: 'survive',
      lsBoosts: { vigour: 3, quick_learner: 2, light_step: 2, second_choice: 2, steady_flame: 2 },
    });
    assert.equal(boosted.maxHp, 104, 'Vigour 3: +24 max health');
    assert.equal(boosted.hp, 104);
    assert.ok(Math.abs(boosted.stats.xpMult - 1.1) < 1e-9, 'Quick Learner 2: +10% XP');
    assert.ok(Math.abs(boosted.stats.moveSpeed - 98 * 1.08) < 1e-9, 'Light Step 2: +8% speed');
    assert.equal(boosted.rerolls, 3, 'Second Choice 2: +2 rerolls');
    assert.ok(Math.abs(boosted.stats.heatCoolRate - plain.stats.heatCoolRate * 0.8) < 1e-9, 'Steady Flame 2: drains 20% slower than the same hero unboosted');

    freshStore();
    active.set('embercrypt_stash', JSON.stringify({ version: 12, items: {}, materials: { dust: 100 } }));
    assert.equal(buyLsBoost('vigour'), true, 'first rank costs 30');
    assert.equal(getMaterials().dust, 70);
    assert.equal(getLsState().lsBoosts.vigour, 1);
    assert.equal(buyLsBoost('vigour'), true, 'second rank costs 60');
    assert.equal(getMaterials().dust, 10);
    assert.equal(buyLsBoost('vigour'), false, 'third rank is unaffordable at 10 dust');
    assert.equal(buyLsBoost('light_step'), false, 'cannot overspend dust');
    assert.equal(LS_BOOSTS.vigour.costs.join(','), '30,60,100');

    freshStore();
    const engine = newEngine();
    const p = engine.player;
    p.stats.xpMult = 2;
    engine.spawnPickup('xp', p.x, p.y, 10);
    tick(engine, 2);
    assert.equal(engine.partyXp, 20, 'xpMult doubles picked-up XP');
  }

  // 5. Each goal fires in a real run, once: time, Release, mini-boss, chests, evolution, curse, 8:00, Warden.
  {
    // Survive 3:00.
    freshStore();
    let engine = newEngine();
    let p = engine.player;
    p.runTime = 180;
    tick(engine, 3);
    assert.equal(p.goalStats.time, 180);
    assertGoalOnce(engine, 'survive_3m');
    assert.ok(engine.bannerText.includes('Rime Aura opens'), `toast text: ${engine.bannerText}`);
  }
  {
    // One Release, 55 kills.
    freshStore();
    const engine = newEngine();
    const p = engine.player;
    p.heat = 100;
    for (let i = 0; i < 55; i++) {
      const x = p.x + Math.cos(i) * 120;
      const y = p.y + Math.sin(i) * 120;
      const d = createEnemy('mini_slime', 1, engine.room.tiles, [], { x, y }, 0);
      assert.ok(d, 'dummy slime created');
      d.hp = 1;
      d.state = 'chase';
      engine.enemies.push(d);
    }
    triggerFlareNova(engine, p, boostFor(p, 0));
    assert.ok(p.goalStats.bestReleaseKills >= 50, `one Release killed ${p.goalStats.bestReleaseKills}`);
    assertGoalOnce(engine, 'release_50');
  }
  {
    // First mini-boss.
    freshStore();
    const engine = newEngine();
    const p = engine.player;
    const boss = createEnemy('slime', 1, engine.room.tiles, [], { x: p.x + 40, y: p.y }, 0);
    assert.ok(boss);
    boss.hp = 1;
    boss.miniBoss = 'king_slime';
    boss.champion = true;
    boss.elite = true;
    boss.state = 'chase';
    engine.enemies.push(boss);
    damageEnemy(engine, boss, 9999, 0, 0, false, p);
    assert.equal(p.goalStats.miniBossKills, 1);
    assertGoalOnce(engine, 'first_miniboss');
  }
  {
    // Three chests in one run.
    freshStore();
    const engine = newEngine();
    const p = engine.player;
    p.gold = 1000;
    for (let n = 0; n < 3; n++) {
      const chest = { id: 7000 + n, kind: 'chest', x: p.x + 10, y: p.y, progress: 0, cost: 30 };
      (engine.room.mission.finds ??= []).push(chest);
      tick(engine, 50);
      assert.ok(chest.taken, `chest ${n + 1} opened`);
    }
    assert.equal(p.goalStats.chestsOpened, 3);
    assertGoalOnce(engine, 'chests_3');
  }
  {
    // Evolve a skill.
    freshStore();
    const engine = newEngine();
    const p = engine.player;
    p.relics['skill:fireball'] = 4;
    p.relics['heavy_cinder'] = 1;
    grantRelic(p, getUpgradeById('evo:cataclysm:fireball'));
    assert.equal(p.goalStats.evolutions, 1);
    assertGoalOnce(engine, 'first_evolution');
  }
  {
    // Survive a curse.
    freshStore();
    const engine = newEngine();
    const p = engine.player;
    engine.room.mission.curseEndsAt = p.runTime + 30;
    completeCurse(engine);
    assert.equal(p.goalStats.cursesSurvived, 1);
    assertGoalOnce(engine, 'curse_survived');
  }
  {
    // Survive 8:00 opens the Marauder.
    freshStore();
    const engine = newEngine();
    const p = engine.player;
    p.runTime = 480;
    tick(engine, 3);
    assertGoalOnce(engine, 'survive_8m');
    assert.ok(lsHeroOpen('scattergun', stashGoals()), 'Ash Marauder open after 8:00');
    assert.equal(lsHeroOpen('lance', stashGoals()), false, 'Knight still locked');
  }
  {
    // Kill the Warden: victory, goal saved, modes and Knight open.
    freshStore();
    const engine = newEngine();
    const p = engine.player;
    p.runTime = 720;
    tick(engine, 3);
    const warden = engine.enemies.find((e) => e.isWarden);
    assert.ok(warden, 'Warden risen at 12:00');
    warden.hp = 1;
    damageEnemy(engine, warden, 1e9, 0, 0, false, p);
    tick(engine, 2);
    assert.equal(engine.mode, 'victory');
    assert.equal(p.goalStats.wardenKills, 1);
    assert.ok(stashGoals().includes('kill_warden'), 'Warden goal saved at the win');
    assert.ok(getLsState().modesOpen, 'Hunt and Descent open');
    assert.ok(lsHeroOpen('lance', stashGoals()), 'Solarian Knight open');
  }

  // 6. Restart after death is one call and fast; the run's starting record is snapshotted.
  {
    freshStore();
    const engine = newEngine();
    engine.records.bestSurviveSec = 100;
    engine.resetRunState?.();
    const p = engine.player;
    p.selfRevives = 0;
    p.hp = 5;
    p.invulnTimer = 0;
    damagePlayer(engine, p, 9999, p.x, p.y, { category: 'melee', name: 'Test Blow' });
    tick(engine, 5);
    assert.equal(engine.mode, 'gameover');
    const t0 = performance.now();
    engine.startViralLastStand();
    const took = performance.now() - t0;
    assert.equal(engine.mode, 'playing', 'restarted into a fresh run');
    assert.ok(took < 3000, `restart took ${Math.round(took)}ms (limit 3000ms)`);
    console.log(`restart after death: ${Math.round(took)}ms`);
  }

  // 7. Co-op: host counts a guest's stats; the guest's own game saves them on its own machine.
  {
    const hostStore = freshStore();
    const host = newEngine();
    const guestOnHost = createInitialPlayer('p2', 1, 'P2', 'wand', 0, runGearFor(), { mission: 'survive', lsBoosts: { vigour: 1 }, lsGoals: [] });
    guestOnHost.goalStats = { ...emptyGoalStats(), time: 185, chestsOpened: 3 };
    host.players.push(guestOnHost);

    const packed = packMember(guestOnHost);
    assert.equal(packed.goalStats.time, 185, 'goalStats ride the party snapshot');
    assert.equal(packed.lsBoosts.vigour, 1, 'boosts ride with the hero');
    assert.deepEqual(packed.lsDoneGoals, []);

    const guestStore = new Map();
    active = guestStore;
    const guest = new GameEngine(silent);
    guest.selectedMission = { kind: 'survive', place: 1 };
    guest.role = 'guest';
    guest.localPlayerId = 'p2';
    const local = createInitialPlayer('p2', 1, 'P2', 'wand', 0, runGearFor(), { mission: 'survive' });
    assert.equal(local.maxHp, 80, 'guest machine starts from its own (empty) boosts');
    unpackMember(packed, local);
    assert.equal(local.goalStats.chestsOpened, 3, 'guest rebuild keeps host-counted stats');
    assert.equal(local.lsBoosts.vigour, 1, 'guest rebuild keeps the hero’s boosts');
    guest.players = [local];
    guest.mode = 'playing';
    guest.takeFinds();
    assert.deepEqual(getLsState().goals.sort(), ['chests_3', 'survive_3m'], 'guest saves its own goals');
    active = hostStore;
    assert.deepEqual(getLsState().goals, [], 'host machine did not save the guest’s goals');
    guest.takeFinds(); // still guest machine below via the swap back
    active = guestStore;
    guest.takeFinds();
    assert.equal(getLsState().goals.filter((g) => g === 'chests_3').length, 1, 'guest goal saved once, not per frame');
  }

  console.log('All Round 16 goals/boosts checks passed.');
} finally {
  await server.close();
}
process.exit();
