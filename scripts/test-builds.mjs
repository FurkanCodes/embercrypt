/**
 * Last Stand run-builds suite (Round 10): caps and draft composition over simulated runs,
 * hub loadout untouched by run gear, Release numbers unchanged, Space never casts slot 0.
 * Usage: npm run test:builds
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
  const { createInitialPlayer } = await load('/src/game/engine/helpers.ts');
  const { runGearFor } = await load('/src/game/gear.ts');
  const { gearFor } = await load('/src/game/stash.ts');
  const { rollUpgradeChoices, getUpgradeById, RUN_RELIC_POOL, RUN_SKILL_POOL_MAGE } = await load('/src/game/upgrades.ts');
  const { grantRelic } = await load('/src/game/engine/progression.ts');
  const { triggerFlareNova } = await load('/src/game/engine/combat.ts');
  const { createEnemy } = await load('/src/game/rooms.ts');
  const { boostFor, getSkill } = await load('/src/game/skills/index.ts');

  const silent = new Proxy({}, { get: () => () => undefined });
  const rng = (seed) => { let s = seed >>> 0; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
  const freshRunPlayer = () => {
    const p = createInitialPlayer('p1', 0, 'P1', 'wand', 0, runGearFor());
    p.lawIgnored = true;
    p.relicPower = 2.5;
    return p;
  };
  const rankOf = (p, id) => p.relics[`skill:${id}`] ?? 0;
  const anySkillAvailable = (p) => {
    const learned = p.gear.skills.filter(Boolean);
    const auras = learned.filter((id) => getSkill(id)?.kind === 'aura').length;
    return RUN_SKILL_POOL_MAGE.some((id) => {
      if (rankOf(p, id) >= 5) return false;
      if (learned.includes(id)) return true;
      return learned.length < 4 && !(getSkill(id)?.kind === 'aura' && auras >= 2);
    });
  };

  // Hub loadout must survive a whole simulated run untouched.
  const hubBefore = JSON.stringify(gearFor('wand'));
  assert.equal(gearFor('wand').skills.filter(Boolean).length, 4, 'hub loadout starts with four skills');

  // 1000 simulated 30-pick runs: composition + caps hold on every single draft.
  for (let run = 0; run < 1000; run++) {
    rng(run * 97 + 3);
    const p = freshRunPlayer();
    for (let pick = 0; pick < 30; pick++) {
      const learned = p.gear.skills.filter(Boolean);
      const offers = rollUpgradeChoices(p, 3, false);
      // Near exhaustion fewer than three distinct cards can legitimately remain; early picks always offer three.
      assert.ok(pick < 22 ? offers.length === 3 : offers.length >= 1, `run ${run} pick ${pick}: pool must not run dry this early`);
      if (learned.length < 2) assert.ok(offers.filter((o) => o.id.startsWith('skill:')).length >= 2, `run ${run} pick ${pick}: under two skills, at least two skill cards`);
      assert.equal(new Set(offers.map((o) => o.id)).size, offers.length, `run ${run} pick ${pick}: cards must differ`);
      for (const o of offers) assert.ok(getUpgradeById(o.id), `offer ${o.id} must resolve via getUpgradeById`);
      const skillOffers = offers.filter((o) => o.id.startsWith('skill:'));
      if (learned.length < 2) assert.ok(skillOffers.length >= 2, `run ${run} pick ${pick}: under two skills, at least two skill cards`);
      else if (anySkillAvailable(p)) assert.ok(skillOffers.length >= 1, `run ${run} pick ${pick}: at least one skill card while any can be taken`);
      const auraCount = learned.filter((id) => getSkill(id)?.kind === 'aura').length;
      for (const o of skillOffers) {
        const sid = o.id.slice('skill:'.length);
        if (!learned.includes(sid) && getSkill(sid)?.kind === 'aura') {
          assert.ok(auraCount < 2, `run ${run}: third aura offered`);
        }
        assert.ok(rankOf(p, sid) < 5, `run ${run}: maxed skill offered`);
      }
      const relicOffers = offers.filter((o) => RUN_RELIC_POOL.includes(o.id));
      for (const o of relicOffers) assert.ok((p.relics[o.id] ?? 0) < 3, `run ${run}: maxed relic offered`);

      grantRelic(p, offers[Math.floor(Math.random() * offers.length)]);
      assert.ok(p.gear.skills.filter(Boolean).length <= 4, `run ${run}: more than four skills`);
      const distinctRelics = RUN_RELIC_POOL.filter((id) => (p.relics[id] ?? 0) > 0).length;
      assert.ok(distinctRelics <= 4, `run ${run}: more than four different relics`);
      for (const id of RUN_RELIC_POOL) assert.ok((p.relics[id] ?? 0) <= 3, `run ${run}: relic ${id} rank above 3`);
      for (const id of RUN_SKILL_POOL_MAGE) assert.ok(rankOf(p, id) <= 5, `run ${run}: skill ${id} rank above 5`);
    }
  }
  assert.equal(JSON.stringify(gearFor('wand')), hubBefore, 'hub loadout changed by a simulated run');

  // Caps corner states: full house offers only rank-ups; nothing-left offers nothing.
  {
    const p = freshRunPlayer();
    p.gear.skills = ['fireball', 'pyre_pillar', 'cinder_well', 'cinder_aura'];
    for (const id of p.gear.skills) p.relics[`skill:${id}`] = 1;
    for (const id of RUN_RELIC_POOL.slice(0, 4)) p.relics[id] = 3;
    const offers = rollUpgradeChoices(p, 3, false);
    assert.ok(offers.every((o) => o.id.startsWith('skill:')), 'four skills + four relics: only upgrades left');
    for (const id of p.gear.skills) p.relics[`skill:${id}`] = 5;
    assert.deepEqual(rollUpgradeChoices(p, 3, false), [], 'nothing left: no offers (heal fallback upstream)');
  }

  // Release numbers are the pre-Round-10 numbers: full bar = 260 radius, 265 damage from starter stats.
  {
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    const p = engine.player;
    assert.deepEqual(p.gear.skills, ['', '', '', ''], 'survive run starts with empty slots');
    const dummy = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 30, y: p.y }, 0);
    dummy.state = 'chase';
    dummy.hp = dummy.maxHp = 10000;
    engine.enemies = [dummy];
    p.heat = 100;
    const ringsBefore = engine.flareRings.length;
    triggerFlareNova(engine, p, boostFor(p, 0));
    assert.equal(engine.flareRings[ringsBefore]?.maxRadius, 260, 'full-bar Release radius unchanged');
    assert.equal(dummy.hp, 10000 - 265, 'full-bar Release damage unchanged from starter stats');
  }

  // Space/RMB bit never casts slot 0 in Last Stand: empty, equipped, burnt out, or cooling.
  {
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    const p = engine.player;
    p.gear.skills[0] = 'fireball';
    const dummy = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 40, y: p.y }, 0);
    engine.enemies = [dummy]; // stays 'spawning': no auto-cast noise in this check
    p.heat = 0;
    engine.input.casts = 1;
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(p.cooldowns[0], 0, 'Space at 0 Heat must not cast slot 0');
    p.burntOut = true;
    p.heat = 100;
    engine.input.casts = 1;
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(p.cooldowns[0], 0, 'Space during Burnout cools down, never casts slot 0');
    assert.ok(p.heat < 5, 'Burnout press cooled Heat to zero');
  }

  console.log('All Last Stand run-build checks passed.');
} finally {
  await server.close();
}
process.exit();
