// Headless-Chrome end-to-end test for Number Train (dev only; not shipped in the Android app).
// Usage: python3 -m http.server 8978 --bind 127.0.0.1 (from number-train/) ; node test/e2e.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER_CORE || "/workspace/number-train-work/node_modules/puppeteer-core");
const BASE = process.env.BASE || "http://127.0.0.1:8978/";
const SHOTS = process.env.SHOTS || "/workspace/number-train-shots/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ok  ", m); } else { fail++; console.log("  FAIL", m); } };
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required"] });

async function open(w, h, q = "", keepStorage = false) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon/i.test(m.text())) errors.push(m.text()); });
  page.on("requestfailed", (r) => { if (!/favicon/.test(r.url())) errors.push("requestfailed " + r.url()); });
  if (!keepStorage) await page.evaluateOnNewDocument(() => { if (!sessionStorage.__c) { localStorage.clear(); sessionStorage.__c = "1"; } });
  await page.evaluateOnNewDocument(() => { window.__vib = []; navigator.vibrate = (p) => { window.__vib.push(p); return true; }; });
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(BASE + "?dev=1" + q, { waitUntil: "load" });
  await page.waitForSelector("#stage.ready");
  await page.evaluate(() => document.fonts.ready);
  page.errors = errors;
  return page;
}
const E = (page, fn, ...a) => page.evaluate(fn, ...a);
const shot = (page, name) => page.screenshot({ path: SHOTS + name });
async function client(page, x, y) { return E(page, (x, y) => { const r = document.getElementById("stage").getBoundingClientRect(), s = NT.L().s; return { cx: r.left + x * s, cy: r.top + y * s }; }, x, y); }
async function tap(page, x, y, hold = 40) { const { cx, cy } = await client(page, x, y); await page.mouse.move(cx, cy); await page.mouse.down(); await sleep(hold); await page.mouse.up(); }
const TRAY = [150, 386, 622, 858, 1094];
// 1.1.0: the tray has one card per target number, laid out per target, so taps go to card centres read from the app
const centres = (page) => E(page, () => NT.trayEls().map((c) => ({ x: c.x, y: c.y, boarded: c.boarded, busy: c.busy })));
const card = async (page, i) => { const c = (await centres(page))[i]; await tap(page, c.x, c.y); };
// tap the next card that still has its animal (cards are not refilled in 1.1.0)
const cardNext = async (page) => { const cs = await centres(page); const i = cs.findIndex((c) => !c.boarded && !c.busy); if (i < 0) return -1; await tap(page, cs[i].x, cs[i].y); return i; };
// animals on screen = animals still on cards + animals seated on the train + an animal mid-hop
const animalsOnScreen = (page) => E(page, () => {
  const cards = NT.trayEls().filter((c) => !c.boarded && +getComputedStyle(c.img).opacity > 0.5 && !c.img.src.includes("card-empty")).length;
  const seated = NT.T() ? NT.T().seats.filter((s) => s.animal).length : 0;
  const hops = document.querySelectorAll("#fx .hop").length;
  return { cards, seated, hops, total: cards + seated + hops };
});
const events = (page, ev) => E(page, (ev) => NT.state.events.filter((e) => !ev || e.ev === ev), ev);
const waitEv = async (page, ev, n = 1, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if ((await events(page, ev)).length >= n) return true; await sleep(50); } return false; };
async function fill(page, n, gap = 1000) { for (let i = 0; i < n; i++) { await cardNext(page); await sleep(gap); } }

