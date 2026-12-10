/**
 * Plays whole missions (boss hunts unless told otherwise) with the arena's builds and bot, with relics and without.
 * The bot is simple: it compares builds, and says nothing about how hard a person will find it.
 * Usage: node scripts/mission.mjs [tier] [runs] [build name] [--survive or --descent] [--sources]
 */
import { createServer } from 'vite';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const tier = Number(args[0] ?? 1);
const runs = Number(args[1] ?? 4);
const only = args[2];
const showSources = process.argv.includes('--sources');
const kind = process.argv.includes('--survive') ? 'survive' : process.argv.includes('--descent') ? 'descent' : 'hunt';
const BUILDS = [
  'No build',
  'Random builds',
  'All damage',
  'All defence',
  'Attack speed',
  'Wildfire',
  'Shatter',
  'Singularity',
  'Frozen Furnace',
  'Powder Keg',
  'Scrapper Bruiser',
  'Furnace Rage',
  'Oath Parry',
  'Dawn Aura',
  'Storm Lancer',
];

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
  const { runMission } = await load('/src/game/arena.ts');
  const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
  console.log(`Tier ${tier} ${kind}, ${runs} runs each.`);
  for (const build of BUILDS) {
    if (only && !build.toLowerCase().includes(only.toLowerCase())) continue;
    for (const relics of [false, true]) {
      const of = Array.from({ length: runs }, (_, run) => runMission({ engine: () => new GameEngine(silent), seed, tier, run, build, relics, kind, limit: kind === 'descent' ? 1500 : 900, frame: 1 / 60, viral: process.argv.includes('--viral') }));
      const won = of.filter((r) => r.won);
      const causes = of.filter((r) => !r.won).map((r) => r.killedBy);
      console.log(
        `${build.padEnd(15)} ${relics ? 'relics   ' : 'no relics'}  won ${won.length}/${runs}  ${won.length ? `in ${mean(won.map((r) => r.sec)).toFixed(0)}s` : `lasted ${mean(of.map((r) => r.sec)).toFixed(0)}s`}  seals ${mean(of.map((r) => r.seals)).toFixed(1)}  at boss ${of.filter((r) => r.boss).length}  boss left ${Math.round(100 * mean(of.map((r) => r.bossLeft)))}%  lowest ${mean(of.map((r) => r.lowest)).toFixed(0)}  taken ${mean(of.map((r) => r.taken)).toFixed(0)}  ward ${mean(of.map((r) => r.warded)).toFixed(0)}  revived ${mean(of.map((r) => r.revived)).toFixed(1)}  picks ${mean(of.map((r) => r.taken_relics)).toFixed(1)}${causes.length ? `  lost to ${causes.join(', ')}` : ''}`,
      );
      if (!showSources) continue;
      const sum = {};
      for (const r of of) for (const [k, v] of Object.entries(r.sources)) sum[k] = (sum[k] ?? 0) + v;
      const all = Object.values(sum).reduce((a, b) => a + b, 0);
      console.log(`    ${Object.entries(sum).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round((100 * v) / all)}%`).join(', ')}`);
    }
  }
} finally {
  await server.close();
}
process.exit();
