/** Player-facing display settings, saved per browser and applied immediately. */
export interface GameSettings {
  performanceBoost: boolean;
  /** Vertical camera field of view, in degrees. */
  fov: number;
}

/** Any narrower and the hero slips behind the bottom HUD at the south wall. */
export const FOV_MIN = 34;
export const FOV_MAX = 50;
export const FOV_DEFAULT = 36;

const SETTINGS_STORAGE_KEY = 'embercrypt_settings_v1';

function normalizeFov(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return FOV_DEFAULT;
  return Math.round(Math.min(FOV_MAX, Math.max(FOV_MIN, value)));
}

function loadSettings(): GameSettings {
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}') as Partial<GameSettings>;
    return { performanceBoost: parsed.performanceBoost === true, fov: normalizeFov(parsed.fov) };
  } catch {
    return { performanceBoost: false, fov: FOV_DEFAULT };
  }
}

let current: Readonly<GameSettings> = loadSettings();

export function getSettings(): Readonly<GameSettings> {
  return current;
}

export function updateSettings(patch: Partial<GameSettings>): void {
  const next = { ...current, ...patch };
  current = { ...next, fov: normalizeFov(next.fov) };
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Storage blocked: the settings still apply until the page is closed.
  }
}
