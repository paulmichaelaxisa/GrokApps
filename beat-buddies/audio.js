/* Beat Buddies — Web Audio engine. Every voice is synthesised (no samples, nothing to load at tap time).
 *
 * Master chain (NOTES.md "Audio approach"):
 *   voices -> low-pass 4 kHz ("soften highs") -> DynamicsCompressor (threshold -18 dB, ratio 20)
 *          -> master gain (0.25 x parent volume 40-100 %) -> hard ceiling at -12 dBFS (WaveShaper clamp)
 * The ceiling is a sample-level clamp, so no combination of voices can ever exceed -12 dBFS
 * (Chrome's compressor adds its own make-up gain, so the gain stage alone is not a guarantee).
 *
 * BBAudio.create(ctx) builds the graph on any BaseAudioContext, so tests can render it offline.
 */
(function (root) {
  "use strict";
  const CAP = Math.pow(10, -12 / 20);          // 0.2512 = -12 dBFS
  const FREQ = { C: 261.63, D: 293.66, E: 329.63, F: 349.23, G: 392.0, A: 440.0, B: 493.88, C2: 523.25 };
  const MAX_VOICES = 6;

  function create(ctx, opts) {
    opts = opts || {};
    const E = { ctx, CAP, FREQ, voices: [] };
    // ---- master chain
    const sum = ctx.createGain();
    const soft = ctx.createBiquadFilter(); soft.type = "lowpass"; soft.frequency.value = 4000; soft.Q.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 0; comp.ratio.value = 20; comp.attack.value = 0.002; comp.release.value = 0.15;
    const master = ctx.createGain();
    const ceil = ctx.createWaveShaper();
    const N = 4097, curve = new Float32Array(N);
    for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1; curve[i] = Math.max(-CAP, Math.min(CAP, x)); }
    ceil.curve = curve; ceil.oversample = "none";
    sum.connect(soft); soft.connect(comp); comp.connect(master); master.connect(ceil); ceil.connect(ctx.destination);
    // buses
    const synthBus = ctx.createGain(); synthBus.gain.value = 1;
    const synthLP = ctx.createBiquadFilter(); synthLP.type = "lowpass"; synthLP.frequency.value = 2400; synthLP.Q.value = 0.5;
    synthBus.connect(synthLP); synthLP.connect(sum);
    const drumBus = ctx.createGain(); drumBus.gain.value = 1; drumBus.connect(sum);
    const beatBus = ctx.createGain(); beatBus.gain.value = 0.5; beatBus.connect(drumBus);   // magic beat at 50 %
    // pre-built noise buffer (1 s)
    const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate), ctx.sampleRate);
    { const d = noise.getChannelData(0); let s = 12345; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; } }
    Object.assign(E, { sum, soft, comp, master, ceil, synthBus, drumBus, beatBus, noise });

    let on = opts.sound !== false, vol = opts.volume == null ? 70 : opts.volume;
    function applyMaster() { master.gain.setValueAtTime(on ? 0.25 * Math.max(40, Math.min(100, vol)) / 100 : 0, ctx.currentTime); }
    E.setSound = (v) => { on = !!v; applyMaster(); };
    E.setVolume = (v) => { vol = v; applyMaster(); };
    E.setSoften = (v) => { soft.frequency.setValueAtTime(v ? 4000 : 12000, ctx.currentTime); };
    applyMaster(); E.setSoften(opts.soften !== false);

    const now = () => ctx.currentTime;
    // ---- envelope helper: soft attack, exponential-ish decay to silence
    function perc(t, peak, att, dec, dest) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + att);
      g.gain.setTargetAtTime(0, t + att, dec / 4);
      g.connect(dest);
      return g;
    }
    function osc(type, f, t, stop, dest) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(dest); o.start(t); o.stop(stop); return o; }
    function noiseSrc(t, stop, dest) { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.connect(dest); s.start(t, Math.random() * 0.5); s.stop(stop); return s; }
    function filt(type, f, q, dest) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(dest); return b; }

    // ---- drums (NOTES.md "Drum voices"; all soft attacks, nothing sharp above 4 kHz)
    const DRUMS = {
      frog(t, v, out) {              // bongo: sine 220 -> 110 Hz in 120 ms + 30 ms noise tick (LP 1.5 kHz)
        const g = perc(t, 0.9 * v, 0.003, 0.22, out);
        const o = osc("sine", 220, t, t + 0.4, g); o.frequency.exponentialRampToValueAtTime(110, t + 0.12);
        const ng = perc(t, 0.25 * v, 0.002, 0.03, out); noiseSrc(t, t + 0.08, filt("lowpass", 1500, 0.7, ng));
      },
      elephant(t, v, out) {          // big drum: sine 110 -> 55 Hz in 250 ms + low thump
        const g = perc(t, 1.0 * v, 0.004, 0.42, out);
        const o = osc("sine", 110, t, t + 0.7, g); o.frequency.exponentialRampToValueAtTime(55, t + 0.25);
        const tg = perc(t, 0.5 * v, 0.003, 0.09, out);
        const o2 = osc("triangle", 90, t, t + 0.2, tg); o2.frequency.exponentialRampToValueAtTime(40, t + 0.07);
      },
      bird(t, v, out) {              // egg shaker: noise, band-pass 2.5 kHz Q .7, decay 80 ms
        const g = perc(t, 0.7 * v, 0.006, 0.08, out); noiseSrc(t, t + 0.2, filt("bandpass", 2500, 0.7, g));
      },
      bear(t, v, out) {              // soft bell cymbal: partials 520/780/1170 Hz, decay 600 ms
        [[520, 0.32], [780, 0.24], [1170, 0.16]].forEach(([f, a]) => { const g = perc(t, a * v, 0.005, 0.6, out); osc("sine", f, t, t + 1.0, g); });
        const ng = perc(t, 0.12 * v, 0.004, 0.25, out); noiseSrc(t, t + 0.4, filt("bandpass", 3500, 0.8, ng));
      },
      cat(t, v, out) {               // tambourine: noise BP 3 kHz + short 880 Hz ping, decay 150 ms
        const g = perc(t, 0.55 * v, 0.004, 0.15, out); noiseSrc(t, t + 0.3, filt("bandpass", 3000, 1.2, g));
        const pg = perc(t, 0.22 * v, 0.003, 0.15, out); osc("sine", 880, t, t + 0.3, pg);
      },
      mouse(t, v, out) {             // woodblock: sine 800 -> 700 Hz in 60 ms + quiet 1.6 kHz overtone
        const g = perc(t, 0.75 * v, 0.002, 0.08, out);
        const o = osc("sine", 800, t, t + 0.2, g); o.frequency.exponentialRampToValueAtTime(700, t + 0.06);
        const og = perc(t, 0.12 * v, 0.002, 0.05, out); osc("sine", 1600, t, t + 0.15, og);
      },
    };
    E.drum = (name, o) => { o = o || {}; const t = o.when != null ? o.when : now(); DRUMS[name](t, o.vel == null ? 1 : o.vel, o.bus === "beat" ? beatBus : drumBus); return t; };

    // ---- synth voice: triangle + sine one octave down at 30 %, ADSR 8/120/.5/350 ms, max 6 voices
    const PEAK = 0.5;
    function noteOn(freq, o) {
      o = o || {};
      const t = o.when != null ? o.when : now();
      const vel = o.vel == null ? 1 : o.vel;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(PEAK * vel, t + 0.008);
      g.gain.setTargetAtTime(PEAK * vel * 0.5, t + 0.008, 0.12 / 3);
      g.connect(synthBus);
      const o1 = ctx.createOscillator(); o1.type = "triangle"; o1.frequency.setValueAtTime(freq, t); o1.connect(g);
      const sg = ctx.createGain(); sg.gain.value = 0.3; sg.connect(g);
      const o2 = ctx.createOscillator(); o2.type = "sine"; o2.frequency.setValueAtTime(freq / 2, t); o2.connect(sg);
      o1.start(t); o2.start(t);
      const v = { g, o1, o2, t, freq, off: false };
      E.voices.push(v);
      while (E.voices.filter((x) => !x.off).length > MAX_VOICES) noteOff(E.voices.find((x) => !x.off), null, 0.03);  // steal oldest
      if (o.dur != null) noteOff(v, t + o.dur);
      return v;
    }
    function noteOff(v, when, rel) {
      if (!v || v.off) return;
      v.off = true;
      const t = Math.max(when != null ? when : now(), now());
      const r = rel == null ? 0.35 : rel;
      const p = v.g.gain;
      if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); }
      p.setTargetAtTime(0, t, r / 4);
      v.o1.stop(t + r * 1.6); v.o2.stop(t + r * 1.6);
      setTimeout(() => { const i = E.voices.indexOf(v); if (i >= 0) E.voices.splice(i, 1); }, Math.max(0, (t - now() + r * 1.6) * 1000 + 50));
    }
    function glide(v, freq) {          // slide strip: portamento ~30 ms
      if (!v || v.off) return;
      const t = now();
      v.o1.frequency.setTargetAtTime(freq, t, 0.01);
      v.o2.frequency.setTargetAtTime(freq / 2, t, 0.01);
    }
    E.noteOn = noteOn; E.noteOff = noteOff; E.glide = glide;
    E.note = (n, o) => noteOn(FREQ[n], o);
    return E;
  }
  root.BBAudio = { create, CAP, FREQ };
})(typeof window !== "undefined" ? window : globalThis);