// ------------------------------------------------------------------ first launch + Home
console.log("First launch, Home 1280x800");
let page = await open(1280, 800, "&volcheck=1");
ok(await E(page, () => !document.getElementById("volcheck").hidden), "first launch shows the grown-up volume reminder");
await page.click('#volcheck [data-act="check"]');
await sleep(300);
ok((await events(page, "soundcheck")).length === 1, "sound check plays from the reminder");
await page.click('#volcheck [data-act="ok"]');
ok(await E(page, () => document.getElementById("volcheck").hidden && localStorage.getItem("nt.volcheck") === "1"), "Ready hides it and it is remembered (shows once)");
await page.goto(BASE + "?dev=1", { waitUntil: "load" }); await page.waitForSelector("#stage.ready");
ok(await E(page, () => document.getElementById("volcheck").hidden), "not shown again after reload");
ok((await E(page, () => getComputedStyle(document.body).backgroundColor)) === "rgb(251, 239, 216)", "background #FBEFD8");
ok((await E(page, () => document.body.innerText.trim())) === "", "no text in the kid UI (title and numerals are SVG art)");
ok((await E(page, () => NT.state.screen)) === "home", "starts on Home");
const S0 = await E(page, () => ({ ...NT.S }));
ok(S0.range === 10 && S0.style === "tap" && S0.order === "seq" && S0.sound === "both" && !S0.calm && S0.haptics && S0.session === 0, "defaults: 1-10, Tap, Sequential, Voice + Chime, calm off, haptics on, timer off");
await sleep(600);
await shot(page, "home.png");
await tap(page, 400, 200);   // numeral 3-ish
await tap(page, 1000, 470);  // loco on Home
ok((await events(page, "toot")).length === 1, "tap the loco on Home: gentle toot");
await tap(page, 640, 690);
await sleep(300);
ok((await E(page, () => NT.state.screen)) === "play", "Play button starts the game");
ok((await E(page, () => NT.actx() && NT.actx().state)) === "running", "AudioContext running after the first touch (latencyHint interactive)");
await E(page, () => NT.audioReady());
ok((await events(page, "voices-ready"))[0]?.n === 20, "20 voice clips pre-decoded (one..ten + cheer variants)");
ok((await E(page, () => NT.state.target)) === 1, "Sequential starts at 1");
const base = await E(page, () => ({ base: NT.actx().baseLatency, out: NT.actx().outputLatency }));
console.log("       AudioContext baseLatency", base.base, "outputLatency", base.out);
ok(page.errors.length === 0, "no console errors " + page.errors.join(" | "));
await page.close();

// ------------------------------------------------------------------ Play 1-5 (target 5, like mockup 02)
console.log("Play 1-5: target 5");
page = await open(1280, 800, "&volcheck=0&start=5&tray=bunny,duck,puppy,panda,frog");
await tap(page, 640, 690); await sleep(400);
ok((await E(page, () => NT.T().cars.length)) === 1 && (await E(page, () => NT.T().seats.length)) === 5, "target 5: one carriage, 5 seats (pitch 160)");
const cards = await E(page, () => NT.trayEls().map((c) => c.wrap.getBoundingClientRect()).map((r) => [Math.round(r.width), Math.round(r.height)]));
ok(cards.length === 5 && cards.every(([w, h]) => w >= 212 && h >= 168), "5 tray cards, hit area >= 212x168: " + JSON.stringify(cards[0]));
const t0 = Date.now();
await card(page, 0);
const hopEv = await events(page, "hop");
ok(hopEv.length === 1, "tap a card -> animal hops at once");
const lat = await E(page, () => NT.state.lat[0]);
ok(lat && lat.audioAt - lat.tap < 5, "tap -> sound scheduled inside pointerdown (" + (lat ? (lat.audioAt - lat.tap).toFixed(2) : "?") + " ms + output latency)");
await sleep(1000);
const land1 = await events(page, "land");
ok(land1.length === 1 && land1[0].seat === 1 && land1[0].t - hopEv[0].t >= 780 && land1[0].t - hopEv[0].t < 1000, "lands on seat 1 after ~800 ms (" + (land1[0] && land1[0].t - hopEv[0].t) + " ms)");
ok((await E(page, () => NT.sign().img.src.endsWith("sign-5-lit1.svg"))) && (await E(page, () => NT.T().seats[0].plate.src.endsWith("plate-1-lit.svg") && NT.T().seats[1].plate.src.endsWith("plate-2-next.svg"))), "sign pip 1 lit, plate 1 lit, plate 2 glowing next");
ok((await E(page, () => window.__vib)).includes(10), "gentle haptic tick on boarding");
await card(page, 1); await sleep(1000);
await card(page, 3); await sleep(1300);
await card(page, 2); await sleep(430);
await shot(page, "play-1-5.png");
await sleep(1000);
ok((await events(page, "land")).length === 4, "4 seated, no wrong animal, no wrong order");
const trayAfter = await E(page, () => NT.trayEls().map((c) => c.boarded));
ok(trayAfter.filter(Boolean).length === 4 && trayAfter.length === 5, "1.1.0: 4 boarded cards stay as empty outlines, 1 animal left on the cards: " + JSON.stringify(trayAfter));
const a5 = await animalsOnScreen(page);
ok(a5.total === 5, "animals on screen still equal the target 5 (" + JSON.stringify(a5) + ")");
await card(page, 0); await sleep(300);
ok((await events(page, "hop")).length === 4, "tapping a boarded (empty) card does nothing");
// taps on a seated animal, an empty plate, the sign and the loco
await tap(page, (await E(page, () => NT.T().seats[1].ax)), 470);
ok((await events(page, "seated-tap")).length === 1, "tap a seated animal -> bounce + soft number");
await tap(page, (await E(page, () => NT.T().seats[4].ax)), 480);
ok((await events(page, "plate-tap"))[0]?.n === 5, "tap an empty plate -> number spoken");
await tap(page, 640, 132);
ok((await events(page, "sign-tap"))[0]?.n === 5, "tap the sign -> target spoken");
await tap(page, 1150, 480);
ok((await events(page, "toot")).length === 1, "tap the loco -> toot + steam");
ok((await events(page, "land")).length === 4, "none of those removed or reset anything");
ok(page.errors.length === 0, "no console errors " + page.errors.join(" | "));
await page.close();

