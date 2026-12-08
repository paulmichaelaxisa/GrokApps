// Headless-Chrome end-to-end test for Beat Buddies (dev only; not shipped in the Android app).
// Usage: python3 -m http.server 8977 --bind 127.0.0.1 (from beat-buddies/) ; node test/e2e.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER_CORE || "/workspace/dl-tools/node_modules/puppeteer-core");
const BASE = process.env.BASE || "http://127.0.0.1:8977/";
const SHOTS = process.env.SHOTS || "/workspace/beat-buddies-shots/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ok  ", m); } else { fail++; console.log("  FAIL", m); } };
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required"] });

async function open(w, h, q = "") {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !/manifest|favicon|sw\.js|404/i.test(m.text())) errors.push(m.text()); });
  await page.evaluateOnNewDocument(() => { localStorage.clear(); window.__vib = []; navigator.vibrate = (p) => { window.__vib.push(p); return true; }; });
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(BASE + "?dev=1&calib=0" + q, { waitUntil: "load" });
  await page.waitForSelector("#stage.ready");
  page.errors = errors;
  return page;
}
const E = (page, fn, ...a) => page.evaluate(fn, ...a);
const shot = (page, name) => page.screenshot({ path: SHOTS + name });
// design-space point -> client px
async function client(page, x, y) { return E(page, (x, y) => { const L = BB.L, r = document.getElementById("stage").getBoundingClientRect(); return { cx: r.left + (x + L.ox) * L.s, cy: r.top + (y + L.oy) * L.s }; }, x, y); }
async function tap(page, x, y, hold = 40) { const { cx, cy } = await client(page, x, y); await page.mouse.move(cx, cy); await page.mouse.down(); await sleep(hold); await page.mouse.up(); }
async function tapTarget(page, id, hold = 40) {
  const t = await E(page, (id) => { const t = BB.targets().find((t) => t.id === id); return t && { x: t.x + t.w / 2, y: t.y + Math.min(t.h / 2, 120) }; }, id);
  if (!t) throw new Error("no target " + id);
  await tap(page, t.x, t.y, hold);
}
const events = (page, ev) => E(page, (ev) => BB.state.events.filter((e) => !ev || e.ev === ev), ev);

// ------------------------------------------------------------------ landscape
console.log("Landscape 1024x768 (tablet)");
let page = await open(1024, 768);
ok((await E(page, () => getComputedStyle(document.body).backgroundColor)) === "rgb(251, 239, 216)", "background #FBEFD8");
ok((await E(page, () => document.body.innerText.trim())) === "", "no text in the kid UI (labels are SVG art only)");
ok((await E(page, () => BB.state.screen)) === "home", "starts on Home");
ok((await E(page, () => ["door-drums", "door-synth", "door-sing"].every((d) => BB.targets().some((t) => t.id === d && t.w >= 180 && t.h >= 180)))), "3 doors, each tap target >= 180 px");
const S0 = await E(page, () => ({ ...BB.S }));
ok(S0.sound === true && S0.labels === true && S0.layout === "narrow" && S0.idle === 4 && S0.volume === 70, "defaults: sound ON, labels ON, 8 narrow keys, plays on after 4 s, volume 70 %");
await shot(page, "01-home.png");

// first tap unlocks the pre-built AudioContext
await tapTarget(page, "door-drums");
await sleep(500);
ok((await E(page, () => BB.state.screen)) === "drums", "drums door opens Drums");
ok((await E(page, () => BB.actx && BB.actx.state)) === "running", "AudioContext running after the first touch (latencyHint interactive)");
const pads = await E(page, () => BB.targets().filter((t) => t.id.startsWith("pad-")).map((t) => [t.id, t.w, t.h]));
ok(pads.length === 6 && pads.every(([, w, h]) => w >= 280 && h >= 280), "6 animal pads, full-tile 280x282 targets: " + pads.map((p) => p[0].slice(4)).join(", "));
ok((await E(page, () => [...document.querySelectorAll(".label")].filter((l) => l.style.display !== "none").length)) === 6, "6 instrument-name pills shown (labels on)");
// mid-hit screenshot: frog + elephant, with the magic beat on (as in the mockup)
await tapTarget(page, "magic");
await sleep(200);
ok((await events(page, "beat-on")).length === 1, "magic beat toggles on (72 BPM default)");
await sleep(1600);
const beatHits = (await events(page, "hit")).length;
ok(beatHits >= 2, `magic beat plays the frog/bird/elephant/bird loop (${beatHits} beats in ~1.6 s)`);
await tapTarget(page, "pad-frog"); await tapTarget(page, "pad-elephant", 20);
await sleep(70);
await shot(page, "02-drums-midhit.png");
await tapTarget(page, "magic");
ok((await events(page, "beat-off")).length >= 1, "magic beat toggles off");
// rapid re-taps restart (no queueing) and ripples stay capped
for (let i = 0; i < 10; i++) await tapTarget(page, "pad-mouse", 5);
ok((await E(page, () => document.querySelectorAll('.fx1 img[src*="ripple-"]').length)) <= 8, "max 8 live ripples during rapid taps");
ok((await E(page, () => window.__vib.length)) > 0, "haptic tick on hit (vibration on by default)");

