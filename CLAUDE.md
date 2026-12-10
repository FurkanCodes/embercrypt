# Embercrypt guide

Pixel-art dungeon roguelike: TypeScript, Vite 6, three.js, up to four-player co-op (PeerJS). Read this first, then open only the files your task needs.

## Commands
- `npm run dev`: game at `/`, studio at `/studio.html` (Rig Animator, VFX Forge, Level Designer at `?tab=level`, Prop Viewer at `?tab=props`). Check new props in the Prop Viewer.
- `npm run build`: type check plus build. It must pass.
- `npm run test:economy`: runs the Phase 1 economy, migration, boss pity, and Ember Forge regression suite.
- `npm run test:heroes`: runs the Phase 2 Ash Marauder & Solarian Knight parity regression suite.
- `npm run test:phase3`: runs the Phase 3 Post-Death Diagnostics, Smart Forge Callout, and Saved Loadouts regression suite.
- `npm run test:phase4`: runs the Phase 4 Endless Last Stand (death pays out scaled by minutes survived), Extinction Overtime, and Branching Skill Evolutions regression suite.
- `npm run test:phase5`: runs the Phase 5 Boss Hunt curated elite pacing, Seal Bearer breathers, and 3-state deadly boss Break bar suite.
- `npm run test:phase6`: runs the Phase 6 Descent 5-floor progression, Safe Pocket protection, Depth Multiplier, and Co-op Individual Bank & Spectate suite.
- `npm run test:phase7`: runs the Phase 7 Crypt Mastery Gate Modifiers, Cross-Mode Reward Scaling, Mastery Trials, and VFX Cosmetics suite.
- `node scripts/arena.mjs [tier] [runs] [build] [--sources]`: Mage builds (`arena.ts`) fight set encounters with a simple bot; `--hits` shows what one blow of each kind takes off. Run it after changing combat numbers. It compares builds; it can't say how hard the game feels.
- `node scripts/mission.mjs [tier] [runs] [build]`: the same builds play whole Crypt boss hunts (`--survive`, `--descent` for the others), with relics and without. Slow: keep runs few.
- `node scripts/balance.mjs [log.json]`: hours that `balance.ts` adds up to; the log comes from the Records screen.
- `node scripts/check-areas.mjs 500`: checks that everything in 500 generated areas per theme can be reached. Run it after changing area pieces or the joiner.
- `node scripts/area-pieces/build.mjs [theme or piece name]`: writes `areaPieces.json` from the drawings beside it and reports anything cut off or that doesn't fit. Never edit the JSON by hand.
- A push to `main` deploys to https://furkancodes.github.io/embercrypt/. Push only when the owner says so.
- If `rooms.json` changes don't show up, restart the dev server.

