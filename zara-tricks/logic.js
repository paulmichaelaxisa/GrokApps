// Zara's Tricks — pure state logic (no DOM). Used by app.js and the unit tests.
//
// Phases: idle -> enter -> hold -> happy -> ret -> idle
//         idle -> play (Play button)  -> idle
//         idle -> pet  (tap on Zara) -> idle
// While Zara is busy, extra taps are ignored (spec section 10, v1 behaviour).

export const TRICKS = ["play", "sit", "lie", "sleep", "jump", "shake", "stand"];

export const TIMING = {
  enter: 500,      // crossfade into the trick (400–600 ms allowed)
  hold: 3000,      // hold the pose
  holdSleep: 5000, // Sleep holds longer
  happy: 900,      // happy reaction
  ret: 500,        // crossfade back to rope play
  play: 1900,      // Play button: chew reaction + soft woof
  pet: 1200,       // tapping Zara
  minStartGap: 350 // a new action can never start more than ~3 times a second
};

export const ADULT_HOLD_MS = 3000;
export const ADULT_MOVE_LIMIT = 20;

export function createGame(opts = {}) {
  const timing = Object.assign({}, TIMING, opts.timing || {});
  let phase = "idle";
  let trick = null;       // trick currently shown (null = rope play)
  let phaseStart = 0;
  let lastStart = -Infinity;
  let paused = false;
  let pauseStart = 0;
  const log = [];

  function holdFor(t) { return t === "sleep" ? timing.holdSleep : timing.hold; }

  function duration(p, t) {
    switch (p) {
      case "enter": return timing.enter;
      case "hold": return holdFor(t);
      case "happy": return timing.happy;
      case "ret": return timing.ret;
      case "play": return timing.play;
      case "pet": return timing.pet;
      default: return Infinity;
    }
  }

  // Advance the clock. Returns list of events that happened.
  function update(now) {
    const events = [];
    if (paused) return events;
    let guard = 0;
    while (phase !== "idle" && now - phaseStart >= duration(phase, trick) && guard++ < 10) {
      const end = phaseStart + duration(phase, trick);
      if (phase === "enter") { phase = "hold"; }
      else if (phase === "hold") { phase = "happy"; events.push({ type: "happy", trick }); }
      else if (phase === "happy") { phase = "ret"; }
      else if (phase === "ret") { events.push({ type: "home", trick }); phase = "idle"; trick = null; }
      else if (phase === "play") {
        if (!trick || trick === "play") { /* stays */ }
        events.push({ type: "home", trick: "play" }); phase = "idle"; trick = null;
      }
      else if (phase === "pet") { events.push({ type: "home", trick: null }); phase = "idle"; }
      phaseStart = end;
    }
    return events;
  }

  function busy() { return phase !== "idle"; }

  function canStart(now) {
    return !paused && phase === "idle" && now - lastStart >= timing.minStartGap;
  }

  function requestTrick(id, now) {
    update(now);
    if (!TRICKS.includes(id)) return false;
    if (!canStart(now)) { log.push({ t: now, id, accepted: false }); return false; }
    lastStart = now;
    trick = id;
    phaseStart = now;
    phase = id === "play" ? "play" : "enter";
    log.push({ t: now, id, accepted: true });
    return true;
  }

  function pet(now) {
    update(now);
    if (!canStart(now)) return false;
    lastStart = now;
    phase = "pet";
    phaseStart = now;
    return true;
  }

  function reset(now) {
    phase = "idle"; trick = null; phaseStart = now; paused = false;
  }

  function pause(now) { if (!paused) { update(now); paused = true; pauseStart = now; } }
  function resume(now) {
    if (paused) { paused = false; phaseStart += now - pauseStart; lastStart += now - pauseStart; }
  }

  function snapshot(now) {
    update(now);
    const d = duration(phase, trick);
    const elapsed = phase === "idle" ? 0 : Math.max(0, now - phaseStart);
    return {
      phase, trick, paused,
      progress: phase === "idle" ? 0 : Math.min(1, elapsed / d),
      elapsed,
      busy: busy()
    };
  }

  return { update, requestTrick, pet, reset, pause, resume, snapshot, busy, log, timing };
}

// Grown-up hold: one continuous hold of 3 s on the corner spot.
export function createAdultHold(opts = {}) {
  const holdMs = opts.holdMs || ADULT_HOLD_MS;
  const moveLimit = opts.moveLimit || ADULT_MOVE_LIMIT;
  let active = false, start = 0, x0 = 0, y0 = 0, opened = false;
  return {
    start(now, x, y) { active = true; opened = false; start = now; x0 = x; y0 = y; },
    move(x, y) {
      if (!active) return;
      if (Math.hypot(x - x0, y - y0) > moveLimit) active = false;
    },
    cancel() { active = false; },
    // returns true exactly once, when the hold reaches 3 s
    tick(now) {
      if (active && !opened && now - start >= holdMs) { opened = true; active = false; return true; }
      return false;
    },
    release(now) {
      const open = active && !opened && now - start >= holdMs;
      active = false;
      return open;
    },
    progress(now) {
      if (!active) return 0;
      return Math.min(1, (now - start) / holdMs);
    },
    holding() { return active; }
  };
}

// Settings: sound, volume, visible buttons, reduced motion.
export const DEFAULT_SETTINGS = { sound: true, volume: 0.5, buttons: TRICKS.slice(), reduceMotion: false };

