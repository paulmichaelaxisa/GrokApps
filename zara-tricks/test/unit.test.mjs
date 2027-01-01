// Unit tests for Zara's Tricks state logic. Run: node --test test/unit.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, createAdultHold, normaliseSettings, computeLayout, TRICKS, TIMING, CLIP_FILES } from "../logic.js";

function runUntilIdle(g, t0, limit = 20000) {
  const seen = [];
  for (let t = t0; t <= t0 + limit; t += 20) {
    const s = g.snapshot(t);
    if (seen[seen.length - 1] !== s.phase) seen.push(s.phase);
    if (s.phase === "idle" && t > t0) return { t, seen };
  }
  return { t: null, seen };
}

test("clip manifest covers idle, pet, and all seven tricks", () => {
  assert.ok(CLIP_FILES.idle);
  assert.ok(CLIP_FILES.pet);
  for (const id of TRICKS) assert.ok(CLIP_FILES[id], "missing clip for " + id);
});

test("trick sequence: enter, hold, happy, return, idle", () => {
  const g = createGame();
  const tEnterEnd = 100 + TIMING.enter;
  const tHoldEnd = tEnterEnd + TIMING.hold;
  const tHappyEnd = tHoldEnd + TIMING.happy;
  const tRetEnd = tHappyEnd + TIMING.ret;

  assert.equal(g.snapshot(0).phase, "idle");
  assert.equal(g.requestTrick("sit", 100), true);
  assert.equal(g.snapshot(100).phase, "enter");
  assert.equal(g.snapshot(100).trick, "sit");
  assert.equal(g.snapshot(tEnterEnd - 1).phase, "enter");
  assert.equal(g.snapshot(tEnterEnd).phase, "hold");
  assert.equal(g.snapshot(tHoldEnd - 1).phase, "hold");
  assert.equal(g.snapshot(tHoldEnd).phase, "happy");
  assert.equal(g.snapshot(tHappyEnd - 1).phase, "happy");
  assert.equal(g.snapshot(tHappyEnd).phase, "ret");
  assert.equal(g.snapshot(tRetEnd - 1).phase, "ret");
  const end = g.snapshot(tRetEnd);
  assert.equal(end.phase, "idle");
  assert.equal(end.trick, null);
});

test("every trick returns to rope play; sleep holds longer", () => {
  for (const id of TRICKS) {
    const g = createGame();
    assert.equal(g.requestTrick(id, 0), true);
    const { t, seen } = runUntilIdle(g, 0);
    assert.ok(t !== null, id + " returns home");
    if (id === "play") assert.deepEqual(seen, ["play", "idle"]);
    else assert.deepEqual(seen, ["enter", "hold", "happy", "ret", "idle"]);
    const expected = id === "play" ? TIMING.play : TIMING.enter + (id === "sleep" ? TIMING.holdSleep : TIMING.hold) + TIMING.happy + TIMING.ret;
    assert.ok(Math.abs(t - expected) <= 20, id + " duration " + t + " vs " + expected);
  }
});

test("happy event fires once before returning home", () => {
  const g = createGame();
  g.requestTrick("shake", 0);
  const events = [];
  const total = TIMING.enter + TIMING.hold + TIMING.happy + TIMING.ret + 500;
  for (let t = 0; t < total; t += 16) events.push(...g.update(t));
  assert.deepEqual(events.map((e) => e.type), ["happy", "home"]);
});

test("taps while busy are ignored and never restart the trick", () => {
  const g = createGame();
  const total = TIMING.enter + TIMING.hold + TIMING.happy + TIMING.ret;
  assert.equal(g.requestTrick("jump", 0), true);
  assert.equal(g.requestTrick("jump", 100), false);
  assert.equal(g.requestTrick("sit", 800), false);
  assert.equal(g.requestTrick("sleep", 2000), false);
  assert.equal(g.pet(2500), false);
  assert.equal(g.snapshot(2000).trick, "jump");
  assert.equal(g.snapshot(2000).phase, "hold");
  // after returning home a new tap works
  assert.equal(g.snapshot(total).phase, "idle");
  assert.equal(g.requestTrick("sit", total + 100), true);
});

