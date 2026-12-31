// Headless-Chrome end-to-end test for Zara's Tricks (dev only; not shipped in the Android app).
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
  page.on("requestfailed", (r) => { if (!/favicon/.test(r.url())) errors.push("requestfailed " + r.url()); });
  page.on("response", (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) errors.push("HTTP " + r.status() + " " + r.url()); });
  await page.evaluateOnNewDocument(() => { try { if (!sessionStorage.__c) { localStorage.clear(); sessionStorage.__c = '1'; } } catch (e) {} });
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForSelector("#app.ready");
  await sleep(300);
  page.errors = errors;
  return page;
}
const state = (page) => page.evaluate(() => {
  const a = document.getElementById("app");
  return { phase: a.dataset.phase, trick: a.dataset.trick, pose: a.dataset.pose, layout: a.dataset.layout, size: Number(a.dataset.buttonSize) };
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
    await sleep(50);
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
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      out.push(t);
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
  return page.evaluate(() => [...document.querySelectorAll(".btn")].filter((b) => !b.hidden).map((b) => {
    const r = b.getBoundingClientRect();
    return { id: b.dataset.trick, w: r.width, h: r.height, x: r.left, y: r.top, label: b.getAttribute("aria-label") };
  }));
}
function overlaps(a, b) {
  return !(a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5);
}

const TRICKS = ["play", "sit", "lie", "sleep", "jump", "shake", "stand"];
const POSE_OF = { play: "play", sit: "sit", lie: "lie", sleep: "sleep", jump: "jump", shake: "shake", stand: "stand" };

// ---------- tablet landscape 1280x800 ----------
console.log("Tablet landscape 1280x800");
{
  const page = await open(1280, 800);
  let s = await state(page);
  ok(s.phase === "idle" && s.pose === "play", "opens in rope-play home state");
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  ok(bg === "rgb(251, 239, 216)", "background is #FBEFD8 (" + bg + ")");
  let ov = await overflow(page);
  ok(ov.x <= 0 && ov.bx <= 0 && ov.y <= 0, "no overflow " + JSON.stringify(ov));
  const btns = await buttonBoxes(page);
  ok(btns.length === 7, "seven buttons visible");
  ok(btns.map((b) => b.id).join(",") === TRICKS.join(","), "button order Play, Sit, Lie down, Sleep, Jump, Shake hands, Stand");
  ok(btns.every((b) => b.w >= 120 && b.h >= 120), "all buttons >= 120 dp: " + btns.map((b) => Math.round(b.w)).join(","));
  ok(btns.every((b) => b.label && b.label.length > 1), "buttons have screen-reader labels");
  let minGap = Infinity;
  for (let i = 1; i < btns.length; i++) minGap = Math.min(minGap, btns[i].x - (btns[i - 1].x + btns[i - 1].w));
  ok(minGap >= 16, "gap between buttons >= 16 dp (" + Math.round(minGap) + ")");
  const txt = await visibleText(page);
  ok(txt.length === 0, "no visible text on child screen " + JSON.stringify(txt));
  const spot = await page.evaluate(() => { const r = document.getElementById("adultSpot").getBoundingClientRect(); return { w: r.width, h: r.height }; });
  ok(spot.w >= 120 && spot.h >= 120, "grown-up spot touch area >= 120 dp");
  await page.screenshot({ path: SHOTS + "01-home-tablet-1280x800.png" });

  // every button triggers its pose and returns home
  for (const id of TRICKS) {
    await tapButton(page, id);
    await sleep(120);
    const started = await state(page);
    const reached = await waitFor(page, new Function("return document.getElementById('app').dataset.pose === '" + POSE_OF[id] + "' && ['hold','play'].includes(document.getElementById('app').dataset.phase)"), 3000);
    await sleep(700);
    const mid = await state(page);
    const ring = await page.evaluate((id) => document.querySelector('.btn[data-trick="' + id + '"]').classList.contains("selected"), id);
    if (["sit", "sleep", "jump", "shake"].includes(id)) await page.screenshot({ path: SHOTS + "02-trick-" + id + "-tablet.png" });
    const home = await waitFor(page, () => document.getElementById("app").dataset.phase === "idle", 10000);
    await sleep(650);
    const after = await state(page);
    const ringAfter = await page.evaluate(() => document.querySelectorAll(".btn.selected").length);
    ok(started.trick === id && reached && mid.pose === POSE_OF[id], id + ": shows " + POSE_OF[id] + " (phase " + mid.phase + ")");
    ok(ring, id + ": selected button has highlight ring");
    ok(home && after.pose === "play" && ringAfter === 0, id + ": returns to rope play and clears highlight");
    const t = await visibleText(page);
    if (t.length) ok(false, "text visible during " + id);
  }

  // tapping Zara
  {
    const z = await page.evaluate(() => { const r = document.querySelector('.pose[data-pose="play"]').getBoundingClientRect(); return { x: r.left + r.width * 0.55, y: r.top + r.height * 0.35 }; });
    await page.mouse.click(z.x, z.y);
    await sleep(200);
    const p = await state(page);
    ok(p.phase === "pet", "tapping Zara starts a gentle reaction (" + p.phase + ")");
    await page.screenshot({ path: SHOTS + "03-pet-reaction-tablet.png" });
    ok(await waitFor(page, () => document.getElementById("app").dataset.phase === "idle", 3000), "pet reaction ends back in idle");
  }

  // rapid taps: mash several buttons quickly
  {
    await tapButton(page, "sit");
    await sleep(300);
    for (const id of ["jump", "stand", "sleep", "shake"]) { await tapButton(page, id); await sleep(80); }
    const p = await state(page);
    ok(p.trick === "sit", "rapid taps on other buttons are ignored while busy (trick=" + p.trick + ")");
    const sprites = await page.evaluate(() => [...document.querySelectorAll(".pose")].filter((e) => Number(getComputedStyle(e).opacity) > 0.05).length);
    ok(sprites <= 2, "never more than two pose layers (" + sprites + ")");
    await waitFor(page, () => document.getElementById("app").dataset.phase === "idle", 10000);
    await sleep(300);
    const q = await state(page);
    ok(q.phase === "idle" && q.pose === "play", "after rapid taps Zara is back at rope play");
  }

  // grown-up hold
  {
    const spot = await page.evaluate(() => { const r = document.getElementById("adultSpot").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.down();
    await sleep(2000);
    await page.mouse.up();
    let open = await page.evaluate(() => !document.getElementById("adult").hidden);
    ok(!open, "2 s hold does not open the grown-up panel");
    await page.mouse.down();
    await sleep(1500);
    await page.screenshot({ path: SHOTS + "04-grownup-hold-progress.png" });
    await sleep(1800);
    open = await page.evaluate(() => !document.getElementById("adult").hidden);
    ok(open, "3 s hold opens the grown-up panel");
    await page.mouse.up();
    await sleep(300);
    await page.screenshot({ path: SHOTS + "05-grownup-panel-tablet.png" });
    // panel controls
    await page.click("#soundToggle");
    let st = await page.evaluate(() => JSON.parse(localStorage.getItem("zara-tricks-settings-v1")));
    ok(st && st.sound === false, "sound toggle turns sound off and saves");
    await page.click("#soundToggle");
    await page.$eval("#volume", (el) => { el.value = "30"; el.dispatchEvent(new Event("input")); });
    st = await page.evaluate(() => JSON.parse(localStorage.getItem("zara-tricks-settings-v1")));
    ok(st && Math.abs(st.volume - 0.3) < 0.001, "volume slider saves");
    await page.click('.choice[data-trick="jump"]');
    await page.click("#doneBtn");
    await sleep(300);
    let bb = await buttonBoxes(page);
    ok(bb.length === 6 && !bb.some((b) => b.id === "jump"), "hiding Jump leaves six buttons, centred");
    const txt2 = await visibleText(page);
    ok(txt2.length === 0, "no visible text after closing panel");
    // reload restores settings
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector("#app.ready");
    await sleep(300);
    bb = await buttonBoxes(page);
    st = await page.evaluate(() => JSON.parse(localStorage.getItem("zara-tricks-settings-v1")));
    ok(bb.length === 6 && st.volume === 0.3, "settings persist across reload");
    // reset
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.down(); await sleep(3300); await page.mouse.up();
    await sleep(200);
    await page.click("#resetBtn");
    await page.click("#confirmYes");
    await page.click("#doneBtn");
    await sleep(300);
    bb = await buttonBoxes(page);
    ok(bb.length === 7, "reset restores all seven buttons");
  }
  ok(page.errors.length === 0, "no console/page errors " + JSON.stringify(page.errors));
  await page.close();
}

// ---------- other sizes ----------
for (const [w, h, name, minSize] of [[1024, 768, "tablet-1024x768", 120], [844, 390, "phone-landscape-844x390", 120], [915, 412, "phone-landscape-915x412", 120], [800, 1280, "tablet-portrait-800x1280", 120], [390, 844, "phone-portrait-390x844", 120]]) {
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
  const zr = await page.evaluate(() => { const p = [...document.querySelectorAll(".pose")].find((e) => Number(getComputedStyle(e).opacity) > 0.5); const r = p.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  ok(!btns.some((b) => overlaps(b, zr)), "Zara does not overlap the buttons");
  ok(zr.y >= -1 && zr.x >= -1, "Zara stays inside the screen");
  const txt = await visibleText(page);
  ok(txt.length === 0, "no visible text");
  await page.screenshot({ path: SHOTS + "06-" + name + ".png" });
  if (name.startsWith("phone-landscape")) {
    await tapButton(page, "shake");
    await sleep(1500);
    const m = await state(page);
    ok(m.pose === "shake", "phone landscape: Shake hands shows the pose");
    await page.screenshot({ path: SHOTS + "07-" + name + "-shake.png" });
  }
  ok(page.errors.length === 0, "no console/page errors " + JSON.stringify(page.errors));
  await page.close();
}

// ---------- offline ----------
{
  console.log("Service worker / offline");
  const page = await open(1280, 800);
  const reg = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  ok(reg, "service worker active");
  await page.close();
}

await browser.close();
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