// ------------------------------------------------------------------ latency
const lat = await E(page, () => BB.lat.samples.slice());
const h2s = lat.map((s) => s.handlerToStart), i2h = lat.map((s) => s.inputToHandler);
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const base = lat[0].baseLatency, outL = lat[0].outputLatency;
console.log(`  latency samples ${lat.length}: input->handler median ${med(i2h).toFixed(2)} ms (max ${Math.max(...i2h).toFixed(2)}), handler->voice started median ${med(h2s).toFixed(2)} ms (max ${Math.max(...h2s).toFixed(2)}), baseLatency ${(base * 1000).toFixed(1)} ms, outputLatency ${(outL * 1000).toFixed(1)} ms`);
ok(med(h2s) < 5, "sound is started inside pointerdown in < 5 ms (median)");
ok(lat.every((s) => s.state === "running"), "context was running for every measured tap");

// ------------------------------------------------------------------ output ceiling (-12 dBFS) via offline render
const peak = await E(page, async () => {
  const sr = 48000, oc = new OfflineAudioContext(1, sr * 2, sr);
  const au = BBAudio.create(oc, { sound: true, volume: 100, soften: true });
  ["frog", "elephant", "bird", "bear", "cat", "mouse"].forEach((n) => au.drum(n, { when: 0.05, vel: 1 }));
  ["C", "D", "E", "F", "G", "A", "B", "C2"].forEach((n) => au.note(n, { when: 0.05, dur: 1, vel: 1 }));
  const buf = await oc.startRendering(); const d = buf.getChannelData(0); let m = 0; for (const v of d) m = Math.max(m, Math.abs(v));
  const oc2 = new OfflineAudioContext(1, sr, sr); const a2 = BBAudio.create(oc2, { volume: 70 }); a2.note("C", { when: 0.01, dur: .4 });
  const b2 = await oc2.startRendering(); let m2 = 0; for (const v of b2.getChannelData(0)) m2 = Math.max(m2, Math.abs(v));
  return { worst: m, single: m2, cap: BBAudio.CAP, voices: au.voices.filter((v) => !v.off).length };
});
console.log(`  peak: everything at once at 100 % = ${(20 * Math.log10(peak.worst)).toFixed(2)} dBFS; one note at 70 % = ${(20 * Math.log10(peak.single)).toFixed(2)} dBFS`);
ok(peak.worst <= peak.cap + 1e-6, "worst case (6 drums + 8 notes, volume 100 %) never exceeds -12 dBFS");
ok(peak.single > 0.03, "a single note is clearly audible");
ok(peak.voices <= 6, "synth polyphony capped at 6 (oldest stolen)");

// ------------------------------------------------------------------ synth
await tapTarget(page, "home"); await sleep(450);
await tapTarget(page, "door-synth"); await sleep(500);
ok((await E(page, () => BB.state.screen)) === "synth", "synth door opens Synth");
const ks = await E(page, () => BB.keys().map((k) => ({ n: k.n, w: k.w, h: k.h, hw: k.hit.w, src: k.im.getAttribute("src") })));
ok(ks.length === 8 && ks.map((k) => k.n).join() === "C,D,E,F,G,A,B,C2", "8 rainbow keys C to C'");
ok(ks.every((k) => k.w === 112 && k.h === 420 && k.hw === 124), "landscape keys 112x420, tap target widened to 124 (spec deviation from 180, see 4x2 option)");
ok(ks.every((k) => k.src.endsWith("-label.svg")), "key letters shown (labelled key art)");
await tapTarget(page, "key-C"); await tapTarget(page, "key-E"); await sleep(300);
// slide strip drag
{ const a = await client(page, 120, 235), b = await client(page, 640, 235);
  await page.mouse.move(a.cx, a.cy); await page.mouse.down(); for (let i = 1; i <= 10; i++) { await page.mouse.move(a.cx + (b.cx - a.cx) * i / 10, a.cy); await sleep(25); }
  const g = await client(page, keyX(4), 560);
  await sleep(50); await shot(page, "03-synth.png"); await page.mouse.up(); }
