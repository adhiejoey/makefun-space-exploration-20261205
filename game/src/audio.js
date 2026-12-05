// audio.js — procedural WebAudio sound effects, no audio files.
// Every sound is built from oscillators and filtered noise at play time.
// The context is created lazily and only unlocked from a real user gesture.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineNodes = null;
  let muted = false;
  let volume = 0.8;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
    } catch {
      return false;
    }
    return true;
  }

  function noiseBuffer(seconds) {
    const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  function noiseBurst(dur, filterFreq, vol, type) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(dur + 0.05);
    const filter = ctx.createBiquadFilter();
    filter.type = type || 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter); filter.connect(gain); gain.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  return {
    // Call from a click / keydown handler; safe to call any time.
    unlock() {
      if (!ensure()) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    setMuted(m) { muted = m; if (master) master.gain.value = muted ? 0 : volume; return muted; },
    isMuted() { return muted; },
    setVolume(v) { volume = v; if (master && !muted) master.gain.value = v; },

    uiClick() { tone(1200, 0.06, 'square', 0.12); },
    blip(freq) { tone(freq || 660, 0.12, 'sine', 0.16); },
    scanPing() {
      tone(880, 0.35, 'sine', 0.18, 1760);
      setTimeout(() => tone(1320, 0.3, 'sine', 0.1), 120);
    },
    mineTick() { tone(1900 + Math.random() * 300, 0.05, 'square', 0.07); },
    coin() { tone(1318, 0.1, 'sine', 0.16); setTimeout(() => tone(1760, 0.18, 'sine', 0.16), 90); },
    slingshot() {
      noiseBurst(0.7, 900, 0.22, 'bandpass');
      tone(180, 0.7, 'sawtooth', 0.12, 720);
    },
    discoveryChime() {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.5, 'triangle', 0.16), i * 110));
    },
    successJingle() {
      [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.16), i * 100));
    },
    failBuzz() { tone(160, 0.45, 'sawtooth', 0.18, 110); },
    dockClunk() { noiseBurst(0.15, 300, 0.25); tone(90, 0.2, 'sine', 0.2, 55); },

    startEngine() {
      if (!ensure() || engineNodes) return;
      const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth'; osc1.frequency.value = 62;
      const osc2 = ctx.createOscillator(); osc2.type = 'sawtooth'; osc2.frequency.value = 65;
      const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 320;
      const gain = ctx.createGain(); gain.gain.value = 0.0;
      osc1.connect(filter); osc2.connect(filter); filter.connect(gain); gain.connect(master);
      osc1.start(); osc2.start();
      engineNodes = { osc1, osc2, filter, gain };
    },
    setThrottle(t) {
      if (!engineNodes || !ctx) return;
      const now = ctx.currentTime;
      engineNodes.osc1.frequency.setTargetAtTime(62 + t * 80, now, 0.08);
      engineNodes.osc2.frequency.setTargetAtTime(65 + t * 84, now, 0.08);
      engineNodes.filter.frequency.setTargetAtTime(320 + t * 900, now, 0.08);
      engineNodes.gain.gain.setTargetAtTime(muted ? 0 : 0.05 + t * 0.09, now, 0.08);
    },
    stopEngine() {
      if (!engineNodes || !ctx) return;
      const n = engineNodes; engineNodes = null;
      n.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      setTimeout(() => { try { n.osc1.stop(); n.osc2.stop(); } catch { /* already stopped */ } }, 400);
    },
  };
}
