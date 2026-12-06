import { FOV_DEFAULT, FOV_MAX, FOV_MIN, GameSettings, getSettings, updateSettings } from '../../game/settings';
import { createEmberPanel } from '../components';
import { appendSectionHeader, createScreenButton, ScreenContext, wireMenuSound } from './screenHelpers';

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
  const panel = createEmberPanel({ className: 'overlay--settings' });
  appendSectionHeader(panel, 'Settings');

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
  list.className = 'setting-list';
  list.append(
    createSettingRow(
      boost.id,
      'Performance Boost',
      'Smoother play with lower resolution, no shadows or bloom, and fewer lights.',
      boost
    ),
    createSettingRow(
      fov.id,
      'Field of View',
      `Higher shows more of the room. Default is ${FOV_DEFAULT}°.`,
      fovControl
    )
  );
  panel.appendChild(list);

  panel.appendChild(
    createScreenButton(sound, {
      label: 'Back (Esc)',
      variant: 'ghost',
      isBack: true,
      onClick: opts.onClose,
    })
  );

  queueMicrotask(() => boost.focus());
  return panel;
}
