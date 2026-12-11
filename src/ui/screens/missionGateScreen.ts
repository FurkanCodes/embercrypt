import { MATERIAL_REWARDS, TIERS } from '../../game/balance';
import { GATE_MODIFIERS, gateRewardMult, readModifiers } from '../../game/cryptMastery';
import { type Element, ELEMENT_NAMES, ELEMENTS, PLACE_ELEMENTS } from '../../game/elements';
import { weaponName } from '../../game/gear';
import { type MissionKind, MISSION_KINDS, missionName, PLACES } from '../../game/missions';
import { MATERIALS, materialsFor } from '../../game/materials';
import { boostFor, getSkill } from '../../game/skills';
import { elementIcon } from '../../game/skills/icons';
import { gearFor, getLsState, loadoutsFor } from '../../game/stash';
import { goalById, heroGoalId, lsHeroOpen } from '../../game/goals';
import { PLAYER_ACCENTS } from '../../game/types';
import { WEAPONS } from '../../game/weapons';
import { createEmberPanel } from '../components';
import { loadoutSummaryText } from './gearScreen';
import { appendSectionHeader, createHeroPortrait, createPixelIcon, createScreenButton, materialChip, PLACE_BIOMES, ScreenContext } from './screenHelpers';
import { createTipButton, createTipCard, type Tip, zoomToWindow } from './tipCard';

/** Short and plain, for the briefing and the cards. */
const BLURBS: Record<MissionKind, string> = {
  hunt: 'Kill three seal bearers to open the gate, then slay the boss.',
  survive: 'Hold out against a growing horde. Every 3 minutes you can leave safely. Past 12:00 comes Extinction.',
  descent: 'Five floors, each deeper than the last. Rewards grow with depth.',
};

/** About what a good win looks like, to say what a mission pays. */
const TYPICAL_WIN: Record<MissionKind, { seconds: number; steps: number }> = {
  hunt: { seconds: 750, steps: 3 },
  survive: { seconds: 720, steps: 4 },
  descent: { seconds: 1200, steps: 5 },
};

/** The screen is replaced whenever a choice is made, so what was scrolled and focused is carried over. */
let carried = { scroll: 0, focusId: '', at: 0 };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

const more = (now: number, base: number): number => Math.round((now / base - 1) * 100);

/** What a tier changes, said in a sentence. */
export function tierText(tier: (typeof TIERS)[number]): string {
  const base = TIERS[0];
  if (tier === base) return 'The standard challenge.';
  const parts = [`Monsters have ${more(tier.monsterHealth, base.monsterHealth)}% more health`, `hit ${more(tier.damage, base.damage)}% harder`, `and move ${more(tier.speed, base.speed)}% faster.`];
  const bosses = tier.bossHealth / base.bossHealth;
  const boss = bosses >= 1.5 ? ` Bosses have ${bosses === 2 ? 'twice' : `${bosses.toFixed(1)}×`} the health.` : '';
  const traits = tier.traitChance > base.traitChance ? ' Elites almost always carry traits.' : '';
  return `${parts.join(', ').replace(', and', ' and')}${boss}${traits}`;
}

/** What gate-keepers pay for the harder tier. */
const tierPays = (level: number): number => (level > 0 ? MATERIAL_REWARDS.hardTier : 1);

