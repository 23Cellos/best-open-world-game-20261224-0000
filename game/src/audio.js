// Procedural sound: small WebAudio synths for footsteps, pickups, swings,
// hits and quest fanfares, plus a soft pentatonic music loop and rain noise.
// Everything is generated — no audio files. Audio starts on the first user
// gesture (the browser rule) and can be muted with M.

export function createAudio() {
  let ctx = null, master = null, musicGain = null, rainGain = null, muted = false;
  let musicTimer = null, stepAcc = 0;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.55; master.connect(ctx.destination);
      musicGain = ctx.createGain(); musicGain.gain.value = 0.16; musicGain.connect(master);
      // looping filtered noise for rain
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 900;
      rainGain = ctx.createGain(); rainGain.gain.value = 0;
      src.connect(filt); filt.connect(rainGain); rainGain.connect(master);
      src.start();
      startMusic();
      return true;
    } catch { return false; }
  }

  function tone(freq, dur, type = 'sine', vol = 0.2, when = 0, slideTo = null, dest = null) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest || master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  const SCALE = [261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3];
  function startMusic() {
    if (musicTimer) return;
    let step = 0;
    const tick = () => {
      if (!ctx || muted) return;
      const now = performance.now();
      if (Math.random() < 0.82) {
        const f = SCALE[Math.floor(Math.random() * SCALE.length)] * (Math.random() < 0.18 ? 2 : 1);
        tone(f, 1.1, 'triangle', 0.16, 0, null, musicGain);
      }
      if (step % 8 === 0) tone(130.8, 2.2, 'sine', 0.10, 0, null, musicGain);
      if (step % 8 === 4) tone(164.8, 2.0, 'sine', 0.08, 0, null, musicGain);
      step++;
      musicTimer = setTimeout(tick, 460 + (now % 3));
    };
    musicTimer = setTimeout(tick, 600);
  }

  return {
    ensure,
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.55;
    },
    isMuted: () => muted,
    setRain(on) {
      if (rainGain && ctx) rainGain.gain.setTargetAtTime(on ? 0.085 : 0, ctx.currentTime, 0.6);
    },
    step(moving) {
      if (!ctx || muted || !moving) return;
      stepAcc++;
      if (stepAcc % 9 === 0) tone(90 + Math.random() * 40, 0.07, 'sine', 0.05, 0, 60);
    },
    swing() { tone(420, 0.13, 'triangle', 0.12, 0, 140); },
    hit() { tone(180, 0.12, 'square', 0.12, 0, 80); },
    hurt() { tone(220, 0.2, 'sawtooth', 0.14, 0, 90); },
    pickup() { tone(880, 0.09, 'sine', 0.14); tone(1318, 0.14, 'sine', 0.12, 0.06); },
    coin() { tone(1568, 0.07, 'square', 0.06); tone(2093, 0.16, 'square', 0.05, 0.05); },
    talk() { tone(520 + Math.random() * 160, 0.07, 'sine', 0.08); },
    quest() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.32, 'triangle', 0.15, i * 0.11)); },
    level() { [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 'triangle', 0.14, i * 0.09)); },
    splash() { tone(300, 0.16, 'sine', 0.07, 0, 120); },
    slam() { tone(70, 0.4, 'sine', 0.3, 0, 38); },
    eat() { tone(340, 0.1, 'sine', 0.1, 0, 240); tone(420, 0.1, 'sine', 0.08, 0.09, 300); },
  };
}