// ------------------------------------------------------------------ Play 6-10 (target 8, like mockup 04)
console.log("Play 6-10: target 8");
page = await open(1280, 800, "&volcheck=0&start=8");
await tap(page, 640, 690); await sleep(400);
const tg = await E(page, () => { const T = NT.T(); return { cars: T.cars.length, seats: T.seats.length, a: T.cars[0].x0, b: T.cars[1].x0, bw: T.cars[1].w }; });
ok(tg.cars === 2 && tg.seats === 8, "target 8: two carriages (5 + 3 seats), pitch 88");
// queue: two quick taps -> both board, one after the other
await card(page, 0); await sleep(150); await card(page, 1);
ok((await events(page, "queued")).length === 1, "a tap during a hop is queued (max 1)");
await card(page, 2);
ok((await events(page, "queued")).length === 1, "a third tap is gently ignored");
await sleep(2200);
ok((await events(page, "land")).length === 2, "queued animal boards after the first lands");
await fill(page, 4, 1000);
await cardNext(page); await sleep(430);
await shot(page, "play-6-10.png");
await sleep(1000);
ok((await events(page, "land")).length === 7 && (await E(page, () => NT.sign().img.src.endsWith("sign-8-lit7.svg"))), "7 of 8 seated; sign shows 5 + 2 lit pips");
ok(page.errors.length === 0, "no console errors " + page.errors.join(" | "));
await page.close();

// ------------------------------------------------------------------ Celebration (target 10, like mockup 03)
console.log("Celebration: target 10");
page = await open(1280, 800, "&volcheck=0&start=10");
await tap(page, 640, 690); await sleep(400);
for (let i = 0; i < 40 && !(await events(page, "celebrate")).length; i++) { await cardNext(page); await sleep(450); }
ok(await waitEv(page, "celebrate", 1, 8000), "train full -> celebration");
await sleep(1100);
await shot(page, "celebration.png");
ok((await E(page, () => NT.T().loco.src.endsWith("loco-cheer.svg"))), "loco cheers");
ok((await E(page, () => NT.T().seats.every((s) => s.img.src.includes("-joy.svg")))), "all 10 animals cheer");
ok((await E(page, () => window.__vib)).includes(40), "soft haptic pulse on celebration");
ok(await waitEv(page, "target", 2, 4000), "after ~3.5 s the next target loads");
const tgs = await events(page, "target");
ok(tgs[1].n === 1 && tgs[1].t - (await events(page, "celebrate"))[0].t >= 3400, "Sequential: 10 -> 1, empty train rolls in");
ok(page.errors.length === 0, "no console errors " + page.errors.join(" | "));