function keyX(i) { return 22 + i * 124 + 56; }
ok((await events(page, "slide")).length === 1, "slide strip responds to a drag");
{ const g = await client(page, keyX(4), 560); await page.mouse.move(g.cx, g.cy); await page.mouse.down(); await sleep(80);
  ok((await E(page, () => BB.keys()[4].im.getAttribute("src"))).includes("-down"), "held key shows its pressed (open-mouth) art");
  ok((await E(page, () => document.querySelectorAll(".bub").length)) >= 1, "a note bubble rises from the key");
  await page.mouse.up(); await sleep(60);
  ok(!(await E(page, () => BB.keys()[4].im.getAttribute("src"))).includes("-down"), "key springs back on release"); }

// ------------------------------------------------------------------ song data
const songs = await E(page, () => ({ tw: BB.SONGS.twinkle.steps, row: BB.SONGS.row.steps, M: window.BB_MELODIES }));
ok(songs.tw.length === 42 && songs.tw.reduce((a, s) => a + s.dur, 0) === 48, "Twinkle: 42 taps, 48 beats");
ok(songs.tw.filter((s) => s.phraseEnd).length === 6, "Twinkle: 6 phrases (half note ends each)");
ok(songs.tw.map((s) => s.key).join("") === songs.M.twinkle.notes.map((n) => n.n).join(""), "Twinkle steps match melodies.json note for note");
ok(songs.row.length === 19, "Row: 19 taps");
ok(songs.row.reduce((a, s) => a + s.dur, 0) === 48, "Row: 48 eighths including the two 3-eighth rests");
ok(songs.row[9].rest === 3 && songs.row[18].rest === 3 && songs.row.filter((s) => s.rest).length === 2, "Row: rests after 'stream' (tap 10) and 'dream' (tap 19)");
ok([10, 11, 12, 13].every((i) => songs.row[i].notes.length === 3) && songs.row.filter((s) => s.notes.length === 3).length === 4, "Row: each 'mer-ri-ly' is one tap playing 3 notes");
ok(songs.row.flatMap((s) => s.notes.map((n) => n.n)).join() === songs.M.row.fullNotes.filter((n) => n.n).map((n) => n.n).join(), "Row: notes played across all taps = full melody (28 notes)");
ok(songs.row.map((s) => s.key).join(" ") === "C C C D E E D E F G C2 G E C G F E D C", "Row: tap keys C C C D E | E D E F G | C' G E C | G F E D C");

// ------------------------------------------------------------------ sing-along: picker -> Twinkle with wrong & right taps
await tapTarget(page, "home"); await sleep(450);
await tapTarget(page, "door-sing"); await sleep(500);
ok((await E(page, () => BB.state.screen)) === "picker", "sing door opens the picture-card picker");
await tapTarget(page, "card-twinkle"); await sleep(200);
ok((await E(page, () => BB.state.screen)) === "picker" && (await events(page, "preview")).length === 1, "first card tap previews the melody");
await tapTarget(page, "card-twinkle"); await sleep(500);
ok((await E(page, () => BB.state.screen)) === "sing" && (await E(page, () => BB.state.song.id)) === "twinkle", "second tap starts Twinkle");
ok((await E(page, () => BB.ui.next.n)) === "C", "first note's key glows (C)");
ok((await E(page, () => BB.keys().find((k) => k.box.classList.contains("next")).n)) === "C", "next key lifted + glowing");
// tap: 10 correct keys, then wrong keys / scene taps, mixed
const twKeys = songs.tw.map((s) => s.key);
for (let i = 0; i < 42; i++) {
  const want = twKeys[i];
  if (i === 20) { await sleep(200); await shot(page, "04-twinkle.png"); }
  const kk = i % 3 === 0 ? want : i % 3 === 1 ? "B" : null;
  if (kk) await tapTarget(page, "skey-" + kk, 15); else await tap(page, 512, 300, 15);
  await sleep(i === 41 ? 50 : 40);
}
let steps = await events(page, "step");
ok(steps.length === 42 && steps.map((s) => s.key).join("") === twKeys.join(""), "every tap moves Twinkle on by exactly one step, right key or not (42/42)");
ok(steps.every((s) => s.match === (s.tapped === s.key)), "glowing-key taps flagged as a match (extra bloom); others still play the song's note");
ok(steps.filter((s) => s.tapped === null).length === 14, "taps on the scene (not a key) count too");
ok((await E(page, () => BB.state.events.filter((e) => e.ev === "step").every((e) => !e.auto))), "no auto steps while Liam keeps tapping");
await sleep(1700);
ok((await E(page, () => BB.state.screen)) === "celebrate", "last note triggers the celebration");
await sleep(1100);
await shot(page, "06-celebration.png");
await sleep(3000);
ok((await E(page, () => BB.state.screen)) === "picker" && (await E(page, () => !!document.querySelector(".cardbounce"))), "after ~3.5 s back to the picker with the other song's card bouncing");
ok((await E(page, () => BB.state.picker.sel)) === "row", "Row is pre-selected (tap it or Pip to start)");

