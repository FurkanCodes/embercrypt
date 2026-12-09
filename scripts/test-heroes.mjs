/**
 * Phase 2 Hero Parity regression suite (Ash Marauder & Solarian Knight).
 * Usage: node scripts/test-heroes.mjs
 */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const load = (p) => server.ssrLoadModule(p);
  await load('/src/game/skills/index.ts');
  const { PASSIVES, BRANCH_LENGTH } = await load('/src/game/passives.ts');
  const { readGear } = await load('/src/game/gear.ts');
  const { createInitialPlayer } = await load('/src/game/engine/helpers.ts');
  const { GameEngine } = await load('/src/game/engine/GameEngine.ts');
  const { generateHubRoom, HUB_SPAWN } = await load('/src/game/hub.ts');
  const { damagePlayer, addHeat } = await load('/src/game/engine/combat.ts');
  const { updateAuras } = await load('/src/game/engine/casting.ts');
  const { getSkill } = await load('/src/game/skills/index.ts');
  const { createEnemy } = await load('/src/game/rooms.ts');

  const silent = new Proxy({}, { get: () => () => undefined });
  const take = (branch, count) => Array.from({ length: count }, (_, i) => `${branch}.${i + 1}`);

  // 1. Structural check: 3 branches x 8 nodes, preserved branch ids across all 3 heroes.
  assert.deepEqual(PASSIVES.wand.map((b) => b.id), ['inferno', 'gravity', 'lantern']);
  assert.deepEqual(PASSIVES.scattergun.map((b) => b.id), ['powder', 'scrapper', 'furnace']);
  assert.deepEqual(PASSIVES.lance.map((b) => b.id), ['oath', 'dawn', 'lancer']);
  for (const hero of ['wand', 'scattergun', 'lance']) {
    for (const branch of PASSIVES[hero]) {
      assert.equal(branch.nodes.length, BRANCH_LENGTH);
    }
  }

  // 2. Marauder: Armour nodes, Chain Hook Pull + Compression, Scrapper dash reload + Shock, Furnace Overdrive/Burnout.
  {
    const gear = readGear(
      {
        skills: ['chain_hook', 'blast_keg', 'breach_charge', 'cinder_aura'],
        gems: [[], [], [], []],
        forms: ['', '', '', ''],
        passives: [...take('scrapper', 5), ...take('powder', 4), ...take('furnace', 4)],
      },
      'scattergun'
    );
    // Note: readPassives caps at 12 points (8 + 4), so test dedicated builds.
    assert.equal(gear.passives.length, 12);

    const engine = new GameEngine(silent);
    engine.mode = 'playing';
    const hub = generateHubRoom();
    engine.room = hub.room;
    const p = createInitialPlayer('p1', 0, 'P1', 'scattergun', 0, readGear({ skills: ['chain_hook', 'blast_keg', 'breach_charge', 'cinder_aura'], gems: [[], [], [], []], forms: ['', '', '', ''], passives: [...take('scrapper', 5), ...take('powder', 4)] }, 'scattergun'));
    Object.assign(p, HUB_SPAWN);
    assert.equal(p.armour, 115); // scrapper.2 (+60) + powder.4 (+55)
    assert.equal(p.maxHp, 120); // 80 + 20 passive + 20 scrapper.1

    const elite = createEnemy('brute', 1, hub.room.tiles, [], { x: p.x + 40, y: p.y }, 0);
    elite.elite = true;
    elite.asleep = false;
    elite.state = 'chase';
    engine.players = [p];
    engine.enemies = [elite];

    // Chain Hook applies Pull & builds Compression on elites/bosses.
    p.aimAngle = 0;
    getSkill('chain_hook').cast({ host: engine, p, empowered: false, boost: { slot: 0, power: 1, size: 1, gems: [], fed: { sec: 0 } } });
    assert.ok((elite.pulled ?? 0) > 0, 'Chain Hook must apply Pulled');
    assert.ok((elite.compression ?? 0) > 0, 'Chain Hook must build Compression on elites');

    // Scrapper 5: dashing reloads immediately and empowers next volley with Shock.
    p.fireTimer = 0.5;
    p.input.dashPressed = true;
    engine.update(1 / 60);
    assert.equal(p.fireTimer, 0, 'scrapper.5 should reset fireTimer on dash');
    assert.equal(p.scrapperLoaded, true, 'scrapper.5 should arm next volley');
    engine.input.firing = true;
    engine.input.mouseScreenX = elite.x - engine.camX;
    engine.input.mouseScreenY = elite.y - engine.camY;
    engine.update(1 / 60);
    engine.input.firing = false;
    assert.ok(engine.projectiles.some((pr) => pr.forgeTag === 'scrapper_shock'));

    // Furnace 2 & 7: Overdrive grants Ward, Burnout unleashes fire wave + Ward.
    const fp = createInitialPlayer('p2', 0, 'P2', 'scattergun', 0, readGear({ skills: ['blast_keg', 'powder_trail', 'breach_charge', 'cinder_aura'], gems: [[], [], [], []], forms: ['', '', '', ''], passives: take('furnace', 8) }, 'scattergun'));
    Object.assign(fp, HUB_SPAWN);
    engine.players = [fp];
    fp.heat = 51;
    engine.update(1 / 60);
    assert.ok(fp.ward >= 18, 'furnace.2 should grant Ward when entering Overdrive');
    elite.x = fp.x + 35;
    elite.y = fp.y;
    elite.hp = elite.maxHp;
    elite.mark = undefined;
    const prevHp = elite.hp;
    addHeat(engine, fp, 60);
    assert.ok(fp.burnoutTimer > 2, 'furnace.6 + furnace.8 should extend rage Burnout');
    assert.ok(elite.hp < prevHp && elite.mark === 'fire', 'furnace.7 should emit fire wave & ignite');
  }

  // 3. Knight: Oath melee parry + perfect cooldown reset, Dawn co-op Sanctuary Aura, Lancer dash crit & Shock.
  {
    const engine = new GameEngine(silent);
    engine.mode = 'playing';
    const hub = generateHubRoom();
    engine.room = hub.room;

    const kGear = readGear(
      {
        skills: ['aegis_parry', 'oath_seal', 'sunfall', 'zeal_aura'],
        gems: [[], [], [], []],
        forms: ['', '', '', ''],
        passives: [...take('oath', 8), ...take('dawn', 4)],
      },
      'lance'
    );
    const k = createInitialPlayer('k1', 0, 'Knight', 'lance', 0, kGear);
    Object.assign(k, HUB_SPAWN);
    assert.equal(k.armour, 110); // oath.1 (65) + dawn.4 (45)
    const ally = createInitialPlayer('a1', 1, 'Ally', 'wand', 0, readGear({}, 'wand'));
    ally.x = k.x + 20;
    ally.y = k.y;
    const foe = createEnemy('skeleton', 1, hub.room.tiles, [], { x: k.x + 24, y: k.y }, 0);
    foe.asleep = false;
    foe.state = 'chase';
    engine.players = [k, ally];
    engine.enemies = [foe];

    // Raise Aegis Parry -> oath.2 grants 14 Ward immediately.
    k.cooldowns[1] = 5;
    getSkill('aegis_parry').cast({ host: engine, p: k, empowered: false, boost: { slot: 0, power: 1, size: 1, gems: [], fed: { sec: 0 } } });
    assert.ok(k.ward >= 14, 'oath.2 should grant Ward when raising Aegis Parry');

    // Incoming melee hit within 0.16s triggers Perfect Parry -> blocks damage, resets other cooldowns (oath.8), Shocks & chills foe.
    const hpBefore = k.hp;
    damagePlayer(engine, k, 30, foe.x, foe.y);
    assert.equal(k.hp, hpBefore, 'Aegis Parry must block melee damage');
    assert.equal(k.cooldowns[1], 0, 'oath.8 perfect melee parry must reset other skill cooldowns');
    assert.ok(foe.hp < foe.maxHp, 'Parry counter must damage nearby foe');

    // Dawn.2 Sanctuary Aura grants Ward to both Knight and nearby ally.
    k.ward = 0;
    ally.ward = 0;
    k.gear = readGear({ skills: ['dawn_banner', 'oath_seal', 'sunfall', 'cinder_aura'], gems: [[], [], [], []], forms: ['', '', '', ''], passives: take('dawn', 4) }, 'lance');
    k.aurasOn = 1 << 3;
    engine.time = 1.0;
    updateAuras(engine, 0.5);
    assert.ok(k.ward >= 4 && ally.ward >= 4, 'dawn.2 Sanctuary Aura should shield Knight and nearby co-op ally');

    // Lancer 2, 4, 5: dash grants Ward, guaranteed crit next volley, and Shocks passed-through enemies.
    engine.hitStopTimer = 0;
    engine.inHitStop = false;
    const l = createInitialPlayer('l1', 0, 'Lancer', 'lance', 0, readGear({ skills: ['sunfall', 'oath_seal', 'aegis_parry', 'zeal_aura'], gems: [[], [], [], []], forms: ['', '', '', ''], passives: take('lancer', 8) }, 'lance'));
    Object.assign(l, HUB_SPAWN);
    engine.players = [l];
    engine.enemies = [foe];
    foe.state = 'chase';
    foe.hp = foe.maxHp;
    foe.mark = undefined;
    foe.x = l.x + 12;
    foe.y = l.y;
    engine.input.right = true;
    engine.input.dashPressed = true;
    engine.update(1 / 60);
    engine.input.right = false;
    assert.ok(l.ward >= 12, 'lancer.2 should grant Ward on dash');
    assert.equal(l.lancerCrit, true, 'lancer.4 should prime guaranteed crit');
    assert.equal(foe.mark, 'lightning', 'lancer.5 should Shock enemies passed through');
  }

  console.log('All Phase 2 Hero Parity checks passed.');
} finally {
  await server.close();
}
process.exit();
