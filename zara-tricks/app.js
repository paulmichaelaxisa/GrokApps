// Zara's Tricks — child UI controller (1.1.0 animated video clips + reduced-motion static fallback).
import { TRICKS, CLIP_FILES, createGame, createAdultHold, normaliseSettings, computeLayout, DEFAULT_SETTINGS } from "./logic.js";

const LABELS = {
  play: "Play with rope", sit: "Sit", lie: "Lie down", sleep: "Sleep",
  jump: "Jump", shake: "Shake hands", stand: "Stand"
};
const STORE_KEY = "zara-tricks-settings-v1";

// Per-pose framing for static reduced-motion fallback.
const POSE = {
  play:  { h: 0.80, lift: 0 },
  sit:   { h: 0.92, lift: 0 },
  lie:   { h: 0.50, lift: 0 },
  sleep: { h: 0.66, lift: 0 },
  jump:  { h: 0.80, lift: 0.07 },
  shake: { h: 0.92, lift: 0 },
  stand: { h: 0.90, lift: 0 }
};
const ASPECT = {};
const CLIP_ASPECT = 720 / 540; // 4:3

const $ = (id) => document.getElementById(id);
const app = $("app"), stage = $("stage"), zara = $("zara"), motion = $("motion");
const shadow = $("shadow"), buttonsEl = $("buttons");
const clipWrap = $("clipWrap"), vidIdle = $("vidIdle"), vidAction = $("vidAction");
const poseEls = [$("poseA"), $("poseB")];

const game = createGame();
const adultHold = createAdultHold();
let settings = loadSettings();
let layout = null;
let visible = [];
let front = 0;
let shownPose = "play";
let activeClip = "idle";
let panelOpen = false;
let reducedMotion = false;
const systemReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
const missing = new Set();
const blobUrls = {};
let videoFailed = false;

function loadSettings() {
  try { return normaliseSettings(JSON.parse(localStorage.getItem(STORE_KEY) || "null")); }
  catch (e) { return normaliseSettings(null); }
}
function saveSettings() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
}

// ---------- clock (pausable) ----------
let pausedAt = null, pausedTotal = 0;
function now() {
  const t = performance.now();
  return (pausedAt !== null ? pausedAt : t) - pausedTotal;
}

// ---------- audio ----------
const audio = {
  ctx: null, buffers: {}, current: null, master: null,
  async init() {
    if (this.ctx) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.applyVolume();
      const files = {
        bark: "audio/zara_bark_happy.wav", woof: "audio/zara_woof_soft.wav",
        chew1: "audio/zara_rope_chew_01.wav", chew2: "audio/zara_rope_chew_02.wav"
      };
      await Promise.all(Object.entries(files).map(async ([k, url]) => {
        try {
          const res = await fetch(url);
          const buf = await res.arrayBuffer();
          this.buffers[k] = await this.ctx.decodeAudioData(buf);
        } catch (e) { /* silent fallback */ }
      }));
    } catch (e) { this.ctx = null; }
  },
  applyVolume() {
    if (!this.master) return;
    const v = settings.sound ? settings.volume : 0;
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  },
  play(name) {
    if (!settings.sound || !this.ctx || !this.buffers[name] || panelOpen || pausedAt !== null) return;
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    const t = this.ctx.currentTime;
    let start = t;
    if (this.current) {
      try {
        this.current.gain.gain.cancelScheduledValues(t);
        this.current.gain.gain.setTargetAtTime(0, t, 0.04);
        this.current.src.stop(t + 0.2);
      } catch (e) { /* ignore */ }
      start = t + 0.2;
    }
    const src = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    src.buffer = this.buffers[name];
    g.gain.value = 1;
    src.connect(g); g.connect(this.master);
    src.start(start);
    const entry = { src, gain: g };
    this.current = entry;
    src.onended = () => { if (this.current === entry) this.current = null; };
  },
  fadeOut() {
    if (!this.ctx || !this.current) return;
    const t = this.ctx.currentTime;
    try {
      this.current.gain.gain.setTargetAtTime(0, t, 0.08);
      this.current.src.stop(t + 0.4);
    } catch (e) { /* ignore */ }
    this.current = null;
  }
};

