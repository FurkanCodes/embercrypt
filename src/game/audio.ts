export type MusicTrack = 'none' | 'title' | 'crypt' | 'catacombs' | 'sanctum' | 'boss' | 'merchant';

/**
 * One-shot sound effects. This is also the allowlist for names a co-op host
 * may trigger on a guest, so it must only hold no-argument SFX methods.
 */
export const SFX_NAMES = [
  'shoot',
  'critShoot',
  'enemyHit',
  'enemyKill',
  'dash',
  'flareNova',
  'burnout',
  'torchKindle',
  'torchSnuff',
  'shadeBlink',
  'buyItem',
  'pickupXp',
  'pickupGold',
  'pickupHeart',
  'playerHurt',
  'urnBreak',
  'doorOpen',
  'levelUp',
  'bossRoar',
  'victoryFanfare',
  'gameOver',
  'uiHover',
  'uiConfirm',
  'uiBack',
  'barrelExplode',
  'trapTrigger',
  'skillPyre',
  'skillKeg',
  'skillParry',
  'parryReflect',
  'pillarShatter',
  'solarBeam',
] as const satisfies readonly (keyof SoundEngine)[];

export type SfxName = (typeof SFX_NAMES)[number];

const SFX_NAME_SET: ReadonlySet<string> = new Set(SFX_NAMES);

export function isSfxName(name: unknown): name is SfxName {
  return typeof name === 'string' && SFX_NAME_SET.has(name);
}

interface TrackPattern {
  tempoMs: number;
  bass: number[];
  lead: number[];
  wave: OscillatorType;
}

const MAX_VOICES = 24;

