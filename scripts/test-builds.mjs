/**
 * Last Stand run-builds suite (Round 10 + 10.1): caps and draft composition over simulated runs,
 * no useless rank (skill 1-5 / relic 1-3 must each change something solo), hub loadout untouched
 * by run gear (including after a real death), Release numbers unchanged, Space never casts slot 0.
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
  const { rollUpgradeChoices, getUpgradeById, RUN_RELIC_POOL, RUN_SKILL_POOL_MAGE, runEvolutionReady, rollRunRelicChoices } = await load('/src/game/upgrades.ts');
  const { GOALS, RUN_EVOLUTIONS, RUN_EVOLUTION_RANK } = await load('/src/game/balance.ts');
  const { grantRelic, previewRelicGain } = await load('/src/game/engine/progression.ts');
  const { triggerFlareNova } = await load('/src/game/engine/combat.ts');
  const { createEnemy } = await load('/src/game/rooms.ts');
  const { boostFor, getSkill, cooldownOf, chargesOf } = await load('/src/game/skills/index.ts');

  const silent = new Proxy({}, { get: () => () => undefined });
  const rng = (seed) => { let s = seed >>> 0; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
  const freshRunPlayer = () => {
    const p = createInitialPlayer('p1', 0, 'P1', 'wand', 0, runGearFor());
    p.lawIgnored = true;
    p.relicPower = 2.5;
    // Draft-composition checks below are for a fully unlocked player; locks have their own suite.
    p.lsDoneGoals = GOALS.map((g) => g.id);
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

  // No useless picks: every Mage skill rank 1-5 and relic rank 1-3 must change something in solo,
  // and (relics; rank-2+ skills) the card must show a true before -> after number.
  {
    const skillSig = (p, id, slot) => {
      const b = slot >= 0 ? boostFor(p, slot) : null;
      return JSON.stringify({
        learned: p.gear.skills.includes(id),
        power: b?.power ?? 1,
        size: b?.size ?? 1,
        slowFactor: b?.slowFactor ?? 0.5,
        warCries: b?.warCries ?? 0,
        gems: b ? [...b.gems].sort() : [],
        cooldown: slot >= 0 ? cooldownOf(p, slot) : 0,
        auraOn: slot >= 0 ? (p.aurasOn >> slot) & 1 : 0,
      });
    };
    for (const id of RUN_SKILL_POOL_MAGE) {
      const p = freshRunPlayer();
      const def = getUpgradeById(`skill:${id}`);
      let prev = skillSig(p, id, -1);
      for (let rank = 1; rank <= 5; rank++) {
        if (rank >= 2) assert.notEqual(previewRelicGain(p, def), '', `skill ${id} rank ${rank}: card shows no numbers`);
        grantRelic(p, def);
        const sig = skillSig(p, id, p.gear.skills.indexOf(id));
        assert.notEqual(sig, prev, `skill ${id} rank ${rank} changes nothing in solo`);
        prev = sig;
      }
    }
    const statsSig = (p) => JSON.stringify({ ...p.stats, maxHp: p.maxHp, armour: p.armour, hp: p.hp });
    for (const id of RUN_RELIC_POOL) {
      const p = freshRunPlayer();
      const def = getUpgradeById(id);
      let prev = statsSig(p);
      for (let rank = 1; rank <= 3; rank++) {
        assert.notEqual(previewRelicGain(p, def), '', `relic ${id} rank ${rank}: card shows no numbers`);
        grantRelic(p, def);
        const sig = statsSig(p);
        assert.notEqual(sig, prev, `relic ${id} rank ${rank} changes nothing in solo`);
        prev = sig;
      }
    }
  }

  // Real effects (10.2): War Cry ranks 2/4 empower one more attack each; Rime Aura ranks 2/4 make
  // the slow itself stronger (enemy speed inside the aura drops), not merely longer.
  {
    // Card lines first (pure preview on fresh players at the previous rank).
    const previewAt = (id, have) => {
      const p = freshRunPlayer();
      p.relics[`skill:${id}`] = have;
      return previewRelicGain(p, getUpgradeById(`skill:${id}`));
    };
    assert.ok(previewAt('zeal_aura', 1).includes('Attack speed +25%→+33%'), `zeal rank 2 card: ${previewAt('zeal_aura', 1)}`);
    assert.ok(previewAt('rime_aura', 1).includes('Slow 50%→60%'), `rime rank 2 card: ${previewAt('rime_aura', 1)}`);
    assert.ok(previewAt('rime_aura', 3).includes('Slow 60%→70%'), `rime rank 4 card: ${previewAt('rime_aura', 3)}`);
    assert.ok(previewAt('war_cry', 1).includes('empowers next 2 attacks'), `war cry rank 2 card: ${previewAt('war_cry', 1)}`);
    assert.ok(previewAt('war_cry', 3).includes('empowers next 3 attacks'), `war cry rank 4 card: ${previewAt('war_cry', 3)}`);

    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    const p = engine.player;
    p.viralAuto = false; // no weapon auto-fire near the measuring dummy
    const dummyAt = (dx) => {
      const d = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + dx, y: p.y }, 0);
      d.state = 'chase';
      d.hp = d.maxHp = 100000;
      d.vx = d.vy = 0;
      engine.enemies = [d];
      return d;
    };
    const tick = (n) => {
      for (let i = 0; i < n; i++) {
        p.hp = p.maxHp;
        p.invulnTimer = 1;
        engine.input.casts = 0;
        engine.hitStopTimer = 0;
        engine.update(1 / 60);
      }
    };

    // War Cry: cast for real at each rank and count attacks empowered.
    p.gear.skills[0] = 'war_cry';
    dummyAt(40);
    const empoweredAtRank = [1, 2, 2, 3, 3];
    for (let rank = 1; rank <= 5; rank++) {
      p.relics['skill:war_cry'] = rank;
      p.warCries = 0;
      getSkill('war_cry').cast({ host: engine, p, slot: 0, boost: boostFor(p, 0), empowered: false, extra: false });
      assert.equal(p.warCries, empoweredAtRank[rank - 1], `war cry rank ${rank} must empower ${empoweredAtRank[rank - 1]} attack(s)`);
      tick(2);
    }

    // Rime Aura: measure a chase enemy's steady speed inside the aura, per rank.
    // Stand the hero on a verified open patch first: the spawn pocket is prop-choked in some layouts.
    outer: for (let r = 12; r < engine.room.rows - 12; r++) {
      for (let c = 12; c < engine.room.cols - 12; c++) {
        let open = true;
        for (let dy = -6; dy <= 6 && open; dy++) for (let dx = -6; dx <= 6; dx++) if (engine.room.tiles[r + dy]?.[c + dx] !== 'floor') open = false;
        if (open) {
          p.x = c * 16 + 8;
          p.y = r * 16 + 8;
          break outer;
        }
      }
    }
    p.gear.skills[0] = 'rime_aura';
    p.aurasOn = 1;
    delete p.relics['skill:war_cry'];
    const speeds = {};
    const factorAtRank = { 1: 0.5, 2: 0.4, 3: 0.4, 4: 0.3, 5: 0.3 };
    for (let rank = 1; rank <= 5; rank++) {
      p.relics['skill:rime_aura'] = rank;
      const d = dummyAt(44);
      d.animTime = 0; // same hop phase every rank, or slime hopBoost swamps the slow ratio
      tick(35); // let the first pulse land
      assert.ok(d.slowTimer > 0, `rime rank ${rank}: aura must be slowing the dummy`);
      assert.equal(d.slowFactor, factorAtRank[rank], `rime rank ${rank}: slow factor`);
      // One pulse so far (chill 0.5, not frozen): displacement over the next 12 frames reads speed.
      const [x0, y0] = [d.x, d.y];
      tick(12);
      speeds[rank] = Math.hypot(d.x - x0, d.y - y0) / 12;
    }
    assert.ok(speeds[2] < speeds[1], `rime rank 2 enemy must move slower than rank 1 (${speeds[2]} !< ${speeds[1]})`);
    assert.ok(speeds[4] < speeds[3], `rime rank 4 enemy must move slower than rank 3 (${speeds[4]} !< ${speeds[3]})`);
  }

  // Evolutions (Round 11): no card without both halves, guaranteed with them, once only, shrines never.
  {
    const evoCards = (offers, id) => offers.filter((o) => o.id === id);
    for (const [skillId, pair] of Object.entries(RUN_EVOLUTIONS)) {
      const evoId = `evo:${pair.evolution}:${skillId}`;
      const noEvoIn = (p, label) => {
        for (let i = 0; i < 30; i++) assert.equal(evoCards(rollUpgradeChoices(p, 3, false), evoId).length, 0, `${skillId}: Evolve card appeared ${label}`);
      };
      // Evolution rank alone, relic alone, one rank below + relic: never offered.
      let p = freshRunPlayer();
      p.gear.skills[0] = skillId;
      p.relics[`skill:${skillId}`] = RUN_EVOLUTION_RANK;
      noEvoIn(p, 'at evolution rank without its relic');
      p = freshRunPlayer();
      p.gear.skills[0] = skillId;
      p.relics[`skill:${skillId}`] = 1;
      p.relics[pair.relic] = 1;
      noEvoIn(p, 'with its relic at rank 1');
      p.relics[`skill:${skillId}`] = RUN_EVOLUTION_RANK - 1;
      noEvoIn(p, `with its relic at rank ${RUN_EVOLUTION_RANK - 1}`);
      // Both halves: guaranteed in every draft.
      p.relics[`skill:${skillId}`] = RUN_EVOLUTION_RANK;
      for (let i = 0; i < 20; i++) assert.equal(evoCards(rollUpgradeChoices(p, 3, false), evoId).length, 1, `${skillId}: ready evolution missing from draft`);
      // Once only, and taking it touches neither cap.
      const learnedBefore = p.gear.skills.filter(Boolean).length;
      const distinctBefore = RUN_RELIC_POOL.filter((id) => (p.relics[id] ?? 0) > 0).length;
      grantRelic(p, getUpgradeById(evoId));
      assert.equal(p.gear.skills.filter(Boolean).length, learnedBefore, `${skillId}: evolution changed skill count`);
      assert.equal(RUN_RELIC_POOL.filter((id) => (p.relics[id] ?? 0) > 0).length, distinctBefore, `${skillId}: evolution changed relic count`);
      assert.ok(!runEvolutionReady(p).some((r) => r.skillId === skillId), `${skillId}: still ready after evolving`);
      noEvoIn(p, 'after evolving');
    }
    // Several ready: exactly one Evolve card per draft.
    {
      const p = freshRunPlayer();
      p.gear.skills[0] = 'fireball';
      p.gear.skills[1] = 'pyre_pillar';
      p.relics['skill:fireball'] = RUN_EVOLUTION_RANK;
      p.relics['skill:pyre_pillar'] = RUN_EVOLUTION_RANK;
      p.relics['heavy_cinder'] = 1;
      p.relics['chain_spark'] = 1;
      assert.equal(runEvolutionReady(p).length, 2, 'two evolutions ready');
      for (let i = 0; i < 20; i++) {
        const evos = rollUpgradeChoices(p, 3, false).filter((o) => o.id.startsWith('evo:'));
        assert.equal(evos.length, 1, 'several ready: exactly one Evolve card per draft');
      }
      // Shrines never give evolutions.
      for (let i = 0; i < 20; i++) {
        assert.ok(rollRunRelicChoices(p, 12).every((o) => !o.id.startsWith('evo:')), 'shrine relic offers must never include evolutions');
      }
    }
  }

  // Round 11.1 cards: reaching evolution rank names it; Evolve cards carry no Skill power line.
  {
    const mk = (skillId, rank, withRelic, evolved) => {
      const p = freshRunPlayer();
      p.gear.skills[0] = skillId;
      p.relics[`skill:${skillId}`] = rank;
      const pair = RUN_EVOLUTIONS[skillId];
      if (withRelic) p.relics[pair.relic] = 1;
      if (evolved) grantRelic(p, getUpgradeById(`evo:${pair.evolution}:${skillId}`));
      return p;
    };
    const line = previewRelicGain(mk('fireball', RUN_EVOLUTION_RANK - 1, true, false), getUpgradeById('skill:fireball'));
    assert.ok(line.includes(`Rank ${RUN_EVOLUTION_RANK}:`) && line.includes('ready to evolve'), `rank-${RUN_EVOLUTION_RANK} skill card must say ready to evolve: ${line}`);
    assert.ok(!previewRelicGain(mk('fireball', RUN_EVOLUTION_RANK - 1, false, false), getUpgradeById('skill:fireball')).includes('ready to evolve'), 'no ready-to-evolve line without the relic');
    assert.ok(!previewRelicGain(mk('fireball', RUN_EVOLUTION_RANK - 1, true, true), getUpgradeById('skill:fireball')).includes('ready to evolve'), 'no ready-to-evolve line once evolved');
    for (const [skillId, pair] of Object.entries(RUN_EVOLUTIONS)) {
      const p = mk(skillId, RUN_EVOLUTION_RANK, true, false);
      assert.equal(previewRelicGain(p, getUpgradeById(`evo:${pair.evolution}:${skillId}`)), '', `${skillId}: Evolve card must drop the Skill power line`);
    }
    // Rank 5 stays available and still improves an evolved skill.
    const sigAt = (skillId, rank) => {
      const p = mk(skillId, rank, true, true);
      const b = boostFor(p, 0);
      return JSON.stringify({ power: b.power, size: b.size, slowFactor: b.slowFactor ?? null, warCries: b.warCries ?? null, gems: [...b.gems].sort(), cooldown: cooldownOf(p, 0) });
    };
    for (const skillId of Object.keys(RUN_EVOLUTIONS)) {
      assert.notEqual(sigAt(skillId, RUN_EVOLUTION_RANK), sigAt(skillId, 5), `${skillId}: rank 5 must still improve an evolved skill`);
    }
    const p = mk('fireball', RUN_EVOLUTION_RANK, true, true);
    let sawRank5Offer = false;
    for (let i = 0; i < 60 && !sawRank5Offer; i++) {
      sawRank5Offer = rollUpgradeChoices(p, 3, false).some((o) => o.id === 'skill:fireball');
    }
    assert.ok(sawRank5Offer, 'rank 5 pick must stay offerable after evolving');
  }

  // Evolution pacing over 1000 simulated 30-pick runs, random vs evolution-seeking.
  {
    const simulate = (seeker, seedBase) => {
      const firsts = [];
      let evolved = 0;
      let by17 = 0;
      for (let run = 0; run < 1000; run++) {
        rng(seedBase + run * 131);
        const p = freshRunPlayer();
        let first = null;
        for (let pick = 1; pick <= 30; pick++) {
          const offers = rollUpgradeChoices(p, 3, false);
          if (offers.length === 0) break;
          let choice;
          if (seeker) {
            choice =
              offers.find((o) => o.id.startsWith('evo:')) ??
              offers.find((o) => {
                const entry = Object.entries(RUN_EVOLUTIONS).find(([, pr]) => pr.relic === o.id);
                return entry && (p.relics[`skill:${entry[0]}`] ?? 0) >= 3;
              }) ??
              offers.find((o) => o.id.startsWith('skill:') && RUN_EVOLUTIONS[o.id.slice(6)] && (p.relics[RUN_EVOLUTIONS[o.id.slice(6)].relic] ?? 0) > 0) ??
              offers.find((o) => o.id.startsWith('skill:')) ??
              offers[0];
          } else {
            choice = offers[Math.floor(Math.random() * offers.length)];
          }
          if (choice.id.startsWith('evo:') && first === null) first = pick;
          grantRelic(p, choice);
        }
        if (first !== null) {
          evolved++;
          firsts.push(first);
          if (first <= 17) by17++;
        }
      }
      firsts.sort((a, b) => a - b);
      return { share: evolved / 1000, by17: by17 / 1000, medianFirst: firsts.length ? firsts[Math.floor(firsts.length / 2)] : null };
    };
    const random = simulate(false, 777001);
    const seeker = simulate(true, 424243);
    console.log(`EVOLUTIONS random: share=${(random.share * 100).toFixed(1)}% byPick17=${(random.by17 * 100).toFixed(1)}% medianFirstPick=${random.medianFirst}`);
    console.log(`EVOLUTIONS seeking: share=${(seeker.share * 100).toFixed(1)}% byPick17=${(seeker.by17 * 100).toFixed(1)}% medianFirstPick=${seeker.medianFirst}`);
    assert.ok(random.share > 0.2, `random runs evolve too rarely (${random.share})`);
    assert.ok(seeker.share > 0.7, `seeking runs must nearly all evolve (${seeker.share})`);
    assert.ok(seeker.medianFirst !== null && seeker.medianFirst <= 20, `first evolution far too late (${seeker.medianFirst})`);
    assert.ok(seeker.by17 > random.by17, 'hint-following picks must evolve earlier than random');
  }

  // Every evolution's real effect, evolved vs plain rank 5 (beyond boost numbers).
  {
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    const p = engine.player;
    p.viralAuto = false;
    const [spawnX, spawnY] = [p.x, p.y];
    const reset = (skillId) => {
      p.x = spawnX;
      p.y = spawnY;
      p.gear = { skills: [skillId, '', '', ''], gems: [[], [], [], []], forms: ['', '', '', ''] };
      p.relics = {};
      p.aurasOn = 0;
      p.warCries = 0;
      p.ward = 0;
      p.ashSkin = 0;
      p.cooldowns = [0, 0, 0, 0];
      p.heat = 0;
      p.burnoutTimer = 0;
      p.burntOut = false;
      engine.enemies = [];
      engine.projectiles = [];
      engine.echoes = [];
      engine.pyrePillars = [];
      engine.lightningArcs = [];
      engine.scorches = [];
      engine.pickups = [];
      if (engine.flareRings) engine.flareRings = [];
    };
    const dummyAt = (x, y, hp = 100000) => {
      const d = createEnemy('mini_slime', 1, engine.room.tiles, [], { x, y }, 0);
      d.state = 'chase';
      d.hp = d.maxHp = hp;
      d.vx = d.vy = 0;
      engine.enemies.push(d);
      return d;
    };
    const tick = (n) => {
      for (let i = 0; i < n; i++) {
        p.hp = p.maxHp;
        p.invulnTimer = 1;
        engine.input.casts = 0;
        engine.hitStopTimer = 0;
        engine.update(1 / 60);
      }
    };
    const directCast = (skillId, aimX, aimY) => {
      p.input.mouseX = aimX;
      p.input.mouseY = aimY;
      p.aimAngle = Math.atan2(aimY - p.y, aimX - p.x);
      getSkill(skillId).cast({ host: engine, p, slot: 0, boost: boostFor(p, 0), empowered: false, extra: false });
    };
    const rank5 = (skillId, evolved) => {
      reset(skillId);
      p.relics[`skill:${skillId}`] = 5;
      const pair = RUN_EVOLUTIONS[skillId];
      if (evolved) {
        p.relics[pair.relic] = 1;
        grantRelic(p, getUpgradeById(`evo:${pair.evolution}:${skillId}`));
      }
    };
    const dmgTaken = (d) => 100000 - d.hp;

    // Fireball / Cataclysm: second detonation + ignite on the cluster.
    {
      const run = (evolved) => {
        rank5('fireball', evolved);
        const a = dummyAt(p.x + 70, p.y);
        const b = dummyAt(p.x + 105, p.y);
        directCast('fireball', a.x, a.y);
        tick(40);
        return { total: dmgTaken(a) + dmgTaken(b), burn: Math.max(a.burn ?? 0, b.burn ?? 0) };
      };
      const base = run(false);
      const evo = run(true);
      assert.ok(evo.total > base.total * 1.25, `fireball cataclysm cluster damage (${evo.total} vs base ${base.total})`);
      assert.ok(evo.burn > 0, 'fireball cataclysm must ignite');
    }
    // Pyre Pillar / Tempest: lightning arcs at eruption.
    {
      const run = (evolved) => {
        rank5('pyre_pillar', evolved);
        const target = dummyAt(p.x + 80, p.y);
        const neighbor = dummyAt(p.x + 165, p.y);
        const arcsBefore = engine.lightningArcs.length;
        directCast('pyre_pillar', target.x, target.y);
        const pillar = engine.pyrePillars[0];
        // Pin the geometry: both dummies hold formation whatever their wandering would do.
        for (let i = 0; i < 60 && !pillar.erupted; i++) {
          target.x = pillar.x; target.y = pillar.y; target.vx = target.vy = 0;
          neighbor.x = pillar.x + 85; neighbor.y = pillar.y; neighbor.vx = neighbor.vy = 0;
          tick(1);
        }
        tick(1);
        return engine.lightningArcs.length - arcsBefore;
      };
      const base = run(false);
      const evo = run(true);
      assert.ok(evo > base, `pyre tempest must arc lightning at eruption (${evo} vs base ${base})`);
    }
    // Cinder Well / Singularity: kills during the well refund its cooldown.
    {
      const run = (evolved) => {
        rank5('cinder_well', evolved);
        const d = dummyAt(p.x + 60, p.y, 3);
        p.cooldowns[0] = cooldownOf(p, 0);
        const before = p.cooldowns[0];
        directCast('cinder_well', d.x, d.y);
        tick(3);
        assert.ok(d.hp <= 0, 'well must kill the low dummy');
        return p.cooldowns[0];
      };
      const baseCd = run(false);
      const evoCd = run(true);
      assert.ok(evoCd < baseCd - 0.2, `singularity well must refund cooldown on kill (${evoCd} vs base ${baseCd})`);
    }
    // Cinder Aura / Cataclysm: ignite ticks inside the aura.
    {
      const run = (evolved) => {
        rank5('cinder_aura', evolved);
        p.aurasOn = 1;
        const d = dummyAt(p.x + 30, p.y);
        tick(120);
        return { dmg: dmgTaken(d), burn: d.burn ?? 0 };
      };
      const base = run(false);
      const evo = run(true);
      assert.ok(evo.dmg > base.dmg * 1.2, `cinder aura cataclysm damage (${evo.dmg} vs base ${base.dmg})`);
      assert.ok(evo.burn > base.burn * 2, `cinder aura cataclysm must ignite far harder (${evo.burn} vs base ${base.burn})`);
    }
    // Rime Aura / Glacier: freezes (then shatters) inside the aura.
    {
      const run = (evolved) => {
        rank5('rime_aura', evolved);
        p.aurasOn = 1;
        const d = dummyAt(p.x + 30, p.y);
        let frozen = false;
        for (let i = 0; i < 180; i++) {
          tick(1);
          if ((d.frozen ?? 0) > 0) frozen = true;
        }
        return { dmg: dmgTaken(d), frozen };
      };
      const base = run(false);
      const evo = run(true);
      assert.ok(evo.dmg > base.dmg * 2.5, `rime glacier damage (${evo.dmg} vs base ${base.dmg})`);
      assert.ok(evo.frozen, 'rime glacier must freeze a monster inside the aura');
    }
    // Zeal Aura / Tempest: lightning arcs between monsters near you.
    {
      const run = (evolved) => {
        rank5('zeal_aura', evolved);
        p.aurasOn = 1;
        dummyAt(p.x + 25, p.y);
        const far = dummyAt(p.x + 60, p.y);
        tick(40);
        return dmgTaken(far);
      };
      assert.equal(run(false), 0, 'plain zeal must not damage');
      assert.ok(run(true) > 0, 'zeal tempest must arc lightning to a second monster');
    }
    // War Cry / Overclock: the cry echoes itself, and carries an extra charge.
    {
      const run = (evolved) => {
        rng(24680); // same damage rolls for both runs: the comparison must not ride the RNG stream
        rank5('war_cry', evolved);
        p.viralAuto = true;
        const d = dummyAt(p.x + 35, p.y);
        const pin = () => { d.x = p.x + 35; d.y = p.y; d.vx = d.vy = 0; };
        let echoes = 0;
        for (let i = 0; i < 180 && p.warCries === 0; i++) {
          pin();
          tick(1);
          echoes = engine.echoes.filter((e) => e.skillId === 'war_cry').length;
        }
        assert.ok(p.warCries > 0, 'war cry must cast');
        const charges = chargesOf(p, 0);
        const hpAfterCast = d.hp;
        p.viralAuto = false; // no weapon auto-fire inside the measurement window
        for (let i = 0; i < 40; i++) { pin(); tick(1); }
        return { echoes, charges, extraDamage: hpAfterCast - d.hp };
      };
      const base = run(false);
      const evo = run(true);
      assert.equal(base.echoes, 0, 'plain war cry must not echo');
      assert.ok(evo.echoes >= 1, 'overclock war cry must echo itself');
      assert.ok(evo.charges > base.charges, 'overclock must add a charge');
      assert.ok(evo.extraDamage > base.extraDamage, 'echoed cry must hit again');
    }
    // Ash Skin / Bastion: grants Ward on cast, and never cools Heat in Last Stand.
    {
      const run = (evolved) => {
        rank5('ash_skin', evolved);
        p.viralAuto = true;
        dummyAt(p.x + 35, p.y);
        p.heat = 50;
        for (let i = 0; i < 180 && p.ashSkin === 0; i++) tick(1);
        assert.ok(p.ashSkin > 0, 'ash skin must cast');
        p.viralAuto = false;
        return { ward: p.ward, heat: p.heat };
      };
      const base = run(false);
      const evo = run(true);
      assert.equal(base.ward, 0, 'plain ash skin grants no Ward');
      assert.ok(evo.ward >= 12, `bastion ash skin must grant Ward (${evo.ward})`);
      assert.equal(evo.heat, base.heat, 'bastion must not cool Heat in Last Stand');
    }
  }

  // Caps corner states: full house offers only rank-ups; nothing-left offers nothing.
  {
    const p = freshRunPlayer();
    p.gear.skills = ['fireball', 'pyre_pillar', 'cinder_well', 'cinder_aura'];
    for (const id of p.gear.skills) p.relics[`skill:${id}`] = 1;
    for (const id of RUN_RELIC_POOL.slice(0, 4)) p.relics[id] = 3;
    const offers = rollUpgradeChoices(p, 3, false);
    assert.ok(offers.every((o) => o.id.startsWith('skill:')), 'four skills + four relics: only upgrades left');
    for (const id of p.gear.skills) p.relics[`skill:${id}`] = 5;
    // Ready evolutions are still offered (before any heal fallback), one per draft.
    const evoOffers = rollUpgradeChoices(p, 3, false);
    assert.equal(evoOffers.length, 1, 'maxed everything: the ready Evolve card is offered');
    assert.ok(evoOffers[0].id.startsWith('evo:'), 'maxed everything: offer is the evolution');
    for (const ready of runEvolutionReady(p)) grantRelic(p, getUpgradeById(`evo:${ready.evolutionId}:${ready.skillId}`));
    assert.deepEqual(rollUpgradeChoices(p, 3, false), [], 'nothing left after evolutions taken: heal fallback upstream');
  }

  // Release numbers are the pre-Round-10 numbers — pressed through Space with a rank-5 skill in
  // slot 0 at full Heat: the slot's boosted power (1.69 + Split/Scorch) must not touch Release.
  {
    store.clear();
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    const p = engine.player;
    assert.deepEqual(p.gear.skills, ['', '', '', ''], 'survive run starts with empty slots');
    p.gear.skills[0] = 'fireball';
    p.relics['skill:fireball'] = 5;
    const dummy = createEnemy('mini_slime', 1, engine.room.tiles, [], { x: p.x + 30, y: p.y }, 0);
    dummy.state = 'chase';
    dummy.hp = dummy.maxHp = 10000;
    engine.enemies = [dummy];
    p.heat = 100;
    p.releaseReadyAt = 0;
    const ringsBefore = engine.flareRings.length;
    engine.input.casts = 1; // Space / right-click
    engine.hitStopTimer = 0;
    engine.update(1 / 60);
    assert.equal(engine.flareRings[ringsBefore]?.maxRadius, 260, 'full-bar Release radius unchanged');
    assert.equal(dummy.hp, 10000 - 265, 'full-bar Release damage unchanged from starter stats, rank-5 slot 0 or not');
    assert.equal(p.heat, 0, 'Release spends all Heat');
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

  // Hub loadout after a REAL engine run that ends in death (not just simulated grants).
  {
    const before = JSON.stringify(gearFor('wand'));
    const engine = new GameEngine(silent);
    engine.selectedMission = { kind: 'survive', place: 1 };
    engine.startNewRun();
    const p = engine.player;
    assert.deepEqual(p.gear.skills, ['', '', '', ''], 'real survive run starts with empty slots');
    grantRelic(p, getUpgradeById('skill:fireball'));
    grantRelic(p, getUpgradeById('skill:zeal_aura'));
    grantRelic(p, getUpgradeById('rapid_cast'));
    p.runTime = 540;
    for (let i = 0; i < 30; i++) {
      engine.hitStopTimer = 0;
      engine.update(1 / 60);
    }
    engine.saveRecords(false); // the wipe check saves records before game-over in the real loop
    engine.setMode('gameover');
    assert.equal(engine.mode, 'gameover');
    assert.equal(JSON.stringify(gearFor('wand')), before, 'hub loadout changed by a run that ended in death');
  }

  console.log('All Last Stand run-build checks passed.');
} finally {
  await server.close();
}
process.exit();