// ---------- video playback ----------
let actionHideTimer = null;
let actionToken = 0;

function useVideo() { return !reducedMotion && !videoFailed; }

function clipSrc(name) { return blobUrls[name] || CLIP_FILES[name]; }

function ensureIdlePlaying() {
  if (!useVideo() || panelOpen || pausedAt !== null) return;
  if (vidIdle.paused) vidIdle.play().catch(() => {});
}

function startActionClip(name) {
  activeClip = name;
  app.dataset.clip = name;
  if (!useVideo()) return;
  clearTimeout(actionHideTimer);
  const tok = ++actionToken;
  const src = clipSrc(name);
  vidAction.classList.remove("active");
  if (vidAction.dataset.clip !== name || !vidAction.src) {
    vidAction.dataset.clip = name;
    vidAction.src = src;
    vidAction.load();
  }
  const reveal = () => {
    if (tok !== actionToken || !useVideo()) return;
    try { vidAction.currentTime = 0; } catch (e) { /* ignore */ }
    const p = vidAction.play();
    if (p && p.catch) p.catch(() => {});
    vidAction.classList.add("active");
  };
  if (vidAction.readyState >= 2) {
    reveal();
  } else {
    vidAction.addEventListener("loadeddata", reveal, { once: true });
    const p = vidAction.play();
    if (p && p.catch) p.catch(() => {});
  }
}

function stopActionClip() {
  activeClip = "idle";
  app.dataset.clip = "idle";
  actionToken++;
  ensureIdlePlaying();
  vidAction.classList.remove("active");
  clearTimeout(actionHideTimer);
  actionHideTimer = setTimeout(() => {
    if (activeClip === "idle") {
      try { vidAction.pause(); } catch (e) { /* ignore */ }
    }
  }, 260);
}

function pauseVideos() {
  try { vidIdle.pause(); } catch (e) { /* ignore */ }
  try { vidAction.pause(); } catch (e) { /* ignore */ }
}

function resumeVideos() {
  if (!useVideo() || panelOpen || pausedAt !== null) return;
  ensureIdlePlaying();
  if (activeClip !== "idle" && vidAction.classList.contains("active")) {
    vidAction.play().catch(() => {});
  }
}

function warmClips() {
  // Prefetch all clips into memory blob URLs so trick switches are instant (and also warm the SW cache).
  Object.entries(CLIP_FILES).forEach(([name, url]) => {
    fetch(url)
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => { if (b) blobUrls[name] = URL.createObjectURL(b); })
      .catch(() => {});
  });
}

// ---------- layout ----------
function applyLayout() {
  const W = window.innerWidth, H = window.innerHeight;
  visible = TRICKS.filter((t) => settings.buttons.includes(t) && !missing.has(t));
  if (!visible.length) visible = TRICKS.filter((t) => !missing.has(t));
  layout = computeLayout(W, H, visible.length);
  buttonsEl.classList.toggle("scroll", !!layout.scroll);
  if (layout.scroll) {
    buttonsEl.style.left = "0"; buttonsEl.style.right = "0";
    buttonsEl.style.top = layout.area.y + "px";
    buttonsEl.style.height = layout.area.h + "px";
    buttonsEl.style.bottom = "auto";
  } else {
    buttonsEl.style.left = "0"; buttonsEl.style.right = "0";
    buttonsEl.style.top = "0"; buttonsEl.style.bottom = "0";
    buttonsEl.style.height = "";
  }
  visible.forEach((id, i) => {
    const b = buttonEls[id];
    const p = layout.buttons[i];
    b.hidden = false;
    b.style.width = p.size + "px";
    b.style.height = p.size + "px";
    b.style.left = p.x + "px";
    b.style.top = (layout.scroll ? p.y - layout.area.y : p.y) + "px";
    b.style.fontSize = p.size + "px";
  });
  TRICKS.forEach((id) => { if (!visible.includes(id)) buttonEls[id].hidden = true; });

  const st = layout.stage;
  stage.style.left = st.x + "px"; stage.style.top = st.y + "px";
  stage.style.width = st.w + "px"; stage.style.height = st.h + "px";
  placePoses();

  const spot = $("adultSpot");
  // On short landscape phones the buttons sit on the right, so the corner spot moves to the top-left.
  const sideMode = layout.mode === "side" || layout.mode === "side-small";
  spot.style.right = sideMode ? "auto" : "0px";
  spot.style.left = sideMode ? "0px" : "auto";
  spot.style.top = "0px";
  app.dataset.layout = layout.mode;
  app.dataset.buttonSize = String(layout.size);
}

