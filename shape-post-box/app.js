/* Shape Post Box — toddler drag-and-match PWA for Liam. No text, tap and drag only,
 * visual feedback first. Built from Remy's design spec (shape-post-box/SPEC.md). */
(function () {
  "use strict";

  // ---------- flags & settings ----------
  const FLAGS = Object.assign({ sound: false, haptics: true, parentGate: true, level2: false, hint: true }, window.SPB_FLAGS || {});
  const qs = new URLSearchParams(location.search);
  if (qs.get("dev") === "1") {
    ["sound", "haptics", "parentGate", "level2", "hint"].forEach((k) => {
      if (qs.has(k)) FLAGS[k] = qs.get(k) === "1";
    });
  }
  const SETTINGS_KEY = "spb.settings";
  const settings = { sound: !!FLAGS.sound, haptics: !!FLAGS.haptics, level2: !!FLAGS.level2, hint: !!FLAGS.hint };
  if (FLAGS.parentGate) {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
      for (const k of Object.keys(settings)) if (typeof saved[k] === "boolean") settings[k] = saved[k];
    } catch (e) {}
  }
  function saveSettings() {
    if (!FLAGS.parentGate) return;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {}
  }
  const reduced = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- easing ----------
  function bezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const X = (t) => ((ax * t + bx) * t + cx) * t, Y = (t) => ((ay * t + by) * t + cy) * t;
    const dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
    return (x) => {
      if (x <= 0) return 0; if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 8; i++) { const e = X(t) - x; if (Math.abs(e) < 1e-5) break; const d = dX(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
      let lo = 0, hi = 1;
      if (t < 0 || t > 1) { t = x; while (lo < hi) { const v = X(t); if (Math.abs(v - x) < 1e-5) break; if (x > v) lo = t; else hi = t; t = (hi - lo) / 2 + lo; if (hi - lo < 1e-6) break; } }
      return Y(t);
    };
  }
  const E = {
    lin: (t) => t,
    outCubic: bezier(.33, 1, .68, 1),
    inOutCubic: bezier(.65, 0, .35, 1),
    outBack: bezier(.34, 1.56, .64, 1),
    inBack: bezier(.36, 0, .66, -.56),
    outQuad: bezier(.5, 1, .89, 1),
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);

  // A cancellable tween: resolves true when finished, false when its owner's generation moved on.
  function tween(owner, gen, dur, ease, fn) {
    return new Promise((res) => {
      const t0 = performance.now();
      (function frame(now) {
        if (owner.gen !== gen) return res(false);
        const u = dur <= 0 ? 1 : clamp((now - t0) / dur, 0, 1);
        fn(ease(u), u);
        if (u >= 1) return res(true);
        requestAnimationFrame(frame);
      })(t0);
    });
  }
  const wait = (owner, gen, ms) => new Promise((res) => setTimeout(() => res(owner.gen === gen), ms));

  // ---------- assets ----------
  const A = "assets/";
  const SHAPES_ALL = ["circle", "square", "triangle", "star", "heart"];
  const CONF = ["confetti-1-coral", "confetti-2-sun", "confetti-3-mint", "confetti-4-lavender", "confetti-5-pink"];
  const SOUND_EVENTS = ["sfx_pickup", "sfx_hole_near", "sfx_drop_circle", "sfx_drop_square", "sfx_drop_triangle",
    "sfx_drop_star", "sfx_drop_heart", "sfx_wrong", "sfx_lid_pop", "sfx_confetti"];

  function img(src, cls) { const i = new Image(); i.src = A + src + ".svg"; i.draggable = false; i.alt = ""; if (cls) i.className = cls; return i; }
  function px(el, x, y, w, h) {
    el.style.left = x + "px"; el.style.top = y + "px";
    if (w != null) { el.style.width = w + "px"; el.style.height = h + "px"; }
  }

  // ---------- sound (hooks; synthesised, soft, off unless the parent turns it on) ----------
  const NOTES = {
    sfx_pickup: [[392, 0, .07]],
    sfx_hole_near: [[523, 0, .12]],
    sfx_drop_circle: [[262, 0, .11], [330, .1, .11], [392, .2, .2]],
    sfx_drop_square: [[330, 0, .11], [392, .1, .11], [494, .2, .2]],
    sfx_drop_triangle: [[392, 0, .11], [494, .1, .11], [587, .2, .2]],
    sfx_drop_star: [[440, 0, .11], [523, .1, .11], [659, .2, .2]],
    sfx_drop_heart: [[494, 0, .11], [587, .1, .11], [740, .2, .2]],
    sfx_wrong: [],                       // silent by design
    sfx_lid_pop: [[392, 0, .16], [494, .12, .16], [587, .24, .16], [784, .36, .3]],
    sfx_confetti: [[659, 0, .1]],
  };
  let actx = null;
  function unlockAudio() {
    if (!settings.sound || actx) return;
    try { const C = window.AudioContext || window.webkitAudioContext; if (C) actx = new C(); } catch (e) {}
    if (actx && actx.state === "suspended") actx.resume();
  }
  function sfx(name) {
    log.push(name);
    if (!settings.sound) return;
    unlockAudio();
    if (!actx) return;
    const notes = NOTES[name] || [];
    const t0 = actx.currentTime + .01;
    notes.forEach(([f, off, len]) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = "sine"; o.frequency.value = f;
      const peak = name === "sfx_confetti" || name === "sfx_hole_near" || name === "sfx_pickup" ? .12 : .3; // capped well under 0.5
      g.gain.setValueAtTime(0.0001, t0 + off);
      g.gain.exponentialRampToValueAtTime(peak, t0 + off + .02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + Math.min(len + .15, .4));
      o.connect(g); g.connect(actx.destination);
      o.start(t0 + off); o.stop(t0 + off + Math.min(len + .2, .45));
    });
  }
  // ---------- haptics ----------
  let lastVib = 0;
  function buzz(pattern, name) {
    log.push("vib:" + name);
    if (!settings.haptics || !navigator.vibrate) return;
    const now = performance.now();
    if (now - lastVib < 120) return;
    lastVib = now;
    try { navigator.vibrate(pattern); } catch (e) {}
  }
  const log = []; // event log (used by tests)

  // ---------- layout ----------
  const vp = document.getElementById("vp"), stage = document.getElementById("stage");
  let L = null, K = 1, portrait = false;
  function makeLayout(p) {
    const k = p ? .86 : 1, W = p ? 768 : 1024, H = p ? 1024 : 768;
    const bx = p ? 14 : 82, by = p ? 120 : 0;
    const holeCx = [0, 1, 2].map((i) => bx + (190 + 240 * i) * k);
    return {
      portrait: p, k, W, H, bx, by, boxW: 860 * k, boxH: 530 * k,
      holeCx, holeCy: by + 320 * k, holeSize: 240 * k,
      slotX: [W / 2 - 240 * k, W / 2, W / 2 + 240 * k], slotY: p ? 805 : 645, size: 200 * k,
      pivot: { x: bx + 430 * k, y: by + 480 * k },
    };
  }

  // ---------- scene elements ----------
  let bgEl, boxgroup, bodyImgs = {}, lidEl, holeEls = [], slotShadows = [], shapesLayer, handEl, ringEl, confettiEl;
  function buildScene() {
    bgEl = img("bg-landscape", ""); bgEl.id = "bg";
    stage.appendChild(bgEl);
    boxgroup = document.createElement("div"); boxgroup.id = "boxgroup";
    ["idle", "happy", "open"].forEach((m) => { const i = img("post-box-body-" + m); i.style.opacity = m === "idle" ? 1 : 0; bodyImgs[m] = i; boxgroup.appendChild(i); });
    for (let i = 0; i < 3; i++) {
      const h = document.createElement("div"); h.className = "hole";
      const halo = document.createElement("div"); halo.className = "halo"; halo.style.position = "absolute"; halo.appendChild(img("glow-halo"));
      const base = img("hole-circle", "base"), done = img("hole-circle-done", "done");
      const pop = document.createElement("div"); pop.className = "pop"; pop.style.position = "absolute"; pop.appendChild(img("glow-halo"));
      h.append(halo, base, done, pop);
      boxgroup.appendChild(h); holeEls.push({ root: h, halo, base, done, pop });
    }
    lidEl = img("post-box-lid", "lid"); boxgroup.appendChild(lidEl);
    stage.appendChild(boxgroup);
    for (let i = 0; i < 3; i++) { const s = img("shape-shadow", "sshadow"); s.style.position = "absolute"; slotShadows.push(s); stage.appendChild(s); }
    shapesLayer = document.createElement("div"); stage.appendChild(shapesLayer);
    handEl = img("hand-hint"); handEl.id = "hand"; ringEl = img("tap-ring"); ringEl.id = "tapring";
    stage.append(handEl, ringEl);
    confettiEl = document.createElement("div"); confettiEl.id = "confetti"; stage.appendChild(confettiEl);
  }

  let boxRot = 0, boxSY = 1, lidY = 0, lidRot = 0;
  function renderBox() {
    boxgroup.style.transform = `rotate(${boxRot}deg) scale(1,${boxSY})`;
    lidEl.style.transform = `translate(0,${lidY}px) rotate(${lidRot}deg)`;
  }
  function holeCenter(i, rotate) {
    const c = { x: L.holeCx[i], y: L.holeCy };
    if (!rotate || !boxRot) return c;
    const r = boxRot * Math.PI / 180, dx = c.x - L.pivot.x, dy = c.y - L.pivot.y;
    return { x: L.pivot.x + dx * Math.cos(r) - dy * Math.sin(r), y: L.pivot.y + dx * Math.sin(r) + dy * Math.cos(r) };
  }

  function applyLayout() {
    const vw = innerWidth, vh = innerHeight;
    const p = vh > vw;
    if (!L || L.portrait !== p) {
      L = makeLayout(p); portrait = p;
      bgEl.src = A + (p ? "bg-portrait" : "bg-landscape") + ".svg";
    }
    K = Math.min(vw / L.W, vh / L.H);
    stage.style.width = L.W + "px"; stage.style.height = L.H + "px";
    stage.style.left = (vw - L.W * K) / 2 + "px"; stage.style.top = (vh - L.H * K) / 2 + "px";
    stage.style.transform = `scale(${K})`;
    px(bgEl, 0, 0, L.W, L.H);
    px(boxgroup, L.bx, L.by, L.boxW, L.boxH);
    boxgroup.style.transformOrigin = `${430 * L.k}px ${480 * L.k}px`;
    Object.values(bodyImgs).forEach((i) => px(i, 0, 0, L.boxW, L.boxH));
    px(lidEl, 0, 76 * L.k - L.by + L.by - 0, 860 * L.k, 84 * L.k); // lid top at box y=-4 => page y = by + 76k
    lidEl.style.top = 76 * L.k + "px"; lidEl.style.left = "0px";
    lidEl.style.transformOrigin = "50% 50%";
    holeEls.forEach((h, i) => {
      const lx = L.holeCx[i] - L.bx - L.holeSize / 2, ly = L.holeCy - L.by - L.holeSize / 2;
      px(h.root, lx, ly, L.holeSize, L.holeSize);
      const hs = 340 * L.k, off = (L.holeSize - hs) / 2;
      [h.halo, h.pop].forEach((w) => { px(w, off, off, hs, hs); w.firstChild.style.width = hs + "px"; w.firstChild.style.height = hs + "px"; w.firstChild.style.left = "0"; w.firstChild.style.top = "0"; });
      px(h.base, 0, 0, L.holeSize, L.holeSize); px(h.done, 0, 0, L.holeSize, L.holeSize);
    });
    slotShadows.forEach((s, i) => px(s, L.slotX[i] - 110 * L.k, L.slotY + 92 * L.k - 30 * L.k, 220 * L.k, 60 * L.k));
    px(handEl, 0, 0, 128 * L.k, 160 * L.k); px(ringEl, 0, 0, 120 * L.k, 120 * L.k);
    renderBox();
    if (round) round.shapes.forEach((s) => { s.el.style.width = s.sh.style.width = L.size + "px"; s.el.style.height = L.size + "px"; sizeShadow(s); if (!s.anim) { homeShape(s); } renderShape(s); });
    syncSlotShadows();
  }

  // ---------- shapes ----------
  let round = null; // {n, set:[names], shapes:[...], placed, busy}
  let roundCount = 0;
  function makeShape(name, holeIdx, slot) {
    const el = document.createElement("div"); el.className = "shape idle";
    el.style.setProperty("--d", slot * 400 + "ms");
    el.style.width = el.style.height = L.size + "px";
    const i = img("shape-" + name); i.style.width = i.style.height = "100%"; el.appendChild(i);
    const sh = img("shape-shadow", "sshadow"); sh.style.position = "absolute"; sh.style.opacity = 0; sh.style.zIndex = 0;
    const s = { name, holeIdx, slot, el, sh, x: 0, y: 0, sc: 1, sx: 1, sy: 1, rot: 0, op: 1, clip: 0, lift: 0, mag: 0, placed: false, gen: 0, anim: false, held: false };
    shapesLayer.append(sh, el);
    sizeShadow(s); homeShape(s); renderShape(s);
    return s;
  }
  function sizeShadow(s) { s.sh.style.width = 220 * L.k + "px"; s.sh.style.height = 60 * L.k + "px"; }
  function homeShape(s) { s.x = L.slotX[s.slot]; s.y = L.slotY; s.sc = 1; s.sx = s.sy = 1; s.rot = 0; s.lift = 0; s.clip = 0; }
  function renderShape(s) {
    const sz = L.size;
    s.el.style.transform = `translate(${s.x - sz / 2}px,${s.y - sz / 2}px) rotate(${s.rot}deg) scale(${s.sx * s.sc},${s.sy * s.sc})`;
    s.el.style.opacity = s.op;
    s.el.style.clipPath = s.clip > 0 ? `inset(0 0 ${s.clip}% 0)` : "";
    // flying shadow (follows the shape while it is lifted)
    const lf = s.lift;
    if (lf <= 0.001 || s.placed) { s.sh.style.opacity = 0; }
    else {
      const sw = 220 * L.k * (1 + .15 * lf), shh = 60 * L.k * (1 + .15 * lf);
      s.sh.style.width = sw + "px"; s.sh.style.height = shh + "px";
      s.sh.style.transform = `translate(${s.x + 14 * L.k * lf - sw / 2}px,${s.y + (92 + 38 * lf) * L.k - shh / 2}px)`;
      s.sh.style.left = "0px"; s.sh.style.top = "0px";
      s.sh.style.opacity = lerp(.9, .6, lf) * Math.min(1, lf * 6) * s.op;
    }
  }
  function syncSlotShadows() {
    if (!round) return;
    for (let slot = 0; slot < 3; slot++) {
      const s = round.shapes.find((q) => q.slot === slot);
      const home = s && !s.placed && s.lift < .02 && !s.anim && !s.held && Math.abs(s.x - L.slotX[slot]) < 2;
      slotShadows[slot].style.opacity = home ? .9 : .35;
    }
  }

  function derange() {
    return Math.random() < .5 ? [1, 2, 0] : [2, 0, 1]; // slot of the shape for hole 0,1,2 (never its own index)
  }
  function pickSet(n) {
    if (!settings.level2) return ["circle", "square", "triangle"];
    const starts = [[0, 1, 2], [3, 4, 0], [1, 2, 3], [4, 0, 1], [2, 3, 4]][n % 5];
    return starts.slice().sort((a, b) => a - b).map((i) => SHAPES_ALL[i]); // fixed hole order, rotating subset
  }
  function setHoleArt(i, name, doneVisible) {
    const h = holeEls[i];
    h.base.src = A + "hole-" + name + ".svg"; h.done.src = A + "hole-" + name + "-done.svg";
    h.done.style.transitionDuration = ".01s"; h.done.style.opacity = doneVisible ? 1 : 0;
  }
  function buildRound(n, opts) {
    opts = opts || {};
    if (round) round.shapes.forEach((s) => { s.gen++; s.el.remove(); s.sh.remove(); });
    const set = pickSet(n), slots = derange();
    round = { n, set, shapes: [], placed: 0, busy: false, finished: 0 };
    set.forEach((name, i) => { setHoleArt(i, name, false); round.shapes.push(makeShape(name, i, slots[i])); });
    holeEls.forEach((h) => h.root.classList.remove("near"));
    syncSlotShadows();
    return round;
  }

  // ---------- box face / blink ----------
  let bodyOpen = false, happyUntil = 0, blinkUntil = 0;
  function setFace() {
    const now = performance.now();
    const mode = bodyOpen ? "open" : (now < happyUntil || now < blinkUntil) ? "happy" : "idle";
    for (const m in bodyImgs) bodyImgs[m].style.opacity = m === mode ? 1 : 0;
  }
  function happyFor(ms) { happyUntil = performance.now() + ms; setFace(); setTimeout(setFace, ms + 20); }
  (function blinkLoop() {
    setTimeout(() => {
      if (!bodyOpen && performance.now() > happyUntil) { blinkUntil = performance.now() + 140; setFace(); setTimeout(setFace, 160); }
      blinkLoop();
    }, rnd(5000, 7000));
  })();

  // ---------- box wiggle ----------
  const boxOwner = { gen: 0 };
  async function wiggle() {
    const g = ++boxOwner.gen, a = reduced ? 1 : 3;
    const seq = [[-a, 200], [a, 300], [-a / 2, 250], [0, 200]];
    for (const [target, dur] of seq) {
      const from = boxRot;
      if (!await tween(boxOwner, g, dur, E.inOutCubic, (e) => { boxRot = lerp(from, target, e); renderBox(); })) return;
    }
    boxRot = 0; renderBox();
  }

  // ---------- hole glow ----------
  function setNear(i, on) {
    const el = holeEls[i].root;
    if (el.classList.contains("near") === on) return;
    el.classList.toggle("near", on);
    if (on) sfx("sfx_hole_near");
  }
  function successGlow(i) {
    const p = holeEls[i].pop;
    if (!p.animate) return;
    p.animate([{ opacity: 0, transform: "scale(1)", offset: 0 }, { opacity: .9, transform: "scale(1.15)", offset: .357 }, { opacity: 0, transform: "scale(1.3)", offset: 1 }],
      { duration: 700, easing: "cubic-bezier(.5,1,.89,1)" });
  }
  function holeFill(i, on, ms) {
    const d = holeEls[i].done; d.style.transitionDuration = ms + "ms"; d.style.opacity = on ? 1 : 0;
  }

  // ---------- confetti ----------
  function confettiBurst(i) {
    const c = holeCenter(i, true);
    for (let n = 0; n < 6; n++) {
      const e = img(CONF[n % 5]); const s = rnd(14, 20) * L.k;
      e.style.width = e.style.height = s + "px"; e.style.left = c.x - s / 2 + "px"; e.style.top = c.y - s / 2 + "px";
      confettiEl.appendChild(e);
      const ang = rnd(-.9, .9), dist = rnd(60, 110) * L.k;
      const a = e.animate([{ transform: "translate(0,0)", opacity: .7 }, { transform: `translate(${Math.sin(ang) * dist * .6}px,${-Math.cos(ang) * dist}px)`, opacity: 0 }],
        { duration: 700, easing: "cubic-bezier(.5,1,.89,1)", fill: "forwards" });
      a.onfinish = () => e.remove();
    }
  }
  function confettiFall() {
    if (reduced) {
      for (let n = 0; n < 12; n++) {
        const e = img(CONF[n % 5]); const s = rnd(16, 36) * L.k;
        e.style.width = e.style.height = s + "px"; e.style.left = rnd(20, L.W - 60) + "px"; e.style.top = rnd(40, L.H - 120) + "px"; e.style.opacity = 0;
        confettiEl.appendChild(e);
        const a = e.animate([{ opacity: 0 }, { opacity: .8, offset: .4 }, { opacity: 0 }], { duration: 1500, delay: n * 40, fill: "both" });
        a.onfinish = () => e.remove();
      }
      return;
    }
    const sizes = [16, 22, 28, 36, 44], total = 34;
    for (let n = 0; n < total; n++) {
      const e = img(CONF[n % 5]); const s = sizes[Math.floor(Math.random() * 5)] * L.k;
      e.style.width = e.style.height = s + "px"; e.style.left = "0px"; e.style.top = "0px"; e.style.opacity = 0;
      confettiEl.appendChild(e);
      const x0 = rnd(0, L.W - s), y0 = -60 * L.k, y1 = L.H + 20, dur = rnd(3500, 5000), amp = 24 * L.k, ph = rnd(0, 6.28), op = rnd(.6, .9);
      const kf = [], N = 22;
      for (let q = 0; q <= N; q++) {
        const f = q / N, t = f * dur;
        kf.push({ offset: f, opacity: op, transform: `translate(${x0 + Math.sin(ph + t / 2400 * 6.2832) * amp}px,${y0 + (y1 - y0) * f}px)` });
      }
      const a = e.animate(kf, { duration: dur, delay: n * (1200 / total), easing: "linear", fill: "both" });
      a.onfinish = () => e.remove();
    }
  }

  // ---------- pointer / drag ----------
  const drag = { id: null, s: null, px: 0, py: 0, t0: 0, gx: 0, gy: 0, lastX: 0, lastT: 0, raf: 0 };
  let lastActivity = performance.now();
  function toStage(e) {
    const r = stage.getBoundingClientRect();
    return { x: (e.clientX - r.left) / K, y: (e.clientY - r.top) / K };
  }
  function hitShape(p) {
    if (!round || round.busy) return null;
    const half = L.size / 2 + 16 * L.k;
    let best = null, bd = 1e9;
    for (const s of round.shapes) {
      if (s.placed || s.locked) continue;
      const dx = Math.abs(p.x - s.x), dy = Math.abs(p.y - s.y);
      if (dx <= half && dy <= half) { const d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = s; } }
    }
    return best;
  }
  vp.addEventListener("pointerdown", (e) => {
    lastActivity = performance.now();
    cancelHint();
    if (settings.sound) unlockAudio();
    if (drag.id !== null) return; // single active pointer
    if (e.target.closest && e.target.closest("#gate")) return;
    const p = toStage(e);
    const s = hitShape(p);
    if (!s) { scheduleHint(); return; }
    e.preventDefault();
    drag.id = e.pointerId; drag.s = s; drag.px = p.x; drag.py = p.y; drag.t0 = performance.now();
    drag.gx = s.x - p.x; drag.gy = s.y - p.y; drag.lastX = s.x; drag.lastT = drag.t0;
    s.gen++; s.anim = false; s.held = true; s.el.classList.remove("idle"); s.el.style.zIndex = 50; s.sh.style.zIndex = 49;
    s.mag = 0;
    try { vp.setPointerCapture(e.pointerId); } catch (er) {}
    sfx("sfx_pickup");
    drag.raf = requestAnimationFrame(dragFrame);
  });
  vp.addEventListener("pointermove", (e) => {
    if (e.pointerId !== drag.id) return;
    const p = toStage(e); drag.px = p.x; drag.py = p.y;
  });
  function rawCenter(now) {
    const u = clamp((now - drag.t0) / 120, 0, 1), e = E.outCubic(u);
    const ox = drag.gx * (1 - e), oy = drag.gy * (1 - e) + (-28 * L.k) * e;
    return { x: clamp(drag.px + ox, 0, L.W), y: clamp(drag.py + oy, 0, L.H), u, e };
  }
  function dragFrame(now) {
    const s = drag.s; if (!s || drag.id === null) return;
    const dt = Math.max(1, now - (drag.lastT || now));
    const c = rawCenter(now);
    const hc = holeCenter(s.holeIdx, true);
    const dx = hc.x - c.x, dy = hc.y - c.y, d = Math.hypot(dx, dy);
    // magnet assist: ease toward the hole inside 170k, never visually crossing the 110k accept radius from outside
    const target = d <= 110 * L.k ? .5 : d < 170 * L.k ? Math.min(.5, 1 - 110 * L.k / d) : 0;
    s.mag += (target - s.mag) * (1 - Math.pow(.75, dt / 16.7));
    const nx = c.x + dx * s.mag, ny = c.y + dy * s.mag;
    const vx = (nx - s.x) / dt;
    s.rot += (clamp(vx * 8, -6, 6) - s.rot) * Math.min(1, .2 * dt / 16.7);
    s.x = nx; s.y = ny; s.lift = c.u; s.sc = 1 + .12 * E.outCubic(c.u);
    renderShape(s);
    setNear(s.holeIdx, d < 150 * L.k);
    drag.lastT = now;
    drag.raf = requestAnimationFrame(dragFrame);
  }
  function endDrag(e, cancelled) {
    if (e.pointerId !== drag.id) return;
    const s = drag.s; cancelAnimationFrame(drag.raf);
    const c = rawCenter(performance.now());
    drag.id = null; drag.s = null;
    try { vp.releasePointerCapture(e.pointerId); } catch (er) {}
    lastActivity = performance.now();
    s.held = false;
    const hc = holeCenter(s.holeIdx, true);
    const d = Math.hypot(hc.x - c.x, hc.y - c.y);
    setNear(s.holeIdx, false);
    if (!cancelled && d <= 110 * L.k) dropCorrect(s);
    else slideBack(s);
  }
  vp.addEventListener("pointerup", (e) => endDrag(e, false));
  vp.addEventListener("pointercancel", (e) => endDrag(e, true));
  vp.addEventListener("lostpointercapture", (e) => { if (e.pointerId === drag.id) endDrag(e, true); });
  ["contextmenu", "selectstart", "dragstart", "gesturestart"].forEach((t) => document.addEventListener(t, (e) => e.preventDefault()));
  document.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });

  // ---------- wrong drop ----------
  async function slideBack(s) {
    const g = ++s.gen; s.anim = true; s.locked = false;
    const x0 = s.x, y0 = s.y, sc0 = s.sc, r0 = s.rot, l0 = s.lift;
    const hx = L.slotX[s.slot], hy = L.slotY;
    const cx = (x0 + hx) / 2, cy = (y0 + hy) / 2 - 40 * L.k;
    s.sx = s.sy = 1;
    const ok = await tween(s, g, 450, E.inOutCubic, (e) => {
      const a = 1 - e;
      s.x = a * a * x0 + 2 * a * e * cx + e * e * hx; s.y = a * a * y0 + 2 * a * e * cy + e * e * hy;
      s.sc = lerp(sc0, 1, e); s.rot = lerp(r0, 0, e); s.lift = lerp(l0, 0, e); renderShape(s);
    });
    if (!ok) return;
    buzz(null, "wrong-none");
    await tween(s, g, 120, E.outBack, (e) => { s.sc = lerp(.98, 1, e); renderShape(s); });
    if (s.gen !== g) return;
    homeShape(s); s.anim = false; s.el.classList.add("idle"); s.el.style.zIndex = ""; renderShape(s); syncSlotShadows();
    scheduleHint();
  }

  // ---------- correct drop ----------
  async function dropCorrect(s) {
    const g = ++s.gen; s.anim = true; s.placed = true; round.placed++;
    const i = s.holeIdx, rd = round;
    s.el.style.zIndex = 50;
    const x0 = s.x, y0 = s.y, sc0 = s.sc, r0 = s.rot, l0 = s.lift;
    // 1 glide to the hole centre
    await tween(s, g, 160, E.outCubic, (e) => {
      const hc = holeCenter(i, true);
      s.x = lerp(x0, hc.x, e); s.y = lerp(y0, hc.y, e); s.sc = lerp(sc0, 1, e); s.rot = lerp(r0, 0, e); s.lift = lerp(l0, 0, e); renderShape(s);
    });
    if (s.gen !== g) return;
    // 2 squash (+ haptic, glow, wiggle, tiny confetti, sound)
    buzz([30], "correct");
    sfx("sfx_drop_" + s.name);
    wiggle(); happyFor(1100); successGlow(i); confettiBurst(i);
    await tween(s, g, 90, E.outQuad, (e) => {
      const hc = holeCenter(i, true); s.x = hc.x; s.y = hc.y; s.sx = lerp(1, 1.14, e); s.sy = lerp(1, .84, e); renderShape(s);
    });
    // 3 bounce back
    await tween(s, g, 70, E.outQuad, (e) => { const hc = holeCenter(i, true); s.x = hc.x; s.y = hc.y; s.sx = lerp(1.14, .96, e); s.sy = lerp(.84, 1.04, e); renderShape(s); });
    await tween(s, g, 70, E.outBack, (e) => { const hc = holeCenter(i, true); s.x = hc.x; s.y = hc.y; s.sx = lerp(.96, 1, e); s.sy = lerp(1.04, 1, e); renderShape(s); });
    // 4 sink, clipped by the hole; hole swaps to its "done" art
    setTimeout(() => holeFill(i, true, 200), 60);
    await tween(s, g, 260, E.inBack, (e) => {
      const hc = holeCenter(i, true); s.x = hc.x; s.y = hc.y + 60 * L.k * e; s.sc = lerp(1, .6, e); s.clip = 50 * e; renderShape(s);
    });
    s.op = 0; s.anim = false; s.el.style.zIndex = ""; renderShape(s); syncSlotShadows();
    rd.finished++;
    if (rd === round && rd.finished === 3) { rd.busy = true; cancelHint(); setTimeout(() => celebrate(rd), 400); }
    else scheduleHint();
  }

  // ---------- celebration + restart ----------
  async function celebrate(rd) {
    if (rd !== round) return;
    const o = { gen: 1 };
    // lid pop
    bodyOpen = true; setFace();
    sfx("sfx_lid_pop"); sfx("sfx_confetti");
    buzz([40, 60, 40], "lid");
    wiggle(); confettiFall();
    const lidT = tween(o, 1, 450, E.outBack, (e) => { lidY = -44 * L.k * e; lidRot = -2.5 * e; boxSY = 1 - .03 * (1 - e) * (e < 1 ? 1 : 0); renderBox(); });
    await lidT;
    // next round's shapes tumble out of the cavity
    const old = rd;
    const next = roundCount + 1;
    const set = pickSet(next), slots = derange();
    holeEls.forEach((h, i) => { h.base.src = A + "hole-" + set[i] + ".svg"; holeFill(i, false, 300); });
    setTimeout(() => holeEls.forEach((h, i) => { h.done.src = A + "hole-" + set[i] + "-done.svg"; }), 340);
    old.shapes.forEach((s) => { s.el.remove(); s.sh.remove(); });
    round = { n: next, set, shapes: [], placed: 0, busy: true, finished: 0 };
    roundCount = next;
    set.forEach((name, i) => {
      const s = makeShape(name, i, slots[i]); s.op = 0; s.anim = true; s.locked = true; s.el.classList.remove("idle");
      renderShape(s); round.shapes.push(s);
    });
    syncSlotShadows();
    const landed = round.shapes.map((s, j) => tumble(s, j * 180));
    // lid closes while the shapes are still settling
    setTimeout(async () => {
      await tween(o, 1, 400, E.inOutCubic, (e) => { lidY = -44 * L.k * (1 - e); lidRot = -2.5 * (1 - e); renderBox(); });
      bodyOpen = false; setFace();
    }, 1000);
    await Promise.all(landed);
    round.shapes.forEach((s) => { s.locked = false; s.anim = false; homeShape(s); s.op = 1; s.el.classList.add("idle"); renderShape(s); });
    syncSlotShadows();
    await new Promise((r) => setTimeout(r, 450));
    round.busy = false;
    scheduleHint();
  }
  async function tumble(s, delay) {
    const g = ++s.gen;
    if (!await wait(s, g, delay)) return;
    const sx = L.holeCx[s.holeIdx], sy = L.by + 136 * L.k;
    const tx = L.slotX[s.slot], ty = L.slotY, up = 140 * L.k, rot0 = (s.slot % 2 ? 1 : -1) * 25;
    s.sc = .6; s.x = sx; s.y = sy; s.rot = rot0; s.op = 0; s.el.style.zIndex = 60; renderShape(s);
    const D = 900;
    const apex = sy - up;
    await tween(s, g, D, E.lin, (_, u) => {
      // phases: rise (0-.28), fall (.28-.7), bounce 1 (.7-.86), bounce 2 (.86-1)
      let y;
      if (u < .28) y = lerp(sy, apex, E.outQuad(u / .28));
      else if (u < .7) { const f = (u - .28) / .42; y = lerp(apex, ty, f * f); }
      else if (u < .86) { const f = (u - .7) / .16; y = ty - 28 * L.k * 4 * f * (1 - f); }
      else { const f = (u - .86) / .14; y = ty - 10 * L.k * 4 * f * (1 - f); }
      const air = clamp(u / .7, 0, 1), mx = E.inOutCubic(air);
      s.x = lerp(sx, tx, mx); s.y = y;
      s.rot = lerp(rot0, 0, E.outCubic(air));
      s.sc = lerp(.6, 1, clamp(u / .25, 0, 1)); s.op = clamp(u / (120 / D), 0, 1);
      s.lift = u < .7 ? .4 : 0;
      renderShape(s);
    });
    s.lift = 0; s.sc = 1; s.rot = 0; s.op = 1; s.el.style.zIndex = ""; renderShape(s);
  }

  // ---------- hand hint ----------
  const hintOwner = { gen: 0 };
  let hintTimer = 0, firstHint = true, hintRunning = false;
  function cancelHint() {
    clearTimeout(hintTimer);
    if (!hintRunning) { handEl.style.transition = "none"; handEl.style.opacity = 0; return; }
    hintOwner.gen++; hintRunning = false;
    handEl.style.transition = "none"; handEl.style.opacity = 0; ringEl.getAnimations && ringEl.getAnimations().forEach((a) => a.cancel());
    if (round) round.shapes.forEach((s) => { if (s.hinting) { s.hinting = false; s.lift = 0; s.sc = 1; s.sx = s.sy = 1; if (!s.placed && !s.held) { homeShape(s); } s.el.style.zIndex = ""; renderShape(s); setNear(s.holeIdx, false); } });
    syncSlotShadows();
  }
  function scheduleHint() {
    clearTimeout(hintTimer);
    if (!settings.hint) return;
    const d = firstHint ? 2500 : 8000;
    hintTimer = setTimeout(runHint, d);
  }
  function tapRing(x, y) {
    ringEl.style.left = "0px"; ringEl.style.top = "0px";
    const s = 120 * L.k;
    if (!ringEl.animate) return;
    ringEl.animate([{ transform: `translate(${x - s / 2}px,${y - s / 2}px) scale(.8)`, opacity: .85 }, { transform: `translate(${x - s / 2}px,${y - s / 2}px) scale(1.1)`, opacity: 0 }],
      { duration: 700, easing: "ease-out" });
  }
  function placeHand(cx, cy) { // hand fingertip hotspot (59,18) of 160x200 => (47.2,14.4)*k at render 128x160
    handEl.style.transform = `translate(${cx - 47.2 * L.k}px,${cy - 14.4 * L.k}px)`;
  }
  async function runHint() {
    if (!round || round.busy || drag.id !== null || hintRunning || !settings.hint) return;
    if (performance.now() - lastActivity < 1500) return scheduleHint();
    const cand = round.shapes.filter((s) => !s.placed && !s.held && !s.anim).sort((a, b) => a.slot - b.slot)[0];
    if (!cand) return;
    firstHint = false; hintRunning = true;
    const g = ++hintOwner.gen, s = cand; s.hinting = true;
    const hc = () => holeCenter(s.holeIdx, true);
    const offX = 8 * L.k, offY = -30 * L.k;
    log.push("hint:start");
    for (let loop = 0; loop < 3; loop++) {
      const sx = L.slotX[s.slot], sy = L.slotY;
      placeHand(sx + offX, sy + offY); handEl.style.transition = "opacity .15s linear"; handEl.style.opacity = 1;
      if (!await wait(hintOwner, g, 150)) return;
      tapRing(sx + offX, sy + offY);
      if (!await wait(hintOwner, g, 400)) return;
      s.el.style.zIndex = 50;
      if (!await tween(hintOwner, g, 150, E.outCubic, (e) => { s.lift = e; s.sc = 1 + .12 * e; renderShape(s); })) return;
      const c = hc(), cx = (sx + c.x) / 2, cy = (sy + c.y) / 2 - 90 * L.k;
      if (!await tween(hintOwner, g, 1400, E.inOutCubic, (e) => {
        const a = 1 - e, t = holeCenter(s.holeIdx, true);
        s.x = a * a * sx + 2 * a * e * cx + e * e * t.x; s.y = a * a * sy + 2 * a * e * cy + e * e * t.y; renderShape(s);
        placeHand(s.x + offX, s.y + offY);
        setNear(s.holeIdx, Math.hypot(t.x - s.x, t.y - s.y) < 150 * L.k);
      })) return;
      tapRing(s.x + offX, s.y + offY);
      setNear(s.holeIdx, false);
      const ex = s.x, ey = s.y;
      if (!await tween(hintOwner, g, 400, E.inOutCubic, (e) => {
        s.x = lerp(ex, sx, e); s.y = lerp(ey, sy, e); s.lift = 1 - e; s.sc = 1 + .12 * (1 - e); renderShape(s); placeHand(s.x + offX, s.y + offY);
      })) return;
      s.lift = 0; s.sc = 1; s.el.style.zIndex = ""; homeShape(s); renderShape(s);
      if (!await wait(hintOwner, g, 1200)) return;
    }
    handEl.style.opacity = 0; s.hinting = false; hintRunning = false; syncSlotShadows();
    scheduleHint();
  }

  // ---------- parent gate & panel ----------
  const gate = document.getElementById("gate"), panel = document.getElementById("panel");
  const pbtn = { sound: document.getElementById("p-sound"), haptics: document.getElementById("p-haptics"), level2: document.getElementById("p-level"), hint: document.getElementById("p-hint") };
  function levelIcon() {
    const el = document.getElementById("p-level-icon");
    if (!settings.level2) el.innerHTML = '<circle cx="12" cy="32" r="8" fill="#4A3F4F"/><circle cx="32" cy="32" r="8" fill="#4A3F4F"/><circle cx="52" cy="32" r="8" fill="#4A3F4F"/>';
    else el.innerHTML = '<circle cx="12" cy="18" r="7" fill="#F2877A"/><rect x="25" y="11" width="14" height="14" rx="4" fill="#F6C453"/><path d="M52 11l8 14H44z" fill="#7CC49A"/><path d="M22 44l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="#A98BDB" transform="translate(-2,-6) scale(.9)"/><path d="M46 56c-12-8-12-14-6-16 3-1 6 1 6 3 0-2 3-4 6-3 6 2 6 8-6 16z" fill="#F29BBB" transform="translate(0,-4)"/>';
  }
  function syncPanel() {
    for (const k in pbtn) pbtn[k].classList.toggle("on", !!settings[k]);
    levelIcon();
  }
  let levelAtOpen = false, holdTimer = 0, gateId = null;
  function openPanel() {
    cancelHint(); levelAtOpen = settings.level2; syncPanel();
    panel.classList.add("open"); requestAnimationFrame(() => panel.classList.add("show"));
    log.push("panel:open");
  }
  function closePanel() {
    panel.classList.remove("show");
    setTimeout(() => panel.classList.remove("open"), 220);
    if (settings.level2 !== levelAtOpen && round) { roundCount = 0; buildRound(0); }
    log.push("panel:close"); scheduleHint();
  }
  if (FLAGS.parentGate) {
    gate.classList.add("on");
    gate.addEventListener("pointerdown", (e) => {
      e.stopPropagation(); if (gateId !== null) return;
      gateId = e.pointerId; try { gate.setPointerCapture(e.pointerId); } catch (er) {}
      gate.classList.add("hold");
      holdTimer = setTimeout(() => { gate.classList.remove("hold"); gateId = null; openPanel(); }, 2000);
    });
    const stopHold = (e) => { if (e.pointerId !== gateId) return; gateId = null; clearTimeout(holdTimer); gate.classList.remove("hold"); };
    gate.addEventListener("pointerup", stopHold); gate.addEventListener("pointercancel", stopHold);
    gate.addEventListener("pointermove", (e) => {
      if (e.pointerId !== gateId) return;
      const r = gate.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) stopHold(e);
    });
    panel.addEventListener("pointerdown", (e) => { e.stopPropagation(); if (e.target === panel) closePanel(); });
    for (const k in pbtn) {
      pbtn[k].addEventListener("click", () => {
        settings[k] = !settings[k]; saveSettings(); syncPanel();
        if (k === "sound" && settings.sound) { unlockAudio(); sfx("sfx_drop_circle"); }
        if (k === "haptics" && settings.haptics) { lastVib = 0; buzz([30], "panel"); }
        if (k === "hint" && !settings.hint) cancelHint();
      });
    }
  }

  // ---------- boot ----------
  function preload() {
    const names = ["bg-landscape", "bg-portrait", "post-box-body-idle", "post-box-body-happy", "post-box-body-open", "post-box-lid", "shape-shadow", "glow-halo", "hand-hint", "tap-ring"]
      .concat(SHAPES_ALL.flatMap((s) => ["shape-" + s, "hole-" + s, "hole-" + s + "-done"]), CONF);
    return Promise.all(names.map((n) => new Promise((res) => { const i = new Image(); i.onload = i.onerror = res; i.src = A + n + ".svg"; })));
  }
  buildScene();
  applyLayout();
  buildRound(0);
  applyLayout();
  preload().then(() => { stage.classList.add("ready"); scheduleHint(); });
  let rz = 0;
  addEventListener("resize", () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(applyLayout); });
  addEventListener("orientationchange", () => setTimeout(applyLayout, 100));

  window.SPB = {
    FLAGS, settings, SOUND_EVENTS, log,
    get L() { return L; }, get round() { return round; }, get roundCount() { return roundCount; },
    get K() { return K; }, get boxRot() { return boxRot; }, get bodyOpen() { return bodyOpen; },
    holeCenter, stageToClient(x, y) { const r = stage.getBoundingClientRect(); return { x: r.left + x * K, y: r.top + y * K }; },
    get hintRunning() { return hintRunning; },
  };
})();
