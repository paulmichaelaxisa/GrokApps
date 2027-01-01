// Headless-Chrome end-to-end test for Zara's Tricks 1.1.0 (dev only; not shipped in the Android app).
// Usage: python3 -m http.server 8991 --bind 127.0.0.1 (from zara-tricks/) ; node test/e2e.mjs
import { createRequire } from "module";
import fs from "fs";
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER_CORE || "/workspace/grokapps-ci-work/node_modules/puppeteer-core");
const BASE = process.env.BASE || "http://127.0.0.1:8991/";
const SHOTS = process.env.SHOTS || "/workspace/zara-tricks-shots/";
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ok  ", m); } else { fail++; console.log("  FAIL", m); } };
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required"] });

async function open(w, h) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon/i.test(m.text())) errors.push(m.text()); });
  page.on("requestfailed", (r) => { if (!/favicon/.test(r.url()) && !/ERR_ABORTED/.test(r.failure()?.errorText || "")) errors.push("requestfailed " + r.url()); });
  page.on("response", (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) errors.push("HTTP " + r.status() + " " + r.url()); });
  await page.evaluateOnNewDocument(() => { try { if (!sessionStorage.__c) { localStorage.clear(); sessionStorage.__c = "1"; } } catch (e) {} });
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForSelector("#app.ready");
  await sleep(400);
  page.errors = errors;
  return page;
}
const state = (page) => page.evaluate(() => {
  const a = document.getElementById("app");
  const idle = document.getElementById("vidIdle");
  const act = document.getElementById("vidAction");
  return {
    phase: a.dataset.phase, trick: a.dataset.trick, pose: a.dataset.pose,
    clip: a.dataset.clip, mode: a.dataset.mode,
    layout: a.dataset.layout, size: Number(a.dataset.buttonSize),
    idleReady: idle.readyState, idlePaused: idle.paused, idleW: idle.videoWidth, idleT: idle.currentTime,
    actReady: act.readyState, actPaused: act.paused, actW: act.videoWidth, actT: act.currentTime,
    actActive: act.classList.contains("active")
  };
});
async function tapButton(page, id) {
  const b = await page.$('.btn[data-trick="' + id + '"]');
  const box = await b.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
async function waitFor(page, fn, timeout = 12000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await page.evaluate(fn)) return true;
    await sleep(60);
  }
  return false;
}
async function visibleText(page) {
  return page.evaluate(() => {
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const t = n.textContent.trim();
      if (!t) continue;
      const el = n.parentElement;
      if (!el || el.closest("#adult")) continue;
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out.push(t);
    }
    return out;
  });
}
async function overflow(page) {
  return page.evaluate(() => ({
    x: document.documentElement.scrollWidth - window.innerWidth,
    y: document.documentElement.scrollHeight - window.innerHeight,
    bx: document.body.scrollWidth - window.innerWidth
  }));
}
async function buttonBoxes(page) {
  return page.evaluate(() => [...document.querySelectorAll(".btn:not([hidden])")].map((b) => {
    const r = b.getBoundingClientRect();
    return { id: b.dataset.trick, x: r.left, y: r.top, w: r.width, h: r.height, sel: b.classList.contains("selected") };
  }));
}
function overlaps(a, b) {
  return !(a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1);
}

