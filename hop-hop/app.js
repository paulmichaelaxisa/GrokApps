/* Hop Hop — toddler tap-to-jump PWA for Liam. No text, one tap anywhere = one big floaty hop,
 * no fail state. Built from Remy's design hand-off (hop-along/NOTES.md); the bunny and obstacles
 * are drawn bigger than in the mockups so they read well on a tablet.
 *
 * Game logic runs in "game units" (landscape stage px at scale 1) from one update(dt) loop, so it
 * can be stepped deterministically in tests. Screen = game units * S (S = 1 landscape, .82 portrait). */
(function () {
  "use strict";

  // ---------- flags & settings ----------
  const FLAGS = Object.assign({ sound: false, haptics: true, parentGate: true, hint: true }, window.HH_FLAGS || {});
  const qs = new URLSearchParams(location.search);
  const DEV = qs.get("dev") === "1";
  if (DEV) {
    ["sound", "haptics", "parentGate", "hint"].forEach((k) => { if (qs.has(k)) FLAGS[k] = qs.get(k) === "1"; });
  }
  const SETTINGS_KEY = "hh.settings";
  const settings = { sound: !!FLAGS.sound, haptics: !!FLAGS.haptics, hint: !!FLAGS.hint };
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
  const TIME_SCALE = DEV && qs.has("ts") ? Math.max(0.1, +qs.get("ts") || 1) : 1;
  const MANUAL = DEV && qs.get("manual") === "1"; // tests step the simulation themselves

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const outCubic = (u) => 1 - Math.pow(1 - u, 3);
  const inQuad = (u) => u * u;
  const inOut = (u) => (u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
  const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };

  // ---------- design constants (game units; see DESIGN-NOTES.md) ----------
  const V0 = 100;                 // trot speed, px/s (about 10 s to cross a 1024 stage)
  const T_UP = .45, T_HANG = .4, T_DOWN = .55, T_AIR = T_UP + T_HANG + T_DOWN; // 1.4 s of air time
  const PEAK = 240;               // peak lift (px); design says 180-200, scaled up with the bigger bunny
  const HOP_TRAVEL = 620;         // ground that scrolls past during a clean hop (trapezoid speed profile, ends at V0)
  const SLOW_MIN = .4;            // world eases to 40% inside the jump window
  const SPACING = [900, 1200];    // distance between obstacles
  const FIRST_REL = 650;          // first obstacle of a scene starts this far ahead of the bunny
  const BUNNY_BOX = 462;          // bunny art box: the mockup's 240 px x 1.4, plus the 60/320 padding added to the viewBox so ears never clip
  const BUNNY_FOOT = 336 / 440;   // feet sit this far down the art box
  const BW = 34;                  // bunny half collision width
  const MARGIN = 20;              // clearance margin above an obstacle top
  const STARS_PER_SCENE = 5;
  const MAX_STAGE = 1800;         // the stage widens (landscape) or grows taller (portrait) to fill the screen, up to this
  const SCENES = ["meadow", "beach", "night"];
  // sizes = mockup size x 1.4; hw/h = collision half-width / height (game units); f = how far up the art box sits
  const OBST = {
    log:      { w: 364, h: 171, f: .36, hw: 145, ch: 125 },
    puddle:   { w: 420, h: 144, f: .28, hw: 150, ch: 35 },
    hedgehog: { w: 252, h: 203, f: .32, hw: 90,  ch: 140 },
    mushroom: { w: 210, h: 238, f: .36, hw: 70,  ch: 175 },
  };
  const KINDS = Object.keys(OBST);
  const SOUND_EVENTS = ["sfx_jump", "sfx_star", "sfx_celebrate", "sfx_scene"];

  // lift (px above ground) of a hop at air-time t
  function liftAt(t) {
    if (t <= 0 || t >= T_AIR) return 0;
    if (t < T_UP) return PEAK * outCubic(t / T_UP);
    if (t < T_UP + T_HANG) return PEAK * (1 + .03 * Math.sin(Math.PI * (t - T_UP) / T_HANG));
    return PEAK * (1 - inQuad((t - T_UP - T_HANG) / T_DOWN));
  }
  // world speed during a clean hop: trot -> fast leap (cos ramps) -> trot. Integrates to HOP_TRAVEL.
  const RAMP = .3, HOP_A = (HOP_TRAVEL - V0 * T_AIR) / (T_AIR - RAMP);
  function hopSpeed(t) {
    let w;
    if (t < RAMP) w = .5 - .5 * Math.cos(Math.PI * clamp(t, 0, RAMP) / RAMP);
    else if (t > T_AIR - RAMP) w = .5 - .5 * Math.cos(Math.PI * clamp(T_AIR - t, 0, RAMP) / RAMP);
    else w = 1;
    return V0 + HOP_A * w;
  }
  const NTAB = 1400, PTAB = [0];
  for (let i = 1; i <= NTAB; i++) PTAB.push(PTAB[i - 1] + hopSpeed((i - .5) / NTAB * T_AIR) * T_AIR / NTAB);
  const hopDist = (t) => PTAB[clamp(Math.round(t / T_AIR * NTAB), 0, NTAB)]; // ground travelled t seconds into a hop

  // The jump window for each obstacle: the takeoff distances (obstacle centre ahead of the bunny) for which the
  // bunny stays clear of the obstacle for the whole hop. Computed from the same curves the game plays.
  function computeWindow(o) {
    const ok = [];
    for (let dx = 0; dx <= 900; dx += 2) {
      let good = true;
      for (let t = 0; t <= T_AIR; t += .01) {
        const rel = dx - hopDist(t);
        if (Math.abs(rel) < o.hw + BW && liftAt(t) < o.ch + MARGIN) { good = false; break; }
      }
      if (good && dx - hopDist(T_AIR) > -(o.hw + BW)) good = false; // must land beyond the obstacle
      if (good) ok.push(dx);
    }
    return { lo: ok[0], hi: ok[ok.length - 1] };
  }
  KINDS.forEach((k) => { OBST[k].win = computeWindow(OBST[k]); });

  // ---------- assets ----------
  const A = "assets/";
  const CONF = ["confetti-1-coral", "confetti-2-sun", "confetti-3-mint", "confetti-4-lavender", "confetti-5-pink"];
  const POSES = ["run-1", "run-2", "run-3", "run-4", "jump", "tumble", "cheer"];
  function img(src, cls) { const i = new Image(); i.src = A + src + ".svg"; i.draggable = false; i.alt = ""; if (cls) i.className = cls; return i; }
  function px(el, x, y, w, h) {
    el.style.left = x + "px"; el.style.top = y + "px";
    if (w != null) { el.style.width = w + "px"; el.style.height = h + "px"; }
  }

  // ---------- sound (hooks; synthesised, soft, off unless the parent turns it on) ----------
  const NOTES = {
    sfx_jump: [[392, 0, .08], [523, .07, .12]],
    sfx_star: [[659, 0, .1], [880, .1, .18]],
    sfx_celebrate: [[523, 0, .16], [659, .14, .16], [784, .28, .16], [1047, .42, .32]],
    sfx_scene: [[392, 0, .2], [523, .18, .3]],
  };
  const log = []; // event log (used by tests)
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
    const t0 = actx.currentTime + .01;
    (NOTES[name] || []).forEach(([f, off, len]) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = "sine"; o.frequency.value = f;
      const peak = name === "sfx_jump" ? .14 : .26; // soft, well under 0.5
      g.gain.setValueAtTime(0.0001, t0 + off);
      g.gain.exponentialRampToValueAtTime(peak, t0 + off + .03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + Math.min(len + .15, .45));
      o.connect(g); g.connect(actx.destination);
      o.start(t0 + off); o.stop(t0 + off + Math.min(len + .2, .5));
    });
  }
  // ---------- haptics ----------
  let lastVib = -1;
  function buzz(pattern, name, force) {
    log.push("vib:" + name);
    if (!settings.haptics || !navigator.vibrate) return;
    const now = gt * 1000;
    if (!force && lastVib >= 0 && now - lastVib < 120) return;
    lastVib = now;
    try { navigator.vibrate(pattern); } catch (e) {}
  }

  // ---------- layout ----------
  const vp = document.getElementById("vp"), stage = document.getElementById("stage");
  let L = null, K = 1, S = 1;
  function makeLayout(vw, vh) {
    const portrait = vh > vw;
    if (!portrait) {
      const W = clamp(Math.round(768 * vw / vh), 1024, MAX_STAGE), H = 768;
      return { portrait, W, H, S: 1, ground: 600, bunnyX: Math.max(300, Math.round(W * .28)), LW: 1536, LH: 768, layerTop: 0,
        jar: { x: 54, y: 40, w: 132, h: 173 }, hand: { x: W * .56, y: 270 } };
    }
    const W = 768, H = clamp(Math.round(768 * vh / vw), 1024, MAX_STAGE);
    return { portrait, W, H, S: .82, ground: 800 + (H - 1024), bunnyX: 230, LW: 1152, LH: 1024, layerTop: H - 1024,
      jar: { x: 34, y: 40, w: 108, h: 142 }, hand: { x: W * .56, y: H * .36 } };
  }

  // ---------- scenes (sky + 3 scrolling layers + obstacles) ----------
  // The scrolling layers are not tileable, so each strip is art, mirrored art, art, ... : a mirrored copy meets the art
  // at matching edges, and the strip loops every 2 layer widths. It has enough copies to cover the widest stage.
  let scene = null;           // the scene the bunny is in
  let incoming = null;        // the scene fading in during a scene change
  const LAYER_NAMES = ["far", "mid", "ground"];
  function buildScene(idx, off) {
    const name = SCENES[idx], pre = L.portrait ? "bg-portrait-" : "bg-";
    const el = document.createElement("div"); el.className = "scene";
    const sky = img(pre + name + "-sky", "sky"); px(sky, 0, 0, L.W, L.H); el.appendChild(sky);
    const layers = {};
    LAYER_NAMES.forEach((ln) => {
      const d = document.createElement("div"); d.className = "layer";
      px(d, 0, L.layerTop, L.LW * 3, L.LH);
      const n = Math.ceil((2 * L.LW + L.W) / L.LW);
      px(d, 0, L.layerTop, L.LW * n, L.LH);
      for (let i = 0; i < n; i++) {
        const im = img(pre + name + "-" + ln); px(im, i * L.LW, 0, L.LW, L.LH);
        if (i % 2 === 1) im.style.transform = "scaleX(-1)";
        d.appendChild(im);
      }
      el.appendChild(d); layers[ln] = d;
    });
    const obsl = document.createElement("div"); obsl.className = "obsl"; el.appendChild(obsl);
    return { idx, name, el, layers, obsl, off: Object.assign({ far: 0, mid: 0, ground: 0 }, off || {}) };
  }
  function renderScene(sc) {
    LAYER_NAMES.forEach((ln) => {
      const period = 2 * L.LW;
      const x = -(((sc.off[ln] % period) + period) % period);
      sc.layers[ln].style.transform = `translate3d(${x}px,0,0)`;
    });
  }

  // ---------- characters & UI elements ----------
  let bunnyEl, poseEls = {}, shadowEl, jarEl, jarImgs = [], glowEl, fxEl, handEl, ringEl, confettiEl;
  function buildStatic() {
    shadowEl = img("ground-shadow"); shadowEl.style.zIndex = 5;
    bunnyEl = document.createElement("div"); bunnyEl.id = "bunny"; bunnyEl.style.zIndex = 10;
    POSES.forEach((p) => { const i = img("bunny-" + p); poseEls[p] = i; bunnyEl.appendChild(i); });
    glowEl = img("glow-halo"); glowEl.style.opacity = 0; glowEl.style.zIndex = 19;
    jarEl = document.createElement("div"); jarEl.id = "jar"; jarEl.style.zIndex = 20;
    for (let n = 0; n <= STARS_PER_SCENE; n++) { const i = img("jar-" + n); jarImgs.push(i); jarEl.appendChild(i); }
    fxEl = document.createElement("div"); fxEl.id = "fx";
    handEl = img("hand-hint"); handEl.id = "hand"; ringEl = img("tap-ring"); ringEl.id = "tapring";
    confettiEl = document.createElement("div"); confettiEl.id = "confetti";
    stage.append(shadowEl, bunnyEl, glowEl, jarEl, fxEl, handEl, ringEl, confettiEl);
  }

  // ---------- game state ----------
  let gt = 0;                 // game clock (s)
  let phase = "run";          // run | celebrate | fade
  const world = { v: 0, dist: 0 };      // current speed (game px/s) and total distance scrolled
  const bunny = { mode: "run", pose: "run-2", lift: 0, rot: 0, sx: 1, sy: 1, runPhase: 0, land: 0 };
  let jump = null;            // {kind: clean|free|bumphop, t, o, starred}
  let bump = null;            // {stage: boop|back, t, o, back}
  let obstacles = [];         // {kind, rel, el, done, teach, ...}
  let spawnRel = FIRST_REL, kindQueue = [], lastKind = null, spawned = 0;
  let stars = [];             // flying stars {el,t,x0,y0}
  let jarN = 0, jarPop = 0, sceneIdx = 0, stats = { hops: 0, bumps: 0, free: 0, scenes: 0 };
  let pendingCelebrate = false, ct = 0, ft = 0;
  let lastTapRing = -1;
  let idleT = 0, hintRunning = false, hintT = 0, hintLoops = 0, firstHint = true, hintRung = false;

  function nextKind() {
    if (!kindQueue.length) {
      kindQueue = KINDS.slice().sort(() => Math.random() - .5);
      if (kindQueue[0] === lastKind) kindQueue.push(kindQueue.shift());
    }
    return (lastKind = kindQueue.shift());
  }
  function makeObstacle(rel, kindOverride) {
    const kind = kindOverride || nextKind(), d = OBST[kind];
    const el = document.createElement("div"); el.className = "obs"; el.style.position = "absolute"; el.style.left = el.style.top = "0px";
    const i = img("obstacle-" + kind); i.style.left = "0px"; i.style.top = "0px"; el.appendChild(i);
    const o = { kind, d, rel, el, im: i, done: false, teach: spawned < 2, hw: d.hw, win: d.win };
    spawned++;
    scene.obsl.appendChild(el);
    sizeObstacle(o);
    return o;
  }
  function sizeObstacle(o) {
    o.im.style.width = o.d.w * S + "px"; o.im.style.height = o.d.h * S + "px";
  }
  function placeObstacle(o) {
    const x = L.bunnyX + o.rel * S, d = o.d;
    const cy = L.ground - d.f * d.h * S;
    o.el.style.transform = `translate(${x - d.w * S / 2}px,${cy - d.h * S / 2}px)`;
  }
  function spawnLogic() {
    const edge = (L.W - L.bunnyX) / S + 260;
    while (spawnRel < edge) {
      const o = makeObstacle(spawnRel, spawned === 0 ? "log" : null);
      obstacles.push(o);
      spawnRel += rnd(SPACING[0], SPACING[1]);
    }
  }
  function nearestObstacle() {
    let best = null;
    for (const o of obstacles) if (!o.done && o.rel > -(o.hw + BW) && (!best || o.rel < best.rel)) best = o;
    return best;
  }

  // ---------- the game step ----------
  function update(dt) {
    gt += dt; idleT += dt;
    if (phase === "run") runStep(dt);
    else if (phase === "celebrate") celebrateStep(dt);
    else if (phase === "fade") fadeStep(dt);
    starsStep(dt);
    hintStep(dt);
    if (jarPop > 0) jarPop = Math.max(0, jarPop - dt);
  }

  function worldTarget() {
    if (phase !== "run") return 0;
    const o = nearestObstacle();
    if (!o) return V0;
    const m = o.rel >= o.win.hi + 80 ? 1 : lerp(SLOW_MIN, 1, smooth((o.rel - o.win.hi) / 80));
    return V0 * (o.rel <= o.win.hi ? SLOW_MIN : m);
  }

  function runStep(dt) {
    // ---- world speed ----
    let v;
    if (bunny.mode === "jump") v = jump.kind === "free" ? V0 : hopSpeed(jump.t);
    else if (bunny.mode === "bump") {
      if (bump.stage === "boop") v = 0;
      else { const u = clamp(bump.t / .45, 0, 1); v = -(bump.back * Math.PI / 2 / .45) * Math.sin(Math.PI * u); }
    } else {
      const target = worldTarget();
      world.v += (target - world.v) * (1 - Math.exp(-dt / .3));
      v = world.v;
    }
    if (bunny.mode !== "run") world.v = bunny.mode === "jump" ? V0 : world.v;
    moveWorld(v * dt);

    // ---- bunny ----
    if (bunny.mode === "run") {
      bunny.lift = 0; bunny.rot = 0;
      bunny.runPhase += dt / .65 * clamp(world.v / V0, .35, 1.2);
      bunny.pose = world.v < 8 ? "run-2" : "run-" + (1 + Math.floor(bunny.runPhase * 4) % 4);
      // landing squash settles
      bunny.land = Math.max(0, bunny.land - dt);
      const ls = bunny.land > 0 ? Math.sin(Math.PI * (1 - bunny.land / .16)) * .07 : 0;
      bunny.sx = 1 + ls; bunny.sy = 1 - ls;
      const o = nearestObstacle();
      if (o) {
        if (o.teach && !o.autoDone && o.rel <= o.win.lo + (o.win.hi - o.win.lo) * .5 && o.rel <= o.win.hi) { o.autoDone = true; startJump("clean", o); }
        else if (!o.teach && o.rel <= o.hw + BW + 6) startBump(o);
        else if (o.teach && o.rel <= o.hw + BW + 6) startBump(o);
      }
    } else if (bunny.mode === "jump") {
      jump.t += dt;
      const t = Math.min(jump.t, T_AIR);
      bunny.lift = liftAt(t);
      const rising = t < T_UP;
      bunny.pose = jump.kind === "bumphop" ? "tumble" : "jump";
      bunny.rot = jump.kind === "bumphop" ? -360 * inOut(t / T_AIR) : 0;
      const stretch = rising ? .05 * (1 - t / T_UP) : 0;
      bunny.sx = 1 - stretch * .6; bunny.sy = 1 + stretch;
      if (jump.kind === "clean" && !jump.starred && jump.o.rel <= 0) {
        jump.starred = true; jump.o.done = true; stats.hops++;
        spawnStar();
      }
      if (jump.t >= T_AIR) endJump();
    } else if (bunny.mode === "bump") {
      bump.t += dt;
      bunny.pose = "tumble"; bunny.rot = 0;
      if (bump.stage === "boop") {
        const u = clamp(bump.t / .16, 0, 1);
        bunny.sx = 1 - .12 * Math.sin(Math.PI * u); bunny.sy = 1 + .08 * Math.sin(Math.PI * u); bunny.lift = 0;
        if (bump.t >= .16) { bump.stage = "back"; bump.t = 0; }
      } else {
        const u = clamp(bump.t / .45, 0, 1);
        bunny.lift = 55 * Math.sin(Math.PI * u); bunny.sx = bunny.sy = 1;
        if (bump.t >= .45) { const o = bump.o; bump = null; startJump("bumphop", o); }
      }
    }

    spawnLogic();
    // drop obstacles that are well behind
    obstacles = obstacles.filter((o) => {
      if (o.rel < -(L.bunnyX / S + o.d.w + 40)) { o.el.remove(); return false; }
      return true;
    });
    if (pendingCelebrate && bunny.mode === "run") startCelebrate();
  }

  function moveWorld(d) {
    world.dist += d;
    for (const o of obstacles) o.rel -= d;
    spawnRel -= d;
    const sc = scene, ds = d * S;
    // layers: ground = world speed; mid/far scroll slower, and damp the speed of a leap so parallax stays calm
    sc.off.ground += ds;
    sc.off.mid += ds * .5 * calmFactor(d);
    sc.off.far += ds * .25 * calmFactor(d);
    if (incoming) { incoming.off.ground += ds; incoming.off.mid += ds * .5 * calmFactor(d); incoming.off.far += ds * .25 * calmFactor(d); }
  }
  // during a fast leap, the far layers move less than proportionally (keeps the background calm)
  function calmFactor(d) {
    const v = Math.abs(d) / Math.max(1e-6, lastDt);
    return v <= V0 ? 1 : (V0 + .4 * (v - V0)) / v;
  }
  let lastDt = 1 / 60;

  function startJump(kind, o) {
    if (kind === "bumphop") jump = { kind, t: 0, o, starred: true };
    else jump = { kind, t: 0, o: o || null, starred: false };
    bunny.mode = "jump"; world.v = V0;
    idleT = 0; cancelHint();
    if (kind !== "bumphop") { buzz([25], "jump"); sfx("sfx_jump"); } // bump: no haptic, no sound
    if (kind === "free") stats.free++;
    log.push("jump:" + kind);
  }
  function endJump() {
    const j = jump; jump = null;
    bunny.mode = "run"; bunny.lift = 0; bunny.rot = 0; bunny.land = .16; world.v = V0;
    if (j.kind === "bumphop") j.o.done = true;
    log.push("land:" + j.kind);
  }
  function startBump(o) {
    bunny.mode = "bump"; world.v = 0; stats.bumps++;
    bump = { stage: "boop", t: 0, o, back: Math.max(10, (o.win.lo + 40) - o.rel) };
    idleT = 0; cancelHint();
    log.push("bump");
  }

  // ---------- stars & jar ----------
  function bunnyTopLeft() {
    const bw = BUNNY_BOX * S;
    return { x: L.bunnyX - bw / 2, y: L.ground - bunny.lift * S - bw * BUNNY_FOOT, bw };
  }
  function jarCenter() { return { x: L.jar.x + L.jar.w / 2, y: L.jar.y + L.jar.h * .45 }; }
  function spawnStar() {
    const b = bunnyTopLeft();
    const size = 92 * S, el = img("star-sparkle"); el.style.width = el.style.height = size + "px"; el.style.left = el.style.top = "0px";
    fxEl.appendChild(el);
    const s = { el, t: 0, x0: b.x + b.bw * .74, y0: b.y + b.bw * .12, size };
    stars.push(s);
    placeStar(s, 0);
    log.push("star:fly");
  }
  function placeStar(s, u) {
    const j = jarCenter(), e = inOut(u);
    const cx = (s.x0 + j.x) / 2, cy = Math.min(s.y0, j.y) - 90 * S;
    const a = 1 - e;
    const x = a * a * s.x0 + 2 * a * e * cx + e * e * j.x, y = a * a * s.y0 + 2 * a * e * cy + e * e * j.y;
    const sc = lerp(1, .7, e);
    s.el.style.transform = `translate(${x - s.size / 2}px,${y - s.size / 2}px) scale(${sc})`;
    s.el.style.opacity = u > .9 ? lerp(1, .0, (u - .9) / .1) : 1;
  }
  function starsStep(dt) {
    for (const s of stars) {
      s.t += dt; const u = clamp(s.t / .7, 0, 1);
      placeStar(s, u);
      if (u >= 1) {
        s.done = true; s.el.remove();
        jarN = Math.min(STARS_PER_SCENE, jarN + 1); jarPop = .25;
        buzz([30], "star"); sfx("sfx_star"); log.push("star:land:" + jarN);
        if (jarN >= STARS_PER_SCENE) pendingCelebrate = true;
      }
    }
    stars = stars.filter((s) => !s.done);
  }

  // ---------- celebration + scene change ----------
  function startCelebrate() {
    pendingCelebrate = false; phase = "celebrate"; ct = 0;
    log.push("celebrate:start");
    sfx("sfx_celebrate"); buzz([40, 60, 40, 60, 70], "celebrate", true);
    hearts(); confettiFall();
  }
  function celebrateStep(dt) {
    ct += dt;
    world.v += (0 - world.v) * (1 - Math.exp(-dt / .18));
    moveWorld(world.v * dt);
    bunny.pose = "cheer"; bunny.rot = 0; bunny.sx = bunny.sy = 1;
    // two slow happy hops, 1 s each
    bunny.lift = reduced ? 0 : 36 * Math.abs(Math.sin(Math.PI * ct / 1.0));
    if (ct >= 2.0) startFade();
  }
  function startFade() {
    phase = "fade"; ft = 0; bunny.lift = 0;
    sceneIdx = (sceneIdx + 1) % SCENES.length; stats.scenes++;
    incoming = buildScene(sceneIdx);
    incoming.el.style.opacity = 0;
    stage.insertBefore(incoming.el, shadowEl);
    renderScene(incoming);
    jarEmptySparkles();
    jarN = 0; jarPop = 0;
    sfx("sfx_scene");
    log.push("fade:start:" + SCENES[sceneIdx]);
  }
  function fadeStep(dt) {
    ft += dt;
    const e = inOut(clamp(ft / 1.0, 0, 1));
    incoming.el.style.opacity = e;
    bunny.pose = ft < .5 ? "cheer" : "run-2"; bunny.lift = 0; bunny.sx = bunny.sy = 1;
    world.v = 0;
    if (ft >= 1.0) {
      scene.el.remove();
      obstacles.forEach((o) => o.el.remove()); obstacles = [];
      scene = incoming; incoming = null;
      scene.el.style.opacity = ""; 
      spawnRel = FIRST_REL; spawned = 0; phase = "run"; idleT = 0;
      bunny.mode = "run"; world.v = 0;
      log.push("fade:done:" + scene.name);
    }
  }
  function jarEmptySparkles() {
    const j = jarCenter();
    for (let n = 0; n < 5; n++) {
      const el = img("star-sparkle"), size = 56 * S;
      el.style.width = el.style.height = size + "px"; el.style.left = el.style.top = "0px";
      const x = j.x + (n - 2) * 14 * S, y = j.y + (n % 2 ? 18 : 34) * S;
      fxEl.appendChild(el);
      if (!el.animate) { el.remove(); continue; }
      const a = el.animate([
        { transform: `translate(${x - size / 2}px,${y - size / 2}px) scale(1)`, opacity: .9 },
        { transform: `translate(${x - size / 2 + (n - 2) * 22 * S}px,${y - size / 2 - 70 * S}px) scale(1.3)`, opacity: 0 }],
        { duration: 1000, delay: n * 60, easing: "cubic-bezier(.5,1,.89,1)", fill: "both" });
      a.onfinish = () => el.remove();
    }
  }
  function hearts() {
    const b = bunnyTopLeft();
    const spots = [[-150, 20, 1], [130, 0, .75], [-40, -60, .6], [-250, -110, .55], [250, -90, .7]];
    spots.forEach(([dx, dy, sc], n) => {
      const el = img("heart-soft"), size = 52 * sc * S;
      el.style.width = el.style.height = size + "px"; el.style.left = el.style.top = "0px"; el.style.opacity = 0;
      fxEl.appendChild(el);
      const x = L.bunnyX + dx * S, y = b.y + b.bw * .3 + dy * S;
      if (!el.animate) { el.remove(); return; }
      const a = el.animate([
        { transform: `translate(${x - size / 2}px,${y - size / 2}px) scale(.8)`, opacity: 0 },
        { transform: `translate(${x - size / 2}px,${y - size / 2 - 50 * S}px) scale(1)`, opacity: .9, offset: .35 },
        { transform: `translate(${x - size / 2}px,${y - size / 2 - 130 * S}px) scale(1)`, opacity: 0 }],
        { duration: 1900, delay: n * 160, easing: "ease-out", fill: "both" });
      a.onfinish = () => el.remove();
    });
  }
  function confettiFall() {
    if (reduced) {
      for (let n = 0; n < 12; n++) {
        const e = img(CONF[n % 5]); const s = rnd(16, 36) * S;
        e.style.width = e.style.height = s + "px"; e.style.left = rnd(20, L.W - 60) + "px"; e.style.top = rnd(40, L.H - 120) + "px"; e.style.opacity = 0;
        confettiEl.appendChild(e);
        const a = e.animate([{ opacity: 0 }, { opacity: .8, offset: .4 }, { opacity: 0 }], { duration: 1500, delay: n * 40, fill: "both" });
        a.onfinish = () => e.remove();
      }
      return;
    }
    const sizes = [16, 22, 28, 36, 44], total = 30;
    for (let n = 0; n < total; n++) {
      const e = img(CONF[n % 5]); const s = sizes[Math.floor(Math.random() * 5)] * S;
      e.style.width = e.style.height = s + "px"; e.style.left = "0px"; e.style.top = "0px"; e.style.opacity = 0;
      confettiEl.appendChild(e);
      const x0 = rnd(0, L.W - s), y0 = -60, y1 = L.H + 20, dur = rnd(3200, 4400), amp = 24 * S, ph = rnd(0, 6.28), op = rnd(.6, .9);
      const kf = [], N = 20;
      for (let q = 0; q <= N; q++) {
        const f = q / N, t = f * dur;
        kf.push({ offset: f, opacity: op, transform: `translate(${x0 + Math.sin(ph + t / 2400 * 6.2832) * amp}px,${y0 + (y1 - y0) * f}px)` });
      }
      const a = e.animate(kf, { duration: dur, delay: n * (1000 / total), easing: "linear", fill: "both" });
      a.onfinish = () => e.remove();
    }
  }

  // ---------- rendering ----------
  function render() {
    renderScene(scene); if (incoming) renderScene(incoming);
    for (const o of obstacles) placeObstacle(o);
    // bunny
    const b = bunnyTopLeft(), bw = b.bw;
    if (bunnyEl.dataset.pose !== bunny.pose) {
      for (const p in poseEls) poseEls[p].classList.toggle("on", p === bunny.pose);
      bunnyEl.dataset.pose = bunny.pose;
    }
    bunnyEl.style.width = bunnyEl.style.height = bw + "px";
    const tumbling = bunny.pose === "tumble" || bunny.rot !== 0;
    bunnyEl.style.transformOrigin = tumbling ? "50% 57%" : "50% " + (BUNNY_FOOT * 100) + "%";
    bunnyEl.style.transform = `translate(${b.x}px,${b.y}px) rotate(${bunny.rot}deg) scale(${bunny.sx},${bunny.sy})`;
    // shadow
    const lf = clamp(bunny.lift / PEAK, 0, 1), sw = 290 * S * (1 - .4 * lf), sh = 66 * S * (1 - .4 * lf);
    shadowEl.style.width = sw + "px"; shadowEl.style.height = sh + "px";
    shadowEl.style.transform = `translate(${L.bunnyX - sw / 2}px,${L.ground + 6 * S - sh / 2}px)`;
    shadowEl.style.opacity = lerp(.95, .5, lf);
    // jar
    const jp = jarPop > 0 ? 1 + .08 * Math.sin(Math.PI * (1 - jarPop / .25)) : 1;
    jarEl.style.transform = `scale(${jp})`;
    jarEl.style.transformOrigin = "50% 80%";
    jarImgs.forEach((i, n) => i.classList.toggle("on", n === jarN));
    // celebration glow behind the jar
    let g = 0;
    if (phase === "celebrate") g = .75 * Math.sin(Math.PI * clamp(ct / 2.0, 0, 1));
    glowEl.style.opacity = g;
  }
  function layoutDom() {
    px(jarEl, L.jar.x, L.jar.y, L.jar.w, L.jar.h);
    const gs = L.jar.w * 1.9, jc = jarCenter();
    px(glowEl, jc.x - gs / 2, jc.y - gs / 2 + 8 * S, gs, gs);
    px(handEl, 0, 0, 140 * S, 175 * S); px(ringEl, 0, 0, 130 * S, 130 * S);
  }

  function applyLayout() {
    const vw = innerWidth, vh = innerHeight;
    const nl = makeLayout(vw, vh);
    const changed = !L || L.portrait !== nl.portrait || L.W !== nl.W || L.H !== nl.H;
    L = nl; S = L.S;
    K = Math.min(vw / L.W, vh / L.H);
    stage.style.width = L.W + "px"; stage.style.height = L.H + "px";
    stage.style.left = (vw - L.W * K) / 2 + "px"; stage.style.top = (vh - L.H * K) / 2 + "px";
    stage.style.transform = `scale(${K})`;
    layoutDom();
    if (!changed) return;
    // rebuild the scene DOM for the new orientation / size, keeping the game state
    const rebuild = (sc) => {
      if (!sc) return null;
      const n = buildScene(sc.idx, sc.off);
      n.el.style.opacity = sc.el.style.opacity;
      sc.el.replaceWith(n.el);
      return n;
    };
    if (!scene) {
      scene = buildScene(sceneIdx);
      stage.insertBefore(scene.el, shadowEl);
    } else {
      const old = scene; scene = rebuild(scene); if (incoming) incoming = rebuild(incoming);
      obstacles.forEach((o) => { o.el.remove(); scene.obsl.appendChild(o.el); sizeObstacle(o); });
      void old;
    }
    if (hintRunning) cancelHint();
  }

  // ---------- tap hint (hand + ring, in empty sky) ----------
  function inWindow() {
    const o = nearestObstacle();
    return !!o && o.rel <= o.win.hi && o.rel >= o.win.lo;
  }
  function placeHand() {
    const hw = 140 * S, hh = 175 * S;
    handEl.style.transform = `translate(${L.hand.x - 59 / 160 * hw}px,${L.hand.y - 18 / 200 * hh}px)`;
  }
  function ringAt(x, y, size, dur) {
    if (!ringEl.animate) return;
    const e = img("tap-ring"); e.style.width = e.style.height = size + "px"; e.style.left = e.style.top = "0px"; e.style.zIndex = 70; e.style.opacity = 0;
    fxEl.appendChild(e);
    const a = e.animate([{ transform: `translate(${x - size / 2}px,${y - size / 2}px) scale(.75)`, opacity: .85 }, { transform: `translate(${x - size / 2}px,${y - size / 2}px) scale(1.15)`, opacity: 0 }],
      { duration: dur, easing: "ease-out", fill: "both" });
    a.onfinish = () => e.remove();
  }
  function cancelHint() {
    if (!hintRunning) { handEl.style.opacity = 0; return; }
    hintRunning = false; handEl.style.transition = "none"; handEl.style.opacity = 0;
  }
  function hintStep(dt) {
    if (!settings.hint) { if (hintRunning) cancelHint(); return; }
    if (!hintRunning) {
      if (phase !== "run" || bunny.mode !== "run") return;
      const wait = firstHint ? 1.2 : 6;
      if (idleT >= wait && (firstHint || inWindow())) {
        hintRunning = true; hintT = 0; hintLoops = 0; firstHint = false; placeHand(); log.push("hint:start");
        handEl.style.transition = "none";
      }
      return;
    }
    hintT += dt;
    // each loop is 1.8 s: hand fades in (0-.2), taps with a ring (.3), fades out (.9-1.2), gap
    const lt = hintT - hintLoops * 1.8;
    let op = 0;
    if (lt < .2) op = lt / .2; else if (lt < .9) op = 1; else if (lt < 1.2) op = 1 - (lt - .9) / .3;
    handEl.style.opacity = clamp(op, 0, 1);
    const press = lt > .3 && lt < .55 ? 6 * S : 0;
    const hw = 140 * S, hh = 175 * S;
    handEl.style.transform = `translate(${L.hand.x - 59 / 160 * hw}px,${L.hand.y - 18 / 200 * hh + press}px)`;
    if (lt >= .3 && !hintRung) { hintRung = true; ringAt(L.hand.x, L.hand.y, 130 * S, 800); log.push("hint:tap"); }
    if (lt >= 1.8) { hintLoops++; hintRung = false; if (hintLoops >= 3) { hintRunning = false; handEl.style.opacity = 0; idleT = 0; } }
  }

  // ---------- input ----------
  function onTap(e) {
    idleT = 0; cancelHint();
    if (settings.sound) unlockAudio();
    if (e && e.clientX != null && e.target.closest && e.target.closest("#gate")) return;
    if (e && e.clientX != null) {
      const r = stage.getBoundingClientRect();
      const x = (e.clientX - r.left) / K, y = (e.clientY - r.top) / K;
      if (gt - lastTapRing > .3) { lastTapRing = gt; ringAt(x, y, 110 * S, 600); }
    }
    if (phase !== "run" || bunny.mode !== "run") { log.push("tap:ignored"); return; }
    log.push("tap");
    const o = nearestObstacle();
    if (o && o.rel <= o.win.hi && o.rel >= o.win.lo) startJump("clean", o);
    else if (o && o.rel < o.win.lo) startBump(o);      // too late: a soft bump, then a tumble over
    else startJump("free", null);                       // obstacle still far: just a happy hop
  }
  vp.addEventListener("pointerdown", (e) => { if (e.target.closest && e.target.closest("#gate")) return; e.preventDefault(); onTap(e); });
  ["contextmenu", "selectstart", "dragstart", "gesturestart"].forEach((t) => document.addEventListener(t, (e) => e.preventDefault()));
  document.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });

  // ---------- parent gate & panel ----------
  const gate = document.getElementById("gate"), panel = document.getElementById("panel");
  const pbtn = { sound: document.getElementById("p-sound"), haptics: document.getElementById("p-haptics"), hint: document.getElementById("p-hint") };
  function syncPanel() { for (const k in pbtn) pbtn[k].classList.toggle("on", !!settings[k]); }
  let holdTimer = 0, gateId = null;
  function openPanel() {
    cancelHint(); syncPanel();
    panel.classList.add("open"); requestAnimationFrame(() => panel.classList.add("show"));
    log.push("panel:open");
  }
  function closePanel() {
    panel.classList.remove("show");
    setTimeout(() => panel.classList.remove("open"), 220);
    idleT = 0; log.push("panel:close");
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
        if (k === "sound" && settings.sound) { unlockAudio(); sfx("sfx_star"); }
        if (k === "haptics" && settings.haptics) { lastVib = -1; buzz([25], "panel"); }
        if (k === "hint" && !settings.hint) cancelHint();
      });
    }
  }

  // ---------- boot ----------
  function preload() {
    const names = ["ground-shadow", "glow-halo", "hand-hint", "tap-ring", "star-sparkle", "heart-soft"]
      .concat(POSES.map((p) => "bunny-" + p), KINDS.map((k) => "obstacle-" + k), [0, 1, 2, 3, 4, 5].map((n) => "jar-" + n), CONF);
    const pre = L.portrait ? "bg-portrait-" : "bg-";
    SCENES.forEach((s) => ["sky", "far", "mid", "ground"].forEach((l) => names.push(pre + s + "-" + l)));
    return Promise.all(names.map((n) => new Promise((res) => { const i = new Image(); i.onload = i.onerror = res; i.src = A + n + ".svg"; })));
  }
  buildStatic();
  applyLayout();
  spawnLogic();
  render();
  preload().then(() => { stage.classList.add("ready"); idleT = 0; lastFrame = performance.now(); });

  let lastFrame = performance.now(), rafId = 0;
  function frame(now) {
    rafId = requestAnimationFrame(frame);
    if (!stage.classList.contains("ready")) { lastFrame = now; return; }
    const real = Math.min(.05, Math.max(0, (now - lastFrame) / 1000)); lastFrame = now;
    advance(real * TIME_SCALE);
    render();
  }
  // step the simulation by `sec` seconds in <=1/60 s slices
  function advance(sec) {
    let left = sec;
    while (left > 1e-9) { const d = Math.min(1 / 60, left); lastDt = d; update(d); left -= d; }
  }
  if (!MANUAL) rafId = requestAnimationFrame(frame);
  document.addEventListener("visibilitychange", () => { lastFrame = performance.now(); });
  let rz = 0;
  addEventListener("resize", () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { applyLayout(); render(); }); });
  addEventListener("orientationchange", () => setTimeout(() => { applyLayout(); render(); }, 100));

  window.HH = {
    FLAGS, settings, SOUND_EVENTS, log, OBST, BW, BUNNY_BOX, PEAK, T_AIR, V0, HOP_TRAVEL,
    get L() { return L; }, get K() { return K; }, get S() { return S; },
    get phase() { return phase; }, get jarN() { return jarN; }, get sceneName() { return scene.name; }, get sceneIdx() { return sceneIdx; },
    get bunny() { return bunny; }, get world() { return world; }, get stats() { return stats; }, get gt() { return gt; },
    get obstacles() { return obstacles.map((o) => ({ kind: o.kind, rel: o.rel, done: o.done, teach: o.teach, win: o.win, hw: o.hw })); },
    get hintRunning() { return hintRunning; }, get starsFlying() { return stars.length; },
    get jumpKind() { return jump ? jump.kind : null; }, get bumpStage() { return bump ? bump.stage : null; },
    liftAt, hopSpeed, hopDist,
    advance(sec) { advance(sec); render(); },
    // test helper: put a single obstacle `rel` game px ahead of the bunny (no others spawn until a scene change)
    place(kind, rel) {
      obstacles.forEach((o) => o.el.remove()); obstacles = []; spawned = 2; lastKind = kind;
      const o = makeObstacle(rel, kind); obstacles.push(o); spawnRel = rel + 1e6; render();
    },
    tap() { onTap(null); },
    // test helper: step until she is trotting again (no hop, bump or celebration in progress)
    settle() { let g = 0; while ((phase !== "run" || bunny.mode !== "run") && g++ < 2400) { lastDt = 1 / 60; update(1 / 60); } render(); },
    // test helper: step `sec` seconds, recording every step (bunny lift, mode, the obstacles' rel positions)
    trace(sec) {
      const out = []; let left = sec;
      while (left > 1e-9) {
        const d = Math.min(1 / 60, left); lastDt = d; update(d); left -= d;
        out.push({ t: gt, mode: bunny.mode, phase, lift: bunny.lift, v: world.v, jarN, obs: obstacles.map((o) => ({ kind: o.kind, rel: o.rel, hw: o.hw, ch: o.d.ch, done: o.done })) });
      }
      render(); return out;
    },
    get off() { return Object.assign({}, scene.off); },
    bunnyRect() { return bunnyEl.getBoundingClientRect(); },
    stageToClient(x, y) { const r = stage.getBoundingClientRect(); return { x: r.left + x * K, y: r.top + y * K }; },
  };
})();