// ------------------------------------------------------------------ Row: taps + 4 s auto-advance
await E(page, () => (BB.state.events.length = 0));
await tapTarget(page, "pip-start"); await sleep(500);
ok((await E(page, () => BB.state.song && BB.state.song.id)) === "row", "tapping Pip starts the pre-selected song (Row)");
for (let i = 0; i < 12; i++) { await tapTarget(page, "skey-" + songs.row[i].key, 15); await sleep(40); }
await sleep(250);
await shot(page, "05-row.png");
const tIdle = Date.now();
await E(page, () => (BB.__autoWatch = []));
// wait for the first auto step
let firstAuto = null;
for (let k = 0; k < 70; k++) { await sleep(100); const a = (await events(page, "step")).filter((s) => s.auto); if (a.length) { firstAuto = a[0]; break; } }
const idleMs = firstAuto ? firstAuto.t - (await events(page, "step")).filter((s) => !s.auto).slice(-1)[0].t : null;
ok(firstAuto && idleMs >= 3900 && idleMs <= 4400, `after ~4 s with no tap the song plays the next note itself (${idleMs} ms)`);
ok(firstAuto && firstAuto.i === 12 && firstAuto.key === "E", "auto step continues from where Liam stopped (tap 13, the 'E' triplet)");
await sleep(1600);
const autos = (await events(page, "step")).filter((s) => s.auto);
ok(autos.length >= 2, `then keeps playing on at the song tempo (${autos.length} auto steps)`);
if (autos.length >= 2) ok(Math.abs((autos[1].t - autos[0].t) - 3 * 250) < 120, `auto steps follow the rhythm (triplet group = 3 eighths = 750 ms; got ${autos[1].t - autos[0].t} ms)`);
// a tap hands control back to Liam
await tapTarget(page, "skey-C", 15);
const nAuto = (await events(page, "step")).filter((s) => s.auto).length;
await sleep(2500);
ok((await events(page, "step")).filter((s) => s.auto).length === nAuto, "a tap stops auto-play (waits for the idle time again)");
// finish the song by waiting (auto-play) — never stalls
for (let k = 0; k < 120 && (await E(page, () => BB.state.screen)) === "sing"; k++) await sleep(100);
steps = await events(page, "step");
ok(steps.length === 19 && steps.map((s) => s.key).join(" ") === songs.row.map((s) => s.key).join(" "), "Row finished in 19 steps, in order, mixing taps and auto-play");
const restStep = steps.find((s) => s.i === 18);
ok(restStep && restStep.rest === 3, "rest after 'dream' carried in the step data");
await sleep(400);
ok(["celebrate", "picker"].includes(await E(page, () => BB.state.screen)), "Row ends in the celebration");

// ------------------------------------------------------------------ parent gate (3 s hold on Pip) + label toggle
await E(page, () => BB.goHome()); await sleep(450);
const pp = await E(page, () => BB.ui.pipHold);
{ const c = await client(page, pp.x, pp.y); await page.mouse.move(c.cx, c.cy); await page.mouse.down(); await sleep(1800); await page.mouse.up(); }
ok(!(await E(page, () => BB.panelOpen)), "a 1.8 s hold on Pip does not open the panel");
{ const c = await client(page, pp.x, pp.y); await page.mouse.move(c.cx, c.cy); await page.mouse.down(); await sleep(2850);
  ok(!(await E(page, () => BB.panelOpen)), "still closed at 2.85 s"); await sleep(300);
  ok(await E(page, () => BB.panelOpen), "panel opens after a 3 s hold on Pip"); await page.mouse.up(); }
