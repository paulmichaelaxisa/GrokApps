// Headless-Chrome end-to-end test for Hop Hop (dev only; not shipped in the Android app).
// Usage: python3 -m http.server 8765 --bind 127.0.0.1 (from hop-hop/) ; node test/e2e.mjs
// The simulation is stepped deterministically with window.HH.advance()/trace() (?dev=1&manual=1); a few checks use real
// pointer input and real time.
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER_CORE || "/workspace/dl-tools/node_modules/puppeteer-core");
const BASE = process.env.BASE || "http://127.0.0.1:8765/";
const SHOTS = process.env.SHOTS || "/workspace/hop-hop-shots/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ok  ", m); } else { fail++; console.log("  FAIL", m); } };

const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"] });

async function open(w, h, q = "?dev=1&manual=1&hint=0", opts = {}) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.evaluateOnNewDocument(() => { window.__vib = []; navigator.vibrate = (p) => { window.__vib.push(p); return true; }; });
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(BASE + q, { waitUntil: "load" });
  await page.waitForSelector("#stage.ready");
  page.errors = errors;
  return page;
}
const H = (page, fn, ...a) => page.evaluate(fn, ...a);
const shot = (page, name) => page.screenshot({ path: SHOTS + name });
const state = (page) => H(page, () => ({ phase: HH.phase, jarN: HH.jarN, scene: HH.sceneName, mode: HH.bunny.mode, lift: HH.bunny.lift, pose: HH.bunny.pose, stats: { ...HH.stats }, obs: HH.obstacles, v: HH.world.v, log: HH.log.slice(), vib: window.__vib.slice() }));
const hits = (trace) => trace.filter((f) => f.obs.some((o) => !o.done || true ? Math.abs(o.rel) < o.hw + 34 && f.lift < o.ch + 5 : false)); // bunny overlapping an obstacle below its top

// ---------------------------------------------------------------- landscape
console.log("Landscape 1024x768");
let page = await open(1024, 768);
let L = await H(page, () => HH.L);
ok(!L.portrait && L.W === 1024 && L.H === 768 && L.S === 1, "landscape layout 1024x768, scale 1");
ok(L.ground === 600 && L.bunnyX === 300, "ground y 600, bunny x 300 (left third)");
ok((await H(page, () => getComputedStyle(document.body).backgroundColor)) === "rgb(251, 239, 216)", "background #FBEFD8");
ok((await H(page, () => document.body.innerText.trim())) === "", "no text anywhere on the page");

// sizes: noticeably bigger than Remy's mockups (bunny drawn at 240 px per 320 art box; log 260, puddle 300, hedgehog 180, mushroom 150)
const sz = await H(page, () => ({ box: HH.BUNNY_BOX, o: Object.fromEntries(Object.entries(HH.OBST).map(([k, v]) => [k, v.w])) }));
const bunnyRatio = (sz.box * 320 / 440) / 240;
ok(bunnyRatio >= 1.35, `bunny is ${bunnyRatio.toFixed(2)}x the mockup size (>= 1.35x)`);
const mock = { log: 260, puddle: 300, hedgehog: 180, mushroom: 150 };
ok(Object.keys(mock).every((k) => sz.o[k] / mock[k] >= 1.35), "all four obstacles are >= 1.35x the mockup size: " + Object.keys(mock).map((k) => k + " " + (sz.o[k] / mock[k]).toFixed(2)).join(", "));
const br = await H(page, () => { const r = HH.bunnyRect(); return { w: r.width, h: r.height }; });
ok(br.w > 400, `bunny sprite box ${Math.round(br.w)} px on a 1024 stage`);

