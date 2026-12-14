// Headless-Chrome tests for the 1.1.1 home button and back navigation. Dev only.
// Usage: python3 -m http.server 8765 (from shape-post-box/) ; node test/e2e-home.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER_CORE || "/workspace/number-train-work/node_modules/puppeteer-core");
const BASE = process.env.BASE || "http://127.0.0.1:8765/";
const SHOTS = process.env.SHOTS || "/workspace/shape-post-box-shots/home-button/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ok  ", m); } else { fail++; console.log("  FAIL", m); } };
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"] });
const allErrors = [];
async function open(w, h, q = "") {
  const page = await browser.newPage();
  page.on("pageerror", (e) => allErrors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") allErrors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) allErrors.push(r.status() + " " + r.url()); });
  await page.setViewport({ width: w, height: h });
  await page.goto(BASE + q, { waitUntil: "load" });
  await page.waitForSelector("#stage.ready");
  await sleep(300);
  return page;
}
const st = (page) => page.evaluate(() => {
  const S = window.SPB, b = document.getElementById("home"), r = b.getBoundingClientRect();
  return { level: S.level, levelsOpen: S.levelsOpen, homeVisible: getComputedStyle(b).display !== "none", home: r.toJSON(),
    busy: S.round && S.round.busy, bodyOpen: S.bodyOpen, drag: S.dragActive, timers: S.pendingTimers, roundCount: S.roundCount,
    confetti: document.querySelectorAll("#confetti img").length, text: b.innerText.trim(), hist: history.state,
    shapes: S.round ? S.round.shapes.map((s) => ({ name: s.name, holeIdx: s.holeIdx, slot: s.slot, x: s.x, y: s.y, placed: s.placed })) : [],
    L: { holeCx: S.L.holeCx, holeCy: S.L.holeCy, fing: S.L.fing }, log: S.log.slice() };
});
const toClient = (page, x, y) => page.evaluate((x, y) => window.SPB.stageToClient(x, y), x, y);
async function tapTile(page, id) {
  const r = await page.evaluate((id) => { const b = document.querySelector('.tile[data-level="' + id + '"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height * .6 }; }, id);
  await page.mouse.click(r.x, r.y); await sleep(400);
}
async function tapHome(page) {
  const s = await st(page);
  await page.mouse.click(s.home.x + s.home.width / 2, s.home.y + s.home.height / 2); await sleep(500);
}
async function dragTo(page, idx, tx, ty, { hold = false } = {}) {
  const I = await st(page), s = I.shapes[idx];
  const a = await toClient(page, s.x, s.y), b = await toClient(page, tx, ty + I.L.fing);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await sleep(150);
  for (let i = 1; i <= 20; i++) { await page.mouse.move(a.x + (b.x - a.x) * i / 20, a.y + (b.y - a.y) * i / 20); await sleep(16); }
  await sleep(200);
  if (hold) return;
  await page.mouse.up();
}
async function dropOne(page, n = 0) {
  const I = await st(page);
  const free = I.shapes.map((s, i) => i).filter((i) => !I.shapes[i].placed);
  const idx = free[n] ?? free[0];
  await dragTo(page, idx, I.L.holeCx[I.shapes[idx].holeIdx] + 20, I.L.holeCy - 20);
  await sleep(950);
}
async function playRound(page) {
  const n = (await st(page)).shapes.length;
  for (let i = 0; i < n; i++) await dropOne(page);
}
// home button must not overlap holes, pieces, their touch boxes, or the top-right grown-up zone
async function overlapCheck(page, label, shot) {
  const res = await page.evaluate(() => {
    const hb = document.getElementById("home").getBoundingClientRect();
    const pad = 6;
    const H = { l: hb.left - pad, t: hb.top - pad, r: hb.right + pad, b: hb.bottom + pad };
    const items = [...document.querySelectorAll(".hole"), ...window.SPB.round.shapes.map((s) => s.el)].filter((e) => e.style.display !== "none")
      .map((e) => e.getBoundingClientRect());
    const hit = items.filter((q) => !(q.right < H.l || q.left > H.r || q.bottom < H.t || q.top > H.b)).length;
    const gate = document.getElementById("gate").getBoundingClientRect();
    const gateHit = !(gate.right < hb.left || gate.left > hb.right || gate.bottom < hb.top || gate.top > hb.bottom);
    return { hit, gateHit, w: hb.width, h: hb.height, on: hb.left >= 0 && hb.top >= 0 && hb.right <= innerWidth && hb.bottom <= innerHeight,
      bg: getComputedStyle(document.getElementById("home")).backgroundColor };
  });
  ok(res.w >= 56 && res.h >= 56 && res.on, label + ": home button " + Math.round(res.w) + "x" + Math.round(res.h) + "px, inside the screen");
  ok(res.hit === 0 && !res.gateHit, label + ": home button clear of holes, pieces and the grown-up corner");
  ok(res.bg === "rgb(251, 239, 216)", label + ": button background #FBEFD8");
  if (shot) await page.screenshot({ path: SHOTS + shot });
}

const views = [[1280, 800, "tablet-1280x800"], [1024, 768, "tablet-1024x768"], [800, 1280, "tablet-portrait-800x1280"], [844, 390, "phone-844x390"], [915, 412, "phone-915x412"], [390, 844, "phone-portrait-390x844"]];
for (const [w, h, name] of views) {
  console.log("Layout " + name);
  for (const lv of ["classic", "more", "numbers", "letters"]) {
    const page = await open(w, h, "?dev=1&hint=0&level=" + lv);
    const s = await st(page);
    ok(s.homeVisible && !s.levelsOpen, name + " " + lv + ": home button shown during the level");
    ok(s.text === "", name + " " + lv + ": no text on the button");
    await overlapCheck(page, name + " " + lv, lv === "classic" || lv === "letters" ? name + "-" + lv + ".png" : null);
    await page.close();
  }
}

console.log("Home button behaviour (tablet 1280x800)");
let page = await open(1280, 800);
let s = await st(page);
ok(s.levelsOpen && !s.homeVisible, "picker on launch: home button hidden");
await tapTile(page, "more");
s = await st(page);
ok(s.level === "more" && s.homeVisible, "starting a level shows the home button");
ok(s.hist && s.hist.spb === "level", "history entry added for the level");
await dropOne(page);
// mid-drag: press home while holding a piece
{
  const I = await st(page);
  const idx = I.shapes.findIndex((q) => !q.placed);
  await dragTo(page, idx, I.L.holeCx[I.shapes[idx].holeIdx] + 30, I.L.holeCy + 150, { hold: true });
  ok((await st(page)).drag, "piece is being dragged");
  const hb = (await st(page)).home;
  // second pointer isn't available with mouse; release over the button is not possible while dragging, so cancel via home tap after release
  await page.mouse.up(); await sleep(600);
}
await tapHome(page);
s = await st(page);
ok(s.levelsOpen && !s.homeVisible, "tap home: back on the level picker, button hidden");
ok(!s.bodyOpen && s.confetti === 0 && !s.drag && s.timers === 0, "level stopped cleanly (lid closed, no confetti, no drag, no pending timers)");
ok(!(s.hist && s.hist.spb === "level"), "history entry removed after going home");
ok(await page.evaluate(() => document.querySelector(".tile.sel").dataset.level) === "more", "last-played tile highlighted on the picker");
await page.screenshot({ path: SHOTS + "picker-after-home-1280x800.png" });
// replay and check the level starts fresh
await tapTile(page, "more");
s = await st(page);
ok(!s.levelsOpen && s.shapes.length === 4 && s.shapes.every((q) => !q.placed) && s.roundCount === 0, "re-entering starts a fresh round");
await page.close();

console.log("Home during a celebration");
for (const lv of ["numbers", "letters", "classic"]) {
  page = await open(1280, 800, "?dev=1&hint=0&level=" + lv);
  await playRound(page);
  await page.waitForFunction(() => window.SPB.bodyOpen, { timeout: 4000 });
  await sleep(lv === "letters" ? 2200 : 1400);
  s = await st(page);
  ok(s.bodyOpen && s.homeVisible, lv + ": home button visible during the celebration");
  await overlapCheck(page, lv + " celebration", "celebration-" + lv + "-1280x800.png");
  await tapHome(page);
  await sleep(1500);
  s = await st(page);
  ok(s.levelsOpen && !s.bodyOpen && s.confetti === 0 && s.timers === 0, lv + ": home during celebration returns to the picker and stops it");
  await sleep(2500);
  s = await st(page);
  ok(s.levelsOpen && !s.bodyOpen, lv + ": nothing restarts the level afterwards");
  await page.close();
}

console.log("Back navigation (Android hardware back = history back)");
page = await open(1280, 800);
await tapTile(page, "numbers");
await dropOne(page);
await page.evaluate(() => history.back()); await sleep(600);
s = await st(page);
ok(s.levelsOpen && !s.homeVisible, "back during a level returns to the picker");
ok(page.url().startsWith(BASE), "still inside the app");
await tapTile(page, "letters");
s = await st(page);
ok(s.level === "letters" && !s.levelsOpen && s.hist && s.hist.spb === "level", "starting another level adds the history entry again");
// grown-up panel -> levels icon, then back should leave (picker behaviour), not reopen the level
await page.mouse.move(1270, 10); await page.mouse.down(); await sleep(2300); await page.mouse.up(); await sleep(400);
await page.click("#p-levels"); await sleep(600);
s = await st(page);
ok(s.levelsOpen && !(s.hist && s.hist.spb === "level"), "picker opened from the grown-up panel drops the level history entry");
await page.close();

// picker back keeps current behaviour: leaves the page (no extra history entry)
page = await open(1280, 800);
ok((await st(page)).levelsOpen && (await page.evaluate(() => history.state)) === null, "picker has no extra history entry");
await page.goBack().catch(() => {}); await sleep(600);
ok(page.url() === "about:blank", "back on the picker leaves the app, as before (went to " + page.url() + ")");
await page.close();

console.log("Offline");
page = await open(1280, 800);
await page.evaluate(() => navigator.serviceWorker.ready); await sleep(2500);
const cache = await page.evaluate(async () => { const k = await caches.keys(); return k.join(); });
ok(cache === "shape-post-box-v3", "SW cache " + cache);
await page.close();

await browser.close();
console.log("\n" + pass + " passed, " + fail + " failed; console errors total: " + allErrors.length + (allErrors.length ? " " + allErrors.join(" | ") : ""));
process.exit(fail ? 1 : 0);
