# Embercrypt plan: missions, hordes and loot

Agreed with the owner on 2026-12-07. Steps 1, 2 and 3 are built.

## Goal

A game friends replay for a long time without getting bored, and that is just as playable alone. Usually 2-3 friends for 1-2 hours.

- **Warframe leads:** meet in a hub, play a 10-15 minute mission, come home with loot, go again.
- **From Vampire Survivors:** start each mission weak, end it wiping out whole screens.
- **From Path of Exile 2:** explorable maps, items that change how you attack, harder tiers.
- **Left out:** daily chores, timers, piles of junk, huge skill trees (small ones are fine), trading.

## Rules

- Every mission, item and tier can be beaten alone. Balance for 3 players, scale from 1 to 4.
- Permanent: gear, skills, gold, materials. Reset each mission: relics and levels.
- Gear mostly adds new ways to play, with only a small power gain. Weaker players get a boost to match the team.
- Everyone gets their own drops.
- Co-op never stops for a menu or a level-up. Solo may pause.
- 60 fps at 4K still holds.

## Pace: 20 hours
Agreed on 2026-12-08. One player should keep finding something new for about 20 hours (about 100 missions of 12 minutes). The balance file can stretch this to 40 later, once there is more content.

| Hours | What pulls them on |
|---|---|
| 0-5 | First hero to mastery 12: skills, gems, passives |
| 5-15 | The other two heroes |
| 15-20 | Harder tiers, finding and upgrading items |

Someone who sticks to one hero reaches tiers after 5 hours, so tiers must be worth far more than 5 hours to them.

**Balance file**
- One file holds what decides length and difficulty: mastery XP and reward track, level costs, drop rates, forge and merchant prices, monster strength, tiers.
- One pace number stretches or shrinks the whole game. Finer numbers sit under it.
- A script prints the result: hours to mastery 12, to every unlock, to a fully upgraded item.
- Saves store total XP, and nothing unlocked is ever taken back when numbers change.
- The game keeps a small log of each mission on the player's computer (length, result, level, where they died, what they earned), so tuning uses real evenings.

No daily chores or timers.

## Steps

Each step is its own branch and is playable when done.

### 1. Hordes together (done)
- Send guests only nearby, awake monsters, in a small format. Today every monster's full details go out 30 times a second.
- Big maps in co-op. Players may split up; only the boss arena locks, once everyone is in.
- About 150 monsters per map solo, up to 300 with four players. Packs of 8-20, mostly weak, led by elites.
- Basic attacks that hit groups, for all three classes.
- Level-up picks wait in a corner in co-op. 10-12 level-ups per mission.
- Solo: one free self-revive per mission.

Test before building the rest: frame time with 40-60 and then 100 monsters awake, and network use with 300 on the map. If either fails, lower the numbers.

**Done when** the owner has played an evening with friends and says killing hordes is fun without loot. If not, fix that before step 2.

### 2. Missions (done)
- One map and its ending, 10-15 minutes. Two kinds: boss hunt and survive a growing horde.
- Pick a mission from a simple menu until the hub exists.
- The three-floor run stays as a longer special mission.

### 3. Loot and hub (done)
In three parts: items and saves (done), spending gold and materials (merchant, blacksmith — done), then the walkable hub (done).

- Three slots: weapon, armour, charm. 3-6 real items per mission. Gold and materials are picked up automatically.
- Weapons belong to a class. Start with 3 special ones per class, grow to about 8.
- If a mission fails (everyone down): keep gear and gold, lose half the items found in it.
- A small walkable hub, shared in co-op: merchant, blacksmith, chest, mission gate.
- Saved on each player's computer, with a version number so later changes don't wipe saves. Guests bring their own gear.

### 4. Skills (in progress)
Agreed on 2026-12-07. It replaces "four skills per class, two equipped" and allows a small passive tree.

**How it plays**
- Left click is always the weapon's attack: no other skill, no gems. Four more slots take any skill: right click, Q, E and F. Interact is G.
- Attack skills belong to a class. Auras, buffs and Flare Nova are shared.
- Heat is the only resource. Below Overdrive a skill adds Heat; in Overdrive it is empowered and spends it. Cooldowns stay.
- Each aura that is on makes Burnout come 15 Heat sooner. Two at most. Auras help friends nearby; two of the same don't stack.
- Area skills from two classes landing together set off that pair's combo, once every 8 seconds per pair.
- Own any number of skills. The setup is locked during a mission.
- One file per skill, built from shared parts, so new ones are easy to add. The owner brings videos of skills they like; redraw the idea in our style.

**Gems** (support gems only; they change how a skill behaves)
- Two sockets per skill. Each gem makes its skill cost more Heat. A gem fits only skills it makes sense on.
- First ten: Split, Echo, Widen, Vacuum, Scorch, Frost, Storm, Reserve, Soulfeed, Overburn.
- No ranks. A copy fills one socket per hero; after four copies, extras become Ember Shards.
- Gems are found in the world: bosses and surviving a Last Stand always give one; seal bearers, elites and side-path tombs sometimes do (2026-12-08).

