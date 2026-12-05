import rawAnimations from '../data/animations.json';

export type AnimClipName =
  | 'idle'
  | 'run'
  | 'attack'
  | 'cast'
  | 'dash'
  | 'windup'
  | 'hurt'
  | 'death';

export type AnimTrackName =
  | 'root'
  | 'cape'
  | 'footL'
  | 'footR'
  | 'torso'
  | 'head'
  | 'weapon';

export type AnimEase = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'easeOutBack';

export interface AnimKeyframe {
  t: number;
  dx?: number;
  dy?: number;
  dz?: number;
  rot?: number;
  sx?: number;
  sy?: number;
  emissive?: number;
  emissiveColor?: string;
  alpha?: number;
  ease?: AnimEase;
}

export interface AnimEvent {
  t: number;
  type: 'vfx' | 'sfx' | 'hitFrame' | 'cameraKick';
  id?: string;
  intensity?: number;
}

export interface AnimClip {
  duration: number;
  loop?: boolean;
  tracks: Partial<Record<AnimTrackName, AnimKeyframe[]>>;
  events?: AnimEvent[];
}

export type ClipSet = Partial<Record<AnimClipName, AnimClip>>;

export interface AnimationsLibrary {
  version: number;
  archetypes: Record<string, ClipSet>;
  rigArchetype: Record<string, string>;
  rigs: Record<string, ClipSet>;
}

export interface SampledPartTransform {
  dx: number;
  dy: number;
  dz: number;
  rot: number;
  sx: number;
  sy: number;
  emissive: number;
  emissiveColor?: string;
  alpha: number;
}

export type SampledClipPose = Record<AnimTrackName, SampledPartTransform>;

export const ALL_CLIP_NAMES: AnimClipName[] = [
  'idle',
  'run',
  'attack',
  'cast',
  'dash',
  'windup',
  'hurt',
  'death',
];

export const ALL_TRACK_NAMES: AnimTrackName[] = [
  'root',
  'cape',
  'footL',
  'footR',
  'torso',
  'head',
  'weapon',
];

let currentLibrary: AnimationsLibrary = rawAnimations as AnimationsLibrary;
const listeners = new Set<() => void>();

export function getAnimationsLibrary(): AnimationsLibrary {
  return currentLibrary;
}

export function setAnimationsLibrary(lib: AnimationsLibrary): void {
  currentLibrary = lib;
  for (const fn of listeners) fn();
}

export function subscribeAnimations(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function resolveClip(rigId: string, clipName: AnimClipName): AnimClip | undefined {
  const override = currentLibrary.rigs[rigId]?.[clipName];
  if (override) return override;
  const archName = currentLibrary.rigArchetype[rigId];
  const arch = archName ? currentLibrary.archetypes[archName] : undefined;
  return arch?.[clipName] ?? currentLibrary.archetypes.hero_base?.[clipName];
}

export function isRigClipOverridden(rigId: string, clipName: AnimClipName): boolean {
  return Boolean(currentLibrary.rigs[rigId]?.[clipName]);
}

function applyEase(ease: AnimEase | undefined, x: number): number {
  const t = Math.max(0, Math.min(1, x));
  switch (ease) {
    case 'easeIn':
      return t * t;
    case 'easeOut':
      return 1 - (1 - t) * (1 - t);
    case 'easeInOut':
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    case 'easeOutBack': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }
    default:
      return t;
  }
}

function num(v: number | undefined, fallback: number): number {
  return v === undefined ? fallback : v;
}

function sampleTrack(keys: AnimKeyframe[] | undefined, normT: number): SampledPartTransform {
  if (!keys || keys.length === 0) {
    return { dx: 0, dy: 0, dz: 0, rot: 0, sx: 1, sy: 1, emissive: 0, alpha: 1 };
  }
  if (keys.length === 1 || normT <= keys[0].t) {
    const k = keys[0];
    return {
      dx: num(k.dx, 0),
      dy: num(k.dy, 0),
      dz: num(k.dz, 0),
      rot: num(k.rot, 0),
      sx: num(k.sx, 1),
      sy: num(k.sy, 1),
      emissive: num(k.emissive, 0),
      emissiveColor: k.emissiveColor,
      alpha: num(k.alpha, 1),
    };
  }
  const last = keys[keys.length - 1];
  if (normT >= last.t) {
    return {
      dx: num(last.dx, 0),
      dy: num(last.dy, 0),
      dz: num(last.dz, 0),
      rot: num(last.rot, 0),
      sx: num(last.sx, 1),
      sy: num(last.sy, 1),
      emissive: num(last.emissive, 0),
      emissiveColor: last.emissiveColor,
      alpha: num(last.alpha, 1),
    };
  }

  let a = keys[0];
  let b = last;
  for (let i = 0; i < keys.length - 1; i++) {
    if (normT >= keys[i].t && normT <= keys[i + 1].t) {
      a = keys[i];
      b = keys[i + 1];
      break;
    }
  }
  const span = Math.max(0.0001, b.t - a.t);
  const u = applyEase(b.ease ?? a.ease, (normT - a.t) / span);
  const lerp = (v0: number | undefined, v1: number | undefined, def: number) => {
    const n0 = num(v0, def);
    const n1 = num(v1, def);
    return n0 + (n1 - n0) * u;
  };

  return {
    dx: lerp(a.dx, b.dx, 0),
    dy: lerp(a.dy, b.dy, 0),
    dz: lerp(a.dz, b.dz, 0),
    rot: lerp(a.rot, b.rot, 0),
    sx: lerp(a.sx, b.sx, 1),
    sy: lerp(a.sy, b.sy, 1),
    emissive: lerp(a.emissive, b.emissive, 0),
    emissiveColor: u >= 0.5 ? (b.emissiveColor ?? a.emissiveColor) : (a.emissiveColor ?? b.emissiveColor),
    alpha: lerp(a.alpha, b.alpha, 1),
  };
}

export function sampleClip(clip: AnimClip, normalizedTime: number): SampledClipPose {
  const t = clip.loop
    ? ((normalizedTime % 1) + 1) % 1
    : Math.max(0, Math.min(1, normalizedTime));

  return {
    root: sampleTrack(clip.tracks.root, t),
    cape: sampleTrack(clip.tracks.cape, t),
    footL: sampleTrack(clip.tracks.footL, t),
    footR: sampleTrack(clip.tracks.footR, t),
    torso: sampleTrack(clip.tracks.torso, t),
    head: sampleTrack(clip.tracks.head, t),
    weapon: sampleTrack(clip.tracks.weapon, t),
  };
}

export function collectClipEvents(
  clip: AnimClip,
  prevNormT: number,
  curNormT: number
): AnimEvent[] {
  if (!clip.events || clip.events.length === 0) return [];
  const fired: AnimEvent[] = [];
  if (curNormT >= prevNormT) {
    for (const ev of clip.events) {
      if (ev.t > prevNormT && ev.t <= curNormT) fired.push(ev);
    }
  } else {
    // Looped wrap around 1 -> 0
    for (const ev of clip.events) {
      if (ev.t > prevNormT || ev.t <= curNormT) fired.push(ev);
    }
  }
  return fired;
}
