/* Number Train — Web Audio engine (cochlear-implant friendly, SPEC.md section 5).
 *
 * Master chain:
 *   voice bus (bundled WAVs, pre-decoded) + chime/sfx bus (synthesised bells)
 *     -> low-pass 4 kHz -> DynamicsCompressor (limiter, threshold -14 dB, ratio 20)
 *     -> master gain (1.0, or 0.5 = -6 dB in calm mode) -> hard ceiling at -12 dBFS (sample clamp)
 * The clamp means no mix of voice + chime can ever go over -12 dBFS. Volume is never raised above the
 * system volume (Web Audio only ever attenuates here).
 * Voice WAVs are already low-passed at 4 kHz, trimmed, 12 ms fade-in, peak -14 dBFS (see README).
 * NTAudio.create(ctx) works on any BaseAudioContext so tests can render it offline.
 */
(function (root) {
  "use strict";
  var CAP = Math.pow(10, -12 / 20);           // 0.2512 = -12 dBFS
  // soft rising pentatonic, one step per seat (G4 .. E6)
  var CHIME = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

  function create(ctx, opts) {
    opts = opts || {};
    var E = { ctx: ctx, CAP: CAP, buffers: {} };
    var sum = ctx.createGain();
    var lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 4000; lp.Q.value = 0.5;
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 0; comp.ratio.value = 20; comp.attack.value = 0.002; comp.release.value = 0.15;
    var master = ctx.createGain();
    var ceil = ctx.createWaveShaper();
    var N = 4097, curve = new Float32Array(N);
    for (var i = 0; i < N; i++) { var x = (i / (N - 1)) * 2 - 1; curve[i] = Math.max(-CAP, Math.min(CAP, x)); }
    ceil.curve = curve; ceil.oversample = "none";
    sum.connect(lp); lp.connect(comp); comp.connect(master); master.connect(ceil); ceil.connect(ctx.destination);
    var voiceBus = ctx.createGain(); voiceBus.connect(sum);
    var chimeBus = ctx.createGain(); chimeBus.connect(sum);
    Object.assign(E, { sum: sum, lp: lp, comp: comp, master: master, ceil: ceil, voiceBus: voiceBus, chimeBus: chimeBus });

    var mode = opts.mode || "both", calm = !!opts.calm;
    function apply() {
      var t = ctx.currentTime;
      master.gain.setValueAtTime(mode === "off" ? 0 : (calm ? 0.5 : 1), t);
      voiceBus.gain.setValueAtTime(mode === "both" || mode === "voice" ? 1 : 0, t);
      chimeBus.gain.setValueAtTime(mode === "both" || mode === "chime" ? 1 : 0, t);
    }
    E.setMode = function (m) { mode = m; apply(); };
    E.setCalm = function (c) { calm = !!c; apply(); };
    E.mode = function () { return mode; };
    apply();
    var now = function () { return ctx.currentTime; };

    // ---- bundled voice clips
    E.load = function (name, arrayBuf) {
      return new Promise(function (res, rej) {
        try {
          var p = ctx.decodeAudioData(arrayBuf, function (b) { E.buffers[name] = b; res(b); }, rej);
          if (p && p.then) p.then(function (b) { E.buffers[name] = b; res(b); }, rej);
        } catch (e) { rej(e); }
      });
    };
    E.play = function (name, o) {
      o = o || {};
      var b = E.buffers[name]; if (!b) return null;
      var t = o.when != null ? o.when : now();
      var s = ctx.createBufferSource(); s.buffer = b;
      var g = ctx.createGain(); g.gain.value = o.vol == null ? 1 : o.vol;
      s.connect(g); g.connect(voiceBus); s.start(t);
      return s;
    };
    E.say = function (n, o) { o = o || {}; return E.play(n + (o.cheer ? "-cheer" : ""), o); };

    // ---- soft bell: sine + quiet 2nd/3rd partials, 10 ms attack, natural decay
    function bell(f, t, peak, dec, dest) {
      var g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.01);
      g.gain.setTargetAtTime(0, t + 0.01, dec / 4);
      g.connect(dest || chimeBus);
      [[1, 1], [2, 0.22], [3, 0.06]].forEach(function (p) {
        var og = ctx.createGain(); og.gain.value = p[1]; og.connect(g);
        var o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(f * p[0], t); o.connect(og);
        o.start(t); o.stop(t + dec * 1.6 + 0.05);
      });
      return g;
    }
    E.chime = function (step, o) { o = o || {}; var t = o.when != null ? o.when : now(); bell(CHIME[Math.max(0, Math.min(9, step - 1))], t, 0.13 * (o.vol || 1), 0.9); return t; };
    E.flourish = function (o) {
      o = o || {}; var t = o.when != null ? o.when : now();
      [783.99, 987.77, 1174.66].forEach(function (f, i) { bell(f, t + i * 0.14, 0.11 * (o.vol || 1), i === 2 ? 1.2 : 0.6); });
      return t;
    };
    // tap feedback: a soft rising "boop" (sine glide, 8 ms attack) started inside pointerdown
    E.hop = function () {
      var t = now(), g = ctx.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.1, t + 0.008); g.gain.setTargetAtTime(0, t + 0.04, 0.05);
      g.connect(chimeBus);
      var o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(560, t + 0.14);
      o.connect(g); o.start(t); o.stop(t + 0.4);
      return t;
    };
    // gentle toot: two soft triangle tones through a 1.2 kHz low-pass
    E.toot = function () {
      var t = now(), f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1200; f.connect(chimeBus);
      var g = ctx.createGain(); g.connect(f);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.04); g.gain.setValueAtTime(0.13, t + 0.42); g.gain.setTargetAtTime(0, t + 0.42, 0.05);
      [392, 493.88].forEach(function (fr) { var o = ctx.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(fr, t); o.connect(g); o.start(t); o.stop(t + 0.8); });
      return t;
    };
    // sound check for the grown-up volume reminder: "one" + the 3-note flourish at the capped level
    E.soundCheck = function () { var t = now(); E.say(1, { when: t }); E.flourish({ when: t + 0.7 }); return t; };
    return E;
  }
  root.NTAudio = { create: create, CAP: CAP, CHIME: CHIME };
})(typeof window !== "undefined" ? window : globalThis);