const poseState = [{ pose: "play" }, { pose: "play" }];
function groundY() {
  const st = layout.stage;
  return st.h * (layout.mode === "side" || layout.mode === "side-small" ? 0.90 : 0.94);
}
function poseBox(pose) {
  const st = layout.stage;
  const cfg = POSE[pose] || POSE.play;
  const aspect = ASPECT[pose] || 1;
  let h = st.h * cfg.h;
  let w = h * aspect;
  const maxW = st.w * 0.94;
  if (w > maxW) { w = maxW; h = w / aspect; }
  const g = groundY();
  const maxH = g - st.h * 0.04 - cfg.lift * st.h;
  if (h > maxH) { h = maxH; w = h * aspect; }
  const lift = cfg.lift * st.h;
  return { w, h, left: st.w / 2 - w / 2, bottom: st.h - g + lift };
}
function clipBox() {
  const st = layout.stage;
  let h = st.h * 0.98;
  let w = h * CLIP_ASPECT;
  if (w > st.w * 0.98) { w = st.w * 0.98; h = w / CLIP_ASPECT; }
  const left = (st.w - w) / 2;
  const sideMode = layout.mode === "side" || layout.mode === "side-small";
  const top = sideMode ? Math.max(0, (st.h - h) / 2) : Math.max(0, st.h - h);
  return { w, h, left, top };
}
function placePoses() {
  if (!layout) return;
  // Position video wrapper
  const cb = clipBox();
  clipWrap.style.width = cb.w + "px";
  clipWrap.style.height = cb.h + "px";
  clipWrap.style.left = cb.left + "px";
  clipWrap.style.top = cb.top + "px";

  // Position static reduced-motion poses
  poseEls.forEach((el, i) => {
    const box = poseBox(poseState[i].pose);
    el.style.width = box.w + "px";
    el.style.height = box.h + "px";
    el.style.left = box.left + "px";
    el.style.bottom = box.bottom + "px";
  });

  if (useVideo()) {
    const hw = Math.max(cb.w * 0.78, 120);
    const hh = Math.max(cb.h * 0.78, 120);
    zara.style.width = hw + "px";
    zara.style.height = hh + "px";
    zara.style.left = (cb.left + (cb.w - hw) / 2) + "px";
    zara.style.top = (cb.top + (cb.h - hh) / 2) + "px";
  } else {
    const box = poseBox(shownPose);
    const hw = Math.max(box.w, 120), hh = Math.max(box.h, 120);
    const hitH = Math.min(hh + 10, groundY() + 10);
    zara.style.width = hw + "px";
    zara.style.height = hitH + "px";
    zara.style.left = (layout.stage.w / 2 - hw / 2) + "px";
    zara.style.top = (groundY() + 10 - hitH) + "px";
  }
  placeShadow();
}
function placeShadow() {
  const base = poseBox(shownPose);
  const w = base.w * (shownPose === "jump" ? 0.55 : 0.86);
  const h = Math.max(14, layout.stage.h * 0.06);
  shadow.style.width = w + "px";
  shadow.style.height = h + "px";
  shadow.style.left = (layout.stage.w / 2 - w / 2) + "px";
  shadow.style.top = (groundY() - h * 0.45) + "px";
}

// ---------- pose changes (static reduced-motion fallback) ----------
function setPose(pose, fadeMs) {
  if (pose === shownPose) return;
  const from = front;
  const to = 1 - front;
  const elTo = poseEls[to], elFrom = poseEls[from];
  poseState[to].pose = pose;
  elTo.src = "art/zara_" + pose + ".webp";
  elTo.dataset.pose = pose;
  shownPose = pose;
  placePoses();
  elTo.style.transition = "none";
  elTo.style.opacity = "0";
  elTo.style.zIndex = "2";
  elFrom.style.zIndex = "1";
  elFrom.style.opacity = "1";
  void elTo.offsetWidth;
  elTo.style.transition = "opacity " + fadeMs + "ms ease-in-out";
  elTo.style.opacity = "1";
  front = to;
  clearTimeout(elTo._hideTimer);
  elTo._hideTimer = setTimeout(() => { if (front === to) elFrom.style.opacity = "0"; }, fadeMs + 40);
}

