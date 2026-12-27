export type VoiceEffectId =
  | 'normal'
  | 'chipmunk'
  | 'helium'
  | 'deep'
  | 'monster'
  | 'robot'
  | 'megaphone'
  | 'echo'
  | 'reverb'
  | 'studio'
  | 'phone'
  | 'vibrato'
  | 'alien';

export interface VoiceEffectPreset {
  id: VoiceEffectId;
  name: string;
  shortDesc: string;
  icon: string;
  accent: string;
  pitchRatio: number;
  ringFreq?: number;
  ringMix?: number;
  tremoloFreq?: number;
  tremoloDepth?: number;
  echoTime?: number;
  echoFeedback?: number;
  echoMix?: number;
  reverbSeconds?: number;
  reverbMix?: number;
  filterType?: BiquadFilterType;
  filterFreq?: number;
  filterQ?: number;
  filterGain?: number;
  drive?: number;
  lowShelfGain?: number;
  highShelfGain?: number;
  useCompressor?: boolean;
}

export const VOICE_EFFECTS: VoiceEffectPreset[] = [
  {
    id: 'normal',
    name: 'Orijinal',
    shortDesc: 'Təbii səs',
    icon: '🎙️',
    accent: 'from-zinc-600 to-zinc-800',
    pitchRatio: 1,
  },
  {
    id: 'chipmunk',
    name: 'Burunduk',
    shortDesc: 'İncə və sürətli',
    icon: '🐿️',
    accent: 'from-amber-400 to-orange-500',
    pitchRatio: 1.52,
    highShelfGain: 4,
  },
  {
    id: 'helium',
    name: 'Helium',
    shortDesc: 'Çox yüksək ton',
    icon: '🎈',
    accent: 'from-pink-400 to-rose-500',
    pitchRatio: 1.85,
    highShelfGain: 6,
    lowShelfGain: -4,
  },
  {
    id: 'deep',
    name: 'Dərin',
    shortDesc: 'Qalın bas səs',
    icon: '🦍',
    accent: 'from-indigo-500 to-blue-700',
    pitchRatio: 0.76,
    lowShelfGain: 7,
    highShelfGain: -2,
  },
  {
    id: 'monster',
    name: 'Canavar',
    shortDesc: 'Nəhəng və ağır',
    icon: '👹',
    accent: 'from-red-600 to-purple-800',
    pitchRatio: 0.62,
    lowShelfGain: 9,
    drive: 18,
    reverbSeconds: 1.2,
    reverbMix: 0.18,
  },
  {
    id: 'robot',
    name: 'Robot',
    shortDesc: 'Metalik səs',
    icon: '🤖',
    accent: 'from-cyan-400 to-blue-600',
    pitchRatio: 1.0,
    ringFreq: 52,
    ringMix: 0.72,
    filterType: 'bandpass',
    filterFreq: 1400,
    filterQ: 0.9,
    drive: 10,
  },
  {
    id: 'megaphone',
    name: 'Megafon',
    shortDesc: 'Güclü səsucaldan',
    icon: '📢',
    accent: 'from-orange-500 to-red-600',
    pitchRatio: 1.0,
    filterType: 'bandpass',
    filterFreq: 1650,
    filterQ: 1.2,
    drive: 34,
    useCompressor: true,
  },
  {
    id: 'echo',
    name: 'Exo',
    shortDesc: 'Əks-səda effekti',
    icon: '🏔️',
    accent: 'from-teal-400 to-emerald-600',
    pitchRatio: 1.0,
    echoTime: 0.28,
    echoFeedback: 0.45,
    echoMix: 0.48,
  },
  {
    id: 'reverb',
    name: 'Konsert',
    shortDesc: 'Böyük zal səsi',
    icon: '🏟️',
    accent: 'from-violet-500 to-fuchsia-600',
    pitchRatio: 1.0,
    reverbSeconds: 2.6,
    reverbMix: 0.46,
    highShelfGain: 2,
  },
  {
    id: 'studio',
    name: 'Studiya',
    shortDesc: 'İsti mikrofon',
    icon: '🎧',
    accent: 'from-emerald-500 to-cyan-600',
    pitchRatio: 1.0,
    lowShelfGain: 3.5,
    highShelfGain: 3,
    reverbSeconds: 0.65,
    reverbMix: 0.14,
    useCompressor: true,
  },
  {
    id: 'phone',
    name: 'Telefon',
    shortDesc: 'Köhnə xətt səsi',
    icon: '☎️',
    accent: 'from-yellow-500 to-amber-700',
    pitchRatio: 1.0,
    filterType: 'bandpass',
    filterFreq: 1200,
    filterQ: 1.85,
    drive: 16,
  },
  {
    id: 'vibrato',
    name: 'Vibro',
    shortDesc: 'Dalğalı titrəyiş',
    icon: '🌊',
    accent: 'from-sky-400 to-indigo-600',
    pitchRatio: 1.06,
    tremoloFreq: 9.5,
    tremoloDepth: 0.55,
    echoTime: 0.14,
    echoFeedback: 0.25,
    echoMix: 0.22,
  },
  {
    id: 'alien',
    name: 'Yadplanetli',
    shortDesc: 'Kosmik effekt',
    icon: '👽',
    accent: 'from-lime-400 to-emerald-600',
    pitchRatio: 1.34,
    ringFreq: 118,
    ringMix: 0.52,
    echoTime: 0.19,
    echoFeedback: 0.35,
    echoMix: 0.3,
  },
];

