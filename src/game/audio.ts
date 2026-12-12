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
  'orbLaunch',
  'orbImpact',
  'tideRoll',
  'tideGather',
  'tideSlam',
  'skillKeg',
  'skillParry',
  'parryReflect',
  'pillarShatter',
  'solarBeam',
  'overdriveEnter',
  'overdriveWarn',
  'heatReady',
  'greedSting',
  'batScreech',
  'batDie',
  'bloaterSpawn',
  'bloaterBurst',
  'archerSpawn',
  'archerDie',
  'leechSpawn',
  'leechDie',
  'chestOpen',
  'chestDenied',
  'altarCall',
  'altarLit',
  'curseTaken',
  'curseLifted',
  'goalDone',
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

type Bus = 'sfx' | 'music' | 'ui';

interface ToneOpts {
  bus?: Bus;
  /** 0..1 amount sent to the generated-space convolver reverb. */
  verb?: number;
  /** 0..1 amount sent to the music echo (lead lines only, mostly). */
  echo?: number;
  attack?: number;
  /** Lowpass the voice through this many Hz (warmth, less beep). */
  lp?: number;
  /** Run through the shared soft-clip curve (growls, snarls, big blasts). */
  drive?: boolean;
}

interface NoiseOpts {
  bus?: Bus;
  verb?: number;
  delay?: number;
  type?: BiquadFilterType;
  from: number;
  to?: number;
  q?: number;
}