const TRACKS: Record<Exclude<MusicTrack, 'none'>, TrackPattern> = {
  title: {
    tempoMs: 240,
    bass: [110, 0, 110, 0, 130.8, 0, 98, 0],
    lead: [220, 261.6, 329.6, 261.6, 293.7, 329.6, 392, 329.6],
    wave: 'triangle',
  },
  crypt: {
    tempoMs: 195,
    bass: [110, 0, 110, 130.8, 98, 0, 98, 123.5],
    lead: [220, 0, 261.6, 293.7, 329.6, 0, 293.7, 246.9],
    wave: 'triangle',
  },
  catacombs: {
    tempoMs: 205,
    bass: [98, 0, 116.5, 0, 87.3, 0, 98, 0],
    lead: [196, 233.1, 293.7, 0, 261.6, 233.1, 196, 174.6],
    wave: 'sine',
  },
  sanctum: {
    tempoMs: 170,
    bass: [82.4, 82.4, 98, 82.4, 110, 82.4, 92.5, 82.4],
    lead: [164.8, 220, 246.9, 329.6, 293.7, 246.9, 220, 196],
    wave: 'triangle',
  },
  boss: {
    tempoMs: 145,
    bass: [82.4, 0, 82.4, 110, 98, 0, 92.5, 82.4],
    lead: [329.6, 392, 440, 329.6, 493.9, 440, 392, 311.1],
    wave: 'square',
  },
  merchant: {
    tempoMs: 235,
    bass: [130.8, 0, 164.8, 0, 146.8, 0, 196, 0],
    lead: [261.6, 329.6, 392, 440, 392, 329.6, 293.7, 329.6],
    wave: 'sine',
  },
};

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private musicMuted = false;
  private currentTrack: MusicTrack = 'none';
  private stepIndex = 0;
  private musicTimer: number | null = null;
  /** Oscillators currently alive; capped so a mass pickup can't spawn dozens at once. */
  private activeVoices = 0;
  private readonly lastPlayed = new Map<string, number>();

  /**
   * Creates the AudioContext ahead of time (it starts suspended until a user
   * gesture). Constructing it can block for tens of milliseconds, which used to
   * land on the click that starts a run.
   */
  public prewarm(): void {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
    } catch {
      this.ctx = null;
    }
  }

  public unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public toggleMusicMute(): boolean {
    this.musicMuted = !this.musicMuted;
    return this.musicMuted;
  }

  public setMusicTrack(track: MusicTrack): void {
    if (this.currentTrack === track) return;
    this.currentTrack = track;
    this.stepIndex = 0;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (track === 'none') return;
    const cfg = TRACKS[track];
    this.musicTimer = window.setInterval(() => {
      this.tickMusic(cfg);
    }, cfg.tempoMs);
  }

  private tickMusic(cfg: TrackPattern): void {
    if (this.muted || this.musicMuted || !this.ctx || this.ctx.state !== 'running') return;
    const idx = this.stepIndex % cfg.bass.length;
    this.stepIndex += 1;

    const bassFreq = cfg.bass[idx];
    if (bassFreq > 0) {
      this.tone('triangle', bassFreq, bassFreq * 0.98, 0.14, 0.025);
    }
    const leadFreq = cfg.lead[idx];
    if (leadFreq > 0) {
      this.tone(cfg.wave, leadFreq, leadFreq, 0.12, cfg.wave === 'square' ? 0.015 : 0.022);
    }
  }

  private tone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    gainPeak: number,
    delay = 0
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    if (this.activeVoices >= MAX_VOICES) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, startFreq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    this.activeVoices++;
    osc.onended = () => {
      this.activeVoices--;
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  /** True when `key` may play now; false if it already played within `minGapSec`. */
  private allow(key: string, minGapSec: number): boolean {
    if (!this.ctx) return true;
    const now = this.ctx.currentTime;
    const last = this.lastPlayed.get(key);
    if (last !== undefined && now - last < minGapSec) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  public shoot(): void {
    this.tone('square', 520, 220, 0.075, 0.055);
  }

  public critShoot(): void {
    this.tone('sawtooth', 760, 290, 0.095, 0.065);
  }

  public enemyHit(): void {
    if (!this.allow('enemyHit', 0.04)) return;
    this.tone('triangle', 220, 95, 0.06, 0.065);
  }

  public enemyKill(): void {
    if (!this.allow('enemyKill', 0.05)) return;
    this.tone('square', 280, 90, 0.11, 0.07);
    this.tone('triangle', 460, 680, 0.08, 0.045, 0.03);
  }

  public dash(): void {
    this.tone('sawtooth', 260, 620, 0.11, 0.06);
  }

  public flareNova(): void {
    this.tone('sawtooth', 180, 620, 0.16, 0.09);
    this.tone('triangle', 440, 120, 0.24, 0.085, 0.05);
  }

  public burnout(): void {
    this.tone('sawtooth', 320, 75, 0.28, 0.095);
    this.tone('square', 160, 60, 0.25, 0.06, 0.06);
  }

  public torchKindle(): void {
    if (!this.allow('torchKindle', 0.05)) return;
    this.tone('triangle', 520, 820, 0.11, 0.045);
  }

  public torchSnuff(): void {
    if (!this.allow('torchSnuff', 0.05)) return;
    this.tone('sine', 340, 110, 0.14, 0.05);
  }

  public shadeBlink(): void {
    this.tone('sine', 680, 240, 0.12, 0.05);
  }

  public buyItem(): void {
    this.tone('square', 660, 880, 0.08, 0.055, 0);
    this.tone('square', 880, 1180, 0.1, 0.055, 0.06);
  }

  public pickupXp(): void {
    if (!this.allow('pickupXp', 0.06)) return;
    this.tone('sine', 640, 920, 0.06, 0.04);
  }

  public pickupGold(): void {
    if (!this.allow('pickupGold', 0.07)) return;
    this.tone('square', 880, 1280, 0.09, 0.05);
  }

  public pickupHeart(): void {
    this.tone('sine', 523, 784, 0.14, 0.07);
  }

  public playerHurt(): void {
    this.tone('sawtooth', 190, 65, 0.22, 0.11);
  }

  public urnBreak(): void {
    if (!this.allow('urnBreak', 0.05)) return;
    this.tone('triangle', 320, 110, 0.08, 0.06);
  }

  public doorOpen(): void {
    this.tone('triangle', 220, 330, 0.12, 0.065);
    this.tone('triangle', 330, 440, 0.16, 0.065, 0.09);
  }

  public levelUp(): void {
    this.tone('square', 440, 554, 0.09, 0.06, 0);
    this.tone('square', 554, 659, 0.09, 0.06, 0.07);
    this.tone('square', 659, 880, 0.18, 0.065, 0.14);
  }

  public bossRoar(): void {
    this.tone('sawtooth', 140, 52, 0.36, 0.11);
    this.tone('square', 110, 48, 0.32, 0.075, 0.06);
  }

  public victoryFanfare(): void {
    this.tone('square', 440, 554, 0.11, 0.06, 0);
    this.tone('square', 554, 659, 0.11, 0.06, 0.1);
    this.tone('square', 659, 880, 0.16, 0.07, 0.2);
    this.tone('triangle', 880, 1175, 0.32, 0.07, 0.34);
  }

  public gameOver(): void {
    this.tone('sawtooth', 300, 180, 0.18, 0.085, 0);
    this.tone('sawtooth', 220, 110, 0.24, 0.085, 0.16);
    this.tone('sawtooth', 150, 62, 0.34, 0.085, 0.34);
  }

  public uiHover(): void {
    this.tone('triangle', 520, 660, 0.035, 0.025);
  }

  public uiConfirm(): void {
    this.tone('square', 440, 660, 0.055, 0.04, 0);
    this.tone('triangle', 660, 880, 0.075, 0.04, 0.035);
  }

  public uiBack(): void {
    this.tone('triangle', 420, 260, 0.06, 0.035);
  }

  public barrelExplode(): void {
    if (!this.allow('barrelExplode', 0.08)) return;
    this.tone('sawtooth', 150, 42, 0.28, 0.12);
    this.tone('square', 220, 58, 0.22, 0.08, 0.03);
  }

  public trapTrigger(): void {
    this.tone('sawtooth', 380, 140, 0.1, 0.05);
  }

  public skillPyre(): void {
    this.tone('triangle', 260, 580, 0.14, 0.06, 0);
    this.tone('sawtooth', 180, 90, 0.22, 0.07, 0.06);
  }

  public skillKeg(): void {
    this.tone('square', 210, 140, 0.11, 0.06, 0);
    this.tone('triangle', 150, 95, 0.14, 0.05, 0.04);
  }

  public skillParry(): void {
    this.tone('triangle', 520, 880, 0.1, 0.06, 0);
    this.tone('sine', 880, 1320, 0.12, 0.045, 0.03);
  }

  public parryReflect(): void {
    this.tone('square', 740, 1480, 0.08, 0.075, 0);
    this.tone('triangle', 980, 1760, 0.1, 0.055, 0.025);
  }

  public pillarShatter(): void {
    this.tone('sawtooth', 130, 38, 0.34, 0.11, 0);
    this.tone('square', 95, 34, 0.28, 0.08, 0.05);
  }

  public solarBeam(): void {
    this.tone('sawtooth', 310, 620, 0.26, 0.08, 0);
    this.tone('sine', 620, 940, 0.3, 0.06, 0.06);
  }
}
