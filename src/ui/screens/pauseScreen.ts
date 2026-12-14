import { weaponName } from '../../game/gear';
import { getUpgradeById } from '../../game/upgrades';
import { WEAPONS } from '../../game/weapons';
import { createEmberPanel } from '../components';
import { appendSectionHeader, createPixelIcon, createScreenButton, formatTime, ScreenContext } from './screenHelpers';
import { createTipButton, createTipCard, type Tip, zoomToWindow } from './tipCard';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** The pause menu, in the Altar's look: what you have, the few things you can change, and the ways out. */
export function renderPausedScreen(ctx: ScreenContext): HTMLElement {
  const { engine, sprites, sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--altar overlay--pause' });
  const tips = createTipCard(panel);
  zoomToWindow(ctx, panel);

  const draw = (focusId?: string): void => {
    const local = engine.player;
    const hero = WEAPONS[local.weaponId];
    const inHub = engine.room?.roomType === 'hub';
    const scrolled = panel.querySelector('.altar-body')?.scrollTop ?? 0;
    panel.querySelectorAll(':scope > :not(.ec-panel__corners)').forEach((child) => child.remove());
    tips.hide();

    const where = inHub
      ? 'Sanctuary Hub'
      : engine.selectedMission.kind === 'survive'
        ? `Last Stand · ${formatTime(local.runTime)} · ${local.kills} slain`
        : `Floor ${engine.room.floor} · ${engine.room.biomeName} · Chamber ${engine.room.roomIndex + 1}/4`;
    appendSectionHeader(panel, 'Paused', {
      kicker: `${hero.heroName} · ${weaponName(local.weaponId, local.gear)}`,
      sub: engine.roomCode ? `${where} · Room ${engine.roomCode}` : where,
    });

    if (!inHub) {
      const stats = el('div', 'altar-stats');
      for (const text of [`Level ${local.level}`, formatTime(local.runTime), `${local.kills} slain`, `${local.gold}G`]) stats.appendChild(el('span', 'altar-stat', text));
      panel.appendChild(stats);
    }

    const body = el('div', 'altar-body');
    const resume = createScreenButton(sound, {
      id: 'btn-resume',
      label: 'Resume (Esc)',
      variant: 'primary',
      isBack: true,
      onClick: () => engine.togglePause(),
    });
    panel.append(body, resume, tips.card);
    body.scrollTop = scrolled;
    queueMicrotask(() => document.getElementById(focusId ?? 'btn-resume')?.focus({ preventScroll: true }));

    const title = (text: string): void => {
      body.appendChild(el('h3', 'gear-slot-title', text));
    };

    /** A wide button: its name, and on the right what it is set to. */
    const row = (id: string, label: string, value: string, tip: Tip, onClick: () => void, danger = false): HTMLButtonElement => {
      const btn = createTipButton(sound, tips, { id, className: `altar-row${danger ? ' is-danger' : ''}`, label: `${label}${value ? `, ${value}` : ''}`, tip: () => tip, onClick });
      btn.append(el('span', 'altar-row-label', label), el('span', 'altar-row-value', value));
      return btn;
    };

    // Something that would cost the player what they found.
    const atStake = engine.findsToLose();
    if (atStake > 0) {
      body.appendChild(el('p', 'pause-warning', `Leaving or restarting now costs ${atStake} of the ${engine.finds.length} items you found.`));
    }

    // ---- What the hero carries. ----
    if (!inHub) {
      const owned = local.relicOrder.filter((id) => !id.startsWith('skill:') && getUpgradeById(id));
      title(`Relics · ${owned.length}`);
      if (owned.length === 0) {
        body.appendChild(el('p', 'altar-empty', 'None yet. You choose one at each level.'));
      } else {
        const tray = el('div', 'altar-tray');
        for (const id of owned) {
          const def = getUpgradeById(id)!;
          const count = local.relics[id] ?? 1;
          const tile = createTipButton(sound, tips, {
            id: `pause-relic-${id}`,
            className: 'altar-tile',
            label: `${def.name}${count > 1 ? `, ${count} held` : ''}`,
            tip: () => ({ title: def.name, meta: `${def.tag}${count > 1 ? ` · ${count} held` : ''}`, text: def.desc }),
            onClick: () => undefined,
          });
          tile.appendChild(createPixelIcon(sprites.relicIcons[def.icon], 'altar-icon'));
          if (count > 1) tile.appendChild(el('span', 'altar-badge', `×${count}`));
          tray.appendChild(tile);
        }
        body.appendChild(tray);
      }
    }

    // ---- Things you can change. ----
    title('Options');
    const options = el('div', 'altar-rows');
    options.appendChild(
      row('btn-settings', 'Settings', '', { title: 'Settings', text: 'Video, sound and other options.' }, () => ctx.openSettings())
    );
    const muted = sound.isMuted();
    options.appendChild(
      row('btn-pause-sound', 'Sound', muted ? 'Off · M' : 'On · M', { title: 'Sound', meta: 'Key: M', text: 'Turns every sound on or off.' }, () => {
        sound.toggleMute();
        draw('btn-pause-sound');
      })
    );
    const musicMuted = sound.isMusicMuted();
    options.appendChild(
      row('btn-pause-music', 'Music', musicMuted ? 'Off · N' : 'On · N', { title: 'Music', meta: 'Key: N', text: 'Turns the music on or off. Other sounds stay.' }, () => {
        sound.toggleMusicMute();
        draw('btn-pause-music');
      })
    );
    if (engine.roomCode) {
      const code = engine.roomCode;
      const copy = row('btn-pause-code', 'Room code', code, { title: 'Room code', text: 'Copies the code to share. Friends can join with it, even after a run has started.' }, () => {
        void navigator.clipboard?.writeText(code);
        const value = copy.querySelector('.altar-row-value');
        if (value) value.textContent = 'Copied!';
        window.setTimeout(() => {
          if (value) value.textContent = code;
        }, 1200);
      });
      options.appendChild(copy);
    }
    body.appendChild(options);

    // ---- The ways out. In a run they ask twice. ----
    title('Leave');
    const exits = el('div', 'altar-rows');
    const exit = (id: string, label: string, tip: Tip, go: () => void): void => {
      const btn = row(id, label, '', tip, () => {
        if (inHub || btn.classList.contains('is-armed')) return go();
        btn.classList.add('is-armed');
        sound.uiBack();
        btn.querySelector('.altar-row-value')!.textContent = 'Click again';
      }, true);
      const disarm = (): void => {
        if (!btn.classList.contains('is-armed')) return;
        btn.classList.remove('is-armed');
        btn.querySelector('.altar-row-value')!.textContent = '';
      };
      btn.addEventListener('mouseleave', disarm);
      btn.addEventListener('blur', disarm);
      exits.appendChild(btn);
    };
    if (!inHub && engine.role !== 'guest') {
      exit('btn-pause-restart', 'Restart', { title: 'Restart', text: 'Starts this mission over from the beginning.', note: 'This run is lost. Click twice to confirm.' }, () => engine.startNewRun());
      exit(
        'btn-pause-hub',
        'Return to Hub',
        { title: 'Return to Hub', text: 'Leaves this mission and goes back to the Sanctuary Hub.', note: 'You get no end-of-mission pay. Materials you already picked up are kept. Click twice to confirm.' },
        () => engine.chooseMission()
      );
    }
    exit(
      'btn-pause-title',
      'Title Screen',
      { title: 'Title Screen', text: inHub ? 'Goes back to the title screen.' : 'Ends this run and goes to the title screen.', note: inHub ? '' : 'This run is lost. Click twice to confirm.' },
      () => engine.returnToTitle()
    );
    body.appendChild(exits);
  };

  draw();
  return panel;
}