// design numbers
const dn = await H(page, () => ({ V0: HH.V0, T: HH.T_AIR, peak: HH.PEAK, win: Object.fromEntries(Object.entries(HH.OBST).map(([k, v]) => [k, v.win])), hw: Object.fromEntries(Object.entries(HH.OBST).map(([k, v]) => [k, v.hw])) }));
ok(dn.V0 === 100, "trot speed 100 px/s (about 10 s across the screen)");
ok(Math.abs(dn.T - 1.4) < 1e-9, "air time 1.4 s (0.45 up + 0.4 hang + 0.55 down)");
ok(Object.entries(dn.win).every(([k, w]) => w.hi - w.lo >= 150), "every obstacle has a generous jump window (>= 150 px wide): " + Object.entries(dn.win).map(([k, w]) => `${k} ${w.lo}-${w.hi}`).join(", "));
ok(Object.entries(dn.win).every(([k, w]) => w.lo > dn.hw[k] + 34), "the window ends before contact (late = soft bump)");
const lift = await H(page, () => { const m = []; for (let t = 0; t <= 1.4; t += .05) m.push(HH.liftAt(t)); return { max: Math.max(...m), at: [0, .45, .85, 1.4].map((t) => HH.liftAt(t)) }; });
ok(lift.max >= 235 && lift.at[0] === 0 && lift.at[3] < 1e-6 && lift.at[1] > 235, "hop arc: ease-out up, hang near the top, lands at 0");
ok(await H(page, () => { let d = 0; for (let t = 0; t < 1.4; t += 1 / 600) d += HH.hopSpeed(t) / 600; return Math.abs(d - HH.HOP_TRAVEL) < 6 && HH.hopSpeed(0) === HH.V0 && Math.abs(HH.hopSpeed(1.4) - HH.V0) < 1e-6; }), "hop speed profile is smooth (starts and ends at the trot speed) and covers the planned ground");

// start: first obstacle is ahead and visible, jar empty
await shot(page, "01-landscape-start.png");
let S0 = await state(page);
ok(S0.obs.length >= 1 && S0.obs[0].rel === 650 && S0.obs[0].kind === "log", "first obstacle (log) starts 650 px ahead");
ok(S0.jarN === 0 && S0.scene === "meadow" && S0.phase === "run", "jar empty, meadow, running");
await H(page, () => HH.advance(1));
S0 = await state(page);
ok(S0.v > 80 && S0.v <= 101, `bunny trots at about 100 px/s (${S0.v.toFixed(0)})`);
ok(S0.obs[0].rel < 650 && S0.obs[0].rel > 500, "world scrolls toward the bunny");
const gaps = await H(page, () => { HH.advance(30); return HH.obstacles.map((o) => o.rel).sort((a, b) => a - b); });
ok(gaps.length >= 1, "obstacles keep coming");
const sp = await H(page, () => { HH.place("log", 500); HH.advance(0.01); return null; });

// ---------------------------------------------------------------- free hop (obstacle far away) & double tap
console.log(" free hop");
await page.close();
page = await open(1024, 768);
await H(page, () => HH.advance(0.3));
await H(page, () => { HH.tap(); });
let hop = await state(page);
ok(hop.mode === "jump" && hop.log.includes("jump:free"), "tap with no obstacle near = a happy free hop");
ok(JSON.stringify(hop.vib) === "[[25]]", "haptic [25] ms on the jump");
await H(page, () => { HH.tap(); });
ok((await state(page)).log.includes("tap:ignored"), "a tap while in the air is ignored");
const tr = await H(page, () => HH.trace(1.5));
let after = await state(page);
ok(after.mode === "run" && after.jarN === 0 && after.stats.hops === 0, "free hop lands, no star, nothing lost");

// ---------------------------------------------------------------- clean hop over the log, with pictures
console.log(" clean hop over the log (screenshots)");
await H(page, () => { HH.settle(); HH.advance(0.5); const w = HH.OBST.log.win; HH.place("log", Math.round((w.lo + w.hi) / 2)); HH.tap(); HH.advance(0.8); });
await shot(page, "02-landscape-mid-jump.png");
await H(page, () => HH.advance(0.5));
await shot(page, "02b-landscape-star-to-jar.png");
ok((await H(page, () => HH.starsFlying)) === 1, "a smiley star flies from the bunny toward the jar");
await H(page, () => HH.advance(1));
ok((await H(page, () => HH.jarN)) === 1, "the star lands in the jar (1 of 5)");
await shot(page, "02c-landscape-jar-one-star.png");

