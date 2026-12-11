# Last Stand design

Agreed 2026-12-11. Where this disagrees with `PLAN.md` or `VIRAL_SLICE.md`, this wins. All numbers are starting guesses until played.

## The game in one sentence

Mow down a growing horde as your Heat climbs, and choose when to release it before it burns you out.

- **Last Stand is the game.** Boss Hunt and the Descent are frozen: bug fixes only, unlocked by winning Last Stands.
- **Solo is tuned first.** Co-op has to keep working, and gets tuned once solo is fun.
- **First target:** the free web build and about 10 players given no instructions. If most start a third run unprompted, plan Steam. No mobile for now.
- **First content:** the Mage in the Crypt. The Marauder and Knight show as locked in Last Stand and become the first big unlocks.

## Controls

Move, dash and Release. Attacks and skills fire themselves. This is the only control scheme in Last Stand. Aiming stays in the other modes.

## Heat

| Heat | What happens |
|---|---|
| Rising | Kills fill it. It drains when you stop killing. |
| 60% | **Overdrive:** everything hits harder and turns blue. |
| Any time | **Release:** a blast that grows with your Heat, then Heat is 0. Never fires by itself. Space or right-click. |
| 100% | **Burnout:** skills and auras stop, basic attack weakened, Heat stays at 100. Press Space (or right-click) to cool down: no blast, Heat to 0, skills return 1.5s later. |

- Skills neither cost nor add Heat in Last Stand.
- Players learn four words only: Heat, Overdrive, Release, Burnout. "Flare" goes.

## A run

Twelve minutes, then the Warden. The order is the same every run, with something new about every 90 seconds.

| Time | What arrives |
|---|---|
| 0:00 | Slimes only, but plenty of them |
| 1:30 | Bat swarms |
| 2:30 | Skeletons |
| 4:00 | Mini-boss 1, then bloaters |
| 5:30 | Imps |
| 7:00 | Bone archers |
| 8:00 | Mini-boss 2, then ember leeches |
| 9:30 | Brutes |
| 11:00 | Everything, at full strength |
| 12:00 | The Warden |

Monster colours get hotter as the run goes on.

**The Warden:** new spawns drop to a trickle, which keeps Heat possible, and he walks to you. No gate or separate room. Killing him saves the win, then shows Victory with "Go home" or "Enter Extinction", the endless mode for records.

**Losing** keeps your loot. First runs should die around 4 to 6 minutes, and a first win should take 8 to 10 runs. Restarting takes one key and under three seconds.

### New monsters

| Monster | What it does | What you do |
|---|---|---|
| Bat swarm | Fast and weak, crosses the screen in a line | Dodge |
| Bloater | Slow, explodes on death and hurts other monsters too | Bait |
| Bone archer | Keeps its distance, fires slow arrows | Chase |
| Ember leech | Drains your Heat when close | Kill it first |

### Things to find

All three are marked on the map.

- **Chests:** pay gold, get a relic. Gold is spent during the run.
- **Risky shrines:** take a curse for a reward.
- **Altars:** stand beside one to charge it while the horde closes in.

## Builds

- A run starts with only the main attack. Level-ups offer skills and relics, up to four of each. Repeat picks make them stronger.
- A skill at rank 4 plus its matching relic evolves. Rank 5 still makes it stronger, evolved or not.
- About 30 picks per run: one every 15 to 20 seconds for the first three minutes, then about every 30.
- Solo: the game stops and shows three big centred cards, with a sound and look that clearly mean a reward. Co-op keeps the corner cards.

**A card shows:**
- **New**, **Stronger** or **Evolve**, instead of Power, Flow and Survival
- The icon and name
- One sentence of at most 12 words
- Any number as before → after, using what it really does. Last Stand multiplies some gains by 2.5, so today's text understates them.
- On a relic, the skill it evolves

Skill icons get redrawn.

## Between runs

- **Goals unlock things**, such as "Survive 5 minutes" or "Kill 50 monsters with one Release". Each opens one named skill, relic or hero for later runs.
- The death screen shows the goal you are nearest to.
- Ember Dust buys a few small permanent boosts. Materials are paid as now.
- Last Stand ignores hub-equipped items, skills, gems, forms and Laws, as well as Forge upgrades and passive trees. They stay saved for the other modes.

## Build order

Feature branch. Each step is playable, and the owner plays it before the next one starts.

1. **Feel:** the spawn bug, the Heat rework, level-up pace and cards. *Question: is holding Heat tempting?* If not, fix Heat before adding any content.
2. **Builds:** skills and relics during the run, evolutions, new icons. *Question: do two runs feel different?*
3. **World:** the timeline, four monsters, things to find, the Warden. *Question: is there always something coming?*
4. **Reasons to return:** goals, unlocks, the death screen. Then the 10-player test.

### The spawn bug

`raise` in `engine/missionRun.ts` gives up on any pack smaller than four, but `updateLastStand` now splits its spawns into packs as small as two. In two bot runs about 12 monsters were alive at 1:00, against a target of about 34. It can also delay champions.

## Not decided in the interview

Claude's defaults, easy to change:

- Release works at any Heat above zero, but is weak below 60%.
- Players whose saves already have the other modes or heroes keep them there.
- The exact minutes in the timeline. Only the order, the mini-bosses and the Warden were agreed.
- Gold and altar rewards, the list of goals, and which relic evolves which skill get proposed in their own steps.