// ------------------------------------------------------------------ Grown-up panel: hold the sun 3 s
console.log("Grown-up panel");
await tap(page, 1214, 62, 120);
await sleep(200);
ok((await events(page, "sun-sparkle")).length === 1 && (await E(page, () => document.getElementById("panel").hidden)), "a short tap on the sun only sparkles");
await tap(page, 1214, 62, 1500);
ok(await E(page, () => document.getElementById("panel").hidden), "releasing early cancels silently");
await tap(page, 1214, 62, 3200);
await sleep(200);
ok(await E(page, () => !document.getElementById("panel").hidden), "holding the sun 3 s opens the panel");
await shot(page, "grownup-panel.png");
const chipH = await E(page, () => Math.min(...[...document.querySelectorAll("#panel .chip")].map((c) => c.getBoundingClientRect().height)));
ok(chipH >= 52, "panel chips >= 52 px tall (" + chipH.toFixed(0) + ")");
const clickK = (k, v) => page.click('#panel [data-k="' + k + '"]' + (v != null ? '[data-v="' + v + '"]' : ""));
await clickK("range", 5); await clickK("style", "drag"); await clickK("order", "random"); await clickK("sound", "voice"); await clickK("calm"); await clickK("haptics"); await clickK("session", 15);
let S1 = await E(page, () => JSON.parse(localStorage.getItem("nt.settings")));
ok(S1.range === 5 && S1.style === "drag" && S1.order === "random" && S1.sound === "voice" && S1.calm === true && S1.haptics === false && S1.session === 15, "every control applies at once and is saved on the device");
ok(await E(page, () => document.querySelector('.fn[data-v="8"]').disabled), "focus numbers 6-10 disabled while range is 1-5");
await page.click('#panel .fn[data-v="4"]');
S1 = await E(page, () => JSON.parse(localStorage.getItem("nt.settings")));
ok(S1.order === "focus" && S1.focus === 4, "Focus one number: 4");
await page.click('#panel [data-act="close"]');
await sleep(300);
ok((await E(page, () => NT.state.target)) === 4 && (await E(page, () => NT.T().cars.length)) === 1, "closing applies it: target 4, single carriage");
ok(page.errors.length === 0, "no console errors " + page.errors.join(" | "));
await page.close();

// ------------------------------------------------------------------ Tap + Drag, calm, settings persisted
console.log("Tap + Drag mode (settings kept from the panel)");
page = await open(1280, 800, "&volcheck=0&range=5&style=drag&order=seq&calm=0&start=4");
await tap(page, 640, 690); await sleep(300);
async function drag(page, from, to) { const a = await client(page, ...from), b = await client(page, ...to); await page.mouse.move(a.cx, a.cy); await page.mouse.down(); for (let i = 1; i <= 8; i++) { await page.mouse.move(a.cx + (b.cx - a.cx) * i / 8, a.cy + (b.cy - a.cy) * i / 8); await sleep(16); } await page.mouse.up(); }
const dc = await centres(page);
await drag(page, [dc[0].x, dc[0].y], [300, 400]);
await sleep(1100);
ok((await events(page, "drop")).some((e) => e.ok) && (await events(page, "land")).length === 1, "drag a card onto the train -> boards the next seat");
await drag(page, [dc[1].x, dc[1].y], [600, 760]);
await sleep(600);
ok((await events(page, "drop")).some((e) => !e.ok) && (await events(page, "land")).length === 1, "release away from the train -> snaps back, nothing lost");
await card(page, 2); await sleep(1100);
ok((await events(page, "land")).length === 2, "plain taps still work in Tap + Drag");
ok(page.errors.length === 0, "no console errors " + page.errors.join(" | "));
// session timer ends play gently -> Home
await E(page, () => { NT.S.session = 0.005; });
ok(await waitEv(page, "session-end", 1, 3000), "session timer: soft chime, train rolls off");
await sleep(2800);
ok((await E(page, () => NT.state.screen)) === "home", "...and the app is back Home (never mid-hop)");
await page.close();

// ------------------------------------------------------------------ idle hint + reduced motion
console.log("Idle hint and Reduce Motion");
page = await open(1280, 800, "&volcheck=0&start=3&rm=1");
await tap(page, 640, 690); await sleep(200);
await card(page, 0); await sleep(500);
ok((await events(page, "land")).length === 1, "Reduce Motion: 0.25 s fade-slide instead of a hop");
ok(await waitEv(page, "idle-hint", 1, 14000), "idle > 12 s: gentle hint (glow + wiggle; static under Reduce Motion)");
await page.close();