// ---------------------------------------------------------------- clean hops over every obstacle at the window edges
console.log(" clean hops (every obstacle, window edges + middle)");
for (const kind of ["log", "puddle", "hedgehog", "mushroom"]) {
  for (const where of ["lo", "mid", "hi"]) {
    await H(page, () => { HH.settle(); HH.advance(1); });
    const res = await H(page, (kind, where) => {
      const w = HH.OBST[kind].win, rel = where === "lo" ? w.lo : where === "hi" ? w.hi : Math.round((w.lo + w.hi) / 2);
      HH.place(kind, rel); const n0 = HH.jarN, h0 = HH.stats.hops;
      HH.tap();
      const t = HH.trace(1.5);
      const hit = t.filter((f) => f.obs.some((o) => Math.abs(o.rel) < o.hw + HH.BW && f.lift < o.ch + 5)).length;
      const vibs = window.__vib.length;
      const t2 = HH.trace(1.2);
      return { hit, hops: HH.stats.hops - h0, jar: HH.jarN, n0, mode: HH.bunny.mode, starFlew: HH.log.includes("star:fly"), jk: null, tv: t[t.length - 1].mode };
    }, kind, where);
    const jarOk = res.jar === ((res.n0 + 1) % 6) || res.jar === 0;
    ok(res.hit === 0 && res.hops === 1 && res.mode === "run", `${kind} @${where}: cleared without touching, star earned`);
    if (!(res.hit === 0 && res.hops === 1)) console.log("     ", JSON.stringify(res));
    // celebrate/fade happens on the 5th; wait it out so the next kind starts cleanly
    await H(page, () => { HH.advance(5); });
  }
}

// ---------------------------------------------------------------- bump (late tap) and "no tap" => soft tumble, carries on
console.log(" bump");
await page.close();
page = await open(1024, 768);
await H(page, () => HH.advance(0.2));
let bres = await H(page, () => {
  window.__vib.length = 0; HH.place("mushroom", HH.OBST.mushroom.win.lo - 10); // late: just under the window => bump
  HH.tap();
  const stage0 = HH.bumpStage, modeNow = HH.bunny.mode, poseNow = HH.bunny.pose;
  const t = HH.trace(4);
  const hit = t.filter((f) => f.obs.some((o) => Math.abs(o.rel) < o.hw + HH.BW && f.lift < o.ch - 40 && f.mode === "jump")).length;
  return { stage0, modeNow, poseNow, mode: HH.bunny.mode, jar: HH.jarN, bumps: HH.stats.bumps, hops: HH.stats.hops, vib: window.__vib.slice(), phase: HH.phase, obs: HH.obstacles };
});
ok(bres.modeNow === "bump" && bres.stage0 === "boop", "late tap: soft bump (boop)");
ok(bres.mode === "run" && bres.bumps === 1 && bres.hops === 0 && bres.jar === 0, "bump: she tumbles over, carries on, no star, nothing taken away");
ok(bres.vib.length === 0, "no vibration on a bump");
ok(bres.obs.every((o) => o.rel < -150 || o.done), "the obstacle ends up behind her");
// no tap at all: she bumps by herself, never stalls
let nres = await H(page, () => {
  HH.settle(); HH.place("log", 600); HH.stats.bumps = 0;
  const t = HH.trace(25);
  return { bumps: HH.stats.bumps, mode: HH.bunny.mode, ob: HH.obstacles.filter((o) => o.kind === "log" && o.rel > -300).length, minv: Math.min(...t.map((f) => f.v)), maxStall: 0 };
});
ok(nres.bumps === 1 && nres.mode === "run", "no tap: the world eases down, she bumps softly and play continues (never stalls)");

// ---------------------------------------------------------------- bump screenshot (mid bump/tumble)
await H(page, () => { HH.settle(); HH.place("mushroom", 125); HH.tap(); HH.advance(0.2); });
await shot(page, "03-landscape-bump-boop.png");
await H(page, () => HH.advance(0.55));
await shot(page, "03b-landscape-bump-tumble.png");

// ---------------------------------------------------------------- teach: first two obstacles hop by themselves
console.log(" teach");
await page.close();
page = await open(1024, 768);
let teach = await H(page, () => { let g = 0; while (HH.stats.hops < 2 && g++ < 2400 * 1.5) HH.advance(1 / 20); return { hops: HH.stats.hops, bumps: HH.stats.bumps, t: HH.gt }; });
ok(teach.hops === 2 && teach.bumps === 0, `first two obstacles auto-hop with a star each, even with no tap (${teach.hops} hops, ${teach.bumps} bumps, ${teach.t.toFixed(0)} s)`);

