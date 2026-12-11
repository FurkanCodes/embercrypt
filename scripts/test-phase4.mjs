/**
 * Phase 4 regression suite: endless Last Stand (death keeps loot), Anti-AFK Extinction,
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
  const { createInitialPlayer, xpForLevel } = await load('/src/game/engine/helpers.ts');
  const { GameEngine } = await load('/src/game/engine/GameEngine.ts');
  const { updateMission, surviveScalingAt, crownChampion, championCandidate } = await load('/src/game/engine/missionRun.ts');
  const { buildPack } = await load('/src/game/hordes.ts');
  const { onEnemyKilled, triggerFlareNova, addHeat } = await load('/src/game/engine/combat.ts');
  const { updateCasting } = await load('/src/game/engine/casting.ts');
  const { getSettings, updateSettings } = await load('/src/game/settings.ts');
  const { boostFor: boostForHeat } = await load('/src/game/skills/index.ts');
  const { createEnemy } = await load('/src/game/rooms.ts');
  const { rollUpgradeChoices } = await load('/src/game/upgrades.ts');
  const { grantRelic } = await load('/src/game/engine/progression.ts');
  const { evolutionForSkill } = await load('/src/game/skills/evolutions.ts');
  const { boostFor, chargesOf, cooldownOf, getSkill } = await load('/src/game/skills/index.ts');

  const silent = new Proxy({}, { get: () => () => undefined });

  // 1. Endless Last Stand: 3/6/9/12-minute marks never interrupt; falling at 9:00 ends the run WITH loot.
  {
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    assert.equal(engine.mode, 'playing');

    for (const t of LAST_STAND.checkpoints.slice(0, 3)) {
      engine.player.runTime = t;
      updateMission(engine, 1 / 60);
      assert.equal(engine.mode, 'playing', `no checkpoint pause at ${t}s`);
      assert.equal(engine.activeCheckpoint, 0);
    }

    // Falling pays the run (scaled by minutes survived) — dust always, and soul steps at 9:00.
    engine.saveRecords(false); // the wipe check saves records before game-over in the real loop
    engine.setMode('gameover');
    assert.equal(engine.mode, 'gameover');
    assert.ok((engine.materialsGain.dust ?? 0) > 0, 'Dying at 9:00 must keep loot (dust)');
    assert.ok((engine.materialsGain.soul ?? 0) > 0, 'Dying at 9:00 keeps per-step + scaled completion loot (soul)');
    assert.equal(engine.records.bestSurviveSec, LAST_STAND.checkpoints[2]);
  }

  // 2. Extinction past 12:00: Overtime Champion spawns & pays anti-AFK bonus (no checkpoints interrupt).
  {
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    for (const t of LAST_STAND.checkpoints) {
      engine.player.runTime = t;
      updateMission(engine, 1 / 60);
      assert.equal(engine.mode, 'playing');
    }

    // Extinction begins only when the Warden falls and the hero enters it; Overtime counts from entry.
    engine.room.mission.wardenDead = true;
    engine.enterExtinction();
    assert.ok(engine.room.mission.extinction, 'Extinction entered after the Warden');
    assert.equal(engine.room.mission.extinctionStartAt, LAST_STAND.checkpoints[LAST_STAND.checkpoints.length - 1]);

    // Pushing to 15:00 must NOT interrupt with another checkpoint, and schedules Overtime Champion 45s after entry.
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
    const s15 = surviveScalingAt(900, 720); // Extinction entered at 12:00
    assert.equal(surviveScalingAt(900).hpMult, s12.hpMult, 'before Extinction the curve freezes at its 12:00 values');
    assert.equal(s0.hpMult, 1);
    assert.ok(s3.hpMult >= 2 && s6.hpMult >= 4 && s9.hpMult >= 8 && s12.hpMult >= 14);
    assert.ok(s15.hpMult > s12.hpMult * 2, 'Extinction must compound monster HP rapidly past 12:00');
    assert.ok(s3.dmgMult > s0.dmgMult && s6.dmgMult > s3.dmgMult && s12.dmgMult >= 3 && s15.dmgMult > s12.dmgMult);
  }

  // 3. Heat economy regression: kills feed it (burst-capped), Burnout means a full bar even with auras on,
  //    Release does nothing at 0 Heat and locks out briefly after firing.
  {
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    const p = engine.player;
    const killOne = () => {
      const e = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 30, y: p.y }, 0);
      onEnemyKilled(engine, e, false, p);
    };

    // Burst cap: twenty instant kills gain at most the 14-point window allowance.
    p.heat = 0; p.heatWindowAt = undefined; p.heatWindowGain = 0; p.burnoutTimer = 0;
    for (let i = 0; i < 20; i++) killOne();
    assert.ok(p.heat <= 14.01, `burst cap: 20 instant kills gave ${p.heat} Heat`);

    // Auras do not lower the Burnout threshold in Last Stand: 90 Heat + a kill is still safe...
    p.aurasOn = 1 << 3; p.heat = 90; p.burnoutTimer = 0; p.heatWindowAt = undefined; p.heatWindowGain = 0;
    killOne();
    assert.equal(p.burnoutTimer, 0, 'aura on: 90.8 Heat must not Burn Out below a full bar');
    // ...but crossing 100 from a kill does.
    p.heat = 99.5; p.heatWindowAt = undefined; p.heatWindowGain = 0;
    killOne();
    assert.ok(p.burnoutTimer > 0 || p.burntOut, 'crossing 100 Heat from a kill must Burn Out');
    p.aurasOn = 0; p.burnoutTimer = 0; p.burntOut = false;

    // Release at 0 Heat: nothing happens.
    p.heat = 0;
    const rings = engine.flareRings.length;
    triggerFlareNova(engine, p, boostForHeat(p, 0));
    assert.equal(engine.flareRings.length, rings, 'Release at 0 Heat must do nothing');

    // Release is slotless in run builds: the dedicated path fires, spends all Heat, then locks out (~1.2s).
    const slot = 0;
    assert.equal(p.gear.skills[slot], '', 'run gear starts with empty slots (no vent skill)');
    const foe = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 40, y: p.y }, 0);
    foe.state = 'chase';
    engine.enemies.push(foe);
    p.heat = 50; p.releaseReadyAt = 0; p.heatWindowAt = undefined;
    engine.input.casts = 1;
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.ok(p.heat < 5, `Release spends all Heat (heat=${p.heat})`);
    assert.ok(p.releaseReadyAt > engine.time, 'Release lockout must bite');
    p.heat = 50;
    engine.input.casts = 1;
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(p.heat, 50, 'immediate second Release must be locked out');

    // Release XP bonus: blast kills pay double only at 85+ Heat; below 85 they pay single.
    const xpSum = () => engine.pickups.filter((i) => i.kind === 'xp').reduce((a, i) => a + i.value, 0);
    const blastDummy = () => {
      engine.enemies.length = 0;
      // The Release also breaks furniture and scenery (barrels chain), whose XP drops xpSum would count.
      engine.props = [];
      if (engine.room.scenery) engine.room.scenery.length = 0;
      const d = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 30, y: p.y }, 0);
      d.hp = 1;
      d.state = 'chase';
      engine.enemies.push(d);
      engine.pickups.length = 0;
      return d;
    };
    let dummy = blastDummy();
    p.heat = 84; p.burnoutTimer = 0; p.cooldowns[slot] = 0;
    triggerFlareNova(engine, p, boostForHeat(p, slot));
    assert.equal(xpSum(), dummy.xpValue, 'Release below 85 pays single XP');
    dummy = blastDummy();
    p.heat = 85; p.cooldowns[slot] = 0;
    triggerFlareNova(engine, p, boostForHeat(p, slot));
    assert.equal(xpSum(), dummy.xpValue * 2, 'Release at 85+ pays double XP for blast kills');

    // Burnout stops skills and aura toggles for its full duration in Last Stand.
    const foe2 = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 40, y: p.y }, 0);
    engine.enemies.push(foe2);
    p.burnoutTimer = 2;
    p.aurasOn = 0;
    const attackSlot = p.gear.skills.findIndex((id) => id === 'pyre_pillar');
    p.cooldowns[attackSlot] = 0;
    p.input.casts = (1 << attackSlot) | (1 << 3);
    updateCasting(engine, p, 1 / 60);
    assert.equal(p.cooldowns[attackSlot], 0, 'no skill casts during Burnout');
    assert.equal(p.aurasOn & (1 << 3), 0, 'aura cannot be toggled on during Burnout');
    p.burnoutTimer = 0;

    // Key mapping at engine level: casts bit 0 (Space in Last Stand) Releases; dash bit (Shift) dashes.
    const foe3 = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 40, y: p.y }, 0);
    foe3.state = 'chase';
    engine.enemies.push(foe3);
    p.heat = 80; p.cooldowns[slot] = 0; p.releaseReadyAt = 0;
    engine.input.casts = 1;
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.ok(p.heat < 5, `Space/RMB Release bit vents Heat (heat=${p.heat})`);
    engine.input.dashPressed = true;
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.ok(p.dashTimer > 0, 'Shift dash bit dashes');

    // Teach-once lesson: shows at 60 Heat with a crowd in the blast, dismisses on a hitting Release, never shows again.
    updateSettings({ releaseLessonSeen: false });
    engine.enemies.length = 0;
    for (let i = 0; i < 5; i++) {
      const d = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 30 + i * 6, y: p.y }, 0);
      d.state = 'chase';
      engine.enemies.push(d);
    }
    p.heat = 65;
    p.draftChoices = []; p.pickQueue = [];
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(engine.releaseLessonActive, true, 'lesson activates at 60 Heat with monsters in blast range');
    for (let i = 0; i < 5; i++) {
      const d = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 30 + i * 6, y: p.y }, 0);
      d.state = 'chase';
      engine.enemies.push(d);
    }
    engine.input.casts = 1;
    p.cooldowns[slot] = 0;
    p.releaseReadyAt = 0;
    p.draftChoices = []; p.pickQueue = [];
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(engine.releaseLessonActive, false, 'Release dismisses the lesson');
    assert.equal(getSettings().releaseLessonSeen, true, 'lesson is saved as seen');
    p.heat = 65;
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(engine.releaseLessonActive, false, 'lesson shows only once');

    // Lesson gates: nobody in blast range -> no show. Burnout ends it. Four real seconds ends it.
    updateSettings({ releaseLessonSeen: false });
    engine.releaseLessonActive = false;
    engine.releaseLessonCount = 0;
    engine.releaseLessonReadyAt = 0;
    engine.enemies.length = 0;
    p.heat = 65;
    p.draftChoices = []; p.pickQueue = [];
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(engine.releaseLessonActive, false, 'no lesson with nobody in blast range');
    for (let i = 0; i < 5; i++) {
      const d = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 30 + i * 6, y: p.y }, 0);
      d.state = 'chase';
      engine.enemies.push(d);
    }
    p.heat = 65;
    p.draftChoices = []; p.pickQueue = [];
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(engine.releaseLessonActive, true, 'lesson shows once the blast would hit a crowd');
    p.burnoutTimer = 2;
    p.draftChoices = []; p.pickQueue = [];
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(engine.releaseLessonActive, false, 'Burnout ends the lesson (full speed)');
    p.burnoutTimer = 0;
    engine.releaseLessonReadyAt = 0;
    p.heat = 65;
    p.draftChoices = []; p.pickQueue = [];
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(engine.releaseLessonActive, true, 'lesson can show again at the next good moment');
    engine.releaseLessonShownAt = performance.now() - 5000;
    p.draftChoices = []; p.pickQueue = [];
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(engine.releaseLessonActive, false, 'four-second timeout ends the lesson (full speed)');
  }

  // 3b. Elite share ~1 in 12 across Last Stand spawns; Hunt/Descent pack rules frozen at main's;
  //     crowned champions carry full leader health and survive a full-bar starter Release.
  {
    const tiles = Array.from({ length: 24 }, () => Array(24).fill('floor'));
    const spots = (n) => Array.from({ length: n }, (_, i) => ({ x: 32 + (i % 5) * 32, y: 32 + Math.floor(i / 5) * 32 }));
    const pack = (kind, size, stage = 2) =>
      buildPack(tiles, spots(size), { theme: 'crypt', stage, variety: 1, power: 2, ascension: 0, kind, players: 1, pack: 1, rnd: Math.random });

    // Survive: per-enemy ~1/12 roll across hundreds of trickle spawns.
    let total = 0;
    let elites = 0;
    for (let i = 0; i < 150; i++) {
      const built = pack('survive', 4);
      total += built.length;
      elites += built.filter((e) => e.elite).length;
    }
    const share = elites / total;
    assert.ok(share > 0.04 && share < 0.14, `survive elite share ${share.toFixed(3)} must be ~1/12 of ${total} spawns`);

    // Frozen modes match main exactly: 1 leader per pack, 2 from 10 (hunt) / 13 (descent) monsters.
    assert.equal(pack('hunt', 8).filter((e) => e.elite).length, 1, 'hunt pack of 8 has 1 leader');
    assert.equal(pack('hunt', 24).filter((e) => e.elite).length, 2, 'hunt pack of 24 has 2 leaders');
    assert.equal(pack('descent', 8).filter((e) => e.elite).length, 1, 'descent pack of 8 has 1 leader');
    assert.equal(pack('descent', 13).filter((e) => e.elite).length, 2, 'descent pack of 13 has 2 leaders');

    // Champion crowning: never a mini_slime, flags cleared, full leader health.
    const mini = { kind: 'mini_slime', maxHp: 5, elite: false };
    const slime = { kind: 'slime', maxHp: 12, elite: false };
    assert.equal(championCandidate([mini, slime]), slime);
    assert.equal(championCandidate([mini]), undefined);
    const soldier = pack('survive', 12, 1).find((e) => e.kind === 'skeleton' && e.soldier) ?? pack('survive', 12, 1).find((e) => e.soldier);
    assert.ok(soldier, 'need a soldier to crown');
    crownChampion(soldier, 1.6);
    assert.ok(soldier.champion && soldier.elite && !soldier.soldier && !soldier.minor, 'crowned champion flags');
    assert.ok(soldier.maxHp >= 450, `crowned champion health ${soldier.maxHp} must be full leader health`);

    // A full-bar Release from starter gear must not kill it outright.
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    const p = engine.player;
    soldier.x = p.x + 30; soldier.y = p.y; soldier.hp = soldier.maxHp;
    engine.enemies = [soldier];
    p.heat = 100;
    triggerFlareNova(engine, p, boostForHeat(p, 0));
    assert.ok(soldier.hp > 0, 'full Release must not one-shot a crowned champion');
  }

  // 4. Branching Skill Evolutions across all 3 heroes.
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

  // 5. XP costs never fall and never go below 1, levels 1-200, every party size, every mode.
  for (const kind of ['survive', 'hunt', 'descent']) {
    for (let players = 1; players <= 4; players++) {
      let prev = 0;
      for (let level = 1; level <= 200; level++) {
        const cost = xpForLevel(level, players, kind);
        assert.ok(cost >= 1, `${kind} L${level} p${players} cost ${cost} must be at least 1`);
        assert.ok(cost >= prev, `${kind} L${level} p${players} cost fell ${prev} -> ${cost}`);
        prev = cost;
      }
    }
  }

  // 6. Latched Burnout: 10s at 100 with no press casts nothing; Space cools (no blast, no XP);
  //    skills return after 1.5s; Release at 99 still blasts.
  {
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    const p = engine.player;
    p.aurasOn = 0;
    p.cooldowns.fill(0);
    p.heat = 99;
    addHeat(engine, p, 5);
    assert.equal(p.burntOut, true, 'crossing 100 latches Burnout in Last Stand');
    assert.equal(p.heat, 100);

    const dummy = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 40, y: p.y }, 0);
    dummy.state = 'chase';
    dummy.hp = dummy.maxHp = 9999;
    engine.enemies.push(dummy);

    for (let i = 0; i < 600; i++) {
      p.input.casts = 0b1111;
      updateCasting(engine, p, 1 / 60);
    }
    assert.equal(p.heat, 100, 'Heat stays pinned at 100 while burnt out');
    assert.ok(p.cooldowns.every((c) => c === 0), 'no skill casts in 10s of Burnout mash');
    assert.equal(p.aurasOn, 0, 'no aura toggles on during Burnout');

    // Space press cools down: no blast ring, no XP, Heat 0, recovery timer running.
    const rings = engine.flareRings.length;
    engine.pickups.length = 0;
    engine.input.casts = 1;
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(p.burntOut, false, 'Space clears the Burnout latch');
    assert.ok(p.heat < 5, `cool-down press zeroes Heat (heat=${p.heat})`);
    assert.ok(p.burnoutTimer > 1, 'cool-down recovery runs 1.5s');
    assert.equal(engine.flareRings.length, rings, 'cool-down press makes no blast');
    assert.equal(engine.pickups.filter((i) => i.kind === 'xp').length, 0, 'cool-down press pays no XP');

    // After the recovery expires, skills cast again.
    p.burnoutTimer = 0.01;
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    p.gear.skills[0] = 'pyre_pillar';
    const attackSlot = p.gear.skills.findIndex((id) => id === 'pyre_pillar');
    p.input.casts = 1 << attackSlot;
    p.cooldowns[attackSlot] = 0;
    updateCasting(engine, p, 1 / 60);
    assert.ok(p.cooldowns[attackSlot] > 0, 'skills return after the 1.5s cool-down');

    // Release at 99 still blasts.
    const victim = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 30, y: p.y }, 0);
    victim.state = 'chase';
    victim.hp = 1;
    engine.enemies.push(victim);
    p.heat = 99;
    p.burnoutTimer = 0;
    triggerFlareNova(engine, p, boostForHeat(p, 0));
    assert.ok(victim.hp <= 0, 'Release at 99 Heat still blasts');
  }

  // 7. Laws do nothing in Last Stand (run-local only): all three latch Burnout at 100,
  //    Overdrive/cooling behave lawlessly, and the saved choice is untouched.
  //    Ember Siphon no longer clears Burnout here either.
  {
    const { keeps, reachesOverdrive, coolOff } = await load('/src/game/laws.ts');
    for (const law of ['thermal_debt', 'imprisonment', 'inversion']) {
      store.clear();
      const engine = new GameEngine(silent);
      engine.selectedMission = { kind: 'survive', place: 1 };
      engine.startNewRun();
      const p = engine.player;
      assert.equal(p.lawIgnored, true, `${law}: survive run marks the Law ignored`);
      p.gear.law = law;
      assert.equal(keeps(p, law), false, `${law}: inert while ignored`);
      assert.equal(p.gear.law, law, `${law}: saved choice itself untouched`);

      const victim = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 30, y: p.y }, 0);
      p.heat = 99.5; p.heatWindowAt = undefined; p.heatWindowGain = 0; p.burnoutTimer = 0; p.burntOut = false;
      onEnemyKilled(engine, victim, false, p);
      assert.equal(p.burntOut, true, `${law}: crossing 100 latches Burnout (no erupt bypass, no debt stall)`);

      p.burntOut = false; p.burnoutTimer = 0; p.heat = 60; p.charge = 0; p.inOverdrive = false;
      assert.equal(reachesOverdrive(p), true, `${law}: Overdrive is normal while ignored`);
      coolOff(p, 10, 'time');
      assert.ok(p.heat < 60, `${law}: cooling works while ignored (heat=${p.heat})`);
      assert.equal(p.charge, 0, `${law}: no inversion charge while ignored`);

      p.lawIgnored = false;
      assert.equal(keeps(p, law), true, `${law}: still kept outside Last Stand`);
    }

    // Ember Siphon: gold yes, Burnout clear no (neither recovery timer nor the latch).
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    const p = engine.player;
    p.stats.emberSiphon = true;
    p.inLightPool = true;
    p.burnoutTimer = 1.5;
    const v1 = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 30, y: p.y }, 0);
    onEnemyKilled(engine, v1, false, p);
    assert.equal(p.burnoutTimer, 1.5, 'Ember Siphon must not clear recovery Burnout in Last Stand');
    p.burnoutTimer = 0;
    p.burntOut = true;
    const v2 = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 30, y: p.y }, 0);
    onEnemyKilled(engine, v2, false, p);
    assert.equal(p.burntOut, true, 'Ember Siphon must not clear the Burnout latch in Last Stand');
  }

  console.log('All Phase 4 Endless Last Stand & Branching Skill Evolutions checks passed.');
} finally {
  await server.close();
}
process.exit();
