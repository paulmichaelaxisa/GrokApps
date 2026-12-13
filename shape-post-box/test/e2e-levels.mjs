// Headless-Chrome tests for Levels v2 (level select, More Shapes, Numbers 1-5, L I A M). Dev only.
// Usage: python3 -m http.server 8765 (from shape-post-box/) ; node test/e2e-levels.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER_CORE || "/workspace/dl-tools/node_modules/puppeteer-core");
const BASE = process.env.BASE || "http://127.0.0.1:8765/";
const SHOTS = process.env.SHOTS || "/workspace/shape-post-box-shots/levels-v2/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ok  ", m); } else { fail++; console.log("  FAIL", m); } };
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"] });
const allErrors = [];
async function open(w, h, q = "", ctx) {
  const page = await (ctx || browser).newPage();
  const errors = [];
  page.on("pageerror", (e) => { errors.push(String(e)); allErrors.push(String(e)); });
  page.on("console", (m) => { if (m.type() === "error") { errors.push(m.text()); allErrors.push(m.text()); } });
  page.on("requestfailed", (r) => { errors.push("reqfail " + r.url()); allErrors.push("reqfail " + r.url()); });
  page.on("response", (r) => { if (r.status() >= 400) { errors.push(r.status() + " " + r.url()); allErrors.push(r.status() + " " + r.url()); } });
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(BASE + q, { waitUntil: "load" });
  await page.waitForSelector("#stage.ready");
  await sleep(300);
  page.errors = errors;
  return page;
}
const info = (page) => page.evaluate(() => {
  const S = window.SPB, L = S.L, r = S.round;
  return { level: S.level, levelsOpen: S.levelsOpen, n: L.n, holeCx: L.holeCx, holeCy: L.holeCy, slotX: L.slotX, slotY: L.slotY, size: L.size, k: L.k, K: S.K, fing: L.fing, acc: L.acc,
    busy: r.busy, placed: r.placed, set: r.set, roundCount: S.roundCount, bodyOpen: S.bodyOpen,
    shapes: r.shapes.map((s) => ({ name: s.name, holeIdx: s.holeIdx, slot: s.slot, x: s.x, y: s.y, placed: s.placed, op: s.op })), log: S.log.slice() };
});
const toClient = (page, x, y) => page.evaluate((x, y) => window.SPB.stageToClient(x, y), x, y);
async function dragTo(page, idx, tx, ty, { hold = false, steps = 20 } = {}) {
  const I = await info(page), s = I.shapes[idx];
  const a = await toClient(page, s.x, s.y), b = await toClient(page, tx, ty + I.fing);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await sleep(150);
  for (let i = 1; i <= steps; i++) { await page.mouse.move(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps); await sleep(16); }
  await sleep(220);
  if (hold) return;
  await page.mouse.up();
}
async function tapTile(page, id) {
  const r = await page.evaluate((id) => { const b = document.querySelector('.tile[data-level="' + id + '"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height * .6 }; }, id);
  await page.mouse.click(r.x, r.y); await sleep(400);
}
async function playRound(page, { shotMid = null, offset = 25 } = {}) {
  const I0 = await info(page);
  for (let n = 0; n < I0.shapes.length; n++) {
    const I = await info(page);
    const idx = I.shapes.findIndex((s) => !s.placed);
    const h = I.holeCx[I.shapes[idx].holeIdx];
    if (shotMid && n === 1) { await dragTo(page, idx, h + 20, I.holeCy + 60, { hold: true }); await page.screenshot({ path: SHOTS + shotMid }); const c = await toClient(page, h + 10, I.holeCy + I.fing + 10); await page.mouse.move(c.x, c.y, { steps: 4 }); await sleep(120); await page.mouse.up(); }
    else await dragTo(page, idx, h + offset, I.holeCy - offset);
    await sleep(950);
  }
}

// ---------- level select ----------
console.log("Level select 1280x800");
const ctx = await browser.createBrowserContext();
let page = await open(1280, 800, "", ctx);
let I = await info(page);
ok(I.levelsOpen, "level select shown on launch");
const tilesInfo = await page.evaluate(() => [...document.querySelectorAll(".tile")].map((t) => ({ id: t.dataset.level, rest: t.classList.contains("rest"), sel: t.classList.contains("sel"), r: t.getBoundingClientRect().toJSON() })));
ok(tilesInfo.map((t) => t.id).join() === "classic,five,more,numbers,letters", "five tiles in order");
ok(tilesInfo.find((t) => t.id === "five").rest && tilesInfo.filter((t) => t.rest).length === 1, "five-shapes tile resting (parent switch off), new levels unlocked");
ok(tilesInfo.every((t) => t.r.width >= 140 && t.r.right <= 1280 && t.r.left >= 0), "tiles on screen and >=140px wide (" + Math.round(tilesInfo[0].r.width) + "px)");
const txt = await page.evaluate(() => document.body.innerText.trim());
ok(txt === "", "no visible text on the level select");
await sleep(3400);
ok((await info(page)).log.includes("levels:hint"), "hand hint on the highlighted tile after idle");
await sleep(500);
await page.screenshot({ path: SHOTS + "01-level-select.png" });
ok(!(await info(page)).log.some((l) => l.startsWith("level:")), "level never auto-starts");

// ---------- more shapes ----------
console.log("More shapes");
await tapTile(page, "more");
I = await info(page);
ok(I.level === "more" && !I.levelsOpen && I.n === 4, "tap tile starts More Shapes with 4 holes");
ok(I.holeCx.join() === "227,417,607,797" && I.slotX.join() === "227,417,607,797", "holes/slots at 227/417/607/797");
ok(Math.abs(I.size - 160) < .01 && Math.abs(I.acc - 84) < .01, "pieces 160px, accept radius 84");
ok(I.shapes.every((s) => s.slot !== s.holeIdx), "derangement");
const combos = await page.evaluate(() => window.SPB.MORE_COMBOS.length);
ok(combos > 10, "legal 4-sets: " + combos);
const css = await page.evaluate(() => window.SPB.K * window.SPB.L.size);
console.log("    piece on screen at 1280x800: " + css.toFixed(0) + " css px");
// wrong drop on neighbour hole slides back
{
  const s = I.shapes[0], other = (s.holeIdx + 1) % 4;
  await dragTo(page, 0, I.holeCx[other], I.holeCy);
  await sleep(800);
  const J = await info(page);
  ok(J.placed === 0 && Math.abs(J.shapes[0].x - J.slotX[J.shapes[0].slot]) < 1, "wrong hole: slides back");
}
const seenMore = {};
for (let r = 0; r < 4; r++) {
  I = await info(page);
  I.set.forEach((n) => (seenMore[n] = (seenMore[n] || 0) + 1));
  const NEW = ["oval", "diamond", "hexagon", "crescent", "pentagon"];
  const clash = await page.evaluate((set) => window.SPB.CLASH.some(([a, b]) => set.includes(a) && set.includes(b)), I.set);
  ok(I.set.length === 4 && new Set(I.set).size === 4 && I.set.filter((x) => NEW.includes(x)).length >= 2 && !clash, "round " + r + ": " + I.set.join("/"));
  await playRound(page, { shotMid: r === 0 ? "02-more-shapes-mid-play.png" : null });
  if (r === 0) { await page.waitForFunction(() => window.SPB.bodyOpen, { timeout: 4000 }); await sleep(900); await page.screenshot({ path: SHOTS + "03-more-shapes-celebration.png" }); }
  await page.waitForFunction((c) => window.SPB.roundCount === c && !window.SPB.round.busy, { timeout: 12000 }, r + 1);
}
console.log("    shape counts over 4 rounds:", JSON.stringify(seenMore));
ok(Object.keys(seenMore).length >= 9, "pool rotates (" + Object.keys(seenMore).length + " of 10 shapes seen in 4 rounds)");

// ---------- back to level select via grown-up panel ----------
async function openLevelsViaPanel(page) {
  await page.mouse.move(1270, 10); await page.mouse.down(); await sleep(2300); await page.mouse.up(); await sleep(400);
  ok(await page.evaluate(() => document.getElementById("panel").classList.contains("open")), "2s hold opens the grown-up panel");
  await page.click("#p-levels"); await sleep(500);
  ok((await info(page)).levelsOpen, "levels icon opens the level select");
}
console.log("Panel -> levels");
await openLevelsViaPanel(page);
await page.screenshot({ path: SHOTS + "04-panel-to-level-select.png" });
const sel = await page.evaluate(() => document.querySelector(".tile.sel").dataset.level);
ok(sel === "more", "last-played tile pre-highlighted");

// ---------- numbers ----------
console.log("Numbers 1-5");
await tapTile(page, "numbers");
I = await info(page);
ok(I.level === "numbers" && I.n === 3 && I.holeCx.join() === "272,512,752" && Math.abs(I.size - 200) < .01, "Numbers: 3 holes at v1 positions, 200px pieces");
const seenTrip = [];
for (let r = 0; r < 3; r++) {
  I = await info(page);
  const nums = I.set.map((x) => Number(x.slice(4)));
  seenTrip.push(nums.join(""));
  ok(nums.length === 3 && nums[0] < nums[1] && nums[1] < nums[2], "round " + r + " ascending " + nums.join(" "));
  await playRound(page, { shotMid: r === 0 ? "05-numbers-mid-play.png" : null });
  if (r === 0) {
    await page.waitForFunction(() => window.SPB.log.filter((l) => l.startsWith("pip:")).length >= 4, { timeout: 8000 });
    await sleep(500);
    await page.screenshot({ path: SHOTS + "06-numbers-celebration-counting.png" });
    // pip timing: per numeral, pips 450ms apart (<3Hz)
  }
  await page.waitForFunction((c) => window.SPB.roundCount === c && !window.SPB.round.busy, { timeout: 15000 }, r + 1);
}
ok(seenTrip[0] !== seenTrip[1] && seenTrip[1] !== seenTrip[2], "no triple repeats back to back: " + seenTrip.join(","));
const pips = (await info(page)).log.filter((l) => l.startsWith("pip:"));
ok(pips.length > 0, "pips counted (" + pips.length + " pip lights over 3 rounds)");

// ---------- letters ----------
console.log("L I A M");
await openLevelsViaPanel(page);
await tapTile(page, "letters");
I = await info(page);
ok(I.level === "letters" && I.n === 4 && I.set.join() === "letter-L,letter-I,letter-A,letter-M", "holes fixed in name order L I A M");
ok(I.shapes.every((s) => s.slot !== s.holeIdx), "letter slots deranged");
await playRound(page, { shotMid: "07-letters-mid-play.png" });
await page.waitForFunction(() => window.SPB.log.includes("liam:row"), { timeout: 8000 });
await sleep(1200);
await page.screenshot({ path: SHOTS + "08-liam-celebration.png" });
const row = await page.evaluate(() => window.SPB.round.shapes.map((s) => ({ n: s.name, x: Math.round(s.x), y: Math.round(s.y), sc: s.sc })));
ok(row.map((r) => r.n).join() === "letter-L,letter-I,letter-A,letter-M" && row.every((r, j) => Math.abs(r.x - [149, 391, 633, 875][j]) < 2 && Math.abs(r.y - 600) < 14 && Math.abs(r.sc - 1.4) < .01), "letters line up L I A M at x 149/391/633/875, y~600, 1.4x: " + JSON.stringify(row.map((r) => [r.x, r.y])));
await page.waitForFunction(() => window.SPB.roundCount === 1 && !window.SPB.round.busy, { timeout: 12000 });
I = await info(page);
ok(I.shapes.every((s) => !s.placed && s.op === 1 && Math.abs(s.x - I.slotX[s.slot]) < 1.5 && Math.abs(s.y - I.slotY) < 1.5) && !I.bodyOpen, "letters back in slots, lid closed, next round ready");
await sleep(300);
await page.screenshot({ path: SHOTS + "09-letters-next-round.png" });
await playRound(page);
await page.waitForFunction(() => window.SPB.roundCount === 2 && !window.SPB.round.busy, { timeout: 15000 });
ok(true, "second LIAM round completes");

// ---------- classic (v1) still works from the select ----------
console.log("Classic + five-shapes from the select");
await openLevelsViaPanel(page);
await tapTile(page, "classic");
I = await info(page);
ok(I.level === "classic" && I.set.join() === "circle,square,triangle" && I.holeCx.join() === "272,512,752", "classic level = v1 circle/square/triangle");
await playRound(page);
await page.waitForFunction(() => window.SPB.roundCount === 1 && !window.SPB.round.busy, { timeout: 12000 });
ok(true, "classic round celebrates and restarts");
await openLevelsViaPanel(page);
await tapTile(page, "five");
I = await info(page);
ok(I.level === "five" && I.set.length === 3, "five-shapes tile plays the v1 star/heart rotation: " + I.set.join("/"));
await page.screenshot({ path: SHOTS + "10-five-shapes.png" });
ok(page.errors.length === 0, "no page errors" + (page.errors.length ? ": " + page.errors.join(" | ") : ""));
await page.close(); await ctx.close();

// ---------- fit at other sizes ----------
for (const [w, h] of [[1024, 600], [1024, 768], [844, 390], [800, 1280]]) {
  console.log("Viewport " + w + "x" + h);
  page = await open(w, h, "?dev=1&hint=0&level=more");
  I = await info(page);
  const geo = await page.evaluate(() => { const S = window.SPB, L = S.L; return { piece: S.K * L.size, first: S.stageToClient(L.holeCx[0] - L.holeSize / 2, 0).x, last: S.stageToClient(L.holeCx[L.n - 1] + L.holeSize / 2, 0).x, slotL: S.stageToClient(L.slotX[0] - L.size / 2 - L.touch, 0).x, slotR: S.stageToClient(L.slotX[L.n - 1] + L.size / 2 + L.touch, 0).x }; });
  ok(geo.slotL >= 0 && geo.slotR <= w, "4 pieces fit on screen: piece " + geo.piece.toFixed(0) + "px, touch box " + ((geo.slotR - geo.slotL) / 4).toFixed(0) + "px wide");
  await playRound(page);
  await page.waitForFunction(() => window.SPB.roundCount === 1 && !window.SPB.round.busy, { timeout: 12000 });
  ok(true, "full round at " + w + "x" + h);
  await page.screenshot({ path: SHOTS + "fit-" + w + "x" + h + ".png" });
  if (w === 800) { await page.evaluate(() => window.SPB.showLevels()); await sleep(400); await page.screenshot({ path: SHOTS + "fit-800x1280-level-select.png" }); }
  ok(page.errors.length === 0, "no page errors" + (page.errors.length ? ": " + page.errors.join(" | ") : ""));
  await page.close();
}

// ---------- offline ----------
console.log("Offline");
page = await open(1280, 800, "?dev=1&hint=0&level=letters");
await page.evaluate(() => navigator.serviceWorker.ready);
await sleep(2500);
const cache = await page.evaluate(async () => { const k = await caches.keys(); return { keys: k, n: (await (await caches.open(k[0])).keys()).length }; });
ok(cache.keys.join() === "shape-post-box-v2" && cache.n >= 100, "SW cache " + cache.keys.join() + " has " + cache.n + " files");
await page.setOfflineMode(true);
await page.goto(BASE, { waitUntil: "load" });
await page.waitForSelector("#stage.ready", { timeout: 8000 });
await tapTile(page, "numbers");
await sleep(500);
const broken = await page.evaluate(() => [...document.images].filter((i) => i.src && (!i.complete || i.naturalWidth === 0)).map((i) => i.src));
ok(broken.length === 0, "offline: level select + numbers load with no broken images" + (broken.length ? " " + broken.join(",") : ""));
await page.close();
await browser.close();
console.log("\n" + pass + " passed, " + fail + " failed; console errors total: " + allErrors.length);
process.exit(fail ? 1 : 0);
