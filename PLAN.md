# Embercrypt Master Design Contract (v2)

> **Last Stand is now the core of the game; Boss Hunt and the Descent are frozen. See `LAST_STAND.md`, which wins wherever the two disagree.**

**Identity:** *Three ways to play. One persistent character. Endless ways to build.*
- **Last Stand** — *Vampire Survivors*: escalating power fantasy (~25% permanent / ~75% in-mission)
- **Boss Hunt** — *Path of Exile 2*: mechanical build test (~75% permanent / ~25% in-mission)
- **Descent** — *Dungeon Crawlers & Extraction*: endurance, risk, and depth tension (~60% permanent / ~40% in-mission)
- **Persistent Progression** — *Warframe & Lost Ark*: single-copy equipment with deep horizontal Forge & saved loadouts (zero duplicate-item clutter)

Agreed and locked on `buildcrafting-slice` (2026-12-09). Keep all balance numbers configurable in `src/game/balance.ts` and treat initial values as hypotheses until playtested. Do not merge or deploy live until validated.

---

## Non-Negotiable Constraints

### 1. Single-Copy Equipment & Clean 5-Material Economy
- Own **one copy** of each named item (`src/game/gear.ts`). No inventory bags of rolled duplicates; duplicate drops convert into Forge Materials.
- **Five Forge Materials only:** `Ember Dust`, `Crypt Iron`, `Soul Crystal`, `Boss Heart`, `Ancient Sigil`.
- **Retired legacy economy:** `Ember Shards`, `Mystery Forge`, flat `Rank 1–5`, and vertical `Level 1 → Greater` are removed. Gold remains for in-run shops/shrines/rerolls and the Hub Merchant (Foundation gear + Dust bundles).
- **Non-monopolized availability:** All 5 materials are obtainable in every mode so no player is forced into a mode they dislike:
  - **Last Stand:** Primary Dust & Soul Crystals · Regular Crypt Iron · Rare Boss Heart & Ancient Sigil
  - **Boss Hunt:** Primary Boss Heart · Regular Dust, Crypt Iron, Soul Crystal, Ancient Sigil
  - **Descent:** Primary Crypt Iron & Ancient Sigil · Regular Dust, Soul Crystal, Boss Heart

