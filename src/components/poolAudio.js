// Synthesized Web Audio sound effects for 8-ball pool (no external audio files).
let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playNoiseBurst(a, dur, gainVal, freqStart, freqEnd) {
  const n = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, n, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) {
    d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.2);
  }
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 1.6;
  f.frequency.setValueAtTime(freqStart, a.currentTime);
  f.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), a.currentTime + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(gainVal, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

export function playPoolEvent(ev, muted) {
  if (muted) return;
  const a = getCtx();
  if (!a) return;
  const t = a.currentTime;

  if (ev.type === 'cue') {
    const p = Math.max(0.15, Math.min(1, ev.power ?? 0.5));
    // Warm leather tip thud + slight click
    const osc = a.createOscillator();
    const g = a.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190 + p * 90, t);
    osc.frequency.exponentialRampToValueAtTime(65, t + 0.065);
    g.gain.setValueAtTime(0.24 * p, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(g).connect(a.destination);
    osc.start(t);
    osc.stop(t + 0.075);
    playNoiseBurst(a, 0.03, 0.14 * p, 2400, 900);
  } else if (ev.type === 'ball') {
    const norm = Math.max(0.05, Math.min(1, (ev.speed ?? 120) / 700));
    // Crisp phenolic resin clack
    const osc = a.createOscillator();
    const g = a.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1750 + norm * 650, t);
    osc.frequency.exponentialRampToValueAtTime(720, t + 0.032);
    g.gain.setValueAtTime(0.22 * norm, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.038);
    osc.connect(g).connect(a.destination);
    osc.start(t);
    osc.stop(t + 0.04);
    playNoiseBurst(a, 0.018, 0.16 * norm, 3600, 1400);
  } else if (ev.type === 'rail') {
    const norm = Math.max(0.06, Math.min(1, (ev.speed ?? 120) / 650));
    const osc = a.createOscillator();
    const g = a.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135 + norm * 35, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.07);
    g.gain.setValueAtTime(0.18 * norm, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    osc.connect(g).connect(a.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  } else if (ev.type === 'pocket') {
    // Low hollow pocket drop + rattle
    const osc = a.createOscillator();
    const g = a.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(58, t + 0.16);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    osc.connect(g).connect(a.destination);
    osc.start(t);
    osc.stop(t + 0.18);
    setTimeout(() => playNoiseBurst(a, 0.06, 0.09, 620, 260), 55);
  } else if (ev.type === 'win') {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = a.createOscillator();
      const g = a.createGain();
      osc.type = 'triangle';
      const at = t + i * 0.09;
      osc.frequency.setValueAtTime(freq, at);
      g.gain.setValueAtTime(0.14, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
      osc.connect(g).connect(a.destination);
      osc.start(at);
      osc.stop(at + 0.36);
    });
  }
}