## Where things are (`src/game/`)
| Area | Files |
|---|---|
| Game loop, combat, enemies, bosses | `engine/GameEngine.ts`, `combat.ts`, `ai.ts`, `bosses.ts`, `pathing.ts` |
| Hero skills | `skills/` (one file each, listed in `skills/index.ts`; `parts.ts` is what they are built from), `engine/casting.ts` (keys, Heat, auras), `combos.ts`, `gemEffects.ts`, `skills.ts` (pillars, kegs, parries in flight), `emberOrbs.ts`, `cinderTide.ts` |
| HUD | `hd2d/hudOverlay.ts`, `skillBar.ts` (orbs and slots), `areaMap.ts` |
| Elements and reactions | `elements.ts` (what resists what, colours), `engine/reactions.ts` (marks and reactions), numbers in `ELEMENT_RULES` and `REACTIONS` (`balance.ts`) |
| Weapons, upgrades, colours | `weapons.ts`, `upgrades.ts`, `palette.ts` |
| Pace, difficulty, prices, drops, mastery | `balance.ts` (change numbers here, not in the code), `missionLog.ts` |
| Mastery and passive trees | `mastery.ts` (levels), `passives.ts` (nodes; never rename a branch or reorder it), `engine/passiveEffects.ts` (last nodes), rewards and unlocks in `stash.ts`. `?unlock` opens everything for testing |
| Items players keep | `gear.ts` (what each does), `stash.ts` (saved on each player's computer, wallet, merchant & forge), `dropFinds` in `engine/loot.ts`, `takeFinds` in `GameEngine.ts`, icons in `itemIcons` (`sprites.ts`), `src/ui/screens/gearScreen.ts` |
| Sanctuary Hub | `hub.ts` (walkable hub room & stations), `src/ui/screens/` `merchantScreen.ts` (hub and in-run merchants), `forgeScreen.ts`, `missionGateScreen.ts`, `pauseScreen.ts`, `shrineScreen.ts`, `menuScreens.ts` (title, heroes, missions, co-op, lobby, records), `settingsScreen.ts`, `endScreens.ts` (victory, game over, checkpoint, extraction); they share `tipCard.ts` (hover card) with `altarScreen.ts` (skills, gems and passives; icons in `src/ui/passiveIcons.ts`) |
| Harmful floors | `engine/groundDamage.ts`, `floorKinds.ts` |
| Co-op | `net.ts`, `engine/coopSync.ts`, `engine/coopCodec.ts` (what guests are sent, as numbers), `engine/coopFx.ts`, `engine/guestMotion.ts` |
| Relic picks, levels, revives | `engine/progression.ts`, `xpForLevel` in `engine/helpers.ts` |
| Renderer | `threeRenderer.ts` |
| 3D characters | `hd2d/actor3dRig.ts` (bodies), `rig3dClips.ts` (moves), `actor3dPool.ts`, `actorCrowd.ts` (ordinary monsters, drawn as crowds), `pixelActorPass.ts`, `pixelCelShader.ts` |
| Floor shadows | `hd2d/groundShadows.ts` |
| Breakable furniture, drops | `breaks` in `scenery.ts`, `engine/breakables.ts`, `engine/loot.ts` |
| Damage looks (chips, cracks, broken pieces) | `hd2d/damageMarks.ts`, `hd2d/debris.ts` |
| Effects | `hd2d/vfxRecipes.ts`, `vfxPool.ts`, `vfxShaders.ts`, `data/vfx.json` |
| Painted fire (skills, gems, novas) | `hd2d/emberShapes.ts` (shapes), `emberLooks.ts` (looping recipes the game holds: auras, pillars, fireballs), `emberStamps.ts`, `tideRender.ts`, `orbRibbons.ts` |
| Room art | `hd2d/cryptArt.ts`, `catacombsArt.ts`, `sanctumArt.ts`, `themeArt.ts`, `themedRoom.ts`, `lighting.ts` |
| Rooms and props | `data/rooms.json`, `craftedRooms.ts`, `scenery.ts` |
| Big areas (every floor, solo and co-op; `?seed=7` fixes the layouts) | `areas.ts` (joins pieces), `hordes.ts` (how many monsters, and which), `scripts/area-pieces/` (draws `data/areaPieces.json`), `engine/packs.ts` (sleeping packs), `hd2d/areaShape.ts`, `areaGround.ts`, `areaMap.ts` |
| Missions (boss hunt, last stand, the Descent) | `missions.ts` (names, lengths, XP), `engine/missionRun.ts` (rules), `room.mission` (what guests see) |
| Level Designer | `src/studio/level/` |
| Prop Viewer | `src/studio/props/` (`propViewer.ts` and `propKit.ts` stay game-free) |

The studio will be reused for other games. Keep `levelKit.ts`, `levelEditor.ts`, `roomEdits.ts` and `roomMap.ts` free of Embercrypt details; those go in `embercryptKit.ts` and `embercryptView.ts`.

## Art
- Draw all new art in code. No AI images, no downloads.
- A prop is `[width, height, (p) => { ... }]`, drawn with `Px` from `hd2d/pixelArt.ts`. Scale is 2 pixels per world unit; a tile is 16 units (32 px). One theme's props share a square atlas, 512 pixels until they outgrow it and it doubles.
- Use short dark-to-light colour ramps, lit from the left. Outlines and normal maps are automatic. Only exact `FLAME` or `GLOW` colours glow.
- Props are never flat cards. A standing prop gets thickness from its outline automatically (`depth` in `SCENERY` overrides it). Box-shaped furniture (tombs, altars, shelves, forges) is built as boxes in the theme's `SOLIDS`: `boxFace`, `boxTop` and `cut` from `pixelArt.ts`, 1 tile deep at most. Natural things (trees, mushrooms, crystals, rocks, boats) are modelled in `hd2d/sceneryModels.ts`; never give them outline thickness. Hanging wall props stay flat. Crates, barrels, urns and shrines are 3D shapes in `hd2d/solidProps.ts`.
- New prop: draw it in the theme's art file, then add its name to `SceneryKind` (`types.ts`), `SCENERY` (`scenery.ts`) and `SCENERY_LABELS` (`embercryptKit.ts`).
- New theme: copy `catacombsArt.ts`. `git show --stat d2d9553` lists everything a theme touches.

## Rooms
- 54x34 tiles, one character each, with `#` around the edge except the doors (row 0, columns 18-19 and 34-35).
- `.` floor, `#` wall, `P` column (2x2), `~` pit, `=` bridge, `^` trap. Special floors are in `FLOOR_CHARS` (`craftedRooms.ts`).
- Keep clear of solid things and traps: hero start (columns 23-30, rows 29-30), shop (25-28, 14-16), boss (25-28, 6-9).
- Fights have three waves of 5-6 spawn points, at least 6 tiles from the hero start. Use 6 torches, or about 8 for a boss.
- Wall props sit on a `#` with open floor just below. Tall walls hide the floor behind them, so keep them to the sides and back.
- Rooms are randomly mirrored. The Level Designer must say "No problems found".

## Rendering and speed
- Target: steady 60 fps at 4K in heavy fights. The frame limit is 60, 120 or Unlimited.
- Draw order: the 3D characters into their own small picture (`PixelActorPass`), then `worldGroup` + `entityGroup`, that picture on top, `fxGroup`, then bloom, then the heroes again (`HeroesOnTopPass`). Effects go in front of or behind characters by where they are; fire in front of a hero covers only their legs, and shots show over monsters. No effect may ever hide a hero, and heroes never blink out. The middle three share one buffer; switching buffers is slow. Anything under characters goes in `entityGroup` or `worldGroup`.
- No shader may compile during play. Reuse materials, and add anything new to `warmUp` in `threeRenderer.ts`.
- Use instanced pools, and keep each room's walls and scenery in one mesh each. Big areas (`room.area`) are the exception: their floor, walls and scenery are split into 16x16-tile sections so the camera can skip the ones out of view.
- At most 12 point lights (8 with Performance Boost). The four nearest torches keep theirs, then the brightest fire gets them.
- F3 shows the speed overlay.

## Co-op
- The host runs the game. It sends rooms to guests as JSON, so room data must be plain JSON.
- Each guest gets their own snapshot 30 times a second, with only what is near their hero. A new field a guest must see goes in `coopCodec.ts`: in both the pack and the unpack function, in the same order. Things that rarely change go in `packMember`.
- Bump `PEER_PREFIX` in `net.ts` when messages change.
- Players may be far apart. Give `emitSfx` and `addShake` a place, so only those near it notice.
- Co-op never pauses: relics wait in the corner (`ui/relicDock.ts`; click, or keys 1-3, R rerolls). Solo works the same way, with time slowed (`RELIC_DRAFT`) while one waits. Other solo menus may slow or pause the game.
- Friends can join a run that has started. In a big area the boss gate opens once every living hero is beside it.

## Items
- Single-copy catalog (`gear.ts`, `source: 'foundation' | BossVariant`): players own one copy of each item; duplicate drops convert into materials (`DROPS.duplicateMaterials`).
- `findItem` draws from unowned Foundation items; targeted boss catalogs (`warden`, `shade`, `seraph`) drop via `resolveBossDrop` with persistent personal 4-kill pity (`DROPS.bossPity`: 25/50/75/100%) or direct Boss Heart crafting.
- Never rename an item's id, and raise `STASH_VERSION` in `stash.ts` (adding idempotent logic to `migrateStash`) if the saved shape changes: players' saves depend on both.
- Special weapons change how a hero attacks, through `ShotTraits`.

## Materials & Ember Forge
- `materials.ts` lists the 5 materials (`dust`, `iron`, `soul`, `heart`, `sigil`), `MATERIAL_REWARDS` (`balance.ts`) says what each mission pays, won or lost; all 5 are obtainable in every mode. Leaving early pays nothing for end-of-run payouts.
- Dust, Iron and Soul Crystals also fall from leaders, champions and bosses (`DROPS.materials`). Those are saved when picked up (`Player.matFinds`) and kept even on leaving. Never from minors or soldiers, or saving would slow hordes. Each player's own game works it out and saves it. Never rename an id.
- Horizontal 3-stage Ember Forge (`forge.ts`, costs in `FORGE`): Stage I Foundation, Stage II Synergy, Stage III Branching Ascension (27 bespoke weapon Ascensions + 3 starter weapon Ascensions + 6 shared armour/charm Ascensions). Pay materials once to unlock any modifier on an item (including starter weapons), then switch freely at the Hub. Only one active modifier per stage per item. Never rename a modifier's id.
- Foundation gear can be crafted early from Ember Dust + Crypt Iron (`FORGE.craft.foundation`), and boss items can be crafted directly with Boss Hearts (`FORGE.craft.boss`). Gold remains for in-run shops/shrines/rerolls and the Hub Merchant (Foundation items + Dust bundles).

## Skills
- Skill damage should call `fuse` (`engine/passiveEffects.ts`) before `damageEnemy`, for the Inferno and Powder passives.
- New skill: copy a file in `skills/`, list it in `index.ts`. The HUD, gear screen, saves and co-op pick it up. Build it from `parts.ts`, which guests already see; call `landSkill` where an area skill lands.
- Never rename a skill's id, and import skills only through `index.ts`.
- Skills travel as `gear.skills`. Below Overdrive a skill adds Heat; in Overdrive it is empowered and spends 20. Each aura that is on brings Burnout 15 Heat closer (`heatLimit`).
- Damage that comes often, like an aura's, must be `quiet` in `damageEnemy`.

- Skill effects must look as rich as Cinder Tide and the ember orbs. Build them from `ember` layers in `data/vfx.json` (fire, blood, ice, any colours), not sprite sheets or plain rings, and watch them frame by frame (the VFX Forge's Compare plays Cinder Tide beside them). An aura's effect has its skill's id. Layers of one colour merge into one outline. `BLUE_FIRE` after an effect's name plays it in Overdrive's blue; `slam` does that for you.
- The owner reviews effects in the VFX Forge. Read `src/studio/data/vfxReviews.json` before working on one: notes, references (links, or files in `references/`, which git ignores), `picked` and `done`. Leave `done` effects alone unless asked.
- For a showpiece skill, paint about five drafts that differ in shape and timing, not just colour. They go in `drafts` there, as `effect~name`; `arrives` names the shot that flies in first. The owner picks one in the Forge.
- `later` does something after a delay. It is dropped when the room changes.

## Skill forms
- A skill's `forms` are other ways it plays, listed in its file. The chosen one is `boost.form` (undefined for none), set by `boostFor`; it travels as `gear.forms`, by slot. Never rename a form's id.
- A form's `missions` comes from `FORMS` (`balance.ts`); 0 means open and chosen from the start. `practiseSkills` (`stash.ts`) counts missions and records what opened, which is never taken back.
- Every cast a form makes must carry the `boost`, and further casts (`extra`: Split, Echo, Lantern) must still do something.
- Shots painted as fire (Fireball's, the Wandering Well) are listed in `orbShots.ts`; a shot that looks different needs a style there, which is how guests see it.
- Pyre Ring is a `PyrePillar` with `ring`; its whole look is the one effect `pyre_ring`, drawn for `FORMS.ring.radius` and timed to `ring.sec`.

## Laws (prototype)
- A Law (`laws.ts`, numbers in `LAW_RULES`) rewrites how Heat works for one hero: Thermal Debt, Meltdown (id `imprisonment`) or Inversion. One at a time, free to switch at the Ember Altar, open to everyone for now. It travels as `gear.law`. Never rename an id.
- Lower Heat with `coolOff`, never directly, and ask `isEmpowered` rather than `inOverdrive` whether a skill is empowered. Under Thermal Debt, `heat` is the debt.
- Meltdown's eruption borrows Meteor's blast until the Law is kept; then it needs its own five drafts.

## Buildcrafting (slice: Mage, Crypt)
- Builds are made of Burn, Freeze, Shock, Pull and Ward (`engine/keywords.ts`). Don't write predefined builds; add things that apply or use a keyword. Numbers in `KEYWORD_RULES`.
- Bosses take part in every keyword but are never held or moved: they get more damage taken and build-ups instead.
- Elite traits (`engine/traits.ts`: armoured, warded, mender) each need two or more answers, never an immunity. Looks in `traitLooks.ts`.
- A hero has health (80), armour and Ward. What each attack takes is in `ENEMY_HITS`; what else makes fights dangerous (frenzy, flanking, menders hanging back) is in `PRESSURE`.
- An Overburn skill adds Heat even in Overdrive, or its cost would be a bonus.
- Missions open like Vampire Survivors: weak crowds first, the hard things once the hero has grown. Anything that makes monsters harder goes by their pack's `menace` (`RAMP`), never full from the start. Tiers 1 and 3 (`TIERS`) are saved as `ascension` 0 and 2.
- Each mission type has a profile in `MODES` (`balance.ts`): damage, health, crowd size, traits, relic power, level cost, healing and drops. Last Stand is a power fantasy; hunts and the Descent test the build. Skills, items and damage rules stay the same in all three.
- Last Stand multiplies relics by `Player.relicPower` (`applyRelic` in `engine/progression.ts`, `boostFor`). A relic that changes a new stat needs a line there.
- Damage a keyword does itself is `pure` in `damageEnemy`: armour doesn't stop it and it sets nothing off.
- All three heroes (`wand`, `scattergun`, `lance`) use keyword-driven passive trees in `passives.ts` (never rename branch ids). Other classes participate in Burn, Freeze, Shock, Pull, Ward, Armour, and Boss Break while keeping distinct identities.

## Elements
- Skills have an optional `element`; left-click attacks have none. `boostFor` puts the cast's final one in `Boost.element`.
- Pass the cast's `boost` to `damageEnemy` (or as `Strike.boost`), or the hit has no element, mark or reaction. Reactions pass none, so they can't set each other off.
- Name a skill's effect with `tinted(id, boost.tint, empowered)` so another element recolours it. `tint` is set only when the element isn't the skill's own.
- Things drawn from code (orbs, tide, pillars, fireballs, auras) pick their colours in `threeRenderer.ts`. Blue means Overdrive, so ice stays pale cyan.
- A new place needs a line in `PLACE_ELEMENTS` and in `PLACE_BIOMES` (`screenHelpers.ts`). A monster or boss that differs gets a line in `MONSTER_ELEMENTS`. Co-op has room for 16 monster kinds.
- `steam_burst`, `shatter` and `overload` are `ember` effects, for the owner to review in the VFX Forge.

## Gems
- `skills/gems.ts` lists them; `gemEffects.ts` is what they do where a skill lands. A skill's `gems` says which fit (`AIMED_GEMS`, `BLAST_GEMS` or its own list).
- A cast carries a `boost`. `slam` and `throwShot` apply it for you; anything else a skill leaves in the world must keep it and call `landGems`.
- Never rename a gem's id. They travel as `gear.gems`, by slot. `p.cooldowns` is the time until all charges are back; ask `waitFor` if a skill is ready.
- Skill relics (`skills/relics.ts`) have made-up ids like `gem:scorch:fireball`, and one of every three choices is one.
- Sockets are filled at the Ember Altar in the hub (`altarScreen.ts`). The skeletons there are `dummy` enemies. The altar shows only gems and skills the player has; details are on hover cards.
- One element gem per skill (`ELEMENT_GEMS`: Ember, Frost, Storm, Prism). An element relic replaces the socketed one for the run.
- Rare gems (`rare`: Prism, Reflex) come only from bosses (`dropBossGems`, `DROPS.rareGemShare`) and are never relics. A Reflex skill is cast by `castReflexes` on a dash, not by its key.
- Gems are found in the world (`dropGems` in `engine/loot.ts`, chances in `DROPS.gems`). Like items, the host counts (`Player.gemFinds`) and each player's own game picks. They are never lost; call `sweepGems` before anything clears the floor.

## Hordes
- An area holds 220, 280, 340 or 400 monsters for 1-4 players, in packs of up to 24. `hordes.ts` sets their numbers and health.
- `minor` ones die in a hit, `soldier`s (about a third) in 2-4, and each pack has one or two `elite` leaders, who blow up when they die. One blast can kill many, so loop over a copy of `enemies` when dealing damage.
- Packs near the heroes get up and walk in (`callPacks` in `engine/packs.ts`), to keep about 40 up near a lone hero.
- Keep the deaths of `minor`s and `soldier`s cheap, with no hit-stop or saving.
- In missions a pack's strength is its `power` (1 to about 3), not the floor, because every mission starts heroes from nothing.
- A last stand has no sleepers: packs rise out of sight around the heroes, up to 170 at once.