### 2. Horizontal 3-Stage Ember Forge (`src/game/forge.ts`)
- **Unlocking is progression. Equipping is experimentation.**
- Pay materials **once** to unlock any modifier on an item (including each hero's starter weapon); **switch freely** among unlocked modifiers at the Hub. Only **1 modifier per stage** may be active on an item at once.
- **Stage I — Foundation** (shared slot pools): targeted stat/keyword fixes (also reachable in 1–2 failed runs).
- **Stage II — Synergy** (shared slot pools): mechanical keyword triggers & interactions.
- **Stage III — Branching Ascension:**
  - **27 bespoke Weapon Ascensions** (3 per each of the 9 special weapons) + **3 Starter Weapon Ascensions**
  - **6 shared Armour/Charm Ascensions** (3 per slot)
- **Transformative rule:** Every Ascension must answer *"How does equipping this change the way I play?"* Never just "+X% damage". Starter/Foundation gear must remain endgame-viable; Uniques enable alternate strategies rather than strictly replacing Foundation gear.

### 3. Targeted Boss Loot & Bad-Luck Protection
- **Foundation gear** is craftable early with Ember Dust + Crypt Iron (affordable after 1–2 meaningful failed runs).
- **Targeted Boss Catalogs** (`warden`, `shade`, `seraph`) drop in both Boss Hunt and Descent, and can also be directly crafted with Boss Hearts at the Ember Forge. All items are obtainable solo.
- **Per-boss persistent personal pity (`DROPS.bossPity`):** `25% → 50% → 75% → 100%` across kills 1–4 without an unowned drop from that boss's catalog.
  - Persistent, personal, independent per boss, shared across eligible modes, never reset by mission failure, resets only when an unowned catalog item drops from that boss's eligible roll.
  - Once a boss's catalog for the hero is complete, rolls convert into Forge Materials.

### 4. Architecture Separation
1. **Persistent Ownership (`stash.ts`):** Owned items, materials, unlocked Forge choices, mastery XP, boss pity counters, saved loadouts.
2. **Character Configuration (`Gear` / `Forge` / Armory loadouts):** Equipped items, active Forge choices, passives, skills, gems, forms, Law.
3. **Resolved Mission Build:** Immutable snapshot at mission entry (validated modifiers, mode balance profile, capabilities).
4. **Temporary Mission State (`engine/`):** Heat, HP, Ward, relics, temporary skill evolutions, unsecured extraction loot. Never leak temporary mission state into persistent saves.

---

## Mode Designs

### Last Stand (Power Fantasy — 25% Perm / 75% Run)
- **Explicit Tier 1 pacing:** `0–3 min` relaxing even in starter gear (level-up in 20–30s) → `3–6 min` first evolution → `6–9 min` power fantasy → `9–12 min` serious pressure → `12+ min` Extinction survival record.
- **Warframe-style checkpoints:** `3:00 / 6:00 / 9:00 / 12:00` zero-loss extract-or-continue checkpoints, then uninterrupted Extinction past `12:00` (Overtime rewards tied to Overtime Champions/kills, never AFK time).
- **Branching Skill Evolutions:** 2 compatible skill relics unlock branching keyword/tag-driven evolutions (shared mechanical rules rather than hardcoded per-form bloat).

### Boss Hunt (Build Test — 75% Perm / 25% Run)
- **Pacing:** Curated elite packs + 3 Seal Bearers (no 65% map-wide horde refills), dropping recovery pulses + loot breathers between encounters.
- **Deadly 3-State Bosses (`Warden`, `Shade`, `Seraph`):**
  - **Assault (100% dmg):** Crisp `0.8–1.2s` telegraphed lethal patterns.
  - **Exposure (100% dmg):** Interruptible channel with visible Break bar fed by heavy hits, Freeze, Shock, Compression, and Parries.
  - **Broken (150–200% dmg):** `2.5–3s` punish window before the next cycle. Bosses always take damage outside Broken—never a waiting game.

### Descent (Extraction Expedition — 60% Perm / 40% Run)
- **5 shorter procedural floors (`3–5 min` each):** Outer Crypt → Burial Chambers → Forbidden Vault → Sealed Sanctum → The Abyss *(using current biomes + atmospheric variants, ready for additional biomes)*.
- **Extraction Tension:** Clear **Secured** (base materials + cleared-floor mats + 1 Safe Pocket for rarest drop; already-discovered Uniques are never lost) vs. **At-Risk** (bonus Sigils, extra drops, stacking Depth Multiplier) screen between floors.
- **Co-op Individual Extraction:** Bank & Spectate at floor boundaries (even if the host extracts, host simulation continues cleanly for remaining teammates without dropping the PeerJS room).

---

## Implementation Roadmap & Human Playtest Gates

| Phase | Scope | Playtest Question |
|---|---|---|
| **0** | Mode separation verification & early Last Stand tuning | Is Last Stand enjoyable from the first minute? |
| **1** | Economy cleanup, v11 idempotent save migration, 3-stage horizontal Ember Forge, targeted boss loot & 4-kill pity | Does returning to the Hub after dying feel rewarding? |
| **2** | Early Hero Parity: Ash Marauder & Solarian Knight keyword/Armour/Ward/Break passive trees + co-op verification | Are all three heroes enjoyable and mechanically distinct? |
| **3** | Post-Death Diagnostics + Smart Forge Callout + Armory Saved Loadouts (3 slots/hero, 1-click Mission Gate switch) | Can I understand my failures and improve my build? |
| **4** | Full Last Stand Overhaul: 3-min Warframe checkpoints, branching skill evolutions, Overtime Champions & Extinction | Does Last Stand deliver an escalating power fantasy? |
| **5** | Boss Hunt Overhaul: curated elite packs, recovery breathers, 3-state deadly Warden/Shade/Seraph + Break bar | Does defeating a difficult boss feel earned? |
| **6** | Descent Overhaul: 5 procedural floors, Vaults, Safe Pocket, Depth Multiplier, Individual Bank & Spectate | Is continuing deeper a genuinely difficult decision? |
| **7** | Crypt Mastery Horizontal Endgame (Mix-and-match Gate Modifiers, Trials, VFX cosmetics, cross-mode tuning) | Do I still want to experiment after owning most equipment? |

---

## Phase 1 Acceptance Criteria
- [x] Existing saves migrate without losing equipment or previously earned progression.
- [x] Migration is idempotent; loading twice never duplicates materials.
- [x] Removed rank investments and purchased Greater upgrades receive appropriate compensation.
- [x] Duplicate equipment drops convert correctly.
- [x] Foundation gear is affordable after one or two meaningful failed missions.
- [x] Every Forge modification displays its effect and cost before purchase.
- [x] Unlocked modifications can be switched freely.
- [x] Only one modifier per Forge stage is active on each item.
- [x] Boss pity persists across missions and application restarts.
- [x] Crafting and mission reward settlement cannot accidentally award resources twice.
- [x] Forge modifiers interact correctly with existing Laws, gems and passives.
- [x] Production build passes (`npm run build`), with regression tests (`npm run test:economy`) for the new economy.
- [x] Live deployment (`main`) remains unchanged.

---

*(Archived v1 notes: Steps 1–4 — Hordes, Missions, Hub, Skills, Gems, Elements, Reactions, and Mage Skill Forms — were completed on 2026-12-07/08 prior to the v2 design contract.)*
