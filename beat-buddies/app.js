/* Beat Buddies — drum machine, synth and two sing-along nursery rhymes for Liam.
 * Built from Remy's hand-off (/workspace/beat-buddies/NOTES.md, mockups/, assets/).
 *
 * Layout: a 1024x768 (landscape) or 768x1024 (portrait) design box, scaled to fit the screen and
 * centred; backgrounds cover the whole screen. All input goes through ONE pointerdown handler on the
 * stage that hit-tests design-space rectangles, and the sound is started first thing in that handler
 * (before any visual work) for the lowest tap-to-sound latency.
 */
(function () {
  "use strict";
  const A = "assets/";
  const qs = new URLSearchParams(location.search);
  const DEV = qs.get("dev") === "1";

  // ---------------------------------------------------------------- settings
  const DEF = Object.assign({ sound: true, volume: 70, soften: true, labels: true, layout: "narrow", tempo: 72, speed: "slow",
    help: true, idle: 4, calm: false, session: 15, haptics: true }, window.BB_DEFAULTS || {});
  const KEY = "bb.settings";
  const S = Object.assign({}, DEF);
  try { const sv = JSON.parse(localStorage.getItem(KEY) || "{}"); for (const k in S) if (sv[k] != null && typeof sv[k] === typeof S[k]) S[k] = sv[k]; } catch (e) {}
  if (DEV) for (const k in S) if (qs.has(k)) { const v = qs.get(k); S[k] = typeof S[k] === "boolean" ? v === "1" : typeof S[k] === "number" ? +v : v; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  const reducedMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const calm = () => S.calm || reducedMotion;

  // ---------------------------------------------------------------- constants
  const NOTES = ["C", "D", "E", "F", "G", "A", "B", "C2"];
  const NCOL = { C: "coral", D: "orange", E: "sun", F: "mint", G: "teal", A: "blue", B: "violet", C2: "coral" };
  const CHARS = ["frog", "elephant", "bird", "bear", "cat", "mouse"];
  const PADC = { frog: "mint", elephant: "blue", bird: "sun", bear: "orange", cat: "pink", mouse: "violet" };
  const HOLD_MS = 3000;        // parent gate: press and hold Pip on Home
  const MAX_RIPPLES = 8, MAX_BUBBLES = 6;
  const keyX = (i) => 22 + i * 124 + 56;   // landscape key centres (112 wide, gap 12, margin 22)

  // ---------------------------------------------------------------- songs (pure data -> tap steps)
  // Each step = one tap: { key: note the glowing key shows, notes: [{n, at}] (at in units), dur: units incl. rests }
  function buildSongs(M) {
    const tw = M.twinkle.notes.map((x, i, arr) => ({ key: x.n, notes: [{ n: x.n, at: 0 }], dur: x.beats, phraseEnd: x.beats === 2 }));
    const row = []; let fi = 0; const full = M.row.fullNotes;
    for (const tap of M.row.taps) {
      const notes = [];
      tap.notes_in_group.forEach((n, j) => {
        while (full[fi] && full[fi].n === null) fi++;
        if (!full[fi] || full[fi].n !== n) throw new Error("row data mismatch at " + fi);
        notes.push({ n, at: j }); fi++;
      });
      const step = { key: tap.note, notes, dur: tap.eighths, rest: 0 };
      while (full[fi] && full[fi].n === null) { step.rest += full[fi].eighths; step.dur += full[fi].eighths; fi++; }
      row.push(step);
    }
    return {
      twinkle: { id: "twinkle", steps: tw, unitMs: { slow: 60000 / M.twinkle.tempoDemoBPM, normal: 60000 / (M.twinkle.tempoDemoBPM * 1.25) } },
      row: { id: "row", steps: row, unitMs: { slow: M.row.eighthNoteMs, normal: M.row.eighthNoteMs / 1.25 } },
    };
  }
  const SONGS = buildSongs(window.BB_MELODIES);

  // ---------------------------------------------------------------- audio
  let actx = null, AU = null;
  const lat = { samples: [] };
  function ensureAudio() {
    if (!actx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      try { actx = new C({ latencyHint: "interactive" }); } catch (e) { actx = new C(); }
      AU = BBAudio.create(actx, { sound: S.sound, volume: S.volume, soften: S.soften });
      // tiny silent buffer: fully unlocks output on iOS/WebView on the first touch
      try { const b = actx.createBuffer(1, 1, actx.sampleRate), s = actx.createBufferSource(); s.buffer = b; s.connect(actx.destination); s.start(0); } catch (e) {}
    }
    if (actx.state !== "running") actx.resume().catch(() => {});
    return AU;
  }
  // pre-warm: build the context and graph as early as the browser allows (first touch anywhere, capture phase)
  ["pointerdown", "touchstart", "keydown"].forEach((ev) => addEventListener(ev, ensureAudio, { capture: true, passive: true }));
  function haptic(ms) { if (S.haptics && navigator.vibrate) try { navigator.vibrate(ms || 8); } catch (e) {} }

  // ---------------------------------------------------------------- DOM helpers
  const vp = document.getElementById("vp"), stage = document.getElementById("stage");
  let L = null;            // layout: {portrait, s, W, H, ox, oy, bw, bh}
  let screenEl = null, content = null, fx = null;
  let targets = [];        // hit rects in design space [{x,y,w,h,down(e,p),up?,move?,id}]
  function el(tag, cls, parent) { const e = document.createElement(tag); if (cls) e.className = cls; (parent || content).appendChild(e); return e; }
  function img(src, parent, cls) { const i = new Image(); i.src = A + src + ".svg"; i.alt = ""; i.draggable = false; if (cls) i.className = cls; (parent || content).appendChild(i); return i; }
  // place an element by centre (design space) with size
  function put(e, cx, cy, w, h) { e.style.left = (cx - w / 2) + "px"; e.style.top = (cy - h / 2) + "px"; e.style.width = w + "px"; e.style.height = h + "px"; return e; }
  function spr(src, cx, cy, w, h, parent, cls) { const box = el("div", "spr" + (cls ? " " + cls : ""), parent); put(box, cx, cy, w, h); const i = img(src, box); box.img = i; return box; }
  function setSrc(i, src) { const u = A + src + ".svg"; if (!i.src.endsWith(u)) i.src = u; }
  const lab = () => (S.labels ? "-label" : "");
  // restart an animation from the element's current transform (no queueing)
  function play(e, frames, opts) {
    if (e._a) { const cur = getComputedStyle(e).transform; e._a.cancel(); if (cur && cur !== "none" && frames[0].transform != null) frames[0] = Object.assign({}, frames[0], { transform: cur }); }
    e._a = e.animate(frames, opts); return e._a;
  }
  const EASE = { out: "cubic-bezier(.2,.7,.3,1)", outQuad: "cubic-bezier(.25,.46,.45,.94)", outCubic: "cubic-bezier(.215,.61,.355,1)",
    outBack: "cubic-bezier(.34,1.56,.64,1)", inOut: "cubic-bezier(.645,.045,.355,1)", lin: "linear" };
  function fxOnce(src, cx, cy, w, h, frames, dur, ease, parent, delay) {
    const e = spr(src, cx, cy, w, h, parent || fx, "fx1");
    const a = e.animate(frames, { duration: dur, easing: ease || EASE.outCubic, delay: delay || 0, fill: "both" });
    a.onfinish = () => e.remove();
    return e;
  }

  // ---------------------------------------------------------------- layout
  function computeLayout() {
    const vw = vp.clientWidth || innerWidth, vh = vp.clientHeight || innerHeight;
    const portrait = vh > vw * 1.05;
    const bw = portrait ? 768 : 1024, bh = portrait ? 1024 : 768;
    const s = Math.min(vw / bw, vh / bh);
    const W = vw / s, H = vh / s;
    return { portrait, s, W, H, ox: (W - bw) / 2, oy: (H - bh) / 2, bw, bh, vw, vh };
  }
  function applyLayout() {
    L = computeLayout();
    stage.style.width = L.W + "px"; stage.style.height = L.H + "px"; stage.style.transform = `scale(${L.s})`;
  }
  // big keys are used for portrait and when the parent picks the 4x2 layout
  function synthKind() { return L.portrait ? "wide" : S.layout === "big" ? "big" : "tall"; }
  function singKind() { return L.portrait ? "bigp" : "short"; }
  // returns 8 key slots in NOTES order: {n, i, cx, cy, w, h (art), top, hit:{x,y,w,h}, art}
  function keySlots(kind) {
    const out = [];
    NOTES.forEach((n, i) => {
      let cx, cy, w, h, art, hit;
      if (kind === "tall" || kind === "short") {
        w = 112; h = kind === "tall" ? 420 : 210; art = kind; cx = keyX(i);
        const top = kind === "tall" ? 330 : 548; cy = top + h / 2;
        hit = { x: cx - 62, y: top - 30, w: 124, h: L.bh - top + 30 + L.oy };          // whole column, widened by half the gap
      } else if (kind === "big") {             // landscape 4x2: low notes bottom row
        const c = i % 4, r = i < 4 ? 1 : 0; w = 232; h = 300; art = "big";
        cx = 24 + 116 + c * 248; cy = 130 + 150 + r * 316;
        hit = { x: cx - 124, y: cy - 158, w: 248, h: 316 };
      } else if (kind === "wide") {            // portrait 2x4 (mockup): rows top->bottom B C' / G A / E F / C D
        const order = [["B", "C2"], ["G", "A"], ["E", "F"], ["C", "D"]];
        let r = 0, c = 0; order.forEach((row, ri) => row.forEach((nn, ci) => { if (nn === n) { r = ri; c = ci; } }));
        w = 340; h = 200; art = "wide"; cx = 36 + 170 + c * 356; cy = 160 + 100 + r * 210;
        hit = { x: cx - 178, y: cy - 105, w: 356, h: 210 };
      } else {                                  // "bigp": portrait sing-along 4x2 big keys, scaled .74
        const c = i % 4, r = i < 4 ? 1 : 0; w = 171; h = 221; art = "big";
        cx = 20 + 85.5 + c * 185; cy = 1024 - 14 - 110 - (1 - r) * 0 - (r === 0 ? 235 : 0);
        hit = { x: cx - 92, y: cy - 117, w: 185, h: 235 };
      }
      out.push({ n, i, cx, cy, w, h, top: cy - h / 2, art, hit });
    });
    return out;
  }

  // ---------------------------------------------------------------- screens
  const state = { screen: null, song: null, picker: { sel: null, bounce: null }, magic: false, slide: true, slideP: false, events: [] };
  const log = (ev, d) => { if (DEV) state.events.push(Object.assign({ ev, t: Math.round(performance.now()) }, d || {})); };
  let timers = [];
  const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  function newScreen(name, bgSrc, opts) {
    opts = opts || {};
    clearTimers(); stopBeat(); stopSlide(); stopPreview();
    if (state.song) { state.song.dead = true; state.song = null; }
    const old = screenEl;
    screenEl = document.createElement("div"); screenEl.className = "screen";
    stage.appendChild(screenEl);
    if (bgSrc) { const b = new Image(); b.src = A + bgSrc + ".svg"; b.className = "bg"; b.alt = ""; b.draggable = false; screenEl.appendChild(b); }
    content = document.createElement("div"); content.className = "content";
    content.style.left = L.ox + "px"; content.style.top = L.oy + "px"; content.style.width = L.bw + "px"; content.style.height = L.bh + "px";
    screenEl.appendChild(content);
    fx = null;
    targets = [];
    state.screen = name;
    if (old) {
      if (opts.fade && !calm()) {
        screenEl.animate([{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "scale(1)" }], { duration: 300, easing: EASE.out });
        const a = old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" }); a.onfinish = () => old.remove();
      } else old.remove();
    }
    log("screen", { name });
  }
  function fxLayer() { fx = el("div", "fxl"); return fx; }
  function homeButton() {
    const b = spr("btn-home", 60, L.portrait ? 62 : 58, 84, 84, content, "ui");
    targets.push({ id: "home", x: 6, y: 4, w: 108, h: 112, down: () => { play(b, [{ transform: "scale(1)" }, { transform: "scale(.9)" }, { transform: "scale(1)" }], { duration: 200 }); later(goHome, 140); } });
  }

  // ---------- HOME
  function goHome() {
    newScreen("home", "bg-home", { fade: true });
    const P = L.portrait;
    const pip = { x: P ? 384 : 512, y: P ? 200 : 140 };
    spr("glow-soft", pip.x, pip.y + 10, 340, 340, content, "breathe-glow");
    const stars = P ? [[160, 90, 50], [610, 70, 44], [90, 260, 36], [690, 250, 40], [300, 40, 30], [480, 36, 30]]
                    : [[300, 90, 64], [730, 70, 52], [170, 200, 38], [860, 210, 44], [410, 40, 30], [630, 30, 34]];
    stars.forEach(([x, y, w], i) => { const s = spr(i % 2 ? "star-twinkle-pink" : "star-twinkle-sun", x, y, w, w, content, "twinkle"); s.style.animationDelay = (-i * 0.7) + "s"; });
    const doorW = P ? 212 : 250, doorH = P ? 322 : 380, dy = P ? 600 : 450;
    const dxs = P ? [144, 384, 624] : [190, 512, 834];
    [["drums", "door-drums"], ["synth", "door-synth"], ["sing", "door-sing"]].forEach(([id, src], i) => {
      const fp = spr("floor-pulse", dxs[i], dy + doorH / 2 + 18, doorW + 80, 50, content); fp.style.opacity = .55;
      const d = spr(src, dxs[i], dy, doorW, doorH, content, "breathe");
      d.style.animationDelay = (-i * 1.0) + "s";
      const inner = d;
      targets.push({ id: "door-" + id, x: dxs[i] - doorW / 2, y: dy - doorH / 2, w: doorW, h: doorH, down: () => {
        const au = ensureAudio();
        if (au) { if (id === "drums") au.drum("elephant", { vel: .7 }); else if (id === "synth") { au.note("C", { dur: .25, vel: .6 }); } else au.note("G", { dur: .25, vel: .6 }); }
        haptic();
        play(inner.img, [{ transform: "scale(1,1)" }, { transform: "scale(1.06,.94)" }, { transform: "scale(1,1)" }], { duration: 120, easing: EASE.out });
        later(() => (id === "drums" ? goDrums : id === "synth" ? goSynth : goPicker)(), 130);
      } });
    });
    const dr = P ? [["frog", 90, 940], ["bear", 290, 940], ["cat", 480, 940], ["elephant", 680, 940]] : [["frog", 70, 700], ["bear", 330, 700], ["cat", 690, 700], ["elephant", 950, 700]];
    dr.forEach(([n, x, y]) => {
      const c = spr(`drum-${n}-idle`, x, y, 130, 130, content, "bob");
      c.style.animationDelay = (-x / 300) + "s";
      targets.push({ id: "buddy-" + n, x: x - 70, y: y - 70, w: 140, h: 140, down: () => { const au = ensureAudio(); if (au) au.drum(n); haptic(); hitBounce(c.img, n, 130); } });
    });
    // Pip: tap = wave + chime; press and hold 3 s = parent settings
    const pipEl = spr("pip-wave", pip.x, pip.y, 170, 218, content, "pip");
    const ring = el("div", "holdring", content); put(ring, pip.x, pip.y + 10, 230, 230);
    ring.innerHTML = '<svg viewBox="0 0 100 100"><circle class="trk" cx="50" cy="50" r="46"/><circle class="fill" cx="50" cy="50" r="46"/></svg>';
    const waveLoop = () => { play(pipEl.img, [{ transform: "rotate(0)" }, { transform: "rotate(-6deg)" }, { transform: "rotate(5deg)" }, { transform: "rotate(-4deg)" }, { transform: "rotate(0)" }], { duration: 1200, easing: EASE.inOut }); later(waveLoop, 6000); };
    later(waveLoop, 1500);
    let holdT = null, holdStart = 0;
    targets.push({ id: "pip", x: pip.x - 95, y: pip.y - 115, w: 190, h: 230,
      down: (e, p) => {
        holdStart = performance.now();
        ring.classList.add("hold");
        holdT = setTimeout(() => { holdT = null; ring.classList.remove("hold"); log("gate-open"); openPanel(); }, HOLD_MS);
        p.cancel = () => { if (holdT) { clearTimeout(holdT); holdT = null; } ring.classList.remove("hold"); };
      },
      up: (e, p) => {
        const held = performance.now() - holdStart;
        p.cancel && p.cancel();
        if (held < 600 && !panelOpen) { const au = ensureAudio(); if (au) { au.note("E", { dur: .18, vel: .5 }); au.note("G", { dur: .25, vel: .5, when: actx.currentTime + .12 }); } play(pipEl, [{ transform: "translateY(0)" }, { transform: "translateY(-18px)" }, { transform: "translateY(0)" }], { duration: 420, easing: EASE.outCubic }); }
      },
      move: (e, p, x, y) => { if (Math.hypot(x - p.x0, y - p.y0) > 40) p.cancel && p.cancel(); },
    });
    BB_ui.pipHold = { x: pip.x, y: pip.y };
  }

  // a small hop used by decorative buddies (home) and celebration
  function hitBounce(e, n, size) {
    if (n) { const i = e; setSrc(i, `drum-${n}-hit`); later(() => setSrc(i, `drum-${n}-idle`), 380); }
    if (calm()) { play(e, [{ opacity: 1 }, { opacity: .75 }, { opacity: 1 }], { duration: 300 }); return; }
    play(e, [{ transform: "translateY(0) scale(1,1)" }, { transform: "translateY(0) scale(1.1,.9)", offset: .18 }, { transform: "translateY(-16px) scale(.95,1.06)", offset: .4 }, { transform: "translateY(0) scale(1.03,.97)", offset: .75 }, { transform: "translateY(0) scale(1,1)" }], { duration: 450, easing: EASE.lin });
  }

  const BB_ui = {};
  // ---------------------------------------------------------------- shared FX
  let ripples = [];
  function ripple(col, cx, cy, delay, from, to, op, dur, sy) {
    const c = calm();
    const e = fxOnce(`ripple-${col}`, cx, cy, 300, 300,
      [{ transform: `scale(${from},${from * (sy || 1)})`, opacity: c ? op * .6 : op }, { transform: `scale(${c ? Math.min(to, 1.2) : to},${(c ? Math.min(to, 1.2) : to) * (sy || 1)})`, opacity: 0 }],
      dur || 700, EASE.outCubic, null, delay || 0);
    ripples.push(e); ripples = ripples.filter((r) => r.isConnected);
    while (ripples.length > MAX_RIPPLES) ripples.shift().remove();
  }
  function bloom(col, cx, cy, size, op, dur, parent) {
    return fxOnce(`bloom-${col}`, cx, cy, size, size, [{ transform: "scale(.6)", opacity: op }, { transform: "scale(1.3)", opacity: 0 }], dur || 500, EASE.out, parent);
  }
  function sparkles(cx, cy) {
    if (calm()) return;
    [[-120, -110, 40, "star-twinkle-cream"], [125, -80, 34, "star-twinkle-sun"], [96, -138, 28, "star-twinkle-sun"]].forEach(([dx, dy, w, s]) => {
      fxOnce(s, cx + dx * .55, cy + dy * .55, w, w, [{ transform: "translate(0,0) scale(0) rotate(0)", opacity: 1 }, { transform: `translate(${dx * .45}px,${dy * .45}px) scale(1) rotate(${dx / 4}deg)`, opacity: 1, offset: .6 }, { transform: `translate(${dx * .5}px,${dy * .5}px) scale(.9) rotate(${dx / 4}deg)`, opacity: 0 }], 400, EASE.outBack);
    });
  }
  // note bubble: pops at the key head (scale .3 -> 1.15x.85 by 120 ms -> .92x1.1) then rises ~280 px over 1.4 s with a wobble
  let bubbles = [];
  function bubble(n, cx, top, scale) {
    scale = scale || 1;
    bubbles = bubbles.filter((b) => b.isConnected);
    while (bubbles.length >= MAX_BUBBLES) { const o = bubbles.shift(); o.getAnimations().forEach((a) => a.cancel()); o.animate([{ opacity: .6 }, { opacity: 0 }], { duration: 150, fill: "forwards" }).onfinish = () => o.remove(); }
    const w = 112 * scale, h = 140 * scale;
    const outer = el("div", "bub", fx); put(outer, cx, top - h * .45, w, h);
    const inner = img(S.labels ? `note-bubble-${n}-label` : `note-bubble-${NCOL[n]}`, outer);
    const rise = 280 * scale, frames = [], N = 28, ph = Math.random() * Math.PI * 2;
    for (let k = 0; k <= N; k++) {
      const u = k / N, t = u * 1400, e = 1 - Math.pow(1 - u, 3);
      const x = 8 * Math.sin(ph + (t / 1100) * Math.PI * 2), r = 8 * Math.sin(ph + 1 + (t / 1100) * Math.PI * 2);
      frames.push({ transform: `translate(${x.toFixed(1)}px,${(-rise * e).toFixed(1)}px) rotate(${r.toFixed(1)}deg)`, opacity: u < .6 ? 1 : 1 - (u - .6) / .4 });
    }
    const a = outer.animate(frames, { duration: 1400, easing: "linear", fill: "forwards" });
    a.onfinish = () => outer.remove();
    inner.style.transformOrigin = "50% 70%";
    inner.animate([{ transform: "scale(.3,.3)" }, { transform: "scale(1.15,.85)", offset: .33 }, { transform: "scale(.92,1.1)", offset: .66 }, { transform: "scale(1,1)" }], { duration: 360, easing: calm() ? EASE.out : EASE.outBack });
    bubbles.push(outer);
    return outer;
  }

  // ---------- DRUMS
  // drum hit keyframes (storyboard row 1): anticipation, squash, stretch + hop, damped spring settle (zeta ~.45, 1.5 oscillations)
  const HIT_FRAMES = (() => {
    const T = 450, f = [
      { o: 0, sx: 1, sy: 1, y: 0 }, { o: 30, sx: 1.04, sy: .94, y: 0 }, { o: 80, sx: 1.12, sy: .88, y: 0 }, { o: 160, sx: .95, sy: 1.07, y: -22 }];
    for (let t = 180; t <= T; t += 18) {
      const u = (t - 160) / (T - 160), a = Math.exp(-3.4 * u) * Math.cos(3 * Math.PI * u);
      f.push({ o: t, sx: 1 - .05 * a, sy: 1 + .07 * a, y: -22 * a });
    }
    f[f.length - 1] = { o: T, sx: 1, sy: 1, y: 0 };
    return f.map((k) => ({ offset: k.o / T, transform: `translateY(${k.y.toFixed(1)}px) scale(${k.sx.toFixed(3)},${k.sy.toFixed(3)})` }));
  })();
  function drumPositions() {
    return CHARS.map((n, i) => L.portrait ? { n, cx: 224 + (i % 2) * 320, cy: 250 + Math.floor(i / 2) * 300 } : { n, cx: 192 + (i % 3) * 320, cy: 257 + Math.floor(i / 3) * 298 });
  }
  let pads = {};
  function goDrums() {
    newScreen("drums", "bg-drums", { fade: true });
    const fp = spr("floor-pulse", L.bw / 2, L.portrait ? 990 : 730, 1000, 150, content, "floorpulse");
    fp.style.opacity = 0;
    state.floor = fp;
    const under = el("div", "fxl"); // blooms + ripples sit behind the pads
    pads = {};
    drumPositions().forEach(({ n, cx, cy }) => {
      const c = PADC[n];
      const tile = spr(`pad-${n}`, cx, cy, 280, 282, content);
      const tileHit = img(`pad-${n}-hit`, tile, "over"); tileHit.style.opacity = 0;
      const bobBox = el("div", "spr bob", content); put(bobBox, cx, cy - 4, 236, 236);
      bobBox.style.animationDelay = (-(cx + cy) / 400) + "s";
      const sq = el("div", "sq", bobBox);
      const ch = img(`drum-${n}-idle`, sq);
      const label = spr(`pad-${n}-label`, cx, cy, 280, 290, content, "label"); label.style.display = S.labels ? "" : "none";
      pads[n] = { n, c, cx, cy, tile, tileHit, sq, ch, label, t: null };
      targets.push({ id: "pad-" + n, x: cx - 140, y: cy - 141, w: 280, h: 282, sound: () => AU && AU.drum(n), down: () => drumHit(n) });
    });
    fxLayer();
    content.insertBefore(under, content.firstChild.nextSibling);
    state.under = under;
    homeButton();
    const tg = spr("toggle-magic-beat-" + (state.magic ? "on" : "off"), L.portrait ? 690 : 936, L.portrait ? 62 : 56, 140, 90, content, "ui");
    targets.push({ id: "magic", x: (L.portrait ? 690 : 936) - 75, y: 4, w: 150, h: 110, down: () => {
      state.magic = !state.magic; setSrc(tg.img, "toggle-magic-beat-" + (state.magic ? "on" : "off"));
      play(tg, [{ transform: "scale(1)" }, { transform: "scale(.92)" }, { transform: "scale(1)" }], { duration: 200 });
      haptic(); state.magic ? startBeat() : stopBeat();
    } });
    if (state.magic) startBeat();
  }
  function drumHit(n, soft) {
    const p = pads[n]; if (!p) return;
    if (!soft) haptic();
    log("hit", { n });
    p.tileHit.getAnimations().forEach((a) => a.cancel());
    p.tileHit.animate([{ opacity: 0 }, { opacity: 1, offset: .08 }, { opacity: 1, offset: .5 }, { opacity: 0 }], { duration: 500, easing: "linear" });
    clearTimeout(p.t1); clearTimeout(p.t2);
    if (calm()) {
      setSrc(p.ch, `drum-${n}-hit`); p.t2 = setTimeout(() => setSrc(p.ch, `drum-${n}-idle`), 400);
      play(p.sq, [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1.03)", opacity: .85 }, { transform: "scale(1)", opacity: 1 }], { duration: 350 });
    } else {
      p.t1 = setTimeout(() => setSrc(p.ch, `drum-${n}-hit`), soft ? 0 : 30);
      p.t2 = setTimeout(() => setSrc(p.ch, `drum-${n}-idle`), 450);
      play(p.sq, HIT_FRAMES.map((f) => Object.assign({}, f)), { duration: 450, easing: "linear" });
    }
    const par = state.under;
    bloom(p.c, p.cx, p.cy, 420, soft ? .45 : .9, 500, par);
    const prev = fx; fx = par;
    ripple(p.c, p.cx, p.cy, 0, .4, 1.8, soft ? .4 : .75, 700);
    if (!soft) ripple(p.c, p.cx, p.cy, 90, .4, 2.2, .5, 610);
    fx = prev;
    if (!soft) sparkles(p.cx, p.cy);
  }

  // ---------- magic beat: frog, bird, elephant, bird at 60/72/84 BPM, 50 % volume; taps are never quantised
  let beat = null;
  function startBeat() {
    const au = ensureAudio(); if (!au) return;
    stopBeat();
    const pattern = ["frog", "bird", "elephant", "bird"];
    const spb = 60 / Math.min(84, S.tempo);
    beat = { next: actx.currentTime + .1, i: 0 };
    beat.timer = setInterval(() => {
      while (beat && beat.next < actx.currentTime + .12) {
        const n = pattern[beat.i % 4], when = beat.next;
        au.drum(n, { when, bus: "beat" });
        const ms = Math.max(0, (when - actx.currentTime) * 1000);
        setTimeout(() => { if (state.screen === "drums" && beat) { drumHit(n, true); pulseFloor(); } }, ms);
        beat.i++; beat.next += spb;
      }
    }, 25);
    log("beat-on", { bpm: Math.min(84, S.tempo) });
  }
  function stopBeat() { if (beat) { clearInterval(beat.timer); beat = null; log("beat-off"); } if (state.floor) state.floor.style.opacity = 0; }
  function pulseFloor() {
    if (!state.floor || calm()) return;
    state.floor.animate([{ opacity: .9 }, { opacity: .55 }], { duration: 600, easing: EASE.out, fill: "forwards" });
  }

  // ---------- SYNTH
  let keys = [];   // live key elements for synth / sing-along
  function buildKeys(kind, parent) {
    const slots = keySlots(kind);
    keys = slots.map((k) => {
      const box = el("div", "key", parent || content); put(box, k.cx, k.cy, k.w, k.h);
      box.style.transformOrigin = "50% 100%";
      const i = img(`key-${k.art}-${k.n}${lab()}`, box);
      return Object.assign({}, k, { box, im: i, down: 0 });
    });
    return keys;
  }
  function keyArt(k, down) { setSrc(k.im, `key-${k.art}-${k.n}${down ? "-down" : ""}${lab()}`); }
  function keyPress(k, opts) {
    opts = opts || {};
    k.down++;
    keyArt(k, true);
    k.box.querySelector("img").animate([{ transform: "translateY(-8px)" }, { transform: "translateY(0)" }], { duration: 50, easing: EASE.out });
    const scale = k.w / 112 > 1.5 ? 1.15 : 1;
    if (!opts.noBloom) bloom(NCOL[k.n], k.cx, k.top + Math.min(90, k.h / 2), Math.max(400, k.w * 1.4), opts.soft ? .45 : .7, 400);
    const prev = fx; fx = state.under || fx;
    ripple(NCOL[k.n], k.cx, k.top + 40, 0, .5, 1.3, .5, 600, .5);
    fx = prev;
    if (!opts.noBubble) bubble(k.n, k.cx + (opts.bubbleDx || 0), k.top, scale);
    if (opts.autoUp) later(() => keyRelease(k), opts.autoUp);
  }
  function keyRelease(k) {
    k.down = Math.max(0, k.down - 1);
    if (k.down) return;
    keyArt(k, false);
    const i = k.box.querySelector("img");
    if (calm()) return;
    i.animate([{ transform: "translateY(4px)" }, { transform: "translateY(-3px)", offset: .45 }, { transform: "translateY(1px)", offset: .75 }, { transform: "translateY(0)" }], { duration: 220, easing: EASE.out });
  }
  function goSynth() {
    newScreen("synth", L.portrait ? "bg-synth-portrait" : "bg-synth", { fade: true });
    const kind = synthKind();
    state.under = el("div", "fxl");
    homeButton();
    const P = L.portrait, showSlide = kind !== "big";
    if (P) spr("pip-idle", 384, 100, 120, 154, content, "bob pipsmall");
    buildKeys(kind);
    fxLayer();
    keys.forEach((k) => {
      targets.push({ id: "key-" + k.n, x: k.hit.x, y: k.hit.y, w: k.hit.w, h: k.hit.h,
        sound: (e, p) => { if (AU) p.voice = AU.note(k.n, { vel: .9 }); },
        down: (e, p) => { haptic(); keyPress(k); log("key", { n: k.n }); p.maxT = later(() => { if (p.voice) AU.noteOff(p.voice); p.voice = null; }, 2500); },
        up: (e, p) => { if (p.voice) AU.noteOff(p.voice); p.voice = null; keyRelease(k); } });
    });
    if (showSlide) {
      const SK = P ? "slideP" : "slide";   // portrait starts with the strip off (mockup), landscape on
      // slide strip: continuous glide C4 -> C5 (exponential), handle follows the finger 1:1
      const st = P ? { cx: 332, cy: 120, w: 420, h: 52 } : { cx: 512, cy: 235, w: 900, h: 110 };
      const hs = P ? 50 : 92;
      const strip = spr("slide-strip", st.cx, st.cy, st.w, st.h, content, "slide");
      const handle = spr("slide-handle", st.cx - st.w / 2 + hs * .55, st.cy, hs, hs, content, "slide");
      const x0 = st.cx - st.w / 2 + hs * .55, x1 = st.cx + st.w / 2 - hs * .55;
      const vis = () => { strip.style.display = handle.style.display = state[SK] ? "" : "none"; if (BB_ui.pipSmall) BB_ui.pipSmall.style.display = state[SK] && P ? "none" : ""; };
      BB_ui.pipSmall = P ? content.querySelector(".pipsmall") : null;
      let lastTrail = 0;
      const pos = (x) => { const cx = Math.max(x0, Math.min(x1, x)); handle.style.left = (cx - hs / 2) + "px"; return (cx - x0) / (x1 - x0); };
      const trail = (u, x) => {
        const now = performance.now(); if (now - lastTrail < 45) return; lastTrail = now;
        const col = NCOL[NOTES[Math.min(7, Math.floor(u * 8))]];
        fxOnce(`bloom-${col}`, Math.max(x0, Math.min(x1, x)), st.cy, hs * 1.6, hs * 1.6, [{ opacity: .35 + .35 * Math.random() }, { opacity: 0 }], 500, EASE.lin, state.under);
      };
      targets.push({ id: "slide", x: st.cx - st.w / 2, y: st.cy - Math.max(55, st.h / 2 + 10), w: st.w, h: Math.max(110, st.h + 20), active: () => state[SK],
        sound: (e, p, x) => { if (!AU) return; const u = pos(x); p.voice = AU.noteOn(261.63 * Math.pow(2, u), { vel: .8 }); slideVoice = p.voice; },
        down: (e, p, x) => { haptic(); handle.classList.add("grab"); trail(pos(x), x); log("slide"); },
        move: (e, p, x) => { const u = pos(x); if (AU && p.voice) AU.glide(p.voice, 261.63 * Math.pow(2, u)); trail(u, x); },
        up: (e, p) => { if (p.voice) AU.noteOff(p.voice); p.voice = null; slideVoice = null; handle.classList.remove("grab"); } });
      const tx = P ? 630 : 936, ty = P ? 62 : 56;
      const tg = spr("toggle-slide-" + (state[SK] ? "on" : "off"), tx, ty, 140, 90, content, "ui");
      targets.push({ id: "slide-toggle", x: tx - 75, y: 4, w: 150, h: 110, down: () => {
        state[SK] = !state[SK]; setSrc(tg.img, "toggle-slide-" + (state[SK] ? "on" : "off")); vis(); haptic();
        play(tg, [{ transform: "scale(1)" }, { transform: "scale(.92)" }, { transform: "scale(1)" }], { duration: 200 });
      } });
      vis();
    }
  }
  let slideVoice = null;
  function stopSlide() { if (slideVoice && AU) AU.noteOff(slideVoice); slideVoice = null; }

  // ---------- SING-ALONG: picker
  let preview = null;
  function stopPreview() { if (preview) { preview.forEach(clearTimeout); preview = null; } }
  function songNoteSound(step, unitMs, vel, roll) {
    if (!AU) return;
    const t0 = actx.currentTime;
    const gap = roll ? Math.min(unitMs, 160) : unitMs;
    step.notes.forEach((x) => {
      const len = step.notes.length > 1 ? Math.min(gap * .9, 220) : Math.min(step.dur * unitMs * .85, 900);
      AU.note(x.n, { when: t0 + (x.at * gap) / 1000, dur: len / 1000, vel });
    });
  }
  function goPicker(bounceId) {
    newScreen("picker", "bg-synth", { fade: true });
    const P = L.portrait;
    homeButton();
    const pip = spr("pip-idle", P ? 384 : 512, P ? 220 : 150, 150, 192, content, "bob");
    const cards = {};
    const pos = P ? { twinkle: [214, 600], row: [554, 600] } : { twinkle: [312, 470], row: [712, 470] };
    ["twinkle", "row"].forEach((id) => {
      const [cx, cy] = pos[id];
      const g = spr("glow-soft", cx, cy, 420, 420, content); g.style.opacity = 0; g.style.transition = "opacity .3s linear";
      const c = spr(id === "twinkle" ? "card-star" : "card-boat", cx, cy, 300, 380, content, id === bounceId ? "cardbounce" : "");
      cards[id] = { c, g };
      targets.push({ id: "card-" + id, x: cx - 150, y: cy - 190, w: 300, h: 380, down: () => {
        ensureAudio(); haptic();
        c.classList.remove("cardbounce");
        if (state.picker.sel === id) { log("start", { id }); return startSong(id); }
        state.picker.sel = id;
        for (const k in cards) { cards[k].g.style.opacity = k === id ? .9 : 0; cards[k].c.classList.toggle("lifted", k === id); }
        // gentle melody preview: first 4 taps
        stopPreview(); preview = [];
        const song = SONGS[id], u = song.unitMs.slow; let t = 0;
        song.steps.slice(0, 4).forEach((st) => { preview.push(setTimeout(() => songNoteSound(st, u, .5, true), t)); t += st.dur * u * (id === "row" ? 1 : .8); });
        log("preview", { id });
      } });
    });
    targets.push({ id: "pip-start", x: (P ? 384 : 512) - 80, y: (P ? 220 : 150) - 100, w: 160, h: 200, down: () => {
      ensureAudio(); play(pip, [{ transform: "translateY(0)" }, { transform: "translateY(-14px)" }, { transform: "translateY(0)" }], { duration: 400 });
      if (state.picker.sel) startSong(state.picker.sel);
    } });
    state.picker.sel = bounceId || null;
    if (bounceId) { cards[bounceId].g.style.opacity = .6; }
  }

  // ---------- SING-ALONG: play
  function startSong(id) {
    const song = SONGS[id];
    newScreen("sing", id === "twinkle" ? "scene-twinkle" : "scene-river", { fade: true });
    const P = L.portrait, bw = L.bw;
    const sc = { id, steps: song.steps, i: 0, unitMs: song.unitMs[S.speed] || song.unitMs.slow, lastTap: performance.now(), auto: false, nextAuto: 0, done: false, dead: false };
    state.song = sc;
    state.under = el("div", "fxl");
    if (id === "twinkle") {
      const big = { x: bw / 2, y: P ? 230 : 180 };
      spr("glow-soft", big.x, big.y + 10, 520, 520, content, "breathe-glow");
      sc.star = spr("star-big", big.x, big.y, 250, 250, content);
      sc.star.style.transform = "scale(.45)";
      // 6 phrase stars, lit one by one (pop-in order as in the mockup); unlit at 28 %
      const spots = P ? [[150, 120, 64], [620, 130, 70], [110, 330, 52], [660, 340, 56], [250, 420, 46], [520, 440, 50]]
                      : [[210, 150, 72], [820, 170, 80], [300, 270, 56], [730, 300, 62], [380, 90, 50], [650, 80, 58]];
      sc.phrase = spots.map(([x, y, w], i) => { const g = spr("glow-soft", x, y, w * 2.4, w * 2.4, content); g.style.opacity = 0; const s = spr(["star-twinkle-sun", "star-twinkle-cream", "star-twinkle-pink"][i % 3], x, y, w, w, content, "twinkle-slow"); s.style.opacity = .28; return { s, g }; });
      (P ? [[60, 200, 30], [720, 230, 30], [400, 360, 26]] : [[130, 60, 36], [960, 60, 36], [700, 220, 30], [440, 330, 30], [120, 320, 44], [910, 330, 46]]).forEach(([x, y, w]) => { const s = spr("star-twinkle-cream", x, y, w, w, content); s.style.opacity = .28; });
      sc.phraseN = 0;
    } else {
      sc.boatY = P ? 440 : 385;
      sc.wake = spr("ripple-blue", 0, sc.boatY + 75, 300, 300, content, "wake");
      const bob = el("div", "spr boatbob", content); put(bob, bw * .08 + 150, sc.boatY, 300, 244);
      sc.boatBox = bob;
      sc.boat = img("boat-a", bob); sc.boatFrame = 0;
      const placeBoat = (u, animate) => {
        const x = bw * (.08 + .72 * u);
        const fr = [{ left: bob.style.left }, { left: (x - 150) + "px" }];
        if (animate && !calm()) { bob.animate(fr, { duration: 350, easing: EASE.out }); }
        bob.style.left = (x - 150) + "px";
        sc.wake.style.left = (x - 150 - 90) + "px";
      };
      sc.placeBoat = placeBoat; placeBoat(0, false);
    }
    homeButton();
    buildKeys(singKind());
    fxLayer();
    // glow (behind the next key) + tap ring + Pip pointing
    sc.glow = spr("glow-soft", 0, 0, 330, 330, state.under, "glowpulse");
    sc.bloom = spr("bloom-coral", 0, 0, 400, 400, state.under, "glowpulse");
    sc.ring = spr("tap-ring", 0, 0, 120, 120, content, "tapring");
    sc.pipW = P ? 130 : 160; sc.pipH = sc.pipW * 256 / 200;
    sc.pip = spr("pip-point", 0, 0, sc.pipW, sc.pipH, content, "pipglide");
    sc.pipInner = sc.pip.img; sc.pipInner.classList.add("hover");
    // any tap anywhere (except the home button) moves the song on and plays the correct note
    keys.forEach((k) => targets.push({ id: "skey-" + k.n, x: k.hit.x, y: k.hit.y, w: k.hit.w, h: k.hit.h,
      sound: () => singSound(k), down: (e, p) => singTap(k, p), up: (e, p) => { if (p.k) keyRelease(p.k); } }));
    targets.unshift({ id: "scene", x: -L.ox, y: -L.oy, w: L.W, h: L.H, sound: () => singSound(null), down: (e, p) => singTap(null, p) });
    showNext(true);
    sc.tick = setInterval(() => autoTick(sc), 25);
    timers.push(sc.tick); // cleared by clearTimers (clearTimeout works on interval ids too)
    log("song", { id, steps: sc.steps.length, unitMs: sc.unitMs });
  }
  function singSound(k) {
    const sc = state.song; if (!sc || sc.done) return;
    const step = sc.steps[sc.i];
    songNoteSound(step, sc.unitMs, .9, true);
    sc.soundedAt = sc.i;
  }
  function singTap(k, p) {
    const sc = state.song; if (!sc || sc.done) return;
    if (sc.soundedAt !== sc.i) singSound(k);       // (sound normally already fired in the fast path)
    sc.lastTap = performance.now(); sc.auto = false;
    haptic();
    advance(sc, k, false);
    if (k) { p.k = k; }
  }
  function advance(sc, tappedKey, isAuto) {
    const step = sc.steps[sc.i];
    const target = keys.find((k) => k.n === step.key);
    const match = tappedKey && tappedKey.n === step.key;
    if (tappedKey) keyPress(tappedKey, { noBubble: true });
    if (!tappedKey || !match) keyPress(target, { soft: isAuto, noBubble: true, autoUp: 260 });
    bubble(step.key, target.cx, target.top, target.w > 150 ? 1.1 : .8);
    if (match) bloom(NCOL[step.key], target.cx, target.top + 60, 520, .8, 600, state.under);   // small extra "yay"
    log("step", { i: sc.i, key: step.key, notes: step.notes.map((x) => x.n).join(""), dur: step.dur, rest: step.rest || 0, tapped: tappedKey ? tappedKey.n : null, match: !!match, auto: !!isAuto });
    sc.i++;
    const u = sc.i / sc.steps.length;
    if (sc.id === "twinkle") {
      sc.star.animate([{ transform: getComputedStyle(sc.star).transform }, { transform: `scale(${(.45 + .55 * u) * 1.06})`, offset: .6 }, { transform: `scale(${.45 + .55 * u})` }], { duration: calm() ? 200 : 320, easing: EASE.out, fill: "forwards" });
      sc.star.style.transform = `scale(${.45 + .55 * u})`;
      if (step.phraseEnd && sc.phrase[sc.phraseN]) {
        const ph = sc.phrase[sc.phraseN++];
        ph.s.style.opacity = 1; ph.g.style.opacity = .45;
        ph.s.animate([{ transform: "scale(0)", opacity: .28 }, { transform: "scale(1)", opacity: 1 }], { duration: 400, easing: calm() ? EASE.out : EASE.outBack });
      }
    } else {
      sc.boatFrame ^= 1; setSrc(sc.boat, sc.boatFrame ? "boat-b" : "boat-a");
      if (!calm()) sc.boat.animate([{ transform: "scale(1,1)" }, { transform: "scale(1.04,.96)" }, { transform: "scale(1,1)" }], { duration: 120 });
      sc.placeBoat(u, true);
    }
    if (sc.i >= sc.steps.length) {
      sc.done = true;
      hideNext(sc);
      const tail = Math.min(1600, Math.max(700, step.dur * sc.unitMs));
      later(() => celebrate(sc.id), tail);
      log("song-end", { id: sc.id });
    } else showNext(false);
  }
  function showNext(first) {
    const sc = state.song; if (!sc) return;
    const n = sc.steps[sc.i].key;
    keys.forEach((k) => k.box.classList.toggle("next", S.help && k.n === n));
    const k = keys.find((x) => x.n === n);
    const vis = S.help ? "" : "none";
    sc.glow.style.display = sc.bloom.style.display = sc.ring.style.display = sc.pip.style.display = vis;
    put(sc.glow, k.cx, k.top + 90, 330, 330);
    put(sc.bloom, k.cx, k.top + 90, 400, 400);
    setSrc(sc.bloom.img, "bloom-" + NCOL[n]);
    put(sc.ring, k.cx, k.top + Math.min(50, k.h * .25), 120, 120);
    // Pip glides above the next key (400 ms ease-in-out); fingertip hotspot ~ (167, 218) in the 200x256 art
    const tipX = 167 / 200 * sc.pipW, tipY = (218 + 14) / 256 * sc.pipH;
    const rowTop = L.portrait ? Math.min(...keys.map((x) => x.top)) : k.top;   // portrait: Pip stays above the top row, over the right column
    const px = k.cx - tipX + sc.pipW / 2, py = rowTop - (L.portrait ? 26 : 50) - tipY + sc.pipH / 2;
    const left = (px - sc.pipW / 2) + "px", top = (py - sc.pipH / 2) + "px";
    if (!first && !calm()) sc.pip.animate([{ left: sc.pip.style.left, top: sc.pip.style.top }, { left, top }], { duration: 400, easing: EASE.inOut });
    sc.pip.style.left = left; sc.pip.style.top = top; sc.pip.style.width = sc.pipW + "px"; sc.pip.style.height = sc.pipH + "px";
    BB_ui.next = { n, i: sc.i };
  }
  function hideNext(sc) { keys.forEach((k) => k.box.classList.remove("next")); [sc.glow, sc.bloom, sc.ring].forEach((e) => (e.style.display = "none")); }
  // auto-advance: no tap for S.idle seconds -> the song plays the next note itself (soft) and then keeps playing on at the
  // song's tempo (rests included) until Liam taps again. The song never stalls.
  function autoTick(sc) {
    if (sc.dead || sc.done || panelOpen || !(S.idle > 0)) return;
    const now = performance.now();
    if (!sc.auto) {
      if (now - sc.lastTap >= S.idle * 1000) { sc.auto = true; autoStep(sc, now); }
    } else if (now >= sc.nextAuto) autoStep(sc, now);
  }
  function autoStep(sc, now) {
    const step = sc.steps[sc.i];
    songNoteSound(step, sc.unitMs, .55, false);
    sc.soundedAt = sc.i;
    sc.nextAuto = now + step.dur * sc.unitMs;
    advance(sc, null, true);
  }

  // ---------- CELEBRATION (3.5 s, then the picker with the other song's card bouncing)
  function celebrate(id) {
    newScreen("celebrate", "bg-celebration", { fade: true });
    const P = L.portrait, bw = L.bw, cx = bw / 2;
    spr("glow-soft", cx, P ? 420 : 330, 720, 720, content, "breathe-slow");
    const r1 = spr("ripple-sun", cx, P ? 450 : 360, 300, 300, content, "slowring");
    const r2 = spr("ripple-pink", cx, P ? 450 : 360, 300, 300, content, "slowring"); r2.style.animationDelay = "-.75s";
    const star = spr("star-big", cx, P ? 150 : 120, 210, 210, content);
    star.animate([{ transform: "scale(0)" }, { transform: "scale(1)" }], { duration: 500, easing: calm() ? EASE.out : EASE.outBack, fill: "both" });
    const pip = spr("pip-cheer", cx, P ? 470 : 410, P ? 250 : 280, P ? 320 : 359, content, calm() ? "" : "cheer");
    const pos = P ? [[90, 0], [210, -26], [330, 0], [450, -20], [570, 0], [690, -30]].map(([x, d]) => [x, 880 + d]) : [[110, 0], [270, -26], [430, 0], [594, -20], [754, 0], [914, -30]].map(([x, d]) => [x, 660 + d]);
    const sz = P ? 140 : 190;
    CHARS.forEach((n, i) => {
      const d = spr(`drum-${n}-hit`, pos[i][0], pos[i][1], sz, sz, content, calm() ? "" : "hopin");
      d.style.animationDelay = (i * 120) + "ms";
      if (calm()) d.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: i * 120, fill: "both" });
    });
    if (!calm()) {
      const conf = ["confetti-1-coral", "confetti-2-sun", "confetti-3-mint", "confetti-4-lavender", "confetti-5-pink"];
      for (let i = 0; i < 34; i++) {
        const x = Math.random() * bw, w = [22, 28, 34, 40][i % 4], dur = 4000 + Math.random() * 2000, drift = (Math.random() - .5) * 60;
        const c = spr(conf[i % 5], x, -40, w, w, content, "confetti");
        c.animate([{ transform: `translate(0,0) rotate(0)` }, { transform: `translate(${drift}px,${(L.bh + 80) * .5}px) rotate(90deg)` }, { transform: `translate(${-drift}px,${L.bh + 80}px) rotate(180deg)` }], { duration: dur, delay: -Math.random() * 2500, easing: "linear", fill: "both" });
      }
    }
    homeButton();
    // soft fanfare: C E G C' then the band
    const au = ensureAudio();
    if (au) {
      const t = actx.currentTime + .05;
      ["C", "E", "G", "C2"].forEach((n, i) => au.note(n, { when: t + i * .18, dur: i === 3 ? .7 : .2, vel: .6 }));
      ["elephant", "bird", "frog", "bird", "elephant", "bear"].forEach((n, i) => au.drum(n, { when: t + .9 + i * .25, vel: .5 }));
    }
    log("celebrate", { id });
    later(() => goPicker(id === "twinkle" ? "row" : "twinkle"), 3500);
  }

  // ---------------------------------------------------------------- input: one pointerdown handler, sound first
  const ptrs = new Map();
  function toDesign(e) { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / L.s - L.ox, y: (e.clientY - r.top) / L.s - L.oy }; }
  function findTarget(x, y) {
    for (let i = targets.length - 1; i >= 0; i--) { const t = targets[i]; if (t.active && !t.active()) continue; if (x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h) return t; }
    return null;
  }
  stage.addEventListener("pointerdown", (e) => {
    const t0 = performance.now();
    if (panelOpen) return;
    ensureAudio();
    const { x, y } = toDesign(e);
    const t = findTarget(x, y);
    if (!t) return;
    e.preventDefault();
    const p = { id: e.pointerId, t, x0: x, y0: y };
    let ctxT = null;
    if (t.sound) { t.sound(e, p, x, y); ctxT = performance.now(); }
    if (ctxT != null && actx) {
      lat.samples.push({ target: t.id, inputToHandler: +(t0 - e.timeStamp).toFixed(2), handlerToStart: +(ctxT - t0).toFixed(2),
        baseLatency: actx.baseLatency || 0, outputLatency: actx.outputLatency || 0, state: actx.state });
      if (lat.samples.length > 200) lat.samples.shift();
    }
    ptrs.set(e.pointerId, p);
    try { stage.setPointerCapture(e.pointerId); } catch (er) {}
    t.down(e, p, x, y);
  });
  stage.addEventListener("pointermove", (e) => { const p = ptrs.get(e.pointerId); if (p && p.t.move) { const { x, y } = toDesign(e); p.t.move(e, p, x, y); } });
  const end = (e) => { const p = ptrs.get(e.pointerId); if (!p) return; ptrs.delete(e.pointerId); if (p.t.up) p.t.up(e, p); };
  stage.addEventListener("pointerup", end); stage.addEventListener("pointercancel", end);
  stage.addEventListener("contextmenu", (e) => e.preventDefault());

  // ---------------------------------------------------------------- parent panel
  let panelOpen = false;
  const panel = document.getElementById("panel");
  function openPanel() {
    panelOpen = true;
    ptrs.forEach((p) => p.t.up && p.t.up({}, p)); ptrs.clear();
    syncPanel();
    panel.classList.add("open"); requestAnimationFrame(() => panel.classList.add("show"));
  }
  function closePanel() { panel.classList.remove("show"); panelOpen = false; setTimeout(() => panel.classList.remove("open"), 200); }
  function syncPanel() {
    panel.querySelectorAll("[data-k]").forEach((c) => {
      const k = c.dataset.k;
      if (c.type === "range") c.value = S[k];
      else if (c.dataset.v != null) c.classList.toggle("on", String(S[k]) === c.dataset.v);
      else { c.classList.toggle("on", !!S[k]); if (c.classList.contains("tg")) c.textContent = S[k] ? "On" : "Off"; }
    });
  }
  function applySetting(k) {
    save();
    if (AU) { if (k === "sound") AU.setSound(S.sound); if (k === "volume") AU.setVolume(S.volume); if (k === "soften") AU.setSoften(S.soften); }
    if (k === "labels" || k === "layout" || k === "help" || k === "calm") rebuild();
    if (k === "tempo" && beat) startBeat();
    if (k === "session") resetSession();
    log("setting", { k, v: S[k] });
  }
  panel.addEventListener("click", (e) => {
    const c = e.target.closest("[data-k],[data-act]"); if (!c) return;
    if (c.dataset.act === "close") return closePanel();
    if (c.dataset.act === "scale") return playScale();
    if (c.type === "range") return;
    const k = c.dataset.k;
    if (c.dataset.v != null) { const v = c.dataset.v; S[k] = typeof DEF[k] === "number" ? +v : v; }
    else S[k] = !S[k];
    syncPanel(); applySetting(k);
  });
  panel.addEventListener("input", (e) => { const c = e.target; if (c.type === "range") { S[c.dataset.k] = +c.value; applySetting(c.dataset.k); } });
  panel.addEventListener("pointerdown", () => ensureAudio(), { capture: true });
  function playScale() {
    const au = ensureAudio(); if (!au) return;
    const t = actx.currentTime + .05;
    NOTES.forEach((n, i) => au.note(n, { when: t + i * .32, dur: .26, vel: .9 }));
  }
  // relabel / relayout the current screen in place (labels toggle swaps to the unlabelled assets)
  function rebuild() {
    const s = state.screen;
    if (s === "drums") { Object.values(pads).forEach((p) => (p.label.style.display = S.labels ? "" : "none")); return; }
    if (s === "synth" && (!keys.length || keys[0].art !== synthKind())) return goSynth();
    if (s === "synth" || s === "sing") { keys.forEach((k) => keyArt(k, k.down > 0)); if (s === "sing" && state.song && !state.song.done) showNext(true); }
  }

  // ---------------------------------------------------------------- first-launch volume check (grown-up)
  const calib = document.getElementById("calib");
  function maybeCalib() {
    let done = false; try { done = localStorage.getItem("bb.calibrated") === "1"; } catch (e) {}
    if (DEV && qs.get("calib") === "0") done = true;
    if (done) return;
    calib.classList.add("open");
    calib.querySelector("[data-act=scale]").addEventListener("click", playScale);
    const r = calib.querySelector("input[type=range]"); r.value = S.volume;
    r.addEventListener("input", () => { S.volume = +r.value; save(); if (AU) AU.setVolume(S.volume); });
    calib.querySelector("[data-act=ok]").addEventListener("click", () => { try { localStorage.setItem("bb.calibrated", "1"); } catch (e) {} calib.classList.remove("open"); });
  }

  // ---------------------------------------------------------------- session timer (Pip gets sleepy, gentle 20 s dim, back to Home)
  const dim = document.getElementById("dim");
  let sessionT = null;
  function resetSession() {
    clearTimeout(sessionT);
    if (S.session > 0) sessionT = setTimeout(sleepy, S.session * 60000 * (DEV && qs.has("sessionScale") ? +qs.get("sessionScale") : 1));
  }
  function sleepy() {
    log("sleepy");
    dim.classList.add("on");
    const a = dim.animate([{ opacity: 0 }, { opacity: .6 }], { duration: 20000, easing: "linear", fill: "forwards" });
    a.onfinish = () => { goHome(); dim.animate([{ opacity: .6 }, { opacity: 0 }], { duration: 1500, fill: "forwards" }).onfinish = () => { dim.classList.remove("on"); a.cancel(); }; resetSession(); };
  }

  // ---------------------------------------------------------------- boot
  function preload() {
    const names = new Set();
    ["bg-home", "bg-drums", "bg-synth", "bg-synth-portrait", "bg-celebration", "scene-twinkle", "scene-river", "door-drums", "door-synth", "door-sing",
      "btn-home", "pip-idle", "pip-point", "pip-cheer", "pip-wave", "boat-a", "boat-b", "glow-soft", "tap-ring", "floor-pulse", "star-big",
      "star-twinkle-sun", "star-twinkle-cream", "star-twinkle-pink", "slide-strip", "slide-handle", "card-star", "card-boat",
      "toggle-magic-beat-on", "toggle-magic-beat-off", "toggle-slide-on", "toggle-slide-off"].forEach((n) => names.add(n));
    CHARS.forEach((n) => ["drum-" + n + "-idle", "drum-" + n + "-hit", "pad-" + n, "pad-" + n + "-hit", "pad-" + n + "-label"].forEach((x) => names.add(x)));
    ["coral", "orange", "sun", "mint", "teal", "blue", "violet", "pink"].forEach((c) => { names.add("ripple-" + c); names.add("bloom-" + c); names.add("note-bubble-" + c); });
    for (let i = 1; i <= 5; i++) names.add(["confetti-1-coral", "confetti-2-sun", "confetti-3-mint", "confetti-4-lavender", "confetti-5-pink"][i - 1]);
    NOTES.forEach((n) => { names.add("note-bubble-" + n + "-label"); ["tall", "short", "wide", "big"].forEach((k) => ["", "-down"].forEach((d) => ["", "-label"].forEach((l) => names.add(`key-${k}-${n}${d}${l}`)))); });
    return Promise.all([...names].map((n) => { const i = new Image(); i.src = A + n + ".svg"; return (i.decode ? i.decode() : Promise.resolve()).catch(() => {}); }));
  }
  let lastOrient = null, rz = 0;
  addEventListener("resize", () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => {
    const was = L && L.portrait; applyLayout();
    if (L.portrait !== was) { const s = state.screen; if (s === "drums") goDrums(); else if (s === "synth") goSynth(); else if (s === "picker") goPicker(); else if (s === "sing" && state.song) { const id = state.song.id; startSong(id); } else goHome(); }
    else { const c = screenEl && screenEl.querySelector(".content"); if (c) { c.style.left = L.ox + "px"; c.style.top = L.oy + "px"; } }
  }); });

  applyLayout();
  preload().then(() => {
    goHome();
    stage.classList.add("ready");
    maybeCalib();
    resetSession();
  });

  // ---------------------------------------------------------------- test hooks (?dev=1 only)
  if (DEV) window.BB = { S, SONGS, state, lat, keys: () => keys, targets: () => targets, get L() { return L; }, get panelOpen() { return panelOpen; },
    get actx() { return actx; }, get AU() { return AU; }, goHome, goDrums, goSynth, goPicker, startSong, celebrate, openPanel, closePanel, findTarget, keySlots, HOLD_MS, ui: BB_ui };
})();