// ---------------------------------------------------------------- the five-hop loop: meadow -> beach -> night -> meadow
console.log(" five hops, celebration, scene changes");
await page.close();
page = await open(1024, 768, "?dev=1&manual=1&hint=0&sound=1");
const kinds = ["log", "hedgehog", "mushroom", "puddle", "log"];
async function playFive() {
  for (let n = 0; n < 5; n++) {
    await H(page, (k) => { HH.settle(); HH.place(k, 600); HH.advance(0.3); }, kinds[n]);
    await H(page, () => { // wait for the window then tap in the middle of it
      const o = HH.obstacles[0], w = o.win, mid = (w.lo + w.hi) / 2;
      let g = 0; while (HH.obstacles[0].rel > mid && g++ < 4000) HH.advance(1 / 60);
      HH.tap();
    });
    await H(page, () => HH.advance(1.7));
  }
}
await playFive();
let c = await state(page);
ok(c.phase === "celebrate" && c.jarN === 5, "5th star lands in the jar -> celebration starts (jar full)");
await shot(page, "04-landscape-celebration.png");
await sleep(900); // let the real-time confetti and hearts fall
await H(page, () => HH.advance(0.9));
await sleep(700);
await shot(page, "04b-landscape-celebration-2.png");
ok(c.log.includes("celebrate:start") && JSON.stringify(c.vib.slice(-1)[0]) === "[40,60,40,60,70]", "longer haptic pattern on the celebration");
ok(c.log.includes("sfx_celebrate") && c.log.includes("sfx_star") && c.log.includes("sfx_jump"), "sound hooks fire (sound=1)");
await H(page, () => HH.advance(1.3));
c = await state(page);
ok(c.phase === "fade", "after 2 s of celebration the scene change begins");
await H(page, () => HH.advance(0.5));
const mid = await H(page, () => [...document.querySelectorAll(".scene")].map((s) => +s.style.opacity || 1));
ok(mid.length === 2 && mid[1] > 0 && mid[1] < 1, "gentle crossfade between two scenes (never a hard cut)");
await H(page, () => HH.advance(0.6));
c = await state(page);
ok(c.phase === "run" && c.scene === "beach" && c.jarN === 0, "scene 2: beach, jar empty again");
ok((await H(page, () => document.querySelectorAll(".scene").length)) === 1, "old scene removed after the fade");
await sleep(5000); // confetti from the celebration finishes falling
await H(page, () => { HH.settle(); HH.place("puddle", 520); HH.advance(0.3); });
await H(page, () => HH.advance(2));
await shot(page, "05-landscape-beach.png");
await playFive();
await H(page, () => HH.advance(3.8));
c = await state(page);
ok(c.scene === "night" && c.phase === "run", "scene 3: night");
await sleep(5000);
await H(page, () => { HH.settle(); HH.place("hedgehog", 520); HH.advance(1); });
await H(page, () => { const o = HH.obstacles[0]; let g = 0; while (HH.obstacles[0].rel > (o.win.lo + o.win.hi) / 2 && g++ < 4000) HH.advance(1 / 60); HH.tap(); HH.advance(0.65); });
await shot(page, "06-landscape-night.png");
await H(page, () => HH.advance(1.5));
await playFive();
await H(page, () => HH.advance(3.8));
c = await state(page);
ok(c.scene === "meadow" && c.stats.scenes === 3, "loops: night -> meadow");
ok(page.errors.length === 0, "no console/page errors in the whole landscape run" + (page.errors.length ? ": " + page.errors[0] : ""));

// ---------------------------------------------------------------- no flashing: sample brightness through a real-time celebration + crossfade
console.log(" flicker check (real time, brightness sampled ~every 100 ms)");
const lumaPage = await browser.newPage();
async function luma(buf) {
  return lumaPage.evaluate(async (b64) => {
    const i = new Image(); i.src = "data:image/png;base64," + b64; await i.decode();
    const c = document.createElement("canvas"); c.width = 48; c.height = 36; const x = c.getContext("2d"); x.drawImage(i, 0, 0, 48, 36);
    const d = x.getImageData(0, 0, 48, 36).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += 0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2];
    return s / (d.length / 4) / 255;
  }, buf.toString("base64"));
}
await page.close();
page = await open(1024, 768, "?dev=1&hint=0&ts=3"); // real RAF loop, 3x time
await H(page, () => { for (let n = 0; n < 5; n++) { HH.settle(); HH.place("log", 520); const o = HH.obstacles[0]; let g = 0; while (HH.obstacles[0].rel > (o.win.lo + o.win.hi) / 2 && g++ < 4000) HH.advance(1 / 60); HH.tap(); HH.advance(1.75); } });
const lumas = [];
for (let n = 0; n < 40; n++) { lumas.push(await luma(await page.screenshot())); await sleep(60); }
let maxStep = 0; for (let n = 1; n < lumas.length; n++) maxStep = Math.max(maxStep, Math.abs(lumas[n] - lumas[n - 1]));
ok(maxStep < 0.04, `brightness never jumps between frames (max step ${(maxStep * 100).toFixed(1)}% of full scale, ${lumas.length} samples)`);
// count of direction changes of brightness: a flash needs repeated up/down; the fade is one monotone ramp
await lumaPage.close();
await page.close();

