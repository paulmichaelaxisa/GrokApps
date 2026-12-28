#!/usr/bin/env node
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("assert");

function loadPuppeteer() {
  const candidates = [
    process.env.PUPPETEER_CORE || "puppeteer-core",
    "puppeteer-core",
    "/workspace/grokapps-ci-work/node_modules/puppeteer-core",
    path.resolve(__dirname, "../../node_modules/puppeteer-core")
  ];
  for (const c of candidates) {
    try {
      return require(c);
    } catch (_) {}
  }
  throw new Error("puppeteer-core not found");
}

const puppeteer = loadPuppeteer();
const APP_DIR = path.resolve(__dirname, "..");
const SHOTS_DIR = process.env.SHOTS_DIR || "";
const CHROME_PATH = process.env.CHROME_PATH || "/usr/bin/google-chrome";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || "/").split("?")[0];
      const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
      const filePath = path.join(APP_DIR, rel);
      if (!filePath.startsWith(APP_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, port: server.address().port });
    });
  });
}

async function checkNoOverflow(page, label) {
  const info = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth
  }));
  assert.ok(
    info.scrollW <= info.innerW,
    label + ": horizontal overflow detected (" + info.scrollW + " > " + info.innerW + ")"
  );
}

async function snap(page, filename) {
  if (!SHOTS_DIR) return;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, filename), fullPage: false });
}

