/** Player-facing display settings, saved per browser and applied immediately. */
export interface GameSettings {
  performanceBoost: boolean;
  /** Wand/skills aim and fire themselves; the hero only moves and dashes. */
  autoFire: boolean;
  /** The one-time "SPACE: RELEASE" lesson has been seen and dismissed. */
  releaseLessonSeen: boolean;
  /** Camera shake from Releases and big hits. Off keeps every other cue. */
  screenShake: boolean;

  /** Vertical camera field of view, in degrees. */
  fov: number;
  /** Most frames drawn per second; 0 is unlimited. */
  frameLimit: number;
}

export const FRAME_LIMITS = [60, 120, 0];
const FRAME_LIMIT_DEFAULT = 60;

export const FOV_MIN = 34;
export const FOV_MAX = 50;
export const FOV_DEFAULT = 36;

const SETTINGS_STORAGE_KEY = 'embercrypt_settings_v1';

function normalizeFov(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return FOV_DEFAULT;
  return Math.round(Math.min(FOV_MAX, Math.max(FOV_MIN, value)));
}

function normalizeFrameLimit(value: unknown): number {
  return FRAME_LIMITS.find((limit) => limit === value) ?? FRAME_LIMIT_DEFAULT;
}

function loadSettings(): GameSettings {
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}') as Partial<GameSettings>;
    return {
      performanceBoost: parsed.performanceBoost === true,
      autoFire: parsed.autoFire !== false,
      releaseLessonSeen: parsed.releaseLessonSeen === true,
      screenShake: parsed.screenShake !== false,
      fov: normalizeFov(parsed.fov),
      frameLimit: normalizeFrameLimit(parsed.frameLimit),
    };
  } catch {
    return { performanceBoost: false, autoFire: true, releaseLessonSeen: false, screenShake: true, fov: FOV_DEFAULT, frameLimit: FRAME_LIMIT_DEFAULT };
  }
}

let current: Readonly<GameSettings> = loadSettings();

export function getSettings(): Readonly<GameSettings> {
  return current;
}

export function updateSettings(patch: Partial<GameSettings>): void {
  const next = { ...current, ...patch };
  current = { ...next, fov: normalizeFov(next.fov), frameLimit: normalizeFrameLimit(next.frameLimit) };
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Storage blocked: the settings still apply until the page is closed.
  }
}
