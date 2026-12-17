/* Number Train — count animals onto the train (Liam, ~2y, bilateral cochlear implants).
 * Built from Remy's design hand-off (/workspace/number-train/: SPEC.md, assets/ + manifest.json, mockups/).
 *
 * Everything lives on a 1280x800 design canvas (#stage) scaled to "contain" the screen and centred; the sky,
 * hills, ground and track extend past the canvas so letterbox areas are filled. Sprites are Remy's SVGs placed
 * by their viewBox origin, so manifest coordinates (seat centres, plate y, chimney, ...) are used as-is.
 * State machine: Home -> Play(target) -> Boarding* -> Celebration -> Play(next target).
 * No text in the kid UI, no wrong answers, no timers Liam can see, nothing above 3 Hz.
 */
(function () {
  "use strict";
  var VB = window.NT_VB, A = "assets/";
  var qs = new URLSearchParams(location.search);
  var DEV = qs.get("dev") === "1";

  // ---------------------------------------------------------------- settings
  var DEF = Object.assign({ range: 10, style: "tap", order: "seq", focus: 3, sound: "both", calm: false, haptics: true, session: 0 }, window.NT_DEFAULTS || {});
  var KEY = "nt.settings";
  var S = Object.assign({}, DEF);
  try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); for (var k in S) if (sv[k] != null && typeof sv[k] === typeof S[k]) S[k] = sv[k]; } catch (e) {}
  if (DEV) for (var k2 in S) if (qs.has(k2)) { var v = qs.get(k2); S[k2] = typeof S[k2] === "boolean" ? v === "1" : typeof S[k2] === "number" ? +v : v; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  var RM = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) || (DEV && qs.get("rm") === "1");
  var slowK = function () { return S.calm ? 1.3 : 1; };
  var quiet = function () { return S.calm || RM; };   // calm / reduced motion: steam + stars only fade

  // ---------------------------------------------------------------- constants (SPEC.md section 3)
  var RAIL = 566, HOME_RAIL = 540;
  var ANIMALS = ["bunny", "bear", "duck", "frog", "cat", "puppy", "panda", "chick"];
  var NAMES = { bunny: "Bunny", bear: "Bear", duck: "Duck", frog: "Frog", cat: "Cat", puppy: "Puppy", panda: "Panda", chick: "Chick" };
  var TRAY_Y = 688;
  // 1.1.0: the tray shows exactly as many animal cards as the target number (was always 5).
  // 1-5: one row of full-size cards (236x192) at y=688. 6-10: two rows (5 on top, N-5 below) of cards scaled 0.53,
  // laid out as a ten-frame to match the sign's pips. A card that has boarded stays as its dotted outline and is not
  // refilled, so the animals on the cards plus the animals on the train always add up to the target.
  var TRAY_S2 = 0.53, TRAY_PITCH2 = 150, TRAY_ROW2 = [640, 748];
  function traySlots(N) {
    var out = [], i;
    if (N <= 5) {
      for (i = 0; i < N; i++) out.push({ x: 640 + (i - (N - 1) / 2) * 236, y: TRAY_Y, s: 1 });
    } else {
      for (i = 0; i < N; i++) {
        var top = i < 5, k = top ? i : i - 5;
        out.push({ x: 640 + (k - 2) * TRAY_PITCH2, y: TRAY_ROW2[top ? 0 : 1], s: TRAY_S2 });
      }
    }
    return out;
  }
  var STAR_COLS = ["orange", "violet", "mint", "pink", "sun"];
  var HOLD_MS = 3000, IDLE_MS = 12000;

  // ---------------------------------------------------------------- state
  var ST = {
    screen: "home", target: 0, seated: 0, flying: false, queued: null, celebrating: false, leaving: false,
    tray: [], lastBoarded: null, lastInput: performance.now(), idleShown: false, playStart: 0,
    events: [], lat: [], panelOpen: false,
  };
  function ev(name, data) { if (DEV) ST.events.push(Object.assign({ ev: name, t: Math.round(performance.now()) }, data || {})); }

  // ---------------------------------------------------------------- audio
  var actx = null, AU = null, audioLoading = null;
  function ensureAudio() {
    if (!actx) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      try { actx = new C({ latencyHint: "interactive" }); } catch (e) { actx = new C(); }
      AU = NTAudio.create(actx, { mode: S.sound, calm: S.calm });
      loadVoices();
    }
    if (actx.state !== "running") { try { var b = actx.createBuffer(1, 1, actx.sampleRate), s = actx.createBufferSource(); s.buffer = b; s.connect(actx.destination); s.start(0); } catch (e) {} actx.resume().catch(function () {}); }
    return AU;
  }
  function loadVoices() {
    var names = [];
    for (var n = 1; n <= 10; n++) names.push(String(n), n + "-cheer");
    audioLoading = Promise.all(names.map(function (nm) {
      return fetch("audio/" + nm + ".wav").then(function (r) { return r.arrayBuffer(); }).then(function (ab) { return AU.load(nm, ab); }).catch(function () {});
    })).then(function () { ev("voices-ready", { n: Object.keys(AU.buffers).length }); });
  }
  // build the context + decode buffers on load (suspended until the first touch), then resume on first touch
  try { ensureAudio(); } catch (e) {}
  ["pointerdown", "touchstart", "keydown"].forEach(function (t) { addEventListener(t, ensureAudio, { capture: true, passive: true }); });
  function haptic(ms) { if (S.haptics && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) {} }
  function say(n, o) { if (AU) AU.say(n, o); }

  // ---------------------------------------------------------------- DOM helpers
  var vp = document.getElementById("vp"), stage = document.getElementById("stage");
  var world = document.getElementById("world"), scene = document.getElementById("scene"), fxl = document.getElementById("fx"), ui = document.getElementById("ui");
  function el(tag, cls, parent, css) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (css) for (var k in css) e.style[k] = typeof css[k] === "number" ? css[k] + "px" : css[k];
    if (parent) parent.appendChild(e);
    return e;
  }
  // place a sprite so that its SVG origin (0,0) lands on (x, y) at scale s
  function place(node, name, x, y, s) {
    var v = VB[name]; s = s == null ? 1 : s;
    node.style.left = (x + v[0] * s) + "px"; node.style.top = (y + v[1] * s) + "px";
    node.style.width = (v[2] * s) + "px"; node.style.height = (v[3] * s) + "px";
    return node;
  }
  function spr(name, x, y, s, parent, cls) {
    var i = document.createElement("img");
    i.src = A + name; i.alt = ""; i.draggable = false; i.className = "spr" + (cls ? " " + cls : "");
    place(i, name, x, y, s);
    if (parent) parent.appendChild(i);
    return i;
  }
  function hit(parent, x, y, w, h, label, cls) {
    var d = el("div", "hit" + (cls ? " " + cls : ""), parent, { left: x, top: y, width: w, height: h });
    d.setAttribute("role", "button"); d.tabIndex = 0;
    if (label) d.setAttribute("aria-label", label);
    return d;
  }
  function onTap(node, fn) {
    node.addEventListener("pointerdown", function (e) { if (e.button > 0) return; e.preventDefault(); touched(); fn(e); });
    node.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); touched(); fn(e); } });
  }
  function touched() { ST.lastInput = performance.now(); if (ST.idleShown) clearIdle(); }
  function anim(node, frames, opts) { if (!node.animate) return { finished: Promise.resolve() }; var a = node.animate(frames, opts); return a; }
  function later(ms, fn) { return setTimeout(fn, ms); }
  // preload every sprite so swaps never flash
  var preload = [];
  Object.keys(VB).forEach(function (n) { var i = new Image(); i.src = A + n; preload.push(i); });

  // ---------------------------------------------------------------- layout
  var L = { s: 1, ox: 0, oy: 0 };
  function layout() {
    var W = vp.clientWidth || innerWidth, H = vp.clientHeight || innerHeight;
    var s = Math.min(W / 1280, H / 800);
    L = { s: s, ox: (W - 1280 * s) / 2, oy: (H - 800 * s) / 2, W: W, H: H };
    var tf = "translate(" + L.ox + "px," + L.oy + "px) scale(" + s + ")";
    stage.style.transform = tf;
    var pw = document.getElementById("pscale"); if (pw) pw.style.transform = tf;
  }
  addEventListener("resize", layout);

  // ---------------------------------------------------------------- world (sky, clouds, hills, ground, track)
  var land, clouds;
  function strip(name, parent, from, to, mirror) {
    for (var k = from; k <= to; k++) {
      var i = spr(name, k * 1280, 0, 1, parent);
      if (mirror && k % 2) i.style.transform = "scaleX(-1)";
    }
  }
  function buildWorld() {
    el("div", "fill", world, { left: -2600, top: -2000, width: 6480, height: 1300, background: "#FBEFD8" });
    strip("bg-sky.svg", world, -2, 2, true);
    // mirrored sky row above the canvas so 4:3 / portrait letterboxing continues the soft blobs seamlessly
    for (var j = -2; j <= 2; j++) { var up = spr("bg-sky.svg", j * 1280, -800, 1, world); up.style.transform = (j % 2 ? "scaleX(-1) " : "") + "scaleY(-1)"; }
    clouds = el("div", "clouds" + (RM ? "" : " drift"), world);
    strip("bg-clouds.svg", clouds, -2, 4, true);
    land = el("div", "land", world);
    strip("bg-hills.svg", land, -2, 2, true);
    el("div", "fill", land, { left: -2600, top: RAIL + 24, width: 6480, height: 1400, background: "#C2DFA9" });
    el("div", "fill", land, { left: -2600, top: RAIL + 24, width: 6480, height: 12, background: "#D4EBBE" });
    for (var k = -2; k <= 2; k++) spr("bg-track.svg", k * 1280 - (k ? 16 : 0) * 0, RAIL, 1, land, "track");
  }
  function setRail(r) { land.style.transform = "translateY(" + (r - RAIL) + "px)"; }

  // ---------------------------------------------------------------- the train (SPEC.md 3.4)
  function buildTrain(N, o) {
    o = o || {};
    var duo = N > 5, pitch = duo ? 88 : 160, ls = duo ? 0.56 : 0.88, R = duo ? 1260 : 1256;
    var ox = R - 412 * ls, oyL = -291 * ls + 2;
    var locoLeft = ox - 12 * ls;
    var cars = [[0, Math.min(N, 5)]]; if (duo) cars.push([5, N - 5]);
    var placed = [], right = locoLeft - 12;
    for (var ci = cars.length - 1; ci >= 0; ci--) { var w = cars[ci][1] * pitch + 44; placed[ci] = { start: cars[ci][0], n: cars[ci][1], x0: right - w, w: w }; right = right - w - 14; }
    var root = el("div", "train");
    var T = { N: N, duo: duo, pitch: pitch, ls: ls, root: root, cars: [], seats: [], asc: duo ? 0.74 : 0.92, plateR: Math.min(34, 0.34 * pitch), left: placed[0].x0, right: R };
    placed.forEach(function (c, ci) {
      var cd = el("div", "car", root, { left: c.x0, top: 0 });
      var bob = el("div", "carbody", cd);
      var kind = "carriage-" + (duo ? "duo" : "solo") + "-" + c.n;
      spr(kind + "-back.svg", 0, 0, 1, bob);
      var an = el("div", "animals", bob);
      spr(kind + "-front.svg", 0, 0, 1, bob);
      var pl = el("div", "plates", bob);
      T.cars.push({ el: cd, body: bob, x0: c.x0, w: c.w, animals: an });
      for (var i = 0; i < c.n; i++) {
        var sx = (duo ? 66 : 102) + pitch * i, idx = c.start + i + 1;
        var seat = { n: idx, car: ci, sx: sx, ax: c.x0 + sx, animals: an, animal: null, name: null, state: "unlit" };
        seat.plate = spr("plate-" + idx + "-unlit.svg", sx, -93, T.plateR / 36, pl, "plate");
        seat.hit = o.noHits ? null : hit(bob, sx - pitch / 2, -250, pitch, 262, "Seat " + idx, "seathit");
        T.seats.push(seat);
      }
      if (ci < placed.length - 1) el("div", "coupling", root, { left: c.x0 + c.w - 4, top: -60, width: 22, height: 12 });
    });
    var last = placed[placed.length - 1];
    el("div", "coupling", root, { left: last.x0 + last.w - 4, top: -60, width: 20, height: 12 });
    T.locoWrap = el("div", "locowrap", root);
    T.loco = spr("loco-idle.svg", ox, oyL, ls, T.locoWrap, "loco");
    T.locoBox = { x: ox - 12 * ls, y: oyL, w: 424 * ls, h: 297 * ls };
    T.locoHit = o.noHits ? null : hit(root, ox - 12 * ls, oyL - 10, 424 * ls, 300 * ls, "Train engine, tap to toot", "locohit");
    T.chimney = [ox + 306 * ls, oyL + 14 * ls];
    T.puffs = el("div", "puffs", root);
    T.halo = el("div", "halo" + (RM ? " still" : ""));
    return T;
  }
  function setPose(T, pose) { T.loco.src = A + "loco-" + pose + ".svg"; }
  function seatAnimal(T, seat, name, joy) {
    var s = T.asc;
    var wrap = el("div", "seated", null, { left: seat.sx - 100 * s, top: -138 - 184 * s, width: 200 * s, height: 200 * s });
    var img = el("img", "full", wrap); img.alt = ""; img.draggable = false; img.src = A + "animal-" + name + "-" + (joy ? "joy" : "wait") + ".svg";
    seat.animals.appendChild(wrap); seat.animal = wrap; seat.img = img; seat.name = name;
    return wrap;
  }
  function setPlates(T, k, showNext) {
    T.seats.forEach(function (s) {
      var st = s.n <= k ? "lit" : (s.n === k + 1 && showNext ? "next" : "unlit");
      if (st !== s.state) { s.state = st; s.plate.src = A + "plate-" + s.n + "-" + st + ".svg"; }
      if (s.hit) s.hit.setAttribute("aria-label", "Seat " + s.n + (st === "next" ? ", next" : st === "lit" ? ", " + NAMES[s.name] : ""));
    });
    var nx = T.seats[k];
    if (nx && showNext) {
      nx.animals.insertBefore(T.halo, nx.animals.firstChild);
      T.halo.style.left = (nx.sx - 100) + "px"; T.halo.style.top = (-138 - 70 - 100) + "px";
      T.halo.style.display = "";
    } else T.halo.style.display = "none";
  }
  function puff(T, i, scale, delay) {
    var c = T.chimney;
    var p = spr("steam-puff-" + ((i % 3) + 1) + ".svg", c[0], c[1] - 18, scale, T.puffs, "puff");
    p.style.opacity = "0";
    var still = quiet();
    var a = anim(p, still
      ? [{ opacity: 0 }, { opacity: 0.9, offset: 0.2 }, { opacity: 0 }]
      : [{ opacity: 0.95, transform: "translate(0,0) scale(1)" }, { opacity: 0, transform: "translate(-40px,-120px) scale(1.8)" }],
      { duration: 1600 * (still ? 1.2 : 1), delay: delay || 0, easing: "ease-out", fill: "both" });
    a.finished.then(function () { p.remove(); }, function () { p.remove(); });
  }

  // ---------------------------------------------------------------- sign (SPEC.md 3.3)
  var sign = null;
  function buildSign(N, parent) {
    var duo = N > 5, w = duo ? 520 : 480;
    var g = el("div", "sign", parent, { left: 640, top: 132 });
    el("div", "string", g, { left: -w / 2 + 77, top: -150, height: 72 });
    el("div", "string", g, { left: w / 2 - 83, top: -150, height: 72 });
    var img = spr("sign-" + N + "-lit0.svg", 0, 0, 1, g, "signimg");
    var h = hit(g, -w / 2, -86, w, 182, "");
    sign = { el: g, img: img, hit: h, N: N };
    setSign(0);
    onTap(h, function () { say(N, { vol: 0.8 }); bounceNode(img, 0.04); ev("sign-tap", { n: N }); });
    return sign;
  }
  function setSign(k) {
    sign.img.src = A + "sign-" + sign.N + "-lit" + k + ".svg";
    sign.hit.setAttribute("aria-label", "Target " + sign.N + ", " + k + " of " + sign.N + " seated");
  }
  function bounceNode(node, amt) {
    anim(node, [{ transform: "scale(1)" }, { transform: "scale(" + (1 + amt) + "," + (1 - amt) + ")" }, { transform: "scale(" + (1 - amt / 2) + "," + (1 + amt) + ")" }, { transform: "scale(1)" }],
      { duration: 500, easing: "ease-out" });
  }

  // ---------------------------------------------------------------- UI: home button, sun (hold 3 s)
  var homeBtn, sunWrap, ring, ringArc;
  function buildUI() {
    homeBtn = el("div", "homebtn", ui);
    spr("home-button.svg", 66, 66, 1, homeBtn);
    var hh = hit(homeBtn, 66 - 70, 66 - 70, 140, 140, "Home");
    onTap(hh, function () { goHome(); });
    sunWrap = el("div", "sunwrap", ui);
    var sun = spr("sun-mascot.svg", 1214, 62, 1, sunWrap, "sun");
    var ns = "http://www.w3.org/2000/svg";
    ring = document.createElementNS(ns, "svg"); ring.setAttribute("viewBox", "-70 -70 140 140"); ring.setAttribute("class", "ring");
    ring.style.left = (1214 - 70) + "px"; ring.style.top = (62 - 70) + "px";
    var bg = document.createElementNS(ns, "circle"); bg.setAttribute("r", "60"); bg.setAttribute("fill", "none"); bg.setAttribute("stroke", "#E2C89A"); bg.setAttribute("stroke-width", "8"); bg.setAttribute("opacity", ".5");
    ringArc = document.createElementNS(ns, "circle"); ringArc.setAttribute("r", "60"); ringArc.setAttribute("fill", "none"); ringArc.setAttribute("stroke", "#F6C453");
    ringArc.setAttribute("stroke-width", "10"); ringArc.setAttribute("stroke-linecap", "round"); ringArc.setAttribute("pathLength", "100");
    ringArc.setAttribute("stroke-dasharray", "0 100"); ringArc.setAttribute("transform", "rotate(-90)");
    ring.appendChild(bg); ring.appendChild(ringArc); sunWrap.appendChild(ring);
    var sh = hit(sunWrap, 1214 - 70, 62 - 70, 140, 140, "Grown-up settings: press and hold for 3 seconds", "sunhit");
    var t0 = 0, raf = 0, holding = false;
    function step() {
      if (!holding) return;
      var p = Math.min(1, (performance.now() - t0) / HOLD_MS);
      ringArc.setAttribute("stroke-dasharray", (p * 100).toFixed(1) + " 100");
      if (p >= 1) { stop(); openPanel(); return; }
      raf = requestAnimationFrame(step);
    }
    function stop() { holding = false; cancelAnimationFrame(raf); ring.classList.remove("on"); ringArc.setAttribute("stroke-dasharray", "0 100"); }
    sh.addEventListener("pointerdown", function (e) {
      e.preventDefault(); touched();
      try { sh.setPointerCapture(e.pointerId); } catch (x) {}
      holding = true; t0 = performance.now(); ring.classList.add("on"); raf = requestAnimationFrame(step);
    });
    function release() { if (!holding) return; var dt = performance.now() - t0; stop(); if (dt < 400) sparkle(); }
    sh.addEventListener("pointerup", release); sh.addEventListener("pointercancel", function () { stop(); }); sh.addEventListener("lostpointercapture", function () { if (holding) stop(); });
    sh.addEventListener("keydown", function (e) { if (e.key === "Enter") openPanel(); });
    NT_hold = function (ms) { holding = true; t0 = performance.now() - (ms || 0); ring.classList.add("on"); step(); };
  }
  var NT_hold = null;
  function sparkle() {
    ev("sun-sparkle");
    [[-60, 40, "sun"], [10, 74, "pink"], [-70, -10, "mint"]].forEach(function (d, i) {
      var s = spr("star-" + d[2] + ".svg", 1214 + d[0], 62 + d[1], 0.32, fxl, "fxstar");
      var a = anim(s, [{ opacity: 0, transform: "scale(.6)" }, { opacity: 1, transform: "scale(1)", offset: 0.35 }, { opacity: 0, transform: "scale(.9) translateY(-14px)" }],
        { duration: 900, delay: i * 120, fill: "both", easing: "ease-out" });
      a.finished.then(function () { s.remove(); });
    });
  }

  // ---------------------------------------------------------------- Home (mockups/01-home.png)
  var homeTrain = null, homePuffTimer = 0;
  function goHome() {
    clearTimers(); ST.screen = "home"; ST.celebrating = false; ST.flying = false; ST.leaving = false;
    scene.innerHTML = ""; fxl.innerHTML = ""; setRail(HOME_RAIL); homeBtn.style.display = "none";
    var h = el("div", "screen home", scene);
    spr("title.svg", 640, 80, 1, h, "title");
    for (var i = 0; i < 10; i++) {
      var x = 175 + i * 103.3, u = (x - 640) / 470, y = 243 - 50 * (1 - u * u), r = i < 9 ? 44 : 46;
      var w = el("div", "numwrap", h);
      var img = spr("numeral-" + (i + 1) + ".svg", x, y, r / 60, w, "num");
      var nh = hit(w, x - 52, y - 52, 104, 104, "Number " + (i + 1));
      (function (n, im) { onTap(nh, function () { say(n); if (AU) AU.chime(n, { vol: 0.7 }); bounceNode(im, 0.08); ev("numeral-tap", { n: n }); }); })(i + 1, img);
    }
    var T = buildTrain(4, { noHits: true });
    var cxm = (T.left + 1256) / 2, sc = 0.8;
    T.root.style.transform = "translate(" + (640 - cxm * sc) + "px," + HOME_RAIL + "px) scale(" + sc + ")";
    h.appendChild(T.root);
    ["bunny", "bear", "chick", "panda"].forEach(function (nm, j) { var a = seatAnimal(T, T.seats[j], nm, true); if (!RM) a.classList.add("bob", "d" + j); });
    setPlates(T, 4, false); setPose(T, "cheer");
    T.cars[0].body.style.transform = "translateY(-6px)";
    homeTrain = T;
    var lh = hit(h, 640 + (T.locoBox.x - cxm) * sc, HOME_RAIL + T.locoBox.y * sc, T.locoBox.w * sc, T.locoBox.h * sc, "Train engine, tap to toot");
    onTap(lh, function () { toot(homeTrain); });
    [[80, 380, 36, "sun", -10], [1200, 400, 32, "pink", 12], [1140, 420, 24, "mint", 0], [150, 450, 24, "violet", 8]].forEach(function (s, j) {
      var st = spr("star-" + s[3] + ".svg", s[0], s[1], s[2] / 40, h, "star" + (RM ? "" : " twinkle t" + j));
      st.style.rotate = s[4] + "deg";
    });
    var pb = el("div", "playwrap" + (RM ? "" : " breathe"), h);
    spr("btn-play.svg", 640, 690, 88 / 104, pb);
    var ph = hit(h, 640 - 110, 690 - 110, 220, 220, "Play", "playhit");
    onTap(ph, function () { if (AU) AU.hop(); startPlay(); });
    if (!RM) { puff(T, 0, 0.85); homePuffTimer = setInterval(function () { puff(homeTrain, Math.floor(Math.random() * 3), 0.85); }, 3200); }
    ev("screen", { s: "home" });
  }

  // ---------------------------------------------------------------- Play
  var T = null, trayEls = [], playLayer = null, celebLayer = null, timers = [];
  function clearTimers() { timers.forEach(clearTimeout); timers = []; clearInterval(homePuffTimer); homePuffTimer = 0; }
  function tm(ms, fn) { var id = setTimeout(fn, ms); timers.push(id); return id; }
  function nextTarget(prev) {
    var max = S.range === 5 ? 5 : 10;
    if (S.order === "focus") return Math.max(1, Math.min(S.focus, max));
    if (S.order === "random") { var t; do { t = 1 + Math.floor(Math.random() * max); } while (t === prev && max > 1); return t; }
    return prev ? (prev % max) + 1 : 1;
  }
  function startPlay() {
    clearTimers(); ST.screen = "play"; ST.playStart = performance.now();
    var first = DEV && qs.get("start") ? +qs.get("start") : nextTarget(0);
    scene.innerHTML = ""; fxl.innerHTML = ""; setRail(RAIL); homeBtn.style.display = "";
    playLayer = el("div", "screen play", scene);
    loadTarget(first, false);
    ev("screen", { s: "play" });
  }
  function loadTarget(N, rollIn) {
    ST.target = N; ST.seated = 0; ST.flying = false; ST.queued = null; ST.celebrating = false; ST.idleShown = false; ST.lastInput = performance.now();
    if (T) T.root.remove();
    if (sign) sign.el.remove();
    if (celebLayer) { celebLayer.remove(); celebLayer = null; }
    buildSign(N, playLayer);
    T = buildTrain(N);
    T.root.style.transform = "translate(0px," + RAIL + "px)";
    playLayer.insertBefore(T.root, playLayer.firstChild);
    setPlates(T, 0, true);
    T.seats.forEach(function (seat) {
      onTap(seat.hit, function () {
        if (seat.animal) {
          seat.animal.classList.remove("boing"); void seat.animal.offsetWidth; seat.animal.classList.add("boing");
          say(seat.n, { vol: 0.55 }); ev("seated-tap", { n: seat.n });
        } else { say(seat.n, { vol: 0.8 }); bounceNode(seat.plate, 0.08); ev("plate-tap", { n: seat.n }); }
      });
    });
    onTap(T.locoHit, function () { toot(T); });
    if (rollIn) {
      var still = quiet();
      anim(T.root, still ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: "translate(-1400px," + RAIL + "px)" }, { transform: "translate(0px," + RAIL + "px)" }],
        { duration: still ? 500 : 1100, easing: "cubic-bezier(.2,.7,.3,1)" });
      if (!still) for (var i = 0; i < 2; i++) puff(T, i, T.duo ? 0.7 : 1, 300 + i * 300);
    }
    buildTray(N);
    ev("target", { n: N });
  }
  function toot(TT) {
    if (AU) AU.toot();
    setPose(TT, "toot");
    puff(TT, Math.floor(Math.random() * 3), TT.duo ? 0.7 : 0.9);
    clearTimeout(TT.tootT);
    TT.tootT = setTimeout(function () { setPose(TT, ST.celebrating && TT === T ? "cheer" : (TT === homeTrain ? "cheer" : "idle")); }, 600);
    ev("toot");
  }

  // ---------------------------------------------------------------- tray (SPEC.md 3.5)
  // N cards, one per seat of the target: the animals waiting on the cards are the number shown on the sign
  function buildTray(N) {
    trayEls.forEach(function (o) { o.wrap.remove(); });
    trayEls = [];
    var names = [], bag = [];
    while (names.length < N) {
      if (!bag.length) bag = ANIMALS.slice().sort(function () { return Math.random() - 0.5; });
      var nm = bag.pop();
      if (names.length && nm === names[names.length - 1] && bag.length) { bag.unshift(nm); continue; }   // no two neighbours alike
      names.push(nm);
    }
    if (DEV && qs.get("tray")) { var qn = qs.get("tray").split(","); names = names.map(function (a, i) { return qn[i] || a; }); }
    ST.tray = names.slice();
    traySlots(N).forEach(function (sl, i) {
      var s = sl.s, x = sl.x, y = sl.y;
      var wrap = el("div", "card", playLayer, { left: x - 118 * s, top: y - 96 * s, width: 236 * s, height: 192 * s });
      wrap.setAttribute("role", "button"); wrap.tabIndex = 0;
      var empty = el("img", "cardimg empty", wrap, { left: 6 * s, top: 12 * s, width: 224 * s, height: 184 * s }); empty.src = A + "card-empty.svg"; empty.alt = "";
      var img = el("img", "cardimg", wrap, { left: 6 * s, top: 12 * s, width: 224 * s, height: 184 * s }); img.alt = ""; img.draggable = false;
      var c = { wrap: wrap, img: img, i: i, x: x, y: y, s: s, busy: false, boarded: false };
      trayEls.push(c); setCard(c, names[i]);
      bindCard(c);
    });
    ev("tray", { n: N, cards: trayEls.length });
  }
  function setCard(c, name) { ST.tray[c.i] = name; c.name = name; c.img.src = A + "card-" + name + ".svg"; c.wrap.setAttribute("aria-label", NAMES[name] + ", tap to add to the train"); }

  function bindCard(c) {
    var drag = null;
    c.wrap.addEventListener("pointerdown", function (e) {
      if (e.button > 0) return;
      e.preventDefault(); touched();
      if (S.style !== "drag") { tapCard(c); return; }
      if (c.busy || c.boarded || ST.celebrating || ST.leaving || ST.screen !== "play") return;
      try { c.wrap.setPointerCapture(e.pointerId); } catch (x) {}
      drag = { x0: e.clientX, y0: e.clientY, moved: false, sp: null };
      if (AU) AU.hop();
    });
    c.wrap.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (!drag.moved && Math.hypot(dx, dy) > 14) {
        drag.moved = true; c.img.style.opacity = "0";
        drag.sp = hopSprite(c.name, true);
      }
      if (drag.moved) { var p = toDesign(e.clientX, e.clientY); drag.p = p; setHop(drag.sp, p.x, p.y + 60, 0.9, 0); }
    });
    function end(e, cancel) {
      if (!drag) return;
      var d = drag; drag = null;
      if (!d.moved) { if (!cancel) tapCard(c, true); return; }
      var p = d.p || { x: c.x, y: c.y };
      if (!cancel && p.y < Math.min(640, c.y - 48) && ST.seated < ST.target && !ST.flying && !ST.celebrating) { board(c, { x: p.x, y: p.y + 60, sp: d.sp, scale: 0.9 }); ev("drop", { ok: true }); }
      else {   // snap back with a soft hop, no failure sound
        var sx = p.x, sy = p.y + 60, t0 = performance.now(), dur = 380;
        (function back() {
          var t = Math.min(1, (performance.now() - t0) / dur), q = 1 - (1 - t) * (1 - t);
          setHop(d.sp, sx + (c.x - sx) * q, sy + (c.y + 70 * c.s - sy) * q - 60 * 4 * q * (1 - q), 0.9 - 0.02 * q, 0);
          if (t < 1) requestAnimationFrame(back); else { d.sp.remove(); c.img.style.opacity = ""; }
        })();
        ev("drop", { ok: false });
      }
    }
    c.wrap.addEventListener("pointerup", function (e) { end(e, false); });
    c.wrap.addEventListener("pointercancel", function (e) { end(e, true); });
    c.wrap.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); touched(); tapCard(c); } });
  }
  function toDesign(cx, cy) { var r = stage.getBoundingClientRect(); return { x: (cx - r.left) / L.s, y: (cy - r.top) / L.s }; }

  // ---------------------------------------------------------------- boarding (SPEC.md section 4 + timing table)
  function tapCard(c, silentHop) {
    if (ST.screen !== "play" || ST.celebrating || ST.leaving || c.busy || c.boarded) return;   // a boarded card is an empty outline
    if (ST.seated + (ST.flying ? 1 : 0) >= ST.target) return;          // train full: gently ignored
    var t0 = performance.now();
    if (!silentHop && AU) AU.hop();                                      // tap -> sound first (< 50 ms)
    if (DEV && actx) ST.lat.push({ tap: t0, audioAt: performance.now(), base: actx.baseLatency || 0, out: actx.outputLatency || 0 });
    if (ST.flying) {                                                     // queue max 1, never reset anything
      if (ST.queued == null && ST.seated + 2 <= ST.target) { ST.queued = c; c.busy = true; c.wrap.classList.add("queued"); ev("queued", { slot: c.i }); }
      return;
    }
    board(c);
  }
  function hopSprite(name, joy) {
    var d = el("div", "hop", fxl);
    var img = el("img", "full", d); img.alt = ""; img.src = A + "animal-" + name + "-" + (joy ? "joy" : "wait") + ".svg";
    return d;
  }
  function setHop(d, x, y, s, rot) { d.style.transform = "translate(" + (x - 100) + "px," + (y - 184) + "px) rotate(" + rot + "deg) scale(" + s + ")"; }

  function board(c, from) {
    var name = c.name, seat = T.seats[ST.seated], TT = T;
    ST.flying = true; c.busy = true; c.wrap.classList.remove("queued");
    c.img.style.opacity = "0";                                           // card -> card-empty (dotted outline)
    ST.lastBoarded = name;
    var sp = from && from.sp ? from.sp : hopSprite(name, true);
    var x0 = from ? from.x : c.x, y0 = from ? from.y : c.y + 42 * c.s, s0 = from ? from.scale : 0.86 * c.s;
    var x1 = seat.ax, y1 = RAIL - 138, s1 = TT.asc;
    var dur = (RM ? 250 : 800) * slowK(), t0 = performance.now();
    ev("hop", { slot: c.i, seat: seat.n, name: name });
    if (RM) {
      setHop(sp, x1, y1 - 30, s1, 0); sp.style.opacity = "0";
      anim(sp, [{ opacity: 0, transform: sp.style.transform }, { opacity: 1, transform: "translate(" + (x1 - 100) + "px," + (y1 - 184) + "px) scale(" + s1 + ")" }], { duration: dur, fill: "forwards" })
        .finished.then(land, land);
    } else {
      (function frame() {
        var t = Math.min(1, (performance.now() - t0) / dur), p = 1 - (1 - t) * (1 - t);
        setHop(sp, x0 + (x1 - x0) * p, y0 + (y1 - y0) * p - 4 * 190 * p * (1 - p), s0 + (s1 - s0) * p, 8 * (1 - p));
        if (t < 1) requestAnimationFrame(frame); else land();
      })();
    }
    var landed = false;
    function land() {
      if (landed) return; landed = true;
      sp.remove();
      if (TT !== T || ST.screen !== "play") return;
      var a = seatAnimal(TT, seat, name, false);
      a.classList.add("land");
      ST.seated++; ST.flying = false;
      setPlates(TT, ST.seated, ST.seated < ST.target);
      setSign(ST.seated);
      if (AU) { var t = actx.currentTime + 0.005; AU.say(seat.n, { when: t }); AU.chime(seat.n, { when: t + 0.02 }); }
      haptic(10);
      ev("land", { seat: seat.n, name: name });
      tm(300, function () { refill(c); });
      if (ST.seated >= ST.target) tm(650, celebrate);
      else if (ST.queued) { var q = ST.queued; ST.queued = null; tm(120, function () { q.busy = false; tapCard(q, true); }); }
    }
  }
  // 1.1.0: no refill. The boarded animal stays on the train and its card stays a dotted outline,
  // so the number of animals on screen stays equal to the target.
  function refill(c) {
    c.boarded = true; c.busy = false;
    c.wrap.classList.add("boarded");
    c.wrap.setAttribute("aria-label", "Empty card");
  }

  // ---------------------------------------------------------------- celebration (3.5 s, SPEC.md 4.7)
  function celebrate() {
    if (ST.celebrating) return;
    ST.celebrating = true; var N = ST.target, TT = T;
    ev("celebrate", { n: N });
    if (AU) { var t = actx.currentTime + 0.01; AU.say(N, { cheer: true, when: t }); AU.flourish({ when: t + 0.55 }); }
    haptic(40);
    setPose(TT, "cheer");
    setPlates(TT, N, false);
    TT.seats.forEach(function (s, i) { if (s.img) { s.img.src = A + "animal-" + s.name + "-joy.svg"; if (!RM) s.animal.classList.add("cheer", "d" + (i % 4)); } });
    if (!quiet()) TT.cars.forEach(function (c, i) { c.body.classList.add("bounce", i % 2 ? "alt" : "a"); });
    sign.el.classList.add("big");
    trayEls.forEach(function (c) { c.wrap.classList.add("away"); });
    celebLayer = el("div", "celeb", playLayer);
    var left = Math.ceil(N / 2), right = N - left;
    for (var k = 0; k < left; k++) spr("star-" + STAR_COLS[k % 5] + ".svg", 640 - 140 - k * 94, 700, 1, celebLayer, "cstar").style.rotate = (-8 + k * 4) + "deg";
    for (k = 0; k < right; k++) spr("star-" + STAR_COLS[(4 - k + 5) % 5] + ".svg", 640 + 140 + k * 94, 700, 1, celebLayer, "cstar").style.rotate = (8 - k * 4) + "deg";
    spr("numeral-" + N + ".svg", 640, 700, 84 / 60, celebLayer, "cnum");
    anim(celebLayer, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: "both" });
    for (var i = 0; i < 4; i++) puff(TT, i, (TT.duo ? 0.9 : 1.1) * (1 + i * 0.15), i * 250);
    [[95, 205, 40, "sun"], [1205, 178, 40, "pink"], [250, 262, 26, "mint"], [1010, 262, 28, "violet"], [160, 98, 22, "violet"], [1140, 120, 22, "sun"], [1060, 40, 22, "mint"], [225, 36, 22, "sun"]]
      .forEach(function (s, j) {
        var st = spr("star-" + s[3] + ".svg", s[0], s[1], s[2] * 1.2 / 40, celebLayer, "fstar");
        var still = quiet(), d = 3000 + (j % 3) * 700;
        anim(st, still ? [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
          : [{ opacity: 0, transform: "translate(0,40px)" }, { opacity: 1, transform: "translate(-10px,0)", offset: 0.25 }, { opacity: 1, transform: "translate(10px,-60px)", offset: 0.65 }, { opacity: 0, transform: "translate(0,-110px)" }],
          { duration: d, delay: j * 60, easing: "ease-in-out", fill: "both" });
      });
    // the loco pulls the full train off to the right, then the next target rolls in
    tm(2650, function () {
      var still = quiet();
      anim(TT.root, still ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: "translate(0px," + RAIL + "px)" }, { transform: "translate(1450px," + RAIL + "px)" }],
        { duration: 850, easing: "cubic-bezier(.5,0,.8,.6)", fill: "forwards" });
    });
    tm(3500, function () {
      sign.el.classList.remove("big");
      if (sessionOver()) { endSession(); return; }
      loadTarget(nextTarget(N), true);
    });
  }

  // ---------------------------------------------------------------- idle hint (> 12 s): glow pulses, first card wiggles once
  function clearIdle() { ST.idleShown = false; if (T) T.halo.classList.remove("pulse"); }
  setInterval(function () {
    var now = performance.now();
    if (ST.screen === "play" && !ST.celebrating && !ST.flying && !ST.leaving && !ST.panelOpen && now - ST.lastInput > IDLE_MS && !ST.idleShown) {
      ST.idleShown = true;
      if (!RM) T.halo.classList.add("pulse");
      var c = trayEls.find(function (o) { return !o.busy && !o.boarded; });
      if (c && !RM) anim(c.img, [{ transform: "rotate(0)" }, { transform: "rotate(-4deg)" }, { transform: "rotate(4deg)" }, { transform: "rotate(-2deg)" }, { transform: "rotate(0)" }], { duration: 1600, easing: "ease-in-out" });
      ev("idle-hint");
    }
    if (ST.screen === "play" && sessionOver() && !ST.flying && !ST.celebrating && !ST.leaving) endSession();
  }, 500);

  // ---------------------------------------------------------------- session timer (invisible to Liam)
  function sessionOver() { return S.session > 0 && ST.screen === "play" && performance.now() - ST.playStart > S.session * 60000; }
  function endSession() {
    if (ST.leaving) return;
    ST.leaving = true; ev("session-end");
    if (AU) AU.chime(1, { vol: 0.8 });
    trayEls.forEach(function (c) { c.wrap.classList.add("away"); });
    var still = quiet();
    anim(T.root, still ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: "translate(0px," + RAIL + "px)" }, { transform: "translate(1450px," + RAIL + "px)" }],
      { duration: still ? 1200 : 2400, easing: "cubic-bezier(.45,0,.7,1)", fill: "forwards" });
    tm(still ? 1300 : 2500, goHome);
  }

  // ---------------------------------------------------------------- grown-up panel (mockups/05-parent-panel.png)
  var panel = document.getElementById("panel");
  function renderPanel() {
    panel.querySelectorAll("[data-k]").forEach(function (b) {
      var k = b.getAttribute("data-k"), v = b.getAttribute("data-v");
      if (b.classList.contains("tg")) { b.setAttribute("aria-checked", S[k] ? "true" : "false"); b.classList.toggle("on", !!S[k]); }
      else { var sel = String(S[k]) === v; b.classList.toggle("sel", sel); b.setAttribute("aria-pressed", sel ? "true" : "false"); }
    });
    panel.querySelectorAll(".fn").forEach(function (b) {
      var n = +b.getAttribute("data-v");
      b.disabled = S.range === 5 && n > 5;
      b.classList.toggle("sel", S.order === "focus" && S.focus === n);
    });
  }
  function openPanel() {
    if (ST.panelOpen) return;
    ST.panelOpen = true; renderPanel(); panel.hidden = false; ev("panel-open");
    ST.panelSnap = JSON.stringify([S.range, S.order, S.focus]);
  }
  function closePanel() {
    panel.hidden = true; ST.panelOpen = false; ev("panel-close");
    ST.lastInput = performance.now();
    if (ST.screen === "play" && !ST.celebrating && !ST.leaving && JSON.stringify([S.range, S.order, S.focus]) !== ST.panelSnap) {
      ST.playStart = ST.playStart || performance.now();
      loadTarget(S.order === "seq" ? nextTarget(0) : nextTarget(ST.target), true);
    }
  }
  panel.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    var k = b.getAttribute("data-k"), v = b.getAttribute("data-v"), act = b.getAttribute("data-act");
    if (act === "close") { closePanel(); return; }
    if (act === "check") { ensureAudio(); if (AU) AU.soundCheck(); return; }
    if (b.classList.contains("fn")) { S.order = "focus"; S.focus = +v; }
    else if (b.classList.contains("tg")) S[k] = !S[k];
    else if (k) S[k] = typeof DEF[k] === "number" ? +v : v;
    if (S.range === 5 && S.focus > 5) S.focus = 5;
    if (k === "session" && ST.screen === "play") ST.playStart = performance.now();
    save(); renderPanel();
    if (AU) { AU.setMode(S.sound); AU.setCalm(S.calm); }
    ev("setting", { k: k || "focus", v: k ? S[k] : S.focus });
  });
  panel.addEventListener("pointerdown", function (e) { if (e.target === panel) closePanel(); });

  // ---------------------------------------------------------------- first-launch volume reminder (adults)
  var vc = document.getElementById("volcheck");
  function maybeVolCheck() {
    var seen = false; try { seen = localStorage.getItem("nt.volcheck") === "1"; } catch (e) {}
    if (DEV && qs.get("volcheck") === "0") seen = true;
    if (DEV && qs.get("volcheck") === "1") seen = false;
    if (!seen) { vc.hidden = false; ev("volcheck-shown"); }
  }
  vc.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.getAttribute("data-act") === "check") { ensureAudio(); if (AU) AU.soundCheck(); ev("soundcheck"); }
    if (b.getAttribute("data-act") === "ok") { vc.hidden = true; try { localStorage.setItem("nt.volcheck", "1"); } catch (x) {} ev("volcheck-done"); }
  });

  // ---------------------------------------------------------------- boot
  layout();
  buildWorld();
  buildUI();
  goHome();
  maybeVolCheck();
  stage.classList.add("ready");
  document.addEventListener("contextmenu", function (e) { e.preventDefault(); });

  if (DEV) window.NT = {
    S: S, state: ST, L: function () { return L; }, T: function () { return T; }, sign: function () { return sign; },
    actx: function () { return actx; }, AU: function () { return AU; }, audioReady: function () { return audioLoading; },
    hold: function (ms) { NT_hold(ms); }, trayEls: function () { return trayEls; }, traySlots: traySlots, RM: RM,
  };

  // Service worker
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }
})();