export function getVoiceEffectById(id: string | undefined | null): VoiceEffectPreset {
  return VOICE_EFFECTS.find((v) => v.id === id) || VOICE_EFFECTS[0];
}

// Inline AudioWorklet processor performing real-time dual-tap Hann-windowed pitch shifting
const PITCH_SHIFT_WORKLET_CODE = `
class VipAuraPitchShifter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'pitchRatio', defaultValue: 1.0, minValue: 0.5, maxValue: 2.2, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.bufSize = 4096;
    this.buffer = new Float32Array(this.bufSize);
    this.writeIdx = 0;
    this.phase = 0;
    this.windowSize = 1536;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0] && inputs[0][0];
    const output = outputs[0] && outputs[0][0];
    if (!output) return true;
    const ratio = parameters.pitchRatio[0] || 1.0;

    if (!input) {
      output.fill(0);
      return true;
    }

    if (Math.abs(ratio - 1.0) < 0.01) {
      output.set(input);
      for (let i = 0; i < input.length; i++) {
        this.buffer[this.writeIdx] = input[i];
        this.writeIdx = (this.writeIdx + 1) % this.bufSize;
      }
      return true;
    }

    const rateDelta = (1.0 - ratio) / this.windowSize;
    for (let i = 0; i < input.length; i++) {
      this.buffer[this.writeIdx] = input[i];
      this.writeIdx = (this.writeIdx + 1) % this.bufSize;

      let p1 = this.phase;
      let p2 = p1 + 0.5;
      if (p2 >= 1) p2 -= 1;

      const d1 = p1 * this.windowSize + 16;
      const d2 = p2 * this.windowSize + 16;

      const r1 = (this.writeIdx - d1 + this.bufSize * 2) % this.bufSize;
      const r2 = (this.writeIdx - d2 + this.bufSize * 2) % this.bufSize;

      const i1 = Math.floor(r1);
      const f1 = r1 - i1;
      const s1 = this.buffer[i1 % this.bufSize] * (1 - f1) + this.buffer[(i1 + 1) % this.bufSize] * f1;

      const i2 = Math.floor(r2);
      const f2 = r2 - i2;
      const s2 = this.buffer[i2 % this.bufSize] * (1 - f2) + this.buffer[(i2 + 1) % this.bufSize] * f2;

      const w1 = 0.5 - 0.5 * Math.cos(2 * Math.PI * p1);
      const w2 = 0.5 - 0.5 * Math.cos(2 * Math.PI * p2);

      output[i] = s1 * w1 + s2 * w2;

      this.phase += rateDelta;
      if (this.phase >= 1) this.phase -= 1;
      if (this.phase < 0) this.phase += 1;
    }
    return true;
  }
}
registerProcessor('vipaura-pitch-shifter', VipAuraPitchShifter);
`;

function createDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const k = Math.max(0, amount);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function createReverbImpulse(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1024, Math.floor(sampleRate * durationSec));
  const impulse = ctx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const decay = Math.pow(1 - i / length, 2.35);
      data[i] = (Math.random() * 2 - 1) * decay;
    }
  }
  return impulse;
}

export class LiveVoiceProcessor {
  private ctx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private destination: MediaStreamAudioDestinationNode | null = null;
  private outputTrack: MediaStreamTrack | null = null;
  private inputTrack: MediaStreamTrack;
  private monitorGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private activeNodes: AudioNode[] = [];
  private activeOscs: OscillatorNode[] = [];
  private workletReady = false;
  private workletBlobUrl: string | null = null;
  private effectId: VoiceEffectId = 'normal';
  private intensity = 85;
  private monitorEnabled = false;
  private muted = false;
  private destroyed = false;

  constructor(rawAudioTrack: MediaStreamTrack) {
    this.inputTrack = rawAudioTrack;
  }

  async init(): Promise<MediaStreamTrack | null> {
    if (this.destroyed) return null;
    if (this.outputTrack && this.outputTrack.readyState === 'live') {
      return this.outputTrack;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    this.ctx = ctx;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    const inputStream = new MediaStream([this.inputTrack]);
    this.source = ctx.createMediaStreamSource(inputStream);
    this.destination = ctx.createMediaStreamDestination();
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 1;

    this.monitorGain = ctx.createGain();
    this.monitorGain.gain.value = this.monitorEnabled && !this.muted ? 0.65 : 0;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 64;

    this.masterGain.connect(this.destination);
    this.masterGain.connect(this.monitorGain);
    this.monitorGain.connect(ctx.destination);
    this.masterGain.connect(this.analyser);

    // Load inline AudioWorklet for clean low-latency pitch shifting
    if (ctx.audioWorklet && typeof ctx.audioWorklet.addModule === 'function') {
      try {
        const blob = new Blob([PITCH_SHIFT_WORKLET_CODE], {
          type: 'application/javascript',
        });
        this.workletBlobUrl = URL.createObjectURL(blob);
        await ctx.audioWorklet.addModule(this.workletBlobUrl);
        this.workletReady = true;
      } catch {
        this.workletReady = false;
      }
    }

    this.rebuildGraph();
    this.outputTrack = this.destination.stream.getAudioTracks()[0] || null;
    return this.outputTrack;
  }

  getOutputTrack(): MediaStreamTrack | null {
    return this.outputTrack;
  }

  getLevel(): number {
    if (!this.analyser || this.muted) return 0;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i];
    return Math.min(1, sum / (data.length * 145));
  }