// ---------- 1. Tablet landscape 1280x800 (primary) ----------
{
  console.log("Tablet 1280x800");
  const page = await open(1280, 800);
  const s0 = await state(page);
  ok(s0.phase === "idle" && s0.clip === "idle" && s0.mode === "video", "starts in idle video mode");
  ok(s0.idleReady >= 2 && s0.idleW === 720 && !s0.idlePaused, "idle video loaded & playing (" + s0.idleW + "px, ready=" + s0.idleReady + ")");
  const t1 = s0.idleT;
  await sleep(450);
  const s0b = await state(page);
  ok(s0b.idleT !== t1, "idle video currentTime advances (" + t1.toFixed(2) + " -> " + s0b.idleT.toFixed(2) + ")");

  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  ok(bg === "rgb(251, 239, 216)", "background is #FBEFD8 (" + bg + ")");
  const txt = await visibleText(page);
  ok(txt.length === 0, "no visible text outside grown-up panel (" + JSON.stringify(txt) + ")");
  const ov = await overflow(page);
  ok(ov.x <= 0 && ov.y <= 0 && ov.bx <= 0, "no overflow " + JSON.stringify(ov));
  const btns = await buttonBoxes(page);
  ok(btns.length === 7, "all 7 buttons visible");
  ok(btns.every((b) => b.w >= 120 && b.h >= 120), "all buttons >= 120 dp (size " + btns[0]?.w + ")");
  const spot = await page.evaluate(() => { const r = document.getElementById("adultSpot").getBoundingClientRect(); return { w: r.width, h: r.height }; });
  ok(spot.w >= 120 && spot.h >= 120, "grown-up corner spot >= 120 dp");
  await page.screenshot({ path: SHOTS + "01-home-tablet-1280x800.png" });

  // Every button triggers its animated video clip and returns smoothly to idle
  for (const id of ["play", "sit", "lie", "sleep", "jump", "shake", "stand"]) {
    await tapButton(page, id);
    await sleep(2300);
    const mid = await state(page);
    const sel = await page.$eval('.btn[data-trick="' + id + '"]', (e) => e.classList.contains("selected"));
    ok(mid.clip === id && mid.actActive && mid.actReady >= 2 && mid.actW === 720, id + ": plays animated video clip (ready=" + mid.actReady + ", t=" + mid.actT.toFixed(2) + ")");
    ok(sel, id + ": selected ring shown");
    if (["sit", "sleep", "jump", "shake", "stand"].includes(id)) {
      await page.screenshot({ path: SHOTS + "02-trick-" + id + "-tablet.png" });
    }
    // Tapping another button while busy is ignored
    const other = id === "sit" ? "stand" : "sit";
    await tapButton(page, other);
    await sleep(100);
    const still = await state(page);
    ok(still.clip === id, id + ": tap while busy ignored");
    const back = await waitFor(page, () => document.getElementById("app").dataset.phase === "idle", 9000);
    const end = await state(page);
    ok(back && end.clip === "idle" && !end.actActive, id + ": returns to idle rope play");
    await sleep(400);
  }

  // Tapping Zara plays the petted animation clip
  {
    const z = await page.$("#zara");
    const box = await z.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await sleep(1500);
    const pet = await state(page);
    ok(pet.phase === "pet" && pet.clip === "pet" && pet.actActive && pet.actReady >= 2, "tapping Zara plays pet animation clip");
    await page.screenshot({ path: SHOTS + "03-pet-reaction-tablet.png" });
    const back = await waitFor(page, () => document.getElementById("app").dataset.phase === "idle", 6000);
    ok(back, "pet reaction returns to idle");
  }

  // Slide-off cancels button press
  {
    const b = await page.$('.btn[data-trick="sit"]');
    const box = await b.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 80);
    await page.mouse.up();
    await sleep(200);
    ok((await state(page)).phase === "idle", "sliding off a button cancels the tap");
  }

  // Grown-up panel: 3s hold opens, short tap does not
  {
    const spot = await page.evaluate(() => { const r = document.getElementById("adultSpot").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.down();
    await sleep(800);
    await page.mouse.up();
    let open = await page.evaluate(() => !document.getElementById("adult").hidden);
    ok(!open, "short hold on grown-up spot does not open panel");

    await page.mouse.down();
    await sleep(1600);
    await page.screenshot({ path: SHOTS + "04-grownup-hold-progress.png" });
    await sleep(1600);
    open = await page.evaluate(() => !document.getElementById("adult").hidden);
    await page.mouse.up();
    ok(open, "3 second hold opens grown-up panel");
    const idlePausedInPanel = await page.evaluate(() => document.getElementById("vidIdle").paused);
    ok(idlePausedInPanel, "idle video pauses while grown-up panel is open");
    await page.screenshot({ path: SHOTS + "05-grownup-panel-tablet.png" });

    // Toggle sound off, hide one button, close panel, reload and check persistence
    await page.click("#soundToggle");
    await page.click('.choice[data-trick="stand"]');
    await page.click("#doneBtn");
    await sleep(200);
    ok((await buttonBoxes(page)).length === 6, "hiding Stand leaves 6 buttons");
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector("#app.ready");
    await sleep(300);
    ok((await buttonBoxes(page)).length === 6, "settings persist across reload");
    const sReload = await page.evaluate(() => window.__zara.settings());
    ok(sReload.sound === false && !sReload.buttons.includes("stand"), "sound off & hidden button persisted");

    // Reset restores defaults
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.down();
    await sleep(3200);
    await page.mouse.up();
    await page.click("#resetBtn");
    await page.click("#confirmYes");
    await page.click("#doneBtn");
    await sleep(200);
    ok((await buttonBoxes(page)).length === 7, "reset restores all 7 buttons");
  }

  ok(page.errors.length === 0, "tablet 1280x800: no console/page errors " + JSON.stringify(page.errors));
  await page.close();
}

// ---------- 2. Other viewports (tablet 1024x768, phone landscape 844x390 & 915x412, portrait) ----------
for (const [name, w, h, minSize] of [
  ["tablet-1024x768", 1024, 768, 120],
  ["phone-landscape-844x390", 844, 390, 120],
  ["phone-landscape-915x412", 915, 412, 120],
  ["tablet-portrait-800x1280", 800, 1280, 120],
  ["phone-portrait-390x844", 390, 844, 120]
]) {
  console.log(name);
  const page = await open(w, h);
  const ov = await overflow(page);
  const s = await state(page);
  const btns = await buttonBoxes(page);
  ok(ov.x <= 0 && ov.bx <= 0, "no horizontal overflow " + JSON.stringify(ov));
  ok(btns.length === 7, "seven buttons visible");
  ok(btns.every((b) => b.w >= minSize - 0.5 && b.h >= minSize - 0.5), "buttons >= " + minSize + " dp (size " + s.size + ", layout " + s.layout + ")");
  let ovl = false;
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) if (overlaps(btns[i], btns[j])) ovl = true;
  ok(!ovl, "buttons do not overlap");
  const zr = await page.evaluate(() => { const r = document.getElementById("clipWrap").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  ok(!btns.some((b) => overlaps(b, zr)), "Zara video stage does not overlap the buttons");
  ok(zr.y >= -1 && zr.x >= -1, "Zara stays inside the screen");
  const txt = await visibleText(page);
  ok(txt.length === 0, "no visible text");
  await page.screenshot({ path: SHOTS + "06-" + name + ".png" });
  if (name.startsWith("phone-landscape")) {
    await tapButton(page, "shake");
    await sleep(2300);
    const m = await state(page);
    ok(m.clip === "shake" && m.actActive && m.actReady >= 2, "phone landscape: Shake hands plays animated clip");
    await page.screenshot({ path: SHOTS + "07-" + name + "-shake.png" });
  }
  ok(page.errors.length === 0, "no console/page errors " + JSON.stringify(page.errors));
  await page.close();
}

// ---------- 3. Offline playback via Service Worker cache ----------
{
  console.log("Service worker / offline video playback");
  const page = await open(1280, 800);
  const reg = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  ok(reg, "service worker active");
  // Reload once so the SW controls the page
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#app.ready");
  const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
  ok(controlled, "page controlled by service worker");

  // Go offline, reload, verify idle video AND a trick video play from SW cache
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#app.ready");
  await sleep(600);
  const offIdle = await state(page);
  ok(offIdle.idleReady >= 2 && offIdle.idleW === 720, "offline: idle video plays from SW cache");
  await tapButton(page, "sit");
  await sleep(2000);
  const offSit = await state(page);
  ok(offSit.clip === "sit" && offSit.actActive && offSit.actReady >= 2 && offSit.actW === 720, "offline: Sit trick video plays from SW cache");
  await page.setOfflineMode(false);
  ok(page.errors.length === 0, "offline: no console/page errors " + JSON.stringify(page.errors));
  await page.close();
}

await browser.close();
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
