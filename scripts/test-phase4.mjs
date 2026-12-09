/**
 * Phase 4 regression suite: Last Stand 3-min Warframe Checkpoints, Anti-AFK Extinction,
 * Overtime Champions & Branching Skill Evolutions.
 * Usage: node scripts/test-phase4.mjs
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
  const { LAST_STAND } = await load('/src/game/balance.ts');
  const { materialsFor } = await load('/src/game/materials.ts');
  const { SURVIVE_SEC } = await load('/src/game/missions.ts');
  const { readGear } = await load('/src/game/gear.ts');
  const { createInitialPlayer } = await load('/src/game/engine/helpers.ts');
  const { GameEngine } = await load('/src/game/engine/GameEngine.ts');
  const { updateMission, surviveScalingAt } = await load('/src/game/engine/missionRun.ts');
  const { onEnemyKilled } = await load('/src/game/engine/combat.ts');
  const { createEnemy } = await load('/src/game/rooms.ts');
  const { rollUpgradeChoices } = await load('/src/game/upgrades.ts');
  const { grantRelic } = await load('/src/game/engine/progression.ts');
  const { evolutionForSkill } = await load('/src/game/skills/evolutions.ts');
  const { boostFor, chargesOf, cooldownOf, getSkill } = await load('/src/game/skills/index.ts');

  const silent = new Proxy({}, { get: () => () => undefined });

  // 1. Warframe Checkpoints (3:00 / 6:00 / 9:00 / 12:00), Continue heal, Extract victory, and Extinction Overtime.
  {
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    assert.equal(engine.mode, 'playing');

    // Reach Checkpoint 1 (3:00 = 180s)
    engine.player.runTime = LAST_STAND.checkpoints[0];
    updateMission(engine, 1 / 60);
    assert.equal(engine.mode, 'checkpoint');
    assert.equal(engine.activeCheckpoint, 1);

    // Choose Continue -> +30% HP restore & back to playing
    engine.player.hp = 30;
    engine.resolveCheckpoint('continue');
    assert.equal(engine.mode, 'playing');
    assert.equal(engine.activeCheckpoint, 0);
    assert.equal(engine.player.hp, 30 + Math.round(engine.player.maxHp * LAST_STAND.continueHealShare));

    // Advance through Checkpoint 2 & Checkpoint 3 -> Extract cleanly with zero loss
    engine.player.runTime = LAST_STAND.checkpoints[1];
    updateMission(engine, 1 / 60);
    assert.equal(engine.mode, 'checkpoint');
    assert.equal(engine.activeCheckpoint, 2);
    engine.resolveCheckpoint('continue');

    engine.player.runTime = LAST_STAND.checkpoints[2];
    updateMission(engine, 1 / 60);
    assert.equal(engine.activeCheckpoint, 3);
    engine.resolveCheckpoint('extract');
    assert.equal(engine.mode, 'victory');
    assert.equal(engine.room.mission.extractedAtCheckpoint, 3);
    assert.ok((engine.materialsGain.dust ?? 0) > 0, 'Extracting at checkpoint 3 must pay rewards');
    assert.equal(engine.records.bestSurviveSec, LAST_STAND.checkpoints[2]);
  }

  // 2. Extinction past 12:00: no further checkpoints interrupt, Overtime Champion spawns & pays anti-AFK bonus.
  {
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    for (const t of LAST_STAND.checkpoints) {
      engine.player.runTime = t;
      updateMission(engine, 1 / 60);
      assert.equal(engine.mode, 'checkpoint');
      engine.resolveCheckpoint('continue');
    }
    assert.equal(engine.room.mission.checkpoint, 4);

    // Pushing to 15:00 must NOT interrupt with another checkpoint, and schedules Overtime Champion after 12:45 (765s).
    engine.room.mission.at = LAST_STAND.overtimeFirstSec - 1;
    engine.player.runTime = LAST_STAND.overtimeFirstSec + 1;
    updateMission(engine, 1 / 60);
    assert.equal(engine.mode, 'playing');
    assert.ok((engine.room.mission.owed ?? 0) >= 1, 'Overtime Champion must be queued past overtimeFirstSec');
    assert.equal(engine.room.mission.nextOvertimeAt, LAST_STAND.overtimeFirstSec + LAST_STAND.overtimeEverySec);

    // Killing an Overtime Champion increments overtimeKills on mission
    const otMob = createEnemy('brute', 1, engine.room.tiles, [], { x: engine.player.x + 20, y: engine.player.y }, 0);
    otMob.champion = true;
    otMob.overtimeChampion = true;
    onEnemyKilled(engine, otMob, false, engine.player);
    assert.equal(engine.room.mission.overtimeKills, 1);

    // Anti-AFK check: 12:00 vs 25:00 with 0 Overtime Champion kills gives identical materials.
    const at12 = materialsFor({ kind: 'survive', seconds: SURVIVE_SEC, steps: 4, won: true, ascension: 0, winShare: 1, overtimeKills: 0 });
    const afk25 = materialsFor({ kind: 'survive', seconds: 1500, steps: 4, won: true, ascension: 0, winShare: 1, overtimeKills: 0 });
    assert.deepEqual(afk25, at12, 'AFK survival past 12:00 without killing Overtime Champions must pay zero extra materials');

    const activeOt = materialsFor({ kind: 'survive', seconds: 1500, steps: 4, won: true, ascension: 0, winShare: 1, overtimeKills: 2 });
    assert.equal(activeOt.dust, at12.dust + LAST_STAND.overtimeChampionBonus.dust * 2);
    assert.equal(activeOt.soul, at12.soul + LAST_STAND.overtimeChampionBonus.soul * 2);
    assert.equal(activeOt.heart, (at12.heart ?? 0) + 1);
    assert.equal(activeOt.sigil, (at12.sigil ?? 0) + 1);

    // Last Stand wave lethality curve: sharp HP/damage jumps per checkpoint & compounding Extinction scaling.
    const s0 = surviveScalingAt(0);
    const s3 = surviveScalingAt(180);
    const s6 = surviveScalingAt(360);
    const s9 = surviveScalingAt(540);
    const s12 = surviveScalingAt(720);
    const s15 = surviveScalingAt(900);
    assert.equal(s0.hpMult, 1);
    assert.ok(s3.hpMult >= 2 && s6.hpMult >= 4 && s9.hpMult >= 8 && s12.hpMult >= 14);
    assert.ok(s15.hpMult > s12.hpMult * 2, 'Extinction must compound monster HP rapidly past 12:00');
    assert.ok(s3.dmgMult > s0.dmgMult && s6.dmgMult > s3.dmgMult && s12.dmgMult >= 3 && s15.dmgMult > s12.dmgMult);
  }

  // 3. Branching Skill Evolutions across all 3 heroes.
  for (const [hero, skillId] of [
    ['wand', 'pyre_pillar'],
    ['scattergun', 'blast_keg'],
    ['lance', 'aegis_parry'],
  ]) {
    const p = createInitialPlayer('h1', 0, 'Hero', hero, 0, readGear({}, hero));
    // Only 1 relic on skill -> must NOT offer Evolution yet.
    grantRelic(p, { id: `power:${skillId}`, name: 'Fierce', tag: 'Skill', desc: '', icon: '', maxStacks: 3, apply: () => {} });
    const early = rollUpgradeChoices(p, 3);
    assert.ok(!early.some((c) => c.tag === 'Evolution'), `${hero} with 1 skill relic must not offer Evolution yet`);

    // 2nd relic on skill -> triggers 2 distinct branching Evolution cards in the draft!
    grantRelic(p, { id: `gem:widen:${skillId}`, name: 'Widen', tag: 'Skill', desc: '', icon: '', maxStacks: 1, apply: () => {} });
    const draft = rollUpgradeChoices(p, 3);
    const evos = draft.filter((c) => c.tag === 'Evolution');
    assert.equal(evos.length, 2, `${hero} (${skillId}) must present 2 branching Evolution choices at 2 relics`);
    assert.notEqual(evos[0].id, evos[1].id);
    assert.ok(evos.every((c) => c.id.startsWith('evo:') && c.id.endsWith(`:${skillId}`)));

    // Pick first branch -> locks skill evolution and updates boost / cooldown / charges; stash stays clean.
    const slot = p.gear.skills.indexOf(skillId);
    const baseCd = cooldownOf(p, slot);
    const baseCharges = chargesOf(p, slot);
    grantRelic(p, evos[0]);
    const evoId = evolutionForSkill(p, skillId);
    assert.ok(evoId, 'Picked evolution must register on player');
    const draftAfter = rollUpgradeChoices(p, 3);
    assert.ok(!draftAfter.some((c) => c.id.endsWith(`:${skillId}`) && c.tag === 'Evolution'), 'Cannot evolve same skill twice');

    const boost = boostFor(p, slot);
    assert.equal(boost.evolution, evoId);
    if (evoId === 'overclock') {
      assert.equal(chargesOf(p, slot), baseCharges + 1);
      assert.ok(cooldownOf(p, slot) < baseCd);
    }
    assert.ok(getSkill(skillId), 'Skill registry must stay intact');
  }

  console.log('All Phase 4 Last Stand Checkpoints & Branching Skill Evolutions checks passed.');
} finally {
  await server.close();
}
process.exit();
