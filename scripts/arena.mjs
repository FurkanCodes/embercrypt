/**
 * Fights the same five encounters with different Mage builds and says how each did.
 * The real game runs, undrawn, with fixed seeds and the same simple bot for everyone. It
 * compares builds; it says nothing about how hard the game is for a person.
 * Usage: node scripts/arena.mjs [tier] [runs] [build name] [--sources]
 */
import { createServer } from 'vite';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const showSources = process.argv.includes('--sources');
const showHits = process.argv.includes('--hits');
const tier = Number(args[0] ?? 3);
const runs = Number(args[1] ?? 6);
const only = args[2];
const LIMIT_SEC = 150;
const FRAME = 1 / 60;

/** Math.random, but the same every time. */
function seed(n) {
  let s = (n * 2654435761) >>> 0;
  Math.random = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const load = (path) => server.ssrLoadModule(path);
  const silent = new Proxy({}, { get: () => () => undefined });
  await load('/src/game/skills/index.ts');
  const { GameEngine } = await load('/src/game/engine/GameEngine.ts');
  const { runArena, hitTable } = await load('/src/game/arena.ts');
  if (showHits) {
    // The Mage's armour and Ward as a build could have them: Dense Matter is 60, and a Vital Vessel adds 20.
    const defences = [
      { name: 'No defence', armour: 0, ward: 0 },
      { name: 'Dense Matter', armour: 60, ward: 0 },
      { name: 'Ward 30', armour: 0, ward: 30 },
      { name: 'Both', armour: 60, ward: 30 },
    ];
    for (const t of [1, 3]) {
      console.log(`\nTier ${t}: health lost to one hit`);
      for (const { name, shares } of hitTable(() => new GameEngine(silent), t, defences)) {
        console.log(`  ${name.padEnd(13)} ${shares.map(([k, v]) => `${k} ${Math.round(100 * v)}%`).join(', ')}`);
      }
    }
    process.exit();
  }
  const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
  const results = runArena({ engine: () => new GameEngine(silent), seed, tier, runs, only, limit: LIMIT_SEC, frame: FRAME, viral: process.argv.includes('--viral') });
  const encounters = [...new Set(results.map((r) => r.encounter))];
  const builds = [...new Set(results.map((r) => r.build))];
  console.log(`Tier ${tier}, ${runs} runs each. Seconds to win (share won), damage taken with no death, damage a second.`);
  for (const build of builds) {
    console.log(`\n${build}`);
    for (const encounter of encounters) {
      const of = results.filter((r) => r.build === build && r.encounter === encounter);
      const won = of.filter((r) => r.cleared);
      const line = `  ${encounter.padEnd(16)} ${(won.length ? mean(won.map((r) => r.sec)).toFixed(1) : '-').padStart(6)}s  won ${`${Math.round((100 * won.length) / of.length)}%`.padStart(4)}  survived ${`${Math.round(100 * mean(of.map((r) => (r.lived ? 1 : 0))))}%`.padStart(4)}  dps ${mean(of.map((r) => r.dealt / r.sec)).toFixed(0).padStart(4)}  taken/s ${mean(of.map((r) => r.taken / r.sec)).toFixed(1)}  ward ${mean(of.map((r) => r.warded)).toFixed(0)}  burnouts ${mean(of.map((r) => r.burnouts)).toFixed(1)}  lowest ${mean(of.map((r) => r.lowest)).toFixed(0)}  left ${Math.round(100 * mean(of.map((r) => r.left)))}%`;
      console.log(line);
      if (!showSources) continue;
      const sum = {};
      for (const r of of) for (const [k, v] of Object.entries(r.sources)) sum[k] = (sum[k] ?? 0) + v;
      const all = Object.values(sum).reduce((a, b) => a + b, 0);
      console.log(`      ${Object.entries(sum).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round((100 * v) / all)}%`).join(', ')}`);
    }
  }
} finally {
  await server.close();
}
process.exit();