test("rapid taps: a new action cannot start more than ~3 times a second", () => {
  const g = createGame({ timing: { play: 50, pet: 50 } });
  let started = 0;
  for (let t = 0; t < 1000; t += 40) {
    if (g.requestTrick("play", t)) started++;
  }
  assert.ok(started <= 3, "started " + started + " times in 1s (must be <= 3)");
});

test("petting Zara plays pet reaction and returns to idle", () => {
  const g = createGame();
  assert.equal(g.pet(0), true);
  assert.equal(g.snapshot(500).phase, "pet");
  assert.equal(g.requestTrick("sit", 500), false, "cannot interrupt pet");
  assert.equal(g.snapshot(TIMING.pet).phase, "idle");
});

test("pause freezes the trick timer and resume continues it", () => {
  const g = createGame();
  g.requestTrick("sit", 0);
  g.pause(200);
  assert.equal(g.requestTrick("stand", 5000), false);
  assert.equal(g.snapshot(10000).phase, "enter");
  g.resume(10000);
  assert.equal(g.snapshot(10200).phase, "enter");
  assert.equal(g.snapshot(10300).phase, "hold");
});

test("reset clears the current trick back to idle", () => {
  const g = createGame();
  g.requestTrick("sleep", 0);
  g.reset(1000);
  assert.equal(g.snapshot(1000).phase, "idle");
  assert.equal(g.snapshot(1000).trick, null);
});

test("grown-up panel requires a 3 second hold without sliding off", () => {
  const h = createAdultHold();
  h.start(0, 10, 10);
  assert.equal(h.tick(1500), false);
  assert.equal(h.tick(2999), false);
  assert.equal(h.release(2999), false, "releasing early cancels");

  const h2 = createAdultHold();
  h2.start(0, 10, 10);
  assert.equal(h2.tick(3000), true);
  assert.equal(h2.tick(3100), false, "fires only once");

  const h3 = createAdultHold();
  h3.start(0, 10, 10);
  h3.move(40, 10); // moved more than 20 dp
  assert.equal(h3.tick(3500), false);
  assert.equal(h3.release(3500), false);

  const h4 = createAdultHold();
  h4.start(0, 10, 10);
  h4.move(20, 15); // small movement is fine
  assert.equal(h4.release(3000), true);

  const h5 = createAdultHold();
  h5.start(0, 0, 0);
  h5.cancel();
  assert.equal(h5.tick(4000), false);
});

test("settings are validated and corrupt settings fall back to defaults", () => {
  assert.deepEqual(normaliseSettings(null).buttons, TRICKS);
  assert.equal(normaliseSettings(null).volume, 0.5);
  assert.equal(normaliseSettings("junk").sound, true);
  assert.equal(normaliseSettings({ volume: 7 }).volume, 1);
  assert.equal(normaliseSettings({ volume: -1 }).volume, 0);
  assert.deepEqual(normaliseSettings({ buttons: [] }).buttons, TRICKS, "all disabled -> restore all");
  assert.deepEqual(normaliseSettings({ buttons: ["stand", "sit", "bogus"] }).buttons, ["sit", "stand"]);
});

test("layout keeps buttons >= 120 dp on tablet and common phone landscape", () => {
  for (const [w, h] of [[1280, 800], [1024, 768], [1180, 820], [844, 390], [915, 412], [800, 1280]]) {
    const l = computeLayout(w, h, 7);
    assert.ok(l.size >= 120, w + "x" + h + " size " + l.size);
    for (const b of l.buttons) {
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.size <= w + 0.5, "inside width");
      if (!l.scroll) assert.ok(b.y + b.size <= h + 0.5, "inside height " + w + "x" + h);
    }
    for (let i = 0; i < l.buttons.length; i++) for (let j = i + 1; j < l.buttons.length; j++) {
      const a = l.buttons[i], b = l.buttons[j];
      const sep = a.x + a.size <= b.x + 0.5 || b.x + b.size <= a.x + 0.5 || a.y + a.size <= b.y + 0.5 || b.y + b.size <= a.y + 0.5;
      assert.ok(sep, "buttons overlap");
    }
  }
  const ref = computeLayout(1280, 800, 7);
  assert.equal(ref.size, 144);
  assert.equal(Math.round(ref.buttons[0].x), 52);
});