/** The Mission Gate: choose what to do, see what it pays and whether your build suits it, then go. */
export function renderMissionGateScreen(ctx: ScreenContext, onClose: () => void): HTMLElement {
  const { engine, sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--altar overlay--gate' });
  const tips = createTipCard(panel);
  const { card, hide: hideCard } = tips;
  const isCoop = engine.role !== 'solo';
  const isGuest = engine.role === 'guest';
  /** Why the last click did nothing, shown on the card of what was clicked. */
  let refused = '';
  zoomToWindow(ctx, panel);

  const draw = (focusId?: string): void => {
    const hero = engine.selectedWeapon;
    const mission = engine.selectedMission;
    const mods = readModifiers(mission.modifiers);
    const tier = TIERS.find((t) => t.level === engine.selectedAscension) ?? TIERS[0];
    const descent = mission.kind === 'descent';
    const kind = MISSION_KINDS.find((m) => m.kind === mission.kind)!;
    const scrolled = panel.querySelector('.altar-body')?.scrollTop ?? 0;
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((child) => child.remove());
    hideCard();

    appendSectionHeader(panel, 'Mission Gate', { kicker: isCoop ? 'Co-op party' : `Playing as ${WEAPONS[hero].heroName}` });

    /** A choice made at the gate: the engine redraws the screen, so remember where we were. */
    const choose = (id: string, change: () => void): void => {
      if (isGuest) {
        refused = 'Only the host chooses the mission.';
        sound.uiBack();
        return draw(id);
      }
      carried = { scroll: panel.querySelector('.altar-body')?.scrollTop ?? 0, focusId: id, at: performance.now() };
      change();
    };
    const button = (id: string, className: string, label: string, tip: (() => Tip) | null, onClick: () => void): HTMLButtonElement =>
      createTipButton(sound, tips, { id, className, label, tip, onClick, refusal: () => (id === focusId ? refused : '') });

    // What your skills are, as elements. A Prism gem counts as all three.
    const gear = gearFor(hero);
    const mine: Record<Element, number> = { fire: 0, ice: 0, lightning: 0 };
    gear.skills.forEach((id, slot) => {
      const skill = getSkill(id);
      if (!skill || skill.kind === 'buff') return;
      const { element, prism } = boostFor({ ...engine.player, gear, relics: {}, relicOrder: [] }, slot);
      if (prism) for (const each of ELEMENTS) mine[each]++;
      else if (element) mine[element]++;
    });
    const yours = ELEMENTS.filter((each) => mine[each] > 0)
      .map((each) => `${mine[each]} ${ELEMENT_NAMES[each]}`)
      .join(', ');
    /** How your build meets a place: what it is weak to, and whether you bring that. */
    const meets = (place: number): { weak: Element; resists: Element; good: boolean; text: string } => {
      const { weak, resists } = PLACE_ELEMENTS[PLACE_BIOMES[place - 1]];
      const good = mine[weak] > 0;
      const text = good
        ? `You bring ${ELEMENT_NAMES[weak]}: ${mine[weak]} of your skills.`
        : yours
          ? `None of your skills are ${ELEMENT_NAMES[weak]}. You have ${yours}.`
          : `None of your skills use an element, so nothing is weak or resisted.`;
      return { weak, resists, good, text };
    };

    // ---- The briefing: always in view, so you know what you are about to start. ----
    const brief = el('div', 'altar-chosen gate-brief');
    brief.append(el('div', 'altar-chosen-name', missionName(mission)));
    const modsNote = mods.length ? ` · ${mods.length} modifier${mods.length === 1 ? '' : 's'}` : '';
    brief.append(el('div', 'altar-chosen-cost', `${kind.length} · ${tier.name}${modsNote}`));
    brief.append(el('p', 'gate-blurb', BLURBS[mission.kind]));

    const typical = TYPICAL_WIN[mission.kind];
    const pays = materialsFor({ kind: mission.kind, ...typical, won: true, ascension: tier.level, modifierMult: gateRewardMult(mods) });
    const paysRow = el('div', 'gate-pays');
    paysRow.appendChild(el('span', 'gate-label', 'A win pays about'));
    for (const material of MATERIALS) if (pays[material.id]) paysRow.appendChild(materialChip(material, String(pays[material.id]), 'forge-mat'));
    brief.appendChild(paysRow);

    const match = el('div', 'gate-match');
    if (descent) {
      match.textContent = `Every floor has its own weakness. Your skills: ${yours || 'no elements'}.`;
    } else {
      const here = meets(mission.place);
      match.classList.add(here.good ? 'is-good' : 'is-poor');
      match.append(
        createPixelIcon(elementIcon(here.weak), 'altar-element-icon'),
        el('span', '', `${PLACES[mission.place - 1]} is weak to ${ELEMENT_NAMES[here.weak]}. ${here.good ? 'You bring it.' : 'You bring none.'}`)
      );
    }
    brief.appendChild(match);
    panel.appendChild(brief);

    const body = el('div', 'altar-body');
    const embark = isGuest
      ? null
      : createScreenButton(sound, {
          id: 'btn-embark',
          label: isCoop ? `Embark (${engine.lobbyMembers.length}/4)` : 'Embark',
          variant: 'primary',
          onClick: () => {
            if (mission.kind === 'survive' && !lsHeroOpen(hero, getLsState().goals)) {
              const gid = heroGoalId(hero);
              const g = gid ? goalById(gid) : undefined;
              refused = g ? `${WEAPONS[hero].heroName} is locked in Last Stand · ${g.label} (${g.unlockLabel}).` : 'That hero is locked in Last Stand.';
              sound.uiBack();
              return draw('btn-embark');
            }
            onClose();
            engine.startNewRun();
          },
        });
    const stay = createScreenButton(sound, { id: 'btn-hub-done', label: isGuest ? 'Close (Esc)' : 'Stay (Esc)', variant: 'ghost', isBack: true, onClick: onClose });
    const footer = el('div', 'action-row gate-actions');
    if (isGuest) footer.appendChild(el('span', 'waiting-text', 'Waiting for the host...'));
    if (embark) footer.appendChild(embark);
    footer.appendChild(stay);
    panel.append(body, footer, card);

    const heading = (text: string): void => void body.appendChild(el('h3', 'gear-slot-title', text));
    const grid = (cls: string): HTMLElement => {
      const row = el('div', cls);
      body.appendChild(row);
      return row;
    };

    // ---- The party, in co-op. ----
    if (isCoop && engine.roomCode) {
      heading('Party');
      const party = el('div', 'gate-party');
      const code = el('div', 'gate-code');
      code.appendChild(el('span', 'lobby-code', engine.roomCode));
      const copy = createScreenButton(sound, {
        label: 'Copy code',
        variant: 'ghost',
        size: 'sm',
        showRunes: false,
        onClick: () => {
          void navigator.clipboard?.writeText(engine.roomCode);
          const label = copy.querySelector('.ec-btn__label');
          if (label) label.textContent = 'Copied!';
          window.setTimeout(() => {
            if (label) label.textContent = 'Copy code';
          }, 1200);
        },
      });
      code.appendChild(copy);
      party.appendChild(code);
      for (const m of engine.lobbyMembers) {
        const row = el('div', 'gate-member');
        const dot = el('span', 'lobby-dot');
        dot.style.background = PLAYER_ACCENTS[m.slot % PLAYER_ACCENTS.length];
        row.append(
          dot,
          createHeroPortrait(m.weaponId, 'portrait-mini'),
          el('strong', '', `${m.name}${m.playerId === engine.localPlayerId ? ' (you)' : ''}`),
          el('span', 'gate-member-gear', `${WEAPONS[m.weaponId].heroName} · ${weaponName(m.weaponId, m.gear)}${m.isHost ? ' · Host' : ''}`)
        );
        party.appendChild(row);
      }
      body.appendChild(party);
    }

    // ---- What to do. ----
    heading('Mission');
    const kinds = grid('gate-row gate-row--3');
    const modesOpen = getLsState().modesOpen;
    for (const m of MISSION_KINDS) {
      const on = mission.kind === m.kind;
      const locked = m.kind !== 'survive' && !modesOpen;
      const tile = button(
        `mission-${m.kind}`,
        `altar-tile gate-tile${on ? ' is-used' : ''}${locked ? ' is-locked is-unfit' : ''}`,
        locked ? `${m.name}, locked` : `${m.name}, ${m.length}${on ? ', chosen' : ''}`,
        () => ({ title: m.name, meta: m.length, text: m.desc, note: locked ? 'Locked · Kill the Warden in Last Stand to open this.' : isGuest ? 'The host chooses.' : on ? 'Chosen.' : 'Click to choose it.' }),
        () => choose(`mission-${m.kind}`, () => engine.setMission({ ...mission, kind: m.kind }))
      );
      tile.disabled = locked;
      tile.setAttribute('aria-pressed', String(on));
      tile.append(el('span', 'gate-tile-name', m.name), el('span', 'gate-tile-sub', locked ? 'Locked · Kill the Warden' : m.length));
      kinds.appendChild(tile);
    }

    // ---- Where. The Descent goes everywhere. ----
    heading('Where');
    if (descent) {
      body.appendChild(el('p', 'altar-empty', 'The Descent visits all three places, one after another.'));
    } else {
      const places = grid('gate-row gate-row--3');
      PLACES.forEach((name, i) => {
        const place = i + 1;
        const on = mission.place === place;
        const here = meets(place);
        const tile = button(
          `place-${place}`,
          `altar-tile gate-tile${on ? ' is-used' : ''}`,
          `${name}${on ? ', chosen' : ''}`,
          () => ({
            title: name,
            meta: `Monsters are weak to ${ELEMENT_NAMES[here.weak]} and resist ${ELEMENT_NAMES[here.resists]}`,
            text: here.text,
            note: isGuest ? 'The host chooses.' : on ? 'Chosen.' : 'Click to go there.',
          }),
          () => choose(`place-${place}`, () => engine.setMission({ ...mission, place }))
        );
        tile.setAttribute('aria-pressed', String(on));
        const marks = el('span', 'gate-tile-sub gate-elements');
        marks.append(createPixelIcon(elementIcon(here.weak), 'altar-element-icon'), el('span', '', 'weak'), createPixelIcon(elementIcon(here.resists), 'altar-element-icon gate-resists'), el('span', '', 'resists'));
        tile.append(el('span', 'gate-tile-name', name), marks);
        places.appendChild(tile);
      });
    }

    // ---- How hard. ----
    heading('Danger');
    const tiers = grid('gate-row gate-row--2');
    for (const t of TIERS) {
      const on = t.level === tier.level;
      const pay = tierPays(t.level);
      const tile = button(
        `tier-${t.tier}`,
        `altar-tile gate-tile${on ? ' is-used' : ''}`,
        `${t.name}${on ? ', chosen' : ''}`,
        () => ({
          title: t.name,
          meta: `Tier ${t.tier}${pay > 1 ? ` · pays ${pay}× materials` : ''}`,
          text: tierText(t),
          note: isGuest ? 'The host chooses.' : on ? 'Chosen.' : 'Click to choose it.',
        }),
        () => choose(`tier-${t.tier}`, () => engine.setAscensionLevel(t.level))
      );
      tile.setAttribute('aria-pressed', String(on));
      tile.append(el('span', 'gate-tile-name', t.name), el('span', 'gate-tile-sub', pay > 1 ? `Pays ${pay}×` : 'Standard'));
      tiers.appendChild(tile);
    }

    // ---- Optional extra danger for extra pay. ----
    const bonus = Math.round((gateRewardMult(mods) - 1) * 100);
    heading(bonus > 0 ? `Modifiers · +${bonus}% pay` : 'Modifiers · optional, pay more');
    const modGrid = grid('gate-row gate-row--3');
    for (const mod of GATE_MODIFIERS) {
      const on = mods.includes(mod.id);
      const btn = button(
        `gate-mod-${mod.id}`,
        `forge-mod gate-mod${on ? ' is-picked' : ''}`,
        `${mod.name}${on ? ', on' : ''}`,
        () => ({
          title: mod.name,
          meta: `+${Math.round(mod.rewardBonus * 100)}% materials`,
          text: mod.desc,
          note: isGuest ? 'The host chooses.' : on ? 'On. Click to turn it off.' : 'Click to turn it on.',
        }),
        () => choose(`gate-mod-${mod.id}`, () => engine.toggleGateModifier(mod.id))
      );
      btn.setAttribute('aria-pressed', String(on));
      btn.append(el('span', 'forge-mod-name', mod.name), el('span', 'gate-mod-bonus', `+${Math.round(mod.rewardBonus * 100)}%`));
      modGrid.appendChild(btn);
    }

    // ---- Your saved setups. ----
    heading('Loadout');
    const { slots, active } = loadoutsFor(hero);
    const loadouts = grid('altar-tabs gate-loadouts');
    const saved = slots.map((slot, idx) => ({ slot, idx })).filter((entry) => entry.slot);
    if (saved.length) {
      for (const { slot, idx } of saved) {
        const btn = button(
          `gate-loadout-${idx}`,
          `altar-tab${active === idx ? ' is-picked' : ''}`,
          `${slot!.name}${active === idx ? ', in use' : ''}`,
          () => ({
            title: slot!.name,
            meta: loadoutSummaryText(hero, slot!.worn.weapon, slot!.forged),
            text: 'Your skills, gems, passives, Law and gear, as you saved them.',
            note: active === idx ? 'In use.' : 'Click to wear it.',
          }),
          () => {
            carried = { scroll: body.scrollTop, focusId: `gate-loadout-${idx}`, at: performance.now() };
            engine.applyLoadout(idx);
          }
        );
        btn.textContent = slot!.name;
        btn.setAttribute('aria-pressed', String(active === idx));
        loadouts.appendChild(btn);
      }
    } else {
      const btn = button('gate-loadout-save', 'altar-tab', 'Save what I have on', () => ({ title: 'Save this setup', text: 'Keeps your skills, gems, passives, Law and gear, so you can come back to it.', note: 'Click to save it as Loadout 1.' }), () => {
        carried = { scroll: body.scrollTop, focusId: 'gate-loadout-0', at: performance.now() };
        engine.saveLoadout(0);
      });
      btn.textContent = 'Save what I have on';
      loadouts.appendChild(btn);
    }
    body.appendChild(el('p', 'altar-empty', 'Rename and manage saves in the Stash.'));

    body.scrollTop = scrolled;
    queueMicrotask(() => {
      refused = '';
      const target = focusId ? document.getElementById(focusId) : null;
      if (target) target.focus({ preventScroll: true });
      else if (!panel.contains(document.activeElement)) (embark ?? stay).focus({ preventScroll: true });
    });
  };

  // Made again after each choice: put the view back where it was.
  const again = performance.now() - carried.at < 600 ? carried : null;
  draw(again?.focusId);
  if (again) panel.querySelector('.altar-body')!.scrollTop = again.scroll;
  return panel;
}
