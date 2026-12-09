// What the numbers in src/game/balance.ts add up to.
//   node scripts/balance.mjs [mission-log.json]
// The log comes from Records > Copy mission log. Without it, income is guessed.
import { readFileSync } from 'node:fs';
import { transformWithEsbuild } from 'vite';

const file = new URL('../src/game/balance.ts', import.meta.url);
const { code } = await transformWithEsbuild(readFileSync(file, 'utf8'), 'balance.ts', { loader: 'ts' });
const { PACE, MASTERY, FORGE, MATERIAL_REWARDS, DIFFICULTY, DROPS, FORMS } = await import(
  `data:text/javascript,${encodeURIComponent(code)}`
);

/** Used until there is a log. A guess, not a measurement. */
const GUESS = { minutes: 10, winRate: 0.7, gold: 100 };
/** Time in the hub between missions. */
const HUB_MINUTES = 2;
const HEROES = 3;

const average = (list, of) => list.reduce((sum, r) => sum + of(r), 0) / list.length;
const path = process.argv[2];
const log = path ? JSON.parse(readFileSync(path, 'utf8')) : [];
const play = log.length
  ? {
      minutes: average(log, (r) => r.seconds / 60),
      winRate: average(log, (r) => (r.result === 'won' ? 1 : 0)),
      gold: average(log, (r) => r.gold),
    }
  : GUESS;

const hoursFor = (missions) => (missions * (play.minutes + HUB_MINUTES)) / 60;
const line = (label, missions) =>
  console.log(`${label.padEnd(36)}${String(Math.ceil(missions)).padStart(5)} missions${hoursFor(missions).toFixed(1).padStart(8)} h`);

console.log(log.length ? `From ${log.length} logged missions:` : 'No log given, so these are GUESSES:');
console.log(`  ${play.minutes.toFixed(1)} min a mission, ${Math.round(play.winRate * 100)}% won, ${Math.round(play.gold)} gold each`);
console.log(`Pace ${PACE}, monster health x${DIFFICULTY.monsterHealth}, boss health x${DIFFICULTY.bossHealth}\n`);

const totalXp = Array.from({ length: MASTERY.maxLevel - 1 }, (_, i) => MASTERY.firstLevel + i * MASTERY.perLevel).reduce((a, b) => a + b, 0);
const winXp = (MASTERY.winXp.hunt + MASTERY.winXp.survive) / 2;
const perMission = winXp * (play.winRate + (1 - play.winRate) * MASTERY.failedShare);
const mastery = totalXp / perMission;
line(`One hero to mastery ${MASTERY.maxLevel}`, mastery);
line(`All ${HEROES} heroes`, mastery * HEROES);

console.log('\nSkill forms, with the skill on a key:');
const counts = play.winRate + (1 - play.winRate) * MASTERY.failedShare;
FORMS.missions.forEach((needed, i) => line(`  form ${i + 1} (counts as ${needed})`, needed / counts));

const dustPerFailSurvive = MATERIAL_REWARDS.survive.perMinute.dust * 4;
const ironPerFailSurvive = Math.floor(MATERIAL_REWARDS.survive.perMinute.iron * 4);
const craftArmour = FORGE.craft.foundation.armour;
console.log(`\nFoundation armour craft (${craftArmour.dust} Dust, ${craftArmour.iron} Iron):`);
line('  from 4-min failed Last Stands', Math.max(craftArmour.dust / dustPerFailSurvive, craftArmour.iron / ironPerFailSurvive));

const unlockSlot = ['foundation', 'synergy', 'ascension'].reduce(
  (acc, st) => ({
    dust: acc.dust + (FORGE.unlock[st].weapon.dust ?? 0),
    soul: acc.soul + (FORGE.unlock[st].weapon.soul ?? 0),
    heart: acc.heart + (FORGE.unlock[st].weapon.heart ?? 0),
    sigil: acc.sigil + (FORGE.unlock[st].weapon.sigil ?? 0),
  }),
  { dust: 0, soul: 0, heart: 0, sigil: 0 }
);
console.log(
  `\nUnlocking 1 mod per stage on a weapon: ${unlockSlot.dust} Dust, ${unlockSlot.soul} Soul, ${unlockSlot.heart} Heart, ${unlockSlot.sigil} Sigil`
);

const HUNT = { champions: 3, elites: 18, tombs: 1.5 };
const { gems } = DROPS;
const perHunt = gems.boss + HUNT.champions * gems.championChance + HUNT.elites * gems.eliteChance + HUNT.tombs * gems.tombChance;
console.log(`\nGems in a won hunt: ${perHunt.toFixed(1)} (kill counts are a guess)`);
