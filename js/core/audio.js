/**
 * Web Audio helper: subtle UI feedback chimes, sound diagnostics, and
 * microphone analyser for LUNA voice waveform / optional room-audio reactive ring.
 */

let audioCtx = null;

function ensureCtx() {
  if (!audioCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

export function playTone(freq = 660, duration = 0.14, gainLevel = 0.08, type = 'sine') {
  try {
    const ctx = ensureCtx();
    if (!ctx) return false;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gainLevel, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
    return true;
  } catch {
    return false;
  }
}

export function playStartupChime() {
  playTone(320, 0.25, 0.06, 'sine');
  setTimeout(() => playTone(480, 0.25, 0.05, 'sine'), 110);
  setTimeout(() => playTone(640, 0.35, 0.05, 'triangle'), 220);
}

export function playTestBeep() {
  return playTone(660, 0.38, 0.2, 'sine');
}

/**
 * Optional microphone RMS analyser (never touches YouTube/copyrighted streams).
 */
export class MicLevelMeter {
  constructor() {
    this.stream = null;
    this.analyser = null;
    this.data = null;
    this.active = false;
  }

  async start() {
    if (this.active) return true;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const ctx = ensureCtx();
      if (!ctx) throw new Error('AudioContext unavailable');
      const src = ctx.createMediaStreamSource(this.stream);
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 64;
      src.connect(this.analyser);
      this.data = new Uint8Array(this.analyser.frequencyBinCount);
      this.active = true;
      return true;
    } catch {
      this.stop();
      return false;
    }
  }

  getLevel() {
    if (!this.active || !this.analyser || !this.data) return 0;
    this.analyser.getByteFrequencyData(this.data);
    let sum = 0;
    for (let i = 0; i < this.data.length; i++) sum += this.data[i];
    return sum / (this.data.length * 255);
  }

  getBins() {
    if (!this.active || !this.analyser || !this.data) return null;
    this.analyser.getByteFrequencyData(this.data);
    return this.data;
  }

  stop() {
    this.active = false;
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
    this.analyser = null;
    this.data = null;
  }
}