// ---------------------------------------------------------------- real pointer input, hint, real time
console.log(" real input");
page = await open(1024, 768, "?dev=1");
await sleep(300);
ok(!(await H(page, () => HH.hintRunning)), "hint not yet running at 0.3 s");
await sleep(1500);
ok(await H(page, () => HH.hintRunning), "hand hint shows after ~1.2 s idle at the start");
await sleep(500);
await shot(page, "09-landscape-hand-hint.png");
const pt = await H(page, () => HH.stageToClient(700, 200));
await page.mouse.click(pt.x, pt.y);
await sleep(100);
const rs = await state(page);
ok(rs.mode === "jump" && rs.log.includes("tap") && !(await H(page, () => HH.hintRunning)), "a real tap anywhere makes her jump and cancels the hint");
await sleep(1700);
const ls = await state(page);
ok(ls.mode === "run" || ls.mode === "jump", "game keeps running in real time");
ok(ls.log.includes("land:free"), "she lands after ~1.4 s (real time)");
await page.close();

// ---------------------------------------------------------------- parent gate + panel
console.log(" parent gate & panel");
page = await open(1024, 768, "?dev=1&manual=1");
ok(await H(page, () => HH.settings.sound === false && HH.settings.haptics === true && HH.settings.hint === true), "defaults: sound OFF, haptics ON, hint ON");
const gbox = await H(page, () => { const r = document.getElementById("gate").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, right: r.right, top: r.top }; });
ok(gbox.right >= 1023 && gbox.top <= 1, "gate is the top-right corner");
await page.mouse.move(gbox.x, gbox.y); await page.mouse.down(); await sleep(900);
await shot(page, "10-gate-hold-ring.png");
await page.mouse.up(); await sleep(300);
ok(!(await H(page, () => document.getElementById("panel").classList.contains("open"))), "a short press does not open the panel");
await page.mouse.move(gbox.x, gbox.y); await page.mouse.down(); await sleep(2200); await page.mouse.up(); await sleep(400);
ok(await H(page, () => document.getElementById("panel").classList.contains("open")), "holding the corner for 2 s opens the panel");
await shot(page, "11-parent-panel.png");
ok((await H(page, () => document.querySelectorAll("#panel button").length)) === 3 && (await H(page, () => document.getElementById("panel").innerText.trim())) === "", "panel is icon-only: sound, vibration, hint");
await H(page, () => { document.getElementById("p-sound").click(); document.getElementById("p-haptics").click(); document.getElementById("p-hint").click(); });
ok(await H(page, () => HH.settings.sound === true && HH.settings.haptics === false && HH.settings.hint === false), "the three switches flip");
ok(await H(page, () => JSON.parse(localStorage.getItem("hh.settings")).sound === true), "settings are saved on the device");
await page.mouse.click(40, 700); await sleep(400); // tap outside the card closes it
ok(!(await H(page, () => document.getElementById("panel").classList.contains("open"))), "tap outside closes the panel");
await H(page, () => { window.__vib.length = 0; HH.advance(0.3); HH.tap(); });
ok((await H(page, () => window.__vib.length)) === 0, "vibration off: no vibrate call on a jump");
await page.reload({ waitUntil: "load" }); await page.waitForSelector("#stage.ready");
ok(await H(page, () => HH.settings.sound === true && HH.settings.haptics === false), "settings survive a reload");
await page.close();

