/**
 * Release-timing verifier (Step 1 pass criterion): 3 seeds × 5 min, starter gear via startViralLastStand.
 * Strategies: never Release / spam Release / release at Heat≥85 ("just before Burnout") /
 * wait for Burnout, then press Space to cool down.
 *   node scripts/verify-heat.mjs              mortal bot, drafts picked (first card)
 *   NO_DRAFT=1 node scripts/verify-heat.mjs   starter gear only (isolates the Heat economy)
 *   GOD=1 NO_DRAFT=1 node ...                 fixed 300s, no death variance (pure DPS signal)
 */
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
  const { updateSettings } = await load('/src/game/settings.ts');
  const silent = new Proxy({}, { get: () => () => undefined });

  function run(seed, strategy) {
    store.clear();
    updateSettings({ releaseLessonSeen: true }); // no lesson slow-mo distorting bot runs
    let s = seed * 7919 + 13;
    Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const engine = new GameEngine(silent);
    engine.areaSeed = seed;
    engine.startViralLastStand();
    let taken = 0;
    engine.onHurt = (lost) => { taken += lost; };
    let frames = 0;
    let releases = 0;
    let prevHeat = 0;
    while (frames < 60 * 300 && engine.mode === 'playing') {
      const p = engine.player;
      if (process.env.GOD) { p.hp = p.maxHp; p.invulnTimer = 1; }
      if (process.env.NO_DRAFT) p.draftChoices = [];
      else if (p.draftChoices.length > 0) engine.pickUpgrade(0);
      let nearest = null; let nd = 420;
      for (const e of engine.enemies) {
        if (e.hp <= 0 || e.asleep) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < nd) { nd = d; nearest = e; }
      }
      let xp = null; let xd = 170;
      for (const it of engine.pickups) {
        if (it.kind !== 'xp') continue;
        const d = Math.hypot(it.x - p.x, it.y - p.y);
        if (d < xd) { xd = d; xp = it; }
      }
      if (p.localModal === 'shrine') engine.chooseShrineOption(2);
      const inp = engine.input;
      const tx = xp ? xp.x : nearest ? p.x + (p.x - nearest.x) : p.x;
      const ty = xp ? xp.y : nearest ? p.y + (p.y - nearest.y) : p.y;
      inp.left = tx < p.x - 10; inp.right = tx > p.x + 10; inp.up = ty < p.y - 10; inp.down = ty < -10 + p.y;
      if (nearest && nd < 80 && frames % 130 === 0) inp.dashPressed = true;
      if (strategy === 'spam') inp.casts |= 1;
      else if (strategy === 'jit' && p.heat >= 85) inp.casts |= 1;
      else if (strategy === 'wait' && p.burntOut) inp.casts |= 1;
      engine.update(1 / 60);
      frames++;
      if (prevHeat >= 15 && p.heat < 2) releases++;
      prevHeat = p.heat;
    }
    return {
      seed, strategy,
      sec: Math.round(engine.player.runTime),
      kills: engine.player.kills,
      level: engine.partyLevel,
      burnouts: engine.combatReports['p1']?.burnouts ?? 0,
      releases,
      taken,
      died: engine.mode === 'gameover',
    };
  }

  const strategies = ['never', 'spam', 'jit', 'wait'];
  let wins = 0;
  const rows = [];
  for (const seed of [7, 42, 1234, 99, 2024, 555]) {
    const per = strategies.map((st) => run(seed, st));
    rows.push(...per);
    const [never, spam, jit, wait] = per;
    const win = jit.kills > never.kills && jit.kills > wait.kills;
    if (win) wins++;
    console.log(`seed ${seed}: never=${never.kills}k/${never.sec}s dmg=${never.taken} burn=${never.burnouts} | spam=${spam.kills}k/${spam.sec}s rel=${spam.releases} | wait100=${wait.kills}k/${wait.sec}s dmg=${wait.taken} rel=${wait.releases} | JIT=${jit.kills}k/${jit.sec}s dmg=${jit.taken} rel=${jit.releases} burn=${jit.burnouts} lvl=${jit.level} -> ${win ? 'JIT WINS' : 'FAIL'}`);
  }
  const avg = (f) => rows.reduce((a, r) => a + f(r), 0) / rows.length;
  const jitRows = rows.filter((r) => r.strategy === 'jit');
  const neverRows = rows.filter((r) => r.strategy === 'never');
  const jitTaken = jitRows.reduce((a, r) => a + r.taken, 0) / jitRows.length;
  const neverTaken = neverRows.reduce((a, r) => a + r.taken, 0) / neverRows.length;
  const dmgOk = jitTaken < neverTaken;
  console.log(`avg taken: JIT=${jitTaken.toFixed(0)} never=${neverTaken.toFixed(0)} -> ${dmgOk ? 'JIT takes less' : 'JIT takes MORE'}`);
  console.log(wins >= 5 ? `PASS: JIT beats never and wait-for-100 in ${wins}/6 seeds` : `FAIL: JIT beats never+wait100 in only ${wins}/6 seeds`);
} finally {
  await server.close();
}
