// Headless-Chrome end-to-end test for Shape Post Box (dev only; not shipped in the Android app).
// Usage: python3 -m http.server 8765 (from shape-post-box/) ; node test/e2e.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER_CORE || "/workspace/dl-tools/node_modules/puppeteer-core");
const BASE = process.env.BASE || "http://127.0.0.1:8765/";
const SHOTS = process.env.SHOTS || "/workspace/shape-post-box-shots/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// v2: without ?dev=1 the picture-only level select shows on launch; tap a tile to start a level
async function tapTile(page, id) {
  const r = await page.evaluate((id) => { const b = document.querySelector('.tile[data-level="' + id + '"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height * .6 }; }, id);
  await page.mouse.click(r.x, r.y); await sleep(400);
}
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ok  ", m); } else { fail++; console.log("  FAIL", m); } };

const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"] });

async function open(w, h, q = "", ctx) {
  const page = await (ctx || browser).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(BASE + q, { waitUntil: "load" });
  await page.waitForSelector("#stage.ready");
  page.errors = errors;
  return page;
}
const info = (page) => page.evaluate(() => {
  const S = window.SPB, L = S.L, r = S.round;
  return { portrait: L.portrait, k: L.k, holeCx: L.holeCx, holeCy: L.holeCy, slotX: L.slotX, slotY: L.slotY, size: L.size, W: L.W, H: L.H, K: S.K,
    n: r.n, busy: r.busy, placed: r.placed, finished: r.finished, set: r.set,
    shapes: r.shapes.map((s) => ({ name: s.name, holeIdx: s.holeIdx, slot: s.slot, x: s.x, y: s.y, placed: s.placed, op: s.op })),
    roundCount: S.roundCount, boxRot: S.boxRot, bodyOpen: S.bodyOpen, hint: S.hintRunning, log: S.log.slice() };
});
const toClient = (page, x, y) => page.evaluate((x, y) => window.SPB.stageToClient(x, y), x, y);
// Drag shape `idx` (index in round.shapes). Release with the shape's *raw centre* at (tx,ty) in stage px.
async function dragTo(page, idx, tx, ty, { hold = false, steps = 24, shot = null } = {}) {
  const I = await info(page), s = I.shapes[idx], k = I.k;
  const a = await toClient(page, s.x, s.y), b = await toClient(page, tx, ty + 28 * k);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  await sleep(150);
  for (let i = 1; i <= steps; i++) { await page.mouse.move(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps); await sleep(16); }
  await sleep(250);
  if (shot) await page.screenshot({ path: SHOTS + shot });
  if (hold) return;
  await page.mouse.up();
}
const waitFor = (page, fn, ms = 6000) => page.waitForFunction(fn, { timeout: ms });

async function playRound(page, shotPrefix) {
  for (let n = 0; n < 3; n++) {
    const I = await info(page);
    const idx = I.shapes.findIndex((s) => !s.placed);
    const h = { x: I.holeCx[I.shapes[idx].holeIdx], y: I.holeCy };
    await dragTo(page, idx, h.x + 40, h.y - 30, { shot: shotPrefix && n === 0 ? shotPrefix : null });
    await sleep(1000);
  }
}

// ================= landscape =================
console.log("Landscape 1024x768");
let page = await open(1024, 768, "?dev=1&hint=0");
let I = await info(page);
ok(!I.portrait && I.W === 1024, "landscape layout");
ok(JSON.stringify(I.holeCx) === JSON.stringify([272, 512, 752]) && I.holeCy === 320, "hole centres 272/512/752, 320");
ok(JSON.stringify(I.slotX) === JSON.stringify([272, 512, 752]) && I.slotY === 645, "slots 272/512/752, 645");
ok(I.shapes.every((s) => s.slot !== s.holeIdx), "no shape starts under its own hole (derangement)");
ok(I.set.join() === "circle,square,triangle", "level 1 = circle, square, triangle");
const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
ok(bg === "rgb(251, 239, 216)", "background #FBEFD8");
await sleep(400);
await page.screenshot({ path: SHOTS + "01-landscape-start.png" });

// wrong drop 1: over a wrong hole
console.log(" wrong drops");
let s0 = I.shapes[0];
await dragTo(page, 0, I.holeCx[(s0.holeIdx + 1) % 3], I.holeCy);
await sleep(100);
let mid = await info(page);
ok(mid.placed === 0, "drop on wrong hole: not placed");
await waitFor(page, () => { const s = window.SPB.round.shapes[0]; return Math.hypot(s.x - window.SPB.L.slotX[s.slot], s.y - window.SPB.L.slotY) < 1 && !s.anim; });
ok(true, "wrong hole: shape slid back to its slot");
// wrong drop 2: empty space
await dragTo(page, 1, 100, 100);
await waitFor(page, () => { const s = window.SPB.round.shapes[1]; return Math.hypot(s.x - window.SPB.L.slotX[s.slot], s.y - window.SPB.L.slotY) < 1 && !s.anim; });
I = await info(page);
ok(I.placed === 0, "drop in empty space: slides back, nothing placed");
// wrong drop 3: just outside the 110px accept radius of its own hole
{
  const s = I.shapes[2], hx = I.holeCx[s.holeIdx];
  await dragTo(page, 2, hx, I.holeCy + 125);
  await waitFor(page, () => !window.SPB.round.shapes[2].placed && !window.SPB.round.shapes[2].anim && Math.abs(window.SPB.round.shapes[2].y - window.SPB.L.slotY) < 1, 3000);
  I = await info(page);
  ok(I.placed === 0, "release 125px from its hole (outside 110) slides back");
}
// no-fail-state: shapes all still present
ok(I.shapes.every((s) => !s.placed && s.op === 1), "no fail state: all shapes still available");

// correct drop with mid-drag glow screenshot
console.log(" correct drop");
const target = I.shapes[0];
await dragTo(page, 0, I.holeCx[target.holeIdx] + 40, I.holeCy + 100, { hold: true, shot: "02-landscape-mid-drag.png" });
const near = await page.evaluate((i) => document.querySelectorAll(".hole")[i].classList.contains("near"), target.holeIdx);
ok(near, "matching hole glows when the shape is within 150px");
const nearOther = await page.evaluate((i) => [0, 1, 2].filter((j) => j !== i).some((j) => document.querySelectorAll(".hole")[j].classList.contains("near")), target.holeIdx);
ok(!nearOther, "other holes don't glow");
// move into accept radius (105px away) and release
{
  const k = 1, a = await toClient(page, I.holeCx[target.holeIdx] + 75, I.holeCy + 28 + 72);
  await page.mouse.move(a.x, a.y, { steps: 6 }); await sleep(200);
  await page.mouse.up();
}
const rots = []; const t0 = Date.now();
while (Date.now() - t0 < 1100) { rots.push((await info(page)).boxRot); await sleep(30); }
ok(rots.some((r) => Math.abs(r) > 1), "box wiggles on correct drop (max |rot| " + Math.max(...rots.map(Math.abs)).toFixed(1) + "°)");
await page.screenshot({ path: SHOTS + "03-landscape-after-drop.png" });
I = await info(page);
ok(I.shapes[0].placed && I.placed === 1, "drop within 110px: placed");
ok(I.log.includes("vib:correct") && I.log.includes("sfx_drop_" + target.name), "haptic + sound hooks fired for the drop");
const doneOp = await page.evaluate((i) => getComputedStyle(document.querySelectorAll(".hole .done")[i]).opacity, target.holeIdx);
ok(Number(doneOp) > 0.9, "hole swapped to 'done' art");
const wig = rots.filter((r, i) => i && Math.sign(r) !== Math.sign(rots[i - 1]) && Math.abs(r) > .3).length;
ok(wig <= 3, "wiggle direction changes in ~1s: " + wig + " (<= ~3/s)");

// finish the round -> celebration
console.log(" celebration + restart");
for (let n = 0; n < 2; n++) {
  I = await info(page);
  const idx = I.shapes.findIndex((s) => !s.placed), hs = I.shapes[idx];
  await dragTo(page, idx, I.holeCx[hs.holeIdx] + 30, I.holeCy - 40);
  await sleep(1000);
}
await waitFor(page, () => window.SPB.bodyOpen, 4000);
ok(true, "lid pops (open body) after the third shape");
await sleep(500);
const conf = await page.evaluate(() => document.querySelectorAll("#confetti img").length);
ok(conf >= 5, "confetti falling (" + conf + " pieces so far)");
await page.screenshot({ path: SHOTS + "04-landscape-celebration.png" });
await sleep(700);
await page.screenshot({ path: SHOTS + "04b-landscape-celebration-2.png" });
const prevOrder = I.shapes.map((s) => s.slot).join();
await waitFor(page, () => !window.SPB.round.busy && window.SPB.roundCount === 1, 8000);
await sleep(300);
I = await info(page);
ok(I.roundCount === 1 && !I.busy && !I.bodyOpen, "round restarted automatically, lid closed, input accepted");
ok(I.shapes.every((s) => !s.placed && s.op === 1 && Math.abs(s.x - I.slotX[s.slot]) < 1.5 && Math.abs(s.y - I.slotY) < 1.5), "shapes landed in their slots");
ok(I.shapes.every((s) => s.slot !== s.holeIdx), "new shuffle is also a derangement");
const holesReset = await page.evaluate(() => [...document.querySelectorAll(".hole .done")].every((d) => Number(getComputedStyle(d).opacity) < .05));
ok(holesReset, "holes reset to empty for the new round");
await sleep(600);
await page.screenshot({ path: SHOTS + "05-landscape-restarted.png" });
// second round fully works
await playRound(page);
await waitFor(page, () => window.SPB.roundCount === 2 && !window.SPB.round.busy, 12000);
ok(true, "second round completes and restarts (endless loop)");
ok(page.errors.length === 0, "no page errors" + (page.errors.length ? ": " + page.errors[0] : ""));
await page.close();

// ================= portrait =================
console.log("Portrait 768x1024");
page = await open(768, 1024, "?dev=1&hint=0");
I = await info(page);
ok(I.portrait && I.W === 768 && I.k === .86, "portrait layout k=.86");
ok(I.holeCx.map((x) => Math.round(x)).join() === "177,384,590" && Math.round(I.holeCy) === 395, "portrait holes 177/384/590, 395");
ok(Math.round(I.slotX[0]) === 178 && I.slotY === 805, "portrait slots y=805");
await sleep(400);
await page.screenshot({ path: SHOTS + "06-portrait-start.png" });
{
  const s = I.shapes[0];
  await dragTo(page, 0, I.holeCx[s.holeIdx] + 40, I.holeCy + 110, { hold: true, shot: "07-portrait-mid-drag.png" });
  const a = await toClient(page, I.holeCx[s.holeIdx] + 20, I.holeCy + 28 * .86 + 20);
  await page.mouse.move(a.x, a.y, { steps: 5 }); await sleep(150); await page.mouse.up();
  await sleep(1200);
}
for (let n = 0; n < 2; n++) {
  I = await info(page);
  const idx = I.shapes.findIndex((s) => !s.placed), hs = I.shapes[idx];
  await dragTo(page, idx, I.holeCx[hs.holeIdx] + 30, I.holeCy - 40);
  await sleep(1000);
}
await waitFor(page, () => window.SPB.bodyOpen, 4000);
await sleep(900);
await page.screenshot({ path: SHOTS + "08-portrait-celebration.png" });
await waitFor(page, () => !window.SPB.round.busy && window.SPB.roundCount === 1, 8000);
ok(true, "portrait: full round, celebration and restart");
// rotate to landscape live
await page.setViewport({ width: 1024, height: 768 }); await sleep(400);
I = await info(page);
ok(!I.portrait && I.shapes.every((s) => Math.abs(s.x - I.slotX[s.slot]) < 1.5), "live rotate portrait -> landscape re-lays out shapes");
ok(page.errors.length === 0, "no page errors" + (page.errors.length ? ": " + page.errors[0] : ""));
await page.close();

// ================= odd viewport (letterbox) =================
console.log("Phone landscape 844x390 (letterbox)");
page = await open(844, 390, "?dev=1&hint=0");
I = await info(page);
ok(Math.abs(I.K - 390 / 768) < .001, "scales uniformly (K=" + I.K.toFixed(3) + ")");
{
  const s = I.shapes[1];
  await dragTo(page, 1, I.holeCx[s.holeIdx] + 20, I.holeCy + 30);
  await sleep(1200);
  ok((await info(page)).placed === 1, "drag works on a scaled/letterboxed stage");
}
await page.close();

// ================= hint =================
console.log("Hand hint");
page = await open(1024, 768, "?dev=1");
await sleep(3300);
I = await info(page);
ok(I.hint, "hand hint starts ~2.5s after load");
await sleep(1300);
await page.screenshot({ path: SHOTS + "09-landscape-hand-hint.png" });
const hintShape = I.shapes.slice().sort((a, b) => a.slot - b.slot)[0];
await page.mouse.move(5, 700); await page.mouse.down(); await sleep(50); await page.mouse.up();
await sleep(100);
I = await info(page);
const handOp = await page.evaluate(() => getComputedStyle(document.getElementById("hand")).opacity);
ok(!I.hint && Number(handOp) < .05, "any touch cancels the hint instantly");
ok(I.shapes.every((s) => Math.abs(s.x - I.slotX[s.slot]) < 1.5 && Math.abs(s.y - I.slotY) < 1.5), "shapes back at their slots after cancel");
await page.close();

// ================= parent gate / flags / level 2 =================
console.log("Parent gate, defaults, Level 2");
const ctx = await browser.createBrowserContext();
page = await open(1024, 768, "?dev=0", ctx);
let st = await page.evaluate(() => ({ s: { ...window.SPB.settings }, f: { ...window.SPB.FLAGS } }));
ok(st.s.sound === false && st.s.haptics === true && st.s.hint === true && st.s.level2 === false, "defaults: sound off, haptics on, hint on, level 2 off");
ok(st.f.parentGate === true, "parent gate flag on");
ok(await page.evaluate(() => window.SPB.levelsOpen), "level select shown on launch");
await tapTile(page, "classic");
await page.mouse.click(300, 300); // toddler tap elsewhere does nothing
await page.mouse.move(1000, 20); await page.mouse.down(); await sleep(900); await page.mouse.up(); await sleep(300);
ok(!(await page.evaluate(() => document.getElementById("panel").classList.contains("open"))), "short press on the corner does not open the panel");
await page.mouse.move(1000, 20); await page.mouse.down(); await sleep(1000);
ok(await page.evaluate(() => document.getElementById("gate").classList.contains("hold")), "ring fills while holding");
await page.screenshot({ path: SHOTS + "10-gate-hold-ring.png" });
await sleep(1200); await page.mouse.up(); await sleep(400);
ok(await page.evaluate(() => document.getElementById("panel").classList.contains("open")), "2s hold opens the parent panel");
await page.screenshot({ path: SHOTS + "11-parent-panel.png" });
await page.click("#p-sound"); await page.click("#p-level"); await page.click("#p-haptics");
await page.mouse.click(100, 700); await sleep(500); // tap outside closes
ok(!(await page.evaluate(() => document.getElementById("panel").classList.contains("open"))), "tap outside closes the panel");
st = await page.evaluate(() => ({ ...window.SPB.settings, set: window.SPB.round.set.join(), r: window.SPB.round.shapes.length }));
ok(st.sound === true && st.level2 === true && st.haptics === false, "panel toggles sound on, level 2 on, haptics off");
ok(st.set === "circle,square,triangle" || st.set.split(",").length === 3, "level 2 round has 3 holes: " + st.set);
await page.reload({ waitUntil: "load" }); await page.waitForSelector("#stage.ready");
ok(!(await page.evaluate(() => document.querySelector('.tile[data-level="five"]').classList.contains("rest"))), "shape-count switch wakes the five-shapes tile");
await tapTile(page, "five");
st = await page.evaluate(() => ({ ...window.SPB.settings }));
ok(st.sound === true && st.level2 === true && st.haptics === false, "settings persist after reload");
// level 2 rotation across 5 rounds: every shape appears 3 times
{
  const seen = {};
  for (let r = 0; r < 5; r++) {
    I = await info(page);
    I.set.forEach((n) => (seen[n] = (seen[n] || 0) + 1));
    ok(new Set(I.set).size === 3, "round " + r + " set " + I.set.join("/"));
    await playRound(page, r === 1 ? "12-level2-round2-drag.png" : null);
    await waitFor(page, (c) => window.SPB.roundCount === c && !window.SPB.round.busy, 14000).catch(() => {}) ;
    await page.waitForFunction((c) => window.SPB.roundCount === c && !window.SPB.round.busy, { timeout: 14000 }, r + 1);
    if (r === 0) { await sleep(2000); await page.screenshot({ path: SHOTS + "13-level2-star-heart.png" }); }
  }
  ok(SHAPES_OK(seen), "level 2: each of the 5 shapes appears 3 times in 5 rounds " + JSON.stringify(seen));
}
function SHAPES_OK(seen) { return ["circle", "square", "triangle", "star", "heart"].every((n) => seen[n] === 3); }
ok(page.errors.length === 0, "no page errors" + (page.errors.length ? ": " + page.errors[0] : ""));
await page.close(); await ctx.close();

// ================= offline / service worker =================
console.log("Offline");
page = await open(1024, 768, "?dev=1&hint=0");
await page.evaluate(() => navigator.serviceWorker.ready);
await sleep(1500);
const cached = await page.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys()).length);
ok(cached >= 38, "service worker precached " + cached + " files");
await page.setOfflineMode(true);
await page.reload({ waitUntil: "load" });
await page.waitForSelector("#stage.ready", { timeout: 8000 });
const imgsOk = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth > 0).length);
ok(imgsOk >= 10, "loads fully offline (" + imgsOk + " images)");
await page.close();
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