// ---------- buttons ----------
const buttonEls = {};
function buildButtons() {
  TRICKS.forEach((id) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn";
    b.dataset.trick = id;
    b.setAttribute("aria-label", LABELS[id]);
    const img = document.createElement("img");
    img.src = "art/btn_" + id + ".webp";
    img.alt = "";
    img.draggable = false;
    img.addEventListener("error", () => { missing.add(id); b.hidden = true; if (layout) applyLayout(); });
    b.appendChild(img);
    buttonsEl.appendChild(b);
    buttonEls[id] = b;
  });
}

function highlight(id, on) {
  TRICKS.forEach((t) => buttonEls[t].classList.toggle("selected", !!(on && t === id)));
}

// ---------- pointer handling ----------
let activePointer = null;
let press = null;

function inside(el, x, y) {
  const r = el.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

function onDown(e) {
  if (panelOpen) return;
  if (activePointer !== null) return;
  activePointer = e.pointerId;
  audio.init();
  ensureIdlePlaying();
  const spot = $("adultSpot");
  if (inside(spot, e.clientX, e.clientY)) {
    press = { kind: "adult", x: e.clientX, y: e.clientY };
    adultHold.start(now(), e.clientX, e.clientY);
    return;
  }
  for (const id of visible) {
    const b = buttonEls[id];
    if (inside(b, e.clientX, e.clientY)) {
      press = { kind: "btn", id, el: b };
      b.classList.add("pressed");
      return;
    }
  }
  if (hitsZara(e.clientX, e.clientY)) {
    press = { kind: "zara", x: e.clientX, y: e.clientY };
    return;
  }
  press = { kind: "none" };
}

function hitsZara(cx, cy) {
  if (!inside(zara, cx, cy)) return false;
  if (useVideo()) return true;
  const el = poseEls[front];
  const r = el.getBoundingClientRect();
  const m = 20;
  return cx >= r.left - m && cx <= r.right + m && cy >= r.top - m && cy <= r.bottom + m;
}

function onMove(e) {
  if (e.pointerId !== activePointer || !press) return;
  if (press.kind === "adult") {
    adultHold.move(e.clientX, e.clientY);
    if (!adultHold.holding()) { press = null; hideProgress(); }
  } else if (press.kind === "btn") {
    if (!inside(press.el, e.clientX, e.clientY)) {
      press.el.classList.remove("pressed");
      press.cancelled = true;
    }
  }
}

function onUp(e) {
  if (e.pointerId !== activePointer) return;
  activePointer = null;
  const p = press; press = null;
  if (!p) return;
  if (p.kind === "adult") {
    const open = adultHold.release(now());
    hideProgress();
    if (open) openPanel();
    return;
  }
  if (panelOpen) return;
  if (p.kind === "btn") {
    p.el.classList.remove("pressed");
    if (p.cancelled || e.type === "pointercancel" || !inside(p.el, e.clientX, e.clientY)) return;
    const ok = game.requestTrick(p.id, now());
    if (ok) highlight(p.id, true);
    return;
  }
  if (p.kind === "zara") {
    if (e.type === "pointercancel") return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 20) return;
    game.pet(now());
  }
}

function hideProgress() {
  $("adultSpot").classList.remove("showprog");
  $("adultProg").style.strokeDashoffset = "125.66";
}

// ---------- animation loop ----------
let lastActionKey = "idle:null";
let chewTimer = 0, nextChew = 9000;
let scheduledAudio = null; // { at: number, sound: string }