await sleep(300);
await shot(page, "08-parent-panel.png");
await page.click('[data-k="labels"]');
ok((await E(page, () => BB.S.labels)) === false && (await E(page, () => JSON.parse(localStorage.getItem("bb.settings")).labels)) === false, "names toggle off (saved on the device)");
await page.click('[data-act="close"]'); await sleep(300);
await E(page, () => BB.goDrums()); await sleep(400);
ok((await E(page, () => [...document.querySelectorAll(".label")].every((l) => l.style.display === "none"))), "labels off: drum name pills hidden");
await E(page, () => BB.goSynth()); await sleep(400);
ok((await E(page, () => BB.keys().every((k) => !k.im.getAttribute("src").includes("label")))), "labels off: unlabelled key art (no letters)");
await tapTarget(page, "key-A"); await sleep(50);
ok((await E(page, () => [...document.querySelectorAll(".bub img")].every((i) => !i.getAttribute("src").includes("label")))), "labels off: bubbles without letters");
await E(page, () => { BB.S.labels = true; BB.S.layout = "big"; localStorage.setItem("bb.settings", JSON.stringify(BB.S)); BB.goSynth(); });
await sleep(400);
const big = await E(page, () => BB.keys().map((k) => ({ n: k.n, w: k.w, h: k.h, art: k.art, cx: k.cx, cy: k.cy })));
ok(big.every((k) => k.art === "big" && k.w >= 180 && k.h >= 180), "4x2 big-key layout (parent toggle): every key >= 180x180 (232x300)");
ok(big.filter((k) => k.cy > 400).map((k) => k.n).join() === "C,D,E,F", "4x2: low notes on the bottom row");
await shot(page, "07b-landscape-4x2.png");
ok(page.errors.length === 0, "no page errors" + (page.errors.length ? ": " + page.errors.join(" | ") : ""));
await page.close();

// ------------------------------------------------------------------ portrait fallback
console.log("Portrait 768x1024");
page = await open(768, 1024);
await E(page, () => BB.goSynth()); await sleep(500);
const pk = await E(page, () => ({ portrait: BB.L.portrait, keys: BB.keys().map((k) => ({ n: k.n, w: k.w, h: k.h, art: k.art, cy: k.cy })) }));
ok(pk.portrait && pk.keys.every((k) => k.art === "wide" && k.w === 340 && k.h === 200), "portrait synth uses the 2x4 big keys (340x200)");
ok(pk.keys.find((k) => k.n === "C").cy > pk.keys.find((k) => k.n === "C2").cy, "portrait: low notes at the bottom, high at the top");
{ const t = await E(page, () => { const t = BB.targets().find((t) => t.id === "key-A"); return { x: t.x + t.w / 2, y: t.y + t.h / 2 }; });
  const c = await client(page, t.x, t.y); await page.mouse.move(c.cx, c.cy); await page.mouse.down(); await sleep(150);
  await shot(page, "07-portrait-4x2.png"); await page.mouse.up(); }
await E(page, () => BB.startSong("twinkle")); await sleep(500);
const ps = await E(page, () => BB.keys().map((k) => ({ w: k.w, h: k.h })));
ok(ps.every((k) => k.w >= 170 && k.h >= 180), "portrait sing-along keys are big (4x2, 171x221)");
await shot(page, "09-portrait-twinkle.png");
await E(page, () => BB.goDrums()); await sleep(400);
await shot(page, "10-portrait-drums.png");
await E(page, () => BB.goHome()); await sleep(400);
await shot(page, "11-portrait-home.png");
ok(page.errors.length === 0, "no page errors (portrait)" + (page.errors.length ? ": " + page.errors.join(" | ") : ""));
await page.close();

// ------------------------------------------------------------------ no-strobe check
page = await open(1024, 768);
await E(page, () => BB.startSong("twinkle")); await sleep(500);
const inf = await E(page, () => document.getAnimations().filter((a) => a.effect && a.effect.getTiming().iterations === Infinity).map((a) => a.effect.getTiming().duration));
const cssDur = await E(page, () => [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r.style && r.style.animationDuration && r.style.animationIterationCount === "infinite").map((r) => parseFloat(r.style.animationDuration) * (r.style.animationDuration.endsWith("ms") ? 1 : 1000)));
ok(cssDur.every((d) => d >= 600), `every looping animation lasts >= 600 ms (shortest ${Math.min(...cssDur)} ms; nothing flashes faster than ~3x a second)`);
await page.close();

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