(async () => {
  const { server, port } = await startServer();
  const baseUrl = "http://127.0.0.1:" + port + "/";
  let browser;
  const consoleErrors = [];
  const pageErrors = [];
  let passed = 0;

  async function check(name, fn) {
    await fn();
    passed++;
  }

  try {
    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: "new",
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"]
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });

    let expectOfflineNetErr = false;
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const txt = msg.text();
        if (expectOfflineNetErr && txt.includes("net::ERR_FAILED")) return;
        consoleErrors.push(txt);
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    // Stub live rate endpoint for deterministic e2e + screenshot comparison
    let failRateNetwork = false;
      expectOfflineNetErr = false;
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("open.er-api.com") || url.includes("frankfurter.app")) {
        if (failRateNetwork) {
          req.abort("failed");
        } else {
          req.respond({
            status: 200,
            contentType: "application/json",
            headers: { "Access-Control-Allow-Origin": "*" },
            body: JSON.stringify({
              result: "success",
              base_code: "AUD",
              rates: { IDR: 12023.25 }
            })
          });
        }
        return;
      }
      if (url.includes("fonts.googleapis.com") || url.includes("fonts.gstatic.com")) {
        req.respond({ status: 200, contentType: "text/css", body: "" });
        return;
      }
      req.continue();
    });

    await page.goto(baseUrl, { waitUntil: "networkidle0" });
    await page.waitForSelector('[data-testid="rate-pill"]');

    // Screen 1: Converter main (AUD -> IDR)
    await check("Screen 1 renders AUD -> IDR with live rate and Standard AU Bank", async () => {
      const text = await page.evaluate(() => document.body.innerText);
      assert.ok(text.includes("AUD ⇄ IDR"), "Header AUD <-> IDR missing");
      assert.ok(text.includes("Rp 12.023,25"), "Live rate pill missing");
      assert.ok(text.includes("Rp 12.023.250"), "Recipient gets missing");
      assert.ok(text.includes("A$1,030.00"), "Total you pay missing");
      assert.ok(text.includes("Rp 11.673,06"), "Effective rate missing");
      await checkNoOverflow(page, "Screen 1 phone");
      await snap(page, "01-converter-main-phone.png");
    });

    // Quick chip interaction & zero edge case & large value auto-shrink
    await check("Quick chips, zero amount, and large amount auto-shrink work", async () => {
      await page.click('[data-chip="500"]');
      let resText = await page.$eval("#result-amt", (el) => el.textContent);
      assert.strictEqual(resText, "Rp 6.011.625");

      // Large value auto-shrink
      await page.focus("#amount-input");
      await page.evaluate(() => {
        const inp = document.getElementById("amount-input");
        inp.value = "1000000";
        inp.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const shrinkInfo = await page.evaluate(() => {
        const el = document.getElementById("result-amt");
        return {
          text: el.textContent,
          fontSize: parseFloat(getComputedStyle(el).fontSize),
          fits: el.scrollWidth <= el.parentElement.clientWidth + 1
        };
      });
      assert.strictEqual(shrinkInfo.text, "Rp 12.023.250.000");
      assert.ok(shrinkInfo.fontSize < 36, "Expected auto-shrink to reduce font size below 36px, got " + shrinkInfo.fontSize);
      assert.ok(shrinkInfo.fits, "Large Rp value should fit without clipping");

      // Zero amount -> em dash
      await page.evaluate(() => {
        const inp = document.getElementById("amount-input");
        inp.value = "0";
        inp.dispatchEvent(new Event("input", { bubbles: true }));
      });
      resText = await page.$eval("#result-amt", (el) => el.textContent);
      assert.strictEqual(resText, "—");

      // Restore A$1,000
      await page.click('[data-chip="1000"]');
    });

    // Screen 2: Bank fees & interest editor
    await check("Screen 2 edits fees & interest, shows live preview, has no tab bar", async () => {
      await page.click('[data-tab="fees"]');
      await page.waitForSelector('[data-action="apply-fees"]');
      const hasTabbar = await page.$(".tabbar");
      assert.strictEqual(hasTabbar, null, "Fees screen should hide tab bar");

      // Turn on interest & set fixed fee to 5 to preview live interest box
      await page.click('[data-draft-toggle="interestEnabled"]');
      await page.evaluate(() => {
        const el = document.getElementById("draft-fixed");
        el.value = "5";
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const liveText = await page.$eval("#live-interest-box", (el) => el.innerText);
      assert.ok(liveText.includes("A$18.71"), "Expected live interest A$18.71, got: " + liveText);
      await checkNoOverflow(page, "Screen 2 phone");
      await snap(page, "02-fees-and-interest-phone.png");

      // Go back without mutating Standard AU Bank
      await page.click('[data-action="fees-back"]');
      await page.waitForSelector("#amount-input");
    });

    // Screen 3: Reverse (IDR -> AUD) with AU Cash Advance
    await check("Screen 3 reverse price check works with AU Cash Advance", async () => {
      await page.click('[data-action="open-picker"]');
      await page.waitForSelector('[data-pick-preset="au-cash-advance"]');
      await page.click('[data-pick-preset="au-cash-advance"]');

      await page.click('[data-action="swap"]');
      await new Promise((r) => setTimeout(r, 260));
      const text = await page.evaluate(() => document.body.innerText);
      assert.ok(text.includes("IDR ⇄ AUD"), "Reverse header missing");
      assert.ok(text.includes("Rp 1.500.000"), "Default Rp 1.500.000 missing");
      assert.ok(text.includes("A$135.91"), "Reverse total A$135.91 missing");
      assert.ok(text.includes("Rp 11.036,40"), "Reverse effective rate missing");
      await checkNoOverflow(page, "Screen 3 phone");
      const chipsFit = await page.evaluate(() => {
        const w = window.innerWidth;
        return Array.from(document.querySelectorAll(".chip")).every((el) => el.getBoundingClientRect().right <= w - 12);
      });
      assert.ok(chipsFit, "All Rp quick chips must fit inside phone viewport without clipping");
      await snap(page, "03-reverse-idr-to-aud-phone.png");

      // Swap back to AUD -> IDR for Screen 4 & 6
      await page.click('[data-action="swap"]');
      await new Promise((r) => setTimeout(r, 260));
    });

    // Screen 4: Compare options
    await check("Screen 4 compares presets, shows Cheapest badge and You save", async () => {
      await page.click('[data-tab="compare"]');
      await page.waitForSelector(".save");
      const text = await page.evaluate(() => document.body.innerText);
      assert.ok(text.includes("Compare options"), "Compare header missing");
      assert.ok(text.includes("CHEAPEST") || text.includes("Cheapest"), "Cheapest badge missing");
      assert.ok(text.includes("A$53.71"), "You save A$53.71 missing");
      await checkNoOverflow(page, "Screen 4 phone");
      await snap(page, "04-compare-options-phone.png");
    });

    // Screen 6: Cost breakdown (with AU Cash Advance + 1% spread per SPEC)
    await check("Screen 6 receipt breakdown shows itemized costs, copy toast, and disclaimer", async () => {
      // Edit AU Cash Advance to add 1% spread temporarily for receipt check
      await page.click('[data-tab="fees"]');
      await page.waitForSelector("#draft-spread");
      await page.evaluate(() => {
        const el = document.getElementById("draft-spread");
        el.value = "1";
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await page.click('[data-action="apply-fees"]');
      await page.waitForSelector('[data-action="open-breakdown"]');
      await page.click('[data-action="open-breakdown"]');
      await page.waitForSelector('[data-action="copy-summary"]');

      const text = await page.evaluate(() => document.body.innerText);
      assert.ok(text.includes("Cost breakdown"), "Breakdown title missing");
      assert.ok(text.includes("Rp 11.903.018"), "Spread-adjusted Rp missing");
      assert.ok(text.includes("A$63.71"), "Total extra cost A$63.71 missing");
      assert.ok(text.includes("6.44%"), "6.44% over mid-market missing");
      assert.ok(text.includes("Rp 11.296,33"), "Effective rate Rp 11.296,33 missing");
      assert.ok(text.includes("Estimates only. Check your bank or card statement for actual charges."), "Disclaimer missing");
      await checkNoOverflow(page, "Screen 6 phone");
      await snap(page, "06-breakdown-receipt-phone.png");

      // Copy summary triggers toast
      await page.click('[data-action="copy-summary"]');
      await new Promise((r) => setTimeout(r, 120));
      const toastText = await page.$eval("#toast", (el) => el.textContent);
      assert.strictEqual(toastText, "Copied");
    });

    // Screen 5: Presets & settings (manual rate override, offline cached, rounding, CRUD)
    await check("Screen 5 settings: manual override, rounding, preset CRUD + active delete fallback", async () => {
      await page.click('[data-tab="settings"]');
      await page.waitForSelector('[data-action="toggle-manual"]');

      // Enable manual rate override & set 11850
      await page.click('[data-action="toggle-manual"]');
      await page.evaluate(() => {
        const el = document.getElementById("manual-rate-input");
        el.value = "11850";
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("blur", { bubbles: true }));
      });
      await page.click('[data-idr-round="1000"]');
      await page.click('[data-aud-round="5c"]');
      await checkNoOverflow(page, "Screen 5 phone");
      await snap(page, "05-presets-and-settings-phone.png");

      // Verify manual rate pill on Convert
      await page.click('[data-tab="convert"]');
      await page.waitForSelector('[data-testid="rate-pill"]');
      const manualPill = await page.$eval('[data-testid="rate-pill"]', (el) => el.innerText);
      assert.ok(manualPill.includes("Manual rate") && manualPill.includes("Rp 11.850,00"), "Manual rate pill mismatch: " + manualPill);

      // Clear manual override via "Use live rate"
      await page.click('[data-action="use-live-rate"]');
      await new Promise((r) => setTimeout(r, 180));
      const livePill = await page.$eval('[data-testid="rate-pill"]', (el) => el.innerText);
      assert.ok(livePill.includes("Mid-market"), "Expected live pill after Use live rate, got: " + livePill);

      // Add a custom preset, activate it, then delete it -> must fall back to Fee-Free Card
      await page.click('[data-tab="settings"]');
      await page.click('[data-action="new-preset"]');
      await page.waitForSelector("#draft-name");
      await page.evaluate(() => {
        const el = document.getElementById("draft-name");
        el.value = "Temp Travel Card";
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await page.click('[data-action="apply-fees"]');
      await page.waitForSelector(".preset-bar-name");
      let activeName = await page.$eval(".preset-bar-name", (el) => el.textContent);
      assert.strictEqual(activeName, "Temp Travel Card");

      await page.click('[data-tab="settings"]');
      const editBtn = await page.$('[aria-label="Edit Temp Travel Card"]');
      assert.ok(editBtn, "Edit button for custom preset missing");
      await editBtn.click();
      await page.waitForSelector('[data-action="delete-preset"]');
      await page.click('[data-action="delete-preset"]');
      await page.click('[data-tab="convert"]');
      activeName = await page.$eval(".preset-bar-name", (el) => el.textContent);
      assert.strictEqual(activeName, "Fee-Free Card", "Deleting active preset should fall back to Fee-Free Card");
    });

    // Offline cached fallback check
    await check("Offline cached rate fallback works when network fails", async () => {
      failRateNetwork = true;
      expectOfflineNetErr = true;
      await page.reload({ waitUntil: "networkidle0" });
      await page.waitForSelector('[data-testid="rate-pill"]');
      const pillText = await page.$eval('[data-testid="rate-pill"]', (el) => el.innerText);
      assert.ok(pillText.includes("Offline") && pillText.includes("cached rate"), "Expected offline cached pill, got: " + pillText);
      failRateNetwork = false;
    });

    // Tablet viewport screenshots & overflow checks (1024x768)
    await check("Tablet viewport (1024x768) renders cleanly with zero overflow", async () => {
      await page.setViewport({ width: 1024, height: 768, deviceScaleFactor: 2 });
      // Reset rounding & active preset to Standard AU Bank for clean tablet shot
      await page.evaluate(() => {
        window.__AUD_IDR_APP__.setState({
          activePresetId: "standard-au",
          direction: "AUD_TO_IDR",
          audAmount: 1000,
          idrRounding: "off",
          audRounding: "1c",
          manualEnabled: false
        });
      });
      await page.reload({ waitUntil: "networkidle0" });
      await page.waitForSelector("#amount-input");
      await checkNoOverflow(page, "Screen 1 tablet");
      await snap(page, "07-converter-main-tablet.png");

      await page.click('[data-tab="compare"]');
      await page.waitForSelector(".save");
      await checkNoOverflow(page, "Screen 4 tablet");
      await snap(page, "08-compare-options-tablet.png");
    });

    assert.strictEqual(consoleErrors.length, 0, "Console errors: " + consoleErrors.join("; "));
    assert.strictEqual(pageErrors.length, 0, "Page errors: " + pageErrors.join("; "));

    console.log("E2E tests: " + passed + " passed, 0 failed (0 console errors, 0 page errors)");
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});