function frame() {
  const t = now();
  game.update(t);
  const snap = game.snapshot(t);

  // Determine desired pose (for static fallback & dataset.pose) and desired clip
  let wantPose = "play";
  if (snap.trick && snap.trick !== "play" && snap.phase !== "ret" && snap.phase !== "idle") wantPose = snap.trick;
  if (wantPose !== shownPose) setPose(wantPose, 500);

  let wantClip = "idle";
  if (snap.phase === "pet") wantClip = "pet";
  else if (snap.phase !== "idle" && snap.trick) wantClip = snap.trick;

  const actionKey = wantClip + ":" + (snap.phase === "idle" ? "idle" : "run");
  if (actionKey !== lastActionKey) {
    lastActionKey = actionKey;
    scheduledAudio = null;
    if (wantClip === "idle") {
      stopActionClip();
    } else {
      startActionClip(wantClip);
      // Sync calm implant-friendly audio to the animated clip
      if (wantClip === "play") {
        audio.play(Math.random() < 0.5 ? "chew1" : "chew2");
        scheduledAudio = { at: t + 1800, sound: "woof" };
      } else if (wantClip === "pet") {
        scheduledAudio = { at: t + 400, sound: "woof" };
      } else if (wantClip === "lie" || wantClip === "sleep") {
        scheduledAudio = { at: t + 2400, sound: "woof" };
      } else {
        scheduledAudio = { at: t + 2200, sound: "bark" };
      }
    }
  }

  if (scheduledAudio && t >= scheduledAudio.at) {
    const snd = scheduledAudio.sound;
    scheduledAudio = null;
    if (snap.phase !== "idle") audio.play(snd);
  }

  const trickActive = !!snap.trick && snap.phase !== "idle";
  if (trickActive) highlight(snap.trick, true);
  else highlight(null, false);

  if (snap.phase === "idle" && !panelOpen && pausedAt === null) {
    if (!chewTimer) chewTimer = t;
    if (t - chewTimer > nextChew) {
      audio.play(Math.random() < 0.5 ? "chew1" : "chew2");
      chewTimer = t;
      nextChew = 8000 + Math.random() * 4000;
    }
  } else {
    chewTimer = 0;
  }

  if (adultHold.holding()) {
    const p = adultHold.progress(t);
    if (p > 0.5 / 3) {
      $("adultSpot").classList.add("showprog");
      $("adultProg").style.strokeDashoffset = String(125.66 * (1 - p));
    }
    if (adultHold.tick(t)) { hideProgress(); press = null; openPanel(); }
  }

  app.dataset.phase = snap.phase;
  app.dataset.trick = snap.trick || "";
  app.dataset.pose = shownPose;
  app.dataset.clip = activeClip;
  app.dataset.mode = useVideo() ? "video" : "static";
  requestAnimationFrame(frame);
}

// ---------- grown-up panel ----------
const adult = $("adult");
function openPanel() {
  if (panelOpen) return;
  panelOpen = true;
  game.pause(now());
  audio.fadeOut();
  pauseVideos();
  adult.hidden = false;
  $("confirm").hidden = true;
  renderPanel();
}
function closePanel() {
  if (!panelOpen) return;
  adult.hidden = true;
  panelOpen = false;
  game.resume(now());
  const snap = game.snapshot(now());
  if (snap.trick && !settings.buttons.includes(snap.trick)) game.reset(now());
  applyLayout();
  resumeVideos();
  activePointer = null; press = null;
}
function renderPanel() {
  $("soundToggle").textContent = settings.sound ? "On" : "Off";
  $("soundToggle").setAttribute("aria-pressed", String(settings.sound));
  const rmOn = settings.reduceMotion || !!(systemReduced && systemReduced.matches);
  $("motionToggle").textContent = rmOn ? "On" : "Off";
  $("motionToggle").setAttribute("aria-pressed", String(settings.reduceMotion));
  $("volume").value = String(Math.round(settings.volume * 100));
  $("volumeVal").textContent = Math.round(settings.volume * 100) + "%";
  const box = $("buttonChoices");
  box.innerHTML = "";
  TRICKS.forEach((id) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "choice";
    b.dataset.trick = id;
    b.setAttribute("aria-pressed", String(settings.buttons.includes(id)));
    const img = document.createElement("img");
    img.src = "art/btn_" + id + ".webp"; img.alt = "";
    const span = document.createElement("span");
    span.textContent = LABELS[id];
    b.appendChild(img); b.appendChild(span);
    b.addEventListener("click", () => {
      const cur = settings.buttons.includes(id);
      if (cur && settings.buttons.length === 1) { $("choiceNote").hidden = false; return; }
      $("choiceNote").hidden = true;
      settings.buttons = cur ? settings.buttons.filter((x) => x !== id) : TRICKS.filter((x) => settings.buttons.includes(x) || x === id);
      saveSettings();
      renderPanel();
    });
    box.appendChild(b);
  });
}
function updateReduced() {
  reducedMotion = settings.reduceMotion || !!(systemReduced && systemReduced.matches);
  app.dataset.reduced = String(reducedMotion);
  app.dataset.mode = useVideo() ? "video" : "static";
  if (useVideo()) resumeVideos();
  else pauseVideos();
  if (layout) placePoses();
}

