/**
 * Gameplay Overhaul opening suite: the first minute in Last Stand, measured.
 * An idle hero must see kills quickly, then be reached and hurt by the horde;
 * a hero who kites away from the nearest monster and releases at 85+ Heat must
 * do clearly better. Seeds are fixed, so these numbers are reproducible.
 * Usage: npm run test:opening
 */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const load = (p) => server.ssrLoadModule(p);
  await load('/src/game/skills/index.ts');
  const { GameEngine } = await load('/src/game/engine/GameEngine.ts');
  const silent = new Proxy({}, { get: () => () => undefined });
  const seedFn = (n) => {
    let s = (n * 2654435761) >>> 0;
    Math.random = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const visible = (p, e) => Math.abs(e.x - p.x) <= 310 && e.y - p.y >= -350 && e.y - p.y <= 200;

  function runScenario(name, seed) {
    seedFn(seed);
    store.clear();
    const engine = new GameEngine(silent);
    engine.startViralLastStand();
    const p = engine.player;
    const m = { firstVisible: null, firstVisibleKill: null, firstDamage: null, firstOverdrive: null, firstBurnout: null, kills15: null, hp60: null, kills60: null };
    let prevPos = new Map();
    for (let frame = 0; frame < 60 * 61 && engine.mode === 'playing'; frame++) {
      const inp = engine.input;
      inp.up = inp.down = inp.left = inp.right = false;
      if (name === 'kite') {
        let nearest = null;
        let nd = Infinity;
        for (const e of engine.enemies) {
          if (e.hp <= 0 || e.asleep || e.state === 'spawning') continue;
          const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
          if (d < nd) {
            nd = d;
            nearest = e;
          }
        }
        if (nearest) {
          inp.left = nearest.x > p.x + 4;
          inp.right = nearest.x < p.x - 4;
          inp.up = nearest.y > p.y + 4;
          inp.down = nearest.y < p.y - 4;
          if (nd < 90 * 90 && Math.random() < 0.02) inp.dashPressed = true;
        }
        if (p.heat >= 85) inp.casts |= 1;
      }
      if (p.draftChoices.length > 0) engine.pickUpgrade(0);
      engine.update(1 / 60);
      const now = p.runTime;
      if (m.firstVisible === null && engine.enemies.some((e) => e.hp > 0 && !e.asleep && e.state !== 'spawning' && visible(p, e))) m.firstVisible = now;
      if (m.firstDamage === null && p.hp < p.maxHp) m.firstDamage = now;
      if (m.firstOverdrive === null && p.inOverdrive) m.firstOverdrive = now;
      if (m.firstBurnout === null && (p.burntOut || p.burnoutTimer > 0)) m.firstBurnout = now;
      const nowPos = new Map();
      for (const e of engine.enemies) if (e.hp > 0) nowPos.set(e.id, { x: e.x, y: e.y });
      for (const [id, pos] of prevPos) {
        if (!nowPos.has(id) && visible(p, pos) && m.firstVisibleKill === null) m.firstVisibleKill = now;
      }
      prevPos = nowPos;
      if (m.kills15 === null && now >= 15) m.kills15 = p.kills;
      if (m.kills60 === null && now >= 60) {
        m.kills60 = p.kills;
        m.hp60 = p.hp;
      }
    }
    m.kills15 ??= p.kills;
    m.kills60 ??= p.kills;
    m.hp60 ??= p.hp;
    return m;
  }

  const seeds = [11, 22, 33];
  const idle = seeds.map((s) => runScenario('idle', s));
  const kite = seeds.map((s) => runScenario('kite', s));

  for (const [label, runs] of [['idle', idle], ['kite', kite]]) {
    for (const [i, m] of runs.entries()) {
      assert.ok(m.firstVisible !== null && m.firstVisible < 3, `${label} seed ${seeds[i]}: first visible enemy at ${m.firstVisible}`);
      assert.ok(m.firstVisibleKill !== null && m.firstVisibleKill < 8, `${label} seed ${seeds[i]}: first visible kill at ${m.firstVisibleKill}`);
      assert.ok(m.kills15 >= 30, `${label} seed ${seeds[i]}: only ${m.kills15} kills by 15s`);
    }
  }
  for (const [i, m] of idle.entries()) {
    assert.ok(m.firstDamage !== null && m.firstDamage <= 30, `idle seed ${seeds[i]}: never hurt by 30s (firstDamage ${m.firstDamage})`);
    assert.ok(m.firstOverdrive !== null && m.firstOverdrive >= 5 && m.firstOverdrive <= 25, `idle seed ${seeds[i]}: Overdrive at ${m.firstOverdrive}`);
  }
  assert.ok(idle.filter((m) => m.firstBurnout !== null && m.firstBurnout <= 30).length >= 2, 'holding Heat idle must burn out');
  for (const [i, m] of kite.entries()) {
    assert.ok(m.hp60 >= 74, `kite seed ${seeds[i]}: hp60 ${m.hp60} (kiting should stay ahead of the horde)`);
    assert.ok(m.kills60 > idle[i].kills60, `kite seed ${seeds[i]}: kills60 ${m.kills60} should beat idle ${idle[i].kills60}`);
    assert.ok(m.firstDamage === null || idle[i].firstDamage === null || m.firstDamage > idle[i].firstDamage, `kite seed ${seeds[i]}: hurt earlier than idle`);
  }
  console.log('idle:', idle.map((m) => `dmg@${m.firstDamage?.toFixed(0)}s od@${m.firstOverdrive?.toFixed(0)}s hp60=${m.hp60} k60=${m.kills60}`).join(' | '));
  console.log('kite:', kite.map((m) => `dmg@${m.firstDamage?.toFixed(0) ?? 'never'} hp60=${m.hp60} k60=${m.kills60}`).join(' | '));
  console.log('All opening (Gameplay Overhaul baseline) checks passed.');
} finally {
  await server.close();
}
process.exit();