export function normaliseSettings(raw) {
  const s = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  if (!raw || typeof raw !== "object") return s;
  if (typeof raw.sound === "boolean") s.sound = raw.sound;
  if (typeof raw.volume === "number" && isFinite(raw.volume)) s.volume = Math.min(1, Math.max(0, raw.volume));
  if (typeof raw.reduceMotion === "boolean") s.reduceMotion = raw.reduceMotion;
  if (Array.isArray(raw.buttons)) {
    const b = TRICKS.filter((t) => raw.buttons.includes(t));
    if (b.length) s.buttons = b; // all disabled -> restore all
  }
  return s;
}

// Layout: returns button size, positions and Zara stage rectangle (CSS px == dp).
// Order of preference: one bottom row, two bottom rows, side grid (short landscape),
// portrait grid, then scrolling fallback.
export function computeLayout(W, H, count = 7) {
  const GAP = 16, BIG = 144, MIN = 120;
  const land = W >= H;
  const short = land && H < 500;
  const fits = (cols, rows, size, gap, areaW, areaH) =>
    cols * size + (cols - 1) * gap <= areaW && rows * size + (rows - 1) * gap <= areaH;

  function place(cols, size, gap, areaX, areaY, areaW, areaH, rowsAlignBottom) {
    const rows = Math.ceil(count / cols);
    const totalH = rows * size + (rows - 1) * gap;
    const y0 = rowsAlignBottom ? areaY + areaH - totalH : areaY + (areaH - totalH) / 2;
    const pos = [];
    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / cols);
      const inRow = Math.min(cols, count - r * cols);
      const rowW = inRow * size + (inRow - 1) * gap;
      const x0 = areaX + (areaW - rowW) / 2;
      const c = i - r * cols;
      pos.push({ x: x0 + c * (size + gap), y: y0 + r * (size + gap), size });
    }
    return { pos, rows, cols };
  }

  if (!short && land) {
    // bottom row(s)
    const margin = 24;
    for (const size of [BIG, 136, 128, MIN]) {
      const gap = size >= BIG ? 28 : Math.max(GAP, Math.round(size * 0.18));
      if (count * size + (count - 1) * gap <= W - 2 * margin) {
        const rowH = size + 36;
        const area = { x: margin, y: H - rowH, w: W - 2 * margin, h: size };
        const p = place(count, size, gap, area.x, H - 18 - size, area.w, size, false);
        return { mode: "row", size, gap, buttons: p.pos, stage: { x: 0, y: 0, w: W, h: H - rowH }, scroll: false };
      }
    }
    // two rows 4 + 3
    for (const size of [BIG, 136, 128, MIN]) {
      const gap = Math.max(GAP, 20);
      const rows = Math.ceil(count / 4);
      if (4 * size + 3 * gap <= W - 32 && rows * size + (rows - 1) * gap + 24 <= H * 0.5) {
        const blockH = rows * size + (rows - 1) * gap;
        const p = place(4, size, gap, 16, H - 12 - blockH, W - 32, blockH, false);
        return { mode: "tworows", size, gap, buttons: p.pos, stage: { x: 0, y: 0, w: W, h: H - blockH - 24 }, scroll: false };
      }
    }
  }

  if (short) {
    // Zara left, buttons right. Try grids that keep >= 120.
    const candidates = [[4, 2], [3, 3], [2, 4]];
    for (const size of [BIG, 128, MIN]) {
      for (const gap of [GAP, 12, 8]) {
        for (const [cols, rows] of candidates) {
          if (cols * rows < count) continue;
          const gw = cols * size + (cols - 1) * gap;
          const gh = rows * size + (rows - 1) * gap;
          const stageW = W - gw - 16;
          if (gh <= H - 12 && stageW >= Math.min(300, W * 0.36)) {
            const areaX = W - gw - 8;
            const p = place(cols, size, gap, areaX, 6, gw, H - 12, false);
            return { mode: "side", size, gap, buttons: p.pos, stage: { x: 0, y: 0, w: areaX - 6, h: H }, scroll: false };
          }
        }
      }
    }
    // shrink to fit, never below what fits; report size
    const cols = 4, rows = Math.ceil(count / 4), gap = 10;
    const size = Math.floor(Math.min((H - 16 - (rows - 1) * gap) / rows, (W * 0.6 - (cols - 1) * gap) / cols));
    const gw = cols * size + (cols - 1) * gap;
    const areaX = W - gw - 8;
    const p = place(cols, size, gap, areaX, 8, gw, H - 16, false);
    return { mode: "side-small", size, gap, buttons: p.pos, stage: { x: 0, y: 0, w: areaX - 6, h: H }, scroll: false };
  }

  // portrait
  const top = H * 0.5;
  for (const cols of [4, 3, 2]) {
    for (const size of [BIG, 136, 128, MIN]) {
      const gap = size >= BIG ? 28 : 20;
      const rows = Math.ceil(count / cols);
      if (cols * size + (cols - 1) * gap <= W - 24 && rows * size + (rows - 1) * gap <= H - top - 16) {
        const p = place(cols, size, gap, 12, top, W - 24, H - top - 12, false);
        return { mode: "portrait", size, gap, buttons: p.pos, stage: { x: 0, y: 0, w: W, h: top }, scroll: false };
      }
    }
  }
  // fallback: 2 columns of 120, scroll the button area
  {
    const cols = 2, size = MIN, gap = GAP;
    const rows = Math.ceil(count / cols);
    const p = place(cols, size, gap, 12, top, W - 24, rows * size + (rows - 1) * gap, false);
    return { mode: "scroll", size, gap, buttons: p.pos, stage: { x: 0, y: 0, w: W, h: top }, scroll: true,
      area: { y: top, h: H - top } };
  }
}
