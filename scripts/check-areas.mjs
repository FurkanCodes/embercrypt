/**
 * Builds many areas and checks that the boss door, every reward and every pack can be reached.
 * Usage: node scripts/check-areas.mjs [how many per theme] [seed to print]
 */
import { createServer } from 'vite';

const count = Number(process.argv[2] ?? 500);
const show = process.argv[3];
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { planArea, findUnreachable } = await server.ssrLoadModule('/src/game/areas.ts');
  for (const theme of ['crypt', 'catacombs', 'sanctum']) {
    let bad = 0;
    const shapes = new Set();
    const floors = [];
    const pieces = {};
    let slowest = 0;
    let biggest = [0, 0];
    for (let seed = 1; seed <= count; seed++) {
      const t = performance.now();
      const plan = planArea(seed, theme);
      slowest = Math.max(slowest, performance.now() - t);
      const missing = findUnreachable(plan);
      const sides = plan.placed.filter((p) => p.piece.role === 'side');
      if (missing.length || !plan.placed.some((p) => p.piece.door) || !sides.length || sides.some((p) => !p.piece.reward)) {
        bad++;
        console.log(`${theme} seed ${seed}:`, missing.join(', ') || 'no door, or a side path without a reward');
      }
      shapes.add(plan.placed.map((p) => p.piece.name + p.mirrored).join());
      floors.push(plan.map.join('').replace(/[~#P]/g, '').length);
      pieces[plan.placed.length] = (pieces[plan.placed.length] ?? 0) + 1;
      biggest = [Math.max(biggest[0], plan.cols), Math.max(biggest[1], plan.rows)];
      if (String(seed) === show) console.log(plan.map.join('\n'));
    }
    floors.sort((a, b) => a - b);
    console.log(`${theme}: ${count} areas, ${bad} bad. Pieces used: ${JSON.stringify(pieces)}. Different orders: ${shapes.size}.`);
    console.log(`Floor tiles ${floors[0]}-${floors.at(-1)}, middle ${floors[count >> 1]}. Largest ${biggest.join('x')}. Slowest plan ${slowest.toFixed(0)} ms.`);
    if (bad) process.exitCode = 1;
  }
} finally {
  await server.close();
}