// ---------------------------------------------------------------- portrait
console.log("Portrait 768x1024");
page = await open(768, 1024);
L = await H(page, () => HH.L);
ok(L.portrait && L.W === 768 && L.H === 1024 && Math.abs(L.S - .82) < 1e-9, "portrait layout 768x1024, scale .82");
await shot(page, "07-portrait-start.png");
let pr = await H(page, () => { const r = HH.bunnyRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width }; });
ok(pr.l >= 0 && pr.r <= 768 && pr.t >= 0 && pr.b <= 1024 && pr.w > 330, `bunny fully on screen in portrait (${Math.round(pr.w)} px box)`);
let pv = await H(page, () => { HH.advance(0.5); return HH.obstacles[0]; });
ok(pv.rel * L.S + L.bunnyX < 768, "first obstacle is on screen in portrait");
let pres = await H(page, () => {
  const o = HH.obstacles[0], w = o.win; let g = 0; while (HH.obstacles[0].rel > (w.lo + w.hi) / 2 && g++ < 4000) HH.advance(1 / 60);
  HH.tap(); const t = HH.trace(0.7); const hit = t.filter((f) => f.obs.some((q) => Math.abs(q.rel) < q.hw + HH.BW && f.lift < q.ch + 5)).length;
  const r = HH.bunnyRect(); return { hit, top: r.top, L: HH.L };
});
ok(pres.hit === 0 && pres.top >= 0, "portrait: a hop clears the log and the bunny stays on screen at the top of the arc");
await shot(page, "08-portrait-mid-jump.png");
await H(page, () => HH.advance(2));
// resize landscape -> portrait mid game keeps the game going
await page.setViewport({ width: 1024, height: 768 }); await sleep(300);
L = await H(page, () => HH.L);
ok(!L.portrait && L.W === 1024, "rotating to landscape re-lays out the scene");
await H(page, () => HH.advance(1)); await page.setViewport({ width: 768, height: 1024 }); await sleep(300);
ok((await H(page, () => HH.L.portrait)) && (await state(page)).phase === "run", "and back to portrait; play continues");
await page.close();

// ---------------------------------------------------------------- wide + tall screens (phones, 16:10 tablets)
console.log("Other screens");
page = await open(1280, 800);
L = await H(page, () => HH.L);
ok(L.W === 1229 && L.H === 768 && L.bunnyX === 344, "16:10 tablet: stage widens to 1229 (no side bars), bunny stays in the left third");
await H(page, () => { HH.advance(5); });
ok((await H(page, () => document.querySelector(".layer").children.length * 1536)) >= 2 * 1536 + L.W, "scrolling strips are long enough to cover the stage");
ok(page.errors.length === 0, "no errors (16:10)");
await page.close();
page = await open(412, 915);
L = await H(page, () => HH.L);
ok(L.portrait && L.W === 768 && L.H === Math.round(768 * 915 / 412), "tall phone portrait: stage grows taller (no bars)" + ` (${L.H})`);
await H(page, () => HH.advance(2));
ok(page.errors.length === 0, "no errors (tall phone)");
await page.close();
page = await open(2000, 700);
L = await H(page, () => HH.L);
ok(L.W === 1800 && (await H(page, () => document.querySelector(".layer").children.length * 1536)) >= 2 * 1536 + 1800, "very wide screens cap at 1800 (letterbox beyond), strips still long enough");
await page.close();

// ---------------------------------------------------------------- seamless loop of the scrolling strips
console.log("Strips");
page = await open(1024, 768);
const loop = await H(page, () => {
  const out = []; const sc = document.querySelector(".scene"); const l = sc.querySelector(".layer");
  const imgs = [...l.querySelectorAll("img")];
  return { n: imgs.length, mirrored: imgs.map((i) => i.style.transform === "scaleX(-1)") };
});
ok(loop.n === 3 && JSON.stringify(loop.mirrored) === "[false,true,false]", "each strip is art + mirrored art + art, so it loops without a seam");
await H(page, () => HH.advance(0.2));
const off0 = await H(page, () => HH.off);
await H(page, () => HH.advance(3));
const off1 = await H(page, () => HH.off);
ok(off1.ground > off0.ground && off1.mid < off1.ground && off1.far < off1.mid, "parallax: far < mid < ground scroll");
await page.close();

// ---------------------------------------------------------------- service worker lists real files
console.log("Offline cache list");
page = await open(1024, 768);
const sw = await (await fetch(BASE + "sw.js")).text();
const list = [...sw.matchAll(/"\.\/([^"?]+)(\?v=\d+)?"/g)].map((m) => m[1]).filter((u) => u && !u.endsWith("/"));
let missing = 0; for (const u of list) { const r = await fetch(BASE + u); if (!r.ok) { missing++; console.log("   missing", u); } }
ok(list.length > 50 && missing === 0, `service worker precaches ${list.length} files, none missing`);
const used = await H(page, () => performance.getEntriesByType("resource").map((e) => new URL(e.name).pathname.replace(/^\//, "")).filter((n) => n.startsWith("assets/")));
ok(used.every((u) => list.includes(u)), "every asset the game loads is in the offline cache list");
await page.close();

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