**Mastery**
- Each hero has a permanent level, earned in missions (failed ones count half). About 25 missions to reach 12.
- Levels 1-12 each give a passive point and one reward from a track in the balance file. There are not enough skills for one per level: each hero has only 2 locked class skills, plus 5 shared ones (War Cry, Ash Skin, Blood Pact, Rime and Zeal auras).
- Proposed track: a shared skill at 2, 4 and 8 (the player's choice; a gem if none are left), a class skill at 3 and 6, a special weapon at 10, gems at the other levels. Shared skills unlock for every hero.
- Start with the hero's two built skills, Flare Nova and Cinder aura.
- Passive tree: three branches of eight nodes per hero, 12 points, free resets in the hub. Last nodes:
  - Mage: Inferno (burning enemies explode), Gravity (pulled enemies are crushed), Lantern (lit torches cast your Q too).
  - Marauder: Powder (blasts set off more blasts), Scrapper (closer hits harder), Furnace (Burnout is a rage).
  - Knight: Oath (a perfect parry resets skills), Dawn (auras reach twice as far and hit harder), Lancer (dashing through enemies strikes them).

**Ember Altar:** a hub station with Skills and Passives tabs and a live preview. Everyone can use it at once.

**Relics:** one of the three level-up choices is always about an equipped skill.

**HUD:** health orb left, Heat orb right, slots between, at most 12% of the screen height. Keep the Heat ring at the crosshair; show the bar over the hero only when hurt.

**Parts**
1. Skill system, existing skills moved in, Fireball, Cinder aura, War Cry, new HUD.
2. Gems and the Ember Altar.
3. a. Balance file, calculator script and mission log. b. Mastery and passive trees, with a testing switch that unlocks everything. Everyone keeps the skills they have equipped. (a and b built; the testing switch is `?unlock` in the address.)
4. Harder tiers (moved up from step 5).
5. The owner's video skills, then the loot table.

Done before part 3: the nine backup skills (Emberstep, Powder Trail, Chain Hook, Sunfall, Dawn Banner, Rime Aura, Zeal Aura, Ash Skin, Blood Pact), and painted fire for every skill and gem.

### Next: elements and skill forms (agreed 2026-12-08)
Each part is its own branch; the owner plays each before the next starts.
1. New Ember Altar and gem drops (built).
2. Elements, resistances by place, three reactions, six new gems (built).
   - Fire, ice and lightning; left click has none. Weak +30%, resisted -30%, no immunity; the horde's small ones ignore elements. Crypt: weak fire, resists lightning. Catacombs: weak lightning, resists ice. Sanctum: weak ice, resists fire.
   - Skill hits mark for 3 s (burning, chilled, shocked). Another element uses the mark: Steam Burst (fire + ice), Shatter (ice + lightning), Overload (fire + lightning). Friends' marks count.
   - Frost and Storm now change the element. One element gem per skill. New gems: Ember, Pierce, Catalyst, Linger, and from bosses only, Prism and Reflex.
   - To judge by playing: the numbers in `ELEMENT_RULES` and `REACTIONS`, and the three reaction effects in the VFX Forge.
3. Skill forms (three per skill, opened by using it), starting with Pyre Pillar (built).
   - A hero picks one form per skill at the Ember Altar, or none; switching is free. Forms open after about 2, 5 and 9 missions with the skill on a key (`FORMS` in `balance.ts`); a failed mission counts for less. Missions are counted for every skill from now on.
   - Pyre Pillar: Cinder Tide (open from the start), Ember Swarm (no spire, ten orbs; 2), Pyre Ring (a ring of spires that holds what is inside; 5).
   - The owner kept the first Pyre Ring version; the other four stay as drafts in the VFX Forge (`pyre_ring`).
   - To judge by playing: the numbers in `FORMS`.
4. The other Mage forms, one skill at a time.
   - Fireball (built): Serpent (weaves through enemies and blows up at the end; 2 missions), Meteor (falls where aimed after a moment, bigger blast; 5), Phoenix (flies out, flares and flies back; 9).
   - To judge by playing: the numbers in `FORMS`, and the Meteor's fall and ground mark (`fireball_meteor`, `fireball_meteor_mark`) in the VFX Forge.
   - The Serpent ends with a great serpent diving into the blast. To pick in the VFX Forge: `fireball_blast_serpent`, with coil (the owner's pick) in game and drafts dive, twin, brood and swirl.
   - Cinder Well (built): Collapse (stays open dragging enemies in, then bursts; 2 missions), Wandering Well (drifts the way you aim, then bursts; 5), Twin Wells (two rush together and clash; 9).
   - To judge by playing: the numbers in `FORMS`, and `cinder_well_collapse`, `cinder_well_twin`, `cinder_well_flight` and `cinder_well_burst` in the VFX Forge. The owner picked drain (Collapse, Wandering Well) and drains (Twin Wells); the other drafts stay there.
   - Emberstep (built): Afterimage (a burning copy drags enemies in, then blows up; 2 missions), Firewalk (the way crossed stays burning; 5), Recall (press again within 3 s to step back; 9).
   - To judge by playing: the numbers in `FORMS`, and the takes of `emberstep_afterimage`, `emberstep_firewalk` and `emberstep_anchor` in the VFX Forge.

### 5. Staying power
- Tiers (now step 4, part 4): five, each opened by winning the one before, adding random twists ("monsters explode", "the lights are out", "two bosses") and better rewards. They replace Ascension.
- More map pieces: 4-6 per theme.
- More missions: defend, steal and escape.

## Open until step 1 is played

Upgrade costs, drop rates, tier count, and which special weapons come first.
