// Starward Survey — audio.js
// Procedural Web Audio only: no audio files. A quiet ambient pad, a thrust hum
// whose pitch follows the engine, and short blips for scan, discovery, sale,
// damage and docking. Created lazily on the first user gesture (browsers require it).

export function createAudio() {
  let ctx = null; let master = null; let pad = null; let thrustOsc = null; let thrustGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      startPad();
      return true;
    } catch {
      return false;
    }
  }

  function startPad() {
    pad = ctx.createGain(); pad.gain.value = 0.05; pad.connect(master);
    const freqs = [110, 164.8, 220];
    for (const f of freqs) {
      const o = ctx.createOscillator();
      o.type = 'sine'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = 0.33;
      o.connect(g); g.connect(pad);
      o.start();
    }
    // Slow breathing on the pad.
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lg = ctx.createGain(); lg.gain.value = 0.02;
    lfo.connect(lg); lg.connect(pad.gain); lfo.start();
  }

  function blip(freq, dur, type = 'sine', vol = 0.2, slideTo = null) {
    if (!ensure() || muted) return;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(master);
    o.start(); o.stop(ctx.currentTime + dur);
  }

  function setThrust(on) {
    if (!ensure()) return;
    if (on && !thrustOsc) {
      thrustOsc = ctx.createOscillator(); thrustOsc.type = 'sawtooth'; thrustOsc.frequency.value = 55;
      const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 320;
      thrustGain = ctx.createGain(); thrustGain.gain.value = 0;
      thrustOsc.connect(filt); filt.connect(thrustGain); thrustGain.connect(master);
      thrustOsc.start();
      thrustGain.gain.linearRampToValueAtTime(muted ? 0 : 0.06, ctx.currentTime + 0.15);
    } else if (!on && thrustOsc) {
      const o = thrustOsc; const g = thrustGain;
      thrustOsc = null; thrustGain = null;
      g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.1);
      setTimeout(() => { try { o.stop(); } catch { /* already stopped */ } }, 150);
    }
  }

  return {
    unlock: ensure,
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.5;
      if (!m) setThrust(false);
    },
    isMuted: () => muted,
    setThrust,
    scan: () => blip(880, 0.12, 'sine', 0.15, 1320),
    discovery: () => { blip(523, 0.15, 'sine', 0.2); setTimeout(() => blip(784, 0.25, 'sine', 0.2), 110); },
    sell: () => { blip(660, 0.1, 'triangle', 0.18); setTimeout(() => blip(990, 0.15, 'triangle', 0.18), 90); },
    hit: () => blip(140, 0.25, 'square', 0.2, 70),
    dock: () => { blip(392, 0.12, 'sine', 0.18); setTimeout(() => blip(523, 0.2, 'sine', 0.18), 100); },
    flare: () => blip(220, 0.5, 'sawtooth', 0.15, 110),
    complete: () => { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.3, 'sine', 0.2), i * 140)); },
  };
}