  async setEffect(effectId: VoiceEffectId, intensity = this.intensity): Promise<void> {
    this.effectId = effectId;
    this.intensity = Math.max(15, Math.min(100, intensity));
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => {});
    }
    this.rebuildGraph();
  }

  setIntensity(intensity: number): void {
    this.intensity = Math.max(15, Math.min(100, intensity));
    this.rebuildGraph();
  }

  setMonitor(enabled: boolean): void {
    this.monitorEnabled = enabled;
    if (this.monitorGain && this.ctx) {
      this.monitorGain.gain.setTargetAtTime(
        enabled && !this.muted ? 0.65 : 0,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.02);
    }
    if (this.monitorGain && this.ctx) {
      this.monitorGain.gain.setTargetAtTime(
        this.monitorEnabled && !muted ? 0.65 : 0,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  private clearActiveChain(): void {
    this.activeOscs.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // ignore
      }
    });
    this.activeOscs = [];

    this.activeNodes.forEach((node) => {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    });
    this.activeNodes = [];
  }

  private createFallbackPitchNode(ctx: AudioContext, ratio: number): ScriptProcessorNode {
    const bufSize = 4096;
    const windowSize = 1536;
    const buffer = new Float32Array(bufSize);
    let writeIdx = 0;
    let phase = 0;
    const node = ctx.createScriptProcessor(1024, 1, 1);
    node.onaudioprocess = (ev) => {
      const input = ev.inputBuffer.getChannelData(0);
      const output = ev.outputBuffer.getChannelData(0);
      if (Math.abs(ratio - 1.0) < 0.01) {
        output.set(input);
        return;
      }
      const rateDelta = (1.0 - ratio) / windowSize;
      for (let i = 0; i < input.length; i++) {
        buffer[writeIdx] = input[i];
        writeIdx = (writeIdx + 1) % bufSize;

        const p1 = phase;
        let p2 = p1 + 0.5;
        if (p2 >= 1) p2 -= 1;

        const r1 = (writeIdx - (p1 * windowSize + 16) + bufSize * 2) % bufSize;
        const r2 = (writeIdx - (p2 * windowSize + 16) + bufSize * 2) % bufSize;
        const i1 = Math.floor(r1);
        const f1 = r1 - i1;
        const s1 =
          buffer[i1 % bufSize] * (1 - f1) + buffer[(i1 + 1) % bufSize] * f1;
        const i2 = Math.floor(r2);
        const f2 = r2 - i2;
        const s2 =
          buffer[i2 % bufSize] * (1 - f2) + buffer[(i2 + 1) % bufSize] * f2;
        const w1 = 0.5 - 0.5 * Math.cos(2 * Math.PI * p1);
        const w2 = 0.5 - 0.5 * Math.cos(2 * Math.PI * p2);
        output[i] = s1 * w1 + s2 * w2;

        phase += rateDelta;
        if (phase >= 1) phase -= 1;
        if (phase < 0) phase += 1;
      }
    };
    return node;
  }

  private rebuildGraph(): void {
    const ctx = this.ctx;
    const source = this.source;
    const masterGain = this.masterGain;
    if (!ctx || !source || !masterGain || this.destroyed) return;

    this.clearActiveChain();
    try {
      source.disconnect();
    } catch {
      // ignore
    }

    const preset = getVoiceEffectById(this.effectId);
    const amt = this.intensity / 100;

    if (preset.id === 'normal') {
      source.connect(masterGain);
      return;
    }

    let tail: AudioNode = source;

    // 1. Real-time pitch shifter scaled by intensity
    const scaledPitchRatio = 1 + (preset.pitchRatio - 1) * amt;
    if (Math.abs(scaledPitchRatio - 1) > 0.02) {
      let pitchNode: AudioNode | null = null;
      if (this.workletReady && typeof AudioWorkletNode !== 'undefined') {
        try {
          const workletNode = new AudioWorkletNode(ctx, 'vipaura-pitch-shifter', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [1],
          });
          const param = workletNode.parameters.get('pitchRatio');
          if (param) param.setValueAtTime(scaledPitchRatio, ctx.currentTime);
          pitchNode = workletNode;
        } catch {
          pitchNode = null;
        }
      }
      if (!pitchNode && typeof ctx.createScriptProcessor === 'function') {
        pitchNode = this.createFallbackPitchNode(ctx, scaledPitchRatio);
      }
      if (pitchNode) {
        tail.connect(pitchNode);
        this.activeNodes.push(pitchNode);
        tail = pitchNode;
      }
    }

    // 2. Tone filter / EQ shaping
    if (preset.filterType && preset.filterFreq) {
      const filt = ctx.createBiquadFilter();
      filt.type = preset.filterType;
      filt.frequency.value = preset.filterFreq;
      filt.Q.value = preset.filterQ ?? 1.0;
      if (preset.filterGain !== undefined) filt.gain.value = preset.filterGain;
      tail.connect(filt);
      this.activeNodes.push(filt);
      tail = filt;
    }

    if (preset.lowShelfGain) {
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 260;
      low.gain.value = preset.lowShelfGain * amt;
      tail.connect(low);
      this.activeNodes.push(low);
      tail = low;
    }

    if (preset.highShelfGain) {
      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 2800;
      high.gain.value = preset.highShelfGain * amt;
      tail.connect(high);
      this.activeNodes.push(high);
      tail = high;
    }

    // 3. Soft distortion (megaphone / monster / robot / phone)
    if (preset.drive && preset.drive > 0) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = createDistortionCurve(preset.drive * amt);
      shaper.oversample = '2x';
      tail.connect(shaper);
      this.activeNodes.push(shaper);
      tail = shaper;
    }

    // 4. Ring modulator (robot / alien)
    if (preset.ringFreq && preset.ringMix) {
      const dryGain = ctx.createGain();
      const wetGain = ctx.createGain();
      const ringCarrier = ctx.createGain();
      const osc = ctx.createOscillator();
      const mix = preset.ringMix * amt;
      dryGain.gain.value = Math.max(0.15, 1 - mix);
      wetGain.gain.value = mix;
      ringCarrier.gain.value = 0;
      osc.type = 'sine';
      osc.frequency.value = preset.ringFreq;
      osc.connect(ringCarrier.gain);
      osc.start();

      const merge = ctx.createGain();
      tail.connect(dryGain);
      dryGain.connect(merge);
      tail.connect(ringCarrier);
      ringCarrier.connect(wetGain);
      wetGain.connect(merge);

      this.activeOscs.push(osc);
      this.activeNodes.push(dryGain, wetGain, ringCarrier, merge);
      tail = merge;
    }

    // 5. Tremolo / Vibrato
    if (preset.tremoloFreq && preset.tremoloDepth) {
      const trem = ctx.createGain();
      trem.gain.value = 1 - (preset.tremoloDepth * amt) / 2;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = preset.tremoloFreq;
      lfoGain.gain.value = (preset.tremoloDepth * amt) / 2;
      lfo.connect(lfoGain);
      lfoGain.connect(trem.gain);
      lfo.start();

      tail.connect(trem);
      this.activeOscs.push(lfo);
      this.activeNodes.push(trem, lfoGain);
      tail = trem;
    }

    // 6. Parallel Echo
    if (preset.echoTime && preset.echoFeedback && preset.echoMix) {
      const delay = ctx.createDelay(1.5);
      delay.delayTime.value = preset.echoTime;
      const feedback = ctx.createGain();
      feedback.gain.value = Math.min(0.75, preset.echoFeedback * amt);
      const wet = ctx.createGain();
      wet.gain.value = preset.echoMix * amt;
      const merge = ctx.createGain();

      tail.connect(merge);
      tail.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(merge);

      this.activeNodes.push(delay, feedback, wet, merge);
      tail = merge;
    }

    // 7. Parallel Reverb
    if (preset.reverbSeconds && preset.reverbMix) {
      const conv = ctx.createConvolver();
      conv.buffer = createReverbImpulse(ctx, preset.reverbSeconds);
      const wet = ctx.createGain();
      wet.gain.value = preset.reverbMix * amt;
      const merge = ctx.createGain();

      tail.connect(merge);
      tail.connect(conv);
      conv.connect(wet);
      wet.connect(merge);

      this.activeNodes.push(conv, wet, merge);
      tail = merge;
    }

    // 8. Broadcast Compressor
    if (preset.useCompressor) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -22;
      comp.knee.value = 18;
      comp.ratio.value = 4.5;
      comp.attack.value = 0.005;
      comp.release.value = 0.14;
      tail.connect(comp);
      this.activeNodes.push(comp);
      tail = comp;
    }

    // Gentle makeup gain so processed voice remains crisp & audible
    const outBoost = ctx.createGain();
    outBoost.gain.value = 1.15;
    tail.connect(outBoost);
    outBoost.connect(masterGain);
    this.activeNodes.push(outBoost);
  }

  destroy(): void {
    this.destroyed = true;
    this.clearActiveChain();
    try {
      this.source?.disconnect();
      this.masterGain?.disconnect();
      this.monitorGain?.disconnect();
      this.analyser?.disconnect();
    } catch {
      // ignore
    }
    if (this.workletBlobUrl) {
      URL.revokeObjectURL(this.workletBlobUrl);
      this.workletBlobUrl = null;
    }
    if (this.outputTrack) {
      try {
        this.outputTrack.stop();
      } catch {
        // ignore
      }
      this.outputTrack = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
