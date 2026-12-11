import {
  FOV_DEFAULT,
  FOV_MAX,
  FOV_MIN,
  FRAME_LIMITS,
  GameSettings,
  getSettings,
  updateSettings,
} from '../../game/settings';
import { createEmberPanel } from '../components';
import { appendSectionHeader, createScreenButton, ScreenContext, wireMenuSound } from './screenHelpers';
import { zoomToWindow } from './tipCard';

function createSettingRow(id: string, label: string, desc: string, control: HTMLElement): HTMLElement {
  const row = document.createElement('div');
  row.className = 'setting-row';

  const text = document.createElement('div');
  const labelEl = document.createElement('label');
  labelEl.className = 'setting-label';
  labelEl.htmlFor = id;
  labelEl.textContent = label;
  const descEl = document.createElement('p');
  descEl.className = 'setting-desc';
  descEl.id = `${id}-desc`;
  descEl.textContent = desc;
  text.append(labelEl, descEl);

  row.append(text, control);
  return row;
}

export function renderSettingsScreen(
  ctx: ScreenContext,
  opts: { onChange: () => void; onClose: () => void }
): HTMLElement {
  const { sound } = ctx;
  const panel = createEmberPanel({ className: 'overlay--altar overlay--settings' });
  zoomToWindow(ctx, panel);
  appendSectionHeader(panel, 'Settings', { kicker: 'Options' });

  const apply = (patch: Partial<GameSettings>): void => {
    updateSettings(patch);
    opts.onChange();
  };

  const boost = document.createElement('button');
  boost.type = 'button';
  boost.id = 'setting-performance';
  boost.className = 'setting-switch';
  boost.setAttribute('role', 'switch');
  boost.setAttribute('aria-describedby', 'setting-performance-desc');
  const syncBoost = (): void => {
    const on = getSettings().performanceBoost;
    boost.setAttribute('aria-checked', String(on));
    boost.textContent = on ? 'On' : 'Off';
  };
  syncBoost();
  wireMenuSound(sound, boost);
  boost.addEventListener('click', () => {
    apply({ performanceBoost: !getSettings().performanceBoost });
    syncBoost();
  });

  const autoFire = document.createElement('button');
  autoFire.type = 'button';
  autoFire.id = 'setting-autofire';
  autoFire.className = 'setting-switch';
  autoFire.setAttribute('role', 'switch');
  autoFire.setAttribute('aria-describedby', 'setting-autofire-desc');
  const syncAutoFire = (): void => {
    const on = getSettings().autoFire;
    autoFire.setAttribute('aria-checked', String(on));
    autoFire.textContent = on ? 'On' : 'Off';
  };
  syncAutoFire();
  wireMenuSound(sound, autoFire);
  autoFire.addEventListener('click', () => {
    apply({ autoFire: !getSettings().autoFire });
    syncAutoFire();
  });

  const dyslexia = document.createElement('button');
  dyslexia.type = 'button';
  dyslexia.id = 'setting-dyslexia';
  dyslexia.className = 'setting-switch';
  dyslexia.setAttribute('role', 'switch');
  dyslexia.setAttribute('aria-describedby', 'setting-dyslexia-desc');
  const syncDyslexia = (): void => {
    const on = getSettings().dyslexiaFont;
    dyslexia.setAttribute('aria-checked', String(on));
    dyslexia.textContent = on ? 'On' : 'Off';
  };
  syncDyslexia();
  wireMenuSound(sound, dyslexia);
  dyslexia.addEventListener('click', () => {
    apply({ dyslexiaFont: !getSettings().dyslexiaFont });
    document.documentElement.classList.toggle('dyslexia-font', getSettings().dyslexiaFont);
    syncDyslexia();
  });

  const frameLimit = document.createElement('select');
  frameLimit.id = 'setting-frame-limit';
  frameLimit.className = 'setting-select';
  frameLimit.setAttribute('aria-describedby', 'setting-frame-limit-desc');
  for (const fps of FRAME_LIMITS) frameLimit.append(new Option(fps > 0 ? `${fps} FPS` : 'Unlimited', String(fps)));
  frameLimit.value = String(getSettings().frameLimit);
  wireMenuSound(sound, frameLimit);
  frameLimit.addEventListener('change', () => apply({ frameLimit: Number(frameLimit.value) }));

  const fovControl = document.createElement('div');
  fovControl.className = 'setting-slider';
  const fov = document.createElement('input');
  fov.type = 'range';
  fov.id = 'setting-fov';
  fov.min = String(FOV_MIN);
  fov.max = String(FOV_MAX);
  fov.step = '1';
  fov.value = String(getSettings().fov);
  fov.setAttribute('aria-describedby', 'setting-fov-desc');
  const fovValue = document.createElement('output');
  fovValue.htmlFor.add(fov.id);
  const syncFov = (): void => {
    const text = `${getSettings().fov}°`;
    fovValue.textContent = text;
    fov.setAttribute('aria-valuetext', text);
  };
  syncFov();
  fov.addEventListener('input', () => {
    apply({ fov: fov.valueAsNumber });
    syncFov();
  });
  fovControl.append(fov, fovValue);

  const list = document.createElement('div');
  list.className = 'setting-list altar-body';
  list.append(
    createSettingRow(
      boost.id,
      'Performance Boost',
      'Smoother play with lower resolution, no shadows or bloom, and fewer lights.',
      boost
    ),
    createSettingRow(
      autoFire.id,
      'Auto-fire',
      'Your wand and skills aim and fire themselves at the nearest monster. You only move and dash. Applies on the next run.',
      autoFire
    ),
    createSettingRow(
      dyslexia.id,
      'Dyslexia-friendly font',
      'Reads menus and text in Adys, designed for easier reading. Font: Adys by Kristina Kostova, CC BY-ND 4.0.',
      dyslexia
    ),
    createSettingRow(
      frameLimit.id,
      'Frame Limit',
      'Lower keeps your computer cooler and quieter. Higher looks smoother on a fast monitor.',
      frameLimit
    ),
    createSettingRow(
      fov.id,
      'Field of View',
      `Higher shows more of the room. Default is ${FOV_DEFAULT}°.`,
      fovControl
    )
  );
  const footer = document.createElement('div');
  footer.className = 'altar-footer';
  footer.appendChild(createScreenButton(sound, { id: 'btn-settings-back', label: 'Back (Esc)', variant: 'primary', isBack: true, onClick: opts.onClose }));
  panel.append(list, footer);

  queueMicrotask(() => boost.focus());
  return panel;
}
