export type SoundEffect = 'move' | 'capture' | 'check' | 'success' | 'fail';

interface SoundConfig {
  enabled: boolean;
  volume: number;
}

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

const config: SoundConfig = {
  enabled: true,
  volume: 0.4,
};

export function configureSounds(next: Partial<SoundConfig>): void {
  if (typeof next.enabled === 'boolean') {
    config.enabled = next.enabled;
  }
  if (typeof next.volume === 'number' && Number.isFinite(next.volume)) {
    config.volume = Math.max(0, Math.min(1, next.volume));
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.06);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.28));
  }
  noiseBuffer = buffer;
  return buffer;
}

function scheduleWoodClick(
  ctx: AudioContext,
  master: GainNode,
  startTime: number,
  options: {
    bodyFreqStart: number;
    bodyFreqEnd: number;
    bodyDuration: number;
    bodyGain: number;
    noiseFreq: number;
    noiseQ: number;
    noiseGain: number;
  },
): void {
  const osc = ctx.createOscillator();
  const oscGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(options.bodyFreqStart, startTime);
  osc.frequency.exponentialRampToValueAtTime(
    options.bodyFreqEnd,
    startTime + options.bodyDuration,
  );
  oscGain.gain.setValueAtTime(0.0001, startTime);
  oscGain.gain.linearRampToValueAtTime(options.bodyGain, startTime + 0.003);
  oscGain.gain.exponentialRampToValueAtTime(0.0001, startTime + options.bodyDuration);
  osc.connect(oscGain);
  oscGain.connect(master);
  osc.start(startTime);
  osc.stop(startTime + options.bodyDuration + 0.01);

  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(options.noiseFreq, startTime);
  filter.Q.setValueAtTime(options.noiseQ, startTime);
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(options.noiseGain, startTime);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.032);
  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(master);
  noise.start(startTime);
  noise.stop(startTime + 0.04);
}

function scheduleTone(
  ctx: AudioContext,
  master: GainNode,
  startTime: number,
  freq: number,
  duration: number,
  gainLevel: number,
  type: OscillatorType = 'sine',
): void {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(gainLevel, startTime + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  osc.connect(env);
  env.connect(master);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.015);
}

export function playSound(effect: SoundEffect, force = false): void {
  if (!force && !config.enabled) return;
  const vol = config.volume;
  if (vol <= 0.001) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(vol, now);
  master.connect(ctx.destination);

  switch (effect) {
    case 'move': {
      scheduleWoodClick(ctx, master, now, {
        bodyFreqStart: 195,
        bodyFreqEnd: 92,
        bodyDuration: 0.045,
        bodyGain: 0.65,
        noiseFreq: 1350,
        noiseQ: 1.8,
        noiseGain: 0.45,
      });
      break;
    }
    case 'capture': {
      scheduleWoodClick(ctx, master, now, {
        bodyFreqStart: 155,
        bodyFreqEnd: 68,
        bodyDuration: 0.06,
        bodyGain: 0.85,
        noiseFreq: 980,
        noiseQ: 1.4,
        noiseGain: 0.72,
      });
      scheduleWoodClick(ctx, master, now + 0.022, {
        bodyFreqStart: 240,
        bodyFreqEnd: 115,
        bodyDuration: 0.035,
        bodyGain: 0.35,
        noiseFreq: 1900,
        noiseQ: 2.0,
        noiseGain: 0.38,
      });
      break;
    }
    case 'check': {
      scheduleWoodClick(ctx, master, now, {
        bodyFreqStart: 220,
        bodyFreqEnd: 105,
        bodyDuration: 0.045,
        bodyGain: 0.6,
        noiseFreq: 1500,
        noiseQ: 2.0,
        noiseGain: 0.48,
      });
      scheduleTone(ctx, master, now + 0.015, 620, 0.09, 0.24, 'triangle');
      scheduleTone(ctx, master, now + 0.065, 830, 0.085, 0.2, 'triangle');
      break;
    }
    case 'success': {
      scheduleTone(ctx, master, now, 523.25, 0.14, 0.32, 'triangle');
      scheduleTone(ctx, master, now + 0.075, 659.25, 0.19, 0.36, 'triangle');
      break;
    }
    case 'fail': {
      scheduleTone(ctx, master, now, 240, 0.11, 0.32, 'triangle');
      scheduleTone(ctx, master, now + 0.085, 180, 0.16, 0.34, 'triangle');
      break;
    }
  }
}
