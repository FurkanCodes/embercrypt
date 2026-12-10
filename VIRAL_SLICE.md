# Viral Last Stand slice — test the waters

Branch: `feature/viral-last-stand` (from `486f553`). Solo only. Nothing here merges to `main` until the gates below pass.

## How to play

- Title → **▶ Play Last Stand**, or open `/?viral` (`&seed=7` fixes the layout).
- **WASD** move only. Wand and skills fire themselves at the nearest monster.
- **Space / Shift** = dash. **Right-click** = Flare Nova (vents Heat); it also fires itself when Heat is high and a crowd is close.
- **1–3** pick a relic when one waits (time slows), **R** reroll.
- Walk into a shrine to gamble: Greed Shrine trades 20 HP for a random relic.
- Every 3 minutes a checkpoint asks **BANK IT** or **GREED IT**. Past 12:00 is Extinction.
- Death/extraction receipt shows time, kills, and your build. **▶ RUN AGAIN** (click, Enter, or R).

Everything else (hub, Forge, Boss Hunt, Descent, co-op, twin-stick aiming) is untouched and reachable from the title as before — it is just no longer the front door.

## Blind-test gates (10 players, no instructions)

- [ ] ≥70% reach the first checkpoint (3:00) without being told anything.
- [ ] Median ≥3 runs per session ("one more run").
- [ ] Can describe the game in one sentence after 10 seconds muted.
- [ ] At least half choose GREED IT at a checkpoint unprompted.

Fail any two → park the branch, rethink. Pass → next steps are new monsters/biomes and the unlock drip (gems → dash relic → co-op → Boss Hunt → Forge).

## Tuning knobs (all in existing systems)

- Horde ramp / crowd: `PHASE_CURVE` and `surviveScalingAt` in `engine/missionRun.ts`.
- Auto-aim / auto-cast reach: 420px in `engine/playerUpdate.ts` and `engine/casting.ts`.
- Checkpoint payout / threat: `LAST_STAND` in `balance.ts`.