function wirePanel() {
  $("soundToggle").addEventListener("click", () => {
    settings.sound = !settings.sound; saveSettings(); audio.applyVolume(); renderPanel();
  });
  $("motionToggle").addEventListener("click", () => {
    settings.reduceMotion = !settings.reduceMotion; saveSettings(); updateReduced(); renderPanel();
  });
  $("volume").addEventListener("input", (e) => {
    settings.volume = Number(e.target.value) / 100; saveSettings(); audio.applyVolume();
    $("volumeVal").textContent = Math.round(settings.volume * 100) + "%";
  });
  $("doneBtn").addEventListener("click", closePanel);
  $("resetBtn").addEventListener("click", () => { $("confirm").hidden = false; });
  $("confirmNo").addEventListener("click", () => { $("confirm").hidden = true; });
  $("confirmYes").addEventListener("click", () => {
    settings = normaliseSettings(DEFAULT_SETTINGS);
    saveSettings();
    game.reset(now());
    stopActionClip();
    audio.applyVolume();
    updateReduced();
    $("confirm").hidden = true;
    renderPanel();
    applyLayout();
  });
}

// ---------- lifecycle ----------
function pauseAll() {
  if (pausedAt !== null) return;
  pausedAt = performance.now();
  game.pause(now());
  audio.fadeOut();
  pauseVideos();
}
function resumeAll() {
  if (pausedAt === null) return;
  const t = performance.now();
  pausedTotal += t - pausedAt;
  pausedAt = null;
  if (!panelOpen) {
    game.resume(now());
    resumeVideos();
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pauseAll(); else resumeAll();
});

async function preload() {
  await Promise.all(TRICKS.map((t) => new Promise((resolve) => {
    const im = new Image();
    im.onload = () => { ASPECT[t] = im.naturalWidth / im.naturalHeight; resolve(); };
    im.onerror = () => { if (t !== "play") missing.add(t); resolve(); };
    im.src = "art/zara_" + t + ".webp";
  })));
  await Promise.all(TRICKS.map((t) => new Promise((resolve) => {
    const im = new Image();
    im.onload = resolve;
    im.onerror = () => { missing.add(t); resolve(); };
    im.src = "art/btn_" + t + ".webp";
  })));
  // Wait briefly for idle video metadata/first frame so Zara is animating immediately on ready.
  await new Promise((resolve) => {
    if (vidIdle.readyState >= 2) return resolve();
    const done = () => resolve();
    vidIdle.addEventListener("loadeddata", done, { once: true });
    vidIdle.addEventListener("error", () => { videoFailed = true; resolve(); }, { once: true });
    setTimeout(done, 2500);
  });
}

async function main() {
  buildButtons();
  await preload();
  poseEls[0].src = "art/zara_play.webp";
  poseEls[0].dataset.pose = "play";
  poseEls[0].style.opacity = "1";
  poseEls[0].style.zIndex = "2";
  poseState[0].pose = "play";
  updateReduced();
  applyLayout();
  wirePanel();
  ensureIdlePlaying();
  warmClips();
  app.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  window.addEventListener("resize", applyLayout);
  window.addEventListener("contextmenu", (e) => e.preventDefault());
  requestAnimationFrame(frame);
  app.classList.add("ready");
  window.__zara = {
    game, snapshot: () => game.snapshot(now()), now,
    shownPose: () => shownPose, activeClip: () => activeClip,
    panelOpen: () => panelOpen, settings: () => settings, layout: () => layout
  };
}
main();