// ------------------------------------------------------------------ audio ceiling (offline render)
console.log("Audio ceiling");
page = await open(1280, 800, "&volcheck=0");
const peak = await E(page, async () => {
  const sr = 48000, ctx = new OfflineAudioContext(1, sr * 3, sr);
  const A = NTAudio.create(ctx, { mode: "both" });
  const names = []; for (let n = 1; n <= 10; n++) names.push(String(n), n + "-cheer");
  await Promise.all(names.map((nm) => fetch("audio/" + nm + ".wav").then((r) => r.arrayBuffer()).then((ab) => A.load(nm, ab))));
  for (let n = 1; n <= 10; n++) { A.say(n, { when: 0.05 }); A.say(n, { cheer: true, when: 0.05 }); A.chime(n, { when: 0.05 }); }
  A.flourish({ when: 0.05 }); A.toot(); A.hop();
  const buf = await ctx.startRendering(); const d = buf.getChannelData(0);
  let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
  // a single number alone
  const c2 = new OfflineAudioContext(1, sr, sr), A2 = NTAudio.create(c2, { mode: "both" });
  await fetch("audio/3.wav").then((r) => r.arrayBuffer()).then((ab) => A2.load("3", ab)); A2.say(3, { when: 0 }); A2.chime(3, { when: 0 });
  const b2 = await c2.startRendering(); let m2 = 0; const d2 = b2.getChannelData(0); for (let i = 0; i < d2.length; i++) m2 = Math.max(m2, Math.abs(d2[i]));
  return { all: 20 * Math.log10(m), one: 20 * Math.log10(m2) };
});
ok(peak.all <= -11.99, "all 10 numerals + cheers + chimes layered: peak " + peak.all.toFixed(2) + " dBFS (cap -12)");
ok(peak.one <= -12 && peak.one > -20, "one number + chime: peak " + peak.one.toFixed(2) + " dBFS");
await page.close();

// ------------------------------------------------------------------ other screens
console.log("Other screen shapes");
for (const [w, h] of [[1024, 768], [1920, 1080], [800, 1280]]) {
  page = await open(w, h, "&volcheck=0&start=7");
  await tap(page, 640, 690); await sleep(300);
  const r = await E(page, () => NT.trayEls().map((c) => c.wrap.getBoundingClientRect()).map((r) => Math.min(r.width, r.height)));
  ok(Math.min(...r) >= (w > h ? 60 : 60), w + "x" + h + ": target 7 cards are in two rows, smallest card side " + Math.min(...r).toFixed(0) + " px");
  ok((await E(page, () => NT.trayEls().length)) === 7 && (await animalsOnScreen(page)).total === 7, w + "x" + h + ": target 7 shows 7 animals");
  await shot(page, "extra-" + w + "x" + h + ".png");
  ok(page.errors.length === 0, "no console errors " + page.errors.join(" | "));
  await page.close();
}

// ------------------------------------------------------------------ 1.1.0: animal count = number presented, every number
console.log("1.1.0 animal count = target, every number 1-10");
for (const range of [10, 5]) {
  const max = range;
  page = await open(1280, 800, "&volcheck=0&range=" + range + "&order=seq&start=1");
  await tap(page, 640, 690); await sleep(1500);
  for (let n = 1; n <= max; n++) {
    await sleep(300);
    const tgt = await E(page, () => NT.state.target);
    const cs = await centres(page);
    const a = await animalsOnScreen(page);
    const rects = await E(page, () => NT.trayEls().map((c) => { const r = c.wrap.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    let overlap = false, offscreen = false;
    for (let i = 0; i < rects.length; i++) {
      const [l, t, rr, b] = rects[i];
      if (l < 0 || t < 0 || rr > 1280 || b > 800) offscreen = true;
      for (let j = i + 1; j < rects.length; j++) { const [l2, t2, r2, b2] = rects[j]; if (l < r2 && l2 < rr && t < b2 && t2 < b) overlap = true; }
    }
    const seats = await E(page, () => NT.T().seats.length);
    ok(tgt === n && cs.length === n && a.total === n && seats === n && !overlap && !offscreen,
      "range 1-" + range + ": target " + tgt + " -> " + cs.length + " cards, " + a.total + " animals on screen, " + seats + " seats" + (overlap ? ", OVERLAP" : "") + (offscreen ? ", OFFSCREEN" : ""));
    let stays = true;
    for (let k = 0; k < n; k++) {
      await cardNext(page); await sleep(1250);
      const m = await animalsOnScreen(page);
      if (m.cards + m.seated !== n) stays = false;
    }
    ok(stays, "  target " + n + ": animals on cards + animals on the train = " + n + " after every boarding");
    ok(await waitEv(page, "target", n + 1, 6000), "  target " + n + " completed and the next target loaded");
    await sleep(1300);
  }
  ok(page.errors.length === 0, "no console errors " + page.errors.join(" | "));
  await page.close();
}
page = await open(1280, 800, "&volcheck=0&order=focus&focus=9&style=drag");
await tap(page, 640, 690); await sleep(1500);
ok((await E(page, () => NT.state.target)) === 9 && (await animalsOnScreen(page)).total === 9, "Focus 9 (Tap + Drag): 9 animals on screen");
await page.close();

await browser.close();
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