const MAX_VOICES = 36;
/** Minor pentatonic steps, as multiples of the first note. */
const ORB_SCALE = [1, 1.189, 1.335, 1.498, 1.782];
/** Bell partials: inharmonic ratios and their gains — the "struck metal/ember" recipe. */
const BELL_PARTIALS: Array<[number, number]> = [
  [1, 1],
  [2.74, 0.45],
  [5.43, 0.16],
  [8.21, 0.06],
];
/** Soft-clip curve shared by every driven voice. */
const DRIVE_CURVE = (():
  Float32Array<ArrayBuffer> => {
  const curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const x = (i / 127.5) - 1;
    curve[i] = Math.tanh(2.2 * x);
  }
  return curve;
})();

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
  private masterFilter: BiquadFilterNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private uiBus: GainNode | null = null;
  /** Send input for the generated-space convolver; voices tap in with their own send gains. */
  private verbIn: GainNode | null = null;
  /** Send input for the music echo-feedback chain. */
  private echoIn: GainNode | null = null;
  private echoNode: DelayNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private filterMuffled = false;
  private combatActive = false;
  private killComboCount = 0;
  private killComboUntil = 0;
  private pickupComboCount = 0;
  private pickupComboUntil = 0;
  private readonly orbRuns = new Map<string, { note: number; at: number }>();

  /** Short stereo noise burst with exponential decay — the convolver's "room". */
  private makeImpulse(): AudioBuffer | null {
    if (!this.ctx) return null;
    const len = Math.floor(this.ctx.sampleRate * 2.4);
    const buf = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const white = Math.random() * 2 - 1;
        // One-pole smoothing darkens the tail so the space reads as stone, not static.
        last = last * 0.72 + white * 0.28;
        data[i] = last * Math.pow(1 - t, 2.6) * 0.9;
      }
    }
    return buf;
  }

  private ensureMasterGraph(): void {
    if (!this.ctx || this.masterFilter) return;
    try {
      const ctx = this.ctx;
      // Master chain: buses -> mood lowpass (low-HP muffle) -> glue compressor -> destination.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.24;
      comp.connect(ctx.destination);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = this.filterMuffled ? 750 : 18000;
      filter.Q.value = 0.7;
      filter.connect(comp);
      this.masterFilter = filter;

      const mkBus = (level: number): GainNode => {
        const g = ctx.createGain();
        g.gain.value = level;
        g.connect(filter);
        return g;
      };
      this.sfxBus = mkBus(1);
      this.musicBus = mkBus(0.85);
      this.uiBus = mkBus(0.8);

      // Reverb send: voices tap in here, the wet tail returns through the master filter.
      const verb = ctx.createConvolver();
      const impulse = this.makeImpulse();
      if (impulse) verb.buffer = impulse;
      const verbOut = ctx.createGain();
      verbOut.gain.value = 0.55;
      verb.connect(verbOut);
      verbOut.connect(filter);
      const verbIn = ctx.createGain();
      verbIn.connect(verb);
      this.verbIn = verbIn;

      // Echo send for music leads: dotted-step delay with dark feedback.
      const delay = ctx.createDelay(2);
      delay.delayTime.value = 0.36;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.32;
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 1800;
      delay.connect(damp);
      damp.connect(feedback);
      feedback.connect(delay);
      const echoOut = ctx.createGain();
      echoOut.gain.value = 0.5;
      delay.connect(echoOut);
      echoOut.connect(this.musicBus);
      const echoIn = ctx.createGain();
      echoIn.connect(delay);
      this.echoIn = echoIn;
      this.echoNode = delay;
    } catch {
      this.masterFilter = null;
      this.sfxBus = null;
      this.musicBus = null;
      this.uiBus = null;
      this.verbIn = null;
      this.echoIn = null;
      this.echoNode = null;
    }
  }

  private busNode(bus: Bus): AudioNode {
    const node = bus === 'music' ? this.musicBus : bus === 'ui' ? this.uiBus : this.sfxBus;
    return node ?? this.masterFilter ?? this.ctx!.destination;
  }

  /** Connects a voice's output gain to its bus, plus optional reverb/echo sends. Returns nodes to clean up. */
  private tap(out: AudioNode, opts: ToneOpts): AudioNode[] {
    const nodes: AudioNode[] = [];
    out.connect(this.busNode(opts.bus ?? 'sfx'));
    if (opts.verb && opts.verb > 0 && this.verbIn && this.ctx) {
      const send = this.ctx.createGain();
      send.gain.value = opts.verb;
      out.connect(send);
      send.connect(this.verbIn);
      nodes.push(send);
    }
    if (opts.echo && opts.echo > 0 && this.echoIn && this.ctx) {
      const send = this.ctx.createGain();
      send.gain.value = opts.echo;
      out.connect(send);
      send.connect(this.echoIn);
      nodes.push(send);
    }
    return nodes;
  }

  private getNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (this.noiseBuffer) return this.noiseBuffer;
    const len = Math.floor(this.ctx.sampleRate * 0.5);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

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
      this.ensureMasterGraph();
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
    this.ensureMasterGraph();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setFilterMood(muffled: boolean): void {
    if (this.filterMuffled === muffled) return;
    this.filterMuffled = muffled;
    if (!this.ctx || !this.masterFilter) return;
    const targetFreq = muffled ? 750 : 18000;
    this.masterFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.08);
  }

  public setCombatIntensity(active: boolean): void {
    this.combatActive = active;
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
    if (this.echoNode && this.ctx) {
      // Dotted-step echo: one and a half steps behind the lead.
      this.echoNode.delayTime.setTargetAtTime((cfg.tempoMs / 1000) * 1.5, this.ctx.currentTime, 0.1);
    }
    this.musicTimer = window.setInterval(() => {
      this.tickMusic(cfg);
    }, cfg.tempoMs);
  }

  private tickMusic(cfg: TrackPattern): void {
    if (this.muted || this.musicMuted || !this.ctx || this.ctx.state !== 'running') return;
    const step = this.stepIndex;
    this.stepIndex += 1;
    const idx = step % cfg.bass.length;
    // Every fourth pass through the pattern drops the lead an octave — the loop breathes.
    const bar = Math.floor(step / cfg.bass.length) % 4;
    const leadMul = bar === 3 ? 0.5 : 1;

    const bassFreq = cfg.bass[idx];
    if (bassFreq > 0) {
      this.tone('triangle', bassFreq, bassFreq * 0.98, 0.16, 0.03, 0, { bus: 'music', verb: 0.06 });
      this.tone('sine', bassFreq, bassFreq * 0.98, 0.16, 0.022, 0, { bus: 'music' });
      // A soft pad chord under the step changes, root + fifth, long and quiet.
      if (idx % 4 === 0) {
        const padDur = (cfg.tempoMs / 1000) * 3.4;
        this.tone('sine', bassFreq * 2, bassFreq * 2, padDur, 0.011, 0, { bus: 'music', verb: 0.3, attack: 0.12 });
        this.tone('sine', bassFreq * 3, bassFreq * 3, padDur, 0.007, 0.02, { bus: 'music', verb: 0.3, attack: 0.14 });
      }
    }
    const leadFreq = cfg.lead[idx] * leadMul;
    if (leadFreq > 0) {
      this.tone(cfg.wave, leadFreq, leadFreq, 0.14, cfg.wave === 'square' ? 0.012 : 0.02, 0, {
        bus: 'music',
        verb: 0.22,
        echo: 0.4,
        lp: cfg.wave === 'square' ? 2400 : undefined,
      });
    }
    if (this.combatActive && this.currentTrack !== 'title' && this.currentTrack !== 'merchant') {
      if (idx === 0 || idx === 4 || (this.currentTrack === 'boss' && idx === 6)) {
        this.tone('sine', 120, 42, 0.09, 0.04, 0, { bus: 'music', verb: 0.04 });
      }
      if (idx % 4 === 2 || (this.currentTrack === 'boss' && idx % 2 === 1)) {
        this.noise({ from: 5200, dur: 0.045, peak: this.currentTrack === 'boss' ? 0.02 : 0.014, type: 'highpass', bus: 'music' });
      }
    }
  }

  private jitter(freq: number, pct = 0.06): number {
    return freq * (1 + (Math.random() * 2 - 1) * pct);
  }

  /** One oscillator voice: pitch glide, shaped envelope, optional warmth/drive/sends. */
  private tone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    gainPeak: number,
    delay = 0,
    opts: ToneOpts = {}
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    if (this.activeVoices >= MAX_VOICES) return;
    this.ensureMasterGraph();
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, startFreq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);

    const gain = this.ctx.createGain();
    const attack = opts.attack ?? 0.008;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const extra: AudioNode[] = [osc, gain];
    let head: AudioNode = osc;
    if (opts.drive) {
      const shaper = this.ctx.createWaveShaper();
      shaper.curve = DRIVE_CURVE;
      head.connect(shaper);
      head = shaper;
      extra.push(shaper);
    }
    if (opts.lp) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = opts.lp;
      head.connect(lp);
      head = lp;
      extra.push(lp);
    }
    head.connect(gain);
    extra.push(...this.tap(gain, opts));

    this.activeVoices++;
    osc.onended = () => {
      this.activeVoices--;
      for (const node of extra) node.disconnect();
    };
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  /** Filtered noise voice: whooshes, bursts, crackle — the grit every tone is missing. */
  private noise(opts: NoiseOpts & { dur: number; peak: number }): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    if (this.activeVoices >= MAX_VOICES) return;
    const buf = this.getNoiseBuffer();
    if (!buf) return;
    this.ensureMasterGraph();
    const now = this.ctx.currentTime + (opts.delay ?? 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.type ?? 'bandpass';
    filter.Q.value = opts.q ?? 1.2;
    filter.frequency.setValueAtTime(Math.max(40, opts.from), now);
    if (opts.to) filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.to), now + opts.dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(opts.peak, now + Math.min(0.015, opts.dur * 0.15));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.dur);

    src.connect(filter);
    filter.connect(gain);
    const extra: AudioNode[] = [src, filter, gain, ...this.tap(gain, opts)];

    this.activeVoices++;
    src.onended = () => {
      this.activeVoices--;
      for (const node of extra) node.disconnect();
    };
    src.start(now);
    src.stop(now + opts.dur + 0.01);
  }

  /** Sine pitch-drop + a breath of noise: the body of every hit and boom. */
  private thump(freq: number, dur: number, peak: number, delay = 0, verb = 0.1): void {
    this.tone('sine', freq, freq * 0.42, dur, peak, delay, { verb });
    this.noise({ from: Math.min(3000, freq * 9), to: freq * 2, dur: dur * 0.7, peak: peak * 0.5, delay, verb: verb * 0.6 });
  }

  /** Additive bell: inharmonic partials over a long decay. Chimes, tolls, level-ups. */
  private bell(freq: number, dur: number, peak: number, delay = 0, verb = 0.35, bus: Bus = 'sfx'): void {
    for (const [ratio, amt] of BELL_PARTIALS) {
      this.tone('sine', freq * ratio, freq * ratio, dur * (ratio === 1 ? 1 : 0.55), peak * amt, delay, { verb, bus });
    }
  }

  /** Random short crackle ticks inside a window — embers, splinters, debris. */
  private crackle(count: number, windowSec: number, peak: number, delay = 0, verb = 0.15): void {
    for (let i = 0; i < count; i++) {
      const at = delay + Math.random() * windowSec;
      this.noise({ from: 1800 + Math.random() * 3800, dur: 0.02 + Math.random() * 0.03, peak: peak * (0.4 + Math.random() * 0.6), delay: at, type: 'bandpass', q: 6, verb });
    }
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

  /** Each orb in a volley plays the next note up; a pause starts again from the bottom. */
  private nextOrbPitch(key: string): number {
    const now = this.ctx?.currentTime ?? 0;
    const run = this.orbRuns.get(key);
    const note = run && now - run.at < 0.3 ? (run.note + 1) % ORB_SCALE.length : 0;
    this.orbRuns.set(key, { note, at: now });
    return ORB_SCALE[note];
  }

  // ---------------------------------------------------------------------------
  // Combat voices
  // ---------------------------------------------------------------------------

  public shoot(): void {
    const p = this.jitter(520, 0.06);
    this.tone('triangle', p, p * 0.45, 0.07, 0.04, 0, { verb: 0.08, lp: 2600 });
    this.noise({ from: 2600, to: 900, dur: 0.04, peak: 0.028, verb: 0.05 });
  }

  public critShoot(): void {
    const p = this.jitter(760, 0.05);
    this.tone('sawtooth', p, p * 0.38, 0.09, 0.045, 0, { verb: 0.14, lp: 3200 });
    this.bell(p * 2, 0.12, 0.018, 0, 0.2);
  }

  public enemyHit(): void {
    if (!this.allow('enemyHit', 0.04)) return;
    const p = this.jitter(220, 0.08);
    this.tone('triangle', p, p * 0.43, 0.055, 0.05, 0, { verb: 0.06, lp: 1600 });
    this.noise({ from: 1400, to: 500, dur: 0.035, peak: 0.03, verb: 0.04 });
  }

  public enemyKill(): void {
    if (!this.allow('enemyKill', 0.05)) return;
    const now = this.ctx?.currentTime ?? 0;
    this.killComboCount = now <= this.killComboUntil ? Math.min(8, this.killComboCount + 1) : 0;
    this.killComboUntil = now + 1.5;
    const climb = 1 + this.killComboCount * 0.055;
    this.thump(240 * climb, 0.1, 0.055, 0, 0.12);
    this.tone('triangle', 460 * climb, 680 * climb, 0.08, 0.03, 0.03, { verb: 0.16, lp: 2400 });
    this.noise({ from: 900, to: 200, dur: 0.09, peak: 0.035, delay: 0.01, verb: 0.1 });
  }

  public dash(): void {
    this.noise({ from: 500, to: 2400, dur: 0.12, peak: 0.055, q: 1.6, verb: 0.1 });
    this.tone('sine', 300, 560, 0.09, 0.025, 0.01, { verb: 0.08 });
  }

  public flareNova(): void {
    // The signature blast: sub drop, driven saw stack, noise wall, ember crackle tail.
    this.tone('sine', 150, 30, 0.5, 0.13, 0, { verb: 0.3, drive: true });
    this.tone('sawtooth', 190, 640, 0.28, 0.07, 0, { verb: 0.22, drive: true, lp: 3200 });
    this.tone('sawtooth', 205, 590, 0.26, 0.05, 0.015, { verb: 0.22, drive: true, lp: 2800 });
    this.noise({ from: 4200, to: 160, dur: 0.42, peak: 0.1, q: 0.7, verb: 0.3 });
    this.noise({ from: 300, to: 90, dur: 0.3, peak: 0.075, delay: 0.02, type: 'lowpass', verb: 0.25 });
    this.crackle(10, 0.3, 0.03, 0.08, 0.25);
  }

  public burnout(): void {
    this.tone('sawtooth', 320, 70, 0.34, 0.07, 0, { verb: 0.25, drive: true, lp: 1400 });
    this.noise({ from: 2600, to: 180, dur: 0.32, peak: 0.06, verb: 0.2 });
    this.crackle(6, 0.25, 0.025, 0.05, 0.2);
  }

  public orbLaunch(): void {
    if (!this.allow('orbLaunch', 0.03)) return;
    const pitch = this.nextOrbPitch('launch');
    this.noise({ from: 500 * pitch, to: 1900 * pitch, dur: 0.16, peak: 0.07, q: 1.4, verb: 0.12 });
    this.tone('triangle', 330 * pitch, 440 * pitch, 0.1, 0.032, 0, { verb: 0.1, lp: 2200 });
  }

  public orbImpact(): void {
    if (!this.allow('orbImpact', 0.03)) return;
    const pitch = this.nextOrbPitch('impact');
    this.noise({ from: 1500 * pitch, to: 220, dur: 0.14, peak: 0.08, q: 1.1, verb: 0.14 });
    this.thump(165 * pitch, 0.12, 0.065, 0, 0.12);
    this.crackle(4, 0.1, 0.028, 0.01, 0.15);
  }

  public tideRoll(): void {
    this.noise({ from: 160, to: 820, dur: 0.75, peak: 0.13, q: 0.8, type: 'lowpass', verb: 0.3 });
    this.tone('sawtooth', 62, 110, 0.7, 0.04, 0, { verb: 0.25, drive: true, lp: 700 });
  }

  public tideGather(): void {
    this.noise({ from: 400, to: 3200, dur: 0.6, peak: 0.06, q: 1.3, verb: 0.18 });
    this.tone('triangle', 130, 620, 0.6, 0.04, 0, { verb: 0.16, lp: 2000 });
  }

  public tideSlam(): void {
    this.thump(120, 0.45, 0.11, 0, 0.28);
    this.noise({ from: 2400, to: 90, dur: 0.45, peak: 0.1, q: 0.8, verb: 0.26 });
    this.tone('sawtooth', 170, 40, 0.3, 0.04, 0, { verb: 0.22, drive: true, lp: 1200 });
    this.crackle(7, 0.22, 0.03, 0.03, 0.2);
  }

  public skillPyre(): void {
    this.tone('triangle', 260, 580, 0.14, 0.042, 0, { verb: 0.16, lp: 2200 });
    this.thump(150, 0.16, 0.05, 0.05, 0.16);
    this.noise({ from: 700, to: 200, dur: 0.16, peak: 0.04, delay: 0.04, verb: 0.14 });
  }

  public skillKeg(): void {
    this.thump(180, 0.12, 0.06, 0, 0.12);
    this.tone('triangle', 150, 95, 0.14, 0.04, 0.03, { verb: 0.12, lp: 1200 });
    this.crackle(4, 0.08, 0.025, 0.02, 0.12);
  }

  public skillParry(): void {
    this.bell(660, 0.22, 0.045, 0, 0.3);
    this.bell(880, 0.18, 0.03, 0.04, 0.3);
  }

  public parryReflect(): void {
    this.bell(880, 0.2, 0.05, 0, 0.35);
    this.noise({ from: 3200, to: 4200, dur: 0.08, peak: 0.035, q: 4, verb: 0.2 });
    this.tone('triangle', 740, 1480, 0.09, 0.04, 0.01, { verb: 0.2, lp: 3000 });
  }

  public pillarShatter(): void {
    this.noise({ from: 2800, to: 140, dur: 0.32, peak: 0.09, q: 0.8, verb: 0.24 });
    this.tone('sawtooth', 130, 38, 0.3, 0.06, 0, { verb: 0.22, drive: true, lp: 1100 });
    this.crackle(8, 0.2, 0.03, 0.02, 0.2);
  }

  public solarBeam(): void {
    this.tone('sawtooth', 310, 620, 0.26, 0.05, 0, { verb: 0.2, drive: true, lp: 2600 });
    this.tone('sine', 620, 940, 0.28, 0.035, 0.06, { verb: 0.22 });
    this.noise({ from: 1200, to: 3800, dur: 0.24, peak: 0.03, q: 2, verb: 0.18 });
  }

  public overdriveEnter(): void {
    this.tone('triangle', 440, 880, 0.11, 0.045, 0, { verb: 0.18, lp: 2600 });
    this.tone('sine', 660, 1180, 0.14, 0.033, 0.04, { verb: 0.2 });
    this.noise({ from: 600, to: 2600, dur: 0.14, peak: 0.03, q: 1.5, verb: 0.16 });
  }

  public overdriveWarn(): void {
    if (!this.allow('overdriveWarn', 0.24)) return;
    this.tone('triangle', 780, 620, 0.055, 0.022, 0, { bus: 'ui', verb: 0.06 });
    this.tone('sine', 1560, 1240, 0.04, 0.008, 0.01, { bus: 'ui', verb: 0.05 });
  }

  // ---------------------------------------------------------------------------
  // World & pickup voices
  // ---------------------------------------------------------------------------

  public pickupXp(): void {
    if (!this.allow('pickupXp', 0.06)) return;
    const now = this.ctx?.currentTime ?? 0;
    this.pickupComboCount = now <= this.pickupComboUntil ? Math.min(10, this.pickupComboCount + 1) : 0;
    this.pickupComboUntil = now + 0.9;
    const mul = 1 + this.pickupComboCount * 0.045;
    this.tone('sine', 640 * mul, 920 * mul, 0.06, 0.028, 0, { verb: 0.14 });
    this.tone('sine', 960 * mul, 1380 * mul, 0.045, 0.011, 0.012, { verb: 0.12 });
  }

  public pickupGold(): void {
    if (!this.allow('pickupGold', 0.07)) return;
    const now = this.ctx?.currentTime ?? 0;
    this.pickupComboCount = now <= this.pickupComboUntil ? Math.min(10, this.pickupComboCount + 1) : 0;
    this.pickupComboUntil = now + 0.9;
    const mul = 1 + this.pickupComboCount * 0.04;
    this.bell(880 * mul, 0.1, 0.026, 0, 0.18);
  }

  public pickupHeart(): void {
    this.bell(523, 0.2, 0.045, 0, 0.25);
    this.bell(784, 0.22, 0.03, 0.06, 0.25);
  }

  public playerHurt(): void {
    this.thump(170, 0.18, 0.09, 0, 0.14);
    this.tone('sawtooth', 190, 65, 0.2, 0.055, 0, { verb: 0.14, drive: true, lp: 1100 });
    this.noise({ from: 900, to: 250, dur: 0.12, peak: 0.05, verb: 0.1 });
  }

  public urnBreak(): void {
    if (!this.allow('urnBreak', 0.05)) return;
    const p = this.jitter(320, 0.09);
    this.tone('triangle', p, p * 0.34, 0.07, 0.04, 0, { verb: 0.14, lp: 1800 });
    this.crackle(5, 0.08, 0.035, 0, 0.16);
  }

  public barrelExplode(): void {
    if (!this.allow('barrelExplode', 0.08)) return;
    this.thump(130, 0.3, 0.12, 0, 0.24);
    this.noise({ from: 3000, to: 120, dur: 0.28, peak: 0.09, q: 0.7, verb: 0.22 });
    this.crackle(9, 0.18, 0.032, 0.03, 0.18);
  }

  public trapTrigger(): void {
    this.noise({ from: 1800, to: 500, dur: 0.08, peak: 0.045, q: 2, verb: 0.12 });
    this.tone('square', 380, 140, 0.07, 0.03, 0, { verb: 0.1, lp: 1600 });
  }

  public doorOpen(): void {
    this.noise({ from: 240, to: 420, dur: 0.28, peak: 0.05, q: 0.9, type: 'lowpass', verb: 0.28 });
    this.thump(90, 0.16, 0.05, 0.18, 0.24);
    this.tone('triangle', 220, 330, 0.12, 0.03, 0.04, { verb: 0.18, lp: 1400 });
  }

  public torchKindle(): void {
    if (!this.allow('torchKindle', 0.05)) return;
    this.noise({ from: 900, to: 2400, dur: 0.1, peak: 0.032, q: 1.4, verb: 0.1 });
    this.crackle(3, 0.07, 0.022, 0, 0.1);
  }

  public torchSnuff(): void {
    if (!this.allow('torchSnuff', 0.05)) return;
    this.noise({ from: 1400, to: 300, dur: 0.13, peak: 0.032, q: 1.2, verb: 0.08 });
    this.crackle(2, 0.06, 0.018, 0.02, 0.08);
  }

  public shadeBlink(): void {
    this.tone('sine', 680, 240, 0.12, 0.035, 0, { verb: 0.2 });
    this.noise({ from: 2400, to: 700, dur: 0.1, peak: 0.025, q: 3, verb: 0.18 });
  }

  // ---------------------------------------------------------------------------
  // Moment voices: levels, greed, bosses, endings, UI
  // ---------------------------------------------------------------------------

  public levelUp(): void {
    this.bell(440, 0.45, 0.07, 0, 0.35);
    this.bell(554, 0.45, 0.06, 0.07, 0.35);
    this.bell(659, 0.55, 0.065, 0.14, 0.38);
    this.tone('triangle', 880, 1320, 0.18, 0.035, 0.2, { verb: 0.25, lp: 3000 });
    this.noise({ from: 800, to: 2600, dur: 0.2, peak: 0.028, delay: 0.02, verb: 0.2 });
  }

  /** A skill just became castable (Heat threshold crossed, cooldown done) — manual modes only. */
  public heatReady(): void {
    this.bell(990, 0.16, 0.032, 0, 0.22, 'sfx');
  }

  /** A chest swings open: a wooden clunk, then a run of bright coins. */
  public chestOpen(): void {
    this.thump(120, 0.12, 0.08, 0, 0.2);
    this.noise({ from: 900, to: 300, dur: 0.12, peak: 0.05, q: 1.4, verb: 0.2 });
    [659, 831, 988, 1319].forEach((f, i) => this.bell(f, 0.4, 0.04, 0.1 + i * 0.06, 0.35));
  }

  /** Not enough gold: two dull knocks. */
  public chestDenied(): void {
    this.thump(150, 0.08, 0.05, 0, 0.1);
    this.thump(120, 0.1, 0.05, 0.11, 0.1);
  }

  /** An altar wakes the horde: a war horn over a deep drum. */
  public altarCall(): void {
    this.tone('sawtooth', 98, 110, 0.8, 0.07, 0, { verb: 0.45, drive: true, lp: 700, attack: 0.09 });
    this.tone('sawtooth', 147, 165, 0.75, 0.045, 0.03, { verb: 0.45, lp: 900, attack: 0.1 });
    this.thump(55, 0.5, 0.1, 0, 0.35);
    this.thump(55, 0.5, 0.08, 0.3, 0.35);
  }

  /** An altar catches: a rush of fire under a rising chord. */
  public altarLit(): void {
    this.noise({ from: 300, to: 2400, dur: 0.5, peak: 0.07, q: 0.9, verb: 0.35 });
    this.thump(70, 0.45, 0.1, 0.1, 0.3);
    [440, 554, 659, 880, 1109].forEach((f, i) => this.bell(f, 0.8, 0.045, 0.12 + i * 0.07, 0.4));
    this.crackle(6, 0.6, 0.02, 0.2, 0.2);
  }

  /** A curse is taken: a sour toll and something breathing in. */
  public curseTaken(): void {
    this.bell(147, 1.1, 0.07, 0.25, 0.5);
    this.bell(156, 1.1, 0.05, 0.27, 0.5);
    this.noise({ from: 200, to: 1600, dur: 0.35, peak: 0.05, q: 2, verb: 0.4 });
    this.tone('sawtooth', 110, 52, 0.7, 0.06, 0.25, { verb: 0.4, drive: true, lp: 500 });
  }

  /** The curse lifts: the sour toll resolves into a clear one. */
  public curseLifted(): void {
    this.bell(156, 0.4, 0.04, 0, 0.4);
    [392, 494, 587, 784].forEach((f, i) => this.bell(f, 0.7, 0.045, 0.14 + i * 0.08, 0.4));
    this.noise({ from: 1800, to: 500, dur: 0.4, peak: 0.03, verb: 0.35 });
  }

  /** Bat swarm warning: a thin descending screech. */
  public batScreech(): void {
    this.tone('sawtooth', 2100, 900, 0.28, 0.028, 0, { verb: 0.25, lp: 4200 });
    this.tone('sawtooth', 2400, 1100, 0.22, 0.02, 0.05, { verb: 0.25, lp: 4200 });
    this.noise({ from: 3200, to: 1400, dur: 0.2, peak: 0.02, q: 4, verb: 0.25 });
  }

  /** A bat folds out of the air. */
  public batDie(): void {
    this.tone('square', 900, 300, 0.09, 0.024, 0, { verb: 0.15, lp: 2400 });
    this.noise({ from: 2600, to: 900, dur: 0.09, peak: 0.022, q: 3, verb: 0.15 });
  }

  /** A bloater shoulders its way in: wet low wobble. */
  public bloaterSpawn(): void {
    this.tone('sine', 140, 70, 0.35, 0.06, 0, { verb: 0.2, lp: 600 });
    this.noise({ from: 500, to: 160, dur: 0.3, peak: 0.03, q: 1.4, verb: 0.2 });
  }

  /** The bloater bursts: sickly wet pop over a low thump. */
  public bloaterBurst(): void {
    this.noise({ from: 1800, to: 200, dur: 0.32, peak: 0.09, q: 1, verb: 0.35 });
    this.tone('sine', 180, 55, 0.3, 0.08, 0, { verb: 0.3, lp: 700 });
    this.crackle(3, 0.05, 0.02, 0.02, 0.25);
  }

  /** Bone archers rising: dry rattling draw. */
  public archerSpawn(): void {
    this.noise({ from: 3000, to: 1200, dur: 0.16, peak: 0.028, q: 5, verb: 0.18 });
    this.crackle(3, 0.05, 0.02, 0.03, 0.18);
  }

  /** An archer folds: brief bone clatter. */
  public archerDie(): void {
    this.noise({ from: 2400, to: 500, dur: 0.14, peak: 0.035, q: 3, verb: 0.18 });
    this.crackle(3, 0.06, 0.022, 0.01, 0.16);
  }

  /** An ember leech surfaces: wet hiss. */
  public leechSpawn(): void {
    this.noise({ from: 900, to: 2400, dur: 0.24, peak: 0.026, q: 2.5, verb: 0.2 });
    this.tone('sine', 320, 180, 0.2, 0.02, 0.02, { verb: 0.2, lp: 1200 });
  }

  /** A leech pops, giving its stolen heat back. */
  public leechDie(): void {
    this.noise({ from: 1600, to: 300, dur: 0.2, peak: 0.045, q: 1.6, verb: 0.28 });
    this.tone('triangle', 520, 880, 0.14, 0.03, 0.02, { verb: 0.3 });
  }

  public greedSting(): void {
    // A low bell toll, then the coin-shimmer of temptation.
    this.bell(196, 0.9, 0.07, 0, 0.45);
    this.bell(294, 0.7, 0.032, 0.08, 0.4);
    for (let i = 0; i < 5; i++) {
      const coin = 1760 + Math.random() * 880;
      this.tone('sine', coin, coin * 1.01, 0.09, 0.018, 0.16 + i * 0.07 + Math.random() * 0.03, { verb: 0.3 });
    }
  }

  public bossRoar(): void {
    // Two detuned driven saws through a lowpass, breathing noise on top: a growl, synthesized.
    this.tone('sawtooth', 72, 44, 0.55, 0.11, 0, { verb: 0.4, drive: true, lp: 520, attack: 0.06 });
    this.tone('sawtooth', 76, 47, 0.52, 0.09, 0.02, { verb: 0.4, drive: true, lp: 460, attack: 0.07 });
    this.noise({ from: 300, to: 140, dur: 0.5, peak: 0.05, q: 1.1, verb: 0.35 });
    this.thump(58, 0.5, 0.09, 0.03, 0.35);
  }

  public victoryFanfare(): void {
    const notes: Array<[number, number]> = [
      [440, 0],
      [554, 0.1],
      [659, 0.2],
      [880, 0.3],
    ];
    for (const [freq, delay] of notes) {
      this.bell(freq, 0.55, 0.04, delay, 0.35);
      this.tone('triangle', freq, freq, 0.4, 0.028, delay, { verb: 0.3, lp: 2600 });
    }
    this.thump(110, 0.4, 0.05, 0.28, 0.3);
  }

  public gameOver(): void {
    this.bell(294, 0.8, 0.055, 0, 0.4);
    this.bell(220, 0.9, 0.05, 0.18, 0.4);
    this.bell(147, 1.1, 0.055, 0.38, 0.45);
    this.noise({ from: 1200, to: 160, dur: 0.7, peak: 0.025, delay: 0.1, verb: 0.3 });
  }

  public buyItem(): void {
    this.bell(660, 0.14, 0.04, 0, 0.22);
    this.bell(990, 0.16, 0.032, 0.06, 0.22);
  }

  /** A Last Stand goal completed: two soft struck notes, not the level-up flourish. */
  public goalDone(): void {
    this.bell(587, 0.3, 0.045, 0, 0.3);
    this.bell(880, 0.4, 0.04, 0.09, 0.3);
  }

  public uiHover(): void {
    this.tone('sine', 520, 660, 0.035, 0.016, 0, { bus: 'ui', verb: 0.08 });
    this.noise({ from: 6000, dur: 0.02, peak: 0.006, type: 'highpass', bus: 'ui' });
  }

  public uiConfirm(): void {
    this.tone('triangle', 440, 660, 0.055, 0.032, 0, { bus: 'ui', verb: 0.12, lp: 2200 });
    this.bell(880, 0.14, 0.018, 0.035, 0.16, 'ui');
  }

  public uiBack(): void {
    this.tone('triangle', 420, 260, 0.06, 0.026, 0, { bus: 'ui', verb: 0.1, lp: 1800 });
    this.noise({ from: 900, to: 400, dur: 0.04, peak: 0.012, bus: 'ui', verb: 0.06 });
  }
}
